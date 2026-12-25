import { beforeAll, describe, expect, it } from 'vitest'
import { chargerFonction, mondeDeReference, muter, prechauffer, requeteDe, sourceDe, type Monde } from '../test/fonctionsEdge'

// L'ÉCHÉANCIER D'UN AVIS DE COTISATIONS SE LIT AVANT SES ÉCHÉANCES (répétition en base des gestes de janvier, 25/12/2026). Un avis
// arrive avant les prélèvements qu'il appelle : l'Urssaf envoie l'échéancier de l'année en décembre ou en janvier, la CARPIMKO joint
// à son appel une section « PRÉVISIONNEL » de l'année suivante. Les deux lectures d'extract-piece passaient chaque date par
// `toIsoDate`, qui refuse le futur (la date d'une PIÈCE n'est jamais à venir) : déposé le 20 janvier, l'avis de l'Urssaf ne
// proposait que son 5 janvier, et l'onglet Cotisations créait un échéancier d'une échéance sur douze. En HTTP, sur la vraie source,
// Textract rendant le texte d'un avis inventé de l'année qui suit l'horloge ; la date d'une facture à venir reste refusée.

const AN = new Date().getFullYear() + 1
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const URSSAF = ['URSSAF', `ÉCHÉANCIER DE COTISATIONS ${AN}`, 'Date', 'Régularisation', 'Cotisations provisionnelles', 'Montant restant à payer',
  ...MOIS.flatMap((m) => [`05 ${m}`, '0,00 €', '312,00 €', '312,00 €'])]
const CARPIMKO = ['CARPIMKO', 'Appel de cotisations', `10 JANVIER ${AN - 1}  380,00 EUROS`, 'ÉCHÉANCIER PRÉVISIONNEL',
  `10 JANVIER ${AN}  400,00 EUROS`, `10 FÉVRIER ${AN}  400,00 EUROS`, `10 MARS ${AN}  400,00 EUROS`]
const FACTURE_A_VENIR = ['FACTURE N° 12', 'Papeterie Ombrelune', `Date : 03/02/${AN + 1}`, 'Total TTC 45,90 €']

const CORRECTION = '    const date = dateDuCalendrier(+annee, +mois, +m[1])\n'
const servie = () => sourceDe('extract-piece')
// Le défaut, replanté : la lecture de l'Urssaf repasse par `toIsoDate` et son refus du futur.
const sansLaCorrection = () => muter(servie(), [[CORRECTION, '    const date = toIsoDate(+annee, +mois, +m[1])\n']])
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

  it('le défaut replanté se voit : l’échéancier de l’Urssaf perd ses mois à venir', async () => {
    expect(servie()).toContain(CORRECTION)
    const lu = await lire(URSSAF, { tiers: 'URSSAF', ...SANS_CHAMP }, sansLaCorrection())
    expect(lu.lecture_cotisation.echeances.length).toBeLessThan(12)
  })
})
