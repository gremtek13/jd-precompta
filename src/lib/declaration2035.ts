import { dotationDansLeCumulRepris, dotationDeLExercice } from './amortissements'
import {
  dateDeSortieDuBien, dotationDeLExerciceAvecSortie, plusEtMoinsValuesPourLa2035, type PlusEtMoinsValuesDeLa2035,
  type SortiesDuRegistre,
} from './sortieDImmobilisation'
import {
  reintegrationsDesVehiculesPourLa2035, type ReintegrationsDesVehicules, type VehiculesAuReel,
} from './vehiculesAuReelDeLa2035'
import {
  PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES, reintegrationsDesBiensMixtesPourLa2035, type PartsProfessionnellesDesBiens,
  type ReintegrationsDesBiensMixtes,
} from './partProfessionnelleDesBiens'
import { rattachementsQuiComptent, resteRegleParSaReprise } from './facturesSources'
import { anneeDe } from './format'
import { piecesDuPrixDeCession, prixDeCessionEncaisses, type PrixDeCessionEncaisses } from './prixDeCessionEncaisse'
import { indemniteKilometriqueCentimes, totalIndemnitesKilometriques, vehiculeDuDossier } from './baremeKilometrique'
import { arrondiDeLaLiquidation } from './liquidationTva'
import { montantRetenu } from './montantRetenu'
import type { PartDuReleve } from './partsDuReleve'
import type { RecetteDeCaisse, RecettesDeCaisse } from './recettesDeCaisse'
import type { PlanComptable } from './planComptable'
import {
  compteDuProduit, fraisDesMouvements, type EcrituresDesVentesFacturees, type FraisDUnMouvement,
} from './ecrituresVentesFacturees'
import { centimesParDateSelon, partDeLAnnee, rattachementsTresorerie, type PaiementsDesPieces } from './rattachement'
import type { TotalKilometrique } from './baremeKilometrique'
import type { CotisationComptee } from './cotisationRapprochee'
import { compteDesAutresImpots } from './autresImpotsDesCotisations'
import type { EcritureLibreDesExports, EcrituresLibresDesExports } from './ecrituresLibresDesExports'
import { lignesDeResultatLibres, type LigneDeResultatLibre } from './ecrituresLibresDeLa2035'
import type { MouvementBancaire } from './affectationBanque'
import type { Categorie, CotisationDeclaree, DeclarationTva, Immobilisation, Piece, VehiculeDossier } from './types'
import {
  exemplaireDUneFactureSource, type ExcedentVenteFacturee, type PartVenteFacturee, type VenteEcartee, type VentesFacturees,
} from './ventesFacturees'
import { PARTS_PERSONNELLES_ABSENTES, partageDansLesMoteurs, type PartNonPartagee, type PartPersonnelleHorsDeLa2035, type PartsPersonnelles } from './partsPersonnellesDesMoteurs'

// Moteur de la déclaration 2035 (bénéfices non commerciaux, régime de la déclaration contrôlée).
//
// Produit une structure « poste → montant » que plusieurs sorties consomment : d'abord le
// remplissage du formulaire officiel, plus tard une télétransmission EDI-TDFC. C'est pour ça que le
// calcul vit ici et pas dans l'écran Clôture : une sortie fiscale ne doit pas dépendre de ce qu'un
// composant React se trouve avoir en mémoire, et elle doit être vérifiable par des tests.
//
// **Ce moteur totalise, il ne déclare pas.** Il ne calcule aucun impôt, n'applique aucune option
// fiscale (abattements, exonérations ZFU, frais forfaitaires...) et ne décide pas du sort des
// postes : il regroupe ce qui a été saisi et validé. L'arbitrage reste celui de l'expert-comptable,
// et c'est pour ça que tout ce qui est écarté est remonté plutôt que retiré en silence.

export const POSTE_AMORTISSEMENTS = 'Amortissements'
export const POSTE_COTISATIONS = 'Cotisations sociales personnelles'
// Ligne 13 du 2035-A (case BS), « Autres impôts » : la part d'une échéance de cotisation que l'Urssaf appelle au titre de la
// contribution à la formation professionnelle et de la CURPS (EXP58-Q6, lib/autresImpotsDesCotisations.ts), que le moteur
// sort de la ligne 25. L'intitulé imprimé de la ligne, celui qu'une catégorie peut aussi porter : les deux s'y additionnent.
export const POSTE_AUTRES_IMPOTS = 'Autres impôts'
// Ligne 14 du 2035-A (case BV). Un poste À PART de POSTE_COTISATIONS, parce que le formulaire les
// sépare : la CSG déductible ne transite pas par la ligne 25.
export const POSTE_CSG_DEDUCTIBLE = 'CSG déductible'
// Le « total A » du cadre 7 du 2035-B, que le bas du formulaire envoie ligne 23 du 2035-A. Un poste
// à lui, et non un ajout au poste « Frais de véhicules » des pièces : les deux arrivent dans la même
// case BJ mais n'ont pas la même origine, et les confondre rendrait la case impossible à justifier —
// or ce sont précisément les deux montants qui ne doivent pas coexister (voir doublonFraisVehicules).
export const POSTE_INDEMNITES_KM = 'Indemnités kilométriques'
// L'ARRONDI DE LA LIQUIDATION DE LA TVA (ligne 26.8, lib/liquidationTva.ts) : chaque ligne de la CA3 s'arrondit à
// l'euro, et ce qui sépare la TVA déclarée de celle que les comptes portent au centime va au 658000 ou au 758000.
// C'est un vrai produit ou une vraie charge — l'euro payé en plus ou en moins au Trésor —, de quelques euros au plus :
// la 2035 le compte dans les « Gains divers » (AF) ou les « Frais divers de gestion » (BM), l'année de la fin de la
// période, celle de l'écriture. Deux postes ordinaires, qu'une catégorie peut aussi porter.
export const POSTE_ARRONDIS_TVA_PRODUIT = 'Gains divers'
export const POSTE_ARRONDIS_TVA_CHARGE = 'Autres frais divers de gestion'
// LES VENTES FACTURÉES (ligne 28.6, chantier EC-Q3, étape VF3b1) : la recette d'une facture validée SOURCE de sa vente,
// encaissement par encaissement (lib/ventesFacturees.ts). Ligne 1 du 2035-A, case AA, sous son libellé officiel — celui
// que le rattachement des postes connaît déjà (lib/cases2035.ts, qui l'importe d'ici). Un poste à lui, et non celui de
// la catégorie des ventes d'un dossier : il n'en a pas, et le libellé du formulaire ne laisse aucun doute sur la case. Les
// débours (ligne 2, AB) restent hors du chantier.
export const POSTE_VENTES_FACTUREES = 'Recettes encaissées y compris les remboursements de frais'
// LES FRAIS D'UN MOUVEMENT D'ENCAISSEMENTS (ligne 28.65, chantier EC-Q3, VF4C3-Q1, faite sur la recommandation) : la
// catégorie dont le poste les reçoit, par son code stable — là où vont déjà les frais bancaires du relevé.
export const CODE_CATEGORIE_FRAIS_BANCAIRES = 'frais_bancaires'

/**
 * LES ÉCRITURES DES VENTES FACTURÉES, TELLES QUE LA 2035 EN LIT LES FRAIS D'UN MOUVEMENT D'ENCAISSEMENTS. `sans_bascule` :
 * le dossier n'a pas basculé — aucune facture n'y est source (la base le garantit), aucun mouvement n'est classé par ses
 * encaissements : il n'a pas de tels frais. `composees` : la composition (lib/ecrituresVentesFacturees.ts) faite sur les
 * sources lues EN ENTIER, au plan et au modèle du dossier — la même que celle de l'onglet Écritures. Un dossier basculé
 * dont la lecture n'est pas revenue entière n'a PAS de 2035 : l'appelant ne l'appelle pas, et l'écran le dit. Sans valeur
 * par défaut, comme `EcrituresDesVentesDeLaCa3` (lib/liquidationTva.ts).
 */
export type EcrituresDesVentesDeLa2035 =
  | { etat: 'sans_bascule' }
  | { etat: 'composees'; composition: Pick<EcrituresDesVentesFacturees, 'dossierId' | 'ecritures'> }

/** Les frais d'un mouvement d'encaissements que la 2035 ne range sur aucune ligne, et pourquoi. */
export interface FraisSansPoste {
  frais: FraisDUnMouvement
  /** La catégorie « Frais bancaires » retenue (celle du dossier, sinon la commune) ; nulle quand le dossier n'en a aucune. */
  categorie: Categorie | null
}

/**
 * LA CATÉGORIE « FRAIS BANCAIRES » D'UN DOSSIER : la sienne quand il en a une, la commune à tous les cabinets sinon
 * (`dossier_id` nul ; lib/categoriesCommunes.ts). Aucune règle de préséance par code n'existait dans le code : celle-ci est
 * la règle d'une catégorie propre, qui l'emporte sur la commune du même code — la contrainte `unique (dossier_id, code)`
 * les laisse coexister. Jamais une catégorie d'un autre dossier. Nulle quand aucune ne porte ce code.
 */
export function categorieDesFraisBancaires(categories: readonly Categorie[], dossierId: string): Categorie | null {
  const duCode = categories.filter((c) => c.code === CODE_CATEGORIE_FRAIS_BANCAIRES)
  return duCode.find((c) => c.dossier_id === dossierId) ?? duCode.find((c) => c.dossier_id == null) ?? null
}

// Un poste de la déclaration. `montant` est positif : c'est `nature` qui porte le sens. Mélanger les deux
// (une charge en négatif) obligerait chaque consommateur — PDF, EDI, écran — à refaire la même convention
// de signe, et une seule erreur suffirait à inverser une ligne.
//
// SAUF UN POSTE DONT LES AVOIRS ET REMBOURSEMENTS DE L'EXERCICE DÉPASSENT CE QU'IL COMPTE : il reste
// NÉGATIF, sous sa nature. Le moteur prenait la valeur absolue du total, si bien qu'un remboursement de
// frais bancaires reçu une année sans frais payés comptait en DÉPENSE — le résultat se trompait du double
// de son montant, en silence, et la situation intermédiaire, qui ne retourne rien, disait autre chose sur
// la même année. Trouvé en comparant la 2035 aux écritures (lib/concordance2035.ts), où l'écart ne se
// serait expliqué par aucune source. Une CASE négative ne se dépose pas : `casesNegatives`
// (lib/cases2035.ts) la signale, et l'arbitrage reste celui du cabinet.
export interface LigneDeclaration {
  poste: string
  nature: 'recette' | 'depense'
  montant: number
  // Nombre de pièces derrière ce total, pour que le montant se justifie d'un clic.
  nbPieces: number
  // Et de mouvements bancaires comptés sans justificatif — affectés à une catégorie, échéances d'emprunt
  // ou mouvements ventilés (voir lib/partsDuReleve.ts) : leur preuve est le relevé, et les compter avec
  // les pièces ferait chercher des pièces qui n'existent pas. Un mouvement, pas une part : ventilé sur
  // deux catégories du même poste, il compte une fois.
  nbMouvements: number
  // Et d'encaissements de factures (étape VF7d, ligne 28.65) : la preuve d'une vente facturée est le registre des
  // encaissements, ni une pièce ni un mouvement. Une entrée du registre, pas une part : réparti sur deux taux, un
  // encaissement compte une fois ; une contre-passation est une entrée du registre, elle compte aussi, dans l'année de sa
  // date. Le mouvement qu'un encaissement cite ne s'y ajoute pas aux mouvements : il est réservé à ses encaissements (G2).
  nbEncaissements: number
  // Et d'opérations de caisse (étape C3a, ligne 26.6) : la preuve d'une recette en espèces est le brouillard du praticien,
  // récapitulé par l'opération d'un jour — ni pièce, ni mouvement, ni encaissement. PRÉSENT SEULEMENT QUAND LA 2035 A LU LA
  // CAISSE (`RecettesDeCaisse` lue), zéro compris ; ABSENT quand la caisse l'est (le drapeau baissé) : la ligne est alors,
  // au caractère près, celle d'avant la caisse — et l'instantané validé qu'on en tire, la version 2 d'hier
  // (lib/validationExercice.ts).
  nbOperationsDeCaisse?: number
  // Et d'écritures libres de l'expert-comptable (EL4) : leur preuve est l'état des écritures libres (EL3), ni une pièce ni un
  // mouvement. Une écriture, pas une ligne ; son extourne est la même écriture. PRÉSENT SEULEMENT QUAND LA 2035 A LU LES
  // ÉCRITURES LIBRES, zéro compris ; ABSENT sinon (le drapeau baissé) : la ligne d'hier, au caractère près.
  nbEcrituresLibres?: number
}

// Ce qui n'a PAS été pris dans le calcul, avec la raison. Sur une déclaration fiscale, une pièce
// écartée en silence est un manquant que personne ne verra jamais : l'ancien calcul, dans
// ClotureTab, faisait un simple `continue`. Ces listes existent pour que l'écran les affiche.
export interface ExclusionsDeclaration {
  // Catégorie sans poste 2035 rattaché : la pièce est validée, son montant est connu, mais il
  // n'irait dans aucune case. C'est le cas le plus grave — un vrai trou dans le total.
  sansPoste: Piece[]
  // Ni paiement rapproché ni date de pièce : impossible de rattacher à un exercice (toute la pièce,
  // ou le reste d'un paiement partiel — voir lib/rattachement.ts).
  sansDate: Piece[]
  // Aucun montant lisible : rien à additionner.
  sansMontant: Piece[]
  // Un mouvement affecté à une catégorie sans poste 2035 : même trou que `sansPoste`, côté relevé.
  mouvementsSansPoste: PartDuReleve[]
  // Un mouvement affecté à une catégorie dont le compte n'est plus un compte de résultat : il a changé
  // depuis l'affectation, que la base aurait refusée sinon. Ni recette ni dépense — donc dit.
  mouvementsHorsResultat: PartDuReleve[]
  // L'EXEMPLAIRE D'UNE FACTURE SOURCE (lib/ventesFacturees.ts, `exemplaireDUneFactureSource` ; conception, § 8) : désignée,
  // la pièce prouve la vente et ne la compte plus — c'est sa facture qui la compte, par ses encaissements. Rien n'y manque
  // et rien n'est à compléter : elle est DITE, dans l'exercice où elle aurait compté, pour qu'une vente ne sorte pas de la
  // liste des pièces sans que l'écran le montre. Ni sans date, ni sans montant, ni sans poste : ces défauts ne la
  // concernent plus.
  exemplairesDeFacturesSources: Piece[]
  // Une facture source que le module ne sait pas compter sans deviner (`ecartees`) : rien d'elle n'entre, un vrai trou dans
  // les recettes. DU DOSSIER, TOUS EXERCICES : le module ne date pas une facture qu'il écarte — ses encaissements peuvent
  // tomber dans n'importe quel exercice, un acompte avant même la facture —, et la dire dans un seul la ferait taire dans
  // l'autre.
  ventesFactureesEcartees: VenteEcartee[]
  // LES FRAIS D'UN MOUVEMENT D'ENCAISSEMENTS QUE NULLE LIGNE NE PORTE : la catégorie « Frais bancaires » du dossier manque,
  // ou n'a pas de poste. Le même trou que `mouvementsSansPoste` — les frais sont écrits au 627, la 2035 ne les déduit
  // pas —, dans l'exercice du mouvement. Jamais un poste deviné.
  fraisSansPoste: FraisSansPoste[]
  // LES RECETTES DE CAISSE QUE NULLE LIGNE NE PORTE (étape C3a) : leur catégorie n'a pas de poste 2035 — le trou de
  // `mouvementsSansPoste`, côté caisse : la recette est écrite, la 2035 ne la compte pas.
  recettesDeCaisseSansPoste: RecetteDeCaisse[]
  // Et celles dont la catégorie n'est plus une catégorie de produit — son compte a changé depuis la saisie, que la base
  // aurait refusée sinon, ou elle n'est pas lue : ni recette ni dépense devinée, donc dites. Leur écriture reste sur le
  // compte d'alors : l'opération se retire et se saisit de nouveau.
  recettesDeCaisseSansProduit: RecetteDeCaisse[]
  // LES LIGNES DE RÉSULTAT DES ÉCRITURES LIBRES QUE L'EXPERT A MISES HORS DE LA 2035 (EL4, EL-Q2 (A), EL-Q6 (A)) : de
  // l'exercice, à leur date — une extourne du 1er janvier dans l'exercice qui suit son écriture. Écrites au FEC, ni comptées ni
  // un trou : un ÉCART DÉCLARÉ, que la concordance range à part (`ecartsDeclares`) et que la validation dit sans le refuser.
  // PRÉSENT SEULEMENT QUAND LA 2035 A LU LES ÉCRITURES LIBRES (`lues`), vide compris ; ABSENT quand elles le sont (le drapeau
  // baissé) : les exclusions sont alors, au caractère près, celles d'hier.
  ecrituresLibresHorsDeLa2035?: LigneDeResultatLibre[]
  // LA PART PERSONNELLE DES PIÈCES (conception 64, § 8, point 2 ; lib/partsPersonnellesDesMoteurs.ts) : ce que l'écriture d'une
  // pièce partagée, composée comme hier, porte en plus de ce que la 2035 compte dans l'exercice (`partsPersonnellesHorsDeLa2035`,
  // que la concordance déclare tant que les écritures ne portent pas la part au compte de l'exploitant), et les pièces dont la
  // part ne se partage pas (`partsNonPartagees` : ni comptées ni devinées — un trou, dit, comme une pièce sans montant).
  // PRÉSENTES SEULEMENT QUAND LES PARTS ONT ÉTÉ LUES, vides comprises ; ABSENTES le drapeau baissé : les exclusions d'hier.
  partsPersonnellesHorsDeLa2035?: PartPersonnelleHorsDeLa2035[]
  partsNonPartagees?: PartNonPartagee[]
}

// Une pièce comptée à sa DATE DE FACTURE faute de paiement rapproché — une supposition, que l'écran
// dit : la dépense a peut-être été payée l'année suivante, la recette encaissée plus tard (voir
// lib/rattachement.ts). `montant` est la part comptée ainsi dans CET exercice, signée comme la pièce.
export interface PieceSansPaiement {
  piece: Piece
  montant: number
  // AUCUN paiement — ni le relevé, ni la caisse — : en trésorerie, « Générer » n'en écrit rien avant son paiement
  // (`attendSonPaiement`, lib/ecritures.ts, DEMO2-Q4), et la concordance le dit (`piece_sans_paiement`). Faux pour une pièce
  // payée en partie, ou dont le paiement est défait par son rejet : elle s'écrit, sa banque comprise.
  aucunPaiement: boolean
}

// D'OÙ VIENT CHAQUE CENTIME DE LA DÉCLARATION. Une pièce, un mouvement du relevé (affecté, ventilé, une
// échéance d'emprunt), la dotation d'un bien, le forfait d'un véhicule, une échéance de cotisation, la
// CSG déductible, et l'encaissement d'une facture source. La concordance de la 2035 avec les écritures (lib/concordance2035.ts) les retrouve une à
// une dans le brouillon : un total qui diffère ne dit pas où chercher, une source oui.
export type SourceDeclaration =
  | { type: 'piece'; id: string; piece: Piece }
  | { type: 'mouvement'; id: string; ligne: MouvementBancaire }
  | { type: 'bien'; id: string; immobilisation: Immobilisation }
  | { type: 'vehicule'; id: string; vehicule: VehiculeDossier }
  // Une échéance de cotisation : son écriture désigne le mouvement qui la paie, quand il y en a un, sinon l'échéance
  // elle-même, payée depuis le compte personnel (`paiementPersonnel`, le jour du paiement — lib/cotisationPersonnelle.ts) ;
  // `refus` dit pourquoi un rapprochement ou un paiement personnel qu'elle porte ne s'écrit pas
  // (lib/cotisationRapprochee.ts).
  | {
    type: 'cotisation'; id: string; cotisation: CotisationDeclaree; ligne: MouvementBancaire | null; paiementPersonnel: string | null
    refus: string | null
  }
  // La part déductible de la CSG-CRDS de l'exercice (case BV) : une seule, calculée sur le total.
  | { type: 'csg' }
  // L'arrondi de la liquidation d'une déclaration de TVA (lib/liquidationTva.ts).
  | { type: 'declaration'; id: string; declaration: DeclarationTva }
  // La part d'un encaissement d'une facture source, à un taux (lib/ventesFacturees.ts) : `id` est l'encaissement — une
  // contre-passation est le sien —, et la part nomme sa facture.
  | { type: 'encaissement'; id: string; part: PartVenteFacturee }
  // Les frais d'un mouvement que ses encaissements classent (lib/ecrituresVentesFacturees.ts, `fraisDesMouvements`) : `id`
  // est le mouvement, que l'écriture désigne par son seul `ligne_bancaire_id`.
  | { type: 'frais_d_encaissements'; id: string; frais: FraisDUnMouvement }
  // Une recette de caisse (étape C3a ; lib/recettesDeCaisse.ts) : `id` est l'opération, que son écriture désigne par
  // `operation_caisse_id`.
  | { type: 'caisse'; id: string; recette: RecetteDeCaisse }
  // Une ligne d'une écriture libre de l'expert-comptable sous un poste de la 2035 (EL4) : `id` est l'écriture, que ses lignes
  // au brouillon désignent par `ecriture_libre_id` — sa constatation à sa date, son extourne (`extourne`) au 1er janvier qui
  // suit, sous le même identifiant.
  | { type: 'ecriture_libre'; id: string; ecriture: EcritureLibreDesExports; extourne: boolean }

export interface ContributionDeclaration {
  source: SourceDeclaration
  poste: string
  nature: 'recette' | 'depense'
  // Le compte où l'écriture de la source porte ce montant : celui de la catégorie, ou le compte fixe d'une
  // dotation (681100), d'un forfait (625110), d'une cotisation (646000), d'une échéance d'emprunt (661100,
  // 616800). Nul pour une catégorie sans compte, que rien ne peut écrire, et pour la CSG déductible,
  // qu'aucune écriture ne porte : la CSG-CRDS passe entière au 108000, et seule sa part déductible entre en
  // BV — la présentation relevée sur la 2035 déposée par le cabinet (voir plus bas).
  //
  // LA PART D'UNE VENTE FACTURÉE porte, depuis l'étape VF4c3, le compte que la COMPOSITION de ses écritures écrit pour elle
  // (`compteDuProduit`, lib/ecrituresVentesFacturees.ts) : `prestations_de_services` pour des services,
  // `ventes_de_biens` pour des biens, au plan du dossier — la même fonction, jamais une règle recopiée. La concordance
  // (lib/concordance2035.ts) la rapproche sur ce compte des écritures de son encaissement, que l'onglet Écritures passe
  // depuis l'étape VF4c1 ; une part qu'aucune écriture à jour ne porte reste un écart.
  //
  // LES FRAIS D'UN MOUVEMENT D'ENCAISSEMENTS portent le compte que la composition écrit (`services_bancaires` du plan),
  // jamais celui de leur catégorie : c'est sur lui que la concordance retrouve la ligne de l'écriture du mouvement.
  compte: string | null
  // En centimes, signé comme ce que la source fait à son poste : un avoir ou un remboursement le diminue.
  centimes: number
}

export interface Declaration2035 {
  annee: number
  recettes: LigneDeclaration[]
  depenses: LigneDeclaration[]
  totalRecettes: number
  totalDepenses: number
  // Positif = bénéfice, négatif = déficit. Nommé « résultat » et non « bénéfice » parce que les deux
  // cas existent et vont dans deux cases différentes du formulaire.
  resultat: number
  exclusions: ExclusionsDeclaration
  // Comptées, mais à leur date de facture : aucune note de frais (payée hors du compte, sa date EST
  // celle du paiement), seulement les pièces dont le paiement n'est pas encore rapproché.
  sansPaiementConnu: PieceSansPaiement[]
  // Le détail du cadre 7 pour cet exercice, ou null quand aucun véhicule n'y est déclaré. Porté à
  // part du poste : `nonCalcules` doit remonter jusqu'à l'écran, sans quoi un véhicule dont le
  // barème manque disparaîtrait de la déclaration sans laisser de trace.
  indemnitesKilometriques: TotalKilometrique | null
  // Chaque montant des postes, avec sa source : leur somme par poste EST le poste, au centime.
  contributions: ContributionDeclaration[]
  // Un taux d'une facture source encaissé au-delà de ce que la facture porte nette de ses avoirs — un avoir émis après le
  // paiement, que rien n'a encore remboursé (lib/ventesFacturees.ts, `excedents`). COMPTÉ — l'argent a été reçu — et
  // remonté pour que l'écran le dise : le trop-perçu est hors du chantier (EC3-Q10). Du dossier, tous exercices, comme les
  // ventes écartées.
  ventesFactureesEnExcedent: ExcedentVenteFacturee[]
  // Les plus et moins-values des biens sortis du registre dans l'exercice (conception 63, SORTIE3) : CB ou CK
  // (`valeursDesCases`), le cadre II de la 2035-SD. ABSENT quand les sorties le sont (`SORTIES_ABSENTES`, le drapeau baissé) :
  // la déclaration d'hier, à la clé près.
  plusEtMoinsValues?: PlusEtMoinsValuesDeLa2035
  // Ce que les véhicules aux frais réels de l'exercice réintègrent (conception 65, § 5) : CC (`valeursDesCases`, rien tant qu'un
  // véhicule est refusé ou à saisir). ABSENT quand les véhicules le sont (`VEHICULES_AU_REEL_ABSENTS`, le drapeau baissé) : la
  // déclaration d'hier, à la clé près.
  reintegrationsDesVehicules?: ReintegrationsDesVehicules
  // Ce que les parts professionnelles des biens du registre réintègrent (conception 71, R2 et R3) : la part personnelle de la
  // dotation de l'année de chaque bien à usage mixte, AJOUTÉE à CC (`valeursDesCases`, rien tant qu'une part est refusée), CH gardant
  // la dotation entière ; le détail bien par bien, pour la note annexe (renvoi 17). ABSENT quand les parts le sont
  // (`PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES`, le drapeau baissé) : la déclaration d'hier, à la clé près.
  reintegrationsDesBiensMixtes?: ReintegrationsDesBiensMixtes
  // LE PRIX D'UNE CESSION ENCAISSÉ AU RELEVÉ, RANGÉ À PART (CONC-SORTIE-Q1 (A) ; lib/prixDeCessionEncaisse.ts) : les parts du relevé
  // de l'exercice classées au compte des prix de cession sans poste, contre le total des prix des cessions de l'exercice. Acceptées,
  // elles ne sont ni des recettes ni des exclusions (`mouvementsSansPoste`) ; au-delà, elles y restent. ABSENT sans classement (les
  // sorties absentes, aucune sortie de l'exercice qui porte un prix, aucune part) : la déclaration d'hier, à la clé près.
  prixDeCessionEncaisses?: PrixDeCessionEncaisses
}

/**
 * La part « autres impôts » des échéances de l'exercice (EXP58-Q6 : la CFP et la CURPS rangées en BS), en centimes : ce que le
 * revenu brut social (DD) ne rend pas, le renvoi (26) de la notice ne rendant que BK et BV. REL2035-Q1 (A), 28/11/2026 : le calcul
 * reste celui du renvoi imprimé, et l'estimation des cotisations le dit quand cette part est non nulle.
 */
export function partAutresImpotsDesCotisations(declaration: Pick<Declaration2035, 'contributions'>): number {
  let centimes = 0
  for (const c of declaration.contributions) {
    if (c.source.type === 'cotisation' && c.poste === POSTE_AUTRES_IMPOTS) centimes += c.centimes
  }
  return centimes
}

function arrondi(n: number): number {
  return Number(n.toFixed(2))
}

// LA DOTATION D'UN BIEN EST CELLE DE LA RÈGLE FISCALE : linéaire, prorata temporis depuis la mise en
// service, le reliquat après la durée (lib/amortissements.ts, `dotationDeLExercice`). C'est le calcul que
// la base vérifie quand la dotation s'écrit au brouillon, donc la case CH et le FEC disent le même chiffre.
//
// La dotation y était comptée EN ENTIER dès l'année d'acquisition, et l'écran le disait (« à reprendre à
// la main avant de signer ») : une première annuité surévaluée pour un bien acquis en cours d'année, et le
// reliquat jamais déduit. Le modèle ne portait pas de date de mise en service ; il la porte depuis le
// 01/10/2026, et sans elle l'amortissement part de la date d'acquisition.

// LA CSG-CRDS EST DÉDUITE EN ENTIER, ET 2,9 DE SES 9,7 POINTS NE SONT PAS DÉDUCTIBLES.
//
// `calculerDeclaration2035` porte la cotisation COMPLÈTE au poste « Cotisations sociales
// personnelles » (case BK, ligne 25). Or la CSG-CRDS d'un travailleur non salarié se décompose en
// 6,8 points DÉDUCTIBLES du résultat BNC et 2,9 points qui ne le sont pas (CSG non déductible 2,4 +
// CRDS 0,5). La part non déductible part donc en déduction sur une déclaration signée.
//
// L'application SAIT la calculer : `cotisations_declarees.montant_csg_crds` existe et l'écran
// Cotisations le saisit — il affichait même la part déductible, avec ces deux taux écrits en dur
// dans le composant. Le moteur, lui, l'ignorait entièrement.
//
// ON LE CORRIGE DÉSORMAIS, ET C'EST UNE PRÉSENTATION ÉTABLIE SUR PIÈCE, PAS UN ARBITRAGE DU CODE
// (22/09/2026). La version précédente de ce commentaire disait « on signale, on ne corrige pas » —
// c'était juste tant que la présentation retenue par le cabinet n'était pas connue, deux étant
// admises et donnant le même résultat imposable. Une 2035 réelle l'a tranchée, cases relevées à
// leurs coordonnées sur le formulaire déposé :
//
//   - case BV (2035-A ligne 14, « Contribution sociale généralisée déductible ») : REMPLIE ;
//   - case CC (2035-B ligne 36, « Divers à réintégrer ») : VIDE, donc aucune réintégration ;
//   - ligne 25 : BT « dont obligatoires » + BZ « dont facultatives » = BK au centime, et la CSG
//     n'y est pas.
//
// Et c'est FORCÉ PAR LE FORMULAIRE, pas seulement observé : BK entre dans le total des lignes 8 à 32
// et BV y entre aussi par la ligne 14 — la CSG présente dans les deux serait déduite deux fois.
// Côté tenue de comptes, l'expert-comptable passe la CSG-CRDS ENTIÈRE au compte 108 (compte de
// l'exploitant), donc hors résultat ; seule la part déductible est réintroduite en BV. Les deux
// moitiés se tiennent, et la part non déductible n'apparaît alors nulle part.
//
// CE QUI RESTE SIGNALÉ SANS ÊTRE CORRIGÉ : une cotisation dont `montant_csg_crds` n'est pas saisi.
// On ne peut alors rien ventiler — sa part non déductible continue de partir en déduction, et
// AUCUN calcul ne peut la retrouver. C'est une SAISIE qui manque, pas un arbitrage ; l'écran le dit.
export const TAUX_CSG_DEDUCTIBLE = 6.8
export const TAUX_CSG_CRDS_TOTAL = 9.7

/** La part déductible d'un montant de CSG-CRDS, arrondie au centime. */
export function csgDeductible(montantCsgCrds: number): number {
  return arrondi(montantCsgCrds * (TAUX_CSG_DEDUCTIBLE / TAUX_CSG_CRDS_TOTAL))
}

export interface PartCsgNonDeductible {
  /** Cotisations de l'exercice dont la ventilation CSG-CRDS est saisie. */
  nbVentilees: number
  /** Les autres. La part non déductible y est INCONNUE, surtout pas nulle — d'où un compte à part. */
  nbSansVentilation: number
  totalCsgCrds: number
  csgDeductible: number
  /** Ce qui est déduit à tort, sur ce qu'on sait ventiler. */
  csgNonDeductible: number
}

// Ce que la ligne 25 porte à tort sur cet exercice, et ce qu'on ne peut pas encore chiffrer.
//
// Rendue `null` quand l'exercice ne porte AUCUNE cotisation : il n'y a alors rien à dire, et une
// mise en garde permanente cesse d'être lue avant d'emporter ses voisines.
//
// Les deux comptes sont séparés à dessein : une cotisation sans ventilation ne vaut pas « zéro de
// CSG » — c'est la famille des lectures dont l'échec ressemble à un résultat vide, appliquée à une
// SAISIE. Les additionner ferait annoncer « rien à réintégrer » sur un dossier qui n'a simplement
// jamais renseigné le détail.
//
// LES COTISATIONS SONT CELLES DE `cotisationsComptees` (lib/cotisationRapprochee.ts) : une échéance payée
// par un mouvement rapproché compte l'année de ce mouvement, et sa CSG-CRDS avec elle — la même année que
// l'écriture qui la passe au 108000. Une CSG-CRDS d'un remboursement est négative et diminue le total.
//
// Le non déductible se déduit du déductible (`total - déductible`) plutôt que de se calculer sur
// 2,9/9,7. **Et la raison d'abord écrite ici était FAUSSE** : « deux arrondis indépendants
// laisseraient un centime d'écart » — mesuré sur les 20 000 000 de montants au centime de 0,01 € à
// 200 000 €, les deux formules rendent EXACTEMENT le même résultat, zéro écart. C'est arithmétique :
// 6,8 + 2,9 = 9,7, donc les deux produits somment exactement au total et leurs parties
// fractionnaires se complètent — celle qui arrondit vers le bas rend précisément ce que l'autre
// prend. La mutation correspondante ne mord donc pas, et c'est dit ici plutôt que déguisé en
// assertion de complaisance.
// Ce qui décide vraiment : la forme par complément tient PAR CONSTRUCTION, sans dépendre de cette
// coïncidence ni du jour où l'un des deux taux changera (ils bougent d'une année sur l'autre).
export function partCsgNonDeductible(cotisations: readonly CotisationComptee[], annee: number): PartCsgNonDeductible | null {
  return partCsgDesCotisations(cotisations.filter((c) => anneeDe(c.date) === annee))
}

// LA MÊME PART, SUR UNE PÉRIODE (COTIS-CSG-Q1 (A), réponse du cabinet du 14/12/2026) : la situation intermédiaire, version « à
// ce jour » de la 2035, ne déduit plus la CSG-CRDS en entier — sa part déductible seule (CGI, art. 154 quinquies, I ; notice
// 2035-NOT-SD 2026, ligne 14, case BV), calculée par la même fonction sur les cotisations comptées dans la période, bornes
// comprises. Sur l'année civile entière, le chiffre de la 2035 au centime.
export function partCsgNonDeductibleDeLaPeriode(
  cotisations: readonly CotisationComptee[], periodeDebut: string, periodeFin: string,
): PartCsgNonDeductible | null {
  return partCsgDesCotisations(cotisations.filter((c) => c.date >= periodeDebut && c.date <= periodeFin))
}

function partCsgDesCotisations(deLAnnee: readonly CotisationComptee[]): PartCsgNonDeductible | null {
  if (deLAnnee.length === 0) return null

  const ventilees = deLAnnee.filter((c) => c.csgCrds != null)
  const totalCsgCrds = arrondi(ventilees.reduce((s, c) => s + (c.csgCrds ?? 0), 0))
  const deductible = csgDeductible(totalCsgCrds)

  return {
    nbVentilees: ventilees.length,
    nbSansVentilation: deLAnnee.length - ventilees.length,
    totalCsgCrds,
    csgDeductible: deductible,
    csgNonDeductible: arrondi(totalCsgCrds - deductible),
  }
}

// LES DEUX FORMES DE L'APPEL (conception 64, § 8, point 2). La première passe la part personnelle des pièces : c'est celle de
// l'application, et partsPersonnellesAppelants.test.ts exige que chaque appelant de l'application la prenne, sans les parts
// absentes en dur hors des exceptions comptées. La seconde est la 2035 aux parts ABSENTES, celle d'hier au centime : elle ne
// reste que pour les tests et les outils qui l'appelaient avant ce lot — dont deux fichiers qu'un autre lot tient
// (cases2035.test.ts, sortieDImmobilisationVue.test.ts) — et s'éteindra quand leurs appels passeront `PARTS_PERSONNELLES_ABSENTES`.
// Elle est la DERNIÈRE : `Parameters<typeof calculerDeclaration2035>` lit celle-là, comme hier.
// Les véhicules aux frais réels (conception 65) ferment l'une et l'autre : dix-huit arguments pour la première, dix-sept pour la
// seconde ; c'est leur position qui départage les deux formes (`vehiculesApresLesSorties`).
// LA FORME À DIX-NEUF (conception 71, § 6), EN TÊTE : les parts professionnelles des biens du registre à usage mixte, en DERNIER,
// après les véhicules. C'est désormais celle de l'application — partProfessionnelleDesBiensAppelants.test.ts exige que chaque
// appelant de l'application la prenne, et ecrituresLibresAppelants.test.ts, dix-neuf arguments —, la forme à dix-huit restant la
// 2035 aux parts des biens ABSENTES, celle d'hier au centime, pour les tests et les outils qui l'appellent.
export function calculerDeclaration2035(
  annee: number,
  pieces: Piece[],
  categories: Categorie[],
  immobilisations: Immobilisation[],
  cotisations: readonly CotisationComptee[],
  vehicules: VehiculeDossier[],
  assujettiTva: boolean,
  paiements: PaiementsDesPieces,
  partsDuReleve: readonly PartDuReleve[],
  declarationsTva: readonly DeclarationTva[],
  plan: PlanComptable,
  ventesFacturees: VentesFacturees,
  ecrituresDesVentes: EcrituresDesVentesDeLa2035,
  recettesDeCaisse: RecettesDeCaisse,
  ecrituresLibres: EcrituresLibresDesExports,
  partsPersonnelles: PartsPersonnelles,
  sorties: SortiesDuRegistre,
  vehiculesAuReel: VehiculesAuReel,
  partsProfessionnellesDesBiens: PartsProfessionnellesDesBiens,
): Declaration2035
export function calculerDeclaration2035(
  annee: number,
  pieces: Piece[],
  categories: Categorie[],
  immobilisations: Immobilisation[],
  cotisations: readonly CotisationComptee[],
  vehicules: VehiculeDossier[],
  assujettiTva: boolean,
  paiements: PaiementsDesPieces,
  partsDuReleve: readonly PartDuReleve[],
  declarationsTva: readonly DeclarationTva[],
  plan: PlanComptable,
  ventesFacturees: VentesFacturees,
  ecrituresDesVentes: EcrituresDesVentesDeLa2035,
  recettesDeCaisse: RecettesDeCaisse,
  ecrituresLibres: EcrituresLibresDesExports,
  partsPersonnelles: PartsPersonnelles,
  sorties: SortiesDuRegistre,
  vehiculesAuReel: VehiculesAuReel,
): Declaration2035
export function calculerDeclaration2035(
  annee: number,
  pieces: Piece[],
  categories: Categorie[],
  immobilisations: Immobilisation[],
  cotisations: readonly CotisationComptee[],
  vehicules: VehiculeDossier[],
  assujettiTva: boolean,
  paiements: PaiementsDesPieces,
  partsDuReleve: readonly PartDuReleve[],
  declarationsTva: readonly DeclarationTva[],
  plan: PlanComptable,
  ventesFacturees: VentesFacturees,
  ecrituresDesVentes: EcrituresDesVentesDeLa2035,
  recettesDeCaisse: RecettesDeCaisse,
  ecrituresLibres: EcrituresLibresDesExports,
  sorties: SortiesDuRegistre,
  vehiculesAuReel: VehiculesAuReel,
): Declaration2035
export function calculerDeclaration2035(
  annee: number,
  pieces: Piece[],
  categories: Categorie[],
  immobilisations: Immobilisation[],
  // Les échéances de cotisation à la date et au montant auxquels elles comptent (`cotisationsComptees`,
  // lib/cotisationRapprochee.ts) : celles du mouvement qui les paie, sinon leur échéance. Un tableau
  // d'échéances brutes ne passe plus : il ferait compter à son échéance une cotisation que le FEC porte
  // à son paiement, l'année d'après.
  cotisations: readonly CotisationComptee[],
  // Sans valeur par défaut, volontairement : un appelant qui oublie les véhicules doit s'en rendre
  // compte à la compilation, pas en découvrant une case BJ vide sur un formulaire déjà déposé.
  vehicules: VehiculeDossier[],
  // Même raison : un dossier exonéré déclare ses dépenses TVA comprise, un assujetti hors taxes (voir
  // lib/montantRetenu.ts). Une valeur par défaut ferait passer l'un pour l'autre en silence.
  assujettiTva: boolean,
  // Les paiements de chaque pièce, rapprochements et parts de règlements groupés réunis
  // (`paiementsDesPieces`) : ce sont eux qui DATENT une pièce (voir lib/rattachement.ts). Sans valeur par
  // défaut non plus — une liste vide ferait tout compter à la date de facture, soit exactement le défaut
  // que ce paramètre corrige.
  paiements: PaiementsDesPieces,
  // Ce que le relevé compte sans justificatif (lib/partsDuReleve.ts) : les mouvements affectés à une
  // catégorie — les encaissements de l'Assurance maladie, les frais bancaires — et les intérêts et
  // l'assurance des échéances d'emprunt. Ils comptent à la date du MOUVEMENT, qui est celle de
  // l'encaissement ou du paiement — la règle de la 2035 sans supposition. Sans valeur par défaut : un
  // appelant qui les oublie rendrait la 2035 d'un infirmier presque sans recettes.
  partsDuReleve: readonly PartDuReleve[],
  // Les déclarations de TVA enregistrées : l'arrondi de leur liquidation est un produit ou une charge de l'exercice où
  // finit leur période. Sans valeur par défaut, comme le reste : les oublier laisserait au FEC un 658000 ou un 758000
  // que la 2035 ne compte pas, et la concordance le dirait sans que rien ne l'explique.
  declarationsTva: readonly DeclarationTva[],
  // Le plan du dossier (lib/planComptable.ts). La 2035 se remplit par LIGNE, jamais par numéro de compte, et aucun de ses
  // montants n'en dépend ; mais chaque contribution dit le compte où son écriture la porte — les dotations, les
  // cotisations, les arrondis de la TVA, le forfait kilométrique, les intérêts et l'assurance d'un emprunt sont des
  // RÔLES —, et c'est sur lui que la concordance retrouve les écritures (lib/concordance2035.ts). Sans valeur par
  // défaut : un plan oublié ferait chercher les écritures d'un dossier qui en règle d'autres sur les comptes par défaut.
  plan: PlanComptable,
  // Les ventes facturées du dossier (lib/ventesFacturees.ts, lues par lib/ventesFactureesLecture.ts) : une facture validée
  // SOURCE de sa vente compte par ses encaissements, à leur date — la règle de la 2035 (CGI, art. 93, 1) —, et la pièce
  // désignée comme son exemplaire ne compte plus. Sans valeur par défaut, comme le reste : un appelant qui les oublierait
  // rendrait la 2035 d'un dossier qui facture dans l'application sans aucune de ses ventes, plausible et signée ; et des
  // ventes vides par commodité compteraient l'exemplaire à la place de sa facture, c'est-à-dire la même vente à sa date de
  // pièce au lieu de celle de ses encaissements.
  ventesFacturees: VentesFacturees,
  // Les écritures des ventes facturées du dossier, d'où la 2035 tire les frais d'un mouvement d'encaissements
  // (`EcrituresDesVentesDeLa2035`). Sans valeur par défaut : un appelant qui les oublierait déclarerait le résultat d'un
  // dossier basculé sans ses frais bancaires, plausible et faux ; l'absence de bascule se DIT (`sans_bascule`).
  ecrituresDesVentes: EcrituresDesVentesDeLa2035,
  // Les recettes de caisse du dossier (étape C3a ; lib/recettesDeCaisse.ts) : le total des espèces reçues un jour sans
  // facture, pour une catégorie de produit, compte à SA date (CGI, art. 93, 1). Sans valeur par défaut : un appelant qui les
  // oublierait rendrait la 2035 d'un praticien sans ses recettes en espèces, plausible et signée. Une caisse ABSENTE (le
  // drapeau baissé) se DIT, et ne change rien ; une caisse lue en partie n'a pas de 2035 — l'appelant ne l'appelle pas.
  recettesDeCaisse: RecettesDeCaisse,
  // Les écritures libres de l'expert-comptable (EL4 ; lib/ecrituresLibresDeLa2035.ts), LUES EN ENTIER, ou absentes : chaque
  // ligne de classe 6 ou 7 sous un poste compte à SA date, signée ; une ligne hors de la 2035 ne compte pas et se dit
  // (`ecrituresLibresHorsDeLa2035`). Sans valeur par défaut, comme le reste, depuis EL8 (22/11/2026) : un appelant qui les
  // oublierait déclarerait le résultat sans les écritures de l'expert, plausible et faux — le compilateur le refuse, et une
  // absence se DIT (`ECRITURES_LIBRES_ABSENTES`, l'état du drapeau baissé). Une lecture partielle ne se passe pas : l'appelant
  // n'appelle pas.
  ecrituresLibres: EcrituresLibresDesExports,
  // La part personnelle des pièces (conception 64, § 8, point 2 ; lib/partsPersonnellesDesMoteurs.ts), LUE EN ENTIER, ou
  // absente : la part déductible seule au poste de la pièce, répartie par date de paiement ; la part personnelle dans aucune
  // case. Sans valeur par défaut : un appelant qui l'oublierait déduirait une dépense personnelle, plausible et signée ; une
  // absence se DIT (`PARTS_PERSONNELLES_ABSENTES`, l'état du drapeau baissé, la 2035 d'hier). Avant `sorties`, que son
  // scanner lit en avant-dernier (les véhicules aux frais réels les suivent).
  partsOuSorties: PartsPersonnelles | SortiesDuRegistre,
  // Les sorties du registre (conception 63, SORTIE3 ; lib/sortiesDImmobilisationsLecture.ts), LUES EN ENTIER, ou absentes : la
  // dotation de l'année de sortie s'arrête à la veille (SORTIE-Q1 (A)), aucune ne court après, et la plus ou moins-value de
  // l'exercice se compte (CB ou CK). Sans valeur par défaut : un appelant qui les oublierait amortirait encore un bien vendu, et
  // déclarerait sans sa plus-value ; une absence se DIT (`SORTIES_ABSENTES`, l'état du drapeau baissé, la 2035 d'hier).
  sortiesOuVehicules: SortiesDuRegistre | VehiculesAuReel,
  // Les véhicules aux frais réels de la préparée 28 (conception 65, § 5 ; lib/vehiculesAuReelDeLa2035.ts), LUS EN ENTIER, ou
  // absents : la fraction de la dotation au-delà du plafond de l'art. 39, 4 du CGI, la part personnelle de la fraction admise et la
  // part non déductible d'un loyer, réintégrées en CC (`valeursDesCases`), CH gardant la dotation entière. Le DERNIER paramètre
  // des deux formes, sans valeur par défaut : un appelant qui les oublierait déduirait l'amortissement d'une berline au-delà du
  // plafond ; une absence se DIT (`VEHICULES_AU_REEL_ABSENTS`, l'état du drapeau baissé `VEHICULES_AU_REEL_PREVUS` : la 2035
  // d'hier, à la clé près).
  vehiculesApresLesSorties?: VehiculesAuReel,
  // Les parts professionnelles des biens du registre (conception 71, la préparée 65 ; lib/partProfessionnelleDesBiens.ts), LUES EN
  // ENTIER, ou absentes : la part personnelle de la dotation de l'année de chaque bien à usage mixte, réintégrée en CC
  // (`valeursDesCases`), CH gardant la dotation entière ; la sortie d'un bien compte ses amortissements déduits à la part de chaque
  // année (R6). Le DERNIER paramètre de la forme à dix-neuf, sans valeur par défaut : un appelant qui les oublierait déduirait la part
  // personnelle d'un ordinateur du domicile ; une absence se DIT (`PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES`, l'état du drapeau
  // baissé `PART_PROFESSIONNELLE_DES_BIENS_PREVUE` : la 2035 d'hier, à la clé près).
  partsDesBiensApres?: PartsProfessionnellesDesBiens,
): Declaration2035 {
  // La forme se lit au nombre d'arguments, jamais au contenu : les parts absentes et les sorties absentes ont la même forme. Les
  // véhicules sont le dernier de la forme à dix-huit et de celle à dix-sept (celle d'hier) ; la forme à dix-neuf les fait suivre
  // des parts des biens.
  const formeDHier = vehiculesApresLesSorties === undefined
  const partsPersonnelles: PartsPersonnelles = formeDHier ? PARTS_PERSONNELLES_ABSENTES : partsOuSorties as PartsPersonnelles
  const sorties: SortiesDuRegistre = formeDHier ? partsOuSorties as SortiesDuRegistre : sortiesOuVehicules as SortiesDuRegistre
  const vehiculesAuReel = (formeDHier ? sortiesOuVehicules : vehiculesApresLesSorties) as VehiculesAuReel
  // Un appel forcé d'une forme d'avant (les sorties en dernier, `etat: 'absentes'` ou `'lues'`) ne se lit pas comme des véhicules
  // absents : il lève, plutôt que de rendre une 2035 qui tairait ce qu'on ne lui a pas dit.
  if (vehiculesAuReel?.etat !== 'absents' && vehiculesAuReel?.etat !== 'lus') {
    throw new Error('calculerDeclaration2035 : les véhicules aux frais réels manquent (le dernier paramètre).')
  }
  // Les formes à dix-sept et à dix-huit : les parts des biens absentes, la 2035 d'hier. La forme à dix-neuf : un dernier argument qui
  // n'en a pas la forme (des véhicules passés deux fois, une liste brute) lève, pour la même raison.
  const partsDesBiens: PartsProfessionnellesDesBiens = formeDHier || partsDesBiensApres === undefined
    ? PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES : partsDesBiensApres
  if (partsDesBiens?.etat !== 'absentes' && partsDesBiens?.etat !== 'lues') {
    throw new Error('calculerDeclaration2035 : les parts professionnelles des biens n’ont pas leur forme (le dernier paramètre).')
  }
  const categorieById = (id: string | null) => categories.find((c) => c.id === id) ?? null

  // Une pièce déjà enregistrée comme immobilisation est représentée par sa dotation annuelle, pas
  // par son montant d'achat : la compter deux fois gonflerait les charges de l'exercice.
  const pieceIdsImmobilisees = new Set(immobilisations.map((i) => i.piece_id).filter(Boolean))

  const exclusions: ExclusionsDeclaration = {
    sansPoste: [], sansDate: [], sansMontant: [], mouvementsSansPoste: [], mouvementsHorsResultat: [],
    exemplairesDeFacturesSources: [], ventesFactureesEcartees: [...ventesFacturees.ecartees], fraisSansPoste: [],
    recettesDeCaisseSansPoste: [], recettesDeCaisseSansProduit: [],
  }
  const sansPaiementConnu: PieceSansPaiement[] = []
  const contributions: ContributionDeclaration[] = []
  // EN CENTIMES ENTIERS, comme les écritures : une somme de flottants dérive, et un total qui dérive d'un
  // centime n'est plus la somme de ses sources. Les mouvements d'un poste se comptent par IDENTIFIANT, pas
  // par part : un mouvement ventilé sur deux catégories du même poste (lib/ventilationBanque.ts) y apporte
  // deux parts, et reste UN mouvement à retrouver sur le relevé.
  //
  // UNE LIGNE PAR POSTE ET PAR NATURE, jamais par poste seul. Le total était tenu par libellé : une recette
  // et une dépense rangées sous le même poste — une vente classée dans une catégorie de dépense, ou deux
  // catégories qui se donnent le même libellé — fusionnaient en UNE ligne, de la nature de la première
  // source rencontrée. La recette comptait alors en dépense, et le résultat se trompait du double de son
  // montant, en silence : la concordance avec les écritures, qui juge source par source, n'y voyait rien,
  // et `cadreCompatible` (lib/cases2035.ts), qui refuse une recette dans une case de dépenses, ne voyait
  // plus que la ligne fusionnée. Séparées, la ligne du mauvais sens tombe dans les postes sans case, que
  // Clôture montre et que la validation d'un exercice refuse.
  const totaux = new Map<string, {
    poste: string; nature: 'recette' | 'depense'; centimes: number; nbPieces: number; mouvements: Set<string>; encaissements: Set<string>
    operationsDeCaisse: Set<string>; ecrituresLibres: Set<string>
  }>()

  const ajouter = (
    contribution: ContributionDeclaration, nbPieces: number, mouvementId: string | null = null, encaissementId: string | null = null,
    operationDeCaisseId: string | null = null, ecritureLibreId: string | null = null,
  ) => {
    contributions.push(contribution)
    const cle = `${contribution.nature}:${contribution.poste}`
    let actuel = totaux.get(cle)
    if (!actuel) {
      actuel = {
        poste: contribution.poste, nature: contribution.nature, centimes: 0, nbPieces: 0, mouvements: new Set(), encaissements: new Set(),
        operationsDeCaisse: new Set(), ecrituresLibres: new Set(),
      }
      totaux.set(cle, actuel)
    }
    actuel.centimes += contribution.centimes
    actuel.nbPieces += nbPieces
    if (mouvementId) actuel.mouvements.add(mouvementId)
    if (encaissementId) actuel.encaissements.add(encaissementId)
    if (operationDeCaisseId) actuel.operationsDeCaisse.add(operationDeCaisseId)
    if (ecritureLibreId) actuel.ecrituresLibres.add(ecritureLibreId)
  }
  const enCentimes = (montant: number) => Math.round(montant * 100)

  if (partsPersonnelles.etat === 'lues') {
    exclusions.partsPersonnellesHorsDeLa2035 = []
    exclusions.partsNonPartagees = []
  }

  // LE PRIX D'UNE CESSION ENCAISSÉ, TOUTES SOURCES (CONC-SORTIE-Q1 à Q3 (A) ; lib/prixDeCessionEncaisse.ts) : le relevé, la caisse
  // et les pièces de vente au compte des prix sans poste, additionnés, dans la limite des prix des cessions — ni recette ni
  // exclusion. Calculé avant les pièces, qui en sont une source ; les pièces dont il compte la part de l'exercice, acceptée, ne
  // se disent pas « sans poste ».
  const compteDesPrix = plan.produits_des_cessions ?? null
  const prixDeCession = prixDeCessionEncaisses(annee, partsDuReleve, sorties, compteDesPrix, {
    recettesDeCaisse: recettesDeCaisse.etat === 'lue' ? recettesDeCaisse.recettes : [],
    pieces: piecesDuPrixDeCession(
      pieces.filter((p) => p.statut === 'validee' && !pieceIdsImmobilisees.has(p.id) && !exemplaireDUneFactureSource(p, ventesFacturees)),
      categories, paiements, assujettiTva, compteDesPrix,
      (p) => resteRegleParSaReprise(p, ventesFacturees.piecesCitees, 'tresorerie'),
    ),
  })
  const accepte = prixDeCession?.etat === 'acceptes'
  const prixAcceptes: ReadonlySet<PartDuReleve> = new Set(accepte ? prixDeCession.parts : [])
  const recettesDuPrixAcceptees: ReadonlySet<string> = new Set(accepte ? prixDeCession.recettesDeCaisse.map((r) => r.operationId) : [])
  const piecesDuPrixAcceptees: ReadonlySet<string> = new Set(accepte ? prixDeCession.pieces.map((x) => x.piece.id) : [])

  for (const piece of pieces) {
    if (piece.statut !== 'validee') continue
    if (pieceIdsImmobilisees.has(piece.id)) continue

    // L'EXERCICE EST CELUI DU PAIEMENT, PAS CELUI DE LA FACTURE (CGI, art. 93 : recettes encaissées,
    // dépenses payées). Le calcul lisait `anneeDe(date_piece)` : une facture de décembre réglée en
    // janvier partait dans la déclaration de l'année d'avant. La date vient de lib/rattachement.ts,
    // la même règle que la situation intermédiaire, l'estimation et les écritures.
    //
    // L'ordre des contrôles porte une intention : une pièce d'un autre exercice n'est pas une
    // anomalie, elle n'a juste rien à faire ici — elle sort avant d'être comptée comme un défaut.
    const paiementsPiece = paiements.get(piece.id) ?? []
    // LA PIÈCE CITÉE PAR UNE FACTURE REPRISE (étape A8c4 ; lib/facturesSources.ts) : ses seuls paiements, ceux d'avant la
    // reprise ; son reste, le registre de la facture reprise le compte à ses encaissements, plus bas. Jamais « sans
    // paiement connu » : rien ne la règlera plus.
    const paiementsSeuls = resteRegleParSaReprise(piece, ventesFacturees.piecesCitees, 'tresorerie')
    const rattachements = rattachementsQuiComptent(
      piece, rattachementsTresorerie(piece, paiementsPiece), ventesFacturees.piecesCitees, 'tresorerie',
    )
    // L'EXEMPLAIRE D'UNE FACTURE SOURCE NE COMPTE PLUS (§ 8) : sa facture compte la vente, par ses encaissements, plus bas.
    // Dit dans l'exercice où la pièce aurait compté, par la même règle de date qu'une autre ; une pièce qui n'y aurait pas
    // compté n'a rien à y faire, et sortie AVANT les contrôles, elle ne se dit ni sans date ni sans montant ni sans poste.
    if (exemplaireDUneFactureSource(piece, ventesFacturees)) {
      if (partDeLAnnee(rattachements, annee) !== 0) exclusions.exemplairesDeFacturesSources.push(piece)
      continue
    }
    if (rattachements.some((r) => r.date === null)) exclusions.sansDate.push(piece)
    const part = partDeLAnnee(rattachements, annee)
    if (part === 0) continue

    const montant = montantRetenu(piece, assujettiTva)
    if (montant == null) {
      exclusions.sansMontant.push(piece)
      continue
    }

    const categorie = categorieById(piece.categorie_id)
    if (!categorie?.poste_2035) {
      if (!piecesDuPrixAcceptees.has(piece.id)) exclusions.sansPoste.push(piece)
      continue
    }

    // AU CENTIME DE SON ÉCRITURE : la part de l'exercice telle que la génération la répartit
    // (`centimesParDate`), la part sans date en moins — l'écriture la porte au dépôt, la 2035 nulle part.
    // Additionner `montant × part` laissait un centime d'écart avec le FEC sur une pièce payée sur deux
    // exercices.
    //
    // LA PART PERSONNELLE (conception 64, § 8, point 2) : la charge déductible seule, partagée une fois sur la pièce entière puis
    // répartie par date comme le montant d'hier — le cumul des exercices d'une pièce fait sa charge déductible au centime. Ce que
    // l'écriture d'hier porte en plus se dit (`partsPersonnellesHorsDeLa2035`) ; une part qui ne se partage pas : la pièce ne
    // compte pas, et se dit (`partsNonPartagees`). Les parts absentes, `montantCompte` EST `montant` : la 2035 d'hier.
    const partage = partageDansLesMoteurs(piece, partsPersonnelles, assujettiTva)
    if (partage.etat === 'refusee') {
      exclusions.partsNonPartagees?.push({ piece, refus: partage.refus })
      continue
    }
    const montantCompte = partage.etat === 'partagee' ? partage.chargeCentimes / 100 : montant
    const centimesDeLExercice = (m: number) => centimesParDateSelon(piece, m, paiementsPiece, paiementsSeuls)
      .filter((x) => anneeDe(x.date) === annee)
      .reduce((s, x) => s + x.centimes - x.centimesSansDate, 0)
    const centimes = centimesDeLExercice(montantCompte)
    if (partage.etat === 'partagee') {
      const hors = centimesDeLExercice(montant) - centimes
      if (hors !== 0) {
        exclusions.partsPersonnellesHorsDeLa2035?.push({
          piece, poste: categorie.poste_2035, nature: piece.type_piece === 'vente' ? 'recette' : 'depense',
          compte: categorie.compte_comptable, centimes: hors,
        })
      }
    }

    // Un montant négatif (avoir, remboursement) ne change pas le poste, il le diminue. Le signe est
    // porté par `nature` au niveau du poste, donc on additionne le montant tel quel ici.
    ajouter({
      source: { type: 'piece', id: piece.id, piece },
      poste: categorie.poste_2035,
      nature: piece.type_piece === 'vente' ? 'recette' : 'depense',
      compte: categorie.compte_comptable,
      centimes,
    }, 1)

    // Ce qui compte ici à la date de facture faute de paiement connu — rendu APRÈS les contrôles, une
    // pièce écartée n'étant pas comptée du tout.
    const partSansPaiement = rattachements
      .filter((r) => r.source === 'sans_paiement' && r.date !== null && anneeDe(r.date) === annee)
      .reduce((s, r) => s + r.part, 0)
    if (partSansPaiement > 0) {
      sansPaiementConnu.push({ piece, montant: arrondi(montantCompte * partSansPaiement), aucunPaiement: paiementsPiece.length === 0 })
    }
  }

  // LE RELEVÉ, APRÈS LES PIÈCES. Une part compte l'année de la date de son mouvement, dans son poste et
  // selon sa nature — pour un mouvement affecté, celle de son COMPTE (classe 7 une recette, classe 6 une
  // dépense) —, signée comme ce qu'elle fait au poste : un remboursement le diminue. Un mouvement ne
  // peut pas être aussi une pièce — la base interdit qu'il porte les deux
  // (`lignes_bancaires_un_seul_rapprochement`).
  // Le prix d'une cession encaissé, dans la limite des prix des cessions : ni recette ni exclusion (`prixAcceptes`, plus haut).
  for (const p of partsDuReleve) {
    if (anneeDe(p.ligne.date) !== annee) continue
    if (!p.nature) {
      exclusions.mouvementsHorsResultat.push(p)
      continue
    }
    if (!p.poste) {
      if (!prixAcceptes.has(p)) exclusions.mouvementsSansPoste.push(p)
      continue
    }
    ajouter({
      source: { type: 'mouvement', id: p.ligne.id, ligne: p.ligne },
      poste: p.poste,
      nature: p.nature,
      compte: p.role ? plan[p.role] : p.compte,
      centimes: enCentimes(p.montantPoste),
    }, 0, p.ligne.id)
  }

  // LES RECETTES DE CAISSE, APRÈS LE RELEVÉ, ET COMME LUI (étape C3a ; conception de la caisse, § 5). Une recette compte
  // l'année de SA date — le jour où les espèces ont été reçues (CGI, art. 93, 1 ; BOI-BNC-BASE-20-10-10, § 10) —, dans le
  // poste de sa catégorie, pour ce qu'elle ajoute à ce poste : le hors taxe sur un dossier assujetti, le total sinon
  // (`recetteDeCaisse`, la règle d'une recette du relevé, le calcul même de son écriture). Des espèces rendues la diminuent.
  // Une recette n'est qu'un produit : une catégorie qui n'en est plus un (son compte a changé depuis la saisie) n'est ni
  // recette ni dépense devinée — dite, comme une catégorie sans poste. Ni pièce, ni mouvement, ni encaissement : la ligne
  // compte ses OPÉRATIONS. Son compte est celui de sa catégorie, où l'écriture de l'opération la porte : c'est sur lui, et
  // sur l'opération (`operation_caisse_id`), que la concordance la retrouve. L'apport, le prélèvement et le versement n'y
  // sont pas : ce ne sont pas des recettes (lib/recettesDeCaisse.ts).
  if (recettesDeCaisse.etat === 'lue') {
    for (const r of recettesDeCaisse.recettes) {
      if (anneeDe(r.date) !== annee) continue
      if (r.nature !== 'recette') {
        exclusions.recettesDeCaisseSansProduit.push(r)
        continue
      }
      if (!r.poste) {
        if (!recettesDuPrixAcceptees.has(r.operationId)) exclusions.recettesDeCaisseSansPoste.push(r)
        continue
      }
      ajouter({
        source: { type: 'caisse', id: r.operationId, recette: r },
        poste: r.poste,
        nature: 'recette',
        compte: r.compte,
        centimes: r.htCentimes,
      }, 0, null, null, r.operationId)
    }
  }

  // LES VENTES FACTURÉES, APRÈS LE RELEVÉ (ligne 28.6, étape VF3b1). Ce moteur est celui d'une comptabilité de TRÉSORERIE —
  // il date une pièce par son paiement, et aucun écran ne l'appelle pour un dossier en engagement (Clôture, la Révision) :
  // il compte les PARTS, jamais les documents. Chaque part de l'exercice, un encaissement à un taux daté du jour de
  // l'encaissement (art. 93, 1), est UNE contribution, une recette au poste de la ligne 1 pour son hors taxe h — la facture
  // dit elle-même sa TVA (conception, § 5 ; `montantRetenu`, qui suit le droit à déduction d'un achat, ne s'y applique
  // pas), et à 0 % h est le TTC. Une contre-passation est une part négative : elle diminue le poste, dans l'exercice de sa
  // date. Ni pièce ni mouvement du relevé : la ligne n'en compte aucun de plus — le mouvement qu'un encaissement cite est
  // réservé à ses encaissements (G2), il n'est pas une part du relevé. Son compte est celui où l'écriture de l'encaissement
  // porte ce hors taxe en trésorerie (`compteDuProduit`, la règle même de la composition) : c'est sur lui, et sur
  // l'encaissement, que la concordance retrouve l'écriture.
  for (const p of ventesFacturees.parts) {
    if (anneeDe(p.date) !== annee) continue
    ajouter({
      source: { type: 'encaissement', id: p.encaissementId, part: p },
      poste: POSTE_VENTES_FACTUREES,
      nature: 'recette',
      compte: compteDuProduit(p.regime, plan),
      centimes: p.htCentimes,
    }, 0, null, p.encaissementId)
  }

  // LES FRAIS D'UN MOUVEMENT D'ENCAISSEMENTS (ligne 28.65, VF4C3-Q1, faite sur la recommandation sans réponse du cabinet).
  // Quand la banque crédite un peu moins que les encaissements qu'un mouvement règle (au plus 2 % et 5 €), l'écriture du
  // mouvement porte la différence au compte des services bancaires : une charge PAYÉE à la date du mouvement (art. 93, 1).
  // La 2035 la compte EXACTEMENT telle que la composition l'écrit (`fraisDesMouvements` lit sa sortie, rien n'est
  // recalculé), une dépense sous le poste de la catégorie « Frais bancaires » du dossier — là où vont déjà les frais
  // bancaires du relevé —, au compte de la composition. Un mouvement dont la composition refuse l'écriture n'en donne
  // aucun. Sans catégorie ou sans poste : nulle part, et c'est dit (`fraisSansPoste`), jamais un poste deviné. Le mouvement
  // compte parmi ceux du poste : sa preuve est le relevé.
  if (ecrituresDesVentes.etat === 'composees') {
    const composition = ecrituresDesVentes.composition
    const categorieFrais = categorieDesFraisBancaires(categories, composition.dossierId)
    for (const frais of fraisDesMouvements(composition, plan)) {
      if (anneeDe(frais.date) !== annee) continue
      if (!categorieFrais?.poste_2035) {
        exclusions.fraisSansPoste.push({ frais, categorie: categorieFrais })
        continue
      }
      ajouter({
        source: { type: 'frais_d_encaissements', id: frais.ligneBancaireId, frais },
        poste: categorieFrais.poste_2035,
        nature: 'depense',
        compte: frais.compte,
        centimes: frais.centimes,
      }, 0, frais.ligneBancaireId)
    }
  }

  // Une dotation par bien : la case CH est leur somme, et chacune s'écrit à part au brouillon.
  // Un bien sorti du registre (conception 63) : sa dotation de l'année de sortie s'arrête à la veille, nulle ensuite. Sans sortie,
  // ou les sorties absentes, `dotationDeLExercice`, comme hier.
  // Un exercice que le cumul repris d'un bien couvre (BIENREPRIS2-Q1 (B), le drapeau levé) : sa dotation est dans le cumul — celle
  // d'un exercice validé qu'un bien oublié à la reprise couvre ne se déduit jamais, et l'instantané validé reste celui du recalcul.
  for (const immobilisation of immobilisations) {
    if (dotationDansLeCumulRepris(immobilisation, annee)) continue
    const dateSortie = dateDeSortieDuBien(sorties, immobilisation.id)
    const dotation = dateSortie === null ? dotationDeLExercice(immobilisation, annee) : dotationDeLExerciceAvecSortie(immobilisation, annee, dateSortie)
    if (dotation === 0) continue
    ajouter({
      source: { type: 'bien', id: immobilisation.id, immobilisation },
      poste: POSTE_AMORTISSEMENTS,
      nature: 'depense',
      compte: plan.dotations_amortissements,
      centimes: enCentimes(dotation),
    }, 0)
  }

  // LA CSG-CRDS SORT DE LA LIGNE 25 ET SA PART DÉDUCTIBLE REJOINT LA LIGNE 14 (voir plus haut).
  //
  // Les deux chiffres viennent de `partCsgNonDeductible` plutôt que d'un second calcul : c'est la
  // MÊME fonction qui alimente l'avertissement de Clôture, donc l'écran et le formulaire ne peuvent
  // pas annoncer deux montants à un centime près. Une règle recopiée deux fois n'attend pas de
  // diverger (règle du projet, payée sur `analyserEcritures` et sur `calculerLigne`).
  //
  // Une cotisation sans ventilation laisse sa CSG dans la ligne 25 — on ne sait pas l'en extraire,
  // et inventer un taux sur le montant total serait une valeur plausible et fausse.
  //
  // Le paiement fait foi quand le rapprochement le connaît — sa date et son montant, ceux du FEC ; payée
  // depuis le compte personnel, le versement saisi ou l'appel au jour de ce paiement ; à défaut, le
  // versement saisi ou l'appel, à l'échéance (voir `cotisationsComptees`). Chaque échéance porte ce qui va
  // au 646000, sa CSG-CRDS en moins : c'est le montant de son écriture, face à la banque ou au compte du
  // dirigeant.
  //
  // SA PART « AUTRES IMPÔTS » (EXP58-Q6 ; lib/autresImpotsDesCotisations.ts) — la contribution à la formation professionnelle
  // et la CURPS, saisies, le drapeau de leur migration levé — sort aussi de la ligne 25 et entre ligne 13, « Autres impôts »
  // (BS), au compte du rôle `autres_impots`, où son écriture la porte : une contribution de plus, de la même source. Le
  // résultat ne change pas ; BK et BT baissent de la part (`partObligatoireDeBK` ne lit que le poste des cotisations), BS monte
  // d'autant — et le revenu brut social (DD), qui rend BK et non BS (renvoi 26 de la notice), baisse d'autant. Sans part, rien
  // de plus qu'hier.
  for (const c of cotisations) {
    if (anneeDe(c.date) !== annee) continue
    const source: SourceDeclaration = {
      type: 'cotisation', id: c.cotisation.id, cotisation: c.cotisation, ligne: c.ligne, paiementPersonnel: c.paiementPersonnel,
      refus: c.refus,
    }
    const impots = enCentimes(c.autresImpots ?? 0)
    const centimes = enCentimes(c.montant) - enCentimes(c.csgCrds ?? 0) - impots
    if (centimes !== 0) {
      ajouter({ source, poste: POSTE_COTISATIONS, nature: 'depense', compte: plan.cotisations_exploitant, centimes }, 0)
    }
    if (impots !== 0) {
      ajouter({ source, poste: POSTE_AUTRES_IMPOTS, nature: 'depense', compte: compteDesAutresImpots(plan), centimes: impots }, 0)
    }
  }
  const csg = partCsgNonDeductible(cotisations, annee)
  if (csg && csg.csgDeductible !== 0) {
    ajouter({
      source: { type: 'csg' }, poste: POSTE_CSG_DEDUCTIBLE, nature: 'depense', compte: null,
      centimes: enCentimes(csg.csgDeductible),
    }, 0)
  }

  // L'ARRONDI DE CHAQUE LIQUIDATION DE TVA, l'année de la fin de sa période : une charge quand la CA3 fait payer plus
  // que les comptes ne portent, un produit sinon. Rien pour une déclaration saisie à la main, qui ne liquide rien.
  for (const declaration of declarationsTva) {
    if (anneeDe(declaration.periode_fin) !== annee) continue
    const centimes = enCentimes(arrondiDeLaLiquidation(declaration))
    if (centimes === 0) continue
    ajouter({
      source: { type: 'declaration', id: declaration.id, declaration },
      poste: centimes > 0 ? POSTE_ARRONDIS_TVA_CHARGE : POSTE_ARRONDIS_TVA_PRODUIT,
      nature: centimes > 0 ? 'depense' : 'recette',
      compte: centimes > 0 ? plan.arrondi_charge : plan.arrondi_produit,
      centimes: Math.abs(centimes),
    }, 0)
  }

  // Cadre 7 du 2035-B → ligne 23 du 2035-A. Le kilométrage est propre à un exercice (l'option pour
  // le forfait se prend au 1er janvier et vaut l'année entière, notice renvoi 12), d'où le filtre sur
  // l'année — un véhicule saisi pour 2024 n'a rien à faire dans la déclaration 2025. Un forfait par
  // véhicule, comme au brouillon.
  const vehiculesDeLExercice = vehicules.filter((v) => v.annee === annee)
  const indemnitesKilometriques = vehiculesDeLExercice.length > 0
    ? totalIndemnitesKilometriques(vehiculesDeLExercice.map(vehiculeDuDossier), annee)
    : null
  for (const vehicule of vehiculesDeLExercice) {
    const centimes = indemniteKilometriqueCentimes(vehiculeDuDossier(vehicule), annee)
    if (centimes === null || centimes === 0n) continue
    ajouter({
      source: { type: 'vehicule', id: vehicule.id, vehicule },
      poste: POSTE_INDEMNITES_KM,
      nature: 'depense',
      compte: plan.indemnites_kilometriques,
      centimes: Number(centimes),
    }, 0)
  }

  // LES ÉCRITURES LIBRES DE L'EXPERT-COMPTABLE (EL4 ; conception 54, § 5.1, § 5.2). Chaque ligne de classe 6 ou 7 de l'exercice
  // sous un poste de la 2035 est UNE contribution, au compte de la ligne, signée comme elle agit sur son poste (une dépense au
  // débit, une recette au crédit, en positif ; l'extourne au sens inverse) : la concordance la retrouve sur ce compte, sous
  // l'écriture, et elle concorde par construction. Le poste est celui de la saisie, jamais celui d'une catégorie. Une ligne hors
  // de la 2035 ne compte pas : elle se dit (`ecrituresLibresHorsDeLa2035`), un écart que l'expert a déclaré.
  if (ecrituresLibres.etat === 'lues') {
    const horsDeLa2035: LigneDeResultatLibre[] = []
    for (const l of lignesDeResultatLibres(ecrituresLibres)) {
      if (anneeDe(l.date) !== annee) continue
      if (l.poste === null) {
        horsDeLa2035.push(l)
        continue
      }
      ajouter({
        source: { type: 'ecriture_libre', id: l.ecriture.id, ecriture: l.ecriture, extourne: l.extourne },
        poste: l.poste,
        nature: l.nature,
        compte: l.compte,
        centimes: l.centimes,
      }, 0, null, null, null, l.ecriture.id)
    }
    exclusions.ecrituresLibresHorsDeLa2035 = horsDeLa2035
  }

  // Le total SIGNÉ de chaque poste, jamais sa valeur absolue (voir `LigneDeclaration`).
  const lignes = [...totaux.values()]
    .filter((t) => t.centimes !== 0)
    .map((t) => ({
      poste: t.poste,
      nature: t.nature,
      montant: t.centimes / 100,
      nbPieces: t.nbPieces,
      nbMouvements: t.mouvements.size,
      nbEncaissements: t.encaissements.size,
      // Le compte des opérations de caisse, seulement quand la 2035 a lu la caisse : la ligne d'avant, sinon.
      ...(recettesDeCaisse.etat === 'lue' ? { nbOperationsDeCaisse: t.operationsDeCaisse.size } : {}),
      // Le compte des écritures libres, seulement quand la 2035 les a lues : la ligne d'avant, sinon.
      ...(ecrituresLibres.etat === 'lues' ? { nbEcrituresLibres: t.ecrituresLibres.size } : {}),
    }))

  const recettes = lignes.filter((l) => l.nature === 'recette').sort((a, b) => b.montant - a.montant)
  const depenses = lignes.filter((l) => l.nature === 'depense').sort((a, b) => b.montant - a.montant)
  const centimesDe = (ls: LigneDeclaration[]) => ls.reduce((s, l) => s + Math.round(l.montant * 100), 0)
  const totalRecettes = centimesDe(recettes) / 100
  const totalDepenses = centimesDe(depenses) / 100

  return {
    annee,
    recettes,
    depenses,
    totalRecettes,
    totalDepenses,
    resultat: (centimesDe(recettes) - centimesDe(depenses)) / 100,
    exclusions,
    sansPaiementConnu,
    indemnitesKilometriques,
    contributions,
    ventesFactureesEnExcedent: [...ventesFacturees.excedents],
    // Les sorties de l'exercice comptent leurs amortissements déduits à la part de chaque année qui en porte une (conception 71,
    // R6) : les parts des biens telles quelles, leur absence comprise (la sortie d'hier).
    ...(sorties.etat === 'lues' ? { plusEtMoinsValues: plusEtMoinsValuesPourLa2035(annee, immobilisations, sorties.sorties, partsDesBiens) } : {}),
    ...(vehiculesAuReel.etat === 'lus'
      ? { reintegrationsDesVehicules: reintegrationsDesVehiculesPourLa2035(annee, vehiculesAuReel.vehicules, immobilisations, vehicules, sorties) }
      : {}),
    ...(partsDesBiens.etat === 'lues'
      ? { reintegrationsDesBiensMixtes: reintegrationsDesBiensMixtesPourLa2035(annee, partsDesBiens.parts, immobilisations, sorties, vehiculesAuReel) }
      : {}),
    ...(prixDeCession !== null ? { prixDeCessionEncaisses: prixDeCession } : {}),
  }
}
