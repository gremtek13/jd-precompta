import { beforeAll, describe, expect, it } from 'vitest'
import { CONTRATS, jouerScenario, jugerScenario, type Contexte, type ContratFonction, type Scenario } from '../test/contratsFonctions'
import { HOTE_PROJET, prechauffer, sourceDe, type Monde } from '../test/fonctionsEdge'

// LES RÉPONSES PERDUES DES EDGE FUNCTIONS (relecture adverse du 01/01/2027, lot « edge-reponses ») : un appel sortant sous un délai,
// et une réponse qui ne revient pas dite comme une issue INCONNUE, jamais comme un échec certain (CLAUDE.md, « Une réponse perdue
// n'est pas un échec »). Chaque panne se joue en HTTP sur la vraie source, devant le monde factice du harnais.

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

// ── send-email : l'envoi par Resend sous un délai (edge-send-email-821#1, edge-send-email-1#1) ─────────────────────────────
const SEND = contrat('send-email')
const RESEND_EN_ERREUR = scenarioDe(SEND, 'Resend en erreur interne (500) : 502 qui dit l’issue inconnue, l’envoi noté comme tel au journal (MAIL-ISSUE-Q1)')
const RESEND_SANS_REPONSE: Scenario = {
  ...RESEND_EN_ERREUR,
  nom: 'Resend ne répond pas à l’envoi : l’envoi s’abandonne à son délai, 502 qui dit l’issue inconnue, noté comme tel au journal',
  preparer: (m, voisine) => {
    RESEND_EN_ERREUR.preparer?.(m, voisine)
    m.resend.envoiSansReponse = true
    // Le délai de l'envoi tombe tout de suite : le scénario ne dure pas vingt-cinq secondes.
    m.minuteriesImmediates = true
  },
}

beforeAll(() => { prechauffer(sourceDe('send-email')) })

describe('send-email : Resend qui ne répond pas à l’envoi', () => {
  it('l’envoi part sous un signal, s’abandonne, et l’issue inconnue se note ; la réservation reste comptée', async () => {
    expect(await jugerScenario(SEND, RESEND_SANS_REPONSE, contexte)).toEqual([])
    const { monde, r } = await jouerScenario(SEND, RESEND_SANS_REPONSE, contexte)
    expect(monde.notes.envoiSansDelai).toBeUndefined()
    expect(r.statut).toBe(502)
    expect(monde.journal.filter((e) => e.genre === 'rpc' && e.nom === 'rendre_un_envoi')).toEqual([])
    // Un seul envoi : jamais un second à l'aveugle.
    expect(monde.journal.filter((e) => e.genre === 'resend' && e.operation === 'envoyer')).toHaveLength(1)
  })

  it('le SDK est épinglé à la 6.50, qui passe le signal à son fetch', () => {
    const source = sourceDe('send-email')
    expect(source.match(/npm:resend@[^"\s]*/g)).toEqual(['npm:resend@6.50.0'])
    expect(source).toMatch(/resend\.emails\.send\(\{[\s\S]*?\}, \{ signal \}\)\)/)
  })
})

// ── create-client-access : l'insertion de l'accès d'un compte existant, sa réponse perdue (edge-create-client-access-1#1) ─────
const ACCES = contrat('create-client-access')
const RATTACHE = scenarioDe(ACCES, 'un compte déjà lié au cabinet (le client d’un autre de ses dossiers), rattachement confirmé : repris comme sans confirmation')
// Ce que postgrest-js rend quand son `fetch` lève : un message, aucun code, le statut 0.
const REPONSE_PERDUE = { message: 'TypeError: fetch failed', code: '', status: 0 }
const insertionPerdue = (apresEcriture: boolean): Scenario => ({
  ...RATTACHE,
  nom: `l’insertion de l’accès ${apresEcriture ? 'écrite, ' : ''}sans réponse, pour un compte existant`,
  preparer: (m, voisine) => {
    RATTACHE.preparer?.(m, voisine)
    m.pannes.push({ table: 'memberships', operation: 'insert', erreur: { ...REPONSE_PERDUE }, apresEcriture })
  },
})
const phrase = (r: { json: unknown }) => String((r.json as { error?: unknown } | null)?.error ?? '')

beforeAll(() => { prechauffer(sourceDe('create-client-access')) })

describe('create-client-access : une insertion de l’accès sans réponse', () => {
  it('écrite malgré la réponse perdue : l’accès se relit, s’atteste, et la réponse dit ok — jamais « Rien n’a changé »', async () => {
    const s = insertionPerdue(true)
    expect(await jugerScenario(ACCES, s, contexte)).toEqual([])
    const { monde, r } = await jouerScenario(ACCES, s, contexte)
    expect(r.statut).toBe(200)
    expect((r.json as { ouvertureAttestee?: unknown }).ouvertureAttestee).toBe(true)
    expect(monde.journal.filter((e) => e.genre === 'rpc' && e.nom === 'attester_ouverture_d_acces')).toHaveLength(1)
  })

  it('pas écrite : la relecture ne la trouve pas, et « Rien n’a changé » est vrai', async () => {
    const { monde, r } = await jouerScenario(ACCES, insertionPerdue(false), contexte)
    expect(r.statut).toBe(500)
    expect(phrase(r)).toContain('Rien n\'a changé')
    // La relecture est bien partie (la dernière lecture de `memberships`, après l'insertion).
    const apres = monde.journal.slice(monde.journal.findIndex((e) => e.genre === 'ecriture' && e.table === 'memberships'))
    expect(apres.some((e) => e.genre === 'lecture' && e.table === 'memberships')).toBe(true)
  })

  it('la relecture elle-même en échec : l’issue est dite inconnue, 503, jamais « Rien n’a changé »', async () => {
    const s = insertionPerdue(true)
    // Les lectures de `memberships` d'avant l'insertion, comptées sur le même scénario : la relecture est la suivante.
    const { monde: temoin } = await jouerScenario(ACCES, s, contexte)
    const insertion = temoin.journal.findIndex((e) => e.genre === 'ecriture' && e.table === 'memberships')
    const LECTURES_AVANT_L_INSERTION = temoin.journal.slice(0, insertion).filter((e) => e.genre === 'lecture' && e.table === 'memberships').length
    const { r } = await jouerScenario(ACCES, {
      ...s,
      preparer: (m, voisine) => {
        s.preparer?.(m, voisine)
        // La relecture est la dernière lecture de `memberships` : toutes celles d'avant passent.
        m.pannes.push({ table: 'memberships', operation: 'select', erreur: { ...REPONSE_PERDUE }, sauter: LECTURES_AVANT_L_INSERTION })
      },
    }, contexte)
    expect(r.statut).toBe(503)
    expect(phrase(r)).toContain('il a peut-être été écrit')
    expect(phrase(r)).not.toContain('Rien n\'a changé')
  })
})

// ── delete-cabinet : la suppression sans réponse, et deux demandes croisées (edge-delete-cabinet-1#1 et #2) ─────────────────────
const SUPPRIMER = contrat('delete-cabinet')
const CABINET_VIDE = 'c9000000-0000-4000-8000-000000000009'
const CHEF_NEUF = { id: 'c9000000-0000-4000-8000-0000000000c1', email: 'chef@cabinet-neuf.invalid' }
const AVEC_SON_CHEF = scenarioDe(SUPPRIMER, 'CABNEUF-Q1 : l’adresse du chef confirmée — le cabinet, la ligne du chef et son compte partent')
const SANS_CHEF = scenarioDe(SUPPRIMER, 'super-admin : un cabinet vide sans logo disparaît, et la liste de son préfixe revient vide')
const suppressionPerdue = (s: Scenario): Scenario => ({
  ...s,
  nom: `${s.nom} — la suppression faite, sa réponse perdue`,
  preparer: (m, voisine) => {
    s.preparer?.(m, voisine)
    m.pannes.push({ table: 'cabinets', operation: 'delete', erreur: { ...REPONSE_PERDUE }, apresEcriture: true })
  },
})
const stockage = (m: { journal: readonly { genre: string }[] }) => m.journal.filter((e) => e.genre === 'stockage')

beforeAll(() => { prechauffer(sourceDe('delete-cabinet')) })

describe('delete-cabinet : une réponse perdue après la suppression', () => {
  it('avec son chef : le cabinet relu parti, la suite du succès — le logo se liste, le compte du chef se retire, aucun « n’a pas pu être supprimé »', async () => {
    const s = suppressionPerdue(AVEC_SON_CHEF)
    expect(await jugerScenario(SUPPRIMER, s, contexte)).toEqual([])
    const { monde, r } = await jouerScenario(SUPPRIMER, s, contexte)
    expect(phrase(r)).not.toContain('n\'a pas pu être supprimé')
    expect(monde.journal.some((e) => e.genre === 'comptes' && e.operation === 'deleteUser')).toBe(true)
    expect(monde.journal.some((e) => e.genre === 'ecriture' && e.table === 'cabinet_admins' && e.operation === 'insert')).toBe(false)
  })

  it('sans chef : le logo se retire, et la réponse ne dit pas « rien n’a été retiré »', async () => {
    const s = suppressionPerdue({
      ...SANS_CHEF,
      preparer: (m, voisine) => { SANS_CHEF.preparer?.(m, voisine); m.fichiers.set(`cabinet-logos/${CABINET_VIDE}/logo-1.png`, 'logo') },
    })
    const { monde, r } = await jouerScenario(SUPPRIMER, s, contexte)
    expect(r.statut).toBe(200)
    expect(phrase(r)).not.toContain('rien n\'a été retiré')
    expect(monde.fichiers.has(`cabinet-logos/${CABINET_VIDE}/logo-1.png`)).toBe(false)
  })

  it('la relecture du cabinet en échec : 503 qui dit l’issue inconnue, rien de rétabli ni de retiré à l’aveugle', async () => {
    const s = suppressionPerdue(AVEC_SON_CHEF)
    const { monde: temoin } = await jouerScenario(SUPPRIMER, s, contexte)
    const suppression = temoin.journal.findIndex((e) => e.genre === 'ecriture' && e.table === 'cabinets')
    const avant = temoin.journal.slice(0, suppression).filter((e) => e.genre === 'lecture' && e.table === 'cabinets').length
    const { monde, r } = await jouerScenario(SUPPRIMER, {
      ...s,
      preparer: (m, voisine) => {
        s.preparer?.(m, voisine)
        m.pannes.push({ table: 'cabinets', operation: 'select', erreur: { ...REPONSE_PERDUE }, sauter: avant })
      },
    }, contexte)
    expect(r.statut).toBe(503)
    expect(phrase(r)).toContain('il a peut-être été supprimé')
    expect(phrase(r)).toContain(CHEF_NEUF.email)
    expect(stockage(monde)).toEqual([])
    expect(monde.journal.some((e) => e.genre === 'comptes' && e.operation === 'deleteUser')).toBe(false)
  })
})

describe('delete-cabinet : deux demandes croisées sur un cabinet créé par erreur', () => {
  it('le cabinet parti entre le retrait du chef et sa suppression : 404, le compte du chef retiré et dit, le stockage intact', async () => {
    const { monde, r } = await jouerScenario(SUPPRIMER, {
      ...AVEC_SON_CHEF,
      nom: 'le cabinet supprimé par un autre appel entre-temps',
      // L'autre appel a supprimé le cabinet sans son chef (il n'a pas lu d'équipe) ; celle-ci retire le chef, puis ne trouve plus rien.
      preparer: (m, voisine) => {
        AVEC_SON_CHEF.preparer?.(m, voisine)
        m.base.cabinets = m.base.cabinets.filter((c) => c.id !== CABINET_VIDE)
      },
    }, contexte)
    expect(r.statut).toBe(404)
    expect((r.json as { chefRetire?: unknown }).chefRetire).toBe(CHEF_NEUF.email)
    expect(monde.journal.some((e) => e.genre === 'comptes' && e.operation === 'deleteUser')).toBe(true)
    expect(monde.comptes.some((c) => c.id === CHEF_NEUF.id)).toBe(false)
    expect(stockage(monde)).toEqual([])
  })
})

// ── create-cabinet : la réponse perdue de createUser (edge-create-cabinet-1#1) ─────────────────────────────────────────────────
const CREER = contrat('create-cabinet')
const CABINET_ET_SON_CHEF = scenarioDe(CREER, 'super-admin : le cabinet et son chef, et le mot de passe ne revient nulle part')

beforeAll(() => { prechauffer(sourceDe('create-cabinet')) })

describe('create-cabinet : le compte écrit, la réponse du service perdue', () => {
  it('502 sans code (AuthRetryableFetchError) : le cabinet se retire, et la phrase dit que le compte a peut-être été créé', async () => {
    let comptesAvant = -1
    const { monde, r } = await jouerScenario(CREER, {
      ...CABINET_ET_SON_CHEF,
      preparer: (m, voisine) => {
        CABINET_ET_SON_CHEF.preparer?.(m, voisine)
        comptesAvant = m.comptes.length
        m.pannes.push({ auth: 'createUser', erreur: { message: 'An error occurred while fetching', status: 502 }, apresEcriture: true })
      },
    }, contexte)
    expect(r.statut).toBe(500)
    expect(phrase(r)).toContain('le compte a peut-être été créé')
    expect(phrase(r)).not.toContain('n\'a pas pu créer le compte')
    // Le compte est bien là (l'écriture passée), le cabinet non.
    expect(monde.comptes.length).toBe(comptesAvant + 1)
    expect(monde.journal.some((e) => e.genre === 'ecriture' && e.table === 'cabinets' && e.operation === 'delete')).toBe(true)
  })

  it('un refus 4xx garde sa phrase d’échec certain', async () => {
    const { r } = await jouerScenario(CREER, {
      ...CABINET_ET_SON_CHEF,
      preparer: (m, voisine) => {
        CABINET_ET_SON_CHEF.preparer?.(m, voisine)
        m.pannes.push({ auth: 'createUser', erreur: { message: 'Forbidden', status: 403, code: 'not_admin' } })
      },
    }, contexte)
    expect(r.statut).toBe(400)
    expect(phrase(r)).toContain('refuse de créer ce compte')
  })
})

// ── superpdp-credentials : l'écriture des identifiants sans réponse (edge-superpdp-credentials-1#1) ────────────────────────────
const IDENTIFIANTS = contrat('superpdp-credentials')
const RETIRER = scenarioDe(IDENTIFIANTS, 'retirer : les identifiants disparaissent')
const ENREGISTRER = scenarioDe(IDENTIFIANTS, 'enregistrer : le secret s’écrit, et ne revient pas')
const ecriturePerdue = (s: Scenario, operation: 'upsert' | 'delete'): Scenario => ({
  ...s,
  preparer: (m, voisine) => {
    s.preparer?.(m, voisine)
    m.pannes.push({ table: 'superpdp_credentials', operation, erreur: { ...REPONSE_PERDUE }, apresEcriture: true })
  },
})

beforeAll(() => { prechauffer(sourceDe('superpdp-credentials')) })

describe('superpdp-credentials : une écriture dont la réponse se perd', () => {
  it('le retrait fait, sa réponse perdue : 503 qui dit l’issue inconnue, jamais « ils restent en place »', async () => {
    const { monde, r } = await jouerScenario(IDENTIFIANTS, ecriturePerdue(RETIRER, 'delete'), contexte)
    expect(r.statut).toBe(503)
    expect(phrase(r)).toContain('ils ont peut-être été retirés')
    expect(phrase(r)).not.toContain('restent en place')
    expect(monde.base.superpdp_credentials ?? []).toHaveLength(0)
  })

  it('l’enregistrement fait, sa réponse perdue : 503 qui dit l’issue inconnue, jamais « rien n’a changé »', async () => {
    const { r } = await jouerScenario(IDENTIFIANTS, ecriturePerdue(ENREGISTRER, 'upsert'), contexte)
    expect(r.statut).toBe(503)
    expect(phrase(r)).toContain('ils ont peut-être été enregistrés')
    expect(phrase(r)).not.toContain('rien n\'a changé')
  })

  it('un refus que la base rend (son code) garde sa phrase d’échec certain', async () => {
    const { r } = await jouerScenario(IDENTIFIANTS, {
      ...RETIRER,
      preparer: (m, voisine) => {
        RETIRER.preparer?.(m, voisine)
        m.pannes.push({ table: 'superpdp_credentials', operation: 'delete', erreur: { message: 'permission denied', code: '42501' } })
      },
    }, contexte)
    expect(r.statut).toBe(500)
    expect(phrase(r)).toContain('restent en place')
  })
})

// ── evaluer-extraction : la sonde « cles » sous un délai, le motif sous une borne (edge-evaluer-extraction-1#1) ───────────────────
const EVALUER = contrat('evaluer-extraction')
const CLES = scenarioDe(EVALUER, 'la question « cles » : quatre « acceptée », la vraie extract-piece répond « Fichier vide. », rien de facturé')
const sonde = (preparer: (m: Monde) => void): Scenario => ({
  ...CLES,
  preparer: (m, voisine) => {
    CLES.preparer?.(m, voisine)
    // Les délais de la sonde tombent tout de suite ; une réponse du monde factice (une promesse déjà résolue) arrive avant eux.
    m.minuteriesImmediates = true
    preparer(m)
  },
})
const verdicts = (r: { json: unknown }) => r.json as Record<string, unknown>

beforeAll(() => { prechauffer(sourceDe('evaluer-extraction')) })

describe('evaluer-extraction : la sonde « cles » devant un appel qui ne répond pas', () => {
  it('extract-piece ne répond jamais : 200 dans le délai, les trois premières « acceptée », la lecture « sans réponse dans le délai »', async () => {
    const { r, monde } = await jouerScenario(EVALUER, sonde((m) => {
      m.hotes[HOTE_PROJET] = (requete) => new Promise<Response>((_rendre, refuser) => {
        requete.signal.addEventListener('abort', () => refuser(new DOMException('abandonnée', 'AbortError')), { once: true })
      })
    }), contexte)
    expect(r.statut).toBe(200)
    expect(verdicts(r)).toMatchObject({
      publishable: 'acceptée', secrete_base: 'acceptée', secrete_comptes: 'acceptée', secrete_lecture: 'sans réponse dans le délai',
    })
    expect(monde.exceptions).toEqual([])
  })

  it('le service des comptes pend : son verdict le dit, et la lecture part quand même', async () => {
    const { r } = await jouerScenario(EVALUER, sonde((m) => {
      m.pannes.push({ auth: 'getUserById', erreur: { message: 'jamais rendue' }, sansReponse: true })
    }), contexte)
    expect(r.statut).toBe(200)
    expect(verdicts(r)).toMatchObject({
      publishable: 'acceptée', secrete_base: 'acceptée', secrete_comptes: 'sans réponse dans le délai', secrete_lecture: 'acceptée',
    })
  })

  it('un corps de plusieurs Mio : « réponse illisible », sans le lire en entier', async () => {
    let morceauxLus = 0
    const { r } = await jouerScenario(EVALUER, sonde((m) => {
      m.hotes[HOTE_PROJET] = () => {
        const morceau = new Uint8Array(64 * 1024).fill(0x20)
        // Un flux sans fin annoncée, de 8 Mio : la borne doit l'arrêter bien avant.
        const flux = new ReadableStream<Uint8Array>({
          pull(controleur) {
            morceauxLus += 1
            if (morceauxLus > 128) controleur.close()
            else controleur.enqueue(morceau)
          },
        })
        return new Response(flux, { status: 400, headers: { 'content-type': 'application/json' } })
      }
    }), contexte)
    expect(r.statut).toBe(200)
    expect(verdicts(r).secrete_lecture).toBe('inattendu : statut 400, réponse illisible')
    expect(morceauxLus).toBeLessThan(10)
  })
})
