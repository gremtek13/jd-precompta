-- ESSAI DE `lectures_directes_et_receptions_reservees` (EDGE-Q1 (A), EDGE-Q2 (A) ; migration préparée le 02/12/2026). À REJOUER
-- après la migration, en production comme sur une réplique : chaque écriture est annulée par sa sous-transaction, et rien ne
-- se rend qui dépende d'une ligne hors du dossier d'essai (`ac538d93…`, celui du client d'essai). Avant la migration, une
-- ligne « EN ATTENTE ». Un verdict nul est une faute.
--   1. Le catalogue : la RLS, aucune policy hors de la restrictive de la double authentification ; aucun droit des rôles de
--      l'API ni de PUBLIC, le DML au rôle du service ; une garde par table, aux droits de l'appelant ; les trois fonctions aux
--      droits de l'appelant, au rôle du service seul.
--   2. L'anonyme, un compte rattaché à rien et le client : ni lecture ni écriture des journaux, ni les trois fonctions (42501).
--   3. Le compteur, sous le rôle du service : 1, 2, puis nul au plafond de 2 (rien de compté) ; le jour de Paris ; un plafond
--      hors de ses bornes et un compte nul refusés (22023).
--   4. Sa garde : une ligne qui naît à 5 (23514), un saut de deux, un autre jour, la sortie du jour (42501).
--   5. La réservation : prise, puis refusée au rejeu ; achevée une fois ; refusée après l'achèvement ; une empreinte d'une autre
--      forme refusée (22023).
--   6. La reprise : une réservation de cinq minutes sans achèvement se reprend, une de trois minutes non, une achevée non (les
--      instants vieillis le temps d'une sous-transaction, la garde suspendue pour cela seul).
--   7. Sa garde : ni dossier ni empreinte changés, l'achèvement posé par la base, une réservation jeune qui ne sort pas
--      (42501) ; la ligne part avec son dossier (la cascade, la garde l'admettant).
--   8. Rien n'est resté.
do $essai$
declare
  client constant uuid := '797fe440-df8d-4b8e-828b-d148927bfd60';
  dossier_du_client constant uuid := 'ac538d93-7da3-4403-bca6-2d7836810a6f';
  inconnu constant uuid := gen_random_uuid();
  v_compte constant uuid := gen_random_uuid();
  emp1 constant text := md5(gen_random_uuid()::text) || md5(gen_random_uuid()::text);
  emp2 constant text := md5(gen_random_uuid()::text) || md5(gen_random_uuid()::text);
  emp3 constant text := md5(gen_random_uuid()::text) || md5(gen_random_uuid()::text);
  v_a text; v_b text; v_c text; v_d text; v_e text; v_f text; v_g text;
  verdicts jsonb := '[]'::jsonb;
begin
  if to_regclass('public.lectures_directes_d_extract_piece') is null or to_regclass('public.receptions_reservees') is null then
    perform set_config('essai.lectures_directes_et_receptions', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', 'LR. EN ATTENTE de la migration lectures_directes_et_receptions_reservees', 'ok', true, 'observe', 'tables absentes'))::text, true);
    return;
  end if;
  if exists (select 1 from cabinet_admins where user_id = client)
     or not exists (select 1 from memberships m where m.user_id = client and m.dossier_id = dossier_du_client) then
    raise exception 'ESSAI_IMPOSSIBLE : le client d''essai est dans une équipe, ou n''a plus d''accès à son dossier';
  end if;

  -- 1. Le catalogue.
  verdicts := verdicts || jsonb_build_object('rang', 1, 'etape', '1. la RLS, aucune policy hors de la restrictive ; aucun droit des rôles de l''API ni de PUBLIC, le DML au rôle du service ; une garde par table ; les trois fonctions aux droits de l''appelant, au rôle du service seul',
    'ok', (select bool_and(c.relrowsecurity) from pg_class c
            where c.oid in ('public.lectures_directes_d_extract_piece'::regclass, 'public.receptions_reservees'::regclass))
      and not exists (select 1 from pg_policy p
                       where p.polrelid in ('public.lectures_directes_d_extract_piece'::regclass, 'public.receptions_reservees'::regclass)
                         and not (p.polname = 'deux_facteurs' and not p.polpermissive))
      and not exists (select 1 from (values ('anon'), ('authenticated'), ('public')) r(n)
                       cross join (select distinct d.privilege_type from aclexplode(acldefault('r', to_regrole('anon'))) d) p
                       cross join (values ('public.lectures_directes_d_extract_piece'), ('public.receptions_reservees')) t(t)
                       where has_table_privilege(r.n, t.t, p.privilege_type) or has_any_column_privilege(r.n, t.t, 'SELECT'))
      and has_table_privilege('service_role', 'public.lectures_directes_d_extract_piece', 'INSERT')
      and has_table_privilege('service_role', 'public.receptions_reservees', 'UPDATE')
      and (select count(*) from pg_trigger t
            where t.tgrelid in ('public.lectures_directes_d_extract_piece'::regclass, 'public.receptions_reservees'::regclass)
              and not t.tgisinternal and t.tgtype = 31) = 2
      and (select bool_and(not p.prosecdef and not has_function_privilege('authenticated', p.oid, 'execute')
                           and not has_function_privilege('anon', p.oid, 'execute'))
             from pg_proc p where p.pronamespace = 'public'::regnamespace
              and p.proname in ('compter_une_lecture_directe', 'reserver_une_reception', 'achever_une_reception',
                                'garder_lectures_directes_d_extract_piece', 'garder_receptions_reservees'))
      and has_function_privilege('service_role', 'public.compter_une_lecture_directe(uuid, integer)', 'execute')
      and has_function_privilege('service_role', 'public.reserver_une_reception(uuid, text)', 'execute')
      and has_function_privilege('service_role', 'public.achever_une_reception(text)', 'execute'),
    'observe', 'relu au catalogue');

  -- 2. Les rôles de l'API.
  v_a := ''; v_b := '';
  for v_c in select x from unnest(array['anon', 'inconnu', 'client']) x loop
    v_d := null; v_e := null; v_f := null; v_g := null;
    begin
      if v_c = 'anon' then
        set local role anon;
        perform set_config('request.jwt.claims', '{"role":"anon"}', true);
      else
        set local role authenticated;
        perform set_config('request.jwt.claims', json_build_object('sub', case when v_c = 'client' then client else inconnu end,
          'role', 'authenticated')::text, true);
      end if;
      begin perform count(*) from lectures_directes_d_extract_piece; v_d := 'LU'; exception when others then v_d := sqlstate; end;
      begin perform count(*) from receptions_reservees; v_e := 'LU'; exception when others then v_e := sqlstate; end;
      begin perform compter_une_lecture_directe(v_compte, 10); v_f := 'COMPTÉ'; exception when others then v_f := sqlstate; end;
      begin perform reserver_une_reception(dossier_du_client, emp1); v_g := 'RÉSERVÉ'; exception when others then v_g := sqlstate; end;
      reset role;
      raise exception 'ANNULATION_ETAPE';
    exception when others then
      if sqlerrm <> 'ANNULATION_ETAPE' then v_d := coalesce(v_d, sqlstate); end if;
    end;
    reset role;
    perform set_config('request.jwt.claims', '', true);
    v_a := v_a || v_c || ' ' || concat_ws('/', coalesce(v_d, 'nul'), coalesce(v_e, 'nul'), coalesce(v_f, 'nul'), coalesce(v_g, 'nul')) || ' ; ';
    v_b := v_b || case when v_d = '42501' and v_e = '42501' and v_f = '42501' and v_g = '42501' then '' else 'x' end;
  end loop;
  verdicts := verdicts || jsonb_build_object('rang', 2, 'etape', '2. l''anonyme, un compte rattaché à rien et le client ne lisent ni l''un ni l''autre journal, et n''exécutent ni le compte ni la réservation (42501)',
    'ok', v_b = '', 'observe', v_a);

  -- 3 et 4. Le compteur et sa garde, sous le rôle du service.
  v_a := null; v_b := null; v_c := null; v_d := null; v_e := null;
  begin
    set local role service_role;
    v_a := concat_ws(',', coalesce(compter_une_lecture_directe(v_compte, 2)::text, 'nul'), coalesce(compter_une_lecture_directe(v_compte, 2)::text, 'nul'),
                     coalesce(compter_une_lecture_directe(v_compte, 2)::text, 'nul'), coalesce(compter_une_lecture_directe(v_compte, 3)::text, 'nul'));
    select l.nombre::text || ' ' || (l.jour = (now() at time zone 'Europe/Paris')::date)::text into v_b
      from lectures_directes_d_extract_piece l where l.compte = v_compte;
    begin perform compter_une_lecture_directe(v_compte, 0); v_c := 'ACCEPTÉ'; exception when others then v_c := sqlstate; end;
    begin perform compter_une_lecture_directe(null, 5); v_c := v_c || ' ACCEPTÉ'; exception when others then v_c := v_c || ' ' || sqlstate; end;
    begin
      insert into lectures_directes_d_extract_piece (compte, jour, nombre) values (inconnu, current_date, 5);
      v_d := 'INSÉRÉ';
    exception when others then v_d := sqlstate;
    end;
    begin update lectures_directes_d_extract_piece set nombre = nombre + 2 where compte = v_compte; v_d := v_d || ' SAUTÉ';
    exception when others then v_d := v_d || ' ' || sqlstate; end;
    begin update lectures_directes_d_extract_piece set jour = jour - 1 where compte = v_compte; v_d := v_d || ' DÉPLACÉ';
    exception when others then v_d := v_d || ' ' || sqlstate; end;
    begin delete from lectures_directes_d_extract_piece where compte = v_compte; v_d := v_d || ' RETIRÉ';
    exception when others then v_d := v_d || ' ' || sqlstate; end;
    reset role;
    raise exception 'ANNULATION_ETAPE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ETAPE' then v_e := sqlstate || ' ' || sqlerrm; end if;
  end;
  reset role;
  verdicts := verdicts || jsonb_build_object('rang', 3, 'etape', '3. le compteur : 1, 2, puis nul au plafond de 2, 3 au plafond de 3 ; le jour de Paris ; un plafond nul et un compte nul refusés (22023)',
    'ok', v_e is null and v_a = '1,2,nul,3' and v_b = '3 true' and v_c = '22023 22023',
    'observe', concat_ws(' | ', coalesce(v_a, 'nul'), coalesce(v_b, 'nul'), coalesce(v_c, 'nul'), coalesce(v_e, '-')));
  verdicts := verdicts || jsonb_build_object('rang', 4, 'etape', '4. sa garde : une ligne qui naît à 5 (23514), un saut de deux, un autre jour, la sortie du jour (42501)',
    'ok', v_e is null and v_d = '23514 42501 42501 42501', 'observe', coalesce(v_d, 'nul'));

  -- 5 et 7. La réservation et sa garde, sous le rôle du service.
  v_a := null; v_b := null; v_c := null; v_d := null; v_e := null;
  begin
    set local role service_role;
    v_a := concat_ws(',', reserver_une_reception(dossier_du_client, emp1)::text, reserver_une_reception(dossier_du_client, emp1)::text,
                     achever_une_reception(emp1)::text, achever_une_reception(emp1)::text, reserver_une_reception(dossier_du_client, emp1)::text,
                     achever_une_reception(emp3)::text);
    select (r.achevee_le is not null and r.achevee_le >= r.reservee_le)::text into v_b from receptions_reservees r where r.empreinte = emp1;
    begin perform reserver_une_reception(dossier_du_client, 'DUPONT'); v_c := 'ACCEPTÉ'; exception when others then v_c := sqlstate; end;
    perform reserver_une_reception(dossier_du_client, emp2);
    begin update receptions_reservees set dossier_id = gen_random_uuid() where empreinte = emp2; v_d := 'DÉPLACÉ';
    exception when others then v_d := sqlstate; end;
    begin update receptions_reservees set reservee_le = now() - interval '1 hour' where empreinte = emp2; v_d := v_d || ' VIEILLI';
    exception when others then v_d := v_d || ' ' || sqlstate; end;
    begin update receptions_reservees set achevee_le = null where empreinte = emp1; v_d := v_d || ' ROUVERT';
    exception when others then v_d := v_d || ' ' || sqlstate; end;
    begin delete from receptions_reservees where empreinte = emp2; v_d := v_d || ' RETIRÉ';
    exception when others then v_d := v_d || ' ' || sqlstate; end;
    reset role;
    raise exception 'ANNULATION_ETAPE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ETAPE' then v_e := sqlstate || ' ' || sqlerrm; end if;
  end;
  reset role;
  verdicts := verdicts || jsonb_build_object('rang', 5, 'etape', '5. la réservation prise, refusée au rejeu, achevée une fois, refusée après l''achèvement ; une empreinte inconnue ne s''achève pas ; une autre forme refusée (22023)',
    'ok', v_e is null and v_a = 'true,false,true,false,false,false' and v_b = 'true' and v_c = '22023',
    'observe', concat_ws(' | ', coalesce(v_a, 'nul'), coalesce(v_b, 'nul'), coalesce(v_c, 'nul'), coalesce(v_e, '-')));
  verdicts := verdicts || jsonb_build_object('rang', 7, 'etape', '7. sa garde : ni dossier changé, ni instant choisi, ni achèvement défait, ni sortie d''une réservation jeune (42501)',
    'ok', v_e is null and v_d = '42501 42501 42501 42501', 'observe', coalesce(v_d, 'nul'));

  -- 6. La reprise d'une réservation morte : les instants vieillis sous la garde suspendue, le temps de la sous-transaction.
  v_a := null; v_e := null;
  begin
    insert into receptions_reservees (empreinte, dossier_id) values (emp1, dossier_du_client), (emp2, dossier_du_client), (emp3, dossier_du_client);
    alter table receptions_reservees disable trigger receptions_reservees_garde;
    update receptions_reservees set reservee_le = now() - interval '5 minutes' where empreinte = emp1;
    update receptions_reservees set reservee_le = now() - interval '3 minutes' where empreinte = emp2;
    update receptions_reservees set reservee_le = now() - interval '5 minutes', achevee_le = now() - interval '4 minutes' where empreinte = emp3;
    alter table receptions_reservees enable trigger receptions_reservees_garde;
    set local role service_role;
    v_a := concat_ws(',', reserver_une_reception(dossier_du_client, emp1)::text, reserver_une_reception(dossier_du_client, emp2)::text,
                     reserver_une_reception(dossier_du_client, emp3)::text, reserver_une_reception(dossier_du_client, emp1)::text);
    -- Relu dans une instruction à part : la précédente lisait sous son propre instantané, d'avant ses réservations.
    v_a := v_a || ',' || ((select reservee_le from receptions_reservees where empreinte = emp1) > now() - interval '1 minute')::text;
    reset role;
    raise exception 'ANNULATION_ETAPE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ETAPE' then v_e := sqlstate || ' ' || sqlerrm; end if;
  end;
  reset role;
  verdicts := verdicts || jsonb_build_object('rang', 6, 'etape', '6. une réservation de cinq minutes sans achèvement se reprend (une fois), une de trois minutes non, une achevée non',
    'ok', v_e is null and v_a = 'true,false,false,false,true',
    'observe', concat_ws(' | ', coalesce(v_a, 'nul'), coalesce(v_e, '-')));

  -- 8. Rien n'est resté.
  verdicts := verdicts || jsonb_build_object('rang', 8, 'etape', '8. rien n''est resté des sous-transactions : ni ligne, ni garde suspendue',
    'ok', not exists (select 1 from lectures_directes_d_extract_piece l where l.compte in (v_compte, inconnu))
      and not exists (select 1 from receptions_reservees r where r.empreinte in (emp1, emp2, emp3))
      and (select t.tgenabled from pg_trigger t where t.tgrelid = 'public.receptions_reservees'::regclass
            and t.tgname = 'receptions_reservees_garde') = 'O'
      and not has_table_privilege('authenticated', 'public.receptions_reservees', 'SELECT'),
    'observe', 'relu');
  perform set_config('essai.lectures_directes_et_receptions', verdicts::text, true);
end
$essai$;

-- Un verdict nul est une faute : une comparaison à un nul ne passe jamais pour juste.
select v.rang, v.etape, coalesce(v.ok, false) as ok, coalesce(v.observe, 'nul') as observe
from jsonb_to_recordset(current_setting('essai.lectures_directes_et_receptions')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
