-- LES CATÉGORIES DU DOSSIER QUE COUVRENT LES 2 % DU MÉDECIN CONVENTIONNÉ DE SECTEUR I, EN BASE (conception 67, § 6, point 2 :
-- l'étape MEDS3, « les frais couverts » ; MEDS1-Q9 (A), tranchée le 07/12/2026 : « Une marque « couvert par les 2 % » par
-- catégorie du dossier ») — PRÉPARÉE le 07/12/2026, PAS APPLIQUÉE (la préparée 36). Par l'outil : elle ne contient aucune
-- suppression. Rien de ce qui existe ne change : une table, sa policy, deux déclencheurs (sa garde et la porte d'accès), une
-- fonction, et, sous condition, la restrictive `deux_facteurs` s'ajoutent ; aucune ligne, aucune colonne ni aucun objet existant
-- ne se retire ni ne change. Son retour : supabase/preparees/retour/20261207200100_retour_categories_couvertes_par_les_2_pourcent.sql.
-- Son essai : supabase/essais/categoriesCouvertesParLes2Pourcent.sql (une réplique, une transaction) ; puis accesAvantLesGardes.sql
-- et rls.sql. Le drapeau : `CATEGORIES_COUVERTES_PREVUES` (src/lib/categoriesCouvertesEnBase.ts), baissé.
--
-- LA RÈGLE (BOI-BNC-SECT-40, version du 28/08/2024, § 120 et § 130) : la déduction forfaitaire de 2 % (la case DF de la 2035-B)
-- couvre sept frais — de représentation, de réception, de prospection, de cadeaux professionnels, de travaux de recherche, de
-- blanchissage, et les petits déplacements dans l'agglomération hors du véhicule professionnel, stationnement compris ; elle et
-- la déduction de ces frais pour leur montant réel sont « exclusifs l'un de l'autre », et « l'inscription des frais
-- correspondants à un poste de charges vaut renoncement à l'option ». Le module de calcul reçoit déjà ce montant
-- (`fraisCouvertsEnChargesCentimes`, src/lib/deductionsDuMedecinConventionne.ts) et refuse DF dès son premier centime ; rien ne
-- dit encore quelles charges du dossier en sont. Le cabinet marque les catégories du DOSSIER qui rangent ces frais : « le
-- renoncement se lit alors dans les écritures elles-mêmes » (MEDS1-Q9 (A)), sans montant déclaré chaque année (MEDS1-Q9 (B)).
--
-- CE QU'ELLE POSE :
--   1. `categories_couvertes_par_les_2_pourcent` : une ligne par catégorie marquée (sa présence EST la marque ; la retirer, c'est
--      retirer la marque), le dossier, la catégorie, l'auteur et la date de la pose. Rien d'autre : ni lequel des sept frais (le
--      texte ne distingue pas leur sort), ni l'année — la marque dit ce que la catégorie range, pas une année (COUV-Q1).
--   2. Une policy `for all to authenticated` sur `admin_du_dossier` : le cabinet du dossier, AUCUNE BRANCHE CLIENT. Une colonne
--      de `categories` aurait été lue par le client qui porte la case « Dossier » (`categories_select`, B6c) : la marque est un
--      classement fiscal du cabinet, comme les données des déductions (`deductions_du_medecin`), dans une table à lui.
--   3. La garde `garder_categories_couvertes_par_les_2_pourcent` (security definer : elle lit la catégorie au-delà de la RLS de
--      l'appelant ; aucun rôle de session ne l'exécute) : la catégorie marquée est une catégorie DU dossier de la ligne — ni une
--      catégorie commune à tous les cabinets (`categories.dossier_id` nul, que le super-administrateur seul écrit et que le
--      cabinet d'un dossier ne marque pas pour tous), ni celle d'un autre dossier (CATDOS-Q1) ; une ligne ne passe ni à un autre
--      dossier ni à une autre catégorie ; l'auteur et la date de la pose tenus par la base, sauf à l'insertion du
--      super-administrateur (la restauration, qui les redonne ; la règle de MEDS2-Q4 (B)) ; une modification ne les déplace pas.
--      Le contrôle part de la ligne marquée ; l'autre côté de la relation est déjà tenu : une catégorie ne change jamais de
--      dossier (`garder_categorie_du_dossier`, PC7, refus (a), pour toute catégorie), et sa suppression emporte sa marque (la
--      clé `on delete cascade`, que la suppression du dossier emporte aussi).
--   4. La porte d'accès devant les gardes, EN CLAIR (GARDES-Q1, en production depuis le 15/11/2026), et la restrictive
--      `deux_facteurs` si `deux_facteurs_satisfaits()` est déjà en base.
--
-- CE QU'ELLE NE FIGE PAS (COUV-Q1 (A), au cabinet) : la marque n'appartient à aucun exercice. Ce qu'une année validée a jugé
-- reste dans ce que la validation fige — l'option dite (`deductions_du_medecin`, figée avec son exercice) et DF dans les saisies
-- de la 2035 (`saisies_2035`, figées) — et les écritures d'une année validée ne changent plus ; poser ou retirer une marque ne
-- change que le jugement des années ouvertes, comme le poste ou le compte d'une catégorie, qu'aucune validation ne fige non plus.
-- CE QU'ELLE NE JUGE PAS : la nature de la catégorie (une charge de la classe 6) — son compte peut changer après la pose, et un
-- contrôle qui part d'un côté d'une relation ne voit pas l'autre : l'écran n'offrira la marque que sur une catégorie de dépense,
-- et le calcul (MEDS4) ne comptera que des dépenses.
-- CE QU'ELLE NE FAIT PAS (conception 67, § 6) : le plan de sauvegarde (derrière le même drapeau, avec son bloc dans
-- supabase/essais/restauration.sql), la lecture, l'écran qui pose la marque, la somme des frais couverts inscrits en charges et
-- l'attention de la Vue d'ensemble et des préalables (§ 130), le compte de l'exploitant de l'adhérent (§ 140), DF dans la 2035
-- (MEDS4, qui attend la loi de finances pour 2026 promulguée, MEDS1-Q1 (A)). MEDS2-Q1 (A), tranchée le même jour, ne demande rien
-- ici : les deux colonnes qu'elle garde (le secteur, les honoraires conventionnels) sont en base depuis la 300, figées avec leur
-- exercice ; leur proposition depuis le volet social (`volet_social_pamc`) et l'attention d'un écart sont de l'écran.

do $garde$
declare
  v_f text;
begin
  if to_regclass('public.categories_couvertes_par_les_2_pourcent') is not null then
    raise exception 'La migration categories_couvertes_par_les_2_pourcent est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if to_regclass('public.dossiers') is null or to_regclass('public.categories') is null then
    raise exception 'categories_couvertes_par_les_2_pourcent : une table dont elle dépend manque (les dossiers, les catégories) : relire la base.';
  end if;
  -- La garde suppose qu'une catégorie ne change jamais de dossier : celle de PC7 le tient, sur `categories`, pour toute catégorie.
  if not exists (select 1 from pg_trigger t where t.tgrelid = to_regclass('public.categories') and t.tgname = 'categories_du_dossier'
                   and t.tgfoid = to_regprocedure('public.garder_categorie_du_dossier()') and not t.tgisinternal) then
    raise exception 'categories_couvertes_par_les_2_pourcent : la garde des catégories du dossier (categories_du_dossier) manque : relire la base.';
  end if;
  -- Les fonctions qu'elle appelle ou suppose, à l'empreinte de leur corps (les retours chariot écartés), relevées le 07/12/2026 en
  -- production (301) et sur une copie de réplique égale.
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

-- ══ 1. Les catégories marquées « couvert par les 2 % » ══
create table public.categories_couvertes_par_les_2_pourcent (
  id uuid primary key default gen_random_uuid(),
  dossier_id uuid not null references public.dossiers(id) on delete cascade,
  categorie_id uuid not null references public.categories(id) on delete cascade,
  cree_par uuid default auth.uid(),
  cree_le timestamptz not null default now(),
  -- Une marque par catégorie : une catégorie n'a qu'un dossier.
  constraint categories_couvertes_par_les_2_pourcent_une_par_categorie unique (categorie_id)
);
alter table public.categories_couvertes_par_les_2_pourcent enable row level security;
create index categories_couvertes_par_les_2_pourcent_dossier on public.categories_couvertes_par_les_2_pourcent (dossier_id);
comment on table public.categories_couvertes_par_les_2_pourcent is
  'Conception 67 (MEDS3, MEDS1-Q9 (A)) : les catégories du dossier que le cabinet marque « couvert par les 2 % » — elles rangent les frais que couvre la déduction forfaitaire de 2 % du médecin conventionné de secteur I (BOI-BNC-SECT-40, § 120), dont l''inscription en charges vaut renoncement à l''option (§ 130). La présence de la ligne est la marque. Une catégorie du dossier seulement, jamais une commune. Aucune branche client. N''appartient à aucun exercice (COUV-Q1).';

create policy categories_couvertes_par_les_2_pourcent_cabinet on public.categories_couvertes_par_les_2_pourcent
  for all to authenticated using (public.admin_du_dossier(dossier_id)) with check (public.admin_du_dossier(dossier_id));

-- ══ 2. La garde ══
create function public.garder_categories_couvertes_par_les_2_pourcent() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_dossier_de_la_categorie uuid;
begin
  if tg_op = 'UPDATE' then
    if new.dossier_id is distinct from old.dossier_id or new.categorie_id is distinct from old.categorie_id then
      raise exception 'La marque « couvert par les 2 %% » ne passe ni à un autre dossier ni à une autre catégorie : retirez-la, puis posez celle de l''autre catégorie.' using errcode = '23514';
    end if;
    new.cree_par := old.cree_par;
    new.cree_le := old.cree_le;
    return new;
  end if;
  -- La catégorie marquée est une catégorie du dossier de la ligne : une commune (dossier nul) ou celle d'un autre dossier se
  -- refusent, une catégorie inconnue aussi (avant la clé étrangère, sous les mêmes mots).
  select c.dossier_id into v_dossier_de_la_categorie from public.categories c where c.id = new.categorie_id;
  if v_dossier_de_la_categorie is null or v_dossier_de_la_categorie is distinct from new.dossier_id then
    raise exception 'La marque « couvert par les 2 %% » ne se pose que sur une catégorie du dossier : ni sur une catégorie commune à tous les cabinets, ni sur celle d''un autre dossier.' using errcode = '23514';
  end if;
  -- L'auteur et la date de la pose sont tenus par la base ; seule l'insertion du super-administrateur (la restauration) redonne
  -- ceux qu'elle a lus (la règle de MEDS2-Q4 (B)).
  if not public.is_super_admin() then
    new.cree_par := auth.uid();
    new.cree_le := now();
  end if;
  return new;
end;
$$;
create trigger categories_couvertes_par_les_2_pourcent_garde before insert or update on public.categories_couvertes_par_les_2_pourcent
  for each row execute function public.garder_categories_couvertes_par_les_2_pourcent();
revoke execute on function public.garder_categories_couvertes_par_les_2_pourcent() from public, anon, authenticated;
comment on function public.garder_categories_couvertes_par_les_2_pourcent() is
  'Conception 67 (MEDS3, MEDS1-Q9 (A)) : la marque « couvert par les 2 % » ne se pose que sur une catégorie du dossier de la ligne (ni commune, ni d''un autre dossier) et ne passe ni à un autre dossier ni à une autre catégorie ; l''auteur et la date de la pose tenus par la base, sauf à l''insertion du super-administrateur (la restauration).';

-- ══ 3. La double authentification exigée, si elle est déjà en base ══
do $deux_facteurs$
begin
  if to_regprocedure('public.deux_facteurs_satisfaits()') is not null then
    execute 'create policy deux_facteurs on public.categories_couvertes_par_les_2_pourcent as restrictive for all to authenticated '
      || 'using ((select public.deux_facteurs_satisfaits())) with check ((select public.deux_facteurs_satisfaits()))';
  end if;
end
$deux_facteurs$;

-- ══ 4. La porte d'accès devant les gardes (acces_avant_les_gardes, en production depuis le 15/11/2026), EN CLAIR ══
-- La garde est `security definer` et tire avant l'expression WITH CHECK de la policy : sans la porte, elle répondrait (un refus
-- qui dit le dossier d'une catégorie) à un appelant que la policy refuse. La première des déclencheurs BEFORE : ils tirent dans
-- l'ordre de leurs noms, et `_acces_avant_les_gardes` précède `categories_couvertes_par_les_2_pourcent_garde`. L'essai :
-- accesAvantLesGardes.sql.
create trigger _acces_avant_les_gardes before insert or update on public.categories_couvertes_par_les_2_pourcent
  for each row execute function public.acces_avant_les_gardes();
