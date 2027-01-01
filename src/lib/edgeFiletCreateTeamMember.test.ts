import { beforeAll, describe, expect, it } from 'vitest'
import { corpsDuMembre } from './creationDesComptes'
import { CONTRATS, jouerScenario, jugerScenario, type Contexte, type ContratFonction, type Scenario } from '../test/contratsFonctions'
import { ID, PERSONNES, identifiantGenere, prechauffer, sourceDe, type ErreurFactice, type Monde } from '../test/fonctionsEdge'

// FILET DU 01/01/2027 — create-team-member (lot edge-E06) : des modifications de la source qu'aucun test ne voyait, relevées par des
// relecteurs, épinglées ici en HTTP sur la vraie source, devant le monde factice du harnais. Chaque cas dit QUEL compte est créé ou
// repris, et ce que la fausse base porte ensuite : un compte repris n'est jamais touché (ni mot de passe, ni retrait).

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
const equipeDe = (m: Monde, userId: string) => (m.base.cabinet_admins ?? []).filter((x) => x.user_id === userId)
/** Aucune demande au service des comptes hors de la création tentée et de la recherche : ni mot de passe posé, ni retrait. */
const comptesTouches = (m: Monde) =>
  m.journal.filter((e) => e.genre === 'comptes' && e.operation !== 'createUser' && e.operation !== 'listUsers')

// Un mot de passe FICTIF, celui des contrats du harnais (jamais un vrai).
const MOT_DE_PASSE = 'mot-de-passe-du-harnais'
const NOUVEL_EMAIL = 'nouveau@exemple.invalid'

const EQUIPE = contrat('create-team-member')
const CREE = scenarioDe(EQUIPE, 'chef : le membre rejoint SON cabinet')
const REPRIS = scenarioDe(EQUIPE, 'le client de deux dossiers de ce cabinet : repris sur confirmation, tel qu’il est — seul un accès dans un AUTRE cabinet le retient')
const NEUF_REFUSE = scenarioDe(EQUIPE, 'l’équipe d’un compte neuf ne s’écrit pas : le compte créé se retire, et la réponse ne dit pas « appartient déjà »')
const REPONSE_REPRISE = JSON.stringify({ ok: true, compte: 'existant' })

beforeAll(() => { prechauffer(sourceDe('create-team-member')) })

describe('Filet du 01/01/2027 — create-team-member : le compte créé naît confirmé (edge-equipe#1)', () => {
  it('le membre neuf est demandé au service avec son adresse confirmée, et lui seul entre dans l’équipe du chef', async () => {
    expect(await jugerScenario(EQUIPE, CREE, contexte)).toEqual([])
    const { monde, r } = await jouerScenario(EQUIPE, CREE, contexte)
    expect(r.statut).toBe(200)
    expect(monde.notes.adressesConfirmeesALaCreation).toEqual([{ email: NOUVEL_EMAIL, confirmee: true }])
    const neuf = monde.comptes.filter((c) => c.email === NOUVEL_EMAIL)
    expect(neuf).toHaveLength(1)
    expect(equipeDe(monde, neuf[0].id).map((x) => x.cabinet_id)).toEqual([ID.cabinet])
  })
})

describe('Filet du 01/01/2027 — create-team-member : la recherche du compte existant (edge-equipe#2 et #3)', () => {
  const repris = (m: Monde, r: { statut: number; json: unknown }) => {
    expect(r.statut).toBe(200)
    expect(JSON.stringify(r.json)).toBe(REPONSE_REPRISE)
    expect(equipeDe(m, PERSONNES.client.id).map((x) => x.cabinet_id)).toEqual([ID.cabinet])
    expect(comptesTouches(m)).toEqual([])
    // Aucun compte neuf : le client repris seul entre.
    expect(m.notes.adressesConfirmeesALaCreation).toBeUndefined()
  }

  it.each([
    ['en majuscules', PERSONNES.client.email.toUpperCase()],
    ['en majuscules et entourée d’espaces', `  ${PERSONNES.client.email.toUpperCase()} `],
  ])('l’adresse tapée %s retrouve le client repris, tel qu’il est', async (_quoi, email) => {
    const s: Scenario = {
      ...REPRIS,
      requete: sousLeCorps(REPRIS, corpsDuMembre(email, MOT_DE_PASSE, 'comptable', true)),
      attendu: { statut: 200 },
    }
    expect(await jugerScenario(EQUIPE, s, contexte)).toEqual([])
    const { monde, r } = await jouerScenario(EQUIPE, s, contexte)
    repris(monde, r)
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
    expect(await jugerScenario(EQUIPE, s, contexte)).toEqual([])
    const { monde, r } = await jouerScenario(EQUIPE, s, contexte)
    repris(monde, r)
    expect(monde.journal.filter((e) => e.genre === 'comptes' && e.operation === 'listUsers')).toHaveLength(2)
  })
})

describe('Filet du 01/01/2027 — create-team-member : une coupure pendant createUser n’est pas un échec certain (suite d’edge-cabinets#2)', () => {
  it.each<[string, ErreurFactice]>([
    ['une coupure (statut 0)', { message: 'fetch failed', status: 0 }],
    ['la passerelle en 503 sans code', { message: 'Service Unavailable', status: 503 }],
    ['la passerelle en 504 sans code', { message: 'Gateway Timeout', status: 504 }],
  ])('%s : « le compte a peut-être été créé », jamais « n’a pas pu créer le compte », personne dans l’équipe', async (_quoi, erreur) => {
    let comptesAvant = -1
    const { monde, r } = await jouerScenario(EQUIPE, {
      ...NEUF_REFUSE,
      preparer: (m, voisine) => {
        NEUF_REFUSE.preparer?.(m, voisine)
        m.pannes.splice(0)
        comptesAvant = m.comptes.length
        m.pannes.push({ auth: 'createUser', erreur, apresEcriture: true })
      },
    }, contexte)
    expect(r.statut).toBe(500)
    expect(phrase(r)).toContain('le compte a peut-être été créé')
    expect(phrase(r)).not.toContain('n\'a pas pu créer le compte')
    expect(monde.comptes.length).toBe(comptesAvant + 1)
    expect((monde.base.cabinet_admins ?? []).filter((x) => x.email === NOUVEL_EMAIL)).toEqual([])
  })
})
