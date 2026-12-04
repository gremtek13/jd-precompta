// Les gestes secondaires d'une ligne de facture émise vivent sous son menu « … » (src/components/MenuDeLigne.tsx) : le bouton
// d'ouverture porte aria-haspopup="menu", le panneau est posé en `fixed` HORS de la ligne, ses entrées sont des `menuitem`.
// Cette aide est commune au banc : un geste passé sous le menu s'obtient par `gesteDeLigne(ligne, nom)`, dont `click()` ouvre
// d'abord le « … » de la ligne, puis clique l'entrée. Aperçu et Transmettre restent des boutons de la ligne — sauf « Transmettre »
// refusé à un particulier ou à un client hors de France, une entrée refusée du menu (04/12/2026), qu'aucune visite ne clique.
export const GESTES_SOUS_LE_MENU = ['Avoir', 'Avoir interne', 'Encaissements', 'Envoyer par e-mail', 'Relancer']

// Ouvre le « … » d'une ligne. Le menu se ferme à tout défilement : on amène d'abord le bouton à l'écran et on laisse passer
// les événements de défilement que ce geste lève, sans quoi ils fermeraient le menu aussitôt ouvert (une course du banc, pas
// de l'écran). On ne rebascule jamais un menu déjà ouvert.
export async function ouvrirLeMenuDeLigne(ligne) {
  const ouvreur = ligne.getByRole('button', { name: /^Autres gestes de la facture/ })
  await ouvreur.scrollIntoViewIfNeeded()
  await ligne.page().evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 100)))))
  if ((await ouvreur.getAttribute('aria-expanded')) !== 'true') await ouvreur.click()
}

export function gesteDeLigne(ligne, nom) {
  const page = ligne.page()
  const entree = () => page.getByRole('menuitem', typeof nom === 'string' ? { name: nom, exact: true } : { name: nom })
  return {
    entree,
    async click(options) {
      await ouvrirLeMenuDeLigne(ligne)
      try {
        await entree().waitFor({ timeout: 5000 })
      } catch {
        const presentes = await page.getByRole('menuitem').allInnerTexts()
        throw new Error(`le menu « … » de la ligne ne porte pas « ${nom} » (ouvert : ${(await page.getByRole('menu').count()) > 0}, entrées : ${presentes.join(' | ') || 'aucune'})`)
      }
      await entree().click(options)
    },
  }
}

// Un bouton de ligne (Aperçu, Transmettre…) ou, si le geste est sous le menu, son entrée.
export function boutonOuGeste(ligne, nom) {
  return typeof nom === 'string' && !GESTES_SOUS_LE_MENU.includes(nom)
    ? ligne.getByRole('button', { name: nom, exact: true })
    : gesteDeLigne(ligne, nom)
}
