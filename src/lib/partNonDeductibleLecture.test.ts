import { afterEach, describe, expect, it, vi } from 'vitest'
import { lireLaPartDeLaPieceSelon } from './partNonDeductibleLecture'
import { COLONNES_DE_LA_PART } from './partNonDeductibleVue'

// LA LECTURE DE LA PART D'UNE PIÈCE : drapeau baissé, rien ne part ; levé, une liste nommée, la pièce seule et du dossier, et une
// colonne absente ou une lecture partielle disent « illisible », jamais « sans part ».

const faux = vi.hoisted(() => ({
  tables: [] as string[],
  colonnes: [] as string[],
  lignes: {} as Record<string, unknown[]>,
  erreur: null as unknown,
}))

vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      faux.tables.push(table)
      const chaine = {
        select: (colonnes: string) => { faux.colonnes.push(colonnes); return chaine },
        eq: () => chaine,
        order: () => chaine,
        range: () => {
          const lignes = faux.lignes[table] ?? []
          return Promise.resolve(faux.erreur ? { data: null, error: faux.erreur, count: null } : { data: lignes, error: null, count: lignes.length })
        },
      }
      return chaine
    },
  },
}))

afterEach(() => { faux.tables = []; faux.colonnes = []; faux.lignes = {}; faux.erreur = null })

const ligne = (p: Record<string, unknown> = {}) => ({
  ...Object.fromEntries(COLONNES_DE_LA_PART.map((c) => [c, null])), id: 'p1', dossier_id: 'd1', nom_fichier: 'a.pdf', type_piece: 'achat',
  statut: 'a_valider', montant_ttc: 40, ...p,
})

describe('la lecture de la part d’une pièce', () => {
  it('drapeau baissé, rien ne part', async () => {
    expect(await lireLaPartDeLaPieceSelon('d1', 'p1', false)).toEqual({ etat: 'fermee' })
    expect(faux.tables).toEqual([])
  })

  it('levé : la pièce par ses colonnes nommées, et le registre des immobilisations', async () => {
    faux.lignes = { pieces: [ligne()], immobilisations: [{ id: 'i1' }] }
    const lue = await lireLaPartDeLaPieceSelon('d1', 'p1', true)
    expect(lue).toMatchObject({ etat: 'lue', dossierId: 'd1', pieceId: 'p1', immobilisee: true })
    expect(faux.tables.sort()).toEqual(['immobilisations', 'pieces'])
    expect(faux.colonnes).toContain(COLONNES_DE_LA_PART.join(', '))
    expect(faux.colonnes.join()).not.toContain('*')
  })

  it('une colonne absente, une autre pièce, une erreur : illisible', async () => {
    const sansRaison = ligne()
    delete (sansRaison as Record<string, unknown>).part_personnelle_raison
    faux.lignes = { pieces: [sansRaison], immobilisations: [] }
    expect((await lireLaPartDeLaPieceSelon('d1', 'p1', true)).etat).toBe('illisible')
    faux.lignes = { pieces: [ligne({ dossier_id: 'd2' })], immobilisations: [] }
    expect((await lireLaPartDeLaPieceSelon('d1', 'p1', true)).etat).toBe('illisible')
    faux.lignes = { pieces: [], immobilisations: [] }
    expect((await lireLaPartDeLaPieceSelon('d1', 'p1', true)).etat).toBe('illisible')
    faux.erreur = { message: 'permission denied', code: '42501' }
    expect(await lireLaPartDeLaPieceSelon('d1', 'p1', true)).toMatchObject({ etat: 'illisible' })
  })
})
