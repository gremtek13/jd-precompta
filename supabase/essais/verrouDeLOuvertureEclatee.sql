-- LE VERROU DE L'OUVERTURE ÉCLATÉE : DEUX CLICS CONCURRENTS SE SUIVENT (la préparée n° 70 `verrou_de_l_ouverture_eclatee`,
-- préparée le 24/12/2026, pas appliquée : supabase/preparees/20261224100000_verrou_de_l_ouverture_eclatee.sql ; son retour :
-- supabase/preparees/retour/) — SUR UNE RÉPLIQUE SEULEMENT, par psql (`-f`, sans `-1` : le fichier ouvre et ANNULE sa propre
-- transaction, et trois sessions de plus, par dblink, sèment, cliquent, valident et retirent des dossiers jetables). À rejouer
-- après toute migration qui touche `ecrire_ouverture_eclatee`, sa garde ou `ouverture_eclatee_attendue`. Le récit : HISTORIQUE.md,
-- « 24/12/2026 — LE VERROU DE L'OUVERTURE ÉCLATÉE ».
--
-- LA COURSE se joue ici à DEUX SESSIONS, ce qu'un essai d'une seule session ne sait pas faire : le chef du cabinet du dossier
-- `test`, sous la RLS dans les deux (`authenticated`, ses claims), clique « Écrire » sur l'éclatement d'un même dossier ; la
-- session A écrit sans valider, la session B clique à son tour, puis A valide et B finit. Chaque dossier jetable (préfixe
-- `7e9e7000-0000-4000-8000`, du cabinet de `test`) porte un principal au 512000 et un second compte qui tient son 512200 depuis le
-- 01/01/2026, leurs relevés contrôlés du 31/12/2025 (1 000,00 € et 250,00 €), et la balance reprise au 01/01/2026 qui porte
-- 1 250,00 € au 512000 : l'éclatement attendu, deux lignes (le 512200 au débit, le 512000 au crédit, 250,00 €).
--   1. LE CATALOGUE : le clic en definer, son chemin fixé, à l'empreinte du corps de la n° 70, exécutable par `authenticated` et
--      pas par `anon` ; le verrou exclusif de l'éclatement pris après le verrou partagé de la validation, avant le retrait.
--   2. LE PREMIER CLIC des deux sessions, aucune ligne avant : B attend A (`pg_blocking_pids`), puis retire ce que A a écrit —
--      deux lignes, pas quatre.
--   3. LA RÉÉCRITURE des deux sessions sur l'éclatement déjà écrit : B attend A — deux lignes.
--   M1 à M3, TROIS MUTATIONS qui doivent mordre, le corps relu au catalogue et copié dans une fonction TEMPORAIRE de chacune des
--      deux sessions (rien ne se valide du corps muté, il disparaît avec elles) : M1 le verrou retiré, M2 le verrou pris APRÈS le
--      retrait, M3 le verrou partagé au lieu d'exclusif — chacune écrit QUATRE lignes.
--   99. RIEN N'EST RESTÉ des dossiers jetables, que la session de semis retire à la fin (la cascade) ; ceux qu'une partie
--      interrompue aurait laissés, elle les retire d'abord, et une erreur en cours de partie les retire avant d'être redite
--      (ESSAI_INTERROMPU).
-- Sans la migration (le clic au corps de 258, 9d9a87ab…), une ligne EN ATTENTE, qui joue la course sur ce corps et dit ce qu'elle a
-- vu (quatre lignes : la course établie), puis la 99. Il refuse de se jouer sans le rôle `proprietaire`, que toute réplique porte, ou
-- sans l'extension dblink parmi celles que le serveur offre ; il la crée dans un schéma à lui, dans sa propre transaction, annulée
-- à la fin : ni l'extension ni le schéma ne restent. Le bilan : `VERROU DE L'OUVERTURE ÉCLATÉE : n contrôles · f en faute · m
-- mutations sur 3 mordent`.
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
create schema essai_verrou_oe;
create extension dblink schema essai_verrou_oe;
set local search_path = public, essai_verrou_oe;

do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  prefixe constant text := '7e9e7000-0000-4000-8000-0000000000';
  jetables constant text[] := array['7e9e7000-0000-4000-8000-0000000000d1', '7e9e7000-0000-4000-8000-0000000000d2',
    '7e9e7000-0000-4000-8000-0000000000d3', '7e9e7000-0000-4000-8000-0000000000d4', '7e9e7000-0000-4000-8000-0000000000d5',
    '7e9e7000-0000-4000-8000-0000000000d6'];
  produit constant text := '9d9a87ab4176dc1cfeaee66d2fe33164';
  posee constant text := 'f839c9f55d87459b4ff6ee07ed4546e1';
  verrou constant text := 'perform pg_advisory_xact_lock(hashtextextended(''jd.ouverture_eclatee:'' || p_dossier_id::text, 0));';
  partage constant text := 'perform pg_advisory_xact_lock_shared(public.cle_validation(p_dossier_id));';
  retrait constant text := 'ouverture_compte_bancaire_id is not null;';
  connexion text := format('host=%s port=%s dbname=%s user=%s application_name=essai_verrou_oe',
    split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port'), current_database(), current_user);
  claims text := json_build_object('sub', chef, 'role', 'authenticated')::text;
  corps text;
  empreinte text;
  scenarios jsonb;
  sc jsonb;
  d text;
  s text;
  p text;
  bonne jsonb;
  appel text;
  mute text;
  pid_a integer;
  pid_b integer;
  bloque boolean;
  bloqueurs text;
  n_a integer;
  n_b integer;
  erreur_b text;
  lignes integer;
  detail text;
  ok boolean;
  mord boolean;
  rang integer := 0;
  restes text;
  verdicts jsonb := '[]'::jsonb;
  nb_mutations integer := 0;
  nb_mordent integer := 0;
begin
  select p2.prosrc into corps from pg_proc p2 where p2.oid = to_regprocedure('public.ecrire_ouverture_eclatee(uuid, integer, jsonb)');
  empreinte := md5(replace(coalesce(corps, ''), chr(13), ''));
  if empreinte is distinct from produit and empreinte is distinct from posee then
    perform set_config('essai.verrou_oe', jsonb_build_array(jsonb_build_object('controle',
      '0. le clic au corps de 258 ou à celui de la n° 70', 'ok', false, 'observe', 'son empreinte : ' || empreinte, 'morsure', ''))::text, true);
    return;
  end if;

  -- Les trois sessions : le semis et le retrait (le super-utilisateur, hors de la RLS, chaque instruction validée d'elle-même),
  -- puis A et B, qui cliquent sous la RLS.
  perform dblink_connect('voe_semis', connexion);
  perform dblink_connect('voe_a', connexion);
  perform dblink_connect('voe_b', connexion);
  perform dblink_exec(c, 'set client_min_messages = warning') from unnest(array['voe_semis', 'voe_a', 'voe_b']) c;
  select x.pid into pid_a from dblink('voe_a', 'select pg_backend_pid()') as x(pid integer);
  select x.pid into pid_b from dblink('voe_b', 'select pg_backend_pid()') as x(pid integer);
  -- Ce qu'une partie interrompue aurait laissé de ses dossiers jetables, retiré d'abord (la cascade).
  perform dblink_exec('voe_semis', format('delete from dossiers where id = any (%L::uuid[])', jetables));

  begin
    -- Les scénarios : {n, le dossier jetable, la fonction cliquée, son corps muté (nul : la fonction en base), un premier clic seul
    -- avant la course, les lignes attendues et si B doit attendre A ; une mutation mord quand elle écrit quatre lignes}.
    if empreinte = produit then
      scenarios := jsonb_build_array(jsonb_build_object('n', '0. EN ATTENTE de la préparée n° 70 verrou_de_l_ouverture_eclatee — la course jouée sur le corps de production (258)',
        'dossier', jetables[1], 'mute', null, 'avant', false, 'attendu', null, 'genre', 'attente'));
    else
      scenarios := jsonb_build_array(
        jsonb_build_object('n', '2. le premier clic des deux sessions, aucune ligne avant : B attend A, puis retire ce que A a écrit — deux lignes',
          'dossier', jetables[1], 'mute', null, 'avant', false, 'attendu', 2, 'bloque', true, 'genre', 'controle'),
        jsonb_build_object('n', '3. la réécriture des deux sessions sur l''éclatement écrit : B attend A — deux lignes',
          'dossier', jetables[2], 'mute', null, 'avant', true, 'attendu', 2, 'bloque', true, 'genre', 'controle'),
        jsonb_build_object('n', 'M1. le verrou de l''éclatement retiré : B n''attend rien, quatre lignes',
          'dossier', jetables[3], 'mute', replace(corps, verrou, ''), 'avant', false, 'genre', 'mutation'),
        jsonb_build_object('n', 'M2. le verrou pris après le retrait : B attend A pour insérer, son retrait passé — quatre lignes',
          'dossier', jetables[4], 'mute', replace(replace(corps, verrou, ''), retrait, retrait || chr(10) || '  ' || verrou), 'avant', false, 'genre', 'mutation'),
        jsonb_build_object('n', 'M3. le verrou de l''éclatement partagé au lieu d''exclusif : B n''attend rien, quatre lignes',
          'dossier', jetables[5], 'mute', replace(corps, verrou, replace(verrou, 'pg_advisory_xact_lock(', 'pg_advisory_xact_lock_shared(')),
          'avant', false, 'genre', 'mutation'));

      -- ══ 1. Le catalogue ══
      verdicts := verdicts || jsonb_build_object('controle',
        '1. le clic en definer, son chemin fixé, à l''empreinte du corps de la n° 70, exécutable par authenticated et pas par anon ; le verrou de l''éclatement après le verrou partagé, avant le retrait',
        'observe', (select p2.prosecdef::text || ' ' || array_to_string(p2.proconfig, ',') || ' ' || md5(replace(p2.prosrc, chr(13), ''))
                      from pg_proc p2 where p2.oid = 'public.ecrire_ouverture_eclatee(uuid, integer, jsonb)'::regprocedure)
          || ' ' || has_function_privilege('authenticated', 'public.ecrire_ouverture_eclatee(uuid, integer, jsonb)', 'execute')
          || ' ' || has_function_privilege('anon', 'public.ecrire_ouverture_eclatee(uuid, integer, jsonb)', 'execute')
          || ' ' || (position(partage in corps) < position(verrou in corps) and position(verrou in corps) < position('delete from public.ecritures_brouillon' in corps))::text,
        'ok', (select p2.prosecdef and p2.proconfig @> array['search_path=public'] from pg_proc p2
                where p2.oid = 'public.ecrire_ouverture_eclatee(uuid, integer, jsonb)'::regprocedure)
          and has_function_privilege('authenticated', 'public.ecrire_ouverture_eclatee(uuid, integer, jsonb)', 'execute')
          and not has_function_privilege('anon', 'public.ecrire_ouverture_eclatee(uuid, integer, jsonb)', 'execute')
          and position(partage in corps) > 0 and position(partage in corps) < position(verrou in corps)
          and position(verrou in corps) < position('delete from public.ecritures_brouillon' in corps),
        'morsure', '');
    end if;

    for sc in select * from jsonb_array_elements(scenarios) loop
      d := sc->>'dossier';
      p := replace(d, 'd', 'a');
      s := replace(d, 'd', 'b');
      -- La graine, validée par la session de semis.
      rang := rang + 1;
      perform dblink_exec('voe_semis', format($q$begin;
        insert into dossiers (id, nom, cabinet_id) values (%1$L, 'ESSAI VERROU OE ' || %5$s, %4$L);
        insert into comptes_bancaires (id, dossier_id, libelle, principal) values (%2$L, %1$L, 'Compte principal', true);
        insert into comptes_bancaires (id, dossier_id, libelle, compte, compte_propre_depuis, ouvert_le)
          values (%3$L, %1$L, 'ESSAI VERROU OE SECOND', '512200', '2026-01-01', '2024-06-01');
        insert into lignes_bancaires (dossier_id, compte_bancaire_id, date, libelle, montant, source_fichier)
          values (%1$L, %2$L, '2025-12-15', 'ESSAI', 100, 'essai_voe_p_dec.csv'), (%1$L, %3$L, '2025-12-10', 'ESSAI', 50, 'essai_voe_s_dec.csv');
        insert into controles_releves_bancaires (dossier_id, compte_bancaire_id, source_fichier, solde_initial, solde_final,
          somme_mouvements, ecart, coherent, periode_debut, periode_fin)
          values (%1$L, %2$L, 'essai_voe_p_dec.csv', 900, 1000, 100, 0, true, '2025-12-01', '2025-12-31'),
                 (%1$L, %3$L, 'essai_voe_s_dec.csv', 200, 250, 50, 0, true, '2025-12-01', '2025-12-31');
        insert into a_nouveaux (dossier_id, date, compte, compte_origine, libelle, sens, montant, source_nom, source_empreinte) values
          (%1$L, '2026-01-01', '512000', '512000', 'Banque', 'debit', 1250, 'balance.csv', repeat('c', 64)),
          (%1$L, '2026-01-01', '101000', '101000', 'Capital', 'credit', 1250, 'balance.csv', repeat('c', 64));
        commit;$q$, d, p, s, cabinet, rang));
      bonne := jsonb_build_array(
        jsonb_build_object('compte_bancaire_id', s, 'compte', '512200', 'sens', 'debit', 'montant', 250, 'libelle', 'Ouverture du 512200 au relevé du 31/12/2025'),
        jsonb_build_object('compte_bancaire_id', s, 'compte', '512000', 'sens', 'credit', 'montant', 250, 'libelle', 'Ouverture du 512200 au relevé du 31/12/2025'));
      -- La fonction cliquée : celle de la base, ou son corps muté, copié dans une fonction temporaire de A et de B.
      if sc->>'mute' is null then
        appel := format('select public.ecrire_ouverture_eclatee(%L, 2026, %L)', d, bonne);
      else
        nb_mutations := nb_mutations + 1;
        perform dblink_exec(c, 'create or replace function pg_temp.ecrire_ouverture_eclatee_mutee(p_dossier_id uuid, p_annee integer, p_ecritures jsonb) returns integer language plpgsql security definer set search_path = public as $mute$'
                               || (sc->>'mute') || '$mute$; grant execute on function pg_temp.ecrire_ouverture_eclatee_mutee(uuid, integer, jsonb) to authenticated')
          from unnest(array['voe_a', 'voe_b']) c;
        appel := format('select pg_temp.ecrire_ouverture_eclatee_mutee(%L, 2026, %L)', d, bonne);
      end if;
      -- Un premier clic seul, validé, avant la course (la réécriture).
      if (sc->>'avant')::boolean then
        perform dblink_exec('voe_a', 'begin');
        perform dblink_exec('voe_a', 'set local role authenticated');
        perform x.v from dblink('voe_a', format('select set_config(%L, %L, true)', 'request.jwt.claims', claims)) as x(v text);
        perform x.n from dblink('voe_a', appel) as x(n integer);
        perform dblink_exec('voe_a', 'commit');
      end if;
      -- La course : A clique sans valider ; B clique ; on regarde si B attend A ; A valide ; B finit et valide.
      perform dblink_exec(c, 'begin') from unnest(array['voe_a', 'voe_b']) c;
      perform dblink_exec(c, 'set local role authenticated') from unnest(array['voe_a', 'voe_b']) c;
      perform x.v from unnest(array['voe_a', 'voe_b']) c,
        lateral dblink(c, format('select set_config(%L, %L, true)', 'request.jwt.claims', claims)) as x(v text);
      select x.n into n_a from dblink('voe_a', appel) as x(n integer);
      perform dblink_send_query('voe_b', appel);
      bloque := false;
      bloqueurs := null;
      for i in 1 .. 200 loop
        select string_agg(b::text, ',') into bloqueurs from unnest(pg_blocking_pids(pid_b)) b;
        if bloqueurs is not null then
          bloque := true;
          exit;
        end if;
        exit when dblink_is_busy('voe_b') = 0;
        perform pg_sleep(0.025);
      end loop;
      perform dblink_exec('voe_a', 'commit');
      n_b := null;
      select x.n into n_b from dblink_get_result('voe_b', false) as x(n integer);
      erreur_b := nullif(dblink_error_message('voe_b'), 'OK');
      perform x.n from dblink_get_result('voe_b', false) as x(n integer);
      perform dblink_exec('voe_b', case when erreur_b is null then 'commit' else 'rollback' end);
      -- Ce que le brouillon porte, validé des deux côtés.
      select count(*), coalesce(string_agg(e.compte || ':' || e.sens || ':' || e.montant, ' ' order by e.compte, e.sens), '')
        into lignes, detail
        from ecritures_brouillon e where e.dossier_id = d::uuid and e.ouverture_compte_bancaire_id is not null;
      detail := format('%s lignes (%s) ; A %s, B %s ; B %s', lignes, detail, coalesce(n_a::text, '?'), coalesce(n_b::text, 'refusé : ' || coalesce(erreur_b, '?')),
        case when bloque then 'a attendu A (' || bloqueurs || case when bloqueurs = pid_a::text then ', la session A' else '' end || ')' else 'n''a rien attendu' end);
      if sc->>'genre' = 'attente' then
        verdicts := verdicts || jsonb_build_object('controle', sc->>'n', 'ok', true,
          'observe', detail || case when lignes = 4 then ' — la course établie' else '' end, 'morsure', '');
      elsif sc->>'genre' = 'controle' then
        ok := lignes = (sc->>'attendu')::integer and bloque = (sc->>'bloque')::boolean and bloqueurs = pid_a::text and erreur_b is null;
        verdicts := verdicts || jsonb_build_object('controle', sc->>'n', 'ok', ok, 'observe', detail, 'morsure', '');
      else
        mord := lignes = 4 and (sc->>'mute') is distinct from corps;
        nb_mordent := nb_mordent + mord::integer;
        verdicts := verdicts || jsonb_build_object('controle', sc->>'n', 'ok', mord, 'observe', detail,
          'morsure', case when mord then 'la mutation mord' else 'NE MORD PAS' end);
      end if;
    end loop;
  exception when others then
    -- Une partie interrompue : les sessions remises au repos, les dossiers jetables retirés, puis l'erreur redite.
    get stacked diagnostics erreur_b = message_text;
    begin
      if dblink_is_busy('voe_b') = 1 then
        perform dblink_cancel_query('voe_b');
      end if;
      perform x.n from dblink_get_result('voe_b', false) as x(n integer);
      perform x.n from dblink_get_result('voe_b', false) as x(n integer);
    exception when others then null;
    end;
    begin perform dblink_exec('voe_b', 'rollback'); exception when others then null; end;
    begin perform dblink_exec('voe_a', 'rollback'); exception when others then null; end;
    begin perform dblink_exec('voe_semis', 'rollback'); exception when others then null; end;
    perform dblink_exec('voe_semis', format('delete from dossiers where id = any (%L::uuid[])', jetables));
    perform dblink_disconnect(c) from unnest(array['voe_semis', 'voe_a', 'voe_b']) c;
    raise exception 'ESSAI_INTERROMPU : % — les dossiers jetables sont retirés.', erreur_b;
  end;

  -- ══ 99. Le retrait des dossiers jetables (la cascade), et rien n'est resté ══
  perform dblink_exec('voe_semis', format('delete from dossiers where id = any (%L::uuid[])', jetables));
  select concat_ws('/', (select count(*) from dossiers where id = any (jetables::uuid[])),
      (select count(*) from comptes_bancaires where dossier_id = any (jetables::uuid[])),
      (select count(*) from lignes_bancaires where dossier_id = any (jetables::uuid[])),
      (select count(*) from controles_releves_bancaires where dossier_id = any (jetables::uuid[])),
      (select count(*) from a_nouveaux where dossier_id = any (jetables::uuid[])),
      (select count(*) from ecritures_brouillon where dossier_id = any (jetables::uuid[])))
    into restes;
  verdicts := verdicts || jsonb_build_object('controle', '99. rien n''est resté des dossiers jetables',
    'observe', restes, 'ok', restes = '0/0/0/0/0/0', 'morsure', '');
  perform dblink_disconnect(c) from unnest(array['voe_semis', 'voe_a', 'voe_b']) c;
  if empreinte = posee then
    verdicts := verdicts || jsonb_build_object('controle', format('VERROU DE L''OUVERTURE ÉCLATÉE : %s contrôles · %s en faute · %s mutations sur %s mordent',
        (select count(*) from jsonb_array_elements(verdicts) v where not (v->>'controle' like 'M%')),
        (select count(*) from jsonb_array_elements(verdicts) v where not (v->>'controle' like 'M%') and not (v->>'ok')::boolean),
        nb_mordent, nb_mutations),
      'ok', nb_mordent = 3 and nb_mutations = 3
        and not exists (select 1 from jsonb_array_elements(verdicts) v where not (v->>'controle' like 'M%') and not (v->>'ok')::boolean),
      'observe', '', 'morsure', '');
  end if;
  perform set_config('essai.verrou_oe', verdicts::text, true);
end $essai$;

select x.controle, x.ok, x.observe, x.morsure
from jsonb_to_recordset(current_setting('essai.verrou_oe')::jsonb) as x(controle text, ok boolean, observe text, morsure text)
order by case when x.controle like 'VERROU%' then 2 when x.controle like 'M%' then 1 else 0 end,
         (regexp_match(x.controle, '^M?([0-9]+)'))[1]::int, x.controle;
rollback;
