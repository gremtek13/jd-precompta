import { beforeAll, describe, expect, it } from 'vitest'
import { CONTRATS, jouerScenario, jugerScenario, type Contexte, type ContratFonction, type Scenario } from '../test/contratsFonctions'
import { prechauffer, sourceDe, type ErreurFactice } from '../test/fonctionsEdge'

// FILET DU 01/01/2027 — create-cabinet (lot edge-E06) : des modifications de la source qu'aucun test ne voyait, relevées par des
// relecteurs, épinglées ici en HTTP sur la vraie source, devant le monde factice du harnais. Chaque cas dit QUEL compte est créé, et
// ce que la fausse base porte ensuite.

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
const phrase = (r: { json: unknown }) => String((r.json as { error?: unknown } | null)?.error ?? '')

const NOUVEL_EMAIL = 'nouveau@exemple.invalid'
const CREER = contrat('create-cabinet')
const CABINET_ET_SON_CHEF = scenarioDe(CREER, 'super-admin : le cabinet et son chef, et le mot de passe ne revient nulle part')

beforeAll(() => { prechauffer(sourceDe('create-cabinet')) })

describe('Filet du 01/01/2027 — create-cabinet : le compte du premier chef naît confirmé (edge-cabinets#1)', () => {
  it('le compte du chef est demandé au service avec son adresse confirmée, et lui seul est créé et rattaché au cabinet neuf', async () => {
    expect(await jugerScenario(CREER, CABINET_ET_SON_CHEF, contexte)).toEqual([])
    const { monde, r } = await jouerScenario(CREER, CABINET_ET_SON_CHEF, contexte)
    expect(r.statut).toBe(200)
    expect(monde.notes.adressesConfirmeesALaCreation).toEqual([{ email: NOUVEL_EMAIL, confirmee: true }])
    const chef = monde.comptes.filter((c) => c.email === NOUVEL_EMAIL)
    expect(chef).toHaveLength(1)
    const cabinetId = (r.json as { cabinetId?: unknown }).cabinetId
    expect((monde.base.cabinet_admins ?? []).filter((x) => x.user_id === chef[0].id).map((x) => [x.cabinet_id, x.role]))
      .toEqual([[cabinetId, 'comptable_en_chef']])
  })
})

describe('Filet du 01/01/2027 — create-cabinet : une coupure pendant createUser n’est pas un échec certain (edge-cabinets#2)', () => {
  it.each<[string, ErreurFactice]>([
    ['une coupure (statut 0)', { message: 'fetch failed', status: 0 }],
    ['la passerelle en 503 sans code', { message: 'Service Unavailable', status: 503 }],
    ['la passerelle en 504 sans code', { message: 'Gateway Timeout', status: 504 }],
  ])('%s : le cabinet se retire, la phrase dit que le compte a peut-être été créé, jamais « n’a pas pu créer le compte »', async (_quoi, erreur) => {
    let comptesAvant = -1
    let cabinetsAvant = -1
    const { monde, r } = await jouerScenario(CREER, {
      ...CABINET_ET_SON_CHEF,
      preparer: (m, voisine) => {
        CABINET_ET_SON_CHEF.preparer?.(m, voisine)
        comptesAvant = m.comptes.length
        cabinetsAvant = (m.base.cabinets ?? []).length
        m.pannes.push({ auth: 'createUser', erreur, apresEcriture: true })
      },
    }, contexte)
    expect(r.statut).toBe(500)
    expect(phrase(r)).toContain('le compte a peut-être été créé')
    expect(phrase(r)).not.toContain('n\'a pas pu créer le compte')
    // Le compte écrit par le service reste (la fonction ne le connaît pas) ; le cabinet neuf est retiré, personne n'y est chef.
    expect(monde.comptes.length).toBe(comptesAvant + 1)
    expect((monde.base.cabinets ?? []).length).toBe(cabinetsAvant)
    expect(monde.journal.some((e) => e.genre === 'ecriture' && e.table === 'cabinets' && e.operation === 'delete')).toBe(true)
    expect((monde.base.cabinet_admins ?? []).filter((x) => x.email === NOUVEL_EMAIL)).toEqual([])
    expect(monde.journal.some((e) => e.genre === 'comptes' && e.operation === 'deleteUser')).toBe(false)
  })
})
