-- LES LIGNES D'UNE SORTIE RÉSERVÉES À LA FONCTION QUI LES ÉCRIT (conception 63, § 8 ; la migration préparée n° 30
-- `ecritures_des_sorties`, supabase/preparees/20261205000000_ecritures_des_sorties.sql, reprise le 06/12/2026 :
-- `garder_lignes_de_la_sortie` et ses trois déclencheurs, sur le modèle de G5). Le récit : HISTORIQUE.md, « 06/12/2026 — LES
-- SORTIES D'IMMOBILISATIONS PRÉPARÉES, CINQ DÉFAUTS CORRIGÉS ». À rejouer après toute migration qui touche `ecritures_brouillon`,
-- ses déclencheurs, `ecrire_sortie_d_immobilisation`, `sorties_d_immobilisations` ou `valider_exercice`. SANS LA MIGRATION (la
-- garde absente du catalogue), il se dit EN ATTENTE. SUR UNE RÉPLIQUE SEULEMENT : ses mutations remplacent la fonction et les
-- déclencheurs, chacune dans sa sous-transaction annulée.
--
-- Le défaut qu'il ferme : une ligne qui cite une sortie, posée par l'API après la validation de l'exercice de la sortie et datée de
-- l'exercice suivant, n'était jugée ni par l'écrivain (qui refuse une écriture validée), ni par le filet de la validation (n° 33),
-- ni par ses préalables (src/lib/sortiesDeLaValidation.ts) : l'exercice de la sortie validé, ils le sautent ; elle partait au FEC.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   1. LE CATALOGUE : trois déclencheurs BEFORE par ligne (l'insertion, le retrait, la modification), chacun sous son `when`, la
--      porte d'accès du brouillon devant eux ; la fonction en definer, son chemin posé, qu'`anon` et `authenticated` n'exécutent pas ;
--   2. LE DÉFAUT : 2018 validé, un membre du cabinet qui suit le dossier pose par l'API une ligne qui cite la sortie de 2018, datée
--      du 01/03/2019 — refusée (42501) ; sous la mutation M1 (le déclencheur retiré), elle passait ;
--   3. LES GESTES DIRECTS, pour tout auteur hors du super-administrateur : insérer (le membre sous la RLS, le propriétaire hors
--      d'elle), retirer, modifier, ôter `sortie_id` d'une ligne ou le poser sur une autre — refusés ; le réglage d'une AUTRE sortie
--      n'ouvre pas celle-ci ;
--   4. LES PASSAGES : l'écrivain (le membre), qui rend son réglage ; l'insertion du super-administrateur (la restauration) ; le
--      retrait de la sortie et la suppression du dossier (les cascades) ; `valider_exercice` (ses quatorze colonnes).
-- Puis des MUTATIONS de la fonction, des déclencheurs et de l'écrivain, qui doivent chacune faire virer un contrôle.
--
-- Le jeu, dans un dossier JETABLE en trésorerie du cabinet du dossier `test` (préfixe `c0e80000-0000-4000-8000`) : un bien de
-- 30 000 € mis en service le 11/12/2015 sur cinq ans, cédé le 01/06/2018 pour 18 000 € (l'exemple du BOFiP, BOI-BNC-BASE-30-20,
-- § 90 : 14 833,33 € pratiqués, 15 166,67 € de valeur nette), et un second bien cédé le 01/09/2018. Le membre d'équipe d'essai
-- (outils/membre-d-essai/, un simple membre du cabinet) y est affecté ; le chef du cabinet est super-administrateur. Chaque étape
-- se joue dans sa sous-transaction et s'y ANNULE ; le jeu s'annule à la fin, et « rien n'est resté » le relit. Les verdicts
-- voyagent dans un réglage LOCAL à la transaction (`essai.lignes_des_sorties`) : il se joue en UNE transaction (`psql -1`).
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  membre constant text := '3e3b0000-0000-4000-8000-000000000001';
  dt constant uuid := 'c0e80000-0000-4000-8000-0000000000d1';
  nt constant uuid := 'c0e80000-0000-4000-8000-0000000000a1';
  bt constant uuid := 'c0e80000-0000-4000-8000-0000000000b1';
  b2 constant uuid := 'c0e80000-0000-4000-8000-0000000000b2';
  st constant uuid := 'c0e80000-0000-4000-8000-0000000000c1';
  s2 constant uuid := 'c0e80000-0000-4000-8000-0000000000c2';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  appliquee constant boolean := to_regprocedure('public.garder_lignes_de_la_sortie()') is not null;
  -- L'écriture du BOFiP, en trésorerie : le complément (5 mois), la sortie de l'actif.
  sortie_t constant text := '[{"compte":"681100","sens":"debit","montant":2500},{"compte":"281820","sens":"credit","montant":2500},'
    || '{"compte":"281820","sens":"debit","montant":14833.33},{"compte":"657000","sens":"debit","montant":15166.67},'
    || '{"compte":"218200","sens":"credit","montant":30000}]';
  -- L'écrivain appelé par le membre (le rôle de l'API), dans le jeu d'une étape.
  ecrite_par_le_membre constant text := format($q$select set_config('request.jwt.claims', json_build_object('sub', %L, 'role', 'authenticated', 'aal', 'aal2')::text, true);
      set local role authenticated; select public.ecrire_sortie_d_immobilisation(%L, %L); reset role;
      select set_config('request.jwt.claims', '', true);$q$, membre, st, sortie_t);
  -- La dotation 2017 du bien, écrite comme hier par sa fonction (une ligne qui ne cite aucune sortie).
  dotation_2017 constant text := format($q$select set_config('request.jwt.claims', json_build_object('sub', %L, 'role', 'authenticated', 'aal', 'aal2')::text, true);
      set local role authenticated;
      select public.ecrire_dotation_amortissement(%L, 2017, '[{"compte":"681100","sens":"debit","montant":6000},{"compte":"281820","sens":"credit","montant":6000}]');
      reset role; select set_config('request.jwt.claims', '', true);$q$, membre, bt);
  -- 2018 validé, comme la restauration réinsère un exercice : sa ligne de `exercices_valides`.
  valide_2018 constant text := format($q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes,
      nb_ecritures, total_debit, total_credit, empreinte, declaration) values (%L, 2018, now(), %L, 'tresorerie', 0, 0, 0, 0, repeat('0', 64), '{}'::jsonb);$q$, dt, chef);
  -- Une ligne qui cite la sortie, datée du {DATE}, posée par l'API.
  ligne constant text := format($q$insert into ecritures_brouillon (dossier_id, sortie_id, date, compte, libelle, montant, sens, statut)
      values (%L, %L, '{DATE}', '681100', 'essai', 1, 'debit', 'proposee')$q$, dt, st);
  -- La validation de 2018 par `valider_exercice`, ses lignes numérotées par écriture, un libellé par compte.
  valider_2018 constant text := format($q$select valider_exercice(%1$L, 2018,
      (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'journal', 'OD', 'numero', x.n, 'piece_ref', 'P' || x.n,
              'piece_date', x.date, 'compte_lib', 'Compte ' || x.compte)), '[]'::jsonb)
         from (select e.id, e.date, e.compte, dense_rank() over (order by e.date, coalesce(e.sortie_id, e.immobilisation_id)) as n
                 from ecritures_brouillon e where e.dossier_id = %1$L and e.date between '2018-01-01' and '2018-12-31') x),
      '[]'::jsonb, '{}'::jsonb)$q$, dt);
  lignes_de_st constant text := format($q$(select count(*) || ' ' || count(*) filter (where statut = 'validee') from ecritures_brouillon where sortie_id = %L)$q$, st);
  insertion constant text := 'L''écriture d''une sortie ne se passe que par la fonction qui l''écrit.';
  retrait constant text := 'L''écriture d''une sortie ne se retire que par la fonction qui l''écrit, ou avec sa sortie.';
  modification constant text := 'L''écriture d''une sortie ne se modifie que par la fonction qui l''écrit.';
  e record; v_code text; v_msg text; v_obs text;
  verdicts jsonb := '[]'::jsonb;
begin
  if not appliquee then
    perform set_config('essai.lignes_des_sorties', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration ecritures_des_sorties reprise le 06/12/2026 (n° 30, garder_lignes_de_la_sortie)', 'ok', true,
      'observe', 'absente : les lignes d''une sortie ne sont pas encore réservées ; l''essai se joue dès qu''elle y est'))::text, true);
    return;
  end if;
  if exists (select 1 from super_admins where user_id = membre::uuid)
     or not exists (select 1 from super_admins where user_id = chef::uuid)
     or not exists (select 1 from cabinet_admins where user_id = membre::uuid and cabinet_id = cabinet and role <> 'comptable_en_chef') then
    raise exception 'Le jeu a changé : le membre n''est pas un simple membre du cabinet du dossier test, ou le chef n''est pas super-administrateur ; l''essai ne prouverait rien.';
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais) values (dt, 'ESSAI LIGNES DT', cabinet, 'tresorerie', '455000');
    insert into dossier_assignations (user_id, dossier_id) values (membre::uuid, dt);
    insert into natures_immobilisation (id, dossier_id, libelle, duree_annees_defaut, compte_immobilisation) values (nt, dt, 'ESSAI LIGNES NT', 5, '218200');
    insert into immobilisations (id, dossier_id, libelle, valeur, date_acquisition, duree_annees, nature_id) values
      (bt, dt, 'ESSAI LIGNES BT', 30000, '2015-12-11', 5, nt), (b2, dt, 'ESSAI LIGNES B2', 1000, '2017-01-01', 5, nt);
    insert into sorties_d_immobilisations (id, dossier_id, immobilisation_id, nature, date_sortie, prix, quote_part_numerateur,
      quote_part_denominateur, annees_sous_bareme) values
      (st, dt, bt, 'cession', '2018-06-01', 18000, 1, 1, '{}'), (s2, dt, b2, 'cession', '2018-09-01', 500, 1, 1, '{}');

    -- Une étape : {rang, étape, la falsification d'une mutation (nulle : l'étape elle-même), ce que le PROPRIÉTAIRE pose d'abord, qui
    -- fait le geste (`membre` ou `chef` sous la RLS, `proprio` hors d'elle), le geste, ce qu'on relit, le code attendu (`OK` :
    -- accepté) et ce qu'on relit, ou les mots du refus (LIKE)}. Une mutation attend ce que la base ferait SANS ce qu'elle retire : son
    -- verdict juste dit qu'elle mord.
    for e in select * from (values
      (1, '1. le catalogue : trois déclencheurs BEFORE par ligne sous leur when, après la porte ; la fonction en definer, ni anon ni authenticated',
        null, null, 'proprio', 'select 1',
        $q$(select string_agg(t.tgname || ' ' || t.tgtype::text || ' ' || t.tgenabled::text || ' ' || (pg_get_triggerdef(t.oid) like '% WHEN (%')::text, ',' order by t.tgname collate "C")
              from pg_trigger t where t.tgrelid = 'public.ecritures_brouillon'::regclass and t.tgfoid = 'public.garder_lignes_de_la_sortie()'::regprocedure)
           || ' | ' || (select p.prosecdef::text || ' ' || array_to_string(p.proconfig, ',') from pg_proc p where p.oid = 'public.garder_lignes_de_la_sortie()'::regprocedure)
           || ' ' || has_function_privilege('anon', 'public.garder_lignes_de_la_sortie()', 'execute')::text
           || ' ' || has_function_privilege('authenticated', 'public.garder_lignes_de_la_sortie()', 'execute')::text
           || ' | ' || (select string_agg(t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
                         where t.tgrelid = 'public.ecritures_brouillon'::regclass
                           and (t.tgname = '_acces_avant_les_gardes' or t.tgfoid = 'public.garder_lignes_de_la_sortie()'::regprocedure))$q$,
        'OK', 'ecritures_brouillon_sortie_lignes 7 O true,ecritures_brouillon_sortie_lignes_modification 19 O true,ecritures_brouillon_sortie_lignes_retrait 11 O true'
          || ' | true search_path=public false false | _acces_avant_les_gardes,ecritures_brouillon_sortie_lignes,ecritures_brouillon_sortie_lignes_modification,ecritures_brouillon_sortie_lignes_retrait'),
      (2, '2. l''écrivain (le membre) écrit la sortie : cinq lignes, et rend son réglage',
        null, null, 'membre', format('select public.ecrire_sortie_d_immobilisation(%L, %L)', st, sortie_t),
        lignes_de_st || $q$ || ' [' || coalesce(current_setting('jd.ecriture_sortie', true), '') || ']'$q$, 'OK', '5 0 []'),
      (3, '3. LE DÉFAUT : 2018 validé, le membre pose par l''API une ligne qui cite la sortie de 2018, datée du 01/03/2019 : refusée',
        null, ecrite_par_le_membre || valide_2018, 'membre', replace(ligne, '{DATE}', '2019-03-01'), null, '42501', insertion),
      (4, '4. la même, datée du jour de la sortie, 2018 ouvert : refusée', null, ecrite_par_le_membre, 'membre', replace(ligne, '{DATE}', '2018-06-01'),
        null, '42501', insertion),
      (5, '5. le propriétaire hors de la RLS : refusé aussi (une garde, pas une policy)', null, null, 'proprio', replace(ligne, '{DATE}', '2018-06-01'),
        null, '42501', insertion),
      (6, '6. le membre retire une ligne de la sortie : refusé', null, ecrite_par_le_membre, 'membre',
        format($q$delete from ecritures_brouillon where sortie_id = %L and compte = '657000'$q$, st), null, '42501', retrait),
      (7, '7. le membre change le montant d''une ligne de la sortie : refusé', null, ecrite_par_le_membre, 'membre',
        format($q$update ecritures_brouillon set montant = montant + 1 where sortie_id = %L and compte = '657000'$q$, st), null, '42501', modification),
      (8, '8. le membre ôte la sortie d''une de ses lignes : refusé', null, ecrite_par_le_membre, 'membre',
        format($q$update ecritures_brouillon set sortie_id = null where sortie_id = %L and compte = '657000'$q$, st), null, '42501', modification),
      (9, '9. le membre pose la sortie sur la dotation 2017 du bien : refusé', null, dotation_2017, 'membre',
        format($q$update ecritures_brouillon set sortie_id = %L where immobilisation_id = %L$q$, st, bt), null, '42501', modification),
      (10, '10. le réglage d''une AUTRE sortie n''ouvre pas celle-ci : refusé', null,
        format($q$select set_config('jd.ecriture_sortie', %L, true);$q$, s2), 'proprio', replace(ligne, '{DATE}', '2018-06-01'), null, '42501', insertion),
      (11, '11. le super-administrateur insère (la restauration) : accepté', null, ecrite_par_le_membre, 'chef', replace(ligne, '{DATE}', '2018-06-01'),
        lignes_de_st, 'OK', '6 0'),
      (12, '12. la sortie retirée par le membre emporte ses lignes (la cascade)', null, ecrite_par_le_membre, 'membre',
        format('delete from sorties_d_immobilisations where id = %L', st), lignes_de_st, 'OK', '0 0'),
      (13, '13. la suppression du dossier emporte ses lignes', null, ecrite_par_le_membre, 'proprio', format('delete from dossiers where id = %L', dt),
        format($q$(select count(*)::text from ecritures_brouillon where dossier_id = %L)$q$, dt), 'OK', '0'),
      (14, '14. valider_exercice numérote les lignes de la sortie (ses quatorze colonnes passent)', null, ecrite_par_le_membre, 'chef', valider_2018,
        lignes_de_st, 'OK', '5 5'),
      -- ══ Les mutations ══
      (101, 'M1 — sans le déclencheur de l''insertion : la ligne de 2019 d''une sortie de 2018 validé passe (le défaut, 3)',
        'drop trigger ecritures_brouillon_sortie_lignes on public.ecritures_brouillon',
        ecrite_par_le_membre || valide_2018, 'membre', replace(ligne, '{DATE}', '2019-03-01'),
        format($q$(select count(*)::text from ecritures_brouillon where sortie_id = %L and date = '2019-03-01')$q$, st), 'OK', '1'),
      (102, 'M2 — sans l''exception du super-administrateur : la restauration se refuse (11)',
        $q$select 'remplacée'$q$, ecrite_par_le_membre, 'chef', replace(ligne, '{DATE}', '2018-06-01'), null, '42501', insertion),
      (103, 'M3 — sans le passage de la sortie retirée : la cascade se refuse (12)',
        $q$select 'remplacée'$q$, ecrite_par_le_membre, 'membre', format('delete from sorties_d_immobilisations where id = %L', st), null, '42501', retrait),
      (104, 'M4 — la modification sans les colonnes de la validation écartées : valider_exercice se refuse (14)',
        'drop trigger ecritures_brouillon_sortie_lignes_modification on public.ecritures_brouillon; '
          || 'create trigger ecritures_brouillon_sortie_lignes_modification before update on public.ecritures_brouillon for each row '
          || 'when (old.sortie_id is not null or new.sortie_id is not null) execute function public.garder_lignes_de_la_sortie()',
        ecrite_par_le_membre, 'chef', valider_2018, null, '42501', modification),
      (105, 'M5 — l''écrivain sans son réglage : il se refuse (2)',
        $q$select 'remplacée'$q$, null, 'membre', format('select public.ecrire_sortie_d_immobilisation(%L, %L)', st, sortie_t), null, '42501', insertion),
      (106, 'M6 — le réglage de n''importe quelle sortie vaut pour toutes : celui de la seconde ouvre la première (10)',
        $q$select 'remplacée'$q$, format($q$select set_config('jd.ecriture_sortie', %L, true);$q$, s2), 'proprio', replace(ligne, '{DATE}', '2018-06-01'),
        lignes_de_st, 'OK', '1 0')
    ) as t(rang, etape, falsification, pose, qui, geste, relu, code, attendu)
    loop
      v_code := null; v_msg := null; v_obs := null;
      begin
        -- Les falsifications qui remplacent un corps se composent ici, de la définition en base.
        if e.rang = 102 then
          execute replace(pg_get_functiondef('public.garder_lignes_de_la_sortie()'::regprocedure), ' and not public.is_super_admin()', '');
        elsif e.rang = 103 then
          execute replace(pg_get_functiondef('public.garder_lignes_de_la_sortie()'::regprocedure),
            E'\n       or not exists (select 1 from public.sorties_d_immobilisations s where s.id = old.sortie_id)', '');
        elsif e.rang = 105 then
          execute replace(pg_get_functiondef('public.ecrire_sortie_d_immobilisation(uuid, jsonb)'::regprocedure),
            'perform set_config(''jd.ecriture_sortie'', p_sortie_id::text, true);', '');
        elsif e.rang = 106 then
          execute replace(pg_get_functiondef('public.garder_lignes_de_la_sortie()'::regprocedure),
            'if v_reglage is distinct from new.sortie_id::text and not public.is_super_admin() then',
            'if v_reglage = '''' and not public.is_super_admin() then');
        elsif e.falsification is not null then
          execute e.falsification;
        end if;
        if e.pose is not null then execute e.pose; end if;
        if e.qui <> 'proprio' then
          execute 'set local role authenticated';
          perform set_config('request.jwt.claims', json_build_object('sub', case e.qui when 'chef' then chef else membre end,
            'role', 'authenticated', 'aal', 'aal2')::text, true);
        end if;
        execute e.geste;
        execute 'reset role';
        perform set_config('request.jwt.claims', '', true);
        if e.relu is not null then execute 'select ' || e.relu into v_obs; end if;
        raise exception 'ESSAI_OK:%', coalesce(v_obs, '-');
      exception when others then
        get stacked diagnostics v_code = returned_sqlstate, v_msg = message_text;
        if v_msg like 'ESSAI_OK:%' then v_code := 'OK'; v_obs := substr(v_msg, 10); v_msg := null; end if;
      end;
      execute 'reset role';
      perform set_config('request.jwt.claims', '', true);
      verdicts := verdicts || jsonb_build_object('rang', e.rang, 'etape', e.etape,
        'ok', v_code = e.code and (case when e.code = 'OK' then v_obs like e.attendu else v_msg like e.attendu end),
        'observe', v_code || ' ' || coalesce(v_msg, v_obs, '-'));
    end loop;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  verdicts := verdicts || jsonb_build_object('rang', 199, 'etape', '99. rien n''est resté : ni le dossier jetable, ni ses natures, biens, sorties, écritures ou exercices ; la garde et l''écrivain intacts',
    'ok', not exists (select 1 from dossiers where id = dt)
      and not exists (select 1 from natures_immobilisation where id = nt)
      and not exists (select 1 from immobilisations where id in (bt, b2))
      and not exists (select 1 from sorties_d_immobilisations where dossier_id = dt)
      and not exists (select 1 from ecritures_brouillon where dossier_id = dt)
      and not exists (select 1 from exercices_valides where dossier_id = dt)
      and position(' and not public.is_super_admin()' in pg_get_functiondef('public.garder_lignes_de_la_sortie()'::regprocedure)) > 0
      and (select count(*) from pg_trigger t where t.tgfoid = 'public.garder_lignes_de_la_sortie()'::regprocedure) = 3,
    'observe', 'relu');
  perform set_config('essai.lignes_des_sorties', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.lignes_des_sorties')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
