-- RETOUR DE 20261220100000_part_professionnelle_des_biens (conception 71, la préparée 65) — À COLLER, et seulement sur l'accord du
-- cabinet : il DÉTRUIT la table des parts professionnelles des biens (sa policy, ses déclencheurs, sa restrictive si elle y est), la
-- fonction de sa garde, et les deux gardes inverses posées sur `vehicules_au_reel` et `sorties_d_immobilisations` (leurs
-- déclencheurs et leurs fonctions). Ce qu'il rend : la base d'avant, où seul un véhicule aux frais réels porte une part
-- professionnelle. Il se refuse tant qu'une ligne existe : les relever
-- (un SELECT ; la sauvegarde d'un dossier les porte), les retirer par l'écran (la ligne d'une année validée ne se retire pas : ce
-- retour ne se joue alors pas), puis le coller. Baisser d'abord `PART_PROFESSIONNELLE_DES_BIENS_PREVUE`
-- (src/lib/partProfessionnelleDesBiens.ts) : la 2035 ne lit plus les parts, et la table sort du plan de sauvegarde. La préparée 73
-- (`acquisition_avant_les_parts_des_biens`, MIXTE5-Q1 (A)) lit cette table et reprend la garde des parts : tant qu'elle est en base,
-- ce retour se refuse — jouer le sien d'abord.

do $garde$
begin
  if to_regprocedure('public.garder_acquisition_avant_les_parts_des_biens()') is not null then
    raise exception 'retour_part_professionnelle_des_biens : la migration acquisition_avant_les_parts_des_biens (la préparée 73) est en base, qui lit cette table : jouer d''abord son retour.';
  end if;
  if to_regclass('public.parts_professionnelles_des_biens') is null then
    raise exception 'retour_part_professionnelle_des_biens : la migration part_professionnelle_des_biens n''est pas en base.';
  end if;
  if exists (select 1 from public.parts_professionnelles_des_biens) then
    raise exception 'retour_part_professionnelle_des_biens : des parts professionnelles de biens existent ; les relever et les retirer d''abord.';
  end if;
end
$garde$;

drop trigger sorties_d_immobilisations_hors_des_parts_des_biens on public.sorties_d_immobilisations;
drop function public.garder_sorties_d_immobilisations_hors_des_parts_des_biens();
drop trigger vehicules_au_reel_hors_des_parts_des_biens on public.vehicules_au_reel;
drop function public.garder_vehicules_au_reel_hors_des_parts_des_biens();
drop table public.parts_professionnelles_des_biens;
drop function public.garder_parts_professionnelles_des_biens();
