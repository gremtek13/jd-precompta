-- LES DONNÉES DES DÉDUCTIONS DU MÉDECIN CONVENTIONNÉ DE SECTEUR I, EN BASE (conception 67, MEDS2 ; la migration préparée
-- `deductions_du_medecin`, supabase/preparees/20261207154518_deductions_du_medecin.sql). Le récit : HISTORIQUE.md, « 04/12/2026 —
-- LES DONNÉES DES DÉDUCTIONS DU MÉDECIN, EN BASE (PRÉPARÉE 31) ». À rejouer après toute migration qui touche
-- `deductions_du_medecin`, sa garde, `frontiere_validation`, `exercice_fige` ou la porte d'accès. SANS LA MIGRATION (la table
-- absente du catalogue), il se dit EN ATTENTE.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   1. LE CATALOGUE : les colonnes (type, nullité, défaut), les contraintes, la policy du cabinet (`to authenticated`), les
--      déclencheurs — la porte d'abord, la garde security definer sur toute écriture —, la garde qu'aucun rôle de session
--      n'exécute ;
--   2. LE CABINET pose la ligne d'une année, toute dite ou rien encore dit, aux bornes de l'année et du montant et sous chaque
--      valeur des trois listes, la change et la retire ; la date de la saisie de l'option tenue par la base (nulle sans option,
--      celle qui est dite à la pose, l'instant de chaque changement de l'option, et rien d'autre ne la déplace) ; `modifiee_le`
--      tenue par la base ; le client ne la pose pas (la porte, 42501), ne la voit, ne la change ni ne la retire ;
--   6. MEDS2-Q4 (B), tranchée le 07/12/2026 : l'auteur, la création, `modifiee_le` et la date de l'option tenus par la base —
--      le membre d'équipe des essais (outils/membre-d-essai/, pas super-administrateur, assigné à DA dans la transaction) les
--      dit, la base les remplace ; le chef, super-administrateur (la restauration), les redit à l'insertion, gardés ; une
--      modification ne déplace ni l'auteur ni la création, pas même celle du super-administrateur ;
--   3. LES REFUS DE LA GARDE : une ligne qui change de dossier ou d'année ;
--   4. LES CONTRAINTES DE LIGNE, chacune sous son nom : une seconde ligne de la même année, une année hors de 2023 à 2100, un
--      secteur, une catégorie ou un dépôt hors de leur liste, des honoraires négatifs ou au-delà de 999 999 999 999 centimes ;
--   5. LE FIGEMENT : un exercice 2025 validé — une ligne de 2025 ne se pose, ne change (ni son option, ni son année) ni ne se
--      retire plus, au chef comme au propriétaire hors de la RLS ; 2024, figée par la validation de 2025, non plus ; une ligne de
--      2026 change encore ; la suppression du dossier emporte tout.
--
-- Deux dossiers jetables du cabinet du dossier `test` (préfixe `c0e31000-0000-4000-8000`) : DA, où tout se joue, et DS, vers
-- lequel une ligne ne passe pas. Chaque étape se joue dans sa sous-transaction et s'y ANNULE ; le jeu s'annule à la fin, et
-- « rien n'est resté » le relit. Les verdicts voyagent dans un réglage LOCAL à la transaction (`essai.deductions_du_medecin`) : le
-- fichier se joue d'un seul appel, ne crée ni table ni fonction, ne contient aucune instruction de suppression hors des gestes
-- éprouvés (annulés), et ne rend rien qui dépende d'une ligne hors de ses dossiers. Hors de l'outil d'exécution, il se joue en
-- UNE transaction (`psql -1`), sur une réplique.
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  -- Le membre d'équipe des essais (ESSAIS-Q1), qui n'est pas super-administrateur : la base impose ce qu'il dit des traces.
  membre constant text := '3e3b0000-0000-4000-8000-000000000001';
  da constant text := 'c0e31000-0000-4000-8000-0000000000d1';
  ds constant text := 'c0e31000-0000-4000-8000-0000000000d2';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  appliquee constant boolean := to_regclass('public.deductions_du_medecin') is not null;
  valide_2025 constant text := $q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes,
    nb_ecritures, total_debit, total_credit, empreinte, declaration) values ('{DA}', 2025, now(), '{CHEF}', 'tresorerie', 0, 0, 0, 0,
    repeat('0', 64), '{}'::jsonb);$q$;
  -- La ligne de l'année {A}, toute dite : un omnipraticien de secteur I qui a choisi les 2 %, 25 000 € d'honoraires
  -- conventionnels, la 2035 pas encore déposée.
  ligne constant text := $q$insert into deductions_du_medecin (dossier_id, annee, secteur, categorie, option_2_pourcent,
    honoraires_conventionnels_centimes, depot_de_la_2035) values ('{DA}', {A}, 'secteur_1', 'omnipraticien', true, 2500000,
    'pas_encore_deposee');$q$;
  -- La ligne de 2026 dont l'option {O} est dite AVEC sa date (la forme d'une restauration).
  datee constant text := $q$insert into deductions_du_medecin (dossier_id, annee, option_2_pourcent, option_2_pourcent_saisie_le,
    honoraires_conventionnels_centimes) values ('{DA}', 2026, {O}, '2001-02-03 04:05:06+00', 2500000);$q$;
  -- La même, posée sous la session du super-administrateur (le chef) : la forme d'une restauration, qui garde la date (MEDS2-Q4 (B)).
  restauree constant text := $q$select set_config('request.jwt.claims', '{"sub": "{CHEF}", "role": "authenticated"}', true);$q$
    || datee || $q$ select set_config('request.jwt.claims', '', true);$q$;
  de_da constant text := $q$ from deductions_du_medecin where dossier_id = '{DA}')$q$;
  e record; v_code text; v_msg text; v_obs text; v_textes text[];
  verdicts jsonb := '[]'::jsonb;
begin
  if not appliquee then
    perform set_config('essai.deductions_du_medecin', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration deductions_du_medecin (conception 67, MEDS2)', 'ok', true,
      'observe', 'absente : les conditions des déductions du médecin ne se gardent pas encore ; l''essai se joue dès qu''elle y est'))::text, true);
    return;
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais) values
      (da::uuid, 'ESSAI DEDUCTIONS DA', cabinet, 'tresorerie', '455000'),
      (ds::uuid, 'ESSAI DEDUCTIONS DS', cabinet, 'tresorerie', '455000');
    insert into dossier_assignations (dossier_id, user_id) values (da::uuid, membre::uuid);

    -- Une étape : {rang, étape, ce que le PROPRIÉTAIRE pose d'abord, qui fait le geste (`chef` ou `client` sous la RLS,
    -- `proprio` hors d'elle), le geste, ce qu'on relit, le code attendu (`OK` : accepté) et ce qu'on relit, ou les mots du refus
    -- (un `%` s'y lit comme dans LIKE)}.
    for e in select * from (values
      (1, '1. le catalogue : colonnes, contraintes, policy du cabinet, déclencheurs (la porte d''abord), la garde qu''aucun rôle de session n''exécute',
        null, 'proprio', null,
        $q$(select string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull::text || ' ' || a.atthasdef::text, ', ' order by a.attnum)
             from pg_attribute a where a.attrelid = 'public.deductions_du_medecin'::regclass and a.attnum > 0 and not a.attisdropped)
           || ' | ' || (select string_agg(c.conname, ',' order by c.conname collate "C") from pg_constraint c
                         where c.conrelid = 'public.deductions_du_medecin'::regclass)
           || ' | ' || (select string_agg(p.polname || ' ' || p.polcmd::text || ' ' || p.polpermissive::text || ' ' || pg_get_expr(p.polqual, p.polrelid)
                                          || ' ' || pg_get_expr(p.polwithcheck, p.polrelid)
                                          || ' ' || (select string_agg(r::regrole::text, ',') from unnest(p.polroles) r), ' ; ' order by p.polname)
                         from pg_policy p where p.polrelid = 'public.deductions_du_medecin'::regclass and not (p.polname = 'deux_facteurs' and not p.polpermissive))
           || ' | ' || (select string_agg(t.tgname || ' ' || t.tgtype::text || ' ' || p.proname || ' ' || p.prosecdef::text, ' ; ' order by t.tgname collate "C")
                         from pg_trigger t join pg_proc p on p.oid = t.tgfoid
                        where t.tgrelid = 'public.deductions_du_medecin'::regclass and not t.tgisinternal)
           || ' | ' || (has_function_privilege('authenticated', 'public.garder_deductions_du_medecin()', 'execute')
                        or has_function_privilege('anon', 'public.garder_deductions_du_medecin()', 'execute'))::text$q$,
        'OK', 'id uuid true true, dossier_id uuid true false, annee integer true false, secteur text false false, categorie text false false, '
          || 'option_2_pourcent boolean false false, option_2_pourcent_saisie_le timestamp with time zone false false, '
          || 'honoraires_conventionnels_centimes bigint false false, depot_de_la_2035 text false false, cree_par uuid false true, '
          || 'cree_le timestamp with time zone true true, modifiee_le timestamp with time zone true true'
          || ' | deductions_du_medecin_annee,deductions_du_medecin_categorie,deductions_du_medecin_depot,deductions_du_medecin_dossier_id_fkey,'
          || 'deductions_du_medecin_honoraires,deductions_du_medecin_pkey,deductions_du_medecin_secteur,deductions_du_medecin_un_par_exercice'
          || ' | deductions_du_medecin_cabinet * true admin_du_dossier(dossier_id) admin_du_dossier(dossier_id) authenticated'
          || ' | _acces_avant_les_gardes 23 acces_avant_les_gardes false ; deductions_du_medecin_garde 31 garder_deductions_du_medecin true'
          || ' | false'),
      (2, '2. le chef pose la ligne 2026, l''option dite sans sa date : acceptée telle qu''il la dit, la date posée par la base',
        null, 'chef', replace(ligne, '{A}', '2026'),
        $q$(select secteur || ' ' || categorie || ' ' || option_2_pourcent::text || ' ' || honoraires_conventionnels_centimes || ' ' || depot_de_la_2035
             || ' ' || (option_2_pourcent_saisie_le = now())::text$q$ || de_da, 'OK', 'secteur_1 omnipraticien true 2500000 pas_encore_deposee true'),
      (3, '2b. une ligne où rien n''est encore dit : acceptée, toute nulle',
        null, 'chef', $q$insert into deductions_du_medecin (dossier_id, annee) values ('{DA}', 2026);$q$,
        $q$(select (secteur is null and categorie is null and option_2_pourcent is null and option_2_pourcent_saisie_le is null
             and honoraires_conventionnels_centimes is null and depot_de_la_2035 is null)::text$q$ || de_da, 'OK', 'true'),
      (4, '2c. les bornes de l''année (2023, 2100) et du montant (0, 999 999 999 999), chaque valeur des trois listes : acceptées',
        null, 'chef', $q$insert into deductions_du_medecin (dossier_id, annee, secteur, categorie, honoraires_conventionnels_centimes, depot_de_la_2035) values
          ('{DA}', 2023, 'secteur_2', 'specialiste_medical', 0, 'deposee_dans_le_delai'),
          ('{DA}', 2024, 'non_conventionne', 'chirurgien', 999999999999, 'deposee_hors_delai'),
          ('{DA}', 2100, 'secteur_1', 'electroradiologiste_qualifie', 1, 'pas_encore_deposee');$q$,
        $q$(select count(*)::text$q$ || de_da, 'OK', '3'),
      (5, '2d. l''option non dite : sa date reste nulle, même dite',
        null, 'chef', replace(datee, '{O}', 'null'),
        $q$(select (option_2_pourcent_saisie_le is null)::text$q$ || de_da, 'OK', 'true'),
      (6, '2e. le super-administrateur (le chef : la restauration) dit l''option avec sa date : la date est gardée (MEDS2-Q4 (B))',
        null, 'chef', replace(datee, '{O}', 'false'),
        $q$(select option_2_pourcent::text || ' ' || (option_2_pourcent_saisie_le = '2001-02-03 04:05:06+00')::text$q$ || de_da, 'OK', 'false true'),
      (7, '2f. une autre donnée change, l''option non : sa date ne bouge pas, même dite',
        replace(restauree, '{O}', 'true'), 'chef',
        $q$update deductions_du_medecin set honoraires_conventionnels_centimes = 100, option_2_pourcent_saisie_le = '2010-01-01' where dossier_id = '{DA}';$q$,
        $q$(select (option_2_pourcent_saisie_le = '2001-02-03 04:05:06+00')::text || ' ' || honoraires_conventionnels_centimes$q$ || de_da, 'OK', 'true 100'),
      (8, '2g. l''option change : la base la date de l''instant',
        replace(datee, '{O}', 'true'), 'chef', $q$update deductions_du_medecin set option_2_pourcent = false where dossier_id = '{DA}';$q$,
        $q$(select option_2_pourcent::text || ' ' || (option_2_pourcent_saisie_le = now())::text$q$ || de_da, 'OK', 'false true'),
      (9, '2h. l''option retirée : sa date aussi',
        replace(datee, '{O}', 'true'), 'chef', $q$update deductions_du_medecin set option_2_pourcent = null where dossier_id = '{DA}';$q$,
        $q$(select (option_2_pourcent_saisie_le is null)::text$q$ || de_da, 'OK', 'true'),
      (10, '2i. l''option dite après coup : la base la date de l''instant',
        replace(datee, '{O}', 'null'), 'chef', $q$update deductions_du_medecin set option_2_pourcent = true where dossier_id = '{DA}';$q$,
        $q$(select option_2_pourcent::text || ' ' || (option_2_pourcent_saisie_le = now())::text$q$ || de_da, 'OK', 'true true'),
      (11, '2j. le chef la change : modifiee_le avance (tenue par la base)',
        replace(ligne, '{A}', '2026') || $q$ update deductions_du_medecin set modifiee_le = '2000-01-01' where dossier_id = '{DA}';$q$,
        'chef', $q$update deductions_du_medecin set honoraires_conventionnels_centimes = 300 where dossier_id = '{DA}';$q$,
        $q$(select honoraires_conventionnels_centimes || ' ' || (modifiee_le > '2000-01-02')::text$q$ || de_da, 'OK', '300 true'),
      (12, '2k. le chef la retire',
        replace(ligne, '{A}', '2026'), 'chef', $q$delete from deductions_du_medecin where dossier_id = '{DA}';$q$,
        $q$(select count(*)::text$q$ || de_da, 'OK', '0'),
      (13, '2l. le client ne la pose pas : la porte refuse',
        null, 'client', replace(ligne, '{A}', '2026'),
        null, '42501', 'new row violates row-level security policy for table "deductions_du_medecin"'),
      (14, '2m. le client ne la voit pas, ne la change ni ne la retire',
        replace(ligne, '{A}', '2026'), 'client',
        $q$do $c$ begin
             if exists (select 1 from deductions_du_medecin) then raise exception 'le client voit une ligne'; end if;
             update deductions_du_medecin set honoraires_conventionnels_centimes = 1 where true;
             delete from deductions_du_medecin where true;
           end $c$;$q$,
        $q$(select honoraires_conventionnels_centimes::text$q$ || de_da, 'OK', '2500000'),
      (15, '3. le dossier d''une ligne qui change : refusé',
        replace(ligne, '{A}', '2026'), 'chef', $q$update deductions_du_medecin set dossier_id = '{DS}' where dossier_id = '{DA}';$q$,
        null, '23514', 'Les données des déductions du médecin ne changent ni de dossier ni d''année%'),
      (16, '3b. l''année d''une ligne qui change : refusée',
        replace(ligne, '{A}', '2026'), 'chef', $q$update deductions_du_medecin set annee = 2027 where dossier_id = '{DA}';$q$,
        null, '23514', 'Les données des déductions du médecin ne changent ni de dossier ni d''année%'),
      (17, '4. une seconde ligne de la même année : refusée',
        replace(ligne, '{A}', '2026'), 'chef', replace(ligne, '{A}', '2026'),
        null, '23505', 'duplicate key value violates unique constraint "deductions_du_medecin_un_par_exercice"%'),
      (18, '4b. une année avant 2023 : refusée',
        null, 'chef', replace(ligne, '{A}', '2022'),
        null, '23514', 'new row for relation "deductions_du_medecin" violates check constraint "deductions_du_medecin_annee"%'),
      (19, '4c. une année après 2100 : refusée',
        null, 'chef', replace(ligne, '{A}', '2101'),
        null, '23514', 'new row for relation "deductions_du_medecin" violates check constraint "deductions_du_medecin_annee"%'),
      (20, '4d. un secteur inconnu : refusé',
        null, 'chef', replace(replace(ligne, '{A}', '2026'), $q$'secteur_1'$q$, $q$'secteur_3'$q$),
        null, '23514', 'new row for relation "deductions_du_medecin" violates check constraint "deductions_du_medecin_secteur"%'),
      (21, '4e. une catégorie hors des quatre barèmes (un biologiste) : refusée',
        null, 'chef', replace(replace(ligne, '{A}', '2026'), $q$'omnipraticien'$q$, $q$'biologiste'$q$),
        null, '23514', 'new row for relation "deductions_du_medecin" violates check constraint "deductions_du_medecin_categorie"%'),
      (22, '4f. un dépôt inconnu : refusé',
        null, 'chef', replace(replace(ligne, '{A}', '2026'), $q$'pas_encore_deposee'$q$, $q$'deposee'$q$),
        null, '23514', 'new row for relation "deductions_du_medecin" violates check constraint "deductions_du_medecin_depot"%'),
      (23, '4g. des honoraires négatifs : refusés',
        null, 'chef', replace(replace(ligne, '{A}', '2026'), '2500000', '-1'),
        null, '23514', 'new row for relation "deductions_du_medecin" violates check constraint "deductions_du_medecin_honoraires"%'),
      (24, '4h. des honoraires au-delà de 999 999 999 999 centimes : refusés',
        null, 'chef', replace(replace(ligne, '{A}', '2026'), '2500000', '1000000000000'),
        null, '23514', 'new row for relation "deductions_du_medecin" violates check constraint "deductions_du_medecin_honoraires"%'),
      (25, '5. un exercice 2025 validé : une ligne de 2025 ne se pose plus',
        valide_2025, 'chef', replace(ligne, '{A}', '2025'),
        null, '23514', 'L''exercice 2025 est validé : les données des déductions du médecin ne s''y saisissent plus.'),
      (26, '5b. … ne change plus',
        replace(ligne, '{A}', '2025') || valide_2025, 'chef', $q$update deductions_du_medecin set honoraires_conventionnels_centimes = 1 where dossier_id = '{DA}';$q$,
        null, '23514', 'L''exercice 2025 est validé : les données des déductions du médecin de cette année ne changent plus.'),
      (27, '5c. … ni son option',
        replace(ligne, '{A}', '2025') || valide_2025, 'chef', $q$update deductions_du_medecin set option_2_pourcent = false where dossier_id = '{DA}';$q$,
        null, '23514', 'L''exercice 2025 est validé : les données des déductions du médecin de cette année ne changent plus.'),
      (28, '5d. … ni ne se porte en 2026',
        replace(ligne, '{A}', '2025') || valide_2025, 'chef', $q$update deductions_du_medecin set annee = 2026 where dossier_id = '{DA}';$q$,
        null, '23514', 'L''exercice 2025 est validé : les données des déductions du médecin de cette année ne changent plus.'),
      (29, '5e. … ne se retire plus, ni pour le propriétaire hors de la RLS',
        replace(ligne, '{A}', '2025') || valide_2025, 'proprio', $q$delete from deductions_du_medecin where dossier_id = '{DA}';$q$,
        null, '23514', 'L''exercice 2025 est validé : les données des déductions du médecin de cette année ne se retirent plus.'),
      (30, '5f. 2024, figée par la validation de 2025 : ne se pose plus',
        valide_2025, 'chef', replace(ligne, '{A}', '2024'),
        null, '23514', 'L''exercice 2024 est figé par la validation de l''exercice 2025 : les données des déductions du médecin ne s''y saisissent plus.'),
      (31, '5g. une ligne de 2026 change encore',
        replace(ligne, '{A}', '2026') || valide_2025, 'chef', $q$update deductions_du_medecin set honoraires_conventionnels_centimes = 1 where dossier_id = '{DA}';$q$,
        $q$(select honoraires_conventionnels_centimes::text$q$ || de_da, 'OK', '1'),
      -- La migration `depart_du_client` (INAL5) appliquée, un dossier qui porte un exercice validé ne se supprime qu'après le
      -- téléchargement de son paquet d'archive : on l'enregistre d'abord, à l'empreinte de l'exercice (EXECUTE : la table
      -- n'existe pas avant la migration).
      (32, '5h. la suppression du dossier emporte tout',
        replace(ligne, '{A}', '2025') || valide_2025
          || $q$do $p$ begin if to_regclass('public.paquets_d_archive_telecharges') is not null then
               execute 'insert into paquets_d_archive_telecharges (dossier_id, annee, empreinte_exercice, empreinte_du_manifeste, nb_fichiers, '
                 || 'nb_non_verifiees, telecharge_par) select dossier_id, annee, empreinte, repeat(''0'', 64), 2, 0, ''{CHEF}''::uuid '
                 || 'from exercices_valides where dossier_id = ''{DA}''';
             end if; end $p$;$q$,
        'proprio', $q$delete from dossiers where id = '{DA}';$q$,
        $q$(select count(*)::text$q$ || de_da, 'OK', '0'),
      (33, '6. le membre de l''équipe (pas super-administrateur) dit la date de l''option, l''auteur, la création et la modification : la base les remplace',
        null, 'membre', $q$insert into deductions_du_medecin (dossier_id, annee, option_2_pourcent, option_2_pourcent_saisie_le, cree_par, cree_le,
          modifiee_le) values ('{DA}', 2026, true, '2001-02-03 04:05:06+00', '{CHEF}', '2001-02-03 04:05:06+00', '2001-02-03 04:05:06+00');$q$,
        $q$(select (option_2_pourcent_saisie_le = now())::text || ' ' || (cree_par = '{MEMBRE}')::text || ' ' || (cree_le = now())::text
             || ' ' || (modifiee_le = now())::text$q$ || de_da, 'OK', 'true true true true'),
      (34, '6b. le super-administrateur (le chef : la restauration) les redit : gardés',
        null, 'chef', $q$insert into deductions_du_medecin (dossier_id, annee, option_2_pourcent, option_2_pourcent_saisie_le, cree_par, cree_le,
          modifiee_le) values ('{DA}', 2026, true, '2001-02-03 04:05:06+00', '{MEMBRE}', '2001-02-03 04:05:06+00', '2001-02-03 04:05:06+00');$q$,
        $q$(select (option_2_pourcent_saisie_le = '2001-02-03 04:05:06+00')::text || ' ' || (cree_par = '{MEMBRE}')::text
             || ' ' || (cree_le = '2001-02-03 04:05:06+00')::text || ' ' || (modifiee_le = '2001-02-03 04:05:06+00')::text$q$ || de_da,
        'OK', 'true true true true'),
      (35, '6c. le super-administrateur la modifie : ni l''auteur ni la création ne bougent, la modification avance',
        replace(restauree, '{O}', 'true'), 'chef',
        $q$update deductions_du_medecin set cree_par = '{MEMBRE}', cree_le = '2000-01-01', modifiee_le = '2000-01-01' where dossier_id = '{DA}';$q$,
        $q$(select (cree_par = '{CHEF}')::text || ' ' || (cree_le = now())::text || ' ' || (modifiee_le = now())::text$q$ || de_da,
        'OK', 'true true true'),
      (36, '6d. le membre de l''équipe la modifie : ni l''auteur ni la création ne bougent, la modification avance',
        replace(ligne, '{A}', '2026'), 'membre',
        $q$update deductions_du_medecin set cree_par = '{MEMBRE}', cree_le = '2000-01-01', modifiee_le = '2000-01-01',
             honoraires_conventionnels_centimes = 1 where dossier_id = '{DA}';$q$,
        $q$(select (cree_par is null)::text || ' ' || (cree_le = now())::text || ' ' || (modifiee_le = now())::text || ' '
             || honoraires_conventionnels_centimes$q$ || de_da, 'OK', 'true true true 1')
    ) as v(rang, etape, pose, qui, geste, relu, code, attendu) order by rang
    loop
      v_code := 'OK';
      v_msg := null;
      v_obs := null;
      begin
        v_textes := array[e.pose, e.geste, e.relu, e.attendu];
        for i in 1 .. 4 loop
          if v_textes[i] is null then continue; end if;
          v_textes[i] := replace(replace(replace(replace(v_textes[i], '{DA}', da), '{DS}', ds), '{CHEF}', chef), '{MEMBRE}', membre);
        end loop;
        if v_textes[1] is not null then
          execute v_textes[1];
        end if;
        begin
          if v_textes[2] is not null then
            if e.qui in ('chef', 'client', 'membre') then
              execute 'set local role authenticated';
              perform set_config('request.jwt.claims', json_build_object('sub', case e.qui when 'chef' then chef when 'membre' then membre else client end,
                'role', 'authenticated')::text, true);
            end if;
            execute v_textes[2];
            reset role;
            perform set_config('request.jwt.claims', '', true);
          end if;
          set constraints all immediate;
          set constraints all deferred;
          if v_textes[3] is not null then
            execute 'select (' || v_textes[3] || ')::text' into v_obs;
          end if;
          v_msg := coalesce(v_obs, '');
        exception when others then
          v_code := sqlstate;
          v_msg := sqlerrm;
        end;
        reset role;
        perform set_config('request.jwt.claims', '', true);
        raise exception 'ANNULATION_ETAPE';
      exception when others then
        if sqlerrm <> 'ANNULATION_ETAPE' then
          v_code := 'ESSAI';
          v_msg := sqlstate || ' ' || sqlerrm;
        end if;
      end;
      reset role;
      perform set_config('request.jwt.claims', '', true);
      verdicts := verdicts || jsonb_build_object('rang', e.rang, 'etape', e.etape,
        'ok', v_code = e.code and v_msg like v_textes[4], 'observe', v_code || ' ' || coalesce(v_msg, '-'));
    end loop;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni les dossiers jetables, ni leurs données des déductions, ni leurs exercices validés',
    'ok', not exists (select 1 from dossiers where id in (da::uuid, ds::uuid))
      and not exists (select 1 from deductions_du_medecin where dossier_id in (da::uuid, ds::uuid))
      and not exists (select 1 from exercices_valides where dossier_id in (da::uuid, ds::uuid)),
    'observe', 'relu');
  perform set_config('essai.deductions_du_medecin', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.deductions_du_medecin')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
