-- ESSAI DE `envois_reserves_et_issue_inconnue` (MAIL-PLAFOND-Q1 (A), MAIL-ISSUE-Q1 (A) ; la préparée 51, appliquée par l'outil le
-- 14/12/2026, en production depuis, 321 : supabase/schema/20261214161347_envois_reserves_et_issue_inconnue.sql). À REJOUER
-- après la migration, en production comme sur une réplique : chaque écriture est annulée par sa sous-transaction, et rien ne se
-- rend qui dépende d'une ligne hors du dossier d'essai (`ac538d93…`, celui du client d'essai). Avant la migration, une ligne
-- « EN ATTENTE ». Un verdict nul est une faute.
--   1. Le catalogue : la RLS, aucune policy hors de la restrictive de la double authentification ; aucun droit des rôles de l'API
--      ni de PUBLIC, le DML au rôle du service ; une garde, aux droits de l'appelant ; les deux fonctions aux droits de
--      l'appelant, au rôle du service seul ; la colonne du journal, non nulle, fausse par défaut, sous sa contrainte.
--   2. L'anonyme, un compte rattaché à rien et le client : ni lecture ni écriture du compteur, ni les deux fonctions (42501).
--   3. Le compteur, sous le rôle du service : le jour rendu deux fois, puis nul au plafond de 2 (rien de compté), le jour au
--      plafond de 3 et sans plafond ; un envoi rendu (vrai), puis le compte relu (3, le jour de Paris) ; rien à rendre un autre
--      jour (faux) ; un plafond hors de ses bornes et un dossier nul refusés (22023).
--   4. Sa garde : une ligne qui naît à 5 (23514), un saut de deux, un autre jour, un autre dossier, la sortie du jour (42501) ;
--      sous zéro (23514) ; le jour posé par la base, jamais par l'auteur ; la sortie d'un jour passé admise (le jour vieilli sous
--      la garde suspendue, le temps d'une sous-transaction).
--   5. La colonne : une ligne du journal naît fausse ; vraie, elle se note sans identifiant de Resend, et se refuse avec un
--      (23514).
--   6. Rien n'est resté.
do $essai$
declare
  client constant uuid := '797fe440-df8d-4b8e-828b-d148927bfd60';
  dossier_du_client constant uuid := 'ac538d93-7da3-4403-bca6-2d7836810a6f';
  inconnu constant uuid := gen_random_uuid();
  v_jour constant date := (now() at time zone 'Europe/Paris')::date;
  v_a text; v_b text; v_c text; v_d text; v_e text; v_f text;
  v_email uuid;
  verdicts jsonb := '[]'::jsonb;
begin
  if to_regclass('public.envois_du_jour') is null then
    perform set_config('essai.envois_reserves', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', 'ER. EN ATTENTE de la migration envois_reserves_et_issue_inconnue', 'ok', true, 'observe', 'table absente'))::text, true);
    return;
  end if;
  if exists (select 1 from cabinet_admins where user_id = client)
     or not exists (select 1 from memberships m where m.user_id = client and m.dossier_id = dossier_du_client) then
    raise exception 'ESSAI_IMPOSSIBLE : le client d''essai est dans une équipe, ou n''a plus d''accès à son dossier';
  end if;
  if exists (select 1 from envois_du_jour e where e.dossier_id = dossier_du_client and e.jour = v_jour) then
    raise exception 'ESSAI_IMPOSSIBLE : le dossier d''essai a déjà un compteur des envois aujourd''hui (rejouer demain)';
  end if;

  -- 1. Le catalogue.
  verdicts := verdicts || jsonb_build_object('rang', 1, 'etape', '1. la RLS, aucune policy hors de la restrictive ; aucun droit des rôles de l''API ni de PUBLIC, le DML au rôle du service ; une garde ; les deux fonctions aux droits de l''appelant, au rôle du service seul ; la colonne du journal',
    'ok', (select c.relrowsecurity from pg_class c where c.oid = 'public.envois_du_jour'::regclass)
      and not exists (select 1 from pg_policy p where p.polrelid = 'public.envois_du_jour'::regclass
                       and not (p.polname = 'deux_facteurs' and not p.polpermissive))
      and not exists (select 1 from (values ('anon'), ('authenticated'), ('public')) r(n)
                       cross join (select distinct d.privilege_type from aclexplode(acldefault('r', to_regrole('anon'))) d) p
                       where has_table_privilege(r.n, 'public.envois_du_jour', p.privilege_type)
                          or has_any_column_privilege(r.n, 'public.envois_du_jour', 'SELECT'))
      and has_table_privilege('service_role', 'public.envois_du_jour', 'UPDATE')
      and (select count(*) from pg_trigger t where t.tgrelid = 'public.envois_du_jour'::regclass and not t.tgisinternal and t.tgtype = 31) = 1
      and (select bool_and(not p.prosecdef and not has_function_privilege('authenticated', p.oid, 'execute')
                           and not has_function_privilege('anon', p.oid, 'execute'))
             from pg_proc p where p.pronamespace = 'public'::regnamespace
              and p.proname in ('reserver_un_envoi', 'rendre_un_envoi', 'garder_envois_du_jour'))
      and has_function_privilege('service_role', 'public.reserver_un_envoi(uuid, integer)', 'execute')
      and has_function_privilege('service_role', 'public.rendre_un_envoi(uuid, date)', 'execute')
      and exists (select 1 from pg_attribute a where a.attrelid = 'public.emails_envoyes'::regclass and a.attname = 'issue_inconnue'
                   and a.attnotnull and not a.attisdropped)
      and exists (select 1 from pg_constraint c where c.conrelid = 'public.emails_envoyes'::regclass
                   and c.conname = 'emails_envoyes_issue_inconnue_sans_resend'),
    'observe', 'relu au catalogue');

  -- 2. Les rôles de l'API.
  v_a := ''; v_b := '';
  for v_c in select x from unnest(array['anon', 'inconnu', 'client']) x loop
    v_d := null; v_e := null; v_f := null;
    begin
      if v_c = 'anon' then
        set local role anon;
        perform set_config('request.jwt.claims', '{"role":"anon"}', true);
      else
        set local role authenticated;
        perform set_config('request.jwt.claims', json_build_object('sub', case when v_c = 'client' then client else inconnu end,
          'role', 'authenticated')::text, true);
      end if;
      begin perform count(*) from envois_du_jour; v_d := 'LU'; exception when others then v_d := sqlstate; end;
      begin perform reserver_un_envoi(dossier_du_client, 30); v_e := 'RÉSERVÉ'; exception when others then v_e := sqlstate; end;
      begin perform rendre_un_envoi(dossier_du_client, v_jour); v_f := 'RENDU'; exception when others then v_f := sqlstate; end;
      reset role;
      raise exception 'ANNULATION_ETAPE';
    exception when others then
      if sqlerrm <> 'ANNULATION_ETAPE' then v_d := coalesce(v_d, sqlstate); end if;
    end;
    reset role;
    perform set_config('request.jwt.claims', '', true);
    v_a := v_a || v_c || ' ' || concat_ws('/', coalesce(v_d, 'nul'), coalesce(v_e, 'nul'), coalesce(v_f, 'nul')) || ' ; ';
    v_b := v_b || case when v_d = '42501' and v_e = '42501' and v_f = '42501' then '' else 'x' end;
  end loop;
  verdicts := verdicts || jsonb_build_object('rang', 2, 'etape', '2. l''anonyme, un compte rattaché à rien et le client ne lisent pas le compteur, et n''exécutent ni la réservation ni le retour (42501)',
    'ok', v_b = '', 'observe', v_a);

  -- 3 et 4. Le compteur et sa garde, sous le rôle du service.
  v_a := null; v_b := null; v_c := null; v_d := null; v_e := null;
  begin
    set local role service_role;
    v_a := concat_ws(',', coalesce((reserver_un_envoi(dossier_du_client, 2) = v_jour)::text, 'nul'),
                     coalesce((reserver_un_envoi(dossier_du_client, 2) = v_jour)::text, 'nul'),
                     coalesce((reserver_un_envoi(dossier_du_client, 2) = v_jour)::text, 'nul'),
                     coalesce((reserver_un_envoi(dossier_du_client, 3) = v_jour)::text, 'nul'),
                     coalesce((reserver_un_envoi(dossier_du_client, null) = v_jour)::text, 'nul'),
                     rendre_un_envoi(dossier_du_client, v_jour)::text, rendre_un_envoi(dossier_du_client, v_jour - 1)::text);
    select e.nombre::text || ' ' || (e.jour = v_jour)::text into v_b
      from envois_du_jour e where e.dossier_id = dossier_du_client and e.jour = v_jour;
    begin perform reserver_un_envoi(dossier_du_client, 0); v_c := 'ACCEPTÉ'; exception when others then v_c := sqlstate; end;
    begin perform reserver_un_envoi(null, 5); v_c := v_c || ' ACCEPTÉ'; exception when others then v_c := v_c || ' ' || sqlstate; end;
    begin
      insert into envois_du_jour (dossier_id, jour, nombre) values (inconnu, current_date, 5);
      v_d := 'INSÉRÉ';
    exception when others then v_d := sqlstate;
    end;
    begin update envois_du_jour set nombre = nombre + 2 where dossier_id = dossier_du_client; v_d := v_d || ' SAUTÉ';
    exception when others then v_d := v_d || ' ' || sqlstate; end;
    begin update envois_du_jour set jour = jour - 1 where dossier_id = dossier_du_client; v_d := v_d || ' DÉPLACÉ';
    exception when others then v_d := v_d || ' ' || sqlstate; end;
    begin update envois_du_jour set dossier_id = inconnu where dossier_id = dossier_du_client; v_d := v_d || ' CHANGÉ';
    exception when others then v_d := v_d || ' ' || sqlstate; end;
    begin delete from envois_du_jour where dossier_id = dossier_du_client; v_d := v_d || ' RETIRÉ';
    exception when others then v_d := v_d || ' ' || sqlstate; end;
    begin
      perform rendre_un_envoi(dossier_du_client, v_jour);
      perform rendre_un_envoi(dossier_du_client, v_jour);
      perform rendre_un_envoi(dossier_du_client, v_jour);
      v_d := v_d || ' ' || rendre_un_envoi(dossier_du_client, v_jour)::text;
      update envois_du_jour set nombre = nombre - 1 where dossier_id = dossier_du_client;
      v_d := v_d || ' NÉGATIF';
    exception when others then v_d := v_d || ' ' || sqlstate; end;
    reset role;
    raise exception 'ANNULATION_ETAPE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ETAPE' then v_e := sqlstate || ' ' || sqlerrm; end if;
  end;
  reset role;
  verdicts := verdicts || jsonb_build_object('rang', 3, 'etape', '3. le compteur : le jour deux fois, nul au plafond de 2, le jour au plafond de 3 et sans plafond ; un envoi rendu, rien un autre jour ; 3 envois le jour de Paris ; un plafond nul et un dossier nul refusés (22023)',
    'ok', v_e is null and v_a = 'true,true,nul,true,true,true,false' and v_b = '3 true' and v_c = '22023 22023',
    'observe', concat_ws(' | ', coalesce(v_a, 'nul'), coalesce(v_b, 'nul'), coalesce(v_c, 'nul'), coalesce(v_e, '-')));
  verdicts := verdicts || jsonb_build_object('rang', 4, 'etape', '4. sa garde : une ligne qui naît à 5 (23514), un saut de deux, un autre jour, un autre dossier, la sortie du jour (42501) ; rien à rendre sous zéro, et sous zéro refusé (23514)',
    'ok', v_e is null and v_d = '23514 42501 42501 42501 42501 false 23514', 'observe', coalesce(v_d, 'nul'));

  -- 4 (suite). La sortie d'un jour passé : le jour vieilli sous la garde suspendue, le temps de la sous-transaction.
  v_a := null; v_b := null; v_e := null;
  begin
    insert into envois_du_jour (dossier_id, jour, nombre) values (dossier_du_client, v_jour - 3, 1);
    v_b := (select (e.jour = v_jour)::text from envois_du_jour e where e.dossier_id = dossier_du_client);
    alter table envois_du_jour disable trigger envois_du_jour_garde;
    update envois_du_jour set jour = v_jour - 1 where dossier_id = dossier_du_client and jour = v_jour;
    alter table envois_du_jour enable trigger envois_du_jour_garde;
    set local role service_role;
    delete from envois_du_jour where dossier_id = dossier_du_client and jour = v_jour - 1;
    v_a := (not exists (select 1 from envois_du_jour where dossier_id = dossier_du_client))::text;
    reset role;
    raise exception 'ANNULATION_ETAPE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ETAPE' then v_e := sqlstate || ' ' || sqlerrm; end if;
  end;
  reset role;
  verdicts := verdicts || jsonb_build_object('rang', 5, 'etape', '4 bis. le jour posé par la base, jamais par l''auteur ; la sortie d''un jour passé est admise',
    'ok', v_e is null and v_b = 'true' and v_a = 'true', 'observe', concat_ws(' | ', coalesce(v_b, 'nul'), coalesce(v_a, 'nul'), coalesce(v_e, '-')));

  -- 5. La colonne du journal, sous le rôle du service (la ligne de send-email).
  v_a := null; v_b := null; v_e := null;
  begin
    set local role service_role;
    insert into emails_envoyes (dossier_id, type, destinataire, objet, envoye_par)
    values (dossier_du_client, 'relance_pieces', 'destinataire-de-l-essai', 'objet de l''essai', client)
    returning id into v_email;
    v_a := (select e.issue_inconnue::text from emails_envoyes e where e.id = v_email);
    insert into emails_envoyes (dossier_id, type, destinataire, objet, envoye_par, issue_inconnue)
    values (dossier_du_client, 'relance_pieces', 'destinataire-de-l-essai', 'objet de l''essai', client, true)
    returning id into v_email;
    v_a := v_a || ' ' || (select e.issue_inconnue::text from emails_envoyes e where e.id = v_email);
    begin
      insert into emails_envoyes (dossier_id, type, destinataire, objet, envoye_par, issue_inconnue, resend_id)
      values (dossier_du_client, 'relance_pieces', 'destinataire-de-l-essai', 'objet de l''essai', client, true, 'id-de-resend');
      v_b := 'INSÉRÉ';
    exception when others then v_b := sqlstate;
    end;
    reset role;
    raise exception 'ANNULATION_ETAPE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ETAPE' then v_e := sqlstate || ' ' || sqlerrm; end if;
  end;
  reset role;
  verdicts := verdicts || jsonb_build_object('rang', 6, 'etape', '5. la colonne : une ligne naît fausse ; vraie, elle se note sans identifiant de Resend, et se refuse avec un (23514)',
    'ok', v_e is null and v_a = 'false true' and v_b = '23514',
    'observe', concat_ws(' | ', coalesce(v_a, 'nul'), coalesce(v_b, 'nul'), coalesce(v_e, '-')));

  -- 6. Rien n'est resté.
  verdicts := verdicts || jsonb_build_object('rang', 7, 'etape', '6. rien n''est resté des sous-transactions : ni compteur, ni ligne du journal, ni garde suspendue',
    'ok', not exists (select 1 from envois_du_jour e where e.dossier_id in (dossier_du_client, inconnu))
      and not exists (select 1 from emails_envoyes e where e.dossier_id = dossier_du_client and e.destinataire = 'destinataire-de-l-essai')
      and (select t.tgenabled from pg_trigger t where t.tgrelid = 'public.envois_du_jour'::regclass
            and t.tgname = 'envois_du_jour_garde') = 'O',
    'observe', 'relu');
  perform set_config('essai.envois_reserves', verdicts::text, true);
end
$essai$;

-- Un verdict nul est une faute : une comparaison à un nul ne passe jamais pour juste.
select v.rang, v.etape, coalesce(v.ok, false) as ok, coalesce(v.observe, 'nul') as observe
from jsonb_to_recordset(current_setting('essai.envois_reserves')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
