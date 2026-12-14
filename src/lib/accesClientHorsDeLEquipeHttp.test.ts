import { beforeAll, describe, expect, it } from 'vitest'
import {
  CONTRATS, SCENARIO_D_UN_COMPTE_D_EQUIPE_BAISSE, SCENARIO_D_UN_COMPTE_D_EQUIPE_LEVE, jugerScenario, type ContratFonction, type Contexte,
} from '../test/contratsFonctions'
import { muter, prechauffer, sourceDe } from '../test/fonctionsEdge'
import { ACCES_CLIENT_HORS_DE_L_EQUIPE_PREVU, REFUS_D_UN_COMPTE_D_EQUIPE } from './accesClientHorsDeLEquipe'

// LE COMPTE ENTRÉ DANS UNE ÉQUIPE PENDANT L'OUVERTURE DE SON ACCÈS, LES APPELS HTTP (ACCEQ-Q3 (A), 14/12/2026). La garde de la
// migration préparée n° 46 refuse en 23514 ; `create-client-access` ne la dit en 409 que sous
// `ACCES_CLIENT_HORS_DE_L_EQUIPE_EN_BASE`, BAISSÉE tant que la n° 46 n'est pas en base (le scénario servi, dans
// edgeFunctionsHttp.test.ts : 500 comme hier, le code seul). Levée en mémoire, la réponse de demain ; et la constante suit le
// drapeau du module, qui suit la migration rangée.

const BAISSEE = 'const ACCES_CLIENT_HORS_DE_L_EQUIPE_EN_BASE = false'
const LEVEE = 'const ACCES_CLIENT_HORS_DE_L_EQUIPE_EN_BASE = true'

const contexte: Contexte = { entetesDuNavigateur: [] }
const contrat: ContratFonction = (() => {
  const c = CONTRATS.find((x) => x.slug === 'create-client-access')
  if (!c) throw new Error('aucun contrat pour create-client-access')
  return c
})()
const servie = () => sourceDe('create-client-access')
const levee = () => muter(servie(), [[BAISSEE, LEVEE]])
const baisse = () => {
  const s = contrat.scenarios.find((x) => x.nom === SCENARIO_D_UN_COMPTE_D_EQUIPE_BAISSE)
  if (!s) throw new Error('le scénario de la constante baissée n’est pas au contrat')
  return s
}

beforeAll(() => { prechauffer(servie()); prechauffer(levee()) })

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
})

describe('create-client-access, la garde de la n° 46 rencontrée par une course', () => {
  it('constante levée en mémoire : 409 à la phrase de la voie normale, le compte créé retiré', async () => {
    expect(await jugerScenario(contrat, SCENARIO_D_UN_COMPTE_D_EQUIPE_LEVE, contexte, levee())).toEqual([])
  })

  it('servie, baissée : la réponse d’hier — et le scénario de demain y tombe', async () => {
    expect(await jugerScenario(contrat, baisse(), contexte, servie())).toEqual([])
    expect(await jugerScenario(contrat, SCENARIO_D_UN_COMPTE_D_EQUIPE_LEVE, contexte, servie())).not.toEqual([])
  })

  it('les juges mordent : levée, le refus jugé au seul code (une autre garde de 23514 prise pour lui) se voit', async () => {
    // Le refus d'une autre garde en 23514, aux mots du dossier du cabinet : reconnu au seul code, il se dirait « compte d'équipe ».
    const auSeulCode = muter(levee(), [[' && membershipError.message === REFUS_D_UN_COMPTE_D_EQUIPE) {', ') {']])
    const scenario = contrat.scenarios.find((x) => x.nom === 'désigné entre la lecture et l’insertion : la garde de la base se dit en 409, à ses mots')
    expect(scenario).toBeDefined()
    // La garde du dossier du cabinet vient avant : le scénario reste juste ; l'ordre inversé, il tombe.
    const inverse = muter(auSeulCode, [[
      '    if (membershipError.code === "23514" && membershipError.message === REFUS_ACCES_DOSSIER_DU_CABINET) {\n      return json({ error: REFUS_ACCES_DOSSIER_DU_CABINET + compteReste }, 409)\n    }\n',
      '',
    ]])
    expect(await jugerScenario(contrat, scenario!, contexte, inverse)).not.toEqual([])
    // Et le compte créé laissé derrière le 409 tombe.
    const sansRetrait = muter(levee(), [['    const compteReste = compte === "cree" ? await retirerLeCompteCree(supabaseAdmin, clientUserId) : ""\n', '    const compteReste = ""\n']])
    expect(await jugerScenario(contrat, SCENARIO_D_UN_COMPTE_D_EQUIPE_LEVE, contexte, sansRetrait)).not.toEqual([])
  })
})
