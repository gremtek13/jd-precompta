import { ajouterJours, aujourdHuiAParis, cleFournisseur, dateLocaleDe, formatMoney } from './format'
import type { Categorie, Immobilisation, LigneBancaire, ModeComptable, Piece } from './types'
import { paiementNet, soldeDesPaiements } from './alignementBanque'
import type { PaiementsDesPieces } from './rattachement'
import { estFigee } from './validationExercice'
import { bienRepris } from './amortissements'
import { exemplaireDUneSource, type FacturesSources } from './facturesSources'

// Contrôles transverses partagés entre plusieurs onglets — extraits pour n'avoir qu'un seul endroit
// où ces règles vivent, utilisés à la fois là où ils bloquent une action (Écritures, Clôture) et dans
// la vue d'ensemble de la Checklist (voir ChecklistTab).

// Catégories utilisées par au moins une pièce validée mais sans compte comptable associé — impossible
// de générer l'écriture correspondante tant que ce n'est pas renseigné (voir EcrituresTab).
//
// ET PAR UN MOUVEMENT DU RELEVÉ AFFECTÉ SANS JUSTIFICATIF (lib/affectationBanque.ts). La base exige un
// compte de charge ou de produit au moment de l'affectation, mais il peut être retiré ensuite : le
// mouvement sort alors de la 2035 et son écriture n'est plus juste. `mouvements` est obligatoire —
// l'oublier ferait taire ce point sur un dossier dont les recettes ne sont QUE des virements.
// N'importe quelles lignes du relevé : seule une ligne affectée porte une catégorie. Les PARTS d'un
// mouvement ventilé (lib/ventilationBanque.ts) portent elles aussi `categorie_id` : l'appelant les passe
// avec les mouvements, `[...lignes, ...ventilations]`.
//
// UNE PIÈCE IMMOBILISÉE NE COMPTE PAS : son écriture d'acquisition va sur le compte de la NATURE du bien
// (`acquisitionsDesBiens`, lib/amortissements.ts) — ou nulle part, pour un bien sans nature ou repris —, et la
// 2035 l'écarte : sa catégorie ne décide de rien.
// `pieceIdsImmobilisees`, sans valeur par défaut : la pièce de chaque bien du registre.
export function categoriesSansCompte(
  categories: Categorie[], pieces: Piece[], mouvements: readonly Pick<LigneBancaire, 'categorie_id'>[],
  pieceIdsImmobilisees: ReadonlySet<string>,
): Categorie[] {
  return categories.filter((c) => !c.compte_comptable && utilisee(c, pieces, mouvements, pieceIdsImmobilisees))
}

// Même logique côté poste de la 2035 (voir ClotureTab) — une pièce dont la catégorie n'a pas de poste
// associé n'est comptée dans aucun total de clôture. Un mouvement affecté non plus : la base n'exige
// pas de poste à l'affectation.
export function categoriesSansPoste(
  categories: Categorie[], pieces: Piece[], mouvements: readonly Pick<LigneBancaire, 'categorie_id'>[],
  pieceIdsImmobilisees: ReadonlySet<string>,
): Categorie[] {
  return categories.filter((c) => !c.poste_2035 && utilisee(c, pieces, mouvements, pieceIdsImmobilisees))
}

function utilisee(
  c: Categorie, pieces: Piece[], mouvements: readonly Pick<LigneBancaire, 'categorie_id'>[],
  pieceIdsImmobilisees: ReadonlySet<string>,
): boolean {
  return pieces.some((p) => p.categorie_id === c.id && !pieceIdsImmobilisees.has(p.id))
    || mouvements.some((m) => m.categorie_id === c.id)
}

// Pièces VALIDÉES sans aucune catégorie. C'est le trou que les deux contrôles ci-dessus ne voient
// pas : ils partent d'une catégorie et cherchent ce qui lui manque, donc une pièce dont
// `categorie_id` est nul leur est invisible — il n'y a pas de catégorie à inspecter. Le résultat est
// pourtant exactement le même : aucune écriture générée (`lignesChargeProduitPourPiece` exige un
// compte, donc une catégorie) et aucune ligne dans les totaux de Clôture ni dans la 2035.
//
// C'est la première des « trois portes » (voir CLAUDE.md) et la seule qui n'était pas gardée. Elle
// est aussi la plus coûteuse, parce que la pièce a l'air traitée : le cabinet a écrit « validée »
// dessus, donc plus personne ne la regarde. Constaté en production sur deux dossiers — 11 pièces
// validées sans catégorie, le travail fait et invisible.
//
// Seulement les validées, délibérément. Une pièce « à valider » sans catégorie est la situation
// NORMALE — c'est la corbeille d'arrivée — et la signaler noierait le vrai signal : le même dossier
// en portait 30 d'un coup.
//
// Et jamais la facture d'un bien IMMOBILISÉ : elle s'écrit sur le compte de la nature du bien, s'amortit,
// et la 2035 l'écarte. Dire d'elle qu'elle « ne compte nulle part » serait faux deux fois.
//
// Ni l'exemplaire d'une facture SOURCE (étape VF6a, lib/facturesSources.ts) : c'est sa facture qui compte la vente, et une
// catégorie ne le ferait pas compter — elle ne décide de rien. `sources`, sans valeur par défaut : la validation de son
// exercice attendrait sinon une catégorie que rien ne lit.
export function piecesValideesSansCategorie(
  pieces: Piece[], pieceIdsImmobilisees: ReadonlySet<string>, sources: FacturesSources,
): Piece[] {
  return pieces.filter((p) => p.statut === 'validee' && sansCategorieQuiCompte(p, pieceIdsImmobilisees, sources))
}

// VALID-RAPP-Q4 (A), réponse du cabinet du 25/12/2026 : en engagement, la pièce validée dont la catégorie n'a pas de compte
// n'écrit pas sa charge — la génération la passe, et le filet de la n° 75 ne juge que la ligne de banque d'un mouvement rapproché.
// La règle du point « comptes-manquants » de la Vue d'ensemble (`categoriesSansCompte`), lue pièce par pièce : ni un bien du
// registre (son compte est celui de sa nature), ni l'exemplaire d'une facture source (sa facture compte la vente).
/** Les pièces validées dont la catégorie, lue, n'a pas de compte comptable. */
export function piecesValideesSansCompte(
  pieces: readonly Piece[], categories: readonly Categorie[], pieceIdsImmobilisees: ReadonlySet<string>, sources: FacturesSources,
): Piece[] {
  const sansCompte = new Set(categories.filter((c) => !c.compte_comptable).map((c) => c.id))
  return pieces.filter((p) => p.statut === 'validee' && p.categorie_id != null && sansCompte.has(p.categorie_id)
    && !pieceIdsImmobilisees.has(p.id) && !exemplaireDUneSource(p, sources))
}

// LA RÈGLE DE CE POINT, SANS LE STATUT (VALSEL-Q1 (A), 01/12/2026) : « Valider la sélection » la demande d'une pièce encore
// « à valider », pour la NOMMER dans sa confirmation avant qu'elle devienne ce que le point ci-dessus dit en erreur. Une seule
// règle pour les deux, ses exceptions comprises : une confirmation qui dirait « elle n'entre nulle part » d'un bien immobilisé
// ou de l'exemplaire d'une facture source mentirait, comme le point le ferait.
/** La pièce, une fois validée, serait-elle « sans catégorie — invisible en compta » ? Le statut n'est pas regardé. */
export function sansCategorieQuiCompte(
  p: Pick<Piece, 'id' | 'categorie_id' | 'facture_id'>, pieceIdsImmobilisees: ReadonlySet<string>, sources: FacturesSources,
): boolean {
  return !p.categorie_id && !pieceIdsImmobilisees.has(p.id) && !exemplaireDUneSource(p, sources)
}

// UN POINT DE CHECKLIST DOIT VÉRIFIER QUE SA CIBLE PEUT MONTRER CE QU'IL COMPTE — et la pièce SANS
// DATE est le cas que la règle avait manqué.
//
// Les points de la Checklist comptent sur le dossier ENTIER. `PiecesTab`, lui, écarte toute pièce
// dont `date_piece` est nul dès qu'un exercice précis est choisi — et il l'est toujours, `calculer-
// AnneeParDefaut` ne rendant « toutes » que sur un dossier vide. Une pièce sans date n'est donc pas
// seulement non marquée : elle est ABSENTE, et d'aucun exercice, pas seulement de celui qu'on
// regarde. C'est PIRE que la date impossible (déjà traitée) : celle-là se trouve en changeant
// d'année, celle-ci ne se trouve sous AUCUNE année.
//
// Le commentaire de `date-impossible` affirmait d'ailleurs être « le seul point dont le bouton ne
// suffit PAS à trouver la pièce ». C'était vrai des pièces DATÉES, et seulement d'elles.
//
// Rendu vide quand aucune pièce comptée n'est sans date, pour que le détail n'apparaisse QUE quand
// il apprend quelque chose : une mise en garde affichée en permanence cesse d'être lue, et le
// dossier vivant n'a aujourd'hui aucune pièce sans date (mesuré le 21/09/2026 — la campagne
// « Retrouver les dates manquantes » les a toutes comblées). L'état revient au premier dépôt dont
// l'OCR ne sait pas lire la date, donc le détail se CALCULE au lieu d'être écrit en dur.
export function detailPiecesSansDate(pieces: Piece[]): string | undefined {
  const sansDate = pieces.filter((p) => !p.date_piece).length
  if (sansDate === 0) return undefined
  const toutes = sansDate === pieces.length
  const sujet = toutes
    ? (sansDate > 1 ? 'Toutes sont sans date' : 'Elle est sans date')
    : `${sansDate} d'entre elles ${sansDate > 1 ? 'sont' : 'est'} sans date`
  return `${sujet} : l'onglet Justificatifs les masque tant qu'un exercice précis est choisi. Utiliser « toutes les années » dans l'en-tête du dossier, ou le filtre « Sans date ».`
}

// Sur un dossier assujetti, une pièce validée sans TVA renseignée est plus probablement un oubli de
// saisie qu'une vraie absence de TVA — signalé pour vérification, jamais corrigé tout seul.
export function piecesSansTva(pieces: Piece[], assujettiTva: boolean): Piece[] {
  if (!assujettiTva) return []
  return pieces.filter((p) => p.montant_ttc != null && !p.montant_tva)
}

// Le taux normal français, plafond de tout taux légal (2,1 / 5,5 / 10 / 20).
const TAUX_TVA_MAXIMAL = 0.2
// Les montants sont arrondis au centime : sans cette marge, un arrondi légitime passerait pour une
// erreur. Elle ne masque rien — les écarts constatés se comptent en euros, pas en centimes.
const TOLERANCE_CENTIME = 0.01

export type MotifTvaImpossible = 'arithmetique' | 'taux' | 'signe'

export interface PieceTvaImpossible {
  piece: Piece
  motif: MotifTvaImpossible
}

// Dit CE QUI est démontré faux, pas « anomalie détectée » : le cabinet doit pouvoir trancher sans
// refaire le calcul de tête. Partagé entre les écrans plutôt que réécrit dans chacun.
export const LIBELLE_MOTIF_TVA: Record<MotifTvaImpossible, string> = {
  arithmetique: 'HT + TVA ne fait pas le TTC',
  taux: 'taux supérieur à 20 %, le maximum légal',
  signe: 'TVA de sens contraire au HT',
}

// Une TVA qui ne peut PAS être celle du document, démontrée par le calcul — pas devinée.
//
// `piecesSansTva` ci-dessus vérifie la PRÉSENCE de la TVA, jamais sa valeur. Une TVA absente se voit
// (la case est vide) ; une TVA fausse a l'air remplie, et c'est celle-là qui part en déclaration.
// Constaté en production sur les trois dossiers : « HT 20,00 / TVA 20,60 / TTC 24,00 » (la vraie est
// 4,00), « HT 21,08 / TVA 24,22 » (4,22 avec un chiffre collé devant), une TVA de 188,81 € sur une
// base de 0,00 €, une assurance — exonérée de TVA — lue avec 943,89 € de TVA. Toutes en confiance
// « haute » : l'extraction affirme, et se trompe.
//
// Les trois règles sont des IMPOSSIBILITÉS arithmétiques, pas des heuristiques de vraisemblance.
// C'est la condition pour qu'un contrôle mérite d'interrompre quelqu'un : aucune facture réelle ne
// peut les enfreindre, donc aucun faux positif à trier.
//
//  1. `arithmetique` — HT + TVA ≠ TTC. Identité vraie sur tout document, quels que soient les taux.
//  2. `taux` — |TVA| > 20 % de |HT|. Aucun taux français ne dépasse 20 %, et une facture à plusieurs
//     taux porte la MOYENNE PONDÉRÉE de taux tous ≤ 20 % : elle ne peut pas dépasser 20 % non plus.
//     Couvre au passage la TVA posée sur une base nulle. Quand le HT n'a pas été lu du tout, la même
//     borne s'écrit sur le TTC — TVA ≤ 20 % du HT équivaut à TVA ≤ un sixième du TTC — pour qu'une
//     pièce sans HT ne devienne pas un angle mort.
//  3. `signe` — TVA et HT de sens contraires. Un avoir porte les deux en négatif, jamais l'un contre
//     l'autre. Aucun cas en production : ajoutée parce qu'elle est démontrable, pas parce qu'elle a
//     mordu.
//
// Ce qui est délibérément LAISSÉ PASSER, et qui est le cœur de la règle : un taux implicite compris
// entre 0 et 20 % mais qui n'est aucun taux légal — 13,31 %, 11,96 %, 2,75 € constatés. Un ticket à
// plusieurs taux (restauration, pharmacie) en produit légitimement, et il y en a plus dans un vrai
// dossier que d'erreurs. Le signaler ferait crier au loup, et un contrôle qui crie au loup finit
// ignoré — y compris le jour où il a raison. Ces pièces-là restent invisibles à ce contrôle, et c'est
// assumé : il ne prétend pas trouver toutes les TVA fausses, seulement celles qu'il peut PROUVER.
//
// Toutes les comparaisons se font en valeur absolue. Sur un avoir (montants négatifs), comparer
// directement inverserait les inégalités et signalerait chaque avoir correct.
//
// Ne filtre pas sur le statut, contrairement à `piecesValideesSansCategorie` : une pièce « à valider »
// sans catégorie est la situation normale, une TVA impossible ne l'est à aucun stade. C'est même
// AVANT la validation qu'elle doit se voir — après, le chiffre est figé dans l'écriture.
//
// Une pièce n'apparaît qu'une fois, sous le premier motif rencontré : elle en cumule souvent
// plusieurs (une TVA lue « 239,52 » au lieu de « 79,84 » casse à la fois l'addition et le taux) et la
// lister trois fois ferait passer une erreur pour trois.
export function piecesTvaImpossible(pieces: Piece[]): PieceTvaImpossible[] {
  const anomalies: PieceTvaImpossible[] = []
  for (const piece of pieces) {
    const { montant_ht: ht, montant_tva: tva, montant_ttc: ttc } = piece
    if (tva == null || tva === 0) continue
    // En centimes entiers (relecture du 12/12/2026) : en flottants, le même centime d'arrondi passait sur 10 + 2 = 12,01 et
    // tombait sur 100,10 + 20,02 = 120,13 (0,0100…05 > 0,01).
    if (ht != null && ttc != null && Math.abs(Math.round(ht * 100) + Math.round(tva * 100) - Math.round(ttc * 100)) > 1) {
      anomalies.push({ piece, motif: 'arithmetique' })
      continue
    }
    if (ht != null && ht !== 0 && Math.sign(tva) !== Math.sign(ht)) {
      anomalies.push({ piece, motif: 'signe' })
      continue
    }
    const plafond = ht != null
      ? Math.abs(ht) * TAUX_TVA_MAXIMAL
      : ttc != null
        ? Math.abs(ttc) * TAUX_TVA_MAXIMAL / (1 + TAUX_TVA_MAXIMAL)
        : null
    if (plafond != null && Math.abs(tva) > plafond + TOLERANCE_CENTIME) {
      anomalies.push({ piece, motif: 'taux' })
    }
  }
  return anomalies
}

// Pièces libellées en devise étrangère dont la conversion en euros n'a pas pu se faire — BCE
// injoignable au moment du dépôt, ou devise qu'elle ne cote pas.
//
// Le pendant de `piecesTvaImpossible` pour la devise : là aussi, le danger n'est pas le montant
// absent mais le montant qui a l'air juste. Une facture de 24,00 USD enregistrée « 24,00 » sans
// mention de devise passe pour 24,00 € et fausse la charge de 15 % sans que rien ne dépasse.
// C'est pour éviter cela que le dépôt laisse les montants en euros NULS plutôt que d'y écrire des
// dollars (voir lib/tauxChange.ts) — et ce contrôle est ce qui rend cette absence visible.
//
// Ni l'exemplaire d'une facture SOURCE (étape VF6a, lib/facturesSources.ts) : ses montants ne comptent nulle part, sa
// facture compte la vente en euros. `sources`, sans valeur par défaut : la validation de son exercice attendrait sinon une
// conversion qui ne change rien.
export function piecesDeviseNonConvertie(pieces: Piece[], sources: FacturesSources): Piece[] {
  return pieces.filter((p) => p.devise !== 'EUR' && p.taux_change == null && !exemplaireDUneSource(p, sources))
}

/** Une pièce dont la date lue ne peut pas être vraie. */
export interface PieceDateImpossible {
  piece: Piece
  /** La date portée par la pièce. */
  date: string
  /** Le jour du dépôt : la borne qu'une date de pièce ne peut pas dépasser. */
  borne: string
}

// Une pièce datée APRÈS le jour où elle a été déposée. On ne photographie pas une facture qui
// n'existe pas encore : ce qui a été lu est autre chose — une date de validité, une échéance, une
// fin de droits, ou un chiffre mal reconnu.
//
// Pourquoi ce contrôle existe alors qu'`extract-piece` refuse déjà les dates futures (`toIsoDate`) :
// **ce garde-fou ne garde que la porte d'entrée**. Il ne couvre ni la saisie manuelle dans la fiche
// pièce, ni les corrections faites à la main, ni — surtout — ce qui est DÉJÀ en base, entré avant sa
// pose. Constaté en production : une pièce datée du 27/09/2028, déposée le 16/09/2026, sans tiers ni
// montant, confiance « basse ». Un contrôle posé à l'entrée ne dit jamais rien de ce qui est entré
// avant lui.
//
// Ce que ça coûte quand personne ne le voit : la pièce part dans un exercice qui n'existe pas encore.
// Elle disparaît de tous les totaux de l'année en cours — Clôture, 2035, Balance — sans qu'aucun
// écran ne la compte comme manquante. Elle n'est pas « en attente », elle est ailleurs.
//
// La borne est le jour du DÉPÔT, pas « aujourd'hui », et c'est plus strict : une pièce déposée en
// septembre et datée de décembre est tout aussi impossible, alors qu'« après aujourd'hui » cesserait
// de la voir en décembre. `created_at` est un instant, donc lu dans le fuseau de qui regarde
// (`dateLocaleDe`), avec un jour de marge — la même que `toIsoDate`, et pour la même raison : à
// l'ouest de Paris, le jour local du dépôt peut apparaître une journée plus tôt que celui où la
// pièce a réellement été reçue.
export function piecesADateImpossible(pieces: Piece[]): PieceDateImpossible[] {
  const impossibles: PieceDateImpossible[] = []
  for (const piece of pieces) {
    // Ce garde a l'air redondant — `null > '2026-09-17'` est déjà faux en JavaScript, donc une pièce
    // sans date ne serait pas signalée de toute façon. Il ne l'est pas : sans lui, `date` ci-dessous
    // vaut `string | null` et `tsc -b` refuse. Le retirer est la seule mutation de ce contrôle
    // qu'aucun test ne tue ; c'est le compilateur qui s'en charge, et il faut le savoir avant de
    // « simplifier ».
    if (!piece.date_piece) continue
    // Sans horodatage de dépôt, la seule borne défendable reste le jour même : une pièce ne peut pas
    // être datée de demain, quelle que soit la date à laquelle elle est arrivée.
    const borne = piece.created_at ? dateLocaleDe(piece.created_at) : aujourdHuiAParis()
    if (piece.date_piece > ajouterJours(borne, 1)) {
      impossibles.push({ piece, date: piece.date_piece, borne })
    }
  }
  return impossibles
}

/** Un mois qui porte deux échéances d'un même abonnement, alors qu'un mois voisin n'en porte aucune. */
export interface MoisEnDoubleSurAbonnement {
  /** Le fournisseur, tel qu'il est écrit sur la première pièce du groupe — c'est ce que l'écran montre. */
  tiers: string
  /** Le montant qui se répète, en euros. */
  montant: number
  /** Le mois (AAAA-MM) qui en porte plusieurs. */
  mois: string
  /** Les pièces rangées dans ce mois-là. L'une d'elles est mal datée ; laquelle est un arbitrage. */
  pieces: Piece[]
  /** Le mois voisin resté vide, où l'une de ces pièces a presque sûrement sa place. */
  moisProbable: string
}

// Nombre de mois distincts en dessous duquel on ne parle pas d'abonnement. À deux mois, deux factures
// du même montant sont une coïncidence banale ; à trois, c'est une série, et un trou dans une série
// se voit.
const MOIS_MINIMUM_ABONNEMENT = 3

// Un abonnement mensuel facture une fois par mois. Deux échéances dans le même mois avec un mois
// voisin VIDE n'est donc pas « deux factures » : c'est une anomalie démontrée. Deux causes possibles,
// et ce contrôle ne sait PAS les distinguer — une date mal lue, ou une pièce déposée deux fois pendant
// que celle du mois vide manque. Sur le seul cas réel c'était la seconde (voir `doublonsDeTexte`), et
// l'hypothèse « date mal lue » avait d'abord été écrite comme la conclusion. Ce contrôle dit donc le
// mois vide, jamais la cause.
//
// CE QUE ÇA COÛTE, mesuré sur le dossier `test` le 19/09/2026. `mai.pdf` et `juin.pdf` (Transmedical,
// 38,40 €) portent tous deux la date du 01/06/2025 : juin en compte deux, mai zéro. Trois conséquences
// en cascade, et aucun écran ne les reliait :
//   - une échéance de plus part dans l'exercice de juin — sur un exercice à cheval, la mauvaise année ;
//   - le prélèvement bancaire réel du 05/05 ne trouve plus de pièce en face et reste non rapproché ;
//   - les DEUX pièces de juin se disputent le prélèvement du 05/06, donc `analyserAppariements` rend
//     « plusieurs pièces possibles » et refuse un appariement qui était certain. Le rapprochement
//     annonce un doute là où il y a une erreur de date : le symptôme, jamais la cause.
//
// POURQUOI LE MOIS VIDE EST EXIGÉ, et pas seulement le doublon. Un fournisseur peut légitimement
// facturer deux fois dans le mois. C'est le TROU voisin qui rend la lecture certaine — sans lui, le
// contrôle crierait au loup sur des séries parfaitement normales, et un avertissement qui se trompe
// souvent finit par ne plus être lu. Sur les 41 pièces réelles du dossier : une trouvaille, zéro
// fausse alerte.
//
// Le voisin doit tomber DANS la plage observée de la série : sinon le premier mois d'un abonnement
// signalerait toujours le mois d'avant, où il n'y avait simplement encore rien.
//
// **Il ne corrige jamais rien.** Il dit quel mois est vide ; choisir laquelle des deux pièces y
// appartient demande de regarder les documents, et c'est l'arbitrage du cabinet.
export function moisEnDoubleSurAbonnement(pieces: Piece[]): MoisEnDoubleSurAbonnement[] {
  const groupes = new Map<string, Piece[]>()
  for (const piece of pieces) {
    if (!piece.date_piece || piece.montant_ttc == null) continue
    // La clé d'identité et non le nom exact : l'OCR recopie du bruit autour du nom, et « Transmedical »
    // / « Transmedical / et redevient » sont le même abonnement (voir cleFournisseur). Sans clé
    // identifiable, la pièce est traitée isolément — regrouper sur le seul montant confondrait des
    // fournisseurs sans rapport.
    const cle = cleFournisseur(piece.tiers)
    if (!cle) continue
    const cleGroupe = `${cle}|${piece.montant_ttc}`
    const groupe = groupes.get(cleGroupe)
    if (groupe) groupe.push(piece)
    else groupes.set(cleGroupe, [piece])
  }

  const trouves: MoisEnDoubleSurAbonnement[] = []
  for (const groupe of groupes.values()) {
    // Index de mois absolu (année × 12 + mois) : toute l'arithmétique reste sur le calendrier civil,
    // sans jamais passer par un Date, donc insensible au fuseau de qui regarde.
    const parMois = new Map<number, Piece[]>()
    for (const piece of groupe) {
      const index = indexMois(piece.date_piece!)
      const mois = parMois.get(index)
      if (mois) mois.push(piece)
      else parMois.set(index, [piece])
    }
    if (parMois.size < MOIS_MINIMUM_ABONNEMENT) continue

    const indexes = [...parMois.keys()]
    const premier = Math.min(...indexes)
    const dernier = Math.max(...indexes)

    for (const [index, piecesDuMois] of parMois) {
      if (piecesDuMois.length < 2) continue
      // Le mois PRÉCÉDENT d'abord : quand une date est mal lue, ce qui a été pris pour elle est
      // presque toujours postérieur — une échéance, une fin de période, une date de règlement. Le
      // mois manquant est donc plus souvent celui d'avant.
      const vide = [index - 1, index + 1].find(
        (voisin) => voisin >= premier && voisin <= dernier && !parMois.has(voisin),
      )
      if (vide === undefined) continue
      trouves.push({
        tiers: piecesDuMois[0].tiers ?? '',
        montant: piecesDuMois[0].montant_ttc!,
        mois: moisDeIndex(index),
        pieces: piecesDuMois,
        moisProbable: moisDeIndex(vide),
      })
    }
  }

  return trouves.sort((a, b) => a.mois.localeCompare(b.mois) || a.tiers.localeCompare(b.tiers))
}

// UN MOUVEMENT BANCAIRE QUI SE DIT RAPPROCHÉ ET NE DÉSIGNE RIEN. Cinquième frappe de « un contrôle
// qui part d'un côté d'une relation ne voit pas ce qui manque de l'autre » (voir CLAUDE.md), et la
// première qui parte du MOUVEMENT : les quatre précédentes partaient de la pièce, de l'écriture ou
// de la catégorie. Le côté banque a pourtant ses deux clés à lui, et elles sont TOUTES DEUX en
// `ON DELETE SET NULL` — mesuré : les 5 clés étrangères entrantes de `pieces` et les 2 de
// `cotisations_declarees` sont en SET NULL ou CASCADE, aucune en NO ACTION. Supprimer une pièce ou
// une échéance de cotisation ne bloque donc JAMAIS : Postgres défait le lien sans un mot, et
// `statut` reste `'rapprochee'`.
//
// CE QUE ÇA COÛTE, et c'est la forme la plus chère de cette famille — le vide est une AFFIRMATION :
//   - la Checklist ne compte que les `non_rapprochee`, donc elle se TAIT sur ce mouvement, sur
//     l'écran dont le métier est de dire ce qui manque ;
//   - l'onglet Banque affiche une pastille VERTE « Rapproché » — et elle est indiscernable d'un vrai
//     rapprochement, une pièce sans tiers rendant exactement le même libellé nu ;
//   - la piste d'audit part de l'écriture et du justificatif, jamais du mouvement : une cotisation
//     ne produit aucune écriture, donc rien nulle part ne le mentionne.
// Le rapprochement était la seule chose qui rattachait cet euro à un justificatif ; une fois le lien
// nul, plus aucun écran ne peut le retrouver.
//
// SEUL LE LIEN NUL EST RETENU, jamais « désigne une pièce absente du jeu chargé » — c'est la règle
// déjà posée pour `rupturesPisteAudit` : ce signal-là ne dépend d'aucun jeu de données à côté, donc
// il ne peut pas crier au loup sur un artefact de filtrage.
//
// `prelevement_personnel` n'est PAS écarté du prédicat, délibérément : un virement personnel est
// classé `'ignoree'` (voir BanqueTab), donc il n'y entre pas de toute façon, et l'écarter laisserait
// croire qu'un virement personnel « rapproché » serait légitime. Il ne l'est pas davantage.
//
// LATENT, et mesuré le 23/09/2026 : 26 lignes rapprochées en base, 12 sur une pièce et 14 sur une
// cotisation, ZÉRO orpheline. Ce qui le rend digne d'être corrigé n'est pas un préjudice constaté
// mais qu'il ne PEUT pas se voir une fois arrivé — et que deux gestes de l'interface le produisent.
//
// Le prédicat est exporté À L'UNITÉ parce que l'onglet Banque en a besoin LIGNE PAR LIGNE, pour sa
// pastille : le réécrire là-bas serait une règle recopiée deux fois, qui n'attend pas de diverger.
//
// UN MOUVEMENT AFFECTÉ À UNE CATÉGORIE (ligne 26.6, lib/affectationBanque.ts) est rapproché sans pièce
// ni échéance, et il n'est PAS orphelin : sa preuve est le relevé, son écriture est celle de sa
// catégorie. La clé est en NO ACTION — une catégorie en usage ne se supprime pas —, donc ce lien-là ne
// peut pas se défaire en silence comme les deux autres.
//
// UN MOUVEMENT RAPPROCHÉ D'UN EMPRUNT (lib/echeanceEmprunt.ts) non plus : sa preuve est le relevé, son
// écriture celle de son découpage, et sa clé est sans action — un emprunt dont une échéance est
// rapprochée ne se supprime pas. Sans cette clause, chaque échéance rapprochée ressortait « rapprochée
// sans justificatif », en rouge, dans Banque et dans la Checklist.
//
// UN MOUVEMENT VENTILÉ (lib/ventilationBanque.ts) non plus, pour la même raison : sa preuve est le
// relevé, ses parts vivent dans leur propre table, et la catégorie d'une part ne se supprime pas (clé
// sans action). Un écart entre le drapeau et ses parts, lui, est dit par `ventilationsIncoherentes`.
//
// UN MOUVEMENT QUI RÈGLE PLUSIEURS PIÈCES (lib/reglementGroupe.ts) non plus : ses pièces sont dans ses
// PARTS, pas sur la ligne. La pièce supprimée d'une part, elle, laisse cette part sans pièce — la forme
// groupée de ce contrôle, dite par `reglementsGroupesIncoherents`.
//
// UN MOUVEMENT ÉCRIT SUR UN COMPTE DE BILAN (ligne 26.7, lib/compteDeBilan.ts) non plus : sa preuve est le
// relevé, son écriture celle de son compte, et ce lien-là est un NUMÉRO, que rien ne supprime.
//
// NI LE PAIEMENT OU LE REMBOURSEMENT D'UNE DÉCLARATION DE TVA (ligne 26.8, lib/liquidationTva.ts) : sa preuve est
// le relevé, son écriture le 445510 ou le 445830 face à la banque, et sa clé est sans action — une déclaration ne
// se retire que par la base, qui remet ses mouvements à traiter.
//
// NI UN MOUVEMENT CLASSÉ PAR SES ENCAISSEMENTS DE FACTURES (ligne 28.65, chantier EC-Q3, étape VF5a1 ;
// lib/mouvementsDesVentes.ts) : `classer_mouvement_par_encaissements` le passe à « rapproché » sans pièce ni catégorie —
// sa justification est le registre des encaissements de factures SOURCES qui le citent, que la garde G1 tient, et ses
// écritures sont celles de la vente facturée (onglet Écritures). Sans cette clause, il ressortait « rapproché sans
// justificatif », en rouge, dans Banque et la Checklist, et le préalable BLOQUANT `rapproches-sans-objet` refusait la
// validation de son exercice.
export function mouvementRapprocheSansObjet(
  ligne: Pick<LigneBancaire,
    'statut' | 'piece_id' | 'cotisation_id' | 'categorie_id' | 'emprunt_id' | 'ventilee' | 'reglement_groupe' | 'compte_bilan'
    | 'declaration_tva_id' | 'encaissements_de_factures'>,
): boolean {
  return ligne.statut === 'rapprochee' && !ligne.piece_id && !ligne.cotisation_id && !ligne.categorie_id && !ligne.emprunt_id
    && !ligne.ventilee && !ligne.reglement_groupe && !ligne.compte_bilan && !ligne.declaration_tva_id
    && !ligne.encaissements_de_factures
}

// Ce que TOUTE suppression d'une pièce fait au rapprochement qui la désignait, dit à l'opérateur AVANT
// qu'il confirme — la règle du projet est qu'une confirmation nomme ce qu'on perd. Ici, elle vit à côté
// du contrôle qui la rend vraie plutôt que recopiée dans les écrans qui l'affichent : la même phrase
// écrite deux fois n'attend pas de diverger. Un virement qui règle plusieurs pièces (ligne 26) peut aussi
// la payer : sa part garde son montant (`on delete set null`) et ne justifie plus rien, ce que dit
// `reglementsGroupesIncoherents`.
//
// UNE ÉCHÉANCE DE COTISATION N'EST PLUS DANS CE CAS depuis le 01/10/2026 : elle se retire par la base
// (`supprimer_echeance_cotisation`), qui remet à traiter le mouvement qui la paie et retire son écriture
// — sa confirmation est `avertissementRetraitEcheance` (lib/cotisationRapprochee.ts).
export const AVERTISSEMENT_PAIEMENT_DEFAIT =
  'Si un mouvement bancaire est rapproché dessus, le lien est défait sans que le mouvement '
  + 'redevienne à traiter : il restera marqué rapproché sans justificatif — et la part d’un virement '
  + 'qui règle plusieurs pièces ne justifiera plus rien —, signalé comme tel dans Banque et dans la Checklist.'

export function mouvementsRapprochesSansObjet(lignes: LigneBancaire[]): LigneBancaire[] {
  return lignes.filter(mouvementRapprocheSansObjet)
}

// LES MOUVEMENTS IGNORÉS NE SONT PAS AU FEC. « Ignorer » n'écrit rien, et c'est juste pour un DOUBLON — le même
// mouvement importé deux fois — ou pour un mouvement antérieur à l'ouverture d'un dossier repris, que les à-nouveaux
// portent déjà. Un mouvement RÉEL ignoré manque au FEC, et le 512 du brouillon s'écarte du relevé de son montant.
// Jusqu'au 06/10/2026, c'était la seule issue d'un virement entre comptes ou d'un dépôt de garantie ; depuis (ligne
// 26.7, lib/compteDeBilan.ts), tout mouvement du relevé a un chemin — une pièce, une catégorie, une ventilation, un
// compte de bilan, un emprunt, une cotisation, un virement personnel —, et un mouvement ignoré se DIT, avec son
// montant, pour que le cabinet tranche : un doublon le reste, un mouvement réel s'écrit.
//
// Ni un virement personnel, classé `'ignoree'` lui aussi mais écrit sur le compte du dirigeant ; ni un mouvement
// antérieur à l'ouverture (`ouverture`, la date des à-nouveaux, nulle sans reprise) ; ni un mouvement d'un exercice
// VALIDÉ (`frontiere`, lib/validationExercice.ts), que plus rien ne réécrit. Sans valeur par défaut : un appelant qui
// oublierait l'ouverture ferait réclamer chaque mouvement d'avant la reprise, que l'écran demande pourtant d'ignorer.
export function mouvementsIgnoresHorsFec<L extends Pick<LigneBancaire, 'statut' | 'prelevement_personnel' | 'date'>>(
  lignes: readonly L[],
  ouverture: string | null,
  frontiere: string | null,
): L[] {
  return lignes.filter((l) => l.statut === 'ignoree' && !l.prelevement_personnel
    && (ouverture == null || l.date >= ouverture) && !estFigee(l.date, frontiere))
}

// Ce que des mouvements ignorés emportent hors du FEC, dit en euros : « 1 200,00 € encaissés et 350,00 € payés ». Les
// deux sens à part : leur somme nette dirait l'écart du 512 avec le relevé, mais cacherait un encaissement derrière un
// paiement du même montant. Rien quand aucun ne porte de montant. En centimes entiers, comme tout total de l'application.
export function montantsDesMouvementsIgnores(lignes: readonly Pick<LigneBancaire, 'montant'>[]): string | undefined {
  let entrees = 0
  let sorties = 0
  for (const l of lignes) {
    const centimes = Math.round(l.montant * 100)
    if (centimes > 0) entrees += centimes
    else sorties -= centimes
  }
  const parties = [
    entrees > 0 ? `${formatMoney(entrees / 100)} encaissés` : null,
    sorties > 0 ? `${formatMoney(sorties / 100)} payés` : null,
  ].filter((x): x is string => x !== null)
  return parties.length > 0 ? parties.join(' et ') : undefined
}

// UNE PIÈCE PAYÉE EN PARTIE — le reste de la décision « la banque fait foi » (23/09/2026, choix du cabinet).
// Sous le seuil, `reglementBanque` ALIGNE la pièce sur son paiement et il n'y a plus d'écart à signaler ;
// au-dessus, on ne touche à rien et c'est ici que ça se dit.
//
// CE QUE ÇA COÛTE, ET POURQUOI ALIGNER SERAIT PIRE QUE SE TAIRE : un écart large est presque toujours un
// paiement PARTIEL. Écraser la pièce enregistrerait une facture de 1 000 € comme une dépense de 500 €, sur une
// pièce déjà validée, et le montant d'origine serait perdu. On signale, on ne corrige pas — le parti pris de
// `doublonFraisVehicules`.
//
// L'ÉCART SE JUGE SUR LE TOTAL PAYÉ DE LA PIÈCE (`soldeDesPaiements`), PAS MOUVEMENT PAR MOUVEMENT. Le contrôle
// d'avant comparait chaque mouvement rapproché à sa pièce : une facture réglée par un acompte puis par la part
// d'un virement groupé portait deux « écarts » alors qu'elle était payée, et la validation de son exercice
// se refusait ; la part d'un virement groupé, elle, n'était jamais regardée. Le trop-payé a son propre contrôle,
// `piecesPayeesEnTrop` (lib/reglementGroupe.ts).
//
// EN TRÉSORERIE SEULEMENT. Son écriture porte la charge entière face à la banque payée : un reste au-delà du
// seuil la laisse déséquilibrée — le FEC la refuse, la validation de l'exercice aussi —, et la 2035 compte ce
// reste à la date de facture, ce qui n'est qu'une supposition (`rattachementsTresorerie`). En ENGAGEMENT, une
// facture payée en partie est une dette ou une créance qui court encore : chaque écriture s'équilibre seule, et
// le reste vit au 401 ou au 411 — ce n'est pas une anomalie.
//
// ET L'ÉCART NE SE VOIT NULLE PART AILLEURS TANT QUE LES ÉCRITURES N'ONT PAS ÉTÉ GÉNÉRÉES : le déséquilibre
// n'existe qu'une fois la charge écrite, et le menu « Associer à… » de Banque est un SCORE, pas un filtre —
// rien n'empêche de relier une pièce de 1 000 € à un mouvement de 500 €.
//
// Seules les pièces FOURNIES sont examinées, et sur leurs paiements LUS : sur une lecture partielle du relevé
// ou des parts, un paiement non lu ferait passer une pièce réglée pour payée en partie — l'appelant se tait
// alors.
export interface PiecePayeeEnPartie<P> {
  piece: P
  paye: number
  reste: number
}

export function piecesPayeesEnPartie<P extends Pick<Piece, 'id' | 'devise' | 'montant_ttc'>>(
  pieces: readonly P[],
  paiements: PaiementsDesPieces,
  mode: ModeComptable,
): PiecePayeeEnPartie<P>[] {
  if (mode === 'engagement') return []
  const resultat: PiecePayeeEnPartie<P>[] = []
  for (const piece of pieces) {
    const solde = soldeDesPaiements(piece, paiements.get(piece.id) ?? [])
    if (solde && solde.reste > solde.seuil) resultat.push({ piece, paye: solde.paye, reste: solde.reste })
  }
  return resultat
}

// CE QU'IL RESTE À RÉGLER DES PIÈCES PAYÉES EN PARTIE, DANS LES DEUX MODÈLES : ce qu'un autre paiement peut encore
// régler. `piecesPayeesEnPartie` le SIGNALE, en trésorerie seulement ; ceci l'OFFRE — la fiche d'un mouvement propose
// la pièce au choix pour son reste (ligne 26) —, et en engagement aussi, où le solde d'une facture règle la dette qui
// court au 401. Mêmes paiements, même seuil (`soldeDesPaiements`) : une pièce réglée au seuil près n'attend plus rien,
// et une pièce en devise, dont le montant en euros n'est qu'un provisoire, ne se juge pas. Sur un relevé ou des parts
// lus en partie, un paiement non lu ferait paraître une pièce réglée payée en partie : l'appelant passe alors une
// carte vide.
//
// ET LA PIÈCE DONT LE PAIEMENT A ÉTÉ REJETÉ (REJET-Q1) : un prélèvement et son rejet, rapprochés d'elle tous deux, se
// soldent à zéro — elle n'est plus payée, et la reprise l'attend pour son montant ENTIER. `soldeDesPaiements` ne la juge
// pas (aucun paiement net : elle n'est pas « payée en partie », la 2035 la date à sa facture et le dit), et sans elle la
// pièce, tenue pour rapprochée dès son premier paiement, ne s'offrirait à aucune reprise. En devise aussi : la reprise la
// règle seule, et la réaligne sur son débit réel (`refusSecondPaiement`).
export function restesAReglerDesPieces<P extends Pick<Piece, 'id' | 'devise' | 'montant_ttc'>>(
  pieces: readonly P[],
  paiements: PaiementsDesPieces,
): Map<string, number> {
  const restes = new Map<string, number>()
  for (const piece of pieces) {
    const liste = paiements.get(piece.id) ?? []
    const solde = soldeDesPaiements(piece, liste)
    if (solde && solde.reste > solde.seuil) restes.set(piece.id, solde.reste)
    else if (piece.montant_ttc && liste.length > 0 && paiementNet(liste).centimes === 0) {
      restes.set(piece.id, Math.round(Math.abs(piece.montant_ttc) * 100) / 100)
    }
  }
  return restes
}

// Les pièces qu'un mouvement paie : la sienne pour un rapprochement, celles de ses parts pour un virement qui en
// règle plusieurs — une part dont la pièce a été supprimée ne paie plus rien, ce que `reglementsGroupesIncoherents`
// dit. Un mouvement qui n'est pas rapproché n'en paie aucune.
export function piecesPayeesPar(
  ligne: Pick<LigneBancaire, 'statut' | 'piece_id' | 'reglement_groupe'>,
  partsDuMouvement: readonly { piece_id: string | null }[],
): string[] {
  if (ligne.statut !== 'rapprochee') return []
  if (ligne.reglement_groupe) return partsDuMouvement.flatMap((r) => (r.piece_id ? [r.piece_id] : []))
  return ligne.piece_id ? [ligne.piece_id] : []
}

// CE QUE BANQUE DIT DES PIÈCES QU'UN MOUVEMENT PAIE, dans la liste comme dans la fiche du mouvement : une
// pastille par sorte d'écart, jamais une par paiement. Sur un virement qui règle plusieurs pièces, elle dit
// combien sont concernées, et la fiche dit lesquelles. `restes` et `enTrop` : pièce → montant, tirés de
// `piecesPayeesEnPartie` et de `piecesPayeesEnTrop` — les mêmes que la Checklist, pour que les deux écrans
// disent la même chose au même moment.
export function pastillesDePaiement(
  pieceIds: readonly string[],
  restes: ReadonlyMap<string, number>,
  enTrop: ReadonlyMap<string, number>,
  groupe: boolean,
): string[] {
  const avecReste = pieceIds.filter((id) => restes.has(id))
  const avecTrop = pieceIds.filter((id) => enTrop.has(id))
  const pastilles: string[] = []
  if (avecReste.length === 1) {
    pastilles.push(`Reste ${formatMoney(restes.get(avecReste[0])!)} à payer sur ${groupe ? 'une pièce' : 'la pièce'}`)
  } else if (avecReste.length > 1) {
    pastilles.push(`Reste à payer sur ${avecReste.length} pièces`)
  }
  if (avecTrop.length === 1) {
    pastilles.push(`${groupe ? 'Une pièce payée' : 'Pièce payée'} ${formatMoney(enTrop.get(avecTrop[0])!)} de trop`)
  } else if (avecTrop.length > 1) {
    pastilles.push(`${avecTrop.length} pièces payées de trop`)
  }
  return pastilles
}

// UNE IMMOBILISATION DONT LE JUSTIFICATIF A ÉTÉ SUPPRIMÉ CONTINUE D'AMORTIR — la TROISIÈME clé en
// `ON DELETE SET NULL` de `pieces`, trouvée en appliquant à `mouvementsRapprochesSansObjet` la règle
// qu'il invoquait : chercher toutes les copies. Les trois sont `ecritures_brouillon.piece_id` (déjà
// gardée par `rupturesPisteAudit`), `lignes_bancaires.piece_id` (ci-dessus) et celle-ci.
//
// `piece_id` nul N'ÉTAIT PAS UN ÉTAT LÉGITIME ICI, et c'est ce qui rendait le contrôle sans ambiguïté :
// `ImmobilisationsTab` n'avait qu'UN chemin de création, qui pose toujours `piece_id: piece.id`. Il en a
// un second depuis le 04/11/2026, le bien repris (IMMO-Q2, plus bas) : hors de lui, un `piece_id` nul ne
// peut venir que de la suppression de la pièce.
//
// CE QUE ÇA COÛTE : `calculerDeclaration2035` totalise la dotation (`dotationDeLExercice`) sur TOUTES
// les immobilisations sans regarder ce lien, donc elle part en case CH d'une 2035 **signée** alors que
// le justificatif n'existe plus — et son fichier non plus. La piste d'audit le dit depuis que la
// dotation s'écrit (« facture d'acquisition » manquante sur sa ligne, lib/pisteAudit.ts) ; l'écran du
// registre, lui, affichait la dotation sans un mot sur le lien manquant.
//
// ANNÉE-LIBRE, délibérément : une immobilisation sans justificatif l'est quelle que soit l'année. La
// CONSÉQUENCE, elle, est datée (la dotation ne tombe que dans les années de la durée) — c'est donc à
// Clôture de cadrer sur son exercice, comme la Balance des comptes cadre ses propres chiffres.
//
// LATENT, et mesuré le 23/09/2026 : 2 immobilisations en base, toutes deux rattachées à leur pièce.
//
// SAUF UN BIEN REPRIS (IMMO-Q2, 04/11/2026) : depuis « Ajouter un bien repris », un bien acquis AVANT l'ouverture du dossier
// s'inscrit sans pièce — la balance reprise porte sa valeur, son acquisition ne s'écrit pas, et sa facture a pu être perdue
// (lib/amortissements.ts, `bienReprisSansPiece`). Un `piece_id` nul n'est donc plus un justificatif supprimé que pour un bien
// acquis à partir de l'ouverture, ou de tout bien d'un dossier qui n'a pas été repris. `ouverture` : la date des à-nouveaux,
// nulle sans reprise — sans valeur par défaut, l'oublier ferait dire « justificatif supprimé » de chaque bien repris.
export function immobilisationSansJustificatif(immo: Pick<Immobilisation, 'piece_id' | 'date_acquisition'>, ouverture: string | null): boolean {
  return immo.piece_id == null && !bienRepris(immo, ouverture)
}

export function immobilisationsSansJustificatif<T extends Pick<Immobilisation, 'piece_id' | 'date_acquisition'>>(
  immobilisations: readonly T[], ouverture: string | null,
): T[] {
  return immobilisations.filter((i) => immobilisationSansJustificatif(i, ouverture))
}

function indexMois(dateSql: string): number {
  return Number(dateSql.slice(0, 4)) * 12 + Number(dateSql.slice(5, 7)) - 1
}

function moisDeIndex(index: number): string {
  const annee = Math.floor(index / 12)
  const mois = (index % 12) + 1
  return `${annee}-${String(mois).padStart(2, '0')}`
}
