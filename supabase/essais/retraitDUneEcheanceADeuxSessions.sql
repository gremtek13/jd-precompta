-- LE RETRAIT D'UNE ÉCHÉANCE, À DEUX SESSIONS (COURSES3-Q2 (A) et COURSES3-Q3 (A), la n° 215
-- `retrait_d_une_echeance_de_cotisation`, en production depuis le 29/12/2026, 352) — SUR UNE RÉPLIQUE SEULEMENT, par psql (`-f`, sans `-1` : le fichier ouvre et ANNULE sa
-- propre transaction, et trois sessions de plus, par dblink, sèment, changent, retirent et effacent des dossiers jetables). Ce que
-- retraitDUneEcheanceDeCotisation.sql ne joue pas : deux comptes du cabinet qui agissent en même temps sur une même échéance, chacun
-- sous la RLS du chef du cabinet de `test` (`authenticated`, ses claims) ; B retire par `retirer_echeance_de_cotisation` telle que
-- l'application l'appelle, la version lue et le mouvement lu pris au début de son instruction (avant que A ne valide : ce que l'écran
-- de B a lu et que sa confirmation a nommé). Le moteur est celui de reunionDesEcheancesADeuxSessions.sql : A agit sans valider, B
-- retire à son tour, on regarde si B attend A (`pg_blocking_pids`), A reprend s'il a un second geste (B en attente), A valide, B finit
-- et valide ; puis l'état est lu (la somme des échéances du dossier / leur nombre / ses mouvements rapprochés / ses écritures). Un
-- contrôle est JUSTE quand ce qui est observé est ce qui est établi ici ; un changement de la base le fait passer EN FAUTE. À rejouer
-- après toute migration qui touche cette fonction, `cotisations_declarees`, `lignes_bancaires` ou leurs gardes.
--
-- LES DÉFAUTS D'HIER. Par `supprimer_echeance_cotisation`, qui ne prend que l'identifiant (établi le 28/12/2026 sur une copie de
-- réplique à 340) : B lit l'échéance à 100 €, A la porte à 150 € ; B retire — il attend A, puis retire les 150 € sans un mot ; A validé
-- avant, de même. Par la première forme de la 215, qui ne prenait que la version lue (établi le 29/12/2026 sur une copie à 346, T4) :
-- A rapproche l'échéance du prélèvement ; B, qui avait lu « aucun mouvement ne la paie », attend A, puis la retire — rendu 1 —, le
-- prélèvement remis à traiter et son écriture retirée : 50 € en une, rien de rapproché, aucune écriture.
-- CHAQUE SCÉNARIO se joue sur un dossier jetable à lui (préfixe `c215d000-0000-4000-8`, du cabinet de `test`, en trésorerie), son
-- compte principal, deux échéances (E1 100 € le 05/03, E2 50 € le 06/03/2026) et deux prélèvements de 100 €, L le 08/03 et L2 le
-- 09/03/2026, à traiter ; « L payant E1 », L est d'abord rapproché de E1 par `rapprocher_cotisation`, validé avant la course.
--   T1. A porte E1 à 150 € (« Modifier », la mise à jour sur sa version lue), B retire E1 : B attend A, puis se refuse (E1 changée)
--       — 200 € en deux.
--   T2. A retire E1, B retire E1 (deux « Retirer ») : B attend A, puis se refuse (E1 retirée) — 50 € en une.
--   T3. A réunit E1 et E2 comme hier (E1 portée à 150 €, puis E2 retirée, deux requêtes), B retire E1 : B attend A, puis se refuse
--       (E1 changée) — la somme gardée, 150 € en une.
--   T4. A rapproche E1 du prélèvement L (« Associer »), B retire E1, n'ayant lu aucun mouvement qui la paie : B attend A, puis se
--       refuse (rapprochée d'un mouvement que la liste n'a pas lu) — rien ne bouge : 150 € en deux, L rapproché, ses deux écritures.
--   T5. LA 192 EN BASE (sinon EN ATTENTE) : A réunit E1 et E2 par `reunir_echeances_de_cotisation`, B retire E1 : B attend A, puis
--       se refuse (E1 changée) — 150 € en une.
--   T6. L payant E1 : A défait le rapprochement (« Annuler le rapprochement »), B retire E1, ayant lu L : B attend A, puis se refuse
--       (plus rapprochée du prélèvement lu) — 150 € en deux, rien de rapproché, aucune écriture.
--   T7. L payant E1 : A défait le rapprochement puis rapproche E1 de L2, B retire E1, ayant lu L : B attend A, puis se refuse
--       (rapprochée du prélèvement du 09/03/2026, que la liste n'a pas lu) — 150 € en deux, L2 rapproché, ses deux écritures.
--   T8. L payant E1 : A verrouille L (le premier temps de `rapprocher_cotisation`), B retire E1, ayant lu L : B attend A ; A, B en
--       attente, rapproche de nouveau E1 de L (« Écrire »), sans s'interbloquer avec B ; A valide ; B retire E1 telle qu'il l'a lue,
--       payée par le mouvement qu'il a lu, remis à traiter et son écriture retirée — 50 € en une.
--   T9. A tient le verrou de la validation du dossier en exclusif (le premier temps de `valider_exercice`), B retire E1 : B attend A
--       sans rien tenir — A, B en attente, porte E1 à 150 € sans s'interbloquer — ; A valide ; B se refuse (E1 changée) — 200 € en deux.
--   M1. UNE MUTATION qui doit mordre : T1 par une copie de la fonction sans la comparaison des versions (dans un schéma jetable, que
--       la session de semis pose et retire) — B attend encore A, puis retire les 150 € : 50 € en une.
--   M2. … T1 par une copie sans le `for update` de l'échéance — B ne l'attend plus pour la relire : il la compare à sa lecture avant
--       que A ne valide, n'attend A qu'à son retrait, puis retire la ligne que A a changée : 50 € en une.
--   M3. … T4 par une copie sans le jugement du mouvement qui la paie : B attend A, puis retire E1, et L, que A vient de rapprocher,
--       est remis à traiter, son écriture retirée (le défaut de la première forme) : 50 € en une.
--   M4. … T4 par une copie qui juge le mouvement AVANT le verrou de l'échéance : B lit qu'aucun mouvement ne la paie avant que A ne
--       valide, attend A sur l'échéance, puis la retire avec L : 50 € en une.
--   M5. … T8 par une copie qui verrouille l'échéance AVANT le mouvement lu (l'ordre de `supprimer_echeance_cotisation`) : B tient E1
--       et attend L, A tient L et attend E1 — l'un des deux est refusé (40P01), l'issue n'est plus celle de T8.
--   M6. … T9 par une copie qui prend le verrou de la validation APRÈS l'échéance : B tient E1 et attend A, A attend E1 — l'un des deux
--       est refusé (40P01), l'issue n'est plus celle de T9.
--   99. RIEN N'EST RESTÉ des dossiers jetables (la cascade), ni du schéma des mutations ; ceux qu'une partie interrompue aurait
--       laissés, la session de semis les retire d'abord, et une erreur en cours de partie les retire avant d'être redite
--       (ESSAI_INTERROMPU).
-- Une mutation mord quand l'état, ou l'issue de A ou de B qu'elle déclare, n'est plus celle de la fonction juste. Sans la migration,
-- une ligne dit que l'essai attend, et rien d'autre. Il refuse de se jouer sans le rôle `proprietaire`, que toute réplique porte, ou
-- sans l'extension dblink parmi celles que le serveur offre ; il la crée dans un schéma à lui, dans sa propre transaction, annulée à la
-- fin. Le bilan : `RETRAIT À DEUX SESSIONS : n contrôles · f en faute · m mutations sur 6 mordent`.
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
create schema essai_retrait_deux;
create extension dblink schema essai_retrait_deux;
set local search_path = public, essai_retrait_deux;

do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  fonction constant text := 'public.retirer_echeance_de_cotisation(uuid, uuid, jsonb, uuid)';
  avec_la_192 constant boolean := to_regprocedure('public.reunir_echeances_de_cotisation(uuid, uuid, uuid, jsonb, jsonb, jsonb)') is not null;
  -- Ce que les mutations retirent ou déplacent, au caractère près : la comparaison des versions (M1), le verrou de l'échéance (M2),
  -- le jugement du mouvement qui la paie, de son début à l'étape 4 (M3, M4), le verrou du mouvement lu (M5) et celui de la
  -- validation (M6), et les deux endroits où ils se déplacent (avant le verrou de l'échéance ; avant la comparaison des versions).
  comparaison constant text := 'if jsonb_build_object(''echeance'', v_cotisation.echeance,';
  verrou constant text := 'where c.id = p_cotisation_id and c.dossier_id = p_dossier_id for update;';
  jugement constant text := '  select * into v_paye from public.lignes_bancaires l where l.cotisation_id = p_cotisation_id;';
  etape_4 constant text := '  -- 4. Le retrait d''hier';
  verrou_lu constant text := E'  if p_mouvement_lu is not null then\n    select * into v_lu from public.lignes_bancaires l where l.id = p_mouvement_lu and l.dossier_id = p_dossier_id for update;\n  end if;\n';
  verrou_validation constant text := E'  perform pg_advisory_xact_lock_shared(hashtextextended(''jd.validation_exercice:'' || p_dossier_id::text, 0));\n';
  avant_echeance constant text := '  select * into v_cotisation from public.cotisations_declarees c';
  avant_version constant text := '  -- 2. La version lue';
  -- La version lue d'une échéance : la ligne au début de l'instruction de la session, sans son identifiant, son dossier ni sa
  -- création (ce que l'écran a lu avant le clic) ; le mouvement lu : celui qui la paie au même instant (nul quand aucun).
  lue constant text := $q$(select to_jsonb(c) - 'id' - 'dossier_id' - 'created_at' from cotisations_declarees c where c.id = '{X}')$q$;
  mouvement_lu constant text := $q$(select l.id from lignes_bancaires l where l.cotisation_id = '{X}')$q$;
  -- Retirer {I} par la fonction {F}, sur sa version lue et son mouvement lu.
  retirer constant text := $q$select {F}('{D}', '{I}', {LI}, {MI})::text$q$;
  rapprocher_l constant text := $q$select rapprocher_cotisation('{L}', '{E1}', '[{"compte":"512000","sens":"credit","montant":100},{"compte":"646000","sens":"debit","montant":100}]'::jsonb)::text$q$;
  etat constant text := $q$select coalesce(sum(c.montant_appele), 0)::text || '/' || count(*)
      || '/' || (select count(*) from lignes_bancaires l where l.dossier_id = '{D}' and l.statut = 'rapprochee')
      || '/' || (select count(*) from ecritures_brouillon b where b.dossier_id = '{D}')
    from cotisations_declarees c where c.dossier_id = '{D}'$q$;
  change constant text := 'refus:L''échéance du 05/03/2026 a changé depuis la lecture de la liste : relisez-la, puis recommencez.';
  connexion text := format('host=%s port=%s dbname=%s user=%s application_name=essai_retrait_deux',
    split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port'), current_database(), current_user);
  claims text := json_build_object('sub', chef, 'role', 'authenticated')::text;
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
  sql_a2 text;
  sql_b text;
  sql_avant text;
  pid_b integer;
  bloque boolean;
  bloqueurs text;
  res_a text;
  res_b text;
  erreur_a text;
  erreur_b text;
  erreur_commit text;
  issue_a text;
  issue_b text;
  etat_lu text;
  detail text;
  ok boolean;
  mord boolean;
  rang integer := 0;
  restes text;
  verdicts jsonb := '[]'::jsonb;
  nb_mutations integer := 0;
  nb_mordent integer := 0;
  def text;
  sans_version text;
  sans_verrou text;
  sans_mouvement text;
  mouvement_avant text;
  echeance_avant text;
  verrou_apres text;
  bloc text;
  retrait text;
  function_publique constant text := 'public.retirer_echeance_de_cotisation';
begin
  if to_regprocedure(fonction) is null then
    perform set_config('essai.retrait_deux', jsonb_build_array(jsonb_build_object('controle',
      '0. EN ATTENTE de la migration retrait_d_une_echeance_de_cotisation (COURSES3-Q2 et Q3, n° 215)', 'ok', true,
      'observe', 'absente : l''essai se joue dès qu''elle est en base', 'morsure', ''))::text, true);
    return;
  end if;
  if cabinet is null or not exists (select 1 from auth.users where id = chef::uuid) then
    raise exception 'ESSAI_IMPOSSIBLE : le dossier test ou son chef de cabinet manque à cette réplique : rien n''est écrit.';
  end if;
  def := pg_get_functiondef(to_regprocedure(fonction));
  if strpos(def, comparaison) = 0 or strpos(def, verrou) = 0 or strpos(def, jugement) = 0 or strpos(def, etape_4) = 0
     or strpos(def, verrou_lu) = 0 or strpos(def, verrou_validation) = 0 or strpos(def, avant_echeance) = 0
     or strpos(def, avant_version) = 0 or strpos(def, jugement) > strpos(def, etape_4)
     or strpos(def, verrou_validation) > strpos(def, verrou_lu) or strpos(def, verrou_lu) > strpos(def, avant_echeance) then
    raise exception 'ESSAI_SANS_ANCRE : la fonction ne porte plus sa comparaison des versions, ses verrous dans leur ordre ou le jugement du mouvement ; les mutations ne se posent pas.';
  end if;
  for i in 1 .. 15 loop
    jetables := jetables || ('c215d000-0000-4000-8000-0000000000' || lpad(to_hex(i), 2, '0'));
  end loop;
  retrait := format('begin; select set_config(%L, %L, true); delete from dossiers where id = any (%L::uuid[]); commit;', 'request.jwt.claims',
    claims, jetables);
  def := replace(def, 'FUNCTION public.retirer_echeance_de_cotisation(', 'FUNCTION essai_retrait_215_mutee.{NOM}(');
  sans_version := replace(replace(def, '{NOM}', 'sans_version'), comparaison, 'if false and ' || substr(comparaison, 4));
  sans_verrou := replace(replace(def, '{NOM}', 'sans_verrou'), verrou, replace(verrou, ' for update;', ';'));
  bloc := substr(def, strpos(def, jugement), strpos(def, etape_4) - strpos(def, jugement));
  sans_mouvement := replace(replace(def, '{NOM}', 'sans_mouvement'), bloc, '');
  mouvement_avant := replace(replace(replace(def, '{NOM}', 'mouvement_avant'), bloc, ''), avant_echeance, bloc || avant_echeance);
  echeance_avant := replace(replace(replace(def, '{NOM}', 'echeance_avant'), verrou_lu, ''), avant_version, verrou_lu || avant_version);
  verrou_apres := replace(replace(replace(def, '{NOM}', 'verrou_apres'), verrou_validation, ''), avant_version, verrou_validation || avant_version);

  -- {n, ce que le semis fait d'abord sous la session du chef (« avant »), le geste de A, son second geste B en attente (« a2 »), celui
  -- de B, ce qui est établi — B attend-il A, l'issue de A (de son dernier geste) et celle de B (« ok:<rendu> » ou « refus:<début du
  -- message> »), l'état}.
  scenarios := jsonb_build_array(
    jsonb_build_object('n', 'T1. A porte E1 à 150 € (« Modifier »), B retire E1 : B attend A, puis se refuse (E1 changée) — 200 € en deux',
      'a', $q$with u as (update cotisations_declarees set montant_appele = 150 where id = '{E1}' and montant_appele = 100 and montant_verse is null
          and montant_csg_crds is null and previsionnel = false and paiement_personnel_le is null returning 1) select count(*)::text from u$q$,
      'b', 'retirer:{E1}', 'bloque', true, 'issue_a', 'ok:1', 'issue_b', change, 'attendu', '200/2/0/0', 'genre', 'controle'),
    jsonb_build_object('n', 'T2. A retire E1, B retire E1 : B attend A, puis se refuse (E1 retirée) — 50 € en une',
      'a', 'retirer:{E1}', 'b', 'retirer:{E1}', 'bloque', true, 'issue_a', 'ok:1',
      'issue_b', 'refus:L''échéance du 05/03/2026 a été retirée depuis la lecture de la liste : relisez la liste.', 'attendu', '50/1/0/0', 'genre', 'controle'),
    jsonb_build_object('n', 'T3. A réunit E1 et E2 comme hier (E1 à 150 €, puis E2 retirée), B retire E1 : B attend A, puis se refuse (E1 changée) — la somme gardée, 150 € en une',
      'a', $q$update cotisations_declarees set montant_appele = 150 where id = '{E1}' and montant_appele = 100;
          select supprimer_echeance_cotisation('{E2}')::text$q$,
      'b', 'retirer:{E1}', 'bloque', true, 'issue_a', 'ok:1', 'issue_b', change, 'attendu', '150/1/0/0', 'genre', 'controle'),
    jsonb_build_object('n', 'T4. A rapproche E1 du prélèvement L (« Associer »), B retire E1, ayant lu qu''aucun mouvement ne la paie : B attend A, puis se refuse — 150 € en deux, L rapproché et ses deux écritures',
      'a', rapprocher_l, 'b', 'retirer:{E1}', 'bloque', true, 'issue_a', 'ok:2',
      'issue_b', 'refus:L''échéance du 05/03/2026 est rapprochée du prélèvement du 08/03/2026, que la liste n''a pas lu : relisez-la, puis recommencez.',
      'attendu', '150/2/1/2', 'genre', 'controle'),
    case when avec_la_192 then
      jsonb_build_object('n', 'T5. la 192 en base : A réunit E1 et E2 par reunir_echeances_de_cotisation, B retire E1 : B attend A, puis se refuse (E1 changée) — 150 € en une',
        'a', $q$select reunir_echeances_de_cotisation('{D}', '{E1}', '{E2}', (select to_jsonb(c) - 'id' - 'dossier_id' - 'created_at' from cotisations_declarees c where c.id = '{E1}'),
            (select to_jsonb(c) - 'id' - 'dossier_id' - 'created_at' from cotisations_declarees c where c.id = '{E2}'),
            '{"echeance":"2026-03-05","montant_appele":150,"montant_verse":null,"montant_csg_crds":null,"previsionnel":false,"organisme":null,"annee_payee":null,"nature":null,"part_regularisation":null,"montant_autres_impots":null}'::jsonb)::text$q$,
        'b', 'retirer:{E1}', 'bloque', true, 'issue_a', 'ok:{E1}', 'issue_b', change, 'attendu', '150/1/0/0', 'genre', 'controle')
    else
      jsonb_build_object('n', 'T5. EN ATTENTE de la préparée n° 192 (reunion_des_echeances_de_cotisation), qui n''est pas en base', 'genre', 'attente')
    end,
    jsonb_build_object('n', 'T6. L payant E1 : A défait le rapprochement, B retire E1, ayant lu L : B attend A, puis se refuse (plus rapprochée du prélèvement lu) — 150 € en deux, rien de rapproché',
      'avant', rapprocher_l, 'a', $q$select retirer_rapprochement_cotisation('{L}')::text$q$, 'b', 'retirer:{E1}', 'bloque', true, 'issue_a', 'ok:2',
      'issue_b', 'refus:L''échéance du 05/03/2026 n''est plus rapprochée du prélèvement du 08/03/2026 que la liste a lu : relisez-la, puis recommencez.',
      'attendu', '150/2/0/0', 'genre', 'controle'),
    jsonb_build_object('n', 'T7. L payant E1 : A défait le rapprochement puis rapproche E1 de L2, B retire E1, ayant lu L : B attend A, puis se refuse (rapprochée de L2, non lu) — 150 € en deux, L2 rapproché',
      'avant', rapprocher_l, 'a', $q$select retirer_rapprochement_cotisation('{L}');
          select rapprocher_cotisation('{L2}', '{E1}', '[{"compte":"512000","sens":"credit","montant":100},{"compte":"646000","sens":"debit","montant":100}]'::jsonb)::text$q$,
      'b', 'retirer:{E1}', 'bloque', true, 'issue_a', 'ok:2',
      'issue_b', 'refus:L''échéance du 05/03/2026 est rapprochée du prélèvement du 09/03/2026, que la liste n''a pas lu : relisez-la, puis recommencez.',
      'attendu', '150/2/1/2', 'genre', 'controle'),
    jsonb_build_object('n', 'T8. L payant E1 : A verrouille L, B retire E1, ayant lu L : B attend A ; A rapproche de nouveau E1 de L, sans interblocage ; B retire E1 telle qu''il l''a lue, L remis à traiter — 50 € en une',
      'avant', rapprocher_l, 'a', $q$select count(*)::text from (select 1 from lignes_bancaires where id = '{L}' for update) x$q$,
      'a2', rapprocher_l, 'b', 'retirer:{E1}', 'bloque', true, 'issue_a', 'ok:2', 'issue_b', 'ok:1', 'attendu', '50/1/0/0', 'genre', 'controle'),
    jsonb_build_object('n', 'T9. A tient le verrou de la validation en exclusif, B retire E1 : B attend A sans rien tenir ; A porte E1 à 150 €, sans interblocage ; B se refuse (E1 changée) — 200 € en deux',
      'a', $q$select count(*)::text from (select pg_advisory_xact_lock(hashtextextended('jd.validation_exercice:' || '{D}', 0))) x$q$,
      'a2', $q$with u as (update cotisations_declarees set montant_appele = 150 where id = '{E1}' and montant_appele = 100 returning 1) select count(*)::text from u$q$,
      'b', 'retirer:{E1}', 'bloque', true, 'issue_a', 'ok:1', 'issue_b', change, 'attendu', '200/2/0/0', 'genre', 'controle'),
    jsonb_build_object('n', 'M1. T1 par une copie sans la comparaison des versions : B attend A, puis retire les 150 € — 50 € en une',
      'a', $q$with u as (update cotisations_declarees set montant_appele = 150 where id = '{E1}' and montant_appele = 100 returning 1) select count(*)::text from u$q$,
      'b', 'sans_version:{E1}', 'attendu', '200/2/0/0', 'genre', 'mutation'),
    jsonb_build_object('n', 'M2. T1 par une copie sans le for update de l''échéance : B compare avant que A ne valide, puis retire la ligne changée — 50 € en une',
      'a', $q$with u as (update cotisations_declarees set montant_appele = 150 where id = '{E1}' and montant_appele = 100 returning 1) select count(*)::text from u$q$,
      'b', 'sans_verrou:{E1}', 'attendu', '200/2/0/0', 'genre', 'mutation'),
    jsonb_build_object('n', 'M3. T4 par une copie sans le jugement du mouvement : B attend A, puis retire E1 et remet L à traiter — 50 € en une',
      'a', rapprocher_l, 'b', 'sans_mouvement:{E1}', 'attendu', '150/2/1/2', 'genre', 'mutation'),
    jsonb_build_object('n', 'M4. T4 par une copie qui juge le mouvement avant le verrou de l''échéance : B ne voit pas L, attend A, puis retire E1 et remet L à traiter — 50 € en une',
      'a', rapprocher_l, 'b', 'mouvement_avant:{E1}', 'attendu', '150/2/1/2', 'genre', 'mutation'),
    jsonb_build_object('n', 'M5. T8 par une copie qui verrouille l''échéance avant le mouvement lu : B tient E1 et attend L, A attend E1 — l''un des deux refusé (40P01)',
      'avant', rapprocher_l, 'a', $q$select count(*)::text from (select 1 from lignes_bancaires where id = '{L}' for update) x$q$,
      'a2', rapprocher_l, 'b', 'echeance_avant:{E1}', 'issue_a', 'ok:2', 'issue_b', 'ok:1', 'attendu', '50/1/0/0', 'genre', 'mutation'),
    jsonb_build_object('n', 'M6. T9 par une copie qui prend le verrou de la validation après l''échéance : B tient E1 et attend A, A attend E1 — l''un des deux refusé (40P01)',
      'a', $q$select count(*)::text from (select pg_advisory_xact_lock(hashtextextended('jd.validation_exercice:' || '{D}', 0))) x$q$,
      'a2', $q$with u as (update cotisations_declarees set montant_appele = 150 where id = '{E1}' and montant_appele = 100 returning 1) select count(*)::text from u$q$,
      'b', 'verrou_apres:{E1}', 'issue_a', 'ok:1', 'issue_b', change, 'attendu', '200/2/0/0', 'genre', 'mutation'));

  -- Les trois sessions : le semis et le retrait (le super-utilisateur, hors de la RLS, chaque transaction validée), puis A et B.
  perform dblink_connect('cr_semis', connexion);
  perform dblink_connect('cr_a', connexion);
  perform dblink_connect('cr_b', connexion);
  perform dblink_exec(c, 'set client_min_messages = warning') from unnest(array['cr_semis', 'cr_a', 'cr_b']) c;
  select x.pid into pid_b from dblink('cr_b', 'select pg_backend_pid()') as x(pid integer);
  perform dblink_exec('cr_semis', retrait);
  perform dblink_exec('cr_semis', 'drop schema if exists essai_retrait_215_mutee cascade');
  -- Les copies mutées, posées et validées par le semis (A et B ne voient que ce qui est validé), retirées à la fin.
  perform dblink_exec('cr_semis', 'begin; create schema essai_retrait_215_mutee; grant usage on schema essai_retrait_215_mutee to authenticated; '
    || sans_version || '; ' || sans_verrou || '; ' || sans_mouvement || '; ' || mouvement_avant || '; ' || echeance_avant || '; '
    || verrou_apres || '; grant execute on all functions in schema essai_retrait_215_mutee to authenticated; commit;');

  begin
    for sc in select * from jsonb_array_elements(scenarios) loop
      rang := rang + 1;
      if sc->>'genre' = 'attente' then
        verdicts := verdicts || jsonb_build_object('controle', sc->>'n', 'ok', true, 'observe', 'non joué', 'morsure', '');
        continue;
      end if;
      rr := lpad(to_hex(rang), 2, '0');
      d := jetables[rang];
      ids := jsonb_build_object('D', d, 'E1', 'c215d000-0000-4000-8100-0000000000' || rr, 'E2', 'c215d000-0000-4000-8200-0000000000' || rr,
        'L', 'c215d000-0000-4000-8300-0000000000' || rr, 'C', 'c215d000-0000-4000-8400-0000000000' || rr,
        'L2', 'c215d000-0000-4000-8500-0000000000' || rr);
      -- Un geste « fonction:échéance » devient l'appel tel que l'application l'envoie ; tout autre texte se joue tel quel.
      sql_a := sc->>'a';
      sql_b := sc->>'b';
      sql_a2 := sc->>'a2';
      sql_avant := sc->>'avant';
      for i in 1 .. 2 loop
        t := case i when 1 then sql_a else sql_b end;
        if t ~ '^[a-z_]+:\{E[12]\}$' then
          t := replace(replace(replace(replace(retirer,
              '{F}', case split_part(t, ':', 1) when 'retirer' then function_publique else 'essai_retrait_215_mutee.' || split_part(t, ':', 1) end),
              '{LI}', replace(lue, '{X}', split_part(t, ':', 2))), '{MI}', replace(mouvement_lu, '{X}', split_part(t, ':', 2))),
              '{I}', split_part(t, ':', 2));
        end if;
        if i = 1 then sql_a := t; else sql_b := t; end if;
      end loop;
      detail := etat;
      t := format($s$begin;
        insert into dossiers (id, nom, cabinet_id, mode_comptable, statut_tva) values ('{D}', 'ESSAI RETRAIT A DEUX %s', %L, 'tresorerie', 'franchise');
        insert into comptes_bancaires (id, dossier_id, libelle, principal) values ('{C}', '{D}', 'Compte principal', true);
        insert into cotisations_declarees (id, dossier_id, echeance, montant_appele) values
          ('{E1}', '{D}', '2026-03-05', 100), ('{E2}', '{D}', '2026-03-06', 50);
        insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut) values
          ('{L}', '{D}', '{C}', '2026-03-08', 'ESSAI RETRAIT A DEUX', -100, 'non_rapprochee'),
          ('{L2}', '{D}', '{C}', '2026-03-09', 'ESSAI RETRAIT A DEUX', -100, 'non_rapprochee');
        commit;$s$, rr, cabinet);
      -- Ce que le semis fait d'abord sous la session du chef (L rapproché de E1), validé avant la course.
      if sql_avant is not null then
        t := t || format(' begin; set local role authenticated; select set_config(%L, %L, true); %s; commit;', 'request.jwt.claims', claims, sql_avant);
      end if;
      for k, val in select * from jsonb_each_text(ids) loop
        t := replace(t, '{' || k || '}', val);
        sql_a := replace(sql_a, '{' || k || '}', val);
        sql_a2 := replace(sql_a2, '{' || k || '}', val);
        sql_b := replace(sql_b, '{' || k || '}', val);
        detail := replace(detail, '{' || k || '}', val);
        sc := jsonb_set(sc, '{issue_a}', to_jsonb(replace(coalesce(sc->>'issue_a', ''), '{' || k || '}', val)));
      end loop;
      perform dblink_exec('cr_semis', t);

      perform dblink_exec(c, 'begin') from unnest(array['cr_a', 'cr_b']) c;
      perform dblink_exec(c, 'set local role authenticated') from unnest(array['cr_a', 'cr_b']) c;
      perform x.v from unnest(array['cr_a', 'cr_b']) c, dblink(c, format('select set_config(%L, %L, true)', 'request.jwt.claims', claims)) as x(v text);
      res_a := null; erreur_a := null; res_b := null; erreur_b := null; bloque := false;
      -- La course : A agit sans valider ; B retire à son tour ; B attend-il A ? A reprend (B en attente) ; A valide ; B finit et valide.
      begin
        select x.r into res_a from dblink('cr_a', sql_a) as x(r text);
      exception when others then
        get stacked diagnostics erreur_a = message_text;
      end;
      perform dblink_send_query('cr_b', sql_b);
      for i in 1 .. 200 loop
        select string_agg(b::text, ',') into bloqueurs from unnest(pg_blocking_pids(pid_b)) b;
        if bloqueurs is not null then bloque := true; exit; end if;
        exit when dblink_is_busy('cr_b') = 0;
        perform pg_sleep(0.025);
      end loop;
      if sql_a2 is not null and erreur_a is null then
        begin
          select x.r into res_a from dblink('cr_a', sql_a2) as x(r text);
        exception when others then
          get stacked diagnostics erreur_a = message_text;
        end;
      end if;
      perform dblink_exec('cr_a', case when erreur_a is null then 'commit' else 'rollback' end);
      select x.r into res_b from dblink_get_result('cr_b', false) as x(r text);
      erreur_b := nullif(dblink_error_message('cr_b'), 'OK');
      perform x.r from dblink_get_result('cr_b', false) as x(r text);
      erreur_commit := null;
      if erreur_b is null then
        begin
          perform dblink_exec('cr_b', 'commit');
        exception when others then
          get stacked diagnostics erreur_commit = message_text;
          begin perform dblink_exec('cr_b', 'rollback'); exception when others then null; end;
        end;
      else
        perform dblink_exec('cr_b', 'rollback');
      end if;
      issue_a := case when erreur_a is not null then 'refus:' || split_part(regexp_replace(erreur_a, '^ERROR:\s+', ''), chr(10), 1)
                      else 'ok:' || coalesce(res_a, '') end;
      issue_b := case when coalesce(erreur_b, erreur_commit) is not null
                        then 'refus:' || split_part(regexp_replace(coalesce(erreur_b, erreur_commit), '^ERROR:\s+', ''), chr(10), 1)
                      else 'ok:' || coalesce(res_b, '') end;
      execute detail into etat_lu;
      detail := format('B %s ; A %s ; B %s ; état %s',
        case when bloque then 'a attendu' else 'n''a rien attendu' end, issue_a, issue_b, coalesce(etat_lu, '(aucune ligne)'));
      if sc->>'genre' = 'controle' then
        ok := bloque = (sc->>'bloque')::boolean
          and issue_a = sc->>'issue_a'
          and issue_b = sc->>'issue_b'
          and etat_lu is not distinct from sc->>'attendu';
        verdicts := verdicts || jsonb_build_object('controle', sc->>'n', 'ok', ok, 'observe', detail, 'morsure', '');
      else
        nb_mutations := nb_mutations + 1;
        -- Une mutation qui déclare les issues de la fonction juste (« issue_b », que rien n'ajoute ; « issue_a », la boucle des
        -- identifiants la pose à vide partout) mord aussi quand l'une d'elles n'est plus celle-là ; sinon, sur l'état seul.
        mord := etat_lu is distinct from sc->>'attendu'
          or (sc ? 'issue_b' and (issue_a is distinct from sc->>'issue_a' or issue_b is distinct from sc->>'issue_b'));
        nb_mordent := nb_mordent + mord::integer;
        verdicts := verdicts || jsonb_build_object('controle', sc->>'n', 'ok', mord, 'observe', detail,
          'morsure', case when mord then 'la mutation mord' else 'NE MORD PAS' end);
      end if;
    end loop;
  exception when others then
    -- Une partie interrompue : les sessions remises au repos, les dossiers jetables et les copies mutées retirés, puis l'erreur redite.
    get stacked diagnostics erreur_b = message_text;
    begin
      if dblink_is_busy('cr_a') = 1 then perform dblink_cancel_query('cr_a'); end if;
      if dblink_is_busy('cr_b') = 1 then perform dblink_cancel_query('cr_b'); end if;
      perform x.r from dblink_get_result('cr_a', false) as x(r text);
      perform x.r from dblink_get_result('cr_b', false) as x(r text);
    exception when others then null;
    end;
    begin perform dblink_exec('cr_b', 'rollback'); exception when others then null; end;
    begin perform dblink_exec('cr_a', 'rollback'); exception when others then null; end;
    begin perform dblink_exec('cr_semis', 'rollback'); exception when others then null; end;
    perform dblink_exec('cr_semis', retrait);
    perform dblink_exec('cr_semis', 'drop schema if exists essai_retrait_215_mutee cascade');
    perform dblink_disconnect(c) from unnest(array['cr_semis', 'cr_a', 'cr_b']) c;
    raise exception 'ESSAI_INTERROMPU : % — les dossiers jetables et les copies mutées sont retirés.', erreur_b;
  end;

  -- ══ 99. Le retrait des dossiers jetables (la cascade) et des copies mutées, et rien n'est resté ══
  perform dblink_exec('cr_semis', retrait);
  perform dblink_exec('cr_semis', 'drop schema if exists essai_retrait_215_mutee cascade');
  select concat_ws('/', (select count(*) from dossiers where id = any (jetables::uuid[])),
      (select count(*) from cotisations_declarees where dossier_id = any (jetables::uuid[])),
      (select count(*) from lignes_bancaires where dossier_id = any (jetables::uuid[])),
      (select count(*) from pg_namespace where nspname = 'essai_retrait_215_mutee'))
    into restes;
  verdicts := verdicts || jsonb_build_object('controle', '99. rien n''est resté des dossiers jetables, ni les copies mutées',
    'observe', restes, 'ok', restes = '0/0/0/0', 'morsure', '');
  perform dblink_disconnect(c) from unnest(array['cr_semis', 'cr_a', 'cr_b']) c;
  verdicts := verdicts || jsonb_build_object('controle', format('RETRAIT À DEUX SESSIONS : %s contrôles · %s en faute · %s mutations sur %s mordent',
      (select count(*) from jsonb_array_elements(verdicts) v where not (v->>'controle' like 'M%')),
      (select count(*) from jsonb_array_elements(verdicts) v where not (v->>'controle' like 'M%') and not (v->>'ok')::boolean),
      nb_mordent, nb_mutations),
    'ok', nb_mordent = 6 and nb_mutations = 6
      and not exists (select 1 from jsonb_array_elements(verdicts) v where not (v->>'controle' like 'M%') and not (v->>'ok')::boolean),
    'observe', '', 'morsure', '');
  perform set_config('essai.retrait_deux', verdicts::text, true);
end $essai$;

select x.controle, x.ok, x.observe, x.morsure
from jsonb_to_recordset(current_setting('essai.retrait_deux')::jsonb) as x(controle text, ok boolean, observe text, morsure text);
rollback;
