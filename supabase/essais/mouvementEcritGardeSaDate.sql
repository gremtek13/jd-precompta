-- ESSAI DE LA GARDE DE LA DATE ET DU MONTANT D'UN MOUVEMENT ÉCRIT (MOUV-DATE-Q1 ; la n° 61 `mouvement_ecrit_garde_sa_date`,
-- collée par le cabinet le 20/12/2026, en production depuis (330) : supabase/schema/20261220123000_mouvement_ecrit_garde_sa_date.sql). Le défaut, montré sur une
-- réplique le 19/12/2026 : un mouvement affecté à une catégorie, ou écrit sur un compte de bilan, puis daté d'un autre exercice par
-- l'API, laissait son écriture à l'ancienne date, que `valider_exercice` figeait.
-- SUR UNE RÉPLIQUE SEULEMENT : il crée un dossier, des mouvements, des écritures et un exercice validé fictifs, et falsifie la
-- fonction et le déclencheur de la garde. Joué ENTIER, en une transaction qui s'annule (`begin` … `rollback`), par psql sous le
-- super-utilisateur, sans option de transaction unique :
--   psql -v ON_ERROR_STOP=1 -f supabase/essais/mouvementEcritGardeSaDate.sql
-- Sans la migration, une ligne dit que l'essai attend, et rien d'autre. À rejouer après toute migration qui touche
-- `lignes_bancaires`, ses déclencheurs, ou une table qui cite un mouvement.
-- Le jeu, dans un dossier JETABLE du cabinet du dossier `test` (préfixe `61c00000-0000-4000-8000`), en trésorerie, sans plan
-- (les comptes à leur défaut), posé dans la sous-transaction de chaque contrôle : un débit de 100 € du 05/03/2025, libre.
-- Ce qu'il juge :
--   MG-A. le catalogue : le déclencheur BEFORE UPDATE OF date, montant, sous condition d'un changement, l'avant-dernière garde
--         BEFORE de la table ; la fonction en definer, son chemin posé, exécutable par aucun rôle de l'API ; la porte devant ;
--   MG-B. ce qui se refuse, sous le chef du cabinet et sous le propriétaire : la date, le montant, d'un mouvement affecté à une
--         catégorie (par `affecter_mouvement_bancaire`), écrit sur un compte de bilan (par `ecrire_mouvement_compte_bilan`),
--         classé en virement personnel, cité par une seule ligne du brouillon, par une part de ventilation, par une part de
--         règlement groupé, par un encaissement de facture, par une association à un paiement de l'assurance maladie — chacun
--         aux mots de la base (ces deux dernières citations posées hors des gardes et des clés, `session_replication_role`, la
--         garde ne lisant que la ligne qui cite le mouvement : un encaissement ou une association de l'application exigent une
--         facture validée ou un import, que ce dossier jetable ne porte pas ; ajoutées le 19/12/2026) ;
--   MG-C. ce qui passe comme hier : la date et le montant d'un mouvement libre, ignoré, ou dont le classement a été retiré ; le
--         libellé d'un mouvement classé ; une date « changée » pour la même ;
--   MG-D. l'ordre : un mouvement classé d'un exercice validé, ou porté dans un exercice validé, dit d'abord le refus du gel.
-- Puis des MUTATIONS de la fonction et du déclencheur, chacune dans une sous-transaction annulée, qui doivent faire virer un
-- contrôle au rouge.
-- Se lit : toute ligne « en faute » est une faute de la migration ; toute mutation qui « NE MORD PAS » est un contrôle qui ne
-- prouve plus rien.

begin;

create temp table mg_verdict (rang serial, controle text, observe text, ok boolean);
create temp table mg_mutation (rang serial, mutation text, observe text, mord boolean);

-- Joue un contrôle dans une sous-transaction annulée : le jeu sous le super-utilisateur, puis l'appel — sous le chef du cabinet
-- (`chef`, le rôle de l'API) ou hors de la RLS (`proprietaire`). Rend « OK », ou « <étape> : <sqlstate> <message> ».
create function pg_temp.joue(p_jeu text, p_appel text, p_role text) returns text language plpgsql as $$
declare
  v_etape text := 'le jeu';
  v_issue text;
begin
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162', 'role', 'authenticated')::text, true);
    execute p_jeu;
    v_etape := 'l''appel';
    if p_role = 'chef' then
      set local role authenticated;
    end if;
    execute p_appel;
    reset role;
    v_issue := 'OK';
    raise exception 'ANNULATION_ESSAI';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI' then v_issue := v_etape || ' : ' || sqlstate || ' ' || sqlerrm; end if;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return v_issue;
end $$;

create function pg_temp.verdict(p_controle text, p_observe text, p_ok boolean) returns void language sql as $$
  insert into mg_verdict (controle, observe, ok) values (p_controle, p_observe, coalesce(p_ok, false))
$$;

-- Une mutation : la falsification, puis le contrôle rejoué, dans une sous-transaction annulée ; rend l'issue du contrôle.
create function pg_temp.mute(p_falsification text, p_jeu text, p_appel text, p_role text) returns text language plpgsql as $$
declare
  v_issue text;
begin
  begin
    execute p_falsification;
    v_issue := pg_temp.joue(p_jeu, p_appel, p_role);
    raise exception 'ANNULATION_ESSAI';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI' then v_issue := 'la falsification : ' || sqlstate || ' ' || sqlerrm; end if;
  end;
  return v_issue;
end $$;

do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  d constant text := '61c00000-0000-4000-8000-0000000000d1';
  l constant text := '61c00000-0000-4000-8000-0000000000a1';
  jeu text; affecte text; bilan text; perso text; ligne text; ventile text; groupe text; ignore text; retire text;
  encaisse text; assurance text;
  valide_2024 text; date_2026 text; montant_120 text; issue text;
  refus constant text := 'l''appel : 23514 Le mouvement du relevé du 05/03/2025 (-100,00 €) est déjà {RAISON} : sa date et son montant ne changent plus. Retirez d''abord ce qui le classe, dans l''onglet Banque.';
begin
  if to_regprocedure('public.garder_date_et_montant_d_un_mouvement_ecrit()') is null then
    perform pg_temp.verdict('0. EN ATTENTE de la migration mouvement_ecrit_garde_sa_date (MOUV-DATE-Q1, n° 61)',
      'absente : l''essai se joue dès qu''elle est en base', true);
    return;
  end if;

  -- ══ MG-A. Le catalogue ══
  perform pg_temp.verdict('MG-A1. un déclencheur BEFORE UPDATE OF date, montant, par ligne, actif, sous condition d''un changement',
    (select pg_get_triggerdef(t.oid) from pg_trigger t where t.tgrelid = 'public.lignes_bancaires'::regclass
      and t.tgname = 'lignes_bancaires_une_fois_ecrites_gardent_date_et_montant'),
    exists (select 1 from pg_trigger t where t.tgrelid = 'public.lignes_bancaires'::regclass
             and t.tgname = 'lignes_bancaires_une_fois_ecrites_gardent_date_et_montant' and t.tgtype = 19 and t.tgenabled = 'O'
             and t.tgfoid = 'public.garder_date_et_montant_d_un_mouvement_ecrit()'::regprocedure
             and pg_get_triggerdef(t.oid) like '%BEFORE UPDATE OF date, montant ON public.lignes_bancaires FOR EACH ROW WHEN (((old.date IS DISTINCT FROM new.date) OR (old.montant IS DISTINCT FROM new.montant)))%'));
  perform pg_temp.verdict('MG-A2. la fonction en definer, son chemin posé, exécutable par aucun rôle de l''API',
    (select case when prosecdef then 'definer' else 'invoker' end || ' ' || coalesce(array_to_string(proconfig, ','), '')
       from pg_proc where oid = 'public.garder_date_et_montant_d_un_mouvement_ecrit()'::regprocedure),
    exists (select 1 from pg_proc where oid = 'public.garder_date_et_montant_d_un_mouvement_ecrit()'::regprocedure
             and prosecdef and proconfig @> array['search_path=public'])
      and not has_function_privilege('anon', 'public.garder_date_et_montant_d_un_mouvement_ecrit()', 'execute')
      and not has_function_privilege('authenticated', 'public.garder_date_et_montant_d_un_mouvement_ecrit()', 'execute')
      and not has_function_privilege('service_role', 'public.garder_date_et_montant_d_un_mouvement_ecrit()', 'execute'));
  perform pg_temp.verdict('MG-A3. les deux dernières gardes BEFORE, dans l''ordre où elles tirent : celle-ci, puis le changement de dossier ; la porte la première',
    (select string_agg(t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
      where t.tgrelid = 'public.lignes_bancaires'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0),
    (select (array_agg(t.tgname order by t.tgname collate "C" desc))[1:2]
       = array['lignes_bancaires_vers_un_autre_dossier', 'lignes_bancaires_une_fois_ecrites_gardent_date_et_montant']::name[]
        and (array_agg(t.tgname order by t.tgname collate "C"))[1] = '_acces_avant_les_gardes'
       from pg_trigger t where t.tgrelid = 'public.lignes_bancaires'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0));

  -- ══ Le jeu ══
  jeu := format($q$insert into dossiers (id, nom, cabinet_id, mode_comptable) values (%L, 'ESSAI MOUVDATE', %L, 'tresorerie');
      insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut) values (%L, %L, '2025-03-05', 'ESSAI MOUVDATE', -100, 'non_rapprochee');$q$,
    d, cabinet, l, d);
  affecte := format($q$set local role authenticated;
      select affecter_mouvement_bancaire(%L, 'a8bd39e8-2516-4fc1-ab4b-ae9b84800cfe',
        '[{"compte":"512000","sens":"credit","montant":100},{"compte":"606100","sens":"debit","montant":100}]', null);
      reset role;$q$, l);
  bilan := format($q$set local role authenticated;
      select ecrire_mouvement_compte_bilan(%L, '580000',
        '[{"compte":"512000","sens":"credit","montant":100},{"compte":"580000","sens":"debit","montant":100}]');
      reset role;$q$, l);
  perso := format($q$update lignes_bancaires set statut = 'ignoree', prelevement_personnel = true where id = %L;$q$, l);
  ligne := format($q$insert into ecritures_brouillon (dossier_id, ligne_bancaire_id, date, compte, libelle, montant, sens, statut)
      values (%L, %L, '2025-03-05', '580000', 'ESSAI MOUVDATE', 100, 'debit', 'proposee');$q$, d, l);
  ventile := format($q$insert into ventilations_bancaires (dossier_id, ligne_bancaire_id, montant, part_personnelle) values (%L, %L, 100, true);$q$, d, l);
  groupe := format($q$insert into reglements_groupes (dossier_id, ligne_bancaire_id, montant) values (%L, %L, 100);$q$, d, l);
  -- Un encaissement de facture qui cite le mouvement (un mouvement « réservé » à ses encaissements, G2, reste à traiter), et une
  -- association à un paiement de l'assurance maladie : la seule ligne qui cite, posée hors des gardes et des clés (la facture et
  -- le paiement qu'elle nomme n'existent pas dans ce dossier jetable) ; le mouvement reste libre par ailleurs.
  encaisse := format($q$select set_config('session_replication_role', 'replica', true);
      insert into encaissements_factures (dossier_id, facture_id, date_encaissement, montant, moyen, ligne_bancaire_id)
      values (%L, '61c00000-0000-4000-8000-0000000000f1', '2025-03-05', 100, 'virement', %L);
      select set_config('session_replication_role', 'origin', true);$q$, d, l);
  assurance := format($q$select set_config('session_replication_role', 'replica', true);
      insert into paiements_assurance_maladie_mouvements (dossier_id, paiement_id, ligne_bancaire_id, associe_par)
      values (%L, '61c00000-0000-4000-8000-0000000000e1', %L, %L);
      select set_config('session_replication_role', 'origin', true);$q$, d, l, chef);
  ignore := format($q$update lignes_bancaires set statut = 'ignoree' where id = %L;$q$, l);
  retire := format($q$set local role authenticated; select retirer_affectation_mouvement_bancaire(%L); reset role;$q$, l);
  valide_2024 := format($q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes,
      nb_ecritures, total_debit, total_credit, empreinte, declaration)
      values (%L, 2024, now(), %L, 'tresorerie', 0, 0, 0, 0, repeat('c', 64), '{}'::jsonb);$q$, d, chef);
  date_2026 := format($q$update lignes_bancaires set date = '2026-02-10' where id = %L$q$, l);
  montant_120 := format($q$update lignes_bancaires set montant = -120 where id = %L$q$, l);

  -- ══ MG-B. Ce qui se refuse ══
  issue := pg_temp.joue(jeu || affecte, date_2026, 'chef');
  perform pg_temp.verdict('MG-B1. affecté à une catégorie, la date portée en 2026 (le défaut) : refusé', issue,
    issue = replace(refus, '{RAISON}', 'rapproché ou classé'));
  issue := pg_temp.joue(jeu || affecte, montant_120, 'chef');
  perform pg_temp.verdict('MG-B2. … son montant changé : refusé', issue, issue = replace(refus, '{RAISON}', 'rapproché ou classé'));
  issue := pg_temp.joue(jeu || affecte, date_2026, 'proprietaire');
  perform pg_temp.verdict('MG-B3. … sous le propriétaire aussi', issue, issue = replace(refus, '{RAISON}', 'rapproché ou classé'));
  issue := pg_temp.joue(jeu || bilan, format($q$update lignes_bancaires set date = '2025-03-06' where id = %L$q$, l), 'chef');
  perform pg_temp.verdict('MG-B4. écrit sur un compte de bilan, la date d''un jour plus tard : refusé', issue,
    issue = replace(refus, '{RAISON}', 'rapproché ou classé'));
  issue := pg_temp.joue(jeu || perso, date_2026, 'chef');
  perform pg_temp.verdict('MG-B5. classé en mouvement personnel (un virement personnel) : refusé', issue,
    issue = replace(refus, '{RAISON}', 'classé en mouvement personnel'));
  issue := pg_temp.joue(jeu || ligne, date_2026, 'chef');
  perform pg_temp.verdict('MG-B6. libre, mais cité par une ligne du brouillon (son classement retiré à moitié) : refusé', issue,
    issue = replace(refus, '{RAISON}', 'écrit au brouillon'));
  issue := pg_temp.joue(jeu || ventile, montant_120, 'chef');
  perform pg_temp.verdict('MG-B7. cité par une part de ventilation : refusé', issue, issue = replace(refus, '{RAISON}', 'ventilé'));
  issue := pg_temp.joue(jeu || groupe, montant_120, 'chef');
  perform pg_temp.verdict('MG-B8. cité par une part de règlement groupé : refusé', issue,
    issue = replace(refus, '{RAISON}', 'cité par un règlement groupé'));
  issue := pg_temp.joue(jeu || encaisse, date_2026, 'chef');
  perform pg_temp.verdict('MG-B9. libre, mais cité par un encaissement de facture : refusé', issue,
    issue = replace(refus, '{RAISON}', 'cité par un encaissement de facture'));
  issue := pg_temp.joue(jeu || assurance, montant_120, 'chef');
  perform pg_temp.verdict('MG-B10. libre, mais associé à un paiement de l''assurance maladie : refusé', issue,
    issue = replace(refus, '{RAISON}', 'associé à un paiement de l''assurance maladie'));

  -- ══ MG-C. Ce qui passe comme hier ══
  issue := pg_temp.joue(jeu, date_2026 || '; ' || montant_120, 'chef');
  perform pg_temp.verdict('MG-C1. un mouvement libre : sa date et son montant changent', issue, issue = 'OK');
  issue := pg_temp.joue(jeu || ignore, date_2026, 'chef');
  perform pg_temp.verdict('MG-C2. un mouvement ignoré, sans virement personnel : sa date change', issue, issue = 'OK');
  issue := pg_temp.joue(jeu || affecte || retire, date_2026, 'chef');
  perform pg_temp.verdict('MG-C3. l''affectation retirée (ses lignes avec elle) : sa date change', issue, issue = 'OK');
  issue := pg_temp.joue(jeu || affecte, format($q$update lignes_bancaires set libelle = 'ESSAI MOUVDATE BIS' where id = %L$q$, l), 'chef');
  perform pg_temp.verdict('MG-C4. affecté : son libellé change', issue, issue = 'OK');
  issue := pg_temp.joue(jeu || affecte, format($q$update lignes_bancaires set date = '2025-03-05', montant = -100 where id = %L$q$, l), 'chef');
  perform pg_temp.verdict('MG-C5. affecté : la même date et le même montant réécrits passent', issue, issue = 'OK');

  -- ══ MG-D. L'ordre ══
  -- Un mouvement classé de 2024, posé en passant outre les gardes (le super-utilisateur) : la garde refuserait de l'y porter.
  issue := pg_temp.joue(jeu || affecte || format($q$select set_config('session_replication_role', 'replica', true);
      update lignes_bancaires set date = '2024-06-05' where id = %L;
      select set_config('session_replication_role', 'origin', true);$q$, l) || valide_2024,
    format($q$update lignes_bancaires set date = '2024-06-06' where id = %L$q$, l), 'chef');
  perform pg_temp.verdict('MG-D1. un mouvement classé d''un exercice validé : le refus du gel d''abord', issue,
    issue like 'l''appel : 23514 %ce mouvement ne change plus.');
  issue := pg_temp.joue(jeu || affecte || valide_2024, format($q$update lignes_bancaires set date = '2024-12-30' where id = %L$q$, l), 'chef');
  perform pg_temp.verdict('MG-D2. un mouvement classé porté dans un exercice validé : le refus du gel d''abord', issue,
    issue like 'l''appel : 23514 %un mouvement ne s''y déplace plus.');

  -- ══ Les mutations ══
  issue := pg_temp.mute($q$create or replace function public.garder_date_et_montant_d_un_mouvement_ecrit() returns trigger
      language plpgsql security definer set search_path = public as $f$ begin return new; end $f$;$q$,
    jeu || affecte, date_2026, 'chef');
  insert into mg_mutation (mutation, observe, mord) values ('M1 — la garde se tait : le défaut passe (MG-B1)', issue, issue = 'OK');
  issue := pg_temp.mute($q$drop trigger lignes_bancaires_une_fois_ecrites_gardent_date_et_montant on public.lignes_bancaires;
      create trigger lignes_bancaires_a_gardent_date_et_montant before update of date, montant on public.lignes_bancaires
        for each row when (old.date is distinct from new.date or old.montant is distinct from new.montant)
        execute function public.garder_date_et_montant_d_un_mouvement_ecrit();$q$,
    jeu || affecte || valide_2024, format($q$update lignes_bancaires set date = '2024-12-30' where id = %L$q$, l), 'chef');
  insert into mg_mutation (mutation, observe, mord) values ('M2 — la garde tire avant le gel : son refus parle d''abord (MG-D2)', issue,
    issue not like '%un mouvement ne s''y déplace plus.');
  issue := pg_temp.mute($q$drop trigger lignes_bancaires_une_fois_ecrites_gardent_date_et_montant on public.lignes_bancaires;
      create trigger lignes_bancaires_une_fois_ecrites_gardent_date_et_montant before update of date on public.lignes_bancaires
        for each row when (old.date is distinct from new.date)
        execute function public.garder_date_et_montant_d_un_mouvement_ecrit();$q$,
    jeu || affecte, montant_120, 'chef');
  insert into mg_mutation (mutation, observe, mord) values ('M3 — le montant hors du déclencheur : il change (MG-B2)', issue, issue = 'OK');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_date_et_montant_d_un_mouvement_ecrit()'::regprocedure),
      'when exists (select 1 from public.ecritures_brouillon e where e.ligne_bancaire_id = old.id)',
      'when false and exists (select 1 from public.ecritures_brouillon e where e.ligne_bancaire_id = old.id)'),
    jeu || ligne, date_2026, 'chef');
  insert into mg_mutation (mutation, observe, mord) values ('M4 — une ligne du brouillon ne compte plus (MG-B6)', issue, issue = 'OK');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_date_et_montant_d_un_mouvement_ecrit()'::regprocedure),
      'when old.prelevement_personnel then', 'when false then'),
    jeu || perso, date_2026, 'chef');
  insert into mg_mutation (mutation, observe, mord) values ('M5 — le virement personnel ne compte plus (MG-B5)', issue, issue = 'OK');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_date_et_montant_d_un_mouvement_ecrit()'::regprocedure),
      'when exists (select 1 from public.reglements_groupes r', 'when false and exists (select 1 from public.reglements_groupes r'),
    jeu || groupe, montant_120, 'chef');
  insert into mg_mutation (mutation, observe, mord) values ('M6 — le règlement groupé ne compte plus (MG-B8)', issue, issue = 'OK');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_date_et_montant_d_un_mouvement_ecrit()'::regprocedure),
      'when exists (select 1 from public.ventilations_bancaires v', 'when false and exists (select 1 from public.ventilations_bancaires v'),
    jeu || ventile, montant_120, 'chef');
  insert into mg_mutation (mutation, observe, mord) values ('M7 — la ventilation ne compte plus (MG-B7)', issue, issue = 'OK');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_date_et_montant_d_un_mouvement_ecrit()'::regprocedure),
      'when exists (select 1 from public.encaissements_factures e', 'when false and exists (select 1 from public.encaissements_factures e'),
    jeu || encaisse, date_2026, 'chef');
  insert into mg_mutation (mutation, observe, mord) values ('M9 — l''encaissement de facture ne compte plus (MG-B9)', issue, issue = 'OK');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_date_et_montant_d_un_mouvement_ecrit()'::regprocedure),
      'when exists (select 1 from public.paiements_assurance_maladie_mouvements p', 'when false and exists (select 1 from public.paiements_assurance_maladie_mouvements p'),
    jeu || assurance, montant_120, 'chef');
  insert into mg_mutation (mutation, observe, mord) values ('M10 — l''association à l''assurance maladie ne compte plus (MG-B10)', issue, issue = 'OK');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_date_et_montant_d_un_mouvement_ecrit()'::regprocedure),
      'SECURITY DEFINER', 'SECURITY INVOKER'),
    jeu || groupe || 'revoke select on public.reglements_groupes from authenticated;', montant_120, 'chef');
  insert into mg_mutation (mutation, observe, mord) values ('M8 — la garde sous les droits de l''appelant : ce qu''il ne lit pas la fait taire, ou la fait lever (MG-B8)', issue,
    issue is distinct from replace(refus, '{RAISON}', 'cité par un règlement groupé'));
end
$essai$;

select 'INVARIANTS' as tableau, controle as ligne, case when ok then 'juste' else '*** EN FAUTE ***' end as resultat, observe as detail
  from mg_verdict
union all
select 'MUTATIONS', mutation, case when mord then 'le contrôle mord' else '*** NE MORD PAS ***' end, observe
  from mg_mutation
union all
select 'BILAN', 'invariants et mutations',
  (select count(*) filter (where not ok) from mg_verdict) || ' en faute / ' || (select count(*) from mg_verdict) || ' ; '
  || (select count(*) filter (where mord) from mg_mutation) || ' mutations sur ' || (select count(*) from mg_mutation) || ' qui mordent', ''
order by 1 desc, 2;

rollback;
