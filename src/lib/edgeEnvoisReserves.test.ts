import { beforeAll, describe, expect, it } from 'vitest'
import {
  CONTRATS, RELANCE_DEMANDE_AU_PLAFOND, SCENARIOS_RELANCES, SCENARIOS_RELANCES_DE_DEMANDES, jouerScenario, jugerScenario,
  type Contexte, type ContratFonction, type Scenario,
} from '../test/contratsFonctions'
import { ID, decrire, depensesDe, muter, prechauffer, sourceDe, type Monde } from '../test/fonctionsEdge'
import { ENVOIS_RESERVES_EN_BASE, FONCTIONS_DES_ENVOIS, PLAFOND_DES_ENVOIS_PAR_JOUR } from './envoisReserves'

// LES ENVOIS RÉSERVÉS EN BASE (MAIL-PLAFOND-Q1 (A)) ET L'ENVOI À L'ISSUE INCONNUE NOTÉ (MAIL-ISSUE-Q1 (A)), en HTTP, sur la vraie
// source de send-email : servie (la constante BAISSÉE tant que la préparée 51 n'est pas en base) et levée en mémoire. Ce que ce
// fichier établit :
//   - servie, la constante est baissée, une fois, et le drapeau jumeau de l'application le redit ; baissée, aucun appel des deux
//     fonctions SQL : la fonction d'hier ;
//   - levée, tout le contrat de la fonction passe encore, hors des scénarios qui sèment le plafond dans le JOURNAL (levée, il se
//     compte au compteur) ou qui attendent qu'une issue inconnue ne s'écrive pas (levée, elle s'écrit) — comptés, chacun sa raison,
//     et rejoués ici sous leur forme levée ;
//   - levée, l'envoi d'un accès client se réserve AVANT Resend, sous le plafond ; au plafond, 429 sans rien dépenser ; un compteur
//     qui ne répond pas, 503 sans rien dépenser ; le cabinet se compte sans plafond, au mieux ;
//   - levée, un refus certain de Resend rend la réservation ; une issue inconnue la garde et s'écrit au journal des envois, sans
//     identifiant de Resend, `issue_inconnue` vraie, la réponse le disant ; non écrite, le message d'hier.

const BAISSEE = 'const ENVOIS_RESERVES_EN_BASE = false'
const LEVEE = 'const ENVOIS_RESERVES_EN_BASE = true'

const contexte: Contexte = { entetesDuNavigateur: [] }
const contrat = (slug: string): ContratFonction => {
  const c = CONTRATS.find((x) => x.slug === slug)
  if (!c) throw new Error(`le contrat de ${slug} manque`)
  return c
}
const SEND = contrat('send-email')
// Tout ce que send-email joue : son contrat, et les relances d'une facture et d'une demande, que leurs fichiers jouent à part.
const TOUS = [...SEND.scenarios, ...SCENARIOS_RELANCES, ...SCENARIOS_RELANCES_DE_DEMANDES]
const scenario = (nom: string): Scenario => {
  const s = TOUS.find((x) => x.nom === nom)
  if (!s) throw new Error(`le scénario « ${nom} » manque aux scénarios de send-email`)
  return s
}
const rpcs = (m: Monde, nom: string) => m.journal.filter((e) => e.genre === 'rpc' && e.nom === nom)
const journalDesEnvois = (m: Monde) => m.base.emails_envoyes ?? []
const erreurDe = (r: { json: unknown }) => String((r.json as { error?: unknown } | null)?.error)

const servie = () => sourceDe('send-email')
const levee = () => muter(servie(), [[BAISSEE, LEVEE]])

const CLIENT_AU_PLAFOND = scenario('client « Ventes » : le 30e e-mail du jour part, et il est journalisé à son nom')
const CABINET = scenario('le cabinet n’est pas plafonné : trente e-mails déjà partis, le sien part, sans même les compter')
const RESEND_EN_ERREUR = scenario('Resend en erreur interne (500) : 502 qui dit l’issue inconnue, rien de journalisé')
const RESEND_QUI_LEVE = scenario('le client Resend qui lève : 502 en JSON qui dit l’issue inconnue, jamais un 500 brut, rien de journalisé')
const RESEND_REFUSE = scenario('Resend refuse (422) : 502 « Échec de l’envoi » en français, le code seul, jamais le texte de Resend ; l’e-mail n’est pas parti, rien de journalisé (EDGE-TIERS)')
const RELANCE_DE_DEMANDE = scenario(`${RELANCE_DEMANDE_AU_PLAFOND} : vingt-neuf e-mails déjà partis, la trentième part et s’inscrit`)
const D = ID.dossier

/** Les scénarios du contrat qui ne valent que baissée, chacun sa raison ; leur nombre est tenu. */
const SEULEMENT_BAISSEE: readonly { motif: RegExp; nombre: number; raison: string }[] = [
  {
    motif: /(31e e-mail du jour|trente e-mails déjà partis, 429|trente envois de devis déjà partis, le 31e|trente e-mails partis après minuit à Paris comptent)/,
    nombre: 5,
    raison: 'le plafond semé dans le journal des envois : levée, le plafond se compte au compteur, que ces scénarios ne sèment pas (rejoué plus bas)',
  },
  {
    motif: /le compte du jour illisible/,
    nombre: 2,
    raison: 'une panne de la lecture du journal : levée, le plafond ne lit plus le journal ; la panne du compteur est rejouée plus bas',
  },
  {
    motif: /client « Ventes » : le 30e e-mail du jour part, journalisé à son nom avec son devis/,
    nombre: 1,
    raison: 'le devis du client attend une lecture du journal comme preuve du compte : levée, le compte est la réservation',
  },
  {
    motif: /(application_error, sans statut|Resend en erreur interne \(500\)|le client Resend qui lève)/,
    nombre: 3,
    raison: 'une issue inconnue attendue hors du journal : levée, elle s’y écrit, `issue_inconnue` vraie (MAIL-ISSUE-Q1, rejoué plus bas)',
  },
]

beforeAll(() => { for (const s of [servie(), levee()]) prechauffer(s) })

describe('la constante de send-email et son jumeau de l’application', () => {
  it('servie, baissée, une fois exactement ; levée en mémoire, rien d’autre ne change', () => {
    expect(servie().split(BAISSEE)).toHaveLength(2)
    expect(levee().replace(LEVEE, BAISSEE)).toBe(servie())
  })

  it('le drapeau de l’application redit la constante servie, et le plafond est le même', () => {
    expect(servie().includes(LEVEE)).toBe(ENVOIS_RESERVES_EN_BASE)
    expect(servie()).toContain(`\nconst PLAFOND_CLIENT_PAR_JOUR = ${PLAFOND_DES_ENVOIS_PAR_JOUR}\n`)
    expect(FONCTIONS_DES_ENVOIS).toEqual({ reserver: 'reserver_un_envoi', rendre: 'rendre_un_envoi' })
  })

  it('la réservation se fait dans le bloc du plafond, avant Resend', () => {
    const gestionnaire = servie().slice(servie().indexOf('Deno.serve('))
    const plafond = gestionnaire.indexOf('if (!lus.droits.cabinet || relanceDeDemande) {')
    const reservation = gestionnaire.indexOf('compteDeLaReservation(admin, dossierId, PLAFOND_CLIENT_PAR_JOUR, reservation)')
    expect(reservation).toBeGreaterThan(plafond)
    expect(reservation).toBeLessThan(gestionnaire.indexOf('if (envoyes >= PLAFOND_CLIENT_PAR_JOUR) {'))
    expect(gestionnaire.indexOf('compteDeLaReservation(admin, dossierId, null, reservation)')).toBeLessThan(gestionnaire.indexOf('resend.emails.send('))
  })
})

describe('baissée (servie) : la fonction d’hier', () => {
  it('aucun appel des deux fonctions SQL, ni sur un envoi, ni sur une issue inconnue', async () => {
    for (const s of [CLIENT_AU_PLAFOND, CABINET, RESEND_EN_ERREUR, RESEND_REFUSE]) {
      const { monde } = await jouerScenario(SEND, s, contexte, { source: servie() })
      expect(monde.journal.filter((e) => e.genre === 'rpc' && (Object.values(FONCTIONS_DES_ENVOIS) as readonly string[]).includes(e.nom)), s.nom).toEqual([])
      expect(monde.envoisDuJour, s.nom).toEqual({})
    }
  })
})

describe('levée', () => {
  it('tout le contrat de la fonction passe encore, hors des scénarios comptés qui ne valent que baissée', async () => {
    const source = levee()
    const fautes: string[] = []
    for (const exception of SEULEMENT_BAISSEE) {
      expect(TOUS.filter((s) => exception.motif.test(s.nom)).map((s) => s.nom), exception.raison).toHaveLength(exception.nombre)
    }
    const joues = TOUS.filter((s) => !SEULEMENT_BAISSEE.some((x) => x.motif.test(s.nom)))
    expect(joues.length).toBe(TOUS.length - SEULEMENT_BAISSEE.reduce((n, x) => n + x.nombre, 0))
    for (const s of joues) {
      for (const f of await jugerScenario(SEND, s, contexte, source)) fautes.push(`${s.nom} — ${f}`)
    }
    expect(fautes).toEqual([])
  })

  it('chaque scénario mis à part ne tient en effet que baissée : levée, il échoue (sinon, il rejoint le contrat joué)', async () => {
    const tenus: string[] = []
    for (const s of TOUS.filter((x) => SEULEMENT_BAISSEE.some((e) => e.motif.test(x.nom)))) {
      if ((await jugerScenario(SEND, s, contexte, levee())).length === 0) tenus.push(s.nom)
      expect(await jugerScenario(SEND, s, contexte, servie()), s.nom).toEqual([])
    }
    expect(tenus).toEqual([])
  })

  it('un accès client : l’envoi se réserve avant Resend, sous la clé du service, et compte un', async () => {
    const { monde, r } = await jouerScenario(SEND, CLIENT_AU_PLAFOND, contexte, { source: levee() })
    expect(r.statut).toBe(200)
    expect(rpcs(monde, 'reserver_un_envoi').map((e) => decrire(e))).toEqual(['rpc reserver_un_envoi (service)'])
    const rangReservation = monde.journal.findIndex((e) => e.genre === 'rpc' && e.nom === 'reserver_un_envoi')
    const rangEnvoi = monde.journal.findIndex((e) => e.genre === 'resend' && e.operation === 'envoyer')
    expect(rangReservation).toBeGreaterThan(-1)
    expect(rangReservation).toBeLessThan(rangEnvoi)
    expect(monde.envoisDuJour).toEqual({ [D]: 1 })
    expect(monde.journal.some((e) => e.genre === 'lecture' && e.table === 'emails_envoyes')).toBe(false)
  })

  it('un accès client : le dernier envoi du plafond part, le suivant se refuse en 429 sans rien dépenser', async () => {
    const avant = await jouerScenario(SEND, CLIENT_AU_PLAFOND, contexte, {
      source: levee(), apres: (m) => { m.envoisDuJour[D] = PLAFOND_DES_ENVOIS_PAR_JOUR - 1 },
    })
    expect(avant.r.statut).toBe(200)
    expect(avant.monde.envoisDuJour[D]).toBe(PLAFOND_DES_ENVOIS_PAR_JOUR)
    const { monde, r, fonction } = await jouerScenario(SEND, CLIENT_AU_PLAFOND, contexte, {
      source: levee(), apres: (m) => { m.envoisDuJour[D] = PLAFOND_DES_ENVOIS_PAR_JOUR },
    })
    expect(r.statut).toBe(429)
    expect(erreurDe(r)).toMatch(/^Ce dossier a déjà envoyé 30 e-mails aujourd'hui/)
    expect(fonction.source).toContain('le plafond d\'un accès ')
    expect(depensesDe(monde.journal).map(decrire)).toEqual([])
    expect(monde.envoisDuJour[D]).toBe(PLAFOND_DES_ENVOIS_PAR_JOUR)
  })

  it('un accès client : un compteur qui ne répond pas, 503, sans rien dépenser — le code seul, jamais le message de la base', async () => {
    const { monde, r } = await jouerScenario(SEND, CLIENT_AU_PLAFOND, contexte, {
      source: levee(), apres: (m) => { m.pannes.push({ rpc: 'reserver_un_envoi', erreur: { message: 'délai dépassé pour acheteur@exemple.invalid', code: '57014' } }) },
    })
    expect(r.statut).toBe(503)
    expect(erreurDe(r)).toContain('(compteur des envois illisible, 57014)')
    expect(erreurDe(r)).not.toContain('acheteur@')
    expect(depensesDe(monde.journal).map(decrire)).toEqual([])
    expect(monde.journaux.map((j) => j.texte)).toContain('[send-email] compteur des envois illisible (57014)')
  })

  it('le cabinet : compté sans plafond, au-delà de trente ; un compteur qui ne répond pas ne retient pas son envoi', async () => {
    const compte = await jouerScenario(SEND, CABINET, contexte, {
      source: levee(), apres: (m) => { m.envoisDuJour[D] = PLAFOND_DES_ENVOIS_PAR_JOUR },
    })
    expect(compte.r.statut).toBe(200)
    expect(compte.monde.envoisDuJour[D]).toBe(PLAFOND_DES_ENVOIS_PAR_JOUR + 1)
    const panne = await jouerScenario(SEND, CABINET, contexte, {
      source: levee(), apres: (m) => { m.pannes.push({ rpc: 'reserver_un_envoi', erreur: { message: 'délai dépassé', code: '57014' } }) },
    })
    expect(panne.r.statut).toBe(200)
    expect(depensesDe(panne.monde.journal).map(decrire)).toEqual(['Resend envoyer', 'écriture insert emails_envoyes', 'écriture update factures_emises'])
  })

  it('un refus certain de Resend rend la réservation, au cabinet comme à l’accès client', async () => {
    const cabinet = await jouerScenario(SEND, RESEND_REFUSE, contexte, { source: levee() })
    expect(cabinet.r.statut).toBe(502)
    expect(erreurDe(cabinet.r)).toMatch(/^Échec de l'envoi/)
    expect(rpcs(cabinet.monde, 'rendre_un_envoi').map((e) => decrire(e))).toEqual(['rpc rendre_un_envoi (service)'])
    expect(cabinet.monde.envoisDuJour).toEqual({ [D]: 0 })
    expect(journalDesEnvois(cabinet.monde)).toEqual([])
    const client = await jouerScenario(SEND, CLIENT_AU_PLAFOND, contexte, {
      source: levee(),
      apres: (m) => {
        m.envoisDuJour[D] = PLAFOND_DES_ENVOIS_PAR_JOUR - 1
        m.resend.envoyer = () => ({ data: null, error: { name: 'validation_error', statusCode: 422, message: 'Adresse refusée' } })
      },
    })
    expect(client.r.statut).toBe(502)
    expect(client.monde.envoisDuJour[D]).toBe(PLAFOND_DES_ENVOIS_PAR_JOUR - 1)
  })

  it('une issue inconnue garde la réservation et s’écrit au journal des envois, sans identifiant de Resend, la réponse le disant', async () => {
    for (const s of [RESEND_EN_ERREUR, RESEND_QUI_LEVE]) {
      const { monde, r, fonction } = await jouerScenario(SEND, s, contexte, { source: levee() })
      expect(r.statut, s.nom).toBe(502)
      expect(erreurDe(r), s.nom).toMatch(/l'issue de l'envoi n'est pas connue\. Il est noté comme tel au journal des envois/)
      expect(fonction.source).toContain(erreurDe(r).slice(0, 60))
      expect(monde.envoisDuJour, s.nom).toEqual({ [D]: 1 })
      expect(rpcs(monde, 'rendre_un_envoi'), s.nom).toEqual([])
      const journal = journalDesEnvois(monde)
      expect(journal, s.nom).toHaveLength(1)
      expect(journal[0], s.nom).toMatchObject({ dossier_id: D, type: 'facture', resend_id: null, issue_inconnue: true })
      expect(monde.journaux.some((j) => j.texte.includes('acheteur-cite@')), s.nom).toBe(false)
    }
  })

  it('une issue inconnue au client : la réservation reste dans le plafond du jour', async () => {
    const { monde, r } = await jouerScenario(SEND, CLIENT_AU_PLAFOND, contexte, {
      source: levee(),
      apres: (m) => {
        m.envoisDuJour[D] = PLAFOND_DES_ENVOIS_PAR_JOUR - 1
        m.resend.envoyer = () => ({ data: null, error: { name: 'internal_server_error', statusCode: 500, message: 'Internal server error' } })
      },
    })
    expect(r.statut).toBe(502)
    expect(monde.envoisDuJour[D]).toBe(PLAFOND_DES_ENVOIS_PAR_JOUR)
    expect(journalDesEnvois(monde).filter((e) => e.issue_inconnue === true)).toHaveLength(1)
  })

  it('une issue inconnue que le journal refuse : le message d’hier, sous le code de l’erreur seul', async () => {
    const { monde, r } = await jouerScenario(SEND, RESEND_EN_ERREUR, contexte, {
      source: levee(),
      apres: (m) => { m.pannes.push({ table: 'emails_envoyes', operation: 'insert', erreur: { message: 'délai dépassé pour acheteur@exemple.invalid', code: '57014' } }) },
    })
    expect(r.statut).toBe(502)
    expect(erreurDe(r)).toMatch(/l'issue de l'envoi n'est pas connue, et il n'est pas journalisé/)
    expect(monde.journaux.map((j) => j.texte)).toContain('[send-email] envoi à l\'issue inconnue NON noté au journal (57014)')
    expect(monde.journaux.some((j) => j.texte.includes('acheteur@'))).toBe(false)
  })

  it('la relance d’une demande à l’issue inconnue : réservée sous le plafond, notée à l’adresse de l’accès, sans relance inscrite', async () => {
    const { monde, r } = await jouerScenario(SEND, RELANCE_DE_DEMANDE, contexte, {
      source: levee(),
      apres: (m) => { m.resend.envoyer = () => ({ data: null, error: { name: 'internal_server_error', statusCode: 500, message: 'Internal server error' } }) },
    })
    expect(r.statut).toBe(502)
    expect(monde.envoisDuJour[D]).toBe(1)
    const notes = journalDesEnvois(monde).filter((e) => e.issue_inconnue === true)
    expect(notes).toHaveLength(1)
    expect(notes[0]).toMatchObject({ type: 'relance_demande', resend_id: null })
    expect(String(notes[0].destinataire)).toMatch(/@/)
    expect(monde.journal.some((e) => e.genre === 'ecriture' && e.table === 'relances_demandes')).toBe(false)
    expect(rpcs(monde, 'journaliser_relance_de_demande')).toEqual([])
  })

  it('un défaut planté : rendre la réservation sur toute erreur — une issue inconnue sortirait du plafond', async () => {
    const plante = levee().replace(
      '    if (envoiRefuseParResend(sendError)) await rendreLEnvoi(admin, dossierId, reservation)\n    else {',
      '    await rendreLEnvoi(admin, dossierId, reservation)\n    {',
    )
    expect(plante).not.toBe(levee())
    const { monde } = await jouerScenario(SEND, RESEND_EN_ERREUR, contexte, { source: plante })
    expect(monde.envoisDuJour).toEqual({ [D]: 0 })
  })
})
