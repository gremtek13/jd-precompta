import { libelleExploitable } from './appariementBanque'
import { caseDuPoste } from './cases2035'
import { libellePeriode } from './declarationTva'
import type { ContributionDeclaration, Declaration2035, SourceDeclaration } from './declaration2035'
import { nomDuVehicule } from './forfaitKilometrique'
import { anneeDe, formatDate, formatMoney } from './format'
import { libelleDeLaRecette } from './recettesDeCaisse'
import { dateDeLExtourne, nomDeLEcritureLibre } from './ecrituresLibresDeLa2035'
import { amortissementCumuleCentimes, rang360, refusDuCumulReprisSelon, type BienAmortissable } from './amortissements'
import type { PlanComptable } from './planComptable'
import { LIBELLES_DES_SORTIES, refusDeLaSortie, sortieAJugerDeLaLigne, type SortiesDuRegistre } from './sortieDImmobilisation'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import type { EcritureBrouillon } from './types'

// LA 2035 SE RETROUVE-T-ELLE DANS LES ÉCRITURES ? (ligne 26.6 de la feuille de route, étape c)
//
// La 2035 se calcule depuis les SOURCES (lib/declaration2035.ts) : les pièces, les mouvements du relevé, le
// registre des biens, le cadre 7, les échéances de cotisation. Le FEC, depuis le BROUILLON. Depuis l'étape (b),
// chacune de ces sources s'écrit ; mais une écriture est un brouillon qu'on génère, qu'on régénère, qu'on
// oublie d'écrire — et un vérificateur qui additionne le FEC doit retrouver la déclaration signée. C'est le
// contrôle de concordance d'une liasse avec sa balance, fait SOURCE PAR SOURCE ET COMPTE PAR COMPTE : un écart
// de total ne dit pas où chercher, une source oui.
//
// LA 2035 RESTE CALCULÉE DEPUIS LES SOURCES, et c'est un choix : tirée des écritures, elle dépendrait de cinq
// gestes « Écrire » répartis dans cinq onglets, et un brouillon en retard donnerait une déclaration fausse
// sans que rien ne le dise. Comparée à elles, elle dit au contraire ce qui manque au FEC pour la porter.
//
// LA PART D'UNE VENTE FACTURÉE (ligne 28.6, chantier EC-Q3 ; étapes VF3b1 puis VF4c3) se rapproche des écritures de SON
// ENCAISSEMENT, comme toute source : la 2035 la porte au compte que la composition écrit pour elle (`compteDuProduit`,
// lib/ecrituresVentesFacturees.ts), et l'écriture que l'onglet Écritures passe (`ecrire_vente_facturee`) la désigne par
// `encaissement_id` — une facture ou un avoir par `facture_id`, qu'un modèle de trésorerie n'écrit jamais en résultat. Ici
// la 2035 est celle de la trésorerie : en engagement, elle n'est pas produite, et la concordance non plus. Rapprochées
// source par source et compte par compte, elles concordent quand l'écriture est à jour. Sinon l'écart garde un motif à
// lui, qui envoie à la section « Ventes facturées » de l'onglet Écritures plutôt qu'aux gestes d'une pièce
// (« régénérer ») : `vente_facturee_non_ecrite` (aucune écriture de l'exercice ne la porte : à écrire),
// `vente_facturee_a_reecrire` (une écriture qui n'est plus celle que l'encaissement commande), `vente_facturee_a_retirer`
// (une écriture d'un encaissement que la 2035 ne compte pas dans l'exercice).
//
// ET LES FRAIS D'UN MOUVEMENT QUE SES ENCAISSEMENTS CLASSENT (ligne 28.65, VF4C3-Q1) : l'écart entre ce que les
// encaissements portent et ce que la banque a crédité, sous le seuil des frais, s'écrit au compte des services bancaires
// (627000) — une charge de l'exercice. La 2035 la compte telle que la composition l'écrit (lib/declaration2035.ts, source
// `frais_d_encaissements`), au compte de la composition, sous le mouvement que l'écriture désigne : les deux se rapprochent
// par lui et concordent quand l'écriture est à jour. Un écart renvoie, comme une part, à la section « Ventes facturées »
// (à écrire, à réécrire, à retirer) ; sauf des frais que la 2035 ne range sur aucune ligne, faute de poste à la catégorie
// « Frais bancaires » (`frais_sans_poste`) : c'est la catégorie qui se règle, pas l'écriture.
//
// ET LA RECETTE DE CAISSE (ligne 26.6, étape C3a) : l'écriture d'une opération de caisse la désigne par
// `operation_caisse_id` — la base l'écrit avec l'opération, d'un tenant, et la recompose (`enregistrer_operation_caisse`).
// La 2035 la porte au compte de sa catégorie, où l'écriture porte son produit : les deux se rapprochent par l'opération et
// concordent au centime. Un écart ne se corrige pas par « régénérer » : l'écriture ne se réécrit qu'avec l'opération, qui
// se retire et se saisit de nouveau — un motif à lui (`caisse_a_reprendre`), sauf une catégorie sans poste, qui se règle
// comme une autre.
//
// ET L'ÉCRITURE LIBRE DE L'EXPERT-COMPTABLE (EL4 ; conception 54, § 5.2) : ses lignes au brouillon la désignent par
// `ecriture_libre_id` — la constatation à sa date, l'extourne au 1er janvier suivant. Une ligne sous un poste de la 2035 y est
// une contribution au compte de la ligne : elle concorde par construction. Une ligne « hors de la 2035 » est un ÉCART DÉCLARÉ
// par l'expert (EL-Q6 (A)) : rangé à part (`ecartsDeclares`, motif `ecriture_libre_hors_2035`), chiffré, nommé par la référence
// et le libellé de l'écriture, et `concorde` se juge HORS de lui. Tout autre écart d'une écriture libre reste un écart.
//
// ET LA SORTIE D'UN BIEN DU REGISTRE (conception 63, § 8 et § 9 ; lib/ecrituresDeLaSortie.ts) : son écriture, datée du jour de la
// sortie, désigne la sortie (`sortie_id`) et porte, en comptes de résultat, le complément de dotation jusqu'à la veille au compte des
// dotations, la valeur nette du bien ENTIER au 657 et, pour une reprise dans le patrimoine privé seule (en trésorerie), la valeur
// vénale au 757. La 2035 compte le complément en CH, sous la dotation du bien (`dotationDeLExerciceAvecSortie`), et porte le reste
// à part de ses lignes : le résultat du bien (prix moins valeur nette), à sa quote-part, partagé entre le court et le long terme et
// compensé entre les biens de l'exercice, en CB ou CK (`plusEtMoinsValues`). La concordance ne refait pas ce partage : par sortie,
// elle rapproche la dotation de la 2035 de la ligne des dotations de l'écriture, et attend en plus, compte par compte, la valeur
// nette au 657 et la valeur vénale au 757 que la composition écrit — le BRUT du bien, jamais un net compensé entre deux biens
// (conception 63, § 9 : « par sortie, le résultat (prix − valeur nette, le bien entier) contre 757 − 657 ; le partage court / long
// terme et la quote-part restent à la 2035 seule »). À jour, la sortie est DITE à part (`sortiesDitesAPart`, son effet sur le
// résultat des écritures), comme la CSG déductible : elle sépare les deux résultats par construction. Manquante ou périmée, un écart
// nommé par le bien et le jour, qui envoie à l'onglet Immobilisations, où l'écriture se passe. Une dotation du 31 décembre écrite
// l'année de la sortie ou après est un écart à elle (`dotation_apres_la_sortie`).
// EN TRÉSORERIE, LE PRIX D'UNE CESSION OU D'UN REBUT n'est pas dans l'écriture de la sortie : il entre au crédit du relevé, classé au
// 757 (SORTIE3-Q3). La 2035 ne le compte pas en recette (il est dans la plus-value) : classé sous une catégorie sans poste, il est
// RANGÉ À PART dans la limite des prix des cessions de l'exercice (CONC-SORTIE-Q1 (A), lib/prixDeCessionEncaisse.ts, la 2035 portant
// le classement) — DIT à part (`prixDitsAPart`), comme une sortie à jour, quand l'écriture du mouvement porte au 757 exactement ce que
// le classement accepte ; au-delà du total, un écart nommé (`prix_de_cession_au_dela`) qui dit de combien ; sans aucun prix de
// l'exercice pour le couvrir, un écart nommé (`prix_de_cession_encaisse`). Sous une catégorie qui a un poste, la 2035 le compterait
// deux fois, en recette et dans la plus-value (`prix_de_cession_en_recette`).
// LA 2035 D'ENGAGEMENT n'est pas produite, la concordance non plus : le 462 n'y entre pas.
//
// CE QUI N'EST PAS UN ÉCART, PAR CONSTRUCTION : la CSG déductible (case BV). La CSG-CRDS passe entière au
// 108000, hors résultat, et seule sa part déductible entre en BV — la présentation relevée sur la 2035 déposée
// par le cabinet. Elle est dite à part : le résultat du FEC dépasse celui de la 2035 de son montant.
//
// Les montants sont comparés EN CENTIMES ENTIERS, et l'effet de chaque côté est celui sur le RÉSULTAT : une
// recette l'augmente, une dépense le diminue — au crédit ou au débit d'un compte de classe 7 ou 6, pour les
// écritures. Un compte de bilan (la banque, la TVA, le compte du dirigeant, une immobilisation) n'entre pas
// dans le résultat, ni d'un côté ni de l'autre.

// Ce que la concordance ne sait pas rapprocher d'une source de la 2035 : une écriture sans pièce, sans
// mouvement, sans bien, ni véhicule, ni déclaration de TVA, ni échéance payée depuis le compte personnel, ni facture ni
// encaissement — le lien a été rompu (sa pièce supprimée, la clé mise à nul). Une échéance de cotisation sans mouvement a
// pour référence l'échéance elle-même : payée depuis le compte personnel, son écriture la désigne (`cotisation_id`) ; sans
// paiement, elle n'a pas d'écriture.
export type ReferenceEcriture = {
  type: 'piece' | 'mouvement' | 'bien' | 'vehicule' | 'cotisation' | 'declaration' | 'encaissement' | 'facture' | 'caisse' | 'libre'
    | 'sortie' | 'ecriture'
  id: string
}

export type MotifEcart =
  // La 2035 compte la source ; aucune écriture de l'exercice ne la porte.
  | 'sans_ecriture'
  // ... son écriture est datée d'un autre exercice.
  | 'ecriture_autre_exercice'
  // ... sa catégorie n'a pas de compte : rien ne peut l'écrire.
  | 'sans_compte'
  // ... une pièce comptée à la date de sa facture faute d'AUCUN paiement — ni le relevé, ni la caisse (DEMO2-Q4) : en
  // trésorerie, « Générer » n'en écrit rien avant son paiement, qui se rapproche dans Banque.
  | 'piece_sans_paiement'
  // ... une échéance de cotisation comptée à son échéance, sans prélèvement rapproché ni paiement depuis le compte
  // personnel : rien à écrire.
  | 'echeance_sans_paiement'
  // ... une échéance rapprochée d'un mouvement qui ne peut pas la payer par une écriture (un encaissement sur
  // un appel, une CSG-CRDS qui dépasse le mouvement) : comptée à son échéance, son rapprochement est à revoir.
  | 'rapprochement_refuse'
  // ... une échéance payée depuis le compte personnel dont le paiement ne peut pas s'écrire (une CSG-CRDS qui dépasse
  // l'échéance — une sauvegarde restaurée, que la base n'a pas jugée) : comptée à son échéance, son paiement est à
  // reprendre.
  | 'paiement_personnel_refuse'
  // ... la dotation d'un bien sans nature : son compte d'amortissement n'est pas connu, rien ne peut l'écrire.
  | 'bien_sans_nature'
  // ... la part d'un encaissement d'une facture source, qu'aucune écriture de l'exercice ne porte : à écrire depuis la
  // section « Ventes facturées » de l'onglet Écritures.
  | 'vente_facturee_non_ecrite'
  // ... la part d'un encaissement que son écriture ne porte plus telle que l'encaissement la commande (un montant, un
  // compte) : à réécrire depuis la même section.
  | 'vente_facturee_a_reecrire'
  // Une écriture d'un encaissement, ou d'une facture, que la 2035 ne compte pas dans l'exercice (l'encaissement retiré, la
  // facture que le calcul écarte) : à retirer depuis la même section.
  | 'vente_facturee_a_retirer'
  // Une écriture de résultat d'un mouvement que ses encaissements classent — l'écart des frais, au 627 — que la 2035 ne
  // range sur aucune ligne : la catégorie « Frais bancaires » du dossier manque, ou n'a pas de poste.
  | 'frais_sans_poste'
  // Une recette de caisse que son écriture ne porte plus telle que la 2035 la compte — aucune écriture, une autre, ou une
  // écriture que la 2035 ne compte pas (sa catégorie n'est plus un produit) : l'opération se retire et se saisit de nouveau.
  | 'caisse_a_reprendre'
  // Les lignes d'une écriture libre que l'expert a mises hors de la 2035 (EL-Q6 (A)) : écrites, et voulues hors de la
  // déclaration. Un écart DÉCLARÉ, jamais dans `ecarts` : il ne retient pas la validation.
  | 'ecriture_libre_hors_2035'
  // La part personnelle d'une pièce (conception 64, § 8, point 3) : l'écriture composée sans elle — la pièce entière au compte
  // de sa catégorie —, à régénérer ; et la pièce dont la part ne se partage pas, que la 2035 ne compte pas.
  | 'part_personnelle_a_regenerer'
  | 'part_personnelle_non_partagee'
  // La sortie d'un bien du registre (conception 63) : son écriture manque (`sortie_a_ecrire`), ou ne porte plus ce que la 2035 et
  // la composition attendent (`sortie_a_reecrire`), ou ne se compose pas (`sortie_refusee` : l'onglet Immobilisations dit pourquoi).
  | 'sortie_a_ecrire'
  | 'sortie_a_reecrire'
  | 'sortie_refusee'
  // Une dotation du 31 décembre d'un bien sorti du registre, l'année de sa sortie ou après : la 2035 ne la compte plus.
  | 'dotation_apres_la_sortie'
  // Le prix d'une cession encaissé au relevé et classé au 757 (trésorerie), que la 2035 ne compte pas en recette : sans aucun prix
  // des cessions de l'exercice pour le couvrir (`prix_de_cession_encaisse`), ou au-delà de leur total (`prix_de_cession_au_dela`).
  | 'prix_de_cession_encaisse'
  | 'prix_de_cession_au_dela'
  // ... la 2035 le compte en recette : deux fois, avec la plus-value.
  | 'prix_de_cession_en_recette'
  // Les deux, mais pas le même montant.
  | 'montant_different'
  // Le même montant, sur un autre compte.
  | 'compte_different'
  // Une écriture de l'exercice que la 2035 ne compte pas, avec sa raison.
  | 'piece_non_validee'
  | 'piece_immobilisee'
  | 'piece_sans_date'
  | 'sans_poste'
  | 'sans_montant'
  | 'hors_resultat'
  | 'compte_autre_exercice'
  | 'non_comptee'
  // Une écriture que rien ne justifie plus.
  | 'sans_justificatif'

export interface EcartDeSource {
  cle: string
  // La source de la 2035, quand la 2035 la compte ; sinon ce que l'écriture désigne.
  source: SourceDeclaration | null
  reference: ReferenceEcriture
  libelle: string
  date: string | null
  // L'effet sur le résultat, en euros : une recette positive, une dépense négative.
  declaration: number
  ecritures: number
  comptesDeclaration: (string | null)[]
  comptesEcritures: string[]
  // Les exercices d'une écriture qui manque à celui-ci, quand elle existe ailleurs.
  autresExercices: number[]
  motif: MotifEcart
  // Pour un prix de cession encaissé au-delà des prix de l'exercice (`prix_de_cession_au_dela`) : le net encaissé au compte des prix
  // sans poste et le total des prix des cessions de l'exercice, en euros. Absent pour tout autre motif.
  // `reste` : les prix d'autres exercices pas encore encaissés que la limite ajoute (CONC-SORTIE-Q2) ; absent sans eux.
  // `autresSources` : la caisse ou une pièce de vente portent aussi le prix de l'exercice (CONC-SORTIE-Q3) ; absent, le relevé seul.
  prixDeCession?: { encaisse: number; totalDesPrix: number; reste?: number; autresSources?: true }
}

export interface TotauxResultat {
  recettes: number
  depenses: number
  resultat: number
}

export interface Concordance2035 {
  annee: number
  // Antérieur à l'ouverture d'un dossier repris : sa comptabilité est celle de l'ancien logiciel, que la
  // balance reprise résume. Rien n'est comparé.
  anterieurALOuverture: boolean
  declaration: TotauxResultat
  ecritures: TotauxResultat
  // La CSG déductible de la case BV, sans écriture par construction (voir plus haut).
  csgDeductible: number
  ecarts: EcartDeSource[]
  // LES ÉCARTS DÉCLARÉS (EL4, EL-Q6 (A)) : les écritures libres dont l'expert a mis des lignes hors de la 2035, sous le motif
  // `ecriture_libre_hors_2035`. PRÉSENT SEULEMENT QUAND LA 2035 A LU LES ÉCRITURES LIBRES (`exclusions.ecrituresLibresHorsDeLa2035`),
  // vide compris ; ABSENT sinon (le drapeau baissé) : la concordance d'hier, au caractère près.
  ecartsDeclares?: EcartDeSource[]
  // LES SORTIES DU REGISTRE DE L'EXERCICE DONT L'ÉCRITURE EST À JOUR (conception 63) : ce que chacune porte au résultat des écritures
  // en plus des lignes de la 2035 (la valeur vénale d'un retrait moins la valeur nette), que la 2035 porte en CB ou CK. PRÉSENTES
  // SEULEMENT QUAND LA CONCORDANCE A REÇU LES SORTIES (`lues`), vides comprises ; ABSENTES sinon : la concordance d'hier.
  sortiesDitesAPart?: SortieDiteAPart[]
  // LES PRIX DE CESSION ENCAISSÉS AU RELEVÉ, RANGÉS À PART (CONC-SORTIE-Q1 (A)) : chaque mouvement dont l'écriture porte au compte
  // des prix exactement ce que le classement de l'exercice accepte, en plus de ce que la 2035 compte. PRÉSENTS SEULEMENT QUAND LA 2035
  // PORTE UN CLASSEMENT ACCEPTÉ (`prixDeCessionEncaisses`, état `acceptes`) ; ABSENTS sinon : la concordance d'hier, à la clé près.
  prixDitsAPart?: PrixDitAPart[]
  // Vrai quand aucune source ne diffère, HORS DES ÉCARTS DÉCLARÉS : les deux résultats ne s'écartent alors que de la CSG
  // déductible et de ce que l'expert a déclaré.
  concorde: boolean
}

export interface PrixDitAPart {
  cle: string
  // La source dont l'écriture porte le prix (CONC-SORTIE-Q3) : un mouvement du relevé, une opération de caisse, une pièce de vente.
  type: 'mouvement' | 'caisse' | 'piece'
  id: string
  // Le libellé de l'écriture (« Crédit du relevé du … » pour un mouvement), jamais celui de la banque, qui nomme qui a payé.
  libelle: string
  date: string
  // Ce que l'écriture porte au résultat en plus des lignes de la 2035, en euros : le prix encaissé.
  effet: number
}

export interface SortieDiteAPart {
  cle: string
  sortieId: string
  libelle: string
  date: string
  // L'effet sur le résultat des écritures de ce qu'elles portent hors des lignes de la 2035, en euros : négatif pour la valeur nette
  // d'un bien mis au rebut ou cédé, la valeur vénale d'un retrait déduite.
  effet: number
}

// CE QUE LA CONCORDANCE REÇOIT DES SORTIES DU REGISTRE, en DERNIER paramètre OBLIGATOIRE : leur absence (le drapeau baissé : la
// concordance d'hier, au caractère près), ou les sorties du dossier LUES EN ENTIER — celles que la 2035 a reçues —, le registre où
// trouver leurs biens, et les deux comptes du plan où l'écriture porte la valeur nette et le prix (nuls : un plan qui ne les porte
// pas, et aucune sortie ne concorde). Une lecture partielle ne se passe pas : la 2035 ne se calcule pas, la concordance non plus.
export type SortiesDeLaConcordance =
  | { etat: 'absentes' }
  | {
    etat: 'lues'
    sorties: readonly SortieEnBase[]
    immobilisations: readonly (BienAmortissable & { id: string; libelle: string })[]
    comptes: { valeurNette: string | null; produits: string | null }
    // La fin du dernier exercice validé, ou nulle : le cumul d'un bien oublié à la reprise, arrêté à elle ou avant, est le départ
    // du plan, la n° 142 en base (BIENREPRIS2-Q1 (B), `refusDuCumulReprisSelon`).
    frontiere: string | null
  }

export const SORTIES_ABSENTES_DE_LA_CONCORDANCE: SortiesDeLaConcordance = Object.freeze({ etat: 'absentes' as const })

/** Les sorties de la concordance, tirées de celles que la 2035 a reçues, du registre et du plan du dossier, et la frontière des
 *  exercices validés (`frontiereDeValidation`), sans valeur par défaut. */
export function sortiesDeLaConcordance(
  sorties: SortiesDuRegistre,
  immobilisations: readonly (BienAmortissable & { id: string; libelle: string })[],
  plan: PlanComptable,
  frontiere: string | null,
): SortiesDeLaConcordance {
  if (sorties.etat === 'absentes') return SORTIES_ABSENTES_DE_LA_CONCORDANCE
  return {
    etat: 'lues', sorties: sorties.sorties, immobilisations,
    comptes: { valeurNette: plan.valeur_des_immobilisations_cedees ?? null, produits: plan.produits_des_cessions ?? null },
    frontiere,
  }
}

/**
 * Ce que l'écriture d'une sortie porte en comptes de résultat EN PLUS de la dotation que la 2035 compte, en centimes, par compte :
 * la valeur nette du bien entier au 657 (débit, un effet négatif) et, pour un retrait, la valeur vénale au 757 (crédit). La règle de
 * `ecritureDeLaSortie` en trésorerie (lib/ecrituresDeLaSortie.ts : les amortissements pratiqués jusqu'à la veille, le moteur du
 * registre), confrontée à elle par concordance2035Sorties.test.ts. Nulle quand la sortie ne se compose pas (ses refus, un cumul
 * repris sans sa date, un compte du plan qui manque) ; vide pour une sortie d'avant l'ouverture, dans les à-nouveaux. Le cumul d'un
 * bien oublié à la reprise, arrêté à la frontière des exercices validés ou avant, se compose comme un autre, la n° 142 en base
 * (BIENREPRIS2-Q1 (B)) ; la frontière sans valeur par défaut.
 */
export function horsDesLignesDeLaSortie(
  sortie: SortieEnBase, bien: BienAmortissable, ouverture: string | null, frontiere: string | null,
  comptes: { valeurNette: string | null; produits: string | null },
): Map<string, number> | null {
  const aJuger = sortieAJugerDeLaLigne(bien, sortie)
  if (refusDeLaSortie(aJuger) !== null) return null
  if (ouverture != null && sortie.date_sortie < ouverture) return new Map()
  if (refusDuCumulReprisSelon(bien, ouverture, frontiere) !== null) return null
  const valeur = BigInt(Math.round(bien.valeur * 100))
  const nette = Number(valeur - amortissementCumuleCentimes(bien, rang360(sortie.date_sortie) - 1))
  const prix = sortie.nature === 'retrait' ? aJuger.prixCentimes! : 0
  const attendu = new Map<string, number>()
  if (nette > 0) {
    if (comptes.valeurNette === null) return null
    attendu.set(comptes.valeurNette, -nette)
  }
  if (prix > 0) {
    if (comptes.produits === null) return null
    attendu.set(comptes.produits, (attendu.get(comptes.produits) ?? 0) + prix)
  }
  return attendu
}

const RESULTAT = /^[67]/

function cleDeSource(s: SourceDeclaration): string {
  switch (s.type) {
    case 'piece': return `piece:${s.id}`
    case 'mouvement': return `mouvement:${s.id}`
    case 'bien': return `bien:${s.id}`
    case 'vehicule': return `vehicule:${s.id}`
    // L'écriture d'une échéance désigne le MOUVEMENT qui la paie, pas l'échéance.
    case 'cotisation': return s.ligne ? `mouvement:${s.ligne.id}` : `cotisation:${s.id}`
    case 'csg': return 'csg'
    // L'arrondi d'une liquidation de TVA : son écriture désigne la déclaration.
    case 'declaration': return `declaration:${s.id}`
    // Un encaissement d'une facture source : ses parts, une par taux, se retrouvent ensemble.
    case 'encaissement': return `encaissement:${s.id}`
    // Les frais d'un mouvement d'encaissements : son écriture ne désigne que le mouvement.
    case 'frais_d_encaissements': return `mouvement:${s.id}`
    // Une recette de caisse : son écriture désigne l'opération.
    case 'caisse': return `caisse:${s.id}`
    // Une écriture libre : ses lignes, constatation et extourne, désignent l'écriture.
    case 'ecriture_libre': return `libre:${s.id}`
  }
}

function referenceDeLEcriture(e: EcritureBrouillon, sortiesLues: boolean): ReferenceEcriture {
  // Une écriture libre (EL2) : aucune autre source ne l'accompagne (`ecritures_brouillon_libre_sans_autre_source`).
  if (e.ecriture_libre_id) return { type: 'libre', id: e.ecriture_libre_id }
  // L'écriture d'une sortie (conception 63) : aucune autre source ne l'accompagne non plus. Les sorties absentes (le drapeau
  // baissé), la colonne n'est pas lue : la concordance d'hier.
  if (sortiesLues && e.sortie_id) return { type: 'sortie', id: e.sortie_id }
  if (e.piece_id) return { type: 'piece', id: e.piece_id }
  // Une opération de caisse (étape C3a) : aucune autre source ne l'accompagne (la contrainte
  // `ecritures_brouillon_caisse_sans_autre_source`), sauf la pièce que la caisse paie, dont la ligne est au compte de la
  // caisse, hors résultat. Lue avant les autres : une ligne qui la désigne n'en désigne aucune autre.
  if (e.operation_caisse_id) return { type: 'caisse', id: e.operation_caisse_id }
  // Une écriture d'une vente facturée désigne sa source (lib/ecrituresVentesFacturees.ts, `colonnesDeLaSource`) : son
  // encaissement — avant le mouvement qu'elle porte aussi quand l'encaissement est du jour du crédit —, ou sa facture.
  if (e.encaissement_id) return { type: 'encaissement', id: e.encaissement_id }
  if (e.facture_id) return { type: 'facture', id: e.facture_id }
  if (e.immobilisation_id) return { type: 'bien', id: e.immobilisation_id }
  if (e.vehicule_id) return { type: 'vehicule', id: e.vehicule_id }
  if (e.declaration_tva_id) return { type: 'declaration', id: e.declaration_tva_id }
  // Le paiement d'une échéance depuis le compte personnel : son écriture désigne l'échéance, comme la source.
  if (e.cotisation_id) return { type: 'cotisation', id: e.cotisation_id }
  if (e.ligne_bancaire_id) return { type: 'mouvement', id: e.ligne_bancaire_id }
  return { type: 'ecriture', id: e.id }
}

const cleDeReference = (r: ReferenceEcriture) => `${r.type}:${r.id}`

function referenceDeSource(s: SourceDeclaration): ReferenceEcriture {
  if (s.type === 'cotisation') return s.ligne ? { type: 'mouvement', id: s.ligne.id } : { type: 'cotisation', id: s.id }
  if (s.type === 'csg') return { type: 'ecriture', id: 'csg' }
  if (s.type === 'frais_d_encaissements') return { type: 'mouvement', id: s.id }
  if (s.type === 'ecriture_libre') return { type: 'libre', id: s.id }
  return { type: s.type, id: s.id }
}

// Le nom d'une source tel que la carte le dit, et la date qu'on lit sous lui — celle du document ou du
// mouvement. Une échéance de cotisation porte ses deux dates dans son nom : l'échéance, et le prélèvement
// qui la paie quand il y en a un ; une date seule, sous elle, ne dirait pas laquelle des deux.
function libelleDeSource(s: SourceDeclaration): { libelle: string; date: string | null } {
  switch (s.type) {
    case 'piece': return { libelle: s.piece.tiers ?? s.piece.nom_fichier, date: s.piece.date_piece }
    case 'mouvement': return { libelle: libelleExploitable(s.ligne) || s.ligne.libelle, date: s.ligne.date }
    case 'bien': return { libelle: `Dotation : ${s.immobilisation.libelle}`, date: null }
    case 'vehicule': return { libelle: `Forfait kilométrique : ${nomDuVehicule(s.vehicule)}`, date: null }
    case 'cotisation': return {
      libelle: `Échéance de cotisation du ${formatDate(s.cotisation.echeance)}${s.ligne ? `, prélevée le ${formatDate(s.ligne.date)}`
        : s.paiementPersonnel ? `, réglée sur le compte personnel le ${formatDate(s.paiementPersonnel)}` : ''}`,
      date: null,
    }
    case 'csg': return { libelle: 'CSG déductible', date: null }
    case 'declaration': return {
      libelle: `Arrondi de la CA3 ${libellePeriode(s.declaration.periode_debut, s.declaration.periode_fin)}`,
      date: s.declaration.periode_fin,
    }
    // La facture par son numéro et son client ; une contre-passation se dit telle, l'opposé de l'encaissement qu'elle annule.
    case 'encaissement': return {
      libelle: `${s.part.annuleId ? 'Contre-passation d’un encaissement' : 'Encaissement'} de la facture ${s.part.numero ?? 'sans numéro'} — ${s.part.tiers}`,
      date: s.part.date,
    }
    case 'frais_d_encaissements': return { libelle: `Frais retenus sur le mouvement « ${s.frais.libelle} »`, date: s.frais.date }
    // Le libellé que la base compose pour son écriture : un total de jour, sans nom.
    case 'caisse': return { libelle: libelleDeLaRecette(s.recette), date: s.recette.date }
    // Sa référence (« EL2026-0003 ») et le libellé que l'expert a saisi, celui du FEC ; le motif n'est jamais lu ici.
    case 'ecriture_libre': return {
      libelle: nomDeLEcritureLibre(s), date: s.extourne ? dateDeLExtourne(s.ecriture.date) : s.ecriture.date,
    }
  }
}

const enCentimes = (montant: number) => Math.round(montant * 100)
const effetDeContribution = (c: ContributionDeclaration) => (c.nature === 'recette' ? c.centimes : -c.centimes)
// Au crédit d'un compte de résultat, l'écriture l'augmente ; au débit, elle le diminue.
const effetDeLEcriture = (e: EcritureBrouillon) => (e.sens === 'credit' ? enCentimes(e.montant) : -enCentimes(e.montant))

interface Groupe {
  source: SourceDeclaration | null
  reference: ReferenceEcriture
  declaration: Map<string | null, number>
  ecritures: Map<string, number>
  // L'effet sur le résultat des lignes d'une écriture libre hors de la 2035, par compte (EL4).
  horsDeLa2035: Map<string, number>
  premiereEcriture: EcritureBrouillon | null
  // La sortie d'un groupe d'une écriture de sortie, et ce que son écriture porte en plus de la 2035 dans l'exercice (nul : ne se
  // compose pas ; vide : rien d'attendu cet exercice).
  sortie?: SortieEnBase
  bienDeLaSortie?: (BienAmortissable & { id: string; libelle: string }) | null
  attenduDeLaSortie?: Map<string, number> | null
}

// Ce qui explique qu'une écriture de l'exercice ne soit pas comptée par la 2035 : les pièces validées, les factures des
// biens du registre, que la 2035 compte par leur dotation, et les mouvements que leurs encaissements classent
// (`mouvementsClassesParEncaissements`, lib/ecrituresVentesFactureesEcran.ts), dont l'écriture porte les frais.
export interface ContexteDeLaConcordance {
  piecesValidees: ReadonlySet<string>
  piecesImmobilisees: ReadonlySet<string>
  mouvementsDesVentesFacturees: ReadonlySet<string>
}

// La concordance d'un exercice. `ecritures` : TOUT le brouillon du dossier — une écriture datée d'un autre
// exercice dit pourquoi elle manque à celui-ci. `contexte` : ce qui explique qu'une écriture de l'exercice ne soit pas
// comptée par la 2035 (`ContexteDeLaConcordance`), sans valeur par défaut. `ouverture` : la date des à-nouveaux d'un
// dossier repris, ou null.
export function concordance2035(
  declaration: Declaration2035,
  ecritures: readonly EcritureBrouillon[],
  contexte: ContexteDeLaConcordance,
  ouverture: string | null,
  sorties: SortiesDeLaConcordance,
): Concordance2035 {
  const annee = declaration.annee
  const lues = sorties.etat === 'lues' ? sorties : null
  const centimesCsg = declaration.contributions
    .filter((c) => c.source.type === 'csg')
    .reduce((s, c) => s + c.centimes, 0)
  const totauxDeclaration: TotauxResultat = {
    recettes: declaration.totalRecettes, depenses: declaration.totalDepenses, resultat: declaration.resultat,
  }

  if (ouverture && `${annee}-12-31` < ouverture) {
    return {
      annee, anterieurALOuverture: true, declaration: totauxDeclaration,
      ecritures: { recettes: 0, depenses: 0, resultat: 0 }, csgDeductible: centimesCsg / 100, ecarts: [], concorde: true,
    }
  }

  // LES SORTIES : celle de chaque bien, et celles de l'exercice, dont la dotation de la 2035 rejoint l'écriture de la sortie.
  const sortieParId = new Map((lues?.sorties ?? []).map((s) => [s.id, s]))
  const sortieParBien = new Map((lues?.sorties ?? []).map((s) => [s.immobilisation_id, s]))
  const sortieDeLExercice = (bienId: string) => {
    const s = sortieParBien.get(bienId)
    return s !== undefined && anneeDe(s.date_sortie) === annee ? s : null
  }
  const cleDeLaContribution = (s: SourceDeclaration) => {
    const sortie = s.type === 'bien' ? sortieDeLExercice(s.id) : null
    return sortie ? { cle: `sortie:${sortie.id}`, reference: { type: 'sortie', id: sortie.id } as ReferenceEcriture }
      : { cle: cleDeSource(s), reference: referenceDeSource(s) }
  }
  const groupes = new Map<string, Groupe>()
  const groupe = (cle: string, reference: ReferenceEcriture, source: SourceDeclaration | null): Groupe => {
    let g = groupes.get(cle)
    if (!g) {
      g = { source, reference, declaration: new Map(), ecritures: new Map(), horsDeLa2035: new Map(), premiereEcriture: null }
      groupes.set(cle, g)
    }
    if (source && !g.source) g.source = source
    return g
  }

  for (const c of declaration.contributions) {
    if (c.source.type === 'csg') continue
    const { cle, reference } = cleDeLaContribution(c.source)
    const g = groupe(cle, reference, c.source)
    g.declaration.set(c.compte, (g.declaration.get(c.compte) ?? 0) + effetDeContribution(c))
  }
  // Les lignes hors de la 2035 (EL-Q6 (A)) : leur effet sur le résultat — une recette l'augmente, une dépense le diminue —, sous
  // l'écriture, à côté de ce que la 2035 compte.
  const horsDeLa2035 = declaration.exclusions.ecrituresLibresHorsDeLa2035
  for (const l of horsDeLa2035 ?? []) {
    const source: SourceDeclaration = { type: 'ecriture_libre', id: l.ecriture.id, ecriture: l.ecriture, extourne: l.extourne }
    const g = groupe(cleDeSource(source), referenceDeSource(source), source)
    g.horsDeLa2035.set(l.compte, (g.horsDeLa2035.get(l.compte) ?? 0) + (l.nature === 'recette' ? l.centimes : -l.centimes))
  }
  // LA PART PERSONNELLE D'UNE PIÈCE (conception 64, § 8, point 3) : l'écriture d'une pièce qui en porte une est partagée — la
  // charge déductible au compte de sa catégorie, la part personnelle au compte de l'exploitant, hors du résultat (lib/ecritures.ts,
  // `lignesChargeProduitPourPiece`). À jour, elle dit au centime ce que la 2035 compte, et la source concorde : rien à dire.
  // Composée comme hier — la pièce entière au compte de sa catégorie —, elle porte en plus exactement ce que la 2035 met hors
  // d'elle (`partsPersonnellesHorsDeLa2035`) : un écart, « à régénérer » (`part_personnelle_a_regenerer`), qui retient la
  // validation. Une écriture qui diffère autrement suit les motifs de toute pièce ; une part qui ne se partage pas reste un écart.
  const partsPersonnelles = new Map<string, Map<string, number>>()
  for (const p of declaration.exclusions.partsPersonnellesHorsDeLa2035 ?? []) {
    if (p.compte === null) continue
    const cle = cleDeSource({ type: 'piece', id: p.piece.id, piece: p.piece })
    const parCompte = partsPersonnelles.get(cle) ?? new Map<string, number>()
    parCompte.set(p.compte, (parCompte.get(p.compte) ?? 0) + (p.nature === 'recette' ? p.centimes : -p.centimes))
    partsPersonnelles.set(cle, parCompte)
  }
  const piecesPartNonPartagee = new Set((declaration.exclusions.partsNonPartagees ?? []).map((p) => p.piece.id))

  // Les écritures de résultat, de cet exercice et des autres : celles des autres disent pourquoi une source
  // manque ici.
  let recettesEcrites = 0
  let depensesEcrites = 0
  const exercicesParCle = new Map<string, Set<number>>()
  for (const e of ecritures) {
    if (!RESULTAT.test(e.compte)) continue
    const reference = referenceDeLEcriture(e, lues !== null)
    const cle = cleDeReference(reference)
    const exercice = anneeDe(e.date)
    if (exercice !== annee) {
      // LES ÉCRITURES D'UN BIEN DANS LES AUTRES EXERCICES SONT SES AUTRES DOTATIONS, pas celle-ci écrite ailleurs :
      // une dotation tombe au 31 décembre de son exercice, la base l'impose. Les compter ici faisait dire de la
      // dotation de l'exercice qu'elle était « datée » de l'exercice d'avant, « à régénérer » — dès la deuxième année
      // d'un bien, tant que sa dotation n'est pas écrite —, au lieu de l'envoyer l'écrire.
      if (reference.type !== 'bien') exercicesParCle.set(cle, (exercicesParCle.get(cle) ?? new Set()).add(exercice))
      continue
    }
    const effet = effetDeLEcriture(e)
    if (e.compte.startsWith('7')) recettesEcrites += effet
    else depensesEcrites -= effet
    const g = groupe(cle, reference, null)
    g.ecritures.set(e.compte, (g.ecritures.get(e.compte) ?? 0) + effet)
    g.premiereEcriture ??= e
  }

  // Chaque sortie de l'exercice, et chaque sortie qu'une écriture de l'exercice désigne : ce que son écriture porte en plus de la
  // 2035 cet exercice — rien pour une sortie d'un autre exercice, dont l'écriture n'a rien à faire ici.
  if (lues) {
    for (const s of lues.sorties) {
      if (anneeDe(s.date_sortie) === annee) groupe(`sortie:${s.id}`, { type: 'sortie', id: s.id }, null)
    }
    for (const g of groupes.values()) {
      if (g.reference.type !== 'sortie') continue
      const s = sortieParId.get(g.reference.id)
      if (s === undefined) { g.attenduDeLaSortie = null; continue }
      const bien = lues.immobilisations.find((i) => i.id === s.immobilisation_id) ?? null
      g.sortie = s
      g.bienDeLaSortie = bien
      g.attenduDeLaSortie = anneeDe(s.date_sortie) !== annee ? new Map()
        : bien === null ? null : horsDesLignesDeLaSortie(s, bien, ouverture, lues.frontiere, lues.comptes)
    }
  }
  const produits = lues?.comptes.produits ?? null
  // LE PRIX DE CESSION ENCAISSÉ (CONC-SORTIE-Q1 (A)) : le classement que la 2035 porte, par mouvement — accepté, ce que chaque compte
  // doit porter en plus de la 2035 ; au-delà du total, les mouvements dont l'écart se nomme ainsi.
  // Toutes sources (CONC-SORTIE-Q3) : la clé est `type:id`, un mouvement, une opération de caisse ou une pièce de vente.
  const prixDeCession = declaration.prixDeCessionEncaisses ?? null
  const prixAcceptes = new Map<string, Map<string, number>>()
  const prixAuDela = new Set<string>()
  const porter = (cle: string, compte: string | null, centimes: number) => {
    if (prixDeCession?.etat === 'au_dela') { prixAuDela.add(cle); return }
    const parCompte = prixAcceptes.get(cle) ?? new Map<string, number>()
    if (compte !== null) parCompte.set(compte, (parCompte.get(compte) ?? 0) + centimes)
    prixAcceptes.set(cle, parCompte)
  }
  for (const p of prixDeCession?.parts ?? []) porter(`mouvement:${p.ligne.id}`, p.compte, Math.round(p.montantPoste * 100))
  for (const r of prixDeCession?.recettesDeCaisse ?? []) porter(`caisse:${r.operationId}`, r.compte, r.htCentimes)
  for (const x of prixDeCession?.pieces ?? []) porter(`piece:${x.piece.id}`, prixDeCession!.compte, x.centimes)

  const exclusions = declaration.exclusions
  const piecesSansDate = new Set(exclusions.sansDate.map((p) => p.id))
  const piecesSansPoste = new Set(exclusions.sansPoste.map((p) => p.id))
  const piecesSansMontant = new Set(exclusions.sansMontant.map((p) => p.id))
  // Les pièces que la 2035 compte à leur facture faute d'AUCUN paiement (DEMO2-Q4) : « Générer » n'en écrit rien.
  const piecesSansAucunPaiement = new Set(declaration.sansPaiementConnu.filter((s) => s.aucunPaiement).map((s) => s.piece.id))
  const mouvementsSansPoste = new Set(exclusions.mouvementsSansPoste.map((p) => p.ligne.id))
  const mouvementsHorsResultat = new Set(exclusions.mouvementsHorsResultat.map((p) => p.ligne.id))
  const fraisSansPoste = new Set(exclusions.fraisSansPoste.map((f) => f.frais.ligneBancaireId))
  const recettesDeCaisseSansPoste = new Set(exclusions.recettesDeCaisseSansPoste.map((r) => r.operationId))

  const ecarts: EcartDeSource[] = []
  const ecartsDeclares: EcartDeSource[] = []
  const sortiesDitesAPart: SortieDiteAPart[] = []
  const prixDitsAPart: PrixDitAPart[] = []
  for (const [cle, g] of groupes) {
    const declare = new Map([...g.declaration].filter(([, v]) => v !== 0))
    const ecrit = new Map([...g.ecritures].filter(([, v]) => v !== 0))
    const comptes = new Set<string | null>([...declare.keys(), ...ecrit.keys()])
    // UNE SORTIE : compte par compte, la dotation que la 2035 compte et ce que la composition porte en plus font ce qui est écrit.
    if (g.reference.type === 'sortie') {
      const attendu = g.attenduDeLaSortie ?? null
      const totalEcrit = [...ecrit.values()].reduce((t, v) => t + v, 0)
      const attenduTotal = [...(attendu ?? new Map<string, number>()).values()].reduce((t, v) => t + v, 0)
      const ajour = attendu !== null && [...new Set<string | null>([...comptes, ...attendu.keys()])]
        .every((compte) => compte !== null && (declare.get(compte) ?? 0) + (attendu.get(compte) ?? 0) === (ecrit.get(compte) ?? 0))
      if (ajour) {
        if (g.sortie && attendu.size > 0) {
          sortiesDitesAPart.push({ cle, sortieId: g.sortie.id, ...identiteDeLaSortie(g.sortie, g.bienDeLaSortie ?? null), effet: attenduTotal / 100 })
        }
        continue
      }
      const totalDeclare = [...declare.values()].reduce((t, v) => t + v, 0)
      const autresExercices = [...(exercicesParCle.get(cle) ?? [])].sort((a, b) => a - b)
      const motif: MotifEcart = attendu === null ? 'sortie_refusee'
        : ecrit.size === 0 && autresExercices.length === 0 ? 'sortie_a_ecrire' : 'sortie_a_reecrire'
      ecarts.push({
        cle, source: g.source, reference: g.reference,
        ...(g.sortie ? identiteDeLaSortie(g.sortie, g.bienDeLaSortie ?? null)
          : { libelle: g.premiereEcriture?.libelle ?? '', date: g.premiereEcriture?.date ?? null }),
        // La 2035 attend, en effet sur le résultat des écritures, sa dotation et ce que la composition porte en plus.
        declaration: (totalDeclare + attenduTotal) / 100, ecritures: totalEcrit / 100,
        comptesDeclaration: [...new Set([...declare.keys(), ...(attendu?.keys() ?? [])])], comptesEcritures: [...ecrit.keys()],
        autresExercices, motif,
      })
      continue
    }
    // LE PRIX D'UNE CESSION COMPTÉ EN RECETTE : écrit au 757, la 2035 le compte aussi dans la plus-value de la sortie.
    if (produits !== null && declare.has(produits)) {
      const totalDeclare = [...declare.values()].reduce((t, v) => t + v, 0)
      const totalEcrit = [...ecrit.values()].reduce((t, v) => t + v, 0)
      ecarts.push({
        cle, source: g.source, reference: g.reference,
        ...(g.source ? libelleDeSource(g.source) : { libelle: g.premiereEcriture?.libelle ?? '', date: g.premiereEcriture?.date ?? null }),
        declaration: totalDeclare / 100, ecritures: totalEcrit / 100,
        comptesDeclaration: [...declare.keys()], comptesEcritures: [...ecrit.keys()],
        autresExercices: [], motif: 'prix_de_cession_en_recette',
      })
      continue
    }
    // LE PRIX D'UNE CESSION, ACCEPTÉ : compte par compte, ce que la 2035 compte et le prix font exactement ce qui est écrit. Dit à
    // part, jamais un écart ; une écriture qui dit autre chose reste un écart, de son motif.
    const typeDuPrix = typeDeSourceDuPrix(g.reference.type)
    const prixDuMouvement = typeDuPrix !== null ? prixAcceptes.get(`${typeDuPrix}:${g.reference.id}`) : undefined
    if (prixDuMouvement !== undefined && typeDuPrix !== null) {
      const aJour = [...new Set<string | null>([...comptes, ...prixDuMouvement.keys()])]
        .every((compte) => compte !== null && (declare.get(compte) ?? 0) + (prixDuMouvement.get(compte) ?? 0) === (ecrit.get(compte) ?? 0))
      if (aJour) {
        const effet = [...prixDuMouvement.values()].reduce((t, v) => t + v, 0)
        if (effet !== 0) {
          prixDitsAPart.push({
            cle, type: typeDuPrix, id: g.reference.id, libelle: g.premiereEcriture?.libelle ?? '', date: g.premiereEcriture?.date ?? '', effet: effet / 100,
          })
        }
        continue
      }
    }
    const concorde = [...comptes].every((compte) => (declare.get(compte) ?? 0) === (compte === null ? 0 : ecrit.get(compte) ?? 0))
    if (concorde) continue
    // UN ÉCART DÉCLARÉ : compte par compte, ce que la 2035 compte et ce que l'expert a mis hors d'elle font exactement ce qui
    // est écrit. Une écriture libre dont les lignes ne disent pas cela (une ligne qui manque, un autre montant) reste un écart.
    const hors = new Map([...g.horsDeLa2035].filter(([, v]) => v !== 0))
    const declareEtHors = [...new Set<string | null>([...comptes, ...hors.keys()])]
      .every((compte) => (declare.get(compte) ?? 0) + (compte === null ? 0 : hors.get(compte) ?? 0)
        === (compte === null ? 0 : ecrit.get(compte) ?? 0))
    if (hors.size > 0 && declareEtHors && g.source) {
      const totalDeclare = [...declare.values()].reduce((s, v) => s + v, 0)
      const totalEcrit = [...ecrit.values()].reduce((s, v) => s + v, 0)
      ecartsDeclares.push({
        cle, source: g.source, reference: g.reference, ...libelleDeSource(g.source),
        declaration: totalDeclare / 100, ecritures: totalEcrit / 100,
        comptesDeclaration: [...declare.keys()], comptesEcritures: [...ecrit.keys()],
        autresExercices: [], motif: 'ecriture_libre_hors_2035',
      })
      continue
    }

    const totalDeclare = [...declare.values()].reduce((s, v) => s + v, 0)
    const totalEcrit = [...ecrit.values()].reduce((s, v) => s + v, 0)
    const autresExercices = [...(exercicesParCle.get(cle) ?? [])].sort((a, b) => a - b)
    // L'écriture d'hier d'une pièce partagée : compte par compte, ce que la 2035 compte et sa part personnelle font ce qui est écrit.
    const partHors = partsPersonnelles.get(cle)
    const ecritureDHier = partHors !== undefined && [...new Set<string | null>([...comptes, ...partHors.keys()])]
      .every((compte) => (declare.get(compte) ?? 0) + (compte === null ? 0 : partHors.get(compte) ?? 0)
        === (compte === null ? 0 : ecrit.get(compte) ?? 0))
    const motif = ecritureDHier ? 'part_personnelle_a_regenerer' : motifDeLEcart({
      g, cle, declare, ecrit, totalDeclare, totalEcrit, autresExercices,
      contexte, piecesSansDate, piecesSansPoste, piecesSansMontant, mouvementsSansPoste, mouvementsHorsResultat, fraisSansPoste,
      recettesDeCaisseSansPoste, piecesSansAucunPaiement, piecesPartNonPartagee, produits, prixAcceptes, prixAuDela,
      bienSorti: (id: string) => { const s = sortieParBien.get(id); return s !== undefined && s.date_sortie <= `${annee}-12-31` },
    })
    const identite = g.source ? libelleDeSource(g.source)
      : { libelle: g.premiereEcriture?.libelle ?? '', date: g.premiereEcriture?.date ?? null }
    ecarts.push({
      cle, source: g.source, reference: g.reference, ...identite,
      declaration: totalDeclare / 100, ecritures: totalEcrit / 100,
      comptesDeclaration: [...declare.keys()], comptesEcritures: [...ecrit.keys()],
      autresExercices, motif,
      ...(motif === 'prix_de_cession_au_dela' && prixDeCession !== null
        ? {
          prixDeCession: {
            encaisse: prixDeCession.encaisseCentimes / 100, totalDesPrix: prixDeCession.totalDesPrixCentimes / 100,
            ...(prixDeCession.resteDesAutresExercicesCentimes !== 0 ? { reste: prixDeCession.resteDesAutresExercicesCentimes / 100 } : {}),
            ...(prixDeCession.recettesDeCaisse.length + prixDeCession.pieces.length > 0 ? { autresSources: true as const } : {}),
          },
        }
        : {}),
    })
  }

  // Les plus gros écarts d'abord : c'est par eux qu'on commence.
  ecarts.sort((a, b) => Math.abs(b.declaration - b.ecritures) - Math.abs(a.declaration - a.ecritures) || a.cle.localeCompare(b.cle))
  ecartsDeclares.sort((a, b) => Math.abs(b.declaration - b.ecritures) - Math.abs(a.declaration - a.ecritures) || a.cle.localeCompare(b.cle))

  return {
    annee,
    anterieurALOuverture: false,
    declaration: totauxDeclaration,
    ecritures: { recettes: recettesEcrites / 100, depenses: depensesEcrites / 100, resultat: (recettesEcrites - depensesEcrites) / 100 },
    csgDeductible: centimesCsg / 100,
    ecarts,
    ...(horsDeLa2035 !== undefined ? { ecartsDeclares } : {}),
    ...(lues ? { sortiesDitesAPart: sortiesDitesAPart.sort((a, b) => a.date.localeCompare(b.date) || a.cle.localeCompare(b.cle)) } : {}),
    ...(prixDeCession?.etat === 'acceptes'
      ? { prixDitsAPart: prixDitsAPart.sort((a, b) => a.date.localeCompare(b.date) || a.cle.localeCompare(b.cle)) }
      : {}),
    concorde: ecarts.length === 0,
  }
}

// Une sortie se nomme par sa nature et son bien, sous son jour.
function identiteDeLaSortie(s: SortieEnBase, bien: { libelle: string } | null): { libelle: string; date: string } {
  return { libelle: `${LIBELLES_DES_SORTIES[s.nature]} — ${bien?.libelle ?? 'bien absent du registre'}`, date: s.date_sortie }
}

/**
 * Ce que les sorties dites à part font au résultat des écritures (conception 63) : leur nombre et la somme de leurs effets, en
 * euros (négatif : les écritures sont en dessous de la 2035). Nul quand la concordance n'en a pas.
 */
export function effetDesSortiesDitesAPart(c: Pick<Concordance2035, 'sortiesDitesAPart'>): { sorties: number; resultat: number } | null {
  const dites = c.sortiesDitesAPart ?? []
  if (dites.length === 0) return null
  return { sorties: dites.length, resultat: dites.reduce((t, s) => t + Math.round(s.effet * 100), 0) / 100 }
}

/**
 * Ce que les prix de cession rangés à part font au résultat des écritures (CONC-SORTIE-Q1 (A)) : leur nombre et la somme de leurs
 * effets, en euros (positif : les écritures sont au-dessus de la 2035). Nul quand la concordance n'en a pas.
 */
export function effetDesPrixDitsAPart(c: Pick<Concordance2035, 'prixDitsAPart'>): { mouvements: number; resultat: number } | null {
  const dits = c.prixDitsAPart ?? []
  if (dits.length === 0) return null
  return { mouvements: dits.length, resultat: dits.reduce((t, p) => t + Math.round(p.effet * 100), 0) / 100 }
}

/** Ce que la carte de la concordance dit sous les prix de cession rangés à part. */
export const PHRASE_DES_PRIX_DITS_A_PART =
  'Le prix d’une cession encaissé au relevé, rangé en « prix de cession encaissé » dans la limite des prix des cessions de l’exercice : la 2035 ne le compte ni en recette ni en exclusion, la plus ou moins-value de la sortie le porte (CB ou CK). Ce n’est pas un écart : il sépare les deux résultats par construction.'

/** La phrase selon les sources rangées à part : celle d'hier pour le relevé seul ; la caisse ou une pièce de vente nommées sinon (CONC-SORTIE-Q3). */
export function phraseDesPrixDitsAPart(c: Pick<Concordance2035, 'prixDitsAPart'>): string {
  if ((c.prixDitsAPart ?? []).every((p) => p.type === 'mouvement')) return PHRASE_DES_PRIX_DITS_A_PART
  return PHRASE_DES_PRIX_DITS_A_PART.replace('encaissé au relevé,', 'encaissé au relevé, en espèces ou par une pièce de vente,')
}

/**
 * Ce que les écarts déclarés font au résultat (EL-Q6 (A)) : le nombre d'écritures libres en cause — une écriture et son
 * extourne n'en font qu'une, et la concordance d'un exercice n'en voit qu'une des deux — et ce dont le résultat du FEC dépasse
 * celui de la 2035 par leur fait, en euros (négatif : il est en dessous). Nul quand la concordance n'en a pas.
 */
export function effetDesEcartsDeclares(c: Pick<Concordance2035, 'ecartsDeclares'>): { ecritures: number; resultat: number } | null {
  const declares = (c.ecartsDeclares ?? []).filter((e) => e.motif === 'ecriture_libre_hors_2035')
  if (declares.length === 0) return null
  const centimes = declares.reduce((s, e) => s + Math.round(e.ecritures * 100) - Math.round(e.declaration * 100), 0)
  return { ecritures: new Set(declares.map((e) => e.reference.id)).size, resultat: centimes / 100 }
}

function motifDeLEcart(x: {
  g: Groupe
  cle: string
  declare: ReadonlyMap<string | null, number>
  ecrit: ReadonlyMap<string, number>
  totalDeclare: number
  totalEcrit: number
  autresExercices: number[]
  contexte: ContexteDeLaConcordance
  piecesSansDate: ReadonlySet<string>
  piecesSansPoste: ReadonlySet<string>
  piecesSansMontant: ReadonlySet<string>
  mouvementsSansPoste: ReadonlySet<string>
  mouvementsHorsResultat: ReadonlySet<string>
  fraisSansPoste: ReadonlySet<string>
  recettesDeCaisseSansPoste: ReadonlySet<string>
  piecesSansAucunPaiement: ReadonlySet<string>
  piecesPartNonPartagee: ReadonlySet<string>
  // Le compte du plan où s'écrit le prix d'une cession (757) ; nul, les sorties absentes ou le plan sans lui.
  produits: string | null
  // Les sources (`type:id`) dont le prix de cession est accepté par le classement de l'exercice, et celles qu'il ne couvre plus.
  prixAcceptes: ReadonlyMap<string, unknown>
  prixAuDela: ReadonlySet<string>
  // Vrai pour un bien sorti du registre au plus tard le 31 décembre de l'exercice.
  bienSorti: (id: string) => boolean
}): MotifEcart {
  const { g, declare, ecrit } = x
  // UNE DOTATION D'UN BIEN SORTI, que la 2035 ne compte plus : l'écriture de la sortie porte la dotation jusqu'à la veille.
  if (g.reference.type === 'bien' && declare.size === 0 && x.bienSorti(g.reference.id)) return 'dotation_apres_la_sortie'
  // LE PRIX D'UNE CESSION ENCAISSÉ AU RELEVÉ, au 757, que la 2035 ne compte pas : il est dans la plus ou moins-value.
  // Accepté par le classement de l'exercice, une écriture qui ne porte pas ce qu'il dit n'est pas « le prix » : son motif est le sien.
  // Toutes sources (CONC-SORTIE-Q3) : un mouvement, une recette de caisse ou une pièce de vente, avant leurs motifs à eux.
  const typeDuPrix = typeDeSourceDuPrix(g.reference.type)
  if (typeDuPrix !== null && declare.size === 0 && x.produits !== null && ecrit.size > 0
    && [...ecrit.keys()].every((c) => c === x.produits) && !x.prixAcceptes.has(`${typeDuPrix}:${g.reference.id}`)) {
    return x.prixAuDela.has(`${typeDuPrix}:${g.reference.id}`) ? 'prix_de_cession_au_dela' : 'prix_de_cession_encaisse'
  }
  // UNE RECETTE DE CAISSE, avant les motifs d'une pièce : son écriture ne se régénère pas, elle s'écrit avec l'opération.
  // Écrite et sans poste dans la 2035 : c'est la catégorie qui se règle, comme pour un mouvement. Sinon, à reprendre.
  if (g.source?.type === 'caisse' || g.reference.type === 'caisse') {
    if (declare.size === 0 && x.recettesDeCaisseSansPoste.has(g.reference.id)) return 'sans_poste'
    return 'caisse_a_reprendre'
  }
  // UNE PIÈCE DONT LA PART PERSONNELLE NE SE PARTAGE PAS : la 2035 ne la compte pas (`partsNonPartagees`), son écriture si.
  if (g.reference.type === 'piece' && declare.size === 0 && x.piecesPartNonPartagee.has(g.reference.id)) return 'part_personnelle_non_partagee'
  // UNE VENTE FACTURÉE, avant tout autre motif : ses gestes sont ceux de la section « Ventes facturées », jamais
  // « régénérer » une pièce ni régler une catégorie. La 2035 compte la part et rien ne la porte dans l'exercice : à
  // écrire ; elle ne la compte pas et une écriture la porte : à retirer ; les deux, autrement : à réécrire.
  if (g.source?.type === 'encaissement' || g.reference.type === 'encaissement' || g.reference.type === 'facture') {
    if (declare.size === 0) return 'vente_facturee_a_retirer'
    return ecrit.size === 0 ? 'vente_facturee_non_ecrite' : 'vente_facturee_a_reecrire'
  }
  // LES FRAIS D'UN MOUVEMENT D'ENCAISSEMENTS (VF4C3-Q1) : la 2035 les compte, ou une écriture les porte sur un mouvement
  // que ses encaissements classent. Sans poste, la 2035 ne les range nulle part : c'est la catégorie qui se règle. Sinon,
  // les gestes de la section « Ventes facturées », comme pour une part.
  const duMouvementDesVentes = g.source?.type === 'frais_d_encaissements'
    || (g.reference.type === 'mouvement' && (x.contexte.mouvementsDesVentesFacturees.has(g.reference.id) || x.fraisSansPoste.has(g.reference.id)))
  if (duMouvementDesVentes) {
    if (declare.size === 0) return x.fraisSansPoste.has(g.reference.id) ? 'frais_sans_poste' : 'vente_facturee_a_retirer'
    return ecrit.size === 0 ? 'vente_facturee_non_ecrite' : 'vente_facturee_a_reecrire'
  }
  // Une catégorie sans compte : rien ne peut l'écrire — ni maintenant, ni réécrire une écriture restée sur
  // l'ancien compte.
  if (declare.has(null)) return 'sans_compte'
  if (declare.size > 0 && ecrit.size === 0) {
    // Une échéance que rien ne date : sans paiement, ou avec un paiement qui ne s'écrit pas. Payée depuis le compte
    // personnel et sans écriture, elle n'est pas « sans paiement » : son écriture manque (`sans_ecriture`).
    if (g.source?.type === 'cotisation' && !g.source.ligne && !g.source.paiementPersonnel) {
      if (!g.source.refus) return 'echeance_sans_paiement'
      return g.source.cotisation.paiement_personnel_le ? 'paiement_personnel_refuse' : 'rapprochement_refuse'
    }
    if (g.source?.type === 'bien' && !g.source.immobilisation.nature_id) return 'bien_sans_nature'
    // Une pièce qu'aucun paiement ne règle et qu'aucune écriture ne porte, dans aucun exercice (DEMO2-Q4) : « Générer » n'en
    // écrit rien avant son paiement — la dire « à écrire » enverrait au bouton pour rien. Écrite dans un autre exercice (sa
    // charge seule, d'avant DEMO2-Q4), c'est cette écriture qui se dit : « rien ne s'écrit pour elle » serait faux.
    if (g.source?.type === 'piece' && x.piecesSansAucunPaiement.has(g.source.id) && x.autresExercices.length === 0) {
      return 'piece_sans_paiement'
    }
    return x.autresExercices.length > 0 ? 'ecriture_autre_exercice' : 'sans_ecriture'
  }
  if (declare.size === 0) {
    const { type, id } = g.reference
    if (type === 'ecriture') return 'sans_justificatif'
    if (type === 'piece') {
      if (!x.contexte.piecesValidees.has(id)) return 'piece_non_validee'
      if (x.contexte.piecesImmobilisees.has(id)) return 'piece_immobilisee'
      if (x.piecesSansPoste.has(id)) return 'sans_poste'
      if (x.piecesSansMontant.has(id)) return 'sans_montant'
      if (x.piecesSansDate.has(id)) return 'piece_sans_date'
      return 'compte_autre_exercice'
    }
    if (type === 'mouvement') {
      if (x.mouvementsHorsResultat.has(id)) return 'hors_resultat'
      if (x.mouvementsSansPoste.has(id)) return 'sans_poste'
    }
    return 'non_comptee'
  }
  // Une pièce dont une part n'a pas de date : l'écriture la porte au dépôt, la 2035 nulle part — régénérer
  // n'y changerait rien.
  if (g.reference.type === 'piece' && x.piecesSansDate.has(g.reference.id)) return 'piece_sans_date'
  return x.totalDeclare === x.totalEcrit ? 'compte_different' : 'montant_different'
}

// Le nom court d'un motif, pour le décompte que l'écran fait avant la liste.
export const LIBELLES_MOTIFS: Readonly<Record<MotifEcart, string>> = {
  sans_ecriture: 'sans écriture',
  ecriture_autre_exercice: 'écrite dans un autre exercice',
  sans_compte: 'catégorie sans compte',
  piece_sans_paiement: 'pièce qui attend son paiement',
  echeance_sans_paiement: 'échéance sans prélèvement rapproché',
  rapprochement_refuse: 'rapprochement qui ne s’écrit pas',
  paiement_personnel_refuse: 'paiement personnel qui ne s’écrit pas',
  bien_sans_nature: 'bien sans nature',
  vente_facturee_non_ecrite: 'vente facturée à écrire',
  vente_facturee_a_reecrire: 'vente facturée à réécrire',
  vente_facturee_a_retirer: 'écriture d’une vente facturée à retirer',
  frais_sans_poste: 'frais d’encaissements sans poste',
  caisse_a_reprendre: 'recette de caisse à reprendre',
  ecriture_libre_hors_2035: 'écriture libre hors de la 2035',
  part_personnelle_a_regenerer: 'part personnelle à régénérer',
  part_personnelle_non_partagee: 'part personnelle qui ne se partage pas',
  sortie_a_ecrire: 'sortie d’un bien à écrire',
  sortie_a_reecrire: 'sortie d’un bien à réécrire',
  sortie_refusee: 'sortie d’un bien qui ne s’écrit pas',
  dotation_apres_la_sortie: 'dotation d’un bien sorti',
  prix_de_cession_encaisse: 'prix de cession encaissé sans sortie de l’exercice',
  prix_de_cession_au_dela: 'prix de cession encaissé au-delà des prix de l’exercice',
  prix_de_cession_en_recette: 'prix de cession compté en recette',
  montant_different: 'montant différent',
  compte_different: 'compte différent',
  piece_non_validee: 'pièce non validée',
  piece_immobilisee: 'facture d’un bien du registre',
  piece_sans_date: 'pièce sans date',
  sans_poste: 'catégorie sans poste',
  sans_montant: 'pièce sans montant',
  hors_resultat: 'compte hors résultat',
  compte_autre_exercice: 'comptée dans un autre exercice',
  non_comptee: 'que la 2035 ne compte pas',
  sans_justificatif: 'écriture sans justificatif',
}

// Le même nom, accordé à son nombre (`accorderLeGroupe`, lib/pluriel.ts) : le décompte disait « 4 recette de caisse à reprendre »,
// « 2 pièce qui attend son paiement » (banc du 24/12/2026). Au singulier, chaque gabarit redit `LIBELLES_MOTIFS` (concordance2035.test.ts).
export const GABARITS_DES_MOTIFS: Readonly<Record<MotifEcart, string>> = {
  sans_ecriture: 'sans écriture',
  ecriture_autre_exercice: 'écrite[s] dans un autre exercice',
  sans_compte: 'catégorie[s] sans compte',
  piece_sans_paiement: 'pièce[s] qui [attend son|attendent leur] paiement',
  echeance_sans_paiement: 'échéance[s] sans prélèvement rapproché',
  rapprochement_refuse: 'rapprochement[s] qui ne [s’écrit|s’écrivent] pas',
  paiement_personnel_refuse: 'paiement[s] personnel[s] qui ne [s’écrit|s’écrivent] pas',
  bien_sans_nature: 'bien[s] sans nature',
  vente_facturee_non_ecrite: 'vente[s] facturée[s] à écrire',
  vente_facturee_a_reecrire: 'vente[s] facturée[s] à réécrire',
  vente_facturee_a_retirer: '[écriture d’une vente facturée|écritures de ventes facturées] à retirer',
  frais_sans_poste: 'frais d’encaissements sans poste',
  caisse_a_reprendre: 'recette[s] de caisse à reprendre',
  ecriture_libre_hors_2035: 'écriture[s] libre[s] hors de la 2035',
  part_personnelle_a_regenerer: 'part[s] personnelle[s] à régénérer',
  part_personnelle_non_partagee: 'part[s] personnelle[s] qui ne se [partage|partagent] pas',
  sortie_a_ecrire: '[sortie d’un bien|sorties de biens] à écrire',
  sortie_a_reecrire: '[sortie d’un bien|sorties de biens] à réécrire',
  sortie_refusee: '[sortie d’un bien|sorties de biens] qui ne [s’écrit|s’écrivent] pas',
  dotation_apres_la_sortie: '[dotation d’un bien sorti|dotations de biens sortis]',
  prix_de_cession_encaisse: 'prix de cession encaissé[s] sans sortie de l’exercice',
  prix_de_cession_au_dela: 'prix de cession encaissé[s] au-delà des prix de l’exercice',
  prix_de_cession_en_recette: 'prix de cession compté[s] en recette',
  montant_different: 'montant[s] différent[s]',
  compte_different: 'compte[s] différent[s]',
  piece_non_validee: 'pièce[s] non validée[s]',
  piece_immobilisee: '[facture d’un bien|factures de biens] du registre',
  piece_sans_date: 'pièce[s] sans date',
  sans_poste: 'catégorie[s] sans poste',
  sans_montant: 'pièce[s] sans montant',
  hors_resultat: 'compte[s] hors résultat',
  compte_autre_exercice: 'comptée[s] dans un autre exercice',
  non_comptee: 'que la 2035 ne compte pas',
  sans_justificatif: 'écriture[s] sans justificatif',
}

// La phrase d'un écart, telle que l'écran la dit : ce qui diffère, et ce qui le corrige.
export function phraseDeLEcart(e: EcartDeSource): string {
  const comptes = (cs: readonly (string | null)[]) => cs.map((c) => c ?? 'aucun compte').join(', ')
  switch (e.motif) {
    case 'sans_ecriture':
      return `La 2035 la compte (${formatMoney(Math.abs(e.declaration))}), aucune écriture ne la porte : à écrire.`
    case 'ecriture_autre_exercice':
      return `Son écriture est datée de ${e.autresExercices.join(', ')}, la 2035 la compte cet exercice : à régénérer.`
    case 'sans_compte':
      return e.comptesEcritures.length > 0
        ? `Sa catégorie n’a plus de compte comptable : son écriture est restée au ${comptes(e.comptesEcritures)}, et rien ne peut la réécrire tant qu’elle n’en a pas.`
        : 'Sa catégorie n’a pas de compte comptable : la 2035 la compte, rien ne peut l’écrire.'
    case 'piece_sans_paiement':
      return `La 2035 la compte à la date de sa facture (${formatMoney(Math.abs(e.declaration))}) faute de paiement connu : rien ne s’écrit pour elle avant son paiement, à rapprocher dans Banque ou à régler par la caisse.`
    case 'echeance_sans_paiement':
      return 'Comptée à son échéance faute de prélèvement rapproché : aucune écriture ne la porte tant que son paiement n’est pas rapproché.'
    case 'bien_sans_nature':
      return 'Sans nature, son compte d’amortissement n’est pas connu : rien ne peut écrire sa dotation. Choisir sa nature, puis l’écrire.'
    case 'rapprochement_refuse':
      return `Son rapprochement ne s’écrit pas, elle reste comptée à son échéance. ${e.source?.type === 'cotisation' ? e.source.refus : ''}`.trim()
    case 'paiement_personnel_refuse':
      return `Son paiement depuis le compte personnel ne s’écrit pas, elle reste comptée à son échéance. ${e.source?.type === 'cotisation' ? e.source.refus : ''}`.trim()
    case 'vente_facturee_non_ecrite':
      if (e.reference.type === 'mouvement') {
        return `La 2035 compte les frais que la banque a retenus sur ce mouvement d’encaissements (${formatMoney(Math.abs(e.declaration))}), aucune écriture de l’exercice ne les porte : à écrire depuis la section « Ventes facturées », qui dit aussi ce qui l’en empêcherait.`
      }
      return `La 2035 compte cet encaissement d’une facture (${formatMoney(Math.abs(e.declaration))}), aucune écriture de l’exercice ne le porte : à écrire depuis la section « Ventes facturées », qui dit aussi ce qui l’en empêcherait (un compte à choisir, un mouvement à classer).`
    case 'vente_facturee_a_reecrire':
      if (e.reference.type === 'mouvement') {
        return `Son écriture porte ${formatMoney(Math.abs(e.ecritures))} de frais au ${e.comptesEcritures.join(', ')}, la 2035 ${formatMoney(Math.abs(e.declaration))} au ${comptes(e.comptesDeclaration)} : elle n’est plus celle que le mouvement commande, à réécrire depuis la section « Ventes facturées ».`
      }
      return `Son écriture porte ${formatMoney(Math.abs(e.ecritures))} au ${e.comptesEcritures.join(', ')}, la 2035 ${formatMoney(Math.abs(e.declaration))} au ${comptes(e.comptesDeclaration)} : elle n’est plus celle que l’encaissement commande, à réécrire depuis la section « Ventes facturées ».`
    case 'vente_facturee_a_retirer':
      if (e.reference.type === 'mouvement') {
        return `Son écriture porte ${formatMoney(Math.abs(e.ecritures))} de frais au ${e.comptesEcritures.join(', ')}, que la 2035 ne compte pas dans cet exercice : la composition de ce mouvement ne les écrit plus — à réécrire ou à retirer depuis la section « Ventes facturées », selon ce qu’elle en dit.`
      }
      return 'Écriture d’une vente facturée que la 2035 ne compte pas dans cet exercice (un encaissement retiré, une facture que le calcul écarte) : à retirer depuis la section « Ventes facturées ».'
    case 'frais_sans_poste':
      return `Les frais que la banque a retenus sur ce mouvement d’encaissements (${formatMoney(Math.abs(e.ecritures))} au ${e.comptesEcritures.join(', ')}) : l’écriture les porte, la 2035 les compte sous le poste de la catégorie « Frais bancaires », qui n’en a pas — ou que le dossier n’a pas. Ils n’entrent dans aucune ligne tant que ce poste manque.`
    case 'caisse_a_reprendre':
      if (e.ecritures === 0) {
        return `La 2035 compte cette recette de caisse (${formatMoney(Math.abs(e.declaration))}), aucune écriture de l’exercice ne la porte : son écriture s’écrit avec l’opération — retirez l’opération et saisissez-la de nouveau.`
      }
      if (e.declaration === 0) {
        return `Son écriture porte ${formatMoney(Math.abs(e.ecritures))} au ${e.comptesEcritures.join(', ')}, que la 2035 ne compte pas : sa catégorie n’est plus une catégorie de produit. Retirez l’opération et saisissez-la de nouveau sous une catégorie de produit.`
      }
      return `Son écriture porte ${formatMoney(Math.abs(e.ecritures))} au ${e.comptesEcritures.join(', ')}, la 2035 ${formatMoney(Math.abs(e.declaration))} au ${comptes(e.comptesDeclaration)} : elle n’est plus celle de l’opération (une catégorie ou un statut de TVA changé depuis la saisie) — retirez l’opération et saisissez-la de nouveau.`
    case 'ecriture_libre_hors_2035':
      return `L’expert-comptable a mis cette écriture hors de la 2035 : elle porte ${formatMoney(Math.abs(e.ecritures - e.declaration))} au ${e.comptesEcritures.join(', ')} que la 2035 ne compte pas. Un écart déclaré, qui ne retient pas la validation.`
    case 'part_personnelle_a_regenerer':
      return `La part personnelle de la pièce n’est pas une charge : la 2035 compte ${formatMoney(Math.abs(e.declaration))}, son écriture ${formatMoney(Math.abs(e.ecritures))} au ${e.comptesEcritures.join(', ')}, composée avant la part. À régénérer : la part ira au compte de l’exploitant.`
    case 'part_personnelle_non_partagee':
      return `Son écriture porte ${formatMoney(Math.abs(e.ecritures))} au ${e.comptesEcritures.join(', ')}, que la 2035 ne compte pas : la part personnelle de la pièce ne se partage pas (son hors taxe et sa TVA ne font pas son TTC). Corrigez les montants de la pièce.`
    case 'sortie_a_ecrire':
      return `La 2035 compte la sortie de ce bien (${formatMoney(Math.abs(e.declaration))} au résultat : la dotation jusqu’à la veille, et la valeur nette ou le prix que l’écriture porte au ${e.comptesDeclaration.join(', ')}), aucune écriture de l’exercice ne la porte : « Écrire la sortie » dans sa fiche — une sortie à venir s’écrit le jour venu.`
    case 'sortie_a_reecrire':
      return `L’écriture de la sortie porte ${formatMoney(Math.abs(e.ecritures))} au ${e.comptesEcritures.join(', ') || 'aucun compte de résultat'}, la 2035 et la composition ${formatMoney(Math.abs(e.declaration))} au ${comptes(e.comptesDeclaration)} : le bien, la sortie ou le plan ont changé depuis — « Réécrire la sortie » dans sa fiche.`
    case 'sortie_refusee':
      return 'L’écriture de cette sortie ne se compose pas (sa fiche dit pourquoi : la nature du bien, un cumul repris, un compte du plan) : la 2035 la compte, rien ne la porte au FEC tant que ce n’est pas réglé.'
    case 'dotation_apres_la_sortie':
      return `Une dotation du 31 décembre de ce bien (${formatMoney(Math.abs(e.ecritures))}), que la 2035 ne compte plus : il est sorti du registre, l’écriture de la sortie porte la dotation de son année jusqu’à la veille, et aucune ne court après. À retirer.`
    case 'prix_de_cession_encaisse':
      return `Le prix d’une cession encaissé ${parQuoi(e)} (${formatMoney(Math.abs(e.ecritures))} au ${e.comptesEcritures.join(', ')}) : la 2035 ne le compte pas en recette, il est dans la plus ou moins-value de la sortie (CB ou CK). Il ne se range en « prix de cession encaissé » que dans la limite des prix des cessions et des mises au rebut de l’exercice et du reste non encaissé de ceux des autres exercices, et aucun ne reste — une sortie qui manque au registre : il retient la validation, comme une catégorie sans poste.`
    case 'prix_de_cession_au_dela': {
      const p = e.prixDeCession
      // CONC-SORTIE-Q2 : la limite ajoute les prix d'autres exercices pas encore encaissés ; sans eux, la phrase d'hier.
      const pour = p === undefined ? '' : `${formatMoney(p.totalDesPrix)} de prix des cessions et des mises au rebut de l’exercice`
        + (p.reste === undefined ? '' : ` et ${formatMoney(p.reste)} de prix d’autres exercices pas encore encaissés`)
      const limite = p === undefined ? 0 : Math.round(p.totalDesPrix * 100) + Math.round((p.reste ?? 0) * 100)
      const ecart = p === undefined ? '' : p.encaisse < 0
        ? ` Les ${lesSources(e)} classés au ${e.comptesEcritures.join(', ')} sans poste font un net de ${formatMoney(p.encaisse)} pour ${pour}.`
        : ` Les ${lesSources(e)} classés au ${e.comptesEcritures.join(', ')} sans poste font ${formatMoney(p.encaisse)} pour ${pour} : ${formatMoney((Math.round(p.encaisse * 100) - limite) / 100)} de trop.`
      return `Le prix d’une cession encaissé ${parQuoi(e)} (${formatMoney(Math.abs(e.ecritures))} au ${e.comptesEcritures.join(', ')}) ne se range en « prix de cession encaissé » que dans la limite des prix des cessions de l’exercice.${ecart} Tant que le registre ou le classement n’est pas corrigé — le prix d’une sortie qui manque, ou ${lesSources(e) === 'mouvements' ? 'un crédit' : 'un encaissement'} qui n’est pas un prix de cession —, il retient la validation, comme une catégorie sans poste.`
    }
    case 'prix_de_cession_en_recette':
      return `Le prix d’une cession, écrit au ${comptes(e.comptesDeclaration)}, compte en recette dans la 2035 (${formatMoney(Math.abs(e.declaration))}) alors qu’il est déjà dans la plus ou moins-value de la sortie (CB ou CK) : deux fois. Sa catégorie ne doit pas porter de poste de recette.`
    case 'montant_different':
      return `L’écriture porte ${formatMoney(Math.abs(e.ecritures))}, la 2035 ${formatMoney(Math.abs(e.declaration))} : à régénérer ou à réécrire.`
    case 'compte_different':
      return `L’écriture est au ${e.comptesEcritures.join(', ')}, la 2035 l’attend au ${e.comptesDeclaration.join(', ')} : à régénérer ou à réécrire.`
    case 'piece_non_validee':
      return 'Écriture d’une pièce qui n’est pas validée : la 2035 ne la compte pas.'
    case 'piece_immobilisee':
      return 'Écriture en charge de la facture d’un bien du registre : la 2035 compte le bien par sa dotation. À retirer ou à régénérer sur le compte du bien.'
    case 'piece_sans_date':
      return 'Pièce sans date : son écriture est datée du dépôt, la 2035 ne la compte dans aucun exercice.'
    case 'sans_poste':
      return 'Sa catégorie n’a pas de poste 2035 : l’écriture existe, la 2035 ne la compte pas.'
    case 'sans_montant':
      return 'Pièce sans montant lisible : la 2035 ne la compte pas, son écriture si.'
    case 'hors_resultat':
      return 'Le compte de sa catégorie n’est plus un compte de résultat : à réaffecter.'
    case 'compte_autre_exercice':
      return 'La 2035 la compte dans un autre exercice, au paiement : son écriture est à régénérer.'
    case 'non_comptee':
      return 'La 2035 ne la compte pas dans cet exercice : son écriture ne suit plus sa source.'
    case 'sans_justificatif':
      return 'Écriture sans pièce, sans mouvement, sans bien ni véhicule : la 2035 ne peut pas la compter.'
  }
}

// OÙ AGIR, par l'onglet qui porte le geste : générer ou régénérer une pièce (Écritures), écrire une dotation
// (Immobilisations), un forfait (la carte Véhicules d'Informations du dossier) ou une échéance (Cotisations),
// rapprocher un prélèvement ou réaffecter un mouvement (Banque), compléter un poste (Clôture), retrouver la
// liquidation d'une déclaration (TVA). Un mouvement affecté ou ventilé se réaffecte ou se réécrit dans Écritures.
// Un paiement depuis le compte personnel qui ne s'écrit pas se reprend dans Cotisations.
export function ouAgir(e: EcartDeSource): string {
  if (e.motif === 'sans_poste') return 'Clôture — Postes manquants'
  if (e.motif === 'sans_compte') return 'Écritures — Comptes manquants'
  // Une pièce qui attend son paiement : il se rapproche dans Banque (ou se règle par la caisse), et l'écriture suit.
  if (e.motif === 'piece_sans_paiement') return 'Banque'
  // Les écritures d'une vente facturée se passent, se réécrivent et se retirent dans leur section de l'onglet Écritures.
  if (e.motif === 'vente_facturee_non_ecrite' || e.motif === 'vente_facturee_a_reecrire' || e.motif === 'vente_facturee_a_retirer') {
    return 'Écritures — Ventes facturées'
  }
  // Des frais sans poste : c'est la catégorie « Frais bancaires » qui se règle, là où Clôture dit les postes manquants (une
  // catégorie commune à tous les cabinets ne se règle que par l'administrateur de l'application, et la carte le dit).
  if (e.motif === 'frais_sans_poste') return 'Clôture — Postes manquants'
  // Une recette de caisse se retire et se saisit de nouveau là où la caisse se tient.
  if (e.motif === 'caisse_a_reprendre') return 'Caisse'
  // Une écriture libre se reprend là où l'expert-comptable la saisit (la section de l'onglet Écritures, EL5).
  // La part personnelle d'une pièce qui ne se partage pas se règle dans sa fiche (conception 64), ses montants aussi ; l'écriture
  // composée avant la part se régénère dans Écritures (la règle de toute pièce, plus bas).
  if (e.motif === 'part_personnelle_non_partagee') return 'Justificatifs — fiche de la pièce'
  // Une pièce sans date ne se corrige pas en régénérant (concordance#1) : sa date se saisit dans sa fiche.
  if (e.motif === 'piece_sans_date') return 'Justificatifs — fiche de la pièce'
  // La sortie d'un bien s'écrit, se réécrit et se reprend dans sa fiche, et la dotation d'un bien sorti se retire, dans l'onglet
  // Immobilisations ; le prix d'une cession encaissé se classe dans Banque.
  if (e.motif === 'sortie_a_ecrire' || e.motif === 'sortie_a_reecrire' || e.motif === 'sortie_refusee' || e.motif === 'dotation_apres_la_sortie') {
    return 'Immobilisations'
  }
  // CONC-SORTIE-Q3 : une recette de caisse se classe dans la Caisse, une pièce de vente dans sa fiche.
  if (e.motif === 'prix_de_cession_encaisse' || e.motif === 'prix_de_cession_au_dela' || e.motif === 'prix_de_cession_en_recette') {
    if (e.reference.type === 'caisse') return 'Caisse'
    if (e.reference.type === 'piece') return 'Justificatifs — fiche de la pièce'
    return 'Banque'
  }
  if (e.motif === 'ecriture_libre_hors_2035' || e.reference.type === 'libre') return 'Écritures — Écritures de l’expert-comptable'
  switch (e.source?.type ?? e.reference.type) {
    case 'piece':
      return e.motif === 'piece_non_validee' ? 'Justificatifs' : 'Écritures'
    case 'bien':
      return 'Immobilisations'
    case 'vehicule':
      return 'Informations du dossier — Véhicules'
    case 'cotisation':
      return e.motif === 'echeance_sans_paiement' || e.motif === 'rapprochement_refuse' ? 'Banque' : 'Cotisations'
    case 'mouvement':
      return e.motif === 'hors_resultat' ? 'Banque' : 'Écritures'
    case 'declaration':
      return 'TVA'
    default:
      return 'Écritures'
  }
}

// UN COMPTE, DEUX CASES : le FEC ne peut pas justifier leur partage. Un vérificateur rattache un COMPTE à une
// case de la 2035 ; quand deux postes de cases différentes passent par le même compte — deux catégories qui le
// partagent, ou une catégorie sur le compte d'une cotisation (646000) rattachée à un autre poste que la ligne
// 25 —, la somme du compte se retrouve dans la 2035, pas sa répartition entre les deux cases. Tiré des
// contributions de l'exercice : seuls les comptes qui servent. Un poste sans case est dit ailleurs.
export interface ComptePartage {
  compte: string
  cases: { code: string; postes: string[] }[]
}

export function comptesPartagesEntreCases(declaration: Declaration2035): ComptePartage[] {
  const parCompte = new Map<string, Map<string, Set<string>>>()
  for (const c of declaration.contributions) {
    if (!c.compte) continue
    const code = caseDuPoste(c.poste)?.code
    if (!code) continue
    const cases = parCompte.get(c.compte) ?? new Map<string, Set<string>>()
    cases.set(code, (cases.get(code) ?? new Set()).add(c.poste))
    parCompte.set(c.compte, cases)
  }
  return [...parCompte.entries()]
    .filter(([, cases]) => cases.size > 1)
    .map(([compte, cases]) => ({
      compte,
      cases: [...cases.entries()].map(([code, postes]) => ({ code, postes: [...postes].sort() })).sort((a, b) => a.code.localeCompare(b.code)),
    }))
    .sort((a, b) => a.compte.localeCompare(b.compte))
}

// Les références d'une écriture qui peuvent porter le prix d'une cession (CONC-SORTIE-Q3), ou nul.
function typeDeSourceDuPrix(type: string): 'mouvement' | 'caisse' | 'piece' | null {
  return type === 'mouvement' || type === 'caisse' || type === 'piece' ? type : null
}

// Par où le prix est entré, et ce que le classement additionne (CONC-SORTIE-Q3) ; un mouvement, les mots d'hier.
function parQuoi(e: Pick<EcartDeSource, 'reference'>): string {
  return e.reference.type === 'caisse' ? 'en espèces' : e.reference.type === 'piece' ? 'par une pièce de vente' : 'au relevé'
}
function lesSources(e: Pick<EcartDeSource, 'reference' | 'prixDeCession'>): string {
  return e.reference.type === 'mouvement' && e.prixDeCession?.autresSources !== true ? 'mouvements' : 'encaissements (relevé, caisse et pièces de vente)'
}
