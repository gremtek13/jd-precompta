import { describe, expect, it } from 'vitest'
import type { EtatDeLaCaisse, OperationDeLaCaisse } from './caisse'
import { caisseDesPreuves } from './caisseDesPreuves'
import type { LectureDeLaCaisse } from './caisseLecture'
import { PLAN_DECALE, PLAN_PAR_DEFAUT } from './planComptable'
import { preuveDuCompte, preuveSuffisanteSeule, textesDesPreuves, type DonneesDesPreuves, type PreuveProposee } from './revisionPreuves'
import type { OperationCaisse } from './types'
import { donnees } from '../test/revision'

// REV-CAISSE-Q1 (A), 20/12/2026 : le compte de la caisse se prouve par la caisse tenue dans l'application, au 31 décembre, sans
// valoir un comptage ; lue en partie, rien ne se propose ; absente (le drapeau baissé), la preuve d'hier, « aucune ».

const preuve = (compte: string, solde: number, d: Partial<DonneesDesPreuves>): PreuveProposee => preuveDuCompte(compte, solde, donnees(d))

function operation(o: Partial<OperationDeLaCaisse>): OperationDeLaCaisse {
  return {
    id: 'o1', genre: 'recette', date: '2025-03-01', montant: 10, retire_le: null, origine: 'cabinet', cree_par: null, remplace_id: null,
    categorie_id: null, taux_tva: null, encaissements_du_jour: [], piece_id: null, ...o,
  }
}

function caisse(o: Partial<EtatDeLaCaisse>): DonneesDesPreuves['caisse'] {
  return {
    etat: 'lue',
    caisse: { compteCaisse: '530000', ouvertures: [], operations: [], mouvements: [], encaissements: [], factures: [], ...o },
  }
}

describe('la preuve du compte de la caisse', () => {
  it('propose le solde de la caisse au 31 décembre, rejouée depuis son ouverture, et dit qu’il ne vaut pas un comptage', () => {
    const d = {
      caisse: caisse({
        ouvertures: [{ date: '2025-01-01', compte: '530000', sens: 'debit', montant: 100 }],
        operations: [
          operation({ id: 'r1', date: '2025-02-10', montant: 250 }),
          operation({ id: 'p1', genre: 'prelevement', date: '2025-06-01', montant: 80 }),
          // Retirée : elle ne compte pas ; datée de l'exercice suivant : non plus.
          operation({ id: 'r2', date: '2025-04-01', montant: 999, retire_le: '2025-04-02T10:00:00Z' }),
          operation({ id: 'r3', date: '2026-01-02', montant: 40 }),
        ],
        // Le versement en banque, classé sur la caisse, la vide.
        mouvements: [{ id: 'l1', date: '2025-09-01', montant: 70, compte_bilan: '530000' }],
      }),
    }
    const p = preuve('530000', 20000, d)
    expect(p).toMatchObject({ type: 'caisse', titre: 'Caisse au 31/12/2025', attenduCentimes: 20000, ecartCentimes: 0, verdict: 'concorde' })
    expect(preuveSuffisanteSeule(p)).toBe(true)
    expect(p.netablitPas).toContain('ne vaut pas un comptage')
    expect(p.netablitPas).toContain('procès-verbal du comptage')
    expect(p.detail).toEqual([
      { libelle: 'Ouverture de la caisse (1)', montantCentimes: 10000, reference: null },
      { libelle: 'Opérations saisies (2)', montantCentimes: 17000, reference: null },
      { libelle: 'Mouvements du relevé classés sur la caisse (1)', montantCentimes: -7000, reference: null },
    ])
    expect(p.sourcesProposees).toEqual([])
    // Un solde du compte qui diffère : un écart, chiffré.
    expect(preuve('530000', 19000, d)).toMatchObject({ verdict: 'ecart', ecartCentimes: -1000 })
  })

  it('une caisse négative un jour de l’exercice ne conclut pas, même tombée juste', () => {
    const d = { caisse: caisse({ operations: [
      operation({ id: 'p1', genre: 'prelevement', date: '2025-02-01', montant: 30 }),
      operation({ id: 'r1', date: '2025-03-01', montant: 50 }),
    ] }) }
    const p = preuve('530000', 2000, d)
    expect(p).toMatchObject({ verdict: 'incomplete', attenduCentimes: 2000 })
    expect(p.faits.map((f) => f.cle)).toEqual(['caisse-negative'])
    expect(p.faits[0].texte).toContain('01/02/2025')
    expect(preuveSuffisanteSeule(p)).toBe(false)
    // En écart, elle se dit en écart.
    expect(preuve('530000', 0, d)).toMatchObject({ verdict: 'ecart' })
  })

  it('dit les flux d’avant l’ouverture qu’elle compte quand la reprise ne porte pas la caisse', () => {
    const p = preuve('530000', 1000, { caisse: caisse({
      // La reprise du dossier, sans le 53 : rien ne borne la caisse.
      ouvertures: [{ date: '2025-01-01', compte: '512000', sens: 'debit', montant: 5 }],
      operations: [operation({ id: 'a1', genre: 'apport', date: '2024-12-30', montant: 10 })],
    }) })
    expect(p.faits.map((f) => f.cle)).toEqual(['caisse-avant-l-ouverture'])
    expect(p.faits[0]).toMatchObject({ montantCentimes: 1000, nombre: 1 })
  })

  it('lue en partie, ne propose rien', () => {
    const p = preuve('530000', 5000, { caisse: { etat: 'incomplete' } })
    expect(p).toMatchObject({ type: 'caisse', verdict: 'incomplete', attenduCentimes: null, ecartCentimes: null, detail: [] })
    expect(p.faits.map((f) => f.cle)).toEqual(['caisse-lue-en-partie'])
  })

  it('absente, le compte reste sans preuve, au caractère près', () => {
    expect(preuve('530000', 5000, {})).toMatchObject({ type: 'aucune', verdict: 'sans-preuve' })
  })

  it('suit le compte de la caisse du plan du dossier, jamais un compte en dur', () => {
    const modele = { ...donnees({}).modele, plan: PLAN_DECALE }
    const d = { modele, caisse: caisse({ compteCaisse: PLAN_DECALE.caisse }) }
    expect(preuve(PLAN_DECALE.caisse, 0, d)).toMatchObject({ type: 'caisse', verdict: 'concorde' })
    expect(preuve(PLAN_PAR_DEFAUT.caisse, 0, d)).toMatchObject({ type: 'aucune' })
    expect(textesDesPreuves(PLAN_DECALE, false).caisse.etablit).toContain(PLAN_DECALE.caisse)
  })
})

describe('la caisse que la révision passe aux preuves', () => {
  const lecture = (o: Partial<LectureDeLaCaisse>): LectureDeLaCaisse => ({ dossierId: 'd', enBase: true, lignes: [], complete: true, motif: null, ...o })
  const op: OperationCaisse = {
    id: 'o', dossier_id: 'd', genre: 'apport', date: '2025-01-03', montant: 5, categorie_id: null, taux_tva: null,
    encaissements_du_jour: null, piece_id: null, origine: 'cabinet', remplace_id: null, cree_le: '2025-01-03T10:00:00Z', cree_par: null,
    retire_le: null, retire_par: null,
  }

  it('absente le drapeau baissé, incomplète lue en partie ou sans les espèces des factures, lue sinon', () => {
    expect(caisseDesPreuves(lecture({ enBase: false, complete: false }), null, '530000', [], [])).toEqual({ etat: 'sans_objet' })
    expect(caisseDesPreuves(lecture({ complete: false, motif: 'm' }), null, '530000', [], [])).toEqual({ etat: 'incomplete' })
    expect(caisseDesPreuves(lecture({}), { dossierId: 'd', etat: 'incomplete', motif: 'm' }, '530000', [], [])).toEqual({ etat: 'incomplete' })
    const lue = caisseDesPreuves(lecture({ lignes: [op] }), null, '531000', [],
      [{ id: 'l', date: '2025-01-02', montant: 3, compte_bilan: '531000' }])
    expect(lue).toEqual({ etat: 'lue', caisse: {
      compteCaisse: '531000', ouvertures: [], operations: [op], mouvements: [{ id: 'l', date: '2025-01-02', montant: 3, compte_bilan: '531000' }],
      encaissements: [], factures: [],
    } })
  })
})
