-- LA SORTIE D'UNE IMMOBILISATION, EN BASE (conception 63 ; la migration préparée `sorties_d_immobilisations`,
-- supabase/preparees/20261204220000_sorties_d_immobilisations.sql). Le récit : HISTORIQUE.md, « 04/12/2026 — LA SORTIE D'UNE
-- IMMOBILISATION ET SA PLUS OU MOINS-VALUE ». À rejouer après toute migration qui touche `sorties_d_immobilisations`, sa garde,
-- `immobilisations`, `frontiere_validation`, `exercice_fige` ou la porte d'accès. SANS LA MIGRATION (la table absente du
-- catalogue), il se dit EN ATTENTE.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   1. LE CATALOGUE : les colonnes (type, nullité, défaut), les contraintes, la policy du cabinet (`to authenticated`), les
--      déclencheurs — la porte d'abord, la garde security definer sur toute écriture, et, quand la préparée 65 est en base, sa
--      garde inverse après elles (MIXTE3-Q2 (A)) —, la garde qu'aucun rôle de session n'exécute ;
--   2. LE CABINET pose, change et retire une sortie ; `modifiee_le` tenue par la base ; le client ne la pose pas (la porte, 42501),
--      ne la voit ni ne la change ;
--   3. LES REFUS : un bien d'un autre dossier, un bien sans nature (06/12/2026 : la n° 34 fige ensuite la nature, et l'écriture de
--      la sortie en tire ses comptes), une sortie avant l'acquisition ou au jour du cumul repris, une part déduite sans
--      cumul repris ou plus grande que lui, des années sous le barème hors de la détention ou en double, un bien qui change, une
--      seconde sortie du même bien, une quote-part au-delà du tout, un taux d'exonération sans ses deux termes ou au-delà du tout
--      (SORTIE2-Q1 (B), 07/12/2026) — chacun à ses mots ou sous le nom de sa contrainte ;
--   4. LE FIGEMENT : un exercice 2025 validé — une sortie de 2025 ne se pose, ne change ni ne se retire plus, au chef comme au
--      propriétaire hors de la RLS, ni par le retrait de son bien (la cascade) ; une sortie de 2026 change encore ; la suppression
--      du dossier emporte tout.
--
-- Deux dossiers jetables du cabinet du dossier `test` (préfixe `c0e60000-0000-4000-8000`) : DA, ses biens BA (4 800 € sur cinq
-- ans depuis le 15 mars 2022, 2 000 € repris au 31 décembre 2024), BR (le même, sans cumul), tous deux de sa nature NA, et BN (le
-- même, sans nature) ; DS, son bien BS, de sa nature NS. Chaque étape se
-- joue dans sa sous-transaction et s'y ANNULE ; le jeu s'annule à la fin, et « rien n'est resté » le relit. Les verdicts voyagent
-- dans un réglage LOCAL à la transaction (`essai.sorties_d_immobilisations`) : le fichier se joue d'un seul appel, ne crée ni table
-- ni fonction, ne contient aucune instruction de suppression hors des gestes éprouvés (annulés), et ne rend rien qui dépende d'une
-- ligne hors de ses dossiers. Hors de l'outil d'exécution, il se joue en UNE transaction (`psql -1`), sur une réplique.
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  da constant text := 'c0e60000-0000-4000-8000-0000000000d1';
  ds constant text := 'c0e60000-0000-4000-8000-0000000000d2';
  ba constant text := 'c0e60000-0000-4000-8000-0000000000b1';
  br constant text := 'c0e60000-0000-4000-8000-0000000000b3';
  bs constant text := 'c0e60000-0000-4000-8000-0000000000b4';
  bn constant text := 'c0e60000-0000-4000-8000-0000000000b5';
  na constant text := 'c0e60000-0000-4000-8000-0000000000a1';
  ns constant text := 'c0e60000-0000-4000-8000-0000000000a2';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  appliquee constant boolean := to_regclass('public.sorties_d_immobilisations') is not null;
  -- La préparée 65 (`part_professionnelle_des_biens`, conception 71, MIXTE3-Q2 (A)) pose sur cette table sa garde inverse : un
  -- déclencheur de plus (partProfessionnelleDesBiens.sql l'éprouve).
  parts_des_biens constant boolean := to_regprocedure('public.garder_sorties_d_immobilisations_hors_des_parts_des_biens()') is not null;
  valide_2025 constant text := $q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes,
    nb_ecritures, total_debit, total_credit, empreinte, declaration) values ('{DA}', 2025, now(), '{CHEF}', 'tresorerie', 0, 0, 0, 0,
    repeat('0', 64), '{}'::jsonb);$q$;
  -- Une sortie posée par le propriétaire avant le geste, datée du 1er juin de l'année {A}.
  sortie_de constant text := $q$insert into sorties_d_immobilisations (dossier_id, immobilisation_id, nature, date_sortie, prix,
    quote_part_numerateur, quote_part_denominateur, annees_sous_bareme) values ('{DA}', '{BR}', 'cession', '{A}-06-01', 1000, 1, 1, '{}');$q$;
  inserer constant text := $q$insert into sorties_d_immobilisations (dossier_id, immobilisation_id, nature, date_sortie, prix,
    quote_part_numerateur, quote_part_denominateur, base_deductible, annees_sous_bareme, deduits_du_cumul_repris)
    values ('{DA}', {BIEN}, 'cession', {DATE}, 1000, {QP}, null, {BAREME}, {DEDUITS});$q$;
  e record; v_code text; v_msg text; v_obs text; v_textes text[];
  verdicts jsonb := '[]'::jsonb;
begin
  if not appliquee then
    perform set_config('essai.sorties_d_immobilisations', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration sorties_d_immobilisations (conception 63)', 'ok', true,
      'observe', 'absente : un bien ne sort pas encore du registre ; l''essai se joue dès qu''elle y est'))::text, true);
    return;
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais) values
      (da::uuid, 'ESSAI SORTIE DA', cabinet, 'tresorerie', '455000'),
      (ds::uuid, 'ESSAI SORTIE DS', cabinet, 'tresorerie', '455000');
    insert into natures_immobilisation (id, dossier_id, libelle, duree_annees_defaut, compte_immobilisation) values
      (na::uuid, da::uuid, 'ESSAI SORTIE NA', 5, '218200'), (ns::uuid, ds::uuid, 'ESSAI SORTIE NS', 5, '218200');
    insert into immobilisations (id, dossier_id, libelle, valeur, date_acquisition, duree_annees, cumul_repris, cumul_repris_au, nature_id) values
      (ba::uuid, da::uuid, 'ESSAI SORTIE BA', 4800, '2022-03-15', 5, 2000, '2024-12-31', na::uuid),
      (br::uuid, da::uuid, 'ESSAI SORTIE BR', 4800, '2022-03-15', 5, null, null, na::uuid),
      (bn::uuid, da::uuid, 'ESSAI SORTIE BN', 4800, '2022-03-15', 5, null, null, null),
      (bs::uuid, ds::uuid, 'ESSAI SORTIE BS', 4800, '2022-03-15', 5, null, null, ns::uuid);

    -- Une étape : {rang, étape, ce que le PROPRIÉTAIRE pose d'abord, qui fait le geste (`chef` ou `client` sous la RLS,
    -- `proprio` hors d'elle), le geste, ce qu'on relit, le code attendu (`OK` : accepté) et ce qu'on relit, ou les mots du refus
    -- (un `%` s'y lit comme dans LIKE)}.
    for e in select * from (values
      (1, '1. le catalogue : colonnes, contraintes, policy du cabinet, déclencheurs (la porte d''abord), la garde qu''aucun rôle de session n''exécute',
        null, 'proprio', null,
        $q$(select string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull::text || ' ' || a.atthasdef::text, ', ' order by a.attnum)
             from pg_attribute a where a.attrelid = 'public.sorties_d_immobilisations'::regclass and a.attnum > 0 and not a.attisdropped)
           || ' | ' || (select string_agg(c.conname, ',' order by c.conname collate "C") from pg_constraint c
                         where c.conrelid = 'public.sorties_d_immobilisations'::regclass)
           || ' | ' || (select string_agg(p.polname || ' ' || p.polcmd::text || ' ' || p.polpermissive::text || ' ' || pg_get_expr(p.polqual, p.polrelid)
                                          || ' ' || (select string_agg(r::regrole::text, ',') from unnest(p.polroles) r), ' ; ' order by p.polname)
                         from pg_policy p where p.polrelid = 'public.sorties_d_immobilisations'::regclass and not (p.polname = 'deux_facteurs' and not p.polpermissive))
           || ' | ' || (select string_agg(t.tgname || ' ' || t.tgtype::text || ' ' || p.proname || ' ' || p.prosecdef::text, ' ; ' order by t.tgname collate "C")
                         from pg_trigger t join pg_proc p on p.oid = t.tgfoid
                        where t.tgrelid = 'public.sorties_d_immobilisations'::regclass and not t.tgisinternal)
           || ' | ' || (has_function_privilege('authenticated', 'public.garder_sorties_d_immobilisations()', 'execute')
                        or has_function_privilege('anon', 'public.garder_sorties_d_immobilisations()', 'execute'))::text$q$,
        'OK', 'id uuid true true, dossier_id uuid true false, immobilisation_id uuid true false, nature text true false, date_sortie date true false, '
          || 'prix numeric(14,2) true false, quote_part_numerateur integer true false, quote_part_denominateur integer true false, '
          || 'base_deductible numeric(14,2) false false, annees_sous_bareme integer[] true false, deduits_du_cumul_repris numeric(14,2) false false, '
          || 'exoneration_numerateur integer false false, exoneration_denominateur integer false false, '
          || 'cree_par uuid false true, cree_le timestamp with time zone true true, modifiee_le timestamp with time zone true true'
          || ' | sorties_d_immobilisations_bareme,sorties_d_immobilisations_base,sorties_d_immobilisations_deduits,sorties_d_immobilisations_dossier_id_fkey,'
          || 'sorties_d_immobilisations_exoneration,'
          || 'sorties_d_immobilisations_immobilisation_id_fkey,sorties_d_immobilisations_nature,sorties_d_immobilisations_pkey,sorties_d_immobilisations_prix,'
          || 'sorties_d_immobilisations_quote_part,sorties_d_immobilisations_un_bien'
          || ' | sorties_d_immobilisations_cabinet * true admin_du_dossier(dossier_id) authenticated'
          || ' | _acces_avant_les_gardes 23 acces_avant_les_gardes false ; sorties_d_immobilisations_garde 31 garder_sorties_d_immobilisations true'
          || case when parts_des_biens then ' ; sorties_d_immobilisations_hors_des_parts_des_biens 23 garder_sorties_d_immobilisations_hors_des_parts_des_biens true' else '' end
          || ' | false'),
      (2, '2. le chef pose la cession de BR au 1er juin 2026 : acceptée, à son prix',
        null, 'chef', replace(replace(replace(replace(replace(inserer, '{BIEN}', quote_literal(br)), '{DATE}', '''2026-06-01'''), '{QP}', '2, 3'), '{BAREME}', '''{2024,2025}'''), '{DEDUITS}', 'null'),
        $q$(select nature || ' ' || date_sortie::text || ' ' || prix::text || ' ' || quote_part_numerateur || '/' || quote_part_denominateur || ' ' || annees_sous_bareme::text
             from sorties_d_immobilisations where immobilisation_id = '{BR}')$q$, 'OK', 'cession 2026-06-01 1000.00 2/3 {2024,2025}'),
      (3, '2b. le chef la change : modifiee_le avance (tenue par la base)',
        replace(sortie_de, '{A}', '2026') || $q$ update sorties_d_immobilisations set modifiee_le = '2000-01-01' where immobilisation_id = '{BR}';$q$,
        'chef', $q$update sorties_d_immobilisations set prix = 1500 where immobilisation_id = '{BR}';$q$,
        $q$(select prix::text || ' ' || (modifiee_le > '2000-01-02')::text from sorties_d_immobilisations where immobilisation_id = '{BR}')$q$, 'OK', '1500.00 true'),
      (4, '2c. le chef la retire',
        replace(sortie_de, '{A}', '2026'), 'chef', $q$delete from sorties_d_immobilisations where immobilisation_id = '{BR}';$q$,
        $q$(select count(*)::text from sorties_d_immobilisations where dossier_id = '{DA}')$q$, 'OK', '0'),
      (5, '2d. le client ne la pose pas : la porte refuse',
        null, 'client', replace(replace(replace(replace(replace(inserer, '{BIEN}', quote_literal(br)), '{DATE}', '''2026-06-01'''), '{QP}', '1, 1'), '{BAREME}', '''{}'''), '{DEDUITS}', 'null'),
        null, '42501', 'new row violates row-level security policy for table "sorties_d_immobilisations"'),
      (6, '2e. le client ne la voit ni ne la change',
        replace(sortie_de, '{A}', '2026'), 'client', $q$update sorties_d_immobilisations set prix = 1 where true;$q$,
        $q$(select prix::text from sorties_d_immobilisations where immobilisation_id = '{BR}')$q$, 'OK', '1000.00'),
      (7, '3. le bien d''un autre dossier : refusé',
        null, 'chef', replace(replace(replace(replace(replace(inserer, '{BIEN}', quote_literal(bs)), '{DATE}', '''2026-06-01'''), '{QP}', '1, 1'), '{BAREME}', '''{}'''), '{DEDUITS}', 'null'),
        null, '23514', 'Ce bien n''est pas au registre de ce dossier.'),
      (25, '3l. un bien sans nature : refusé (06/12/2026), la nature demandée d''abord',
        null, 'chef', replace(replace(replace(replace(replace(inserer, '{BIEN}', quote_literal(bn)), '{DATE}', '''2026-06-01'''), '{QP}', '1, 1'), '{BAREME}', '''{}'''), '{DEDUITS}', 'null'),
        null, '23514', 'Choisissez la nature de ce bien avant de le sortir du registre : c''est elle qui donne les comptes de l''écriture de sa sortie.'),
      (8, '3b. une sortie avant l''acquisition : refusée',
        null, 'chef', replace(replace(replace(replace(replace(inserer, '{BIEN}', quote_literal(br)), '{DATE}', '''2022-03-14'''), '{QP}', '1, 1'), '{BAREME}', '''{}'''), '{DEDUITS}', 'null'),
        null, '23514', 'La sortie précède l''acquisition du bien.'),
      (9, '3c. une sortie au jour du cumul repris : refusée',
        null, 'chef', replace(replace(replace(replace(replace(inserer, '{BIEN}', quote_literal(ba)), '{DATE}', '''2024-12-31'''), '{QP}', '1, 1'), '{BAREME}', '''{}'''), '{DEDUITS}', 'null'),
        null, '23514', 'La sortie n''est pas après le cumul repris du bien%'),
      (10, '3d. une part déduite plus grande que le cumul repris : refusée',
        null, 'chef', replace(replace(replace(replace(replace(inserer, '{BIEN}', quote_literal(ba)), '{DATE}', '''2026-06-01'''), '{QP}', '1, 1'), '{BAREME}', '''{}'''), '{DEDUITS}', '2000.01'),
        null, '23514', 'La part déduite d''un cumul repris va de zéro au cumul repris du bien.'),
      (11, '3e. une part déduite sans cumul repris : refusée',
        null, 'chef', replace(replace(replace(replace(replace(inserer, '{BIEN}', quote_literal(br)), '{DATE}', '''2026-06-01'''), '{QP}', '1, 1'), '{BAREME}', '''{}'''), '{DEDUITS}', '0'),
        null, '23514', 'La part déduite d''un cumul repris va de zéro au cumul repris du bien.'),
      (12, '3f. la part déduite égale au cumul repris : acceptée',
        null, 'chef', replace(replace(replace(replace(replace(inserer, '{BIEN}', quote_literal(ba)), '{DATE}', '''2026-06-01'''), '{QP}', '1, 1'), '{BAREME}', '''{}'''), '{DEDUITS}', '2000'),
        $q$(select deduits_du_cumul_repris::text from sorties_d_immobilisations where immobilisation_id = '{BA}')$q$, 'OK', '2000.00'),
      (13, '3g. une année sous le barème avant l''acquisition : refusée',
        null, 'chef', replace(replace(replace(replace(replace(inserer, '{BIEN}', quote_literal(br)), '{DATE}', '''2026-06-01'''), '{QP}', '1, 1'), '{BAREME}', '''{2021}'''), '{DEDUITS}', 'null'),
        null, '23514', 'Les années sous le barème vont de l''acquisition à la sortie du bien, chacune une fois.'),
      (14, '3h. une année sous le barème en double : refusée',
        null, 'chef', replace(replace(replace(replace(replace(inserer, '{BIEN}', quote_literal(br)), '{DATE}', '''2026-06-01'''), '{QP}', '1, 1'), '{BAREME}', '''{2024,2024}'''), '{DEDUITS}', 'null'),
        null, '23514', 'Les années sous le barème vont de l''acquisition à la sortie du bien, chacune une fois.'),
      (15, '3i. le bien d''une sortie qui change : refusé',
        replace(sortie_de, '{A}', '2026'), 'chef', $q$update sorties_d_immobilisations set immobilisation_id = '{BA}' where immobilisation_id = '{BR}';$q$,
        null, '23514', 'Une sortie ne change ni de dossier ni de bien%'),
      (16, '3j. une seconde sortie du même bien : refusée',
        replace(sortie_de, '{A}', '2026'), 'chef', replace(replace(replace(replace(replace(inserer, '{BIEN}', quote_literal(br)), '{DATE}', '''2026-07-01'''), '{QP}', '1, 1'), '{BAREME}', '''{}'''), '{DEDUITS}', 'null'),
        null, '23505', 'duplicate key value violates unique constraint "sorties_d_immobilisations_un_bien"%'),
      (26, '3m. l''exonération retenue, son taux (SORTIE2-Q1 (B)) : acceptée',
        null, 'chef', replace(replace(replace(replace(replace(inserer, '{BIEN}', quote_literal(br)), '{DATE}', '''2026-06-01'''), '{QP}', '1, 1'), '{BAREME}', '''{}'''), '{DEDUITS}', 'null')
          || $q$ update sorties_d_immobilisations set exoneration_numerateur = 13, exoneration_denominateur = 18 where immobilisation_id = '{BR}';$q$,
        $q$(select exoneration_numerateur || '/' || exoneration_denominateur from sorties_d_immobilisations where immobilisation_id = '{BR}')$q$, 'OK', '13/18'),
      (27, '3n. un taux sans son dénominateur : refusé',
        null, 'chef', replace(replace(replace(replace(replace(inserer, '{BIEN}', quote_literal(br)), '{DATE}', '''2026-06-01'''), '{QP}', '1, 1'), '{BAREME}', '''{}'''), '{DEDUITS}', 'null')
          || $q$ update sorties_d_immobilisations set exoneration_numerateur = 1 where immobilisation_id = '{BR}';$q$,
        null, '23514', 'new row for relation "sorties_d_immobilisations" violates check constraint "sorties_d_immobilisations_exoneration"%'),
      (28, '3o. … ou au-delà du tout',
        null, 'chef', replace(replace(replace(replace(replace(inserer, '{BIEN}', quote_literal(br)), '{DATE}', '''2026-06-01'''), '{QP}', '1, 1'), '{BAREME}', '''{}'''), '{DEDUITS}', 'null')
          || $q$ update sorties_d_immobilisations set exoneration_numerateur = 2, exoneration_denominateur = 1 where immobilisation_id = '{BR}';$q$,
        null, '23514', 'new row for relation "sorties_d_immobilisations" violates check constraint "sorties_d_immobilisations_exoneration"%'),
      (17, '3k. une quote-part au-delà du tout : refusée',
        null, 'chef', replace(replace(replace(replace(replace(inserer, '{BIEN}', quote_literal(br)), '{DATE}', '''2026-06-01'''), '{QP}', '4, 3'), '{BAREME}', '''{}'''), '{DEDUITS}', 'null'),
        null, '23514', 'new row for relation "sorties_d_immobilisations" violates check constraint "sorties_d_immobilisations_quote_part"%'),
      (18, '4. un exercice 2025 validé : une sortie de 2025 ne se pose plus',
        valide_2025, 'chef', replace(replace(replace(replace(replace(inserer, '{BIEN}', quote_literal(br)), '{DATE}', '''2025-06-01'''), '{QP}', '1, 1'), '{BAREME}', '''{}'''), '{DEDUITS}', 'null'),
        null, '23514', 'L''exercice 2025 est validé : un bien n''y sort plus du registre.'),
      (19, '4b. … une sortie de 2025 ne change plus',
        replace(sortie_de, '{A}', '2025') || valide_2025, 'chef', $q$update sorties_d_immobilisations set prix = 1 where immobilisation_id = '{BR}';$q$,
        null, '23514', 'L''exercice 2025 est validé : la sortie de ce bien ne change plus.'),
      (20, '4c. … ni ne se porte en 2026',
        replace(sortie_de, '{A}', '2025') || valide_2025, 'chef', $q$update sorties_d_immobilisations set date_sortie = '2026-06-01' where immobilisation_id = '{BR}';$q$,
        null, '23514', 'L''exercice 2025 est validé : la sortie de ce bien ne change plus.'),
      (21, '4d. … ne se retire plus, ni pour le propriétaire hors de la RLS',
        replace(sortie_de, '{A}', '2025') || valide_2025, 'proprio', $q$delete from sorties_d_immobilisations where immobilisation_id = '{BR}';$q$,
        null, '23514', 'L''exercice 2025 est validé : la sortie de ce bien ne se retire plus.'),
      -- La migration préparée `biens_sortis_figes` (n° 34) en base, le retrait du bien se refuse avant la cascade, sur le bien
      -- lui-même (sa garde `garder_bien_sorti_valide`, aux mots du bien) : le refus est le même, ses mots changent.
      (22, '4e. … ni par le retrait de son bien (la cascade)',
        replace(sortie_de, '{A}', '2025') || valide_2025, 'proprio', $q$delete from immobilisations where id = '{BR}';$q$,
        null, '23514', case when to_regprocedure('public.garder_bien_sorti_valide()') is null
                         then 'L''exercice 2025 est validé : la sortie de ce bien ne se retire plus.'
                         else 'L''exercice 2025 est validé : ce bien, sorti du registre le 01/06/2025, ne se retire plus.' end),
      (23, '4f. une sortie de 2026 change encore',
        replace(sortie_de, '{A}', '2026') || valide_2025, 'chef', $q$update sorties_d_immobilisations set prix = 1 where immobilisation_id = '{BR}';$q$,
        $q$(select prix::text from sorties_d_immobilisations where immobilisation_id = '{BR}')$q$, 'OK', '1.00'),
      -- La migration `depart_du_client` (INAL5) appliquée, un dossier qui porte un exercice validé ne se supprime qu'après le
      -- téléchargement de son paquet d'archive : on l'enregistre d'abord, à l'empreinte de l'exercice (EXECUTE : la table
      -- n'existe pas avant la migration).
      (24, '4g. la suppression du dossier emporte tout',
        replace(sortie_de, '{A}', '2025') || valide_2025
          || $q$do $p$ begin if to_regclass('public.paquets_d_archive_telecharges') is not null then
               execute 'insert into paquets_d_archive_telecharges (dossier_id, annee, empreinte_exercice, empreinte_du_manifeste, nb_fichiers, '
                 || 'nb_non_verifiees, telecharge_par) select dossier_id, annee, empreinte, repeat(''0'', 64), 2, 0, ''{CHEF}''::uuid '
                 || 'from exercices_valides where dossier_id = ''{DA}''';
             end if; end $p$;$q$,
        'proprio', $q$delete from dossiers where id = '{DA}';$q$,
        $q$(select count(*)::text from sorties_d_immobilisations where dossier_id = '{DA}')$q$, 'OK', '0')
    ) as v(rang, etape, pose, qui, geste, relu, code, attendu) order by rang
    loop
      v_code := 'OK';
      v_msg := null;
      v_obs := null;
      begin
        v_textes := array[e.pose, e.geste, e.relu, e.attendu];
        for i in 1 .. 4 loop
          if v_textes[i] is null then continue; end if;
          v_textes[i] := replace(replace(replace(replace(replace(v_textes[i], '{DA}', da), '{DS}', ds), '{BA}', ba), '{BR}', br), '{BS}', bs);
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

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni les dossiers jetables, ni leurs natures, leurs biens, leurs sorties ou leurs exercices validés',
    'ok', not exists (select 1 from dossiers where id in (da::uuid, ds::uuid))
      and not exists (select 1 from immobilisations where id in (ba::uuid, br::uuid, bs::uuid, bn::uuid) or libelle like 'ESSAI SORTIE%')
      and not exists (select 1 from natures_immobilisation where id in (na::uuid, ns::uuid))
      and not exists (select 1 from sorties_d_immobilisations where dossier_id in (da::uuid, ds::uuid))
      and not exists (select 1 from exercices_valides where dossier_id in (da::uuid, ds::uuid)),
    'observe', 'relu');
  perform set_config('essai.sorties_d_immobilisations', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.sorties_d_immobilisations')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
