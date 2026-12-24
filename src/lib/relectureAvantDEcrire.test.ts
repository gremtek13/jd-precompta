import { describe, expect, it } from 'vitest'
import { recouvrements } from './importReleve'
import {
  ECHEANCES_CHANGEES_DEPUIS_LA_LECTURE, ECRITURES_DE_LA_PIECE_CHANGEES, PIECES_PAR_PAQUET, RELEVE_CHANGE_DEPUIS_L_APERCU, enPaquets, memesEcheances, memesLignes, phraseDeLaRelectureIncomplete,
  phraseDesPiecesEcritesDepuisLaLecture, piecesEcritesDepuisLaLecture,
} from './relectureAvantDEcrire'

// Les courses du 24/12/2026 (lib/relectureAvantDEcrire.ts) : ce que l'écran relit juste avant d'écrire, et ce qu'il en dit.
describe('memesLignes', () => {
  it('les mêmes identifiants, dans un autre ordre : la lecture tient', () => {
    expect(memesLignes([{ id: 'a' }, { id: 'b' }], [{ id: 'b' }, { id: 'a' }])).toBe(true)
    expect(memesLignes([], [])).toBe(true)
  })
  it('une ligne ajoutée depuis — le même relevé importé d’un autre onglet — : la lecture ne tient plus', () => {
    expect(memesLignes([{ id: 'a' }], [{ id: 'a' }, { id: 'b' }])).toBe(false)
    expect(memesLignes([], [{ id: 'b' }])).toBe(false)
  })
  it('une ligne retirée, ou remplacée par une autre (autant de lignes, pas les mêmes) : la lecture ne tient plus', () => {
    expect(memesLignes([{ id: 'a' }, { id: 'b' }], [{ id: 'a' }])).toBe(false)
    expect(memesLignes([{ id: 'a' }, { id: 'b' }], [{ id: 'a' }, { id: 'c' }])).toBe(false)
  })
})

describe('piecesEcritesDepuisLaLecture', () => {
  it('nomme les seules pièces à écrire qu’une ligne relue désigne', () => {
    expect(piecesEcritesDepuisLaLecture([{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }],
      [{ piece_id: 'p2' }, { piece_id: 'p2' }, { piece_id: 'autre' }, { piece_id: null }])).toEqual(['p2'])
  })
  it('rien de relu sous elles : rien à dire, la génération écrit', () => {
    expect(piecesEcritesDepuisLaLecture([{ id: 'p1' }], [{ piece_id: 'autre' }, { piece_id: null }])).toEqual([])
    expect(piecesEcritesDepuisLaLecture([], [{ piece_id: 'p1' }])).toEqual([])
  })
})

describe('les phrases', () => {
  it('accorde le nombre des pièces écrites depuis la lecture, et dit que rien n’est écrit', () => {
    expect(phraseDesPiecesEcritesDepuisLaLecture(1)).toMatch(/^1 pièce que la génération allait écrire a reçu son écriture depuis la lecture/)
    expect(phraseDesPiecesEcritesDepuisLaLecture(3)).toMatch(/^3 pièces que la génération allait écrire ont reçu leur écriture depuis/)
    expect(phraseDesPiecesEcritesDepuisLaLecture(2)).toContain('Rien n’est écrit, pour n’écrire aucune pièce deux fois')
  })
  it('dit le motif d’une relecture partielle, pour chacun des trois gestes, et qu’il n’a rien écrit', () => {
    const motif = 'lecture interrompue après 0 ligne : la base n’a pas rendu la suite de la liste, code 42501'
    expect(phraseDeLaRelectureIncomplete('generer', motif)).toContain(`(${motif}) : rien n’est écrit`)
    expect(phraseDeLaRelectureIncomplete('regenerer', motif)).toContain(`(${motif}) : rien n’est retiré ni écrit`)
    expect(phraseDeLaRelectureIncomplete('importer', motif)).toContain(`(${motif}) : rien n’est importé`)
  })
  it('les trois refus disent ce qui n’est pas fait et le geste à relancer', () => {
    expect(ECRITURES_DE_LA_PIECE_CHANGEES).toContain('Rien n’est retiré ni écrit')
    expect(ECRITURES_DE_LA_PIECE_CHANGEES).toContain('relancez « Régénérer »')
    expect(RELEVE_CHANGE_DEPUIS_L_APERCU).toContain('Rien n’est importé, pour n’importer aucun mouvement deux fois')
  })
})

// La création d'un échéancier lu sur un avis (onglet Cotisations) : le sort de chaque échéance de l'avis se juge sur la date,
// l'organisme, le montant appelé et le marqueur des échéances lues.
describe('memesEcheances', () => {
  const e = (o: Partial<{ id: string; echeance: string; organisme: string | null; montant_appele: number; previsionnel: boolean }> = {}) =>
    ({ id: 'c1', echeance: '2026-03-05', organisme: 'urssaf', montant_appele: 420, previsionnel: false, ...o })
  it('les mêmes échéances, dans un autre ordre, un organisme absent égal à nul : la lecture tient', () => {
    expect(memesEcheances([e(), e({ id: 'c2' })], [e({ id: 'c2' }), e()])).toBe(true)
    expect(memesEcheances([e({ organisme: undefined })], [e({ organisme: null })])).toBe(true)
    expect(memesEcheances([], [])).toBe(true)
  })
  it('une échéance ajoutée, retirée, ou changée de date, d’organisme, de montant ou de marqueur : elle ne tient plus', () => {
    expect(memesEcheances([], [e()])).toBe(false)
    expect(memesEcheances([e(), e({ id: 'c2' })], [e()])).toBe(false)
    expect(memesEcheances([e()], [e({ echeance: '2026-04-05' })])).toBe(false)
    expect(memesEcheances([e()], [e({ organisme: 'carmf' })])).toBe(false)
    expect(memesEcheances([e()], [e({ montant_appele: 420.01 })])).toBe(false)
    expect(memesEcheances([e()], [e({ previsionnel: true })])).toBe(false)
  })
  it('dit ce qui n’est pas créé', () => {
    expect(ECHEANCES_CHANGEES_DEPUIS_LA_LECTURE).toContain('Rien n’est créé, pour ne compter aucune cotisation deux fois dans la 2035')
    expect(phraseDeLaRelectureIncomplete('creer-echeances', 'coupure')).toContain('(coupure) : rien n’est créé')
  })
})

// RESSERRÉE AUX PIÈCES À ÉCRIRE (24/12/2026) : la relecture de « Générer » part en paquets `.in('piece_id', …)`.
describe('enPaquets', () => {
  it('découpe dans l’ordre, le dernier paquet plus court, aucun paquet vide', () => {
    expect(enPaquets(['a', 'b', 'c', 'd', 'e'], 2)).toEqual([['a', 'b'], ['c', 'd'], ['e']])
    expect(enPaquets(['a', 'b'], 2)).toEqual([['a', 'b']])
    expect(enPaquets([], 2)).toEqual([])
  })
  it('à la taille de l’écran : cent pièces par paquet, trente pièces en un seul', () => {
    expect(PIECES_PAR_PAQUET).toBe(100)
    const ids = Array.from({ length: 201 }, (_, i) => `p-${i}`)
    expect(enPaquets(ids, PIECES_PAR_PAQUET).map((p) => p.length)).toEqual([100, 100, 1])
    expect(enPaquets(ids.slice(0, 30), PIECES_PAR_PAQUET)).toHaveLength(1)
    expect(enPaquets(ids, PIECES_PAR_PAQUET).flat()).toEqual(ids)
  })
  it('refuse une taille qui ne découpe rien', () => {
    for (const taille of [0, -1, 1.5, Number.NaN]) expect(() => enPaquets(['a'], taille)).toThrow(/Taille de paquet invalide/)
  })
})

// POURQUOI LA RELECTURE DE L'IMPORT NE SE RESSERRE PAS À LA PÉRIODE DU FICHIER (24/12/2026) : le recouvrement se juge sur toute
// l'étendue de chaque relevé déjà importé du compte, pas sur ses seuls mouvements datés dans la période du fichier. Un relevé
// importé d'un autre onglet, dont aucun mouvement ne tombe dans la période, recouvre pourtant le fichier : une relecture bornée
// à cette période ne le verrait pas, et l'import partirait sans la question du mois en double.
describe('le recouvrement voit un relevé dont aucun mouvement ne tombe dans la période du fichier', () => {
  it('le trimestre importé ailleurs, mouvements au 2 janvier et au 30 mars, recouvre un fichier de février', () => {
    const trimestre = [
      { date: '2025-01-02', source_fichier: 'trimestre.csv' },
      { date: '2025-03-30', source_fichier: 'trimestre.csv' },
    ]
    const fevrier = ['2025-02-03', '2025-02-27']
    expect(trimestre.filter((l) => l.date >= '2025-02-03' && l.date <= '2025-02-27')).toEqual([])
    expect(recouvrements(fevrier, trimestre)).toEqual([{ source: 'trimestre.csv', du: '2025-01-02', au: '2025-03-30', mouvements: 2 }])
  })
})
