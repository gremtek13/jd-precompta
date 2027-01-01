// LE POURCENTAGE D'UN AVANCEMENT, TEL QU'IL S'AFFICHE (nl-2#1, relecture du 01/01/2027). Arrondi au plus proche, 249 sur 250 (99,6 %)
// se disait « 100 % », et l'onglet Statistiques colorait l'anneau en « ok » quand une pièce restait à valider. Un avancement
// incomplet se dit donc 99 % au plus, et seul un ratio complet (1 ou plus) se dit 100 %. Un ratio non fini vaut 0. Un module PUR.

/** Le pourcentage entier qu'un écran affiche pour ce ratio (0 à 1) : jamais 100 tant que le ratio est sous 1. */
export function pourcentageAffiche(ratio: number): number {
  const borne = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0))
  return borne < 1 ? Math.min(99, Math.round(borne * 100)) : 100
}
