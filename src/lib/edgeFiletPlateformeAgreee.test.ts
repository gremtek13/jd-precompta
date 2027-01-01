import { createHash } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  CONTRATS, SCENARIOS_AUTEUR_DES_CONNEXIONS, jugerScenario, type Contexte, type ContratFonction, type Scenario,
} from '../test/contratsFonctions'
import { ID, decrire, depensesDe, muter, prechauffer, requeteDe, sourceDe, type Monde, type Resultat } from '../test/fonctionsEdge'

// FILET DU 01/01/2027 — PLATEFORME-AGREEE (lot edge-E02 du relevé adverse des Edge Functions). Quatorze modifications de la
// source que les relecteurs ont données pour invisibles au filet : un filtre de dossier perdu sur la connexion (la lecture, le
// retrait), le refus d'une relève que Super PDP synchronise déjà, la marque d'acompte que le cycle de vie relit, une issue de
// dépôt inconnue écrite en échec (la facture repartirait), la réservation faite avant le jeton, un refus au dépôt rendu en 200,
// une issue non enregistrée tue, le point de reprise écrit sans sa borne, le contrôle de l'empreinte d'un achat reçu, la réception
// concurrente (23505), le détail d'un 601 rendu pour tout écart, une page de recherche sans réponse prise pour une page vide.
//
// Chaque cas part d'un scénario du contrat de la fonction (`CONTRATS`, contratsFonctions.ts), dont il reprend la préparation
// — la connexion, la facture, l'accès du client —, et amende le monde au plus petit. Il se juge par `jugerScenario` : le statut,
// les dépenses, ce qui est écrit dans la fausse base et le faux stockage, plus les contrôles qui valent partout (aucun secret ni
// texte de panne dans une réponse ou un journal). Puis chaque MUTATION du lot est plantée en mémoire (`muter`) : le cas qui la
// garde doit y trouver une faute. La source servie ne change jamais.

const contexte: Contexte = { entetesDuNavigateur: [] }
const contrat: ContratFonction = (() => {
  const c = CONTRATS.find((x) => x.slug === 'plateforme-agreee')
  if (!c) throw new Error('aucun contrat pour plateforme-agreee')
  return c
})()
const SERVIE = sourceDe('plateforme-agreee')

// Les valeurs des briques de plateforme-agreee dans contratsFonctions.ts (non exportées) : un écart fait tomber les cas, jamais
// ne les rend verts à tort.
const D = ID.dossier
const VOISIN = ID.dossierAutreCabinet
const HOTE = 'pa.plateforme-fictive.fr'
const VERSION = '2026-10-01T08:00:00Z'
const FACTURE = 'fa000000-0000-4000-8000-00000000000a'
const DEPOT = { action: 'deposer', dossierId: D, version: VERSION, factureId: FACTURE }
const SECRET_DU_VOISIN = 'secret-de-la-connexion-du-voisin'

const corpsDe = (r: Resultat) => (r.json && typeof r.json === 'object' ? r.json : {}) as Record<string, unknown>
const lignes = (m: Monde, table: string) => m.base[table] ?? []
const depenses = (m: Monde) => depensesDe(m.journal).map(decrire)
const faute = (ok: boolean, quoi: string) => (ok ? [] : [quoi])

/** La préparation d'un scénario du contrat, reprise telle quelle. */
function preparationDe(nom: RegExp): NonNullable<Scenario['preparer']> {
  const s = [...SCENARIOS_AUTEUR_DES_CONNEXIONS, ...contrat.scenarios].find((x) => nom.test(x.nom))
  if (!s?.preparer) throw new Error(`aucun scénario de plateforme-agreee ne répond à ${nom}`)
  return s.preparer
}
const CONNEXION = preparationDe(/^retirer — le chef : admis$/)
const CONNEXION_ET_CLIENT_VENTES = preparationDe(/^retirer — client « Ventes » : admis$/)
const FACTURE_A_DEPOSER = preparationDe(/^le chef : sa facture se dépose, et la transmission réservée porte son compte/)
const REFUS_A_RELEVER = preparationDe(/^le chef : le refus de l’acheteur se relève, et le statut lu porte son compte/)
const RELEVE_DU_CLIENT = preparationDe(/^lister_achats — une connexion que le cabinet a écrite/)
const ACHAT_DU_CLIENT = preparationDe(/^recevoir_achat — une connexion que le cabinet a écrite/)

/** Une connexion pour le dossier d'un AUTRE cabinet, avec son secret à elle. */
function connexionDuVoisin(m: Monde) {
  const mienne = lignes(m, 'connexions_plateformes')[0]
  if (!mienne) throw new Error('la connexion du dossier manque')
  m.secrets.push(SECRET_DU_VOISIN)
  m.base.connexions_plateformes.push({ ...mienne, dossier_id: VOISIN, client_id: 'client-du-voisin', client_secret: SECRET_DU_VOISIN })
}
/** Le dossier n'a plus de connexion : la seule de la base est celle du voisin. */
function seuleLaConnexionDuVoisin(m: Monde) {
  connexionDuVoisin(m)
  m.base.connexions_plateformes = lignes(m, 'connexions_plateformes').filter((c) => c.dossier_id === VOISIN)
}
/** La plateforme : ce chemin répond comme on le dit, le reste comme avant. */
function surLeChemin(m: Monde, methode: string, chemin: string, reponse: (requete: Request) => Response | Promise<Response>) {
  const suite = m.hotes[HOTE]
  m.hotes[HOTE] = async (requete) => (requete.method === methode && new URL(requete.url).pathname === chemin ? reponse(requete) : suite(requete))
}
const appelsAuDepot = (m: Monde) => m.journal.filter((e) => e.genre === 'reseau' && e.methode === 'POST' && e.chemin === '/afnor/v1/flows').length

const scenario = (s: Scenario) => s

// ── LA CONNEXION, FERMÉE SUR SON DOSSIER (edge-plateforme-acces#1 et #2, bloquantes) ─────────────────────────────────────

const RETIRER = (personne: 'chef' | 'client') => scenario({
  nom: `retirer par ${personne} : la connexion du dossier part, celle du dossier d’un autre cabinet reste, son secret intact`,
  preparer: (m, v) => { (personne === 'chef' ? CONNEXION : CONNEXION_ET_CLIENT_VENTES)(m, v); connexionDuVoisin(m) },
  requete: (s) => requeteDe(s, { personne, corps: { action: 'retirer', dossierId: D } }),
  attendu: {
    statut: 200, depenses: ['écriture delete connexions_plateformes'],
    verifier: (_r, m) => {
      const restes = lignes(m, 'connexions_plateformes')
      return faute(restes.length === 1 && restes[0].dossier_id === VOISIN && restes[0].client_secret === SECRET_DU_VOISIN,
        `connexions restées : ${JSON.stringify(restes.map((c) => c.dossier_id))}`)
    },
  },
})

const STATUT_SANS_CONNEXION = scenario({
  nom: 'statut : le dossier sans connexion, une seule en base (celle d’un autre cabinet) — rien n’est servi',
  preparer: (m, v) => { CONNEXION(m, v); seuleLaConnexionDuVoisin(m) },
  requete: (s) => requeteDe(s, { personne: 'chef', corps: { action: 'statut', dossierId: D } }),
  attendu: { statut: 200, aucuneDepense: true, verifier: (r) => faute(corpsDe(r).connexion === null, r.texte.slice(0, 200)) },
})

const STATUT_DES_DEUX = scenario({
  nom: 'statut : deux connexions en base, la sienne et celle d’un autre cabinet — la sienne seule est servie',
  preparer: (m, v) => { CONNEXION(m, v); connexionDuVoisin(m) },
  requete: (s) => requeteDe(s, { personne: 'chef', corps: { action: 'statut', dossierId: D } }),
  attendu: {
    statut: 200, aucuneDepense: true,
    verifier: (r) => faute((corpsDe(r).connexion as Record<string, unknown> | null)?.client_id === 'client-plateforme', r.texte.slice(0, 200)),
  },
})

const TESTER_SANS_CONNEXION = scenario({
  nom: 'tester : le dossier sans connexion — 409, rien n’est appelé avec la connexion d’un autre dossier',
  preparer: (m, v) => { CONNEXION(m, v); seuleLaConnexionDuVoisin(m) },
  requete: (s) => requeteDe(s, { personne: 'chef', corps: { action: 'tester', dossierId: D } }),
  attendu: { statut: 409, refusEnFrancais: true, aucuneDepense: true },
})

const LISTE_DU_CLIENT_SANS_CONNEXION = scenario({
  nom: 'lister_achats (client « Achats ») : le dossier sans connexion — 409 « sans_plateforme », la connexion du voisin jamais lue pour lui',
  preparer: (m, v) => { RELEVE_DU_CLIENT(m, v); seuleLaConnexionDuVoisin(m) },
  requete: (s) => requeteDe(s, { personne: 'client', corps: { action: 'lister_achats', dossierId: D } }),
  attendu: { statut: 409, refusEnFrancais: true, aucuneDepense: true, verifier: (r) => faute(corpsDe(r).raison === 'sans_plateforme', r.texte.slice(0, 200)) },
})

const LISTE_DU_CLIENT_DES_DEUX = scenario({
  nom: 'lister_achats (client « Achats ») : deux connexions en base — la relève part sur la sienne',
  preparer: (m, v) => { RELEVE_DU_CLIENT(m, v); connexionDuVoisin(m) },
  requete: (s) => requeteDe(s, { personne: 'client', corps: { action: 'lister_achats', dossierId: D } }),
  attendu: { statut: 200, depenses: [`réseau POST ${HOTE}/oauth/token`, `réseau POST ${HOTE}/afnor/v1/flows/search`] },
})

// ── LA RELÈVE DU CLIENT D'UN DOSSIER QUE SUPER PDP SYNCHRONISE (edge-plateforme-acces#3, edge-plateforme-reception#3) ──────

const identifiantsSuperPdp = (m: Monde, dossier: string) => {
  m.secrets.push('secret-superpdp-du-filet')
  m.base.superpdp_credentials = [...lignes(m, 'superpdp_credentials'),
    { dossier_id: dossier, client_id: 'client-superpdp-du-filet', client_secret: 'secret-superpdp-du-filet', updated_at: VERSION }]
}
const SUPERPDP = (action: 'lister_achats' | 'recevoir_achat') => scenario({
  nom: `${action} (client « Achats ») : Super PDP synchronise le dossier — 409 « superpdp », ni jeton ni téléchargement, aucune pièce`,
  preparer: (m, v) => { (action === 'lister_achats' ? RELEVE_DU_CLIENT : ACHAT_DU_CLIENT)(m, v); identifiantsSuperPdp(m, D) },
  requete: (s) => requeteDe(s, {
    personne: 'client',
    corps: action === 'lister_achats'
      ? { action, dossierId: D } : { action, dossierId: D, version: VERSION, flowId: 'achat-1' },
  }),
  attendu: {
    statut: 409, refusEnFrancais: true, aucuneDepense: true,
    verifier: (r, m) => [
      ...faute(corpsDe(r).raison === 'superpdp', r.texte.slice(0, 200)),
      ...faute(lignes(m, 'pieces').length === 0 && m.fichiers.size === 0, 'une pièce ou un fichier écrit'),
    ],
  },
})
const SUPERPDP_ILLISIBLE = (action: 'lister_achats' | 'recevoir_achat') => scenario({
  nom: `${action} (client « Achats ») : la synchronisation Super PDP illisible — 503, le côté fermé, rien d’appelé`,
  preparer: (m, v) => {
    ;(action === 'lister_achats' ? RELEVE_DU_CLIENT : ACHAT_DU_CLIENT)(m, v)
    m.pannes.push({ table: 'superpdp_credentials', operation: 'select', erreur: { code: '57014', message: 'délai dépassé pour Super PDP fictif' } })
  },
  requete: (s) => requeteDe(s, {
    personne: 'client',
    corps: action === 'lister_achats'
      ? { action, dossierId: D } : { action, dossierId: D, version: VERSION, flowId: 'achat-1' },
  }),
  attendu: { statut: 503, refusEnFrancais: true, aucuneDepense: true },
})

// ── LE CYCLE DE VIE : LA MARQUE D'ACOMPTE RELUE (edge-plateforme-cycle#1) ────────────────────────────────────────────────

/** Le message du refus (210) servi avec le type de document et, au besoin, le numéro qu'on lui donne. */
function messageDuRefus(m: Monde, remplacer: (xml: string) => string) {
  const suite = m.hotes[HOTE]
  m.hotes[HOTE] = async (requete) => {
    const reponse = await suite(requete)
    if (new URL(requete.url).pathname !== '/afnor/v1/flows/statut-210') return reponse
    return new Response(remplacer(await reponse.text()), { headers: { 'Content-Type': 'application/xml' } })
  }
}
const typeDuDocument = (type: string) => (xml: string) => {
  const avant = '<ram:TypeCode>380</ram:TypeCode>'
  if (xml.split(avant).length !== 2) throw new Error('le type du document du refus a changé dans l’exemple')
  return xml.replace(avant, `<ram:TypeCode>${type}</ram:TypeCode>`)
}
const gardeUnRefus = (factureId: string) => (r: Resultat, m: Monde) => {
  const lus = lignes(m, 'statuts_factures_recus')
  return faute(lus.length === 1 && lus[0].code === '210' && lus[0].facture_id === factureId,
    `statuts gardés : ${JSON.stringify(lus.map((l) => ({ code: l.code, facture: l.facture_id })))} — ${r.texte.slice(0, 300)}`)
}

const REFUS_D_UN_ACOMPTE = scenario({
  nom: 'relever : le refus (210) d’une facture d’acompte, message de type 386 — gardé sur la facture',
  preparer: (m, v) => {
    REFUS_A_RELEVER(m, v)
    Object.assign(lignes(m, 'factures_emises')[0], { acompte: true, date_versement_acompte: '2027-09-20' })
    messageDuRefus(m, typeDuDocument('386'))
  },
  requete: (s) => requeteDe(s, { personne: 'chef', corps: { action: 'relever', dossierId: D } }),
  attendu: { statut: 200, verifier: gardeUnRefus(FACTURE) },
})

const ACOMPTE_CORRIGE = 'fa000000-0000-4000-8000-0000000000ac'
const REFUS_DE_L_AVOIR_D_UN_ACOMPTE = scenario({
  nom: 'relever : le refus (210) de l’avoir d’une facture d’acompte, message de type 503 — gardé sur l’avoir',
  preparer: (m, v) => {
    REFUS_A_RELEVER(m, v)
    const avoir = lignes(m, 'factures_emises')[0]
    m.base.factures_emises.push({ ...avoir, id: ACOMPTE_CORRIGE, numero: 'F2027-0040', date_emission: '2027-09-20', acompte: true, date_versement_acompte: '2027-09-20' })
    Object.assign(avoir, { type: 'avoir', facture_origine_id: ACOMPTE_CORRIGE })
    messageDuRefus(m, typeDuDocument('503'))
  },
  requete: (s) => requeteDe(s, { personne: 'chef', corps: { action: 'relever', dossierId: D } }),
  attendu: { statut: 200, verifier: gardeUnRefus(FACTURE) },
})

// ── LE CYCLE DE VIE : LE DÉTAIL D'UN ÉCART, ET UNE PAGE SANS RÉPONSE (edge-plateforme-cycle#2 et #3) ─────────────────────

const REFUS_D_UNE_FACTURE_INCONNUE = scenario({
  nom: 'relever : un refus au SIREN du dossier sur une facture qu’il n’a pas — écarté, sans le détail réservé au 601',
  preparer: (m, v) => {
    REFUS_A_RELEVER(m, v)
    messageDuRefus(m, (xml) => {
      const avant = '<ram:IssuerAssignedID>F2027-0042</ram:IssuerAssignedID>'
      if (xml.split(avant).length !== 2) throw new Error('la référence du refus a changé dans l’exemple')
      return xml.replace(avant, '<ram:IssuerAssignedID>F2027-0999</ram:IssuerAssignedID>')
    })
  },
  requete: (s) => requeteDe(s, { personne: 'chef', corps: { action: 'relever', dossierId: D } }),
  attendu: {
    statut: 200,
    verifier: (r, m) => {
      const issues = (corpsDe(r).issues ?? []) as Record<string, unknown>[]
      return [
        ...faute(issues.length === 1 && issues[0].issue === 'ecarte' && issues[0].detail === null, `issues : ${JSON.stringify(issues)}`),
        ...faute(lignes(m, 'statuts_factures_recus').length === 0, 'un statut gardé'),
      ]
    },
  },
})

const RECHERCHE_DES_STATUTS_MUETTE = scenario({
  nom: 'relever : la recherche des statuts sans réponse (statut 0) — 504 « pas répondu à temps », le point de reprise intact',
  preparer: (m, v) => {
    REFUS_A_RELEVER(m, v)
    surLeChemin(m, 'POST', '/afnor/v1/flows/search', () => { throw new TypeError('la connexion s’est coupée') })
  },
  requete: (s) => requeteDe(s, { personne: 'chef', corps: { action: 'relever', dossierId: D } }),
  attendu: {
    statut: 504, refusEnFrancais: true,
    depenses: [`réseau POST ${HOTE}/oauth/token`, `réseau POST ${HOTE}/afnor/v1/flows/search`],
    verifier: (r, m) => [
      ...faute(/n'a pas répondu à temps/.test(String(corpsDe(r).error)), r.texte.slice(0, 200)),
      ...faute(lignes(m, 'connexions_plateformes')[0]?.cycle_vie_depuis === null, 'le point de reprise des statuts a bougé'),
    ],
  },
})

// ── LE DÉPÔT D'UNE FACTURE (edge-plateforme-depot#1 à #4) ─────────────────────────────────────────────────────────────

/**
 * L'index unique `transmissions_factures_une_active` (supabase/schema/20261008045542_transmissions_des_factures.sql) : une
 * transmission en « envoi », « depose » ou « accepte » retient la réservation suivante de la même facture (23505). Le faux
 * PostgREST ne tient que des contraintes totales : le cas le rejoue ENTRE les deux clics, sur l'état que le premier a laissé.
 */
function indexDesTransmissionsActives(m: Monde) {
  const active = lignes(m, 'transmissions_factures')
    .some((t) => t.facture_id === FACTURE && ['envoi', 'depose', 'accepte'].includes(String(t.etat)))
  if (active) {
    m.pannes.push({
      table: 'transmissions_factures', operation: 'insert',
      erreur: { code: '23505', message: 'duplicate key value violates unique constraint "transmissions_factures_une_active"' },
    })
  }
}
const ISSUES_INCONNUES: readonly (readonly [string, () => Response])[] = [
  ['503', () => Response.json({ errorCode: 'INTERNAL_ERROR' }, { status: 503 })],
  ['202 sans identifiant de flux', () => Response.json({}, { status: 202 })],
]
const ISSUE_INCONNUE = ([quoi, reponse]: readonly [string, () => Response]) => scenario({
  nom: `deposer : une issue inconnue (${quoi}) reste « envoi », et le second clic ne redépose pas (409, aucun POST /flows)`,
  preparer: (m, v) => { FACTURE_A_DEPOSER(m, v); surLeChemin(m, 'POST', '/afnor/v1/flows', reponse) },
  requete: (s) => requeteDe(s, { personne: 'chef', corps: DEPOT }),
  precedentes: [{
    statut: 200,
    verifier: (m) => {
      const t = lignes(m, 'transmissions_factures')
      return faute(t.length === 1 && t[0].etat === 'envoi' && t[0].flux_id === null && /le suivi dira/.test(String(t[0].detail)),
        `après le premier clic : ${JSON.stringify(t.map((x) => ({ etat: x.etat, flux: x.flux_id, detail: x.detail })))}`)
    },
    ensuite: indexDesTransmissionsActives,
  }],
  attendu: {
    statut: 409, refusEnFrancais: true,
    verifier: (r, m) => [
      ...faute(corpsDe(r).deja === true, r.texte.slice(0, 200)),
      ...faute(appelsAuDepot(m) === 0, `le second clic a redéposé : ${appelsAuDepot(m)} POST /flows`),
      ...faute(lignes(m, 'transmissions_factures').length === 1 && lignes(m, 'transmissions_factures')[0].etat === 'envoi',
        `transmissions : ${JSON.stringify(lignes(m, 'transmissions_factures').map((t) => t.etat))}`),
    ],
  },
})

const JETON_REFUSE_AU_DEPOT = scenario({
  nom: 'deposer : le jeton refusé (401) — 502, identifiants refusés, aucune transmission réservée, le jeton seul demandé',
  preparer: (m, v) => {
    FACTURE_A_DEPOSER(m, v)
    surLeChemin(m, 'POST', '/oauth/token', () => Response.json({ error: 'invalid_client' }, { status: 401 }))
  },
  requete: (s) => requeteDe(s, { personne: 'chef', corps: DEPOT }),
  attendu: {
    // Le jeton se demande deux fois (le secret en en-tête, puis dans le corps) : rien d'autre ne part, et rien ne s'écrit.
    statut: 502, refusEnFrancais: true, depenses: [`réseau POST ${HOTE}/oauth/token`, `réseau POST ${HOTE}/oauth/token`],
    verifier: (r, m) => [
      ...faute(corpsDe(r).identifiants_refuses === true, r.texte.slice(0, 200)),
      ...faute(lignes(m, 'transmissions_factures').length === 0, 'une transmission réservée avant le jeton'),
    ],
  },
})

const REFUS_AU_DEPOT = scenario({
  nom: 'deposer : la plateforme refuse le dépôt (403) — 502 qui le dit, accès refusé, la transmission en « echec »',
  preparer: (m, v) => {
    FACTURE_A_DEPOSER(m, v)
    surLeChemin(m, 'POST', '/afnor/v1/flows', () => Response.json({ errorCode: 'FORBIDDEN' }, { status: 403 }))
  },
  requete: (s) => requeteDe(s, { personne: 'chef', corps: DEPOT }),
  attendu: {
    statut: 502, refusEnFrancais: true,
    verifier: (r, m) => {
      const t = lignes(m, 'transmissions_factures')
      return [
        ...faute(corpsDe(r).acces_refuse === true && (corpsDe(r).transmission as Record<string, unknown> | undefined)?.etat === 'echec', r.texte.slice(0, 300)),
        ...faute(t.length === 1 && t[0].etat === 'echec', `transmissions : ${JSON.stringify(t.map((x) => x.etat))}`),
      ]
    },
  },
})

const DEPOT_SUIVI_ENTRE_TEMPS = scenario({
  nom: 'deposer : la transmission passée à « depose » pendant le dépôt (un « Suivre » concurrent) — 500 qui le dit, la transmission rendue',
  preparer: (m, v) => {
    FACTURE_A_DEPOSER(m, v)
    surLeChemin(m, 'POST', '/afnor/v1/flows', () => {
      const reservee = lignes(m, 'transmissions_factures')[0]
      if (!reservee) throw new Error('aucune transmission réservée avant le dépôt')
      Object.assign(reservee, { etat: 'depose', flux_id: 'flux-du-harnais-1' })
      ;(m.notes.reservee ??= []).push(reservee.id)
      return Response.json({ flowId: 'flux-du-harnais-1' }, { status: 201 })
    })
  },
  requete: (s) => requeteDe(s, { personne: 'chef', corps: DEPOT }),
  attendu: {
    statut: 500, refusEnFrancais: true,
    verifier: (r, m) => [
      ...faute(/« Suivre » le retrouvera/.test(String(corpsDe(r).error)), r.texte.slice(0, 200)),
      ...faute((corpsDe(r).transmission as Record<string, unknown> | undefined)?.id === m.notes.reservee?.[0], 'la transmission réservée n’est pas rendue'),
      ...faute(lignes(m, 'transmissions_factures').length === 1 && lignes(m, 'transmissions_factures')[0].etat === 'depose', 'la transmission a été réécrite'),
    ],
  },
})

// ── LE POINT DE REPRISE (edge-plateforme-reception#1) ─────────────────────────────────────────────────────────────────

const MAINTENANT = Date.parse('2026-11-20T12:00:00.000Z')
const RETENIR = (cas: 'recul' | 'trop_recent') => scenario({
  nom: cas === 'recul'
    ? 'retenir : un point demandé avant celui en base — le point ne recule pas, la base dit ce que la réponse dit'
    : 'retenir : un point demandé dix minutes avant maintenant — borné à la marge, la base dit ce que la réponse dit',
  preparer: (m, v) => {
    CONNEXION(m, v)
    m.decalageHorloge = MAINTENANT - Date.now()
    lignes(m, 'connexions_plateformes')[0].recherche_depuis = '2026-10-01T08:00:00.000Z'
  },
  requete: (s) => requeteDe(s, {
    personne: 'chef',
    corps: {
      action: 'retenir', dossierId: D, version: VERSION,
      jusqua: cas === 'recul' ? '2026-10-01T00:00:00.000Z' : new Date(MAINTENANT - 10 * 60_000).toISOString(),
    },
  }),
  attendu: {
    statut: 200, depenses: ['écriture update connexions_plateformes'],
    verifier: (r, m) => {
      const enBase = lignes(m, 'connexions_plateformes')[0]?.recherche_depuis
      const rendu = corpsDe(r).recherche_depuis
      const attendu = cas === 'recul' ? '2026-10-01T08:00:00.000Z' : null
      return [
        ...faute(enBase === rendu, `en base ${String(enBase)}, rendu ${String(rendu)}`),
        ...faute(attendu === null ? Date.parse(String(enBase)) < MAINTENANT - 10 * 60_000 : enBase === attendu, `point en base : ${String(enBase)}`),
      ]
    },
  },
})

// ── LA RÉCEPTION D'UN ACHAT : L'EMPREINTE, LA COURSE (edge-plateforme-reception#2 et #4) ──────────────────────────────

/**
 * Le même fichier déjà au dossier (ou ailleurs) : au moment où la plateforme sert l'original, son empreinte SHA-256 est posée
 * sur une ligne de la table choisie — la fonction la cherche après le téléchargement.
 */
function fichierDejaLa(m: Monde, table: 'pieces' | 'documents_divers', dossier: string, memeEmpreinte = true) {
  const suite = m.hotes[HOTE]
  m.hotes[HOTE] = async (requete) => {
    const reponse = await suite(requete)
    const adresse = new URL(requete.url)
    if (adresse.pathname !== '/afnor/v1/flows/achat-1' || adresse.searchParams.get('docType') !== 'Original') return reponse
    const octets = new Uint8Array(await reponse.arrayBuffer())
    const empreinte = memeEmpreinte ? createHash('sha256').update(octets).digest('hex') : 'f'.repeat(64)
    m.base[table] = [...lignes(m, table), { id: `${table}-deja-la`, dossier_id: dossier, storage_hash: empreinte, flux_hote: null, flux_id: null }]
    return new Response(octets)
  }
}
const ACHAT = { action: 'recevoir_achat', dossierId: D, version: VERSION, flowId: 'achat-1' }
const DEJA_AU_DOSSIER = (table: 'pieces' | 'documents_divers') => scenario({
  nom: `recevoir_achat : l’original déjà au dossier (${table}) — « doublon », rien de déposé ni d’écrit`,
  preparer: (m, v) => { ACHAT_DU_CLIENT(m, v); fichierDejaLa(m, table, D) },
  requete: (s) => requeteDe(s, { personne: 'client', corps: ACHAT }),
  attendu: {
    statut: 200,
    verifier: (r, m) => [
      ...faute(corpsDe(r).issue === 'doublon', r.texte.slice(0, 200)),
      ...faute(m.fichiers.size === 0 && !depenses(m).some((d) => d.startsWith('stockage') || d.startsWith('écriture')), `dépenses : ${depenses(m).join(' ; ')}`),
      ...faute(lignes(m, 'pieces').length === (table === 'pieces' ? 1 : 0), 'une pièce écrite'),
    ],
  },
})
const PAS_UN_DOUBLON = (ou: 'autre_dossier' | 'autre_fichier') => scenario({
  nom: ou === 'autre_dossier'
    ? 'recevoir_achat : le même fichier dans le dossier d’un autre cabinet — la facture entre (« recue »)'
    : 'recevoir_achat : une autre pièce au dossier, d’une autre empreinte — la facture entre (« recue »)',
  preparer: (m, v) => { ACHAT_DU_CLIENT(m, v); fichierDejaLa(m, 'pieces', ou === 'autre_dossier' ? VOISIN : D, ou === 'autre_dossier') },
  requete: (s) => requeteDe(s, { personne: 'client', corps: ACHAT }),
  attendu: {
    statut: 200,
    verifier: (r, m) => faute(corpsDe(r).issue === 'recue' && lignes(m, 'pieces').length === 2, r.texte.slice(0, 200)),
  },
})

const COURSE_DE_LA_RECEPTION = (retraitsSansEffet: boolean) => scenario({
  nom: retraitsSansEffet
    ? 'recevoir_achat : une autre relève a écrit la pièce (23505 pieces_flux_unique), le retrait sans effet — « deja_recue », deux fichiers laissés et dits'
    : 'recevoir_achat : une autre relève a écrit la pièce (23505 pieces_flux_unique) — « deja_recue », les deux fichiers retirés',
  preparer: (m, v) => {
    ACHAT_DU_CLIENT(m, v)
    m.retraitsSansEffet = retraitsSansEffet
    m.pannes.push({
      table: 'pieces', operation: 'insert',
      erreur: { code: '23505', status: 409, message: 'duplicate key value violates unique constraint "pieces_flux_unique"' },
    })
  },
  requete: (s) => requeteDe(s, { personne: 'client', corps: ACHAT }),
  attendu: {
    statut: 200,
    verifier: (r, m) => {
      const d = depenses(m)
      const apres = d.slice(d.lastIndexOf('stockage upload pieces') + 1)
      return [
        ...faute(corpsDe(r).issue === 'deja_recue', r.texte.slice(0, 200)),
        ...faute(apres.includes('stockage remove pieces'), `aucun retrait après le dépôt : ${d.join(' ; ')}`),
        ...(retraitsSansEffet
          ? faute(corpsDe(r).fichiers_laisses === 2 && m.fichiers.size === 2, `laissés : ${String(corpsDe(r).fichiers_laisses)}, au stockage : ${m.fichiers.size}`)
          : faute(!('fichiers_laisses' in corpsDe(r)) && m.fichiers.size === 0, `au stockage : ${m.fichiers.size} — ${r.texte.slice(0, 200)}`)),
      ]
    },
  },
})

// ── LES CAS, ET LES MUTATIONS QUI LES FONT TOMBER ─────────────────────────────────────────────────────────────────────

const CAS: readonly Scenario[] = [
  RETIRER('chef'), RETIRER('client'), STATUT_SANS_CONNEXION, STATUT_DES_DEUX, TESTER_SANS_CONNEXION, LISTE_DU_CLIENT_SANS_CONNEXION,
  LISTE_DU_CLIENT_DES_DEUX, SUPERPDP('lister_achats'), SUPERPDP('recevoir_achat'), SUPERPDP_ILLISIBLE('lister_achats'),
  SUPERPDP_ILLISIBLE('recevoir_achat'), REFUS_D_UN_ACOMPTE, REFUS_DE_L_AVOIR_D_UN_ACOMPTE, REFUS_D_UNE_FACTURE_INCONNUE,
  RECHERCHE_DES_STATUTS_MUETTE, ...ISSUES_INCONNUES.map(ISSUE_INCONNUE), JETON_REFUSE_AU_DEPOT, REFUS_AU_DEPOT, DEPOT_SUIVI_ENTRE_TEMPS,
  RETENIR('recul'), RETENIR('trop_recent'), DEJA_AU_DOSSIER('pieces'), DEJA_AU_DOSSIER('documents_divers'),
  PAS_UN_DOUBLON('autre_dossier'), PAS_UN_DOUBLON('autre_fichier'), COURSE_DE_LA_RECEPTION(false), COURSE_DE_LA_RECEPTION(true),
]

const LECTURE_PRINCIPALE = '.from("connexions_plateformes").select(COLONNES_LUES).eq("dossier_id", dossierId).maybeSingle()\n  // « Aucune plateforme'
const LECTURE_DE_LA_RECEPTION = '.from("connexions_plateformes").select(COLONNES_LUES).eq("dossier_id", dossierId).maybeSingle()\n  if (erreurLecture) {'
const BRANCHE_DE_LA_COURSE = '    if (erreurPiece?.code === "23505" && /pieces_flux_unique/.test(erreurPiece.message ?? "")) {\n' +
  '      return json({ hote, flowId, issue: "deja_recue", ...(restes > 0 ? { fichiers_laisses: restes } : {}) })\n    }\n'
const JETON_DU_DEPOT = '    const acces = await plateforme.jeton()\n    if ("refus" in acces) return refusDuJeton(acces)\n'

/** Chaque mutation du lot : son id, ses remplacements, et les cas qui doivent y trouver une faute. */
const MUTATIONS: readonly { id: string; remplacements: readonly (readonly [string, string])[]; cas: readonly Scenario[] }[] = [
  {
    id: 'edge-plateforme-acces#1 — « retirer » sans filtre de dossier',
    remplacements: [['.delete().eq("dossier_id", dossierId)', '.delete()']],
    cas: [RETIRER('chef'), RETIRER('client')],
  },
  {
    id: 'edge-plateforme-acces#2 — la lecture de la connexion sans filtre de dossier',
    remplacements: [[LECTURE_PRINCIPALE, LECTURE_PRINCIPALE.replace('.eq("dossier_id", dossierId)', '')]],
    cas: [STATUT_SANS_CONNEXION, STATUT_DES_DEUX, TESTER_SANS_CONNEXION],
  },
  {
    id: 'edge-plateforme-acces#2 (jumelle) — la lecture de la réception par le client sans filtre de dossier',
    remplacements: [[LECTURE_DE_LA_RECEPTION, LECTURE_DE_LA_RECEPTION.replace('.eq("dossier_id", dossierId)', '')]],
    cas: [LISTE_DU_CLIENT_SANS_CONNEXION, LISTE_DU_CLIENT_DES_DEUX],
  },
  {
    id: 'edge-plateforme-acces#3 / reception#3 — le refus « superpdp » retiré',
    remplacements: [['if (superpdp) {', 'if (superpdp && false) {']],
    cas: [SUPERPDP('lister_achats'), SUPERPDP('recevoir_achat')],
  },
  {
    id: 'edge-plateforme-reception#3 — la lecture de Super PDP en erreur, côté ouvert',
    remplacements: [['if (erreurSuperpdp) {', 'if (false) {']],
    cas: [SUPERPDP_ILLISIBLE('lister_achats'), SUPERPDP_ILLISIBLE('recevoir_achat')],
  },
  {
    id: 'edge-plateforme-cycle#1 — la marque d’acompte forcée à « non »',
    remplacements: [['emetteur_siret: trouvee.emetteur_siret, acompte: acompte.acompte,', 'emetteur_siret: trouvee.emetteur_siret, acompte: false,']],
    cas: [REFUS_D_UN_ACOMPTE],
  },
  {
    id: 'edge-plateforme-cycle#1 — la marque de la facture corrigée forcée à « non »',
    remplacements: [['origine_acompte: trouvee.type === "avoir" ? acompte.origineAcompte : false,', 'origine_acompte: false,']],
    cas: [REFUS_DE_L_AVOIR_D_UN_ACOMPTE],
  },
  {
    id: 'edge-plateforme-cycle#1 — la facture corrigée non relue',
    remplacements: [['acompteDeLaFacture(admin, dossierId, trouvee.id, trouvee.facture_origine_id)', 'acompteDeLaFacture(admin, dossierId, trouvee.id, null)']],
    cas: [REFUS_DE_L_AVOIR_D_UN_ACOMPTE],
  },
  {
    id: 'edge-plateforme-cycle#2 — le détail rendu pour tout écart au SIREN du dossier',
    remplacements: [['const duDossier = lu.objet === "statut" && lu.siren !== null', 'const duDossier = lu.siren !== null']],
    cas: [REFUS_D_UNE_FACTURE_INCONNUE],
  },
  {
    id: 'edge-plateforme-cycle#3 — une page sans réponse prise pour une page',
    remplacements: [[
      '      if (r.statut < 200 || r.statut >= 300 || r.redirection) throw new ErreurDePage(r)\n      return (r.donnees ?? {}) as PageFlux\n    },\n    telecharger:',
      '      if (r.statut >= 300 || r.redirection) throw new ErreurDePage(r)\n      return (r.donnees ?? {}) as PageFlux\n    },\n    telecharger:',
    ]],
    cas: [RECHERCHE_DES_STATUTS_MUETTE],
  },
  {
    id: 'edge-plateforme-depot#1 — une issue inconnue écrite « echec »',
    remplacements: [[': issue.etat === "echec" ? { etat: issue.etat, detail: issue.detail } : { detail: issue.detail }', ': { etat: "echec" as const, detail: issue.detail }']],
    cas: ISSUES_INCONNUES.map(ISSUE_INCONNUE),
  },
  {
    id: 'edge-plateforme-depot#2 — la réservation avant le jeton',
    remplacements: [
      [`    const plateforme = ouvrirPlateforme()\n${JETON_DU_DEPOT}\n    // La transmission se RÉSERVE`, '    const plateforme = ouvrirPlateforme()\n\n    // La transmission se RÉSERVE'],
      ['    const transmission = reservee as TransmissionLue\n    const depot = corpsDuDepot(',
        `    const transmission = reservee as TransmissionLue\n${JETON_DU_DEPOT}    const depot = corpsDuDepot(`],
    ],
    cas: [JETON_REFUSE_AU_DEPOT],
  },
  {
    id: 'edge-plateforme-depot#3 — un refus au dépôt rendu en 200',
    remplacements: [['    if (issue.etat === "echec") {\n      const e = erreurPlateforme("dépôt de la facture"', '    if (false) {\n      const e = erreurPlateforme("dépôt de la facture"']],
    cas: [REFUS_AU_DEPOT],
  },
  {
    id: 'edge-plateforme-depot#4 — l’issue non enregistrée tue',
    remplacements: [['if (erreurSuivi || !apres) {', 'if (erreurSuivi) {']],
    cas: [DEPOT_SUIVI_ENTRE_TEMPS],
  },
  {
    id: 'edge-plateforme-reception#1 — le point de reprise écrit sans sa borne',
    remplacements: [['.update({ recherche_depuis: retenu.curseur, derniere_recuperation:', '.update({ recherche_depuis: payload.jusqua, derniere_recuperation:']],
    cas: [RETENIR('recul'), RETENIR('trop_recent')],
  },
  {
    id: 'edge-plateforme-reception#2 — le contrôle de l’empreinte supprimé (un doublon ne se voit qu’au-delà d’une ligne)',
    remplacements: [['if (Array.isArray(data) && data.length > 0) return json({ hote, flowId, issue: "doublon" })', 'if (Array.isArray(data) && data.length > 1) return json({ hote, flowId, issue: "doublon" })']],
    cas: [DEJA_AU_DOSSIER('pieces'), DEJA_AU_DOSSIER('documents_divers')],
  },
  {
    id: 'edge-plateforme-reception#2 — « documents_divers » retiré du contrôle',
    remplacements: [['for (const table of ["pieces", "documents_divers"])', 'for (const table of ["pieces"])']],
    cas: [DEJA_AU_DOSSIER('documents_divers')],
  },
  {
    id: 'edge-plateforme-reception#2 — l’empreinte retirée du filtre',
    remplacements: [['.eq("dossier_id", c.dossierId).eq("storage_hash", empreinte).limit(1)', '.eq("dossier_id", c.dossierId).limit(1)']],
    cas: [PAS_UN_DOUBLON('autre_fichier')],
  },
  {
    id: 'edge-plateforme-reception#2 (au-delà du lot) — le dossier retiré du filtre de l’empreinte',
    remplacements: [['.eq("dossier_id", c.dossierId).eq("storage_hash", empreinte).limit(1)', '.eq("storage_hash", empreinte).limit(1)']],
    cas: [PAS_UN_DOUBLON('autre_dossier')],
  },
  {
    id: 'edge-plateforme-reception#4 — la course rendue avant le retrait de ses fichiers',
    remplacements: [[
      `    const restes = await retirerDeposes(c.admin, fichiers)\n${BRANCHE_DE_LA_COURSE}`,
      '    if (erreurPiece?.code === "23505" && /pieces_flux_unique/.test(erreurPiece.message ?? "")) {\n' +
        '      return json({ hote, flowId, issue: "deja_recue" })\n    }\n    const restes = await retirerDeposes(c.admin, fichiers)\n',
    ]],
    cas: [COURSE_DE_LA_RECEPTION(false), COURSE_DE_LA_RECEPTION(true)],
  },
  {
    id: 'edge-plateforme-reception#4 — la branche de la course supprimée (500 sur une facture déjà reçue)',
    remplacements: [[BRANCHE_DE_LA_COURSE, '']],
    cas: [COURSE_DE_LA_RECEPTION(false), COURSE_DE_LA_RECEPTION(true)],
  },
]

const SOURCES_MUTEES = new Map(MUTATIONS.map((m) => [m.id, muter(SERVIE, m.remplacements)]))

beforeAll(() => {
  prechauffer(SERVIE)
  for (const source of SOURCES_MUTEES.values()) prechauffer(source)
}, 120_000)

describe('Filet du 01/01/2027 — plateforme-agreee, sur la source servie', () => {
  it.each(CAS.map((s) => [s.nom, s] as const))('%s', async (_nom, s) => {
    expect(await jugerScenario(contrat, s, contexte, SERVIE)).toEqual([])
  })
})

describe('Filet du 01/01/2027 — plateforme-agreee : chaque mutation du lot fait tomber son cas', () => {
  it.each(MUTATIONS.flatMap((m) => m.cas.map((s) => [`${m.id} → ${s.nom}`, m.id, s] as const)))('%s', async (_nom, id, s) => {
    expect(await jugerScenario(contrat, s, contexte, SOURCES_MUTEES.get(id))).not.toEqual([])
  })
})
