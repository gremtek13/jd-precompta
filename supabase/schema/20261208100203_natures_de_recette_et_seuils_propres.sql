-- LA FRANCHISE EN BASE PAR NATURE DE RECETTE, ET LES SEUILS PROPRES DES AVOCATS, AUTEURS ET ARTISTES-INTERPRÈTES, EN BASE
-- (référentiel, TVA-184 et TVA-186 ; TVA4-Q1 (A), tranchée le 07/12/2026 : « une case "profession à seuils propres" sur le dossier
-- et une nature de recette, avec TVA3-Q1 » ; TVA3-Q1 (A), tranchée le même jour : « une marque "exonérée" sur la catégorie de
-- recette, lue par la franchise seule ») — PRÉPARÉE le 08/12/2026, PAS APPLIQUÉE (la préparée 39). Par l'outil : elle ne contient
-- aucune suppression. Rien de ce qui existe ne change : deux tables, leurs policies, quatre déclencheurs (deux gardes, deux portes),
-- deux fonctions, et, sous condition, deux restrictives `deux_facteurs` s'ajoutent ; aucune ligne, aucune colonne ni aucun objet
-- existant ne se retire ni ne change. Son retour : supabase/preparees/retour/20261208090100_retour_natures_de_recette_et_seuils_propres.sql.
-- Son essai : supabase/essais/naturesDeRecetteEtSeuilsPropres.sql (une réplique, une transaction) ; puis accesAvantLesGardes.sql et
-- rls.sql. Le drapeau : `NATURES_ET_SEUILS_PROPRES_PREVUS` (src/lib/franchiseParNature.ts), baissé.
--
-- LA RÈGLE (CGI, art. 293 B, I bis et II, version en vigueur depuis le 01/03/2025 ; BOI-TVA-DECLA-40-20-20260701, § 10, § 20, § 40
-- et § 60 ; BOI-TVA-DECLA-40-10-10-20260701, § 5, § 140 et § 285, lus sur le BOFiP le 08/12/2026) : les avocats, les avocats au
-- Conseil d'État et à la Cour de cassation, les auteurs d'œuvres de l'esprit et les artistes-interprètes ne relèvent pas des seuils
-- généraux du I (§ 140 : ils « ne leur sont donc pas applicables ») mais du tableau du A du I bis : le chiffre d'affaires des
-- opérations du B (l'activité réglementée de l'avocat ; la livraison de ses œuvres et la cession de ses droits par l'auteur ;
-- l'exploitation de ses droits par l'artiste-interprète) ne doit pas excéder 50 000 € l'année précédente ni 55 000 € l'année en
-- cours, celui des autres opérations 35 000 € et 38 500 € ; « lorsque l'un des plafonds » de l'année en cours est dépassé, la
-- franchise cesse pour les opérations à compter de la date du dépassement (II). Le chiffre d'affaires s'évalue « dans les conditions
-- prévues à l'article 293 D » : il exclut les opérations exonérées (art. 293 D, I ; BOI-TVA-DECLA-40-10-10-20260701, § 230), ce que
-- la marque « exonérée » de TVA3-Q1 dit, pour tout dossier en franchise.
--
-- LE DESSIN RETENU, LE PLUS PETIT QUI TIENNE :
--   1. `professions_a_seuils_propres` : une ligne par dossier dont la profession relève du I bis (sa présence EST la case ; la
--      retirer, c'est décocher), l'auteur et la date de la pose. Le code NAF ne suffit pas (69.10Z couvre aussi les notaires et les
--      commissaires de justice), et les trois professions ont les mêmes seuils : la case ne dit pas laquelle.
--   2. `natures_de_recette_pour_la_franchise` : une ligne par catégorie de recette dont le cabinet dit la nature POUR CE DOSSIER —
--      `exoneree` (TVA3-Q1 : hors du cumul, pour tout dossier) ou `activite_propre` (TVA4-Q1 : une opération du B du I bis, jugée
--      aux seuils de 50 000 € et 55 000 €, pour un dossier qui porte la case ; sans elle, la marque ne change rien). Une catégorie
--      sans nature compte comme aujourd'hui, et, dans un dossier aux seuils propres, parmi les autres opérations. Une catégorie
--      COMMUNE se marque, pour ce dossier seulement : la production n'a que les dix communes (aucune catégorie de dossier au
--      08/12/2026) et « Ventes / prestations » range les recettes de tous ; une marque sur elle ne vaut que pour le dossier de la
--      ligne. Une seule nature par catégorie et par dossier.
--   3. Deux tables à part plutôt qu'une colonne de `dossiers` et une de `categories` : le client lit ses dossiers et, sous la case
--      « Dossier », les catégories (`categories_select`, B6c) ; la case et la nature sont un classement fiscal du cabinet, que seul
--      le point de franchise de la Vue d'ensemble lit — la règle de la préparée 36 (`categories_couvertes_par_les_2_pourcent`).
--      AUCUNE BRANCHE CLIENT : une policy `for all to authenticated` sur `admin_du_dossier` chacune.
--   4. Deux gardes (security definer : celle des natures lit la catégorie au-delà de la RLS de l'appelant ; aucun rôle de session ne
--      les exécute) : la catégorie marquée est commune ou du dossier de la ligne, jamais celle d'un autre dossier (CATDOS-Q1), une
--      catégorie inconnue se refuse sous les mêmes mots ; une ligne ne passe ni à un autre dossier ni à une autre catégorie ;
--      l'auteur et la date de la pose tenus par la base, sauf à l'insertion du super-administrateur (la restauration, qui les
--      redonne ; la règle de MEDS2-Q4 (B)) ; une nature changée est une pose nouvelle (son auteur et sa date, jamais ceux qu'on
--      dit) ; la case, elle, n'a rien à changer : une modification ne déplace pas sa pose. L'autre côté de la relation est déjà
--      tenu : une catégorie ne change jamais de dossier (`garder_categorie_du_dossier`, PC7, refus (a)), et sa suppression emporte
--      ses natures (la clé `on delete cascade`, que la suppression du dossier emporte aussi).
--   5. La porte d'accès devant chaque garde, EN CLAIR (GARDES-Q1, en production depuis le 15/11/2026), et la restrictive
--      `deux_facteurs` sur chaque table si `deux_facteurs_satisfaits()` est déjà en base.
--
-- CE QU'ELLE NE FIGE PAS : ni la case ni la nature n'appartiennent à un exercice. Le point de franchise ne juge jamais une année
-- validée (lib/seuilsDeLaFranchise.ts), et rien de ce qu'une validation fige ne les lit ; poser, changer ou retirer une nature ne
-- change que le jugement des années ouvertes, comme le poste ou le compte d'une catégorie.
-- CE QU'ELLE NE JUGE PAS : que la catégorie soit une recette (son compte peut changer après la pose ; un contrôle qui part d'un côté
-- d'une relation ne voit pas l'autre) — le calcul ne retire ou ne range que des recettes, l'écran n'offrira la nature que sur une
-- catégorie de recette ; qu'une nature `activite_propre` suppose la case — sans elle, le calcul l'ignore, et l'écran ne l'offrira
-- qu'avec elle.
-- CE QU'ELLE NE FAIT PAS : le plan de sauvegarde (derrière le même drapeau, avec son bloc dans supabase/essais/restauration.sql),
-- la lecture, l'écran (la case dans l'onglet TVA, la nature dans la carte des catégories), le branchement du jugement dans la Vue
-- d'ensemble — le calcul et le jugement sont écrits derrière le drapeau, dans src/lib/franchiseParNature.ts.

do $garde$
declare
  v_f text;
begin
  if to_regclass('public.professions_a_seuils_propres') is not null
     or to_regclass('public.natures_de_recette_pour_la_franchise') is not null then
    raise exception 'La migration natures_de_recette_et_seuils_propres est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if to_regclass('public.dossiers') is null or to_regclass('public.categories') is null then
    raise exception 'natures_de_recette_et_seuils_propres : une table dont elle dépend manque (les dossiers, les catégories) : relire la base.';
  end if;
  -- La garde des natures suppose qu'une catégorie ne change jamais de dossier : celle de PC7 le tient, sur `categories`, pour toute
  -- catégorie, commune comprise.
  if not exists (select 1 from pg_trigger t where t.tgrelid = to_regclass('public.categories') and t.tgname = 'categories_du_dossier'
                   and t.tgfoid = to_regprocedure('public.garder_categorie_du_dossier()') and not t.tgisinternal) then
    raise exception 'natures_de_recette_et_seuils_propres : la garde des catégories du dossier (categories_du_dossier) manque : relire la base.';
  end if;
  -- Les fonctions qu'elle appelle ou suppose, à l'empreinte de leur corps (les retours chariot écartés), relevées le 08/12/2026 en
  -- production (301) et sur une copie de réplique portée à 300 (la 301 ne touche aucune d'elles).
  for v_f in select x.f from (values
      ('admin_du_dossier(uuid)', '30e9b7246cb939741fe58f4ffc27adf4'),
      ('is_super_admin()', 'a9159138778422a43ba8d8c21240c9bb'),
      ('acces_avant_les_gardes()', 'a9296ffcbe160a66a6c377a1e97cdde8'),
      ('garder_categorie_du_dossier()', 'b19a83ecfc17c0f186a80e4a84ac71ff')) as x(f, empreinte)
    where (select md5(replace(p.prosrc, chr(13) || chr(10), chr(10))) from pg_proc p where p.oid = to_regprocedure('public.' || x.f))
          is distinct from x.empreinte
  loop
    raise exception 'La fonction % n''est plus celle que cette migration suppose : relire la migration contre la base avant de l''appliquer.', v_f;
  end loop;
end
$garde$;

-- ══ 1. La case « profession à seuils propres » ══
create table public.professions_a_seuils_propres (
  dossier_id uuid primary key references public.dossiers(id) on delete cascade,
  pose_par uuid default auth.uid(),
  pose_le timestamptz not null default now()
);
alter table public.professions_a_seuils_propres enable row level security;
comment on table public.professions_a_seuils_propres is
  'TVA4-Q1 (A) : les dossiers dont la profession relève des seuils propres de la franchise en base (CGI, art. 293 B, I bis : avocats, avocats au Conseil d''État et à la Cour de cassation, auteurs d''œuvres de l''esprit, artistes-interprètes), que les seuils généraux du I ne visent pas (BOI-TVA-DECLA-40-10-10, § 140). La présence de la ligne est la case. Aucune branche client. N''appartient à aucun exercice.';

create policy professions_a_seuils_propres_cabinet on public.professions_a_seuils_propres
  for all to authenticated using (public.admin_du_dossier(dossier_id)) with check (public.admin_du_dossier(dossier_id));

-- ══ 2. Les natures de recette, pour la franchise ══
create table public.natures_de_recette_pour_la_franchise (
  id uuid primary key default gen_random_uuid(),
  dossier_id uuid not null references public.dossiers(id) on delete cascade,
  categorie_id uuid not null references public.categories(id) on delete cascade,
  nature text not null,
  pose_par uuid default auth.uid(),
  pose_le timestamptz not null default now(),
  -- `exoneree` : hors du cumul (art. 293 D, I ; TVA3-Q1) ; `activite_propre` : une opération du B du I bis (TVA4-Q1).
  constraint natures_de_recette_pour_la_franchise_nature check (nature in ('exoneree', 'activite_propre')),
  -- Une nature par catégorie et par dossier ; une catégorie commune se marque dans chaque dossier, à part.
  constraint natures_de_recette_pour_la_franchise_une_par_categorie unique (dossier_id, categorie_id)
);
alter table public.natures_de_recette_pour_la_franchise enable row level security;
-- La clé de la catégorie : sa suppression emporte ses natures, de tous les dossiers pour une commune.
create index natures_de_recette_pour_la_franchise_categorie on public.natures_de_recette_pour_la_franchise (categorie_id);
comment on table public.natures_de_recette_pour_la_franchise is
  'TVA3-Q1 (A) et TVA4-Q1 (A) : la nature d''une catégorie de recette pour la franchise en base, dite par le cabinet pour un dossier — exoneree (hors du chiffre d''affaires de l''art. 293 D, I du CGI) ou activite_propre (une opération du B de l''art. 293 B, I bis, jugée aux seuils propres quand le dossier porte la case de professions_a_seuils_propres). Une catégorie du dossier ou commune, jamais celle d''un autre dossier. Aucune branche client. N''appartient à aucun exercice.';

create policy natures_de_recette_pour_la_franchise_cabinet on public.natures_de_recette_pour_la_franchise
  for all to authenticated using (public.admin_du_dossier(dossier_id)) with check (public.admin_du_dossier(dossier_id));

-- ══ 3. Les gardes ══
create function public.garder_professions_a_seuils_propres() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if new.dossier_id is distinct from old.dossier_id then
      raise exception 'La case « profession à seuils propres » ne passe pas à un autre dossier : décochez-la, puis cochez celle de l''autre dossier.' using errcode = '23514';
    end if;
    new.pose_par := old.pose_par;
    new.pose_le := old.pose_le;
    return new;
  end if;
  -- L'auteur et la date de la pose sont tenus par la base ; seule l'insertion du super-administrateur (la restauration) redonne
  -- ceux qu'elle a lus (la règle de MEDS2-Q4 (B)).
  if not public.is_super_admin() then
    new.pose_par := auth.uid();
    new.pose_le := now();
  end if;
  return new;
end;
$$;
create trigger professions_a_seuils_propres_garde before insert or update on public.professions_a_seuils_propres
  for each row execute function public.garder_professions_a_seuils_propres();
revoke execute on function public.garder_professions_a_seuils_propres() from public, anon, authenticated;
comment on function public.garder_professions_a_seuils_propres() is
  'TVA4-Q1 (A) : la case « profession à seuils propres » ne passe pas à un autre dossier ; l''auteur et la date de la pose tenus par la base, sauf à l''insertion du super-administrateur (la restauration) ; une modification ne les déplace pas.';

create function public.garder_natures_de_recette_pour_la_franchise() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_trouvee boolean;
  v_dossier_de_la_categorie uuid;
begin
  if tg_op = 'UPDATE' then
    if new.dossier_id is distinct from old.dossier_id or new.categorie_id is distinct from old.categorie_id then
      raise exception 'La nature d''une recette ne passe ni à un autre dossier ni à une autre catégorie : retirez-la, puis posez celle de l''autre catégorie.' using errcode = '23514';
    end if;
    -- Une nature changée est une pose nouvelle : son auteur et sa date, jamais ceux qu'on dit, pas même au super-administrateur.
    new.pose_par := auth.uid();
    new.pose_le := now();
    return new;
  end if;
  -- La catégorie marquée est commune ou du dossier de la ligne : celle d'un autre dossier se refuse, une catégorie inconnue aussi
  -- (avant la clé étrangère, sous les mêmes mots).
  select true, c.dossier_id into v_trouvee, v_dossier_de_la_categorie from public.categories c where c.id = new.categorie_id;
  if v_trouvee is null or (v_dossier_de_la_categorie is not null and v_dossier_de_la_categorie is distinct from new.dossier_id) then
    raise exception 'La nature d''une recette ne se pose que sur une catégorie du dossier ou une catégorie commune, jamais sur celle d''un autre dossier.' using errcode = '23514';
  end if;
  if not public.is_super_admin() then
    new.pose_par := auth.uid();
    new.pose_le := now();
  end if;
  return new;
end;
$$;
create trigger natures_de_recette_pour_la_franchise_garde before insert or update on public.natures_de_recette_pour_la_franchise
  for each row execute function public.garder_natures_de_recette_pour_la_franchise();
revoke execute on function public.garder_natures_de_recette_pour_la_franchise() from public, anon, authenticated;
comment on function public.garder_natures_de_recette_pour_la_franchise() is
  'TVA3-Q1 (A) et TVA4-Q1 (A) : la nature d''une recette ne se pose que sur une catégorie du dossier de la ligne ou une catégorie commune, et ne passe ni à un autre dossier ni à une autre catégorie ; l''auteur et la date de la pose tenus par la base, sauf à l''insertion du super-administrateur (la restauration) ; une nature changée est une pose nouvelle.';

-- ══ 4. La double authentification exigée, si elle est déjà en base ══
do $deux_facteurs$
begin
  if to_regprocedure('public.deux_facteurs_satisfaits()') is not null then
    execute 'create policy deux_facteurs on public.professions_a_seuils_propres as restrictive for all to authenticated '
      || 'using ((select public.deux_facteurs_satisfaits())) with check ((select public.deux_facteurs_satisfaits()))';
    execute 'create policy deux_facteurs on public.natures_de_recette_pour_la_franchise as restrictive for all to authenticated '
      || 'using ((select public.deux_facteurs_satisfaits())) with check ((select public.deux_facteurs_satisfaits()))';
  end if;
end
$deux_facteurs$;

-- ══ 5. La porte d'accès devant les gardes (acces_avant_les_gardes, en production depuis le 15/11/2026), EN CLAIR ══
-- Les gardes sont `security definer` et tirent avant l'expression WITH CHECK de la policy : sans la porte, celle des natures
-- répondrait (un refus qui dit le dossier d'une catégorie) à un appelant que la policy refuse. La première des déclencheurs
-- BEFORE : ils tirent dans l'ordre de leurs noms, et `_acces_avant_les_gardes` précède les deux gardes. L'essai :
-- accesAvantLesGardes.sql.
create trigger _acces_avant_les_gardes before insert or update on public.professions_a_seuils_propres
  for each row execute function public.acces_avant_les_gardes();
create trigger _acces_avant_les_gardes before insert or update on public.natures_de_recette_pour_la_franchise
  for each row execute function public.acces_avant_les_gardes();
