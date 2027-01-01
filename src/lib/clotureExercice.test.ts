import { beforeEach, describe, expect, it, vi } from 'vitest'
import { filtrer, predicatEq, predicatNot, type Ligne, type Predicat } from '../test/filtresPostgrest'

// Client Supabase simulé (même motif que controlesReleves.test.ts) : ce module couple une écriture
// de marque (exercices_clotures) à une lecture paginée de `pieces` puis une suppression en masse sur
// `piece_textes_ocr` — trois tables, donc un faux client par table plutôt qu'un faux générique.
const etat = {
  appels: [] as { methode: string; table: string; args?: unknown[] }[],
  clotureExistante: false,
  erreurSelectCloture: null as { message: string } | null,
  erreurInsert: null as { message: string } | null,
  piecesSensibles: [] as { id: string }[],
  // undefined : le compte annoncé vaut la longueur réelle (lecture complète).
  // null : aucun compte annoncé — force une lecture INCOMPLÈTE (tranche courte, pas de count).
  compteAnnonce: undefined as number | null | undefined,
  erreurDelete: null as { message: string } | null,
  textesRetires: null as string[] | null,
  sansCompte: false,
  // Filet du 01/01/2027 : non nuls, les faux APPLIQUENT les filtres de la requête à ces lignes (le type, le statut, le dossier,
  // les bornes de l'exercice, l'année), au lieu de rendre la même réponse quoi qu'elle demande.
  lignesClotures: null as Ligne[] | null,
  lignesPieces: null as Ligne[] | null,
}

// `.gte` et `.lte` sur une date civile : comparées comme des chaînes ; une valeur nulle échoue aux deux, comme en SQL.
const predicatGte = (colonne: string, valeur: string): Predicat => (ligne) =>
  typeof ligne[colonne] === 'string' && (ligne[colonne] as string) >= valeur
const predicatLte = (colonne: string, valeur: string): Predicat => (ligne) =>
  typeof ligne[colonne] === 'string' && (ligne[colonne] as string) <= valeur

vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      if (table === 'exercices_clotures') {
        return {
          select: () => {
            const chaine: Record<string, unknown> = {}
            const predicats: Predicat[] = []
            Object.assign(chaine, {
              eq: (colonne: string, valeur: unknown) => { predicats.push(predicatEq(colonne, valeur)); return chaine },
              maybeSingle: () => Promise.resolve(
                etat.lignesClotures !== null
                  ? (() => {
                      // Comme PostgREST : plus d'une ligne est une erreur, jamais la première au hasard.
                      const lues = filtrer(etat.lignesClotures, predicats)
                      return lues.length > 1
                        ? { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned' } }
                        : { data: lues[0] ?? null, error: null }
                    })()
                  : etat.erreurSelectCloture
                  ? { data: null, error: etat.erreurSelectCloture }
                  : { data: etat.clotureExistante ? { id: 'existing' } : null, error: null },
              ),
            })
            return chaine
          },
          insert: (ligne: Record<string, unknown>) => {
            etat.appels.push({ methode: 'insert', table, args: [ligne] })
            return Promise.resolve({ error: etat.erreurInsert })
          },
        }
      }
      if (table === 'pieces') {
        return {
          select: () => {
            const chaine: Record<string, unknown> = {}
            const predicats: Predicat[] = []
            let tranche: [number, number] | null = null
            Object.assign(chaine, {
              eq: (colonne: string, valeur: unknown) => { predicats.push(predicatEq(colonne, valeur)); return chaine },
              not: (colonne: string, operateur: string, valeur: unknown) => {
                predicats.push(predicatNot(colonne, operateur, valeur)); return chaine
              },
              gte: (colonne: string, valeur: string) => { predicats.push(predicatGte(colonne, valeur)); return chaine },
              lte: (colonne: string, valeur: string) => { predicats.push(predicatLte(colonne, valeur)); return chaine },
              order: () => chaine,
              range: (debut: number, fin: number) => { tranche = [debut, fin]; return chaine },
              then: (suite: (r: unknown) => unknown) => Promise.resolve(
                etat.lignesPieces !== null
                  ? (() => {
                      const lues = filtrer(etat.lignesPieces, predicats)
                        .sort((a, b) => String(a.id).localeCompare(String(b.id)))
                      const [debut, fin] = tranche ?? [0, lues.length - 1]
                      return { data: lues.slice(debut, fin + 1).map((p) => ({ id: p.id })), error: null, count: lues.length }
                    })()
                  : etat.compteAnnonce === null
                  ? { data: etat.piecesSensibles, error: null, count: null }
                  : { data: etat.piecesSensibles, error: null, count: etat.compteAnnonce ?? etat.piecesSensibles.length },
              ).then(suite),
            })
            return chaine
          },
        }
      }
      if (table === 'piece_textes_ocr') {
        return {
          delete: (options?: { count?: string }) => ({
            in: (colonne: string, valeurs: string[]) => {
              etat.appels.push({ methode: 'delete', table, args: [colonne, valeurs] })
              // Le compte des lignes retirées que la base rend, s'il est demandé : par défaut, un texte par pièce lue.
              return Promise.resolve(etat.erreurDelete
                ? { error: etat.erreurDelete, count: null }
                : { error: null, count: options?.count === 'exact' && !etat.sansCompte ? (etat.textesRetires ?? valeurs).length : null })
            },
          }),
        }
      }
      throw new Error(`table non simulée dans ce test : ${table}`)
    },
  },
}))

const { cloturerExercice, estExerciceCloture } = await import('./clotureExercice')

beforeEach(() => {
  etat.appels = []
  etat.clotureExistante = false
  etat.erreurSelectCloture = null
  etat.erreurInsert = null
  etat.piecesSensibles = []
  etat.compteAnnonce = undefined
  etat.erreurDelete = null
  etat.textesRetires = null
  etat.sansCompte = false
  etat.lignesClotures = null
  etat.lignesPieces = null
})

describe('estExerciceCloture', () => {
  it('rend faux quand rien n\'a été clôturé', async () => {
    expect(await estExerciceCloture('d1', 2025)).toBe(false)
  })

  it('rend vrai quand une clôture existe déjà', async () => {
    etat.clotureExistante = true
    expect(await estExerciceCloture('d1', 2025)).toBe(true)
  })

  it('lève plutôt que de confondre un refus et une absence', async () => {
    etat.erreurSelectCloture = { message: 'permission denied' }
    await expect(estExerciceCloture('d1', 2025)).rejects.toThrow('permission denied')
  })
})

describe('cloturerExercice', () => {
  it('enregistre la clôture puis purge les pièces sensibles de l\'exercice', async () => {
    etat.piecesSensibles = [{ id: 'p1' }, { id: 'p2' }]
    const resultat = await cloturerExercice('d1', 2025)
    expect(resultat).toEqual({ dejaCloture: false, piecesPurgees: 2 })
    expect(etat.appels[0]).toMatchObject({ methode: 'insert', table: 'exercices_clotures', args: [{ dossier_id: 'd1', annee: 2025 }] })
    expect(etat.appels[1]).toMatchObject({ methode: 'delete', table: 'piece_textes_ocr' })
    expect(etat.appels[1].args?.[1]).toEqual(['p1', 'p2'])
  })

  it('n\'insère pas une seconde clôture, mais purge quand même les pièces validées depuis', async () => {
    etat.clotureExistante = true
    etat.piecesSensibles = [{ id: 'p3' }]
    const resultat = await cloturerExercice('d1', 2025)
    expect(resultat).toEqual({ dejaCloture: true, piecesPurgees: 1 })
    expect(etat.appels.some((a) => a.methode === 'insert')).toBe(false)
  })

  // nl-6#2 : le message compte les TEXTES retirés, jamais les pièces lues — une clôture rejouée ne dit pas avoir effacé un texte déjà
  // purgé, ni celui d'une pièce saisie à la main qui n'en a jamais eu.
  it('compte les pièces dont un texte est retiré, pas celles lues', async () => {
    etat.clotureExistante = true
    etat.piecesSensibles = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }]
    etat.textesRetires = ['p3']
    expect(await cloturerExercice('d1', 2025)).toEqual({ dejaCloture: true, piecesPurgees: 1 })
    etat.textesRetires = []
    expect((await cloturerExercice('d1', 2025)).piecesPurgees).toBe(0)
    // Un compte non rendu se dit tel, jamais zéro.
    etat.sansCompte = true
    expect((await cloturerExercice('d1', 2025)).piecesPurgees).toBeNull()
  })

  it('ne supprime rien quand aucune pièce sensible n\'existe pour cet exercice', async () => {
    const resultat = await cloturerExercice('d1', 2025)
    expect(resultat.piecesPurgees).toBe(0)
    expect(etat.appels.some((a) => a.methode === 'delete')).toBe(false)
  })

  it('refuse de purger sur une lecture incomplète des pièces, plutôt que d\'en oublier', async () => {
    etat.piecesSensibles = [{ id: 'p1' }]
    etat.compteAnnonce = null
    await expect(cloturerExercice('d1', 2025)).rejects.toThrow('incomplète')
    expect(etat.appels.some((a) => a.methode === 'delete')).toBe(false)
  })

  it('propage l\'erreur d\'insertion de la clôture, sans purger', async () => {
    etat.erreurInsert = { message: 'permission denied' }
    await expect(cloturerExercice('d1', 2025)).rejects.toThrow('permission denied')
    expect(etat.appels.some((a) => a.methode === 'delete')).toBe(false)
  })

  it('signale un échec de la purge même si la clôture, elle, a réussi', async () => {
    etat.piecesSensibles = [{ id: 'p1' }]
    etat.erreurDelete = { message: 'permission denied' }
    await expect(cloturerExercice('d1', 2025)).rejects.toThrow('permission denied')
    expect(etat.appels.some((a) => a.methode === 'insert')).toBe(true)
  })
})

// Filet du 01/01/2027 (filet-exercices#1 et #2) : la purge retire des textes lus, sans retour. Un filtre perdu de la lecture des
// pièces purgerait au-delà des pièces de vente validées de CET exercice et de CE dossier ; un filtre perdu de la marque ferait
// croire clôturée une année qui ne l'est pas. Les faux appliquent ici les filtres : retirer l'un d'eux vire le test au rouge.
describe('Filet du 01/01/2027 — les filtres de la clôture appliqués', () => {
  it('ne purge que les pièces de vente validées, datées dans l\'exercice, du dossier clôturé', async () => {
    etat.lignesClotures = []
    etat.lignesPieces = [
      { id: 'p1', dossier_id: 'd1', type_piece: 'vente', statut: 'validee', date_piece: '2025-06-01' },
      { id: 'p2', dossier_id: 'd1', type_piece: 'achat', statut: 'validee', date_piece: '2025-06-01' },
      { id: 'p3', dossier_id: 'd1', type_piece: 'vente', statut: 'a_valider', date_piece: '2025-06-01' },
      { id: 'p4', dossier_id: 'd1', type_piece: 'vente', statut: 'validee', date_piece: '2026-01-05' },
      { id: 'p5', dossier_id: 'd1', type_piece: 'vente', statut: 'validee', date_piece: '2024-12-31' },
      { id: 'p6', dossier_id: 'd2', type_piece: 'vente', statut: 'validee', date_piece: '2025-06-01' },
      { id: 'p7', dossier_id: 'd1', type_piece: 'vente', statut: 'validee', date_piece: null },
      // Les deux bornes de l'exercice sont dedans.
      { id: 'p8', dossier_id: 'd1', type_piece: 'vente', statut: 'validee', date_piece: '2025-01-01' },
      { id: 'p9', dossier_id: 'd1', type_piece: 'vente', statut: 'validee', date_piece: '2025-12-31' },
    ]
    const resultat = await cloturerExercice('d1', 2025)
    const retraits = etat.appels.filter((a) => a.methode === 'delete')
    expect(retraits).toHaveLength(1)
    expect(retraits[0].args).toEqual(['piece_id', ['p1', 'p8', 'p9']])
    expect(resultat).toEqual({ dejaCloture: false, piecesPurgees: 3 })
  })

  it('juge la marque de l\'année et du dossier demandés, jamais celle d\'une autre année ni d\'un autre dossier', async () => {
    etat.lignesClotures = [{ id: 'c1', dossier_id: 'd1', annee: 2025 }, { id: 'c2', dossier_id: 'd2', annee: 2026 }]
    etat.lignesPieces = []
    expect(await estExerciceCloture('d1', 2026)).toBe(false)
    expect(await estExerciceCloture('d1', 2025)).toBe(true)
    expect(await estExerciceCloture('d2', 2025)).toBe(false)
    expect(await cloturerExercice('d1', 2026)).toEqual({ dejaCloture: false, piecesPurgees: 0 })
    expect(etat.appels.filter((a) => a.methode === 'insert').map((a) => a.args)).toEqual([[{ dossier_id: 'd1', annee: 2026 }]])
    // Deux années déjà clôturées ne refusent pas la clôture de la troisième.
    etat.appels = []
    etat.lignesClotures = [...etat.lignesClotures, { id: 'c3', dossier_id: 'd1', annee: 2024 }]
    expect(await cloturerExercice('d1', 2026)).toEqual({ dejaCloture: false, piecesPurgees: 0 })
    expect(etat.appels.filter((a) => a.methode === 'insert')).toHaveLength(1)
  })
})
