-- CATDOS-Q1 — LA CATÉGORIE D'UNE PIÈCE, D'UN MOUVEMENT OU D'UN TIERS, TENUE DANS SON DOSSIER (le contrôle de la sécurité de la
-- base à 277 migrations, 02/12/2026). PRÉPARÉE le 02/12/2026, PAS APPLIQUÉE, en attente de la décision du cabinet (CATDOS-Q1).
-- Le récit : HISTORIQUE.md, « 02/12/2026 — LE CONTRÔLE DE LA SÉCURITÉ DE LA BASE À 277 » ; l'essai :
-- supabase/essais/categorieDansSonDossier.sql (EN ATTENTE sans elle) ; le retour :
-- supabase/preparees/retour/20261202120100_retour_categorie_dans_son_dossier.sql.
--
-- SOURCES. La règle des dossiers de l'application (CLAUDE.md, « RLS multi-cabinets » : toute ligne d'un dossier se juge par son
-- dossier ; « `dossier_id` NULLABLE sur `categories` » : une catégorie à dossier nul est commune à tous les cabinets) ; la
-- même règle déjà tenue par les policies de `ventilations_bancaires` et de `regles_affectation_bancaire` (une catégorie
-- commune, ou du dossier de la ligne) ; DOCF-Q1-B (`sous_dossier_dans_son_dossier`, en production depuis le 27/11/2026) et
-- A8Q5-Q4 : la même forme. PostgreSQL 17 : CREATE TRIGGER (des déclencheurs BEFORE d'un même évènement tirent dans l'ordre
-- de leur nom ; la clause WHEN) ; « Triggers on Data Changes » (un déclencheur BEFORE tire avant le WITH CHECK de la policy,
-- d'où la porte d'accès) ; « Transaction Isolation », Read Committed.
--
-- LE CAS, PROUVÉ SUR UNE COPIE DE LA RÉPLIQUE À 277 PAR IMPERSONATION. `pieces.categorie_id`, `lignes_bancaires.categorie_id`
-- et `tiers_categories.categorie_id` ne sont liées que par une clé étrangère simple vers `categories(id)` : la base vérifie que
-- la catégorie existe, pas qu'elle est commune ou du dossier de la ligne. Le membre d'équipe d'essai, affecté à `test` seul, a
-- posé sur une pièce et sur un mouvement de `test`, et dans une règle de tiers de `test`, la catégorie propre d'un AUTRE dossier
-- du cabinet, qu'il ne lit pas (les trois écritures acceptées, une ligne chacune), quand les policies de `ventilations_bancaires`
-- et de `regles_affectation_bancaire` refusent la même catégorie (42501). Ce qui s'ensuit : la 2035 et les écritures de `test`
-- prennent le compte et le poste d'une catégorie d'ailleurs — que le membre lit « sans catégorie » (la RLS de `categories` la
-- lui cache) et que le chef, qui lit les deux dossiers, compte sous son poste : deux chiffres pour un même dossier ; et le
-- dossier propriétaire ne supprime plus sa catégorie (la clé étrangère, NO ACTION, la retient). Il y faut l'identifiant d'une
-- catégorie d'ailleurs, que la RLS ne donne pas : un écran resté sur la liste d'un autre dossier (la famille des « courses »)
-- suffit, d'où la règle en base pour tout auteur.
--
-- CE QU'ELLE POSE, rien d'autre :
--   1. `garder_categorie_dans_son_dossier`, une garde `security definer` (son chemin fixé, exécutable par aucun rôle de
--      session), sur `pieces`, `lignes_bancaires` et `tiers_categories` (l'insertion, ou la mise à jour de la catégorie ou du
--      dossier, d'une ligne qui a une catégorie) : la catégorie est commune (dossier nul) ou du dossier de la ligne. Un refus ne
--      dit rien de la catégorie et ne distingue pas celle d'un autre dossier d'un identifiant inconnu : la garde tire avant la
--      clé étrangère. Le côté catégorie est déjà tenu : `garder_categorie_du_dossier` (PC7, `categories_du_dossier`) refuse
--      qu'une catégorie change de dossier, ou devienne commune ou propre (23514) — une catégorie jugée juste le reste, sans
--      verrou à poser.
--   2. La porte d'accès sur `tiers_categories`, EN CLAIR (la règle de `porteDevantLesGardes.test.ts`) : la garde neuve y est la
--      première garde `security definer` ; `pieces` et `lignes_bancaires` portent déjà la porte (GARDES-Q1).
--   3. Trois déclencheurs BEFORE : `pieces_a_categorie_de_leur_dossier`, `lignes_bancaires_a_categorie_de_leur_dossier`,
--      `tiers_categories_a_categorie_de_leur_dossier`.
--
-- LE RELEVÉ. La garde de tête refuse de s'appliquer tant qu'une ligne des trois tables cite la catégorie d'un autre dossier :
-- un tel état se relève et se corrige d'abord (relevé de zéro ligne fautive, comme CFCS-Q1 et DOCF-Q1-B). Le refus dit les
-- trois comptes, jamais une ligne.
--
-- CE QU'ELLE NE CHANGE PAS : aucune table, colonne, contrainte, policy ni donnée ; aucune fonction d'hier ; le socle. Les clés
-- étrangères simples restent (NO ACTION). Une ligne sans catégorie, une mise à jour qui ne change ni la catégorie ni le
-- dossier, passent sans lecture. Les fonctions `security definer` qui posent une catégorie (le relevé, la caisse) passent la
-- garde comme tout auteur : `objetsDAilleurs.sql` les prouve déjà refuser une catégorie d'ailleurs. La restauration réinsère
-- les catégories du dossier avant ses pièces, ses mouvements et ses règles (la clé étrangère l'impose déjà), sous l'identifiant
-- d'origine du dossier : elle passe la garde. `ventilations_bancaires`, `regles_affectation_bancaire` et `operations_caisse`
-- gardent leur règle d'hier.
--
-- COMMENT ELLE S'APPLIQUE : aucune instruction de retrait ni de vidage, aucune barre oblique inverse, aucune fonction
-- remplacée — PAR L'OUTIL. Indépendante des autres migrations préparées : aucune ne pose ces fonctions ni ces déclencheurs.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_pieces bigint;
  v_mouvements bigint;
  v_tiers bigint;
begin
  if to_regprocedure('public.garder_categorie_dans_son_dossier()') is not null
     or exists (select 1 from pg_catalog.pg_trigger t
                 where t.tgname in ('pieces_a_categorie_de_leur_dossier', 'lignes_bancaires_a_categorie_de_leur_dossier',
                                    'tiers_categories_a_categorie_de_leur_dossier')
                   and not t.tgisinternal) then
    raise exception 'CATDOS-Q1 : la garde de la catégorie est déjà en base : cette migration ne se rejoue pas.';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'public'
         and (table_name, column_name) in (('pieces', 'categorie_id'), ('pieces', 'dossier_id'),
                                           ('lignes_bancaires', 'categorie_id'), ('lignes_bancaires', 'dossier_id'),
                                           ('tiers_categories', 'categorie_id'), ('tiers_categories', 'dossier_id'),
                                           ('categories', 'id'), ('categories', 'dossier_id'))) <> 8 then
    raise exception 'CATDOS-Q1 : une colonne que la garde lit manque (pieces, lignes_bancaires, tiers_categories, categories).';
  end if;
  -- La porte d'accès (GARDES-Q1, en production depuis le 15/11/2026) : sa fonction, et ses déclencheurs sur `pieces` et
  -- `lignes_bancaires` ; `tiers_categories` la reçoit ici, et ne la porte pas encore.
  if to_regprocedure('public.acces_avant_les_gardes()') is null
     or (select count(*) from pg_catalog.pg_trigger t
          where t.tgname = '_acces_avant_les_gardes' and not t.tgisinternal
            and t.tgrelid in ('public.pieces'::regclass, 'public.lignes_bancaires'::regclass)) <> 2
     or exists (select 1 from pg_catalog.pg_trigger t
                 where t.tgname = '_acces_avant_les_gardes' and not t.tgisinternal
                   and t.tgrelid = 'public.tiers_categories'::regclass) then
    raise exception 'CATDOS-Q1 : la porte d''accès n''est pas dans l''état attendu (sur pieces et lignes_bancaires, pas encore sur tiers_categories).';
  end if;
  -- Aucune ligne ne cite la catégorie propre d'un autre dossier (le relevé de zéro ligne fautive).
  select count(*) into v_pieces from public.pieces p join public.categories c on c.id = p.categorie_id
   where c.dossier_id is not null and c.dossier_id is distinct from p.dossier_id;
  select count(*) into v_mouvements from public.lignes_bancaires l join public.categories c on c.id = l.categorie_id
   where c.dossier_id is not null and c.dossier_id is distinct from l.dossier_id;
  select count(*) into v_tiers from public.tiers_categories t join public.categories c on c.id = t.categorie_id
   where c.dossier_id is not null and c.dossier_id is distinct from t.dossier_id;
  if v_pieces > 0 or v_mouvements > 0 or v_tiers > 0 then
    raise exception 'CATDOS-Q1 : % pièce(s), % mouvement(s) et % règle(s) de tiers citent la catégorie d''un autre dossier : les relever et les corriger avant d''appliquer cette migration.',
      v_pieces, v_mouvements, v_tiers using errcode = '23514';
  end if;
end
$garde$;

-- ══ 1. La garde de la ligne : sa catégorie est commune, ou de son dossier ══════════
create function public.garder_categorie_dans_son_dossier() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Une mise à jour qui ne change ni la catégorie ni le dossier ne se rejuge pas (la clause WHEN écarte déjà une ligne sans
  -- catégorie).
  if tg_op = 'UPDATE' and new.categorie_id is not distinct from old.categorie_id
     and new.dossier_id is not distinct from old.dossier_id then
    return new;
  end if;
  -- La catégorie, commune ou du dossier de la ligne ; elle ne change jamais de dossier (PC7). Un identifiant inconnu se refuse
  -- sous les mêmes mots : la garde tire avant la clé étrangère, et ne dit rien de ce qui n'est pas au dossier.
  perform 1 from public.categories c
   where c.id = new.categorie_id and (c.dossier_id is null or c.dossier_id = new.dossier_id);
  if not found then
    if tg_table_name = 'pieces' then
      raise exception 'La catégorie d''une pièce est une catégorie commune ou une catégorie de son dossier.' using errcode = '23514';
    elsif tg_table_name = 'lignes_bancaires' then
      raise exception 'La catégorie d''un mouvement est une catégorie commune ou une catégorie de son dossier.' using errcode = '23514';
    end if;
    raise exception 'La catégorie d''un tiers est une catégorie commune ou une catégorie de son dossier.' using errcode = '23514';
  end if;
  return new;
end
$$;

comment on function public.garder_categorie_dans_son_dossier() is
  'CATDOS-Q1 : la catégorie d''une pièce (pieces), d''un mouvement (lignes_bancaires) ou d''une règle de tiers (tiers_categories) est commune ou de son dossier (23514) ; un identifiant inconnu se refuse sous les mêmes mots.';

revoke all on function public.garder_categorie_dans_son_dossier() from public, anon, authenticated, service_role;

-- ══ 2. La porte d'accès sur `tiers_categories`, en clair ══════════
create trigger _acces_avant_les_gardes before insert or update on public.tiers_categories for each row execute function public.acces_avant_les_gardes();

-- ══ 3. Les trois déclencheurs ══════════
create trigger pieces_a_categorie_de_leur_dossier
  before insert or update of categorie_id, dossier_id on public.pieces
  for each row when (new.categorie_id is not null)
  execute function public.garder_categorie_dans_son_dossier();
create trigger lignes_bancaires_a_categorie_de_leur_dossier
  before insert or update of categorie_id, dossier_id on public.lignes_bancaires
  for each row when (new.categorie_id is not null)
  execute function public.garder_categorie_dans_son_dossier();
create trigger tiers_categories_a_categorie_de_leur_dossier
  before insert or update of categorie_id, dossier_id on public.tiers_categories
  for each row when (new.categorie_id is not null)
  execute function public.garder_categorie_dans_son_dossier();

-- ══ 4. La garde de fin : le corps posé, ses droits, les déclencheurs ══════════
do $fin$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_catalog.pg_proc p
       where p.oid = to_regprocedure('public.garder_categorie_dans_son_dossier()')) is distinct from '09b6070a58a9c2a11b9466b80bf47e4d'
     or (select not p.prosecdef or p.proconfig is distinct from array['search_path=public'] from pg_catalog.pg_proc p
          where p.oid = to_regprocedure('public.garder_categorie_dans_son_dossier()'))
     or has_function_privilege('anon', 'public.garder_categorie_dans_son_dossier()', 'execute')
     or has_function_privilege('authenticated', 'public.garder_categorie_dans_son_dossier()', 'execute')
     or has_function_privilege('service_role', 'public.garder_categorie_dans_son_dossier()', 'execute') then
    raise exception 'CATDOS-Q1 : la garde n''a pas le corps ou les droits de cette migration : rien n''est appliqué.';
  end if;
  if (select count(*) from pg_catalog.pg_trigger t
       where not t.tgisinternal and t.tgenabled = 'O'
         and ((t.tgfoid = to_regprocedure('public.garder_categorie_dans_son_dossier()')
               and t.tgrelid in ('public.pieces'::regclass, 'public.lignes_bancaires'::regclass, 'public.tiers_categories'::regclass))
              or (t.tgname = '_acces_avant_les_gardes' and t.tgrelid = 'public.tiers_categories'::regclass))) <> 4 then
    raise exception 'CATDOS-Q1 : les quatre déclencheurs ne sont pas ceux de cette migration : rien n''est appliqué.';
  end if;
end
$fin$;
