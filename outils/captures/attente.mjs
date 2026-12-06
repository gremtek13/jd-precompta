// L'ATTENTE D'ÉTAT DU BANC : après une visite (goto, reload), attendre que l'écran ait fini de se charger — plus aucun
// « Chargement… » ni élément `aria-busy="true"` dans `.main` pendant 400 ms — au lieu d'un délai fixe. Un écran découpé en
// morceaux chargés à la demande (un onglet en `lazy`) ne se mesurerait pas avant son morceau. Au-delà du plafond (10 s), on
// continue comme avant : l'attente ne fait jamais échouer une visite. Même règle que `attendreLEcran` de charge.mjs.
export async function attendreLEtat(page, plafond = 10_000) {
  try {
    await page.evaluate(async (plafond) => {
      const occupe = () => {
        const m = document.querySelector('.main')
        return !m || /Chargement/.test(m.textContent ?? '') || m.querySelector('[aria-busy="true"]') !== null
      }
      const t0 = performance.now()
      let calmeDepuis = null
      while (performance.now() - t0 < plafond) {
        const t = performance.now()
        if (occupe()) calmeDepuis = null
        else if ((calmeDepuis ??= t) && t - calmeDepuis >= 400) return
        await new Promise((r) => setTimeout(r, 25))
      }
    }, plafond)
  } catch {
    // Page fermée ou navigation en cours : comme avant, la visite continue.
  }
}
