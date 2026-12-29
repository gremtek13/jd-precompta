-- UN BIEN OUBLIÉ À LA REPRISE S'INSCRIT APRÈS LA VALIDATION, SON CUMUL REPRIS AU DERNIER 31 DÉCEMBRE VALIDÉ (BIENREPRIS2-Q1 (B) ;
-- la n° 142, en production depuis le 29/12/2026, 347, collée : supabase/schema/20261228100000_bien_repris_apres_la_validation.sql). À rejouer après toute
-- migration qui touche `garder_bien_valide`, `ecrire_dotation_amortissement`, `ecrire_sortie_d_immobilisation`,
-- `garder_sorties_a_la_validation`, `cumul_repris_apres_la_validation`, `garder_cumul_repris`, le calcul du plan continué ou
-- l'empreinte des exercices validés. SANS LA MIGRATION (la fonction du cas absente du catalogue), il se dit EN ATTENTE.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   1. LE CATALOGUE : la fonction du cas sous la session de l'appelant, stable, ouverte au seul rôle connecté ; les quatre corps
--      que la migration pose, à leur empreinte, leur sécurité et leurs droits d'hier ;
--   2. L'INSCRIPTION ET LA PREUVE : le chef inscrit, le premier exercice validé, un bien acquis avant l'ouverture, sans pièce, son
--      cumul repris au dernier 31 décembre validé, et écrit sa dotation de l'exercice qui suit au plan continué ; l'exercice validé
--      n'en bouge pas — son empreinte recalculée (`verifier_exercice_valide`), sa ligne (l'instantané compris), les à-nouveaux et
--      les soldes reportés à l'octet, aucune écriture dans l'exercice figé ; le contrôle positif : une empreinte qui ne suit pas se
--      voit ;
--   3. LES DOTATIONS : celle d'un exercice que le cumul couvre se refuse (à ses mots), une liste vide passe ; avant l'ouverture,
--      le refus d'hier ; un montant autre que celui du plan continué se refuse ;
--   4. LES REFUS : avec une pièce, un cumul daté d'un autre jour que la frontière (le 31 décembre qui précède l'ouverture, un
--      31 décembre à venir, un 31 décembre validé qui n'est pas le dernier), sans cumul, acquis dans l'exercice figé après
--      l'ouverture, dans un dossier sans ouverture : la base refuse, sous les mots d'hier ; deux exercices validés, le cumul au
--      dernier : il passe ; le client se fait refuser ;
--   5. LES RÈGLES D'HIER : la date d'acquisition ne se porte pas dans un exercice figé ; le libellé et le montant du cumul se
--      modifient, le bien se retire, tant que rien de validé ne le cite ; l'exercice suivant validé fige son cumul ;
--   6. LA SORTIE : sa sortie se compose comme celle d'un autre bien (le refus est celui de l'écriture, plus celui du cumul) ; le
--      filet de la validation la réclame écrite, et non plus « corrigée » ;
--   7. LA FONCTION DU CAS : vraie au dernier 31 décembre validé, fausse ailleurs, sans ouverture, sans validation, sans date ;
--      sous la RLS, fausse pour qui ne lit pas le dossier ;
--   8. HIER INTACT : un cumul daté du 31 décembre de l'ouverture dans un dossier sans exercice validé se refuse comme hier ; un
--      bien repris à la date d'hier écrit sa dotation au plan continué.
--
-- Trois dossiers jetables du cabinet du dossier `test` (préfixe `b1e2a000-0000-4000-8000`) : DA et DB, ouverts au 1er janvier 2025
-- par une balance reprise, et DS, sans ouverture ; une nature de chacun (218300). Dans DA, BN (4 800 € sur cinq ans, mis en service
-- le 15 mars 2022, 2 000 € repris au 31 décembre 2024 : un bien repris d'hier) et une pièce d'achat de 2026 ; le bien oublié BL
-- (6 000 € sur cinq ans, acquis le 1er juillet 2022, 3 600 € repris au 31 décembre 2025 : 1 600 € en 2026, 800 € en 2027 — et
-- 1 028,57 € pour 2025, si l'exercice figé le comptait) s'inscrit dans les étapes. Chaque étape se joue dans sa sous-transaction et
-- s'y ANNULE (`ANNULATION_ETAPE`) : ce que le propriétaire pose d'abord (un exercice validé posé à la main, son empreinte calculée
-- par `empreinte_exercice_forme_2` comme la validation la calcule : c'est le figement qu'on éprouve, pas la validation), puis le
-- geste (du chef ou du client sous la RLS, ou du propriétaire), puis la fin de la transaction simulée, puis ce qu'on relit ; le jeu
-- s'annule à la fin (`ANNULATION_ESSAI_GLOBALE`), et « rien n'est resté » le relit. Les verdicts voyagent dans un réglage LOCAL à
-- la transaction (`essai.bien_repris_apres_la_validation`) : le fichier se joue d'un seul appel, ne crée ni table ni fonction, ne
-- contient aucune instruction de suppression, et ne rend rien qui dépende d'une ligne hors de ses dossiers. Hors de l'outil
-- d'exécution, il se joue en UNE transaction (`psql -1`).
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  da constant text := 'b1e2a000-0000-4000-8000-0000000000d1';
  ds constant text := 'b1e2a000-0000-4000-8000-0000000000d2';
  db constant text := 'b1e2a000-0000-4000-8000-0000000000d3';
  na constant text := 'b1e2a000-0000-4000-8000-0000000000e1';
  ns constant text := 'b1e2a000-0000-4000-8000-0000000000e2';
  nb constant text := 'b1e2a000-0000-4000-8000-0000000000e3';
  bn constant text := 'b1e2a000-0000-4000-8000-0000000000b1';
  bl constant text := 'b1e2a000-0000-4000-8000-0000000000b2';
  bx constant text := 'b1e2a000-0000-4000-8000-0000000000b3';
  bb constant text := 'b1e2a000-0000-4000-8000-0000000000b4';
  pa constant text := 'b1e2a000-0000-4000-8000-0000000000a1';
  so constant text := 'b1e2a000-0000-4000-8000-0000000000c1';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  appliquee constant boolean := to_regprocedure('public.cumul_repris_apres_la_validation(uuid, date)') is not null;
  inscrit constant text := ' : un bien acquis dans cet exercice ne s''inscrit plus au registre.';
  fige_2022 constant text := 'L''exercice 2022 est figé par la validation de l''exercice 2025';
  -- Un exercice validé posé à la main, son empreinte en forme 2 calculée comme `valider_exercice` la calcule (sur l'exercice
  -- précédent validé, s'il y en a un) : `verifier_exercice_valide` la recalcule et la compare.
  valide constant text := $q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes,
    nb_ecritures, total_debit, total_credit, empreinte_precedente, empreinte, declaration, forme_empreinte)
    select '{D}', {AN}, x.t, '{CHEF}', 'tresorerie', 0, 0, 0, 0, x.p,
           public.empreinte_exercice_forme_2('{D}', {AN}, x.p, x.t, '{CHEF}', 'tresorerie', 0, 0, 0, 0, '{}'::jsonb), '{}'::jsonb, 2
      from (select now() as t, (select v.empreinte from exercices_valides v where v.dossier_id = '{D}' and v.annee = {AN} - 1) as p) x;$q$;
  -- Le même, son empreinte faussée : le contrôle positif de la preuve.
  valide_faux constant text := $q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes,
    nb_ecritures, total_debit, total_credit, empreinte, declaration, forme_empreinte)
    values ('{D}', {AN}, now(), '{CHEF}', 'tresorerie', 0, 0, 0, 0, repeat('0', 64), '{}'::jsonb, 2);$q$;
  -- Ce que l'exercice validé porte, relevé avant le geste : sa ligne entière, les à-nouveaux et les soldes reportés du dossier.
  releve constant text := $q$select set_config('essai.bien_repris_releve', jsonb_build_object(
      'v', (select jsonb_agg(to_jsonb(v) order by v.annee) from exercices_valides v where v.dossier_id = '{DA}'),
      'an', (select md5(coalesce(string_agg(to_jsonb(a)::text, '|' order by a.id), '')) from a_nouveaux a where a.dossier_id = '{DA}'),
      'sr', (select md5(coalesce(string_agg(to_jsonb(s)::text, '|' order by s.id), '')) from soldes_reportes s where s.dossier_id = '{DA}'))::text,
    true);$q$;
  bien_l constant text := $q$insert into immobilisations (id, dossier_id, nature_id, libelle, valeur, date_acquisition, duree_annees,
    cumul_repris, cumul_repris_au) values ('{BL}', '{DA}', '{NA}', 'ESSAI BIENREPRIS2 BL', 6000, '2022-07-01', 5, 3600, '2025-12-31');$q$;
  -- Un autre bien de DA, ce qui change d'une étape à l'autre en marques : {ACQ} la date d'acquisition, {PIECE}, {MONTANT}, {AU}.
  bien_x constant text := $q$insert into immobilisations (id, dossier_id, nature_id, piece_id, libelle, valeur, date_acquisition,
    duree_annees, cumul_repris, cumul_repris_au) values ('{BX}', '{DA}', '{NA}', {PIECE}, 'ESSAI BIENREPRIS2 BX', 6000, '{ACQ}', 5,
    {MONTANT}, {AU});$q$;
  sortie constant text := $q$insert into sorties_d_immobilisations (id, dossier_id, immobilisation_id, nature, date_sortie, prix,
    quote_part_numerateur, quote_part_denominateur, annees_sous_bareme) values ('{SO}', '{DA}', '{BL}', 'cession', '2026-06-30', 3000,
    1, 1, '{}');$q$;
  -- La dotation d'un exercice composée comme l'application la compose (`ecritureDeLaDotation`) : le 681100 au débit, le 281830
  -- au crédit (la nature des dossiers jetables porte le 218300).
  dotation constant text := $q$jsonb_build_array(jsonb_build_object('compte', '681100', 'sens', 'debit', 'montant', {M}, 'libelle', 'ESSAI BIENREPRIS2'),
    jsonb_build_object('compte', '281830', 'sens', 'credit', 'montant', {M}, 'libelle', 'ESSAI BIENREPRIS2'))$q$;
  lignes constant text := $q$(select coalesce(string_agg(e.compte || ':' || e.sens || ':' || e.montant::text, ',' order by e.compte), 'aucune')
    from ecritures_brouillon e where e.immobilisation_id = '{BIEN}')$q$;
  e record; v_code text; v_msg text; v_obs text; v_textes text[];
  verdicts jsonb := '[]'::jsonb;
begin
  if not appliquee then
    perform set_config('essai.bien_repris_apres_la_validation', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration bien_repris_apres_la_validation (BIENREPRIS2-Q1 (B), la préparée n° 142)', 'ok', true,
      'observe', 'absente : un bien oublié à la reprise ne s''inscrit pas encore après la validation ; l''essai se joue dès qu''elle y est'))::text, true);
    return;
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais) values
      (da::uuid, 'ESSAI BIENREPRIS2 DA', cabinet, 'tresorerie', '455000'),
      (ds::uuid, 'ESSAI BIENREPRIS2 DS', cabinet, 'tresorerie', '455000'),
      (db::uuid, 'ESSAI BIENREPRIS2 DB', cabinet, 'tresorerie', '455000');
    insert into a_nouveaux (dossier_id, date, compte, libelle, sens, montant, source_nom, source_empreinte) values
      (da::uuid, '2025-01-01', '218300', 'ESSAI BIENREPRIS2', 'debit', 4800, 'balance-essai.csv', repeat('c', 64)),
      (da::uuid, '2025-01-01', '281830', 'ESSAI BIENREPRIS2', 'credit', 2000, 'balance-essai.csv', repeat('c', 64)),
      (da::uuid, '2025-01-01', '101000', 'ESSAI BIENREPRIS2', 'credit', 2800, 'balance-essai.csv', repeat('c', 64)),
      (db::uuid, '2025-01-01', '218300', 'ESSAI BIENREPRIS2', 'debit', 4800, 'balance-essai.csv', repeat('c', 64)),
      (db::uuid, '2025-01-01', '101000', 'ESSAI BIENREPRIS2', 'credit', 4800, 'balance-essai.csv', repeat('c', 64));
    insert into natures_immobilisation (id, dossier_id, libelle, duree_annees_defaut, compte_immobilisation) values
      (na::uuid, da::uuid, 'ESSAI BIENREPRIS2 NATURE', 5, '218300'),
      (ns::uuid, ds::uuid, 'ESSAI BIENREPRIS2 NATURE', 5, '218300'),
      (nb::uuid, db::uuid, 'ESSAI BIENREPRIS2 NATURE', 5, '218300');
    insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, date_piece, montant_ttc) values
      (pa::uuid, da::uuid, da || '/bienrepris2-1.pdf', 'p1.pdf', 'achat', 'a_valider', '2026-03-01', 6000.00);
    insert into immobilisations (id, dossier_id, nature_id, libelle, valeur, date_acquisition, duree_annees, cumul_repris, cumul_repris_au) values
      (bn::uuid, da::uuid, na::uuid, 'ESSAI BIENREPRIS2 BN', 4800, '2022-03-15', 5, 2000, '2024-12-31');

    -- Une étape : {rang, étape, ce que le PROPRIÉTAIRE pose d'abord, qui fait le geste (`chef` ou `client` sous la RLS,
    -- `proprio` hors d'elle), le geste, ce qu'on relit, le code attendu (`OK` : accepté) et ce qu'on relit, ou les mots du refus
    -- (un `%` s'y lit comme dans LIKE)}. {V25} et {V26} : DA validé en 2025, puis en 2026 ; {VS25} : DS validé en 2025.
    for e in select * from (values
      (1, '1. le catalogue : la fonction du cas sous la session de l''appelant, stable, ouverte au seul rôle connecté ; les quatre corps de la migration, leur sécurité et leurs droits d''hier',
        null, 'proprio', null,
        $q$(select string_agg(p.proname || ' ' || p.prosecdef::text || ' ' || p.provolatile::text || ' '
                  || has_function_privilege('authenticated', p.oid, 'execute')::text || '/' || has_function_privilege('anon', p.oid, 'execute')::text || '/'
                  || exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)::text || ' '
                  || coalesce(array_to_string(p.proconfig, ','), '-') || ' ' || md5(replace(p.prosrc, chr(13), '')), ' ; ' order by p.proname)
             from pg_proc p
            where p.oid in ('public.cumul_repris_apres_la_validation(uuid, date)'::regprocedure, 'public.garder_bien_valide()'::regprocedure,
                            'public.ecrire_dotation_amortissement(uuid, integer, jsonb)'::regprocedure,
                            'public.ecrire_sortie_d_immobilisation(uuid, jsonb)'::regprocedure, 'public.garder_sorties_a_la_validation()'::regprocedure))$q$,
        'OK', 'cumul_repris_apres_la_validation false s true/false/false search_path=public 3ee89dafa97d1ec61f7b96020f25ec3a'
          || ' ; ecrire_dotation_amortissement false v true/false/false search_path=public 9b8eeb0639ffdfa3275438eb5348b469'
          || ' ; ecrire_sortie_d_immobilisation true v true/false/false search_path=public 1c090ece2c93336f406187ef7bfa2470'
          || ' ; garder_bien_valide true v false/false/false search_path=public 90b650e87f33f5059fac9534283fa2db'
          || ' ; garder_sorties_a_la_validation true v false/false/false search_path=public a0d39a3f0a919ebce4cb74b52e9f6e01'),
      (2, '2a. le chef inscrit, 2025 validé, un bien acquis en 2022, sans pièce, son cumul repris au 31 décembre 2025',
        '{V25}', 'chef', '{BIEN_L}',
        $q$(select count(*)::text || ' ' || min(cumul_repris_au)::text from immobilisations where id = '{BL}')$q$, 'OK', '1 2025-12-31'),
      (3, '2b. la preuve : inscrit, sa dotation 2026 écrite au plan continué, l''exercice 2025 n''en bouge pas — son empreinte recalculée, sa ligne entière, les à-nouveaux, les soldes reportés, aucune écriture dans 2025',
        '{V25} {RELEVE}', 'chef', '{BIEN_L} select public.ecrire_dotation_amortissement(''{BL}'', 2026, {DOTATION_1600});',
        $q$(select concat_ws(' ', public.verifier_exercice_valide('{DA}', 2025)::text,
             ((select jsonb_agg(to_jsonb(v) order by v.annee) from exercices_valides v where v.dossier_id = '{DA}')
               = current_setting('essai.bien_repris_releve')::jsonb -> 'v')::text,
             ((select md5(coalesce(string_agg(to_jsonb(a)::text, '|' order by a.id), '')) from a_nouveaux a where a.dossier_id = '{DA}')
               = current_setting('essai.bien_repris_releve')::jsonb ->> 'an')::text,
             ((select md5(coalesce(string_agg(to_jsonb(s)::text, '|' order by s.id), '')) from soldes_reportes s where s.dossier_id = '{DA}')
               = current_setting('essai.bien_repris_releve')::jsonb ->> 'sr')::text,
             (select count(*) from ecritures_brouillon e where e.dossier_id = '{DA}' and e.date <= '2025-12-31')::text,
             {LIGNES_BL}))$q$,
        'OK', 'true true true true 0 281830:credit:1600,681100:debit:1600'),
      (4, '2c. le contrôle positif de la preuve : une empreinte qui ne suit pas l''exercice se voit',
        '{V25_FAUX}', 'chef', '{BIEN_L}', $q$(select public.verifier_exercice_valide('{DA}', 2025)::text)$q$, 'OK', 'false'),
      (5, '3a. la dotation 2025, que le cumul couvre, se refuse à ses mots',
        '{V25} {BIEN_L}', 'chef', $q$select public.ecrire_dotation_amortissement('{BL}', 2025, {DOTATION_1028});$q$,
        null, '22023', 'La dotation 2025 de ce bien est dans son cumul repris, arrêté au 31/12/2025 : elle ne s''écrit pas.'),
      (6, '3b. … une liste vide passe, et rien ne s''écrit',
        '{V25} {BIEN_L}', 'chef', $q$select public.ecrire_dotation_amortissement('{BL}', 2025, '[]'::jsonb);$q$,
        '{LIGNES_BL}', 'OK', 'aucune'),
      (7, '3c. avant l''ouverture (2024), le refus d''hier',
        '{V25} {BIEN_L}', 'chef', $q$select public.ecrire_dotation_amortissement('{BL}', 2024, {DOTATION_1028});$q$,
        null, '22023', 'L''exercice 2024 précède l''ouverture du dossier : sa dotation est déjà dans les à-nouveaux.'),
      (8, '3d. la dotation 2026 au montant que l''exercice figé aurait compté (1 028,57 €) se refuse : le plan continue depuis le cumul',
        '{V25} {BIEN_L}', 'chef', $q$select public.ecrire_dotation_amortissement('{BL}', 2026, {DOTATION_1028});$q$,
        null, '22023', 'L''écriture proposée ne correspond pas à la dotation 2026 de ce bien.'),
      (9, '4a. avec une pièce : refusé, sous les mots d''hier',
        '{V25}', 'chef', '{BIEN_X:2022-07-01:{PA}:3600:2025-12-31}', null, '23514', fige_2022 || inscrit),
      (10, '4b. son cumul au 31 décembre qui précède l''ouverture (2024) : refusé',
        '{V25}', 'chef', '{BIEN_X:2022-07-01:null:3600:2024-12-31}', null, '23514', fige_2022 || inscrit),
      (11, '4c. son cumul au 31 décembre à venir (2026) : refusé',
        '{V25}', 'chef', '{BIEN_X:2022-07-01:null:3600:2026-12-31}', null, '23514', fige_2022 || inscrit),
      (12, '4d. sans cumul : refusé',
        '{V25}', 'chef', '{BIEN_X:2022-07-01:null:null:null}', null, '23514', fige_2022 || inscrit),
      (13, '4e. acquis dans l''exercice figé, après l''ouverture (mars 2025) : refusé',
        '{V25}', 'chef', '{BIEN_X:2025-03-01:null:600:2025-12-31}', null, '23514',
        'L''exercice 2025 est validé' || inscrit),
      (14, '4f. dans un dossier sans ouverture, 2025 validé : refusé',
        '{VS25}', 'chef', $q$insert into immobilisations (id, dossier_id, nature_id, libelle, valeur, date_acquisition, duree_annees,
           cumul_repris, cumul_repris_au) values ('{BX}', '{DS}', '{NS}', 'ESSAI BIENREPRIS2 BX', 6000, '2022-07-01', 5, 3600, '2025-12-31');$q$,
        null, '23514', fige_2022 || inscrit),
      (15, '4g. 2025 et 2026 validés, son cumul au 31 décembre 2025, qui n''est pas le dernier validé : refusé',
        '{V25} {V26}', 'chef', '{BIEN_X:2022-07-01:null:3600:2025-12-31}', null, '23514', fige_2022 || inscrit),
      (16, '4h. … son cumul au 31 décembre 2026, le dernier validé : il passe',
        '{V25} {V26}', 'chef', '{BIEN_X:2022-07-01:null:4800:2026-12-31}',
        $q$(select count(*)::text from immobilisations where id = '{BX}')$q$, 'OK', '1'),
      (17, '4i. le client se fait refuser',
        '{V25}', 'client', '{BIEN_L}', null, '42501', 'new row violates row-level security policy for table "immobilisations"'),
      (18, '5a. la date d''acquisition ne se porte pas dans un exercice figé : refusé, sous les mots d''hier',
        '{V25} {BIEN_L}', 'chef', $q$update immobilisations set date_acquisition = '2023-01-01' where id = '{BL}';$q$, null, '23514',
        'L''exercice 2023 est figé par la validation de l''exercice 2025 : la date d''acquisition d''un bien ne s''y porte plus.'),
      (19, '5b. son libellé se modifie',
        '{V25} {BIEN_L}', 'chef', $q$update immobilisations set libelle = 'ESSAI BIENREPRIS2 BL RENOMME' where id = '{BL}';$q$,
        $q$(select libelle from immobilisations where id = '{BL}')$q$, 'OK', 'ESSAI BIENREPRIS2 BL RENOMME'),
      (20, '5c. le montant de son cumul se corrige, tant que l''exercice qui suit n''est pas validé',
        '{V25} {BIEN_L}', 'chef', $q$update immobilisations set cumul_repris = 3500 where id = '{BL}';$q$,
        $q$(select cumul_repris::text from immobilisations where id = '{BL}')$q$, 'OK', '3500'),
      (21, '5d. il se retire, tant que rien de validé ne le cite',
        '{V25} {BIEN_L}', 'chef', $q$select public.retirer_immobilisation('{BL}');$q$,
        $q$(select count(*)::text from immobilisations where id = '{BL}')$q$, 'OK', '0'),
      (22, '5e. 2026 validé fige son cumul, sous les mots d''hier',
        '{V25} {BIEN_L} {V26}', 'chef', $q$update immobilisations set cumul_repris = 3500 where id = '{BL}';$q$, null, '23514',
        'L''exercice 2026 est validé : le cumul repris d''un bien ne change plus.'),
      (23, '6a. sa sortie se compose comme celle d''un autre bien : le refus est celui de l''écriture, plus celui du cumul',
        '{V25} {BIEN_L} {SORTIE}', 'chef', $q$select public.ecrire_sortie_d_immobilisation('{SO}', '[]'::jsonb);$q$,
        null, '22023', 'L''écriture proposée ne correspond pas à la sortie de ce bien.'),
      (24, '6b. le filet de la validation 2026 la réclame écrite, et non plus « corrigée »',
        '{V25} {BIEN_L} {SORTIE}', 'proprio', '{V26}', null, '23514',
        'La sortie du registre de « ESSAI BIENREPRIS2 BL », le 30/06/2026, n''est pas écrite : l''écrire depuis l''onglet Immobilisations avant la validation de l''exercice 2026.'),
      (25, '7a. la fonction du cas, sous la session du chef : vraie au dernier 31 décembre validé, fausse ailleurs, sans ouverture, sans date',
        '{V25} {VS25}', 'chef', null,
        $q$(select concat_ws(' ', public.cumul_repris_apres_la_validation('{DA}', '2025-12-31')::text,
             public.cumul_repris_apres_la_validation('{DA}', '2024-12-31')::text, public.cumul_repris_apres_la_validation('{DA}', '2026-12-31')::text,
             public.cumul_repris_apres_la_validation('{DS}', '2025-12-31')::text, public.cumul_repris_apres_la_validation('{DA}', null)::text))$q$, 'OK', 'true false false false false'),
      (26, '7b. … sous celle du client, qui ne lit pas le dossier : fausse',
        '{V25}', 'client', $q$select set_config('essai.bien_repris_cas', public.cumul_repris_apres_la_validation('{DA}', '2025-12-31')::text, true);$q$,
        $q$(select current_setting('essai.bien_repris_cas'))$q$, 'OK', 'false'),
      (27, '7c. … sans exercice validé : fausse',
        null, 'proprio', null, $q$(select public.cumul_repris_apres_la_validation('{DA}', '2025-12-31')::text)$q$, 'OK', 'false'),
      (28, '8a. hier intact : sans exercice validé, un cumul daté du 31 décembre de l''ouverture se refuse comme hier',
        $q$insert into immobilisations (id, dossier_id, nature_id, libelle, valeur, date_acquisition, duree_annees, cumul_repris,
           cumul_repris_au) values ('{BB}', '{DB}', '{NB}', 'ESSAI BIENREPRIS2 BB', 6000, '2022-07-01', 5, 3600, '2025-12-31');$q$,
        'chef', $q$select public.ecrire_dotation_amortissement('{BB}', 2026, {DOTATION_1600});$q$, null, '22023',
        'Le cumul repris de ce bien est daté du 31/12/2025 : l''ouverture du dossier, le 01/01/2025, en demande un au 31/12/2024.'),
      (29, '8b. hier intact : 2025 validé, le bien repris d''hier écrit sa dotation 2026 au plan continué (1 269,52 €)',
        '{V25}', 'chef', $q$select public.ecrire_dotation_amortissement('{BN}', 2026, {DOTATION_BN});$q$,
        '{LIGNES_BN}', 'OK', '281830:credit:1269.52,681100:debit:1269.52')
    ) as v(rang, etape, pose, qui, geste, relu, code, attendu) order by rang
    loop
      v_code := 'OK';
      v_msg := null;
      v_obs := null;
      begin
        v_textes := array[e.pose, e.geste, e.relu, e.attendu];
        for i in 1 .. 4 loop
          if v_textes[i] is null then continue; end if;
          v_textes[i] := replace(replace(replace(v_textes[i], '{V25_FAUX}', replace(replace(valide_faux, '{D}', '{DA}'), '{AN}', '2025')),
            '{V25}', replace(replace(valide, '{D}', '{DA}'), '{AN}', '2025')), '{V26}', replace(replace(valide, '{D}', '{DA}'), '{AN}', '2026'));
          v_textes[i] := replace(replace(replace(v_textes[i], '{VS25}', replace(replace(valide, '{D}', '{DS}'), '{AN}', '2025')),
            '{RELEVE}', releve), '{SORTIE}', sortie);
          v_textes[i] := replace(replace(v_textes[i], '{BIEN_L}', bien_l), '{LIGNES_BL}', replace(lignes, '{BIEN}', '{BL}'));
          v_textes[i] := replace(v_textes[i], '{LIGNES_BN}', replace(lignes, '{BIEN}', '{BN}'));
          v_textes[i] := replace(replace(v_textes[i], '{DOTATION_1600}', replace(dotation, '{M}', '1600')),
            '{DOTATION_1028}', replace(dotation, '{M}', '1028.57'));
          v_textes[i] := replace(v_textes[i], '{DOTATION_BN}', replace(dotation, '{M}', '1269.52'));
          -- {BIEN_X:acquisition:pièce:montant:date} : l'autre bien de DA.
          if v_textes[i] like '{BIEN_X:%}' then
            v_textes[i] := replace(replace(replace(replace(bien_x, '{ACQ}', split_part(v_textes[i], ':', 2)),
              '{PIECE}', case split_part(v_textes[i], ':', 3) when 'null' then 'null' else '''{PA}''' end),
              '{MONTANT}', split_part(v_textes[i], ':', 4)),
              '{AU}', case split_part(rtrim(v_textes[i], '}'), ':', 5) when 'null' then 'null' else '''' || split_part(rtrim(v_textes[i], '}'), ':', 5) || '''' end);
          end if;
          v_textes[i] := replace(replace(replace(replace(v_textes[i], '{DA}', da), '{DS}', ds), '{DB}', db), '{NA}', na);
          v_textes[i] := replace(replace(replace(replace(v_textes[i], '{NS}', ns), '{NB}', nb), '{BN}', bn), '{BL}', bl);
          v_textes[i] := replace(replace(replace(replace(v_textes[i], '{BX}', bx), '{BB}', bb), '{PA}', pa), '{SO}', so);
          v_textes[i] := replace(v_textes[i], '{CHEF}', chef);
        end loop;
        if v_textes[1] is not null then
          execute v_textes[1];
        end if;
        begin
          if v_textes[2] is not null then
            if e.qui in ('chef', 'client') then
              execute 'set local role authenticated';
              perform set_config('request.jwt.claims', json_build_object('sub', case e.qui when 'chef' then chef else client end,
                'role', 'authenticated')::text, true);
            end if;
            execute v_textes[2];
            reset role;
            perform set_config('request.jwt.claims', '', true);
          elsif e.qui in ('chef', 'client') and v_textes[3] is not null then
            -- une relecture sous la session du chef ou du client (7a)
            execute 'set local role authenticated';
            perform set_config('request.jwt.claims', json_build_object('sub', case e.qui when 'chef' then chef else client end,
              'role', 'authenticated')::text, true);
            execute 'select (' || v_textes[3] || ')::text' into v_obs;
            reset role;
            perform set_config('request.jwt.claims', '', true);
            v_textes[3] := null;
          end if;
          -- La fin de la transaction, simulée : les déclencheurs différés jugent ce que le geste a laissé.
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

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni les dossiers jetables, ni leur ouverture, leurs natures, leur pièce, leurs biens, leurs sorties, leurs écritures ou leurs exercices validés',
    'ok', not exists (select 1 from dossiers where id in (da::uuid, ds::uuid, db::uuid))
      and not exists (select 1 from a_nouveaux where dossier_id in (da::uuid, ds::uuid, db::uuid))
      and not exists (select 1 from natures_immobilisation where id in (na::uuid, ns::uuid, nb::uuid) or libelle like 'ESSAI BIENREPRIS2%')
      and not exists (select 1 from pieces where id = pa::uuid or dossier_id in (da::uuid, ds::uuid, db::uuid))
      and not exists (select 1 from immobilisations where id in (bn::uuid, bl::uuid, bx::uuid, bb::uuid) or libelle like 'ESSAI BIENREPRIS2%')
      and not exists (select 1 from sorties_d_immobilisations where id = so::uuid or dossier_id in (da::uuid, ds::uuid, db::uuid))
      and not exists (select 1 from ecritures_brouillon where dossier_id in (da::uuid, ds::uuid, db::uuid) or libelle = 'ESSAI BIENREPRIS2')
      and not exists (select 1 from exercices_valides where dossier_id in (da::uuid, ds::uuid, db::uuid)),
    'observe', 'relu');
  perform set_config('essai.bien_repris_apres_la_validation', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.bien_repris_apres_la_validation')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
