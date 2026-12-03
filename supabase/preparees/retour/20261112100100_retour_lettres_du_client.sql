-- RETOUR DE LM6 (`lettres_du_client`, en production depuis le 03/12/2026, version 20261203161241) — À COLLER (il porte un
-- `drop`). Il retire la seule fonction que la migration crée ; rien d'autre n'a changé, rien ne se perd : la fonction ne fait
-- que lire. Avant lui, baisser `DRAPEAU_DES_LETTRES_DU_CLIENT` (src/lib/lettresDuClient.ts) et déployer : un écran levé lirait une fonction absente, et le
-- dirait (« illisible »), sans rien croire.
do $garde$
begin
  if to_regprocedure('public.lettres_de_mission_du_client(uuid)') is null then
    raise exception 'Les lettres de mission du client ne sont pas en base : rien à retirer.';
  end if;
end
$garde$;

drop function public.lettres_de_mission_du_client(uuid);
