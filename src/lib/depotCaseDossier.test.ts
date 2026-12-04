import { beforeEach, describe, expect, it, vi } from 'vitest'

// LE DÉPÔT DU CLIENT SOUS LA CASE « DOSSIER » LEVÉE (B6b, conception 61, § 3.3) : son état baissé est celui que depot.test.ts
// éprouve tel qu'hier (le doublon lu par `fichierDejaPresent`, l'auteur nul accepté). Levé ici par `vi.mock` : le doublon se
// demande à `doublon_au_depot` seule — jamais par une lecture des pièces, que B6c fermera au salarié —, son rendu jugé côté
// fermé ; l'auteur est exigé avant tout envoi, et part tel quel, jamais `?? null`.
vi.mock('./caseDossier', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./caseDossier')>()),
  CASE_DOSSIER_PREVUE: true,
}))

const EMPREINTE = 'a'.repeat(64)
const etat = {
  utilisateur: 'u1' as string | null,
  erreurDuCompte: null as { message: string } | null,
  rendu: { data: false as unknown, error: null as { message: string } | null },
}
const journal: { action: string; detail: unknown }[] = []

vi.mock('./supabase', () => ({
  supabase: {
    rpc: (fonction: string, parametres: unknown) => {
      journal.push({ action: `rpc:${fonction}`, detail: parametres })
      return Promise.resolve(etat.rendu)
    },
    from: (table: string) => ({
      select: () => { throw new Error(`aucune lecture de ${table} sous la case levée`) },
      upsert: () => Promise.resolve({ error: null }),
      insert: (ligne: Record<string, unknown>) => {
        journal.push({ action: `insert:${table}`, detail: ligne })
        return { select: () => ({ single: () => Promise.resolve({ data: { id: `id-${table}` }, error: null }) }) }
      },
    }),
    auth: {
      getUser: () => Promise.resolve({
        data: { user: etat.utilisateur && !etat.erreurDuCompte ? { id: etat.utilisateur } : null }, error: etat.erreurDuCompte,
      }),
    },
    storage: {
      from: () => ({
        upload: (chemin: string) => {
          journal.push({ action: 'upload', detail: chemin })
          return Promise.resolve({ error: null })
        },
        remove: (chemins: string[]) => Promise.resolve({ data: chemins.map((name) => ({ name })), error: null }),
      }),
    },
  },
}))

vi.mock('./extraction', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./extraction')>()),
  hashFichier: async () => EMPREINTE,
  fichierDejaPresent: async () => { throw new Error('la lecture des pièces ne sert plus au doublon sous la case levée') },
  extractPiece: async () => null,
}))

const { deposerFichier } = await import('./depot')
const { REFUS_SANS_AUTEUR_AU_DEPOT, REFUS_VERIFICATION_DU_COMPTE_ECHOUEE } = await import('./caseDossier')

const pdf = () => new File(['contenu'], 'facture.pdf', { type: 'application/pdf' })

beforeEach(() => {
  journal.length = 0
  etat.utilisateur = 'u1'
  etat.erreurDuCompte = null
  etat.rendu = { data: false, error: null }
})

describe('le dépôt du client sous la case « Dossier » levée', () => {
  it('demande le doublon à `doublon_au_depot`, l’empreinte seule, et pose l’auteur de la session tel quel', async () => {
    const resultat = await deposerFichier('d1', pdf(), new Set())
    expect(resultat.statut).toBe('ok')
    expect(journal[0]).toEqual({
      action: 'rpc:doublon_au_depot',
      detail: { p_dossier_id: 'd1', p_empreinte_fichier: EMPREINTE, p_texte_lu: null },
    })
    const insertion = journal.find((e) => e.action === 'insert:pieces')
    expect(insertion?.detail).toMatchObject({ uploaded_by: 'u1' })
  })

  it('un doublon rendu par la base : rien ne part', async () => {
    etat.rendu = { data: true, error: null }
    expect((await deposerFichier('d1', pdf(), new Set())).statut).toBe('doublon')
    expect(journal.map((e) => e.action)).toEqual(['rpc:doublon_au_depot'])
  })

  it('un refus ou un rendu illisible n’est jamais « pas de doublon » : rien ne part', async () => {
    for (const rendu of [{ data: null, error: { message: 'permission denied' } }, { data: 'non', error: null }, { data: null, error: null }]) {
      journal.length = 0
      etat.rendu = rendu
      const resultat = await deposerFichier('d1', pdf(), new Set())
      expect(resultat.statut, JSON.stringify(rendu)).toBe('erreur')
      expect(journal.some((e) => e.action === 'upload' || e.action.startsWith('insert:')), JSON.stringify(rendu)).toBe(false)
    }
  })

  it('sans session lisible, l’auteur manque : refusé avant tout envoi, aux mots du client', async () => {
    etat.utilisateur = null
    const resultat = await deposerFichier('d1', pdf(), new Set())
    expect(resultat).toEqual({ statut: 'erreur', message: REFUS_SANS_AUTEUR_AU_DEPOT })
    expect(journal.some((e) => e.action === 'upload' || e.action.startsWith('insert:'))).toBe(false)
  })

  // Relecture adverse du 04/12/2026 : une ERREUR de `getUser()` (réseau) n'est pas une session absente — « reconnecte-toi »
  // serait faux. Elle se dit à part (réessayer), côté fermé comme l'autre : rien ne part.
  it('une erreur de la lecture du compte se dit autrement qu’une session absente, et rien ne part', async () => {
    etat.erreurDuCompte = { message: 'Failed to fetch' }
    const resultat = await deposerFichier('d1', pdf(), new Set())
    expect(resultat).toEqual({ statut: 'erreur', message: REFUS_VERIFICATION_DU_COMPTE_ECHOUEE })
    expect(REFUS_VERIFICATION_DU_COMPTE_ECHOUEE).not.toBe(REFUS_SANS_AUTEUR_AU_DEPOT)
    expect(REFUS_VERIFICATION_DU_COMPTE_ECHOUEE).toMatch(/réessaie/)
    expect(journal.some((e) => e.action === 'upload' || e.action.startsWith('insert:'))).toBe(false)
  })
})
