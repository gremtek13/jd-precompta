-- RETOUR DE 20261207200000_categories_couvertes_par_les_2_pourcent (conception 67, MEDS3, MEDS1-Q9 (A)) — À COLLER, et seulement
-- sur l'accord du cabinet : il DÉTRUIT la table des catégories marquées « couvert par les 2 % » (sa policy, ses déclencheurs, son
-- index, sa restrictive si elle y est) et la fonction de sa garde. Ce qu'il rend : la base d'avant, où rien ne dit quelles
-- catégories rangent les frais que couvrent les 2 %. Il se refuse tant qu'une marque existe : les relever (un SELECT), les retirer
-- une à une par l'écran, puis le coller. Baisser d'abord `CATEGORIES_COUVERTES_PREVUES` (src/lib/categoriesCouvertesEnBase.ts).

do $garde$
begin
  if to_regclass('public.categories_couvertes_par_les_2_pourcent') is null then
    raise exception 'retour_categories_couvertes_par_les_2_pourcent : la migration categories_couvertes_par_les_2_pourcent n''est pas en base.';
  end if;
  if exists (select 1 from public.categories_couvertes_par_les_2_pourcent) then
    raise exception 'retour_categories_couvertes_par_les_2_pourcent : des catégories sont marquées « couvert par les 2 %% » ; les relever et retirer leur marque d''abord.';
  end if;
end
$garde$;

drop table public.categories_couvertes_par_les_2_pourcent;
drop function public.garder_categories_couvertes_par_les_2_pourcent();
