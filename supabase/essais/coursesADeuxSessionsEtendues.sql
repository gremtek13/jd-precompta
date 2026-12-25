-- LES COURSES DE DEUX SESSIONS, ÉTENDUES AUX GESTES QUE coursesADeuxSessions.sql NE JOUE PAS — SUR UNE RÉPLIQUE SEULEMENT, par
-- psql (`-f`, sans `-1` : le fichier ouvre et ANNULE sa propre transaction, et trois sessions de plus, par dblink, sèment, écrivent,
-- valident et retirent des dossiers jetables). Rien n'y est corrigé : il dit ce que la base garantit aujourd'hui quand deux comptes
-- (le chef du cabinet de `test`, le client d'essai, ou les deux) écrivent en même temps, chacun sous la RLS de son compte
-- (`authenticated`, ses claims), par les fonctions et les insertions que l'application envoie. Il ne refait pas ce que
-- coursesADeuxSessions.sql établit déjà (deux imports du même relevé, deux « Générer », deux « Associer », la caisse, le règlement
-- groupé, la validation contre « Associer », deux rapprochements d'une échéance) : il en reprend le moteur, tel quel. À rejouer après
-- toute migration qui touche `enregistrer_facture`, `numerotation_suivante`, les gardes de `factures_emises`, `enregistrer_encaissement`,
-- `valider_exercice` et les gardes qui prennent `cle_validation`, `enregistrer_ecriture_libre`, les fonctions des demandes et des notes
-- de frais, `changer_droits_acces` ou `supprimer_echeance_cotisation`. Le récit : HISTORIQUE.md, « 25/12/2026 — LES COURSES DE DEUX
-- SESSIONS, ÉTENDUES ».
--
-- CHAQUE SCÉNARIO se joue sur un dossier jetable à lui (préfixe `c0c0e700-0000-4000-8`, du cabinet de `test`, en franchise, en
-- trésorerie, l'identité légale d'une facture du client, son compte principal et l'accès « Caisse » et « Dossier » du client d'essai,
-- « Ventes » en plus sur un dossier basculé) : A fait son geste sans valider, B fait le sien, on regarde si B attend A
-- (`pg_blocking_pids`), A valide, B finit et valide ; puis l'état est lu. Un contrôle est JUSTE quand ce qui est observé est ce qui
-- est établi ici — l'attente, l'issue de B, l'état — : un changement de la base le fait passer EN FAUTE, et c'est voulu.
--   F1. deux validations de factures du cabinet, même série, dans l'ordre des dates : B attend A (la série for update), deux numéros qui se suivent.
--   F2. … B datée d'avant A : B attend A, puis la chronologie de la série le refuse.
--   F3. deux validations du client « Ventes », même série, B datée d'avant A : B attend A, puis refusée.
--   F4. DÉFAUT : le cabinet (sa série du mandataire) valide une facture du 03/06, et le client (la sienne) une du 02/06, en même
--       temps : rien n'attend (deux séries, deux verrous), les deux passent — la règle FACT2-Q4 (rien du client ne se date d'avant ce
--       qui est déjà validé dans le dossier, toutes séries) ne tient pas ; F4s, la même sans course, la refuse. Sous la préparée 122
--       (`courses_de_la_chronologie_et_des_demandes`, un verrou de la chronologie par dossier), B attend A, puis se refuse.
--   E1. deux encaissements de 60 € d'une facture de 100 € : B attend A (la facture for no key update), puis le plafond le refuse.
--   E2. l'avoir entier d'une facture et son encaissement entier : B attend A (la facture for update), puis passe — comme dans
--       l'ordre sans course (l'avoir ne juge pas les encaissements : rien de faux qu'une suite d'appels ne fasse aussi).
--   E3. … dans l'autre ordre : l'encaissement, puis l'avoir : B attend A, puis passe.
--   R1. « Associer » d'une pièce, puis sa suppression : B attend A (le for key share de la clé étrangère), puis supprime ; la clé
--       `on delete set null` laisse le mouvement « rapproché » sans objet, comme sans course — la confirmation, lue avant le
--       rapprochement, ne l'a pas nommé ; le préalable bloquant `rapproches-sans-objet` le retient.
--   R2. la suppression d'une pièce, puis « Associer » : B attend A, puis 23503.
--   V1. « Générer » une ligne de 2025, puis valider 2025 : la validation attend (cle_validation partagé), puis voit la ligne.
--   V2. la validation de 2025, puis « Générer » une ligne de 2025 (une pièce seule, sans mouvement : la n° 75 refuserait le
--       rapprochement sans sa ligne de banque) : B attend, puis la frontière la refuse.
--   V3. un mouvement de 2025 importé, puis la validation : la validation attend, puis voit le mouvement.
--   V4. la validation, puis l'import d'un mouvement de 2025 : B attend, puis refusé.
--   V5. la validation, puis une pièce de 2025 déposée : rien n'attend, la pièce entre — comme après la validation, sans course.
--   V6. la validation, puis une écriture libre de 2025 : B attend, puis refusée.
--   V7. une écriture libre de 2025, puis la validation : la validation attend, puis voit l'écriture.
--   D1. deux réponses du client à une même demande, la même pièce : B attend A (l'unique piece_id), puis 23505.
--   D2. DÉFAUT : la demande close par le cabinet pendant une réponse du client : rien n'attend (la réponse ne verrouille pas sa
--       demande), la réponse s'écrit sur une demande close — ce que la fonction refuse sans course (D2s). Sous la 122 (la demande lue
--       `for share`), B attend A, puis se refuse.
--   D2s. la même sans course : la réponse refusée.
--   N1. deux approbations de la même note de frais : B attend A (la note for update), puis refusée.
--   A1. la case « Caisse » retirée pendant une saisie de caisse du client : rien n'attend ; la saisie passe — l'ordre « saisie, puis
--       retrait » que la base aurait aussi rendu sans course : rien de faux.
--   A2. … dans l'autre ordre : la saisie, puis le retrait : rien n'attend, les deux passent.
--   C1, C2. DÉFAUT D'ÉCRAN, établi en base : deux « Réunir » qui partagent une échéance (E1+E2 et E2+E3, 50 € chacune), chaque
--       requête du navigateur dans sa transaction (la mise à jour de la gardée sur ses valeurs lues, la relecture de l'autre, puis
--       `supprimer_echeance_cotisation`, qui ne prend aucune version) : rien n'attend jamais ; C1, entrelacées ainsi — A porte E1 à
--       100, relit E2 inchangée, B porte E2 à 100, relit E3, la retire, A retire E2 —, il reste 100 € pour 150 et aucun des deux ne dit
--       rien ; C2 — A porte E1, B porte E2, A relit E2 changée (« inachevée », dit), B retire E3 — 200 € pour 150, dits. Aucune
--       préparée : la question COURSES3-Q1 au cabinet.
--   99. RIEN N'EST RESTÉ des dossiers jetables, que la session de semis retire à la fin (la cascade) ; ceux qu'une partie
--      interrompue aurait laissés, elle les retire d'abord, et une erreur en cours de partie les retire avant d'être redite
--      (ESSAI_INTERROMPU).
-- Il refuse de se jouer sans le rôle `proprietaire`, que toute réplique porte, ou sans l'extension dblink parmi celles que le
-- serveur offre ; il la crée dans un schéma à lui, dans sa propre transaction, annulée à la fin : ni l'extension ni le schéma ne
-- restent. Le bilan : `COURSES À DEUX SESSIONS, ÉTENDUES : n contrôles · f en faute`.
\set ON_ERROR_STOP on
set client_min_messages = warning;
begin;
do $garde$ begin
  if not exists (select 1 from pg_roles where rolname = 'proprietaire') then
    raise exception 'ESSAI_HORS_REPLIQUE : cet essai sème et retire des dossiers par trois sessions de plus ; il ne se joue que sur une réplique ; le rôle proprietaire, que toute réplique porte, est absent : rien n''est écrit.';
  end if;
  if not exists (select 1 from pg_available_extensions where name = 'dblink') then
    raise exception 'ESSAI_SANS_DBLINK : la course demande deux sessions, donc l''extension dblink, que ce serveur n''offre pas : rien n''est écrit.';
  end if;
  if exists (select 1 from pg_extension where extname = 'dblink') then
    raise exception 'ESSAI_DBLINK_DEJA_LA : l''extension dblink est déjà dans cette base ; l''essai la crée dans un schéma à lui et la retire : rien n''est écrit.';
  end if;
end $garde$;
create schema essai_courses_etendues;
create extension dblink schema essai_courses_etendues;
set local search_path = public, essai_courses_etendues;

do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '83dfdfdd-8d8a-4cb6-a791-8443e60e1d3b';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  -- La préparée 122 (`courses_de_la_chronologie_et_des_demandes`) en base : F4 et D2 se disent sous elle — B attend A, puis se refuse.
  sous_122 constant boolean := exists (select 1 from pg_proc x
    where x.oid = to_regprocedure('public.garder_signe_et_chronologie_a_la_validation()')
      and position('jd.chronologie_des_ventes:' in x.prosrc) > 0)
    and exists (select 1 from pg_proc x where x.oid = to_regprocedure('public.repondre_a_la_demande(uuid, text, uuid, uuid)')
      and x.prosrc ~ 'where d\.id = p_demande_id for share');
  -- Une facture à un particulier, de services, en franchise, de 100 € ; l'émetteur, l'identité légale des dossiers jetables.
  facture_base constant text := '{"type":"facture","tiers_nom":"ESSAI COURSES CLIENT","type_client":"non_assujetti","nature_operation":"services","emetteur_nom":"ESSAI COURSES SAS","emetteur_siret":"12345678200010","emetteur_adresse":"1 rue de l Essai, 75001 Paris","mentions_legales":"TVA non applicable, art. 293 B du CGI.","montant_ht":100,"montant_tva":0,"montant_ttc":100}';
  lignes_0 constant text := '[{"designation":"ESSAI COURSES SOIN","quantite":1,"prix_unitaire_ht":100,"taux_tva":0}]';
  -- Les gestes tels que l'application les envoie, et leurs pièces d'essai.
  sous_chef constant text := $q$set local role authenticated; select set_config('request.jwt.claims', '{"sub":"bd6bd047-0ef0-4c9d-a319-1b642aaf2162","role":"authenticated"}', true);$q$;
  valider_facture constant text := $q$select count(*)::text from enregistrer_facture('{D}', null, '{FB}'::jsonb || '{"date_emission":"{J}"}'::jsonb, '{L0}'::jsonb, true)$q$;
  la_facture constant text := $q$(select f.id from factures_emises f where f.dossier_id = '{D}' and f.type = 'facture')$q$;
  encaisser constant text := $q$select (enregistrer_encaissement('{D}', {F}, '2026-06-10', {M}, 'cheque', null, '[{"taux":0,"montant":{M}}]')).montant::text$q$;
  avoir constant text := $q$select count(*)::text from enregistrer_facture('{D}', null, '{FB}'::jsonb || jsonb_build_object('type', 'avoir', 'facture_origine_id', {F},
      'date_emission', '2026-06-05', 'montant_ht', -100, 'montant_ttc', -100), '[{"designation":"ESSAI COURSES AVOIR","quantite":-1,"prix_unitaire_ht":100,"taux_tva":0}]'::jsonb, true)$q$;
  caisse_100 constant text := $q$insert into a_nouveaux (dossier_id, date, compte, compte_origine, libelle, sens, montant, source_nom, source_empreinte) values
    ('{D}', '2026-01-01', '530000', '530000', 'Caisse', 'debit', 100, 'balance.csv', repeat('c', 64)),
    ('{D}', '2026-01-01', '101000', '101000', 'Capital', 'credit', 100, 'balance.csv', repeat('c', 64));$q$;
  piece constant text := $q$insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, montant_ttc, montant_ht, date_piece)
    values ('{X}', '{D}', '{D}/{X}.pdf', 'essai.pdf', 'achat', 'validee', {M}, {M}, '{J}');$q$;
  mouvement constant text := $q$insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, source_fichier)
    values ('{X}', '{D}', '{B}', '{J}', 'ESSAI', {M}, 'essai_courses_etendues.csv');$q$;
  associer constant text := $q$with u as (update lignes_bancaires set statut = 'rapprochee', piece_id = '{P}' where id = '{L}' and statut = 'non_rapprochee' returning 1) select count(*)::text from u$q$;
  supprimer_piece constant text := $q$with s as (delete from pieces where id = '{P1}' returning 1) select count(*)::text from s$q$;
  generer_2025 constant text := $q$with i as (insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, piece_id, ligne_bancaire_id) values
    ('{D}', '2025-03-05', '606400', 'Pièce du 01/03/2025', 40, 'debit', '{P1}', '{L1}'), ('{D}', '2025-03-05', '512000', 'Pièce du 01/03/2025', 40, 'credit', '{P1}', '{L1}') returning 1)
  select count(*)::text from i$q$;
  valider_2025 constant text := $q$select (valider_exercice('{D}', 2025, '[]'::jsonb, '[]'::jsonb, '{}'::jsonb) is not null)::text$q$;
  ecriture_libre_2025 constant text := $q$select 'ecrite' from (select enregistrer_ecriture_libre('{D}',
      '{"id":null,"date":"2025-06-30","libelle":"Reclassement des fournitures","motif":"Motif de l''essai.","avec_extourne":false,"piece_citee_id":null,"lignes":[{"compte":"606400","sens":"debit","centimes":12000,"poste_2035":"Fournitures de bureau","compte_lib":null},{"compte":"606300","sens":"credit","centimes":12000,"poste_2035":"Petit outillage","compte_lib":null}]}'::jsonb,
      '[{"date":"2025-06-30","journal":"OD","libelle":"Reclassement des fournitures","lignes":[{"compte":"606400","sens":"debit","centimes":12000},{"compte":"606300","sens":"credit","centimes":12000}]}]'::jsonb, null)) x$q$;
  la_demande constant text := $q$(select d.id from demandes_cabinet d where d.dossier_id = '{D}')$q$;
  repondre_piece constant text := $q$select (repondre_a_la_demande({DEM}, null, '{P1}', null)).fichier$q$;
  approuver constant text := $q$select (approuver_note_de_frais((select n.id from notes_de_frais n where n.dossier_id = '{D}'), 2)).etat$q$;
  prelevement_client constant text := $q$select array_length(enregistrer_operations_de_caisse('{D}', '[{"genre":"prelevement","date":"2026-03-10","montant":{M}}]'), 1)::text$q$;
  retirer_caisse constant text := $q$select (changer_droits_acces('{M}', null, null, false, null, null, null, null, null)).droit_caisse::text$q$;
  connexion text := format('host=%s port=%s dbname=%s user=%s application_name=essai_courses_etendues',
    split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port'), current_database(), current_user);
  jetables text[] := '{}';
  -- Le retrait, sous les claims du chef d'essai, super-administrateur : la garde du départ d'un dossier laisse partir sans paquet
  -- d'archive un dossier qui porte un exercice validé (V2, V4 à V6) ; le semis, super-utilisateur, reste hors de la RLS.
  retrait text;
  scenarios jsonb;
  sc jsonb;
  ids jsonb;
  rr text;
  d text;
  k text;
  val text;
  t text;
  sql_a text;
  sql_b text;
  pid_a integer;
  pid_b integer;
  pid_semis integer;
  bloque boolean;
  bloqueurs text;
  res_a text;
  res_b text;
  erreur_a text;
  erreur_b text;
  erreur_commit_b text;
  issue_b text;
  etat text;
  detail text;
  ok boolean;
  mord boolean;
  rang integer := 0;
  restes text;
  verdicts jsonb := '[]'::jsonb;
  nb_mutations integer := 0;
  nb_mordent integer := 0;
  -- C1, C2 : la réunion des échéances, requête par requête.
  e1 text;
  e2 text;
  e3 text;
  pas text;
  journal text;
begin
  if cabinet is null or not exists (select 1 from auth.users where id = chef::uuid) or not exists (select 1 from auth.users where id = client::uuid) then
    raise exception 'ESSAI_IMPOSSIBLE : le dossier test, son chef de cabinet ou le client d''essai manque à cette réplique : rien n''est écrit.';
  end if;
  for i in 1 .. 30 loop
    jetables := jetables || ('c0c0e700-0000-4000-8000-0000000000' || lpad(to_hex(i), 2, '0'));
  end loop;
  retrait := format('begin; select set_config(%L, %L, true); delete from dossiers where id = any (%L::uuid[]); commit;', 'request.jwt.claims',
    json_build_object('sub', chef, 'role', 'authenticated')::text, jetables);

  -- Les scénarios : {n, le geste de A et son compte, celui de B et son compte, le semis propre, l'état lu, et ce qui est établi —
  -- B attend-il A, son issue (« ok:<résultat> » ou « refus:<début du message> »), l'état}.
  scenarios := jsonb_build_array(
    -- ══ F. La validation des factures : la série, sa chronologie, et celle du dossier pour le client ══
    jsonb_build_object('n', 'F1. deux factures validées par le cabinet dans la même série, dans l''ordre des dates : B attend A (le compteur de la série for update), puis prend le numéro suivant',
      'semis', '',
      'a', replace(valider_facture, '{J}', '2026-06-02'), 'role_a', 'chef',
      'b', replace(valider_facture, '{J}', '2026-06-03'), 'role_b', 'chef',
      'etat', $q$select string_agg(split_part(numero, '-', 2) || '@' || to_char(date_emission, 'DD'), ',' order by numero collate "C") from factures_emises where dossier_id = '{D}' and statut = 'validee'$q$,
      'bloque', true, 'issue', 'ok:1', 'attendu', '0001@02,0002@03', 'genre', 'controle'),
    jsonb_build_object('n', 'F2. … B datée d''avant A dans la même série : B attend A, puis la chronologie de la série (CGI, ann. II, art. 242 nonies A) le refuse',
      'semis', '',
      'a', replace(valider_facture, '{J}', '2026-06-03'), 'role_a', 'chef',
      'b', replace(valider_facture, '{J}', '2026-06-02'), 'role_b', 'chef',
      'etat', $q$select count(*)::text from factures_emises where dossier_id = '{D}' and statut = 'validee'$q$,
      'bloque', true, 'issue', 'refus:La date d''émission, le 02/06/2026, précède celle de', 'attendu', '1', 'genre', 'controle'),
    jsonb_build_object('n', 'F3. deux factures du client « Ventes » dans sa série, B datée d''avant A : B attend A, puis refusée',
      'semis', '', 'bascule', 'true',
      'a', replace(valider_facture, '{J}', '2026-06-03'), 'role_a', 'client',
      'b', replace(valider_facture, '{J}', '2026-06-02'), 'role_b', 'client',
      'etat', $q$select count(*)::text from factures_emises where dossier_id = '{D}' and statut = 'validee'$q$,
      'bloque', true, 'issue', 'refus:La date d''émission, le 02/06/2026, précède celle de', 'attendu', '1', 'genre', 'controle'),
    jsonb_build_object('n', 'F4. DÉFAUT : le cabinet valide une facture du 03/06 (la série du mandataire), le client « Ventes » une du 02/06 (la sienne), en même temps : rien n''attend, les deux passent — la chronologie du dossier (FACT2-Q4) ne tient pas ; sous la préparée 122, B attend A (le verrou de la chronologie du dossier), puis est refusé',
      'semis', '', 'bascule', 'true',
      'a', replace(valider_facture, '{J}', '2026-06-03'), 'role_a', 'chef',
      'b', replace(valider_facture, '{J}', '2026-06-02'), 'role_b', 'client',
      'etat', $q$select string_agg(left(numero, 1) || '@' || to_char(date_emission, 'DD'), ',' order by validated_at, numero collate "C") from factures_emises where dossier_id = '{D}' and statut = 'validee'$q$,
      'bloque', sous_122, 'issue', case when sous_122 then 'refus:La date d''émission, le 02/06/2026, précède celle de M2026-0001 (le 03/06/2026), la plus récente des factures et des avoirs validés du dossier' else 'ok:1' end,
      'attendu', case when sous_122 then 'M@03' else 'M@03,F@02' end, 'genre', 'controle'),
    jsonb_build_object('n', 'F4s. … la même sans course (la facture du cabinet validée avant) : le client est refusé — la règle tient hors de la course',
      'semis', sous_chef || replace(valider_facture, '{J}', '2026-06-03') || '; reset role;', 'bascule', 'true',
      'a', $q$select 'rien'::text$q$, 'role_a', 'chef',
      'b', replace(valider_facture, '{J}', '2026-06-02'), 'role_b', 'client',
      'etat', $q$select count(*)::text from factures_emises where dossier_id = '{D}' and statut = 'validee'$q$,
      'bloque', false, 'issue', 'refus:La date d''émission, le 02/06/2026, précède celle de', 'attendu', '1', 'genre', 'controle'),

    -- ══ E. Les encaissements d'une facture, son avoir ══
    jsonb_build_object('n', 'E1. deux encaissements de 60 € d''une facture de 100 € : B attend A (la facture for no key update), puis le plafond le refuse',
      'semis', sous_chef || replace(valider_facture, '{J}', '2026-06-01') || '; reset role;',
      'a', replace(replace(encaisser, '{F}', la_facture), '{M}', '60'), 'role_a', 'chef',
      'b', replace(replace(encaisser, '{F}', la_facture), '{M}', '60'), 'role_b', 'chef',
      'etat', $q$select coalesce(sum(montant), 0)::text from encaissements_factures where dossier_id = '{D}'$q$,
      'bloque', true, 'issue', 'refus:L''encaissement dépasserait le total de la facture : il reste 40,00 € à encaisser.', 'attendu', '60', 'genre', 'controle'),
    jsonb_build_object('n', 'E2. l''avoir entier d''une facture, puis son encaissement entier : B attend A (la facture for update), puis passe — l''ordre sans course le permet aussi',
      'semis', sous_chef || replace(valider_facture, '{J}', '2026-06-01') || '; reset role;',
      'a', replace(avoir, '{F}', la_facture), 'role_a', 'chef',
      'b', replace(replace(encaisser, '{F}', la_facture), '{M}', '100'), 'role_b', 'chef',
      'etat', $q$select (select count(*) from factures_emises where dossier_id = '{D}' and type = 'avoir') || '+' || (select coalesce(sum(montant), 0) from encaissements_factures where dossier_id = '{D}')$q$,
      'bloque', true, 'issue', 'ok:100', 'attendu', '1+100', 'genre', 'controle'),
    jsonb_build_object('n', 'E3. … l''encaissement entier, puis l''avoir entier : B attend A, puis passe',
      'semis', sous_chef || replace(valider_facture, '{J}', '2026-06-01') || '; reset role;',
      'a', replace(replace(encaisser, '{F}', la_facture), '{M}', '100'), 'role_a', 'chef',
      'b', replace(avoir, '{F}', la_facture), 'role_b', 'chef',
      'etat', $q$select (select count(*) from factures_emises where dossier_id = '{D}' and type = 'avoir') || '+' || (select coalesce(sum(montant), 0) from encaissements_factures where dossier_id = '{D}')$q$,
      'bloque', true, 'issue', 'ok:1', 'attendu', '1+100', 'genre', 'controle'),

    -- ══ R. Le rapprochement et la suppression de la pièce ══
    jsonb_build_object('n', 'R1. « Associer » d''une pièce, puis sa suppression : B attend A (le for key share de la clé étrangère), puis supprime — la clé ON DELETE SET NULL laisse le mouvement « rapproché » sans objet, comme sans course ; la confirmation de la suppression, lue avant le rapprochement, ne l''a pas nommé ; retenu par le préalable bloquant rapproches-sans-objet',
      'semis', replace(replace(replace(piece, '{X}', '{P1}'), '{M}', '40'), '{J}', '2026-03-01') || replace(replace(replace(mouvement, '{X}', '{L1}'), '{M}', '-40'), '{J}', '2026-03-05'),
      'a', replace(replace(associer, '{L}', '{L1}'), '{P}', '{P1}'), 'role_a', 'chef',
      'b', supprimer_piece, 'role_b', 'chef',
      'etat', $q$select statut || ':' || coalesce(piece_id::text = '{P1}', false)::text || ':' || (select count(*) from pieces where id = '{P1}') from lignes_bancaires where id = '{L1}'$q$,
      'bloque', true, 'issue', 'ok:1', 'attendu', 'rapprochee:false:0', 'genre', 'controle'),
    jsonb_build_object('n', 'R2. la suppression d''une pièce, puis « Associer » : B attend A, puis 23503',
      'semis', replace(replace(replace(piece, '{X}', '{P1}'), '{M}', '40'), '{J}', '2026-03-01') || replace(replace(replace(mouvement, '{X}', '{L1}'), '{M}', '-40'), '{J}', '2026-03-05'),
      'a', supprimer_piece, 'role_a', 'chef',
      'b', replace(replace(associer, '{L}', '{L1}'), '{P}', '{P1}'), 'role_b', 'chef',
      'etat', $q$select statut || ':' || coalesce(piece_id::text, '-') || ':' || (select count(*) from pieces where id = '{P1}') from lignes_bancaires where id = '{L1}'$q$,
      'bloque', true, 'issue', 'refus:insert or update on table "lignes_bancaires" violates foreign key constraint', 'attendu', 'non_rapprochee:-:0', 'genre', 'controle'),

    -- ══ V. La validation de l'exercice contre ce qui s'écrit dans l'exercice ══
    jsonb_build_object('n', 'V1. « Générer » une écriture de 2025, puis valider 2025 : la validation attend (cle_validation partagé par la garde du brouillon), puis voit l''écriture',
      'semis', replace(replace(replace(piece, '{X}', '{P1}'), '{M}', '40'), '{J}', '2025-03-01') || replace(replace(replace(mouvement, '{X}', '{L1}'), '{M}', '-40'), '{J}', '2025-03-05')
               || $q$update lignes_bancaires set statut = 'rapprochee', piece_id = '{P1}' where id = '{L1}';$q$,
      'a', generer_2025, 'role_a', 'chef', 'b', valider_2025, 'role_b', 'chef',
      'etat', $q$select (select count(*) from exercices_valides where dossier_id = '{D}') || '/' || (select count(*) from ecritures_brouillon where dossier_id = '{D}') || '/' || (select count(*) from ecritures_brouillon where dossier_id = '{D}' and statut = 'validee')$q$,
      'bloque', true, 'issue', 'refus:La numérotation proposée ne couvre pas exactement les 2 écritures de l''exercice 2025.', 'attendu', '0/2/0', 'genre', 'controle'),
    -- V2 sans mouvement (relecture du 25/12/2026) : depuis la n° 75 (337), la validation refuse le mouvement rapproché d'une pièce
    -- sans sa ligne de banque, que le semis d'hier posait — A ne validait plus, et l'essai s'interrompait (ESSAI_INTERROMPU). La
    -- pièce seule, et l'écriture de B sans son mouvement : la frontière juge la date, pas la source.
    jsonb_build_object('n', 'V2. valider 2025, puis « Générer » une écriture de 2025 : B attend (le verrou exclusif de la validation), puis la frontière le refuse',
      'semis', replace(replace(replace(piece, '{X}', '{P1}'), '{M}', '40'), '{J}', '2025-03-01'),
      'a', valider_2025, 'role_a', 'chef', 'b', replace(generer_2025, $q$'{L1}'$q$, 'null'), 'role_b', 'chef',
      'etat', $q$select (select count(*) from exercices_valides where dossier_id = '{D}') || '/' || (select count(*) from ecritures_brouillon where dossier_id = '{D}')$q$,
      'bloque', true, 'issue', 'refus:L''exercice 2025 est validé : aucune écriture ne s''y passe plus.', 'attendu', '1/0', 'genre', 'controle'),
    jsonb_build_object('n', 'V3. un mouvement de 2025 importé, puis valider 2025 : la validation attend (la garde du mouvement), puis voit le mouvement',
      'semis', '',
      'a', $q$with i as (insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, source_fichier) values ('{L1}', '{D}', '{B}', '2025-03-05', 'ESSAI', -40, 'essai_courses_etendues.csv') returning 1) select 'importe'::text from i$q$, 'role_a', 'chef',
      'b', valider_2025, 'role_b', 'chef',
      'etat', $q$select (select count(*) from exercices_valides where dossier_id = '{D}') || '/' || (select count(*) from lignes_bancaires where dossier_id = '{D}')$q$,
      'bloque', true, 'issue', 'refus:L''exercice 2025 porte des mouvements bancaires à traiter', 'attendu', '0/1', 'genre', 'controle'),
    jsonb_build_object('n', 'V4. valider 2025, puis l''import d''un mouvement de 2025 : B attend, puis refusé',
      'semis', '',
      'a', valider_2025, 'role_a', 'chef',
      'b', $q$with i as (insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, source_fichier) values ('{L1}', '{D}', '{B}', '2025-03-05', 'ESSAI', -40, 'essai_courses_etendues.csv') returning 1) select 'importe'::text from i$q$, 'role_b', 'chef',
      'etat', $q$select (select count(*) from exercices_valides where dossier_id = '{D}') || '/' || (select count(*) from lignes_bancaires where dossier_id = '{D}')$q$,
      'bloque', true, 'issue', 'refus:L''exercice 2025 est validé : un mouvement de cet exercice ne s''importe plus.', 'attendu', '1/0', 'genre', 'controle'),
    jsonb_build_object('n', 'V5. valider 2025, puis une pièce de 2025 déposée : rien n''attend, la pièce entre « à valider » — comme sans course, après la validation',
      'semis', '',
      'a', valider_2025, 'role_a', 'chef',
      'b', $q$with i as (insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, montant_ttc, montant_ht, date_piece) values ('{P1}', '{D}', '{D}/{P1}.pdf', 'essai.pdf', 'achat', 'a_valider', 40, 40, '2025-03-01') returning 1) select 'deposee'::text from i$q$, 'role_b', 'chef',
      'etat', $q$select (select count(*) from exercices_valides where dossier_id = '{D}') || '/' || (select count(*) from pieces where dossier_id = '{D}')$q$,
      'bloque', false, 'issue', 'ok:deposee', 'attendu', '1/1', 'genre', 'controle'),
    jsonb_build_object('n', 'V6. valider 2025, puis une écriture libre de 2025 : B attend, puis refusée',
      'semis', '',
      'a', valider_2025, 'role_a', 'chef', 'b', ecriture_libre_2025, 'role_b', 'chef',
      'etat', $q$select (select count(*) from exercices_valides where dossier_id = '{D}') || '/' || (select count(*) from ecritures_libres where dossier_id = '{D}')$q$,
      'bloque', true, 'issue', 'refus:Cette date est dans un exercice validé : une écriture libre ne s’y passe plus.', 'attendu', '1/0', 'genre', 'controle'),
    jsonb_build_object('n', 'V7. une écriture libre de 2025, puis valider 2025 : la validation attend, puis voit l''écriture',
      'semis', '',
      'a', ecriture_libre_2025, 'role_a', 'chef', 'b', valider_2025, 'role_b', 'chef',
      'etat', $q$select (select count(*) from exercices_valides where dossier_id = '{D}') || '/' || (select count(*) from ecritures_libres where dossier_id = '{D}') || '/' || (select count(*) from ecritures_brouillon where dossier_id = '{D}' and statut = 'validee')$q$,
      'bloque', true, 'issue', 'refus:La numérotation proposée ne couvre pas exactement les 2 écritures de l''exercice 2025.', 'attendu', '0/1/0', 'genre', 'controle'),

    -- ══ D, N. Les demandes du cabinet et les notes de frais ══
    jsonb_build_object('n', 'D1. deux réponses du client à une même demande, la même pièce : B attend A (l''unique piece_id), puis 23505',
      'semis', sous_chef || $q$select ouvrir_demande('{D}', 'Le relevé de mars', 'Le relevé de mars 2026, en PDF.', null, 'fichier'); reset role;$q$
               || $q$insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, uploaded_by) values ('{P1}', '{D}', '{D}/{P1}.pdf', 'releve.pdf', 'autre', 'a_valider', '83dfdfdd-8d8a-4cb6-a791-8443e60e1d3b');$q$,
      'a', replace(repondre_piece, '{DEM}', la_demande), 'role_a', 'client',
      'b', replace(repondre_piece, '{DEM}', la_demande), 'role_b', 'client',
      'etat', $q$select count(*)::text from demandes_reponses where dossier_id = '{D}'$q$,
      'bloque', true, 'issue', 'refus:duplicate key value violates unique constraint "demandes_reponses_une_piece"', 'attendu', '1', 'genre', 'controle'),
    jsonb_build_object('n', 'D2. DÉFAUT : le cabinet clôt la demande pendant une réponse du client : rien n''attend (la réponse lit sa demande sans la verrouiller), la réponse s''écrit sur une demande close ; sous la préparée 122, B attend A (la demande for share), puis est refusé',
      'semis', sous_chef || $q$select ouvrir_demande('{D}', 'Le relevé de mars', 'Le relevé de mars 2026, en PDF.', null, 'reponse'); reset role;$q$,
      'a', replace($q$select 'close' from (select clore_demande({DEM}, 'sans_objet')) x$q$, '{DEM}', la_demande), 'role_a', 'chef',
      'b', replace($q$select (repondre_a_la_demande({DEM}, 'Je le cherche.', null, null)).texte$q$, '{DEM}', la_demande), 'role_b', 'client',
      'etat', $q$select (close_le is not null)::text || '/' || (select count(*) from demandes_reponses r where r.demande_id = d.id) || '/' || (select count(*) from demandes_reponses r where r.demande_id = d.id and r.ecrite_le >= d.close_le) from demandes_cabinet d where d.dossier_id = '{D}'$q$,
      'bloque', sous_122, 'issue', case when sous_122 then 'refus:Cette demande est close' else 'ok:Je le cherche.' end, 'attendu', case when sous_122 then 'true/0/0' else 'true/1/1' end, 'genre', 'controle'),
    jsonb_build_object('n', 'D2s. … la même sans course (la demande déjà close) : la réponse est refusée',
      'semis', sous_chef || $q$select ouvrir_demande('{D}', 'Le relevé de mars', 'Le relevé de mars 2026, en PDF.', null, 'reponse');
                 select clore_demande((select d.id from demandes_cabinet d where d.dossier_id = '{D}'), 'sans_objet'); reset role;$q$,
      'a', $q$select 'rien'::text$q$, 'role_a', 'chef',
      'b', replace($q$select (repondre_a_la_demande({DEM}, 'Je le cherche.', null, null)).texte$q$, '{DEM}', la_demande), 'role_b', 'client',
      'etat', $q$select count(*)::text from demandes_reponses where dossier_id = '{D}'$q$,
      'bloque', false, 'issue', 'refus:Cette demande est close', 'attendu', '0', 'genre', 'controle'),
    jsonb_build_object('n', 'N1. deux approbations de la même note de frais, sur la même version : B attend A (la note for update), puis refusée',
      'semis', $q$insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, montant_ttc, montant_ht, date_piece, uploaded_by)
                 values ('{P1}', '{D}', '{D}/{P1}.pdf', 'ticket.pdf', 'note_frais', 'a_valider', 24.50, 24.50, '2026-11-02', '83dfdfdd-8d8a-4cb6-a791-8443e60e1d3b');$q$
               || replace(sous_chef, 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162', '83dfdfdd-8d8a-4cb6-a791-8443e60e1d3b') || $q$select soumettre_note_de_frais((select n.id from enregistrer_note_de_frais('{D}', null, null, '2026-11-02', 'repas', 'Déjeuner', 24.50, null, null, '{P1}', null, null, null, null, 'entreprise') n), 1); reset role;$q$,
      'a', approuver, 'role_a', 'chef', 'b', approuver, 'role_b', 'chef',
      'etat', $q$select etat || '/' || version from notes_de_frais where dossier_id = '{D}'$q$,
      'bloque', true, 'issue', 'refus:Seule une note soumise s''approuve ou se refuse.', 'attendu', 'approuvee/3', 'genre', 'controle'),

    -- ══ A. Les droits d'un accès pendant un geste du client ══
    jsonb_build_object('n', 'A1. la case « Caisse » retirée pendant une saisie de caisse du client : rien n''attend, la saisie passe — l''ordre « saisie, puis retrait », qu''une suite d''appels rendrait aussi',
      'semis', caisse_100,
      'a', retirer_caisse, 'role_a', 'chef',
      'b', replace(prelevement_client, '{M}', '10'), 'role_b', 'client',
      'etat', $q$select (select droit_caisse::text from memberships where id = '{M}') || '/' || (select count(*) from operations_caisse where dossier_id = '{D}')$q$,
      'bloque', false, 'issue', 'ok:1', 'attendu', 'false/1', 'genre', 'controle'),
    jsonb_build_object('n', 'A2. … la saisie, puis le retrait : rien n''attend, les deux passent',
      'semis', caisse_100,
      'a', replace(prelevement_client, '{M}', '10'), 'role_a', 'client',
      'b', retirer_caisse, 'role_b', 'chef',
      'etat', $q$select (select droit_caisse::text from memberships where id = '{M}') || '/' || (select count(*) from operations_caisse where dossier_id = '{D}')$q$,
      'bloque', false, 'issue', 'ok:false', 'attendu', 'false/1', 'genre', 'controle'));

  -- Les trois sessions : le semis et le retrait (le super-utilisateur, hors de la RLS, chaque transaction validée), puis A et B.
  perform dblink_connect('cre_semis', connexion);
  perform dblink_connect('cre_a', connexion);
  perform dblink_connect('cre_b', connexion);
  perform dblink_exec(c, 'set client_min_messages = warning') from unnest(array['cre_semis', 'cre_a', 'cre_b']) c;
  select x.pid into pid_a from dblink('cre_a', 'select pg_backend_pid()') as x(pid integer);
  select x.pid into pid_b from dblink('cre_b', 'select pg_backend_pid()') as x(pid integer);
  select x.pid into pid_semis from dblink('cre_semis', 'select pg_backend_pid()') as x(pid integer);
  perform dblink_exec('cre_semis', retrait);

  begin
    for sc in select * from jsonb_array_elements(scenarios) loop
      rang := rang + 1;
      rr := lpad(to_hex(rang), 2, '0');
      d := jetables[rang];
      -- Les identifiants du scénario : un chiffre de genre dans le quatrième groupe, le rang en fin.
      ids := jsonb_build_object('D', d, 'B', 'c0c0e700-0000-4000-8100-0000000000' || rr, 'P1', 'c0c0e700-0000-4000-8200-0000000000' || rr,
        'P2', 'c0c0e700-0000-4000-8300-0000000000' || rr, 'P3', 'c0c0e700-0000-4000-8400-0000000000' || rr,
        'L1', 'c0c0e700-0000-4000-8500-0000000000' || rr, 'L2', 'c0c0e700-0000-4000-8600-0000000000' || rr,
        'C1', 'c0c0e700-0000-4000-8700-0000000000' || rr, 'C2', 'c0c0e700-0000-4000-8800-0000000000' || rr,
        'M', 'c0c0e700-0000-4000-8900-0000000000' || rr, 'FB', facture_base, 'L0', lignes_0,
        'V', coalesce(sc->>'bascule', 'false'));
      t := format($s$begin;
        insert into dossiers (id, nom, cabinet_id, mode_comptable, statut_tva, siret, adresse, forme_juridique, denomination_imprimee,
            ventes_par_les_factures)
          values ('{D}', 'ESSAI COURSES ETENDUES %s', %L, 'tresorerie', 'franchise', '12345678200010', '1 rue de l Essai, 75001 Paris', '5710',
            'ESSAI COURSES SAS', {V});
        insert into comptes_bancaires (id, dossier_id, libelle, principal) values ('{B}', '{D}', 'Compte principal', true);
        insert into memberships (id, user_id, dossier_id, role, email, droit_caisse, droit_dossier, droit_frais, droit_ventes)
          values ('{M}', %L, '{D}', 'client', 'essai-courses-etendues@example.test', true, true, true, {V});
        %s
        commit;$s$, rr, cabinet, client, sc->>'semis');
      sql_a := sc->>'a';
      sql_b := sc->>'b';
      detail := sc->>'etat';
      for k, val in select * from jsonb_each_text(ids) loop
        t := replace(t, '{' || k || '}', val);
        sql_a := replace(sql_a, '{' || k || '}', val);
        sql_b := replace(sql_b, '{' || k || '}', val);
        detail := replace(detail, '{' || k || '}', val);
      end loop;
      perform dblink_exec('cre_semis', t);

      -- La course : A écrit sans valider ; B écrit à son tour ; on regarde si B attend A ; A valide ; B finit et valide.
      perform dblink_exec(c, 'begin') from unnest(array['cre_a', 'cre_b']) c;
      if sc->>'role_a' <> 'proprio' then
        perform dblink_exec('cre_a', 'set local role authenticated');
        perform x.v from dblink('cre_a', format('select set_config(%L, %L, true)', 'request.jwt.claims',
          json_build_object('sub', case sc->>'role_a' when 'chef' then chef else client end, 'role', 'authenticated')::text)) as x(v text);
      end if;
      perform dblink_exec('cre_b', 'set local role authenticated');
      perform x.v from dblink('cre_b', format('select set_config(%L, %L, true)', 'request.jwt.claims',
        json_build_object('sub', case sc->>'role_b' when 'chef' then chef else client end, 'role', 'authenticated')::text)) as x(v text);
      res_a := null;
      erreur_a := null;
      begin
        select x.r into res_a from dblink('cre_a', sql_a) as x(r text);
      exception when others then
        get stacked diagnostics erreur_a = message_text;
      end;
      perform dblink_send_query('cre_b', sql_b);
      bloque := false;
      bloqueurs := null;
      for i in 1 .. 200 loop
        select string_agg(b::text, ',') into bloqueurs from unnest(pg_blocking_pids(pid_b)) b;
        if bloqueurs is not null then
          bloque := true;
          exit;
        end if;
        exit when dblink_is_busy('cre_b') = 0;
        perform pg_sleep(0.025);
      end loop;
      perform dblink_exec('cre_a', case when erreur_a is null then 'commit' else 'rollback' end);
      res_b := null;
      select x.r into res_b from dblink_get_result('cre_b', false) as x(r text);
      erreur_b := nullif(dblink_error_message('cre_b'), 'OK');
      perform x.r from dblink_get_result('cre_b', false) as x(r text);
      erreur_commit_b := null;
      if erreur_b is null then
        begin
          perform dblink_exec('cre_b', 'commit');
        exception when others then
          get stacked diagnostics erreur_commit_b = message_text;
          begin perform dblink_exec('cre_b', 'rollback'); exception when others then null; end;
        end;
      else
        perform dblink_exec('cre_b', 'rollback');
      end if;
      -- Le message seul : ni le « ERROR: » de dblink, ni son contexte.
      issue_b := case when erreur_b is not null then 'refus:' || split_part(regexp_replace(erreur_b, '^ERROR:\s+', ''), chr(10), 1)
                      when erreur_commit_b is not null then 'refus:' || split_part(regexp_replace(erreur_commit_b, '^ERROR:\s+', ''), chr(10), 1)
                      else 'ok:' || coalesce(res_b, '') end;
      -- L'état, lu par cette session-ci : ce que les deux ont validé.
      execute detail into etat;
      detail := format('B %s ; A %s ; B %s ; état %s',
        case when bloque then 'a attendu A' || case when bloqueurs = pid_a::text then '' else ' (' || bloqueurs || ')' end else 'n''a rien attendu' end,
        coalesce('ok:' || res_a, 'refus:' || erreur_a), issue_b, coalesce(etat, '(aucune ligne)'));
      if sc->>'genre' = 'controle' then
        ok := erreur_a is null and bloque = (sc->>'bloque')::boolean
          and (sc->>'issue' is null or issue_b like (sc->>'issue') || '%')
          and (sc->>'attendu' is null or etat is not distinct from sc->>'attendu');
        verdicts := verdicts || jsonb_build_object('controle', sc->>'n', 'ok', ok, 'observe', detail, 'morsure', '');
      else
        nb_mutations := nb_mutations + 1;
        mord := etat is distinct from sc->>'attendu';
        nb_mordent := nb_mordent + mord::integer;
        verdicts := verdicts || jsonb_build_object('controle', sc->>'n', 'ok', mord, 'observe', detail,
          'morsure', case when mord then 'la mutation mord' else 'NE MORD PAS' end);
      end if;
    end loop;


    -- ══ C1, C2. Deux « Réunir » qui partagent une échéance, requête par requête (hors de la boucle) ══
    -- « Réunir » (CotisationsTab.tsx) envoie, chaque requête dans sa transaction : la relecture de l'échéance à retirer, la mise à
    -- jour de la gardée sur les valeurs qu'elle a lues (`mettreAJourLEcheance`), une seconde relecture de l'autre, puis
    -- `supprimer_echeance_cotisation`, qui ne prend aucune version. A réunit E1 (gardée) et E2 ; B réunit E2 (gardée) et E3 ; chacune
    -- vaut 50 €, la somme 150 €. Rien n'attend jamais : aucune requête ne tient de verrou au-delà d'elle-même. Les deux sessions sont
    -- sous la RLS du chef, à la session (`set role`, les claims hors transaction), et remises au repos à la fin.
    perform dblink_exec(c, 'set role authenticated') from unnest(array['cre_a', 'cre_b']) c;
    perform x.v from unnest(array['cre_a', 'cre_b']) c, dblink(c, format('select set_config(%L, %L, false)', 'request.jwt.claims',
      json_build_object('sub', chef, 'role', 'authenticated')::text)) as x(v text);
    for n_reunion in 1 .. 2 loop
      rang := rang + 1;
      rr := lpad(to_hex(rang), 2, '0');
      d := jetables[rang];
      e1 := 'c0c0e700-0000-4000-8700-0000000000' || rr;
      e2 := 'c0c0e700-0000-4000-8800-0000000000' || rr;
      e3 := 'c0c0e700-0000-4000-8a00-0000000000' || rr;
      perform dblink_exec('cre_semis', format($s$begin;
        insert into dossiers (id, nom, cabinet_id, mode_comptable, statut_tva) values (%1$L, 'ESSAI COURSES ETENDUES %2$s', %3$L, 'tresorerie', 'franchise');
        insert into cotisations_declarees (id, dossier_id, echeance, montant_appele) values
          (%4$L, %1$L, '2026-03-05', 50), (%5$L, %1$L, '2026-03-06', 50), (%6$L, %1$L, '2026-03-07', 50);
        commit;$s$, d, rr, cabinet, e1, e2, e3));
      journal := '';
      -- C1 : A porte E1, relit E2 (inchangée), B porte E2, relit E3, la retire, A retire E2. C2 : A porte E1, B porte E2, A relit E2
      -- (changée : la réunion « inachevée », dite, A s'arrête), B relit E3 et la retire.
      foreach pas in array case n_reunion
          when 1 then array['a:maj:' || e1, 'a:relire:' || e2, 'b:maj:' || e2, 'b:relire:' || e3, 'b:retirer:' || e3, 'a:retirer:' || e2]
          else array['a:maj:' || e1, 'b:maj:' || e2, 'a:relire:' || e2, 'b:relire:' || e3, 'b:retirer:' || e3] end loop
        t := case split_part(pas, ':', 2)
          when 'maj' then format($q$with u as (update cotisations_declarees set montant_appele = 100 where id = %L and montant_appele = 50
              and paiement_personnel_le is null and montant_verse is null and montant_csg_crds is null returning 1) select count(*)::text from u$q$, split_part(pas, ':', 3))
          when 'relire' then format($q$select coalesce((select montant_appele::text from cotisations_declarees where id = %L), 'partie')$q$, split_part(pas, ':', 3))
          else format($q$select 'retiree' from (select supprimer_echeance_cotisation(%L)) x$q$, split_part(pas, ':', 3)) end;
        select x.r into res_a from dblink('cre_' || split_part(pas, ':', 1), t) as x(r text);
        journal := journal || split_part(pas, ':', 1) || '.' || split_part(pas, ':', 2) || '=' || res_a || ' ';
      end loop;
      select coalesce(sum(montant_appele), 0)::text || '/' || count(*) into etat from cotisations_declarees where dossier_id = d::uuid;
      if n_reunion = 1 then
        verdicts := verdicts || jsonb_build_object('controle',
          'C1. DÉFAUT : deux « Réunir » qui partagent E2 (E1+E2, E2+E3, 50 € chacune), A relisant E2 avant que B la porte : rien n''attend, chacun croit avoir réuni, il reste une échéance de 100 € pour 150 — la part de E3 perdue, sans rien dire (supprimer_echeance_cotisation ne prend aucune version)',
          'ok', journal = 'a.maj=1 a.relire=50 b.maj=1 b.relire=50 b.retirer=retiree a.retirer=retiree ' and etat = '100/1',
          'observe', journal || '; état ' || etat, 'morsure', '');
      else
        verdicts := verdicts || jsonb_build_object('controle',
          'C2. … A relisant E2 après que B l''a portée : A s''arrête « inachevée » (dit à l''écran), B finit — 200 € pour 150, E2 comptée deux fois tant que le cabinet ne retire rien',
          'ok', journal = 'a.maj=1 b.maj=1 a.relire=100 b.relire=50 b.retirer=retiree ' and etat = '200/2',
          'observe', journal || '; état ' || etat, 'morsure', '');
      end if;
    end loop;
    perform dblink_exec(c, 'reset role') from unnest(array['cre_a', 'cre_b']) c;
    perform x.v from unnest(array['cre_a', 'cre_b']) c, dblink(c, format('select set_config(%L, %L, false)', 'request.jwt.claims', '')) as x(v text);
  exception when others then
    -- Une partie interrompue : les sessions remises au repos, les dossiers jetables retirés, puis l'erreur redite.
    get stacked diagnostics erreur_b = message_text;
    begin
      if dblink_is_busy('cre_b') = 1 then
        perform dblink_cancel_query('cre_b');
      end if;
      perform x.r from dblink_get_result('cre_b', false) as x(r text);
      perform x.r from dblink_get_result('cre_b', false) as x(r text);
    exception when others then null;
    end;
    -- A aussi, puis toute porte ouverte.
    begin
      if dblink_is_busy('cre_a') = 1 then
        perform dblink_cancel_query('cre_a');
      end if;
      perform x.r from dblink_get_result('cre_a', false) as x(r text);
      perform x.r from dblink_get_result('cre_a', false) as x(r text);
    exception when others then null;
    end;
    begin perform x.v from dblink('cre_semis', 'select pg_advisory_unlock_all()::text') as x(v text); exception when others then null; end;
    begin perform dblink_exec('cre_b', 'rollback'); exception when others then null; end;
    begin perform dblink_exec('cre_a', 'rollback'); exception when others then null; end;
    begin perform dblink_exec('cre_semis', 'rollback'); exception when others then null; end;
    perform dblink_exec('cre_semis', retrait);
    perform dblink_disconnect(c) from unnest(array['cre_semis', 'cre_a', 'cre_b']) c;
    raise exception 'ESSAI_INTERROMPU (%) : % — les dossiers jetables sont retirés.', coalesce(sc->>'n', 'C'), erreur_b;
  end;

  -- ══ 99. Le retrait des dossiers jetables (la cascade), et rien n'est resté ══
  perform dblink_exec('cre_semis', retrait);
  select concat_ws('/', (select count(*) from dossiers where id = any (jetables::uuid[])),
      (select count(*) from memberships where dossier_id = any (jetables::uuid[])),
      (select count(*) from pieces where dossier_id = any (jetables::uuid[])),
      (select count(*) from lignes_bancaires where dossier_id = any (jetables::uuid[])),
      (select count(*) from factures_emises where dossier_id = any (jetables::uuid[])),
      (select count(*) from facture_numerotation where dossier_id = any (jetables::uuid[])),
      (select count(*) from encaissements_factures where dossier_id = any (jetables::uuid[])),
      (select count(*) from ecritures_brouillon where dossier_id = any (jetables::uuid[])),
      (select count(*) from ecritures_libres where dossier_id = any (jetables::uuid[])),
      (select count(*) from exercices_valides where dossier_id = any (jetables::uuid[])),
      (select count(*) from demandes_cabinet where dossier_id = any (jetables::uuid[])),
      (select count(*) from demandes_reponses where dossier_id = any (jetables::uuid[])),
      (select count(*) from notes_de_frais where dossier_id = any (jetables::uuid[])),
      (select count(*) from operations_caisse where dossier_id = any (jetables::uuid[])),
      (select count(*) from cotisations_declarees where dossier_id = any (jetables::uuid[])))
    into restes;
  verdicts := verdicts || jsonb_build_object('controle', '99. rien n''est resté des dossiers jetables',
    'observe', restes, 'ok', restes = '0/0/0/0/0/0/0/0/0/0/0/0/0/0/0', 'morsure', '');
  perform dblink_disconnect(c) from unnest(array['cre_semis', 'cre_a', 'cre_b']) c;
  verdicts := verdicts || jsonb_build_object('controle', format('COURSES À DEUX SESSIONS, ÉTENDUES : %s contrôles · %s en faute',
      (select count(*) from jsonb_array_elements(verdicts) v),
      (select count(*) from jsonb_array_elements(verdicts) v where not coalesce((v->>'ok')::boolean, false))),
    'ok', not exists (select 1 from jsonb_array_elements(verdicts) v where not coalesce((v->>'ok')::boolean, false)),
    'observe', '', 'morsure', '');
  perform set_config('essai.courses_etendues', verdicts::text, true);
end $essai$;

select x.controle, x.ok, x.observe
from jsonb_to_recordset(current_setting('essai.courses_etendues')::jsonb) as x(controle text, ok boolean, observe text);
rollback;
