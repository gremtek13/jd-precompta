-- LES EXERCICES DU DOSSIER À DEUX SESSIONS (la préparée EXD2 `exercices_du_dossier`, n° 18 de la chaîne, préparée le 12/11/2026,
-- pas appliquée : supabase/preparees/20261112210000_exercices_du_dossier.sql ; prep-18#1 et prep-18#2, 01/01/2027) — SUR UNE
-- RÉPLIQUE SEULEMENT, par psql (`-f`, sans `-1` : le fichier ouvre et ANNULE sa propre transaction, et trois sessions de plus, par
-- dblink, sèment, agissent, valident et retirent des dossiers jetables). Ce qu'exercicesDuDossier.sql ne joue pas : deux gestes du
-- cabinet en même temps sur un même dossier, chacun sous la RLS du chef du cabinet de `test` (`authenticated`, ses claims). La
-- session qui agit la première le fait sans valider ; l'autre agit à son tour ; on regarde si elle attend la première
-- (`pg_blocking_pids`) et quels verrous de la validation chacune tient à cet instant ; la première fait son second geste s'il y
-- en a un (l'autre en attente), puis valide ; l'autre finit. Puis l'état est lu : le modèle comptable du dossier / le nombre de
-- ses exercices / leurs bornes et leur nature. Chaque geste passe par une fonction temporaire de sa session qui rend « OK », ou
-- l'état SQL et le message du refus, son instruction seule annulée. Un contrôle est JUSTE quand ce qui est observé est ce qui est
-- établi ici. À rejouer après toute migration qui touche `declarer_exercice`, `changer_date_de_cloture`, `garder_exercices`,
-- `garder_l_engagement_des_exercices` ou le verrou de la validation (`cle_validation`).
--
-- LES DÉFAUTS D'HIER (établis le 01/01/2027 sur une copie de réplique à 352, sous la préparée d'avant). prep-18#1 : la bascule en
-- trésorerie et la déclaration d'un exercice ne partageaient aucun verrou ; ni l'une n'attendait l'autre, dans un ordre comme dans
-- l'autre, et le dossier finissait en trésorerie avec un exercice déclaré. prep-18#2 : `changer_date_de_cloture` prenait le verrou
-- de la validation, puis la ligne de l'exercice, quand une suppression ou une mise à jour directe (que la policy ouvre au cabinet)
-- prend la ligne — l'exécuteur, avant de tirer la garde —, puis le verrou — la garde : l'une des deux tombait en 40P01, sous le
-- message anglais de PostgreSQL.
-- CHAQUE SCÉNARIO se joue sur un dossier jetable à lui (préfixe `e0d2d000-0000-4000-8000`, du cabinet de `test`, en engagement) ;
-- « E » est un premier exercice du 01/01/2026 au 31/12/2026, déclaré et validé avant la course quand le scénario le demande.
--   1. LE CATALOGUE : la garde de la bascule en definer, son chemin fixé, le verrou PARTAGÉ de la validation pris avant son
--      jugement, sous le déclencheur d'avant la mise à jour de `mode_comptable` ; `changer_date_de_cloture` en definer, son chemin
--      fixé, exécutable par `authenticated` et pas par `anon`, la ligne lue `for update` après le contrôle d'accès et juste avant
--      le verrou de la validation ; `garder_exercices` prend ce verrou sur la ligne qu'il garde.
--   2. A bascule le dossier en trésorerie, B déclare E : B attend A (qui tient le verrou partagé), puis se refuse (la trésorerie)
--      — trésorerie, aucun exercice.
--   3. B déclare E, A bascule : A attend B (qui tient le verrou exclusif), puis se refuse (un exercice déclaré) — engagement, E.
--   4. A tient E (le premier temps d'une suppression directe), B change sa clôture : B attend A sans tenir le verrou de la
--      validation ; A, B en attente, supprime E sans s'interbloquer ; A valide ; B se refuse (sa clôture lue n'est plus, 40001) —
--      aucun exercice.
--   5. A tient E, B change sa clôture ; A, B en attente, réécrit E telle quelle (une mise à jour directe) ; A valide ; B change la
--      clôture sur la version de A — E devient une transition jusqu'au 30/06/2027.
--   M1 à M4, QUATRE MUTATIONS qui doivent mordre, le corps relu au catalogue : M1 et M2, la 2 et la 3 sous la garde de la bascule
--      sans son verrou partagé, remplacée dans la transaction de A, qui lit l'état puis s'annule (le corps muté disparaît avec
--      elle) — trésorerie et un exercice ; M3 et M4, la 4 et la 5 sous une copie temporaire de `changer_date_de_cloture` dans
--      l'ordre d'hier, le verrou puis la ligne — un interblocage (40P01).
--   99. RIEN N'EST RESTÉ des dossiers jetables, que la session de semis retire à la fin (la cascade) ; ceux qu'une partie
--      interrompue aurait laissés, elle les retire d'abord, et une erreur en cours de partie les retire avant d'être redite
--      (ESSAI_INTERROMPU).
-- Sans la préparée (la table `exercices` absente), une ligne EN ATTENTE, puis la 99. Il refuse de se jouer sans le rôle
-- `proprietaire`, que toute réplique porte, ou sans l'extension dblink parmi celles que le serveur offre ; il la crée dans un schéma
-- à lui, dans sa propre transaction, annulée à la fin : ni l'extension ni le schéma ne restent. Le bilan : `EXERCICES DU DOSSIER À
-- DEUX SESSIONS : n contrôles · f en faute · m mutations sur 4 mordent`.
\set ON_ERROR_STOP on
set client_min_messages = warning;
begin;
do $garde$ begin
  if not exists (select 1 from pg_roles where rolname = 'proprietaire') then
    raise exception 'ESSAI_HORS_REPLIQUE : cet essai sème et retire des dossiers par trois sessions de plus ; il ne se joue que sur une réplique ; le rôle proprietaire, que toute réplique porte, est absent : rien n''est écrit.';
  end if;
  if not exists (select 1 from pg_available_extensions where name = 'dblink') then
    raise exception 'ESSAI_SANS_DBLINK : les courses demandent deux sessions, donc l''extension dblink, que ce serveur n''offre pas : rien n''est écrit.';
  end if;
  if exists (select 1 from pg_extension where extname = 'dblink') then
    raise exception 'ESSAI_DBLINK_DEJA_LA : l''extension dblink est déjà dans cette base ; l''essai la crée dans un schéma à lui et la retire : rien n''est écrit.';
  end if;
end $garde$;
create schema essai_exercices_ds;
create extension dblink schema essai_exercices_ds;
set local search_path = public, essai_exercices_ds;

do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  jetables constant text[] := array['e0d2d000-0000-4000-8000-0000000000d1', 'e0d2d000-0000-4000-8000-0000000000d2',
    'e0d2d000-0000-4000-8000-0000000000d3', 'e0d2d000-0000-4000-8000-0000000000d4', 'e0d2d000-0000-4000-8000-0000000000d5',
    'e0d2d000-0000-4000-8000-0000000000d6', 'e0d2d000-0000-4000-8000-0000000000d7', 'e0d2d000-0000-4000-8000-0000000000d8'];
  -- Ce que le catalogue doit porter et ce que les mutations retirent ou déplacent, au caractère près des corps de la préparée.
  partage constant text := '  perform pg_advisory_xact_lock_shared(public.cle_validation(new.id));';
  jugement constant text := 'if exists (select 1 from public.exercices e where e.dossier_id = new.id) then';
  ligne_lue constant text := '  select e.id, e.debut into v_id, v_debut from public.exercices e' || chr(10)
    || '   where e.dossier_id = p_dossier_id and e.fin = p_fin_lue' || chr(10) || '     for update;';
  verrou constant text := '  perform pg_advisory_xact_lock(public.cle_validation(p_dossier_id));';
  refus_tresorerie constant text := '23514 Un dossier en trésorerie suit l''année civile par la loi (CGI art. 12 et 93) : l''exercice 2026 se calcule, il ne se déclare pas.';
  refus_engagement constant text := '23514 Le dossier a déclaré ses exercices : il reste en comptabilité d''engagement (en trésorerie, l''exercice est l''année civile, qui ne se déclare pas).';
  refus_relue constant text := '40001 Les exercices du dossier ont changé depuis leur lecture : aucun ne se clôt plus le 31/12/2026. Relisez-les.';
  connexion text := format('host=%s port=%s dbname=%s user=%s application_name=essai_exercices_ds',
    split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port'), current_database(), current_user);
  claims text := json_build_object('sub', chef, 'role', 'authenticated')::text;
  -- Le geste d'une session passe par elle : « OK », ou l'état SQL et le message du refus, l'instruction seule annulée (sa
  -- sous-transaction) ; la transaction de la session reste ouverte pour la suite de la course.
  geste constant text := $f$create or replace function pg_temp.etat_de(q text) returns text language plpgsql as $c$
begin
  execute q;
  return 'OK';
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $c$$f$;
  corps_garde text;
  def_garde text;
  corps_changer text;
  corps_garder text;
  b_garde boolean;
  b_partage boolean;
  b_declencheur boolean;
  b_changer boolean;
  b_ordre boolean;
  b_garder boolean;
  scenarios jsonb := '[]'::jsonb;
  sc jsonb;
  d text;
  rang integer := 0;
  g text;
  sqls text[];
  mute text;
  mutee text;
  change boolean;
  premier text;
  second text;
  pid_a integer;
  pid_b integer;
  pid_premier integer;
  pid_second integer;
  r1 text;
  r2 text;
  r3 text;
  bloque boolean;
  bloqueurs text;
  tenus text;
  lecture text;
  etat text;
  detail text;
  ok boolean;
  mord boolean;
  erreur text;
  restes text;
  verdicts jsonb := '[]'::jsonb;
  nb_mutations integer := 0;
  nb_mordent integer := 0;
begin
  -- Les trois sessions : le semis et le retrait (le super-utilisateur, chaque instruction validée d'elle-même), puis A et B, qui
  -- agissent sous la RLS.
  perform dblink_connect('exds_semis', connexion);
  perform dblink_connect('exds_a', connexion);
  perform dblink_connect('exds_b', connexion);
  perform dblink_exec(c, 'set client_min_messages = warning') from unnest(array['exds_semis', 'exds_a', 'exds_b']) c;
  perform dblink_exec(c, geste) from unnest(array['exds_a', 'exds_b']) c;
  perform dblink_exec(c, 'grant execute on function pg_temp.etat_de(text) to authenticated') from unnest(array['exds_a', 'exds_b']) c;
  select x.pid into pid_a from dblink('exds_a', 'select pg_backend_pid()') as x(pid integer);
  select x.pid into pid_b from dblink('exds_b', 'select pg_backend_pid()') as x(pid integer);
  -- Ce qu'une partie interrompue aurait laissé de ses dossiers jetables, retiré d'abord (la cascade).
  perform dblink_exec('exds_semis', format('delete from dossiers where id = any (%L::uuid[])', jetables));

  begin
    if to_regclass('public.exercices') is null then
      verdicts := verdicts || jsonb_build_object('controle',
        '0. EN ATTENTE de la préparée n° 18 exercices_du_dossier (EXD2) : la table absente, aucune course ne se joue',
        'ok', true, 'observe', '', 'morsure', '');
    else
      select p.prosrc into corps_garde from pg_proc p where p.oid = 'public.garder_l_engagement_des_exercices()'::regprocedure;
      def_garde := pg_get_functiondef('public.garder_l_engagement_des_exercices()'::regprocedure);
      select p.prosrc into corps_changer from pg_proc p
       where p.oid = 'public.changer_date_de_cloture(uuid, date, date, text, date)'::regprocedure;
      select p.prosrc into corps_garder from pg_proc p where p.oid = 'public.garder_exercices()'::regprocedure;

      -- ══ 1. Le catalogue ══
      select p.prosecdef and coalesce(p.proconfig @> array['search_path=public'], false) into b_garde
        from pg_proc p where p.oid = 'public.garder_l_engagement_des_exercices()'::regprocedure;
      b_partage := position(partage in corps_garde) > 0 and position(partage in corps_garde) < position(jugement in corps_garde);
      b_declencheur := exists (select 1 from pg_trigger t
        where t.tgrelid = 'public.dossiers'::regclass and t.tgname = 'dossiers_exercices_retiennent_l_engagement'
          and t.tgfoid = 'public.garder_l_engagement_des_exercices()'::regprocedure and t.tgenabled = 'O' and t.tgtype = 19
          -- `tgattr` est un int2vector, indicé depuis 0 : sa forme texte, la liste des colonnes nommées par `update of`.
          and t.tgattr::text = (select a.attnum::text from pg_attribute a
                                 where a.attrelid = 'public.dossiers'::regclass and a.attname = 'mode_comptable'));
      select p.prosecdef and coalesce(p.proconfig @> array['search_path=public'], false) into b_changer
        from pg_proc p where p.oid = 'public.changer_date_de_cloture(uuid, date, date, text, date)'::regprocedure;
      b_changer := b_changer
        and has_function_privilege('authenticated', 'public.changer_date_de_cloture(uuid, date, date, text, date)', 'execute')
        and not has_function_privilege('anon', 'public.changer_date_de_cloture(uuid, date, date, text, date)', 'execute');
      b_ordre := position('42501' in corps_changer) > 0
        and position('42501' in corps_changer) < position(ligne_lue || chr(10) || verrou in corps_changer);
      b_garder := position('pg_advisory_xact_lock(public.cle_validation(old.dossier_id))' in corps_garder) > 0;
      verdicts := verdicts || jsonb_build_object('controle',
        '1. la garde de la bascule en definer, son chemin fixé, le verrou partagé avant son jugement, sous le déclencheur d''avant la mise à jour de mode_comptable ; changer_date_de_cloture en definer, son chemin fixé, à authenticated et pas à anon, la ligne lue for update après le contrôle d''accès et juste avant le verrou ; garder_exercices prend ce verrou sur la ligne qu''il garde',
        'observe', format('garde %s, verrou partagé avant le jugement %s, déclencheur %s ; changement %s, la ligne puis le verrou %s ; garder_exercices %s',
          b_garde, b_partage, b_declencheur, b_changer, b_ordre, b_garder),
        'ok', coalesce(b_garde and b_partage and b_declencheur and b_changer and b_ordre and b_garder, false), 'morsure', '');

      -- Les scénarios : {n, le genre, le dossier jetable, E semé avant la course, la session qui agit la première, ses gestes
      -- (g1, g2 par l'autre, g3 par la première pendant que l'autre attend), la mutation (nulle : les corps de la base), ce qui
      -- est attendu d'un contrôle}.
      scenarios := jsonb_build_array(
        jsonb_build_object('n', '2. A bascule le dossier en trésorerie, B déclare E : B attend A (le verrou partagé), puis se refuse (la trésorerie) — trésorerie, aucun exercice',
          'genre', 'controle', 'dossier', jetables[1], 'avec_e', false, 'premier', 'a', 'g1', 'bascule', 'g2', 'declaration', 'g3', null,
          'mute', null, 'attendu', jsonb_build_object('premier', 'OK', 'second', refus_tresorerie, 'suite', null,
            'etat', 'tresorerie/0/', 'tenus', 'ShareLock/aucun')),
        jsonb_build_object('n', '3. B déclare E, A bascule : A attend B (le verrou exclusif), puis se refuse (un exercice déclaré) — engagement, E',
          'genre', 'controle', 'dossier', jetables[2], 'avec_e', false, 'premier', 'b', 'g1', 'declaration', 'g2', 'bascule', 'g3', null,
          'mute', null, 'attendu', jsonb_build_object('premier', 'OK', 'second', refus_engagement, 'suite', null,
            'etat', 'engagement/1/2026-01-01|2026-12-31|premier', 'tenus', 'aucun/ExclusiveLock')),
        jsonb_build_object('n', '4. A tient E, B change sa clôture : B attend A sans tenir le verrou ; A supprime E sans s''interbloquer ; B se refuse (40001) — aucun exercice',
          'genre', 'controle', 'dossier', jetables[3], 'avec_e', true, 'premier', 'a', 'g1', 'tenir', 'g2', 'changer', 'g3', 'supprimer',
          'mute', null, 'attendu', jsonb_build_object('premier', 'OK', 'second', refus_relue, 'suite', 'OK',
            'etat', 'engagement/0/', 'tenus', 'aucun/aucun')),
        jsonb_build_object('n', '5. A tient E, B change sa clôture : B attend A sans tenir le verrou ; A réécrit E telle quelle ; B change la clôture sur la version de A — une transition jusqu''au 30/06/2027',
          'genre', 'controle', 'dossier', jetables[4], 'avec_e', true, 'premier', 'a', 'g1', 'tenir', 'g2', 'changer', 'g3', 'reecrire',
          'mute', null, 'attendu', jsonb_build_object('premier', 'OK', 'second', 'OK', 'suite', 'OK',
            'etat', 'engagement/1/2026-01-01|2027-06-30|transition', 'tenus', 'aucun/aucun')),
        jsonb_build_object('n', 'M1. la 2, la garde de la bascule sans son verrou partagé : B n''attend rien et déclare — trésorerie et un exercice',
          'genre', 'mutation', 'dossier', jetables[5], 'avec_e', false, 'premier', 'a', 'g1', 'bascule', 'g2', 'declaration', 'g3', null,
          'mute', 'garde'),
        jsonb_build_object('n', 'M2. la 3, la garde de la bascule sans son verrou partagé : A n''attend rien et bascule — trésorerie et un exercice',
          'genre', 'mutation', 'dossier', jetables[6], 'avec_e', false, 'premier', 'b', 'g1', 'declaration', 'g2', 'bascule', 'g3', null,
          'mute', 'garde'),
        jsonb_build_object('n', 'M3. la 4, le changement de clôture dans l''ordre d''hier (le verrou, puis la ligne) : un interblocage (40P01)',
          'genre', 'mutation', 'dossier', jetables[7], 'avec_e', true, 'premier', 'a', 'g1', 'tenir', 'g2', 'changer_mute', 'g3', 'supprimer',
          'mute', 'changer'),
        jsonb_build_object('n', 'M4. la 5, le changement de clôture dans l''ordre d''hier : un interblocage (40P01)',
          'genre', 'mutation', 'dossier', jetables[8], 'avec_e', true, 'premier', 'a', 'g1', 'tenir', 'g2', 'changer_mute', 'g3', 'reecrire',
          'mute', 'changer'));
    end if;

    for sc in select * from jsonb_array_elements(scenarios) loop
      d := sc->>'dossier';
      rang := rang + 1;
      -- La graine, validée par la session de semis : le dossier, et E déclaré par le chef, sous la RLS, quand le scénario le demande.
      perform dblink_exec('exds_semis', format($q$insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais)
        values (%L, %L, %L, 'engagement', '455000')$q$, d, 'ESSAI EXERCICES DEUX SESSIONS ' || rang, cabinet));
      if (sc->>'avec_e')::boolean then
        perform dblink_exec('exds_semis', format($q$begin; set local role authenticated;
          select set_config('request.jwt.claims', %L, true);
          select public.declarer_exercice(%L, '2026-01-01', '2026-12-31', 'premier', null, null); commit;$q$, claims, d));
      end if;
      sqls := array[]::text[];
      foreach g in array array[sc->>'g1', sc->>'g2', sc->>'g3'] loop
        sqls := sqls || (case g
          when 'bascule' then format($q$update public.dossiers set mode_comptable = 'tresorerie' where id = %L$q$, d)
          when 'declaration' then format($q$select public.declarer_exercice(%L, '2026-01-01', '2026-12-31', 'premier', null, null)$q$, d)
          -- Le premier temps d'une suppression ou d'une mise à jour directe : l'exécuteur verrouille la ligne avant la garde.
          when 'tenir' then format($q$select count(*) from (select 1 from public.exercices e where e.dossier_id = %L and e.fin = '2026-12-31' for update) s$q$, d)
          when 'changer' then format($q$select public.changer_date_de_cloture(%L, '2026-12-31', '2027-06-30', 'AGE du 15/11/2026', '2026-11-15')$q$, d)
          when 'changer_mute' then format($q$select pg_temp.changer_mutee(%L, '2026-12-31', '2027-06-30', 'AGE du 15/11/2026', '2026-11-15')$q$, d)
          when 'supprimer' then format($q$delete from public.exercices where dossier_id = %L and fin = '2026-12-31'$q$, d)
          when 'reecrire' then format($q$update public.exercices set fin = fin where dossier_id = %L and fin = '2026-12-31'$q$, d)
        end);
      end loop;
      -- La mutation : la garde de la bascule remplacée dans la transaction de A (qui s'annulera), ou une copie temporaire du
      -- changement de clôture dans la session B.
      mute := null;
      mutee := null;
      change := true;
      if sc->>'mute' = 'garde' then
        mutee := 'exds_a';
        mute := replace(def_garde, partage || chr(10), '');
        change := mute is distinct from def_garde;
      elsif sc->>'mute' = 'changer' then
        mutee := 'exds_b';
        mute := 'create or replace function pg_temp.changer_mutee(p_dossier_id uuid, p_fin_lue date, p_nouvelle_cloture date, p_decision text, p_decision_le date) returns uuid language plpgsql security definer set search_path = public as $mute$'
          || replace(corps_changer, ligne_lue || chr(10) || verrou, verrou || chr(10) || ligne_lue) || '$mute$';
        change := replace(corps_changer, ligne_lue || chr(10) || verrou, verrou || chr(10) || ligne_lue) is distinct from corps_changer;
      end if;
      if mutee is not null then
        nb_mutations := nb_mutations + 1;
      end if;
      premier := 'exds_' || (sc->>'premier');
      second := case when premier = 'exds_a' then 'exds_b' else 'exds_a' end;
      pid_premier := case when premier = 'exds_a' then pid_a else pid_b end;
      pid_second := case when premier = 'exds_a' then pid_b else pid_a end;
      lecture := format($q$select coalesce((select dd.mode_comptable from public.dossiers dd where dd.id = %1$L), '?') || '/'
        || (select count(*) from public.exercices e where e.dossier_id = %1$L) || '/'
        || coalesce((select string_agg(e.debut || '|' || e.fin || '|' || e.nature, ',' order by e.debut) from public.exercices e
                      where e.dossier_id = %1$L), '')$q$, d);

      -- La course : la première agit sans valider ; l'autre agit ; on regarde si elle attend, et qui tient quoi ; la première
      -- fait son second geste ; puis les fins.
      perform dblink_exec(c, 'begin') from unnest(array['exds_a', 'exds_b']) c;
      if mutee is not null then
        perform dblink_exec(mutee, mute);
        if sc->>'mute' = 'changer' then
          perform dblink_exec(mutee, 'grant execute on function pg_temp.changer_mutee(uuid, date, date, text, date) to authenticated');
        end if;
      end if;
      perform dblink_exec(c, 'set local role authenticated') from unnest(array['exds_a', 'exds_b']) c;
      perform x.v from unnest(array['exds_a', 'exds_b']) c,
        lateral dblink(c, format('select set_config(%L, %L, true)', 'request.jwt.claims', claims)) as x(v text);
      select x.r into r1 from dblink(premier, format('select pg_temp.etat_de(%L)', sqls[1])) as x(r text);
      perform dblink_send_query(second, format('select pg_temp.etat_de(%L)', sqls[2]));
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
      select coalesce((select string_agg(l.mode, '+' order by l.mode) from pg_locks l
                        where l.pid = pid_a and l.locktype = 'advisory' and l.granted), 'aucun')
        || '/' || coalesce((select string_agg(l.mode, '+' order by l.mode) from pg_locks l
                             where l.pid = pid_b and l.locktype = 'advisory' and l.granted), 'aucun')
        into tenus;
      r3 := null;
      if sqls[3] is not null then
        perform dblink_send_query(premier, format('select pg_temp.etat_de(%L)', sqls[3]));
        -- Dix secondes au plus : un interblocage se dénoue après `deadlock_timeout` (une seconde sur une réplique).
        for i in 1 .. 400 loop
          exit when dblink_is_busy(premier) = 0;
          perform pg_sleep(0.025);
        end loop;
        if dblink_is_busy(premier) = 1 then
          perform dblink_cancel_query(premier);
        end if;
        select x.r into r3 from dblink_get_result(premier, false) as x(r text);
        r3 := coalesce(r3, 'annulé après dix secondes : ' || coalesce(nullif(dblink_error_message(premier), 'OK'), '?'));
        perform x.r from dblink_get_result(premier, false) as x(r text);
      end if;
      etat := null;
      if mutee is null then
        perform dblink_exec(premier, 'commit');
        r2 := null;
        select x.r into r2 from dblink_get_result(second, false) as x(r text);
        r2 := coalesce(r2, 'refusé : ' || coalesce(nullif(dblink_error_message(second), 'OK'), '?'));
        perform x.r from dblink_get_result(second, false) as x(r text);
        perform dblink_exec(second, case when r2 = 'OK' then 'commit' else 'rollback' end);
        execute lecture into etat;
      else
        -- Une mutation : l'autre a peut-être fini (la mutation mord), ou attend encore la première. La session mutée lit l'état,
        -- puis s'annule ; l'autre valide d'abord.
        for i in 1 .. 120 loop
          exit when dblink_is_busy(second) = 0;
          perform pg_sleep(0.025);
        end loop;
        if dblink_is_busy(second) = 1 then
          if premier = mutee then
            select x.e into etat from dblink(premier, lecture) as x(e text);
            perform dblink_exec(premier, 'rollback');
          else
            perform dblink_exec(premier, 'commit');
          end if;
          r2 := null;
          select x.r into r2 from dblink_get_result(second, false) as x(r text);
          r2 := coalesce(r2, 'refusé : ' || coalesce(nullif(dblink_error_message(second), 'OK'), '?'));
          perform x.r from dblink_get_result(second, false) as x(r text);
          if second = mutee then
            select x.e into etat from dblink(second, lecture) as x(e text);
            perform dblink_exec(second, 'rollback');
          else
            perform dblink_exec(second, case when r2 = 'OK' then 'commit' else 'rollback' end);
          end if;
        else
          r2 := null;
          select x.r into r2 from dblink_get_result(second, false) as x(r text);
          r2 := coalesce(r2, 'refusé : ' || coalesce(nullif(dblink_error_message(second), 'OK'), '?'));
          perform x.r from dblink_get_result(second, false) as x(r text);
          if premier = mutee then
            perform dblink_exec(second, case when r2 = 'OK' then 'commit' else 'rollback' end);
          else
            perform dblink_exec(premier, 'commit');
          end if;
          select x.e into etat from dblink(mutee, lecture) as x(e text);
          perform dblink_exec(mutee, 'rollback');
        end if;
      end if;

      detail := format('%s : %s%s ; %s : %s ; %s ; verrous de la validation tenus pendant l''attente (A/B) : %s ; état : %s',
        upper(right(premier, 1)), r1, coalesce(', puis ' || r3, ''), upper(right(second, 1)), r2,
        case when bloque then upper(right(second, 1)) || ' a attendu ' || upper(right(premier, 1))
               || case when bloqueurs = pid_premier::text then '' else ' (bloqueurs : ' || bloqueurs || ')' end
             else upper(right(second, 1)) || ' n''a rien attendu' end,
        tenus, coalesce(etat, '?'));
      if sc->>'genre' = 'controle' then
        ok := r1 = sc->'attendu'->>'premier' and r2 = sc->'attendu'->>'second'
          and r3 is not distinct from sc->'attendu'->>'suite' and etat = sc->'attendu'->>'etat'
          and bloque and bloqueurs = pid_premier::text and tenus = sc->'attendu'->>'tenus';
        verdicts := verdicts || jsonb_build_object('controle', sc->>'n', 'ok', coalesce(ok, false), 'observe', detail, 'morsure', '');
      else
        mord := change and case when sc->>'mute' = 'garde' then etat like 'tresorerie/1/%' and r1 = 'OK' and r2 = 'OK'
                                else r2 like '40P01 %' or coalesce(r3, '') like '40P01 %' end;
        mord := coalesce(mord, false);
        nb_mordent := nb_mordent + mord::integer;
        verdicts := verdicts || jsonb_build_object('controle', sc->>'n', 'ok', mord,
          'observe', case when change then detail else 'le corps ne porte pas ce que la mutation retire ou déplace' end,
          'morsure', case when mord then 'la mutation mord' else 'NE MORD PAS' end);
      end if;
    end loop;
  exception when others then
    -- Une partie interrompue : les sessions remises au repos, les dossiers jetables retirés, puis l'erreur redite.
    get stacked diagnostics erreur = message_text;
    begin
      if dblink_is_busy('exds_b') = 1 then
        perform dblink_cancel_query('exds_b');
      end if;
      perform x.r from dblink_get_result('exds_b', false) as x(r text);
      perform x.r from dblink_get_result('exds_b', false) as x(r text);
    exception when others then null;
    end;
    begin
      if dblink_is_busy('exds_a') = 1 then
        perform dblink_cancel_query('exds_a');
      end if;
      perform x.r from dblink_get_result('exds_a', false) as x(r text);
      perform x.r from dblink_get_result('exds_a', false) as x(r text);
    exception when others then null;
    end;
    begin perform dblink_exec('exds_b', 'rollback'); exception when others then null; end;
    begin perform dblink_exec('exds_a', 'rollback'); exception when others then null; end;
    begin perform dblink_exec('exds_semis', 'rollback'); exception when others then null; end;
    perform dblink_exec('exds_semis', format('delete from dossiers where id = any (%L::uuid[])', jetables));
    perform dblink_disconnect(c) from unnest(array['exds_semis', 'exds_a', 'exds_b']) c;
    raise exception 'ESSAI_INTERROMPU : % — les dossiers jetables sont retirés.', erreur;
  end;

  -- ══ 99. Le retrait des dossiers jetables (la cascade), et rien n'est resté ══
  perform dblink_exec('exds_semis', format('delete from dossiers where id = any (%L::uuid[])', jetables));
  if to_regclass('public.exercices') is null then
    restes := (select count(*) from dossiers where id = any (jetables::uuid[]))::text;
    ok := restes = '0';
  else
    select concat_ws('/', (select count(*) from dossiers where id = any (jetables::uuid[])),
        (select count(*) from exercices where dossier_id = any (jetables::uuid[])))
      into restes;
    ok := restes = '0/0';
  end if;
  verdicts := verdicts || jsonb_build_object('controle', '99. rien n''est resté des dossiers jetables', 'observe', restes, 'ok', ok,
    'morsure', '');
  perform dblink_disconnect(c) from unnest(array['exds_semis', 'exds_a', 'exds_b']) c;
  if to_regclass('public.exercices') is not null then
    verdicts := verdicts || jsonb_build_object('controle', format('EXERCICES DU DOSSIER À DEUX SESSIONS : %s contrôles · %s en faute · %s mutations sur %s mordent',
        (select count(*) from jsonb_array_elements(verdicts) v where not (v->>'controle' like 'M%')),
        (select count(*) from jsonb_array_elements(verdicts) v where not (v->>'controle' like 'M%') and not (v->>'ok')::boolean),
        nb_mordent, nb_mutations),
      'ok', nb_mordent = 4 and nb_mutations = 4
        and not exists (select 1 from jsonb_array_elements(verdicts) v where not (v->>'controle' like 'M%') and not (v->>'ok')::boolean),
      'observe', '', 'morsure', '');
  end if;
  perform set_config('essai.exercices_ds', verdicts::text, true);
end $essai$;

select x.controle, x.ok, x.observe, x.morsure
from jsonb_to_recordset(current_setting('essai.exercices_ds')::jsonb) as x(controle text, ok boolean, observe text, morsure text)
order by case when x.controle like 'EXERCICES%' then 2 when x.controle like 'M%' then 1 else 0 end,
         (regexp_match(x.controle, '^M?([0-9]+)'))[1]::int, x.controle;
rollback;
