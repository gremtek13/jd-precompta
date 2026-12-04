// LA CAISSE D'UN DOSSIER REDEVABLE DE LA TVA (ERP-001 du référentiel, comparaison n° 2, rang 4 de « À produire d'abord »,
// 04/12/2026).
//
// CGI, art. 286, I, 3° bis ; BOI-TVA-DECLA-30-10-30 (relu le 04/12/2026, version du 25/03/2026) : l'assujetti qui livre des
// biens ou rend des services à des particuliers et enregistre leurs règlements au moyen d'un logiciel ou d'un système de
// caisse utilise un logiciel certifié ou attesté (§ 1, § 10) ; en sont hors l'assujetti en franchise en base et celui qui
// n'effectue que des opérations exonérées (§ 25) ; le système de caisse est un système informatique doté d'une fonctionnalité
// de caisse, qui enregistre hors comptabilité les paiements reçus en contrepartie d'une vente (§ 30). L'application le disait
// au seul accès client (lib/droitsAcces.ts : la case « Caisse » refusée hors de ces deux statuts) ; le cabinet, qui tient la
// caisse de tout dossier, n'en lisait rien pour un dossier redevable.
//
// Une ATTENTION de la Vue d'ensemble, jamais un préalable, en mots neutres : les jours de recettes en espèces saisis dans la
// caisse d'un dossier REDEVABLE, d'un exercice que la validation n'a pas figé. L'application ne sait pas si ces recettes
// viennent de particuliers : elle dit la règle, pas un manquement. Muet hors du statut `redevable` (franchise, exonéré, ou
// non lu), et sur une caisse que l'appelant n'a pas lue en entier (il passe alors une liste vide). Pur : rien n'est lu.
import type { OperationCaisse, StatutTva } from './types'
import { recettesVivantes } from './recettesDeCaisse'
import { formatDate } from './format'

export interface CaisseDUnRedevable {
  statutTva: StatutTva | null
  // Les opérations de la caisse LUE EN ENTIER ; vide sinon.
  operations: readonly Pick<OperationCaisse, 'id' | 'genre' | 'retire_le' | 'remplace_id' | 'date'>[]
  // Le dernier jour figé par la validation (`frontiere` de la Vue d'ensemble), ou null.
  frontiere: string | null
}

/** Les jours distincts, triés, où une recette en espèces vivante est saisie, après la frontière. */
export function joursDeRecettesDUnRedevable(c: CaisseDUnRedevable): string[] {
  if (c.statutTva !== 'redevable') return []
  const jours = new Set(recettesVivantes(c.operations).map((o) => o.date)
    .filter((d) => c.frontiere === null || d > c.frontiere))
  return [...jours].sort()
}

export const LIBELLE_CAISSE_D_UN_REDEVABLE =
  'jour[s] de recettes en espèces saisi[s] dans la caisse d’un dossier redevable de la TVA — le logiciel de caisse certifié ou attesté'

export function detailDeLaCaisseDUnRedevable(jours: readonly string[]): string | undefined {
  if (jours.length === 0) return undefined
  const bornes = jours.length === 1 ? `le ${formatDate(jours[0])}` : `du ${formatDate(jours[0])} au ${formatDate(jours[jours.length - 1])}`
  return `Recettes saisies ${bornes}. Un assujetti qui vend à des particuliers et enregistre leurs règlements au moyen d’un `
    + 'logiciel ou d’un système de caisse utilise un logiciel certifié ou attesté (CGI, art. 286, I, 3° bis ; BOI-TVA-DECLA-30-10-30, '
    + '§ 1 et § 10) ; la franchise en base et les opérations toutes exonérées en sont hors (§ 25). L’application tient la caisse '
    + 'comme un livre et n’est ni certifiée ni attestée.'
}
