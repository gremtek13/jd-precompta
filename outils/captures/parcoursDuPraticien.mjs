// LE PARCOURS DU PRATICIEN À 390 PX (18/12/2026) — le premier dossier réel vu par le praticien, sur un iPhone émulé (Chromium sous
// `devices['iPhone 13']`, jamais WebKit) : la connexion refusée puis ouverte, le mot de passe oublié, le dépôt d'une photo depuis
// l'accueil et d'un PDF dans « Mes pièces », le refus d'un bordereau de télétransmission, le dépôt d'un relevé OFX, l'ouverture d'un envoi,
// « Ma banque » et « Mon année », la fenêtre des paiements de l'assurance maladie, une recette en espèces du jour dans « Ma caisse »
// (son issue à la vue, entre la barre du haut et celle du bas), la correction d'un paiement en espèces, « Mon échéancier » et
// « Sécurité du compte ». Le client d'essai porte « Dossier », « Banque » et « Caisse », sans « Ventes » (le levier
// `banc-client-praticien` du faux Supabase) ; la page s'ouvre sans session (`banc-sans-session`) et le mot de passe du banc ouvre
// la session ; les gestes écrivent sous `banc-ecritures`.
//
//   npx vite --config outils/captures/vite.config.ts              # sert l'application (voir vitrine.mjs)
//   node outils/captures/parcoursDuPraticien.mjs                  # BANC_PORT pour une seconde copie de travail
//   PARCOURS_DATE=2027-01-12T10:00:00+01:00 node …          # l'heure de la page figée (le passage d'année)
//   PARCOURS_CLICHES=/un/dossier node outils/captures/parcoursDuPraticien.mjs   # garde une image et le texte de chaque étape
//
// Une faute se compte (le script échoue) : une étape dont l'attente expire, une page plus large que l'écran, un texte qui vouvoie le
// praticien ou porte un message technique, une erreur de la console, une issue de la caisse hors de la vue. Le navigateur part en
// français (`--lang=fr-FR`) : sinon les champs natifs (date, fichier) parlent anglais, ce qu'un iPhone français ne fait pas.
// CE QUE LE BANC NE PROUVE PAS : Safari (le blocage d'une fenêtre ouverte après une attente, la roue des dates), le vrai clavier
// tactile, ni la base (le faux Supabase n'a ni RLS ni refus) — un parcours vert dit que l'ÉCRAN mène au bout, rien de plus.
import { chromium, devices } from 'playwright-core'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { bordereauFictifEnPdf } from '../../src/test/bordereauFictif.ts'

const BASE = `http://127.0.0.1:${process.env.BANC_PORT ?? 5199}/`
const CLICHES = process.env.PARCOURS_CLICHES ?? null
if (CLICHES) mkdirSync(CLICHES, { recursive: true })
const MOT_DE_PASSE_DU_BANC = 'Banc-Praticien-2026!'

const rev = readdirSync('/opt/pw-browsers').filter((d) => /^chromium-\d+$/.test(d)).sort().pop()
const exe = ['chrome-linux', 'chrome-linux64'].map((d) => `/opt/pw-browsers/${rev}/${d}/chrome`).find((f) => existsSync(f))
// `--lang` ne suffit pas : les contrôles natifs (le bouton d'un champ de fichier, l'ordre jour/mois d'un champ de date) suivent la
// langue du PROCESSUS, d'où `LANG` (vu par le parcours du cabinet, 19/12/2026 : « Choose File », « 09/24/2026 » sans elle).
const nav = await chromium.launch({ executablePath: exe, args: ['--lang=fr-FR'], env: { ...process.env, LANG: 'fr_FR.UTF-8', LANGUAGE: 'fr' } })
const { defaultBrowserType: _type, ...iphone } = devices['iPhone 13']
const ctx = await nav.newContext({ ...iphone, locale: 'fr-FR', timezoneId: 'Europe/Paris' })
const leviers = {
  'banc-client': '1', 'banc-client-caisse': '1', 'banc-client-praticien': '1', 'banc-sans-session': '1', 'banc-ecritures': '1',
  'banc-lectures-demonstration': '1', 'banc-convention': '1', 'jd-precompta-dossier-actif': 'd1',
}
await ctx.addInitScript((l) => { for (const [k, v] of Object.entries(l)) localStorage.setItem(k, v) }, leviers)
// Rien ne sort du banc : toute adresse hors de l'application est coupée.
await ctx.route(/^https?:\/\//, (r) => (r.request().url().startsWith(BASE) ? r.continue() : r.abort()))
const page = await ctx.newPage()
// `PARCOURS_DATE` (19/12/2026) : l'heure de la page figée à un instant donné (comme `DATE_DEMO` de demonstration.mjs ; seule l'heure
// est figée, les minuteries tournent), pour rejouer le parcours au passage d'année. Sans elle, l'heure de la machine, comme avant.
const DATE_DU_PARCOURS = process.env.PARCOURS_DATE ?? null
if (DATE_DU_PARCOURS) await page.clock.setFixedTime(new Date(DATE_DU_PARCOURS))
// « Maintenant » vu par la page : l'instant figé, sinon celui de la machine.
const maintenantDeLaPage = () => (DATE_DU_PARCOURS ? new Date(DATE_DU_PARCOURS) : new Date())

const fautes = []
const faute = (etape, texte) => { fautes.push(`${etape} : ${texte}`); console.log(`FAUTE ${etape} : ${texte}`) }
let etapeCourante = 'ouverture'
page.on('dialog', (d) => d.accept())
page.on('console', (m) => { if (m.type() === 'error') faute(etapeCourante, `console : ${m.text().slice(0, 200)}`) })
page.on('pageerror', (e) => faute(etapeCourante, `exception : ${String(e).slice(0, 200)}`))
const fenetresOuvertes = []
page.on('popup', (p) => fenetresOuvertes.push(p))

// Le praticien se tutoie ; ces mots trahissent un écran du cabinet ou un message technique.
const VOUVOIEMENT = /\b(vous|votre|vos)\b/i
const TECHNIQUE = /\[object Object\]|\bundefined\b|\bNaN\b|permission denied|violates|Failed to fetch|TypeError/

let numero = 0
async function relever(nom) {
  numero += 1
  await releverLesParties()
  const texte = await page.locator('body').innerText()
  const vouvoie = texte.split('\n').find((l) => VOUVOIEMENT.test(l))
  if (vouvoie) faute(nom, `vouvoie : « ${vouvoie.slice(0, 160)} »`)
  const technique = texte.split('\n').find((l) => TECHNIQUE.test(l))
  if (technique) faute(nom, `message technique : « ${technique.slice(0, 160)} »`)
  const { large, vue } = await page.evaluate(() => ({ large: document.documentElement.scrollWidth, vue: window.innerWidth }))
  if (large > vue) faute(nom, `la page déborde : ${large} px pour ${vue}`)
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
  await relever(nom).catch((e) => faute(nom, `relevé impossible : ${String(e).slice(0, 120)}`))
}
// Le journal du faux vit dans la page : un rechargement le vide, d'où sa relève à chaque étape.
const partis = new Set()
const releverLesParties = async () => { for (const p of await page.evaluate(() => (window.__requetesDuBanc ?? []).map((r) => `${r.genre} ${r.cible}`))) partis.add(p) }
const accueil = async () => { await page.goto(`${BASE}#/accueil`); await page.getByText('Bonjour').first().waitFor({ timeout: 10000 }) }
// Une issue se lit sans défiler : entre le bas de la barre du haut et le haut de la barre du bas.
async function aLaVue(loc) {
  return page.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const haut = Math.max(0, ...[...document.querySelectorAll('.sidebar, .topbar')].map((h) => h.getBoundingClientRect().bottom).filter((b) => b < window.innerHeight / 2))
    const barre = document.querySelector('.sidebar nav')
    const bas = barre && barre.getBoundingClientRect().height > 0 ? barre.getBoundingClientRect().top : window.innerHeight
    return r.top >= haut - 1 && r.bottom <= bas + 1
  }, await loc.elementHandle())
}

await page.goto(`${BASE}#/accueil`)
const champAdresse = page.getByLabel(/adresse|e-mail|courriel/i).first()
const champMotDePasse = page.getByLabel(/mot de passe/i).first()
await etape('connexion-refusee', async () => {
  await champAdresse.fill('praticien@exemple.fr')
  await champMotDePasse.fill('pas-le-bon')
  await page.getByRole('button', { name: /se connecter|connexion/i }).first().tap()
  const alerte = page.getByRole('alert')
  await alerte.waitFor({ timeout: 5000 })
  const texte = await alerte.innerText()
  if (texte !== 'Adresse e-mail ou mot de passe incorrect.') throw new Error(`refus dit « ${texte} »`)
})
await etape('mot-de-passe-oublie', async () => {
  await page.getByRole('button', { name: /oublié/i }).first().tap()
  await page.getByRole('button', { name: /envoyer|lien/i }).first().tap()
  await page.waitForFunction(() => (window.__requetesDuBanc ?? []).some((r) => r.cible === 'resetPasswordForEmail'), null, { timeout: 5000 })
})
await etape('connexion', async () => {
  await page.goto(`${BASE}#/accueil`)
  await page.reload()
  await champAdresse.fill('praticien@exemple.fr')
  await champMotDePasse.fill(MOT_DE_PASSE_DU_BANC)
  await page.getByRole('button', { name: /se connecter|connexion/i }).first().tap()
  await page.getByText('Bonjour').first().waitFor({ timeout: 10000 })
})
await etape('photo-depuis-l-accueil', async () => {
  // Un toucher sur « Prendre une photo », puis l'appareil : le dépôt part de l'accueil, sans passer par « Mes pièces ».
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4cf0000000049454e44ae426082', 'hex'),
    Buffer.from('BANC-TIERS: Pharmacie Fictive\nBANC-DATE: 2026-12-17\nBANC-TTC: 23.40\nBANC-TVA: 0\n'),
  ])
  await page.locator('input[type=file][capture]').first().setInputFiles({ name: 'image.png', mimeType: 'image/png', buffer: png })
  await page.getByRole('heading', { name: 'Mes pièces' }).first().waitFor({ timeout: 15000 })
})
await etape('pdf-dans-mes-pieces', async () => {
  const pdf = readFileSync(new URL('../demonstration/fichiers/facture-medifourni-fictif.pdf', import.meta.url))
  await page.locator('input[type=file][multiple]').setInputFiles({ name: 'facture-decembre.pdf', mimeType: 'application/pdf', buffer: pdf })
  await page.getByTestId('depot-reussi').waitFor({ timeout: 15000 })
})
await etape('bordereau-refuse', async () => {
  const bordereau = Buffer.from(await bordereauFictifEnPdf())
  await page.locator('input[type=file][multiple]').setInputFiles({ name: 'bordereau-octobre.pdf', mimeType: 'application/pdf', buffer: bordereau })
  await page.locator('.error-text[role=alert]', { hasText: /bordereau/i }).first().waitFor({ timeout: 15000 })
})
await etape('ofx-depose', async () => {
  // Depuis PRAT-OFX-Q1 (A) (20/12/2026), un relevé OFX ou QIF se dépose dans « Mes pièces » : reconnu à son extension et à son
  // contenu, rangé en relevé bancaire sans lecture. Avant, le banc attendait un refus (« format non pris en charge ») qui n'arrive plus.
  await page.locator('input[type=file][multiple]').setInputFiles({ name: 'releve-decembre.ofx', mimeType: 'application/x-ofx', buffer: Buffer.from('OFXHEADER:100\nDATA:OFXSGML\n<OFX></OFX>') })
  const nom = page.getByText('releve-decembre.ofx', { exact: true }).first()
  await nom.waitFor({ timeout: 15000 })
  const ligne = nom.locator('xpath=ancestor::*[contains(., "Relevé bancaire")][1]')
  if ((await ligne.count()) === 0) throw new Error('le relevé OFX déposé ne se range pas en « Relevé bancaire »')
  const refus = await page.locator('.error-text[role=alert]', { hasText: /releve-decembre\.ofx|format non pris en charge/ }).count()
  if (refus > 0) throw new Error('le relevé OFX déposé est refusé')
})
await etape('voir-un-envoi', async () => {
  const voir = page.locator('button:visible', { hasText: /^Voir$/ }).first()
  await voir.scrollIntoViewIfNeeded()
  await voir.tap()
  await page.waitForTimeout(1500)
  if (fenetresOuvertes.length === 0 && (await page.locator('.error-text[role=alert]').count()) === 0) throw new Error('« Voir » n’a rien ouvert ni rien dit')
})
await etape('ma-banque', async () => {
  await page.locator('.sidebar nav a:visible', { hasText: 'Banque' }).tap()
  await page.getByRole('heading', { name: 'Ma banque' }).waitFor({ timeout: 10000 })
  await page.getByRole('heading', { name: 'Mon année' }).scrollIntoViewIfNeeded()
  // Le mois civil en cours ne se dit jamais « non couvert » : son relevé ne peut pas encore exister (18/12/2026).
  const annee = await page.locator('section', { has: page.getByRole('heading', { name: 'Mon année' }) }).first().innerText()
  const moisEnCours = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', month: 'long', year: 'numeric' }).format(maintenantDeLaPage())
  if (new RegExp(`Non couverts? : [^.]*${moisEnCours}`).test(annee)) throw new Error(`« Mon année » réclame le relevé de ${moisEnCours}, le mois en cours`)
})
await etape('paiements-de-l-assurance-maladie', async () => {
  await page.getByRole('button', { name: 'Assurance maladie : importer tes paiements' }).tap()
  await page.getByRole('button', { name: 'Importer un fichier de paiements', exact: true }).tap()
  const fenetre = page.getByRole('dialog').first()
  await fenetre.locator('#paiements-am-fichier').setInputFiles({ name: 'paiements-novembre.csv', mimeType: 'text/csv', buffer: Buffer.from('Facture;Journée AMO;Montant AMO;Régime;Caisse\n1;12/11/2026;23,50;1;131\n2;13/11/2026;18,00;1;131\n') })
  await page.waitForTimeout(800)
  await page.keyboard.press('Escape')
})
await etape('recette-en-especes-du-jour', async () => {
  await accueil()
  await page.locator('a.tuile', { hasText: 'Ma caisse' }).first().tap()
  await page.locator('#caisse-montant').waitFor({ timeout: 10000 })
  // Le bouton au-dessus du tableau du mois mène au formulaire, sous le tableau : c'est là que l'issue, dite au-dessus de la
  // carte, sortait de la vue (corrigé le 18/12/2026, `issueALaVue` de ClientCaisse.tsx). Le jour est déjà proposé à aujourd'hui,
  // celui de Paris ; le montant a la main.
  const acces = page.getByRole('button', { name: 'Saisir dans ta caisse', exact: true })
  if (!(await aLaVue(acces))) throw new Error('le bouton « Saisir dans ta caisse » n’est pas à la vue en arrivant')
  await acces.tap()
  const aujourdHui = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(maintenantDeLaPage())
  const jour = await page.locator('#caisse-date').inputValue()
  if (jour !== aujourdHui) throw new Error(`le jour proposé est « ${jour} », pas aujourd’hui (${aujourdHui})`)
  if (!(await page.locator('#caisse-montant').evaluate((el) => el === document.activeElement))) throw new Error('le montant n’a pas la main')
  await page.locator('#caisse-montant').fill('45,00')
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).first().tap()
  const issue = page.getByText(/^Enregistré/).first()
  await issue.waitFor({ timeout: 10000 })
  await page.waitForTimeout(600)
  if (!(await aLaVue(issue))) throw new Error('l’issue de l’enregistrement est hors de la vue')
})
await etape('corriger-un-paiement', async () => {
  await page.goto(`${BASE}#/mes-pieces`)
  const ligne = page.locator('tr', { hasText: 'p7.pdf' }).first()
  await ligne.getByRole('button', { name: 'Espèces de ta caisse', exact: true }).tap()
  await page.getByRole('button', { name: 'Corriger', exact: true }).first().tap()
  await page.getByLabel('Jour où tu as vraiment payé').fill('2026-09-22')
  await page.getByRole('button', { name: 'Enregistrer la correction', exact: true }).tap()
  await page.getByText(/^Payée en espèces le 22\/09\/2026/).first().waitFor({ timeout: 10000 })
})
await etape('ma-tresorerie', async () => {
  // Le praticien du banc n'a pas « Ventes » : rien ne lui parle de ses clients ni de leurs factures (18/12/2026).
  await page.goto(`${BASE}#/ma-tresorerie`)
  await page.getByRole('heading', { name: 'Ma trésorerie à 90 jours' }).waitFor({ timeout: 10000 })
  await page.getByText('Chargement…').first().waitFor({ state: 'detached', timeout: 10000 })
  const intro = await page.locator('.topbar + p').first().innerText()
  if (/tes clients|leurs factures/.test(intro)) throw new Error(`l’introduction parle des clients sans « Ventes » : « ${intro} »`)
})
await etape('mon-echeancier', async () => {
  await page.goto(`${BASE}#/mon-echeancier`)
  await page.getByRole('heading', { name: /échéancier/i }).first().waitFor({ timeout: 10000 })
})
await etape('securite-du-compte', async () => {
  await page.goto(`${BASE}#/securite`)
  await page.getByLabel('Nom de l’appareil').fill('Mon iPhone')
  await page.getByRole('button', { name: 'Ajouter l’appareil' }).tap()
  // Le téléphone qui affiche le code QR ne peut pas le scanner : le lien ouvre l'adresse `otpauth://` du service, telle quelle.
  const lien = page.getByRole('link', { name: 'Ouvrir dans ton application d’authentification', exact: true })
  await lien.waitFor({ timeout: 10000 })
  if (!(await lien.getAttribute('href'))?.startsWith('otpauth://')) throw new Error('le lien vers l’application d’authentification ne porte pas l’adresse otpauth://')
  await page.getByLabel(/code/i).first().fill('123456')
  await page.getByRole('button', { name: /Vérifier|Confirmer|Activer/ }).first().tap()
  await page.getByText(/Appareil confirmé/).first().waitFor({ timeout: 10000 })
})

for (const attendu of ['auth signInWithPassword', 'auth resetPasswordForEmail', 'rpc enregistrer_operation_caisse', 'rpc remplacer_paiement_par_la_caisse']) {
  if (![...partis].some((p) => p.startsWith(attendu))) faute('fin', `rien n’est parti vers « ${attendu} »`)
}
await nav.close()
console.log(`Parcours du praticien : ${fautes.length} ${fautes.length > 1 ? 'fautes' : 'faute'}.`)
process.exit(fautes.length === 0 ? 0 : 1)
