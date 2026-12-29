import { mouvementsAffectes, natureDuCompte, type MouvementBancaire } from './affectationBanque'
import { sansAccents } from './amendesEnCharge'
import { formatDate, formatMoney } from './format'
import type { Categorie, ModeComptable, Piece, VentilationBancaire } from './types'
import { estFigee } from './validationExercice'
import { partsDesVentilations } from './ventilationBanque'

// LES INDEMNITÉS JOURNALIÈRES RANGÉES EN « GAINS DIVERS » (IJ-GAINS-Q1 (A), réponse du cabinet du 27/12/2026 ; la relecture du
// 26/12/2026).
//
// LE DÉFAUT. Jusqu'au 29/12/2026, la seule catégorie commune dont le libellé nommait des indemnités était « Gains divers
// (indemnités, remboursements d'assurance) », au poste « Gains divers » : la 2035 compte la recette en AF, mais pas en DB (lib/cases2035.ts, `RATTACHEMENTS` :
// seul le poste « Indemnités journalières » porte DB). Le revenu brut social (DD) garde alors les indemnités journalières, et les
// cotisations estimées avec ; l'attention de l'affection de longue durée (`indemnites-journalieres-a-verifier`, NOT-075,
// lib/indemnitesJournalieresDUneAld.ts), qui ne lit que le poste « Indemnités journalières », ne les voit pas non plus.
//
// CE QUE L'APPLICATION FAIT. Ce module ne change aucun calcul : il NOMME les recettes rangées sous une catégorie au poste « Gains
// divers » qui portent la marque d'une indemnité journalière, pour que le cabinet les range sous une catégorie au poste « Indemnités
// journalières » (la catégorie commune de ce nom, « Indemnités journalières », compte 758100, posée en base le 29/12/2026 par le
// cabinet sur IJ-GAINS-Q2 (A) — supabase/schema/reprise/categories_communes.sql —, ou une catégorie du dossier). Une attention, jamais un préalable : un mot ne prouve rien. Les deux attentions ne se doublent pas : l'une
// lit le poste « Gains divers », l'autre le poste « Indemnités journalières » ; une recette reclassée passe de l'une à l'autre.
//
// LA MARQUE : un mot entier, sans tenir compte de la casse ni des accents — « CPAM », « IJ », « indemnité(s) journalière(s) » et
// ses abréviations de relevé (« IND JOURN », « IND. JOURNALIERES », « INDEMN JOURN ») — dans le libellé du relevé d'un mouvement
// (jamais dit à l'écran), dans le tiers lu ou le nom du fichier d'une pièce (jamais dits non plus), ou dans le libellé d'un
// mouvement qui paie la pièce.
//
// CE QUI EST NOMMÉ : un mouvement AFFECTÉ à une catégorie de produit (classe 7) au poste « Gains divers », ou VENTILÉ avec une part
// sur l'une d'elles (un par mouvement) ; une pièce validée qui compte, sous une telle catégorie (l'appelant l'a choisie). Rien d'un
// exercice validé (figé, aucun geste ne l'éteindrait), rien en engagement (DB est une case de la 2035, d'un BNC en trésorerie), et
// rien sur des ventilations lues en partie (l'appelant tait le point). Jamais un libellé de banque, un tiers ni un nom de fichier :
// la date, le montant et la catégorie.

/** Le poste de la 2035 des gains divers (AF seul) : celui de `RATTACHEMENTS`, lib/cases2035.ts. */
export const POSTE_DES_GAINS_DIVERS = 'Gains divers'

/** Les mots qui marquent une indemnité journalière, en mots entiers, sur un texte sans accents (`sansAccents`). */
const MARQUES_D_INDEMNITE = /\b(cpam|ij|ind(?:emnites?|emn|\.)?\s*journ(?:alieres?)?)\b/

/** Un texte porte-t-il la marque d'une indemnité journalière ? */
export function porteLaMarqueDUneIndemnite(texte: string | null | undefined): boolean {
  if (!texte) return false
  return MARQUES_D_INDEMNITE.test(sansAccents(texte))
}

export type PieceDesGainsDivers = Pick<Piece, 'id' | 'date_piece' | 'tiers' | 'nom_fichier' | 'categorie_id' | 'montant_ttc'>

/** Une indemnité probable rangée en gains divers : un mouvement ou une pièce, sa date, son montant (positif), sa catégorie. */
export interface IndemniteEnGainsDivers {
  sorte: 'mouvement' | 'piece'
  id: string
  date: string | null
  montant: number | null
  categorie: string
}

export interface EntreesDesIndemnitesEnGainsDivers {
  mode: ModeComptable
  lignes: readonly MouvementBancaire[]
  ventilations: readonly VentilationBancaire[]
  categories: readonly Categorie[]
  // Les pièces validées QUI COMPTENT : l'appelant les choisit. Sans valeur par défaut.
  pieces: readonly PieceDesGainsDivers[]
  // L'assujettissement ne décide de rien ici ; les fonctions des parts l'exigent.
  assujettiTva: boolean
  frontiere: string | null
}

const estDesGainsDivers = (c: Categorie) => c.poste_2035 === POSTE_DES_GAINS_DIVERS

/** Les recettes en gains divers marquées d'une indemnité journalière, hors d'un exercice validé, triées par date (sans date en
 *  fin), puis par identifiant. */
export function indemnitesJournalieresEnGainsDivers(entrees: EntreesDesIndemnitesEnGainsDivers): IndemniteEnGainsDivers[] {
  if (entrees.mode !== 'tresorerie') return []
  const trouvees = new Map<string, IndemniteEnGainsDivers>()
  const parts = [
    ...mouvementsAffectes(entrees.lignes, entrees.categories, entrees.assujettiTva),
    ...partsDesVentilations(entrees.lignes, entrees.ventilations, entrees.categories, entrees.assujettiTva),
  ]
  for (const p of parts) {
    if (p.nature !== 'recette' || !estDesGainsDivers(p.categorie) || estFigee(p.ligne.date, entrees.frontiere)) continue
    const cle = `mouvement:${p.ligne.id}`
    if (trouvees.has(cle) || !porteLaMarqueDUneIndemnite(p.ligne.libelle) && !porteLaMarqueDUneIndemnite(p.ligne.libelle_brut)) continue
    trouvees.set(cle, { sorte: 'mouvement', id: p.ligne.id, date: p.ligne.date, montant: Math.abs(p.ligne.montant), categorie: p.categorie.libelle })
  }
  const parId = new Map(entrees.categories.map((c) => [c.id, c]))
  const payeesParUnMouvementMarque = new Set<string>()
  for (const l of entrees.lignes) {
    if (l.piece_id && (porteLaMarqueDUneIndemnite(l.libelle) || porteLaMarqueDUneIndemnite(l.libelle_brut))) payeesParUnMouvementMarque.add(l.piece_id)
  }
  for (const piece of entrees.pieces) {
    const categorie = piece.categorie_id ? parId.get(piece.categorie_id) : undefined
    if (!categorie || !estDesGainsDivers(categorie) || natureDuCompte(categorie.compte_comptable) !== 'recette') continue
    if (piece.date_piece !== null && estFigee(piece.date_piece, entrees.frontiere)) continue
    const marquee = porteLaMarqueDUneIndemnite(piece.tiers) || porteLaMarqueDUneIndemnite(piece.nom_fichier)
      || payeesParUnMouvementMarque.has(piece.id)
    if (!marquee) continue
    trouvees.set(`piece:${piece.id}`, {
      sorte: 'piece', id: piece.id, date: piece.date_piece,
      montant: piece.montant_ttc === null ? null : Math.abs(piece.montant_ttc), categorie: categorie.libelle,
    })
  }
  return [...trouvees.values()].sort((a, b) => {
    if (a.date !== b.date) return a.date === null ? 1 : b.date === null ? -1 : a.date < b.date ? -1 : 1
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
}

// ── Les mots de la Vue d'ensemble ──────────────────────────────────────────────────────────────────────────────────────

/** Le libellé du point, en gabarit (lib/pluriel.ts). */
export const LIBELLE_INDEMNITES_EN_GAINS_DIVERS =
  'indemnité[s] journalière[s] probable[s] rangée[s] en gains divers — hors de la case DB'

/** Combien d'indemnités le détail nomme une à une. */
export const INDEMNITES_EN_GAINS_DIVERS_NOMMEES = 5

/** L'onglet où le geste commence : Banque dès qu'un mouvement est nommé, sinon les pièces. */
export function cibleDesIndemnitesEnGainsDivers(indemnites: readonly IndemniteEnGainsDivers[]): 'banque' | 'pieces' {
  return indemnites.some((i) => i.sorte === 'mouvement') ? 'banque' : 'pieces'
}

/** La ligne sous le libellé : ce que la 2035 en fait, le geste, et les premières, sans libellé de banque, tiers ni nom de fichier. */
export function detailDesIndemnitesEnGainsDivers(indemnites: readonly IndemniteEnGainsDivers[]): string | undefined {
  if (indemnites.length === 0) return undefined
  const nommees = indemnites.slice(0, INDEMNITES_EN_GAINS_DIVERS_NOMMEES).map((i) => {
    const quoi = i.sorte === 'mouvement' ? 'le mouvement' : 'la pièce'
    const quand = i.date === null ? 'sans date' : `du ${formatDate(i.date)}`
    const combien = i.montant === null ? 'montant non lu' : formatMoney(i.montant)
    return `${quoi} ${quand} (${combien}, catégorie « ${i.categorie} »)`
  })
  const reste = indemnites.length - nommees.length
  return 'Une recette au poste « Gains divers » compte en AF seulement ; une indemnité journalière y reste donc dans le revenu '
    + 'brut social (DD) et dans les cotisations estimées. Si c’en est une, rangez-la sous une catégorie au poste « Indemnités '
    + 'journalières », que la 2035 porte en AF et en DB. Vérifiez : '
    + `${nommees.join(' ; ')}${reste > 0 ? ` ; et ${reste} de plus` : ''}.`
}
