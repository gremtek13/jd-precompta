// LA DÉMONSTRATION DE JANVIER 2027, JOUÉE À L'ÉCRAN (02/12/2026) — outils/demonstration/DEROULE.md étape par étape, dans un vrai
// navigateur, sur le dossier « Démonstration » tel que `demonstration.sql` l'écrit (2025 validé, 2026 tenu jusqu'au 30 novembre) :
// le levier `banc-demonstration` du faux Supabase sert ses lignes, lues sur une réplique où le script est collé
// (outils/demonstration/versLeBanc.mjs, puis outils/captures/demonstrationDuBanc.ts). La date de la page est figée au jour de la
// séance (`DATE_DEMO`, le 14/01/2027 à 10 h par défaut ; seule l'heure est figée, les minuteries tournent).
//
//   node outils/demonstration/versLeBanc.mjs "postgresql://…"     # une fois : les lignes du dossier, hors du dépôt
//   BANC_PORT=5207 npx vite --config outils/captures/vite.config.ts
//   BANC_PORT=5207 node outils/captures/demonstration.mjs [largeur] [--sortie=<dossier>]   # 1440 par défaut ; 390 : le téléphone
//   DATE_DEMO=2027-01-20T10:00:00+01:00 node outils/captures/demonstration.mjs …             # une autre séance de janvier ; avant le 29/12/2026, le
//                                                                                           # relevé de décembre porte des opérations « à venir » : ne boucle pas
//
// Comme parcours.mjs : une seule page par espace, sous `banc-ecritures` (les gestes s'appliquent aux lignes servies le temps de la
// page) ; chaque étape porte le numéro et le titre de DEROULE.md. Après chaque étape, se relèvent et se comptent : l'attente de
// l'étape (une faute si elle expire), toute erreur de la page, un message brut, un bandeau de lecture partielle ou d'échec, un
// verrou qui ne se relâche pas, les débordements et les boutons recouverts (mesures.mjs). La capture et le texte du panneau central
// vont dans le dossier de sortie (par défaut outils/captures/sorties/demonstration/<largeur>/, hors du dépôt).
//
// La lecture des six PDF est fictive (levier `banc-lectures-demonstration`, posé ici : tiers, date et montants écrits en dur dans le
// faux d'après leur contenu, fichiers reconnus à leur empreinte) ; elle ne prouve pas Textract.
// Ce que le banc ne joue pas : la clôture d'une demande (« Clore », 5.3), le refus et le remboursement d'une note de frais (5.4).
// Depuis le 17/12/2026 : la demande ouverte (5.1), l'écriture libre du blanchissage (6.5), la Révision (6.7) et les trois fonctions
// de 6.8 (la remise, la part non déductible, la sortie d'un bien) ; le PDF de la 2035 de 2026 ; la publication de la 2035 de 2025 (le
// faux dépose le fichier au seau `documents-cabinet`, sous `banc-ecritures`) ; le passage d'un espace à l'autre : les deux pages ne
// partagent rien, le script porte d'une à l'autre les lignes qu'une base partagée montrerait (`window.__tableDuBanc`,
// `window.__ajoutsAuBanc`, fauxSupabase.ts) — l'accès du praticien au cabinet, le document et la demande au praticien, son ouverture
// au cabinet. Puis 5.3 et 5.4 : la réponse du praticien à la demande (son fichier déposé et joint) et ce que le cabinet en lit, la note de
// frais saisie, soumise au téléphone, approuvée au cabinet, par le même passage et les fonctions `repondre_a_la_demande`,
// `enregistrer_note_de_frais`, `soumettre_note_de_frais` et `approuver_note_de_frais` du faux (l'effet seul).
import { chromium } from 'playwright-core'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { BASE_DU_BANC } from './ecrituresLibres.mjs'
import { mesurerLesBoutons, mesurerLesDebordements } from './mesures.mjs'
import { gesteDeLigne } from './menuDeLigne.mjs'

const args = process.argv.slice(2)
const largeur = Number(args.find((a) => /^\d+$/.test(a)) ?? 1440)
const telephone = largeur <= 720
// `--echelle=2` : les captures à la densité d'un écran Retina (deviceScaleFactor), pour les montrer hors du banc.
const echelle = Number(args.find((a) => a.startsWith('--echelle='))?.slice(10) ?? 1)
const SORTIE = `${args.find((a) => a.startsWith('--sortie='))?.slice(9) ?? new URL('./sorties/demonstration/', import.meta.url).pathname}/${largeur}/`
rmSync(SORTIE, { recursive: true, force: true })
mkdirSync(SORTIE, { recursive: true })
const DATE_DEMO = process.env.DATE_DEMO ?? '2027-01-14T10:00:00+01:00'
const FICHIERS = new URL('../demonstration/fichiers/', import.meta.url).pathname
const fichier = (nom, mimeType) => ({ name: nom, mimeType, buffer: readFileSync(`${FICHIERS}${nom}`) })

const D = 'de300000-0000-4000-8000-000000003025'
// UNE PIÈCE FICTIVE EN PDF (copie de parcours.mjs) : ses lignes balisées « BANC-… » sont la seule chose que la lecture fictive du banc lit
// (`lectureFictiveDuBanc`, fauxSupabase.ts), les décalages de la table des renvois comptés pour que pdf.js l'ouvre comme un vrai PDF.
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
const PIECE_DE_LA_REPONSE = { name: 'releve-de-decembre-fictif.pdf', mimeType: 'application/pdf', buffer: pieceFictiveEnPdf({ tiers: 'Banque Fictive du Port', date: '2026-12-31', ttc: '12.00' }) }
// Porte d'une page à l'autre les lignes d'une table que la cible n'a pas encore (les identifiants déjà là ne bougent pas).
async function porterLesNouvelles(source, cible, table) {
  const deja = new Set((await cible.evaluate((t) => window.__tableDuBanc(t), table)).map((l) => l.id))
  const lignes = (await source.evaluate((t) => window.__tableDuBanc(t), table)).filter((l) => !deja.has(l.id))
  await cible.evaluate(([t, l]) => window.__ajoutsAuBanc(t, l), [table, lignes])
}
// LA DATE DU SOLDE D'OUVERTURE À L'IMPORT (REL-BQ1-Q3 et Q6 (A), la 55 en production le 18/12/2026, 326) : les deux relevés de la
// séance s'enchaînent sur celui qui les précède (novembre, puis décembre) ; l'import ne pose donc pas la question, et garde le
// matin du jour d'ouverture avec le contrôle. Une question affichée, une convention autre, ou la carte « … ne tient plus depuis son
// import » sont des fautes : en séance, le cabinet n'aurait rien à répondre.
const QUESTION_DE_LA_CONVENTION = /Le solde d’ouverture de ce relevé, au/
// Les six débits de décembre et la pièce que chacun propose (1.5) : le libellé du relevé, le tiers que la lecture cite.
const PIECES_DE_LA_SEANCE = [
  ['CB MEDIFOURNI FICTIF', 'Médifourni Fictif'], ['CB PAPETERIE DES TILLEULS FICTIVE', 'Papeterie des Tilleuls Fictive'],
  ['CB HYGIENE PLUS DEMO', 'Hygiène Plus Démo'], ['CB ORTHOMAT FICTIF', 'Orthomat Fictif'],
  ['CB INFORMATIQUE FICTIVE', 'Informatique Fictive'], ['CB ENERGIE IMAGINAIRE', 'Énergie Imaginaire'],
]
async function conventionGardee(page, nomDuFichier) {
  const controles = await page.evaluate(() => window.__tableDuBanc('controles_releves_bancaires'))
  const garde = controles.filter((c) => c.source_fichier === nomDuFichier)
  if (garde.length !== 1 || garde[0].convention_du_solde !== 'matin') {
    throw new Error(`le contrôle de ${nomDuFichier} ne garde pas « matin » : ${JSON.stringify(garde.map((c) => c.convention_du_solde ?? null))}`)
  }
  if (await page.locator('.main').getByText(/ne tien(t|nent) plus depuis (son|leur) import/).count() > 0) {
    throw new Error(`après ${nomDuFichier}, la Banque dit un relevé qui ne tient plus`)
  }
}
const dossier = (onglet) => `#/dossiers/${D}/${onglet}`
const aller = async (page, chemin) => {
  await page.goto(`${BASE_DU_BANC}${chemin}`)
  await page.waitForTimeout(1500)
}
// Le cadre d'un écran (une carte, un widget, une fenêtre) qui porte ce titre, le plus intérieur : sa capture seule (`cadre`).
const cadreTitre = (page, titre) => page.locator('.main section, .main .card', { has: page.getByText(titre, { exact: true }) }).last()
const doubleClic = (bouton) => bouton.evaluate((b) => { b.click(); b.click() })
const attendre = (page, texte, timeout = 15000) => page.locator('.main').getByText(texte).first().waitFor({ timeout })
async function exercice(page, annee) {
  const onglet = page.getByRole('tab', { name: String(annee), exact: true }).first()
  await onglet.waitFor({ timeout: 10000 })
  await onglet.click()
  await page.waitForTimeout(1500)
}
// L'exercice sur lequel un onglet s'ouvre D'EMBLÉE (JANV-Q1, 19/12/2026) : en janvier, 2026 tant qu'il n'est ni clôturé ni validé, jamais
// 2027 — le déroulé (partie 0) dit qu'il n'y a rien à choisir ; une page qui s'ouvre sur 2027 est une faute, avant le clic de `exercice`.
async function exerciceOuvertDEmblee(page, annee) {
  const onglet = page.getByRole('tab', { name: String(annee), exact: true }).first()
  await onglet.waitFor({ timeout: 10000 })
  await page.waitForTimeout(1500)
  if ((await onglet.getAttribute('aria-selected')) !== 'true') throw new Error(`l’onglet ne s’ouvre pas d’emblée sur ${annee}, ce que le déroulé annonce`)
}
async function fermerLePanneau(page) {
  const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true }).first()
  if (await fermer.isVisible().catch(() => false)) await fermer.click()
}
async function ouvrirLeMouvement(page, libelle) {
  await page.locator('tr.clickable', { hasText: libelle }).first().click()
  const fiche = page.locator('.fiche-mouvement').first()
  await fiche.getByText(libelle).first().waitFor({ timeout: 10000 })
  return fiche
}
// Un montant de l'écran, lu en nombre : « 58 850,05 € » → 58850.05.
const nombre = (texte) => Number(texte.replace(/[\s  €]/g, '').replace('−', '-').replace(',', '.'))
async function caseDeLa2035(page, code) {
  const ligne = page.locator('.main tr', { has: page.locator('td', { hasText: new RegExp(`^${code}$`) }) }).first()
  await ligne.waitFor({ timeout: 15000 })
  const cellules = await ligne.locator('td').allInnerTexts()
  return nombre(cellules[cellules.length - 1])
}
async function soldeDeLaBalance(page, compte) {
  const ligne = page.locator('.main tr', { has: page.locator('td', { hasText: new RegExp(`^${compte}$`) }) }).first()
  await ligne.waitFor({ timeout: 15000 })
  const cellules = await ligne.locator('td').allInnerTexts()
  return nombre(cellules[cellules.length - 1].replace(/ (débiteur|créditeur)$/, ''))
}
// LES CHIFFRES DU DÉROULÉ (DEMO8, 02/12/2026) : ce que src/lib/derouleDeLaDemonstration.test.ts ne recalcule pas sans la base (la
// tuile des anomalies, l'estimation des cotisations de 2026, l'alerte du chiffre d'affaires, l'encart de la facture électronique…)
// se lit ICI dans le texte de outils/demonstration/DEROULE.md, jamais recopié, et se confronte à l'écran : un déroulé qui
// annoncerait un chiffre que l'application ne montre plus fait une faute du banc.
const DEROULE = readFileSync(new URL('../demonstration/DEROULE.md', import.meta.url), 'utf8').replaceAll('’', "'")
const NOMBRES = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10 }
/** Ce que le déroulé dit, par une expression dont chaque espace vaut tout blanc ; ses groupes, leurs blancs ramenés à une espace. */
function ditLeDeroule(re) {
  const m = new RegExp(re.source.replaceAll('’', "'").replaceAll(' ', String.raw`\s+`), re.flags).exec(DEROULE)
  if (!m) throw new Error(`DEROULE.md ne dit plus ce que le banc cherche : ${re}`)
  return m.map((g) => g?.replace(/\s+/g, ' '))
}
const enChiffre = (t) => (/^\d+$/.test(t) ? Number(t) : NOMBRES[t.toLowerCase()])
/** Le texte d'un écran, ses espaces insécables et ses apostrophes ramenées à la forme du déroulé. */
const aplatir = (t) => t.replace(/[\s  ]+/g, ' ').replaceAll('’', "'")
/** Un montant du déroulé (« 3 803 ») en expression tolérante aux blancs de l'écran. */
const montantLu = (t) => t.trim().split(' ').join(String.raw`\s?`)

function egal(nom, a, b) {
  if (Math.abs(a - b) > 0.005) throw new Error(`${nom} : ${a} à un écran, ${b} à l'autre`)
}

const ETAPES = [
  // ── 0 et 1. Précomptabilité ───────────────────────────────────────────────────────────────────────────────────────
  {
    nom: '1.1-tableau-de-bord', chemin: '#/dossiers',
    jouer: async (page) => { await page.locator('.main').getByText('Démonstration').first().waitFor({ timeout: 15000 }) },
  },
  {
    nom: '1.2-vue-d-ensemble', chemin: dossier('checklist'),
    jouer: async (page, etat) => {
      await attendre(page, 'Pièces à valider')
      const texte = await page.locator('.main').innerText()
      etat.memo.vue = texte
      if (!/lignes? bancaires? non rapprochées?/.test(texte)) throw new Error('la Vue d’ensemble ne dit pas les mouvements à rapprocher')
      // Les tuiles et le travail à effectuer, contre les chiffres que le déroulé annonce (1.2).
      const tuile = async (libelle) => aplatir(await page.locator('.kpi', { has: page.locator('.kpi-libelle', { hasText: libelle }) }).first().locator('.kpi-valeur').innerText()).trim()
      const [, aValider] = ditLeDeroule(/les tuiles \((\S+) pièces à valider/)
      const [, anomalies] = ditLeDeroule(/la trésorerie du brouillon, (\S+) anomalies\)/)
      const [, nonRapprochees] = ditLeDeroule(/les (\S+) lignes bancaires non rapprochées/)
      for (const [libelle, annonce] of [['Pièces à valider', aValider], ['Anomalies', anomalies]]) {
        const vue = await tuile(libelle)
        if (Number(vue) !== enChiffre(annonce)) throw new Error(`la tuile « ${libelle} » dit ${vue}, le déroulé « ${annonce} »`)
      }
      const vu = aplatir(texte).match(/(\d+) lignes? bancaires? non rapprochées?/)?.[1]
      if (Number(vu) !== enChiffre(nonRapprochees)) throw new Error(`la Vue d’ensemble dit ${vu} lignes non rapprochées, le déroulé « ${nonRapprochees} »`)
      if (!/même achat entré deux fois/.test(texte)) throw new Error('la Vue d’ensemble ne dit pas le doublon probable')
    },
  },
  {
    nom: '1.3-banque-associer-la-piece-proposee', chemin: dossier('banque'), ecritQuelqueChose: true,
    jouer: async (page) => {
      if (DATE_DEMO >= '2027-01-01') await exerciceOuvertDEmblee(page, 2026)
      await exercice(page, 2026)
      const fiche = await ouvrirLeMouvement(page, 'CB PHARMADEMO 15')
      await fiche.getByText('Pharmadémo').first().waitFor({ timeout: 10000 })
      // DEMO2-Q6 (A) : la pièce proposée vient AVANT la contre-passation d'un encaissement, et se voit sans faire défiler.
      const proposee = fiche.getByRole('heading', { name: 'Pièce proposée', exact: true })
      await proposee.waitFor({ timeout: 10000 })
      const contrePasser = fiche.getByRole('heading', { name: 'Contre-passer l’encaissement d’une facture', exact: true })
      if (await contrePasser.count() > 0) {
        const [hautProposee, hautContre] = await Promise.all([proposee.boundingBox(), contrePasser.first().boundingBox()])
        if (!hautProposee || !hautContre || hautProposee.y > hautContre.y) throw new Error('la contre-passation vient avant la pièce proposée')
      }
      if (!telephone) {
        const corps = await fiche.locator('.fiche-mouvement-corps').first().boundingBox()
        const titre = await proposee.boundingBox()
        if (!corps || !titre || titre.y + titre.height > corps.y + corps.height) throw new Error('la pièce proposée est hors de l’écran, sous le pli')
      }
      await page.screenshot({ path: `${SORTIE}1.3-fiche-proposee.png` })
      writeFileSync(`${SORTIE}1.3-fiche-proposee.txt`, await fiche.innerText())
      // « Associer cette pièce » vit au pied du panneau, hors de la fiche ; l'« Associer » de la fiche est celui du choix à la main.
      await doubleClic(page.getByRole('button', { name: 'Associer cette pièce', exact: true }))
      await fiche.locator('.badge', { hasText: /^Rapproché$/ }).first().waitFor({ timeout: 10000 })
      await fermerLePanneau(page)
    },
  },
  {
    nom: '1.4-banque-import-de-decembre', chemin: dossier('banque'), ecrit: ['insert lignes_bancaires'],
    jouer: async (page, etat) => {
      const carte = page.locator('.card', { hasText: 'Importer un relevé bancaire' }).first()
      await carte.locator('input[type=file]').first().setInputFiles(fichier('releve-2026-12.csv', 'text/csv'))
      await carte.getByText('Ce que l’import lira').waitFor({ timeout: 10000 })
      await carte.getByText('CB MEDIFOURNI FICTIF').first().waitFor({ timeout: 10000 })
      await page.screenshot({ path: `${SORTIE}1.4-apercu.png` })
      writeFileSync(`${SORTIE}1.4-apercu.txt`, await carte.innerText())
      if (QUESTION_DE_LA_CONVENTION.test(await carte.innerText())) throw new Error('l’import de décembre demande la date du solde d’ouverture')
      await doubleClic(carte.getByRole('button', { name: /^(?:Importer \d+ lignes?|Aucune ligne à importer)$/ }))
      await page.waitForTimeout(2500)
      if (etat.alertes.some((a) => /ne boucle pas/.test(a))) throw new Error(`le relevé de décembre ne boucle pas : ${etat.alertes.join(' | ')}`)
      await conventionGardee(page, 'releve-2026-12.csv')
    },
  },
  {
    nom: '1.5-justificatifs-depot-des-six-factures', chemin: dossier('pieces'), ecrit: ['insert pieces'],
    jouer: async (page) => {
      await page.getByRole('button', { name: '+ Ajouter des documents', exact: true }).click()
      const fenetre = page.locator('.card', { has: page.getByRole('heading', { name: 'Ajouter des documents' }) }).first()
      // Les six factures seules : le bordereau de télétransmission (DEMO5) s'importe en 2.3, un dépôt le refuserait (BOR6).
      const pdf = readdirSync(FICHIERS).filter((f) => /^facture-.*\.pdf$/.test(f)).map((f) => fichier(f, 'application/pdf'))
      await fenetre.locator('input[type=file]').setInputFiles(pdf)
      await doubleClic(fenetre.getByRole('button', { name: `Importer ${pdf.length} fichier${pdf.length > 1 ? "s" : ""}`, exact: true }))
      await fenetre.getByText(new RegExp(`${pdf.length} importés?\\b`)).waitFor({ timeout: 30000 })
      await page.screenshot({ path: `${SORTIE}1.5-depot.png` })
      writeFileSync(`${SORTIE}1.5-depot.txt`, await fenetre.innerText())
      await fenetre.getByRole('button', { name: 'Fermer', exact: true }).click()
    },
  },
  {
    // La suite de 1.5 (18/12/2026) : les six pièces de décembre reçoivent leur catégorie (« Catégoriser par fournisseur », celle des
    // achats du dossier), puis « Valider la sélection » ; la confirmation nomme ce qui part. Sans elle, « Générer » (1.7) ne les
    // compterait pas, et la Clôture de 2026 (3.3) dirait d'autres chiffres que ceux de la séance.
    nom: '1.5-justificatifs-valider-la-selection', chemin: dossier('pieces'), ecrit: ['update pieces'],
    jouer: async (page, etat) => {
      await exercice(page, 2026)
      await page.getByRole('button', { name: /^Catégoriser par fournisseur \(\d+\)$/ }).click()
      const fenetre = page.getByRole('dialog', { name: 'Catégoriser par fournisseur' })
      await fenetre.locator('tbody tr').first().waitFor({ timeout: 10000 })
      for (const choix of await fenetre.locator('tbody select').all()) {
        if ((await choix.inputValue()) === '') await choix.selectOption({ label: 'Achats fournisseurs' })
      }
      writeFileSync(`${SORTIE}1.5-categoriser.txt`, await fenetre.innerText())
      await doubleClic(fenetre.getByRole('button', { name: /^Catégoriser \d+ pièces?$/ }))
      await fenetre.waitFor({ state: 'detached', timeout: 15000 })
      await page.getByRole('button', { name: 'À valider', exact: true }).first().click()
      for (const tiers of PIECES_DE_LA_SEANCE.map(([, t]) => t)) {
        const ligne = page.locator('tr', { hasText: tiers }).filter({ hasText: '/12/2026' }).first()
        await ligne.waitFor({ timeout: 10000 })
        await ligne.locator('input[type=checkbox]').check()
      }
      const valider = page.getByRole('button', { name: `Valider la sélection (${PIECES_DE_LA_SEANCE.length})`, exact: true })
      await doubleClic(valider)
      await page.waitForTimeout(2500)
      writeFileSync(`${SORTIE}1.5-validation.txt`, etat.alertes.join('\n---\n'))
      if (etat.alertes.some((a) => /sans catégorie/i.test(a))) throw new Error(`la confirmation nomme une pièce sans catégorie : ${etat.alertes.join(' | ')}`)
    },
  },
  {
    // Puis Banque : chaque débit de décembre propose sa pièce, « Associer cette pièce » (DEMO2-Q4 (A) : une pièce validée ne s'écrit
    // qu'une fois payée).
    nom: '1.5-banque-associer-les-six-pieces', chemin: dossier('banque'), ecritQuelqueChose: true,
    jouer: async (page) => {
      await exercice(page, 2026)
      for (const [libelle, tiers] of PIECES_DE_LA_SEANCE) {
        const fiche = await ouvrirLeMouvement(page, libelle)
        await fiche.getByText('Pièce proposée').first().waitFor({ timeout: 10000 })
        if (!(await fiche.innerText()).includes(tiers)) throw new Error(`le débit « ${libelle} » ne propose pas la pièce de ${tiers}`)
        await doubleClic(page.getByRole('button', { name: 'Associer cette pièce', exact: true }))
        await page.waitForTimeout(1500)
        await fermerLePanneau(page)
        await page.waitForTimeout(500)
      }
      // L'acompte de l'Urssaf de décembre, saisi dans Cotisations (relecture du 19/12/2026) : le prélèvement du 07/12 le propose,
      // « Associer cette échéance » ; sans ce geste, la Clôture de 2026 le compterait à son échéance et le dirait.
      await page.locator('tr.clickable', { hasText: 'PRLV URSSAF' }).filter({ hasText: '07/12/2026' }).first().click()
      const urssaf = page.locator('.fiche-mouvement').first()
      await urssaf.getByText('Échéance proposée').first().waitFor({ timeout: 10000 })
      if (!/05\/12\/2026/.test(await urssaf.innerText())) throw new Error('le prélèvement de l’Urssaf du 07/12 ne propose pas l’échéance du 05/12/2026')
      writeFileSync(`${SORTIE}1.5-fiche-urssaf-de-decembre.txt`, await urssaf.innerText())
      await doubleClic(page.getByRole('button', { name: 'Associer cette échéance', exact: true }))
      await urssaf.locator('.badge', { hasText: /^Rapproché$/ }).first().waitFor({ timeout: 10000 })
      await fermerLePanneau(page)
    },
  },
  {
    nom: '1.6-justificatifs-a-valider-et-doublon', chemin: dossier('pieces'),
    jouer: async (page) => {
      await exercice(page, 2026)
      await page.getByRole('button', { name: /^Doublons probables/ }).first().click()
      await page.locator('tr', { hasText: 'Hygiène Plus Démo' }).first().waitFor({ timeout: 10000 })
    },
  },
  {
    nom: '1.6-caisse', chemin: dossier('caisse'),
    jouer: async (page) => { await exercice(page, 2026); await attendre(page, 'Solde de la caisse') },
  },
  {
    // La pièce de Pharmadémo, validée, n'a pas d'écriture : associée en 1.3, elle se génère payée, avec les six de décembre,
    // validées et associées en 1.5 — sept pièces. (Avant son paiement, « Générer » n'écrirait pas une pièce : elle attendrait son
    // paiement, DEMO2-Q4 (A).)
    nom: '1.7-ecritures-2026-generer', chemin: dossier('ecritures'), ecritQuelqueChose: true,
    jouer: async (page, etat) => {
      await exercice(page, 2026)
      await attendre(page, /lignes? proposées?/)
      // DEMO2-Q7 (A) : la section « Ventes facturées » ne montre que 2026, ses sources validées repliées — aucune de 2025.
      const ventes = page.locator('.card', { has: page.getByRole('heading', { name: /^Ventes facturées/ }) }).first()
      const datesDesVentes = await ventes.locator('tbody tr td[data-libelle="Date"]').allInnerTexts()
      const venteDe2025 = datesDesVentes.find((d) => d.endsWith('/2025'))
      if (venteDe2025 !== undefined && !/à écrire|à réécrire|à retirer|ne s’écrit pas/.test(await ventes.innerText())) {
        throw new Error(`la section « Ventes facturées » de 2026 montre une source datée du ${venteDe2025}`)
      }
      // DEMO3-Q1 (A) : ses sources à jour aussi, repliées sous leur bouton — aucune ligne « à jour » à l'écran, le brouillon tout près.
      const etatsMontres = await ventes.locator('tbody tr td[data-libelle="État"]').allInnerTexts()
      if (etatsMontres.some((e) => e.trim().startsWith('à jour'))) {
        throw new Error(`la section « Ventes facturées » de 2026 montre ${etatsMontres.filter((e) => e.trim().startsWith('à jour')).length} source(s) à jour`)
      }
      await ventes.getByRole('button', { name: /^Montrer (la source à jour|les \d+ sources à jour)$/ }).waitFor({ timeout: 10000 })
      writeFileSync(`${SORTIE}1.7-ventes-facturees.txt`, await ventes.innerText())
      // Le déroulé annonce « (7) » une fois les six PDF de 1.5 validés et associés : la pièce de Pharmadémo et les six.
      const [, aGenerer] = ditLeDeroule(/avec elles, validées et associées en 5 \(« \((\d+)\) »\)/)
      const generer = page.getByRole('button', { name: `Générer les écritures manquantes (${aGenerer})`, exact: true })
      await generer.scrollIntoViewIfNeeded()
      await page.screenshot({ path: `${SORTIE}1.7-avant.png` })
      await doubleClic(generer)
      // Écrite, la pièce quitte le compte « en attente de génération », et le bouton s'en va.
      await page.waitForFunction(() => !/en attente de génération/.test(document.querySelector('.main')?.innerText ?? ''), null, { timeout: 15000 })
        .catch(async () => {
          throw new Error(`après « Générer » : ${(await page.locator('.main').innerText()).match(/\d+ lignes? proposées?[^\n]*/)?.[0] ?? '?'}`)
        })
      if (/déséquilibr/i.test(await page.locator('.main').innerText())) throw new Error('après « Générer », une écriture se dit déséquilibrée')
      etat.memo.ecritures2026 = await page.locator('.main').innerText()
    },
  },
  {
    nom: '1.7-balance-2026', chemin: dossier('statistiques'),
    // Le compte des recettes, et non « Total » : sur téléphone, la balance se replie en fiches.
    jouer: async (page) => { await exercice(page, 2026); await attendre(page, '706000') },
  },
  // ── 2. Facturation, plateforme agréée, assurance maladie ─────────────────────────────────────────────────────────────
  {
    nom: '2.1-factures-en-retard', chemin: dossier('factures'),
    jouer: async (page) => {
      const ligne = page.locator('tr', { hasText: 'M2026-0040' }).first()
      await ligne.waitFor({ timeout: 15000 })
      await ligne.scrollIntoViewIfNeeded()
      if (!/En retard/.test(await ligne.innerText())) throw new Error('M2026-0040 ne se dit pas « En retard »')
      await gesteDeLigne(ligne, 'Relancer').click()
      await page.getByText(/^En retard de \d+ jours?$/).first().waitFor({ timeout: 10000 })
      await page.screenshot({ path: `${SORTIE}2.1-relance.png` })
      await page.getByRole('button', { name: 'Annuler', exact: true }).last().click()
    },
  },
  {
    // L'encart « Facture électronique » vit dans la Vue d'ensemble (ChecklistTab), pas dans Informations.
    nom: '2.2-vue-d-ensemble-facture-electronique', chemin: dossier('checklist'),
    jouer: async (page) => {
      const carte = page.locator('.main').getByText('Facture électronique', { exact: true }).first()
      await carte.waitFor({ timeout: 15000 })
      await carte.scrollIntoViewIfNeeded()
      await attendre(page, 'Aucune adresse de réception déclarée.')
      const [, annonce] = ditLeDeroule(/« (À compléter : \d+ points?) »/)
      await attendre(page, annonce)
    },
  },
  {
    nom: '2.3-assurance-maladie-import', chemin: dossier('banque'), ecrit: ['rpc importer_paiements_assurance_maladie'],
    jouer: async (page) => {
      await page.getByRole('button', { name: 'Importer un fichier de paiements', exact: true }).click()
      const fenetre = page.getByRole('dialog', { name: 'Importer des paiements de l’assurance maladie' })
      await fenetre.locator('#paiements-am-fichier').setInputFiles(fichier('paiements-assurance-maladie-2026-12.csv', 'text/csv'))
      // Le groupe d'une part se trouve par sa légende : son texte porte aussi le nom des autres colonnes (les options).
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
      await page.waitForTimeout(800)
      await page.screenshot({ path: `${SORTIE}2.3-apercu.png` })
      writeFileSync(`${SORTIE}2.3-apercu.txt`, await fenetre.innerText())
      // Le déroulé annonce trois agrégats : deux journées de la part obligatoire, une de la complémentaire.
      await fenetre.getByRole('button', { name: 'Importer 3 paiements', exact: true }).click()
      await doubleClic(fenetre.getByRole('button', { name: 'Confirmer l’import', exact: true }))
      await page.getByText(/^Importé\. Seuls les chiffres ont été gardés/).first().waitFor({ timeout: 10000 })
    },
  },
  {
    nom: '2.3-assurance-maladie-associer-les-credits', chemin: dossier('banque'), ecritQuelqueChose: true,
    jouer: async (page) => {
      await exercice(page, 2026)
      // DEMO2-Q5 (A) : en décembre, la CPAM ne verse que la part obligatoire, la complémentaire arrive par le crédit d'une mutuelle,
      // quatre jours après la journée. Chaque crédit se propose seul ; le déroulé les associe tous les quatre.
      for (const [libelle, journee] of [
        ['VIR CPAM 751 261116', '16/11/2026'], ['VIR CPAM 751 261204', '04/12/2026'], ['VIR CPAM 751 261210', '10/12/2026'],
        ['VIR MUTUELLE FICTIVE TIERS PAYANT', '10/12/2026'],
      ]) {
        const fiche = await ouvrirLeMouvement(page, libelle)
        const section = fiche.getByRole('region', { name: 'Paiement de l’assurance maladie' })
        await section.getByText(new RegExp(`journée comptable du ${journee.replaceAll('/', '\\/')}`)).first().waitFor({ timeout: 10000 })
        const nom = /MUTUELLE/.test(libelle) ? 'mutuelle' : libelle.split(' ').pop()
        await page.screenshot({ path: `${SORTIE}2.3-fiche-${nom}.png` })
        writeFileSync(`${SORTIE}2.3-fiche-${nom}.txt`, await fiche.innerText())
        await doubleClic(section.getByRole('button', { name: /^Associer/ }).first())
        await page.waitForTimeout(1500)
        writeFileSync(`${SORTIE}2.3-fiche-${nom}-associe.txt`, await fiche.innerText())
        // Puis « l'affecter en recette comme tout crédit » (le déroulé, 2.3) : la catégorie habituelle des crédits associés, au clic
        // (NOE5B-Q1 (B)), écrite par « Affecter » seul.
        await fiche.getByRole('button', { name: 'Choisir cette catégorie', exact: true }).click()
        await doubleClic(fiche.getByRole('button', { name: 'Affecter', exact: true }))
        await page.waitForTimeout(1500)
        await fermerLePanneau(page)
        await page.waitForTimeout(500)
      }
      // Les trois paiements importés sont associés : aucun ne reste à associer (le contrôle d'hier sur le crédit mixte ne se dit plus).
      if (/font ensemble son montant/.test(await page.locator('.main').innerText())) throw new Error('un crédit se dit encore fait de deux parts')
    },
  },
  {
    // DEMO5 : le facturé de décembre, deux bordereaux fictifs tirés des lignes de l'export (outils/demonstration/bordereaux.mts) ;
    // l'aperçu dit 4 331,90 €, ce que les paiements importés plus haut ont versé.
    nom: '2.3-assurance-maladie-facture', chemin: dossier('banque'), ecrit: ['rpc importer_factures_assurance_maladie'],
    jouer: async (page) => {
      await page.getByRole('button', { name: 'Importer des bordereaux de télétransmission', exact: true }).click()
      const fenetre = page.getByRole('dialog', { name: 'Importer des bordereaux de télétransmission' })
      await fenetre.locator('#facture-am-fichiers').setInputFiles(fichier('bordereaux-teletransmission-2026-12.pdf', 'application/pdf'))
      await fenetre.getByText(/2 lots créés du 01\/12\/2026 au 07\/12\/2026/).first().waitFor({ timeout: 15000 })
      if (!/4\s331,90/.test(await fenetre.innerText())) throw new Error('l’aperçu du facturé ne dit pas 4 331,90 €')
      await page.screenshot({ path: `${SORTIE}2.3-facture-apercu.png` })
      writeFileSync(`${SORTIE}2.3-facture-apercu.txt`, await fenetre.innerText())
      await fenetre.getByRole('button', { name: 'Importer 2 lots', exact: true }).click()
      await doubleClic(fenetre.getByRole('button', { name: 'Confirmer l’import', exact: true }))
      await page.getByText(/^Importé\. Seuls les chiffres ont été gardés — par date de création des lots/).first().waitFor({ timeout: 10000 })
    },
  },
  {
    nom: '2.4-alerte-du-chiffre-d-affaires', chemin: dossier('checklist'),
    jouer: async (page) => {
      await attendre(page, 'Pièces à valider')
      const texte = aplatir(await page.locator('.main').innerText())
      if (DATE_DEMO >= '2027-01-01') {
        // En janvier, après l'affectation des crédits de l'assurance maladie (2.3), « en attente » de décembre (le déroulé, partie 0).
        const [, attente] = ditLeDeroule(/« … (quand ses encaissements de décembre 2026 seront traités) »/)
        if (!texte.includes(attente)) throw new Error(`l’alerte du chiffre d’affaires ne dit pas « ${attente} »`)
      } else {
        // Avant le 31 décembre, le 3ᵉ trimestre jugé sans seuil atteint : le déroulé (2.4) annonce que rien ne s'en dit.
        ditLeDeroule(/la Vue d'ensemble n'en dit rien, ni phrase ni « Vue avec le client »/)
        if (/Vue avec le client/.test(texte)) throw new Error('la Vue d’ensemble montre « Vue avec le client », que le déroulé dit absent')
      }
    },
  },
  // ── 3. L'envoi vers le logiciel de l'expert-comptable ─────────────────────────────────────────────────────────────────
  {
    nom: '3.1-cloture-2025', chemin: dossier('cloture'),
    jouer: async (page, etat) => {
      await exercice(page, 2025)
      await attendre(page, /2035 validée le/)
      etat.memo.aa = await caseDeLa2035(page, 'AA')
      etat.memo.cp = await caseDeLa2035(page, 'CP')
      // Les deux chiffres lus dans le déroulé (DEMO-VRAI, 19/12/2026 : ils étaient recopiés ici, et le jeu les a changés).
      const [, aa, cp] = ditLeDeroule(/recettes AA ([\d ]+,\d\d) €, résultat CP ([\d ]+,\d\d) €/)
      const euros = (t) => Number(t.replaceAll(' ', '').replace(',', '.'))
      egal('recettes de la 2035 validée (AA) contre le déroulé', etat.memo.aa, euros(aa))
      egal('bénéfice de la 2035 validée (CP) contre le déroulé', etat.memo.cp, euros(cp))
      // DEMO2-Q9 (A) : 2025 est clôturé par le script ; la Clôture n'offre plus le geste irréversible, seulement le rattrapage —
      // sous l'étiquette « exercice validé » et « Effacer les textes lus devenus inutiles » depuis DEMO9-Q2 (A).
      await attendre(page, /^exercice validé$/)
      if (await page.getByRole('button', { name: /Clôturer l’exercice/ }).count()) throw new Error('2025 offre encore « Clôturer l’exercice »')
      await page.getByRole('button', { name: '↻ Effacer les textes lus devenus inutiles', exact: true }).first().waitFor({ timeout: 10000 })
      // Le volet social de 2025, posé par le script après la validation : l'estimation de 2025 se montre, contre le déroulé (3.1).
      await page.locator('.main').getByText('Cotisations Urssaf estimées sur les revenus 2025').first().waitFor({ timeout: 15000 })
      const texte = aplatir(await page.locator('.main').innerText())
      const [, assiette, rbs, total, retraite] = ditLeDeroule(/assiette ([\d ]+) € \(revenu brut social ([\d ]+) €\), \*\*([\d ]+) €\*\* à la\s+charge du praticien, la CARPIMKO \*\*([\d ]+) €\*\*/)
      for (const [nom, re] of [
        ['le revenu brut social', new RegExp(`Assiette : revenu brut social ${montantLu(rbs)} €`)],
        ['l’assiette', new RegExp(`${montantLu(assiette)} €`)],
        ['le total à la charge du praticien', new RegExp(`Total à la charge du praticien ${montantLu(total)} €`)],
        ['la retraite de la CARPIMKO', new RegExp(`CARPIMKO[\\s\\S]*?${montantLu(retraite)}(?:,00)? €`)],
      ]) {
        if (!re.test(texte)) throw new Error(`l’estimation de 2025 ne montre pas ${nom} que le déroulé annonce (${re})`)
      }
    },
  },
  {
    nom: '3.1-balance-2025-contre-la-2035', chemin: dossier('statistiques'),
    jouer: async (page, etat) => {
      await exercice(page, 2025)
      egal('706000 de la Balance contre AA de la 2035', await soldeDeLaBalance(page, '706000'), etat.memo.aa)
    },
  },
  {
    nom: '3.2-ecritures-2025-fec', chemin: dossier('ecritures'),
    jouer: async (page) => {
      await exercice(page, 2025)
      const [telechargement] = await Promise.all([
        page.waitForEvent('download', { timeout: 20000 }),
        page.getByRole('button', { name: /^Exporter FEC 2025/ }).first().click(),
      ])
      const chemin = `${SORTIE}${telechargement.suggestedFilename()}`
      await telechargement.saveAs(chemin)
      const lignes = readFileSync(chemin, 'utf8').split(/\r?\n/).filter((l) => l.trim() !== '')
      // Le séparateur est la tabulation (l'article A47 A-1 admet aussi la barre verticale) : il se lit sur l'en-tête.
      const separateur = lignes[0].includes('\t') ? '\t' : '|'
      const ecritures = new Set(lignes.slice(1).map((l) => { const c = l.split(separateur); return `${c[0]}|${c[2]}` }))
      writeFileSync(`${SORTIE}3.2-fec.txt`, `${telechargement.suggestedFilename()} : ${lignes.length - 1} lignes, ${ecritures.size} écritures\n`)
      const [, nbLignes, nbEcritures] = ditLeDeroule(/\(validé\) » ; (\d+) lignes, (\d+) écritures/)
      if (lignes.length - 1 !== Number(nbLignes) || ecritures.size !== Number(nbEcritures)) {
        throw new Error(`FEC 2025 : ${lignes.length - 1} lignes, ${ecritures.size} écritures (le déroulé dit ${nbLignes} et ${nbEcritures})`)
      }
    },
  },
  {
    nom: '3.2-export-vers-un-logiciel', chemin: dossier('ecritures'),
    jouer: async (page) => {
      await exercice(page, 2025)
      await page.getByRole('button', { name: 'Exporter vers un logiciel comptable', exact: true }).click()
      await page.waitForTimeout(1200)
    },
    fenetreGardee: true,
  },
  {
    nom: '3.3-cloture-2026-prealables', chemin: dossier('cloture'),
    jouer: async (page) => {
      await exercice(page, 2026)
      const titre = page.locator('.main').getByText(/Avant de valider|ce qui retient|retient la validation/).first()
      await titre.waitFor({ timeout: 15000 })
      await titre.scrollIntoViewIfNeeded()
      // DEMO2-Q3 (A) : la profession (CARPIMKO) et le début d'activité posés par le script, l'estimation de 2026 se montre.
      const estimation = page.locator('.main').getByText('Cotisations Urssaf estimées sur les revenus 2026').first()
      await estimation.waitFor({ timeout: 15000 })
      await estimation.scrollIntoViewIfNeeded()
      await page.screenshot({ path: `${SORTIE}3.3-estimation.png` })
      // Les chiffres de l'estimation, contre le déroulé (3.3) : ils ne se recalculent que sur la 2035 de 2026, donc en base.
      const texte = aplatir(await page.locator('.main').innerText())
      const [, assiette, rbs, total, retraite] = ditLeDeroule(/assiette ([\d ]+) € \(revenu brut social ([\d ]+) € moins l'abattement de 26 %\), \*\*([\d ]+) €\*\* à la charge du praticien, puis la retraite de la \*\*CARPIMKO\*\*, \*\*([\d ]+) €\*\*/)
      const [, contribution] = ditLeDeroule(/« Contribution de 3,25 % » \(([\d ]+) €\)/)
      for (const [nom, re] of [
        ['le revenu brut social', new RegExp(`Assiette : revenu brut social ${montantLu(rbs)} €`)],
        ['l’assiette', new RegExp(`${montantLu(assiette)} €`)],
        ['le total à la charge du praticien', new RegExp(`Total à la charge du praticien ${montantLu(total)} €`)],
        ['la contribution de 3,25 %', new RegExp(`Contribution de 3,25 % [^€]*?${montantLu(contribution)} €`)],
        ['la retraite de la CARPIMKO', new RegExp(`CARPIMKO[\\s\\S]*?${montantLu(retraite)}(?:,00)? €`)],
      ]) {
        if (!re.test(texte)) throw new Error(`l’estimation de 2026 ne montre pas ${nom} que le déroulé annonce (${re})`)
      }
      // La concordance (3.3) : la sortie de la table dite à part, et l'écart voulu de la dotation de « Appareil fictif ».
      const [, sortie] = ditLeDeroule(/« (Mise au rebut — Table fictive reprise \(15\/10\/2026\) : -328,83 €) »/)
      if (!texte.includes(sortie)) throw new Error(`la concordance ne dit pas « ${sortie} »`)
      const [, dotation] = ditLeDeroule(/la dotation de « Appareil fictif » \(([\d ,]+) €, « sans écriture »/)
      if (!new RegExp(`Dotation : Appareil fictif -${montantLu(dotation)} €`).test(texte)) throw new Error(`la concordance ne dit pas l’écart de la dotation de « Appareil fictif » (${dotation} €)`)
      // Les deux avis en tête de la Clôture de 2026 (CLOT-VIDE-Q1, 18/12/2026), tels que le déroulé les cite (3.3).
      for (const [, avis] of [
        ditLeDeroule(/deux avis — « (Échéances d’emprunt non rapprochées \(\d+\)) »/),
        ditLeDeroule(/« (\d+ mouvements du relevé de 2026 ne sont pas encore classés : ils ne sont pas dans cette 2035\.) »/),
      ]) {
        if (!texte.includes(avis)) throw new Error(`la Clôture de 2026 ne dit pas « ${avis} »`)
      }
    },
  },
  // ── 6. Ce qui est neuf depuis décembre (DEROULE.md, section 6) ─────────────────────────────────────────────────────
  // Chaque étape porte un `cadre` : la carte qu'elle montre, capturée seule à côté de la page (`-cadre.png`).
  {
    nom: '6.1-facture-electronique-ou-en-sont-vos-dossiers', chemin: '#/dossiers',
    jouer: async (page) => {
      const carte = cadreTitre(page, 'Facture électronique : où en sont vos dossiers')
      await carte.waitFor({ timeout: 15000 })
      const suivants = carte.getByRole('button', { name: 'Calculer les suivants', exact: true })
      if (await suivants.isVisible().catch(() => false)) await suivants.click()
      await carte.getByText('Non calculé', { exact: true }).first().waitFor({ state: 'detached', timeout: 15000 })
      await carte.scrollIntoViewIfNeeded()
    },
    cadre: (page) => cadreTitre(page, 'Facture électronique : où en sont vos dossiers'),
  },
  {
    nom: '6.2-vue-d-ensemble-attentions-neuves', chemin: dossier('checklist'),
    jouer: async (page) => {
      const carte = cadreTitre(page, 'Travail à effectuer')
      await carte.getByText(/amende probable/).first().waitFor({ timeout: 15000 })
      const texte = await carte.innerText()
      for (const [nom, re] of [['l’amende', /amende probable classée en charge/], ['l’assurance-vie', /versements? probables? à une assurance-vie/], ['la DAS2', /au-delà du seuil de la DAS2/]]) {
        if (!re.test(texte)) throw new Error(`la Vue d’ensemble ne dit pas ${nom}`)
      }
      await carte.getByText(/au-delà du seuil de la DAS2/).first().scrollIntoViewIfNeeded()
    },
    cadre: (page) => cadreTitre(page, 'Travail à effectuer'),
  },
  {
    nom: '6.2-calendrier-fiscal-das2-et-taxe-sur-les-salaires', chemin: dossier('checklist'),
    jouer: async (page) => {
      const carte = cadreTitre(page, 'Échéances fiscales')
      await carte.getByText(/DAS2 des honoraires/).first().waitFor({ timeout: 15000 })
      await carte.scrollIntoViewIfNeeded()
    },
    cadre: (page) => cadreTitre(page, 'Échéances fiscales'),
  },
  // DEROULE.md, 6.2 (DEMO11, 04/12/2026) : le relevé de janvier 2027, raccordé au solde du 31/12/2026 que l'import de décembre (1.4)
  // a laissé, puis l'attention des chèques du passage d'année dans la Vue d'ensemble. Jusque-là, le banc ne le jouait pas.
  {
    nom: '6.2-banque-import-de-janvier-2027', chemin: dossier('banque'), ecrit: ['insert lignes_bancaires'],
    jouer: async (page, etat) => {
      const carte = page.locator('.card', { hasText: 'Importer un relevé bancaire' }).first()
      await carte.locator('input[type=file]').first().setInputFiles(fichier('releve-2027-01.csv', 'text/csv'))
      await carte.getByText('REMISE CHEQUES N 12').first().waitFor({ timeout: 10000 })
      if (QUESTION_DE_LA_CONVENTION.test(await carte.innerText())) throw new Error('l’import de janvier 2027 demande la date du solde d’ouverture')
      await doubleClic(carte.getByRole('button', { name: /^(?:Importer \d+ lignes?|Aucune ligne à importer)$/ }))
      await page.waitForTimeout(2500)
      if (etat.alertes.some((a) => /ne boucle pas/.test(a))) throw new Error(`le relevé de janvier 2027 ne boucle pas : ${etat.alertes.join(' | ')}`)
      await conventionGardee(page, 'releve-2027-01.csv')
    },
  },
  {
    nom: '6.2-vue-d-ensemble-cheques-du-passage-d-annee', chemin: dossier('checklist'),
    jouer: async (page) => {
      const carte = cadreTitre(page, 'Travail à effectuer')
      const cheque = carte.getByText(/passé au relevé entre le 1er et le 15 janvier/).first()
      await cheque.waitFor({ timeout: 15000 })
      if (!/05\/01\/2027, reçu, 240,00 € \(exercice 2026 s'il date de décembre\)/.test(aplatir(await carte.innerText()))) {
        throw new Error('la Vue d’ensemble ne dit pas la remise de chèques du 05/01/2027 ni l’exercice où elle compterait')
      }
      await cheque.scrollIntoViewIfNeeded()
    },
    cadre: (page) => cadreTitre(page, 'Travail à effectuer'),
  },
  {
    nom: '6.3-etat-das2-2026', chemin: dossier('cloture'),
    jouer: async (page) => {
      await exercice(page, 2026)
      const carte = page.locator('.main section[aria-label="Honoraires versés (DAS2)"]').first()
      await carte.getByText('Ergonome Conseil Imaginaire').first().waitFor({ timeout: 15000 })
      if (!/3\s?000,00/.test(await carte.innerText())) throw new Error('l’état DAS2 de 2026 ne dit pas les 3 000,00 € d’Ergonome Conseil Imaginaire')
      await carte.scrollIntoViewIfNeeded()
    },
    cadre: (page) => page.locator('.main section[aria-label="Honoraires versés (DAS2)"]').first(),
  },
  {
    nom: '6.3-etat-das2-2025-vide', chemin: dossier('cloture'),
    jouer: async (page) => {
      await exercice(page, 2025)
      const carte = page.locator('.main section[aria-label="Honoraires versés (DAS2)"]').first()
      await carte.waitFor({ timeout: 15000 })
      await page.waitForTimeout(1000)
      if (/Ergonome Conseil Imaginaire/.test(await carte.innerText())) throw new Error('l’état DAS2 de 2025 n’est pas vide')
      await carte.scrollIntoViewIfNeeded()
    },
    cadre: (page) => page.locator('.main section[aria-label="Honoraires versés (DAS2)"]').first(),
  },
  {
    nom: '6.4-devis', chemin: dossier('factures'),
    jouer: async (page) => {
      await page.locator('.main').getByRole('tab', { name: 'Devis', exact: true }).first().click()
      await attendre(page, 'D2026-0002')
      await attendre(page, 'D2026-0001')
    },
  },
  {
    nom: '6.5-facture-a-une-entreprise', chemin: dossier('factures'),
    jouer: async (page) => {
      // L'étape d'avant laisse la vue « Devis » ouverte (la page ne se remonte pas) : sa ligne D2026-0001 cite aussi M2026-0048.
      await page.locator('.main').getByRole('tab', { name: 'Factures', exact: true }).first().click()
      const ligne = page.locator('tr', { hasText: 'M2026-0048' }).first()
      await ligne.waitFor({ timeout: 15000 })
      await ligne.scrollIntoViewIfNeeded()
      await ligne.getByRole('button', { name: 'Aperçu', exact: true }).click()
      const fenetre = page.getByRole('dialog').last()
      await fenetre.getByText('Atelier Bois Imaginaire SARL').first().waitFor({ timeout: 15000 })
      const texte = aplatir(await fenetre.innerText())
      if (!/FACTURE/.test(texte)) throw new Error('l’aperçu ouvert n’est pas celui de la facture M2026-0048')
      // DEROULE.md 2.1 (« à montrer ») : la mention du mandat sous l'identité de l'émetteur, et l'indemnité de 40 € une seule fois.
      if (!/Facture établie par .+ au nom et pour le compte de Camille Démonstration EI/.test(texte)) throw new Error('l’aperçu de M2026-0048 ne porte pas la mention du mandat de facturation')
      if ((texte.match(/40 €/g) ?? []).length !== 1) throw new Error(`l’aperçu de M2026-0048 dit ${(texte.match(/40 €/g) ?? []).length} fois l’indemnité de 40 €`)
    },
    cadre: (page) => page.getByRole('dialog').last(),
    fermer: async (page) => { await page.keyboard.press('Escape') },
  },
  {
    nom: '6.6-declaration-2035-sd-2026', chemin: dossier('cloture'),
    jouer: async (page) => {
      await exercice(page, 2026)
      const bouton = page.locator('.main').getByRole('button', { name: /Déclaration 2035-SD/ }).first()
      await bouton.waitFor({ timeout: 15000 })
      await bouton.scrollIntoViewIfNeeded()
      const [telechargement] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), bouton.click()])
      const pdf = `${SORTIE}6.6-2035-sd-2026.pdf`
      await telechargement.saveAs(pdf)
      // L'aperçu du PDF, ses deux premières pages en PNG (pdftoppm, de poppler), à côté des captures.
      const rendu = spawnSync('pdftoppm', ['-png', '-r', '110', '-f', '1', '-l', '2', pdf, `${SORTIE}6.6-2035-sd-2026-page`])
      if (rendu.status !== 0) etatDuRendu.push(`pdftoppm n’a pas rendu le PDF (${rendu.error?.message ?? rendu.stderr})`)
    },
  },
  {
    // DEROULE.md 6.6 et partie 3.3 : « Remplir le formulaire officiel » sur 2026 (le formulaire 2035-A/B, non la 2035-SD). Le millésime qui
    // déclarera 2026 n'est pas livré : l'avertissement se lit à l'écran AVANT le clic et sur le PDF lui-même (`mentionDuPdf`).
    nom: '6.6-formulaire-2035-2026', chemin: dossier('cloture'),
    jouer: async (page) => {
      await exercice(page, 2026)
      const bouton = page.locator('.main').getByRole('button', { name: /Remplir le formulaire officiel|Régénérer le formulaire/ }).first()
      await bouton.waitFor({ timeout: 15000 })
      await bouton.scrollIntoViewIfNeeded()
      const [, annonce] = ditLeDeroule(/(l'avertissement le dit à l'écran et sur le papier)/)
      const avertissement = page.locator('.main').getByText(/Le formulaire 2035 des revenus 2026 \(millésime 2027\)/).first()
      await avertissement.waitFor({ timeout: 10000 })
      if (!/rempli sur le millésime 2026, sous l.en-tête « REVENUS 2025 »/.test(aplatir(await avertissement.innerText()))) throw new Error(`l’avertissement du millésime ne dit pas le modèle servi (le déroulé : « ${annonce} »)`)
      const [telechargement] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), bouton.click()])
      const pdf = `${SORTIE}6.6-2035-2026.pdf`
      await telechargement.saveAs(pdf)
      const texte = spawnSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' })
      if (texte.status !== 0) etatDuRendu.push(`pdftotext n’a pas lu la 2035 de 2026 (${texte.error?.message ?? texte.stderr})`)
      else if (!/ATTENTION - exercice 2026 rempli sur le formulaire mill/.test(texte.stdout.replace(/\s+/g, ' '))) etatDuRendu.push('le PDF de la 2035 de 2026 ne porte pas la mention du millésime que l’écran annonce')
      const rendu = spawnSync('pdftoppm', ['-png', '-r', '80', '-f', '1', '-l', '1', pdf, `${SORTIE}6.6-2035-2026-page`])
      if (rendu.status !== 0) etatDuRendu.push(`pdftoppm n’a pas rendu la 2035 de 2026 (${rendu.error?.message ?? rendu.stderr})`)
    },
  },
  // ── 5, 6.5, 6.7 et 6.8, joués depuis le 17/12/2026 ──────────────────────────────────────────────────────────────────
  {
    // DEROULE.md 5.1 : une demande ouverte au client (sans e-mail). La publication d'un document (son fichier déposé) n'est pas jouée.
    nom: '5.1-documents-administratifs-demande', chemin: dossier('documents'), ecrit: ['rpc ouvrir_demande'],
    jouer: async (page) => {
      await attendre(page, 'Documents mis à disposition')
      await page.locator('.main').getByRole('button', { name: 'Publier le document', exact: true }).first().waitFor({ timeout: 10000 })
      const section = page.locator('section[aria-labelledby="demandes-au-client-titre"]')
      await section.getByLabel(/^Objet/).fill('Relevé de décembre')
      await doubleClic(section.getByRole('button', { name: 'Ouvrir la demande', exact: true }))
      await section.getByText(/La demande « Relevé de décembre » est ouverte/).first().waitFor({ timeout: 10000 })
      await section.getByRole('listitem', { name: 'Demande « Relevé de décembre »' }).waitFor({ timeout: 10000 })
      await section.getByRole('listitem', { name: 'Demande « Relevé de décembre »' }).scrollIntoViewIfNeeded()
    },
  },
  {
    // DEROULE.md 6.5 : le blanchissage évalué remplit l'écriture libre ; le compte de la charge reste à saisir, puis elle se passe.
    nom: '6.5-ecriture-libre-blanchissage', chemin: dossier('ecritures'), ecritQuelqueChose: true,
    jouer: async (page) => {
      await exercice(page, 2026)
      const section = page.locator('.card', { has: page.getByRole('heading', { name: 'Écritures de l’expert-comptable' }) })
      await section.getByRole('button', { name: 'Évaluer le blanchissage à domicile', exact: true }).click()
      await section.getByLabel(/^Source du tarif/).fill('Blanchisserie fictive du quartier, tarif relevé le 05/01/2027')
      await section.getByLabel('Article', { exact: true }).fill('Blouses')
      await section.getByLabel('Pièces par semaine', { exact: true }).fill('5')
      await section.getByLabel('Semaines d’exercice', { exact: true }).fill('46')
      await section.getByLabel('Prix d’une pièce (€)', { exact: true }).fill('1,50')
      await section.getByRole('button', { name: 'Proposer l’écriture libre', exact: true }).click()
      await section.getByText(/Débit 345,00\s€ — crédit 345,00\s€ : équilibrée\./).waitFor({ timeout: 10000 })
      const [, compte] = ditLeDeroule(/le compte de la charge reste à saisir \(par exemple (\d{6})/)
      await section.getByRole('group', { name: 'Ligne 1' }).getByLabel('Compte', { exact: true }).fill(compte)
      await page.screenshot({ path: `${SORTIE}6.5-proposee.png` })
      await doubleClic(section.getByRole('button', { name: 'Passer l’écriture', exact: true }))
      await section.getByText('Écriture libre passée.').waitFor({ timeout: 10000 })
      const numero = section.getByRole('cell', { name: /EL2026-0001$/ })
      await numero.waitFor({ timeout: 10000 })
      await numero.scrollIntoViewIfNeeded()
    },
  },
  {
    // DEROULE.md 6.7 : la révision de 2026, rien de revu ; le 512 a sa preuve, le relevé de décembre importé (1.4).
    nom: '6.7-revision-2026', chemin: dossier('revision'),
    jouer: async (page) => {
      await exercice(page, 2026)
      await attendre(page, 'Révision des soldes de bilan au 31/12/2026')
      const texte = aplatir(await page.locator('.main').innerText())
      if (/aucun relevé qui boucle ne donne le solde au 31\/12\/2026/.test(texte)) throw new Error('la preuve du 512000 ne trouve pas le relevé de décembre importé en 1.4')
      await attendre(page, /Avant de valider l.exercice 2026/)
    },
  },
  {
    // DEROULE.md 6.8 : la remise d'une ligne, sur l'aperçu de M2026-0049.
    nom: '6.8-remise-d-une-ligne', chemin: dossier('factures'),
    jouer: async (page) => {
      await page.locator('.main').getByRole('tab', { name: 'Factures', exact: true }).first().click()
      const ligne = page.locator('tr', { hasText: 'M2026-0049' }).first()
      await ligne.waitFor({ timeout: 15000 })
      await ligne.scrollIntoViewIfNeeded()
      await ligne.getByRole('button', { name: 'Aperçu', exact: true }).click()
      const fenetre = page.getByRole('dialog').last()
      await fenetre.getByText('Atelier Bois Imaginaire SARL').first().waitFor({ timeout: 15000 })
      const texte = aplatir(await fenetre.innerText())
      const [, remise, motif, net] = ditLeDeroule(/\*\*remise ([\d,]+) €\*\*, motif « ([^»]+) », figés à la validation ; l'aperçu imprime [^*]+ le total \*\*([\d,]+) €\*\*/)
      if (!texte.includes(`Remise (${motif.trim()}) : − ${remise} €`)) throw new Error(`l’aperçu de M2026-0049 ne dit pas la remise de ${remise} € et son motif`)
      if (!new RegExp(`Total TTC ${net} €`).test(texte)) throw new Error(`l’aperçu de M2026-0049 ne dit pas le total de ${net} €`)
    },
    cadre: (page) => page.getByRole('dialog').last(),
    fermer: async (page) => { await page.keyboard.press('Escape') },
  },
  {
    // DEROULE.md 6.8 : la part non déductible de la facture d'Énergie Imaginaire du 06/02/2026, dans sa fiche.
    nom: '6.8-part-non-deductible', chemin: dossier('pieces'),
    jouer: async (page) => {
      await exercice(page, 2026)
      await page.locator('.main tr', { hasText: 'Énergie Imaginaire' }).filter({ hasText: '06/02/2026' }).first().click()
      const [, pourcent, deductible, personnel] = ditLeDeroule(/« Dépense à usage mixte », \*\*(\d+) %\*\* professionnels : \*\*([\d,]+) €\*\* déductibles, \*\*([\d,]+) €\*\* personnels/)
      const phrase = `Dépense à usage mixte : ${personnel} € personnels, ${deductible} € déductibles`
      await page.getByText(phrase).first().waitFor({ timeout: 15000 })
      await page.getByText(`Part professionnelle : ${pourcent} %.`).first().waitFor({ timeout: 10000 })
      await page.getByText(phrase).first().scrollIntoViewIfNeeded()
    },
    fermer: fermerLePanneau,
  },
  {
    // DEROULE.md 6.8 : la table reprise, sortie le 15/10/2026, sa dotation de l'année arrêtée à la veille.
    nom: '6.8-sortie-d-un-bien', chemin: dossier('immobilisations'),
    jouer: async (page) => {
      await exercice(page, 2026)
      const ligne = page.locator('.main tr', { hasText: 'Table fictive reprise' }).first()
      await ligne.waitFor({ timeout: 15000 })
      const [, dotation] = ditLeDeroule(/le complément de dotation\s+jusqu'à la veille \(681100, \*\*([\d ,]+) €\*\*\)/)
      const texte = aplatir(await ligne.innerText())
      if (!/Sorti le 15\/10\/2026/.test(texte)) throw new Error('la table reprise ne se dit pas sortie le 15/10/2026')
      if (!texte.includes(`${dotation} €`)) throw new Error(`la dotation de 2026 de la table reprise n’est pas ${dotation} €`)
      await ligne.scrollIntoViewIfNeeded()
    },
  },
  {
    // LE QUOTIDIEN DU CABINET RELU AU BANC (18/12/2026), hors du déroulé : ce que la relecture a corrigé, rejoué ici pour ne pas revenir.
    nom: '7.0-relecture-du-quotidien', chemin: dossier('pieces'),
    jouer: async (page) => {
      await exercice(page, 2026)
      // Sous « Doublons probables », aucun bouton de statut ne se dit actif : le statut n'y est pas lu.
      const doublons = page.locator('.main').getByRole('button', { name: /^Doublons probables/ })
      if (await doublons.count() > 0) {
        await doublons.first().click()
        for (const nom of ['Toutes', 'À valider', 'Validées']) {
          if (await page.locator('.main').getByRole('button', { name: nom, exact: true }).first().getAttribute('aria-pressed') === 'true') {
            throw new Error(`sous « Doublons probables », « ${nom} » se dit actif`)
          }
        }
        await doublons.first().click()
      }
      // La fiche d'une pièce : ses montants à deux décimales, réaffichés à la virgule depuis le 18/12/2026 (`ChampNombre`,
      // `nombreEnSaisie` : « 378,80 », jamais « 378.8 »), la raison d'une part non déductible lisible en entier.
      await page.locator('.main tr', { hasText: 'Énergie Imaginaire' }).filter({ hasText: '06/02/2026' }).first().click()
      const ht = page.locator('#ht').first()
      await ht.waitFor({ timeout: 10000 })
      if (!/^\d+,\d{2}$/.test(await ht.inputValue())) throw new Error(`le montant HT de la fiche se lit « ${await ht.inputValue()} »`)
      await fermerLePanneau(page)
      // Écritures : la piste d'audit reste dans la rangée des exports, avant l'export vers un logiciel dont l'aperçu prend la largeur.
      await aller(page, dossier('ecritures'))
      const piste = page.locator('.main').getByRole('button', { name: /Exporter la piste d'audit/ }).first()
      const versUnLogiciel = page.locator('.main').getByRole('button', { name: 'Exporter vers un logiciel comptable' }).first()
      await versUnLogiciel.waitFor({ timeout: 15000 })
      const avant = await piste.evaluate((a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING), await versUnLogiciel.elementHandle())
      if (!avant) throw new Error('la piste d’audit vient après l’export vers un logiciel')
      // Cotisations : « Modifier » une échéance montre sa nature en entier, et « Retirer » nomme l'échéance.
      await aller(page, dossier('cotisations'))
      const ligne = page.locator('.main tr', { hasText: '20/11/2026' }).first()
      await ligne.getByRole('button', { name: 'Modifier', exact: true }).click()
      const nature = page.getByRole('dialog').last().getByLabel('Nature', { exact: true })
      await nature.waitFor({ timeout: 10000 })
      // Au téléphone, la fenêtre est plus étroite que l'option : la mesure ne vaut qu'à l'ordinateur.
      const coupee = !telephone && await nature.evaluate((el) => el.getBoundingClientRect().width < 300)
      if (coupee) throw new Error('la nature de l’échéance se coupe dans « Modifier »')
      await page.getByRole('dialog').last().getByRole('button', { name: 'Annuler', exact: true }).click()
      // Informations : le véhicule aux frais réels se dit dans la case CC, plus « hors de la 2035 ».
      await aller(page, dossier('informations'))
      await attendre(page, /s’ajoute à la case CC de la 2035/)
    },
  },
  // ── 4. L'espace du praticien ───────────────────────────────────────────────────────────────────────────────────────
  { nom: '4.1-praticien-accueil', client: true, chemin: '#/', jouer: async (page) => { await page.waitForTimeout(1500) } },
  { nom: '4.2-praticien-mes-pieces', client: true, chemin: '#/mes-pieces', jouer: async (page) => { await page.waitForTimeout(1500) } },
  {
    nom: '4.3-praticien-mon-annee', client: true, chemin: '#/ma-banque',
    jouer: async (page) => {
      // En janvier, « Mon année » s'ouvre sur l'année en cours, qu'aucun relevé ne couvre encore : choisir 2026.
      await page.locator('.main').getByText('Mon année', { exact: true }).first().scrollIntoViewIfNeeded()
      await page.getByLabel('Année', { exact: true }).first().selectOption('2026')
      await page.getByText(/Comparer les années/).first().waitFor({ timeout: 10000 })
      await page.getByText(/Comparer les années/).first().scrollIntoViewIfNeeded()
    },
  },
  { nom: '4.4-praticien-mes-factures', client: true, chemin: '#/mes-ventes', jouer: async (page) => { await page.locator('.main').getByText('M2026-0040').first().waitFor({ timeout: 15000 }) } },
  { nom: '4.4-praticien-mon-echeancier', client: true, chemin: '#/mon-echeancier', jouer: async (page) => { await page.waitForTimeout(1500) } },
  {
    nom: '6.4-praticien-mes-devis', client: true, chemin: '#/mes-ventes',
    jouer: async (page) => {
      await page.locator('.main').getByRole('tab', { name: 'Devis', exact: true }).first().click()
      await attendre(page, 'D2026-0002')
    },
  },
  {
    nom: '6.5-praticien-facture-a-une-entreprise', client: true, chemin: '#/mes-ventes',
    jouer: async (page) => {
      // L'étape d'avant laisse la vue « Devis » ouverte (la page ne se remonte pas) : sa ligne D2026-0001 cite aussi M2026-0048.
      await page.locator('.main').getByRole('tab', { name: 'Factures', exact: true }).first().click()
      const ligne = page.locator('tr', { hasText: 'M2026-0048' }).first()
      await ligne.waitFor({ timeout: 15000 })
      await ligne.scrollIntoViewIfNeeded()
      await ligne.getByRole('button', { name: 'Aperçu', exact: true }).click()
      const fenetre = page.getByRole('dialog').last()
      await fenetre.getByText('Atelier Bois Imaginaire SARL').first().waitFor({ timeout: 15000 })
      if (!/FACTURE/.test(await fenetre.innerText())) throw new Error('l’aperçu ouvert n’est pas celui de la facture M2026-0048')
    },
    cadre: (page) => page.getByRole('dialog').last(),
    fermer: async (page) => { await page.keyboard.press('Escape') },
  },
  // ── Le passage d'un espace à l'autre, joué depuis le 17/12/2026 ───────────────────────────────────────────────────────
  // DEROULE.md 5.1 et 5.2 : le cabinet publie la 2035 de 2025 et ouvre une demande, le praticien les lit sur son téléphone, ouvre le
  // document, et le cabinet voit l'ouverture. Le faux vit dans la mémoire de SA page (deux espaces, deux pages) : le script porte
  // d'une page à l'autre les lignes qu'une base partagée montrerait (`__tableDuBanc`, `__ajoutsAuBanc`, fauxSupabase.ts), jamais autre chose.
  {
    nom: '5.1-documents-administratifs-publier-la-2035-de-2025', chemin: dossier('cloture'), ecrit: ['upload documents-cabinet', 'rpc publier_document_du_cabinet'],
    jouer: async (page) => {
      // L'accès du praticien, que DEROULE.md fait créer la veille : le cabinet le lit (la confirmation nomme qui lira le document).
      const praticien = (await pageDe(PRATICIEN)).page
      const acces = await praticien.evaluate(() => window.__tableDuBanc('memberships'))
      await page.evaluate((lignes) => window.__ajoutsAuBanc('memberships', lignes), acces)
      // Le PDF « préparé la veille » : la 2035 de 2025, téléchargée de la Clôture.
      await exercice(page, 2025)
      const telecharger = page.locator('.main').getByRole('button', { name: /Remplir le formulaire officiel|Régénérer le formulaire/ }).first()
      await telecharger.waitFor({ timeout: 15000 })
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), telecharger.click()])
      const pdf = `${SORTIE}5.1-la-2035-de-2025.pdf`
      await dl.saveAs(pdf)
      await aller(page, dossier('documents'))
      await attendre(page, 'Documents mis à disposition')
      const section = page.locator('section[aria-labelledby="documents-mis-a-disposition-titre"]')
      await section.getByLabel(/^Titre/).fill('La 2035 de 2025')
      await section.locator('label', { hasText: /^Nature/ }).locator('select').selectOption({ label: 'La 2035' })
      await section.getByLabel(/^Exercice/).fill('2025')
      await section.locator('input[type=file]').setInputFiles(pdf)
      const publier = section.getByRole('button', { name: 'Publier le document', exact: true })
      await page.waitForFunction(() => ![...document.querySelectorAll('button')].some((b) => b.textContent === 'Publier le document' && b.disabled), null, { timeout: 10000 })
      await publier.click()
      const fenetre = page.getByRole('alertdialog')
      await fenetre.getByText(/Le liront, dans leur espace\s*:\s*client@exemple\.fr/).waitFor({ timeout: 10000 })
      await doubleClic(fenetre.getByRole('button', { name: 'Déposer et publier', exact: true }))
      await section.getByText(/Le document\s+«\s+La 2035 de 2025\s+»\s+est publié/).waitFor({ timeout: 10000 })
      await section.getByRole('cell', { name: /La 2035 de 2025/ }).first().waitFor({ timeout: 10000 })
      if ((await section.locator('tbody tr', { hasText: 'La 2035 de 2025' }).count()) !== 1) throw new Error('le document publié n’est pas une ligne, une seule')
    },
  },
  {
    // DEROULE.md 5.2 : sur le téléphone, « Mes documents » (le PDF publié, ouvert d'un geste) puis « Mes demandes ».
    nom: '5.2-praticien-mes-documents-et-mes-demandes', client: true, chemin: null,
    jouer: async (page) => {
      const cabinet = (await pageDe(CABINET)).page
      for (const table of ['documents_cabinet', 'demandes_cabinet']) {
        const lignes = await cabinet.evaluate((t) => window.__tableDuBanc(t), table)
        await page.evaluate(([t, l]) => window.__ajoutsAuBanc(t, l), [table, lignes.filter((l) => l.dossier_id === D)])
      }
      await aller(page, '#/mes-documents')
      const carte = page.locator('.main li', { hasText: 'La 2035 de 2025' }).first()
      await carte.waitFor({ timeout: 15000 })
      if (/première ouverture/.test(await carte.innerText())) throw new Error('le document se dit déjà ouvert avant son premier clic')
      const ouverture = page.context().waitForEvent('page', { timeout: 10000 }).catch(() => null)
      await carte.getByRole('button', { name: 'Ouvrir', exact: true }).click()
      await (await ouverture)?.close().catch(() => {})
      await carte.getByText(/première ouverture/).waitFor({ timeout: 10000 })
      await page.locator('.main').screenshot({ path: `${SORTIE}5.2-mes-documents-du-praticien.png` })
      await aller(page, '#/mes-demandes')
      await attendre(page, 'Relevé de décembre')
    },
  },
  {
    // Le retour : l'ouverture du praticien, que « Ouvert par » dit au cabinet (la preuve de la mise à disposition).
    nom: '5.2-documents-administratifs-ouvert-par-le-praticien', chemin: null,
    jouer: async (page) => {
      const praticien = (await pageDe(PRATICIEN)).page
      const lectures = await praticien.evaluate(() => window.__tableDuBanc('lectures_documents'))
      if (lectures.length === 0) throw new Error('le praticien n’a daté aucune ouverture')
      await page.evaluate((l) => window.__ajoutsAuBanc('lectures_documents', l), lectures)
      // L'onglet ne relit qu'à son montage : un autre onglet d'abord, puis celui des documents.
      await aller(page, dossier('checklist'))
      await aller(page, dossier('documents'))
      const ligne = page.locator('.main tbody tr', { hasText: 'La 2035 de 2025' }).first()
      await ligne.waitFor({ timeout: 15000 })
      await ligne.getByText(/client@exemple\.fr le /).waitFor({ timeout: 10000 })
    },
  },
  // ── 5.3 et 5.4, joués depuis le 17/12/2026 ──────────────────────────────────────────────────────────────────────────
  // La réponse du praticien à la demande « Relevé de décembre » (un fichier attendu : il le dépose dans « Mes pièces », puis le joint),
  // ce que le cabinet en voit ; la note de frais du praticien (un de ses dépôts en justificatif, la note enregistrée puis soumise), approuvée au
  // cabinet. Le PDF de la réponse est une pièce fictive balisée (`pieceFictiveEnPdf`, la lecture fictive du banc la lit) : ce n'est pas
  // le relevé de décembre, que la démonstration en direct dépose. Le justificatif de la note est un dépôt que le praticien a déjà.
  {
    nom: '5.3-praticien-depose-le-fichier-de-sa-reponse', client: true, chemin: '#/mes-pieces', ecrit: ['insert pieces'],
    jouer: async (page) => {
      await attendre(page, 'Mes dépôts')
      await page.getByLabel('Choisir des fichiers').setInputFiles(PIECE_DE_LA_REPONSE)
      // La ligne paraît dès l'envoi, « Analyse en cours… » : attendre la fin du dépôt, sans quoi « Mes demandes », lu à son
      // montage, ne proposerait pas encore le fichier (vu le 18/12/2026 sur une machine chargée).
      await page.locator('tr', { hasText: PIECE_DE_LA_REPONSE.name }).filter({ hasNotText: 'Analyse en cours' }).first()
        .waitFor({ timeout: 30000 })
    },
  },
  {
    nom: '5.3-praticien-repond-a-la-demande', client: true, chemin: '#/mes-demandes', ecrit: ['rpc repondre_a_la_demande'],
    jouer: async (page) => {
      const demande = page.getByRole('listitem', { name: 'Demande « Relevé de décembre »' })
      await demande.waitFor({ timeout: 15000 })
      await demande.getByLabel(/^Ta réponse/).fill('Voici le relevé de décembre.')
      const depot = demande.getByLabel(/^Fichier à joindre/)
      await depot.selectOption(await depot.locator('option', { hasText: PIECE_DE_LA_REPONSE.name }).getAttribute('value'))
      await doubleClic(demande.getByRole('button', { name: 'Envoyer ma réponse', exact: true }))
      await demande.getByText('Ta réponse est envoyée à ton cabinet.').waitFor({ timeout: 10000 })
      await demande.getByText(/Toi, le /).waitFor({ timeout: 10000 })
      if ((await demande.getByText(/Toi, le /).count()) !== 1) throw new Error('la réponse n’est pas une ligne, une seule')
    },
  },
  {
    // Le retour : la réponse du praticien, que la demande dit au cabinet.
    nom: '5.3-documents-administratifs-reponse-du-praticien', chemin: null,
    jouer: async (page) => {
      const praticien = (await pageDe(PRATICIEN)).page
      await porterLesNouvelles(praticien, page, 'pieces')
      await porterLesNouvelles(praticien, page, 'demandes_reponses')
      // Un autre onglet d'abord : l'onglet ne relit qu'à son montage.
      await aller(page, dossier('checklist'))
      await aller(page, dossier('documents'))
      const demande = page.locator('section[aria-labelledby="demandes-au-client-titre"]').getByRole('listitem', { name: 'Demande « Relevé de décembre »' })
      await demande.waitFor({ timeout: 15000 })
      await demande.getByText(/Réponse du /).waitFor({ timeout: 10000 })
      await demande.getByText('Voici le relevé de décembre.').waitFor({ timeout: 10000 })
      await demande.scrollIntoViewIfNeeded()
    },
  },
  {
    nom: '5.4-praticien-saisit-sa-note-de-frais', client: true, chemin: '#/mes-notes-de-frais', ecrit: ['rpc enregistrer_note_de_frais', 'rpc soumettre_note_de_frais'],
    jouer: async (page) => {
      await attendre(page, 'Mes notes de frais')
      await page.getByRole('button', { name: 'Nouvelle note', exact: true }).click()
      const formulaire = page.getByLabel('Nouvelle note de frais')
      await formulaire.locator('label', { hasText: /^Nature/ }).locator('select').selectOption({ label: 'Fournitures' })
      await formulaire.getByLabel(/^Motif/).fill('Papier à en-tête et enveloppes')
      await formulaire.getByLabel(/^Montant TTC/).fill('27,35')
      await formulaire.getByLabel(/^Dont TVA/).fill('4,56')
      // Le justificatif : un des dépôts du praticien que rien ne cite encore (le ticket d'Hygiène Plus, de la démonstration).
      const justificatif = formulaire.locator('label', { hasText: /^Justificatif/ }).locator('select')
      await justificatif.selectOption(await justificatif.locator('option', { hasText: 'photo-ticket-hygiene-plus' }).getAttribute('value'))
      await formulaire.getByRole('button', { name: 'Enregistrer le brouillon', exact: true }).click()
      await page.getByText('Ton brouillon est enregistré : soumets-le quand il est prêt.').first().waitFor({ timeout: 10000 })
      const note = page.getByRole('listitem', { name: /^Note « Fournitures du / })
      await note.waitFor({ timeout: 10000 })
      await note.getByRole('button', { name: 'Soumettre', exact: true }).click()
      await note.getByText('Ta note est soumise.').waitFor({ timeout: 10000 })
      await note.getByText('Soumise').first().waitFor({ timeout: 10000 })
    },
  },
  {
    // Le retour : la note soumise, que le cabinet approuve (section « Notes de frais du client » de Justificatifs).
    nom: '5.4-justificatifs-approuve-la-note-de-frais', chemin: dossier('pieces'), ecrit: ['rpc approuver_note_de_frais'],
    jouer: async (page) => {
      const praticien = (await pageDe(PRATICIEN)).page
      await porterLesNouvelles(praticien, page, 'pieces')
      await porterLesNouvelles(praticien, page, 'notes_de_frais')
      // L'écran est déjà monté (le chemin de l'étape) : relire par un autre onglet.
      await aller(page, dossier('checklist'))
      await aller(page, dossier('pieces'))
      const note = page.getByRole('listitem', { name: /^Note « Fournitures du / })
      await note.waitFor({ timeout: 15000 })
      await note.getByRole('button', { name: 'Approuver', exact: true }).click()
      await note.getByText('La note est approuvée.').waitFor({ timeout: 10000 })
    },
  },
  {
    // LES GESTES DU QUOTIDIEN QUE LE DÉROULÉ NE MONTRE PAS (18/12/2026), sous le levier `banc-demonstration-semis` (demonstrationDuBanc.ts),
    // posé ici et la page rechargée : la DERNIÈRE étape, le rechargement rendant le banc d'origine. Ce que la relecture a corrigé, rejoué.
    // Le journal du banc repart à zéro au rechargement : l'étape juge elle-même les écritures parties (pas `ecrit`, compté d'avant).
    nom: '7.1-gestes-du-quotidien', chemin: dossier('banque'),
    jouer: async (page) => {
      await page.evaluate(() => localStorage.setItem('banc-demonstration-semis', '1'))
      await page.reload()
      await page.waitForTimeout(2500)
      // Le lot des règles : le mouvement à rapprocher plutôt qu'affecter, dit au singulier, s'ouvre d'ici.
      await attendre(page, /^Affectations proposées par vos règles \(2\)$/)
      await page.locator('.main summary', { hasText: /^1 mouvement à rapprocher/ }).first().click()
      await attendre(page, /^Une règle le reconnaît, mais son justificatif/)
      await page.locator('.main li', { hasText: 'CB PHARMADEMO 15' }).getByRole('button', { name: 'Ouvrir', exact: true }).click()
      await page.locator('.fiche-mouvement').first().getByText('CB PHARMADEMO 15').first().waitFor({ timeout: 10000 })
      await fermerLePanneau(page)
      // « Réunir » : la gardée nommée avec son montant, puis une seule échéance du 10/12/2026, à la somme.
      await aller(page, dossier('cotisations'))
      await page.locator('.main tr', { hasText: '10/12/2026' }).first().getByRole('button', { name: 'Réunir…' }).click()
      const fenetre = page.getByRole('dialog').last()
      if (!/\(900,00\s€\)$/.test((await fenetre.getByRole('heading').innerText()).trim())) throw new Error('le titre de « Réunir » ne nomme pas le montant de la gardée')
      // L'échéance de la CARPIMKO (687,97 €) : l'acompte de l'Urssaf du 05/12 est aussi offert, d'un autre organisme (refusé).
      await fenetre.locator('label', { hasText: '687,97' }).locator('input[type=radio]').first().check()
      await fenetre.getByRole('button', { name: 'Réunir', exact: true }).click()
      await page.waitForTimeout(1500)
      if (await page.locator('.main tbody tr', { hasText: '10/12/2026' }).count() !== 1) throw new Error('« Réunir » laisse deux échéances du 10/12/2026')
      // La sortie d'un bien : ses lignes de calcul se lisent en casse ordinaire.
      await aller(page, dossier('immobilisations'))
      await page.locator('.main').getByRole('button', { name: 'Sortir ce bien' }).first().click()
      const sortie = page.locator('.main form[aria-label^="Sortie du registre"]').first()
      await sortie.locator('input[type=date]').fill('2026-12-15')
      await sortie.locator('input[inputmode=decimal]').first().fill('3500')
      const calcul = page.locator('.main table[aria-label^="Calcul de la sortie"] th').first()
      await calcul.waitFor({ timeout: 10000 })
      if (await calcul.evaluate((th) => getComputedStyle(th).textTransform) !== 'none') throw new Error('les lignes du calcul de la sortie sont en capitales')
      // Les frais réels : une liste de la rangée garde la largeur d'un choix lisible (à l'ordinateur).
      await aller(page, dossier('informations'))
      const vehicule = page.locator('.main').getByLabel('Véhicule', { exact: true }).first()
      await vehicule.waitFor({ timeout: 10000 })
      if (!telephone && await vehicule.evaluate((el) => el.getBoundingClientRect().width < 150)) throw new Error('le choix du véhicule aux frais réels tombe à une lettre')
      // ACD, ses réglages gardés : le téléchargement se note, et le journal le dit.
      await aller(page, dossier('ecritures'))
      await page.locator('.main').getByRole('button', { name: 'Exporter vers un logiciel comptable' }).click()
      const carte = page.locator('[aria-label="Export vers un logiciel comptable"]').first()
      await carte.getByRole('button', { name: /^Télécharger/ }).waitFor({ timeout: 15000 })
      await Promise.all([page.waitForEvent('download', { timeout: 20000 }), carte.getByRole('button', { name: /^Télécharger/ }).click()])
      await page.locator('[aria-label="Le journal des exports"]').getByText(/^Déjà exportée le /).first().waitFor({ timeout: 15000 })
      // La fiche d'une pièce : « suivant » et « précédent », puis son fichier remplacé.
      await aller(page, dossier('pieces'))
      await page.locator('.main tr.clickable').nth(1).click()
      const titre = page.locator('.fiche-piece h2, .fiche-piece h3').first()
      await titre.getByText(/^Justificatif 2 sur \d+$/).waitFor({ timeout: 10000 })
      await page.getByRole('button', { name: 'Justificatif suivant', exact: true }).click()
      await titre.getByText(/^Justificatif 3 sur \d+$/).waitFor({ timeout: 10000 })
      await page.getByRole('button', { name: 'Justificatif précédent', exact: true }).click()
      await titre.getByText(/^Justificatif 2 sur \d+$/).waitFor({ timeout: 10000 })
      await page.locator('.fiche-piece input#file').setInputFiles({
        name: 'remplacement.pdf', mimeType: 'application/pdf',
        buffer: pieceFictiveEnPdf({ tiers: 'Pharmadémo', date: '13/11/2026', ttc: '13,30' }),
      })
      await page.waitForTimeout(1500)
      await page.locator('.fiche-piece').getByRole('button', { name: 'Enregistrer sans valider', exact: true }).click()
      await page.waitForTimeout(2500)
      await page.locator('.main tr.clickable').nth(1).click()
      await page.locator('.fiche-piece').getByText('Actuel : remplacement.pdf').waitFor({ timeout: 10000 })
      const journal = await page.evaluate(() => (window.__ecrituresDuBanc ?? []).map((e) => `${e.genre}${e.table ? ` ${e.table}` : ''}`))
      for (const attendue of ['rpc supprimer_echeance_cotisation', 'rpc noter_export_vers_un_logiciel', 'upload pieces']) {
        if (!journal.includes(attendue)) throw new Error(`l’écriture « ${attendue} » n’est pas partie`)
      }
    },
    fermer: async (page) => { await page.evaluate(() => localStorage.removeItem('banc-demonstration-semis')) },
  },
]

const BRUT = /maquette|permission denied|violates|duplicate key|\[object Object\]|\bundefined\b|\bNaN\b|TypeError|ReferenceError|Cannot read prop|PGRST\d|42501|23514|P0001|\d\.\d{2}\s?(?:€|[A-Z]{3}\b)|(?<![\w-])\d{4}-\d{2}-\d{2}(?![\w-])/
// Ce qui ne doit pas paraître devant un expert-comptable : un bandeau de lecture partielle ou d'échec.
const PARTIEL = /lu(e|s|es)? en partie|lecture partielle|n’a pas pu être lu|n'a pas pu être lu|Impossible de (lire|charger)|illisibles?\b/i

const RACINE_NAVIGATEURS = '/opt/pw-browsers'
const revision = existsSync(RACINE_NAVIGATEURS)
  ? readdirSync(RACINE_NAVIGATEURS).filter((d) => /^chromium-\d+$/.test(d)).sort().pop()
  : undefined
const executable = process.env.CHROMIUM ?? (revision
  ? ['chrome-linux', 'chrome-linux64'].map((d) => `${RACINE_NAVIGATEURS}/${revision}/${d}/chrome`).find((f) => existsSync(f))
  : undefined)
// Le mandataire de l'environnement n'est JAMAIS donné au navigateur (voir l'en-tête de vitrine.mjs).
// La langue du navigateur, que le format d'un champ de date suit (jj/mm/aaaa) : ni la `locale` du contexte ni `--lang` ne la
// changent, `LANG` si — sans elle, « Début d'activité » se lisait « 03/01/2019 » pour le 1er mars 2019 (DEMO11). L'environnement
// passé au navigateur est celui du processus sans aucune variable de mandataire.
const sansMandataire = Object.fromEntries(Object.entries(process.env).filter(([nom]) => !/proxy/i.test(nom)))
const navigateur = await chromium.launch({ executablePath: executable, env: { ...sansMandataire, LANG: 'fr_FR.UTF-8', LANGUAGE: 'fr' } })

const espaces = new Map()
// Ce qu'une étape relève hors de la page (le rendu d'un PDF), compté comme ses fautes.
const etatDuRendu = []
async function pageDe(espace) {
  if (espaces.has(espace.nom)) return espaces.get(espace.nom)
  // Le navigateur de la séance est français et à l'heure de Paris : sans ces deux réglages, les champs de date (« mm/dd/yyyy ») et
  // le choix d'un fichier (« Choose Files ») paraissaient en anglais sur les captures, ce que l'interlocuteur ne verra pas.
  const contexte = await navigateur.newContext({
    viewport: { width: largeur, height: telephone ? 844 : 900 }, deviceScaleFactor: echelle, acceptDownloads: true, locale: 'fr-FR', timezoneId: 'Europe/Paris',
  })
  await contexte.addInitScript((leviers) => {
    try {
      localStorage.setItem('banc-ecritures', '1')
      localStorage.setItem('banc-demonstration', '1')
      localStorage.setItem('banc-lectures-demonstration', '1')
      for (const [cle, valeur] of Object.entries(leviers)) localStorage.setItem(cle, valeur)
    } catch { /* un cadre sans stockage */ }
  }, espace.leviers)
  const page = await contexte.newPage()
  await page.clock.setFixedTime(new Date(DATE_DEMO))
  const etat = { page, fautes: [], remarques: [], alertes: [], memo: {} }
  page.on('console', (m) => {
    if (m.type() === 'error' || (m.type() === 'warning' && /React|Warning:/.test(m.text()))) etat.fautes.push(`console (${m.type()}) : ${m.text().split('\n')[0].slice(0, 200)}`)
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
const PRATICIEN = { nom: 'praticien', leviers: { 'banc-client': '1', 'jd-precompta-dossier-actif': D } }

let fautesTotales = 0
let numero = 0
const memo = {}
for (const etape of ETAPES) {
  numero += 1
  const etat = await pageDe(etape.client ? PRATICIEN : CABINET)
  const { page } = etat
  etat.memo = memo
  etat.fautes = []
  etat.remarques = []
  etat.alertes = []
  const avant = await page.evaluate(() => window.__ecrituresDuBanc?.length ?? 0).catch(() => 0)
  if (etape.chemin) await aller(page, etape.chemin)
  try {
    await etape.jouer(page, etat)
  } catch (e) {
    const lignes = String(e?.message ?? e).split('\n')
    etat.fautes.push(`l’étape n’a pas abouti : ${lignes[0].slice(0, 260)}`)
  }
  await page.waitForTimeout(1000)
  for (const a of etat.alertes) if (BRUT.test(a)) etat.fautes.push(`message brut dans une alerte : « ${a.replace(/\s+/g, ' ').slice(0, 200)} »`)
  const releve = await page.evaluate(({ brut, partiel, depuis }) => {
    const texte = document.querySelector('.main')?.innerText ?? document.body.innerText
    const lignes = texte.split('\n')
    return {
      bruts: lignes.filter((l) => new RegExp(brut).test(l)).map((l) => l.trim().slice(0, 160)),
      partiels: lignes.filter((l) => new RegExp(partiel, 'i').test(l)).map((l) => l.trim().slice(0, 200)),
      bloques: [...document.querySelectorAll('button:disabled')].map((b) => (b.innerText || '').trim()).filter((t) => /…$/.test(t)),
      journal: (window.__ecrituresDuBanc ?? []).slice(depuis).map((e) => `${e.genre}${e.table ? ` ${e.table}` : ''}`),
    }
  }, { brut: BRUT.source, partiel: PARTIEL.source, depuis: avant })
  if (releve.journal.length) writeFileSync(`${SORTIE}${String(numero).padStart(2, '0')}-journal.txt`, releve.journal.join('\n'))
  for (const b of releve.bruts) etat.fautes.push(`message brut à l’écran : « ${b} »`)
  for (const b of releve.partiels) etat.remarques.push(`à relire (lecture partielle, échec ou illisible ?) : « ${b} »`)
  for (const b of releve.bloques) etat.fautes.push(`verrou qui ne se relâche pas : « ${b} »`)
  if (etape.ecritQuelqueChose && releve.journal.length === 0) etat.fautes.push('aucune écriture n’est partie')
  for (const attendue of etape.ecrit ?? []) {
    if (!releve.journal.includes(attendue)) etat.fautes.push(`l’écriture « ${attendue} » n’est pas partie (journal : ${releve.journal.join(', ') || 'vide'})`)
  }
  etat.fautes.push(...await mesurerLesDebordements(page, null, false))
  etat.fautes.push(...(await mesurerLesBoutons(page, null)).fautes)
  const base = `${SORTIE}${String(numero).padStart(2, '0')}-${etape.nom}`
  await page.screenshot({ path: `${base}.png` })
  if (etape.cadre) {
    try {
      await (await etape.cadre(page)).screenshot({ path: `${base}-cadre.png` })
    } catch (e) {
      etat.fautes.push(`le cadre de l’étape ne s’est pas capturé : ${String(e?.message ?? e).split('\n')[0].slice(0, 200)}`)
    }
  }
  writeFileSync(`${base}.txt`, await page.locator('.main').innerText().catch(() => ''))
  if (etape.fermer) await etape.fermer(page).catch(() => {})
  for (const f of etatDuRendu.splice(0)) etat.fautes.push(f)
  console.log(`${String(numero).padStart(2, '0')} ${etape.nom} : ${etat.fautes.length === 0 ? 'joué, rien à redire' : `${etat.fautes.length} faute(s)`}`
    + `${etat.alertes.length ? `\n   alertes : ${etat.alertes.map((a) => `« ${a.replace(/\s+/g, ' ').slice(0, 160)} »`).join(' ; ')}` : ''}`
    + etat.fautes.map((f) => `\n   FAUTE ${f}`).join('') + etat.remarques.map((r) => `\n   remarque : ${r}`).join(''))
  fautesTotales += etat.fautes.length
}
await navigateur.close()
console.log(`\n${ETAPES.length} étape(s) jouée(s) à ${largeur} px, le ${DATE_DEMO} : ${fautesTotales} faute(s).`)
process.exitCode = fautesTotales > 0 ? 1 : 0
