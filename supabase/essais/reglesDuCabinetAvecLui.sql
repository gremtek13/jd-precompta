-- ESSAI DES RÈGLES DU CABINET QUI PARTENT AVEC LUI (la préparée n° 101 `regles_du_cabinet_avec_lui` :
-- supabase/preparees/20261226050000_regles_du_cabinet_avec_lui.sql ; son retour : supabase/preparees/retour/). Le défaut, établi le
-- 25/12/2026 par outils/repetition/fonctionsEnBase.mts (section 12) sur une copie de la réplique à 334 : une règle apprise « pour
-- tout le cabinet » sur une catégorie commune retenait la ligne du cabinet vidé de ses dossiers et de son équipe (23503).
-- SUR UNE RÉPLIQUE SEULEMENT : il crée des cabinets, un dossier et des règles fictifs, supprime des cabinets et falsifie la clé pour
-- sa mutation. Joué ENTIER, en une transaction qui s'annule (`begin` … `rollback`), par psql sous le super-utilisateur :
--   psql -v ON_ERROR_STOP=1 -f supabase/essais/reglesDuCabinetAvecLui.sql
-- Sans la migration, une ligne dit que l'essai attend, et rien d'autre. À rejouer après toute migration qui touche
-- `tiers_categories_cabinet`, `cabinets` ou leurs clés.
-- Se lit : toute ligne « en faute » est une faute de la migration ; toute mutation qui « NE MORD PAS » est un contrôle qui ne
-- prouve plus rien.

begin;

create temp table rc_verdict (rang serial, controle text, observe text, ok boolean);
create temp table rc_mutation (rang serial, mutation text, observe text, mord boolean);

-- Supprime le cabinet dans une sous-transaction annulée ; rend « OK » ou « <sqlstate> ».
create function pg_temp.supprime(p_cabinet uuid) returns text language plpgsql as $$
begin
  begin
    delete from public.cabinets where id = p_cabinet;
    if not found then return 'AUCUNE LIGNE'; end if;
    raise exception using errcode = 'P0003', message = 'OK';
  exception when sqlstate 'P0003' then return 'OK';
            when others then return sqlstate;
  end;
end
$$;

-- De même, mais rend aussi la contrainte qui retient (« 23503 <contrainte> ») : un cabinet retenu par son équipe se distingue d'un
-- cabinet retenu par sa règle, que la migration fait partir (relecture adverse du 25/12/2026 : l'essai ne prouvait que la retenue par
-- un dossier).
create function pg_temp.retenu_par(p_cabinet uuid) returns text language plpgsql as $$
declare
  contrainte text;
begin
  begin
    delete from public.cabinets where id = p_cabinet;
    if not found then return 'AUCUNE LIGNE'; end if;
    raise exception using errcode = 'P0003', message = 'OK';
  exception when sqlstate 'P0003' then return 'OK';
            when others then
              get stacked diagnostics contrainte = constraint_name;
              return sqlstate || ' ' || coalesce(contrainte, '');
  end;
end
$$;

do $essai$
declare
  a constant uuid := '101c0000-0000-4000-8000-0000000000a1';   -- un cabinet sans dossier ni membre, une règle sur une commune
  b constant uuid := '101c0000-0000-4000-8000-0000000000b1';   -- un cabinet qui a encore un dossier, une règle sur une commune
  c constant uuid := '101c0000-0000-4000-8000-0000000000c1';   -- un cabinet sans dossier qui a encore un membre, une règle sur une commune
  d constant uuid := '101c0000-0000-4000-8000-0000000000d1';
  u constant uuid := '101c0000-0000-4000-8000-0000000000e1';   -- le membre de son équipe (un compte fictif)
  commune uuid;
  ailleurs bigint;
  issue text;
begin
  if not exists (select 1 from pg_roles where rolname = 'proprietaire') then
    raise exception 'ESSAI_HORS_REPLIQUE : cet essai supprime des cabinets ; il ne se joue que sur une réplique.';
  end if;
  if not exists (select 1 from pg_constraint c where c.conname = 'tiers_categories_cabinet_cabinet_id_fkey'
                   and c.conrelid = 'public.tiers_categories_cabinet'::regclass and c.confdeltype = 'c') then
    insert into rc_verdict (controle, observe, ok) values ('RC. les règles du cabinet : EN ATTENTE de la migration regles_du_cabinet_avec_lui', 'la clé sans action', true);
    return;
  end if;
  select id into commune from public.categories where dossier_id is null order by code, id limit 1;
  select count(*) into ailleurs from public.tiers_categories_cabinet where cabinet_id not in (a, b, c);
  insert into public.cabinets (id, nom) values (a, 'ESSAI 101 SANS DOSSIER'), (b, 'ESSAI 101 AVEC UN DOSSIER'), (c, 'ESSAI 101 AVEC UN MEMBRE');
  insert into public.dossiers (id, nom, cabinet_id, mode_comptable) values (d, 'ESSAI 101 DOSSIER', b, 'tresorerie');
  insert into auth.users (id, email) values (u, 'essai-101-membre@example.invalid');
  insert into public.cabinet_admins (user_id, cabinet_id, role) values (u, c, 'comptable');
  insert into public.tiers_categories_cabinet (cabinet_id, tiers_normalise, categorie_id)
    values (a, 'essai 101 a', commune), (b, 'essai 101 b', commune), (c, 'essai 101 c', commune);

  issue := pg_temp.supprime(a);
  insert into rc_verdict (controle, observe, ok) values ('RC-1. un cabinet sans dossier ni membre, qui a appris une règle sur une catégorie commune, se supprime', issue, issue = 'OK');
  issue := pg_temp.supprime(b);
  insert into rc_verdict (controle, observe, ok) values ('RC-2. un cabinet qui a encore un dossier reste retenu (23503), la clé de dossiers sans action', issue, issue = '23503');
  delete from public.cabinets where id = a;
  insert into rc_verdict (controle, observe, ok) values ('RC-3. sa règle part avec lui',
    (select count(*) from public.tiers_categories_cabinet where cabinet_id = a)::text, not exists (select 1 from public.tiers_categories_cabinet where cabinet_id = a));
  insert into rc_verdict (controle, observe, ok) values ('RC-4. la règle du cabinet resté reste',
    (select count(*) from public.tiers_categories_cabinet where cabinet_id = b)::text, (select count(*) from public.tiers_categories_cabinet where cabinet_id = b) = 1);
  insert into rc_verdict (controle, observe, ok) values ('RC-5. aucune règle d''un autre cabinet n''a bougé',
    (select count(*) from public.tiers_categories_cabinet where cabinet_id not in (a, b, c))::text, (select count(*) from public.tiers_categories_cabinet where cabinet_id not in (a, b, c)) = ailleurs);
  insert into rc_verdict (controle, observe, ok) values ('RC-6. la catégorie commune reste', commune::text, exists (select 1 from public.categories where id = commune));
  issue := pg_temp.retenu_par(c);
  insert into rc_verdict (controle, observe, ok) values ('RC-7. un cabinet sans dossier qui a encore un membre reste retenu par son équipe (23503), la clé de cabinet_admins sans action', issue, issue = '23503 cabinet_admins_cabinet_id_fkey');
  insert into rc_verdict (controle, observe, ok) values ('RC-8. son membre et sa règle restent',
    (select count(*) from public.cabinet_admins where cabinet_id = c)::text || ' membre, ' || (select count(*) from public.tiers_categories_cabinet where cabinet_id = c)::text || ' règle',
    exists (select 1 from public.cabinet_admins where user_id = u and cabinet_id = c) and exists (select 1 from public.tiers_categories_cabinet where cabinet_id = c));

  -- La mutation : la clé d'hier, sans action — le premier contrôle doit refuser.
  insert into public.cabinets (id, nom) values (a, 'ESSAI 101 SANS DOSSIER');
  insert into public.tiers_categories_cabinet (cabinet_id, tiers_normalise, categorie_id) values (a, 'essai 101 a', commune);
  begin
    alter table public.tiers_categories_cabinet drop constraint tiers_categories_cabinet_cabinet_id_fkey,
      add constraint tiers_categories_cabinet_cabinet_id_fkey foreign key (cabinet_id) references public.cabinets (id);
    issue := pg_temp.supprime(a);
    raise exception using errcode = 'P0004', message = issue;
  exception when sqlstate 'P0004' then
    insert into rc_mutation (mutation, observe, mord) values ('M1 — la clé sans action : le cabinet sans dossier reste retenu par sa règle (RC-1)', sqlerrm, sqlerrm = '23503');
  end;
  -- La mutation : l'équipe partie en cascade avec son cabinet — RC-7 doit refuser (le cabinet partirait avec son membre).
  begin
    alter table public.cabinet_admins drop constraint cabinet_admins_cabinet_id_fkey,
      add constraint cabinet_admins_cabinet_id_fkey foreign key (cabinet_id) references public.cabinets (id) on delete cascade;
    issue := pg_temp.retenu_par(c);
    raise exception using errcode = 'P0004', message = issue;
  exception when sqlstate 'P0004' then
    insert into rc_mutation (mutation, observe, mord) values ('M2 — la clé de cabinet_admins en cascade : le cabinet qui a encore un membre n''est plus retenu (RC-7)', sqlerrm, sqlerrm <> '23503 cabinet_admins_cabinet_id_fkey');
  end;
end
$essai$;

select 'INVARIANTS' as tableau, controle as ligne, case when ok then 'juste' else '*** EN FAUTE ***' end as resultat, observe as detail
  from rc_verdict
union all
select 'MUTATIONS', mutation, case when mord then 'le contrôle mord' else '*** NE MORD PAS ***' end, observe
  from rc_mutation
union all
select 'BILAN', 'invariants et mutations',
  (select count(*) filter (where not ok) from rc_verdict) || ' en faute / ' || (select count(*) from rc_verdict) || ' ; '
  || (select count(*) filter (where mord) from rc_mutation) || ' mutations sur ' || (select count(*) from rc_mutation) || ' qui mordent', ''
order by 1 desc, 2;

rollback;
