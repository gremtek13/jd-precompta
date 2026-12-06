-- LE SECOND ACCÈS DU CLIENT D'ESSAI, POUR droitsAcces.sql (outils/leurre/banc.py, famille « second_acces » ; SUR UNE
-- RÉPLIQUE SEULEMENT, par le super-utilisateur) : la production en porte deux, la réplique un. Le second, sur le dossier
-- fictif que la réplique tient à la place du troisième dossier d'essai, sans aucun droit. La base qu'il rend est celle que
-- les sessions précédentes semaient à la main (comparée table par table le 29/10/2026 : identique). Données FICTIVES.
--
-- La case « Dossier » (B6a, `case_dossier_de_l_acces`, 296) : la production porte ce second accès depuis avant elle, et la
-- migration l'a posée VRAIE sur chaque accès d'alors (la colonne ajoutée vraie, son défaut passé à faux : aucun déclencheur,
-- aucune ligne de trace). Semé APRÈS elle, il naîtrait sans, comme un accès neuf, et droitsAcces.sql buterait sur sa garde
-- (23514) là où la production passe : ses contrôles 16, 18, 51 et 56, qui lui donnent « Banque » (mesuré le 06/12/2026 sur
-- une copie de réplique à 296 : 4 en faute semé après, 115 sur 115 semé avant puis la migration). Sur une base qui la porte,
-- la case se pose donc comme la migration l'a posée — déclencheurs coupés, sans trace ; sans elle, rien ne change.
\set ON_ERROR_STOP on
begin;
insert into memberships (user_id, dossier_id, role, email)
values ('797fe440-df8d-4b8e-828b-d148927bfd60', 'd0551e20-0000-4000-8000-000000000003', 'client', 'client@replique.example.test');
select exists (select 1 from pg_attribute a where a.attrelid = 'public.memberships'::regclass and a.attname = 'droit_dossier'
  and not a.attisdropped) as avec_la_case_dossier \gset
\if :avec_la_case_dossier
set local session_replication_role = replica;
update memberships set droit_dossier = true
 where user_id = '797fe440-df8d-4b8e-828b-d148927bfd60' and dossier_id = 'd0551e20-0000-4000-8000-000000000003';
set local session_replication_role = origin;
\endif
select 'second accès', count(*) from memberships where user_id = '797fe440-df8d-4b8e-828b-d148927bfd60';
commit;
