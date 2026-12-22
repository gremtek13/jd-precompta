-- LA PART PROFESSIONNELLE D'UN BIEN DU REGISTRE À USAGE MIXTE, ANNÉE PAR ANNÉE, EN BASE (conception 71, § 5 ; MIXTE-Q1 (A), tranchée
-- le 19/12/2026) — la préparée 65, PRÉPARÉE le 20/12/2026, PAS APPLIQUÉE. Par l'outil : elle ne contient aucune suppression. Rien de
-- ce qui existe ne change : une table, sa policy, deux déclencheurs sur elle (sa garde et la porte d'accès), une garde inverse sur
-- `vehicules_au_reel` et une sur `sorties_d_immobilisations` (un déclencheur chacune), trois fonctions, et, sous condition, la
-- restrictive `deux_facteurs` s'ajoutent ; aucune ligne, aucune colonne ni aucun objet existant ne se retire ni ne change. Son retour :
-- supabase/preparees/retour/20261220100100_retour_part_professionnelle_des_biens.sql. Son essai :
-- supabase/essais/partProfessionnelleDesBiens.sql (une réplique, une transaction), puis vehiculesAuReel.sql,
-- sortiesDImmobilisations.sql et rls.sql. Le drapeau : `PART_PROFESSIONNELLE_DES_BIENS_PREVUE` (src/lib/partProfessionnelleDesBiens.ts),
-- baissé.
--
-- POURQUOI UNE TABLE À PART (la raison de la préparée 28, `vehicules_au_reel`) : la part professionnelle d'un bien à usage mixte
-- change d'une année à l'autre et n'a aucune pièce qui la porte chaque année. Une colonne sur `immobilisations` buterait sur
-- `garder_bien_valide` (la ligne d'un bien qui porte une écriture validée est figée entière) et sur l'empreinte en forme 2 qui la
-- scelle. Une ligne par bien et par année, figée par la validation de SON année.
--
-- CE QU'ELLE POSE :
--   1. `parts_professionnelles_des_biens` : le bien du registre (`immobilisation_id`, du même dossier), l'année, la part
--      professionnelle (une fraction EXACTE, 0 < n ≤ d ≤ 1 000 000, la borne de `vehicules_au_reel` et de la sortie : les centièmes,
--      les millièmes et les deux tiers sans arrondi) ; l'auteur et les dates. Aucun texte. Une année sans ligne est toute
--      professionnelle ; la part personnelle de la dotation de l'année se calcule (src/lib/partProfessionnelleDesBiens.ts) et va en
--      CC, la dotation restant ENTIÈRE en CH, au FEC et dans les écritures : rien ne s'écrit.
--   2. Sa policy : le cabinet du dossier (`admin_du_dossier`), `to authenticated` ; aucune branche client.
--   3. Sa garde : la ligne d'une année validée ou figée ne se pose, ne change ni ne se retire ; le bien est au registre du dossier et
--      l'année n'est pas avant son acquisition ; ni le dossier ni le bien ne changent ; un bien que `vehicules_au_reel` suit se refuse
--      (sa part y est déjà, avec le plafond de l'art. 39, 4) ; une année qui suit l'année de la sortie du bien se refuse (elle n'a pas
--      de dotation, R5 ; MIXTE3-Q2 (A), tranchée le 21/12/2026) ; l'auteur et les dates tenus par la base (MEDS2-Q4 (B)).
--   4. La garde inverse, sur `vehicules_au_reel` : un bien qui porte une part ici ne s'y suit pas.
--   5. La garde inverse, sur `sorties_d_immobilisations` (MIXTE3-Q2 (A), l'autre côté du même refus) : une sortie ne se date pas d'une
--      année qui précède une année où le bien porte une part. Les trois gardes prennent le même verrou exclusif par bien : posées en
--      même temps, la seconde attend la première et voit ce qu'elle a validé.
--   6. La restrictive `deux_facteurs`, si sa fonction est en base ; la porte d'accès, EN CLAIR.

do $garde$
declare
  v_f text;
begin
  if to_regclass('public.parts_professionnelles_des_biens') is not null then
    raise exception 'La migration part_professionnelle_des_biens est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if to_regclass('public.immobilisations') is null or to_regclass('public.exercices_valides') is null
     or to_regclass('public.vehicules_au_reel') is null or to_regclass('public.sorties_d_immobilisations') is null
     or exists (select 1 from (values ('immobilisations', 'date_acquisition'), ('immobilisations', 'dossier_id'),
                                       ('vehicules_au_reel', 'immobilisation_id'), ('vehicules_au_reel', 'dossier_id'),
                                       ('sorties_d_immobilisations', 'immobilisation_id'), ('sorties_d_immobilisations', 'date_sortie')) c(t, n)
                where not exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.' || c.t)
                                    and a.attname = c.n and not a.attisdropped)) then
    raise exception 'part_professionnelle_des_biens : une table ou une colonne dont elle dépend manque (le registre, les véhicules aux frais réels, les sorties du registre) : relire la base.';
  end if;
  if to_regprocedure('public.acces_avant_les_gardes()') is null then
    raise exception 'part_professionnelle_des_biens : la porte d''accès devant les gardes (acces_avant_les_gardes) manque : relire la base.';
  end if;
  -- La garde inverse se pose sur `vehicules_au_reel` : la porte de cette table (la 305) doit la précéder.
  if not exists (select 1 from pg_trigger t where t.tgrelid = 'public.vehicules_au_reel'::regclass and t.tgname = '_acces_avant_les_gardes' and not t.tgisinternal) then
    raise exception 'part_professionnelle_des_biens : la porte d''accès de vehicules_au_reel manque : relire la base.';
  end if;
  -- De même sur `sorties_d_immobilisations` (la 301), où se pose la seconde garde inverse.
  if not exists (select 1 from pg_trigger t where t.tgrelid = 'public.sorties_d_immobilisations'::regclass and t.tgname = '_acces_avant_les_gardes' and not t.tgisinternal) then
    raise exception 'part_professionnelle_des_biens : la porte d''accès de sorties_d_immobilisations manque : relire la base.';
  end if;
  -- Les fonctions qu'elle appelle ou côtoie, à l'empreinte de leur corps (les retours chariot écartés), relevées le 20/12/2026 sur
  -- une copie de réplique égale à l'export (329), puis le 22/12/2026 (332) ; `garder_vehicules_au_reel` et
  -- `garder_sorties_d_immobilisations` : les gardes que les deux gardes inverses suivent sur leurs tables.
  for v_f in select x.f from (values
      ('admin_du_dossier(uuid)', '30e9b7246cb939741fe58f4ffc27adf4'),
      ('cle_validation(uuid)', 'bcbb03363036aa6aa037c0b829e3382f'),
      ('frontiere_validation(uuid)', '24a04846471ec5e8cdbae6f3b9f4a2e8'),
      ('exercice_fige(uuid, integer)', 'b70cbdd4a870f5e17e8e4c6851506bdc'),
      ('retour_declencheur(text, anyelement, anyelement)', 'bc80cac6efe46d15f86d1820eb56c47e'),
      ('acces_avant_les_gardes()', 'a9296ffcbe160a66a6c377a1e97cdde8'),
      ('is_super_admin()', 'a9159138778422a43ba8d8c21240c9bb'),
      ('garder_vehicules_au_reel()', '55f9c6cd793271088ff21de47ecaaff4'),
      ('garder_sorties_d_immobilisations()', 'e429158b976d08d7cb7538248fd43183')) as x(f, empreinte)
    where (select md5(replace(p.prosrc, chr(13) || chr(10), chr(10))) from pg_proc p where p.oid = to_regprocedure('public.' || x.f))
          is distinct from x.empreinte
  loop
    raise exception 'La fonction % n''est plus celle que cette migration suppose : relire la migration contre la base avant de l''appliquer.', v_f;
  end loop;
end
$garde$;

-- ══ 1. Les parts professionnelles des biens ══
create table public.parts_professionnelles_des_biens (
  id uuid primary key default gen_random_uuid(),
  dossier_id uuid not null references public.dossiers(id) on delete cascade,
  -- Le bien retiré du registre emporte ses lignes ; la garde refuse ce retrait quand une ligne est d'une année figée.
  immobilisation_id uuid not null references public.immobilisations(id) on delete cascade,
  annee integer not null,
  part_pro_numerateur integer not null,
  part_pro_denominateur integer not null,
  cree_par uuid default auth.uid(),
  cree_le timestamptz not null default now(),
  modifiee_le timestamptz not null default now(),
  constraint parts_professionnelles_des_biens_annee check (annee between 2000 and 2100),
  constraint parts_professionnelles_des_biens_part_pro check (part_pro_numerateur > 0 and part_pro_denominateur > 0
    and part_pro_numerateur <= part_pro_denominateur and part_pro_denominateur <= 1000000),
  constraint parts_professionnelles_des_biens_un_bien_par_annee unique (immobilisation_id, annee)
);
create index parts_professionnelles_des_biens_dossier on public.parts_professionnelles_des_biens (dossier_id, annee);
alter table public.parts_professionnelles_des_biens enable row level security;
comment on table public.parts_professionnelles_des_biens is
  'Conception 71 : la part professionnelle d''un bien du registre à usage mixte, une ligne par bien et par année (une fraction exacte). La part personnelle de la dotation de l''année se calcule (src/lib/partProfessionnelleDesBiens.ts) et va en CC ; la dotation reste entière en CH, au FEC et dans les écritures. Une année sans ligne est toute professionnelle. Figée par la validation de son année ; un bien suivi aux frais réels comme véhicule (vehicules_au_reel) n''y a pas de ligne.';
comment on column public.parts_professionnelles_des_biens.part_pro_numerateur is
  'La part professionnelle de l''année : part_pro_numerateur / part_pro_denominateur, 0 < n ≤ d ≤ 1 000 000 (n = d : toute professionnelle, dite).';

create policy parts_professionnelles_des_biens_cabinet on public.parts_professionnelles_des_biens
  for all to authenticated using (public.admin_du_dossier(dossier_id)) with check (public.admin_du_dossier(dossier_id));

-- ══ 2. La garde ══
create function public.garder_parts_professionnelles_des_biens() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_frontiere date;
  v_bien record;
  v_sortie date;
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
        raise exception '% : la part professionnelle de ce bien pour cette année ne se retire plus.',
          public.exercice_fige(old.dossier_id, old.annee) using errcode = '23514';
      end if;
      raise exception '% : la part professionnelle de ce bien pour cette année ne change plus.',
        public.exercice_fige(old.dossier_id, old.annee) using errcode = '23514';
    end if;
    if tg_op = 'DELETE' then
      return old;
    end if;
    if new.dossier_id is distinct from old.dossier_id or new.immobilisation_id is distinct from old.immobilisation_id then
      raise exception 'Une part ne change ni de dossier ni de bien : retirez-la, puis saisissez celle de l''autre bien.' using errcode = '23514';
    end if;
  end if;
  perform pg_advisory_xact_lock_shared(public.cle_validation(new.dossier_id));
  v_frontiere := public.frontiere_validation(new.dossier_id);
  if v_frontiere is not null and new.annee <= extract(year from v_frontiere) then
    raise exception '% : la part professionnelle d''un bien ne s''y pose plus.',
      public.exercice_fige(new.dossier_id, new.annee) using errcode = '23514';
  end if;
  select i.dossier_id, i.date_acquisition into v_bien from public.immobilisations i where i.id = new.immobilisation_id;
  if not found or v_bien.dossier_id is distinct from new.dossier_id then
    raise exception 'Ce bien n''est pas au registre de ce dossier.' using errcode = '23514';
  end if;
  if new.annee < extract(year from v_bien.date_acquisition) then
    raise exception 'L''année précède l''acquisition du bien.' using errcode = '23514';
  end if;
  -- Le verrou du bien, EXCLUSIF, que les gardes inverses sur `vehicules_au_reel` et `sorties_d_immobilisations` prennent aussi avant
  -- de lire cette table-ci : une part et une ligne aux frais réels, ou une part et une sortie, posées en même temps pour le même bien
  -- ne passent pas toutes deux — la seconde attend la fin de la première, et sa requête, celle d'une fonction volatile en lecture
  -- validée, voit ce que la première a validé. Une clé à deux entiers : un espace à part de celui des clés `bigint` de la validation
  -- (`cle_validation`) ; son nom, d'avant la seconde garde inverse, n'est qu'un espace de clés.
  perform pg_advisory_xact_lock(hashtext('parts_des_biens_et_vehicules_au_reel'), hashtext(new.immobilisation_id::text));
  if exists (select 1 from public.vehicules_au_reel v where v.immobilisation_id = new.immobilisation_id) then
    raise exception 'Ce bien est suivi aux frais réels comme véhicule, où sa part professionnelle se dit année par année : elle ne se dit pas ici.' using errcode = '23514';
  end if;
  -- MIXTE3-Q2 (A), tranchée le 21/12/2026 : une année qui suit l'année de la sortie du bien n'a pas de dotation (R5), sa part ne se
  -- dit pas ; l'année même de la sortie garde la sienne (sa dotation court jusqu'à la veille, et la sortie compte ses déduits à elle).
  -- Une sortie par bien (`sorties_d_immobilisations_un_bien`).
  select s.date_sortie into v_sortie from public.sorties_d_immobilisations s where s.immobilisation_id = new.immobilisation_id;
  if v_sortie is not null and new.annee > extract(year from v_sortie) then
    raise exception 'Le bien est sorti du registre le % : une année qui suit sa sortie n''a aucune dotation, sa part ne se dit pas.',
      to_char(v_sortie, 'DD/MM/YYYY') using errcode = '23514';
  end if;
  -- MEDS2-Q4 (B) : l'auteur, la création et la dernière modification sont tenus par la base pour tout auteur ; seule l'insertion
  -- du super-administrateur (la restauration) redonne ceux qu'elle a lus. Une modification ne déplace ni l'auteur ni la création.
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
create trigger parts_professionnelles_des_biens_garde before insert or update or delete on public.parts_professionnelles_des_biens
  for each row execute function public.garder_parts_professionnelles_des_biens();
revoke execute on function public.garder_parts_professionnelles_des_biens() from public, anon, authenticated, service_role;
comment on function public.garder_parts_professionnelles_des_biens() is
  'Conception 71 : la ligne d''une année validée ou figée ne se pose, ne change ni ne se retire ; le bien est au registre du dossier de la ligne et acquis au plus tard dans son année ; ni le dossier ni le bien ne changent ; un bien suivi aux frais réels comme véhicule se refuse, et une année qui suit l''année de la sortie du bien (MIXTE3-Q2 (A)), sous le verrou du bien que les gardes inverses prennent aussi ; l''auteur, la création et modifiee_le tenus par la base, sauf à l''insertion du super-administrateur (la restauration, MEDS2-Q4 (B)).';

-- ══ 3. La garde inverse, sur les véhicules aux frais réels ══
-- Elle suit `vehicules_au_reel_garde` (les déclencheurs BEFORE tirent dans l'ordre de leurs noms) : la ligne d'une année figée se
-- refuse d'abord pour ce qu'elle est. Une location (sans bien) n'est pas jugée : le WHEN l'écarte.
create function public.garder_vehicules_au_reel_hors_des_parts_des_biens() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('parts_des_biens_et_vehicules_au_reel'), hashtext(new.immobilisation_id::text));
  if exists (select 1 from public.parts_professionnelles_des_biens p where p.immobilisation_id = new.immobilisation_id) then
    raise exception 'Ce bien porte sa part professionnelle au registre, année par année : retirez-la avant de le suivre aux frais réels comme véhicule.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger vehicules_au_reel_hors_des_parts_des_biens before insert or update on public.vehicules_au_reel
  for each row when (new.immobilisation_id is not null) execute function public.garder_vehicules_au_reel_hors_des_parts_des_biens();
revoke execute on function public.garder_vehicules_au_reel_hors_des_parts_des_biens() from public, anon, authenticated, service_role;
comment on function public.garder_vehicules_au_reel_hors_des_parts_des_biens() is
  'Conception 71 : un bien qui porte une part professionnelle au registre (parts_professionnelles_des_biens) ne se suit pas aux frais réels comme véhicule, sous le verrou du bien que la garde des parts prend aussi.';

-- ══ 4. La garde inverse, sur les sorties du registre (MIXTE3-Q2 (A), l'autre côté du refus de la garde des parts) ══
-- Elle suit `sorties_d_immobilisations_garde` (l'ordre des noms) : une sortie d'un exercice figé, d'un autre dossier, sans nature ou
-- avant l'acquisition se refuse d'abord pour ce qu'elle est. Sans elle, une sortie datée après la pose d'une part d'une année qui
-- la suit laisserait en base ce que la garde des parts refuse. La première année en cause se nomme ; une mise à jour se juge comme
-- une pose, sur sa date nouvelle.
create function public.garder_sorties_d_immobilisations_hors_des_parts_des_biens() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_annee integer;
begin
  perform pg_advisory_xact_lock(hashtext('parts_des_biens_et_vehicules_au_reel'), hashtext(new.immobilisation_id::text));
  select min(p.annee) into v_annee from public.parts_professionnelles_des_biens p
   where p.immobilisation_id = new.immobilisation_id and p.annee > extract(year from new.date_sortie);
  if v_annee is not null then
    raise exception 'Ce bien porte une part professionnelle en %, une année qui suit cette sortie : retirez les parts des années d''après la sortie avant de l''enregistrer.',
      v_annee using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger sorties_d_immobilisations_hors_des_parts_des_biens before insert or update on public.sorties_d_immobilisations
  for each row execute function public.garder_sorties_d_immobilisations_hors_des_parts_des_biens();
revoke execute on function public.garder_sorties_d_immobilisations_hors_des_parts_des_biens() from public, anon, authenticated, service_role;
comment on function public.garder_sorties_d_immobilisations_hors_des_parts_des_biens() is
  'Conception 71, MIXTE3-Q2 (A) : une sortie du registre ne se date pas d''une année qui précède une année où le bien porte une part professionnelle (parts_professionnelles_des_biens), sous le verrou du bien que la garde des parts prend aussi.';

-- ══ 5. La double authentification exigée, si elle est déjà en base ══
do $deux_facteurs$
begin
  if to_regprocedure('public.deux_facteurs_satisfaits()') is not null then
    execute 'create policy deux_facteurs on public.parts_professionnelles_des_biens as restrictive for all to authenticated '
      || 'using ((select public.deux_facteurs_satisfaits())) with check ((select public.deux_facteurs_satisfaits()))';
  end if;
end
$deux_facteurs$;

-- ══ 6. La porte d'accès devant les gardes (acces_avant_les_gardes, en production depuis le 15/11/2026), EN CLAIR ══
-- La garde est `security definer` et tire avant l'expression WITH CHECK de la policy : sans la porte, elle répondrait (un refus
-- qui dit la frontière, le bien, le véhicule) à un appelant que la policy refuse. La première des déclencheurs BEFORE :
-- `_acces_avant_les_gardes` précède `parts_professionnelles_des_biens_garde`. L'essai : accesAvantLesGardes.sql.
create trigger _acces_avant_les_gardes before insert or update on public.parts_professionnelles_des_biens
  for each row execute function public.acces_avant_les_gardes();

-- ══ 7. La garde de fin : ce qui est posé, à l'empreinte de son corps, sous ses droits ══
do $fin$
begin
  if not exists (select 1 from pg_class c where c.oid = 'public.parts_professionnelles_des_biens'::regclass and c.relrowsecurity)
     or (select string_agg(p.polname || ' ' || p.polcmd::text || ' ' || p.polpermissive::text || ' ' || pg_get_expr(p.polqual, p.polrelid)
                           || ' ' || pg_get_expr(p.polwithcheck, p.polrelid) || ' ' || (select string_agg(r::regrole::text, ',') from unnest(p.polroles) r),
                           ' ; ' order by p.polname)
           from pg_policy p where p.polrelid = 'public.parts_professionnelles_des_biens'::regclass
            and not (p.polname = 'deux_facteurs' and not p.polpermissive))
        is distinct from 'parts_professionnelles_des_biens_cabinet * true admin_du_dossier(dossier_id) admin_du_dossier(dossier_id) authenticated' then
    raise exception 'Garde de fin : la policy de parts_professionnelles_des_biens n''est pas celle que la migration pose.';
  end if;
  if exists (select 1 from (values ('public.garder_parts_professionnelles_des_biens()', '94f651290bee1cb429961e23c7a4d3c6'),
                                   ('public.garder_vehicules_au_reel_hors_des_parts_des_biens()', 'dfc5aa086e7a292b42f0370dbd871d7a'),
                                   ('public.garder_sorties_d_immobilisations_hors_des_parts_des_biens()', 'ae673336bff3733216455f11a0b5258e')) x(f, empreinte)
              where not exists (select 1 from pg_proc p where p.oid = x.f::regprocedure and p.prosecdef
                                  and p.proconfig @> array['search_path=public']
                                  and md5(replace(p.prosrc, chr(13), '')) = x.empreinte)
                 or has_function_privilege('anon', x.f, 'execute') or has_function_privilege('authenticated', x.f, 'execute')
                 or has_function_privilege('service_role', x.f, 'execute')) then
    raise exception 'Garde de fin : une garde des parts professionnelles des biens n''est pas celle que la migration pose.';
  end if;
  if (select string_agg(pg_get_triggerdef(t.oid), ' ; ' order by t.tgname collate "C") from pg_trigger t
       where t.tgrelid = 'public.parts_professionnelles_des_biens'::regclass and not t.tgisinternal and t.tgenabled = 'O')
     is distinct from 'CREATE TRIGGER _acces_avant_les_gardes BEFORE INSERT OR UPDATE ON public.parts_professionnelles_des_biens FOR EACH ROW EXECUTE FUNCTION acces_avant_les_gardes()'
       || ' ; CREATE TRIGGER parts_professionnelles_des_biens_garde BEFORE INSERT OR DELETE OR UPDATE ON public.parts_professionnelles_des_biens FOR EACH ROW EXECUTE FUNCTION garder_parts_professionnelles_des_biens()'
     or (select string_agg(pg_get_triggerdef(t.oid), ' ; ' order by t.tgname collate "C") from pg_trigger t
          where t.tgfoid = 'public.garder_vehicules_au_reel_hors_des_parts_des_biens()'::regprocedure and not t.tgisinternal and t.tgenabled = 'O')
     is distinct from 'CREATE TRIGGER vehicules_au_reel_hors_des_parts_des_biens BEFORE INSERT OR UPDATE ON public.vehicules_au_reel FOR EACH ROW WHEN ((new.immobilisation_id IS NOT NULL)) EXECUTE FUNCTION garder_vehicules_au_reel_hors_des_parts_des_biens()'
     or (select string_agg(pg_get_triggerdef(t.oid), ' ; ' order by t.tgname collate "C") from pg_trigger t
          where t.tgfoid = 'public.garder_sorties_d_immobilisations_hors_des_parts_des_biens()'::regprocedure and not t.tgisinternal and t.tgenabled = 'O')
     is distinct from 'CREATE TRIGGER sorties_d_immobilisations_hors_des_parts_des_biens BEFORE INSERT OR UPDATE ON public.sorties_d_immobilisations FOR EACH ROW EXECUTE FUNCTION garder_sorties_d_immobilisations_hors_des_parts_des_biens()' then
    raise exception 'Garde de fin : les déclencheurs des parts professionnelles des biens ne sont pas ceux que la migration pose.';
  end if;
  -- Les droits que la RLS ne garde pas (DHR-Q1 (A)) : une table neuve n'en porte aucun pour les rôles de session.
  if exists (select 1 from (values ('anon'), ('authenticated')) r(role), (values ('TRUNCATE'), ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')) d(droit)
              where has_table_privilege(r.role, 'public.parts_professionnelles_des_biens', d.droit)) then
    raise exception 'Garde de fin : un rôle de session porte sur parts_professionnelles_des_biens un droit que la RLS ne garde pas.';
  end if;
end
$fin$;
