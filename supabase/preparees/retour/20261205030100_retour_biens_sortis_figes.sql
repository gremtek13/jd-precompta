-- LE RETOUR DE LA MIGRATION n° 34, `biens_sortis_figes` (supabase/preparees/20261205030000_biens_sortis_figes.sql).
-- À COLLER, sur l'accord du cabinet (le mot qui retire retient l'outil) : il retire les deux déclencheurs des biens sortis et leurs
-- fonctions, rien d'autre — ni table, ni colonne, ni donnée. Ce qu'il rend : la base d'avant, où seul l'écran (`refusDuBienSorti`)
-- retient un bien sorti changé ou retiré, et où `garder_bien_valide` ne fige que le bien qui porte une écriture validée. Il se joue
-- AVANT le retour de la n° 26, qu'il ne touche pas. Aucune barre oblique inverse.
--
-- Retirer la seule règle (b), si le cabinet répond autrement que (A) à SORTIE5-Q3 : les deux instructions de son temps, seules
-- (la garde de tête ne s'y joue pas) ; (a), la règle de la validation, reste.

do $garde$
begin
  if to_regprocedure('public.garder_bien_sorti_valide()') is null or to_regprocedure('public.garder_bien_sorti()') is null
     or not exists (select 1 from pg_trigger where tgrelid = 'public.immobilisations'::regclass
                     and tgname = 'immobilisations_sortie_figee_par_la_validation')
     or not exists (select 1 from pg_trigger where tgrelid = 'public.immobilisations'::regclass
                     and tgname = 'immobilisations_tient_sa_sortie') then
    raise exception 'La migration biens_sortis_figes n''est pas en base : rien à retirer.';
  end if;
end
$garde$;

-- (b) la recommandation de SORTIE5-Q3
drop trigger immobilisations_tient_sa_sortie on public.immobilisations;
drop function public.garder_bien_sorti();
-- (a) la règle de la validation
drop trigger immobilisations_sortie_figee_par_la_validation on public.immobilisations;
drop function public.garder_bien_sorti_valide();

do $fin$
begin
  if to_regprocedure('public.garder_bien_sorti_valide()') is not null or to_regprocedure('public.garder_bien_sorti()') is not null
     or exists (select 1 from pg_trigger where tgrelid = 'public.immobilisations'::regclass
                 and tgname in ('immobilisations_sortie_figee_par_la_validation', 'immobilisations_tient_sa_sortie')) then
    raise exception 'Garde de fin : un déclencheur des biens sortis est encore en base.';
  end if;
end
$fin$;
