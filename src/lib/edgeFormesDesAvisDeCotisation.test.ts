import { beforeAll, describe, expect, it } from 'vitest'
import { chargerFonction, mondeDeReference, prechauffer, requeteDe, sourceDe, type Monde } from '../test/fonctionsEdge'

// LES FORMES DES AVIS DE COTISATIONS, LUES PAR EXTRACT-PIECE (25/12/2026). Le premier dossier réel est un praticien de santé
// (Urssaf et une caisse de retraite : CARPIMKO, CARMF, CARCDSF). Les deux lectures de l'échéancier (« en ligne », la suite
// « jour MOIS année montant EUROS » de la CARPIMKO ; « par lignes », le tableau de l'Urssaf) sont des expressions régulières sur le
// texte que Textract rend : ce qui n'est pas sûr se TAIT, l'onglet Cotisations le dit et le cabinet saisit. Les textes ci-dessous
// sont FICTIFS, bâtis d'après ce que les caisses publient de leur calendrier (Urssaf : le mensuel au 5 ou au 20, le trimestriel
// aux 5 février, mai, août et novembre ; CARPIMKO : le 10 de janvier à octobre, ou deux prélèvements semestriels ; CARMF :
// l'acompte avant le 28 février, le solde avant le 31 août, ou le 5 de chaque mois) — aucun avis réel n'en a fourni la mise en
// page : la forme exacte se vérifie sur le premier avis réel. Les années sont fixes : aucune lecture ne refuse le futur.

const servie = () => sourceDe('extract-piece')
beforeAll(() => prechauffer(servie()))

type Echeance = { date: string; montant: number; previsionnel: boolean }
async function lire(lignes: readonly string[], tiers: string): Promise<Echeance[]> {
  const monde: Monde = mondeDeReference()
  monde.minuteriesImmediates = true
  monde.textract = (commande) => (commande === 'StartDocumentTextDetection' ? { JobId: 'travail-du-harnais' }
    : { JobStatus: 'SUCCEEDED', Blocks: lignes.map((Text) => ({ BlockType: 'LINE', Text, Confidence: 99 })) })
  monde.s3 = () => ({})
  monde.modele = () => ({ content: [{ type: 'text', text: JSON.stringify({ tiers, date: null, devise: null, totalTtc: null, totalHt: null, totalTva: null }) }], stop_reason: 'end_turn', usage: { input_tokens: 120, output_tokens: 40 } })
  const r = await chargerFonction('extract-piece', monde, { source: servie() })
    .appeler(requeteDe('extract-piece', { personne: 'chef', corpsBrut: new TextEncoder().encode('%PDF-1.4 avis fictif') }))
  expect(r.statut).toBe(200)
  return (r.json as { lecture_cotisation: { echeances: Echeance[] } }).lecture_cotisation.echeances
}
const ferme = (date: string, montant: number): Echeance => ({ date, montant, previsionnel: false })
const EN_TETE_URSSAF = ['Date', 'Régularisation', 'Cotisations provisionnelles', 'Montant restant à payer']
const ligneUrssaf = (jour: string, regul: string, provision: string, reste: string) => [jour, regul, provision, reste]
const MOIS_CARPIMKO = ['JANVIER', 'FÉVRIER', 'MARS', 'AVRIL', 'MAI', 'JUIN', 'JUILLET', 'AOÛT', 'SEPTEMBRE', 'OCTOBRE']

describe('extract-piece : les formes des avis de cotisations', () => {
  it('Urssaf, mensuel au 20 : douze échéances, la ligne « Total » et la date d’édition hors de la lecture', async () => {
    const mois = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
    const lu = await lire(['URSSAF', 'Votre échéancier', 'ÉCHÉANCIER DE COTISATIONS 2027', 'Le 15 décembre 2026', ...EN_TETE_URSSAF,
      ...mois.flatMap((m) => ligneUrssaf(`20 ${m}`, '0,00 €', '298,00 €', '298,00 €')), 'Total', '0,00 €', '3 576,00 €', '3 576,00 €'], 'URSSAF')
    expect(lu).toEqual(mois.map((_, i) => ferme(`2027-${String(i + 1).padStart(2, '0')}-20`, 298)))
  })

  it('Urssaf, trimestriel : les 5 février, mai, août et novembre', async () => {
    const lu = await lire(['URSSAF', 'ÉCHÉANCIER DE COTISATIONS 2027', ...EN_TETE_URSSAF,
      ...['février', 'mai', 'août', 'novembre'].flatMap((m) => ligneUrssaf(`05 ${m}`, '0,00 €', '894,00 €', '894,00 €')),
      'Total', '0,00 €', '3 576,00 €', '3 576,00 €'], 'URSSAF')
    expect(lu).toEqual([ferme('2027-02-05', 894), ferme('2027-05-05', 894), ferme('2027-08-05', 894), ferme('2027-11-05', 894)])
  })

  // Le reste à payer négatif (une régularisation créditrice) ou nul ne se remplace plus par la provision : rien n'est prélevé
  // ce jour-là. La provision ne se prend qu'à la place d'un « / » (le mois déjà réglé), ou d'une cellule absente.
  it('Urssaf, régularisation : un reste nul ou négatif ne propose rien, le « / » garde la provision', async () => {
    const lu = await lire(['URSSAF', 'Régularisation de vos cotisations 2025', 'ÉCHÉANCIER DE COTISATIONS 2026', ...EN_TETE_URSSAF,
      ...ligneUrssaf('05 mai', '/', '290,00 €', '/'), ...ligneUrssaf('05 juin', '-150,00 €', '290,00 €', '140,00 €'),
      ...ligneUrssaf('05 juillet', '-400,00 €', '290,00 €', '-110,00 €'), ...ligneUrssaf('05 août', '-290,00 €', '290,00 €', '0,00 €'),
      ...ligneUrssaf('05 septembre', '0,00 €', '290,00 €', '110,00 € CR')], 'URSSAF')
    expect(lu).toEqual([ferme('2026-05-05', 290), ferme('2026-06-05', 140)])
  })

  // Une cellule vide que Textract ne rend pas (la régularisation d'un mois sans régularisation) : la ligne a deux montants, et
  // le second, celui que la lecture prend, est le reste à payer. Le cas tenait avant ; il tient encore.
  it('Urssaf : une ligne à deux montants garde son second', async () => {
    const lu = await lire(['URSSAF', 'ÉCHÉANCIER DE COTISATIONS 2027', ...EN_TETE_URSSAF,
      '05 février', '894,00 €', '894,00 €', '05 mai', '894,00 €', '894,00 €', 'Total', '1 788,00 €', '1 788,00 €'], 'URSSAF')
    expect(lu).toEqual([ferme('2027-02-05', 894), ferme('2027-05-05', 894)])
  })

  // RELECTURE ADVERSE DU 25/12/2026 : la dernière ligne d'un tableau à deux montants, suivie d'un texte qui n'est ni une date ni
  // « Total » (un pied de tableau, une phrase), perdait son échéance — l'ancienne lecture la rendait. Une ligne sans chiffre
  // n'est pas une cellule : la cellule est absente. « Néant » et un tiret, eux, sont le reste à payer : rien n'est proposé.
  it('Urssaf : la dernière ligne à deux montants, suivie d’un texte, garde son second', async () => {
    for (const pied of ['Montant total', 'Les montants sont exprimés en euros']) {
      const lu = await lire(['URSSAF', 'ÉCHÉANCIER DE COTISATIONS 2027', ...EN_TETE_URSSAF,
        '05 février', '894,00 €', '894,00 €', '05 mai', '894,00 €', '894,00 €', pied], 'URSSAF')
      expect(lu).toEqual([ferme('2027-02-05', 894), ferme('2027-05-05', 894)])
    }
    const neant = await lire(['URSSAF', 'ÉCHÉANCIER DE COTISATIONS 2027', ...EN_TETE_URSSAF,
      ...ligneUrssaf('05 février', '-894,00 €', '894,00 €', 'Néant'), ...ligneUrssaf('05 mai', '-894,00 €', '894,00 €', '-'),
      ...ligneUrssaf('05 août', '0,00 €', '894,00 €', '894,00 €')], 'URSSAF')
    expect(neant).toEqual([ferme('2027-08-05', 894)])
  })

  // L'année d'un tableau de l'Urssaf n'est que celle de son en-tête. Deux en-têtes d'années différentes, ou un mois qui recule
  // (décembre puis janvier, une année à cheval), et l'année de chaque ligne n'est plus sûre : la lecture se tait.
  it('Urssaf : deux années d’en-tête, ou une année à cheval, se taisent', async () => {
    const deuxAnnees = await lire(['URSSAF', 'ÉCHÉANCIER DE COTISATIONS 2026', ...EN_TETE_URSSAF,
      ...ligneUrssaf('05 novembre', '0,00 €', '290,00 €', '290,00 €'), ...ligneUrssaf('05 décembre', '0,00 €', '290,00 €', '290,00 €'),
      'ÉCHÉANCIER DE COTISATIONS 2027', ...ligneUrssaf('05 janvier', '0,00 €', '310,00 €', '310,00 €')], 'URSSAF')
    expect(deuxAnnees).toEqual([])
    const aCheval = await lire(['URSSAF', 'ÉCHÉANCIER DE COTISATIONS 2027', ...EN_TETE_URSSAF,
      ...ligneUrssaf('20 décembre', '0,00 €', '290,00 €', '290,00 €'), ...ligneUrssaf('20 janvier', '0,00 €', '310,00 €', '310,00 €')], 'URSSAF')
    expect(aCheval).toEqual([])
    // Le même en-tête répété en haut de chaque page ne trouble rien.
    const repete = await lire(['URSSAF', 'ÉCHÉANCIER DE COTISATIONS 2027', ...EN_TETE_URSSAF, ...ligneUrssaf('20 janvier', '0,00 €', '310,00 €', '310,00 €'),
      'ÉCHÉANCIER DE COTISATIONS 2027', ...ligneUrssaf('20 février', '0,00 €', '310,00 €', '310,00 €')], 'URSSAF')
    expect(repete).toEqual([ferme('2027-01-20', 310), ferme('2027-02-20', 310)])
  })

  // CARPIMKO, mensuel : la date d'édition, le solde antérieur, la date limite et le total, imprimés sous la même forme « jour
  // MOIS année montant EUROS » que les échéances, ne se proposent plus — jugés à ce qui les précède SUR LEUR LIGNE seule, jamais
  // à un en-tête d'une autre ligne (« DATES LIMITES DE PAIEMENT » au-dessus du tableau ne tait aucune échéance).
  it('CARPIMKO, mensuel : dix échéances, ni solde, ni date limite, ni total, ni date d’édition', async () => {
    const lu = await lire(['CARPIMKO', 'APPEL DE COTISATIONS 2027', 'Édité le 15 DÉCEMBRE 2026', '1 900,00 EUROS',
      'Solde antérieur au 31 DÉCEMBRE 2026 120,00 EUROS', 'TOTAL DES COTISATIONS 2027 3 800,00 EUROS',
      'Date limite de paiement : 31 JANVIER 2027 3 800,00 EUROS', 'ÉCHÉANCIER', 'DATES LIMITES DE PAIEMENT MONTANTS',
      ...MOIS_CARPIMKO.map((m) => `10 ${m} 2027 380,00 EUROS`), 'Total à payer au 10 OCTOBRE 2027 3 800,00 EUROS'], 'CARPIMKO')
    expect(lu).toEqual(MOIS_CARPIMKO.map((_, i) => ferme(`2027-${String(i + 1).padStart(2, '0')}-10`, 380)))
  })

  // RELECTURE ADVERSE DU 25/12/2026 : « SOLDE » taisait aussi le solde PRÉLEVÉ, une échéance que l'ancienne lecture rendait. Un
  // solde n'est tu que sans « prélev… » sur sa ligne ; un total, une date limite, une édition, un cumul ou un arrêté le restent.
  it('CARPIMKO : « solde … prélevé le » est une échéance, « solde antérieur » non, « total prélevé » non plus', async () => {
    const lu = await lire(['CARPIMKO', 'Solde antérieur au 31 DÉCEMBRE 2026 120,00 EUROS',
      'Solde de régularisation prélevé le 05 NOVEMBRE 2026 450,00 EUROS', 'Total prélevé au 10 OCTOBRE 2026 3 800,00 EUROS',
      '10 OCTOBRE 2026 380,00 EUROS'], 'CARPIMKO')
    expect(lu).toEqual([ferme('2026-11-05', 450), ferme('2026-10-10', 380)])
  })

  it('CARPIMKO, « prélèvement le … » : les deux échéances, jamais deux fois la même', async () => {
    const lu = await lire(['CARPIMKO', 'Prélèvement le 10 JANVIER 2027 380,00 EUROS', 'Prélèvement le 10 FÉVRIER 2027 380,00 EUROS',
      'Récapitulatif', '10 JANVIER 2027 380,00 EUROS'], 'CARPIMKO')
    expect(lu).toEqual([ferme('2027-01-10', 380), ferme('2027-02-10', 380)])
  })

  // RELECTURE ADVERSE DU 26/12/2026 (extract-piece-2#2) : « ÉDIT » se trouvait dans « CRÉDIT » et « MÉDITERRANÉE » — une vraie
  // échéance prélevée sur un compte au nom d'une banque se taisait. « Édit » ne compte qu'en début de mot.
  it('CARPIMKO, un prélèvement nommé par sa banque reste une échéance ; « Édité le » et « édition » restent tus', async () => {
    const lu = await lire(['CARPIMKO', 'APPEL DE COTISATIONS 2027', 'Édité le 15 DÉCEMBRE 2026 1 900,00 EUROS',
      'Prélèvement Crédit Agricole le 10 JANVIER 2027 380,00 EUROS', 'Prélèvement CIC Méditerranée le 10 FÉVRIER 2027 380,00 EUROS',
      'édition du 16 DÉCEMBRE 2026 1 900,00 EUROS'], 'CARPIMKO')
    expect(lu).toEqual([ferme('2027-01-10', 380), ferme('2027-02-10', 380)])
  })

  it('CARPIMKO, semestriel : les 25 mars et 25 septembre, sans le total à payer', async () => {
    const lu = await lire(['CARPIMKO', 'APPEL DE COTISATIONS 2027', 'Prélèvements semestriels', '25 MARS 2027 1 900,00 EUROS',
      '25 SEPTEMBRE 2027 1 900,00 EUROS', 'Total à payer au 25 SEPTEMBRE 2027 3 800,00 EUROS'], 'CARPIMKO')
    expect(lu).toEqual([ferme('2027-03-25', 1900), ferme('2027-09-25', 1900)])
  })

  // Une ligne de Textract qui réunit deux cellules : le libellé qui compte est celui qui suit le dernier montant de la ligne.
  it('CARPIMKO : une ligne qui porte un total puis une échéance garde l’échéance', async () => {
    const lu = await lire(['CARPIMKO', 'TOTAL 3 800,00 EUROS 10 JANVIER 2027 380,00 EUROS', '10 FÉVRIER 2027 380,00 EUROS 0,00 EUROS'], 'CARPIMKO')
    expect(lu).toEqual([ferme('2027-01-10', 380), ferme('2027-02-10', 380)])
  })

  // Un montant nul n'est pas une échéance.
  it('CARPIMKO : une ligne à zéro ne se propose pas', async () => {
    const lu = await lire(['CARPIMKO', '10 JANVIER 2027 380,00 EUROS', '10 FÉVRIER 2027 0,00 EUROS'], 'CARPIMKO')
    expect(lu).toEqual([ferme('2027-01-10', 380)])
  })

  // Le prévisionnel de la CARPIMKO, sans son accent (une lecture qui l'a perdu), reste marqué.
  it('CARPIMKO : « PREVISIONNEL » sans accent marque la suite', async () => {
    const lu = await lire(['CARPIMKO', '10 OCTOBRE 2026 380,00 EUROS', 'ECHEANCIER PREVISIONNEL', '10 JANVIER 2027 400,00 EUROS'], 'CARPIMKO')
    expect(lu).toEqual([ferme('2026-10-10', 380), { date: '2027-01-10', montant: 400, previsionnel: true }])
  })

  // CARMF et CARCDSF : leurs avis publics ne montrent pas la forme de leur échéancier. Une date numérique ou un montant en « € »
  // ne se lit pas : la lecture se tait plutôt que de deviner, et l'onglet Cotisations dit l'avis lu sans échéance.
  it('CARMF et CARCDSF, sous une forme que les lectures ne connaissent pas : rien', async () => {
    expect(await lire(['CARMF', 'Appel de cotisations 2027 — acompte', 'Montant de l’acompte : 1 850,00 €', 'à régler avant le 28/02/2027'], 'CARMF')).toEqual([])
    expect(await lire(['CARMF', 'Échéancier de prélèvements', '05/01/2027 310,00 €', '05/02/2027 310,00 €'], 'CARMF')).toEqual([])
    expect(await lire(['CARCDSF', 'Appel de cotisations 2027', '15 JANVIER 2027 420,00 €', '15 AVRIL 2027 420,00 €'], 'CARCDSF')).toEqual([])
  })
})
