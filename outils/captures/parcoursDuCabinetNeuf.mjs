// LE PREMIER QUART D'HEURE D'UN CABINET NEUF (19/12/2026) — en janvier 2027, le cabinet montre l'application à un autre cabinet
// d'expertise comptable, qui pourrait recevoir son propre cabinet d'essai, tel que `create-cabinet` le crée : un chef seul, aucun
// dossier, aucune charte, et le socle seul des modules (la précomptabilité). Ce parcours le rejoue, deux fois — le socle seul, puis
// les huit modules ouverts (levier `banc-cabinet-neuf-modules`) —, à 1 440 px et sur un iPhone émulé : la connexion ; le tableau de
// bord vide ; « Apparence du cabinet » (la charte, le logo, les modules en lecture seule) ; « Sécurité du compte » ; l'équipe, un
// membre invité ; « Nouveau dossier » (un cabinet de kinésithérapie, BNC de santé, en trésorerie), puis son statut de TVA (exonéré) ;
// chaque onglet du dossier vide, par son adresse (ce que dit l'écran sans donnée, ou l'avis d'un onglet fermé par son module) ; un
// accès client ouvert ; un premier relevé importé ; la Vue d'ensemble et le tableau de bord après lui. Le modèle :
// parcoursDuCabinet.mjs. Le faux Supabase sous les leviers `banc-cabinet-neuf` (`vide`), `banc-sans-session` et `banc-ecritures`.
//
//   npx vite --config outils/captures/vite.config.ts              # sert l'application (voir vitrine.mjs)
//   node outils/captures/parcoursDuCabinetNeuf.mjs [filtre]       # filtre : socle, tous, 1440, iphone (BANC_PORT pour une autre copie)
//   PARCOURS_CLICHES=/un/dossier node outils/captures/parcoursDuCabinetNeuf.mjs   # garde une image et le texte de chaque étape
//   PARCOURS_DATE=2027-01-05T10:00:00+01:00 node …          # l'heure de la page figée (le passage d'année), comme parcoursDuCabinet.mjs
//
// Une faute se compte (le script échoue) : une étape dont l'attente expire ; un écran blanc ; une erreur de la console ; un texte
// « undefined », « NaN » ou « null », ou un message technique ou anglais ; un « Chargement… » qui dure encore vingt secondes après
// l'étape (plus de huit, une remarque) ; une page plus large que l'écran, ou ce que mesures.mjs juge ; un vide affirmé à tort (la liste des dossiers, de l'équipe,
// des accès ou du relevé dite vide après le geste qui la remplit) ; un onglet fermé par son module qui ne dit pas pourquoi
// (`data-module-ferme`), ou un onglet ouvert qui le dit ; un dossier du banc nommé à l'écran (il serait d'un autre cabinet) ; un texte
// qui tutoie le cabinet.
// La recherche de l'API SIRENE (`recherche-entreprises.api.gouv.fr`, au clic sur « Détecter la profession ») reçoit une réponse FICTIVE du banc :
// rien ne sort, et la profession détectée se lit. CE QUE LE BANC NE PROUVE PAS : la base (ni RLS, ni garde ; `create-cabinet` et
// `options_des_cabinets` imités), ni Safari.
import { chromium, devices } from 'playwright-core'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { mesurerLesBoutons, mesurerLesDebordements } from './mesures.mjs'

const BASE = `http://127.0.0.1:${process.env.BANC_PORT ?? 5199}/`
const CLICHES = process.env.PARCOURS_CLICHES ?? null
const filtre = process.argv[2] ?? ''
const MOT_DE_PASSE_DU_BANC = 'Banc-Praticien-2026!'

const rev = readdirSync('/opt/pw-browsers').filter((d) => /^chromium-\d+$/.test(d)).sort().pop()
const exe = ['chrome-linux', 'chrome-linux64'].map((d) => `/opt/pw-browsers/${rev}/${d}/chrome`).find((f) => existsSync(f))
const nav = await chromium.launch({ executablePath: exe, args: ['--lang=fr-FR'], env: { ...process.env, LANG: 'fr_FR.UTF-8', LANGUAGE: 'fr' } })

// Les onglets d'un dossier (lib/ongletsDossier.ts, `DossierTab`) et leur module (lib/modulesDuCabinet.ts, `MODULE_DE_L_ONGLET`).
const ONGLETS = {
  checklist: 'socle', documents: 'socle', pieces: 'socle', factures: 'facturation', banque: 'socle', caisse: 'socle', ecritures: 'socle',
  statistiques: 'socle', bilan: 'tenue', revision: 'tenue', tva: 'socle', immobilisations: 'tenue', cotisations: 'socle', inventaire: 'tenue',
  cloture: 'tenue', estimation: 'tenue', financement: 'socle', supplements: 'tenue', packs: 'socle', informations: 'socle', virements: 'socle',
  acces: 'socle',
}

const TUTOIEMENT = /(?<![\p{L}\p{N}_])(?:tu|toi|ton|ta|tes|te)(?![\p{L}\p{N}_])|(?<![\p{L}\p{N}_])t['’]/iu
const TECHNIQUE = /\[object Object\]|\bundefined\b|\bNaN\b|\bnull\b|permission denied|violates|Failed to fetch|Load failed|TypeError|Invalid Date/
const ANGLAIS = /\b(?:error|failed|invalid|unauthori[sz]ed|forbidden|not found|network|request|timeout|something went wrong)\b/i
// Les dossiers du banc, qu'un cabinet neuf n'a pas : nommés à l'écran, ils viennent d'un autre cabinet (un « plein » affirmé à tort).
const DOSSIERS_D_UN_AUTRE_CABINET = /Moreau|Sophie Lambert|Marc Petit|Julie Roux|SCM Les Oliviers|Thomas Girard|Atelier Bernard|Lumen Studio|Hélène Marchand|Paul Bertin|Clara Fontaine|Camille Vidal|Anne Durand|Société civile de moyens des /
const CHARGEMENT = /Chargement…|Chargement\.\.\.|Lecture en cours…|Calcul en cours…/

const configurations = [
  { nom: 'socle-1440', modules: 'socle', mobile: false },
  { nom: 'socle-iphone', modules: 'socle', mobile: true },
  { nom: 'tous-1440', modules: 'tous', mobile: false },
  { nom: 'tous-iphone', modules: 'tous', mobile: true },
].filter((c) => c.nom.includes(filtre))

const fautes = []
const remarques = new Set()

for (const config of configurations) {
  const { defaultBrowserType: _type, ...iphone } = devices['iPhone 13']
  const ctx = await nav.newContext(config.mobile
    ? { ...iphone, locale: 'fr-FR', timezoneId: 'Europe/Paris' }
    : { viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Europe/Paris' })
  const leviers = {
    'banc-sans-session': '1', 'banc-ecritures': '1', 'banc-cabinet-neuf': 'vide',
    ...(config.modules === 'tous' ? { 'banc-cabinet-neuf-modules': 'tous' } : {}),
  }
  await ctx.addInitScript((l) => { for (const [k, v] of Object.entries(l)) localStorage.setItem(k, v) }, leviers)
  // La recherche SIRENE du champ SIRET : une réponse fictive du banc ; toute autre adresse hors de l'application est coupée.
  await ctx.route(/^https?:\/\//, (r) => {
    const url = r.request().url()
    if (url.startsWith(BASE)) return r.continue()
    if (url.startsWith('https://recherche-entreprises.api.gouv.fr/')) {
      return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ results: [{ activite_principale: '86.90E', libelle_activite_principale: 'Activités des professionnels de la rééducation, de l’appareillage et des pédicures-podologues' }] }) })
    }
    return r.abort()
  })
  const page = await ctx.newPage()
  // `PARCOURS_DATE` (24/12/2026) : l'heure de la page figée, seule (les minuteries tournent), pour rejouer le premier quart d'heure en
  // janvier 2027, quand le cabinet le montre. Sans elle, l'heure de la machine, comme avant.
  if (process.env.PARCOURS_DATE) await page.clock.setFixedTime(new Date(process.env.PARCOURS_DATE))
  page.setDefaultTimeout(8000)
  const dossier = CLICHES ? `${CLICHES}/${config.nom}` : null
  if (dossier) mkdirSync(dossier, { recursive: true })

  const faute = (etape, texte) => { fautes.push(`${config.nom} › ${etape} : ${texte}`); console.log(`FAUTE ${config.nom} › ${etape} : ${texte}`) }
  const remarque = (etape, texte) => { if (!remarques.has(texte)) { remarques.add(texte); console.log(`note ${config.nom} › ${etape} : ${texte}`) } }
  let etapeCourante = 'ouverture'
  const questions = []
  page.on('dialog', (d) => { questions.push(d.message()); return d.accept() })
  page.on('console', (m) => { if (m.type() === 'error') faute(etapeCourante, `console : ${m.text().slice(0, 200)}`) })
  page.on('pageerror', (e) => faute(etapeCourante, `exception : ${String(e).slice(0, 200)}`))

  let numero = 0
  async function relever(nom) {
    numero += 1
    // Un « Chargement… » se laisse finir : vingt secondes, puis il est une faute ; plus de huit, une remarque (le premier passage sur un
    // onglet fait transformer ses modules par le serveur de développement, plus lent sur une machine chargée : la mesure n'est pas celle
    // du site publié).
    const debut = Date.now()
    while (Date.now() - debut < 20000 && CHARGEMENT.test(await page.locator('body').innerText())) await page.waitForTimeout(250)
    if (Date.now() - debut > 8000) remarque(nom, `${nom} : un chargement de ${Math.round((Date.now() - debut) / 1000)} s`)
    const texte = await page.locator('body').innerText()
    const lignes = texte.split('\n')
    const enCours = lignes.find((l) => CHARGEMENT.test(l))
    if (enCours) {
      // Où il vit : la classe de ses trois premiers ancêtres qui en portent une.
      const ou = await page.evaluate((source) => {
        const re = new RegExp(source)
        const marche = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
        for (let n = marche.nextNode(); n; n = marche.nextNode()) {
          if (!re.test(n.nodeValue ?? '') || !n.parentElement?.checkVisibility()) continue
          const classes = []
          for (let e = n.parentElement; e && classes.length < 3; e = e.parentElement) if (e.className && typeof e.className === 'string') classes.push(e.className.split(' ')[0])
          return classes.join(' < ')
        }
        return 'invisible'
      }, CHARGEMENT.source)
      faute(nom, `un chargement qui ne finit pas : « ${enCours.slice(0, 120)} » (${ou})`)
    }
    const principal = (await page.locator('.main').first().innerText().catch(() => '')).trim()
    if (principal.length < 30) faute(nom, `écran blanc (${principal.length} caractères dans le panneau central)`)
    const autre = lignes.find((l) => DOSSIERS_D_UN_AUTRE_CABINET.test(l))
    if (autre) faute(nom, `un dossier d’un autre cabinet : « ${autre.slice(0, 160)} »`)
    const tutoie = lignes.find((l) => TUTOIEMENT.test(l))
    if (tutoie) faute(nom, `tutoie le cabinet : « ${tutoie.slice(0, 160)} »`)
    const technique = lignes.find((l) => TECHNIQUE.test(l))
    if (technique) faute(nom, `message technique : « ${technique.slice(0, 160)} »`)
    const anglais = lignes.find((l) => ANGLAIS.test(l))
    if (anglais) faute(nom, `message en anglais : « ${anglais.slice(0, 160)} »`)
    const { large, vue } = await page.evaluate(() => ({ large: document.documentElement.scrollWidth, vue: window.innerWidth }))
    if (large > vue) faute(nom, `la page déborde : ${large} px pour ${vue}`)
    if (await page.locator('.main').count()) for (const d of await mesurerLesDebordements(page, undefined, false)) faute(nom, d)
    if (await page.locator('[aria-modal="true"]').count()) {
      const { fautes: f } = await mesurerLesBoutons(page)
      for (const d of f) faute(nom, `fenêtre : ${d}`)
    }
    if (dossier) {
      const f = `${dossier}/${String(numero).padStart(2, '0')}-${nom}`
      await page.screenshot({ path: `${f}.png`, fullPage: !config.mobile })
      writeFileSync(`${f}.txt`, principal)
    }
  }
  async function etape(nom, geste) {
    etapeCourante = nom
    try {
      await geste()
      console.log(`ok   ${config.nom} › ${nom}`)
    } catch (e) {
      faute(nom, String(e?.message ?? e).split('\n')[0].slice(0, 240))
    }
    await relever(nom).catch((e) => faute(nom, `relevé impossible : ${String(e).slice(0, 160)}`))
  }
  // Un saut d'adresse DANS la page (le faux vit dans sa mémoire : un rechargement perdrait le dossier créé).
  const aller = async (hash) => {
    await page.evaluate((h) => { location.hash = h }, hash)
    await page.waitForFunction((h) => location.hash === h || location.hash.startsWith(`${h}?`), hash, { timeout: 5000 }).catch(() => {})
  }
  const tap = (loc) => (config.mobile ? loc.tap() : loc.click())

  await page.goto(`${BASE}#/`)
  await etape('connexion', async () => {
    await page.getByLabel(/adresse|e-mail|courriel/i).first().fill('cabinet@exemple.fr')
    await page.getByLabel(/mot de passe/i).first().fill(MOT_DE_PASSE_DU_BANC)
    await tap(page.getByRole('button', { name: /se connecter|connexion/i }).first())
    await page.getByRole('heading', { name: 'Tableau de bord' }).first().waitFor({ timeout: 15000 })
  })
  await etape('tableau-de-bord-vide', async () => {
    await page.getByText('Aucun dossier client pour l’instant : « Nouveau dossier » crée le premier.').first().waitFor({ timeout: 10000 })
  })
  await etape('apparence-du-cabinet', async () => {
    await aller('#/apparence')
    await page.getByRole('heading', { name: 'Apparence du cabinet' }).waitFor({ timeout: 10000 })
    await page.getByRole('heading', { name: 'Modules de votre cabinet' }).waitFor({ timeout: 10000 })
    if (config.modules === 'socle') await page.getByText('Aucun des 8 modules n’est ouvert à votre cabinet.').waitFor()
    else if ((await page.getByText('Aucun des 8 modules n’est ouvert à votre cabinet.').count()) > 0) throw new Error('les modules ouverts se disent fermés')
    if ((await page.locator('.main input[type=file]').count()) === 0) throw new Error('aucun champ pour le logo')
  })
  await etape('securite-du-compte', async () => {
    await aller('#/securite')
    await page.getByRole('heading', { name: 'Sécurité du compte' }).waitFor({ timeout: 10000 })
  })
  await etape('equipe-inviter-un-membre', async () => {
    await aller('#/equipe')
    await page.getByText('Seul chef du cabinet').first().waitFor({ timeout: 10000 })
    await tap(page.getByRole('button', { name: '+ Ajouter un membre', exact: true }))
    const fenetre = page.getByRole('dialog', { name: 'Ajouter un membre de l\'équipe' })
    await fenetre.locator('#eq-email').fill('collaboratrice@exemple.fr')
    await fenetre.locator('#eq-password').fill('Banc-Membre-2026!')
    await tap(fenetre.getByRole('button', { name: 'Créer le compte', exact: true }))
    await page.getByRole('status').filter({ hasText: 'collaboratrice@exemple.fr' }).first().waitFor({ timeout: 10000 })
    await page.locator('.main').getByText('collaboratrice@exemple.fr', { exact: true }).first().waitFor({ timeout: 10000 })
  })
  let id = null
  await etape('nouveau-dossier', async () => {
    await aller('#/dossiers')
    await tap(page.getByRole('button', { name: '+ Nouveau dossier', exact: true }))
    const fenetre = page.getByRole('dialog', { name: 'Nouveau dossier' })
    await fenetre.locator('#nom').fill('Cabinet de kinésithérapie Laurent')
    await fenetre.locator('#siret').fill('44455566800003')
    await tap(fenetre.getByRole('button', { name: 'Détecter la profession' }))
    await fenetre.getByText(/^Profession détectée/).waitFor({ timeout: 10000 })
    await fenetre.locator('#contactNom').fill('Lucie Laurent')
    await tap(fenetre.getByRole('button', { name: 'Créer', exact: true }))
    await fenetre.waitFor({ state: 'detached', timeout: 10000 })
    const ligne = page.locator('.main').getByText('Cabinet de kinésithérapie Laurent', { exact: true }).last()
    await ligne.waitFor({ timeout: 10000 })
    if ((await page.getByText('Aucun dossier client pour l’instant : « Nouveau dossier » crée le premier.').count()) > 0) {
      throw new Error('le tableau de bord dit encore « aucun dossier » après la création')
    }
    await ligne.scrollIntoViewIfNeeded()
    await tap(ligne)
    await page.waitForURL(/#\/dossiers\/[0-9a-f-]{36}/, { timeout: 10000 })
    id = page.url().match(/#\/dossiers\/([0-9a-f-]{36})/)[1]
  })
  if (id === null) { await ctx.close(); continue }
  // Ce que la navigation offre (la barre latérale, ou la barre du bas et ses menus) : dit une fois par configuration.
  await etape('navigation-du-dossier', async () => {
    await page.getByRole('heading', { name: 'Cabinet de kinésithérapie Laurent' }).first().waitFor({ timeout: 10000 })
    const entrees = config.mobile
      ? await page.locator('.nav-groupes .nav-groupe-bouton').allInnerTexts()
      : await page.locator('.sidebar a[href*="/dossiers/"]').allInnerTexts()
    remarque('navigation-du-dossier', `${config.nom} : la navigation offre ${entrees.map((e) => e.trim().replace(/\s+/g, ' ')).filter(Boolean).join(', ')}`)
  })
  await etape('statut-de-tva-exonere', async () => {
    await aller(`#/dossiers/${id}/tva`)
    await page.getByRole('heading', { name: 'Statut de TVA' }).waitFor({ timeout: 10000 })
    await tap(page.getByRole('button', { name: /^Exonér/ }).first())
    await page.locator('#statut-tva-article').selectOption({ index: 1 })
    await tap(page.getByRole('button', { name: 'Enregistrer', exact: true }).first())
    await page.getByRole('button', { name: 'Changer le statut', exact: true }).waitFor({ timeout: 10000 })
  })
  for (const [onglet, module] of Object.entries(ONGLETS)) {
    await etape(`onglet-${onglet}`, async () => {
      await aller(`#/dossiers/${id}/${onglet}`)
      await page.getByRole('heading', { name: 'Cabinet de kinésithérapie Laurent' }).first().waitFor({ timeout: 10000 })
      await page.waitForTimeout(300)
      const avis = page.locator('.main [data-module-ferme]')
      const ferme = config.modules === 'socle' && module !== 'socle'
      if (ferme) {
        await avis.first().waitFor({ timeout: 5000 }).catch(() => { throw new Error(`l’onglet fermé par « ${module} » ne dit pas pourquoi`) })
      } else if ((await avis.count()) > 0 && config.modules === 'tous') {
        throw new Error(`un module se dit fermé alors que tous sont ouverts : « ${(await avis.first().innerText()).slice(0, 120)} »`)
      }
    })
  }
  await etape('acces-client', async () => {
    await aller(`#/dossiers/${id}/acces`)
    const carte = page.locator('.card', { hasText: 'Donner un accès client' }).first()
    await carte.locator('#email').fill('lucie.laurent@exemple.fr')
    await carte.locator('#password').fill('Banc-Cliente-2026!')
    const dirigeant = carte.getByRole('radio', { name: /dirig/i })
    if (await dirigeant.count()) await dirigeant.first().check()
    await tap(carte.getByRole('button', { name: 'Créer l\'accès', exact: true }))
    await page.locator('.main').getByText('lucie.laurent@exemple.fr').nth(1).waitFor({ timeout: 10000 }).catch(async () => {
      await page.locator('.main').getByText('lucie.laurent@exemple.fr').first().waitFor({ timeout: 2000 })
    })
  })
  await etape('banque-premier-releve', async () => {
    await aller(`#/dossiers/${id}/banque`)
    const carte = page.locator('.card', { hasText: 'Importer un relevé bancaire' }).first()
    await carte.locator('input[type=file]').first().setInputFiles({
      name: 'releve-fictif-novembre.csv', mimeType: 'text/csv', buffer: Buffer.from('Date;Libellé;Débit;Crédit\n'
        + '01/11/2026;SOLDE AU 31/10/2026;;2 000,00\n04/11/2026;VIR CPAM REMBOURSEMENTS NOVEMBRE;;1 480,20\n'
        + '12/11/2026;PRLV LOYER CABINET;650,00;\n30/11/2026;SOLDE AU 30/11/2026;;2 830,20\n'),
    })
    await carte.getByText('Ce que l’import lira').waitFor({ timeout: 10000 })
    const question = carte.getByRole('group', { name: /^Le solde d’ouverture de ce relevé/ })
    if (await question.count()) await question.getByRole('radio', { name: /^Le matin du 01\/11\/2026/ }).check()
    const bouton = carte.getByRole('button', { name: /^(?:Importer \d+ lignes?|Aucune ligne à importer)$/ })
    await bouton.scrollIntoViewIfNeeded()
    await tap(bouton)
    await page.locator('tr', { hasText: 'PRLV LOYER CABINET' }).first().waitFor({ timeout: 10000 })
    if ((await page.getByText(/^Aucun mouvement bancaire dans le dossier/).count()) > 0) throw new Error('Banque dit « aucun mouvement » après l’import')
  })
  await etape('vue-d-ensemble-apres-import', async () => {
    await aller(`#/dossiers/${id}/checklist`)
    await page.getByText('Travail à effectuer').first().waitFor({ timeout: 10000 })
  })
  await etape('tableau-de-bord-un-dossier', async () => {
    await aller('#/dossiers')
    await page.locator('.main').getByText('Cabinet de kinésithérapie Laurent', { exact: true }).first().waitFor({ timeout: 10000 })
  })
  if (questions.length) remarque('fenetres', `${config.nom} : ${questions.length} question(s) du navigateur — ${questions.map((q) => q.slice(0, 80)).join(' | ')}`)
  await ctx.close()
}

await nav.close()
console.log(`Parcours du cabinet neuf : ${fautes.length} ${fautes.length > 1 ? 'fautes' : 'faute'}${remarques.size ? `, ${remarques.size} ${remarques.size > 1 ? 'remarques' : 'remarque'}` : ''}.`)
process.exit(fautes.length === 0 ? 0 : 1)
