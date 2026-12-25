-- LE RETOUR DE LA MIGRATION n° 75, `rapprochements_des_pieces_a_la_validation` (VALID-RAPP-Q1 ; préparée sous `20261225110000` ;
-- en production depuis le 25/12/2026, par l'outil, 337 : supabase/schema/20261225111411_rapprochements_des_pieces_a_la_validation.sql).
-- Il se joue AVANT celui de la 76 (`banque_propre_des_pieces`, 336) : sans la 76, le filet retiendrait la validation d'un dossier
-- à deux comptes sans que rien ne puisse écrire la ligne qui manque.
-- À COLLER, sur l'accord du cabinet (le mot qui retire retient l'outil) : il retire le filet de la validation et sa fonction, rien
-- d'autre — ni table, ni colonne, ni donnée. Ce qu'il rend : la base d'avant, où seul l'écran (les préalables `ecritures-a-generer`
-- et `desynchronisees`) retient la validation d'un exercice dont un mouvement rapproché d'une pièce n'a pas sa ligne de banque.
-- Aucun exercice validé ne change : le filet n'écrit rien. Aucune barre oblique inverse.

do $garde$
begin
  -- LE DÉLAI D'ATTENTE D'UN VERROU, POSÉ EN PREMIER (la règle des n° 58 et 60) : le retrait du déclencheur prend
  -- `exercices_valides` en ACCESS EXCLUSIVE (mesuré sur une copie le 25/12/2026), que chaque écran du dossier lit. Sous un verrou
  -- qu'on ne lui cède pas, il échoue entier au bout de trois secondes au lieu de faire attendre les lectures derrière lui.
  perform set_config('lock_timeout', '3s', true);
  if to_regprocedure('public.garder_rapprochements_des_pieces_a_la_validation()') is null
     or not exists (select 1 from pg_trigger where tgrelid = 'public.exercices_valides'::regclass
                     and tgname = 'exercices_valides_releves_des_pieces') then
    raise exception 'La migration rapprochements_des_pieces_a_la_validation n''est pas en base : rien à retirer.';
  end if;
  -- La n° 131 (`paiement_de_la_dette_reprise`, BIENREPRIS-Q1) reprend ce filet et pose la fonction que son second jugement
  -- suppose : son retour se joue d'abord, qui rend le filet au corps de la 75 et retire la fonction.
  if to_regprocedure('public.ecrire_paiement_de_la_dette_reprise(uuid, jsonb)') is not null then
    raise exception 'Le retour de rapprochements_des_pieces_a_la_validation ne se joue pas : la n° 131 (paiement_de_la_dette_reprise) reprend son filet ; jouer son retour d''abord.';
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
