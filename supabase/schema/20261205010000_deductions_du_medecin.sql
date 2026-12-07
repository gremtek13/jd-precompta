-- LES DONNÉES DES DÉDUCTIONS DU MÉDECIN CONVENTIONNÉ DE SECTEUR I, EN BASE (conception 67, § 6, MEDS2) — PRÉPARÉE le 04/12/2026,
-- PAS APPLIQUÉE : MEDS1-Q8 (A) et MEDS2-migration (A), tranchées le 07/12/2026 (l'appliquer avec la sauvegarde et la lecture),
-- comme MEDS2-Q1 à Q3 (A) ; MEDS2-Q4 (B) le même jour : la garde impose l'auteur et les dates de la ligne, sauf à l'insertion du
-- super-administrateur (la restauration). Par l'outil : elle ne contient aucune suppression. Rien de ce qui existe ne change : une table, sa policy, deux déclencheurs (sa garde et la porte d'accès),
-- une fonction, et, sous condition, la restrictive `deux_facteurs` s'ajoutent ; aucune ligne, aucune colonne ni aucun objet
-- existant ne se retire ni ne change. Son retour : supabase/preparees/retour/20261205010100_retour_deductions_du_medecin.sql. Son
-- essai : supabase/essais/deductionsDuMedecin.sql (une réplique, une transaction) ; puis rls.sql. Le drapeau :
-- `DEDUCTIONS_DU_MEDECIN_PREVUES` (src/lib/deductionsDuMedecinEnBase.ts), baissé ; le module qu'elle sert :
-- src/lib/deductionsDuMedecinConventionne.ts.
--
-- POURQUOI UNE TABLE (MEDS1-Q8 (A)) : le module juge des conditions que rien ne garde aujourd'hui — le secteur, la catégorie du
-- barème du groupe III (BOI-BAREME-000025), l'option des 2 % (BOI-BNC-SECT-40, § 130), le total des honoraires conventionnels
-- du relevé SNIR (MEDS1-Q3) et le dépôt de la 2035 dans le délai légal (§ 180). Les porter à la main dans les cases DF, DG et DH
-- de `saisies_2035` (MEDS1-Q8 (B)) laisserait ces conditions sans trace. Une ligne par dossier et par exercice, figée par la
-- validation de SON exercice, comme les saisies de la 2035 qu'elle nourrira (MEDS4).
--
-- CE QU'ELLE GARDE : les entrées DÉCLARÉES du module, chacune nulle tant qu'elle n'est pas dite — le module refuse alors sous ses
-- propres mots (« … manque »), jamais un défaut : le secteur, la catégorie, l'option des 2 %, les honoraires conventionnels (en
-- centimes entiers, comme `saisies_2035`) et le dépôt de la 2035 ; et la date de la saisie de l'option
-- (`option_2_pourcent_saisie_le`), tenue par la base : l'option se prend « a priori, au 1er janvier de l'année » (§ 130), la base
-- date chaque changement de l'option sans le juger (hypothèse H8 de la conception ; MEDS3-Q4 (A) : l'écran la montre sans la
-- juger). À la pose, la base la date de l'instant, comme `cree_le`, `modifiee_le` et l'auteur (`cree_par`) : une date dite n'est
-- gardée qu'à l'insertion du super-administrateur, la restauration qui la redonne (MEDS2-Q4 (B)) ; ensuite, seul un changement de
-- l'option la remplace, et une modification ne déplace ni l'auteur ni la création.
-- CE QU'ELLE NE GARDE PAS, ce que le module lit d'ailleurs : l'année (la clé de la ligne) ; le régime (une ligne ne sert qu'à la
-- 2035, qui EST la déclaration contrôlée : MEDS4 passera `declaration_controlee`) ; le mode d'exercice (la forme juridique du
-- dossier, MEDS2-Q2) ; les frais que couvrent les 2 % inscrits en charges (MEDS3, lus des écritures, MEDS1-Q9) ; les recettes
-- brutes (la 2035-A, MEDS1-Q2).
-- SES CONTRAINTES redisent les refus de FORME du module (`refusDeForme`) : les listes fermées du secteur, de la catégorie et du
-- dépôt ; un montant en centimes entiers positif ou nul, borné comme `saisies_2035_centimes` ; une année que le module sait juger
-- au plus tôt (2023, `PREMIERE_ANNEE_JUGEE` : avant, la condition de non-cumul du § 160 sort du module). L'année n'est pas bornée
-- à 2026 (`DERNIERE_ANNEE_JUGEE`) : l'option d'une année que le module ne juge pas encore doit pouvoir se dire a priori, en
-- janvier ; le calcul la refuse alors sous ses mots. Ce que le module ÉCARTE (le secteur II, le non conventionné, la 2035 hors
-- délai, l'option sans les frais réels) n'est pas une faute de saisie : la ligne le garde, le calcul dit la raison.
--
-- CE QU'ELLE POSE :
--   1. `deductions_du_medecin`, une ligne par dossier et par exercice (de 2023 à 2100).
--   2. Une policy `for all to authenticated` sur `admin_du_dossier` : le cabinet du dossier, AUCUNE BRANCHE CLIENT. Le client ne
--      lit ni n'écrit ces données ; une lecture du client « Banque » ne se justifierait que le jour où « Ma simulation » compterait
--      les 2 % (MEDS5), et passerait alors par une fonction, présentée au cabinet avant d'être appliquée.
--   3. La garde `garder_deductions_du_medecin` (security definer, aucun rôle de session ne l'exécute) : sous le verrou PARTAGÉ de
--      la validation, la ligne d'une année validée ou figée (au plus tard la frontière) ne se pose, ne change ni ne se retire, pour
--      tout auteur, la suppression du dossier exceptée ; une ligne ne change ni de dossier ni d'année ; l'auteur, la création,
--      `modifiee_le` et la date de la saisie de l'option tenus par la base, sauf à l'insertion du super-administrateur (MEDS2-Q4 (B)).
--   4. La porte d'accès devant les gardes, EN CLAIR (GARDES-Q1, en production depuis le 15/11/2026), et la restrictive
--      `deux_facteurs` si `deux_facteurs_satisfaits()` est déjà en base.
--
-- CE QU'ELLE NE FAIT PAS (conception 67, § 6) : le plan de sauvegarde (derrière le même drapeau, avec son bloc dans
-- supabase/essais/restauration.sql), la lecture, l'écran, le calcul proposé dans les saisies de la 2035 (MEDS4), la confrontation
-- au volet social (`volet_social_pamc` : sa profession et DSAV − DSAW, MEDS2-Q1), l'empreinte de la validation (la forme 2 ne
-- scelle pas cette table : sa garde la fige seule).

do $garde$
declare
  v_f text;
begin
  if to_regclass('public.deductions_du_medecin') is not null then
    raise exception 'La migration deductions_du_medecin est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if to_regclass('public.dossiers') is null or to_regclass('public.exercices_valides') is null then
    raise exception 'deductions_du_medecin : une table dont elle dépend manque (les dossiers, les exercices validés) : relire la base.';
  end if;
  if to_regprocedure('public.acces_avant_les_gardes()') is null then
    raise exception 'deductions_du_medecin : la porte d''accès devant les gardes (acces_avant_les_gardes) manque : relire la base.';
  end if;
  -- Les fonctions qu'elle appelle, à l'empreinte de leur corps (les retours chariot écartés), relevées le 04/12/2026 sur une copie
  -- de réplique égale à la production (294), et `is_super_admin()` le 07/12/2026, en production (299) ; les six d'abord, inchangées.
  for v_f in select x.f from (values
      ('admin_du_dossier(uuid)', '30e9b7246cb939741fe58f4ffc27adf4'),
      ('cle_validation(uuid)', 'bcbb03363036aa6aa037c0b829e3382f'),
      ('frontiere_validation(uuid)', '24a04846471ec5e8cdbae6f3b9f4a2e8'),
      ('exercice_fige(uuid, integer)', 'b70cbdd4a870f5e17e8e4c6851506bdc'),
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

-- ══ 1. Les données des déductions du médecin ══
create table public.deductions_du_medecin (
  id uuid primary key default gen_random_uuid(),
  dossier_id uuid not null references public.dossiers(id) on delete cascade,
  annee integer not null,
  secteur text,
  categorie text,
  option_2_pourcent boolean,
  option_2_pourcent_saisie_le timestamptz,
  honoraires_conventionnels_centimes bigint,
  depot_de_la_2035 text,
  cree_par uuid default auth.uid(),
  cree_le timestamptz not null default now(),
  modifiee_le timestamptz not null default now(),
  constraint deductions_du_medecin_un_par_exercice unique (dossier_id, annee),
  -- Au plus tôt l'année que le module sait juger (`PREMIERE_ANNEE_JUGEE`) ; ouverte au-delà de la dernière, pour l'option a priori.
  constraint deductions_du_medecin_annee check (annee between 2023 and 2100),
  -- BOI-BNC-SECT-40, § 1, § 30, § 100 : le secteur I (droit à dépassement compris), le secteur II, le non conventionné.
  constraint deductions_du_medecin_secteur check (secteur is null
    or secteur = any (array['secteur_1', 'secteur_2', 'non_conventionne'])),
  -- BOI-BAREME-000025 : les quatre barèmes du groupe III (la troisième lue « chirurgiens et spécialistes chirurgicaux », MEDS1-Q4 (A)).
  constraint deductions_du_medecin_categorie check (categorie is null
    or categorie = any (array['omnipraticien', 'specialiste_medical', 'chirurgien', 'electroradiologiste_qualifie'])),
  -- Le total des honoraires conventionnels de l'année, en centimes entiers (la borne de `saisies_2035_centimes`).
  constraint deductions_du_medecin_honoraires check (honoraires_conventionnels_centimes is null
    or honoraires_conventionnels_centimes between 0 and 999999999999),
  -- BOI-BNC-SECT-40, § 180 : la 2035 souscrite dans le délai légal, hors délai, ou pas encore (hypothèse H3).
  constraint deductions_du_medecin_depot check (depot_de_la_2035 is null
    or depot_de_la_2035 = any (array['deposee_dans_le_delai', 'deposee_hors_delai', 'pas_encore_deposee']))
);
alter table public.deductions_du_medecin enable row level security;
comment on table public.deductions_du_medecin is
  'Conception 67 (MEDS2) : par dossier et par exercice, ce que le cabinet déclare des conditions des déductions du médecin conventionné de secteur I (cases DF, DG, DH de la 2035-B) — le secteur, la catégorie du barème du groupe III, l''option des 2 % et la date de sa saisie, les honoraires conventionnels du relevé SNIR, le dépôt de la 2035. Les déductions se calculent (src/lib/deductionsDuMedecinConventionne.ts), elles ne se rangent pas. Aucune branche client. Figée par la validation de son exercice.';
comment on column public.deductions_du_medecin.option_2_pourcent_saisie_le is
  'Tenue par la base : l''instant où l''option des 2 % a été dite ou changée pour la dernière fois (BOI-BNC-SECT-40, § 130 : une option a priori, au 1er janvier) ; nulle sans option dite. Une date dite n''est gardée qu''à l''insertion du super-administrateur (la restauration, MEDS2-Q4 (B)).';
comment on column public.deductions_du_medecin.honoraires_conventionnels_centimes is
  'Le total des honoraires conventionnels de l''année, du relevé SNIR, en centimes : l''assiette du groupe III et des 3 % (BOI-BNC-SECT-40, § 160 ; dépassements DE et DP exclus, MEDS1-Q3) ; nul tant qu''il n''est pas dit.';

create policy deductions_du_medecin_cabinet on public.deductions_du_medecin
  for all to authenticated using (public.admin_du_dossier(dossier_id)) with check (public.admin_du_dossier(dossier_id));

-- ══ 2. La garde ══
create function public.garder_deductions_du_medecin() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_frontiere date;
  v_restauration boolean;
begin
  if tg_op <> 'INSERT' then
    -- La suppression du dossier emporte tout (la cascade) : rien à juger.
    if not exists (select 1 from public.dossiers where id = old.dossier_id) then
      return public.retour_declencheur(tg_op, old, new);
    end if;
    perform pg_advisory_xact_lock_shared(public.cle_validation(old.dossier_id));
    v_frontiere := public.frontiere_validation(old.dossier_id);
    if v_frontiere is not null and old.annee <= extract(year from v_frontiere) then
      if tg_op = 'DELETE' then
        raise exception '% : les données des déductions du médecin de cette année ne se retirent plus.',
          public.exercice_fige(old.dossier_id, old.annee) using errcode = '23514';
      end if;
      raise exception '% : les données des déductions du médecin de cette année ne changent plus.',
        public.exercice_fige(old.dossier_id, old.annee) using errcode = '23514';
    end if;
    if tg_op = 'DELETE' then
      return old;
    end if;
    if new.dossier_id is distinct from old.dossier_id or new.annee is distinct from old.annee then
      raise exception 'Les données des déductions du médecin ne changent ni de dossier ni d''année : retirez-les, puis saisissez celles de l''autre dossier ou de l''autre année.' using errcode = '23514';
    end if;
  end if;
  perform pg_advisory_xact_lock_shared(public.cle_validation(new.dossier_id));
  v_frontiere := public.frontiere_validation(new.dossier_id);
  if v_frontiere is not null and new.annee <= extract(year from v_frontiere) then
    raise exception '% : les données des déductions du médecin ne s''y saisissent plus.',
      public.exercice_fige(new.dossier_id, new.annee) using errcode = '23514';
  end if;
  -- MEDS2-Q4 (B), tranchée le 07/12/2026 : l'auteur, la création, la dernière modification et la date de la saisie de l'option
  -- sont tenus par la base pour tout auteur ; seule l'insertion du super-administrateur (la restauration) redonne ceux qu'elle a
  -- lus. Une modification ne déplace ni l'auteur ni la création, pas même celle du super-administrateur.
  v_restauration := tg_op = 'INSERT' and public.is_super_admin();
  if tg_op = 'UPDATE' then
    new.cree_par := old.cree_par;
    new.cree_le := old.cree_le;
    new.modifiee_le := now();
  elsif not v_restauration then
    new.cree_par := auth.uid();
    new.cree_le := now();
    new.modifiee_le := now();
  end if;
  -- La date de la saisie de l'option des 2 % : nulle sans option ; à la pose, l'instant (à la restauration, celle qu'elle
  -- redit) ; ensuite, l'instant de chaque changement de l'option, et rien d'autre ne la déplace.
  if new.option_2_pourcent is null then
    new.option_2_pourcent_saisie_le := null;
  elsif tg_op = 'UPDATE' then
    if new.option_2_pourcent is distinct from old.option_2_pourcent then
      new.option_2_pourcent_saisie_le := now();
    else
      new.option_2_pourcent_saisie_le := old.option_2_pourcent_saisie_le;
    end if;
  elsif not v_restauration or new.option_2_pourcent_saisie_le is null then
    new.option_2_pourcent_saisie_le := now();
  end if;
  return new;
end;
$$;
create trigger deductions_du_medecin_garde before insert or update or delete on public.deductions_du_medecin
  for each row execute function public.garder_deductions_du_medecin();
revoke execute on function public.garder_deductions_du_medecin() from public, anon, authenticated;
comment on function public.garder_deductions_du_medecin() is
  'Conception 67 (MEDS2) : la ligne d''une année validée ou figée ne se pose, ne change ni ne se retire ; une ligne ne change ni de dossier ni d''année ; l''auteur, la création, modifiee_le et la date de la saisie de l''option des 2 % tenus par la base, sauf à l''insertion du super-administrateur (la restauration, MEDS2-Q4 (B)).';

-- ══ 3. La double authentification exigée, si elle est déjà en base ══
do $deux_facteurs$
begin
  if to_regprocedure('public.deux_facteurs_satisfaits()') is not null then
    execute 'create policy deux_facteurs on public.deductions_du_medecin as restrictive for all to authenticated '
      || 'using ((select public.deux_facteurs_satisfaits())) with check ((select public.deux_facteurs_satisfaits()))';
  end if;
end
$deux_facteurs$;

-- ══ 4. La porte d'accès devant les gardes (acces_avant_les_gardes, en production depuis le 15/11/2026), EN CLAIR ══
-- La garde est `security definer` et tire avant l'expression WITH CHECK de la policy : sans la porte, elle répondrait (un refus
-- qui dit la frontière) à un appelant que la policy refuse. La première des déclencheurs BEFORE : ils tirent dans l'ordre de
-- leurs noms, et `_acces_avant_les_gardes` précède `deductions_du_medecin_garde`. L'essai : accesAvantLesGardes.sql.
create trigger _acces_avant_les_gardes before insert or update on public.deductions_du_medecin
  for each row execute function public.acces_avant_les_gardes();
