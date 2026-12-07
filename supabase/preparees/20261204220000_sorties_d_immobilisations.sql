-- LA SORTIE D'UNE IMMOBILISATION, EN BASE (conception 63) — PRÉPARÉE le 04/12/2026, PAS APPLIQUÉE. Par l'outil : elle ne
-- contient aucune suppression. Rien de ce qui existe ne change : une table, sa policy, deux déclencheurs (sa garde et la porte
-- d'accès), une fonction, et, sous condition, la restrictive `deux_facteurs` s'ajoutent ; aucune ligne, aucune colonne ni aucun
-- objet existant ne se retire ni ne change. Son retour : supabase/preparees/retour/20261204220100_retour_sorties_d_immobilisations.sql.
-- Son essai : supabase/essais/sortiesDImmobilisations.sql (une réplique, une transaction) ; puis rls.sql. Le drapeau :
-- `SORTIE_D_IMMOBILISATION_PREVUE` (src/lib/sortieDImmobilisationEnBase.ts), baissé ; le module qu'elle sert :
-- src/lib/sortieDImmobilisation.ts.
--
-- POURQUOI UNE TABLE, ET NON DES COLONNES SUR `immobilisations` : `garder_bien_valide` fige la LIGNE ENTIÈRE d'un bien dès qu'il
-- porte une écriture validée (`to_jsonb(new) is distinct from to_jsonb(old)`, 23514). Un bien acquis il y a trois ans, dont les
-- dotations sont validées, ne recevrait jamais sa date de cession : une colonne de plus demanderait de rouvrir cette garde. Une
-- table à part laisse le bien figé tel quel, porte son propre figement (la date de SORTIE, non celle de l'acquisition) et se
-- retire tout entière par son retour.
--
-- CE QU'ELLE POSE :
--   1. `sorties_d_immobilisations` : au plus une sortie par bien (unicité TOTALE sur `immobilisation_id`), sa nature (cession,
--      mise au rebut, reprise dans le patrimoine privé), sa date, son prix (le prix net des frais de cession, la valeur vénale
--      d'un retrait, ce que rapporte un rebut, 0 sinon), et ce que le partage court terme / long terme demande et que le registre
--      ne tient pas : la quote-part professionnelle (une fraction), la base amortissable admise d'un véhicule plafonné, les années
--      sous le barème kilométrique, la part déduite d'un cumul repris (EXP58-Q5). Aucun de ces champs n'a de défaut : le cabinet
--      les dit. La plus-value ne s'y range pas : elle se CALCULE (le module), comme la dotation. Et, depuis le 07/12/2026
--      (SORTIE2-Q1 (B), qui remplace SORTIE-Q8 (B) : l'écran des saisies de la 2035 reste fermé et n'a aucun code pour la part
--      exonérée à long terme de la page 1 de la 2035-SD), l'exonération de l'article 151 septies RETENUE par le cabinet : son taux,
--      une fraction (nulle, non retenue) ; le module la propose, jamais ne la choisit, et la 2035 l'applique aux plus-values
--      nettes de l'exercice. Elle se fige avec la sortie, par la même garde.
--   2. Une policy `for all to authenticated` sur `admin_du_dossier` : le cabinet du dossier, aucune branche client.
--   3. La garde `garder_sorties_d_immobilisations` (security definer, aucun rôle de session ne l'exécute) : sous le verrou
--      PARTAGÉ de la validation, une sortie datée d'un exercice validé (au plus tard la frontière) ne se pose, ne change ni ne
--      se retire, pour tout auteur, la suppression du dossier exceptée ; le bien est du dossier de la sortie ; il a une nature
--      (c'est elle qui donne les comptes de l'écriture de sa sortie, que `ecritures_des_sorties` compose, et `biens_sortis_figes`
--      la fige ensuite : un bien sans nature sorti ne s'écrirait jamais, ni ne recevrait sa nature, 06/12/2026) ; ni le dossier ni
--      le bien d'une sortie ne changent ; la sortie suit l'acquisition et le cumul repris ; la part déduite d'un cumul repris
--      n'existe qu'avec lui et ne le dépasse pas ; les années sous le barème vont de l'acquisition à la sortie, sans doublon ;
--      `modifiee_le` tenue par la base.
--   4. La porte d'accès devant les gardes, EN CLAIR (GARDES-Q1, en production depuis le 15/11/2026), et la restrictive
--      `deux_facteurs` si `deux_facteurs_satisfaits()` est déjà en base.
--
-- CE QU'ELLE NE FAIT PAS (les lots suivants, conception 63, § 6) : l'écriture comptable de la sortie (le bien et son
-- amortissement soldés, la valeur nette et le prix), l'arrêt des dotations du registre à la sortie, la 2035 et la 2035-SD
-- (CB, CK, CL dont CQ, le cadre II, la page 1 — la colonne de l'exonération ne fait que garder le choix), l'empreinte de la validation (la forme 2 ne scelle pas encore la sortie : la garde
-- de la table la fige seule), le plan de sauvegarde (derrière le même drapeau), l'écran.

do $garde$
declare
  v_f text;
begin
  if to_regclass('public.sorties_d_immobilisations') is not null then
    raise exception 'La migration sorties_d_immobilisations est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if to_regclass('public.immobilisations') is null or to_regclass('public.exercices_valides') is null
     or exists (select 1 from (values ('cumul_repris'), ('cumul_repris_au'), ('date_acquisition'), ('dossier_id'), ('nature_id')) c(n)
                where not exists (select 1 from pg_attribute a where a.attrelid = 'public.immobilisations'::regclass
                                    and a.attname = c.n and not a.attisdropped)) then
    raise exception 'sorties_d_immobilisations : une table ou une colonne dont elle dépend manque (le cumul repris, EXP58-Q5) : relire la base.';
  end if;
  if to_regprocedure('public.acces_avant_les_gardes()') is null then
    raise exception 'sorties_d_immobilisations : la porte d''accès devant les gardes (acces_avant_les_gardes) manque : relire la base.';
  end if;
  -- Les fonctions qu'elle appelle, à l'empreinte de leur corps (les retours chariot écartés), relevées le 04/12/2026 sur une copie
  -- de réplique égale à la production (293).
  for v_f in select x.f from (values
      ('admin_du_dossier(uuid)', '30e9b7246cb939741fe58f4ffc27adf4'),
      ('cle_validation(uuid)', 'bcbb03363036aa6aa037c0b829e3382f'),
      ('frontiere_validation(uuid)', '24a04846471ec5e8cdbae6f3b9f4a2e8'),
      ('exercice_fige(uuid, integer)', 'b70cbdd4a870f5e17e8e4c6851506bdc'),
      ('retour_declencheur(text, anyelement, anyelement)', 'bc80cac6efe46d15f86d1820eb56c47e'),
      ('acces_avant_les_gardes()', 'a9296ffcbe160a66a6c377a1e97cdde8')) as x(f, empreinte)
    where (select md5(replace(p.prosrc, chr(13) || chr(10), chr(10))) from pg_proc p where p.oid = to_regprocedure('public.' || x.f))
          is distinct from x.empreinte
  loop
    raise exception 'La fonction % n''est plus celle que cette migration suppose : relire la migration contre la base avant de l''appliquer.', v_f;
  end loop;
end
$garde$;

-- ══ 1. Les sorties ══
create table public.sorties_d_immobilisations (
  id uuid primary key default gen_random_uuid(),
  dossier_id uuid not null references public.dossiers(id) on delete cascade,
  -- Le bien retiré du registre emporte sa sortie ; la garde refuse ce retrait quand la sortie est d'un exercice validé.
  immobilisation_id uuid not null references public.immobilisations(id) on delete cascade,
  nature text not null,
  date_sortie date not null,
  prix numeric(14, 2) not null,
  quote_part_numerateur integer not null,
  quote_part_denominateur integer not null,
  base_deductible numeric(14, 2),
  annees_sous_bareme integer[] not null,
  deduits_du_cumul_repris numeric(14, 2),
  exoneration_numerateur integer,
  exoneration_denominateur integer,
  cree_par uuid default auth.uid(),
  cree_le timestamptz not null default now(),
  modifiee_le timestamptz not null default now(),
  constraint sorties_d_immobilisations_un_bien unique (immobilisation_id),
  constraint sorties_d_immobilisations_nature check (nature = any (array['cession', 'mise_au_rebut', 'retrait'])),
  constraint sorties_d_immobilisations_prix check (prix >= 0),
  -- Une fraction de l'usage, plus que rien et au plus le tout (2/3 dans l'exemple du BOFiP, BOI-BNC-BASE-30-20, § 100).
  constraint sorties_d_immobilisations_quote_part check (
    quote_part_numerateur > 0 and quote_part_denominateur > 0 and quote_part_numerateur <= quote_part_denominateur
    and quote_part_denominateur <= 10000),
  constraint sorties_d_immobilisations_base check (base_deductible is null or base_deductible > 0),
  constraint sorties_d_immobilisations_bareme check (array_position(annees_sous_bareme, null) is null),
  constraint sorties_d_immobilisations_deduits check (deduits_du_cumul_repris is null or deduits_du_cumul_repris >= 0),
  -- SORTIE2-Q1 (B) : le taux retenu de l'article 151 septies, les deux termes ensemble ou aucun ; plus que rien et au plus le tout ;
  -- le dénominateur au plus celui du taux partiel avant réduction, deux fois 36 000 € en centimes (BOI-BIC-PVMV-40-10-10-30, § 70).
  constraint sorties_d_immobilisations_exoneration check (
    (exoneration_numerateur is null) = (exoneration_denominateur is null)
    and (exoneration_numerateur is null or (exoneration_numerateur > 0 and exoneration_denominateur > 0
      and exoneration_numerateur <= exoneration_denominateur and exoneration_denominateur <= 7200000)))
);
create index sorties_d_immobilisations_dossier on public.sorties_d_immobilisations (dossier_id, date_sortie);
alter table public.sorties_d_immobilisations enable row level security;
comment on table public.sorties_d_immobilisations is
  'Conception 63 : la sortie d''un bien du registre (cession, mise au rebut, reprise dans le patrimoine privé), une par bien, saisie par le cabinet. La plus ou moins-value se calcule (src/lib/sortieDImmobilisation.ts), elle ne se range pas. Figée par la validation de l''exercice de sa date.';
comment on column public.sorties_d_immobilisations.prix is
  'Le prix de cession net des frais de cession ; la valeur vénale au jour d''un retrait dans le patrimoine privé ; ce que rapporte une mise au rebut (0 sinon).';
comment on column public.sorties_d_immobilisations.base_deductible is
  'La base amortissable fiscalement admise d''un véhicule dont l''amortissement est limité (CGI art. 39, 4) ; nulle sans limitation.';
comment on column public.sorties_d_immobilisations.annees_sous_bareme is
  'Les années où le barème kilométrique a couvert l''amortissement du bien (BOI-BNC-BASE-40-60-40-20, § 530) : réputé déduit (conception 63, H3).';
comment on column public.sorties_d_immobilisations.deduits_du_cumul_repris is
  'La part déduite du cumul repris (EXP58-Q5) quand l''amortissement était limité, mixte ou sous le barème ; nulle sinon.';
comment on column public.sorties_d_immobilisations.exoneration_numerateur is
  'SORTIE2-Q1 (B) : l''exonération de l''article 151 septies retenue par le cabinet, son taux (exoneration_numerateur / exoneration_denominateur : 1/1 totale, sinon partielle) ; nulle, non retenue. La même pour toutes les sorties d''un exercice : la 2035 l''applique à ses plus-values nettes.';

create policy sorties_d_immobilisations_cabinet on public.sorties_d_immobilisations
  for all to authenticated using (public.admin_du_dossier(dossier_id)) with check (public.admin_du_dossier(dossier_id));

-- ══ 2. La garde ══
create function public.garder_sorties_d_immobilisations() returns trigger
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
    if v_frontiere is not null and old.date_sortie <= v_frontiere then
      if tg_op = 'DELETE' then
        raise exception '% : la sortie de ce bien ne se retire plus.',
          public.exercice_fige(old.dossier_id, extract(year from old.date_sortie)::integer) using errcode = '23514';
      end if;
      raise exception '% : la sortie de ce bien ne change plus.',
        public.exercice_fige(old.dossier_id, extract(year from old.date_sortie)::integer) using errcode = '23514';
    end if;
    if tg_op = 'DELETE' then
      return old;
    end if;
    if new.dossier_id is distinct from old.dossier_id or new.immobilisation_id is distinct from old.immobilisation_id then
      raise exception 'Une sortie ne change ni de dossier ni de bien : retirez-la, puis saisissez celle de l''autre bien.' using errcode = '23514';
    end if;
  end if;
  perform pg_advisory_xact_lock_shared(public.cle_validation(new.dossier_id));
  v_frontiere := public.frontiere_validation(new.dossier_id);
  if v_frontiere is not null and new.date_sortie <= v_frontiere then
    raise exception '% : un bien n''y sort plus du registre.',
      public.exercice_fige(new.dossier_id, extract(year from new.date_sortie)::integer) using errcode = '23514';
  end if;
  select i.dossier_id, i.date_acquisition, i.cumul_repris, i.cumul_repris_au, i.nature_id into v_bien
    from public.immobilisations i where i.id = new.immobilisation_id;
  if not found or v_bien.dossier_id is distinct from new.dossier_id then
    raise exception 'Ce bien n''est pas au registre de ce dossier.' using errcode = '23514';
  end if;
  -- Sans nature, l'écriture de la sortie n'a pas de compte, et `biens_sortis_figes` fige la nature d'un bien sorti : le cabinet la
  -- choisit d'abord (les mêmes mots à l'écran, `REFUS_DE_LA_GARDE_DES_SORTIES.sansNature`).
  if v_bien.nature_id is null then
    raise exception 'Choisissez la nature de ce bien avant de le sortir du registre : c''est elle qui donne les comptes de l''écriture de sa sortie.' using errcode = '23514';
  end if;
  if new.date_sortie < v_bien.date_acquisition then
    raise exception 'La sortie précède l''acquisition du bien.' using errcode = '23514';
  end if;
  if v_bien.cumul_repris_au is not null and new.date_sortie <= v_bien.cumul_repris_au then
    raise exception 'La sortie n''est pas après le cumul repris du bien : il serait sorti avant la reprise du dossier.' using errcode = '23514';
  end if;
  if new.deduits_du_cumul_repris is not null and (v_bien.cumul_repris is null or new.deduits_du_cumul_repris > v_bien.cumul_repris) then
    raise exception 'La part déduite d''un cumul repris va de zéro au cumul repris du bien.' using errcode = '23514';
  end if;
  if exists (select 1 from unnest(new.annees_sous_bareme) as a(annee)
              where a.annee < extract(year from v_bien.date_acquisition) or a.annee > extract(year from new.date_sortie))
     or (select count(*) <> count(distinct a.annee) from unnest(new.annees_sous_bareme) as a(annee)) then
    raise exception 'Les années sous le barème vont de l''acquisition à la sortie du bien, chacune une fois.' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' then
    new.modifiee_le := now();
  end if;
  return new;
end;
$$;
create trigger sorties_d_immobilisations_garde before insert or update or delete on public.sorties_d_immobilisations
  for each row execute function public.garder_sorties_d_immobilisations();
revoke execute on function public.garder_sorties_d_immobilisations() from public, anon, authenticated;
comment on function public.garder_sorties_d_immobilisations() is
  'Conception 63 : une sortie d''un exercice validé ne se pose, ne change ni ne se retire ; le bien est du dossier de la sortie et a une nature ; la sortie suit son acquisition et son cumul repris ; ni le dossier ni le bien ne changent.';

-- ══ 3. La double authentification exigée, si elle est déjà en base ══
do $deux_facteurs$
begin
  if to_regprocedure('public.deux_facteurs_satisfaits()') is not null then
    execute 'create policy deux_facteurs on public.sorties_d_immobilisations as restrictive for all to authenticated '
      || 'using ((select public.deux_facteurs_satisfaits())) with check ((select public.deux_facteurs_satisfaits()))';
  end if;
end
$deux_facteurs$;

-- ══ 4. La porte d'accès devant les gardes (acces_avant_les_gardes, en production depuis le 15/11/2026), EN CLAIR ══
-- La garde est `security definer` et tire avant l'expression WITH CHECK de la policy : sans la porte, elle répondrait (un refus
-- qui dit la frontière, le bien) à un appelant que la policy refuse. La première des déclencheurs BEFORE : ils tirent dans l'ordre
-- de leurs noms, et `_acces_avant_les_gardes` précède `sorties_d_immobilisations_garde`. L'essai : accesAvantLesGardes.sql.
create trigger _acces_avant_les_gardes before insert or update on public.sorties_d_immobilisations
  for each row execute function public.acces_avant_les_gardes();
