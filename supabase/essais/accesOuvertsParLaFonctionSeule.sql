-- UN ACCÈS CLIENT NE S'OUVRE QUE PAR LA FONCTION QUI L'OUVRE (relecture adverse de 285 à 291, 04/12/2026 ; la migration
-- préparée, et en production le même jour, par l'outil : supabase/schema/20261204112757_acces_ouverts_par_la_fonction_seule.sql).
-- Le récit : HISTORIQUE.md, « 04/12/2026 — RELECTURE ADVERSE DE 285 À 291 », « 04/12/2026 — ACCES1 ET CODEMAIL EN PRODUCTION
-- (292, 293) ». À rejouer après toute migration qui touche `memberships`, ses policies ou ses déclencheurs.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   - SANS la migration (CONSTAT, l'état de la production au 04/12/2026) : un simple membre de l'équipe affecté au dossier
--     s'insère un accès client À LUI-MÊME, sous une adresse qui n'est pas la sienne, et devient client du dossier
--     (`client_du_dossier(…, 'membre')` vrai : toutes les fonctions du client lui sont ouvertes) ; un chef qui n'est pas
--     super-administrateur ouvre de même un accès à un compte de l'équipe. Ces lignes disent « CONSTAT » et sont VRAIES
--     quand le trou s'observe : l'essai dit l'état, il ne le cache pas ;
--   - AVEC elle : ces deux insertions se refusent (42501, la RLS) ; le super-administrateur sous sa session (la
--     restauration) et le rôle du service sans session (`create-client-access`) ouvrent toujours un accès ; le client et
--     l'anonyme sont refusés comme hier ; le membre change toujours les droits d'un accès (`changer_droits_acces`) ; le
--     catalogue : la policy au seul super-administrateur, `to authenticated`. Le retrait d'un accès, sa policy à part,
--     que la migration ne touche pas, ne se rejoue pas ici : un essai joué en production ne retire rien.
--
-- Deux dossiers jetables du cabinet du dossier `test` (préfixe `ac0e0000-0000-4000-8041`) ; un accès d'essai A, au compte
-- client d'essai. LE CHEF QUI N'EST PAS SUPER-ADMINISTRATEUR ET LE MEMBRE sont le membre d'équipe d'essai (ESSAIS-Q1,
-- `outils/membre-d-essai/` : comptable du cabinet de `test`, sans accès client), promu chef par son seul rôle ou affecté au
-- dossier le temps d'une étape. Le compte client d'essai, qui porte l'accès A, n'entre jamais dans une équipe : la préparée 48
-- (`acces_client_retires_a_l_entree_dans_l_equipe`, ACCEQ-Q1) lui retirerait ses accès à l'entrée, et l'essai vaut avant
-- comme après elle (un changement de rôle seul ne la déclenche pas). Chaque
-- étape se joue dans sa sous-transaction et s'y ANNULE (`ANNULATION_ETAPE`), le jeu à la fin (`ANNULATION_ESSAI_GLOBALE`),
-- et « rien n'est resté » le relit. Les verdicts voyagent dans un réglage LOCAL (`essai.acces_ouverts`) : le fichier se
-- joue d'un seul appel, ne crée ni table ni fonction, ne contient aucune instruction de suppression, et ne rend rien qui
-- dépende d'une ligne hors de ses dossiers.
-- Hors de l'outil d'exécution, en UNE transaction (`psql -1`).
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  membre constant text := '3e3b0000-0000-4000-8000-000000000001';
  dt constant text := 'ac0e0000-0000-4000-8041-0000000000d1';
  du constant text := 'ac0e0000-0000-4000-8041-0000000000d2';
  acces_a constant text := 'ac0e0000-0000-4000-8041-0000000000a1';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  avec boolean := exists (select 1 from pg_policy p where p.polrelid = 'public.memberships'::regclass
                            and p.polname = 'memberships_write' and pg_get_expr(p.polwithcheck, p.polrelid) = 'is_super_admin()');
  verdicts jsonb := '[]'::jsonb;
  e record;
  v_obs text;
  v_code text;
  v_msg text;
  v_apres text;
  v_req text;
  v_attendu text;
  -- L'accès A ouvert par le rôle du service, sans session : le chemin de `create-client-access`.
  ouvrir_a constant text := $p$select set_config('request.jwt.claims', '', true);
    insert into memberships (id, user_id, dossier_id, role, email) values ('{A}', '{CLIENT}', '{DT}', 'client', 'essai-titulaire-a@example.test')$p$;
  resume constant text := $r$select count(*)::text from memberships where dossier_id in ('{DT}', '{DU}')$r$;
  refus_rls constant text := 'new row violates row-level security policy for table "memberships"';
begin
  verdicts := verdicts || jsonb_build_object('rang', 0,
    'etape', '0. ' || case when avec then 'AVEC la migration acces_ouverts_par_la_fonction_seule'
                           else 'SANS la migration acces_ouverts_par_la_fonction_seule : les lignes CONSTAT disent le trou ouvert' end
      || ' ; les profils : le chef super-administrateur et chef du cabinet, le compte d''essai ni membre ni super-administrateur,'
      || ' le membre d''équipe d''essai comptable du cabinet, ni super-administrateur ni client',
    'ok', exists (select 1 from cabinet_admins where user_id::text = chef and cabinet_id = cabinet and role = 'comptable_en_chef')
      and exists (select 1 from super_admins where user_id::text = chef)
      and not exists (select 1 from cabinet_admins where user_id::text = client)
      and not exists (select 1 from super_admins where user_id::text = client)
      and exists (select 1 from cabinet_admins where user_id::text = membre and cabinet_id = cabinet and role = 'comptable')
      and not exists (select 1 from super_admins where user_id::text = membre)
      and not exists (select 1 from memberships where user_id::text = membre),
    'observe', 'lus');

  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, statut_tva) values
      (dt::uuid, 'ESSAI ACCÈS OUVERTS DT', cabinet, 'tresorerie', '455000', 'exonere'),
      (du::uuid, 'ESSAI ACCÈS OUVERTS DU', cabinet, 'tresorerie', '455000', 'exonere');

    -- Une étape : {rang, profil — `chef` (super-administrateur), `chef_simple` (un chef qui ne l'est pas), `membre` (affecté à
    -- DT), `client`, `service` (le rôle des Edge Functions), `anon`, ou `proprietaire` —, étape, ce que le propriétaire pose
    -- d'abord, la requête du profil, ce qui est attendu SANS la migration puis AVEC elle : « code | valeur rendue | accès
    -- des deux dossiers relus par le propriétaire » (`OK` : acceptée ; `RLS` : le refus de la policy)}.
    for e in select * from (values
      (1, 'membre', '1. un membre affecté au dossier s''insère un accès client À LUI-MÊME, sous l''adresse d''un autre, et devient client du dossier', null,
        $q$insert into memberships (user_id, dossier_id, role, email) values ('{MEMBRE}', '{DT}', 'client', 'le-vrai-client@example.test')
           {ET_PUIS} select client_du_dossier('{DT}', 'membre')::text$q$,
        'OK | true | 1', '42501 | RLS | 0'),
      (2, 'chef_simple', '2. un chef qui n''est pas super-administrateur ouvre directement un accès à un compte de l''équipe', null,
        $q$with m as (insert into memberships (user_id, dossier_id, role, email) values ('{CHEF}', '{DT}', 'client', 'le-vrai-client@example.test') returning 1)
           select count(*)::text from m$q$,
        'OK | 1 | 1', '42501 | RLS | 0'),
      (3, 'chef', '3. le super-administrateur, sous sa session (la restauration), ouvre toujours un accès', null,
        $q$with m as (insert into memberships (id, user_id, dossier_id, role, email) values ('{A}', '{CLIENT}', '{DT}', 'client', 'essai-titulaire-a@example.test') returning 1)
           select count(*)::text from m$q$,
        'OK | 1 | 1', 'OK | 1 | 1'),
      (4, 'service', '4. le rôle du service, sans session (create-client-access), ouvre toujours un accès', null,
        $q$with m as (insert into memberships (id, user_id, dossier_id, role, email) values ('{A}', '{CLIENT}', '{DT}', 'client', 'essai-titulaire-a@example.test') returning 1)
           select count(*)::text from m$q$,
        'OK | 1 | 1', 'OK | 1 | 1'),
      (5, 'client', '5. le client, sans place au cabinet, ne s''ouvre pas d''accès (42501, comme hier)', null,
        $q$with m as (insert into memberships (user_id, dossier_id, role, email) values ('{CLIENT}', '{DT}', 'client', 'le-vrai-client@example.test') returning 1)
           select count(*)::text from m$q$,
        '42501 | RLS | 0', '42501 | RLS | 0'),
      (6, 'anon', '6. l''anonyme non plus', null,
        $q$with m as (insert into memberships (user_id, dossier_id, role, email) values ('{CLIENT}', '{DT}', 'client', 'le-vrai-client@example.test') returning 1)
           select count(*)::text from m$q$,
        '42501 | RLS | 0', '42501 | RLS | 0'),
      (7, 'membre', '7. le membre change toujours les droits d''un accès ouvert par la fonction (changer_droits_acces)', 'OUVRIR_A',
        -- B6a (préparée) : « Banque » suppose « Dossier » (23514), que l'accès neuf ne porte pas ; sous la migration, la
        -- forme à neuf coche les deux d'un geste. Sans elle, la forme à huit, comme hier.
        case when to_regprocedure('public.changer_droits_acces(uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean)') is not null
          then $q$select (changer_droits_acces('{A}', null, true, null, null, null, null, null, true)).droit_banque::text$q$
          else $q$select (changer_droits_acces('{A}', null, true, null, null, null, null, null)).droit_banque::text$q$ end,
        'OK | true | 1', 'OK | true | 1'),
      (8, 'proprietaire', '8. le catalogue : la policy d''insertion d''un accès et ses rôles', null,
        $q$select pg_get_expr(p.polwithcheck, p.polrelid) || ' ' || p.polroles::regrole[]::text from pg_policy p
           where p.polrelid = 'public.memberships'::regclass and p.polname = 'memberships_write' and p.polcmd = 'a'$q$,
        'OK | admin_du_dossier(dossier_id) {-} | 0', 'OK | is_super_admin() {authenticated} | 0')
    ) as t(rang, profil, etape, avant, requete, sans_elle, avec_elle) order by rang loop
      v_obs := null;
      v_code := 'OK';
      v_msg := '';
      v_apres := null;
      begin
        -- L'accès A d'abord, ouvert à un compte qu'aucune équipe ne compte : la 46 (`acces_client_hors_de_l_equipe`, ACCEQ)
        -- refuse au rôle du service l'accès d'un membre d'une équipe, et la préparée 48 retire ses accès au client qui y entre.
        perform set_config('request.jwt.claims', '', true);
        if e.avant = 'OUVRIR_A' then
          execute replace(replace(replace(ouvrir_a, '{DT}', dt), '{A}', acces_a), '{CLIENT}', client);
          perform set_config('request.jwt.claims', '', true);
        end if;
        -- La place du profil dans le cabinet, posée par le propriétaire le temps de l'étape : le membre d'équipe d'essai promu
        -- par son seul rôle (la mise à jour ne touche pas `user_id`), ou affecté au dossier.
        if e.profil = 'chef_simple' then
          update cabinet_admins set role = 'comptable_en_chef' where user_id = membre::uuid and cabinet_id = cabinet;
        elsif e.profil = 'membre' then
          insert into dossier_assignations (dossier_id, user_id) values (dt::uuid, membre::uuid);
        end if;
        v_req := replace(replace(replace(replace(replace(replace(e.requete, '{DT}', dt), '{DU}', du), '{A}', acces_a), '{CHEF}', chef),
                                 '{CLIENT}', client), '{MEMBRE}', membre);
        begin
          if e.profil = 'anon' then
            execute 'set local role anon';
            perform set_config('request.jwt.claims', '{"role":"anon"}', true);
          elsif e.profil = 'service' then
            execute 'set local role service_role';
            perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
          elsif e.profil <> 'proprietaire' then
            execute 'set local role authenticated';
            perform set_config('request.jwt.claims',
              json_build_object('sub', case e.profil when 'chef' then chef when 'client' then client else membre end, 'role', 'authenticated')::text, true);
          end if;
          -- `{ET_PUIS}` coupe la requête en deux instructions : la seconde voit ce que la première a écrit (dans une même
          -- instruction, une fonction ne lit pas la ligne qu'un `with … insert` vient de poser).
          if position('{ET_PUIS}' in v_req) > 0 then
            execute split_part(v_req, '{ET_PUIS}', 1);
            execute split_part(v_req, '{ET_PUIS}', 2) into v_obs;
          else
            execute v_req into v_obs;
          end if;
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
        execute replace(replace(resume, '{DT}', dt), '{DU}', du) into v_apres;
        raise exception 'ANNULATION_ETAPE';
      exception when others then
        if sqlerrm <> 'ANNULATION_ETAPE' then
          v_code := 'ESSAI';
          v_msg := sqlstate || ' ' || sqlerrm;
        end if;
      end;
      reset role;
      perform set_config('request.jwt.claims', '', true);
      v_attendu := replace(case when avec then e.avec_elle else e.sans_elle end, 'RLS', refus_rls);
      verdicts := verdicts || jsonb_build_object('rang', e.rang,
        'etape', case when not avec and e.sans_elle <> e.avec_elle and e.rang < 8 then 'CONSTAT ' else '' end || e.etape,
        'ok', v_code || ' | ' || v_msg || ' | ' || coalesce(v_apres, '-') = v_attendu,
        'observe', v_code || ' | ' || v_msg || ' | ' || coalesce(v_apres, '-'));
    end loop;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  -- Rien n'est resté : ni les deux dossiers, ni leurs accès, ni leur trace, ni le compte d'essai dans le cabinet ; le membre
  -- d'équipe d'essai garde son rôle.
  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni les dossiers jetables, ni leurs accès, ni leur trace, ni le compte d''essai dans le cabinet, ni le membre d''essai promu',
    'ok', not exists (select 1 from dossiers where id in (dt::uuid, du::uuid))
      and not exists (select 1 from memberships where dossier_id in (dt::uuid, du::uuid) or id = acces_a::uuid)
      and not exists (select 1 from trace_des_droits where dossier_id in (dt::uuid, du::uuid))
      and not exists (select 1 from cabinet_admins where user_id::text = client)
      and not exists (select 1 from dossier_assignations where user_id::text = client)
      and exists (select 1 from cabinet_admins where user_id::text = membre and cabinet_id = cabinet and role = 'comptable'),
    'observe', 'relu');
  perform set_config('essai.acces_ouverts', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.acces_ouverts')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
