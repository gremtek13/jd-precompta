-- LE RETOUR DE LA MIGRATION n° 33, `sorties_a_la_validation` (supabase/preparees/20261205020000_sorties_a_la_validation.sql).
-- À COLLER, sur l'accord du cabinet (le mot qui retire retient l'outil) : il retire le filet de la validation et sa fonction, rien
-- d'autre — ni table, ni colonne, ni donnée. Ce qu'il rend : la base d'avant, où seul l'écran (le préalable `sorties-a-ecrire`)
-- retient la validation d'une sortie sans son écriture à jour. Aucun exercice validé ne change : le filet n'écrit rien. Il se joue
-- AVANT les retours des n° 30 et 26, qu'il ne touche pas. Aucune barre oblique inverse.

do $garde$
begin
  if to_regprocedure('public.garder_sorties_a_la_validation()') is null
     or not exists (select 1 from pg_trigger where tgrelid = 'public.exercices_valides'::regclass
                     and tgname = 'exercices_valides_sorties_ecrites') then
    raise exception 'La migration sorties_a_la_validation n''est pas en base : rien à retirer.';
  end if;
  -- La préparée 142 (BIENREPRIS2-Q1 (B)) remplace ce filet : son retour d'abord, qui rend le corps d'hier.
  if to_regprocedure('public.cumul_repris_apres_la_validation(uuid, date)') is not null then
    raise exception 'La migration bien_repris_apres_la_validation (n° 142) est encore en base : elle remplace ce filet ; jouer d''abord son retour.';
  end if;
end
$garde$;

drop trigger exercices_valides_sorties_ecrites on public.exercices_valides;
drop function public.garder_sorties_a_la_validation();

do $fin$
begin
  if to_regprocedure('public.garder_sorties_a_la_validation()') is not null
     or exists (select 1 from pg_trigger where tgrelid = 'public.exercices_valides'::regclass
                 and tgname = 'exercices_valides_sorties_ecrites') then
    raise exception 'Garde de fin : le filet des sorties est encore en base.';
  end if;
end
$fin$;
