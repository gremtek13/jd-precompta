import { anneeDe, formatMoney } from './format'
import { montantRetenu } from './montantRetenu'
import type { PartDuReleve } from './partsDuReleve'
import { accorder, accorderLeGroupe } from './pluriel'
import { centimesParDateSelon, type PaiementDePiece } from './rattachement'
import type { RecetteDeCaisse } from './recettesDeCaisse'
import type { SortiesDuRegistre } from './sortieDImmobilisation'
import type { Categorie, Piece } from './types'

// LE PRIX D'UNE CESSION ENCAISSÉ AU RELEVÉ, EN TRÉSORERIE (CONC-SORTIE-Q1 (A), décision du cabinet du 12/12/2026 ; conception 63,
// § 9). En trésorerie, l'écriture de la sortie ne porte pas le prix (SORTIE3-Q3, lib/ecrituresDeLaSortie.ts) : il entre quand il est
// encaissé, par le crédit du relevé classé au compte des prix de cession du plan (757) sous une catégorie SANS poste de la 2035 — la
// 2035 ne le compte pas en recette, la plus ou moins-value de la sortie le porte déjà (CB ou CK). Jusqu'ici ce crédit retenait la
// validation deux fois, comme toute catégorie sans poste : `exclusions-2035` et la concordance (`prix_de_cession_encaisse`).
//
// UN CLASSEMENT À LUI, SANS MIGRATION : rien en base ne juge le poste d'une catégorie (`valider_exercice` ne lit ni la 2035 ni les
// postes), tout se joue dans les moteurs, qui lisent déjà les sorties en dernier paramètre obligatoire. Est une part du prix de
// cession une part du relevé de l'exercice SANS poste, de nature recette, au compte que le plan du dossier donne au rôle
// `produits_des_cessions` — jamais la part d'une échéance d'emprunt (un rôle). Le classement d'un exercice existe quand ses sorties
// portent un prix : la somme, en centimes entiers, des prix des cessions et des mises au rebut datées de l'exercice (un rebut peut se
// vendre). Jamais le retrait dans le patrimoine privé : sa valeur vénale est dans l'écriture de la sortie elle-même, face au compte
// de l'exploitant, et aucun argent n'entre — un crédit au 757 la compterait deux fois. Le montant comparé est celui que l'écriture
// du mouvement porte au 757 (`montantPoste` : hors taxe sur un dossier assujetti, comme le prix de la sortie).
//
// TOUT OU RIEN, SUR LE NET DE L'EXERCICE : les parts sont acceptées ensemble quand leur somme signée (un rejet, un remboursement la
// diminuent) tient entre zéro et le total des prix ; sinon aucune — elles gardent la retenue d'aujourd'hui, et la phrase dit de
// combien. Un excédent ne se rattache à aucun mouvement en propre : retenir « le dernier », ou accepter les premiers jusqu'au total,
// choisirait au hasard — un prix encaissé deux fois puis rejeté (+1 200, +1 200, −1 200) en retiendrait un à tort. La validation, elle,
// n'est retenue ou non que d'un bloc : retenir l'excédent, c'est retenir l'exercice tant qu'il dépasse. Une seule correction (le prix
// d'une sortie qui manque au registre, ou un crédit classé au 757 à tort) lève tout.
//
// SANS CLASSEMENT (les sorties absentes, un plan sans le rôle, aucune sortie de l'exercice qui porte un prix, aucune part) : nul, et
// tout est comme hier, au caractère près — un dossier sans sortie ne voit rien changer.
//
// LE PRIX ENCAISSÉ DANS UN AUTRE EXERCICE QUE CELUI DE LA SORTIE (CONC-SORTIE-Q2 (A), réponse du cabinet du 14/12/2026) : le prix
// d'une cession de décembre encaissé en janvier, un acompte reçu avant la cession. La plus-value se détermine à la cession (CGI,
// art. 93 quater, I ; art. 39 duodecies, auquel il renvoie) : l'encaissement n'est une recette dans aucun des deux exercices. Il est
// accepté dans l'exercice de l'ENCAISSEMENT, jusqu'au reste non encaissé des prix des autres exercices. La limite d'un exercice est
// donc ses propres prix, plus ce qui reste des prix des autres exercices une fois retirés les encaissements nets positifs de ces
// autres exercices (`resteDesAutresExercices`) : les prix de l'exercice de la sortie servent d'abord à ses propres encaissements, et
// un exercice accepté hier l'est encore (la limite ne baisse jamais sous ses propres prix). Un exercice au net négatif ne libère
// rien. Toujours tout ou rien : un acompte de 4 000 € et un solde de 8 000 € pour un prix de 10 000 € font 2 000 € de trop qui
// n'appartiennent ni à l'un ni à l'autre — les deux exercices sont retenus jusqu'à la correction (CONC-SORTIE-Q4 (A)).
//
// TOUTES LES SOURCES ADDITIONNÉES (CONC-SORTIE-Q3 (A), réponse du cabinet du 14/12/2026) : le prix entre aussi en espèces (une
// recette de caisse sous une catégorie au compte des prix, sans poste) ou par une pièce de vente (sa catégorie au compte des prix,
// sans poste), comptée à la date de son paiement comme toute pièce (CGI, art. 93, 1 ; `centimesParDateSelon`, le calcul même de la
// 2035). Même classement, même limite : le net de l'exercice, relevé, caisse et pièces additionnés, se juge d'un bloc contre la
// limite ; les encaissements des autres exercices se comptent de même. Sans recette de caisse ni pièce au compte des prix, le
// classement d'hier, au caractère près.

export interface PrixDeCessionEncaisses {
  annee: number
  // Le compte du plan où s'écrit le prix (757000 par défaut).
  compte: string
  // `acceptes` : le net encaissé tient entre zéro et le total des prix ; `au_dela` : il le dépasse, ou il est négatif.
  etat: 'acceptes' | 'au_dela'
  // Les parts du relevé de l'exercice classées au compte des prix sans poste, dans l'ordre reçu : les objets mêmes de la liste.
  parts: readonly PartDuReleve[]
  // Les recettes de caisse de l'exercice au compte des prix sans poste, les objets mêmes de la liste (CONC-SORTIE-Q3).
  recettesDeCaisse: readonly RecetteDeCaisse[]
  // Les parts de l'exercice des pièces de vente au compte des prix sans poste, les objets mêmes de la liste (CONC-SORTIE-Q3).
  pieces: readonly PieceDuPrix[]
  // Leur somme signée, en centimes entiers.
  encaisseCentimes: number
  // Les prix des cessions et des mises au rebut datées de l'exercice, en centimes entiers ; nul quand seuls les prix d'autres
  // exercices couvrent les parts (CONC-SORTIE-Q2).
  totalDesPrixCentimes: number
  // Ce qui reste des prix des autres exercices, leurs encaissements retirés (CONC-SORTIE-Q2), en centimes entiers ; zéro sans eux.
  resteDesAutresExercicesCentimes: number
  // La limite : les prix de l'exercice et ce reste ; jamais nulle ici.
  limiteCentimes: number
}

// La part d'une pièce de vente au compte des prix, à une date de paiement : ce que la 2035 compterait à cette date (le montant
// retenu, hors taxe sur un dossier assujetti, réparti par `centimesParDateSelon`, la part sans date retirée).
export interface PieceDuPrix {
  piece: Piece
  date: string
  centimes: number
}

// Ce que le classement additionne au relevé (CONC-SORTIE-Q3) : obligatoire, pour qu'aucun appelant ne l'oublie.
export interface AutresSourcesDuPrix {
  recettesDeCaisse: readonly RecetteDeCaisse[]
  pieces: readonly PieceDuPrix[]
}

/** Aucune recette de caisse ni pièce de vente : le classement d'hier (un appelant qui ne lit ni l'une ni l'autre le dit). */
export const SANS_AUTRE_SOURCE_DU_PRIX: AutresSourcesDuPrix = { recettesDeCaisse: [], pieces: [] }

/** Une recette de caisse au compte des prix de cession, sans poste de la 2035 — sans juger son exercice. */
export function estUneRecetteDuPrixDeCession(r: RecetteDeCaisse, compteDesPrix: string): boolean {
  return r.poste === null && r.nature === 'recette' && r.compte === compteDesPrix
}

/**
 * Les parts datées des pièces de vente rangées au compte des prix de cession sans poste, par le calcul même de la 2035 : le
 * montant retenu, réparti par date de paiement. Une pièce sans montant lisible n'en a pas (la 2035 la dit sans montant), ni la
 * part sans date. `paiementsSeuls` : la règle de la pièce citée par une facture reprise (`resteRegleParSaReprise`).
 */
export function piecesDuPrixDeCession(
  pieces: readonly Piece[],
  categories: readonly Pick<Categorie, 'id' | 'compte_comptable' | 'poste_2035'>[],
  paiements: ReadonlyMap<string, readonly PaiementDePiece[]>,
  assujettiTva: boolean,
  compteDesPrix: string | null,
  paiementsSeuls: (piece: Piece) => boolean,
): PieceDuPrix[] {
  if (compteDesPrix === null) return []
  const duPrix = new Set(categories.filter((c) => !c.poste_2035 && c.compte_comptable === compteDesPrix).map((c) => c.id))
  const parts: PieceDuPrix[] = []
  for (const piece of pieces) {
    if (piece.type_piece !== 'vente' || piece.categorie_id === null || !duPrix.has(piece.categorie_id)) continue
    const montant = montantRetenu(piece, assujettiTva)
    if (montant == null) continue
    for (const x of centimesParDateSelon(piece, montant, paiements.get(piece.id) ?? [], paiementsSeuls(piece))) {
      const centimes = x.centimes - x.centimesSansDate
      if (centimes !== 0) parts.push({ piece, date: x.date, centimes })
    }
  }
  return parts
}

// Les sorties dont le prix s'encaisse. Le retrait n'en est pas (voir plus haut).
const NATURES_ENCAISSEES: ReadonlySet<string> = new Set(['cession', 'mise_au_rebut'])

/** Les prix des cessions et des mises au rebut datées de l'exercice, en centimes entiers ; zéro sans sortie lue. */
export function totalDesPrixDeLExercice(annee: number, sorties: SortiesDuRegistre): number {
  if (sorties.etat !== 'lues') return 0
  return sorties.sorties
    .filter((s) => NATURES_ENCAISSEES.has(s.nature) && anneeDe(s.date_sortie) === annee)
    .reduce((t, s) => t + Math.round(s.prix * 100), 0)
}

/** Les prix de toutes les cessions et mises au rebut du registre, en centimes entiers ; zéro sans sortie lue. */
function totalDesPrixDuDossier(sorties: SortiesDuRegistre): number {
  if (sorties.etat !== 'lues') return 0
  return sorties.sorties.filter((s) => NATURES_ENCAISSEES.has(s.nature)).reduce((t, s) => t + Math.round(s.prix * 100), 0)
}

/** Une part du relevé classée au compte des prix de cession, sans poste de la 2035 — sans juger son exercice. */
export function estUnePartDuPrixDeCession(p: PartDuReleve, compteDesPrix: string): boolean {
  return p.poste === null && p.nature === 'recette' && p.role === null && p.compte === compteDesPrix
}

/**
 * Le classement « prix de cession encaissé » d'un exercice, ou nul quand il n'y en a pas (voir plus haut) : la 2035 le calcule
 * (`calculerDeclaration2035`, `prixDeCessionEncaisses`), la concordance, les préalables et Clôture le lisent sur elle.
 */
export function prixDeCessionEncaisses(
  annee: number,
  parts: readonly PartDuReleve[],
  sorties: SortiesDuRegistre,
  // Le compte du rôle `produits_des_cessions` au plan du dossier ; nul, un plan qui ne le porte pas.
  compteDesPrix: string | null,
  // Les recettes de caisse et les pièces de vente, additionnées au relevé (CONC-SORTIE-Q3).
  autres: AutresSourcesDuPrix,
): PrixDeCessionEncaisses | null {
  if (compteDesPrix === null) return null
  const total = totalDesPrixDeLExercice(annee, sorties)
  const sources = encaissementsDuPrix(parts, autres, compteDesPrix)
  // Les encaissements nets des AUTRES exercices, par exercice, toutes sources additionnées : un exercice au net négatif ne libère rien.
  const parExercice = new Map<number, number>()
  for (const e of sources) {
    const a = anneeDe(e.date)
    if (a !== annee) parExercice.set(a, (parExercice.get(a) ?? 0) + e.centimes)
  }
  const encaisseAilleurs = [...parExercice.values()].reduce((t, c) => t + Math.max(0, c), 0)
  const reste = Math.max(0, totalDesPrixDuDossier(sorties) - total - encaisseAilleurs)
  const limite = total + reste
  if (limite <= 0) return null
  const deLAnnee = sources.filter((e) => anneeDe(e.date) === annee)
  if (deLAnnee.length === 0) return null
  const encaisse = deLAnnee.reduce((t, e) => t + e.centimes, 0)
  return {
    annee, compte: compteDesPrix, etat: encaisse >= 0 && encaisse <= limite ? 'acceptes' : 'au_dela',
    parts: deLAnnee.flatMap((e) => (e.part ? [e.part] : [])),
    recettesDeCaisse: deLAnnee.flatMap((e) => (e.recette ? [e.recette] : [])),
    pieces: deLAnnee.flatMap((e) => (e.piece ? [e.piece] : [])),
    encaisseCentimes: encaisse, totalDesPrixCentimes: total, resteDesAutresExercicesCentimes: reste, limiteCentimes: limite,
  }
}

// Chaque encaissement au compte des prix, toutes sources : sa date et ses centimes signés, et l'objet d'où il vient.
interface EncaissementDuPrix {
  date: string
  centimes: number
  part?: PartDuReleve
  recette?: RecetteDeCaisse
  piece?: PieceDuPrix
}
function encaissementsDuPrix(parts: readonly PartDuReleve[], autres: AutresSourcesDuPrix, compteDesPrix: string): EncaissementDuPrix[] {
  return [
    ...parts.filter((p) => estUnePartDuPrixDeCession(p, compteDesPrix))
      .map((p) => ({ date: p.ligne.date, centimes: Math.round(p.montantPoste * 100), part: p })),
    ...autres.recettesDeCaisse.filter((r) => estUneRecetteDuPrixDeCession(r, compteDesPrix))
      .map((r) => ({ date: r.date, centimes: r.htCentimes, recette: r })),
    ...autres.pieces.map((x) => ({ date: x.date, centimes: x.centimes, piece: x })),
  ]
}

/** Combien de sources un classement couvre : mouvements, recettes de caisse et parts de pièces. */
export function nombreDeSourcesDuPrix(c: PrixDeCessionEncaisses): number {
  return c.parts.length + c.recettesDeCaisse.length + c.pieces.length
}

/** Les dates des sources d'un classement, pour l'exercice d'un point. */
export function datesDesSourcesDuPrix(c: PrixDeCessionEncaisses): string[] {
  return [...c.parts.map((p) => p.ligne.date), ...c.recettesDeCaisse.map((r) => r.date), ...c.pieces.map((x) => x.date)]
}

/**
 * Les classements des exercices non validés du dossier, du plus ancien au plus récent : ce que la Vue d'ensemble dit. Un
 * exercice validé est figé, sa 2035 remise : il ne se dit plus.
 */
export function prixDeCessionDuDossier(
  parts: readonly PartDuReleve[],
  sorties: SortiesDuRegistre,
  compteDesPrix: string | null,
  anneesValidees: readonly number[],
  autres: AutresSourcesDuPrix,
): PrixDeCessionEncaisses[] {
  if (compteDesPrix === null || sorties.etat !== 'lues') return []
  const annees = [...new Set(encaissementsDuPrix(parts, autres, compteDesPrix).map((e) => anneeDe(e.date)))]
    .filter((a) => !anneesValidees.includes(a))
    .sort((a, b) => a - b)
  return annees.map((a) => prixDeCessionEncaisses(a, parts, sorties, compteDesPrix, autres))
    .filter((c): c is PrixDeCessionEncaisses => c !== null)
}

/**
 * Les mouvements et les parts ventilées qu'un classement couvre (accepté ou au-delà), retirés de ce que « catégorie sans poste »
 * juge : leur catégorie n'a pas de poste PAR CONSTRUCTION, et « Compléter le poste 2035 » compterait le prix deux fois. Les autres
 * catégories d'un mouvement ventilé restent jugées ; un mouvement au 757 qu'aucun classement ne couvre aussi.
 */
export function sourcesHorsDuPrixDeCession<
  L extends { id: string; categorie_id: string | null },
  V extends { ligne_bancaire_id: string; categorie_id: string | null },
  P extends { id: string; categorie_id: string | null },
  O extends { id: string; categorie_id: string | null },
>(
  classements: readonly PrixDeCessionEncaisses[],
  lignes: readonly L[],
  ventilations: readonly V[],
  categories: readonly { id: string; compte_comptable: string | null; poste_2035: string | null }[],
  // Les pièces et les opérations de caisse que la liste juge (CONC-SORTIE-Q3) : une pièce dont une part est couverte, une
  // recette couverte, sous une catégorie au compte des prix sans poste, n'y sont plus.
  pieces: readonly P[],
  operationsDeCaisse: readonly O[],
): { lignes: L[]; ventilations: V[]; pieces: P[]; operationsDeCaisse: O[] } {
  if (classements.length === 0) return { lignes: [...lignes], ventilations: [...ventilations], pieces: [...pieces], operationsDeCaisse: [...operationsDeCaisse] }
  const couvertes = new Set(classements.flatMap((c) => [
    ...c.parts.map((p) => p.ligne.id), ...c.recettesDeCaisse.map((r) => r.operationId), ...c.pieces.map((x) => x.piece.id),
  ]))
  const comptes = new Set(classements.map((c) => c.compte))
  const duPrix = new Set(categories.filter((c) => c.poste_2035 === null && c.compte_comptable !== null && comptes.has(c.compte_comptable)).map((c) => c.id))
  const couverte = (id: string, categorieId: string | null) => couvertes.has(id) && categorieId !== null && duPrix.has(categorieId)
  return {
    lignes: lignes.filter((l) => !couverte(l.id, l.categorie_id)),
    ventilations: ventilations.filter((v) => !couverte(v.ligne_bancaire_id, v.categorie_id)),
    pieces: pieces.filter((p) => !couverte(p.id, p.categorie_id)),
    operationsDeCaisse: operationsDeCaisse.filter((o) => !couverte(o.id, o.categorie_id)),
  }
}

const euros = (centimes: number) => formatMoney(centimes / 100)

/** Le gabarit du préalable et du point de la Vue d'ensemble d'un classement accepté (accordé par le nombre de mouvements). */
export const MESSAGE_DES_PRIX_DE_CESSION_ENCAISSES =
  'mouvement[s] du relevé rangé[s] en « prix de cession encaissé » : ni recette ni exclusion de la 2035 — la plus ou moins-value de la sortie [le|les] porte (CB ou CK). Dans la limite des prix des cessions de l’exercice, [il ne retient|ils ne retiennent] pas la validation.'

/** Le gabarit du point de la Vue d'ensemble d'un classement au-delà du total (accordé par le nombre de mouvements). */
export const MESSAGE_DES_PRIX_DE_CESSION_AU_DELA =
  'mouvement[s] classé[s] au compte des prix de cession au-delà des prix des cessions de [son|leur] exercice : la validation [le|les] retient'

/**
 * Où Banque les montre (VUE-Q3, lib/filtreDeBanqueDemande.ts) : un mouvement classé par sa catégorie est rapproché, et « Non
 * rapprochés », le filtre par défaut, ne le montrerait pas.
 */
export const DANS_BANQUE_LES_RAPPROCHES = 'Dans Banque, filtre « Rapprochés ».'

/** Le motif d'une part au-delà, dans la carte des mouvements absents du récapitulatif (Clôture). */
export const RAISON_DU_PRIX_AU_DELA = 'prix de cession encaissé au-delà des prix des cessions de l’exercice'

/**
 * Le gabarit d'un point (accepté ou au-delà) selon ses sources : celui d'hier quand le relevé seul porte le prix ; sinon
 * « encaissement[s] », la caisse ou une pièce de vente n'étant pas un mouvement (CONC-SORTIE-Q3).
 */
export function gabaritDesPrixDeCession(classements: readonly PrixDeCessionEncaisses[], gabarit: string): string {
  if (classements.every((c) => c.recettesDeCaisse.length === 0 && c.pieces.length === 0)) return gabarit
  return gabarit.replace('mouvement[s] du relevé rangé[s]', 'encaissement[s] (relevé, caisse ou pièce de vente) rangé[s]')
    .replace('mouvement[s] classé[s]', 'encaissement[s] (relevé, caisse ou pièce de vente) classé[s]')
}

// Ce que la caisse et les pièces de vente apportent à un classement, dit ; rien sans elles (la phrase d'hier).
function autresSourcesDites(c: PrixDeCessionEncaisses): string {
  const morceaux: string[] = []
  if (c.recettesDeCaisse.length > 0) {
    const t = c.recettesDeCaisse.reduce((s, r) => s + r.htCentimes, 0)
    morceaux.push(`${accorder(c.recettesDeCaisse.length, 'recette')} de caisse (${euros(t)}, onglet Caisse)`)
  }
  if (c.pieces.length > 0) {
    const t = c.pieces.reduce((s, x) => s + x.centimes, 0)
    morceaux.push(`${accorder(new Set(c.pieces.map((x) => x.piece.id)).size, 'pièce')} de vente (${euros(t)}, onglet Justificatifs)`)
  }
  return morceaux.length === 0 ? '' : ` Dont ${morceaux.join(' et ')}.`
}

/** Ce qu'un classement accepté encaisse, contre le total des prix de son exercice. */
export function detailDuPrixDeCessionEncaisse(c: PrixDeCessionEncaisses): string {
  return `${c.annee} : ${euros(c.encaisseCentimes)} encaissés au ${c.compte}, pour ${limiteDite(c)}.${autresSourcesDites(c)}`
}

// La limite d'un classement, dite : les prix de l'exercice, et le reste des autres exercices quand il y en a (CONC-SORTIE-Q2) — la
// phrase d'hier, au caractère près, sans lui.
function limiteDite(c: PrixDeCessionEncaisses): string {
  const del = `de prix des cessions et des mises au rebut de l’exercice`
  if (c.resteDesAutresExercicesCentimes === 0) return `${euros(c.totalDesPrixCentimes)} ${del}`
  return `${euros(c.totalDesPrixCentimes)} ${del} et ${euros(c.resteDesAutresExercicesCentimes)} de prix d’autres exercices pas encore encaissés`
}

/** De combien un classement au-delà dépasse le total des prix de son exercice, et ce qui le corrige. */
export function detailDuPrixDeCessionAuDela(c: PrixDeCessionEncaisses): string {
  const net = c.encaisseCentimes < 0
    ? `un net de ${euros(c.encaisseCentimes)} — un rejet ou un remboursement sans le prix qu’il défait —`
    : `${euros(c.encaisseCentimes)} encaissés, ${euros(c.encaisseCentimes - c.limiteCentimes)} de trop,`
  const pour = c.resteDesAutresExercicesCentimes === 0
    ? `${euros(c.totalDesPrixCentimes)} de prix des cessions et des mises au rebut`
    : limiteDite(c)
  const seulReleve = c.recettesDeCaisse.length === 0 && c.pieces.length === 0
  const qui = seulReleve ? accorderLeGroupe(c.parts.length, `mouvement[s] de ${c.annee} classé[s] au ${c.compte}`)
    : accorderLeGroupe(nombreDeSourcesDuPrix(c), `encaissement[s] de ${c.annee} (relevé, caisse ou pièce de vente) classé[s] au ${c.compte}`)
  return `Dont ${qui} sans poste au-delà des prix des cessions de l’exercice : ${net} pour ${pour}. Le registre ou le classement se corrige : le prix d’une sortie qui manque, ou ${seulReleve ? 'un crédit' : 'un encaissement'} qui n’est pas un prix de cession.${autresSourcesDites(c)}`
}
