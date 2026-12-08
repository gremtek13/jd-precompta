-- RETOUR DE 20261208090000_natures_de_recette_et_seuils_propres (TVA4-Q1 (A), TVA3-Q1 (A), la préparée 39) — À COLLER, et
-- seulement sur l'accord du cabinet : il DÉTRUIT les deux tables (la case « profession à seuils propres » et les natures de recette
-- pour la franchise : leurs policies, leurs déclencheurs, leur index, leurs restrictives si elles y sont) et les fonctions de leurs
-- deux gardes. Ce qu'il rend : la base d'avant, où le point de franchise juge tout dossier aux seuils généraux de l'art. 293 B, I,
-- toutes ses recettes comptées. Il se refuse tant qu'une case ou une nature existe : les relever (un SELECT), les retirer une à
-- une par l'écran, puis le coller. Baisser d'abord `NATURES_ET_SEUILS_PROPRES_PREVUS` (src/lib/franchiseParNature.ts).

do $garde$
begin
  if to_regclass('public.professions_a_seuils_propres') is null or to_regclass('public.natures_de_recette_pour_la_franchise') is null then
    raise exception 'retour_natures_de_recette_et_seuils_propres : la migration natures_de_recette_et_seuils_propres n''est pas en base.';
  end if;
  if exists (select 1 from public.professions_a_seuils_propres) or exists (select 1 from public.natures_de_recette_pour_la_franchise) then
    raise exception 'retour_natures_de_recette_et_seuils_propres : des cases ou des natures de recette sont posées ; les relever et les retirer d''abord.';
  end if;
end
$garde$;

drop table public.natures_de_recette_pour_la_franchise;
drop table public.professions_a_seuils_propres;
drop function public.garder_natures_de_recette_pour_la_franchise();
drop function public.garder_professions_a_seuils_propres();
