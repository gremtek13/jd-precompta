-- LES MONTANTS ET LES TAUX D'UNE FACTURE JUGÉS À SA VALIDATION (FACT2-Q1 ET FACT2-Q2), ÉPROUVÉS EN BASE (02/12/2026) — à
-- rejouer par `execute_sql` après toute migration qui touche `factures_emises`, `facture_lignes`, leurs déclencheurs,
-- `enregistrer_facture`, `centimes_ligne_facture` ou la garde des factures. La migration, PRÉPARÉE, pas appliquée :
-- supabase/preparees/20261202100000_montants_et_taux_a_la_validation.sql (son retour : supabase/preparees/retour/) ; le
-- module dont elle dit les mots : src/lib/statutTva.ts (`refusTauxPositif`), confronté par
-- src/lib/montantsEtTauxALaValidation.test.ts ; le récit : HISTORIQUE.md, « 02/12/2026 — LA FACTURATION D'UN PRATICIEN,
-- RELUE PAR L'EXÉCUTION » et « 02/12/2026 — FACT2 : LES ESSAIS REPRIS ».
--
-- Ce qui se prouve ici :
--   - LE CATALOGUE : le déclencheur, ligne, avant la mise à jour, au seul passage à « validée », sur sa fonction DEFINER au
--     chemin fixé, que personne n'exécute ; il suit la garde des factures et celle des mentions dans l'ordre des noms et
--     précède les reprises, la marque d'acompte, la numérotation et la source de la vente ;
--   - LA LIGNE TAXÉE D'UNE FRANCHISE OU D'UN EXONÉRÉ (FACT2-Q2, 22023, les mots de `refusTauxPositif`), pour le cabinet comme
--     pour le client « Ventes » : refusée, la première dans l'ordre des lignes nommée par son taux — chacune avec, à côté, la
--     même facture au taux nul, qui se valide (une mutation) ; un redevable valide la même ligne ; un AVOIR n'est pas jugé
--     sur ses taux : celui d'une facture d'une franchise taxée à tort, restaurée, se valide ;
--   - L'EN-TÊTE, SOMME DE SES LIGNES AU CENTIME (FACT2-Q1, 22023) : un en-tête de 1 € sur des lignes de 100 €, une TVA de
--     21 € pour 20, un HT faux seul (un TTC faux seul, la contrainte du TTC le refuse avant), un en-tête nul (ce que les essais d'avant le 02/12/2026 envoyaient), un avoir de
--     -0,01 € sur des lignes de -100 € — refusés, chacun à côté de son en-tête juste, qui se valide ; des lignes où l'arrondi
--     se joue, l'en-tête de `calculerTotaux` accepté et celui de la somme arrondie d'un coup refusé ; le client « Ventes » de
--     même ; un brouillon incohérent s'enregistre (seule la validation se juge) ;
--   - L'ORDRE : la date à venir (la garde des factures), puis l'adresse (la garde des mentions), puis le taux, puis
--     l'en-tête, et l'en-tête avant la nature qu'exige la source de la vente d'un dossier basculé ;
--   - LA RESTAURATION N'Y PASSE PAS : le super-administrateur insère encore une facture validée incohérente dans un dossier
--     sans série (une sauvegarde d'avant la migration se restaure) ; sans super-administrateur, l'insertion se refuse comme
--     hier, et les deux contrôles qui en dépendent le disent ;
--   - et que RIEN ne reste en base.
-- Tout se joue dans cinq dossiers JETABLES du cabinet du chef (R, redevable ; F, en franchise ; E, exonéré, son article ;
-- V, en franchise, basculé, où le client de l'essai a un accès « Ventes » ; H, en franchise, sans série, pour la
-- restauration), au sein d'un bloc qui s'annule entièrement à la fin (`ANNULATION_ESSAI_GLOBALE`) ; chaque contrôle dans sa
-- sous-transaction, annulée elle aussi (`ANNULATION_ESSAI`) ; les étapes « jeu » et « fait » restent jusqu'à l'annulation
-- finale, et une étape peut rendre une valeur que les suivantes citent (`{CLE}`). Un refus se juge à son code ET à son
-- message (`like`). Le fichier se joue d'un seul appel, ne crée aucun objet et ne porte AUCUNE instruction de retrait de
-- ligne ; il ne rend rien qui dépende d'une ligne hors de ses dossiers (l'écart seul). SANS LA MIGRATION, une ligne dit
-- qu'il attend (EN ATTENTE) et rien ne s'écrit. Données FICTIVES.

do $essai$
declare
  client uuid := '797fe440-df8d-4b8e-828b-d148927bfd60';
  chef uuid := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  jour date := (now() at time zone 'Europe/Paris')::date;
  cabinet uuid;
  ids jsonb;
  verdicts jsonb := '[]'::jsonb;
  en_base boolean;
  chef_super boolean;
  nbsp constant text := chr(160);
  s record;
  k text;
  ordre text;
  attendu text;
  rendu text;
  code_recu text;
  message text;
  ok boolean;
  erreur text;
  avant text;
  apres text;
begin
  en_base := to_regprocedure('public.garder_montants_a_la_validation()') is not null
    and exists (select 1 from pg_trigger where tgrelid = 'public.factures_emises'::regclass
                 and tgname = 'factures_emises_figees_montants');
  if not en_base then
    perform set_config('essai.montants_et_taux', jsonb_build_array(jsonb_build_object('controle',
      '00. la migration montants_et_taux_a_la_validation est en base (son témoin : la fonction garder_montants_a_la_validation et le déclencheur factures_emises_figees_montants)',
      'genre', 'attente', 'observe', 'absente : rien ne s''est joué ni écrit', 'ok', false))::text, true);
    return;
  end if;
  select ca.cabinet_id into cabinet from cabinet_admins ca where ca.user_id = chef and ca.role = 'comptable_en_chef'
   order by ca.cabinet_id limit 1;
  if cabinet is null or exists (select 1 from cabinet_admins where user_id = client)
     or exists (select 1 from super_admins where user_id = client) then
    raise exception 'ESSAI_IMPOSSIBLE : le chef de l''essai ou le client d''essai (sans cabinet) manque';
  end if;
  chef_super := exists (select 1 from super_admins where user_id = chef);

  ids := jsonb_build_object('CLIENT', client, 'CHEF', chef, 'CAB', cabinet,
    'DR', 'f2a00000-0000-4000-8000-0000000000a1', 'DF', 'f2a00000-0000-4000-8000-0000000000a2',
    'DE', 'f2a00000-0000-4000-8000-0000000000a3', 'DV', 'f2a00000-0000-4000-8000-0000000000a4',
    'DH', 'f2a00000-0000-4000-8000-0000000000a5', 'ACCES', 'f2a00000-0000-4000-8000-0000000000c1',
    'JOUR', to_char(jour, 'YYYY-MM-DD'), 'DEMAIN', to_char(jour + 1, 'YYYY-MM-DD'),
    -- Une facture à un particulier, de services, du jour ; l'émetteur, celui des dossiers jetables.
    'BASE', jsonb_build_object('type', 'facture', 'tiers_nom', 'ESSAI FACT2 CLIENT', 'type_client', 'non_assujetti',
      'nature_operation', 'services', 'date_emission', to_char(jour, 'YYYY-MM-DD'),
      'emetteur_nom', 'ESSAI FACT2 SAS', 'emetteur_siret', '12345678200010', 'emetteur_adresse', '1 rue de l Essai, 75001 Paris')::text,
    -- Les mentions de TVA : la franchise, l'exonération des soins.
    'MF', '{"mentions_legales":"TVA non applicable, art. 293 B du CGI."}',
    'ME', '{"mentions_legales":"Exonération de TVA, art. 261, 4, 1° du CGI."}',
    -- Les en-têtes.
    'H100', '{"montant_ht":100,"montant_tva":20,"montant_ttc":120}',
    'H0', '{"montant_ht":100,"montant_tva":0,"montant_ttc":100}',
    -- Les lignes : 100 € à 20 % ; à 0 % ; à 5,5 % ; trois lignes, 0 %, 10 %, 20 %, la première taxée à 10 %.
    'L20', '[{"designation":"ESSAI FACT2 PRESTATION","quantite":1,"prix_unitaire_ht":100,"taux_tva":20}]',
    'L0', '[{"designation":"ESSAI FACT2 SOIN","quantite":1,"prix_unitaire_ht":100,"taux_tva":0}]',
    'L55', '[{"designation":"ESSAI FACT2 LIVRE","quantite":1,"prix_unitaire_ht":100,"taux_tva":5.5}]',
    'L3', '[{"designation":"a","quantite":1,"prix_unitaire_ht":40,"taux_tva":0},{"designation":"b","quantite":1,"prix_unitaire_ht":30,"taux_tva":10},{"designation":"c","quantite":1,"prix_unitaire_ht":30,"taux_tva":20}]',
    -- Des lignes où l'arrondi se joue (celles de montantsEtTauxALaValidation.test.ts) : ligne par ligne, 112,40 € HT et
    -- 21,56 € de TVA ; la TVA de la somme, arrondie d'un coup, ferait 21,55 €.
    'LA', '[{"designation":"a","quantite":1,"prix_unitaire_ht":100,"taux_tva":20},{"designation":"b","quantite":0.5,"prix_unitaire_ht":32.05,"taux_tva":20},{"designation":"c","quantite":3,"prix_unitaire_ht":0.335,"taux_tva":5.5},{"designation":"d","quantite":1,"prix_unitaire_ht":-12.5,"taux_tva":20},{"designation":"e","quantite":7,"prix_unitaire_ht":1.123456,"taux_tva":10}]',
    'LAV', '[{"designation":"ESSAI FACT2 AVOIR","quantite":-1,"prix_unitaire_ht":100,"taux_tva":20}]',
    'VENTES', '{"emetteur_nom":"ESSAI FACT2 VENTES SAS","emetteur_adresse":"3 rue de l Essai, 75001 Paris"}',
    'LIRE', 'select statut || ''|'' || coalesce(statut_tva, ''∅'') || ''|'' || montant_ht || ''/'' || montant_tva || ''/'' || montant_ttc from factures_emises where id = ');

  select string_agg(n::text, '/') into avant from (values
    ((select count(*) from dossiers)), ((select count(*) from memberships)), ((select count(*) from factures_emises)),
    ((select count(*) from facture_lignes)), ((select count(*) from facture_numerotation))
  ) as x(n);

  verdicts := verdicts || jsonb_build_object('controle', '00. la migration montants_et_taux_a_la_validation est en base', 'genre', 'controle',
    'observe', 'présente ; le chef d''essai ' || case when chef_super then 'est' else 'n''est pas' end || ' super-administrateur', 'ok', true);

  begin
    for s in select * from (values
      -- (numéro, genre, contrôle, qui, ordre, code attendu ou OK, message ou valeur attendus, clé)

      -- ══ Le jeu ══════════
      ('j1', 'jeu', 'dossiers jetables R (redevable), F (franchise), E (exonéré), V (franchise, basculé) et H (franchise, sans série)', 'proprietaire',
        $q$insert into dossiers (id, nom, cabinet_id, siret, adresse, statut_tva, assujetti_tva, article_exoneration, numero_tva_attribue,
             ventes_par_les_factures, forme_juridique, denomination_imprimee) values
          ('{DR}', 'ESSAI FACT2 R', '{CAB}', '12345678200010', '1 rue de l''Essai, 75001 Paris', 'redevable', true, null, false, false, '5710', 'ESSAI FACT2 SAS'),
          ('{DF}', 'ESSAI FACT2 F', '{CAB}', '12345678200010', '1 rue de l''Essai, 75001 Paris', 'franchise', false, null, false, false, '5710', 'ESSAI FACT2 SAS'),
          ('{DE}', 'ESSAI FACT2 E', '{CAB}', '12345678200010', '1 rue de l''Essai, 75001 Paris', 'exonere', false, 'cgi_261_4_1', false, false, '5710', 'ESSAI FACT2 SAS'),
          ('{DV}', 'ESSAI FACT2 V', '{CAB}', '12345678200010', '3 rue de l Essai, 75001 Paris', 'franchise', false, null, false, true, '5710', 'ESSAI FACT2 VENTES SAS'),
          ('{DH}', 'ESSAI FACT2 H', '{CAB}', '12345678200010', '1 rue de l''Essai, 75001 Paris', 'franchise', false, null, false, false, '5710', 'ESSAI FACT2 SAS')
          returning id::text$q$, 'OK', null, null),
      ('j2', 'jeu', 'l''accès « Ventes » du client d''essai au dossier V', 'proprietaire',
        $q$insert into memberships (id, user_id, dossier_id, role, email, droit_ventes) values ('{ACCES}', '{CLIENT}', '{DV}', 'client', 'essai-fact2@example.test', true) returning id::text$q$, 'OK', null, null),

      -- ══ 0. Le catalogue ══════════
      ('01', 'controle', 'le déclencheur : ligne, avant la mise à jour, au seul passage à « validée », sur sa fonction DEFINER au chemin fixé', 'proprietaire',
        $q$select t.tgfoid::regproc::text || '|' || ((t.tgtype & 1) <> 0)::text || '|' || ((t.tgtype & 2) <> 0)::text || '|'
              || ((t.tgtype & 4) <> 0)::text || '|' || ((t.tgtype & 8) <> 0)::text || '|' || ((t.tgtype & 16) <> 0)::text || '|' || t.tgenabled::text
              || '|' || (pg_get_triggerdef(t.oid) like '%WHEN (((new.statut = ''validee''::text) AND (old.statut IS DISTINCT FROM ''validee''::text)))%')::text
              || '|' || (select p.prosecdef::text || '|' || array_to_string(p.proconfig, ',') from pg_proc p where p.oid = t.tgfoid)
            from pg_trigger t where t.tgrelid = 'public.factures_emises'::regclass and t.tgname = 'factures_emises_figees_montants'$q$,
        'OK', 'garder_montants_a_la_validation|true|true|false|false|true|O|true|true|search_path=public', null),
      ('02', 'controle', 'sa fonction : personne ne l''exécute, ni l''anonyme ni les connectés', 'proprietaire',
        $q$select has_function_privilege('anon', 'public.garder_montants_a_la_validation()', 'execute')::text
            || '|' || has_function_privilege('authenticated', 'public.garder_montants_a_la_validation()', 'execute')::text$q$,
        'OK', 'false|false', null),
      ('03', 'controle', 'l''ordre des noms : la garde des factures, celle des mentions, puis lui, puis les reprises, la marque d''acompte, la numérotation et la source de la vente', 'proprietaire',
        $q$select string_agg(t.tgname::text, ',' order by t.tgname::text collate "C") from pg_trigger t
            where t.tgrelid = 'public.factures_emises'::regclass and not t.tgisinternal
              and (t.tgtype & 1) <> 0 and (t.tgtype & 2) <> 0 and (t.tgtype & 16) <> 0 and t.tgname <> '_acces_avant_les_gardes'$q$,
        -- Avec la garde du total et de la chronologie (FACT2-Q3 et Q4, préparée), la sienne après la numérotation : attendue si sa
        -- fonction est en base (signeEtChronologieALaValidation.sql la juge).
        'OK', 'factures_emises_figees,factures_emises_figees_mentions,factures_emises_figees_montants,factures_emises_figees_reprises,factures_emises_marque_d_acompte,factures_emises_numerotation,'
          || case when to_regprocedure('public.garder_signe_et_chronologie_a_la_validation()') is not null then 'factures_emises_signe_et_chronologie,' else '' end
          || 'factures_emises_source_de_la_vente'
          -- Avec les citations entre dossiers (CATDOS2-Q1, préparée), la garde de la facture d'origine, la dernière
          -- (citationsEntreDossiers.sql la juge).
          || case when to_regprocedure('public.garder_citation_entre_dossiers()') is not null then ',factures_emises_tient_sa_citation_facture_origine' else '' end, null),

      -- ══ 1. La ligne taxée d'une franchise ou d'un exonéré (FACT2-Q2) ══════════
      ('10', 'controle', 'une ligne à 20 % d''un dossier en franchise : refusée, sous les mots de l''écran', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DF}', null, '{BASE}'::jsonb || '{MF}'::jsonb || '{H100}'::jsonb, '{L20}'::jsonb, true) f$q$,
        '22023', 'Un dossier en franchise en base ne facture pas de TVA : une ligne à 20' || chr(160) || '% la rendrait due (art. 283, 3 du CGI). S’il a dépassé les seuils de la franchise, il est redevable : change son statut de TVA.', null),
      ('M10', 'mutation', 'le contrôle 10 au taux nul : elle se valide', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DF}', null, '{BASE}'::jsonb || '{MF}'::jsonb || '{H0}'::jsonb, '{L0}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|franchise|100/0/100', null),
      ('11', 'controle', 'une ligne à 5,5 % d''un dossier exonéré : refusée, le taux écrit à la virgule', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DE}', null, '{BASE}'::jsonb || '{ME}'::jsonb || '{"montant_ht":100,"montant_tva":5.5,"montant_ttc":105.5}'::jsonb, '{L55}'::jsonb, true) f$q$,
        '22023', 'Un dossier exonéré ne facture pas de TVA : une ligne à 5,5' || chr(160) || '% la rendrait due (art. 283, 3 du CGI). Si une partie de son activité est taxable, il est redevable, avec l’article de son exonération.', null),
      ('M11', 'mutation', 'le contrôle 11 au taux nul : elle se valide', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DE}', null, '{BASE}'::jsonb || '{ME}'::jsonb || '{H0}'::jsonb, '{L0}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|exonere|100/0/100', null),
      ('12', 'controle', 'trois lignes, 0 %, 10 %, 20 %, en franchise : la première taxée dans l''ordre des lignes est nommée (10 %)', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DF}', null, '{BASE}'::jsonb || '{MF}'::jsonb || '{"montant_ht":100,"montant_tva":9,"montant_ttc":109}'::jsonb, '{L3}'::jsonb, true) f$q$,
        '22023', 'Un dossier en franchise en base ne facture pas de TVA : une ligne à 10' || chr(160) || '% la rendrait due %', null),
      ('13', 'controle', 'le client « Ventes » : une ligne à 20 % de son dossier en franchise, refusée de même', 'client',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, '{BASE}'::jsonb || '{VENTES}'::jsonb || '{MF}'::jsonb || '{H100}'::jsonb, '{L20}'::jsonb, true) f$q$,
        '22023', 'Un dossier en franchise en base ne facture pas de TVA : une ligne à 20' || chr(160) || '% la rendrait due %', null),
      ('M13', 'mutation', 'le contrôle 13 au taux nul : le client la valide', 'client',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, '{BASE}'::jsonb || '{VENTES}'::jsonb || '{MF}'::jsonb || '{H0}'::jsonb, '{L0}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|franchise|100/0/100', null),
      ('14', 'controle', 'la même ligne à 20 % d''un dossier redevable : validée', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb, '{L20}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|redevable|100/20/120', null),
      ('15', 'controle', 'un brouillon à 20 % d''un dossier en franchise s''enregistre (seule la validation se juge)', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DF}', null, '{BASE}'::jsonb || '{MF}'::jsonb || '{H100}'::jsonb, '{L20}'::jsonb, false) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'brouillon|∅|100/20/120', null),

      -- ══ 2. L'en-tête, somme de ses lignes au centime (FACT2-Q1) ══════════
      ('20', 'controle', 'un en-tête de 1 € sur une ligne de 100 € : refusé', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{"montant_ht":1,"montant_tva":0.2,"montant_ttc":1.2}'::jsonb, '{L20}'::jsonb, true) f$q$,
        '22023', 'Les montants de la facture ne font pas la somme de ses lignes : 100,00 € HT et 20,00 € de TVA d’après ses lignes, 1,00 € HT et 0,20 € de TVA à son en-tête. Elle ne se valide pas ainsi : une facture validée ne se corrige que par un avoir.', null),
      ('M20', 'mutation', 'le contrôle 20 sous son en-tête juste : elle se valide (le contrôle 14)', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb, '{L20}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|redevable|100/20/120', null),
      ('21', 'controle', 'une TVA de 21 € pour une ligne qui en porte 20 : refusée', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{"montant_ht":100,"montant_tva":21,"montant_ttc":121}'::jsonb, '{L20}'::jsonb, true) f$q$,
        '22023', 'Les montants de la facture ne font pas la somme de ses lignes : 100,00 € HT et 20,00 € de TVA d’après ses lignes, 100,00 € HT et 21,00 € de TVA à son en-tête.%', null),
      -- Le TTC seul faux ne s'enregistre pas : la contrainte `factures_emises_ttc_du_ht_et_de_la_tva` le refuse avant (23514).
      ('22', 'controle', 'le HT seul faux (101 € pour une ligne de 100 €, la TVA et le TTC qui le suivent) : refusé', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{"montant_ht":101,"montant_tva":20,"montant_ttc":121}'::jsonb, '{L20}'::jsonb, true) f$q$,
        '22023', 'Les montants de la facture ne font pas la somme de ses lignes : 100,00 € HT et 20,00 € de TVA d’après ses lignes, 101,00 € HT et 20,00 € de TVA à son en-tête.%', null),
      ('23', 'controle', 'un en-tête nul, absent de l''envoi, sur une ligne de 100 € à 0 % : refusé', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DF}', null, '{BASE}'::jsonb || '{MF}'::jsonb, '{L0}'::jsonb, true) f$q$,
        '22023', 'Les montants de la facture ne font pas la somme de ses lignes : 100,00 € HT et 0,00 € de TVA d’après ses lignes, 0,00 € HT et 0,00 € de TVA à son en-tête.%', null),
      ('24', 'controle', 'des lignes où l''arrondi se joue, sous l''en-tête que l''écran envoie (calculerTotaux, ligne par ligne) : validée', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{"montant_ht":112.4,"montant_tva":21.56,"montant_ttc":133.96}'::jsonb, '{LA}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|redevable|112.4/21.56/133.96', null),
      ('M24', 'mutation', 'les mêmes lignes sous la TVA de la somme arrondie d''un coup (21,55 €) : refusée', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{"montant_ht":112.4,"montant_tva":21.55,"montant_ttc":133.95}'::jsonb, '{LA}'::jsonb, true) f$q$,
        '22023', 'Les montants de la facture ne font pas la somme de ses lignes : 112,40 € HT et 21,56 € de TVA d’après ses lignes, 112,40 € HT et 21,55 € de TVA à son en-tête.%', null),
      ('f1', 'fait', 'FR : une facture de 100 € à 20 % du dossier R, validée', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb, '{L20}'::jsonb, true) f$q$, 'OK', null, 'FR'),
      ('25', 'controle', 'un avoir de FR à -0,01 € d''en-tête sur une ligne de -100 € : refusé (il créditerait 100 € sous un plafond qui lit l''en-tête)', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{"type":"avoir","facture_origine_id":"{FR}","date_emission":"{JOUR}","montant_ht":-0.01,"montant_tva":0,"montant_ttc":-0.01}'::jsonb, '{LAV}'::jsonb, true) f$q$,
        '22023', 'Les montants de l’avoir ne font pas la somme de ses lignes : -100,00 € HT et -20,00 € de TVA d’après ses lignes, -0,01 € HT et 0,00 € de TVA à son en-tête. Il ne se valide pas ainsi : une facture validée ne se corrige que par un avoir.', null),
      ('M25', 'mutation', 'le contrôle 25 sous son en-tête juste (-100, -20, -120) : l''avoir se valide', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{"type":"avoir","facture_origine_id":"{FR}","date_emission":"{JOUR}","montant_ht":-100,"montant_tva":-20,"montant_ttc":-120}'::jsonb, '{LAV}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|redevable|-100/-20/-120', null),
      ('26', 'controle', 'le client « Ventes » : un en-tête nul sur une ligne à 0 %, refusé de même', 'client',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, '{BASE}'::jsonb || '{VENTES}'::jsonb || '{MF}'::jsonb, '{L0}'::jsonb, true) f$q$,
        '22023', 'Les montants de la facture ne font pas la somme de ses lignes : 100,00 € HT %', null),
      ('27', 'controle', 'un brouillon à l''en-tête de 1 € sur une ligne de 100 € s''enregistre (seule la validation se juge)', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{"montant_ht":1,"montant_tva":0.2,"montant_ttc":1.2}'::jsonb, '{L20}'::jsonb, false) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'brouillon|∅|1/0.2/1.2', null),

      -- ══ 3. L'ordre ══════════
      ('30', 'controle', 'datée de demain, à l''en-tête faux : la date se dit d''abord (la garde des factures)', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{"date_emission":"{DEMAIN}","montant_ht":1,"montant_tva":0,"montant_ttc":1}'::jsonb, '{L20}'::jsonb, true) f$q$,
        '22023', 'La date d''émission, le %, est à venir : %', null),
      ('31', 'controle', 'à une entreprise sans adresse, à l''en-tête faux : l''adresse se dit d''abord (la garde des mentions)', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{"type_client":"assujetti","tiers_siret":"12345678200028","montant_ht":1,"montant_tva":0,"montant_ttc":1}'::jsonb, '{L20}'::jsonb, true) f$q$,
        '22023', 'L''adresse du client manque : %', null),
      ('32', 'controle', 'en franchise, une ligne à 20 % sous un en-tête faux : le taux se dit avant l''en-tête', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DF}', null, '{BASE}'::jsonb || '{MF}'::jsonb || '{"montant_ht":1,"montant_tva":0,"montant_ttc":1}'::jsonb, '{L20}'::jsonb, true) f$q$,
        '22023', 'Un dossier en franchise en base ne facture pas de TVA : %', null),
      ('33', 'controle', 'un dossier basculé, sans nature, à l''en-tête faux : l''en-tête se dit avant la source de la vente', 'client',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, ('{BASE}'::jsonb - 'nature_operation') || '{VENTES}'::jsonb || '{MF}'::jsonb, '{L0}'::jsonb, true) f$q$,
        '22023', 'Les montants de la facture ne font pas la somme de ses lignes : %', null),
      ('M33', 'mutation', 'le contrôle 33 sous son en-tête juste : la source de la vente refuse alors la nature absente', 'client',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, ('{BASE}'::jsonb - 'nature_operation') || '{VENTES}'::jsonb || '{MF}'::jsonb || '{H0}'::jsonb, '{L0}'::jsonb, true) f$q$,
        '23514', 'Dans un dossier dont les factures sont la source de leurs ventes, une facture dit si elle porte sur des biens ou sur des services : %', null),

      -- ══ 4. La restauration n'y passe pas ; un avoir n'est pas jugé sur ses taux ══════════
      ('40', 'controle', 'le super-administrateur restaure, dans le dossier H sans série, une facture validée à l''en-tête faux : acceptée (sans super-administrateur : refusée comme hier)', 'chef',
        $q$insert into factures_emises (dossier_id, tiers_nom, statut, numero, validated_at, date_emission, montant_ht, montant_tva, montant_ttc)
            values ('{DH}', 'ESSAI FACT2 RESTAUREE', 'validee', 'F2025-0001', now(), '2025-06-01', 1, 0, 1) returning id::text ;; select f.statut || '|' || (select count(*) from facture_numerotation n where n.dossier_id = '{DH}') from factures_emises f where f.id = '{RENDU}'$q$,
        case when chef_super then 'OK' else '42501' end,
        case when chef_super then 'validee|0' else 'Une facture ne naît pas validée%' end, null),
      ('f2', case when chef_super then 'fait' else 'saute' end, 'FH : restaurée dans le dossier H en franchise, une facture d''avant la migration, validée, sans mentions figées, une ligne à 20 %', 'chef',
        $q$insert into factures_emises (dossier_id, tiers_nom, statut, numero, validated_at, date_emission, montant_ht, montant_tva, montant_ttc)
            values ('{DH}', 'ESSAI FACT2 RESTAUREE', 'validee', 'F2025-0001', now(), '2025-06-01', 100, 20, 120) returning id::text ;; insert into facture_lignes (facture_id, ordre, designation, quantite, prix_unitaire_ht, taux_tva)
            values ('{RENDU}', 0, 'ESSAI FACT2 PRESTATION', 1, 100, 20) returning facture_id::text$q$, 'OK', null, 'FH'),
      ('41', case when chef_super then 'controle' else 'saute' end, 'l''avoir de FH, d''un dossier en franchise, sa ligne à 20 % : validé (un avoir défait la facture telle qu''elle a été faite)', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DH}', null, '{"type":"avoir","facture_origine_id":"{FH}","date_emission":"{JOUR}","montant_ht":-100,"montant_tva":-20,"montant_ttc":-120,"mentions_legales":"TVA non applicable, art. 293 B du CGI."}'::jsonb, '{LAV}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|franchise|-100/-20/-120', null),
      ('M41', case when chef_super then 'mutation' else 'saute' end, 'le contrôle 41 sous un en-tête faux (-1, 0, -1) : l''avoir se refuse, sur l''en-tête seul', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DH}', null, '{"type":"avoir","facture_origine_id":"{FH}","date_emission":"{JOUR}","montant_ht":-1,"montant_tva":0,"montant_ttc":-1,"mentions_legales":"TVA non applicable, art. 293 B du CGI."}'::jsonb, '{LAV}'::jsonb, true) f$q$,
        '22023', 'Les montants de l’avoir ne font pas la somme de ses lignes : %', null)
    ) as x(num, genre, controle, qui, ordre, code, attendu, cle)
    loop
      if s.genre = 'saute' then
        verdicts := verdicts || jsonb_build_object('controle', s.num || '. ' || s.controle, 'genre', 'attente',
          'observe', 'sans objet : le chef d''essai n''est pas super-administrateur, aucune facture ne se restaure', 'ok', false);
        continue;
      end if;
      ordre := s.ordre;
      attendu := s.attendu;
      for k in select jsonb_object_keys(ids) order by 1 desc loop
        ordre := replace(ordre, '{' || k || '}', ids ->> k);
        attendu := replace(attendu, '{' || k || '}', ids ->> k);
      end loop;
      code_recu := null; message := null; rendu := null;
      begin
        if s.qui in ('client', 'chef') then
          set local role authenticated;
          perform set_config('request.jwt.claims', json_build_object('sub',
            case s.qui when 'chef' then chef else client end, 'role', 'authenticated')::text, true);
        else
          perform set_config('request.jwt.claims', '', true);
        end if;
        -- « A ;; B » : B lit ce que A vient d'écrire, dans une seconde instruction qui le voit ({RENDU}, ce que A a rendu).
        if position(' ;; ' in ordre) > 0 then
          execute split_part(ordre, ' ;; ', 1) into rendu;
          execute replace(split_part(ordre, ' ;; ', 2), '{RENDU}', coalesce(rendu, '')) into rendu;
        else
          execute ordre into rendu;
        end if;
        code_recu := 'OK';
        if s.genre in ('controle', 'mutation') then
          raise exception 'ANNULATION_ESSAI';
        end if;
      exception when others then
        if sqlerrm <> 'ANNULATION_ESSAI' then code_recu := sqlstate; message := sqlerrm; end if;
      end;
      reset role;
      perform set_config('request.jwt.claims', '', true);
      if s.cle is not null and code_recu = 'OK' then
        ids := ids || jsonb_build_object(s.cle, rendu);
      end if;
      ok := code_recu = s.code and (attendu is null
        or (s.code = 'OK' and rendu is not distinct from attendu)
        or (s.code <> 'OK' and message like attendu));
      if s.genre in ('jeu', 'fait') and not ok then
        erreur := s.num || ' : ' || coalesce(code_recu || ' ' || message, code_recu);
        raise exception 'ANNULATION_ESSAI_GLOBALE';
      end if;
      if s.genre in ('controle', 'mutation') then
        verdicts := verdicts || jsonb_build_object('controle', s.num || '. ' || s.controle, 'genre', s.genre,
          'observe', case when ok then coalesce(rendu, code_recu) else coalesce(code_recu || ' ' || message, 'rendu « ' || coalesce(rendu, '—') || ' »') end, 'ok', ok);
      end if;
    end loop;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception
    when sqlstate 'P0001' then if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then erreur := sqlerrm; end if;
    when others then erreur := sqlstate || ' ' || sqlerrm;
  end;
  reset role;

  select string_agg(n::text, '/') into apres from (values
    ((select count(*) from dossiers)), ((select count(*) from memberships)), ((select count(*) from factures_emises)),
    ((select count(*) from facture_lignes)), ((select count(*) from facture_numerotation))
  ) as x(n);
  -- L'écart seul, non les comptes de toute la base, qui diraient le volume d'un dossier réel.
  verdicts := verdicts || jsonb_build_object('controle', '999. l''essai s''est joué jusqu''au bout, et rien n''est resté en base', 'genre', 'controle',
    'observe', coalesce(erreur || ' — ', '') || 'écarts ' || (select string_agg((a.n::bigint - b.n::bigint)::text, '/' order by a.r)
      from unnest(string_to_array(apres, '/')) with ordinality as a(n, r) join unnest(string_to_array(avant, '/')) with ordinality as b(n, r) using (r)),
    'ok', erreur is null and apres = avant);
  perform set_config('essai.montants_et_taux', verdicts::text, true);
end
$essai$;

select v.genre, v.controle, case when v.genre = 'attente' then '*** EN ATTENTE ***'
                                 when v.genre = 'mutation' then case when v.ok then 'mord' else '*** NE MORD PAS ***' end
                                 else case when v.ok then 'ok' else '*** EN FAUTE ***' end end as verdict, v.observe
from jsonb_to_recordset(current_setting('essai.montants_et_taux')::jsonb) as v(controle text, genre text, ok boolean, observe text)
order by v.genre desc, v.controle collate "C";
