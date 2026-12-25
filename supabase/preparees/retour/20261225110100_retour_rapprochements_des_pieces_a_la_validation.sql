-- LE RETOUR DE LA MIGRATION PRÉPARÉE n° 75, `rapprochements_des_pieces_a_la_validation` (VALID-RAPP-Q1).
-- À COLLER, sur l'accord du cabinet (le mot qui retire retient l'outil) : il retire le filet de la validation et sa fonction, rien
-- d'autre — ni table, ni colonne, ni donnée. Ce qu'il rend : la base d'avant, où seul l'écran (les préalables `ecritures-a-generer`
-- et `desynchronisees`) retient la validation d'un exercice dont un mouvement rapproché d'une pièce n'a pas sa ligne de banque.
-- Aucun exercice validé ne change : le filet n'écrit rien. Aucune barre oblique inverse.

do $garde$
begin
  if to_regprocedure('public.garder_rapprochements_des_pieces_a_la_validation()') is null
     or not exists (select 1 from pg_trigger where tgrelid = 'public.exercices_valides'::regclass
                     and tgname = 'exercices_valides_releves_des_pieces') then
    raise exception 'La migration rapprochements_des_pieces_a_la_validation n''est pas en base : rien à retirer.';
  end if;
end
$garde$;

drop trigger exercices_valides_releves_des_pieces on public.exercices_valides;
drop function public.garder_rapprochements_des_pieces_a_la_validation();

do $fin$
begin
  if to_regprocedure('public.garder_rapprochements_des_pieces_a_la_validation()') is not null
     or exists (select 1 from pg_trigger where tgrelid = 'public.exercices_valides'::regclass
                 and tgname = 'exercices_valides_releves_des_pieces') then
    raise exception 'Garde de fin : le filet des rapprochements est encore en base.';
  end if;
end
$fin$;
