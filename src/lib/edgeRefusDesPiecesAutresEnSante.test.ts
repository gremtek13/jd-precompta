import { beforeAll, describe, expect, it } from 'vitest'
import { CONTRATS, jouerScenario, jugerScenario, type Contexte, type ContratFonction, type Scenario } from '../test/contratsFonctions'
import { decrire, depensesDe, fuitesDans, muter, prechauffer, sourceDe, type Monde } from '../test/fonctionsEdge'
import { REFUS_DES_PIECES_AUTRES_EN_SANTE } from './propositionDeCategorieOfferte'

// PATIENT-CAT-Q1 (A), PRÉPARÉE LE 24/12/2026 DERRIÈRE `REFUS_DES_PIECES_AUTRES_EN_SANTE`, LEVÉE LE 25/12/2026 : `proposer-categorie`
// refuse en 422 une pièce « autre » d'un dossier de santé, comme une pièce de vente (PATIENT-Q1), avant toute dépense. En HTTP, sur la
// vraie source, servie (la constante levée) et baissée en mémoire (l'état d'hier, gardé tant que son code existe). Ce que ce fichier
// établit :
//   - servie, la constante est levée, une fois, et la jumelle de l'application la redit ; baissée, la pièce « autre » d'un dossier de
//     santé partait au modèle, son texte entier, sans une lecture de plus ;
//   - levée, une pièce « autre » — enregistrée ou affichée — d'un dossier de santé (le code NAF, ou des imports, ou une lecture
//     ratée : le côté fermé) se refuse en 422 en français, sans lecture du texte, sans modèle, rien au journal ; hors santé, ou un
//     achat en santé, la proposition d'hier ; le code et les imports lus au jeton de l'APPELANT ;
//   - levée, tout le contrat passe (contratsFonctions.ts) ; baissée, le cas de la pièce « autre » en santé seul change ;
//   - un défaut planté (la lecture du code NAF au jeton du service, ou le côté fermé retiré) se voit.

const contexte: Contexte = { entetesDuNavigateur: [] }
const CONTRAT: ContratFonction = (() => {
  const c = CONTRATS.find((x) => x.slug === 'proposer-categorie')
  if (!c) throw new Error('le contrat de proposer-categorie manque')
  return c
})()
const scenario = (nom: string): Scenario => {
  const s = CONTRAT.scenarios.find((x) => x.nom === nom)
  if (!s) throw new Error(`le scénario « ${nom} » manque au contrat de proposer-categorie`)
  return s
}

const BAISSEE = 'const REFUS_DES_PIECES_AUTRES_EN_SANTE = false'
const LEVEE = 'const REFUS_DES_PIECES_AUTRES_EN_SANTE = true'
const servie = () => sourceDe('proposer-categorie')
const levee = servie
const baissee = () => muter(servie(), [[LEVEE, BAISSEE]])
beforeAll(() => { for (const s of [servie(), baissee()]) prechauffer(s) })

const AUJOURD_HUI = scenario('une pièce « autre » d’un dossier de santé : 422, son texte lu ne part pas au modèle (PATIENT-CAT-Q1 (A))')
const ACHAT = scenario('chef : une proposition retenue, l’extrait vérifié dans le texte')
const REFUS = 'Une pièce « autre » d’un dossier de santé ne reçoit pas de proposition de catégorie'

const lectures = (m: Monde) => m.journal.filter((e) => e.genre === 'lecture').map(decrire)
const dossierDe = (m: Monde) => (m.base.dossiers ?? []).find((d) => d.id === m.base.pieces?.[0]?.dossier_id)!
const horsSante = (m: Monde) => { dossierDe(m).code_naf = '69.20Z'; m.base.imports_assurance_maladie = [] }
const typeEnregistre = (type: string) => (m: Monde) => { for (const p of m.base.pieces ?? []) p.type_piece = type }

/** Le refus levé : 422 en français, ni texte lu, ni modèle, ni dépense, rien de sensible au journal ni dans la réponse. */
function refusSansDepense(monde: Monde, r: { statut: number; json: unknown; texte: string }): void {
  expect(r.statut).toBe(422)
  expect(String((r.json as { error?: unknown }).error)).toContain(REFUS)
  expect(depensesDe(monde.journal).map(decrire)).toEqual([])
  expect(monde.journal.some((e) => e.genre === 'modele' || e.genre === 'client-aws')).toBe(false)
  expect(lectures(monde).some((l) => l.startsWith('lecture piece_textes_ocr'))).toBe(false)
  expect(fuitesDans(r.texte, monde, true)).toEqual([])
  for (const ligne of monde.journaux) expect(fuitesDans(ligne.texte, monde, true)).toEqual([])
}

describe('la constante de proposer-categorie et sa jumelle de l’application', () => {
  it('servie, levée, une fois exactement ; baissée en mémoire, rien d’autre ne change ; la jumelle la redit', () => {
    expect(servie().split(LEVEE)).toHaveLength(2)
    expect(servie()).not.toContain(BAISSEE)
    expect(baissee().replace(BAISSEE, LEVEE)).toBe(servie())
    expect(servie().includes(LEVEE)).toBe(REFUS_DES_PIECES_AUTRES_EN_SANTE)
    expect(REFUS_DES_PIECES_AUTRES_EN_SANTE).toBe(true)
  })

  it('le refus se juge après la pièce de vente et avant la lecture du texte ; la règle par le bloc copié, au jeton de l’appelant', () => {
    const gestionnaire = servie().slice(servie().indexOf('Deno.serve('))
    const vente = gestionnaire.indexOf('payload.typePiece === "vente"')
    const autre = gestionnaire.indexOf('if (REFUS_DES_PIECES_AUTRES_EN_SANTE && (piece.type_piece === "autre" || payload.typePiece === "autre"))')
    expect(vente).toBeGreaterThan(0)
    expect(autre).toBeGreaterThan(vente)
    expect(autre).toBeLessThan(gestionnaire.indexOf('from("piece_textes_ocr")'))
    expect(gestionnaire).toContain('supabaseAsCaller.from("dossiers").select("code_naf").eq("id", piece.dossier_id).maybeSingle()')
    expect(gestionnaire).toContain('if (dossierDeSanteAuModele(codeNaf, importsDesComptes(comptesDesImports))) {')
    expect(gestionnaire).not.toMatch(/createClient\([^)]*SUPABASE_SECRET_KEYS/)
  })
})

describe('proposer-categorie, baissée (en mémoire, l’état d’hier)', () => {
  it('la pièce « autre » d’un dossier de santé partait au modèle, son texte entier, sans lire le code NAF ni les imports', async () => {
    const { monde, r } = await jouerScenario(CONTRAT, AUJOURD_HUI, contexte, { source: baissee() })
    expect(r.statut).toBe(200)
    expect(depensesDe(monde.journal).map(decrire)).toEqual(['modèle'])
    const demandes = (monde.notes.demandes ?? []).map(String)
    expect(demandes).toHaveLength(1)
    expect(demandes[0]).toContain('Mme PATIENTE DUPONT')
    expect(lectures(monde).filter((l) => /dossiers|imports_/.test(l))).toEqual([])
  })

  it('tout le reste du contrat passe, baissée ; le cas de la pièce « autre » en santé seul change', async () => {
    for (const s of CONTRAT.scenarios) {
      if (s === AUJOURD_HUI) continue
      expect(await jugerScenario(CONTRAT, s, contexte, baissee()), s.nom).toEqual([])
    }
    expect((await jugerScenario(CONTRAT, AUJOURD_HUI, contexte, baissee())).join('\n')).toMatch(/statut 200 au lieu de 422/)
  })
})

describe('proposer-categorie, levée', () => {
  it('une pièce « autre » d’un dossier de santé (son code NAF) : 422, sans lecture du texte ni dépense ; le code et les imports au jeton de l’appelant', async () => {
    const { monde, r } = await jouerScenario(CONTRAT, AUJOURD_HUI, contexte, { source: levee() })
    refusSansDepense(monde, r)
    const lues = lectures(monde)
    for (const table of ['dossiers', 'imports_assurance_maladie', 'imports_factures_assurance_maladie']) {
      expect(lues.filter((l) => l.startsWith(`lecture ${table} `)), table).toEqual([`lecture ${table} (authentifie)`])
    }
  })

  it('affichée « autre » sur un achat enregistré, ou enregistrée « autre » sans type affiché : 422 de même', async () => {
    const affichee = await jouerScenario(CONTRAT, AUJOURD_HUI, contexte, { source: levee(), apres: typeEnregistre('achat') })
    refusSansDepense(affichee.monde, affichee.r)
    const enregistree = await jouerScenario(CONTRAT, ACHAT, contexte, {
      source: levee(), apres: (m) => { typeEnregistre('autre')(m); dossierDe(m).code_naf = '86.21Z' },
    })
    refusSansDepense(enregistree.monde, enregistree.r)
  })

  it('le côté fermé : un code hors santé mais des imports, un code absent, un dossier ou un compte des imports illisibles — 422', async () => {
    const cas: [string, (m: Monde) => void][] = [
      ['des imports du facturé', (m) => { horsSante(m); m.base.imports_factures_assurance_maladie = [{ id: 'i1', dossier_id: dossierDe(m).id }] }],
      ['aucun code NAF', (m) => { horsSante(m); dossierDe(m).code_naf = null }],
      ['le dossier illisible', (m) => { horsSante(m); m.pannes.push({ table: 'dossiers', erreur: { message: 'refusé', code: '42501' } }) }],
      ['un compte des imports refusé', (m) => { horsSante(m); m.pannes.push({ table: 'imports_assurance_maladie', erreur: { message: 'refusé', code: '42501' } }) }],
    ]
    for (const [nom, apres] of cas) {
      const { monde, r } = await jouerScenario(CONTRAT, AUJOURD_HUI, contexte, { source: levee(), apres })
      expect(r.statut, nom).toBe(422)
      refusSansDepense(monde, r)
    }
  })

  it('hors santé (un code lisible, aucun import), ou un achat en santé : la proposition d’hier', async () => {
    const hors = await jouerScenario(CONTRAT, AUJOURD_HUI, contexte, { source: levee(), apres: horsSante })
    expect(hors.r.statut).toBe(200)
    expect(depensesDe(hors.monde.journal).map(decrire)).toEqual(['modèle'])
    const achat = await jouerScenario(CONTRAT, ACHAT, contexte, { source: levee(), apres: (m) => { dossierDe(m).code_naf = '86.90E' } })
    expect(achat.r.statut).toBe(200)
    expect(lectures(achat.monde).filter((l) => /dossiers|imports_/.test(l))).toEqual([])
  })

  it('tout le contrat passe, levée (servie)', async () => {
    for (const s of CONTRAT.scenarios) expect(await jugerScenario(CONTRAT, s, contexte, levee()), s.nom).toEqual([])
  })

  it('le garde mord : le côté fermé retiré (une lecture ratée tenue hors santé) se voit', async () => {
    const ouvert = muter(levee(), [['.offerte || imports === \'inconnu\' || CODES_QUI_NE_DISENT_RIEN.includes(section.raisonDuCode)', '.offerte']])
    const { r } = await jouerScenario(CONTRAT, AUJOURD_HUI, contexte, {
      source: ouvert, apres: (m) => { horsSante(m); m.pannes.push({ table: 'dossiers', erreur: { message: 'refusé', code: '42501' } }) },
    })
    expect(r.statut).toBe(200)
  })
})
