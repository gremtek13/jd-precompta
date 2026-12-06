import { beforeAll, describe, expect, it } from 'vitest'
import {
  CONTRATS, SCENARIOS_DE_LA_CASE_DOSSIER_A_LA_RELANCE, SCENARIOS_RELANCES_DE_DEMANDES, SCENARIO_RELANCE_VERS_UN_ACCES_SANS_DOSSIER,
  jugerScenario, type ContratFonction, type Contexte,
} from '../test/contratsFonctions'
import { CASE_DOSSIER_BAISSEE, CASE_DOSSIER_LEVEE, caseDossierBaissee, muter, prechauffer, sourceDe } from '../test/fonctionsEdge'
import { CASE_DOSSIER_PREVUE, LECTURES_DU_CLIENT_RESSERREES } from './caseDossier'

// LA RELANCE D'UNE DEMANDE VERS UN ACCÈS SANS « DOSSIER », LES APPELS HTTP (B6C-Q3 (A), « oui » du cabinet du 04/12/2026 :
// refuser l'envoi, et ne pas l'offrir à l'écran). `send-email` relit la case avec l'adresse de l'accès, sous
// `CASE_DOSSIER_EN_BASE` : levée — la source servie depuis le 06/12/2026, B6a en base —, elle ne part que vers un accès qui
// porte la case ; baissée en mémoire (`caseDossierBaissee`, l'état d'avant, gardé éprouvé), la relance part comme hier. Les
// scénarios de la relance d'une demande se jouent sous la constante levée : rien d'autre ne change.

const contexte: Contexte = { entetesDuNavigateur: [] }
const contrat: ContratFonction = (() => {
  const c = CONTRATS.find((x) => x.slug === 'send-email')
  if (!c) throw new Error('aucun contrat pour send-email')
  return c
})()
const levee = () => sourceDe('send-email')
const baissee = () => caseDossierBaissee(sourceDe('send-email'))

beforeAll(() => { prechauffer(levee()); prechauffer(baissee()) })

describe('la constante de la case « Dossier » et l’ordre de mise en production', () => {
  it('servie, la constante est levée, une fois exactement ; baissée en mémoire, rien d’autre ne change', () => {
    const source = levee()
    expect(source.split(CASE_DOSSIER_LEVEE)).toHaveLength(2)
    expect(source.includes(CASE_DOSSIER_BAISSEE)).toBe(false)
    expect(baissee().replace(CASE_DOSSIER_BAISSEE, CASE_DOSSIER_LEVEE)).toBe(source)
  })

  it('B6c ne passe pas avant la fonction : les lectures resserrées supposent la constante levée, et la case prévue', () => {
    const constanteLevee = levee().includes(CASE_DOSSIER_LEVEE)
    expect(!LECTURES_DU_CLIENT_RESSERREES || constanteLevee,
      'LECTURES_DU_CLIENT_RESSERREES levé sur une send-email dont CASE_DOSSIER_EN_BASE est baissée').toBe(true)
    expect(!constanteLevee || CASE_DOSSIER_PREVUE,
      'CASE_DOSSIER_EN_BASE levée dans send-email alors que CASE_DOSSIER_PREVUE est baissé : la colonne n’est pas en base').toBe(true)
  })
})

describe('send-email, constante baissée en mémoire (l’état d’avant B6a) : la case n’est pas lue', () => {
  it('la relance vers un accès sans « Dossier » part comme hier', async () => {
    expect(await jugerScenario(contrat, SCENARIO_RELANCE_VERS_UN_ACCES_SANS_DOSSIER, contexte, baissee())).not.toEqual([])
  })
})

describe('send-email, constante levée (la source servie) : la case relue avec l’adresse', () => {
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
