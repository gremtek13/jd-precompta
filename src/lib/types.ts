import type { DemandeAcompte } from './acompteDevis'
import type { CodeStatutRecu, MontantRecu } from './cdarRecu'
import type { ModeDUnMouvement } from './modeDeReglement'
import type { ModuleOptionnel } from './modulesDuCabinet'

export type Statut = 'a_valider' | 'validee'
export type TypePiece = 'achat' | 'vente' | 'note_frais' | 'autre'
// D'où vient une pièce : un dépôt (cabinet ou client), un e-mail reçu, l'ancienne synchronisation de Super PDP,
// ou la plateforme agréée du client (son API de flux, dite « API AFNOR », ligne 28.5) — toujours avec son flux
// (flux_hote, flux_id), une contrainte en base l'impose. Un client ne dépose que 'upload' : la policy le lui impose.
export type Source = 'upload' | 'email' | 'superpdp' | 'plateforme'

export interface Dossier {
  id: string
  nom: string
  // NOT NULL en base, mais JAMAIS envoyé à l'insertion : un trigger BEFORE INSERT
  // (`set_cabinet_id_dossier`) le remplit depuis `mon_cabinet_id()`. Il est ici parce que ce type
  // décrit la LIGNE, que toute ligne le porte, et que la sauvegarde le lit explicitement — en
  // l'omettant, le type faisait croire qu'un dossier n'appartient à personne.
  // Le trigger ne fait que REMPLIR (`if new.cabinet_id is null`), il n'écrase pas : c'est ce qui
  // permet à une restauration de rendre un dossier à SON cabinet d'origine et non à celui qui
  // restaure. Même mécanique pour `code_email` (`generate_code_email`), déjà présent plus bas.
  cabinet_id: string
  siret: string | null
  contact_nom: string | null
  contact_email: string | null
  archive: boolean
  created_at: string
  // Tenue par la base à chaque mise à jour (VERS-Q1 (A), migration `version_tenue_par_la_base`, en production depuis le
  // 30/11/2026, 271) : la version qu'une modification retient (lib/versionTenueParLaBase.ts).
  updated_at: string
  code_email: string
  // DÉDUIT de `statut_tva` par un déclencheur en base (`dossiers_deduire_assujetti_tva`) : vrai si et
  // seulement si le dossier est redevable. Il reste lu partout où l'on demande si le dossier récupère la
  // TVA — le montant retenu d'une pièce, la CA3, l'affectation d'une recette du relevé.
  assujetti_tva: boolean
  // Le statut de TVA du dossier (ligne 28.5), qui FAIT FOI : redevable, franchise en base (art. 293 B du
  // CGI) ou exonéré (art. 261 à 261 E). Nul : à préciser — personne n'a encore dit si un dossier non
  // assujetti est en franchise ou exonéré, et on ne le devine pas. La franchise n'est pas une
  // exonération : un franchisé est dans le champ de la facturation électronique, un exonéré non.
  statut_tva: StatutTva | null
  // L'exonération du dossier, dans une liste fermée. Permise à un dossier exonéré, et à un dossier
  // redevable dont une partie de l'activité est exonérée ; nulle ailleurs — la base le refuse.
  article_exoneration: ArticleExoneration | null
  // Un dossier en franchise ou exonéré qui a un numéro de TVA intracommunautaire (décision du cabinet du
  // 08/10/2026) : le numéro se calcule de son SIREN, comme celui d'un redevable, et ses factures sans TVA
  // peuvent partir par une plateforme (règle G1.47 de la DGFiP). Faux sur tout autre statut — la base le refuse.
  numero_tva_attribue: boolean
  // Le régime de TVA d'un dossier assujetti, que l'onglet TVA lit pour préparer la CA3 (voir
  // lib/declarationTva.ts). Trimestrielle par défaut : à partir de 2027 le régime simplifié disparaît
  // et c'est la périodicité de droit sous 1 000 000 € de chiffre d'affaires. `tva_sur_debits` est
  // l'option qui rend la TVA des recettes due à la date de la facture plutôt qu'à l'encaissement.
  tva_periodicite: PeriodiciteTva
  tva_sur_debits: boolean
  // Le modèle comptable du dossier (voir lib/engagement.ts). Trésorerie : une pièce compte à la date de
  // son paiement, c'est la règle du BNC et de la 2035. Engagement : la facture crée une dette ou une
  // créance à sa date, en 401 ou en 411, et le paiement la solde — la tenue d'une société à l'IS ou
  // d'une entreprise au BIC. Il ne se change que tant que le brouillon d'écritures est vide : un
  // déclencheur en base refuse ensuite (`verrouiller_modele_comptable`, errcode 23514).
  mode_comptable: ModeComptable
  // En engagement, le compte crédité par une note de frais que le dirigeant a payée de sa poche.
  compte_notes_de_frais: CompteNotesDeFrais
  code_naf: string | null
  libelle_naf: string | null
  // Adresse de l'émetteur — mention obligatoire sur une facture (voir FacturesTab). Absente du modèle
  // jusqu'à l'ajout de la facturation : nom/siret suffisaient à tout ce qui existait avant.
  adresse: string | null
  // L'identité légale que la facture imprimera (espace client, étape A5a ; MEG1-Q14, hypothèse) : la dénomination (pour un
  // entrepreneur individuel, son nom suivi de « EI »), la ville du greffe après « RCS », la catégorie juridique de l'INSEE
  // au niveau III (lib/categoriesJuridiques.ts) et le capital d'une société, en euros au centime. Écrites par le cabinet
  // seul (la policy `dossiers_update`), lues par le client comme tout son dossier. FACULTATIVES dans ce type : la migration
  // `parametres_facturation` les a posées (`PARAMETRES_FACTURATION_EXPORTES`, lib/parametresFacturation.ts), mais une
  // sauvegarde faite avant elle ne les porte pas — une colonne absente d'une lecture n'est pas une colonne nulle. Depuis A5b2,
  // l'onglet Informations du cabinet les lit et les écrit (lib/identiteLegaleVue.ts), avec le SIRET et l'adresse, en une seule
  // écriture ; une facture les fige à sa validation (A7a) et les imprime (A7b).
  denomination_imprimee?: string | null
  rcs_ville?: string | null
  forme_juridique?: string | null
  capital?: number | null
  // LES AUTRES MENTIONS DE L'IDENTITÉ LÉGALE (C. com., art. R123-237 : liquidation, location-gérance, capital variable,
  // répertoire des métiers, agrément ; A5-Q9 ; étape A7a, migration `mentions_figees`, PRÉPARÉE, pas encore collée) : un
  // texte de cinq cents caractères au plus, que le cabinet seul écrit (la policy `dossiers_update`), et que chaque facture
  // fige à sa validation. FACULTATIVE tant que la migration n'est pas en base ; aucun écran ne l'écrit encore.
  mentions_identite?: string | null
  // LA NATURE DES RECETTES EN ESPÈCES DU CLIENT (ligne 26.6, étape C10 ; CAISSE2-Q2, (B) ; migration `caisse_du_client`,
  // en base et dans l'export depuis le 02/11/2026) : la catégorie de produit (classe 7) du dossier, ou commune, que le cabinet fixe (la policy `dossiers_update`,
  // sous la garde `garder_categorie_recettes_client`), et que la saisie du client prend pour ses recettes ; nulle tant qu'il
  // ne l'a pas fixée. Sans clé étrangère (la restauration écrit les dossiers avant leurs catégories). OBLIGATOIRE depuis
  // l'écran qui l'écrit, l'onglet Accès (C11) ; une sauvegarde d'avant la migration ne la porte pas, et sa restauration la
  // laisse nulle (la colonne n'a pas de valeur par défaut).
  categorie_recettes_client: string | null
  // LES FACTURES DU DOSSIER SONT-ELLES LA SOURCE DE LEURS VENTES ? (chantier EC-Q3, étape VF2 ; migration
  // `source_de_la_vente`, en base et dans l'export depuis le 18/10/2026 ; lib/sourceDeLaVente.ts.) Faux par défaut ; posé
  // par le cabinet (la policy `dossiers_update`) ; irréversible dès qu'une facture source existe
  // (`garder_ventes_par_les_factures`). Aucun écran ne l'écrit avant l'étape VF8b ; les lectures qui typent une ligne entière
  // sur ce type la lisent par `select('*')`, qui la porte.
  ventes_par_les_factures: boolean
  // DEPUIS QUAND (étape VF8a ; migration `reglage_des_ventes`, appliquée le 26/10/2026 ; lib/sourceDeLaVente.ts) : un instant,
  // que la garde du réglage pose quand il monte et efface quand il descend — aucune écriture ne le pose à sa place, hors de
  // la restauration du super-administrateur, qui le réinsère tel qu'il a été. Nul tant que le réglage est faux. OBLIGATOIRE
  // depuis l'étape VF8b, qui la lit (la carte « Source des ventes », lib/basculeDesVentes.ts) : le type décrit la table. Une
  // sauvegarde faite avant la migration ne la porte pas, et se restaure pourtant — la ligne part sans elle, la base la pose
  // nulle (`lotsDEcriture`, sauvegardeVenteFacturee.test.ts) ; la carte lit une colonne absente sans la croire nulle.
  ventes_par_les_factures_depuis: string | null
  // La date de reprise des factures de l'ancien logiciel (A8a, en base depuis le 10/11/2026) : écrite par
  // `fixer_reprise_des_factures` seule ; nulle tant que rien n'est repris.
  reprise_des_factures_le: string | null
  // LA PREMIÈRE ANNÉE QUE LE CABINET TIENT POUR CE DOSSIER (NEUF3-Q3 (A), migration `premiere_annee_tenue`, PRÉPARÉE le 03/12/2026,
  // PAS APPLIQUÉE ; lib/premiereAnneeTenue.ts) : nulle quand il ne l'a pas dite — tout exercice précédent se réclame alors comme
  // hier. Écrite par le cabinet du dossier seul (`dossiers_update`), posée par « Nouveau dossier » à la création, lue aussi par
  // l'accès client (la ligne entière lui est ouverte). FACULTATIVE tant que la migration n'est pas appliquée : une lecture qui ne la
  // porte pas (colonne absente) la laisse `undefined`, que `premiereAnneeTenueDe` lit « non dite » ; elle ne se NOMME dans aucune
  // liste de colonnes d'un `select` avant `PREMIERE_ANNEE_TENUE_PREVUE` levé (les lectures de `dossiers` sont des `select('*')`).
  premiere_annee_tenue?: number | null
}

export interface Categorie {
  id: string
  dossier_id: string | null
  code: string
  libelle: string
  ordre: number
  compte_comptable: string | null
  poste_2035: string | null
}

export type StatutLigneBancaire = 'non_rapprochee' | 'rapprochee' | 'ignoree'

export interface RegleBancaireIgnoree {
  id: string
  dossier_id: string
  motif: string
  created_at: string
  // LE SENS DES MOUVEMENTS QU'ELLE FAIT IGNORER (REGLES-Q1 ; migration `sens_des_regles_ignorees`, en production depuis le
  // 03/11/2026 — lib/sensDesReglesIgnorees.ts) : celui du mouvement qui l'a créée ; nul, les deux sens — toute règle d'avant.
  // La colonne est nulle et sans valeur par défaut : une sauvegarde d'avant, qui ne la porte pas, se restaure nulle.
  sens: SensMouvementBancaire | null
}

// Une règle d'affectation apprise par libellé (ligne 26.6) : les mouvements de ce sens dont le
// libellé contient le motif sont PROPOSÉS à l'affectation dans la catégorie — jamais affectés seuls
// (lib/reglesAffectation.ts). Le motif est normalisé (minuscules sans accents, mots séparés par une
// espace) : la base refuse toute autre forme, et un motif de chiffres seuls en porte au moins cinq.
export type SensMouvementBancaire = 'encaissement' | 'decaissement'

export interface RegleAffectationBancaire {
  id: string
  dossier_id: string
  motif: string
  sens: SensMouvementBancaire
  categorie_id: string
  // Le taux de TVA que la règle propose avec sa catégorie, pour une recette d'un dossier assujetti : le lot
  // le transmet à l'affectation. Nul pour une dépense et sur un dossier non assujetti
  // (`regles_affectation_bancaire_taux_tva`).
  taux_tva: number | null
  created_at: string
}

// Une PART d'un mouvement ventilé sur plusieurs comptes (ligne 26.6) — la table `ventilations_bancaires`.
// Elle va à une catégorie de résultat OU au compte du dirigeant (`part_personnelle`), jamais aux deux ni à
// aucune (`ventilations_bancaires_cible`). Son montant est SIGNÉ COMME LE RELEVÉ — positif, une entrée ;
// négatif, une sortie — et n'est jamais nul ; une part peut aller en sens inverse du mouvement (la
// commission retenue sur une remise de carte bancaire). Une cible ne reçoit qu'une part par mouvement.
export interface VentilationBancaire {
  id: string
  dossier_id: string
  ligne_bancaire_id: string
  categorie_id: string | null
  part_personnelle: boolean
  montant: number
  // Le taux de TVA d'une part de RECETTE sur un dossier assujetti, comme sur un mouvement affecté (voir
  // `LigneBancaire.taux_tva`). Nul pour une part de dépense, pour la part personnelle et sur un dossier non
  // assujetti (`ventilations_bancaires_taux_tva`).
  taux_tva: number | null
  created_at: string
}

// Une PART d'un mouvement qui règle plusieurs pièces (ligne 26) — la table `reglements_groupes`. Elle
// désigne la pièce réglée et le montant qui la règle, SIGNÉ COMME LE RELEVÉ et jamais nul ; son signe est
// celui qui règle la pièce (une sortie pour une facture d'achat, une entrée pour une facture de vente ou
// pour un avoir d'achat). `piece_id` est nul quand la pièce a été supprimée depuis (`on delete set null`) :
// la part garde son montant, et l'application la signale. Une pièce ne reçoit qu'une part par mouvement.
export interface ReglementGroupe {
  id: string
  dossier_id: string
  ligne_bancaire_id: string
  piece_id: string | null
  montant: number
  created_at: string
}

// Une pièce d'un LETTRAGE FAIT À LA MAIN (ligne 32, seconde brique) — la table `lettrages_manuels`. Les pièces
// qui se soldent ensemble sur un compte de tiers sans mouvement bancaire (une facture et son avoir) portent le
// même `groupe`, écrit par `lettrer_pieces`. Rien n'y est stocké du lettrage lui-même : son code et sa date se
// calculent comme ceux d'un lettrage déduit (lib/lettrage.ts), et seulement tant que le groupe se solde encore.
// `piece_id` est nul quand la pièce a été supprimée depuis (`on delete set null`) : l'application le dit.
export interface LettrageManuel {
  id: string
  dossier_id: string
  groupe: string
  piece_id: string | null
  // 401000, 404000, 411000, 455000 ou 467000 (`lettrages_manuels_compte`).
  compte: string
  created_at: string
}

// Contrôle de cohérence d'un relevé bancaire importé : solde d'ouverture + somme des mouvements
// doit donner le solde de clôture. Conservé en base (et non affiché une fois puis jeté) parce qu'un
// relevé incomplet est une information qui doit survivre à la fermeture d'une alerte — voir
// lib/controlesReleves.ts. Décrit la table `controles_releves_bancaires`, colonnes NOT NULL comprises.
export interface ControleReleveBancaire {
  id: string
  dossier_id: string
  // Nul sur les chemins d'import qui ne portent pas de nom de fichier.
  source_fichier: string | null
  solde_initial: number
  solde_final: number
  somme_mouvements: number
  // (solde_initial + somme_mouvements) − solde_final. Positif : le relevé porte plus d'entrées que
  // le solde ne le justifie, donc il manque des sorties (ou des entrées sont en double).
  ecart: number
  coherent: boolean
  periode_debut: string | null
  periode_fin: string | null
  // Le compte bancaire du relevé (MCB1, migration `comptes_bancaires`, en production depuis le 12/11/2026) : NOT NULL en base,
  // posé par le déclencheur quand l'insertion ne le dit pas et que le dossier n'a qu'un compte. OBLIGATOIRE ici depuis le
  // 27/11/2026 : ce type décrit la table. Une lecture par liste de colonnes qui ne le demande pas — ou ne le demande que
  // `COMPTES_BANCAIRES_PREVUS` levé — ne lit pas une ligne entière : son type le dit (`Pick`, `Omit`, `CompteBancaireSiDemande`),
  // et un absent n'est jamais un compte inventé.
  compte_bancaire_id: string
  // La date du solde d'ouverture, gardée avec le contrôle (REL-BQ1-Q2, Q3 et Q6 (A) ; la n° 55 `convention_du_solde_et_couverture_relue`,
  // en production depuis le 18/12/2026, 326) : le matin du premier jour ou la veille au soir, nulle quand ni le fichier, ni
  // l'enchaînement avec le relevé précédent, ni le cabinet ne l'ont dite. FACULTATIVE ici, comme `date_valeur` : les lectures par
  // liste de colonnes du drapeau baissé (l'état d'avant, que les tests jouent encore, et le premier geste d'un retour) ne la
  // demandent pas, et une absente n'est pas une nulle.
  convention_du_solde?: 'matin' | 'veille_au_soir' | null
  // L'empreinte SHA-256 du fichier du relevé, posée à l'import (BANQUENEUF4-Q1 (A) ; la n° 191
  // `empreinte_du_fichier_d_un_releve`, en production depuis le 28/12/2026, 341) : nulle pour un contrôle d'avant, ou sans empreinte calculée. FACULTATIVE, comme
  // la convention : avant la migration la colonne n'est pas en base, et une absente n'est pas une nulle (lib/empreinteDuReleve.ts).
  empreinte_du_fichier?: string | null
  created_at: string
}

/**
 * Le compte bancaire d'un mouvement ou d'un relevé, pour un module qui le lit d'une lecture qui ne le demande que le drapeau
 * `COMPTES_BANCAIRES_PREVUS` levé (lib/comptesBancaires.ts) : absent drapeau baissé — la colonne n'était pas en base, la
 * nommer faisait échouer la lecture —, jamais inventé. Le module qui le reçoit dit ce que vaut un absent (le plus souvent : la
 * règle d'avant MCB, au caractère près). La ligne de la table, elle, le porte toujours (`LigneBancaire`, `ControleReleveBancaire`).
 */
export type CompteBancaireSiDemande = Partial<Pick<LigneBancaire, 'compte_bancaire_id'>>

export interface LigneBancaire {
  id: string
  dossier_id: string
  // Le compte bancaire du mouvement (MCB1, en production depuis le 12/11/2026) : NOT NULL en base, obligatoire ici, comme sur
  // `ControleReleveBancaire` (sa raison là-haut).
  compte_bancaire_id: string
  date: string
  libelle: string
  montant: number
  statut: StatutLigneBancaire
  piece_id: string | null
  // Rattache le mouvement à une échéance de cotisations_declarees plutôt qu'à une pièce — un
  // prélèvement URSSAF/CARPIMKO n'a pas de facture, juste un montant appelé sur un échéancier.
  //
  // MUTUELLEMENT EXCLUSIF AVEC TOUT AUTRE LIEN DU MOUVEMENT — pièce, catégorie, emprunt, ventilation,
  // règlement groupé, compte de bilan, déclaration de TVA —, ET C'EST LA BASE QUI LE TIENT :
  // `lignes_bancaires_un_seul_rapprochement` (au plus un lien non nul parmi huit). Ce commentaire a
  // affirmé du 23/09 au 29/09/2026 qu'aucune contrainte CHECK n'existait : c'était faux, `pg_constraint`
  // la rend depuis le 22/09 au moins (le socle l'exporte déjà), et rien n'avait recoupé l'affirmation
  // avec l'export qui portait la réponse.
  //
  // ET IL S'ÉCRIT (ligne 26.6, étape b, lib/cotisationRapprochee.ts) : posé par `rapprocher_cotisation`
  // AVEC son écriture — le 646000 face à la banque, la CSG-CRDS au 108000 en trésorerie —, retiré avec
  // elle par `retirer_rapprochement_cotisation`. La base tient le reste : un mouvement qui porte une
  // échéance est rapproché et jamais personnel (`lignes_bancaires_cotisation_rapprochee`), et une échéance
  // ne se rapproche que d'un mouvement (`lignes_bancaires_cotisation_unique`).
  cotisation_id: string | null
  // La catégorie d'un mouvement SANS justificatif (ligne 26.6 de la feuille de route) : frais
  // bancaires, encaissements de l'Assurance maladie, remboursements. Le mouvement est alors rapproché,
  // et son écriture — le compte de la catégorie face à la banque — s'écrit AVEC l'affectation, par la
  // fonction SQL `affecter_mouvement_bancaire` (voir lib/affectationBanque.ts). La base refuse une
  // catégorie sur un mouvement non rapproché ou classé en virement personnel
  // (`lignes_bancaires_affectation_rapprochee`).
  categorie_id: string | null
  // Le taux de TVA d'une RECETTE affectée sur un dossier assujetti (20, 10, 5,5 ou 8,5 ; zéro : exonérée
  // ou non imposable), choisi à l'affectation — jamais deviné, un relevé ne le dit pas (voir
  // lib/tvaDuReleve.ts). Nul pour une dépense, sur un dossier non assujetti et sur un mouvement non
  // affecté. Écrit avec l'affectation par `affecter_mouvement_bancaire`, qui l'exige pour une recette d'un
  // dossier assujetti et le refuse ailleurs, effacé avec elle ; la base n'admet pas un taux sans catégorie
  // (`lignes_bancaires_taux_tva`).
  taux_tva: number | null
  // L'emprunt dont le mouvement est une ÉCHÉANCE (une sortie) ou le DÉBLOCAGE (une entrée) — ligne 26.6,
  // étape (a). Écrit avec son écriture par la fonction SQL `rapprocher_echeance_emprunt`, retiré avec
  // elle par `retirer_echeance_emprunt` (voir lib/echeanceEmprunt.ts). Le DÉCOUPAGE validé par le cabinet
  // se garde ici et non seulement dans l'écriture : la 2035 le lit sur le mouvement, comme l'écran du
  // client, qui n'a pas accès aux écritures. Le capital remboursé est le reste du prélèvement.
  // La base tient la forme sans le code (`lignes_bancaires_decoupage_emprunt`) : tout nul sans emprunt ;
  // une échéance porte son numéro (1 à la durée) et des intérêts et une assurance positifs qui tiennent
  // dans le prélèvement ; un déblocage n'a ni numéro, ni intérêts, ni assurance (zéro). Un mouvement
  // rapproché d'un emprunt est rapproché et n'est pas un virement personnel
  // (`lignes_bancaires_emprunt_rapproche`), et une échéance ne se rapproche que d'un mouvement
  // (`lignes_bancaires_echeance_emprunt_unique`).
  emprunt_id: string | null
  emprunt_echeance: number | null
  emprunt_interets: number | null
  emprunt_assurance: number | null
  // Le mouvement est VENTILÉ sur plusieurs comptes (ligne 26.6, étape a) : ses parts sont dans
  // `ventilations_bancaires`, une catégorie de résultat ou la part personnelle chacune, et leur somme
  // est le mouvement. Posé avec les parts et l'écriture par la fonction SQL `ventiler_mouvement_bancaire`
  // (voir lib/ventilationBanque.ts). La base le tient dans les contraintes de la ligne : exclusif d'une
  // pièce, d'une cotisation, d'une catégorie et d'un emprunt (`lignes_bancaires_un_seul_rapprochement`),
  // rapproché et jamais personnel (`lignes_bancaires_ventilation_rapprochee`). Que les parts fassent le
  // montant, seule la fonction le vérifie — un contrôle de l'application dit un écart.
  ventilee: boolean
  // Le mouvement RÈGLE PLUSIEURS PIÈCES (ligne 26) : ses parts sont dans `reglements_groupes`, une pièce
  // et le montant qui la règle chacune, et leur somme est le mouvement. `piece_id` reste nul. Posé avec
  // les parts par la fonction SQL `regler_pieces_par_mouvement` (voir lib/reglementGroupe.ts), retiré avec
  // elles par `retirer_reglement_groupe`. La base le tient comme `ventilee` : exclusif de tout autre lien
  // (`lignes_bancaires_un_seul_rapprochement`), rapproché et jamais personnel
  // (`lignes_bancaires_reglement_groupe_rapproche`).
  reglement_groupe: boolean
  // Le COMPTE DE BILAN d'un mouvement sans justificatif (ligne 26.7) : 580000 pour un virement vers un
  // autre compte du professionnel, 275000 pour un dépôt de garantie versé ou rendu, ou un compte de
  // classe 1 à 5 que le cabinet choisit (voir lib/compteDeBilan.ts). Posé AVEC son écriture — ce compte
  // face à la banque — par la fonction SQL `ecrire_mouvement_compte_bilan`, retiré avec elle par
  // `retirer_mouvement_compte_bilan`. La base tient la forme (`lignes_bancaires_compte_bilan_format` :
  // six à dix chiffres, classe 1 à 5, jamais le 512), un mouvement rapproché et jamais personnel
  // (`lignes_bancaires_compte_bilan_rapproche`), et l'exclusivité avec tout autre lien
  // (`lignes_bancaires_un_seul_rapprochement`). Ni charge ni recette : la 2035 ne le voit pas.
  compte_bilan: string | null
  // La DÉCLARATION DE TVA que ce mouvement paie — une sortie, écrite au 445510 (TVA à décaisser) — ou dont il
  // est le remboursement du crédit — une entrée, écrite au 445830 (ligne 26.8, lib/liquidationTva.ts). Posé
  // AVEC son écriture par la fonction SQL `rapprocher_declaration_tva`, retiré avec elle par
  // `retirer_rapprochement_declaration_tva` ou par `retirer_declaration_tva`, qui remet à traiter tous les
  // mouvements d'une déclaration qu'on retire. La base tient le reste : un mouvement rapproché et jamais
  // personnel (`lignes_bancaires_declaration_tva_rapprochee`), et l'exclusivité avec tout autre lien
  // (`lignes_bancaires_un_seul_rapprochement`). Ni charge ni recette : la 2035 ne le voit pas.
  declaration_tva_id: string | null
  // CLASSÉ PAR SES ENCAISSEMENTS (chantier EC-Q3, étape VF2 ; migration `encaissements_de_la_vente_facturee`, en base et
  // dans l'export depuis le 19/10/2026) : le cabinet a classé ce mouvement par les encaissements de factures sources qu'il
  // justifie, à l'écart des frais près (`classer_mouvement_par_encaissements` et `retirer_classement_par_encaissements`,
  // seules). Exclusif de tout autre lien (`lignes_bancaires_un_seul_rapprochement`), rapproché et jamais personnel
  // (`lignes_bancaires_encaissements_rapproches`) ; un mouvement qui justifie un encaissement d'une facture source ne
  // reçoit aucun autre classement, même avant d'être classé (`garder_mouvement_reserve`). Aucun écran ne le lit avant
  // l'étape VF5 ; les refus qu'il ouvre, lib/encaissementsFactures.ts les dit (`mouvementLibre`).
  encaissements_de_factures: boolean
  // Virement du compte pro vers le compte personnel de l'exploitant — un prélèvement, pas une charge :
  // n'a ni pièce ni échéance à rattacher (voir VirementsTab), exclu des totaux par poste de Clôture.
  // Le mouvement est aussi marqué "ignoree" côté rapprochement dès que ce drapeau passe à true (rien
  // d'autre ne viendra jamais s'y rapprocher).
  prelevement_personnel: boolean
  // Traçabilité de l'import (voir audit ergonomie) : nom du fichier déposé (CSV ou PDF) et ligne brute
  // telle que trouvée dans ce fichier — utile surtout quand libelle est retombé sur le générique
  // "Mouvement bancaire" (colonne Libellé vide sur cette ligne côté banque), pour retrouver de quoi il
  // s'agissait sans devoir rouvrir le relevé d'origine. Nuls sur tout import antérieur à leur ajout.
  source_fichier: string | null
  libelle_brut: string | null
  // L'identifiant du mouvement chez le prestataire de la connexion bancaire (ligne 24 de la feuille de
  // route), préfixé de l'empreinte du compte : c'est lui qui dédoublonne un mouvement récupéré deux fois
  // (`lignes_bancaires_id_externe_unique`, sur le dossier et lui). Nul pour un mouvement importé d'un
  // relevé, CSV ou PDF — deux NULL ne se heurtent pas.
  id_externe: string | null
  // La DATE DE VALEUR que le relevé portait (EXP58-Q4, migration `date_de_valeur_des_mouvements`, PRÉPARÉE ; lib/dateDeValeur.ts) :
  // nulle quand le fichier ne la dit pas ou qu'elle ne se lisait pas, à 92 jours au plus de `date`, avant ou après
  // (`lignes_bancaires_date_valeur_proche`), figée avec le mouvement par la validation de son exercice. Facultative ici :
  // absente avant la migration, et d'une lecture par liste de colonnes qui ne la nomme pas. Aucun moteur ne la lit encore.
  date_valeur?: string | null
  // LE MODE DE RÈGLEMENT que le cabinet a posé sur ce mouvement (EXP58-Q1, migration `mode_de_reglement_des_mouvements`,
  // PRÉPARÉE ; lib/modeDeReglement.ts) : l'un des sept de `lignes_bancaires_mode_reglement_liste`, proposé par le libellé de la
  // banque mais jamais écrit sans son clic — la base ne l'écrit que par `poser_modes_de_reglement` (la restauration
  // exceptée) —, nul tant que rien n'est posé (le FEC écrit alors « Banque »), figé avec le mouvement par la validation de son
  // exercice. Facultatif ici : absent avant la migration, et d'une lecture par liste de colonnes qui ne le nomme pas — une
  // fiche qui ne l'a pas lu n'offre aucun geste (`modeDeLaFiche`).
  mode_reglement?: ModeDUnMouvement | null
  created_at: string
}

export interface TiersCategorie {
  id: string
  dossier_id: string
  tiers_normalise: string
  categorie_id: string
  updated_at: string
}

// Même correspondance tiers → catégorie que TiersCategorie, mais partagée entre tous les dossiers
// d'un cabinet (voir migration tiers_categories_cabinet) — categorie_id y référence toujours une
// catégorie globale. `cabinet_id` manquait ici alors que la colonne existe et est NOT NULL : c'est
// ce qui a laissé écrire un enregistrement sans elle, rejeté à chaque fois par la base.
export interface TiersCategorieCabinet {
  id: string
  cabinet_id: string
  tiers_normalise: string
  categorie_id: string
  updated_at: string
}

export interface SousDossier {
  id: string
  dossier_id: string
  nom: string
  ordre: number
  created_at: string
}

export interface Piece {
  id: string
  dossier_id: string
  uploaded_by: string | null
  source: Source
  storage_path: string
  nom_fichier: string
  // Empreinte SHA-256 du contenu du fichier — sert à détecter un doublon à l'import (voir
  // ImportDossierModal). Nul pour les pièces créées avant l'introduction de ce champ.
  storage_hash: string | null
  date_piece: string | null
  tiers: string | null
  // Les trois montants sont TOUJOURS en euros, y compris pour une pièce libellée en devise
  // étrangère : tout l'aval en dépend — écritures, rapprochement bancaire, FEC, clôture, 2035. La
  // devise d'origine vit dans les trois champs qui suivent (voir lib/devises.ts).
  montant_ht: number | null
  montant_tva: number | null
  montant_ttc: number | null
  // Devise du document (ISO 4217). 'EUR' pour l'écrasante majorité des pièces ; jamais nulle, pour
  // qu'« inconnue » ne soit pas une valeur possible.
  devise: string
  // Montant TTC tel qu'écrit sur le document, dans sa devise, et taux BCE retenu (unités de devise
  // pour 1 EUR). Nuls quand devise vaut 'EUR' — une contrainte en base l'impose, sans quoi deux
  // champs diraient deux choses différentes de la même somme.
  montant_devise: number | null
  taux_change: number | null
  // D'où vient le montant en euros : 'bce' (provisoire, taux de référence à la date de la pièce) ou
  // 'banque' (définitif, repris du mouvement qui l'a payée). Nulle pour une pièce en euros.
  conversion_source: 'bce' | 'banque' | null
  categorie_id: string | null
  sous_dossier_id: string | null
  type_piece: TypePiece
  statut: Statut
  // Score de confiance de l'extraction automatique (haute/moyenne/basse), null pour une pièce jamais
  // passée par extractPiece() (saisie 100% manuelle, ou créée avant l'ajout de ce champ).
  confiance: 'haute' | 'moyenne' | 'basse' | null
  // Id de la facture côté Super PDP — non nul uniquement pour une pièce importée par superpdp-sync ;
  // sert à la déduplication (voir la migration) et à savoir qu'une pièce vient de la facturation
  // électronique plutôt que d'un dépôt (voir source).
  superpdp_invoice_id: number | null
  // Le flux d'une facture reçue de la plateforme agréée du client : l'hôte de la plateforme et l'identifiant
  // qu'elle donne au flux (flowId). Tous deux non nuls si et seulement si la source est 'plateforme' ; ensemble
  // dans un dossier, ils dédoublonnent une facture reçue deux fois (contrainte unique en base).
  flux_hote: string | null
  flux_id: string | null
  // La version lisible (PDF) d'une facture reçue en XML, telle que la plateforme la rend. L'original reste dans
  // storage_path : c'est lui que l'empreinte prouve. Nulle quand l'original se lit déjà.
  lisible_path: string | null
  // L'IDENTITÉ de la facture électronique reçue, telle que son original structuré la dit, lue à l'import : son numéro
  // (BT-1), le SIREN de son vendeur, sa date d'émission (BT-2) et la nature que dit son type (BT-3). Le numéro, le SIREN
  // et l'année sont l'identité d'une facture pour l'administration (règle G1.42) : c'est elle qui relie une vente reçue à
  // la facture que l'application a émise (lib/ventesJumelles.ts). Nulle pour une pièce déposée ; le numéro seul peut
  // être connu. Ce que l'original dit ne se modifie pas (migration identite_des_factures_recues).
  identite_numero: string | null
  identite_siren_vendeur: string | null
  identite_date: string | null
  identite_nature: 'facture' | 'avoir' | null
  // L'EXEMPLAIRE D'UNE FACTURE ÉMISE (chantier EC-Q3, étape VF1a ; migration exemplaires_des_factures, en base et dans
  // l'export depuis le 18/10/2026) : la facture validée du même dossier dont cette pièce de vente est un exemplaire —
  // l'original revenu de la plateforme, ou le PDF —, que le cabinet désigne par `designer_exemplaire_facture` et défait par
  // `defaire_exemplaire_facture`, seules ; figée avec la pièce. Le pont en fait sa quatrième preuve (lib/ventesJumelles.ts).
  // OBLIGATOIRE depuis le premier écran qui la lit (étape VF1b : la fiche d'une pièce, la liste des pièces, la fenêtre des
  // encaissements), comme `FactureEmise.valide_par` l'est devenu à l'étape P4c : un type décrit la table, et une lecture
  // qui ne nomme pas la colonne (la lecture du pont, sans sa désignation) se type sur sa propre sélection
  // (`PiecePourJumelle`), jamais sur celle-ci.
  facture_id: string | null
  // LA VENTE HORS DES FACTURES DE L'APPLICATION (chantier EC-Q3, étape VF6b ; migration `jumelle_inversee`, appliquée le
  // 24/10/2026) : le cabinet DÉCLARE qu'aucune facture validée de l'application n'est la facture de cette vente — une
  // prestation facturée ailleurs, une recette sans facture —, par `declarer_vente_hors_des_factures`, et la retire par
  // `retirer_declaration_hors_des_factures` ; `designer_exemplaire_facture` la remplace. Jamais avec une désignation (une
  // contrainte et la garde) ; dans un dossier basculé, une pièce de vente validée est désignée ou déclarée (G3). OBLIGATOIRE
  // depuis l'étape VF6c, la fiche d'une pièce qui la lit et la dit, comme la colonne l'est en base (NOT NULL, faux par
  // défaut) depuis la migration : une lecture `select('*')` la rend toujours.
  vente_hors_des_factures: boolean
  // LA PART PERSONNELLE D'UNE DÉPENSE (conception 64 ; migration `part_personnelle_des_pieces`) : la
  // raison, la part en centimes TTC signée comme la pièce, la trace du calcul, qui l'a posée et quand ; écrites par
  // `poser_part_des_repas`, `poser_part_d_usage_mixte` et `retirer_part_personnelle` seules. FACULTATIVES dans ce type, à
  // dessein, comme les colonnes de la régularisation d'une échéance : aucune lecture ne les nommait tant que
  // `PART_NON_DEDUCTIBLE_PREVUE` était baissé, et une colonne absente n'est pas une colonne nulle (lib/partNonDeductibleLecture.ts
  // les lit par une liste nommée, le drapeau levé seulement).
  part_personnelle_raison?: 'repas' | 'usage_mixte' | null
  part_personnelle_centimes?: number | null
  repas_nombre?: number | null
  repas_valeur_domicile_centimes?: number | null
  repas_limite_centimes?: number | null
  usage_pro_numerateur?: number | null
  usage_pro_denominateur?: number | null
  part_personnelle_posee_par?: string | null
  part_personnelle_posee_le?: string | null
  created_at: string
  updated_at: string
}

// LE JOURNAL DES DÉSIGNATIONS (chantier EC-Q3, étape VF6b ; VF6-Q3 ; migration `jumelle_inversee`, appliquée le
// 24/10/2026) : une ligne par geste sur la marque d'une pièce de vente — sa désignation exemplaire d'une facture, le retrait
// de cette désignation (un remplacement en écrit deux au même instant), sa déclaration hors des factures de l'application,
// le retrait de celle-ci —, le compte qui l'a fait et l'instant. Écrit par les quatre fonctions du cabinet seules, réinséré
// par la restauration du super-administrateur ; ne se modifie ni ne se supprime hors de la cascade de sa pièce ou de son
// dossier ; lu par le cabinet, jamais par le client. `auteur_id` n'a pas de clé vers `auth.users` : un compte effacé n'efface
// ni ne bloque l'histoire.
export type GesteDuJournal = 'designation' | 'retrait_designation' | 'declaration' | 'retrait_declaration'

export interface DesignationDeLaPiece {
  id: string
  dossier_id: string
  piece_id: string
  geste: GesteDuJournal
  /** La facture d'une désignation ou de son retrait ; nulle pour une déclaration et son retrait. */
  facture_id: string | null
  auteur_id: string
  fait_le: string
}

export interface Pack {
  id: string
  dossier_id: string
  periode_debut: string
  periode_fin: string
  generated_at: string
  generated_by: string
  storage_path_zip: string
  storage_path_excel: string
  nb_pieces: number
  total_ttc: number | null
}

export type SensEcriture = 'debit' | 'credit'
export type StatutEcriture = 'proposee' | 'validee'

// Palier 5 — brouillon comptable : une proposition d'écriture générée à partir d'une pièce validée
// ou d'une ligne bancaire rapprochée. Reste toujours un brouillon (voir le bandeau de l'onglet
// Écritures) — jamais présenté comme une comptabilité tenue, jamais exporté comme définitif.
export interface EcritureBrouillon {
  id: string
  dossier_id: string
  piece_id: string | null
  ligne_bancaire_id: string | null
  date: string
  compte: string
  libelle: string
  montant: number
  sens: SensEcriture
  statut: StatutEcriture
  created_at: string
  // Le bien dont cette écriture est la DOTATION aux amortissements (ligne 26.6, étape b — voir
  // lib/amortissements.ts) : au 31 décembre, sans pièce ni mouvement, justifiée par le tableau
  // d'amortissement. Nul sur toute autre écriture. Clé sans action à la suppression : un bien dont une
  // dotation est écrite ne se retire que par `retirer_immobilisation`, qui emporte ses dotations.
  immobilisation_id: string | null
  // La ligne du cadre 7 (un véhicule pour un exercice) dont cette écriture est le FORFAIT KILOMÉTRIQUE
  // (ligne 26.6, étape b — voir lib/forfaitKilometrique.ts) : au 31 décembre, sans pièce, sans mouvement ni
  // bien, justifiée par le barème. Nul sur toute autre écriture. Clé sans action à la suppression : un
  // véhicule dont le forfait est écrit ne se retire que par `retirer_vehicule`, qui emporte son forfait.
  vehicule_id: string | null
  // La déclaration de TVA dont cette écriture est la LIQUIDATION (ligne 26.8 — voir lib/liquidationTva.ts) : au
  // dernier jour de la période, sans pièce, ni mouvement, ni bien, ni véhicule, justifiée par la CA3. Nul sur toute
  // autre écriture. Clé sans action à la suppression : une déclaration ne se retire que par
  // `retirer_declaration_tva`, qui emporte sa liquidation.
  declaration_tva_id: string | null
  // L'échéance de cotisation PAYÉE DEPUIS LE COMPTE PERSONNEL de l'exploitant dont cette écriture est le paiement
  // (ligne 26.6 — voir lib/cotisationPersonnelle.ts) : à la date du paiement, sans pièce, ni mouvement, ni bien, ni
  // véhicule, ni déclaration. Nul sur toute autre écriture — une échéance rapprochée s'écrit par son mouvement. Clé en
  // cascade : supprimer l'échéance emporte son écriture, et la base ne la laisse écrire, modifier ou retirer qu'avec ce
  // paiement.
  cotisation_id: string | null
  // L'ENCAISSEMENT, ou la FACTURE, d'une vente facturée que l'écriture porte (chantier EC-Q3, étape VF4 ; colonnes posées
  // par la migration `source_de_la_vente`, en base et dans l'export depuis le 18/10/2026) : écrites par la seule fonction
  // de la vente facturée, sous son réglage, ou réinsérées par la restauration du super-administrateur
  // (`garder_ecriture_vente_facturee`). Nulles sur toute autre écriture, et sur toutes jusqu'à VF4, qui les écrira. Clés
  // sans action à la suppression : un encaissement, une facture validée ne disparaissent qu'avec leur dossier.
  encaissement_id: string | null
  facture_id: string | null
  // Ce que porte une écriture VALIDÉE (ligne 26.6, étape d — voir supabase/essais/validationExercice.sql) :
  // sa date de validation, son journal et son numéro définitif, et les champs du FEC qui se lisaient ailleurs
  // — la référence et la date de sa pièce, le libellé de son compte, son compte auxiliaire —, pour que le FEC
  // d'un exercice validé se relise depuis elle seule. Tous nuls sur une écriture proposée, tous posés (le
  // compte auxiliaire excepté) sur une écriture validée : la contrainte `ecritures_brouillon_validation_complete`
  // le tient en base, et une écriture validée ne se modifie plus.
  valide_le: string | null
  journal_code: JournalCode | null
  numero_ecriture: number | null
  piece_ref: string | null
  piece_date: string | null
  compte_lib: string | null
  comp_aux_num: string | null
  comp_aux_lib: string | null
  // L'OPÉRATION DE CAISSE dont cette écriture est l'écriture (ligne 26.6, étape C2 ; migration `caisse`, préparée hors de
  // l'export, appliquée avec ce lot) : écrite avec son opération par les fonctions de la caisse seules, sous le réglage de
  // CETTE opération, ou réinsérée par la restauration du super-administrateur (`garder_ecriture_de_caisse`) ; aucune autre
  // source, la pièce admise pour la contrepartie d'un paiement (`ecritures_brouillon_caisse_sans_autre_source`). Clé en
  // cascade : l'écriture n'existe que par son opération. FACULTATIVE dans ce type jusqu'à l'étape C3, et c'est la vérité
  // des deux côtés de la migration : avant elle, `select('*')` ne rend pas la colonne ; après, il la rend, nulle sur toute
  // autre écriture. Elle devient obligatoire avec le premier moteur qui la lit (C3), comme `pieces.facture_id` l'est
  // devenue avec le premier écran qui la lisait (VF1b).
  operation_caisse_id?: string | null
  // LE COMPTE BANCAIRE DONT CETTE ÉCRITURE OUVRE LE 512 PROPRE, au 1er janvier, d'après son relevé de la veille (ligne 26.6,
  // MCB5, sixième partie ; MCB-Q7 ; migration `ouverture_eclatee_par_compte`, en production depuis le 27/11/2026 — lib/ouvertureEclatee.ts) :
  // écrite par `ecrire_ouverture_eclatee` seule, sans autre source, datée d'un 1er janvier. FACULTATIVE, et c'est la vérité
  // des deux côtés de la migration : avant elle, `select('*')` ne rend pas la colonne ; après, il la rend, nulle sur toute
  // autre écriture. Une écriture qui ne la porte pas se lit comme hier, au caractère près.
  ouverture_compte_bancaire_id?: string | null
  // LE COMPTE BANCAIRE AJOUTÉ DONT CETTE ÉCRITURE EST LE SOLDE D'OUVERTURE, au jour de sa date d'ouverture, d'après le relevé
  // qui commence ce jour (BANQUE-NEUF-Q1 (A), conception 72 ; préparée n° 69 `solde_d_ouverture_d_un_compte_ajoute`, pas appliquée —
  // lib/soldeDOuvertureDUnCompteAjoute.ts, `SOLDE_D_OUVERTURE_PREVU` baissé) : écrite par `ecrire_solde_d_ouverture` seule, sans
  // autre source. FACULTATIVE, comme l'ouverture éclatée : avant la migration, `select('*')` ne rend pas la colonne.
  compte_bancaire_ajoute_id?: string | null
  // LA RÉGULARISATION D'INVENTAIRE dont cette écriture est la constatation (31 décembre) ou l'extourne (1er janvier suivant)
  // (ligne 35, INV2 ; migration `operations_d_inventaire`, préparée, pas appliquée — lib/inventaire.ts, `INVENTAIRE_PREVU`) :
  // écrite par `enregistrer_operation_inventaire` seule, sans autre source (`ecritures_brouillon_inventaire_sans_autre_source`).
  // FACULTATIVE, et c'est la vérité des deux côtés de la migration : avant elle, `select('*')` ne rend pas la colonne ; après,
  // il la rend, nulle sur toute autre écriture.
  operation_inventaire_id?: string | null
  // LE STOCK DE CLÔTURE dont cette écriture est l'annulation du stock initial ou la constatation du stock final (ligne 36,
  // LIA2 ; migration `stocks_de_cloture`, préparée, pas appliquée — lib/stocks.ts) : écrite par `enregistrer_stock_de_cloture`
  // seule, datée du 31 décembre, sans autre source (`ecritures_brouillon_stock_sans_autre_source`). FACULTATIVE, et c'est la
  // vérité des deux côtés de la migration : avant elle, `select('*')` ne rend pas la colonne ; après, nulle sur toute autre
  // écriture.
  stock_de_cloture_id?: string | null
  // L'AFFECTATION DU RÉSULTAT (lignes 33 et 45, AFF2 ; migration `affectation_du_resultat`, préparée) : la décision dont
  // cette ligne est l'écriture, écrite par `enregistrer_affectation` seule. Facultative : absente avant la migration.
  affectation_id?: string | null
  // L'ÉCRITURE LIBRE DE L'EXPERT-COMPTABLE dont cette ligne est la constatation, ou l'extourne au 1er janvier suivant (ligne
  // 26.9, EL2 ; migration `ecritures_libres`, préparée, pas appliquée — lib/ecritureLibre.ts, `ECRITURES_LIBRES_PREVUES`) : écrite
  // par `enregistrer_ecriture_libre` seule, sans autre source (`ecritures_brouillon_libre_sans_autre_source`). FACULTATIVE, et
  // c'est la vérité des deux côtés de la migration : avant elle, `select('*')` ne rend pas la colonne ; après, nulle sur toute
  // autre écriture.
  ecriture_libre_id?: string | null
  // LA SORTIE D'UNE IMMOBILISATION dont cette ligne est l'écriture (complément de dotation jusqu'à la veille, sortie de l'actif,
  // prix ; conception 63, § 8 ; migration `ecritures_des_sorties`, n° 30, rangée dans l'export avec son application en production,
  // `ECRITURES_DES_SORTIES_PREVUES` levé) : écrite
  // par `ecrire_sortie_d_immobilisation` seule, sans autre source. FACULTATIVE, comme `ecriture_libre_id` : avant la migration,
  // `select('*')` ne rend pas la colonne ; après, nulle sur toute autre écriture.
  sortie_id?: string | null
  // LES QUATRE CHAMPS DU FEC D'UN BNC EN TRÉSORERIE, FIGÉS À LA VALIDATION (ligne 26.6, étape e ; lot FEC22b ; migration
  // `champs_bnc_du_fec`, en base et dans l'export depuis le 02/11/2026 — voir lib/champsBncFiges.ts) : la date et le mode
  // du règlement, la nature de l'opération (une par écriture), le poste de la 2035 d'une ligne de charge ou de produit
  // (NatOp se recompose « nature — poste », `natOpFigee`), l'identification du client (le numéro d'une facture validée du
  // dossier, ou le SIREN de son client — jamais un nom). Posés par `valider_exercice` seule, dans leurs listes fermées, ou
  // nuls ; nuls sur une écriture proposée (`ecritures_brouillon_champs_bnc_du_fec`). OBLIGATOIRES depuis la bascule du
  // jour de l'application (02/11/2026) : `select('*')` les rend, nuls sur toute écriture que la validation n'a pas figée
  // avec eux, et une fabrique qui construit une `EcritureBrouillon` les pose à nul.
  date_reglement: string | null
  mode_reglement: string | null
  nature_operation: string | null
  poste_rattache: string | null
  identification_client: string | null
}

// Les journaux du FEC : achats, ventes, banque et opérations diverses. Les à-nouveaux ont le leur (AN), qui
// n'est pas un journal du brouillon.
export type JournalCode = 'AC' | 'VE' | 'BQ' | 'OD'

// Solde d'ouverture d'un compte de bilan, repris de la balance d'un dossier venu d'un autre logiciel
// (voir lib/aNouveaux.ts). Toutes les lignes d'un dossier portent la même date — un 1er janvier — et
// la même balance source : la base le garantit (trigger `a_nouveaux_une_seule_ouverture`), et
// `enregistrer_a_nouveaux` les remplace en une seule transaction, en refusant un jeu déséquilibré.
// À part du brouillon, et c'est voulu : une écriture du brouillon a une pièce, un à-nouveau a une
// balance pour justificatif. Les mêler aurait fait crier « sans justificatif » tous les contrôles.
export interface ANouveau {
  id: string
  dossier_id: string
  date: string
  // Le compte de l'application : un compte de banque de la balance (512…) est ramené au compte banque.
  compte: string
  // Le numéro lu dans la balance. Nul sur la ligne du résultat, que l'application calcule.
  compte_origine: string | null
  libelle: string
  sens: SensEcriture
  montant: number
  source_nom: string
  // SHA-256 du fichier de balance : la preuve de ce qui a été repris, comme pour une pièce.
  source_empreinte: string
  created_at: string
  // Ce que le FEC lit d'un à-nouveau, posé quand l'exercice qu'il ouvre est validé : le libellé de son compte
  // et celui de son écriture. Nuls tous deux avant, posés tous deux après (`a_nouveaux_validation_complete`).
  compte_lib: string | null
  ecriture_lib: string | null
}

// Solde d'ouverture d'un exercice qui suit un exercice VALIDÉ dans l'application (ligne 34, voir
// lib/reportDesSoldes.ts) : un solde de fin de l'exercice validé, écrit par `valider_exercice` dans le même clic,
// daté du 1er janvier suivant. À part de `ANouveau`, qui reste l'ouverture d'un dossier REPRIS — une seule date, que
// beaucoup de règles lisent comme celle de la reprise. Les deux ne couvrent jamais le même exercice, et le FEC, la
// balance et la piste d'audit d'un exercice les lisent sous la même forme (`ouvertureDeLExercice`). Figé dès son
// écriture (déclencheur `soldes_reportes_ecrits_par_la_validation`).
export interface SoldeReporte {
  id: string
  dossier_id: string
  // Le 1er janvier de l'exercice qu'il ouvre.
  date: string
  // Classes 1 à 5 seulement : les comptes de résultat sont devenus le résultat (101000, 120000 ou 129000).
  compte: string
  // Le libellé que l'exercice validé a figé pour ce compte, ou celui que le report lui donne (« Capital
  // individuel », le résultat avec son exercice).
  libelle: string
  sens: SensEcriture
  montant: number
  // « Exercice AAAA validé » : sa pièce dans le FEC.
  source_nom: string
  // L'empreinte de l'exercice validé dont il vient (`exercices_valides.empreinte`) : le maillon entre la fin d'un
  // exercice et le début du suivant.
  source_empreinte: string
  created_at: string
  // Ce que le FEC lit de lui, posé quand l'exercice qu'il ouvre est validé, comme pour un à-nouveau.
  compte_lib: string | null
  ecriture_lib: string | null
}

// La profession, au sens des règles de l'Urssaf pour les praticiens et auxiliaires médicaux
// conventionnés : c'est elle qui décide de la prise en charge par l'Assurance maladie et du taux de
// la CURPS. Infirmiers, masseurs-kinésithérapeutes, orthophonistes, orthoptistes et
// pédicures-podologues sont des auxiliaires médicaux.
export type ProfessionPamc =
  | 'auxiliaire_medical'
  | 'sage_femme'
  | 'medecin_secteur_1'
  | 'medecin_secteur_2'
  | 'chirurgien_dentiste'

// Toute profession que le volet social porte : celles des praticiens conventionnés, et (ligne 27.1, RET-Q1) une profession
// libérale réglementée rattachée à la CIPAV — architecte, ostéopathe, psychologue… (la liste : `METIERS_CIPAV`,
// lib/voletSocialPamc.ts). La base l'accepte depuis la migration `professions_cipav`, en production le 11/11/2026
// (supabase/schema/20261111130000_professions_cipav.sql) ; l'écran l'offre sous `PROFESSIONS_CIPAV_PREVUES`, levé.
export type ProfessionLiberale = ProfessionPamc | 'liberal_cipav'

// Les chiffres du volet social d'un praticien conventionné pour un exercice (voir
// lib/voletSocialPamc.ts), gardés parce qu'ils viennent du relevé SNIR et non de la comptabilité.
// Un montant absent (null) veut dire « pas encore saisi », jamais zéro : un zéro se saisit.
export interface VoletSocialPamc {
  id: string
  dossier_id: string
  annee: number
  profession: ProfessionLiberale | null
  // Remplaçant exclusif au 1er janvier : pas de CURPS, et DSAV porte les rétrocessions reçues.
  remplacant: boolean
  // DSCS. Absent : l'application reprend la ligne 4 de la 2035-A (recettes nettes).
  recettes_brutes: number | null
  // DSAV, honoraires de l'activité conventionnée du relevé SNIR.
  honoraires_conventionnes: number | null
  // DSAW, dépassements d'honoraires du relevé SNIR.
  depassements: number | null
  // DSAT, recettes perçues en structures de soins (EHPAD, SSIAD, HAD, CMPP…).
  recettes_structures: number | null
}

// Nature d'un bien immobilisé (téléphone, véhicule, mobilier...) — elle suggère une durée
// d'amortissement usuelle à l'enregistrement d'une immobilisation, et elle porte le COMPTE de classe 2 du
// bien, d'où se déduit son compte d'amortissement (`compteAmortissement`, lib/amortissements.ts) : c'est
// lui que la dotation crédite. Les catégories de dépense (Achats fournisseurs, Autre...) ne s'y prêtent
// pas, un téléphone et une voiture tombant souvent dans la même catégorie de dépense alors qu'ils n'ont
// pas la même durée d'usage. dossier_id null = règle partagée par tous les dossiers, sinon spécifique à
// un dossier.
export interface NatureImmobilisation {
  id: string
  dossier_id: string | null
  libelle: string
  duree_annees_defaut: number
  ordre: number
  // Immobilisation incorporelle (20…) ou corporelle (21…), six chiffres — la base le vérifie.
  compte_immobilisation: string
}

// Palier 5, brique 2 — registre des immobilisations. Une pièce validée dépassant le seuil peut être
// enregistrée ici plutôt que traitée comme une charge courante ; la durée d'amortissement est une
// suggestion de la nature, l'arbitrage réel restant à l'expert-comptable. L'amortissement est
// LINÉAIRE, PRORATA TEMPORIS depuis la mise en service (lib/amortissements.ts) : c'est le calcul que la
// 2035 compte en case CH et que la base vérifie quand la dotation s'écrit.
export interface Immobilisation {
  id: string
  dossier_id: string
  piece_id: string | null
  nature_id: string | null
  libelle: string
  // Au centime : la base le garantit, le calcul la prenant en centimes entiers.
  valeur: number
  date_acquisition: string
  // Le point de départ de l'amortissement. Nulle, c'est la date d'acquisition (`miseEnService`).
  date_mise_en_service: string | null
  duree_annees: number
  created_at: string
  // LE CUMUL REPRIS (EXP58-Q5, la migration préparée `cumul_repris_des_biens`) : le cumul des amortissements du bien au 31
  // décembre `cumul_repris_au`, celui de l'ancien tableau, au centime, de zéro à la valeur ; les deux ensemble ou aucun. Nuls,
  // le plan part de la mise en service ; portés, il continue depuis eux (`amortissementCumuleCentimes`). Facultatifs ici :
  // absents de la ligne tant que la migration n'est pas appliquée.
  cumul_repris?: number | null
  cumul_repris_au?: string | null
}

// Palier 5, brique 4 — suivi des cotisations sociales URSSAF. Le montant_csg_crds est saisi
// séparément du montant total appelé car un appel URSSAF cumule plusieurs cotisations (maladie,
// retraite, CSG-CRDS...) — seule la part CSG-CRDS visible sur le décompte peut être ventilée
// déductible/non déductible, jamais le montant appelé dans son ensemble.
// Les listes fermées de la migration `regularisation_des_cotisations` (ses contraintes `…_organisme_liste`, `…_nature_liste`).
export type OrganismeCotisation =
  | 'urssaf' | 'carmf' | 'carcdsf' | 'carpimko' | 'cavp' | 'carpv' | 'cavec' | 'cavom' | 'cavamac' | 'cipav' | 'cprn' | 'cnbf'
export type NatureCotisation = 'provisionnelle' | 'regularisation' | 'acompte'

export interface CotisationDeclaree {
  id: string
  dossier_id: string
  echeance: string
  montant_appele: number
  montant_verse: number | null
  montant_csg_crds: number | null
  // Une échéance CARPIMKO peut apparaître dans une section "ÉCHÉANCIER PRÉVISIONNEL" (estimation pour
  // l'année suivante, pas encore un appel officiel) plutôt que l'échéancier confirmé — prélevée telle
  // quelle par la caisse en pratique, donc suivie comme les autres plutôt qu'ignorée, mais signalée
  // pour ne pas la confondre avec un montant définitif. Repassée à false quand l'appel définitif
  // arrive et corrige le montant (voir CotisationsTab.creerEcheancesProposees).
  previsionnel: boolean
  // Qui appelle l'échéance, l'année au titre de laquelle elle est due, sa nature (ligne 27, TNS-Q2) ; nul : non dit. Les
  // colonnes de la migration `regularisation_des_cotisations`, en production depuis le 07/11/2026 (texte, entier, texte,
  // numeric, toutes nullables, sans défaut). FACULTATIVES dans ce type, à dessein : une lecture qui ne les nomme pas (une
  // liste de colonnes, l'état baissé de `REGULARISATION_DES_COTISATIONS_EXPORTEE`, encore éprouvé) ne les porte pas, et
  // une colonne absente n'est pas une colonne nulle — `lueAvecSaDescription` (lib/gestesDesEcheances.ts) le juge sur la
  // ligne lue. « provisionnelle » n'est pas `previsionnel` : l'Urssaf l'appelle, sur un revenu antérieur.
  organisme?: OrganismeCotisation | null
  annee_payee?: number | null
  nature?: NatureCotisation | null
  // Sur une provisionnelle ou un acompte, la part de son montant APPELÉ qui régularise l'année d'avant l'année payée
  // (TNS-Q2-B), signée : positive, un complément compris dans l'appel ; négative, un trop-versé imputé sur lui. Nul : aucune.
  part_regularisation?: number | null
  // La part que l'Urssaf appelle au titre de la contribution à la formation professionnelle et de la CURPS (EXP58-Q6 et
  // EXP58-Q7, lib/autresImpotsDesCotisations.ts) : saisie en positif, au centime, son sens celui de l'échéance ; écrite au
  // compte du rôle `autres_impots` et comptée en BS. Nul : aucune. FACULTATIVE dans ce type, comme les quatre colonnes de la
  // régularisation : la migration `autres_impots_des_cotisations` (en production depuis le 19/11/2026, 243) l'a posée, mais
  // l'état baissé du drapeau, gardé tant que son code existe, se lit sans elle — et une colonne absente n'est pas une colonne
  // nulle.
  montant_autres_impots?: number | null
  created_at: string
  // Le jour où l'exploitant l'a payée DEPUIS SON COMPTE PERSONNEL (ligne 26.6 — voir lib/cotisationPersonnelle.ts) :
  // un apport, écrit face au compte du dirigeant, et la date à laquelle la 2035 la compte. Nul sinon, et toujours nul
  // sur une échéance qu'un mouvement paie. Seule `enregistrer_paiement_personnel_cotisation` le pose, avec son
  // écriture ; tant qu'il est posé, les montants de l'échéance ne changent plus.
  paiement_personnel_le: string | null
}

// LES PARAMÈTRES DES COTISATIONS (ligne 27, TNS-Q1 et TNS-Q4 ; la migration `parametres_des_cotisations`, en production
// depuis le 07/11/2026). Le début d'activité d'un dossier, à part de `dossiers` (que le client lit) : une ligne au plus
// par dossier (`debuts_d_activite_un_par_dossier`), sa date nulle tant qu'elle n'est pas dite ; il se corrige encore
// après une validation. L'application l'écrit par `enregistrer_parametres_des_cotisations`, contre les valeurs lues.
export interface DebutDActivite {
  id: string
  dossier_id: string
  date_debut: string | null
  created_at: string
  updated_at: string
}

// Les paramètres d'un exercice : l'ACRE et le « taux dentiste » du relevé SNIR (0 à 1, au centième), nuls tant qu'ils ne
// sont pas dits ; une ligne par dossier et par exercice (`parametres_des_cotisations_un_par_exercice`, de 2025 à 2100),
// figée avec l'exercice validé.
export interface ParametresDesCotisations {
  id: string
  dossier_id: string
  annee: number
  acre: boolean | null
  taux_dentiste: number | null
  created_at: string
  updated_at: string
  // Les deux cases d'un médecin (RET-Q2, migration `cumul_et_dispense_du_medecin`, en production depuis le 15/11/2026) :
  // nulles tant que le cabinet ne les a pas dites.
  cumul_emploi_retraite: boolean | null
  dispense_complementaire: boolean | null
  // L'exonération des cotisations de retraite 2025 d'un médecin en cumul exerçant en zone d'intervention prioritaire (RET2-Q2,
  // migration `exoneration_en_zone_prioritaire`, en production depuis le 17/11/2026) : en base, mais facultative ici tant que la
  // lecture d'avant (`EXONERATION_EN_ZONE_PRIORITAIRE_PREVUE` baissé) existe — elle ne la nomme pas ; nulle tant que le
  // cabinet ne l'a pas dite, nulle hors de 2025 (`parametres_des_cotisations_exoneration_de_2025`), « oui » avec le cumul
  // seulement (`parametres_des_cotisations_exoneration_en_cumul`).
  exoneration_zone_prioritaire?: boolean | null
}

// Détail par poste (Achats, Loyer, Assurance...) d'un repère annuel — complète le CA et les
// cotisations sociales de ReferenceAnnuelle par les "autres charges", pour comparer une année sur
// l'autre poste par poste plutôt qu'en un seul total. Indépendant de ReferenceAnnuelle (pas besoin
// que celle-ci existe pour ce faire) : calculé automatiquement en réutilisant le regroupement par
// poste_2035 déjà utilisé dans l'onglet Clôture si l'année est dans ce dossier, ou saisi à la main
// (poste libre, pas de liste imposée) sinon.
export interface ReferencePosteAnnuel {
  id: string
  dossier_id: string
  annee: number
  poste: string
  montant: number
  created_at: string
  // La version de la ligne, tenue par la base à chaque mise à jour (RETVERS-Q1, `version_tenue_des_reperes_et_du_previsionnel`,
  // 273) : l'Estimation la retient en filtre de ce qu'elle réécrit (lib/versionDesReperes.ts).
  updated_at: string
}

export type SourceReference = 'calculee' | 'saisie_manuelle'

// Repère annuel (CA + total cotisations sociales) utilisé pour l'estimation des charges de l'année en
// cours. "calculee" quand l'année est entièrement dans l'appli (sommée automatiquement depuis les
// pièces/cotisations de ce dossier) ; "saisie_manuelle" quand le cabinet transcrit les chiffres de la
// 2035 réellement déposée par le client, faute d'historique applicatif pour cette année-là.
export interface ReferenceAnnuelle {
  id: string
  dossier_id: string
  annee: number
  chiffre_affaires: number | null
  total_cotisations_sociales: number | null
  // Bénéfice/résultat net déjà officiellement déclaré sur une 2035 réelle — jamais calculé par
  // l'appli (ce serait précisément le calcul qu'on refuse de faire ailleurs), uniquement transcrit à
  // la main ou lu depuis le document. "calculee" ne le renseigne jamais.
  resultat_net: number | null
  source: SourceReference
  notes: string | null
  created_at: string
  // La version de la ligne, tenue par la base à chaque mise à jour (RETVERS-Q1, `version_tenue_des_reperes_et_du_previsionnel`,
  // 273) : l'Estimation la retient en filtre de ce qu'elle réécrit (lib/versionDesReperes.ts).
  updated_at: string
}

// La périodicité de la CA3 d'un dossier assujetti (voir lib/declarationTva.ts).
export type PeriodiciteTva = 'mensuelle' | 'trimestrielle'

// Le statut de TVA d'un dossier (`dossiers.statut_tva`, contrainte `dossiers_statut_tva_check`).
export type StatutTva = 'redevable' | 'franchise' | 'exonere'
// Les exonérations reconnues (`dossiers_article_exoneration_check`) : les soins (CGI, art. 261, 4, 1°),
// l'enseignement et la formation professionnelle (261, 4, 4° a), les cours particuliers (261, 4, 4° b),
// l'assurance et la réassurance (261 C, 2°).
export type ArticleExoneration = 'cgi_261_4_1' | 'cgi_261_4_4_a' | 'cgi_261_4_4_b' | 'cgi_261_c_2'

export type ModeComptable = 'tresorerie' | 'engagement'
// Le compte du dirigeant d'un dossier : celui de l'un des rôles `associe` (455, compte courant d'un dirigeant associé
// d'une société), `exploitant` (108, l'exploitant d'une entreprise individuelle) ou `autres_debiteurs_crediteurs` (467,
// divers comptes débiteurs et produits à recevoir) DU PLAN DU DOSSIER — validé par lui (`modeleDuDossier`,
// lib/engagement.ts ; `roleDuDirigeant`, lib/planComptable.ts), et non plus l'un de trois numéros écrits ici (ligne 43,
// étape PC3). La base le borne encore aux trois défauts (`dossiers_compte_notes_de_frais_check`) jusqu'à l'étape PC4.
export type CompteNotesDeFrais = string

export interface DeclarationTva {
  id: string
  dossier_id: string
  periode_debut: string
  periode_fin: string
  // La TVA nette DE LA PÉRIODE telle que déposée : TVA brute (ligne 16) moins TVA déductible de la
  // période (lignes 19 à 21), sans le crédit reporté de la déclaration précédente — c'est ce qui se
  // compare au calcul de la même période (voir lib/declarationTva.ts). Négative sur une période en crédit.
  tva_declaree: number
  // Le crédit reporté de la déclaration précédente et porté sur celle-ci (ligne 22). C'est de lui
  // qu'on déduit le crédit que cette déclaration reporte à son tour (ligne 27).
  credit_anterieur: number
  // Le remboursement de crédit demandé (ligne 26, formulaire 3519), en euros : la liquidation le porte au
  // 445830, que le virement du Trésor solde, et il ne se reporte pas sur la déclaration suivante.
  remboursement_demande: number
  date_declaration: string | null
  notes: string | null
  created_at: string
  // CE QUE LA LIQUIDATION SOLDE (ligne 26.8, lib/liquidationTva.ts) : la CA3 telle qu'elle a été enregistrée,
  // case par case et en euros entiers (les clés de `CasesCa3`, lib/declarationTva.ts), et les montants EXACTS de
  // TVA, au centime, que la liquidation retire des comptes 445710, 445660 et 445620 — ceux que le brouillon porte
  // pour les pièces et les recettes du relevé que la CA3 compte. Tous nuls pour une déclaration SAISIE À LA MAIN,
  // qui n'existe que pour une période antérieure à l'ouverture d'un dossier repris : sa TVA est dans les
  // à-nouveaux. La base tient les deux formes (`declarations_tva_liquidation_complete`).
  cases: Readonly<Record<string, number>> | null
  tva_collectee: number | null
  tva_deductible: number | null
  tva_deductible_immobilisations: number | null
}

export type CategorieDocument = 'releve_bancaire' | 'cotisation' | 'attestation' | 'autre'

// Archive des documents qui ne sont ni des pièces d'achat/vente (pas de HT/TVA/TTC à extraire) ni des
// lignes bancaires : relevés de compte, attestations d'assurance/fiscales, appels de cotisation avant
// rattachement à une échéance. Classés automatiquement à l'import en masse (voir la classification
// côté extract-piece), reclassables à la main depuis l'onglet Documents.
export interface DocumentDivers {
  id: string
  dossier_id: string
  sous_dossier_id: string | null
  storage_path: string
  storage_hash: string | null
  nom_fichier: string
  categorie: CategorieDocument
  // Rattaché à une échéance de cotisations_declarees une fois pointé depuis l'onglet Cotisations —
  // reste dans cette table (pas déplacé) pour que le rattachement soit réversible.
  attached_to_cotisation_id: string | null
  created_at: string
  // Le compte qui a déposé le document (B6a, `case_dossier_de_l_acces`, 296 : `auth.uid()` par défaut, nul pour ce qui
  // précède la migration) ; B6c en fera la lecture d'un accès sans « Dossier ». FACULTATIF : une lecture par liste de
  // colonnes ne le demande pas, et une sauvegarde d'avant la migration ne le porte pas.
  deposant?: string | null
}

// La note interne du cabinet sur une pièce ou un document (migration notes_internes_du_cabinet, espace client P0) :
// dans une table que le cabinet du dossier SEUL lit et écrit — aucune branche pour un accès client, pas même sur son
// propre dossier. Exactement une cible (contrainte en base), une note au plus par cible. Effacée à l'écran, elle reste
// une ligne au texte vide : l'écran ne la retire jamais. `updated_at` est posée par la base à chaque modification.
export interface NoteInterne {
  id: string
  dossier_id: string
  piece_id: string | null
  document_id: string | null
  texte: string
  created_at: string
  updated_at: string
}

// Un commentaire porté sur une pièce ou un document déposé — voir lib/commentaires.ts pour ce qui le
// justifie. Exactement un de `piece_id` / `document_id` est renseigné (contrainte en base).
export interface PieceCommentaire {
  id: string
  dossier_id: string
  piece_id: string | null
  document_id: string | null
  auteur_id: string | null
  // Qui parle. Déduit du droit de l'auteur sur le dossier au moment de l'écriture, jamais déclaré
  // par l'écran : « le client dit que » et « l'opérateur suppose que » n'ont pas le même poids.
  origine: 'client' | 'cabinet'
  texte: string
  created_at: string
}

// La pièce proposée comme justificatif d'un mouvement du relevé (espace client, étape P7, migration banque_du_client) —
// par le cabinet ou par un accès qui porte la case « Banque », et par `proposer_justificatif` seule. Elle n'écrit rien
// dans le relevé : le rapprochement reste au cabinet. Elle ne se modifie ni ne se supprime : elle se RETIRE
// (`retirer_proposition`), une fois, `retire_le` et `retire_par` ensemble ; elle part avec sa pièce, son mouvement ou
// son dossier. Une seule proposition active d'une pièce pour un mouvement. L'origine est déduite de l'appelant.
export interface JustificatifPropose {
  id: string
  dossier_id: string
  ligne_bancaire_id: string
  piece_id: string
  // Un repère d'audit sans clé étrangère : retirer le compte d'une personne partie n'efface pas qui a proposé.
  auteur_id: string
  origine: 'client' | 'cabinet'
  created_at: string
  retire_le: string | null
  retire_par: string | null
}

// Une précision sur un mouvement du relevé — la question du cabinet, la réponse d'un accès qui porte la case « Banque »
// (espace client, étape P7) —, écrite par `ecrire_precision_mouvement` seule. Elle ne se modifie pas ; le cabinet seul
// retire un message hors sujet. Le texte, tel qu'écrit, tient en 2 000 caractères et n'est pas fait que de blancs.
export interface PrecisionMouvement {
  id: string
  dossier_id: string
  ligne_bancaire_id: string
  auteur_id: string
  origine: 'client' | 'cabinet'
  texte: string
  created_at: string
}

export type VehiculeType = 'aucun' | 'personnel_ik' | 'societe'

// Un véhicule du cadre 7 du 2035-B (« Barèmes kilométriques »), pour un exercice donné. Le
// kilométrage est par année : l'option pour le forfait se prend au 1er janvier et vaut pour l'année
// entière (notice 2035-NOT-SD, renvoi 12), donc un même véhicule a une ligne par exercice.
export interface VehiculeDossier {
  id: string
  dossier_id: string
  annee: number
  modele: string | null
  type: 'voiture' | 'moto' | 'cyclomoteur'
  // Zéro pour un cyclomoteur, qui n'a pas de puissance fiscale au sens du barème.
  puissance_fiscale: number
  bareme: 'bnc' | 'bic'
  motorisation: 'thermique' | 'hydrogene' | 'hybride' | 'electrique' | null
  carburant: 'diesel' | 'super_sans_plomb' | 'gpl' | null
  km_professionnel: number
  // Véhicule inscrit au registre des immobilisations : ses amortissements sont à réintégrer, le
  // barème les couvrant déjà (notice, renvoi 12).
  inscrit_immobilisations: boolean
  amortissements_a_reintegrer: number | null
  created_at: string
  updated_at: string
}

// Informations déclaratives du client, saisies une fois et rarement modifiées — alimentent la
// checklist (véhicule société → justificatif d'achat attendu, tickets/chèques → justificatif à
// obtenir) et plus tard le calcul des paniers repas (jours_travailles_an). Une ligne par dossier,
// absente tant que personne n'a encore rempli cet onglet.
export interface InformationsDossier {
  id: string
  dossier_id: string
  vehicule_type: VehiculeType
  vehicule_libelle: string | null
  jours_travailles_an: number | null
  tickets_restaurant: boolean
  justificatif_tickets_restaurant_recu: boolean
  cheques_vacances: boolean
  justificatif_cheques_vacances_recu: boolean
  notes: string | null
  updated_at: string
}

// Marque de clôture d'un exercice, posée par le bouton de ClotureTab (voir lib/clotureExercice.ts).
// Ce n'est PAS une clôture comptable : aucun résultat, aucun impôt n'est figé ici. La ligne ne porte
// qu'une date, et elle commande deux choses — la purge du texte OCR des pièces sensibles de
// l'exercice (RGPD.md §8.3) et l'arrêt des réclamations de documents pour cet exercice sur les trois
// écrans « ce qu'il reste à envoyer » (voir lib/resteAEnvoyer.ts).
//
// Pas de colonne `cloture_par` : le cabinet est traité comme un seul acteur dans toute l'application
// (voir AgentConversation juste en dessous), et `cloture_le` suffit à dater le geste.
export interface ExerciceCloture {
  id: string
  dossier_id: string
  annee: number
  cloture_le: string
}

// Un exercice VALIDÉ (ligne 26.6, étape d) : la procédure qui fige ses écritures — « le caractère définitif des
// enregistrements du livre-journal est assuré […] par une procédure de validation, qui interdit toute
// modification ou suppression de l'enregistrement » (PCG, art. 1031-3). À ne pas confondre avec la clôture
// ci-dessus, qui ne fige rien : ce sont deux gestes séparés, par décision du cabinet.
//
// Une ligne par dossier et par exercice, écrite par `valider_exercice` et par elle seule, sous la main du chef
// du cabinet ; rien ne la modifie ni ne la retire, sinon la suppression du dossier entier. L'empreinte est
// CHAÎNÉE à celle de l'exercice validé précédent, et `verifier_exercice_valide` la recalcule : une écriture
// modifiée par un chemin qui contourne les déclencheurs se voit. `declaration` est la 2035 telle qu'elle a été
// validée — nulle en engagement, qui n'en produit pas.
export interface ExerciceValide {
  dossier_id: string
  annee: number
  valide_le: string
  valide_par: string
  mode_comptable: ModeComptable
  nb_lignes: number
  nb_ecritures: number
  total_debit: number
  total_credit: number
  empreinte_precedente: string | null
  empreinte: string
  // La forme de l'empreinte (INAL2, en base depuis le 10/11/2026) : 1, une validation d'avant ou restaurée d'une sauvegarde
  // d'avant ; 2, qui scelle aussi les pièces citées et la 2035 (`empreinte_exercice_forme_2`).
  forme_empreinte: 1 | 2
  declaration: Record<string, unknown> | null
}

// Un exercice DÉCLARÉ d'un dossier en engagement (`exercices`, ligne 42, lot EXD2 ; migration `exercices_du_dossier`,
// PRÉPARÉE le 12/11/2026, lue sous `EXERCICES_DECALES_PREVUS`). Un dossier en trésorerie n'y a aucune ligne : son exercice
// est l'année civile. `decision` et `decision_le`, ensemble, pour une transition seulement ; `declare_par` et `declare_le`
// posés par la garde (l'appelant, maintenant ; la restauration garde ceux de la sauvegarde).
export interface ExerciceDuDossier {
  id: string
  dossier_id: string
  debut: string
  fin: string
  nature: 'premier' | 'ordinaire' | 'transition'
  decision: string | null
  decision_le: string | null
  declare_le: string
  declare_par: string
}

// Historique de l'agent comptable (voir AssistantTab, supabase/functions/agent-comptable) —
// partagé entre tous les admins du cabinet pour un dossier donné, comme le reste de l'appli
// (le cabinet est traité comme un seul acteur). created_by n'est qu'un repère d'audit.
// conversation_id regroupe les messages d'un même fil — un dossier peut avoir plusieurs conversations
// distinctes dans le temps (voir "Nouvelle conversation" dans AssistantTab), aucune n'écrasant les
// précédentes.
export interface AgentConversation {
  id: string
  dossier_id: string
  conversation_id: string
  role: 'user' | 'assistant'
  texte: string
  outils_utilises: string[] | null
  created_by: string | null
  created_at: string
}

// Charte graphique d'un cabinet (voir CabinetBrandingPage, lib/branding.ts) — couleur_primaire_claire
// n'est jamais saisie à la main (dérivée automatiquement de couleur_primaire à l'enregistrement, voir
// lib/colors.ts) : demander deux couleurs cohérentes à quelqu'un de non technique n'a pas de sens.
export interface Cabinet {
  id: string
  nom: string
  couleur_primaire: string | null
  couleur_primaire_claire: string | null
  police_google_font: string | null
  logo_storage_path: string | null
  created_at: string
}

// Un accès client à un dossier. Le client ne lit que SES lignes (`memberships_select`), droits compris ; aucune policy de
// mise à jour, pour personne : les deux droits (espace client, étape P1, migration droits_des_acces_clients) ne changent
// que par `changer_droits_acces`, réservée au cabinet du dossier — voir lib/droitsAcces.ts. Faux par défaut. « Ventes » ne
// se porte que sur un dossier dont les factures sont la source de leurs ventes (`garder_droit_ventes`, étape VF8f), hors de
// l'insertion du super-administrateur : une restauration rend l'accès tel qu'il a été.
export interface Membership {
  id: string
  user_id: string
  dossier_id: string
  role: 'client'
  created_at: string
  email: string | null
  droit_ventes: boolean
  droit_banque: boolean
  // LE DROIT « CAISSE » (ligne 26.6, étape C10 ; migration `caisse_du_client`, en base et dans l'export depuis le
  // 02/11/2026 — voir lib/caisse.ts) : la saisie des espèces par le praticien, sur un dossier exonéré de TVA ou en franchise en base
  // (`garder_droit_caisse`), posée par `changer_droits_acces` à quatre paramètres seule ; faux par défaut. OBLIGATOIRE
  // depuis le premier écran qui le lit (l'onglet Accès, C11 ; lib/droitsAcces.ts) ; une ligne d'avant la migration ne le
  // porte pas, et `droitsDeLaLigne` n'en accorde alors aucun.
  droit_caisse: boolean
  // LE DROIT « COMPTES » (espace client, étape C4a ; migration `situations_publiees`, en production depuis le 07/11/2026 —
  // voir lib/situationsPubliees.ts) : lire les situations que le cabinet publie ; posé par `changer_droits_acces` à cinq
  // paramètres seule, NOT NULL, faux par défaut. OBLIGATOIRE depuis que les écrans de C4b le lisent ; la table des
  // situations a son type dans lib/situationsPubliees.ts (`SituationPubliee`), le seul.
  droit_comptes: boolean
  // LES TROIS CASES DE B1 (espace client, étape B1 ; migration `trois_cases_de_l_acces`, PRÉPARÉE, pas appliquée — voir
  // lib/troisCasesDeLAcces.ts) : « Achats », « Notes de frais », « Documents », posées par `changer_droits_acces` à huit
  // paramètres seule, fausses par défaut, et qui n'ouvrent encore rien. FACULTATIVES tant que leurs colonnes manquent.
  droit_achats?: boolean
  droit_frais?: boolean
  droit_documents?: boolean
  // LA CASE « DOSSIER » (espace client, étape B6a ; migration `case_dossier_de_l_acces`, 296, collée par le cabinet — voir
  // lib/caseDossier.ts) : la lecture de tout le dossier, vraie pour chaque accès d'avant elle, fausse par défaut pour un accès
  // neuf ; « Banque », « Caisse » et « Achats » la supposent (`garder_droit_dossier`, 23514) ; posée par
  // `changer_droits_acces` à neuf paramètres seule. FACULTATIVE : une lecture par liste de colonnes ne la demande que sous
  // `CASE_DOSSIER_PREVUE`, et une sauvegarde d'avant elle ne la porte pas.
  droit_dossier?: boolean
}

// LA TRACE DES DROITS D'UN ACCÈS CLIENT (étape P1-trace ; migration `trace_des_droits`, en production depuis le 07/11/2026 —
// voir lib/traceDesDroits.ts) : une ligne par case qui change, écrite par le déclencheur de `memberships` seul, immuable,
// lue par le cabinet du dossier. Ni l'accès ni les comptes n'ont de clé : la trace survit au retrait de l'accès. Un texte
// pour `droit` et `geste`, comme le générateur de Supabase le rend : leurs contraintes (`trace_des_droits_droit`,
// `trace_des_droits_geste`) n'admettent que des mots que l'écran de la trace, un lot à part, vérifiera à la lecture.
export interface TraceDesDroits {
  id: string
  dossier_id: string
  acces_id: string
  client_id: string
  droit: string
  coche: boolean
  geste: string
  // Nul sans session (une écriture du service).
  auteur_id: string | null
  fait_le: string
}

// L'ADRESSE D'UN ACCÈS RETIRÉ (P1T-E2 ; migration `adresse_des_acces_retires`, en production depuis le 11/11/2026 — voir
// lib/adressesDesAccesRetires.ts) : l'adresse qu'un accès que la trace nomme portait au moment de son départ, écrite par le
// déclencheur de `memberships` seul, immuable, partie avec son dossier, lue par le cabinet du dossier. L'accès n'a pas de clé.
export interface AdresseDUnAccesRetire {
  id: string
  dossier_id: string
  acces_id: string
  adresse: string
  retire_le: string
}

// QUI A OUVERT UN ACCÈS CLIENT (P1TQ2-Q1 ; migration PRÉPARÉE `auteur_des_ouvertures_d_acces` — voir
// lib/ouverturesAttestees.ts) : le compte du cabinet du dossier qui a attesté, sous sa session, l'arrivée d'un accès que la
// trace a écrite sans session ; écrite par `attester_ouverture_d_acces` seule, immuable, partie avec son dossier, lue par le
// cabinet du dossier. Ni l'accès, ni la ligne de la trace, ni le compte n'ont de clé ; aucune colonne n'est nulle.
export interface AuteurDUneOuverture {
  id: string
  dossier_id: string
  acces_id: string
  trace_id: string
  auteur_id: string
  atteste_le: string
}

// LES SAISIES DE LA 2035 PAR LE CABINET (étapes 2035S3 à S5 ; migration `saisies_2035`, en production depuis le 07/11/2026,
// relevée dans information_schema.columns — voir lib/saisies2035.ts) : une ligne par dossier, exercice et case, écrite par
// `enregistrer_saisies_2035` seule. `code` est un texte, comme le générateur de Supabase le rend : sa contrainte
// (`saisies_2035_code`) n'admet que les codes de `CodeSaisie2035`, que `lireSaisie2035` vérifie à la lecture. `centimes`
// est un `bigint` en base, rendu en nombre : des centimes entiers, positifs ou nuls (nul : la case vidée). La note
// annexe, celle de CC et de CL seules.
export interface LigneSaisies2035 {
  id: string
  dossier_id: string
  annee: number
  code: string
  centimes: number
  note_annexe: string | null
  created_at: string
  updated_at: string
}

export type RoleCabinetAdmin = 'comptable_en_chef' | 'comptable'

// Un membre de l'équipe du cabinet (voir EquipePage) — "en chef" voit tous les dossiers du cabinet,
// "comptable" seulement ceux qui lui sont explicitement assignés (voir DossierAssignation).
export interface CabinetAdmin {
  user_id: string
  cabinet_id: string
  role: RoleCabinetAdmin
  email: string | null
}

// Quels dossiers précis un comptable (rôle non "en chef") peut voir — gérée uniquement par un chef de
// cabinet (ou super-admin), voir EquipePage.
export interface DossierAssignation {
  id: string
  dossier_id: string
  user_id: string
  created_at: string
}

export type StatutFacture = 'brouillon' | 'validee'
// La colonne porte un troisième état depuis le 10/11/2026 (A8a) : « importee », une facture reprise de l'ancien logiciel,
// source de sa vente, jamais validée ni émise par l'application. `FactureEmise` garde les deux états qu'un écran de la
// facture lit et que les copies du CII et du message CDAR (Edge Functions comprises) émettent ; un lecteur qui compte une
// reprise la reconnaît par lib/facturesReprises.ts, sur ce type-ci.
export type StatutFactureEnBase = StatutFacture | 'importee'
export type TypeFacture = 'facture' | 'avoir'
// Le client d'une facture (ligne 28.5, étape c) : il décide du chemin qu'elle prend avec la facturation
// électronique — un assujetti établi en France la reçoit par sa plateforme, un organisme public par Chorus Pro,
// et ce que l'on vend à un particulier ou à un client établi à l'étranger se déclare par l'e-reporting.
export type TypeClient = 'assujetti' | 'organisme_public' | 'non_assujetti' | 'etranger'
// La catégorie de l'opération (CGI, ann. II, art. 242 nonies A, I, 8° bis).
export type NatureOperation = 'biens' | 'services' | 'mixte'

// Facture émise par le dossier à un tiers (voir FacturesTab) — première brique pour émettre
// soi-même des factures conformes, pas seulement en recevoir (voir Piece.source === 'superpdp'). Tant
// que statut === 'brouillon', numero reste nul et tout le reste est librement modifiable ; à la
// validation, `enregistrer_facture` attribue un numéro séquentiel sans trou une fois pour toutes, dans
// la transaction qui valide, et la facture n'est plus éditable — corriger une facture déjà numérotée se
// fait par une facture d'avoir (voir type/facture_origine_id, lib/factures.ts:creerAvoir), jamais en la
// rouvrant.
export interface FactureEmise {
  id: string
  dossier_id: string
  numero: string | null
  statut: StatutFacture
  // 'avoir' uniquement pour un document créé via FactureAvoirModal, jamais un brouillon (un avoir est
  // toujours créé déjà validé) — voir facture_origine_id. Sa numérotation vit dans une série "A"
  // indépendante de la série "F" des factures (voir prochain_numero_facture), et ses montants/lignes
  // sont toujours stockés négatifs : sommer tout montant_ttc d'un dossier/année annule alors
  // automatiquement l'effet de l'avoir sur le total, sans cas particulier à coder ailleurs.
  type: TypeFacture
  // Facture corrigée par cet avoir — non nul seulement si type === 'avoir'.
  facture_origine_id: string | null
  date_emission: string
  date_echeance: string | null
  tiers_nom: string
  tiers_adresse: string | null
  tiers_siret: string | null
  montant_ht: number
  montant_tva: number
  montant_ttc: number
  mentions_legales: string | null
  notes: string | null
  // Identité de l'émetteur (nom/siret/adresse du dossier) recopiée à chaque enregistrement du
  // brouillon — jamais relue en direct depuis Dossier à l'affichage, pour qu'une facture déjà validée
  // ne change jamais rétroactivement si l'identité du dossier est corrigée plus tard.
  emetteur_nom: string | null
  emetteur_siret: string | null
  emetteur_adresse: string | null
  // Transmission via Super PDP (voir supabase/functions/superpdp-emit) — null tant que la facture n'a
  // jamais été envoyée par cette voie (l'impression/export PDF manuel reste toujours possible sans).
  // superpdp_dernier_statut est une dénormalisation du plus récent facture_superpdp_events.status_code
  // (fr:200 soumise, fr:205 acceptée, fr:210 refusée...) pour affichage rapide sans jointure.
  superpdp_invoice_id: number | null
  superpdp_dernier_statut: string | null
  // Dernière adresse utilisée pour un envoi par e-mail (voir send-email) — pré-remplit la prochaine
  // fois, jamais obligatoire (beaucoup de factures restent imprimées/exportées manuellement).
  tiers_email: string | null
  created_by: string | null
  created_at: string
  validated_at: string | null
  // LA SOURCE DE SA VENTE (chantier EC-Q3, étape VF2 ; migration `source_de_la_vente`, en base et dans l'export depuis le
  // 18/10/2026) : fixée à la validation — le réglage du dossier ; pour un avoir, la source de sa facture — par
  // `fixer_source_de_la_vente`, puis figée avec la facture ; faux pour un brouillon. Aucun moteur ne la lit avant l'étape
  // VF3 ; les refus qu'elle ouvre, lib/encaissementsFactures.ts et lib/sourceDeLaVente.ts les disent avant le clic.
  source_de_la_vente: boolean
  // LES MENTIONS DE LA FACTURE ÉLECTRONIQUE (ligne 28.5, étape c ; migration mentions_de_la_facture). Nulles sur
  // une facture d'avant : on ne devine pas ce qui n'a pas été saisi. Un avoir les reprend de sa facture
  // d'origine, dans la base.
  type_client: TypeClient | null
  // Le SIREN du client (art. 242 nonies A, I, 1°), neuf chiffres ; le SIRET, quand il est donné, commence par lui.
  tiers_siren: string | null
  // L'adresse de facturation électronique du client, telle que l'annuaire la publie : SIREN, SIREN_SIRET,
  // SIREN_SIRET_identifiant de routage ou SIREN_suffixe. Seul un client assujetti ou un organisme public en a une.
  tiers_adresse_electronique: string | null
  // Organisme public : le code du service destinataire et le numéro d'engagement que Chorus Pro demande à
  // certains destinataires.
  code_service: string | null
  numero_engagement: string | null
  nature_operation: NatureOperation | null
  // La date de la livraison ou de la fin de la prestation, OU la période couverte (art. 242 nonies A, I, 10°),
  // quand elle diffère de la date d'émission — jamais les deux.
  date_prestation: string | null
  periode_debut: string | null
  periode_fin: string | null
  // L'adresse de livraison des biens quand elle diffère de celle du client (7° bis) : tous quatre ou aucun ;
  // le pays en code ISO à deux lettres.
  livraison_adresse: string | null
  livraison_code_postal: string | null
  livraison_ville: string | null
  livraison_pays: string | null
  // L'option pour le paiement de la TVA d'après les débits (11° bis), FIGÉE par la base à la validation, telle
  // que le dossier la portait ce jour-là. Nulle sur un brouillon et sur une facture validée avant elle.
  option_debits: boolean | null
  // QUI A VALIDÉ (espace client, étape P2 ; migration ventes_du_client, en base depuis le 10/10/2026) : le compte — du
  // cabinet, ou du client qui porte le droit « Ventes » — qu'`enregistrer_facture` écrit dans la transaction qui
  // numérote, figé avec la facture. Nul sur un brouillon, et sur une facture validée avant la migration : on ne devine pas
  // qui l'a validée. OBLIGATOIRE depuis l'étape P4c, qui le lit : l'onglet Factures du cabinet dit « par le client »
  // d'une facture validée par un compte qui porte un accès client du dossier (lib/auteursVentes.ts). La colonne est en
  // base et dans l'export depuis P2 : la sauvegarde et la restauration la portent déjà (`select('*')`).
  valide_par: string | null
  // CE QUE LA FACTURE FIGE À SA VALIDATION (espace client, étape A7a ; migration `mentions_figees`, en base depuis le
  // 29/10/2026 ; lib/mentionsFigees.ts). `enregistrer_facture` seule les écrit, dans la transaction qui numérote, depuis
  // ce que la base tient — le dossier, la version courante des paramètres, le RIB CONFIRMÉ en vigueur, le cabinet —,
  // jamais depuis l'appelant ; la garde des factures validées les fige ; nulles sur un brouillon. Une facture validée
  // avant la migration a `mentions_figees` faux et le reste nul : elle imprime ce qu'elle a toujours imprimé. Un avoir
  // prend de sa facture, quand elle les a figés, le statut et le numéro de TVA et l'identité légale. `contact_id` seul se
  // pose dès le brouillon : le contact d'où vient le client, une provenance sans clé. FACULTATIVES dans ce type : une
  // sauvegarde faite avant la migration ne les porte pas — une colonne absente d'une lecture n'est pas une colonne nulle.
  // L'écran les lit et envoie `contact_id` depuis l'étape A7b (lib/mentionsFigeesVue.ts), derrière `MENTIONS_FIGEES_EXPORTEES`.
  mentions_figees?: boolean
  statut_tva?: StatutTva | null
  article_exoneration?: ArticleExoneration | null
  numero_tva_attribue?: boolean | null
  // Calculé en base à la validation comme `numeroTvaImprime` (lib/factureCii.ts), sur le SIRET figé de la facture.
  numero_tva_imprime?: string | null
  denomination_imprimee?: string | null
  forme_juridique?: string | null
  capital?: number | null
  rcs_ville?: string | null
  mentions_identite?: string | null
  // La version COURANTE des paramètres de facturation à la validation, et ce que la facture en a figé.
  parametres_id?: string | null
  moyen_prefere?: MoyenEncaissement | null
  escompte?: string | null
  penalites?: string | null
  mentions_complementaires?: string | null
  pied_de_page?: string | null
  logo_chemin?: string | null
  logo_sha256?: string | null
  // Le RIB CONFIRMÉ en vigueur à la validation, et la version qui le porte — jamais un RIB seulement proposé.
  iban_imprime?: string | null
  bic_imprime?: string | null
  titulaire_imprime?: string | null
  rib_parametres_id?: string | null
  // Le nom du cabinet quand c'est lui qui a validé (EC-Q2, MEG1-Q15 ; l'imprimer est l'étape P4) ; nul pour un accès « Ventes ».
  mandataire_nom?: string | null
  contact_id?: string | null
  // L'ACOMPTE D'UN DEVIS (étape P5b2 ; migration `acomptes_des_devis`, en production ; `ACOMPTES_PREVUS`, lib/devis.ts) :
  // la marque d'une facture d'acompte d'un devis accepté (CII 386), posée par `facturer_acompte_devis` seule, figée avec la
  // facture — fausse pour toute autre, un avoir compris (la contrainte `factures_emises_acompte_d_une_facture`) ; NOT NULL,
  // défaut faux. La date du versement de l'acompte (BT-9), connue et autre que la date de la facture ; sinon nulle.
  // OBLIGATOIRES : le message du statut « Encaissée » cite la facture sous le type qu'elle a (`FacturePourCdar.acompte`).
  acompte: boolean
  date_versement_acompte: string | null
  // LA FACTURE À UN CLIENT ÉTABLI HORS DE FRANCE (ligne 28.5, étape e7a ; migration `facture_internationale`, PRÉPARÉE, PAS
  // APPLIQUÉE ; `FACTURE_INTERNATIONALE_EXPORTEE`, lib/factureInternationale.ts) : le pays où le client est établi (ISO
  // 3166-1, hors de France), son numéro de TVA, le régime de l'opération — saisis sur le brouillon, figés avec la
  // validation, nuls sur une facture d'avant. Facultatifs tant que la migration n'est pas en base.
  client_pays?: string | null
  client_numero_tva?: string | null
  regime_international?: RegimeInternational | null
  // LA FACTURE DÉJÀ PAYÉE À SON ÉMISSION (MANQ2-Q1 (A) ; migration `facture_deja_payee`, préparée n° 44, en production depuis le
  // 14/12/2026, 317 ; `FACTURE_DEJA_PAYEE_PREVUE`, lib/factureDejaPayee.ts, baissé) : la case que coche celui qui valide, figée
  // avec la facture ; vraie, la facture électronique part sous le cadre B2, S2 ou M2. Jamais sur un avoir
  // (`factures_emises_deja_payee_d_une_facture`). NOT NULL, défaut faux en base ; FACULTATIVE ici : une lecture ne la nomme que
  // le drapeau levé, et une sauvegarde d'avant ne la porte pas — absente, la facture ne s'est pas dite déjà payée.
  deja_payee?: boolean
}

// Le régime de l'opération d'une facture à un client établi hors de France (étape e7a) : une VALEUR, d'où l'application
// tire la mention imprimée, la catégorie de TVA du CII et celle de l'e-reporting (lib/factureInternationale.ts).
export type RegimeInternational =
  | 'autoliquidation_ue' | 'prestation_hors_ue' | 'livraison_intracommunautaire' | 'exportation' | 'taxable_en_france'
  | 'hors_champ'

// Les mentions de la facture électronique, à part du reste : le module qui les juge et l'écran qui les saisit
// (ligne 28.5, étape c) en parlent comme d'un tout.
export type MentionsFacture = Pick<
  FactureEmise,
  | 'type_client' | 'tiers_siren' | 'tiers_adresse_electronique' | 'code_service' | 'numero_engagement'
  | 'nature_operation' | 'date_prestation' | 'periode_debut' | 'periode_fin'
  | 'livraison_adresse' | 'livraison_code_postal' | 'livraison_ville' | 'livraison_pays' | 'option_debits'
>

// Une transmission d'une facture validée (`transmissions_factures`, ligne 28.5, étape c) : par la plateforme agréée du
// client (plateforme-agreee, « déposer ») ou par Super PDP (superpdp-emit). Une seule ACTIVE par facture, tous canaux
// confondus (envoi, depose, accepte) ; les échecs et les rejets s'accumulent. Le cabinet la lit, seules les fonctions
// l'écrivent. `envoi` : partie sans issue connue — elle ne repart pas tant que rien ne l'a tranchée.
// LES FACTURES REPRISES DE L'ANCIEN LOGICIEL ET LA NUMÉROTATION QUI CONTINUE (ligne 51.5 : A8a, A9a, A8b, A8-Q5 ; en base
// depuis le 10/11/2026). Le lot d'un import (`importer_factures`, le cabinet du dossier seul ; il ne se retire qu'en entier).
export interface ImportFactures {
  id: string
  dossier_id: string
  format: 'facturx' | 'cii' | 'ubl' | 'pdf' | 'csv'
  fichier_sha256: string | null
  fichier_taille: number | null
  fichier_chemin: string | null
  nombre_factures: number
  importe_par: string | null
  importe_le: string
}

// Une facture reprise : sa ligne de `factures_emises` (statut « importee »), et ce que l'ancien logiciel en savait. Clé : la
// facture. Lue par le cabinet du dossier seul (A8C-Q1).
export interface FactureImportee {
  facture_id: string
  dossier_id: string
  import_id: string
  rang: number
  ligne_csv: number | null
  fichier_sha256: string | null
  fichier_chemin: string | null
  encaisse_avant_reprise: number
  encaisse_par_taux: Record<string, unknown>
  encaisse_au_prorata: boolean
  transmise_par: 'papier' | 'pdf' | 'plateforme' | 'inconnu'
  // Non nul si et seulement si `transmise_par` vaut « plateforme ».
  plateforme_nom: string | null
  origine_id: string | null
}

// Le modèle de numéro d'une série (A9a) : posé par le chef (`fixer_modele_numerotation`), jamais modifié.
export interface ModeleNumerotation {
  id: string
  dossier_id: string
  nature: 'facture' | 'avoir'
  emetteur: 'client' | 'mandataire'
  modele: string
  annuel: boolean
  depuis: number
  premier_numero: number
  pose_par: string | null
  pose_le: string
}

// Une parole du cabinet sur une suite reprise (A9a) : la fin confirmée, ou des trous levés, avec leur motif ; jamais retirée.
export interface ContinuiteDesSeries {
  id: string
  dossier_id: string
  modele: string
  annuel: boolean
  annee: number
  geste: 'fin' | 'trous'
  premier: number
  dernier: number
  motif: string
  pose_par: string | null
  pose_le: string
}

// La pièce qu'une facture reprise cite (A8-Q5) : un lien, retiré par une date, jamais effacé.
export interface PieceDUneFactureReprise {
  id: string
  dossier_id: string
  facture_id: string
  piece_id: string
  cite_par: string | null
  cite_le: string
  retire_par: string | null
  retire_le: string | null
}

export type CanalTransmission = 'plateforme' | 'superpdp'
export type EtatTransmission = 'envoi' | 'echec' | 'depose' | 'accepte' | 'rejete'
export interface TransmissionFacture {
  id: string
  dossier_id: string
  facture_id: string
  canal: CanalTransmission
  // L'hôte qui l'a reçue : celui de la plateforme du client, ou api.superpdp.tech.
  hote: string
  // L'identifiant que la plateforme a rendu au dépôt ; nul tant qu'elle n'en a rendu aucun.
  flux_id: string | null
  sha256: string
  etat: EtatTransmission
  // Ce que la plateforme a dit, nettoyé par la fonction (300 caractères, cinq détails au plus).
  detail: string | null
  cree_le: string
  maj_le: string
  // Le compte qui a réservé la transmission (espace client, étape P2 ; migration ventes_du_client, en base depuis le
  // 10/10/2026), que les fonctions qui déposent écriront (étape P3) ; nul pour une transmission d'avant ; il ne change
  // plus (la garde de la table). FACULTATIF : seule la liste de la fenêtre « Transmettre » le lit (étape P4c, « par le
  // client »), la liste de l'onglet Factures ne le demande pas, et une sauvegarde écrite avant la migration n'a pas la
  // colonne.
  cree_par?: string | null
}

// Un événement du cycle de vie d'une facture transmise via Super PDP (voir migration
// superpdp_emission_factures) — l'envoi est asynchrone, un statut à l'instant T ne dit rien du
// suivant : accumulés dans l'ordre, jamais remplacés.
export interface FactureSuperpdpEvent {
  id: string
  facture_id: string
  superpdp_event_id: number
  status_code: string
  status_text: string
  occurred_at: string
}

export interface FactureLigne {
  id: string
  facture_id: string
  ordre: number
  designation: string
  quantite: number
  prix_unitaire_ht: number
  // Pourcentage (0, 5.5, 10, 20...), pas un montant.
  taux_tva: number
  // LA PROVENANCE DE LA LIGNE (étape A7a ; migration `mentions_figees`, en base depuis le 29/10/2026) : l'unité (BT-130, la
  // liste fermée des articles), la référence (BT-155), l'article qui l'a pré-remplie (sans clé : la ligne garde sa copie)
  // et sa nature, biens ou services (exigée de personne tant que la facture mixte se refuse, EC3-Q8). Écrites par
  // `enregistrer_facture`, figées avec la facture ; nulles sur une ligne d'avant. FACULTATIVES, comme celles de FactureEmise :
  // une sauvegarde faite avant la migration ne les porte pas. L'écran les envoie et l'aperçu les imprime depuis l'étape A7b.
  unite?: UniteArticle | null
  reference?: string | null
  article_id?: string | null
  nature?: NatureArticle | null
  // La facture d'acompte validée que cette ligne reprend (la facture finale d'un devis, quantité −1), ou dont elle défait la
  // reprise (l'avoir de la finale, quantité 1) ; nulle sur toute autre ligne (étape P5b2 ; migration `acomptes_des_devis`,
  // en production). La clé vers `factures_emises` (`facture_lignes_reprise_facture_id_fkey`) est sans action à la
  // suppression : la facture reprise est validée, et ne part qu'avec son dossier. Écrite par `facturer_devis` et
  // `enregistrer_facture` seules, figée avec la facture (la garde `garder_lignes_d_acompte`).
  reprise_facture_id: string | null
  // LA REMISE DE LA LIGNE (MANQ2-Q3 (A), RL2 ; migration `remises_des_lignes`, préparée n° 42, en production depuis le 10/12/2026, 311 ; lib/remiseParLigne.ts) :
  // un nombre entier de centimes, strictement positif dans le sens du document, et son motif, nuls ensemble ou posés ensemble ; le
  // HT de la ligne en est net, sa TVA se calcule sur le net. Écrites par `enregistrer_facture`, figées avec la facture.
  // FACULTATIVES : une lecture ne les nomme que `REMISES_DES_LIGNES_PREVUES` levé (levé depuis 311 ; baissé, l'état d'hier que les
  // tests jouent encore), et une sauvegarde d'avant ne les porte pas.
  remise_centimes?: number | null
  remise_motif?: string | null
}

// Un encaissement d'une facture émise validée (`encaissements_factures`, ligne 28.5, étape d1), ou l'ANNULATION d'un
// encaissement déclaré : montant négatif, `annule_id` et `motif` renseignés — et seulement elle. Immuable : jamais
// déclaré, il se RETIRE (`retire_le`, `retire_par`) et reste au registre ; déclaré, il se contre-passe. Le cabinet le
// lit, et le client qui porte « Ventes » depuis l'étape P2 ; seules `enregistrer_encaissement` et `retirer_encaissement`
// l'écrivent (et `annuler_encaissement`, une contre-passation).
// UNE OPÉRATION DE LA CAISSE D'UN DOSSIER (`operations_caisse`, ligne 26.6 ; migration `caisse`, préparée hors de l'export
// et appliquée avec l'étape C2 — lib/caisse.ts, `CAISSE_EXPORTEE`) : la recette en espèces sans facture de l'application
// (le TOTAL d'un jour, pour une nature et un taux, tel que le brouillard du praticien le porte), l'apport et le prélèvement
// de l'exploitant, le paiement d'une pièce par la caisse (la migration 4). AUCUNE colonne de texte, aucune identité : le
// détail, recette par recette, reste au registre du praticien, sous le secret (BOI-BNC-DECLA-10-20, § 280). Lue par le
// cabinet seul ; écrite avec son écriture par les fonctions de la caisse, réinsérée par la restauration ; jamais modifiée
// ni supprimée (la cascade du dossier exceptée) : elle se RETIRE, une fois, ou se REMPLACE d'un seul geste.
export type GenreOperationCaisse = 'recette' | 'apport' | 'prelevement' | 'paiement'
// Qui a saisi : posée par la base (`qui_ecrit_la_caisse`), jamais reçue.
export type OrigineOperationCaisse = 'cabinet' | 'client'
export interface OperationCaisse {
  id: string
  dossier_id: string
  genre: GenreOperationCaisse
  // La date civile (AAAA-MM-JJ) du jour où les espèces sont reçues ou sorties.
  date: string
  // Au centime, non nul : SIGNÉ pour une recette (négatif : des espèces rendues) et pour un paiement (négatif : une
  // sortie) ; positif pour un apport ou un prélèvement.
  montant: number
  // La nature d'une recette (une catégorie de produit du dossier, ou commune) ; nulle sur tout autre genre.
  categorie_id: string | null
  // Le taux d'une recette d'un dossier assujetti (0, 5,5, 8,5, 10 ou 20) ; nul ailleurs.
  taux_tva: number | null
  // Les encaissements en espèces de factures sources de son jour que la saisie d'une recette a reconnus (CAISSE-Q2, (A)),
  // triés ; vide quand il n'y en avait aucun ; nul sur tout autre genre.
  encaissements_du_jour: string[] | null
  // La pièce que paie un paiement par la caisse ; nulle sur tout autre genre.
  piece_id: string | null
  origine: OrigineOperationCaisse
  // L'opération que celle-ci remplace (`remplacer_operation_caisse`) ; une opération n'est remplacée qu'une fois.
  remplace_id: string | null
  cree_le: string
  cree_par: string | null
  // Son retrait, d'un instant et d'un auteur ; une opération remplacée est retirée.
  retire_le: string | null
  retire_par: string | null
}

// UNE RÉGULARISATION D'INVENTAIRE (`operations_inventaire`, ligne 35, INV2 ; migration `operations_d_inventaire`, préparée,
// pas appliquée — lib/inventaire.ts, `INVENTAIRE_PREVU`) : une charge ou un produit constaté d'avance, une facture non
// parvenue ou à établir, une charge à payer ou un produit à recevoir d'un dossier en ENGAGEMENT, saisi par le cabinet ; la
// provision (INV4) y entrera par sa table à elle. Lue par le cabinet du dossier seul ; écrite par
// `enregistrer_operation_inventaire` et `retirer_operation_inventaire`, réinsérée par la restauration ; figée avec son exercice.
export type NatureOperationInventaire = 'cca' | 'pca' | 'fnp' | 'fae' | 'charge_a_payer' | 'produit_a_recevoir' | 'provision'
export interface OperationInventaire {
  id: string
  dossier_id: string
  // L'année civile de la constatation (le 31 décembre) ; l'extourne se date du 1er janvier suivant.
  exercice: number
  nature: NatureOperationInventaire
  // La charge (classe 6) ou le produit (classe 7) régularisé.
  compte_resultat: string
  // Le compte de régularisation, dans la liste fermée de sa nature.
  compte_regularisation: string
  // En centimes : hors taxes pour un assujetti, toutes taxes comprises pour un exonéré ; la TVA d'attente à part, d'une FNP
  // ou d'une FAE seulement (0 ailleurs).
  montant_centimes: number
  tva_centimes: number
  // La période couverte (AAAA-MM-JJ), facultative, les deux ou aucune : le prorata proposé, gardé pour l'état d'inventaire.
  periode_debut: string | null
  periode_fin: string | null
  // 1 à 200 caractères, sur une ligne ; il part au FEC dans le libellé composé.
  objet: string
  // La pièce du dossier qui fonde la régularisation, quand elle existe.
  piece_citee_id: string | null
  // Une régularisation reprise d'une balance au 1er janvier (INV3-Q2 (A)) : de l'exercice que la balance clôt, sa
  // constatation dans la balance, seule son extourne au 1er janvier s'écrit. Faux par défaut.
  reprise: boolean
  // La provision dont l'opération est l'évaluation au 31 décembre (nature `provision`, `montant_centimes` sa cible ; INV4,
  // migration `provisions`, préparée) : FACULTATIVE, la vérité des deux côtés de la migration, nulle sur une régularisation.
  provision_id?: string | null
  // Incrémentée à chaque remplacement ; une saisie retient la version qu'elle remplace.
  version: number
  cree_par: string
  cree_le: string
  modifie_par: string | null
  modifie_le: string | null
}

// L'INVENTAIRE D'UN EXERCICE DÉCLARÉ FAIT (`inventaires_declares`, ligne 35, INV3, INV-Q9 (A) ; migration
// `validation_de_l_inventaire`, préparée, pas appliquée — lib/inventaire.ts, `INVENTAIRE_PREVU`) : par le cabinet du dossier,
// même sans régularisation ; la validation d'un exercice en engagement l'attend. Une en vigueur par exercice (`retire_le`
// nul) ; écrite par `declarer_inventaire` et `retirer_declaration_inventaire` seules, jamais effacée (sa ligne garde qui l'a
// retirée et quand), réinsérée par la restauration ; figée avec son exercice. Lue par le cabinet du dossier seul.
export interface InventaireDeclare {
  id: string
  dossier_id: string
  exercice: number
  declare_par: string
  declare_le: string
  retire_par: string | null
  retire_le: string | null
}

// UNE PROVISION (`provisions`, ligne 35, INV4 ; migration `provisions`, préparée, pas appliquée — lib/inventaire.ts,
// `INVENTAIRE_PREVU`) : une provision pour risques (151) ou la dépréciation d'une créance (491) d'un dossier en ENGAGEMENT,
// saisie par le cabinet ; ses évaluations au 31 décembre sont des `OperationInventaire` de nature `provision`. Lue et
// écrite par le cabinet du dossier seul, par `enregistrer_provision` et `retirer_provision` ; figée avec son exercice
// d'ouverture, ou dès sa première évaluation. Soldée : sa dernière évaluation a une cible nulle (déduit, jamais stocké).
export type GenreProvision = 'risque' | 'depreciation_creance'
export interface Provision {
  id: string
  dossier_id: string
  genre: GenreProvision
  // Sous le 151 (risque) ou le 491 (dépréciation d'une créance), du plan du dossier.
  compte_provision: string
  // 1 à 200 caractères, sur une ligne : le litige, la créance ; il part au FEC dans le libellé de ses évaluations.
  objet: string
  // La facture émise dépréciée (une dépréciation seulement), ou la pièce citée — jamais les deux.
  facture_id: string | null
  piece_citee_id: string | null
  // L'exercice de son ouverture ; elle ne s'évalue pas avant.
  ouverte_en: number
  // INV-Q11 : sa part du solde repris de son compte (en centimes), au premier exercice du dossier ; nulle si elle est née
  // dans l'application.
  reprise_centimes: number | null
  version: number
  cree_par: string
  cree_le: string
  modifie_par: string | null
  modifie_le: string | null
}

export type MoyenEncaissement =
  | 'virement' | 'cheque' | 'carte' | 'prelevement' | 'especes' | 'effet' | 'compensation' | 'autre'
export interface EncaissementFacture {
  id: string
  dossier_id: string
  facture_id: string
  // La date de l'encaissement effectif, civile (AAAA-MM-JJ) : la remise d'un chèque, pas son crédit.
  date_encaissement: string
  // En euros, au centime ; négatif pour une annulation, et pour elle seule.
  montant: number
  moyen: MoyenEncaissement
  // Le mouvement bancaire qui le prouve, facultatif (espèces, compensation) ; jamais sur une annulation.
  ligne_bancaire_id: string | null
  annule_id: string | null
  motif: string | null
  cree_par: string | null
  cree_le: string
  retire_le: string | null
  retire_par: string | null
  // Le compte de bilan sur lequel s'écrit un encaissement par compensation, ou par un autre moyen, qui ne cite aucun
  // mouvement (chantier EC-Q3, étape VF4b ; VF4A-Q2) : choisi par le cabinet seul (`choisir_compte_contrepartie`), sous
  // les règles de `refusCompteDeContrepartie` ; nul tant qu'il ne l'a pas choisi. Migration `ecritures_de_la_vente_facturee`.
  compte_contrepartie: string | null
}

// La répartition d'un encaissement par taux de TVA (règle G7.45 des spécifications de la DGFiP), du signe de son
// encaissement ; la somme des parts fait le montant. Clé primaire : l'encaissement et le taux (CLES_PRIMAIRES).
export interface EncaissementFactureTaux {
  encaissement_id: string
  dossier_id: string
  // Pourcentage, l'un des TAUX_ADMIS (factureCii.ts).
  taux: number
  montant: number
}

// Une déclaration du statut « Encaissée » d'un encaissement, ou de sa contre-passation (`transmissions_encaissements`,
// ligne 28.5, étape d4). `manuel` : saisie sur la plateforme par le cabinet ou le client, que l'application garde —
// ni flux ni fichier, née déposée ; `plateforme` et `superpdp` : par une API (étapes d6 et d8). Une seule ACTIVE par
// encaissement (envoi, depose, accepte), et c'est elle qui le dit déclaré. Le cabinet la lit, et le client qui porte
// « Ventes » depuis l'étape P2 ; seule `declarer_encaissement_hors_application` l'écrit depuis le navigateur.
export type CanalDeclaration = 'manuel' | 'plateforme' | 'superpdp'
export interface TransmissionEncaissement {
  id: string
  dossier_id: string
  encaissement_id: string
  facture_id: string
  canal: CanalDeclaration
  // La plateforme qui a reçu la facture, et donc reçoit son statut « Encaissée ».
  hote: string
  // Ce qu'une API a rendu et déposé ; nuls pour une déclaration faite à la main.
  flux_id: string | null
  sha256: string | null
  etat: EtatTransmission
  detail: string | null
  // Ce que le cabinet a précisé en la déclarant (qui l'a saisie, quand, sous quelle référence) ; elle ne change plus.
  note: string | null
  cree_par: string | null
  cree_le: string
  maj_le: string
}

// Un statut du cycle de vie d'une facture émise, lu sur la plateforme du client (`statuts_factures_recus`, ligne 28.5,
// étape d7) et rattaché à une facture validée du dossier : son code (tableau 8 des spécifications externes de la DGFiP)
// et ce que le message dit, l'hôte et le flux qui l'ont porté, qui l'a lu et quand. Un 210 ou un 213 fait refuser
// l'encaissement, la déclaration et la transmission de la facture. Le cabinet le lit, et le client qui porte « Ventes »
// depuis l'étape P2 ; seule plateforme-agreee l'écrit, une fois par flux ; rien ne s'y modifie.
export interface StatutFactureRecu {
  id: string
  dossier_id: string
  facture_id: string
  // La plateforme qui l'a rendu, et l'identifiant de son flux : un flux n'entre qu'une fois par dossier.
  hote: string
  flux_id: string
  code: CodeStatutRecu
  // MDT-4, l'identifiant du message ; nul quand il n'en porte pas de lisible.
  message_id: string | null
  // MDT-78, l'horodatage du statut TEL QU'ÉCRIT (AAAAMMJJHHMMSS) : son fuseau n'est pas dit.
  emis_le: string | null
  // MDT-40 : qui a créé le message — BY l'acheteur, SE le vendeur, WK une plateforme, DFH l'administration…
  createur_role: string | null
  // MDT-110, la date du statut, civile (AAAA-MM-JJ).
  date_statut: string | null
  // MDT-113 et MDT-114 ; MDT-125 à MDT-127 — 2 000 caractères au plus chacun.
  motifs: string | null
  commentaire: string | null
  // MDG-43, les montants tels qu'écrits : une liste vide quand le message n'en porte pas.
  montants: MontantRecu[]
  lu_par: string | null
  lu_le: string
}

// Une décision de la révision sur le solde d'un compte de bilan à la fin d'un exercice (`revision_justifications`,
// ligne 41, étape R1) : justifié par des pièces, accepté sur motif (hypothèse Q3 du cabinet), ou en anomalie. Elle porte
// le solde qu'elle justifie — celui des écritures au clic, débit positif — et ne se modifie jamais : une autre la
// REMPLACE (`remplace_id`), et la décision courante d'un compte est celle qu'aucune ne remplace. Son ÉTAT (à justifier,
// justifié, à revoir…) n'est pas stocké : il se déduit du solde du jour. Le cabinet la lit ; seule `justifier_solde`
// l'écrit depuis le navigateur ; le client n'en voit rien.
export type EtatDecisionRevision = 'justifie' | 'accepte' | 'anomalie'
// `permanente` : la justification vaut au-delà de l'exercice (un bail, un tableau d'emprunt) et se propose à l'exercice
// suivant, qui la reprend (`reprise_de`).
export type PorteeDecisionRevision = 'exercice' | 'permanente'
export interface RevisionJustification {
  id: string
  dossier_id: string
  annee: number
  // Classes 1 à 5, au moins trois chiffres (le motif de `soldes_reportes`).
  compte: string
  solde: number
  etat: EtatDecisionRevision
  // Obligatoire pour un solde accepté sans pièce et pour une anomalie ; 4 000 caractères au plus.
  motif: string | null
  portee: PorteeDecisionRevision
  // L'instantané de ce que l'écran a montré au clic (étape R2) : un objet non vide, 64 Kio au plus.
  preuve_application: Record<string, unknown> | null
  remplace_id: string | null
  reprise_de: string | null
  // Repère d'audit, sans clé étrangère : qui a décidé.
  auteur: string
  cree_le: string
}

// Ce qu'une décision de la révision cite (`revision_preuves`) : une pièce ou un document du dossier — un fichier du
// cabinet à l'étape R8 —, avec l'empreinte SHA-256 de la source recopiée au moment de la citation (nulle quand la source
// n'en portait pas) et une précision (500 caractères au plus). Une source citée ne se supprime plus et ne change plus de
// dossier, sauf avec son dossier (hypothèse Q8 du cabinet, `garder_source_citee`).
export interface RevisionPreuve {
  id: string
  dossier_id: string
  justification_id: string
  piece_id: string | null
  document_id: string | null
  fichier_id: string | null
  empreinte: string | null
  precision: string | null
}

// La conclusion d'un cycle de la révision pour un exercice (`revision_conclusions`, ligne 41, étape R4) : le programme
// de travail tel qu'il a été exécuté, « révisé » ou « anomalie », les points que l'exercice suivant doit reprendre. Elle
// ne se modifie jamais : une autre la REMPLACE (`remplace_id`), et la conclusion courante d'un cycle est celle qu'aucune
// ne remplace. L'ÉTAT du cycle (en cours, révisé, revu…) n'est pas stocké : il se déduit (lib/revisionRevue.ts). Le
// cabinet la lit ; seule `conclure_cycle` l'écrit depuis le navigateur ; le client n'en voit rien.
export type EtatConclusionRevision = 'revise' | 'anomalie'
export interface RevisionConclusion {
  id: string
  dossier_id: string
  annee: number
  // L'un des onze codes de `CYCLES_DE_REVISION` (lib/revisionCycles.ts).
  cycle: string
  etat: EtatConclusionRevision
  // Le programme exécuté : une liste de `{ code, travail, fait, note }`, 64 Kio au plus, relue par `lireProgramme`.
  travaux: unknown
  // 8 000 caractères au plus.
  conclusion: string
  // 4 000 caractères au plus : la mémoire du cycle, reprise en tête du même cycle l'exercice suivant.
  a_suivre: string | null
  remplace_id: string | null
  // Repère d'audit, sans clé étrangère : qui a conclu.
  auteur: string
  cree_le: string
}

// Une note du journal d'un cycle (`revision_notes`, étape R4) : un échange avec la direction, une consultation, un
// travail fait (4 000 caractères au plus). Le journal ne fait que s'allonger : une note ne se modifie ni ne se supprime.
// Seule `noter_revision` l'écrit ; le client n'en voit rien.
export type NatureNoteRevision = 'echange_direction' | 'consultation' | 'travail'
export interface RevisionNote {
  id: string
  dossier_id: string
  annee: number
  cycle: string
  nature: NatureNoteRevision
  texte: string
  auteur: string
  cree_le: string
}

// La revue d'une conclusion par le chef du cabinet (`revision_revues`, étape R4, hypothèse Q2 du cabinet) : approuvée, ou
// à reprendre avec son observation. Une seule par conclusion : revoir de nouveau suppose une nouvelle conclusion. Seule
// `revoir_cycle` l'écrit ; le client n'en voit rien.
export type AvisRevueRevision = 'approuve' | 'a_reprendre'
export interface RevisionRevue {
  id: string
  dossier_id: string
  annee: number
  conclusion_id: string
  avis: AvisRevueRevision
  // Obligatoire pour « à reprendre » ; 4 000 caractères au plus.
  observation: string | null
  // Repère d'audit, sans clé étrangère : qui a revu.
  revu_par: string
  revu_le: string
}

// La fiche « fournisseur établi hors de France » d'une pièce d'achat ou d'une note de frais (`pieces_hors_de_france`,
// ligne 28.5, étape e2) : ce que l'e-reporting des achats transmettra de sa facture (flux 10, bloc 10.1, rôle acheteur),
// saisi par le cabinet — rien ne s'en déduit. Elle ne se modifie jamais : une autre la REMPLACE (`remplace_id`), et la
// fiche courante d'une pièce est celle qu'aucune ne remplace ; une pièce qui n'était pas un achat à l'étranger voit sa
// fiche courante RETIRÉE (`retire_le`), jamais supprimée. Le cabinet la lit ; seules `enregistrer_fiche_hors_de_france`
// et `retirer_fiche_hors_de_france` l'écrivent depuis le navigateur ; le client n'en voit rien.
export type NatureAchatHorsDeFrance = 'biens' | 'services' | 'mixte'
// 0223 : le numéro de TVA d'un fournisseur établi dans l'Union ; 0227 : le code pays et les seize premiers caractères
// de la dénomination d'un fournisseur établi hors de l'Union (règle G2.19).
export type SchemaIdentifiantFournisseur = '0223' | '0227'
export interface PieceHorsDeFrance {
  id: string
  dossier_id: string
  piece_id: string
  remplace_id: string | null
  // Règle G1.05 : 35 caractères au plus, lettres sans accent, chiffres, espaces simples et « - + _ / ».
  numero: string
  date_facture: string
  // La liste de la règle G1.01 ; la fonction n'écrit que 380 (facture) et 381 (avoir).
  type_document: string
  // La facture qu'un avoir corrige (règle G1.32) : les deux, ou aucune.
  facture_origine_numero: string | null
  facture_origine_date: string | null
  // Celle de la pièce, que la fonction recopie : la ventilation est dans la devise de la facture.
  devise: string
  // ISO 3166-1 alpha-2, jamais FR.
  pays: string
  schema_identifiant: SchemaIdentifiantFournisseur
  // Le numéro de TVA (préfixe EL pour la Grèce), ou le code pays suivi du nom : 18 caractères au plus.
  identifiant: string
  nature: NatureAchatHorsDeFrance
  autoliquidation: boolean
  // Une date de livraison OU une période de facturation (règle G1.38), facultatives.
  date_operation: string | null
  periode_debut: string | null
  periode_fin: string | null
  // Repères d'audit, sans clé étrangère : qui a écrit cette version, qui l'a retirée.
  cree_par: string | null
  cree_le: string
  retire_le: string | null
  retire_par: string | null
}

// La ventilation d'une version de la fiche (`pieces_hors_de_france_taux`), par code (règle G2.31) et taux (règle G1.24,
// l'un des TAUX_ADMIS de factureCii.ts), dans la devise de la facture. Clé primaire : la fiche, le code et le taux
// (CLES_PRIMAIRES).
export type CodeTvaHorsDeFrance = 'S' | 'E' | 'AE' | 'K' | 'G' | 'O' | 'Z'
export interface PieceHorsDeFranceTaux {
  fiche_id: string
  dossier_id: string
  code_tva: CodeTvaHorsDeFrance
  taux: number
  // Au centime, positive.
  base: number
  // Au centime ; nulle sans TVA facturée (tout code sauf S).
  tva: number
  // Le motif d'une exonération (règle G1.40) : un code VATEX et son libellé ; aucun sur une ligne S ni Z.
  motif_code: string | null
  motif_texte: string | null
}

// Le catalogue des rôles comptables (`roles_comptables`, ligne 43, étape PC1) : les comptes que l'application tient
// elle-même — la banque, les comptes de TVA, les tiers, le dirigeant… —, les racines du PCG sous lesquelles chacun se
// tient, son compte et son libellé par défaut (les constantes de `comptes.ts`), le préfixe des auxiliaires d'un rôle de
// tiers. Posé par migration, jamais écrit ensuite ; tout compte connecté le lit. `planComptable.ts` en porte la copie
// (`ROLES_COMPTABLES`), que son test confronte à la migration. `role` reste un texte : une base plus récente que le code
// peut connaître un rôle que ce code ignore.
export interface RoleComptable {
  role: string
  racines: string[]
  compte_defaut: string
  // Nul pour le capital et les deux comptes du résultat, que l'application ne nomme pas d'avance.
  libelle_defaut: string | null
  // F, FI et C pour les trois rôles de tiers, nul ailleurs.
  prefixe_auxiliaire_defaut: string | null
  ordre: number
}

// Ce qui a posé une ligne du plan d'un dossier : le dossier lui-même, le modèle du cabinet (étape PC5), la balance reprise
// (étape PC6).
export type OriginePlanComptable = 'dossier' | 'modele_du_cabinet' | 'balance_reprise'

// Un rôle qu'un dossier règle (`plan_comptable_dossier`, ligne 43, étape PC1) ; un rôle sans ligne prend le défaut du
// catalogue. Le cabinet à qui le dossier est ouvert le lit (`admin_du_dossier`, hypothèse Q3), jamais le client. Aucune
// policy ne l'écrit, et sa garde n'admet que la restauration d'une sauvegarde par le super-administrateur dans un dossier
// sans écriture : il reste vide jusqu'à l'étape PC4, et rien ne le lit avant PC2.
export interface PlanComptableDossier {
  dossier_id: string
  role: string
  // Six chiffres (hypothèse Q5), sous une racine de son rôle.
  compte: string
  // Nul : celui du catalogue ; sinon l'intitulé de la subdivision ouverte, qui peut nommer un associé (RGPD.md).
  libelle: string | null
  // Le préfixe des comptes auxiliaires d'un rôle de tiers ; nul : celui du catalogue.
  prefixe_auxiliaire: string | null
  origine: OriginePlanComptable
  // Repère d'audit, sans clé étrangère : qui a réglé la ligne, et quand.
  regle_par: string | null
  regle_le: string
}

// Les trois fonctions de lecture du plan (étape PC1), que les fonctions de la base liront à l'étape PC2 et l'application
// à l'étape PC3. `compte_du_role` rend le compte d'un rôle dans un dossier (sa ligne, sinon le défaut du catalogue) et
// lève sur un rôle inconnu (22023) ; `compte_du_dirigeant` rend le compte du dirigeant (celui que le dossier a choisi en
// engagement, le compte du rôle `exploitant` en trésorerie), nul pour un dossier que l'appelant ne voit pas ;
// `plan_du_dossier` rend le plan effectif, un rôle par ligne dans l'ordre du catalogue, et refuse en 42501 qui n'est pas
// le cabinet du dossier.
export interface ArgumentsCompteDuRole {
  p_dossier_id: string
  p_role: string
}
export interface ArgumentsCompteDuDirigeant {
  p_dossier_id: string
}
export interface ArgumentsPlanDuDossier {
  p_dossier_id: string
}
// Une ligne de `plan_du_dossier` : `application` pour un rôle que le dossier ne règle pas.
export interface LignePlanDuDossier {
  role: string
  compte: string
  libelle: string | null
  prefixe_auxiliaire: string | null
  origine: OriginePlanComptable | 'application'
}

// LES DEVIS D'UN DOSSIER (espace client, étape P5 ; migrations devis_du_client et devis_du_client_suppression, en
// production depuis le 05/11/2026 ; `DEVIS_EXPORTES`, src/lib/devis.ts, levé le même jour).
// Un devis est un BROUILLON, puis ÉMIS — numéroté « D<année>-<numéro> » dans la série du dossier et figé —, et reçoit une
// RÉPONSE une fois ; « expiré » et « facturé » se déduisent (`etatDuDevis`). Le cabinet et le client qui porte le droit
// « Ventes » le lisent ; seules les fonctions l'écrivent. Ses colonnes « client et mentions » sont celles de FactureEmise,
// sous les mêmes contraintes.
export type StatutDevis = 'brouillon' | 'emis'
export type ReponseDevis = 'acceptee' | 'refusee'

// Une ligne, telle qu'`enregistrer_devis` la réécrit dans la colonne `lignes` (jsonb), dans son ordre : quantité positive
// à quatre décimales au plus, prix à six (négatif pour une remise), un taux de TAUX_ADMIS.
export interface LigneDevis {
  designation: string
  quantite: number
  prix_unitaire_ht: number
  taux_tva: number
}

export interface Devis {
  id: string
  dossier_id: string
  // Nul jusqu'à l'émission ; unique dans le dossier ensuite.
  numero: string | null
  statut: StatutDevis
  date_emission: string
  // Le dernier jour où l'offre vaut (« valable jusqu'au ») : aucune durée légale, elle se fixe.
  date_validite: string
  objet: string | null
  tiers_nom: string
  tiers_adresse: string | null
  tiers_siret: string | null
  tiers_email: string | null
  type_client: TypeClient | null
  tiers_siren: string | null
  tiers_adresse_electronique: string | null
  code_service: string | null
  numero_engagement: string | null
  nature_operation: NatureOperation | null
  // La date ou la période d'exécution PRÉVUE (code de la consommation, art. L111-1, 3°) : la facture tirée du devis ne
  // la reprend pas.
  date_prestation: string | null
  periode_debut: string | null
  periode_fin: string | null
  livraison_adresse: string | null
  livraison_code_postal: string | null
  livraison_ville: string | null
  livraison_pays: string | null
  lignes: LigneDevis[]
  // Ceux des lignes, au centime : la base le vérifie à chaque écriture.
  montant_ht: number
  montant_tva: number
  montant_ttc: number
  // Délai d'exécution, paiement, acompte demandé : un texte imprimé.
  conditions: string | null
  mentions_legales: string | null
  // PARTAGÉES et non imprimées : le client qui porte « Ventes » les lit comme le cabinet.
  notes: string | null
  // Figé à l'émission, avec le reste.
  emetteur_nom: string | null
  emetteur_siret: string | null
  emetteur_adresse: string | null
  // Qui a fait quoi : des identifiants de compte, sans clé étrangère.
  cree_par: string | null
  cree_le: string
  emis_par: string | null
  emis_le: string | null
  reponse: ReponseDevis | null
  date_reponse: string | null
  decide_par: string | null
  decide_le: string | null
  // Le contact d'où vient le client (migration `devis_citent_un_contact`, en production depuis le 07/11/2026) : une
  // PROVENANCE sans clé, comme celle d'une facture, écrite par `enregistrer_devis` seule ; nulle sans contact.
  contact_id: string | null
}

// La facture tirée d'un devis accepté (`facturer_devis`, `facturer_acompte_devis`) : une facture vient d'un devis au plus.
// Le lien part avec le brouillon de la facture, le devis ou le dossier. Son rôle (migration `acomptes_des_devis`, en
// production) : `acompte`, une facture d'acompte du devis ; `finale`, la facture qui le solde en reprenant ses acomptes —
// et tout lien d'avant les acomptes (le défaut de la colonne, NOT NULL). Un texte, comme le générateur de Supabase le rend :
// la contrainte `devis_factures_role_check` n'admet que ces deux valeurs, que la lecture vérifie
// (lib/acomptesDuDevisLecture.ts, `LienDuDevis.role`).
export interface DevisFacture {
  id: string
  dossier_id: string
  devis_id: string
  facture_id: string
  cree_par: string | null
  cree_le: string
  role: string
}

// Les arguments de `facturer_acompte_devis` (étape P5b2), la seule fonction de la migration `acomptes_des_devis` que le
// navigateur appelle (exécutable par `authenticated`) ; elle rend l'identifiant du brouillon de la facture d'acompte.
// `p_demande` : la `DemandeAcompte` du module (lib/acompteDevis.ts), plus étroite que le `Json` du générateur ;
// `p_date_versement` : AAAA-MM-JJ, ou nulle si elle n'est pas donnée (P5B2-Q1) — le générateur écrit `string`, comme pour
// tout argument, la fonction acceptant la valeur nulle.
export interface ArgumentsFacturerAcompteDevis {
  p_dossier_id: string
  p_devis_id: string
  p_demande: DemandeAcompte
  p_date_versement: string | null
}
// Les six fonctions d'appoint de la migration, telles que le générateur les rend (il liste toute fonction du schéma) :
// aucun rôle de l'API ne les exécute — seules les fonctions de la base les appellent. Les deux gardes (`garder_marque_d_acompte`,
// `garder_lignes_d_acompte`) sont des déclencheurs : le générateur ne les rend pas.
export interface ArgumentsAcompteEnEuros { p_centimes: number }
export interface ArgumentsAcompteEnTaux { p_taux: number }
export interface ArgumentsAcomptesEnVigueur { p_devis_id: string }
export interface LigneAcomptesEnVigueur { facture_id: string; numero: string; date_emission: string; rang: number }
export interface ArgumentsFinaleActiveDuDevis { p_devis_id: string }
export interface LigneFinaleActiveDuDevis { facture_id: string; numero: string; cree_le: string; lien_id: string }
export interface ArgumentsAcompteRepartirSurLesRestes { p_cible: number; p_restes: number[] }
export interface ArgumentsAcompteRefusDeLaFinaleLaissee { p_devis_id: string; p_lignes: unknown }

// La série des devis d'un dossier, par année (clé primaire : le dossier et l'année, CLES_PRIMAIRES). Aucune policy :
// personne ne la lit hors des fonctions.
export interface DevisNumerotation {
  dossier_id: string
  annee: number
  dernier_numero: number
}

// Le seuil de signification d'un exercice (`revision_seuils`, ligne 41, étape R5) : un MONTANT fixé et motivé par le
// cabinet (hypothèse Q4) — « montant au-delà duquel les décisions économiques ou le jugement fondé sur les comptes sont
// susceptibles d'être influencés » (glossaire agréé par l'arrêté du 30/05/2024). Il ne se modifie jamais : un autre le
// REMPLACE (`remplace_id`), et le seuil courant est celui qu'aucun ne remplace. Seule `fixer_seuil_de_signification`
// l'écrit depuis le navigateur ; le client n'en voit rien.
export interface RevisionSeuil {
  id: string
  dossier_id: string
  annee: number
  // Positif, au centime.
  seuil: number
  // Pourquoi ce montant ; 4 000 caractères au plus.
  motif: string
  remplace_id: string | null
  // Repère d'audit, sans clé étrangère : qui a fixé le seuil.
  auteur: string
  cree_le: string
}

// L'explication d'une variation de la revue analytique (`revision_explications`, étape R5), sur une LIGNE : un poste de la
// 2035 avec sa nature, un total de la 2035 (`recettes`, `depenses`, `resultat`), ou un compte des classes 1 à 7. Elle
// porte les montants qu'elle commente — l'exercice, et le précédent avec sa source : l'exercice validé (`validee`), un
// repère annuel de l'onglet Estimation (`reference`), ou rien (`aucune`) — et devient « à revoir » quand ils ne sont plus
// ceux du jour (lib/revueAnalytique.ts). Elle ne se modifie jamais : une autre la REMPLACE (`remplace_id`). Seule
// `expliquer_variation` l'écrit depuis le navigateur ; le client n'en voit rien.
export type ObjetExplicationRevue = 'poste_2035' | 'total_2035' | 'compte'
export type SourcePrecedentRevue = 'validee' | 'reference' | 'aucune'
export interface RevisionExplication {
  id: string
  dossier_id: string
  annee: number
  objet_type: ObjetExplicationRevue
  // Le nom du poste (500 caractères au plus), le total, ou le numéro du compte.
  objet: string
  // La nature d'un poste ; nulle pour un total ou un compte.
  nature: 'recette' | 'depense' | null
  // Au centime : une ligne de la 2035 telle qu'elle la porte, le solde d'un compte débit positif.
  montant: number
  // Nul exactement quand la source est `aucune`.
  montant_precedent: number | null
  source_precedent: SourcePrecedentRevue
  // 4 000 caractères au plus.
  explication: string
  remplace_id: string | null
  // Repère d'audit, sans clé étrangère : qui a expliqué.
  auteur: string
  cree_le: string
}

// LE RÉGIME D'E-REPORTING D'UN DOSSIER, DATÉ, ET LA PIÈCE ÉCARTÉE APRÈS VÉRIFICATION (ligne 28.5, étape e5a ; migration
// regimes_ereporting_et_pieces_ecartees). Un régime dit : « à partir de `depuis`, le dossier déclare sous ce statut et à
// cette fréquence », tel que le cabinet le confirme ; il se retire, jamais ne se modifie. Le régime en vigueur un jour est
// le régime actif au plus grand `depuis` avant ce jour ou ce jour-là (src/lib/regimesEreporting.ts). La périodicité et
// l'option pour les débits ne regardent qu'un redevable : nulle et fausse ailleurs. Le cabinet lit les deux tables, le
// client rien ; seules leurs quatre fonctions les écrivent.
export type FrequenceTransactionsEreporting = 'decade' | 'mois' | 'bimestre'
export type FrequencePaiementsEreporting = 'mois' | 'bimestre'
export interface RegimeEreporting {
  id: string
  dossier_id: string
  // AAAA-MM-JJ : le premier jour où ce régime vaut.
  depuis: string
  statut_tva: StatutTva
  article_exoneration: ArticleExoneration | null
  tva_periodicite: PeriodiciteTva | null
  tva_sur_debits: boolean
  frequence_transactions: FrequenceTransactionsEreporting
  // Nulle sur option pour la TVA sur les débits : aucun paiement ne se déclare.
  frequence_paiements: FrequencePaiementsEreporting | null
  note: string | null
  // Repères d'audit, sans clé étrangère : qui a confirmé, qui a retiré, et quand.
  cree_par: string | null
  cree_le: string
  retire_le: string | null
  retire_par: string | null
}

// Une pièce d'achat ou une note de frais que le cabinet a vérifiée et écartée de l'e-reporting des achats, avec ce que la
// vérification a établi. Une seule active par pièce ; elle se retire (la pièce redevient à vérifier), jamais ne se modifie.
export interface PieceEcarteeEreporting {
  id: string
  dossier_id: string
  piece_id: string
  motif: string
  cree_par: string | null
  cree_le: string
  retire_le: string | null
  retire_par: string | null
}

// LA DÉCLARATION D'E-REPORTING HORS APPLICATION ET SES SOURCES (ligne 28.5, étape e5b1 ; migration declarations_ereporting).
// Une ligne dit : « le cabinet a déclaré cette période sur cette plateforme, avec ce contenu », figé, et son empreinte
// SHA-256 calculée par la base. Une seule active (`declaree`) par dossier, objet et période ; une rectificative (`RE`)
// remplace l'active, qui passe `remplacee` ; rien d'autre ne change. Les sources disent ce que le contenu déclare : la fiche
// d'un achat, une facture validée, un encaissement. Le cabinet lit les deux tables, le client rien ; seule
// `declarer_ereporting_hors_application` les écrit (src/lib/declarationsEreporting.ts).
export type ObjetDeclarationEreporting = 'ventes' | 'achats' | 'paiements'
export interface DeclarationEreportingHorsApplication {
  // Sert d'identifiant de la transmission (TT-1).
  id: string
  dossier_id: string
  objet: ObjetDeclarationEreporting
  // AAAA-MM-JJ, bornes comprises : une période du régime sous lequel elle a été jugée.
  periode_debut: string
  periode_fin: string
  // Le régime confirmé sous lequel la période a été jugée ; il peut avoir été retiré depuis (hypothèse E5-Q7).
  regime_id: string
  type_transmission: 'IN' | 'RE'
  // La déclaration qu'une rectificative remplace ; nulle pour une initiale.
  remplace_id: string | null
  canal: 'manuel'
  // La plateforme sur laquelle le cabinet a déclaré, telle qu'il la nomme (200 caractères au plus).
  plateforme: string
  // Le contenu figé (src/lib/declarationsEreporting.ts, `contenuADeclarer`) : un objet JSON d'un mégaoctet au plus.
  contenu: Record<string, unknown>
  // SHA-256 du texte du contenu, en hexadécimal, calculé par la base.
  empreinte: string
  nb_operations: number
  etat: 'declaree' | 'remplacee'
  note: string | null
  // Repère d'audit, sans clé étrangère : qui a déclaré.
  cree_par: string | null
  cree_le: string
  // L'identifiant du fichier FRR déposé (TT-1), tiré au téléchargement puis donné à la déclaration (E6-Q8) ; nul quand la
  // période a été déclarée sans fichier tiré d'ici. FACULTATIF dans ce type : la migration `identifiant_du_fichier_ereporting`
  // est PRÉPARÉE, pas appliquée (`IDENTIFIANT_DU_FICHIER_EXPORTE`) — une colonne absente d'une lecture n'est pas une colonne
  // nulle.
  identifiant_fichier?: string | null
}

export interface SourceDeclarationEreporting {
  declaration_id: string
  dossier_id: string
  genre: 'fiche' | 'facture' | 'encaissement'
  // La fiche « hors de France », la facture émise ou l'encaissement — sans clé étrangère : l'histoire d'une déclaration
  // remplacée survit à sa pièce.
  source_id: string
}

// Une entrée du dossier permanent d'un dossier (`dossier_permanent`, ligne 41, étape R7) : la lettre de mission, la
// description de l'entité, son organisation comptable, ses statuts, un bail, un contrat… (NP 2300, A9), datée, signée,
// valable pour une période, citant au plus une pièce ou un document du dossier par son empreinte. Elle ne se modifie
// jamais : une nouvelle version la REMPLACE (`remplace_id`), et la version courante se RETIRE (`retire_le`), une fois ; une
// entrée retirée ne se remplace plus. Le cabinet la lit ; seules `consigner_au_dossier_permanent` et
// `retirer_du_dossier_permanent` l'écrivent depuis le navigateur (src/lib/dossierPermanent.ts) ; le client n'en voit rien.
export type NatureDossierPermanent =
  | 'lettre_mission' | 'description' | 'organisation_comptable' | 'statuts' | 'bail' | 'contrat_emprunt' | 'contrat' | 'autre'
export interface EntreeDossierPermanent {
  id: string
  dossier_id: string
  nature: NatureDossierPermanent
  // 500 caractères au plus.
  titre: string
  // 8 000 caractères au plus ; nul quand la pièce ou le document cité suffit.
  texte: string | null
  // Au plus une source : une pièce ou un document du dossier — un fichier du cabinet à l'étape R8.
  piece_id: string | null
  document_id: string | null
  fichier_id: string | null
  // Le SHA-256 de la source, recopié au moment de la citation ; nul quand elle n'en portait pas.
  empreinte: string | null
  // AAAA-MM-JJ, bornes comprises ; nul : depuis toujours, ou sans terme.
  valable_du: string | null
  valable_jusqu_au: string | null
  remplace_id: string | null
  // Repère d'audit, sans clé étrangère : qui a consigné.
  auteur: string
  cree_le: string
  // Le retrait de la version courante, une fois : quand et par qui.
  retire_le: string | null
  retire_par: string | null
}

// Une pièce jointe que la réception par e-mail a écartée (`pieces_jointes_ecartees`, ligne 22.7) : son format n'est pas
// celui d'une pièce (PDF, JPEG, PNG, CSV), ou elle pèse plus que la borne d'une pièce ; ou son dépôt a échoué (ligne
// 22.8) ; ou elle est arrivée vide (ligne 22.91). receive-email l'écrit à la clé
// secrète, une fois par pièce jointe (l'empreinte des identifiants Resend) ; jamais le nom du fichier, son extension,
// l'expéditeur ni l'objet. Le cabinet la lit et la marque vue par `marquer_pieces_jointes_vues` seule
// (src/lib/piecesJointesEcartees.ts) ; le client n'en voit rien.
export interface PieceJointeEcartee {
  id: string
  dossier_id: string
  // L'instant où receive-email l'a reçue et écartée, posé par la base.
  recue_le: string
  // `depot` (ligne 22.8, migration `pieces_jointes_ecartees_depot`) : le dépôt a échoué ; `vide` (ligne 22.91, migration
  // `pieces_jointes_ecartees_vide`) : arrivée vide ; `bordereau` (BOR6, migration `pieces_jointes_ecartees_bordereau`, en
  // production depuis le 21/11/2026) : un PDF qui a la forme d'un bordereau de télétransmission (des noms de patients),
  // écarté avant tout dépôt par receive-email depuis le 22/11/2026 ; `numero_de_securite_sociale` (PATIENT-DOC-Q1 (A), la préparée 71
  // `pieces_jointes_ecartees_numero_de_securite_sociale`, PAS ENCORE EN BASE) : une pièce jointe dont la lecture d'extract-piece porte
  // un numéro de sécurité sociale, que receive-email n'écrit que sa constante levée — aucune ligne ne la porte avant la migration.
  raison: 'format' | 'taille' | 'depot' | 'vide' | 'bordereau' | 'numero_de_securite_sociale'
  // Le poids de la pièce jointe, en octets : zéro pour une pièce jointe arrivée vide, et pour elle seule ; plus de zéro
  // pour toute autre (`pieces_jointes_ecartees_octets`) ; inconnu (null) pour un dépôt échoué avant toute lecture, et pour
  // lui seul (`pieces_jointes_ecartees_poids_connu`).
  octets: number | null
  // SHA-256 des identifiants Resend de l'e-mail et de la pièce jointe : la clé d'idempotence, avec le dossier.
  empreinte: string
  // La marque du cabinet, une fois : quand et par qui ; nulles toutes deux tant qu'elle n'est pas vue.
  vue_le: string | null
  vue_par: string | null
}

// Ce que le CLIENT lit d'une pièce jointe écartée (ligne 22.9, migration `pieces_jointes_ecartees_au_client`) : un
// élément du tableau que rend `pieces_jointes_ecartees_du_client` — la table lui reste fermée. Ni l'identifiant, ni
// l'empreinte, ni la marque « vue » ni son auteur (src/lib/piecesJointesEcarteesClient.ts).
export interface PieceJointeEcarteeDuClient {
  // Le jour de la réception À PARIS, calculé par la base : une date civile (AAAA-MM-JJ), sans heure.
  jour: string
  raison: PieceJointeEcartee['raison']
  // Le poids tel que la table le garde : inconnu (null) d'un dépôt échoué avant toute lecture, zéro d'une vide.
  octets: number | null
}

// LES ARTICLES D'UN DOSSIER (espace client, étape A1 ; migration `articles`, présentée au cabinet et appliquée sur son
// accord : la sauvegarde lit cette table ; la vue « Articles » l'affiche depuis l'étape A2a). Un article PRÉ-REMPLIT une
// ligne de facture, qui en garde sa copie ; il se modifie, se retire et se reprend, ne se supprime jamais. Le cabinet et le
// client qui porte le droit « Ventes » le lisent, toutes colonnes ; seules `enregistrer_article`, `retirer_article` et
// `reprendre_article` l'écrivent.
// L'unité de la quantité (BT-130) : la liste fermée de la migration, `C62` (l'unité) par défaut.
export type UniteArticle = 'C62' | 'H87' | 'HUR' | 'DAY' | 'WEE' | 'MON' | 'ANN' | 'KGM' | 'MTR' | 'MTK' | 'LTR' | 'KMT' | 'LS'
export type NatureArticle = 'biens' | 'services'
export interface Article {
  id: string
  dossier_id: string
  // L'identifiant que le vendeur lui donne (BT-155) : facultatif, unique dans le dossier, retirés compris.
  reference: string | null
  // Le nom de l'article (BT-153) : mille caractères au plus.
  designation: string
  // Sa description (BT-154) : quatre mille caractères au plus.
  description: string | null
  unite: UniteArticle
  // Hors taxes, positif ou nul, six décimales au plus (G1.16).
  prix_unitaire_ht: number
  // Le taux de l'opération QUAND le dossier est redevable (G1.24) : une ligne pré-remplie applique le statut du jour.
  taux_tva: number
  nature: NatureArticle
  // Le retrait, entier ou absent : un article retiré sort des choix et garde sa référence.
  retire_le: string | null
  retire_par: string | null
  // Qui l'a créé et changé — un identifiant de compte, sans clé vers les comptes ; la reprise est une modification.
  cree_par: string | null
  cree_le: string
  modifie_par: string | null
  modifie_le: string | null
}

// L'ADRESSE DE RÉCEPTION DES FACTURES ÉLECTRONIQUES D'UN DOSSIER (espace client, étape A6a ; migration
// `adresses_reception`, présentée au cabinet et appliquée sur son accord ; aucun écran ne la
// lit encore, l'encart viendra avec l'étape A6b). L'identifiant d'adressage de l'annuaire et sa maille,
// la plateforme de réception, la date de prise d'effet, DÉCLARÉS par le cabinet ou le client qui porte « Ventes », avec ce
// qui les a vérifiés. Versionnée : une déclaration remplace la courante (`remplace_id`), rien ne se modifie ni ne se
// supprime ; seule `declarer_adresse_reception` l'écrit.
// La maille de l'annuaire (annexe 3 v1.8, DG-7-5) : l'entreprise, un établissement, un code de routage, un suffixe.
export type FormeAdresseReception = 'siren' | 'siren_siret' | 'siren_siret_routage' | 'siren_suffixe'
// Où l'adresse a été vérifiée — ou pas du tout : la seule déclaration, sans jour de vérification.
export type VerificationAdresseReception = 'portail_annuaire' | 'plateforme' | 'declaration'
export interface AdresseReception {
  id: string
  dossier_id: string
  forme: FormeAdresseReception
  // SIREN, SIREN_SIRET, SIREN_SIRET_routage ou SIREN_suffixe (DT-7-5-1) ; il commence par le SIREN du dossier.
  identifiant: string
  // Le nom de la plateforme de réception, tel que la déclaration le donne : 99 caractères au plus.
  plateforme: string
  // Date civile (AAAA-MM-JJ), entre 2000 et 2099.
  prise_effet: string
  verification: VerificationAdresseReception
  // Date civile (AAAA-MM-JJ) ; nulle si et seulement si l'adresse est déclarée sans vérification.
  verifiee_le: string | null
  // La version que celle-ci remplace ; nulle pour la première du dossier. La courante est celle qu'aucune ne remplace.
  remplace_id: string | null
  // Qui l'a déclarée — un identifiant de compte, sans clé vers les comptes —, et quand.
  auteur: string
  cree_le: string
}

// L'ÉTAT DE LA FACTURE ÉLECTRONIQUE D'UN DOSSIER, tel que `etat_facture_electronique` le rend (même migration) : des
// booléens, un nom et des dates — jamais une adresse de connexion, un identifiant, un secret, une organisation ni une
// portée — et l'adresse de réception COURANTE. Lu par src/lib/etatFactureElectronique.ts, sans rien deviner.
export interface EtatFactureElectroniqueLu {
  plateforme: {
    reliee: boolean
    // Le nom que la connexion porte ; nul quand rien n'est relié.
    nom: string | null
    // Des instants (horodatages ISO 8601), nuls quand rien n'est relié ou que rien n'a encore été fait.
    creee_le: string | null
    derniere_recuperation: string | null
    statuts_lus_le: string | null
  }
  superpdp: {
    relie: boolean
    depuis: string | null
  }
  adresse: Omit<AdresseReception, 'dossier_id' | 'remplace_id'> | null
  /** La quatrième clé de la fonction (étape C3, migration `apercu_facture_electronique`), lue par
   * lib/apercuEreporting.ts ; ABSENTE quand la fonction est celle d'hier. */
  ereporting?: import('./apercuEreporting').EreportingLu
}

// LES CONTACTS D'UN DOSSIER, LES CLIENTS DE SON CLIENT (espace client, étape A4a ; migration `contacts`, présentée au cabinet
// et appliquée sur son accord ; aucun écran ne la lit encore, ils viendront avec l'étape A4b). Un contact PRÉ-REMPLIRA le client d'une facture, qui en garde sa copie ; il se modifie, se retire, se reprend et
// s'efface — ses données vidées, la ligne gardée —, ne se supprime jamais. Le cabinet et le client qui porte le droit
// « Ventes » le lisent, toutes colonnes ; seules `enregistrer_contact`, `retirer_contact`, `reprendre_contact` et
// `effacer_contact` l'écrivent.
// Les clients seulement (MEG1-Q9, hypothèse) : les fournisseurs viendront avec les achats, et élargiront ce type.
export type GenreContact = 'client'
export interface Contact {
  id: string
  dossier_id: string
  genre: GenreContact
  // Le type que la facture connaît ; nul pour un contact effacé seulement.
  type_client: TypeClient | null
  // Deux cents caractères au plus ; « Contact effacé le JJ/MM/AAAA » pour un contact effacé ; NUL pour une fiche liée au
  // dossier d'un client (LM3, `contacts_nom_present` : un nom, ou un lien), qui se nomme par l'identité de ce dossier.
  nom: string | null
  // Texte libre, comme `factures_emises.tiers_adresse` ; nul pour un contact effacé seulement.
  adresse: string | null
  siren: string | null
  // Il commence par le SIREN ; unique dans le dossier, retirés compris.
  siret: string | null
  // À la forme de l'annuaire, pour une entreprise ou un organisme public.
  adresse_electronique: string | null
  // Pour un organisme public.
  code_service: string | null
  email: string | null
  // De 0 à 60 jours : il proposera l'échéance d'une facture.
  delai_paiement_jours: number | null
  // Mille caractères au plus, que le client « Ventes » lit comme le cabinet (le nom `notes` est réservé).
  observations: string | null
  // LM3 (migration `fiche_liee_au_dossier_du_client`, en base depuis le 12/11/2026) : le dossier du client qu'une fiche du
  // dossier du cabinet désigne. Liée, la fiche n'a ni nom ni identité (`contacts_fiche_liee_sans_identite`), qui se lisent
  // du dossier (`identites_des_fiches_liees`) ; `estFicheLiee` écarte ces lignes des lecteurs d'hier, et un lecteur du nom
  // passe par `contactNomme` (lib/fichesLiees.ts), jamais une chaîne vide affichée comme un nom.
  dossier_client_id: string | null
  /** LM3-Q1 (B) : quand la fiche a été déliée du dossier de son client, et par qui, entiers ou nuls. */
  delie_le: string | null
  delie_par: string | null
  // Le retrait et l'effacement, chacun entier ou absent, et jamais les deux.
  retire_le: string | null
  retire_par: string | null
  efface_le: string | null
  efface_par: string | null
  // Qui l'a créé et changé — un identifiant de compte, sans clé vers les comptes ; la reprise est une modification.
  cree_par: string | null
  cree_le: string
  modifie_par: string | null
  modifie_le: string | null
  // EXP58-Q2 (migration `codes_des_clients`, en production depuis le 25/11/2026, 253 ; lib/codesDesClients.ts,
  // `CODES_DES_CLIENTS_PREVUS`, levé) : le code de la fiche, C et cinq chiffres, posé par la base à sa création et gardé,
  // l'effacement compris ; NOT NULL en base. FACULTATIF ici tant que l'état d'avant se joue (le drapeau baissé : avant la
  // migration, ou après son retour, la colonne n'existe pas et `select('*')` ne la rend pas — une colonne absente d'une lecture
  // n'est pas une colonne nulle), comme les colonnes de la régularisation de `cotisations_declarees`.
  code_client?: string
}

// LES PARAMÈTRES DE FACTURATION D'UN DOSSIER (espace client, étape A5a ; migration `parametres_facturation`, présentée au
// cabinet et appliquée sur son accord : `PARAMETRES_FACTURATION_EXPORTES`, lib/parametresFacturation.ts). Une
// VERSION : ce que les factures du dossier proposeront ou imprimeront de ses conditions, et le RIB imprimé. Une saisie
// nouvelle remplace la courante (`remplace_id`, une chaîne par dossier) ; rien ne se modifie, sauf le RIB PROPOSÉ de la
// courante, que le cabinet confirme. Le cabinet et le client qui porte le droit « Ventes » la lisent, toutes colonnes ;
// seules `enregistrer_parametres_facturation` et `confirmer_rib` l'écrivent.
// L'état du RIB (MEG1-Q12, hypothèse) : proposé quand un client « Ventes » l'a posé ou changé, confirmé quand le cabinet
// l'a posé ou confirmé ; nul sans IBAN.
export type EtatRib = 'propose' | 'confirme'
export interface ParametresFacturation {
  id: string
  dossier_id: string
  // De 0 à 60 jours (C. com., art. L441-10, I) : il proposera l'échéance d'une facture.
  delai_paiement_jours: number | null
  // L'un des huit moyens du registre des encaissements.
  moyen_prefere: MoyenEncaissement | null
  // Trois cents caractères au plus, chacun ; jamais faits que de blancs.
  escompte: string | null
  penalites: string | null
  // Mille caractères au plus.
  mentions_complementaires: string | null
  // Cinq cents caractères au plus.
  pied_de_page: string | null
  // Sous sa forme électronique (sans espace, en majuscules), sa clé ISO 13616 vérifiée par la fonction.
  iban: string | null
  // Huit ou onze caractères (ISO 9362), avec l'IBAN seulement.
  bic: string | null
  // Soixante-dix caractères au plus (EPC069-12, AT-21), avec l'IBAN seulement.
  titulaire_compte: string | null
  rib_etat: EtatRib | null
  // Qui a confirmé le RIB et quand — tous deux nuls tant qu'il n'est que proposé ; repris tels quels par une version qui
  // ne change pas le RIB.
  rib_confirme_par: string | null
  rib_confirme_le: string | null
  remplace_id: string | null
  // Qui a enregistré la version — un identifiant de compte, sans clé vers les comptes —, et quand.
  auteur: string
  cree_le: string
  // Le logo des factures de la version (étape A5c1, migration `logo_des_factures`) : son chemin dans le seau `ventes`,
  // `<dossier>/logos/<empreinte>.png` ou `.jpg`, et son empreinte SHA-256 — ensemble ou nuls. ABSENTS de la lecture
  // (`undefined`) tant que la migration n'est pas en base : une colonne qu'on n'a pas lue n'est pas un logo retiré
  // (src/lib/logoDesFactures.ts ne dit alors rien du logo).
  logo_chemin?: string | null
  logo_sha256?: string | null
  // L'adresse de réponse des e-mails du dossier (MAIL-REPONSE-Q1 (A), migration `adresse_de_reponse`, en production depuis le
  // 14/12/2026, 323) : une adresse, ou nulle. Facultative dans ce type, comme les colonnes du logo : une lecture qui ne la
  // rendrait pas (une base sans la migration, son retour joué) n'est pas une adresse nulle (src/lib/adresseDeReponse.ts).
  adresse_de_reponse?: string | null
  // L'état de l'adresse de réponse (MAIL-REPONSE-Q2 (C), la préparée 66 `adresse_de_reponse_confirmee`, PAS APPLIQUÉE) : facultatifs
  // tant qu'elle n'est pas en base — une colonne absente de la lecture n'est pas une colonne nulle (src/lib/adresseDeReponseConfirmee.ts).
  adresse_de_reponse_etat?: 'proposee' | 'confirmee' | null
  adresse_de_reponse_posee_par?: string | null
  adresse_de_reponse_confirmee_par?: string | null
  adresse_de_reponse_confirmee_le?: string | null
}

// LE STOCK DE CLÔTURE D'UN COMPTE (ligne 36, LIA2 ; migration `stocks_de_cloture`, préparée, pas appliquée — lib/stocks.ts) :
// la valeur HORS TAXES de l'inventaire physique au 31 décembre, par dossier d'engagement, exercice et compte de stock du plan.
// Écrit par `enregistrer_stock_de_cloture` seule, retiré par `retirer_stock_de_cloture` ; figé par la validation.
export interface StockDeCloture {
  id: string
  dossier_id: string
  exercice: number
  compte_stock: string
  /** En centimes entiers ; zéro : la saisie « néant ». */
  montant_centimes: number
  methode: 'cmup' | 'peps' | 'cout_specifique'
  objet: string
  piece_citee_id: string | null
  version: number
  cree_par: string
  modifie_par: string
  modifie_le: string
}

// LES PAIEMENTS DE L'ASSURANCE MALADIE (conception 53, NOE3 ; migration `paiements_assurance_maladie`, en production depuis
// le 20/11/2026 — lib/paiementsAssuranceMaladie.ts). Un import et les paiements agrégés qu'il a apportés : des dates, des
// entiers, une part de la liste, AUCUN texte, aucune donnée de patient. Écrits par `importer_paiements_assurance_maladie`,
// retirés ensemble par `retirer_import_assurance_maladie` ; aucune mise à jour. Ils ne comptent dans aucun moteur.
export interface ImportAssuranceMaladie {
  id: string
  dossier_id: string
  periode_du: string
  periode_au: string
  /** Nuls quand le fichier ne dit pas les rejets — jamais zéro sur un non-dit. Une part rejetée d'une facture compte un rejet. */
  nombre_de_rejets: number | null
  montant_rejete_centimes: number | null
  importe_par: string
  importe_le: string
}

export interface PaiementAssuranceMaladie {
  id: string
  dossier_id: string
  import_id: string
  date_journee_comptable: string
  regime: number | null
  caisse: number | null
  /** L'organisme complémentaire de la part complémentaire, en chiffres ; nul : non dit (la migration amendée le 19/11/2026,
   *  BOR-Q5 (B), BORQ5-Q1 (A)), et toujours pour les autres parts. */
  organisme_complementaire: number | null
  part: 'obligatoire' | 'complementaire' | 'forfait'
  /** Le net, régularisations déduites, en centimes. */
  montant_centimes: number
  /** Négatif ou nul, en centimes. */
  regularisations_centimes: number
  nombre_de_factures: number
}

// LA TRACE DES PAIEMENTS DE L'ASSURANCE MALADIE REMPLACÉS (conception 53, § 14.2, NOE4R-Q2 ; migration
// `remplacement_des_journees_assurance_maladie`, en production depuis le 29/11/2026, 266, collée — lib/remplacementDesJourneesAssuranceMaladie.ts). Une
// ligne par paiement qu'un nouvel export a remplacé : sa clé, ses chiffres d'avant et d'après, l'import qui l'avait apporté et
// celui qui le remplace (sans clé étrangère : la trace survit à leur retrait), qui et quand. Aucun texte, aucune donnée de
// patient ; écrite par `remplacer_journees_assurance_maladie` seule, jamais modifiée.
export interface RemplacementAssuranceMaladie {
  id: string
  dossier_id: string
  import_id: string
  ancien_import_id: string
  date_journee_comptable: string
  regime: number | null
  caisse: number | null
  organisme_complementaire: number | null
  part: 'obligatoire' | 'complementaire' | 'forfait'
  ancien_montant_centimes: number
  ancien_regularisations_centimes: number
  ancien_nombre_de_factures: number
  nouveau_montant_centimes: number
  nouveau_regularisations_centimes: number
  nouveau_nombre_de_factures: number
  remplace_par: string
  remplace_le: string
}

// LES OPTIONS D'UN CABINET (conception 56, OPT1 ; migration `options_des_cabinets`, préparée, pas appliquée —
// lib/modulesDuCabinet.ts). Une ligne par cabinet et par module ; une ligne absente est un module fermé. Écrite par
// `regler_option_du_cabinet` seule (le super-administrateur), lue par l'équipe du cabinet ; le client lit ses modules par
// `modules_ouverts_du_dossier`. Elle ne change ni qui lit quoi ni aucun chiffre.
export interface OptionDuCabinet {
  cabinet_id: string
  module: ModuleOptionnel
  ouverte: boolean
  /** Le super-administrateur qui l'a réglée ; nul pour les lignes que la migration a posées. */
  changee_par: string | null
  changee_le: string
}

// LE FACTURÉ À L'ASSURANCE MALADIE (conception 59, BOR3 ; migration `factures_assurance_maladie`, en production depuis le 20/11/2026 —
// lib/importDuFactureAssuranceMaladie.ts). Un import de bordereaux de télétransmission et les totaux qu'il a apportés : des
// dates, des entiers, une part de la liste, AUCUN texte, aucune donnée de patient. Écrits par
// `importer_factures_assurance_maladie`, retirés ensemble par `retirer_import_factures_assurance_maladie` ; aucune mise à jour.
// Le registre des lots (`lots_teletransmission_importes`, des empreintes) et la clé du dossier (`cles_des_lots_teletransmission`)
// n'ont aucun type ici : aucun rôle de l'API ne les lit. Ils ne comptent dans aucun moteur.
export interface ImportFacturesAssuranceMaladie {
  id: string
  dossier_id: string
  premier_lot_le: string
  dernier_lot_le: string
  nombre_de_lots: number
  /** La somme des factures que ses lots annoncent : un ordre de grandeur (BOR2-Q1 (A)). */
  nombre_de_factures: number
  importe_par: string
  importe_le: string
}

export interface FactureAssuranceMaladie {
  id: string
  dossier_id: string
  import_id: string
  /** La date de création des lots (l'en-tête du bordereau), jamais une date de soins. */
  date_creation_lot: string
  part: 'obligatoire' | 'complementaire'
  /** Le régime et la caisse de la part obligatoire ; nuls pour la part complémentaire. */
  regime: number | null
  caisse: number | null
  /** L'organisme complémentaire de la part complémentaire, en chiffres ; nul : non dit (BORQ5-Q1 (A)). */
  organisme_complementaire: number | null
  /** Le facturé de la part, en centimes, signé. */
  montant_centimes: number
  nombre_de_lots: number
  nombre_de_factures: number
}

// L'AFFECTATION DU RÉSULTAT ET L'APPROBATION DES COMPTES (lignes 33 et 45, AFF2 ; migration `affectation_du_resultat`,
// préparée). Une décision par version, immuable : elle se remplace ou se retire, jamais ne se supprime. Ce qu'elle a lu est
// figé avec elle (`soldes_lus` aux noms de `SoldesAvantAffectation`, src/lib/affectationDuResultat.ts).
export type EtatDeLAffectation = 'en_vigueur' | 'remplacee' | 'retiree'

export interface AffectationDuResultat {
  id: string
  dossier_id: string
  exercice_affecte: number
  version: number
  etat: EtatDeLAffectation
  organe: 'assemblee' | 'consultation_ecrite' | 'acte_unanime' | 'associe_unique'
  nombre_d_associes_declare: 'un' | 'plusieurs'
  date_decision: string
  comptes_approuves: boolean
  date_mise_en_paiement: string | null
  reserves_statutaires_distribuables: boolean
  resultat_centimes: number
  forme_juridique: string
  capital_centimes: number
  soldes_lus: Record<string, number>
  document_chemin: string | null
  document_empreinte: string | null
  cree_par: string
  cree_le: string
  fin_par: string | null
  fin_le: string | null
}

/** Une ligne de la répartition d'une décision (clé primaire : la décision et le rang). */
export interface LigneDAffectationEnBase {
  affectation_id: string
  dossier_id: string
  rang: number
  origine: 'benefice' | 'perte' | 'report_crediteur' | 'autres_reserves' | 'reserves_statutaires'
  destination: 'reserve_legale' | 'reserves_statutaires' | 'autres_reserves' | 'report_crediteur' | 'report_debiteur' | 'dividendes'
  montant_centimes: number
}

// LES RÉGLAGES DE L'EXPORT VERS UN LOGICIEL COMPTABLE (EXP-Q4 (A) ; migration `reglages_d_export`, en production depuis le
// 25/11/2026, 252 — lib/reglagesDExport.ts, `REGLAGES_D_EXPORT_PREVUS`, levé). Une ligne par dossier et par logiciel ; un réglage nul est « à saisir »,
// jamais une valeur par défaut. Écrite par `enregistrer_reglages_d_export` seule, contre la version lue ; lue par le cabinet du
// dossier, jamais par un client.
export interface ReglagesDExport {
  id: string
  dossier_id: string
  /** Un logiciel de la liste fermée de la base, `logiciels_d_export()` : un `ProfilDExport` de lib/profilsDExport.ts. */
  logiciel: string
  /** De 6 à 12 ; nul : à saisir. */
  longueur_des_comptes: number | null
  forme_des_tiers: 'nos_auxiliaires' | 'sans_auxiliaires' | null
  /** Le code, dans le logiciel, de chacun des cinq journaux de l'application (1 à 20 lettres ou chiffres) ; nul : à saisir. */
  journal_ac: string | null
  journal_ve: string | null
  journal_bq: string | null
  journal_od: string | null
  journal_an: string | null
  version: number
  /** Le compte du dernier enregistrement, posé par la fonction. */
  regle_par: string
  regle_le: string
}

// LE JOURNAL DES EXPORTS VERS UN LOGICIEL COMPTABLE (EXP-Q3 (A) ; migration `exports_vers_un_logiciel`, en production depuis le
// 07/12/2026, 298 — lib/journalDesExports.ts, `JOURNAL_DES_EXPORTS_PREVU`, levé). Une ligne par export parti ; aucune colonne de
// texte libre. Écrite par `noter_export_vers_un_logiciel` seule, jamais réécrite ni retirée (sa garde) ; partie avec son dossier ;
// lue par le cabinet du dossier, jamais par un client.
export interface ExportVersUnLogiciel {
  id: string
  dossier_id: string
  /** Un logiciel de la liste fermée de la base, `logiciels_d_export()` : un `ProfilDExport` de lib/profilsDExport.ts. */
  logiciel: string
  /** L'année de l'exercice exporté : celle de son dernier jour. */
  annee: number
  /** La période exportée, AAAA-MM-JJ, bornes comprises. */
  du: string
  au: string
  sans_a_nouveaux: boolean
  nb_ecritures: number
  nb_lignes: number
  /** SHA-256, en hexadécimal minuscule, du fichier d'écritures parti. */
  empreinte_du_fichier: string
  /** SHA-256, en hexadécimal minuscule, des lignes du FEC réglementaire de la période (lib/journalDesExports.ts). */
  empreinte_des_lignes: string
  /** Le compte qui a exporté et l'instant, posés par la fonction. */
  exporte_par: string
  exporte_le: string
}

// LES DONNÉES DES DÉDUCTIONS DU MÉDECIN CONVENTIONNÉ DE SECTEUR I (conception 67, MEDS2 ; migration `deductions_du_medecin`, en
// production depuis le 07/12/2026 — lib/deductionsDuMedecinEnBase.ts, `DEDUCTIONS_DU_MEDECIN_PREVUES`, levé). Une ligne par dossier et
// par exercice ; chaque condition déclarée nulle tant qu'elle n'est pas dite ; lue et écrite par le cabinet du dossier, jamais par
// un client ; figée par la validation de son exercice. L'écran en lit le sous-ensemble `DeductionsDuMedecinEnBase`
// (lib/deductionsDuMedecinVue.ts), sans l'auteur ni la création.
export interface DeductionsDuMedecin {
  id: string
  dossier_id: string
  /** De 2023 à 2100. */
  annee: number
  secteur: 'secteur_1' | 'secteur_2' | 'non_conventionne' | null
  categorie: 'omnipraticien' | 'specialiste_medical' | 'chirurgien' | 'electroradiologiste_qualifie' | null
  option_2_pourcent: boolean | null
  /** Tenue par la base (MEDS2-Q4 (B)) : nulle sans option ; l'instant de la pose ou du dernier changement de l'option. */
  option_2_pourcent_saisie_le: string | null
  /** Les honoraires conventionnels du relevé SNIR, en centimes entiers (dépassements exclus, MEDS1-Q3 (A)). */
  honoraires_conventionnels_centimes: number | null
  depot_de_la_2035: 'deposee_dans_le_delai' | 'deposee_hors_delai' | 'pas_encore_deposee' | null
  /** Tenus par la base (MEDS2-Q4 (B)), sauf à l'insertion du super-administrateur (la restauration). */
  cree_par: string | null
  cree_le: string
  modifiee_le: string
}

// LES VÉHICULES DE TOURISME AUX FRAIS RÉELS (conception 65, VEH1 ; migration `vehicules_au_reel`, la préparée 28, et le refus
// inverse de la 35 sur `vehicules`, appliquées le jour de la levée — lib/vehiculesAuReelEnBase.ts, `VEHICULES_AU_REEL_PREVUS`,
// levé). Une ligne par véhicule et par année : un bien du registre (`immobilisation_id`) ou un véhicule loué (`libelle`, ses dates,
// la part annuelle du loyer non déductible, ses loyers de l'année) ; lue et écrite par le cabinet du dossier, jamais par un client ;
// figée par la validation de son année. L'écran en lit le sous-ensemble `VehiculeAuReelEnBase` (lib/vehiculesAuReelVue.ts), sans
// l'auteur ni la création.
export interface VehiculeAuReel {
  id: string
  dossier_id: string
  /** De 2000 à 2100. */
  annee: number
  immobilisation_id: string | null
  /** Une location seulement : une désignation courte, 80 caractères au plus, sur une ligne. */
  libelle: string | null
  genre: 'voiture_particuliere' | 'hors_du_plafond'
  norme_co2: 'wltp' | 'nedc' | null
  /** De 0 à 999 g/km, avec sa norme. */
  co2: number | null
  premiere_mise_en_circulation: string | null
  /** La part professionnelle de l'année, une fraction exacte : 0 < numérateur ≤ dénominateur ≤ 1 000 000. */
  part_pro_numerateur: number
  part_pro_denominateur: number
  /** Une voiture particulière louée : la part ANNUELLE du loyer non déductible que communique le bailleur, en euros. */
  loyer_non_deductible: number | null
  /** Une location : ses loyers de l'année, en euros, au montant que leurs pièces retiennent en charge (VEHLOC2-Q1 (B)). */
  loyers_de_l_annee: number | null
  location_debut: string | null
  location_fin: string | null
  /** Tenus par la base (MEDS2-Q4 (B)), sauf à l'insertion du super-administrateur (la restauration). */
  cree_par: string | null
  cree_le: string
  modifiee_le: string
}

// LA SORTIE D'UN BIEN DU REGISTRE (conception 63, SORTIE1 ; migration `sorties_d_immobilisations`, rangée dans l'export avec son
// application en production — lib/sortieDImmobilisationEnBase.ts, `SORTIE_D_IMMOBILISATION_PREVUE`, levé). Une par bien, saisie par le
// cabinet du dossier seul (aucune branche client), figée avec l'exercice de sa date ; aucun texte libre. L'écran et les moteurs en
// lisent le sous-ensemble `SortieEnBase` (lib/sortieDImmobilisationEnBase.ts), relu ligne à ligne.
export interface SortieDImmobilisation {
  id: string
  dossier_id: string
  immobilisation_id: string
  nature: 'cession' | 'mise_au_rebut' | 'retrait'
  /** Le jour de la sortie, AAAA-MM-JJ. */
  date_sortie: string
  /** Le prix net des frais de cession, la valeur vénale d'un retrait, ce que rapporte une mise au rebut ; numeric(14, 2), positif ou nul. */
  prix: number
  /** La quote-part professionnelle, plus que rien et au plus le tout ; le dénominateur au plus 10 000. */
  quote_part_numerateur: number
  quote_part_denominateur: number
  base_deductible: number | null
  annees_sous_bareme: number[]
  deduits_du_cumul_repris: number | null
  /** Le taux retenu de l'article 151 septies (SORTIE2-Q1 (B)) : les deux termes ensemble, ou aucun. */
  exoneration_numerateur: number | null
  exoneration_denominateur: number | null
  /** Tenus par la base : l'auteur à la pose (sauf à l'insertion du super-administrateur, la restauration), le dernier changement. */
  cree_par: string | null
  cree_le: string
  modifiee_le: string
}
