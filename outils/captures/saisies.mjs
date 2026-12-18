// LES CHAMPS DE NOMBRE TAPÉS AU CLAVIER, DANS UN VRAI NAVIGATEUR (18/12/2026). Une soixantaine de champs de montant, de taux et de
// quantité sont passés le 18/12/2026 à `components/ChampNombre.tsx`, lus par `lib/saisieDecimale.ts` : un champ texte, jamais
// `<input type="number">`, que Chromium lit dans la langue de son INTERFACE — sous un Chrome qui n'est pas en français, « 45,90 »
// y devenait 4590, sans erreur. Les tests d'écran (jsdom) n'ont ni clavier ni langue d'interface : ce banc tape, champ par champ, sous
// un Chromium lancé en `fr-FR` puis en `en-US` (`--lang`, la locale du contexte et `LANG` : les trois à la fois), et relit dans le
// faux Supabase ce qui PART — l'argument de la fonction, la valeur de la ligne écrite (`window.__requetesDuBanc`, voir
// fauxSupabase.ts), jamais l'écran.
//
// Pour chaque parcours (`PARCOURS`) et chaque saisie (`SAISIES`, ou celles du parcours) :
//   - une saisie lue part avec le nombre exact attendu (« 45,90 » → 45.9, « 1 234,56 » → 1234.56) ;
//   - « 45.90 » : la règle commune prend le point comme séparateur décimal (lib/saisieDecimale.ts) — il part 45.9 ;
//   - une saisie refusée (« 12 50 ») : la raison se lit sous le champ, ni Entrée dans le champ ni le bouton d'envoi ne font rien partir — aucune écriture,
//     sur aucune table ni par aucune fonction —, et le banc dit si le bouton est désactivé ou seulement sans effet.
// Et chaque formulaire PRÉ-REMPLI (`PREREMPLIS`), enregistré sans toucher à son nombre, renvoie le nombre lu.
//
//   npx vite --config outils/captures/vite.config.ts --port 5211   # le banc (voir vitrine.mjs) ; `BANC_PORT=5211` ici
//   BANC_PORT=5211 node outils/captures/saisies.mjs                # les deux langues ; échoue sur le moindre écart
//   SAISIES=caisse node outils/captures/saisies.mjs                # les seuls parcours dont le nom commence ainsi
//   LANGUES=en-US node outils/captures/saisies.mjs                 # une seule langue
//
// Importé (src/lib/saisiesDuBanc.test.ts), le fichier ne prête que ses listes : rien ne se lance, et `playwright-core` ne se charge
// qu'à l'exécution. Ne JAMAIS donner au navigateur le mandataire de l'environnement (en-tête de vitrine.mjs) : toute requête hors du
// banc est coupée. Ce qu'il ne joue pas : Safari (macOS, iOS) et son clavier à virgule, que l'environnement n'a pas.
import { existsSync, readdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const LANGUES = ['fr-FR', 'en-US']
// Ce qu'un `<input type="number">` lit de « 45,90 » sous chaque langue d'interface (le témoin, ci-dessous) : l'anglais reproduit le défaut.
export const TEMOIN_DE_LA_LANGUE = { 'fr-FR': 45.9, 'en-US': 4590 }

// Les saisies communes : la règle de `lireLaSaisie` (deux décimales au plus pour un montant).
export const SAISIES = [
  { tape: '45,90', part: 45.9 },
  { tape: '1 234,56', part: 1234.56 },
  { tape: '45.90', part: 45.9 },
  { tape: '12 50', part: null },
]

// Les leviers du faux Supabase (voir gestes.mjs) : le praticien du cabinet infirmier, avec « Caisse ».
const LEVIERS_DU_PRATICIEN = { 'banc-client': '1', 'banc-client-caisse': '1', 'jd-precompta-dossier-actif': 'd1' }

const ligneDeFacture = (page, texte) => page.locator('tr.clickable', { hasText: texte }).first()

// Une facture du dossier assujetti (d7), saisie à la main : le prix est le champ éprouvé, la quantité 1,5 et le taux 5,5 tapés avec.
async function factureOuverte(page) {
  await page.getByRole('button', { name: '+ Nouvelle facture', exact: true }).click()
  await page.locator('#tiers-nom').fill('Saisie Fictive SARL')
  await page.locator('#type-client').selectOption('assujetti')
  await page.locator('#tiers-siren').fill('555123454')
  await page.locator('#tiers-adresse').fill('3 rue Fictive\n69003 Lyon')
  await page.locator('#nature-operation').selectOption('services')
  await page.locator('#date-echeance').fill(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10))
  await page.locator('td[data-libelle="Désignation"] input').first().fill('Séance fictive')
  await taper(page.locator('td[data-libelle="Qté"] input').first(), '1,5')
  await taper(page.locator('td[data-libelle="TVA %"] input').first(), '5,5')
}
async function devisOuvert(page) {
  await page.getByRole('tab', { name: 'Devis', exact: true }).click()
  await page.getByRole('button', { name: '+ Nouveau devis', exact: true }).click()
  await page.locator('#devis-client').fill('Saisie Fictive SARL')
  await page.locator('#devis-type').selectOption('assujetti')
  await page.locator('#devis-siren').fill('555123454')
  await page.locator('#devis-adresse').fill('8 rue Fictive\n13100 Aix-en-Provence')
  await page.locator('#devis-objet').fill('Prestations fictives')
  await page.locator('#devis-nature').selectOption('services')
  await page.getByLabel('Désignation de la ligne 1').fill('Séance fictive')
  await taper(page.getByLabel('Quantité de la ligne 1'), '1,5')
  await taper(page.getByLabel('Taux de TVA de la ligne 1'), '5,5')
}
const premiereLigne = (v) => (Array.isArray(v?.p_lignes) ? v.p_lignes[0] : undefined)

// L'onglet TVA de l'atelier (d7) ouvert sur une période qui PRÉCÈDE son ouverture, qui se saisit à la main (« TVA nette de la
// période ») : le banc n'a d'à-nouveaux que pour d1, une ligne d'ouverture au 01/01/2025 est versée à d7 avant l'ouverture de
// l'onglet, par la passerelle du faux (`__ajoutsAuBanc`), et la période choisie est le quatrième trimestre 2024.
async function tvaALaMain(page) {
  await page.evaluate(() => window.__ajoutsAuBanc('a_nouveaux', [{
    id: 'an-saisies', dossier_id: 'd7', date: '2025-01-01', compte: '512000', compte_origine: '512000', libelle: 'Banque', sens: 'debit',
    montant: 100, source_nom: 'balance-2024.csv', source_empreinte: '0'.repeat(64), created_at: '2025-01-15T08:00:00Z',
  }]))
  await page.evaluate(() => { window.location.hash = '#/dossiers/d7/tva' })
  await page.locator('#tva-annee').waitFor({ timeout: 30000 })
  await page.locator('#tva-annee').selectOption('2024')
  await page.locator('#tva-periode').selectOption({ label: '4e trimestre 2024' }).catch(async () => {
    const options = await page.locator('#tva-periode option').allInnerTexts()
    await page.locator('#tva-periode').selectOption({ index: options.length - 1 })
  })
  await page.locator('#tva-montant').waitFor({ timeout: 10000 })
}

// UN PARCOURS : la page (`chemin`, ses `leviers`, sa `largeur`), ce qui se remplit avant le champ (`preparer`), le champ (`champ`),
// le bouton qui envoie (`bouton`), l'écriture attendue (`cible` : `rpc <fonction>` ou `<insert|update> <table>`), le nombre qu'elle
// porte (`lire`), et la règle du champ, nommée pour le rapport (`regle`). `saisies` remplace les saisies communes quand la règle du
// champ en diffère (un seuil entier, une part signée).
export const PARCOURS = [
  {
    nom: 'caisse/cabinet', chemin: '#/dossiers/d1/caisse', regle: 'REGLES_DU_MONTANT_DE_CAISSE (MONTANT_SIGNE)',
    preparer: async (page) => {
      const f = page.getByRole('form', { name: 'Saisie d’une opération' })
      await f.waitFor({ timeout: 30000 })
      await f.locator('#caisse-genre').selectOption('apport')
      await f.locator('#caisse-date').fill('2026-09-24')
    },
    champ: (page) => page.locator('#caisse-montant'),
    bouton: (page) => page.getByRole('form', { name: 'Saisie d’une opération' }).getByRole('button', { name: 'Enregistrer', exact: true }),
    cible: 'rpc enregistrer_operation_caisse', lire: (v) => v.p_montant,
  },
  {
    nom: 'caisse/ma-caisse-390', chemin: '#/ma-caisse', largeur: 390, leviers: LEVIERS_DU_PRATICIEN, regle: 'REGLES_DU_MONTANT_DE_CAISSE (MONTANT_SIGNE)',
    preparer: async (page) => {
      await page.locator('#caisse-mois').waitFor({ timeout: 30000 })
      await page.locator('#caisse-mois').selectOption('9')
      await page.locator('#caisse-genre').selectOption('apport')
      await page.locator('#caisse-date').fill('2026-09-24')
    },
    champ: (page) => page.locator('#caisse-montant'),
    bouton: (page) => page.getByRole('button', { name: 'Enregistrer', exact: true }).first(),
    cible: 'rpc enregistrer_operation_caisse', lire: (v) => v.p_montant,
  },
  {
    nom: 'encaissement', chemin: '#/dossiers/d7/factures', regle: 'REGLES_D_UN_MONTANT_ENCAISSE (MONTANT_POSITIF)',
    preparer: async (page) => {
      const { gesteDeLigne } = await import('./menuDeLigne.mjs')
      await ligneDeFacture(page, 'F2026-0007').waitFor({ timeout: 30000 })
      await gesteDeLigne(ligneDeFacture(page, 'F2026-0007'), 'Encaissements').click()
      await page.locator('#encaissement-date').fill('2026-10-12')
      await page.locator('#encaissement-moyen').selectOption('virement')
    },
    champ: (page) => page.locator('#encaissement-montant'),
    bouton: (page) => page.getByRole('button', { name: 'Enregistrer l’encaissement', exact: true }),
    cible: 'rpc enregistrer_encaissement', lire: (v) => v.p_montant,
  },
  {
    nom: 'facture/ligne', chemin: '#/dossiers/d7/factures', regle: 'PRIX_SIGNE (quantité QUANTITE_SIGNEE, taux TAUX_DE_TVA)',
    preparer: async (page) => {
      await page.getByRole('button', { name: '+ Nouvelle facture', exact: true }).waitFor({ timeout: 30000 })
      await factureOuverte(page)
    },
    champ: (page) => page.locator('td[data-libelle="PU HT"] input').first(),
    bouton: (page) => page.getByRole('button', { name: 'Enregistrer le brouillon', exact: true }),
    cible: 'rpc enregistrer_facture', lire: (v) => premiereLigne(v)?.prix_unitaire_ht,
    avec: (v) => ({ quantite: premiereLigne(v)?.quantite, taux_tva: premiereLigne(v)?.taux_tva }), avecAttendu: { quantite: 1.5, taux_tva: 5.5 },
  },
  {
    nom: 'devis/ligne', chemin: '#/dossiers/d7/factures', regle: 'REGLES_D_UNE_LIGNE_DE_DEVIS (PRIX_SIGNE, QUANTITE_SIGNEE, TAUX_DE_TVA)',
    preparer: async (page) => {
      await page.getByRole('tab', { name: 'Devis', exact: true }).waitFor({ timeout: 30000 })
      await devisOuvert(page)
    },
    champ: (page) => page.getByLabel('Prix unitaire HT de la ligne 1'),
    bouton: (page) => page.getByRole('button', { name: 'Enregistrer le brouillon', exact: true }),
    cible: 'rpc enregistrer_devis', lire: (v) => premiereLigne(v)?.prix_unitaire_ht,
    avec: (v) => ({ quantite: premiereLigne(v)?.quantite, taux_tva: premiereLigne(v)?.taux_tva }), avecAttendu: { quantite: 1.5, taux_tva: 5.5 },
  },
  {
    nom: 'identite/capital', chemin: '#/dossiers/d8/informations', regle: 'REGLES_DU_CAPITAL (MONTANT_POSITIF)',
    preparer: async (page) => { await page.locator('#identite-capital').waitFor({ timeout: 30000 }) },
    champ: (page) => page.locator('#identite-capital'),
    bouton: (page) => page.locator('.card', { has: page.locator('#identite-capital') }).first().getByRole('button', { name: 'Enregistrer', exact: true }),
    cible: 'update dossiers', lire: (v) => v.capital,
  },
  {
    nom: 'sortie/prix', chemin: '#/dossiers/d1/immobilisations', regle: 'REGLES_D_UN_MONTANT_DE_SORTIE (MONTANT_POSITIF)',
    preparer: async (page) => {
      const { panneauFerme } = await import('./ecrituresLibres.mjs')
      const ligne = page.locator('tr', { hasText: 'Fauteuil de soins' })
      await ligne.first().waitFor({ timeout: 30000 })
      await panneauFerme(page)
      await ligne.getByRole('button', { name: 'Sortir ce bien', exact: true }).first().click()
      await page.getByLabel(/^Date de sortie/).fill('2026-09-01')
    },
    champ: (page) => page.getByLabel(/^Prix de cession/),
    bouton: (page) => page.getByRole('button', { name: 'Sortir du registre', exact: true }),
    cible: 'insert sorties_d_immobilisations', lire: (v) => v.prix,
  },
  {
    nom: 'tva/tva-nette', chemin: '#/dossiers/d7/informations', regle: 'MONTANT_SIGNE',
    preparer: tvaALaMain,
    champ: (page) => page.locator('#tva-montant'),
    bouton: (page) => page.getByRole('button', { name: 'Enregistrer la déclaration', exact: true }),
    cible: 'rpc enregistrer_declaration_tva', lire: (v) => v.p_tva_declaree,
  },
  {
    nom: 'cotisations/part-de-regularisation', chemin: '#/dossiers/d1/cotisations', regle: 'REGLES_DE_LA_PART (signée, au centime)',
    saisies: [
      { tape: '-45,90', part: -45.9 },
      { tape: '\u2212 1 234,56', part: -1234.56 },
      { tape: '\u221245.90', part: -45.9 },
      { tape: '1 234,56', part: 1234.56 },
      { tape: '-12 50', part: null },
    ],
    preparer: async (page) => {
      await page.locator('#appele').waitFor({ timeout: 30000 })
      await page.locator('#echeance').fill('2026-03-15')
      await taper(page.locator('#appele'), '2 000,00')
      // Une part ne se dit que d'une provisionnelle ou d'un acompte (lib/regularisationDesCotisations.ts).
      await page.locator('#ajout-organisme').selectOption('urssaf')
      await page.locator('#ajout-annee-payee').fill('2026')
      await page.locator('#ajout-nature').selectOption('provisionnelle')
    },
    champ: (page) => page.locator('#ajout-part'),
    bouton: (page) => page.getByRole('button', { name: 'Ajouter', exact: true }),
    cible: 'insert cotisations_declarees', lire: (v) => (Array.isArray(v) ? v[0] : v)?.part_regularisation,
    avec: (v) => ({ montant_appele: (Array.isArray(v) ? v[0] : v)?.montant_appele }), avecAttendu: { montant_appele: 2000 },
  },
  {
    // Le seuil n'est pas un `ChampNombre` : un entier de points, lu par `seuilDeLaSaisie` (lib/hausseDuChiffreDAffaires.ts), un à
    // quatre chiffres, sans séparateur ni décimale — « 45,90 » et « 45.90 » se refusent par SA règle, et rien ne part.
    nom: 'seuil-du-chiffre-d-affaires', chemin: '#/dossiers/d1/informations', regle: 'entier de 1 à 4 chiffres (seuilDeLaSaisie)',
    saisies: [
      { tape: '25', part: 25 },
      { tape: '45,90', part: null },
      { tape: '45.90', part: null },
      { tape: '1 234,56', part: null },
      { tape: '12 50', part: null },
    ],
    preparer: async (page) => { await page.locator('input[id$="-hausse"]').first().waitFor({ timeout: 30000 }) },
    champ: (page) => page.locator('input[id$="-hausse"]').first(),
    bouton: (page) => page.locator('input[id$="-hausse"]').first().locator('xpath=following::button[1]'),
    refus: (page) => page.locator('form', { has: page.locator('input[id$="-hausse"]') }).first().locator('xpath=following-sibling::p[contains(@class,"error-text")]'),
    cible: 'rpc regler_seuil_du_chiffre_d_affaires', lire: (v) => v.p_seuil,
  },
]

// LES FORMULAIRES PRÉ-REMPLIS, enregistrés sans toucher à leur nombre : `ouvrir` remplit le reste (ou rouvre la ligne), `attendu` est
// le nombre lu en base (ou tapé avant), qui doit repartir tel quel.
export const PREREMPLIS = [
  {
    nom: 'prerempli/capital-d8', chemin: '#/dossiers/d8/informations',
    ouvrir: async (page) => {
      await page.locator('#identite-capital').waitFor({ timeout: 30000 })
      await page.locator('#identite-adresse').fill('1 rue des Essais\n69001 Lyon')
    },
    bouton: (page) => page.locator('.card', { has: page.locator('#identite-capital') }).first().getByRole('button', { name: 'Enregistrer', exact: true }),
    cible: 'update dossiers', lire: (v) => v.capital, attendu: 150000,
  },
  {
    nom: 'prerempli/capital-d5', chemin: '#/dossiers/d5/informations',
    ouvrir: async (page) => {
      await page.locator('#identite-capital').waitFor({ timeout: 30000 })
      await page.locator('#identite-adresse').fill('1 rue des Essais\n13100 Aix-en-Provence')
    },
    bouton: (page) => page.locator('.card', { has: page.locator('#identite-capital') }).first().getByRole('button', { name: 'Enregistrer', exact: true }),
    cible: 'update dossiers', lire: (v) => v.capital, attendu: 9999999999999.99,
  },
  {
    nom: 'prerempli/caisse-remplacer', chemin: '#/dossiers/d1/caisse',
    ouvrir: async (page) => {
      const ligne = page.locator('tr', { hasText: '59,50 €' }).filter({ has: page.getByRole('button', { name: 'Remplacer', exact: true }) }).first()
      await ligne.waitFor({ timeout: 30000 })
      await ligne.getByRole('button', { name: 'Remplacer', exact: true }).click()
    },
    bouton: (page) => page.getByRole('form', { name: 'Saisie d’une opération' }).getByRole('button', { name: 'Remplacer', exact: true }),
    cible: 'rpc remplacer_operation_caisse', lire: (v) => Math.abs(v.p_montant), attendu: 59.5,
  },
  {
    // Un brouillon de facture enregistré (1,5 × 45,90 à 5,5 %), rouvert, réenregistré sans y toucher : ses trois nombres reviennent.
    nom: 'prerempli/facture-rouverte', chemin: '#/dossiers/d7/factures',
    ouvrir: async (page) => {
      await page.getByRole('button', { name: '+ Nouvelle facture', exact: true }).waitFor({ timeout: 30000 })
      await factureOuverte(page)
      await taper(page.locator('td[data-libelle="PU HT"] input').first(), '45,90')
      await page.getByRole('button', { name: 'Enregistrer le brouillon', exact: true }).click()
      await ligneDeFacture(page, 'Saisie Fictive').getByText('Brouillon', { exact: true }).waitFor({ timeout: 10000 })
      await ligneDeFacture(page, 'Saisie Fictive').locator('td').nth(2).click()
      await page.locator('td[data-libelle="PU HT"] input').first().waitFor({ timeout: 10000 })
    },
    bouton: (page) => page.getByRole('button', { name: 'Enregistrer le brouillon', exact: true }),
    cible: 'rpc enregistrer_facture',
    lire: (v) => premiereLigne(v)?.prix_unitaire_ht, attendu: 45.9,
    avec: (v) => ({ quantite: premiereLigne(v)?.quantite, taux_tva: premiereLigne(v)?.taux_tva }), avecAttendu: { quantite: 1.5, taux_tva: 5.5 },
  },
  {
    // L'échéance du 05/08/2026 (520,00 € appelés, dont 48,50 € de CSG-CRDS), rouverte par « Modifier » : sa date seule changée.
    nom: 'prerempli/echeance-modifiee', chemin: '#/dossiers/d1/cotisations',
    ouvrir: async (page) => {
      const ligne = page.locator('tr', { hasText: '05/08/2026' }).filter({ has: page.getByRole('button', { name: 'Modifier', exact: true }) }).first()
      await ligne.waitFor({ timeout: 30000 })
      await ligne.getByRole('button', { name: 'Modifier', exact: true }).click()
      await page.locator('#modifier-echeance').fill('2026-08-06')
    },
    bouton: (page) => page.getByRole('dialog').getByRole('button', { name: 'Enregistrer', exact: true }),
    cible: 'update cotisations_declarees', lire: (v) => v.montant_csg_crds, attendu: 48.5,
    avec: (v) => ({ montant_appele: v.montant_appele }), avecAttendu: { montant_appele: 520 },
  },
  {
    // Le crédit reporté de la CA3 proposée (le troisième trimestre de d7), tiré de la déclaration d'avant, enregistré tel quel. La
    // déclaration du deuxième trimestre est réécrite dans la page (`__ajoutsAuBanc`) pour reporter 300,30 − 100,10, que le calcul en
    // flottant donne 200.20000000000002 : le champ doit dire « 200,2 » et ne pas retenir l'enregistrement (relecture du 18/12/2026) ;
    // la ligne 22 se porte à l'euro (`Math.round`, lib/declarationTva.ts), c'est 200 qui part — la règle de la CA3, pas celle du champ.
    nom: 'prerempli/tva-credit-reporte', chemin: '#/dossiers/d7/informations',
    ouvrir: async (page) => {
      await page.waitForFunction(() => typeof window.__tableDuBanc === 'function', null, { timeout: 30000 })
      await page.evaluate(() => {
        const dt2 = window.__tableDuBanc('declarations_tva').find((d) => d.id === 'dt2')
        window.__ajoutsAuBanc('declarations_tva', [{ ...dt2, credit_anterieur: 300.3, tva_declaree: 100.1, remboursement_demande: 0 }])
        window.location.hash = '#/dossiers/d7/tva'
      })
      await page.locator('#tva-credit').waitFor({ timeout: 30000 })
    },
    bouton: (page) => page.getByRole('button', { name: /^Enregistrer/ }).last(),
    cible: 'rpc enregistrer_declaration_tva', lire: (v) => v.p_credit_anterieur, attendu: 200,
    champ: (page) => page.locator('#tva-credit'), ecran: '200,2',
  },
]

// Taper au clavier, comme une personne : le champ vidé, puis chaque caractère (un « − » typographique compris).
export async function taper(champ, texte) {
  await champ.click()
  await champ.press('ControlOrMeta+a')
  await champ.press('Backspace')
  await champ.pressSequentially(texte)
}

const ECRITURES = new Set(['insert', 'update', 'upsert', 'delete'])
const estLaCible = (r, cible) => `${r.genre} ${r.cible}` === cible
// Une écriture partie : toute écriture sur une table, et la fonction visée.
const estUneEcriture = (r, cible) => ECRITURES.has(r.genre) || estLaCible(r, cible)

// Le nombre parti, tel que la requête le porte (1234.56), pour le rapport.
const dit = (v) => JSON.stringify(v)

async function lancer() {
  const { chromium } = await import('playwright-core')
  const BASE = `http://127.0.0.1:${process.env.BANC_PORT ?? 5199}/`
  const RACINE_NAVIGATEURS = '/opt/pw-browsers'
  const revision = existsSync(RACINE_NAVIGATEURS)
    ? readdirSync(RACINE_NAVIGATEURS).filter((d) => /^chromium-\d+$/.test(d)).sort().pop()
    : undefined
  const executable = process.env.CHROMIUM ?? (revision
    ? ['chrome-linux', 'chrome-linux64'].map((d) => `${RACINE_NAVIGATEURS}/${revision}/${d}/chrome`).find((f) => existsSync(f))
    : undefined)
  const prefixe = process.env.SAISIES ?? ''
  const langues = process.env.LANGUES ? process.env.LANGUES.split(',') : LANGUES
  const fautes = []
  const tableau = []

  for (const langue of langues) {
    // La langue de l'INTERFACE (`--lang` et `LANG`), qui décidait de la lecture d'un `<input type="number">`, et celle du contexte.
    const navigateur = await chromium.launch({
      executablePath: executable, args: [`--lang=${langue}`],
      env: { ...process.env, LANG: `${langue.replace('-', '_')}.UTF-8`, LANGUAGE: langue.replace('-', '_'), HTTPS_PROXY: '', HTTP_PROXY: '', https_proxy: '', http_proxy: '' },
    })
    // LE TÉMOIN DE LA LANGUE : un `<input type="number">` nu, dans ce navigateur, lit « 45,90 » comme la langue de l'interface le veut —
    // 45.9 en français, 4590 en anglais (le défaut d'origine). Sans lui, une passe « en-US » qui ne changerait rien à la lecture d'un
    // nombre passerait pour juste : le banc serait aveugle, et le dirait vert.
    {
      const contexte = await navigateur.newContext({ locale: langue })
      const page = await contexte.newPage()
      await page.setContent('<input id="temoin" type="number" step="any">')
      await page.locator('#temoin').pressSequentially('45,90')
      const lu = await page.evaluate(() => document.querySelector('#temoin').valueAsNumber)
      const attendu = TEMOIN_DE_LA_LANGUE[langue]
      const ligne = `${langue} témoin : « 45,90 » dans un <input type="number"> → ${lu}${attendu === undefined ? '' : ` (attendu ${attendu})`}`
      if (attendu !== undefined && lu !== attendu) fautes.push(ligne)
      console.log(`${fautes.at(-1) === ligne ? 'FAUX' : 'ok  '} ${ligne}`)
      await contexte.close()
    }
    const ouvrirLaPage = async (chemin, largeur, leviers) => {
      const contexte = await navigateur.newContext({ locale: langue, timezoneId: 'Europe/Paris', viewport: { width: largeur, height: 900 } })
      await contexte.route(/^https?:\/\//, (r) => (r.request().url().startsWith(BASE) ? r.continue() : r.abort()))
      await contexte.addInitScript((l) => { for (const [k, v] of Object.entries(l)) localStorage.setItem(k, v) }, { 'banc-ecritures': '1', ...leviers })
      const page = await contexte.newPage()
      page.on('dialog', (d) => { void d.accept() })
      await page.goto(`${BASE}${chemin}`)
      return { contexte, page }
    }
    const requetes = (page) => page.evaluate(() => window.__requetesDuBanc ?? [])
    // La requête visée, partie depuis la position `depuis` : attendue jusqu'à cinq secondes.
    const partie = async (page, depuis, cible, attendre) => {
      const fin = Date.now() + (attendre ? 5000 : 900)
      for (;;) {
        const nouvelles = (await requetes(page)).slice(depuis)
        if (attendre && nouvelles.some((r) => estLaCible(r, cible))) return nouvelles
        if (Date.now() > fin) return nouvelles
        await page.waitForTimeout(150)
      }
    }

    for (const p of PARCOURS.filter((x) => x.nom.startsWith(prefixe))) {
      for (const s of p.saisies ?? SAISIES) {
        const { contexte, page } = await ouvrirLaPage(p.chemin, p.largeur ?? 1440, p.leviers ?? {})
        let ligne = `${langue} ${p.nom} « ${s.tape} »`
        try {
          await p.preparer(page)
          const champ = p.champ(page)
          await taper(champ, s.tape)
          await champ.blur()
          const ecran = await champ.inputValue()
          const bouton = p.bouton(page)
          const desactive = await bouton.isDisabled()
          const depuis = (await requetes(page)).length
          // Une saisie refusée : Entrée dans le champ d'abord (la soumission implicite d'un formulaire, que jsdom ne joue pas), puis le clic.
          if (s.part === null) await champ.press('Enter')
          if (!desactive) await bouton.click()
          const nouvelles = await partie(page, depuis, p.cible, s.part !== null)
          const visee = nouvelles.filter((r) => estLaCible(r, p.cible))
          if (s.part === null) {
            const refus = p.refus ? p.refus(page) : page.locator('.champ-nombre-refus')
            const raison = (await refus.count()) > 0 && (await refus.first().isVisible()) ? (await refus.first().innerText()) : null
            const ecrites = nouvelles.filter((r) => estUneEcriture(r, p.cible))
            const juste = raison !== null && ecrites.length === 0
            ligne += ` → refusée${desactive ? ' (bouton désactivé)' : ' (bouton actif, sans effet)'}, ${ecrites.length} écriture partie`
              + `${raison ? ` — « ${raison.slice(0, 90)} »` : ' — AUCUNE RAISON SOUS LE CHAMP'}`
            tableau.push({ langue, parcours: p.nom, tape: s.tape, parti: 'rien', desactive })
            if (!juste) fautes.push(ligne)
          } else {
            const valeur = visee.length === 1 ? p.lire(visee[0].valeurs) : undefined
            const avec = p.avec && visee.length === 1 ? p.avec(visee[0].valeurs) : null
            const avecJuste = !p.avec || (avec && Object.entries(p.avecAttendu).every(([k, v]) => avec[k] === v))
            const juste = visee.length === 1 && valeur === s.part && avecJuste && ecran === s.tape
            ligne += ` → écran « ${ecran} », parti ${visee.length === 1 ? dit(valeur) : `${visee.length} fois`}`
              + `${avec ? ` ${JSON.stringify(avec)}` : ''}`
            tableau.push({ langue, parcours: p.nom, tape: s.tape, parti: valeur })
            if (!juste) fautes.push(ligne)
          }
        } catch (e) {
          ligne += ` → ÉCHEC DU PARCOURS : ${String(e?.message ?? e).split('\n')[0]}`
          fautes.push(ligne)
        }
        console.log(`${fautes.at(-1) === ligne ? 'FAUX' : 'ok  '} ${ligne}`)
        await contexte.close()
      }
    }

    for (const p of PREREMPLIS.filter((x) => x.nom.startsWith(prefixe))) {
      const { contexte, page } = await ouvrirLaPage(p.chemin, 1440, {})
      let ligne = `${langue} ${p.nom}`
      try {
        await p.ouvrir(page)
        const attendu = p.attendu
        const ecran = p.ecran === undefined ? null : await p.champ(page).inputValue()
        if (ecran !== null && ecran !== p.ecran) throw new Error(`le champ pré-rempli dit « ${ecran} », pas « ${p.ecran} »`)
        const depuis = (await requetes(page)).length
        const bouton = p.bouton(page)
        if (await bouton.isDisabled()) throw new Error('le bouton d’enregistrement est désactivé sur le formulaire pré-rempli')
        await bouton.click()
        const visee = (await partie(page, depuis, p.cible, true)).filter((r) => estLaCible(r, p.cible))
        const valeur = visee.length >= 1 ? p.lire(visee.at(-1).valeurs) : undefined
        const avec = p.avec && visee.length >= 1 ? p.avec(visee.at(-1).valeurs) : null
        const avecJuste = !p.avec || (avec && Object.entries(p.avecAttendu).every(([k, v]) => avec[k] === v))
        ligne += ` → attendu ${dit(attendu)}, parti ${visee.length >= 1 ? dit(valeur) : 'rien'}${avec ? ` ${JSON.stringify(avec)}` : ''}`
        if (!(visee.length >= 1 && valeur === attendu && avecJuste)) fautes.push(ligne)
      } catch (e) {
        ligne += ` → ÉCHEC DU PARCOURS : ${String(e?.message ?? e).split('\n')[0]}`
        fautes.push(ligne)
      }
      console.log(`${fautes.at(-1) === ligne ? 'FAUX' : 'ok  '} ${ligne}`)
      await contexte.close()
    }
    await navigateur.close()
  }

  if (fautes.length > 0) {
    console.error(`\n${fautes.length} faute${fautes.length > 1 ? 's' : ''} :\n${fautes.join('\n')}`)
    process.exit(1)
  }
  console.log(`Aucune faute (${tableau.length} saisies, ${langues.join(' et ')}).`)
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) await lancer()
