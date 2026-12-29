-- LE RETOUR DE LA n° 131, `paiement_de_la_dette_reprise` (en production depuis le 29/12/2026, 344, collée :
-- supabase/schema/20261226131000_paiement_de_la_dette_reprise.sql).
-- À COLLER, dans une transaction, avec sa ligne d'historique : il retire la fonction que la 131 a créée (le mot qui retient
-- l'outil) ; aucune barre oblique inverse. Il rend `garder_rapprochements_des_pieces_a_la_validation` telle que la n° 75 l'a posée
-- (md5 a8eb3128…) : le filet écarte de nouveau la facture d'un bien repris, et ne juge plus l'écriture du paiement de sa dette. Il ne
-- se joue que sur les corps que la 131 a posés : une migration plus récente qui les aurait remplacés se retire avant.
-- CE QU'IL LAISSE : les écritures que la fonction a écrites restent au brouillon — justes (la dette reprise face à la banque du
-- mouvement), elles comptent au 512, au FEC et au bilan comme hier ; « Annuler le rapprochement » les retire encore avec ceux de la
-- pièce, et plus rien ne les réécrit. Les compter avant de le jouer :
--   select count(*) from public.ecritures_brouillon y
--    where y.ligne_bancaire_id is not null and y.compte = public.compte_du_role(y.dossier_id, 'fournisseurs_immobilisations')
--      and exists (select 1 from public.immobilisations b where b.piece_id = y.piece_id and b.dossier_id = y.dossier_id
--                   and b.date_acquisition < (select min(a.date) from public.a_nouveaux a where a.dossier_id = y.dossier_id));

do $garde$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.garder_rapprochements_des_pieces_a_la_validation()'))
     is distinct from '70d31a618c3cb843f5ca3e5a4d2fd460'
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
          where p.oid = to_regprocedure('public.ecrire_paiement_de_la_dette_reprise(uuid, jsonb)'))
     is distinct from 'cb5a38a7f63b66801b5571d30f50791e' then
    raise exception 'Le retour de paiement_de_la_dette_reprise ne se joue pas : le filet des rapprochements ou la fonction du paiement de la dette reprise ne sont pas ceux que la 131 a posés (absents, d''avant elle, ou remplacés depuis).';
  end if;
end
$garde$;

drop function public.ecrire_paiement_de_la_dette_reprise(uuid, jsonb);

-- ══ garder_rapprochements_des_pieces_a_la_validation, rendue telle que la n° 75 l'a posée ══
create or replace function public.garder_rapprochements_des_pieces_a_la_validation() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_debut date := make_date(new.annee, 1, 1);
  v_fin date := make_date(new.annee, 12, 31);
  v_dossier uuid := new.dossier_id;
  v_ouverture date;
  v_mouvement record;
  v_banque text;
  v_nb integer;
  v_somme numeric;
begin
  select min(a.date) into v_ouverture from public.a_nouveaux a where a.dossier_id = v_dossier;
  for v_mouvement in
    select l.id, l.date, l.montant, l.piece_id
      from public.lignes_bancaires l
      join public.pieces p on p.id = l.piece_id and p.dossier_id = l.dossier_id
     where l.dossier_id = v_dossier and l.statut = 'rapprochee' and l.date between v_debut and v_fin and l.montant <> 0
       and (v_ouverture is null or l.date >= v_ouverture)
       and p.statut = 'validee' and p.montant_ttc is not null and p.montant_ttc <> 0
       -- L'exemplaire d'une facture source : sa facture compte la vente, son écriture est sans objet.
       and not exists (select 1 from public.factures_emises f
                        where f.id = p.facture_id and f.dossier_id = v_dossier and f.source_de_la_vente)
       -- Un bien du registre sans compte d'immobilisation : la génération n'en écrit rien.
       and not exists (select 1 from public.immobilisations i
                         left join public.natures_immobilisation n on n.id = i.nature_id
                        where i.piece_id = p.id and i.dossier_id = v_dossier and n.compte_immobilisation is null)
       -- Un bien repris, acquis avant l'ouverture du dossier (`bienRepris`, src/lib/amortissements.ts) : la balance reprise le
       -- porte, la génération n'en écrit rien (`acquisitionsDesBiens`, son motif `repris`). Sans ouverture, aucun.
       and not exists (select 1 from public.immobilisations i
                        where i.piece_id = p.id and i.dossier_id = v_dossier and i.date_acquisition < v_ouverture)
     order by l.date, l.id
  loop
    v_banque := coalesce(public.compte_de_banque_du_mouvement(v_mouvement.id), public.compte_du_role(v_dossier, 'banque'));
    select count(*),
           coalesce(sum(case when e.compte = v_banque and e.date = v_mouvement.date
                             then case when e.sens = 'debit' then e.montant else -e.montant end end), 0)
      into v_nb, v_somme
      from public.ecritures_brouillon e
     where e.dossier_id = v_dossier and e.ligne_bancaire_id = v_mouvement.id and e.piece_id = v_mouvement.piece_id;
    if v_nb = 0 then
      raise exception 'L''exercice % porte le mouvement du % (% €), rapproché d''une pièce, sans la ligne de banque de cette pièce : générer ses écritures, ou les régénérer, avant la validation — ou annuler ce rapprochement.',
        new.annee, to_char(v_mouvement.date, 'DD/MM/YYYY'),
        replace(to_char(abs(v_mouvement.montant), 'FM999999999990.00'), '.', ',') using errcode = '23514';
    end if;
    if v_somme <> v_mouvement.montant then
      raise exception 'L''exercice % porte le mouvement du % (% €), rapproché d''une pièce dont la ligne de banque, au compte du mouvement et à sa date, ne fait pas son montant : régénérer ses écritures avant la validation.',
        new.annee, to_char(v_mouvement.date, 'DD/MM/YYYY'),
        replace(to_char(abs(v_mouvement.montant), 'FM999999999990.00'), '.', ',') using errcode = '23514';
    end if;
  end loop;
  return null;
end
$$;
revoke all on function public.garder_rapprochements_des_pieces_a_la_validation() from public, anon, authenticated, service_role;
comment on function public.garder_rapprochements_des_pieces_a_la_validation() is
  'Filet de la validation (VALID-RAPP-Q1) : à la fin de la transaction qui valide un exercice, chaque mouvement de l''exercice (pas avant l''ouverture du dossier, d''un montant non nul) rapproché d''une pièce que la génération écrit (validée, d''un TTC non nul, ni exemplaire d''une facture source, ni bien sans compte d''immobilisation, ni bien repris avant l''ouverture) a, au brouillon, les lignes de cette pièce qui le citent, au compte de banque du mouvement et à sa date, pour son montant signé — sinon la validation se refuse : la ligne de banque manque, ou ne fait pas son montant. Tire après les filets de la banque (261, 264) et des cotisations (329), avant celui des sorties (313). La restauration (sous le rôle de l''API) ne se rejuge pas.';
