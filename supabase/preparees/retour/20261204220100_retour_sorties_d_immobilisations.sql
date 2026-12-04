-- RETOUR DE 20261204220000_sorties_d_immobilisations (conception 63) — À COLLER, et seulement sur l'accord du cabinet : il
-- DÉTRUIT la table des sorties (sa policy, ses déclencheurs, sa restrictive si elle y est) et la fonction de sa garde. Ce qu'il
-- rend : la base d'avant, où rien ne sort un bien du registre. Il se refuse tant qu'une sortie existe : les relever (un SELECT),
-- les retirer une à une par l'écran (une sortie d'un exercice validé ne se retire pas : ce retour ne se joue alors pas), puis le
-- coller. Baisser d'abord `SORTIE_D_IMMOBILISATION_PREVUE` (src/lib/sortieDImmobilisationEnBase.ts).

do $garde$
begin
  if to_regclass('public.sorties_d_immobilisations') is null then
    raise exception 'retour_sorties_d_immobilisations : la migration sorties_d_immobilisations n''est pas en base.';
  end if;
  if exists (select 1 from public.sorties_d_immobilisations) then
    raise exception 'retour_sorties_d_immobilisations : des sorties existent ; les relever et les retirer d''abord.';
  end if;
end
$garde$;

drop table public.sorties_d_immobilisations;
drop function public.garder_sorties_d_immobilisations();
