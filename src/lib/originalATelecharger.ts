// UN ORIGINAL QUE LE NAVIGATEUR N'AFFICHE PAS TOUJOURS (19/12/2026, parcours du cabinet sur iPhone) : le seau `ventes` accepte aussi le
// texte brut et le CSV (A8d2a) ; un onglet ouvert dessus montre un mur de texte, ou propose un téléchargement sans nom. Ils se
// téléchargent, sous le dernier segment de leur chemin ; un PDF ou une image s'ouvre comme avant. Jugé sur l'extension du CHEMIN,
// jamais sur un nom saisi.
export function seTelechargeAuLieuDOuvrir(chemin: string): boolean {
  return /\.(csv|txt)$/i.test(chemin)
}

/** Le nom sous lequel se télécharge un fichier du stockage : le dernier segment de son chemin. */
export function nomDuFichierDuChemin(chemin: string): string {
  return chemin.split('/').filter((segment) => segment !== '').at(-1) ?? 'fichier'
}
