// L'ESPACE DU PRATICIEN DE LA DÉMONSTRATION, AU TÉLÉPHONE (04/12/2026) — outils/demonstration/DEROULE-CLIENT.md étape par étape, à
// 390 px, sur le dossier « Démonstration » tel que `demonstration.sql` l'écrit, vu par l'accès client de démonstration : les six
// cases que DEROULE.md coche la veille (« Dossier », « Ventes », « Banque », « Documents », « Achats », « Notes de frais » et « Caisse », celle-ci
// par le levier `banc-demonstration-cases`, demonstrationDuBanc.ts ; DEMOCLI-Q1 (A), 07/12/2026 : la case et la nature des recettes la veille).
// Le banc du cabinet (demonstration.mjs) joue déjà quelques écrans du praticien ; celui-ci les joue TOUS, au téléphone seul, et ne
// fait que lire : aucun geste du praticien n'écrit.
//
// LE CABINET D'ABORD (18/12/2026) : en séance, le téléphone vient à l'étape 14 du tableau de DEROULE.md, après l'import du relevé de
// décembre (1.4) et des paiements et du facturé de l'assurance maladie de décembre (2.3), dans la MÊME base. Le banc les joue donc
// d'abord, dans une page du cabinet, puis porte à la page du praticien les lignes qu'une base partagée lui montrerait
// (`__tableDuBanc`, `__ajoutsAuBanc`, comme demonstration.mjs) : l'accueil dit alors le solde du 31/12/2026, « Mon année » couvre
// décembre. `--sans-le-cabinet` joue le dossier tel que le script l'écrit, seul (le solde du 30/11/2026).
// À 720 px et moins, le téléphone (barre du bas, menu « Plus d'options ») ; au-delà, l'ordinateur (barre latérale, la souris).
//
//   node outils/demonstration/versLeBanc.mjs "postgresql://…"     # une fois : les lignes du dossier, hors du dépôt
//   BANC_PORT=5311 npx vite --config outils/captures/vite.config.ts
//   BANC_PORT=5311 node outils/captures/demonstrationClient.mjs [--largeur=390] [--sortie=<dossier>] [--echelle=2] [--cases=caisse,comptes]
//                                                                [--sans-le-cabinet]
//
// La date de la page est figée au jour de la séance (`DATE_DEMO`, le 14/01/2027 à 10 h par défaut). Après chaque étape se relèvent
// et se comptent, comme dans demonstration.mjs : l'attente de l'étape (une faute si elle expire), toute erreur de la page, un
// message brut, un bandeau de lecture partielle, les débordements et les boutons recouverts (mesures.mjs). Chaque étape laisse sa
// capture de l'écran (`NN-nom.png`, ce que le cabinet montre) et de la page entière (`NN-nom-page.png`, pour la relire).
// PIÈGE (en-tête de vitrine.mjs) : le mandataire de l'environnement n'est JAMAIS donné au navigateur.
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { BASE_DU_BANC } from './ecrituresLibres.mjs'
import { mesurerLesBoutons, mesurerLesDebordements } from './mesures.mjs'

const args = process.argv.slice(2)
const option = (nom, defaut) => args.find((a) => a.startsWith(`--${nom}=`))?.slice(nom.length + 3) ?? defaut
const largeur = Number(option('largeur', 390))
const echelle = Number(option('echelle', 1))
const cases = option('cases', 'caisse')
const telephone = largeur <= 720
const avecLeCabinet = !args.includes('--sans-le-cabinet')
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
const voirLAnnee = async (page, carte, annee) => {
  // En janvier, « Mon année » et « Tes ventes en détail » s'ouvrent sur l'année en cours et disent « Rien encore en 2027 » : le
  // praticien touche « Voir 2026 » (CLI6-Q1 (B)), comme DEROULE-CLIENT.md le dit.
  const bouton = principal(page).locator('section, .card', { hasText: carte }).getByRole('button', { name: `Voir ${annee}`, exact: true }).first()
  await bouton.waitFor({ timeout: 15000 })
  await bouton.click()
  await page.waitForTimeout(800)
}
const vue = async (page, nom) => {
  const onglet = principal(page).getByRole('tab', { name: nom, exact: true }).first()
  await onglet.waitFor({ timeout: 15000 })
  await onglet.click()
  await page.waitForTimeout(800)
}

const ETAPES = [
  { nom: 'accueil', chemin: '#/accueil', jouer: async (page) => { await attendre(page, /Bonjour|Ton espace|Ta banque/) } },
  {
    nom: 'mes-pieces', chemin: '#/mes-pieces',
    jouer: async (page) => {
      await attendre(page, /Dépose|Déposer/)
      // « Ce qu'il reste à envoyer » (DEROULE-CLIENT.md, 1) : en janvier, les factures et les appels de l'année qui commence ne se
      // réclament pas avant la fin du mois (JANV-Q4), et décembre n'y est plus une fois son relevé importé par le cabinet.
      if (avecLeCabinet && DATE_DEMO >= '2027-01-01' && DATE_DEMO < '2027-01-31') {
        await attendre(page, /Relevés bancaires 2027/)
        const texte = await page.locator('.main').innerText()
        if (/(Factures et documents|Appels de cotisation) 2027/.test(texte)) throw new Error('« Ce qu’il reste à envoyer » réclame déjà les pièces ou les appels de 2027 en janvier')
        if (/Mois manquants/.test(texte)) throw new Error('« Ce qu’il reste à envoyer » réclame encore un mois de relevé, que le déroulé dit couvert')
      }
    },
  },
  { nom: 'ma-banque', chemin: '#/ma-banque', jouer: async (page) => { await attendre(page, 'Mon année') } },
  {
    nom: 'ma-banque-mon-annee', chemin: '#/ma-banque',
    jouer: async (page) => {
      await attendre(page, 'Mon année')
      await voirLAnnee(page, 'Mon année', 2026)
      await defiler(page, 'Mon année')
      if (avecLeCabinet) await attendre(page, /Toute l’année 2026 est couverte par des relevés contrôlés/)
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
      // La nature des recettes fixée la veille (DEMOCLI-Q1 (A)) : la caisse ne dit pas qu'elle manque.
      if (cases.split(',').includes('caisse') && await principal(page).getByText(/pas fixé la nature de tes recettes/).count() > 0) {
        throw new Error('« Ma caisse » dit la nature des recettes absente')
      }
    },
  },
  { nom: 'mon-echeancier', chemin: '#/mon-echeancier', jouer: async (page) => { await attendre(page, /Urssaf|URSSAF/) } },
  { nom: 'mon-analyse', chemin: '#/mon-analyse', jouer: async (page) => { await attendre(page, 'Tes indicateurs') } },
  {
    nom: 'mon-analyse-ventes', chemin: null,
    jouer: async (page) => {
      await voirLAnnee(page, 'Tes ventes en détail', 2026)
      await defiler(page, 'Tes ventes en détail')
    },
  },
  { nom: 'ma-tresorerie', chemin: '#/ma-tresorerie', jouer: async (page) => { await attendre(page, /Jusqu.au/) } },
  { nom: 'ma-simulation', chemin: '#/ma-simulation', jouer: async (page) => { await attendre(page, /Projection/) } },
  ...(cases.split(',').includes('comptes')
    ? [{ nom: 'mes-comptes', chemin: '#/mes-comptes', jouer: async (page) => { await attendre(page, 'Mes comptes') } }]
    : []),
  { nom: 'mes-documents', chemin: '#/mes-documents', jouer: async (page) => { await attendre(page, 'Mes documents') } },
  { nom: 'mes-demandes', chemin: '#/mes-demandes', jouer: async (page) => { await attendre(page, 'Mes demandes') } },
  { nom: 'mes-achats', chemin: '#/mes-achats', jouer: async (page) => { await attendre(page, 'Mes achats') } },
  { nom: 'mes-notes-de-frais', chemin: '#/mes-notes-de-frais', jouer: async (page) => { await attendre(page, 'Mes notes de frais') } },
  ...(telephone ? [{
    nom: 'menu-plus', chemin: '#/accueil',
    jouer: async (page) => {
      const plus = page.getByRole('button', { name: "Plus d'options", exact: true }).last()
      await plus.waitFor({ timeout: 10000 })
      await plus.click()
      await page.waitForTimeout(600)
    },
    fermer: async (page) => { await page.keyboard.press('Escape') },
  }] : []),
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

// LE CABINET D'ABORD (voir l'en-tête) : DEROULE.md 1.4 et 2.3, joués dans une page du cabinet, sur l'ordinateur.
const FICHIERS = new URL('../demonstration/fichiers/', import.meta.url).pathname
const fichier = (nom, mimeType) => ({ name: nom, mimeType, buffer: readFileSync(`${FICHIERS}${nom}`) })
const TABLES_PORTEES = [
  'lignes_bancaires', 'controles_releves_bancaires', 'imports_assurance_maladie', 'paiements_assurance_maladie',
  'imports_factures_assurance_maladie', 'factures_assurance_maladie',
]
async function jouerLeCabinet() {
  const contexte = await navigateur.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fr-FR', timezoneId: 'Europe/Paris' })
  await contexte.addInitScript(() => {
    try {
      localStorage.setItem('banc-ecritures', '1')
      localStorage.setItem('banc-demonstration', '1')
    } catch { /* un cadre sans stockage */ }
  })
  const page = await contexte.newPage()
  await page.clock.setFixedTime(new Date(DATE_DEMO))
  const erreurs = []
  page.on('pageerror', (e) => erreurs.push(String(e?.message ?? e).split('\n')[0]))
  // L'import dit son bilan dans une fenêtre du navigateur (« 17 lignes importées… ») ; seul un relevé qui ne boucle pas est une faute.
  page.on('dialog', (d) => {
    if (/ne boucle pas/.test(d.message())) erreurs.push(`fenêtre du navigateur : ${d.message()}`)
    d.accept().catch(() => {})
  })
  await page.goto(`${BASE_DU_BANC}#/dossiers/${D}/banque`)
  // 1.4 : le relevé de décembre, raccordé au 30/11/2026 (la date du solde d'ouverture ne se demande pas, REL-BQ1-Q6 (A)).
  const carte = page.locator('.card', { hasText: 'Importer un relevé bancaire' }).first()
  await carte.locator('input[type=file]').first().setInputFiles(fichier('releve-2026-12.csv', 'text/csv'))
  await carte.getByText('CB MEDIFOURNI FICTIF').first().waitFor({ timeout: 15000 })
  if (/Le solde d’ouverture de ce relevé, au/.test(await carte.innerText())) throw new Error('l’import de décembre demande la date du solde d’ouverture')
  await carte.getByRole('button', { name: /^(?:Importer \d+ lignes?|Aucune ligne à importer)$/ }).click()
  await page.waitForTimeout(2500)
  // 2.3 : les paiements de décembre, puis le facturé (deux bordereaux fictifs).
  await page.getByRole('button', { name: 'Importer un fichier de paiements', exact: true }).click()
  let fenetre = page.getByRole('dialog', { name: 'Importer des paiements de l’assurance maladie' })
  await fenetre.locator('#paiements-am-fichier').setInputFiles(fichier('paiements-assurance-maladie-2026-12.csv', 'text/csv'))
  const groupe = (part) => fenetre.locator('fieldset').filter({ has: page.locator('legend', { hasText: part }) }).first()
  const obligatoire = groupe('Part obligatoire')
  await obligatoire.locator('legend input[type=checkbox]').check()
  await obligatoire.getByLabel('Journée comptable').selectOption({ label: 'Journée comptable' })
  await obligatoire.getByLabel('Montant payé').selectOption({ label: 'Part obligatoire' })
  await obligatoire.getByLabel('Code du régime (au choix)').selectOption({ label: 'Régime' })
  await obligatoire.getByLabel('Numéro de la caisse (au choix)').selectOption({ label: 'Caisse' })
  await obligatoire.getByLabel('Statut (au choix)').selectOption({ label: 'Statut' })
  const complementaire = groupe('Part complémentaire')
  await complementaire.locator('legend input[type=checkbox]').check()
  await complementaire.getByLabel('Journée comptable').selectOption({ label: 'Journée comptable' })
  await complementaire.getByLabel('Montant payé').selectOption({ label: 'Part complémentaire' })
  await complementaire.getByLabel('Statut (au choix)').selectOption({ label: 'Statut' })
  await fenetre.getByRole('button', { name: 'Importer 3 paiements', exact: true }).click()
  await fenetre.getByRole('button', { name: 'Confirmer l’import', exact: true }).click()
  await page.getByText(/^Importé\. Seuls les chiffres ont été gardés/).first().waitFor({ timeout: 10000 })
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Importer des bordereaux de télétransmission', exact: true }).click()
  fenetre = page.getByRole('dialog', { name: 'Importer des bordereaux de télétransmission' })
  await fenetre.locator('#facture-am-fichiers').setInputFiles(fichier('bordereaux-teletransmission-2026-12.pdf', 'application/pdf'))
  await fenetre.getByRole('button', { name: 'Importer 2 lots', exact: true }).click()
  await fenetre.getByRole('button', { name: 'Confirmer l’import', exact: true }).click()
  await page.getByText(/^Importé\. Seuls les chiffres ont été gardés — par date de création des lots/).first().waitFor({ timeout: 10000 })
  const lignes = {}
  for (const table of TABLES_PORTEES) lignes[table] = await page.evaluate((t) => window.__tableDuBanc(t), table)
  await contexte.close()
  if (erreurs.length > 0) throw new Error(`le cabinet, avant le téléphone : ${erreurs.join(' | ')}`)
  return lignes
}
const duCabinet = avecLeCabinet ? await jouerLeCabinet() : null

const contexte = await navigateur.newContext({
  viewport: { width: largeur, height: telephone ? 844 : 900 }, deviceScaleFactor: echelle, locale: 'fr-FR', timezoneId: 'Europe/Paris',
  isMobile: telephone, hasTouch: telephone,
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

if (duCabinet) {
  // La page du praticien charge son faux, puis reçoit ce que le cabinet vient d'écrire ; la première étape remonte l'accueil.
  await page.goto(`${BASE_DU_BANC}#/mes-informations`)
  await page.waitForTimeout(1500)
  for (const [table, lignes] of Object.entries(duCabinet)) {
    await page.evaluate(([t, l]) => window.__ajoutsAuBanc(t, l), [table, lignes])
  }
}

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
  if (telephone) await toucher.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 })
  writeFileSync(`${base}.txt`, await page.locator('body').innerText().catch(() => ''))
  if (etape.fermer) await etape.fermer(page).catch(() => {})
  console.log(`${String(numero).padStart(2, '0')} ${etape.nom} : ${fautes.length === 0 ? 'joué, rien à redire' : `${fautes.length} faute(s)`}`
    + fautes.map((f) => `\n   FAUTE ${f}`).join('') + remarques.map((r) => `\n   remarque : ${r}`).join(''))
  fautesTotales += fautes.length
}
await navigateur.close()
console.log(`\n${ETAPES.length} étape(s) jouée(s) à ${largeur} px, le ${DATE_DEMO}, ${avecLeCabinet ? 'après les imports du cabinet (1.4, 2.3)' : 'sur le seul script'} : ${fautesTotales} faute(s).`)
process.exitCode = fautesTotales > 0 ? 1 : 0
