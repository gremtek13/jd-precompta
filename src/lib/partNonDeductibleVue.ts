// LA PART NON DÉDUCTIBLE D'UNE PIÈCE, À L'ÉCRAN (conception 64, § 8, point 4) : ce que la section de la fiche d'une pièce dit,
// les refus avant le clic sur la saisie TELLE QU'ELLE PART, l'appel qui part et la confirmation qui le nomme. Un module pur : la
// règle vit dans lib/partNonDeductible.ts, les refus de la base dans `REFUS_DES_FONCTIONS_DE_LA_PART`, mot pour mot (leur test les
// confronte au texte de la migration préparée) ; ici, rien n'est recopié à la main d'une règle — seule la LECTURE d'un champ
// (« 3 », « 70 % ») a ses mots à elle. Ni lecture, ni écriture, ni horloge.

import { formatDate, formatMoney } from './format'
import {
  fractionDuPourcentage, partAuCentime, partDesRepas, partDUsageMixte, phraseDeLArrondi, type FractionProfessionnelle,
  type RaisonPartNonDeductible,
} from './partNonDeductible'
import type { Piece } from './types'

/** Les refus des trois fonctions de la migration (`raise exception`), mot pour mot ; `%` y tient la place de ce que la base dit. */
export const REFUS_DES_FONCTIONS_DE_LA_PART = {
  horsDuDossier: "Cette pièce n'est pas d'un dossier que vous suivez.",
  ecritureValidee: "Cette pièce porte une écriture validée de l'exercice % : sa part personnelle ne change plus.",
  immobilisee: "Cette pièce est au registre des immobilisations : elle ne compte pas en charge, aucune part personnelle ne s'y pose.",
  horsDesDepenses: "Une part personnelle ne se pose que sur une dépense : un achat ou une note de frais.",
  avoirDeRepas: "Une note de repas a un montant TTC positif : un avoir ne porte pas de part de repas.",
  nombreDeRepas: 'Le nombre de repas de la note va de 1 à 1000.',
  anneeDuRepas: "Les montants des repas sont ceux de l'année du repas, la date de la pièce (%) : relisez la date ou l'année.",
  montantsDesRepas: "Les montants des repas se donnent en centimes : une valeur du domicile positive, une limite plus haute, d'au plus 1 000 €.",
  partComposee: "La part composée par l'application (% centimes) n'est pas celle que la base calcule (% centimes) : relisez la pièce.",
  zeroEuro: "Une pièce de zéro euro n'a rien à partager.",
  fraction: "La part professionnelle est une fraction strictement entre 0 et 1, d'un dénominateur d'au plus 10000.",
  aucunePart: 'Cette pièce ne porte aucune part personnelle à retirer.',
} as const

/** Le refus de la garde `garder_part_personnelle` qu'une part posée annonce : la fiche ne change plus ce dont elle se calcule. */
export const REFUS_DE_LA_GARDE_SOUS_LA_PART =
  "Cette pièce porte une part personnelle : retirez-la avant de changer son montant, son type ou la date d'un repas, puis posez-la de nouveau."

/** Les colonnes que la section relit de la pièce, par une liste nommée (jamais `*`), le drapeau levé seulement. */
export const COLONNES_DE_LA_PART = [
  'id', 'dossier_id', 'nom_fichier', 'type_piece', 'statut', 'date_piece', 'montant_ttc', 'part_personnelle_raison',
  'part_personnelle_centimes', 'repas_nombre', 'repas_valeur_domicile_centimes', 'repas_limite_centimes', 'usage_pro_numerateur',
  'usage_pro_denominateur', 'part_personnelle_posee_par', 'part_personnelle_posee_le',
] as const

/** La même liste, telle que la lecture la passe à `select` (une chaîne littérale : le client en tire le type des lignes). */
// Une seule chaîne, sans concaténation : `'a' + 'b'` n'est plus un type littéral.
export const SELECTION_DE_LA_PART = 'id, dossier_id, nom_fichier, type_piece, statut, date_piece, montant_ttc, part_personnelle_raison, part_personnelle_centimes, repas_nombre, repas_valeur_domicile_centimes, repas_limite_centimes, usage_pro_numerateur, usage_pro_denominateur, part_personnelle_posee_par, part_personnelle_posee_le'

type ColonnesDeLaPart = (typeof COLONNES_DE_LA_PART)[number]
/** La pièce relue avec sa part : chaque colonne nommée est là (nulle ou non), jamais absente. */
export type PieceEtSaPart = { [K in ColonnesDeLaPart]-?: Exclude<Piece[K], undefined> }

export const LIBELLES_DES_RAISONS: Record<RaisonPartNonDeductible, string> = {
  repas: 'Repas pris sur le lieu d’exercice',
  usage_mixte: 'Dépense à usage mixte',
}

/** Les centimes d'un montant en euros lu en base (numeric(12,2)) ; un montant nul compte zéro, comme la base le refuse. */
export function centimesDuTtc(montant: number | null): number {
  return montant === null ? 0 : Math.round(montant * 100)
}

const euros = (centimes: number) => formatMoney(centimes / 100)

// ─── Ce qui retient les gestes, dans l'ordre de la base ───

export interface GestesDeLaPart {
  /** Pourquoi rien ne se pose, ou null. */
  readonly poser: string | null
  /** Pourquoi la part posée ne se retire pas, ou null. */
  readonly retirer: string | null
}

/**
 * Ce que la base refuserait avant tout calcul, et ce que l'écran retient de plus : une pièce figée par un exercice validé (la
 * phrase de la fiche, `figeePar` : l'année n'y est pas toujours lue), puis une pièce VALIDÉE — l'écran plus strict que la base :
 * la part se pose avant la validation, comme la catégorie ; puis le registre des immobilisations et le type, aux mots de la base.
 */
export function gestesDeLaPart(piece: PieceEtSaPart, contexte: { figeePar: string | null; immobilisee: boolean }): GestesDeLaPart {
  if (contexte.figeePar !== null) {
    const r = `${contexte.figeePar} : cette pièce justifie une écriture validée, sa part personnelle ne change plus.`
    return { poser: r, retirer: r }
  }
  if (piece.statut === 'validee') {
    const r = 'Cette pièce est validée : sa part personnelle se lit ici. Pour la poser, la changer ou la retirer, enregistrez d’abord la pièce sans la valider.'
    return { poser: r, retirer: r }
  }
  const retirer = piece.part_personnelle_raison === null ? REFUS_DES_FONCTIONS_DE_LA_PART.aucunePart : null
  if (contexte.immobilisee) return { poser: REFUS_DES_FONCTIONS_DE_LA_PART.immobilisee, retirer }
  if (piece.type_piece !== 'achat' && piece.type_piece !== 'note_frais') {
    return { poser: REFUS_DES_FONCTIONS_DE_LA_PART.horsDesDepenses, retirer }
  }
  return { poser: null, retirer }
}

// ─── La saisie jugée, et l'appel qui part ───

export type AppelDeLaPart =
  | {
      readonly fonction: 'poser_part_des_repas'
      readonly args: {
        p_piece_id: string; p_nombre: number; p_millesime: number; p_valeur_domicile_centimes: number; p_limite_centimes: number
        p_part_centimes: number
      }
    }
  | {
      readonly fonction: 'poser_part_d_usage_mixte'
      readonly args: { p_piece_id: string; p_numerateur: number; p_denominateur: number; p_part_centimes: number }
    }

export type PartJugee =
  | {
      readonly ok: true
      readonly raison: RaisonPartNonDeductible
      readonly personnelleCentimes: number
      readonly deductibleCentimes: number
      /** La trace du calcul, en clair. */
      readonly detail: string
      readonly phraseArrondi: string | null
      readonly appel: AppelDeLaPart
    }
  /** `vide` : rien n'est encore saisi — une invite, pas une faute. */
  | { readonly ok: false; readonly refus: string; readonly vide: boolean }

const refus = (texte: string, vide = false): PartJugee => ({ ok: false, refus: texte, vide })

/** Une note de repas : le nombre de repas tel qu'il est saisi, les montants de l'année de la date de la pièce. */
export function jugerLesRepas(piece: PieceEtSaPart, saisie: string): PartJugee {
  const texte = saisie.trim()
  if (texte === '') return refus('Saisissez le nombre de repas que la note paie.', true)
  if (!/^\d+$/.test(texte)) return refus('Le nombre de repas s’écrit en chiffres, sans virgule.')
  if (piece.date_piece === null) return refus(REFUS_DES_FONCTIONS_DE_LA_PART.anneeDuRepas.replace('%', 'sans date'))
  const millesime = Number(piece.date_piece.slice(0, 4))
  const nombre = Number(texte)
  const part = partDesRepas({ ttcCentimes: centimesDuTtc(piece.montant_ttc), nombreDeRepas: nombre, millesime })
  if (!part.ok) return refus(part.refus)
  const { montants } = part
  const detail = `${nombre} repas de ${millesime} : la valeur du repas pris au domicile, ${euros(montants.valeurDomicileCentimes)} par repas `
    + `(${euros(part.dontDomicileCentimes)} en tout), et ce qui passe la limite d’un repas normal, ${euros(montants.limiteCentimes)} par `
    + `repas (${euros(part.dontExcedentCentimes)} en tout), restent personnels.`
  return {
    ok: true, raison: 'repas', personnelleCentimes: part.personnelleCentimes, deductibleCentimes: part.deductibleCentimes, detail,
    phraseArrondi: phraseDeLArrondi(part.arrondi),
    appel: {
      fonction: 'poser_part_des_repas',
      args: {
        p_piece_id: piece.id, p_nombre: nombre, p_millesime: millesime, p_valeur_domicile_centimes: montants.valeurDomicileCentimes,
        p_limite_centimes: montants.limiteCentimes, p_part_centimes: part.personnelleCentimes,
      },
    },
  }
}

/** Une dépense mixte : la part professionnelle en pourcentage entier (« 70 », « 70 % »). */
export function jugerLUsageMixte(piece: PieceEtSaPart, saisie: string): PartJugee {
  const texte = saisie.replace(/%/g, '').trim()
  if (texte === '') return refus('Saisissez la part professionnelle, en pourcentage entier (70 pour 70 %).', true)
  if (!/^\d+$/.test(texte)) return refus('La part professionnelle s’écrit en pourcentage entier, sans virgule.')
  const pourcentage = Number(texte)
  // Un pourcentage hors de 1 à 99 passe au module tel quel : son refus est celui de la base, jamais un mot de plus.
  const fraction: FractionProfessionnelle = fractionDuPourcentage(pourcentage) ?? { numerateur: pourcentage, denominateur: 100 }
  const part = partDUsageMixte({ ttcCentimes: centimesDuTtc(piece.montant_ttc), fraction })
  if (!part.ok) return refus(part.refus)
  return {
    ok: true, raison: 'usage_mixte', personnelleCentimes: part.personnelleCentimes, deductibleCentimes: part.deductibleCentimes,
    detail: `Part professionnelle : ${pourcentage} %.`, phraseArrondi: phraseDeLArrondi(part.arrondi),
    appel: {
      fonction: 'poser_part_d_usage_mixte',
      args: { p_piece_id: piece.id, p_numerateur: fraction.numerateur, p_denominateur: fraction.denominateur, p_part_centimes: part.personnelleCentimes },
    },
  }
}

// ─── La part posée, dite ───

export interface PartDite {
  readonly raison: string
  readonly personnelle: string
  readonly deductible: string
  readonly detail: string
  readonly phraseArrondi: string | null
  readonly poseeLe: string
}

/** Ce que la section dit d'une part posée, ou null quand la pièce n'en porte pas. */
export function partDite(piece: PieceEtSaPart): PartDite | null {
  if (piece.part_personnelle_raison === null || piece.part_personnelle_centimes === null) return null
  const ttc = centimesDuTtc(piece.montant_ttc)
  const perso = piece.part_personnelle_centimes
  let detail = ''
  let phraseArrondi: string | null = null
  if (piece.part_personnelle_raison === 'repas') {
    detail = `${piece.repas_nombre ?? '—'} repas ; montants appliqués : ${euros(piece.repas_valeur_domicile_centimes ?? 0)} pour le repas pris `
      + `au domicile, ${euros(piece.repas_limite_centimes ?? 0)} pour la limite d’un repas normal.`
  } else if (piece.usage_pro_numerateur !== null && piece.usage_pro_denominateur !== null) {
    const fraction = { numerateur: piece.usage_pro_numerateur, denominateur: piece.usage_pro_denominateur }
    detail = fraction.denominateur === 100
      ? `Part professionnelle : ${fraction.numerateur} %.`
      : `Part professionnelle : ${fraction.numerateur}/${fraction.denominateur}.`
    phraseArrondi = phraseDeLArrondi(partAuCentime(ttc, fraction).arrondi)
  }
  return {
    raison: LIBELLES_DES_RAISONS[piece.part_personnelle_raison], personnelle: euros(perso), deductible: euros(ttc - perso), detail,
    phraseArrondi, poseeLe: formatDate(piece.part_personnelle_posee_le),
  }
}

// ─── Les confirmations, qui nomment ce qui part ───

/** La saisie que « Remplacer la part » propose : le genre de la part en place et ses valeurs, pour la corriger sans la retaper.
 *  Sans part, aucune raison et des champs vides (PND-RAISON-Q1 (A) : plus « Repas » d'emblée). Une fraction d'usage mixte qui ne s'écrit pas en pourcentage entier (la
 *  saisie n'en connaît pas d'autre) laisse le champ vide : jamais un pourcentage arrondi qui poserait une autre part. */
export interface SaisieDeLaPart {
  /** null : aucune raison choisie (« — choisir — ») ; rien ne se pose tant qu'elle ne l'est pas (PND-RAISON-Q1 (A)). */
  readonly raison: RaisonPartNonDeductible | null
  readonly nombreDeRepas: string
  readonly pourcentage: string
}

export function saisieDeLaPartEnPlace(piece: PieceEtSaPart): SaisieDeLaPart {
  if (piece.part_personnelle_raison === 'usage_mixte') {
    const n = piece.usage_pro_numerateur
    const d = piece.usage_pro_denominateur
    const exact = n !== null && d !== null && d > 0 && (n * 100) % d === 0
    return { raison: 'usage_mixte', nombreDeRepas: '', pourcentage: exact ? String((n * 100) / d) : '' }
  }
  if (piece.part_personnelle_raison === 'repas') {
    return { raison: 'repas', nombreDeRepas: piece.repas_nombre === null ? '' : String(piece.repas_nombre), pourcentage: '' }
  }
  return { raison: null, nombreDeRepas: '', pourcentage: '' }
}

/** Le refus d'une saisie dont la raison n'est pas choisie : une invite, pas une faute. */
export const INVITE_DE_LA_RAISON = 'Choisissez la raison de la part : un repas ou un usage mixte.'

/** La saisie jugée telle qu'elle part : sans raison choisie, rien ne se pose (PND-RAISON-Q1 (A), 20/12/2026 — « Repas » proposé
 *  d'emblée posait le barème des repas sur une facture de téléphone au premier clic distrait). */
export function jugerLaPart(
  piece: PieceEtSaPart, raison: RaisonPartNonDeductible | null, nombreDeRepas: string, pourcentage: string,
): PartJugee {
  if (raison === null) return refus(INVITE_DE_LA_RAISON, true)
  return raison === 'repas' ? jugerLesRepas(piece, nombreDeRepas) : jugerLUsageMixte(piece, pourcentage)
}

export const PHRASE_DE_LA_PART =
  'La part personnelle sort de la charge : un prélèvement de l’exploitant, hors de la 2035, sa TVA comprise ; la part déductible reste au poste de la pièce.'

export function confirmationDeLaPose(piece: PieceEtSaPart, jugee: Extract<PartJugee, { ok: true }>): string {
  const remplace = partDite(piece)
  return `Poser sur « ${piece.nom_fichier} » une part personnelle (${LIBELLES_DES_RAISONS[jugee.raison].toLowerCase()}) : `
    + `${euros(jugee.personnelleCentimes)} personnels, ${euros(jugee.deductibleCentimes)} déductibles sur ${euros(centimesDuTtc(piece.montant_ttc))} TTC. `
    + `${jugee.detail}`
    + (remplace ? ` Elle remplace la part posée le ${remplace.poseeLe} (${remplace.personnelle} personnels).` : '')
    + ` ${PHRASE_DE_LA_PART}`
}

export function confirmationDuRetraitDeLaPart(piece: PieceEtSaPart): string {
  const dite = partDite(piece)
  return `Retirer la part personnelle de « ${piece.nom_fichier} » (${dite ? `${dite.raison.toLowerCase()}, ${dite.personnelle} personnels` : 'aucune'}) ? `
    + `La pièce entière, ${euros(centimesDuTtc(piece.montant_ttc))} TTC, redevient une charge.`
}
