-- LA PART PROFESSIONNELLE D'UN BIEN DU REGISTRE À USAGE MIXTE, EN BASE (conception 71 ; la préparée 65,
-- supabase/preparees/20261220100000_part_professionnelle_des_biens.sql, préparée le 20/12/2026, pas appliquée). À rejouer après
-- toute migration qui touche `parts_professionnelles_des_biens`, sa garde, les gardes inverses sur `vehicules_au_reel` et
-- `sorties_d_immobilisations`, `immobilisations`, `vehicules_au_reel`, `sorties_d_immobilisations`, `frontiere_validation`,
-- `exercice_fige` ou la porte d'accès. SANS LA MIGRATION (la table absente du catalogue), il se dit EN ATTENTE.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   1. LE CATALOGUE : les colonnes (type, nullité, défaut), les contraintes, la policy du cabinet (`to authenticated`), les
--      déclencheurs — la porte d'abord, la garde security definer sur toute écriture —, la garde inverse sur `vehicules_au_reel`
--      après la sienne, et qu'aucun rôle de session n'exécute l'une ou l'autre ;
--   2. LE CABINET pose la part d'une année, la change et la retire, « toute professionnelle » comprise ; le client ne la pose pas
--      (la porte, 42501), ne la lit ni ne la change ; un membre de l'équipe que le dossier n'assigne pas ne la pose pas ;
--   3. LES REFUS DE LA GARDE : un bien d'un autre dossier, une année avant l'acquisition, un bien ou un dossier qui change ;
--   4. LES CONTRAINTES DE LIGNE, chacune sous son nom : la part nulle, plus que le tout, un dénominateur au-delà du million, une
--      année hors de 2000 à 2100, deux parts du même bien la même année ;
--   5. LE VÉHICULE DES DEUX CÔTÉS (R4) : un bien suivi aux frais réels ne porte pas de part, au chef comme au propriétaire hors de la
--      RLS ; un bien qui porte une part ne se suit pas aux frais réels, à l'insertion comme par une mise à jour ; une location (sans
--      bien) passe ; le verrou exclusif du bien, relu dans `pg_locks` ;
--   6. LE FIGEMENT : un exercice 2025 validé — la part de 2025 ne se pose, ne change ni ne se retire plus, au chef comme au
--      propriétaire, ni par le retrait de son bien (la cascade) ; une part de 2026 change encore, sans passer en 2025 ; la
--      suppression du dossier emporte tout ;
--   7. MEDS2-Q4 (B) : l'auteur, la création et `modifiee_le` tenus par la base — le membre d'équipe des essais (outils/membre-d-essai/,
--      assigné à DA dans la transaction) les dit, la base les remplace ; le chef, super-administrateur (la restauration), les redit à
--      l'insertion, gardés ; une modification ne déplace ni l'auteur ni la création ;
--   8. LA SORTIE DES DEUX CÔTÉS (MIXTE3-Q2 (A), 22/12/2026) : la garde inverse au catalogue de `sorties_d_immobilisations`, après la
--      porte et la garde des sorties ; une part d'une année qui suit l'année de la sortie se refuse, à la pose comme par une mise à
--      jour, au chef comme au propriétaire hors de la RLS, l'année même de la sortie passant ; une sortie datée d'une année qui précède
--      une part se refuse, la première année en cause nommée, à l'insertion comme par une mise à jour qui l'avance, au chef comme au
--      propriétaire ; une sortie de l'année de la dernière part se pose ; le même verrou exclusif du bien, relu dans `pg_locks`.
--
-- Deux dossiers jetables du cabinet du dossier `test` (préfixe `c0e71000-0000-4000-8000`) : DA, ses biens BA (un ordinateur de
-- 3 000 € acquis le 1er janvier 2025), BB (acquis le 1er février 2026), BC (acquis le 1er juin 2024) et BD (le même que BA, de sa
-- nature NA : un bien qui peut sortir du registre) ; DS, son bien BS. Chaque
-- étape se joue dans sa sous-transaction et s'y ANNULE ; le jeu s'annule à la fin, et « rien n'est resté » le relit. Les verdicts
-- voyagent dans un réglage LOCAL à la transaction (`essai.parts_des_biens`) : le fichier se joue d'un seul appel, ne crée ni table
-- ni fonction, ne contient aucune instruction de suppression hors des gestes éprouvés (annulés), et ne rend rien qui dépende d'une
-- ligne hors de ses dossiers. Hors de l'outil d'exécution, il se joue en UNE transaction (`psql -1`), sur une réplique.
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  -- Le membre d'équipe des essais (ESSAIS-Q1), qui n'est pas super-administrateur : la base impose ce qu'il dit des traces.
  membre constant text := '3e3b0000-0000-4000-8000-000000000001';
  da constant text := 'c0e71000-0000-4000-8000-0000000000d1';
  ds constant text := 'c0e71000-0000-4000-8000-0000000000d2';
  ba constant text := 'c0e71000-0000-4000-8000-0000000000b1';
  bb constant text := 'c0e71000-0000-4000-8000-0000000000b2';
  bc constant text := 'c0e71000-0000-4000-8000-0000000000b3';
  bs constant text := 'c0e71000-0000-4000-8000-0000000000b4';
  bd constant text := 'c0e71000-0000-4000-8000-0000000000b5';
  na constant text := 'c0e71000-0000-4000-8000-0000000000a1';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  appliquee constant boolean := to_regclass('public.parts_professionnelles_des_biens') is not null;
  valide_2025 constant text := $q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes,
    nb_ecritures, total_debit, total_credit, empreinte, declaration) values ('{D}', 2025, now(), '{CHEF}', 'tresorerie', 0, 0, 0, 0,
    repeat('0', 64), '{}'::jsonb);$q$;
  -- La part du bien BA pour l'année {A} : les deux tiers.
  part constant text := $q$insert into parts_professionnelles_des_biens (dossier_id, immobilisation_id, annee, part_pro_numerateur,
    part_pro_denominateur) values ('{DA}', '{BA}', {A}, 2, 3);$q$;
  -- La même, sa part dite {N}/{Q}.
  fraction constant text := $q$insert into parts_professionnelles_des_biens (dossier_id, immobilisation_id, annee, part_pro_numerateur,
    part_pro_denominateur) values ('{DA}', '{BA}', 2026, {N}, {Q});$q$;
  -- La ligne aux frais réels du bien {B} pour l'année {A} (la forme de vehiculesAuReel.sql).
  vehicule constant text := $q$insert into vehicules_au_reel (dossier_id, annee, immobilisation_id, genre, norme_co2, co2,
    premiere_mise_en_circulation, part_pro_numerateur, part_pro_denominateur) values ('{DA}', {A}, '{B}', 'voiture_particuliere',
    'wltp', 120, '2024-03-01', 12000, 20000);$q$;
  -- La sortie du bien BD, une cession du 1er juin de l'année {A} (la forme de sortiesDImmobilisations.sql).
  sortie constant text := $q$insert into sorties_d_immobilisations (dossier_id, immobilisation_id, nature, date_sortie, prix,
    quote_part_numerateur, quote_part_denominateur, annees_sous_bareme) values ('{DA}', '{BD}', 'cession', '{A}-06-01', 1000, 1, 1, '{}');$q$;
  -- Une location de 2026, sans bien.
  location constant text := $q$insert into vehicules_au_reel (dossier_id, annee, libelle, genre, part_pro_numerateur,
    part_pro_denominateur, location_debut) values ('{DA}', 2026, 'ESSAI LLD', 'voiture_particuliere', 7, 10, '2026-01-01');$q$;
  -- La part 2026 du bien BA avec ses traces dites : l'auteur {P}, la création et la modification au 3 février 2001.
  tracee constant text := $q$insert into parts_professionnelles_des_biens (dossier_id, immobilisation_id, annee, part_pro_numerateur,
    part_pro_denominateur, cree_par, cree_le, modifiee_le) values ('{DA}', '{BA}', 2026, 2, 3, '{P}', '2001-02-03 04:05:06+00',
    '2001-02-03 04:05:06+00');$q$;
  -- La même, posée sous la session du super-administrateur (le chef) : la forme d'une restauration, qui garde les traces dites.
  restauree constant text := $q$select set_config('request.jwt.claims', '{"sub": "{CHEF}", "role": "authenticated"}', true);$q$
    || replace(tracee, '{P}', '{MEMBRE}') || $q$ select set_config('request.jwt.claims', '', true);$q$;
  -- Les traces relues : l'auteur {P} et la création du 3 février 2001 gardés, la modification à l'instant.
  traces_gardees constant text := $q$(select (cree_par = '{P}')::text || ' ' || (cree_le = '2001-02-03 04:05:06+00')::text || ' '
    || (modifiee_le = now())::text from parts_professionnelles_des_biens where immobilisation_id = '{BA}')$q$;
  -- Le verrou exclusif du bien BA, pris dans cette transaction (la clé à deux entiers des trois gardes).
  verrou constant text := $q$(select count(*)::text from pg_locks l where l.locktype = 'advisory' and l.pid = pg_backend_pid()
    and l.mode = 'ExclusiveLock' and l.objsubid = 2
    and l.classid = (hashtext('parts_des_biens_et_vehicules_au_reel')::bigint & 4294967295)::oid
    and l.objid = (hashtext('{BA}')::bigint & 4294967295)::oid)$q$;
  -- Un paquet d'archive pour chaque exercice validé du dossier {D} : la migration `depart_du_client` (INAL5) appliquée, un dossier
  -- qui porte un exercice validé ne se supprime qu'après son téléchargement (EXECUTE : la table n'existe pas avant elle).
  paquet constant text := $q$do $p$ begin if to_regclass('public.paquets_d_archive_telecharges') is not null then
      execute 'insert into paquets_d_archive_telecharges (dossier_id, annee, empreinte_exercice, empreinte_du_manifeste, nb_fichiers, '
        || 'nb_non_verifiees, telecharge_par) select dossier_id, annee, empreinte, repeat(''0'', 64), 2, 0, ''{CHEF}''::uuid '
        || 'from exercices_valides where dossier_id = ''{D}''';
    end if; end $p$;$q$;
  refus_vehicule constant text := 'Ce bien est suivi aux frais réels comme véhicule, où sa part professionnelle se dit année par '
    || 'année : elle ne se dit pas ici.';
  refus_inverse constant text := 'Ce bien porte sa part professionnelle au registre, année par année : retirez-la avant de le suivre '
    || 'aux frais réels comme véhicule.';
  refus_apres_la_sortie constant text := 'Le bien est sorti du registre le 01/06/2026 : une année qui suit sa sortie n''a aucune '
    || 'dotation, sa part ne se dit pas.';
  refus_sortie_avant constant text := 'Ce bien porte une part professionnelle en 2027, une année qui suit cette sortie : retirez les '
    || 'parts des années d''après la sortie avant de l''enregistrer.';
  e record; v_code text; v_msg text; v_obs text; v_textes text[];
  verdicts jsonb := '[]'::jsonb;
begin
  if not appliquee then
    perform set_config('essai.parts_des_biens', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration part_professionnelle_des_biens (conception 71)', 'ok', true,
      'observe', 'absente : un bien du registre ne porte pas encore de part professionnelle ; l''essai se joue dès qu''elle y est'))::text, true);
    return;
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais) values
      (da::uuid, 'ESSAI PART DES BIENS DA', cabinet, 'tresorerie', '455000'),
      (ds::uuid, 'ESSAI PART DES BIENS DS', cabinet, 'tresorerie', '455000');
    insert into immobilisations (id, dossier_id, libelle, valeur, date_acquisition, duree_annees) values
      (ba::uuid, da::uuid, 'ESSAI PART DES BIENS BA', 3000, '2025-01-01', 3),
      (bb::uuid, da::uuid, 'ESSAI PART DES BIENS BB', 1200, '2026-02-01', 3),
      (bc::uuid, da::uuid, 'ESSAI PART DES BIENS BC', 1800, '2024-06-01', 3),
      (bs::uuid, ds::uuid, 'ESSAI PART DES BIENS BS', 3000, '2025-01-01', 3);
    insert into natures_immobilisation (id, dossier_id, libelle, duree_annees_defaut, compte_immobilisation) values
      (na::uuid, da::uuid, 'ESSAI PART DES BIENS NA', 3, '218300');
    insert into immobilisations (id, dossier_id, libelle, valeur, date_acquisition, duree_annees, nature_id) values
      (bd::uuid, da::uuid, 'ESSAI PART DES BIENS BD', 3000, '2025-01-01', 3, na::uuid);
    insert into dossier_assignations (dossier_id, user_id) values (da::uuid, membre::uuid);

    -- Une étape : {rang, étape, ce que le PROPRIÉTAIRE pose d'abord, qui fait le geste (`chef`, `client` ou `membre` sous la RLS,
    -- `proprio` hors d'elle), le geste, ce qu'on relit, le code attendu (`OK` : accepté) et ce qu'on relit, ou les mots du refus
    -- (un `%` s'y lit comme dans LIKE)}.
    for e in select * from (values
      (1, '1. le catalogue : colonnes, contraintes, policy du cabinet, déclencheurs (la porte d''abord), la garde qu''aucun rôle de session n''exécute',
        null, 'proprio', null,
        $q$(select string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull::text || ' ' || a.atthasdef::text, ', ' order by a.attnum)
             from pg_attribute a where a.attrelid = 'public.parts_professionnelles_des_biens'::regclass and a.attnum > 0 and not a.attisdropped)
           || ' | ' || (select string_agg(c.conname, ',' order by c.conname collate "C") from pg_constraint c
                         where c.conrelid = 'public.parts_professionnelles_des_biens'::regclass)
           || ' | ' || (select string_agg(p.polname || ' ' || p.polcmd::text || ' ' || p.polpermissive::text || ' ' || pg_get_expr(p.polqual, p.polrelid)
                                          || ' ' || (select string_agg(r::regrole::text, ',') from unnest(p.polroles) r), ' ; ' order by p.polname)
                         from pg_policy p where p.polrelid = 'public.parts_professionnelles_des_biens'::regclass and not (p.polname = 'deux_facteurs' and not p.polpermissive))
           || ' | ' || (select string_agg(t.tgname || ' ' || t.tgtype::text || ' ' || p.proname || ' ' || p.prosecdef::text, ' ; ' order by t.tgname collate "C")
                         from pg_trigger t join pg_proc p on p.oid = t.tgfoid
                        where t.tgrelid = 'public.parts_professionnelles_des_biens'::regclass and not t.tgisinternal)
           || ' | ' || (has_function_privilege('authenticated', 'public.garder_parts_professionnelles_des_biens()', 'execute')
                        or has_function_privilege('anon', 'public.garder_parts_professionnelles_des_biens()', 'execute'))::text$q$,
        'OK', 'id uuid true true, dossier_id uuid true false, immobilisation_id uuid true false, annee integer true false, '
          || 'part_pro_numerateur integer true false, part_pro_denominateur integer true false, cree_par uuid false true, '
          || 'cree_le timestamp with time zone true true, modifiee_le timestamp with time zone true true'
          || ' | parts_professionnelles_des_biens_annee,parts_professionnelles_des_biens_dossier_id_fkey,parts_professionnelles_des_biens_immobilisation_id_fkey,'
          || 'parts_professionnelles_des_biens_part_pro,parts_professionnelles_des_biens_pkey,parts_professionnelles_des_biens_un_bien_par_annee'
          || ' | parts_professionnelles_des_biens_cabinet * true admin_du_dossier(dossier_id) authenticated'
          || ' | _acces_avant_les_gardes 23 acces_avant_les_gardes false ; parts_professionnelles_des_biens_garde 31 garder_parts_professionnelles_des_biens true'
          || ' | false'),
      (2, '1b. la garde inverse sur vehicules_au_reel : après la porte et sa garde, qu''aucun rôle de session n''exécute',
        null, 'proprio', null,
        $q$(select string_agg(t.tgname || ' ' || t.tgtype::text || ' ' || p.proname || ' ' || p.prosecdef::text, ' ; ' order by t.tgname collate "C")
             from pg_trigger t join pg_proc p on p.oid = t.tgfoid
            where t.tgrelid = 'public.vehicules_au_reel'::regclass and not t.tgisinternal)
           || ' | ' || (has_function_privilege('authenticated', 'public.garder_vehicules_au_reel_hors_des_parts_des_biens()', 'execute')
                        or has_function_privilege('anon', 'public.garder_vehicules_au_reel_hors_des_parts_des_biens()', 'execute'))::text$q$,
        'OK', '_acces_avant_les_gardes 23 acces_avant_les_gardes false ; vehicules_au_reel_garde 31 garder_vehicules_au_reel true'
          || ' ; vehicules_au_reel_hors_des_parts_des_biens 23 garder_vehicules_au_reel_hors_des_parts_des_biens true | false'),
      (3, '2. le chef pose la part 2025 du bien BA (2/3) : acceptée, telle qu''il la dit',
        null, 'chef', replace(part, '{A}', '2025'),
        $q$(select part_pro_numerateur || '/' || part_pro_denominateur from parts_professionnelles_des_biens where immobilisation_id = '{BA}' and annee = 2025)$q$,
        'OK', '2/3'),
      (4, '2b. le chef la change (3/4)',
        replace(part, '{A}', '2025'), 'chef',
        $q$update parts_professionnelles_des_biens set part_pro_numerateur = 3, part_pro_denominateur = 4 where immobilisation_id = '{BA}';$q$,
        $q$(select part_pro_numerateur || '/' || part_pro_denominateur from parts_professionnelles_des_biens where immobilisation_id = '{BA}')$q$, 'OK', '3/4'),
      (5, '2c. le chef la retire',
        replace(part, '{A}', '2025'), 'chef', $q$delete from parts_professionnelles_des_biens where immobilisation_id = '{BA}';$q$,
        $q$(select count(*)::text from parts_professionnelles_des_biens where immobilisation_id = '{BA}')$q$, 'OK', '0'),
      (6, '2d. une année toute professionnelle se dit (n = d, MIXTE2-Q5 (A))',
        null, 'chef', replace(replace(fraction, '{N}', '5'), '{Q}', '5'),
        $q$(select part_pro_numerateur || '/' || part_pro_denominateur from parts_professionnelles_des_biens where immobilisation_id = '{BA}')$q$, 'OK', '5/5'),
      (7, '2e. le client ne la pose pas (la porte, 42501)',
        null, 'client', replace(part, '{A}', '2026'),
        null, '42501', 'new row violates row-level security policy for table "parts_professionnelles_des_biens"'),
      (8, '2f. le client ne la lit pas',
        replace(part, '{A}', '2026'), 'client',
        $q$select set_config('essai.vu', (select count(*) from parts_professionnelles_des_biens)::text, true);$q$,
        $q$current_setting('essai.vu')$q$, 'OK', '0'),
      (9, '2g. le client ne la change pas',
        replace(part, '{A}', '2026'), 'client', $q$update parts_professionnelles_des_biens set part_pro_numerateur = 1 where true;$q$,
        $q$(select part_pro_numerateur::text from parts_professionnelles_des_biens where immobilisation_id = '{BA}')$q$, 'OK', '2'),
      (10, '2h. un membre de l''équipe que le dossier n''assigne pas ne la pose pas',
        null, 'membre', replace(replace(replace(part, '{A}', '2026'), '{DA}', '{DS}'), '{BA}', '{BS}'),
        null, '42501', 'new row violates row-level security policy for table "parts_professionnelles_des_biens"'),
      (11, '3. le bien d''un autre dossier : refusé',
        null, 'chef', replace(replace(part, '{A}', '2026'), '{BA}', '{BS}'),
        null, '23514', 'Ce bien n''est pas au registre de ce dossier.'),
      (12, '3b. une année avant l''acquisition : refusée',
        null, 'chef', replace(part, '{A}', '2024'),
        null, '23514', 'L''année précède l''acquisition du bien.'),
      (13, '3c. le bien ne change pas',
        replace(part, '{A}', '2026'), 'chef', $q$update parts_professionnelles_des_biens set immobilisation_id = '{BB}' where immobilisation_id = '{BA}';$q$,
        null, '23514', 'Une part ne change ni de dossier ni de bien : retirez-la, puis saisissez celle de l''autre bien.'),
      (14, '3d. le dossier non plus',
        replace(part, '{A}', '2026'), 'chef', $q$update parts_professionnelles_des_biens set dossier_id = '{DS}' where immobilisation_id = '{BA}';$q$,
        null, '23514', 'Une part ne change ni de dossier ni de bien : retirez-la, puis saisissez celle de l''autre bien.'),
      (15, '4. la part nulle : refusée sous sa contrainte',
        null, 'chef', replace(replace(fraction, '{N}', '0'), '{Q}', '3'),
        null, '23514', 'new row for relation "parts_professionnelles_des_biens" violates check constraint "parts_professionnelles_des_biens_part_pro"%'),
      (16, '4b. plus que le tout : refusée',
        null, 'chef', replace(replace(fraction, '{N}', '4'), '{Q}', '3'),
        null, '23514', 'new row for relation "parts_professionnelles_des_biens" violates check constraint "parts_professionnelles_des_biens_part_pro"%'),
      (17, '4c. un dénominateur au-delà du million : refusé',
        null, 'chef', replace(replace(fraction, '{N}', '1'), '{Q}', '1000001'),
        null, '23514', 'new row for relation "parts_professionnelles_des_biens" violates check constraint "parts_professionnelles_des_biens_part_pro"%'),
      (18, '4d. le million lui-même : accepté (les millièmes, les centièmes)',
        null, 'chef', replace(replace(fraction, '{N}', '666667'), '{Q}', '1000000'),
        $q$(select part_pro_numerateur || '/' || part_pro_denominateur from parts_professionnelles_des_biens where immobilisation_id = '{BA}')$q$, 'OK', '666667/1000000'),
      (19, '4e. une année au-delà de 2100 : refusée',
        null, 'chef', replace(part, '{A}', '2101'),
        null, '23514', 'new row for relation "parts_professionnelles_des_biens" violates check constraint "parts_professionnelles_des_biens_annee"%'),
      (20, '4f. deux parts du même bien la même année : refusées',
        replace(part, '{A}', '2026'), 'chef', replace(replace(fraction, '{N}', '1'), '{Q}', '2'),
        null, '23505', 'duplicate key value violates unique constraint "parts_professionnelles_des_biens_un_bien_par_annee"'),
      (21, '5. un bien suivi aux frais réels comme véhicule ne porte pas de part',
        replace(replace(vehicule, '{A}', '2026'), '{B}', '{BA}'), 'chef', replace(part, '{A}', '2025'),
        null, '23514', refus_vehicule),
      (22, '5b. … ni hors de la RLS (le propriétaire)',
        replace(replace(vehicule, '{A}', '2026'), '{B}', '{BA}'), 'proprio', replace(part, '{A}', '2025'),
        null, '23514', refus_vehicule),
      (23, '5c. un bien qui porte une part ne se suit pas aux frais réels comme véhicule',
        replace(part, '{A}', '2025'), 'chef', replace(replace(vehicule, '{A}', '2026'), '{B}', '{BA}'),
        null, '23514', refus_inverse),
      (24, '5d. … ni hors de la RLS (le propriétaire)',
        replace(part, '{A}', '2025'), 'proprio', replace(replace(vehicule, '{A}', '2026'), '{B}', '{BA}'),
        null, '23514', refus_inverse),
      (25, '5e. … ni par une mise à jour qui le désignerait (la garde du véhicule refuse d''abord le changement de bien)',
        replace(part, '{A}', '2025') || replace(replace(vehicule, '{A}', '2026'), '{B}', '{BC}'), 'proprio',
        $q$update vehicules_au_reel set immobilisation_id = '{BA}' where immobilisation_id = '{BC}';$q$,
        null, '23514', 'Une ligne ne change ni de dossier ni de véhicule%'),
      (26, '5f. une location, sans bien, passe à côté d''une part',
        replace(part, '{A}', '2025'), 'chef', location,
        $q$(select count(*)::text from vehicules_au_reel where dossier_id = '{DA}' and immobilisation_id is null)$q$, 'OK', '1'),
      (27, '5g. un autre bien que la part ne nomme pas se suit aux frais réels',
        replace(part, '{A}', '2025'), 'chef', replace(replace(vehicule, '{A}', '2026'), '{B}', '{BC}'),
        $q$(select count(*)::text from vehicules_au_reel where immobilisation_id = '{BC}')$q$, 'OK', '1'),
      (28, '5h. le verrou exclusif du bien, pris par la garde',
        null, 'chef', replace(part, '{A}', '2025'), verrou, 'OK', '1'),
      (29, '6. le figement : la part de 2025 d''un exercice validé ne change plus',
        replace(part, '{A}', '2025') || replace(valide_2025, '{D}', '{DA}'), 'chef',
        $q$update parts_professionnelles_des_biens set part_pro_numerateur = 1 where immobilisation_id = '{BA}';$q$,
        null, '23514', 'L''exercice 2025 est validé : la part professionnelle de ce bien pour cette année ne change plus.'),
      (30, '6b. … ni ne se retire',
        replace(part, '{A}', '2025') || replace(valide_2025, '{D}', '{DA}'), 'chef',
        $q$delete from parts_professionnelles_des_biens where immobilisation_id = '{BA}';$q$,
        null, '23514', 'L''exercice 2025 est validé : la part professionnelle de ce bien pour cette année ne se retire plus.'),
      (31, '6c. … ni ne s''y pose',
        replace(valide_2025, '{D}', '{DA}'), 'chef', replace(replace(part, '{A}', '2025'), '{BA}', '{BC}'),
        null, '23514', 'L''exercice 2025 est validé : la part professionnelle d''un bien ne s''y pose plus.'),
      (32, '6d. … ni hors de la RLS (le propriétaire)',
        replace(part, '{A}', '2025') || replace(valide_2025, '{D}', '{DA}'), 'proprio',
        $q$update parts_professionnelles_des_biens set part_pro_numerateur = 1 where immobilisation_id = '{BA}';$q$,
        null, '23514', 'L''exercice 2025 est validé : la part professionnelle de ce bien pour cette année ne change plus.'),
      (33, '6e. … ni par le retrait de son bien (la cascade)',
        replace(part, '{A}', '2025') || replace(valide_2025, '{D}', '{DA}'), 'proprio',
        $q$delete from immobilisations where id = '{BA}';$q$,
        null, '23514', 'L''exercice 2025 est validé : la part professionnelle de ce bien pour cette année ne se retire plus.'),
      (34, '6f. une part de 2026 change encore',
        replace(part, '{A}', '2026') || replace(valide_2025, '{D}', '{DA}'), 'chef',
        $q$update parts_professionnelles_des_biens set part_pro_numerateur = 1 where immobilisation_id = '{BA}';$q$,
        $q$(select part_pro_numerateur || '/' || part_pro_denominateur from parts_professionnelles_des_biens where immobilisation_id = '{BA}')$q$, 'OK', '1/3'),
      (35, '6g. … sans passer en 2025',
        replace(part, '{A}', '2026') || replace(valide_2025, '{D}', '{DA}'), 'chef',
        $q$update parts_professionnelles_des_biens set annee = 2025 where immobilisation_id = '{BA}';$q$,
        null, '23514', 'L''exercice 2025 est validé : la part professionnelle d''un bien ne s''y pose plus.'),
      (36, '6h. la suppression du dossier emporte tout, une part figée comprise',
        replace(part, '{A}', '2025') || replace(valide_2025, '{D}', '{DA}') || replace(paquet, '{D}', '{DA}'), 'proprio',
        $q$delete from dossiers where id = '{DA}';$q$,
        $q$(select count(*)::text from parts_professionnelles_des_biens where dossier_id = '{DA}')$q$, 'OK', '0'),
      (37, '7. le membre de l''équipe (pas super-administrateur) dit l''auteur, la création et la modification : la base les remplace',
        null, 'membre', replace(tracee, '{P}', '{CHEF}'),
        $q$(select (cree_par = '{MEMBRE}')::text || ' ' || (cree_le = now())::text || ' ' || (modifiee_le = now())::text
             from parts_professionnelles_des_biens where immobilisation_id = '{BA}')$q$, 'OK', 'true true true'),
      (38, '7b. le super-administrateur (le chef : la restauration) les redit : gardés',
        null, 'chef', replace(tracee, '{P}', '{MEMBRE}'),
        $q$(select (cree_par = '{MEMBRE}')::text || ' ' || (cree_le = '2001-02-03 04:05:06+00')::text || ' '
             || (modifiee_le = '2001-02-03 04:05:06+00')::text from parts_professionnelles_des_biens where immobilisation_id = '{BA}')$q$, 'OK', 'true true true'),
      (39, '7c. le super-administrateur modifie la part restaurée : ni l''auteur ni la création ne bougent, la modification avance',
        restauree, 'chef',
        $q$update parts_professionnelles_des_biens set cree_par = '{CHEF}', cree_le = '2000-01-01', modifiee_le = '2000-01-01', part_pro_numerateur = 1
           where immobilisation_id = '{BA}';$q$,
        replace(traces_gardees, '{P}', '{MEMBRE}'), 'OK', 'true true true'),
      (40, '7d. le membre de l''équipe la modifie : de même',
        restauree, 'membre',
        $q$update parts_professionnelles_des_biens set cree_par = '{CHEF}', cree_le = '2000-01-01', modifiee_le = '2000-01-01', part_pro_numerateur = 1
           where immobilisation_id = '{BA}';$q$,
        replace(traces_gardees, '{P}', '{MEMBRE}'), 'OK', 'true true true'),
      (41, '8. la garde inverse sur sorties_d_immobilisations : après la porte et sa garde, qu''aucun rôle de session n''exécute',
        null, 'proprio', null,
        $q$(select string_agg(t.tgname || ' ' || t.tgtype::text || ' ' || p.proname || ' ' || p.prosecdef::text, ' ; ' order by t.tgname collate "C")
             from pg_trigger t join pg_proc p on p.oid = t.tgfoid
            where t.tgrelid = 'public.sorties_d_immobilisations'::regclass and not t.tgisinternal)
           || ' | ' || (has_function_privilege('authenticated', 'public.garder_sorties_d_immobilisations_hors_des_parts_des_biens()', 'execute')
                        or has_function_privilege('anon', 'public.garder_sorties_d_immobilisations_hors_des_parts_des_biens()', 'execute'))::text$q$,
        'OK', '_acces_avant_les_gardes 23 acces_avant_les_gardes false ; sorties_d_immobilisations_garde 31 garder_sorties_d_immobilisations true'
          || ' ; sorties_d_immobilisations_hors_des_parts_des_biens 23 garder_sorties_d_immobilisations_hors_des_parts_des_biens true | false'),
      (42, '8b. une part d''une année qui suit l''année de la sortie du bien : refusée (MIXTE3-Q2 (A))',
        replace(sortie, '{A}', '2026'), 'chef', replace(replace(part, '{A}', '2027'), '{BA}', '{BD}'),
        null, '23514', refus_apres_la_sortie),
      (43, '8c. … ni hors de la RLS (le propriétaire)',
        replace(sortie, '{A}', '2026'), 'proprio', replace(replace(part, '{A}', '2027'), '{BA}', '{BD}'),
        null, '23514', refus_apres_la_sortie),
      (44, '8d. … ni par une mise à jour qui la porte à l''année d''après',
        replace(sortie, '{A}', '2026') || replace(replace(part, '{A}', '2026'), '{BA}', '{BD}'), 'chef',
        $q$update parts_professionnelles_des_biens set annee = 2027 where immobilisation_id = '{BD}';$q$,
        null, '23514', refus_apres_la_sortie),
      (45, '8e. la part de l''année même de la sortie se dit',
        replace(sortie, '{A}', '2026'), 'chef', replace(replace(part, '{A}', '2026'), '{BA}', '{BD}'),
        $q$(select part_pro_numerateur || '/' || part_pro_denominateur from parts_professionnelles_des_biens where immobilisation_id = '{BD}')$q$, 'OK', '2/3'),
      (46, '8f. une sortie datée d''une année qui précède des parts : refusée, la première année en cause nommée',
        replace(replace(part, '{A}', '2027'), '{BA}', '{BD}') || replace(replace(part, '{A}', '2028'), '{BA}', '{BD}'), 'chef',
        replace(sortie, '{A}', '2026'),
        null, '23514', refus_sortie_avant),
      (47, '8g. … ni hors de la RLS (le propriétaire)',
        replace(replace(part, '{A}', '2027'), '{BA}', '{BD}'), 'proprio', replace(sortie, '{A}', '2026'),
        null, '23514', refus_sortie_avant),
      (48, '8h. … ni par une mise à jour qui l''avance',
        replace(replace(part, '{A}', '2027'), '{BA}', '{BD}') || replace(sortie, '{A}', '2027'), 'chef',
        $q$update sorties_d_immobilisations set date_sortie = '2026-06-01' where immobilisation_id = '{BD}';$q$,
        null, '23514', refus_sortie_avant),
      (49, '8i. une sortie de l''année de la dernière part se pose',
        replace(replace(part, '{A}', '2027'), '{BA}', '{BD}'), 'chef', replace(sortie, '{A}', '2027'),
        $q$(select count(*)::text from sorties_d_immobilisations where immobilisation_id = '{BD}')$q$, 'OK', '1'),
      (50, '8j. le verrou exclusif du bien, pris par la garde inverse des sorties',
        null, 'chef', replace(sortie, '{A}', '2026'), replace(verrou, '{BA}', '{BD}'), 'OK', '1')
    ) as v(rang, etape, pose, qui, geste, relu, code, attendu) order by rang
    loop
      v_code := 'OK';
      v_msg := null;
      v_obs := null;
      begin
        v_textes := array[e.pose, e.geste, e.relu, e.attendu];
        for i in 1 .. 4 loop
          if v_textes[i] is null then continue; end if;
          v_textes[i] := replace(replace(replace(replace(v_textes[i], '{DA}', da), '{DS}', ds), '{BA}', ba), '{BB}', bb);
          v_textes[i] := replace(replace(replace(replace(v_textes[i], '{BC}', bc), '{BS}', bs), '{CHEF}', chef), '{MEMBRE}', membre);
          v_textes[i] := replace(v_textes[i], '{BD}', bd);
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

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni les dossiers jetables, ni leurs biens, leur nature, leurs parts, leurs sorties, leurs véhicules ou leurs exercices validés',
    'ok', not exists (select 1 from dossiers where id in (da::uuid, ds::uuid))
      and not exists (select 1 from immobilisations where id in (ba::uuid, bb::uuid, bc::uuid, bs::uuid, bd::uuid) or libelle like 'ESSAI PART DES BIENS%')
      and not exists (select 1 from natures_immobilisation where id = na::uuid or libelle like 'ESSAI PART DES BIENS%')
      and not exists (select 1 from parts_professionnelles_des_biens where dossier_id in (da::uuid, ds::uuid))
      and not exists (select 1 from sorties_d_immobilisations where dossier_id in (da::uuid, ds::uuid))
      and not exists (select 1 from vehicules_au_reel where dossier_id in (da::uuid, ds::uuid))
      and not exists (select 1 from exercices_valides where dossier_id in (da::uuid, ds::uuid))
      and not exists (select 1 from dossier_assignations where dossier_id in (da::uuid, ds::uuid)),
    'observe', 'relu');
  perform set_config('essai.parts_des_biens', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.parts_des_biens')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
