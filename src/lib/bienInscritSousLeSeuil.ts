import { formatDate, formatMoney } from './format'
import type { Immobilisation, NatureImmobilisation } from './types'
import { estFigee } from './validationExercice'

// UN BIEN INSCRIT AU REGISTRE POUR 500 € OU MOINS (comparaison n° 4, FRA-058 et FRA-059, le versant que le point
// `petit-outillage-au-dela-du-seuil` ne voit pas ; docs/referentiel/comparaison-4-immobilisations.txt, 04/12/2026, sans migration ni
// décision du cabinet, sans toucher à la carte des candidates, IMMO4-Q1).
//
// LA RÈGLE. Le matériel, l'outillage, le mobilier et les logiciels dont le prix unitaire hors taxe ne dépasse pas 500 € « peuvent
// être portés directement en charges déductibles des recettes professionnelles » (BOI-BNC-BASE-40-60-30, § 150, version du
// 12/09/2012, relue le 04/12/2026 ; § 210 pour les logiciels) ; c'est un CHOIX (la remarque qui suit le § 220 : « Lorsque
// l'exploitant choisit de se prévaloir de cette possibilité », il « est dispensé » du registre). Hors de la tolérance : le matériel
// de transport (§ 160), l'équipement initial en mobilier et son renouvellement complet (§ 190), sauf quand le total des
// acquisitions de mobilier de l'exercice n'excède pas 500 € HT (§ 190, in fine). Le mobilier visé est celui de bureau (§ 180).
//
// CE QUE L'APPLICATION FAISAIT. Rien ne disait qu'un bien inscrit au registre, que la 2035 n'amortit qu'au fil des années en CH,
// aurait pu se déduire d'un coup l'année de son paiement. Ce module ne change aucun calcul : il NOMME ces biens, en mots neutres.
// Une attention, jamais un préalable : l'amortir reste permis, et le cabinet seul sait si le bien relève du § 190 ou fait partie
// d'un ensemble (§ 200 : le prix global d'un bien fait d'éléments achetés à part).
//
// LE HORS TAXE, SANS LE DEVINER. La valeur du registre est le hors taxe d'un redevable et le TTC d'un exonéré (`montantRetenu`,
// AMT-006) : jamais moins que le prix hors taxe du bien. Une valeur de 500 € ou moins prouve donc un hors taxe sous le seuil, pour
// tout dossier ; au-delà, le module se tait (une valeur de 550 € TTC d'un exonéré est peut-être sous le seuil hors taxe : c'est la
// question IMMO4-Q1, pas tranchée). Les comparaisons se font en centimes.
//
// CE QUI EST NOMMÉ : un bien dont la nature porte un compte que la tolérance peut couvrir — 205 (logiciels), 215 (matériel et
// outillage), 218 hors 2181 (agencements, pas un matériel) et 2182 (le transport, § 160) ; une nature absente ou d'un autre
// compte se tait —, acquis après l'ouverture du dossier (un bien repris a été choisi par l'ancien tableau) et hors d'un exercice
// validé (figé, aucun geste ne l'éteindrait), sans cumul repris.

/** Le seuil de la tolérance, en centimes : « ne dépasse pas 500 € » hors taxe. */
export const SEUIL_DE_LA_TOLERANCE_CENTIMES = 50_000

/** Les débuts de compte que la tolérance peut couvrir, et ceux qu'elle exclut parmi eux. */
const COMPTES_COUVERTS = ['205', '215', '218'] as const
const COMPTES_EXCLUS = ['2181', '2182'] as const

export type BienSousLeSeuil = Pick<Immobilisation, 'id' | 'libelle' | 'valeur' | 'date_acquisition' | 'nature_id' | 'cumul_repris'>

/** Un bien inscrit pour 500 € ou moins : sa date et sa valeur. */
export interface BienInscritSousLeSeuil {
  id: string
  libelle: string
  acquisition: string
  valeur: number
}

/** La nature d'un bien relève-t-elle de la tolérance (matériel, outillage, mobilier, logiciel ; jamais le transport) ? */
export function natureCouverteParLaTolerance(compte: string): boolean {
  return COMPTES_COUVERTS.some((c) => compte.startsWith(c)) && !COMPTES_EXCLUS.some((c) => compte.startsWith(c))
}

/** Les biens inscrits au registre pour 500 € ou moins que la tolérance couvrait, triés par acquisition puis identifiant. */
export function biensInscritsSousLeSeuil(entrees: {
  // Le registre et les natures lus EN ENTIER : l'appelant se tait sur une lecture partielle. Sans valeur par défaut.
  biens: readonly BienSousLeSeuil[]
  natures: readonly Pick<NatureImmobilisation, 'id' | 'compte_immobilisation'>[]
  // La date d'ouverture d'un dossier repris (les à-nouveaux), nulle sans reprise.
  ouverture: string | null
  frontiere: string | null
}): BienInscritSousLeSeuil[] {
  const natureParId = new Map(entrees.natures.map((n) => [n.id, n]))
  const trouves: BienInscritSousLeSeuil[] = []
  for (const b of entrees.biens) {
    const nature = b.nature_id === null ? undefined : natureParId.get(b.nature_id)
    if (nature === undefined || !natureCouverteParLaTolerance(nature.compte_immobilisation)) continue
    if (!Number.isFinite(b.valeur)) continue
    const centimes = Math.round(b.valeur * 100)
    if (centimes <= 0 || centimes > SEUIL_DE_LA_TOLERANCE_CENTIMES) continue
    if (b.cumul_repris !== null && b.cumul_repris !== undefined) continue
    if (entrees.ouverture !== null && b.date_acquisition < entrees.ouverture) continue
    if (estFigee(b.date_acquisition, entrees.frontiere)) continue
    trouves.push({ id: b.id, libelle: b.libelle, acquisition: b.date_acquisition, valeur: centimes / 100 })
  }
  return trouves.sort((a, b) => (a.acquisition !== b.acquisition ? (a.acquisition < b.acquisition ? -1 : 1)
    : a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

// ── Les mots de la Vue d'ensemble ──────────────────────────────────────────────────────────────────────────────────────

/** Le libellé du point, en gabarit (lib/pluriel.ts). */
export const LIBELLE_BIEN_INSCRIT_SOUS_LE_SEUIL =
  'bien[s] inscrit[s] au registre pour 500 € ou moins — la tolérance permet de le[s] porter en charges'

/** Combien de biens le détail nomme un à un. */
export const BIENS_SOUS_LE_SEUIL_NOMMES = 5

/** La ligne sous le libellé : la règle, ses exceptions, et les premiers biens. */
export function detailDesBiensInscritsSousLeSeuil(biens: readonly BienInscritSousLeSeuil[]): string | undefined {
  if (biens.length === 0) return undefined
  const nommes = biens.slice(0, BIENS_SOUS_LE_SEUIL_NOMMES).map((b) =>
    `« ${b.libelle} » (acquis le ${formatDate(b.acquisition)}, ${formatMoney(b.valeur)})`)
  const reste = biens.length - nommes.length
  // Relecture fiscale du 06/12/2026 : le § 180 ne vise que les meubles meublants de BUREAU, et le § 190 a son exception — l'aspect
  // n'est pas examiné sous la limite (les mots de lib/mobilierSousLeSeuil.ts, qui le disait déjà).
  return 'Le matériel, le mobilier de bureau ou le logiciel dont le prix unitaire ne dépasse pas 500 € hors taxe peut, au choix, '
    + 'se déduire en charges l’année de son paiement au lieu de s’amortir (BOI-BNC-BASE-40-60-30, § 150, § 180 et § 210) ; '
    + 'l’amortir reste permis, le matériel de transport en est exclu, quel que soit son prix (§ 160), et l’équipement initial en '
    + 'mobilier ou son renouvellement complet s’immobilise — cet aspect n’est pas examiné quand le total des acquisitions de '
    + 'mobilier de l’exercice n’excède pas 500 € HT (§ 190). '
    + `À revoir si ce n’est pas le choix voulu : ${nommes.join(' ; ')}${reste > 0 ? ` ; et ${reste} de plus` : ''}.`
}
