// LA CHARGE À L'ÉCRAN (28/11/2026) — ce que coûtent le RENDU et l'INTERACTION dans un vrai navigateur, sur une année RÉELLE de
// praticien (fictive, de taille réelle : le dossier `d-charge` du levier `banc-charge`, voir chargeDuBanc.ts) : 1 500 pièces,
// 3 000 mouvements, environ 6 000 lignes d'écritures, 60 échéances, 300 factures, 24 relevés contrôlés. outils/charge/ mesure les
// CALCULS dans Node ; ici, l'écran entier, CPU ralenti (CDP `Emulation.setCPUThrottlingRate`, ×4 par défaut).
//
//   BANC_PORT=5201 npx vite --config outils/captures/vite.config.ts      # le banc (5199 par défaut)
//   BANC_PORT=5201 node outils/captures/charge.mjs [largeur…] [--cpu=4] [--ecrans=banque,pieces] [--passe=cabinet|client]
//
// Largeurs par défaut : 1440 et 390. Pour chaque onglet du cabinet et chaque écran du client, dans la MÊME page (l'onglet change
// par l'adresse, comme un clic de la barre latérale : la coque et l'exercice restent montés) :
//   - « utile » : le premier rendu qui montre du contenu (une ligne de tableau, une carte), en ms depuis le changement d'adresse ;
//   - « fin » : plus aucun « Chargement… » dans le panneau central, tenu 400 ms ;
//   - les nœuds du DOM, les tâches longues (> 50 ms, `PerformanceObserver` longtask) du chargement : leur nombre, leur total ;
//   - puis des gestes, chacun mesuré par l'Event Timing du navigateur (la durée de l'évènement jusqu'au rendu qui le suit, ce que
//     Chrome appelle INP) et par le temps jusqu'au calme (aucune tâche longue ni rendu de React pendant 300 ms, et aucun rendu en attente) : une frappe dans la recherche (la
//     pire de cinq), un tri par l'en-tête, l'ouverture d'une fiche (une ligne du tableau), « suivant » dans la fiche, le changement
//     d'exercice (2025 puis retour), le défilement jusqu'en bas (la pire image).
// Un geste sans objet sur un écran (pas de recherche, pas de tableau) se dit « — ». Le seuil du lent : un geste > 200 ms ou un
// onglet > 4 s, CPU ×4. Le JSON complet : outils/captures/sorties/charge-<passe>-<largeur>.json.
//
// Le navigateur ne reçoit JAMAIS le mandataire de l'environnement (voir vitrine.mjs) : toute requête hors du banc est coupée.
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'

// playwright-core : celui du dépôt s'il est installé (`npm i --no-save`, voir vitrine.mjs), sinon celui de l'environnement.
const { chromium } = await import('playwright-core').catch(() => import('/opt/node-tools/node_modules/playwright-core/index.mjs'))

const BASE = `http://127.0.0.1:${process.env.BANC_PORT ?? 5199}/`
const SORTIE = new URL('./sorties/', import.meta.url).pathname
mkdirSync(SORTIE, { recursive: true })
const RACINE_NAVIGATEURS = '/opt/pw-browsers'
const revision = existsSync(RACINE_NAVIGATEURS)
  ? readdirSync(RACINE_NAVIGATEURS).filter((d) => /^chromium-\d+$/.test(d)).sort().pop()
  : undefined
const executable = process.env.CHROMIUM ?? (revision
  ? ['chrome-linux', 'chrome-linux64'].map((d) => `${RACINE_NAVIGATEURS}/${revision}/${d}/chrome`).find((f) => existsSync(f))
  : undefined)

const args = process.argv.slice(2)
const option = (nom) => args.find((a) => a.startsWith(`--${nom}=`))?.split('=')[1]
const largeurs = args.filter((a) => /^\d+$/.test(a)).map(Number)
const LARGEURS = largeurs.length ? largeurs : [1440, 390]
const CPU = Number(option('cpu') ?? 4)
const FILTRE = option('ecrans')?.split(',') ?? null
const PASSES = option('passe') ? [option('passe')] : ['cabinet', 'client']
const D = 'd-charge'

const ECRANS = {
  cabinet: [
    { nom: "Vue d'ensemble", cle: 'checklist', chemin: `#/dossiers/${D}/checklist` },
    { nom: 'Justificatifs', cle: 'pieces', chemin: `#/dossiers/${D}/pieces` },
    { nom: 'Banque', cle: 'banque', chemin: `#/dossiers/${D}/banque` },
    { nom: 'Cotisations', cle: 'cotisations', chemin: `#/dossiers/${D}/cotisations` },
    { nom: 'Écritures', cle: 'ecritures', chemin: `#/dossiers/${D}/ecritures` },
    // La 2035 vit dans l'onglet Clôture (son PDF, ses cases) : l'onglet se mesure une fois, sous son nom.
    { nom: 'Clôture (2035)', cle: 'cloture', chemin: `#/dossiers/${D}/cloture` },
    { nom: 'Révision', cle: 'revision', chemin: `#/dossiers/${D}/revision` },
    { nom: 'Balance', cle: 'statistiques', chemin: `#/dossiers/${D}/statistiques` },
    { nom: 'Bilan', cle: 'bilan', chemin: `#/dossiers/${D}/bilan` },
    { nom: 'Estimation', cle: 'estimation', chemin: `#/dossiers/${D}/estimation` },
    { nom: 'TVA', cle: 'tva', chemin: `#/dossiers/${D}/tva` },
  ],
  client: [
    { nom: 'Accueil', cle: 'accueil', chemin: '#/accueil' },
    { nom: 'Mes pièces', cle: 'mes-pieces', chemin: '#/mes-pieces' },
    { nom: 'Ma banque', cle: 'ma-banque', chemin: '#/ma-banque' },
    // « Mon année » est une section de « Ma banque », rendue avec elle : elle se mesure dans « Ma banque ».
    { nom: 'Mes ventes', cle: 'mes-ventes', chemin: '#/mes-ventes' },
  ],
}
const ECHAUFFEMENT = { cabinet: '#/dossiers', client: '#/mes-informations' }

// Les observateurs, posés avant tout script de la page : les tâches longues et l'Event Timing, gardés dans `window.__perf`.
function poserLesObservateurs() {
  const perf = { longues: [], evenements: [], derniereMutation: 0 }
  window.__perf = perf
  // REACT AUSSI (CHARGE2-Q1, 30/11/2026) : un rendu différé (`useDeferredValue`) se découpe en tranches de quelques
  // millisecondes, sans aucune tâche longue, et ne touche le DOM qu'à sa fin — le calme se déclarait alors avant que la liste
  // filtrée soit à l'écran. Le crochet que React offre aux outils de développement (le même en production) donne la racine :
  // tant qu'elle porte un travail en attente (`pendingLanes`), rien n'est calme, et la dernière mise à l'écran compte comme la fin
  // d'une tâche. Le rafraîchissement de Vite enveloppe ce crochet sans le remplacer.
  const racines = new Set()
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true, isDisabled: false, renderers: new Map(), inject: () => 1, checkDCE: () => {},
    onScheduleFiberRoot: () => {}, onCommitFiberUnmount: () => {}, onPostCommitFiberRoot: () => {},
    onCommitFiberRoot: (_id, racine) => { racines.add(racine); perf.derniereMutation = performance.now() },
  }
  perf.reactOccupe = () => [...racines].some((r) => r.pendingLanes !== 0)
  new PerformanceObserver((l) => { for (const e of l.getEntries()) perf.longues.push({ debut: e.startTime, duree: e.duration }) })
    .observe({ type: 'longtask', buffered: true })
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) perf.evenements.push({ nom: e.name, debut: e.startTime, duree: e.duration, interaction: e.interactionId ?? 0 })
  }).observe({ type: 'event', buffered: true, durationThreshold: 16 })
  // Le calme : aucune tâche longue depuis `attente` ms, deux images passées. Rend l'instant où la dernière activité s'est finie.
  window.__calme = async (t0, attente = 300, plafond = 60_000) => {
    const image = () => new Promise((r) => requestAnimationFrame(() => r()))
    for (;;) {
      await image(); await image()
      const fins = perf.longues.filter((t) => t.debut + t.duree >= t0).map((t) => t.debut + t.duree)
      const derniere = Math.max(fins.length ? Math.max(...fins) : t0, perf.derniereMutation)
      const maintenant = performance.now()
      if (maintenant - derniere >= attente && !perf.reactOccupe()) return Math.max(derniere, t0) - t0
      if (maintenant - t0 > plafond) return maintenant - t0
      await new Promise((r) => setTimeout(r, 50))
    }
  }
  window.__depuis = (t0) => {
    const longues = perf.longues.filter((t) => t.debut >= t0)
    const evts = perf.evenements.filter((e) => e.debut >= t0)
    return {
      longues: longues.length, totalLongues: Math.round(longues.reduce((s, t) => s + t.duree, 0)),
      pireLongue: Math.round(Math.max(0, ...longues.map((t) => t.duree))),
      inp: Math.round(Math.max(0, ...evts.filter((e) => e.interaction > 0 || ['click', 'keydown', 'input', 'pointerup'].includes(e.nom)).map((e) => e.duree))),
    }
  }
}

// Le chargement d'un écran, joué dans la page : « utile » et « fin », relevés toutes les 25 ms (textContent, sans mise en page).
async function attendreLEcran(page, t0, plafond) {
  return page.evaluate(async ({ t0, plafond }) => {
    const main = () => document.querySelector('.main-contenu') ?? document.querySelector('.main')
    const charge = () => /Chargement/.test(main()?.textContent ?? '')
    const utileMaintenant = () => {
      const m = main()
      if (!m) return false
      // Le contenu de l'écran d'avant (marqué avant le changement d'adresse) ne compte pas : seul celui que l'écran neuf rend.
      const lignes = m.querySelectorAll('tbody tr, .card, .kpi, .widget, li')
      return [...lignes].some((e) => !e.closest('[data-charge-ancien]') && (e.textContent ?? '').trim().length > 20 && !/Chargement/.test(e.textContent ?? ''))
    }
    let utile = null
    let sansChargementDepuis = null
    for (;;) {
      const t = performance.now()
      if (utile === null && utileMaintenant()) utile = t - t0
      if (!charge() && (utile !== null || !main()?.querySelector('[data-charge-ancien]'))) {
        if (sansChargementDepuis === null) sansChargementDepuis = t
        if (t - sansChargementDepuis >= 400) return { utile, fin: sansChargementDepuis - t0, reste: null }
      } else sansChargementDepuis = null
      if (t - t0 > plafond) {
        const enCours = [...main().querySelectorAll('*')].filter((e) => e.children.length === 0 && /Chargement/.test(e.textContent ?? ''))
        return { utile, fin: null, reste: enCours.map((e) => (e.closest('.card, section')?.textContent ?? e.textContent).trim().slice(0, 80)).slice(0, 3) }
      }
      await new Promise((r) => setTimeout(r, 25))
    }
  }, { t0, plafond })
}

const maintenant = (page) => page.evaluate(() => performance.now())

// Un geste : `faire` le joue ; rend l'INP (Event Timing), le temps jusqu'au calme et les tâches longues, ou null s'il est sans objet.
async function geste(page, faire) {
  const t0 = await maintenant(page)
  const joue = await faire().catch((e) => ({ refus: String(e?.message ?? e).split('\n')[0].slice(0, 100) }))
  if (joue === false) return null
  if (joue?.refus) return { refus: joue.refus }
  const calme = await page.evaluate((t0) => window.__calme(t0), t0)
  const depuis = await page.evaluate((t0) => window.__depuis(t0), t0)
  return { calme: Math.round(calme), ...depuis }
}

// Marque le contenu affiché : « utile » ne le comptera pas (voir `attendreLEcran`), et « fin » attend qu'il soit parti.
const marquerLAncien = (page) => page.evaluate(() => {
  for (const e of document.querySelectorAll('.main-contenu > *, .main-contenu tbody, .main-contenu .card')) e.setAttribute('data-charge-ancien', '')
})

async function mesurerLEcran(page, ecran) {
  await marquerLAncien(page)
  const t0 = await maintenant(page)
  await page.evaluate((c) => { window.location.hash = c }, ecran.chemin)
  let chargement
  if (ecran.section) {
    await attendreLEcran(page, t0, 90_000)
    const bouton = page.locator('.main').getByRole('button', { name: ecran.section }).or(page.locator('.main').getByRole('tab', { name: ecran.section })).first()
    if (!(await bouton.count())) return { nom: ecran.nom, refus: 'section introuvable' }
    await marquerLAncien(page)
    const t1 = await maintenant(page)
    await bouton.click()
    chargement = await attendreLEcran(page, t1, 90_000)
    chargement.depuis = t1
  } else {
    chargement = await attendreLEcran(page, t0, 90_000)
    chargement.depuis = t0
  }
  await page.evaluate((t) => window.__calme(t), chargement.depuis)
  const duChargement = await page.evaluate((t) => window.__depuis(t), chargement.depuis)
  const noeuds = await page.evaluate(() => document.getElementsByTagName('*').length)
  const main = page.locator('.main')
  const mesure = {
    nom: ecran.nom, utile: chargement.utile === null ? null : Math.round(chargement.utile), fin: chargement.fin === null ? null : Math.round(chargement.fin),
    reste: chargement.reste, noeuds, longues: duChargement.longues, totalLongues: duChargement.totalLongues, pireLongue: duChargement.pireLongue,
  }

  // La recherche : cinq frappes, la pire ; puis le champ vidé.
  const recherche = main.locator('input[aria-label^="Rechercher"], input[type="search"], input[placeholder^="Rechercher"]').first()
  mesure.recherche = await (async () => {
    if (!(await recherche.count()) || !(await recherche.isVisible())) return null
    await recherche.click()
    const frappes = []
    for (const c of 'four5') frappes.push(await geste(page, async () => { await page.keyboard.press(c) }))
    const pire = frappes.reduce((p, f) => (f && (!p || f.inp > p.inp) ? f : p), null)
    await page.keyboard.press('Control+A')
    const vider = await geste(page, async () => { await page.keyboard.press('Backspace') })
    return { ...pire, vider: vider?.inp ?? null, calmeVider: vider?.calme ?? null }
  })()

  // Le tri : le premier en-tête triable du panneau central (EnTeteTriable : un bouton dans un `th`).
  mesure.tri = await geste(page, async () => {
    const t = main.locator('th button').first()
    if (!(await t.count()) || !(await t.isVisible())) return false
    await t.click({ timeout: 90_000 })
  })

  // La fiche : la première ligne du premier tableau ; « suivant » dans le volet, si la fiche en a un.
  mesure.fiche = await geste(page, async () => {
    // Une cellule sans case à cocher ni bouton : la case sélectionne, elle n'ouvre pas.
    const cellule = main.locator('table tbody tr td:not(:has(input, button, a))').first()
    if (!(await cellule.count()) || !(await cellule.isVisible())) return false
    await cellule.click({ timeout: 90_000 })
  })
  mesure.suivant = await geste(page, async () => {
    const b = page.getByRole('button', { name: /suivant$/ }).first()
    if (!(await b.count()) || !(await b.isVisible()) || !(await b.isEnabled())) return false
    await b.click()
  })
  // Fermer le volet (Échap) avant la suite, s'il s'est ouvert.
  await page.keyboard.press('Escape').catch(() => {})
  await page.evaluate(() => new Promise((r) => setTimeout(r, 200)))

  // L'exercice : l'onglet d'exercice voisin de l'en-tête (« Toutes » quand l'année n'en a qu'un), puis retour (non compté).
  const onglets = page.locator('[role="tablist"][aria-label="Exercice"]').first().locator('[role="tab"]')
  const actif = onglets.and(page.locator('[aria-selected="true"]')).first()
  const autre = onglets.and(page.locator('[aria-selected="false"]')).first()
  const nomActif = (await actif.count()) ? await actif.textContent() : null
  mesure.exercice = await geste(page, async () => {
    if (!nomActif || !(await autre.count()) || !(await autre.isVisible())) return false
    mesure.exerciceVers = (await autre.textContent())?.trim()
    await autre.click()
  })
  if (mesure.exercice && !mesure.exercice.refus) {
    await onglets.filter({ hasText: nomActif }).first().click()
    await page.evaluate(async () => { const t = performance.now(); await window.__calme(t) })
  }

  // Le défilement jusqu'en bas, par pas d'un écran : la pire image (l'écart entre deux images) et le temps total.
  mesure.defilement = await page.evaluate(async () => {
    const candidats = [document.querySelector('.main'), document.scrollingElement].filter(Boolean)
    const cible = candidats.find((e) => e.scrollHeight > e.clientHeight + 10)
    if (!cible) return null
    cible.scrollTop = 0
    const images = []
    let enCours = true
    const boucle = (t) => { images.push(t); if (enCours) requestAnimationFrame(boucle) }
    requestAnimationFrame(boucle)
    const t0 = performance.now()
    while (cible.scrollTop + cible.clientHeight < cible.scrollHeight - 2) {
      cible.scrollTop += cible.clientHeight
      await new Promise((r) => requestAnimationFrame(() => r()))
      if (performance.now() - t0 > 60_000) break
    }
    enCours = false
    const ecarts = images.slice(1).map((t, i) => t - images[i])
    return { total: Math.round(performance.now() - t0), pireImage: Math.round(Math.max(0, ...ecarts)), hauteur: cible.scrollHeight }
  })
  return mesure
}

const fmt = (v) => (v === null || v === undefined ? '—' : String(v))
const g = (x) => (x === null || x === undefined ? '—' : x.refus ? `refus (${x.refus})` : `${x.inp}/${x.calme}`)

const navigateur = await chromium.launch({ executablePath: executable })
const toutes = []
for (const passe of PASSES) {
  for (const largeur of LARGEURS) {
    const contexte = await navigateur.newContext({ viewport: { width: largeur, height: largeur < 600 ? 844 : 900 } })
    await contexte.addInitScript(({ client }) => {
      localStorage.setItem('banc-charge', '1')
      if (client) {
        localStorage.setItem('banc-client', '1')
        localStorage.setItem('jd-precompta-dossier-actif', 'd-charge')
      }
    }, { client: passe === 'client' })
    await contexte.addInitScript(poserLesObservateurs)
    await contexte.route(/^https?:\/\//, (r) => (r.request().url().startsWith(BASE) ? r.continue() : r.abort()))
    const page = await contexte.newPage()
    const cdp = await contexte.newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU })
    const tDepart = Date.now()
    // Le premier passage d'un banc froid compile toute l'application : la page peut mettre plus d'une minute à venir.
    await page.goto(`${BASE}${ECHAUFFEMENT[passe]}`, { timeout: 300_000 })
    await page.waitForSelector('.main', { timeout: 120_000 })
    await attendreLEcran(page, await maintenant(page), 90_000)
    console.log(`\n${passe}, ${largeur} px, CPU ×${CPU} — page prête en ${Date.now() - tDepart} ms (l'année générée dans le navigateur comprise)`)
    console.log('écran | utile | fin | nœuds | longues (n/total/pire) | recherche inp/calme | tri | fiche | suivant | exercice | défilement (pire image/total)')
    for (const ecran of ECRANS[passe].filter((e) => !FILTRE || FILTRE.includes(e.cle))) {
      const m = await mesurerLEcran(page, ecran).catch((e) => ({ nom: ecran.nom, refus: String(e?.message ?? e).split('\n')[0] }))
      m.passe = passe
      m.largeur = largeur
      toutes.push(m)
      if (m.refus && m.fin === undefined) { console.log(`${m.nom} | ${m.refus}`); continue }
      console.log([
        m.nom, fmt(m.utile), m.fin === null ? `> 90 s (${(m.reste ?? []).join(' ; ')})` : fmt(m.fin), fmt(m.noeuds),
        `${m.longues}/${m.totalLongues}/${m.pireLongue}`, g(m.recherche), g(m.tri), g(m.fiche), g(m.suivant), g(m.exercice),
        m.defilement ? `${m.defilement.pireImage}/${m.defilement.total}` : '—',
      ].join(' | '))
    }
    await contexte.close()
    writeFileSync(`${SORTIE}charge-${passe}-${largeur}.json`, JSON.stringify(toutes.filter((m) => m.passe === passe && m.largeur === largeur), null, 2))
  }
}
await navigateur.close()
console.log(`\nSeuil du lent : un geste > 200 ms (inp ou calme), un onglet > 4 000 ms, CPU ×${CPU}.`)
