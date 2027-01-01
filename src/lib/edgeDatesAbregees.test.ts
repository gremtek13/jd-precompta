import { beforeAll, describe, expect, it } from 'vitest'
import { anneeEtMoisEcoules } from './format'
import { chargerFonction, mondeDeReference, muter, prechauffer, requeteDe, sourceDe, type Monde } from '../test/fonctionsEdge'

// UN MOIS ABRÉGÉ NE FAIT PLUS PERDRE LA DATE D'UNE PIÈCE (relecture adverse du 01/01/2027, edge-extract-piece-1#2). Un ticket de
// caisse ou une facture d'un site marchand imprime « 12 déc. 2026 » ; `MOIS_PAR_NOM` ne connaissait que les noms complets, et la
// date citée par le modèle comme celle du repli sur le texte brut sortait nulle (« janv. », « sept. », « oct. », « nov. » ne
// passaient que par la lecture anglaise du dernier recours). En HTTP, sur la vraie source d'extract-piece : le modèle cite la
// date telle qu'elle est imprimée, ou n'en cite aucune et le repli lit le texte de Textract.

// L'année de Paris, jamais celle de la machine (`horlogeDeLaMachineDansLesTests.test.ts`) ; l'année d'avant, pour qu'aucune date
// ne soit à venir, au 1er janvier comme au 31 décembre.
const AN = anneeEtMoisEcoules().annee - 1

const ABREVIATIONS = '  janv: 1, jan: 1, fevr: 2, fev: 2, avr: 4, juil: 7, sept: 9, sep: 9, oct: 10, nov: 11, dec: 12,\n'
const servie = () => sourceDe('extract-piece')
const sansLaCorrection = () => muter(servie(), [[ABREVIATIONS, '']])
beforeAll(() => { for (const s of [servie(), sansLaCorrection()]) prechauffer(s) })

const SANS_MONTANT = { devise: null, totalTtc: null, totalHt: null, totalTva: null }

async function dateLue(lignes: readonly string[], dateCitee: string | null, source = servie()): Promise<string | null> {
  const monde: Monde = mondeDeReference()
  monde.minuteriesImmediates = true
  monde.textract = (commande) => (commande === 'StartDocumentTextDetection' ? { JobId: 'travail-du-harnais' }
    : { JobStatus: 'SUCCEEDED', Blocks: lignes.map((Text) => ({ BlockType: 'LINE', Text, Confidence: 99 })) })
  monde.s3 = () => ({})
  monde.modele = () => ({
    content: [{ type: 'text', text: JSON.stringify({ tiers: 'Papeterie Ombrelune', date: dateCitee, ...SANS_MONTANT }) }],
    stop_reason: 'end_turn', usage: { input_tokens: 120, output_tokens: 40 },
  })
  const r = await chargerFonction('extract-piece', monde, { source })
    .appeler(requeteDe('extract-piece', { personne: 'chef', corpsBrut: new TextEncoder().encode('%PDF-1.4 ticket fictif') }))
  expect(r.statut).toBe(200)
  return (r.json as { date_piece: string | null }).date_piece
}

const ticket = (date: string) => ['PAPETERIE OMBRELUNE', `Date : ${date}`, 'Cahiers 12,00 €', 'Total TTC 12,00 €']

// Chaque abréviation usuelle, avec et sans point, et le mois qu'elle désigne.
const CAS: [string, string][] = [
  ['janv.', '01'], ['jan.', '01'], ['févr.', '02'], ['fevr.', '02'], ['fév.', '02'], ['avr.', '04'], ['juil.', '07'],
  ['sept.', '09'], ['sep.', '09'], ['oct.', '10'], ['nov.', '11'], ['déc.', '12'], ['déc', '12'], ['avr', '04'], ['juil', '07'],
]

describe('extract-piece : une date au mois abrégé', () => {
  it.each(CAS)('citée par le modèle : « 12 %s %s »', async (abrege, mois) => {
    const imprimee = `12 ${abrege} ${AN}`
    expect(await dateLue(ticket(imprimee), imprimee)).toBe(`${AN}-${mois}-12`)
  })

  it('en majuscules, derrière « 1er », et derrière le jour de la semaine', async () => {
    for (const [imprimee, attendue] of [[`12 DÉC. ${AN}`, `${AN}-12-12`], [`1er févr. ${AN}`, `${AN}-02-01`],
      [`Jeudi 3 JUIL ${AN}`, `${AN}-07-03`]] as const) {
      expect(await dateLue(ticket(imprimee), imprimee), imprimee).toBe(attendue)
    }
  })

  it('lue par le repli sur le texte brut, quand le modèle ne cite aucune date', async () => {
    expect(await dateLue(ticket(`4 avr. ${AN}`), null)).toBe(`${AN}-04-04`)
    expect(await dateLue(['PAPETERIE OMBRELUNE', `Marseille, le 12 févr. ${AN}`, 'Total TTC 12,00 €'], null)).toBe(`${AN}-02-12`)
    expect(await dateLue(ticket(`1er DÉC. ${AN}`), null)).toBe(`${AN}-12-01`)
  })

  it('une abréviation qui désigne deux mois ne se lit pas : aucune date inventée', async () => {
    // « jui » (juin ou juillet), « ma » (mars ou mai), « ju » : ni citées, ni par le repli.
    for (const abrege of ['jui.', 'jui', 'ma', 'ju.']) {
      const imprimee = `12 ${abrege} ${AN}`
      expect(await dateLue(ticket(imprimee), imprimee), imprimee).toBeNull()
      expect(await dateLue(ticket(imprimee), null), `${imprimee} (repli)`).toBeNull()
    }
  })

  it('une date abrégée à venir reste refusée', async () => {
    const imprimee = `12 déc. ${AN + 2}`
    expect(await dateLue(ticket(imprimee), imprimee)).toBeNull()
  })

  it('le défaut replanté se voit : sans les abréviations, « déc. », « févr. », « avr. » et « juil. » perdent la date', async () => {
    expect(servie()).toContain(ABREVIATIONS)
    for (const abrege of ['déc.', 'févr.', 'avr.', 'juil.']) {
      const imprimee = `12 ${abrege} ${AN}`
      expect(await dateLue(ticket(imprimee), imprimee, sansLaCorrection()), imprimee).toBeNull()
      expect(await dateLue(ticket(imprimee), null, sansLaCorrection()), `${imprimee} (repli)`).toBeNull()
    }
  })
})
