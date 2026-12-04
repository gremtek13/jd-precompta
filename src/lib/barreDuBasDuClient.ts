// LA BARRE DU BAS DU TÉLÉPHONE DU CLIENT (MOB-Q1 (A), réponse du cabinet du 04/12/2026). Toutes les cases d'un accès cochées,
// elle portait neuf entrées à 390 px : « Infos » tenait dans 31 px, « Simu » était coupé. Elle n'en garde plus que quatre :
// l'accueil, les pièces, puis les deux premières ouvertes parmi les ventes, la banque, la caisse et les comptes, dans cet ordre.
// Le reste vit dans le menu « … » de la barre du haut et dans les tuiles de l'accueil (ClientHome) ; l'ordinateur ne change pas :
// la barre latérale garde toutes les entrées. Pur : la coque (Layout.tsx) dit ce qui est ouvert, ce module dit où ça va.

/** Les entrées que la barre du bas porte toujours. */
export const TOUJOURS_DANS_LA_BARRE_DU_BAS = ['/accueil', '/mes-pieces'] as const

/** Les entrées qui se disputent les deux places restantes, dans l'ordre où elles les prennent. */
export const CANDIDATES_DE_LA_BARRE_DU_BAS = ['/mes-ventes', '/ma-banque', '/ma-caisse', '/mes-comptes'] as const

/** Combien de candidates la barre prend en plus de l'accueil et des pièces. */
export const PLACES_DES_CANDIDATES = 2

/**
 * Les routes que la barre du bas du téléphone porte, parmi celles que la coque ouvre à ce client (`ouvertes`) : l'accueil et
 * les pièces, puis les deux premières candidates ouvertes. Toute autre entrée ouverte va au menu « … ».
 */
export function entreesDeLaBarreDuBas(ouvertes: readonly string[]): ReadonlySet<string> {
  const ouvertesSet = new Set(ouvertes)
  const candidates = CANDIDATES_DE_LA_BARRE_DU_BAS.filter((r) => ouvertesSet.has(r)).slice(0, PLACES_DES_CANDIDATES)
  return new Set([...TOUJOURS_DANS_LA_BARRE_DU_BAS.filter((r) => ouvertesSet.has(r)), ...candidates])
}
