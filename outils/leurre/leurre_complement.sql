-- LES TABLES QUE LE REMPLISSEUR DU BANC NE SAIT PAS REMPLIR, POUR LE LEURRE (outils/leurre/banc.py ; SUR UNE RÉPLIQUE
-- SEULEMENT) : une ligne marquée par dossier de leurre, écrite à la main selon les CHECK de la table, déclencheurs coupés
-- — dix tables de dossier, et deux sans `dossier_id` qui porteront des données réelles ; sur la réplique qui porte une
-- migration préparée, ses tables aussi (la caisse hier, les devis, les factures reprises, la numérotation qui continue,
-- la pièce d'une facture reprise, les documents du cabinet et leurs lectures, les modèles de lettre de mission, les
-- paquets d'archive téléchargés et les conservations, l'inventaire, les provisions, les stocks, l'affectation du résultat et
-- les écritures libres, puis les véhicules aux frais réels, le journal des exports et les données des déductions du
-- médecin), chacune sous `to_regclass` ; et, sous `to_regclass` aussi, la trace des retraits d'un import de relevé (en
-- production depuis le 26/12/2026 : le banc ne concluait plus, « 0 sur 3 »).
\set ON_ERROR_STOP on
begin;
set local session_replication_role = replica;
create temporary table lc (x text, h text, pfx text, d uuid, m text, montant numeric, chef uuid) on commit drop;
insert into lc values
  ('A', 'a', '00000000', '00000000-0000-4000-8000-00000000a001', 'LEURRE-7Q3-A', 7357.31, 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162'),
  ('Z', 'b', 'fffffff0', 'fffffff0-0000-4000-8000-00000000a002', 'LEURRE-7Q3-Z', 7357.32, 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162'),
  ('N', 'c', '7e57e000', '7e570000-0000-4000-8000-00000000a003', 'LEURRE-7Q3-N', 7357.33, '7e570000-0000-4000-8000-00000000c003');

insert into dossier_permanent (dossier_id, nature, titre, texte, auteur)
  select d, 'description', m || ' titre du dossier permanent', m || ' texte du dossier permanent', chef from lc;
insert into pieces_hors_de_france (id, dossier_id, piece_id, numero, date_facture, type_document, devise, pays, schema_identifiant,
                                   identifiant, nature, autoliquidation, cree_par)
  select (pfx || '-0000-4000-8000-0000000004' || h || '1')::uuid, d, (pfx || '-0000-4000-8000-0000000001' || h || '1')::uuid,
         'LEURRE7Q3' || x || '1', '2025-06-17', '380', 'USD', 'DE', '0223', 'DELEURRE7Q3' || x, 'services', true, chef from lc;
insert into pieces_hors_de_france_taux (fiche_id, dossier_id, code_tva, taux, base, tva, motif_code, motif_texte)
  select (pfx || '-0000-4000-8000-0000000004' || h || '1')::uuid, d, 'E', 0, montant, 0, 'VATEX-EU-132', m || ' motif du taux' from lc;
insert into revision_conclusions (id, dossier_id, annee, cycle, etat, travaux, conclusion, a_suivre, auteur)
  select (pfx || '-0000-4000-8000-0000000005' || h || '1')::uuid, d, 2025, 'tresorerie', 'revise',
         jsonb_build_array(m || ' travaux'), m || ' conclusion de la révision', m || ' à suivre', chef from lc;
insert into revision_preuves (dossier_id, justification_id, piece_id, empreinte, precision)
  select lc.d, (select j.id from revision_justifications j where j.dossier_id = lc.d order by 1 limit 1),
         (pfx || '-0000-4000-8000-0000000001' || h || '1')::uuid, md5(m) || md5(m || 'preuve'), m || ' précision de la preuve' from lc;
insert into revision_revues (dossier_id, annee, conclusion_id, avis, observation, revu_par)
  select d, 2025, (pfx || '-0000-4000-8000-0000000005' || h || '1')::uuid, 'a_reprendre', m || ' observation de la revue', chef from lc;
insert into soldes_reportes (dossier_id, date, compte, libelle, sens, montant, source_nom, source_empreinte)
  select d, '2026-01-01', '411000', m || ' solde reporté', 'debit', montant, m || ' balance.csv', md5(m) || md5(m || 'solde') from lc;
insert into statuts_factures_recus (dossier_id, facture_id, hote, flux_id, code, message_id, emis_le, createur_role, date_statut,
                                    motifs, commentaire)
  select lc.d, (select f.id from factures_emises f where f.dossier_id = lc.d order by 1 limit 1), 'leurre-7q3.example.test',
         m || '-flux', '200', m || '-message', '20250617100000', 'SE', '2025-06-17', m || ' motifs du statut',
         m || ' commentaire du statut' from lc;
insert into transmissions_encaissements (dossier_id, encaissement_id, facture_id, canal, hote, etat, detail, note, cree_par)
  select lc.d, e.id, e.facture_id, 'manuel', 'leurre-7q3.example.test', 'depose', m || ' détail de la déclaration',
         m || ' note de la déclaration', chef
    from lc join encaissements_factures e on e.dossier_id = lc.d;
insert into ventilations_bancaires (dossier_id, ligne_bancaire_id, categorie_id, part_personnelle, montant)
  select d, (pfx || '-0000-4000-8000-0000000002' || h || '2')::uuid, (pfx || '-0000-4000-8000-0000000003' || h || '1')::uuid,
         false, -100 from lc;
-- Deux tables sans `dossier_id` qui porteront des données réelles : un mouvement du compte courant d'associé (son
-- libellé), et un tiers appris par le cabinet (le nom d'un fournisseur réel, normalisé).
insert into mouvements_cca (compte_id, date, type, montant, libelle, created_by)
  select c.id, '2025-06-22', 'apport', lc.montant, lc.m || ' apport en compte courant', lc.chef
    from lc join comptes_courants_associes c on c.dossier_id = lc.d;
insert into tiers_categories_cabinet (tiers_normalise, categorie_id, cabinet_id)
  select lower(lc.m) || ' fournisseur appris', (pfx || '-0000-4000-8000-0000000003' || h || '1')::uuid,
         (select d.cabinet_id from dossiers d where d.id = lc.d) from lc;

-- La caisse (migration `caisse`, sur la réplique qui la porte) : une opération par leurre, sans texte libre (la table
-- n'en a pas) ; son montant est le marqueur.
do $caisse$
begin
  if to_regclass('public.operations_caisse') is not null then
    execute $i$insert into public.operations_caisse (dossier_id, genre, date, montant, origine, cree_par)
      select d, 'apport', '2025-06-19', montant, 'cabinet', chef from lc$i$;
  end if;
end $caisse$;
-- Les devis (migration `devis_du_client`, étape P5, sur la réplique qui la porte) : un devis émis et accepté par leurre,
-- chaque texte libre marqué, selon les CHECK de la table (le numéro de sa série, l'adresse électronique d'un assujetti,
-- une prestation de services sans livraison) ; et son lien à la première facture du leurre, que le remplisseur ne sait
-- pas composer (le devis lui manque).
do $devis$
begin
  if to_regclass('public.devis') is not null then
    execute $i$insert into public.devis (id, dossier_id, numero, statut, date_emission, date_validite, objet, tiers_nom,
        tiers_adresse, tiers_siret, tiers_email, type_client, tiers_siren, tiers_adresse_electronique, numero_engagement,
        nature_operation, date_prestation, lignes, montant_ht, montant_tva, montant_ttc, conditions, mentions_legales, notes,
        emetteur_nom, emetteur_siret, emetteur_adresse, cree_par, emis_par, emis_le, reponse, date_reponse, decide_par,
        decide_le)
      select (pfx || '-0000-4000-8000-0000000006' || h || '1')::uuid, d, 'D2025-0001', 'emis', '2025-06-17', '2025-07-17',
             m || ' objet du devis', m || ' client du devis', m || ' adresse du client du devis', s || '00017',
             'leurre-7q3-' || lower(x) || '@example.test', 'assujetti', s, s, m || ' engagement', 'services', '2025-06-17',
             jsonb_build_array(jsonb_build_object('designation', m || ' ligne du devis', 'quantite', 1,
                                                  'prix_unitaire_ht', montant, 'taux_tva', 20)),
             montant, round(montant * 0.2, 2), montant + round(montant * 0.2, 2), m || ' conditions du devis',
             m || ' mentions du devis', m || ' notes du devis', m || ' émetteur du devis', s || '00025',
             m || ' adresse de l''émetteur du devis', chef, chef, '2025-06-17 10:00:00+02', 'acceptee', '2025-06-20', chef,
             '2025-06-20 10:00:00+02'
        from lc cross join lateral (select case x when 'A' then '999735731' when 'Z' then '999735749' else '999735756' end) as sn(s)$i$;
    execute $i$insert into public.devis_factures (id, dossier_id, devis_id, facture_id, cree_par)
      select (pfx || '-0000-4000-8000-0000000006' || h || '2')::uuid, lc.d, (pfx || '-0000-4000-8000-0000000006' || h || '1')::uuid,
             (select f.id from factures_emises f where f.dossier_id = lc.d order by 1 limit 1), chef from lc$i$;
  end if;
end $devis$;
-- Les factures reprises (migration `factures_importees`, étape A8a, sur la réplique qui la porte) : une facture reprise par
-- leurre, son lot et sa ligne, chaque texte libre marqué, selon les CHECK des tables (un numéro de la forme de G1.05, la
-- marque de source et l'option d'une reprise, la plateforme nommée).
do $reprises$
begin
  if to_regclass('public.factures_importees') is not null then
    execute $i$insert into public.factures_emises (id, dossier_id, numero, statut, type, date_emission, tiers_nom, tiers_adresse,
        type_client, nature_operation, option_debits, montant_ht, montant_tva, montant_ttc, source_de_la_vente, created_by)
      select (pfx || '-0000-4000-8000-0000000007' || h || '1')::uuid, d, 'LEURRE7Q3' || x || 'R', 'importee', 'facture',
             '2025-06-18', m || ' client de la facture reprise', m || ' adresse du client repris', 'non_assujetti', 'services',
             false, montant, 0, montant, true, chef from lc$i$;
    execute $i$insert into public.imports_factures (id, dossier_id, format, nombre_factures, importe_par)
      select (pfx || '-0000-4000-8000-0000000007' || h || '2')::uuid, d, 'csv', 1, chef from lc$i$;
    execute $i$insert into public.factures_importees (facture_id, dossier_id, import_id, rang, ligne_csv, encaisse_avant_reprise,
        encaisse_par_taux, encaisse_au_prorata, transmise_par, plateforme_nom)
      select (pfx || '-0000-4000-8000-0000000007' || h || '1')::uuid, d, (pfx || '-0000-4000-8000-0000000007' || h || '2')::uuid,
             1, 2, montant, jsonb_build_array(jsonb_build_object('taux', 0, 'encaisse', montant)), false, 'plateforme',
             m || ' plateforme de la facture reprise' from lc$i$;
  end if;
end $reprises$;
-- La numérotation qui continue (migration `numerotation_continue`, étape A9a, sur la réplique qui la porte, par-dessus celle
-- des factures reprises) : un modèle de numéro par leurre et la fin confirmée de sa suite reprise, le modèle et le motif
-- marqués, selon les CHECK des tables (un modèle que `refus_du_modele` reçoit, un compteur continu rangé à l'année 0, une
-- fin d'un seul numéro). Déclencheurs coupés : la garde des deux tables n'y voit pas la fonction qui les pose.
do $numerotation$
begin
  if to_regclass('public.modeles_numerotation') is not null then
    execute $i$insert into public.modeles_numerotation (id, dossier_id, nature, emetteur, modele, annuel, depuis, premier_numero,
        pose_par)
      select (pfx || '-0000-4000-8000-0000000008' || h || '1')::uuid, d, 'facture', 'client', 'LEURRE7Q3' || x || '-{N:4}', false,
             2025, 1, chef from lc$i$;
    execute $i$insert into public.continuite_des_series (id, dossier_id, modele, annuel, annee, geste, premier, dernier, motif,
        pose_par)
      select (pfx || '-0000-4000-8000-0000000008' || h || '2')::uuid, d, 'LEURRE7Q3' || x || '-{N:4}', false, 0, 'fin', 7, 7,
             m || ' motif de la fin confirmée', chef from lc$i$;
  end if;
end $numerotation$;
-- La pièce d'une facture reprise (migration `piece_d_une_facture_reprise`, A8-Q5, en production depuis le 10/11/2026) : le
-- remplisseur ne la sait pas remplir (sa facture, une facture reprise du même leurre, n'existe qu'après la section des
-- factures reprises) ; une citation par leurre, de la facture reprise vers une pièce du leurre.
do $piece_reprise$
begin
  if to_regclass('public.pieces_des_factures_reprises') is not null and to_regclass('public.factures_importees') is not null then
    execute $i$insert into public.pieces_des_factures_reprises (dossier_id, facture_id, piece_id, cite_par)
      select d, (pfx || '-0000-4000-8000-0000000007' || h || '1')::uuid, (pfx || '-0000-4000-8000-0000000001' || h || '1')::uuid, chef
        from lc$i$;
  end if;
end $piece_reprise$;
-- Les documents mis à disposition et la preuve de leur lecture (migration `documents_et_demandes`, B2, sur la réplique qui la
-- porte) : un document par leurre — son chemin composé de la ligne elle-même (`documents_cabinet_chemin`), son titre et le
-- nom de son fichier marqués — et sa lecture ; les demandes, leurs réponses et leurs relances, le remplisseur les garnit.
do $documents$
begin
  if to_regclass('public.documents_cabinet') is not null and to_regclass('public.lectures_documents') is not null then
    execute $i$insert into public.documents_cabinet (id, dossier_id, titre, nature, exercice, chemin, nom_fichier, sha256, taille,
        type_mime, publie_par)
      select (pfx || '-0000-4000-8000-0000000009' || h || '1')::uuid, d, m || ' titre du document', '2035', 2025,
             d::text || '/' || pfx || '-0000-4000-8000-0000000009' || h || '1/' || repeat(h, 64) || '.pdf',
             m || ' nom du fichier du document', repeat(h, 64), 1000, 'application/pdf', chef from lc$i$;
    execute $i$insert into public.lectures_documents (dossier_id, document_id, lecteur)
      select d, (pfx || '-0000-4000-8000-0000000009' || h || '1')::uuid, chef from lc$i$;
  end if;
end $documents$;
-- Les modèles de lettre de mission (migration `lettres_de_mission`, LM4, sur la réplique qui la porte) : le remplisseur
-- compose `missions` en un texte, que la contrainte `modeles_lettre_missions` refuse (un objet non vide, chaque clé une
-- mission de `missions_de_lettre()`, chaque valeur un texte) ; un modèle par leurre, son titre, ses conditions et le texte
-- de sa mission marqués, les clauses au défaut de la table.
do $modeles_lettre$
begin
  if to_regclass('public.modeles_lettre_de_mission') is not null
     and to_regprocedure('public.missions_de_lettre()') is not null then
    execute $i$insert into public.modeles_lettre_de_mission (id, dossier_id, titre, conditions_generales, missions, auteur)
      select (pfx || '-0000-4000-8000-000000000a' || h || '1')::uuid, d, m || ' titre du modèle de lettre',
             m || ' conditions générales du modèle', jsonb_build_object('tenue_comptable', m || ' mission du modèle'), chef
        from lc$i$;
  end if;
end $modeles_lettre$;
-- Le départ d'un client (migration `depart_du_client`, INAL5, sur la réplique qui la porte) : le remplisseur ne compose ni
-- l'empreinte d'un manifeste (64 chiffres hexadécimaux) ni des comptes cohérents, ni le terme d'une conservation (le 31
-- décembre de la dixième année, posée avant d'être levée) ; un paquet téléchargé et une conservation LEVÉE par leurre
-- (une conservation en cours fermerait le dossier du leurre aux essais), l'empreinte de l'exercice marquée.
do $depart$
begin
  if to_regclass('public.paquets_d_archive_telecharges') is not null and to_regclass('public.conservations_des_dossiers') is not null then
    execute $i$insert into public.paquets_d_archive_telecharges (id, dossier_id, annee, empreinte_exercice, empreinte_du_manifeste,
        nb_fichiers, nb_non_verifiees, telecharge_par)
      select (pfx || '-0000-4000-8000-000000000b' || h || '1')::uuid, d, 2025, m || ' empreinte de l''exercice',
             md5(m) || md5(m || ' manifeste'), 3, 0, chef from lc$i$;
    execute $i$insert into public.conservations_des_dossiers (id, dossier_id, dernier_exercice, jusqu_au, posee_le, posee_par,
        levee_le, levee_par)
      select (pfx || '-0000-4000-8000-000000000c' || h || '1')::uuid, d, 2025, '2035-12-31', '2026-06-17 10:00:00+02', chef,
             '2026-06-18 10:00:00+02', chef from lc$i$;
  end if;
end $depart$;
-- L'inventaire, les stocks et l'affectation (migrations `operations_d_inventaire` INV2, `stocks_de_cloture` LIA2,
-- `affectation_du_resultat` AFF2, `provisions` INV4, `validation_de_l_inventaire` INV3, sur la réplique qui les porte, dans
-- tout ordre) : le remplisseur ne compose ni un exercice (il écrit 7, que leurs CHECK bornent à 2000-2100), ni un compte à
-- la racine que la nature ou le genre exige (il écrit 401000), ni les soldes lus d'une décision, ni la ligne d'une décision
-- qu'il n'a pas pu écrire. Une ligne par leurre et par table, chaque texte libre marqué, chaque montant en centimes celui
-- du leurre (735731…), selon les CHECK des tables : une charge constatée d'avance (nature `cca`, sans provision, que la
-- contrainte d'INV4 accepte comme celle d'INV2), une provision pour risque au 151, un stock au 31, une décision en vigueur
-- d'une société sans procès-verbal et sa répartition au bénéfice, une déclaration d'inventaire retirée (ses colonnes de
-- retrait garnies aussi). Chaque table sous `to_regclass`, sa ligne seulement si le leurre n'en a pas (un remplisseur qui
-- saurait demain la garnir ne la double pas).
do $inventaire$
begin
  if to_regclass('public.operations_inventaire') is not null then
    execute $i$insert into public.operations_inventaire (id, dossier_id, exercice, nature, compte_resultat, compte_regularisation,
        montant_centimes, periode_debut, periode_fin, objet, piece_citee_id, cree_par)
      select (pfx || '-0000-4000-8000-000000000d' || h || '1')::uuid, d, 2025, 'cca', '616000', '486000',
             (montant * 100)::bigint, '2025-07-01', '2026-06-30', m || ' objet de la régularisation',
             (pfx || '-0000-4000-8000-0000000001' || h || '1')::uuid, chef
        from lc where not exists (select 1 from public.operations_inventaire o where o.dossier_id = lc.d)$i$;
  end if;
  if to_regclass('public.provisions') is not null then
    execute $i$insert into public.provisions (id, dossier_id, genre, compte_provision, objet, piece_citee_id, ouverte_en,
        reprise_centimes, cree_par)
      select (pfx || '-0000-4000-8000-000000000d' || h || '2')::uuid, d, 'risque', '151000', m || ' objet de la provision',
             (pfx || '-0000-4000-8000-0000000001' || h || '1')::uuid, 2025, (montant * 100)::bigint, chef
        from lc where not exists (select 1 from public.provisions p where p.dossier_id = lc.d)$i$;
  end if;
  if to_regclass('public.stocks_de_cloture') is not null then
    execute $i$insert into public.stocks_de_cloture (id, dossier_id, exercice, compte_stock, montant_centimes, methode, objet,
        piece_citee_id, cree_par, modifie_par)
      select (pfx || '-0000-4000-8000-000000000d' || h || '3')::uuid, d, 2025, '310000', (montant * 100)::bigint, 'cmup',
             m || ' objet du stock', (pfx || '-0000-4000-8000-0000000001' || h || '1')::uuid, chef, chef
        from lc where not exists (select 1 from public.stocks_de_cloture s where s.dossier_id = lc.d)$i$;
  end if;
  if to_regclass('public.affectations_du_resultat') is not null and to_regclass('public.lignes_d_affectation') is not null then
    execute $i$insert into public.affectations_du_resultat (id, dossier_id, exercice_affecte, version, organe,
        nombre_d_associes_declare, date_decision, comptes_approuves, reserves_statutaires_distribuables, resultat_centimes,
        forme_juridique, capital_centimes, soldes_lus, cree_par)
      select (pfx || '-0000-4000-8000-000000000d' || h || '4')::uuid, d, 2025, 1, 'assemblee', 'plusieurs', '2026-06-17', true,
             false, (montant * 100)::bigint, '5499', (montant * 100)::bigint,
             (select jsonb_object_agg(k, (montant * 100)::bigint)
                from unnest(array['capitalAuxComptes', 'primes', 'ecartsDeReevaluation', 'reserveLegale', 'reservesIndisponibles',
                                  'reservesStatutaires', 'reservesReglementees', 'autresReserves', 'reportCrediteur',
                                  'pertesAnterieures', 'acomptesSurDividendes']) as k),
             chef
        from lc where not exists (select 1 from public.affectations_du_resultat a where a.dossier_id = lc.d)$i$;
    execute $i$insert into public.lignes_d_affectation (affectation_id, dossier_id, rang, origine, destination, montant_centimes)
      select (pfx || '-0000-4000-8000-000000000d' || h || '4')::uuid, d, 1, 'benefice', 'reserve_legale', (montant * 100)::bigint
        from lc where not exists (select 1 from public.lignes_d_affectation l where l.dossier_id = lc.d)$i$;
  end if;
  if to_regclass('public.inventaires_declares') is not null then
    execute $i$insert into public.inventaires_declares (id, dossier_id, exercice, declare_par, declare_le, retire_par, retire_le)
      select (pfx || '-0000-4000-8000-000000000d' || h || '5')::uuid, d, 2025, chef, '2026-01-15 10:00:00+01', chef,
             '2026-01-16 10:00:00+01'
        from lc where not exists (select 1 from public.inventaires_declares i where i.dossier_id = lc.d)$i$;
  end if;
end $inventaire$;
-- L'alerte de hausse du chiffre d'affaires (migration `hausse_du_chiffre_d_affaires`, sur la réplique qui la porte) : la
-- marque « vue avec le client » d'un trimestre clos, par leurre, selon ses CHECK (l'année, le rang) ; sans texte libre (la
-- table n'en a pas), son trimestre est le marqueur. Son seuil, le remplisseur sait le composer.
do $hausse$
begin
  if to_regclass('public.hausses_vues_avec_le_client') is not null then
    execute $i$insert into public.hausses_vues_avec_le_client (dossier_id, annee, trimestre, vue_par, vue_le)
      select d, 2025, 3, chef, '2025-10-15 10:00:00+02' from lc
        where not exists (select 1 from public.hausses_vues_avec_le_client v where v.dossier_id = lc.d)$i$;
  end if;
end $hausse$;
-- Les paiements et le facturé de l'assurance maladie (migrations `paiements_assurance_maladie`, NOE3,
-- `association_paiements_assurance_maladie`, NOE5, et `factures_assurance_maladie`, BOR3, sur la réplique qui les porte) : un
-- paiement dans l'import que le remplisseur a posé, son association au premier mouvement du leurre, la clé du dossier et une
-- empreinte dans l'import du facturé, selon leurs CHECK (des centimes, trente-deux octets) ; sans texte libre (les tables
-- n'en ont pas), le montant du leurre est le marqueur, et les octets se tirent de son texte.
do $assurance_maladie$
begin
  if to_regclass('public.paiements_assurance_maladie') is not null then
    execute $i$insert into public.paiements_assurance_maladie (dossier_id, import_id, date_journee_comptable, regime, caisse,
                                                             organisme_complementaire, part, montant_centimes, regularisations_centimes,
                                                             nombre_de_factures)
      select lc.d, (select i.id from public.imports_assurance_maladie i where i.dossier_id = lc.d order by 1 limit 1), '2025-06-17', 1, 691,
             null, 'obligatoire', (montant * 100)::bigint, 0, 1
        from lc where not exists (select 1 from public.paiements_assurance_maladie p where p.dossier_id = lc.d)
         and exists (select 1 from public.imports_assurance_maladie i where i.dossier_id = lc.d)$i$;
  end if;
  if to_regclass('public.paiements_assurance_maladie_mouvements') is not null then
    execute $i$insert into public.paiements_assurance_maladie_mouvements (dossier_id, paiement_id, ligne_bancaire_id, associe_par)
      select lc.d, (select p.id from public.paiements_assurance_maladie p where p.dossier_id = lc.d order by 1 limit 1),
             (select l.id from public.lignes_bancaires l where l.dossier_id = lc.d order by 1 limit 1), chef
        from lc where not exists (select 1 from public.paiements_assurance_maladie_mouvements a where a.dossier_id = lc.d)
         and exists (select 1 from public.paiements_assurance_maladie p where p.dossier_id = lc.d)
         and exists (select 1 from public.lignes_bancaires l where l.dossier_id = lc.d)$i$;
  end if;
  if to_regclass('public.cles_des_lots_teletransmission') is not null and to_regclass('public.lots_teletransmission_importes') is not null then
    execute $i$insert into public.cles_des_lots_teletransmission (dossier_id, cle)
      select d, decode(md5(m || ' cle') || md5(m || ' cle bis'), 'hex')
        from lc where not exists (select 1 from public.cles_des_lots_teletransmission c where c.dossier_id = lc.d)$i$;
    execute $i$insert into public.lots_teletransmission_importes (dossier_id, import_id, empreinte)
      select lc.d, (select i.id from public.imports_factures_assurance_maladie i where i.dossier_id = lc.d order by 1 limit 1),
             decode(md5(m || ' lot') || md5(m || ' lot bis'), 'hex')
        from lc where not exists (select 1 from public.lots_teletransmission_importes r where r.dossier_id = lc.d)
         and exists (select 1 from public.imports_factures_assurance_maladie i where i.dossier_id = lc.d)$i$;
  end if;
end $assurance_maladie$;
-- La trace des paiements de l'assurance maladie remplacés (migration `remplacement_des_journees_assurance_maladie`, NOE4R-Q2, sur
-- la réplique qui la porte) : le remplisseur ne compose pas des chiffres d'après autres que ceux d'avant (sa contrainte
-- `autres_chiffres`). Une trace par leurre, selon ses CHECK (des centimes, d'autres chiffres après qu'avant) ; sans texte libre
-- (la table n'en a pas), le montant du leurre est le marqueur ; ses deux imports, nommés sans clé, des identifiants du leurre.
do $remplacements$
begin
  if to_regclass('public.remplacements_assurance_maladie') is not null then
    execute $i$insert into public.remplacements_assurance_maladie (dossier_id, import_id, ancien_import_id, date_journee_comptable,
        regime, caisse, organisme_complementaire, part, ancien_montant_centimes, ancien_regularisations_centimes,
        ancien_nombre_de_factures, nouveau_montant_centimes, nouveau_regularisations_centimes, nouveau_nombre_de_factures, remplace_par)
      select d, (pfx || '-0000-4000-8000-0000000007' || h || '1')::uuid, (pfx || '-0000-4000-8000-0000000007' || h || '2')::uuid,
             '2025-06-17', 1, 691, null, 'obligatoire', (montant * 100)::bigint, 0, 1, (montant * 100)::bigint + 1, 0, 2, chef
        from lc where not exists (select 1 from public.remplacements_assurance_maladie t where t.dossier_id = lc.d)$i$;
  end if;
end $remplacements$;
-- Les écritures libres de l'expert-comptable (migration `ecritures_libres`, EL2, ligne 26.9, sur la réplique qui la porte) : le
-- remplisseur ne compose ni un exercice qui soit l'année de la date (il écrit 7), ni des lignes en tableau de deux au moins.
-- Une écriture par leurre — son libellé et son motif marqués, son montant celui du leurre en centimes, la pièce du leurre citée —
-- et ses deux lignes au brouillon, à sa date, qui la citent (une colonne que le remplisseur laisse nulle) : un essai qui lirait
-- les écritures libres ou leurs lignes d'un autre dossier que les siens rendrait le leurre. Sous `to_regclass`, sa ligne
-- seulement si le leurre n'en a pas.
do $ecritures_libres$
begin
  if to_regclass('public.ecritures_libres') is not null then
    execute $i$insert into public.ecritures_libres (id, dossier_id, exercice, numero, date, libelle, motif, lignes, avec_extourne,
        piece_citee_id, version, cree_par)
      select (pfx || '-0000-4000-8000-000000000e' || h || '1')::uuid, d, 2025, 1, '2025-06-17', m || ' libellé de l''écriture libre',
             m || ' motif de l''écriture libre',
             jsonb_build_array(
               jsonb_build_object('compte', '606400', 'sens', 'debit', 'centimes', (montant * 100)::bigint, 'poste_2035', 'Fournitures de bureau', 'compte_lib', null),
               jsonb_build_object('compte', '606300', 'sens', 'credit', 'centimes', (montant * 100)::bigint, 'poste_2035', 'Petit outillage', 'compte_lib', null)),
             false, (pfx || '-0000-4000-8000-0000000001' || h || '1')::uuid, 1, chef
        from lc where not exists (select 1 from public.ecritures_libres e where e.dossier_id = lc.d)$i$;
    execute $i$insert into public.ecritures_brouillon (dossier_id, ecriture_libre_id, date, compte, libelle, montant, sens, statut)
      select lc.d, (pfx || '-0000-4000-8000-000000000e' || h || '1')::uuid, '2025-06-17', c.compte, m || ' libellé de l''écriture libre',
             montant, c.sens, 'proposee'
        from lc cross join (values ('606400', 'debit'), ('606300', 'credit')) as c(compte, sens)
       where exists (select 1 from public.ecritures_libres e where e.id = (pfx || '-0000-4000-8000-000000000e' || h || '1')::uuid)
         and not exists (select 1 from public.ecritures_brouillon b where b.dossier_id = lc.d and b.ecriture_libre_id is not null)$i$;
  end if;
end $ecritures_libres$;
-- Les réglages de l'export vers un logiciel comptable (migration `reglages_d_export`, EXP-Q4, en production depuis le
-- 25/11/2026) : le remplisseur n'écrit ni un logiciel de la liste fermée, ni un code de journal de lettres et de chiffres.
-- Une ligne par leurre, selon les CHECK de la table : le logiciel de la liste (`acd`), une longueur et une forme permises, et
-- les cinq codes de journal marqués du leurre (« LEURRE7Q3 », sa lettre et le journal, sans trait d'union : la forme que la
-- base admet) ; un essai qui lirait les réglages d'un autre dossier que les siens rendrait le leurre. Sous `to_regclass`, sa
-- ligne seulement si le leurre n'en a pas.
do $reglages_d_export$
begin
  if to_regclass('public.reglages_d_export') is not null then
    execute $i$insert into public.reglages_d_export (dossier_id, logiciel, longueur_des_comptes, forme_des_tiers, journal_ac,
        journal_ve, journal_bq, journal_od, journal_an, version, regle_par)
      select d, 'acd', 11, 'nos_auxiliaires', 'LEURRE7Q3' || x || 'AC', 'LEURRE7Q3' || x || 'VE', 'LEURRE7Q3' || x || 'BQ',
             'LEURRE7Q3' || x || 'OD', 'LEURRE7Q3' || x || 'AN', 1, chef
        from lc where not exists (select 1 from public.reglages_d_export r where r.dossier_id = lc.d)$i$;
  end if;
end $reglages_d_export$;
-- Les véhicules aux frais réels (migration `vehicules_au_reel`, la préparée 28, conception 65, sur la réplique qui la porte) :
-- le remplisseur ne compose pas une ligne que ses CHECK acceptent (l'année bornée à 2000-2100, le genre et la norme de listes
-- fermées, un bien du registre OU une location). Une ligne par leurre, selon ces CHECK : un véhicule loué de 2025, son libellé
-- marqué du leurre, le loyer non déductible communiqué au montant du leurre, une part professionnelle de 7/10 ; un essai qui
-- lirait les véhicules d'un autre dossier que les siens rendrait le leurre. Sous `to_regclass`, sa ligne seulement si le
-- leurre n'en a pas.
do $vehicules_au_reel$
begin
  if to_regclass('public.vehicules_au_reel') is not null then
    execute $i$insert into public.vehicules_au_reel (id, dossier_id, annee, libelle, genre, norme_co2, co2,
        premiere_mise_en_circulation, part_pro_numerateur, part_pro_denominateur, loyer_non_deductible, location_debut, cree_par)
      select (pfx || '-0000-4000-8000-000000000f' || h || '1')::uuid, d, 2025, m || ' véhicule loué', 'voiture_particuliere',
             'wltp', 120, '2024-03-01', 7, 10, montant, '2025-01-01', chef
        from lc where not exists (select 1 from public.vehicules_au_reel v where v.dossier_id = lc.d)$i$;
  end if;
end $vehicules_au_reel$;
-- Le journal des exports vers un logiciel comptable (migration `exports_vers_un_logiciel`, EXP-Q3 (A), préparée le 04/12/2026,
-- sur la réplique qui la porte) : le remplisseur n'écrit pas un logiciel de la liste fermée, que la table borne par une fonction
-- (`logiciels_d_export()`), pas par une liste qu'il sait lire. Une ligne par leurre, selon les CHECK de la table : `acd`, une
-- période dans l'exercice de son année, des nombres au montant du leurre en centimes (« 735731 », que le motif du montant
-- reconnaît), deux empreintes tirées de sa marque, son identifiant au préfixe du leurre ; un essai qui lirait les exports notés
-- d'un autre dossier que les siens rendrait le leurre. Sous `to_regclass`, sa ligne seulement si le leurre n'en a pas.
do $exports_vers_un_logiciel$
begin
  if to_regclass('public.exports_vers_un_logiciel') is not null then
    execute $i$insert into public.exports_vers_un_logiciel (id, dossier_id, logiciel, annee, du, au, sans_a_nouveaux, nb_ecritures,
        nb_lignes, empreinte_du_fichier, empreinte_des_lignes, exporte_par, exporte_le)
      select (pfx || '-0000-4000-8000-000000000f' || h || '1')::uuid, d, 'acd', 2025, '2025-06-01', '2025-06-30', true,
             (montant * 100)::integer, (montant * 100)::integer, md5(m) || md5(m || 'fichier exporté'),
             md5(m) || md5(m || 'lignes exportées'), chef, '2025-06-17 10:00:00+02'
        from lc where not exists (select 1 from public.exports_vers_un_logiciel e where e.dossier_id = lc.d)$i$;
  end if;
end $exports_vers_un_logiciel$;
-- Les données des déductions du médecin (migration `deductions_du_medecin`, la préparée 31, conception 67, sur la réplique qui
-- la porte) : le remplisseur ne compose pas une ligne que ses CHECK acceptent (l'année bornée à 2023-2100, le secteur, la
-- catégorie et le dépôt de listes fermées). Une ligne par leurre, selon ces CHECK : l'année 2025, un omnipraticien de secteur I
-- qui a choisi les 2 %, ses honoraires conventionnels au montant du leurre en centimes, sa 2035 déposée dans le délai ; un
-- essai qui lirait les données d'un autre dossier que les siens rendrait le leurre. Sous `to_regclass`, sa ligne seulement si
-- le leurre n'en a pas.
do $deductions_du_medecin$
begin
  if to_regclass('public.deductions_du_medecin') is not null then
    execute $i$insert into public.deductions_du_medecin (id, dossier_id, annee, secteur, categorie, option_2_pourcent,
        option_2_pourcent_saisie_le, honoraires_conventionnels_centimes, depot_de_la_2035, cree_par)
      select (pfx || '-0000-4000-8000-000000001f' || h || '1')::uuid, d, 2025, 'secteur_1', 'omnipraticien', true,
             '2025-01-01 00:00:00+00', (montant * 100)::bigint, 'deposee_dans_le_delai', chef
        from lc where not exists (select 1 from public.deductions_du_medecin x where x.dossier_id = lc.d)$i$;
  end if;
end $deductions_du_medecin$;
-- La trace des retraits d'un import de relevé (migration `retrait_d_un_import_de_releve`, IMPORT-COMPTE-Q1 (A), en production
-- depuis le 26/12/2026) : le remplisseur ne compose pas une ligne que sa contrainte `retraits_d_imports_de_releve_controle`
-- accepte (le contrôle retiré entier, ou un lot sans contrôle d'un seul import). Une trace par leurre, selon ses CHECK : le
-- retrait d'un relevé contrôlé de juin 2025, d'un mouvement, son compte celui du leurre (la colonne n'a pas de clé : un
-- identifiant du leurre sans compte), le libellé du compte et le nom du fichier marqués, les soldes et la somme au montant
-- du leurre, retiré par son chef ; un essai qui lirait les retraits d'un autre dossier que les siens rendrait le leurre.
-- Sous `to_regclass`, sa ligne seulement si le leurre n'en a pas.
do $retraits_d_imports_de_releve$
begin
  if to_regclass('public.retraits_d_imports_de_releve') is not null then
    execute $i$insert into public.retraits_d_imports_de_releve (id, dossier_id, compte_bancaire_id, compte_libelle, source_fichier,
        periode_debut, periode_fin, solde_initial, solde_final, somme_mouvements, coherent, convention_du_solde, controle_cree_le,
        lot_importe_le, mouvements, somme_des_mouvements, premier_mouvement, dernier_mouvement, imports, ignores, retire_par,
        retire_le)
      select (pfx || '-0000-4000-8000-000000002f' || h || '1')::uuid, lc.d,
             coalesce((select c.id from public.comptes_bancaires c where c.dossier_id = lc.d order by 1 limit 1),
                      (pfx || '-0000-4000-8000-000000002e' || h || '1')::uuid),
             m || ' compte du relevé retiré', m || ' relevé retiré.csv', '2025-06-01', '2025-06-30', montant, montant, 0, true,
             'matin', '2025-06-17 10:00:00+02', null, 1, montant, '2025-06-17', '2025-06-17', 1, 0, chef, '2025-06-18 10:00:00+02'
        from lc where not exists (select 1 from public.retraits_d_imports_de_releve r where r.dossier_id = lc.d)$i$;
  end if;
end $retraits_d_imports_de_releve$;
select 'complément', count(*) from dossier_permanent where dossier_id in (select d from lc);
commit;
