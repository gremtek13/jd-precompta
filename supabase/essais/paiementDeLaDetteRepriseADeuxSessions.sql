-- LE PAIEMENT DE LA DETTE REPRISE, À DEUX SESSIONS (BIENREPRIS-Q1 (C), la n° 131 `paiement_de_la_dette_reprise`, en production depuis le 29/12/2026, 344 ; la
-- relecture adverse du 25/12/2026) — SUR UNE RÉPLIQUE SEULEMENT, par psql (`-f`, sans `-1` : le fichier ouvre et ANNULE sa propre
-- transaction, et trois sessions de plus, par dblink, sèment, écrivent, valident et retirent des dossiers jetables). Ce que
-- paiementDeLaDetteReprise.sql ne joue pas : deux comptes du cabinet qui écrivent en même temps, chacun sous la RLS du chef du
-- cabinet de `test` (`authenticated`, ses claims), par `ecrire_paiement_de_la_dette_reprise` telle que l'application l'appelle, par
-- la validation, et par une mise à jour de la balance reprise. Le moteur est celui de coursesADeuxSessions.sql, tel quel : A fait son
-- geste sans valider, B fait le sien, on regarde si B attend A (`pg_blocking_pids`), A valide, B finit et valide ; puis l'état est lu.
-- Un contrôle est JUSTE quand ce qui est observé est ce qui est établi ici — l'attente, l'issue de B, l'état — : un changement de la
-- base le fait passer EN FAUTE, et c'est voulu. À rejouer après toute migration qui touche cette fonction, le filet des
-- rapprochements (`garder_rapprochements_des_pieces_a_la_validation`), `valider_exercice` ou les gardes de `a_nouveaux`.
--
-- CHAQUE SCÉNARIO se joue sur un dossier jetable à lui (préfixe `131d0e00-0000-4000-8`, du cabinet de `test`, en trésorerie, son
-- compte principal sans 512 propre) : la facture d'un mobilier de 1 200 € du 15/12/2024 et son bien, et celle d'un autre de 800 € du
-- 10/12/2024 et le sien, acquis avant l'ouverture ; la balance reprise du 01/01/2025 (512000 D 3 000, 404000 C la dette, 108000 C
-- le reste) ; des mouvements de 2025 rapprochés de ces factures.
--   P1. deux paiements de la même facture, deux mouvements (800 € et 800 €, la dette 1 200 €) : B attend A (`jd.dette_reprise`), puis
--       la borne le refuse — un seul paiement.
--   P2. deux paiements de deux biens repris, une dette commune (1 200 € et 1 000 €, la dette 2 000 €) : B attend A, puis est refusé.
--   P3. le même mouvement deux fois (deux clics) : B attend A (le mouvement `for update`), puis remplace l'écriture — deux lignes.
--   P4. un paiement, puis le remboursement d'une part sur un autre mouvement : B attend A, puis passe — il voit le paiement de A.
--   P5. un paiement pendant la validation de 2025 qui a lu le brouillon avant lui : la validation attend (son verrou exclusif contre le
--       partagé du geste), puis se refuse — sa numérotation ne couvre pas les deux lignes neuves ; jamais un exercice figé sans elles.
--   P6. la validation de 2025, le paiement déjà écrit, puis sa réécriture : B attend A, puis l'exercice validé la refuse — la garde
--       du brouillon, au retrait des lignes : la vérification d'une écriture validée, que la fonction fait avant les verrous, a lu
--       avant la validation.
--   P7. la balance reprise baissée (la dette de 1 200 € à 600 €) pendant un paiement de 1 200 € : rien n'attend (le verrou partagé de
--       la validation, des deux côtés), le paiement lit la dette d'avant et passe — 1 200 € payés sur 600 € repris ; la validation qui
--       suit le retient (le filet, sa borne).
--   P8. … dans l'autre ordre : le paiement, puis la balance baissée : rien n'attend, le même état, la validation qui suit le retient.
--   M1. UNE MUTATION qui doit mordre : P1 par une copie de la fonction sans le verrou `jd.dette_reprise` (dans un schéma jetable, que
--       la session de semis pose et retire) — B n'attend plus, les deux passent : 1 600 € payés sur 1 200 €.
--   99. RIEN N'EST RESTÉ des dossiers jetables (la cascade), ni du schéma de la mutation ; ceux qu'une partie interrompue aurait
--       laissés, la session de semis les retire d'abord, et une erreur en cours de partie les retire avant d'être redite
--       (ESSAI_INTERROMPU).
-- Sans la migration, une ligne dit que l'essai attend, et rien d'autre. Il refuse de se jouer sans le rôle `proprietaire`, que toute
-- réplique porte, ou sans l'extension dblink parmi celles que le serveur offre ; il la crée dans un schéma à lui, dans sa propre
-- transaction, annulée à la fin. Le bilan : `DETTE REPRISE À DEUX SESSIONS : n contrôles · f en faute · m mutations sur 1 mordent`.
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
create schema essai_dette_deux;
create extension dblink schema essai_dette_deux;
set local search_path = public, essai_dette_deux;

do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  fonction constant text := 'public.ecrire_paiement_de_la_dette_reprise(uuid, jsonb)';
  -- Le verrou que la mutation retire, au caractère près.
  verrou constant text := 'perform pg_advisory_xact_lock(hashtextextended(''jd.dette_reprise:'' || v_ligne.dossier_id::text, 0));';
  -- Le semis d'un scénario : la facture et le bien de chacun des deux mobiliers, la balance reprise (la dette en {DETTE}).
  semis_commun constant text := $q$
    select set_config('session_replication_role', 'replica', true);
    insert into natures_immobilisation (id, dossier_id, libelle, duree_annees_defaut, ordre, compte_immobilisation)
      values ('{N}', '{D}', 'ESSAI DETTE A DEUX', 3, 1, '218300');
    select set_config('session_replication_role', 'origin', true);
    insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, date_piece, montant_ttc, montant_ht, montant_tva, tiers)
      values ('{P1}', '{D}', '{D}/essai-dette-{P1}.pdf', 'essai-dette.pdf', 'achat', 'validee', '2024-12-15', 1200, 1200, 0, 'ESSAI DETTE A DEUX'),
             ('{P2}', '{D}', '{D}/essai-dette-{P2}.pdf', 'essai-dette-2.pdf', 'achat', 'validee', '2024-12-10', 800, 800, 0, 'ESSAI DETTE A DEUX');
    select set_config('session_replication_role', 'replica', true);
    insert into immobilisations (id, dossier_id, piece_id, nature_id, libelle, date_acquisition, valeur, duree_annees)
      values ('{I1}', '{D}', '{P1}', '{N}', 'ESSAI DETTE A DEUX', '2024-12-15', 1200, 3),
             ('{I2}', '{D}', '{P2}', '{N}', 'ESSAI DETTE A DEUX 2', '2024-12-10', 800, 3);
    select set_config('session_replication_role', 'origin', true);
    insert into a_nouveaux (dossier_id, date, compte, libelle, sens, montant, source_nom, source_empreinte)
      values ('{D}', '2025-01-01', '512000', 'Banque', 'debit', 3000, 'essai-dette.csv', repeat('a', 64)),
             ('{D}', '2025-01-01', '404000', 'Fournisseurs d''immobilisations', 'credit', {DETTE}, 'essai-dette.csv', repeat('a', 64)),
             ('{D}', '2025-01-01', '108000', 'Exploitant', 'credit', 3000 - {DETTE}, 'essai-dette.csv', repeat('a', 64));$q$;
  mouvement constant text := $q$insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, piece_id)
    values ('{X}', '{D}', '{B}', '{J}', 'ESSAI DETTE A DEUX', {M}, 'rapprochee', '{P}');$q$;
  -- Le geste tel que l'application l'envoie (lib/paiementDeLaDetteReprise.ts) : la banque dans le sens du mouvement, la dette en face.
  payer constant text := $q$select {F}('{L}', '[{"compte":"512000","sens":"{SB}","montant":{M},"libelle":"ESSAI DETTE A DEUX"},{"compte":"404000","sens":"{SD}","montant":{M},"libelle":"ESSAI DETTE A DEUX"}]'::jsonb)::text$q$;
  -- Un paiement écrit dans le semis, sous le chef du cabinet.
  paye_au_semis constant text := $q$set local role authenticated; select set_config('request.jwt.claims', '{"sub":"bd6bd047-0ef0-4c9d-a319-1b642aaf2162","role":"authenticated"}', true);
    select public.ecrire_paiement_de_la_dette_reprise('{L1}', '[{"compte":"512000","sens":"credit","montant":1200,"libelle":"ESSAI DETTE A DEUX"},{"compte":"404000","sens":"debit","montant":1200,"libelle":"ESSAI DETTE A DEUX"}]'::jsonb);
    reset role;$q$;
  -- La validation de 2025 telle que l'application l'envoie : la numérotation des lignes qu'elle a LUES, avant l'appel.
  valider constant text := $q$select valider_exercice('{D}', 2025,
      (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'journal', 'OD', 'numero', x.n, 'piece_ref', 'P' || x.n,
              'piece_date', x.date, 'compte_lib', 'Compte ' || x.compte)), '[]'::jsonb)
         from (select e.id, e.date, e.compte, dense_rank() over (order by e.date, e.piece_id, e.ligne_bancaire_id) as n
                 from ecritures_brouillon e where e.dossier_id = '{D}' and e.date between '2025-01-01' and '2025-12-31') x),
      (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'compte_lib', 'Compte ' || a.compte, 'ecriture_lib', 'Reprise')), '[]'::jsonb)
         from a_nouveaux a where a.dossier_id = '{D}' and a.date between '2025-01-01' and '2025-12-31'),
      '{}'::jsonb)::text$q$;
  -- La dette reprise baissée à 600 € (la balance corrigée) : le 404000 et le 108000 qui l'équilibre, d'une instruction.
  baisser constant text := $q$with u as (update a_nouveaux set montant = case when compte = '404000' then 600 else 2400 end
      where dossier_id = '{D}' and compte in ('404000', '108000') returning 1) select count(*)::text from u$q$;
  -- L'état que lit la fin d'un scénario : le nombre des lignes des paiements, et ce qu'elles paient de la dette au 404000.
  etat_paiements constant text := $q$select count(*) || '/' || to_char(coalesce(sum(case when compte = '404000' then case when sens = 'debit' then montant else -montant end end), 0), 'FM9999990.00')
      from ecritures_brouillon where dossier_id = '{D}' and ligne_bancaire_id is not null$q$;
  connexion text := format('host=%s port=%s dbname=%s user=%s application_name=essai_dette_deux',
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
  sql_apres text;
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
  issue_apres text;
  etat text;
  detail text;
  ok boolean;
  mord boolean;
  rang integer := 0;
  restes text;
  verdicts jsonb := '[]'::jsonb;
  nb_mutations integer := 0;
  nb_mordent integer := 0;
  mutee text;
  -- Le retrait, sous les claims du chef d'essai, super-administrateur : la garde du départ d'un dossier laisse partir sans paquet
  -- d'archive un dossier qui porte un exercice validé (P6) ; le semis, super-utilisateur, reste hors de la RLS.
  retrait text;
begin
  if to_regprocedure(fonction) is null then
    perform set_config('essai.dette_deux', jsonb_build_array(jsonb_build_object('controle',
      '0. EN ATTENTE de la migration paiement_de_la_dette_reprise (BIENREPRIS-Q1, n° 131)', 'ok', true,
      'observe', 'absente : l''essai se joue dès qu''elle est en base', 'morsure', ''))::text, true);
    return;
  end if;
  if cabinet is null or not exists (select 1 from auth.users where id = chef::uuid) then
    raise exception 'ESSAI_IMPOSSIBLE : le dossier test ou son chef de cabinet manque à cette réplique : rien n''est écrit.';
  end if;
  if strpos(pg_get_functiondef(to_regprocedure(fonction)), verrou) = 0 then
    raise exception 'ESSAI_SANS_ANCRE : la fonction ne porte plus le verrou % ; la mutation M1 ne se pose pas.', verrou;
  end if;
  for i in 1 .. 12 loop
    jetables := jetables || ('131d0e00-0000-4000-8000-0000000000' || lpad(to_hex(i), 2, '0'));
  end loop;
  retrait := format('begin; select set_config(%L, %L, true); delete from dossiers where id = any (%L::uuid[]); commit;', 'request.jwt.claims',
    json_build_object('sub', chef, 'role', 'authenticated')::text, jetables);
  mutee := replace(replace(pg_get_functiondef(to_regprocedure(fonction)),
    'FUNCTION public.ecrire_paiement_de_la_dette_reprise(', 'FUNCTION essai_dette_131_mutee.ecrire_paiement_de_la_dette_reprise('), verrou, '');

  scenarios := jsonb_build_array(
    jsonb_build_object('n', 'P1. deux paiements de la même facture, deux mouvements (800 € et 800 €, la dette 1 200 €) : B attend A (jd.dette_reprise), puis la borne le refuse — un seul paiement',
      'dette', '1200', 'semis', replace(replace(replace(replace(mouvement, '{X}', '{L1}'), '{J}', '2025-01-20'), '{M}', '-800'), '{P}', '{P1}')
               || replace(replace(replace(replace(mouvement, '{X}', '{L2}'), '{J}', '2025-02-20'), '{M}', '-800'), '{P}', '{P1}'),
      'a', replace(replace(replace(replace(replace(payer, '{F}', 'public.ecrire_paiement_de_la_dette_reprise'), '{L}', '{L1}'), '{M}', '800'), '{SB}', 'credit'), '{SD}', 'debit'),
      'b', replace(replace(replace(replace(replace(payer, '{F}', 'public.ecrire_paiement_de_la_dette_reprise'), '{L}', '{L2}'), '{M}', '800'), '{SB}', 'credit'), '{SD}', 'debit'),
      'etat', etat_paiements, 'bloque', true,
      'issue', 'refus:Ce paiement dépasserait la dette reprise au compte 404000 : 1200,00 € repris, dont 800,00 € déjà payés depuis l''ouverture.',
      'attendu', '2/800.00', 'genre', 'controle'),
    jsonb_build_object('n', 'P2. deux paiements de deux biens repris, une dette commune (1 200 € et 1 000 €, la dette 2 000 €) : B attend A, puis est refusé',
      'dette', '2000', 'semis', replace(replace(replace(replace(mouvement, '{X}', '{L1}'), '{J}', '2025-01-20'), '{M}', '-1200'), '{P}', '{P1}')
               || replace(replace(replace(replace(mouvement, '{X}', '{L2}'), '{J}', '2025-02-20'), '{M}', '-1000'), '{P}', '{P2}'),
      'a', replace(replace(replace(replace(replace(payer, '{F}', 'public.ecrire_paiement_de_la_dette_reprise'), '{L}', '{L1}'), '{M}', '1200'), '{SB}', 'credit'), '{SD}', 'debit'),
      'b', replace(replace(replace(replace(replace(payer, '{F}', 'public.ecrire_paiement_de_la_dette_reprise'), '{L}', '{L2}'), '{M}', '1000'), '{SB}', 'credit'), '{SD}', 'debit'),
      'etat', etat_paiements, 'bloque', true,
      'issue', 'refus:Ce paiement dépasserait la dette reprise au compte 404000 : 2000,00 € repris, dont 1200,00 € déjà payés depuis l''ouverture.',
      'attendu', '2/1200.00', 'genre', 'controle'),
    jsonb_build_object('n', 'P3. le même mouvement deux fois (deux clics) : B attend A (le mouvement for update), puis remplace l''écriture — deux lignes',
      'dette', '1200', 'semis', replace(replace(replace(replace(mouvement, '{X}', '{L1}'), '{J}', '2025-01-20'), '{M}', '-1200'), '{P}', '{P1}'),
      'a', replace(replace(replace(replace(replace(payer, '{F}', 'public.ecrire_paiement_de_la_dette_reprise'), '{L}', '{L1}'), '{M}', '1200'), '{SB}', 'credit'), '{SD}', 'debit'),
      'b', replace(replace(replace(replace(replace(payer, '{F}', 'public.ecrire_paiement_de_la_dette_reprise'), '{L}', '{L1}'), '{M}', '1200'), '{SB}', 'credit'), '{SD}', 'debit'),
      'etat', etat_paiements, 'bloque', true, 'issue', 'ok:2', 'attendu', '2/1200.00', 'genre', 'controle'),
    jsonb_build_object('n', 'P4. un paiement, puis le remboursement d''une part sur un autre mouvement : B attend A, puis passe — il voit le paiement de A',
      'dette', '1200', 'semis', replace(replace(replace(replace(mouvement, '{X}', '{L1}'), '{J}', '2025-01-20'), '{M}', '-1200'), '{P}', '{P1}')
               || replace(replace(replace(replace(mouvement, '{X}', '{L2}'), '{J}', '2025-02-20'), '{M}', '200'), '{P}', '{P1}'),
      'a', replace(replace(replace(replace(replace(payer, '{F}', 'public.ecrire_paiement_de_la_dette_reprise'), '{L}', '{L1}'), '{M}', '1200'), '{SB}', 'credit'), '{SD}', 'debit'),
      'b', replace(replace(replace(replace(replace(payer, '{F}', 'public.ecrire_paiement_de_la_dette_reprise'), '{L}', '{L2}'), '{M}', '200'), '{SB}', 'debit'), '{SD}', 'credit'),
      'etat', etat_paiements, 'bloque', true, 'issue', 'ok:2', 'attendu', '4/1000.00', 'genre', 'controle'),
    jsonb_build_object('n', 'P5. un paiement pendant la validation de 2025 qui a lu le brouillon avant lui : la validation attend, puis se refuse (sa numérotation ne couvre pas les lignes neuves) — 2025 n''est pas figé',
      'dette', '1200', 'semis', replace(replace(replace(replace(mouvement, '{X}', '{L1}'), '{J}', '2025-01-20'), '{M}', '-1200'), '{P}', '{P1}'),
      'a', replace(replace(replace(replace(replace(payer, '{F}', 'public.ecrire_paiement_de_la_dette_reprise'), '{L}', '{L1}'), '{M}', '1200'), '{SB}', 'credit'), '{SD}', 'debit'),
      'b', valider,
      'etat', $q$select (select count(*) from exercices_valides where dossier_id = '{D}') || '+' || (select count(*) from ecritures_brouillon where dossier_id = '{D}')$q$,
      'bloque', true, 'issue', 'refus:', 'attendu', '0+2', 'genre', 'controle'),
    jsonb_build_object('n', 'P6. la validation de 2025, le paiement déjà écrit, puis sa réécriture : B attend A, puis l''exercice validé la refuse',
      'dette', '1200', 'semis', replace(replace(replace(replace(mouvement, '{X}', '{L1}'), '{J}', '2025-01-20'), '{M}', '-1200'), '{P}', '{P1}') || paye_au_semis,
      'a', valider,
      'b', replace(replace(replace(replace(replace(payer, '{F}', 'public.ecrire_paiement_de_la_dette_reprise'), '{L}', '{L1}'), '{M}', '1200'), '{SB}', 'credit'), '{SD}', 'debit'),
      'etat', $q$select (select count(*) from exercices_valides where dossier_id = '{D}') || '+' || (select count(*) from ecritures_brouillon where dossier_id = '{D}' and statut = 'validee')$q$,
      'bloque', true, 'issue', 'refus:Cette écriture est validée (exercice 2025) : elle ne se supprime plus.', 'attendu', '1+2', 'genre', 'controle'),
    jsonb_build_object('n', 'P7. la balance reprise baissée (la dette de 1 200 € à 600 €) pendant un paiement de 1 200 € : rien n''attend, le paiement lit la dette d''avant et passe — 1 200 € payés sur 600 € repris ; la validation qui suit le retient',
      'dette', '1200', 'semis', replace(replace(replace(replace(mouvement, '{X}', '{L1}'), '{J}', '2025-01-20'), '{M}', '-1200'), '{P}', '{P1}'),
      'a', baisser,
      'b', replace(replace(replace(replace(replace(payer, '{F}', 'public.ecrire_paiement_de_la_dette_reprise'), '{L}', '{L1}'), '{M}', '1200'), '{SB}', 'credit'), '{SD}', 'debit'),
      'etat', etat_paiements, 'bloque', false, 'issue', 'ok:2', 'attendu', '2/1200.00',
      'apres', valider, 'issue_apres', 'refus:L''exercice 2025 porte, au 31/12/2025, des paiements de la dette reprise', 'genre', 'controle'),
    jsonb_build_object('n', 'P8. le paiement, puis la balance baissée : rien n''attend, le même état ; la validation qui suit le retient',
      'dette', '1200', 'semis', replace(replace(replace(replace(mouvement, '{X}', '{L1}'), '{J}', '2025-01-20'), '{M}', '-1200'), '{P}', '{P1}'),
      'a', replace(replace(replace(replace(replace(payer, '{F}', 'public.ecrire_paiement_de_la_dette_reprise'), '{L}', '{L1}'), '{M}', '1200'), '{SB}', 'credit'), '{SD}', 'debit'),
      'b', baisser,
      'etat', etat_paiements, 'bloque', false, 'issue', 'ok:2', 'attendu', '2/1200.00',
      'apres', valider, 'issue_apres', 'refus:L''exercice 2025 porte, au 31/12/2025, des paiements de la dette reprise', 'genre', 'controle'),
    jsonb_build_object('n', 'M1. P1 par une copie de la fonction sans le verrou jd.dette_reprise : B n''attend plus, les deux passent — 1 600 € payés sur 1 200 €',
      'dette', '1200', 'semis', replace(replace(replace(replace(mouvement, '{X}', '{L1}'), '{J}', '2025-01-20'), '{M}', '-800'), '{P}', '{P1}')
               || replace(replace(replace(replace(mouvement, '{X}', '{L2}'), '{J}', '2025-02-20'), '{M}', '-800'), '{P}', '{P1}'),
      'a', replace(replace(replace(replace(replace(payer, '{F}', 'essai_dette_131_mutee.ecrire_paiement_de_la_dette_reprise'), '{L}', '{L1}'), '{M}', '800'), '{SB}', 'credit'), '{SD}', 'debit'),
      'b', replace(replace(replace(replace(replace(payer, '{F}', 'essai_dette_131_mutee.ecrire_paiement_de_la_dette_reprise'), '{L}', '{L2}'), '{M}', '800'), '{SB}', 'credit'), '{SD}', 'debit'),
      'etat', etat_paiements, 'attendu', '2/800.00', 'genre', 'mutation'));

  -- Les trois sessions : le semis et le retrait (le super-utilisateur, hors de la RLS, chaque transaction validée), puis A et B.
  perform dblink_connect('dd_semis', connexion);
  perform dblink_connect('dd_a', connexion);
  perform dblink_connect('dd_b', connexion);
  perform dblink_exec(c, 'set client_min_messages = warning') from unnest(array['dd_semis', 'dd_a', 'dd_b']) c;
  select x.pid into pid_a from dblink('dd_a', 'select pg_backend_pid()') as x(pid integer);
  select x.pid into pid_b from dblink('dd_b', 'select pg_backend_pid()') as x(pid integer);
  perform dblink_exec('dd_semis', retrait);
  perform dblink_exec('dd_semis', 'drop schema if exists essai_dette_131_mutee cascade');
  -- La copie mutée, posée et validée par le semis (A et B ne voient que ce qui est validé), retirée à la fin.
  perform dblink_exec('dd_semis', 'begin; create schema essai_dette_131_mutee; grant usage on schema essai_dette_131_mutee to authenticated; '
    || mutee || '; grant execute on function essai_dette_131_mutee.ecrire_paiement_de_la_dette_reprise(uuid, jsonb) to authenticated; commit;');

  begin
    for sc in select * from jsonb_array_elements(scenarios) loop
      rang := rang + 1;
      rr := lpad(to_hex(rang), 2, '0');
      d := jetables[rang];
      ids := jsonb_build_object('D', d, 'B', '131d0e00-0000-4000-8100-0000000000' || rr, 'N', '131d0e00-0000-4000-8200-0000000000' || rr,
        'P1', '131d0e00-0000-4000-8300-0000000000' || rr, 'P2', '131d0e00-0000-4000-8400-0000000000' || rr,
        'I1', '131d0e00-0000-4000-8500-0000000000' || rr, 'I2', '131d0e00-0000-4000-8600-0000000000' || rr,
        'L1', '131d0e00-0000-4000-8700-0000000000' || rr, 'L2', '131d0e00-0000-4000-8800-0000000000' || rr);
      t := format($s$begin;
        insert into dossiers (id, nom, cabinet_id, mode_comptable) values ('{D}', 'ESSAI DETTE A DEUX %s', %L, 'tresorerie');
        insert into comptes_bancaires (id, dossier_id, libelle, principal) values ('{B}', '{D}', 'Compte principal', true);
        %s
        %s
        commit;$s$, rr, cabinet, replace(semis_commun, '{DETTE}', sc->>'dette'), sc->>'semis');
      sql_a := sc->>'a';
      sql_b := sc->>'b';
      sql_apres := sc->>'apres';
      detail := sc->>'etat';
      for k, val in select * from jsonb_each_text(ids) loop
        t := replace(t, '{' || k || '}', val);
        sql_a := replace(sql_a, '{' || k || '}', val);
        sql_b := replace(sql_b, '{' || k || '}', val);
        sql_apres := replace(sql_apres, '{' || k || '}', val);
        detail := replace(detail, '{' || k || '}', val);
      end loop;
      perform dblink_exec('dd_semis', t);

      -- La course : A écrit sans valider ; B écrit à son tour ; on regarde si B attend A ; A valide ; B finit et valide.
      perform dblink_exec(c, 'begin') from unnest(array['dd_a', 'dd_b']) c;
      perform dblink_exec(c, 'set local role authenticated') from unnest(array['dd_a', 'dd_b']) c;
      perform x.v from unnest(array['dd_a', 'dd_b']) c, dblink(c, format('select set_config(%L, %L, true)', 'request.jwt.claims',
        json_build_object('sub', chef, 'role', 'authenticated')::text)) as x(v text);
      res_a := null;
      erreur_a := null;
      begin
        select x.r into res_a from dblink('dd_a', sql_a) as x(r text);
      exception when others then
        get stacked diagnostics erreur_a = message_text;
      end;
      perform dblink_send_query('dd_b', sql_b);
      bloque := false;
      bloqueurs := null;
      for i in 1 .. 200 loop
        select string_agg(b::text, ',') into bloqueurs from unnest(pg_blocking_pids(pid_b)) b;
        if bloqueurs is not null then
          bloque := true;
          exit;
        end if;
        exit when dblink_is_busy('dd_b') = 0;
        perform pg_sleep(0.025);
      end loop;
      perform dblink_exec('dd_a', case when erreur_a is null then 'commit' else 'rollback' end);
      res_b := null;
      select x.r into res_b from dblink_get_result('dd_b', false) as x(r text);
      erreur_b := nullif(dblink_error_message('dd_b'), 'OK');
      perform x.r from dblink_get_result('dd_b', false) as x(r text);
      erreur_commit_b := null;
      if erreur_b is null then
        begin
          perform dblink_exec('dd_b', 'commit');
        exception when others then
          get stacked diagnostics erreur_commit_b = message_text;
          begin perform dblink_exec('dd_b', 'rollback'); exception when others then null; end;
        end;
      else
        perform dblink_exec('dd_b', 'rollback');
      end if;
      issue_b := case when erreur_b is not null then 'refus:' || split_part(regexp_replace(erreur_b, '^ERROR:\s+', ''), chr(10), 1)
                      when erreur_commit_b is not null then 'refus:' || split_part(regexp_replace(erreur_commit_b, '^ERROR:\s+', ''), chr(10), 1)
                      else 'ok:' || coalesce(res_b, '') end;
      execute detail into etat;
      -- Ce qui suit la course, sans course : une validation de 2025, annulée quoi qu'elle rende.
      issue_apres := null;
      if sql_apres is not null then
        perform dblink_exec('dd_a', 'begin');
        perform dblink_exec('dd_a', 'set local role authenticated');
        perform x.v from dblink('dd_a', format('select set_config(%L, %L, true)', 'request.jwt.claims',
          json_build_object('sub', chef, 'role', 'authenticated')::text)) as x(v text);
        begin
          select 'ok:' || coalesce(x.r, '') into issue_apres from dblink('dd_a', sql_apres) as x(r text);
          perform dblink_exec('dd_a', 'set constraints all immediate');
        exception when others then
          get stacked diagnostics erreur_a = message_text;
          issue_apres := 'refus:' || split_part(regexp_replace(erreur_a, '^ERROR:\s+', ''), chr(10), 1);
          erreur_a := null;
        end;
        begin perform dblink_exec('dd_a', 'rollback'); exception when others then null; end;
      end if;
      detail := format('B %s ; A %s ; B %s ; état %s%s',
        case when bloque then 'a attendu A' || case when bloqueurs = pid_a::text then '' else ' (' || bloqueurs || ')' end else 'n''a rien attendu' end,
        coalesce('ok:' || res_a, 'refus:' || erreur_a), issue_b, coalesce(etat, '(aucune ligne)'),
        coalesce(' ; puis ' || issue_apres, ''));
      if sc->>'genre' = 'controle' then
        ok := erreur_a is null and bloque = (sc->>'bloque')::boolean
          and (sc->>'issue' is null or issue_b like replace(sc->>'issue', '%', '\%') || '%')
          and (sc->>'attendu' is null or etat is not distinct from sc->>'attendu')
          and (sc->>'issue_apres' is null or issue_apres like replace(sc->>'issue_apres', '%', '\%') || '%');
        verdicts := verdicts || jsonb_build_object('controle', sc->>'n', 'ok', ok, 'observe', detail, 'morsure', '');
      else
        nb_mutations := nb_mutations + 1;
        mord := etat is distinct from sc->>'attendu';
        nb_mordent := nb_mordent + mord::integer;
        verdicts := verdicts || jsonb_build_object('controle', sc->>'n', 'ok', mord, 'observe', detail,
          'morsure', case when mord then 'la mutation mord' else 'NE MORD PAS' end);
      end if;
    end loop;
  exception when others then
    -- Une partie interrompue : les sessions remises au repos, les dossiers jetables et la copie mutée retirés, puis l'erreur redite.
    get stacked diagnostics erreur_b = message_text;
    begin
      if dblink_is_busy('dd_b') = 1 then
        perform dblink_cancel_query('dd_b');
      end if;
      perform x.r from dblink_get_result('dd_b', false) as x(r text);
      perform x.r from dblink_get_result('dd_b', false) as x(r text);
    exception when others then null;
    end;
    begin perform dblink_exec('dd_b', 'rollback'); exception when others then null; end;
    begin perform dblink_exec('dd_a', 'rollback'); exception when others then null; end;
    begin perform dblink_exec('dd_semis', 'rollback'); exception when others then null; end;
    perform dblink_exec('dd_semis', retrait);
    perform dblink_exec('dd_semis', 'drop schema if exists essai_dette_131_mutee cascade');
    perform dblink_disconnect(c) from unnest(array['dd_semis', 'dd_a', 'dd_b']) c;
    raise exception 'ESSAI_INTERROMPU : % — les dossiers jetables et la copie mutée sont retirés.', erreur_b;
  end;

  -- ══ 99. Le retrait des dossiers jetables (la cascade) et de la copie mutée, et rien n'est resté ══
  perform dblink_exec('dd_semis', retrait);
  perform dblink_exec('dd_semis', 'drop schema if exists essai_dette_131_mutee cascade');
  select concat_ws('/', (select count(*) from dossiers where id = any (jetables::uuid[])),
      (select count(*) from comptes_bancaires where dossier_id = any (jetables::uuid[])),
      (select count(*) from pieces where dossier_id = any (jetables::uuid[])),
      (select count(*) from immobilisations where dossier_id = any (jetables::uuid[])),
      (select count(*) from natures_immobilisation where dossier_id = any (jetables::uuid[])),
      (select count(*) from lignes_bancaires where dossier_id = any (jetables::uuid[])),
      (select count(*) from a_nouveaux where dossier_id = any (jetables::uuid[])),
      (select count(*) from ecritures_brouillon where dossier_id = any (jetables::uuid[])),
      (select count(*) from exercices_valides where dossier_id = any (jetables::uuid[])),
      (select count(*) from pg_namespace where nspname = 'essai_dette_131_mutee'))
    into restes;
  verdicts := verdicts || jsonb_build_object('controle', '99. rien n''est resté des dossiers jetables, ni la copie mutée',
    'observe', restes, 'ok', restes = '0/0/0/0/0/0/0/0/0/0', 'morsure', '');
  perform dblink_disconnect(c) from unnest(array['dd_semis', 'dd_a', 'dd_b']) c;
  verdicts := verdicts || jsonb_build_object('controle', format('DETTE REPRISE À DEUX SESSIONS : %s contrôles · %s en faute · %s mutations sur %s mordent',
      (select count(*) from jsonb_array_elements(verdicts) v where not (v->>'controle' like 'M%')),
      (select count(*) from jsonb_array_elements(verdicts) v where not (v->>'controle' like 'M%') and not (v->>'ok')::boolean),
      nb_mordent, nb_mutations),
    'ok', nb_mordent = 1 and nb_mutations = 1
      and not exists (select 1 from jsonb_array_elements(verdicts) v where not (v->>'controle' like 'M%') and not (v->>'ok')::boolean),
    'observe', '', 'morsure', '');
  perform set_config('essai.dette_deux', verdicts::text, true);
end $essai$;

select x.controle, x.ok, x.observe, x.morsure
from jsonb_to_recordset(current_setting('essai.dette_deux')::jsonb) as x(controle text, ok boolean, observe text, morsure text);
rollback;
