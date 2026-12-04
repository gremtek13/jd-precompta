import { beforeAll, describe, expect, it } from 'vitest'
import {
  CONTRATS, SCENARIOS_DE_LA_CASE_DOSSIER_A_LA_RELANCE, SCENARIOS_RELANCES_DE_DEMANDES, SCENARIO_RELANCE_VERS_UN_ACCES_SANS_DOSSIER,
  jugerScenario, type ContratFonction, type Contexte,
} from '../test/contratsFonctions'
import { CASE_DOSSIER_BAISSEE, CASE_DOSSIER_LEVEE, caseDossierLevee, muter, prechauffer, sourceDe } from '../test/fonctionsEdge'
import { CASE_DOSSIER_PREVUE, LECTURES_DU_CLIENT_RESSERREES } from './caseDossier'

// LA RELANCE D'UNE DEMANDE VERS UN ACCÈS SANS « DOSSIER », LES APPELS HTTP (B6C-Q3 (A), « oui » du cabinet du 04/12/2026 :
// refuser l'envoi, et ne pas l'offrir à l'écran). `send-email` relit la case avec l'adresse de l'accès, sous
// `CASE_DOSSIER_EN_BASE` : baissée — la source servie, la colonne n'existant qu'avec B6a —, la relance part comme hier ;
// levée en mémoire (`caseDossierLevee`), elle ne part que vers un accès qui porte la case. Les scénarios de la relance d'une
// demande se rejouent aussi sous la constante levée : rien d'autre ne change.

const contexte: Contexte = { entetesDuNavigateur: [] }
const contrat: ContratFonction = (() => {
  const c = CONTRATS.find((x) => x.slug === 'send-email')
  if (!c) throw new Error('aucun contrat pour send-email')
  return c
})()
const servie = () => sourceDe('send-email')
const levee = () => caseDossierLevee(sourceDe('send-email'))

beforeAll(() => { prechauffer(servie()); prechauffer(levee()) })

describe('la constante de la case « Dossier » et l’ordre de mise en production', () => {
  it('servie, la constante est baissée, une fois exactement ; levée en mémoire, rien d’autre ne change', () => {
    const source = servie()
    expect(source.split(CASE_DOSSIER_BAISSEE)).toHaveLength(2)
    expect(source.includes(CASE_DOSSIER_LEVEE)).toBe(false)
    expect(levee().replace(CASE_DOSSIER_LEVEE, CASE_DOSSIER_BAISSEE)).toBe(source)
  })

  it('B6c ne passe pas avant la fonction : les lectures resserrées supposent la constante levée, et la case prévue', () => {
    const constanteLevee = servie().includes(CASE_DOSSIER_LEVEE)
    expect(!LECTURES_DU_CLIENT_RESSERREES || constanteLevee,
      'LECTURES_DU_CLIENT_RESSERREES levé sur une send-email dont CASE_DOSSIER_EN_BASE est baissée').toBe(true)
    expect(!constanteLevee || CASE_DOSSIER_PREVUE,
      'CASE_DOSSIER_EN_BASE levée dans send-email alors que CASE_DOSSIER_PREVUE est baissé : la colonne n’est pas en base').toBe(true)
  })
})

describe('send-email, constante baissée (la source servie) : la case n’est pas lue', () => {
  it('la relance vers un accès sans « Dossier » part comme hier', async () => {
    expect(await jugerScenario(contrat, SCENARIO_RELANCE_VERS_UN_ACCES_SANS_DOSSIER, contexte, servie())).not.toEqual([])
  })
})

describe('send-email, constante levée en mémoire : la case relue avec l’adresse', () => {
  it.each(SCENARIOS_DE_LA_CASE_DOSSIER_A_LA_RELANCE.map((s) => [s.nom, s] as const))('%s', async (_nom, scenario) => {
    expect(await jugerScenario(contrat, scenario, contexte, levee())).toEqual([])
  })

  it.each(SCENARIOS_RELANCES_DE_DEMANDES.map((s) => [s.nom, s] as const))('rejoué sous la constante levée — %s', async (_nom, scenario) => {
    expect(await jugerScenario(contrat, scenario, contexte, levee())).toEqual([])
  })
})

// Des défauts PLANTÉS dans la source levée : le juge voit ce qu'il garde.
describe('le juge voit ce qu’il garde', () => {
  it('la case lue mais jamais jugée : l’accès sans « Dossier » reçoit l’e-mail', async () => {
    const mutee = muter(levee(), [['      if (caseDossier === false) {', '      if (caseDossier === "jamais") {']])
    expect(await jugerScenario(contrat, SCENARIO_RELANCE_VERS_UN_ACCES_SANS_DOSSIER, contexte, mutee)).not.toEqual([])
  })

  it('la case retirée de la lecture : l’accès « Dossier » se refuse', async () => {
    const mutee = muter(levee(), [['"email, droit_dossier"', '"email"']])
    expect(await jugerScenario(contrat, SCENARIOS_DE_LA_CASE_DOSSIER_A_LA_RELANCE[0], contexte, mutee)).not.toEqual([])
  })
})
