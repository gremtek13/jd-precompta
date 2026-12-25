-- ESSAI DE LA SUPPRESSION D'UN DOSSIER, ET DE SON CABINET, DANS LES DEUX ORDRES PHYSIQUES DE SES LIGNES (25/12/2026). La question :
-- la suppression d'un dossier dépend-elle, ailleurs que pour l'acompte et sa finale (la préparée n° 119 `reprise_d_acompte_differee`),
-- de la place de ses lignes dans les tables — réussirait-elle ou échouerait-elle « une fois sur deux » en production ? SUR UNE RÉPLIQUE
-- SEULEMENT : il suspend les gardes et les clés le temps de son semis, et supprime un dossier et un cabinet (plus bas).
--
-- CE QUE FAIT POSTGRESQL (établi sur une copie de c184_337 le 25/12/2026, HISTORIQUE.md, « LA SUPPRESSION D'UN DOSSIER DANS LES DEUX
-- ORDRES PHYSIQUES »). Une cascade est un déclencheur AFTER de la clé : la suppression du dossier retire, au premier passage, toutes les
-- lignes des tables qui le citent (une instruction par clé, dans l'ordre des noms des déclencheurs de `dossiers`, c'est-à-dire de leurs
-- OID) ; les évènements que ces retraits posent (cascades suivantes, vérifications des clés sans action ou restrictives) se jouent au
-- passage suivant, dans l'ordre où ils ont été posés : ligne par ligne, dans l'ordre où le parcours de la table les a rencontrées.
-- Une clé SANS ACTION ou RESTRICTIVE, non différée, se vérifie donc à ce passage-là ; elle ne lève que si la ligne qui cite est encore là.
--   - Deux lignes de la MÊME table retirées par la même cascade (`remplace_id`, `contre_passe_id`, `annule_id`, l'avoir et sa facture) :
--     les deux sont parties avant la vérification, dans les deux ordres, NO ACTION comme RESTRICT : rien ne dépend de l'ordre.
--   - Une table qui part au premier passage (tout `dossier_id` NOT NULL en cascade) et cite une autre table du dossier : partie avant
--     toute vérification, dans les deux ordres.
--   - Une table qui ne part qu'au SECOND passage (sans `dossier_id`, par la cascade de son parent) et cite une table du premier : sa
--     ligne part au même passage que la vérification, dans l'ordre des lignes de son parent — c'est la 119 (`facture_lignes`, par
--     `factures_emises`) ; et si son parent n'est pas la table citée, dans l'ordre des OID des déclencheurs de `dossiers`, qui diffère
--     d'une base à l'autre. Au catalogue de la production à 337 et de la chaîne des préparées, trois tables seulement partent au second
--     passage (`facture_lignes`, `mouvements_cca`, `tiers_categories_cabinet`) et seule `facture_lignes.reprise_facture_id` cite une
--     table du dossier sans cascade : la 119 est le seul cas.
--   - Les gardes BEFORE DELETE de la cascade lisent d'autres lignes du dossier, mais laissent passer dès que le dossier n'est plus là
--     (sa ligne part avant toute cascade : rien ne dépend de l'ordre), ou relisent leur parent déjà parti ; celles qui lisent davantage
--     (le reçu d'une pièce citée, la caisse jamais négative) sont différées à la fin de la transaction, quand tout est parti. Le contrôle
--     141 de validationExercice.sql en tient le recensement.
-- L'ESSAI : un cabinet et un dossier fictifs semés (les gardes et les clés suspendues le temps du semis : `session_replication_role`),
-- riches de ce qui se cite dans un dossier — l'acompte et sa finale, l'avoir d'une facture, l'encaissement et sa contre-passation sur un
-- mouvement, l'écriture libre et sa contre-passation sur une pièce citée, les lettres de mission et leurs versions et leur modèle et ses
-- versions, une facture d'honoraires d'une lettre, un virement groupé, une facture reprise et sa pièce citée et un avoir repris qui la
-- cite, un import de l'assurance maladie associé au relevé, un bien sorti, un exercice 2025 validé et ses pièces figées, des écritures
-- du brouillon de sept sources, la caisse et sa version, une fiche hors de France et sa version, des paramètres de facturation, une
-- adresse de réception versionnés, une désignation, une transmission d'encaissement, une ventilation, une règle apprise pour tout le
-- cabinet ; chaque paire « cité, qui cite » d'une même table placée dans l'ordre voulu (vérifié aux `ctid`). Puis, comme l'application :
-- le dossier retiré sous la session du super-administrateur (`supprimerDossierDefinitivement`), les clés différées vérifiées, puis le
-- cabinet sous la clé du service (`delete-cabinet`). Quatre scénarios : l'ordre ordinaire (le cité d'abord) et l'inverse, avec et
-- sans la reprise de l'acompte.
-- Attendu : avec la 119 (et la 101 pour le cabinet), tout part dans les quatre ; sans la 119, le seul défaut connu — l'ordre ordinaire
-- avec la reprise, 23503 `facture_lignes_reprise_facture_id_fkey` —, et rien d'autre. Sans la 101, le cabinet reste retenu par sa règle
-- apprise sur une catégorie commune (23503 `tiers_categories_cabinet_cabinet_id_fkey`), le défaut connu de la 101.
-- SUR UNE RÉPLIQUE SEULEMENT : il crée un cabinet et un dossier, suspend les gardes et les clés (le super-utilisateur), les supprime et
-- falsifie une clé pour sa mutation. Joué ENTIER, en une transaction qui s'annule (`begin` … `rollback`), par psql sous le
-- super-utilisateur :
--   psql -v ON_ERROR_STOP=1 -f supabase/essais/suppressionDUnDossierDansLesDeuxOrdres.sql
-- À rejouer après toute migration qui crée une table d'un dossier, une clé étrangère entre deux d'entre elles, ou une garde de suppression.
-- Se lit : toute ligne « en faute » est une faute ; toute mutation qui « NE MORD PAS » est un contrôle qui ne prouve plus rien.

begin;

create temp table so_verdict (rang serial, controle text, observe text, ok boolean);
create temp table so_mutation (rang serial, mutation text, observe text, mord boolean);

-- L'identifiant n° n de l'essai.
create function pg_temp.u(n int) returns uuid language sql immutable as $$
  select ('14300000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid
$$;

-- Place la ligne `apres` derrière la ligne `avant` dans le parcours de `tbl` (des mises à jour sans effet, gardes et clés suspendues :
-- chaque version neuve se range plus loin, ou dans une page que la carte de l'espace libre désigne) ; rend vrai quand c'est fait.
create function pg_temp.placer(tbl regclass, avant uuid, apres uuid) returns boolean language plpgsql as $$
declare
  ok boolean;
begin
  for i in 1..400 loop
    execute format('select (select ctid from %s where id = $1) < (select ctid from %s where id = $2)', tbl, tbl) into ok using avant, apres;
    if ok then return true; end if;
    execute format('update %s set id = id where id = $1', tbl) using apres;
  end loop;
  return false;
end
$$;

-- Le semis. `inverse` : dans chaque table, la ligne qui cite AVANT celle qu'elle cite ; `reprise` : la finale reprend l'acompte.
create function pg_temp.semer(inverse boolean, reprise boolean) returns text language plpgsql as $semis$
declare
  c constant uuid := pg_temp.u(1);
  d constant uuid := pg_temp.u(2);
  sa constant uuid := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';   -- le super-administrateur de la réplique
  commune uuid;
  paire record;
  rate text := '';
begin
  insert into public.cabinets (id, nom) values (c, 'ESSAI SUPPRESSION DANS LES DEUX ORDRES');
  insert into public.dossiers (id, nom, cabinet_id, mode_comptable, statut_tva, compte_notes_de_frais)
    values (d, 'ESSAI SUPPRESSION DANS LES DEUX ORDRES', c, 'tresorerie', 'franchise', '455000');
  select k.id into commune from public.categories k where k.dossier_id is null order by k.code collate "C" limit 1;

  -- Gardes et clés suspendues : le semis pose ce qu'aucun chemin de l'application ne pose d'un coup ; la cohérence des clés se
  -- contrôle ensuite (SO-1).
  set local session_replication_role = replica;

  insert into public.comptes_bancaires (id, dossier_id, libelle, principal) values (pg_temp.u(10), d, 'Compte courant', true);
  insert into public.categories (id, dossier_id, code, libelle, compte_comptable) values (pg_temp.u(11), d, 'essai_so', 'Essai', '628000');
  insert into public.tiers_categories_cabinet (cabinet_id, tiers_normalise, categorie_id) values (c, 'essai so', commune);
  insert into public.natures_immobilisation (id, dossier_id, libelle, duree_annees_defaut) values (pg_temp.u(12), d, 'Matériel', 5);

  -- Les pièces : P20 citée par l'écriture libre, P21 à P22 réglées par le virement groupé, P23 l'original de la facture reprise,
  -- P24 l'acquisition du bien, P25 payée par la caisse, P26 la fiche hors de France, P27 la vente désignée, P28 figée en 2025.
  insert into public.pieces (id, dossier_id, storage_path, nom_fichier, statut, type_piece, date_piece, montant_ttc)
  select pg_temp.u(n), d, d::text || '/essai-' || n || '.pdf', 'essai-' || n || '.pdf', 'validee',
         case n when 23 then 'vente' when 27 then 'vente' else 'achat' end,
         case n when 28 then date '2025-03-10' else date '2026-03-10' end, 100
    from generate_series(20, 28) n;

  insert into public.exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes, nb_ecritures,
                                        total_debit, total_credit, empreinte, declaration)
    values (d, 2025, now(), sa, 'tresorerie', 0, 0, 0, 0, repeat('a', 64), '{}'::jsonb);

  -- Le relevé : L30 le crédit d'un encaissement, L31 le débit qui le défait, L32 le virement groupé, L33 le crédit de l'assurance
  -- maladie, L34 ventilé.
  insert into public.lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, reglement_groupe)
  values (pg_temp.u(30), d, pg_temp.u(10), '2026-04-02', 'Crédit', 120, 'non_rapprochee', false),
         (pg_temp.u(31), d, pg_temp.u(10), '2026-04-20', 'Débit', -120, 'non_rapprochee', false),
         (pg_temp.u(32), d, pg_temp.u(10), '2026-04-05', 'Virement groupé', -200, 'rapprochee', true),
         (pg_temp.u(33), d, pg_temp.u(10), '2026-04-07', 'CPAM', 80, 'non_rapprochee', false),
         (pg_temp.u(34), d, pg_temp.u(10), '2026-04-08', 'Ventilé', -50, 'non_rapprochee', false);
  insert into public.reglements_groupes (dossier_id, ligne_bancaire_id, piece_id, montant)
    values (d, pg_temp.u(32), pg_temp.u(21), 100), (d, pg_temp.u(32), pg_temp.u(22), 100);
  insert into public.ventilations_bancaires (dossier_id, ligne_bancaire_id, montant, categorie_id)
    values (d, pg_temp.u(34), 50, pg_temp.u(11));

  -- Les factures : A l'acompte, B la finale (une ligne reprend A), V l'avoir de B, R la facture reprise, RA l'avoir repris qui cite R.
  -- A et B, V et B dans l'ordre voulu (la 119 : l'ordre ordinaire, l'acompte d'abord, est celui qui retenait le dossier).
  insert into public.factures_emises (id, dossier_id, tiers_nom, type, statut, numero, acompte, facture_origine_id,
                                      montant_ht, montant_tva, montant_ttc, date_emission, validated_at)
  select x.id, d, 'Client fictif', x.type, 'validee', x.numero, x.acompte, x.origine, 100, 0, 100, date '2026-03-01', now()
    from (values (1, pg_temp.u(40), 'facture', 'F2026-1', true, null::uuid),
                 (2, pg_temp.u(41), 'facture', 'F2026-2', false, null),
                 (3, pg_temp.u(42), 'avoir', 'A2026-1', false, pg_temp.u(41))) x(rang, id, type, numero, acompte, origine)
   order by case when inverse then -x.rang else x.rang end;
  insert into public.factures_emises (id, dossier_id, tiers_nom, type, statut, numero, source_de_la_vente, option_debits,
                                      nature_operation, type_client, montant_ht, montant_tva, montant_ttc, date_emission)
    values (pg_temp.u(43), d, 'Client repris', 'facture', 'importee', 'ANC-1', true, false, 'services', 'non_assujetti', 100, 0, 100, '2025-11-02'),
           (pg_temp.u(44), d, 'Client repris', 'avoir', 'importee', 'ANC-A1', true, false, 'services', 'non_assujetti', -100, 0, -100, '2025-12-02');
  insert into public.facture_lignes (facture_id, designation) values (pg_temp.u(40), 'Acompte'), (pg_temp.u(41), 'Prestation'),
    (pg_temp.u(42), 'Avoir'), (pg_temp.u(43), 'Reprise');
  if reprise then
    insert into public.facture_lignes (facture_id, designation, reprise_facture_id)
      values (pg_temp.u(41), 'Reprise de l''acompte', pg_temp.u(40));
  end if;
  insert into public.imports_factures (id, dossier_id, format, nombre_factures) values (pg_temp.u(45), d, 'csv', 2);
  insert into public.factures_importees (facture_id, dossier_id, import_id, rang, encaisse_par_taux, encaisse_au_prorata, transmise_par, origine_id)
    values (pg_temp.u(43), d, pg_temp.u(45), 1, '[]'::jsonb, false, 'inconnu', null),
           (pg_temp.u(44), d, pg_temp.u(45), 2, '[]'::jsonb, false, 'inconnu', pg_temp.u(43));
  insert into public.pieces_des_factures_reprises (dossier_id, facture_id, piece_id) values (d, pg_temp.u(43), pg_temp.u(23));
  insert into public.designations_des_pieces (dossier_id, piece_id, facture_id, geste, auteur_id)
    values (d, pg_temp.u(27), pg_temp.u(41), 'designation', sa);
  update public.pieces set facture_id = pg_temp.u(41) where id = pg_temp.u(27);

  -- L'encaissement E50 sur le crédit, sa contre-passation E51 sur le débit qui le défait ; une transmission de E50.
  insert into public.encaissements_factures (id, dossier_id, facture_id, date_encaissement, montant, moyen, ligne_bancaire_id, annule_id, motif)
  select x.id, d, pg_temp.u(41), x.jour, x.montant, 'virement', x.ligne, x.annule, case when x.annule is not null then 'Impayé' end
    from (values (1, pg_temp.u(50), date '2026-04-02', 100::numeric, pg_temp.u(30), null::uuid),
                 (2, pg_temp.u(51), date '2026-04-20', -100, pg_temp.u(31), pg_temp.u(50))) x(rang, id, jour, montant, ligne, annule)
   order by case when inverse then -x.rang else x.rang end;
  insert into public.encaissements_factures_taux (encaissement_id, dossier_id, taux, montant)
    values (pg_temp.u(50), d, 0, 100), (pg_temp.u(51), d, 0, -100);
  insert into public.transmissions_encaissements (dossier_id, encaissement_id, facture_id, canal, hote, etat)
    values (d, pg_temp.u(50), pg_temp.u(41), 'manuel', 'essai.invalid', 'depose');

  -- L'écriture libre EL60 sur la pièce citée P20, sa contre-passation EL61.
  insert into public.ecritures_libres (id, dossier_id, exercice, numero, date, libelle, motif, lignes, cree_par, piece_citee_id, contre_passe_id)
  select x.id, d, 2026, x.numero, '2026-05-01', x.libelle, 'Essai', '[{"compte":"628000","sens":"debit","montant":10},{"compte":"108000","sens":"credit","montant":10}]'::jsonb, sa, pg_temp.u(20), x.cp
    from (values (1, pg_temp.u(60), 1, 'Écriture libre', null::uuid), (2, pg_temp.u(61), 2, 'Contre-passation', pg_temp.u(60))) x(rang, id, numero, libelle, cp)
   order by case when inverse then -x.rang else x.rang end;

  -- Le modèle de lettre MO70 et sa version MO71 ; la lettre LM72 (du modèle) et son avenant LM73 ; une facture d'honoraires de LM73.
  insert into public.modeles_lettre_de_mission (id, dossier_id, titre, conditions_generales, missions, auteur, remplace_id)
  select x.id, d, 'Modèle', 'Conditions', '{"tenue_comptable": "Tenir la comptabilité de trésorerie."}'::jsonb, sa, x.remplace
    from (values (1, pg_temp.u(70), null::uuid), (2, pg_temp.u(71), pg_temp.u(70))) x(rang, id, remplace)
   order by case when inverse then -x.rang else x.rang end;
  insert into public.lettres_de_mission (id, dossier_id, auteur, modele_id, remplace_id, missions, honoraires, date_effet, premier_exercice, fin_initiale)
  select x.id, d, sa, pg_temp.u(70), x.remplace, '{tenue_comptable}',
         '[{"forme": "forfait", "libelle": "Tenue mensuelle", "montant_ht": 150, "periodicite": "mois"}]', '2026-01-01', 2026, '2026-12-31'
    from (values (1, pg_temp.u(72), null::uuid), (2, pg_temp.u(73), pg_temp.u(72))) x(rang, id, remplace)
   order by case when inverse then -x.rang else x.rang end;
  insert into public.honoraires_factures (dossier_id, facture_id, lettre_id, ligne, periode_debut, periode_fin, auteur)
    values (d, pg_temp.u(41), pg_temp.u(73), 1, '2026-01-01', '2026-03-31', sa);

  -- L'import de l'assurance maladie, un paiement, associé au crédit L33.
  insert into public.imports_assurance_maladie (id, dossier_id, periode_du, periode_au, importe_par)
    values (pg_temp.u(80), d, '2026-04-01', '2026-04-30', sa);
  insert into public.paiements_assurance_maladie (id, dossier_id, import_id, date_journee_comptable, part, montant_centimes,
                                                  regularisations_centimes, nombre_de_factures)
    values (pg_temp.u(81), d, pg_temp.u(80), '2026-04-06', 'obligatoire', 8000, 0, 3);
  insert into public.paiements_assurance_maladie_mouvements (dossier_id, paiement_id, ligne_bancaire_id, associe_par)
    values (d, pg_temp.u(81), pg_temp.u(33), sa);

  -- Le bien I90 (pièce P24), sorti.
  insert into public.immobilisations (id, dossier_id, libelle, valeur, date_acquisition, piece_id, nature_id)
    values (pg_temp.u(90), d, 'Matériel', 1000, '2026-02-01', pg_temp.u(24), pg_temp.u(12));
  insert into public.sorties_d_immobilisations (dossier_id, immobilisation_id, nature, date_sortie, prix, quote_part_numerateur,
                                                quote_part_denominateur, annees_sous_bareme)
    values (d, pg_temp.u(90), 'cession', '2026-10-01', 500, 1, 1, '{}');

  -- La caisse : OC100 et sa version OC101, qui paie P25 (clé restrictive).
  insert into public.operations_caisse (id, dossier_id, genre, date, montant, origine, piece_id, remplace_id)
  select x.id, d, 'paiement', '2026-06-01', 30, 'cabinet', pg_temp.u(25), x.remplace
    from (values (1, pg_temp.u(100), null::uuid), (2, pg_temp.u(101), pg_temp.u(100))) x(rang, id, remplace)
   order by case when inverse then -x.rang else x.rang end;

  -- La fiche hors de France H110 et sa version H111 ; les paramètres PF120, PF121 ; l'adresse AR130, AR131.
  insert into public.pieces_hors_de_france (id, dossier_id, piece_id, numero, date_facture, type_document, devise, pays,
                                            schema_identifiant, identifiant, nature, autoliquidation, remplace_id)
  select x.id, d, pg_temp.u(26), 'INV-1', '2026-03-10', '380', 'EUR', 'DE', '0223', 'DE123456789', 'services', false, x.remplace
    from (values (1, pg_temp.u(110), null::uuid), (2, pg_temp.u(111), pg_temp.u(110))) x(rang, id, remplace)
   order by case when inverse then -x.rang else x.rang end;
  insert into public.parametres_facturation (id, dossier_id, auteur, remplace_id)
  select x.id, d, sa, x.remplace
    from (values (1, pg_temp.u(120), null::uuid), (2, pg_temp.u(121), pg_temp.u(120))) x(rang, id, remplace)
   order by case when inverse then -x.rang else x.rang end;
  insert into public.adresses_reception (id, dossier_id, forme, identifiant, plateforme, prise_effet, verification, auteur, remplace_id)
  select x.id, d, 'siren', '123456782', 'Plateforme fictive', '2026-09-01', 'declaration', sa, x.remplace
    from (values (1, pg_temp.u(130), null::uuid), (2, pg_temp.u(131), pg_temp.u(130))) x(rang, id, remplace)
   order by case when inverse then -x.rang else x.rang end;

  -- Le brouillon : une écriture par source (pièce, mouvement, facture et encaissement, écriture libre, bien, caisse, sortie omise).
  insert into public.ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, piece_id, ligne_bancaire_id)
    values (d, '2026-03-10', '606000', 'Pièce', 100, 'debit', pg_temp.u(20), null),
           (d, '2026-04-05', '512000', 'Virement groupé', 200, 'credit', null, pg_temp.u(32));
  -- La ligne validée de 2025 qui fige P28 (le témoin des gardes, SO-2).
  insert into public.ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, piece_id, statut, valide_le, journal_code,
                                          numero_ecriture, piece_ref, piece_date, compte_lib)
    values (d, '2025-03-10', '606000', 'Pièce de 2025', 100, 'debit', pg_temp.u(28), 'validee', now(), 'AC', 1, 'AC2025-1', '2025-03-10', 'Achats');
  insert into public.ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, facture_id, encaissement_id)
    values (d, '2026-04-02', '706000', 'Vente', 100, 'credit', pg_temp.u(41), pg_temp.u(50));
  insert into public.ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, ecriture_libre_id)
    values (d, '2026-05-01', '628000', 'Libre', 10, 'debit', pg_temp.u(60));
  insert into public.ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, immobilisation_id)
    values (d, '2026-12-31', '681100', 'Dotation', 100, 'debit', pg_temp.u(90));
  insert into public.ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id)
    values (d, '2026-06-01', '606000', 'Caisse', 30, 'debit', pg_temp.u(101));

  set local session_replication_role = origin;

  -- L'ordre voulu, forcé puis vérifié aux ctid, paire par paire (le cité d'abord, ou l'inverse).
  for paire in select * from (values
      ('public.factures_emises', pg_temp.u(40), pg_temp.u(41)),   -- l'acompte, la finale qui le reprend
      ('public.factures_emises', pg_temp.u(41), pg_temp.u(42)),   -- la facture, son avoir
      ('public.encaissements_factures', pg_temp.u(50), pg_temp.u(51)),
      ('public.ecritures_libres', pg_temp.u(60), pg_temp.u(61)),
      ('public.modeles_lettre_de_mission', pg_temp.u(70), pg_temp.u(71)),
      ('public.lettres_de_mission', pg_temp.u(72), pg_temp.u(73)),
      ('public.operations_caisse', pg_temp.u(100), pg_temp.u(101)),
      ('public.pieces_hors_de_france', pg_temp.u(110), pg_temp.u(111)),
      ('public.parametres_facturation', pg_temp.u(120), pg_temp.u(121)),
      ('public.adresses_reception', pg_temp.u(130), pg_temp.u(131))) p(tbl, cite, citant) loop
    set local session_replication_role = replica;
    if not (case when inverse then pg_temp.placer(paire.tbl::regclass, paire.citant, paire.cite)
                 else pg_temp.placer(paire.tbl::regclass, paire.cite, paire.citant) end) then
      rate := rate || paire.tbl || ' ';
    end if;
    set local session_replication_role = origin;
  end loop;
  return rate;
end
$semis$;

-- Les clés du semis qui ne trouvent pas leur ligne : toute clé étrangère d'une colonne, d'une table qui porte `dossier_id`, sur les
-- lignes du dossier ; puis celles des lignes des factures.
create function pg_temp.orphelins(d uuid) returns text language plpgsql as $$
declare
  k record;
  n bigint;
  s text := '';
begin
  for k in
    select c.conname, c.conrelid::regclass tbl, a.attname col, c.confrelid::regclass ptbl, pa.attname pcol
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      join pg_attribute pa on pa.attrelid = c.confrelid and pa.attnum = c.confkey[1]
     where c.contype = 'f' and cardinality(c.conkey) = 1 and c.connamespace = 'public'::regnamespace
       and (exists (select 1 from pg_attribute x where x.attrelid = c.conrelid and x.attname = 'dossier_id' and not x.attisdropped)
            or c.conrelid = 'public.facture_lignes'::regclass)
  loop
    if k.tbl = 'public.facture_lignes'::regclass then
      execute format('select count(*) from %s t where t.facture_id in (select id from public.factures_emises where dossier_id = $1) and t.%I is not null and not exists (select 1 from %s p where p.%I = t.%I)',
                     k.tbl, k.col, k.ptbl, k.pcol, k.col) into n using d;
    else
      execute format('select count(*) from %s t where t.dossier_id = $1 and t.%I is not null and not exists (select 1 from %s p where p.%I = t.%I)',
                     k.tbl, k.col, k.ptbl, k.pcol, k.col) into n using d;
    end if;
    if n > 0 then s := s || k.conname || '=' || n || ' '; end if;
  end loop;
  return s;
end
$$;

-- Ce qui reste du dossier : toute table qui porte `dossier_id`, et les lignes des factures de l'essai.
create function pg_temp.reste(d uuid) returns text language plpgsql as $$
declare
  r record;
  n bigint;
  s text := '';
begin
  for r in select c.oid::regclass tbl from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'dossier_id' and not a.attisdropped
            where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' loop
    execute format('select count(*) from %s where dossier_id = $1', r.tbl) into n using d;
    if n > 0 then s := s || r.tbl || '=' || n || ' '; end if;
  end loop;
  select count(*) into n from public.facture_lignes where facture_id in (pg_temp.u(40), pg_temp.u(41), pg_temp.u(42), pg_temp.u(43), pg_temp.u(44));
  if n > 0 then s := s || 'facture_lignes=' || n; end if;
  return s;
end
$$;

-- Un ordre dans une sous-transaction qui s'annule ; rend « OK » ou le sqlstate et la contrainte.
create function pg_temp.essayer(p_ordre text) returns text language plpgsql as $$
begin
  begin
    execute p_ordre;
    set constraints all immediate;
    raise exception using errcode = 'P0003', message = 'OK';
  exception when sqlstate 'P0003' then return 'OK';
            when others then
              declare k text; begin get stacked diagnostics k = constraint_name; return sqlstate || coalesce(' ' || nullif(k, ''), ''); end;
  end;
end
$$;

-- Un scénario entier dans une sous-transaction qui s'annule : le semis, ses contrôles, puis le dossier retiré comme l'application
-- (le super-administrateur, sous sa session), les clés différées vérifiées, puis le cabinet (la clé du service, delete-cabinet).
-- Rend « ordre=…;orphelins=…;garde=…;dossier=…;cabinet=…;reste=… ».
create function pg_temp.scenario(inverse boolean, reprise boolean) returns text language plpgsql as $$
declare
  c constant uuid := pg_temp.u(1);
  d constant uuid := pg_temp.u(2);
  sa constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  rate text;
  orph text;
  garde text;
  issue_d text;
  issue_c text := 'non joué';
  reste text;
begin
  begin
    rate := pg_temp.semer(inverse, reprise);
    orph := pg_temp.orphelins(d);
    -- Le témoin des gardes : la pièce figée par l'exercice 2025 validé ne se supprime pas seule.
    garde := pg_temp.essayer(format('delete from public.pieces where id = %L', pg_temp.u(28)));
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated', 'aal', 'aal2')::text, true);
      execute 'set local role authenticated';
      execute format('delete from public.dossiers where id = %L', d);
      execute 'reset role';
      perform set_config('request.jwt.claims', '', true);
      set constraints all immediate;
      issue_d := case when exists (select 1 from public.dossiers where id = d) then 'AUCUNE LIGNE' else 'OK' end;
    exception when others then
      declare k text; begin get stacked diagnostics k = constraint_name; issue_d := sqlstate || coalesce(' ' || nullif(k, ''), ''); end;
    end;
    execute 'reset role';
    if issue_d = 'OK' then
      begin
        execute 'set local role service_role';
        delete from public.cabinets where id = c;
        execute 'reset role';
        set constraints all immediate;
        issue_c := case when exists (select 1 from public.cabinets where id = c) then 'AUCUNE LIGNE' else 'OK' end;
      exception when others then
        declare k text; begin get stacked diagnostics k = constraint_name; issue_c := sqlstate || coalesce(' ' || nullif(k, ''), ''); end;
      end;
      execute 'reset role';
    end if;
    reste := pg_temp.reste(d);
    raise exception using errcode = 'P0003',
      message = format('ordre=%s;orphelins=%s;garde=%s;dossier=%s;cabinet=%s;reste=%s', rate, orph, garde, issue_d, issue_c, reste);
  exception when sqlstate 'P0003' then return sqlerrm;
  end;
end
$$;

-- La lecture du catalogue de SO-0 (voir plus bas) : les noms des clés qui dépendraient de l'ordre.
create function pg_temp.cles_du_second_passage() returns text language sql stable as $$
  with recursive fk as (
    select k.conname, k.conrelid, k.confrelid, k.confdeltype, k.condeferrable and k.condeferred differee,
           (select bool_and(a.attnotnull) from unnest(k.conkey) x join pg_attribute a on a.attrelid = k.conrelid and a.attnum = x) nn
      from pg_constraint k where k.contype = 'f' and k.connamespace = 'public'::regnamespace
  ), niv(t, n, chemin) as (
    select 'public.dossiers'::regclass::oid, 0, array['public.dossiers'::regclass::oid]
    union all
    select fk.conrelid, niv.n + 1, niv.chemin || fk.conrelid from niv join fk on fk.confrelid = niv.t and fk.confdeltype = 'c'
     where not fk.conrelid = any(niv.chemin) and niv.n < 10
  ), premier(t, n) as (select t, min(n) from niv group by t),
  garanti(t, n) as (
    select p.t, coalesce((select min(pp.n) + 1 from fk join premier pp on pp.t = fk.confrelid where fk.conrelid = p.t and fk.confdeltype = 'c' and fk.nn),
                         (select max(niv.n) from niv where niv.t = p.t)) from premier p)
  select coalesce(string_agg(fk.conname, ' ' order by fk.conname collate "C"), '')
    from fk join garanti g on g.t = fk.conrelid join premier p on p.t = fk.confrelid
   where fk.confdeltype in ('a', 'r', 'n', 'd') and not fk.differee and g.n > p.n
$$;

do $essai$
declare
  differee boolean;
  regles_en_cascade boolean;
  r text;
  attendu_d text;
  attendu_c text;
  sc record;
begin
  if not exists (select 1 from pg_roles where rolname = 'proprietaire') then
    raise exception 'ESSAI_HORS_REPLIQUE : cet essai supprime un dossier et un cabinet et suspend les gardes ; il ne se joue que sur une réplique.';
  end if;
  select k.condeferrable and k.condeferred into differee from pg_constraint k
   where k.conname = 'facture_lignes_reprise_facture_id_fkey' and k.conrelid = 'public.facture_lignes'::regclass;
  select k.confdeltype = 'c' into regles_en_cascade from pg_constraint k
   where k.conname = 'tiers_categories_cabinet_cabinet_id_fkey' and k.conrelid = 'public.tiers_categories_cabinet'::regclass;
  if not differee then
    insert into so_verdict (controle, observe, ok) values ('SO. la reprise d''un acompte : EN ATTENTE de la migration reprise_d_acompte_differee (119) — le défaut connu attendu, et lui seul', 'la clé non différable', true);
  end if;
  if not regles_en_cascade then
    insert into so_verdict (controle, observe, ok) values ('SO. les règles du cabinet : EN ATTENTE de la migration regles_du_cabinet_avec_lui (101) — le cabinet retenu par sa règle, attendu', 'la clé sans action', true);
  end if;

  -- SO-0, la lecture du catalogue (la règle que les quatre scénarios éprouvent) : une clé sans action, restrictive ou mise à nul, non
  -- différée, dont la table qui cite ne part qu'à un passage de la cascade plus tardif que le premier où la table citée peut partir.
  -- Le passage garanti d'une table : 1 par une cascade NOT NULL depuis `dossiers`, sinon celui de son parent par une cascade NOT NULL,
  -- plus un. Attendu : la seule clé de la reprise d'un acompte sans la 119, aucune avec elle.
  r := pg_temp.cles_du_second_passage();
  insert into so_verdict (controle, observe, ok) values
    ('SO-0. au catalogue, aucune clé sans action, restrictive ou mise à nul d''une table du second passage vers une table d''un passage antérieur — sauf la reprise d''un acompte, sans la 119',
     r, r = case when differee then '' else 'facture_lignes_reprise_facture_id_fkey' end);

  for sc in select * from (values (false, true, 'l''ordre ordinaire, avec la reprise'), (true, true, 'l''ordre inverse, avec la reprise'),
                                  (false, false, 'l''ordre ordinaire, sans la reprise'), (true, false, 'l''ordre inverse, sans la reprise')) s(inverse, reprise, nom) loop
    r := pg_temp.scenario(sc.inverse, sc.reprise);
    attendu_d := case when not differee and sc.reprise and not sc.inverse then '23503 facture_lignes_reprise_facture_id_fkey' else 'OK' end;
    attendu_c := case when attendu_d <> 'OK' then 'non joué' when regles_en_cascade then 'OK' else '23503 tiers_categories_cabinet_cabinet_id_fkey' end;
    insert into so_verdict (controle, observe, ok) values
      (format('SO-1. %s : chaque paire de la même table dans l''ordre voulu, aucune clé orpheline', sc.nom), r,
         r like 'ordre=;orphelins=;%'),
      (format('SO-2. %s : la pièce figée par 2025 ne se supprime pas seule (le témoin des gardes)', sc.nom), r,
         r ~ ';garde=(23514|P0001)'),
      (format('SO-3. %s : le dossier, sous le super-administrateur — attendu %s', sc.nom, attendu_d), r,
         r like '%;dossier=' || attendu_d || ';%'),
      (format('SO-4. %s : le cabinet, sous la clé du service — attendu %s', sc.nom, attendu_c), r,
         r like '%;cabinet=' || attendu_c || ';%'),
      (format('SO-5. %s : rien ne reste du dossier quand il est parti', sc.nom), r,
         attendu_d <> 'OK' or r like '%;reste=');
  end loop;

  -- La mutation : la clé de la reprise rendue non différable — l'ordre ordinaire avec la reprise doit retenir le dossier.
  if differee then
    begin
      alter table public.facture_lignes alter constraint facture_lignes_reprise_facture_id_fkey not deferrable initially immediate;
      r := pg_temp.scenario(false, true);
      raise exception using errcode = 'P0004', message = r;
    exception when sqlstate 'P0004' then
      insert into so_mutation (mutation, observe, mord) values ('M1 — la clé de la reprise non différable : l''ordre ordinaire retient le dossier (SO-3)',
        sqlerrm, sqlerrm like '%;dossier=23503 facture_lignes_reprise_facture_id_fkey;%');
    end;
  end if;
  -- La mutation de SO-0 : une clé sans action de plus, d'une table du second passage vers une table du premier — la lecture la voit.
  begin
    alter table public.facture_lignes add constraint so_m0_cle_du_second_passage foreign key (facture_id) references public.factures_emises (id) not valid;
    r := pg_temp.cles_du_second_passage();
    raise exception using errcode = 'P0004', message = r;
  exception when sqlstate 'P0004' then
    insert into so_mutation (mutation, observe, mord) values ('M0 — une clé sans action de plus, de facture_lignes vers factures_emises : SO-0 la nomme', sqlerrm,
      sqlerrm like '%so_m0_cle_du_second_passage%');
  end;
  -- SO-6 : sous la clé d'hier (non différable), l'ordre inverse laisse partir le dossier — ce que la 119 corrige est bien l'ordre.
  begin
    alter table public.facture_lignes alter constraint facture_lignes_reprise_facture_id_fkey not deferrable initially immediate;
    r := pg_temp.scenario(true, true);
    raise exception using errcode = 'P0004', message = r;
  exception when sqlstate 'P0004' then
    insert into so_verdict (controle, observe, ok) values ('SO-6. sous la clé non différable, l''ordre inverse (la finale avant son acompte) laisse partir le dossier : c''est l''ordre qui décidait',
      sqlerrm, sqlerrm like '%;dossier=OK;%');
  end;
end
$essai$;

select 'INVARIANTS' as tableau, controle as ligne, case when ok then 'juste' else '*** EN FAUTE ***' end as resultat, observe as detail
  from so_verdict
union all
select 'MUTATIONS', mutation, case when mord then 'le contrôle mord' else '*** NE MORD PAS ***' end, observe
  from so_mutation
union all
select 'BILAN', 'invariants et mutations',
  (select count(*) filter (where not ok) from so_verdict) || ' en faute / ' || (select count(*) from so_verdict) || ' ; '
  || (select count(*) filter (where mord) from so_mutation) || ' mutations sur ' || (select count(*) from so_mutation) || ' qui mordent', ''
order by 1 desc, 2;

rollback;
