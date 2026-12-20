-- LES RECETTES D'AVANT LA REPRISE, POUR LE SEUL CALCUL DE L'EXONÉRATION DE L'ARTICLE 151 SEPTIES (SORTIE151-Q1 (A), décision du
-- cabinet du 20/12/2026). La préparée n° 68, préparée le 20/12/2026 sur une copie de réplique égale à la production (la dernière
-- migration en base : 20261219160713 `cotisations_a_la_validation`).
--
-- LE CONSTAT. À la sortie d'un bien du registre, l'exonération de l'article 151 septies se propose sur la moyenne des recettes HT
-- encaissées des deux années civiles qui précèdent celle de la sortie (CGI, art. 151 septies, II ; BOI-BIC-PVMV-40-10-10-30, § 70,
-- auquel renvoie BOI-BNC-BASE-30-30-30-10 ; hypothèse H7 de la conception 63 : la ligne 4, case AD, des 2035). L'application ne les
-- lit que dans les 2035 qu'elle a VALIDÉES (`exercices_valides`, l'instantané). Un dossier repris — première année tenue 2025, une
-- activité depuis 2019 — n'a aucune 2035 validée pour 2023 ni pour 2024 : à une sortie de 2025 ou de 2026, l'exonération ne se
-- calcule pas, et l'écran refuse de la retenir (`REFUS_DE_L_EXONERATION_NON_PROPOSEE`). C'est le cas du premier dossier réel s'il
-- cède un bien en 2025 ou 2026, et de la démonstration.
--
-- LA RÉPONSE DU CABINET (A) : « Laisser le cabinet saisir les recettes des années d'avant la reprise (au plus deux), pour ce seul
-- calcul. »
--
-- CE QU'ELLE POSE.
-- 1. La table `recettes_d_avant_la_reprise` : par dossier et par année, le montant net des recettes (la case AD, ligne 4, de la
--    2035 déposée pour cette année), en centimes entiers. Une ligne par année, au plus deux par dossier en pratique (la garde).
-- 2. Sa policy : le cabinet du dossier seul (`admin_du_dossier`, `to authenticated`) ; AUCUNE branche client — ni lecture ni
--    écriture : un montant de recettes est un chiffre du dossier, que la base ne montre au client que par les cases qu'il coche.
-- 3. Sa garde, `garder_recettes_d_avant_la_reprise` (`security definer`, avant toute écriture), qui refuse en 23514 :
--    - une année qui n'est pas l'une des deux qui précèdent la première année tenue du dossier (`dossiers.premiere_annee_tenue`),
--      ou un dossier dont la première année tenue n'est pas dite — ce n'est pas un moyen de réécrire les recettes d'une année tenue ;
--    - l'année d'un exercice VALIDÉ : sa 2035 validée fait foi, la saisie ne la double pas ;
--    - une ligne dont les DEUX exercices qui la lisent (l'année qui la suit et la suivante) sont validés : elle ne se pose, ne
--      change ni ne se retire plus. Elle reste ouverte tant que l'un des deux est ouvert : un dossier repris en 2025 dont 2025 est
--      validé sans que 2024 ait été dite peut encore la dire pour une sortie de 2026 (la gelée au premier exercice validé aurait
--      rendu le cas de la fiche insoluble). Ce qu'un exercice validé a figé ne bouge pas : la sortie garde son taux d'exonération
--      (`exoneration_numerateur`, `_denominateur`), figé avec elle ; la saisie ne nourrit que la PROPOSITION et ses contrôles
--      (`sorties-a-reprendre`, `exonerations-non-retenues`), qui ne jugent que les exercices ouverts ;
--    - une ligne qui changerait de dossier ou d'année.
--    L'auteur, la création et la dernière modification sont tenus par la base pour tout auteur ; seule l'insertion du
--    super-administrateur (la restauration) redonne ceux qu'elle a lus, et passe les refus de l'année : une restauration
--    redonne ses lignes telles qu'elles étaient, la première année tenue eût-elle changé depuis (le plan les restaure avant les
--    exercices validés, dont le gel les refuserait sinon).
--    La suppression d'un dossier emporte ses lignes (la cascade) : la garde la laisse passer.
-- 4. La restrictive `deux_facteurs`, sous condition que sa fonction existe (le second temps de la double authentification).
-- 5. La porte `_acces_avant_les_gardes`, posée en clair : la garde est `security definer`, et ses refus ne doivent rien dire à qui
--    n'a pas le dossier (GARDES-Q1).
--
-- LES CHOIX, ET CE QUI EST ÉCARTÉ.
-- - Une table à part plutôt qu'une colonne des `saisies_2035` : celles-ci appartiennent à un exercice tenu, que sa validation fige ;
--   une année d'avant la reprise n'est pas tenue, n'a pas d'exercice et ne se valide jamais.
-- - La case AD seule, comme l'instantané d'une 2035 validée la porte (H7), et rien d'autre de la 2035 déposée : « pour ce seul
--   calcul ». Les deux années au plus : la sortie d'une année N lit N−2 et N−1, et une sortie se juge dans une année tenue.
-- - Ni lecture du client, ni droit d'API au-delà des quatre de toute table neuve (DHR-Q1) : rien de plus que la règle.
--
-- CE QU'ELLE NE CHANGE PAS. Aucune table existante, aucune fonction existante, aucune policy existante ; aucun moteur. Tant que le
-- drapeau de l'application (`RECETTES_D_AVANT_LA_REPRISE_PREVUES`, src/lib/recettesDAvantLaReprise.ts) est baissé, rien ne lit ni
-- n'écrit la table, et la sauvegarde ne la nomme pas.
--
-- À APPLIQUER PAR L'OUTIL (`apply_migration`) : aucun retrait de table, de colonne ni de donnée. Puis : le fichier rangé dans
-- l'export sous la version de sa ligne d'historique, les trois contrôles de supabase/schema/README.md, son essai
-- (supabase/essais/recettesDAvantLaReprise.sql) rejoué sans faute, `rls.sql` rejoué, et le drapeau levé dans le même commit.
-- Son retour (supabase/preparees/retour/20261220161800_retour_recettes_d_avant_la_reprise.sql) retire la table et ses lignes : il
-- se colle, le drapeau baissé d'abord.

-- ══ Garde de tête ══ Ce qu'elle suppose de la base, à l'empreinte des corps des fonctions qu'elle appelle.
do $garde$
declare
  v_f text;
begin
  if to_regclass('public.recettes_d_avant_la_reprise') is not null then
    raise exception 'La migration recettes_d_avant_la_reprise est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if to_regclass('public.dossiers') is null or to_regclass('public.exercices_valides') is null then
    raise exception 'recettes_d_avant_la_reprise : une table dont elle dépend manque (les dossiers, les exercices validés) : relire la base.';
  end if;
  if not exists (select 1 from pg_attribute a where a.attrelid = 'public.dossiers'::regclass and a.attname = 'premiere_annee_tenue'
                   and not a.attisdropped and a.atttypid = 'integer'::regtype) then
    raise exception 'recettes_d_avant_la_reprise : la première année tenue d''un dossier (dossiers.premiere_annee_tenue, NEUF3-Q3) manque : relire la base.';
  end if;
  if to_regprocedure('public.acces_avant_les_gardes()') is null then
    raise exception 'recettes_d_avant_la_reprise : la porte d''accès devant les gardes (acces_avant_les_gardes) manque : relire la base.';
  end if;
  -- Les fonctions qu'elle appelle, à l'empreinte de leur corps (les retours chariot écartés), relevées le 20/12/2026 en production
  -- (20261219160713) : les mêmes que celles que la préparée 31 (`deductions_du_medecin`, 300) supposait, inchangées depuis.
  for v_f in select x.f from (values
      ('admin_du_dossier(uuid)', '30e9b7246cb939741fe58f4ffc27adf4'),
      ('cle_validation(uuid)', 'bcbb03363036aa6aa037c0b829e3382f'),
      ('frontiere_validation(uuid)', '24a04846471ec5e8cdbae6f3b9f4a2e8'),
      ('retour_declencheur(text, anyelement, anyelement)', 'bc80cac6efe46d15f86d1820eb56c47e'),
      ('acces_avant_les_gardes()', 'a9296ffcbe160a66a6c377a1e97cdde8'),
      ('is_super_admin()', 'a9159138778422a43ba8d8c21240c9bb')) as x(f, empreinte)
    where (select md5(replace(p.prosrc, chr(13) || chr(10), chr(10))) from pg_proc p where p.oid = to_regprocedure('public.' || x.f))
          is distinct from x.empreinte
  loop
    raise exception 'La fonction % n''est plus celle que cette migration suppose : relire la migration contre la base avant de l''appliquer.', v_f;
  end loop;
end
$garde$;

-- ══ 1. La table ══
create table public.recettes_d_avant_la_reprise (
  id uuid primary key default gen_random_uuid(),
  dossier_id uuid not null references public.dossiers(id) on delete cascade,
  annee integer not null,
  recettes_centimes bigint not null,
  cree_par uuid default auth.uid(),
  cree_le timestamptz not null default now(),
  modifiee_le timestamptz not null default now(),
  constraint recettes_d_avant_la_reprise_une_par_annee unique (dossier_id, annee),
  -- Les deux années qui précèdent la borne de `dossiers_premiere_annee_tenue_bornee` (2000 à 2100).
  constraint recettes_d_avant_la_reprise_annee check (annee between 1998 and 2099),
  -- Le montant net des recettes (case AD), en centimes entiers, jamais négatif (la borne de `saisies_2035_centimes`).
  constraint recettes_d_avant_la_reprise_montant check (recettes_centimes between 0 and 999999999999)
);

alter table public.recettes_d_avant_la_reprise enable row level security;

comment on table public.recettes_d_avant_la_reprise is
  'SORTIE151-Q1 (A) : par dossier, les recettes nettes (case AD, ligne 4, de la 2035 déposée) des deux années qui précèdent la première année tenue, que l''application n''a pas validées — pour le seul calcul de l''exonération de l''article 151 septies (la moyenne des recettes des deux années civiles qui précèdent la sortie). Le cabinet seul ; aucune branche client. Une 2035 validée fait foi sur sa propre année.';
comment on column public.recettes_d_avant_la_reprise.recettes_centimes is
  'Le montant net des recettes de l''année (case AD, ligne 4, de la 2035 déposée pour elle), en centimes entiers.';

-- ══ 2. Sa policy : le cabinet du dossier seul ══
create policy recettes_d_avant_la_reprise_cabinet on public.recettes_d_avant_la_reprise
  for all to authenticated using (public.admin_du_dossier(dossier_id)) with check (public.admin_du_dossier(dossier_id));

-- ══ 3. Sa garde ══
create function public.garder_recettes_d_avant_la_reprise() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_frontiere date;
  v_premiere integer;
  v_restauration boolean;
begin
  if tg_op <> 'INSERT' then
    -- La suppression du dossier emporte tout (la cascade) : rien à juger.
    if not exists (select 1 from public.dossiers where id = old.dossier_id) then
      return public.retour_declencheur(tg_op, old, new);
    end if;
    perform pg_advisory_xact_lock_shared(public.cle_validation(old.dossier_id));
    v_frontiere := public.frontiere_validation(old.dossier_id);
    -- Gelée quand les deux exercices qui la lisent (l'année qui la suit et la suivante) sont validés.
    if v_frontiere is not null and old.annee + 2 <= extract(year from v_frontiere) then
      if tg_op = 'DELETE' then
        raise exception 'Les recettes de % ne se retirent plus : les exercices % et %, les seuls qui les lisent, sont validés.',
          old.annee, old.annee + 1, old.annee + 2 using errcode = '23514';
      end if;
      raise exception 'Les recettes de % ne changent plus : les exercices % et %, les seuls qui les lisent, sont validés.',
        old.annee, old.annee + 1, old.annee + 2 using errcode = '23514';
    end if;
    if tg_op = 'DELETE' then
      return old;
    end if;
    if new.dossier_id is distinct from old.dossier_id or new.annee is distinct from old.annee then
      raise exception 'Les recettes d''avant la reprise ne changent ni de dossier ni d''année : retirez-les, puis saisissez celles de l''autre année.'
        using errcode = '23514';
    end if;
  end if;
  v_restauration := tg_op = 'INSERT' and public.is_super_admin();
  perform pg_advisory_xact_lock_shared(public.cle_validation(new.dossier_id));
  v_frontiere := public.frontiere_validation(new.dossier_id);
  if v_frontiere is not null and new.annee + 2 <= extract(year from v_frontiere) then
    raise exception 'Les recettes de % ne se saisissent plus : les exercices % et %, les seuls qui les lisent, sont validés.',
      new.annee, new.annee + 1, new.annee + 2 using errcode = '23514';
  end if;
  -- La restauration redonne ses lignes telles qu'elles étaient, la première année tenue du dossier eût-elle changé depuis.
  if not v_restauration then
    select d.premiere_annee_tenue into v_premiere from public.dossiers d where d.id = new.dossier_id;
    if v_premiere is null then
      raise exception 'Les recettes d''avant la reprise ne se saisissent que dans un dossier dont la première année tenue est dite (onglet Informations).'
        using errcode = '23514';
    end if;
    if new.annee < v_premiere - 2 or new.annee > v_premiere - 1 then
      raise exception 'Seules les recettes des deux années qui précèdent la première année tenue (% et %) se saisissent ici.',
        v_premiere - 2, v_premiere - 1 using errcode = '23514';
    end if;
    if exists (select 1 from public.exercices_valides e where e.dossier_id = new.dossier_id and e.annee = new.annee) then
      raise exception 'L''exercice % est validé : ses recettes se lisent dans sa 2035 validée, elles ne se saisissent pas ici.',
        new.annee using errcode = '23514';
    end if;
  end if;
  -- L'auteur, la création et la dernière modification, tenus par la base ; une modification ne déplace ni l'auteur ni la création.
  if tg_op = 'UPDATE' then
    new.cree_par := old.cree_par;
    new.cree_le := old.cree_le;
    new.modifiee_le := now();
  elsif not v_restauration then
    new.cree_par := auth.uid();
    new.cree_le := now();
    new.modifiee_le := now();
  end if;
  return new;
end;
$$;

create trigger recettes_d_avant_la_reprise_garde before insert or update or delete on public.recettes_d_avant_la_reprise
  for each row execute function public.garder_recettes_d_avant_la_reprise();

revoke execute on function public.garder_recettes_d_avant_la_reprise() from public, anon, authenticated;

comment on function public.garder_recettes_d_avant_la_reprise() is
  'SORTIE151-Q1 (A) : une ligne ne porte que l''une des deux années qui précèdent la première année tenue, jamais celle d''un exercice validé ; elle ne se pose, ne change ni ne se retire plus quand les deux exercices qui la lisent sont validés ; ni de dossier ni d''année ; l''auteur et les dates tenus par la base, sauf à l''insertion du super-administrateur (la restauration).';

-- ══ 4. La restrictive de la double authentification, sous condition que sa fonction existe ══
do $deux_facteurs$
begin
  if to_regprocedure('public.deux_facteurs_satisfaits()') is not null then
    execute 'create policy deux_facteurs on public.recettes_d_avant_la_reprise as restrictive for all to authenticated '
      || 'using ((select public.deux_facteurs_satisfaits())) with check ((select public.deux_facteurs_satisfaits()))';
  end if;
end
$deux_facteurs$;

-- ══ 5. La porte devant les gardes, en clair ══
create trigger _acces_avant_les_gardes before insert or update on public.recettes_d_avant_la_reprise
  for each row execute function public.acces_avant_les_gardes();

-- ══ Garde de fin ══ Ce qu'elle a posé, relu.
do $fin$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.garder_recettes_d_avant_la_reprise()')) is distinct from '57e19e8b3c8b3a70a5c3491a4b3679ee' then
    raise exception 'recettes_d_avant_la_reprise : la garde posée n''est pas celle de la migration.';
  end if;
  if not exists (select 1 from pg_trigger t where t.tgrelid = 'public.recettes_d_avant_la_reprise'::regclass
                   and t.tgname = 'recettes_d_avant_la_reprise_garde' and t.tgenabled = 'O' and not t.tgisinternal)
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.recettes_d_avant_la_reprise'::regclass
                   and t.tgname = '_acces_avant_les_gardes' and t.tgenabled = 'O' and not t.tgisinternal) then
    raise exception 'recettes_d_avant_la_reprise : la garde ou la porte n''est pas posée.';
  end if;
  if not (select c.relrowsecurity from pg_class c where c.oid = 'public.recettes_d_avant_la_reprise'::regclass) then
    raise exception 'recettes_d_avant_la_reprise : la RLS n''est pas activée.';
  end if;
  if (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'recettes_d_avant_la_reprise'
        and p.permissive = 'PERMISSIVE') <> 1
     or exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = 'recettes_d_avant_la_reprise'
        and p.roles <> array['authenticated']::name[]) then
    raise exception 'recettes_d_avant_la_reprise : ses policies ne sont pas celles de la migration (une seule permissive, au rôle authenticated).';
  end if;
  if has_function_privilege('anon', 'public.garder_recettes_d_avant_la_reprise()', 'execute')
     or has_function_privilege('authenticated', 'public.garder_recettes_d_avant_la_reprise()', 'execute') then
    raise exception 'recettes_d_avant_la_reprise : un rôle de l''API peut appeler la garde.';
  end if;
end
$fin$;
