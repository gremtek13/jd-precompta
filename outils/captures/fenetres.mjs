// LE CLAVIER DES FENÊTRES, ÉPROUVÉ DANS UN NAVIGATEUR (FEN-Q1 (A), 02/12/2026). Le crochet `useFocusDeLaFenetre` et
// `CarteDeFenetre` (lib/focusApresGeste.ts, lib/clavierDesFenetres.ts) tiennent cinquante et une fenêtres ; leurs tests d'écran les
// éprouvent sous jsdom, qui ne fait ni Tab ni mise en page. Ce banc rejoue les visites de debordements.mjs (exportées par lui,
// sans les mesurer), et devant chaque fenêtre qu'une visite laisse ouverte — la carte `[role="dialog"]` ou `[role="alertdialog"]`
// du dessus — il juge, au vrai clavier :
//   1. le focus est DANS la fenêtre ;
//   2. 60 Tab puis 30 Maj+Tab ne le font jamais sortir (ni vers la page, ni vers le document) ;
//   3. Échap, sans rien de tapé dans la fenêtre, ne pose AUCUNE question (`window.confirm`) — sauf les trois fenêtres que la question
//      FEN1-Q1 du cabinet nomme (la plateforme du client, l'adresse de réception, le prévisionnel), notées à part, jamais fautives ;
//      quand la visite a tapé dans la fenêtre, la question est attendue et acceptée ;
//   4. Échap ferme la fenêtre et rend le focus à son OUVREUR — l'élément cliqué quand la carte est entrée dans la page (relevé par
//      un script d'initialisation : le dernier `pointerdown` ou la dernière touche, au moment où le dialogue apparaît).
//      Quand l'ouvreur a quitté la page (la fenêtre de choix fermée avant la confirmation d'un remplacement, le bouton d'un encart
//      retiré le temps de sa relecture), l'écran dit où le focus revient (FEN2-Q1, FEN2-Q2, `useFocusRenduALaFermeture`) : rendu
//      dans la page, la fenêtre est juste et se compte ; retombé au document, c'est une faute.
// Une visite qui ne se joue pas (sa fenêtre d'avant fermée par Échap, un drapeau baissé) se compte à part, comme dans
// debordements.mjs : ce n'est pas une faute du clavier. Les noms des fenêtres atteintes se comptent (leur nom accessible).
//
//   npx vite --config outils/captures/vite.config.ts      # le banc (voir vitrine.mjs) ; BANC_PORT pour un autre port
//   node outils/captures/fenetres.mjs [largeur] [passe]    # passe : client, client-banque, client-caisse, client-documents, membre ou cabinet-neuf (cabinet sinon)
//   VISITES=factures node outils/captures/fenetres.mjs     # les visites dont le nom commence ainsi
//
// Ne JAMAIS donner au navigateur le mandataire de l'environnement (en-tête de vitrine.mjs) : toute requête hors du banc est coupée.
import { chromium } from 'playwright-core'
import { existsSync, readdirSync } from 'node:fs'
import { BASE_DU_BANC } from './ecrituresLibres.mjs'
import { attendreLEtat } from './attente.mjs'
import {
  VISITES, VISITES_BANQUE_CLIENT, VISITES_CABINET_NEUF, VISITES_CAISSE_CLIENT, VISITES_CLIENT, VISITES_DOCUMENTS_CLIENT, VISITES_MEMBRE, preparerLaPasse,
} from './debordements.mjs'

// Les trois fenêtres de FEN1-Q1, qui demandent confirmation sans saisie : notées, laissées telles quelles jusqu'à la réponse.
const FEN1_Q1 = /plateforme|adresse de réception|prévisionnel/i

const largeur = Number(process.argv[2] ?? 1440)
const passe = process.argv[3] ?? 'cabinet'
const client = ['client', 'client-banque', 'client-caisse', 'client-documents'].includes(passe) ? passe : null
const membre = passe === 'membre'
const neuf = passe === 'cabinet-neuf'
const visites = neuf ? VISITES_CABINET_NEUF : membre ? VISITES_MEMBRE
  : client === 'client-caisse' ? VISITES_CAISSE_CLIENT
  : client === 'client-documents' ? VISITES_DOCUMENTS_CLIENT
  : client === 'client-banque' ? [...VISITES_CLIENT, ...VISITES_BANQUE_CLIENT]
  : client ? VISITES_CLIENT : VISITES
const prefixe = process.env.VISITES ?? ''

const RACINE_NAVIGATEURS = '/opt/pw-browsers'
const revision = existsSync(RACINE_NAVIGATEURS)
  ? readdirSync(RACINE_NAVIGATEURS).filter((d) => /^chromium-\d+$/.test(d)).sort().pop()
  : undefined
const executable = process.env.CHROMIUM ?? (revision
  ? ['chrome-linux', 'chrome-linux64'].map((d) => `${RACINE_NAVIGATEURS}/${revision}/${d}/chrome`).find((f) => existsSync(f))
  : undefined)

const navigateur = await chromium.launch({ executablePath: executable })
const contexte = await navigateur.newContext({ viewport: { width: largeur, height: 900 } })
await preparerLaPasse(contexte, { barre: null, panneau: null, client, membre, neuf })
// L'ouvreur de chaque fenêtre et la saisie qu'on y a faite, relevés dans la page.
await contexte.addInitScript(() => {
  const FOCALISABLE = 'a[href], button, input, select, textarea, summary, [tabindex]'
  const DIALOGUE = '[role="dialog"], [role="alertdialog"]'
  let dernier = null
  const noter = (e) => {
    // Un clic sur ce qui ne se focalise pas (la ligne d'un tableau) efface l'ouvreur : sinon celui d'une visite d'avant, resté dans
    // la page (un `goto` qui ne change que le fragment ne la recharge pas), passerait pour l'ouvreur de cette fenêtre-ci.
    dernier = e.target instanceof Element ? e.target.closest(FOCALISABLE) : null
  }
  document.addEventListener('pointerdown', noter, true)
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') noter(e) }, true)
  const ouvreurs = new WeakMap()
  window.__bancOuvreur = (d) => ouvreurs.get(d) ?? null
  const surSaisie = (e) => {
    for (let n = e.target instanceof Element ? e.target.closest(DIALOGUE) : null; n; n = n.parentElement?.closest(DIALOGUE) ?? null) {
      n.setAttribute('data-banc-saisi', '1')
    }
  }
  document.addEventListener('input', surSaisie, true)
  document.addEventListener('change', surSaisie, true)
  new MutationObserver((liste) => {
    for (const m of liste) {
      for (const n of m.addedNodes) {
        if (!(n instanceof Element)) continue
        const dialogues = [...(n.matches(DIALOGUE) ? [n] : []), ...n.querySelectorAll(DIALOGUE)]
        for (const d of dialogues) if (!ouvreurs.has(d)) ouvreurs.set(d, dernier)
      }
    }
  }).observe(document, { childList: true, subtree: true })
})
await contexte.route(/^https?:\/\//, (r) => (r.request().url().startsWith(BASE_DU_BANC) ? r.continue() : r.abort()))
let page = await contexte.newPage()

// La fenêtre du dessus : un dialogue visible qui n'en contient aucun autre visible, le dernier dans l'ordre du document. Elle reçoit
// la marque `data-banc-haut` ; rendue : son nom, si la visite y a tapé, et si le focus y est.
async function marquerLeDessus() {
  return page.evaluate(() => {
    for (const d of document.querySelectorAll('[data-banc-haut]')) d.removeAttribute('data-banc-haut')
    const visible = (d) => d.isConnected && d.getClientRects().length > 0 && getComputedStyle(d).visibility !== 'hidden'
    const tous = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].filter(visible)
    const feuilles = tous.filter((d) => !tous.some((a) => a !== d && d.contains(a)))
    const haut = feuilles.at(-1)
    if (!haut) return null
    haut.setAttribute('data-banc-haut', '1')
    const parId = (haut.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ').trim()
    const titre = haut.querySelector('h1, h2, h3, h4')?.textContent ?? ''
    const nom = (haut.getAttribute('aria-label') ?? parId) || titre || '(sans nom)'
    return {
      nom: nom.replace(/\s+/g, ' ').slice(0, 90),
      saisi: haut.hasAttribute('data-banc-saisi'),
      focusDedans: haut.contains(document.activeElement),
    }
  })
}

const etatDuFocus = () => page.evaluate(() => {
  const haut = document.querySelector('[data-banc-haut]')
  const a = document.activeElement
  return {
    dedans: haut !== null && haut.contains(a),
    ou: a === null || a === document.body ? 'le document' : `${a.tagName.toLowerCase()}${a.textContent ? ` « ${a.textContent.trim().slice(0, 40)} »` : ''}`,
  }
})

const fautes = []
const notees = []
const atteintes = new Map()
let nonJouees = 0
let sansFenetre = 0
let jugees = 0
let rendusAilleurs = 0
let baissees = 0
for (const { dossier, onglet, chemin, nom, apres, drapeau } of visites.filter((v) => v.nom.startsWith(prefixe))) {
  if (!apres) continue
  try {
    // Le chargement aussi : un banc engorgé qui n'ouvre pas la page dans les 30 s fait une visite non jouée, pas la fin du passage.
    await page.goto(`${BASE_DU_BANC}${chemin ?? `#/dossiers/${dossier}/${onglet}`}`)
    await attendreLEtat(page)
    // Une visite derrière un drapeau baissé ne se joue pas, comme dans debordements.mjs : la balise `banc-drapeaux` dit ce qui est levé.
    if (drapeau) {
      const leves = (await page.locator('meta[name="banc-drapeaux"]').getAttribute('content', { timeout: 3000 }).catch(() => null)) ?? ''
      if (!leves.split(',').includes(drapeau)) {
        baissees += 1
        console.log(`${nom} : non jouée (drapeau baissé : servir avec BANC_DRAPEAUX=${drapeau})`)
        continue
      }
    }
    await apres(page)
  } catch (e) {
    nonJouees += 1
    // Un onglet qui plante (un banc à court de mémoire) se remplace : sinon toutes les visites suivantes tomberaient avec lui.
    if (/crashed/i.test(String(e?.message ?? e))) page = await contexte.newPage()
    console.log(`${nom} : la visite ne s’est pas jouée (${String(e?.message ?? e).split('\n')[0].slice(0, 120)})`)
    continue
  }
  await page.waitForTimeout(400)
  const haut = await marquerLeDessus()
  if (haut === null) { sansFenetre += 1; continue }
  jugees += 1
  atteintes.set(haut.nom, (atteintes.get(haut.nom) ?? 0) + 1)
  const ici = []
  if (!haut.focusDedans) ici.push(`le focus n’est pas dans la fenêtre (${(await etatDuFocus()).ou})`)
  // Tab et Maj+Tab : le focus ne sort jamais.
  for (const [touche, n] of [['Tab', 60], ['Shift+Tab', 30]]) {
    for (let i = 0; i < n; i++) {
      await page.keyboard.press(touche)
      const f = await etatDuFocus()
      if (!f.dedans) { ici.push(`${touche} n° ${i + 1} sort de la fenêtre, vers ${f.ou}`); break }
    }
  }
  // Échap : une question éventuelle est relevée, puis acceptée (la fenêtre se ferme et le banc continue).
  const questions = []
  const surQuestion = (d) => { questions.push(d.message()); void d.accept().catch(() => {}) }
  page.on('dialog', surQuestion)
  const ouvreurAvant = await page.evaluate(() => {
    const o = window.__bancOuvreur(document.querySelector('[data-banc-haut]'))
    if (o) o.setAttribute('data-banc-ouvreur', '1')
    return o === null ? null : `${o.tagName.toLowerCase()} « ${(o.textContent ?? '').trim().slice(0, 40)} »`
  })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
  page.off('dialog', surQuestion)
  const apresEchap = await page.evaluate(() => {
    const haut = document.querySelector('[data-banc-haut]')
    const ouvreur = document.querySelector('[data-banc-ouvreur]')
    if (ouvreur) ouvreur.removeAttribute('data-banc-ouvreur')
    const a = document.activeElement
    return {
      fermee: haut === null || haut.getClientRects().length === 0,
      ouvreurLa: ouvreur !== null,
      surOuvreur: ouvreur !== null && a === ouvreur,
      ou: a === null || a === document.body ? 'le document' : `${a.tagName.toLowerCase()} « ${(a.textContent ?? '').trim().slice(0, 40)} »`,
    }
  })
  if (questions.length > 0 && !haut.saisi) {
    if (FEN1_Q1.test(haut.nom)) notees.push(`${nom} [${haut.nom}] : question sans saisie (FEN1-Q1) — « ${questions[0].slice(0, 100)} »`)
    else ici.push(`Échap sans saisie pose une question : « ${questions[0].slice(0, 100)} »`)
  }
  if (!apresEchap.fermee) ici.push('Échap ne ferme pas la fenêtre')
  else if (ouvreurAvant === null) notees.push(`${nom} [${haut.nom}] : ouvreur non relevé (fenêtre ouverte sans clic), focus sur ${apresEchap.ou}`)
  // L'ouvreur parti de la page (FEN2-Q1, FEN2-Q2) : l'écran dit où le focus revient ; au document, c'est une faute.
  else if (!apresEchap.ouvreurLa && apresEchap.ou === 'le document') ici.push(`l’ouvreur ${ouvreurAvant} a quitté la page, et le focus retombe au document`)
  else if (!apresEchap.ouvreurLa) rendusAilleurs += 1
  else if (!apresEchap.surOuvreur) ici.push(`le focus ne revient pas à l’ouvreur ${ouvreurAvant} mais à ${apresEchap.ou}`)
  if (ici.length > 0) fautes.push(`${nom} [${haut.nom}] :\n   ${ici.join('\n   ')}`)
  console.log(`${nom} [${haut.nom}] : ${ici.length === 0 ? 'juste' : `${ici.length} faute(s)`}`)
}
await navigateur.close()
console.log(`\n— Notées (pas des fautes) —\n${notees.join('\n') || 'aucune'}`)
console.log(`\n— Fautes —\n${fautes.join('\n') || 'aucune'}`)
console.log(`\nFenêtres atteintes (noms distincts) : ${atteintes.size}\n${[...atteintes.keys()].sort().map((n) => `  · ${n}`).join('\n')}`)
console.log(`\n${fautes.length} fenêtre(s) en faute sur ${jugees} jugée(s), à ${largeur} px, passe ${passe} ; ${rendusAilleurs} dont l’ouvreur a quitté la page, le focus rendu dans la page ; ${sansFenetre} visite(s) sans fenêtre, ${nonJouees} non jouée(s)${baissees ? `, ${baissees} derrière un drapeau baissé` : ''}.`)
process.exitCode = fautes.length > 0 ? 1 : 0
