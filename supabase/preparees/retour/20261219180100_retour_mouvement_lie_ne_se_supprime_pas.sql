-- LE RETOUR DE LA MIGRATION n° 62, `mouvement_lie_ne_se_supprime_pas` (en production depuis le 20/12/2026, collée par le
-- cabinet, 332 : supabase/schema/20261220133000_mouvement_lie_ne_se_supprime_pas.sql).
-- À COLLER, sur l'accord du cabinet (le mot qui retire retient l'outil) : il retire la garde de la suppression d'un mouvement lié et
-- sa fonction, rien d'autre — ni table, ni colonne, ni donnée. Ce qu'il rend : la base d'avant, où un mouvement rapproché ou classé
-- d'un exercice ouvert se supprime par l'API (ses écritures du brouillon perdant leur lien, ses parts et son association partant en
-- cascade ; aucun écran ne le fait). Aucun mouvement ne change : la garde n'écrit rien. Indépendant de la 61 : il ne touche ni à sa
-- garde ni à sa fonction. Aucune barre oblique inverse.

do $garde$
begin
  if to_regprocedure('public.garder_suppression_d_un_mouvement_lie()') is null
     or not exists (select 1 from pg_trigger where tgrelid = 'public.lignes_bancaires'::regclass
                     and tgname = 'lignes_bancaires_liees_ne_se_suppriment_pas') then
    raise exception 'La migration mouvement_lie_ne_se_supprime_pas n''est pas en base : rien à retirer.';
  end if;
end
$garde$;

drop trigger lignes_bancaires_liees_ne_se_suppriment_pas on public.lignes_bancaires;
drop function public.garder_suppression_d_un_mouvement_lie();

do $fin$
begin
  if to_regprocedure('public.garder_suppression_d_un_mouvement_lie()') is not null
     or exists (select 1 from pg_trigger where tgrelid = 'public.lignes_bancaires'::regclass
                 and tgname = 'lignes_bancaires_liees_ne_se_suppriment_pas') then
    raise exception 'Garde de fin : la garde de la suppression d''un mouvement lié est encore en base.';
  end if;
end
$fin$;
