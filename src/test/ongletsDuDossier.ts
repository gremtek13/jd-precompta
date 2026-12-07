// LES ONGLETS D'UN DOSSIER SE CHARGENT À LEUR PREMIÈRE VISITE (pages/DossierDetail.tsx, `lazy`, 07/12/2026). Dans un test, le
// premier import d'un morceau (doublé par `vi.mock` ou non) peut durer plus que l'`act` qui monte la page : l'onglet dirait encore
// « Chargement… » quand le test le lit. Un test qui monte la vraie page les charge donc d'avance, dans un `beforeAll` : le `lazy`
// se résout alors au tour suivant, dans l'`act` du rendu — comme hier, quand ils arrivaient avec la page. Le motif part de TOUS
// les onglets du répertoire, jamais d'une liste tenue à la main : un onglet ajouté y entre de lui-même.
const ONGLETS = import.meta.glob('../pages/dossier/*Tab.tsx')

// `sauf` (sans défaut, vide pour tout charger) : les onglets qu'un test veut voir arriver lui-même (le nom du fichier, sans
// « .tsx »), pour juger l'attente.
export async function prechargerLesOngletsDuDossier(sauf: readonly string[]): Promise<void> {
  const charges = Object.entries(ONGLETS).filter(([chemin]) => !sauf.some((nom) => chemin.endsWith(`/${nom}.tsx`)))
  if (charges.length === 0) throw new Error('Aucun onglet du dossier trouvé : le motif ne voit plus le répertoire.')
  await Promise.all(charges.map(([, charger]) => charger()))
}
