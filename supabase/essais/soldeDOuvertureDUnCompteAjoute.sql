-- LE SOLDE D'OUVERTURE D'UN COMPTE BANCAIRE AJOUTÉ (BANQUE-NEUF-Q1 (A), conception 72), ÉPROUVÉ EN BASE — l'essai de la préparée
-- n° 69 `solde_d_ouverture_d_un_compte_ajoute` (supabase/schema/20261224200000_solde_d_ouverture_d_un_compte_ajoute.sql, en production depuis le 29/12/2026, 349), SUR
-- UNE RÉPLIQUE SEULEMENT : ses mutations remplacent, le temps d'une sous-transaction annulée, la garde et les deux fonctions de la
-- migration, et retirent une de ses contraintes ; il supprime un dossier jetable (la cascade). Sans la migration, sa seule ligne
-- dit « EN ATTENTE ». À rejouer après toute migration qui touche ses trois fonctions, sa garde, `comptes_bancaires`,
-- `controles_releves_bancaires`, `a_nouveaux`, `frontiere_validation`, `exercice_fige` ou `compte_du_role`.
--
-- Ce qui se prouve ici, dans un dossier JETABLE du cabinet du dossier `test` (un principal, et un second compte au 512200 propre
-- depuis le 01/01/2026, ouvert le 15/03/2026, dont le relevé contrôlé commence ce jour à 1 250,00 € ; l'exercice 2025 validé), où
-- le membre d'équipe des essais (ESSAIS-Q1), qui n'est pas super-administrateur, fait les gestes :
--   - LA FORME (1 à 5) : la colonne, sa clé étrangère sans action, ses contraintes et ses paires, la sécurité et les droits des
--     trois fonctions, les trois déclencheurs de la garde, le verrou du compte que le clic pose avant son retrait ;
--   - LE SOLDE ATTENDU (10 à 29) : 1 250,00 € au débit du 512200, face au 108000, datés du 15/03/2026 ; un découvert à l'inverse ;
--     le 512 du rôle avant le compte propre ; rien pour un solde nul ; un relevé qui ne boucle pas ne compte pas, deux relevés
--     d'un même solde en font un ; SES REFUS à leurs mots, dans leur ordre : le principal, l'engagement, la date d'ouverture non
--     dite, un jour dans un exercice validé, un jour au plus tard celui de la balance reprise, aucun relevé, deux soldes ;
--   - LE CLIC (30 à 39) : écrire, réécrire (remplace), retirer (une composition vide), un centime de moins, une ligne seule,
--     une forme incomplète, un compte d'un autre dossier, un compte sans accès, des lignes validées qui ne changent plus ;
--   - LA GARDE (40 à 49) : une ligne de la source ne s'écrit, ne se retire ni ne se modifie hors de sa fonction ; la restauration
--     du super-administrateur passe avant tout exercice validé, jamais après ; le compte cité est du dossier ; une paire refuse
--     deux sources ; le compte cité ne se retire pas ; le dossier supprimé (sans exercice validé) emporte ses lignes ;
--   - DE BOUT EN BOUT (50) : un compte ouvert en 2025, sans exercice validé : `valider_exercice` (le chef) valide 2025 avec son
--     solde d'ouverture, numéroté au journal OD (2026 n'est pas clos) ;
--   - SES MUTATIONS (60 à 65), qui doivent mordre : la garde neutralisée, la frontière ou le relevé qui boucle oubliés, la
--     comparaison en multiensemble sautée, une paire retirée, le 512 du rôle oublié ;
--   - et que RIEN ne reste en base.
-- Chaque étape s'annule dans sa sous-transaction (`ANNULATION_ESSAI`, P0001), son verdict posé avant le `raise`. Les verdicts
-- voyagent dans un réglage LOCAL (`essai.solde_d_ouverture`) ; aucune table créée ; chaque suppression est un geste éprouvé, sous
-- son `where`, annulé.
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  -- Le membre d'équipe des essais (ESSAIS-Q1), qui n'est pas super-administrateur : la garde le juge comme tout le cabinet.
  membre constant text := '3e3b0000-0000-4000-8000-000000000001';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  d constant text := 'b9e00000-0000-4000-8000-0000000000d1';
  d2 constant text := 'b9e00000-0000-4000-8000-0000000000d2';
  p constant text := 'b9e00000-0000-4000-8000-0000000000a1';
  s constant text := 'b9e00000-0000-4000-8000-0000000000a2';
  p2 constant text := 'b9e00000-0000-4000-8000-0000000000b1';
  s2 constant text := 'b9e00000-0000-4000-8000-0000000000b2';
  lib constant text := 'Solde d''ouverture du 512200 au 15/03/2026';
  dossier text;
  comptes text;
  releve text;
  autre text;
  valide text;
  jeu text;
  jeu_sans_validation text;
  bonne jsonb;
  ligne_directe text;
  numerotation text;
  attendu_sql text;
  lignes_sql text;
  etapes jsonb;
  mutations jsonb;
  e jsonb;
  obs text;
  accepte boolean;
  code_recu text;
  message text;
  ok boolean;
  observe text;
  avant text;
  apres text;
  verdicts jsonb := '[]'::jsonb;
begin
  if to_regprocedure('public.ecrire_solde_d_ouverture(uuid, uuid, jsonb)') is null then
    perform set_config('essai.solde_d_ouverture', jsonb_build_array(jsonb_build_object('controle',
      '0. EN ATTENTE de la migration solde_d_ouverture_d_un_compte_ajoute', 'ok', true,
      'observe', 'absente : l''essai se joue dès qu''elle est en base'))::text, true);
    return;
  end if;
  if exists (select 1 from super_admins where user_id = membre::uuid) or not exists (select 1 from super_admins where user_id = chef::uuid)
     or not exists (select 1 from cabinet_admins where user_id = membre::uuid and cabinet_id = cabinet) then
    raise exception 'ESSAI_IMPOSSIBLE : le membre d''essai est super-administrateur ou hors du cabinet de test, ou le chef ne l''est plus';
  end if;
  select concat_ws('/', (select count(*) from dossiers), (select count(*) from comptes_bancaires),
      (select count(*) from controles_releves_bancaires), (select count(*) from ecritures_brouillon),
      (select count(*) from exercices_valides), (select count(*) from a_nouveaux), (select count(*) from dossier_assignations))
    into avant;

  -- ══ 1 à 4. La forme ══
  verdicts := verdicts || jsonb_build_object('controle', '1. la colonne, sa clé étrangère sans action, sa contrainte « sans autre source » et ses trois paires en clair',
    'observe', (select string_agg(conname || ':' || contype::text, ',' order by conname collate "C") from pg_constraint
                 where conrelid = 'public.ecritures_brouillon'::regclass and (conname like '%solde_d_ouverture%' or conname = 'ecritures_brouillon_compte_bancaire_ajoute')),
    'ok', (select pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.ecritures_brouillon'::regclass
            and conname = 'ecritures_brouillon_solde_d_ouverture_sans_autre_source')
          = 'CHECK (((compte_bancaire_ajoute_id IS NULL) OR (num_nonnulls(piece_id, ligne_bancaire_id, immobilisation_id, vehicule_id, declaration_tva_id, cotisation_id, encaissement_id, facture_id, operation_caisse_id) = 0)))'
      and exists (select 1 from pg_constraint where conrelid = 'public.ecritures_brouillon'::regclass
                   and conname = 'ecritures_brouillon_compte_bancaire_ajoute' and contype = 'f' and confdeltype = 'a'
                   and confrelid = 'public.comptes_bancaires'::regclass)
      and (select count(*) from pg_constraint where conrelid = 'public.ecritures_brouillon'::regclass and contype = 'c'
            and conname in ('ecritures_brouillon_libre_hors_du_solde_d_ouverture', 'ecritures_brouillon_ouverture_hors_du_solde_d_ouverture',
                            'ecritures_brouillon_sortie_hors_du_solde_d_ouverture')) = 3);
  verdicts := verdicts || jsonb_build_object('controle', '2. les paires envers INV2, LIA2 et AFF2, si leur colonne est en base',
    'observe', (select string_agg(conname, ',' order by conname collate "C") from pg_constraint where conrelid = 'public.ecritures_brouillon'::regclass
                 and conname in ('ecritures_brouillon_inventaire_hors_du_solde_d_ouverture', 'ecritures_brouillon_stock_hors_du_solde_d_ouverture',
                                 'ecritures_brouillon_affectation_hors_du_solde_d_ouverture')),
    'ok', (select count(*) from pg_constraint where conrelid = 'public.ecritures_brouillon'::regclass
            and conname in ('ecritures_brouillon_inventaire_hors_du_solde_d_ouverture', 'ecritures_brouillon_stock_hors_du_solde_d_ouverture',
                            'ecritures_brouillon_affectation_hors_du_solde_d_ouverture'))
          = (select count(*) from pg_attribute a where a.attrelid = 'public.ecritures_brouillon'::regclass and not a.attisdropped
              and a.attname in ('operation_inventaire_id', 'stock_de_cloture_id', 'affectation_id')));
  verdicts := verdicts || jsonb_build_object('controle', '3. le clic et la garde en definer, la recomposition aux droits de l''appelant, search_path posé ; seul le clic s''exécute, par un compte connecté',
    'observe', (select string_agg(proname || ':' || case when prosecdef then 'definer' else 'invoker' end, ',' order by proname)
                  from pg_proc where pronamespace = 'public'::regnamespace and proname in ('ecrire_solde_d_ouverture',
                    'garder_ecriture_solde_d_ouverture', 'solde_d_ouverture_attendu'))
               || ' ' || concat_ws(',', has_function_privilege('authenticated', 'public.ecrire_solde_d_ouverture(uuid, uuid, jsonb)', 'execute'),
                    has_function_privilege('anon', 'public.ecrire_solde_d_ouverture(uuid, uuid, jsonb)', 'execute'),
                    has_function_privilege('authenticated', 'public.solde_d_ouverture_attendu(uuid, uuid)', 'execute'),
                    has_function_privilege('authenticated', 'public.garder_ecriture_solde_d_ouverture()', 'execute')),
    'ok', (select bool_and(prosecdef = (proname <> 'solde_d_ouverture_attendu') and proconfig @> array['search_path=public'])
             from pg_proc where pronamespace = 'public'::regnamespace and proname in ('ecrire_solde_d_ouverture',
               'garder_ecriture_solde_d_ouverture', 'solde_d_ouverture_attendu'))
      and (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('ecrire_solde_d_ouverture',
            'garder_ecriture_solde_d_ouverture', 'solde_d_ouverture_attendu')) = 3
      and has_function_privilege('authenticated', 'public.ecrire_solde_d_ouverture(uuid, uuid, jsonb)', 'execute')
      and not has_function_privilege('anon', 'public.ecrire_solde_d_ouverture(uuid, uuid, jsonb)', 'execute')
      and not has_function_privilege('authenticated', 'public.solde_d_ouverture_attendu(uuid, uuid)', 'execute')
      and not has_function_privilege('anon', 'public.solde_d_ouverture_attendu(uuid, uuid)', 'execute')
      and not has_function_privilege('authenticated', 'public.garder_ecriture_solde_d_ouverture()', 'execute'));
  verdicts := verdicts || jsonb_build_object('controle', '4. trois déclencheurs de la garde, chacun sous son « when », après la porte d''accès',
    'observe', (select string_agg(tgname || ':' || tgtype, ',' order by tgname collate "C") from pg_trigger
                 where tgrelid = 'public.ecritures_brouillon'::regclass and not tgisinternal and tgfoid = 'public.garder_ecriture_solde_d_ouverture()'::regprocedure),
    'ok', (select string_agg(tgname || ':' || tgtype || ':' || (tgqual is not null) || ':' || tgenabled::text, ',' order by tgname collate "C") from pg_trigger
            where tgrelid = 'public.ecritures_brouillon'::regclass and not tgisinternal and tgfoid = 'public.garder_ecriture_solde_d_ouverture()'::regprocedure)
          = 'ecritures_brouillon_solde_d_ouverture:7:true:O,ecritures_brouillon_solde_d_ouverture_modification:19:true:O,ecritures_brouillon_solde_d_ouverture_retrait:11:true:O'
      and '_acces_avant_les_gardes' collate "C" < 'ecritures_brouillon_solde_d_ouverture' collate "C");
  -- Deux clics de deux sessions sur un même compte : sans le verrou du compte, le retrait de la seconde ne voit pas les lignes que la
  -- première vient d'insérer, et le solde s'écrit deux fois (relecture adverse du 24/12/2026, deux sessions psql sur une réplique ;
  -- un essai d'une seule session ne joue pas la course : il exige le verrou, posé avant le retrait).
  verdicts := verdicts || jsonb_build_object('controle', '5. le clic verrouille le compte (for update) avant son retrait : deux clics concurrents se suivent',
    'observe', (select position('for update' in prosrc) > 0 from pg_proc where oid = 'public.ecrire_solde_d_ouverture(uuid, uuid, jsonb)'::regprocedure)::text,
    'ok', (select prosrc ~ 'from public\.comptes_bancaires c where c\.id = p_compte_bancaire_id and c\.dossier_id = p_dossier_id for update;'
             and position('for update' in prosrc) < position('delete from public.ecritures_brouillon' in prosrc)
             and position('pg_advisory_xact_lock_shared' in prosrc) < position('for update' in prosrc)
           from pg_proc where oid = 'public.ecrire_solde_d_ouverture(uuid, uuid, jsonb)'::regprocedure));

  -- ══ 10 à 65. Le jeu, et ses variantes ══
  dossier := format($q$insert into dossiers (id, nom, cabinet_id, mode_comptable) values (%1$L, 'ESSAI BANQUENEUF', %2$L, '{MODE}');
    insert into dossier_assignations (dossier_id, user_id) values (%1$L, %3$L);$q$, d, cabinet, membre);
  comptes := format($q$insert into comptes_bancaires (id, dossier_id, libelle, principal) values (%2$L, %1$L, 'Compte principal', true);
    insert into comptes_bancaires (id, dossier_id, libelle, compte, compte_propre_depuis, ouvert_le)
      values (%3$L, %1$L, 'ESSAI BANQUENEUF SECOND', '512200', '{PROPRE}', {OUVERT});$q$, d, p, s);
  releve := format($q$insert into controles_releves_bancaires (dossier_id, compte_bancaire_id, source_fichier, solde_initial, solde_final,
      somme_mouvements, ecart, coherent, periode_debut, periode_fin)
      values (%L, %L, 'essai_banqueneuf_mars.csv', {SOLDE}, {SOLDE}, 0, 0, true, '{DEBUT}', '2026-03-31');$q$, d, s);
  autre := format($q$insert into dossiers (id, nom, cabinet_id) values (%1$L, 'ESSAI BANQUENEUF AUTRE', %2$L);
    insert into comptes_bancaires (id, dossier_id, libelle, principal) values (%3$L, %1$L, 'Compte principal', true);
    insert into comptes_bancaires (id, dossier_id, libelle, compte, compte_propre_depuis, ouvert_le)
      values (%4$L, %1$L, 'ESSAI BANQUENEUF AUTRE SECOND', '512300', '2026-01-01', '2026-03-15');$q$, d2, cabinet, p2, s2);
  valide := format($q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes,
      nb_ecritures, total_debit, total_credit, empreinte, declaration)
      values (%L, {ANNEE}, now(), %L, 'tresorerie', 0, 0, 0, 0, repeat('b', 64), '{}'::jsonb);$q$, d, chef);
  jeu_sans_validation := dossier || comptes || releve;
  jeu := jeu_sans_validation || replace(valide, '{ANNEE}', '2025');
  bonne := jsonb_build_array(
    jsonb_build_object('compte', '512200', 'sens', 'debit', 'montant', 1250, 'libelle', lib),
    jsonb_build_object('compte', '108000', 'sens', 'credit', 'montant', 1250, 'libelle', lib));
  ligne_directe := format($q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, statut, compte_bancaire_ajoute_id)
      values (%L, '2026-03-15', '512200', %L, 1250, 'debit', 'proposee', {CITE});$q$, d, lib);
  attendu_sql := format($q$select coalesce(string_agg(compte || ':' || sens || ':' || centimes || ':' || libelle, ' | ' order by compte desc), 'rien')
                         from public.solde_d_ouverture_attendu(%L, %L)$q$, d, s);
  lignes_sql := format($q$select coalesce(string_agg(to_char(date, 'YYYY-MM-DD') || ':' || compte || ':' || sens || ':' || round(montant, 2) || ':' || statut
                                           || ':' || (compte_bancaire_ajoute_id = %L), ',' order by compte desc), 'aucune')
                         from ecritures_brouillon where dossier_id = %L$q$, s, d);
  numerotation := format($q$(select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'journal', 'OD', 'numero', 1,
        'piece_ref', 'Relevé au 15/03/2026', 'piece_date', '2026-03-15',
        'compte_lib', case e.compte when '108000' then 'Compte de l''exploitant' else 'Banque ESSAI BANQUENEUF' end)), '[]'::jsonb)
        from ecritures_brouillon e where e.dossier_id = %L)$q$, d);

  etapes := jsonb_build_array(
    -- Le solde attendu
    jsonb_build_object('n', '10. le solde attendu : 1 250,00 € au débit du 512200, face au 108000 de l''exploitant, sous un libellé qui nomme le 512 et le jour',
      'jeu', jeu, 'role', 'postgres', 'sql', 'select 1', 'attendu', 'fait', 'verif', attendu_sql,
      'egal', '512200:debit:125000:' || lib || ' | 108000:credit:125000:' || lib),
    jsonb_build_object('n', '11. un découvert : le 512200 au crédit, l''exploitant au débit',
      'jeu', replace(jeu, '{SOLDE}', '-300'), 'role', 'postgres', 'sql', 'select 1', 'attendu', 'fait', 'verif', attendu_sql,
      'egal', '512200:credit:30000:' || lib || ' | 108000:debit:30000:' || lib),
    jsonb_build_object('n', '12. avant le compte propre (le 01/01/2027), la banque du compte s''écrit au 512 du rôle',
      'jeu', replace(jeu, '{PROPRE}', '2027-01-01'), 'role', 'postgres', 'sql', 'select 1', 'attendu', 'fait', 'verif', attendu_sql,
      'egal', '512000:debit:125000:' || lib || ' | 108000:credit:125000:' || lib),
    jsonb_build_object('n', '13. un solde nul : rien à écrire',
      'jeu', replace(jeu, '{SOLDE}', '0'), 'role', 'postgres', 'sql', 'select 1', 'attendu', 'fait', 'verif', attendu_sql, 'egal', 'rien'),
    jsonb_build_object('n', '14. deux relevés du même jour, au même solde : un seul solde',
      'jeu', jeu || replace(releve, 'essai_banqueneuf_mars.csv', 'essai_banqueneuf_mars_bis.csv'), 'role', 'postgres', 'sql', 'select 1',
      'attendu', 'fait', 'verif', attendu_sql, 'egal', '512200:debit:125000:' || lib || ' | 108000:credit:125000:' || lib),
    jsonb_build_object('n', '15. sous une balance reprise au 01/01/2026, un compte ouvert le 15/03/2026 : son solde s''écrit',
      'jeu', jeu_sans_validation || format($q$insert into a_nouveaux (dossier_id, date, compte, libelle, sens, montant, source_nom, source_empreinte) values
          (%1$L, '2026-01-01', '512000', 'Banque', 'debit', 100, 'Balance reprise', repeat('c', 64)),
          (%1$L, '2026-01-01', '101000', 'Capital individuel', 'credit', 100, 'Balance reprise', repeat('c', 64));$q$, d),
      'role', 'postgres', 'sql', 'select 1', 'attendu', 'fait', 'verif', attendu_sql,
      'egal', '512200:debit:125000:' || lib || ' | 108000:credit:125000:' || lib),
    jsonb_build_object('n', '20. le principal : refusé',
      'jeu', jeu, 'role', 'postgres', 'sql', format('select * from solde_d_ouverture_attendu(%L, %L)', d, p),
      'attendu', '23514|Le compte principal suit le compte de banque du plan : son solde d''ouverture est l''ouverture du dossier (la balance reprise, ou les soldes reportés).'),
    jsonb_build_object('n', '21. un dossier en engagement : refusé',
      'jeu', replace(jeu, '{MODE}', 'engagement'), 'role', 'postgres', 'sql', format('select * from solde_d_ouverture_attendu(%L, %L)', d, s),
      'attendu', '23514|Le solde d''ouverture d''un compte ajouté ne s''écrit, pour l''instant, que dans un dossier tenu en trésorerie.'),
    jsonb_build_object('n', '22. une date d''ouverture non dite : refusé, le compte nommé',
      'jeu', replace(jeu, '{OUVERT}', 'null'), 'role', 'postgres', 'sql', format('select * from solde_d_ouverture_attendu(%L, %L)', d, s),
      'attendu', '23514|Le compte bancaire « ESSAI BANQUENEUF SECOND » ne dit pas sa date d''ouverture : la dire dans sa fiche, le jour où il entre au dossier, avant d''écrire son solde d''ouverture.'),
    jsonb_build_object('n', '23. ouvert le 01/06/2025, dans l''exercice validé : refusé, aux mots de exercice_fige',
      'jeu', replace(jeu, '{OUVERT}', '''2025-06-01'''), 'role', 'postgres', 'sql', format('select * from solde_d_ouverture_attendu(%L, %L)', d, s),
      'attendu', '23514|L''exercice 2025 est validé : le compte bancaire « ESSAI BANQUENEUF SECOND », ouvert le 01/06/2025, y est tenu, et son solde d''ouverture ne s''y écrit plus ; s''il n''entre au dossier qu''après, dire ce jour dans sa fiche.'),
    jsonb_build_object('n', '24. ouvert le jour de la balance reprise : refusé, son solde est celui de la reprise',
      'jeu', replace(replace(jeu_sans_validation, '{OUVERT}', '''2026-01-01'''), '{DEBUT}', '2026-01-01') || format($q$insert into a_nouveaux (dossier_id, date, compte, libelle, sens, montant, source_nom, source_empreinte) values
          (%1$L, '2026-01-01', '512000', 'Banque', 'debit', 100, 'Balance reprise', repeat('c', 64)),
          (%1$L, '2026-01-01', '101000', 'Capital individuel', 'credit', 100, 'Balance reprise', repeat('c', 64));$q$, d),
      'role', 'postgres', 'sql', format('select * from solde_d_ouverture_attendu(%L, %L)', d, s),
      'attendu', '23514|Le compte bancaire « ESSAI BANQUENEUF SECOND » est ouvert le 01/01/2026, au plus tard le jour de la balance reprise (01/01/2026) : son solde est celui de la reprise.'),
    jsonb_build_object('n', '25. aucun relevé qui commence ce jour (il commence le 16/03/2026) : refusé',
      'jeu', replace(jeu, '{DEBUT}', '2026-03-16'), 'role', 'postgres', 'sql', format('select * from solde_d_ouverture_attendu(%L, %L)', d, s),
      'attendu', '23514|Aucun relevé contrôlé du compte bancaire « ESSAI BANQUENEUF SECOND » qui boucle ne commence le 15/03/2026, sa date d''ouverture : importer ce relevé, ou dire dans sa fiche le jour où commence son premier relevé, avant d''écrire son solde d''ouverture.'),
    jsonb_build_object('n', '26. le seul relevé de ce jour ne boucle pas : refusé comme aucun',
      'jeu', replace(jeu, '{SOLDE}, {SOLDE}, 0, 0, true,', '{SOLDE}, 1240, 0, 10, false,'),
      'role', 'postgres', 'sql', format('select * from solde_d_ouverture_attendu(%L, %L)', d, s),
      'attendu', '23514|Aucun relevé contrôlé du compte bancaire « ESSAI BANQUENEUF SECOND » qui boucle ne commence le 15/03/2026, sa date d''ouverture : importer ce relevé, ou dire dans sa fiche le jour où commence son premier relevé, avant d''écrire son solde d''ouverture.'),
    jsonb_build_object('n', '27. deux relevés de ce jour qui se contredisent : refusé',
      'jeu', jeu || replace(replace(releve, 'essai_banqueneuf_mars.csv', 'essai_banqueneuf_mars_bis.csv'), '{SOLDE}', '1300'),
      'role', 'postgres', 'sql', format('select * from solde_d_ouverture_attendu(%L, %L)', d, s),
      'attendu', '23514|Les relevés du compte bancaire « ESSAI BANQUENEUF SECOND » qui commencent le 15/03/2026 disent des soldes d''ouverture différents : l''un d''eux ne dit pas le bon, et son solde d''ouverture ne s''écrit pas.'),
    jsonb_build_object('n', '28. un compte d''un autre dossier : refusé',
      'jeu', jeu || autre, 'role', 'postgres', 'sql', format('select * from solde_d_ouverture_attendu(%L, %L)', d, s2),
      'attendu', '23503|Ce compte bancaire n''est pas un compte de ce dossier.'),
    -- Le clic
    jsonb_build_object('n', '30. le membre écrit le solde composé : deux lignes au 15/03/2026, citant le compte ajouté',
      'jeu', jeu, 'sql', format('select ecrire_solde_d_ouverture(%L, %L, %L)', d, s, bonne), 'attendu', 'fait', 'verif', lignes_sql,
      'egal', '2026-03-15:512200:debit:1250.00:proposee:true,2026-03-15:108000:credit:1250.00:proposee:true'),
    jsonb_build_object('n', '31. le réécrire le remplace : toujours deux lignes',
      'jeu', jeu, 'sql', format('select ecrire_solde_d_ouverture(%1$L, %2$L, %3$L); select ecrire_solde_d_ouverture(%1$L, %2$L, %3$L)', d, s, bonne),
      'attendu', 'fait', 'verif', format('select count(*)::text from ecritures_brouillon where dossier_id = %L', d), 'egal', '2'),
    jsonb_build_object('n', '32. une composition vide le retire',
      'jeu', jeu || format('select ecrire_solde_d_ouverture(%L, %L, %L);', d, s, bonne),
      'sql', format('select ecrire_solde_d_ouverture(%L, %L, ''[]''::jsonb)', d, s), 'attendu', 'fait', 'verif', lignes_sql, 'egal', 'aucune'),
    jsonb_build_object('n', '33. une composition vide retire encore ce que la recomposition refuse désormais (la date d''ouverture effacée)',
      'jeu', jeu || format('select ecrire_solde_d_ouverture(%1$L, %2$L, %3$L); update comptes_bancaires set ouvert_le = null where id = %2$L;', d, s, bonne),
      'sql', format('select ecrire_solde_d_ouverture(%L, %L, ''[]''::jsonb)', d, s), 'attendu', 'fait', 'verif', lignes_sql, 'egal', 'aucune'),
    jsonb_build_object('n', '34. un centime de moins : refusé',
      'jeu', jeu, 'sql', format('select ecrire_solde_d_ouverture(%L, %L, %L)', d, s,
        jsonb_set(jsonb_set(bonne, '{0,montant}', '1249.99'), '{1,montant}', '1249.99')),
      'attendu', '22023|Le solde d''ouverture proposé n''est pas celui que le relevé du 15/03/2026 commande : le recomposer.'),
    jsonb_build_object('n', '35. une ligne seule : refusé',
      'jeu', jeu, 'sql', format('select ecrire_solde_d_ouverture(%L, %L, %L)', d, s, jsonb_build_array(bonne -> 0)),
      'attendu', '22023|Le solde d''ouverture proposé n''est pas celui que le relevé du 15/03/2026 commande : le recomposer.'),
    jsonb_build_object('n', '36. une ligne sans son libellé : incomplète',
      'jeu', jeu, 'sql', format('select ecrire_solde_d_ouverture(%L, %L, %L)', d, s, jsonb_build_array((bonne -> 0) - 'libelle', bonne -> 1)),
      'attendu', '22023|Le solde d''ouverture proposé est incomplet.'),
    jsonb_build_object('n', '37. un compte d''un autre dossier : refusé avant tout',
      'jeu', jeu || autre, 'sql', format('select ecrire_solde_d_ouverture(%L, %L, ''[]''::jsonb)', d, s2),
      'attendu', '23503|Ce compte bancaire n''est pas un compte de ce dossier.'),
    jsonb_build_object('n', '38. un compte connecté sans le dossier (le client d''essai) : refusé',
      'jeu', jeu, 'qui', client, 'sql', format('select ecrire_solde_d_ouverture(%L, %L, %L)', d, s, bonne),
      'attendu', '42501|Accès refusé à ce dossier.'),
    jsonb_build_object('n', '39. écrit, puis 2026 validé : il ne change plus, ni ne se retire',
      'jeu', jeu || format('select ecrire_solde_d_ouverture(%L, %L, %L);', d, s, bonne) || replace(valide, '{ANNEE}', '2026'),
      'sql', format('select ecrire_solde_d_ouverture(%L, %L, ''[]''::jsonb)', d, s),
      'attendu', '23514|L''exercice 2026 est validé : le solde d''ouverture du compte bancaire « ESSAI BANQUENEUF SECOND » ne change plus.'),
    -- La garde
    jsonb_build_object('n', '40. le membre insère une ligne qui cite le compte ajouté : refusé',
      'jeu', jeu, 'sql', replace(ligne_directe, '{CITE}', quote_literal(s)),
      'attendu', '42501|Le solde d''ouverture d''un compte bancaire ne s''écrit que par sa fonction.'),
    jsonb_build_object('n', '41. le membre retire une ligne écrite : refusé',
      'jeu', jeu || format('select ecrire_solde_d_ouverture(%L, %L, %L);', d, s, bonne),
      'sql', format('delete from ecritures_brouillon where dossier_id = %L and compte_bancaire_ajoute_id = %L', d, s),
      'attendu', '42501|Le solde d''ouverture d''un compte bancaire ne se retire que par sa fonction.'),
    jsonb_build_object('n', '42. le membre en change le montant : refusé',
      'jeu', jeu || format('select ecrire_solde_d_ouverture(%L, %L, %L);', d, s, bonne),
      'sql', format('update ecritures_brouillon set montant = montant + 1 where dossier_id = %L and compte_bancaire_ajoute_id = %L', d, s),
      'attendu', '42501|Le solde d''ouverture d''un compte bancaire ne se modifie pas : il se recompose.'),
    jsonb_build_object('n', '43. le membre fait citer le compte ajouté à une autre ligne : refusé',
      'jeu', jeu,
      'sql', format($q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, statut)
          values (%1$L, '2026-03-15', '471000', 'ESSAI', 1, 'debit', 'proposee');
        update ecritures_brouillon set compte_bancaire_ajoute_id = %2$L where dossier_id = %1$L and compte = '471000'$q$, d, s),
      'attendu', '42501|Le solde d''ouverture d''un compte bancaire ne se modifie pas : il se recompose.'),
    jsonb_build_object('n', '44. la restauration (le super-administrateur), avant tout exercice validé du dossier : acceptée',
      'jeu', jeu_sans_validation, 'qui', chef, 'sql', replace(ligne_directe, '{CITE}', quote_literal(s)), 'attendu', 'fait',
      'verif', lignes_sql, 'egal', '2026-03-15:512200:debit:1250.00:proposee:true'),
    jsonb_build_object('n', '45. le super-administrateur, après un exercice validé : refusé',
      'jeu', jeu, 'qui', chef, 'sql', replace(ligne_directe, '{CITE}', quote_literal(s)),
      'attendu', '42501|Le solde d''ouverture d''un compte bancaire ne s''écrit que par sa fonction.'),
    jsonb_build_object('n', '46. la restauration qui cite le compte d''un autre dossier : refusée',
      'jeu', jeu_sans_validation || autre, 'qui', chef, 'sql', replace(ligne_directe, '{CITE}', quote_literal(s2)),
      'attendu', '23503|Le compte bancaire d''un solde d''ouverture est un compte de son dossier.'),
    jsonb_build_object('n', '47. une ligne qui cite le compte ajouté et l''ouverture éclatée : la paire la refuse',
      'jeu', jeu_sans_validation, 'qui', chef,
      'sql', format($q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, statut, compte_bancaire_ajoute_id,
          ouverture_compte_bancaire_id) values (%1$L, '2026-01-01', '512200', 'ESSAI', 1, 'debit', 'proposee', %2$L, %2$L)$q$, d, s),
      'attendu', '23514|new row for relation "ecritures_brouillon" violates check constraint "ecritures_brouillon_ouverture_hors_du_solde_d_ouverture"'),
    jsonb_build_object('n', '48. le compte qu''un solde d''ouverture cite ne se retire pas',
      'jeu', dossier || comptes || format($q$select set_config('request.jwt.claims', json_build_object('sub', %L, 'role', 'authenticated')::text, true);$q$, chef)
        || replace(ligne_directe, '{CITE}', quote_literal(s)),
      'sql', format('delete from comptes_bancaires where id = %L', s),
      'attendu', '23503|update or delete on table "comptes_bancaires" violates foreign key constraint "ecritures_brouillon_compte_bancaire_ajoute" on table "ecritures_brouillon"'),
    jsonb_build_object('n', '49. le dossier supprimé emporte ses lignes',
      'jeu', jeu_sans_validation || format('select ecrire_solde_d_ouverture(%L, %L, %L);', d, s, bonne), 'role', 'postgres',
      'sql', format('delete from dossiers where id = %L', d), 'attendu', 'fait',
      'verif', format('select count(*)::text from ecritures_brouillon where dossier_id = %L', d), 'egal', '0'),
    -- De bout en bout
    jsonb_build_object('n', '50. de bout en bout : un compte ouvert le 15/03/2025, son solde écrit, valider_exercice (le chef) valide 2025 et le numérote au journal OD',
      'jeu', replace(replace(replace(jeu_sans_validation, '{OUVERT}', '''2025-03-15'''), '{DEBUT}', '2025-03-15'), '{PROPRE}', '2025-01-01')
        || format('select ecrire_solde_d_ouverture(%L, %L, %L);', d, s,
             jsonb_set(jsonb_set(bonne, '{0,libelle}', to_jsonb(replace(lib, '2026', '2025'))), '{1,libelle}', to_jsonb(replace(lib, '2026', '2025')))),
      'qui', chef,
      'sql', format('select valider_exercice(%L, 2025, %s, ''[]''::jsonb, ''{}''::jsonb)', d, replace(numerotation, '2026', '2025')), 'attendu', 'fait',
      'verif', format($q$select (select count(*) from exercices_valides where dossier_id = %1$L and annee = 2025) || ':'
                         || (select string_agg(to_char(date, 'YYYY-MM-DD') || '/' || compte || '/' || statut || '/' || journal_code || numero_ecriture, ',' order by compte desc)
                               from ecritures_brouillon where dossier_id = %1$L)$q$, d),
      'egal', '1:2025-03-15/512200/validee/OD1,2025-03-15/108000/validee/OD1')
  );

  -- Les mutations : chacune falsifie la migration, le temps de l'étape, et l'étape rejouée doit virer au rouge.
  mutations := jsonb_build_array(
    jsonb_build_object('n', '60. MUTATION la garde neutralisée : l''étape 40 doit virer au rouge',
      'falsification', $f$create or replace function public.garder_ecriture_solde_d_ouverture() returns trigger language plpgsql security definer set search_path = public as $g$ begin if tg_op = 'DELETE' then return old; end if; return new; end $g$ $f$,
      'etape', '40.'),
    jsonb_build_object('n', '61. MUTATION la frontière oubliée : l''étape 23 doit virer au rouge',
      'falsification', replace(pg_get_functiondef('public.solde_d_ouverture_attendu(uuid, uuid)'::regprocedure),
        'if v_frontiere is not null and v_compte.ouvert_le <= v_frontiere then', 'if false then'),
      'etape', '23.'),
    jsonb_build_object('n', '62. MUTATION le relevé qui boucle oublié : l''étape 26 doit virer au rouge',
      'falsification', replace(pg_get_functiondef('public.solde_d_ouverture_attendu(uuid, uuid)'::regprocedure),
        'and r.periode_debut = v_compte.ouvert_le and r.coherent;', 'and r.periode_debut = v_compte.ouvert_le;'),
      'etape', '26.'),
    jsonb_build_object('n', '63. MUTATION la comparaison en multiensemble sautée : l''étape 34 doit virer au rouge',
      'falsification', replace(pg_get_functiondef('public.ecrire_solde_d_ouverture(uuid, uuid, jsonb)'::regprocedure),
        'if not coalesce(v_conforme, false) then', 'if false then'),
      'etape', '34.'),
    jsonb_build_object('n', '64. MUTATION la paire envers l''ouverture éclatée retirée : l''étape 47 doit virer au rouge',
      'falsification', 'alter table public.ecritures_brouillon drop constraint ecritures_brouillon_ouverture_hors_du_solde_d_ouverture',
      'etape', '47.'),
    jsonb_build_object('n', '65. MUTATION le 512 du rôle oublié : l''étape 12 doit virer au rouge',
      'falsification', replace(pg_get_functiondef('public.solde_d_ouverture_attendu(uuid, uuid)'::regprocedure),
        'when v_compte.ouvert_le < v_compte.compte_propre_depuis then', 'when false then'),
      'etape', '12.')
  );
  -- Une falsification qui ne change rien ne mute rien : chacune doit différer du texte qu'elle falsifie.
  for e in select * from jsonb_array_elements(mutations) loop
    if e->>'falsification' = pg_get_functiondef('public.solde_d_ouverture_attendu(uuid, uuid)'::regprocedure)
       or e->>'falsification' = pg_get_functiondef('public.ecrire_solde_d_ouverture(uuid, uuid, jsonb)'::regprocedure) then
      raise exception 'ESSAI_IMPOSSIBLE : la mutation « % » ne trouve plus son ancre', e->>'n';
    end if;
  end loop;
  select coalesce(jsonb_agg(m.valeur || (select x.valeur - 'n' from jsonb_array_elements(etapes) x(valeur)
                                          where x.valeur->>'n' like (m.valeur->>'etape') || ' %')), '[]'::jsonb)
    into mutations from jsonb_array_elements(mutations) m(valeur);

  for e in select * from jsonb_array_elements(etapes || mutations) loop
    accepte := false; code_recu := null; message := null; obs := null;
    begin
      if e ? 'falsification' then
        execute e->>'falsification';
      end if;
      perform set_config('request.jwt.claims', json_build_object('sub', membre, 'role', 'authenticated')::text, true);
      execute replace(replace(replace(replace(replace(e->>'jeu', '{MODE}', 'tresorerie'), '{PROPRE}', '2026-01-01'),
        '{OUVERT}', '''2026-03-15'''), '{SOLDE}', '1250'), '{DEBUT}', '2026-03-15');
      perform set_config('request.jwt.claims', json_build_object('sub', coalesce(e->>'qui', membre), 'role', 'authenticated')::text, true);
      if coalesce(e->>'role', 'authenticated') = 'authenticated' then
        set local role authenticated;
      end if;
      execute e->>'sql';
      accepte := true;
      reset role;
      if e ? 'verif' then execute e->>'verif' into obs; end if;
      raise exception 'ANNULATION_ESSAI';
    exception when others then code_recu := sqlstate; message := sqlerrm;
    end;
    reset role;
    if e->>'attendu' = 'fait' then
      ok := accepte and code_recu = 'P0001' and obs is not distinct from e->>'egal';
      observe := coalesce(obs, '?') || case when code_recu = 'P0001' then '' else ' — ' || coalesce(code_recu, '?') || ' ' || coalesce(message, '') end;
    else
      ok := not accepte and code_recu || '|' || message = e->>'attendu';
      observe := coalesce(code_recu, 'ACCEPTÉ') || ' ' || coalesce(message, '');
    end if;
    if e ? 'falsification' then
      -- Une mutation mord quand l'étape qu'elle rejoue ne passe plus.
      observe := case when ok then 'NE MORD PAS — ' else 'mord — ' end || observe;
      ok := not ok;
    end if;
    verdicts := verdicts || jsonb_build_object('controle', e->>'n', 'observe', observe, 'ok', coalesce(ok, false));
  end loop;
  perform set_config('request.jwt.claims', '', true);

  -- ══ 99. Rien n'est resté ══
  select concat_ws('/', (select count(*) from dossiers), (select count(*) from comptes_bancaires),
      (select count(*) from controles_releves_bancaires), (select count(*) from ecritures_brouillon),
      (select count(*) from exercices_valides), (select count(*) from a_nouveaux), (select count(*) from dossier_assignations))
    into apres;
  verdicts := verdicts || jsonb_build_object('controle', '99. rien n''est resté en base',
    'observe', 'écarts ' || (select string_agg(to_char(x.b::bigint - x.a::bigint, 'FMSG9999999990'), '/' order by x.r)
                             from unnest(string_to_array(avant, '/'), string_to_array(apres, '/')) with ordinality x(a, b, r)),
    'ok', avant = apres);
  perform set_config('essai.solde_d_ouverture', verdicts::text, true);
end $essai$;

select x.controle, x.ok, x.observe from (
  select v.controle, coalesce(v.ok, false) as ok, v.observe
  from jsonb_to_recordset(current_setting('essai.solde_d_ouverture')::jsonb) as v(controle text, ok boolean, observe text)
) x
order by (regexp_match(x.controle, '^(\d+)'))[1]::int, x.controle;
