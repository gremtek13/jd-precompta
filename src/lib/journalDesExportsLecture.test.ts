import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExportVersUnLogiciel } from './types'

// LA LECTURE ET LA NOTE DU JOURNAL DES EXPORTS (EXP-Q3 (A)), devant un faux client qui APPLIQUE les filtres de la lecture
// (`eq`, `lte`, `gte`, `in`) : un filtre oublié ou retourné rendrait d'autres lignes, que le test verrait. Les deux états du
// drapeau : baissé, rien ne part vers la base — la table n'existe pas — ; levé, la lecture est entière ou « illisible » avec
// son motif, et la note part par sa seule fonction. Ni l'une ni l'autre ne rejette. Données FICTIVES.

type Filtre = { op: 'eq' | 'lte' | 'gte' | 'in'; colonne: string; valeur: unknown }

const faux = vi.hoisted(() => ({
  leve: true,
  tables: {} as Record<string, Record<string, unknown>[]>,
  erreurs: {} as Record<string, { message: string } | null>,
  // Un compte annoncé plus grand que les lignes rendues : une lecture partielle.
  comptesEnPlus: {} as Record<string, number>,
  // Le serveur qui rendrait une ligne d'ailleurs : les filtres ne s'appliquent plus.
  filtresIgnores: false,
  leveALaLecture: false,
  lectures: [] as { table: string; colonnes: string; filtres: Filtre[]; ordres: string[]; compte: boolean }[],
  rpcs: [] as { nom: string; args: Record<string, unknown> }[],
  reponseRpc: { data: null as unknown, error: null as { message: string } | null },
  leveALaNote: false,
}))

vi.mock('./journalDesExports', async (original) => {
  const vrai = await original<typeof import('./journalDesExports')>()
  return { ...vrai, get JOURNAL_DES_EXPORTS_PREVU() { return faux.leve } }
})

vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      if (faux.leveALaLecture) throw new Error('réseau coupé (fictif)')
      const lecture = { table, colonnes: '', filtres: [] as Filtre[], ordres: [] as string[], compte: false }
      faux.lectures.push(lecture)
      let debut = 0
      let fin = Number.MAX_SAFE_INTEGER
      const chaine: Record<string, unknown> = {}
      const filtre = (op: Filtre['op']) => (colonne: string, valeur: unknown) => {
        lecture.filtres.push({ op, colonne, valeur })
        return chaine
      }
      Object.assign(chaine, {
        select: (colonnes: string, o?: { count?: string }) => { lecture.colonnes = colonnes; lecture.compte = o?.count === 'exact'; return chaine },
        eq: filtre('eq'), lte: filtre('lte'), gte: filtre('gte'), in: filtre('in'),
        order: (colonne: string) => { lecture.ordres.push(colonne); return chaine },
        range: (a: number, b: number) => { debut = a; fin = b; return chaine },
        then: (suite: (r: unknown) => unknown) => {
          const erreur = faux.erreurs[table] ?? null
          if (erreur) return Promise.resolve({ data: null, error: erreur, count: null }).then(suite)
          const garde = (l: Record<string, unknown>) => faux.filtresIgnores || lecture.filtres.every((f) => {
            const v = l[f.colonne]
            if (f.op === 'eq') return v === f.valeur
            if (f.op === 'in') return (f.valeur as unknown[]).includes(v)
            if (typeof v !== 'string' || typeof f.valeur !== 'string') throw new Error(`comparaison inattendue sur ${f.colonne}`)
            return f.op === 'lte' ? v <= f.valeur : v >= f.valeur
          })
          const toutes = (faux.tables[table] ?? []).filter(garde)
          const data = toutes.slice(debut, fin + 1)
          return Promise.resolve({ data, error: null, count: toutes.length + (faux.comptesEnPlus[table] ?? 0) }).then(suite)
        },
      })
      return chaine
    },
    rpc: (nom: string, args: Record<string, unknown>) => {
      if (faux.leveALaNote) return Promise.reject(new Error('réseau coupé (fictif)'))
      faux.rpcs.push({ nom, args })
      return Promise.resolve(faux.reponseRpc)
    },
  },
}))

const { lireLeJournalDesExports, noterLExport, NOTE_NON_ECRITE } = await import('./journalDesExportsLecture')
const { REFUS_DE_LA_BASE } = await import('./journalDesExports')

const D = 'd0000000-0000-4000-8000-00000000000d'
const AUTRE = 'd0000000-0000-4000-8000-0000000000aa'
const U1 = 'u0000000-0000-4000-8000-000000000001'
const U2 = 'u0000000-0000-4000-8000-000000000002'
const H = (c: string) => c.repeat(64)
const EXERCICE = { debut: '2026-01-01', fin: '2026-12-31' }

// Une ligne de la table, telle que le faux client la range et la filtre par le nom de ses colonnes.
function note(p: Partial<ExportVersUnLogiciel>): ExportVersUnLogiciel & Record<string, unknown> {
  return {
    id: 'e1', dossier_id: D, logiciel: 'acd', annee: 2026, du: '2026-03-01', au: '2026-03-31', sans_a_nouveaux: true,
    nb_ecritures: 12, nb_lignes: 30, empreinte_du_fichier: H('a'), empreinte_des_lignes: H('b'), exporte_par: U1,
    exporte_le: '2026-04-02T09:00:00Z', ...p,
  }
}

const NOTE = {
  logiciel: 'acd', annee: 2026, du: '2026-03-01', au: '2026-03-31', sansANouveaux: true, nbEcritures: 12, nbLignes: 30,
  empreinteDuFichier: H('a'), empreinteDesLignes: H('b'),
}

beforeEach(() => {
  faux.leve = true
  faux.tables = {
    exports_vers_un_logiciel: [
      note({ id: 'e1' }),
      note({ id: 'e2', du: '2025-12-01', au: '2026-01-31', annee: 2026, exporte_par: U2, exporte_le: '2026-02-03T08:00:00Z' }),
      // Hors de l'exercice, d'un autre logiciel, d'un autre dossier : la lecture ne les demande pas.
      note({ id: 'e3', du: '2025-01-01', au: '2025-12-31', annee: 2025 }),
      note({ id: 'e4', logiciel: 'autre' }),
      note({ id: 'e5', dossier_id: AUTRE }),
    ],
    cabinet_admins: [{ user_id: U1, email: ' chef@cabinet.example ' }, { user_id: 'u-ailleurs', email: 'x@ailleurs.example' }],
  }
  faux.erreurs = {}; faux.comptesEnPlus = {}; faux.filtresIgnores = false; faux.leveALaLecture = false
  faux.lectures = []; faux.rpcs = []; faux.leveALaNote = false
  faux.reponseRpc = { data: [{ id: 'n1', exporte_le: '2026-12-04T10:00:00Z' }], error: null }
})

describe('le drapeau baissé : rien ne part vers la base', () => {
  it('la lecture se dit illisible sans rien lire, la note se refuse sans rien appeler', async () => {
    faux.leve = false
    expect(await lireLeJournalDesExports(D, 'acd', EXERCICE)).toEqual({
      etat: 'illisible', dossierId: D, logiciel: 'acd', motif: 'le journal des exports ne se garde pas encore en base',
    })
    expect(await noterLExport(D, NOTE)).toEqual({ ok: false, erreur: 'le journal des exports ne se garde pas encore en base' })
    expect(faux.lectures).toEqual([])
    expect(faux.rpcs).toEqual([])
  })
})

describe('la lecture du journal, le drapeau levé', () => {
  it('lit en entier les exports du dossier et du logiciel qui recoupent l’exercice, triés jusqu’à la clé, et nomme les auteurs que la session lit', async () => {
    const lu = await lireLeJournalDesExports(D, 'acd', EXERCICE)
    if (lu.etat !== 'lu') throw new Error(`lecture inattendue : ${lu.motif}`)
    expect(lu.exports.map((e) => e.id)).toEqual(['e1', 'e2'])
    expect([...lu.equipe]).toEqual([[U1, 'chef@cabinet.example']])
    const [journal, equipe] = faux.lectures
    expect(journal.table).toBe('exports_vers_un_logiciel')
    expect(journal.compte).toBe(true)
    expect(journal.ordres).toEqual(['exporte_le', 'id'])
    expect(journal.filtres).toEqual([
      { op: 'eq', colonne: 'dossier_id', valeur: D }, { op: 'eq', colonne: 'logiciel', valeur: 'acd' },
      { op: 'lte', colonne: 'du', valeur: '2026-12-31' }, { op: 'gte', colonne: 'au', valeur: '2026-01-01' },
    ])
    expect(equipe.table).toBe('cabinet_admins')
    expect(equipe.filtres).toEqual([{ op: 'in', colonne: 'user_id', valeur: [U1, U2] }])
    expect(equipe.compte).toBe(true)
  })

  it('aucun export : lu et vide, sans lire l’équipe', async () => {
    faux.tables.exports_vers_un_logiciel = []
    expect(await lireLeJournalDesExports(D, 'acd', EXERCICE)).toEqual({ etat: 'lu', dossierId: D, logiciel: 'acd', exports: [], equipe: new Map() })
    expect(faux.lectures.map((l) => l.table)).toEqual(['exports_vers_un_logiciel'])
  })

  it('une lecture partielle, refusée, d’une ligne d’ailleurs ou d’une forme que la base ne donne pas, se dit illisible', async () => {
    faux.comptesEnPlus.exports_vers_un_logiciel = 1
    const partielle = await lireLeJournalDesExports(D, 'acd', EXERCICE)
    expect(partielle.etat).toBe('illisible')
    faux.comptesEnPlus = {}

    faux.erreurs.exports_vers_un_logiciel = { message: 'permission denied for table exports_vers_un_logiciel' }
    const refusee = await lireLeJournalDesExports(D, 'acd', EXERCICE)
    expect(refusee.etat).toBe('illisible')
    faux.erreurs = {}

    faux.filtresIgnores = true
    expect(await lireLeJournalDesExports(D, 'acd', EXERCICE)).toMatchObject({
      etat: 'illisible', motif: 'une ligne rendue n’est pas celle de ce dossier et de ce logiciel',
    })
    faux.filtresIgnores = false

    faux.tables.exports_vers_un_logiciel = [note({ empreinte_des_lignes: 'B'.repeat(64) })]
    expect(await lireLeJournalDesExports(D, 'acd', EXERCICE)).toMatchObject({
      etat: 'illisible', motif: 'une ligne rendue n’a pas la forme que la base lui donne',
    })
  })

  it('ne rejette jamais : une requête qui lève revient illisible, avec son motif', async () => {
    faux.leveALaLecture = true
    const lu = await lireLeJournalDesExports(D, 'acd', EXERCICE)
    expect(lu).toMatchObject({ etat: 'illisible', dossierId: D, logiciel: 'acd' })
    if (lu.etat === 'illisible') expect(lu.motif).toContain('réseau coupé')
  })

  it('l’équipe illisible ne rend pas le journal illisible : personne n’est nommé, le cabinet le sera', async () => {
    faux.erreurs.cabinet_admins = { message: 'refusé (fictif)' }
    const lu = await lireLeJournalDesExports(D, 'acd', EXERCICE)
    if (lu.etat !== 'lu') throw new Error('lecture inattendue')
    expect(lu.exports).toHaveLength(2)
    expect(lu.equipe.size).toBe(0)
  })
})

describe('la note d’un export parti, le drapeau levé', () => {
  it('part par sa seule fonction, ses dix paramètres nommés, et rend l’identifiant et l’instant de la base', async () => {
    expect(await noterLExport(D, NOTE)).toEqual({ ok: true, id: 'n1', exporteLe: '2026-12-04T10:00:00Z' })
    expect(faux.rpcs).toEqual([{
      nom: 'noter_export_vers_un_logiciel',
      args: {
        p_dossier_id: D, p_logiciel: 'acd', p_annee: 2026, p_du: '2026-03-01', p_au: '2026-03-31', p_sans_a_nouveaux: true,
        p_nb_ecritures: 12, p_nb_lignes: 30, p_empreinte_du_fichier: H('a'), p_empreinte_des_lignes: H('b'),
      },
    }])
    expect(faux.lectures).toEqual([])
  })

  it('le refus du module part avant l’appel, aux mots de la base', async () => {
    expect(await noterLExport(D, { ...NOTE, nbEcritures: 0 })).toEqual({ ok: false, erreur: REFUS_DE_LA_BASE.nombres })
    expect(await noterLExport(D, { ...NOTE, logiciel: 'quadra' })).toEqual({ ok: false, erreur: REFUS_DE_LA_BASE.logiciel })
    expect(faux.rpcs).toEqual([])
  })

  it('le refus de la base se dit ; une réponse sans ligne n’est pas une note ; un appel qui lève ne rejette pas', async () => {
    faux.reponseRpc = { data: null, error: { message: REFUS_DE_LA_BASE.acces } }
    expect(await noterLExport(D, NOTE)).toEqual({ ok: false, erreur: REFUS_DE_LA_BASE.acces })
    faux.reponseRpc = { data: [], error: null }
    expect(await noterLExport(D, NOTE)).toEqual({ ok: false, erreur: 'la base n’a rendu aucune note' })
    faux.reponseRpc = { data: [{ id: 'n1' }], error: null }
    expect(await noterLExport(D, NOTE)).toEqual({ ok: false, erreur: 'la base n’a rendu aucune note' })
    faux.leveALaNote = true
    const levee = await noterLExport(D, NOTE)
    expect(levee.ok).toBe(false)
    if (!levee.ok) expect(levee.erreur === NOTE_NON_ECRITE || levee.erreur.includes('réseau coupé')).toBe(true)
  })
})
