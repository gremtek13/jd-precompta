import { formatDate } from './format'
import type { Immobilisation } from './types'
import { estFigee } from './validationExercice'

// UN BIEN DU REGISTRE MIS EN SERVICE AVANT SON ACQUISITION (comparaison n° 4, en marge de PCG-049 et d'AMT-018 ;
// docs/referentiel/comparaison-4-immobilisations.txt, 04/12/2026, sans migration ni décision du cabinet).
//
// LA RÈGLE. En BNC, les amortissements « sont effectués selon les règles applicables » aux BIC (BOI-BNC-BASE-50, § 1, version du
// 05/08/2026, lue le 04/12/2026 ; CGI, art. 93, 1, 2°). Le point de départ de l'amortissement linéaire « est calculé à compter du
// jour de la mise en service effective » (BOI-BIC-AMT-20-10, § 120, version du 12/09/2012, lue le 04/12/2026) ; il ne « peut être
// avancé » qu'à la date où la dépréciation a commencé, « en règle générale celle de l'acquisition ou de la construction », la preuve
// à la charge du contribuable (§ 140). Aucun texte ne fait donc partir l'amortissement avant l'acquisition : le bien n'est pas encore
// au patrimoine.
//
// CE QUE L'APPLICATION FAISAIT. Le registre amortit depuis `date_mise_en_service`, sinon la date d'acquisition (`miseEnService`,
// lib/amortissements.ts), et la base vérifie la dotation par le même calcul ; ni l'écran, ni la base (aucune contrainte entre les
// deux dates) ne refusaient une mise en service antérieure : une faute de frappe (« 2025 » pour « 2026 ») avance tout le plan, la
// première annuité est trop forte, et la case CH avec elle, chaque année jusqu'à la dernière. Ce module ne change aucun calcul : il
// NOMME ces biens. Une attention, jamais un préalable, ni un refus : la date se corrige dans le registre.
//
// CE QUI N'EST PAS NOMMÉ. Une mise en service POSTÉRIEURE à l'acquisition, même d'un autre exercice, est la règle elle-même (§ 120 :
// un appareil acheté en décembre et installé en février s'amortit de février). Un bien dont l'acquisition est dans un exercice
// validé (figé, aucun geste ne l'éteindrait). Une mise en service nulle (c'est la date d'acquisition).

export type BienDuRegistre = Pick<Immobilisation, 'id' | 'libelle' | 'date_acquisition' | 'date_mise_en_service'>

/** Un bien mis en service avant son acquisition : ses deux dates. */
export interface MiseEnServiceAnterieure {
  id: string
  libelle: string
  acquisition: string
  miseEnService: string
}

/** Les biens du registre mis en service avant leur acquisition, hors d'un exercice validé, triés par acquisition puis identifiant. */
export function miseEnServiceAvantLAcquisition(entrees: {
  // Le registre lu EN ENTIER : l'appelant se tait sur une lecture partielle. Sans valeur par défaut.
  biens: readonly BienDuRegistre[]
  frontiere: string | null
}): MiseEnServiceAnterieure[] {
  const trouves: MiseEnServiceAnterieure[] = []
  for (const b of entrees.biens) {
    if (b.date_mise_en_service === null || b.date_mise_en_service >= b.date_acquisition) continue
    if (estFigee(b.date_acquisition, entrees.frontiere)) continue
    trouves.push({ id: b.id, libelle: b.libelle, acquisition: b.date_acquisition, miseEnService: b.date_mise_en_service })
  }
  return trouves.sort((a, b) => (a.acquisition !== b.acquisition ? (a.acquisition < b.acquisition ? -1 : 1)
    : a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

// ── Les mots de la Vue d'ensemble ──────────────────────────────────────────────────────────────────────────────────────

/** Le libellé du point, en gabarit (lib/pluriel.ts). */
export const LIBELLE_MISE_EN_SERVICE_AVANT_L_ACQUISITION =
  'bien[s] du registre mis en service avant [son|leur] acquisition — l’amortissement ne part pas avant l’acquisition'

/** Combien de biens le détail nomme un à un. */
export const BIENS_NOMMES = 5

/** La ligne sous le libellé : la règle, le geste, et les premiers biens. */
export function detailDeLaMiseEnServiceAvantLAcquisition(biens: readonly MiseEnServiceAnterieure[]): string | undefined {
  if (biens.length === 0) return undefined
  const nommes = biens.slice(0, BIENS_NOMMES).map((b) =>
    `« ${b.libelle} » (acquis le ${formatDate(b.acquisition)}, mis en service le ${formatDate(b.miseEnService)})`)
  const reste = biens.length - nommes.length
  return 'L’amortissement part de la mise en service, jamais avant l’acquisition (BOI-BIC-AMT-20-10, § 120 et § 140, applicable '
    + 'aux BNC par BOI-BNC-BASE-50, § 1) : une mise en service antérieure avance tout le plan et grossit la case CH. '
    + `Corrigez la date dans le registre : ${nommes.join(' ; ')}${reste > 0 ? ` ; et ${reste} de plus` : ''}.`
}
