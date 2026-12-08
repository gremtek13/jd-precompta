import { mouvementsAffectes, natureDuCompte, type MouvementBancaire } from './affectationBanque'
import { formatDate, formatMoney } from './format'
import type { Categorie, ModeComptable, Piece, VentilationBancaire } from './types'
import { estFigee } from './validationExercice'
import { partsDesVentilations } from './ventilationBanque'

// L'INDEMNITÉ JOURNALIÈRE D'UNE AFFECTION DE LONGUE DURÉE (référentiel des règles, NOT-075 et SAN-044 ; comparaison n° 8, « À
// produire d'abord », rang 09 ; comparaison n° 6, rang 03, COTIS6-Q1).
//
// LA RÈGLE. Les indemnités journalières « versées par les organismes de sécurité sociale » « à des personnes atteintes d'une
// affection comportant un traitement prolongé et une thérapeutique particulièrement coûteuse » « ne sont pas prises en compte pour
// la détermination du revenu imposable de leur bénéficiaire » (CGI, art. 154 bis A, second alinéa, issu de l'art. 78 de la loi
// n° 2015-1785 du 29 décembre 2015, pour les exercices ouverts à compter du 1er janvier 2017 : BOFiP, ACTU-2016-00050, relu le
// 04/12/2026). La notice de la 2035 le redit sous la ligne 6, « Gains divers » (2035-NOT-SD, renvoi 5) : y entrent les prestations
// en espèces du régime d'assurance maladie et maternité des non-salariés, sauf ces indemnités-là.
//
// CE QUE L'APPLICATION FAIT. Le poste « Indemnités journalières » porte tout en AF, et en DB (lib/cases2035.ts) : rien ne distingue
// l'indemnité d'une affection de longue durée, que ni le relevé ni la catégorie ne disent, et le bénéfice est surévalué d'autant.
// Ce module ne change AUCUN calcul (rien n'établit qu'une indemnité est celle d'une affection de longue durée, et l'application ne
// devine pas) : il NOMME les indemnités journalières que la 2035 compte, une fois par élément, pour que le cabinet pose la question
// au praticien. Une attention, jamais un préalable, sans seuil de montant (COTIS6-Q1 (A) : toute indemnité ; une affection de longue
// durée n'a pas de montant à elle). Le détail dit aussi qu'une indemnité d'un contrat Madelin reste imposable (COTIS6Q1-Q1 (B)).
//
// CE QUI EST NOMMÉ : un mouvement AFFECTÉ à une catégorie de produit (classe 7) au poste « Indemnités journalières », ou VENTILÉ avec
// une part sur l'une d'elles (un par mouvement) ; une pièce validée qui compte, sous une telle catégorie (l'appelant l'a choisie).
// Rien d'un exercice validé (figé, aucun geste ne l'éteindrait), rien en engagement (la règle s'y applique hors des comptes, dans
// la liasse), et rien sur des ventilations lues en partie (l'appelant tait le point). Jamais un libellé de banque, un tiers ni un
// nom de fichier : la date, le montant et la catégorie.

/** Le poste de la 2035 des indemnités journalières (AF, et DB) : celui de `RATTACHEMENTS`, lib/cases2035.ts. */
export const POSTE_DES_INDEMNITES_JOURNALIERES = 'Indemnités journalières'

export type PieceDeLIndemnite = Pick<Piece, 'id' | 'date_piece' | 'categorie_id' | 'montant_ttc'>

/** Une indemnité journalière comptée : un mouvement ou une pièce, sa date, son montant (positif), sa catégorie. */
export interface IndemniteJournaliere {
  sorte: 'mouvement' | 'piece'
  id: string
  date: string | null
  montant: number | null
  categorie: string
}

export interface EntreesDesIndemnitesJournalieres {
  mode: ModeComptable
  lignes: readonly MouvementBancaire[]
  ventilations: readonly VentilationBancaire[]
  categories: readonly Categorie[]
  // Les pièces validées QUI COMPTENT : l'appelant les choisit. Sans valeur par défaut.
  pieces: readonly PieceDeLIndemnite[]
  // L'assujettissement ne décide de rien ici ; les fonctions des parts l'exigent.
  assujettiTva: boolean
  frontiere: string | null
}

const estDuPoste = (c: Categorie) => c.poste_2035 === POSTE_DES_INDEMNITES_JOURNALIERES

/** Les indemnités journalières que la 2035 compte hors d'un exercice validé, triées par date (sans date en fin), puis identifiant. */
export function indemnitesJournalieresAVerifier(entrees: EntreesDesIndemnitesJournalieres): IndemniteJournaliere[] {
  if (entrees.mode !== 'tresorerie') return []
  const trouvees = new Map<string, IndemniteJournaliere>()
  const parts = [
    ...mouvementsAffectes(entrees.lignes, entrees.categories, entrees.assujettiTva),
    ...partsDesVentilations(entrees.lignes, entrees.ventilations, entrees.categories, entrees.assujettiTva),
  ]
  for (const p of parts) {
    if (p.nature !== 'recette' || !estDuPoste(p.categorie) || estFigee(p.ligne.date, entrees.frontiere)) continue
    const cle = `mouvement:${p.ligne.id}`
    if (trouvees.has(cle)) continue
    trouvees.set(cle, { sorte: 'mouvement', id: p.ligne.id, date: p.ligne.date, montant: Math.abs(p.ligne.montant), categorie: p.categorie.libelle })
  }
  const parId = new Map(entrees.categories.map((c) => [c.id, c]))
  for (const piece of entrees.pieces) {
    const categorie = piece.categorie_id ? parId.get(piece.categorie_id) : undefined
    if (!categorie || !estDuPoste(categorie) || natureDuCompte(categorie.compte_comptable) !== 'recette') continue
    if (piece.date_piece !== null && estFigee(piece.date_piece, entrees.frontiere)) continue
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
export const LIBELLE_INDEMNITES_JOURNALIERES_A_VERIFIER =
  'indemnité[s] journalière[s] comptée[s] en recette — celle d’une affection de longue durée n’est pas imposable'

/** Combien d'indemnités le détail nomme une à une. */
export const INDEMNITES_NOMMEES = 5

/** L'onglet où le geste commence : Banque dès qu'un mouvement est nommé, sinon les pièces. */
export function cibleDesIndemnitesJournalieres(indemnites: readonly IndemniteJournaliere[]): 'banque' | 'pieces' {
  return indemnites.some((i) => i.sorte === 'mouvement') ? 'banque' : 'pieces'
}

/** COTIS6Q1-Q1 (B), réponse du cabinet du 08/12/2026 : ce que le BOFiP établit pour un contrat Madelin, et rien de plus — la seconde
 *  exception de la fiche COTIS6-Q1 (un contrat facultatif dont les primes n'ont pas été déduites) n'a aucune source publique. */
export const PHRASE_DU_CONTRAT_MADELIN = 'Les indemnités versées par un contrat d’assurance de groupe « Madelin » restent '
  + 'imposables, même si la déduction de ses primes a été plafonnée (BOI-BNC-BASE-40-60-50-30, § 10).'

/** La ligne sous le libellé : la règle, la question à poser, et les premières, sans libellé de banque, tiers ni nom de fichier. */
export function detailDesIndemnitesJournalieres(indemnites: readonly IndemniteJournaliere[]): string | undefined {
  if (indemnites.length === 0) return undefined
  const nommees = indemnites.slice(0, INDEMNITES_NOMMEES).map((i) => {
    const quoi = i.sorte === 'mouvement' ? 'le mouvement' : 'la pièce'
    const quand = i.date === null ? 'sans date' : `du ${formatDate(i.date)}`
    const combien = i.montant === null ? 'montant non lu' : formatMoney(i.montant)
    return `${quoi} ${quand} (${combien}, catégorie « ${i.categorie} »)`
  })
  const reste = indemnites.length - nommees.length
  return 'Les indemnités journalières versées par la sécurité sociale au titre d’une affection comportant un traitement prolongé et '
    + 'une thérapeutique particulièrement coûteuse (affection de longue durée) ne sont pas prises en compte pour le revenu imposable '
    + '(CGI, art. 154 bis A ; notice 2035, renvoi 5) ; la 2035 les compte ici en gains divers (AF). Demandez au praticien si une '
    + 'indemnité relève d’une affection de longue durée : elle se classe alors hors des recettes, au compte de l’exploitant. '
    + `${PHRASE_DU_CONTRAT_MADELIN} Vérifiez : ${nommees.join(' ; ')}${reste > 0 ? ` ; et ${reste} de plus` : ''}.`
}
