// LE PARCOURS DU CABINET À 390 PX (19/12/2026) — le chef du cabinet suit l'application sur son iPhone, et y fera la démonstration
// de janvier 2027 à un autre cabinet : le dossier BNC de santé en trésorerie, exonéré, du banc (le cabinet infirmier, d1), vu sur
// un iPhone émulé (Chromium sous `devices['iPhone 13']`, jamais WebKit), du mot de passe à l'onglet Accès. La connexion ; le tableau
// de bord ; le dossier ouvert depuis sa liste ; la Vue d'ensemble, un point touché et l'écran qu'il nomme ; Justificatifs (une
// fiche ouverte, précédent et suivant, une pièce validée) ; Banque (un relevé CSV importé, un mouvement ouvert, « Associer » une
// pièce, « Affecter » une catégorie, le lot des règles) ; Caisse ; Écritures (« Générer ») ; Cotisations (la carte du début
// d'activité, une échéance) ; Clôture (les préalables, la 2035) ; Informations ; Accès ; le menu « … » d'une facture émise ; le
// menu du compte ; le bouton « Retour » de la barre du haut ; la fiche flottante et sa garde de sortie. Le compte est le chef du
// cabinet du banc (`comptable_en_chef`) ; la page s'ouvre sans session (`banc-sans-session`) et le mot de passe du banc ouvre la
// session ; les gestes écrivent sous `banc-ecritures`. Le modèle : parcoursDuPraticien.mjs.
//
//   npx vite --config outils/captures/vite.config.ts              # sert l'application (voir vitrine.mjs)
//   node outils/captures/parcoursDuCabinet.mjs                    # BANC_PORT pour une seconde copie de travail
//   PARCOURS_DATE=2027-01-12T10:00:00+01:00 node …          # l'heure de la page figée (le passage d'année)
//   PARCOURS_CLICHES=/un/dossier node outils/captures/parcoursDuCabinet.mjs   # garde une image et le texte de chaque étape
//
// Une faute se compte (le script échoue) : une étape dont l'attente expire ; une page plus large que l'écran ; un texte qui tutoie
// le cabinet (la règle de registreDuCabinet.test.ts), porte un message technique ou un message du moteur en anglais ; une erreur de
// la console ; ce que mesures.mjs juge (débordement du panneau central, mot ou montant coupé, bouton d'une fenêtre que rien ne
// dégage) ; un bouton du panneau central ou de la fiche flottante que la barre du bas couvre encore, la page défilée jusqu'au bout.
// Se dit sans se compter (une remarque) : un tableau qui ne se replie pas en fiches (`table-empilable`) ET défile de côté.
// Le navigateur part en français (`--lang=fr-FR`) : sinon les champs natifs parlent anglais, ce qu'un iPhone français ne fait pas.
// CE QUE LE BANC NE PROUVE PAS : Safari (la roue des dates, `window.confirm` d'iOS, le défilement élastique sous la barre du bas),
// le vrai clavier tactile qui mange la moitié de l'écran, ni la base (le faux Supabase n'a ni RLS ni refus ; la validation d'un
// exercice est hors du banc) — un parcours vert dit que l'ÉCRAN mène au bout, rien de plus.
import { chromium, devices } from 'playwright-core'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { mesurerLesBoutons, mesurerLesDebordements } from './mesures.mjs'
import { ouvrirLeMenuDeLigne } from './menuDeLigne.mjs'
import { RELEVES_OFX } from './relevesOfx.mjs'

const BASE = `http://127.0.0.1:${process.env.BANC_PORT ?? 5199}/`
const CLICHES = process.env.PARCOURS_CLICHES ?? null
if (CLICHES) mkdirSync(CLICHES, { recursive: true })
const MOT_DE_PASSE_DU_BANC = 'Banc-Praticien-2026!'

const rev = readdirSync('/opt/pw-browsers').filter((d) => /^chromium-\d+$/.test(d)).sort().pop()
const exe = ['chrome-linux', 'chrome-linux64'].map((d) => `/opt/pw-browsers/${rev}/${d}/chrome`).find((f) => existsSync(f))
// `--lang` ne suffit pas : les contrôles natifs (le bouton d'un champ de fichier, l'ordre jour/mois d'un champ de date) suivent la
// langue du PROCESSUS. Sans `LANG`, la fiche d'une pièce montrait « Choose File » et la caisse « 09/24/2026 », ce qu'un iPhone
// français ne montre jamais.
const nav = await chromium.launch({ executablePath: exe, args: ['--lang=fr-FR'], env: { ...process.env, LANG: 'fr_FR.UTF-8', LANGUAGE: 'fr' } })
const { defaultBrowserType: _type, ...iphone } = devices['iPhone 13']
const ctx = await nav.newContext({ ...iphone, locale: 'fr-FR', timezoneId: 'Europe/Paris' })
const leviers = { 'banc-sans-session': '1', 'banc-ecritures': '1' }
await ctx.addInitScript((l) => { for (const [k, v] of Object.entries(l)) localStorage.setItem(k, v) }, leviers)
// Rien ne sort du banc : toute adresse hors de l'application est coupée.
await ctx.route(/^https?:\/\//, (r) => (r.request().url().startsWith(BASE) ? r.continue() : r.abort()))
const page = await ctx.newPage()
// `PARCOURS_DATE` (19/12/2026) : l'heure de la page figée à un instant donné (comme `DATE_DEMO` de demonstration.mjs ; seule l'heure
// est figée, les minuteries tournent), pour rejouer le parcours au passage d'année. Sans elle, l'heure de la machine, comme avant.
const DATE_DU_PARCOURS = process.env.PARCOURS_DATE ?? null
if (DATE_DU_PARCOURS) await page.clock.setFixedTime(new Date(DATE_DU_PARCOURS))
// Une attente qui n'aboutit pas se dit vite : à 30 s par défaut, une étape ratée en ferait expirer dix derrière elle.
page.setDefaultTimeout(8000)

const fautes = []
const remarques = new Set()
const faute = (etape, texte) => { fautes.push(`${etape} : ${texte}`); console.log(`FAUTE ${etape} : ${texte}`) }
const remarque = (etape, texte) => { if (!remarques.has(texte)) { remarques.add(texte); console.log(`note ${etape} : ${texte}`) } }
let etapeCourante = 'ouverture'
// Les `window.confirm` du parcours : acceptés, sauf quand une étape veut l'inverse (`refuserLaProchaine`), et tous notés.
const questions = []
let refuserLaProchaine = false
page.on('dialog', (d) => {
  questions.push(d.message())
  if (refuserLaProchaine && d.type() === 'confirm') { refuserLaProchaine = false; return d.dismiss() }
  return d.accept()
})
page.on('console', (m) => { if (m.type() === 'error') faute(etapeCourante, `console : ${m.text().slice(0, 200)}`) })
page.on('pageerror', (e) => faute(etapeCourante, `exception : ${String(e).slice(0, 200)}`))

// Le cabinet se vouvoie : la règle de src/lib/registreDuCabinet.test.ts, appliquée au texte rendu.
const TUTOIEMENT = /(?<![\p{L}\p{N}_])(?:tu|toi|ton|ta|tes|te)(?![\p{L}\p{N}_])|(?<![\p{L}\p{N}_])t['’]/iu
const TECHNIQUE = /\[object Object\]|\bundefined\b|\bNaN\b|permission denied|violates|Failed to fetch|Load failed|TypeError|Invalid Date/
// L'anglais d'un moteur ou d'un service, que `messageErreur` doit avoir remplacé (« Mock ASPSP », la banque fictive, n'en est pas).
const ANGLAIS = /\b(?:error|failed|invalid|unauthori[sz]ed|forbidden|not found|network|request|timeout|something went wrong)\b/i

let numero = 0
async function relever(nom) {
  numero += 1
  const texte = await page.locator('body').innerText()
  const lignes = texte.split('\n')
  const tutoie = lignes.find((l) => TUTOIEMENT.test(l))
  if (tutoie) faute(nom, `tutoie le cabinet : « ${tutoie.slice(0, 160)} »`)
  const technique = lignes.find((l) => TECHNIQUE.test(l))
  if (technique) faute(nom, `message technique : « ${technique.slice(0, 160)} »`)
  const anglais = lignes.find((l) => ANGLAIS.test(l))
  if (anglais) faute(nom, `message en anglais : « ${anglais.slice(0, 160)} »`)
  const { large, vue } = await page.evaluate(() => ({ large: document.documentElement.scrollWidth, vue: window.innerWidth }))
  if (large > vue) faute(nom, `la page déborde : ${large} px pour ${vue}`)
  if (await page.locator('.main').count()) {
    for (const d of await mesurerLesDebordements(page, undefined, false)) faute(nom, d)
  }
  if (await page.locator('[aria-modal="true"]').count()) {
    const { fautes: f } = await mesurerLesBoutons(page)
    for (const d of f) faute(nom, `fenêtre : ${d}`)
  } else if (await page.locator('.panneau-droit').isVisible().catch(() => false)) {
    // La fiche flottante du téléphone, jugée comme une fenêtre : chacun de ses boutons se dégage à une position au moins.
    const { fautes: f } = await mesurerLesBoutons(page, '.panneau-droit')
    for (const d of f) faute(nom, `fiche flottante : ${d}`)
  }
  for (const d of await boutonsSousLaBarre()) faute(nom, d)
  for (const d of await ponctuationOrpheline()) faute(nom, d)
  for (const t of await tableauxComprimes()) remarque(nom, t)
  if (CLICHES) {
    const f = `${CLICHES}/${String(numero).padStart(2, '0')}-${nom}`
    await page.screenshot({ path: `${f}.png` })
    writeFileSync(`${f}.txt`, texte)
  }
}
async function etape(nom, geste) {
  etapeCourante = nom
  try {
    await geste()
    console.log(`ok   ${nom}`)
  } catch (e) {
    faute(nom, String(e?.message ?? e).split('\n')[0].slice(0, 240))
  }
  await relever(nom).catch((e) => faute(nom, `relevé impossible : ${String(e).slice(0, 160)}`))
}

// LA BARRE DU BAS ET LA BULLE DE L'ASSISTANT NE COUVRENT AUCUN BOUTON : la page défilée jusqu'au bout (et la fiche flottante
// aussi, si elle est ouverte), un bouton visible que la barre ou la bulle recouvre en son milieu ou à l'un de ses bords ne se
// dégagera plus — le pouce ne l'atteint pas (`.main` porte un `padding-bottom` pour cela, index.css). La page est remise où elle
// était.
function boutonsSousLaBarre() {
  return page.evaluate(async () => {
    // La barre du bas : celle des groupes d'un dossier ouvert, sinon la navigation de la coque.
    const barre = [...document.querySelectorAll('.nav-groupes, .sidebar nav')].find((b) => b.getBoundingClientRect().height > 0)
    if (!barre) return []
    const avant = window.scrollY
    const panneau = document.querySelector('.panneau-droit')
    const defilant = panneau ? [...panneau.querySelectorAll('*')].find((e) => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight) : null
    const avantPanneau = defilant?.scrollTop ?? 0
    window.scrollTo(0, document.documentElement.scrollHeight)
    if (defilant) defilant.scrollTop = defilant.scrollHeight
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const fautes = []
    const portees = [...document.querySelectorAll('.main button, .main a[href], .panneau-droit button, .panneau-droit a[href]')]
    for (const b of portees) {
      if (barre.contains(b) || b.closest('[aria-modal="true"]')) continue
      const r = b.getBoundingClientRect()
      if (r.width === 0 || r.height === 0 || getComputedStyle(b).visibility === 'hidden') continue
      if (r.top >= window.innerHeight || r.bottom <= 0) continue
      // Ce que le doigt toucherait au milieu du bouton et au milieu de ses bords bas et droit : la barre, la bulle, ou le bouton.
      const y = Math.min(r.bottom - 2, window.innerHeight - 1)
      for (const [px, py] of [[r.left + r.width / 2, r.top + r.height / 2], [r.left + r.width / 2, y], [r.right - 2, r.top + r.height / 2]]) {
        const dessus = document.elementFromPoint(px, Math.min(py, window.innerHeight - 1))
        const couvrant = dessus && !b.contains(dessus) && (barre.contains(dessus) ? 'la barre du bas' : dessus.closest('.assistant-bouton') ? 'la bulle de l’assistant' : null)
        if (couvrant && !b.closest('.assistant-bouton')) {
          fautes.push(`bouton « ${(b.getAttribute('aria-label') || b.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 50)} » sous ${couvrant}, la page défilée jusqu’au bout`)
          break
        }
      }
    }
    window.scrollTo(0, avant)
    if (defilant) defilant.scrollTop = avantPanneau
    return fautes
  })
}

// UNE PONCTUATION ORPHELINE EN DÉBUT DE LIGNE (la règle de src/lib/typographie.ts) : un « : », « ; », « ? », « ! », « % » ou
// un « » » précédé d'une espace ORDINAIRE passe seul à la ligne quand la ligne casse là ; un « « » suivi d'une espace ordinaire
// reste seul en fin de ligne. Le texte rendu est mesuré : la ponctuation et le mot qu'elle suit (ou précède) sur deux lignes.
function ponctuationOrpheline() {
  return page.evaluate(() => {
    const fautes = []
    const rangee = document.createRange()
    const haut = (n, i) => { rangee.setStart(n, i); rangee.setEnd(n, i + 1); const r = [...rangee.getClientRects()].find((x) => x.width > 0); return r ? r.top : null }
    for (const racine of document.querySelectorAll('.main, .panneau-droit')) {
      const marche = document.createTreeWalker(racine, NodeFilter.SHOW_TEXT)
      for (let n = marche.nextNode(); n; n = marche.nextNode()) {
        if (!n.parentElement || n.parentElement.closest('input, textarea, select, option, script, style')) continue
        const v = n.nodeValue
        for (const m of v.matchAll(/(\S) ([:;?!»%])|(«) (\S)/g)) {
          const [a, b] = m[1] !== undefined ? [m.index, m.index + 2] : [m.index, m.index + 2]
          const ta = haut(n, a)
          const tb = haut(n, b)
          if (ta === null || tb === null || Math.abs(ta - tb) <= 3) continue
          const extrait = v.slice(Math.max(0, m.index - 30), m.index + 12).replace(/\s+/g, ' ')
          fautes.push(`ponctuation seule à la ligne — « …${extrait}… » dans <${n.parentElement.tagName.toLowerCase()}>`)
        }
      }
    }
    return fautes
  })
}

// UN TABLEAU QUI NE SE REPLIE PAS EN FICHES ET DÉFILE DE CÔTÉ : à 390 px, dans son `.table-scroll` — admis, mais à dire. Celui qui
// tient dans l'écran sans se replier (la liste des dossiers : deux colonnes, les autres `hide-mobile`) n'a rien à dire (24/12/2026).
function tableauxComprimes() {
  return page.evaluate(() => [...document.querySelectorAll('.main table, .panneau-droit table')]
    .filter((t) => t.getBoundingClientRect().width > 0 && ![...t.classList].some((c) => c.startsWith('table-empilable')))
    .map((t) => {
      const titre = (t.querySelector('caption, th')?.innerText ?? '').trim().replace(/\s+/g, ' ').slice(0, 40)
      const boite = t.closest('.table-scroll')
      const defile = boite ? boite.scrollWidth > boite.clientWidth + 1 : false
      return defile ? `tableau non replié en fiches (« ${titre} », défile de côté) dans l’onglet ${location.hash}` : null
    })
    .filter((m) => m !== null))
}

// La fiche flottante du téléphone : ouverte, puis fermée par sa croix.
const fiche = () => page.locator('.panneau-droit').first()
const fermerLaFiche = async () => {
  const croix = page.getByRole('button', { name: 'Fermer le panneau', exact: true }).first()
  if (await croix.isVisible()) await croix.tap()
}
// Un onglet du dossier par la barre du bas : le groupe (« Docs », « Compta »…), puis, s'il en porte plusieurs, l'entrée de son menu.
async function onglet(groupe, libelle, chemin) {
  await page.locator('.nav-groupes .nav-groupe-bouton', { hasText: groupe }).first().tap()
  // Le libellé ENTIER : `hasText` ne distingue pas la casse, et « Situation de clôture » répondrait à « Clôture ».
  const entree = page.locator('.nav-groupes .nav-menu-item').filter({ hasText: new RegExp(`^\\s*${libelle ?? ''}\\s*$`) }).first()
  if (libelle && await entree.isVisible()) await entree.tap()
  await page.waitForURL(new RegExp(`/dossiers/d1/${chemin}`), { timeout: 10000 })
}
// Le bouton « Retour » de la barre du haut (son nom accessible dit où il mène : « Retour à … »).
const retour = () => page.locator('.bouton-retour-barre-haut')

await page.goto(`${BASE}#/`)
await etape('connexion', async () => {
  await page.getByLabel(/adresse|e-mail|courriel/i).first().fill('cabinet@exemple.fr')
  await page.getByLabel(/mot de passe/i).first().fill(MOT_DE_PASSE_DU_BANC)
  await page.getByRole('button', { name: /se connecter|connexion/i }).first().tap()
  await page.getByRole('heading', { name: 'Tableau de bord' }).first().waitFor({ timeout: 15000 })
})
await etape('tableau-de-bord', async () => {
  // La liste des dossiers, en bas du tableau de bord : lue, jamais « aucun dossier » affirmé avant elle.
  await page.getByText('Tous les dossiers', { exact: true }).first().waitFor({ timeout: 10000 })
  await page.locator('.main').getByText('Cabinet infirmier Moreau', { exact: true }).last().waitFor({ timeout: 10000 })
})
await etape('ouvrir-le-dossier', async () => {
  const ligne = page.locator('.main').getByText('Cabinet infirmier Moreau', { exact: true }).last()
  await ligne.scrollIntoViewIfNeeded()
  await ligne.tap()
  await page.waitForURL(/#\/dossiers\/d1/, { timeout: 10000 })
  await page.getByText('Travail à effectuer').first().waitFor({ timeout: 10000 })
})
await etape('vue-d-ensemble-un-point', async () => {
  // « Voir les mouvements ignorés » : l'onglet Banque sur le filtre « Ignorés », celui que la phrase nomme (VUE-Q3).
  const bouton = page.getByRole('button', { name: 'Voir les mouvements ignorés', exact: true })
  await bouton.scrollIntoViewIfNeeded()
  await bouton.tap()
  await page.waitForURL(/\/dossiers\/d1\/banque/, { timeout: 10000 })
  const filtre = page.getByRole('button', { name: /^Ignorés/ }).first()
  await filtre.waitFor({ timeout: 10000 })
  const actif = await filtre.evaluate((b) => b.getAttribute('aria-pressed') === 'true' || /actif|active|selected/.test(b.className))
  if (!actif) throw new Error('l’onglet Banque ne s’ouvre pas sur le filtre « Ignorés »')
})
await etape('retour-par-la-barre-du-haut', async () => {
  if (!(await retour().isVisible())) throw new Error('aucun bouton « Retour » à la barre du haut')
  await retour().tap()
  await page.waitForURL(/\/dossiers\/d1(\/checklist)?$/, { timeout: 10000 })
})
await etape('justificatifs-fiche', async () => {
  await onglet('Docs', 'Justificatifs', 'pieces')
  await page.getByRole('cell', { name: 'Télécom Plus' }).first().tap()
  await fiche().waitFor({ timeout: 10000 })
  await fiche().getByText('Télécom Plus').first().waitFor({ timeout: 10000 })
})
await etape('justificatifs-precedent-suivant', async () => {
  const titre = async () => (await fiche().locator('.panneau-entete-titre').innerText()).trim()
  const avant = await titre()
  await fiche().getByRole('button', { name: 'Justificatif suivant', exact: true }).tap()
  await page.waitForFunction((t) => document.querySelector('.panneau-droit .panneau-entete-titre')?.textContent?.trim() !== t, avant, { timeout: 5000 })
  await fiche().getByRole('button', { name: 'Justificatif précédent', exact: true }).tap()
  await page.waitForFunction((t) => document.querySelector('.panneau-droit .panneau-entete-titre')?.textContent?.trim() === t, avant, { timeout: 5000 })
})
await etape('justificatifs-garde-de-sortie', async () => {
  // Une saisie changée, puis la croix : la question part ; refusée, la fiche reste ; acceptée, elle se ferme.
  const champ = fiche().locator('input[type=text], textarea').first()
  await champ.fill(`${await champ.inputValue()} (modifié)`)
  const n = questions.length
  refuserLaProchaine = true
  await fiche().getByRole('button', { name: 'Fermer le panneau', exact: true }).tap()
  await page.waitForTimeout(300)
  if (questions.length === n) throw new Error('la croix a chassé une saisie non enregistrée sans rien demander')
  if (!(await fiche().isVisible())) throw new Error('la fiche s’est fermée malgré le refus')
  await fiche().getByRole('button', { name: 'Fermer le panneau', exact: true }).tap()
  await fiche().waitFor({ state: 'detached', timeout: 5000 }).catch(async () => {
    if (await page.locator('.panneau-droit:visible').count()) throw new Error('la fiche reste ouverte après la question acceptée')
  })
})
await etape('justificatifs-valider', async () => {
  await page.getByRole('cell', { name: 'Télécom Plus' }).first().tap()
  await fiche().getByRole('button', { name: 'Valider', exact: true }).first().tap()
  await page.locator('tr', { hasText: 'Télécom Plus' }).first().getByText(/Validée/).waitFor({ timeout: 10000 })
  await fermerLaFiche()
})
await etape('banque-importer-un-releve', async () => {
  await onglet('Banque', 'Banque', 'banque')
  const carte = page.locator('.card', { hasText: 'Importer un relevé bancaire' }).first()
  await carte.locator('input[type=file]').first().setInputFiles({
    name: 'releve-fictif-octobre.csv', mimeType: 'text/csv', buffer: Buffer.from('Date;Libellé;Débit;Crédit\n'
      + '01/10/2026;SOLDE AU 30/09/2026;;1 000,00\n02/10/2026;VIR CPAM REMBOURSEMENTS OCTOBRE;;1 250,40\n'
      + '05/10/2026;CB PHARMACIE CENTRALE;45,90;\n31/10/2026;SOLDE AU 31/10/2026;;2 204,50\n'),
  })
  await carte.getByText('Ce que l’import lira').waitFor({ timeout: 10000 })
  const question = carte.getByRole('group', { name: /^Le solde d’ouverture de ce relevé/ })
  if (await question.count()) await question.getByRole('radio', { name: /^Le matin du 01\/10\/2026/ }).check()
  const bouton = carte.getByRole('button', { name: /^(?:Importer \d+ lignes?|Aucune ligne à importer)$/ })
  await bouton.scrollIntoViewIfNeeded()
  await bouton.tap()
  await page.locator('tr.clickable', { hasText: 'CB PHARMACIE CENTRALE' }).first().waitFor({ timeout: 10000 })
  if (!questions.some((q) => /2 lignes importées/.test(q))) throw new Error('l’import n’a pas dit « 2 lignes importées »')
})
await etape('banque-associer-une-piece', async () => {
  await page.locator('tr.clickable', { hasText: 'CB PAPETERIE MODERNE' }).first().tap()
  await fiche().getByText('CB PAPETERIE MODERNE').first().waitFor({ timeout: 10000 })
  const associer = fiche().getByRole('button', { name: 'Associer cette pièce', exact: true })
  await associer.scrollIntoViewIfNeeded()
  await associer.tap()
  await fiche().locator('.badge', { hasText: 'Rapproché' }).first().waitFor({ timeout: 10000 })
})
await etape('banque-affecter-une-categorie', async () => {
  await fermerLaFiche()
  await page.locator('tr.clickable', { hasText: 'VIR CPAM TIERS PAYANT SEPT' }).first().tap()
  const choix = fiche().locator('#affecter-categorie')
  await choix.waitFor({ timeout: 10000 })
  const valeur = await choix.locator('option').evaluateAll((os) => os.map((o) => o.value).find((v) => v !== ''))
  await choix.selectOption(valeur)
  const affecter = fiche().getByRole('button', { name: 'Affecter', exact: true })
  await affecter.scrollIntoViewIfNeeded()
  await affecter.tap()
  await fiche().locator('.badge', { hasText: 'Affecté' }).first().waitFor({ timeout: 10000 })
  await fermerLaFiche()
})
await etape('banque-lot-des-regles', async () => {
  const carte = page.locator('.card', { hasText: 'Affectations proposées par vos règles' }).first()
  await carte.waitFor({ timeout: 10000 })
  const bouton = carte.getByRole('button', { name: /^Affecter/ }).first()
  await bouton.scrollIntoViewIfNeeded()
  await bouton.tap()
  await carte.getByText('Affectations proposées par vos règles (0)').waitFor({ timeout: 10000 })
})
await etape('caisse', async () => {
  await onglet('Caisse', null, 'caisse')
  const formulaire = page.getByRole('form', { name: 'Saisie d’une opération' })
  await formulaire.waitFor({ timeout: 10000 })
  await formulaire.locator('#caisse-genre').selectOption('apport')
  await formulaire.locator('#caisse-date').fill('2026-09-24')
  await formulaire.locator('#caisse-montant').fill('50,00')
  await formulaire.getByRole('button', { name: 'Enregistrer', exact: true }).tap()
  await page.getByText('Opération enregistrée le 24/09/2026.').waitFor({ timeout: 10000 })
})
await etape('ecritures-generer', async () => {
  await onglet('Compta', 'Écritures', 'ecritures')
  const generer = page.getByRole('button', { name: /^Générer/ }).first()
  await generer.waitFor({ timeout: 10000 })
  await generer.scrollIntoViewIfNeeded()
  const n = await page.evaluate(() => (window.__ecrituresDuBanc ?? []).length)
  await generer.tap()
  await page.waitForFunction((k) => (window.__ecrituresDuBanc ?? []).length > k, n, { timeout: 15000 })
})
await etape('cotisations', async () => {
  await page.goto(`${BASE}#/dossiers/d1/cotisations`)
  await page.getByText(/début d.activité/i).first().waitFor({ timeout: 10000 })
  await page.locator('#echeance').fill('2026-11-05')
  await page.locator('#appele').fill('275')
  const ajouter = page.getByRole('button', { name: 'Ajouter', exact: true })
  await ajouter.scrollIntoViewIfNeeded()
  await ajouter.tap()
  await page.getByText('05/11/2026').first().waitFor({ timeout: 10000 })
})
await etape('cloture-prealables', async () => {
  await onglet('Compta', 'Clôture', 'cloture')
  // Les préalables de la validation, dits avant le clic : la carte « Avant de valider » sous « Valider l’exercice 2026 ».
  const avant = page.getByText('Avant de valider', { exact: true }).first()
  await avant.waitFor({ timeout: 10000 })
  await avant.scrollIntoViewIfNeeded()
})
await etape('cloture-2035', async () => {
  // Le PDF de la 2035 rempli sur le téléphone : un téléchargement, sous l'avertissement du millésime.
  const bouton = page.getByRole('button', { name: '⬇ Remplir le formulaire officiel', exact: true })
  await bouton.scrollIntoViewIfNeeded()
  const [telechargement] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), bouton.tap()])
  if (!/\.pdf$/i.test(telechargement.suggestedFilename())) throw new Error(`le formulaire se télécharge sous « ${telechargement.suggestedFilename()} »`)
  await page.getByText('Report sur la déclaration des revenus').first().scrollIntoViewIfNeeded()
})
await etape('informations', async () => {
  await onglet('Cabinet', 'Informations du dossier', 'informations')
  await page.getByText('Comptes bancaires').first().waitFor({ timeout: 10000 })
})
await etape('acces', async () => {
  await onglet('Cabinet', 'Accès client', 'acces')
  await page.getByText('claire.moreau@exemple.fr').first().waitFor({ timeout: 10000 })
})
await etape('menu-d-une-facture', async () => {
  await onglet('Docs', 'Factures émises', 'factures')
  const ligne = page.locator('tr', { has: page.getByRole('button', { name: /^Autres gestes de la facture/ }) }).first()
  await ligne.waitFor({ timeout: 10000 })
  await ouvrirLeMenuDeLigne(ligne)
  await page.getByRole('menuitem').first().waitFor({ timeout: 5000 })
  if (CLICHES) await page.screenshot({ path: `${CLICHES}/menu-d-une-facture.png` })
  const entrees = await page.getByRole('menuitem').allInnerTexts()
  if (entrees.length === 0) throw new Error('le menu « … » s’ouvre vide')
  await page.keyboard.press('Escape')
})
await etape('menu-du-compte', async () => {
  const ouvreur = page.getByRole('button', { name: "Plus d'options", exact: true })
  await ouvreur.tap()
  const menu = page.locator('.sidebar-actions-mobile .options-menu')
  for (const entree of ['Apparence', 'Sécurité du compte', 'Déconnexion']) await menu.getByText(entree, { exact: true }).waitFor({ timeout: 5000 })
  if (CLICHES) await page.screenshot({ path: `${CLICHES}/menu-du-compte.png` })
  await ouvreur.tap()
  await menu.waitFor({ state: 'detached', timeout: 5000 })
})
await etape('retour-depuis-un-onglet', async () => {
  // Informations, puis Accès, puis Factures émises, par la barre du bas, puis « Retour » : l'emplacement d'avant, jamais le
  // tableau de bord d'emblée. (Une adresse tapée — `page.goto` — ne porte pas l'index du routeur : la coque ne la compte pas.)
  await retour().tap()
  await page.waitForURL(/\/dossiers\/d1\/acces/, { timeout: 10000 })
})

// UN RELEVÉ OFX ET UN QIF (19/12/2026), à l'import : le chemin que le premier praticien réel prendra sans doute. Le contrôle de l'OFX levé le
// 20/12/2026 (OFX-COUV-Q1 (A)) : l'aperçu dit l'enchaînement au relevé précédent (ici octobre, un relevé qui ne boucle pas, importé
// comme tel), sinon le solde d'ouverture se demande et se saisit au doigt ; l'un ou l'autre est exigé.
await etape('banque-importer-un-ofx', async () => {
  await onglet('Banque', 'Banque', 'banque')
  const carte = page.locator('.card', { hasText: 'Importer un relevé bancaire' }).first()
  const deposer = async (cas) => {
    const { name, mimeType, texte } = RELEVES_OFX[cas]
    await carte.locator('input[type=file]').first().setInputFiles({ name, mimeType, buffer: Buffer.from(texte, 'utf8') })
    await carte.getByText(/^Fichier lu : /).waitFor({ timeout: 10000 })
    await carte.getByText('Ce que l’import lira').waitFor({ timeout: 10000 })
  }
  await deposer('demande')
  const question = carte.getByRole('group', { name: /^Le solde d’ouverture de ce relevé OFX, au matin du 01\/11\/2026/ })
  const enchaine = carte.getByText(/^Le solde d’ouverture de ce relevé est celui du relevé précédent de ce compte/)
  await question.or(enchaine).first().waitFor({ timeout: 5000 }).catch(() => {
    throw new Error('l’aperçu de l’OFX ne dit ni l’enchaînement au relevé précédent ni la question du solde d’ouverture')
  })
  if (await question.count()) {
    await question.getByRole('radio', { name: /^Je saisis le solde du matin/ }).tap()
    await question.getByLabel(/^Solde au matin du 01\/11\/2026, en euros/).fill('6900,00')
    await carte.getByText(/il boucle, et ses jours compteront comme couverts/).waitFor({ timeout: 5000 })
  }
  const bouton = carte.getByRole('button', { name: /^(?:Importer \d+ lignes?|Aucune ligne à importer)$/ })
  await bouton.scrollIntoViewIfNeeded()
  await bouton.tap()
  await bouton.waitFor({ state: 'detached', timeout: 10000 })
  if (!questions.some((q) => /2 lignes importées/.test(q))) throw new Error('l’import de l’OFX n’a pas dit « 2 lignes importées »')
})
await etape('banque-importer-un-qif', async () => {
  const carte = page.locator('.card', { hasText: 'Importer un relevé bancaire' }).first()
  const { name, mimeType, texte } = RELEVES_OFX.qif
  await carte.locator('input[type=file]').first().setInputFiles({ name, mimeType, buffer: Buffer.from(texte, 'utf8') })
  await carte.getByText(/^Fichier lu : QIF/).waitFor({ timeout: 10000 })
  const bouton = carte.getByRole('button', { name: /^(?:Importer \d+ lignes?|Aucune ligne à importer)$/ })
  await bouton.scrollIntoViewIfNeeded()
  await bouton.tap()
  await bouton.waitFor({ state: 'detached', timeout: 10000 })
})

await nav.close()
console.log(`Parcours du cabinet : ${fautes.length} ${fautes.length > 1 ? 'fautes' : 'faute'}${remarques.size ? `, ${remarques.size} ${remarques.size > 1 ? 'remarques' : 'remarque'}` : ''}.`)
process.exit(fautes.length === 0 ? 0 : 1)
