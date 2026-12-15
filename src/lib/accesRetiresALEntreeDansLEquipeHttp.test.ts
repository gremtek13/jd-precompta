import { beforeAll, describe, expect, it } from 'vitest'
import { CONTRATS, jouerScenario, jugerScenario, type ContratFonction, type Contexte } from '../test/contratsFonctions'
import { muter, prechauffer, sourceDe } from '../test/fonctionsEdge'
import { ACCES_RETIRES_A_L_ENTREE_PREVU, phraseDeLEntreeAConfirmer } from './accesRetiresALEntreeDansLEquipe'

// L'ENTRÉE DANS L'ÉQUIPE D'UN CLIENT DE CE CABINET, LE PREMIER REFUS EN HTTP (ACCEQ-Q1 (A) ; la migration n° 48, collée par le
// cabinet le 15/12/2026, en production depuis, 324). `create-team-member` annonce le retrait des accès client sous
// `ACCES_RETIRES_A_L_ENTREE_EN_BASE`, levée : les scénarios servis, au contrat d'edgeFunctionsHttp.test.ts, dont le juge compose
// la phrase attendue depuis la source servie. Baissée en mémoire, la phrase d'avant, éprouvée tant que son code existe — et le
// juge du contrat, qui suit la source servie, la refuse : la constante mord. Seule la phrase change ; le marqueur, le statut et
// ce que la fonction écrit (rien) restent ceux de 23Q2Q2-Q1. Données FICTIVES.

const BAISSEE = 'const ACCES_RETIRES_A_L_ENTREE_EN_BASE = false'
const LEVEE = 'const ACCES_RETIRES_A_L_ENTREE_EN_BASE = true'

const contexte: Contexte = { entetesDuNavigateur: [] }
const contrat: ContratFonction = (() => {
  const c = CONTRATS.find((x) => x.slug === 'create-team-member')
  if (!c) throw new Error('aucun contrat pour create-team-member')
  return c
})()
const servie = () => sourceDe('create-team-member')
const baissee = () => muter(servie(), [[LEVEE, BAISSEE]])
// Les premiers refus d'un client de ce cabinet : un scénario par sorte de client (entreesDesClientsDeCeCabinet).
const premiersRefus = () => contrat.scenarios.filter((s) => s.nom.includes(', sans confirmation : 409, la phrase et son marqueur'))

beforeAll(() => { prechauffer(servie()); prechauffer(baissee()) })

describe('la constante d’ACCEQ-Q1', () => {
  it('servie, elle suit le drapeau du module (la migration n° 48 rangée), une fois exactement', () => {
    const source = servie()
    const attendue = ACCES_RETIRES_A_L_ENTREE_PREVU ? LEVEE : BAISSEE
    expect(source.split(attendue)).toHaveLength(2)
    expect(source.includes(ACCES_RETIRES_A_L_ENTREE_PREVU ? BAISSEE : LEVEE)).toBe(false)
  })

  it('le contrat porte les scénarios du premier refus', () => {
    expect(premiersRefus().length).toBeGreaterThan(0)
  })
})

describe('create-team-member, le premier refus d’un client de ce cabinet', () => {
  it('servie : 409, la phrase qui annonce le retrait, et le seul marqueur', async () => {
    for (const s of premiersRefus()) {
      expect(await jugerScenario(contrat, s, contexte, servie()), s.nom).toEqual([])
      const { r } = await jouerScenario(contrat, s, contexte, { source: servie() })
      expect(r.statut, s.nom).toBe(409)
      expect(r.json, s.nom).toEqual({ error: phraseDeLEntreeAConfirmer(true), entreeAConfirmer: true })
    }
  })

  it('baissée en mémoire : la phrase d’avant, le même marqueur — et le juge du contrat la refuse', async () => {
    for (const s of premiersRefus()) {
      const { r } = await jouerScenario(contrat, s, contexte, { source: baissee() })
      expect(r.statut, s.nom).toBe(409)
      expect(r.json, s.nom).toEqual({ error: phraseDeLEntreeAConfirmer(false), entreeAConfirmer: true })
      expect(await jugerScenario(contrat, s, contexte, baissee()), s.nom).not.toEqual([])
    }
  })
})
