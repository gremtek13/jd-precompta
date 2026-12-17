// L'ESPACE DU PRATICIEN DE LA DÉMONSTRATION, AU TÉLÉPHONE (04/12/2026) — outils/demonstration/DEROULE-CLIENT.md étape par étape, à
// 390 px, sur le dossier « Démonstration » tel que `demonstration.sql` l'écrit, vu par l'accès client de démonstration : les six
// cases que DEROULE.md coche la veille (« Dossier », « Ventes », « Banque », « Documents », « Achats », « Notes de frais » et « Caisse », celle-ci
// par le levier `banc-demonstration-cases`, demonstrationDuBanc.ts ; DEMOCLI-Q1 (A), 07/12/2026 : la case et la nature des recettes la veille).
// Le banc du cabinet (demonstration.mjs) joue déjà quelques écrans du praticien ; celui-ci les joue TOUS, au téléphone seul, et ne
// fait que lire : aucun geste n'écrit.
//
//   node outils/demonstration/versLeBanc.mjs "postgresql://…"     # une fois : les lignes du dossier, hors du dépôt
//   BANC_PORT=5311 npx vite --config outils/captures/vite.config.ts
//   BANC_PORT=5311 node outils/captures/demonstrationClient.mjs [--sortie=<dossier>] [--echelle=2] [--cases=caisse,comptes]
//
// La date de la page est figée au jour de la séance (`DATE_DEMO`, le 14/01/2027 à 10 h par défaut). Après chaque étape se relèvent
// et se comptent, comme dans demonstration.mjs : l'attente de l'étape (une faute si elle expire), toute erreur de la page, un
// message brut, un bandeau de lecture partielle, les débordements et les boutons recouverts (mesures.mjs). Chaque étape laisse sa
// capture de l'écran (`NN-nom.png`, ce que le cabinet montre) et de la page entière (`NN-nom-page.png`, pour la relire).
// PIÈGE (en-tête de vitrine.mjs) : le mandataire de l'environnement n'est JAMAIS donné au navigateur.
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { BASE_DU_BANC } from './ecrituresLibres.mjs'
import { mesurerLesBoutons, mesurerLesDebordements } from './mesures.mjs'

const args = process.argv.slice(2)
const option = (nom, defaut) => args.find((a) => a.startsWith(`--${nom}=`))?.slice(nom.length + 3) ?? defaut
const largeur = Number(option('largeur', 390))
const echelle = Number(option('echelle', 1))
const cases = option('cases', 'caisse')
const SORTIE = `${option('sortie', new URL('./sorties/demonstration-client/', import.meta.url).pathname)}/${largeur}/`
rmSync(SORTIE, { recursive: true, force: true })
mkdirSync(SORTIE, { recursive: true })
const DATE_DEMO = process.env.DATE_DEMO ?? '2027-01-14T10:00:00+01:00'
const D = 'de300000-0000-4000-8000-000000003025'

const principal = (page) => page.locator('.main')
const attendre = (page, texte, timeout = 15000) => principal(page).getByText(texte).first().waitFor({ timeout })
const defiler = async (page, texte) => {
  const cible = principal(page).getByText(texte).first()
  await cible.waitFor({ timeout: 15000 })
  await cible.evaluate((e) => e.scrollIntoView({ block: 'start' }))
  // La barre du haut du téléphone est fixe : le titre visé descend sous elle.
  await page.evaluate(() => window.scrollBy(0, -72))
}
const vue = async (page, nom) => {
  const onglet = principal(page).getByRole('tab', { name: nom, exact: true }).first()
  await onglet.waitFor({ timeout: 15000 })
  await onglet.click()
  await page.waitForTimeout(800)
}

const ETAPES = [
  { nom: 'accueil', chemin: '#/accueil', jouer: async (page) => { await attendre(page, /Bonjour|Ton espace|Ta banque/) } },
  { nom: 'mes-pieces', chemin: '#/mes-pieces', jouer: async (page) => { await attendre(page, /Dépose|Déposer/) } },
  { nom: 'ma-banque', chemin: '#/ma-banque', jouer: async (page) => { await attendre(page, 'Mon année') } },
  {
    nom: 'ma-banque-mon-annee', chemin: '#/ma-banque',
    jouer: async (page) => {
      // En janvier, « Mon année » s'ouvre sur l'année en cours, qu'aucun relevé ne couvre encore : choisir 2026.
      await attendre(page, 'Mon année')
      await page.getByLabel('Année', { exact: true }).first().selectOption('2026')
      await page.waitForTimeout(800)
      await defiler(page, 'Mon année')
    },
  },
  {
    nom: 'ma-banque-comparer-les-annees', chemin: null,
    jouer: async (page) => {
      // En janvier, la comparaison coche l'année en cours (vide) et la précédente : montrer 2026 contre 2025.
      await defiler(page, /Comparer les années/)
      const annees = principal(page).locator('fieldset', { has: page.locator('legend', { hasText: 'Années' }) }).first()
      await annees.getByLabel('2025', { exact: true }).check()
      await annees.getByLabel('2027', { exact: true }).uncheck()
      await page.waitForTimeout(600)
      await defiler(page, /Comparer les années/)
    },
  },
  {
    nom: 'ma-banque-assurance-maladie', chemin: null,
    jouer: async (page) => { await defiler(page, /Paiements de l.assurance maladie/) },
  },
  {
    nom: 'mes-ventes-factures', chemin: '#/mes-ventes',
    jouer: async (page) => {
      await attendre(page, 'M2026-0040')
      // La facture en retard, en tête de la liste.
      const retard = principal(page).getByText(/En retard/).first()
      await retard.evaluate((e) => e.closest('tr')?.scrollIntoView({ block: 'start' }))
      await page.evaluate(() => window.scrollBy(0, -72))
    },
  },
  {
    nom: 'mes-ventes-apercu', chemin: null,
    jouer: async (page) => {
      const ligne = page.locator('tr', { hasText: 'M2026-0048' }).first()
      await ligne.waitFor({ timeout: 15000 })
      await ligne.scrollIntoViewIfNeeded()
      await ligne.getByRole('button', { name: 'Aperçu', exact: true }).click()
      await page.getByRole('dialog').last().getByText('Atelier Bois Imaginaire SARL').first().waitFor({ timeout: 15000 })
    },
    fermer: async (page) => { await page.keyboard.press('Escape') },
  },
  { nom: 'mes-ventes-devis', chemin: null, jouer: async (page) => { await vue(page, 'Devis'); await attendre(page, 'D2026-0002') } },
  { nom: 'mes-ventes-reglements', chemin: null, jouer: async (page) => { await vue(page, 'Règlements'); await page.waitForTimeout(800) } },
  {
    nom: 'ma-caisse', chemin: '#/ma-caisse',
    jouer: async (page) => {
      await attendre(page, 'Ta caisse')
      await page.locator('#caisse-annee').selectOption('2026')
      await page.waitForTimeout(600)
      await page.getByLabel('Mois', { exact: true }).first().selectOption({ label: 'novembre' })
      await page.waitForTimeout(800)
    },
  },
  { nom: 'mon-echeancier', chemin: '#/mon-echeancier', jouer: async (page) => { await attendre(page, /Urssaf|URSSAF/) } },
  { nom: 'mon-analyse', chemin: '#/mon-analyse', jouer: async (page) => { await attendre(page, 'Tes indicateurs') } },
  {
    nom: 'mon-analyse-ventes', chemin: null,
    jouer: async (page) => {
      // En janvier, « Tes ventes en détail » s'ouvre sur l'année en cours : choisir 2026.
      await page.locator('#analyse-annee').selectOption('2026')
      await page.waitForTimeout(800)
      await defiler(page, 'Tes ventes en détail')
    },
  },
  { nom: 'ma-tresorerie', chemin: '#/ma-tresorerie', jouer: async (page) => { await attendre(page, /Jusqu.au/) } },
  { nom: 'ma-simulation', chemin: '#/ma-simulation', jouer: async (page) => { await attendre(page, /Projection/) } },
  { nom: 'mes-documents', chemin: '#/mes-documents', jouer: async (page) => { await attendre(page, 'Mes documents') } },
  { nom: 'mes-demandes', chemin: '#/mes-demandes', jouer: async (page) => { await attendre(page, 'Mes demandes') } },
  { nom: 'mes-achats', chemin: '#/mes-achats', jouer: async (page) => { await attendre(page, 'Mes achats') } },
  { nom: 'mes-notes-de-frais', chemin: '#/mes-notes-de-frais', jouer: async (page) => { await attendre(page, 'Mes notes de frais') } },
  {
    nom: 'menu-plus', chemin: '#/accueil',
    jouer: async (page) => {
      const plus = page.getByRole('button', { name: /Plus|Autres|…/ }).last()
      await plus.waitFor({ timeout: 10000 })
      await plus.click()
      await page.waitForTimeout(600)
    },
    fermer: async (page) => { await page.keyboard.press('Escape') },
  },
]

const BRUT = /maquette|permission denied|violates|duplicate key|\[object Object\]|\bundefined\b|\bNaN\b|TypeError|ReferenceError|Cannot read prop|PGRST\d|42501|23514|P0001|\d\.\d{2}\s?(?:€|[A-Z]{3}\b)|(?<![\w-])\d{4}-\d{2}-\d{2}(?![\w-])/
const PARTIEL = /pas pu être affichée?s? en entier|lu(e|s|es)? en partie|lecture partielle|n’a pas pu être lu|n'a pas pu être lu|Impossible de (lire|charger)|illisibles?\b/i
// Le client se tutoie : un « vous » dans son espace est une faute de registre.
const VOUVOIEMENT = /\b(vous|votre|vos)\b/i

const RACINE_NAVIGATEURS = '/opt/pw-browsers'
const revision = existsSync(RACINE_NAVIGATEURS)
  ? readdirSync(RACINE_NAVIGATEURS).filter((d) => /^chromium-\d+$/.test(d)).sort().pop()
  : undefined
const executable = process.env.CHROMIUM ?? (revision
  ? ['chrome-linux', 'chrome-linux64'].map((d) => `${RACINE_NAVIGATEURS}/${revision}/${d}/chrome`).find((f) => existsSync(f))
  : undefined)
// `--lang` : sans lui, les champs de date du navigateur sans tête paraissaient en anglais (« mm/dd/yyyy »), ce qu'un téléphone français
// ne montre pas.
const navigateur = await chromium.launch({ executablePath: executable, args: ['--lang=fr-FR'], env: { ...process.env, LANG: 'fr_FR.UTF-8', LANGUAGE: 'fr' } })
const contexte = await navigateur.newContext({
  viewport: { width: largeur, height: 844 }, deviceScaleFactor: echelle, locale: 'fr-FR', timezoneId: 'Europe/Paris', isMobile: true, hasTouch: true,
})
await contexte.addInitScript((leviers) => {
  try {
    for (const [cle, valeur] of Object.entries(leviers)) localStorage.setItem(cle, valeur)
  } catch { /* un cadre sans stockage */ }
}, { 'banc-demonstration': '1', 'banc-client': '1', 'jd-precompta-dossier-actif': D, 'banc-demonstration-cases': cases })
const page = await contexte.newPage()
const toucher = await contexte.newCDPSession(page)
await page.clock.setFixedTime(new Date(DATE_DEMO))
let fautes = []
page.on('console', (m) => { if (m.type() === 'error') fautes.push(`console : ${m.text().split('\n')[0].slice(0, 200)}`) })
page.on('pageerror', (e) => fautes.push(`exception de la page : ${String(e?.message ?? e).split('\n')[0].slice(0, 200)}`))

let fautesTotales = 0
let numero = 0
for (const etape of ETAPES) {
  numero += 1
  fautes = []
  const remarques = []
  if (etape.chemin) {
    await page.goto(`${BASE_DU_BANC}${etape.chemin}`)
    await page.waitForTimeout(1500)
  }
  try {
    await etape.jouer(page)
  } catch (e) {
    fautes.push(`l’étape n’a pas abouti : ${String(e?.message ?? e).split('\n')[0].slice(0, 260)}`)
  }
  await page.waitForTimeout(800)
  const releve = await page.evaluate(({ brut, partiel, vous }) => {
    const texte = document.body.innerText
    const lignes = texte.split('\n')
    return {
      bruts: lignes.filter((l) => new RegExp(brut).test(l)).map((l) => l.trim().slice(0, 160)),
      partiels: lignes.filter((l) => new RegExp(partiel, 'i').test(l)).map((l) => l.trim().slice(0, 200)),
      vous: lignes.filter((l) => new RegExp(vous, 'i').test(l)).map((l) => l.trim().slice(0, 200)),
    }
  }, { brut: BRUT.source, partiel: PARTIEL.source, vous: VOUVOIEMENT.source })
  for (const b of releve.bruts) fautes.push(`message brut à l’écran : « ${b} »`)
  for (const b of releve.vous) fautes.push(`vouvoiement dans l’espace du client : « ${b} »`)
  for (const b of releve.partiels) remarques.push(`à relire (lecture partielle ?) : « ${b} »`)
  fautes.push(...await mesurerLesDebordements(page, null, false))
  fautes.push(...(await mesurerLesBoutons(page, null)).fautes)
  const base = `${SORTIE}${String(numero).padStart(2, '0')}-${etape.nom}`
  await page.screenshot({ path: `${base}.png` })
  await page.screenshot({ path: `${base}-page.png`, fullPage: true })
  // La capture de la page entière retire, dans Chromium, l'émulation du toucher que le contexte pose (`hasTouch`) : les étapes
  // suivantes se lisaient alors à la souris (`(hover: none)` faux), et « Mes pièces » disait « Glisse tes fichiers ici », ce
  // qu'un téléphone ne montre pas (vu le 05/12/2026). Elle se repose après chaque capture.
  await toucher.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 })
  writeFileSync(`${base}.txt`, await page.locator('body').innerText().catch(() => ''))
  if (etape.fermer) await etape.fermer(page).catch(() => {})
  console.log(`${String(numero).padStart(2, '0')} ${etape.nom} : ${fautes.length === 0 ? 'joué, rien à redire' : `${fautes.length} faute(s)`}`
    + fautes.map((f) => `\n   FAUTE ${f}`).join('') + remarques.map((r) => `\n   remarque : ${r}`).join(''))
  fautesTotales += fautes.length
}
await navigateur.close()
console.log(`\n${ETAPES.length} étape(s) jouée(s) à ${largeur} px, le ${DATE_DEMO} : ${fautesTotales} faute(s).`)
process.exitCode = fautesTotales > 0 ? 1 : 0
