-- LES COURSES DE DEUX SESSIONS SUR UN MÊME DOSSIER (COURSES2-Q1 et COURSES2-Q2, l'établissement du 25/12/2026) — SUR UNE RÉPLIQUE
-- SEULEMENT, par psql (`-f`, sans `-1` : le fichier ouvre et ANNULE sa propre transaction, et trois sessions de plus, par
-- dblink, sèment, écrivent, valident et retirent des dossiers jetables). Rien n'y est corrigé : il dit ce que la base garantit
-- aujourd'hui quand le praticien (l'accès client d'essai, la case « Caisse ») et le cabinet (le chef du cabinet de `test`)
-- écrivent en même temps, scénario par scénario, chacun sous la RLS de son compte (`authenticated`, ses claims) et par les
-- gestes tels que l'application les envoie : la mise à jour d'« Associer » (`BanqueTab.tsx`, `statut = 'non_rapprochee'` en
-- filtre), les fonctions de la caisse, du règlement groupé, de la cotisation et de la validation, les insertions directes de
-- « Générer » et de l'import d'un relevé. À rejouer après toute migration qui touche ces fonctions, les déclencheurs de
-- `lignes_bancaires`, `operations_caisse`, `reglements_groupes` ou `ecritures_brouillon`, ou leurs contraintes uniques. Le récit :
-- HISTORIQUE.md, « 25/12/2026 — LES COURSES DE DEUX SESSIONS, ÉTABLIES SCÉNARIO PAR SCÉNARIO ».
--
-- CHAQUE SCÉNARIO se joue sur un dossier jetable à lui (préfixe `c0c0e500-0000-4000-8`, du cabinet de `test`, exonéré, en
-- trésorerie, son compte principal et l'accès « Caisse » du client d'essai) : la session A fait son geste sans valider, la
-- session B fait le sien, on regarde si B attend A (`pg_blocking_pids`), A valide, B finit et valide ; puis l'état est lu.
-- Un contrôle est JUSTE quand ce qui est observé est ce qui est établi ici — l'attente, l'issue de B, l'état — : un
-- changement de la base (un verrou, une contrainte) le fait passer EN FAUTE, et c'est voulu : l'établissement se refait.
--   a.  deux « Associer » du même mouvement, deux pièces : B attend A, puis ne met à jour aucune ligne — un seul rapprochement.
--   a2. deux « Associer » de deux mouvements, la même pièce : rien n'attend, la pièce est payée deux fois.
--   b.  « Associer » d'une pièce et son paiement par la caisse du praticien : rien n'attend, la pièce est payée deux fois ; sous
--       la préparée 74, le paiement attend le rapprochement, puis se refuse (la pièce payée une fois).
--   b2. … la caisse après le rapprochement déjà validé, sans course : la base l'accepte aussi ; sous la 74, elle le refuse.
--   b3. … dans l'autre ordre, la caisse d'abord : payée deux fois ; sous la 74, « Associer » attend le paiement, puis passe.
--   b4. « Générer » (UNE insertion : la ligne de la pièce, puis la contrepartie d'un paiement de caisse), arrêté entre ses deux
--       lignes sur une porte, pendant le paiement par la caisse de la même pièce : aucun interblocage, sous la 49 comme sous la 74
--       — le paiement ne heurte pas le `for key share` que la première ligne pose sur la pièce ; « Générer » attend `jd.caisse`,
--       puis passe. Joué hors de la boucle (A s'arrête au milieu de son instruction). La 74 telle qu'elle était d'abord écrite
--       (la pièce `for update`) y perdait l'une des deux sessions en 40P01 (relecture adverse du 25/12/2026).
--   c.  deux saisies de caisse du même mois qui, ensemble, la videraient : B attend A (le verrou `jd.caisse`), puis est refusé.
--   d.  « Corriger » un paiement en espèces pendant une saisie du mois : B attend A, puis est refusé ; la caisse tient.
--   e.  le même relevé importé de deux sessions : B attend A au contrôle (l'unique `(dossier_id, source_fichier)`), six
--       mouvements, un contrôle.
--   f.  deux « Générer » de la même pièce : rien n'attend, quatre lignes du brouillon.
--   g.  la validation pendant « Associer » d'un mouvement de l'exercice : la validation attend (`cle_validation`), puis voit le
--       mouvement rapproché.
--   g2. une saisie de caisse pendant la validation (son verrou exclusif) : la saisie attend.
--   h.  deux rapprochements d'une même échéance de cotisation, deux mouvements : B attend A, puis est refusé (23505).
--   h2. deux échéances sur le même mouvement : B attend A, puis est refusé.
--   i.  « Associer » pendant un règlement groupé du même mouvement : B attend A, puis ne met à jour aucune ligne.
--   i2. le règlement groupé pendant « Associer » du même mouvement : B attend A, puis est refusé.
--   i3. le règlement groupé d'une pièce et « Associer » de la même pièce sur un autre mouvement : rien n'attend, payée deux fois.
--   i4. … et même sans le filtre d'« Associer », la contrainte `lignes_bancaires_un_seul_rapprochement` refuse B.
--   M1, M2. DEUX MUTATIONS qui doivent mordre : M1, « Associer » sans son filtre `statut = 'non_rapprochee'` (a) — B attend A,
--      puis écrase son rapprochement : ce filtre, et lui seul, tient a ; M2, le relevé de e sous un autre nom de fichier — rien
--      n'attend plus, deux contrôles : seul l'unique du nom faisait attendre B, et rien ne tient les mouvements.
--   99. RIEN N'EST RESTÉ des dossiers jetables, que la session de semis retire à la fin (la cascade) ; ceux qu'une partie
--      interrompue aurait laissés, elle les retire d'abord, et une erreur en cours de partie les retire avant d'être redite
--      (ESSAI_INTERROMPU).
-- Il refuse de se jouer sans le rôle `proprietaire`, que toute réplique porte, ou sans l'extension dblink parmi celles que le
-- serveur offre ; il la crée dans un schéma à lui, dans sa propre transaction, annulée à la fin : ni l'extension ni le schéma ne
-- restent. Le bilan : `COURSES À DEUX SESSIONS : n contrôles · f en faute · m mutations sur 2 mordent`.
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
create schema essai_courses;
create extension dblink schema essai_courses;
set local search_path = public, essai_courses;

do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '83dfdfdd-8d8a-4cb6-a791-8443e60e1d3b';
  dossier_test constant text := '001c7ed7-c23b-4590-901e-693489f8af24';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  -- La préparée 74 (`caisse_hors_des_pieces_reglees_par_le_releve`) en base : b et b2 se disent sous elle — b, le paiement attend
  -- le rapprochement (le `for no key update` de la pièce contre le verrou partagé de la n° 57), puis se refuse ; b2 se refuse.
  sous_74 constant boolean := exists (select 1 from pg_proc x
    where x.oid = to_regprocedure('public.regler_piece_par_la_caisse(uuid, uuid, date, numeric)')
      and position('réglerait deux fois' in x.prosrc) > 0);
  -- Les gestes tels que l'application les envoie, et leurs pièces d'essai.
  associer constant text := $q$with u as (update lignes_bancaires set statut = 'rapprochee', piece_id = '{P}' where id = '{L}' and statut = 'non_rapprochee' returning 1) select count(*)::text from u$q$;
  associer_mute constant text := $q$with u as (update lignes_bancaires set statut = 'rapprochee', piece_id = '{P}' where id = '{L}' returning 1) select count(*)::text from u$q$;
  caisse_100 constant text := $q$insert into a_nouveaux (dossier_id, date, compte, compte_origine, libelle, sens, montant, source_nom, source_empreinte) values
    ('{D}', '2026-01-01', '530000', '530000', 'Caisse', 'debit', 100, 'balance.csv', repeat('c', 64)),
    ('{D}', '2026-01-01', '101000', '101000', 'Capital', 'credit', 100, 'balance.csv', repeat('c', 64));$q$;
  piece constant text := $q$insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, montant_ttc, montant_ht, date_piece)
    values ('{X}', '{D}', '{D}/{X}.pdf', 'essai.pdf', 'achat', 'validee', {M}, {M}, '{J}');$q$;
  mouvement constant text := $q$insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, source_fichier)
    values ('{X}', '{D}', '{B}', '{J}', 'ESSAI', {M}, 'essai_courses.csv');$q$;
  releve constant text := $q$with i as (insert into lignes_bancaires (dossier_id, compte_bancaire_id, date, libelle, montant, source_fichier, statut) values
    ('{D}', '{B}', '2026-03-02', 'ESSAI UN', -10, 'releve_mars.csv', 'non_rapprochee'), ('{D}', '{B}', '2026-03-03', 'ESSAI DEUX', -20, 'releve_mars.csv', 'non_rapprochee'),
    ('{D}', '{B}', '2026-03-04', 'ESSAI TROIS', 30, 'releve_mars.csv', 'non_rapprochee') returning 1),
  c as (insert into controles_releves_bancaires (dossier_id, compte_bancaire_id, source_fichier, solde_initial, solde_final, somme_mouvements, ecart, coherent, periode_debut, periode_fin)
    values ('{D}', '{B}', 'releve_mars.csv', 100, 100, 0, 0, true, '2026-03-01', '2026-03-31')
    on conflict (dossier_id, source_fichier) do update set solde_initial = excluded.solde_initial, solde_final = excluded.solde_final,
      somme_mouvements = excluded.somme_mouvements, ecart = excluded.ecart, coherent = excluded.coherent returning 1)
  select (select count(*) from i) || '+' || (select count(*) from c)$q$;
  generer constant text := $q$with i as (insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, piece_id, ligne_bancaire_id) values
    ('{D}', '2026-03-05', '606400', 'Pièce du 01/03/2026', 40, 'debit', '{P1}', '{L1}'), ('{D}', '2026-03-05', '512000', 'Pièce du 01/03/2026', 40, 'credit', '{P1}', '{L1}') returning 1)
  select count(*)::text from i$q$;
  cotisation constant text := $q$select rapprocher_cotisation('{L}', '{C}', '[{"compte":"512000","sens":"credit","montant":50,"libelle":"essai"},{"compte":"646000","sens":"debit","montant":50,"libelle":"essai"}]')::text$q$;
  groupe constant text := $q$select regler_pieces_par_mouvement('{L1}', '[{"piece_id":"{P1}","montant":-60},{"piece_id":"{P2}","montant":-40}]')::text$q$;
  prelevement_client constant text := $q$select array_length(enregistrer_operations_de_caisse('{D}', '[{"genre":"prelevement","date":"2026-03-10","montant":{M}}]'), 1)::text$q$;
  prelevement_chef constant text := $q$select array_length(enregistrer_operations_de_caisse('{D}', '[{"genre":"prelevement","date":"2026-03-11","montant":{M},"ecritures":[{"compte":"108000","sens":"debit","montant":{M}},{"compte":"530000","sens":"credit","montant":{M}}]}]'), 1)::text$q$;
  connexion text := format('host=%s port=%s dbname=%s user=%s application_name=essai_courses',
    split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port'), current_database(), current_user);
  jetables text[] := '{}';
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
  -- b4 : la session du semis tient la porte ; A s'y arrête entre ses deux lignes.
  pid_semis integer;
  porte bigint;
  a_a_la_porte boolean;
  fini_a boolean;
  fini_b boolean;
  operation_1 uuid;
  -- « Générer » tel que l'application l'envoie (UNE insertion) : la ligne de la pièce, puis la contrepartie de son premier
  -- paiement par la caisse ; la seconde ne s'insère qu'une fois la porte ouverte (le `case` garde l'ordre).
  generer_par_la_caisse constant text := $q$with i as (insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, piece_id, operation_caisse_id)
    select v.d::uuid, v.j::date, v.c, v.l, v.m, v.s, v.p::uuid, v.o::uuid
      from (values (1, '{D}', '2026-03-05', '606400', 'Pièce du 01/03/2026', 30, 'debit', '{P1}', null),
                   (2, '{D}', '2026-03-05', '530000', 'Pièce du 01/03/2026', 30, 'credit', '{P1}', '{O1}')) v(n, d, j, c, l, m, s, p, o)
     where case when v.n = 1 then true else pg_advisory_xact_lock_shared({K} + v.n - v.n) is not null end
    returning 1)
  select count(*)::text from i$q$;
begin
  if cabinet is null or not exists (select 1 from auth.users where id = chef::uuid) or not exists (select 1 from auth.users where id = client::uuid) then
    raise exception 'ESSAI_IMPOSSIBLE : le dossier test, son chef de cabinet ou le client d''essai manque à cette réplique : rien n''est écrit.';
  end if;
  for i in 1 .. 20 loop
    jetables := jetables || ('c0c0e500-0000-4000-8000-0000000000' || lpad(to_hex(i), 2, '0'));
  end loop;

  -- Les scénarios : {n, le geste de A et son compte, celui de B et son compte, le semis propre, l'état lu, et ce qui est établi —
  -- B attend-il A, son issue (« ok:<résultat> » ou « refus:<début du message> »), l'état} ; une mutation mord quand l'état
  -- n'est plus celui du scénario qu'elle mute.
  scenarios := jsonb_build_array(
    jsonb_build_object('n', 'a. deux « Associer » du même mouvement, deux pièces : B attend A (le verrou de la ligne), puis le filtre statut = non_rapprochee ne lui laisse aucune ligne',
      'semis', replace(replace(replace(piece, '{X}', '{P1}'), '{M}', '40'), '{J}', '2026-03-01') || replace(replace(replace(piece, '{X}', '{P2}'), '{M}', '40'), '{J}', '2026-03-01')
               || replace(replace(replace(mouvement, '{X}', '{L1}'), '{M}', '-40'), '{J}', '2026-03-05'),
      'a', replace(replace(associer, '{L}', '{L1}'), '{P}', '{P1}'), 'role_a', 'chef',
      'b', replace(replace(associer, '{L}', '{L1}'), '{P}', '{P2}'), 'role_b', 'chef',
      'etat', $q$select statut || ':' || (piece_id = '{P1}')::text from lignes_bancaires where id = '{L1}'$q$,
      'bloque', true, 'issue', 'ok:0', 'attendu', 'rapprochee:true', 'genre', 'controle'),
    jsonb_build_object('n', 'a2. deux « Associer » de deux mouvements, la même pièce : rien n''attend (deux verrous partagés de la pièce, la n° 57), la pièce est payée deux fois — le préalable pieces-payees-en-trop',
      'semis', replace(replace(replace(piece, '{X}', '{P1}'), '{M}', '40'), '{J}', '2026-03-01')
               || replace(replace(replace(mouvement, '{X}', '{L1}'), '{M}', '-40'), '{J}', '2026-03-05') || replace(replace(replace(mouvement, '{X}', '{L2}'), '{M}', '-40'), '{J}', '2026-03-06'),
      'a', replace(replace(associer, '{L}', '{L1}'), '{P}', '{P1}'), 'role_a', 'chef',
      'b', replace(replace(associer, '{L}', '{L2}'), '{P}', '{P1}'), 'role_b', 'chef',
      'etat', $q$select count(*)::text from lignes_bancaires where piece_id = '{P1}' and statut = 'rapprochee'$q$,
      'bloque', false, 'issue', 'ok:1', 'attendu', '2', 'genre', 'controle'),
    jsonb_build_object('n', 'b. « Associer » d''une pièce (le cabinet) et son paiement par la caisse (le praticien) : rien n''attend (deux verrous partagés de la pièce), payée deux fois — pieces-payees-en-trop ; sous la préparée 74, B attend A (le for no key update de la pièce), puis est refusé',
      'semis', caisse_100 || replace(replace(replace(piece, '{X}', '{P1}'), '{M}', '40'), '{J}', '2026-03-01')
               || replace(replace(replace(mouvement, '{X}', '{L1}'), '{M}', '-40'), '{J}', '2026-03-05'),
      'a', replace(replace(associer, '{L}', '{L1}'), '{P}', '{P1}'), 'role_a', 'chef',
      'b', $q$select (regler_piece_par_la_caisse('{D}', '{P1}', '2026-03-05', -40)).genre$q$, 'role_b', 'client',
      'etat', $q$select (select count(*) from lignes_bancaires where piece_id = '{P1}' and statut = 'rapprochee') || '+' || (select count(*) from operations_caisse where piece_id = '{P1}' and retire_le is null)$q$,
      'bloque', sous_74, 'issue', case when sous_74 then 'refus:Ton cabinet a déjà enregistré le règlement de cette pièce' else 'ok:paiement' end,
      'attendu', case when sous_74 then '1+0' else '1+1' end, 'genre', 'controle'),
    jsonb_build_object('n', 'b2. … le paiement par la caisse d''une pièce que le relevé règle déjà, sans course : la base l''accepte aussi (son contrôle 9 bis ne refuse qu''un reste sous l''écart d''alignement) ; sous la préparée 74, elle le refuse (8 bis)',
      'semis', caisse_100 || replace(replace(replace(piece, '{X}', '{P1}'), '{M}', '40'), '{J}', '2026-03-01')
               || replace(replace(replace(mouvement, '{X}', '{L1}'), '{M}', '-40'), '{J}', '2026-03-05')
               || $q$update lignes_bancaires set statut = 'rapprochee', piece_id = '{P1}' where id = '{L1}';$q$,
      'a', $q$select 'rien'::text$q$, 'role_a', 'chef',
      'b', $q$select (regler_piece_par_la_caisse('{D}', '{P1}', '2026-03-05', -40)).genre$q$, 'role_b', 'client',
      'etat', $q$select (select count(*) from lignes_bancaires where piece_id = '{P1}' and statut = 'rapprochee') || '+' || (select count(*) from operations_caisse where piece_id = '{P1}' and retire_le is null)$q$,
      'bloque', false, 'issue', case when sous_74 then 'refus:Ton cabinet a déjà enregistré le règlement de cette pièce' else 'ok:paiement' end,
      'attendu', case when sous_74 then '1+0' else '1+1' end, 'genre', 'controle'),
    jsonb_build_object('n', 'b3. … dans l''autre ordre : le paiement par la caisse (le praticien), puis « Associer » (le cabinet) : la pièce payée deux fois — le relevé ne juge pas la caisse, pieces-payees-en-trop ; sous la préparée 74, B attend A (le for no key update de la pièce), puis passe',
      'semis', caisse_100 || replace(replace(replace(piece, '{X}', '{P1}'), '{M}', '40'), '{J}', '2026-03-01')
               || replace(replace(replace(mouvement, '{X}', '{L1}'), '{M}', '-40'), '{J}', '2026-03-05'),
      'a', $q$select (regler_piece_par_la_caisse('{D}', '{P1}', '2026-03-05', -40)).genre$q$, 'role_a', 'client',
      'b', replace(replace(associer, '{L}', '{L1}'), '{P}', '{P1}'), 'role_b', 'chef',
      'etat', $q$select (select count(*) from lignes_bancaires where piece_id = '{P1}' and statut = 'rapprochee') || '+' || (select count(*) from operations_caisse where piece_id = '{P1}' and retire_le is null)$q$,
      'bloque', sous_74, 'issue', 'ok:1', 'attendu', '1+1', 'genre', 'controle'),
    jsonb_build_object('n', 'c. deux saisies du mois (le praticien, puis le cabinet) qui ensemble videraient la caisse : B attend A (jd.caisse), puis est refusé ; une seule opération',
      'semis', caisse_100,
      'a', replace(prelevement_client, '{M}', '80'), 'role_a', 'client',
      'b', replace(prelevement_chef, '{M}', '80'), 'role_b', 'chef',
      'etat', $q$select count(*)::text from operations_caisse where dossier_id = '{D}' and retire_le is null$q$,
      'bloque', true, 'issue', 'refus:La caisse serait négative le 11/03/2026', 'attendu', '1', 'genre', 'controle'),
    jsonb_build_object('n', 'd. « Corriger » un paiement en espèces (le cabinet) pendant la saisie du mois (le praticien) : B attend A, puis est refusé ; la caisse tient',
      'semis', caisse_100 || replace(replace(replace(piece, '{X}', '{P1}'), '{M}', '60'), '{J}', '2026-03-01')
               || $q$set local role authenticated; select set_config('request.jwt.claims', '{"sub":"bd6bd047-0ef0-4c9d-a319-1b642aaf2162","role":"authenticated"}', true);
                  select regler_piece_par_la_caisse('{D}', '{P1}', '2026-03-05', -30); reset role;$q$,
      'a', $q$select (remplacer_paiement_par_la_caisse('{D}', (select o.id from operations_caisse o where o.dossier_id = '{D}' and o.genre = 'paiement'), '2026-03-05', -60)).montant::text$q$, 'role_a', 'chef',
      'b', replace(prelevement_client, '{M}', '50'), 'role_b', 'client',
      'etat', $q$select sum(montant)::text from operations_caisse where dossier_id = '{D}' and retire_le is null$q$,
      'bloque', true, 'issue', 'refus:La caisse serait négative le 10/03/2026', 'attendu', '-60', 'genre', 'controle'),
    jsonb_build_object('n', 'e. le même relevé importé de deux sessions : B attend A au seul contrôle (l''unique (dossier_id, source_fichier)), puis l''écrase — six mouvements, un contrôle',
      'semis', '',
      'a', releve, 'role_a', 'chef', 'b', releve, 'role_b', 'chef',
      'etat', $q$select (select count(*) from lignes_bancaires where dossier_id = '{D}') || '/' || (select count(*) from controles_releves_bancaires where dossier_id = '{D}')$q$,
      'bloque', true, 'issue', 'ok:3+1', 'attendu', '6/1', 'genre', 'controle'),
    jsonb_build_object('n', 'f. deux « Générer » de la même pièce rapprochée : rien n''attend, quatre lignes du brouillon au lieu de deux — le préalable concordance',
      'semis', replace(replace(replace(piece, '{X}', '{P1}'), '{M}', '40'), '{J}', '2026-03-01')
               || replace(replace(replace(mouvement, '{X}', '{L1}'), '{M}', '-40'), '{J}', '2026-03-05')
               || $q$update lignes_bancaires set statut = 'rapprochee', piece_id = '{P1}' where id = '{L1}';$q$,
      'a', generer, 'role_a', 'chef', 'b', generer, 'role_b', 'chef',
      'etat', $q$select count(*)::text from ecritures_brouillon where piece_id = '{P1}'$q$,
      'bloque', false, 'issue', 'ok:2', 'attendu', '4', 'genre', 'controle'),
    jsonb_build_object('n', 'g. la validation de 2025 pendant « Associer » d''un mouvement de 2025 : elle attend (cle_validation, partagé par garder_mouvement_valide), puis ne le voit plus à traiter',
      'semis', replace(replace(replace(piece, '{X}', '{P1}'), '{M}', '40'), '{J}', '2025-03-01')
               || replace(replace(replace(mouvement, '{X}', '{L1}'), '{M}', '-40'), '{J}', '2025-03-05'),
      'a', replace(replace(associer, '{L}', '{L1}'), '{P}', '{P1}'), 'role_a', 'chef',
      'b', $q$select valider_exercice('{D}', 2025, null, null, null)::text$q$, 'role_b', 'chef',
      'etat', $q$select statut from lignes_bancaires where id = '{L1}'$q$,
      'bloque', true, 'issue', 'refus:La 2035 à valider manque.', 'attendu', 'rapprochee', 'genre', 'controle'),
    jsonb_build_object('n', 'g2. une saisie de caisse du praticien pendant la validation (son verrou exclusif cle_validation, pris par le propriétaire) : la saisie attend',
      'semis', caisse_100,
      'a', $q$select pg_advisory_xact_lock(public.cle_validation('{D}'))::text$q$, 'role_a', 'proprio',
      'b', replace(prelevement_client, '{M}', '10'), 'role_b', 'client',
      'etat', $q$select count(*)::text from operations_caisse where dossier_id = '{D}'$q$,
      'bloque', true, 'issue', 'ok:1', 'attendu', '1', 'genre', 'controle'),
    jsonb_build_object('n', 'h. deux rapprochements d''une même échéance de cotisation, deux mouvements : B attend A (l''échéance for update), puis est refusé ; un seul mouvement la cite',
      'semis', replace(replace(replace(mouvement, '{X}', '{L1}'), '{M}', '-50'), '{J}', '2026-03-05') || replace(replace(replace(mouvement, '{X}', '{L2}'), '{M}', '-50'), '{J}', '2026-03-06')
               || $q$insert into cotisations_declarees (id, dossier_id, echeance, montant_appele) values ('{C1}', '{D}', '2026-03-05', 50);$q$,
      'a', replace(replace(cotisation, '{L}', '{L1}'), '{C}', '{C1}'), 'role_a', 'chef',
      'b', replace(replace(cotisation, '{L}', '{L2}'), '{C}', '{C1}'), 'role_b', 'chef',
      'etat', $q$select count(*) || '/' || (select count(*) from ecritures_brouillon where dossier_id = '{D}') from lignes_bancaires where cotisation_id = '{C1}'$q$,
      'bloque', true, 'issue', 'refus:Cette échéance est déjà rapprochée', 'attendu', '1/2', 'genre', 'controle'),
    jsonb_build_object('n', 'h2. deux échéances sur le même mouvement : B attend A (le mouvement for update), puis REMPLACE l''échéance de A, son écriture réécrite — la dernière l''emporte, une seule',
      'semis', replace(replace(replace(mouvement, '{X}', '{L1}'), '{M}', '-50'), '{J}', '2026-03-05')
               || $q$insert into cotisations_declarees (id, dossier_id, echeance, montant_appele) values ('{C1}', '{D}', '2026-03-05', 50), ('{C2}', '{D}', '2026-03-05', 50);$q$,
      'a', replace(replace(cotisation, '{L}', '{L1}'), '{C}', '{C1}'), 'role_a', 'chef',
      'b', replace(replace(cotisation, '{L}', '{L1}'), '{C}', '{C2}'), 'role_b', 'chef',
      'etat', $q$select (cotisation_id = '{C1}')::text || '/' || (select count(*) from ecritures_brouillon where dossier_id = '{D}') from lignes_bancaires where id = '{L1}'$q$,
      'bloque', true, 'issue', 'ok:2', 'attendu', 'false/2', 'genre', 'controle'),
    jsonb_build_object('n', 'i. « Associer » pendant un règlement groupé du même mouvement : B attend A (for update du mouvement), puis aucune ligne',
      'semis', replace(replace(replace(piece, '{X}', '{P1}'), '{M}', '60'), '{J}', '2026-03-01') || replace(replace(replace(piece, '{X}', '{P2}'), '{M}', '40'), '{J}', '2026-03-01')
               || replace(replace(replace(piece, '{X}', '{P3}'), '{M}', '100'), '{J}', '2026-03-01') || replace(replace(replace(mouvement, '{X}', '{L1}'), '{M}', '-100'), '{J}', '2026-03-05'),
      'a', groupe, 'role_a', 'chef',
      'b', replace(replace(associer, '{L}', '{L1}'), '{P}', '{P3}'), 'role_b', 'chef',
      'etat', $q$select reglement_groupe::text || ':' || coalesce(piece_id::text, '') from lignes_bancaires where id = '{L1}'$q$,
      'bloque', true, 'issue', 'ok:0', 'attendu', 'true:', 'genre', 'controle'),
    jsonb_build_object('n', 'i2. le règlement groupé pendant « Associer » du même mouvement : B attend A, puis est refusé',
      'semis', replace(replace(replace(piece, '{X}', '{P1}'), '{M}', '60'), '{J}', '2026-03-01') || replace(replace(replace(piece, '{X}', '{P2}'), '{M}', '40'), '{J}', '2026-03-01')
               || replace(replace(replace(piece, '{X}', '{P3}'), '{M}', '100'), '{J}', '2026-03-01') || replace(replace(replace(mouvement, '{X}', '{L1}'), '{M}', '-100'), '{J}', '2026-03-05'),
      'a', replace(replace(associer, '{L}', '{L1}'), '{P}', '{P3}'), 'role_a', 'chef',
      'b', groupe, 'role_b', 'chef',
      'etat', $q$select reglement_groupe::text || ':' || ((piece_id = '{P3}')::text) || ':' || (select count(*) from reglements_groupes where ligne_bancaire_id = '{L1}') from lignes_bancaires where id = '{L1}'$q$,
      'bloque', true, 'issue', 'refus:Ce mouvement est rapproché', 'attendu', 'false:true:0', 'genre', 'controle'),
    jsonb_build_object('n', 'i3. le règlement groupé d''une pièce et « Associer » de la même pièce sur un autre mouvement : rien n''attend, payée deux fois — pieces-payees-en-trop',
      'semis', replace(replace(replace(piece, '{X}', '{P1}'), '{M}', '60'), '{J}', '2026-03-01') || replace(replace(replace(piece, '{X}', '{P2}'), '{M}', '40'), '{J}', '2026-03-01')
               || replace(replace(replace(mouvement, '{X}', '{L1}'), '{M}', '-100'), '{J}', '2026-03-05') || replace(replace(replace(mouvement, '{X}', '{L2}'), '{M}', '-60'), '{J}', '2026-03-06'),
      'a', groupe, 'role_a', 'chef',
      'b', replace(replace(associer, '{L}', '{L2}'), '{P}', '{P1}'), 'role_b', 'chef',
      'etat', $q$select (select count(*) from reglements_groupes where piece_id = '{P1}') || '+' || (select count(*) from lignes_bancaires where piece_id = '{P1}' and statut = 'rapprochee')$q$,
      'bloque', false, 'issue', 'ok:1', 'attendu', '1+1', 'genre', 'controle'),
    jsonb_build_object('n', 'i4. … et même sans son filtre, « Associer » pendant le règlement groupé : B attend A, puis la contrainte lignes_bancaires_un_seul_rapprochement le refuse',
      'semis', replace(replace(replace(piece, '{X}', '{P1}'), '{M}', '60'), '{J}', '2026-03-01') || replace(replace(replace(piece, '{X}', '{P2}'), '{M}', '40'), '{J}', '2026-03-01')
               || replace(replace(replace(piece, '{X}', '{P3}'), '{M}', '100'), '{J}', '2026-03-01') || replace(replace(replace(mouvement, '{X}', '{L1}'), '{M}', '-100'), '{J}', '2026-03-05'),
      'a', groupe, 'role_a', 'chef',
      'b', replace(replace(associer_mute, '{L}', '{L1}'), '{P}', '{P3}'), 'role_b', 'chef',
      'etat', $q$select reglement_groupe::text || ':' || coalesce(piece_id::text, '') from lignes_bancaires where id = '{L1}'$q$,
      'bloque', true, 'issue', 'refus:new row for relation "lignes_bancaires" violates check constraint "lignes_bancaires_un_seul_rapprochement"', 'attendu', 'true:', 'genre', 'controle'),
    jsonb_build_object('n', 'M1. a, « Associer » sans son filtre statut = non_rapprochee : B attend A, puis écrase son rapprochement',
      'semis', replace(replace(replace(piece, '{X}', '{P1}'), '{M}', '40'), '{J}', '2026-03-01') || replace(replace(replace(piece, '{X}', '{P2}'), '{M}', '40'), '{J}', '2026-03-01')
               || replace(replace(replace(mouvement, '{X}', '{L1}'), '{M}', '-40'), '{J}', '2026-03-05'),
      'a', replace(replace(associer, '{L}', '{L1}'), '{P}', '{P1}'), 'role_a', 'chef',
      'b', replace(replace(associer_mute, '{L}', '{L1}'), '{P}', '{P2}'), 'role_b', 'chef',
      'etat', $q$select statut || ':' || (piece_id = '{P1}')::text from lignes_bancaires where id = '{L1}'$q$,
      'attendu', 'rapprochee:true', 'genre', 'mutation'),
    jsonb_build_object('n', 'M2. e, le même relevé sous un autre nom de fichier (« releve_mars (1).csv ») : rien n''attend plus, deux contrôles — l''unique du nom seul faisait attendre B',
      'semis', '',
      'a', releve, 'role_a', 'chef', 'b', replace(releve, 'releve_mars.csv', 'releve_mars (1).csv'), 'role_b', 'chef',
      'etat', $q$select (select count(*) from lignes_bancaires where dossier_id = '{D}') || '/' || (select count(*) from controles_releves_bancaires where dossier_id = '{D}')$q$,
      'attendu', '6/1', 'genre', 'mutation'));

  -- Les trois sessions : le semis et le retrait (le super-utilisateur, hors de la RLS, chaque transaction validée), puis A et B.
  perform dblink_connect('crs_semis', connexion);
  perform dblink_connect('crs_a', connexion);
  perform dblink_connect('crs_b', connexion);
  perform dblink_exec(c, 'set client_min_messages = warning') from unnest(array['crs_semis', 'crs_a', 'crs_b']) c;
  select x.pid into pid_a from dblink('crs_a', 'select pg_backend_pid()') as x(pid integer);
  select x.pid into pid_b from dblink('crs_b', 'select pg_backend_pid()') as x(pid integer);
  select x.pid into pid_semis from dblink('crs_semis', 'select pg_backend_pid()') as x(pid integer);
  perform dblink_exec('crs_semis', format('delete from dossiers where id = any (%L::uuid[])', jetables));

  begin
    for sc in select * from jsonb_array_elements(scenarios) loop
      rang := rang + 1;
      rr := lpad(to_hex(rang), 2, '0');
      d := jetables[rang];
      -- Les identifiants du scénario : un chiffre de genre dans le quatrième groupe, le rang en fin.
      ids := jsonb_build_object('D', d, 'B', 'c0c0e500-0000-4000-8100-0000000000' || rr, 'P1', 'c0c0e500-0000-4000-8200-0000000000' || rr,
        'P2', 'c0c0e500-0000-4000-8300-0000000000' || rr, 'P3', 'c0c0e500-0000-4000-8400-0000000000' || rr,
        'L1', 'c0c0e500-0000-4000-8500-0000000000' || rr, 'L2', 'c0c0e500-0000-4000-8600-0000000000' || rr,
        'C1', 'c0c0e500-0000-4000-8700-0000000000' || rr, 'C2', 'c0c0e500-0000-4000-8800-0000000000' || rr);
      t := format($s$begin;
        insert into dossiers (id, nom, cabinet_id, mode_comptable, statut_tva) values ('{D}', 'ESSAI COURSES %s', %L, 'tresorerie', 'exonere');
        insert into comptes_bancaires (id, dossier_id, libelle, principal) values ('{B}', '{D}', 'Compte principal', true);
        insert into memberships (user_id, dossier_id, role, email, droit_caisse, droit_dossier) values (%L, '{D}', 'client', 'essai-courses@example.test', true, true);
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
      perform dblink_exec('crs_semis', t);

      -- La course : A écrit sans valider ; B écrit à son tour ; on regarde si B attend A ; A valide ; B finit et valide.
      perform dblink_exec(c, 'begin') from unnest(array['crs_a', 'crs_b']) c;
      if sc->>'role_a' <> 'proprio' then
        perform dblink_exec('crs_a', 'set local role authenticated');
        perform x.v from dblink('crs_a', format('select set_config(%L, %L, true)', 'request.jwt.claims',
          json_build_object('sub', case sc->>'role_a' when 'chef' then chef else client end, 'role', 'authenticated')::text)) as x(v text);
      end if;
      perform dblink_exec('crs_b', 'set local role authenticated');
      perform x.v from dblink('crs_b', format('select set_config(%L, %L, true)', 'request.jwt.claims',
        json_build_object('sub', case sc->>'role_b' when 'chef' then chef else client end, 'role', 'authenticated')::text)) as x(v text);
      res_a := null;
      erreur_a := null;
      begin
        select x.r into res_a from dblink('crs_a', sql_a) as x(r text);
      exception when others then
        get stacked diagnostics erreur_a = message_text;
      end;
      perform dblink_send_query('crs_b', sql_b);
      bloque := false;
      bloqueurs := null;
      for i in 1 .. 200 loop
        select string_agg(b::text, ',') into bloqueurs from unnest(pg_blocking_pids(pid_b)) b;
        if bloqueurs is not null then
          bloque := true;
          exit;
        end if;
        exit when dblink_is_busy('crs_b') = 0;
        perform pg_sleep(0.025);
      end loop;
      perform dblink_exec('crs_a', case when erreur_a is null then 'commit' else 'rollback' end);
      res_b := null;
      select x.r into res_b from dblink_get_result('crs_b', false) as x(r text);
      erreur_b := nullif(dblink_error_message('crs_b'), 'OK');
      perform x.r from dblink_get_result('crs_b', false) as x(r text);
      erreur_commit_b := null;
      if erreur_b is null then
        begin
          perform dblink_exec('crs_b', 'commit');
        exception when others then
          get stacked diagnostics erreur_commit_b = message_text;
          begin perform dblink_exec('crs_b', 'rollback'); exception when others then null; end;
        end;
      else
        perform dblink_exec('crs_b', 'rollback');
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

    -- ══ b4. « Générer » arrêté entre ses deux lignes, pendant le paiement par la caisse de sa pièce (hors de la boucle) ══
    -- A (le chef) envoie « Générer » : la première ligne s'insère — la garde des règlements d'une pièce reprise pose sur la
    -- pièce un `for key share`, tenu jusqu'à la fin de A — et la seconde attend la porte, que la session du semis tient. B (le
    -- praticien) paie la même pièce par la caisse : `cle_validation` partagé, `jd.caisse`, puis la pièce. La porte s'ouvre : la
    -- seconde ligne, la contrepartie d'un paiement de caisse, demande `jd.caisse` (`garder_ecriture_de_caisse`). Établi : A
    -- s'arrête à la porte en tenant la pièce (un `for update nowait` du semis s'y heurte) ; B n'attend pas A — son verrou de la
    -- pièce ne heurte pas un verrou de clé —, A attend B, puis passe : deux lignes, deux paiements. Un verrou qui heurterait le
    -- `for key share` (`for update`) ferait attendre B sur A, puis A sur B : 40P01, l'une des deux perdue.
    rang := rang + 1;
    rr := lpad(to_hex(rang), 2, '0');
    d := jetables[rang];
    ids := jsonb_build_object('D', d, 'B', 'c0c0e500-0000-4000-8100-0000000000' || rr, 'P1', 'c0c0e500-0000-4000-8200-0000000000' || rr);
    t := format($s$begin;
      insert into dossiers (id, nom, cabinet_id, mode_comptable, statut_tva) values ('{D}', 'ESSAI COURSES %s', %L, 'tresorerie', 'exonere');
      insert into comptes_bancaires (id, dossier_id, libelle, principal) values ('{B}', '{D}', 'Compte principal', true);
      insert into memberships (user_id, dossier_id, role, email, droit_caisse, droit_dossier) values (%L, '{D}', 'client', 'essai-courses@example.test', true, true);
      %s
      %s
      set local role authenticated;
      select set_config('request.jwt.claims', '{"sub":"bd6bd047-0ef0-4c9d-a319-1b642aaf2162","role":"authenticated"}', true);
      select regler_piece_par_la_caisse('{D}', '{P1}', '2026-03-05', -30);
      reset role;
      commit;$s$, rr, cabinet, client, caisse_100, replace(replace(replace(piece, '{X}', '{P1}'), '{M}', '60'), '{J}', '2026-03-01'));
    for k, val in select * from jsonb_each_text(ids) loop
      t := replace(t, '{' || k || '}', val);
    end loop;
    perform dblink_exec('crs_semis', t);
    select o.id into operation_1 from operations_caisse o where o.dossier_id = d::uuid and o.genre = 'paiement';
    porte := hashtextextended('essai_courses:porte:' || d, 0);
    sql_a := replace(replace(replace(replace(generer_par_la_caisse, '{D}', d), '{P1}', ids->>'P1'), '{O1}', operation_1::text), '{K}', porte::text);
    sql_b := replace(replace($q$select (regler_piece_par_la_caisse('{D}', '{P1}', '2026-03-06', -30)).genre$q$, '{D}', d), '{P1}', ids->>'P1');
    detail := replace($q$select (select count(*) from ecritures_brouillon where piece_id = '{P1}') || '+' || (select count(*) from operations_caisse where piece_id = '{P1}' and retire_le is null)$q$,
      '{P1}', ids->>'P1');
    perform x.v from dblink('crs_semis', format('select pg_advisory_lock(%s)::text', porte)) as x(v text);
    perform dblink_exec(c, 'begin') from unnest(array['crs_a', 'crs_b']) c;
    perform dblink_exec('crs_a', 'set local role authenticated');
    perform x.v from dblink('crs_a', format('select set_config(%L, %L, true)', 'request.jwt.claims',
      json_build_object('sub', chef, 'role', 'authenticated')::text)) as x(v text);
    perform dblink_exec('crs_b', 'set local role authenticated');
    perform x.v from dblink('crs_b', format('select set_config(%L, %L, true)', 'request.jwt.claims',
      json_build_object('sub', client, 'role', 'authenticated')::text)) as x(v text);
    -- A, jusqu'à la porte.
    perform dblink_send_query('crs_a', sql_a);
    a_a_la_porte := false;
    for i in 1 .. 200 loop
      if pid_semis = any (pg_blocking_pids(pid_a)) then
        a_a_la_porte := true;
        exit;
      end if;
      exit when dblink_is_busy('crs_a') = 0;
      perform pg_sleep(0.025);
    end loop;
    -- La première ligne tient la pièce : un `for update nowait` s'y heurte (55P03).
    ok := false;
    begin
      perform x.v from dblink('crs_semis', format('select 1::text from pieces where id = %L for update nowait', ids->>'P1')) as x(v text);
    exception when lock_not_available then
      ok := true;
    end;
    -- B, le paiement par la caisse de la même pièce.
    perform dblink_send_query('crs_b', sql_b);
    bloque := false;
    bloqueurs := null;
    for i in 1 .. 80 loop
      select string_agg(b::text, ',') into bloqueurs from unnest(pg_blocking_pids(pid_b)) b;
      if bloqueurs is not null then
        bloque := true;
        exit;
      end if;
      exit when dblink_is_busy('crs_b') = 0;
      perform pg_sleep(0.025);
    end loop;
    -- La porte s'ouvre ; chacune finit, et se valide dès qu'elle a fini.
    perform x.v from dblink('crs_semis', format('select pg_advisory_unlock(%s)::text', porte)) as x(v text);
    res_a := null;
    erreur_a := null;
    res_b := null;
    erreur_b := null;
    erreur_commit_b := null;
    fini_a := false;
    fini_b := false;
    for i in 1 .. 400 loop
      if not fini_b and dblink_is_busy('crs_b') = 0 then
        select x.r into res_b from dblink_get_result('crs_b', false) as x(r text);
        erreur_b := nullif(dblink_error_message('crs_b'), 'OK');
        perform x.r from dblink_get_result('crs_b', false) as x(r text);
        if erreur_b is null then
          begin
            perform dblink_exec('crs_b', 'commit');
          exception when others then
            get stacked diagnostics erreur_commit_b = message_text;
            begin perform dblink_exec('crs_b', 'rollback'); exception when others then null; end;
          end;
        else
          perform dblink_exec('crs_b', 'rollback');
        end if;
        fini_b := true;
      end if;
      if not fini_a and dblink_is_busy('crs_a') = 0 then
        select x.r into res_a from dblink_get_result('crs_a', false) as x(r text);
        erreur_a := nullif(dblink_error_message('crs_a'), 'OK');
        perform x.r from dblink_get_result('crs_a', false) as x(r text);
        perform dblink_exec('crs_a', case when erreur_a is null then 'commit' else 'rollback' end);
        fini_a := true;
      end if;
      exit when fini_a and fini_b;
      perform pg_sleep(0.025);
    end loop;
    if not (fini_a and fini_b) then
      raise exception 'b4 : les deux sessions n''ont pas fini en dix secondes';
    end if;
    execute detail into etat;
    issue_b := case when erreur_b is not null then 'refus:' || split_part(regexp_replace(erreur_b, '^ERROR:\s+', ''), chr(10), 1)
                    when erreur_commit_b is not null then 'refus:' || split_part(regexp_replace(erreur_commit_b, '^ERROR:\s+', ''), chr(10), 1)
                    else 'ok:' || coalesce(res_b, '') end;
    detail := format('A %s ; la pièce %s ; B %s ; A %s ; B %s ; état %s',
      case when a_a_la_porte then 'arrêté à la porte' else 'NE S''EST PAS ARRÊTÉ À LA PORTE' end,
      case when ok then 'tenue par A' else 'LIBRE' end,
      case when bloque then 'a attendu A' || case when bloqueurs = pid_a::text then '' else ' (' || bloqueurs || ')' end else 'n''a rien attendu' end,
      coalesce('ok:' || res_a, 'refus:' || split_part(regexp_replace(erreur_a, '^ERROR:\s+', ''), chr(10), 1)), issue_b, coalesce(etat, '(aucune ligne)'));
    verdicts := verdicts || jsonb_build_object('controle',
      'b4. « Générer » (le cabinet, une insertion) arrêté entre la ligne de la pièce et la contrepartie de son paiement de caisse, pendant le paiement par la caisse de la même pièce (le praticien) : aucun interblocage — B n''attend pas A, A attend jd.caisse puis passe ; deux lignes, deux paiements',
      'ok', a_a_la_porte and ok and not bloque and erreur_a is null and res_a = '2' and issue_b = 'ok:paiement' and etat = '2+2',
      'observe', detail, 'morsure', '');
  exception when others then
    -- Une partie interrompue : les sessions remises au repos, les dossiers jetables retirés, puis l'erreur redite.
    get stacked diagnostics erreur_b = message_text;
    begin
      if dblink_is_busy('crs_b') = 1 then
        perform dblink_cancel_query('crs_b');
      end if;
      perform x.r from dblink_get_result('crs_b', false) as x(r text);
      perform x.r from dblink_get_result('crs_b', false) as x(r text);
    exception when others then null;
    end;
    -- A aussi (b4 l'envoie sans l'attendre), puis la porte de b4 ouverte.
    begin
      if dblink_is_busy('crs_a') = 1 then
        perform dblink_cancel_query('crs_a');
      end if;
      perform x.r from dblink_get_result('crs_a', false) as x(r text);
      perform x.r from dblink_get_result('crs_a', false) as x(r text);
    exception when others then null;
    end;
    begin perform x.v from dblink('crs_semis', 'select pg_advisory_unlock_all()::text') as x(v text); exception when others then null; end;
    begin perform dblink_exec('crs_b', 'rollback'); exception when others then null; end;
    begin perform dblink_exec('crs_a', 'rollback'); exception when others then null; end;
    begin perform dblink_exec('crs_semis', 'rollback'); exception when others then null; end;
    perform dblink_exec('crs_semis', format('delete from dossiers where id = any (%L::uuid[])', jetables));
    perform dblink_disconnect(c) from unnest(array['crs_semis', 'crs_a', 'crs_b']) c;
    raise exception 'ESSAI_INTERROMPU : % — les dossiers jetables sont retirés.', erreur_b;
  end;

  -- ══ 99. Le retrait des dossiers jetables (la cascade), et rien n'est resté ══
  perform dblink_exec('crs_semis', format('delete from dossiers where id = any (%L::uuid[])', jetables));
  select concat_ws('/', (select count(*) from dossiers where id = any (jetables::uuid[])),
      (select count(*) from comptes_bancaires where dossier_id = any (jetables::uuid[])),
      (select count(*) from memberships where dossier_id = any (jetables::uuid[])),
      (select count(*) from pieces where dossier_id = any (jetables::uuid[])),
      (select count(*) from lignes_bancaires where dossier_id = any (jetables::uuid[])),
      (select count(*) from controles_releves_bancaires where dossier_id = any (jetables::uuid[])),
      (select count(*) from operations_caisse where dossier_id = any (jetables::uuid[])),
      (select count(*) from cotisations_declarees where dossier_id = any (jetables::uuid[])),
      (select count(*) from reglements_groupes where dossier_id = any (jetables::uuid[])),
      (select count(*) from a_nouveaux where dossier_id = any (jetables::uuid[])),
      (select count(*) from ecritures_brouillon where dossier_id = any (jetables::uuid[])))
    into restes;
  verdicts := verdicts || jsonb_build_object('controle', '99. rien n''est resté des dossiers jetables',
    'observe', restes, 'ok', restes = '0/0/0/0/0/0/0/0/0/0/0', 'morsure', '');
  perform dblink_disconnect(c) from unnest(array['crs_semis', 'crs_a', 'crs_b']) c;
  verdicts := verdicts || jsonb_build_object('controle', format('COURSES À DEUX SESSIONS : %s contrôles · %s en faute · %s mutations sur %s mordent',
      (select count(*) from jsonb_array_elements(verdicts) v where not (v->>'controle' like 'M%')),
      (select count(*) from jsonb_array_elements(verdicts) v where not (v->>'controle' like 'M%') and not (v->>'ok')::boolean),
      nb_mordent, nb_mutations),
    'ok', nb_mordent = 2 and nb_mutations = 2
      and not exists (select 1 from jsonb_array_elements(verdicts) v where not (v->>'controle' like 'M%') and not (v->>'ok')::boolean),
    'observe', '', 'morsure', '');
  perform set_config('essai.courses', verdicts::text, true);
end $essai$;

select x.controle, x.ok, x.observe, x.morsure
from jsonb_to_recordset(current_setting('essai.courses')::jsonb) as x(controle text, ok boolean, observe text, morsure text);
rollback;
