import { beforeEach, describe, expect, it, vi } from 'vitest'

// LE RETRAIT QUI SUIT UNE SUPPRESSION COUPÉE (12/12/2026) : ne part que d'une liste relue en entier sans la pièce, ne vise que les
// chemins du dossier qu'aucune autre ligne ne désigne, et passe par le point unique du stockage, qui dit ce qu'il a retiré.
const faux = vi.hoisted(() => ({
  designes: new Set<string>(),
  comptes: [] as string[][],
  retraits: [] as { chemins: string[]; racine: string }[],
  rendus: null as string[] | null,
}))

vi.mock('./fichierEncoreDesigneLecture', () => ({
  fichiersQuiPeuventPartir: async (_dossier: string, chemins: readonly string[]) => {
    faux.comptes.push([...chemins])
    return chemins.filter((c) => !faux.designes.has(c))
  },
}))
vi.mock('./stockage', () => ({
  retirerEtVerifier: async (_seau: string, chemins: string[], _contexte: string, racine: string) => {
    faux.retraits.push({ chemins, racine })
    const rendus = faux.rendus ?? chemins
    return { retires: chemins.filter((c) => rendus.includes(c)), restes: chemins.filter((c) => !rendus.includes(c)) }
  },
}))

const { trancherLaSuppressionCoupee, trancherLaSuppressionCoupeeDUnDocument } = await import('./suppressionCoupeeRetrait')

const D = 'd1'
const piece = { id: 'p1', storage_path: `${D}/x.xml`, lisible_path: `${D}/x.pdf` }

beforeEach(() => {
  faux.designes = new Set()
  faux.comptes = []
  faux.retraits = []
  faux.rendus = null
})

describe('trancherLaSuppressionCoupee', () => {
  it('pièce encore là dans une liste entière : rien ne se compte ni ne se retire', async () => {
    const t = await trancherLaSuppressionCoupee(piece, D, { complete: true, ids: ['p1'] }, 'test')
    expect(t).toEqual({ issue: 'restee', fichiers: null })
    expect(faux.comptes).toEqual([])
    expect(faux.retraits).toEqual([])
  })

  it('liste partielle, ou relecture échouée : rien ne se retire, même la pièce absente', async () => {
    expect(await trancherLaSuppressionCoupee(piece, D, { complete: false, ids: [] }, 'test')).toEqual({ issue: 'inconnue', fichiers: null })
    expect(await trancherLaSuppressionCoupee(piece, D, null, 'test')).toEqual({ issue: 'inconnue', fichiers: null })
    expect(faux.retraits).toEqual([])
  })

  it('absente d’une liste entière : ses deux fichiers, sous la racine du dossier', async () => {
    const t = await trancherLaSuppressionCoupee(piece, D, { complete: true, ids: [] }, 'test')
    expect(faux.retraits).toEqual([{ chemins: [`${D}/x.xml`, `${D}/x.pdf`], racine: D }])
    expect(t).toEqual({ issue: 'supprimee', fichiers: { total: 2, retires: 2, encoreDesignes: 0, horsDuDossier: 0 } })
  })

  it('jamais un fichier qu’une autre ligne désigne', async () => {
    faux.designes = new Set([`${D}/x.xml`])
    const t = await trancherLaSuppressionCoupee(piece, D, { complete: true, ids: [] }, 'test')
    expect(faux.retraits).toEqual([{ chemins: [`${D}/x.pdf`], racine: D }])
    expect(t.fichiers).toEqual({ total: 2, retires: 1, encoreDesignes: 1, horsDuDossier: 0 })
  })

  it('jamais un chemin hors du dossier : ni compté, ni demandé au stockage', async () => {
    const t = await trancherLaSuppressionCoupee({ id: 'p1', storage_path: 'autre/x.pdf', lisible_path: null }, D, { complete: true, ids: [] }, 'test')
    expect(faux.comptes).toEqual([[]])
    expect(faux.retraits).toEqual([])
    expect(t.fichiers).toEqual({ total: 1, retires: 0, encoreDesignes: 0, horsDuDossier: 1 })
  })

  it('ce que le stockage ne rend pas retiré reste compté', async () => {
    faux.rendus = [`${D}/x.pdf`]
    const t = await trancherLaSuppressionCoupee(piece, D, { complete: true, ids: [] }, 'test')
    expect(t.fichiers).toEqual({ total: 2, retires: 1, encoreDesignes: 0, horsDuDossier: 0 })
  })
})

describe('trancherLaSuppressionCoupeeDUnDocument', () => {
  const doc = { id: 'doc1', storage_path: `${D}/releve.pdf` }
  it('absent d’une liste entière : son fichier, sous la racine du dossier, s’il n’est plus désigné', async () => {
    const t = await trancherLaSuppressionCoupeeDUnDocument(doc, D, { complete: true, ids: ['doc2'] }, 'test')
    expect(faux.comptes).toEqual([[`${D}/releve.pdf`]])
    expect(faux.retraits).toEqual([{ chemins: [`${D}/releve.pdf`], racine: D }])
    expect(t).toEqual({ issue: 'supprimee', fichiers: { total: 1, retires: 1, encoreDesignes: 0, horsDuDossier: 0 } })
  })
  it('désigné encore (une pièce née de « C’est une facture ») : rien ne part', async () => {
    faux.designes = new Set([`${D}/releve.pdf`])
    const t = await trancherLaSuppressionCoupeeDUnDocument(doc, D, { complete: true, ids: [] }, 'test')
    expect(faux.retraits).toEqual([])
    expect(t.fichiers).toEqual({ total: 1, retires: 0, encoreDesignes: 1, horsDuDossier: 0 })
  })
  it('présent, ou liste partielle : rien ne se compte ni ne se retire', async () => {
    expect(await trancherLaSuppressionCoupeeDUnDocument(doc, D, { complete: true, ids: ['doc1'] }, 'test')).toEqual({ issue: 'restee', fichiers: null })
    expect(await trancherLaSuppressionCoupeeDUnDocument(doc, D, { complete: false, ids: [] }, 'test')).toEqual({ issue: 'inconnue', fichiers: null })
    expect(faux.comptes).toEqual([])
    expect(faux.retraits).toEqual([])
  })
})
