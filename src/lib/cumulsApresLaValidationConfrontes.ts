import { amortissementCumuleCentimes, compteAmortissement, rang360 } from './amortissements'
import { compteQueLApplicationEcrit } from './aNouveaux'
import { bienInscritApresLaValidation } from './bienReprisApresLaValidation'
import { formatDate, formatMoney } from './format'
import { accorderLeGroupe } from './pluriel'
import type { PlanComptable } from './planComptable'
import { SEUIL_ECART_REPRISE_CENTIMES } from './repriseDesAmortissements'
import type { SortiesDuRegistre } from './sortieDImmobilisation'
import type { ANouveau, EcritureBrouillon, Immobilisation, NatureImmobilisation } from './types'

// LE CUMUL D'UN BIEN OUBLIÉ À LA REPRISE CONFRONTÉ AU COMPTE 28 (BIENREPRIS4-Q1 (A), réponse du cabinet du 28/12/2026 : « Le cumul
// de l'ancien tableau, et une attention qui dit l'écart avec le compte 28. »). Un bien d'avant la reprise inscrit après la validation
// d'un exercice (BIENREPRIS2-Q1 (B), la préparée n° 142) porte le cumul de son ancien tableau au dernier 31 décembre validé — la
// frontière. La dotation des exercices validés depuis l'ouverture n'a jamais été passée aux écritures : elle ne se déduira plus (le
// tableau fait foi, PCG, art. 214-13 ; CGI, art. 39 B), et le compte 28 ne rejoindra pas la valeur du bien en fin de plan. La
// confrontation de la reprise au registre (IMMO-Q1, lib/repriseDesAmortissements.ts) se tait dès qu'un exercice est validé : rien
// ne disait cet écart.
//
// Ce module le dit, À LA MANIÈRE D'IMMO-Q1, COMPTE PAR COMPTE, au 31 décembre de la frontière, pour chaque compte d'amortissement
// (`compteAmortissement` de la nature du bien) où un tel bien est rangé :
//   - le registre : le cumul que chaque bien de ce compte porte à la frontière (`amortissementCumuleCentimes`, le calcul de la
//     base ; le cumul saisi, pour le bien oublié), zéro pour un bien sorti à cette date ou avant ;
//   - les écritures : le solde créditeur du compte, des à-nouveaux de l'ouverture (sous son numéro, ou sous l'autre numéro que
//     l'application range à lui, `compteQueLApplicationEcrit`) et des lignes du brouillon datées de l'ouverture à la frontière.
// Sur un dossier dont les autres biens sont justes, l'écart est la dotation des exercices validés que le bien oublié n'a jamais eue
// (toute la valeur de son cumul, si l'ancienne balance ne le portait pas non plus) ; il comprend aussi l'écart de tout autre bien du
// même compte, que le détail dit. Pur, sans appel ; aucun chiffre ne change. Moins d'un euro (`SEUIL_ECART_REPRISE_CENTIMES`), rien.
//
// IL SE TAIT : le drapeau de la n° 142 baissé (aucun bien n'est « inscrit après la validation », `bienInscritApresLaValidation`),
// sans balance reprise, sans exercice validé, et — chez l'appelant — sur une lecture partielle du registre, des natures, de la
// reprise, du brouillon ou des sorties.

export interface EcartDuCumulApresLaValidation {
  /** Le compte d'amortissement, tel que l'application l'écrit. */
  compte: string
  /** Les libellés des biens oubliés à la reprise rangés sous ce compte. */
  biens: string[]
  /** Le cumul que le registre porte à la frontière pour tous les biens de ce compte. */
  registreCentimes: number
  /** Le solde créditeur du compte aux écritures (à-nouveaux de l'ouverture et brouillon jusqu'à la frontière). */
  ecrituresCentimes: number
  /** Le registre moins les écritures : positif, le compte 28 porte moins que les tableaux. */
  ecartCentimes: number
}

export interface ConfrontationDesCumulsApresLaValidation {
  /** La frontière : le 31 décembre du dernier exercice validé. */
  date: string
  ecarts: EcartDuCumulApresLaValidation[]
  /** Les biens oubliés à la reprise sans nature lue : leur cumul n'est rangé sous aucun compte. */
  biensSansCompte: Immobilisation[]
}

export interface DemandeDeLaConfrontationDesCumuls {
  immobilisations: readonly Immobilisation[]
  natures: readonly Pick<NatureImmobilisation, 'id' | 'compte_immobilisation'>[]
  reprise: readonly Pick<ANouveau, 'date' | 'compte' | 'sens' | 'montant'>[]
  ecritures: readonly Pick<EcritureBrouillon, 'date' | 'compte' | 'sens' | 'montant'>[]
  /** La fin du dernier exercice validé (`frontiereDeValidation`), ou nulle. */
  frontiere: string | null
  /** Les sorties du registre, lues en entier, ou absentes (le drapeau des sorties baissé). */
  sorties: SortiesDuRegistre
  plan: PlanComptable
}

const ajouter = (carte: Map<string, number>, cle: string, centimes: number) => carte.set(cle, (carte.get(cle) ?? 0) + centimes)
const signe = (sens: 'debit' | 'credit', montant: number) => Math.round(montant * 100) * (sens === 'credit' ? 1 : -1)

export function confronterLesCumulsApresLaValidation(d: DemandeDeLaConfrontationDesCumuls): ConfrontationDesCumulsApresLaValidation | null {
  if (d.reprise.length === 0 || d.frontiere === null) return null
  const ouverture = d.reprise.map((a) => a.date).sort()[0]
  const frontiere = d.frontiere
  const oublies = d.immobilisations.filter((b) => bienInscritApresLaValidation(b, ouverture, frontiere))
  if (oublies.length === 0) return null

  const compteParNature = new Map(d.natures.map((n) => [n.id, n.compte_immobilisation]))
  const compteDuBien = (b: Immobilisation) => {
    const c = b.nature_id ? compteParNature.get(b.nature_id) : undefined
    return c ? compteAmortissement(c) : null
  }
  const biensSansCompte = oublies.filter((b) => compteDuBien(b) === null)
  const biensParCompte = new Map<string, string[]>()
  for (const b of oublies) {
    const c = compteDuBien(b)
    if (c !== null) biensParCompte.set(c, [...(biensParCompte.get(c) ?? []), b.libelle])
  }
  if (biensParCompte.size === 0) return { date: frontiere, ecarts: [], biensSansCompte }

  // Le registre : chaque bien des comptes confrontés, à la frontière ; un bien sorti à cette date ou avant n'y est plus.
  const sortieParBien = new Map(d.sorties.etat === 'lues' ? d.sorties.sorties.map((s) => [s.immobilisation_id, s.date_sortie]) : [])
  const rang = rang360(frontiere)
  const registre = new Map<string, number>()
  for (const b of d.immobilisations) {
    const c = compteDuBien(b)
    if (c === null) continue
    const sortie = sortieParBien.get(b.id)
    if (sortie !== undefined && sortie <= frontiere) continue
    ajouter(registre, c, Number(amortissementCumuleCentimes(b, rang)))
  }

  // Les écritures : les à-nouveaux de l'ouverture, puis le brouillon de l'ouverture à la frontière.
  const ecritures = new Map<string, number>()
  for (const a of d.reprise) {
    if (a.date !== ouverture) continue
    const c = compteQueLApplicationEcrit(a.compte, d.plan) ?? a.compte
    if (biensParCompte.has(c)) ajouter(ecritures, c, signe(a.sens, a.montant))
  }
  for (const e of d.ecritures) {
    if (e.date < ouverture || e.date > frontiere || !biensParCompte.has(e.compte)) continue
    ajouter(ecritures, e.compte, signe(e.sens, e.montant))
  }

  const ecarts: EcartDuCumulApresLaValidation[] = []
  for (const [compte, biens] of [...biensParCompte].sort(([a], [b]) => a.localeCompare(b))) {
    const registreCentimes = registre.get(compte) ?? 0
    const ecrituresCentimes = ecritures.get(compte) ?? 0
    const ecartCentimes = registreCentimes - ecrituresCentimes
    if (Math.abs(ecartCentimes) >= SEUIL_ECART_REPRISE_CENTIMES) {
      ecarts.push({ compte, biens: [...biens].sort((a, b) => a.localeCompare(b)), registreCentimes, ecrituresCentimes, ecartCentimes })
    }
  }
  return { date: frontiere, ecarts, biensSansCompte }
}

/** Le libellé du point (gabarit accordé par son nombre, lib/pluriel.ts). */
export const LIBELLE_DES_CUMULS_APRES_LA_VALIDATION =
  'compte[s] d’amortissement où un bien oublié à la reprise, inscrit après la validation, porte un cumul que le compte 28 n’a pas aux écritures'

const euros = (centimes: number) => formatMoney(centimes / 100)

/** Le détail du point : chaque compte, ses biens, ses deux cumuls et l'écart ; puis ce que l'écart veut dire. Aucun geste. */
export function detailDesCumulsApresLaValidation(c: ConfrontationDesCumulsApresLaValidation): string {
  const comptes = c.ecarts.map((e) =>
    `${e.compte} (${e.biens.map((l) => `« ${l} »`).join(', ')}) : registre ${euros(e.registreCentimes)}, `
    + `compte aux écritures ${euros(e.ecrituresCentimes)}, écart ${euros(Math.abs(e.ecartCentimes))}`
    + ` (le compte 28 ${e.ecartCentimes > 0 ? 'en dessous' : 'au-dessus'})`).join(' ; ')
  const sansCompte = c.biensSansCompte.length === 0 ? ''
    : ` ${accorderLeGroupe(c.biensSansCompte.length, 'bien[s] oublié[s] à la reprise sans nature : [son|leur] cumul n’est rangé sous aucun compte.')}`
  return `Au ${formatDate(c.date)}, ${comptes}.${sansCompte} Le cumul saisi est celui de l’ancien tableau d’amortissement : la dotation `
    + 'des exercices validés que l’écart représente n’a jamais été passée aux écritures, elle ne se déduira plus, et le compte 28 ne '
    + 'rejoindra pas la valeur du bien en fin de plan. L’écart comprend aussi celui de tout autre bien du même compte. Rien ne change d’office.'
}
