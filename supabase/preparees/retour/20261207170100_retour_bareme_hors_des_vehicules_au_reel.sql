-- RETOUR DE 20261207170000_bareme_hors_des_vehicules_au_reel (conception 65, VEHPLAF-Q7 (A)) — À COLLER, et seulement sur l'accord
-- du cabinet : il DÉTRUIT le déclencheur `vehicules_hors_des_frais_reels` de la table `vehicules` et la fonction de sa garde. Ce
-- qu'il rend : la base d'avant, où des kilomètres au cadre 7 se posent encore sur une année qui porte un véhicule aux frais réels (la
-- préparée 28 seule ne refuse que l'autre sens). Aucune donnée ne se perd. Baisser d'abord `VEHICULES_AU_REEL_PREVUS`
-- (src/lib/vehiculesAuReelEnBase.ts), qui ne se lève qu'elle appliquée.

do $garde$
begin
  if to_regprocedure('public.garder_bareme_hors_des_vehicules_au_reel()') is null then
    raise exception 'retour_bareme_hors_des_vehicules_au_reel : la migration bareme_hors_des_vehicules_au_reel n''est pas en base.';
  end if;
end
$garde$;

drop trigger vehicules_hors_des_frais_reels on public.vehicules;
drop function public.garder_bareme_hors_des_vehicules_au_reel();
