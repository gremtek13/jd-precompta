-- RETOUR DE 20261204220000_sorties_d_immobilisations (conception 63) — À COLLER, et seulement sur l'accord du cabinet : il
-- DÉTRUIT la table des sorties (sa policy, ses déclencheurs, sa restrictive si elle y est) et la fonction de sa garde. Ce qu'il
-- rend : la base d'avant, où rien ne sort un bien du registre. Il se refuse tant qu'une sortie existe : les relever (un SELECT),
-- les retirer une à une par l'écran (une sortie d'un exercice validé ne se retire pas : ce retour ne se joue alors pas), puis le
-- coller. Baisser d'abord `SORTIE_D_IMMOBILISATION_PREVUE` (src/lib/sortieDImmobilisationEnBase.ts).
--
-- Il se refuse aussi tant qu'une préparée qui s'appuie sur la table est en base (06/12/2026) : `ecritures_des_sorties` (n° 30),
-- `sorties_a_la_validation` (n° 33) et `biens_sortis_figes` (n° 34) lisent `sorties_d_immobilisations` dans le corps de leurs
-- fonctions, que la table retirée laisserait en place, chacune levant à son premier appel (la garde des biens à toute écriture
-- d'un bien, le filet à toute validation). Leurs retours se jouent d'abord, à rebours de la chaîne : 34, 33, puis 30. Et la
-- préparée 65 (`part_professionnelle_des_biens`, conception 71) les lit dans sa garde et pose sur elles sa garde inverse
-- (MIXTE3-Q2 (A), 22/12/2026) : son retour d'abord, avant tous (65, 34, 33, puis 30). Et la préparée 73
-- (`acquisition_avant_les_parts_des_biens`, MIXTE5-Q1 (A), 24/12/2026), qui reprend cette garde : son retour avant celui de la 65
-- (73, 65, 34, 33, puis 30). Et la préparée 142 (`bien_repris_apres_la_validation`, BIENREPRIS2-Q1 (B), 28/12/2026), qui remplace
-- l'écriture d'une sortie et son filet, et les fait lire un cumul repris d'un bien oublié à la reprise : son retour d'abord (142,
-- 73, 65, 34, 33, puis 30).

do $garde$
declare
  v_reste text;
begin
  if to_regclass('public.sorties_d_immobilisations') is null then
    raise exception 'retour_sorties_d_immobilisations : la migration sorties_d_immobilisations n''est pas en base.';
  end if;
  -- Une fonction de chacune suffit à la dire en base ; toutes sont nommées, une préparée retirée à moitié comprise.
  select string_agg(distinct x.migration, ', ' order by x.migration) into v_reste
    from (values
      ('biens_sortis_figes', 'public.garder_bien_sorti_valide()'),
      ('biens_sortis_figes', 'public.garder_bien_sorti()'),
      ('sorties_a_la_validation', 'public.garder_sorties_a_la_validation()'),
      ('ecritures_des_sorties', 'public.ecrire_sortie_d_immobilisation(uuid, jsonb)'),
      ('ecritures_des_sorties', 'public.garder_sortie_citee_par_une_ecriture()'),
      ('ecritures_des_sorties', 'public.garder_lignes_de_la_sortie()'),
      ('part_professionnelle_des_biens', 'public.garder_parts_professionnelles_des_biens()'),
      ('part_professionnelle_des_biens', 'public.garder_vehicules_au_reel_hors_des_parts_des_biens()'),
      ('part_professionnelle_des_biens', 'public.garder_sorties_d_immobilisations_hors_des_parts_des_biens()'),
      ('acquisition_avant_les_parts_des_biens', 'public.garder_acquisition_avant_les_parts_des_biens()'),
      ('bien_repris_apres_la_validation', 'public.cumul_repris_apres_la_validation(uuid, date)')) as x(migration, fonction)
   where to_regprocedure(x.fonction) is not null;
  if v_reste is not null then
    raise exception 'retour_sorties_d_immobilisations : une migration qui lit les sorties est encore en base (%) ; jouer d''abord son retour, à rebours de la chaîne (142, 73, 65, 34, 33, puis 30).', v_reste;
  end if;
  if exists (select 1 from public.sorties_d_immobilisations) then
    raise exception 'retour_sorties_d_immobilisations : des sorties existent ; les relever et les retirer d''abord.';
  end if;
end
$garde$;

drop table public.sorties_d_immobilisations;
drop function public.garder_sorties_d_immobilisations();
