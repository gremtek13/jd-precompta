import { generateKeyPairSync } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { CONTRATS, jugerScenario, type Contexte, type ContratFonction, type Scenario } from '../test/contratsFonctions'
import { ID, identifiantGenere, muter, prechauffer, requeteDe, sourceDe, type Monde, type Resultat } from '../test/fonctionsEdge'

// FILET DU 01/01/2027 — BANQUE-CONNEXION (lot edge-E05). Le relevé adverse du 01/01/2027 a nommé trois chemins de la connexion
// bancaire (bac à sable d'Enable Banking) qu'aucun scénario du contrat ne traversait : le contrat n'a ni retrait, ni finalisation
// qui aboutit, ni mouvements sous un accord expiré. Chaque cas est éprouvé par le défaut planté qui le fait tomber (plus bas).
//  - banque#1 : le retrait referme l'accord chez la banque AVANT d'effacer la connexion ; un refus du prestataire la garde (502,
//    `fermeture_impossible`), « Retirer quand même » (`forcer`) passe outre sans appel.
//  - banque#2 : un renouvellement referme l'accord qu'il remplace, et dit s'il n'a pas pu (`avertissement`).
//  - banque#4 : des mouvements demandés sous un accord expiré se refusent (409, `accord_expire`) avant tout appel.

const contexte: Contexte = { entetesDuNavigateur: [] }
const contrat: ContratFonction = (() => {
  const c = CONTRATS.find((x) => x.slug === 'banque-connexion')
  if (!c) throw new Error('aucun contrat pour banque-connexion')
  return c
})()
const servie = () => sourceDe('banque-connexion')
const D = ID.dossier

// Une clé RSA fabriquée pour l'essai, jamais une vraie (le jeton RS256 de l'application se signe avec elle).
let CLE_PRIVEE = ''
const env = () => ({ ENABLE_BANKING_CLE_PRIVEE: CLE_PRIVEE })
const SESSION = 'session-bancaire-du-filet'
const SESSION_NEUVE = 'session-neuve-du-filet'
const JETON_RETOUR = 'e0000000-0000-4000-8000-0000000000e5'
const COMPTE = { uid: 'uid-du-compte-du-filet', empreinte: 'empreinte-du-compte-du-filet', nom: 'Compte courant', devise: 'EUR', iban_fin: '0042' }
const FERMETURE = `réseau DELETE api.enablebanking.com/sessions/${SESSION}`

const corpsDe = (r: Resultat) => (r.json && typeof r.json === 'object' ? r.json : {}) as Record<string, unknown>
const connexions = (m: Monde) => m.base.connexions_bancaires ?? []

/** Une connexion active du dossier, son accord valable jusqu'en 2099 (ou jusqu'à `validite`). */
function connexionActive(m: Monde, valeurs: Record<string, unknown> = {}) {
  m.secrets.push(SESSION, SESSION_NEUVE, JETON_RETOUR, COMPTE.uid)
  m.base.connexions_bancaires = [{
    id: identifiantGenere(), dossier_id: D, banque_nom: 'Banque fictive', banque_pays: 'FR', type_acces: 'personal',
    environnement: 'sandbox', etat: 'active', jeton_etat: JETON_RETOUR, session_id: SESSION,
    valide_jusqu_au: '2099-01-01T00:00:00Z', comptes: [], compte_uid: null, compte_empreinte: null, ...valeurs,
  }]
}
/** Le prestataire, requête par requête : `repondre(méthode, chemin)`. */
function prestataire(m: Monde, repondre: (methode: string, chemin: string) => Response) {
  m.hotes['api.enablebanking.com'] = (requete) => repondre(requete.method, new URL(requete.url).pathname)
}
const requeteDuChef = (corps: Record<string, unknown>) => (s: string) => requeteDe(s, { personne: 'chef', corps })

// banque#1 : le retrait.
const RETRAIT = { action: 'retirer', dossierId: D }
const RETRAIT_REFUSE_PAR_LA_BANQUE: Scenario = {
  nom: 'banque#1 — retirer, la banque refuse de refermer l’accord (500) : 502 `fermeture_impossible`, la connexion gardée',
  env,
  preparer: (m) => { connexionActive(m); prestataire(m, () => Response.json({ message: 'x' }, { status: 500 })) },
  requete: requeteDuChef(RETRAIT),
  attendu: {
    statut: 502, refusEnFrancais: true, depenses: [FERMETURE],
    verifier: (r, m) => [
      ...(corpsDe(r).fermeture_impossible === true ? [] : [`la réponse : ${r.texte.slice(0, 200)}`]),
      ...(connexions(m).length === 1 ? [] : ['la connexion effacée']),
    ],
  },
}
const RETRAIT_ACCEPTE: Scenario = {
  nom: 'banque#1 — retirer, la banque referme l’accord (204) : la fermeture d’abord, puis la connexion effacée',
  env,
  preparer: (m) => { connexionActive(m); prestataire(m, (methode) => (methode === 'DELETE' ? new Response(null, { status: 204 }) : Response.json({}, { status: 500 }))) },
  requete: requeteDuChef(RETRAIT),
  attendu: {
    statut: 200, depenses: [FERMETURE, 'écriture delete connexions_bancaires'],
    verifier: (r, m) => (corpsDe(r).ok === true && connexions(m).length === 0 ? [] : [`${r.texte.slice(0, 200)} ; ${connexions(m).length} connexion(s)`]),
  },
}
const RETRAIT_FORCE: Scenario = {
  nom: 'banque#1 — « Retirer quand même » (`forcer`) : la connexion effacée sans appeler la banque',
  env,
  preparer: (m) => { connexionActive(m); prestataire(m, () => Response.json({ message: 'x' }, { status: 500 })) },
  requete: requeteDuChef({ ...RETRAIT, forcer: true }),
  attendu: {
    statut: 200, depenses: ['écriture delete connexions_bancaires'],
    verifier: (r, m) => (corpsDe(r).ok === true && connexions(m).length === 0 ? [] : [`${r.texte.slice(0, 200)} ; ${connexions(m).length} connexion(s)`]),
  },
}

// banque#2 : le renouvellement d'un accord actif, au retour de la banque.
const renouvellement = (fermetureDeLAncienne: number): Scenario['preparer'] => (m) => {
  connexionActive(m)
  prestataire(m, (methode, chemin) => {
    if (methode === 'POST' && chemin === '/sessions') {
      return Response.json({ session_id: SESSION_NEUVE, accounts: [], access: { valid_until: '2099-06-01T00:00:00Z' } })
    }
    if (methode === 'GET' && chemin === '/application') return Response.json({ environment: 'SANDBOX' })
    if (methode === 'DELETE') return fermetureDeLAncienne === 204 ? new Response(null, { status: 204 }) : Response.json({ message: 'x' }, { status: fermetureDeLAncienne })
    return Response.json({ message: 'inattendu' }, { status: 418 })
  })
}
const DEPENSES_DU_RENOUVELLEMENT = [
  'réseau POST api.enablebanking.com/sessions', 'réseau GET api.enablebanking.com/application',
  'écriture update connexions_bancaires', FERMETURE,
]
const RETOUR = { action: 'finaliser', state: JETON_RETOUR, code: 'code-du-filet' }
const nouvelleSessionEcrite = (m: Monde): string[] => {
  const c = connexions(m)[0]
  return c?.session_id === SESSION_NEUVE && c.jeton_etat !== JETON_RETOUR && c.etat === 'active' ? [] : [`connexion : ${JSON.stringify([c?.session_id === SESSION_NEUVE, c?.jeton_etat === JETON_RETOUR, c?.etat])}`]
}
const RENOUVELLEMENT_QUI_REFERME: Scenario = {
  nom: 'banque#2 — un renouvellement : la nouvelle session écrite, puis l’accord remplacé refermé chez la banque, sans avertissement',
  env,
  preparer: renouvellement(204),
  requete: requeteDuChef(RETOUR),
  attendu: {
    statut: 200, depenses: DEPENSES_DU_RENOUVELLEMENT,
    verifier: (r, m) => [
      ...(corpsDe(r).renouvellement === true && corpsDe(r).avertissement === null ? [] : [`la réponse : ${r.texte.slice(0, 200)}`]),
      ...nouvelleSessionEcrite(m),
    ],
  },
}
const RENOUVELLEMENT_SANS_FERMETURE: Scenario = {
  nom: 'banque#2 — un renouvellement dont l’accord remplacé ne se referme pas (500) : 200, et l’avertissement le dit',
  env,
  preparer: renouvellement(500),
  requete: requeteDuChef(RETOUR),
  attendu: {
    statut: 200, depenses: DEPENSES_DU_RENOUVELLEMENT,
    verifier: (r, m) => [
      ...(corpsDe(r).avertissement === "L'accord précédent n'a pas pu être refermé chez la banque : il expirera de lui-même."
        ? [] : [`l’avertissement : ${String(corpsDe(r).avertissement)}`]),
      ...nouvelleSessionEcrite(m),
    ],
  },
}

// banque#4 : des mouvements sous un accord expiré.
const MOUVEMENTS_SOUS_UN_ACCORD_EXPIRE: Scenario = {
  nom: 'banque#4 — des mouvements sous un accord expiré : 409 `accord_expire`, rien d’appelé',
  env,
  preparer: (m) => {
    connexionActive(m, { comptes: [COMPTE], compte_uid: COMPTE.uid, compte_empreinte: COMPTE.empreinte, valide_jusqu_au: '2020-01-01T00:00:00Z' })
    prestataire(m, () => Response.json({ transactions: [] }))
  },
  requete: requeteDuChef({ action: 'mouvements', dossierId: D, du: '2026-11-01', au: '2026-11-30' }),
  attendu: {
    statut: 409, refusEnFrancais: true, aucuneDepense: true,
    verifier: (r) => (corpsDe(r).accord_expire === true ? [] : [`la réponse : ${r.texte.slice(0, 200)}`]),
  },
}

const SCENARIOS: readonly Scenario[] = [
  RETRAIT_REFUSE_PAR_LA_BANQUE, RETRAIT_ACCEPTE, RETRAIT_FORCE, RENOUVELLEMENT_QUI_REFERME, RENOUVELLEMENT_SANS_FERMETURE,
  MOUVEMENTS_SOUS_UN_ACCORD_EXPIRE,
]
const juger = (s: Scenario, source?: string) => jugerScenario(contrat, s, contexte, source)

// Les défauts PLANTÉS du relevé, transpilés une fois, d'avance.
const MUTEES = {
  refusDeLaBanqueIgnore: () => muter(servie(), [['if (!r || (!reussi(r) && r.statut !== 404)) {', 'if (!r) {']]),
  forcerInverse: () => muter(servie(), [['if (aRefermer && payload.forcer !== true) {', 'if (aRefermer && payload.forcer === true) {']]),
  ancienneJamaisRefermee: () => muter(servie(), [['if (ancienneSession && ancienneSession !== sessionId) {', 'if (ancienneSession && ancienneSession === sessionId) {']]),
  expirationIgnoree: () => muter(servie(), [['if (typeof connexion.valide_jusqu_au !== "string" || Date.parse(connexion.valide_jusqu_au) <= Date.now()) {',
    'if (typeof connexion.valide_jusqu_au !== "string") {']]),
} as const
beforeAll(() => {
  CLE_PRIVEE = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) as string
  prechauffer(servie())
  for (const mutee of Object.values(MUTEES)) prechauffer(mutee())
})

describe('Filet du 01/01/2027 — banque-connexion : la source servie', () => {
  it.each(SCENARIOS.map((s) => [s.nom, s] as const))('%s', async (_nom, s) => {
    expect(await juger(s)).toEqual([])
  })
})

describe('Filet du 01/01/2027 — banque-connexion : les défauts plantés tombent', () => {
  it('banque#1 : le refus de la banque ignoré — la connexion effacée, l’accord laissé ouvert', async () => {
    expect(await juger(RETRAIT_REFUSE_PAR_LA_BANQUE, MUTEES.refusDeLaBanqueIgnore())).not.toEqual([])
  })

  it('banque#1, la variante : `forcer` inversé — le retrait ordinaire ne prévient plus la banque, le forcé l’appelle', async () => {
    const mutee = MUTEES.forcerInverse()
    expect(await juger(RETRAIT_ACCEPTE, mutee)).not.toEqual([])
    expect(await juger(RETRAIT_FORCE, mutee)).not.toEqual([])
  })

  it('banque#2 : l’accord remplacé jamais refermé — rien ne part, et rien ne le dit', async () => {
    const mutee = MUTEES.ancienneJamaisRefermee()
    expect(await juger(RENOUVELLEMENT_QUI_REFERME, mutee)).not.toEqual([])
    expect(await juger(RENOUVELLEMENT_SANS_FERMETURE, mutee)).not.toEqual([])
  })

  it('banque#4 : l’expiration ignorée — l’appel part sous un accord expiré', async () => {
    expect(await juger(MOUVEMENTS_SOUS_UN_ACCORD_EXPIRE, MUTEES.expirationIgnoree())).not.toEqual([])
  })
})
