import { formatDate, formatMoney } from './format'
import type { Piece, PieceHorsDeFrance, StatutTva } from './types'
import { estFigee } from './validationExercice'

// L'AUTOLIQUIDATION D'UN SERVICE ACHETÉ HORS DE FRANCE PAR UN DOSSIER EXONÉRÉ OU EN FRANCHISE (TVACMP-Q2 (B), décision du cabinet
// du 08/12/2026 : « une attention de la Vue d'ensemble pour chaque achat de service hors de France d'un dossier exonéré ou en
// franchise, avec le montant de la TVA à déclarer, sans écriture » ; docs/referentiel/comparaison-3-tva.txt, rang 2).
//
// LA RÈGLE. Un service rendu à un assujetti se taxe là où le preneur est établi (CGI, art. 259, 1°) ; quand le prestataire n'est
// pas établi en France, la TVA est due par le preneur assujetti (CGI, art. 283, 2) — le franchisé et l'exonéré compris : un
// numéro de TVA est attribué « à tout assujetti preneur d'une prestation de services au titre de laquelle il est redevable de la
// taxe en France » (BOI-TVA-DECLA-20-10-20, § 40, version du 16/02/2022, relu le 09/12/2026), qui autoliquide la taxe au taux en
// vigueur et la déclare (même BOI, § 170). Le franchisé et l'exonéré ne la déduisent pas : ils « ne réalisent pas d'opérations
// leur ouvrant droit à déduction » (même BOI, § 20). Les art. 259 et 283 n'ont pas été rouverts sur Légifrance (refusé à cet
// environnement) : ils sont cités par la fiche du cabinet et par lib/statutTva.ts. La TVA passe au CIBS le 01/01/2027 ; l'article
// correspondant n'a pas été relu.
//
// CE QUE L'APPLICATION FAISAIT. L'onglet TVA le dit d'une phrase (`declarationDuNonRedevable`, lib/statutTva.ts) ; la fiche
// « fournisseur établi hors de France » d'une pièce (lib/piecesHorsDeFrance.ts) garde ce que le cabinet a saisi, dont la nature de
// l'achat et l'autoliquidation, sans rien calculer. Ce module ne change aucun calcul ni aucune écriture : il NOMME chaque achat que
// cette fiche décrit, et en chiffre la TVA quand il le peut sans deviner.
//
// CE QUI EST NOMMÉ : la fiche COURANTE (qu'aucune autre ne remplace) et non retirée d'une pièce du dossier, dont la nature est
// « services » ou « mixte » et dont le cabinet a dit que le dossier l'autoliquide (`autoliquidation`), dans un dossier `exonere` ou
// `franchise` ; rien d'une pièce d'un exercice validé (figé, aucun geste ne l'éteindrait). Le pays vient de la fiche, que la base
// tient (jamais la France, Monaco ni l'outre-mer) : rien ne se déduit d'un nom. Une fiche qui dit « pas d'autoliquidation » n'est pas
// nommée : c'est le jugement du cabinet (un service taxé ailleurs, art. 259 A), que l'attention ne remet pas en cause.
//
// LE MONTANT. La TVA d'une FACTURE (380) de SERVICES se chiffre au TAUX NORMAL, 20 % (CGI, art. 278, non rouvert ici), sur le
// montant de la pièce en euros (`montant_ttc` : la fiche refuse une pièce qui porte une TVA, son TTC est donc sa base), en
// centimes entiers, arrondi au centime. Le taux d'un service qui relèverait d'un autre taux, ou d'une exonération en France, ne se
// devine pas : le détail le dit. Ne se chiffre pas, et le dit : un achat MIXTE (la part des services n'est pas séparée), un AVOIR
// (381 : il réduit la TVA de la facture qu'il corrige), une pièce en devise sans montant en euros.

/** Le taux normal, en pour cent (CGI, art. 278). */
export const TAUX_NORMAL = 20

export type PieceDeLAutoliquidation = Pick<Piece, 'id' | 'date_piece' | 'montant_ttc'>
export type FicheDeLAutoliquidation = Pick<PieceHorsDeFrance, 'id' | 'piece_id' | 'remplace_id' | 'retire_le' | 'type_document' | 'pays' | 'nature' | 'autoliquidation'>

/** Ce que la Vue d'ensemble lit des fiches : lues en entier, ou leur motif. Nulle hors d'un dossier exonéré ou en franchise. */
export type FichesDeLAutoliquidation =
  | { etat: 'lues'; fiches: readonly FicheDeLAutoliquidation[] }
  | { etat: 'partielles'; motif: string }

/** Pourquoi la TVA d'un achat nommé n'est pas chiffrée. */
export type SansMontant = 'mixte' | 'avoir' | 'montant_non_lu'

export interface AchatAAutoliquider {
  pieceId: string
  date: string | null
  pays: string
  // La TVA au taux normal, en centimes ; nulle quand elle ne se chiffre pas (`sansMontant`).
  tvaCentimes: number | null
  sansMontant: SansMontant | null
}

/** La TVA au taux normal d'un montant en euros, en centimes entiers (arrondi au centime le plus proche). */
export function tvaAuTauxNormalEnCentimes(baseEuros: number): number {
  const base = Math.round(baseEuros * 100)
  return Math.round((base * TAUX_NORMAL) / 100)
}

/** Les achats de services hors de France à autoliquider, triés par date (sans date en fin), puis par pièce. Vide hors d'un dossier
 *  exonéré ou en franchise, et sur des fiches que la lecture n'a pas rendues en entier (l'appelant le dit à part). */
export function achatsAAutoliquider(entrees: {
  statut: StatutTva | null
  fiches: FichesDeLAutoliquidation | null
  // Les pièces du dossier, validées et à valider : la TVA est due que la pièce soit validée ou non. Sans valeur par défaut.
  pieces: readonly PieceDeLAutoliquidation[]
  frontiere: string | null
}): AchatAAutoliquider[] {
  if (entrees.statut !== 'exonere' && entrees.statut !== 'franchise') return []
  if (entrees.fiches === null || entrees.fiches.etat !== 'lues') return []
  const fiches = entrees.fiches.fiches
  const remplacees = new Set(fiches.map((f) => f.remplace_id).filter((id): id is string => id !== null))
  const pieces = new Map(entrees.pieces.map((p) => [p.id, p]))
  const trouves: AchatAAutoliquider[] = []
  for (const f of fiches) {
    if (remplacees.has(f.id) || f.retire_le !== null) continue
    if (!f.autoliquidation || (f.nature !== 'services' && f.nature !== 'mixte')) continue
    const piece = pieces.get(f.piece_id)
    // Une pièce que la lecture n'a pas rendue (retirée depuis) ne se dit pas : rien ne la date.
    if (piece === undefined) continue
    if (piece.date_piece !== null && estFigee(piece.date_piece, entrees.frontiere)) continue
    const sansMontant: SansMontant | null = f.nature === 'mixte' ? 'mixte'
      : f.type_document !== '380' ? 'avoir'
        : piece.montant_ttc === null || !Number.isFinite(piece.montant_ttc) || piece.montant_ttc <= 0 ? 'montant_non_lu'
          : null
    trouves.push({
      pieceId: piece.id, date: piece.date_piece, pays: f.pays,
      tvaCentimes: sansMontant === null ? tvaAuTauxNormalEnCentimes(piece.montant_ttc as number) : null,
      sansMontant,
    })
  }
  return trouves.sort((a, b) => {
    if (a.date !== b.date) return a.date === null ? 1 : b.date === null ? -1 : a.date < b.date ? -1 : 1
    return a.pieceId < b.pieceId ? -1 : a.pieceId > b.pieceId ? 1 : 0
  })
}

// ── Les mots de la Vue d'ensemble ──────────────────────────────────────────────────────────────────────────────────────

/** Le libellé du point, en gabarit (lib/pluriel.ts). */
export const LIBELLE_AUTOLIQUIDATION_HORS_DE_FRANCE =
  'achat[s] de services à un fournisseur établi hors de France — la TVA en est due par le dossier, même exonéré ou en franchise'

/** Combien d'achats le détail nomme un à un. */
export const ACHATS_A_AUTOLIQUIDER_NOMMES = 5

const RAISON_SANS_MONTANT: Record<SansMontant, string> = {
  mixte: 'biens et services, la part des services non séparée',
  avoir: 'un avoir, qui réduit la TVA de la facture qu’il corrige',
  montant_non_lu: 'montant en euros non lu',
}

/** La ligne sous le libellé : la règle, le montant, ce qui ne se chiffre pas, sans fournisseur ni numéro de facture. */
export function detailDesAchatsAAutoliquider(achats: readonly AchatAAutoliquider[]): string | undefined {
  if (achats.length === 0) return undefined
  const nommes = achats.slice(0, ACHATS_A_AUTOLIQUIDER_NOMMES).map((a) => {
    const quand = a.date === null ? 'sans date' : `du ${formatDate(a.date)}`
    const combien = a.tvaCentimes !== null ? `TVA de ${formatMoney(a.tvaCentimes / 100)} au taux normal`
      : `TVA non chiffrée : ${RAISON_SANS_MONTANT[a.sansMontant as SansMontant]}`
    return `la pièce ${quand} (pays ${a.pays}, ${combien})`
  })
  const reste = achats.length - nommes.length
  const chiffres = achats.filter((a) => a.tvaCentimes !== null)
  const total = chiffres.reduce((s, a) => s + (a.tvaCentimes as number), 0)
  const totalDit = chiffres.length > 1 ? ` Au taux normal, les ${chiffres.length} achats chiffrés portent ${formatMoney(total / 100)} de TVA à déclarer.` : ''
  return 'Un service acheté à un prestataire établi hors de France est taxé en France chez le preneur assujetti, qui en doit la '
    + 'TVA (autoliquidation : CGI, art. 259, 1° et art. 283, 2 ; BOI-TVA-DECLA-20-10-20, § 40 et § 170) ; exonéré ou en '
    + 'franchise, il la déclare sans pouvoir la déduire (même BOI, § 20). Le montant est calculé au taux normal de 20 % sur le '
    + 'montant de la pièce en euros ; un service soumis à un autre taux, ou exonéré en France, en change le montant. L’application '
    + `n’écrit rien et ne prépare pas cette déclaration. Vérifiez : ${nommes.join(' ; ')}${reste > 0 ? ` ; et ${reste} de plus` : ''}.`
    + totalDit
}

/** Le libellé du point quand les fiches ne sont pas lues en entier : rien ne s'affirme, le silence se dit. */
export function libelleDesFichesPartielles(motif: string): string {
  return `Les fiches des achats hors de France n’ont pas été lues en entier (${motif}) : l’autoliquidation de leur TVA n’est pas vérifiée`
}
