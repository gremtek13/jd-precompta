-- LA RÉUNION DE DEUX ÉCHÉANCES, À DEUX SESSIONS (COURSES3-Q1 (A), la préparée n° 192 `reunion_des_echeances_de_cotisation`) — SUR
-- UNE RÉPLIQUE SEULEMENT, par psql (`-f`, sans `-1` : le fichier ouvre et ANNULE sa propre transaction, et trois sessions de plus,
-- par dblink, sèment, réunissent et retirent des dossiers jetables). Ce que reunionDesEcheancesDeCotisation.sql ne joue pas : deux
-- comptes du cabinet qui réunissent en même temps des échéances qui se croisent, chacun sous la RLS du chef du cabinet de `test`
-- (`authenticated`, ses claims), par `reunir_echeances_de_cotisation` telle que l'application l'appelle, la version lue prise au
-- début de son instruction (avant que l'autre ne valide : ce que l'écran a lu). Le moteur est celui de
-- paiementDeLaDetteRepriseADeuxSessions.sql : A réunit sans valider, B réunit à son tour, on regarde si B attend A
-- (`pg_blocking_pids`), A valide, B finit et valide ; puis l'état est lu (la somme des échéances du dossier / leur nombre). Un
-- contrôle est JUSTE quand ce qui est observé est ce qui est établi ici ; un changement de la base le fait passer EN FAUTE. À rejouer
-- après toute migration qui touche cette fonction, `cotisations_declarees` ou ses gardes.
--
-- CHAQUE SCÉNARIO se joue sur un dossier jetable à lui (préfixe `c192d000-0000-4000-8`, du cabinet de `test`, en trésorerie) et ses
-- trois échéances de 50 € (E1 le 05/03, E2 le 06/03, E3 le 07/03/2026, dans l'ordre de leurs identifiants) : la somme est 150 €.
-- Hier (coursesADeuxSessionsEtendues.sql, C1 et C2), les deux requêtes du navigateur laissaient 100 € ou 200 € pour 150.
--   R1. A réunit E1+E2, B réunit E2+E3 (E2 gardée par B) : B attend A, puis se refuse (E2 retirée depuis sa lecture) — 150 € en deux.
--   R2. A réunit E1+E2, B réunit E3+E2 (les deux retirent E2) : B attend A, puis se refuse (E2 retirée) — 150 € en deux.
--   R3. A réunit E1+E2, B réunit E1+E3 (les deux gardent E1) : B attend A, puis se refuse (E1 changée depuis sa lecture).
--   R4. A réunit E1+E2, B réunit E2+E1 (croisées) : B attend A (E1, la plus petite, d'abord), puis se refuse (E2 retirée).
--   R5. A réunit E1+E2, B retire E2 par « Retirer » (`supprimer_echeance_cotisation`) : B attend A, puis se refuse (l'échéance n'est
--       plus là).
--   R6. A modifie E2 (« Modifier », la mise à jour sur sa version lue), B réunit E1+E2 : B attend A, puis se refuse (E2 changée) —
--       160 € en trois, rien de réuni.
--   R7. L'ORDRE TOTAL : E1 tenue par une troisième session ; A réunit E1+E2 et attend ; B réunit E2+E1 et attend (E1 d'abord, comme
--       A) ; E1 rendue : A passe, B se refuse — jamais un blocage mortel.
--   M1. UNE MUTATION qui doit mordre : R3 par une copie de la fonction sans le `for update` des deux échéances (dans un schéma jetable,
--       que la session de semis pose et retire) — B attend encore A (sa mise à jour), mais ne relit plus E1 : il la porte à 100 € sur
--       sa lecture d'avant et retire E3, il reste 100 € pour 150.
--   M2. … R7 par une copie qui verrouille la gardée d'abord : A tient E1 et attend E2, B tient E2 et attend E1 — un blocage mortel
--       (40P01), que la base rompt en refusant l'un des deux.
--   99. RIEN N'EST RESTÉ des dossiers jetables (la cascade), ni du schéma des mutations ; ceux qu'une partie interrompue aurait
--       laissés, la session de semis les retire d'abord, et une erreur en cours de partie les retire avant d'être redite
--       (ESSAI_INTERROMPU).
-- Sans la migration, une ligne dit que l'essai attend, et rien d'autre. Il refuse de se jouer sans le rôle `proprietaire`, que toute
-- réplique porte, ou sans l'extension dblink parmi celles que le serveur offre ; il la crée dans un schéma à lui, dans sa propre
-- transaction, annulée à la fin. Le bilan : `RÉUNION À DEUX SESSIONS : n contrôles · f en faute · m mutations sur 2 mordent`.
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
create schema essai_reunion_deux;
create extension dblink schema essai_reunion_deux;
set local search_path = public, essai_reunion_deux;

do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  fonction constant text := 'public.reunir_echeances_de_cotisation(uuid, uuid, uuid, jsonb, jsonb, jsonb)';
  -- Les verrous que M1 retire et que M2 retourne, au caractère près.
  verrou_premier constant text := 'where c.id = least(p_gardee_id, p_retiree_id) and c.dossier_id = p_dossier_id for update;';
  verrou_second constant text := 'where c.id = greatest(p_gardee_id, p_retiree_id) and c.dossier_id = p_dossier_id for update;';
  -- La version lue d'une échéance : la ligne au début de l'instruction de la session, sans son identifiant, son dossier ni sa
  -- création (ce que l'écran a lu avant le clic).
  lue constant text := $q$(select to_jsonb(c) - 'id' - 'dossier_id' - 'created_at' from cotisations_declarees c where c.id = '{X}')$q$;
  -- Réunir {G} et {R} par la fonction {F}, la somme nommée : 100 € à la date de la gardée {J}.
  reunir constant text := $q$select {F}('{D}', '{G}', '{R}', {LG}, {LR}, '{"echeance":"{J}","montant_appele":100,"montant_verse":null,"montant_csg_crds":null,"previsionnel":false,"organisme":null,"annee_payee":null,"nature":null,"part_regularisation":null,"montant_autres_impots":null}'::jsonb)::text$q$;
  etat constant text := $q$select coalesce(sum(montant_appele), 0)::text || '/' || count(*) from cotisations_declarees where dossier_id = '{D}'$q$;
  connexion text := format('host=%s port=%s dbname=%s user=%s application_name=essai_reunion_deux',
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
  tenir text;
  pid_a integer;
  pid_b integer;
  bloque boolean;
  bloque_a boolean;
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
  sans_verrou text;
  gardee_d_abord text;
  retrait text;
  -- Un geste de réunion : {F} la fonction, {G} la gardée et {J} sa date, {R} l'autre.
  function_publique constant text := 'public.reunir_echeances_de_cotisation';
begin
  if to_regprocedure(fonction) is null then
    perform set_config('essai.reunion_deux', jsonb_build_array(jsonb_build_object('controle',
      '0. EN ATTENTE de la migration reunion_des_echeances_de_cotisation (COURSES3-Q1, n° 192)', 'ok', true,
      'observe', 'absente : l''essai se joue dès qu''elle est en base', 'morsure', ''))::text, true);
    return;
  end if;
  if cabinet is null or not exists (select 1 from auth.users where id = chef::uuid) then
    raise exception 'ESSAI_IMPOSSIBLE : le dossier test ou son chef de cabinet manque à cette réplique : rien n''est écrit.';
  end if;
  if strpos(pg_get_functiondef(to_regprocedure(fonction)), verrou_premier) = 0 or strpos(pg_get_functiondef(to_regprocedure(fonction)), verrou_second) = 0 then
    raise exception 'ESSAI_SANS_ANCRE : la fonction ne porte plus ses deux verrous ; les mutations ne se posent pas.';
  end if;
  for i in 1 .. 12 loop
    jetables := jetables || ('c192d000-0000-4000-8000-0000000000' || lpad(to_hex(i), 2, '0'));
  end loop;
  retrait := format('begin; select set_config(%L, %L, true); delete from dossiers where id = any (%L::uuid[]); commit;', 'request.jwt.claims',
    json_build_object('sub', chef, 'role', 'authenticated')::text, jetables);
  sans_verrou := replace(replace(replace(pg_get_functiondef(to_regprocedure(fonction)),
    'FUNCTION public.reunir_echeances_de_cotisation(', 'FUNCTION essai_reunion_192_mutee.sans_verrou('),
    verrou_premier, replace(verrou_premier, ' for update;', ';')), verrou_second, replace(verrou_second, ' for update;', ';'));
  gardee_d_abord := replace(replace(replace(pg_get_functiondef(to_regprocedure(fonction)),
    'FUNCTION public.reunir_echeances_de_cotisation(', 'FUNCTION essai_reunion_192_mutee.gardee_d_abord('),
    verrou_premier, replace(verrou_premier, 'least(p_gardee_id, p_retiree_id)', 'p_gardee_id')),
    verrou_second, replace(verrou_second, 'greatest(p_gardee_id, p_retiree_id)', 'p_retiree_id'));

  -- {n, le geste de A, celui de B, l'échéance que la session de semis tient (R7, M2), ce qui est établi — B attend-il A, l'issue de
  -- A et celle de B (« ok:<rendu> » ou « refus:<début du message> »), l'état}.
  scenarios := jsonb_build_array(
    jsonb_build_object('n', 'R1. A réunit E1+E2, B réunit E2+E3 (E2 gardée par B) : B attend A, puis se refuse — 150 € en deux échéances',
      'a', 'reunir:{E1}:{E2}', 'b', 'reunir:{E2}:{E3}', 'bloque', true, 'issue_a', 'ok:',
      'issue_b', 'refus:L''échéance du 06/03/2026 a été retirée depuis la lecture de la liste', 'attendu', '150/2', 'genre', 'controle'),
    jsonb_build_object('n', 'R2. A réunit E1+E2, B réunit E3+E2 (les deux retirent E2) : B attend A, puis se refuse — 150 € en deux',
      'a', 'reunir:{E1}:{E2}', 'b', 'reunir:{E3}:{E2}', 'bloque', true, 'issue_a', 'ok:',
      'issue_b', 'refus:L''échéance du 06/03/2026 a été retirée depuis la lecture de la liste', 'attendu', '150/2', 'genre', 'controle'),
    jsonb_build_object('n', 'R3. A réunit E1+E2, B réunit E1+E3 (les deux gardent E1) : B attend A, puis se refuse (E1 changée) — 150 € en deux',
      'a', 'reunir:{E1}:{E2}', 'b', 'reunir:{E1}:{E3}', 'bloque', true, 'issue_a', 'ok:',
      'issue_b', 'refus:L''échéance du 05/03/2026 a changé depuis la lecture de la liste', 'attendu', '150/2', 'genre', 'controle'),
    jsonb_build_object('n', 'R4. A réunit E1+E2, B réunit E2+E1 (croisées) : B attend A, puis se refuse (E2 retirée) — 150 € en deux',
      'a', 'reunir:{E1}:{E2}', 'b', 'reunir:{E2}:{E1}', 'bloque', true, 'issue_a', 'ok:',
      'issue_b', 'refus:L''échéance du 06/03/2026 a été retirée depuis la lecture de la liste', 'attendu', '150/2', 'genre', 'controle'),
    jsonb_build_object('n', 'R5. A réunit E1+E2, B retire E2 par « Retirer » : B attend A, puis se refuse (l''échéance n''est plus là) — 150 € en deux',
      'a', 'reunir:{E1}:{E2}', 'b', $q$select supprimer_echeance_cotisation('{E2}')::text$q$, 'bloque', true, 'issue_a', 'ok:',
      'issue_b', 'refus:Accès refusé à cette échéance.', 'attendu', '150/2', 'genre', 'controle'),
    jsonb_build_object('n', 'R6. A modifie E2 (« Modifier », sur sa version lue), B réunit E1+E2 : B attend A, puis se refuse (E2 changée) — 160 € en trois',
      'a', $q$with u as (update cotisations_declarees set montant_appele = 60 where id = '{E2}' and montant_appele = 50 and montant_verse is null
          and montant_csg_crds is null and previsionnel = false and paiement_personnel_le is null returning 1) select count(*)::text from u$q$,
      'b', 'reunir:{E1}:{E2}', 'bloque', true, 'issue_a', 'ok:1',
      'issue_b', 'refus:L''échéance du 06/03/2026 a changé depuis la lecture de la liste', 'attendu', '160/3', 'genre', 'controle'),
    jsonb_build_object('n', 'R7. l''ordre total : E1 tenue par une troisième session, A réunit E1+E2, B réunit E2+E1 ; E1 rendue, A passe, B se refuse — aucun blocage mortel',
      'a', 'reunir:{E1}:{E2}', 'b', 'reunir:{E2}:{E1}', 'tenir', '{E1}', 'bloque', true, 'issue_a', 'ok:',
      'issue_b', 'refus:L''échéance du 06/03/2026 a été retirée depuis la lecture de la liste', 'attendu', '150/2', 'genre', 'controle'),
    jsonb_build_object('n', 'M1. R3 par une copie sans le for update des deux échéances : B ne relit plus E1, la porte à 100 € et retire E3 — 100 € pour 150',
      'a', 'reunir:{E1}:{E2}', 'b', 'sans_verrou:{E1}:{E3}', 'attendu', '150/2', 'genre', 'mutation'),
    jsonb_build_object('n', 'M2. R7 par une copie qui verrouille la gardée d''abord : un blocage mortel (40P01), l''un des deux refusé par la base',
      'a', 'gardee_d_abord:{E1}:{E2}', 'b', 'gardee_d_abord:{E2}:{E1}', 'tenir', '{E1}', 'attendu', 'sans blocage mortel', 'genre', 'mutation'));

  -- Les trois sessions : le semis et le retrait (le super-utilisateur, hors de la RLS, chaque transaction validée), puis A et B.
  perform dblink_connect('cr_semis', connexion);
  perform dblink_connect('cr_a', connexion);
  perform dblink_connect('cr_b', connexion);
  perform dblink_exec(c, 'set client_min_messages = warning') from unnest(array['cr_semis', 'cr_a', 'cr_b']) c;
  select x.pid into pid_a from dblink('cr_a', 'select pg_backend_pid()') as x(pid integer);
  select x.pid into pid_b from dblink('cr_b', 'select pg_backend_pid()') as x(pid integer);
  perform dblink_exec('cr_semis', retrait);
  perform dblink_exec('cr_semis', 'drop schema if exists essai_reunion_192_mutee cascade');
  -- Les copies mutées, posées et validées par le semis (A et B ne voient que ce qui est validé), retirées à la fin.
  perform dblink_exec('cr_semis', 'begin; create schema essai_reunion_192_mutee; grant usage on schema essai_reunion_192_mutee to authenticated; '
    || sans_verrou || '; ' || gardee_d_abord || '; grant execute on all functions in schema essai_reunion_192_mutee to authenticated; commit;');

  begin
    for sc in select * from jsonb_array_elements(scenarios) loop
      rang := rang + 1;
      rr := lpad(to_hex(rang), 2, '0');
      d := jetables[rang];
      ids := jsonb_build_object('D', d, 'E1', 'c192d000-0000-4000-8100-0000000000' || rr, 'E2', 'c192d000-0000-4000-8200-0000000000' || rr,
        'E3', 'c192d000-0000-4000-8300-0000000000' || rr);
      -- Un geste « fonction:gardée:autre » devient l'appel tel que l'application l'envoie ; tout autre texte se joue tel quel.
      sql_a := sc->>'a';
      sql_b := sc->>'b';
      for i in 1 .. 2 loop
        t := case i when 1 then sql_a else sql_b end;
        if t ~ '^[a-z_]+:\{E[123]\}:\{E[123]\}$' then
          t := replace(replace(replace(replace(replace(replace(reunir,
              '{F}', case split_part(t, ':', 1) when 'reunir' then function_publique else 'essai_reunion_192_mutee.' || split_part(t, ':', 1) end),
              '{LG}', replace(lue, '{X}', split_part(t, ':', 2))), '{LR}', replace(lue, '{X}', split_part(t, ':', 3))),
              '{J}', case split_part(t, ':', 2) when '{E1}' then '2026-03-05' when '{E2}' then '2026-03-06' else '2026-03-07' end),
              '{G}', split_part(t, ':', 2)), '{R}', split_part(t, ':', 3));
        end if;
        if i = 1 then sql_a := t; else sql_b := t; end if;
      end loop;
      tenir := sc->>'tenir';
      detail := etat;
      t := format($s$begin;
        insert into dossiers (id, nom, cabinet_id, mode_comptable, statut_tva) values ('{D}', 'ESSAI REUNION A DEUX %s', %L, 'tresorerie', 'franchise');
        insert into cotisations_declarees (id, dossier_id, echeance, montant_appele) values
          ('{E1}', '{D}', '2026-03-05', 50), ('{E2}', '{D}', '2026-03-06', 50), ('{E3}', '{D}', '2026-03-07', 50);
        commit;$s$, rr, cabinet);
      for k, val in select * from jsonb_each_text(ids) loop
        t := replace(t, '{' || k || '}', val);
        sql_a := replace(sql_a, '{' || k || '}', val);
        sql_b := replace(sql_b, '{' || k || '}', val);
        tenir := replace(tenir, '{' || k || '}', val);
        detail := replace(detail, '{' || k || '}', val);
      end loop;
      perform dblink_exec('cr_semis', t);

      perform dblink_exec(c, 'begin') from unnest(array['cr_a', 'cr_b']) c;
      perform dblink_exec(c, 'set local role authenticated') from unnest(array['cr_a', 'cr_b']) c;
      perform x.v from unnest(array['cr_a', 'cr_b']) c, dblink(c, format('select set_config(%L, %L, true)', 'request.jwt.claims',
        json_build_object('sub', chef, 'role', 'authenticated')::text)) as x(v text);
      res_a := null; erreur_a := null; res_b := null; erreur_b := null; bloque := false; bloque_a := false;
      if tenir is null then
        -- La course : A réunit sans valider ; B réunit à son tour ; B attend-il A ? A valide ; B finit et valide.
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
      else
        -- L'ordre total : la session de semis tient {tenir} ; A, puis B, attendent ; elle la rend ; A et B finissent.
        perform dblink_exec('cr_semis', 'begin');
        perform x.v from dblink('cr_semis', format('select id::text from cotisations_declarees where id = %L for update', tenir)) as x(v text);
        perform dblink_send_query('cr_a', sql_a);
        for i in 1 .. 200 loop
          exit when exists (select 1 from unnest(pg_blocking_pids(pid_a)));
          perform pg_sleep(0.025);
        end loop;
        bloque_a := exists (select 1 from unnest(pg_blocking_pids(pid_a)));
        perform dblink_send_query('cr_b', sql_b);
        for i in 1 .. 200 loop
          exit when exists (select 1 from unnest(pg_blocking_pids(pid_b)));
          perform pg_sleep(0.025);
        end loop;
        bloque := bloque_a and exists (select 1 from unnest(pg_blocking_pids(pid_b)));
        perform dblink_exec('cr_semis', 'commit');
        select x.r into res_a from dblink_get_result('cr_a', false) as x(r text);
        erreur_a := nullif(dblink_error_message('cr_a'), 'OK');
        perform x.r from dblink_get_result('cr_a', false) as x(r text);
        perform dblink_exec('cr_a', case when erreur_a is null then 'commit' else 'rollback' end);
      end if;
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
          and issue_a like replace(replace(sc->>'issue_a', '%', '\%'), '_', '\_') || '%'
          and issue_b like replace(replace(sc->>'issue_b', '%', '\%'), '_', '\_') || '%'
          and etat_lu is not distinct from sc->>'attendu';
        verdicts := verdicts || jsonb_build_object('controle', sc->>'n', 'ok', ok, 'observe', detail, 'morsure', '');
      else
        nb_mutations := nb_mutations + 1;
        -- M1 mord sur l'état ; M2 sur un blocage mortel, que la base rompt (40P01) : l'état, lui, reste celui de la réunion passée.
        mord := case when sc->>'attendu' = 'sans blocage mortel'
                  then issue_a || issue_b ~* '(deadlock|blocage mortel|interblocage)'
                  else etat_lu is distinct from sc->>'attendu' end;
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
    perform dblink_exec('cr_semis', 'drop schema if exists essai_reunion_192_mutee cascade');
    perform dblink_disconnect(c) from unnest(array['cr_semis', 'cr_a', 'cr_b']) c;
    raise exception 'ESSAI_INTERROMPU : % — les dossiers jetables et les copies mutées sont retirés.', erreur_b;
  end;

  -- ══ 99. Le retrait des dossiers jetables (la cascade) et des copies mutées, et rien n'est resté ══
  perform dblink_exec('cr_semis', retrait);
  perform dblink_exec('cr_semis', 'drop schema if exists essai_reunion_192_mutee cascade');
  select concat_ws('/', (select count(*) from dossiers where id = any (jetables::uuid[])),
      (select count(*) from cotisations_declarees where dossier_id = any (jetables::uuid[])),
      (select count(*) from pg_namespace where nspname = 'essai_reunion_192_mutee'))
    into restes;
  verdicts := verdicts || jsonb_build_object('controle', '99. rien n''est resté des dossiers jetables, ni les copies mutées',
    'observe', restes, 'ok', restes = '0/0/0', 'morsure', '');
  perform dblink_disconnect(c) from unnest(array['cr_semis', 'cr_a', 'cr_b']) c;
  verdicts := verdicts || jsonb_build_object('controle', format('RÉUNION À DEUX SESSIONS : %s contrôles · %s en faute · %s mutations sur %s mordent',
      (select count(*) from jsonb_array_elements(verdicts) v where not (v->>'controle' like 'M%')),
      (select count(*) from jsonb_array_elements(verdicts) v where not (v->>'controle' like 'M%') and not (v->>'ok')::boolean),
      nb_mordent, nb_mutations),
    'ok', nb_mordent = 2 and nb_mutations = 2
      and not exists (select 1 from jsonb_array_elements(verdicts) v where not (v->>'controle' like 'M%') and not (v->>'ok')::boolean),
    'observe', '', 'morsure', '');
  perform set_config('essai.reunion_deux', verdicts::text, true);
end $essai$;

select x.controle, x.ok, x.observe, x.morsure
from jsonb_to_recordset(current_setting('essai.reunion_deux')::jsonb) as x(controle text, ok boolean, observe text, morsure text);
rollback;
