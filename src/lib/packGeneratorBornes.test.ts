import JSZip from 'jszip'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// LE PACK FACE AUX BORNES DE SON SEAU (ligne 22.6). Un pack plus lourd que la borne des packs — le plafond du plan
// gratuit, qu'aucun pack ne dépassait déjà sans échouer — est dit AVANT tout envoi, en français, et ni l'archive ni le
// récapitulatif ne partent : un récapitulatif refusé après l'archive laisserait une archive que rien ne désigne. Un pack
// ordinaire part sous ses deux types, ceux que la migration admet.

const faux = vi.hoisted(() => ({
  depots: [] as { seau: string; chemin: string; type: string }[],
  // Les pièces validées de la période (la lecture des pièces sans date, qui passe par `is`, n'en rend aucune), et le poids
  // annoncé de chaque fichier téléchargé : un Blob d'un octet dont la taille est réécrite, pour mesurer sans rien allouer.
  pieces: [] as Record<string, unknown>[],
  poids: 0,
  telecharges: [] as string[],
  // Le refus que le stockage oppose au dépôt du récapitulatif (après celui de l'archive), et les retraits demandés au seau, avec
  // ce que sa réponse rend : `retraitRendu` faux, le stockage ne nomme rien de retiré (sa policy, ou une coupure).
  refusDuRecapitulatif: null as unknown,
  retraits: [] as string[][],
  retraitRendu: true,
}))

vi.mock('./supabase', () => {
  const chaineDe = (table: string) => {
    let sansDate = false
    const chaine: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'gte', 'lte', 'or', 'order']) chaine[m] = () => chaine
    chaine.is = () => { sansDate = true; return chaine }
    chaine.range = () => chaine
    chaine.then = (resoudre: (v: unknown) => unknown) => {
      const data = table === 'pieces' && !sansDate ? faux.pieces : []
      return Promise.resolve(resoudre({ data, error: null, count: data.length }))
    }
    return chaine
  }
  return {
    supabase: {
      from: (table: string) => chaineDe(table),
      storage: {
        from: (seau: string) => ({
          upload: (chemin: string, corps: Blob) => {
            if (chemin.endsWith('Recap.xlsx') && faux.refusDuRecapitulatif !== null) {
              return Promise.resolve({ data: null, error: faux.refusDuRecapitulatif })
            }
            faux.depots.push({ seau, chemin, type: corps.type })
            return Promise.resolve({ error: null })
          },
          remove: (chemins: string[]) => {
            faux.retraits.push(chemins)
            return Promise.resolve({ data: faux.retraitRendu ? chemins.map((name) => ({ name })) : [], error: null })
          },
          download: (chemin: string) => {
            faux.telecharges.push(chemin)
            const blob = new Blob(['x'], { type: 'application/pdf' })
            Object.defineProperty(blob, 'size', { value: faux.poids })
            return Promise.resolve({ data: blob, error: null })
          },
        }),
      },
    },
  }
})

const { generatePack } = await import('./packGenerator')

beforeEach(() => {
  faux.depots = []; faux.pieces = []; faux.poids = 0; faux.telecharges = []
  faux.refusDuRecapitulatif = null; faux.retraits = []; faux.retraitRendu = true
})
beforeEach(() => {
  // Sous node, JSZip ne sait pas lire un Blob : chaque `file(nom, blob)` préparait une promesse rejetée que personne n'attend
  // (l'archive est simulée), cent rejets non gérés qui font échouer la suite. Le contenu d'un fichier ne compte pas ici.
  const vraiFile = JSZip.prototype.file as (this: JSZip, ...a: unknown[]) => unknown
  vi.spyOn(JSZip.prototype, 'file').mockImplementation(function (this: JSZip, ...a: unknown[]) {
    return (a.length >= 2 && typeof a[1] !== 'string' ? vraiFile.call(this, a[0], 'x', a[2]) : vraiFile.call(this, ...a)) as never
  } as never)
})
afterEach(() => { vi.restoreAllMocks() })

/**
 * L'archive du pack, d'un poids annoncé : seul l'appel qui produit un `blob` (celui de generatePack) est remplacé —
 * exceljs se sert de JSZip lui aussi, pour le classeur, et doit garder le vrai.
 */
function archiveDe(taille: number) {
  const vrai = JSZip.prototype.generateAsync
  const archive = new Blob(['zip'], { type: 'application/zip' })
  Object.defineProperty(archive, 'size', { value: taille })
  vi.spyOn(JSZip.prototype, 'generateAsync').mockImplementation(function (this: JSZip, options, ...reste) {
    return options?.type === 'blob' ? Promise.resolve(archive as never) : vrai.call(this, options, ...reste)
  })
}

describe('generatePack — les bornes du seau des packs', () => {
  it('un pack ordinaire part en application/zip, son récapitulatif en classeur Excel', async () => {
    await generatePack('d1', 'Dossier fictif', '2026-01-01', '2026-03-31')
    expect(faux.depots.map((d) => [d.seau, d.type])).toEqual([
      ['packs', 'application/zip'],
      ['packs', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
    ])
  })

  it('un pack plus lourd que la borne : rien ne part, et le refus dit son poids et la borne', async () => {
    archiveDe(50 * 1024 * 1024 + 1)
    await expect(generatePack('d1', 'Dossier fictif', '2026-01-01', '2026-12-31')).rejects.toThrow(
      'Le pack n’est pas enregistré : il pèse 52 428 801 octets, au-delà des 52 428 800 octets qu’un pack peut peser — choisissez une période plus courte.',
    )
    expect(faux.depots).toEqual([])
  })

  it('à la borne, il part', async () => {
    archiveDe(50 * 1024 * 1024)
    await generatePack('d1', 'Dossier fictif', '2026-01-01', '2026-12-31')
    expect(faux.depots).toHaveLength(2)
  })

  // 300 pièces d'un Mio (une année d'un praticien) : l'archive, « stored » comme JSZip l'écrit par défaut, pèse au moins la
  // somme de ses fichiers. Hier, les 300 fichiers étaient téléchargés et gardés en mémoire, l'archive fabriquée (une seconde
  // copie), puis refusée à la borne : 600 Mio tenus pour rien, de quoi fermer l'onglet d'un téléphone avant le refus.
  const MIO = 1024 * 1024
  const pieces = (n: number) => Array.from({ length: n }, (_, i) => ({
    id: `p${String(i).padStart(3, '0')}`, dossier_id: 'd1', nom_fichier: `f${i}.pdf`, storage_path: `d1/f${i}.pdf`,
    statut: 'validee', type_piece: 'achat', date_piece: '2026-03-10', montant_ht: 1, montant_tva: 0, montant_ttc: 1,
    tiers: 'EDF', categorie_id: null, lisible_path: null,
  }))

  it('300 fichiers d’un Mio : le refus vient dès que les fichiers passent la borne, sans télécharger les autres', async () => {
    faux.pieces = pieces(300)
    faux.poids = MIO
    await expect(generatePack('d1', 'Dossier fictif', '2026-01-01', '2026-12-31')).rejects.toThrow(
      'Le pack n’est pas enregistré : ses fichiers pèsent déjà plus que les 50 Mo qu’un pack peut peser — choisissez une période plus courte.',
    )
    expect(faux.telecharges).toHaveLength(51)
    expect(faux.depots).toEqual([])
  })

  it('sous la borne, chaque fichier est téléchargé et le pack part', async () => {
    faux.pieces = pieces(50)
    faux.poids = MIO
    archiveDe(50 * MIO)
    await generatePack('d1', 'Dossier fictif', '2026-01-01', '2026-12-31')
    expect(faux.telecharges).toHaveLength(50)
    expect(faux.depots).toHaveLength(2)
  })
})

// LE RÉCAPITULATIF REFUSÉ APRÈS L'ARCHIVE (relecture adverse du 12/12/2026). L'archive est déjà au stockage quand le dépôt du
// récapitulatif échoue, et aucune ligne `packs` ne la désignera jamais : elle restait orpheline, sans un mot. La règle des
// dépôts du cabinet (lib/retraitDuDepot.ts) : retirée sur un refus RENDU par le stockage, le retrait vérifié et dit ; une
// coupure du réseau ne retire rien — le récapitulatif a pu partir — et le dit.
describe('generatePack — le récapitulatif refusé après l’archive', () => {
  it('un refus rendu retire l’archive déposée, et le dit', async () => {
    faux.refusDuRecapitulatif = { message: 'The resource already exists', status: 409, statusCode: '409' }
    await expect(generatePack('d1', 'Dossier fictif', '2026-01-01', '2026-03-31'))
      .rejects.toThrow(/Le pack n’est pas enregistré : le récapitulatif a été refusé par le stockage \(The resource already exists\)\. L’archive déposée a été retirée\./)
    expect(faux.retraits).toEqual([[faux.depots[0].chemin]])
    expect(faux.depots[0].chemin).toMatch(/^d1\/.*\.zip$/)
  })

  it('un retrait que le stockage ne rend pas se dit : l’archive reste, sans pack qui la désigne', async () => {
    faux.refusDuRecapitulatif = { message: 'new row violates row-level security policy', status: 403, statusCode: '403' }
    faux.retraitRendu = false
    await expect(generatePack('d1', 'Dossier fictif', '2026-01-01', '2026-03-31'))
      .rejects.toThrow(/L’archive déposée n’a pas pu être retirée : elle reste dans le stockage, sans pack qui la désigne\./)
  })

  it('une coupure du réseau ne retire rien, et le dit', async () => {
    faux.refusDuRecapitulatif = { name: 'StorageUnknownError', message: 'Load failed' }
    await expect(generatePack('d1', 'Dossier fictif', '2026-01-01', '2026-03-31'))
      .rejects.toThrow(/Le pack n’est pas enregistré : la connexion à internet s’est coupée avant la réponse, on ne sait pas si le récapitulatif a été déposé\. L’archive et le récapitulatif n’ont pas été retirés\./)
    expect(faux.retraits).toEqual([])
  })
})
