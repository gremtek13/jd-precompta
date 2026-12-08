-- LE VÉHICULE DE TOURISME AUX FRAIS RÉELS, EN BASE (conception 65, § 7) — PRÉPARÉE le 04/12/2026, AMENDÉE le 07/12/2026 avant son
-- application (VEHLOC-Q1 (B), VEH2035-Q1 (A) et VEHCLO-Q1 (A) : les loyers de l'année d'une location ; MEDS2-Q4 (B) : l'auteur et
-- les dates tenus par la base ; VEHPLAF-Q7 (A) : le verrou que la garde du cadre 7 de la préparée 35 prend aussi), puis le
-- 08/12/2026 dans ses seuls textes (VEHLOC2-Q1 (B) : les loyers au montant que leurs pièces retiennent en charge), PAS APPLIQUÉE.
-- Par l'outil : elle ne contient aucune suppression. Rien de ce qui existe ne change : une table, sa policy, deux déclencheurs (sa garde et la
-- porte d'accès), une fonction, et, sous condition, la restrictive `deux_facteurs` s'ajoutent ; aucune ligne, aucune colonne ni
-- aucun objet existant ne se retire ni ne change. Son retour : supabase/preparees/retour/20261204232900_retour_vehicules_au_reel.sql.
-- Son essai : supabase/essais/vehiculesAuReel.sql (une réplique, une transaction) ; puis rls.sql. Le drapeau :
-- `VEHICULES_AU_REEL_PREVUS` (src/lib/vehiculesAuReelEnBase.ts), baissé ; le module qu'elle sert : src/lib/plafondDuVehicule.ts.
--
-- POURQUOI UNE TABLE À PART (conception 65, § 7) : la part professionnelle d'une année, le CO2 et la norme d'un véhicule, le loyer
-- non déductible d'une location n'ont aucune pièce qui les porte chaque année. Des colonnes sur `immobilisations` buteraient sur
-- `garder_bien_valide` (la ligne d'un bien qui porte une écriture validée est figée entière) et sur l'empreinte en forme 2 qui la
-- scelle ; la table `vehicules` est celle du barème (ses kilomètres ont le sens du cadre 7). Une ligne par véhicule et par année,
-- figée par la validation de SON année.
--
-- CE QU'ELLE POSE :
--   1. `vehicules_au_reel` : le véhicule est un bien du registre (`immobilisation_id`, du même dossier : son libellé, sa date
--      d'acquisition et son prix sont ceux du registre, jamais recopiés) ou un véhicule loué (LLD, crédit-bail : aucun bien, un
--      `libelle` court qui le désigne, ses dates de location, la part annuelle non déductible du loyer que le bailleur communique,
--      BOI-BIC-AMT-20-40-50, § 280 ; nulle tant qu'elle n'est pas dite — le calcul de la 2035 dira alors « à saisir », jamais un
--      défaut) et ses loyers de l'année (`loyers_de_l_annee`, VEHLOC-Q1 (B) : la part personnelle d'un usage mixte s'en tire,
--      `partsDuLoyer`, BOI-BNC-BASE-40-10, § 240 ; nuls tant qu'ils ne sont pas dits, la 2035 dit « à saisir » sous un usage
--      mixte ; les pièces de loyer ne portent alors pas de part, une attention de la Vue d'ensemble le vérifie), au montant que
--      leurs pièces retiennent en charge (VEHLOC2-Q1 (B), `montantDesLoyers`) : TTC pour une voiture particulière, la TVA de sa
--      location ne se déduisant pas (CGI, ann. II, art. 206, IV-2-6° et 10°) ; hors du plafond, hors taxe quand le dossier est
--      redevable et déduit la TVA de ces loyers, TTC sinon. La base ne le sait pas sûrement (rien ne lie une pièce de loyer à sa
--      ligne) : l'écran le dit, la colonne garde ce que le cabinet y saisit, le calcul ne convertit rien. Le genre fiscal, la norme et le taux de CO2, la première mise en circulation, la part professionnelle de l'année
--      (une fraction EXACTE, 0 < n ≤ d ≤ 1 000 000 : la contrainte que nomme `lib/plafondDuVehicule.ts`). Les contraintes de ligne
--      refusent ce que le module refuse comme MAL DIT : une part hors de ses bornes, un taux de CO2 hors de 0 à 999 ou sans sa
--      norme, une norme que la date de première immatriculation contredit (WLTP depuis le 1er mars 2020, CGI art. 39, 4, 1°, a),
--      une location qui finit avant de commencer. Ce que le module refuse comme HORS DES TABLEAUX (acquis avant 2017, en
--      circulation avant le 2 juin 2004 : VEHPLAF-Q4, ouverte) et ce qui n'est pas encore dit restent possibles : la ligne garde la
--      part professionnelle, le calcul refuse sous ses mots.
--   2. Une policy `for all to authenticated` sur `admin_du_dossier` : le cabinet du dossier, aucune branche client.
--   3. La garde `garder_vehicules_au_reel` (security definer, aucun rôle de session ne l'exécute) : sous le verrou PARTAGÉ de la
--      validation, la ligne d'une année validée ou figée (au plus tard la frontière) ne se pose, ne change ni ne se retire, pour
--      tout auteur, la suppression du dossier exceptée ; le bien est du dossier de la ligne et acquis au plus tard dans son année ;
--      ni le dossier ni le bien d'une ligne ne changent ; une année que le dossier tient au barème kilométrique se refuse — le
--      barème est retenu pour l'année dès qu'une ligne du cadre 7 (`vehicules`) porte des kilomètres, et l'option vaut pour tous
--      les véhicules de l'année (notice 2035, renvoi 12 ; la règle de `amortissementsSousLeBareme`, lib/forfaitKilometrique.ts),
--      sous un verrou EXCLUSIF de l'année du dossier que la garde du cadre 7 de la préparée 35 prend aussi (VEHPLAF-Q7 (A)) ;
--      l'auteur (`cree_par`), la création et `modifiee_le` tenus par la base pour tout auteur, sauf à l'insertion du
--      super-administrateur, la restauration qui les redonne (MEDS2-Q4 (B), la règle de la préparée 31) ; une modification ne
--      déplace ni l'auteur ni la création.
--   4. La porte d'accès devant les gardes, EN CLAIR (GARDES-Q1, en production depuis le 15/11/2026), et la restrictive
--      `deux_facteurs` si `deux_facteurs_satisfaits()` est déjà en base.
--
-- CE QU'ELLE NE FAIT PAS (conception 65, § 8) : le refus inverse (une ligne du cadre 7 posée APRÈS une ligne au réel de la même
-- année : la préparée 35, `bareme_hors_des_vehicules_au_reel`, VEHPLAF-Q7 (A), à appliquer avant la levée du drapeau), le branchement dans la 2035 (CC), l'écran, la
-- sortie (`base_deductible` tirée de `baseAdmise`), le plan de sauvegarde (derrière le même drapeau), l'empreinte de la validation
-- (la forme 2 ne scelle pas cette table : sa garde la fige seule).

do $garde$
declare
  v_f text;
begin
  if to_regclass('public.vehicules_au_reel') is not null then
    raise exception 'La migration vehicules_au_reel est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if to_regclass('public.immobilisations') is null or to_regclass('public.exercices_valides') is null
     or to_regclass('public.vehicules') is null
     or exists (select 1 from (values ('immobilisations', 'date_acquisition'), ('immobilisations', 'dossier_id'),
                                       ('vehicules', 'dossier_id'), ('vehicules', 'annee'), ('vehicules', 'km_professionnel')) c(t, n)
                where not exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.' || c.t)
                                    and a.attname = c.n and not a.attisdropped)) then
    raise exception 'vehicules_au_reel : une table ou une colonne dont elle dépend manque (le registre, le cadre 7) : relire la base.';
  end if;
  if to_regprocedure('public.acces_avant_les_gardes()') is null then
    raise exception 'vehicules_au_reel : la porte d''accès devant les gardes (acces_avant_les_gardes) manque : relire la base.';
  end if;
  -- Les fonctions qu'elle appelle, à l'empreinte de leur corps (les retours chariot écartés), relevées le 04/12/2026 sur une copie
  -- de réplique égale à la production (294), puis toutes relevées en production le 07/12/2026 (300), inchangées, `is_super_admin()`
  -- comprise (MEDS2-Q4 (B)).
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

-- ══ 1. Les véhicules aux frais réels ══
create table public.vehicules_au_reel (
  id uuid primary key default gen_random_uuid(),
  dossier_id uuid not null references public.dossiers(id) on delete cascade,
  annee integer not null,
  -- Le bien retiré du registre emporte ses lignes ; la garde refuse ce retrait quand une ligne est d'une année figée.
  immobilisation_id uuid references public.immobilisations(id) on delete cascade,
  libelle text,
  genre text not null,
  norme_co2 text,
  co2 integer,
  premiere_mise_en_circulation date,
  part_pro_numerateur integer not null,
  part_pro_denominateur integer not null,
  loyer_non_deductible numeric(14, 2),
  loyers_de_l_annee numeric(14, 2),
  location_debut date,
  location_fin date,
  cree_par uuid default auth.uid(),
  cree_le timestamptz not null default now(),
  modifiee_le timestamptz not null default now(),
  -- Une ligne par véhicule et par année : un bien une fois (une location n'a pas de bien), une location sous son libellé.
  constraint vehicules_au_reel_un_bien_par_annee unique (immobilisation_id, annee),
  constraint vehicules_au_reel_une_location_par_annee unique (dossier_id, annee, libelle),
  constraint vehicules_au_reel_annee check (annee between 2000 and 2100),
  -- BOI-BIC-AMT-20-40-50, § 20 et § 50 : une voiture particulière, ou hors du plafond (un utilitaire, un taxi, une ambulance…).
  constraint vehicules_au_reel_genre check (genre = any (array['voiture_particuliere', 'hors_du_plafond'])),
  constraint vehicules_au_reel_norme check (norme_co2 is null or norme_co2 = any (array['wltp', 'nedc'])),
  -- Le taux et sa norme se disent ensemble (certificat d'immatriculation, rubrique V.7) : un taux sans norme ne se lit pas.
  constraint vehicules_au_reel_co2 check ((co2 is null) = (norme_co2 is null) and (co2 is null or co2 between 0 and 999)),
  -- CGI art. 39, 4, 1°, a ; notice 2035-NOT-SD 2026, renvoi 17 : le nouveau dispositif (WLTP) pour une première
  -- immatriculation à compter du 1er mars 2020, l'ancienne norme avant.
  constraint vehicules_au_reel_norme_et_immatriculation check (norme_co2 is null or premiere_mise_en_circulation is null
    or (norme_co2 = 'wltp') = (premiere_mise_en_circulation >= date '2020-03-01')),
  -- La part professionnelle de l'année, une fraction exacte (lib/plafondDuVehicule.ts, `refusDeLaFraction`).
  constraint vehicules_au_reel_part_pro check (part_pro_numerateur > 0 and part_pro_denominateur > 0
    and part_pro_numerateur <= part_pro_denominateur and part_pro_denominateur <= 1000000),
  -- Un bien du registre se désigne par lui seul ; une location par son libellé et sa date de début.
  constraint vehicules_au_reel_bien_ou_location check (case when immobilisation_id is not null
    then libelle is null and loyer_non_deductible is null and loyers_de_l_annee is null and location_debut is null
      and location_fin is null
    else libelle is not null and location_debut is not null end),
  constraint vehicules_au_reel_libelle check (libelle is null
    or (char_length(libelle) between 1 and 80 and libelle = btrim(libelle) and libelle !~ '[[:cntrl:]]')),
  -- Hors du plafond, rien du loyer n'est non déductible au titre de l'art. 39, 4.
  constraint vehicules_au_reel_loyer check (loyer_non_deductible is null
    or (loyer_non_deductible >= 0 and genre = 'voiture_particuliere')),
  -- Les loyers de l'année (VEHLOC-Q1 (B)), au montant que leurs pièces retiennent en charge (VEHLOC2-Q1 (B)), positifs ou nuls,
  -- quel que soit le genre : la part personnelle d'un usage mixte se retire aussi des loyers d'un véhicule hors du plafond
  -- (BOI-BNC-BASE-40-10, § 240).
  constraint vehicules_au_reel_loyers check (loyers_de_l_annee is null or loyers_de_l_annee >= 0),
  constraint vehicules_au_reel_location check (location_fin is null or location_fin >= location_debut),
  constraint vehicules_au_reel_location_dans_l_annee check (location_debut is null
    or (extract(year from location_debut) <= annee and (location_fin is null or extract(year from location_fin) >= annee)))
);
create index vehicules_au_reel_dossier on public.vehicules_au_reel (dossier_id, annee);
alter table public.vehicules_au_reel enable row level security;
comment on table public.vehicules_au_reel is
  'Conception 65 : un véhicule de tourisme aux frais réels, une ligne par véhicule et par année — un bien du registre ou un véhicule loué —, sa part professionnelle, son CO2 et sa norme, la part non déductible du loyer. Le plafond de l''art. 39, 4 et les parts se calculent (src/lib/plafondDuVehicule.ts), ils ne se rangent pas. Figée par la validation de son année.';
comment on column public.vehicules_au_reel.libelle is
  'Un véhicule loué seulement : sa désignation courte (80 caractères au plus, sur une ligne). Un bien du registre se désigne par son immobilisation.';
comment on column public.vehicules_au_reel.loyer_non_deductible is
  'Un véhicule loué seulement : la part ANNUELLE du loyer non déductible que communique le bailleur (BOI-BIC-AMT-20-40-50, § 280) ; nulle tant qu''elle n''est pas dite.';
comment on column public.vehicules_au_reel.loyers_de_l_annee is
  'Un véhicule loué seulement : les loyers de l''année (VEHLOC-Q1 (B)), au montant que leurs pièces retiennent en charge — TTC pour une voiture particulière (CGI, ann. II, art. 206, IV-2-6° et 10°), hors taxe quand le dossier est redevable et déduit la TVA de ces loyers, TTC sinon (VEHLOC2-Q1 (B)) —, d''où se tire la part personnelle d''un usage mixte (BOI-BNC-BASE-40-10, § 240) ; nuls tant qu''ils ne sont pas dits. Les pièces de loyer ne portent pas de part personnelle.';

create policy vehicules_au_reel_cabinet on public.vehicules_au_reel
  for all to authenticated using (public.admin_du_dossier(dossier_id)) with check (public.admin_du_dossier(dossier_id));

-- ══ 2. La garde ══
create function public.garder_vehicules_au_reel() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_frontiere date;
  v_bien record;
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
        raise exception '% : le véhicule aux frais réels de cette année ne se retire plus.',
          public.exercice_fige(old.dossier_id, old.annee) using errcode = '23514';
      end if;
      raise exception '% : le véhicule aux frais réels de cette année ne change plus.',
        public.exercice_fige(old.dossier_id, old.annee) using errcode = '23514';
    end if;
    if tg_op = 'DELETE' then
      return old;
    end if;
    if new.dossier_id is distinct from old.dossier_id or new.immobilisation_id is distinct from old.immobilisation_id then
      raise exception 'Une ligne ne change ni de dossier ni de véhicule : retirez-la, puis saisissez celle de l''autre véhicule.' using errcode = '23514';
    end if;
  end if;
  perform pg_advisory_xact_lock_shared(public.cle_validation(new.dossier_id));
  v_frontiere := public.frontiere_validation(new.dossier_id);
  if v_frontiere is not null and new.annee <= extract(year from v_frontiere) then
    raise exception '% : un véhicule n''y passe plus aux frais réels.',
      public.exercice_fige(new.dossier_id, new.annee) using errcode = '23514';
  end if;
  if new.immobilisation_id is not null then
    select i.dossier_id, i.date_acquisition into v_bien from public.immobilisations i where i.id = new.immobilisation_id;
    if not found or v_bien.dossier_id is distinct from new.dossier_id then
      raise exception 'Ce bien n''est pas au registre de ce dossier.' using errcode = '23514';
    end if;
    if new.annee < extract(year from v_bien.date_acquisition) then
      raise exception 'L''année précède l''acquisition du véhicule.' using errcode = '23514';
    end if;
  end if;
  -- Le verrou de l'année du dossier, EXCLUSIF, que la garde du cadre 7 (la préparée 35, `garder_bareme_hors_des_vehicules_au_reel`)
  -- prend aussi avant de lire cette table-ci (VEHPLAF-Q7 (A)) : une ligne au réel et des kilomètres au barème posés en même temps
  -- pour la même année ne passent pas toutes deux — la seconde attend la fin de la première, et sa requête, celle d'une fonction
  -- volatile en lecture validée, voit ce que la première a validé. Une clé à deux entiers : un espace à part de celui des clés
  -- `bigint` de la validation (`cle_validation`).
  perform pg_advisory_xact_lock(hashtext('vehicules_au_reel_et_bareme'), hashtext(new.dossier_id::text || '/' || new.annee::text));
  if exists (select 1 from public.vehicules v where v.dossier_id = new.dossier_id and v.annee = new.annee and v.km_professionnel > 0) then
    raise exception 'Le dossier tient cette année au barème kilométrique (cadre 7 de la 2035), qui vaut pour tous ses véhicules : aucun n''y est aux frais réels.' using errcode = '23514';
  end if;
  -- MEDS2-Q4 (B), tranchée le 07/12/2026 : l'auteur, la création et la dernière modification sont tenus par la base pour tout
  -- auteur ; seule l'insertion du super-administrateur (la restauration) redonne ceux qu'elle a lus. Une modification ne déplace ni
  -- l'auteur ni la création, pas même celle du super-administrateur (la règle de la préparée 31).
  if tg_op = 'UPDATE' then
    new.cree_par := old.cree_par;
    new.cree_le := old.cree_le;
    new.modifiee_le := now();
  elsif not public.is_super_admin() then
    new.cree_par := auth.uid();
    new.cree_le := now();
    new.modifiee_le := now();
  end if;
  return new;
end;
$$;
create trigger vehicules_au_reel_garde before insert or update or delete on public.vehicules_au_reel
  for each row execute function public.garder_vehicules_au_reel();
revoke execute on function public.garder_vehicules_au_reel() from public, anon, authenticated;
comment on function public.garder_vehicules_au_reel() is
  'Conception 65 : la ligne d''une année validée ou figée ne se pose, ne change ni ne se retire ; le bien est du dossier de la ligne et acquis au plus tard dans son année ; ni le dossier ni le bien ne changent ; une année tenue au barème kilométrique se refuse, sous le verrou de l''année que la garde du cadre 7 prend aussi (VEHPLAF-Q7 (A)) ; l''auteur, la création et modifiee_le tenus par la base, sauf à l''insertion du super-administrateur (la restauration, MEDS2-Q4 (B)).';

-- ══ 3. La double authentification exigée, si elle est déjà en base ══
do $deux_facteurs$
begin
  if to_regprocedure('public.deux_facteurs_satisfaits()') is not null then
    execute 'create policy deux_facteurs on public.vehicules_au_reel as restrictive for all to authenticated '
      || 'using ((select public.deux_facteurs_satisfaits())) with check ((select public.deux_facteurs_satisfaits()))';
  end if;
end
$deux_facteurs$;

-- ══ 4. La porte d'accès devant les gardes (acces_avant_les_gardes, en production depuis le 15/11/2026), EN CLAIR ══
-- La garde est `security definer` et tire avant l'expression WITH CHECK de la policy : sans la porte, elle répondrait (un refus
-- qui dit la frontière, le bien, le barème) à un appelant que la policy refuse. La première des déclencheurs BEFORE : ils tirent
-- dans l'ordre de leurs noms, et `_acces_avant_les_gardes` précède `vehicules_au_reel_garde`. L'essai : accesAvantLesGardes.sql.
create trigger _acces_avant_les_gardes before insert or update on public.vehicules_au_reel
  for each row execute function public.acces_avant_les_gardes();
