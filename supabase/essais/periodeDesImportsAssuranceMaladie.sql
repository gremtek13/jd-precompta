-- LA PÉRIODE D'UN IMPORT DES PAIEMENTS DE L'ASSURANCE MALADIE, SUR SES SEULS PAIEMENTS INSÉRÉS (conception 53, § 14.1 ;
-- NOE4R-Q1 (A) ; la migration `periode_des_imports_assurance_maladie`, en production depuis le 28/11/2026, 262, par l'outil :
-- supabase/schema/20261128112518_periode_des_imports_assurance_maladie.sql). Le récit : HISTORIQUE.md, « 27/11/2026 —
-- NOE4R-Q1 ET NOE4R-Q2 », puis « TROIS MIGRATIONS EN PRODUCTION (262 À 264) ». À rejouer par `execute_sql` après toute migration qui touche `importer_paiements_assurance_maladie`
-- ou les deux tables des paiements ; le reste de la fonction (ses refus, ses droits, la lecture du client) :
-- paiementsAssuranceMaladie.sql, dont les étapes 24 et 72 suivent la même règle.
--
-- Ce qui se prouve ici : un import neuf porte la période de tous ses paiements ; un fichier qui en recouvre un autre ne porte
-- que celle des paiements qu'il insère — une journée neuve au milieu de journées passées, ou deux extrêmes neufs autour d'une
-- journée passée —, et ses seuls paiements neufs ; ses rejets restent ceux du fichier ; un fichier dont chaque paiement est
-- déjà en base se refuse toujours (« rien de neuf »), même quand il dit d'autres rejets, au lieu de s'écrire sans période ;
-- le client « Banque » suit la même règle ; le catalogue.
--
-- Depuis le 30/11/2026, les étapes 11 à 21 (NOEAM-Q1 (A) ; la migration `paiements_identiques_dans_un_exercice_valide`,
-- préparée : supabase/preparees/20261130160000_paiements_identiques_dans_un_exercice_valide.sql) : l'exercice validé jugé sur
-- les seuls paiements que la base ne passe pas. Le 30/12/2025 importé, 2025 validé (posé par le chef comme la restauration le
-- pose), un fichier qui porte ce 30/12/2025 aux mêmes chiffres et le 05/01/2026 neuf s'importe, le neuf seul entré ; un
-- 30/12/2025 qui diffère de la base (son net, ses régularisations, son nombre de factures) ou qu'elle n'a pas (une autre caisse,
-- l'autre part, la veille) refuse le fichier sous les mêmes mots, avant le conflit ; un fichier tout entier déjà en base se dit
-- « rien de neuf » ; le conflit d'une année ouverte reste refusé. Les étapes 22 et 23 (le filet de la base, 01/01/2027) : la
-- clé entière du paiement passé — le même 30/12/2025 sous un autre régime, la part complémentaire sous un autre organisme, que
-- la base n'a pas — refuse aussi ; sans elles, aucun essai ne voyait le régime ni l'organisme quitter ce jugement. Ces étapes suivent la règle que la base porte, au marqueur
-- `NOEAM-Q1` du corps de la fonction d'import : un code « NOEAM <code> » attend, sous la migration, ce code et cet attendu ;
-- sans elle, le refus de l'exercice validé (22023), que la base oppose alors au fichier entier. Leurs dates sont fixes : 2025
-- validé, 2026 ouvert. La requête d'une étape NOEAM qui écrit PUIS lit le fait en deux instructions : la seconde voit ce que la
-- première a écrit.
--
-- Un dossier jetable du cabinet du dossier `test` (préfixe `e5310000-0000-4000-8000`), où l'accès du client d'essai porte
-- « Banque ». Chaque étape se joue dans sa sous-transaction et s'y ANNULE (`ANNULATION_ETAPE`) : ce que le chef pose d'abord
-- (sous sa session), puis la requête du profil ; le jeu s'annule à la fin (`ANNULATION_ESSAI_GLOBALE`), et « rien n'est resté »
-- le relit. Les verdicts voyagent dans un réglage LOCAL à la transaction (`essai.periode_des_imports`), que la requête finale
-- lit : le fichier se joue d'un seul appel, ne crée ni table ni fonction, ne contient aucune instruction de suppression, et ne
-- rend rien qui dépende d'une ligne hors de son dossier. Hors de l'outil d'exécution, il se joue en UNE transaction
-- (`psql -1`). Sans la migration (le marqueur `NOE4R-Q1` absent du corps de la fonction d'import), une ligne dit qu'il attend
-- (EN ATTENTE) et rien ne s'écrit.
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  db constant text := 'e5310000-0000-4000-8000-0000000000d1';
  acces_b constant text := 'e5310000-0000-4000-8000-0000000000a1';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  jour constant date := (now() at time zone 'Europe/Paris')::date;
  -- Les paiements d'essai, chacun sous sa clé : la part obligatoire de J-5, la complémentaire de J-3, la part obligatoire de
  -- J-3 et celle de J-1 ; des centimes.
  p5 jsonb; p3c jsonb; p3o jsonb; p1 jsonb;
  imp_base text; imp_milieu text; imp_extremes text; imp_seul text; imp_autres_rejets text;
  -- NOEAM-Q1 : la règle que la base porte (vrai quand la fonction d'import ne juge l'exercice validé que sur les paiements
  -- qu'elle ne passe pas), et le refus de l'exercice validé, ses mots.
  noeam constant boolean := exists (select 1 from pg_proc p
    where p.oid = to_regprocedure('public.importer_paiements_assurance_maladie(uuid,jsonb)') and p.prosrc like '%NOEAM-Q1%');
  refus_exercice constant text := 'Un paiement de l''import tombe dans un exercice que le cabinet a validé : il ne s''importe plus.';
  -- Le 30/12/2025 tel qu'en base, ses six variantes (trois chiffres, trois clés), et le 05/01/2026, neuf ou à d'autres chiffres.
  a25 jsonb; a26 jsonb;
  imp_2025 text; imp_2025_2026 text; imp_identique text; imp_net text; imp_regul text; imp_factures text; imp_caisse text;
  imp_part text; imp_veille text; imp_conflit text;
  -- Les étapes 22 et 23 : le même 30/12/2025 sous un autre régime ; la part complémentaire du 30/12/2025 en base sous un
  -- organisme, et le même paiement sous un autre organisme.
  a25c jsonb; imp_2025_comp text; imp_regime text; imp_organisme text;
  -- Ce que le chef pose d'abord aux étapes NOEAM : un import d'avant la validation, puis l'exercice 2025 validé.
  exercice_2025 constant text := $q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes, nb_ecritures, total_debit, total_credit, empreinte) values ('{DB}', 2025, now(), '{CHEF}', 'engagement', 0, 0, 0, 0, repeat('0', 64))$q$;
  en_2025 constant text := $q$select 1 from importer_paiements_assurance_maladie('{DB}', '{V2025}'::jsonb); {EXERCICE_2025}$q$;
  en_2025_2026 constant text := $q$select 1 from importer_paiements_assurance_maladie('{DB}', '{V2025_2026}'::jsonb); {EXERCICE_2025}$q$;
  en_2025_comp constant text := $q$select 1 from importer_paiements_assurance_maladie('{DB}', '{V2025_COMP}'::jsonb); {EXERCICE_2025}$q$;
  e record; v_code text; v_msg text; v_req text; v_pose text; v_obs text; v_attendu text; v_code_attendu text;
  verdicts jsonb := '[]'::jsonb;
begin
  if not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
                   and p.proname = 'importer_paiements_assurance_maladie' and p.prosrc like '%NOE4R-Q1%') then
    perform set_config('essai.periode_des_imports', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration periode_des_imports_assurance_maladie (NOE4R-Q1)', 'ok', true,
      'observe', 'la fonction d''import date encore un import par tout son fichier : l''essai se joue dès que la migration y est'))::text, true);
    return;
  end if;
  p5 := jsonb_build_object('date_journee_comptable', to_char(jour - 5, 'YYYY-MM-DD'), 'regime', 1, 'caisse', 691, 'organisme_complementaire', null,
    'part', 'obligatoire', 'montant_centimes', 12345, 'regularisations_centimes', 0, 'nombre_de_factures', 7);
  p3c := jsonb_build_object('date_journee_comptable', to_char(jour - 3, 'YYYY-MM-DD'), 'regime', 1, 'caisse', 691, 'organisme_complementaire', null,
    'part', 'complementaire', 'montant_centimes', 2345, 'regularisations_centimes', 0, 'nombre_de_factures', 3);
  p3o := jsonb_build_object('date_journee_comptable', to_char(jour - 3, 'YYYY-MM-DD'), 'regime', 1, 'caisse', 691, 'organisme_complementaire', null,
    'part', 'obligatoire', 'montant_centimes', 4000, 'regularisations_centimes', 0, 'nombre_de_factures', 2);
  p1 := jsonb_build_object('date_journee_comptable', to_char(jour - 1, 'YYYY-MM-DD'), 'regime', 1, 'caisse', 691, 'organisme_complementaire', null,
    'part', 'obligatoire', 'montant_centimes', 900, 'regularisations_centimes', -100, 'nombre_de_factures', 1);
  -- Le premier fichier : J-5, J-3 (complémentaire), J-1, deux rejets.
  imp_base := jsonb_build_object('version', 1, 'paiements', jsonb_build_array(p5, p3c, p1),
    'rejets', jsonb_build_object('nombre', 2, 'montant_centimes', 4500))::text;
  -- Le même, la part obligatoire de J-3 en plus, trois autres rejets : une journée neuve au milieu de journées passées.
  imp_milieu := jsonb_build_object('version', 1, 'paiements', jsonb_build_array(p5, p3c, p3o, p1),
    'rejets', jsonb_build_object('nombre', 3, 'montant_centimes', 700))::text;
  -- La complémentaire de J-3 seule, sans rejets dits.
  imp_seul := jsonb_build_object('version', 1, 'paiements', jsonb_build_array(p3c), 'rejets', null)::text;
  -- J-5 et J-1 autour de la complémentaire de J-3 : deux extrêmes neufs autour d'une journée passée.
  imp_extremes := jsonb_build_object('version', 1, 'paiements', jsonb_build_array(p5, p3c, p1), 'rejets', null)::text;
  -- Le premier fichier, d'autres rejets dits.
  imp_autres_rejets := jsonb_build_object('version', 1, 'paiements', jsonb_build_array(p5, p3c, p1),
    'rejets', jsonb_build_object('nombre', 5, 'montant_centimes', 999))::text;
  -- NOEAM-Q1 : le 30/12/2025 (part obligatoire) et le 05/01/2026 ; puis les fichiers des étapes 11 à 20.
  a25 := jsonb_build_object('date_journee_comptable', '2025-12-30', 'regime', 1, 'caisse', 691, 'organisme_complementaire', null,
    'part', 'obligatoire', 'montant_centimes', 12345, 'regularisations_centimes', 0, 'nombre_de_factures', 7);
  a26 := jsonb_build_object('date_journee_comptable', '2026-01-05', 'regime', 1, 'caisse', 691, 'organisme_complementaire', null,
    'part', 'obligatoire', 'montant_centimes', 900, 'regularisations_centimes', 0, 'nombre_de_factures', 1);
  -- Ce que la base porte avant la validation de 2025 : le 30/12/2025 seul, ou avec le 05/01/2026.
  imp_2025 := jsonb_build_object('version', 1, 'paiements', jsonb_build_array(a25), 'rejets', null)::text;
  imp_2025_2026 := jsonb_build_object('version', 1, 'paiements', jsonb_build_array(a25, a26), 'rejets', null)::text;
  -- Le 30/12/2025 aux mêmes chiffres, le 05/01/2026 neuf, un rejet.
  imp_identique := jsonb_build_object('version', 1, 'paiements', jsonb_build_array(a25, a26),
    'rejets', jsonb_build_object('nombre', 1, 'montant_centimes', 300))::text;
  -- Le 30/12/2025 qui diffère par un seul chiffre, ou qui n'est pas en base sous sa clé (les mêmes chiffres ailleurs) ; le
  -- 05/01/2026 neuf.
  imp_net := jsonb_build_object('version', 1, 'paiements', jsonb_build_array(jsonb_set(a25, '{montant_centimes}', '13000'), a26), 'rejets', null)::text;
  imp_regul := jsonb_build_object('version', 1, 'paiements', jsonb_build_array(jsonb_set(a25, '{regularisations_centimes}', '-100'), a26), 'rejets', null)::text;
  imp_factures := jsonb_build_object('version', 1, 'paiements', jsonb_build_array(jsonb_set(a25, '{nombre_de_factures}', '8'), a26), 'rejets', null)::text;
  imp_caisse := jsonb_build_object('version', 1, 'paiements', jsonb_build_array(jsonb_set(a25, '{caisse}', '692'), a26), 'rejets', null)::text;
  imp_part := jsonb_build_object('version', 1, 'paiements', jsonb_build_array(jsonb_set(a25, '{part}', '"complementaire"'), a26), 'rejets', null)::text;
  imp_veille := jsonb_build_object('version', 1, 'paiements', jsonb_build_array(jsonb_set(a25, '{date_journee_comptable}', '"2025-12-29"'), a26), 'rejets', null)::text;
  -- Le 30/12/2025 aux mêmes chiffres, le 05/01/2026 à d'autres chiffres que la base.
  imp_conflit := jsonb_build_object('version', 1, 'paiements', jsonb_build_array(a25,
    jsonb_set(jsonb_set(a26, '{montant_centimes}', '1000'), '{nombre_de_factures}', '2')), 'rejets', null)::text;
  -- Le 30/12/2025 aux mêmes chiffres sous le régime 2, que la base n'a pas ; le 05/01/2026 neuf.
  imp_regime := jsonb_build_object('version', 1, 'paiements', jsonb_build_array(jsonb_set(a25, '{regime}', '2'), a26), 'rejets', null)::text;
  -- La part complémentaire du 30/12/2025 sous l'organisme 1234567890, en base avant la validation ; le même paiement, aux mêmes
  -- chiffres, sous l'organisme 1234567891, que la base n'a pas ; le 05/01/2026 neuf.
  a25c := jsonb_build_object('date_journee_comptable', '2025-12-30', 'regime', 1, 'caisse', 691, 'organisme_complementaire', 1234567890,
    'part', 'complementaire', 'montant_centimes', 2345, 'regularisations_centimes', 0, 'nombre_de_factures', 3);
  imp_2025_comp := jsonb_build_object('version', 1, 'paiements', jsonb_build_array(a25c), 'rejets', null)::text;
  imp_organisme := jsonb_build_object('version', 1, 'paiements', jsonb_build_array(jsonb_set(a25c, '{organisme_complementaire}', '1234567891'), a26), 'rejets', null)::text;
  begin
    -- Le jeu : un dossier jetable, et un accès « Banque » du client d'essai, insérés par le propriétaire comme
    -- `create-client-access` les insère — la case posée à l'insertion.
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, statut_tva) values
      (db::uuid, 'ESSAI PERIODE DES IMPORTS DB', cabinet, 'tresorerie', '455000', 'exonere');
    -- B6a (préparée) : « Banque », « Caisse » et « Achats » supposent « Dossier » (23514) ; sous la migration,
    -- les accès d'essai la portent aussi, ce qui ne change rien à ce que l'essai juge. Sans elle, le jeu d'hier.
    if exists (select from pg_attribute where attrelid = 'public.memberships'::regclass
               and attname = 'droit_dossier' and not attisdropped) then
      insert into memberships (id, user_id, dossier_id, role, email, droit_banque, droit_dossier) values
        (acces_b::uuid, client::uuid, db::uuid, 'client', 'essai-periode-des-imports@example.test', true, true);
    else
      insert into memberships (id, user_id, dossier_id, role, email, droit_banque) values
        (acces_b::uuid, client::uuid, db::uuid, 'client', 'essai-periode-des-imports@example.test', true);
    end if;

    -- Une étape : {rang, étape, ce que le CHEF pose d'abord (super-administrateur, sous sa session), le profil — `chef` ou
    -- `client` —, sa requête, le code attendu (`OK` : acceptée) et ce qu'elle rend, ou les mots du refus}. `{Jn}` : le jour de
    -- Paris décalé de n jours. La requête qui appelle la fonction d'écriture lit ce qu'elle rend (l'import écrit), jamais ce
    -- qu'elle a écrit ailleurs : ce que l'import a écrit se lit à l'étape suivante, posé par le chef.
    for e in select * from (values
      (1, '1. un import neuf : sa période est celle de tous ses paiements, tous insérés ; ses rejets, ceux du fichier', null, 'chef',
        $q$select i.periode_du || ' ' || i.periode_au || ' ' || i.nombre_de_rejets || ' ' || i.montant_rejete_centimes from importer_paiements_assurance_maladie('{DB}', '{BASE}'::jsonb) i$q$,
        'OK', '{J5} {J1} 2 4500'),
      (2, '2. une journée neuve au milieu de journées déjà en base : la période est celle de la seule neuve (le client « Banque »)',
        $q$select 1 from importer_paiements_assurance_maladie('{DB}', '{BASE}'::jsonb)$q$, 'client',
        $q$select i.periode_du || ' ' || i.periode_au from importer_paiements_assurance_maladie('{DB}', '{MILIEU}'::jsonb) i$q$,
        'OK', '{J3} {J3}'),
      (3, '3. … ses rejets restent ceux du fichier, journées passées comprises',
        $q$select 1 from importer_paiements_assurance_maladie('{DB}', '{BASE}'::jsonb)$q$, 'chef',
        $q$select i.nombre_de_rejets || ' ' || i.montant_rejete_centimes from importer_paiements_assurance_maladie('{DB}', '{MILIEU}'::jsonb) i$q$,
        'OK', '3 700'),
      (4, '4. … et seul le paiement neuf entre : l''import d''avant garde les siens, et sa période',
        $q$select 1 from importer_paiements_assurance_maladie('{DB}', '{BASE}'::jsonb); select 1 from importer_paiements_assurance_maladie('{DB}', '{MILIEU}'::jsonb)$q$, 'client',
        $q$select string_agg(c.n || ':' || c.du || '..' || c.au, ',' order by c.n desc) from (select count(p.id) as n, i.periode_du as du, i.periode_au as au from imports_assurance_maladie i left join paiements_assurance_maladie p on p.import_id = i.id where i.dossier_id = '{DB}' group by i.id, i.periode_du, i.periode_au) c$q$,
        'OK', '3:{J5}..{J1},1:{J3}..{J3}'),
      (5, '5. deux extrêmes neufs autour d''une journée déjà en base : la période va de l''un à l''autre',
        $q$select 1 from importer_paiements_assurance_maladie('{DB}', '{SEUL}'::jsonb)$q$, 'chef',
        $q$select i.periode_du || ' ' || i.periode_au from importer_paiements_assurance_maladie('{DB}', '{EXTREMES}'::jsonb) i$q$,
        'OK', '{J5} {J1}'),
      (6, '6. … et la journée passée reste à l''import qui l''a apportée',
        $q$select 1 from importer_paiements_assurance_maladie('{DB}', '{SEUL}'::jsonb); select 1 from importer_paiements_assurance_maladie('{DB}', '{EXTREMES}'::jsonb)$q$, 'chef',
        $q$select string_agg(c.n::text, ',' order by c.n) from (select count(*) as n from paiements_assurance_maladie p where p.dossier_id = '{DB}' group by p.import_id) c$q$,
        'OK', '1,2'),
      (7, '7. un fichier dont chaque paiement est déjà en base se refuse toujours, au lieu de s''écrire sans période (22023)',
        $q$select 1 from importer_paiements_assurance_maladie('{DB}', '{BASE}'::jsonb)$q$, 'client',
        $q$select 1 from importer_paiements_assurance_maladie('{DB}', '{BASE}'::jsonb)$q$, '22023', 'Ces paiements sont déjà tous importés : rien de neuf.'),
      (8, '8. … même quand il dit d''autres rejets : ils ne s''écrivent pas une seconde fois (22023)',
        $q$select 1 from importer_paiements_assurance_maladie('{DB}', '{BASE}'::jsonb)$q$, 'chef',
        $q$select 1 from importer_paiements_assurance_maladie('{DB}', '{AUTRES_REJETS}'::jsonb)$q$, '22023', 'Ces paiements sont déjà tous importés : rien de neuf.'),
      (9, '9. … et rien n''en est resté : un seul import, le premier, ses rejets',
        $q$select 1 from importer_paiements_assurance_maladie('{DB}', '{BASE}'::jsonb)$q$, 'chef',
        $q$select count(*) || ' ' || min(i.nombre_de_rejets) || ' ' || min(i.montant_rejete_centimes) from imports_assurance_maladie i where i.dossier_id = '{DB}'$q$,
        'OK', '1 2 4500'),
      -- NOEAM-Q1 : le chef importe le 30/12/2025 (et le 05/01/2026 à l'étape 20), puis pose 2025 validé.
      (11, '11. NOEAM-Q1 : le 30/12/2025 en base aux mêmes chiffres, 2025 validé, un fichier qui le porte avec le 05/01/2026 neuf s''importe — sa période, le seul neuf ; ses rejets, ceux du fichier (le client « Banque ») ; sans la migration, le fichier entier se refuse (22023)',
        '{EN_2025}', 'client',
        $q$select i.periode_du || ' ' || i.periode_au || ' ' || i.nombre_de_rejets || ' ' || i.montant_rejete_centimes from importer_paiements_assurance_maladie('{DB}', '{IDENTIQUE}'::jsonb) i$q$,
        'NOEAM OK', '2026-01-05 2026-01-05 1 300'),
      (12, '12. … le 05/01/2026 seul entre : le 30/12/2025 reste à l''import qui l''a apporté, à ses chiffres',
        '{EN_2025}', 'chef',
        $q$select 1 from importer_paiements_assurance_maladie('{DB}', '{IDENTIQUE}'::jsonb); select string_agg(p.date_journee_comptable || ':' || p.montant_centimes || ':' || i.periode_du || '..' || i.periode_au, ',' order by p.date_journee_comptable) from paiements_assurance_maladie p join imports_assurance_maladie i on i.id = p.import_id where p.dossier_id = '{DB}'$q$,
        'NOEAM OK', '2025-12-30:12345:2025-12-30..2025-12-30,2026-01-05:900:2026-01-05..2026-01-05'),
      (13, '13. un 30/12/2025 qui diffère de la base par son net refuse le fichier entier, sous les mêmes mots, avant le conflit (22023)',
        '{EN_2025}', 'chef', $q$select 1 from importer_paiements_assurance_maladie('{DB}', '{NET}'::jsonb)$q$, '22023', '{REFUS_EXERCICE}'),
      (14, '14. … par ses régularisations (22023)',
        '{EN_2025}', 'chef', $q$select 1 from importer_paiements_assurance_maladie('{DB}', '{REGUL}'::jsonb)$q$, '22023', '{REFUS_EXERCICE}'),
      (15, '15. … par son nombre de factures (22023)',
        '{EN_2025}', 'client', $q$select 1 from importer_paiements_assurance_maladie('{DB}', '{FACTURES}'::jsonb)$q$, '22023', '{REFUS_EXERCICE}'),
      (16, '16. un 30/12/2025 que la base n''a pas — les mêmes chiffres sous une autre caisse — refuse le fichier (22023)',
        '{EN_2025}', 'chef', $q$select 1 from importer_paiements_assurance_maladie('{DB}', '{CAISSE}'::jsonb)$q$, '22023', '{REFUS_EXERCICE}'),
      (17, '17. … sous l''autre part (22023)',
        '{EN_2025}', 'chef', $q$select 1 from importer_paiements_assurance_maladie('{DB}', '{PART}'::jsonb)$q$, '22023', '{REFUS_EXERCICE}'),
      (18, '18. … la veille (22023)',
        '{EN_2025}', 'client', $q$select 1 from importer_paiements_assurance_maladie('{DB}', '{VEILLE}'::jsonb)$q$, '22023', '{REFUS_EXERCICE}'),
      (19, '19. un fichier dont le seul paiement, le 30/12/2025, est en base aux mêmes chiffres : rien de neuf (22023) ; sans la migration, l''exercice validé (22023)',
        '{EN_2025}', 'client', $q$select 1 from importer_paiements_assurance_maladie('{DB}', '{V2025}'::jsonb)$q$,
        'NOEAM 22023', 'Ces paiements sont déjà tous importés : rien de neuf.'),
      (20, '20. le 30/12/2025 passé, un 05/01/2026 en base à d''autres chiffres refuse toujours, sa journée nommée (22023) ; sans la migration, l''exercice validé (22023)',
        '{EN_2025_2026}', 'chef', $q$select 1 from importer_paiements_assurance_maladie('{DB}', '{CONFLIT}'::jsonb)$q$,
        'NOEAM 22023', 'Un paiement de l''import est déjà en base avec d''autres chiffres (la journée comptable du 05/01/2026) : retirer d''abord l''import qui le porte.'),
      -- La clé entière d'un paiement passé : son régime et son organisme complémentaire comptent comme sa caisse et sa part.
      (22, '22. un 30/12/2025 que la base n''a pas — les mêmes chiffres sous un autre régime — refuse le fichier (22023)',
        '{EN_2025}', 'chef', $q$select 1 from importer_paiements_assurance_maladie('{DB}', '{REGIME}'::jsonb)$q$, '22023', '{REFUS_EXERCICE}'),
      (23, '23. … la part complémentaire du 30/12/2025 en base sous un organisme, le même paiement sous un autre organisme (le client « Banque ») (22023)',
        '{EN_2025_COMP}', 'client', $q$select 1 from importer_paiements_assurance_maladie('{DB}', '{ORGANISME}'::jsonb)$q$, '22023', '{REFUS_EXERCICE}')
    ) as t(rang, etape, pose, profil, requete, code, attendu) loop
      v_code := 'OK'; v_msg := null; v_obs := null;
      v_attendu := replace(replace(replace(replace(e.attendu,
        '{J5}', to_char(jour - 5, 'YYYY-MM-DD')), '{J3}', to_char(jour - 3, 'YYYY-MM-DD')), '{J1}', to_char(jour - 1, 'YYYY-MM-DD')),
        '{REFUS_EXERCICE}', refus_exercice);
      -- NOEAM-Q1 : « NOEAM <code> » attend, sous la migration, ce code et cet attendu ; sans elle, le refus de l'exercice validé.
      v_code_attendu := e.code;
      if e.code like 'NOEAM %' then
        if noeam then
          v_code_attendu := substr(e.code, 7);
        else
          v_code_attendu := '22023';
          v_attendu := refus_exercice;
        end if;
      end if;
      begin
        if e.pose is not null then
          v_pose := replace(replace(replace(replace(e.pose, '{EN_2025_COMP}', en_2025_comp), '{EN_2025_2026}', en_2025_2026), '{EN_2025}', en_2025),
            '{EXERCICE_2025}', exercice_2025);
          v_pose := replace(replace(replace(replace(v_pose, '{V2025_COMP}', imp_2025_comp), '{V2025_2026}', imp_2025_2026), '{V2025}', imp_2025), '{CHEF}', chef);
          v_pose := replace(replace(replace(replace(replace(replace(v_pose, '{BASE}', imp_base), '{MILIEU}', imp_milieu), '{SEUL}', imp_seul),
            '{EXTREMES}', imp_extremes), '{AUTRES_REJETS}', imp_autres_rejets), '{DB}', db);
          execute 'set local role authenticated';
          perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
          execute v_pose;
          reset role;
          perform set_config('request.jwt.claims', '', true);
        end if;
        v_req := replace(replace(replace(replace(replace(replace(e.requete, '{IDENTIQUE}', imp_identique), '{NET}', imp_net), '{REGUL}', imp_regul),
          '{FACTURES}', imp_factures), '{CAISSE}', imp_caisse), '{PART}', imp_part);
        v_req := replace(replace(replace(v_req, '{VEILLE}', imp_veille), '{CONFLIT}', imp_conflit), '{V2025}', imp_2025);
        v_req := replace(replace(v_req, '{REGIME}', imp_regime), '{ORGANISME}', imp_organisme);
        v_req := replace(replace(replace(replace(replace(replace(v_req, '{BASE}', imp_base), '{MILIEU}', imp_milieu), '{SEUL}', imp_seul),
          '{EXTREMES}', imp_extremes), '{AUTRES_REJETS}', imp_autres_rejets), '{DB}', db);
        begin
          execute 'set local role authenticated';
          perform set_config('request.jwt.claims',
            json_build_object('sub', case e.profil when 'chef' then chef else client end, 'role', 'authenticated')::text, true);
          execute v_req into v_obs;
          reset role;
          v_msg := coalesce(v_obs, '');
        exception when others then
          reset role;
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
        'ok', v_code = v_code_attendu and v_msg = v_attendu, 'observe', v_code || ' ' || coalesce(v_msg, '-'));
    end loop;

    -- Le catalogue : le corps à son marqueur ; la fonction aux droits du propriétaire, son chemin fixé ; authenticated
    -- l'exécute, ni l'anonyme ni PUBLIC ; le commentaire de la colonne dit la règle.
    verdicts := verdicts || jsonb_build_object('rang', 10, 'etape', '10. le catalogue : la fonction d''import à son marqueur, aux droits du propriétaire, son chemin fixé ; authenticated l''exécute, ni l''anonyme ni PUBLIC ; la colonne dit la règle',
      'ok', (select count(*) from pg_proc p
              where p.oid = 'public.importer_paiements_assurance_maladie(uuid, jsonb)'::regprocedure
                and p.prosrc like '%NOE4R-Q1%' and p.prosecdef
                and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')
                and not has_function_privilege('anon', p.oid, 'execute')
                and has_function_privilege('authenticated', p.oid, 'execute')
                and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)) = 1
        and col_description('public.imports_assurance_maladie'::regclass,
              (select a.attnum from pg_attribute a where a.attrelid = 'public.imports_assurance_maladie'::regclass and a.attname = 'periode_du'))
            like '%NOE4R-Q1%',
      'observe', 'relu au catalogue');
    -- NOEAM-Q1 : le marqueur du corps et le commentaire de la fonction vont ensemble (la migration pose les deux, son retour
    -- les retire tous deux).
    verdicts := verdicts || jsonb_build_object('rang', 21, 'etape', '21. le catalogue (NOEAM-Q1) : le corps de la fonction d''import porte le marqueur si et seulement si son commentaire dit la règle',
      'ok', noeam = coalesce(obj_description('public.importer_paiements_assurance_maladie(uuid, jsonb)'::regprocedure, 'pg_proc') like '%NOEAM-Q1%', false),
      'observe', case when noeam then 'la règle de NOEAM-Q1, relue au catalogue' else 'la règle d''hier, relue au catalogue' end);
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  -- Rien n'est resté : ni le dossier jetable, ni son accès, ni ses imports et paiements, ni son exercice validé.
  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni le dossier jetable, ni son accès, ni ses imports et paiements, ni son exercice validé',
    'ok', not exists (select 1 from dossiers where id = db::uuid)
      and not exists (select 1 from memberships where id = acces_b::uuid)
      and not exists (select 1 from imports_assurance_maladie where dossier_id = db::uuid)
      and not exists (select 1 from paiements_assurance_maladie where dossier_id = db::uuid)
      and not exists (select 1 from exercices_valides where dossier_id = db::uuid),
    'observe', 'relu');
  perform set_config('essai.periode_des_imports', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.periode_des_imports')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
