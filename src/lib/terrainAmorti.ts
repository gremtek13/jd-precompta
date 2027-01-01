import { planAmortissement, type BienAmortissable } from './amortissements'
import { anneeDe, formatMoney } from './format'
import type { SortiesDuRegistre } from './sortieDImmobilisation'
import type { Immobilisation, NatureImmobilisation } from './types'

// UN TERRAIN AMORTI PAR LE REGISTRE (référentiel des règles, AMT-003 ; comparaison n° 4, « À produire d'abord », rang 05 ; question
// IMMO4-Q3, ouverte : la recommandation, un avis plutôt qu'un refus à l'écran).
//
// LA RÈGLE. En BNC, les amortissements « sont effectués selon les règles applicables » aux BIC (BOI-BNC-BASE-50, § 1 ; CGI, art. 93,
// 1, 2°). « Les terrains n'étant, par nature, susceptibles d'aucune diminution de valeur par l'effet du temps », ils ne s'amortissent
// pas, et « des terrains d'assiette d'immeubles bâtis ne peuvent donner lieu à aucun amortissement » ; « seule la fraction du prix
// d'achat correspondant à la construction est susceptible d'être amortie » (BOI-BIC-AMT-10-20, version du 05/08/2026, § 230 ; § 10 :
// « seul le prix de revient de la construction, à l'exclusion de celui du sol, est susceptible d'être amorti » ; relu le
// 04/12/2026). Le cas d'un praticien propriétaire de son local.
//
// CE QUE L'APPLICATION FAIT. Le registre amortit tout bien sur sa durée (lib/amortissements.ts ; la base refuse une durée nulle,
// `immobilisations_duree_positive`), et une nature peut porter un compte 211 (la contrainte du format l'admet) : un terrain inscrit
// sous elle s'amortit, la case CH grossit chaque année et la base écrit la dotation. Ce module ne change AUCUN calcul : il NOMME ces
// biens. Une attention, jamais un préalable : le geste est au cabinet (retirer le terrain du registre, ou ne garder au registre que la
// construction, sous une nature de construction).
//
// CE QUI EST NOMMÉ : un bien dont la nature porte un compte de la subdivision 211 (« Terrains », PCG, art. 1121-1 ; le 212, les
// agencements et aménagements de terrains, s'amortit, BOI-BIC-AMT-10-20, § 230 : les aménagements « peuvent valablement donner lieu
// à un amortissement »), et dont le plan porte une dotation non nulle après le dernier exercice validé — un plan entièrement tombé
// dans des exercices validés est figé, aucun geste ne l'éteindrait. Un terrain inscrit sous une nature de construction (le local
// entier au 213, sol compris) ne se voit pas : la répartition du prix entre le sol et la construction est le jugement du cabinet.

export type BienDuTerrain = Pick<Immobilisation, 'id' | 'libelle' | 'nature_id' | 'valeur'> & BienAmortissable

/** Un terrain que le registre amortit : sa valeur, le compte de sa nature, la dotation qu'il porte encore. */
export interface TerrainAmorti {
  id: string
  libelle: string
  valeur: number
  compte: string
  /** Les dotations du plan après le dernier exercice validé, en euros. */
  dotations: number
}

/** Le compte d'une nature est-il un compte de terrains (211…) ? */
export function estUnCompteDeTerrains(compte: string | null | undefined): boolean {
  return typeof compte === 'string' && compte.startsWith('211')
}

/** Les biens du registre sous une nature au 211 qui portent une dotation hors des exercices validés, triés par libellé puis identifiant. */
export function terrainsAmortis(entrees: {
  // Le registre et ses natures lus EN ENTIER : l'appelant se tait sur une lecture partielle. Sans valeur par défaut.
  biens: readonly BienDuTerrain[]
  natures: readonly Pick<NatureImmobilisation, 'id' | 'compte_immobilisation'>[]
  frontiere: string | null
  // Les sorties du registre LUES (`absentes` : la migration pas en base, aucune sortie) ; l'appelant se tait sur une lecture illisible.
  // UN TERRAIN SORTI (nl-23#1, relecture du 01/01/2027) ne porte plus de dotation dès l'année de sa sortie — l'écriture de la sortie
  // porte celle de cette année jusqu'à la veille (`dotationAEcrireAvecSortie`) — et un bien sorti ne se modifie ni ne se retire
  // (`biens_sortis_figes`) : seules comptent les annuités d'avant l'année de la sortie, sinon le point le nommait à vie, sous un
  // montant faux et un geste impossible. Sans valeur par défaut.
  sorties: SortiesDuRegistre
}): TerrainAmorti[] {
  const comptes = new Map(entrees.natures.map((n) => [n.id, n.compte_immobilisation]))
  const anneeDeSortie = new Map(entrees.sorties.etat === 'lues'
    ? entrees.sorties.sorties.map((x) => [x.immobilisation_id, anneeDe(x.date_sortie)] as const) : [])
  const derniereFigee = entrees.frontiere === null ? null : anneeDe(entrees.frontiere)
  const trouves: TerrainAmorti[] = []
  for (const b of entrees.biens) {
    const compte = b.nature_id ? comptes.get(b.nature_id) : undefined
    if (!compte || !estUnCompteDeTerrains(compte)) continue
    const sortieLe = anneeDeSortie.get(b.id)
    const centimes = planAmortissement(b)
      .filter((a) => (derniereFigee === null || a.annee > derniereFigee) && (sortieLe === undefined || a.annee < sortieLe))
      .reduce((s, a) => s + Math.round(a.dotation * 100), 0)
    if (centimes === 0) continue
    trouves.push({ id: b.id, libelle: b.libelle, valeur: b.valeur, compte, dotations: centimes / 100 })
  }
  return trouves.sort((a, b) => a.libelle.localeCompare(b.libelle, 'fr') || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

// ── Les mots de la Vue d'ensemble ──────────────────────────────────────────────────────────────────────────────────────

/** Le libellé du point, en gabarit (lib/pluriel.ts). */
export const LIBELLE_TERRAINS_AMORTIS = 'terrain[s] amorti[s] par le registre — un terrain ne s’amortit pas'

/** Combien de biens le détail nomme un à un. */
export const TERRAINS_NOMMES = 5

/** La ligne sous le libellé : la règle, le geste, et les premiers biens (le libellé saisi au registre par le cabinet). */
export function detailDesTerrainsAmortis(terrains: readonly TerrainAmorti[]): string | undefined {
  if (terrains.length === 0) return undefined
  const nommes = terrains.slice(0, TERRAINS_NOMMES).map((t) =>
    `« ${t.libelle} » (compte ${t.compte}, ${formatMoney(t.valeur)}, dont ${formatMoney(t.dotations)} de dotations hors des exercices validés)`)
  const reste = terrains.length - nommes.length
  return 'Un terrain ne s’amortit pas, pas plus que le sol d’un local bâti : seule la construction s’amortit (BOI-BIC-AMT-10-20, '
    + '§ 10 et § 230, applicable aux BNC par BOI-BNC-BASE-50, § 1). Retirez le terrain du registre, ou n’y gardez que la '
    + `construction sous une nature de construction : ${nommes.join(' ; ')}${reste > 0 ? ` ; et ${reste} de plus` : ''}.`
}
