import { beforeAll, describe, expect, it } from 'vitest'
import { CONTRATS, jouerScenario, jugerScenario, type Contexte, type ContratFonction, type Scenario } from '../test/contratsFonctions'
import { ID, PERSONNES, identifiantGenere, prechauffer, sourceDe, type ErreurFactice, type Monde } from '../test/fonctionsEdge'

// FILET DU 01/01/2027 — create-client-access (lot edge-E06) : des modifications de la source qu'aucun test ne voyait, relevées par
// des relecteurs, épinglées ici en HTTP sur la vraie source, devant le monde factice du harnais. Chaque cas dit QUEL compte est créé
// ou repris, et ce que la fausse base porte ensuite : un compte repris n'est jamais touché (ni mot de passe, ni retrait).

const contexte: Contexte = { entetesDuNavigateur: [] }
const contrat = (slug: string): ContratFonction => {
  const c = CONTRATS.find((x) => x.slug === slug)
  if (!c) throw new Error(`le contrat de ${slug} manque`)
  return c
}
const scenarioDe = (c: ContratFonction, nom: string): Scenario => {
  const s = c.scenarios.find((x) => x.nom === nom)
  if (!s) throw new Error(`le scénario « ${nom} » manque au contrat de ${c.slug}`)
  return s
}
/** Le même appelant et les mêmes en-têtes, sous un autre corps. */
const sousLeCorps = (s: Scenario, corps: Record<string, unknown>): Scenario['requete'] => (slug, ctx) => {
  const base = s.requete(slug, ctx)
  return new Request(base.url, { method: base.method, headers: base.headers, body: JSON.stringify(corps) })
}
const phrase = (r: { json: unknown }) => String((r.json as { error?: unknown } | null)?.error ?? '')
const accesSurLeDossier = (m: Monde, userId: string) =>
  (m.base.memberships ?? []).filter((x) => x.user_id === userId && x.dossier_id === ID.dossier)
/** Aucune demande au service des comptes hors de la création tentée et de la recherche : ni mot de passe posé, ni retrait. */
const comptesTouches = (m: Monde) =>
  m.journal.filter((e) => e.genre === 'comptes' && e.operation !== 'createUser' && e.operation !== 'listUsers')

// Un mot de passe FICTIF, celui des contrats du harnais (jamais un vrai).
const MOT_DE_PASSE = 'mot-de-passe-du-harnais'
const NOUVEL_EMAIL = 'nouveau@exemple.invalid'

const ACCES = contrat('create-client-access')
const CREE = scenarioDe(ACCES, 'chef : l’accès client est créé sur le dossier')
const REPRIS = scenarioDe(ACCES, 'un compte existant déjà lié au cabinet (le client d’un autre de ses dossiers) : repris tel qu’il est, et la réponse le dit')
const REPONSE_REPRISE = JSON.stringify({ ok: true, compte: 'existant', ouvertureAttestee: true })

beforeAll(() => { prechauffer(sourceDe('create-client-access')) })

describe('Filet du 01/01/2027 — create-client-access : le compte créé naît confirmé (edge-acces-client#1)', () => {
  it('le compte neuf est demandé au service avec son adresse confirmée, et lui seul est créé', async () => {
    expect(await jugerScenario(ACCES, CREE, contexte)).toEqual([])
    const { monde, r } = await jouerScenario(ACCES, CREE, contexte)
    expect(r.statut).toBe(200)
    expect(monde.notes.adressesConfirmeesALaCreation).toEqual([{ email: NOUVEL_EMAIL, confirmee: true }])
    const neuf = monde.comptes.filter((c) => c.email === NOUVEL_EMAIL)
    expect(neuf).toHaveLength(1)
    expect(accesSurLeDossier(monde, neuf[0].id)).toHaveLength(1)
  })
})

describe('Filet du 01/01/2027 — create-client-access : la conservation lue pour CE dossier seul (edge-acces-client#2)', () => {
  const conserve = (dossierId: string) => (m: Monde) => {
    m.base.conservations_des_dossiers = [...(m.base.conservations_des_dossiers ?? []), {
      id: identifiantGenere(), dossier_id: dossierId, dernier_exercice: 2026, jusqu_au: '2036-12-31',
      posee_le: '2026-11-30T10:00:00.000Z', posee_par: PERSONNES.chef.id, levee_le: null, levee_par: null,
    }]
  }
  it.each([
    ['le dossier d’un autre cabinet', ID.dossierAutreCabinet],
    ['un autre dossier du même cabinet', ID.dossierVoisin],
  ])('%s conservé n’arrête rien ici : l’accès s’ouvre, et la date de l’autre conservation n’est pas dite', async (_quoi, autre) => {
    const s: Scenario = { ...CREE, preparer: (m, voisine) => { CREE.preparer?.(m, voisine); conserve(autre)(m) } }
    expect(await jugerScenario(ACCES, s, contexte)).toEqual([])
    const { monde, r } = await jouerScenario(ACCES, s, contexte)
    expect(r.statut).toBe(200)
    expect(r.texte).not.toContain('2036')
    const neuf = monde.comptes.find((c) => c.email === NOUVEL_EMAIL)
    expect(neuf && accesSurLeDossier(monde, neuf.id)).toHaveLength(1)
  })
})

describe('Filet du 01/01/2027 — create-client-access : la recherche du compte existant (edge-acces-client#3 et #4)', () => {
  it('une adresse tapée avec des majuscules retrouve le compte repris, tel qu’il est', async () => {
    const s: Scenario = {
      ...REPRIS,
      requete: sousLeCorps(REPRIS, { dossierId: ID.dossier, email: PERSONNES.inscrit.email.toUpperCase(), password: MOT_DE_PASSE }),
      attendu: { statut: 200 },
    }
    expect(await jugerScenario(ACCES, s, contexte)).toEqual([])
    const { monde, r } = await jouerScenario(ACCES, s, contexte)
    expect(r.statut).toBe(200)
    expect(JSON.stringify(r.json)).toBe(REPONSE_REPRISE)
    expect(accesSurLeDossier(monde, PERSONNES.inscrit.id)).toHaveLength(1)
    expect(comptesTouches(monde)).toEqual([])
    // Aucun compte neuf : le repris seul porte l'accès.
    expect(monde.notes.adressesConfirmeesALaCreation).toBeUndefined()
  })

  it('un compte au-delà de la première page de deux cents se retrouve à la seconde, tel qu’il est', async () => {
    const s: Scenario = {
      ...REPRIS,
      preparer: (m, voisine) => {
        REPRIS.preparer?.(m, voisine)
        const remplissage = Array.from({ length: 250 }, (_, i) => ({ id: identifiantGenere(), email: `remplissage-${i}@exemple.invalid` }))
        m.comptes = [...remplissage, ...m.comptes]
      },
      attendu: { statut: 200 },
    }
    expect(await jugerScenario(ACCES, s, contexte)).toEqual([])
    const { monde, r } = await jouerScenario(ACCES, s, contexte)
    expect(r.statut).toBe(200)
    expect(JSON.stringify(r.json)).toBe(REPONSE_REPRISE)
    expect(monde.journal.filter((e) => e.genre === 'comptes' && e.operation === 'listUsers')).toHaveLength(2)
    expect(accesSurLeDossier(monde, PERSONNES.inscrit.id)).toHaveLength(1)
    expect(comptesTouches(monde)).toEqual([])
  })
})

describe('Filet du 01/01/2027 — create-client-access : une coupure pendant createUser n’est pas un échec certain (suite d’edge-cabinets#2)', () => {
  const NEUF = scenarioDe(ACCES, 'l’accès d’un compte neuf ne s’écrit pas : le compte créé se retire, et la réponse ne dit pas « existe déjà »')
  it.each<[string, ErreurFactice]>([
    ['une coupure (statut 0)', { message: 'fetch failed', status: 0 }],
    ['la passerelle en 503 sans code', { message: 'Service Unavailable', status: 503 }],
    ['la passerelle en 504 sans code', { message: 'Gateway Timeout', status: 504 }],
  ])('%s : « le compte a peut-être été créé », jamais « n’a pas pu créer le compte », aucun accès', async (_quoi, erreur) => {
    let comptesAvant = -1
    const { monde, r } = await jouerScenario(ACCES, {
      ...NEUF,
      preparer: (m, voisine) => {
        NEUF.preparer?.(m, voisine)
        m.pannes.splice(0)
        comptesAvant = m.comptes.length
        m.pannes.push({ auth: 'createUser', erreur, apresEcriture: true })
      },
    }, contexte)
    expect(r.statut).toBe(500)
    expect(phrase(r)).toContain('le compte a peut-être été créé')
    expect(phrase(r)).not.toContain('n\'a pas pu créer le compte')
    expect(monde.comptes.length).toBe(comptesAvant + 1)
    expect((monde.base.memberships ?? []).filter((x) => x.dossier_id === ID.dossier && x.email === NOUVEL_EMAIL)).toEqual([])
  })
})
