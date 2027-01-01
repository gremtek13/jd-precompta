import { formatDate, formatMoney } from './format'
import { estUnModeDUnMouvement, proposerModeDeReglement } from './modeDeReglement'
import type { LectureDesVentesDuReleve } from './mouvementsDesVentes'
import type { LigneBancaire, ModeComptable } from './types'

// LES CHÈQUES DU PASSAGE D'ANNÉE (référentiel, BNC-027 et BNC-136 ; docs/referentiel/comparaison-1-bnc.txt, rang 06 de « À
// produire d'abord », 04/12/2026).
//
// LA RÈGLE. En comptabilité de trésorerie, une recette se compte à son encaissement, et un chèque est encaissé à la date de sa
// REMISE au bénéficiaire, un virement à la date de son crédit (BOI-BNC-BASE-20-10-10, § 20 à 40, cité par le référentiel,
// BNC-027) ; sous le seuil de l'article 99 du CGI, les recettes et les dépenses peuvent s'inscrire à la date du relevé, mais
// tout doit l'être au plus tard le 31 décembre (BNC-136). Ces deux textes n'ont pas été relus mot à mot ici : la règle est celle
// du référentiel, qui les cite. La dépense réglée par chèque suit la même logique (BNC-136 nomme le chèque « reçu ou émis »).
//
// CE QUE L'APPLICATION FAIT. Elle compte chaque mouvement du relevé à SA date (lib/rattachement.ts) : un chèque reçu le
// 28 décembre et crédité le 4 janvier entre dans l'exercice suivant, sans que rien ne le dise — le cas ordinaire d'un
// praticien payé par chèque. Ce module ne change aucun calcul : il NOMME les chèques du relevé passés dans les premiers jours
// de janvier, pour que le cabinet vérifie leur date de remise (bordereau de remise, talon du chéquier). Une attention, jamais
// un préalable de la validation : le relevé ne dit pas quand le chèque a été reçu, et le cabinet seul en juge.
//
// QUI EST UN CHÈQUE : le mode posé par le cabinet (EXP58-Q1, `mode_reglement`) quand il l'est — « Chèque », ou rien d'autre —,
// sinon la proposition du libellé (`proposerModeDeReglement` : « CHQ 1234567 », « REMISE CHEQUES »), jamais un mot deviné de
// plus. QUI COMPTE : un mouvement qui peut entrer dans la 2035 — ni ignoré, ni virement personnel, ni classé sur un compte de
// bilan —, et qui n'est pas classé par les encaissements d'une facture ni cité par l'un d'eux : le registre date déjà ces
// encaissements à leur remise (VF5, la frontière des encaissements). Ces encaissements lus en partie, un mouvement que l'un
// d'eux citerait ne s'écarte pas : le point peut en compter un de trop, jamais en taire un.
//
// QUELS EXERCICES : celui qui précède le mois de janvier du mouvement, tant qu'il n'est pas validé — validé, il est figé, et
// l'attention ne serait plus qu'un bruit qu'aucun geste n'éteint. De même quand l'exercice du MOUVEMENT est validé : le mouvement
// est figé, plus rien ne le reprend — l'exercice visé peut n'être jamais validé, celui d'avant la première année tenue
// (micro-bnc#1, relecture du 01/01/2027). En engagement, rien : la recette s'y compte à sa créance.

/** Les jours de janvier examinés, du 1er au 15 inclus : le délai d'une remise faite fin décembre, et d'un chèque reçu le
 *  31 décembre remis dans la première semaine (une question au cabinet, MANQUE1-Q1). */
export const JOURS_DE_JANVIER_EXAMINES = 15

export type LigneDuPassage = Pick<LigneBancaire,
  'id' | 'date' | 'libelle' | 'montant' | 'statut' | 'prelevement_personnel' | 'compte_bilan' | 'encaissements_de_factures' | 'mode_reglement'>

/** Un chèque du relevé passé dans les premiers jours de janvier, et l'exercice où il compterait s'il date de décembre. */
export interface ChequeDuPassage {
  id: string
  date: string
  montant: number
  sens: 'recu' | 'emis'
  exerciceVise: number
}

/** Le mouvement est-il un chèque : le mode posé décide, sinon la proposition du libellé. */
export function estUnCheque(ligne: Pick<LigneDuPassage, 'libelle' | 'montant' | 'mode_reglement'>): boolean {
  const pose = ligne.mode_reglement
  if (estUnModeDUnMouvement(pose)) return pose === 'Chèque'
  return proposerModeDeReglement(ligne)?.mode === 'Chèque'
}

/** Les mouvements que le registre des encaissements cite, non retirés. Vide pour un dossier qui n'a pas basculé (il n'en a
 *  pas), et quand le registre n'est pas lu en entier : rien ne s'écarte alors, le point peut compter un chèque de trop. */
export function mouvementsCitesParLeRegistre(ventes: LectureDesVentesDuReleve | null): ReadonlySet<string> {
  if (ventes === null || ventes.etat !== 'lue') return new Set()
  const cites = new Set<string>()
  for (const e of ventes.sources.encaissements) {
    if (e.ligne_bancaire_id !== null && e.retire_le === null) cites.add(e.ligne_bancaire_id)
  }
  return cites
}

const JANVIER = /^(\d{4})-01-(\d{2})$/

/**
 * LES CHÈQUES DU PASSAGE D'ANNÉE, triés par date puis identifiant. Rien en engagement ; rien pour un mouvement dont l'exercice
 * précédent, ou le sien, est figé par le dernier exercice validé.
 */
export function chequesDuPassageDAnnee(entrees: {
  lignes: readonly LigneDuPassage[]
  mode: ModeComptable
  anneesValidees: readonly number[]
  // Les mouvements cités par un encaissement non retiré (`mouvementsCitesParLeRegistre`). Sans valeur par défaut.
  citesParLeRegistre: ReadonlySet<string>
}): ChequeDuPassage[] {
  if (entrees.mode !== 'tresorerie') return []
  const trouves: ChequeDuPassage[] = []
  const derniereValidee = entrees.anneesValidees.length > 0 ? Math.max(...entrees.anneesValidees) : null
  for (const l of entrees.lignes) {
    const jour = JANVIER.exec(l.date)
    if (jour === null) continue
    const quantieme = Number(jour[2])
    if (quantieme < 1 || quantieme > JOURS_DE_JANVIER_EXAMINES) continue
    const exerciceVise = Number(jour[1]) - 1
    // À la frontière du dernier exercice validé, jamais à deux années précises (jour-4#1) : le premier exercice validé peut venir
    // deux ans après le mouvement, qu'il fige comme l'exercice visé ; l'attention n'y serait plus éteinte par aucun geste.
    if (derniereValidee !== null && exerciceVise <= derniereValidee) continue
    if (l.statut === 'ignoree' || l.prelevement_personnel || l.compte_bilan !== null) continue
    if (l.encaissements_de_factures || entrees.citesParLeRegistre.has(l.id)) continue
    if (!Number.isFinite(l.montant) || l.montant === 0 || !estUnCheque(l)) continue
    trouves.push({ id: l.id, date: l.date, montant: l.montant, sens: l.montant > 0 ? 'recu' : 'emis', exerciceVise })
  }
  return trouves.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

// ── Les mots de la Vue d'ensemble ──────────────────────────────────────────────────────────────────────────────────────

/** Le libellé du point, en gabarit (lib/pluriel.ts). */
export const LIBELLE_CHEQUES_DU_PASSAGE =
  `chèque[s] passé[s] au relevé entre le 1er et le ${JOURS_DE_JANVIER_EXAMINES} janvier — reçu[s] ou émis en décembre, [il|ils] [compte|comptent] dans l’exercice précédent`

/** Combien de chèques le détail nomme un à un. */
export const CHEQUES_NOMMES = 5

/** La ligne sous le libellé : la règle, ce que l'application fait, et les premiers chèques, sans leur libellé de banque. */
export function detailDesChequesDuPassage(cheques: readonly ChequeDuPassage[]): string | undefined {
  if (cheques.length === 0) return undefined
  const nommes = cheques.slice(0, CHEQUES_NOMMES)
    .map((c) => `${formatDate(c.date)}, ${c.sens === 'recu' ? 'reçu' : 'émis'}, ${formatMoney(Math.abs(c.montant))} (exercice ${c.exerciceVise} s’il date de décembre)`)
  const reste = cheques.length - nommes.length
  return 'L’application compte chaque mouvement à la date du relevé ; un chèque compte à la date où il a été reçu, ou remis au '
    + 'bénéficiaire, et tout doit être inscrit au 31 décembre. Vérifiez la date de remise (bordereau de remise, talon du chéquier) : '
    + `${nommes.join(' ; ')}${reste > 0 ? ` ; et ${reste} de plus` : ''}.`
}
