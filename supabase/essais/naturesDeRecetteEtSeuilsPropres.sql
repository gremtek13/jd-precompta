-- LA FRANCHISE EN BASE PAR NATURE DE RECETTE ET LES SEUILS PROPRES DE L'ART. 293 B, I BIS, EN BASE (TVA4-Q1 (A), TVA3-Q1 (A) ; la
-- migration `natures_de_recette_et_seuils_propres`, supabase/schema/20261208100203_natures_de_recette_et_seuils_propres.sql,
-- la préparée 39). À rejouer après toute migration qui touche ces deux tables, leurs gardes, `categories` et sa garde
-- (`garder_categorie_du_dossier`), `admin_du_dossier` ou la porte d'accès. SANS LA MIGRATION (les tables absentes du catalogue), il
-- se dit EN ATTENTE.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   1. LE CATALOGUE des deux tables : les colonnes (type, nullité, défaut), les contraintes, les index, la policy du cabinet
--      (`to authenticated`), les déclencheurs — la porte d'abord, la garde security definer à l'insertion et à la mise à jour —,
--      la garde qu'aucun rôle de session n'exécute ; la contrainte des natures lue telle que la 307 l'a posée, ou telle que la
--      préparée 43 (`nature_taxable_des_recettes`, TVACMP-Q1) l'élargit à « taxable », que natureTaxableDesRecettes.sql éprouve ;
--   2. LA CASE : le cabinet la coche ; le membre d'équipe des essais (outils/membre-d-essai/, pas super-administrateur, assigné à DA
--      dans la transaction) aussi, l'auteur et la date imposés par la base ; le chef, super-administrateur (la restauration), les
--      redit à l'insertion, gardés ; une modification ne les déplace pas ; elle ne passe pas à un autre dossier ; une seule par dossier ;
--   3. LA NATURE : le cabinet la pose sur une catégorie du dossier et sur une commune ; une nature changée est une pose nouvelle (son
--      auteur et sa date, pas même ceux que dit le super-administrateur), l'insertion du super-administrateur gardant les siens ;
--      les refus de la garde (la catégorie d'un autre dossier, au chef comme au propriétaire hors de la RLS ; une catégorie inconnue ;
--      un passage à une autre catégorie ou à un autre dossier) ; la contrainte de la nature et celle d'une nature par catégorie ;
--      une même commune marquée dans deux dossiers ;
--   4. LE CLIENT du dossier, sa case « Dossier » cochée, ne coche pas la case, ne pose pas de nature (la porte, 42501, avant la garde
--      qui dirait le dossier d'une catégorie), ne voit, ne change ni ne retire ni l'une ni l'autre ;
--   5. LES SUPPRESSIONS : la catégorie du dossier retirée emporte sa nature, la commune retirée celles de tous les dossiers, le dossier
--      sa case et ses natures ;
--   6. un exercice validé ne fige ni la case ni la nature.
--
-- Deux dossiers jetables du cabinet du dossier `test` (préfixe `c0e39000-0000-4000-8000`) : DA, où tout se joue, ses catégories CA
-- et CB, et DS, dont la catégorie CS ne se marque pas dans DA ; une catégorie commune CC, posée dans la transaction. Chaque étape se
-- joue dans sa sous-transaction et s'y ANNULE ; le jeu s'annule à la fin, et « rien n'est resté » le relit. Les verdicts voyagent
-- dans un réglage LOCAL à la transaction (`essai.natures_de_recette`) : le fichier se joue d'un seul appel, ne crée ni table ni
-- fonction, ne contient aucune instruction de suppression hors des gestes éprouvés (annulés), et ne rend rien qui dépende d'une ligne
-- hors de ses dossiers. Hors de l'outil d'exécution, il se joue en UNE transaction (`psql -1`), sur une réplique.
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  -- Le membre d'équipe des essais (ESSAIS-Q1), qui n'est pas super-administrateur : la base impose ce qu'il dit des traces.
  membre constant text := '3e3b0000-0000-4000-8000-000000000001';
  da constant text := 'c0e39000-0000-4000-8000-0000000000d1';
  ds constant text := 'c0e39000-0000-4000-8000-0000000000d2';
  ca constant text := 'c0e39000-0000-4000-8000-0000000000c1';
  cb constant text := 'c0e39000-0000-4000-8000-0000000000c2';
  cs constant text := 'c0e39000-0000-4000-8000-0000000000c3';
  cc constant text := 'c0e39000-0000-4000-8000-0000000000c4';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  appliquee constant boolean := to_regclass('public.professions_a_seuils_propres') is not null
    and to_regclass('public.natures_de_recette_pour_la_franchise') is not null;
  valide_2025 constant text := $q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes,
    nb_ecritures, total_debit, total_credit, empreinte, declaration) values ('{DA}', 2025, now(), '{CHEF}', 'tresorerie', 0, 0, 0, 0,
    repeat('0', 64), '{}'::jsonb);$q$;
  la_case constant text := $q$insert into professions_a_seuils_propres (dossier_id) values ('{DA}');$q$;
  case_datee constant text := $q$insert into professions_a_seuils_propres (dossier_id, pose_par, pose_le)
    values ('{DA}', '{QUI}', '2001-02-03 04:05:06+00');$q$;
  -- La nature {N} de la catégorie {C} dans DA.
  nature constant text := $q$insert into natures_de_recette_pour_la_franchise (dossier_id, categorie_id, nature) values ('{DA}', '{C}', '{N}');$q$;
  nature_datee constant text := $q$insert into natures_de_recette_pour_la_franchise (dossier_id, categorie_id, nature, pose_par, pose_le)
    values ('{DA}', '{CA}', 'exoneree', '{QUI}', '2001-02-03 04:05:06+00');$q$;
  -- Sous la session du super-administrateur (le chef) : la forme d'une restauration, qui garde ce qu'elle dit.
  sous_le_chef constant text := $q$select set_config('request.jwt.claims', '{"sub": "{CHEF}", "role": "authenticated"}', true);$q$;
  hors_session constant text := $q$ select set_config('request.jwt.claims', '', true);$q$;
  de_la_case constant text := $q$ from professions_a_seuils_propres where dossier_id = '{DA}')$q$;
  de_da constant text := $q$ from natures_de_recette_pour_la_franchise where dossier_id = '{DA}')$q$;
  refus_categorie constant text := 'La nature d''une recette ne se pose que sur une catégorie du dossier ou une catégorie commune, jamais sur celle d''un autre dossier.';
  refus_passage constant text := 'La nature d''une recette ne passe ni à un autre dossier ni à une autre catégorie : retirez-la, puis posez celle de l''autre catégorie.';
  e record; v_code text; v_msg text; v_obs text; v_textes text[];
  verdicts jsonb := '[]'::jsonb;
begin
  if not appliquee then
    perform set_config('essai.natures_de_recette', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration natures_de_recette_et_seuils_propres (TVA4-Q1, TVA3-Q1)', 'ok', true,
      'observe', 'absente : ni la case ni la nature d''une recette ne se posent encore ; l''essai se joue dès qu''elle y est'))::text, true);
    return;
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais) values
      (da::uuid, 'ESSAI FRANCHISE DA', cabinet, 'tresorerie', '455000'),
      (ds::uuid, 'ESSAI FRANCHISE DS', cabinet, 'tresorerie', '455000');
    insert into dossier_assignations (dossier_id, user_id) values (da::uuid, membre::uuid);
    insert into memberships (user_id, dossier_id, role, droit_dossier) values (client::uuid, da::uuid, 'client', true);
    insert into categories (id, dossier_id, code, libelle, ordre, compte_comptable) values
      (ca::uuid, da::uuid, 'ESSAI_TVA4_CA', 'Honoraires (essai)', 0, '706000'),
      (cb::uuid, da::uuid, 'ESSAI_TVA4_CB', 'Gestion immobilière (essai)', 0, '706000'),
      (cs::uuid, ds::uuid, 'ESSAI_TVA4_CS', 'Honoraires (essai, DS)', 0, '706000'),
      (cc::uuid, null, 'ESSAI_TVA4_CC', 'Commune (essai)', 0, '706000');

    -- Une étape : {rang, étape, ce que le PROPRIÉTAIRE pose d'abord, qui fait le geste (`chef`, `membre` ou `client` sous la RLS,
    -- `proprio` hors d'elle), le geste, ce qu'on relit, le code attendu (`OK` : accepté) et ce qu'on relit, ou les mots du refus
    -- (un `%` s'y lit comme dans LIKE)}.
    for e in select * from (values
      (1, '1a. le catalogue de la case : colonnes, contraintes, policy du cabinet, déclencheurs (la porte d''abord), la garde qu''aucun rôle de session n''exécute',
        null, 'proprio', null,
        $q$(select string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull::text || ' ' || a.atthasdef::text, ', ' order by a.attnum)
             from pg_attribute a where a.attrelid = 'public.professions_a_seuils_propres'::regclass and a.attnum > 0 and not a.attisdropped)
           || ' | ' || (select string_agg(pg_get_constraintdef(c.oid), ',' order by c.conname collate "C") from pg_constraint c
                         where c.conrelid = 'public.professions_a_seuils_propres'::regclass)
           || ' | ' || (select string_agg(p.polname || ' ' || p.polcmd::text || ' ' || p.polpermissive::text || ' ' || pg_get_expr(p.polqual, p.polrelid)
                                          || ' ' || pg_get_expr(p.polwithcheck, p.polrelid)
                                          || ' ' || (select string_agg(r::regrole::text, ',') from unnest(p.polroles) r), ' ; ' order by p.polname)
                         from pg_policy p where p.polrelid = 'public.professions_a_seuils_propres'::regclass
                          and not (p.polname = 'deux_facteurs' and not p.polpermissive))
           || ' | ' || (select string_agg(t.tgname || ' ' || t.tgtype::text || ' ' || p.proname || ' ' || p.prosecdef::text, ' ; ' order by t.tgname collate "C")
                         from pg_trigger t join pg_proc p on p.oid = t.tgfoid
                        where t.tgrelid = 'public.professions_a_seuils_propres'::regclass and not t.tgisinternal)
           || ' | ' || (has_function_privilege('authenticated', 'public.garder_professions_a_seuils_propres()', 'execute')
                        or has_function_privilege('anon', 'public.garder_professions_a_seuils_propres()', 'execute'))::text$q$,
        'OK', 'dossier_id uuid true false, pose_par uuid false true, pose_le timestamp with time zone true true'
          || ' | FOREIGN KEY (dossier_id) REFERENCES dossiers(id) ON DELETE CASCADE,PRIMARY KEY (dossier_id)'
          || ' | professions_a_seuils_propres_cabinet * true admin_du_dossier(dossier_id) admin_du_dossier(dossier_id) authenticated'
          || ' | _acces_avant_les_gardes 23 acces_avant_les_gardes false ; professions_a_seuils_propres_garde 23 garder_professions_a_seuils_propres true'
          || ' | false'),
      (2, '1b. le catalogue des natures : colonnes, contraintes, index, policy du cabinet, déclencheurs (la porte d''abord), la garde qu''aucun rôle de session n''exécute',
        null, 'proprio', null,
        $q$(select string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull::text || ' ' || a.atthasdef::text, ', ' order by a.attnum)
             from pg_attribute a where a.attrelid = 'public.natures_de_recette_pour_la_franchise'::regclass and a.attnum > 0 and not a.attisdropped)
           || ' | ' || (select string_agg(c.conname || ' ' || replace(pg_get_constraintdef(c.oid),
                                            'CHECK ((nature = ANY (ARRAY[''exoneree''::text, ''activite_propre''::text, ''taxable''::text])))',
                                            'CHECK ((nature = ANY (ARRAY[''exoneree''::text, ''activite_propre''::text])))'), ',' order by c.conname collate "C")
                         from pg_constraint c where c.conrelid = 'public.natures_de_recette_pour_la_franchise'::regclass)
           || ' | ' || (select string_agg(i.indexrelid::regclass::text, ',' order by i.indexrelid::regclass::text collate "C") from pg_index i
                         where i.indrelid = 'public.natures_de_recette_pour_la_franchise'::regclass)
           || ' | ' || (select string_agg(p.polname || ' ' || p.polcmd::text || ' ' || p.polpermissive::text || ' ' || pg_get_expr(p.polqual, p.polrelid)
                                          || ' ' || pg_get_expr(p.polwithcheck, p.polrelid)
                                          || ' ' || (select string_agg(r::regrole::text, ',') from unnest(p.polroles) r), ' ; ' order by p.polname)
                         from pg_policy p where p.polrelid = 'public.natures_de_recette_pour_la_franchise'::regclass
                          and not (p.polname = 'deux_facteurs' and not p.polpermissive))
           || ' | ' || (select string_agg(t.tgname || ' ' || t.tgtype::text || ' ' || p.proname || ' ' || p.prosecdef::text, ' ; ' order by t.tgname collate "C")
                         from pg_trigger t join pg_proc p on p.oid = t.tgfoid
                        where t.tgrelid = 'public.natures_de_recette_pour_la_franchise'::regclass and not t.tgisinternal)
           || ' | ' || (has_function_privilege('authenticated', 'public.garder_natures_de_recette_pour_la_franchise()', 'execute')
                        or has_function_privilege('anon', 'public.garder_natures_de_recette_pour_la_franchise()', 'execute'))::text$q$,
        'OK', 'id uuid true true, dossier_id uuid true false, categorie_id uuid true false, nature text true false, pose_par uuid false true, '
          || 'pose_le timestamp with time zone true true'
          || ' | natures_de_recette_pour_la_franchise_categorie_id_fkey FOREIGN KEY (categorie_id) REFERENCES categories(id) ON DELETE CASCADE,'
          || 'natures_de_recette_pour_la_franchise_dossier_id_fkey FOREIGN KEY (dossier_id) REFERENCES dossiers(id) ON DELETE CASCADE,'
          || 'natures_de_recette_pour_la_franchise_nature CHECK ((nature = ANY (ARRAY[''exoneree''::text, ''activite_propre''::text]))),'
          || 'natures_de_recette_pour_la_franchise_pkey PRIMARY KEY (id),'
          || 'natures_de_recette_pour_la_franchise_une_par_categorie UNIQUE (dossier_id, categorie_id)'
          || ' | natures_de_recette_pour_la_franchise_categorie,natures_de_recette_pour_la_franchise_pkey,natures_de_recette_pour_la_franchise_une_par_categorie'
          || ' | natures_de_recette_pour_la_franchise_cabinet * true admin_du_dossier(dossier_id) admin_du_dossier(dossier_id) authenticated'
          || ' | _acces_avant_les_gardes 23 acces_avant_les_gardes false ; natures_de_recette_pour_la_franchise_garde 23 garder_natures_de_recette_pour_la_franchise true'
          || ' | false'),
      (3, '2a. le cabinet (le chef) coche la case du dossier : l''auteur et la date de la pose posés',
        null, 'chef', la_case,
        $q$(select count(*) || ' ' || bool_and(pose_par = '{CHEF}' and pose_le = now())::text$q$ || de_la_case, 'OK', '1 true'),
      (4, '2b. le membre d''équipe coche la case, l''auteur et la date qu''il dit remplacés par la base (MEDS2-Q4 (B))',
        null, 'membre', replace(case_datee, '{QUI}', '{CHEF}'),
        $q$(select (pose_par = '{MEMBRE}')::text || ' ' || (pose_le = now())::text$q$ || de_la_case, 'OK', 'true true'),
      (5, '2c. le chef, super-administrateur (la restauration), redit l''auteur et la date de la pose : gardés',
        null, 'chef', replace(case_datee, '{QUI}', '{MEMBRE}'),
        $q$(select (pose_par = '{MEMBRE}')::text || ' ' || (pose_le = '2001-02-03 04:05:06+00')::text$q$ || de_la_case, 'OK', 'true true'),
      (6, '2d. une modification de la case ne déplace ni l''auteur ni la date de la pose, pas même celle du super-administrateur',
        sous_le_chef || replace(case_datee, '{QUI}', '{MEMBRE}') || hors_session, 'chef',
        $q$update professions_a_seuils_propres set pose_par = '{CHEF}', pose_le = '2010-01-01' where dossier_id = '{DA}';$q$,
        $q$(select (pose_par = '{MEMBRE}')::text || ' ' || (pose_le = '2001-02-03 04:05:06+00')::text$q$ || de_la_case, 'OK', 'true true'),
      (7, '2e. la case ne passe pas à un autre dossier, hors de la RLS',
        la_case, 'proprio', $q$update professions_a_seuils_propres set dossier_id = '{DS}' where dossier_id = '{DA}';$q$,
        null, '23514', 'La case « profession à seuils propres » ne passe pas à un autre dossier : décochez-la, puis cochez celle de l''autre dossier.'),
      (8, '2f. une seule case par dossier',
        la_case, 'chef', la_case,
        null, '23505', 'duplicate key value violates unique constraint "professions_a_seuils_propres_pkey"%'),
      (9, '3a. le cabinet pose « exonérée » sur une catégorie du dossier et « activité propre » sur une commune, l''auteur et la date posés',
        null, 'chef', replace(replace(nature, '{C}', '{CA}'), '{N}', 'exoneree') || replace(replace(nature, '{C}', '{CC}'), '{N}', 'activite_propre'),
        $q$(select string_agg(categorie_id || ':' || nature, ',' order by nature collate "C") || ' ' || bool_and(pose_par = '{CHEF}' and pose_le = now())::text$q$ || de_da,
        'OK', '{CC}:activite_propre,{CA}:exoneree true'),
      (10, '3b. le membre d''équipe change une nature : une pose nouvelle, son auteur et sa date, jamais ceux qu''il dit',
        sous_le_chef || replace(nature_datee, '{QUI}', '{CHEF}') || hors_session, 'membre',
        $q$update natures_de_recette_pour_la_franchise set nature = 'activite_propre', pose_par = '{CHEF}', pose_le = '2010-01-01' where dossier_id = '{DA}';$q$,
        $q$(select nature || ' ' || (pose_par = '{MEMBRE}')::text || ' ' || (pose_le = now())::text$q$ || de_da, 'OK', 'activite_propre true true'),
      (11, '3c. le chef, super-administrateur (la restauration), redit l''auteur et la date d''une nature à l''insertion : gardés',
        null, 'chef', replace(nature_datee, '{QUI}', '{MEMBRE}'),
        $q$(select (pose_par = '{MEMBRE}')::text || ' ' || (pose_le = '2001-02-03 04:05:06+00')::text$q$ || de_da, 'OK', 'true true'),
      (12, '3d. mais une nature qu''il change prend son auteur et sa date, pas ceux qu''il dit',
        sous_le_chef || replace(nature_datee, '{QUI}', '{MEMBRE}') || hors_session, 'chef',
        $q$update natures_de_recette_pour_la_franchise set nature = 'activite_propre', pose_par = '{MEMBRE}', pose_le = '2010-01-01' where dossier_id = '{DA}';$q$,
        $q$(select (pose_par = '{CHEF}')::text || ' ' || (pose_le = now())::text$q$ || de_da, 'OK', 'true true'),
      (13, '3e. la catégorie d''un autre dossier ne reçoit pas de nature dans le dossier',
        null, 'chef', replace(replace(nature, '{C}', '{CS}'), '{N}', 'exoneree'),
        null, '23514', refus_categorie),
      (14, '3f. ni au propriétaire, hors de la RLS : la garde vaut pour tout auteur',
        null, 'proprio', replace(replace(nature, '{C}', '{CS}'), '{N}', 'activite_propre'),
        null, '23514', refus_categorie),
      (15, '3g. une catégorie inconnue se refuse sous les mêmes mots, avant la clé étrangère',
        null, 'chef', replace(replace(nature, '{C}', 'c0e39000-0000-4000-8000-0000000000ff'), '{N}', 'exoneree'),
        null, '23514', refus_categorie),
      (16, '3h. une nature ne passe pas à une autre catégorie, même du dossier',
        replace(replace(nature, '{C}', '{CA}'), '{N}', 'exoneree'), 'chef',
        $q$update natures_de_recette_pour_la_franchise set categorie_id = '{CB}' where dossier_id = '{DA}';$q$,
        null, '23514', refus_passage),
      (17, '3i. ni à un autre dossier, hors de la RLS',
        replace(replace(nature, '{C}', '{CA}'), '{N}', 'exoneree'), 'proprio',
        $q$update natures_de_recette_pour_la_franchise set dossier_id = '{DS}', categorie_id = '{CS}' where dossier_id = '{DA}';$q$,
        null, '23514', refus_passage),
      (18, '3j. une nature hors de la liste se refuse, sous le nom de la contrainte',
        null, 'chef', replace(replace(nature, '{C}', '{CA}'), '{N}', 'autre'),
        null, '23514', 'new row for relation "natures_de_recette_pour_la_franchise" violates check constraint "natures_de_recette_pour_la_franchise_nature"%'),
      (19, '3k. une seconde nature de la même catégorie dans le dossier',
        replace(replace(nature, '{C}', '{CA}'), '{N}', 'exoneree'), 'chef', replace(replace(nature, '{C}', '{CA}'), '{N}', 'activite_propre'),
        null, '23505', 'duplicate key value violates unique constraint "natures_de_recette_pour_la_franchise_une_par_categorie"%'),
      (20, '3l. une même catégorie commune reçoit sa nature dans deux dossiers, chacune à part',
        replace(replace(nature, '{C}', '{CC}'), '{N}', 'exoneree'), 'chef',
        $q$insert into natures_de_recette_pour_la_franchise (dossier_id, categorie_id, nature) values ('{DS}', '{CC}', 'activite_propre');$q$,
        $q$(select string_agg(case when dossier_id = '{DA}' then 'DA' else 'DS' end || ':' || nature, ',' order by nature collate "C")
             from natures_de_recette_pour_la_franchise where categorie_id = '{CC}')$q$, 'OK', 'DS:activite_propre,DA:exoneree'),
      (21, '4a. le client du dossier (« Dossier » cochée) ne coche pas la case',
        null, 'client', la_case,
        null, '42501', 'new row violates row-level security policy for table "professions_a_seuils_propres"'),
      (22, '4b. ni ne pose de nature : sur la catégorie d''un autre dossier, la porte répond (42501) avant la garde, qui dirait le dossier de la catégorie',
        null, 'client', replace(replace(nature, '{C}', '{CS}'), '{N}', 'exoneree'),
        null, '42501', 'new row violates row-level security policy for table "natures_de_recette_pour_la_franchise"'),
      (23, '4c. ni ne voit, ne change ni ne retire la case ou une nature',
        la_case || replace(replace(nature, '{C}', '{CA}'), '{N}', 'exoneree'), 'client',
        $q$do $c$ begin
             if exists (select 1 from professions_a_seuils_propres) or exists (select 1 from natures_de_recette_pour_la_franchise) then
               raise exception 'le client voit une case ou une nature';
             end if;
             update professions_a_seuils_propres set pose_le = '2010-01-01' where true;
             update natures_de_recette_pour_la_franchise set nature = 'activite_propre' where true;
             delete from professions_a_seuils_propres where true;
             delete from natures_de_recette_pour_la_franchise where true;
           end $c$;$q$,
        $q$(select count(*) || ' ' || bool_and(pose_le = now())::text$q$ || de_la_case || $q$ || ' ' || (select string_agg(nature, ',')$q$ || de_da,
        'OK', '1 true exoneree'),
      (24, '5a. la catégorie du dossier retirée emporte sa nature',
        replace(replace(nature, '{C}', '{CA}'), '{N}', 'exoneree'), 'chef', $q$delete from categories where id = '{CA}';$q$,
        $q$(select count(*)::text$q$ || de_da, 'OK', '0'),
      (25, '5b. la catégorie commune retirée emporte ses natures, de tous les dossiers',
        replace(replace(nature, '{C}', '{CC}'), '{N}', 'exoneree')
          || $q$insert into natures_de_recette_pour_la_franchise (dossier_id, categorie_id, nature) values ('{DS}', '{CC}', 'activite_propre');$q$,
        'proprio', $q$delete from categories where id = '{CC}';$q$,
        $q$(select count(*)::text from natures_de_recette_pour_la_franchise where categorie_id = '{CC}')$q$, 'OK', '0'),
      (26, '5c. la suppression du dossier emporte sa case et ses natures',
        la_case || replace(replace(nature, '{C}', '{CA}'), '{N}', 'exoneree'), 'proprio', $q$delete from dossiers where id = '{DA}';$q$,
        $q$(select count(*)::text$q$ || de_la_case || $q$ || ' ' || (select count(*)::text$q$ || de_da, 'OK', '0 0'),
      (27, '6. l''exercice 2025 validé ne fige ni la case ni la nature : elles se posent, se changent et se retirent encore',
        valide_2025 || la_case || replace(replace(nature, '{C}', '{CA}'), '{N}', 'exoneree'), 'chef',
        $q$update natures_de_recette_pour_la_franchise set nature = 'activite_propre' where dossier_id = '{DA}';
           delete from professions_a_seuils_propres where dossier_id = '{DA}';$q$
          || replace(replace(nature, '{C}', '{CB}'), '{N}', 'exoneree'),
        $q$(select count(*)::text$q$ || de_la_case || $q$ || ' ' || (select string_agg(nature, ',' order by nature collate "C")$q$ || de_da,
        'OK', '0 activite_propre,exoneree')
    ) as v(rang, etape, pose, qui, geste, relu, code, attendu) order by rang
    loop
      v_code := 'OK';
      v_msg := null;
      v_obs := null;
      begin
        v_textes := array[e.pose, e.geste, e.relu, e.attendu];
        for i in 1 .. 4 loop
          if v_textes[i] is null then continue; end if;
          v_textes[i] := replace(replace(replace(replace(replace(replace(replace(replace(replace(v_textes[i], '{DA}', da), '{DS}', ds),
            '{CHEF}', chef), '{MEMBRE}', membre), '{CA}', ca), '{CB}', cb), '{CS}', cs), '{CC}', cc), '{CLIENT}', client);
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

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni les dossiers jetables, ni leurs catégories, ni la commune, ni leurs cases et natures, ni leurs exercices validés',
    'ok', not exists (select 1 from dossiers where id in (da::uuid, ds::uuid))
      and not exists (select 1 from categories where id in (ca::uuid, cb::uuid, cs::uuid, cc::uuid))
      and not exists (select 1 from professions_a_seuils_propres where dossier_id in (da::uuid, ds::uuid))
      and not exists (select 1 from natures_de_recette_pour_la_franchise where dossier_id in (da::uuid, ds::uuid) or categorie_id = cc::uuid)
      and not exists (select 1 from exercices_valides where dossier_id in (da::uuid, ds::uuid)),
    'observe', 'relu');
  perform set_config('essai.natures_de_recette', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.natures_de_recette')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
