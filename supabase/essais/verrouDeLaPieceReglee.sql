-- LA PIÈCE RÉGLÉE SOUS LE VERROU PARTAGÉ DE SA LIGNE (la n° 57 `verrou_de_la_piece_reglee`, préparée le 18/12/2026, collée par le
-- cabinet le 24/12/2026, en production depuis (333) : supabase/schema/20261220120000_verrou_de_la_piece_reglee.sql ; son retour :
-- supabase/preparees/retour/). À rejouer après toute
-- migration qui touche `verrouiller_la_piece_reglee`, ses quatre déclencheurs, `regler_pieces_par_mouvement` ou la garde de la n° 54
-- (`garder_type_d_une_piece_reglee`). SANS LA MIGRATION (la fonction du verrou absente du catalogue), il se dit EN ATTENTE.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   1. LE CATALOGUE : la fonction du verrou `security definer`, son chemin fixé, exécutable par aucun rôle de l'API, à l'empreinte
--      de son corps (qui porte les `for share` : un verrou affaibli en `for key share` change l'empreinte) ; ses quatre déclencheurs
--      AFTER par ligne, ni différés ni de contrainte, à leur définition exacte (les conditions qui les gardent muets) ;
--      `regler_pieces_par_mouvement`, `security invoker`, à l'empreinte du corps qui verrouille ses pièces avant de les lire,
--      exécutable par `authenticated` et pas par `anon` ;
--   2. CE QUI PASSE COMME HIER, une fois le verrou pris : le rapprochement de l'écran (le membre de l'équipe et le
--      super-administrateur sous la RLS, le propriétaire hors d'elle), le virement groupé, le statut seul d'un mouvement qui citait
--      déjà sa pièce, la marque « virement groupé » seule, une part insérée sur un mouvement marqué, la pièce d'une part changée,
--      l'import d'un mouvement non rapproché, le libellé d'un mouvement rapproché, l'insertion de restauration du
--      super-administrateur (un mouvement rapproché, un mouvement marqué et sa part), le rapprochement annulé et le virement groupé
--      retiré, puis le type changé ;
--   3. CE QUI SE REFUSE COMME HIER, aux mêmes mots : le type de la pièce réglée changé dans la même transaction (la garde de la
--      n° 54, sous les mots du rapprochement), la part dans le mauvais sens et la pièce inconnue du virement groupé (lues après le
--      verrou).
-- LA COURSE elle-même — deux sessions, l'une qui règle, l'autre qui change le type — ne se joue pas dans une session : elle se
-- rejoue sur une copie de réplique (l'en-tête de la migration dit comment, et ce qu'on y a vu le 18/12/2026).
--
-- Un dossier jetable du cabinet du dossier `test` (préfixe `7e9e5600-0000-4000-8000`), en trésorerie, sans reprise : DA ; ses
-- pièces PR, PG1, PG2, PN, PH, PF, PF2, PW, PZ ; ses mouvements LR, LG, LN, LH, LF ; une part de LH qui règle PH (un mouvement
-- rapproché que rien ne marque « virement groupé ») et une part de LF qui règle PF (un mouvement rapproché et marqué), posées hors
-- de toute fonction ; le membre de l'équipe du dossier `test` assigné à DA le temps de l'essai. Chaque étape se joue dans sa
-- sous-transaction et s'y ANNULE (`ANNULATION_ETAPE`) : ce que le membre pose d'abord, puis le geste (du membre ou du
-- super-administrateur sous la RLS, ou du propriétaire), puis ce qu'on relit ; le jeu s'annule à la fin
-- (`ANNULATION_ESSAI_GLOBALE`), et « rien n'est resté » le relit. Les verdicts voyagent dans un réglage LOCAL à la transaction
-- (`essai.verrou_de_la_piece_reglee`) : le fichier se joue d'un seul appel, ne crée ni table ni fonction, ne contient aucune
-- instruction de suppression, et ne rend rien qui dépende d'une ligne hors de son dossier. Hors de l'outil d'exécution, il se joue
-- en UNE transaction (`psql -1`).
-- ÉTENDU LE 25/12/2026 (PATIENT-SQL-Q1 (A), la n° 140 `refus_sans_tiers`, préparée, en production depuis le 29/12/2026, 343) : sous elle — son nom dans le corps
-- de `regler_pieces_par_mouvement` —, l'étape 1c attend l'empreinte de son corps (qui garde le verrou de la n° 57), et l'étape 3c la
-- pièce nommée par sa date et son montant (« du 15/01/AAAA (10,00 €) »), jamais par son fichier ; sans elle, comme hier.
--
-- REVU LE 01/01/2027 : L'ANNÉE DE L'ESSAI. Ses pièces et ses mouvements étaient datés du 15 janvier de l'année du jour à Paris :
-- une date À VENIR du 1er au 14 janvier, que la base accepte aujourd'hui parce qu'elle ne contrôle pas la date de ces lignes.
-- Ils se datent du 15 janvier de l'année qui précède celle du jour à Paris (`annee_de_l_essai`) : une date passée quel que soit
-- le jour, le 1er janvier compris — la méthode de `caisse.sql` (HISTORIQUE.md, « 01/01/2027 — CINQ ESSAIS SE JOUENT À TOUTE
-- DATE : L'ANNÉE DE L'ESSAI »), sans année de référence à décaler : aucune date n'y est écrite en dur.
-- Joué le 01/01/2027 sur une copie de la réplique (352 migrations), au jour réel (01/01/2027) et sous cinq horloges (libfaketime :
-- 14/01/2027, 10/02/2027, 01/01/2028, 28/02/2029, 15/06/2031) : 24 justes, 0 en faute ; devant une base qui refuserait une date
-- à venir (une contrainte posée le temps d'un essai, puis annulée), le texte d'avant tombait le 01/01/2027, celui-ci reste juste.
-- Deux mutations mordent : au jour réel, `verrouiller_la_piece_reglee` qui ne verrouille plus rien (1 en faute, l'empreinte de son
-- corps) ; au jour réel et sous l'horloge du 10/02/2027, `garder_type_d_une_piece_reglee` qui laisse passer (6 en faute).
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  membre constant text := '3e3b0000-0000-4000-8000-000000000001';
  da constant text := '7e9e5600-0000-4000-8000-0000000000d1';
  pr constant text := '7e9e5600-0000-4000-8000-0000000000b1';
  pg1 constant text := '7e9e5600-0000-4000-8000-0000000000b2';
  pg2 constant text := '7e9e5600-0000-4000-8000-0000000000b3';
  pn constant text := '7e9e5600-0000-4000-8000-0000000000b4';
  ph constant text := '7e9e5600-0000-4000-8000-0000000000b5';
  pf constant text := '7e9e5600-0000-4000-8000-0000000000b6';
  pf2 constant text := '7e9e5600-0000-4000-8000-0000000000b7';
  pw constant text := '7e9e5600-0000-4000-8000-0000000000b8';
  pz constant text := '7e9e5600-0000-4000-8000-0000000000b9';
  -- Une pièce que rien n'insère : le virement groupé qui la cite se refuse.
  px constant text := '7e9e5600-0000-4000-8000-0000000000bf';
  lr constant text := '7e9e5600-0000-4000-8000-0000000000e1';
  lg constant text := '7e9e5600-0000-4000-8000-0000000000e2';
  ln constant text := '7e9e5600-0000-4000-8000-0000000000e3';
  lh constant text := '7e9e5600-0000-4000-8000-0000000000e4';
  lf constant text := '7e9e5600-0000-4000-8000-0000000000e5';
  li constant text := '7e9e5600-0000-4000-8000-0000000000e6';
  lz constant text := '7e9e5600-0000-4000-8000-0000000000e7';
  ly constant text := '7e9e5600-0000-4000-8000-0000000000e8';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  -- L'année de l'essai (l'en-tête) : celle qui précède le jour à Paris ; ses lignes datées du 15 janvier de cette année-là.
  annee_de_l_essai constant integer := extract(year from (now() at time zone 'Europe/Paris'))::integer - 1;
  date_e constant date := make_date(annee_de_l_essai, 1, 15);
  appliquee constant boolean := to_regprocedure('public.verrouiller_la_piece_reglee()') is not null;
  -- La préparée n° 140 (`refus_sans_tiers`) en base : le virement groupé, au corps qui garde ce verrou, nomme la pièce sans son fichier.
  sans_tiers constant boolean := exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.regler_pieces_par_mouvement(uuid, jsonb)')
                                          and position('refus_sans_tiers' in p.prosrc) > 0);
  rapprochee constant text := 'Cette pièce est rapprochée d’un mouvement du relevé : son type ne change pas, il inverserait le sens d’une écriture déjà passée. Annulez d’abord le rapprochement dans Banque, puis changez le type.';
  -- Les gestes de l'écran : le rapprochement de PR (Banque), le virement groupé de PG1 et PG2.
  rapprocher_pr constant text := $q$update lignes_bancaires set statut = 'rapprochee', piece_id = '{PR}' where id = '{LR}';$q$;
  grouper constant text := $q$select regler_pieces_par_mouvement('{LG}', '[{"piece_id": "{PG1}", "montant": -10}, {"piece_id": "{PG2}", "montant": -20}]'::jsonb);$q$;
  e record; v_code text; v_msg text; v_obs text; v_textes text[];
  verdicts jsonb := '[]'::jsonb;
begin
  if not appliquee then
    perform set_config('essai.verrou_de_la_piece_reglee', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la préparée n° 57 verrou_de_la_piece_reglee', 'ok', true,
      'observe', 'absente : un règlement et un changement de type engagés au même instant passent tous deux côté relevé ; l''essai se joue dès qu''elle y est'))::text, true);
    return;
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais) values
      (da::uuid, 'ESSAI VERROU DA', cabinet, 'tresorerie', '455000');
    insert into dossier_assignations (dossier_id, user_id) values (da::uuid, membre::uuid);
    insert into pieces (id, dossier_id, storage_path, nom_fichier, storage_hash, type_piece, statut, date_piece, montant_ht,
                        montant_tva, montant_ttc) values
      (pr::uuid, da::uuid, da || '/essai-verrou-pr.pdf', 'essai-verrou-pr.pdf', repeat('1', 64), 'achat', 'a_valider', date_e, 10, 0, 10),
      (pg1::uuid, da::uuid, da || '/essai-verrou-pg1.pdf', 'essai-verrou-pg1.pdf', repeat('2', 64), 'achat', 'a_valider', date_e, 10, 0, 10),
      (pg2::uuid, da::uuid, da || '/essai-verrou-pg2.pdf', 'essai-verrou-pg2.pdf', repeat('3', 64), 'achat', 'a_valider', date_e, 20, 0, 20),
      (pn::uuid, da::uuid, da || '/essai-verrou-pn.pdf', 'essai-verrou-pn.pdf', repeat('4', 64), 'achat', 'a_valider', date_e, 10, 0, 10),
      (ph::uuid, da::uuid, da || '/essai-verrou-ph.pdf', 'essai-verrou-ph.pdf', repeat('5', 64), 'achat', 'a_valider', date_e, 10, 0, 10),
      (pf::uuid, da::uuid, da || '/essai-verrou-pf.pdf', 'essai-verrou-pf.pdf', repeat('6', 64), 'achat', 'a_valider', date_e, 10, 0, 10),
      (pf2::uuid, da::uuid, da || '/essai-verrou-pf2.pdf', 'essai-verrou-pf2.pdf', repeat('7', 64), 'achat', 'a_valider', date_e, 10, 0, 10),
      (pw::uuid, da::uuid, da || '/essai-verrou-pw.pdf', 'essai-verrou-pw.pdf', repeat('8', 64), 'achat', 'a_valider', date_e, 10, 0, 10);
    -- LN cite PN sans être rapproché ; LH est rapproché sans rien qui le marque « virement groupé », une part de LH règle PH ; LF est
    -- rapproché et marqué, une part de LF règle PF : des états posés hors de toute fonction, que les gestes font entrer dans un
    -- règlement par une seule de leurs colonnes.
    insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut, piece_id) values
      (lr::uuid, da::uuid, date_e, 'ESSAI VERROU LR', -10, 'non_rapprochee', null),
      (lg::uuid, da::uuid, date_e, 'ESSAI VERROU LG', -30, 'non_rapprochee', null),
      (ln::uuid, da::uuid, date_e, 'ESSAI VERROU LN', -10, 'non_rapprochee', pn::uuid),
      (lh::uuid, da::uuid, date_e, 'ESSAI VERROU LH', -10, 'rapprochee', null),
      (lf::uuid, da::uuid, date_e, 'ESSAI VERROU LF', -20, 'rapprochee', null);
    insert into reglements_groupes (dossier_id, ligne_bancaire_id, piece_id, montant) values
      (da::uuid, lh::uuid, ph::uuid, -10),
      (da::uuid, lf::uuid, pf::uuid, -10);
    update lignes_bancaires set reglement_groupe = true where id = lf::uuid;

    -- Une étape : {rang, étape, ce que le membre pose d'abord, qui fait le geste (`membre` ou `super` sous la RLS, `proprio`
    -- hors d'elle), le geste, ce qu'on relit, le code attendu (`OK` : accepté) et ce qu'on relit, ou les mots du refus}.
    for e in select * from (values
      (1, '1. le catalogue : la fonction du verrou aux droits de son propriétaire, son chemin fixé, à l''empreinte de son corps, exécutable par aucun rôle de l''API ; ses quatre déclencheurs AFTER par ligne, actifs, ni de contrainte ni différés',
        null, 'proprio', null,
        $q$(select p.prosecdef::text || ' ' || array_to_string(p.proconfig, ',') || ' ' || md5(replace(p.prosrc, chr(13), '')) from pg_proc p
             where p.oid = 'public.verrouiller_la_piece_reglee()'::regprocedure)
           || ' ' || has_function_privilege('authenticated', 'public.verrouiller_la_piece_reglee()', 'execute')
           || ' ' || has_function_privilege('anon', 'public.verrouiller_la_piece_reglee()', 'execute')
           || ' ' || has_function_privilege('service_role', 'public.verrouiller_la_piece_reglee()', 'execute')
           || ' ' || (select string_agg(t.tgrelid::regclass::text || ':' || t.tgtype || ':' || t.tgenabled::text || ':'
                               || (t.tgconstraint <> 0)::text || ':' || t.tgdeferrable::text, ',' order by t.tgname collate "C")
                        from pg_trigger t where t.tgfoid = 'public.verrouiller_la_piece_reglee()'::regprocedure and not t.tgisinternal)$q$,
        'OK', 'true search_path=public 993019af760e064b7637379bbd9d5bd5 false false false lignes_bancaires:5:O:false:false,lignes_bancaires:17:O:false:false,reglements_groupes:5:O:false:false,reglements_groupes:17:O:false:false'),
      (2, '1b. leurs définitions : muets hors d''un règlement qui commence (un mouvement rapproché qui cite une pièce ou porte la marque, une part qui cite une pièce)',
        null, 'proprio', null,
        $q$(select string_agg(pg_get_triggerdef(t.oid), ' ; ' order by t.tgname collate "C") from pg_trigger t
             where t.tgfoid = 'public.verrouiller_la_piece_reglee()'::regprocedure and not t.tgisinternal)$q$,
        'OK', 'CREATE TRIGGER lignes_bancaires_verrou_de_la_piece_reglee_insertion AFTER INSERT ON public.lignes_bancaires FOR EACH ROW WHEN (((new.statut = ''rapprochee''::text) AND ((new.piece_id IS NOT NULL) OR new.reglement_groupe))) EXECUTE FUNCTION verrouiller_la_piece_reglee()'
          || ' ; CREATE TRIGGER lignes_bancaires_verrou_de_la_piece_reglee_modification AFTER UPDATE ON public.lignes_bancaires FOR EACH ROW WHEN (((new.statut = ''rapprochee''::text) AND ((new.piece_id IS NOT NULL) OR new.reglement_groupe) AND ((old.statut IS DISTINCT FROM new.statut) OR (old.piece_id IS DISTINCT FROM new.piece_id) OR (old.reglement_groupe IS DISTINCT FROM new.reglement_groupe)))) EXECUTE FUNCTION verrouiller_la_piece_reglee()'
          || ' ; CREATE TRIGGER reglements_groupes_verrou_de_la_piece_reglee_insertion AFTER INSERT ON public.reglements_groupes FOR EACH ROW WHEN ((new.piece_id IS NOT NULL)) EXECUTE FUNCTION verrouiller_la_piece_reglee()'
          || ' ; CREATE TRIGGER reglements_groupes_verrou_de_la_piece_reglee_modification AFTER UPDATE ON public.reglements_groupes FOR EACH ROW WHEN (((new.piece_id IS NOT NULL) AND ((old.piece_id IS DISTINCT FROM new.piece_id) OR (old.ligne_bancaire_id IS DISTINCT FROM new.ligne_bancaire_id)))) EXECUTE FUNCTION verrouiller_la_piece_reglee()'),
      (3, '1c. le virement groupé : sous les droits de l''appelant, son chemin fixé, à l''empreinte du corps qui verrouille ses pièces avant de les lire, exécutable par authenticated, pas par anon',
        null, 'proprio', null,
        $q$(select p.prosecdef::text || ' ' || array_to_string(p.proconfig, ',') || ' ' || md5(replace(p.prosrc, chr(13), '')) from pg_proc p
             where p.oid = 'public.regler_pieces_par_mouvement(uuid, jsonb)'::regprocedure)
           || ' ' || has_function_privilege('authenticated', 'public.regler_pieces_par_mouvement(uuid, jsonb)', 'execute')
           || ' ' || has_function_privilege('anon', 'public.regler_pieces_par_mouvement(uuid, jsonb)', 'execute')$q$,
        'OK', 'false search_path=public ' || case when sans_tiers then '0e7ee186f9f2dc3fa0d989d6bbaf28ea' else '321cc58c4280cfd53e1e644185e1eb36' end
          || ' true false'),
      (4, '2. le membre rapproche une pièce d''achat d''un débit (piece_id et statut, comme l''écran) : accepté',
        null, 'membre', rapprocher_pr,
        $q$(select statut || ' ' || piece_id from lignes_bancaires where id = '{LR}')$q$, 'OK', 'rapprochee {PR}'),
      (5, '2b. … puis, dans la même transaction, change son type : refusé par la garde de la n° 54, sous les mots du rapprochement',
        rapprocher_pr, 'membre', $q$update pieces set type_piece = 'vente' where id = '{PR}';$q$,
        null, '23514', rapprochee),
      (6, '2c. le super-administrateur rapproche, sous la RLS : accepté',
        null, 'super', rapprocher_pr,
        $q$(select statut || ' ' || piece_id from lignes_bancaires where id = '{LR}')$q$, 'OK', 'rapprochee {PR}'),
      (7, '2d. le propriétaire rapproche, hors de la RLS : accepté',
        null, 'proprio', rapprocher_pr,
        $q$(select statut || ' ' || piece_id from lignes_bancaires where id = '{LR}')$q$, 'OK', 'rapprochee {PR}'),
      (8, '3. le membre règle deux pièces par un virement groupé : accepté',
        null, 'membre', grouper,
        $q$(select statut || ' ' || reglement_groupe || ' ' || (select count(*) from reglements_groupes g where g.ligne_bancaire_id = '{LG}')
             from lignes_bancaires where id = '{LG}')$q$, 'OK', 'rapprochee true 2'),
      (9, '3b. … puis change le type de l''une d''elles : refusé, sous les mots du rapprochement',
        grouper, 'membre', $q$update pieces set type_piece = 'vente' where id = '{PG2}';$q$,
        null, '23514', rapprochee),
      (10, '3c. le type d''une pièce changé d''abord (rien ne la règle), puis le virement groupé : sa part va dans le mauvais sens, lu après le verrou, aux mots d''hier',
        $q$update pieces set type_piece = 'vente' where id = '{PG1}';$q$, 'membre', grouper,
        null, '22023', case when sans_tiers then 'La part de la pièce du ' || to_char(date_e, 'DD/MM/YYYY') || ' (10,00 €)' else 'La part de la pièce « essai-verrou-pg1.pdf »' end
          || ' va dans le mauvais sens : une dépense se règle par une sortie, une recette par une entrée, un avoir à l''inverse.'),
      (11, '3d. un virement groupé qui cite une pièce inconnue : rien à verrouiller, puis le refus d''hier',
        null, 'membre', $q$select regler_pieces_par_mouvement('{LG}', '[{"piece_id": "{PG1}", "montant": -10}, {"piece_id": "{PX}", "montant": -20}]'::jsonb);$q$,
        null, '22023', 'Cette pièce n''existe pas pour ce dossier.'),
      (12, '4. le statut seul d''un mouvement qui citait déjà sa pièce passe à « rapprochée » : accepté',
        null, 'membre', $q$update lignes_bancaires set statut = 'rapprochee' where id = '{LN}';$q$,
        $q$(select statut || ' ' || piece_id from lignes_bancaires where id = '{LN}')$q$, 'OK', 'rapprochee {PN}'),
      (13, '4b. … puis le type de sa pièce change : refusé, sous les mots du rapprochement',
        $q$update lignes_bancaires set statut = 'rapprochee' where id = '{LN}';$q$, 'membre', $q$update pieces set type_piece = 'vente' where id = '{PN}';$q$,
        null, '23514', rapprochee),
      (14, '5. la marque « virement groupé » seule posée sur un mouvement rapproché dont une part existait : accepté',
        null, 'membre', $q$update lignes_bancaires set reglement_groupe = true where id = '{LH}';$q$,
        $q$(select reglement_groupe::text from lignes_bancaires where id = '{LH}')$q$, 'OK', 'true'),
      (15, '5b. … puis le type de la pièce de cette part change : refusé, sous les mots du rapprochement',
        $q$update lignes_bancaires set reglement_groupe = true where id = '{LH}';$q$, 'membre', $q$update pieces set type_piece = 'vente' where id = '{PH}';$q$,
        null, '23514', rapprochee),
      (16, '6. une part insérée sur un mouvement rapproché et marqué : acceptée',
        null, 'membre', $q$insert into reglements_groupes (dossier_id, ligne_bancaire_id, piece_id, montant) values ('{DA}', '{LF}', '{PF2}', -10);$q$,
        $q$(select count(*)::text from reglements_groupes where ligne_bancaire_id = '{LF}')$q$, 'OK', '2'),
      (17, '6b. … puis le type de sa pièce change : refusé, sous les mots du rapprochement',
        $q$insert into reglements_groupes (dossier_id, ligne_bancaire_id, piece_id, montant) values ('{DA}', '{LF}', '{PF2}', -10);$q$,
        'membre', $q$update pieces set type_piece = 'vente' where id = '{PF2}';$q$,
        null, '23514', rapprochee),
      (18, '7. la pièce d''une part changée : acceptée, et la pièce qu''elle règle désormais garde son type',
        $q$update reglements_groupes set piece_id = '{PW}' where ligne_bancaire_id = '{LF}' and piece_id = '{PF}';$q$,
        'membre', $q$update pieces set type_piece = 'vente' where id = '{PW}';$q$,
        null, '23514', rapprochee),
      (19, '8. l''import d''un mouvement non rapproché : accepté',
        null, 'membre', $q$insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut) values ('{LI}', '{DA}', '{DE}', 'ESSAI VERROU LI', -5, 'non_rapprochee');$q$,
        $q$(select statut from lignes_bancaires where id = '{LI}')$q$, 'OK', 'non_rapprochee'),
      (20, '8b. le libellé d''un mouvement rapproché changé, sa marque et sa pièce inchangées : accepté',
        null, 'membre', $q$update lignes_bancaires set libelle = 'ESSAI VERROU LF RELU' where id = '{LF}';$q$,
        $q$(select libelle from lignes_bancaires where id = '{LF}')$q$, 'OK', 'ESSAI VERROU LF RELU'),
      (21, '9. le super-administrateur réinsère, comme la restauration : une pièce, un mouvement rapproché qui la cite, un mouvement marqué et sa part — acceptés',
        null, 'super', $q$insert into pieces (id, dossier_id, storage_path, nom_fichier, storage_hash, type_piece, statut, date_piece,
             montant_ht, montant_tva, montant_ttc)
           values ('{PZ}', '{DA}', '{DA}/essai-verrou-pz.pdf', 'essai-verrou-pz.pdf', repeat('9', 64), 'achat', 'a_valider', '{DE}', 10, 0, 10);
           insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut, piece_id)
           values ('{LZ}', '{DA}', '{DE}', 'ESSAI VERROU LZ', -10, 'rapprochee', '{PZ}');
           insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut, reglement_groupe)
           values ('{LY}', '{DA}', '{DE}', 'ESSAI VERROU LY', -10, 'rapprochee', true);
           insert into reglements_groupes (dossier_id, ligne_bancaire_id, piece_id, montant) values ('{DA}', '{LY}', '{PZ}', -10);$q$,
        $q$(select statut || ' ' || piece_id from lignes_bancaires where id = '{LZ}') || ' ; '
           || (select count(*)::text from reglements_groupes where ligne_bancaire_id = '{LY}')$q$, 'OK', 'rapprochee {PZ} ; 1'),
      (22, '10. le rapprochement annulé, la pièce passe à la vente : accepté',
        rapprocher_pr || $q$ update lignes_bancaires set statut = 'non_rapprochee', piece_id = null where id = '{LR}';$q$,
        'membre', $q$update pieces set type_piece = 'vente' where id = '{PR}';$q$,
        $q$(select type_piece from pieces where id = '{PR}')$q$, 'OK', 'vente'),
      (23, '10b. le virement groupé retiré, sa pièce passe à la vente : accepté',
        grouper || $q$ select retirer_reglement_groupe('{LG}');$q$,
        'membre', $q$update pieces set type_piece = 'vente' where id = '{PG2}';$q$,
        $q$(select type_piece from pieces where id = '{PG2}')$q$, 'OK', 'vente')
    ) as v(rang, etape, pose, qui, geste, relu, code, attendu) order by rang
    loop
      v_code := 'OK';
      v_msg := null;
      v_obs := null;
      begin
        v_textes := array[e.pose, e.geste, e.relu, e.attendu];
        for i in 1 .. 4 loop
          if v_textes[i] is null then continue; end if;
          v_textes[i] := replace(replace(replace(replace(replace(v_textes[i], '{DA}', da), '{PR}', pr), '{PG1}', pg1), '{PG2}', pg2), '{PN}', pn);
          v_textes[i] := replace(replace(replace(replace(replace(v_textes[i], '{PH}', ph), '{PF2}', pf2), '{PF}', pf), '{PW}', pw), '{PZ}', pz);
          v_textes[i] := replace(replace(replace(replace(replace(v_textes[i], '{PX}', px), '{LR}', lr), '{LG}', lg), '{LN}', ln), '{LH}', lh);
          v_textes[i] := replace(replace(replace(replace(replace(v_textes[i], '{LF}', lf), '{LI}', li), '{LZ}', lz), '{LY}', ly), '{DE}', date_e::text);
        end loop;
        if v_textes[1] is not null then
          execute 'set local role authenticated';
          perform set_config('request.jwt.claims', json_build_object('sub', membre, 'role', 'authenticated')::text, true);
          execute v_textes[1];
          reset role;
          perform set_config('request.jwt.claims', '', true);
        end if;
        begin
          if v_textes[2] is not null then
            if e.qui in ('membre', 'super') then
              execute 'set local role authenticated';
              perform set_config('request.jwt.claims', json_build_object('sub', case e.qui when 'membre' then membre else chef end,
                'role', 'authenticated')::text, true);
            end if;
            execute v_textes[2];
            reset role;
            perform set_config('request.jwt.claims', '', true);
          end if;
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
        'ok', v_code = e.code and v_msg = v_textes[4], 'observe', v_code || ' ' || coalesce(v_msg, '-'));
    end loop;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni le dossier jetable, ni ses pièces, mouvements, parts, assignation',
    'ok', not exists (select 1 from dossiers where id = da::uuid)
      and not exists (select 1 from pieces where id in (pr::uuid, pg1::uuid, pg2::uuid, pn::uuid, ph::uuid, pf::uuid, pf2::uuid, pw::uuid, pz::uuid))
      and not exists (select 1 from lignes_bancaires where id in (lr::uuid, lg::uuid, ln::uuid, lh::uuid, lf::uuid, li::uuid, lz::uuid, ly::uuid))
      and not exists (select 1 from reglements_groupes where dossier_id = da::uuid)
      and not exists (select 1 from dossier_assignations where dossier_id = da::uuid),
    'observe', 'relu');
  perform set_config('essai.verrou_de_la_piece_reglee', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.verrou_de_la_piece_reglee')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
