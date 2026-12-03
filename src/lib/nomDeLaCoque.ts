import { NOM_DU_PRODUIT } from './identiteDuProduit'

// LE NOM QUE PORTE LA COQUE (NEUF3-Q4 (A), 02/12/2026). Hier, la barre ne nommait le cabinet que s'il avait posé un logo :
// un cabinet neuf, sans charte, ne lisait nulle part son propre nom. Désormais, côté cabinet, le nom LU de son cabinet (la
// lecture de la charte, lib/branding.ts, qui le demandait déjà) s'affiche dès qu'il est revenu, à côté de la marque par
// défaut ; tant qu'il n'est pas lu, ou si la lecture échoue, la marque de l'application — rien d'affirmé. Le client garde la
// règle d'hier (le nom avec le logo seulement) : il ne voit aucun nom qu'il ne voyait déjà, et rien de plus ne se lit pour lui.
export const NOM_DE_L_APPLICATION = NOM_DU_PRODUIT

export interface ChartePourLaCoque { nom: string; logoUrl: string | null }

/** Le nom de la barre ; `charte` est la charte LUE du cabinet qui habille l'écran (nulle tant qu'elle n'est pas revenue). */
export function nomDeLaCoque(role: 'cabinet' | 'client' | null, charte: ChartePourLaCoque | null): string {
  // Une colonne lue n'est jamais crue sur son type : un nom absent n'affirme rien.
  const nom = charte !== null && typeof charte.nom === 'string' ? charte.nom.trim() : ''
  if (charte === null || nom === '') return NOM_DE_L_APPLICATION
  if (charte.logoUrl) return nom
  return role === 'cabinet' ? nom : NOM_DE_L_APPLICATION
}
