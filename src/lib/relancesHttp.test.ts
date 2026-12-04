import { beforeAll, describe, expect, it } from 'vitest'
import {
  CONTRATS, SCENARIOS_RELANCES, SCENARIO_RELANCE_AVANT_SA_MIGRATION, jugerScenario, type ContratFonction, type Contexte,
} from '../test/contratsFonctions'
import {
  RELANCES_BAISSEES, RELANCES_DE_DEMANDES_BAISSEES, RELANCES_DE_DEMANDES_LEVEES, RELANCES_LEVEES, muter, prechauffer,
  relancesBaissees, relancesDeDemandesBaissees, sourceDe,
} from '../test/fonctionsEdge'
import { RELANCES_EXPORTEES } from './relances'

// LA RELANCE D'UNE FACTURE EN RETARD, LES APPELS HTTP (étape C5, ligne 51.5). `send-email` n'admet le modèle
// « relance_facture » que sous `RELANCES_EN_BASE`, levée depuis que la migration `relances_des_factures` est en production
// (07/11/2026) : avant elle, la ligne de journal d'une relance aurait été refusée APRÈS l'envoi, et l'e-mail n'aurait pas
// compté dans le plafond d'un accès client. Ces scénarios jouent la source servie : le client « Ventes » relance ses
// factures, un client sans « Ventes » reçoit 404, des droits illisibles 503, le plafond de trente par jour de Paris, et les
// refus d'une facture qui n'est pas en retard au jour de Paris ; l'état d'avant, la constante baissée en mémoire
// (`relancesBaissees`), refuse la relance comme un type inconnu — éprouvé tant que son code existe ; cet état précède
// aussi la relance d'une demande (B3b, 04/12/2026), dont la constante se baisse avec elle. Les contrôles qui
// valent partout (ni secret ni valeur de pièce au journal, aucun hôte non déclaré) s'appliquent à chaque scénario.

const contexte: Contexte = { entetesDuNavigateur: [] }
const contrat: ContratFonction = (() => {
  const c = CONTRATS.find((x) => x.slug === 'send-email')
  if (!c) throw new Error('aucun contrat pour send-email')
  return c
})()
const levee = () => sourceDe('send-email')
const baissee = () => relancesDeDemandesBaissees(relancesBaissees(sourceDe('send-email')))

beforeAll(() => { prechauffer(levee()); prechauffer(baissee()) })

describe('la constante de la relance et le drapeau de l’écran', () => {
  it('servie, la constante est levée, une fois exactement ; baissée en mémoire, rien d’autre ne change', () => {
    const source = sourceDe('send-email')
    expect(source.split(RELANCES_LEVEES)).toHaveLength(2)
    expect(source.includes(RELANCES_BAISSEES)).toBe(false)
    expect(baissee()).not.toBe(source)
    expect(baissee().replace(RELANCES_BAISSEES, RELANCES_LEVEES).replace(RELANCES_DE_DEMANDES_BAISSEES, RELANCES_DE_DEMANDES_LEVEES)).toBe(source)
  })

  it('l’ordre de mise en production : le bouton ne s’offre jamais sur une fonction qui refuserait la relance', () => {
    const servieLevee = sourceDe('send-email').includes(RELANCES_LEVEES)
    expect(!RELANCES_EXPORTEES || servieLevee, 'RELANCES_EXPORTEES levé sur une send-email dont RELANCES_EN_BASE est baissée').toBe(true)
  })
})

describe('send-email, constante levée (la source servie) : la relance d’une facture', () => {
  it.each(SCENARIOS_RELANCES.map((s) => [s.nom, s] as const))('%s', async (_nom, scenario) => {
    expect(await jugerScenario(contrat, scenario, contexte, levee())).toEqual([])
  })
})

describe('send-email, constante baissée en mémoire : l’état d’avant la migration', () => {
  it('la relance se refuse comme un type inconnu, rien de lu ni d’envoyé', async () => {
    expect(await jugerScenario(contrat, SCENARIO_RELANCE_AVANT_SA_MIGRATION, contexte, baissee())).toEqual([])
  })

  it('servie, la même relance part : le scénario d’avant tombe sur la source du jour', async () => {
    expect(await jugerScenario(contrat, SCENARIO_RELANCE_AVANT_SA_MIGRATION, contexte, levee())).not.toEqual([])
  })
})

// Des défauts PLANTÉS dans la source levée : les juges voient ce qu'ils gardent.
describe('les juges voient ce qu’ils gardent', () => {
  const scenario = (motif: RegExp) => {
    const s = SCENARIOS_RELANCES.find((x) => motif.test(x.nom))
    if (!s) throw new Error(`aucun scénario ${motif}`)
    return s
  }

  it('l’échéance jugée au jour d’UTC : la relance de 00 h 30 à Paris tombe', async () => {
    const mutee = muter(levee(), [['refusDeLaRelance(facture, jourCivilDeParis(Date.now()))', 'refusDeLaRelance(facture, new Date(Date.now()).toISOString().slice(0, 10))']])
    expect(await jugerScenario(contrat, scenario(/00 h 30 à Paris/), contexte, mutee)).not.toEqual([])
  })

  it('le jour de l’échéance compté en retard : le refus tombe', async () => {
    const mutee = muter(levee(), [['if (f.date_echeance >= aujourdHui) {', 'if (f.date_echeance > aujourdHui) {']])
    expect(await jugerScenario(contrat, scenario(/le jour de l’échéance/), contexte, mutee)).not.toEqual([])
  })

  it('la relance ouverte au cabinet seul : le client « Ventes » refusé, la matrice tombe', async () => {
    const mutee = muter(levee(), [['  relance_facture: "ventes",', '  relance_facture: "cabinet",']])
    expect(await jugerScenario(contrat, scenario(/^relance_facture — .*« Ventes ».*: admis$/), contexte, mutee)).not.toEqual([])
  })

  it('la relance d’une facture figée sous le nom interne recopié (FACT-Q2) : le scénario tombe', async () => {
    const mutee = muter(levee(), [
      ['    nomExpediteur = nomDeLEmetteur(facture) ?? dossierRow.nom', '    nomExpediteur = facture.emetteur_nom ?? dossierRow.nom'],
    ])
    expect(await jugerScenario(contrat, scenario(/relance d’une facture figée part sous sa dénomination/), contexte, mutee)).not.toEqual([])
    const signature = muter(levee(), [['  const emetteur = nomDeLEmetteur(f) ?? "Le cabinet"', '  const emetteur = f.emetteur_nom ?? "Le cabinet"']])
    expect(await jugerScenario(contrat, scenario(/relance d’une facture figée part sous sa dénomination/), contexte, signature)).not.toEqual([])
  })

  it('le drapeau des mentions figées de la facture relancée ignoré (FACT-Q2) : le refus tombe', async () => {
    const mutee = muter(levee(), [[
      '    const drapeauIllisible = drapeauDesMentionsIllisible(facture)\n    if (drapeauIllisible) {\n      return json({ error: drapeauIllisible }, 503)\n    }\n',
      '',
    ]])
    expect(await jugerScenario(contrat, scenario(/drapeau des mentions figées n’est pas rendu/), contexte, mutee)).not.toEqual([])
  })

  it('le journal qui ne cite pas la facture : « Relancée le … » ne se déduirait plus', async () => {
    const mutee = muter(levee(), [['    factureId = factureRelanceeId\n', '']])
    expect(await jugerScenario(contrat, scenario(/le cabinet n’est pas plafonné/), contexte, mutee)).not.toEqual([])
  })
})
