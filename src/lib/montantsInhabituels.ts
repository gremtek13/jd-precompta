import { anneeDe, formatDate, formatMoney } from './format'
import type { LigneBancaire } from './types'

// LE MONTANT INHABITUEL D'UN MOUVEMENT DU RELEVÉ (OEC9-Q2 (B), réponse du cabinet du 07/12/2026 ; la règle exacte, OEC9Q2-Q1 (A),
// réponse du 08/12/2026 : « Les mouvements du relevé seuls, débits et crédits à part : au-delà de dix fois la médiane de l'exercice,
// dès trente mouvements de ce sens »).
//
// CE QUE L'APPLICATION FAIT. Elle NOMME, pour que le cabinet les regarde, les mouvements du relevé dont le montant passe dix fois la
// médiane des mouvements du même sens de leur exercice : un repère de vigilance, rien de plus. Une attention de la Vue d'ensemble,
// jamais un préalable ni un refus ; aucun calcul ne change ; des mots neutres — un montant peu courant pour le dossier, sans rien en
// conclure. Le multiple se reverra après la répétition sur l'année 2025 du praticien (la recommandation de la fiche).
//
// LA RÈGLE, MOT À MOT DE LA RÉPONSE :
// - les mouvements du relevé, tous, quel que soit leur état (rapproché, à traiter, ignoré) et leur compte bancaire : les pièces
//   n'entrent pas (l'option (C) n'a pas été choisie) ; un mouvement à zéro n'a pas de sens et ne compte pas ;
// - débits et crédits à part, chacun contre la médiane de SON sens ;
// - l'exercice de la date du mouvement (un BNC tient l'année civile) : chaque exercice a ses médianes, et le point porte l'exercice
//   que la Vue d'ensemble affiche ; un exercice validé ne se dit plus (figé, aucun geste ne l'éteindrait) ;
// - « au-delà » : strictement plus de dix fois la médiane ;
// - « dès trente mouvements de ce sens » : sous trente débits (ou crédits) dans l'exercice, ce sens se tait.
// En centimes entiers. Une médiane d'un nombre pair de mouvements est la demi-somme des deux du milieu : la comparaison se fait
// sur le double (`2 × |m| > 10 × (a + b)`), sans aucune division. Le relevé lu en partie (l'appelant le sait), rien ne se dit : une
// médiane d'une partie du relevé ne vaudrait rien.

/** Le multiple de la médiane au-delà duquel un montant se dit (OEC9Q2-Q1 (A)). */
export const MULTIPLE_DE_LA_MEDIANE = 10

/** Le nombre de mouvements d'un sens, dans un exercice, en dessous duquel ce sens se tait (OEC9Q2-Q1 (A)). */
export const MOUVEMENTS_MINIMAUX_PAR_SENS = 30

export type LigneDuMontant = Pick<LigneBancaire, 'id' | 'date' | 'montant'>

export type SensDuMouvement = 'debit' | 'credit'

/** Un mouvement au montant inhabituel : son montant en valeur absolue et la médiane de son sens, en centimes. */
export interface MontantInhabituel {
  id: string
  date: string
  annee: number
  sens: SensDuMouvement
  centimes: number
  /** La médiane des mouvements du même sens de l'exercice, en DEMI-centimes (exacte pour un nombre pair de mouvements). */
  medianeDemiCentimes: number
}

export interface EntreesDesMontantsInhabituels {
  lignes: readonly LigneDuMontant[]
  /** Le relevé lu en entier ; faux, rien ne se dit. */
  releveComplet: boolean
  anneesValidees: readonly number[]
}

const enCentimes = (euros: number) => Math.round(Math.abs(euros) * 100)

/** La médiane d'une liste triée de centimes, en demi-centimes : la somme des deux du milieu, ou le double de celui du milieu. */
function medianeEnDemiCentimes(tries: readonly number[]): number {
  const n = tries.length
  return n % 2 === 1 ? 2 * tries[(n - 1) / 2] : tries[n / 2 - 1] + tries[n / 2]
}

/** Les mouvements au montant inhabituel, dans l'ordre des dates puis des identifiants. Aucun sur un relevé lu en partie. */
export function montantsInhabituels(e: EntreesDesMontantsInhabituels): MontantInhabituel[] {
  if (!e.releveComplet) return []
  const groupes = new Map<string, { annee: number; sens: SensDuMouvement; lignes: { id: string; date: string; centimes: number }[] }>()
  for (const l of e.lignes) {
    if (!Number.isFinite(l.montant) || l.montant === 0 || !l.date) continue
    const centimes = enCentimes(l.montant)
    if (centimes === 0) continue
    const annee = anneeDe(l.date)
    if (e.anneesValidees.includes(annee)) continue
    const sens: SensDuMouvement = l.montant < 0 ? 'debit' : 'credit'
    const cle = `${annee}|${sens}`
    const groupe = groupes.get(cle)
    if (groupe) groupe.lignes.push({ id: l.id, date: l.date, centimes })
    else groupes.set(cle, { annee, sens, lignes: [{ id: l.id, date: l.date, centimes }] })
  }
  const trouves: MontantInhabituel[] = []
  for (const { annee, sens, lignes } of groupes.values()) {
    if (lignes.length < MOUVEMENTS_MINIMAUX_PAR_SENS) continue
    const mediane = medianeEnDemiCentimes(lignes.map((l) => l.centimes).sort((a, b) => a - b))
    for (const l of lignes) {
      if (2 * l.centimes > MULTIPLE_DE_LA_MEDIANE * mediane) {
        trouves.push({ id: l.id, date: l.date, annee, sens, centimes: l.centimes, medianeDemiCentimes: mediane })
      }
    }
  }
  return trouves.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

// ── Les mots de la Vue d'ensemble ──────────────────────────────────────────────────────────────────────────────────────

/** Le libellé du point, en gabarit (lib/pluriel.ts) : neutre, aucun soupçon énoncé. */
export const LIBELLE_MONTANTS_INHABITUELS =
  'mouvement[s] du relevé d’un montant peu courant pour le dossier — plus de dix fois la médiane des mouvements du même sens de l’exercice'

/** Combien de mouvements le détail nomme un à un. */
export const MONTANTS_NOMMES = 5

/** La ligne sous le libellé : la règle, puis les premiers, par leur date, leur sens et leur montant — jamais le libellé de la
 *  banque, qui peut nommer un tiers. */
export function detailDesMontantsInhabituels(liste: readonly MontantInhabituel[]): string | undefined {
  if (liste.length === 0) return undefined
  const nommes = liste.slice(0, MONTANTS_NOMMES).map((m) => `le ${m.sens === 'debit' ? 'débit' : 'crédit'} du ${formatDate(m.date)} `
    + `(${formatMoney(m.centimes / 100)} ; médiane des ${m.sens === 'debit' ? 'débits' : 'crédits'} de ${m.annee} : `
    + `${formatMoney(m.medianeDemiCentimes / 200)})`)
  const reste = liste.length - nommes.length
  return `Un repère, rien de plus : débits et crédits comptés à part, dès ${MOUVEMENTS_MINIMAUX_PAR_SENS} mouvements d’un sens dans `
    + `l’exercice. À regarder : ${nommes.join(' ; ')}${reste > 0 ? ` ; et ${reste} de plus` : ''}.`
}
