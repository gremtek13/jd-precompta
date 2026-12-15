-- L'ENTRÉE DANS L'ÉQUIPE RETIRE LES ACCÈS CLIENT DU COMPTE (ACCEQ-Q1 (A), la migration n° 48, collée par le cabinet le
-- 15/12/2026, en production depuis, 324 : supabase/schema/20261214160000_acces_client_retires_a_l_entree_dans_l_equipe.sql).
-- À rejouer après toute migration qui touche `cabinet_admins`, `memberships`, leurs déclencheurs ou la trace des accès
-- (`trace_des_droits`, `adresses_des_acces_retires`).
--
-- Ce qui se prouve ici, et ne se relit pas :
--   - SANS la migration (CONSTAT, l'état de la production du 14/12/2026 jusqu'à son collage, la n° 46 en base ; celui d'une base
--     où son retour est passé) : le client qui entre dans l'équipe,
--     par le rôle du service (`create-team-member`) ou par le propriétaire, garde ses accès, et sa session lit encore le dossier
--     par la branche client de la RLS. Ces lignes disent « CONSTAT » et sont VRAIES quand l'accès reste ;
--   - AVEC elle : l'entrée retire TOUS ses accès client (deux dossiers du cabinet, et celui d'un autre cabinet), pas ceux d'un
--     autre compte ; chaque retrait est tracé sans auteur (« acces », « retrait », et ses cases cochées), son adresse retenue ;
--     sa session ne lit plus le dossier ; porter une ligne d'équipe sur un autre compte retire les accès de celui-ci ; le
--     déclencheur tient le verrou SHARE ROW EXCLUSIVE de `memberships` (la course de l'en-tête) ; le catalogue ;
--   - DANS LES DEUX ÉTATS : un compte connecté ne fait entrer personne dans l'équipe (42501, avant le déclencheur) ; la n° 46
--     refuse toujours un accès neuf au membre ; la restauration (le super-administrateur sous sa session) remet encore l'accès
--     d'un membre (ACCEQ-Q5, au cabinet) ;
--   - les mutations (« M… ») : rejouée sans le fait qui le décide — l'entrée d'UN AUTRE compte, un rôle changé sur le même
--     compte, aucune entrée —, l'étape ne retire rien et ne prend aucun verrou.
--
-- Trois dossiers jetables (deux du cabinet du dossier `test`, un d'un cabinet jetable B ; préfixe `ac0e0000-0000-4000-8047`),
-- trois accès d'essai au compte client d'essai (A, qui porte « Dossier » et « Banque » ; B ; Z, dans le cabinet B) et un accès S à
-- un second compte jetable ; un troisième compte jetable, sans accès, pour la mutation M1. Le membre de l'équipe est le compte
-- client du jeu, posé dans `cabinet_admins` le temps d'une étape — le patron d'accesClientHorsDeLEquipe.sql. Chaque étape se joue
-- dans sa sous-transaction et s'y ANNULE (`ANNULATION_ETAPE`), le jeu à la fin (`ANNULATION_ESSAI_GLOBALE`), et « rien n'est
-- resté » le relit. Les verdicts voyagent dans un réglage LOCAL (`essai.acces_retires_equipe`) : le fichier se joue d'un seul
-- appel, ne crée ni table ni fonction, ne contient aucune instruction de suppression (le retrait vient du déclencheur, dans une
-- sous-transaction annulée), et ne rend rien qui dépende d'une ligne hors de ses dossiers : les accès du compte d'essai ailleurs,
-- que l'entrée retire aussi le temps d'une étape, ne se comptent jamais.
-- Hors de l'outil d'exécution, en UNE transaction (`psql -1`).
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  second constant text := 'ac0e0000-0000-4000-8047-0000000000e2';
  tiers constant text := 'ac0e0000-0000-4000-8047-0000000000e3';
  dt constant text := 'ac0e0000-0000-4000-8047-0000000000d1';
  du constant text := 'ac0e0000-0000-4000-8047-0000000000d2';
  dz constant text := 'ac0e0000-0000-4000-8047-0000000000d3';
  acces_a constant text := 'ac0e0000-0000-4000-8047-0000000000a1';
  acces_b constant text := 'ac0e0000-0000-4000-8047-0000000000a2';
  acces_z constant text := 'ac0e0000-0000-4000-8047-0000000000a3';
  acces_s constant text := 'ac0e0000-0000-4000-8047-0000000000a4';
  cabinet_b constant text := 'ac0e0000-0000-4000-8047-0000000000c1';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  avec boolean := exists (select 1 from pg_trigger t where t.tgrelid = 'public.cabinet_admins'::regclass
                            and t.tgname = 'cabinet_admins_acces_client_retires');
  verdicts jsonb := '[]'::jsonb;
  e record;
  v_obs text;
  v_code text;
  v_msg text;
  v_apres text;
  v_req text;
  v_attendu text;
  -- L'entrée du compte d'essai dans l'équipe du cabinet, « comptable », assigné à rien : le geste de `create-team-member`.
  entrer constant text := $q$with c as (insert into cabinet_admins (user_id, cabinet_id, role, email) values ('{CLIENT}', '{CABINET}', 'comptable', 'essai-48-membre@example.test') returning 1)
           select count(*)::text from c$q$;
  -- Ce que l'étape laisse, relu par le propriétaire dans ses seuls dossiers : les accès du compte d'essai, ceux du second compte,
  -- les retraits de l'accès tracés sans auteur, les retraits de cases tracés, les adresses retenues, et le verrou du retrait.
  resume constant text := $r$select (select count(*) from memberships where dossier_id in ('{DT}', '{DU}', '{DZ}') and user_id = '{CLIENT}')::text
      || ' ' || (select count(*) from memberships where dossier_id in ('{DT}', '{DU}', '{DZ}') and user_id = '{SECOND}')::text
      || ' ' || (select count(*) from trace_des_droits where dossier_id in ('{DT}', '{DU}', '{DZ}') and droit = 'acces' and geste = 'retrait' and auteur_id is null)::text
      || ' ' || (select count(*) from trace_des_droits where dossier_id in ('{DT}', '{DU}', '{DZ}') and droit <> 'acces' and geste = 'retrait')::text
      || ' ' || (select count(*) from adresses_des_acces_retires where dossier_id in ('{DT}', '{DU}', '{DZ}'))::text$r$;
  refus_rls constant text := 'new row violates row-level security policy for table "cabinet_admins"';
  refus_equipe constant text := 'Ce compte ne peut pas recevoir d''accès client : il sert déjà à l''équipe d''un cabinet ou à l''administration de l''application.';
  verrou constant text := $v$select exists (select 1 from pg_locks l where l.locktype = 'relation' and l.relation = 'public.memberships'::regclass
             and l.pid = pg_backend_pid() and l.mode = 'ShareRowExclusiveLock' and l.granted)::text$v$;
begin
  verdicts := verdicts || jsonb_build_object('rang', 0,
    'etape', '0. ' || case when avec then 'AVEC la migration acces_client_retires_a_l_entree_dans_l_equipe'
                           else 'SANS la migration acces_client_retires_a_l_entree_dans_l_equipe : les lignes CONSTAT disent l''accès qui reste' end
      || ' ; la n° 46 en base ; les profils : le chef super-administrateur et chef du cabinet, le compte d''essai ni membre ni super-administrateur',
    'ok', exists (select 1 from pg_trigger t where t.tgrelid = 'public.memberships'::regclass and t.tgname = 'memberships_hors_de_l_equipe')
      and exists (select 1 from cabinet_admins where user_id::text = chef and cabinet_id = cabinet and role = 'comptable_en_chef')
      and exists (select 1 from super_admins where user_id::text = chef)
      and not exists (select 1 from cabinet_admins where user_id::text = client)
      and not exists (select 1 from super_admins where user_id::text = client),
    'observe', 'lus');

  begin
    insert into auth.users (id, email) values (second::uuid, 'essai-48-second@example.invalid'), (tiers::uuid, 'essai-48-tiers@example.invalid');
    insert into cabinets (id, nom) values (cabinet_b::uuid, 'ESSAI ACCÈS RETIRÉS B');
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, statut_tva) values
      (dt::uuid, 'ESSAI ACCÈS RETIRÉS DT', cabinet, 'tresorerie', '455000', 'exonere'),
      (du::uuid, 'ESSAI ACCÈS RETIRÉS DU', cabinet, 'tresorerie', '455000', 'exonere'),
      (dz::uuid, 'ESSAI ACCÈS RETIRÉS DZ', cabinet_b::uuid, 'tresorerie', '455000', 'exonere');

    -- Une étape : {rang, profil — `service` (le rôle des Edge Functions, sans session), `proprietaire` (sans session), `chef`
    -- (super-administrateur, sous sa session) ou `client` (le compte d'essai, sous sa session) —, la place, l'étape, la requête,
    -- ce qui est attendu SANS la migration puis AVEC elle : « code | valeur rendue | le résumé » (`OK` : acceptée ; `RLS` : le
    -- refus de la policy ; `GARDE` : le refus de la n° 46)}. Les places, posées par le propriétaire sans session :
    --   `acces` : A, B, Z au compte d'essai, S au second ; `acces_puis_equipe` : de même, PUIS le compte d'essai entre dans
    --   l'équipe ; `second_en_equipe_puis_acces` : le second dans l'équipe, puis A, B, Z (sans S) ; `equipe` : le compte d'essai
    --   dans l'équipe, sans accès ; `equipe_puis_restauration` : de même, puis A réinséré par le chef sous sa session ; null : rien.
    for e in select * from (values
      (1, 'service', 'acces', '1. le rôle du service fait entrer dans l''équipe un client qui a trois accès (create-team-member)',
        '{ENTRER}', 'OK | 1 | 3 1 0 0 0', 'OK | 1 | 0 1 3 2 3'),
      (2, 'proprietaire', 'acces', '2. le propriétaire, sans session, fait entrer dans l''équipe le même client',
        '{ENTRER}', 'OK | 1 | 3 1 0 0 0', 'OK | 1 | 0 1 3 2 3'),
      (3, 'chef', 'acces', '3. le chef, sous sa session, fait entrer le client dans l''équipe par la table : 42501, rien n''est retiré',
        '{ENTRER}', '42501 | RLS | 3 1 0 0 0', '42501 | RLS | 3 1 0 0 0'),
      (4, 'client', 'acces_puis_equipe', '4. entré dans l''équipe, le client lit-il encore le dossier par la branche client (la fiche, client_du_dossier) ?',
        $q$select (select count(*) from dossiers where id = '{DT}')::text || ' ' || public.client_du_dossier('{DT}', 'membre')::text$q$,
        'OK | 1 true | 3 1 0 0 0', 'OK | 0 false | 0 1 3 2 3'),
      (5, 'service', 'second_en_equipe_puis_acces', '5. le rôle du service porte la ligne d''équipe du second compte sur le client : ses accès',
        $q$with u as (update cabinet_admins set user_id = '{CLIENT}' where user_id = '{SECOND}' returning 1) select count(*)::text from u$q$,
        'OK | 1 | 3 0 0 0 0', 'OK | 1 | 0 0 3 2 3'),
      (6, 'proprietaire', 'acces_puis_equipe', '6. après l''entrée, le verrou SHARE ROW EXCLUSIVE de memberships est tenu par la transaction',
        '{VERROU}', 'OK | false | 3 1 0 0 0', 'OK | true | 0 1 3 2 3'),
      (7, 'service', 'equipe', '7. la n° 46 refuse toujours un accès neuf au membre de l''équipe',
        $q$with m as (insert into memberships (id, user_id, dossier_id, role, email) values ('{A}', '{CLIENT}', '{DT}', 'client', 'essai-48-a@example.test') returning 1)
           select count(*)::text from m$q$,
        '23514 | GARDE | 0 0 0 0 0', '23514 | GARDE | 0 0 0 0 0'),
      (8, 'chef', 'equipe', '8. (ACCEQ-Q5, au cabinet) la restauration, sous la session du super-administrateur, remet l''accès d''un membre',
        $q$with m as (insert into memberships (id, user_id, dossier_id, role, email) values ('{A}', '{CLIENT}', '{DT}', 'client', 'essai-48-a@example.test') returning 1)
           select count(*)::text from m$q$,
        'OK | 1 | 1 0 0 0 0', 'OK | 1 | 1 0 0 0 0'),
      (9, 'proprietaire', null, '9. le catalogue : le déclencheur de cabinet_admins, sa fonction, son search_path, et qui l''exécute (authenticated, anon)',
        $q$select coalesce((select t.tgtype::text || ' ' || t.tgfoid::regprocedure::text || ' '
             || (select string_agg(a.attname, ',' order by a.attname) from pg_attribute a where a.attrelid = t.tgrelid and a.attnum = any (t.tgattr))
             || ' ' || p.prosecdef::text || ' ' || array_to_string(p.proconfig, ',') || ' '
             || has_function_privilege('authenticated', p.oid, 'execute')::text || ' ' || has_function_privilege('anon', p.oid, 'execute')::text
             from pg_trigger t join pg_proc p on p.oid = t.tgfoid
            where t.tgrelid = 'public.cabinet_admins'::regclass and t.tgname = 'cabinet_admins_acces_client_retires'), 'absent')$q$,
        'OK | absent | 0 0 0 0 0', 'OK | 21 retirer_les_acces_client_de_l_equipe() user_id true search_path=public false false | 0 0 0 0 0'),
      -- Les mutations : l'étape rejouée sans le fait qui la décide.
      (101, 'service', 'acces', 'M1. mutation de 1 : le rôle du service fait entrer dans l''équipe UN AUTRE compte, sans accès — rien n''est retiré',
        $q$with c as (insert into cabinet_admins (user_id, cabinet_id, role) values ('{TIERS}', '{CABINET}', 'comptable') returning 1) select count(*)::text from c$q$,
        'OK | 1 | 3 1 0 0 0', 'OK | 1 | 3 1 0 0 0'),
      (105, 'service', 'second_en_equipe_puis_acces', 'M5. mutation de 5 : le rôle du second changé, son compte gardé — rien n''est retiré',
        $q$with u as (update cabinet_admins set role = 'comptable_en_chef' where user_id = '{SECOND}' returning 1) select count(*)::text from u$q$,
        'OK | 1 | 3 0 0 0 0', 'OK | 1 | 3 0 0 0 0'),
      (104, 'client', 'acces', 'M4. mutation de 4 : sans l''entrée dans l''équipe, le client lit le dossier',
        $q$select (select count(*) from dossiers where id = '{DT}')::text || ' ' || public.client_du_dossier('{DT}', 'membre')::text$q$,
        'OK | 1 true | 3 1 0 0 0', 'OK | 1 true | 3 1 0 0 0'),
      (106, 'proprietaire', 'acces', 'M6. mutation de 6 : sans entrée dans l''équipe, aucun verrou de memberships',
        '{VERROU}', 'OK | false | 3 1 0 0 0', 'OK | false | 3 1 0 0 0')
    ) as t(rang, profil, place, etape, requete, sans_elle, avec_elle) order by rang loop
      v_obs := null;
      v_code := 'OK';
      v_msg := '';
      v_apres := null;
      begin
        -- La place, posée par le propriétaire sans session, le temps de l'étape.
        perform set_config('request.jwt.claims', '', true);
        if e.place = 'second_en_equipe_puis_acces' then
          insert into cabinet_admins (user_id, cabinet_id, role) values (second::uuid, cabinet, 'comptable');
        end if;
        if e.place in ('acces', 'acces_puis_equipe', 'second_en_equipe_puis_acces') then
          insert into memberships (id, user_id, dossier_id, role, email, droit_dossier, droit_banque) values
            (acces_a::uuid, client::uuid, dt::uuid, 'client', 'essai-48-a@example.test', true, true);
          insert into memberships (id, user_id, dossier_id, role, email) values
            (acces_b::uuid, client::uuid, du::uuid, 'client', 'essai-48-b@example.test'),
            (acces_z::uuid, client::uuid, dz::uuid, 'client', 'essai-48-z@example.test');
          if e.place <> 'second_en_equipe_puis_acces' then
            insert into memberships (id, user_id, dossier_id, role, email) values
              (acces_s::uuid, second::uuid, dt::uuid, 'client', 'essai-48-s@example.test');
          end if;
        end if;
        if e.place in ('acces_puis_equipe', 'equipe') then
          insert into cabinet_admins (user_id, cabinet_id, role) values (client::uuid, cabinet, 'comptable');
        end if;
        v_req := replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(e.requete,
          '{ENTRER}', entrer), '{VERROU}', verrou), '{DT}', dt), '{DU}', du), '{DZ}', dz), '{A}', acces_a), '{CLIENT}', client),
          '{SECOND}', second), '{TIERS}', tiers), '{CABINET}', cabinet::text);
        begin
          if e.profil = 'service' then
            execute 'set local role service_role';
            perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
          elsif e.profil in ('chef', 'client') then
            execute 'set local role authenticated';
            perform set_config('request.jwt.claims',
              json_build_object('sub', case e.profil when 'chef' then chef else client end, 'role', 'authenticated')::text, true);
          end if;
          execute v_req into v_obs;
          set constraints all immediate;
          set constraints all deferred;
          reset role;
          v_msg := coalesce(v_obs, '');
        exception when others then
          reset role;
          v_code := sqlstate;
          v_msg := sqlerrm;
        end;
        reset role;
        perform set_config('request.jwt.claims', '', true);
        execute replace(replace(replace(replace(replace(resume, '{DT}', dt), '{DU}', du), '{DZ}', dz), '{CLIENT}', client), '{SECOND}', second)
          into v_apres;
        raise exception 'ANNULATION_ETAPE';
      exception when others then
        if sqlerrm <> 'ANNULATION_ETAPE' then
          v_code := 'ESSAI';
          v_msg := sqlstate || ' ' || sqlerrm;
        end if;
      end;
      reset role;
      perform set_config('request.jwt.claims', '', true);
      v_attendu := replace(replace(case when avec then e.avec_elle else e.sans_elle end, 'RLS', refus_rls), 'GARDE', refus_equipe);
      verdicts := verdicts || jsonb_build_object('rang', e.rang,
        'etape', case when not avec and e.sans_elle <> e.avec_elle and e.rang < 100 then 'CONSTAT ' else '' end || e.etape,
        'ok', v_code || ' | ' || v_msg || ' | ' || coalesce(v_apres, '-') = v_attendu,
        'observe', v_code || ' | ' || v_msg || ' | ' || coalesce(v_apres, '-'));
    end loop;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  verdicts := verdicts || jsonb_build_object('rang', 999, 'etape', '999. rien n''est resté : ni les dossiers jetables, ni leurs accès, leur trace et leurs adresses, ni le cabinet jetable, ni les comptes jetables, ni le compte d''essai dans une équipe',
    'ok', not exists (select 1 from dossiers where id in (dt::uuid, du::uuid, dz::uuid))
      and not exists (select 1 from cabinets where id = cabinet_b::uuid)
      and not exists (select 1 from memberships where dossier_id in (dt::uuid, du::uuid, dz::uuid)
                        or id in (acces_a::uuid, acces_b::uuid, acces_z::uuid, acces_s::uuid))
      and not exists (select 1 from trace_des_droits where dossier_id in (dt::uuid, du::uuid, dz::uuid))
      and not exists (select 1 from adresses_des_acces_retires where dossier_id in (dt::uuid, du::uuid, dz::uuid))
      and not exists (select 1 from auth.users where id in (second::uuid, tiers::uuid))
      and not exists (select 1 from cabinet_admins where user_id::text in (client, second, tiers)),
    'observe', 'relu');
  perform set_config('essai.acces_retires_equipe', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.acces_retires_equipe')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
