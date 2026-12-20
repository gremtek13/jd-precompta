-- RETOUR DE 20261220161700_recettes_d_avant_la_reprise (SORTIE151-Q1 (A), la préparée n° 68) — À COLLER, et seulement sur l'accord
-- du cabinet : il DÉTRUIT la table des recettes d'avant la reprise (sa policy, sa garde, sa porte, sa restrictive si elle y est) et
-- la fonction de sa garde. Ce qu'il rend : la base d'avant, où l'exonération de l'article 151 septies d'une sortie ne lit que les
-- 2035 validées, et se tait pour un dossier repris. Il se refuse tant qu'une ligne existe : les relever (un SELECT), les retirer une
-- à une par l'écran (une ligne dont les deux exercices qui la lisent sont validés ne se retire pas : ce retour ne se joue alors
-- pas), puis le coller. Baisser d'abord `RECETTES_D_AVANT_LA_REPRISE_PREVUES` (src/lib/recettesDAvantLaReprise.ts).

do $garde$
begin
  if to_regclass('public.recettes_d_avant_la_reprise') is null then
    raise exception 'retour_recettes_d_avant_la_reprise : la migration recettes_d_avant_la_reprise n''est pas en base.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.garder_recettes_d_avant_la_reprise()')) is distinct from '57e19e8b3c8b3a70a5c3491a4b3679ee' then
    raise exception 'retour_recettes_d_avant_la_reprise : la garde en base n''est plus celle que la migration a posée : relire le retour contre la base.';
  end if;
  if exists (select 1 from public.recettes_d_avant_la_reprise) then
    raise exception 'retour_recettes_d_avant_la_reprise : des recettes d''avant la reprise existent ; les relever et les retirer d''abord.';
  end if;
end
$garde$;

drop table public.recettes_d_avant_la_reprise;
drop function public.garder_recettes_d_avant_la_reprise();
