-- LA CAISSE D'UN DOSSIER BNC, ÉPROUVÉE EN BASE (ligne 26.6, étape C1 ; migration `caisse`) — à rejouer par
-- `execute_sql` après toute migration qui touche `operations_caisse`, `enregistrer_operation_caisse`,
-- `enregistrer_operations_de_caisse`, `premier_jour_negatif_de_la_caisse`, `texte_caisse_negative`,
-- `qui_ecrit_la_caisse`, les trois gardes de la caisse (`garder_operation_caisse`, `garder_ecriture_de_caisse`,
-- `garder_la_caisse`), les contraintes d'`ecritures_brouillon` et de `lignes_bancaires`, le registre des encaissements
-- ou les à-nouveaux. Avant la migration, il le dit (ESSAI_IMPOSSIBLE) et n'écrit rien.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   - QUI écrit : un anonyme n'a pas le droit d'appeler ; un compte rattaché à rien, le client — sur son dossier comme
--     sur un autre — et le chef d'un autre cabinet se font refuser l'accès ; le chef du cabinet écrit dans le dossier
--     même du client (le contrôle POSITIF), le chef de l'autre cabinet dans le sien ; le client ne lit rien de la
--     caisse de son dossier ; personne n'écrit en direct — la garde d'abord, la policy ensuite, sous le réglage même
--     d'une fonction ;
--   - CHAQUE REFUS d'`enregistrer_operation_caisse`, sous ses mots et son code, et DANS L'ORDRE : chaque paire de refus
--     voisins se joue sur une saisie qui viole les deux, et le premier l'emporte ;
--   - L'ÉCRITURE recomposée en centimes et comparée en multiensemble : un compte, un sens, un montant, une ligne de
--     trop ou de moins, un libellé qui n'est pas celui de la base se refusent ; ce qui s'écrit, ligne à ligne, aux taux
--     du relevé ;
--   - LA SAISIE D'UN MOIS, tout ou rien : le premier refus nommé par son rang et son jour, la caisse jugée à la fin ;
--   - L'ENSEMBLE DU JOUR (CAISSE-Q2, (A)) : une recette reconnaît exactement les espèces des factures sources de son
--     jour que la caisse compte — ni une de moins, ni une de plus, ni deux fois, ni celle d'un autre dossier ;
--   - LA CAISSE JAMAIS NÉGATIVE, par chacun de ses chemins — une opération (un prélèvement, des espèces rendues, un
--     retrait, un paiement), un versement en banque et un retrait pour la caisse classés sur son compte, un
--     encaissement en espèces retiré, rattaché ou contre-passé, l'ouverture du compte de la caisse —, jugée à la FIN de
--     la transaction (une sortie que la même transaction couvre passe) ;
--   - LA FRONTIÈRE de la validation : ni opération, ni retrait, ni écriture directe dans un exercice figé ;
--   - LA RESTAURATION : une ligne RÉINSÉRÉE (son instant de création d'avant) par le super-administrateur dans un
--     dossier sans exercice validé passe, même d'un état partiel ; la même ligne créée dans la transaction se juge ;
--   - LES GARDES ET LES CONTRAINTES, sans les fonctions ; ce que le catalogue dit ; et que RIEN ne reste en base.
--
-- CE QUI NE SE JOUE PAS ICI : une suppression — l'ouverture de la caisse, une opération ou son écriture, un mouvement
-- classé sur la caisse, une pièce qu'un paiement cite, un dossier entier —, que l'outil d'exécution de la production
-- soumet à une confirmation qui n'arrive pas : elle se joue sur une réplique, comme les deux sessions concurrentes. La
-- contre-passation SANS mouvement d'un encaissement suppose sa déclaration, donc une transmission acceptée par une
-- plateforme : l'essai l'insère comme `annuler_encaissement` l'insère (la ligne et sa part par taux), et le déclencheur
-- de la caisse, qui ne regarde que la ligne, la juge de même ; celle qui cite un débit passe par la fonction.
--
-- Tout se joue dans des dossiers JETABLES du cabinet du dossier `test`, dans le dossier du client et dans un cabinet
-- jetable, au sein d'un bloc qui s'annule entièrement à la fin (`ANNULATION_ESSAI_GLOBALE`) ; chaque contrôle dans sa
-- sous-transaction, annulée elle aussi (`ANNULATION_ESSAI`, P0001). Le moteur d'étapes de `cotisationPersonnelle.sql` :
-- `jeu` (posé par le propriétaire et gardé), `controle` (joué sous un profil, jugé, annulé), `fait` (joué sous un
-- profil et gardé), `valeur` (une lecture, sous un profil, qui doit rendre exactement la valeur attendue) ; après
-- chaque étape qui écrit, les dix déclencheurs de la caisse, DIFFÉRÉS, se déclenchent (`set constraints … immediate`),
-- là où la production les juge, au COMMIT de chaque appel. Un refus se juge à son code ET à son message (motif LIKE).
-- Les identifiants jetables sont FIXES (préfixe `ca155e00`), désignés par leur nom entre accolades. Hors de l'outil
-- d'exécution, le fichier se joue en UNE transaction (`psql -1`). Aucune instruction de suppression ; toute mise à jour
-- porte son `where`.
--
-- ÉPROUVÉ LE 29/10/2026 SUR LA RÉPLIQUE DE L'ÉTAPE (la production à 159 migrations, son historique et ses neuf familles
-- égaux à ceux de la production), la migration appliquée comme l'outil l'appliquera : 232 verdicts justes et la ligne
-- d'information, rien n'est resté ; de même après les deux migrations d'A7, dans les trois ordres ; sans elle,
-- ESSAI_IMPOSSIBLE, rien d'écrit. Avec `caisseSuppression.sql`, l'essai de la frontière des encaissements et deux
-- sessions concurrentes, il juge les 203 mutations de la migration : 193 tuées, dix équivalentes, chacune avec sa
-- raison (HISTORIQUE.md, « LA CAISSE, EN BASE : LA MIGRATION `CAISSE` (C1, LIGNE 26.6) »). En production, il se
-- rejoue entier après l'application.
--
-- ÉTENDU LE 29/10/2026 (ligne 26.6, étape C1b : la migration `caisse_retrait_et_versement`, collée après celle-ci). Les
-- contrôles 100 à 163, sept dossiers jetables de plus (préfixe `ca155e00-0000-4000-8006`) : qui retire et remplace
-- (l'anonyme, un compte rattaché à rien, le client, le chef d'un autre cabinet, le chef) ; chaque refus du retrait et
-- du remplacement, dans l'ordre et sous ses mots ; ce que le retrait fait d'une recette, d'un apport, d'un prélèvement,
-- d'espèces rendues et d'un paiement (toutes les lignes qui citent l'opération) ; le remplacement — l'ancienne retirée,
-- la nouvelle et son `remplace_id`, l'écriture de l'une partie et celle de l'autre écrite, un genre ou un taux qui
-- change, la chaîne des versions ; la caisse jamais négative, par un retrait et par un remplacement qui ne passe sous
-- zéro qu'un instant (accepté) ou pour de bon (refusé) ; la frontière ; le versement d'espèces classé sur le compte de
-- la caisse du plan, au 530000 et au 531000 d'un plan décalé, refusé quand il rend la caisse négative, et le retrait
-- d'espèces pour elle ; un autre compte 53, l'engagement ; la restauration ; le catalogue. Une étape de genre « …2 » ne
-- se joue qu'avec cette migration : sans elle, une ligne dit qu'ils attendent (EN ATTENTE), et le reste rend, verdict
-- par verdict, ce qu'il rendait. Une étape « capture » lit, par le propriétaire, l'identifiant d'une opération que les
-- fonctions ont tiré, et le range sous un nom entre accolades.
--
-- ÉTENDU LE 30/10/2026 (ligne 26.6, étape C6 : la migration `especes_sans_mouvement`, PRÉPARÉE, pas appliquée — le
-- resserrement). Les contrôles 170 à 179, deux dossiers jetables de plus (préfixe `ca155e00-0000-4000-8009`) : un
-- encaissement en espèces ne cite aucun crédit — refusé à la fonction qui enregistre, pour le chef et pour le client
-- « Ventes » et « Banque », après tous ses refus (l'ordre : ceux de la fonction d'abord) ; de toute facture, source ou
-- non ; au rattachement par la fonction ; en direct par le propriétaire, à l'insertion et au rattachement, et sous la
-- session du super-administrateur au rattachement ; par le super-administrateur lui-même à l'insertion, sans l'instant de
-- création d'avant d'une ligne réinsérée — et admis : des espèces sans mouvement, un chèque sur le même crédit, la
-- restauration (une ligne réinsérée, son instant de création d'avant), la contre-passation qui cite le débit qui a rendu
-- l'argent, une contre-passation sans mouvement rattachée à ce débit ; le catalogue. Une étape de genre « …3 » ne se joue
-- qu'avec cette migration : sans elle, une ligne dit qu'elles attendent (EN ATTENTE) ; une étape de genre « …3h » (hier)
-- ne se joue que SANS elle — ce qu'elle remplace, le rattachement d'espèces à un crédit, que la caisse jugeait (74c), et
-- que la garde refuse désormais la première (74c, sous le genre « …3 »). Les espèces du 11/03 que le crédit du 12/03 a
-- remises (60b) naissent désormais par la restauration (60bb) : la fonction les refuserait avec la migration.
--
-- ÉTENDU LE 31/10/2026 (ligne 26.6, étape C8 : la migration `paiement_par_la_caisse`, PRÉPARÉE, pas appliquée). Les
-- contrôles 200 à 231, neuf dossiers jetables de plus (préfixe `ca155e00-0000-4000-800a`) : qui règle une pièce par la
-- caisse (l'anonyme, un compte rattaché à rien, le client, le chef d'un autre cabinet, le chef) ; chaque refus de
-- `regler_piece_par_la_caisse`, sous ses mots et son code, et dans l'ordre — la trésorerie, la pièce du dossier, son type,
-- l'exemplaire d'une facture source, la date, le montant, le sens (un achat, une vente, un avoir de chacun), le plafond
-- d'une pièce validée —, et la caisse négative par un paiement, dès l'appel, et par son retrait ; ce qui s'écrit
-- (l'opération, aucune ligne du
-- brouillon) ; la contrepartie, écrite par le chef sous la RLS, admise et refusée (son paiement, son compte, son sens, sa
-- part, sa pièce, un paiement retiré, une ligne sans pièce, la pièce sur un apport, le client), qui ne se modifie pas et
-- part avec son paiement ; la pièce gardée (ni note de frais ni pièce « autre », ni l'exemplaire d'une facture source, ni
-- un autre dossier, même le paiement retiré) ; l'ensemble reconnu d'une recette, étendu aux paiements de pièces de vente du
-- jour (le paiement qui manque, celui d'un achat, d'un autre jour, retiré ; l'ordre, après l'encaissement qui manque) ; LA
-- CAISSE BORNÉE PAR SON OUVERTURE — un mouvement d'avant l'ouverture ne se classe pas sur la caisse (par la fonction, sans
-- elle, en le déplaçant, la restauration exceptée), un mouvement déjà classé se retire et ne compte pas, ce qui reste d'un
-- dossier repris sans ligne de caisse, une reprise posée après coup qui viderait la caisse, une ouverture au crédit qui
-- quitte son dossier et y emporte la borne ; le catalogue. Une étape de
-- genre « …4 » ne se joue qu'avec cette migration : sans elle, une ligne dit qu'elles attendent (EN ATTENTE) ; une étape de
-- genre « …4h » ne se joue que SANS elle (162 : la liste des fonctions qui posent le réglage d'une opération, que le
-- paiement allonge), et peut porter avant ce suffixe celui d'une étape d'avant (« valeur24h »). Ce qui supprime — la
-- contrepartie que « Régénérer » reprend, la pièce qu'un paiement cite — se joue sur une réplique, dans
-- `caisseSuppression.sql`.
--
-- ÉTENDU LE 01/11/2026 (la relecture de C8 et C9 : le reste au centime, refus 9 bis de `regler_piece_par_la_caisse` ;
-- C9-Q1, sur la recommandation). Les contrôles 232 à 232w, deux dossiers jetables de plus (préfixe
-- `ca155e00-0000-4000-800b`) : le centime qui resterait se refuse et le montant exact se dit, d'un achat comme d'une vente ;
-- l'écart même (2 %) et son plafond (5 €) se refusent, un centime au-delà passe ; une pièce à valider aussi ; payée en
-- trop dans l'écart ; la pièce déjà réglée par ses autres paiements ; le reste se juge sur TOUS les paiements — un
-- mouvement rapproché (et plus quand il est remis à traiter), la part d'un virement groupé (et plus quand le mouvement ne
-- règle plus en groupe), ses paiements par la caisse (un retiré ne compte plus) ; une pièce en devise ne se juge pas ;
-- l'ordre, après le plafond d'une pièce validée et avant la caisse négative. La part d'un virement MIXTE, que la fonction
-- compte comme `classer_mouvement_par_encaissements` la juge, ne se monte pas ici (une facture d'avant la bascule, son
-- exemplaire et le classement d'un crédit par ses encaissements) : le module la juge (`paiementParLaCaisse.test.ts`), et la
-- garde de tête de la migration épingle `encaissement_justifie_son_mouvement` à son empreinte.
--
-- ÉTENDU LE 01/11/2026 (ligne 26.6, étape C10 : la migration `caisse_du_client`, PRÉPARÉE, pas appliquée — le droit
-- « Caisse » d'un accès client). Les contrôles 240 à 267, huit dossiers jetables de plus (préfixe `ca155e00-0000-4000-800c`)
-- et les accès du client de l'essai : sa saisie sur un dossier exonéré ou en franchise — l'apport, la recette sous la
-- nature que le cabinet a fixée, l'écriture que la base compose (aucune envoyée), son origine et son auteur ; ses refus
-- neufs, dans l'ordre (la nature choisie, absente, sans produit ; l'écriture envoyée ; l'ensemble du jour, sans numéro de
-- facture) ; l'accès sans la case, et la case restaurée sur un dossier redevable (23514, avant toute lecture) ; le
-- paiement d'une pièce et son reste au centime, sous les mots du client ; le retrait et le remplacement de ses seules
-- opérations ; la saisie d'un mois ; la caisse jamais négative ; la frontière ; ce qu'il lit — la policy (toute la caisse
-- de son dossier, rien d'ailleurs, ni le brouillon), `caisse_du_client` jour par jour, ce qu'elle ne rend pas, ses refus ;
-- la nature, jugée à l'écriture par sa garde ; le catalogue. Une étape de genre « …5 » ne se joue qu'avec cette
-- migration : sans elle, une ligne dit qu'elles attendent (EN ATTENTE) ; une de genre « …5h » ne se joue que SANS elle
-- (97c : les deux policies d'hier, que la lecture du client porte à trois, 267). Les gardes de la case et du statut se
-- jouent dans `droitsAcces.sql`, la lecture par profil dans `rls.sql`, les deux sessions concurrentes sur une réplique.
--
-- ÉTENDU LE 04/11/2026 (C12B-Q1 : la migration `correction_du_paiement_par_la_caisse`, PRÉPARÉE, pas appliquée — corriger un
-- paiement en espèces d'un seul geste). Les contrôles 270 à 289, quatre dossiers jetables de plus (préfixe
-- `ca155e00-0000-4000-800d`) : qui corrige (l'anonyme, un compte rattaché à rien, le client sans accès, sans la case, sur un
-- dossier redevable, le chef d'un autre cabinet, le chef) ; chaque refus de `remplacer_paiement_par_la_caisse`, sous ses mots
-- et son code, et dans l'ordre — ceux du retrait sur l'ancien (l'opération, le client et ses propres paiements, le paiement
-- retiré, la frontière à la date de l'ancien), le genre, puis ceux de `regler_piece_par_la_caisse` sur le nouveau (la
-- trésorerie, la date — l'ouverture, la frontière à la date du nouveau —, le montant, le sens, le plafond d'une pièce validée,
-- que l'ancien ne gonfle plus, le reste au centime sous les mots du cabinet et du client), la caisse négative par le nouveau
-- et par le retrait de l'ancien ; ce qui s'écrit (l'ancien retiré avec sa contrepartie, le nouveau, sa pièce, son lien, son
-- origine, aucune ligne ; la chaîne des versions ; le client, puis le chef sur le paiement du client) ; ce qui tient (la
-- contrepartie du nouveau s'écrit, celle de l'ancien non ; la pièce payée reste d'achat ou de vente ; la caisse qui ne passe
-- sous zéro qu'un instant ; l'ensemble du jour d'une recette suit le paiement corrigé) ; le catalogue. Une étape de genre
-- « …6 » ne se joue qu'avec cette migration : sans elle, une ligne dit qu'elles attendent (EN ATTENTE) ; une de genre « …6h »
-- ne se joue que SANS elle (162 : la liste des fonctions qui posent le réglage d'une opération, que la correction allonge —
-- « valeur46h »). La lecture par profil se joue dans le bloc CQ de `rls.sql`, le filet de la validation dans
-- `validationDesPaiementsParLaCaisse.sql`. Joué sur la réplique de l'étape (la production du jour, 170 migrations), par le
-- propriétaire, en une transaction : sans la migration, 605 verdicts justes, 0 en faute, la ligne EN ATTENTE (90 étapes) ;
-- avec elle, 678 justes, 0 en faute ; le texte d'avant sur la base munie : 162 seul en faute. Vingt-cinq mutations de la
-- migration : vingt-deux mordent ici ou dans les trois autres essais, 273d et 275c ajoutés pour deux d'entre elles (seul
-- l'ordre les distingue) ; les deux verrous et le droit d'exécution, que les privilèges par défaut donnent déjà, survivent.
--
-- ÉTENDU LE 04/11/2026 (C12A-Q1 : « Ma caisse » offre au praticien la saisie d'un mois, sans migration). Les contrôles 268 à
-- 268l, deux dossiers jetables de plus (préfixe `ca155e00-0000-4000-800e`) : le mois du client sur son dossier exonéré, FAIT
-- (un apport, trois recettes, un prélèvement placé avant l'apport dans la saisie — ni catégorie, ni taux, ni écriture),
-- ce qui s'en écrit (l'origine, l'auteur, la nature fixée, l'écriture que la base compose) et sa caisse lue jour par jour ;
-- refusé quand il viderait la caisse à sa fin, ou qu'une opération envoie une écriture ; au client sans la case, avant même
-- d'en lire la forme ; à un compte rattaché à rien ; sur un dossier en engagement dont l'accès porte la case (la raison
-- que l'onglet Accès dit, C11-Q2). Genre « …5 » : la migration `caisse_du_client` en base. Joué sur une copie de la
-- réplique de l'étape (la production du jour, 170 migrations), par le propriétaire, en une transaction : 614 verdicts
-- justes, 0 en faute, la ligne EN ATTENTE de C12B-Q1 (90 étapes) ; le texte d'avant, 605 justes.
--
-- REVU LE 13/11/2026 (MCB1, `comptes_bancaires`, en production depuis le 12/11/2026 : un mouvement ne quitte plus son
-- dossier). 72g, 72h et 218j déplaçaient un mouvement classé sur la caisse dans un autre dossier pour juger la caisse qu'il
-- quitte ; la garde du compte bancaire le refuse désormais avant elle : 72g et 218j (le propriétaire compris) attendent
-- son refus, 23503, et 72h, qui emporte le compte du dossier d'arrivée, celui d'un changement de compte, 23514. Joué sur une
-- copie de la réplique mère amenée au niveau de l'export (217 migrations, la production du jour) : 686 justes, 0 en faute,
-- la base munie du commentaire que C12B-Q1 pose (la réplique mère, tirée du catalogue, ne porte pas les commentaires
-- d'avant elle, que la signature ne lit pas : sans lui, 289b seul en faute, sur la réplique seulement). Deux mutations de
-- `poser_compte_bancaire` mordent : le dossier jugé à l'insertion seulement (72g, 218j) ; le changement de compte admis (72h).
--
-- ÉTENDU LE 14/12/2026 (CAISSE-NUM (A) : la n° 49, `numero_de_la_facture_tu_au_client`, appliquée par l'outil le même jour,
-- en production depuis (318) : supabase/schema/20261214145507_numero_de_la_facture_tu_au_client.sql ; son retour :
-- supabase/preparees/retour/). Les contrôles
-- 290 à 290e, sur B10 (basculé, exonéré, l'accès « Caisse » du client d'essai sans « Ventes ») : l'exemplaire de sa facture
-- source, réinséré par le super-administrateur ; le client sans « Ventes » qui le paie en espèces lit le refus n° 5 SANS le
-- numéro de la facture, au même rang (avant la date) ; le chef, et le même client muni de « Ventes » (le temps du contrôle),
-- le lisent sous le numéro, comme hier. Genre « …7 » : la préparée 49 en base (son corps porte la phrase neuve, lue sans son apostrophe : le source la double) ; sans elle,
-- une ligne dit qu'ils attendent (EN ATTENTE) ; « …7h », l'étape d'hier qu'elle remplace (le client sans « Ventes » sous le
-- numéro), ne se joue que sans elle.
--
-- REVU LE 01/01/2027 : L'ANNÉE DE L'ESSAI. Sa garde le disait impossible hors de 2026 (« les dates de l'essai sont à
-- avancer »). Ses dates restent écrites dans leurs années de RÉFÉRENCE — 2026, l'année de ses caisses (ouvertures,
-- opérations, mouvements, pièces et factures, du 1er janvier au 21 mars), 2025, l'exercice que ses dossiers figés
-- valident et les à-nouveaux d'avant — et se jouent DÉCALÉES sur l'année qui précède celle du jour à Paris
-- (`annee_de_l_essai`) : un exercice entièrement passé quel que soit le jour, le 1er janvier compris (une opération de
-- caisse ne se date pas dans l'avenir, et le 01/01/2027 une date de mars de l'année en cours l'était), et clos, que la
-- validation accepte ; « demain » reste le lendemain du jour à Paris. 2026 devient cette année-là, 2025 et 2024 les deux
-- d'avant, dans la requête, l'attendu et le libellé de chaque étape (une année de quatre chiffres entre deux
-- non-chiffres — une date, « le 15/03/2026 », un exercice, un numéro de facture « F2026-0001 » ; le « 30 février » reste
-- un jour qui n'existe pas), avant que les identifiants y entrent ; la facture de `{FACTURE}` se date du 1er mars de
-- cette année-là, et le dossier du client n'a pas d'à-nouveaux après son 3 mars. Tout au long de 2027 le décalage est
-- nul et l'essai se joue tel qu'il est écrit. Le banc de lib/caisse.ts (src/test/essaiCaisse.ts) rejoue les étapes
-- telles qu'elles sont écrites, à son jour fixe de 2026. Joué le 01/01/2027 sur une copie de la réplique (352
-- migrations), au jour réel (01/01/2027) et sous six horloges (libfaketime : 31/12/2027, 01/01/2028, 29/02/2028,
-- 31/12/2029 — l'année de l'essai bissextile —, 15/01/2030, 15/06/2031) : 695 justes, 0 en faute ; de même quand le
-- client a aussi un accès à `test`, comme en production. Deux mutations d'`enregistrer_operation_caisse` mordent, au
-- jour réel et sous l'horloge du 01/03/2029 : l'ouverture jugée un jour plus tôt (15), la frontière de la validation
-- exclue (16, 16b).
do $essai$
declare
  chef uuid := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client uuid := '797fe440-df8d-4b8e-828b-d148927bfd60';
  -- Le chef d'un autre cabinet : l'autre compte client d'essai (celui d'especesDuClientHorsDesReprises.sql), fait chef d'un
  -- cabinet jetable. Jamais le compte client d'essai, qui reçoit des accès plus bas : depuis la préparée 46 (ACCEQ,
  -- `acces_client_hors_de_l_equipe`), le compte d'une équipe ne reçoit plus d'accès client.
  autre_compte uuid := '83dfdfdd-8d8a-4cb6-a791-8443e60e1d3b';
  inconnu uuid := gen_random_uuid();
  dossier_test uuid := '001c7ed7-c23b-4590-901e-693489f8af24';
  dossier_client uuid; cabinet uuid;
  demain text := to_char((now() at time zone 'Europe/Paris')::date + 1, 'YYYY-MM-DD');
  -- L'année de l'essai (l'en-tête) : celle qui précède le jour à Paris, et le décalage de ses années de référence.
  annee_de_l_essai constant integer := extract(year from (now() at time zone 'Europe/Paris'))::integer - 1;
  decalage constant integer := annee_de_l_essai - 2026;
  champ integer; rang integer; reference integer;
  declencheurs text := 'operations_caisse_jamais_negative, lignes_bancaires_caisse_jamais_negative_insertion, '
    || 'lignes_bancaires_caisse_jamais_negative_modification, lignes_bancaires_caisse_jamais_negative_suppression, '
    || 'encaissements_factures_caisse_jamais_negative_insertion, encaissements_factures_caisse_jamais_negative_modification, '
    || 'encaissements_factures_caisse_jamais_negative_suppression, a_nouveaux_caisse_jamais_negative_insertion, '
    || 'a_nouveaux_caisse_jamais_negative_modification, a_nouveaux_caisse_jamais_negative_suppression';
  immediat text := 'set constraints ' || declencheurs || ' immediate';
  differe text := 'set constraints ' || declencheurs || ' deferred';
  facture text := $f$jsonb_build_object('tiers_nom', 'ESSAI', 'tiers_siret', '12345678900012', 'emetteur_nom', 'ESSAI',
    'montant_ht', 1000, 'montant_tva', 200, 'montant_ttc', 1200, 'date_emission', '$f$ || to_char(make_date(annee_de_l_essai, 3, 1), 'YYYY-MM-DD') || $f$', 'nature_operation', 'services'),
    jsonb_build_array(jsonb_build_object('designation', 'x', 'quantite', 1, 'prix_unitaire_ht', 1000, 'taux_tva', 20)), true$f$;
  ids jsonb;
  etapes text[];
  etape text[];
  -- La migration de l'étape C1b : ses deux fonctions en base. Sans elle, ses étapes (genre « …2 ») attendent.
  c1b boolean := to_regprocedure('public.retirer_operation_caisse(uuid, uuid)') is not null
    and to_regprocedure('public.remplacer_operation_caisse(uuid, uuid, text, date, numeric, uuid, numeric, uuid[], jsonb)') is not null;
  -- La migration de l'étape C6 : la règle des espèces dans la garde des encaissements. Sans elle, ses étapes (genre « …3 »)
  -- attendent ; avec elle, celles qu'elle remplace (genre « …3h ») se taisent.
  c6 boolean := exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.garder_encaissement_facture()')
                         and p.prosrc like '%Un encaissement en espèces ne cite aucun crédit du relevé%');
  -- La migration de l'étape C8 : la fonction du paiement d'une pièce par la caisse. Sans elle, ses étapes (genre « …4 »)
  -- attendent ; avec elle, celles qu'elle remplace (genre « …4h ») se taisent.
  c8 boolean := to_regprocedure('public.regler_piece_par_la_caisse(uuid, uuid, date, numeric)') is not null;
  -- La migration de l'étape C10 : la caisse lue par le client. Sans elle, ses étapes (genre « …5 ») attendent ; avec elle,
  -- celles qu'elle remplace (genre « …5h ») se taisent.
  c10 boolean := to_regprocedure('public.caisse_du_client(uuid, integer)') is not null;
  -- La migration de C12B-Q1 : la correction d'un paiement par la caisse. Sans elle, ses étapes (genre « …6 ») attendent ; avec
  -- elle, celles qu'elle remplace (genre « …6h ») se taisent.
  c12 boolean := to_regprocedure('public.remplacer_paiement_par_la_caisse(uuid, uuid, date, numeric)') is not null;
  -- La préparée 49 (CAISSE-NUM) : le refus n° 5 du paiement, sans le numéro, au client sans « Ventes ». Sans elle, ses étapes
  -- (genre « …7 ») attendent ; avec elle, celle qu'elle remplace (genre « …7h ») se tait.
  c49 boolean := exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.regler_piece_par_la_caisse(uuid, uuid, date, numeric)')
                          and p.prosrc like '%sur la facture, par ton cabinet.%');
  en_attente7 integer := 0; remplacees7 integer := 0;
  -- La préparée 61 (MOUV-DATE-Q1) : la date et le montant d'un mouvement classé ne changent plus. Sans elle, ses étapes (genre
  -- « …8 ») attendent ; avec elle, celles qu'elle remplace (genre « …8h ») se taisent.
  c61 boolean := to_regprocedure('public.garder_date_et_montant_d_un_mouvement_ecrit()') is not null;
  en_attente8 integer := 0; remplacees8 integer := 0;
  -- La préparée 74 (CAISSE74, `caisse_hors_des_pieces_reglees_par_le_releve`) : une pièce que le relevé règle déjà ne se paie plus
  -- par la caisse (8 bis, 23514). Sans elle, ses étapes (genre « …9 ») attendent ; avec elle, celles qu'elle remplace (« …9h ») se
  -- taisent. Le reste de la 74 se juge dans supabase/essais/caisseHorsDesPiecesRegleesParLeReleve.sql.
  c74 boolean := exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.regler_piece_par_la_caisse(uuid, uuid, date, numeric)')
                          and position('réglerait deux fois' in p.prosrc) > 0);
  en_attente9 integer := 0; remplacees9 integer := 0;
  genre text; en_attente integer := 0; en_attente3 integer := 0; remplacees integer := 0;
  en_attente4 integer := 0; remplacees4 integer := 0;
  en_attente5 integer := 0; remplacees5 integer := 0;
  en_attente6 integer := 0; remplacees6 integer := 0;
  cle text; valeur text; s text;
  accepte boolean; code_recu text; message text; obs text;
  avant text; apres text;
  verdicts jsonb := '[]'::jsonb;
begin
  if to_regclass('public.operations_caisse') is null
     or to_regprocedure('public.enregistrer_operation_caisse(uuid, text, date, numeric, uuid, numeric, uuid[], jsonb)') is null then
    raise exception 'ESSAI_IMPOSSIBLE : la migration caisse n''est pas en base';
  end if;
  select m.dossier_id into dossier_client from memberships m join dossiers d on d.id = m.dossier_id
   where m.user_id = client and d.mode_comptable = 'tresorerie'
     and not exists (select 1 from exercices_valides v where v.dossier_id = d.id)
     and not exists (select 1 from a_nouveaux a where a.dossier_id = d.id and a.date > make_date(annee_de_l_essai, 3, 3))
   order by m.dossier_id limit 1;
  select cabinet_id into cabinet from dossiers where id = dossier_test;
  if dossier_client is null or cabinet is null
     or not exists (select 1 from super_admins where user_id = chef)
     or not exists (select 1 from cabinet_admins where user_id = chef and cabinet_id = cabinet and role = 'comptable_en_chef')
     or not exists (select 1 from dossiers d where d.id = dossier_client and d.cabinet_id = cabinet)
     or exists (select 1 from cabinet_admins where user_id = client)
     or exists (select 1 from cabinet_admins where user_id = autre_compte) or exists (select 1 from super_admins where user_id = autre_compte)
     or exists (select 1 from dossiers where id::text like 'ca155e00-%') then
    raise exception 'ESSAI_IMPOSSIBLE : jeu de départ introuvable, ou dossier jetable déjà présent';
  end if;

  ids := jsonb_build_object('CAB', cabinet, 'DC', dossier_client, 'CHEF', chef, 'CLIENT', client, 'AUTRE_COMPTE', autre_compte,
      'DEMAIN', demain, 'FACTURE', facture)
    || jsonb_build_object(
      'T', 'ca155e00-0000-4000-8000-000000000001', 'A', 'ca155e00-0000-4000-8000-000000000002',
      'E', 'ca155e00-0000-4000-8000-000000000003', 'V', 'ca155e00-0000-4000-8000-000000000004',
      'O', 'ca155e00-0000-4000-8000-000000000005', 'B', 'ca155e00-0000-4000-8000-000000000006',
      'R', 'ca155e00-0000-4000-8000-000000000007', 'L', 'ca155e00-0000-4000-8000-000000000008',
      'DA', 'ca155e00-0000-4000-8000-000000000009', 'G', 'ca155e00-0000-4000-8000-00000000000a',
      'P', 'ca155e00-0000-4000-8000-00000000000b',
      'AUTRE', 'ca155e00-0000-4000-8000-0000000000ca')
    || jsonb_build_object(
      'KT', 'ca155e00-0000-4000-8001-000000000001', 'KTC', 'ca155e00-0000-4000-8001-000000000002',
      'KA', 'ca155e00-0000-4000-8001-000000000003', 'KB', 'ca155e00-0000-4000-8001-000000000004',
      'KO', 'ca155e00-0000-4000-8001-000000000005', 'KL', 'ca155e00-0000-4000-8001-000000000006',
      'KCOM', 'ca155e00-0000-4000-8001-000000000007', 'KV', 'ca155e00-0000-4000-8001-000000000008',
      'KR', 'ca155e00-0000-4000-8001-000000000009', 'KDA', 'ca155e00-0000-4000-8001-00000000000a',
      'KG', 'ca155e00-0000-4000-8001-00000000000b', 'KSANS', 'ca155e00-0000-4000-8001-00000000000c')
    || jsonb_build_object(
      'MV1', 'ca155e00-0000-4000-8002-000000000001', 'MD1', 'ca155e00-0000-4000-8002-000000000002',
      'MB1', 'ca155e00-0000-4000-8002-000000000003', 'MB2', 'ca155e00-0000-4000-8002-000000000004',
      'MB3', 'ca155e00-0000-4000-8002-000000000005', 'MR1', 'ca155e00-0000-4000-8002-000000000006',
      'MP1', 'ca155e00-0000-4000-8002-000000000007',
      'PR', 'ca155e00-0000-4000-8003-000000000001', 'PT', 'ca155e00-0000-4000-8003-000000000002')
    || jsonb_build_object(
      'X1', 'ca155e00-0000-4000-8004-000000000001', 'X2', 'ca155e00-0000-4000-8004-000000000002',
      'X3', 'ca155e00-0000-4000-8004-000000000003', 'X4', 'ca155e00-0000-4000-8004-000000000004',
      'X5', 'ca155e00-0000-4000-8004-000000000005', 'X6', 'ca155e00-0000-4000-8004-000000000006',
      'X7', 'ca155e00-0000-4000-8004-000000000007', 'X8', 'ca155e00-0000-4000-8004-000000000008',
      'X9', 'ca155e00-0000-4000-8004-000000000009')
    || jsonb_build_object(
      'AN1', 'ca155e00-0000-4000-8005-000000000001', 'AN2', 'ca155e00-0000-4000-8005-000000000002',
      'AN3', 'ca155e00-0000-4000-8005-000000000003', 'AN4', 'ca155e00-0000-4000-8005-000000000004',
      'AN5', 'ca155e00-0000-4000-8005-000000000005', 'AN6', 'ca155e00-0000-4000-8005-000000000006')
    -- L'étape C1b : sept dossiers (le retrait, le remplacement, le versement, un plan décalé, la frontière, la
    -- restauration, un dossier assujetti), leurs catégories, leurs mouvements, une pièce, quatre opérations restaurées.
    || jsonb_build_object(
      'R1', 'ca155e00-0000-4000-8006-000000000001', 'R2', 'ca155e00-0000-4000-8006-000000000002',
      'R3', 'ca155e00-0000-4000-8006-000000000003', 'R4', 'ca155e00-0000-4000-8006-000000000004',
      'R5', 'ca155e00-0000-4000-8006-000000000005', 'R6', 'ca155e00-0000-4000-8006-000000000006',
      'R7', 'ca155e00-0000-4000-8006-000000000007',
      'KR1', 'ca155e00-0000-4000-8006-000000000011', 'KR2', 'ca155e00-0000-4000-8006-000000000012',
      'KR6', 'ca155e00-0000-4000-8006-000000000016', 'KR7', 'ca155e00-0000-4000-8006-000000000017')
    || jsonb_build_object(
      'V1', 'ca155e00-0000-4000-8007-000000000001', 'V2', 'ca155e00-0000-4000-8007-000000000002',
      'V3', 'ca155e00-0000-4000-8007-000000000003', 'V4', 'ca155e00-0000-4000-8007-000000000004',
      'V5', 'ca155e00-0000-4000-8007-000000000005', 'V6', 'ca155e00-0000-4000-8007-000000000006',
      'V7', 'ca155e00-0000-4000-8007-000000000007', 'PR6', 'ca155e00-0000-4000-8007-000000000010',
      'Y1', 'ca155e00-0000-4000-8008-000000000001', 'Y2', 'ca155e00-0000-4000-8008-000000000002',
      'Y3', 'ca155e00-0000-4000-8008-000000000003', 'Y4', 'ca155e00-0000-4000-8008-000000000004')
    -- L'étape C6 : deux dossiers (S6, basculé, et N6, qui ne l'est pas) et leurs mouvements — un crédit et un débit de
    -- S6, un crédit de N6. (Aucun point-virgule dans ce bloc : src/test/essaiCaisse.ts lit les identifiants jusqu'au premier.)
    || jsonb_build_object(
      'S6', 'ca155e00-0000-4000-8009-000000000001', 'N6', 'ca155e00-0000-4000-8009-000000000002',
      'MS1', 'ca155e00-0000-4000-8009-000000000011', 'MS3', 'ca155e00-0000-4000-8009-000000000013',
      'MN1', 'ca155e00-0000-4000-8009-000000000021')
    -- L'étape C8 : neuf dossiers (P8, le paiement - E8, en engagement - B8, basculé - O8, repris avec sa caisse - Z8, repris
    -- sans ligne de caisse - W8, sans reprise - Y8, repris avec 10 € en caisse - G8, repris avec sa caisse au crédit - H8,
    -- sans reprise), deux catégories, quatorze pièces, sept mouvements, huit à-nouveaux. (Aucun point-virgule ici non plus.)
    || jsonb_build_object(
      'P8', 'ca155e00-0000-4000-800a-000000000001', 'E8', 'ca155e00-0000-4000-800a-000000000002',
      'B8', 'ca155e00-0000-4000-800a-000000000003', 'O8', 'ca155e00-0000-4000-800a-000000000004',
      'Z8', 'ca155e00-0000-4000-800a-000000000005', 'W8', 'ca155e00-0000-4000-800a-000000000006',
      'Y8', 'ca155e00-0000-4000-800a-000000000007', 'QEX', 'ca155e00-0000-4000-800a-00000000002e',
      'K8', 'ca155e00-0000-4000-800a-000000000011', 'KB8', 'ca155e00-0000-4000-800a-000000000012')
    || jsonb_build_object(
      'QA', 'ca155e00-0000-4000-800a-000000000021', 'QV', 'ca155e00-0000-4000-800a-000000000022',
      'QE', 'ca155e00-0000-4000-800a-000000000023', 'QAA', 'ca155e00-0000-4000-800a-000000000024',
      'QVA', 'ca155e00-0000-4000-800a-000000000025', 'QN', 'ca155e00-0000-4000-800a-000000000026',
      'QO', 'ca155e00-0000-4000-800a-000000000027', 'QE8', 'ca155e00-0000-4000-800a-000000000028',
      'QB1', 'ca155e00-0000-4000-800a-000000000029', 'QB2', 'ca155e00-0000-4000-800a-00000000002a',
      'QO8', 'ca155e00-0000-4000-800a-00000000002b', 'QV8', 'ca155e00-0000-4000-800a-00000000002c',
      'QDA', 'ca155e00-0000-4000-800a-00000000002d')
    || jsonb_build_object(
      'MO1', 'ca155e00-0000-4000-800a-000000000031', 'MO2', 'ca155e00-0000-4000-800a-000000000032',
      'MO3', 'ca155e00-0000-4000-800a-000000000033', 'MO4', 'ca155e00-0000-4000-800a-000000000034',
      'MZ1', 'ca155e00-0000-4000-800a-000000000035', 'MZ2', 'ca155e00-0000-4000-800a-000000000036',
      'AO1', 'ca155e00-0000-4000-800a-000000000041', 'AO2', 'ca155e00-0000-4000-800a-000000000042',
      'AZ1', 'ca155e00-0000-4000-800a-000000000043', 'AZ2', 'ca155e00-0000-4000-800a-000000000044',
      'AY1', 'ca155e00-0000-4000-800a-000000000045', 'AY2', 'ca155e00-0000-4000-800a-000000000046')
    || jsonb_build_object(
      'G8', 'ca155e00-0000-4000-800a-000000000008', 'H8', 'ca155e00-0000-4000-800a-000000000009',
      'MG1', 'ca155e00-0000-4000-800a-000000000037', 'AG1', 'ca155e00-0000-4000-800a-000000000047',
      'AG2', 'ca155e00-0000-4000-800a-000000000048')
    -- La relecture du 01/11/2026 (le reste au centime, 9 bis) : deux dossiers (R9, qui ne rejoue que le relevé que ce banc
    -- connaît - G9, le virement groupé), neuf pièces, trois mouvements rapprochés. (Aucun point-virgule ici non plus.)
    || jsonb_build_object(
      'R9', 'ca155e00-0000-4000-800b-000000000001', 'G9', 'ca155e00-0000-4000-800b-000000000002',
      'RA', 'ca155e00-0000-4000-800b-000000000011', 'RB', 'ca155e00-0000-4000-800b-000000000012',
      'RC', 'ca155e00-0000-4000-800b-000000000013', 'RD', 'ca155e00-0000-4000-800b-000000000014',
      'RE', 'ca155e00-0000-4000-800b-000000000015', 'RF', 'ca155e00-0000-4000-800b-000000000016',
      'RG', 'ca155e00-0000-4000-800b-000000000017', 'RH', 'ca155e00-0000-4000-800b-000000000018',
      'GA', 'ca155e00-0000-4000-800b-000000000019',
      'MRB', 'ca155e00-0000-4000-800b-000000000021', 'MRF', 'ca155e00-0000-4000-800b-000000000022',
      'MGA', 'ca155e00-0000-4000-800b-000000000023')
    -- L'étape C10 : huit dossiers (X10, exonéré - F10, en franchise - R10, redevable - Z10, dont l'accès ne porte pas la
    -- case - N10, sans nature - B10, basculé - V10, dont 2025 est validé - W10, dont la nature a perdu son produit), leurs
    -- catégories, les huit accès du client, deux pièces, une opération restaurée, un retrait au distributeur, et l'auteur
    -- d'un autre accès. (Aucun point-virgule ici non plus.)
    || jsonb_build_object(
      'X10', 'ca155e00-0000-4000-800c-000000000001', 'F10', 'ca155e00-0000-4000-800c-000000000002',
      'R10', 'ca155e00-0000-4000-800c-000000000003', 'Z10', 'ca155e00-0000-4000-800c-000000000004',
      'N10', 'ca155e00-0000-4000-800c-000000000005', 'B10', 'ca155e00-0000-4000-800c-000000000006',
      'V10', 'ca155e00-0000-4000-800c-000000000007', 'W10', 'ca155e00-0000-4000-800c-000000000008',
      'KX10', 'ca155e00-0000-4000-800c-000000000011', 'KX10C', 'ca155e00-0000-4000-800c-000000000012',
      'KF10', 'ca155e00-0000-4000-800c-000000000013', 'KZ10', 'ca155e00-0000-4000-800c-000000000014',
      'KR10', 'ca155e00-0000-4000-800c-000000000015', 'KB10', 'ca155e00-0000-4000-800c-000000000016',
      'KV10', 'ca155e00-0000-4000-800c-000000000017', 'KW10', 'ca155e00-0000-4000-800c-000000000018')
    || jsonb_build_object(
      'AX10', 'ca155e00-0000-4000-800c-000000000021', 'AF10', 'ca155e00-0000-4000-800c-000000000022',
      'AN10', 'ca155e00-0000-4000-800c-000000000023', 'AB10', 'ca155e00-0000-4000-800c-000000000024',
      'AV10', 'ca155e00-0000-4000-800c-000000000025', 'AW10', 'ca155e00-0000-4000-800c-000000000026',
      'AZ10', 'ca155e00-0000-4000-800c-000000000027', 'AR10', 'ca155e00-0000-4000-800c-000000000028',
      'QX10', 'ca155e00-0000-4000-800c-000000000031', 'QXV10', 'ca155e00-0000-4000-800c-000000000032',
      'QXB10', 'ca155e00-0000-4000-800c-000000000033',
      'OX10Y', 'ca155e00-0000-4000-800c-000000000041', 'MX10', 'ca155e00-0000-4000-800c-000000000051',
      'AUTRE10', 'ca155e00-0000-4000-800c-0000000000ca')
    -- C12B-Q1 : quatre dossiers (XQ, exonéré, la case du client - EQ, en engagement - VQ, 2025 validé - OQ, repris), une
    -- catégorie, dix pièces, l'accès du client, deux à-nouveaux, deux paiements réinsérés, l'auteur d'un autre accès.
    || jsonb_build_object(
      'XQ', 'ca155e00-0000-4000-800d-000000000001', 'EQ', 'ca155e00-0000-4000-800d-000000000002',
      'VQ', 'ca155e00-0000-4000-800d-000000000003', 'OQ', 'ca155e00-0000-4000-800d-000000000004',
      'KXQ', 'ca155e00-0000-4000-800d-000000000011', 'AXQ', 'ca155e00-0000-4000-800d-000000000031',
      'AOQ1', 'ca155e00-0000-4000-800d-000000000041', 'AOQ2', 'ca155e00-0000-4000-800d-000000000042',
      'PQY', 'ca155e00-0000-4000-800d-000000000051', 'PEQ', 'ca155e00-0000-4000-800d-000000000052',
      'AUTREQ', 'ca155e00-0000-4000-800d-0000000000ca')
    || jsonb_build_object(
      'QQA', 'ca155e00-0000-4000-800d-000000000021', 'QQB', 'ca155e00-0000-4000-800d-000000000022',
      'QQC', 'ca155e00-0000-4000-800d-000000000023', 'QQV', 'ca155e00-0000-4000-800d-000000000024',
      'QQY', 'ca155e00-0000-4000-800d-000000000025', 'QQE', 'ca155e00-0000-4000-800d-000000000026',
      'QQ5', 'ca155e00-0000-4000-800d-000000000027', 'QQ5B', 'ca155e00-0000-4000-800d-000000000028',
      'QQ6', 'ca155e00-0000-4000-800d-000000000029', 'QQO', 'ca155e00-0000-4000-800d-00000000002a')
    -- C12A-Q1 : deux dossiers (M10, exonéré, où le client saisit un mois - EM10, en engagement, l'accès portant la case), leur
    -- catégorie, les deux accès du client. (Aucun point-virgule ici non plus.)
    || jsonb_build_object(
      'M10', 'ca155e00-0000-4000-800e-000000000001', 'EM10', 'ca155e00-0000-4000-800e-000000000002',
      'KM10', 'ca155e00-0000-4000-800e-000000000011', 'KEM10', 'ca155e00-0000-4000-800e-000000000012',
      'AM10', 'ca155e00-0000-4000-800e-000000000021', 'AEM10', 'ca155e00-0000-4000-800e-000000000022');

  select string_agg(n::text, '/') into avant from (values
    ((select count(*) from dossiers)), ((select count(*) from operations_caisse)), ((select count(*) from ecritures_brouillon)),
    ((select count(*) from lignes_bancaires)), ((select count(*) from a_nouveaux)), ((select count(*) from exercices_valides)),
    ((select count(*) from encaissements_factures)), ((select count(*) from encaissements_factures_taux)),
    ((select count(*) from factures_emises)), ((select count(*) from categories)), ((select count(*) from pieces)),
    ((select count(*) from cabinets)), ((select count(*) from cabinet_admins)), ((select count(*) from facture_lignes)),
    ((select count(*) from facture_numerotation)), ((select count(*) from plan_comptable_dossier)),
    ((select count(*) from memberships))
  ) as t(n);

  -- Une étape : {genre, contrôle, qui, requête, code attendu, message attendu (motif LIKE) ou valeur attendue}.
  etapes := array[
    -- ══ Le jeu : les dossiers jetables, leurs catégories, leurs mouvements, leurs pièces, une ouverture ══════════
    array['jeu', 'dossiers jetables', 'postgres', $q$insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, statut_tva, ventes_par_les_factures) values
      ('{T}', 'ESSAI CAISSE T', '{CAB}', 'tresorerie', '455000', null, false), ('{A}', 'ESSAI CAISSE A', '{CAB}', 'tresorerie', '455000', 'redevable', false),
      ('{E}', 'ESSAI CAISSE E', '{CAB}', 'engagement', '455000', null, false), ('{V}', 'ESSAI CAISSE V', '{CAB}', 'tresorerie', '455000', null, false),
      ('{O}', 'ESSAI CAISSE O', '{CAB}', 'tresorerie', '455000', null, false), ('{B}', 'ESSAI CAISSE B', '{CAB}', 'tresorerie', '455000', null, true),
      ('{R}', 'ESSAI CAISSE R', '{CAB}', 'tresorerie', '455000', null, false), ('{L}', 'ESSAI CAISSE L', '{CAB}', 'tresorerie', '455000', null, false),
      ('{G}', 'ESSAI CAISSE G', '{CAB}', 'tresorerie', '455000', null, false), ('{P}', 'ESSAI CAISSE P', '{CAB}', 'tresorerie', '455000', null, false)$q$, '', ''],
    -- La numérotation qui continue (étape A9a, préparée) : le cabinet valide dans la série de son mandataire (M, MA) ; les
    -- dossiers de cet essai lui posent la série d'hier (F, A), celle du client prenant C et D, pour que les numéros qu'il
    -- éprouve restent ceux d'hier (la série de qui valide s'éprouve dans numerotationContinue.sql). Sans la migration, rien.
    array['jeu', 'A9a : la série d''hier au cabinet', 'postgres', $q$do $a9a$
      declare d uuid; m record;
      begin
        if to_regprocedure('public.fixer_modele_numerotation(uuid, text, text, text, boolean, integer, integer)') is null then
          return;
        end if;
        execute 'set local role authenticated';
        perform set_config('request.jwt.claims', '{"sub":"bd6bd047-0ef0-4c9d-a319-1b642aaf2162","role":"authenticated"}', true);
        for d in select x.id from public.dossiers x
                  where x.id::text like 'ca155e00-0000-4000-%'
                    and not exists (select 1 from public.modeles_numerotation y where y.dossier_id = x.id)
                  order by x.id loop
          for m in select * from (values (1, 'facture', 'client', 'C{AAAA}-{N:4}'), (2, 'avoir', 'client', 'D{AAAA}-{N:4}'),
                                         (3, 'facture', 'mandataire', 'F{AAAA}-{N:4}'), (4, 'avoir', 'mandataire', 'A{AAAA}-{N:4}')) as v(rang, nature, emetteur, modele)
                   order by v.rang loop
            perform public.fixer_modele_numerotation(d, m.nature, m.emetteur, m.modele, true, 2000);
          end loop;
        end loop;
        execute 'reset role';
        perform set_config('request.jwt.claims', '', true);
      end $a9a$$q$, '', ''],
    array['jeu', 'catégories', 'postgres', $q$insert into categories (id, dossier_id, code, libelle, compte_comptable, poste_2035) values
      ('{KT}', '{T}', 'essai_hon', 'Honoraires', '706000', 'AA'), ('{KTC}', '{T}', 'essai_fou', 'Fournitures', '606400', null),
      ('{KA}', '{A}', 'essai_hon', 'Honoraires', '706000', 'AA'), ('{KB}', '{B}', 'essai_hon', 'Honoraires', '706000', 'AA'),
      ('{KO}', '{O}', 'essai_hon', 'Honoraires', '706000', 'AA'), ('{KL}', '{L}', 'essai_hon', 'Honoraires', '706000', 'AA'),
      ('{KCOM}', null, 'essai_caisse_commune', 'Gains divers (essai)', '758000', null), ('{KV}', '{V}', 'essai_hon', 'Honoraires', '706000', 'AA'),
      ('{KR}', '{R}', 'essai_hon', 'Honoraires', '706000', 'AA'), ('{KG}', '{G}', 'essai_hon', 'Honoraires', '706000', 'AA'),
      ('{KSANS}', '{T}', 'essai_sans', 'Sans compte', null, null)$q$, '', ''],
    array['jeu', 'mouvements', 'postgres', $q$insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut) values
      ('{MV1}', '{T}', '2026-03-05', 'ESSAI VERSEMENT ESPECES', 500, 'non_rapprochee'), ('{MD1}', '{T}', '2026-03-06', 'ESSAI RETRAIT DAB', -200, 'non_rapprochee'),
      ('{MB1}', '{B}', '2026-03-12', 'ESSAI REMISE', 15, 'non_rapprochee'), ('{MB2}', '{B}', '2026-03-20', 'ESSAI REMISE', 30, 'non_rapprochee'),
      ('{MB3}', '{B}', '2026-03-18', 'ESSAI REMBOURSEMENT', -20, 'non_rapprochee'), ('{MP1}', '{P}', '2026-03-05', 'ESSAI VERSEMENT ESPECES', 20, 'non_rapprochee')$q$, '', ''],
    array['jeu', 'pièces', 'postgres', $q$insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut) values
      ('{PR}', '{R}', '{R}/essai-caisse-r.pdf', 'essai-caisse-r.pdf', 'achat', 'a_valider'),
      ('{PT}', '{T}', '{T}/essai-caisse-t.pdf', 'essai-caisse-t.pdf', 'achat', 'a_valider')$q$, '', ''],
    array['jeu', 'l''ouverture de O, reprise au 1er janvier 2026', 'postgres', $q$insert into a_nouveaux (id, dossier_id, date, compte, sens, montant, source_nom, source_empreinte) values
      ('{AN1}', '{O}', '2026-01-01', '512000', 'debit', 10, 'balance-essai-caisse.csv', repeat('c', 64)),
      ('{AN2}', '{O}', '2026-01-01', '101000', 'credit', 10, 'balance-essai-caisse.csv', repeat('c', 64))$q$, '', ''],

    -- ══ 1 à 9. Qui écrit, qui lit ══════════
    array['controle', '1. un anonyme n''exécute pas la fonction', 'anon', $q$select enregistrer_operation_caisse('{T}', 'apport', '2026-03-03', 10, null, null, null, '[{"compte":"530000","sens":"debit","montant":10},{"compte":"108000","sens":"credit","montant":10}]')$q$,
      '42501', 'permission denied for function enregistrer_operation_caisse'],
    array['controle', '1b. … ni la saisie d''un mois', 'anon', $q$select enregistrer_operations_de_caisse('{T}', '[]')$q$,
      '42501', 'permission denied for function enregistrer_operations_de_caisse'],
    array['controle', '2. un compte rattaché à rien', 'inconnu', $q$select enregistrer_operation_caisse('{T}', 'apport', '2026-03-03', 10, null, null, null, '[{"compte":"530000","sens":"debit","montant":10},{"compte":"108000","sens":"credit","montant":10}]')$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle', '3. le client, sur son dossier', 'client', $q$select enregistrer_operation_caisse('{DC}', 'apport', '2026-03-03', 10, null, null, null, '[{"compte":"530000","sens":"debit","montant":10},{"compte":"108000","sens":"credit","montant":10}]')$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle', '3b. le client, sur un autre dossier', 'client', $q$select enregistrer_operation_caisse('{T}', 'apport', '2026-03-03', 10, null, null, null, '[{"compte":"530000","sens":"debit","montant":10},{"compte":"108000","sens":"credit","montant":10}]')$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle', '3c. le client, la saisie d''un mois de son dossier, avant même d''en lire la forme', 'client', $q$select enregistrer_operations_de_caisse('{DC}', '"pas un tableau"')$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle', '3d. un dossier qui n''existe pas, sous les mêmes mots, même pour le super-administrateur', 'chef', $q$select enregistrer_operation_caisse('ca155e00-0000-4000-8000-0000000000ff', 'apport', '2026-03-03', 10, null, null, null, '[]')$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['fait', '4. le chef écrit dans le dossier du client (le contrôle POSITIF)', 'chef', $q$select enregistrer_operation_caisse('{DC}', 'apport', '2026-03-03', 10, null, null, null, '[{"compte":"530000","sens":"debit","montant":10},{"compte":"108000","sens":"credit","montant":10}]')$q$,
      'OK', ''],
    array['valeur', '4b. le client ne lit aucune opération de la caisse de son dossier', 'client', $q$select count(*)::text from operations_caisse where dossier_id = '{DC}'$q$, '', '0'],
    array['valeur', '4c. … que le chef y lit', 'chef', $q$select count(*)::text from operations_caisse where dossier_id = '{DC}'$q$, '', '1'],
    array['valeur', '4d. … ni les lignes de son écriture', 'client', $q$select count(*)::text from ecritures_brouillon where operation_caisse_id is not null$q$, '', '0'],
    array['controle', '5. le client n''écrit pas en direct : la garde', 'client', $q$insert into operations_caisse (dossier_id, genre, date, montant, origine) values ('{DC}', 'apport', '2026-03-03', 10, 'client')$q$,
      '42501', case when exists (select 1 from pg_trigger g where g.tgrelid = 'public.operations_caisse'::regclass and g.tgname = '_acces_avant_les_gardes') then 'new row violates row-level security policy for table "operations_caisse"' else 'Une opération de caisse ne s''écrit que par les fonctions de la caisse, avec son écriture.' end],
    array['controle', '5b. … ni sous le réglage d''une fonction : la policy', 'client', $q$select set_config('jd.caisse', '{X8}', true);
      insert into operations_caisse (id, dossier_id, genre, date, montant, origine) values ('{X8}', '{DC}', 'apport', '2026-03-03', 10, 'client')$q$,
      '42501', 'new row violates row-level security policy for table "operations_caisse"'],
    array['valeur', '5c. le client ne modifie rien en direct (aucune ligne visible)', 'client', $q$with m as (update operations_caisse set montant = 1 where dossier_id = '{DC}' returning 1) select count(*)::text from m$q$, '', '0'],
    -- Le chef d'un autre cabinet : l'autre compte client d'essai, fait chef d'un cabinet jetable (il ne l'est d'aucun) ; le
    -- compte client d'essai n'entre dans aucune équipe (la préparée 46 : il reçoit des accès plus bas).
    array['jeu', 'un autre cabinet, son chef et son dossier', 'postgres', $q$insert into cabinets (id, nom) values ('{AUTRE}', 'ESSAI CAISSE AUTRE CABINET');
      insert into cabinet_admins (user_id, cabinet_id, role) values ('{AUTRE_COMPTE}', '{AUTRE}', 'comptable_en_chef');
      insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais) values ('{DA}', 'ESSAI CAISSE DA', '{AUTRE}', 'tresorerie', '455000');
      insert into categories (id, dossier_id, code, libelle, compte_comptable, poste_2035) values ('{KDA}', '{DA}', 'essai_hon', 'Honoraires', '706000', 'AA')$q$, '', ''],
    array['controle', '6. le chef d''un autre cabinet', 'autre', $q$select enregistrer_operation_caisse('{T}', 'apport', '2026-03-03', 10, null, null, null, '[{"compte":"530000","sens":"debit","montant":10},{"compte":"108000","sens":"credit","montant":10}]')$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['fait', '6b. … écrit dans son dossier (le contrôle POSITIF du profil)', 'autre', $q$select enregistrer_operation_caisse('{DA}', 'apport', '2026-03-03', 10, null, null, null, '[{"compte":"530000","sens":"debit","montant":10},{"compte":"108000","sens":"credit","montant":10}]')$q$,
      'OK', ''],
    array['valeur', '6c. … et ne lit rien de la caisse du cabinet', 'autre', $q$select count(*)::text from operations_caisse where dossier_id in ('{T}', '{DC}')$q$, '', '0'],
    array['controle', '6d. … ni n''écrit en direct dans son dossier : la garde', 'autre', $q$insert into operations_caisse (dossier_id, genre, date, montant, origine) values ('{DA}', 'apport', '2026-03-04', 10, 'cabinet')$q$,
      '42501', case when exists (select 1 from pg_trigger g where g.tgrelid = 'public.operations_caisse'::regclass and g.tgname = '_acces_avant_les_gardes') then 'new row violates row-level security policy for table "operations_caisse"' else 'Une opération de caisse ne s''écrit que par les fonctions de la caisse, avec son écriture.' end],
    array['controle', '6e. … ni sous le réglage d''une fonction : la policy', 'autre', $q$select set_config('jd.caisse', '{X8}', true);
      insert into operations_caisse (id, dossier_id, genre, date, montant, origine) values ('{X8}', '{DA}', 'apport', '2026-03-04', 10, 'cabinet')$q$,
      '42501', 'new row violates row-level security policy for table "operations_caisse"'],
    array['controle', '6f. … ni l''écriture d''une opération, que la RLS du brouillon lui ouvre dans son dossier', 'autre', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id)
      select '{DA}', '2026-03-03', '530000', 'x', 1, 'debit', o.id from operations_caisse o where o.dossier_id = '{DA}'$q$,
      '42501', 'L''écriture d''une opération de caisse ne s''écrit qu''avec cette opération, par la fonction de la caisse.'],

    -- ══ 10 à 32. Chaque refus, sous ses mots, et dans l'ordre ══════════
    -- 2. Le dossier en trésorerie (l'accès d'abord).
    array['controle', '10. le dossier en engagement', 'chef', $q$select enregistrer_operation_caisse('{E}', 'apport', '2026-03-03', 10, null, null, null, '[]')$q$,
      '22023', 'La caisse ne se tient que dans un dossier en comptabilité de trésorerie.'],
    array['controle', '10b. ordre : l''accès avant le dossier en engagement', 'client', $q$select enregistrer_operation_caisse('{E}', 'don', null, null, null, null, null, '[]')$q$,
      '42501', 'Accès refusé à ce dossier.'],
    -- 3. Le genre.
    array['controle', '11. le genre inconnu', 'chef', $q$select enregistrer_operation_caisse('{T}', 'don', '2026-03-03', 10, null, null, null, '[]')$q$,
      '22023', 'Une opération de caisse est une recette en espèces, un apport ou un prélèvement de l''exploitant.'],
    array['controle', '11b. le paiement d''une pièce n''est pas un genre de cette fonction', 'chef', $q$select enregistrer_operation_caisse('{T}', 'paiement', '2026-03-03', -10, null, null, null, '[]')$q$,
      '22023', 'Une opération de caisse est une recette en espèces, un apport ou un prélèvement de l''exploitant.'],
    array['controle', '11c. le genre nul', 'chef', $q$select enregistrer_operation_caisse('{T}', null, '2026-03-03', 10, null, null, null, '[]')$q$,
      '22023', 'Une opération de caisse est une recette en espèces, un apport ou un prélèvement de l''exploitant.'],
    array['controle', '11d. ordre : l''engagement avant le genre', 'chef', $q$select enregistrer_operation_caisse('{E}', 'don', null, null, null, null, null, '[]')$q$,
      '22023', 'La caisse ne se tient que dans un dossier en comptabilité de trésorerie.'],
    -- 4. La date (la frontière de la validation : 16 et 16b, section 80).
    array['controle', '12. la date nulle', 'chef', $q$select enregistrer_operation_caisse('{T}', 'apport', null, 10, null, null, null, '[]')$q$,
      '22023', 'La date de l''opération de caisse est à renseigner.'],
    array['controle', '12b. ordre : le genre avant la date', 'chef', $q$select enregistrer_operation_caisse('{T}', 'don', null, null, null, null, null, '[]')$q$,
      '22023', 'Une opération de caisse est une recette en espèces, un apport ou un prélèvement de l''exploitant.'],
    array['controle', '13. la date d''avant 2000', 'chef', $q$select enregistrer_operation_caisse('{T}', 'apport', '1999-12-31', null, null, null, null, '[]')$q$,
      '22023', 'Une opération de caisse ne se date pas avant l''an 2000.'],
    array['controle', '14. la date dans l''avenir, à Paris', 'chef', $q$select enregistrer_operation_caisse('{T}', 'apport', '{DEMAIN}', null, null, null, null, '[]')$q$,
      '22023', 'Une opération de caisse ne se date pas dans l''avenir : nous sommes le __/__/20__.'],
    array['controle', '15. la date d''avant l''ouverture d''un dossier repris', 'chef', $q$select enregistrer_operation_caisse('{O}', 'apport', '2025-12-31', null, null, null, null, '[]')$q$,
      '22023', 'Cette opération précède l''ouverture du dossier, le 01/01/2026 : elle est dans les comptes repris.'],
    -- 5. Le montant.
    array['controle', '17. le montant nul', 'chef', $q$select enregistrer_operation_caisse('{T}', 'apport', '2026-03-03', null, '{KT}', null, null, '[]')$q$,
      '22023', 'Le montant de l''opération de caisse est à renseigner.'],
    array['controle', '17b. ordre : la date avant le montant', 'chef', $q$select enregistrer_operation_caisse('{T}', 'apport', '1999-12-31', 0, null, null, null, '[]')$q$,
      '22023', 'Une opération de caisse ne se date pas avant l''an 2000.'],
    array['controle', '18. le montant pas au centime', 'chef', $q$select enregistrer_operation_caisse('{T}', 'apport', '2026-03-03', 10.005, '{KT}', null, null, '[]')$q$,
      '22023', 'Le montant d''une opération de caisse est au centime.'],
    array['controle', '19. le montant de zéro euro', 'chef', $q$select enregistrer_operation_caisse('{T}', 'apport', '2026-03-03', 0, '{KT}', null, null, '[]')$q$,
      '22023', 'Une opération de caisse de zéro euro n''a rien à écrire.'],
    array['controle', '20. un apport négatif', 'chef', $q$select enregistrer_operation_caisse('{T}', 'apport', '2026-03-03', -10, '{KT}', null, null, '[]')$q$,
      '22023', 'Le montant d''un apport ou d''un prélèvement est positif : un apport fait entrer des espèces, un prélèvement les fait sortir.'],
    array['controle', '20b. un prélèvement négatif', 'chef', $q$select enregistrer_operation_caisse('{T}', 'prelevement', '2026-03-03', -10, null, null, null, '[]')$q$,
      '22023', 'Le montant d''un apport ou d''un prélèvement est positif : un apport fait entrer des espèces, un prélèvement les fait sortir.'],
    array['controle', '21. un montant au-delà de ce que l''application compte', 'chef', $q$select enregistrer_operation_caisse('{T}', 'apport', '2026-03-03', 10000000000000, '{KT}', null, null, '[]')$q$,
      '22023', 'Le montant d''une opération de caisse dépasse ce que l''application compte.'],
    -- 6. La catégorie.
    array['controle', '22. une recette sans catégorie', 'chef', $q$select enregistrer_operation_caisse('{T}', 'recette', '2026-03-03', 10, null, 20, null, '[]')$q$,
      '22023', 'La nature d''une recette en espèces est une catégorie de produit du dossier : à choisir.'],
    array['controle', '22b. ordre : le montant avant la catégorie', 'chef', $q$select enregistrer_operation_caisse('{T}', 'recette', '2026-03-03', 0, null, 20, null, '[]')$q$,
      '22023', 'Une opération de caisse de zéro euro n''a rien à écrire.'],
    array['controle', '23. la catégorie d''un autre dossier', 'chef', $q$select enregistrer_operation_caisse('{T}', 'recette', '2026-03-03', 10, '{KA}', null, '{}', '[]')$q$,
      '22023', 'Cette catégorie n''existe pas pour ce dossier.'],
    array['controle', '23b. une catégorie qui n''existe pas', 'chef', $q$select enregistrer_operation_caisse('{T}', 'recette', '2026-03-03', 10, 'ca155e00-0000-4000-8001-0000000000ff', null, '{}', '[]')$q$,
      '22023', 'Cette catégorie n''existe pas pour ce dossier.'],
    array['controle', '24. une catégorie de charge', 'chef', $q$select enregistrer_operation_caisse('{T}', 'recette', '2026-03-03', 10, '{KTC}', null, '{}', '[]')$q$,
      '22023', 'La catégorie « Fournitures » n''a pas de compte de produit (classe 7) : une recette en espèces ne s''y range pas.'],
    array['controle', '24b. une catégorie sans compte', 'chef', $q$select enregistrer_operation_caisse('{T}', 'recette', '2026-03-03', 10, '{KSANS}', null, '{}', '[]')$q$,
      '22023', 'La catégorie « Sans compte » n''a pas de compte de produit (classe 7) : une recette en espèces ne s''y range pas.'],
    array['controle', '25. un apport avec une catégorie', 'chef', $q$select enregistrer_operation_caisse('{T}', 'apport', '2026-03-03', 10, '{KT}', null, null, '[]')$q$,
      '22023', 'Un apport ou un prélèvement n''a pas de catégorie : il s''écrit face au compte de l''exploitant.'],
    -- 7. Le taux.
    array['controle', '26. une recette d''un dossier assujetti sans taux', 'chef', $q$select enregistrer_operation_caisse('{A}', 'recette', '2026-03-03', 10, '{KA}', null, '{}', '[]')$q$,
      '22023', 'Sur un dossier assujetti à la TVA, une recette porte son taux : choisis-le, ou « exonérée ».'],
    array['controle', '26b. ordre : la catégorie avant le taux', 'chef', $q$select enregistrer_operation_caisse('{A}', 'recette', '2026-03-03', 10, null, null, null, '[]')$q$,
      '22023', 'La nature d''une recette en espèces est une catégorie de produit du dossier : à choisir.'],
    array['controle', '27. un taux qui n''est pas pris en charge', 'chef', $q$select enregistrer_operation_caisse('{A}', 'recette', '2026-03-03', 10, '{KA}', 7, '{}', '[]')$q$,
      '22023', 'Ce taux de TVA n''est pas pris en charge.'],
    array['controle', '28. un taux sur un dossier qui n''est pas assujetti', 'chef', $q$select enregistrer_operation_caisse('{T}', 'recette', '2026-03-03', 10, '{KT}', 20, '{}', '[]')$q$,
      '22023', 'Un taux de TVA ne s''applique qu''à une recette d''un dossier assujetti.'],
    array['controle', '28b. un taux sur un apport d''un dossier assujetti', 'chef', $q$select enregistrer_operation_caisse('{A}', 'apport', '2026-03-03', 10, null, 20, null, '[]')$q$,
      '22023', 'Un taux de TVA ne s''applique qu''à une recette d''un dossier assujetti.'],
    -- 8. L'ensemble du jour (sa lecture, section 60).
    array['controle', '29. une recette sans ensemble du jour', 'chef', $q$select enregistrer_operation_caisse('{T}', 'recette', '2026-03-03', 10, '{KT}', null, null, '[]')$q$,
      '22023', 'La saisie d''une recette dit les encaissements en espèces de factures de son jour qu''elle a lus : une liste d''identifiants, vide s''il n''y en a aucun.'],
    array['controle', '29b. ordre : le taux avant l''ensemble du jour', 'chef', $q$select enregistrer_operation_caisse('{T}', 'recette', '2026-03-03', 10, '{KT}', 20, null, '[]')$q$,
      '22023', 'Un taux de TVA ne s''applique qu''à une recette d''un dossier assujetti.'],
    array['controle', '29c. un apport qui reconnaît un encaissement', 'chef', $q$select enregistrer_operation_caisse('{T}', 'apport', '2026-03-03', 10, null, null, array['ca155e00-0000-4000-8000-0000000000ee']::uuid[], '[]')$q$,
      '22023', 'Seule une recette reconnaît les encaissements en espèces de son jour.'],
    -- 9. L'écriture.
    array['controle', '30. l''écriture illisible : un objet', 'chef', $q$select enregistrer_operation_caisse('{T}', 'apport', '2026-03-03', 10, null, null, null, '{"compte":"530000"}')$q$,
      '22023', 'L''écriture proposée est incomplète.'],
    array['controle', '30b. ordre : l''ensemble du jour avant l''écriture', 'chef', $q$select enregistrer_operation_caisse('{T}', 'recette', '2026-03-03', 10, '{KT}', null, null, '{"compte":"530000"}')$q$,
      '22023', 'La saisie d''une recette dit les encaissements en espèces de factures de son jour qu''elle a lus : une liste d''identifiants, vide s''il n''y en a aucun.'],
    array['controle', '30c. une ligne sans compte', 'chef', $q$select enregistrer_operation_caisse('{T}', 'apport', '2026-03-03', 10, null, null, null, '[{"sens":"debit","montant":10},{"compte":"108000","sens":"credit","montant":10}]')$q$,
      '22023', 'L''écriture proposée est incomplète.'],
    array['controle', '30d. un montant en texte', 'chef', $q$select enregistrer_operation_caisse('{T}', 'apport', '2026-03-03', 10, null, null, null, '[{"compte":"530000","sens":"debit","montant":"10"},{"compte":"108000","sens":"credit","montant":10}]')$q$,
      '22023', 'L''écriture proposée est incomplète.'],
    array['controle', '30e. un libellé qui n''est pas un texte', 'chef', $q$select enregistrer_operation_caisse('{T}', 'apport', '2026-03-03', 10, null, null, null, '[{"compte":"530000","sens":"debit","montant":10,"libelle":1},{"compte":"108000","sens":"credit","montant":10}]')$q$,
      '22023', 'L''écriture proposée est incomplète.'],
    array['controle', '31. le compte de la caisse remplacé par la banque', 'chef', $q$select enregistrer_operation_caisse('{T}', 'apport', '2026-03-03', 10, null, null, null, '[{"compte":"512000","sens":"debit","montant":10},{"compte":"108000","sens":"credit","montant":10}]')$q$,
      '22023', 'L''écriture proposée ne correspond pas à cette opération de caisse et au plan du dossier (la caisse : 530000).'],
    array['controle', '31b. les sens inversés', 'chef', $q$select enregistrer_operation_caisse('{T}', 'apport', '2026-03-03', 10, null, null, null, '[{"compte":"530000","sens":"credit","montant":10},{"compte":"108000","sens":"debit","montant":10}]')$q$,
      '22023', 'L''écriture proposée ne correspond pas à cette opération de caisse et au plan du dossier (la caisse : 530000).'],
    array['controle', '31c. un centime de moins', 'chef', $q$select enregistrer_operation_caisse('{T}', 'apport', '2026-03-03', 10, null, null, null, '[{"compte":"530000","sens":"debit","montant":9.99},{"compte":"108000","sens":"credit","montant":10}]')$q$,
      '22023', 'L''écriture proposée ne correspond pas à cette opération de caisse et au plan du dossier (la caisse : 530000).'],
    array['controle', '31d. un montant qui n''est pas au centime', 'chef', $q$select enregistrer_operation_caisse('{T}', 'apport', '2026-03-03', 10, null, null, null, '[{"compte":"530000","sens":"debit","montant":10.001},{"compte":"108000","sens":"credit","montant":10}]')$q$,
      '22023', 'L''écriture proposée ne correspond pas à cette opération de caisse et au plan du dossier (la caisse : 530000).'],
    array['controle', '31e. une ligne de moins', 'chef', $q$select enregistrer_operation_caisse('{T}', 'apport', '2026-03-03', 10, null, null, null, '[{"compte":"530000","sens":"debit","montant":10}]')$q$,
      '22023', 'L''écriture proposée ne correspond pas à cette opération de caisse et au plan du dossier (la caisse : 530000).'],
    array['controle', '31f. une ligne de trop', 'chef', $q$select enregistrer_operation_caisse('{T}', 'apport', '2026-03-03', 10, null, null, null, '[{"compte":"530000","sens":"debit","montant":10},{"compte":"108000","sens":"credit","montant":10},{"compte":"445710","sens":"credit","montant":0.01}]')$q$,
      '22023', 'L''écriture proposée ne correspond pas à cette opération de caisse et au plan du dossier (la caisse : 530000).'],
    array['controle', '31g. une ligne deux fois, l''autre absente', 'chef', $q$select enregistrer_operation_caisse('{T}', 'apport', '2026-03-03', 10, null, null, null, '[{"compte":"530000","sens":"debit","montant":10},{"compte":"530000","sens":"debit","montant":10}]')$q$,
      '22023', 'L''écriture proposée ne correspond pas à cette opération de caisse et au plan du dossier (la caisse : 530000).'],
    array['controle', '31h. un libellé qui nomme quelqu''un', 'chef', $q$select enregistrer_operation_caisse('{T}', 'apport', '2026-03-03', 10, null, null, null, '[{"compte":"530000","sens":"debit","montant":10,"libelle":"Apport de M. Fictif"},{"compte":"108000","sens":"credit","montant":10}]')$q$,
      '22023', 'L''écriture proposée ne correspond pas à cette opération de caisse et au plan du dossier (la caisse : 530000).'],
    array['controle', '31i. le libellé de la base, envoyé : passe', 'chef', $q$select enregistrer_operation_caisse('{T}', 'apport', '2026-03-03', 10, null, null, null, '[{"compte":"530000","sens":"debit","montant":10,"libelle":"Apport en caisse de l''exploitant"},{"compte":"108000","sens":"credit","montant":10,"libelle":null}]')$q$,
      'OK', ''],
    array['controle', '32. une recette assujettie : sa TVA d''un centime fausse', 'chef', $q$select enregistrer_operation_caisse('{A}', 'recette', '2026-03-03', 120, '{KA}', 20, '{}', '[{"compte":"530000","sens":"debit","montant":120},{"compte":"706000","sens":"credit","montant":100.01},{"compte":"445710","sens":"credit","montant":19.99}]')$q$,
      '22023', 'L''écriture proposée ne correspond pas à cette opération de caisse et au plan du dossier (la caisse : 530000).'],
    array['controle', '32b. une recette exonérée (taux 0) portant une ligne de TVA à zéro', 'chef', $q$select enregistrer_operation_caisse('{A}', 'recette', '2026-03-03', 50, '{KA}', 0, '{}', '[{"compte":"530000","sens":"debit","montant":50},{"compte":"706000","sens":"credit","montant":50},{"compte":"445710","sens":"credit","montant":0}]')$q$,
      '22023', 'L''écriture proposée ne correspond pas à cette opération de caisse et au plan du dossier (la caisse : 530000).'],

    -- ══ 40 à 48. Ce qui s'écrit ══════════
    array['fait', '40. l''apport d''ouverture de la caisse de T', 'chef', $q$select enregistrer_operation_caisse('{T}', 'apport', '2026-03-01', 100, null, null, null, '[{"compte":"530000","sens":"debit","montant":100},{"compte":"108000","sens":"credit","montant":100}]')$q$,
      'OK', ''],
    array['fait', '41. une recette de T, la nature des honoraires, ses lignes dans un autre ordre et un libellé', 'chef', $q$select enregistrer_operation_caisse('{T}', 'recette', '2026-03-02', 85.5, '{KT}', null, '{}', '[{"compte":"706000","sens":"credit","montant":85.5},{"compte":"530000","sens":"debit","montant":85.5,"libelle":"Recettes en espèces du 02/03/2026 — Honoraires"}]')$q$,
      'OK', ''],
    array['valeur', '42. les opérations de T, telles que la base les écrit', 'postgres', $q$select string_agg(o.genre || '|' || o.date || '|' || o.montant || '|' || coalesce(o.categorie_id::text, '-') || '|' || coalesce(o.taux_tva::text, '-') || '|'
        || coalesce(o.encaissements_du_jour::text, '-') || '|' || o.origine || '|' || (o.cree_par = '{CHEF}') || '|' || (o.cree_le = now()) || '|' || (o.retire_le is null) || '|'
        || coalesce(o.piece_id::text, '-') || '|' || coalesce(o.remplace_id::text, '-'), ',' order by o.date)
      from operations_caisse o where o.dossier_id = '{T}'$q$, '',
      'apport|2026-03-01|100|-|-|-|cabinet|true|true|true|-|-,recette|2026-03-02|85.5|ca155e00-0000-4000-8001-000000000001|-|{}|cabinet|true|true|true|-|-'],
    array['valeur', '43. leurs écritures, ligne à ligne : la caisse, le produit, l''exploitant, sous le libellé de la base', 'postgres', $q$select string_agg(b.date || '|' || b.compte || '|' || b.sens || '|' || b.montant || '|' || b.libelle || '|' || b.statut || '|'
        || num_nonnulls(b.piece_id, b.ligne_bancaire_id, b.facture_id, b.encaissement_id, b.immobilisation_id, b.vehicule_id, b.declaration_tva_id, b.cotisation_id),
        ',' order by b.date, b.compte)
      from ecritures_brouillon b join operations_caisse o on o.id = b.operation_caisse_id where o.dossier_id = '{T}'$q$, '',
      '2026-03-01|108000|credit|100|Apport en caisse de l''exploitant|proposee|0,2026-03-01|530000|debit|100|Apport en caisse de l''exploitant|proposee|0,2026-03-02|530000|debit|85.5|Recettes en espèces du 02/03/2026 — Honoraires|proposee|0,2026-03-02|706000|credit|85.5|Recettes en espèces du 02/03/2026 — Honoraires|proposee|0'],
    array['fait', '44. une recette d''un dossier assujetti, au taux de 20 %', 'chef', $q$select enregistrer_operation_caisse('{A}', 'recette', '2026-03-03', 120, '{KA}', 20, '{}', '[{"compte":"530000","sens":"debit","montant":120},{"compte":"706000","sens":"credit","montant":100},{"compte":"445710","sens":"credit","montant":20}]')$q$,
      'OK', ''],
    array['fait', '44b. … au taux de 5,5 % (la TVA incluse, arrondie comme le relevé)', 'chef', $q$select enregistrer_operation_caisse('{A}', 'recette', '2026-03-04', 100, '{KA}', 5.5, '{}', '[{"compte":"530000","sens":"debit","montant":100},{"compte":"706000","sens":"credit","montant":94.79},{"compte":"445710","sens":"credit","montant":5.21}]')$q$,
      'OK', ''],
    array['fait', '44c. … exonérée (0) : deux lignes', 'chef', $q$select enregistrer_operation_caisse('{A}', 'recette', '2026-03-05', 50, '{KA}', 0, '{}', '[{"compte":"530000","sens":"debit","montant":50},{"compte":"706000","sens":"credit","montant":50}]')$q$,
      'OK', ''],
    array['fait', '44d. … des espèces rendues : les sens inversés', 'chef', $q$select enregistrer_operation_caisse('{A}', 'recette', '2026-03-06', -12, '{KA}', 20, '{}', '[{"compte":"530000","sens":"credit","montant":12},{"compte":"706000","sens":"debit","montant":10},{"compte":"445710","sens":"debit","montant":2}]')$q$,
      'OK', ''],
    array['valeur', '45. les écritures du dossier assujetti', 'postgres', $q$select string_agg(b.date || '|' || b.compte || '|' || b.sens || '|' || b.montant || '|' || b.libelle, ',' order by b.date, b.compte)
      from ecritures_brouillon b join operations_caisse o on o.id = b.operation_caisse_id where o.dossier_id = '{A}'$q$, '',
      '2026-03-03|445710|credit|20|Recettes en espèces du 03/03/2026 — Honoraires,2026-03-03|530000|debit|120|Recettes en espèces du 03/03/2026 — Honoraires,2026-03-03|706000|credit|100|Recettes en espèces du 03/03/2026 — Honoraires,'
      || '2026-03-04|445710|credit|5.21|Recettes en espèces du 04/03/2026 — Honoraires,2026-03-04|530000|debit|100|Recettes en espèces du 04/03/2026 — Honoraires,2026-03-04|706000|credit|94.79|Recettes en espèces du 04/03/2026 — Honoraires,'
      || '2026-03-05|530000|debit|50|Recettes en espèces du 05/03/2026 — Honoraires,2026-03-05|706000|credit|50|Recettes en espèces du 05/03/2026 — Honoraires,'
      || '2026-03-06|445710|debit|2|Espèces rendues le 06/03/2026 — Honoraires,2026-03-06|530000|credit|12|Espèces rendues le 06/03/2026 — Honoraires,2026-03-06|706000|debit|10|Espèces rendues le 06/03/2026 — Honoraires'],
    array['valeur', '45b. leurs taux', 'postgres', $q$select string_agg(o.montant || ':' || o.taux_tva, ',' order by o.date) from operations_caisse o where o.dossier_id = '{A}'$q$, '', '120:20.00,100:5.50,50:0.00,-12:20.00'],
    array['controle', '46. une catégorie commune passe', 'chef', $q$select enregistrer_operation_caisse('{T}', 'recette', '2026-03-03', 5, '{KCOM}', null, '{}', '[{"compte":"530000","sens":"debit","montant":5},{"compte":"758000","sens":"credit","montant":5}]')$q$,
      'OK', ''],
    array['controle', '47. un prélèvement de l''exploitant', 'chef', $q$select enregistrer_operation_caisse('{T}', 'prelevement', '2026-03-03', 20, null, null, null, '[{"compte":"108000","sens":"debit","montant":20},{"compte":"530000","sens":"credit","montant":20,"libelle":"Prélèvement en espèces de l''exploitant"}]')$q$,
      'OK', ''],
    array['controle', '48. la caisse vidée exactement à zéro passe (un solde nul n''est pas négatif)', 'chef', $q$select enregistrer_operation_caisse('{T}', 'prelevement', '2026-03-03', 185.5, null, null, null, '[{"compte":"108000","sens":"debit","montant":185.5},{"compte":"530000","sens":"credit","montant":185.5}]')$q$,
      'OK', ''],

    -- ══ 50 à 56. La saisie d'un mois, dossier L ══════════
    array['controle', '50. une saisie qui n''est pas un tableau', 'chef', $q$select enregistrer_operations_de_caisse('{L}', '{"genre":"apport"}')$q$,
      '22023', 'Une saisie de caisse est un tableau JSON d''opérations.'],
    array['controle', '50b. une saisie vide', 'chef', $q$select enregistrer_operations_de_caisse('{L}', '[]')$q$,
      '22023', 'La saisie ne porte aucune opération.'],
    array['controle', '50c. mille et une opérations', 'chef', $q$select enregistrer_operations_de_caisse('{L}', (select jsonb_agg('{}'::jsonb) from generate_series(1, 1001)))$q$,
      '22023', 'Une saisie range mille opérations au plus ; celle-ci en porte 1001 : la partager.'],
    array['controle', '51. une opération qui n''est pas un objet', 'chef', $q$select enregistrer_operations_de_caisse('{L}', '[1]')$q$,
      '22023', 'Opération n° 1 : Une opération de la saisie est un objet JSON aux champs d''une opération de caisse.'],
    array['controle', '51b. un champ inconnu — un libellé libre n''entre pas', 'chef', $q$select enregistrer_operations_de_caisse('{L}', '[{"genre":"apport","date":"2026-03-09","montant":100,"libelle":"Apport de M. Fictif","ecritures":[]}]')$q$,
      '22023', 'Opération n° 1 : « libelle » n''est pas un champ d''une opération de caisse.'],
    array['controle', '51c. une date en JJ/MM/AAAA', 'chef', $q$select enregistrer_operations_de_caisse('{L}', '[{"genre":"apport","date":"09/03/2026","montant":100,"ecritures":[]}]')$q$,
      '22023', 'Opération n° 1 : La date de l''opération est illisible : elle s''écrit AAAA-MM-JJ.'],
    array['controle', '51d. une date qui n''existe pas', 'chef', $q$select enregistrer_operations_de_caisse('{L}', '[{"genre":"apport","date":"2026-02-30","montant":100,"ecritures":[]}]')$q$,
      '22023', 'Opération n° 1 : La date de l''opération est illisible : elle s''écrit AAAA-MM-JJ.'],
    array['controle', '51e. un montant en texte', 'chef', $q$select enregistrer_operations_de_caisse('{L}', '[{"genre":"apport","date":"2026-03-09","montant":"100","ecritures":[]}]')$q$,
      '22023', 'Opération n° 1 : Une opération de la saisie porte un champ illisible : le genre, la date, la catégorie et les encaissements du jour sont des textes, le montant et le taux des nombres.'],
    array['controle', '51f. une catégorie illisible', 'chef', $q$select enregistrer_operations_de_caisse('{L}', '[{"genre":"recette","date":"2026-03-09","montant":100,"categorie_id":"pas-un-uuid","encaissements_du_jour":[],"ecritures":[]}]')$q$,
      '22023', 'Opération n° 1, du 09/03/2026 : Une opération de la saisie porte un identifiant illisible (sa catégorie ou un encaissement du jour).'],
    array['controle', '52. le premier refus nommé par son rang et son jour ; rien d''écrit', 'chef', $q$select enregistrer_operations_de_caisse('{L}', '[{"genre":"apport","date":"2026-03-09","montant":100,"ecritures":[{"compte":"530000","sens":"debit","montant":100},{"compte":"108000","sens":"credit","montant":100}]},{"genre":"don","date":"2026-03-10","montant":5,"ecritures":[]}]')$q$,
      '22023', 'Opération n° 2, du 10/03/2026 : Une opération de caisse est une recette en espèces, un apport ou un prélèvement de l''exploitant.'],
    array['controle', '52b. … une écriture fausse au rang 3, après une sortie que la saisie couvre', 'chef', $q$select enregistrer_operations_de_caisse('{L}', '[{"genre":"apport","date":"2026-03-09","montant":10,"ecritures":[{"compte":"530000","sens":"debit","montant":10},{"compte":"108000","sens":"credit","montant":10}]},{"genre":"recette","date":"2026-03-09","montant":-5,"categorie_id":"ca155e00-0000-4000-8001-000000000006","encaissements_du_jour":[],"ecritures":[{"compte":"530000","sens":"credit","montant":5},{"compte":"706000","sens":"debit","montant":5}]},{"genre":"apport","date":"2026-03-09","montant":10,"ecritures":[{"compte":"512000","sens":"debit","montant":10},{"compte":"108000","sens":"credit","montant":10}]}]')$q$,
      '22023', 'Opération n° 3, du 09/03/2026 : L''écriture proposée ne correspond pas à cette opération de caisse et au plan du dossier (la caisse : 530000).'],
    array['controle', '53. un jour qui retire avant qu''un autre ajoute : la caisse se juge à la fin', 'chef', $q$select enregistrer_operations_de_caisse('{L}', '[{"genre":"prelevement","date":"2026-03-10","montant":50,"ecritures":[{"compte":"108000","sens":"debit","montant":50},{"compte":"530000","sens":"credit","montant":50}]},{"genre":"apport","date":"2026-03-09","montant":100,"ecritures":[{"compte":"530000","sens":"debit","montant":100},{"compte":"108000","sens":"credit","montant":100}]}]')$q$,
      'OK', ''],
    array['controle', '54. la caisse négative à la fin : refusée, nommée par son jour', 'chef', $q$select enregistrer_operations_de_caisse('{L}', '[{"genre":"apport","date":"2026-03-09","montant":100,"ecritures":[{"compte":"530000","sens":"debit","montant":100},{"compte":"108000","sens":"credit","montant":100}]},{"genre":"prelevement","date":"2026-03-10","montant":150,"ecritures":[{"compte":"108000","sens":"debit","montant":150},{"compte":"530000","sens":"credit","montant":150}]}]')$q$,
      '23514', 'La caisse serait négative le 10/03/2026 (−50,00 €) : saisis d''abord les recettes en espèces qui précèdent ce jour.'],
    array['fait', '55. un mois de trois opérations', 'chef', $q$select enregistrer_operations_de_caisse('{L}', '[{"genre":"apport","date":"2026-03-09","montant":100,"ecritures":[{"compte":"530000","sens":"debit","montant":100},{"compte":"108000","sens":"credit","montant":100}]},{"genre":"recette","date":"2026-03-10","montant":30,"categorie_id":"ca155e00-0000-4000-8001-000000000006","encaissements_du_jour":[],"ecritures":[{"compte":"530000","sens":"debit","montant":30},{"compte":"706000","sens":"credit","montant":30}]},{"genre":"prelevement","date":"2026-03-11","montant":120,"ecritures":[{"compte":"108000","sens":"debit","montant":120},{"compte":"530000","sens":"credit","montant":120}]}]')$q$,
      'OK', ''],
    array['valeur', '55b. … écrites avec leurs six lignes, rien d''autre (les refus d''avant n''ont rien laissé)', 'postgres', $q$select (select count(*) from operations_caisse where dossier_id = '{L}') || '/' || (select count(*) from ecritures_brouillon b join operations_caisse o on o.id = b.operation_caisse_id where o.dossier_id = '{L}')$q$, '', '3/6'],
    array['controle', '56. une opération seule, après le mois : sa caisse jugée à la fin de l''appel', 'chef', $q$select enregistrer_operation_caisse('{L}', 'prelevement', '2026-03-12', 20, null, null, null, '[{"compte":"108000","sens":"debit","montant":20},{"compte":"530000","sens":"credit","montant":20}]')$q$,
      '23514', 'Ce prélèvement de 20,00 € rendrait la caisse négative le 12/03/2026 (−10,00 €) : saisis d''abord les recettes en espèces qui le précèdent.'],
    array['valeur', '56b. le réglage de la saisie d''un mois ne survit pas à la saisie', 'postgres', $q$select coalesce(current_setting('jd.caisse_d_un_lot', true), '') || '|' || coalesce(current_setting('jd.caisse', true), '')$q$, '', '|'],

    -- ══ 57 à 59. Les comptes viennent du plan du dossier, jamais en dur : P range sa caisse au 531000 ══════════
    array['jeu', '57. le plan de P, restauré par le super-administrateur avant toute écriture : la caisse au 531000, l''exploitant au 108100', 'postgres', $q$select set_config('request.jwt.claims', json_build_object('sub', '{CHEF}', 'role', 'authenticated')::text, true);
      insert into plan_comptable_dossier (dossier_id, role, compte, origine) values ('{P}', 'caisse', '531000', 'dossier'), ('{P}', 'exploitant', '108100', 'dossier');
      select set_config('request.jwt.claims', '', true)$q$, '', ''],
    array['valeur', '57a. … que la base lit', 'postgres', $q$select compte_du_role('{P}', 'caisse') || '/' || compte_du_dirigeant('{P}')$q$, '', '531000/108100'],
    array['controle', '57b. un apport écrit au 530000 du catalogue se refuse, la caisse du plan nommée', 'chef', $q$select enregistrer_operation_caisse('{P}', 'apport', '2026-03-01', 10, null, null, null, '[{"compte":"530000","sens":"debit","montant":10},{"compte":"108000","sens":"credit","montant":10}]')$q$,
      '22023', 'L''écriture proposée ne correspond pas à cette opération de caisse et au plan du dossier (la caisse : 531000).'],
    array['fait', '58. un apport de 10 € au 531000, face au 108100', 'chef', $q$select enregistrer_operation_caisse('{P}', 'apport', '2026-03-01', 10, null, null, null, '[{"compte":"531000","sens":"debit","montant":10},{"compte":"108100","sens":"credit","montant":10}]')$q$,
      'OK', ''],
    array['controle', '58b. un prélèvement de 15 € : la caisse du plan, de 10 €, ne le couvre pas', 'chef', $q$select enregistrer_operation_caisse('{P}', 'prelevement', '2026-03-02', 15, null, null, null, '[{"compte":"108100","sens":"debit","montant":15},{"compte":"531000","sens":"credit","montant":15}]')$q$,
      '23514', 'Ce prélèvement de 15,00 € rendrait la caisse négative le 02/03/2026 (−5,00 €) : saisis d''abord les recettes en espèces qui le précèdent.'],
    array['controle', '59. un versement classé sur le 531000 du plan vide la caisse de P', 'chef', $q$update lignes_bancaires set compte_bilan = '531000', statut = 'rapprochee' where id = '{MP1}'$q$,
      '23514', 'Ce versement de 20,00 € rendrait la caisse négative le 05/03/2026 (−10,00 €) : saisis d''abord les recettes en espèces qui le précèdent.'],
    array['controle', '59b. … classé sur le 530000, qui n''est pas sa caisse, non', 'chef', $q$update lignes_bancaires set compte_bilan = '530000', statut = 'rapprochee' where id = '{MP1}'$q$,
      'OK', ''],

    -- ══ 60 à 65. L'ensemble du jour, dossier B (basculé) : sa facture source et ses espèces ══════════
    array['fait', '60. une facture source de B, validée', 'chef', $q$select enregistrer_facture('{B}', null, {FACTURE})$q$, 'OK', ''],
    array['fait', '60b. ses encaissements : deux en espèces et un virement le 10/03, des espèces le 14/03', 'chef', $q$select enregistrer_encaissement('{B}', f.id, '2026-03-10', 30, 'especes', null, '[{"taux":20,"montant":30}]'),
        enregistrer_encaissement('{B}', f.id, '2026-03-10', 20, 'especes', null, '[{"taux":20,"montant":20}]'),
        enregistrer_encaissement('{B}', f.id, '2026-03-10', 10, 'virement', null, '[{"taux":20,"montant":10}]'),
        enregistrer_encaissement('{B}', f.id, '2026-03-14', 25, 'especes', null, '[{"taux":20,"montant":25}]')
      from factures_emises f where f.dossier_id = '{B}' and f.type = 'facture'$q$, 'OK', ''],
    -- Des espèces qui citent un crédit ne s'enregistrent plus depuis l'étape C6 (la garde des encaissements, `especes_sans_mouvement`) :
    -- celles du 11/03 que le crédit du 12/03 a remises naissent comme une sauvegarde d'avant les réinsère, par la
    -- restauration — le super-administrateur, leur instant de création d'avant —, avec ou sans la migration.
    array['fait', '60bb. des espèces du 11/03 remises par le crédit du 12/03, réinsérées par la restauration, et leur part', 'chef', $q$insert into encaissements_factures (dossier_id, facture_id, date_encaissement, montant, moyen, ligne_bancaire_id, cree_le)
      select '{B}', f.id, '2026-03-11', 15, 'especes', '{MB1}', '2026-03-11 10:00:00+00' from factures_emises f where f.dossier_id = '{B}' and f.type = 'facture';
      insert into encaissements_factures_taux (encaissement_id, dossier_id, taux, montant)
      select e.id, e.dossier_id, 20, 15 from encaissements_factures e where e.dossier_id = '{B}' and e.date_encaissement = '2026-03-11'$q$, 'OK', ''],
    array['jeu', '60c. la contre-passation sans mouvement des espèces du 14/03, le 15/03, et sa part', 'postgres', $q$insert into encaissements_factures (dossier_id, facture_id, date_encaissement, montant, moyen, annule_id, motif)
      select e.dossier_id, e.facture_id, '2026-03-15', -e.montant, e.moyen, e.id, 'ESSAI CAISSE' from encaissements_factures e where e.dossier_id = '{B}' and e.date_encaissement = '2026-03-14';
      insert into encaissements_factures_taux (encaissement_id, dossier_id, taux, montant)
      select a.id, a.dossier_id, 20, a.montant from encaissements_factures a where a.dossier_id = '{B}' and a.date_encaissement = '2026-03-15'$q$, '', ''],
    array['valeur', '60d. la facture est la source de sa vente, ses six lignes de registre là, chacune avec sa part', 'postgres', $q$select (select string_agg(f.source_de_la_vente::text, ',') from factures_emises f where f.dossier_id = '{B}') || '/'
      || (select count(*) from encaissements_factures e where e.dossier_id = '{B}') || '/' || (select count(*) from encaissements_factures_taux t where t.dossier_id = '{B}')$q$, '', 'true/6/6'],
    array['fait', '61. une recette du 10/03 qui reconnaît ses deux encaissements en espèces, dans le désordre', 'chef', $q$select enregistrer_operation_caisse('{B}', 'recette', '2026-03-10', 40, '{KB}', null,
        array(select e.id from encaissements_factures e where e.dossier_id = '{B}' and e.date_encaissement = '2026-03-10' and e.moyen = 'especes' order by e.id desc),
        '[{"compte":"530000","sens":"debit","montant":40},{"compte":"706000","sens":"credit","montant":40}]')$q$, 'OK', ''],
    array['valeur', '61b. … l''ensemble gardé trié, tel que la base le compte', 'postgres', $q$select (o.encaissements_du_jour = array(select e.id from encaissements_factures e where e.dossier_id = '{B}' and e.date_encaissement = '2026-03-10' and e.moyen = 'especes' order by e.id))::text
        || '/' || cardinality(o.encaissements_du_jour)
      from operations_caisse o where o.dossier_id = '{B}' and o.genre = 'recette'$q$, '', 'true/2'],
    array['controle', '62. … un encaissement de moins : enregistré depuis la lecture', 'chef', $q$select enregistrer_operation_caisse('{B}', 'recette', '2026-03-10', 40, '{KB}', null,
        array(select e.id from encaissements_factures e where e.dossier_id = '{B}' and e.date_encaissement = '2026-03-10' and e.moyen = 'especes' and e.montant = 30),
        '[{"compte":"530000","sens":"debit","montant":40},{"compte":"706000","sens":"credit","montant":40}]')$q$,
      '22023', 'Un encaissement en espèces de la facture F2026-0001 du même jour a été enregistré depuis ta lecture : relis la caisse.'],
    array['controle', '62b. … un de plus : le virement du même jour', 'chef', $q$select enregistrer_operation_caisse('{B}', 'recette', '2026-03-10', 40, '{KB}', null,
        array(select e.id from encaissements_factures e where e.dossier_id = '{B}' and e.date_encaissement = '2026-03-10'),
        '[{"compte":"530000","sens":"debit","montant":40},{"compte":"706000","sens":"credit","montant":40}]')$q$,
      '22023', 'L''encaissement de la facture F2026-0001 que ta lecture comptait n''est pas dans la caisse de ce jour : relis la caisse.'],
    array['controle', '62c. … un identifiant qui n''est pas un encaissement du dossier', 'chef', $q$select enregistrer_operation_caisse('{B}', 'recette', '2026-03-10', 40, '{KB}', null,
        array(select e.id from encaissements_factures e where e.dossier_id = '{B}' and e.date_encaissement = '2026-03-10' and e.moyen = 'especes') || 'ca155e00-0000-4000-8000-0000000000ee'::uuid,
        '[{"compte":"530000","sens":"debit","montant":40},{"compte":"706000","sens":"credit","montant":40}]')$q$,
      '22023', 'Un encaissement que ta lecture comptait n''est pas un encaissement de ce dossier : relis la caisse.'],
    array['controle', '62d. … un encaissement nommé deux fois', 'chef', $q$select enregistrer_operation_caisse('{B}', 'recette', '2026-03-10', 40, '{KB}', null,
        array(select e.id from encaissements_factures e where e.dossier_id = '{B}' and e.date_encaissement = '2026-03-10' and e.moyen = 'especes')
          || array(select e.id from encaissements_factures e where e.dossier_id = '{B}' and e.date_encaissement = '2026-03-10' and e.moyen = 'especes' and e.montant = 30),
        '[{"compte":"530000","sens":"debit","montant":40},{"compte":"706000","sens":"credit","montant":40}]')$q$,
      '22023', 'La saisie d''une recette nomme chaque encaissement de son jour une seule fois.'],
    array['controle', '62e. … un identifiant nul dans la liste', 'chef', $q$select enregistrer_operation_caisse('{B}', 'recette', '2026-03-10', 40, '{KB}', null, array[null]::uuid[], '[]')$q$,
      '22023', 'La saisie d''une recette dit les encaissements en espèces de factures de son jour qu''elle a lus : une liste d''identifiants, vide s''il n''y en a aucun.'],
    array['controle', '63. le 11/03 : les espèces remises en banque par leur mouvement ne sont pas dans la caisse du jour', 'chef', $q$select enregistrer_operation_caisse('{B}', 'recette', '2026-03-11', 40, '{KB}', null, '{}',
        '[{"compte":"530000","sens":"debit","montant":40},{"compte":"706000","sens":"credit","montant":40}]')$q$, 'OK', ''],
    array['controle', '63b. … et les reconnaître se refuse', 'chef', $q$select enregistrer_operation_caisse('{B}', 'recette', '2026-03-11', 40, '{KB}', null,
        array(select e.id from encaissements_factures e where e.dossier_id = '{B}' and e.date_encaissement = '2026-03-11'),
        '[{"compte":"530000","sens":"debit","montant":40},{"compte":"706000","sens":"credit","montant":40}]')$q$,
      '22023', 'L''encaissement de la facture F2026-0001 que ta lecture comptait n''est pas dans la caisse de ce jour : relis la caisse.'],
    array['controle', '64. le 15/03 : la contre-passation sans mouvement est dans la caisse du jour', 'chef', $q$select enregistrer_operation_caisse('{B}', 'recette', '2026-03-15', 40, '{KB}', null,
        array(select e.id from encaissements_factures e where e.dossier_id = '{B}' and e.date_encaissement = '2026-03-15'),
        '[{"compte":"530000","sens":"debit","montant":40},{"compte":"706000","sens":"credit","montant":40}]')$q$, 'OK', ''],
    array['controle', '64b. … et l''oublier se refuse, la facture nommée', 'chef', $q$select enregistrer_operation_caisse('{B}', 'recette', '2026-03-15', 40, '{KB}', null, '{}',
        '[{"compte":"530000","sens":"debit","montant":40},{"compte":"706000","sens":"credit","montant":40}]')$q$,
      '22023', 'Un encaissement en espèces de la facture F2026-0001 du même jour a été enregistré depuis ta lecture : relis la caisse.'],
    array['fait', '64c. des espèces de 5 € le 21/03, retirées (rien ne les avait dépensées)', 'chef', $q$select enregistrer_encaissement('{B}', f.id, '2026-03-21', 5, 'especes', null, '[{"taux":20,"montant":5}]') from factures_emises f where f.dossier_id = '{B}';
      select retirer_encaissement('{B}', e.id) from encaissements_factures e where e.dossier_id = '{B}' and e.date_encaissement = '2026-03-21'$q$, 'OK', ''],
    array['controle', '64d. … la recette du 21/03 ne les compte plus', 'chef', $q$select enregistrer_operation_caisse('{B}', 'recette', '2026-03-21', 40, '{KB}', null, '{}',
        '[{"compte":"530000","sens":"debit","montant":40},{"compte":"706000","sens":"credit","montant":40}]')$q$, 'OK', ''],
    array['controle', '64e. … et les reconnaître se refuse', 'chef', $q$select enregistrer_operation_caisse('{B}', 'recette', '2026-03-21', 40, '{KB}', null,
        array(select e.id from encaissements_factures e where e.dossier_id = '{B}' and e.date_encaissement = '2026-03-21'),
        '[{"compte":"530000","sens":"debit","montant":40},{"compte":"706000","sens":"credit","montant":40}]')$q$,
      '22023', 'L''encaissement de la facture F2026-0001 que ta lecture comptait n''est pas dans la caisse de ce jour : relis la caisse.'],
    array['controle', '65. un dossier qui n''a pas basculé : l''encaissement en espèces de sa facture n''est pas dans sa caisse', 'chef', $q$select enregistrer_facture('{T}', null, {FACTURE});
      select enregistrer_encaissement('{T}', f.id, '2026-03-02', 100, 'especes', null, '[{"taux":20,"montant":100}]') from factures_emises f where f.dossier_id = '{T}';
      select enregistrer_operation_caisse('{T}', 'recette', '2026-03-02', 1, '{KT}', null, array(select e.id from encaissements_factures e where e.dossier_id = '{T}'),
        '[{"compte":"530000","sens":"debit","montant":1},{"compte":"706000","sens":"credit","montant":1}]')$q$,
      '22023', 'L''encaissement de la facture F2026-0001 que ta lecture comptait n''est pas dans la caisse de ce jour : relis la caisse.'],

    array['controle', '65b. … ni ne la remplit : un prélèvement qu''elles seules couvriraient se refuse', 'chef', $q$select enregistrer_facture('{T}', null, {FACTURE});
      select enregistrer_encaissement('{T}', f.id, '2026-03-02', 100, 'especes', null, '[{"taux":20,"montant":100}]') from factures_emises f where f.dossier_id = '{T}';
      select enregistrer_operation_caisse('{T}', 'prelevement', '2026-03-03', 250, null, null, null, '[{"compte":"108000","sens":"debit","montant":250},{"compte":"530000","sens":"credit","montant":250}]')$q$,
      '23514', 'Ce prélèvement de 250,00 € rendrait la caisse négative le 03/03/2026 (−64,50 €) : saisis d''abord les recettes en espèces qui le précèdent.'],

    -- ══ 70 à 76. La caisse jamais négative, par chacun de ses chemins ══════════
    -- Une opération (T : 100 le 01/03, 85,50 le 02/03).
    array['controle', '70. un prélèvement qui viderait la caisse', 'chef', $q$select enregistrer_operation_caisse('{T}', 'prelevement', '2026-03-03', 500, null, null, null, '[{"compte":"108000","sens":"debit","montant":500},{"compte":"530000","sens":"credit","montant":500}]')$q$,
      '23514', 'Ce prélèvement de 500,00 € rendrait la caisse négative le 03/03/2026 (−314,50 €) : saisis d''abord les recettes en espèces qui le précèdent.'],
    array['controle', '70b. … daté AVANT les recettes qui le couvriraient', 'chef', $q$select enregistrer_operation_caisse('{T}', 'prelevement', '2026-03-01', 150, null, null, null, '[{"compte":"108000","sens":"debit","montant":150},{"compte":"530000","sens":"credit","montant":150}]')$q$,
      '23514', 'Ce prélèvement de 150,00 € rendrait la caisse négative le 01/03/2026 (−50,00 €) : saisis d''abord les recettes en espèces qui le précèdent.'],
    array['controle', '70c. des espèces rendues qui la videraient', 'chef', $q$select enregistrer_operation_caisse('{T}', 'recette', '2026-03-03', -200, '{KT}', null, '{}', '[{"compte":"530000","sens":"credit","montant":200},{"compte":"706000","sens":"debit","montant":200}]')$q$,
      '23514', 'Ces espèces rendues, 200,00 €, rendraient la caisse négative le 03/03/2026 (−14,50 €) : saisis d''abord les recettes en espèces qui les précèdent.'],
    array['controle', '70d. le même prélèvement, couvert : passe (le refus de 70 n''est pas aveugle)', 'chef', $q$select enregistrer_operation_caisse('{T}', 'prelevement', '2026-03-03', 50, null, null, null, '[{"compte":"108000","sens":"debit","montant":50},{"compte":"530000","sens":"credit","montant":50}]')$q$,
      'OK', ''],
    -- Le refus d'une sortie se dit dans l'appel même, par la fonction, et non seulement à la fin de la transaction
    -- par les déclencheurs : l'instruction qui suit l'appel ne s'exécute pas.
    array['controle', '70e. le refus d''un prélèvement vient de la fonction, dans l''appel même', 'chef', $q$select enregistrer_operation_caisse('{T}', 'prelevement', '2026-03-03', 500, null, null, null, '[{"compte":"108000","sens":"debit","montant":500},{"compte":"530000","sens":"credit","montant":500}]');
      select 1 / 0$q$,
      '23514', 'Ce prélèvement de 500,00 € rendrait la caisse négative le 03/03/2026 (−314,50 €) : saisis d''abord les recettes en espèces qui le précèdent.'],
    array['controle', '70f. … celui d''espèces rendues aussi', 'chef', $q$select enregistrer_operation_caisse('{T}', 'recette', '2026-03-03', -200, '{KT}', null, '{}', '[{"compte":"530000","sens":"credit","montant":200},{"compte":"706000","sens":"debit","montant":200}]');
      select 1 / 0$q$,
      '23514', 'Ces espèces rendues, 200,00 €, rendraient la caisse négative le 03/03/2026 (−14,50 €) : saisis d''abord les recettes en espèces qui les précèdent.'],
    -- Un versement en banque : un crédit du relevé classé sur le compte de la caisse, ici en direct, comme la RLS le
    -- permet au cabinet (la fonction du relevé l'apprendra à l'étape C1b).
    array['controle', '71. un versement qui viderait la caisse', 'chef', $q$update lignes_bancaires set compte_bilan = '530000', statut = 'rapprochee' where id = '{MV1}'$q$,
      '23514', 'Ce versement de 500,00 € rendrait la caisse négative le 05/03/2026 (−314,50 €) : saisis d''abord les recettes en espèces qui le précèdent.'],
    array['controle', '71b. … couvert dans la même transaction par un apport : la caisse se juge à la fin', 'chef', $q$update lignes_bancaires set compte_bilan = '530000', statut = 'rapprochee' where id = '{MV1}';
      select enregistrer_operation_caisse('{T}', 'apport', '2026-03-04', 400, null, null, null, '[{"compte":"530000","sens":"debit","montant":400},{"compte":"108000","sens":"credit","montant":400}]')$q$,
      'OK', ''],
    array['controle', '71c. un versement classé sur un autre compte 53 ne touche pas la caisse du dossier', 'chef', $q$update lignes_bancaires set compte_bilan = '531000', statut = 'rapprochee' where id = '{MV1}'$q$,
      'OK', ''],
    -- Un retrait d'espèces pour la caisse : un débit du relevé classé sur son compte.
    array['fait', '72. un retrait de 200 € pour la caisse, le 06/03', 'chef', $q$update lignes_bancaires set compte_bilan = '530000', statut = 'rapprochee' where id = '{MD1}'$q$, 'OK', ''],
    array['fait', '72b. un prélèvement de 320 € le 07/03, que le retrait couvre', 'chef', $q$select enregistrer_operation_caisse('{T}', 'prelevement', '2026-03-07', 320, null, null, null, '[{"compte":"108000","sens":"debit","montant":320},{"compte":"530000","sens":"credit","montant":320}]')$q$,
      'OK', ''],
    array['controle', '72c. déclasser le retrait se refuse', 'chef', $q$update lignes_bancaires set compte_bilan = null, statut = 'non_rapprochee' where id = '{MD1}'$q$,
      '23514', 'Retirer ce retrait d''espèces de 200,00 € pour la caisse rendrait la caisse négative le 07/03/2026 (−134,50 €) : retire d''abord les sorties d''espèces qui le suivent.'],
    array['controle8h', '72d. … le dater après le prélèvement aussi', 'chef', $q$update lignes_bancaires set date = '2026-03-08' where id = '{MD1}'$q$,
      '23514', 'Ce changement d''un mouvement classé sur la caisse la rendrait négative le 07/03/2026 (−134,50 €).'],
    array['controle8h', '72e. … le dater plus tôt passe', 'chef', $q$update lignes_bancaires set date = '2026-03-04' where id = '{MD1}'$q$,
      'OK', ''],
    -- La préparée 61 (MOUV-DATE-Q1) : un mouvement classé ne change plus de date, sur la caisse comme ailleurs ; sa garde, BEFORE,
    -- refuse avant que la caisse se juge.
    array['controle8', '72d. … le dater après le prélèvement : la date d''un mouvement classé ne change plus (61)', 'chef', $q$update lignes_bancaires set date = '2026-03-08' where id = '{MD1}'$q$,
      '23514', 'Le mouvement du relevé du 06/03/2026 (-200,00 €) est déjà rapproché ou classé : sa date et son montant ne changent plus. Retirez d''abord ce qui le classe, dans l''onglet Banque.'],
    array['controle8', '72e. … le dater plus tôt non plus (61)', 'chef', $q$update lignes_bancaires set date = '2026-03-04' where id = '{MD1}'$q$,
      '23514', 'Le mouvement du relevé du 06/03/2026 (-200,00 €) est déjà rapproché ou classé : sa date et son montant ne changent plus. Retirez d''abord ce qui le classe, dans l''onglet Banque.'],
    array['controle', '72f. … un mouvement sans compte de bilan qui change ne se juge pas', 'chef', $q$update lignes_bancaires set libelle = 'ESSAI VERSEMENT ESPECES (bis)' where id = '{MV1}'$q$,
      'OK', ''],
    -- Depuis MCB1 (`comptes_bancaires`, en production depuis le 12/11/2026), un mouvement ne quitte plus son dossier : son
    -- compte bancaire est de son dossier, et il ne change pas de compte. La garde du compte (`poser_compte_bancaire`, nommée
    -- pour passer avant celles de la caisse) le refuse AVANT que la caisse qu'il quitterait ne se juge ; 72g, 72h et 218j
    -- tiennent ce refus et son ordre (rejouées sans le seul jugement du dossier par cette garde, elles rendent les mots
    -- de la caisse d'avant MCB1 : HISTORIQUE.md, « 13/11/2026 — CAISSE.SQL APRÈS MCB1 »).
    array['controle', '72g. … le déplacer dans un autre dossier ne se peut plus : son compte bancaire est de son dossier (MCB1), refusé avant que la caisse qu''il quitte ne se juge', 'chef', $q$update lignes_bancaires set dossier_id = '{G}' where id = '{MD1}'$q$,
      '23503', 'Le compte bancaire d''un mouvement ou d''un relevé est un compte de son dossier.'],
    array['controle', '72h. … ni avec le compte bancaire du dossier d''arrivée, dont la caisse est un autre compte : un mouvement ne change pas de compte (MCB1)', 'chef', $q$update lignes_bancaires set dossier_id = '{P}', compte_bancaire_id = (select c.id from comptes_bancaires c where c.dossier_id = '{P}' and c.principal) where id = '{MD1}'$q$,
      '23514', 'Un mouvement ou un relevé ne change pas de compte bancaire : il se retire, et s''importe sous le sien.'],
    -- Une opération retirée : le retrait (la fonction de l'étape C1b), simulé sous son réglage, par le propriétaire.
    array['controle', '73. retirer l''apport qui couvre le prélèvement', 'postgres', $q$select set_config('jd.caisse', (select id::text from operations_caisse where dossier_id = '{T}' and genre = 'apport'), true);
      update operations_caisse set retire_le = now(), retire_par = '{CHEF}' where dossier_id = '{T}' and genre = 'apport'$q$,
      '23514', 'Retirer cet apport de 100,00 € rendrait la caisse négative le 07/03/2026 (−34,50 €) : retire d''abord les sorties d''espèces qui le suivent.'],
    array['controle', '73b. retirer la recette', 'postgres', $q$select set_config('jd.caisse', (select id::text from operations_caisse where dossier_id = '{T}' and genre = 'recette'), true);
      update operations_caisse set retire_le = now(), retire_par = '{CHEF}' where dossier_id = '{T}' and genre = 'recette'$q$,
      '23514', 'Retirer cette recette de 85,50 € rendrait la caisse négative le 07/03/2026 (−20,00 €) : retire d''abord les sorties d''espèces qui la suivent.'],
    array['controle', '73c. retirer le prélèvement passe', 'postgres', $q$select set_config('jd.caisse', (select id::text from operations_caisse where dossier_id = '{T}' and genre = 'prelevement'), true);
      update operations_caisse set retire_le = now(), retire_par = '{CHEF}' where dossier_id = '{T}' and genre = 'prelevement'$q$,
      'OK', ''],
    -- Un encaissement en espèces : B compte 90 le 10/03 (30 et 20 d'espèces de la facture, 40 de recettes), 25 le
    -- 14/03, −25 le 15/03 ; un prélèvement de 90 le 13/03 la vide exactement.
    array['fait', '74. un prélèvement de 90 € le 13/03 dans B', 'chef', $q$select enregistrer_operation_caisse('{B}', 'prelevement', '2026-03-13', 90, null, null, null, '[{"compte":"108000","sens":"debit","montant":90},{"compte":"530000","sens":"credit","montant":90}]')$q$,
      'OK', ''],
    array['controle', '74b. retirer un encaissement en espèces dont les espèces ont servi', 'chef', $q$select retirer_encaissement('{B}', e.id) from encaissements_factures e where e.dossier_id = '{B}' and e.date_encaissement = '2026-03-10' and e.montant = 20$q$,
      '23514', 'Retirer cet encaissement de 20,00 € en espèces rendrait la caisse négative le 13/03/2026 (−20,00 €) : ses espèces ont déjà servi.'],
    -- Sans la migration de l'étape C6 (« …3h ») : la caisse jugeait le rattachement d'espèces à un crédit, qui les en
    -- sortait ; avec elle (« …3 »), la garde des encaissements le refuse d'abord — des espèces ne citent aucun crédit.
    array['controle3h', '74c. le rattacher à un crédit du relevé (sans la migration de l''étape C6)', 'chef', $q$select rattacher_mouvement_encaissement('{B}', e.id, '{MB2}') from encaissements_factures e where e.dossier_id = '{B}' and e.date_encaissement = '2026-03-10' and e.montant = 30$q$,
      '23514', 'Rattacher à un mouvement cet encaissement de 30,00 € en espèces rendrait la caisse négative le 13/03/2026 (−30,00 €) : ses espèces ont déjà servi.'],
    array['controle3', '74c. … avec elle, la garde des encaissements le refuse d''abord : des espèces ne citent aucun crédit', 'chef', $q$select rattacher_mouvement_encaissement('{B}', e.id, '{MB2}') from encaissements_factures e where e.dossier_id = '{B}' and e.date_encaissement = '2026-03-10' and e.montant = 30$q$,
      '23514', 'Un encaissement en espèces ne cite aucun crédit du relevé : il s''enregistre sans mouvement, et le dépôt des espèces en banque se classe à part.'],
    array['fait', '74d. des espèces de 20 € le 16/03, puis un prélèvement de 20 € le 17/03', 'chef', $q$select enregistrer_encaissement('{B}', f.id, '2026-03-16', 20, 'especes', null, '[{"taux":20,"montant":20}]') from factures_emises f where f.dossier_id = '{B}';
      select enregistrer_operation_caisse('{B}', 'prelevement', '2026-03-17', 20, null, null, null, '[{"compte":"108000","sens":"debit","montant":20},{"compte":"530000","sens":"credit","montant":20}]')$q$,
      'OK', ''],
    array['controle', '74e. une contre-passation sans mouvement de ces espèces, le 18/03', 'chef', $q$insert into encaissements_factures (dossier_id, facture_id, date_encaissement, montant, moyen, annule_id, motif)
      select e.dossier_id, e.facture_id, '2026-03-18', -e.montant, e.moyen, e.id, 'ESSAI CAISSE' from encaissements_factures e where e.dossier_id = '{B}' and e.date_encaissement = '2026-03-16';
      insert into encaissements_factures_taux (encaissement_id, dossier_id, taux, montant)
      select a.id, a.dossier_id, 20, a.montant from encaissements_factures a where a.dossier_id = '{B}' and a.date_encaissement = '2026-03-18'$q$,
      '23514', 'Cette contre-passation de 20,00 € en espèces rendrait la caisse négative le 18/03/2026 (−20,00 €) : la caisse n''a plus ces espèces ce jour-là.'],
    array['controle', '74f. … celle qui cite le débit qui les a rendues ne touche pas la caisse', 'chef', $q$select annuler_encaissement('{B}', e.id, '2026-03-18', 'ESSAI CAISSE', '{MB3}') from encaissements_factures e where e.dossier_id = '{B}' and e.date_encaissement = '2026-03-16'$q$,
      'OK', ''],
    array['controle', '74g. un encaissement en espèces de plus ne se juge pas (il ne fait que remplir)', 'chef', $q$select enregistrer_encaissement('{B}', f.id, '2026-03-19', 0.01, 'especes', null, '[{"taux":20,"montant":0.01}]') from factures_emises f where f.dossier_id = '{B}'$q$,
      'OK', ''],
    -- Deux contre-passations sans mouvement, gardées : la caisse lue de B (76b) ne les compte pas.
    array['fait', '74h. la contre-passation sans mouvement d''un virement ne touche pas la caisse', 'chef', $q$insert into encaissements_factures (dossier_id, facture_id, date_encaissement, montant, moyen, annule_id, motif)
      select e.dossier_id, e.facture_id, '2026-03-13', -e.montant, e.moyen, e.id, 'ESSAI CAISSE' from encaissements_factures e where e.dossier_id = '{B}' and e.moyen = 'virement';
      insert into encaissements_factures_taux (encaissement_id, dossier_id, taux, montant)
      select a.id, a.dossier_id, 20, a.montant from encaissements_factures a
       where a.annule_id = (select e.id from encaissements_factures e where e.dossier_id = '{B}' and e.moyen = 'virement' and e.annule_id is null)$q$,
      'OK', ''],
    array['fait', '74i. … ni celle d''espèces remises en banque par leur mouvement', 'chef', $q$insert into encaissements_factures (dossier_id, facture_id, date_encaissement, montant, moyen, annule_id, motif)
      select e.dossier_id, e.facture_id, '2026-03-13', -e.montant, e.moyen, e.id, 'ESSAI CAISSE' from encaissements_factures e where e.dossier_id = '{B}' and e.date_encaissement = '2026-03-11';
      insert into encaissements_factures_taux (encaissement_id, dossier_id, taux, montant)
      select a.id, a.dossier_id, 20, a.montant from encaissements_factures a
       where a.annule_id = (select e.id from encaissements_factures e where e.dossier_id = '{B}' and e.date_encaissement = '2026-03-11')$q$,
      'OK', ''],
    -- L'ouverture du compte de la caisse : O, repris au 1er janvier 2026.
    array['controle', '75. une ouverture de la caisse au crédit', 'chef', $q$insert into a_nouveaux (id, dossier_id, date, compte, sens, montant, source_nom, source_empreinte) values ('{AN3}', '{O}', '2026-01-01', '530000', 'credit', 50, 'balance-essai-caisse.csv', repeat('c', 64))$q$,
      '23514', 'Une ouverture de la caisse au crédit, 50,00 €, la rendrait négative le 01/01/2026 (−50,00 €) : le solde d''une caisse est débiteur ou nul.'],
    array['fait', '75b. une ouverture de la caisse au débit, 50 €', 'chef', $q$insert into a_nouveaux (id, dossier_id, date, compte, sens, montant, source_nom, source_empreinte) values ('{AN4}', '{O}', '2026-01-01', '530000', 'debit', 50, 'balance-essai-caisse.csv', repeat('c', 64))$q$,
      'OK', ''],
    array['controle', '75c. un prélèvement qu''elle ne couvre pas', 'chef', $q$select enregistrer_operation_caisse('{O}', 'prelevement', '2026-02-01', 60, null, null, null, '[{"compte":"108000","sens":"debit","montant":60},{"compte":"530000","sens":"credit","montant":60}]')$q$,
      '23514', 'Ce prélèvement de 60,00 € rendrait la caisse négative le 01/02/2026 (−10,00 €) : saisis d''abord les recettes en espèces qui le précèdent.'],
    array['fait', '75d. un prélèvement qu''elle couvre', 'chef', $q$select enregistrer_operation_caisse('{O}', 'prelevement', '2026-02-01', 45, null, null, null, '[{"compte":"108000","sens":"debit","montant":45},{"compte":"530000","sens":"credit","montant":45}]')$q$,
      'OK', ''],
    array['controle', '75e. réduire l''ouverture se refuse', 'chef', $q$update a_nouveaux set montant = 40 where id = '{AN4}'$q$,
      '23514', 'Ce changement de l''ouverture de la caisse la rendrait négative le 01/02/2026 (−5,00 €).'],
    array['controle', '75f. une ouverture sur un autre compte 53 ne compte pas dans la caisse du dossier', 'chef', $q$insert into a_nouveaux (id, dossier_id, date, compte, sens, montant, source_nom, source_empreinte) values ('{AN5}', '{O}', '2026-01-01', '531000', 'debit', 1000, 'balance-essai-caisse.csv', repeat('c', 64));
      select enregistrer_operation_caisse('{O}', 'prelevement', '2026-02-02', 10, null, null, null, '[{"compte":"108000","sens":"debit","montant":10},{"compte":"530000","sens":"credit","montant":10}]')$q$,
      '23514', 'Ce prélèvement de 10,00 € rendrait la caisse négative le 02/02/2026 (−5,00 €) : saisis d''abord les recettes en espèces qui le précèdent.'],
    array['controle', '75g. l''ouverture de la caisse portée sur un autre compte : la caisse la perd', 'chef', $q$update a_nouveaux set compte = '512000' where id = '{AN4}'$q$,
      '23514', 'Retirer l''ouverture de la caisse, 50,00 €, la rendrait négative le 01/02/2026 (−45,00 €) : retire d''abord les sorties d''espèces qui la suivent.'],
    array['valeur', '76. la caisse lue de O : aucun jour négatif', 'postgres', $q$select coalesce((select n.jour || ' ' || n.solde from premier_jour_negatif_de_la_caisse('{O}') n), 'aucun')$q$, '', 'aucun'],
    array['valeur', '76b. la caisse lue de B : aucun jour négatif', 'postgres', $q$select coalesce((select n.jour || ' ' || n.solde from premier_jour_negatif_de_la_caisse('{B}') n), 'aucun')$q$, '', 'aucun'],
    array['valeur', '76c. la caisse lue de T : aucun jour négatif', 'postgres', $q$select coalesce((select n.jour || ' ' || n.solde from premier_jour_negatif_de_la_caisse('{T}') n), 'aucun')$q$, '', 'aucun'],

    -- ══ 80 à 84. La frontière de la validation : V, une opération de 2025, puis l'exercice 2025 validé ══════════
    array['fait', '80. un apport de juin 2025 dans V, avant la validation', 'chef', $q$select enregistrer_operation_caisse('{V}', 'apport', '2025-06-01', 100, null, null, null, '[{"compte":"530000","sens":"debit","montant":100},{"compte":"108000","sens":"credit","montant":100}]')$q$,
      'OK', ''],
    array['jeu', 'l''exercice 2025 de V, validé', 'postgres', $q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes, nb_ecritures, total_debit, total_credit, empreinte, declaration)
      values ('{V}', 2025, now(), '{CHEF}', 'tresorerie', 0, 0, 0, 0, repeat('a', 64), '{}')$q$, '', ''],
    array['controle', '16. une opération du 31 décembre de l''exercice validé', 'chef', $q$select enregistrer_operation_caisse('{V}', 'apport', '2025-12-31', 10, null, null, null, '[]')$q$,
      '23514', 'L''exercice 2025 est validé : sa caisse ne change plus.'],
    array['controle', '16b. ordre : la frontière avant le montant', 'chef', $q$select enregistrer_operation_caisse('{V}', 'apport', '2025-12-31', 0, '{KV}', null, null, '[]')$q$,
      '23514', 'L''exercice 2025 est validé : sa caisse ne change plus.'],
    array['controle', '81. le 1er janvier qui suit passe', 'chef', $q$select enregistrer_operation_caisse('{V}', 'apport', '2026-01-01', 10, null, null, null, '[{"compte":"530000","sens":"debit","montant":10},{"compte":"108000","sens":"credit","montant":10}]')$q$,
      'OK', ''],
    array['controle', '82. le retrait d''une opération de l''exercice validé, même sous le réglage', 'postgres', $q$select set_config('jd.caisse', (select id::text from operations_caisse where dossier_id = '{V}'), true);
      update operations_caisse set retire_le = now(), retire_par = '{CHEF}' where dossier_id = '{V}'$q$,
      '23514', 'L''exercice 2025 est validé : sa caisse ne change plus.'],
    array['controle', '82b. une insertion sous le réglage, datée de l''exercice validé : la garde la refuse', 'postgres', $q$select set_config('jd.caisse', '{X9}', true); insert into operations_caisse (id, dossier_id, genre, date, montant, origine) values ('{X9}', '{V}', 'apport', '2025-06-02', 10, 'cabinet')$q$,
      '23514', 'L''exercice 2025 est validé : sa caisse ne change plus.'],
    array['controle', '83. la porte de la restauration se ferme dès qu''un exercice est validé', 'chef', $q$insert into operations_caisse (dossier_id, genre, date, montant, origine, cree_le) values ('{V}', 'apport', '2026-02-01', 10, 'cabinet', '2026-01-15 10:00+01')$q$,
      '42501', 'Une opération de caisse ne s''écrit que par les fonctions de la caisse, avec son écriture.'],
    array['controle', '84. … de même pour l''écriture d''une opération', 'chef', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id)
      select '{V}', '2025-06-01', '530000', 'x', 1, 'debit', o.id from operations_caisse o where o.dossier_id = '{V}'$q$,
      '42501', 'L''écriture d''une opération de caisse ne s''écrit qu''avec cette opération, par la fonction de la caisse.'],

    -- ══ 85 à 89. La restauration : R, sans exercice validé, par le super-administrateur ══════════
    array['controle', '85. une opération réinsérée qui vide la caisse passe (un état partiel)', 'chef', $q$insert into operations_caisse (id, dossier_id, genre, date, montant, origine, cree_le, cree_par) values ('{X1}', '{R}', 'prelevement', '2026-02-01', 1000, 'cabinet', '2026-01-15 10:00+01', '{CHEF}')$q$,
      'OK', ''],
    array['controle', '85b. … créée dans la transaction, elle se juge', 'chef', $q$insert into operations_caisse (id, dossier_id, genre, date, montant, origine, cree_par) values ('{X1}', '{R}', 'prelevement', '2026-02-01', 1000, 'cabinet', '{CHEF}')$q$,
      '23514', 'Ce prélèvement de 1000,00 € rendrait la caisse négative le 01/02/2026 (−1000,00 €) : saisis d''abord les recettes en espèces qui le précèdent.'],
    array['controle', '85c. une opération retirée, réinsérée telle quelle, une autre et son écriture', 'chef', $q$insert into operations_caisse (id, dossier_id, genre, date, montant, categorie_id, encaissements_du_jour, origine, cree_le, cree_par, retire_le, retire_par)
      values ('{X2}', '{R}', 'recette', '2026-02-02', 40, '{KR}', '{}', 'cabinet', '2026-01-15 10:00+01', '{CHEF}', '2026-01-16 10:00+01', '{CHEF}');
      insert into operations_caisse (id, dossier_id, genre, date, montant, origine, cree_le, cree_par) values ('{X3}', '{R}', 'apport', '2026-02-03', 40, 'cabinet', '2026-01-15 10:00+01', '{CHEF}');
      insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id) values
        ('{R}', '2026-02-03', '530000', 'Apport en caisse de l''exploitant', 40, 'debit', '{X3}'), ('{R}', '2026-02-03', '108000', 'Apport en caisse de l''exploitant', 40, 'credit', '{X3}')$q$,
      'OK', ''],
    array['controle', '85d. … une écriture qui n''est pas au jour de son opération', 'chef', $q$insert into operations_caisse (id, dossier_id, genre, date, montant, origine, cree_le, cree_par) values ('{X3}', '{R}', 'apport', '2026-02-03', 40, 'cabinet', '2026-01-15 10:00+01', '{CHEF}');
      insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id) values ('{R}', '2026-02-04', '530000', 'x', 40, 'debit', '{X3}')$q$,
      '23514', 'Cette écriture ne suit pas son opération de caisse : son dossier, sa date, ou sa pièce.'],
    array['controle', '85e. … ni sur une opération retirée', 'chef', $q$insert into operations_caisse (id, dossier_id, genre, date, montant, categorie_id, encaissements_du_jour, origine, cree_le, cree_par, retire_le, retire_par)
      values ('{X2}', '{R}', 'recette', '2026-02-02', 40, '{KR}', '{}', 'cabinet', '2026-01-15 10:00+01', '{CHEF}', '2026-01-16 10:00+01', '{CHEF}');
      insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id) values ('{R}', '2026-02-02', '530000', 'x', 40, 'debit', '{X2}')$q$,
      '23514', 'Cette écriture ne suit pas son opération de caisse : son dossier, sa date, ou sa pièce.'],
    array['controle', '86. un paiement par la caisse réinséré, sa pièce du dossier, et sa contrepartie', 'chef', $q$insert into operations_caisse (id, dossier_id, genre, date, montant, piece_id, origine, cree_le, cree_par) values ('{X4}', '{R}', 'paiement', '2026-02-05', -30, '{PR}', 'cabinet', '2026-01-15 10:00+01', '{CHEF}');
      insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{R}', '2026-02-05', '530000', 'essai', 30, 'credit', '{X4}', '{PR}')$q$,
      'OK', ''],
    array['controle', '86b. … la pièce d''un autre dossier', 'chef', $q$insert into operations_caisse (id, dossier_id, genre, date, montant, piece_id, origine, cree_le, cree_par) values ('{X4}', '{R}', 'paiement', '2026-02-05', -30, '{PT}', 'cabinet', '2026-01-15 10:00+01', '{CHEF}')$q$,
      '23514', 'La pièce d''un paiement par la caisse est une pièce de son dossier.'],
    array['controle', '86c. … une contrepartie sur une autre pièce', 'chef', $q$insert into operations_caisse (id, dossier_id, genre, date, montant, piece_id, origine, cree_le, cree_par) values ('{X4}', '{R}', 'paiement', '2026-02-05', -30, '{PR}', 'cabinet', '2026-01-15 10:00+01', '{CHEF}');
      insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{R}', '2026-02-05', '530000', 'essai', 30, 'credit', '{X4}', '{PT}')$q$,
      '23514', 'Cette écriture ne suit pas son opération de caisse : son dossier, sa date, ou sa pièce.'],
    array['controle', '86d. … un paiement créé dans la transaction qui viderait la caisse', 'chef', $q$insert into operations_caisse (id, dossier_id, genre, date, montant, piece_id, origine, cree_par) values ('{X4}', '{R}', 'paiement', '2026-02-05', -30, '{PR}', 'cabinet', '{CHEF}')$q$,
      '23514', 'Ce paiement de 30,00 € rendrait la caisse négative le 05/02/2026 (−30,00 €) : saisis d''abord les recettes en espèces qui le précèdent ; si tu as payé de ta poche, ce n''est pas la caisse : c''est une note de frais.'],
    array['controle', '87. un versement réinséré qui vide la caisse passe', 'chef', $q$insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut, compte_bilan, created_at) values ('{MR1}', '{R}', '2026-02-06', 'ESSAI VERSEMENT', 100, 'rapprochee', '530000', '2026-01-15 10:00+01')$q$,
      'OK', ''],
    array['controle', '87b. … créé dans la transaction, il se juge', 'chef', $q$insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut, compte_bilan) values ('{MR1}', '{R}', '2026-02-06', 'ESSAI VERSEMENT', 100, 'rapprochee', '530000')$q$,
      '23514', 'Ce versement de 100,00 € rendrait la caisse négative le 06/02/2026 (−100,00 €) : saisis d''abord les recettes en espèces qui le précèdent.'],
    array['controle', '87c. … réinsérée dans un dossier dont un exercice est validé, la porte se ferme : il se juge', 'chef', $q$insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut, compte_bilan, created_at) values ('{MR1}', '{V}', '2026-02-06', 'ESSAI VERSEMENT', 200, 'rapprochee', '530000', '2026-01-15 10:00+01')$q$,
      '23514', 'Ce versement de 200,00 € rendrait la caisse négative le 06/02/2026 (−100,00 €) : saisis d''abord les recettes en espèces qui le précèdent.'],
    array['controle', '88. une ouverture au crédit réinsérée passe', 'chef', $q$insert into a_nouveaux (id, dossier_id, date, compte, sens, montant, source_nom, source_empreinte, created_at) values ('{AN6}', '{R}', '2026-01-01', '530000', 'credit', 5, 'balance-essai-caisse-r.csv', repeat('d', 64), '2026-01-15 10:00+01')$q$,
      'OK', ''],
    array['controle', '88b. … créée dans la transaction, elle se juge', 'chef', $q$insert into a_nouveaux (id, dossier_id, date, compte, sens, montant, source_nom, source_empreinte) values ('{AN6}', '{R}', '2026-01-01', '530000', 'credit', 5, 'balance-essai-caisse-r.csv', repeat('d', 64))$q$,
      '23514', 'Une ouverture de la caisse au crédit, 5,00 €, la rendrait négative le 01/01/2026 (−5,00 €) : le solde d''une caisse est débiteur ou nul.'],
    array['controle', '88c. une caisse que la restauration laisse négative se remplit encore : un apport ne se juge pas', 'chef', $q$insert into operations_caisse (id, dossier_id, genre, date, montant, origine, cree_le, cree_par) values ('{X1}', '{R}', 'prelevement', '2026-02-01', 1000, 'cabinet', '2026-01-15 10:00+01', '{CHEF}');
      select enregistrer_operation_caisse('{R}', 'apport', '2026-02-02', 10, null, null, null, '[{"compte":"530000","sens":"debit","montant":10},{"compte":"108000","sens":"credit","montant":10}]')$q$,
      'OK', ''],
    array['controle', '89. une contre-passation en espèces réinsérée passe (créée dans la transaction : 74e)', 'chef', $q$insert into encaissements_factures (dossier_id, facture_id, date_encaissement, montant, moyen, annule_id, motif, cree_le)
      select e.dossier_id, e.facture_id, '2026-03-18', -e.montant, e.moyen, e.id, 'ESSAI CAISSE', '2026-01-15 10:00+01' from encaissements_factures e where e.dossier_id = '{B}' and e.date_encaissement = '2026-03-16'$q$,
      'OK', ''],
    array['controle', '89b. un compte qui n''est pas super-administrateur ne réinsère pas : la garde', 'autre', $q$insert into operations_caisse (dossier_id, genre, date, montant, origine, cree_le) values ('{DA}', 'prelevement', '2026-02-01', 1000, 'cabinet', '2026-01-15 10:00+01')$q$,
      '42501', case when exists (select 1 from pg_trigger g where g.tgrelid = 'public.operations_caisse'::regclass and g.tgname = '_acces_avant_les_gardes') then 'new row violates row-level security policy for table "operations_caisse"' else 'Une opération de caisse ne s''écrit que par les fonctions de la caisse, avec son écriture.' end],

    -- ══ 90 à 95. Les gardes et les contraintes, sans les fonctions ══════════
    array['controle', '90. une opération ne se modifie pas, même par le propriétaire', 'postgres', $q$update operations_caisse set montant = 1 where dossier_id = '{T}' and genre = 'apport'$q$,
      '42501', 'Une opération de caisse ne se modifie pas : elle se retire, puis se saisit de nouveau.'],
    array['controle', '90b. … ni son retrait sans le réglage de cette opération', 'postgres', $q$select set_config('jd.caisse', 'ca155e00-0000-4000-8000-0000000000ee', true);
      update operations_caisse set retire_le = now() where dossier_id = '{T}' and genre = 'prelevement'$q$,
      '42501', 'Une opération de caisse ne se modifie pas : elle se retire, puis se saisit de nouveau.'],
    array['controle', '90c. … ni le retrait mêlé à une autre colonne', 'postgres', $q$select set_config('jd.caisse', (select id::text from operations_caisse where dossier_id = '{T}' and genre = 'prelevement'), true);
      update operations_caisse set retire_le = now(), montant = 1 where dossier_id = '{T}' and genre = 'prelevement'$q$,
      '42501', 'Une opération de caisse ne se modifie pas : elle se retire, puis se saisit de nouveau.'],
    array['controle', '90d. … ni deux fois', 'postgres', $q$select set_config('jd.caisse', (select id::text from operations_caisse where dossier_id = '{T}' and genre = 'prelevement'), true);
      update operations_caisse set retire_le = now() where dossier_id = '{T}' and genre = 'prelevement';
      update operations_caisse set retire_le = now() + interval '1 second' where dossier_id = '{T}' and genre = 'prelevement'$q$,
      '42501', 'Une opération de caisse ne se modifie pas : elle se retire, puis se saisit de nouveau.'],
    array['controle', '90d2. … ni après la fonction, dans la même transaction : son réglage ne lui survit pas', 'postgres', $q$select set_config('request.jwt.claims', json_build_object('sub', '{CHEF}', 'role', 'authenticated')::text, true);
      select enregistrer_operation_caisse('{T}', 'apport', '2026-03-04', 5, null, null, null, '[{"compte":"530000","sens":"debit","montant":5},{"compte":"108000","sens":"credit","montant":5}]');
      select set_config('request.jwt.claims', '', true);
      update operations_caisse set retire_le = now() where dossier_id = '{T}' and date = '2026-03-04'$q$,
      '42501', 'Une opération de caisse ne se modifie pas : elle se retire, puis se saisit de nouveau.'],
    array['valeur', '90e. le chef ne modifie rien en direct : aucune policy de mise à jour', 'chef', $q$with m as (update operations_caisse set montant = 1 where dossier_id = '{T}' returning 1) select count(*)::text from m$q$, '', '0'],
    array['controle', '91. l''écriture d''une opération ne se modifie pas', 'chef', $q$update ecritures_brouillon set libelle = 'x' where operation_caisse_id = (select id from operations_caisse where dossier_id = '{T}' and genre = 'apport')$q$,
      '42501', 'L''écriture d''une opération de caisse ne se modifie pas : retire l''opération, puis saisis-la de nouveau.'],
    array['controle', '91b. … ni ne s''écrit sur une ligne qui n''en citait pas', 'chef', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens) values ('{G}', '2026-03-01', '606000', 'essai', 1, 'debit');
      update ecritures_brouillon set operation_caisse_id = (select id from operations_caisse where dossier_id = '{T}' and genre = 'apport') where dossier_id = '{G}'$q$,
      '42501', 'L''écriture d''une opération de caisse ne s''écrit qu''avec cette opération, par la fonction de la caisse.'],
    array['controle', '91c. la ligne d''une opération ne porte aucune autre source', 'postgres', $q$select set_config('jd.caisse', (select id::text from operations_caisse where dossier_id = '{T}' and genre = 'apport'), true);
      insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, ligne_bancaire_id)
      select '{T}', '2026-03-01', '530000', 'x', 1, 'debit', o.id, '{MV1}' from operations_caisse o where o.dossier_id = '{T}' and o.genre = 'apport'$q$,
      '23514', 'new row for relation "ecritures_brouillon" violates check constraint "ecritures_brouillon_caisse_sans_autre_source"%'],
    array['controle', '91d. … ni, hors d''un paiement, une pièce', 'postgres', $q$select set_config('jd.caisse', (select id::text from operations_caisse where dossier_id = '{T}' and genre = 'apport'), true);
      insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id)
      select '{T}', '2026-03-01', '530000', 'x', 1, 'debit', o.id, '{PT}' from operations_caisse o where o.dossier_id = '{T}' and o.genre = 'apport'$q$,
      '23514', 'Cette écriture ne suit pas son opération de caisse : son dossier, sa date, ou sa pièce.'],
    array['controle', '91e. … et sous ce réglage, la ligne au jour de son opération passe (le contrôle POSITIF de la garde)', 'postgres', $q$select set_config('jd.caisse', (select id::text from operations_caisse where dossier_id = '{T}' and genre = 'apport'), true);
      insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id)
      select '{T}', '2026-03-01', '530000', 'x', 1, 'debit', o.id from operations_caisse o where o.dossier_id = '{T}' and o.genre = 'apport'$q$,
      'OK', ''],
    array['controle', '91f. … ni la pièce de l''écriture d''une opération', 'chef', $q$update ecritures_brouillon set piece_id = '{PT}' where operation_caisse_id = (select id from operations_caisse where dossier_id = '{T}' and genre = 'apport')$q$,
      '42501', 'L''écriture d''une opération de caisse ne se modifie pas : retire l''opération, puis saisis-la de nouveau.'],
    array['controle', '91g. … ni dans un autre dossier que le sien', 'postgres', $q$select set_config('jd.caisse', (select id::text from operations_caisse where dossier_id = '{T}' and genre = 'apport'), true);
      insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id)
      select '{G}', '2026-03-01', '530000', 'x', 1, 'debit', o.id from operations_caisse o where o.dossier_id = '{T}' and o.genre = 'apport'$q$,
      '23514', 'Cette écriture ne suit pas son opération de caisse : son dossier, sa date, ou sa pièce.'],
    array['controle', '92. une opération ne s''écrit pas en direct, sans réglage et hors de la restauration', 'postgres', $q$insert into operations_caisse (dossier_id, genre, date, montant, origine) values ('{G}', 'apport', '2026-03-01', 10, 'cabinet')$q$,
      '42501', 'Une opération de caisse ne s''écrit que par les fonctions de la caisse, avec son écriture.'],
    -- Les contraintes de la table : chaque insertion, sous le réglage de son identifiant, pour passer la garde.
    array['controle', '93. le genre', 'postgres', $q$select set_config('jd.caisse', '{X5}', true); insert into operations_caisse (id, dossier_id, genre, date, montant, origine) values ('{X5}', '{G}', 'don', '2026-03-01', 10, 'cabinet')$q$,
      '23514', '%violates check constraint "operations_caisse_genre"%'],
    array['controle', '93b. la date d''avant 2000', 'postgres', $q$select set_config('jd.caisse', '{X5}', true); insert into operations_caisse (id, dossier_id, genre, date, montant, origine) values ('{X5}', '{G}', 'apport', '1999-12-31', 10, 'cabinet')$q$,
      '23514', '%violates check constraint "operations_caisse_date"%'],
    array['controle', '93c. le montant nul', 'postgres', $q$select set_config('jd.caisse', '{X5}', true); insert into operations_caisse (id, dossier_id, genre, date, montant, origine) values ('{X5}', '{G}', 'apport', '2026-03-01', 0, 'cabinet')$q$,
      '23514', '%violates check constraint "operations_caisse_montant"%'],
    array['controle', '93d. le montant pas au centime', 'postgres', $q$select set_config('jd.caisse', '{X5}', true); insert into operations_caisse (id, dossier_id, genre, date, montant, origine) values ('{X5}', '{G}', 'apport', '2026-03-01', 1.005, 'cabinet')$q$,
      '23514', '%violates check constraint "operations_caisse_montant"%'],
    array['controle', '93e. un prélèvement négatif', 'postgres', $q$select set_config('jd.caisse', '{X5}', true); insert into operations_caisse (id, dossier_id, genre, date, montant, origine) values ('{X5}', '{G}', 'prelevement', '2026-03-01', -10, 'cabinet')$q$,
      '23514', '%violates check constraint "operations_caisse_montant_positif"%'],
    array['controle', '93f. une recette sans catégorie', 'postgres', $q$select set_config('jd.caisse', '{X5}', true); insert into operations_caisse (id, dossier_id, genre, date, montant, encaissements_du_jour, origine) values ('{X5}', '{G}', 'recette', '2026-03-01', 10, '{}', 'cabinet')$q$,
      '23514', '%violates check constraint "operations_caisse_categorie"%'],
    array['controle', '93g. un taux sur un apport', 'postgres', $q$select set_config('jd.caisse', '{X5}', true); insert into operations_caisse (id, dossier_id, genre, date, montant, taux_tva, origine) values ('{X5}', '{G}', 'apport', '2026-03-01', 10, 20, 'cabinet')$q$,
      '23514', '%violates check constraint "operations_caisse_taux"%'],
    array['controle', '93h. une recette sans ensemble du jour', 'postgres', $q$select set_config('jd.caisse', '{X5}', true); insert into operations_caisse (id, dossier_id, genre, date, montant, categorie_id, origine) values ('{X5}', '{G}', 'recette', '2026-03-01', 10, '{KG}', 'cabinet')$q$,
      '23514', '%violates check constraint "operations_caisse_encaissements_du_jour"%'],
    array['controle', '93i. un ensemble du jour qui porte un nul', 'postgres', $q$select set_config('jd.caisse', '{X5}', true); insert into operations_caisse (id, dossier_id, genre, date, montant, categorie_id, encaissements_du_jour, origine) values ('{X5}', '{G}', 'recette', '2026-03-01', 10, '{KG}', array[null]::uuid[], 'cabinet')$q$,
      '23514', '%violates check constraint "operations_caisse_encaissements_du_jour"%'],
    array['controle', '93j. un paiement sans pièce', 'postgres', $q$select set_config('jd.caisse', '{X5}', true); insert into operations_caisse (id, dossier_id, genre, date, montant, origine) values ('{X5}', '{G}', 'paiement', '2026-03-01', -10, 'cabinet')$q$,
      '23514', '%violates check constraint "operations_caisse_piece"%'],
    array['controle', '93k. une origine inconnue', 'postgres', $q$select set_config('jd.caisse', '{X5}', true); insert into operations_caisse (id, dossier_id, genre, date, montant, origine) values ('{X5}', '{G}', 'apport', '2026-03-01', 10, 'banque')$q$,
      '23514', '%violates check constraint "operations_caisse_origine"%'],
    array['controle', '93l. une opération qui se remplace elle-même (la garde, avant la contrainte)', 'postgres', $q$select set_config('jd.caisse', '{X5}', true); insert into operations_caisse (id, dossier_id, genre, date, montant, origine, remplace_id) values ('{X5}', '{G}', 'apport', '2026-03-01', 10, 'cabinet', '{X5}')$q$,
      '23514', 'Une opération de caisse ne remplace qu''une opération de son dossier.'],
    array['controle', '93m. un auteur de retrait sans retrait', 'postgres', $q$select set_config('jd.caisse', '{X5}', true); insert into operations_caisse (id, dossier_id, genre, date, montant, origine, retire_par) values ('{X5}', '{G}', 'apport', '2026-03-01', 10, 'cabinet', '{CHEF}')$q$,
      '23514', '%violates check constraint "operations_caisse_retrait"%'],
    array['controle', '93n. un montant au-delà de ce que l''application compte', 'postgres', $q$select set_config('jd.caisse', '{X5}', true); insert into operations_caisse (id, dossier_id, genre, date, montant, origine) values ('{X5}', '{G}', 'apport', '2026-03-01', 10000000000000, 'cabinet')$q$,
      '23514', '%violates check constraint "operations_caisse_montant"%'],
    array['controle', '93o. un taux qui n''est pas celui du relevé', 'postgres', $q$select set_config('jd.caisse', '{X5}', true); insert into operations_caisse (id, dossier_id, genre, date, montant, categorie_id, taux_tva, encaissements_du_jour, origine) values ('{X5}', '{G}', 'recette', '2026-03-01', 10, '{KG}', 7, '{}', 'cabinet')$q$,
      '23514', '%violates check constraint "operations_caisse_taux"%'],
    array['controle', '94. une catégorie d''un autre dossier (la garde)', 'postgres', $q$select set_config('jd.caisse', '{X5}', true); insert into operations_caisse (id, dossier_id, genre, date, montant, categorie_id, encaissements_du_jour, origine) values ('{X5}', '{G}', 'recette', '2026-03-01', 10, '{KT}', '{}', 'cabinet')$q$,
      '23514', 'La catégorie d''une opération de caisse est une catégorie de son dossier, ou commune.'],
    array['controle', '94b. l''opération remplacée, d''un autre dossier', 'postgres', $q$select set_config('jd.caisse', '{X5}', true); insert into operations_caisse (id, dossier_id, genre, date, montant, origine, remplace_id)
      select '{X5}', '{G}', 'apport', '2026-03-01', 10, 'cabinet', o.id from operations_caisse o where o.dossier_id = '{T}' and o.genre = 'apport'$q$,
      '23514', 'Une opération de caisse ne remplace qu''une opération de son dossier.'],
    array['controle', '94c. deux opérations qui en remplacent une même', 'postgres', $q$select set_config('jd.caisse', '{X5}', true); insert into operations_caisse (id, dossier_id, genre, date, montant, origine, remplace_id)
      select '{X5}', '{T}', 'apport', '2026-03-01', 10, 'cabinet', o.id from operations_caisse o where o.dossier_id = '{T}' and o.genre = 'apport';
      select set_config('jd.caisse', '{X6}', true); insert into operations_caisse (id, dossier_id, genre, date, montant, origine, remplace_id)
      select '{X6}', '{T}', 'apport', '2026-03-01', 10, 'cabinet', o.id from operations_caisse o where o.dossier_id = '{T}' and o.genre = 'apport' and o.remplace_id is null$q$,
      '23505', '%violates unique constraint "operations_caisse_un_remplacement"%'],
    array['controle', '94d. une opération sous le réglage de son identifiant passe la garde (le contrôle POSITIF des contraintes)', 'postgres', $q$select set_config('jd.caisse', '{X5}', true); insert into operations_caisse (id, dossier_id, genre, date, montant, origine) values ('{X5}', '{G}', 'apport', '2026-03-01', 10, 'cabinet')$q$,
      'OK', ''],
    array['controle', '94e. une catégorie commune passe la garde', 'postgres', $q$select set_config('jd.caisse', '{X5}', true); insert into operations_caisse (id, dossier_id, genre, date, montant, categorie_id, encaissements_du_jour, origine) values ('{X5}', '{G}', 'recette', '2026-03-01', 10, '{KCOM}', '{}', 'cabinet')$q$,
      'OK', ''],
    array['controle', '95. un paiement sous le réglage, sa pièce du dossier : passe la garde ; il vide la caisse : la caisse le refuse', 'postgres', $q$select set_config('jd.caisse', '{X7}', true); insert into operations_caisse (id, dossier_id, genre, date, montant, piece_id, origine) values ('{X7}', '{R}', 'paiement', '2026-03-01', -10, '{PR}', 'cabinet')$q$,
      '23514', 'Ce paiement de 10,00 € rendrait la caisse négative le 01/03/2026 (−10,00 €) : saisis d''abord les recettes en espèces qui le précèdent ; si tu as payé de ta poche, ce n''est pas la caisse : c''est une note de frais.'],

    -- ══ 96 à 98. Ce que le catalogue dit ══════════
    array['valeur', '96. les droits d''exécution (anonyme, connecté)', 'postgres', $q$select string_agg(f || ':' || has_function_privilege('anon', 'public.' || f || a, 'execute') || ':' || has_function_privilege('authenticated', 'public.' || f || a, 'execute'), ',' order by f collate "C") from (values
      ('enregistrer_operation_caisse', '(uuid, text, date, numeric, uuid, numeric, uuid[], jsonb)'), ('enregistrer_operations_de_caisse', '(uuid, jsonb)'),
      ('garder_ecriture_de_caisse', '()'), ('garder_la_caisse', '()'), ('garder_operation_caisse', '()'),
      ('premier_jour_negatif_de_la_caisse', '(uuid)'), ('qui_ecrit_la_caisse', '(uuid)'), ('texte_caisse_negative', '(text, numeric, date, numeric)')) as t(f, a)$q$, '',
      'enregistrer_operation_caisse:false:true,enregistrer_operations_de_caisse:false:true,garder_ecriture_de_caisse:false:false,garder_la_caisse:false:false,garder_operation_caisse:false:false,premier_jour_negatif_de_la_caisse:false:false,qui_ecrit_la_caisse:false:false,texte_caisse_negative:false:false'],
    array['valeur', '96b. qui contourne la RLS, chacune avec son propre contrôle (les mots, non)', 'postgres', $q$select string_agg(proname || ':' || prosecdef, ',' order by proname collate "C") from pg_proc where pronamespace = 'public'::regnamespace and proname in ('enregistrer_operation_caisse', 'enregistrer_operations_de_caisse', 'garder_ecriture_de_caisse', 'garder_la_caisse', 'garder_operation_caisse', 'premier_jour_negatif_de_la_caisse', 'qui_ecrit_la_caisse', 'texte_caisse_negative')$q$, '',
      'enregistrer_operation_caisse:true,enregistrer_operations_de_caisse:true,garder_ecriture_de_caisse:true,garder_la_caisse:true,garder_operation_caisse:true,premier_jour_negatif_de_la_caisse:true,qui_ecrit_la_caisse:true,texte_caisse_negative:false'],
    -- Les déclencheurs lus par leur FONCTION, non par leur nom : un de plus se verrait. Les événements : insertion,
    -- suppression, mise à jour ; puis le moment (avant la ligne ou après elle).
    array['valeur', '97. les déclencheurs : dix de contrainte, différés, après chaque ligne — un sur les opérations, un par événement sur chacun des trois autres flux — ; deux gardes, avant chaque ligne', 'postgres', $q$select string_agg(t.tgname || ':' || c.relname || ':' || t.tgdeferrable || ':' || t.tginitdeferred || ':' || ((t.tgtype & 4) <> 0) || ((t.tgtype & 8) <> 0) || ((t.tgtype & 16) <> 0) || ':' || case when (t.tgtype & 1) = 0 then 'instruction' when (t.tgtype & 2) <> 0 then 'avant' else 'après' end || ':' || t.tgenabled::text, ',' order by t.tgname collate "C")
      from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgfoid in ('public.garder_la_caisse()'::regprocedure, 'public.garder_operation_caisse()'::regprocedure, 'public.garder_ecriture_de_caisse()'::regprocedure)$q$, '',
      'a_nouveaux_caisse_jamais_negative_insertion:a_nouveaux:true:true:truefalsefalse:après:O,a_nouveaux_caisse_jamais_negative_modification:a_nouveaux:true:true:falsefalsetrue:après:O,a_nouveaux_caisse_jamais_negative_suppression:a_nouveaux:true:true:falsetruefalse:après:O,'
      || 'ecritures_brouillon_caisse:ecritures_brouillon:false:false:truetruetrue:avant:O,'
      || 'encaissements_factures_caisse_jamais_negative_insertion:encaissements_factures:true:true:truefalsefalse:après:O,encaissements_factures_caisse_jamais_negative_modification:encaissements_factures:true:true:falsefalsetrue:après:O,encaissements_factures_caisse_jamais_negative_suppression:encaissements_factures:true:true:falsetruefalse:après:O,'
      || 'lignes_bancaires_caisse_jamais_negative_insertion:lignes_bancaires:true:true:truefalsefalse:après:O,lignes_bancaires_caisse_jamais_negative_modification:lignes_bancaires:true:true:falsefalsetrue:après:O,lignes_bancaires_caisse_jamais_negative_suppression:lignes_bancaires:true:true:falsetruefalse:après:O,'
      || 'operations_caisse_gardes:operations_caisse:false:false:truetruetrue:avant:O,operations_caisse_jamais_negative:operations_caisse:true:true:truetruetrue:après:O'],
    -- La condition de chacun, telle que le catalogue la rend : la racine 53, les espèces, une contre-passation ; aucune
    -- sur les opérations. Puis la racine du rôle `caisse`, que la condition suppose (la garde de tête la vérifie).
    array['valeur', '97d. la condition des déclencheurs de contrainte', 'postgres', $q$select string_agg(t.tgname || ' ' || coalesce(substring(pg_get_triggerdef(t.oid) from 'WHEN \((.*)\) EXECUTE'), '-'), ' | ' order by t.tgname collate "C")
      from pg_trigger t where t.tgfoid = 'public.garder_la_caisse()'::regprocedure$q$, '',
      'a_nouveaux_caisse_jamais_negative_insertion ("left"(new.compte, 2) = ''53''::text) | a_nouveaux_caisse_jamais_negative_modification (("left"(old.compte, 2) = ''53''::text) OR ("left"(new.compte, 2) = ''53''::text)) | a_nouveaux_caisse_jamais_negative_suppression ("left"(old.compte, 2) = ''53''::text)'
      || ' | encaissements_factures_caisse_jamais_negative_insertion ((new.moyen = ''especes''::text) OR (new.annule_id IS NOT NULL)) | encaissements_factures_caisse_jamais_negative_modification ((old.moyen = ''especes''::text) OR (new.moyen = ''especes''::text) OR (old.annule_id IS NOT NULL) OR (new.annule_id IS NOT NULL)) | encaissements_factures_caisse_jamais_negative_suppression ((old.moyen = ''especes''::text) OR (old.annule_id IS NOT NULL))'
      || ' | lignes_bancaires_caisse_jamais_negative_insertion ("left"(new.compte_bilan, 2) = ''53''::text) | lignes_bancaires_caisse_jamais_negative_modification (("left"(old.compte_bilan, 2) = ''53''::text) OR ("left"(new.compte_bilan, 2) = ''53''::text)) | lignes_bancaires_caisse_jamais_negative_suppression ("left"(old.compte_bilan, 2) = ''53''::text)'
      || ' | operations_caisse_jamais_negative -'],
    array['valeur', '97e. … et la racine du rôle de la caisse, que cette condition suppose', 'postgres', $q$select string_agg(role || ':' || racines::text, ',') from roles_comptables where role = 'caisse'$q$, '', 'caisse:{53}'],
    array['valeur', '97b. les clés : le dossier et l''écriture en cascade, la pièce gardée, la catégorie et l''opération remplacée sans action', 'postgres', $q$select string_agg(conname || ':' || confdeltype::text, ',' order by conname collate "C") from pg_constraint where contype = 'f'
      and (conrelid = 'public.operations_caisse'::regclass or conname = 'ecritures_brouillon_operation_caisse_id_fkey')$q$, '',
      'ecritures_brouillon_operation_caisse_id_fkey:c,operations_caisse_categorie_id_fkey:a,operations_caisse_dossier_id_fkey:c,operations_caisse_piece_id_fkey:r,operations_caisse_remplace_id_fkey:a'],
    array['valeur5h', '97c. la RLS et les deux policies, au compte connecté', 'postgres', $q$select (select relrowsecurity::text from pg_class where oid = 'public.operations_caisse'::regclass) || ',' || string_agg(policyname || ':' || cmd || ':' || array_to_string(roles, '+'), ',' order by policyname collate "C") from (select * from pg_policies where not (policyname = 'deux_facteurs' and permissive = 'RESTRICTIVE')) pg_policies where tablename = 'operations_caisse'$q$, '',
      'true,operations_caisse_lecture:SELECT:authenticated,operations_caisse_restauration:INSERT:authenticated'],
    array['valeur', '98. les mots de chaque refus de la caisse négative', 'postgres', $q$select string_agg(texte_caisse_negative(g, 500, '2026-03-05', -314.5), ' | ' order by o) from unnest(array['prelevement', 'especes_rendues', 'paiement', 'retrait_recette', 'retrait_apport', 'retrait_paiement',
      'versement', 'retrait_d_especes_retire', 'mouvement_change', 'contre_passation', 'retrait_encaissement', 'rattachement_encaissement', 'ouverture_au_credit', 'retrait_ouverture', 'ouverture_change', 'lot', 'autre']) with ordinality as u(g, o)$q$, '',
      'Ce prélèvement de 500,00 € rendrait la caisse négative le 05/03/2026 (−314,50 €) : saisis d''abord les recettes en espèces qui le précèdent.'
      || ' | Ces espèces rendues, 500,00 €, rendraient la caisse négative le 05/03/2026 (−314,50 €) : saisis d''abord les recettes en espèces qui les précèdent.'
      || ' | Ce paiement de 500,00 € rendrait la caisse négative le 05/03/2026 (−314,50 €) : saisis d''abord les recettes en espèces qui le précèdent ; si tu as payé de ta poche, ce n''est pas la caisse : c''est une note de frais.'
      || ' | Retirer cette recette de 500,00 € rendrait la caisse négative le 05/03/2026 (−314,50 €) : retire d''abord les sorties d''espèces qui la suivent.'
      || ' | Retirer cet apport de 500,00 € rendrait la caisse négative le 05/03/2026 (−314,50 €) : retire d''abord les sorties d''espèces qui le suivent.'
      || ' | Retirer ce paiement de 500,00 € rendrait la caisse négative le 05/03/2026 (−314,50 €) : retire d''abord les sorties d''espèces qui le suivent.'
      || ' | Ce versement de 500,00 € rendrait la caisse négative le 05/03/2026 (−314,50 €) : saisis d''abord les recettes en espèces qui le précèdent.'
      || ' | Retirer ce retrait d''espèces de 500,00 € pour la caisse rendrait la caisse négative le 05/03/2026 (−314,50 €) : retire d''abord les sorties d''espèces qui le suivent.'
      || ' | Ce changement d''un mouvement classé sur la caisse la rendrait négative le 05/03/2026 (−314,50 €).'
      || ' | Cette contre-passation de 500,00 € en espèces rendrait la caisse négative le 05/03/2026 (−314,50 €) : la caisse n''a plus ces espèces ce jour-là.'
      || ' | Retirer cet encaissement de 500,00 € en espèces rendrait la caisse négative le 05/03/2026 (−314,50 €) : ses espèces ont déjà servi.'
      || ' | Rattacher à un mouvement cet encaissement de 500,00 € en espèces rendrait la caisse négative le 05/03/2026 (−314,50 €) : ses espèces ont déjà servi.'
      || ' | Une ouverture de la caisse au crédit, 500,00 €, la rendrait négative le 05/03/2026 (−314,50 €) : le solde d''une caisse est débiteur ou nul.'
      || ' | Retirer l''ouverture de la caisse, 500,00 €, la rendrait négative le 05/03/2026 (−314,50 €) : retire d''abord les sorties d''espèces qui la suivent.'
      || ' | Ce changement de l''ouverture de la caisse la rendrait négative le 05/03/2026 (−314,50 €).'
      || ' | La caisse serait négative le 05/03/2026 (−314,50 €) : saisis d''abord les recettes en espèces qui précèdent ce jour.'
      || ' | Cette écriture rendrait la caisse négative le 05/03/2026 (−314,50 €).'],

    -- ══ 100 à 163. Le retrait, le remplacement et le versement d'espèces (étape C1b) ══════════
    array['jeu2', 'C1b : sept dossiers jetables, leurs catégories, leurs mouvements, une pièce', 'postgres', $q$insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, statut_tva, ventes_par_les_factures) values
      ('{R1}', 'ESSAI CAISSE R1', '{CAB}', 'tresorerie', '455000', null, false), ('{R2}', 'ESSAI CAISSE R2', '{CAB}', 'tresorerie', '455000', null, false),
      ('{R3}', 'ESSAI CAISSE R3', '{CAB}', 'tresorerie', '455000', null, false), ('{R4}', 'ESSAI CAISSE R4', '{CAB}', 'tresorerie', '455000', null, false),
      ('{R5}', 'ESSAI CAISSE R5', '{CAB}', 'tresorerie', '455000', null, false), ('{R6}', 'ESSAI CAISSE R6', '{CAB}', 'tresorerie', '455000', null, false),
      ('{R7}', 'ESSAI CAISSE R7', '{CAB}', 'tresorerie', '455000', 'redevable', false);
      insert into categories (id, dossier_id, code, libelle, compte_comptable, poste_2035) values
      ('{KR1}', '{R1}', 'essai_hon', 'Honoraires', '706000', 'AA'), ('{KR2}', '{R2}', 'essai_hon', 'Honoraires', '706000', 'AA'),
      ('{KR6}', '{R6}', 'essai_hon', 'Honoraires', '706000', 'AA'), ('{KR7}', '{R7}', 'essai_hon', 'Honoraires', '706000', 'AA');
      insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut) values
      ('{V1}', '{R3}', '2026-03-05', 'ESSAI VERSEMENT ESPECES', 60, 'non_rapprochee'), ('{V2}', '{R3}', '2026-03-06', 'ESSAI VERSEMENT ESPECES', 50, 'non_rapprochee'),
      ('{V3}', '{R3}', '2026-03-07', 'ESSAI RETRAIT DAB', -30, 'non_rapprochee'), ('{V4}', '{R4}', '2026-03-05', 'ESSAI VERSEMENT ESPECES', 30, 'non_rapprochee'),
      ('{V5}', '{R4}', '2026-03-06', 'ESSAI VERSEMENT ESPECES', 5, 'non_rapprochee'), ('{V6}', '{E}', '2026-03-05', 'ESSAI VERSEMENT ESPECES', 20, 'non_rapprochee'),
      ('{V7}', '{DC}', '2026-03-05', 'ESSAI VERSEMENT ESPECES', 10, 'non_rapprochee');
      insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut) values
      ('{PR6}', '{R6}', '{R6}/essai-caisse-r6.pdf', 'essai-caisse-r6.pdf', 'achat', 'a_valider')$q$, '', ''],
    -- La numérotation qui continue (étape A9a, préparée) : le cabinet valide dans la série de son mandataire (M, MA) ; les
    -- dossiers de cet essai lui posent la série d'hier (F, A), celle du client prenant C et D, pour que les numéros qu'il
    -- éprouve restent ceux d'hier (la série de qui valide s'éprouve dans numerotationContinue.sql). Sans la migration, rien.
    array['jeu2', 'A9a : la série d''hier au cabinet (2)', 'postgres', $q$do $a9a$
      declare d uuid; m record;
      begin
        if to_regprocedure('public.fixer_modele_numerotation(uuid, text, text, text, boolean, integer, integer)') is null then
          return;
        end if;
        execute 'set local role authenticated';
        perform set_config('request.jwt.claims', '{"sub":"bd6bd047-0ef0-4c9d-a319-1b642aaf2162","role":"authenticated"}', true);
        for d in select x.id from public.dossiers x
                  where x.id::text like 'ca155e00-0000-4000-%'
                    and not exists (select 1 from public.modeles_numerotation y where y.dossier_id = x.id)
                  order by x.id loop
          for m in select * from (values (1, 'facture', 'client', 'C{AAAA}-{N:4}'), (2, 'avoir', 'client', 'D{AAAA}-{N:4}'),
                                         (3, 'facture', 'mandataire', 'F{AAAA}-{N:4}'), (4, 'avoir', 'mandataire', 'A{AAAA}-{N:4}')) as v(rang, nature, emetteur, modele)
                   order by v.rang loop
            perform public.fixer_modele_numerotation(d, m.nature, m.emetteur, m.modele, true, 2000);
          end loop;
        end loop;
        execute 'reset role';
        perform set_config('request.jwt.claims', '', true);
      end $a9a$$q$, '', ''],
    array['jeu2', 'C1b : le plan de R4, la caisse au 531000, restauré par le super-administrateur avant toute écriture', 'postgres', $q$select set_config('request.jwt.claims', json_build_object('sub', '{CHEF}', 'role', 'authenticated')::text, true);
      insert into plan_comptable_dossier (dossier_id, role, compte, origine) values ('{R4}', 'caisse', '531000', 'dossier');
      select set_config('request.jwt.claims', '', true)$q$, '', ''],
    -- R1 : un apport de 100 € le 01/03, une recette de 40 € le 02/03, un prélèvement de 80 € le 03/03, des espèces
    -- rendues de 10 € le 04/03 — la caisse à 100, 140, 60, puis 50 €.
    array['fait2', '101. R1 : quatre opérations, saisies d''un mois', 'chef', $q$select enregistrer_operations_de_caisse('{R1}', '[
      {"genre":"apport","date":"2026-03-01","montant":100,"ecritures":[{"compte":"530000","sens":"debit","montant":100},{"compte":"108000","sens":"credit","montant":100}]},
      {"genre":"recette","date":"2026-03-02","montant":40,"categorie_id":"{KR1}","encaissements_du_jour":[],"ecritures":[{"compte":"530000","sens":"debit","montant":40},{"compte":"706000","sens":"credit","montant":40}]},
      {"genre":"prelevement","date":"2026-03-03","montant":80,"ecritures":[{"compte":"108000","sens":"debit","montant":80},{"compte":"530000","sens":"credit","montant":80}]},
      {"genre":"recette","date":"2026-03-04","montant":-10,"categorie_id":"{KR1}","encaissements_du_jour":[],"ecritures":[{"compte":"530000","sens":"credit","montant":10},{"compte":"706000","sens":"debit","montant":10}]}]')$q$, 'OK', ''],
    array['capture2', 'l''apport de R1', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{R1}' and o.genre = 'apport'$q$, 'R1AP', ''],
    array['capture2', 'la recette de R1', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{R1}' and o.genre = 'recette' and o.montant > 0$q$, 'R1RE', ''],
    array['capture2', 'le prélèvement de R1', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{R1}' and o.genre = 'prelevement'$q$, 'R1PR', ''],
    array['capture2', 'les espèces rendues de R1', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{R1}' and o.genre = 'recette' and o.montant < 0$q$, 'R1ER', ''],
    array['capture2', 'l''opération du dossier du client, saisie par le chef (4)', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{DC}' and o.cree_le = now()$q$, 'DCOP', ''],
    array['capture2', 'l''opération du dossier de l''autre cabinet (6b)', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{DA}'$q$, 'DAOP', ''],

    -- ══ 102 à 106. Qui retire et remplace ══════════
    array['controle2', '102. un anonyme n''exécute pas le retrait', 'anon', $q$select retirer_operation_caisse('{R1}', '{R1RE}')$q$,
      '42501', 'permission denied for function retirer_operation_caisse'],
    array['controle2', '102b. … ni le remplacement', 'anon', $q$select remplacer_operation_caisse('{R1}', '{R1RE}', 'recette', '2026-03-02', 45, '{KR1}', null, '{}', '[]')$q$,
      '42501', 'permission denied for function remplacer_operation_caisse'],
    array['controle2', '103. un compte rattaché à rien ne retire pas', 'inconnu', $q$select retirer_operation_caisse('{R1}', '{R1RE}')$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle2', '103b. … ni ne remplace', 'inconnu', $q$select remplacer_operation_caisse('{R1}', '{R1RE}', 'recette', '2026-03-02', 45, '{KR1}', null, '{}', '[]')$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle2', '104. le client ne retire pas une opération de la caisse de son dossier', 'client', $q$select retirer_operation_caisse('{DC}', '{DCOP}')$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle2', '104b. … ni ne la remplace', 'client', $q$select remplacer_operation_caisse('{DC}', '{DCOP}', 'apport', '2026-03-03', 20, null, null, null, '[]')$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle2', '104c. … ni une opération d''un autre dossier', 'client', $q$select retirer_operation_caisse('{R1}', '{R1RE}')$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle2', '104d. ordre : l''accès avant l''opération (le client, un identifiant qui n''existe pas)', 'client', $q$select retirer_operation_caisse('{DC}', 'ca155e00-0000-4000-8008-0000000000ff')$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle2', '105. le chef d''un autre cabinet ne retire pas', 'autre', $q$select retirer_operation_caisse('{R1}', '{R1RE}')$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle2', '105b. … ni ne remplace', 'autre', $q$select remplacer_operation_caisse('{R1}', '{R1RE}', 'recette', '2026-03-02', 45, '{KR1}', null, '{}', '[]')$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle2', '105c. … et retire dans son dossier (le contrôle POSITIF du profil)', 'autre', $q$select retirer_operation_caisse('{DA}', '{DAOP}')$q$,
      'OK', ''],
    array['controle2', '106. le chef retire dans le dossier même du client (le contrôle POSITIF)', 'chef', $q$select retirer_operation_caisse('{DC}', '{DCOP}')$q$,
      'OK', ''],
    array['controle2', '106b. un dossier qui n''existe pas, sous les mêmes mots, même pour le super-administrateur', 'chef', $q$select retirer_operation_caisse('ca155e00-0000-4000-8000-0000000000ff', '{R1RE}')$q$,
      '42501', 'Accès refusé à ce dossier.'],

    -- ══ 110 à 114. Les refus du retrait, dans l'ordre ══════════
    array['controle2', '110. une opération d''un autre dossier', 'chef', $q$select retirer_operation_caisse('{R2}', '{R1RE}')$q$,
      'P0002', 'Cette opération n''est pas dans la caisse de ce dossier : relis ta caisse.'],
    array['controle2', '110b. un identifiant qui n''existe pas', 'chef', $q$select retirer_operation_caisse('{R1}', 'ca155e00-0000-4000-8008-0000000000ff')$q$,
      'P0002', 'Cette opération n''est pas dans la caisse de ce dossier : relis ta caisse.'],
    array['controle2', '110c. un identifiant nul', 'chef', $q$select retirer_operation_caisse('{R1}', null)$q$,
      'P0002', 'Cette opération n''est pas dans la caisse de ce dossier : relis ta caisse.'],
    array['controle2', '111. une opération déjà retirée, depuis la lecture', 'chef', $q$select retirer_operation_caisse('{R1}', '{R1RE}'); select retirer_operation_caisse('{R1}', '{R1RE}')$q$,
      'P0002', 'Cette opération a été retirée ou remplacée depuis ta lecture : relis ta caisse.'],
    array['controle2', '112. un apport dont les espèces ont servi', 'chef', $q$select retirer_operation_caisse('{R1}', '{R1AP}')$q$,
      '23514', 'Retirer cet apport de 100,00 € rendrait la caisse négative le 03/03/2026 (−40,00 €) : retire d''abord les sorties d''espèces qui le suivent.'],
    array['controle2', '112b. … le refus vient de la fonction, dans l''appel même', 'chef', $q$select retirer_operation_caisse('{R1}', '{R1AP}');
      select 1 / 0$q$,
      '23514', 'Retirer cet apport de 100,00 € rendrait la caisse négative le 03/03/2026 (−40,00 €) : retire d''abord les sorties d''espèces qui le suivent.'],
    array['controle2', '112c. une recette dont les espèces ont servi (un prélèvement de 45 € le 05/03 la suit)', 'chef', $q$select enregistrer_operation_caisse('{R1}', 'prelevement', '2026-03-05', 45, null, null, null, '[{"compte":"108000","sens":"debit","montant":45},{"compte":"530000","sens":"credit","montant":45}]');
      select retirer_operation_caisse('{R1}', '{R1RE}')$q$,
      '23514', 'Retirer cette recette de 40,00 € rendrait la caisse négative le 05/03/2026 (−35,00 €) : retire d''abord les sorties d''espèces qui la suivent.'],
    array['controle2', '112d. … sans le prélèvement qui la suit, la même recette se retire (les refus de 112 ne sont pas aveugles)', 'chef', $q$select retirer_operation_caisse('{R1}', '{R1RE}')$q$,
      'OK', ''],
    array['controle2', '113. un prélèvement se retire, sans être jugé (il rend des espèces à la caisse)', 'chef', $q$select retirer_operation_caisse('{R1}', '{R1PR}')$q$,
      'OK', ''],
    array['controle2', '113b. des espèces rendues se retirent de même', 'chef', $q$select retirer_operation_caisse('{R1}', '{R1ER}')$q$,
      'OK', ''],
    array['controle2', '113d. … même quand un versement du 05/03 met la caisse sous zéro dans la même transaction, et qu''un apport l''en sort : elle se juge à la fin', 'chef', $q$insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut)
        values ('ca155e00-0000-4000-8007-000000000008', '{R1}', '2026-03-05', 'ESSAI VERSEMENT ESPECES', 70, 'non_rapprochee');
      select ecrire_mouvement_compte_bilan('ca155e00-0000-4000-8007-000000000008', '530000', '[{"compte":"512000","sens":"debit","montant":70},{"compte":"530000","sens":"credit","montant":70}]');
      select retirer_operation_caisse('{R1}', '{R1ER}');
      select enregistrer_operation_caisse('{R1}', 'apport', '2026-03-05', 20, null, null, null, '[{"compte":"530000","sens":"debit","montant":20},{"compte":"108000","sens":"credit","montant":20}]')$q$,
      'OK', ''],
    -- Une assertion lève par `1 / (random() * 0)::integer`, que le planificateur ne calcule pas d'avance : `1 / 0`, une
    -- constante, il le replierait avant même de juger la condition, et l'assertion lèverait toujours.
    array['controle2', '113c. le retrait rend l''opération retirée, sa date et son auteur posés', 'chef', $q$select case when (r).id <> '{R1PR}' or (r).retire_le is distinct from now() or (r).retire_par is distinct from '{CHEF}'::uuid then 1 / (random() * 0)::integer end
      from (select retirer_operation_caisse('{R1}', '{R1PR}') as r) x$q$,
      'OK', ''],

    -- ══ 114 et 115. Ce que le retrait écrit : R1 perd sa recette ══════════
    array['fait2', '114. le chef retire la recette de R1', 'chef', $q$select retirer_operation_caisse('{R1}', '{R1RE}')$q$, 'OK', ''],
    array['valeur2', '114b. les opérations de R1 : la recette retirée, par le chef, maintenant ; rien d''autre ne change', 'postgres', $q$select string_agg(o.genre || '|' || o.montant || '|' || (o.retire_le is not null) || '|' || coalesce((o.retire_le = now())::text, '-')
        || '|' || coalesce((o.retire_par = '{CHEF}')::text, '-') || '|' || coalesce(o.remplace_id::text, '-'), ',' order by o.date)
      from operations_caisse o where o.dossier_id = '{R1}'$q$, '',
      'apport|100|false|-|-|-,recette|40|true|true|true|-,prelevement|80|false|-|-|-,recette|-10|false|-|-|-'],
    array['valeur2', '114c. … et ses lignes du brouillon parties avec elle, les autres intactes', 'postgres', $q$select string_agg(b.date || '|' || b.compte || '|' || b.sens || '|' || b.montant, ',' order by b.date, b.compte)
      from ecritures_brouillon b where b.dossier_id = '{R1}'$q$, '',
      '2026-03-01|108000|credit|100,2026-03-01|530000|debit|100,2026-03-03|108000|debit|80,2026-03-03|530000|credit|80,2026-03-04|530000|credit|10,2026-03-04|706000|debit|10'],
    array['controle2', '114d. le réglage de la caisse ne survit ni au retrait ni au remplacement', 'chef', $q$select retirer_operation_caisse('{R1}', '{R1PR}');
      select case when coalesce(current_setting('jd.caisse', true), '') <> '' then 1 / (random() * 0)::integer end;
      select remplacer_operation_caisse('{R1}', '{R1ER}', 'recette', '2026-03-04', -5, '{KR1}', null, '{}', '[{"compte":"530000","sens":"credit","montant":5},{"compte":"706000","sens":"debit","montant":5}]');
      select case when coalesce(current_setting('jd.caisse', true), '') <> '' then 1 / (random() * 0)::integer end$q$,
      'OK', ''],
    array['controle2', '115. la retirer de nouveau se refuse', 'chef', $q$select retirer_operation_caisse('{R1}', '{R1RE}')$q$,
      'P0002', 'Cette opération a été retirée ou remplacée depuis ta lecture : relis ta caisse.'],
    array['controle2', '115b. l''apport, sans la recette : la caisse plus bas encore', 'chef', $q$select retirer_operation_caisse('{R1}', '{R1AP}')$q$,
      '23514', 'Retirer cet apport de 100,00 € rendrait la caisse négative le 03/03/2026 (−80,00 €) : retire d''abord les sorties d''espèces qui le suivent.'],

    -- ══ 120 à 128. Le remplacement : R2, un apport de 100 € le 01/03, une recette de 50 € le 02/03, un prélèvement de
    -- 140 € le 03/03 — la caisse à 100, 150, puis 10 € ══════════
    array['fait2', '120. R2 : trois opérations, saisies d''un mois', 'chef', $q$select enregistrer_operations_de_caisse('{R2}', '[
      {"genre":"apport","date":"2026-03-01","montant":100,"ecritures":[{"compte":"530000","sens":"debit","montant":100},{"compte":"108000","sens":"credit","montant":100}]},
      {"genre":"recette","date":"2026-03-02","montant":50,"categorie_id":"{KR2}","encaissements_du_jour":[],"ecritures":[{"compte":"530000","sens":"debit","montant":50},{"compte":"706000","sens":"credit","montant":50}]},
      {"genre":"prelevement","date":"2026-03-03","montant":140,"ecritures":[{"compte":"108000","sens":"debit","montant":140},{"compte":"530000","sens":"credit","montant":140}]}]')$q$, 'OK', ''],
    array['capture2', 'l''apport de R2', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{R2}' and o.genre = 'apport'$q$, 'R2AP', ''],
    array['capture2', 'la recette de R2', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{R2}' and o.genre = 'recette'$q$, 'R2RE', ''],
    array['capture2', 'le prélèvement de R2', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{R2}' and o.genre = 'prelevement'$q$, 'R2PR', ''],
    -- Les refus de l'ancienne : ceux du retrait.
    array['controle2', '121. remplacer une opération d''un autre dossier', 'chef', $q$select remplacer_operation_caisse('{R2}', '{R1AP}', 'apport', '2026-03-01', 100, null, null, null, '[{"compte":"530000","sens":"debit","montant":100},{"compte":"108000","sens":"credit","montant":100}]')$q$,
      'P0002', 'Cette opération n''est pas dans la caisse de ce dossier : relis ta caisse.'],
    array['controle2', '121b. remplacer une opération déjà retirée', 'chef', $q$select retirer_operation_caisse('{R2}', '{R2PR}');
      select remplacer_operation_caisse('{R2}', '{R2PR}', 'prelevement', '2026-03-03', 100, null, null, null, '[{"compte":"108000","sens":"debit","montant":100},{"compte":"530000","sens":"credit","montant":100}]')$q$,
      'P0002', 'Cette opération a été retirée ou remplacée depuis ta lecture : relis ta caisse.'],
    -- Les refus de la nouvelle : ceux d'`enregistrer_operation_caisse`, dans son ordre et sous ses mots.
    array['controle2', '122. la nouvelle : un genre inconnu', 'chef', $q$select remplacer_operation_caisse('{R2}', '{R2RE}', 'don', '2026-03-02', 50, null, null, null, '[]')$q$,
      '22023', 'Une opération de caisse est une recette en espèces, un apport ou un prélèvement de l''exploitant.'],
    array['controle2', '122b. … le paiement d''une pièce, qui ne se remplace pas ici', 'chef', $q$select remplacer_operation_caisse('{R2}', '{R2RE}', 'paiement', '2026-03-02', -50, null, null, null, '[]')$q$,
      '22023', 'Une opération de caisse est une recette en espèces, un apport ou un prélèvement de l''exploitant.'],
    array['controle2', '122c. … une date nulle', 'chef', $q$select remplacer_operation_caisse('{R2}', '{R2RE}', 'recette', null, 50, '{KR2}', null, '{}', '[]')$q$,
      '22023', 'La date de l''opération de caisse est à renseigner.'],
    array['controle2', '122d. … une date dans l''avenir, à Paris', 'chef', $q$select remplacer_operation_caisse('{R2}', '{R2RE}', 'recette', '{DEMAIN}', 50, '{KR2}', null, '{}', '[]')$q$,
      '22023', 'Une opération de caisse ne se date pas dans l''avenir : nous sommes le __/__/20__.'],
    array['controle2', '122e. … un montant de zéro euro', 'chef', $q$select remplacer_operation_caisse('{R2}', '{R2RE}', 'recette', '2026-03-02', 0, '{KR2}', null, '{}', '[]')$q$,
      '22023', 'Une opération de caisse de zéro euro n''a rien à écrire.'],
    array['controle2', '122f. … une recette sans catégorie', 'chef', $q$select remplacer_operation_caisse('{R2}', '{R2RE}', 'recette', '2026-03-02', 50, null, null, '{}', '[]')$q$,
      '22023', 'La nature d''une recette en espèces est une catégorie de produit du dossier : à choisir.'],
    array['controle2', '122g. … un taux sur un dossier qui n''est pas assujetti', 'chef', $q$select remplacer_operation_caisse('{R2}', '{R2RE}', 'recette', '2026-03-02', 50, '{KR2}', 20, '{}', '[]')$q$,
      '22023', 'Un taux de TVA ne s''applique qu''à une recette d''un dossier assujetti.'],
    array['controle2', '122h. … une recette sans ensemble du jour', 'chef', $q$select remplacer_operation_caisse('{R2}', '{R2RE}', 'recette', '2026-03-02', 50, '{KR2}', null, null, '[]')$q$,
      '22023', 'La saisie d''une recette dit les encaissements en espèces de factures de son jour qu''elle a lus : une liste d''identifiants, vide s''il n''y en a aucun.'],
    array['controle2', '122i. … une écriture qui n''est pas la sienne', 'chef', $q$select remplacer_operation_caisse('{R2}', '{R2RE}', 'recette', '2026-03-02', 50, '{KR2}', null, '{}', '[{"compte":"512000","sens":"debit","montant":50},{"compte":"706000","sens":"credit","montant":50}]')$q$,
      '22023', 'L''écriture proposée ne correspond pas à cette opération de caisse et au plan du dossier (la caisse : 530000).'],
    array['controle2', '123. ordre : l''ancienne avant la nouvelle (une ancienne retirée, un genre inconnu)', 'chef', $q$select retirer_operation_caisse('{R2}', '{R2PR}');
      select remplacer_operation_caisse('{R2}', '{R2PR}', 'don', null, null, null, null, null, '[]')$q$,
      'P0002', 'Cette opération a été retirée ou remplacée depuis ta lecture : relis ta caisse.'],
    array['controle2', '123b. ordre : l''opération avant la nouvelle (un identifiant qui n''existe pas, un genre inconnu)', 'chef', $q$select remplacer_operation_caisse('{R2}', 'ca155e00-0000-4000-8008-0000000000ff', 'don', null, null, null, null, null, '[]')$q$,
      'P0002', 'Cette opération n''est pas dans la caisse de ce dossier : relis ta caisse.'],
    array['controle2', '123c. ordre : l''accès avant tout (le client, un genre inconnu)', 'client', $q$select remplacer_operation_caisse('{R2}', '{R2RE}', 'don', null, null, null, null, null, '[]')$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle2', '123d. ordre : l''accès avant l''opération (un compte rattaché à rien, un identifiant qui n''existe pas)', 'inconnu', $q$select remplacer_operation_caisse('{R2}', 'ca155e00-0000-4000-8008-0000000000ff', 'apport', '2026-03-01', 10, null, null, null, '[]')$q$,
      '42501', 'Accès refusé à ce dossier.'],
    -- La caisse jamais négative, sur ce que le remplacement laisse.
    array['controle2', '124. la recette de 50 € portée à 60 € : sous zéro un instant (le retrait), jamais à la fin — passe', 'chef', $q$select remplacer_operation_caisse('{R2}', '{R2RE}', 'recette', '2026-03-02', 60, '{KR2}', null, '{}', '[{"compte":"530000","sens":"debit","montant":60},{"compte":"706000","sens":"credit","montant":60}]')$q$,
      'OK', ''],
    array['controle2', '124b. … ramenée à 30 € : sous zéro pour de bon, sous les mots du retrait de l''ancienne', 'chef', $q$select remplacer_operation_caisse('{R2}', '{R2RE}', 'recette', '2026-03-02', 30, '{KR2}', null, '{}', '[{"compte":"530000","sens":"debit","montant":30},{"compte":"706000","sens":"credit","montant":30}]')$q$,
      '23514', 'Retirer cette recette de 50,00 € rendrait la caisse négative le 03/03/2026 (−10,00 €) : retire d''abord les sorties d''espèces qui la suivent.'],
    array['controle2', '124c. … le refus vient de la fonction, dans l''appel même', 'chef', $q$select remplacer_operation_caisse('{R2}', '{R2RE}', 'recette', '2026-03-02', 30, '{KR2}', null, '{}', '[{"compte":"530000","sens":"debit","montant":30},{"compte":"706000","sens":"credit","montant":30}]');
      select 1 / 0$q$,
      '23514', 'Retirer cette recette de 50,00 € rendrait la caisse négative le 03/03/2026 (−10,00 €) : retire d''abord les sorties d''espèces qui la suivent.'],
    array['controle2', '124d. … datée du 04/03, après le prélèvement qu''elle couvrait', 'chef', $q$select remplacer_operation_caisse('{R2}', '{R2RE}', 'recette', '2026-03-04', 50, '{KR2}', null, '{}', '[{"compte":"530000","sens":"debit","montant":50},{"compte":"706000","sens":"credit","montant":50}]')$q$,
      '23514', 'Retirer cette recette de 50,00 € rendrait la caisse négative le 03/03/2026 (−40,00 €) : retire d''abord les sorties d''espèces qui la suivent.'],
    array['controle2', '124e. le prélèvement de 140 € porté à 160 € : refusé sous les mots de la nouvelle sortie', 'chef', $q$select remplacer_operation_caisse('{R2}', '{R2PR}', 'prelevement', '2026-03-03', 160, null, null, null, '[{"compte":"108000","sens":"debit","montant":160},{"compte":"530000","sens":"credit","montant":160}]')$q$,
      '23514', 'Ce prélèvement de 160,00 € rendrait la caisse négative le 03/03/2026 (−10,00 €) : saisis d''abord les recettes en espèces qui le précèdent.'],
    array['controle2', '124f. … porté à 150 € : la caisse vidée exactement à zéro, passe', 'chef', $q$select remplacer_operation_caisse('{R2}', '{R2PR}', 'prelevement', '2026-03-03', 150, null, null, null, '[{"compte":"108000","sens":"debit","montant":150},{"compte":"530000","sens":"credit","montant":150}]')$q$,
      'OK', ''],
    array['controle2', '124g. l''apport remplacé par un prélèvement : la sortie neuve parle la première', 'chef', $q$select remplacer_operation_caisse('{R2}', '{R2AP}', 'prelevement', '2026-03-01', 10, null, null, null, '[{"compte":"108000","sens":"debit","montant":10},{"compte":"530000","sens":"credit","montant":10}]')$q$,
      '23514', 'Ce prélèvement de 10,00 € rendrait la caisse négative le 01/03/2026 (−10,00 €) : saisis d''abord les recettes en espèces qui le précèdent.'],
    array['controle2', '124h. le remplacement rend la nouvelle opération, et son lien', 'chef', $q$select case when (r).remplace_id is distinct from '{R2PR}'::uuid or (r).genre <> 'prelevement' or (r).montant <> 150 or (r).retire_le is not null then 1 / (random() * 0)::integer end
      from (select remplacer_operation_caisse('{R2}', '{R2PR}', 'prelevement', '2026-03-03', 150, null, null, null, '[{"compte":"108000","sens":"debit","montant":150},{"compte":"530000","sens":"credit","montant":150}]') as r) x$q$,
      'OK', ''],
    array['controle2', '124i. la recette remplacée par un apport de 30 € : sous zéro pour de bon, sous les mots du retrait de la recette', 'chef', $q$select remplacer_operation_caisse('{R2}', '{R2RE}', 'apport', '2026-03-02', 30, null, null, null, '[{"compte":"530000","sens":"debit","montant":30},{"compte":"108000","sens":"credit","montant":30}]')$q$,
      '23514', 'Retirer cette recette de 50,00 € rendrait la caisse négative le 03/03/2026 (−10,00 €) : retire d''abord les sorties d''espèces qui la suivent.'],
    -- Ce que le remplacement écrit.
    array['fait2', '125. le chef porte la recette de R2 à 60 €', 'chef', $q$select remplacer_operation_caisse('{R2}', '{R2RE}', 'recette', '2026-03-02', 60, '{KR2}', null, '{}', '[{"compte":"706000","sens":"credit","montant":60},{"compte":"530000","sens":"debit","montant":60,"libelle":"Recettes en espèces du 02/03/2026 — Honoraires"}]')$q$, 'OK', ''],
    array['capture2', 'la recette de 60 € de R2', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{R2}' and o.remplace_id = '{R2RE}'$q$, 'R2NV', ''],
    array['valeur2', '125b. les opérations de R2 : l''ancienne retirée par le chef ; la nouvelle, du cabinet, par le chef, maintenant, qui la remplace', 'postgres', $q$select string_agg(o.genre || '|' || o.montant || '|' || (o.retire_le is not null) || '|' || coalesce((o.retire_par = '{CHEF}')::text, '-')
        || '|' || coalesce((o.remplace_id = '{R2RE}')::text, '-') || '|' || o.origine || '|' || (o.cree_par = '{CHEF}') || '|' || (o.cree_le = now())
        || '|' || coalesce(o.categorie_id::text, '-') || '|' || coalesce(o.encaissements_du_jour::text, '-'), ',' order by o.date, o.montant)
      from operations_caisse o where o.dossier_id = '{R2}'$q$, '',
      'apport|100|false|-|-|cabinet|true|true|-|-,recette|50|true|true|-|cabinet|true|true|ca155e00-0000-4000-8006-000000000012|{},recette|60|false|-|true|cabinet|true|true|ca155e00-0000-4000-8006-000000000012|{},prelevement|140|false|-|-|cabinet|true|true|-|-'],
    array['valeur2', '125c. … l''écriture de l''ancienne partie, celle de la nouvelle écrite, sous le libellé de la base', 'postgres', $q$select string_agg(b.date || '|' || b.compte || '|' || b.sens || '|' || b.montant || '|' || b.libelle || '|' || b.statut || '|' || (b.operation_caisse_id = '{R2NV}'), ',' order by b.date, b.compte)
      from ecritures_brouillon b where b.dossier_id = '{R2}'$q$, '',
      '2026-03-01|108000|credit|100|Apport en caisse de l''exploitant|proposee|false,2026-03-01|530000|debit|100|Apport en caisse de l''exploitant|proposee|false,'
      || '2026-03-02|530000|debit|60|Recettes en espèces du 02/03/2026 — Honoraires|proposee|true,2026-03-02|706000|credit|60|Recettes en espèces du 02/03/2026 — Honoraires|proposee|true,'
      || '2026-03-03|108000|debit|140|Prélèvement en espèces de l''exploitant|proposee|false,2026-03-03|530000|credit|140|Prélèvement en espèces de l''exploitant|proposee|false'],
    array['controle2', '126. l''ancienne ne se remplace plus', 'chef', $q$select remplacer_operation_caisse('{R2}', '{R2RE}', 'recette', '2026-03-02', 70, '{KR2}', null, '{}', '[{"compte":"530000","sens":"debit","montant":70},{"compte":"706000","sens":"credit","montant":70}]')$q$,
      'P0002', 'Cette opération a été retirée ou remplacée depuis ta lecture : relis ta caisse.'],
    array['controle2', '126b. … ni ne se retire', 'chef', $q$select retirer_operation_caisse('{R2}', '{R2RE}')$q$,
      'P0002', 'Cette opération a été retirée ou remplacée depuis ta lecture : relis ta caisse.'],
    array['fait2', '127. la nouvelle remplacée à son tour, par un apport de 60 € le même jour (un autre genre)', 'chef', $q$select remplacer_operation_caisse('{R2}', '{R2NV}', 'apport', '2026-03-02', 60, null, null, null, '[{"compte":"530000","sens":"debit","montant":60},{"compte":"108000","sens":"credit","montant":60}]')$q$, 'OK', ''],
    array['valeur2', '127b. la chaîne des versions : l''apport remplace la recette de 60 €, qui remplaçait celle de 50 €', 'postgres', $q$select string_agg(o.genre || '|' || o.montant || '|' || (o.retire_le is not null) || '|' || coalesce((select p.genre || ':' || p.montant from operations_caisse p where p.id = o.remplace_id), '-'), ',' order by o.date, o.genre, o.montant)
      from operations_caisse o where o.dossier_id = '{R2}' and o.date = '2026-03-02'$q$, '',
      'apport|60|false|recette:60,recette|50|true|-,recette|60|true|recette:50'],
    array['valeur2', '127c. … et l''écriture de l''apport, face au compte de l''exploitant', 'postgres', $q$select string_agg(b.compte || '|' || b.sens || '|' || b.montant || '|' || b.libelle, ',' order by b.compte)
      from ecritures_brouillon b where b.dossier_id = '{R2}' and b.date = '2026-03-02'$q$, '',
      '108000|credit|60|Apport en caisse de l''exploitant,530000|debit|60|Apport en caisse de l''exploitant'],
    -- Un dossier assujetti : le taux d'une recette remplacée.
    array['fait2', '128. R7, assujetti : une recette de 120 € à 20 %', 'chef', $q$select enregistrer_operation_caisse('{R7}', 'recette', '2026-03-02', 120, '{KR7}', 20, '{}', '[{"compte":"530000","sens":"debit","montant":120},{"compte":"706000","sens":"credit","montant":100},{"compte":"445710","sens":"credit","montant":20}]')$q$, 'OK', ''],
    array['capture2', 'la recette de R7', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{R7}'$q$, 'R7RE', ''],
    array['controle2', '128b. … remplacée sans taux : le refus de la saisie', 'chef', $q$select remplacer_operation_caisse('{R7}', '{R7RE}', 'recette', '2026-03-02', 110, '{KR7}', null, '{}', '[]')$q$,
      '22023', 'Sur un dossier assujetti à la TVA, une recette porte son taux : choisis-le, ou « exonérée ».'],
    array['fait2', '128c. … remplacée par une recette de 110 € à 10 %', 'chef', $q$select remplacer_operation_caisse('{R7}', '{R7RE}', 'recette', '2026-03-02', 110, '{KR7}', 10, '{}', '[{"compte":"530000","sens":"debit","montant":110},{"compte":"706000","sens":"credit","montant":100},{"compte":"445710","sens":"credit","montant":10}]')$q$, 'OK', ''],
    array['valeur2', '128d. … son écriture : le hors taxe et la TVA du nouveau taux', 'postgres', $q$select string_agg(o.taux_tva || ':' || coalesce((select string_agg(b.compte || '/' || b.sens || '/' || b.montant, ' ' order by b.compte) from ecritures_brouillon b where b.operation_caisse_id = o.id), '-'), ',' order by o.montant)
      from operations_caisse o where o.dossier_id = '{R7}'$q$, '',
      '10.00:445710/credit/10 530000/debit/110 706000/credit/100,20.00:-'],

    -- ══ 130 à 136. La frontière : R5, deux apports de 2025, l'un retiré, un de 2026, puis l'exercice 2025 validé ══════════
    array['fait2', '130. R5 : des apports le 01/06/2025, le 01/07/2025 et le 05/01/2026', 'chef', $q$select enregistrer_operations_de_caisse('{R5}', '[
      {"genre":"apport","date":"2025-06-01","montant":100,"ecritures":[{"compte":"530000","sens":"debit","montant":100},{"compte":"108000","sens":"credit","montant":100}]},
      {"genre":"apport","date":"2025-07-01","montant":20,"ecritures":[{"compte":"530000","sens":"debit","montant":20},{"compte":"108000","sens":"credit","montant":20}]},
      {"genre":"apport","date":"2026-01-05","montant":10,"ecritures":[{"compte":"530000","sens":"debit","montant":10},{"compte":"108000","sens":"credit","montant":10}]}]')$q$, 'OK', ''],
    array['capture2', 'l''apport de juin 2025 de R5', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{R5}' and o.date = '2025-06-01'$q$, 'R5A', ''],
    array['capture2', 'l''apport de juillet 2025 de R5', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{R5}' and o.date = '2025-07-01'$q$, 'R5B', ''],
    array['capture2', 'l''apport de 2026 de R5', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{R5}' and o.date = '2026-01-05'$q$, 'R5C', ''],
    array['fait2', '130b. l''apport de juillet 2025 retiré, avant la validation', 'chef', $q$select retirer_operation_caisse('{R5}', '{R5B}')$q$, 'OK', ''],
    array['jeu2', 'l''exercice 2025 de R5, validé', 'postgres', $q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes, nb_ecritures, total_debit, total_credit, empreinte, declaration)
      values ('{R5}', 2025, now(), '{CHEF}', 'tresorerie', 0, 0, 0, 0, repeat('a', 64), '{}')$q$, '', ''],
    array['controle2', '131. une opération de l''exercice validé ne se retire plus, même par le super-administrateur', 'chef', $q$select retirer_operation_caisse('{R5}', '{R5A}')$q$,
      '23514', 'L''exercice 2025 est validé : sa caisse ne change plus.'],
    array['controle2', '131b. … ni ne se remplace', 'chef', $q$select remplacer_operation_caisse('{R5}', '{R5A}', 'apport', '2026-02-01', 100, null, null, null, '[{"compte":"530000","sens":"debit","montant":100},{"compte":"108000","sens":"credit","montant":100}]')$q$,
      '23514', 'L''exercice 2025 est validé : sa caisse ne change plus.'],
    array['controle2', '131c. ordre : une opération déjà retirée avant la frontière', 'chef', $q$select retirer_operation_caisse('{R5}', '{R5B}')$q$,
      'P0002', 'Cette opération a été retirée ou remplacée depuis ta lecture : relis ta caisse.'],
    array['controle2', '131d. ordre : la frontière de l''ancienne avant la nouvelle (un genre inconnu)', 'chef', $q$select remplacer_operation_caisse('{R5}', '{R5A}', 'don', null, null, null, null, null, '[]')$q$,
      '23514', 'L''exercice 2025 est validé : sa caisse ne change plus.'],
    array['controle2', '132. une opération de 2026 ne se remplace pas par une opération de l''exercice validé : le refus de la saisie', 'chef', $q$select remplacer_operation_caisse('{R5}', '{R5C}', 'apport', '2025-12-31', 10, null, null, null, '[{"compte":"530000","sens":"debit","montant":10},{"compte":"108000","sens":"credit","montant":10}]')$q$,
      '23514', 'L''exercice 2025 est validé : sa caisse ne change plus.'],
    array['controle2', '132b. … elle se retire (le 1er janvier qui suit et après : la frontière ne la touche pas)', 'chef', $q$select retirer_operation_caisse('{R5}', '{R5C}')$q$,
      'OK', ''],
    array['controle2', '132c. … et se remplace par une opération de 2026', 'chef', $q$select remplacer_operation_caisse('{R5}', '{R5C}', 'apport', '2026-01-06', 10, null, null, null, '[{"compte":"530000","sens":"debit","montant":10},{"compte":"108000","sens":"credit","montant":10}]')$q$,
      'OK', ''],

    -- ══ 140 à 148. Le versement d'espèces : R3, un apport de 100 € le 01/03 ; le crédit de 60 € du 05/03 ══════════
    array['fait2', '140. R3 : un apport de 100 € le 01/03', 'chef', $q$select enregistrer_operation_caisse('{R3}', 'apport', '2026-03-01', 100, null, null, null, '[{"compte":"530000","sens":"debit","montant":100},{"compte":"108000","sens":"credit","montant":100}]')$q$, 'OK', ''],
    array['fait2', '140b. le crédit de 60 € du 05/03, classé sur le compte de la caisse du plan : le versement d''espèces en banque', 'chef', $q$select ecrire_mouvement_compte_bilan('{V1}', '530000', '[{"compte":"512000","sens":"debit","montant":60,"libelle":"ESSAI VERSEMENT ESPECES"},{"compte":"530000","sens":"credit","montant":60,"libelle":"ESSAI VERSEMENT ESPECES"}]')$q$, 'OK', ''],
    array['valeur2', '140c. … le mouvement rapproché sur la caisse, son écriture : la banque au débit, la caisse au crédit', 'postgres', $q$select l.statut || '|' || l.compte_bilan || '|' || (select string_agg(b.compte || '/' || b.sens || '/' || b.montant || '/' || b.date, ' ' order by b.compte) from ecritures_brouillon b where b.ligne_bancaire_id = l.id)
      from lignes_bancaires l where l.id = '{V1}'$q$, '',
      'rapprochee|530000|512000/debit/60/2026-03-05 530000/credit/60/2026-03-05'],
    array['valeur2', '140d. … la caisse lue de R3 : aucun jour négatif', 'postgres', $q$select coalesce((select n.jour || ' ' || n.solde from premier_jour_negatif_de_la_caisse('{R3}') n), 'aucun')$q$, '', 'aucun'],
    array['controle2', '141. le crédit de 50 € du 06/03 versé aussi : la caisse le refuse', 'chef', $q$select ecrire_mouvement_compte_bilan('{V2}', '530000', '[{"compte":"512000","sens":"debit","montant":50},{"compte":"530000","sens":"credit","montant":50}]')$q$,
      '23514', 'Ce versement de 50,00 € rendrait la caisse négative le 06/03/2026 (−10,00 €) : saisis d''abord les recettes en espèces qui le précèdent.'],
    array['controle2', '141b. … couvert dans la même transaction par un apport du même jour : la caisse se juge à la fin', 'chef', $q$select ecrire_mouvement_compte_bilan('{V2}', '530000', '[{"compte":"512000","sens":"debit","montant":50},{"compte":"530000","sens":"credit","montant":50}]');
      select enregistrer_operation_caisse('{R3}', 'apport', '2026-03-06', 10, null, null, null, '[{"compte":"530000","sens":"debit","montant":10},{"compte":"108000","sens":"credit","montant":10}]')$q$,
      'OK', ''],
    array['fait2', '142. le débit de 30 € du 07/03, classé sur la caisse : des espèces retirées pour elle', 'chef', $q$select ecrire_mouvement_compte_bilan('{V3}', '530000', '[{"compte":"530000","sens":"debit","montant":30},{"compte":"512000","sens":"credit","montant":30}]')$q$, 'OK', ''],
    array['valeur2', '142b. … son écriture : la caisse au débit, la banque au crédit', 'postgres', $q$select string_agg(b.compte || '/' || b.sens || '/' || b.montant, ' ' order by b.compte) from ecritures_brouillon b where b.ligne_bancaire_id = '{V3}'$q$, '',
      '512000/credit/30 530000/debit/30'],
    array['fait2', '143. un prélèvement de 60 € le 08/03, que le retrait d''espèces couvre', 'chef', $q$select enregistrer_operation_caisse('{R3}', 'prelevement', '2026-03-08', 60, null, null, null, '[{"compte":"108000","sens":"debit","montant":60},{"compte":"530000","sens":"credit","montant":60}]')$q$, 'OK', ''],
    array['controle2', '144. « Remettre à traiter » le retrait d''espèces : la caisse le refuse', 'chef', $q$select retirer_mouvement_compte_bilan('{V3}')$q$,
      '23514', 'Retirer ce retrait d''espèces de 30,00 € pour la caisse rendrait la caisse négative le 08/03/2026 (−20,00 €) : retire d''abord les sorties d''espèces qui le suivent.'],
    array['controle2', '144b. « Remettre à traiter » le versement : il rend ses espèces à la caisse, passe', 'chef', $q$select retirer_mouvement_compte_bilan('{V1}')$q$,
      'OK', ''],
    array['controle2', '144c. … le reclasser au 580000 de même', 'chef', $q$select ecrire_mouvement_compte_bilan('{V1}', '580000', '[{"compte":"512000","sens":"debit","montant":60},{"compte":"580000","sens":"credit","montant":60}]')$q$,
      'OK', ''],
    array['controle2', '145. un compte 53 qui n''est pas la caisse du dossier : la phrase de la caisse', 'chef', $q$select ecrire_mouvement_compte_bilan('{V2}', '531000', '[{"compte":"512000","sens":"debit","montant":50},{"compte":"531000","sens":"credit","montant":50}]')$q$,
      '22023', 'Seule la caisse du dossier, celle de son plan comptable, reçoit un mouvement de banque : un versement d''espèces, ou un retrait d''espèces pour la caisse, s''écrit sur son compte.'],
    array['controle2', '145b. un autre compte de trésorerie (514, les chèques postaux) : la phrase d''hier', 'chef', $q$select ecrire_mouvement_compte_bilan('{V2}', '514000', '[{"compte":"512000","sens":"debit","montant":50},{"compte":"514000","sens":"credit","montant":50}]')$q$,
      '22023', 'Un virement vers un autre compte de trésorerie du professionnel (autre banque, caisse, chèques postaux, régie d''avances) s''écrit au 580000, virements internes.'],
    array['controle2', '145c. le compte de la caisse, une écriture d''un autre montant', 'chef', $q$select ecrire_mouvement_compte_bilan('{V2}', '530000', '[{"compte":"512000","sens":"debit","montant":49},{"compte":"530000","sens":"credit","montant":49}]')$q$,
      '22023', 'L''écriture proposée ne correspond pas à ce mouvement et à ce compte.'],
    array['controle2', '145d. … ou les sens inversés', 'chef', $q$select ecrire_mouvement_compte_bilan('{V2}', '530000', '[{"compte":"512000","sens":"credit","montant":50},{"compte":"530000","sens":"debit","montant":50}]')$q$,
      '22023', 'L''écriture proposée ne correspond pas à ce mouvement et à ce compte.'],
    -- R4 : un plan qui tient la caisse au 531000.
    array['fait2', '146. R4 : un apport de 10 € au 531000, la caisse de son plan', 'chef', $q$select enregistrer_operation_caisse('{R4}', 'apport', '2026-03-01', 10, null, null, null, '[{"compte":"531000","sens":"debit","montant":10},{"compte":"108000","sens":"credit","montant":10}]')$q$, 'OK', ''],
    array['controle2', '146b. le crédit de 30 € du 05/03, versé sur le 531000 : la caisse le refuse', 'chef', $q$select ecrire_mouvement_compte_bilan('{V4}', '531000', '[{"compte":"512000","sens":"debit","montant":30},{"compte":"531000","sens":"credit","montant":30}]')$q$,
      '23514', 'Ce versement de 30,00 € rendrait la caisse négative le 05/03/2026 (−20,00 €) : saisis d''abord les recettes en espèces qui le précèdent.'],
    array['fait2', '146c. le crédit de 5 € du 06/03, versé sur le 531000', 'chef', $q$select ecrire_mouvement_compte_bilan('{V5}', '531000', '[{"compte":"512000","sens":"debit","montant":5},{"compte":"531000","sens":"credit","montant":5}]')$q$, 'OK', ''],
    array['valeur2', '146d. … son écriture, au compte du plan', 'postgres', $q$select string_agg(b.compte || '/' || b.sens || '/' || b.montant, ' ' order by b.compte) from ecritures_brouillon b where b.ligne_bancaire_id = '{V5}'$q$, '',
      '512000/debit/5 531000/credit/5'],
    array['controle2', '146e. … le 530000 n''y est pas la caisse : la phrase de la caisse', 'chef', $q$select ecrire_mouvement_compte_bilan('{V4}', '530000', '[{"compte":"512000","sens":"debit","montant":30},{"compte":"530000","sens":"credit","montant":30}]')$q$,
      '22023', 'Seule la caisse du dossier, celle de son plan comptable, reçoit un mouvement de banque : un versement d''espèces, ou un retrait d''espèces pour la caisse, s''écrit sur son compte.'],
    array['controle2', '147. en engagement, où la caisse attend sa conception, le compte de la caisse garde la phrase d''hier', 'chef', $q$select ecrire_mouvement_compte_bilan('{V6}', '530000', '[{"compte":"512000","sens":"debit","montant":20},{"compte":"530000","sens":"credit","montant":20}]')$q$,
      '22023', 'Un virement vers un autre compte de trésorerie du professionnel (autre banque, caisse, chèques postaux, régie d''avances) s''écrit au 580000, virements internes.'],
    array['controle2', '148. le client ne verse rien sur la caisse de son dossier', 'client', $q$select ecrire_mouvement_compte_bilan('{V7}', '530000', '[{"compte":"512000","sens":"debit","montant":10},{"compte":"530000","sens":"credit","montant":10}]')$q$,
      '42501', 'Accès refusé à ce mouvement.'],
    array['controle2', '148b. … ni le chef d''un autre cabinet sur un mouvement du cabinet', 'autre', $q$select ecrire_mouvement_compte_bilan('{V2}', '530000', '[{"compte":"512000","sens":"debit","montant":50},{"compte":"530000","sens":"credit","montant":50}]')$q$,
      '42501', 'Accès refusé à ce mouvement.'],

    -- ══ 150 à 153. La restauration : R6, sans exercice validé, par le super-administrateur ══════════
    array['fait2', '150. R6 réinsérée : un apport, une recette retirée et celle qui la remplace, un paiement et sa contrepartie', 'chef', $q$insert into operations_caisse (id, dossier_id, genre, date, montant, origine, cree_le, cree_par) values ('{Y3}', '{R6}', 'apport', '2026-02-01', 50, 'cabinet', '2026-01-15 10:00+01', '{CHEF}');
      insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id) values
        ('{R6}', '2026-02-01', '530000', 'Apport en caisse de l''exploitant', 50, 'debit', '{Y3}'), ('{R6}', '2026-02-01', '108000', 'Apport en caisse de l''exploitant', 50, 'credit', '{Y3}');
      insert into operations_caisse (id, dossier_id, genre, date, montant, categorie_id, encaissements_du_jour, origine, cree_le, cree_par, retire_le, retire_par)
        values ('{Y1}', '{R6}', 'recette', '2026-02-02', 40, '{KR6}', '{}', 'cabinet', '2026-01-15 10:00+01', '{CHEF}', '2026-01-16 10:00+01', '{CHEF}');
      insert into operations_caisse (id, dossier_id, genre, date, montant, categorie_id, encaissements_du_jour, origine, remplace_id, cree_le, cree_par)
        values ('{Y2}', '{R6}', 'recette', '2026-02-02', 45, '{KR6}', '{}', 'cabinet', '{Y1}', '2026-01-16 10:00+01', '{CHEF}');
      insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id) values
        ('{R6}', '2026-02-02', '530000', 'Recettes en espèces du 02/02/2026 — Honoraires', 45, 'debit', '{Y2}'), ('{R6}', '2026-02-02', '706000', 'Recettes en espèces du 02/02/2026 — Honoraires', 45, 'credit', '{Y2}');
      insert into operations_caisse (id, dossier_id, genre, date, montant, piece_id, origine, cree_le, cree_par) values ('{Y4}', '{R6}', 'paiement', '2026-02-05', -30, '{PR6}', 'cabinet', '2026-01-15 10:00+01', '{CHEF}');
      insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{R6}', '2026-02-05', '530000', 'essai', 30, 'credit', '{Y4}', '{PR6}')$q$,
      'OK', ''],
    array['controle2', '150b. la recette réinsérée retirée ne se retire plus', 'chef', $q$select retirer_operation_caisse('{R6}', '{Y1}')$q$,
      'P0002', 'Cette opération a été retirée ou remplacée depuis ta lecture : relis ta caisse.'],
    array['controle2', '150c. … ni ne se remplace', 'chef', $q$select remplacer_operation_caisse('{R6}', '{Y1}', 'recette', '2026-02-02', 40, '{KR6}', null, '{}', '[{"compte":"530000","sens":"debit","montant":40},{"compte":"706000","sens":"credit","montant":40}]')$q$,
      'P0002', 'Cette opération a été retirée ou remplacée depuis ta lecture : relis ta caisse.'],
    array['fait2', '151. le paiement réinséré se retire, sa contrepartie avec lui (le retrait est générique)', 'chef', $q$select retirer_operation_caisse('{R6}', '{Y4}')$q$, 'OK', ''],
    array['fait2', '152. la recette qui en remplaçait une, réinsérée, se retire aussi', 'chef', $q$select retirer_operation_caisse('{R6}', '{Y2}')$q$, 'OK', ''],
    array['valeur2', '153. ce qui reste de R6 : l''apport et son écriture ; la pièce n''est plus citée par aucune ligne', 'postgres', $q$select (select string_agg(o.genre || '|' || o.montant || '|' || (o.retire_le is not null), ',' order by o.date, o.montant) from operations_caisse o where o.dossier_id = '{R6}')
        || ' / ' || (select string_agg(b.compte || '|' || b.sens || '|' || b.montant, ',' order by b.compte) from ecritures_brouillon b where b.dossier_id = '{R6}')
        || ' / ' || (select count(*) from ecritures_brouillon b where b.piece_id = '{PR6}')$q$, '',
      'apport|50|false,recette|40|true,recette|45|true,paiement|-30|true / 108000|credit|50,530000|debit|50 / 0'],

    -- ══ 160 à 163. Ce que le catalogue dit ══════════
    array['valeur2', '160. les droits d''exécution (anonyme, connecté) des deux fonctions de la caisse et des deux fonctions remplacées', 'postgres', $q$select string_agg(f || ':' || has_function_privilege('anon', 'public.' || f || a, 'execute') || ':' || has_function_privilege('authenticated', 'public.' || f || a, 'execute'), ',' order by f collate "C") from (values
      ('ecrire_mouvement_compte_bilan', '(uuid, text, jsonb)'), ('refus_compte_de_bilan', '(text, text, text)'),
      ('remplacer_operation_caisse', '(uuid, uuid, text, date, numeric, uuid, numeric, uuid[], jsonb)'), ('retirer_operation_caisse', '(uuid, uuid)')) as t(f, a)$q$, '',
      'ecrire_mouvement_compte_bilan:false:true,refus_compte_de_bilan:false:true,remplacer_operation_caisse:false:true,retirer_operation_caisse:false:true'],
    array['valeur2', '160b. … leur sécurité, leur volatilité, leur chemin : les deux de la caisse contournent la RLS, avec leur propre contrôle', 'postgres', $q$select string_agg(proname || ':' || prosecdef || ':' || provolatile::text || ':' || coalesce(array_to_string(proconfig, ','), '-'), ',' order by proname collate "C") from pg_proc
      where pronamespace = 'public'::regnamespace and proname in ('ecrire_mouvement_compte_bilan', 'refus_compte_de_bilan', 'remplacer_operation_caisse', 'retirer_operation_caisse')$q$, '',
      'ecrire_mouvement_compte_bilan:false:v:search_path=public,refus_compte_de_bilan:false:s:search_path=public,remplacer_operation_caisse:true:v:search_path=public,retirer_operation_caisse:true:v:search_path=public'],
    array['valeur2', '161. les fonctions qui retirent les lignes du brouillon d''une opération : les deux de la caisse, et elles seules', 'postgres', $q$select string_agg(proname, ',' order by proname collate "C") from pg_proc
      where pronamespace = 'public'::regnamespace and prosrc like '%delete from public.ecritures_brouillon where operation_caisse_id%'$q$, '',
      'remplacer_operation_caisse,retirer_operation_caisse'],
    array['valeur24h', '162. les fonctions qui posent le réglage d''une opération : la saisie, le retrait, le remplacement (sans la migration de l''étape C8)', 'postgres', $q$select string_agg(proname, ',' order by proname collate "C") from pg_proc
      where pronamespace = 'public'::regnamespace and prosrc like '%set_config(''jd.caisse'',%'$q$, '',
      'enregistrer_operation_caisse,remplacer_operation_caisse,retirer_operation_caisse'],
    array['valeur46h', '162. … avec elle, le paiement d''une pièce aussi (sans la migration de C12B-Q1)', 'postgres', $q$select string_agg(proname, ',' order by proname collate "C") from pg_proc
      where pronamespace = 'public'::regnamespace and prosrc like '%set_config(''jd.caisse'',%'$q$, '',
      'enregistrer_operation_caisse,regler_piece_par_la_caisse,remplacer_operation_caisse,retirer_operation_caisse'],
    array['valeur2', '163. le refus d''un compte 53 : la caisse en trésorerie, la phrase d''hier en engagement et pour les autres comptes de trésorerie', 'postgres', $q$select string_agg(c || '/' || m || ':' || left(coalesce(refus_compte_de_bilan(c, m, '108000'), 'accepté'), 24), ' | ' order by c, m) from unnest(array['514000', '530000', '531000', '541000']) c, unnest(array['engagement', 'tresorerie']) m$q$, '',
      '514000/engagement:Un virement vers un autr | 514000/tresorerie:Un virement vers un autr | 530000/engagement:Un virement vers un autr | 530000/tresorerie:Seule la caisse du dossi | 531000/engagement:Un virement vers un autr | 531000/tresorerie:Seule la caisse du dossi | 541000/engagement:Un virement vers un autr | 541000/tresorerie:Un virement vers un autr'],

    -- ══ 170 à 179. Un encaissement en espèces ne cite aucun crédit (étape C6, la migration `especes_sans_mouvement`) ══════════
    -- S6 a basculé : sa facture est la source de sa vente ; celle de N6 ne l'est pas. Le client de l'essai porte « Ventes » et
    -- « Banque » sur S6 (un dossier basculé : `garder_droit_ventes` l'admet).
    array['jeu3', 'C6 : deux dossiers jetables, leurs mouvements, l''accès du client à S6', 'postgres', $q$insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, statut_tva, ventes_par_les_factures) values
      ('{S6}', 'ESSAI CAISSE S6', '{CAB}', 'tresorerie', '455000', null, true), ('{N6}', 'ESSAI CAISSE N6', '{CAB}', 'tresorerie', '455000', null, false);
      insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut) values
      ('{MS1}', '{S6}', '2026-03-12', 'ESSAI VERSEMENT ESPECES', 50, 'non_rapprochee'), ('{MS3}', '{S6}', '2026-03-20', 'ESSAI REMBOURSEMENT', -50, 'non_rapprochee'),
      ('{MN1}', '{N6}', '2026-03-12', 'ESSAI VERSEMENT ESPECES', 40, 'non_rapprochee');
      do $b6a$ begin
        -- B6a (préparée) : « Banque », « Caisse » et « Achats » supposent « Dossier » (23514) ; sous la migration,
        -- les accès d'essai la portent aussi, ce qui ne change rien à ce que l'essai juge. Sans elle, comme hier.
        if exists (select from pg_attribute where attrelid = 'public.memberships'::regclass and attname = 'droit_dossier' and not attisdropped) then
          insert into memberships (user_id, dossier_id, role, droit_ventes, droit_banque, droit_dossier) values ('797fe440-df8d-4b8e-828b-d148927bfd60', '{S6}', 'client', true, true, true);
        else
          insert into memberships (user_id, dossier_id, role, droit_ventes, droit_banque) values ('797fe440-df8d-4b8e-828b-d148927bfd60', '{S6}', 'client', true, true);
        end if;
      end $b6a$;$q$, '', ''],
    -- La numérotation qui continue (étape A9a, préparée) : le cabinet valide dans la série de son mandataire (M, MA) ; les
    -- dossiers de cet essai lui posent la série d'hier (F, A), celle du client prenant C et D, pour que les numéros qu'il
    -- éprouve restent ceux d'hier (la série de qui valide s'éprouve dans numerotationContinue.sql). Sans la migration, rien.
    array['jeu3', 'A9a : la série d''hier au cabinet (3)', 'postgres', $q$do $a9a$
      declare d uuid; m record;
      begin
        if to_regprocedure('public.fixer_modele_numerotation(uuid, text, text, text, boolean, integer, integer)') is null then
          return;
        end if;
        execute 'set local role authenticated';
        perform set_config('request.jwt.claims', '{"sub":"bd6bd047-0ef0-4c9d-a319-1b642aaf2162","role":"authenticated"}', true);
        for d in select x.id from public.dossiers x
                  where x.id::text like 'ca155e00-0000-4000-%'
                    and not exists (select 1 from public.modeles_numerotation y where y.dossier_id = x.id)
                  order by x.id loop
          for m in select * from (values (1, 'facture', 'client', 'C{AAAA}-{N:4}'), (2, 'avoir', 'client', 'D{AAAA}-{N:4}'),
                                         (3, 'facture', 'mandataire', 'F{AAAA}-{N:4}'), (4, 'avoir', 'mandataire', 'A{AAAA}-{N:4}')) as v(rang, nature, emetteur, modele)
                   order by v.rang loop
            perform public.fixer_modele_numerotation(d, m.nature, m.emetteur, m.modele, true, 2000);
          end loop;
        end loop;
        execute 'reset role';
        perform set_config('request.jwt.claims', '', true);
      end $a9a$$q$, '', ''],
    array['fait3', '170. une facture source de S6, une facture de N6, validées', 'chef', $q$select enregistrer_facture('{S6}', null, {FACTURE});
      select enregistrer_facture('{N6}', null, {FACTURE})$q$, 'OK', ''],
    -- 171 et 172. La fonction qui enregistre : la garde refuse, pour le chef comme pour le client, de toute facture — APRÈS
    -- les refus de la fonction, qui passent d'abord.
    array['controle3', '171. le chef : des espèces sur un crédit de S6 (une facture source), refusées par la garde', 'chef', $q$select enregistrer_encaissement('{S6}', f.id, '2026-03-12', 50, 'especes', '{MS1}', '[{"taux":20,"montant":50}]') from factures_emises f where f.dossier_id = '{S6}'$q$,
      '23514', 'Un encaissement en espèces ne cite aucun crédit du relevé : il s''enregistre sans mouvement, et le dépôt des espèces en banque se classe à part.'],
    array['controle3', '171b. … de toute facture : celle de N6, qui n''est pas source', 'chef', $q$select enregistrer_encaissement('{N6}', f.id, '2026-03-12', 40, 'especes', '{MN1}', '[{"taux":20,"montant":40}]') from factures_emises f where f.dossier_id = '{N6}'$q$,
      '23514', 'Un encaissement en espèces ne cite aucun crédit du relevé : il s''enregistre sans mouvement, et le dépôt des espèces en banque se classe à part.'],
    array['controle3', '171c. ordre : les refus de la fonction d''abord — un crédit que l''encaissement dépasserait', 'chef', $q$select enregistrer_encaissement('{S6}', f.id, '2026-03-12', 60, 'especes', '{MS1}', '[{"taux":20,"montant":60}]') from factures_emises f where f.dossier_id = '{S6}'$q$,
      '22023', 'Ce mouvement de 50,00 € justifierait 60,00 € d''encaissements : l''écart dépasse ce que des frais bancaires expliquent.'],
    array['controle3', '171d. … un débit cité', 'chef', $q$select enregistrer_encaissement('{S6}', f.id, '2026-03-20', 50, 'especes', '{MS3}', '[{"taux":20,"montant":50}]') from factures_emises f where f.dossier_id = '{S6}'$q$,
      '22023', 'Un encaissement se justifie par un crédit : ce mouvement n''en est pas un.'],
    array['controle3', '172. le client « Ventes » et « Banque » de S6 : refusé de même, sous les mêmes mots', 'client', $q$select enregistrer_encaissement('{S6}', f.id, '2026-03-12', 50, 'especes', '{MS1}', '[{"taux":20,"montant":50}]') from factures_emises f where f.dossier_id = '{S6}'$q$,
      '23514', 'Un encaissement en espèces ne cite aucun crédit du relevé : il s''enregistre sans mouvement, et le dépôt des espèces en banque se classe à part.'],
    array['controle3', '172b. … ses espèces sans mouvement passent (le contrôle POSITIF du profil)', 'client', $q$select enregistrer_encaissement('{S6}', f.id, '2026-03-12', 50, 'especes', null, '[{"taux":20,"montant":50}]') from factures_emises f where f.dossier_id = '{S6}'$q$,
      'OK', ''],
    array['controle3', '172c. MUTATION : des espèces sans mouvement, par le chef, passent', 'chef', $q$select enregistrer_encaissement('{S6}', f.id, '2026-03-12', 50, 'especes', null, '[{"taux":20,"montant":50}]') from factures_emises f where f.dossier_id = '{S6}'$q$,
      'OK', ''],
    array['controle3', '172d. MUTATION : un chèque sur le même crédit passe — la règle ne juge que les espèces', 'chef', $q$select enregistrer_encaissement('{S6}', f.id, '2026-03-12', 50, 'cheque', '{MS1}', '[{"taux":20,"montant":50}]') from factures_emises f where f.dossier_id = '{S6}'$q$,
      'OK', ''],
    -- 173 et 174. La fonction qui rattache.
    array['fait3', '173. des espèces et un chèque sans mouvement, le 12/03, gardés', 'chef', $q$select enregistrer_encaissement('{S6}', f.id, '2026-03-12', 50, 'especes', null, '[{"taux":20,"montant":50}]'),
        enregistrer_encaissement('{S6}', f.id, '2026-03-12', 50, 'cheque', null, '[{"taux":20,"montant":50}]')
      from factures_emises f where f.dossier_id = '{S6}'$q$, 'OK', ''],
    array['controle3', '174. la fonction qui rattache : les espèces à un crédit, refusées par la garde', 'chef', $q$select rattacher_mouvement_encaissement('{S6}', e.id, '{MS1}') from encaissements_factures e where e.dossier_id = '{S6}' and e.moyen = 'especes' and e.annule_id is null$q$,
      '23514', 'Un encaissement en espèces ne cite aucun crédit du relevé : il s''enregistre sans mouvement, et le dépôt des espèces en banque se classe à part.'],
    array['controle3', '174b. MUTATION : le chèque se rattache au même crédit', 'chef', $q$select rattacher_mouvement_encaissement('{S6}', e.id, '{MS1}') from encaissements_factures e where e.dossier_id = '{S6}' and e.moyen = 'cheque'$q$,
      'OK', ''],
    -- 175. Sans les fonctions : le propriétaire, à l'insertion et au rattachement — même sous la session du super-administrateur.
    array['controle3', '175. sans les fonctions : le propriétaire insère des espèces sur un crédit', 'postgres', $q$insert into encaissements_factures (dossier_id, facture_id, date_encaissement, montant, moyen, ligne_bancaire_id)
      select '{S6}', f.id, '2026-03-12', 50, 'especes', '{MS1}' from factures_emises f where f.dossier_id = '{S6}'$q$,
      '23514', 'Un encaissement en espèces ne cite aucun crédit du relevé : il s''enregistre sans mouvement, et le dépôt des espèces en banque se classe à part.'],
    array['controle3', '175b. … ni ne les rattache à un crédit, sous le réglage de la fonction', 'postgres', $q$select set_config('jd.rattachement_encaissement', (select e.id::text from encaissements_factures e where e.dossier_id = '{S6}' and e.moyen = 'especes' and e.annule_id is null), true);
      update encaissements_factures set ligne_bancaire_id = '{MS1}' where dossier_id = '{S6}' and moyen = 'especes' and annule_id is null$q$,
      '23514', 'Un encaissement en espèces ne cite aucun crédit du relevé : il s''enregistre sans mouvement, et le dépôt des espèces en banque se classe à part.'],
    array['controle3', '175c. … même sous la session du super-administrateur : la restauration ne rattache pas', 'postgres', $q$select set_config('request.jwt.claims', json_build_object('sub', '{CHEF}', 'role', 'authenticated')::text, true);
      select set_config('jd.rattachement_encaissement', (select e.id::text from encaissements_factures e where e.dossier_id = '{S6}' and e.moyen = 'especes' and e.annule_id is null), true);
      update encaissements_factures set ligne_bancaire_id = '{MS1}' where dossier_id = '{S6}' and moyen = 'especes' and annule_id is null$q$,
      '23514', 'Un encaissement en espèces ne cite aucun crédit du relevé : il s''enregistre sans mouvement, et le dépôt des espèces en banque se classe à part.'],
    array['controle3', '175d. … ni une ligne d''avant, réinsérée sans mouvement par le super-administrateur : la porte de la restauration ne s''ouvre qu''à l''insertion', 'postgres', $q$select set_config('request.jwt.claims', json_build_object('sub', '{CHEF}', 'role', 'authenticated')::text, true);
      insert into encaissements_factures (dossier_id, facture_id, date_encaissement, montant, moyen, cree_le)
      select '{S6}', f.id, '2026-03-11', 1, 'especes', '2026-03-11 09:00:00+00' from factures_emises f where f.dossier_id = '{S6}';
      select set_config('jd.rattachement_encaissement', (select e.id::text from encaissements_factures e where e.dossier_id = '{S6}' and e.cree_le = '2026-03-11 09:00:00+00'), true);
      update encaissements_factures set ligne_bancaire_id = '{MS1}' where dossier_id = '{S6}' and cree_le = '2026-03-11 09:00:00+00'$q$,
      '23514', 'Un encaissement en espèces ne cite aucun crédit du relevé : il s''enregistre sans mouvement, et le dépôt des espèces en banque se classe à part.'],
    -- 176. La restauration : le super-administrateur réinsère une ligne d'avant, son instant de création d'avant ; la même
    -- ligne créée dans la transaction ne passe pas, ni par le propriétaire.
    array['controle3', '176. la restauration : le super-administrateur réinsère des espèces qui citaient un crédit, leur instant de création d''avant', 'chef', $q$insert into encaissements_factures (dossier_id, facture_id, date_encaissement, montant, moyen, ligne_bancaire_id, cree_le)
      select '{S6}', f.id, '2026-03-12', 50, 'especes', '{MS1}', '2026-03-12 10:00:00+00' from factures_emises f where f.dossier_id = '{S6}'$q$,
      'OK', ''],
    array['controle3', '176b. … la même ligne créée dans la transaction, non : ce n''est pas la restauration', 'chef', $q$insert into encaissements_factures (dossier_id, facture_id, date_encaissement, montant, moyen, ligne_bancaire_id)
      select '{S6}', f.id, '2026-03-12', 50, 'especes', '{MS1}' from factures_emises f where f.dossier_id = '{S6}'$q$,
      '23514', 'Un encaissement en espèces ne cite aucun crédit du relevé : il s''enregistre sans mouvement, et le dépôt des espèces en banque se classe à part.'],
    array['controle3', '176c. … ni par le propriétaire, son instant de création d''avant : la porte est celle du super-administrateur', 'postgres', $q$insert into encaissements_factures (dossier_id, facture_id, date_encaissement, montant, moyen, ligne_bancaire_id, cree_le)
      select '{S6}', f.id, '2026-03-12', 50, 'especes', '{MS1}', '2026-03-12 10:00:00+00' from factures_emises f where f.dossier_id = '{S6}'$q$,
      '23514', 'Un encaissement en espèces ne cite aucun crédit du relevé : il s''enregistre sans mouvement, et le dépôt des espèces en banque se classe à part.'],
    -- 177 et 178. Sa contre-passation, qui cite le débit qui a rendu l'argent ; une contre-passation sans mouvement rattachée à
    -- ce débit : la règle ne juge qu'un crédit.
    array['controle3', '177. MUTATION : la contre-passation des espèces, qui cite le débit qui les a rendues, passe', 'chef', $q$select annuler_encaissement('{S6}', e.id, '2026-03-20', 'ESSAI C6', '{MS3}') from encaissements_factures e where e.dossier_id = '{S6}' and e.moyen = 'especes' and e.annule_id is null$q$,
      'OK', ''],
    array['fait3', '178. une contre-passation sans mouvement des espèces, le 15/03, et sa part (l''essai l''insère comme annuler_encaissement l''insère)', 'postgres', $q$insert into encaissements_factures (dossier_id, facture_id, date_encaissement, montant, moyen, annule_id, motif)
      select e.dossier_id, e.facture_id, '2026-03-15', -e.montant, e.moyen, e.id, 'ESSAI C6' from encaissements_factures e where e.dossier_id = '{S6}' and e.moyen = 'especes' and e.annule_id is null;
      insert into encaissements_factures_taux (encaissement_id, dossier_id, taux, montant)
      select a.id, a.dossier_id, 20, a.montant from encaissements_factures a where a.dossier_id = '{S6}' and a.annule_id is not null$q$, 'OK', ''],
    array['controle3', '178b. MUTATION : elle se rattache au débit', 'chef', $q$select rattacher_mouvement_encaissement('{S6}', a.id, '{MS3}') from encaissements_factures a where a.dossier_id = '{S6}' and a.annule_id is not null$q$,
      'OK', ''],
    -- 179. Ce que le catalogue dit.
    array['valeur3', '179. la règle vit dans la garde des encaissements, une fois ; aucune autre fonction ne la dit', 'postgres', $q$select string_agg(p.proname || ':' || ((length(p.prosrc) - length(replace(p.prosrc, 'ne cite aucun crédit du relevé', ''))) / length('ne cite aucun crédit du relevé')), ',' order by p.proname collate "C") from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosrc like '%ne cite aucun crédit du relevé%'$q$, '',
      'garder_encaissement_facture:1'],
    array['valeur3', '179b. la garde : ni security definer, ni exécutable par l''anonyme ou un compte connecté ; son seul déclencheur, avant l''insertion, la mise à jour et la suppression', 'postgres', $q$select p.prosecdef || ':' || has_function_privilege('anon', p.oid, 'execute') || ':' || has_function_privilege('authenticated', p.oid, 'execute') || ':' || (select string_agg(t.tgname || '/' || t.tgtype, ',' order by t.tgname) from pg_trigger t where t.tgfoid = p.oid) from pg_proc p where p.oid = to_regprocedure('public.garder_encaissement_facture()')$q$, '',
      'false:false:false:encaissements_factures_gardes/31'],
    -- ══ 200 à 231. Le paiement d'une pièce par la caisse, et la caisse bornée par son ouverture (étape C8, la migration
    -- `paiement_par_la_caisse`) ══════════
    -- P8 (trésorerie, non assujetti) porte les pièces du paiement ; E8 est en engagement ; B8 a basculé ; O8 est repris au
    -- 1er janvier 2026 avec 300 € en caisse, Z8 sans ligne de caisse ; W8 n'a pas de reprise ; G8 reprend sa caisse au
    -- crédit (219f), H8 n'a pas de reprise. V porte l'exercice 2025
    -- validé (section 80), DA est le dossier de l'autre cabinet (6).
    array['jeu4', 'C8 : neuf dossiers jetables, leurs catégories, leurs pièces, leurs mouvements, trois reprises', 'postgres', $q$insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, statut_tva, ventes_par_les_factures) values
      ('{P8}', 'ESSAI CAISSE P8', '{CAB}', 'tresorerie', '455000', null, false), ('{E8}', 'ESSAI CAISSE E8', '{CAB}', 'engagement', '455000', null, false),
      ('{B8}', 'ESSAI CAISSE B8', '{CAB}', 'tresorerie', '455000', null, true), ('{O8}', 'ESSAI CAISSE O8', '{CAB}', 'tresorerie', '455000', null, false),
      ('{Z8}', 'ESSAI CAISSE Z8', '{CAB}', 'tresorerie', '455000', null, false), ('{W8}', 'ESSAI CAISSE W8', '{CAB}', 'tresorerie', '455000', null, false),
      ('{Y8}', 'ESSAI CAISSE Y8', '{CAB}', 'tresorerie', '455000', null, false), ('{G8}', 'ESSAI CAISSE G8', '{CAB}', 'tresorerie', '455000', null, false),
      ('{H8}', 'ESSAI CAISSE H8', '{CAB}', 'tresorerie', '455000', null, false);
      insert into categories (id, dossier_id, code, libelle, compte_comptable, poste_2035) values
      ('{K8}', '{P8}', 'essai_hon', 'Honoraires', '706000', 'AA'), ('{KB8}', '{B8}', 'essai_hon', 'Honoraires', '706000', 'AA');
      insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, montant_ttc) values
      ('{QA}', '{P8}', '{P8}/essai-qa.pdf', 'essai-qa.pdf', 'achat', 'a_valider', 100), ('{QV}', '{P8}', '{P8}/essai-qv.pdf', 'essai-qv.pdf', 'achat', 'validee', 50),
      ('{QE}', '{P8}', '{P8}/essai-qe.pdf', 'essai-qe.pdf', 'vente', 'validee', 80), ('{QAA}', '{P8}', '{P8}/essai-qaa.pdf', 'essai-qaa.pdf', 'achat', 'validee', -15),
      ('{QVA}', '{P8}', '{P8}/essai-qva.pdf', 'essai-qva.pdf', 'vente', 'validee', -20), ('{QN}', '{P8}', '{P8}/essai-qn.pdf', 'essai-qn.pdf', 'note_frais', 'a_valider', 12),
      ('{QO}', '{P8}', '{P8}/essai-qo.pdf', 'essai-qo.pdf', 'autre', 'a_valider', null), ('{QE8}', '{E8}', '{E8}/essai-qe8.pdf', 'essai-qe8.pdf', 'achat', 'a_valider', 10),
      ('{QB1}', '{B8}', '{B8}/essai-qb1.pdf', 'essai-qb1.pdf', 'vente', 'a_valider', 15), ('{QO8}', '{O8}', '{O8}/essai-qo8.pdf', 'essai-qo8.pdf', 'achat', 'a_valider', 10),
      ('{QV8}', '{V}', '{V}/essai-qv8.pdf', 'essai-qv8.pdf', 'achat', 'a_valider', 10), ('{QDA}', '{DA}', '{DA}/essai-qda.pdf', 'essai-qda.pdf', 'achat', 'a_valider', 10);
      insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut) values
      ('{MO1}', '{O8}', '2025-12-20', 'ESSAI RETRAIT DAB', -100, 'non_rapprochee'), ('{MO2}', '{O8}', '2026-01-01', 'ESSAI RETRAIT DAB', -40, 'non_rapprochee'),
      ('{MO3}', '{O8}', '2025-12-28', 'ESSAI VERSEMENT ESPECES', 60, 'non_rapprochee'), ('{MZ1}', '{Z8}', '2025-12-20', 'ESSAI RETRAIT DAB', -100, 'non_rapprochee');
      insert into a_nouveaux (id, dossier_id, date, compte, sens, montant, source_nom, source_empreinte) values
      ('{AO1}', '{O8}', '2026-01-01', '530000', 'debit', 300, 'balance-essai-o8.csv', repeat('e', 64)), ('{AO2}', '{O8}', '2026-01-01', '101000', 'credit', 300, 'balance-essai-o8.csv', repeat('e', 64)),
      ('{AZ1}', '{Z8}', '2026-01-01', '512000', 'debit', 50, 'balance-essai-z8.csv', repeat('f', 64)), ('{AZ2}', '{Z8}', '2026-01-01', '101000', 'credit', 50, 'balance-essai-z8.csv', repeat('f', 64)),
      ('{AY1}', '{Y8}', '2026-01-01', '530000', 'debit', 10, 'balance-essai-y8.csv', repeat('b', 64)), ('{AY2}', '{Y8}', '2026-01-01', '101000', 'credit', 10, 'balance-essai-y8.csv', repeat('b', 64))$q$, '', ''],
    -- La numérotation qui continue (étape A9a, préparée) : le cabinet valide dans la série de son mandataire (M, MA) ; les
    -- dossiers de cet essai lui posent la série d'hier (F, A), celle du client prenant C et D, pour que les numéros qu'il
    -- éprouve restent ceux d'hier (la série de qui valide s'éprouve dans numerotationContinue.sql). Sans la migration, rien.
    array['jeu4', 'A9a : la série d''hier au cabinet (4)', 'postgres', $q$do $a9a$
      declare d uuid; m record;
      begin
        if to_regprocedure('public.fixer_modele_numerotation(uuid, text, text, text, boolean, integer, integer)') is null then
          return;
        end if;
        execute 'set local role authenticated';
        perform set_config('request.jwt.claims', '{"sub":"bd6bd047-0ef0-4c9d-a319-1b642aaf2162","role":"authenticated"}', true);
        for d in select x.id from public.dossiers x
                  where x.id::text like 'ca155e00-0000-4000-%'
                    and not exists (select 1 from public.modeles_numerotation y where y.dossier_id = x.id)
                  order by x.id loop
          for m in select * from (values (1, 'facture', 'client', 'C{AAAA}-{N:4}'), (2, 'avoir', 'client', 'D{AAAA}-{N:4}'),
                                         (3, 'facture', 'mandataire', 'F{AAAA}-{N:4}'), (4, 'avoir', 'mandataire', 'A{AAAA}-{N:4}')) as v(rang, nature, emetteur, modele)
                   order by v.rang loop
            perform public.fixer_modele_numerotation(d, m.nature, m.emetteur, m.modele, true, 2000);
          end loop;
        end loop;
        execute 'reset role';
        perform set_config('request.jwt.claims', '', true);
      end $a9a$$q$, '', ''],
    array['fait4', '200. une facture source de B8, validée ; son exemplaire, réinséré par le super-administrateur', 'chef', $q$select enregistrer_facture('{B8}', null, {FACTURE});
      insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, montant_ttc, facture_id)
      select '{QB2}', '{B8}', '{B8}/essai-qb2.pdf', 'essai-qb2.pdf', 'vente', 'a_valider', 1200, f.id from factures_emises f where f.dossier_id = '{B8}'$q$, 'OK', ''],
    array['fait4', '200b. un apport de 500 € le 01/03 dans P8', 'chef', $q$select enregistrer_operation_caisse('{P8}', 'apport', '2026-03-01', 500, null, null, null, '[{"compte":"530000","sens":"debit","montant":500},{"compte":"108000","sens":"credit","montant":500}]')$q$,
      'OK', ''],
    array['fait4', '200c. une facture de P8, qui n''a pas basculé : elle n''est pas source ; son exemplaire, réinséré par le super-administrateur', 'chef', $q$select enregistrer_facture('{P8}', null, {FACTURE});
      insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, montant_ttc, facture_id)
      select '{QEX}', '{P8}', '{P8}/essai-qex.pdf', 'essai-qex.pdf', 'vente', 'a_valider', 1200, f.id from factures_emises f where f.dossier_id = '{P8}'$q$, 'OK', ''],
    array['capture4', 'l''apport de P8', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{P8}' and o.genre = 'apport'$q$, 'PAP', ''],

    -- 201. Qui règle.
    array['controle4', '201. un anonyme n''exécute pas la fonction', 'anon', $q$select regler_piece_par_la_caisse('{P8}', '{QA}', '2026-03-05', -10)$q$,
      '42501', 'permission denied for function regler_piece_par_la_caisse'],
    array['controle4', '201b. un compte rattaché à rien', 'inconnu', $q$select regler_piece_par_la_caisse('{P8}', '{QA}', '2026-03-05', -10)$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle4', '201c. le client, sur son dossier, avant même d''en lire la pièce', 'client', $q$select regler_piece_par_la_caisse('{DC}', 'ca155e00-0000-4000-800a-0000000000ff', null, null)$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle4', '201d. le client, sur un autre dossier', 'client', $q$select regler_piece_par_la_caisse('{P8}', '{QA}', '2026-03-05', -10)$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle4', '201e. le chef d''un autre cabinet', 'autre', $q$select regler_piece_par_la_caisse('{P8}', '{QA}', '2026-03-05', -10)$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle4', '201f. … règle une pièce de son dossier (le contrôle POSITIF du profil)', 'autre', $q$select regler_piece_par_la_caisse('{DA}', '{QDA}', '2026-03-04', -5)$q$,
      'OK', ''],
    array['controle4', '201g. un dossier qui n''existe pas, sous les mêmes mots, même pour le super-administrateur', 'chef', $q$select regler_piece_par_la_caisse('ca155e00-0000-4000-800a-0000000000fe', '{QA}', '2026-03-05', -10)$q$,
      '42501', 'Accès refusé à ce dossier.'],

    -- 202 à 210. Chaque refus, sous ses mots, et dans l'ordre.
    array['controle4', '202. le dossier en engagement', 'chef', $q$select regler_piece_par_la_caisse('{E8}', '{QE8}', '2026-03-05', -10)$q$,
      '22023', 'La caisse ne se tient que dans un dossier en comptabilité de trésorerie.'],
    array['controle4', '202b. ordre : l''accès avant l''engagement', 'client', $q$select regler_piece_par_la_caisse('{E8}', null, null, null)$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle4', '203. la pièce d''un autre dossier', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{PT}', '2026-03-05', -10)$q$,
      'P0002', 'Cette pièce n''est pas une pièce de ce dossier : relis ses pièces.'],
    array['controle4', '203b. une pièce qui n''existe pas', 'chef', $q$select regler_piece_par_la_caisse('{P8}', 'ca155e00-0000-4000-800a-0000000000fd', '2026-03-05', -10)$q$,
      'P0002', 'Cette pièce n''est pas une pièce de ce dossier : relis ses pièces.'],
    array['controle4', '203c. aucune pièce', 'chef', $q$select regler_piece_par_la_caisse('{P8}', null, '2026-03-05', -10)$q$,
      'P0002', 'Cette pièce n''est pas une pièce de ce dossier : relis ses pièces.'],
    array['controle4', '203d. ordre : l''engagement avant la pièce', 'chef', $q$select regler_piece_par_la_caisse('{E8}', null, null, null)$q$,
      '22023', 'La caisse ne se tient que dans un dossier en comptabilité de trésorerie.'],
    array['controle4', '204. une note de frais', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QN}', '2026-03-05', -10)$q$,
      '22023', 'Une note de frais est payée de ta poche ; payée par la caisse, c''est un achat : change d''abord son type.'],
    array['controle4', '204b. une pièce « autre »', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QO}', '2026-03-05', -10)$q$,
      '22023', 'Seule une pièce d''achat ou de vente se paie par la caisse.'],
    array['controle4', '204c. ordre : la pièce avant son type — celle d''un autre dossier, une note de frais', 'chef', $q$select regler_piece_par_la_caisse('{O8}', '{QN}', null, null)$q$,
      'P0002', 'Cette pièce n''est pas une pièce de ce dossier : relis ses pièces.'],
    array['controle4', '204d. ordre : le type avant la date', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QN}', null, null)$q$,
      '22023', 'Une note de frais est payée de ta poche ; payée par la caisse, c''est un achat : change d''abord son type.'],
    array['controle4', '205. l''exemplaire d''une facture source', 'chef', $q$select regler_piece_par_la_caisse('{B8}', '{QB2}', '2026-03-12', 10)$q$,
      '22023', 'Cette pièce est l''exemplaire de la facture F2026-%, qui compte sa vente : enregistre l''encaissement en espèces de la facture.'],
    array['controle4', '205b. ordre : l''exemplaire avant la date', 'chef', $q$select regler_piece_par_la_caisse('{B8}', '{QB2}', null, null)$q$,
      '22023', 'Cette pièce est l''exemplaire de la facture F2026-%, qui compte sa vente : enregistre l''encaissement en espèces de la facture.'],
    array['controle4', '205c. MUTATION : une pièce de vente d''un dossier basculé qui n''est pas l''exemplaire d''une facture source se paie', 'chef', $q$select regler_piece_par_la_caisse('{B8}', '{QB1}', '2026-03-12', 15)$q$,
      'OK', ''],
    array['controle4', '205d. MUTATION : l''exemplaire d''une facture qui n''est pas source compte sa vente lui-même, et se paie', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QEX}', '2026-03-12', 10)$q$,
      'OK', ''],
    array['controle4', '206. la date nulle', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QA}', null, -10)$q$,
      '22023', 'La date de l''opération de caisse est à renseigner.'],
    array['controle4', '206b. la date d''avant 2000', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QA}', '1999-12-31', -10)$q$,
      '22023', 'Une opération de caisse ne se date pas avant l''an 2000.'],
    array['controle4', '206c. la date dans l''avenir, à Paris', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QA}', '{DEMAIN}', -10)$q$,
      '22023', 'Une opération de caisse ne se date pas dans l''avenir : nous sommes le __/__/20__.'],
    array['controle4', '206d. la date d''avant l''ouverture d''un dossier repris', 'chef', $q$select regler_piece_par_la_caisse('{O8}', '{QO8}', '2025-12-31', -10)$q$,
      '22023', 'Cette opération précède l''ouverture du dossier, le 01/01/2026 : elle est dans les comptes repris.'],
    array['controle4', '206e. un jour de l''exercice validé', 'chef', $q$select regler_piece_par_la_caisse('{V}', '{QV8}', '2025-12-31', -10)$q$,
      '23514', 'L''exercice 2025 est validé : sa caisse ne change plus.'],
    array['controle4', '206f. ordre : la frontière avant le montant', 'chef', $q$select regler_piece_par_la_caisse('{V}', '{QV8}', '2025-12-31', 0)$q$,
      '23514', 'L''exercice 2025 est validé : sa caisse ne change plus.'],
    array['controle4', '206g. ordre : la date avant le montant', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QA}', '1999-12-31', 0)$q$,
      '22023', 'Une opération de caisse ne se date pas avant l''an 2000.'],
    array['controle4', '207. le montant nul', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QA}', '2026-03-05', null)$q$,
      '22023', 'Le montant de l''opération de caisse est à renseigner.'],
    array['controle4', '207b. le montant pas au centime', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QA}', '2026-03-05', -10.005)$q$,
      '22023', 'Le montant d''une opération de caisse est au centime.'],
    array['controle4', '207c. le montant de zéro euro', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QA}', '2026-03-05', 0)$q$,
      '22023', 'Une opération de caisse de zéro euro n''a rien à écrire.'],
    array['controle4', '207d. un montant au-delà de ce que l''application compte', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QA}', '2026-03-05', -10000000000000)$q$,
      '22023', 'Le montant d''une opération de caisse dépasse ce que l''application compte.'],
    array['controle4', '207e. ordre : le montant avant le sens', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QA}', '2026-03-05', 10.005)$q$,
      '22023', 'Le montant d''une opération de caisse est au centime.'],
    array['controle4', '208. une pièce d''achat qui ferait entrer des espèces', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QA}', '2026-03-05', 10)$q$,
      '22023', 'Ce paiement ne va pas dans le sens de sa pièce : une pièce d''achat fait sortir des espèces (un montant négatif), une pièce de vente en fait entrer (positif) — l''inverse pour un avoir.'],
    array['controle4', '208b. une pièce de vente qui en ferait sortir', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QE}', '2026-03-05', -10)$q$,
      '22023', 'Ce paiement ne va pas dans le sens de sa pièce : une pièce d''achat fait sortir des espèces (un montant négatif), une pièce de vente en fait entrer (positif) — l''inverse pour un avoir.'],
    array['controle4', '208c. l''avoir d''un fournisseur (un achat de montant négatif) qui en ferait sortir', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QAA}', '2026-03-05', -5)$q$,
      '22023', 'Ce paiement ne va pas dans le sens de sa pièce : une pièce d''achat fait sortir des espèces (un montant négatif), une pièce de vente en fait entrer (positif) — l''inverse pour un avoir.'],
    array['controle4', '208d. l''avoir d''un client (une vente de montant négatif) qui en ferait entrer', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QVA}', '2026-03-05', 5)$q$,
      '22023', 'Ce paiement ne va pas dans le sens de sa pièce : une pièce d''achat fait sortir des espèces (un montant négatif), une pièce de vente en fait entrer (positif) — l''inverse pour un avoir.'],
    array['controle4', '208e. MUTATION : l''avoir d''un fournisseur fait entrer des espèces', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QAA}', '2026-03-05', 5)$q$,
      'OK', ''],
    array['controle4', '208f. MUTATION : l''avoir d''un client en fait sortir', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QVA}', '2026-03-05', -5)$q$,
      'OK', ''],
    array['controle4', '208g. MUTATION : une vente en fait entrer', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QE}', '2026-03-05', 10)$q$,
      'OK', ''],
    array['fait4', '209. un paiement de 30 € de la pièce d''achat validée de 50 €, le 05/03', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QV}', '2026-03-05', -30)$q$,
      'OK', ''],
    array['capture4', 'le paiement de QV', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{P8}' and o.genre = 'paiement' and o.date = '2026-03-05'$q$, 'PQV', ''],
    array['controle4', '209b. un second de 25 € dépasserait son montant', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QV}', '2026-03-06', -25)$q$,
      '22023', 'Les paiements de cette pièce par la caisse dépasseraient son montant : relis ses paiements.'],
    array['controle4', '209c. MUTATION : un second de 20 € l''atteint, et passe', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QV}', '2026-03-06', -20)$q$,
      'OK', ''],
    array['controle4', '209d. une pièce à valider n''a pas de plafond : son montant est encore une lecture', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QA}', '2026-03-06', -150)$q$,
      'OK', ''],
    array['controle4', '209e. ordre : le sens avant le plafond', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QV}', '2026-03-06', 25)$q$,
      '22023', 'Ce paiement ne va pas dans le sens de sa pièce : une pièce d''achat fait sortir des espèces (un montant négatif), une pièce de vente en fait entrer (positif) — l''inverse pour un avoir.'],
    array['controle4', '209f. un paiement retiré ne compte plus dans le plafond', 'chef', $q$select retirer_operation_caisse('{P8}', '{PQV}');
      select regler_piece_par_la_caisse('{P8}', '{QV}', '2026-03-06', -50)$q$,
      'OK', ''],
    array['controle4', '210. un paiement qui viderait la caisse', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QA}', '2026-03-07', -1000)$q$,
      '23514', 'Ce paiement de 1000,00 € rendrait la caisse négative le 07/03/2026 (−530,00 €) : saisis d''abord les recettes en espèces qui le précèdent ; si tu as payé de ta poche, ce n''est pas la caisse : c''est une note de frais.'],
    array['controle4', '210b. … le jour d''avant l''apport, même d''un euro', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QA}', '2026-02-28', -1)$q$,
      '23514', 'Ce paiement de 1,00 € rendrait la caisse négative le 28/02/2026 (−1,00 €) : saisis d''abord les recettes en espèces qui le précèdent ; si tu as payé de ta poche, ce n''est pas la caisse : c''est une note de frais.'],
    array['controle4', '210c. une entrée d''espèces ne se juge pas, même avant l''apport', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QE}', '2026-02-27', 10)$q$,
      'OK', ''],
    -- Le refus est celui de l'APPEL, comme le module le dit avant le clic : une entrée d'espèces qui le suit dans la même
    -- transaction ne le rattrape pas (les déclencheurs différés, qui disent les mêmes mots, le rattraperaient).
    array['controle4', '210d. … refusé à l''appel : un apport qui le suit dans la même transaction ne le rattrape pas', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QA}', '2026-03-07', -1000);
      select enregistrer_operation_caisse('{P8}', 'apport', '2026-03-07', 1000, null, null, null, '[{"compte":"530000","sens":"debit","montant":1000},{"compte":"108000","sens":"credit","montant":1000}]')$q$,
      '23514', 'Ce paiement de 1000,00 € rendrait la caisse négative le 07/03/2026 (−530,00 €) : saisis d''abord les recettes en espèces qui le précèdent ; si tu as payé de ta poche, ce n''est pas la caisse : c''est une note de frais.'],
    -- Le paiement d'une pièce de vente apporte des espèces : retiré après qu'elles ont servi, la caisse le refuse, sous les
    -- mots du retrait d'une recette (`retirer_operation_caisse`, la migration `caisse_retrait_et_versement`).
    array['controle4', '210e. le paiement de la pièce de vente QE, 80 € le 02/03, ne se retire plus quand un prélèvement du 03/03 a dépensé ses espèces', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QE}', '2026-03-02', 80);
      select enregistrer_operation_caisse('{P8}', 'prelevement', '2026-03-03', 540, null, null, null, '[{"compte":"108000","sens":"debit","montant":540},{"compte":"530000","sens":"credit","montant":540}]');
      select retirer_operation_caisse('{P8}', (select o.id from operations_caisse o where o.dossier_id = '{P8}' and o.piece_id = '{QE}' and o.retire_le is null))$q$,
      '23514', 'Retirer ce paiement de 80,00 € rendrait la caisse négative le 03/03/2026 (−40,00 €) : retire d''abord les sorties d''espèces qui le suivent.'],
    array['valeur4', '211. ce qui s''écrit : un paiement qui cite sa pièce, l''origine et l''auteur posés par la base, ni catégorie, ni taux, ni ensemble', 'postgres', $q$select genre || '/' || (piece_id = '{QV}') || '/' || montant || '/' || origine || '/' || (cree_par = '{CHEF}') || '/' || coalesce(categorie_id::text, '-') || coalesce(taux_tva::text, '-') || coalesce(encaissements_du_jour::text, '-') || '/' || (retire_le is null) from operations_caisse where id = '{PQV}'$q$, '',
      'paiement/true/-30/cabinet/true/---/true'],
    array['valeur4', '211b. … et aucune ligne du brouillon : sa contrepartie s''écrit avec les écritures de sa pièce', 'postgres', $q$select count(*)::text from ecritures_brouillon where operation_caisse_id = '{PQV}'$q$, '', '0'],

    -- 212 et 213. La contrepartie : une ligne que l'application écrit sous la RLS du brouillon, avec les écritures de la pièce.
    array['controle4', '212. la contrepartie du paiement de QV, écrite par le chef : la caisse au crédit, 30 €, à sa date, sa pièce', 'chef', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{P8}', '2026-03-05', '530000', 'essai', 30, 'credit', '{PQV}', '{QV}')$q$,
      'OK', ''],
    array['controle4', '212b. … ou en deux lignes, 10 € et 20 €', 'chef', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{P8}', '2026-03-05', '530000', 'essai', 10, 'credit', '{PQV}', '{QV}');
      insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{P8}', '2026-03-05', '530000', 'essai', 20, 'credit', '{PQV}', '{QV}')$q$,
      'OK', ''],
    array['controle4', '212c. à une autre date que son paiement', 'chef', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{P8}', '2026-03-06', '530000', 'essai', 30, 'credit', '{PQV}', '{QV}')$q$,
      '23514', 'Cette écriture ne suit pas son opération de caisse : son dossier, sa date, ou sa pièce.'],
    array['controle4', '212d. sur une autre pièce', 'chef', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{P8}', '2026-03-05', '530000', 'essai', 30, 'credit', '{PQV}', '{QA}')$q$,
      '23514', 'Cette écriture ne suit pas son opération de caisse : son dossier, sa date, ou sa pièce.'],
    array['controle4', '212e. sur un autre compte que la caisse du plan', 'chef', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{P8}', '2026-03-05', '512000', 'essai', 30, 'credit', '{PQV}', '{QV}')$q$,
      '23514', 'La contrepartie d''un paiement par la caisse s''écrit au compte de la caisse du dossier (530000).'],
    array['controle4', '212f. dans l''autre sens que ses espèces', 'chef', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{P8}', '2026-03-05', '530000', 'essai', 30, 'debit', '{PQV}', '{QV}')$q$,
      '23514', 'La contrepartie d''un paiement par la caisse suit ses espèces : au débit quand elles entrent, au crédit quand elles sortent.'],
    array['controle4', '212g. plus que son paiement, d''un centime', 'chef', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{P8}', '2026-03-05', '530000', 'essai', 30.01, 'credit', '{PQV}', '{QV}')$q$,
      '23514', 'La contrepartie d''un paiement par la caisse ne dépasse pas ce paiement.'],
    array['controle4', '212h. … ou deux lignes qui, ensemble, le dépassent', 'chef', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{P8}', '2026-03-05', '530000', 'essai', 20, 'credit', '{PQV}', '{QV}');
      insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{P8}', '2026-03-05', '530000', 'essai', 15, 'credit', '{PQV}', '{QV}')$q$,
      '23514', 'La contrepartie d''un paiement par la caisse ne dépasse pas ce paiement.'],
    array['controle4', '212i. ordre : son paiement avant le compte', 'chef', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{P8}', '2026-03-06', '512000', 'essai', 30, 'credit', '{PQV}', '{QV}')$q$,
      '23514', 'Cette écriture ne suit pas son opération de caisse : son dossier, sa date, ou sa pièce.'],
    array['controle4', '212j. ordre : le compte avant le sens', 'chef', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{P8}', '2026-03-05', '512000', 'essai', 30, 'debit', '{PQV}', '{QV}')$q$,
      '23514', 'La contrepartie d''un paiement par la caisse s''écrit au compte de la caisse du dossier (530000).'],
    array['controle4', '212k. ordre : le sens avant la part', 'chef', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{P8}', '2026-03-05', '530000', 'essai', 31, 'debit', '{PQV}', '{QV}')$q$,
      '23514', 'La contrepartie d''un paiement par la caisse suit ses espèces : au débit quand elles entrent, au crédit quand elles sortent.'],
    array['controle4', '212l. la contrepartie d''un paiement retiré', 'chef', $q$select retirer_operation_caisse('{P8}', '{PQV}');
      insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{P8}', '2026-03-05', '530000', 'essai', 30, 'credit', '{PQV}', '{QV}')$q$,
      '23514', 'Cette écriture ne suit pas son opération de caisse : son dossier, sa date, ou sa pièce.'],
    -- Une ligne qui n'est pas une contrepartie suit la porte d'hier (migration `caisse`) : le réglage de son opération, ou la
    -- restauration — le super-administrateur dans un dossier sans exercice validé, ce qu'est le chef ici. Le chef de l'autre
    -- cabinet, qui ne l'est pas, la trouve fermée (212s).
    array['controle4', '212m. une ligne qui cite le paiement sans sa pièce passe la porte d''hier : celle de la restauration, au super-administrateur', 'chef', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id) values ('{P8}', '2026-03-05', '530000', 'essai', 30, 'credit', '{PQV}')$q$,
      'OK', ''],
    array['controle4', '212n. une pièce sur la ligne d''un apport : la porte d''hier, puis l''opération qu''elle ne suit pas', 'chef', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{P8}', '2026-03-01', '530000', 'essai', 1, 'debit', '{PAP}', '{QV}')$q$,
      '23514', 'Cette écriture ne suit pas son opération de caisse : son dossier, sa date, ou sa pièce.'],
    array['controle4', '212o. le client n''écrit pas la contrepartie : la RLS du brouillon, après la garde', 'client', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{P8}', '2026-03-05', '530000', 'essai', 30, 'credit', '{PQV}', '{QV}')$q$,
      '42501', 'new row violates row-level security policy for table "ecritures_brouillon"'],
    array['controle4', '212p. … ni le chef d''un autre cabinet', 'autre', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{P8}', '2026-03-05', '530000', 'essai', 30, 'credit', '{PQV}', '{QV}')$q$,
      '42501', 'new row violates row-level security policy for table "ecritures_brouillon"'],
    array['fait4', '212q. le chef de l''autre cabinet, qui n''est pas super-administrateur, règle une pièce de son dossier : 5 €, le 04/03', 'autre', $q$select regler_piece_par_la_caisse('{DA}', '{QDA}', '2026-03-04', -5)$q$,
      'OK', ''],
    array['capture4', 'le paiement de QDA', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{DA}' and o.genre = 'paiement'$q$, 'PDA', ''],
    array['controle4', '212r. … il écrit sa contrepartie sous la RLS (le contrôle POSITIF d''un chef qui n''est pas super-administrateur)', 'autre', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{DA}', '2026-03-04', '530000', 'essai', 5, 'credit', '{PDA}', '{QDA}')$q$,
      'OK', ''],
    array['controle4', '212s. … une ligne du paiement sans sa pièce : la porte d''hier lui est fermée', 'autre', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id) values ('{DA}', '2026-03-04', '530000', 'essai', 5, 'credit', '{PDA}')$q$,
      '42501', 'L''écriture d''une opération de caisse ne s''écrit qu''avec cette opération, par la fonction de la caisse.'],
    array['controle4', '212t. … une contrepartie sur un autre compte se refuse sous ses mots', 'autre', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{DA}', '2026-03-04', '512000', 'essai', 5, 'credit', '{PDA}', '{QDA}')$q$,
      '23514', 'La contrepartie d''un paiement par la caisse s''écrit au compte de la caisse du dossier (530000).'],
    array['controle4', '212u. … une pièce sur la ligne d''un apport : la porte d''hier lui est fermée', 'autre', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id)
      select '{DA}', '2026-03-03', '530000', 'x', 1, 'debit', o.id, '{QDA}' from operations_caisse o where o.dossier_id = '{DA}' and o.genre = 'apport'$q$,
      '42501', 'L''écriture d''une opération de caisse ne s''écrit qu''avec cette opération, par la fonction de la caisse.'],
    array['fait4', '213. la contrepartie du paiement de QV, gardée', 'chef', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{P8}', '2026-03-05', '530000', 'essai', 30, 'credit', '{PQV}', '{QV}')$q$,
      'OK', ''],
    array['controle4', '213b. elle ne se modifie pas', 'chef', $q$update ecritures_brouillon set date = '2026-03-06' where operation_caisse_id = '{PQV}'$q$,
      '42501', 'L''écriture d''une opération de caisse ne se modifie pas : retire l''opération, puis saisis-la de nouveau.'],
    array['controle4', '213c. le paiement couvert, une ligne de plus d''un centime le dépasse', 'chef', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{P8}', '2026-03-05', '530000', 'essai', 0.01, 'credit', '{PQV}', '{QV}')$q$,
      '23514', 'La contrepartie d''un paiement par la caisse ne dépasse pas ce paiement.'],

    -- 214. La pièce gardée.
    array['controle4', '214. la pièce payée ne devient pas une note de frais', 'chef', $q$update pieces set type_piece = 'note_frais' where id = '{QV}'$q$,
      '23514', 'Cette pièce est payée par la caisse : elle reste une pièce d''achat ou de vente tant que ce paiement n''est pas retiré.'],
    array['controle4', '214b. … ni une pièce « autre »', 'chef', $q$update pieces set type_piece = 'autre' where id = '{QV}'$q$,
      '23514', 'Cette pièce est payée par la caisse : elle reste une pièce d''achat ou de vente tant que ce paiement n''est pas retiré.'],
    -- Le sens du paiement : sans la n° 54 (`type_d_une_piece_reglee`, PIECETYPEQ1-Q1, en production depuis le 17/12/2026, 325),
    -- la garde de la caisse laisse la pièce passer de l'achat à la vente (la Vue d'ensemble le dit : caisse-paiements-a-retirer) ;
    -- avec elle, la base la refuse sous les mots de l'écran (`refusDuTypeDUnePieceReglee`), et seulement eux. Le pas se juge dans
    -- les deux états, chacun strictement : accepté sans elle (son retour joué), refusé avec elle, l'état de la production (son
    -- essai à elle : typeDUnePieceReglee.sql).
    array['controle4', '214c. MUTATION : elle devient une pièce de vente — sans la préparée 54, la garde de la caisse la laisse passer (le sens du paiement, la Vue d''ensemble le dit : caisse-paiements-a-retirer) ; avec elle, refusée sous les mots de l''écran', 'chef', $q$do $x$ begin update pieces set type_piece = 'vente' where id = '{QV}';
      if to_regprocedure('public.garder_type_d_une_piece_reglee()') is not null then
        raise exception 'la préparée 54 en base laisse passer le changement de type d''une pièce payée par la caisse';
      end if;
      exception when check_violation then
        if to_regprocedure('public.garder_type_d_une_piece_reglee()') is null
           or sqlerrm <> 'Un paiement de la caisse règle cette pièce : son type ne change pas, il inverserait le sens d’une opération déjà écrite. Retirez d’abord ce paiement, puis changez le type.' then raise; end if;
      end $x$$q$,
      'OK', ''],
    array['controle4', '214d. elle ne change pas de dossier', 'chef', $q$update pieces set dossier_id = '{W8}' where id = '{QV}'$q$,
      '23514', 'Cette pièce est citée par un paiement de la caisse de son dossier : elle ne change pas de dossier.'],
    array['controle4', '214e. … même son paiement retiré', 'chef', $q$select retirer_operation_caisse('{P8}', '{PQV}');
      update pieces set dossier_id = '{W8}' where id = '{QV}'$q$,
      '23514', 'Cette pièce est citée par un paiement de la caisse de son dossier : elle ne change pas de dossier.'],
    array['controle4', '214f. MUTATION : son paiement retiré, elle change de type', 'chef', $q$select retirer_operation_caisse('{P8}', '{PQV}');
      update pieces set type_piece = 'note_frais' where id = '{QV}'$q$,
      'OK', ''],
    -- Son chemin la suit : depuis CFCS-Q1 (`chemin_dans_son_dossier`, préparée), le premier segment du chemin d'une pièce est
    -- son dossier (`pieces_storage_path_dans_son_dossier`) ; le pas passe dans les deux états. Depuis SECU4-Q2
    -- (`ni_piece_ni_document_ne_change_de_dossier`, en production, 263), aucune pièce ne change plus de dossier : la garde de la caisse la
    -- laisse passer, puis celle du dossier, qui tire en DERNIER, la refuse sous ses mots — que le pas admet, et seulement eux ;
    -- un refus de la garde de la caisse, qui tire avant, le ferait virer au rouge dans les deux états.
    array['controle4', '214g. MUTATION : une pièce qu''aucun paiement ne cite change de dossier (SECU4-Q2 en base : la garde de la caisse la laisse passer, la règle du dossier la refuse)', 'chef', $q$do $x$ begin update pieces set dossier_id = '{W8}', storage_path = '{W8}/essai-qo.pdf' where id = '{QO}';
      exception when check_violation then
        if sqlerrm <> 'Une pièce reste dans le dossier où elle a été déposée : elle ne change pas de dossier.' then raise; end if;
      end $x$$q$,
      'OK', ''],
    array['fait4', '214h. un paiement de 15 € de la pièce de vente QB1 de B8, le 12/03', 'chef', $q$select regler_piece_par_la_caisse('{B8}', '{QB1}', '2026-03-12', 15)$q$,
      'OK', ''],
    array['capture4', 'le paiement de QB1', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{B8}' and o.genre = 'paiement'$q$, 'PQB1', ''],
    array['controle4', '214i. la pièce payée ne devient pas l''exemplaire de la facture source', 'chef', $q$select designer_exemplaire_facture('{B8}', '{QB1}', f.id) from factures_emises f where f.dossier_id = '{B8}'$q$,
      '23514', 'Cette pièce est payée par la caisse : elle ne devient l''exemplaire de la facture F2026-%, qui compte sa vente, qu''une fois ce paiement retiré — l''encaissement en espèces de la facture le remplace.'],
    array['controle4', '214j. MUTATION : son paiement retiré, elle le devient', 'chef', $q$select retirer_operation_caisse('{B8}', '{PQB1}');
      select designer_exemplaire_facture('{B8}', '{QB1}', f.id) from factures_emises f where f.dossier_id = '{B8}'$q$,
      'OK', ''],

    -- 215 et 216. L'ensemble reconnu d'une recette : les paiements de pièces de vente de son jour.
    array['fait4', '215. le 10/03 dans P8 : un paiement de 40 € de la pièce de vente QE, un de 5 € de la pièce d''achat QA ; le 11/03, un de 10 € de QE', 'chef', $q$select regler_piece_par_la_caisse('{P8}', '{QE}', '2026-03-10', 40);
      select regler_piece_par_la_caisse('{P8}', '{QA}', '2026-03-10', -5);
      select regler_piece_par_la_caisse('{P8}', '{QE}', '2026-03-11', 10)$q$, 'OK', ''],
    array['capture4', 'le paiement de QE du 10/03', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{P8}' and o.genre = 'paiement' and o.date = '2026-03-10' and o.montant > 0$q$, 'PQE', ''],
    array['capture4', 'le paiement de QA du 10/03', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{P8}' and o.genre = 'paiement' and o.date = '2026-03-10' and o.montant < 0$q$, 'PQA', ''],
    array['capture4', 'le paiement de QE du 11/03', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{P8}' and o.genre = 'paiement' and o.date = '2026-03-11'$q$, 'PQE11', ''],
    array['controle4', '216. une recette du 10/03 qui ne reconnaît pas le paiement de la pièce de vente du jour', 'chef', $q$select enregistrer_operation_caisse('{P8}', 'recette', '2026-03-10', 25, '{K8}', null, '{}', '[{"compte":"530000","sens":"debit","montant":25},{"compte":"706000","sens":"credit","montant":25}]')$q$,
      '22023', 'Un paiement en espèces d''une pièce de vente du même jour a été enregistré depuis ta lecture : relis la caisse.'],
    array['controle4', '216b. MUTATION : qui le reconnaît, passe', 'chef', $q$select enregistrer_operation_caisse('{P8}', 'recette', '2026-03-10', 25, '{K8}', null, '{{PQE}}', '[{"compte":"530000","sens":"debit","montant":25},{"compte":"706000","sens":"credit","montant":25}]')$q$,
      'OK', ''],
    array['controle4', '216c. le paiement d''une pièce d''achat du même jour n''en est pas', 'chef', $q$select enregistrer_operation_caisse('{P8}', 'recette', '2026-03-10', 25, '{K8}', null, '{{PQE},{PQA}}', '[{"compte":"530000","sens":"debit","montant":25},{"compte":"706000","sens":"credit","montant":25}]')$q$,
      '22023', 'Le paiement d''une pièce que ta lecture comptait n''est pas un paiement en espèces d''une pièce de vente de ce jour : relis la caisse.'],
    array['controle4', '216d. … ni celui d''une pièce de vente d''un autre jour', 'chef', $q$select enregistrer_operation_caisse('{P8}', 'recette', '2026-03-10', 25, '{K8}', null, '{{PQE},{PQE11}}', '[{"compte":"530000","sens":"debit","montant":25},{"compte":"706000","sens":"credit","montant":25}]')$q$,
      '22023', 'Le paiement d''une pièce que ta lecture comptait n''est pas un paiement en espèces d''une pièce de vente de ce jour : relis la caisse.'],
    array['controle4', '216e. … ni un paiement retiré depuis la lecture', 'chef', $q$select retirer_operation_caisse('{P8}', '{PQE}');
      select enregistrer_operation_caisse('{P8}', 'recette', '2026-03-10', 25, '{K8}', null, '{{PQE}}', '[{"compte":"530000","sens":"debit","montant":25},{"compte":"706000","sens":"credit","montant":25}]')$q$,
      '22023', 'Le paiement d''une pièce que ta lecture comptait n''est pas un paiement en espèces d''une pièce de vente de ce jour : relis la caisse.'],
    array['controle4', '216f. MUTATION : retiré, il n''y a plus rien à reconnaître ce jour-là', 'chef', $q$select retirer_operation_caisse('{P8}', '{PQE}');
      select enregistrer_operation_caisse('{P8}', 'recette', '2026-03-10', 25, '{K8}', null, '{}', '[{"compte":"530000","sens":"debit","montant":25},{"compte":"706000","sens":"credit","montant":25}]')$q$,
      'OK', ''],
    array['controle4', '216g. une autre opération du dossier n''est pas un paiement : les mots d''hier', 'chef', $q$select enregistrer_operation_caisse('{P8}', 'recette', '2026-03-10', 25, '{K8}', null, '{{PQE},{PAP}}', '[{"compte":"530000","sens":"debit","montant":25},{"compte":"706000","sens":"credit","montant":25}]')$q$,
      '22023', 'Un encaissement que ta lecture comptait n''est pas un encaissement de ce dossier : relis la caisse.'],
    array['fait4', '216g2. des espèces de la facture source de B8, le 12/03, que la caisse compte', 'chef', $q$select enregistrer_encaissement('{B8}', f.id, '2026-03-12', 50, 'especes', null, '[{"taux":20,"montant":50}]') from factures_emises f where f.dossier_id = '{B8}'$q$, 'OK', ''],
    array['controle4', '216h. ordre : l''encaissement qui manque avant le paiement qui manque (B8, le 12/03)', 'chef', $q$select enregistrer_operation_caisse('{B8}', 'recette', '2026-03-12', 25, '{KB8}', null, '{}', '[{"compte":"530000","sens":"debit","montant":25},{"compte":"706000","sens":"credit","montant":25}]')$q$,
      '22023', 'Un encaissement en espèces de la facture F2026-% du même jour a été enregistré depuis ta lecture : relis la caisse.'],
    array['controle4', '216i. … puis le paiement qui manque', 'chef', $q$select enregistrer_operation_caisse('{B8}', 'recette', '2026-03-12', 25, '{KB8}', null, array[(select e.id from encaissements_factures e where e.dossier_id = '{B8}' and e.moyen = 'especes')]::uuid[], '[{"compte":"530000","sens":"debit","montant":25},{"compte":"706000","sens":"credit","montant":25}]')$q$,
      '22023', 'Un paiement en espèces d''une pièce de vente du même jour a été enregistré depuis ta lecture : relis la caisse.'],
    array['controle4', '216j. MUTATION : les deux reconnus, la recette passe', 'chef', $q$select enregistrer_operation_caisse('{B8}', 'recette', '2026-03-12', 25, '{KB8}', null, array[(select e.id from encaissements_factures e where e.dossier_id = '{B8}' and e.moyen = 'especes'), '{PQB1}']::uuid[], '[{"compte":"530000","sens":"debit","montant":25},{"compte":"706000","sens":"credit","montant":25}]')$q$,
      'OK', ''],

    array['controle4', '216k. MUTATION : la pièce de vente payée devient l''exemplaire d''une facture qui n''est pas source', 'chef', $q$select designer_exemplaire_facture('{P8}', '{QE}', f.id) from factures_emises f where f.dossier_id = '{P8}'$q$,
      'OK', ''],

    -- 217 et 218. La caisse bornée par son ouverture : un mouvement d'avant elle ne s'y classe pas, et ne s'y compte pas.
    array['controle4', '217. un retrait au distributeur d''avant l''ouverture, classé sur la caisse', 'chef', $q$select ecrire_mouvement_compte_bilan('{MO1}', '530000', '[{"compte":"512000","sens":"credit","montant":100},{"compte":"530000","sens":"debit","montant":100}]')$q$,
      '23514', 'Ce mouvement précède l''ouverture du dossier, le 01/01/2026 : il est déjà dans les comptes repris, et ne se classe pas sur la caisse.'],
    array['controle4', '217b. ordre : les refus de la fonction d''abord — une écriture fausse', 'chef', $q$select ecrire_mouvement_compte_bilan('{MO1}', '530000', '[{"compte":"512000","sens":"credit","montant":90},{"compte":"530000","sens":"debit","montant":90}]')$q$,
      '22023', 'L''écriture proposée ne correspond pas à ce mouvement et à ce compte.'],
    array['controle4', '217c. un versement d''espèces d''avant l''ouverture', 'chef', $q$select ecrire_mouvement_compte_bilan('{MO3}', '530000', '[{"compte":"512000","sens":"debit","montant":60},{"compte":"530000","sens":"credit","montant":60}]')$q$,
      '23514', 'Ce mouvement précède l''ouverture du dossier, le 01/01/2026 : il est déjà dans les comptes repris, et ne se classe pas sur la caisse.'],
    array['controle4', '217d. … d''un dossier repris sans ligne de caisse aussi : la borne est l''ouverture du dossier', 'chef', $q$select ecrire_mouvement_compte_bilan('{MZ1}', '530000', '[{"compte":"512000","sens":"credit","montant":100},{"compte":"530000","sens":"debit","montant":100}]')$q$,
      '23514', 'Ce mouvement précède l''ouverture du dossier, le 01/01/2026 : il est déjà dans les comptes repris, et ne se classe pas sur la caisse.'],
    array['controle4', '217e. MUTATION : le jour même de l''ouverture, il se classe', 'chef', $q$select ecrire_mouvement_compte_bilan('{MO2}', '530000', '[{"compte":"512000","sens":"credit","montant":40},{"compte":"530000","sens":"debit","montant":40}]')$q$,
      'OK', ''],
    array['controle4', '217f. MUTATION : sur un autre compte de bilan, la garde se tait', 'chef', $q$select ecrire_mouvement_compte_bilan('{MO1}', '580000', '[{"compte":"512000","sens":"credit","montant":100},{"compte":"580000","sens":"debit","montant":100}]')$q$,
      'OK', ''],
    array['controle4', '217g. sans la fonction, le propriétaire non plus', 'postgres', $q$update lignes_bancaires set compte_bilan = '530000', statut = 'rapprochee' where id = '{MO1}'$q$,
      '23514', 'Ce mouvement précède l''ouverture du dossier, le 01/01/2026 : il est déjà dans les comptes repris, et ne se classe pas sur la caisse.'],
    array['controle4', '217h. … ni en déplaçant à une date d''avant l''ouverture un mouvement classé sur la caisse', 'chef', $q$select ecrire_mouvement_compte_bilan('{MO2}', '530000', '[{"compte":"512000","sens":"credit","montant":40},{"compte":"530000","sens":"debit","montant":40}]');
      update lignes_bancaires set date = '2025-12-31' where id = '{MO2}'$q$,
      '23514', 'Ce mouvement précède l''ouverture du dossier, le 01/01/2026 : il est déjà dans les comptes repris, et ne se classe pas sur la caisse.'],
    array['controle4', '217k. MUTATION : un autre compte 53 d''avant l''ouverture, la garde le laisse à `refus_compte_de_bilan`', 'postgres', $q$update lignes_bancaires set compte_bilan = '531000', statut = 'rapprochee' where id = '{MO1}'$q$,
      'OK', ''],
    array['controle4', '217i. la restauration réinsère un retrait d''avant l''ouverture classé sur la caisse, son instant de création d''avant', 'chef', $q$insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut, compte_bilan, created_at) values ('{MO4}', '{O8}', '2025-12-21', 'ESSAI RETRAIT DAB', -100, 'rapprochee', '530000', '2026-01-15 10:00+01')$q$,
      'OK', ''],
    array['controle4', '217j. … créé dans la transaction, il se refuse', 'chef', $q$insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut, compte_bilan) values ('{MO4}', '{O8}', '2025-12-21', 'ESSAI RETRAIT DAB', -100, 'rapprochee', '530000')$q$,
      '23514', 'Ce mouvement précède l''ouverture du dossier, le 01/01/2026 : il est déjà dans les comptes repris, et ne se classe pas sur la caisse.'],
    array['fait4', '218. un retrait d''avant l''ouverture classé sur la caisse avant la garde, que la restauration remet', 'chef', $q$insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut, compte_bilan, created_at) values ('{MO4}', '{O8}', '2025-12-21', 'ESSAI RETRAIT DAB', -100, 'rapprochee', '530000', '2026-01-15 10:00+01')$q$,
      'OK', ''],
    array['controle4', '218b. un prélèvement de 300 € le 05/01/2026 vide la caisse reprise, et passe', 'chef', $q$select enregistrer_operation_caisse('{O8}', 'prelevement', '2026-01-05', 300, null, null, null, '[{"compte":"108000","sens":"debit","montant":300},{"compte":"530000","sens":"credit","montant":300}]')$q$,
      'OK', ''],
    array['controle4', '218c. … un de 301 € la rendrait négative : le retrait d''avant l''ouverture ne compte pas une seconde fois', 'chef', $q$select enregistrer_operation_caisse('{O8}', 'prelevement', '2026-01-05', 301, null, null, null, '[{"compte":"108000","sens":"debit","montant":301},{"compte":"530000","sens":"credit","montant":301}]')$q$,
      '23514', 'Ce prélèvement de 301,00 € rendrait la caisse négative le 05/01/2026 (−1,00 €) : saisis d''abord les recettes en espèces qui le précèdent.'],
    array['controle4', '218d. il se retire de la caisse', 'chef', $q$select retirer_mouvement_compte_bilan('{MO4}')$q$,
      'OK', ''],
    array['controle4', '218e. … même quand la caisse reprise a servi', 'chef', $q$select enregistrer_operation_caisse('{O8}', 'prelevement', '2026-01-05', 300, null, null, null, '[{"compte":"108000","sens":"debit","montant":300},{"compte":"530000","sens":"credit","montant":300}]');
      select retirer_mouvement_compte_bilan('{MO4}')$q$,
      'OK', ''],
    array['controle4', '218i. MUTATION : déjà sur la caisse, rien ne le déplace — il ne se juge pas', 'chef', $q$update lignes_bancaires set compte_bilan = '530000' where id = '{MO4}'$q$,
      'OK', ''],
    array['controle4', '218j. … ni ne passe dans un dossier dont il précède l''ouverture : un mouvement ne quitte plus son dossier (MCB1), même pour le propriétaire, et la garde du compte parle avant celle de la caisse', 'postgres', $q$update lignes_bancaires set dossier_id = '{Z8}' where id = '{MO4}'$q$,
      '23503', 'Le compte bancaire d''un mouvement ou d''un relevé est un compte de son dossier.'],
    array['valeur4', '218f. la caisse lue de O8 : aucun jour négatif, rien d''avant l''ouverture', 'postgres', $q$select coalesce((select n.jour || ' ' || n.solde from premier_jour_negatif_de_la_caisse('{O8}') n), 'aucun')$q$, '', 'aucun'],
    array['fait4', '218g. ce qui reste : Z8, repris sans ligne de caisse, et un retrait d''avant la reprise que la restauration remet sur la caisse', 'chef', $q$insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut, compte_bilan, created_at) values ('{MZ2}', '{Z8}', '2025-12-21', 'ESSAI RETRAIT DAB', -100, 'rapprochee', '530000', '2026-01-15 10:00+01')$q$,
      'OK', ''],
    array['controle4', '218h. … rien ne borne sa caisse : un prélèvement de 100 € le 05/01/2026 passe sur ce retrait (le classement en est refusé, 217d)', 'chef', $q$select enregistrer_operation_caisse('{Z8}', 'prelevement', '2026-01-05', 100, null, null, null, '[{"compte":"108000","sens":"debit","montant":100},{"compte":"530000","sens":"credit","montant":100}]')$q$,
      'OK', ''],

    -- 219. Une ouverture se juge toujours : posée après coup, elle retire de la caisse ce qui la précède.
    array['fait4', '219. W8, sans reprise : un apport de 500 € le 01/06/2025, un prélèvement de 300 € le 01/02/2026', 'chef', $q$select enregistrer_operation_caisse('{W8}', 'apport', '2025-06-01', 500, null, null, null, '[{"compte":"530000","sens":"debit","montant":500},{"compte":"108000","sens":"credit","montant":500}]');
      select enregistrer_operation_caisse('{W8}', 'prelevement', '2026-02-01', 300, null, null, null, '[{"compte":"108000","sens":"debit","montant":300},{"compte":"530000","sens":"credit","montant":300}]')$q$,
      'OK', ''],
    array['controle4', '219b. une reprise au 1er janvier 2026 qui porte 10 € en caisse : l''apport de 2025 sort de la caisse, et le prélèvement la vide', 'chef', $q$insert into a_nouveaux (dossier_id, date, compte, sens, montant, source_nom, source_empreinte) values
      ('{W8}', '2026-01-01', '530000', 'debit', 10, 'balance-essai-w8.csv', repeat('a', 64)), ('{W8}', '2026-01-01', '101000', 'credit', 10, 'balance-essai-w8.csv', repeat('a', 64))$q$,
      '23514', 'Ce changement de l''ouverture de la caisse la rendrait négative le 01/02/2026 (−290,00 €).'],
    array['controle4', '219c. MUTATION : une reprise qui en porte 300, passe', 'chef', $q$insert into a_nouveaux (dossier_id, date, compte, sens, montant, source_nom, source_empreinte) values
      ('{W8}', '2026-01-01', '530000', 'debit', 300, 'balance-essai-w8.csv', repeat('a', 64)), ('{W8}', '2026-01-01', '101000', 'credit', 300, 'balance-essai-w8.csv', repeat('a', 64))$q$,
      'OK', ''],
    array['controle4', '219d. une reprise sans ligne de caisse ne borne rien : l''apport de 2025 compte encore', 'chef', $q$insert into a_nouveaux (dossier_id, date, compte, sens, montant, source_nom, source_empreinte) values
      ('{W8}', '2026-01-01', '512000', 'debit', 10, 'balance-essai-w8.csv', repeat('a', 64)), ('{W8}', '2026-01-01', '101000', 'credit', 10, 'balance-essai-w8.csv', repeat('a', 64))$q$,
      'OK', ''],

    array['controle4', '219e. l''ouverture de la caisse de Y8 déplacée dans W8 : W8 se juge, et sa caisse serait négative', 'chef', $q$update a_nouveaux set dossier_id = '{W8}' where id = '{AY1}'$q$,
      '23514', 'Ce changement de l''ouverture de la caisse la rendrait négative le 01/02/2026 (−290,00 €).'],
    -- Une ouverture AU CRÉDIT qui quitte son dossier : elle n'y apportait aucune espèce, mais elle en était la borne — sans
    -- elle, ce qui la précède y revient. G8 : 50 € versés en banque le 15/12/2025 et classés sur la caisse (la restauration
    -- les remet), 20 € apportés le 01/01/2026, puis la reprise du même jour, qui porte la caisse au crédit de 10 €.
    array['fait4', '219f. G8 : un versement de 2025 que la restauration remet sur la caisse, un apport et une reprise au crédit le 01/01/2026 ; H8 : un apport le 01/01/2026', 'chef', $q$insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut, compte_bilan, created_at) values ('{MG1}', '{G8}', '2025-12-15', 'ESSAI VERSEMENT ESPECES', 50, 'rapprochee', '530000', '2026-01-15 10:00+01');
      select enregistrer_operation_caisse('{G8}', 'apport', '2026-01-01', 20, null, null, null, '[{"compte":"530000","sens":"debit","montant":20},{"compte":"108000","sens":"credit","montant":20}]');
      insert into a_nouveaux (id, dossier_id, date, compte, sens, montant, source_nom, source_empreinte) values
      ('{AG1}', '{G8}', '2026-01-01', '530000', 'credit', 10, 'balance-essai-g8.csv', repeat('c', 64)), ('{AG2}', '{G8}', '2026-01-01', '101000', 'debit', 10, 'balance-essai-g8.csv', repeat('c', 64));
      select enregistrer_operation_caisse('{H8}', 'apport', '2026-01-01', 30, null, null, null, '[{"compte":"530000","sens":"debit","montant":30},{"compte":"108000","sens":"credit","montant":30}]')$q$,
      'OK', ''],
    array['controle4', '219g. l''ouverture au crédit de G8 déplacée dans H8 : G8 se juge — plus rien n''y borne la caisse, et le versement de 2025 la vide', 'chef', $q$update a_nouveaux set dossier_id = '{H8}' where id = '{AG1}'$q$,
      '23514', 'Une ouverture de la caisse au crédit, 10,00 €, la rendrait négative le 15/12/2025 (−50,00 €) : le solde d''une caisse est débiteur ou nul.'],
    array['controle4', '219h. MUTATION : le versement de 2025 retiré de la caisse, elle passe dans H8', 'chef', $q$select retirer_mouvement_compte_bilan('{MG1}');
      update a_nouveaux set dossier_id = '{H8}' where id = '{AG1}'$q$,
      'OK', ''],

    -- 220. Le paiement retiré emporte sa contrepartie (213).
    array['fait4', '220. le paiement de QV retiré', 'chef', $q$select retirer_operation_caisse('{P8}', '{PQV}')$q$, 'OK', ''],
    array['valeur4', '220b. … et sa contrepartie avec lui', 'postgres', $q$select count(*)::text from ecritures_brouillon where operation_caisse_id = '{PQV}'$q$, '', '0'],

    -- 232. LE RESTE AU CENTIME (9 bis ; la relecture du 01/11/2026, le défaut 2 ; C9-Q1, sur la recommandation). Dans R9 :
    -- 2 000 € en caisse ; RA, un achat validé de 40 € ; RB, de 100 €, que le relevé paie de 60 € ; RC, une vente de 25 € ;
    -- RD, un achat à valider de 1 000 € (l'écart plafonné à 5 €) ; RE, de 40 € en dollars ; RF, de 40 €, que le relevé
    -- règle ; RG, un achat à valider de 40 € ; RH, un achat validé de 3 000 €. Dans G9 : GA, de 100 €, dont un virement
    -- groupé paie 60 €. Chaque contrôle s'annule.
    array['jeu4', '232. le reste au centime : deux dossiers, neuf pièces, trois mouvements rapprochés, une part d''un virement groupé', 'postgres', $q$insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, statut_tva, ventes_par_les_factures) values
      ('{R9}', 'ESSAI CAISSE R9', '{CAB}', 'tresorerie', '455000', null, false), ('{G9}', 'ESSAI CAISSE G9', '{CAB}', 'tresorerie', '455000', null, false);
      insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, montant_ttc, devise, montant_devise) values
      ('{RA}', '{R9}', '{R9}/essai-ra.pdf', 'essai-ra.pdf', 'achat', 'validee', 40, 'EUR', null), ('{RB}', '{R9}', '{R9}/essai-rb.pdf', 'essai-rb.pdf', 'achat', 'validee', 100, 'EUR', null),
      ('{RC}', '{R9}', '{R9}/essai-rc.pdf', 'essai-rc.pdf', 'vente', 'validee', 25, 'EUR', null), ('{RD}', '{R9}', '{R9}/essai-rd.pdf', 'essai-rd.pdf', 'achat', 'a_valider', 1000, 'EUR', null),
      ('{RE}', '{R9}', '{R9}/essai-re.pdf', 'essai-re.pdf', 'achat', 'validee', 40, 'USD', 44), ('{RF}', '{R9}', '{R9}/essai-rf.pdf', 'essai-rf.pdf', 'achat', 'validee', 40, 'EUR', null),
      ('{RG}', '{R9}', '{R9}/essai-rg.pdf', 'essai-rg.pdf', 'achat', 'a_valider', 40, 'EUR', null), ('{RH}', '{R9}', '{R9}/essai-rh.pdf', 'essai-rh.pdf', 'achat', 'validee', 3000, 'EUR', null),
      ('{GA}', '{G9}', '{G9}/essai-ga.pdf', 'essai-ga.pdf', 'achat', 'validee', 100, 'EUR', null);
      insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut, piece_id) values
      ('{MRB}', '{R9}', '2026-03-02', 'ESSAI PRLV RB', -60, 'rapprochee', '{RB}'), ('{MRF}', '{R9}', '2026-03-02', 'ESSAI PRLV RF', -40, 'rapprochee', '{RF}');
      insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut, reglement_groupe) values
      ('{MGA}', '{G9}', '2026-03-02', 'ESSAI VIREMENT GROUPE', -60, 'rapprochee', true)$q$, '', ''],
    -- La numérotation qui continue (étape A9a, préparée) : le cabinet valide dans la série de son mandataire (M, MA) ; les
    -- dossiers de cet essai lui posent la série d'hier (F, A), celle du client prenant C et D, pour que les numéros qu'il
    -- éprouve restent ceux d'hier (la série de qui valide s'éprouve dans numerotationContinue.sql). Sans la migration, rien.
    array['jeu4', 'A9a : la série d''hier au cabinet (5)', 'postgres', $q$do $a9a$
      declare d uuid; m record;
      begin
        if to_regprocedure('public.fixer_modele_numerotation(uuid, text, text, text, boolean, integer, integer)') is null then
          return;
        end if;
        execute 'set local role authenticated';
        perform set_config('request.jwt.claims', '{"sub":"bd6bd047-0ef0-4c9d-a319-1b642aaf2162","role":"authenticated"}', true);
        for d in select x.id from public.dossiers x
                  where x.id::text like 'ca155e00-0000-4000-%'
                    and not exists (select 1 from public.modeles_numerotation y where y.dossier_id = x.id)
                  order by x.id loop
          for m in select * from (values (1, 'facture', 'client', 'C{AAAA}-{N:4}'), (2, 'avoir', 'client', 'D{AAAA}-{N:4}'),
                                         (3, 'facture', 'mandataire', 'F{AAAA}-{N:4}'), (4, 'avoir', 'mandataire', 'A{AAAA}-{N:4}')) as v(rang, nature, emetteur, modele)
                   order by v.rang loop
            perform public.fixer_modele_numerotation(d, m.nature, m.emetteur, m.modele, true, 2000);
          end loop;
        end loop;
        execute 'reset role';
        perform set_config('request.jwt.claims', '', true);
      end $a9a$$q$, '', ''],
    -- La part du virement groupé, à part : src/test/essaiCaisse.ts ne la rejoue pas, et met G9 seul hors de son jeu.
    array['jeu4', '232-. la part de GA dans le virement groupé de G9', 'postgres', $q$insert into reglements_groupes (dossier_id, ligne_bancaire_id, piece_id, montant) values ('{G9}', '{MGA}', '{GA}', -60)$q$, '', ''],
    array['fait4', '232a. 2 000 € en caisse le 01/03 dans R9', 'chef', $q$select enregistrer_operation_caisse('{R9}', 'apport', '2026-03-01', 2000, null, null, null, '[{"compte":"530000","sens":"debit","montant":2000},{"compte":"108000","sens":"credit","montant":2000}]')$q$,
      'OK', ''],
    array['fait4', '232a-. … et 500 € dans G9', 'chef', $q$select enregistrer_operation_caisse('{G9}', 'apport', '2026-03-01', 500, null, null, null, '[{"compte":"530000","sens":"debit","montant":500},{"compte":"108000","sens":"credit","montant":500}]')$q$,
      'OK', ''],
    array['controle4', '232b. 39,99 € pour une pièce validée de 40,00 € : le centime qui resterait se refuse, et le montant exact se dit', 'chef', $q$select regler_piece_par_la_caisse('{R9}', '{RA}', '2026-03-03', -39.99)$q$,
      '22023', 'Ce paiement laisserait 0,01 € à régler sur cette pièce : sous l''écart où une pièce se dit réglée, son écriture ne s''équilibrerait pas. Le montant exact qui la règle est une sortie de 40,00 € — ou corrige d''abord le montant de la pièce.'],
    array['controle4', '232c. MUTATION : 40,00 €, au centime, passe', 'chef', $q$select regler_piece_par_la_caisse('{R9}', '{RA}', '2026-03-03', -40)$q$,
      'OK', ''],
    array['controle4', '232d. 39,20 € : 0,80 €, l''écart même (2 % de 40 €), se refuse', 'chef', $q$select regler_piece_par_la_caisse('{R9}', '{RA}', '2026-03-03', -39.2)$q$,
      '22023', 'Ce paiement laisserait 0,80 € à régler sur cette pièce : sous l''écart où une pièce se dit réglée, son écriture ne s''équilibrerait pas. Le montant exact qui la règle est une sortie de 40,00 € — ou corrige d''abord le montant de la pièce.'],
    array['controle4', '232e. MUTATION : 39,19 € : 0,81 €, au-delà de l''écart — un acompte, il passe', 'chef', $q$select regler_piece_par_la_caisse('{R9}', '{RA}', '2026-03-03', -39.19)$q$,
      'OK', ''],
    array['controle4', '232f. la pièce que le relevé paie de 60 € : 39,99 € de plus se refusent, sur TOUS ses paiements', 'chef', $q$select regler_piece_par_la_caisse('{R9}', '{RB}', '2026-03-03', -39.99)$q$,
      '22023', 'Ce paiement laisserait 0,01 € à régler sur cette pièce : sous l''écart où une pièce se dit réglée, son écriture ne s''équilibrerait pas. Le montant exact qui la règle est une sortie de 40,00 € — ou corrige d''abord le montant de la pièce.'],
    array['controle4', '232g. MUTATION : les 40,00 € qui restent passent', 'chef', $q$select regler_piece_par_la_caisse('{R9}', '{RB}', '2026-03-03', -40)$q$,
      'OK', ''],
    array['controle4', '232h. une vente de 25,00 € : 24,90 € reçus se refusent, une entrée exacte se dit', 'chef', $q$select regler_piece_par_la_caisse('{R9}', '{RC}', '2026-03-03', 24.9)$q$,
      '22023', 'Ce paiement laisserait 0,10 € à régler sur cette pièce : sous l''écart où une pièce se dit réglée, son écriture ne s''équilibrerait pas. Le montant exact qui la règle est une entrée de 25,00 € — ou corrige d''abord le montant de la pièce.'],
    array['controle4', '232i. une pièce à valider aussi, son montant se corrigeant d''abord : 999 € pour 1 000 €', 'chef', $q$select regler_piece_par_la_caisse('{R9}', '{RD}', '2026-03-03', -999)$q$,
      '22023', 'Ce paiement laisserait 1,00 € à régler sur cette pièce : sous l''écart où une pièce se dit réglée, son écriture ne s''équilibrerait pas. Le montant exact qui la règle est une sortie de 1000,00 € — ou corrige d''abord le montant de la pièce.'],
    array['controle4', '232j. … 995,00 € : 5 € pile, le plafond de l''écart, se refuse', 'chef', $q$select regler_piece_par_la_caisse('{R9}', '{RD}', '2026-03-03', -995)$q$,
      '22023', 'Ce paiement laisserait 5,00 € à régler sur cette pièce : sous l''écart où une pièce se dit réglée, son écriture ne s''équilibrerait pas. Le montant exact qui la règle est une sortie de 1000,00 € — ou corrige d''abord le montant de la pièce.'],
    array['controle4', '232k. MUTATION : 994,99 €, au-delà des 5 €, passe', 'chef', $q$select regler_piece_par_la_caisse('{R9}', '{RD}', '2026-03-03', -994.99)$q$,
      'OK', ''],
    array['controle4', '232l. payés en trop dans l''écart : 40,01 € pour la pièce à valider de 40 € (sans plafond, son montant étant une lecture)', 'chef', $q$select regler_piece_par_la_caisse('{R9}', '{RG}', '2026-03-03', -40.01)$q$,
      '22023', 'Ce paiement laisserait 0,01 € payés en trop sur cette pièce : sous l''écart où une pièce se dit réglée, son écriture ne s''équilibrerait pas. Le montant exact qui la règle est une sortie de 40,00 € — ou corrige d''abord le montant de la pièce.'],
    array['controle4', '232m. ordre : le plafond d''une pièce validée avant le reste au centime (40,01 € pour RA)', 'chef', $q$select regler_piece_par_la_caisse('{R9}', '{RA}', '2026-03-03', -40.01)$q$,
      '22023', 'Les paiements de cette pièce par la caisse dépasseraient son montant : relis ses paiements.'],
    array['controle4', '232n. ordre : le reste au centime avant la caisse négative (2 999 € pour 3 000 €, 2 000 € en caisse)', 'chef', $q$select regler_piece_par_la_caisse('{R9}', '{RH}', '2026-03-03', -2999)$q$,
      '22023', 'Ce paiement laisserait 1,00 € à régler sur cette pièce : sous l''écart où une pièce se dit réglée, son écriture ne s''équilibrerait pas. Le montant exact qui la règle est une sortie de 3000,00 € — ou corrige d''abord le montant de la pièce.'],
    array['controle4', '232o. MUTATION : une pièce en devise ne se juge pas au centime — son montant en euros n''est qu''un provisoire', 'chef', $q$select regler_piece_par_la_caisse('{R9}', '{RE}', '2026-03-03', -39.99)$q$,
      'OK', ''],
    array['controle49h', '232p. la pièce que le relevé règle déjà : 0,50 € de plus la paieraient en trop, dans l''écart', 'chef', $q$select regler_piece_par_la_caisse('{R9}', '{RF}', '2026-03-03', -0.5)$q$,
      '22023', 'Cette pièce est déjà réglée par ses autres paiements : ce paiement la paierait de 0,50 € en trop, sous l''écart où une pièce se dit réglée, et son écriture ne s''équilibrerait pas.'],
    array['controle49h', '232q. MUTATION : 10 € de plus, au-delà de l''écart, ne se refusent pas ici — la Vue d''ensemble dit la pièce payée en trop', 'chef', $q$select regler_piece_par_la_caisse('{R9}', '{RF}', '2026-03-03', -10)$q$,
      'OK', ''],
    array['controle49', '232p. (la préparée 74) la pièce que le relevé règle déjà ne se paie plus par la caisse, 0,50 € compris', 'chef', $q$select regler_piece_par_la_caisse('{R9}', '{RF}', '2026-03-03', -0.5)$q$,
      '23514', 'Cette pièce est déjà réglée par le relevé (un mouvement rapproché, la part d''un virement groupé ou d''un virement mixte) : un paiement par la caisse la réglerait deux fois. Si ce rapprochement se trompe, annulez-le d''abord.'],
    array['controle49', '232q. (la préparée 74) … ni 10 € : le double paiement refusé avant le calcul du reste', 'chef', $q$select regler_piece_par_la_caisse('{R9}', '{RF}', '2026-03-03', -10)$q$,
      '23514', 'Cette pièce est déjà réglée par le relevé (un mouvement rapproché, la part d''un virement groupé ou d''un virement mixte) : un paiement par la caisse la réglerait deux fois. Si ce rapprochement se trompe, annulez-le d''abord.'],
    array['controle4', '232r. MUTATION : un mouvement remis à traiter ne paie plus : 39,99 € pour RB passent, un acompte', 'chef', $q$update lignes_bancaires set statut = 'non_rapprochee', piece_id = null where id = '{MRB}';
      select regler_piece_par_la_caisse('{R9}', '{RB}', '2026-03-03', -39.99)$q$,
      'OK', ''],
    array['fait4', '232s. les 40,00 € qui restent de RB, payés par la caisse le 04/03', 'chef', $q$select regler_piece_par_la_caisse('{R9}', '{RB}', '2026-03-04', -40)$q$,
      'OK', ''],
    array['capture4', 'le paiement de RB', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{R9}' and o.genre = 'paiement' and o.date = '2026-03-04'$q$, 'PRB', ''],
    array['controle4', '232t. réglée par la banque et la caisse : 0,30 € de plus la paieraient en trop', 'chef', $q$select regler_piece_par_la_caisse('{R9}', '{RB}', '2026-03-05', -0.3)$q$,
      '22023', 'Cette pièce est déjà réglée par ses autres paiements : ce paiement la paierait de 0,30 € en trop, sous l''écart où une pièce se dit réglée, et son écriture ne s''équilibrerait pas.'],
    array['controle4', '232u. un paiement retiré ne compte plus : 39,99 € à sa place se refusent', 'chef', $q$select retirer_operation_caisse('{R9}', '{PRB}');
      select regler_piece_par_la_caisse('{R9}', '{RB}', '2026-03-05', -39.99)$q$,
      '22023', 'Ce paiement laisserait 0,01 € à régler sur cette pièce : sous l''écart où une pièce se dit réglée, son écriture ne s''équilibrerait pas. Le montant exact qui la règle est une sortie de 40,00 € — ou corrige d''abord le montant de la pièce.'],
    array['controle4', '232v. la part d''un virement groupé compte : 39,99 € de plus pour GA se refusent', 'chef', $q$select regler_piece_par_la_caisse('{G9}', '{GA}', '2026-03-03', -39.99)$q$,
      '22023', 'Ce paiement laisserait 0,01 € à régler sur cette pièce : sous l''écart où une pièce se dit réglée, son écriture ne s''équilibrerait pas. Le montant exact qui la règle est une sortie de 40,00 € — ou corrige d''abord le montant de la pièce.'],
    array['controle4', '232w. MUTATION : un mouvement qui ne règle plus en groupe ne paie plus par ses parts : 39,99 € passent', 'chef', $q$update lignes_bancaires set reglement_groupe = false where id = '{MGA}';
      select regler_piece_par_la_caisse('{G9}', '{GA}', '2026-03-03', -39.99)$q$,
      'OK', ''],

    -- 230 et 231. Ce que le catalogue dit.
    array['valeur4', '230. les trois fonctions neuves : aux droits du propriétaire, leur chemin fixé ; le paiement exécutable par un compte connecté, ni par l''anonyme ; les deux gardes, par personne', 'postgres', $q$select string_agg(proname || ':' || prosecdef || ':' || provolatile::text || ':' || coalesce(array_to_string(proconfig, ','), '-') || ':' || has_function_privilege('anon', oid, 'execute') || ':' || has_function_privilege('authenticated', oid, 'execute'), ',' order by proname collate "C") from pg_proc
      where pronamespace = 'public'::regnamespace and proname in ('regler_piece_par_la_caisse', 'garder_piece_payee_par_la_caisse', 'garder_caisse_depuis_l_ouverture')$q$, '',
      'garder_caisse_depuis_l_ouverture:true:v:search_path=public:false:false,garder_piece_payee_par_la_caisse:true:v:search_path=public:false:false,regler_piece_par_la_caisse:true:v:search_path=public:false:true'],
    array['valeur4', '230b. … PUBLIC n''exécute pas le paiement', 'postgres', $q$select count(*)::text from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
      where p.oid = to_regprocedure('public.regler_piece_par_la_caisse(uuid, uuid, date, numeric)') and a.grantee = 0$q$, '', '0'],
    array['valeur4', '230c. leurs déclencheurs : avant la ligne du relevé qui arrive sous la racine 53, avant la pièce dont le dossier, le type ou la désignation change', 'postgres', $q$select string_agg(pg_get_triggerdef(t.oid), ' | ' order by t.tgname) from pg_trigger t where t.tgname in ('pieces_payees_par_la_caisse', 'lignes_bancaires_sur_la_caisse_depuis_l_ouverture')$q$, '',
      'CREATE TRIGGER lignes_bancaires_sur_la_caisse_depuis_l_ouverture BEFORE INSERT OR UPDATE OF compte_bilan, date, dossier_id ON public.lignes_bancaires FOR EACH ROW WHEN (("left"(new.compte_bilan, 2) = ''53''::text)) EXECUTE FUNCTION garder_caisse_depuis_l_ouverture() | CREATE TRIGGER pieces_payees_par_la_caisse BEFORE UPDATE OF dossier_id, type_piece, facture_id ON public.pieces FOR EACH ROW WHEN (((old.dossier_id IS DISTINCT FROM new.dossier_id) OR (old.type_piece IS DISTINCT FROM new.type_piece) OR (old.facture_id IS DISTINCT FROM new.facture_id))) EXECUTE FUNCTION garder_piece_payee_par_la_caisse()'],
    -- Hors des gardes des citations (CATDOS-Q1 et CATDOS2-Q1, préparées : `…_tient_sa_citation_…`, `…_vers_un_autre_dossier`),
    -- qui se nomment pour tirer après elle — tenues par leurs gardes de fin et par citationsEntreDossiers.sql.
    array['valeur4', '230d. la garde de l''ouverture est la dernière des gardes de la ligne du relevé, par son nom (hors des gardes des citations, et de celle de la date d''un mouvement écrit (61), qui la suivent)', 'postgres', $q$select (array_agg(t.tgname order by t.tgname desc))[1] from pg_trigger t where t.tgrelid = 'public.lignes_bancaires'::regclass and not t.tgisinternal and (t.tgtype & 2) = 2
      and not (t.tgname like 'lignes_bancaires_tient_sa_citation_%' and t.tgfoid in (to_regprocedure('public.garder_citation_dans_son_dossier()'), to_regprocedure('public.garder_citation_entre_dossiers()')))
      and not (t.tgname = 'lignes_bancaires_vers_un_autre_dossier' and t.tgfoid = to_regprocedure('public.garder_dossier_d_un_objet_cite_entre_dossiers()'))
      and not (t.tgname = 'lignes_bancaires_une_fois_ecrites_gardent_date_et_montant' and t.tgfoid = to_regprocedure('public.garder_date_et_montant_d_un_mouvement_ecrit()'))$q$, '',
      'lignes_bancaires_sur_la_caisse_depuis_l_ouverture'],
    array['valeur4', '231. aucune autre fonction ne dit les refus neufs ; aucune n''écrit une ligne du brouillon pour un paiement', 'postgres', $q$select string_agg(p.proname, ',' order by p.proname collate "C") from pg_proc p where p.pronamespace = 'public'::regnamespace
      and (p.prosrc like '%précède l''''ouverture du dossier, le % : il est déjà%' or p.prosrc like '%La contrepartie d''''un paiement par la caisse%' or p.prosrc like '%Cette pièce est payée par la caisse%' or p.prosrc like '%paiement en espèces d''''une pièce de vente%')$q$, '',
      'enregistrer_operation_caisse,garder_caisse_depuis_l_ouverture,garder_ecriture_de_caisse,garder_piece_payee_par_la_caisse'],


    -- ══ 240 à 267. Le droit « Caisse » du client et sa saisie (étape C10 ; la migration `caisse_du_client`) ══════════
    -- Huit dossiers jetables (préfixe `ca155e00-0000-4000-800c`) : X10 exonéré, F10 en franchise, R10 redevable, Z10 où
    -- l'accès du client ne porte pas la case, N10 sans nature fixée, B10 basculé, V10 dont 2025 est validé, W10 dont la nature
    -- a perdu son compte de produit ; l'accès du client d'essai à chacun ; deux pièces de X10.
    array['jeu5', '240. les dossiers de l''étape C10', 'postgres', $q$insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, statut_tva, ventes_par_les_factures) values
      ('{X10}', 'ESSAI CAISSE X10', '{CAB}', 'tresorerie', '455000', 'exonere', false), ('{F10}', 'ESSAI CAISSE F10', '{CAB}', 'tresorerie', '455000', 'franchise', false),
      ('{R10}', 'ESSAI CAISSE R10', '{CAB}', 'tresorerie', '455000', 'redevable', false), ('{Z10}', 'ESSAI CAISSE Z10', '{CAB}', 'tresorerie', '455000', 'exonere', false),
      ('{N10}', 'ESSAI CAISSE N10', '{CAB}', 'tresorerie', '455000', 'exonere', false), ('{B10}', 'ESSAI CAISSE B10', '{CAB}', 'tresorerie', '455000', null, true),
      ('{V10}', 'ESSAI CAISSE V10', '{CAB}', 'tresorerie', '455000', 'exonere', false), ('{W10}', 'ESSAI CAISSE W10', '{CAB}', 'tresorerie', '455000', 'exonere', false)$q$, '', ''],
    -- La numérotation qui continue (étape A9a, préparée) : le cabinet valide dans la série de son mandataire (M, MA) ; les
    -- dossiers de cet essai lui posent la série d'hier (F, A), celle du client prenant C et D, pour que les numéros qu'il
    -- éprouve restent ceux d'hier (la série de qui valide s'éprouve dans numerotationContinue.sql). Sans la migration, rien.
    array['jeu5', 'A9a : la série d''hier au cabinet (6)', 'postgres', $q$do $a9a$
      declare d uuid; m record;
      begin
        if to_regprocedure('public.fixer_modele_numerotation(uuid, text, text, text, boolean, integer, integer)') is null then
          return;
        end if;
        execute 'set local role authenticated';
        perform set_config('request.jwt.claims', '{"sub":"bd6bd047-0ef0-4c9d-a319-1b642aaf2162","role":"authenticated"}', true);
        for d in select x.id from public.dossiers x
                  where x.id::text like 'ca155e00-0000-4000-%'
                    and not exists (select 1 from public.modeles_numerotation y where y.dossier_id = x.id)
                  order by x.id loop
          for m in select * from (values (1, 'facture', 'client', 'C{AAAA}-{N:4}'), (2, 'avoir', 'client', 'D{AAAA}-{N:4}'),
                                         (3, 'facture', 'mandataire', 'F{AAAA}-{N:4}'), (4, 'avoir', 'mandataire', 'A{AAAA}-{N:4}')) as v(rang, nature, emetteur, modele)
                   order by v.rang loop
            perform public.fixer_modele_numerotation(d, m.nature, m.emetteur, m.modele, true, 2000);
          end loop;
        end loop;
        execute 'reset role';
        perform set_config('request.jwt.claims', '', true);
      end $a9a$$q$, '', ''],
    array['jeu5', '240b. leurs catégories', 'postgres', $q$insert into categories (id, dossier_id, code, libelle, compte_comptable, poste_2035) values
      ('{KX10}', '{X10}', 'essai_hon', 'Honoraires', '706000', 'AA'), ('{KX10C}', '{X10}', 'essai_fou', 'Fournitures', '606400', null),
      ('{KF10}', '{F10}', 'essai_hon', 'Honoraires', '706000', 'AA'), ('{KZ10}', '{Z10}', 'essai_hon', 'Honoraires', '706000', 'AA'),
      ('{KR10}', '{R10}', 'essai_hon', 'Honoraires', '706000', 'AA'), ('{KB10}', '{B10}', 'essai_hon', 'Honoraires', '706000', 'AA'),
      ('{KV10}', '{V10}', 'essai_hon', 'Honoraires', '706000', 'AA'), ('{KW10}', '{W10}', 'essai_hon', 'Honoraires', '706000', 'AA')$q$, '', ''],
    array['jeu5', '240c. la nature des recettes du client, fixée sur tous, N10 excepté', 'postgres', $q$update dossiers set categorie_recettes_client = '{KX10}' where id = '{X10}';
      update dossiers set categorie_recettes_client = '{KF10}' where id = '{F10}'; update dossiers set categorie_recettes_client = '{KZ10}' where id = '{Z10}';
      update dossiers set categorie_recettes_client = '{KR10}' where id = '{R10}'; update dossiers set categorie_recettes_client = '{KB10}' where id = '{B10}';
      update dossiers set categorie_recettes_client = '{KV10}' where id = '{V10}'; update dossiers set categorie_recettes_client = '{KW10}' where id = '{W10}'$q$, '', ''],
    array['jeu5', '240d. la catégorie fixée de W10 perd son compte de produit (une catégorie se change après coup)', 'postgres', $q$update categories set compte_comptable = '606400' where id = '{KW10}'$q$, '', ''],
    array['fait5', '240e. une facture source de B10, validée, et ses espèces du 10/03', 'chef', $q$select enregistrer_facture('{B10}', null, {FACTURE});
      select enregistrer_encaissement('{B10}', f.id, '2026-03-10', 30, 'especes', null, '[{"taux":20,"montant":30}]') from factures_emises f where f.dossier_id = '{B10}'$q$, 'OK', ''],
    array['capture5', '240f. les espèces de B10', 'postgres', $q$select e.id::text from encaissements_factures e where e.dossier_id = '{B10}'$q$, 'E10', ''],
    array['jeu5', '240g. B10 se dit ensuite exonéré : son statut entre dans l''ensemble exclu, rien ne s''y refuse', 'postgres', $q$update dossiers set statut_tva = 'exonere' where id = '{B10}'$q$, '', ''],
    array['jeu5', '240h. les accès du client d''essai : la case « Caisse » sur X10, F10, N10, B10, V10 et W10 ; sans elle sur Z10', 'postgres', $q$do $b6a$ begin
        -- B6a (préparée) : « Banque », « Caisse » et « Achats » supposent « Dossier » (23514) ; sous la migration,
        -- les accès d'essai la portent aussi, ce qui ne change rien à ce que l'essai juge. Sans elle, comme hier.
        if exists (select from pg_attribute where attrelid = 'public.memberships'::regclass and attname = 'droit_dossier' and not attisdropped) then
          insert into memberships (id, user_id, dossier_id, role, email, droit_caisse, droit_dossier) values
      ('{AX10}', '{CLIENT}', '{X10}', 'client', 'essai-caisse@example.test', true, true), ('{AF10}', '{CLIENT}', '{F10}', 'client', 'essai-caisse@example.test', true, true),
      ('{AN10}', '{CLIENT}', '{N10}', 'client', 'essai-caisse@example.test', true, true), ('{AB10}', '{CLIENT}', '{B10}', 'client', 'essai-caisse@example.test', true, true),
      ('{AV10}', '{CLIENT}', '{V10}', 'client', 'essai-caisse@example.test', true, true), ('{AW10}', '{CLIENT}', '{W10}', 'client', 'essai-caisse@example.test', true, true),
      ('{AZ10}', '{CLIENT}', '{Z10}', 'client', 'essai-caisse@example.test', false, true);
        else
          insert into memberships (id, user_id, dossier_id, role, email, droit_caisse) values
      ('{AX10}', '{CLIENT}', '{X10}', 'client', 'essai-caisse@example.test', true), ('{AF10}', '{CLIENT}', '{F10}', 'client', 'essai-caisse@example.test', true),
      ('{AN10}', '{CLIENT}', '{N10}', 'client', 'essai-caisse@example.test', true), ('{AB10}', '{CLIENT}', '{B10}', 'client', 'essai-caisse@example.test', true),
      ('{AV10}', '{CLIENT}', '{V10}', 'client', 'essai-caisse@example.test', true), ('{AW10}', '{CLIENT}', '{W10}', 'client', 'essai-caisse@example.test', true),
      ('{AZ10}', '{CLIENT}', '{Z10}', 'client', 'essai-caisse@example.test', false);
        end if;
      end $b6a$;$q$, '', ''],
    array['fait5', '240i. … et sur R10, redevable, la case réinsérée par la restauration (le super-administrateur) : un état que les gardes refusent ailleurs', 'chef', $q$insert into memberships (id, user_id, dossier_id, role, email, droit_caisse) values ('{AR10}', '{CLIENT}', '{R10}', 'client', 'essai-caisse@example.test', true)$q$, 'OK', ''],
    array['fait5', '240j. un apport du chef dans Z10, le 02/03', 'chef', $q$select enregistrer_operation_caisse('{Z10}', 'apport', '2026-03-02', 10, null, null, null, '[{"compte":"530000","sens":"debit","montant":10},{"compte":"108000","sens":"credit","montant":10}]')$q$, 'OK', ''],

    -- 241 à 251. La saisie du client.
    array['fait5', '241. le client, la case sur X10 (exonéré), y apporte 100 € le 02/03 — ni catégorie, ni écriture', 'client', $q$select enregistrer_operation_caisse('{X10}', 'apport', '2026-03-02', 100, null, null, null, null)$q$, 'OK', ''],
    array['capture5', '241b. son apport', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{X10}' and o.genre = 'apport'$q$, 'OX10A', ''],
    array['valeur5', '241c. … son origine, son auteur, et l''écriture que la base a composée', 'postgres', $q$select o.origine || ':' || (o.cree_par = '{CLIENT}')::text || ' | ' || (select string_agg(b.compte || ':' || b.sens || ':' || b.montant || ':' || b.libelle, ',' order by b.compte) from ecritures_brouillon b where b.operation_caisse_id = o.id) from operations_caisse o where o.id = '{OX10A}'$q$, '',
      'client:true | 108000:credit:100.00:Apport en caisse de l''exploitant,530000:debit:100.00:Apport en caisse de l''exploitant'],
    array['fait5', '242. … ses recettes du 03/03, 85 € : la nature que le cabinet a fixée, l''écriture de la base', 'client', $q$select enregistrer_operation_caisse('{X10}', 'recette', '2026-03-03', 85, null, null, '{}', null)$q$, 'OK', ''],
    array['capture5', '242b. sa recette', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{X10}' and o.genre = 'recette'$q$, 'OX10R', ''],
    array['valeur5', '242c. … sa catégorie, son origine, sans taux, et son écriture', 'postgres', $q$select (o.categorie_id = '{KX10}')::text || ':' || o.origine || ':' || coalesce(o.taux_tva::text, '-') || ' | ' || (select string_agg(b.compte || ':' || b.sens || ':' || b.montant || ':' || b.libelle, ',' order by b.compte) from ecritures_brouillon b where b.operation_caisse_id = o.id) from operations_caisse o where o.id = '{OX10R}'$q$, '',
      'true:client:- | 530000:debit:85.00:Recettes en espèces du 03/03/2026 — Honoraires,706000:credit:85.00:Recettes en espèces du 03/03/2026 — Honoraires'],
    array['controle5', '243. une recette du client qui choisit sa nature', 'client', $q$select enregistrer_operation_caisse('{X10}', 'recette', '2026-03-04', 10, '{KX10}', null, '{}', null)$q$,
      '22023', 'La nature de tes recettes en espèces est celle que ton cabinet a fixée pour ton dossier : ta saisie n''en choisit pas.'],
    array['controle5', '243b. ordre : le montant avant la nature', 'client', $q$select enregistrer_operation_caisse('{X10}', 'recette', '2026-03-04', 0, '{KX10}', null, '{}', null)$q$,
      '22023', 'Une opération de caisse de zéro euro n''a rien à écrire.'],
    array['controle5', '244. une recette du client qui envoie une écriture', 'client', $q$select enregistrer_operation_caisse('{X10}', 'recette', '2026-03-04', 10, null, null, '{}', '[{"compte":"530000","sens":"debit","montant":10},{"compte":"706000","sens":"credit","montant":10}]')$q$,
      '22023', 'Une saisie depuis ton espace n''envoie pas d''écriture : la base compose la sienne.'],
    array['controle5', '244b. … un apport qui envoie une écriture vide', 'client', $q$select enregistrer_operation_caisse('{X10}', 'apport', '2026-03-04', 10, null, null, null, '[]')$q$,
      '22023', 'Une saisie depuis ton espace n''envoie pas d''écriture : la base compose la sienne.'],
    array['controle5', '244c. … une écriture JSON nulle vaut une écriture absente', 'client', $q$select enregistrer_operation_caisse('{X10}', 'apport', '2026-03-04', 10, null, null, null, 'null'::jsonb)$q$, 'OK', ''],
    array['controle5', '244d. ordre : l''ensemble du jour avant l''écriture envoyée', 'client', $q$select enregistrer_operation_caisse('{X10}', 'recette', '2026-03-04', 10, null, null, null, '[]')$q$,
      '22023', 'La saisie d''une recette dit les encaissements en espèces de factures de son jour qu''elle a lus : une liste d''identifiants, vide s''il n''y en a aucun.'],
    array['controle5', '245. une recette sur N10, dont le cabinet n''a pas fixé la nature', 'client', $q$select enregistrer_operation_caisse('{N10}', 'recette', '2026-03-04', 10, null, null, '{}', null)$q$,
      '22023', 'Ton cabinet n''a pas fixé la nature de tes recettes en espèces : demande-lui de la poser.'],
    array['controle5', '245b. … un apport y passe : la nature ne regarde qu''une recette', 'client', $q$select enregistrer_operation_caisse('{N10}', 'apport', '2026-03-04', 10, null, null, null, null)$q$, 'OK', ''],
    array['controle5', '246. une recette sur W10, dont la nature fixée a perdu son compte de produit', 'client', $q$select enregistrer_operation_caisse('{W10}', 'recette', '2026-03-04', 10, null, null, '{}', null)$q$,
      '22023', 'La nature que ton cabinet a fixée pour tes recettes en espèces n''est plus une catégorie de produit de ton dossier : demande-lui de la corriger.'],
    array['controle5', '247. une recette du client qui porte un taux, sur un dossier exonéré', 'client', $q$select enregistrer_operation_caisse('{X10}', 'recette', '2026-03-04', 10, null, 20, '{}', null)$q$,
      '22023', 'Un taux de TVA ne s''applique qu''à une recette d''un dossier assujetti.'],
    array['fait5', '248. sur F10, en franchise en base : ses recettes du 03/03, 30 €, sans taux', 'client', $q$select enregistrer_operation_caisse('{F10}', 'recette', '2026-03-03', 30, null, null, '{}', null)$q$, 'OK', ''],
    array['controle5', '249. sur Z10, son accès sans la case', 'client', $q$select enregistrer_operation_caisse('{Z10}', 'apport', '2026-03-04', 10, null, null, null, null)$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle5', '250. sur R10, la case restaurée sur un dossier redevable : le refus défensif, avant toute lecture', 'client', $q$select enregistrer_operation_caisse('{R10}', 'recette', '2026-03-04', 0, null, null, null, null)$q$,
      '23514', 'La saisie des espèces depuis ton espace suppose un dossier exonéré de TVA ou en franchise en base : ton cabinet tient ta caisse.'],
    array['controle5', '250b. … le paiement d''une pièce sous le même refus', 'client', $q$select regler_piece_par_la_caisse('{R10}', '{QX10}', '2026-03-05', -1)$q$,
      '23514', 'La saisie des espèces depuis ton espace suppose un dossier exonéré de TVA ou en franchise en base : ton cabinet tient ta caisse.'],
    array['controle5', '251. l''ensemble du jour sur B10 : la recette du client qui oublie les espèces de la facture du 10/03, sans le numéro', 'client', $q$select enregistrer_operation_caisse('{B10}', 'recette', '2026-03-10', 50, null, null, '{}', null)$q$,
      '22023', 'Des espèces d''une facture de ce jour ont été enregistrées depuis ta lecture : relis ta caisse.'],
    array['controle5', '251b. … celle du chef, sous le numéro, comme hier', 'chef', $q$select enregistrer_operation_caisse('{B10}', 'recette', '2026-03-10', 50, '{KB10}', null, '{}', '[]')$q$,
      '22023', 'Un encaissement en espèces de la facture % du même jour a été enregistré depuis ta lecture : relis la caisse.'],
    array['controle5', '251c. … la recette du client du 11/03 qui compte les espèces du 10/03, sans le numéro', 'client', $q$select enregistrer_operation_caisse('{B10}', 'recette', '2026-03-11', 50, null, null, array['{E10}']::uuid[], null)$q$,
      '22023', 'Des espèces d''une facture que ta lecture comptait ne sont pas dans la caisse de ce jour : relis ta caisse.'],
    array['controle5', '251d. … celle du 10/03 qui les compte : acceptée', 'client', $q$select enregistrer_operation_caisse('{B10}', 'recette', '2026-03-10', 50, null, null, array['{E10}']::uuid[], null)$q$, 'OK', ''],

    -- 252 à 254. Le paiement d'une pièce par le client (CAISSE2-Q4, (A)).
    array['jeu5', '252. deux pièces de X10 : un achat de 40 € et une vente de 25 €', 'postgres', $q$insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, montant_ttc, devise) values
      ('{QX10}', '{X10}', '{X10}/essai-caisse-x10a.pdf', 'essai-caisse-x10a.pdf', 'achat', 'a_valider', 40, 'EUR'),
      ('{QXV10}', '{X10}', '{X10}/essai-caisse-x10v.pdf', 'essai-caisse-x10v.pdf', 'vente', 'a_valider', 25, 'EUR')$q$, '', ''],
    array['fait5', '252b. le client paie l''achat par sa caisse le 05/03, 20 €', 'client', $q$select regler_piece_par_la_caisse('{X10}', '{QX10}', '2026-03-05', -20)$q$, 'OK', ''],
    array['valeur5', '252c. … le paiement, son origine et son auteur ; aucune ligne du brouillon', 'postgres', $q$select string_agg(o.genre || ':' || o.montant || ':' || o.origine || ':' || (o.cree_par = '{CLIENT}')::text || ':' || (select count(*) from ecritures_brouillon b where b.operation_caisse_id = o.id), ',') from operations_caisse o where o.dossier_id = '{X10}' and o.genre = 'paiement'$q$, '',
      'paiement:-20:client:true:0'],
    array['controle5', '253. … un paiement qui laisserait un centime : les mots du client, sans montant', 'client', $q$select regler_piece_par_la_caisse('{X10}', '{QX10}', '2026-03-05', -19.99)$q$,
      '22023', 'Ce paiement ne règle pas exactement cette pièce : à quelques centimes près, son écriture ne s''équilibrerait pas. Vérifie le montant de tes espèces, ou demande à ton cabinet.'],
    array['fait5', '254. le client encaisse la vente en espèces le 07/03, 25 €', 'client', $q$select regler_piece_par_la_caisse('{X10}', '{QXV10}', '2026-03-07', 25)$q$, 'OK', ''],
    array['controle5', '254b. … sa recette du 07/03 qui l''oublie : le paiement d''une pièce de vente du même jour', 'client', $q$select enregistrer_operation_caisse('{X10}', 'recette', '2026-03-07', 60, null, null, '{}', null)$q$,
      '22023', 'Un paiement en espèces d''une pièce de vente du même jour a été enregistré depuis ta lecture : relis la caisse.'],
    -- 290 à 290e. CAISSE-NUM (A), la préparée 49 : le numéro d'une facture ne se dit qu'à qui la lit. B10 a basculé, se dit
    -- exonéré, et l'accès du client d'essai y porte « Caisse » sans « Ventes ».
    array['fait5', '290. l''exemplaire de la facture source de B10, réinséré par le super-administrateur', 'chef', $q$insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, montant_ttc, facture_id)
      select '{QXB10}', '{B10}', '{B10}/essai-qxb10.pdf', 'essai-qxb10.pdf', 'vente', 'a_valider', 1200, f.id from factures_emises f where f.dossier_id = '{B10}'$q$, 'OK', ''],
    array['controle57h', '290b. le client sans « Ventes » le paie en espèces : le refus, sous le numéro de la facture (hier)', 'client', $q$select regler_piece_par_la_caisse('{B10}', '{QXB10}', '2026-03-12', 10)$q$,
      '22023', 'Cette pièce est l''exemplaire de la facture F2026-%, qui compte sa vente : enregistre l''encaissement en espèces de la facture.'],
    array['controle57', '290b. le client sans « Ventes » le paie en espèces : le refus, sans le numéro de la facture, son cabinet pour remède', 'client', $q$select regler_piece_par_la_caisse('{B10}', '{QXB10}', '2026-03-12', 10)$q$,
      '22023', 'Cette pièce est l''exemplaire d''une facture, qui compte sa vente : son encaissement en espèces s''enregistre sur la facture, par ton cabinet.'],
    array['controle57', '290c. ordre : ce refus avant la date, toujours sans le numéro', 'client', $q$select regler_piece_par_la_caisse('{B10}', '{QXB10}', null, null)$q$,
      '22023', 'Cette pièce est l''exemplaire d''une facture, qui compte sa vente : son encaissement en espèces s''enregistre sur la facture, par ton cabinet.'],
    array['controle57', '290d. le chef : sous le numéro, comme hier', 'chef', $q$select regler_piece_par_la_caisse('{B10}', '{QXB10}', '2026-03-12', 10)$q$,
      '22023', 'Cette pièce est l''exemplaire de la facture F2026-%, qui compte sa vente : enregistre l''encaissement en espèces de la facture.'],
    array['controle57', '290e. le même client muni de « Ventes », le temps du contrôle : sous le numéro, comme hier', 'postgres', $q$do $v$ begin
        update memberships set droit_ventes = true where id = '{AB10}';
        execute 'set local role authenticated';
        perform set_config('request.jwt.claims', json_build_object('sub', '{CLIENT}', 'role', 'authenticated')::text, true);
        perform regler_piece_par_la_caisse('{B10}', '{QXB10}', '2026-03-12', 10);
      end $v$$q$,
      '22023', 'Cette pièce est l''exemplaire de la facture F2026-%, qui compte sa vente : enregistre l''encaissement en espèces de la facture.'],

    -- 255 à 260. Ce que le client corrige : ses propres opérations seulement, par retrait ou remplacement.
    array['fait5', '255. le chef apporte 50 € dans X10 le 02/03', 'chef', $q$select enregistrer_operation_caisse('{X10}', 'apport', '2026-03-02', 50, null, null, null, '[{"compte":"530000","sens":"debit","montant":50},{"compte":"108000","sens":"credit","montant":50}]')$q$, 'OK', ''],
    array['capture5', '255b. l''apport du chef', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{X10}' and o.genre = 'apport' and o.origine = 'cabinet'$q$, 'OX10C', ''],
    array['controle5', '256. le client ne retire pas l''apport du chef', 'client', $q$select retirer_operation_caisse('{X10}', '{OX10C}')$q$,
      '42501', 'Cette opération a été saisie par ton cabinet : demande-lui de la corriger.'],
    array['controle5', '256b. … ni ne le remplace', 'client', $q$select remplacer_operation_caisse('{X10}', '{OX10C}', 'apport', '2026-03-02', 40, null, null, null, null)$q$,
      '42501', 'Cette opération a été saisie par ton cabinet : demande-lui de la corriger.'],
    array['fait5', '256c. une opération d''un autre accès à X10, réinsérée par la restauration (le super-administrateur, son instant de création d''avant)', 'chef', $q$insert into operations_caisse (id, dossier_id, genre, date, montant, origine, cree_le, cree_par) values ('{OX10Y}', '{X10}', 'apport', '2026-03-02', 5, 'client', '2026-01-15 10:00+01', '{AUTRE10}')$q$, 'OK', ''],
    array['controle5', '256d. le client ne retire pas l''opération d''un autre accès', 'client', $q$select retirer_operation_caisse('{X10}', '{OX10Y}')$q$,
      '42501', 'Cette opération a été saisie depuis un autre accès à ce dossier : demande à ton cabinet de la corriger.'],
    array['fait5', '257. le client remplace sa recette du 03/03 : 90 € au lieu de 85 €', 'client', $q$select remplacer_operation_caisse('{X10}', '{OX10R}', 'recette', '2026-03-03', 90, null, null, '{}', null)$q$, 'OK', ''],
    array['valeur5', '257b. … l''ancienne retirée, la nouvelle à sa place : son montant, son origine, sa nature, son écriture', 'postgres', $q$select (select (o.retire_le is not null)::text from operations_caisse o where o.id = '{OX10R}') || ' | ' || string_agg(o.montant || ':' || o.origine || ':' || (o.categorie_id = '{KX10}')::text || ':' || (select string_agg(b.compte || '/' || b.sens || '/' || b.montant, ',' order by b.compte) from ecritures_brouillon b where b.operation_caisse_id = o.id), ',') from operations_caisse o where o.remplace_id = '{OX10R}'$q$, '',
      'true | 90:client:true:530000/debit/90.00,706000/credit/90.00'],
    array['fait5', '258. le client retire son apport du 02/03', 'client', $q$select retirer_operation_caisse('{X10}', '{OX10A}')$q$, 'OK', ''],
    array['controle5', '259. la saisie d''un mois du client : une recette et un prélèvement, sans catégorie ni écriture', 'client', $q$select enregistrer_operations_de_caisse('{X10}', '[{"genre":"recette","date":"2026-03-08","montant":12,"encaissements_du_jour":[]},{"genre":"prelevement","date":"2026-03-09","montant":5}]')$q$, 'OK', ''],
    array['controle5', '259b. … une opération du mois qui choisit sa nature', 'client', $q$select enregistrer_operations_de_caisse('{X10}', '[{"genre":"recette","date":"2026-03-08","montant":12,"categorie_id":"{KX10}","encaissements_du_jour":[]}]')$q$,
      '22023', 'Opération n° 1, du 08/03/2026 : La nature de tes recettes en espèces est celle que ton cabinet a fixée pour ton dossier : ta saisie n''en choisit pas.'],
    array['controle5', '260. un prélèvement du client qui viderait sa caisse', 'client', $q$select enregistrer_operation_caisse('{X10}', 'prelevement', '2026-03-03', 500, null, null, null, null)$q$,
      '23514', 'Ce prélèvement de 500,00 € rendrait la caisse négative le 03/03/2026 (%) : saisis d''abord les recettes en espèces qui le précèdent.'],

    -- 261 à 265. Ce que le client lit : la policy, et caisse_du_client.
    array['jeu5', '261. un retrait au distributeur de X10, le 06/03, 60 €', 'postgres', $q$insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut) values ('{MX10}', '{X10}', '2026-03-06', 'ESSAI RETRAIT DAB X10', -60, 'non_rapprochee')$q$, '', ''],
    array['fait5', '261b. … classé pour la caisse par le chef', 'chef', $q$update lignes_bancaires set compte_bilan = '530000', statut = 'rapprochee' where id = '{MX10}'$q$, 'OK', ''],
    array['valeur5', '262. le client lit toute la caisse de X10 : ses opérations, celles du chef, celle de l''autre accès et les retirées', 'client', $q$select count(*)::text || '/' || count(*) filter (where retire_le is not null) || '/' || count(*) filter (where origine = 'cabinet') from operations_caisse where dossier_id = '{X10}'$q$, '',
      '7/2/1'],
    array['valeur5', '262b. … rien de Z10, où son accès ne porte pas la case, ni de T, où il n''en a pas ; aucune ligne du brouillon de X10', 'client', $q$select (select count(*) from operations_caisse where dossier_id in ('{Z10}', '{T}')) || '/' || (select count(*) from ecritures_brouillon where dossier_id = '{X10}')$q$, '',
      '0/0'],
    array['valeur5', '262c. … ce que le chef lit des mêmes (le contrôle positif)', 'chef', $q$select (select count(*) from operations_caisse where dossier_id = '{Z10}') || '/' || (select count(*) from ecritures_brouillon where dossier_id = '{X10}' and operation_caisse_id is not null)$q$, '',
      '1/4'],
    array['valeur5', '263. caisse_du_client : X10, jour par jour, pour le client', 'client', $q$select string_agg(c.jour || ':' || c.report || ':' || c.ouverture || ':' || c.operations || ':' || c.releve || ':' || c.especes_des_factures || ':' || cardinality(c.encaissements_du_jour) || ':' || c.solde || ':' || c.fige, ',' order by c.jour) from caisse_du_client('{X10}', 2026) c$q$, '',
      '2026-03-02:0:0:55:0:0:0:55:false,2026-03-03:0:0:90:0:0:0:145:false,2026-03-05:0:0:-20:0:0:0:125:false,2026-03-06:0:0:0:60.00:0:0:185.00:false,2026-03-07:0:0:25:0:0:1:210.00:false'],
    array['valeur5', '263b. … ce qu''elle ne rend pas : ni le libellé du relevé, ni une pièce, ni un auteur', 'client', $q$select (position('ESSAI' in t) = 0 and position('{QX10}' in t) = 0 and position('{QXV10}' in t) = 0 and position('{CLIENT}' in t) = 0)::text from (select string_agg(c::text, ',') as t from caisse_du_client('{X10}', 2026) c) x$q$, '',
      'true'],
    array['valeur5', '263c. … ses colonnes, exactement', 'postgres', $q$select array_to_string(p.proargnames, ',') from pg_proc p where p.oid = to_regprocedure('public.caisse_du_client(uuid, integer)')$q$, '',
      'p_dossier_id,p_annee,jour,report,ouverture,operations,releve,especes_des_factures,encaissements_du_jour,solde,fige'],
    array['valeur5', '263d. B10 : les espèces de la facture du 10/03, et l''identifiant que la recette du jour reconnaît', 'client', $q$select c.especes_des_factures || ':' || (c.encaissements_du_jour = array['{E10}']::uuid[])::text from caisse_du_client('{B10}', 2026) c where c.jour = '2026-03-10'$q$, '',
      '30:true'],
    array['fait5', '264. le chef apporte 100 € dans V10 en juin 2025', 'chef', $q$select enregistrer_operation_caisse('{V10}', 'apport', '2025-06-01', 100, null, null, null, '[{"compte":"530000","sens":"debit","montant":100},{"compte":"108000","sens":"credit","montant":100}]')$q$, 'OK', ''],
    array['jeu5', '264b. l''exercice 2025 de V10, validé', 'postgres', $q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes, nb_ecritures, total_debit, total_credit, empreinte, declaration)
      values ('{V10}', 2025, now(), '{CHEF}', 'tresorerie', 0, 0, 0, 0, repeat('a', 64), '{}')$q$, '', ''],
    array['valeur5', '264c. caisse_du_client : le jour figé de 2025, et le report de 2026', 'client', $q$select (select string_agg(c.jour || ':' || c.solde || ':' || c.fige, ',') from caisse_du_client('{V10}', 2025) c) || ' | ' || (select string_agg(c.jour || ':' || c.report || ':' || c.solde || ':' || c.fige, ',') from caisse_du_client('{V10}', 2026) c)$q$, '',
      '2025-06-01:100:true | 2026-01-01:100:100:false'],
    array['controle5', '264d. le client ne saisit pas dans l''exercice validé', 'client', $q$select enregistrer_operation_caisse('{V10}', 'apport', '2025-12-31', 10, null, null, null, null)$q$,
      '23514', 'L''exercice 2025 est validé : sa caisse ne change plus.'],
    array['controle5', '265. caisse_du_client : le client sur Z10, son accès sans la case', 'client', $q$select caisse_du_client('{Z10}', 2026)$q$, '42501', 'Accès refusé à ce dossier.'],
    array['controle5', '265b. … un compte rattaché à rien', 'inconnu', $q$select caisse_du_client('{X10}', 2026)$q$, '42501', 'Accès refusé à ce dossier.'],
    array['controle5', '265c. … l''anonyme', 'anon', $q$select caisse_du_client('{X10}', 2026)$q$, '42501', 'permission denied for function caisse_du_client'],
    array['controle5', '265d. … l''année', 'client', $q$select caisse_du_client('{X10}', null)$q$, '22023', 'L''année d''une caisse se lit de 2000 à 9999.'],
    array['controle5', '265e. … un dossier qui n''existe pas, sous les mêmes mots, même pour le super-administrateur', 'chef', $q$select caisse_du_client('ca155e00-0000-4000-800c-0000000000fe', 2026)$q$, '42501', 'Accès refusé à ce dossier.'],
    array['valeur5', '265f. … le chef la lit (le contrôle positif)', 'chef', $q$select count(*)::text from caisse_du_client('{X10}', 2026)$q$, '', '5'],

    -- 266. La nature des recettes du client, jugée à l'écriture.
    array['controle5', '266. la nature de X10 : une catégorie de charge du dossier se refuse', 'chef', $q$update dossiers set categorie_recettes_client = '{KX10C}' where id = '{X10}'$q$,
      '23514', 'La nature des recettes en espèces du client est une catégorie de produit (classe 7) de ce dossier, ou commune : celle-ci ne l''est pas.'],
    array['controle5', '266b. … une catégorie de produit d''un autre dossier aussi', 'chef', $q$update dossiers set categorie_recettes_client = '{KF10}' where id = '{X10}'$q$,
      '23514', 'La nature des recettes en espèces du client est une catégorie de produit (classe 7) de ce dossier, ou commune : celle-ci ne l''est pas.'],
    array['controle5', '266c. … une catégorie commune de produit passe', 'chef', $q$update dossiers set categorie_recettes_client = '{KCOM}' where id = '{X10}'$q$, 'OK', ''],
    array['controle5', '266d. … la retirer aussi', 'chef', $q$update dossiers set categorie_recettes_client = null where id = '{X10}'$q$, 'OK', ''],
    array['controle5', '266e. … une catégorie de charge fixée sans session, par le propriétaire, se refuse aussi', 'postgres', $q$update dossiers set categorie_recettes_client = '{KX10C}' where id = '{X10}'$q$,
      '23514', 'La nature des recettes en espèces du client est une catégorie de produit (classe 7) de ce dossier, ou commune : celle-ci ne l''est pas.'],

    -- 268. Le mois du client (C12A-Q1, le 04/11/2026) : « Ma caisse » offre la saisie d'un mois, tout ou rien, par
    -- `enregistrer_operations_de_caisse` — ce que la base en écrit, et à qui elle la refuse. Deux dossiers jetables de plus
    -- (préfixe `ca155e00-0000-4000-800e`) : M10, exonéré, la nature fixée ; EM10, en engagement, la case portée quand même
    -- (la base l'accepte : seul l'écran de l'onglet Accès la refuse, C11-Q2).
    array['jeu5', '268. M10 (exonéré) et EM10 (en engagement), dossiers de C12A-Q1', 'postgres', $q$insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, statut_tva, ventes_par_les_factures) values
      ('{M10}', 'ESSAI CAISSE M10', '{CAB}', 'tresorerie', '455000', 'exonere', false), ('{EM10}', 'ESSAI CAISSE EM10', '{CAB}', 'engagement', '455000', 'exonere', false)$q$, '', ''],
    array['jeu5', '268a. leurs catégories', 'postgres', $q$insert into categories (id, dossier_id, code, libelle, compte_comptable, poste_2035) values
      ('{KM10}', '{M10}', 'essai_hon', 'Honoraires', '706000', 'AA'), ('{KEM10}', '{EM10}', 'essai_hon', 'Honoraires', '706000', 'AA')$q$, '', ''],
    array['jeu5', '268b. la nature des recettes du client, fixée sur les deux', 'postgres', $q$update dossiers set categorie_recettes_client = '{KM10}' where id = '{M10}';
      update dossiers set categorie_recettes_client = '{KEM10}' where id = '{EM10}'$q$, '', ''],
    array['jeu5', '268c. les accès du client d''essai, la case « Caisse » sur les deux', 'postgres', $q$do $b6a$ begin
        -- B6a (préparée) : « Banque », « Caisse » et « Achats » supposent « Dossier » (23514) ; sous la migration,
        -- les accès d'essai la portent aussi, ce qui ne change rien à ce que l'essai juge. Sans elle, comme hier.
        if exists (select from pg_attribute where attrelid = 'public.memberships'::regclass and attname = 'droit_dossier' and not attisdropped) then
          insert into memberships (id, user_id, dossier_id, role, email, droit_caisse, droit_dossier) values
      ('{AM10}', '{CLIENT}', '{M10}', 'client', 'essai-caisse@example.test', true, true), ('{AEM10}', '{CLIENT}', '{EM10}', 'client', 'essai-caisse@example.test', true, true);
        else
          insert into memberships (id, user_id, dossier_id, role, email, droit_caisse) values
      ('{AM10}', '{CLIENT}', '{M10}', 'client', 'essai-caisse@example.test', true), ('{AEM10}', '{CLIENT}', '{EM10}', 'client', 'essai-caisse@example.test', true);
        end if;
      end $b6a$;$q$, '', ''],
    array['controle5', '268d. le mois du client sur M10, qui viderait sa caisse à la fin : refusé, nommé par son jour, rien d''écrit', 'client', $q$select enregistrer_operations_de_caisse('{M10}', '[{"genre":"recette","date":"2026-03-02","montant":30,"encaissements_du_jour":[]},{"genre":"prelevement","date":"2026-03-03","montant":50}]')$q$,
      '23514', 'La caisse serait négative le 03/03/2026 (−20,00 €) : saisis d''abord les recettes en espèces qui précèdent ce jour.'],
    array['controle5', '268e. … une opération du mois qui envoie une écriture : refusée, nommée par son rang et son jour', 'client', $q$select enregistrer_operations_de_caisse('{M10}', '[{"genre":"apport","date":"2026-03-02","montant":50},{"genre":"recette","date":"2026-03-03","montant":10,"encaissements_du_jour":[],"ecritures":[]}]')$q$,
      '22023', 'Opération n° 2, du 03/03/2026 : Une saisie depuis ton espace n''envoie pas d''écriture : la base compose la sienne.'],
    array['fait5', '268f. le client saisit un mois sur M10 : un apport, trois recettes et un prélèvement — ni catégorie, ni taux, ni écriture ; un prélèvement qui précède l''apport dans la saisie', 'client', $q$select enregistrer_operations_de_caisse('{M10}', '[{"genre":"prelevement","date":"2026-03-04","montant":100},{"genre":"apport","date":"2026-03-02","montant":50},{"genre":"recette","date":"2026-03-02","montant":85,"encaissements_du_jour":[]},{"genre":"recette","date":"2026-03-03","montant":40.5,"encaissements_du_jour":[]},{"genre":"recette","date":"2026-03-05","montant":60,"encaissements_du_jour":[]}]')$q$, 'OK', ''],
    array['valeur5', '268g. … ses cinq opérations : leur origine, leur auteur, la nature que le cabinet a fixée, l''écriture que la base a composée', 'postgres', $q$select string_agg(o.date || ':' || o.genre || ':' || o.montant || ':' || o.origine || ':' || (o.cree_par = '{CLIENT}')::text || ':' || coalesce((o.categorie_id = '{KM10}')::text, '-') || ':' || coalesce(o.taux_tva::text, '-') || ' = ' || (select string_agg(b.compte || '/' || b.sens || '/' || b.montant, ',' order by b.compte) from ecritures_brouillon b where b.operation_caisse_id = o.id), ' | ' order by o.date, o.genre, o.montant) from operations_caisse o where o.dossier_id = '{M10}'$q$, '',
      '2026-03-02:apport:50:client:true:-:- = 108000/credit/50.00,530000/debit/50.00 | 2026-03-02:recette:85:client:true:true:- = 530000/debit/85.00,706000/credit/85.00 | 2026-03-03:recette:40.5:client:true:true:- = 530000/debit/40.50,706000/credit/40.50 | 2026-03-04:prelevement:100:client:true:-:- = 108000/debit/100.00,530000/credit/100.00 | 2026-03-05:recette:60:client:true:true:- = 530000/debit/60.00,706000/credit/60.00'],
    array['valeur5', '268h. … et sa caisse jour par jour, telle qu''il la lit (caisse_du_client)', 'client', $q$select string_agg(c.jour || ':' || c.operations || ':' || c.solde, ',' order by c.jour) from caisse_du_client('{M10}', 2026) c$q$, '',
      '2026-03-02:135:135,2026-03-03:40.5:175.5,2026-03-04:-100:75.5,2026-03-05:60:135.5'],
    array['controle5', '268i. le client sur Z10, son accès sans la case : la saisie d''un mois lui est refusée, avant même d''en lire la forme', 'client', $q$select enregistrer_operations_de_caisse('{Z10}', '"pas un tableau"')$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle5', '268j. … et un mois bien formé, de même', 'client', $q$select enregistrer_operations_de_caisse('{Z10}', '[{"genre":"apport","date":"2026-03-04","montant":10}]')$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle5', '268k. … un compte rattaché à rien, sur M10', 'inconnu', $q$select enregistrer_operations_de_caisse('{M10}', '[{"genre":"apport","date":"2026-03-04","montant":10}]')$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle5', '268l. sur EM10, en engagement, la case portée : le mois du client se refuse à sa première opération (la raison de C11-Q2)', 'client', $q$select enregistrer_operations_de_caisse('{EM10}', '[{"genre":"apport","date":"2026-03-02","montant":10}]')$q$,
      '22023', 'Opération n° 1, du 02/03/2026 : La caisse ne se tient que dans un dossier en comptabilité de trésorerie.'],

    -- 267. Ce que le catalogue dit.
    array['valeur5', '267. la RLS et les trois policies, au compte connecté : la lecture du client à la case « Caisse »', 'postgres', $q$select (select relrowsecurity::text from pg_class where oid = 'public.operations_caisse'::regclass) || ',' || string_agg(policyname || ':' || cmd || ':' || array_to_string(roles, '+') || ':' || coalesce(qual, '-'), ',' order by policyname collate "C") from (select * from pg_policies where not (policyname = 'deux_facteurs' and permissive = 'RESTRICTIVE')) pg_policies where tablename = 'operations_caisse'$q$, '',
      'true,operations_caisse_lecture:SELECT:authenticated:admin_du_dossier(dossier_id),operations_caisse_lecture_caisse:SELECT:authenticated:client_du_dossier(dossier_id, ''caisse''::text),operations_caisse_restauration:INSERT:authenticated:-'],
    array['valeur5', '267b. les six fonctions neuves : aux droits du propriétaire, leur chemin fixé ; les trois qu''un compte connecté appelle, ni l''anonyme ; les trois gardes, personne', 'postgres', $q$select string_agg(p.oid::regprocedure::text || ':' || p.prosecdef || ':' || p.provolatile::text || ':' || coalesce(array_to_string(p.proconfig, ','), '-') || ':' || has_function_privilege('anon', p.oid, 'execute') || ':' || has_function_privilege('authenticated', p.oid, 'execute'), ',' order by p.oid::regprocedure::text collate "C") from pg_proc p
      where p.pronamespace = 'public'::regnamespace and (p.proname in ('gere_la_caisse', 'caisse_du_client', 'garder_droit_caisse', 'garder_statut_tva_de_la_caisse', 'garder_categorie_recettes_client') or p.oid = to_regprocedure('public.changer_droits_acces(uuid, boolean, boolean, boolean)'))$q$, '',
      'caisse_du_client(uuid,integer):true:s:search_path=public:false:true,changer_droits_acces(uuid,boolean,boolean,boolean):true:v:search_path=public:false:true,garder_categorie_recettes_client():true:v:search_path=public:false:false,garder_droit_caisse():true:v:search_path=public:false:false,garder_statut_tva_de_la_caisse():true:v:search_path=public:false:false,gere_la_caisse(uuid):true:s:search_path=public:false:true'],
    array['valeur5', '267c. … PUBLIC n''en exécute aucune', 'postgres', $q$select count(*)::text from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
      where p.pronamespace = 'public'::regnamespace and a.grantee = 0 and (p.proname in ('gere_la_caisse', 'caisse_du_client', 'garder_droit_caisse', 'garder_statut_tva_de_la_caisse', 'garder_categorie_recettes_client') or p.oid = to_regprocedure('public.changer_droits_acces(uuid, boolean, boolean, boolean)'))$q$, '', '0'],
    array['valeur5', '267d. leurs trois déclencheurs : la case qui arrive, le statut qui change, la nature fixée', 'postgres', $q$select string_agg(pg_get_triggerdef(t.oid), ' | ' order by t.tgname) from pg_trigger t where t.tgname in ('memberships_droit_caisse', 'dossiers_statut_tva_de_la_caisse', 'dossiers_categorie_recettes_client')$q$, '',
      'CREATE TRIGGER dossiers_categorie_recettes_client AFTER INSERT OR UPDATE OF categorie_recettes_client ON public.dossiers FOR EACH ROW EXECUTE FUNCTION garder_categorie_recettes_client() | CREATE TRIGGER dossiers_statut_tva_de_la_caisse AFTER UPDATE ON public.dossiers FOR EACH ROW WHEN ((old.statut_tva IS DISTINCT FROM new.statut_tva)) EXECUTE FUNCTION garder_statut_tva_de_la_caisse() | CREATE TRIGGER memberships_droit_caisse AFTER INSERT OR UPDATE OF droit_caisse, dossier_id ON public.memberships FOR EACH ROW EXECUTE FUNCTION garder_droit_caisse()'],
    array['valeur5', '267e. les deux colonnes : la case, booléenne, non nulle, fausse par défaut ; la nature, nulle, sans clé étrangère', 'postgres', $q$select string_agg(c.relname || '.' || a.attname || ':' || format_type(a.atttypid, a.atttypmod) || ':' || a.attnotnull || ':' || coalesce(pg_get_expr(d.adbin, d.adrelid), '-') || ':' || (select count(*) from pg_constraint k where k.conrelid = c.oid and k.contype = 'f' and a.attnum = any (k.conkey)), ',' order by c.relname)
      from pg_attribute a join pg_class c on c.oid = a.attrelid left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
      where (c.oid, a.attname) in (('public.memberships'::regclass, 'droit_caisse'), ('public.dossiers'::regclass, 'categorie_recettes_client')) and not a.attisdropped$q$, '',
      'dossiers.categorie_recettes_client:uuid:false:-:0,memberships.droit_caisse:boolean:true:false:0'],

    -- ══ 270 à 289. Corriger un paiement en espèces d'un seul geste (C12B-Q1 ; la migration `correction_du_paiement_par_la_caisse`) ══
    -- Quatre dossiers jetables (préfixe `ca155e00-0000-4000-800d`) : XQ exonéré, l'accès du client d'essai y porte la case, la
    -- nature de ses recettes fixée ; EQ en engagement, un paiement réinséré par la restauration ; VQ, dont 2025 est validé ; OQ,
    -- repris au 01/01/2026 avec 50 € en caisse. La caisse de XQ : 200 € apportés le 01/03, un paiement d'un autre accès le 02/03
    -- (12 €), l'achat QQA payé par le chef le 05/03 (100 €, la pièce validée), l'achat QQB payé par le client le 06/03 (40 €), un
    -- paiement retiré, la vente QQV encaissée le 07/03 (80 €), un prélèvement de 120 € le 08/03.
    array['jeu6', '270. les dossiers de C12B-Q1, leurs catégories, leurs pièces, l''accès du client à XQ, la reprise de OQ', 'postgres', $q$insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, statut_tva, ventes_par_les_factures) values
      ('{XQ}', 'ESSAI CAISSE XQ', '{CAB}', 'tresorerie', '455000', 'exonere', false), ('{EQ}', 'ESSAI CAISSE EQ', '{CAB}', 'engagement', '455000', 'exonere', false),
      ('{VQ}', 'ESSAI CAISSE VQ', '{CAB}', 'tresorerie', '455000', 'exonere', false), ('{OQ}', 'ESSAI CAISSE OQ', '{CAB}', 'tresorerie', '455000', 'exonere', false);
      insert into categories (id, dossier_id, code, libelle, compte_comptable, poste_2035) values ('{KXQ}', '{XQ}', 'essai_hon', 'Honoraires', '706000', 'AA');
      insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, montant_ttc, devise) values
      ('{QQA}', '{XQ}', '{XQ}/essai-qqa.pdf', 'essai-qqa.pdf', 'achat', 'validee', 100, 'EUR'), ('{QQB}', '{XQ}', '{XQ}/essai-qqb.pdf', 'essai-qqb.pdf', 'achat', 'a_valider', 40, 'EUR'),
      ('{QQC}', '{XQ}', '{XQ}/essai-qqc.pdf', 'essai-qqc.pdf', 'achat', 'a_valider', 30, 'EUR'), ('{QQV}', '{XQ}', '{XQ}/essai-qqv.pdf', 'essai-qqv.pdf', 'vente', 'validee', 80, 'EUR'),
      ('{QQY}', '{XQ}', '{XQ}/essai-qqy.pdf', 'essai-qqy.pdf', 'achat', 'a_valider', 12, 'EUR'), ('{QQE}', '{EQ}', '{EQ}/essai-qqe.pdf', 'essai-qqe.pdf', 'achat', 'a_valider', 10, 'EUR'),
      ('{QQ5}', '{VQ}', '{VQ}/essai-qq5.pdf', 'essai-qq5.pdf', 'achat', 'a_valider', 20, 'EUR'), ('{QQ5B}', '{VQ}', '{VQ}/essai-qq5b.pdf', 'essai-qq5b.pdf', 'achat', 'a_valider', 10, 'EUR'),
      ('{QQ6}', '{VQ}', '{VQ}/essai-qq6.pdf', 'essai-qq6.pdf', 'achat', 'a_valider', 15, 'EUR'), ('{QQO}', '{OQ}', '{OQ}/essai-qqo.pdf', 'essai-qqo.pdf', 'achat', 'a_valider', 10, 'EUR');
      do $b6a$ begin
        -- B6a (préparée) : « Banque », « Caisse » et « Achats » supposent « Dossier » (23514) ; sous la migration,
        -- les accès d'essai la portent aussi, ce qui ne change rien à ce que l'essai juge. Sans elle, comme hier.
        if exists (select from pg_attribute where attrelid = 'public.memberships'::regclass and attname = 'droit_dossier' and not attisdropped) then
          insert into memberships (id, user_id, dossier_id, role, email, droit_caisse, droit_dossier) values ('{AXQ}', '{CLIENT}', '{XQ}', 'client', 'essai-caisse@example.test', true, true);
        else
          insert into memberships (id, user_id, dossier_id, role, email, droit_caisse) values ('{AXQ}', '{CLIENT}', '{XQ}', 'client', 'essai-caisse@example.test', true);
        end if;
      end $b6a$;
      insert into a_nouveaux (id, dossier_id, date, compte, sens, montant, source_nom, source_empreinte) values
      ('{AOQ1}', '{OQ}', '2026-01-01', '530000', 'debit', 50, 'balance-essai-oq.csv', repeat('c', 64)), ('{AOQ2}', '{OQ}', '2026-01-01', '101000', 'credit', 50, 'balance-essai-oq.csv', repeat('c', 64))$q$, '', ''],
    array['jeu6', '270b. la nature des recettes du client sur XQ', 'postgres', $q$update dossiers set categorie_recettes_client = '{KXQ}' where id = '{XQ}'$q$, '', ''],
    array['fait6', '270c. le chef apporte 200 € dans XQ le 01/03', 'chef', $q$select enregistrer_operation_caisse('{XQ}', 'apport', '2026-03-01', 200, null, null, null, '[{"compte":"530000","sens":"debit","montant":200},{"compte":"108000","sens":"credit","montant":200}]')$q$, 'OK', ''],
    array['capture6', '270d. l''apport de XQ', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{XQ}' and o.genre = 'apport'$q$, 'CQAP', ''],
    array['fait6', '270e. le paiement de QQY par un autre accès à XQ, le 02/03, 12 €, réinséré par la restauration (le super-administrateur, son instant de création d''avant)', 'chef', $q$insert into operations_caisse (id, dossier_id, genre, date, montant, piece_id, origine, cree_le, cree_par) values ('{PQY}', '{XQ}', 'paiement', '2026-03-02', -12, '{QQY}', 'client', '2026-01-15 10:00+01', '{AUTREQ}')$q$, 'OK', ''],
    array['fait6', '270f. le chef paie l''achat QQA par la caisse le 05/03, 100 €', 'chef', $q$select regler_piece_par_la_caisse('{XQ}', '{QQA}', '2026-03-05', -100)$q$, 'OK', ''],
    array['capture6', '270g. le paiement de QQA', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{XQ}' and o.genre = 'paiement' and o.date = '2026-03-05'$q$, 'CQA', ''],
    array['fait6', '270h. le client paie l''achat QQB par sa caisse le 06/03, 40 €', 'client', $q$select regler_piece_par_la_caisse('{XQ}', '{QQB}', '2026-03-06', -40)$q$, 'OK', ''],
    array['capture6', '270i. le paiement du client', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{XQ}' and o.genre = 'paiement' and o.origine = 'client' and o.date = '2026-03-06'$q$, 'CQB', ''],
    array['fait6', '270j. le chef paie l''achat QQC le 06/03, 30 €', 'chef', $q$select regler_piece_par_la_caisse('{XQ}', '{QQC}', '2026-03-06', -30)$q$, 'OK', ''],
    array['capture6', '270k. le paiement de QQC', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{XQ}' and o.genre = 'paiement' and o.origine = 'cabinet' and o.date = '2026-03-06'$q$, 'CQC', ''],
    array['fait6', '270l. … puis le retire', 'chef', $q$select retirer_operation_caisse('{XQ}', '{CQC}')$q$, 'OK', ''],
    array['fait6', '270m. le chef encaisse en espèces la vente QQV le 07/03, 80 €', 'chef', $q$select regler_piece_par_la_caisse('{XQ}', '{QQV}', '2026-03-07', 80)$q$, 'OK', ''],
    array['capture6', '270n. l''encaissement de QQV', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{XQ}' and o.genre = 'paiement' and o.montant > 0$q$, 'CQV', ''],
    array['fait6', '270o. le chef prélève 120 € le 08/03 : la caisse de XQ finit à 8 €', 'chef', $q$select enregistrer_operation_caisse('{XQ}', 'prelevement', '2026-03-08', 120, null, null, null, '[{"compte":"530000","sens":"credit","montant":120},{"compte":"108000","sens":"debit","montant":120}]')$q$, 'OK', ''],
    array['fait6', '270p. un paiement de EQ, en engagement, réinséré par la restauration', 'chef', $q$insert into operations_caisse (id, dossier_id, genre, date, montant, piece_id, origine, cree_le) values ('{PEQ}', '{EQ}', 'paiement', '2026-03-03', -10, '{QQE}', 'cabinet', '2026-01-15 10:00+01')$q$, 'OK', ''],
    array['fait6', '270q. VQ : un apport de 100 € le 01/06/2025, l''achat QQ5 payé le 02/06/2025 (20 €), QQ5B le 03/06/2025 (10 €), QQ6 le 02/03/2026 (15 €), un prélèvement de 5 € le 31/12/2025, le jour même de la frontière', 'chef', $q$select enregistrer_operation_caisse('{VQ}', 'apport', '2025-06-01', 100, null, null, null, '[{"compte":"530000","sens":"debit","montant":100},{"compte":"108000","sens":"credit","montant":100}]');
      select regler_piece_par_la_caisse('{VQ}', '{QQ5}', '2025-06-02', -20);
      select regler_piece_par_la_caisse('{VQ}', '{QQ5B}', '2025-06-03', -10);
      select regler_piece_par_la_caisse('{VQ}', '{QQ6}', '2026-03-02', -15);
      select enregistrer_operation_caisse('{VQ}', 'prelevement', '2025-12-31', 5, null, null, null, '[{"compte":"530000","sens":"credit","montant":5},{"compte":"108000","sens":"debit","montant":5}]')$q$, 'OK', ''],
    array['capture6', '270r. l''apport de VQ', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{VQ}' and o.genre = 'apport'$q$, 'CQVAP', ''],
    array['capture6', '270s. le paiement de QQ5', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{VQ}' and o.date = '2025-06-02'$q$, 'CQ5', ''],
    array['capture6', '270t. le paiement de QQ5B', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{VQ}' and o.date = '2025-06-03'$q$, 'CQ5B', ''],
    array['capture6', '270u. le paiement de QQ6', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{VQ}' and o.date = '2026-03-02'$q$, 'CQ6', ''],
    array['capture6', 'le prélèvement de VQ du 31/12/2025', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{VQ}' and o.genre = 'prelevement'$q$, 'CQV31', ''],
    array['fait6', '270v. le chef retire le paiement de QQ5B', 'chef', $q$select retirer_operation_caisse('{VQ}', '{CQ5B}')$q$, 'OK', ''],
    array['jeu6', '270w. l''exercice 2025 de VQ, validé', 'postgres', $q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes, nb_ecritures, total_debit, total_credit, empreinte, declaration)
      values ('{VQ}', 2025, now(), '{CHEF}', 'tresorerie', 0, 0, 0, 0, repeat('a', 64), '{}')$q$, '', ''],
    array['fait6', '270x. OQ : l''achat QQO payé le 01/02/2026, 10 €', 'chef', $q$select regler_piece_par_la_caisse('{OQ}', '{QQO}', '2026-02-01', -10)$q$, 'OK', ''],
    array['capture6', '270y. le paiement de QQO', 'postgres', $q$select o.id::text from operations_caisse o where o.dossier_id = '{OQ}' and o.genre = 'paiement'$q$, 'CQO', ''],

    -- 271. Qui corrige.
    array['controle6', '271. un anonyme n''exécute pas la fonction', 'anon', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQA}', '2026-03-04', -100)$q$,
      '42501', 'permission denied for function remplacer_paiement_par_la_caisse'],
    array['controle6', '271b. un compte rattaché à rien', 'inconnu', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQA}', '2026-03-04', -100)$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle6', '271c. le client, sur un dossier où il n''a pas d''accès', 'client', $q$select remplacer_paiement_par_la_caisse('{P8}', '{CQA}', '2026-03-04', -100)$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle6', '271d. … sur Z10, son accès sans la case « Caisse »', 'client', $q$select remplacer_paiement_par_la_caisse('{Z10}', null, null, null)$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle6', '271e. … sur R10, la case restaurée sur un dossier redevable : le refus défensif, avant toute lecture', 'client', $q$select remplacer_paiement_par_la_caisse('{R10}', null, null, null)$q$,
      '23514', 'La saisie des espèces depuis ton espace suppose un dossier exonéré de TVA ou en franchise en base : ton cabinet tient ta caisse.'],
    array['controle6', '271f. le chef d''un autre cabinet (l''autre compte client d''essai, chef du cabinet jetable : VQ, où il n''a pas d''accès)', 'autre', $q$select remplacer_paiement_par_la_caisse('{VQ}', '{CQ6}', '2026-03-04', -15)$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle6', '271g. … corrige un paiement de son dossier (le contrôle POSITIF du profil)', 'autre', $q$select remplacer_paiement_par_la_caisse('{DA}', '{PDA}', '2026-03-05', -5)$q$,
      'OK', ''],
    array['controle6', '271h. un dossier qui n''existe pas, sous les mêmes mots, même pour le super-administrateur', 'chef', $q$select remplacer_paiement_par_la_caisse('ca155e00-0000-4000-800d-0000000000fe', '{CQA}', '2026-03-04', -100)$q$,
      '42501', 'Accès refusé à ce dossier.'],

    -- 272 à 276. Les refus sur l'ancien : ceux du retrait, sous ses mots, puis son genre.
    array['controle6', '272. une opération qui n''existe pas', 'chef', $q$select remplacer_paiement_par_la_caisse('{XQ}', 'ca155e00-0000-4000-800d-0000000000fd', '2026-03-04', -100)$q$,
      'P0002', 'Cette opération n''est pas dans la caisse de ce dossier : relis ta caisse.'],
    array['controle6', '272b. l''opération d''un autre dossier', 'chef', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQO}', '2026-03-04', -10)$q$,
      'P0002', 'Cette opération n''est pas dans la caisse de ce dossier : relis ta caisse.'],
    array['controle6', '272c. aucune opération', 'chef', $q$select remplacer_paiement_par_la_caisse('{XQ}', null, '2026-03-04', -100)$q$,
      'P0002', 'Cette opération n''est pas dans la caisse de ce dossier : relis ta caisse.'],
    array['controle6', '272d. ordre : l''accès avant l''opération', 'client', $q$select remplacer_paiement_par_la_caisse('{OQ}', null, null, null)$q$,
      '42501', 'Accès refusé à ce dossier.'],
    array['controle6', '273. le client ne corrige pas le paiement du chef', 'client', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQA}', '2026-03-04', -100)$q$,
      '42501', 'Cette opération a été saisie par ton cabinet : demande-lui de la corriger.'],
    array['controle6', '273b. … ni celui d''un autre accès', 'client', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{PQY}', '2026-03-03', -12)$q$,
      '42501', 'Cette opération a été saisie depuis un autre accès à ce dossier : demande à ton cabinet de la corriger.'],
    array['controle6', '273c. ordre : l''opération du cabinet avant le genre (l''apport du chef)', 'client', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQAP}', null, null)$q$,
      '42501', 'Cette opération a été saisie par ton cabinet : demande-lui de la corriger.'],
    -- Sans ce refus, celui du retrait le lèverait à la fin, sous les mêmes mots : seul l'ordre le distingue.
    array['controle6', '273d. ordre : l''autre accès avant les refus du paiement', 'client', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{PQY}', null, null)$q$,
      '42501', 'Cette opération a été saisie depuis un autre accès à ce dossier : demande à ton cabinet de la corriger.'],
    array['controle6', '274. un paiement retiré', 'chef', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQC}', '2026-03-06', -30)$q$,
      'P0002', 'Cette opération a été retirée ou remplacée depuis ta lecture : relis ta caisse.'],
    array['controle6', '274b. ordre : retiré avant la frontière (un paiement de 2025, retiré, l''exercice validé)', 'chef', $q$select remplacer_paiement_par_la_caisse('{VQ}', '{CQ5B}', '2026-03-03', -10)$q$,
      'P0002', 'Cette opération a été retirée ou remplacée depuis ta lecture : relis ta caisse.'],
    array['controle6', '275. un paiement d''un exercice validé : la frontière, à la date de l''ancien', 'chef', $q$select remplacer_paiement_par_la_caisse('{VQ}', '{CQ5}', '2026-03-03', -20)$q$,
      '23514', 'L''exercice 2025 est validé : sa caisse ne change plus.'],
    array['controle6', '275b. ordre : la frontière avant le genre (l''apport de 2025)', 'chef', $q$select remplacer_paiement_par_la_caisse('{VQ}', '{CQVAP}', '2026-03-03', 100)$q$,
      '23514', 'L''exercice 2025 est validé : sa caisse ne change plus.'],
    -- Le jour même de la frontière : pour un paiement, la garde de la table la tiendrait sous les mêmes mots ; pour une autre
    -- opération, seul ce refus passe avant le genre.
    array['controle6', '275c. … le jour même de la frontière (le prélèvement du 31/12/2025)', 'chef', $q$select remplacer_paiement_par_la_caisse('{VQ}', '{CQV31}', '2026-03-03', -5)$q$,
      '23514', 'L''exercice 2025 est validé : sa caisse ne change plus.'],
    array['controle6', '276. une opération qui n''est pas le paiement d''une pièce (un apport)', 'chef', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQAP}', '2026-03-02', 200)$q$,
      '22023', 'Seul le paiement d''une pièce par la caisse se corrige ainsi : une autre opération de la caisse se remplace.'],
    array['controle6', '276b. ordre : le genre avant les refus du paiement', 'chef', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQAP}', null, null)$q$,
      '22023', 'Seul le paiement d''une pièce par la caisse se corrige ainsi : une autre opération de la caisse se remplace.'],

    -- 277 à 281. Le nouveau, jugé par `regler_piece_par_la_caisse`, l'ancien retiré : ses refus, sous ses mots.
    array['controle6', '277. un dossier en engagement', 'chef', $q$select remplacer_paiement_par_la_caisse('{EQ}', '{PEQ}', '2026-03-04', -10)$q$,
      '22023', 'La caisse ne se tient que dans un dossier en comptabilité de trésorerie.'],
    array['controle6', '277b. la date absente', 'chef', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQA}', null, -100)$q$,
      '22023', 'La date de l''opération de caisse est à renseigner.'],
    array['controle6', '277c. une date d''avant 2000', 'chef', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQA}', '1999-12-31', -100)$q$,
      '22023', 'Une opération de caisse ne se date pas avant l''an 2000.'],
    array['controle6', '277d. une date à venir', 'chef', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQA}', '{DEMAIN}', -100)$q$,
      '22023', 'Une opération de caisse ne se date pas dans l''avenir : nous sommes le %.'],
    array['controle6', '277e. une date d''avant l''ouverture du dossier repris', 'chef', $q$select remplacer_paiement_par_la_caisse('{OQ}', '{CQO}', '2025-12-31', -10)$q$,
      '22023', 'Cette opération précède l''ouverture du dossier, le 01/01/2026 : elle est dans les comptes repris.'],
    array['controle6', '277f. une date dans l''exercice validé : la frontière, à la date du nouveau', 'chef', $q$select remplacer_paiement_par_la_caisse('{VQ}', '{CQ6}', '2025-12-31', -15)$q$,
      '23514', 'L''exercice 2025 est validé : sa caisse ne change plus.'],
    array['controle6', '277g. le montant absent', 'chef', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQA}', '2026-03-04', null)$q$,
      '22023', 'Le montant de l''opération de caisse est à renseigner.'],
    array['controle6', '277h. un montant qui n''est pas au centime', 'chef', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQA}', '2026-03-04', -10.005)$q$,
      '22023', 'Le montant d''une opération de caisse est au centime.'],
    array['controle6', '277i. un montant nul', 'chef', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQA}', '2026-03-04', 0)$q$,
      '22023', 'Une opération de caisse de zéro euro n''a rien à écrire.'],
    array['controle6', '277j. un montant hors de ce que l''application compte', 'chef', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQA}', '2026-03-04', -10000000000000)$q$,
      '22023', 'Le montant d''une opération de caisse dépasse ce que l''application compte.'],
    array['controle6', '277k. le sens : une entrée pour un achat', 'chef', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQA}', '2026-03-04', 100)$q$,
      '22023', 'Ce paiement ne va pas dans le sens de sa pièce : une pièce d''achat fait sortir des espèces (un montant négatif), une pièce de vente en fait entrer (positif) — l''inverse pour un avoir.'],
    array['controle6', '277l. ordre : la date avant le montant', 'chef', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQA}', null, null)$q$,
      '22023', 'La date de l''opération de caisse est à renseigner.'],
    array['controle6', '278. le plafond d''une pièce validée : 100,01 € pour une pièce de 100 €', 'chef', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQA}', '2026-03-05', -100.01)$q$,
      '22023', 'Les paiements de cette pièce par la caisse dépasseraient son montant : relis ses paiements.'],
    array['controle6', '278b. … le même montant à une autre date passe : l''ancien ne compte plus', 'chef', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQA}', '2026-03-04', -100)$q$,
      'OK', ''],
    array['controle6', '279. le reste au centime, pour le cabinet : le reste et le montant exact', 'chef', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQA}', '2026-03-05', -99.99)$q$,
      '22023', 'Ce paiement laisserait 0,01 € à régler sur cette pièce : sous l''écart où une pièce se dit réglée, son écriture ne s''équilibrerait pas. Le montant exact qui la règle est une sortie de 100,00 € — ou corrige d''abord le montant de la pièce.'],
    array['controle6', '279b. … pour le client, sans montant', 'client', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQB}', '2026-03-06', -39.99)$q$,
      '22023', 'Ce paiement ne règle pas exactement cette pièce : à quelques centimes près, son écriture ne s''équilibrerait pas. Vérifie le montant de tes espèces, ou demande à ton cabinet.'],
    array['controle6', '280. la caisse négative par le nouveau : le paiement de QQA avancé au 28/02, avant l''apport', 'chef', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQA}', '2026-02-28', -100)$q$,
      '23514', 'Ce paiement de 100,00 € rendrait la caisse négative le 28/02/2026 (−100,00 €) : saisis d''abord les recettes en espèces qui le précèdent ; si tu as payé de ta poche, ce n''est pas la caisse : c''est une note de frais.'],
    array['controle6', '281. la caisse négative par le retrait de l''ancien : l''encaissement du 07/03 reporté au 09/03, après le prélèvement du 08/03', 'chef', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQV}', '2026-03-09', 80)$q$,
      '23514', 'Retirer ce paiement de 80,00 € rendrait la caisse négative le 08/03/2026 (−72,00 €) : retire d''abord les sorties d''espèces qui le suivent.'],

    -- 282 à 287. Ce que la correction écrit, et ce qu'elle laisse tenir.
    array['fait6', '282. la contrepartie du paiement de QQA, écrite par le chef sous la RLS', 'chef', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{XQ}', '2026-03-05', '530000', 'essai', 100, 'credit', '{CQA}', '{QQA}')$q$, 'OK', ''],
    array['fait6', '283. le chef corrige le paiement de QQA : le 04/03 au lieu du 05/03', 'chef', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQA}', '2026-03-04', -100)$q$, 'OK', ''],
    array['capture6', '283b. le paiement qui le remplace', 'postgres', $q$select o.id::text from operations_caisse o where o.remplace_id = '{CQA}'$q$, 'CQA2', ''],
    array['valeur6', '283c. … l''ancien retiré par le chef, sa contrepartie partie avec lui ; le nouveau : la même pièce, son jour, son montant, son origine, son auteur, aucune ligne', 'postgres', $q$select (select (o.retire_le is not null)::text || ':' || (o.retire_par = '{CHEF}')::text || ':' || (select count(*) from ecritures_brouillon b where b.operation_caisse_id = o.id) from operations_caisse o where o.id = '{CQA}')
      || ' | ' || (select o.genre || ':' || o.date || ':' || o.montant || ':' || o.origine || ':' || (o.cree_par = '{CHEF}')::text || ':' || (o.piece_id = '{QQA}')::text || ':' || (select count(*) from ecritures_brouillon b where b.operation_caisse_id = o.id) from operations_caisse o where o.id = '{CQA2}')$q$, '',
      'true:true:0 | paiement:2026-03-04:-100:cabinet:true:true:0'],
    array['controle6', '283d. l''ancien ne se corrige plus', 'chef', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQA}', '2026-03-03', -100)$q$,
      'P0002', 'Cette opération a été retirée ou remplacée depuis ta lecture : relis ta caisse.'],
    array['controle6', '283e. … le nouveau, si : la chaîne des versions', 'chef', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQA2}', '2026-03-03', -100)$q$, 'OK', ''],
    array['fait6', '284. le client corrige son paiement de QQB : le 03/03 au lieu du 06/03', 'client', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQB}', '2026-03-03', -40)$q$, 'OK', ''],
    array['capture6', '284b. le paiement qui le remplace', 'postgres', $q$select o.id::text from operations_caisse o where o.remplace_id = '{CQB}'$q$, 'CQB2', ''],
    array['valeur6', '284c. … l''ancien retiré par le client ; le nouveau, son origine et son auteur', 'postgres', $q$select (select (o.retire_le is not null)::text || ':' || (o.retire_par = '{CLIENT}')::text from operations_caisse o where o.id = '{CQB}')
      || ' | ' || (select o.date || ':' || o.montant || ':' || o.origine || ':' || (o.cree_par = '{CLIENT}')::text || ':' || (o.piece_id = '{QQB}')::text from operations_caisse o where o.id = '{CQB2}')$q$, '',
      'true:true | 2026-03-03:-40:client:true:true'],
    array['controle6', '284d. … le client corrige encore le sien', 'client', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQB2}', '2026-03-04', -40)$q$, 'OK', ''],
    array['controle6', '284e. … le chef corrige celui du client (CAISSE2-Q1)', 'chef', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQB2}', '2026-03-04', -40)$q$, 'OK', ''],
    array['controle6', '285. la contrepartie du nouveau s''écrit (le chef, sous la RLS)', 'chef', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{XQ}', '2026-03-04', '530000', 'essai', 100, 'credit', '{CQA2}', '{QQA}')$q$,
      'OK', ''],
    array['controle6', '285b. … celle de l''ancien, non : il est retiré', 'chef', $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, operation_caisse_id, piece_id) values ('{XQ}', '2026-03-05', '530000', 'essai', 100, 'credit', '{CQA}', '{QQA}')$q$,
      '23514', 'Cette écriture ne suit pas son opération de caisse : son dossier, sa date, ou sa pièce.'],
    array['controle6', '286. la pièce que le nouveau paie reste une pièce d''achat ou de vente', 'chef', $q$update pieces set type_piece = 'autre' where id = '{QQA}'$q$,
      '23514', 'Cette pièce est payée par la caisse : elle reste une pièce d''achat ou de vente tant que ce paiement n''est pas retiré.'],
    array['fait6', '287. l''encaissement de QQV avancé au 06/03 : la caisse ne passe sous zéro qu''un instant, entre le retrait et l''écriture', 'chef', $q$select remplacer_paiement_par_la_caisse('{XQ}', '{CQV}', '2026-03-06', 80)$q$, 'OK', ''],
    array['valeur6', '287b. … la caisse de XQ n''est jamais négative', 'postgres', $q$select coalesce((select n.jour::text from premier_jour_negatif_de_la_caisse('{XQ}') n), 'jamais négative')$q$, '',
      'jamais négative'],
    array['controle6', '287c. … la recette du client du 06/03 qui l''oublie : le paiement d''une pièce de vente du même jour', 'client', $q$select enregistrer_operation_caisse('{XQ}', 'recette', '2026-03-06', 10, null, null, '{}', null)$q$,
      '22023', 'Un paiement en espèces d''une pièce de vente du même jour a été enregistré depuis ta lecture : relis la caisse.'],
    array['controle6', '287d. … celle du 07/03 ne compte plus l''ancien, retiré', 'client', $q$select enregistrer_operation_caisse('{XQ}', 'recette', '2026-03-07', 10, null, null, '{}', null)$q$, 'OK', ''],

    -- 288 et 289. Ce que le catalogue dit.
    array['valeur6', '288. la fonction : aux droits du propriétaire, son chemin fixé, volatile, exécutable par un compte connecté, ni par l''anonyme ; elle rend l''opération', 'postgres', $q$select p.oid::regprocedure::text || ':' || p.prosecdef || ':' || p.provolatile::text || ':' || coalesce(array_to_string(p.proconfig, ','), '-') || ':' || has_function_privilege('anon', p.oid, 'execute') || ':' || has_function_privilege('authenticated', p.oid, 'execute') || ':' || pg_get_function_result(p.oid) from pg_proc p where p.oid = to_regprocedure('public.remplacer_paiement_par_la_caisse(uuid, uuid, date, numeric)')$q$, '',
      'remplacer_paiement_par_la_caisse(uuid,uuid,date,numeric):true:v:search_path=public:false:true:operations_caisse'],
    array['valeur6', '288b. … PUBLIC ne l''exécute pas', 'postgres', $q$select count(*)::text from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where p.oid = to_regprocedure('public.remplacer_paiement_par_la_caisse(uuid, uuid, date, numeric)') and a.grantee = 0$q$, '', '0'],
    array['valeur6', '288c. … elle juge le nouveau par la fonction du paiement et retire l''ancien par celle du retrait, qu''elle appelle', 'postgres', $q$select (p.prosrc like '%public.regler_piece_par_la_caisse(p_dossier_id, v_ancien.piece_id, p_date, p_montant)%')::text || ':' || (p.prosrc like '%perform public.retirer_operation_caisse(p_dossier_id, v_ancien.id)%')::text from pg_proc p where p.oid = to_regprocedure('public.remplacer_paiement_par_la_caisse(uuid, uuid, date, numeric)')$q$, '',
      'true:true'],
    array['valeur6', '289. les fonctions qui posent le réglage d''une opération : la correction aussi (162 avec elle)', 'postgres', $q$select string_agg(proname, ',' order by proname collate "C") from pg_proc
      where pronamespace = 'public'::regnamespace and prosrc like '%set_config(''jd.caisse'',%'$q$, '',
      'enregistrer_operation_caisse,regler_piece_par_la_caisse,remplacer_operation_caisse,remplacer_paiement_par_la_caisse,retirer_operation_caisse'],
    array['valeur6', '289b. son commentaire', 'postgres', $q$select (obj_description(to_regprocedure('public.remplacer_paiement_par_la_caisse(uuid, uuid, date, numeric)'), 'pg_proc') like 'Corrige le paiement d''une pièce par la caisse d''un seul geste%')::text$q$, '', 'true']
  ];

  begin
    foreach etape slice 1 in array etapes loop
      -- Une étape de l'étape C1b (genre « …2 ») ne se joue qu'avec sa migration ; sans elle, elle attend. Une de l'étape C6
      -- (« …3 ») de même ; une que la migration de l'étape C6 remplace (« …3h ») ne se joue que sans elle.
      genre := etape[1];
      -- Une étape de la préparée 74 (« …9 ») ne se joue qu'avec elle ; une qu'elle remplace (« …9h »), que sans elle.
      if genre like '%9h' then
        if c74 then
          remplacees9 := remplacees9 + 1;
          continue;
        end if;
        genre := left(genre, -2);
      elsif genre like '%9' then
        if not c74 then
          en_attente9 := en_attente9 + 1;
          continue;
        end if;
        genre := left(genre, -1);
      end if;
      -- Une étape de C12B-Q1 (« …6 ») ne se joue qu'avec sa migration ; une qu'elle remplace (« …6h »), que sans elle — puis
      -- le suffixe qui reste se juge comme celui de toute étape.
      -- Une étape de la préparée 49 (« …7 ») ne se joue qu'avec elle ; une qu'elle remplace (« …7h »), que sans elle — puis le
      -- suffixe qui reste se juge comme celui de toute étape.
      -- Une étape de la préparée 61 (« …8 ») ne se joue qu'avec elle ; une qu'elle remplace (« …8h »), que sans elle.
      if genre like '%8h' then
        if c61 then
          remplacees8 := remplacees8 + 1;
          continue;
        end if;
        genre := left(genre, -2);
      elsif genre like '%8' then
        if not c61 then
          en_attente8 := en_attente8 + 1;
          continue;
        end if;
        genre := left(genre, -1);
      end if;
      if genre like '%7h' then
        if c49 then
          remplacees7 := remplacees7 + 1;
          continue;
        end if;
        genre := left(genre, -2);
      elsif genre like '%7' then
        if not c49 then
          en_attente7 := en_attente7 + 1;
          continue;
        end if;
        genre := left(genre, -1);
      end if;
      if genre like '%6h' then
        if c12 then
          remplacees6 := remplacees6 + 1;
          continue;
        end if;
        genre := left(genre, -2);
      elsif genre like '%6' then
        if not c12 then
          en_attente6 := en_attente6 + 1;
          continue;
        end if;
        genre := left(genre, -1);
      end if;
      -- Une étape de l'étape C10 (« …5 ») ne se joue qu'avec sa migration ; une qu'elle remplace (« …5h »), que sans elle.
      if genre like '%5h' then
        if c10 then
          remplacees5 := remplacees5 + 1;
          continue;
        end if;
        genre := left(genre, -2);
      elsif genre like '%5' then
        if not c10 then
          en_attente5 := en_attente5 + 1;
          continue;
        end if;
        genre := left(genre, -1);
      end if;
      -- Une étape de l'étape C8 (« …4 ») ne se joue qu'avec sa migration ; une qu'elle remplace (« …4h »), que sans elle —
      -- puis le suffixe qui reste se juge comme celui de toute étape.
      if genre like '%4h' then
        if c8 then
          remplacees4 := remplacees4 + 1;
          continue;
        end if;
        genre := left(genre, -2);
      elsif genre like '%4' then
        if not c8 then
          en_attente4 := en_attente4 + 1;
          continue;
        end if;
        genre := left(genre, -1);
      end if;
      if genre like '%3h' then
        if c6 then
          remplacees := remplacees + 1;
          continue;
        end if;
        genre := left(genre, -2);
      elsif genre like '%3' then
        if not c6 then
          en_attente3 := en_attente3 + 1;
          continue;
        end if;
        genre := left(genre, -1);
      elsif genre like '%2' then
        if not c1b then
          en_attente := en_attente + 1;
          continue;
        end if;
        genre := left(genre, -1);
      end if;
      -- Les années de référence décalées sur l'année de l'essai (l'en-tête), dans le libellé, la requête et l'attendu : la plus
      -- récente d'abord quand l'essai avance, la plus ancienne d'abord s'il recule — une année décalée ne l'est jamais deux fois.
      if decalage <> 0 then
        foreach champ in array array[2, 4, 6] loop
          for rang in 0..2 loop
            reference := case when decalage > 0 then 2026 - rang else 2024 + rang end;
            etape[champ] := regexp_replace(etape[champ], '(?<![0-9])' || reference || '(?![0-9])', (reference + decalage)::text, 'g');
          end loop;
        end loop;
      end if;
      s := etape[4];
      for cle, valeur in select key, value from jsonb_each_text(ids) loop
        s := replace(s, '{' || cle || '}', valeur);
      end loop;
      accepte := false; code_recu := null; message := null; obs := null;
      if genre = 'jeu' then
        begin
          execute s;
          execute immediat;
          execute differe;
        exception when others then
          verdicts := verdicts || jsonb_build_object('controle', '0. le jeu : ' || etape[2], 'observe', sqlstate || ' ' || sqlerrm, 'ok', false);
        end;
      elsif genre = 'capture' then
        -- Un identifiant que les fonctions ont tiré, lu par le propriétaire, rangé sous son nom (etape[5]).
        begin
          execute s into obs;
          if obs is null then
            raise exception 'aucune valeur';
          end if;
          ids := ids || jsonb_build_object(etape[5], obs);
        exception when others then
          verdicts := verdicts || jsonb_build_object('controle', '0. la capture : ' || etape[2], 'observe', sqlstate || ' ' || sqlerrm, 'ok', false);
        end;
      else
        begin
          if etape[3] <> 'postgres' then
            execute format('set local role %I', case when etape[3] = 'anon' then 'anon' else 'authenticated' end);
            perform set_config('request.jwt.claims', case when etape[3] = 'anon' then json_build_object('role', 'anon')::text
              else json_build_object('sub', case etape[3] when 'chef' then chef when 'client' then client when 'autre' then autre_compte else inconnu end,
                                     'role', 'authenticated')::text end, true);
          end if;
          if genre = 'valeur' then
            execute s into obs;
          else
            execute s;
            -- La fin de la transaction, telle que la production la juge : les déclencheurs différés de la caisse.
            execute immediat;
            execute differe;
            accepte := true;
            if genre = 'controle' then
              raise exception 'ANNULATION_ESSAI';
            end if;
          end if;
        exception when others then code_recu := sqlstate; message := sqlerrm;
        end;
        reset role;
        perform set_config('request.jwt.claims', '', true);
        perform set_config('jd.caisse', '', true);
        if genre = 'valeur' then
          verdicts := verdicts || jsonb_build_object('controle', etape[2],
            'observe', coalesce(obs, case when code_recu is not null then code_recu || ' ' || coalesce(message, '') else '∅' end),
            'ok', coalesce(obs = etape[6], false));
        else
          verdicts := verdicts || jsonb_build_object('controle', etape[2],
            'observe', case when accepte then 'accepté' else coalesce(code_recu, '?') || ' ' || coalesce(message, '') end,
            'ok', case when etape[5] = 'OK' then accepte and (genre = 'fait' or coalesce(code_recu = 'P0001', false))
                       else not accepte and coalesce(code_recu = etape[5] and message like etape[6], false) end);
        end if;
      end if;
    end loop;
    if en_attente > 0 then
      verdicts := verdicts || jsonb_build_object('controle', '100. EN ATTENTE de la migration caisse_retrait_et_versement (étape C1b) : '
        || en_attente || ' étapes du retrait, du remplacement et du versement d''espèces', 'observe', 'absente : elles se jouent dès qu''elle y est', 'ok', true);
    end if;
    if en_attente3 > 0 then
      verdicts := verdicts || jsonb_build_object('controle', '170. EN ATTENTE de la migration especes_sans_mouvement (étape C6) : '
        || en_attente3 || ' étapes — un encaissement en espèces ne cite aucun crédit', 'observe', 'absente : elles se jouent dès qu''elle y est', 'ok', true);
    end if;
    if en_attente4 > 0 then
      verdicts := verdicts || jsonb_build_object('controle', '200. EN ATTENTE de la migration paiement_par_la_caisse (étape C8) : '
        || en_attente4 || ' étapes — le paiement d''une pièce par la caisse, et la caisse bornée par son ouverture', 'observe', 'absente : elles se jouent dès qu''elle y est', 'ok', true);
    end if;
    if remplacees4 > 0 then
      verdicts := verdicts || jsonb_build_object('controle', '200. la migration paiement_par_la_caisse (étape C8) en base : '
        || remplacees4 || ' étape d''avant elle remplacée par la sienne (162)', 'observe', 'remplacée', 'ok', true);
    end if;
    if en_attente5 > 0 then
      verdicts := verdicts || jsonb_build_object('controle', '240. EN ATTENTE de la migration caisse_du_client (étape C10) : '
        || en_attente5 || ' étapes — le droit « Caisse » du client, sa saisie et sa lecture', 'observe', 'absente : elles se jouent dès qu''elle y est', 'ok', true);
    end if;
    if remplacees5 > 0 then
      verdicts := verdicts || jsonb_build_object('controle', '240. la migration caisse_du_client (étape C10) en base : '
        || remplacees5 || ' étape d''avant elle remplacée par la sienne (97c, par 267)', 'observe', 'remplacée', 'ok', true);
    end if;
    if en_attente6 > 0 then
      verdicts := verdicts || jsonb_build_object('controle', '270. EN ATTENTE de la migration correction_du_paiement_par_la_caisse (C12B-Q1) : '
        || en_attente6 || ' étapes — corriger un paiement en espèces d''un seul geste', 'observe', 'absente : elles se jouent dès qu''elle y est', 'ok', true);
    end if;
    if remplacees6 > 0 then
      verdicts := verdicts || jsonb_build_object('controle', '270. la migration correction_du_paiement_par_la_caisse (C12B-Q1) en base : '
        || remplacees6 || ' étape d''avant elle remplacée par la sienne (162, par 289)', 'observe', 'remplacée', 'ok', true);
    end if;
    if en_attente7 > 0 then
      verdicts := verdicts || jsonb_build_object('controle', '290. EN ATTENTE de la préparée 49 numero_de_la_facture_tu_au_client (CAISSE-NUM) : '
        || en_attente7 || ' étapes — le numéro de la facture tu au client sans « Ventes »', 'observe', 'absente : elles se jouent dès qu''elle y est', 'ok', true);
    end if;
    if en_attente9 > 0 then
      verdicts := verdicts || jsonb_build_object('controle', '232. EN ATTENTE de la préparée 74 caisse_hors_des_pieces_reglees_par_le_releve (CAISSE74) : '
        || en_attente9 || ' étapes — la pièce que le relevé règle déjà ne se paie plus par la caisse', 'observe', 'absente : elles se jouent dès qu''elle y est', 'ok', true);
    end if;
    if remplacees9 > 0 then
      verdicts := verdicts || jsonb_build_object('controle', '232. la préparée 74 caisse_hors_des_pieces_reglees_par_le_releve (CAISSE74) en base : '
        || remplacees9 || ' étapes d''avant elle remplacées par les siennes (232p, 232q)', 'observe', 'remplacée', 'ok', true);
    end if;
    if en_attente8 > 0 then
      verdicts := verdicts || jsonb_build_object('controle', '72. EN ATTENTE de la préparée 61 mouvement_ecrit_garde_sa_date (MOUV-DATE-Q1) : '
        || en_attente8 || ' étapes — la date d''un mouvement classé ne change plus', 'observe', 'absente : elles se jouent dès qu''elle y est', 'ok', true);
    end if;
    if remplacees8 > 0 then
      verdicts := verdicts || jsonb_build_object('controle', '72. la préparée 61 mouvement_ecrit_garde_sa_date (MOUV-DATE-Q1) en base : '
        || remplacees8 || ' étapes d''avant elle remplacées par les siennes (72d, 72e)', 'observe', 'remplacée', 'ok', true);
    end if;
    if remplacees7 > 0 then
      verdicts := verdicts || jsonb_build_object('controle', '290. la préparée 49 numero_de_la_facture_tu_au_client (CAISSE-NUM) en base : '
        || remplacees7 || ' étape d''avant elle remplacée par la sienne (290b)', 'observe', 'remplacée', 'ok', true);
    end if;
    if remplacees > 0 then
      verdicts := verdicts || jsonb_build_object('controle', '170. la migration especes_sans_mouvement (étape C6) en base : '
        || remplacees || ' étape d''avant elle remplacée par la sienne (74c)', 'observe', 'remplacée', 'ok', true);
    end if;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      verdicts := verdicts || jsonb_build_object('controle', '0. le déroulé de l''essai', 'observe', sqlstate || ' ' || sqlerrm, 'ok', false);
    end if;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);

  -- ══ 99. Rien n'est resté ══════════
  select string_agg(n::text, '/') into apres from (values
    ((select count(*) from dossiers)), ((select count(*) from operations_caisse)), ((select count(*) from ecritures_brouillon)),
    ((select count(*) from lignes_bancaires)), ((select count(*) from a_nouveaux)), ((select count(*) from exercices_valides)),
    ((select count(*) from encaissements_factures)), ((select count(*) from encaissements_factures_taux)),
    ((select count(*) from factures_emises)), ((select count(*) from categories)), ((select count(*) from pieces)),
    ((select count(*) from cabinets)), ((select count(*) from cabinet_admins)), ((select count(*) from facture_lignes)),
    ((select count(*) from facture_numerotation)), ((select count(*) from plan_comptable_dossier)),
    ((select count(*) from memberships))
  ) as t(n);
  -- L'écart seul, non plus les comptes de toute la base, qui diraient le volume d'un dossier réel (audit du 29/10/2026).
  verdicts := verdicts || jsonb_build_object('controle', '99. rien n''est resté en base',
    'observe', 'écarts ' || (select string_agg(to_char(ecart_.apres_::bigint - ecart_.avant_::bigint, 'FMSG9999999990'), '/' order by ecart_.rang_) from unnest(string_to_array(avant, '/'), string_to_array(apres, '/')) with ordinality as ecart_(avant_, apres_, rang_)),
    'ok', avant = apres and not exists (select 1 from dossiers where id::text like 'ca155e00-%')
      and not exists (select 1 from cabinet_admins where user_id = client)
      and not exists (select 1 from cabinet_admins where user_id = autre_compte)
      and coalesce(current_setting('jd.caisse', true), '') = '' and coalesce(current_setting('jd.caisse_d_un_lot', true), '') = '');

  perform set_config('essai.caisse', verdicts::text, true);
end $essai$;

-- Un verdict qui n'a pas pu se calculer est une faute, pas un silence. La ligne 0 dit le texte que la base a reçu — par
-- l'outil MCP, qui ajoute sa signature après lui —, pour le comparer au fichier par son empreinte.
select x.controle, x.ok, x.observe from (
  select v.controle, coalesce(v.ok, false) as ok, v.observe
  from jsonb_to_recordset(current_setting('essai.caisse')::jsonb) as v(controle text, ok boolean, observe text)
  union all
  select '0. information : le texte reçu par la base', true, length(t.recu) || ' caractères, empreinte ' || md5(t.recu)
  from (select case when position(E'\n\n-- source: POST /mcp' in current_query()) > 0
                    then left(current_query(), position(E'\n\n-- source: POST /mcp' in current_query()) - 1)
                    else current_query() end as recu) t
) x
order by (regexp_match(x.controle, '^(\d+)'))[1]::int, x.controle;
