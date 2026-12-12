import { describe, expect, it } from 'vitest'
import { entierTire, tirage } from '../test/encaissementsBatterie'
import { TRANCHES_DU_RESTE, dateDuRang, duContrePaye, rangDuJour, type EntreesDuDu } from './duContrePaye'

// LE DÛ CONTRE LE PAYÉ, PAR PROPRIÉTÉS (relecture adverse du 12/12/2026 ; src/lib/duContrePaye.ts, conception 59, § 6). Des
// comptes TIRÉS d'une graine fixe, aucun dossier réel : deux régimes, trois caisses, la part complémentaire, des forfaits, des
// régularisations, des paiements sans organisme, des journées précoces (payées à part), des fenêtres de toutes tailles. Ce qui
// doit tenir sur chacun : le reste est le facturé moins l'imputé, jamais négatif ni plus grand que le facturé ; les tranches
// font le reste ; sur la fenêtre du compte entier, rien du payé ne se perd (imputé + sans lot en face + à part = payé des
// journées) ; et l'ordre des quatre listes reçues ne change RIEN au résultat.

type Total = EntreesDuDu['facture']['totaux']['lignes'][number]
type Paiement = EntreesDuDu['paye']['paiements']['lignes'][number]

const DEBUT = '2026-01-05'
const FIN = '2026-06-30'
const RANG_DU_DEBUT = rangDuJour(DEBUT) as number
const jour = (n: number) => dateDuRang(RANG_DU_DEBUT + n)
const JOURS = 177 // du 5 janvier au 30 juin compris

function melange<T>(t: () => number, liste: readonly T[]): T[] {
  const copie = [...liste]
  for (let i = copie.length - 1; i > 0; i -= 1) {
    const j = entierTire(t, i + 1)
    ;[copie[i], copie[j]] = [copie[j], copie[i]]
  }
  return copie
}

function compteTire(t: () => number): { totaux: Total[]; paiements: Paiement[] } {
  const totaux: Total[] = Array.from({ length: entierTire(t, 25) }, () => {
    const complementaire = entierTire(t, 5) === 0
    return {
      date_creation_lot: jour(entierTire(t, JOURS)),
      part: complementaire ? 'complementaire' : 'obligatoire',
      regime: complementaire ? null : [1, 2][entierTire(t, 2)],
      caisse: complementaire ? null : [131, 349, 921][entierTire(t, 3)],
      montant_centimes: 1 + entierTire(t, 80_000),
      nombre_de_factures: 1 + entierTire(t, 20),
    }
  })
  const paiements: Paiement[] = Array.from({ length: entierTire(t, 30) }, () => {
    const genre = entierTire(t, 10)
    const part: Paiement['part'] = genre === 0 ? 'forfait' : genre === 1 ? 'complementaire' : 'obligatoire'
    const sansOrganisme = part === 'obligatoire' && entierTire(t, 6) === 0
    const regularisations = entierTire(t, 4) === 0 ? -entierTire(t, 5_000) : 0
    // Le brut (montant − régularisations) est positif ou nul, comme la base l'exige (la table des paiements de l’assurance maladie).
    const brut = entierTire(t, 60_000)
    return {
      date_journee_comptable: jour(entierTire(t, JOURS)),
      // Sans organisme : ni régime ni caisse, ou l'un des deux seul (la table l'admet).
      regime: part !== 'obligatoire' ? null : !sansOrganisme ? [1, 2][entierTire(t, 2)] : [null, 1, 2][entierTire(t, 3)],
      caisse: part !== 'obligatoire' ? null : !sansOrganisme ? [131, 349, 921][entierTire(t, 3)] : null,
      part,
      montant_centimes: brut + regularisations,
      regularisations_centimes: regularisations,
      nombre_de_factures: entierTire(t, 10),
    }
  })
  return { totaux, paiements }
}

function entreesDe(totaux: Total[], paiements: Paiement[], fenetre: { du: string; au: string }): EntreesDuDu {
  return {
    facture: { imports: { complete: true, lignes: [{ premier_lot_le: DEBUT, dernier_lot_le: FIN }] }, totaux: { complete: true, lignes: totaux } },
    paye: { imports: { complete: true, lignes: [{ periode_du: DEBUT, periode_au: FIN }] }, paiements: { complete: true, lignes: paiements } },
    fenetre,
    aujourdHui: '2026-07-10',
  }
}

describe('le dû contre le payé : des propriétés sur des comptes tirés', () => {
  it('reste = facturé − imputé, entre 0 et le facturé ; tranches = reste ; rien du payé ne se perd ; l’ordre ne change rien', () => {
    const t = tirage(20261212)
    let comptes = 0
    let restesNonNuls = 0
    let aPart = 0
    for (let essai = 0; essai < 300; essai += 1) {
      const { totaux, paiements } = compteTire(t)
      const a = entierTire(t, JOURS); const b = entierTire(t, JOURS)
      const entier = entierTire(t, 3) === 0
      const fenetre = entier ? { du: DEBUT, au: FIN } : { du: jour(Math.min(a, b)), au: jour(Math.max(a, b)) }
      const r = duContrePaye(entreesDe(totaux, paiements, fenetre))
      expect(r.etat).toBe('compte')
      if (r.etat !== 'compte') continue
      comptes += 1
      for (const l of r.lignes) {
        expect(l.resteEstimeCentimes).toBe(l.factureCentimes - l.payeImputeCentimes)
        expect(l.resteEstimeCentimes).toBeGreaterThanOrEqual(0)
        expect(l.resteEstimeCentimes).toBeLessThanOrEqual(l.factureCentimes)
        expect(l.payeSansLotEnFaceCentimes).toBeGreaterThanOrEqual(0)
        expect(TRANCHES_DU_RESTE.reduce((s, tr) => s + l.tranches[tr], 0)).toBe(l.resteEstimeCentimes)
        expect(l.plusAncienLotOuvert === null).toBe(l.resteEstimeCentimes === 0)
        if (l.resteEstimeCentimes > 0) restesNonNuls += 1
        if (l.payeAPartCentimes > 0) aPart += 1
        if (entier) {
          // La fenêtre est le compte entier : chaque centime payé s'impute, reste sans lot en face, ou se range à part.
          expect(l.payeImputeCentimes + l.payeSansLotEnFaceCentimes + l.payeAPartCentimes).toBe(l.payeDesJourneesCentimes)
        }
      }
      // Le total redit les lignes ; la part complémentaire ne se compare jamais.
      expect(r.total.resteEstimeCentimes).toBe(r.lignes.reduce((s, l) => s + l.resteEstimeCentimes, 0))
      expect(r.nonComparables.filter((n) => n.part === 'complementaire').every((n) => n.raison === 'complementaire_non_dite')).toBe(true)
      // L'ordre des listes reçues ne change rien, au caractère près.
      const melangees = duContrePaye(entreesDe(melange(t, totaux), melange(t, paiements), fenetre))
      expect(JSON.stringify(melangees)).toBe(JSON.stringify(r))
    }
    // Des planchers : le tirage n'est pas aveugle.
    expect(comptes).toBe(300)
    expect(restesNonNuls).toBeGreaterThan(100)
    expect(aPart).toBeGreaterThan(20)
  })

  it('un paiement dont le brut serait négatif (la base le refuse) tait tout, jamais un reste plus grand que le facturé', () => {
    const lot: Total = { date_creation_lot: '2026-02-01', part: 'obligatoire', regime: 1, caisse: 349, montant_centimes: 10_000, nombre_de_factures: 2 }
    const reprise: Paiement = {
      date_journee_comptable: '2026-03-01', regime: 1, caisse: 349, part: 'obligatoire', montant_centimes: -3_000, regularisations_centimes: 0, nombre_de_factures: 1,
    }
    expect(duContrePaye(entreesDe([lot], [reprise], { du: DEBUT, au: FIN }))).toEqual({ etat: 'donnee_illisible', cote: 'paye' })
  })
})
