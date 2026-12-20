-- RETOUR DE 20261204232800_vehicules_au_reel (conception 65) — À COLLER, et seulement sur l'accord du cabinet : il DÉTRUIT la
-- table des véhicules aux frais réels (sa policy, ses déclencheurs, sa restrictive si elle y est) et la fonction de sa garde. Ce
-- qu'il rend : la base d'avant, où seul le barème kilométrique tient un véhicule. Il se refuse tant qu'une ligne existe : les
-- relever (un SELECT), les retirer une à une par l'écran (la ligne d'une année validée ne se retire pas : ce retour ne se joue
-- alors pas), puis le coller. Baisser d'abord `VEHICULES_AU_REEL_PREVUS` (src/lib/vehiculesAuReelEnBase.ts) ; le retour de la
-- préparée 35 (`bareme_hors_des_vehicules_au_reel`), qui lit cette table, se joue avant lui.

do $garde$
begin
  if to_regclass('public.vehicules_au_reel') is null then
    raise exception 'retour_vehicules_au_reel : la migration vehicules_au_reel n''est pas en base.';
  end if;
  -- La préparée 35 (`bareme_hors_des_vehicules_au_reel`, VEHPLAF-Q7 (A)) lit cette table dans sa garde du cadre 7 : son retour
  -- d'abord, à rebours (35, puis 28).
  if to_regprocedure('public.garder_bareme_hors_des_vehicules_au_reel()') is not null then
    raise exception 'retour_vehicules_au_reel : une migration qui lit les véhicules aux frais réels est encore en base (bareme_hors_des_vehicules_au_reel) ; jouer d''abord son retour, à rebours (35, puis 28).';
  end if;
  -- La préparée 65 (`part_professionnelle_des_biens`, conception 71) lit cette table dans sa garde et pose sur elle sa garde
  -- inverse : son retour d'abord, à rebours (65, puis 28).
  if to_regprocedure('public.garder_parts_professionnelles_des_biens()') is not null
     or to_regprocedure('public.garder_vehicules_au_reel_hors_des_parts_des_biens()') is not null then
    raise exception 'retour_vehicules_au_reel : une migration qui lit les véhicules aux frais réels est encore en base (part_professionnelle_des_biens) ; jouer d''abord son retour, à rebours (65, puis 28).';
  end if;
  if exists (select 1 from public.vehicules_au_reel) then
    raise exception 'retour_vehicules_au_reel : des véhicules aux frais réels existent ; les relever et les retirer d''abord.';
  end if;
end
$garde$;

drop table public.vehicules_au_reel;
drop function public.garder_vehicules_au_reel();
