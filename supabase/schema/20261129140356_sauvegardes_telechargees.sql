-- LA DATE DE CHAQUE SAUVEGARDE TÉLÉCHARGÉE D'UN DOSSIER, GARDÉE EN BASE (SAUVQ1-Q1 (A), tranchée par le cabinet le 29/11/2026, à
-- la recommandation) — PRÉPARÉE le 29/11/2026, PAS APPLIQUÉE. Le constat : HISTORIQUE.md, « 28/11/2026 — CINQ RÉPONSES DU
-- CABINET, CÔTÉ ÉCRANS » (SAUV-Q1 : la confirmation d'une suppression ne rappelle que la sauvegarde téléchargée depuis l'onglet
-- ouvert) ; le récit : « 29/11/2026 — VERS-Q1, SAUVQ1-Q1, RGPD5 ET PIECE-Q1 ». Son retour :
-- supabase/preparees/retour/20261129121100_retour_sauvegardes_telechargees.sql. Son essai :
-- supabase/essais/sauvegardesTelechargees.sql (sur une réplique). Le module qui la redit : src/lib/sauvegardesTelechargees.ts
-- (`SAUVEGARDES_TELECHARGEES_PREVUES`, baissé), confronté à ce texte par src/lib/sauvegardesTelechargees.test.ts.
--
-- CE QU'ELLE POSE.
--   1. `sauvegardes_telechargees` : une ligne par sauvegarde d'un dossier téléchargée — le dossier (la ligne part avec lui),
--      le compte qui l'a faite (sans clé étrangère : retirer un compte n'efface pas la trace), l'instant, le nombre de lignes
--      de la sauvegarde. Aucun contenu : ni ligne, ni nom de fichier, ni empreinte.
--   2. Sous RLS : le cabinet du dossier la lit (`admin_du_dossier`, le super-administrateur compris), jamais un client ; aucune
--      policy n'écrit, ne réécrit ni ne retire une ligne : la RLS refuse toute écriture directe, les droits du DML que la table
--      reçoit de naissance restant ceux de toute table (rls.sql, HR5). Une parole datée ne se réécrit pas.
--   3. `attester_sauvegarde_telechargee(p_dossier_id, p_nb_lignes)`, aux droits du propriétaire, au cabinet du dossier seul,
--      vérifié avant toute écriture (42501) : l'auteur et l'instant posés par la base (`auth.uid()`, `now()`), jamais par
--      l'appelant ; le nombre de lignes borné (22023). Elle rend l'identifiant et l'instant écrits.
--   4. La restrictive `deux_facteurs` de la double authentification, si sa migration est déjà en base (sinon, sa boucle la
--      posera) : les deux se collent dans les deux ordres.
--
-- CE QUI A ÉTÉ CHOISI, ET POURQUOI :
--   - l'attestation APRÈS le téléchargement, par l'écran, plutôt qu'une écriture de la lecture : la base ne voit pas un fichier
--     arriver sur le disque du cabinet ; ce qu'elle garde est ce que l'écran a produit et remis au navigateur, comme la copie
--     des fichiers (`attester_copie_des_fichiers`) ;
--   - hors de la sauvegarde d'un dossier (`acces: 'cabinet'`, src/lib/sauvegarde.ts) : une sauvegarde ne porte pas sa propre
--     trace, et un dossier restauré repart sans elle — la confirmation dit alors qu'aucune n'est gardée, ce qui pousse à en
--     refaire une avant de supprimer ;
--   - le cabinet du dossier, pas le chef seul : qui peut télécharger la sauvegarde l'atteste.
--
-- CE QU'ELLE NE CHANGE PAS : ni `dossiers`, ni aucune fonction d'hier (`admin_du_dossier` est appelée, jamais réécrite).
-- L'application ne lit ni n'écrit rien de neuf tant que `SAUVEGARDES_TELECHARGEES_PREVUES` est baissé.
--
-- À APPLIQUER PAR L'OUTIL : aucune instruction n'y retire quoi que ce soit. L'ORDRE : cette migration ; puis, dans un même
-- commit, le fichier rangé dans l'export sous sa version d'historique et le drapeau levé. VERSION PROVISOIRE, HORS DE L'EXPORT.
-- Ni barre oblique inverse, ni retour chariot.

-- ══ 0. La garde de tête ══════════
-- Elle refuse une seconde application ; une base où manquerait la colonne qu'elle lit ; et la fonction appelée, si elle n'est
-- plus celle qu'elle suppose (l'empreinte de son corps, relevée le 29/11/2026 sur une copie de la réplique portée à 267).
do $garde$
declare
  v_nombre integer;
begin
  if to_regclass('public.sauvegardes_telechargees') is not null
     or to_regprocedure('public.attester_sauvegarde_telechargee(uuid, integer)') is not null then
    raise exception 'La migration sauvegardes_telechargees est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  select count(*) into v_nombre from pg_attribute a
   where not a.attisdropped and a.attrelid = 'public.dossiers'::regclass and a.attname = 'id';
  if v_nombre <> 1 then
    raise exception 'La colonne dossiers.id manque : relire la base.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.admin_du_dossier(uuid)'))
       is distinct from '30e9b7246cb939741fe58f4ffc27adf4' then
    raise exception 'La fonction public.admin_du_dossier(uuid) n''est plus celle que cette migration suppose (empreinte attendue 30e9b724…) : la relire avant d''appliquer cette migration.';
  end if;
end
$garde$;

-- ══ 1. La table ══════════
create table public.sauvegardes_telechargees (
  id uuid primary key default gen_random_uuid(),
  dossier_id uuid not null references public.dossiers (id) on delete cascade,
  faite_le timestamptz not null default now(),
  faite_par uuid not null,
  nb_lignes integer not null,
  constraint sauvegardes_telechargees_nb_lignes check (nb_lignes between 0 and 100000000)
);

comment on table public.sauvegardes_telechargees is
  'Les sauvegardes d''un dossier téléchargées (SAUVQ1-Q1) : une ligne par sauvegarde remise au navigateur, écrite par attester_sauvegarde_telechargee seule ; lue par le cabinet du dossier, jamais par un client ; ni réécrite ni retirée, hors de la cascade du dossier. Aucun contenu.';
comment on column public.sauvegardes_telechargees.faite_par is
  'Le compte (auth.uid) qui a téléchargé la sauvegarde, sans clé étrangère : retirer un compte n''efface pas la trace.';
comment on column public.sauvegardes_telechargees.faite_le is
  'L''instant de l''attestation, posé par la base, jamais par l''appelant.';
comment on column public.sauvegardes_telechargees.nb_lignes is
  'Le nombre de lignes de la sauvegarde téléchargée, de 0 à cent millions.';

create index sauvegardes_telechargees_dossier on public.sauvegardes_telechargees (dossier_id, faite_le);

alter table public.sauvegardes_telechargees enable row level security;

create policy sauvegardes_telechargees_lecture on public.sauvegardes_telechargees
  for select to authenticated using (public.admin_du_dossier(dossier_id));

-- Aucune policy d'écriture : la RLS refuse toute insertion directe, et une mise à jour ou un retrait directs n'atteignent aucune
-- ligne. Les droits du DML restent ceux que toute table reçoit (droits_hors_rls ; rls.sql, HR5).

-- ══ 2. L'attestation ══════════
create function public.attester_sauvegarde_telechargee(p_dossier_id uuid, p_nb_lignes integer)
  returns table (id uuid, faite_le timestamptz)
  language plpgsql
  security definer
  set search_path = public
as $$
begin
  if auth.uid() is null or p_dossier_id is null or not public.admin_du_dossier(p_dossier_id) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  if p_nb_lignes is null or p_nb_lignes < 0 or p_nb_lignes > 100000000 then
    raise exception 'Le nombre de lignes d''une sauvegarde va de 0 à cent millions.' using errcode = '22023';
  end if;
  return query
    insert into public.sauvegardes_telechargees as s (dossier_id, faite_par, nb_lignes)
    values (p_dossier_id, auth.uid(), p_nb_lignes)
    returning s.id, s.faite_le;
end
$$;

comment on function public.attester_sauvegarde_telechargee(uuid, integer) is
  'SAUVQ1-Q1 : atteste une sauvegarde du dossier téléchargée — le cabinet du dossier seul (42501), l''auteur et l''instant posés par la base, le nombre de lignes borné (22023). Rend l''identifiant et l''instant écrits.';

revoke execute on function public.attester_sauvegarde_telechargee(uuid, integer) from public, anon;
grant execute on function public.attester_sauvegarde_telechargee(uuid, integer) to authenticated;

-- ══ 3. La double authentification exigée (C7, second temps), si elle est déjà en base ══════════
do $deux_facteurs$
begin
  if to_regprocedure('public.deux_facteurs_satisfaits()') is not null then
    execute 'create policy deux_facteurs on public.sauvegardes_telechargees as restrictive for all to authenticated '
      || 'using ((select public.deux_facteurs_satisfaits())) with check ((select public.deux_facteurs_satisfaits()))';
  end if;
end
$deux_facteurs$;

-- ══ 4. La garde de fin ══════════
-- Relu au catalogue : la RLS active ; une seule policy permissive, la lecture du cabinet du dossier, et la restrictive de la
-- double authentification quand elle est en base ; l'attestation aux
-- droits du propriétaire, le chemin fixé, exécutée par authenticated, ni par l'anonyme ni par PUBLIC ; la borne ; la table vide.
do $fin$
declare
  v_table constant regclass := 'public.sauvegardes_telechargees'::regclass;
begin
  if not (select c.relrowsecurity from pg_class c where c.oid = v_table) then
    raise exception 'La table sauvegardes_telechargees n''a pas sa RLS.';
  end if;
  if (select count(*) from pg_policy p
       where p.polrelid = v_table and p.polpermissive and p.polname = 'sauvegardes_telechargees_lecture' and p.polcmd = 'r'
         and p.polroles = array['authenticated'::regrole]::oid[]
         and pg_get_expr(p.polqual, p.polrelid) = 'admin_du_dossier(dossier_id)') <> 1
     or (select count(*) from pg_policy p where p.polrelid = v_table and p.polpermissive) <> 1
     or exists (select 1 from pg_policy p where p.polrelid = v_table and not p.polpermissive and p.polname <> 'deux_facteurs')
     or (select count(*) from pg_policy p where p.polrelid = v_table and not p.polpermissive)
        <> (case when to_regprocedure('public.deux_facteurs_satisfaits()') is null then 0 else 1 end) then
    raise exception 'La table sauvegardes_telechargees porte une policy que la migration ne pose pas.';
  end if;
  if (select count(*) from pg_proc p
       where p.oid = 'public.attester_sauvegarde_telechargee(uuid, integer)'::regprocedure
         and p.prosecdef and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')
         and not has_function_privilege('anon', p.oid, 'execute')
         and has_function_privilege('authenticated', p.oid, 'execute')
         and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)) <> 1 then
    raise exception 'L''attestation d''une sauvegarde téléchargée n''a pas les droits que la migration pose.';
  end if;
  if not exists (select 1 from pg_constraint c where c.conrelid = v_table and c.contype = 'c'
                  and c.conname = 'sauvegardes_telechargees_nb_lignes') then
    raise exception 'La borne du nombre de lignes manque.';
  end if;
  if exists (select 1 from pg_trigger t where t.tgrelid = v_table and not t.tgisinternal) then
    raise exception 'La table sauvegardes_telechargees porte un déclencheur que la migration ne pose pas.';
  end if;
  if exists (select 1 from public.sauvegardes_telechargees) then
    raise exception 'La table sauvegardes_telechargees ne naît pas vide.';
  end if;
end
$fin$;
