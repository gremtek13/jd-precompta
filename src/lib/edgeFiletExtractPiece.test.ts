import { beforeAll, describe, expect, it } from 'vitest'
import { CONTRATS, jouerScenario, type Contexte, type Scenario } from '../test/contratsFonctions'
import { chargerFonction, decrire, depensesDe, mondeDeReference, prechauffer, requeteDe, sourceDe, type Monde } from '../test/fonctionsEdge'

// FILET DU 01/01/2027 — EXTRACT-PIECE (lot edge-E04 du relevé adverse des Edge Functions). Des modifications de la SOURCE que nul
// test ne voyait : le compteur des lectures directes qui ne répond pas laissait passer la lecture (edge-lecture-appelant#1) ; la
// classification rendue n'était jamais vérifiée hors de « facture » (edge-lecture-refus#1) ; le saut de la citation faute de temps
// (edge-lecture-refus#2) et la lecture sans texte qui ne part pas au modèle (edge-lecture-refus#3) ; et quatre règles de
// l'échéancier d'un avis de cotisations — ni cumul, ni arrêté (#1), deux échéances du même jour gardées (#2), ni doublon dans le
// tableau de l'Urssaf (#3), ni provision à zéro (#4) : CLAUDE.md, « ni total, ni solde, ni date limite, ni date d'édition […] ni
// zéro ni doublon ». Chaque cas, en HTTP sur la vraie source servie, devant un monde factice ; les textes des avis sont FICTIFS.

const contexte: Contexte = { entetesDuNavigateur: [] }
const EXTRACT = CONTRATS.find((c) => c.slug === 'extract-piece')!
const scenario = (nom: string): Scenario => {
  const s = EXTRACT.scenarios.find((x) => x.nom === nom)
  if (!s) throw new Error(`le scénario « ${nom} » manque au contrat d’extract-piece`)
  return s
}
const servie = () => sourceDe('extract-piece')
beforeAll(() => prechauffer(servie()))

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])
const SANS_CHAMP = { tiers: null, date: null, devise: null, totalTtc: null, totalHt: null, totalTva: null }
const reponseDuModele = (citation: Record<string, string | null>) =>
  ({ content: [{ type: 'text', text: JSON.stringify(citation) }], stop_reason: 'end_turn', usage: { input_tokens: 120, output_tokens: 40 } })
const lignesLues = (lignes: readonly string[]) => lignes.map((Text) => ({ BlockType: 'LINE', Text, Confidence: 99 }))
const journal = (m: Monde) => m.journaux.map((j) => j.texte)

/** Un monde où Textract rend ces lignes (image comme PDF) et où le modèle cite ce qu'on lui donne. */
function mondeQuiLit(lignes: readonly string[], options: { avanceALaLecture?: number; citation?: Record<string, string | null> } = {}): Monde {
  const monde = mondeDeReference()
  monde.minuteriesImmediates = true
  monde.s3 = () => ({})
  monde.textract = (commande) => {
    if (commande === 'StartDocumentTextDetection') return { JobId: 'travail-du-harnais' }
    // La lecture d'une image coûte le temps dit : l'horloge de la fonction avance pendant Textract.
    if (commande === 'DetectDocumentText') monde.decalageHorloge += options.avanceALaLecture ?? 0
    return { JobStatus: 'SUCCEEDED', Blocks: lignesLues(lignes) }
  }
  monde.modele = () => reponseDuModele(options.citation ?? SANS_CHAMP)
  return monde
}

async function appeler(monde: Monde, corps: Uint8Array<ArrayBuffer>) {
  return chargerFonction('extract-piece', monde, { source: servie() }).appeler(requeteDe('extract-piece', { personne: 'chef', corpsBrut: corps }))
}

// ── edge-lecture-appelant#1 : un compteur qui ne répond pas ─────────────────────────────────────────────────────────────────────
// La connexion au compteur tombe (la demande rejette, comme un `fetch` qui lève) : le `catch` de `refusDuPlafondDesLectures` doit
// rendre 503, AVANT tout client AWS. Une garde qui rendrait `null` là ferait lire à l'aveugle, sans rien compter. Le monde fait
// tomber la demande en LEVANT à la lecture du compteur — le corps factice de la fonction SQL lève, la promesse de l'appel rejette.
const compteurQuiTombe = () => new Proxy({}, { get() { throw new Error('connexion au compteur perdue') } }) as Record<string, number>

describe('extract-piece : un compteur qui ne répond pas, 503 avant Textract', () => {
  it('le compteur des lectures directes injoignable : 503, son refus, aucun client AWS, rien dépensé', async () => {
    const { monde, r, fonction } = await jouerScenario(EXTRACT, scenario('une image : Textract puis le modèle, et le tiers cité revient à l’écran'), contexte, {
      source: servie(), apres: (m) => { m.lecturesDirectes = compteurQuiTombe() },
    })
    expect(r.statut).toBe(503)
    expect((r.json as { error: string }).error)
      .toBe('Le compteur des lectures automatiques n\'a pas répondu : la lecture n\'est pas faite, recommencer dans un instant.')
    expect(fonction.source).toContain((r.json as { error: string }).error)
    expect(depensesDe(monde.journal).map(decrire)).toEqual([])
    expect(monde.journal.some((e) => e.genre === 'client-aws')).toBe(false)
    expect(journal(monde)).toContain('[extract-piece] compteur des lectures directes injoignable')
  })

  it('le compteur des pages de la réception injoignable (clé secrète) : 503, aucun client AWS, rien dépensé', async () => {
    const { monde, r } = await jouerScenario(EXTRACT, scenario('un PDF numérisé d’un bordereau (lu par la clé secrète de receive-email) : S3 et Textract, le fichier retiré de S3, aucun modèle'), contexte, {
      source: servie(), apres: (m) => { m.pagesDuJour = compteurQuiTombe() },
    })
    expect(r.statut).toBe(503)
    expect(depensesDe(monde.journal).map(decrire)).toEqual([])
    expect(monde.journal.some((e) => e.genre === 'client-aws')).toBe(false)
    expect(journal(monde)).toContain('[extract-piece] compteur des pages de la réception injoignable')
  })
})

// ── edge-lecture-refus#1 : la classification rendue ───────────────────────────────────────────────────────────────────────────
// Le seul cas du contrat qui la lit attend « facture » : une classification figée à « facture » passait. receive-email range par
// elle un relevé ou un appel de cotisation hors des pièces.
describe('extract-piece : la classification rendue est celle du document lu', () => {
  it.each([
    ['releve_bancaire', ['Banque fictive Orvelune', 'RELEVÉ DE COMPTE', 'Période du 01/11/2026 au 30/11/2026', 'VIR SEPA Quelvandre 50,00']],
    ['cotisation', ['URSSAF', 'Appel de cotisations 2027', 'Montant à régler 312,00 €']],
    ['attestation', ['ATTESTATION DE VIGILANCE', 'Organisme fictif Brelquin', 'délivrée le 15/12/2026']],
    ['facture', ['FACTURE', 'Papeterie Ombrelune', 'Total TTC 45,90 €']],
  ])('%s', async (attendue, lignes) => {
    const monde = mondeQuiLit(lignes)
    const r = await appeler(monde, PNG)
    expect(r.statut).toBe(200)
    expect(depensesDe(monde.journal).map(decrire)).toEqual(['AWS textract DetectDocumentText', 'modèle'])
    expect((r.json as { classification: string }).classification).toBe(attendue)
  })
})

// ── edge-lecture-refus#2 : la citation sautée faute de temps ─────────────────────────────────────────────────────────────────────
// Le mur de la plateforme à 150 s, la marge de la réponse à 10 s, le budget de la citation à 30 s : après 112 s de lecture il reste
// 28 s, le modèle n'est pas appelé et la réponse le dit ; après 105 s il en reste 35, il l'est. Un seuil abaissé (la moitié du
// budget, ou moins la marge) appellerait le modèle à 28 s, et son appel serait coupé par le mur.
describe('extract-piece : la citation sautée quand le temps manque', () => {
  it('112 s de lecture : aucun modèle, le texte rendu, le saut dit dans la réponse et au journal', async () => {
    const monde = mondeQuiLit(['FACTURE', 'Papeterie Ombrelune', 'Total TTC 45,90 €'], { avanceALaLecture: 112_000 })
    const r = await appeler(monde, PNG)
    expect(r.statut).toBe(200)
    expect(depensesDe(monde.journal).map(decrire)).toEqual(['AWS textract DetectDocumentText'])
    const corps = r.json as { _citation_erreur?: string; texte_ocr: string }
    expect(corps._citation_erreur).toMatch(/^temps insuffisant après la lecture OCR \(2[78] s restantes\)$/)
    expect(corps.texte_ocr).toContain('Papeterie Ombrelune')
    expect(journal(monde).some((t) => t.startsWith('[extract-piece] citation non rendue — temps insuffisant'))).toBe(true)
  })

  it('le témoin : 105 s de lecture, le modèle est appelé', async () => {
    const monde = mondeQuiLit(['FACTURE', 'Papeterie Ombrelune', 'Total TTC 45,90 €'], { avanceALaLecture: 105_000 })
    const r = await appeler(monde, PNG)
    expect(r.statut).toBe(200)
    expect(depensesDe(monde.journal).map(decrire)).toEqual(['AWS textract DetectDocumentText', 'modèle'])
    expect((r.json as { _citation_erreur?: string })._citation_erreur).toBeUndefined()
  })
})

// ── edge-lecture-refus#3 : une lecture sans texte ne part pas au modèle ───────────────────────────────────────────────────────────
describe('extract-piece : une lecture sans texte ne part pas au modèle', () => {
  it('Textract ne rend aucune ligne : 200, aucun modèle, un texte vide, une confiance basse', async () => {
    const monde = mondeQuiLit([])
    const r = await appeler(monde, PNG)
    expect(r.statut).toBe(200)
    expect(depensesDe(monde.journal).map(decrire)).toEqual(['AWS textract DetectDocumentText'])
    const corps = r.json as { texte_ocr: string; confiance: string; _citation_erreur?: string }
    expect(corps.texte_ocr).toBe('')
    expect(corps.confiance).toBe('basse')
    expect(corps._citation_erreur).toBeUndefined()
    expect(journal(monde).some((t) => t.includes('citation'))).toBe(false)
  })
})

// ── edge-lecture-echeancier#1 à #4 : l'échéancier d'un avis de cotisations ─────────────────────────────────────────────────────────
type Echeance = { date: string; montant: number; previsionnel: boolean }
async function echeancesLues(lignes: readonly string[], tiers: string): Promise<Echeance[]> {
  const monde = mondeQuiLit(lignes, { citation: { ...SANS_CHAMP, tiers } })
  const r = await appeler(monde, new TextEncoder().encode('%PDF-1.4 avis fictif'))
  expect(r.statut).toBe(200)
  return (r.json as { lecture_cotisation: { echeances: Echeance[] } }).lecture_cotisation.echeances
}
const ferme = (date: string, montant: number): Echeance => ({ date, montant, previsionnel: false })
const EN_TETE_URSSAF = ['Date', 'Régularisation', 'Cotisations provisionnelles', 'Montant restant à payer']
const ligneUrssaf = (jour: string, regul: string, provision: string, reste: string) => [jour, regul, provision, reste]

describe('extract-piece : l’échéancier d’un avis — ni cumul, ni arrêté, ni doublon, ni zéro', () => {
  it('CARPIMKO (#1) : un cumul prélevé et une situation arrêtée (avec ou sans accent) ne se proposent pas', async () => {
    const lu = await echeancesLues(['CARPIMKO', 'Cumul prélevé au 31 MARS 2027 1 140,00 EUROS',
      'Situation de compte arrêtée au 31 DÉCEMBRE 2026 120,00 EUROS', 'Compte arrete au 30 JUIN 2027 50,00 EUROS',
      '10 JANVIER 2027 380,00 EUROS'], 'CARPIMKO')
    expect(lu).toEqual([ferme('2027-01-10', 380)])
  })

  it('CARPIMKO (#2) : deux échéances le même jour, de montants différents, restent deux ; le récapitulatif ne les redouble pas', async () => {
    const lu = await echeancesLues(['CARPIMKO', 'APPEL DE COTISATIONS 2027', 'Régime de base 10 JANVIER 2027 250,00 EUROS',
      'Régime complémentaire 10 JANVIER 2027 130,00 EUROS', 'Récapitulatif', '10 JANVIER 2027 250,00 EUROS'], 'CARPIMKO')
    expect(lu).toEqual([ferme('2027-01-10', 250), ferme('2027-01-10', 130)])
  })

  it('Urssaf (#3) : une ligne redite en haut d’une seconde page ne se propose qu’une fois', async () => {
    const lu = await echeancesLues(['URSSAF', 'ÉCHÉANCIER DE COTISATIONS 2027', ...EN_TETE_URSSAF,
      ...ligneUrssaf('05 mai', '0,00 €', '312,00 €', '312,00 €'), ...ligneUrssaf('05 juin', '0,00 €', '312,00 €', '312,00 €'),
      'ÉCHÉANCIER DE COTISATIONS 2027', ...ligneUrssaf('05 juin', '0,00 €', '312,00 €', '312,00 €'),
      ...ligneUrssaf('05 juillet', '0,00 €', '312,00 €', '312,00 €')], 'URSSAF')
    expect(lu).toEqual([ferme('2027-05-05', 312), ferme('2027-06-05', 312), ferme('2027-07-05', 312)])
  })

  it('Urssaf (#4) : une provision à zéro sous un reste « / » ne devient pas une échéance de 0 €', async () => {
    const lu = await echeancesLues(['URSSAF', 'ÉCHÉANCIER DE COTISATIONS 2027', ...EN_TETE_URSSAF,
      ...ligneUrssaf('05 janvier', '/', '0,00 €', '/'), ...ligneUrssaf('05 février', '/', '310,00 €', '/'),
      ...ligneUrssaf('05 mars', '0,00 €', '310,00 €', '310,00 €')], 'URSSAF')
    expect(lu).toEqual([ferme('2027-02-05', 310), ferme('2027-03-05', 310)])
  })
})
