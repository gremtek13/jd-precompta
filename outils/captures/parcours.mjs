// LE PARCOURS DU PREMIER DOSSIER RÉEL, JOUÉ ÉCRAN PAR ÉCRAN (01/12/2026) — la répétition d'une année de praticien a été jouée par
// les MODULES (repetitionDUneAnnee*.test.ts) ; ici, ce sont les ÉCRANS qui la jouent, dans l'ordre où le cabinet la fera pour le
// premier dossier réel (MVP) : ouvrir le dossier ; Informations (les comptes bancaires, des kilomètres sur un véhicule) ; Banque
// (importer le relevé fictif d'un mois, l'aperçu, l'import, le contrôle du solde) ; Justificatifs (déposer deux pièces FICTIVES, que
// la lecture fictive du banc lit, ouvrir une fiche, valider) ; Banque (associer la pièce proposée, classer un crédit par une
// catégorie, un virement personnel, « Tout rapprocher ») ; Cotisations (une échéance, rapprochée de son prélèvement) ;
// Immobilisations (un bien repris) ; Écritures (le brouillon, l'export du FEC) ; Clôture (le début d'activité, la 2035, les
// préalables) ; Vue d'ensemble ; puis l'espace du praticien (« Mes pièces » : un dépôt ; « Ma banque »).
//
// À LA DIFFÉRENCE DE gestes.mjs, le parcours se joue d'un seul tenant, dans UNE page : chaque étape part de ce que les étapes d'avant
// ont écrit (le relevé importé, les pièces déposées, les rapprochements), que le faux Supabase garde le temps de la page sous le
// levier `banc-ecritures` ; on passe d'un onglet à l'autre par l'adresse (`#/…`, sans recharger : un rechargement rendrait le banc
// d'origine). L'espace du praticien se joue dans un second contexte, sous ses leviers. Le banc n'est pas la base (voir l'en-tête de
// gestes.mjs) : un geste vert dit que l'ÉCRAN envoie, relit et dit juste, jamais que la base l'accepterait. La validation de
// l'exercice reste hors du banc, à dessein (même raison que gestes.mjs).
//
//   npx vite --config outils/captures/vite.config.ts        # sert l'application (voir vitrine.mjs ; `BANC_PORT` pour un second banc)
//   node outils/captures/parcours.mjs [largeur]             # 1440 par défaut ; 390 joue les étapes que le téléphone offre
//   PARCOURS=banque node outils/captures/parcours.mjs       # s'arrête après la première étape dont le nom contient « banque »
//
// Après CHAQUE étape, se relève et se compte (le script échoue sur la moindre faute) : l'état attendu à l'écran (sinon la faute
// cite l'attente qui a expiré) ; toute erreur de console, exception de la page, avertissement de React ; un message brut à l'écran
// ou dans une alerte (ceux de gestes.mjs, plus un montant en devise à l'anglaise et une date ISO) ; un bouton désactivé dont le
// libellé finit par « … » (un verrou qui ne se relâche pas) ; une fenêtre restée ouverte ; les écritures attendues au journal du
// faux (`window.__ecrituresDuBanc`), une seule pour un double clic ; un appel que le faux ne sert pas (`window.__nonServisDuBanc`)
// — une remarque, une faute quand l'étape les veut tous servis (`servis`) ; les débordements et les boutons recouverts
// (mesures.mjs) ; le focus rendu au document — une faute juste après un geste d'une fiche (GESTES-Q1), une remarque en fin
// d'étape. La capture et le texte de chaque étape vont dans outils/captures/sorties/parcours/<largeur>/ (hors du dépôt).
//
// Ce que le parcours ne joue pas, et pourquoi : la validation de l'exercice (hors du banc, à dessein) ; ce que le cabinet a écrit,
// vu depuis l'espace du praticien (deux contextes, deux bancs : le faux ne partage rien d'une page à l'autre).
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { BASE_DU_BANC } from './ecrituresLibres.mjs'
import { mesurerLesBoutons, mesurerLesDebordements } from './mesures.mjs'
import { attendreLEtat } from './attente.mjs'

const largeur = Number(process.argv[2] ?? 1440)
const telephone = largeur <= 720
const SORTIE = new URL(`./sorties/parcours/${largeur}/`, import.meta.url).pathname
// Les captures d'un passage remplacent celles du précédent : une étape renumérotée ne laisse pas sa capture d'hier à côté.
rmSync(SORTIE, { recursive: true, force: true })
mkdirSync(SORTIE, { recursive: true })

// LE RELEVÉ FICTIF D'UN MOIS (novembre 2026), au format d'un export de banque : les soldes sont des lignes du relevé, au montant porté
// dans la colonne du crédit (IMPORT-Q1). 2 000,00 + 1 830,00 − 84,00 − 410,00 − 600,00 − 42,50 = 2 693,50 : il boucle.
const RELEVE_DE_NOVEMBRE = 'Date;Libellé;Débit;Crédit\n'
  + '01/11/2026;SOLDE AU 31/10/2026;;2 000,00\n'
  + '03/11/2026;CB FOURNITURES FICTIVES SOINS;84,00;\n'
  + '06/11/2026;PRLV URSSAF FICTIF NOVEMBRE;410,00;\n'
  + '10/11/2026;VIR CPAM REMBOURSEMENTS NOVEMBRE;;1 830,00\n'
  + '14/11/2026;VIR VERS COMPTE PERSONNEL FICTIF;600,00;\n'
  + '20/11/2026;CB LIBRAIRIE MEDICALE FICTIVE;42,50;\n'
  + '30/11/2026;SOLDE AU 30/11/2026;;2 693,50\n'

// UNE PIÈCE FICTIVE EN PDF, écrite à la main (une page, une police standard, le texte en clair) : ses lignes balisées « BANC-… » sont
// la seule chose que la lecture fictive du banc lit (`lectureFictiveDuBanc`, fauxSupabase.ts). Les décalages de la table des renvois
// sont comptés, pour que pdf.js (qui lit la couche de texte au dépôt, `sansBordereau`) l'ouvre comme un vrai PDF.
function pieceFictiveEnPdf({ tiers, date, ttc, tva = 0 }) {
  const lignes = ['FACTURE FICTIVE DU BANC', `BANC-TIERS: ${tiers}`, `BANC-DATE: ${date}`, `BANC-TTC: ${ttc}`, `BANC-TVA: ${tva}`]
  const flux = `BT /F1 12 Tf 72 760 Td 14 TL ${lignes.map((l) => `(${l}) Tj T*`).join(' ')} ET`
  const objets = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${flux.length} >>\nstream\n${flux}\nendstream`,
  ]
  let texte = '%PDF-1.4\n'
  const decalages = []
  objets.forEach((o, i) => { decalages.push(texte.length); texte += `${i + 1} 0 obj\n${o}\nendobj\n` })
  const xref = texte.length
  texte += `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n${decalages.map((d) => `${String(d).padStart(10, '0')} 00000 n \n`).join('')}`
  texte += `trailer\n<< /Size ${objets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(texte, 'latin1')
}
const PIECE_FOURNITURES = { name: 'facture-fournitures-fictives.pdf', mimeType: 'application/pdf', buffer: pieceFictiveEnPdf({ tiers: 'Fournitures Fictives Soins', date: '2026-11-02', ttc: '84.00' }) }
const PIECE_LIBRAIRIE = { name: 'facture-librairie-fictive.pdf', mimeType: 'application/pdf', buffer: pieceFictiveEnPdf({ tiers: 'Librairie Medicale Fictive', date: '2026-11-19', ttc: '42.50' }) }
const PIECE_DU_PRATICIEN = { name: 'ticket-pharmacie-fictive.pdf', mimeType: 'application/pdf', buffer: pieceFictiveEnPdf({ tiers: 'Pharmacie Fictive du Port', date: '2026-11-24', ttc: '18.90' }) }

const dossier = (onglet) => `#/dossiers/d1/${onglet}`
const aller = async (page, chemin) => {
  await page.goto(`${BASE_DU_BANC}${chemin}`)
  await attendreLEtat(page)
}
const journal = (page) => page.evaluate(() => (window.__ecrituresDuBanc ?? []).map((e) => `${e.genre}${e.table ? ` ${e.table}` : ''}`))
const doubleClic = (bouton) => bouton.evaluate((b) => { b.click(); b.click() })
// La fiche d'un mouvement, ouverte par un clic sur sa ligne (sur téléphone aussi : la ligne repliée en fiche reste cliquable).
async function ouvrirLeMouvement(page, libelle, { tous = false } = {}) {
  if (tous) await page.getByRole('button', { name: 'Tous', exact: true }).first().click()
  await page.locator('tr.clickable', { hasText: libelle }).first().click()
  const fiche = page.locator('.fiche-mouvement').first()
  await fiche.getByText(libelle).first().waitFor({ timeout: 10000 })
  return fiche
}
// GESTES-Q1 (A) : dans la fiche d'un mouvement ou d'une pièce, le focus perdu par le geste se rend (lib/focusApresGeste.ts).
async function focusGarde(page, geste) {
  await page.waitForFunction(() => document.activeElement !== document.body, null, { timeout: 2000 }).catch(() => {
    throw new Error(`le focus est rendu au document après « ${geste} »`)
  })
}
const pastille = (fiche, texte) => fiche.locator('.badge', { hasText: texte }).first().waitFor({ timeout: 10000 })
async function fermerLePanneau(page) {
  const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true }).first()
  if (await fermer.isVisible().catch(() => false)) await fermer.click()
}
// Un texte attendu dans le panneau central, à la largeur jouée (le premier visible).
const attendre = (page, texte, timeout = 10000) => page.locator('.main').getByText(texte).first().waitFor({ timeout })

const ETAPES = [
  {
    nom: 'cabinet/ouvrir-le-dossier', chemin: '#/dossiers',
    jouer: async (page) => {
      // Sa ligne dans « Tous les dossiers », au tableau de bord (sur téléphone, la barre latérale qui le nomme aussi est repliée).
      await page.locator('tr.clickable', { hasText: 'Cabinet infirmier Moreau' }).first().click()
      await page.waitForURL(/#\/dossiers\/d1/, { timeout: 10000 })
      await page.getByRole('heading', { name: 'Cabinet infirmier Moreau' }).first().waitFor({ timeout: 10000 })
    },
  },
  // L'ÉTAT DE DÉPART, relevé pour que les dernières étapes jugent ce qui a bougé : les cases de la 2035 et les compteurs de la Vue.
  {
    nom: 'cabinet/etat-de-depart', chemin: dossier('cloture'),
    jouer: async (page, etat) => {
      etat.memo.cases = await casesDeLa2035(page)
      await aller(page, dossier('checklist'))
      etat.memo.vue = await compteursDeLaVue(page)
    },
  },
  // INFORMATIONS : le compte bancaire du dossier, puis les kilomètres professionnels du premier véhicule (cadre 7) — l'indemnité suit.
  {
    nom: 'cabinet/informations-comptes-bancaires', chemin: dossier('informations'),
    jouer: async (page) => {
      const carte = page.locator('.card', { has: page.getByRole('heading', { name: 'Comptes bancaires' }) }).first()
      await carte.getByText('Compte courant professionnel — compte principal').waitFor({ timeout: 10000 })
      await carte.getByText(/\d+ mouvements, \d+ relevé/).first().waitFor({ timeout: 10000 })
    },
  },
  {
    nom: 'cabinet/informations-kilometres', chemin: dossier('informations'), ecrit: ['update vehicules'],
    jouer: async (page) => {
      const km = page.getByLabel(/^Kilomètres professionnels de /).first()
      await km.scrollIntoViewIfNeeded()
      const ligne = km.locator('xpath=ancestor::tr[1]')
      const indemnite = ligne.locator('td').nth(6)
      const avant = (await indemnite.innerText()).trim()
      await km.fill('9876')
      await km.blur()
      await page.waitForFunction(({ el, avant }) => el.innerText.trim() !== avant, { el: await indemnite.elementHandle(), avant }, { timeout: 10000 })
        .catch(() => { throw new Error(`l’indemnité n’a pas suivi les kilomètres (toujours « ${avant} »)`) })
    },
  },
  // Le forfait du véhicule ne suit plus le cadre 7 : « Écrire les N » le réécrit au 31 décembre, et la carte ne le réclame plus.
  {
    nom: 'cabinet/informations-ecrire-les-forfaits', chemin: dossier('informations'), ecrit: ['rpc ecrire_forfait_kilometrique'],
    jouer: async (page) => {
      const carte = page.locator('.card', { has: page.getByRole('heading', { name: /^Véhicules et barème kilométrique/ }) }).first()
      const bouton = carte.getByRole('button', { name: /^(Écrire ce forfait|Écrire les \d+)$/ })
      await bouton.scrollIntoViewIfNeeded()
      const libelle = await bouton.innerText()
      const attendus = /^Écrire les (\d+)$/.exec(libelle)?.[1] ?? '1'
      await doubleClic(bouton)
      await bouton.waitFor({ state: 'detached', timeout: 10000 }).catch(async () => {
        throw new Error(`« ${await bouton.innerText()} » s’offre encore après l’écriture des forfaits`)
      })
      const n = (await journal(page)).filter((e) => e === 'rpc ecrire_forfait_kilometrique').length
      if (String(n) !== attendus) throw new Error(`${n} forfait(s) écrit(s) pour « ${libelle} » (un double clic)`)
    },
  },
  // BANQUE : le relevé fictif de novembre, l'aperçu avant le clic, l'import, le contrôle du solde.
  {
    nom: 'cabinet/banque-import-du-releve', chemin: dossier('banque'), ecrit: ['insert lignes_bancaires', 'upsert controles_releves_bancaires'],
    jouer: async (page, etat) => {
      const carte = page.locator('.card', { hasText: 'Importer un relevé bancaire' }).first()
      await carte.locator('input[type=file]').first().setInputFiles({ name: 'releve-fictif-novembre.csv', mimeType: 'text/csv', buffer: Buffer.from(RELEVE_DE_NOVEMBRE) })
      await carte.getByText('Ce que l’import lira').waitFor({ timeout: 10000 })
      // L'aperçu : les cinq mouvements signés, les deux soldes reconnus, rien d'écrit avant le clic.
      await carte.getByText('CB FOURNITURES FICTIVES SOINS').first().waitFor({ timeout: 10000 })
      if ((await journal(page)).some((e) => e.startsWith('insert lignes_bancaires'))) throw new Error('l’aperçu a écrit avant le clic')
      // REL-BQ1 (la n° 55, 18/12/2026) : aucune opération le jour du solde d'ouverture, aucun relevé contrôlé avant lui — l'import demande
      // la date de ce solde, son bouton retenu jusqu'à la réponse.
      const question = carte.getByRole('group', { name: /^Le solde d’ouverture de ce relevé/ })
      await question.waitFor({ timeout: 10000 })
      await question.getByRole('radio', { name: /^Le matin du 01\/11\/2026/ }).check()
      await doubleClic(carte.getByRole('button', { name: /^(?:Importer \d+ lignes?|Aucune ligne à importer)$/ }))
      await page.locator('tr.clickable', { hasText: 'VIR CPAM REMBOURSEMENTS NOVEMBRE' }).first().waitFor({ timeout: 10000 })
      const n = (await journal(page)).filter((e) => e === 'insert lignes_bancaires').length
      if (n !== 1) throw new Error(`l’insertion du relevé est partie ${n} fois pour un double clic`)
      if (!etat.alertes.some((a) => /5 lignes importées/.test(a))) throw new Error(`l’import n’a pas dit « 5 lignes importées » (${etat.alertes.join(' | ') || 'aucune alerte'})`)
      if (etat.alertes.some((a) => /ne boucle pas/.test(a))) throw new Error('un relevé qui boucle est dit « ne boucle pas »')
    },
  },
  {
    nom: 'cabinet/banque-controle-du-solde', chemin: dossier('informations'),
    jouer: async (page) => {
      // La carte des comptes bancaires compte désormais un relevé contrôlé de plus pour le compte principal.
      const carte = page.locator('.card', { has: page.getByRole('heading', { name: 'Comptes bancaires' }) }).first()
      await carte.getByText(/\d+ mouvements, 1 relevé contrôlé/).first().waitFor({ timeout: 10000 })
    },
  },
  // JUSTIFICATIFS : deux pièces fictives déposées par « Ajouter des documents », lues par la lecture fictive du banc.
  {
    nom: 'cabinet/justificatifs-depot', chemin: dossier('pieces'), ecrit: ['invoke extract-piece', 'upload pieces', 'insert pieces'], servis: true,
    jouer: async (page) => {
      await page.getByRole('button', { name: '+ Ajouter des documents', exact: true }).click()
      const fenetre = page.locator('.card', { has: page.getByRole('heading', { name: 'Ajouter des documents' }) }).first()
      await fenetre.locator('input[type=file]').setInputFiles([PIECE_FOURNITURES, PIECE_LIBRAIRIE])
      await doubleClic(fenetre.getByRole('button', { name: 'Importer 2 fichiers', exact: true }))
      await fenetre.getByText(/2 importés, 0 déjà présent, 0 en erreur/).waitFor({ timeout: 15000 })
      await page.screenshot({ path: `${SORTIE}depot-du-cabinet.png` })
      writeFileSync(`${SORTIE}depot-du-cabinet.txt`, await fenetre.innerText())
      const inserees = (await journal(page)).filter((e) => e === 'insert pieces').length
      if (inserees !== 2) throw new Error(`${inserees} pièce(s) insérée(s) pour deux fichiers`)
      await fenetre.getByRole('button', { name: 'Fermer', exact: true }).click()
      await page.locator('tr', { hasText: 'Fournitures Fictives Soins' }).first().waitFor({ timeout: 10000 })
      await page.locator('tr', { hasText: 'Librairie Medicale Fictive' }).first().waitFor({ timeout: 10000 })
    },
  },
  {
    nom: 'cabinet/justificatifs-fiche-et-validation', chemin: dossier('pieces'), ecrit: ['update pieces'],
    jouer: async (page) => {
      await page.getByRole('cell', { name: 'Fournitures Fictives Soins' }).first().click()
      const fiche = page.locator('.fiche-piece').first()
      await fiche.waitFor({ timeout: 10000 })
      // La fiche dit ce que la lecture a rendu : le tiers, la date, le TTC ; le cabinet choisit la catégorie.
      await fiche.locator('#tiers').waitFor({ timeout: 10000 })
      const lus = [await fiche.locator('#tiers').inputValue(), await fiche.locator('#date').inputValue(), await fiche.locator('#ttc').inputValue()]
      // Le champ se réaffiche à la virgule (`nombreEnSaisie`, ChampNombre, 18/12/2026) : « 84,00 », plus « 84 ».
      if (lus.join('|') !== 'Fournitures Fictives Soins|2026-11-02|84,00') throw new Error(`la fiche ne dit pas la lecture : ${lus.join(' | ')}`)
      const valeur = await fiche.locator('#categorie option').evaluateAll((os) => os.find((o) => /fourniture|petit/i.test(o.textContent ?? ''))?.value ?? os.find((o) => o.value !== '')?.value)
      await fiche.locator('#categorie').selectOption(valeur)
      await doubleClic(fiche.getByRole('button', { name: 'Valider', exact: true }).first())
      await page.locator('tr', { hasText: 'Fournitures Fictives Soins' }).first().getByText(/Validée/).waitFor({ timeout: 10000 })
      const n = (await journal(page)).filter((e) => e === 'update pieces').length
      if (n !== 1) throw new Error(`la validation est partie ${n} fois pour un double clic`)
      await fermerLePanneau(page)
    },
  },
  // BANQUE : le mouvement de la pièce validée la propose ; associée, la ligne et la fiche disent « Rapproché ».
  {
    nom: 'cabinet/banque-associer-la-piece-proposee', chemin: dossier('banque'), ecrit: ['update lignes_bancaires'],
    jouer: async (page) => {
      const fiche = await ouvrirLeMouvement(page, 'CB FOURNITURES FICTIVES SOINS')
      await pastille(fiche, 'Non rapproché')
      await fiche.getByText('Fournitures Fictives Soins').first().waitFor({ timeout: 10000 })
      await doubleClic(fiche.getByRole('button', { name: 'Associer cette pièce', exact: true }))
      await pastille(fiche, 'Rapproché')
      await focusGarde(page, 'Associer cette pièce')
      const n = (await journal(page)).filter((e) => e === 'update lignes_bancaires').length
      if (n !== 1) throw new Error(`l’association est partie ${n} fois pour un double clic`)
      await fermerLePanneau(page)
      await page.getByRole('button', { name: 'Tous', exact: true }).first().click()
      await page.locator('tr.clickable', { hasText: 'CB FOURNITURES FICTIVES SOINS' }).first().locator('.badge', { hasText: 'Rapproché' }).waitFor({ timeout: 10000 })
    },
  },
  {
    nom: 'cabinet/banque-classer-par-categorie', chemin: dossier('banque'), ecrit: ['rpc affecter_mouvement_bancaire'],
    jouer: async (page) => {
      const fiche = await ouvrirLeMouvement(page, 'VIR CPAM REMBOURSEMENTS NOVEMBRE')
      const choix = fiche.locator('#affecter-categorie')
      const valeur = await choix.locator('option').evaluateAll((os) => os.find((o) => /honoraires|recette|assurance maladie/i.test(o.textContent ?? ''))?.value ?? os.find((o) => o.value !== '')?.value)
      await choix.selectOption(valeur)
      await doubleClic(fiche.getByRole('button', { name: 'Affecter', exact: true }))
      await pastille(fiche, 'Affecté')
      await focusGarde(page, 'Affecter')
      const n = (await journal(page)).filter((e) => e === 'rpc affecter_mouvement_bancaire').length
      if (n !== 1) throw new Error(`l’affectation est partie ${n} fois pour un double clic`)
      await fermerLePanneau(page)
    },
  },
  {
    nom: 'cabinet/banque-virement-personnel', chemin: dossier('banque'), ecrit: ['rpc classer_virement_personnel'],
    jouer: async (page) => {
      const fiche = await ouvrirLeMouvement(page, 'VIR VERS COMPTE PERSONNEL FICTIF')
      await doubleClic(fiche.getByRole('button', { name: 'Mouvement personnel', exact: true }))
      await fiche.locator('.badge', { hasText: 'Mouvement personnel' }).first().waitFor({ timeout: 10000 })
      await focusGarde(page, 'Mouvement personnel')
      const n = (await journal(page)).filter((e) => e === 'rpc classer_virement_personnel').length
      if (n !== 1) throw new Error(`le virement personnel est parti ${n} fois pour un double clic`)
      await fermerLePanneau(page)
    },
  },
  // La seconde pièce, validée par « Valider la sélection », puis rapprochée par le lot « Tout rapprocher automatiquement ».
  {
    nom: 'cabinet/justificatifs-valider-la-selection', chemin: dossier('pieces'), ecrit: ['update pieces'],
    jouer: async (page, etat) => {
      await page.locator('tr', { hasText: 'Librairie Medicale Fictive' }).first().locator('input[type=checkbox]').check()
      await doubleClic(page.getByRole('button', { name: /^Valider la sélection/ }).first())
      await page.locator('tr', { hasText: 'Librairie Medicale Fictive' }).first().getByText(/Validée/).waitFor({ timeout: 10000 })
      // VALSEL-Q1 (A) : elle part sans catégorie, et la confirmation (acceptée par le banc) l'a nommée avant l'envoi.
      if (!etat.alertes.some((a) => /sans catégorie : elle n’entre ni dans la 2035 ni au FEC/.test(a))) {
        throw new Error(`la pièce validée sans catégorie est partie sans que la confirmation la nomme (${etat.alertes.join(' | ') || 'aucune alerte'})`)
      }
    },
  },
  {
    nom: 'cabinet/banque-tout-rapprocher', chemin: dossier('banque'), ecrit: ['update lignes_bancaires'],
    jouer: async (page) => {
      const bouton = page.getByRole('button', { name: /^Tout rapprocher automatiquement \(\d+\)$/ })
      await bouton.waitFor({ timeout: 10000 })
      const avant = Number((await bouton.innerText()).match(/\((\d+)\)/)[1])
      await doubleClic(bouton)
      await page.waitForFunction((n) => {
        const b = [...document.querySelectorAll('button')].find((x) => /^Tout rapprocher automatiquement/.test(x.innerText))
        return !b || Number(b.innerText.match(/\((\d+)\)/)?.[1] ?? n) < n
      }, avant, { timeout: 10000 })
      const ecrits = (await journal(page)).filter((e) => e === 'update lignes_bancaires').length - 1
      if (ecrits !== avant) throw new Error(`${ecrits} mouvement(s) écrit(s) pour ${avant} proposé(s)`)
      await page.getByRole('button', { name: 'Tous', exact: true }).first().click()
      await page.locator('tr.clickable', { hasText: 'CB LIBRAIRIE MEDICALE FICTIVE' }).first().locator('.badge', { hasText: 'Rapproché' }).waitFor({ timeout: 10000 })
    },
  },
  // COTISATIONS : l'échéance de novembre saisie, puis rapprochée de son prélèvement depuis la fiche du mouvement.
  {
    nom: 'cabinet/cotisations-une-echeance', chemin: dossier('cotisations'), ecrit: ['insert cotisations_declarees'],
    jouer: async (page) => {
      await page.locator('#echeance').fill('2026-11-05')
      await page.locator('#appele').fill('410')
      await doubleClic(page.getByRole('button', { name: 'Ajouter', exact: true }))
      await page.locator('tr', { hasText: '05/11/2026' }).first().waitFor({ timeout: 10000 })
      const n = (await journal(page)).filter((e) => e === 'insert cotisations_declarees').length
      if (n !== 1) throw new Error(`l’échéance est partie ${n} fois pour un double clic`)
      if ((await page.locator('#appele').inputValue()) !== '') throw new Error('le montant saisi reste dans le formulaire après l’ajout')
    },
  },
  {
    nom: 'cabinet/banque-rapprocher-l-echeance', chemin: dossier('banque'), ecrit: ['rpc rapprocher_cotisation'],
    jouer: async (page) => {
      const fiche = await ouvrirLeMouvement(page, 'PRLV URSSAF FICTIF NOVEMBRE', { tous: true })
      const choix = fiche.locator('#associer-cotisation')
      if ((await choix.count()) > 0) {
        const valeur = await choix.locator('option').evaluateAll((os) => os.find((o) => /05\/11\/2026/.test(o.textContent ?? ''))?.value)
        if (!valeur) throw new Error('l’échéance du 05/11/2026 n’est pas offerte au prélèvement')
        await choix.selectOption(valeur)
      } else {
        await fiche.getByText(/05\/11\/2026/).first().waitFor({ timeout: 10000 })
      }
      await doubleClic(fiche.getByRole('button', { name: 'Associer cette échéance', exact: true }))
      await fiche.getByRole('button', { name: 'Annuler le rapprochement', exact: true }).waitFor({ timeout: 10000 })
      await focusGarde(page, 'Associer cette échéance')
      const n = (await journal(page)).filter((e) => e === 'rpc rapprocher_cotisation').length
      if (n !== 1) throw new Error(`le rapprochement est parti ${n} fois pour un double clic`)
      await fermerLePanneau(page)
      await aller(page, dossier('cotisations'))
      await page.locator('tr', { hasText: '05/11/2026' }).first().getByText(/410,00\s€ \(relevé\)/).waitFor({ timeout: 10000 })
    },
  },
  // IMMOBILISATIONS : un bien d'avant l'ouverture du dossier, inscrit sans pièce ; il entre au registre.
  {
    nom: 'cabinet/immobilisations-un-bien', chemin: dossier('immobilisations'), ecrit: ['insert immobilisations'],
    jouer: async (page) => {
      await page.getByRole('button', { name: 'Ajouter un bien repris', exact: true }).click()
      const form = page.getByRole('form', { name: 'Ajouter un bien repris' })
      await form.getByLabel('Libellé').fill('Fauteuil de soins fictif')
      const nature = await form.getByLabel('Nature').locator('option').evaluateAll((os) => os.find((o) => o.value !== '')?.value)
      await form.getByLabel('Nature').selectOption(nature)
      await form.getByLabel('Valeur brute').fill('2400')
      await form.getByLabel('Acquisition').fill('2024-03-01')
      await form.getByLabel('Mise en service').fill('2024-03-01')
      await form.getByLabel('Durée (années)').fill('5')
      await doubleClic(form.getByRole('button', { name: 'Inscrire le bien repris', exact: true }))
      await page.getByRole('table', { name: 'Registre des immobilisations' }).getByText('Fauteuil de soins fictif').first().waitFor({ timeout: 10000 })
      const n = (await journal(page)).filter((e) => e === 'insert immobilisations').length
      if (n !== 1) throw new Error(`le bien est parti ${n} fois pour un double clic`)
    },
  },
  {
    nom: 'cabinet/immobilisations-ecrire-les-dotations', chemin: dossier('immobilisations'), ecrit: ['rpc ecrire_dotation_amortissement'],
    jouer: async (page) => {
      const carte = page.locator('.card', { has: page.getByRole('heading', { name: /^Dotations aux amortissements à écrire/ }) }).first()
      const bouton = carte.getByRole('button', { name: /^(Écrire cette dotation|Écrire les \d+)$/ })
      const libelle = await bouton.innerText()
      const attendus = /^Écrire les (\d+)$/.exec(libelle)?.[1] ?? '1'
      await doubleClic(bouton)
      await carte.waitFor({ state: 'detached', timeout: 10000 }).catch(async () => {
        throw new Error(`la carte des dotations à écrire reste (« ${await bouton.innerText().catch(() => '?')} »)`)
      })
      const n = (await journal(page)).filter((e) => e === 'rpc ecrire_dotation_amortissement').length
      if (String(n) !== attendus) throw new Error(`${n} dotation(s) écrite(s) pour « ${libelle} » (un double clic)`)
    },
  },
  // ÉCRITURES : le brouillon porte les écritures du mois ; ce qui manque s'écrit, puis le FEC de l'exercice se télécharge.
  {
    nom: 'cabinet/ecritures-le-brouillon', chemin: dossier('ecritures'),
    jouer: async (page) => {
      const generer = page.getByRole('button', { name: /^Générer les écritures manquantes \(\d+\)$/ })
      if (await generer.count() > 0) {
        await doubleClic(generer)
        await generer.waitFor({ state: 'detached', timeout: 15000 }).catch(async () => {
          throw new Error(`« ${await generer.innerText()} » s’offre encore après la génération`)
        })
      }
      // Les écritures du relevé de novembre, au brouillon : la charge de la pièce rapprochée, et la recette du crédit classé.
      await page.locator('.main').getByText('03/11/2026').first().waitFor({ timeout: 10000 })
      await page.locator('.main').getByText('10/11/2026').first().waitFor({ timeout: 10000 })
    },
  },
  {
    nom: 'cabinet/ecritures-export-du-fec', chemin: dossier('ecritures'), telephone: false,
    jouer: async (page, etat) => {
      const [telechargement] = await Promise.all([
        page.waitForEvent('download', { timeout: 20000 }),
        page.getByRole('button', { name: /^Exporter FEC 2026/ }).click(),
      ])
      const chemin = await telechargement.path()
      const texte = readFileSync(chemin, 'latin1')
      const lignes = texte.split(/\r?\n/).filter((l) => l.trim() !== '')
      // L'article A47 A-1 admet la tabulation ou la barre verticale comme séparateur : celui de l'en-tête vaut pour tout le fichier.
      const separateur = (lignes[0] ?? '').includes('\t') ? '\t' : '|'
      if ((lignes[0] ?? '').split(separateur).slice(0, 4).join(',') !== 'JournalCode,JournalLib,EcritureNum,EcritureDate') {
        throw new Error(`l’en-tête du FEC n’est pas celui de l’article A47 A-1 : « ${(lignes[0] ?? '').slice(0, 80)} »`)
      }
      for (const date of ['20261103', '20261110']) {
        if (!lignes.some((l) => l.split(separateur)[3] === date)) throw new Error(`le FEC ne porte aucune écriture du ${date}`)
      }
      etat.remarques.push(`FEC : ${lignes.length - 1} ligne(s), « ${telechargement.suggestedFilename()} »`)
      writeFileSync(`${SORTIE}fec.txt`, texte)
    },
  },
  {
    nom: 'cabinet/ecritures-piste-d-audit', chemin: dossier('ecritures'), telephone: false,
    jouer: async (page, etat) => {
      const [telechargement] = await Promise.all([
        page.waitForEvent('download', { timeout: 20000 }),
        page.getByRole('button', { name: 'Exporter la piste d\'audit 2026', exact: true }).click(),
      ])
      const texte = readFileSync(await telechargement.path(), 'utf8')
      if (!texte.startsWith('\ufeff')) throw new Error('la piste d’audit n’a pas son BOM UTF-8')
      if (!/03\/11\/2026|2026-11-03/.test(texte)) throw new Error('la piste d’audit ne cite pas le mouvement du 03/11/2026')
      etat.remarques.push(`piste d’audit : ${texte.split(/\r?\n/).length - 1} ligne(s), « ${telechargement.suggestedFilename()} »`)
    },
  },
  // CLÔTURE : le début d'activité (volet social), puis la 2035 de l'exercice, que les étapes d'avant ont fait bouger.
  {
    nom: 'cabinet/cloture-debut-d-activite', chemin: dossier('cloture'), ecrit: ['rpc enregistrer_parametres_des_cotisations'],
    jouer: async (page, etat) => {
      const champ = page.locator('#debut-activite-2026')
      await champ.scrollIntoViewIfNeeded()
      await champ.fill('2019-09-01')
      await doubleClic(page.getByRole('button', { name: 'Enregistrer les paramètres', exact: true }))
      await page.getByText('Enregistré.').first().waitFor({ timeout: 10000 })
      if (!etat.alertes.some((a) => /Début d’activité/.test(a))) throw new Error('l’enregistrement part sans confirmation qui nomme le début d’activité')
      if ((await champ.inputValue()) !== '2019-09-01') throw new Error(`le début d’activité relu n’est pas celui qui est parti (${await champ.inputValue()})`)
    },
  },
  {
    nom: 'cabinet/cloture-la-2035', chemin: dossier('cloture'),
    jouer: async (page, etat) => {
      const apres = await casesDeLa2035(page)
      const avant = etat.memo.cases
      const ecart = (c) => Math.round(((apres[c] ?? 0) - (avant[c] ?? 0)) * 100) / 100
      const attendus = { AA: 1830, BK: 410 }
      const faux = Object.entries(attendus).filter(([c, v]) => ecart(c) !== v)
      if (faux.length > 0) throw new Error(`la 2035 ne suit pas le parcours : ${faux.map(([c, v]) => `${c} a bougé de ${ecart(c)} € au lieu de ${v} €`).join(' ; ')}`)
      if (ecart('BJ') === 0) throw new Error('la case BJ (frais de véhicule) n’a pas suivi les kilomètres saisis')
      if (ecart('BR') <= 0) throw new Error(`le total des dépenses (BR) n’a pas suivi les dépenses rapprochées (${ecart('BR')} €)`)
      etat.remarques.push(`2035 : ${Object.keys(apres).filter((c) => ecart(c) !== 0).map((c) => `${c} ${ecart(c) > 0 ? '+' : ''}${ecart(c)}`).join(', ')}`)
    },
  },
  {
    nom: 'cabinet/cloture-formulaire-officiel', chemin: dossier('cloture'),
    jouer: async (page) => {
      const [telechargement] = await Promise.all([
        page.waitForEvent('download', { timeout: 30000 }),
        page.getByRole('button', { name: '⬇ Remplir le formulaire officiel', exact: true }).click(),
      ])
      const octets = readFileSync(await telechargement.path())
      if (octets.subarray(0, 5).toString('latin1') !== '%PDF-') throw new Error(`le formulaire téléchargé n’est pas un PDF (« ${telechargement.suggestedFilename()} »)`)
    },
  },
  {
    nom: 'cabinet/cloture-les-prealables', chemin: dossier('cloture'),
    jouer: async (page) => {
      const carte = page.locator('.card', { has: page.getByRole('heading', { name: 'Valider l’exercice 2026' }) }).first()
      await carte.scrollIntoViewIfNeeded()
      await carte.waitFor({ timeout: 10000 })
      // Les préalables se disent avant le clic ; l'exercice n'est pas validé au banc (hors du banc, à dessein).
      const texte = await carte.innerText()
      if (!/relevé|pièce|Justificatifs/i.test(texte)) throw new Error('la carte de la validation ne dit aucun préalable')
    },
  },
  // VUE D'ENSEMBLE : les compteurs suivent le parcours — un mois de relevé de plus, les pièces déposées validées.
  {
    nom: 'cabinet/vue-d-ensemble', chemin: dossier('checklist'),
    jouer: async (page, etat) => {
      const apres = await compteursDeLaVue(page)
      const avant = etat.memo.vue
      if (apres.releves !== avant.releves + 1) throw new Error(`« Relevés 2026 » dit ${apres.releves} mois couverts, ${avant.releves} avant l’import d’un mois`)
      if (apres.aValider !== avant.aValider) throw new Error(`« Pièces à valider » dit ${apres.aValider}, ${avant.aValider} avant le dépôt de deux pièces validées ensuite`)
      // La seconde pièce, validée sans catégorie par « Valider la sélection », se dit en erreur : elle ne compte nulle part.
      if (apres.sansCategorie !== avant.sansCategorie + 1) throw new Error(`« pièce(s) validée(s) sans catégorie » dit ${apres.sansCategorie}, ${avant.sansCategorie} avant la pièce validée sans catégorie`)
    },
  },
  // L'ESPACE DU PRATICIEN (un second contexte : le faux y repart de son état d'origine, sans ce que le cabinet a écrit ci-dessus).
  {
    nom: 'praticien/mes-pieces-depot', client: true, chemin: '#/mes-pieces', ecrit: ['invoke extract-piece', 'upload pieces', 'insert pieces'], servis: true,
    jouer: async (page) => {
      // « Ce qu'il reste à envoyer » compte les dépôts de l'année : celui-ci, daté de 2026, s'y ajoute.
      const deposes = async () => Number((await page.locator('.main').innerText()).match(/Factures et documents 2026\s*\n\s*(\d+) déposé/)?.[1] ?? NaN)
      await attendre(page, 'Factures et documents 2026')
      const avant = await deposes()
      await page.getByLabel('Choisir des fichiers').setInputFiles(PIECE_DU_PRATICIEN)
      // La ligne du dépôt dit ce que la lecture en a fait : une facture, que le cabinet traitera.
      await page.locator('tr', { hasText: PIECE_DU_PRATICIEN.name }).first().getByText('Facture — en attente de traitement').waitFor({ timeout: 15000 })
      const n = (await journal(page)).filter((e) => e === 'insert pieces').length
      if (n !== 1) throw new Error(`${n} pièce(s) insérée(s) pour un fichier déposé`)
      const apres = await deposes()
      if (apres !== avant + 1) throw new Error(`« Factures et documents 2026 » dit ${apres} dépôt(s), ${avant} avant ce dépôt`)
    },
  },
  {
    nom: 'praticien/mes-pieces-voir-le-depot', client: true, chemin: '#/mes-pieces', servis: true,
    jouer: async (page) => {
      // Le dépôt de l'étape d'avant, relu ; « Voir » ouvre son fichier dans un nouvel onglet (lib/apercu.ts).
      // L'ONGLET OUVERT SE JUGE À `window.open`, PAS À L'ÉVÉNEMENT « page » (02/12/2026) : l'aperçu du banc est une adresse
      // `data:`, que le Chromium du banc (révision 1243) refuse d'ouvrir au premier plan sans rien émettre — l'étape expirait
      // alors que l'écran avait bien ouvert le fichier. On relève l'appel et ce qu'il a rendu : une fenêtre, jamais `null`.
      // Depuis le 18/12/2026, l'onglet s'ouvre VIDE dans le geste (Safari iOS), l'adresse lui est donnée ensuite : `adresse` est vide.
      const ligne = page.locator('tr', { hasText: PIECE_DU_PRATICIEN.name }).first()
      await ligne.waitFor({ timeout: 10000 })
      await page.evaluate(() => {
        const ouvrir = window.open
        window.__ouverturesDuBanc = []
        window.open = (...args) => {
          const fenetre = ouvrir.apply(window, args)
          window.__ouverturesDuBanc.push({ adresse: String(args[0]).slice(0, 30), fenetre: fenetre !== null })
          return fenetre
        }
      })
      await ligne.getByRole('button', { name: `Voir le fichier ${PIECE_DU_PRATICIEN.name}`, exact: true }).click()
      await page.waitForFunction(() => window.__ouverturesDuBanc.length > 0, null, { timeout: 10000 })
      const ouvertures = await page.evaluate(() => window.__ouverturesDuBanc)
      if (ouvertures.length !== 1 || !ouvertures[0].fenetre) throw new Error(`« Voir » : ${JSON.stringify(ouvertures)}`)
    },
  },
  {
    nom: 'praticien/ma-banque', client: true, chemin: '#/ma-banque',
    jouer: async (page) => {
      await attendre(page, 'Ton compte')
      const texte = await page.locator('.main').innerText()
      const annonce = texte.match(/Sur 2026, (\d+) mouvements? sans justificatif/)
      if (!annonce) throw new Error('« Ma banque » ne dit pas combien de mouvements attendent une pièce')
      await page.locator('#banque-filtre').selectOption({ label: 'Ce qui attend une pièce' })
      const lignes = page.locator('.main tbody tr', { hasText: 'Sans justificatif' })
      await page.waitForTimeout(500)
      const n = await lignes.count()
      if (n !== Number(annonce[1])) throw new Error(`le filtre « Ce qui attend une pièce » montre ${n} mouvement(s), l’annonce en dit ${annonce[1]}`)
    },
  },
]

// Les montants des cases de la 2035 (Clôture), lus dans le tableau des cases : { AA: 2813.4, … }.
async function casesDeLa2035(page) {
  await page.locator('.main').getByText('Recettes encaissées y compris les remboursements de frais').first().waitFor({ timeout: 15000 })
  return page.evaluate(() => {
    const cases = {}
    for (const tr of document.querySelectorAll('.main tr')) {
      const cellules = [...tr.querySelectorAll('td')].map((td) => td.innerText.trim())
      if (cellules.length < 4 || !/^[A-Z]{2}$/.test(cellules[0])) continue
      const montant = cellules[cellules.length - 1].replace(/[\s  €]/g, '').replace(',', '.')
      if (/^-?[\d.]+$/.test(montant.replace('−', '-'))) cases[cellules[0]] = Number(montant.replace('−', '-'))
    }
    return cases
  })
}
// Les compteurs de la Vue d'ensemble : les mois couverts de « Relevés 2026 », et « Pièces à valider ».
async function compteursDeLaVue(page) {
  await page.locator('.main').getByText('Pièces à valider').first().waitFor({ timeout: 15000 })
  const texte = await page.locator('.main').innerText()
  const releves = texte.match(/Relevés 2026\s*\n\s*(\d+)\s*\/\s*\d+/)
  const aValider = texte.match(/Pièces à valider\s*\n\s*(\d+)/)
  if (!releves || !aValider) throw new Error('les compteurs de la Vue d’ensemble ne se lisent pas')
  const sansCategorie = texte.match(/(\d+) pièces? validées? sans catégorie/)
  return { releves: Number(releves[1]), aValider: Number(aValider[1]), sansCategorie: sansCategorie ? Number(sansCategorie[1]) : 0 }
}

// Les messages techniques qui ne doivent jamais parvenir à l'écran (ceux de gestes.mjs) ; un montant à l'anglaise, en euros ou dans
// une autre devise (« 108.00 USD ») ; une date telle que la base la rend (« 2026-11-19 »), que tout écran dit « 19/11/2026 ».
const BRUT = /maquette|permission denied|violates|duplicate key|\[object Object\]|\bundefined\b|\bNaN\b|TypeError|ReferenceError|Cannot read prop|PGRST\d|42501|23514|P0001|\d\.\d{2}\s?(?:€|[A-Z]{3}\b)|(?<![\w-])\d{4}-\d{2}-\d{2}(?![\w-])/

const RACINE_NAVIGATEURS = '/opt/pw-browsers'
const revision = existsSync(RACINE_NAVIGATEURS)
  ? readdirSync(RACINE_NAVIGATEURS).filter((d) => /^chromium-\d+$/.test(d)).sort().pop()
  : undefined
const executable = process.env.CHROMIUM ?? (revision
  ? ['chrome-linux', 'chrome-linux64'].map((d) => `${RACINE_NAVIGATEURS}/${revision}/${d}/chrome`).find((f) => existsSync(f))
  : undefined)
// Le mandataire de l'environnement n'est JAMAIS donné au navigateur (voir l'en-tête de vitrine.mjs).
const navigateur = await chromium.launch({ executablePath: executable })

const arret = process.env.PARCOURS ?? ''
const jouees = []
for (const e of ETAPES) {
  if (telephone && e.telephone === false) continue
  jouees.push(e)
  if (arret && e.nom.includes(arret)) break
}

// UN CONTEXTE PAR ESPACE : celui du cabinet, puis celui du praticien (ses leviers) ; chacun garde ses écritures d'une étape à l'autre.
const espaces = new Map()
async function pageDe(espace) {
  if (espaces.has(espace.nom)) return espaces.get(espace.nom)
  const contexte = await navigateur.newContext({ viewport: { width: largeur, height: telephone ? 844 : 900 }, acceptDownloads: true })
  // Le script d'amorce tourne aussi dans les cadres de l'aperçu d'un fichier (une adresse `data:`), où `localStorage` lève : il s'y tait.
  await contexte.addInitScript((leviers) => {
    try {
      localStorage.setItem('banc-ecritures', '1')
      for (const [cle, valeur] of Object.entries(leviers)) localStorage.setItem(cle, valeur)
    } catch { /* un cadre sans stockage */ }
  }, espace.leviers)
  const page = await contexte.newPage()
  // Les pièces et le relevé du parcours sont de novembre 2026. Depuis JANV-Q1 (19/12/2026) un dossier s'ouvre sur l'exercice que le
  // cabinet clôt encore, le précédent tant qu'il n'est ni clos ni validé : à la date du jour (décembre 2026) c'est 2025, et la Vue
  // d'ensemble comptait « Relevés 2025 ». Le parcours se joue donc en janvier 2027, quand 2026 est l'exercice qu'on clôt (`PARCOURS_DATE`
  // en change, comme pour parcoursDuCabinet.mjs).
  // Le praticien garde la date du jour : en janvier, « Mes pièces » compte l'exercice qui s'ouvre (JANV-Q4), le parcours en attend un autre.
  if (espace.nom === 'cabinet') await page.clock.setFixedTime(new Date(process.env.PARCOURS_DATE ?? '2027-01-15T10:00:00+01:00'))
  const etat = { page, contexte, fautes: [], remarques: [], alertes: [], premiereVisite: true, memo: {} }
  page.on('console', (m) => {
    if (m.type() === 'error' || (m.type() === 'warning' && /React|Warning:/.test(m.text()))) etat.fautes.push(`console (${m.type()}) : ${m.text().split('\n')[0].slice(0, 200)}`)
    if (m.type() === 'warning' && m.text().startsWith('[banc]')) etat.remarques.push(m.text().slice(0, 200))
  })
  page.on('pageerror', (e) => etat.fautes.push(`exception de la page : ${String(e?.message ?? e).split('\n')[0].slice(0, 200)}`))
  page.on('dialog', (d) => {
    etat.alertes.push(d.message())
    d.accept(d.type() === 'prompt' ? d.defaultValue() : undefined).catch(() => {})
  })
  espaces.set(espace.nom, etat)
  return etat
}
const CABINET = { nom: 'cabinet', leviers: {} }
// Le praticien du cabinet infirmier (d1), avec « Caisse », « Ventes » et « Banque » (la passe `client-caisse` de debordements.mjs).
const PRATICIEN = { nom: 'praticien', leviers: { 'banc-client': '1', 'banc-client-caisse': '1', 'jd-precompta-dossier-actif': 'd1' } }

let fautesTotales = 0
let remarquesTotales = 0
let numero = 0
for (const etape of jouees) {
  numero += 1
  const etat = await pageDe(etape.client ? PRATICIEN : CABINET)
  const { page } = etat
  etat.fautes = []
  etat.remarques = []
  etat.alertes = []
  const avant = { journal: (await page.evaluate(() => window.__ecrituresDuBanc?.length ?? 0).catch(() => 0)), nonServis: await page.evaluate(() => window.__nonServisDuBanc?.length ?? 0).catch(() => 0) }
  if (etape.chemin) {
    await aller(page, etape.chemin)
    if (etat.premiereVisite) { await page.waitForTimeout(1500); etat.premiereVisite = false }
  }
  try {
    await etape.jouer(page, etat)
  } catch (e) {
    const lignes = String(e?.message ?? e).split('\n')
    const attente = lignes.find((l) => /waiting for|locator\(/.test(l) && l !== lignes[0])
    etat.fautes.push(`l’étape n’a pas abouti : ${lignes[0].slice(0, 220)}${attente ? ` — ${attente.trim().slice(0, 200)}` : ''}`)
  }
  await page.waitForTimeout(1200)
  for (const a of etat.alertes) if (BRUT.test(a)) etat.fautes.push(`message brut dans une alerte : « ${a.replace(/\s+/g, ' ').slice(0, 200)} »`)
  const releve = await page.evaluate(({ brut, depuis }) => {
    const re = new RegExp(brut)
    const texte = document.querySelector('.main')?.innerText ?? document.body.innerText
    const bruts = texte.split('\n').filter((l) => re.test(l)).map((l) => l.trim().slice(0, 160))
    const bloques = [...document.querySelectorAll('button:disabled')].map((b) => (b.innerText || '').trim()).filter((t) => /…$/.test(t))
    const voiles = [...document.querySelectorAll('body *')].filter((e) => {
      if (getComputedStyle(e).position !== 'fixed' || !e.querySelector('.card')) return false
      const r = e.getBoundingClientRect()
      return r.width >= innerWidth * 0.9 && r.height >= innerHeight * 0.9
    })
    const fenetres = new Set([...document.querySelectorAll('[aria-modal="true"]'), ...voiles.filter((v) => !v.querySelector('[aria-modal="true"]'))]).size
    const journal = (window.__ecrituresDuBanc ?? []).slice(depuis.journal).map((e) => ({ ...e }))
    const nonServis = (window.__nonServisDuBanc ?? []).slice(depuis.nonServis)
    const focus = document.activeElement === document.body
    return { bruts, bloques, fenetres, journal, nonServis, focus }
  }, { brut: BRUT.source, depuis: avant })
  for (const b of releve.bruts) etat.fautes.push(`message brut à l’écran : « ${b} »`)
  for (const b of releve.bloques) etat.fautes.push(`verrou qui ne se relâche pas : le bouton « ${b} » reste désactivé`)
  if (releve.fenetres > 0 && !etape.fenetreGardee) etat.fautes.push(`${releve.fenetres} fenêtre(s) superposée(s) restée(s) ouverte(s) après l’étape`)
  const parties = releve.journal.map((e) => `${e.genre}${e.table ? ` ${e.table}` : ''}`)
  for (const attendue of etape.ecrit ?? []) {
    if (!parties.includes(attendue)) etat.fautes.push(`l’écriture « ${attendue} » n’est pas partie (journal : ${parties.join(', ') || 'vide'})`)
  }
  for (const e of releve.journal) if (e.filtresNonTenus.length > 0) etat.remarques.push(`${e.genre} sur ${e.table} : filtre(s) non tenu(s) — ${e.filtresNonTenus.join(', ')}`)
  const nonServis = [...new Set(releve.nonServis)]
  if (nonServis.length > 0) {
    const phrase = `appel(s) que le banc ne sert pas : ${nonServis.join(', ')}`
    if (etape.servis) etat.fautes.push(phrase)
    else etat.remarques.push(phrase)
  }
  if (releve.focus) etat.remarques.push('le focus est rendu au document après l’étape')
  etat.fautes.push(...await mesurerLesDebordements(page, null, false))
  etat.fautes.push(...(await mesurerLesBoutons(page, null)).fautes)
  // La capture de l'écran d'après, et son texte (le panneau central), pour relire une étape sans la rejouer.
  const fichier = `${SORTIE}${String(numero).padStart(2, '0')}-${etape.nom.replace(/\//g, '-')}`
  await page.screenshot({ path: `${fichier}.png` })
  writeFileSync(`${fichier}.txt`, await page.locator('.main').innerText().catch(() => ''))
  console.log(`${String(numero).padStart(2, '0')} ${etape.nom} : ${etat.fautes.length === 0 ? 'joué, rien à redire' : `${etat.fautes.length} faute(s)`}`
    + `${parties.length ? `\n   écritures : ${parties.join(', ')}` : ''}`
    + `${etat.alertes.length ? `\n   alertes : ${etat.alertes.map((a) => `« ${a.replace(/\s+/g, ' ').slice(0, 160)} »`).join(' ; ')}` : ''}`
    + etat.fautes.map((f) => `\n   FAUTE ${f}`).join('') + etat.remarques.map((r) => `\n   remarque : ${r}`).join(''))
  fautesTotales += etat.fautes.length
  remarquesTotales += etat.remarques.length
}
await navigateur.close()
console.log(`\n${jouees.length} étape(s) jouée(s) à ${largeur} px : ${fautesTotales} faute(s), ${remarquesTotales} remarque(s).`)
process.exitCode = fautesTotales > 0 ? 1 : 0
