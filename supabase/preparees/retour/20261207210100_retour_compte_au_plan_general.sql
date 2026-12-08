-- RETOUR DE 20261208052821_compte_au_plan_general (PCG3-Q4 (A), la préparée 37) — À COLLER (le mot qui retire la contrainte
-- retient l'outil), et seulement sur l'accord du cabinet : il retire la contrainte `ecritures_brouillon_compte_au_plan_general`
-- et rien d'autre ; aucune ligne n'est touchée. Ce qu'il rend : la base d'avant, où le compte d'une ligne du brouillon ne se
-- juge pas (un compte saisi l'est toujours là où il entre, plus strictement). Baisser d'abord `COMPTE_AU_PLAN_GENERAL_EN_BASE_PREVU`
-- (src/lib/compteAuPlanGeneral.ts) : la restauration cesse alors de refuser d'avance ce que la base ne refuse plus.

do $garde$
begin
  if not exists (select 1 from pg_constraint c where c.conrelid = to_regclass('public.ecritures_brouillon')
                   and c.conname = 'ecritures_brouillon_compte_au_plan_general') then
    raise exception 'retour_compte_au_plan_general : la migration compte_au_plan_general n''est pas en base.';
  end if;
end
$garde$;

alter table public.ecritures_brouillon drop constraint ecritures_brouillon_compte_au_plan_general;
