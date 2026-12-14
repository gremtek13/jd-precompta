import { beforeAll, describe, expect, it } from 'vitest'
import {
  CONTRATS, SCENARIOS_RELANCES_DE_DEMANDES, SCENARIO_RELANCE_DE_DEMANDE_AVANT_SA_MIGRATION, jugerScenario,
  type ContratFonction, type Contexte,
} from '../test/contratsFonctions'
import {
  RELANCES_DE_DEMANDES_BAISSEES, RELANCES_DE_DEMANDES_LEVEES, envoisReservesBaissees, muter, prechauffer, relancesDeDemandesBaissees, sourceDe,
} from '../test/fonctionsEdge'
import { RELANCE_DES_DEMANDES_PAR_EMAIL_PREVUE } from './documentsEtDemandes'

// LA RELANCE D'UNE DEMANDE DU CABINET PAR E-MAIL, LES APPELS HTTP (étape B3b, ligne 51.5). `send-email` n'admet le modèle
// « relance_demande » que sous `RELANCES_DE_DEMANDES_EN_BASE`, levée depuis que la migration
// `relance_des_demandes_par_email` est en production (04/12/2026) : la source servie se joue — le cabinet seul relance,
// l'adresse est celle de l'accès, jamais celle du corps, le texte ne recopie pas le détail, le journal et la relance
// s'inscrivent d'un tenant ; l'état d'avant, la constante baissée en mémoire (`relancesDeDemandesBaissees`), refuse la
// relance comme un type inconnu, mot pour mot — éprouvé tant que son code existe. Les contrôles qui valent partout (ni
// secret ni valeur de pièce au journal, aucun hôte non déclaré) s'appliquent à chacun.

const contexte: Contexte = { entetesDuNavigateur: [] }
const contrat: ContratFonction = (() => {
  const c = CONTRATS.find((x) => x.slug === 'send-email')
  if (!c) throw new Error('aucun contrat pour send-email')
  return c
})()
const levee = () => sourceDe('send-email')
const baissee = () => relancesDeDemandesBaissees(sourceDe('send-email'))

beforeAll(() => { prechauffer(levee()); prechauffer(baissee()) })

describe('la constante de la relance d’une demande et le drapeau de l’écran', () => {
  it('servie, la constante est levée, une fois exactement ; baissée en mémoire, rien d’autre ne change', () => {
    const source = levee()
    expect(source.split(RELANCES_DE_DEMANDES_LEVEES)).toHaveLength(2)
    expect(source.includes(RELANCES_DE_DEMANDES_BAISSEES)).toBe(false)
    expect(baissee()).not.toBe(source)
    expect(baissee().replace(RELANCES_DE_DEMANDES_BAISSEES, RELANCES_DE_DEMANDES_LEVEES)).toBe(source)
  })

  it('l’ordre de mise en production : le bouton ne s’offre jamais sur une fonction qui refuserait la relance', () => {
    const servieLevee = levee().includes(RELANCES_DE_DEMANDES_LEVEES)
    expect(!RELANCE_DES_DEMANDES_PAR_EMAIL_PREVUE || servieLevee,
      'RELANCE_DES_DEMANDES_PAR_EMAIL_PREVUE levé sur une send-email dont RELANCES_DE_DEMANDES_EN_BASE est baissée').toBe(true)
  })
})

describe('send-email, constante baissée en mémoire : l’état d’avant la migration', () => {
  it('la relance d’une demande se refuse comme un type inconnu, rien de lu ni d’envoyé', async () => {
    expect(await jugerScenario(contrat, SCENARIO_RELANCE_DE_DEMANDE_AVANT_SA_MIGRATION, contexte, baissee())).toEqual([])
  })

  it('servie, la même relance part : le scénario d’avant tombe sur la source du jour', async () => {
    expect(await jugerScenario(contrat, SCENARIO_RELANCE_DE_DEMANDE_AVANT_SA_MIGRATION, contexte, levee())).not.toEqual([])
  })
})

describe('send-email, constante levée (la source servie) : la relance d’une demande', () => {
  it.each(SCENARIOS_RELANCES_DE_DEMANDES.map((s) => [s.nom, s] as const))('%s', async (_nom, scenario) => {
    expect(await jugerScenario(contrat, scenario, contexte, levee())).toEqual([])
  })
})

// Des défauts PLANTÉS dans la source levée : les juges voient ce qu'ils gardent.
describe('les juges voient ce qu’ils gardent', () => {
  const scenario = (motif: RegExp) => {
    const s = SCENARIOS_RELANCES_DE_DEMANDES.find((x) => motif.test(x.nom))
    if (!s) throw new Error(`aucun scénario ${motif}`)
    return s
  }
  const admis = /^relance_demande — le chef : admis$/

  it('l’adresse du corps reprise : l’envoi part ailleurs, le chef admis tombe', async () => {
    const mutee = muter(levee(), [['    adresse = adresseDeLAcces\n', '']])
    expect(await jugerScenario(contrat, scenario(admis), contexte, mutee)).not.toEqual([])
  })

  it('le détail recopié dans le corps : le chef admis tombe', async () => {
    const mutee = muter(levee(), [['.select("id, objet, echeance, close_le")', '.select("id, objet, detail, echeance, close_le")'],
      ['</strong> »${demande.echeance', '</strong> »${(demande as unknown as { detail: string }).detail}${demande.echeance']])
    expect(await jugerScenario(contrat, scenario(admis), contexte, mutee)).not.toEqual([])
  })

  it('la relance ouverte au client « Ventes » : la matrice tombe', async () => {
    const mutee = muter(levee(), [['  relance_demande: "cabinet",', '  relance_demande: "ventes",']])
    expect(await jugerScenario(contrat, scenario(/^relance_demande — client « Ventes » : refusé/), contexte, mutee)).not.toEqual([])
  })

  it('la demande close relancée : son refus tombe', async () => {
    const mutee = muter(levee(), [['    if (demande.close_le !== null) {', '    if (demande.close_le === "jamais") {']])
    expect(await jugerScenario(contrat, scenario(/une demande close/), contexte, mutee)).not.toEqual([])
  })

  it('l’accès lu sans son dossier : le compte sans accès passe, son refus tombe', async () => {
    const mutee = muter(levee(), [['.eq("dossier_id", dossierId).eq("user_id", accesId)', '.eq("user_id", accesId)']])
    expect(await jugerScenario(contrat, scenario(/un compte sans accès/), contexte, mutee)).not.toEqual([])
  })

  // B3B-Q3 : la signature est le nom du cabinet lu en base, et un nom illisible ne refuse rien.
  it('la signature d’hier remise en dur : le chef admis tombe', async () => {
    const mutee = muter(levee(), [['    nomExpediteur = signature\n', '    nomExpediteur = "Votre cabinet comptable"\n'],
      ['Cordialement,<br>${echapper(signature)}</p>', 'Cordialement,<br>Votre cabinet comptable</p>']])
    expect(await jugerScenario(contrat, scenario(admis), contexte, mutee)).not.toEqual([])
  })

  it('une lecture en panne qui refuserait la relance : la retombée tombe', async () => {
    const mutee = muter(levee(), [['    const signature = await nomDuCabinetQuiSigne(admin, dossierId)\n',
      '    const signature = await nomDuCabinetQuiSigne(admin, dossierId)\n    if (signature === SIGNATURE_DU_CABINET_PAR_DEFAUT) return json({ error: "Le cabinet ne se lit pas." }, 503)\n']])
    expect(await jugerScenario(contrat, scenario(/la lecture du cabinet en panne/), contexte, mutee)).not.toEqual([])
  })

  it('la panne de la lecture du dossier atteint bien la retombée : une autre signature y tombe', async () => {
    const mutee = muter(levee(), [['le cabinet du dossier ne se lit pas, signature par défaut")\n      return SIGNATURE_DU_CABINET_PAR_DEFAUT',
      'le cabinet du dossier ne se lit pas, signature par défaut")\n      return "Une signature fautive"']])
    expect(await jugerScenario(contrat, scenario(/le dossier sans cabinet rendu/), contexte, mutee)).not.toEqual([])
  })

  it('un nom vide gardé tel quel : la retombée tombe', async () => {
    const mutee = muter(levee(), [['typeof nom !== "string" || nom.trim() === ""', 'typeof nom !== "string"']])
    expect(await jugerScenario(contrat, scenario(/le nom du cabinet vide/), contexte, mutee)).not.toEqual([])
  })

  // B3BR-Q1 (A) : la relance d'une demande entre dans le plafond commun du dossier, envoyée par le cabinet.
  it('la relance laissée hors du plafond : la trente et unième part, son refus tombe', async () => {
    const mutee = muter(levee(), [['  if (!lus.droits.cabinet || relanceDeDemande) {', '  if (!lus.droits.cabinet) {']])
    expect(await jugerScenario(contrat, scenario(/^relance de demande — le plafond commun du dossier : trente e-mails déjà partis/), contexte, mutee))
      .not.toEqual([])
    expect(await jugerScenario(contrat, scenario(/^relance de demande — le plafond commun du dossier : le compte du jour illisible/), contexte, mutee))
      .not.toEqual([])
  })

  it('le refus du client remis au cabinet (tutoiement, « ton cabinet peut l’envoyer ») : le refus mot pour mot tombe', async () => {
    const mutee = muter(levee(), [['        error: relanceDeDemande\n', '        error: false\n']])
    expect(await jugerScenario(contrat, scenario(/^relance de demande — le plafond commun du dossier : trente e-mails déjà partis/), contexte, mutee))
      .not.toEqual([])
  })

  // Le compte au journal des envois ne vit plus que sous la constante ENVOIS_RESERVES_EN_BASE baissée (l'état d'avant, celui du
  // retour de `envois_reserves_et_issue_inconnue`, en production, 321) : levée, le jour est celui de la base, que l'essai
  // envoisReservesEtIssueInconnue.sql éprouve. Le défaut se plante donc dans cet état d'avant, encore éprouvé.
  it('le compte qui oublie le jour de Paris : la relance du lendemain à Paris se refuse, son scénario tombe', async () => {
    const mutee = muter(envoisReservesBaissees(levee()), [['.eq("dossier_id", dossierId).gte("created_at", jour.debut).lt("created_at", jour.fin)', '.eq("dossier_id", dossierId)']])
    expect(await jugerScenario(contrat, scenario(/^relance de demande — le plafond commun du dossier : trente e-mails partis la veille/), contexte, envoisReservesBaissees(levee())))
      .toEqual([])
    expect(await jugerScenario(contrat, scenario(/^relance de demande — le plafond commun du dossier : trente e-mails partis la veille/), contexte, mutee))
      .not.toEqual([])
  })
})
