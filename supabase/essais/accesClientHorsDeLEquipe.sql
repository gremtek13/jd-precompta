-- LE COMPTE D'UNE ÉQUIPE NE REÇOIT PAS D'ACCÈS CLIENT, EN BASE (ACCEQ, la migration n° 46, en production depuis le 14/12/2026,
-- 315 : supabase/schema/20261214083443_acces_client_hors_de_l_equipe.sql). Le récit : HISTORIQUE.md, « 12/12/2026 — ACCEQ : LE COMPTE
-- D'UNE ÉQUIPE NE REÇOIT PAS D'ACCÈS CLIENT, EN BASE (PRÉPARÉE 46) ». À rejouer après toute migration qui touche `memberships`, ses
-- policies ou ses déclencheurs, `cabinet_admins` ou `super_admins`.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   - SANS la migration (CONSTAT, l'état de la production au 12/12/2026) : le rôle du service (`create-client-access`) et le
--     propriétaire ouvrent un accès client au compte d'un membre de l'équipe ou d'un super-administrateur, et déplacent vers un
--     autre dossier, ou vers un tel compte, un accès existant. Ces lignes disent « CONSTAT » et sont VRAIES quand le trou
--     s'observe : l'essai dit l'état, il ne le cache pas ;
--   - AVEC elle : ces écritures se refusent (23514), sous les mots de la garde ; le super-administrateur, sous sa session (la
--     restauration), réinsère toujours l'accès dormant d'un membre ; une mise à jour qui ne change ni le compte ni le dossier
--     passe ; un appelant que la RLS refuse voit 42501, jamais ce refus (la garde ne dit à personne qu'un compte est d'une équipe) ;
--     le catalogue : un déclencheur AFTER ROW sur l'insertion et la mise à jour du compte et du dossier, une garde `security
--     definer` à `search_path` fixé qu'aucun rôle de l'API n'exécute ;
--   - DANS LES DEUX ÉTATS, ce que la migration laisse (ACCEQ-Q1, au cabinet) : un client entre dans l'équipe avec son accès
--     (23Q2Q2-Q1) ; l'accès dormant reçoit encore ses cases ; il ouvre encore au membre, non assigné, la branche client de la RLS.
--     AVEC LA N° 48 en plus (ACCEQ-Q1 (A), `acces_client_retires_a_l_entree_dans_l_equipe`, en production depuis le 15/12/2026,
--     324) : l'entrée dans l'équipe
--     retire l'accès, et les étapes 5, 7, 8, 9 et M6 le constatent (`sous_la_48`) — rien à déplacer, à cocher ni à lire ; son
--     essai à elle : accesClientRetiresALEntreeDansLEquipe.sql.
--   - Les mutations (« M… ») : chaque refus rejoué sans le fait qui le décide — le compte hors de l'équipe, un accès qui ne change
--     ni de compte ni de dossier, le super-administrateur sous sa session — passe : le refus tient à ce fait, et à lui seul.
--
-- Deux dossiers jetables du cabinet du dossier `test`, et un cabinet jetable B (préfixe `ac0e0000-0000-4000-8046`) ; un accès d'essai A, au compte client
-- d'essai. LE MEMBRE DE L'ÉQUIPE ET LE SUPER-ADMINISTRATEUR sont le compte client du jeu, posé dans `cabinet_admins` (« comptable »,
-- assigné à rien) ou dans `super_admins` le temps d'une étape — le patron d'accesOuvertsParLaFonctionSeule.sql : l'essai ne suppose
-- aucun membre d'équipe d'essai. Chaque étape se joue dans sa sous-transaction et s'y ANNULE (`ANNULATION_ETAPE`), le jeu à la fin
-- (`ANNULATION_ESSAI_GLOBALE`), et « rien n'est resté » le relit. Les verdicts voyagent dans un réglage LOCAL
-- (`essai.acces_hors_equipe`) : le fichier se joue d'un seul appel, ne crée ni table ni fonction, ne contient aucune instruction de
-- suppression, et ne rend rien qui dépende d'une ligne hors de ses dossiers.
-- Hors de l'outil d'exécution, en UNE transaction (`psql -1`).
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  dt constant text := 'ac0e0000-0000-4000-8046-0000000000d1';
  du constant text := 'ac0e0000-0000-4000-8046-0000000000d2';
  acces_a constant text := 'ac0e0000-0000-4000-8046-0000000000a1';
  cabinet_b constant text := 'ac0e0000-0000-4000-8046-0000000000c1';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  avec boolean := exists (select 1 from pg_trigger t where t.tgrelid = 'public.memberships'::regclass
                            and t.tgname = 'memberships_hors_de_l_equipe');
  -- La n° 48 (ACCEQ-Q1 (A)) : l'entrée dans l'équipe retire l'accès ; ce que les étapes qui la font observent alors.
  avec48 boolean := exists (select 1 from pg_trigger t where t.tgrelid = 'public.cabinet_admins'::regclass
                              and t.tgname = 'cabinet_admins_acces_client_retires');
  sous_la_48 constant jsonb := jsonb_build_object('5', 'OK | 0 | 0', '7', '42501 | Accès refusé à ce dossier. | 0',
    '8', 'OK | false false 0 | 0', '9', 'OK | 1 | 0', '106', 'OK | 0 | 0');
  verdicts jsonb := '[]'::jsonb;
  e record;
  v_obs text;
  v_code text;
  v_msg text;
  v_apres text;
  v_req text;
  v_attendu text;
  -- L'accès A ouvert par le rôle du service, sans session (le chemin de `create-client-access`), AVANT toute place au cabinet.
  ouvrir_a constant text := $p$insert into memberships (id, user_id, dossier_id, role, email) values ('{A}', '{CLIENT}', '{DT}', 'client', 'essai-titulaire-a@example.test')$p$;
  inserer_a constant text := $q$with m as (insert into memberships (id, user_id, dossier_id, role, email) values ('{A}', '{CLIENT}', '{DT}', 'client', 'essai-titulaire-a@example.test') returning 1)
           select count(*)::text from m$q$;
  resume constant text := $r$select count(*)::text from memberships where dossier_id in ('{DT}', '{DU}')$r$;
  refus_rls constant text := 'new row violates row-level security policy for table "memberships"';
  refus_equipe constant text := 'Ce compte ne peut pas recevoir d''accès client : il sert déjà à l''équipe d''un cabinet ou à l''administration de l''application.';
begin
  verdicts := verdicts || jsonb_build_object('rang', 0,
    'etape', '0. ' || case when avec then 'AVEC la migration acces_client_hors_de_l_equipe'
                           else 'SANS la migration acces_client_hors_de_l_equipe : les lignes CONSTAT disent le trou ouvert' end
      || case when avec48 then ' ; AVEC la n° 48 : l''entrée dans l''équipe retire l''accès' else '' end
      || ' ; les profils : le chef super-administrateur et chef du cabinet, le compte d''essai ni membre ni super-administrateur',
    'ok', exists (select 1 from cabinet_admins where user_id::text = chef and cabinet_id = cabinet and role = 'comptable_en_chef')
      and exists (select 1 from super_admins where user_id::text = chef)
      and not exists (select 1 from cabinet_admins where user_id::text = client)
      and not exists (select 1 from super_admins where user_id::text = client),
    'observe', 'lus');

  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, statut_tva) values
      (dt::uuid, 'ESSAI ACCÈS HORS DE L''ÉQUIPE DT', cabinet, 'tresorerie', '455000', 'exonere'),
      (du::uuid, 'ESSAI ACCÈS HORS DE L''ÉQUIPE DU', cabinet, 'tresorerie', '455000', 'exonere');

    -- Une étape : {rang, profil — `service` (le rôle des Edge Functions, sans session), `proprietaire` (sans session), `chef`
    -- (super-administrateur, sous sa session) ou `client` (le compte d'essai, sous sa session) —, la place du compte d'essai
    -- (`equipe` : « comptable » du cabinet, assigné à rien ; `equipe_ailleurs` : « comptable » d'un cabinet jetable B ; `super` :
    -- super-administrateur ; `a_puis_equipe` : l'accès A ouvert
    -- d'abord, PUIS l'entrée dans l'équipe — l'accès dormant de 23Q2Q2-Q1 ; `a` : l'accès A seul ; null : rien), l'étape, la
    -- requête, ce qui est attendu SANS la migration puis AVEC elle : « code | valeur rendue | accès des deux dossiers relus par le
    -- propriétaire » (`OK` : acceptée ; `RLS` : le refus de la policy ; `GARDE` : le refus de la garde, ses mots exigés)}.
    for e in select * from (values
      (1, 'service', 'equipe', '1. le rôle du service ouvre un accès client au compte d''un membre de l''équipe, assigné à rien',
        '{INSERER_A}', 'OK | 1 | 1', '23514 | GARDE | 0'),
      (2, 'service', 'super', '2. le rôle du service ouvre un accès client au compte d''un super-administrateur',
        '{INSERER_A}', 'OK | 1 | 1', '23514 | GARDE | 0'),
      (12, 'service', 'equipe_ailleurs', '12. le rôle du service ouvre un accès client au compte d''un membre de l''équipe d''UN AUTRE cabinet',
        '{INSERER_A}', 'OK | 1 | 1', '23514 | GARDE | 0'),
      (3, 'proprietaire', 'equipe', '3. le propriétaire, sans session, ouvre un accès client au compte d''un membre de l''équipe',
        '{INSERER_A}', 'OK | 1 | 1', '23514 | GARDE | 0'),
      (4, 'chef', 'equipe', '4. le super-administrateur, sous sa session (la restauration), réinsère l''accès dormant d''un membre (23Q2Q2-Q1)',
        '{INSERER_A}', 'OK | 1 | 1', 'OK | 1 | 1'),
      (5, 'service', 'a_puis_equipe', '5. le rôle du service déplace vers un autre dossier l''accès dormant d''un membre de l''équipe',
        $q$with u as (update memberships set dossier_id = '{DU}' where id = '{A}' returning 1) select count(*)::text from u$q$,
        'OK | 1 | 1', '23514 | GARDE | 1'),
      (6, 'service', 'a', '6. le rôle du service porte un accès existant sur le compte d''un membre de l''équipe (le chef)',
        $q$with u as (update memberships set user_id = '{CHEF}' where id = '{A}' returning 1) select count(*)::text from u$q$,
        'OK | 1 | 1', '23514 | GARDE | 1'),
      (7, 'chef', 'a_puis_equipe', '7. (ACCEQ-Q1 : laissé par la n° 46, retiré par la n° 48) le chef coche « Dossier » et « Banque » sur l''accès dormant d''un membre (changer_droits_acces)',
        $q$select (changer_droits_acces('{A}', null, true, null, null, null, null, null, true)).droit_banque::text$q$,
        'OK | true | 1', 'OK | true | 1'),
      (8, 'client', 'a_puis_equipe', '8. (ACCEQ-Q1 : laissé par la n° 46, retiré par la n° 48) l''accès dormant ouvre au membre, non assigné, la branche client : admin_du_dossier, client_du_dossier, la fiche',
        $q$select public.admin_du_dossier('{DT}')::text || ' ' || public.client_du_dossier('{DT}', 'membre')::text || ' '
             || (select count(*) from dossiers where id = '{DT}')::text$q$,
        'OK | false true 1 | 1', 'OK | false true 1 | 1'),
      (9, 'service', 'a', '9. un client qui a un accès entre dans l''équipe (create-team-member) : la n° 46 ne le refuse pas (avec la n° 48, l''accès part)',
        $q$with c as (insert into cabinet_admins (user_id, cabinet_id, role) values ('{CLIENT}', '{CABINET}', 'comptable') returning 1)
           select count(*)::text from c$q$,
        'OK | 1 | 1', 'OK | 1 | 1'),
      (10, 'client', null, '10. le client, que la RLS refuse, ouvre un accès au compte du chef : 42501, jamais le refus de la garde',
        $q$with m as (insert into memberships (user_id, dossier_id, role, email) values ('{CHEF}', '{DT}', 'client', 'essai-titulaire-a@example.test') returning 1)
           select count(*)::text from m$q$,
        '42501 | RLS | 0', '42501 | RLS | 0'),
      (11, 'proprietaire', null, '11. le catalogue : le déclencheur, sa garde, son search_path, et qui l''exécute (authenticated, anon)',
        $q$select coalesce((select t.tgtype::text || ' ' || t.tgfoid::regprocedure::text || ' '
             || (select string_agg(a.attname, ',' order by a.attname) from pg_attribute a where a.attrelid = t.tgrelid and a.attnum = any (t.tgattr))
             || ' ' || p.prosecdef::text || ' ' || array_to_string(p.proconfig, ',') || ' '
             || has_function_privilege('authenticated', p.oid, 'execute')::text || ' ' || has_function_privilege('anon', p.oid, 'execute')::text
             from pg_trigger t join pg_proc p on p.oid = t.tgfoid
            where t.tgrelid = 'public.memberships'::regclass and t.tgname = 'memberships_hors_de_l_equipe'), 'absent')$q$,
        'OK | absent | 0', 'OK | 21 garder_acces_hors_de_l_equipe() dossier_id,user_id true search_path=public false false | 0'),
      -- Les mutations : le refus rejoué sans le fait qui le décide.
      (101, 'service', null, 'M1. mutation de 1 et 2 : le même accès, le compte d''essai hors de toute équipe — ouvert',
        '{INSERER_A}', 'OK | 1 | 1', 'OK | 1 | 1'),
      (103, 'proprietaire', null, 'M3. mutation de 3 : le même accès, le compte hors de toute équipe — ouvert',
        '{INSERER_A}', 'OK | 1 | 1', 'OK | 1 | 1'),
      (104, 'proprietaire', 'equipe', 'M4. mutation de 4 : la même insertion de l''accès dormant, hors de la session du super-administrateur — refusée',
        '{INSERER_A}', 'OK | 1 | 1', '23514 | GARDE | 0'),
      (105, 'service', 'a', 'M5. mutation de 5 : le même déplacement, le compte hors de toute équipe — passé',
        $q$with u as (update memberships set dossier_id = '{DU}' where id = '{A}' returning 1) select count(*)::text from u$q$,
        'OK | 1 | 1', 'OK | 1 | 1'),
      (106, 'service', 'a_puis_equipe', 'M6. mutation de 5 et 6 : l''accès dormant réécrit sans changer de compte ni de dossier — passé',
        $q$with u as (update memberships set user_id = user_id, dossier_id = dossier_id where id = '{A}' returning 1) select count(*)::text from u$q$,
        'OK | 1 | 1', 'OK | 1 | 1')
    ) as t(rang, profil, place, etape, requete, sans_elle, avec_elle) order by rang loop
      v_obs := null;
      v_code := 'OK';
      v_msg := '';
      v_apres := null;
      begin
        -- La place du compte d'essai, posée par le propriétaire le temps de l'étape.
        perform set_config('request.jwt.claims', '', true);
        if e.place in ('a', 'a_puis_equipe') then
          execute replace(replace(replace(ouvrir_a, '{DT}', dt), '{A}', acces_a), '{CLIENT}', client);
        end if;
        if e.place in ('equipe', 'a_puis_equipe') then
          insert into cabinet_admins (user_id, cabinet_id, role) values (client::uuid, cabinet, 'comptable');
        elsif e.place = 'equipe_ailleurs' then
          insert into cabinets (id, nom) values (cabinet_b::uuid, 'ESSAI ACCÈS HORS DE L''ÉQUIPE B');
          insert into cabinet_admins (user_id, cabinet_id, role) values (client::uuid, cabinet_b::uuid, 'comptable');
        elsif e.place = 'super' then
          insert into super_admins (user_id) values (client::uuid);
        end if;
        v_req := replace(replace(replace(replace(replace(replace(replace(e.requete, '{INSERER_A}', inserer_a),
          '{DT}', dt), '{DU}', du), '{A}', acces_a), '{CHEF}', chef), '{CLIENT}', client), '{CABINET}', cabinet::text);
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
      v_attendu := replace(replace(case when avec48 and sous_la_48 ? e.rang::text then sous_la_48 ->> e.rang::text
                                        when avec then e.avec_elle else e.sans_elle end, 'RLS', refus_rls), 'GARDE', refus_equipe);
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

  -- Rien n'est resté : ni les deux dossiers, ni leurs accès, ni leur trace, ni le compte d'essai dans une équipe ou parmi les
  -- super-administrateurs.
  verdicts := verdicts || jsonb_build_object('rang', 999, 'etape', '999. rien n''est resté : ni les dossiers jetables, ni leurs accès, ni leur trace, ni le cabinet jetable, ni le compte d''essai dans une équipe ou parmi les super-administrateurs',
    'ok', not exists (select 1 from dossiers where id in (dt::uuid, du::uuid))
      and not exists (select 1 from cabinets where id = cabinet_b::uuid)
      and not exists (select 1 from memberships where dossier_id in (dt::uuid, du::uuid) or id = acces_a::uuid)
      and not exists (select 1 from trace_des_droits where dossier_id in (dt::uuid, du::uuid))
      and not exists (select 1 from cabinet_admins where user_id::text = client)
      and not exists (select 1 from super_admins where user_id::text = client)
      and not exists (select 1 from dossier_assignations where user_id::text = client),
    'observe', 'relu');
  perform set_config('essai.acces_hors_equipe', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.acces_hors_equipe')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
