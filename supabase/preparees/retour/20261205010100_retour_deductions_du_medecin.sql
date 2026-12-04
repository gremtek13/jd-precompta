-- RETOUR DE 20261205010000_deductions_du_medecin (conception 67, MEDS2) — À COLLER, et seulement sur l'accord du cabinet : il
-- DÉTRUIT la table des données des déductions du médecin (sa policy, ses déclencheurs, sa restrictive si elle y est) et la
-- fonction de sa garde. Ce qu'il rend : la base d'avant, où rien ne garde les conditions des cases DF, DG et DH. Il se refuse tant
-- qu'une ligne existe : les relever (un SELECT), les retirer une à une par l'écran (la ligne d'une année validée ne se retire pas :
-- ce retour ne se joue alors pas), puis le coller. Baisser d'abord `DEDUCTIONS_DU_MEDECIN_PREVUES`
-- (src/lib/deductionsDuMedecinEnBase.ts).

do $garde$
begin
  if to_regclass('public.deductions_du_medecin') is null then
    raise exception 'retour_deductions_du_medecin : la migration deductions_du_medecin n''est pas en base.';
  end if;
  if exists (select 1 from public.deductions_du_medecin) then
    raise exception 'retour_deductions_du_medecin : des données des déductions du médecin existent ; les relever et les retirer d''abord.';
  end if;
end
$garde$;

drop table public.deductions_du_medecin;
drop function public.garder_deductions_du_medecin();
