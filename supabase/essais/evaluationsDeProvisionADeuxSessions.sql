-- LA CHAÎNE DES ÉVALUATIONS D'UNE PROVISION À DEUX SESSIONS : l'évaluation d'un exercice et le retrait de la précédente se
-- suivent (prep-16#2, la préparée 16 `provisions`, INV4, reprise le 01/01/2027, pas appliquée :
-- supabase/preparees/20261112230000_provisions.sql ; son retour : supabase/preparees/retour/) — SUR UNE RÉPLIQUE SEULEMENT, par
-- psql (`-f`, sans `-1` : le fichier ouvre et ANNULE sa propre transaction, et trois sessions de plus, par dblink, sèment,
-- écrivent, valident et retirent des dossiers jetables). À rejouer après toute migration qui touche
-- `enregistrer_evaluation_provision`, `retirer_operation_inventaire` ou la garde des évaluations. Le récit : HISTORIQUE.md,
-- « 01/01/2027 — LES PRÉPARÉES DE L'INVENTAIRE : LE MODÈLE DU CABINET, LA PIÈCE CITÉE, LA CHAÎNE DES ÉVALUATIONS ».
--
-- LA COURSE, qu'un essai d'une seule session ne sait pas jouer : le chef du cabinet du dossier `test`, sous la RLS dans les deux
-- sessions (`authenticated`, ses claims), évalue une provision pour risques sur 2026 (la session A : la cible à 600,00 €, une
-- reprise de 400,00 € composée sur l'évaluation de 2025 à 1 000,00 €) pendant que la session B retire l'évaluation de 2025
-- (`retirer_operation_inventaire`, d'INV2, qui ne prend pas le verrou des provisions du dossier). L'évaluation de 2026 se compte
-- PAR DIFFÉRENCE sur celle de 2025 : si le retrait et l'évaluation validaient tous deux, 2026 porterait une reprise calculée sur
-- une évaluation qui n'existe plus, et le 151 du brouillon mentirait jusqu'à la validation. Chaque dossier jetable (préfixe
-- `7e9e7100-0000-4000-8000`, du cabinet de `test`, en engagement) porte la provision et son évaluation de 2025, écrites et
-- validées par les fonctions avant la course.
--   1. LE CATALOGUE : le verrou PARTAGÉ de la précédente pris dans `enregistrer_evaluation_provision`, après le verrou des
--      provisions du dossier, avant la lecture de la provision soldée (l'étape 8) et celle de la précédente (l'étape 11).
--   2. A D'ABORD : A évalue 2026 sans valider ; B retire 2025 et attend A (`pg_blocking_pids`) ; A valide ; B est refusé sous les
--      mots de la garde de la chaîne (23514 en base) — 2025 et 2026 restent.
--   3. B D'ABORD : B retire 2025 sans valider ; A évalue 2026 et attend B ; B valide ; A relit l'état neuf et son écriture, composée
--      sur 2025, est refusée sous les mots de la recomposition (22023 en base) — aucune évaluation ne reste.
--   M1 à M3, TROIS MUTATIONS qui doivent mordre, le corps relu au catalogue et copié dans une fonction TEMPORAIRE de la session A
--      (rien ne se valide du corps muté, il disparaît avec elle) : M1 le verrou retiré, A d'abord, et M2 le même, B d'abord — rien
--      n'attend, 2026 reste seule ; M3 le verrou pris APRÈS la lecture de la précédente, B d'abord — A attend, puis écrit sur ce
--      qu'il a lu avant : 2026 reste seule.
--   99. RIEN N'EST RESTÉ des dossiers jetables, que la session de semis retire à la fin (la cascade) ; ceux qu'une partie
--      interrompue aurait laissés, elle les retire d'abord, et une erreur en cours de partie les retire avant d'être redite
--      (ESSAI_INTERROMPU).
-- Sans la préparée 16, une ligne EN ATTENTE, juste, et rien d'autre. Il refuse de se jouer sans le rôle `proprietaire`, que toute
-- réplique porte, ou sans l'extension dblink parmi celles que le serveur offre ; il la crée dans un schéma à lui, dans sa propre
-- transaction, annulée à la fin : ni l'extension ni le schéma ne restent. Le bilan : `CHAÎNE DES ÉVALUATIONS À DEUX SESSIONS : n
-- contrôles · f en faute · m mutations sur 3 mordent`.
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
create schema essai_chaine_pv;
create extension dblink schema essai_chaine_pv;
set local search_path = public, essai_chaine_pv;

do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  jetables constant text[] := array['7e9e7100-0000-4000-8000-0000000000d1', '7e9e7100-0000-4000-8000-0000000000d2',
    '7e9e7100-0000-4000-8000-0000000000d3', '7e9e7100-0000-4000-8000-0000000000d4', '7e9e7100-0000-4000-8000-0000000000d5'];
  -- Le verrou de la précédente (prep-16#2), tel que la préparée l'écrit ; la lecture de la précédente (l'étape 11).
  verrou constant text := 'perform 1 from public.operations_inventaire o
   where o.provision_id = v_provision.id and o.exercice < v_exercice order by o.exercice desc limit 1 for share;';
  provisions_du_dossier constant text := 'perform pg_advisory_xact_lock(hashtextextended(''provisions|'' || p_dossier_id::text, 0));';
  soldee constant text := '-- 8. La provision soldée';
  lecture constant text := 'v_precedente := public.provision_cible_precedente(v_provision.id, v_exercice::integer);';
  -- Les mots de la base (src/lib/inventaire.ts et provisions.sql), au caractère près.
  m_chaine constant text := 'Cette provision est évaluée sur un exercice plus récent : seule sa dernière évaluation change.';
  m_ecritures constant text := 'Les écritures proposées ne sont pas celles de l’évaluation : les recomposer.';
  provision constant jsonb := '{"genre": "risque", "compte_provision": "151100", "objet": "Litige essai", "ouverte_en": 2025}';
  ec25 constant jsonb := '[{"date": "2025-12-31", "journal": "OD", "libelle": "Dotation 31/12/2025 — Provision pour risques — Litige essai", "lignes": [{"compte": "681500", "sens": "debit", "centimes": 100000}, {"compte": "151100", "sens": "credit", "centimes": 100000}]}]';
  ec26 constant jsonb := '[{"date": "2026-12-31", "journal": "OD", "libelle": "Reprise 31/12/2026 — Provision pour risques — Litige essai", "lignes": [{"compte": "151100", "sens": "debit", "centimes": 40000}, {"compte": "781500", "sens": "credit", "centimes": 40000}]}]';
  connexion text := format('host=%s port=%s dbname=%s user=%s application_name=essai_chaine_pv',
    split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port'), current_database(), current_user);
  claims text := json_build_object('sub', chef, 'role', 'authenticated')::text;
  corps text;
  scenarios jsonb;
  sc jsonb;
  d text;
  p text;
  e25 text;
  evaluer text;
  retirer text;
  premier text;
  second text;
  appel_premier text;
  appel_second text;
  pid_premier integer;
  pid_second integer;
  pid_a integer;
  pid_b integer;
  bloque boolean;
  bloqueurs text;
  erreur text;
  restent text;
  detail text;
  ok boolean;
  mord boolean;
  rang integer := 0;
  restes text;
  verdicts jsonb := '[]'::jsonb;
  nb_mutations integer := 0;
  nb_mordent integer := 0;
begin
  select p2.prosrc into corps from pg_proc p2
   where p2.oid = to_regprocedure('public.enregistrer_evaluation_provision(uuid, jsonb, jsonb, integer)');
  if corps is null then
    perform set_config('essai.chaine_pv', jsonb_build_array(jsonb_build_object('controle',
      '0. EN ATTENTE de la préparée 16 (INV4, provisions) : enregistrer_evaluation_provision n''est pas en base', 'ok', true,
      'observe', '', 'morsure', ''))::text, true);
    return;
  end if;

  -- Les trois sessions : le semis et le retrait (le super-utilisateur, hors de la RLS, chaque instruction validée d'elle-même),
  -- puis A et B, qui écrivent sous la RLS.
  perform dblink_connect('cpv_semis', connexion);
  perform dblink_connect('cpv_a', connexion);
  perform dblink_connect('cpv_b', connexion);
  perform dblink_exec(c, 'set client_min_messages = warning') from unnest(array['cpv_semis', 'cpv_a', 'cpv_b']) c;
  select x.pid into pid_a from dblink('cpv_a', 'select pg_backend_pid()') as x(pid integer);
  select x.pid into pid_b from dblink('cpv_b', 'select pg_backend_pid()') as x(pid integer);
  -- Ce qu'une partie interrompue aurait laissé de ses dossiers jetables, retiré d'abord (la cascade).
  perform dblink_exec('cpv_semis', format('delete from dossiers where id = any (%L::uuid[])', jetables));

  begin
    -- Les scénarios : {n, le dossier jetable, qui passe le premier, le corps muté de l'évaluation (nul : la fonction en base),
    -- ce qui doit rester et le refus attendu du second ; une mutation mord quand 2026 reste seule}.
    scenarios := jsonb_build_array(
      jsonb_build_object('n', '2. A d''abord : B attend A, puis la garde de la chaîne le refuse — 2025 et 2026 restent',
        'dossier', jetables[1], 'premier', 'A', 'mute', null, 'restent', '2025,2026', 'refus', m_chaine, 'genre', 'controle'),
      jsonb_build_object('n', '3. B d''abord : A attend B, puis son écriture composée sur 2025 est refusée — aucune évaluation ne reste',
        'dossier', jetables[2], 'premier', 'B', 'mute', null, 'restent', '', 'refus', m_ecritures, 'genre', 'controle'),
      jsonb_build_object('n', 'M1. le verrou de la précédente retiré, A d''abord : B n''attend rien, 2026 reste seule',
        'dossier', jetables[3], 'premier', 'A', 'mute', replace(corps, verrou, ''), 'genre', 'mutation'),
      jsonb_build_object('n', 'M2. le verrou de la précédente retiré, B d''abord : A n''attend rien, 2026 reste seule',
        'dossier', jetables[4], 'premier', 'B', 'mute', replace(corps, verrou, ''), 'genre', 'mutation'),
      jsonb_build_object('n', 'M3. le verrou pris après la lecture de la précédente, B d''abord : A attend, puis écrit sur ce qu''il a lu — 2026 reste seule',
        'dossier', jetables[5], 'premier', 'B', 'mute', replace(replace(corps, verrou, ''), lecture, lecture || chr(10) || '  ' || verrou),
        'genre', 'mutation'));

    -- ══ 1. Le catalogue ══
    verdicts := verdicts || jsonb_build_object('controle',
      '1. le verrou partagé de la précédente, après celui des provisions du dossier, avant la lecture de la provision soldée et de la précédente',
      'observe', format('verrou à %s, provisions du dossier à %s, étape 8 à %s, lecture de la précédente à %s',
        position(verrou in corps), position(provisions_du_dossier in corps), position(soldee in corps), position(lecture in corps)),
      'ok', position(verrou in corps) > 0 and position(provisions_du_dossier in corps) > 0
        and position(provisions_du_dossier in corps) < position(verrou in corps)
        and position(verrou in corps) < position(soldee in corps) and position(soldee in corps) < position(lecture in corps),
      'morsure', '');

    for sc in select * from jsonb_array_elements(scenarios) loop
      d := sc->>'dossier';
      rang := rang + 1;
      -- La graine : le dossier, validé par la session de semis ; la provision et son évaluation de 2025, écrites par le chef
      -- sous la RLS (la session A), validées.
      perform dblink_exec('cpv_semis', format('insert into dossiers (id, nom, cabinet_id, mode_comptable, statut_tva) values (%L, %L, %L, ''engagement'', ''redevable'')',
        d, 'ESSAI CHAINE PV ' || rang, cabinet));
      perform dblink_exec('cpv_a', 'begin');
      perform dblink_exec('cpv_a', 'set local role authenticated');
      perform x.v from dblink('cpv_a', format('select set_config(%L, %L, true)', 'request.jwt.claims', claims)) as x(v text);
      select x.v into p from dblink('cpv_a', format('select public.enregistrer_provision(%L::uuid, %L::jsonb, null)::text', d, provision)) as x(v text);
      select x.v into e25 from dblink('cpv_a', format('select public.enregistrer_evaluation_provision(%L::uuid, %L::jsonb, %L::jsonb, null)::text',
        d, jsonb_build_object('provision_id', p, 'exercice', 2025, 'cible_centimes', 100000), ec25)) as x(v text);
      perform dblink_exec('cpv_a', 'commit');
      -- L'évaluation de 2026 : la fonction en base, ou son corps muté, copié dans une fonction temporaire de A.
      if sc->>'mute' is null then
        evaluer := format('select public.enregistrer_evaluation_provision(%L::uuid, %L::jsonb, %L::jsonb, null)::text',
          d, jsonb_build_object('provision_id', p, 'exercice', 2026, 'cible_centimes', 60000), ec26);
      else
        nb_mutations := nb_mutations + 1;
        perform dblink_exec('cpv_a', 'create or replace function pg_temp.enregistrer_evaluation_provision_mutee(p_dossier_id uuid, p_evaluation jsonb, p_ecritures jsonb, p_version_lue integer) returns uuid language plpgsql security definer set search_path = public as $mute$'
                               || (sc->>'mute') || '$mute$; grant execute on function pg_temp.enregistrer_evaluation_provision_mutee(uuid, jsonb, jsonb, integer) to authenticated');
        evaluer := format('select pg_temp.enregistrer_evaluation_provision_mutee(%L::uuid, %L::jsonb, %L::jsonb, null)::text',
          d, jsonb_build_object('provision_id', p, 'exercice', 2026, 'cible_centimes', 60000), ec26);
      end if;
      retirer := format('select public.retirer_operation_inventaire(%L::uuid, 1)::text', e25);
      if sc->>'premier' = 'A' then
        premier := 'cpv_a'; second := 'cpv_b'; appel_premier := evaluer; appel_second := retirer; pid_premier := pid_a; pid_second := pid_b;
      else
        premier := 'cpv_b'; second := 'cpv_a'; appel_premier := retirer; appel_second := evaluer; pid_premier := pid_b; pid_second := pid_a;
      end if;
      -- La course : le premier écrit sans valider ; le second écrit à son tour ; on regarde s'il attend le premier ; le premier
      -- valide ; le second finit, et valide s'il n'est pas refusé.
      perform dblink_exec(c, 'begin') from unnest(array['cpv_a', 'cpv_b']) c;
      perform dblink_exec(c, 'set local role authenticated') from unnest(array['cpv_a', 'cpv_b']) c;
      perform x.v from unnest(array['cpv_a', 'cpv_b']) c,
        lateral dblink(c, format('select set_config(%L, %L, true)', 'request.jwt.claims', claims)) as x(v text);
      perform x.v from dblink(premier, appel_premier) as x(v text);
      perform dblink_send_query(second, appel_second);
      bloque := false;
      bloqueurs := null;
      for i in 1 .. 200 loop
        select string_agg(b::text, ',') into bloqueurs from unnest(pg_blocking_pids(pid_second)) b;
        if bloqueurs is not null then
          bloque := true;
          exit;
        end if;
        exit when dblink_is_busy(second) = 0;
        perform pg_sleep(0.025);
      end loop;
      perform dblink_exec(premier, 'commit');
      perform x.v from dblink_get_result(second, false) as x(v text);
      -- Le refus du second, sa première ligne seule, sans le préfixe du serveur.
      erreur := regexp_replace(split_part(nullif(dblink_error_message(second), 'OK'), chr(10), 1), '^ERROR:\s+', '');
      perform x.v from dblink_get_result(second, false) as x(v text);
      perform dblink_exec(second, case when erreur is null then 'commit' else 'rollback' end);
      -- Ce qui reste des évaluations de la provision, validé des deux côtés.
      select coalesce(string_agg(o.exercice::text, ',' order by o.exercice), '') into restent
        from operations_inventaire o where o.provision_id = p::uuid;
      detail := format('restent : %s ; le second (%s) %s ; il %s', coalesce(nullif(restent, ''), 'aucune'),
        case when second = 'cpv_a' then 'A, l''évaluation' else 'B, le retrait' end,
        coalesce('refusé : ' || erreur, 'passé'),
        case when bloque then 'a attendu (' || bloqueurs || case when bloqueurs = pid_premier::text then ', le premier' else '' end || ')' else 'n''a rien attendu' end);
      if sc->>'genre' = 'controle' then
        ok := restent = sc->>'restent' and bloque and bloqueurs = pid_premier::text
          and erreur is not null and position(sc->>'refus' in erreur) > 0;
        verdicts := verdicts || jsonb_build_object('controle', sc->>'n', 'ok', ok, 'observe', detail, 'morsure', '');
      else
        mord := restent = '2026' and erreur is null and (sc->>'mute') is distinct from corps;
        nb_mordent := nb_mordent + mord::integer;
        verdicts := verdicts || jsonb_build_object('controle', sc->>'n', 'ok', mord, 'observe', detail,
          'morsure', case when mord then 'la mutation mord' else 'NE MORD PAS' end);
      end if;
    end loop;
  exception when others then
    -- Une partie interrompue : les sessions remises au repos, les dossiers jetables retirés, puis l'erreur redite.
    get stacked diagnostics erreur = message_text;
    begin
      for c in 1 .. 2 loop
        if dblink_is_busy((array['cpv_a', 'cpv_b'])[c]) = 1 then
          perform dblink_cancel_query((array['cpv_a', 'cpv_b'])[c]);
        end if;
        perform x.v from dblink_get_result((array['cpv_a', 'cpv_b'])[c], false) as x(v text);
        perform x.v from dblink_get_result((array['cpv_a', 'cpv_b'])[c], false) as x(v text);
      end loop;
    exception when others then null;
    end;
    begin perform dblink_exec('cpv_b', 'rollback'); exception when others then null; end;
    begin perform dblink_exec('cpv_a', 'rollback'); exception when others then null; end;
    begin perform dblink_exec('cpv_semis', 'rollback'); exception when others then null; end;
    perform dblink_exec('cpv_semis', format('delete from dossiers where id = any (%L::uuid[])', jetables));
    perform dblink_disconnect(c) from unnest(array['cpv_semis', 'cpv_a', 'cpv_b']) c;
    raise exception 'ESSAI_INTERROMPU : % — les dossiers jetables sont retirés.', erreur;
  end;

  -- ══ 99. Le retrait des dossiers jetables (la cascade), et rien n'est resté ══
  perform dblink_exec('cpv_semis', format('delete from dossiers where id = any (%L::uuid[])', jetables));
  select concat_ws('/', (select count(*) from dossiers where id = any (jetables::uuid[])),
      (select count(*) from provisions where dossier_id = any (jetables::uuid[])),
      (select count(*) from operations_inventaire where dossier_id = any (jetables::uuid[])),
      (select count(*) from ecritures_brouillon where dossier_id = any (jetables::uuid[])))
    into restes;
  verdicts := verdicts || jsonb_build_object('controle', '99. rien n''est resté des dossiers jetables',
    'observe', restes, 'ok', restes = '0/0/0/0', 'morsure', '');
  perform dblink_disconnect(c) from unnest(array['cpv_semis', 'cpv_a', 'cpv_b']) c;
  verdicts := verdicts || jsonb_build_object('controle', format('CHAÎNE DES ÉVALUATIONS À DEUX SESSIONS : %s contrôles · %s en faute · %s mutations sur %s mordent',
      (select count(*) from jsonb_array_elements(verdicts) v where not (v->>'controle' like 'M%')),
      (select count(*) from jsonb_array_elements(verdicts) v where not (v->>'controle' like 'M%') and not (v->>'ok')::boolean),
      nb_mordent, nb_mutations),
    'ok', nb_mordent = 3 and nb_mutations = 3
      and not exists (select 1 from jsonb_array_elements(verdicts) v where not (v->>'controle' like 'M%') and not (v->>'ok')::boolean),
    'observe', '', 'morsure', '');
  perform set_config('essai.chaine_pv', verdicts::text, true);
end $essai$;

select x.controle, x.ok, x.observe, x.morsure
from jsonb_to_recordset(current_setting('essai.chaine_pv')::jsonb) as x(controle text, ok boolean, observe text, morsure text)
order by case when x.controle like 'CHAÎNE%' then 2 when x.controle like 'M%' then 1 else 0 end,
         (regexp_match(x.controle, '^M?([0-9]+)'))[1]::int, x.controle;
rollback;
