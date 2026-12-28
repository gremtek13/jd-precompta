import { ecritureDeLaSortie, REFUS_DE_L_ECRITURE_DE_LA_SORTIE, type CompteDeLaNature, type ComptesDeLaSortie, type LigneDeLaSortie } from './ecrituresDeLaSortie'
import { centimesExacts } from './encaissementsFactures'
import { anneeDe, formatDate } from './format'
import type { PlanComptable } from './planComptable'
import { accorderLeGroupe, formeDuGroupe } from './pluriel'
import { sortieAJugerDeLaLigne } from './sortieDImmobilisation'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import type { EcritureBrouillon, Immobilisation, ModeComptable } from './types'

// L'ÉTAT DE L'ÉCRITURE D'UNE SORTIE (conception 63, § 8 ; SORTIE3, le branchement). Pur : il confronte l'écriture que la composition
// rend AUJOURD'HUI (`ecritureDeLaSortie`, la règle que `ecrire_sortie_d_immobilisation` recompose) aux lignes du brouillon qui citent
// la sortie, et dit si elle est à écrire, à jour, à réécrire (le bien ou la sortie ont changé depuis : sa valeur, sa durée, sa date,
// son prix, son libellé, ou le plan), à retirer (rien n'est plus attendu : une sortie passée avant l'ouverture), validée, ou
// pourquoi elle ne s'écrit pas — les refus de la base, dits avant le clic, dans son ordre. Les montants se comparent au centime
// EXACT (`centimesExacts`, 06/12/2026) : une ligne qui ne s'écrit pas au centime n'est jamais « à jour », elle est à réécrire.
// Une sortie reportée à un jour à venir dont l'écriture d'hier est encore au brouillon ne se réécrit pas avant son jour : seul son
// retrait l'emporte, puis elle se ressaisit (`sortieReporteeEncoreEcrite`, les mots du filet de la validation, la préparée n° 33).
// La migration n° 50 (SORTIE-MSG et SORTIE-REPORTEE-Q1 (A), en production depuis le 14/12/2026, 319) dit d'abord le geste le plus
// léger, dans la base et ici ensemble : ramener la sortie à une date passée, où elle redevient « à réécrire »
// (`REMEDE_DE_LA_SORTIE_REPORTEE_PREVU`, levé avec elle).
//
// Rien n'appelle ce module le drapeau baissé (`ECRITURES_DES_SORTIES_PREVUES`) : la colonne `sortie_id` n'est pas en base, et
// l'écran ne monte ni la lecture ni le bouton (pages/dossier/SortieDUnBien.tsx).

export type EtatDeLaSortieEcrite =
  | { etat: 'a_ecrire'; lignes: readonly LigneDeLaSortie[] }
  | { etat: 'a_reecrire'; lignes: readonly LigneDeLaSortie[] }
  | { etat: 'a_retirer' }
  | { etat: 'a_jour' }
  | { etat: 'rien_a_ecrire' }
  | { etat: 'validee' }
  | { etat: 'refusee'; refus: string }

/** Ce que l'état demande, sans valeur par défaut : un plan, un mode, une ouverture ou un « aujourd'hui » oubliés diraient un état
 *  faux sans rien dire. Les lignes du brouillon sont celles du dossier LUES EN ENTIER (une lecture partielle ne l'appelle pas). */
export interface DemandeDeLEtatDeLaSortie {
  sortie: SortieEnBase
  bien: Immobilisation
  /** Le compte d'immobilisation de la nature du bien ; nul sans nature ; `NATURE_INTROUVABLE` pour une nature que la lecture ne
   *  rend pas (`compteDeLaNature`). */
  compteImmobilisation: CompteDeLaNature
  mode: ModeComptable
  ouverture: string | null
  /** La fin du dernier exercice validé, ou nulle : le cumul d'un bien oublié à la reprise s'y juge (BIENREPRIS2-Q1 (B)). */
  frontiere: string | null
  aujourdhui: string
  plan: PlanComptable
  /** Les lignes du brouillon qui citent une sortie du dossier (`sortie_id` non nul), lues en entier. */
  lignesDesSorties: readonly Pick<EcritureBrouillon, 'sortie_id' | 'date' | 'compte' | 'sens' | 'montant' | 'libelle' | 'statut'>[]
  /** Les dotations écrites du bien (`immobilisation_id` du bien, sans pièce ni mouvement), lues en entier. */
  dotationsDuBien: readonly Pick<EcritureBrouillon, 'date'>[]
}

/** Le refus d'un plan qui ne porte pas encore les trois rôles de la sortie : la lecture du plan les exige le drapeau levé ; ici,
 *  défensif, jamais un compte par défaut supposé. */
export const PLAN_SANS_LES_ROLES_DE_LA_SORTIE =
  'Le plan du dossier ne porte pas encore les comptes de la sortie d’une immobilisation (657, 757, 462) : relisez la page.'

function comptesDuPlan(plan: PlanComptable): ComptesDeLaSortie | null {
  const { valeur_des_immobilisations_cedees: cedees, produits_des_cessions: produits, creances_sur_cessions: creances } = plan
  if (cedees === undefined || produits === undefined || creances === undefined) return null
  return {
    dotations_amortissements: plan.dotations_amortissements, exploitant: plan.exploitant,
    valeur_des_immobilisations_cedees: cedees, produits_des_cessions: produits, creances_sur_cessions: creances,
  }
}

/** La clé d'une ligne, ses centimes EXACTS ; nulle quand le montant ne s'écrit pas au centime (1,004 n'est pas 1,00). */
const cle = (l: { compte: string; sens: string; montant: number; libelle: string }): string | null => {
  const centimes = centimesExacts(l.montant)
  return centimes === null ? null : `${l.compte}|${l.sens}|${centimes}|${l.libelle}`
}

/** Deux écritures égales en multiensemble : mêmes comptes, sens, centimes et libellés, autant de fois. Une ligne hors du centime
 *  ne s'égale à rien. */
function memesLignes(a: readonly { compte: string; sens: string; montant: number; libelle: string }[],
  b: readonly { compte: string; sens: string; montant: number; libelle: string }[]): boolean {
  if (a.length !== b.length) return false
  const restes = new Map<string, number>()
  for (const l of a) {
    const c = cle(l)
    if (c === null) return false
    restes.set(c, (restes.get(c) ?? 0) + 1)
  }
  for (const l of b) {
    const c = cle(l)
    const n = c === null ? 0 : restes.get(c) ?? 0
    if (c === null || n === 0) return false
    restes.set(c, n - 1)
  }
  return true
}

/** SORTIE-MSG (A) et SORTIE-REPORTEE-Q1 (A) : le remède de la sortie reportée dit d'abord le geste le plus léger — ramener la sortie à
 *  une date passée, où `ecrire_sortie_d_immobilisation` la réécrit —, puis le retrait et la saisie. La base le dit sous la migration
 *  n° 50 (`remede_de_la_sortie_reportee`, le filet de la validation), appliquée par l'outil le 14/12/2026 sur l'accord du cabinet
 *  (SORTIE-MSG-migration (A), 319 ; supabase/schema/20261214145638_remede_de_la_sortie_reportee.sql) : LEVÉ le même jour, pour que
 *  l'écran et la base changent de remède ensemble (remedeDeLaSortieReportee.test.ts le confronte à son rangement dans l'export).
 *  Son retour le baisse d'abord ; `sortieReporteeEncoreEcriteSelon` garde les deux remèdes, que les tests jouent. */
export const REMEDE_DE_LA_SORTIE_REPORTEE_PREVU = true

/** La sortie reportée à un jour à venir, son écriture d'hier encore au brouillon (datée de `dateEcrite`, la plus ancienne de ses
 *  lignes) : `ecrire_sortie_d_immobilisation` ne la réécrit pas avant le jour de la sortie, et la validation de l'exercice où elle
 *  est datée se refuse (le filet de la préparée n° 33). Le remède : `adouci` (la n° 50, 319), la ramener à une date passée pour
 *  la réécrire, ou la retirer puis la ressaisir ; sinon, celui d'hier, la retirer puis la ressaisir. Sans valeur par défaut. */
export const sortieReporteeEncoreEcriteSelon = (adouci: boolean, dateSortie: string, dateEcrite: string) =>
  `La sortie, reportée au ${formatDate(dateSortie)}, garde son écriture datée du ${formatDate(dateEcrite)}, qui ne se réécrit pas `
  + (adouci
    ? 'avant le jour de la sortie : ramenez la sortie à une date passée pour la réécrire, ou retirez-la, puis ressaisissez-la.'
    : 'avant le jour de la sortie : retirez la sortie, puis ressaisissez-la.')

/** La phrase de la sortie reportée, au remède que la base dit aujourd'hui (`REMEDE_DE_LA_SORTIE_REPORTEE_PREVU`). */
export const sortieReporteeEncoreEcrite = (dateSortie: string, dateEcrite: string) =>
  sortieReporteeEncoreEcriteSelon(REMEDE_DE_LA_SORTIE_REPORTEE_PREVU, dateSortie, dateEcrite)

/** L'état de l'écriture d'une sortie. */
export function etatDeLaSortieEcrite(d: DemandeDeLEtatDeLaSortie): EtatDeLaSortieEcrite {
  const { sortie } = d
  const ecrites = d.lignesDesSorties.filter((l) => l.sortie_id === sortie.id)
  if (ecrites.some((l) => l.statut !== 'proposee')) return { etat: 'validee' }
  // Les refus de `ecrire_sortie_d_immobilisation`, dans son ordre : une sortie à venir, puis la dotation de son année encore écrite.
  // À venir et déjà écrite (reportée après coup), la réécrire ne se peut pas : seul son retrait, puis la sortie ressaisie.
  if (sortie.date_sortie > d.aujourdhui) {
    if (ecrites.length > 0) {
      const dateEcrite = ecrites.reduce((min, l) => (l.date < min ? l.date : min), ecrites[0].date)
      return { etat: 'refusee', refus: sortieReporteeEncoreEcrite(sortie.date_sortie, dateEcrite) }
    }
    return { etat: 'refusee', refus: REFUS_DE_L_ECRITURE_DE_LA_SORTIE.avantSonJour(sortie.date_sortie) }
  }
  const annee = anneeDe(sortie.date_sortie)
  const restantes = d.dotationsDuBien.filter((l) => l.date >= `${annee}-12-31`).map((l) => anneeDe(l.date))
  if (restantes.length > 0) return { etat: 'refusee', refus: REFUS_DE_L_ECRITURE_DE_LA_SORTIE.dotationEncoreEcrite(Math.min(...restantes)) }
  const comptes = comptesDuPlan(d.plan)
  if (comptes === null) return { etat: 'refusee', refus: PLAN_SANS_LES_ROLES_DE_LA_SORTIE }
  const composee = ecritureDeLaSortie({
    sortie: sortieAJugerDeLaLigne(d.bien, sortie), libelleDuBien: d.bien.libelle, compteImmobilisation: d.compteImmobilisation,
    mode: d.mode, ouverture: d.ouverture, frontiere: d.frontiere, aujourdhui: d.aujourdhui, comptes,
  })
  if (composee.refus !== null) return { etat: 'refusee', refus: composee.refus }
  const attendues = composee.lignes
  if (attendues.length === 0) return ecrites.length === 0 ? { etat: 'rien_a_ecrire' } : { etat: 'a_retirer' }
  if (ecrites.length === 0) return { etat: 'a_ecrire', lignes: attendues }
  const aSaDate = ecrites.every((l) => l.date === sortie.date_sortie)
  return aSaDate && memesLignes(attendues, ecrites) ? { etat: 'a_jour' } : { etat: 'a_reecrire', lignes: attendues }
}

/** Ce que le geste envoie à `ecrire_sortie_d_immobilisation` (`p_ecritures`) ; nul quand l'état n'offre aucun geste. Une liste vide
 *  retire l'écriture qui n'est plus attendue. */
export function ecrituresAEnvoyer(e: EtatDeLaSortieEcrite): readonly LigneDeLaSortie[] | null {
  if (e.etat === 'a_ecrire' || e.etat === 'a_reecrire') return e.lignes
  return e.etat === 'a_retirer' ? [] : null
}

/** Le bouton du geste, ou nul. */
export function libelleDuGesteDeLaSortie(e: EtatDeLaSortieEcrite): string | null {
  switch (e.etat) {
    case 'a_ecrire': return 'Écrire la sortie'
    case 'a_reecrire': return 'Réécrire la sortie'
    case 'a_retirer': return 'Retirer l’écriture de la sortie'
    default: return null
  }
}

/** La phrase de l'état, sous le calcul de la sortie. */
export function phraseDeLaSortieEcrite(e: EtatDeLaSortieEcrite): string {
  switch (e.etat) {
    case 'a_ecrire': return `L’écriture de la sortie n’est pas encore au brouillon : ${accorderLeGroupe(e.lignes.length, 'ligne[s]')} au journal des opérations diverses, ${formeDuGroupe(e.lignes.length, 'datée[s]')} du jour de la sortie.`
    case 'a_reecrire': return 'L’écriture de la sortie au brouillon ne correspond plus au bien ou à la sortie, qui ont changé depuis : réécrivez-la.'
    case 'a_retirer': return 'La sortie précède l’ouverture du dossier, ou son bien n’attend plus d’écriture : celle du brouillon est à retirer.'
    case 'a_jour': return 'L’écriture de la sortie est au brouillon, à jour.'
    case 'rien_a_ecrire': return 'La sortie précède l’ouverture du dossier : elle est dans les à-nouveaux, rien ne s’écrit.'
    case 'validee': return 'L’écriture de la sortie est validée avec son exercice : elle ne se remplace plus.'
    case 'refusee': return e.refus
  }
}

/** La confirmation du geste, qui nomme ce qui part. */
export function confirmationDeLaSortieEcrite(libelleDuBien: string, e: EtatDeLaSortieEcrite): string {
  const lignes = ecrituresAEnvoyer(e)
  if (lignes === null) return ''
  if (lignes.length === 0) return `Retirer du brouillon l’écriture de la sortie de « ${libelleDuBien} » ?`
  const detail = lignes.map((l) => `${l.compte} ${l.sens === 'debit' ? 'débit' : 'crédit'} ${l.montant.toFixed(2).replace('.', ',')} €`).join(' ; ')
  return `${e.etat === 'a_reecrire' ? 'Remplacer au brouillon l’écriture' : 'Écrire au brouillon l’écriture'} de la sortie de « ${libelleDuBien} » ? ${detail}.`
}
