import { formatDate } from './format'
import { accorder } from './pluriel'
import type { Immobilisation, NatureImmobilisation } from './types'
import { estFigee } from './validationExercice'

// UNE DURÉE D'AMORTISSEMENT ÉCARTÉE DE PLUS DE 20 % DE CELLE DE SA NATURE (référentiel des règles, AMT-009 ; comparaison n° 4,
// « À produire d'abord », rang 09 ; IMMO5-Q1 (A), réponse du cabinet du 07/12/2026 : « une attention au-delà de 20 % d'écart avec
// la durée de la nature », sans barème inventé).
//
// LA RÈGLE. En BNC, les amortissements suivent les règles des BIC (BOI-BNC-BASE-50, § 1). L'amortissement se calcule sur la durée
// normale d'utilisation du bien, « d'après les usages de chaque nature d'industrie » (CGI, art. 39, 1, 2° ; BOI-BIC-AMT-10-40-10,
// version en vigueur du 16/12/2013, § 20, relu le 07/12/2026). Une durée PLUS COURTE que les usages, justifiée par des circonstances
// particulières, n'est pas remise en cause « lorsqu'elles ne s'écartent pas de plus de 20 % des usages professionnels » (même
// document, § 40) ; une durée PLUS LONGUE n'est pas sanctionnée au titre de l'art. 39 B du CGI, sauf abus manifeste (§ 30) : les
// deux sens ne se jugent pas de même, et le détail le dit.
//
// CE QUE L'APPLICATION FAIT. La durée d'un bien est proposée par sa nature (`duree_annees_defaut`) et reste modifiable ; rien ne la
// confrontait à rien. L'application n'a aucun barème des usages (IMMO5-Q1, l'option (B) écartée) : la durée de la nature est la
// SEULE référence, et le détail dit qu'elle n'est pas un barème. Ce module ne change AUCUN calcul : il NOMME le bien dont la durée
// s'écarte de plus de 20 % de celle de sa nature, dans un sens ou dans l'autre (la réponse (A) : « au-delà de 20 % d'écart »).
// Une attention, jamais un préalable : la durée est le jugement du cabinet.
//
// CE QUI EST NOMMÉ : un bien rattaché à une nature lue dont la durée par défaut est positive, acquis hors d'un exercice validé (le
// bien figé, aucun geste ne le changerait), dont la durée diffère de celle de la nature de PLUS de 20 % de celle-ci (exactement
// 20 % n'est pas nommé : « ne s'écartent pas de plus de 20 % »). Comparé en centièmes d'année entiers, jamais en virgule flottante.
// Un bien sans nature, ou sous une nature absente de la lecture, n'a pas de référence : il n'est pas nommé.

export type BienDeLaDuree = Pick<Immobilisation, 'id' | 'libelle' | 'nature_id' | 'duree_annees' | 'date_acquisition'>

/** Un bien dont la durée s'écarte de plus de 20 % de celle de sa nature. */
export interface DureeEcarteeDeSaNature {
  id: string
  libelle: string
  acquisition: string
  duree: number
  nature: string
  dureeDeLaNature: number
  ecart: 'plus courte' | 'plus longue'
}

/** L'écart admis, en part de la durée de la nature : 20 % (BOI-BIC-AMT-10-40-10, § 40). */
export const ECART_ADMIS_EN_POURCENT = 20

const centiemes = (annees: number) => Math.round(annees * 100)

/** La durée `duree` s'écarte-t-elle de plus de 20 % de `reference` ? En centièmes d'année entiers. */
export function sEcarteDePlusDeVingtPourCent(duree: number, reference: number): boolean {
  const d = centiemes(duree)
  const r = centiemes(reference)
  return 100 * Math.abs(d - r) > ECART_ADMIS_EN_POURCENT * r
}

/** Les biens dont la durée s'écarte de plus de 20 % de celle de leur nature, triés par acquisition puis identifiant. */
export function dureesEcarteesDeLeurNature(entrees: {
  // Le registre et les natures lus EN ENTIER : l'appelant se tait sur une lecture partielle. Sans valeur par défaut.
  biens: readonly BienDeLaDuree[]
  natures: readonly Pick<NatureImmobilisation, 'id' | 'libelle' | 'duree_annees_defaut'>[]
  frontiere: string | null
}): DureeEcarteeDeSaNature[] {
  const natureParId = new Map(entrees.natures.map((n) => [n.id, n]))
  const trouves: DureeEcarteeDeSaNature[] = []
  for (const b of entrees.biens) {
    const nature = b.nature_id === null ? undefined : natureParId.get(b.nature_id)
    if (nature === undefined) continue
    const reference = nature.duree_annees_defaut
    if (!Number.isFinite(reference) || centiemes(reference) <= 0 || !Number.isFinite(b.duree_annees)) continue
    if (estFigee(b.date_acquisition, entrees.frontiere)) continue
    if (!sEcarteDePlusDeVingtPourCent(b.duree_annees, reference)) continue
    trouves.push({
      id: b.id, libelle: b.libelle, acquisition: b.date_acquisition, duree: b.duree_annees, nature: nature.libelle,
      dureeDeLaNature: reference, ecart: centiemes(b.duree_annees) < centiemes(reference) ? 'plus courte' : 'plus longue',
    })
  }
  return trouves.sort((a, b) => (a.acquisition !== b.acquisition ? (a.acquisition < b.acquisition ? -1 : 1)
    : a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

// ── Les mots de la Vue d'ensemble ──────────────────────────────────────────────────────────────────────────────────────

/** Le libellé du point, en gabarit (lib/pluriel.ts). */
export const LIBELLE_DUREES_ECARTEES_DE_LEUR_NATURE =
  'bien[s] dont la durée d’amortissement s’écarte de plus de 20 % de celle de [sa|leur] nature'

/** Combien de biens le détail nomme un à un. */
export const DUREES_NOMMEES = 5

const annees = (n: number) => `${String(n).replace('.', ',')} ${n >= 2 ? 'ans' : 'an'}`

/** La ligne sous le libellé : la règle, ce que la référence n'est pas, et les premiers biens (le libellé saisi au registre). */
export function detailDesDureesEcarteesDeLeurNature(biens: readonly DureeEcarteeDeSaNature[]): string | undefined {
  if (biens.length === 0) return undefined
  const nommes = biens.slice(0, DUREES_NOMMEES).map((b) =>
    `« ${b.libelle} » (acquis le ${formatDate(b.acquisition)}, ${annees(b.duree)}, ${b.ecart} que les ${annees(b.dureeDeLaNature)} `
    + `de la nature « ${b.nature} »)`)
  const reste = biens.length - nommes.length
  return 'L’amortissement se calcule sur la durée normale d’utilisation du bien, d’après les usages de la profession (CGI, art. 39, '
    + '1, 2° ; BOI-BIC-AMT-10-40-10, § 20, que BOI-BNC-BASE-50, § 1 applique aux BNC). Une durée plus courte, justifiée par des '
    + 'circonstances particulières, n’est admise que si elle ne s’écarte pas de plus de 20 % des usages (§ 40) ; une durée plus '
    + 'longue n’est pas sanctionnée, sauf abus manifeste (§ 30). La durée de la nature est celle que l’application propose, pas un '
    + 'barème des usages : vérifiez que la durée retenue est justifiée, ou corrigez-la dans le registre. '
    + `Vérifiez : ${nommes.join(' ; ')}${reste > 0 ? ` ; et ${accorder(reste, 'autre', 'autres')}` : ''}.`
}
