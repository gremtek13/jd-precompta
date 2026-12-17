-- LE SEMIS FICTIF DE LA RÉPLIQUE MÈRE (brouillon) — SUR UNE RÉPLIQUE SEULEMENT, par le super-utilisateur.
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email) values
  ('bd6bd047-0ef0-4c9d-a319-1b642aaf2162', 'chef@replique.example.test'),
  ('797fe440-df8d-4b8e-828b-d148927bfd60', 'client@replique.example.test'),
  ('83dfdfdd-8d8a-4cb6-a791-8443e60e1d3b', 'autre-client@replique.example.test'),
  ('3e3b0000-0000-4000-8000-000000000001', 'membre@replique.example.test');
insert into cabinets (id, nom) values ('cab10000-0000-4000-8000-000000000001', 'Cabinet fictif de la réplique');
insert into options_des_cabinets (cabinet_id, module, ouverte)
  select 'cab10000-0000-4000-8000-000000000001', m, true
    from unnest(array['tenue', 'facturation', 'facture_electronique', 'assurance_maladie', 'espace_client', 'assistant',
                      'honoraires', 'connexion_bancaire']) m;
insert into super_admins (user_id) values ('bd6bd047-0ef0-4c9d-a319-1b642aaf2162');
insert into cabinet_admins (user_id, cabinet_id, role, email) values
  ('bd6bd047-0ef0-4c9d-a319-1b642aaf2162', 'cab10000-0000-4000-8000-000000000001', 'comptable_en_chef', 'chef@replique.example.test'),
  ('3e3b0000-0000-4000-8000-000000000001', 'cab10000-0000-4000-8000-000000000001', 'comptable', 'membre@replique.example.test');
-- Corrigé le 14/12/2026 (agent c10) : les QUATRE dossiers de l'ancien semis, que les essais et le leurre nomment —
-- `test`, celui du client, d0551e20-…-0003 et d0551e20-…-0004 (outils/leurre/detecteur.sql ; deuxFacteurs.sql pose son
-- second cabinet sur le quatrième) —, et UN accès au client d'essai (la production en porte deux : le second se sème par
-- outils/leurre/semis/second_acces.sql, qui buterait sur la clé (user_id, dossier_id) s'il était déjà là). Le brouillon du
-- matin semait d0551e20-…-0001, -0002 et -0003 et ce second accès : exercicesDuDossier (contrôle 99, « 6 dossiers, 21924
-- dates » pour cinq attendus) et deuxFacteurs (23503 sur memberships_dossier_id_fkey, le quatrième absent) tombaient seuls.
insert into dossiers (id, nom, code_email, cabinet_id, statut_tva, article_exoneration, code_naf) values
  ('001c7ed7-c23b-4590-901e-693489f8af24', 'test', 'test', 'cab10000-0000-4000-8000-000000000001', 'exonere', 'cgi_261_4_1', '86.90D'),
  ('ac538d93-7da3-4403-bca6-2d7836810a6f', 'Dossier du client', 'dossier-du-client', 'cab10000-0000-4000-8000-000000000001', null, null, '86.90D'),
  ('d0551e20-0000-4000-8000-000000000003', 'Bac à sable trois', 'bac-a-sable-trois', 'cab10000-0000-4000-8000-000000000001', null, null, null),
  ('d0551e20-0000-4000-8000-000000000004', 'Bac à sable quatre', 'bac-a-sable-quatre', 'cab10000-0000-4000-8000-000000000001', null, null, null);
insert into memberships (user_id, dossier_id, role, email) values
  ('797fe440-df8d-4b8e-828b-d148927bfd60', 'ac538d93-7da3-4403-bca6-2d7836810a6f', 'client', 'client@replique.example.test'),
  ('83dfdfdd-8d8a-4cb6-a791-8443e60e1d3b', '001c7ed7-c23b-4590-901e-693489f8af24', 'client', 'autre-client@replique.example.test');
-- La case « Dossier » (B6a) : vraie sur les accès d'avant la migration, comme elle l'a posée (sans déclencheur ni trace).
set local session_replication_role = replica;
update memberships set droit_dossier = true;
set local session_replication_role = origin;
insert into dossier_assignations (dossier_id, user_id) values
  ('001c7ed7-c23b-4590-901e-693489f8af24', '3e3b0000-0000-4000-8000-000000000001');
insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, date_piece, montant_ttc, tiers) values
  ('91ece000-0000-4000-8000-000000000001', '001c7ed7-c23b-4590-901e-693489f8af24', '001c7ed7-c23b-4590-901e-693489f8af24/vente-1.pdf', 'vente-1.pdf', 'vente', 'a_valider', '2026-01-20', 120, 'PATIENT FICTIF'),
  ('91ece000-0000-4000-8000-000000000003', '001c7ed7-c23b-4590-901e-693489f8af24', '001c7ed7-c23b-4590-901e-693489f8af24/achat-1.pdf', 'achat-1.pdf', 'achat', 'a_valider', '2026-02-09', 18, 'FOURNISSEUR FICTIF'),
  ('91ece000-0000-4000-8000-000000000002', 'ac538d93-7da3-4403-bca6-2d7836810a6f', 'ac538d93-7da3-4403-bca6-2d7836810a6f/achat-1.pdf', 'achat-1.pdf', 'achat', 'a_valider', '2026-01-12', 42, 'FOURNISSEUR FICTIF'),
  ('91ece000-0000-4000-8000-000000000004', 'ac538d93-7da3-4403-bca6-2d7836810a6f', 'ac538d93-7da3-4403-bca6-2d7836810a6f/vente-1.pdf', 'vente-1.pdf', 'vente', 'a_valider', '2026-01-14', 60, 'PATIENT FICTIF');
-- Les référentiels que le contrôle 2 de rls.sql tolère (sa mutation M2 en exige quatre non vides) : un taux et une nature
-- commune, fictifs ; la production en porte (une base rebâtie n'a aucune nature commune, REPBASE-Q1).
insert into taux_change_bce (date, devise, taux) values ('2026-01-02', 'USD', 1.0350);
insert into natures_immobilisation (dossier_id, libelle, duree_annees_defaut, ordre, compte_immobilisation)
  values (null, 'Matériel fictif de la réplique', 5, 1, '218300');
-- Et une nature commune au 215400 : la production en porte une (relue le 15/12/2026), que le script de « Démonstration »
-- exige — le banc du leurre colle ce dossier sur chaque copie (outils/leurre/banc.py, depuis le 17/12/2026).
insert into natures_immobilisation (dossier_id, libelle, duree_annees_defaut, ordre, compte_immobilisation)
  values (null, 'Matériel fictif au 215400', 5, 2, '215400');
insert into storage.objects (bucket_id, name, owner_id)
  select 'pieces', p.storage_path, null from pieces p where p.id::text like '91ece000-%';
commit;
select 'semis', (select count(*) from auth.users), (select count(*) from dossiers), (select count(*) from memberships),
  (select count(*) from pieces), (select count(*) from storage.objects);
