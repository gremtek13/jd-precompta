-- LE RETRAIT D'UNE ÉCHÉANCE, À DEUX SESSIONS (COURSES3-Q2 (A), la préparée n° 215 `retrait_d_une_echeance_de_cotisation`) — SUR UNE
-- RÉPLIQUE SEULEMENT, par psql (`-f`, sans `-1` : le fichier ouvre et ANNULE sa propre transaction, et trois sessions de plus, par
-- dblink, sèment, changent, retirent et effacent des dossiers jetables). Ce que retraitDUneEcheanceDeCotisation.sql ne joue pas : deux
-- comptes du cabinet qui agissent en même temps sur une même échéance, chacun sous la RLS du chef du cabinet de `test`
-- (`authenticated`, ses claims) ; B retire par `retirer_echeance_de_cotisation` telle que l'application l'appelle, la version lue
-- prise au début de son instruction (avant que A ne valide : ce que l'écran de B a lu et que sa confirmation a nommé). Le moteur est
-- celui de reunionDesEcheancesADeuxSessions.sql : A agit sans valider, B retire à son tour, on regarde si B attend A
-- (`pg_blocking_pids`), A valide, B finit et valide ; puis l'état est lu (la somme des échéances du dossier / leur nombre / ses
-- mouvements rapprochés / ses écritures). Un contrôle est JUSTE quand ce qui est observé est ce qui est établi ici ; un changement de
-- la base le fait passer EN FAUTE. À rejouer après toute migration qui touche cette fonction, `cotisations_declarees` ou ses gardes.
--
-- LE DÉFAUT D'HIER (établi le 28/12/2026 sur une copie de réplique à 340, par `supprimer_echeance_cotisation`, qui ne prend que
-- l'identifiant) : B lit l'échéance à 100 €, A la porte à 150 € ; B retire — il attend A, puis retire les 150 € sans un mot ; A validé
-- avant, de même.
-- CHAQUE SCÉNARIO se joue sur un dossier jetable à lui (préfixe `c215d000-0000-4000-8`, du cabinet de `test`, en trésorerie), son
-- compte principal, deux échéances (E1 100 € le 05/03, E2 50 € le 06/03/2026) et un prélèvement de 100 € le 08/03/2026, à traiter.
--   T1. A porte E1 à 150 € (« Modifier », la mise à jour sur sa version lue), B retire E1 : B attend A, puis se refuse (E1 changée)
--       — 200 € en deux.
--   T2. A retire E1, B retire E1 (deux « Retirer ») : B attend A, puis se refuse (E1 retirée) — 50 € en une.
--   T3. A réunit E1 et E2 comme hier (E1 portée à 150 €, puis E2 retirée, deux requêtes), B retire E1 : B attend A, puis se refuse
--       (E1 changée) — la somme gardée, 150 € en une.
--   T4. A rapproche E1 du prélèvement (« Associer »), B retire E1 : B attend A, puis retire E1 telle qu'il l'a lue — un rapprochement
--       ne change pas l'échéance (la fenêtre du mouvement, COTR, est une question à part) ; comme hier, le prélèvement est remis à
--       traiter et son écriture retirée — 50 € en une, rien de rapproché, aucune écriture.
--   T5. LA 192 EN BASE (sinon EN ATTENTE) : A réunit E1 et E2 par `reunir_echeances_de_cotisation`, B retire E1 : B attend A, puis
--       se refuse (E1 changée) — 150 € en une.
--   M1. UNE MUTATION qui doit mordre : T1 par une copie de la fonction sans la comparaison des versions (dans un schéma jetable, que
--       la session de semis pose et retire) — B attend encore A, puis retire les 150 € : 50 € en une.
--   M2. … T1 par une copie sans le `for update` de l'échéance — B ne l'attend plus pour la relire : il la compare à sa lecture avant
--       que A ne valide, n'attend A qu'à son retrait, puis retire la ligne que A a changée : 50 € en une.
--   99. RIEN N'EST RESTÉ des dossiers jetables (la cascade), ni du schéma des mutations ; ceux qu'une partie interrompue aurait
--       laissés, la session de semis les retire d'abord, et une erreur en cours de partie les retire avant d'être redite
--       (ESSAI_INTERROMPU).
-- Sans la migration, une ligne dit que l'essai attend, et rien d'autre. Il refuse de se jouer sans le rôle `proprietaire`, que toute
-- réplique porte, ou sans l'extension dblink parmi celles que le serveur offre ; il la crée dans un schéma à lui, dans sa propre
-- transaction, annulée à la fin. Le bilan : `RETRAIT À DEUX SESSIONS : n contrôles · f en faute · m mutations sur 2 mordent`.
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
  fonction constant text := 'public.retirer_echeance_de_cotisation(uuid, uuid, jsonb)';
  avec_la_192 constant boolean := to_regprocedure('public.reunir_echeances_de_cotisation(uuid, uuid, uuid, jsonb, jsonb, jsonb)') is not null;
  -- Ce que M1 retire et M2 retourne, au caractère près.
  comparaison constant text := 'if jsonb_build_object(''echeance'', v_cotisation.echeance,';
  verrou constant text := 'where c.id = p_cotisation_id and c.dossier_id = p_dossier_id for update;';
  -- La version lue d'une échéance : la ligne au début de l'instruction de la session, sans son identifiant, son dossier ni sa
  -- création (ce que l'écran a lu avant le clic).
  lue constant text := $q$(select to_jsonb(c) - 'id' - 'dossier_id' - 'created_at' from cotisations_declarees c where c.id = '{X}')$q$;
  -- Retirer {I} par la fonction {F}, sur sa version lue.
  retirer constant text := $q$select {F}('{D}', '{I}', {LI})::text$q$;
  etat constant text := $q$select coalesce(sum(c.montant_appele), 0)::text || '/' || count(*)
      || '/' || (select count(*) from lignes_bancaires l where l.dossier_id = '{D}' and l.statut = 'rapprochee')
      || '/' || (select count(*) from ecritures_brouillon b where b.dossier_id = '{D}')
    from cotisations_declarees c where c.dossier_id = '{D}'$q$;
  connexion text := format('host=%s port=%s dbname=%s user=%s application_name=essai_retrait_deux',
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
  sans_version text;
  sans_verrou text;
  retrait text;
  function_publique constant text := 'public.retirer_echeance_de_cotisation';
begin
  if to_regprocedure(fonction) is null then
    perform set_config('essai.retrait_deux', jsonb_build_array(jsonb_build_object('controle',
      '0. EN ATTENTE de la migration retrait_d_une_echeance_de_cotisation (COURSES3-Q2, n° 215)', 'ok', true,
      'observe', 'absente : l''essai se joue dès qu''elle est en base', 'morsure', ''))::text, true);
    return;
  end if;
  if cabinet is null or not exists (select 1 from auth.users where id = chef::uuid) then
    raise exception 'ESSAI_IMPOSSIBLE : le dossier test ou son chef de cabinet manque à cette réplique : rien n''est écrit.';
  end if;
  if strpos(pg_get_functiondef(to_regprocedure(fonction)), comparaison) = 0 or strpos(pg_get_functiondef(to_regprocedure(fonction)), verrou) = 0 then
    raise exception 'ESSAI_SANS_ANCRE : la fonction ne porte plus sa comparaison des versions ou son verrou ; les mutations ne se posent pas.';
  end if;
  for i in 1 .. 7 loop
    jetables := jetables || ('c215d000-0000-4000-8000-0000000000' || lpad(to_hex(i), 2, '0'));
  end loop;
  retrait := format('begin; select set_config(%L, %L, true); delete from dossiers where id = any (%L::uuid[]); commit;', 'request.jwt.claims',
    json_build_object('sub', chef, 'role', 'authenticated')::text, jetables);
  sans_version := replace(replace(pg_get_functiondef(to_regprocedure(fonction)),
    'FUNCTION public.retirer_echeance_de_cotisation(', 'FUNCTION essai_retrait_215_mutee.sans_version('),
    comparaison, 'if false and ' || substr(comparaison, 4));
  sans_verrou := replace(replace(pg_get_functiondef(to_regprocedure(fonction)),
    'FUNCTION public.retirer_echeance_de_cotisation(', 'FUNCTION essai_retrait_215_mutee.sans_verrou('),
    verrou, replace(verrou, ' for update;', ';'));

  -- {n, le geste de A, celui de B, ce qui est établi — B attend-il A, l'issue de A et celle de B (« ok:<rendu> » ou « refus:<début du
  -- message> »), l'état}.
  scenarios := jsonb_build_array(
    jsonb_build_object('n', 'T1. A porte E1 à 150 € (« Modifier »), B retire E1 : B attend A, puis se refuse (E1 changée) — 200 € en deux',
      'a', $q$with u as (update cotisations_declarees set montant_appele = 150 where id = '{E1}' and montant_appele = 100 and montant_verse is null
          and montant_csg_crds is null and previsionnel = false and paiement_personnel_le is null returning 1) select count(*)::text from u$q$,
      'b', 'retirer:{E1}', 'bloque', true, 'issue_a', 'ok:1',
      'issue_b', 'refus:L''échéance du 05/03/2026 a changé depuis la lecture de la liste : relisez-la, puis recommencez.', 'attendu', '200/2/0/0', 'genre', 'controle'),
    jsonb_build_object('n', 'T2. A retire E1, B retire E1 : B attend A, puis se refuse (E1 retirée) — 50 € en une',
      'a', 'retirer:{E1}', 'b', 'retirer:{E1}', 'bloque', true, 'issue_a', 'ok:1',
      'issue_b', 'refus:L''échéance du 05/03/2026 a été retirée depuis la lecture de la liste : relisez la liste.', 'attendu', '50/1/0/0', 'genre', 'controle'),
    jsonb_build_object('n', 'T3. A réunit E1 et E2 comme hier (E1 à 150 €, puis E2 retirée), B retire E1 : B attend A, puis se refuse (E1 changée) — la somme gardée, 150 € en une',
      'a', $q$update cotisations_declarees set montant_appele = 150 where id = '{E1}' and montant_appele = 100;
          select supprimer_echeance_cotisation('{E2}')::text$q$,
      'b', 'retirer:{E1}', 'bloque', true, 'issue_a', 'ok:1',
      'issue_b', 'refus:L''échéance du 05/03/2026 a changé depuis la lecture de la liste : relisez-la, puis recommencez.', 'attendu', '150/1/0/0', 'genre', 'controle'),
    jsonb_build_object('n', 'T4. A rapproche E1 du prélèvement (« Associer »), B retire E1 : B attend A, puis la retire telle qu''il l''a lue, le prélèvement remis à traiter et son écriture retirée — 50 € en une',
      'a', $q$select rapprocher_cotisation('{L}', '{E1}', '[{"compte":"512000","sens":"credit","montant":100},{"compte":"646000","sens":"debit","montant":100}]'::jsonb)::text$q$,
      'b', 'retirer:{E1}', 'bloque', true, 'issue_a', 'ok:2', 'issue_b', 'ok:1', 'attendu', '50/1/0/0', 'genre', 'controle'),
    case when avec_la_192 then
      jsonb_build_object('n', 'T5. la 192 en base : A réunit E1 et E2 par reunir_echeances_de_cotisation, B retire E1 : B attend A, puis se refuse (E1 changée) — 150 € en une',
        'a', $q$select reunir_echeances_de_cotisation('{D}', '{E1}', '{E2}', (select to_jsonb(c) - 'id' - 'dossier_id' - 'created_at' from cotisations_declarees c where c.id = '{E1}'),
            (select to_jsonb(c) - 'id' - 'dossier_id' - 'created_at' from cotisations_declarees c where c.id = '{E2}'),
            '{"echeance":"2026-03-05","montant_appele":150,"montant_verse":null,"montant_csg_crds":null,"previsionnel":false,"organisme":null,"annee_payee":null,"nature":null,"part_regularisation":null,"montant_autres_impots":null}'::jsonb)::text$q$,
        'b', 'retirer:{E1}', 'bloque', true, 'issue_a', 'ok:{E1}',
        'issue_b', 'refus:L''échéance du 05/03/2026 a changé depuis la lecture de la liste : relisez-la, puis recommencez.', 'attendu', '150/1/0/0', 'genre', 'controle')
    else
      jsonb_build_object('n', 'T5. EN ATTENTE de la préparée n° 192 (reunion_des_echeances_de_cotisation), qui n''est pas en base', 'genre', 'attente')
    end,
    jsonb_build_object('n', 'M1. T1 par une copie sans la comparaison des versions : B attend A, puis retire les 150 € — 50 € en une',
      'a', $q$with u as (update cotisations_declarees set montant_appele = 150 where id = '{E1}' and montant_appele = 100 returning 1) select count(*)::text from u$q$,
      'b', 'sans_version:{E1}', 'attendu', '200/2/0/0', 'genre', 'mutation'),
    jsonb_build_object('n', 'M2. T1 par une copie sans le for update de l''échéance : B compare avant que A ne valide, puis retire la ligne changée — 50 € en une',
      'a', $q$with u as (update cotisations_declarees set montant_appele = 150 where id = '{E1}' and montant_appele = 100 returning 1) select count(*)::text from u$q$,
      'b', 'sans_verrou:{E1}', 'attendu', '200/2/0/0', 'genre', 'mutation'));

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
    || sans_version || '; ' || sans_verrou || '; grant execute on all functions in schema essai_retrait_215_mutee to authenticated; commit;');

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
        'L', 'c215d000-0000-4000-8300-0000000000' || rr, 'C', 'c215d000-0000-4000-8400-0000000000' || rr);
      -- Un geste « fonction:échéance » devient l'appel tel que l'application l'envoie ; tout autre texte se joue tel quel.
      sql_a := sc->>'a';
      sql_b := sc->>'b';
      for i in 1 .. 2 loop
        t := case i when 1 then sql_a else sql_b end;
        if t ~ '^[a-z_]+:\{E[12]\}$' then
          t := replace(replace(replace(retirer,
              '{F}', case split_part(t, ':', 1) when 'retirer' then function_publique else 'essai_retrait_215_mutee.' || split_part(t, ':', 1) end),
              '{LI}', replace(lue, '{X}', split_part(t, ':', 2))), '{I}', split_part(t, ':', 2));
        end if;
        if i = 1 then sql_a := t; else sql_b := t; end if;
      end loop;
      detail := etat;
      t := format($s$begin;
        insert into dossiers (id, nom, cabinet_id, mode_comptable, statut_tva) values ('{D}', 'ESSAI RETRAIT A DEUX %s', %L, 'tresorerie', 'franchise');
        insert into comptes_bancaires (id, dossier_id, libelle, principal) values ('{C}', '{D}', 'Compte principal', true);
        insert into cotisations_declarees (id, dossier_id, echeance, montant_appele) values
          ('{E1}', '{D}', '2026-03-05', 100), ('{E2}', '{D}', '2026-03-06', 50);
        insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut)
          values ('{L}', '{D}', '{C}', '2026-03-08', 'ESSAI RETRAIT A DEUX', -100, 'non_rapprochee');
        commit;$s$, rr, cabinet);
      for k, val in select * from jsonb_each_text(ids) loop
        t := replace(t, '{' || k || '}', val);
        sql_a := replace(sql_a, '{' || k || '}', val);
        sql_b := replace(sql_b, '{' || k || '}', val);
        detail := replace(detail, '{' || k || '}', val);
        sc := jsonb_set(sc, '{issue_a}', to_jsonb(replace(coalesce(sc->>'issue_a', ''), '{' || k || '}', val)));
      end loop;
      perform dblink_exec('cr_semis', t);

      perform dblink_exec(c, 'begin') from unnest(array['cr_a', 'cr_b']) c;
      perform dblink_exec(c, 'set local role authenticated') from unnest(array['cr_a', 'cr_b']) c;
      perform x.v from unnest(array['cr_a', 'cr_b']) c, dblink(c, format('select set_config(%L, %L, true)', 'request.jwt.claims',
        json_build_object('sub', chef, 'role', 'authenticated')::text)) as x(v text);
      res_a := null; erreur_a := null; res_b := null; erreur_b := null; bloque := false;
      -- La course : A agit sans valider ; B retire à son tour ; B attend-il A ? A valide ; B finit et valide.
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
        mord := etat_lu is distinct from sc->>'attendu';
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
    'ok', nb_mordent = 2 and nb_mutations = 2
      and not exists (select 1 from jsonb_array_elements(verdicts) v where not (v->>'controle' like 'M%') and not (v->>'ok')::boolean),
    'observe', '', 'morsure', '');
  perform set_config('essai.retrait_deux', verdicts::text, true);
end $essai$;

select x.controle, x.ok, x.observe, x.morsure
from jsonb_to_recordset(current_setting('essai.retrait_deux')::jsonb) as x(controle text, ok boolean, observe text, morsure text);
rollback;
