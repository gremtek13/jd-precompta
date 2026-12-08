-- RETOUR DE 20261208052854_achats_regles_par_le_releve (ACHREG-Q2 (B), la préparée 38) — À COLLER (le mot qui retire la fonction
-- retient l'outil), et seulement sur l'accord du cabinet : il retire la fonction `achats_regles_par_le_releve` et rien d'autre ;
-- aucune ligne n'est touchée. Ce qu'il rend : la base d'avant, où le client « Achats » ne sait pas si le relevé a réglé une
-- facture. Baisser d'abord `ACHATS_REGLES_PAR_LE_RELEVE_PREVUS` (src/lib/achatsReglesParLeReleve.ts) : « Mes achats » cesse de
-- l'appeler, et l'onglet Accès de le dire.

do $garde$
begin
  if to_regprocedure('public.achats_regles_par_le_releve(uuid)') is null then
    raise exception 'retour_achats_regles_par_le_releve : la migration achats_regles_par_le_releve n''est pas en base.';
  end if;
end
$garde$;

drop function public.achats_regles_par_le_releve(uuid);
