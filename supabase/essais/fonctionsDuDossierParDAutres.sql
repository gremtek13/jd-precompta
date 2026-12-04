-- LES FONCTIONS D'UN DOSSIER, APPELÉES PAR QUI N'Y A PAS ACCÈS — SUR UNE RÉPLIQUE SEULEMENT, par psql (`-f`, pas `-1` : le
-- fichier ouvre et ANNULE sa propre transaction). À rejouer après toute migration qui crée ou remplace une fonction
-- `security definer` dont le premier paramètre est un dossier. Le récit : HISTORIQUE.md, « 02/12/2026 — LE CONTRÔLE DE LA
-- SÉCURITÉ DE LA BASE À 277 ».
--
-- La question : une fonction `security definer` exécutable par `authenticated`, dont le premier paramètre est un dossier,
-- refuse-t-elle un appelant qui a des droits AILLEURS, sans rien lui apprendre du dossier visé ? La relecture du 30/11/2026
-- ne l'avait éprouvé que pour le client d'essai, sur un autre dossier du même cabinet, et sans laisser d'essai ;
-- `objetsDAilleurs.sql` passe l'objet d'ailleurs avec le dossier PROPRE de l'appelant. Ici, le dossier lui-même est
-- d'ailleurs, pour quatre appelants :
--   membre          le membre d'équipe d'essai, affecté à `test` seul, sur un AUTRE dossier de son cabinet ;
--   chef_ailleurs   le chef d'un AUTRE cabinet, semé ici, sur `test` ;
--   client_ailleurs le client d'essai, accès sur un autre dossier, sur `test`, où il n'en a aucun ;
--   rattache_a_rien un compte connecté rattaché à rien, sur `test`.
-- La boucle part de `pg_proc` : toute fonction de public, `security definer`, exécutable par `authenticated`, dont le premier
-- paramètre est un uuid nommé d'après le dossier, y entre d'elle-même (plancher : 119). Chaque appel passe le dossier visé
-- et des NULL typés pour le reste, puis, le TÉMOIN, un dossier qu'aucune ligne ne porte ; chacun dans une sous-transaction
-- annulée. Verdicts :
--   refusé       42501 sur le dossier visé : le contrôle d'accès passe AVANT toute autre lecture, la validation des
--                paramètres comprise (la règle de CLAUDE.md, « Advisors Supabase ») ;
--   indistinct   un PRÉDICAT de la liste fermée (`admin_du_dossier`, `client_du_dossier`, `droits_sur_le_dossier`,
--                `gere_la_banque`, `gere_la_caisse`, `gere_les_ventes`, et `lit_le_dossier` de B6a, préparée), qui ne lève
--                jamais, rend exactement ce qu'il rend pour le dossier inexistant (faux ou nul) ;
--   EN FAUTE     tout le reste : une fonction qui ne refuse pas en 42501 (elle lit ou valide avant l'accès), ou un
--                prédicat qui distingue le dossier visé de l'inexistant.
-- Le bilan : `FONCTIONS DU DOSSIER PAR D'AUTRES : n appels · r refusés · i indistincts · f en faute · k fonctions` ; « 0 en
-- faute » et le plancher de 119 fonctions sont exigés. Deux mutations, qui doivent mordre, chacune dans une sous-transaction
-- annulée, le corps relu au catalogue : M1 retire le contrôle d'accès de `regler_seuil_du_chiffre_d_affaires` (l'appel du
-- membre doit virer EN FAUTE) ; M2 fait dire à `gere_la_caisse` que le dossier existe (l'appel du chef d'ailleurs aussi).
-- Rejoué le 02/12/2026 sur une copie de la réplique à 277 : 476 appels · 452 refusés · 24 indistincts · 0 en faute ·
-- 119 fonctions, deux mutations sur deux.
\set ON_ERROR_STOP on
set client_min_messages = warning;
begin;
do $garde$ begin
  if not exists (select 1 from pg_roles where rolname = 'proprietaire') then
    raise exception 'ESSAI_HORS_REPLIQUE : cet essai sème un cabinet et un compte ; il ne se joue que sur une réplique ; le rôle proprietaire, que toute réplique porte, est absent : rien n''est écrit.';
  end if;
end $garde$;

create temp table fdpa_appelant (qui text primary key, sub uuid, cible uuid) on commit drop;
create temp table fdpa_resultat (fonction text, qui text, vise text, temoin text, verdict text) on commit drop;
create temp table fdpa_mutation (mutation text, attendu text, observe text, mord boolean) on commit drop;

do $semis$
declare
  v_test constant uuid := '001c7ed7-c23b-4590-901e-693489f8af24';
  v_membre constant uuid := '3e3b0000-0000-4000-8000-000000000001';
  v_client constant uuid := '797fe440-df8d-4b8e-828b-d148927bfd60';
  v_cab_ailleurs constant uuid := 'fd9a0000-0000-4000-8000-0000000000c1';
  v_chef_ailleurs constant uuid := 'fd9a0000-0000-4000-8000-0000000000a1';
  v_voisin uuid;
begin
  -- Le jeu de départ : le membre affecté à `test` seul ; un autre dossier de son cabinet qui ne lui est pas affecté ; le
  -- client sans accès à `test` ; aucun d'eux super-administrateur (tout leur serait ouvert).
  select d.id into v_voisin from dossiers d
   where d.cabinet_id = (select cabinet_id from dossiers where id = v_test) and d.id <> v_test
     and not exists (select 1 from dossier_assignations a where a.dossier_id = d.id and a.user_id = v_membre)
     and not exists (select 1 from memberships m where m.dossier_id = d.id and m.user_id = v_client)
   order by d.id limit 1;
  if v_voisin is null
     or not exists (select 1 from cabinet_admins where user_id = v_membre and role <> 'comptable_en_chef')
     or not exists (select 1 from dossier_assignations where user_id = v_membre and dossier_id = v_test)
     or exists (select 1 from memberships where user_id = v_client and dossier_id = v_test)
     or exists (select 1 from super_admins where user_id in (v_membre, v_client)) then
    raise exception 'ESSAI_IMPOSSIBLE : jeu de départ introuvable (membre affecté à test seul, un dossier voisin, le client hors de test).';
  end if;
  insert into auth.users (id, email) values (v_chef_ailleurs, 'chef-ailleurs@essai.invalid');
  insert into cabinets (id, nom) values (v_cab_ailleurs, 'Cabinet d''ailleurs de l''essai');
  insert into cabinet_admins (cabinet_id, user_id, role) values (v_cab_ailleurs, v_chef_ailleurs, 'comptable_en_chef');
  insert into fdpa_appelant values
    ('membre', v_membre, v_voisin),
    ('chef_ailleurs', v_chef_ailleurs, v_test),
    ('client_ailleurs', v_client, v_test),
    ('rattache_a_rien', 'fd9a0000-0000-4000-8000-0000000000e1', v_test);
end $semis$;

-- Un appel, rendu en une chaîne comparable : `ERR <état> <message>` ou `OK <valeur>`, l'identifiant passé remplacé.
create function pg_temp.fdpa_appel(p_fonction regprocedure, p_sub uuid, p_dossier uuid) returns text
language plpgsql as $f$
declare v_args text := ''; v_res text; v_etat text; v_msg text; i int; p pg_proc;
begin
  select * into p from pg_proc where oid = p_fonction;
  for i in 1 .. p.pronargs - 1 loop
    v_args := v_args || ', null::' || format_type(p.proargtypes[i], null);
  end loop;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    set local role authenticated;
    execute format('select coalesce(string_agg(x::text, ''|''), ''∅'') from (select %s(%L::uuid%s) as x) s',
                   p_fonction::oid::regproc, p_dossier, v_args) into v_res;
    reset role;
    raise exception using errcode = 'FD000', message = 'OK ' || replace(coalesce(v_res, '∅'), p_dossier::text, '<dossier>');
  exception when others then
    get stacked diagnostics v_etat = returned_sqlstate, v_msg = message_text;
    reset role;
    if v_etat = 'FD000' then return v_msg; end if;
    return 'ERR ' || v_etat || ' ' || replace(coalesce(v_msg, ''), p_dossier::text, '<dossier>');
  end;
end $f$;

create function pg_temp.fdpa_jouer(p_fonction regprocedure, p_qui text) returns text
language plpgsql as $f$
declare a fdpa_appelant; v_vise text; v_temoin text;
begin
  select * into a from fdpa_appelant where qui = p_qui;
  v_vise := pg_temp.fdpa_appel(p_fonction, a.sub, a.cible);
  v_temoin := pg_temp.fdpa_appel(p_fonction, a.sub, 'fd9a0000-0000-4000-8000-00000000ffff');
  return case when v_vise like 'ERR 42501 %' then 'refusé'
              when v_vise = v_temoin and p_fonction::oid::regproc::text in ('admin_du_dossier', 'client_du_dossier',
                     'droits_sur_le_dossier', 'gere_la_banque', 'gere_la_caisse', 'gere_les_ventes', 'lit_le_dossier')
                   then 'indistinct'
              else 'EN FAUTE' end
         || E'\x1f' || v_vise || E'\x1f' || v_temoin;
end $f$;

do $boucle$
declare f record; a record; r text[];
begin
  for f in select p.oid::regprocedure as oid from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.prosecdef and p.pronargs > 0
              and has_function_privilege('authenticated', p.oid, 'execute')
              and p.proargtypes[0] = 'uuid'::regtype and coalesce(p.proargnames[1], '') ~ 'dossier'
            order by p.oid::regprocedure::text loop
    for a in select qui from fdpa_appelant order by qui loop
      r := string_to_array(pg_temp.fdpa_jouer(f.oid, a.qui), E'\x1f');
      insert into fdpa_resultat values (f.oid::text, a.qui, r[2], r[3], r[1]);
    end loop;
  end loop;
end $boucle$;

-- M1 : le contrôle d'accès de `regler_seuil_du_chiffre_d_affaires` retiré du corps relu au catalogue (son `if not
-- admin_du_dossier(...)` rendu faux) ; l'appel du membre sur le dossier voisin doit virer EN FAUTE.
do $m1$
declare v_def text; v_mute text; v_verdict text;
begin
  begin
    v_def := pg_get_functiondef('public.regler_seuil_du_chiffre_d_affaires(uuid,text,integer,integer)'::regprocedure);
    v_mute := regexp_replace(v_def, 'not[[:space:]]+public\.admin_du_dossier\(([^)]*)\)', 'false', 'i');
    if v_mute = v_def then raise exception 'ANCRE : le contrôle d''accès n''a pas été trouvé dans le corps'; end if;
    execute v_mute;
    v_verdict := split_part(pg_temp.fdpa_jouer('public.regler_seuil_du_chiffre_d_affaires(uuid,text,integer,integer)'::regprocedure, 'membre'), E'\x1f', 1);
    raise exception using errcode = 'FD001', message = v_verdict;
  exception when others then
    if sqlstate = 'FD001' then
      insert into fdpa_mutation values ('M1. regler_seuil_du_chiffre_d_affaires sans son contrôle d''accès', 'EN FAUTE (membre)',
        sqlerrm, sqlerrm = 'EN FAUTE');
    else
      insert into fdpa_mutation values ('M1. regler_seuil_du_chiffre_d_affaires sans son contrôle d''accès', 'EN FAUTE (membre)',
        'la mutation n''a pas pu se poser : ' || sqlerrm, false);
    end if;
  end;
end $m1$;

-- M2 : `gere_la_caisse` dit que le dossier existe ; l'appel du chef d'ailleurs sur `test` doit virer EN FAUTE.
do $m2$
declare v_verdict text;
begin
  begin
    execute 'create or replace function public.gere_la_caisse(p_dossier_id uuid) returns boolean language sql stable '
         || 'security definer set search_path = public as $c$ select exists (select 1 from dossiers where id = p_dossier_id) $c$';
    v_verdict := split_part(pg_temp.fdpa_jouer('public.gere_la_caisse(uuid)'::regprocedure, 'chef_ailleurs'), E'\x1f', 1);
    raise exception using errcode = 'FD001', message = v_verdict;
  exception when others then
    insert into fdpa_mutation values ('M2. gere_la_caisse dit que le dossier existe', 'EN FAUTE (chef_ailleurs)',
      case when sqlstate = 'FD001' then sqlerrm else 'la mutation n''a pas pu se poser : ' || sqlerrm end,
      sqlstate = 'FD001' and sqlerrm = 'EN FAUTE');
  end;
end $m2$;

\pset footer off
select fonction, qui, verdict, vise, temoin from fdpa_resultat where verdict = 'EN FAUTE' order by 1, 2;
select qui, count(*) filter (where verdict = 'refusé') as refuses, count(*) filter (where verdict = 'indistinct') as indistincts,
       count(*) filter (where verdict = 'EN FAUTE') as en_faute
  from fdpa_resultat group by qui order by qui;
select mutation, attendu, observe, case when mord then 'la mutation mord' else '*** NE MORD PAS ***' end as verdict from fdpa_mutation;
select format('FONCTIONS DU DOSSIER PAR D''AUTRES : %s appels · %s refusés · %s indistincts · %s en faute · %s fonctions%s',
              count(*), count(*) filter (where verdict = 'refusé'), count(*) filter (where verdict = 'indistinct'),
              count(*) filter (where verdict = 'EN FAUTE'), count(distinct fonction),
              case when count(distinct fonction) < 119 then ' · SOUS LE PLANCHER (119)' else '' end) as bilan
  from fdpa_resultat;
rollback;
