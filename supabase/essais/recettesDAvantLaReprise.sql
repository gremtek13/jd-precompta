-- ESSAI DE `recettes_d_avant_la_reprise` (SORTIE151-Q1 (A) ; la préparée 68 :
-- supabase/preparees/20261220161700_recettes_d_avant_la_reprise.sql). À REJOUER après la migration, et après toute migration qui
-- touche sa table, sa garde, `frontiere_validation`, `cle_validation`, `dossiers.premiere_annee_tenue` ou la porte d'accès. SANS LA
-- MIGRATION (la table absente du catalogue), il se dit EN ATTENTE.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   1. LE CATALOGUE : les colonnes, les contraintes, la policy du cabinet (`to authenticated`, la restrictive de la double
--      authentification mise à part), les déclencheurs — la porte d'abord, la garde security definer sur toute écriture —, la
--      garde qu'aucun rôle de session n'exécute ;
--   2. LE CABINET (le membre d'équipe des essais, qui n'est pas super-administrateur) pose les recettes des deux années qui
--      précèdent la première année tenue, les change et les retire ; l'auteur et les dates tenus par la base ; le super-
--      administrateur (la restauration) les redit à l'insertion, et passe les refus de l'année ;
--   3. LES REFUS DE LA GARDE : une année hors des deux qui précèdent la première année tenue, un dossier sans première année
--      tenue, l'année d'un exercice validé, une ligne qui change d'année ou de dossier ; une ligne sortie de la fenêtre (la
--      première année tenue avancée depuis) ne change plus, même au super-administrateur, et se retire encore ;
--   4. LE GEL : une ligne dont les deux exercices qui la lisent sont validés ne se pose, ne change ni ne se retire plus ; celle dont
--      un seul l'est change encore, et se pose encore ;
--   5. LE CLIENT, sa case « Dossier » cochée, ne la pose pas (la porte, 42501), ne la voit, ne la change ni ne la retire ;
--      l'anonyme ne la pose pas ;
--   6. LES CONTRAINTES DE LIGNE, chacune sous son nom ; 7. la suppression du dossier emporte ses recettes, gelées comprises (la
--      garde laisse passer la cascade) ; 8. rien n'est resté.
--
-- Deux dossiers jetables du cabinet du dossier `test` (préfixe `c0e31510-0000-4000-8000`) : DA, où tout se joue (première année
-- tenue 2025), et DS, vers lequel une ligne ne passe pas. Chaque étape se joue dans sa sous-transaction et s'y ANNULE ; le jeu
-- s'annule à la fin, et « rien n'est resté » le relit. Les verdicts voyagent dans un réglage LOCAL à la transaction
-- (`essai.recettes_d_avant_la_reprise`) : le fichier se joue d'un seul appel, ne crée ni table ni fonction, ne contient aucune
-- instruction de suppression hors des gestes éprouvés (annulés), chacune sous son `where`, et ne rend rien qui dépende d'une ligne
-- hors de ses dossiers. Hors de l'outil d'exécution, il se joue en UNE transaction (`psql -1`), sur une réplique.
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  -- Le membre d'équipe des essais (ESSAIS-Q1), qui n'est pas super-administrateur : la base impose ce qu'il dit des traces.
  membre constant text := '3e3b0000-0000-4000-8000-000000000001';
  da constant text := 'c0e31510-0000-4000-8000-0000000000d1';
  ds constant text := 'c0e31510-0000-4000-8000-0000000000d2';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  appliquee constant boolean := to_regclass('public.recettes_d_avant_la_reprise') is not null;
  -- L'exercice {A} de DA validé, posé hors de la RLS par le propriétaire (la forme de l'essai des déductions du médecin).
  valide constant text := $q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes,
    nb_ecritures, total_debit, total_credit, empreinte, declaration) values ('{DA}', {A}, now(), '{CHEF}', 'tresorerie', 0, 0, 0, 0,
    repeat('0', 64), '{}'::jsonb);$q$;
  -- Les recettes de l'année {A} de DA, posées par qui joue le geste.
  ligne constant text := $q$insert into recettes_d_avant_la_reprise (dossier_id, annee, recettes_centimes) values ('{DA}', {A}, 5000000);$q$;
  premiere_2024 constant text := $q$update dossiers set premiere_annee_tenue = 2024 where id = '{DA}';$q$;
  -- L'accès du client d'essai à DA, sa case « Dossier » cochée : la lecture la plus large qu'un client ait (B6c).
  acces_dossier constant text := $q$insert into memberships (dossier_id, user_id, role, droit_dossier) values ('{DA}', '{CLIENT}', 'client', true);$q$;
  de_da constant text := $q$ from recettes_d_avant_la_reprise where dossier_id = '{DA}'$q$;
  e record; v_code text; v_msg text; v_obs text;
  verdicts jsonb := '[]'::jsonb;
begin
  if not appliquee then
    perform set_config('essai.recettes_d_avant_la_reprise', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration recettes_d_avant_la_reprise (SORTIE151-Q1 (A))', 'ok', true,
      'observe', 'absente : les recettes d''avant la reprise ne se saisissent pas encore ; l''essai se joue dès qu''elle y est'))::text, true);
    return;
  end if;
  if exists (select 1 from super_admins where user_id = membre::uuid) or not exists (select 1 from super_admins where user_id = chef::uuid)
     or not exists (select 1 from cabinet_admins where user_id = membre::uuid and cabinet_id = cabinet) then
    raise exception 'ESSAI_IMPOSSIBLE : le membre d''essai est super-administrateur ou hors du cabinet de test, ou le chef ne l''est plus';
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, premiere_annee_tenue) values
      (da::uuid, 'ESSAI RECETTES DA', cabinet, 'tresorerie', '455000', 2025),
      (ds::uuid, 'ESSAI RECETTES DS', cabinet, 'tresorerie', '455000', 2025);
    insert into dossier_assignations (dossier_id, user_id) values (da::uuid, membre::uuid);

    -- Une étape : {rang, étape, ce que le PROPRIÉTAIRE pose d'abord, qui fait le geste (`membre`, `chef`, `client` ou `anon` sous
    -- la RLS, `proprio` hors d'elle), le geste, ce que le propriétaire relit s'il est accepté, ce qu'on attend : `OK ` suivi de ce
    -- qu'on relit, ou le code et les mots du refus (un `%` s'y lit comme dans LIKE)}.
    for e in select * from (values
      (1, '1. le catalogue : colonnes, contraintes, policy du cabinet, déclencheurs (la porte d''abord), la garde qu''aucun rôle de session n''exécute',
        null, 'proprio', null,
        $q$(select string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull::text || ' ' || a.atthasdef::text, ', ' order by a.attnum)
             from pg_attribute a where a.attrelid = 'public.recettes_d_avant_la_reprise'::regclass and a.attnum > 0 and not a.attisdropped)
           || ' | ' || (select string_agg(c.conname, ',' order by c.conname collate "C") from pg_constraint c
                         where c.conrelid = 'public.recettes_d_avant_la_reprise'::regclass)
           || ' | ' || (select string_agg(p.polname || ' ' || p.polcmd::text || ' ' || p.polpermissive::text || ' ' || pg_get_expr(p.polqual, p.polrelid)
                                          || ' ' || pg_get_expr(p.polwithcheck, p.polrelid)
                                          || ' ' || (select string_agg(r::regrole::text, ',') from unnest(p.polroles) r), ' ; ' order by p.polname)
                         from pg_policy p where p.polrelid = 'public.recettes_d_avant_la_reprise'::regclass and not (p.polname = 'deux_facteurs' and not p.polpermissive))
           || ' | ' || (select string_agg(t.tgname || ' ' || t.tgtype::text || ' ' || p.proname || ' ' || p.prosecdef::text, ' ; ' order by t.tgname collate "C")
                         from pg_trigger t join pg_proc p on p.oid = t.tgfoid
                        where t.tgrelid = 'public.recettes_d_avant_la_reprise'::regclass and not t.tgisinternal)
           || ' | ' || (has_function_privilege('authenticated', 'public.garder_recettes_d_avant_la_reprise()', 'execute')
                        or has_function_privilege('anon', 'public.garder_recettes_d_avant_la_reprise()', 'execute'))::text$q$,
        'OK id uuid true true, dossier_id uuid true false, annee integer true false, recettes_centimes bigint true false, '
          || 'cree_par uuid false true, cree_le timestamp with time zone true true, modifiee_le timestamp with time zone true true'
          || ' | recettes_d_avant_la_reprise_annee,recettes_d_avant_la_reprise_dossier_id_fkey,recettes_d_avant_la_reprise_montant,'
          || 'recettes_d_avant_la_reprise_pkey,recettes_d_avant_la_reprise_une_par_annee'
          || ' | recettes_d_avant_la_reprise_cabinet * true admin_du_dossier(dossier_id) admin_du_dossier(dossier_id) authenticated'
          || ' | _acces_avant_les_gardes 23 acces_avant_les_gardes false ; recettes_d_avant_la_reprise_garde 31 garder_recettes_d_avant_la_reprise true'
          || ' | false'),
      (2, '2. le membre pose les recettes de 2023 et de 2024 (première année tenue 2025) : acceptées, l''auteur et les dates posés par la base',
        null, 'membre', replace(ligne, '{A}', '2023') || $q$insert into recettes_d_avant_la_reprise (dossier_id, annee, recettes_centimes) values ('{DA}', 2024, 0);$q$,
        $q$(select count(*)::text || ' ' || bool_and(cree_par = '{MEMBRE}')::text || ' ' || bool_and(cree_le = now() and modifiee_le = now())::text$q$ || de_da || ')',
        'OK 2 true true'),
      (3, '2b. le membre dit un autre auteur et d''autres dates : la base les remplace',
        null, 'membre', $q$insert into recettes_d_avant_la_reprise (dossier_id, annee, recettes_centimes, cree_par, cree_le, modifiee_le)
          values ('{DA}', 2024, 1, '{CLIENT}', '2001-02-03 04:05:06+00', '2001-02-03 04:05:06+00');$q$,
        $q$(select (cree_par = '{MEMBRE}' and cree_le = now() and modifiee_le = now())::text$q$ || de_da || ')', 'OK true'),
      (4, '2c. le super-administrateur (le chef : la restauration) redit l''auteur et les dates : gardés',
        null, 'chef', $q$insert into recettes_d_avant_la_reprise (dossier_id, annee, recettes_centimes, cree_par, cree_le, modifiee_le)
          values ('{DA}', 2024, 1, '{CLIENT}', '2001-02-03 04:05:06+00', '2001-02-04 04:05:06+00');$q$,
        $q$(select (cree_par = '{CLIENT}' and cree_le = '2001-02-03 04:05:06+00' and modifiee_le = '2001-02-04 04:05:06+00')::text$q$ || de_da || ')', 'OK true'),
      (5, '2d. le super-administrateur (la restauration) pose une année hors des deux, dans un dossier sans première année tenue : acceptée',
        $q$update dossiers set premiere_annee_tenue = null where id = '{DA}';$q$, 'chef', replace(ligne, '{A}', '2019'),
        $q$(select string_agg(annee::text, ',')$q$ || de_da || ')', 'OK 2019'),
      (6, '2e. le membre change des recettes ouvertes : acceptées, l''auteur et la création inchangés, la modification à l''instant',
        replace(ligne, '{A}', '2024'), 'membre', $q$update recettes_d_avant_la_reprise set recettes_centimes = 7000000, cree_par = '{CLIENT}', cree_le = '2001-02-03 04:05:06+00' where dossier_id = '{DA}' and annee = 2024;$q$,
        $q$(select recettes_centimes::text || ' ' || (cree_par is null and cree_le = now() and modifiee_le = now())::text$q$ || de_da || ')', 'OK 7000000 true'),
      (7, '2f. le membre retire des recettes ouvertes : retirées',
        replace(ligne, '{A}', '2024'), 'membre', $q$delete from recettes_d_avant_la_reprise where dossier_id = '{DA}' and annee = 2024;$q$,
        $q$(select count(*)::text$q$ || de_da || ')', 'OK 0'),
      -- La première année tenue avancée à 2026 après la pose de 2023 : la ligne sort de la fenêtre ; elle ne change plus, même au
      -- super-administrateur (la restauration n'est qu'une INSERTION), et se retire encore.
      (28, '3g. une ligne sortie de la fenêtre (la première année tenue avancée) ne change plus, même au super-administrateur',
        replace(ligne, '{A}', '2023') || $q$update dossiers set premiere_annee_tenue = 2026 where id = '{DA}';$q$, 'chef',
        $q$update recettes_d_avant_la_reprise set recettes_centimes = 1 where dossier_id = '{DA}' and annee = 2023;$q$, null,
        '23514 Seules les recettes des deux années qui précèdent la première année tenue (2024 et 2025) se saisissent ici.'),
      (29, '3h. la même ligne se retire encore',
        replace(ligne, '{A}', '2023') || $q$update dossiers set premiere_annee_tenue = 2026 where id = '{DA}';$q$, 'membre',
        $q$delete from recettes_d_avant_la_reprise where dossier_id = '{DA}' and annee = 2023;$q$,
        $q$(select count(*)::text$q$ || de_da || ')', 'OK 0'),
      (8, '3. une année avant les deux qui précèdent la première année tenue : refusée',
        null, 'membre', replace(ligne, '{A}', '2022'), null,
        '23514 Seules les recettes des deux années qui précèdent la première année tenue (2023 et 2024) se saisissent ici.'),
      (9, '3b. la première année tenue elle-même : refusée',
        null, 'membre', replace(ligne, '{A}', '2025'), null,
        '23514 Seules les recettes des deux années qui précèdent la première année tenue (2023 et 2024) se saisissent ici.'),
      (10, '3c. un dossier dont la première année tenue n''est pas dite : refusée',
        $q$update dossiers set premiere_annee_tenue = null where id = '{DA}';$q$, 'membre', replace(ligne, '{A}', '2024'), null,
        '23514 Les recettes d''avant la reprise ne se saisissent que dans un dossier dont la première année tenue est dite (onglet Informations).'),
      (11, '3d. l''année d''un exercice validé : refusée, sa 2035 validée fait foi',
        replace(valide, '{A}', '2024'), 'membre', replace(ligne, '{A}', '2024'), null,
        '23514 L''exercice 2024 est validé : ses recettes se lisent dans sa 2035 validée, elles ne se saisissent pas ici.'),
      (12, '3e. une ligne qui change d''année : refusée',
        replace(ligne, '{A}', '2023'), 'membre', $q$update recettes_d_avant_la_reprise set annee = 2024 where dossier_id = '{DA}' and annee = 2023;$q$, null,
        '23514 Les recettes d''avant la reprise ne changent ni de dossier ni d''année%'),
      (13, '3f. une ligne qui change de dossier (le super-administrateur, qui a les deux) : refusée',
        replace(ligne, '{A}', '2023'), 'chef', $q$update recettes_d_avant_la_reprise set dossier_id = '{DS}' where dossier_id = '{DA}' and annee = 2023;$q$, null,
        '23514 Les recettes d''avant la reprise ne changent ni de dossier ni d''année%'),
      (14, '4. gel : 2024 validé (première année tenue 2024), les recettes de 2022 ne se posent plus — 2023 et 2024 les lisent',
        premiere_2024 || replace(valide, '{A}', '2024'), 'membre', replace(ligne, '{A}', '2022'), null,
        '23514 Les recettes de 2022 ne se saisissent plus : les exercices 2023 et 2024, les seuls qui les lisent, sont validés.'),
      (15, '4b. 2024 validé : les recettes de 2023 se posent encore — 2025 les lit, ouvert',
        premiere_2024 || replace(valide, '{A}', '2024'), 'membre', replace(ligne, '{A}', '2023'),
        $q$(select string_agg(annee::text, ',')$q$ || de_da || ')', 'OK 2023'),
      (16, '4c. 2024 validé : les recettes de 2022, posées avant, ne changent plus',
        premiere_2024 || replace(ligne, '{A}', '2022') || replace(valide, '{A}', '2024'), 'membre',
        $q$update recettes_d_avant_la_reprise set recettes_centimes = 1 where dossier_id = '{DA}' and annee = 2022;$q$, null,
        '23514 Les recettes de 2022 ne changent plus : les exercices 2023 et 2024, les seuls qui les lisent, sont validés.'),
      (17, '4d. 2024 validé : les recettes de 2022 ne se retirent plus, au membre comme au propriétaire hors de la RLS',
        premiere_2024 || replace(ligne, '{A}', '2022') || replace(valide, '{A}', '2024'), 'proprio',
        $q$delete from recettes_d_avant_la_reprise where dossier_id = '{DA}' and annee = 2022;$q$, null,
        '23514 Les recettes de 2022 ne se retirent plus : les exercices 2023 et 2024, les seuls qui les lisent, sont validés.'),
      (18, '4e. 2024 validé : celles de 2023, posées avant, changent et se retirent encore',
        premiere_2024 || replace(ligne, '{A}', '2023') || replace(valide, '{A}', '2024'), 'membre',
        $q$update recettes_d_avant_la_reprise set recettes_centimes = 1 where dossier_id = '{DA}' and annee = 2023;
           delete from recettes_d_avant_la_reprise where dossier_id = '{DA}' and annee = 2023;$q$,
        $q$(select count(*)::text$q$ || de_da || ')', 'OK 0'),
      (19, '4f. 2024 et 2025 validés : celles de 2023 ne changent plus',
        premiere_2024 || replace(ligne, '{A}', '2023') || replace(valide, '{A}', '2024') || replace(valide, '{A}', '2025'), 'membre',
        $q$update recettes_d_avant_la_reprise set recettes_centimes = 1 where dossier_id = '{DA}' and annee = 2023;$q$, null,
        '23514 Les recettes de 2023 ne changent plus : les exercices 2024 et 2025, les seuls qui les lisent, sont validés.'),
      -- Une année que la garde refuserait (2022) : le refus du client est celui de la porte, jamais un mot de la garde.
      (20, '5. le client du dossier, sa case « Dossier » cochée, ne pose pas de recettes : la porte (42501), avant tout mot de la garde',
        acces_dossier, 'client', replace(ligne, '{A}', '2022'), null, '42501 %'),
      (21, '5b. le client, sa case « Dossier » cochée, ne les voit, ne les change ni ne les retire',
        acces_dossier || replace(ligne, '{A}', '2024'), 'client',
        $q$do $v$ begin if exists (select 1 from public.recettes_d_avant_la_reprise) then raise exception 'VUES'; end if; end $v$;
           update recettes_d_avant_la_reprise set recettes_centimes = 1 where dossier_id = '{DA}';
           delete from recettes_d_avant_la_reprise where dossier_id = '{DA}' and annee = 2024;$q$,
        $q$(select count(*)::text || ' ' || min(recettes_centimes)::text$q$ || de_da || ')', 'OK 1 5000000'),
      (22, '5c. l''anonyme ne pose pas de recettes (42501)',
        null, 'anon', replace(ligne, '{A}', '2024'), null, '42501 %'),
      (23, '6. une seconde ligne de la même année : refusée par la contrainte d''unicité',
        replace(ligne, '{A}', '2024'), 'membre', replace(ligne, '{A}', '2024'), null, '23505 %recettes_d_avant_la_reprise_une_par_annee%'),
      (24, '6b. une année hors de 1998 à 2099 (la restauration, qui passe la garde de l''année) : refusée par sa contrainte',
        null, 'chef', replace(ligne, '{A}', '1997'), null, '23514 %recettes_d_avant_la_reprise_annee%'),
      (25, '6c. un montant négatif : refusé par sa contrainte',
        null, 'membre', $q$insert into recettes_d_avant_la_reprise (dossier_id, annee, recettes_centimes) values ('{DA}', 2024, -1);$q$, null,
        '23514 %recettes_d_avant_la_reprise_montant%'),
      (26, '6d. un montant au-delà de 999 999 999 999 centimes : refusé ; la borne elle-même, acceptée',
        $q$insert into recettes_d_avant_la_reprise (dossier_id, annee, recettes_centimes) values ('{DA}', 2023, 999999999999);$q$, 'membre',
        $q$insert into recettes_d_avant_la_reprise (dossier_id, annee, recettes_centimes) values ('{DA}', 2024, 1000000000000);$q$, null,
        '23514 %recettes_d_avant_la_reprise_montant%'),
      -- Un dossier qui porte un exercice validé ne se supprime qu'après le téléchargement de ses paquets d'archive (INAL5) : on
      -- les enregistre d'abord, à l'empreinte de chaque exercice. Les recettes de 2022 et de 2023, gelées par 2024 et 2025
      -- validés, partent avec le dossier : la garde laisse passer la cascade avant tout jugement du gel.
      (27, '7. la suppression du dossier emporte ses recettes, gelées comprises : la garde laisse passer la cascade',
        premiere_2024 || replace(ligne, '{A}', '2022') || replace(ligne, '{A}', '2023') || replace(valide, '{A}', '2024') || replace(valide, '{A}', '2025')
          || $q$insert into paquets_d_archive_telecharges (dossier_id, annee, empreinte_exercice, empreinte_du_manifeste, nb_fichiers,
               nb_non_verifiees, telecharge_par) select dossier_id, annee, empreinte, repeat('0', 64), 2, 0, '{CHEF}'::uuid
               from exercices_valides where dossier_id = '{DA}';$q$,
        'proprio', $q$delete from dossiers where id = '{DA}';$q$,
        $q$(select count(*)::text$q$ || de_da || ')', 'OK 0')
    ) as t(rang, etape, pre, qui, geste, relu, attendu) order by rang loop
      v_code := null; v_msg := null; v_obs := null;
      begin
        if e.pre is not null then
          execute replace(replace(replace(replace(replace(e.pre, '{DA}', da), '{DS}', ds), '{CHEF}', chef), '{CLIENT}', client), '{MEMBRE}', membre);
        end if;
        if e.qui = 'anon' then
          set local role anon;
          perform set_config('request.jwt.claims', '{"role":"anon"}', true);
        elsif e.qui <> 'proprio' then
          set local role authenticated;
          perform set_config('request.jwt.claims', json_build_object('sub', case e.qui when 'chef' then chef when 'client' then client else membre end,
            'role', 'authenticated')::text, true);
        end if;
        begin
          if e.geste is not null then
            execute replace(replace(replace(replace(replace(e.geste, '{DA}', da), '{DS}', ds), '{CHEF}', chef), '{CLIENT}', client), '{MEMBRE}', membre);
          end if;
          v_code := 'OK';
        exception when others then
          v_code := sqlstate; v_msg := sqlerrm;
        end;
        reset role;
        perform set_config('request.jwt.claims', '', true);
        if v_code = 'OK' and e.relu is not null then
          execute 'select ' || replace(replace(replace(replace(e.relu, '{DA}', da), '{CHEF}', chef), '{CLIENT}', client), '{MEMBRE}', membre) into v_obs;
          v_obs := 'OK ' || coalesce(v_obs, 'nul');
        elsif v_code = 'OK' then
          v_obs := 'OK';
        else
          v_obs := v_code || ' ' || v_msg;
        end if;
        raise exception 'ANNULATION_ETAPE';
      exception when others then
        if sqlerrm <> 'ANNULATION_ETAPE' then v_obs := 'ERREUR ' || sqlstate || ' ' || sqlerrm; end if;
      end;
      reset role;
      verdicts := verdicts || jsonb_build_object('rang', e.rang, 'etape', e.etape, 'ok', v_obs like e.attendu, 'observe', v_obs);
    end loop;
    raise exception 'ANNULATION_DU_JEU';
  exception when others then
    if sqlerrm <> 'ANNULATION_DU_JEU' then
      verdicts := verdicts || jsonb_build_object('rang', 98, 'etape', 'le jeu', 'ok', false, 'observe', sqlstate || ' ' || sqlerrm);
    end if;
  end;
  reset role;

  -- 8. Rien n'est resté.
  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '8. rien n''est resté : ni dossier jetable, ni recettes, ni exercice validé',
    'ok', not exists (select 1 from dossiers where id in (da::uuid, ds::uuid))
      and not exists (select 1 from recettes_d_avant_la_reprise where dossier_id in (da::uuid, ds::uuid))
      and not exists (select 1 from exercices_valides where dossier_id in (da::uuid, ds::uuid)),
    'observe', 'relu');
  perform set_config('essai.recettes_d_avant_la_reprise', verdicts::text, true);
end
$essai$;

-- Un verdict nul est une faute : une comparaison à un nul ne passe jamais pour juste.
select v.rang, v.etape, coalesce(v.ok, false) as ok, coalesce(v.observe, 'nul') as observe
from jsonb_to_recordset(current_setting('essai.recettes_d_avant_la_reprise')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
