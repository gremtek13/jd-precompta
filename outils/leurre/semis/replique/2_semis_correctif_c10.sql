-- CORRECTIF DU SEMIS SUR UNE COPIE DÉJÀ SEMÉE PAR LE BROUILLON DU 14/12/2026 (agent c10) — SUR UNE COPIE SEULEMENT, par le
-- super-utilisateur, base `mere`. Ramène la copie à ce que sème semis_replique.sql corrigé : les quatre dossiers (`test`, le
-- client, d0551e20-…-0003 et -0004) et un seul accès au client d'essai. Le second accès et sa ligne de trace partent sans
-- déclencheur (comme s'ils n'avaient jamais été posés) ; aucune ligne ne cite les dossiers -0001 et -0002 (relevé au
-- catalogue : seulement leurs lignes de `dossiers`) ; le quatrième se pose comme le semis le pose. Éprouvé sur la copie c10 :
-- exercicesDuDossier 70/70 et deuxFacteurs 43 vérifications, 0 en faute, seuls (banc des préparées, n° 18 et 20).
\set ON_ERROR_STOP on
begin;
set local session_replication_role = replica;
delete from trace_des_droits
 where acces_id in (select id from memberships where user_id = '797fe440-df8d-4b8e-828b-d148927bfd60'
                      and dossier_id = 'd0551e20-0000-4000-8000-000000000003');
delete from memberships where user_id = '797fe440-df8d-4b8e-828b-d148927bfd60'
   and dossier_id = 'd0551e20-0000-4000-8000-000000000003';
delete from dossiers where id in ('d0551e20-0000-4000-8000-000000000001', 'd0551e20-0000-4000-8000-000000000002');
set local session_replication_role = origin;
insert into dossiers (id, nom, code_email, cabinet_id) values
  ('d0551e20-0000-4000-8000-000000000004', 'Bac à sable quatre', 'bac-a-sable-quatre', 'cab10000-0000-4000-8000-000000000001');
commit;
select 'apres', (select count(*) from dossiers), (select count(*) from memberships), (select count(*) from trace_des_droits);
