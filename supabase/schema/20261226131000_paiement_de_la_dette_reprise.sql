-- LE PAIEMENT DE LA DETTE REPRISE D'UN BIEN ACQUIS AVANT L'OUVERTURE (BIENREPRIS-Q1 (C), réponse du cabinet du 25/12/2026 :
-- « le rendre bloquant et ajouter le geste qui écrit le paiement au 404 de la reprise (débit 404, crédit 512), offert seulement
-- quand la balance reprise porte ce compte »). PRÉPARÉE, PAS APPLIQUÉE : la n° 131, `PAIEMENT_DE_LA_DETTE_REPRISE_PREVU` baissé
-- (src/lib/paiementDeLaDetteReprise.ts). À COLLER, dans une transaction, avec sa ligne d'historique : le corps de la fonction
-- retire les lignes qu'il remplace (le mot qui retient l'outil) ; aucune barre oblique inverse.
--
-- LE CAS. Un bien acquis avant l'ouverture d'un dossier repris est dans la balance reprise ; sa facture n'écrit rien (son motif
-- `repris`, `acquisitionsDesBiens`, src/lib/amortissements.ts). Rapprochée d'un mouvement du relevé daté de l'ouverture ou après,
-- elle laisse ce mouvement sans écriture : le 512 et le FEC s'écartent du relevé de son montant, et la dette que la reprise porte au
-- compte des fournisseurs d'immobilisations (le rôle `fournisseurs_immobilisations`, 404000 par défaut) ne se solde jamais. Ni le
-- compte de bilan (`refus_compte_de_bilan` refuse les 40 et 41 : « se solde en rapprochant la facture ») ni l'écriture libre (le 512
-- lui est refusé) ne l'écrivent.
--
-- CE QU'ELLE POSE.
--   1. `ecrire_paiement_de_la_dette_reprise(mouvement, écriture)`, sous la session de l'appelant (comme `ecrire_mouvement_compte_bilan`,
--      la RLS du brouillon s'applique) : la fonction VÉRIFIE l'écriture que l'application compose, et l'écrit d'un seul tenant — le
--      compte du rôle `fournisseurs_immobilisations` face à la banque du mouvement (`compte_de_banque_du_mouvement`), au montant et à
--      la date du mouvement, la pièce et le mouvement cités. Le mouvement reste rapproché de sa facture : rien ne change sur lui.
--      Elle ne s'écrit que si la balance reprise porte une dette à ce compte (son solde créditeur aux à-nouveaux), et ne la dépasse
--      pas : ce que les paiements des dettes reprises, à ce compte, en ont déjà soldé depuis l'ouverture, plus ce paiement, n'excède
--      pas la dette reprise ; un remboursement ne défait que ce qui a été payé.
--   2. Le filet de la n° 75 (`garder_rapprochements_des_pieces_a_la_validation`), repris sur son corps de production (a8eb3128…) :
--      son jugement d'hier intact, et, quand la balance reprise porte une dette à ce compte, chaque mouvement de l'exercice rapproché
--      de la facture d'un bien repris exige l'écriture de son paiement — deux lignes, la banque et la dette, au montant signé du
--      mouvement et à sa date —, sinon la validation se refuse. Sans dette reprise à ce compte, il se tait comme hier : le geste ne
--      s'offre pas, et rien ne l'écrirait.
--
-- LES VOIES ÉCARTÉES. Étendre `ecrire_mouvement_compte_bilan` au 404 dans ce seul cas : elle refuse un mouvement rapproché d'une
-- pièce, et le mouvement perdrait sa facture pour justificatif (`lignes_bancaires_un_seul_rapprochement` interdit les deux) ; son
-- retrait le rendrait « à traiter ». Une seconde préparée pour le filet : le geste et le filet sont les deux moitiés d'un même
-- invariant — le filet sans le geste enfermerait le dossier, le geste sans le filet laisserait l'appel direct sans garde —, et un
-- déclencheur de plus changerait l'ordre des filets différés que six essais comptent.
--
-- Son retour : supabase/preparees/retour/20261226131100_retour_paiement_de_la_dette_reprise.sql (à coller aussi), qui rend le filet
-- au corps de la 75 ; il se joue AVANT celui de la 75 (supabase/preparees/retour/20261225110100_…, la 75 rangée dans l'export sous
-- 20261225111411), qui refuse tant que la fonction du geste est en base. Son essai : supabase/essais/paiementDeLaDetteReprise.sql
-- (une réplique seulement).

-- ══ 0. La garde de tête ══
do $garde$
declare
  v_f text;
begin
  perform set_config('lock_timeout', '3s', true);
  if to_regprocedure('public.garder_rapprochements_des_pieces_a_la_validation()') is null
     or not exists (select 1 from pg_trigger where tgrelid = 'public.exercices_valides'::regclass
                     and tgname = 'exercices_valides_releves_des_pieces')
     or not exists (select 1 from public.roles_comptables where role = 'fournisseurs_immobilisations')
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.ecritures_brouillon'::regclass
                     and a.attname = 'encaissement_id' and not a.attisdropped) then
    raise exception 'La migration paiement_de_la_dette_reprise suit rapprochements_des_pieces_a_la_validation (n° 75) : appliquer celle-ci d''abord.';
  end if;
  if to_regprocedure('public.ecrire_paiement_de_la_dette_reprise(uuid, jsonb)') is not null then
    raise exception 'La migration paiement_de_la_dette_reprise est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- Le corps que le filet remplace, et ceux que la fonction et le filet appellent, à l'empreinte sur laquelle ils ont été écrits
  -- (la production à 337, relue le 25/12/2026).
  select string_agg(f.nom, ', ') into v_f from (values
    ('public.garder_rapprochements_des_pieces_a_la_validation()', 'a8eb312896266fbab74dbced97cae051'),
    ('public.compte_de_banque_du_mouvement(uuid)', '1bfff19c066149748844946cb5627037'),
    ('public.compte_du_role(uuid, text)', '6108ab75d148aa2800484b89bb112c70'),
    ('public.admin_du_dossier(uuid)', '30e9b7246cb939741fe58f4ffc27adf4')
  ) as f(nom, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(f.nom)) is distinct from f.empreinte;
  if v_f is not null then
    raise exception 'paiement_de_la_dette_reprise : une fonction qu''elle remplace ou appelle n''est plus celle sur laquelle elle a été écrite (%) : relire la migration.', v_f;
  end if;
end
$garde$;

-- ══ 1. Le geste ══
create function public.ecrire_paiement_de_la_dette_reprise(p_ligne_bancaire_id uuid, p_ecritures jsonb) returns integer
language plpgsql
security invoker
set search_path = public
as $fonction$
declare
  v_ligne public.lignes_bancaires%rowtype;
  v_ouverture date;
  v_dette text;
  v_banque text;
  v_reprise numeric;
  v_paye numeric;
  v_conforme boolean;
  v_nb integer;
  v_debit numeric;
  v_credit numeric;
begin
  -- Le mouvement, verrouillé jusqu'à la fin : ni son rapprochement ni son montant ne changent sous l'écriture.
  select * into v_ligne from public.lignes_bancaires where id = p_ligne_bancaire_id for update;
  if not found or not public.admin_du_dossier(v_ligne.dossier_id) then
    raise exception 'Accès refusé à ce mouvement.' using errcode = '42501';
  end if;
  if v_ligne.statut <> 'rapprochee' or v_ligne.piece_id is null then
    raise exception 'Ce mouvement n''est pas rapproché d''une pièce : il ne paie aucune dette reprise.' using errcode = '22023';
  end if;
  if v_ligne.montant = 0 then
    raise exception 'Un mouvement de zéro euro n''a rien à écrire.' using errcode = '22023';
  end if;
  select min(a.date) into v_ouverture from public.a_nouveaux a where a.dossier_id = v_ligne.dossier_id;
  if v_ouverture is null then
    raise exception 'Ce dossier n''a pas de balance reprise : aucune dette d''avant son ouverture ne se paie ici.' using errcode = '22023';
  end if;
  -- La facture d'un bien du registre acquis avant l'ouverture : la règle de `bienRepris` (src/lib/amortissements.ts) et du filet.
  if not exists (select 1 from public.immobilisations b
                  where b.piece_id = v_ligne.piece_id and b.dossier_id = v_ligne.dossier_id and b.date_acquisition < v_ouverture) then
    raise exception 'La pièce de ce mouvement n''est la facture d''aucun bien acquis avant l''ouverture du dossier : son paiement s''écrit avec elle, par la génération des écritures.' using errcode = '22023';
  end if;
  if v_ligne.date < v_ouverture then
    raise exception 'Ce mouvement précède l''ouverture du dossier : la balance reprise porte déjà son paiement.' using errcode = '22023';
  end if;
  if exists (select 1 from public.ecritures_brouillon x
              where x.ligne_bancaire_id = p_ligne_bancaire_id and x.piece_id = v_ligne.piece_id
                and x.facture_id is null and x.encaissement_id is null and x.statut <> 'proposee') then
    raise exception 'L''écriture de ce mouvement est validée : elle ne se remplace plus.' using errcode = '23514';
  end if;
  -- La validation de son exercice attend la fin de ce geste (et le geste, la fin d'une validation en cours).
  perform pg_advisory_xact_lock_shared(hashtextextended('jd.validation_exercice:' || v_ligne.dossier_id::text, 0));
  -- Deux paiements de la même dette écrits en même temps se jugent l'un après l'autre : sinon chacun lirait la dette entière.
  perform pg_advisory_xact_lock(hashtextextended('jd.dette_reprise:' || v_ligne.dossier_id::text, 0));

  v_dette := public.compte_du_role(v_ligne.dossier_id, 'fournisseurs_immobilisations');
  v_banque := coalesce(public.compte_de_banque_du_mouvement(v_ligne.id), public.compte_du_role(v_ligne.dossier_id, 'banque'));
  -- La dette reprise : le solde créditeur des à-nouveaux à ce compte.
  select coalesce(sum(case when a.sens = 'credit' then a.montant else -a.montant end), 0) into v_reprise
    from public.a_nouveaux a where a.dossier_id = v_ligne.dossier_id and a.compte = v_dette;
  if v_reprise <= 0 then
    raise exception 'La balance reprise ne porte aucune dette au compte des fournisseurs d''immobilisations du plan (%) : ce paiement ne s''écrit pas ici.',
      v_dette using errcode = '22023';
  end if;
  -- Ce que les autres mouvements en ont déjà payé, net : leurs lignes à ce compte, sur la facture d'un bien repris.
  select coalesce(sum(case when y.sens = 'debit' then y.montant else -y.montant end), 0) into v_paye
    from public.ecritures_brouillon y
   where y.dossier_id = v_ligne.dossier_id and y.compte = v_dette and y.ligne_bancaire_id is not null
     and y.ligne_bancaire_id <> p_ligne_bancaire_id and y.facture_id is null and y.encaissement_id is null
     and exists (select 1 from public.immobilisations b
                  where b.piece_id = y.piece_id and b.dossier_id = v_ligne.dossier_id and b.date_acquisition < v_ouverture);
  if v_ligne.montant < 0 and v_paye + abs(v_ligne.montant) > v_reprise then
    raise exception 'Ce paiement dépasserait la dette reprise au compte % : % € repris, dont % € déjà payés depuis l''ouverture.',
      v_dette, replace(to_char(v_reprise, 'FM999999999990.00'), '.', ','),
      replace(to_char(greatest(v_paye, 0), 'FM999999999990.00'), '.', ',') using errcode = '22023';
  end if;
  if v_ligne.montant > 0 and v_paye - v_ligne.montant < 0 then
    raise exception 'Ce remboursement dépasserait ce qui a été payé de la dette reprise au compte % depuis l''ouverture (% €).',
      v_dette, replace(to_char(greatest(v_paye, 0), 'FM999999999990.00'), '.', ',') using errcode = '22023';
  end if;

  -- L'écriture attendue : la banque au montant et dans le sens du mouvement, la dette en face. Comparée en MULTIENSEMBLE.
  if jsonb_typeof(p_ecritures) is distinct from 'array' then
    raise exception 'L''écriture proposée est incomplète.' using errcode = '22023';
  end if;
  with attendues as (
    select v_banque as compte, case when v_ligne.montant > 0 then 'debit' else 'credit' end as sens, abs(v_ligne.montant) as montant
    union all
    select v_dette, case when v_ligne.montant > 0 then 'credit' else 'debit' end, abs(v_ligne.montant)
  ), recues as (
    select e->>'compte' as compte, e->>'sens' as sens, (e->>'montant')::numeric as montant
      from jsonb_array_elements(p_ecritures) as e
  )
  select (select count(*) from recues) = (select count(*) from attendues)
     and not exists (select compte, sens, montant from attendues except all select compte, sens, montant from recues)
    into v_conforme;
  if not coalesce(v_conforme, false) then
    raise exception 'L''écriture proposée ne correspond pas à ce mouvement et à sa dette reprise.' using errcode = '22023';
  end if;

  -- Les lignes de ce paiement, remplacées : celles de cette pièce qui citent ce mouvement, jamais celles d'une vente facturée.
  delete from public.ecritures_brouillon
   where ligne_bancaire_id = p_ligne_bancaire_id and piece_id = v_ligne.piece_id and facture_id is null and encaissement_id is null;
  insert into public.ecritures_brouillon (dossier_id, piece_id, ligne_bancaire_id, date, compte, libelle, montant, sens, statut)
  select v_ligne.dossier_id, v_ligne.piece_id, p_ligne_bancaire_id, v_ligne.date, e->>'compte', coalesce(e->>'libelle', ''),
         (e->>'montant')::numeric, e->>'sens', 'proposee'
    from jsonb_array_elements(p_ecritures) as e;
  get diagnostics v_nb = row_count;

  select coalesce(sum(z.montant) filter (where z.sens = 'debit'), 0), coalesce(sum(z.montant) filter (where z.sens = 'credit'), 0)
    into v_debit, v_credit
    from public.ecritures_brouillon z
   where z.ligne_bancaire_id = p_ligne_bancaire_id and z.piece_id = v_ligne.piece_id and z.facture_id is null and z.encaissement_id is null;
  if v_debit <> v_credit then
    raise exception 'Écriture déséquilibrée : % au débit, % au crédit.', v_debit, v_credit using errcode = '23514';
  end if;
  return v_nb;
end
$fonction$;
revoke all on function public.ecrire_paiement_de_la_dette_reprise(uuid, jsonb) from public, anon;
grant execute on function public.ecrire_paiement_de_la_dette_reprise(uuid, jsonb) to authenticated, service_role;
comment on function public.ecrire_paiement_de_la_dette_reprise(uuid, jsonb) is
  'BIENREPRIS-Q1 (C) : écrit le paiement de la dette reprise d''un bien acquis avant l''ouverture du dossier — le compte du rôle fournisseurs_immobilisations face à la banque du mouvement, au montant et à la date du mouvement rapproché de la facture du bien —, après avoir vérifié l''écriture que l''application compose, dans la limite de la dette que la balance reprise porte à ce compte. Le mouvement reste rapproché de sa facture.';

-- ══ 2. Le filet de la n° 75, repris ══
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
  v_dette text;
  v_reprise numeric;
  v_paiement record;
  v_somme_dette numeric;
  v_paye numeric;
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

  -- BIENREPRIS-Q1 (C), la n° 131 : la facture d'un bien repris payée après l'ouverture, quand la balance reprise porte une dette
  -- au compte des fournisseurs d'immobilisations du plan — l'écriture de son paiement (`ecrire_paiement_de_la_dette_reprise`),
  -- exacte : deux lignes, la banque du mouvement et cette dette, au montant signé du mouvement et à sa date. Sans dette reprise à ce
  -- compte, rien ne l'écrirait : le filet se tait comme hier.
  v_dette := public.compte_du_role(v_dossier, 'fournisseurs_immobilisations');
  select coalesce(sum(case when r.sens = 'credit' then r.montant else -r.montant end), 0) into v_reprise
    from public.a_nouveaux r where r.dossier_id = v_dossier and r.compte = v_dette;
  if v_ouverture is not null and v_reprise > 0 then
    for v_paiement in
      select m.id, m.date, m.montant, m.piece_id
        from public.lignes_bancaires m
       where m.dossier_id = v_dossier and m.statut = 'rapprochee' and m.montant <> 0
         and m.date >= v_debut and m.date <= v_fin and m.date >= v_ouverture
         and exists (select 1 from public.immobilisations b
                      where b.piece_id = m.piece_id and b.dossier_id = v_dossier and b.date_acquisition < v_ouverture)
       order by m.date, m.id
    loop
      v_banque := coalesce(public.compte_de_banque_du_mouvement(v_paiement.id), public.compte_du_role(v_dossier, 'banque'));
      select count(*),
             coalesce(sum(case when y.compte = v_banque and y.date = v_paiement.date
                               then case when y.sens = 'debit' then y.montant else -y.montant end end), 0),
             coalesce(sum(case when y.compte = v_dette and y.date = v_paiement.date
                               then case when y.sens = 'debit' then y.montant else -y.montant end end), 0)
        into v_nb, v_somme, v_somme_dette
        from public.ecritures_brouillon y
       where y.dossier_id = v_dossier and y.ligne_bancaire_id = v_paiement.id and y.piece_id = v_paiement.piece_id
         and y.facture_id is null and y.encaissement_id is null;
      if v_nb = 0 then
        raise exception 'L''exercice % porte le mouvement du % (% €), rapproché de la facture d''un bien acquis avant l''ouverture du dossier, sans l''écriture du paiement de sa dette reprise : l''écrire depuis la fiche du mouvement, ou annuler ce rapprochement, ou corriger la date d''acquisition du bien, avant la validation.',
          new.annee, to_char(v_paiement.date, 'DD/MM/YYYY'),
          replace(to_char(abs(v_paiement.montant), 'FM999999999990.00'), '.', ',') using errcode = '23514';
      end if;
      if v_nb <> 2 or v_somme <> v_paiement.montant or v_somme_dette <> -v_paiement.montant then
        raise exception 'L''exercice % porte le mouvement du % (% €), rapproché de la facture d''un bien acquis avant l''ouverture du dossier, dont l''écriture du paiement de la dette reprise ne fait plus son montant au compte du mouvement et à celui de la dette, à sa date : la réécrire depuis la fiche du mouvement avant la validation.',
          new.annee, to_char(v_paiement.date, 'DD/MM/YYYY'),
          replace(to_char(abs(v_paiement.montant), 'FM999999999990.00'), '.', ',') using errcode = '23514';
      end if;
    end loop;
  end if;
  -- La borne du geste, rejugée sur ce que l'exercice fige (la relecture adverse du 25/12/2026) : ce que les mouvements ont payé de
  -- la dette reprise à ce compte, de l'ouverture au 31 décembre — les lignes qui citent un mouvement et la facture d'un bien repris,
  -- hors d'une vente facturée, nettes de leurs remboursements —, ni au-delà de la dette que la balance reprise y porte, ni en deçà de
  -- zéro. Sans elle, la balance reprise corrigée après un paiement (ou pendant, d'une autre session : le verrou de la validation est
  -- partagé des deux côtés), ou une ligne posée hors du geste, laissait valider le compte débiteur.
  if v_ouverture is not null then
    select coalesce(sum(case when y.sens = 'debit' then y.montant else -y.montant end), 0) into v_paye
      from public.ecritures_brouillon y
     where y.dossier_id = v_dossier and y.compte = v_dette and y.ligne_bancaire_id is not null
       and y.facture_id is null and y.encaissement_id is null and y.date >= v_ouverture and y.date <= v_fin
       and exists (select 1 from public.immobilisations b
                    where b.piece_id = y.piece_id and b.dossier_id = v_dossier and b.date_acquisition < v_ouverture);
    if v_paye > greatest(v_reprise, 0) or v_paye < 0 then
      raise exception 'L''exercice % porte, au %, des paiements de la dette reprise au compte % pour % €, hors de la dette que la balance reprise y porte (% €) : corriger la balance reprise, ou annuler le rapprochement du paiement en trop, avant la validation.',
        new.annee, to_char(v_fin, 'DD/MM/YYYY'), v_dette, replace(to_char(v_paye, 'FM999999999990.00'), '.', ','),
        replace(to_char(greatest(v_reprise, 0), 'FM999999999990.00'), '.', ',') using errcode = '23514';
    end if;
  end if;
  return null;
end
$$;
revoke all on function public.garder_rapprochements_des_pieces_a_la_validation() from public, anon, authenticated, service_role;
comment on function public.garder_rapprochements_des_pieces_a_la_validation() is
  'Filet de la validation (VALID-RAPP-Q1, BIENREPRIS-Q1) : à la fin de la transaction qui valide un exercice, chaque mouvement de l''exercice (pas avant l''ouverture du dossier, d''un montant non nul) rapproché d''une pièce que la génération écrit (validée, d''un TTC non nul, ni exemplaire d''une facture source, ni bien sans compte d''immobilisation, ni bien repris avant l''ouverture) a, au brouillon, les lignes de cette pièce qui le citent, au compte de banque du mouvement et à sa date, pour son montant signé ; et, quand la balance reprise porte une dette au compte des fournisseurs d''immobilisations, chaque mouvement rapproché de la facture d''un bien repris a l''écriture exacte du paiement de cette dette (n° 131), et ce que les mouvements en ont payé depuis l''ouverture, au 31 décembre, ne sort pas de la dette que la balance reprise porte au compte — sinon la validation se refuse. Tire après les filets de la banque (261, 264) et des cotisations (329), avant celui des sorties (313). La restauration (sous le rôle de l''API) ne se rejuge pas.';

-- ══ 3. La garde de fin ══
do $garde$
begin
  if not exists (select 1 from pg_proc where oid = 'public.ecrire_paiement_de_la_dette_reprise(uuid, jsonb)'::regprocedure
                  and not prosecdef and proconfig @> array['search_path=public'])
     or has_function_privilege('anon', 'public.ecrire_paiement_de_la_dette_reprise(uuid, jsonb)', 'execute')
     or not has_function_privilege('authenticated', 'public.ecrire_paiement_de_la_dette_reprise(uuid, jsonb)', 'execute') then
    raise exception 'Garde de fin : la fonction du paiement de la dette reprise n''est pas celle que la migration pose (sous la session de l''appelant, son chemin posé, ouverte au seul rôle connecté de l''API).';
  end if;
  if not exists (select 1 from pg_proc where oid = 'public.garder_rapprochements_des_pieces_a_la_validation()'::regprocedure
                  and prosecdef and proconfig @> array['search_path=public'] and strpos(prosrc, 'fournisseurs_immobilisations') > 0)
     or has_function_privilege('authenticated', 'public.garder_rapprochements_des_pieces_a_la_validation()', 'execute')
     or has_function_privilege('service_role', 'public.garder_rapprochements_des_pieces_a_la_validation()', 'execute') then
    raise exception 'Garde de fin : le filet des rapprochements n''est pas celui que la migration pose.';
  end if;
end
$garde$;
