import { describe, expect, it } from 'vitest'
import { entierTire, tirage } from '../test/encaissementsBatterie'
import { montantsDuDocument } from './factureCii'
import { montantsLigneALigne, montantsNetsDuDocument, type LigneNette } from './montantsNetsDuDocument'
import { centimesDeLaLigneRemisee } from './remiseParLigne'

// LES MONTANTS D'UN DOCUMENT, NETS DES REMISES DE SES LIGNES (RL5). Sans remise, la réponse de `montantsDuDocument` elle-même ;
// le chemin ligne à ligne des documents remisés, confronté à elle sur des lignes sans remise tirées d'une graine fixe, puis le
// calcul d'un document remisé sur des cas nommés. Données FICTIVES.

const TAUX = [20, 10, 5.5, 2.1, 0] as const

function lignesTirees(suivant: () => number, avoir: boolean): LigneNette[] {
  const n = 1 + entierTire(suivant, 6)
  return Array.from({ length: n }, (_, i) => {
    const quantite = (1 + entierTire(suivant, 400)) / (entierTire(suivant, 2) === 0 ? 1 : 100)
    // Une ligne sur six est une réduction (un prix négatif), comme hier.
    const signe = entierTire(suivant, 6) === 0 ? -1 : 1
    return {
      ordre: entierTire(suivant, 10),
      designation: `Ligne ${i + 1}`,
      quantite: avoir ? -quantite : quantite,
      prix_unitaire_ht: (signe * (1 + entierTire(suivant, 1_000_000))) / 10_000,
      taux_tva: TAUX[entierTire(suivant, TAUX.length)],
    }
  })
}

describe('sans remise, le calcul d’hier', () => {
  it('le chemin ligne à ligne rend, par taux et en total, ce que rend `montantsDuDocument` (3 000 documents tirés)', () => {
    const suivant = tirage(20261209)
    let confrontes = 0
    for (let k = 0; k < 3000; k++) {
      const type = entierTire(suivant, 3) === 0 ? 'avoir' : 'facture'
      const lignes = lignesTirees(suivant, type === 'avoir')
      const attendu = montantsDuDocument({ type }, [...lignes], null)
      const parTaux = new Map<number, { base: number; tva: number }>()
      for (const g of attendu.groupes) {
        const x = parTaux.get(g.taux) ?? { base: 0, tva: 0 }
        parTaux.set(g.taux, { base: x.base + g.baseCentimes, tva: x.tva + g.tvaCentimes })
      }
      const obtenu = montantsLigneALigne({ type }, lignes)
      expect(obtenu.groupes.map((g) => [g.taux, g.baseCentimes, g.tvaCentimes]))
        .toEqual([...parTaux.entries()].sort((a, b) => b[0] - a[0]).map(([t, v]) => [t, v.base, v.tva]))
      expect([obtenu.htCentimes, obtenu.tvaCentimes, obtenu.ttcCentimes]).toEqual([attendu.htCentimes, attendu.tvaCentimes, attendu.ttcCentimes])
      confrontes++
    }
    expect(confrontes).toBe(3000)
  })

  it('un document sans remise passe par `montantsDuDocument` lui-même ; une remise nulle n’en est pas une', () => {
    const lignes: LigneNette[] = [
      { ordre: 1, designation: 'A', quantite: 2, prix_unitaire_ht: 10.005, taux_tva: 20, remise_centimes: null },
      { ordre: 2, designation: 'B', quantite: 1, prix_unitaire_ht: 3, taux_tva: 5.5 },
    ]
    const hier = montantsDuDocument({ type: 'facture' }, [...lignes], null)
    expect(montantsNetsDuDocument({ type: 'facture' }, lignes)).toEqual({
      groupes: hier.groupes.map((g) => ({ taux: g.taux, baseCentimes: g.baseCentimes, tvaCentimes: g.tvaCentimes })),
      htCentimes: hier.htCentimes, tvaCentimes: hier.tvaCentimes, ttcCentimes: hier.ttcCentimes,
    })
  })
})

describe('un document remisé se compte net, ligne à ligne, comme la base', () => {
  it('la remise retranchée du HT de sa ligne, la TVA refaite sur le net ; les autres lignes intactes', () => {
    const lignes: LigneNette[] = [
      { ordre: 1, designation: 'Séance', quantite: 3, prix_unitaire_ht: 60, taux_tva: 20, remise_centimes: 1500 },
      { ordre: 2, designation: 'Livre', quantite: 1, prix_unitaire_ht: 19.99, taux_tva: 5.5 },
    ]
    // 180,00 − 15,00 = 165,00 € HT ; TVA 33,00 € ; le livre : 19,99 € HT, TVA 1,10 €.
    expect(montantsNetsDuDocument({ type: 'facture' }, lignes)).toEqual({
      groupes: [{ taux: 20, baseCentimes: 16_500, tvaCentimes: 3_300 }, { taux: 5.5, baseCentimes: 1_999, tvaCentimes: 110 }],
      htCentimes: 18_499, tvaCentimes: 3_410, ttcCentimes: 21_909,
    })
  })

  it('l’avoir remisé se compte dans son sens, en positif, comme la jumelle de la base', () => {
    const lignes: LigneNette[] = [{ ordre: 1, designation: 'Séance', quantite: -2, prix_unitaire_ht: 60, taux_tva: 20, remise_centimes: 1000 }]
    const c = centimesDeLaLigneRemisee(-2, 60, 20, true, 1000)
    expect(c).toEqual({ ht: 11_000, tva: 2_200 })
    expect(montantsNetsDuDocument({ type: 'avoir' }, lignes))
      .toEqual({ groupes: [{ taux: 20, baseCentimes: 11_000, tvaCentimes: 2_200 }], htCentimes: 11_000, tvaCentimes: 2_200, ttcCentimes: 13_200 })
  })
})
