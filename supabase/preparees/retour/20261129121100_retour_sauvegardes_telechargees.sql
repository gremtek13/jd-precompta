-- RETOUR DE `sauvegardes_telechargees` (SAUVQ1-Q1 ; supabase/schema/20261129140356_sauvegardes_telechargees.sql, en production
-- depuis le 29/11/2026, 269). À jouer
-- seulement si la migration doit être défaite, APRÈS avoir baissé `SAUVEGARDES_TELECHARGEES_PREVUES` (l'écran attesterait dans
-- une table absente). CE QU'IL DÉTRUIT : la table et toutes ses lignes — la date, l'auteur et le nombre de lignes de chaque
-- sauvegarde téléchargée ; la confirmation d'une suppression ne rappelle plus que la sauvegarde de l'onglet ouvert. Il retire une
-- table : À COLLER, avec l'accord du cabinet. Ni barre oblique inverse, ni retour chariot.
do $garde$
begin
  if to_regclass('public.sauvegardes_telechargees') is null then
    raise exception 'La migration sauvegardes_telechargees n''est pas en base : rien à défaire.';
  end if;
end
$garde$;

drop function public.attester_sauvegarde_telechargee(uuid, integer);
drop table public.sauvegardes_telechargees;

do $fin$
begin
  if to_regclass('public.sauvegardes_telechargees') is not null
     or to_regprocedure('public.attester_sauvegarde_telechargee(uuid, integer)') is not null then
    raise exception 'Le retour de sauvegardes_telechargees n''a pas tout défait.';
  end if;
end
$fin$;
