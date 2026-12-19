-- LE RETOUR DE LA MIGRATION n° 59, `cotisations_a_la_validation` (en production depuis le 19/12/2026 par l'outil, 329 :
-- supabase/schema/20261219160713_cotisations_a_la_validation.sql ; le drapeau se rebaisse d'abord, l'application en ligne).
-- À COLLER, sur l'accord du cabinet (le mot qui retire retient l'outil) : il retire le filet de la validation et sa fonction, rien
-- d'autre — ni table, ni colonne, ni donnée. Ce qu'il rend : la base d'avant, où seul l'écran (les préalables
-- `cotisations-sans-ecriture` et `cotisations-rapprochement-refuse`) retient la validation d'une échéance rapprochée dont l'écriture
-- n'est pas à jour ; l'écran se rend avec lui (`COTISATIONS_A_LA_VALIDATION_PREVUES` baissé, la tolérance de deux centimes
-- d'hier). Aucun exercice validé ne change : le filet n'écrit rien. Aucune barre oblique inverse.

do $garde$
begin
  if to_regprocedure('public.garder_cotisations_a_la_validation()') is null
     or not exists (select 1 from pg_trigger where tgrelid = 'public.exercices_valides'::regclass
                     and tgname = 'exercices_valides_releves_des_cotisations') then
    raise exception 'La migration cotisations_a_la_validation n''est pas en base : rien à retirer.';
  end if;
end
$garde$;

drop trigger exercices_valides_releves_des_cotisations on public.exercices_valides;
drop function public.garder_cotisations_a_la_validation();

do $fin$
begin
  if to_regprocedure('public.garder_cotisations_a_la_validation()') is not null
     or exists (select 1 from pg_trigger where tgrelid = 'public.exercices_valides'::regclass
                 and tgname = 'exercices_valides_releves_des_cotisations') then
    raise exception 'Garde de fin : le filet des cotisations est encore en base.';
  end if;
end
$fin$;
