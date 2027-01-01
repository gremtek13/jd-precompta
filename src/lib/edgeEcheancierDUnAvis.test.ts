import { beforeAll, describe, expect, it } from 'vitest'
import { anneeEtMoisEcoules, aujourdHuiAParis } from './format'
import { chargerFonction, mondeDeReference, muter, prechauffer, requeteDe, sourceDe, type Monde } from '../test/fonctionsEdge'

// L'ÉCHÉANCIER D'UN AVIS DE COTISATIONS SE LIT AVANT SES ÉCHÉANCES (répétition en base des gestes de janvier, 25/12/2026). Un avis
// arrive avant les prélèvements qu'il appelle : l'Urssaf envoie l'échéancier de l'année en décembre ou en janvier, la CARPIMKO joint
// à son appel une section « PRÉVISIONNEL » de l'année suivante. Les deux lectures d'extract-piece passaient chaque date par
// `toIsoDate`, qui refuse le futur (la date d'une PIÈCE n'est jamais à venir) : déposé le 20 janvier, l'avis de l'Urssaf ne
// proposait que son 5 janvier, et l'onglet Cotisations créait un échéancier d'une échéance sur douze. En HTTP, sur la vraie source,
// Textract rendant le texte d'un avis inventé de l'année qui suit l'horloge ; la date d'une facture à venir reste refusée.

// L'année de Paris, jamais celle de la machine (`horlogeDeLaMachineDansLesTests.test.ts`).
const AN = anneeEtMoisEcoules().annee + 1
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const URSSAF = ['URSSAF', `ÉCHÉANCIER DE COTISATIONS ${AN}`, 'Date', 'Régularisation', 'Cotisations provisionnelles', 'Montant restant à payer',
  ...MOIS.flatMap((m) => [`05 ${m}`, '0,00 €', '312,00 €', '312,00 €'])]
const CARPIMKO = ['CARPIMKO', 'Appel de cotisations', `10 JANVIER ${AN - 1}  380,00 EUROS`, 'ÉCHÉANCIER PRÉVISIONNEL',
  `10 JANVIER ${AN}  400,00 EUROS`, `10 FÉVRIER ${AN}  400,00 EUROS`, `10 MARS ${AN}  400,00 EUROS`]
const FACTURE_A_VENIR = ['FACTURE N° 12', 'Papeterie Ombrelune', `Date : 03/02/${AN + 1}`, 'Total TTC 45,90 €']

const CORRECTION = '    const date = dateDuCalendrier(+annee, +mois, +m[1])\n'
const CORRECTION_EN_LIGNE = '    const date = mois ? dateDuCalendrier(+m[3], +mois, +m[1]) : null\n'
const servie = () => sourceDe('extract-piece')
// Le défaut, replanté sur les DEUX lectures (relecture adverse du 25/12/2026 : seule celle de l'Urssaf l'était, et la CARPIMKO
// pouvait rechuter sans un mot) : elles repassent par `toIsoDate` et son refus du futur.
const sansLaCorrection = () => muter(servie(), [
  [CORRECTION, '    const date = toIsoDate(+annee, +mois, +m[1])\n'],
  [CORRECTION_EN_LIGNE, '    const date = mois ? toIsoDate(+m[3], +mois, +m[1]) : null\n'],
])
beforeAll(() => { for (const s of [servie(), sansLaCorrection()]) prechauffer(s) })

async function lire(lignes: readonly string[], citation: Record<string, string | null>, source = servie()) {
  const monde: Monde = mondeDeReference()
  monde.minuteriesImmediates = true
  monde.textract = (commande) => (commande === 'StartDocumentTextDetection' ? { JobId: 'travail-du-harnais' }
    : { JobStatus: 'SUCCEEDED', Blocks: lignes.map((Text) => ({ BlockType: 'LINE', Text, Confidence: 99 })) })
  monde.s3 = () => ({})
  monde.modele = () => ({ content: [{ type: 'text', text: JSON.stringify(citation) }], stop_reason: 'end_turn', usage: { input_tokens: 120, output_tokens: 40 } })
  const r = await chargerFonction('extract-piece', monde, { source })
    .appeler(requeteDe('extract-piece', { personne: 'chef', corpsBrut: new TextEncoder().encode('%PDF-1.4 avis fictif') }))
  expect(r.statut).toBe(200)
  return r.json as { date_piece: string | null; lecture_cotisation: { echeances: { date: string; montant: number; previsionnel: boolean }[] } }
}
const SANS_CHAMP = { date: null, devise: null, totalTtc: null, totalHt: null, totalTva: null }

describe('extract-piece : l’échéancier d’un avis de cotisations', () => {
  it('l’avis de l’Urssaf de l’année qui vient rend ses douze échéances', async () => {
    const lu = await lire(URSSAF, { tiers: 'URSSAF', ...SANS_CHAMP })
    expect(lu.lecture_cotisation.echeances).toEqual(MOIS.map((_, i) => ({ date: `${AN}-${String(i + 1).padStart(2, '0')}-05`, montant: 312, previsionnel: false })))
  })

  it('la section « PRÉVISIONNEL » de la CARPIMKO rend ses échéances à venir, marquées', async () => {
    const lu = await lire(CARPIMKO, { tiers: 'CARPIMKO', ...SANS_CHAMP })
    expect(lu.lecture_cotisation.echeances).toEqual([
      { date: `${AN - 1}-01-10`, montant: 380, previsionnel: false },
      { date: `${AN}-01-10`, montant: 400, previsionnel: true },
      { date: `${AN}-02-10`, montant: 400, previsionnel: true },
      { date: `${AN}-03-10`, montant: 400, previsionnel: true },
    ])
  })

  it('la date d’une pièce à venir reste refusée', async () => {
    const lu = await lire(FACTURE_A_VENIR, { tiers: 'Papeterie Ombrelune', date: `03/02/${AN + 1}`, devise: '€', totalTtc: '45,90 €', totalHt: null, totalTva: null })
    expect(lu.date_piece).toBeNull()
  })

  it('le défaut replanté se voit : l’Urssaf et la CARPIMKO perdent leurs échéances à venir', async () => {
    expect(servie()).toContain(CORRECTION)
    expect(servie()).toContain(CORRECTION_EN_LIGNE)
    const urssaf = await lire(URSSAF, { tiers: 'URSSAF', ...SANS_CHAMP }, sansLaCorrection())
    expect(urssaf.lecture_cotisation.echeances).toEqual([])
    const carpimko = await lire(CARPIMKO, { tiers: 'CARPIMKO', ...SANS_CHAMP }, sansLaCorrection())
    // L'appel du 10 janvier de l'année en cours est lui-même à venir du 1er au 9 janvier (établi le 01/01/2027, la première suite
    // jouée en janvier) : le refus du futur replanté l'emporte alors avec les autres, et il ne reste rien.
    const appelDejaPasse = `${AN - 1}-01-10` <= aujourdHuiAParis()
    expect(carpimko.lecture_cotisation.echeances).toEqual(appelDejaPasse ? [{ date: `${AN - 1}-01-10`, montant: 380, previsionnel: false }] : [])
  })

  // LES BORDS (relecture adverse du 25/12/2026) : `dateDuCalendrier` ne retire QUE le refus du futur. Le calendrier reste juge (un
  // 30 février, un 31 avril, un jour 00, un 29 février d'une année commune), l'année tient sur quatre chiffres de 1000 à 9999, et
  // les deux lectures ne lisent qu'un mois en lettres françaises suivi d'une année à quatre chiffres (ou celle de l'en-tête) : ni
  // année à deux chiffres, ni date numérique « 02/10 » à l'américaine. Les dates viennent du texte lu par Textract, jamais du
  // modèle. Aucune borne d'année n'est posée : une année lointaine (2999) passe, l'onglet Cotisations la montre avant tout clic.
  it('le calendrier reste juge des deux lectures ; aucune borne d’année n’est posée', async () => {
    const enLigne = ['CARPIMKO', 'Appel de cotisations', '30 FÉVRIER 2028  400,00 EUROS', '31 AVRIL 2028  400,00 EUROS',
      '00 JANVIER 2028  400,00 EUROS', '29 FÉVRIER 2029  400,00 EUROS', '29 FÉVRIER 2028  401,00 EUROS',
      '10 JANVIER 0999  400,00 EUROS', '10 JANVIER 28  400,00 EUROS', '10 MARS 2999  402,00 EUROS']
    const lu = await lire(enLigne, { tiers: 'CARPIMKO', ...SANS_CHAMP })
    expect(lu.lecture_cotisation.echeances).toEqual([
      { date: '2028-02-29', montant: 401, previsionnel: false },
      { date: '2999-03-10', montant: 402, previsionnel: false },
    ])
    const parLignes = ['URSSAF', 'ÉCHÉANCIER DE COTISATIONS 2029', 'Date', 'Régularisation', 'Cotisations provisionnelles', 'Montant restant à payer',
      '30 février', '0,00 €', '312,00 €', '312,00 €', '31 avril', '0,00 €', '312,00 €', '312,00 €',
      '00 mai', '0,00 €', '312,00 €', '312,00 €', '05 juin', '0,00 €', '313,00 €', '313,00 €']
    const luU = await lire(parLignes, { tiers: 'URSSAF', ...SANS_CHAMP })
    expect(luU.lecture_cotisation.echeances).toEqual([{ date: '2029-06-05', montant: 313, previsionnel: false }])
  })
})
