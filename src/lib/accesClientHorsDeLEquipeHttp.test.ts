import { beforeAll, describe, expect, it } from 'vitest'
import {
  CONTRATS, SCENARIO_D_UN_COMPTE_D_EQUIPE_BAISSE, SCENARIO_D_UN_COMPTE_D_EQUIPE_LEVE, jugerScenario, type ContratFonction, type Contexte,
} from '../test/contratsFonctions'
import { muter, prechauffer, sourceDe } from '../test/fonctionsEdge'
import { ACCES_CLIENT_HORS_DE_L_EQUIPE_PREVU, REFUS_D_UN_COMPTE_D_EQUIPE } from './accesClientHorsDeLEquipe'

// LE COMPTE ENTRÉ DANS UNE ÉQUIPE PENDANT L'OUVERTURE DE SON ACCÈS, LES APPELS HTTP (ACCEQ-Q3 (A), 14/12/2026). La garde de la
// migration n° 46 (en production, 315) refuse en 23514 ; `create-client-access` la dit en 409 sous
// `ACCES_CLIENT_HORS_DE_L_EQUIPE_EN_BASE`, levée (le scénario servi, au contrat d'edgeFunctionsHttp.test.ts). Baissée en mémoire,
// la réponse d'avant, éprouvée tant que son code existe ; et la constante suit le drapeau du module, qui suit la migration rangée.

const BAISSEE = 'const ACCES_CLIENT_HORS_DE_L_EQUIPE_EN_BASE = false'
const LEVEE = 'const ACCES_CLIENT_HORS_DE_L_EQUIPE_EN_BASE = true'

const contexte: Contexte = { entetesDuNavigateur: [] }
const contrat: ContratFonction = (() => {
  const c = CONTRATS.find((x) => x.slug === 'create-client-access')
  if (!c) throw new Error('aucun contrat pour create-client-access')
  return c
})()
const servie = () => sourceDe('create-client-access')
const baissee = () => muter(servie(), [[LEVEE, BAISSEE]])

beforeAll(() => { prechauffer(servie()); prechauffer(baissee()) })

describe('la constante d’ACCEQ-Q3', () => {
  it('servie, elle suit le drapeau du module (la migration n° 46 rangée), une fois exactement', () => {
    const source = servie()
    const attendue = ACCES_CLIENT_HORS_DE_L_EQUIPE_PREVU ? LEVEE : BAISSEE
    expect(source.split(attendue)).toHaveLength(2)
    expect(source.includes(ACCES_CLIENT_HORS_DE_L_EQUIPE_PREVU ? BAISSEE : LEVEE)).toBe(false)
  })

  it('les mots de la garde, copiés à la lettre du module (lui-même confronté à la migration)', () => {
    expect(servie()).toContain(`const REFUS_D_UN_COMPTE_D_EQUIPE =\n  ${JSON.stringify(REFUS_D_UN_COMPTE_D_EQUIPE)}\n`)
  })

  it('le scénario servi est au contrat', () => {
    expect(contrat.scenarios).toContain(SCENARIO_D_UN_COMPTE_D_EQUIPE_LEVE)
  })
})

describe('create-client-access, la garde de la n° 46 rencontrée par une course', () => {
  it('servie : 409 à la phrase de la voie normale, le compte créé retiré', async () => {
    expect(await jugerScenario(contrat, SCENARIO_D_UN_COMPTE_D_EQUIPE_LEVE, contexte, servie())).toEqual([])
  })

  it('baissée en mémoire : la réponse d’avant — et le scénario servi y tombe', async () => {
    expect(await jugerScenario(contrat, SCENARIO_D_UN_COMPTE_D_EQUIPE_BAISSE, contexte, baissee())).toEqual([])
    expect(await jugerScenario(contrat, SCENARIO_D_UN_COMPTE_D_EQUIPE_LEVE, contexte, baissee())).not.toEqual([])
  })

  it('les juges mordent : le refus jugé au seul code, et le compte créé laissé derrière le 409, se voient', async () => {
    // Reconnu au seul code, et placé avant la garde du dossier du cabinet, le refus de celle-ci se dirait « compte d'équipe ».
    const auSeulCode = muter(servie(), [
      [' && membershipError.message === REFUS_D_UN_COMPTE_D_EQUIPE) {', ') {'],
      ['    if (membershipError.code === "23514" && membershipError.message === REFUS_ACCES_DOSSIER_DU_CABINET) {\n      return json({ error: REFUS_ACCES_DOSSIER_DU_CABINET + compteReste }, 409)\n    }\n', ''],
    ])
    const scenario = contrat.scenarios.find((x) => x.nom === 'désigné entre la lecture et l’insertion : la garde de la base se dit en 409, à ses mots')
    expect(scenario).toBeDefined()
    expect(await jugerScenario(contrat, scenario!, contexte, auSeulCode)).not.toEqual([])
    const sansRetrait = muter(servie(), [['    const compteReste = compte === "cree" ? await retirerLeCompteCree(supabaseAdmin, clientUserId) : ""\n', '    const compteReste = ""\n']])
    expect(await jugerScenario(contrat, SCENARIO_D_UN_COMPTE_D_EQUIPE_LEVE, contexte, sansRetrait)).not.toEqual([])
  })
})
