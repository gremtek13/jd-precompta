-- COMPLÉMENT DU SEMIS FICTIF DE LA RÉPLIQUE (15/12/2026) — SUR UNE RÉPLIQUE SEULEMENT, par le super-utilisateur, base `mere`,
-- APRÈS semis_replique.sql (et son correctif c10) et les migrations jusqu'à 324. Hors du dépôt, comme semis_replique.sql.
--
-- Ce qu'il sème, par les FONCTIONS de l'application sous la session du chef (super-administrateur), à la forme que la production
-- porte dans les mêmes dossiers (relevée le 15/12/2026 en lecture seule : comptes et drapeaux, aucune valeur) : aucun dossier
-- basculé, des factures VALIDÉES (aucune source de la vente), aucune transmission, aucun encaissement, aucun accès « Ventes ».
-- Datées de 1998 : avant les factures que les essais créent (la chronologie d'une série) et avant 1999, l'année que la mutation
-- M5ter de rls.sql facture. Une facture validée dans `test` (le semis du journal de rls.sql la désigne), deux
-- dans le dossier du client (cinq essais la cherchent : abandonTransmission, encaissementsFactures, statutsFacturesRecus,
-- transmissionsEncaissements, transmissionsFactures). Plus, pour restauration.sql, le texte lu d'une pièce de `test`.
-- Tout est FICTIF ; rien n'est recopié de la production.
\set ON_ERROR_STOP on
begin;
select set_config('request.jwt.claims', json_build_object('sub', 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162', 'role', 'authenticated')::text, true);
set local role authenticated;
select 'test', e.numero from public.enregistrer_facture('001c7ed7-c23b-4590-901e-693489f8af24', null,
  '{"tiers_nom":"CLIENT FICTIF DE TEST","date_emission":"1998-11-04","nature_operation":"services","montant_ht":100,"montant_tva":0,"montant_ttc":100,"mentions_legales":"Exonération de TVA, art. 261, 4, 1° du CGI."}'::jsonb,
  '[{"designation":"Prestation fictive","quantite":1,"prix_unitaire_ht":100,"taux_tva":0}]'::jsonb, true) e;
select 'client', e.numero from public.enregistrer_facture('ac538d93-7da3-4403-bca6-2d7836810a6f', null,
  '{"tiers_nom":"CLIENT FICTIF UN","date_emission":"1998-11-03","nature_operation":"services","montant_ht":50,"montant_tva":10,"montant_ttc":60}'::jsonb,
  '[{"designation":"Prestation fictive","quantite":1,"prix_unitaire_ht":50,"taux_tva":20}]'::jsonb, true) e;
select 'client', e.numero from public.enregistrer_facture('ac538d93-7da3-4403-bca6-2d7836810a6f', null,
  '{"tiers_nom":"CLIENT FICTIF DEUX","date_emission":"1998-11-05","nature_operation":"services","montant_ht":80,"montant_tva":16,"montant_ttc":96}'::jsonb,
  '[{"designation":"Prestation fictive","quantite":2,"prix_unitaire_ht":40,"taux_tva":20}]'::jsonb, true) e;
reset role;
-- Le texte lu de la vente de `test` (son empreinte, colonne générée, se recalcule à la restauration).
insert into public.piece_textes_ocr (piece_id, dossier_id, texte)
  values ('91ece000-0000-4000-8000-000000000001', '001c7ed7-c23b-4590-901e-693489f8af24', 'NOTE D''HONORAIRES FICTIVE 120,00 EUR');
commit;
select 'semis des factures', (select count(*) from factures_emises where statut = 'validee'),
  (select count(*) from dossiers where ventes_par_les_factures), (select count(*) from piece_textes_ocr);
