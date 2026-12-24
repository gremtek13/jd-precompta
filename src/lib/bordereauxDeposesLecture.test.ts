import { beforeEach, describe, expect, it, vi } from 'vitest'

// LA RECHERCHE DES BORDEREAUX DÉJÀ DÉPOSÉS (BOR6T-Q2 (A)) : le tri en base, le jugement dans le navigateur, la date de dépôt
// des seuls reconnus ; muette (« incomplete ») sur toute lecture partielle, et rien du texte dans ce qu'elle rend.

type Reponse = { data: unknown[]; error: { message: string } | null; count: number | null }
const etat = {
  demandes: [] as string[],
  reponses: new Map<string, Reponse>(),
  leve: false,
}

vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      etat.demandes.push(`from ${table}`)
      const c: Record<string, unknown> = {}
      let colonnes = ''
      const noter = (nom: string) => (...args: unknown[]) => { etat.demandes.push(`${nom} ${args.map((a) => (Array.isArray(a) ? a.join('|') : String(a))).join(' ')}`); return c }
      Object.assign(c, {
        select: (...args: unknown[]) => { colonnes = String(args[0]); return noter('select')(...args) }, eq: noter('eq'), in: noter('in'), or: noter('or'), filter: noter('filter'), order: noter('order'),
        range: (debut: number) => {
          if (etat.leve) throw new Error('réseau coupé')
          // La réponse d'une table selon ses colonnes (`table|colonnes`), sinon celle de la table.
          const r = etat.reponses.get(`${table}|${colonnes}`) ?? etat.reponses.get(table) ?? { data: [], error: null, count: 0 }
          return Promise.resolve(debut === 0 ? r : { data: [], error: null, count: r.count })
        },
      })
      return c
    },
  },
}))

const { chercherLesBordereauxDeposes } = await import('./bordereauxDeposesLecture')
const { chercherLesNumerosDeSecuriteSocialeDeposes } = await import('./numerosDeSecuriteSocialeDeposesLecture')
const { PREFILTRE_DES_NUMEROS_DE_SECURITE_SOCIALE } = await import('./numerosDeSecuriteSocialeDeposes')

const TEXTE_FICTIF = 'Bordereau de Teletransmission\nLot 7\n001 PATIENT FICTIF 01/01/1970 25,00'

beforeEach(() => {
  etat.demandes = []
  etat.reponses = new Map()
  etat.leve = false
})

describe('chercherLesBordereauxDeposes', () => {
  it('trie en base, juge ici, et ne rend que des identifiants et des dates de dépôt', async () => {
    etat.reponses.set('piece_textes_ocr', {
      data: [
        { id: 't1', piece_id: 'p1', document_id: null, texte: TEXTE_FICTIF },
        { id: 't2', piece_id: 'p2', document_id: null, texte: 'Bordereau de remise de chèques' },
        { id: 't3', piece_id: null, document_id: 'd1', texte: TEXTE_FICTIF },
      ],
      error: null, count: 3,
    })
    etat.reponses.set('pieces', { data: [{ id: 'p1', created_at: '2026-02-01T09:00:00Z' }], error: null, count: 1 })
    etat.reponses.set('documents_divers', { data: [{ id: 'd1', created_at: '2026-01-05T09:00:00Z' }], error: null, count: 1 })
    // Ce que la recherche n'examine pas : les pièces et les documents du dossier sans texte lu (ici p3 et d9).
    etat.reponses.set('pieces|id', { data: [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }], error: null, count: 3 })
    etat.reponses.set('documents_divers|id', { data: [{ id: 'd1' }, { id: 'd9' }], error: null, count: 2 })
    etat.reponses.set('piece_textes_ocr|id, piece_id, document_id', {
      data: [{ id: 't1', piece_id: 'p1', document_id: null }, { id: 't2', piece_id: 'p2', document_id: null }, { id: 't3', piece_id: null, document_id: 'd1' }],
      error: null, count: 3,
    })
    const r = await chercherLesBordereauxDeposes('dos')
    expect(r).toEqual({
      etat: 'trouves', dossierId: 'dos',
      bordereaux: [
        { type: 'document', id: 'd1', deposeLe: '2026-01-05T09:00:00Z' },
        { type: 'piece', id: 'p1', deposeLe: '2026-02-01T09:00:00Z' },
      ],
      sansTexte: { pieces: 1, documents: 1 },
    })
    expect(JSON.stringify(r)).not.toMatch(/PATIENT|Bordereau/)
    expect(etat.demandes).toContain('or texte.ilike.*bordereau*,texte.ilike.*naissance*')
    expect(etat.demandes).toContain('eq dossier_id dos')
    expect(etat.demandes).toContain('in id p1')
    expect(etat.demandes).toContain('in id d1')
  })

  it('une lecture des textes partielle ne dit rien, ni la date d’aucune pièce', async () => {
    etat.reponses.set('piece_textes_ocr', { data: [{ id: 't1', piece_id: 'p1', document_id: null, texte: TEXTE_FICTIF }], error: null, count: 2 })
    const r = await chercherLesBordereauxDeposes('dos')
    expect(r.etat).toBe('incomplete')
    expect(etat.demandes).not.toContain('from pieces')
  })

  it('une date de dépôt illisible rend la recherche incomplète', async () => {
    etat.reponses.set('piece_textes_ocr', { data: [{ id: 't1', piece_id: 'p1', document_id: null, texte: TEXTE_FICTIF }], error: null, count: 1 })
    etat.reponses.set('pieces', { data: [], error: { message: 'refusée' }, count: null })
    expect((await chercherLesBordereauxDeposes('dos')).etat).toBe('incomplete')
  })

  it('aucun candidat : aucune date lue, et « aucun » d’une lecture entière', async () => {
    etat.reponses.set('piece_textes_ocr', { data: [], error: null, count: 0 })
    expect(await chercherLesBordereauxDeposes('dos')).toEqual({ etat: 'trouves', dossierId: 'dos', bordereaux: [], sansTexte: { pieces: 0, documents: 0 } })
    expect(etat.demandes.filter((d) => d.startsWith('select id, created_at'))).toEqual([])
  })

  it('les pièces du dossier lues en partie : rien ne se conclut, pas même « aucun »', async () => {
    etat.reponses.set('piece_textes_ocr', { data: [], error: null, count: 0 })
    etat.reponses.set('pieces|id', { data: [{ id: 'p1' }], error: null, count: 2 })
    const r = await chercherLesBordereauxDeposes('dos')
    expect(r.etat).toBe('incomplete')
    expect(r.etat === 'incomplete' && r.motif).toMatch(/^les pièces du dossier/)
  })

  it('ne rejette jamais', async () => {
    etat.leve = true
    expect((await chercherLesBordereauxDeposes('dos')).etat).toBe('incomplete')
  })
})

// PATIENT-DOC-Q1 (A) : la même lecture, triée en base par l'expression des numéros (`match`), jugée par la règle du refus.
describe('chercherLesNumerosDeSecuriteSocialeDeposes', () => {
  it('trie par l’expression, juge ici, et ne rend ni le numéro ni le texte', async () => {
    etat.reponses.set('piece_textes_ocr', {
      data: [
        { id: 't1', piece_id: 'p1', document_id: null, texte: 'FEUILLE FICTIVE\nN° 1 21 12 77 131 232 50' },
        { id: 't2', piece_id: 'p2', document_id: null, texte: 'IBAN FR76 3000 6000 0112 3456 7890 189' },
      ],
      error: null, count: 2,
    })
    etat.reponses.set('pieces', { data: [{ id: 'p1', created_at: '2026-02-01T09:00:00Z' }], error: null, count: 1 })
    const r = await chercherLesNumerosDeSecuriteSocialeDeposes('dos')
    expect(r).toEqual({
      etat: 'trouves', dossierId: 'dos', depots: [{ type: 'piece', id: 'p1', deposeLe: '2026-02-01T09:00:00Z' }],
      sansTexte: { pieces: 0, documents: 0 },
    })
    expect(JSON.stringify(r)).not.toMatch(/FEUILLE|131|IBAN/)
    expect(etat.demandes).toContain(`filter texte match ${PREFILTRE_DES_NUMEROS_DE_SECURITE_SOCIALE}`)
    expect(etat.demandes.some((d) => d.startsWith('or '))).toBe(false)
    expect(etat.demandes).toContain('in id p1')
  })

  it('une lecture des textes partielle ne conclut rien, et ne rejette jamais', async () => {
    etat.reponses.set('piece_textes_ocr', { data: [], error: null, count: 3 })
    expect((await chercherLesNumerosDeSecuriteSocialeDeposes('dos')).etat).toBe('incomplete')
    etat.leve = true
    expect((await chercherLesNumerosDeSecuriteSocialeDeposes('dos')).etat).toBe('incomplete')
  })
})
