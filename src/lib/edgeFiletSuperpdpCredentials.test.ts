import { beforeAll, describe, expect, it } from 'vitest'
import { CONTRATS, jugerScenario, type Contexte, type ContratFonction, type Scenario } from '../test/contratsFonctions'
import { ID, PERSONNES, prechauffer, requeteDe, sourceDe, type Monde, type Personne, type Resultat } from '../test/fonctionsEdge'

// Filet du 01/01/2027 — superpdp-credentials (lot edge-E03). Les identifiants Super PDP se lisent et s'écrivent sous la clé du
// service, hors de la RLS : le filtre sur le dossier de la requête est le seul cloisonnement du retrait et du statut. Les cas
// d'hier ne posaient qu'une ligne, celle du dossier : un retrait ou un statut sans filtre y rendait la même chose. Ici, la table
// porte aussi les identifiants d'un dossier d'un AUTRE cabinet, qui doivent rester intacts et invisibles. S'y ajoutent le statut
// d'un dossier sans identifiants (« configured: false », jamais éprouvé) et le secret fait de blancs, ou suivi d'un retour à la
// ligne, que la fonction rogne avant de juger et d'écrire.

const contexte: Contexte = { entetesDuNavigateur: [] }
const CREDENTIALS: ContratFonction = (() => {
  const c = CONTRATS.find((x) => x.slug === 'superpdp-credentials')
  if (!c) throw new Error('aucun contrat pour superpdp-credentials')
  return c
})()
const servie = () => sourceDe('superpdp-credentials')
beforeAll(() => { prechauffer(servie()) })

const D = ID.dossier
const AUTRE = ID.dossierAutreCabinet
const SECRET_DU_DOSSIER = 'secret-superpdp-du-dossier-filet'
const SECRET_DE_L_AUTRE = 'secret-superpdp-d-un-autre-cabinet-filet'
const SECRET_SAISI = 'secret-saisi-du-filet'
const CLIENT_DU_DOSSIER = 'client-superpdp-du-dossier'
const CLIENT_DE_L_AUTRE = 'client-superpdp-d-un-autre-cabinet'

const lignes = (m: Monde) => m.base.superpdp_credentials ?? []
const corpsDe = (r: Resultat) => (r.json && typeof r.json === 'object' ? r.json : {}) as Record<string, unknown>

/** Les identifiants d'un dossier d'un autre cabinet, en base ; et, si `duDossier`, ceux du dossier de la requête. */
const identifiants = (duDossier: boolean) => (m: Monde) => {
  m.secrets.push(SECRET_DE_L_AUTRE, SECRET_DU_DOSSIER, SECRET_SAISI)
  m.base.superpdp_credentials = [
    { dossier_id: AUTRE, client_id: CLIENT_DE_L_AUTRE, client_secret: SECRET_DE_L_AUTRE, updated_at: '2026-09-01T08:00:00Z' },
    ...(duDossier ? [{ dossier_id: D, client_id: CLIENT_DU_DOSSIER, client_secret: SECRET_DU_DOSSIER, updated_at: '2026-10-01T08:00:00Z' }] : []),
  ]
}
/** L'accès du client au dossier, la case « Ventes » cochée (l'action se juge sous « Ventes », `QUI_PEUT_QUOI`). */
const clientVentes = (m: Monde) => {
  const acces = (m.base.memberships ?? []).find((a) => a.user_id === PERSONNES.client.id && a.dossier_id === D)
  if (!acces) throw new Error('le monde de référence a perdu l’accès du client')
  acces.droit_ventes = true
}
const APPELANTS: readonly [string, Personne, (m: Monde) => void][] = [
  ['le cabinet', 'chef', () => {}],
  ['le client « Ventes »', 'client', clientVentes],
]

/** La ligne de l'autre dossier, telle qu'elle était : ni retirée, ni écrasée. */
const autreIntacte = (m: Monde): string[] => {
  const autre = lignes(m).filter((l) => l.dossier_id === AUTRE)
  return autre.length === 1 && autre[0].client_id === CLIENT_DE_L_AUTRE && autre[0].client_secret === SECRET_DE_L_AUTRE
    && autre[0].updated_at === '2026-09-01T08:00:00Z'
    ? [] : [`les identifiants de l’autre dossier ont changé : ${JSON.stringify(autre.map((l) => l.client_id))}`]
}

function cas(nom: string, personne: Personne, preparer: (m: Monde) => void, corps: unknown, attendu: Scenario['attendu']): Scenario {
  return { nom, preparer, requete: (s) => requeteDe(s, { personne, corps }), attendu }
}

describe('edge-superpdp-credentials#1 — le retrait ne touche que les identifiants du dossier de la requête', () => {
  it.each(APPELANTS)('%s retire les siens : ceux d’un dossier d’un autre cabinet restent, secret intact', async (_qui, personne, droits) => {
    const s = cas('retrait, deux dossiers reliés', personne, (m) => { identifiants(true)(m); droits(m) }, { dossierId: D, action: 'remove' }, {
      statut: 200, depenses: ['écriture delete superpdp_credentials'],
      verifier: (r, m) => [
        ...(corpsDe(r).ok === true ? [] : [`réponse : ${r.texte}`]),
        ...(lignes(m).some((l) => l.dossier_id === D) ? ['les identifiants du dossier sont restés'] : []),
        ...(lignes(m).length === 1 ? [] : [`${lignes(m).length} ligne(s) restée(s), attendu 1`]),
        ...autreIntacte(m),
      ],
    })
    expect(await jugerScenario(CREDENTIALS, s, contexte, servie())).toEqual([])
  })
})

describe('edge-superpdp-credentials#2 et #3 — le statut se lit pour le dossier de la requête, et dit « non configuré »', () => {
  it.each(APPELANTS)('%s, dossier sans identifiants (un autre cabinet en a) : exactement « non configuré », rien de l’autre', async (_qui, personne, droits) => {
    const s = cas('statut, seul l’autre dossier relié', personne, (m) => { identifiants(false)(m); droits(m) }, { dossierId: D, action: 'status' }, {
      statut: 200, aucuneDepense: true,
      verifier: (r, m) => [
        ...(JSON.stringify(r.json) === JSON.stringify({ configured: false, client_id: null, updated_at: null }) ? [] : [`réponse : ${r.texte}`]),
        ...(r.texte.includes(CLIENT_DE_L_AUTRE) ? ['la réponse rend l’identifiant de l’autre dossier'] : []),
        ...autreIntacte(m),
      ],
    })
    expect(await jugerScenario(CREDENTIALS, s, contexte, servie())).toEqual([])
  })

  it.each(APPELANTS)('%s, aucune ligne en base : exactement « non configuré »', async (_qui, personne, droits) => {
    const s = cas('statut, table vide', personne, (m) => { m.base.superpdp_credentials = []; droits(m) }, { dossierId: D, action: 'status' }, {
      statut: 200, aucuneDepense: true,
      verifier: (r) => (JSON.stringify(r.json) === JSON.stringify({ configured: false, client_id: null, updated_at: null }) ? [] : [`réponse : ${r.texte}`]),
    })
    expect(await jugerScenario(CREDENTIALS, s, contexte, servie())).toEqual([])
  })

  it.each(APPELANTS)('%s, deux dossiers reliés : le sien, son identifiant et sa date, jamais l’autre', async (_qui, personne, droits) => {
    const s = cas('statut, deux dossiers reliés', personne, (m) => { identifiants(true)(m); droits(m) }, { dossierId: D, action: 'status' }, {
      statut: 200, aucuneDepense: true,
      verifier: (r) => (JSON.stringify(r.json) === JSON.stringify({ configured: true, client_id: CLIENT_DU_DOSSIER, updated_at: '2026-10-01T08:00:00Z' })
        ? [] : [`réponse : ${r.texte}`]),
    })
    expect(await jugerScenario(CREDENTIALS, s, contexte, servie())).toEqual([])
  })
})

describe('edge-superpdp-credentials#4 — le secret se rogne avant d’être jugé et écrit', () => {
  it.each(APPELANTS)('%s : un secret fait de blancs se refuse en 400, le bon secret reste', async (_qui, personne, droits) => {
    const s = cas('enregistrer, un secret de blancs', personne, (m) => { identifiants(true)(m); droits(m) },
      { dossierId: D, action: 'save', client_id: 'client-nouveau', client_secret: '  \t \n ' }, {
        statut: 400, refusEnFrancais: true, aucuneDepense: true,
        verifier: (r, m) => {
          const duDossier = lignes(m).find((l) => l.dossier_id === D)
          return [
            ...(corpsDe(r).error === 'client_id et client_secret sont requis.' ? [] : [`refus : ${r.texte}`]),
            ...(duDossier?.client_secret === SECRET_DU_DOSSIER && duDossier.client_id === CLIENT_DU_DOSSIER ? [] : ['les identifiants du dossier ont changé']),
            ...autreIntacte(m),
          ]
        },
      })
    expect(await jugerScenario(CREDENTIALS, s, contexte, servie())).toEqual([])
  })

  it.each(APPELANTS)('%s : un secret collé avec ses blancs s’écrit rogné, l’autre dossier intact', async (_qui, personne, droits) => {
    const s = cas('enregistrer, un secret à rogner', personne, (m) => { identifiants(true)(m); droits(m) },
      { dossierId: D, action: 'save', client_id: '  client-nouveau  ', client_secret: ` ${SECRET_SAISI}\n` }, {
        statut: 200, depenses: ['écriture upsert superpdp_credentials'],
        verifier: (_r, m) => {
          const duDossier = lignes(m).filter((l) => l.dossier_id === D)
          return [
            ...(duDossier.length === 1 && duDossier[0].client_secret === SECRET_SAISI && duDossier[0].client_id === 'client-nouveau'
              ? [] : [`ligne du dossier : ${JSON.stringify(duDossier.map((l) => [l.client_id, String(l.client_secret).length]))}`]),
            ...autreIntacte(m),
          ]
        },
      })
    expect(await jugerScenario(CREDENTIALS, s, contexte, servie())).toEqual([])
  })
})
