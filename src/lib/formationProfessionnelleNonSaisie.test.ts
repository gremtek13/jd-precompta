import { describe, expect, it } from 'vitest'
import type { MouvementBancaire } from './affectationBanque'
import {
  detailDeLaFormationProfessionnelleNonSaisie, exercicesSansFormationProfessionnelle, LIBELLE_FORMATION_PROFESSIONNELLE_NON_SAISIE,
} from './formationProfessionnelleNonSaisie'
import { accorderLeGroupe } from './pluriel'
import type { CotisationDeclaree } from './types'

// La CFP restée en BK (comparaison n° 6, rang 1) : le module nomme des exercices, il ne calcule rien de la 2035.

function cotisation(o: Partial<CotisationDeclaree> = {}): CotisationDeclaree {
  return {
    id: 'nov', dossier_id: 'd1', echeance: '2026-11-05', montant_appele: 640, montant_verse: null, montant_csg_crds: 60,
    previsionnel: false, created_at: '2026-10-20T10:00:00Z', paiement_personnel_le: null,
    organisme: 'urssaf', annee_payee: 2026, nature: 'provisionnelle', part_regularisation: null, montant_autres_impots: null, ...o,
  }
}

function prelevement(o: Partial<MouvementBancaire> = {}): MouvementBancaire {
  return {
    id: 'l-nov', date: '2026-11-05', libelle: 'PRLV URSSAF', libelle_brut: null, montant: -640, statut: 'rapprochee',
    piece_id: null, cotisation_id: 'nov', categorie_id: null, taux_tva: null, prelevement_personnel: false, source_fichier: 'releve.csv',
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false,
    compte_bilan: null, declaration_tva_id: null, mode_reglement: null, ...o,
  }
}

const cherche = (o: {
  cotisations?: CotisationDeclaree[]; lignes?: MouvementBancaire[]; mode?: 'tresorerie' | 'engagement'; frontiere?: string | null; prevus?: boolean
} = {}) => exercicesSansFormationProfessionnelle({
  cotisations: o.cotisations ?? [cotisation()], lignes: o.lignes ?? [prelevement()], mode: o.mode ?? 'tresorerie',
  frontiere: o.frontiere ?? null, autresImpotsPrevus: o.prevus ?? true,
})

describe('exercicesSansFormationProfessionnelle', () => {
  it('nomme l’exercice dont l’échéance de novembre de l’Urssaf est payée sans part « autres impôts »', () => {
    const trouves = cherche()
    expect(trouves).toHaveLength(1)
    expect(trouves[0].annee).toBe(2026)
    expect(trouves[0].echeances.map((c) => [c.cotisation.id, c.date, c.montant])).toEqual([['nov', '2026-11-05', 640]])
  })

  it('se tait dès qu’une échéance comptée de l’exercice porte la part, quel que soit son mois ou son organisme', () => {
    expect(cherche({ cotisations: [cotisation({ montant_autres_impots: 120 })] })).toEqual([])
    const mai = cotisation({ id: 'mai', echeance: '2026-05-05', organisme: 'urssaf', montant_autres_impots: 240 })
    expect(cherche({ cotisations: [cotisation(), mai] })).toEqual([])
    // La part posée sur une échéance d'un autre exercice ne couvre pas celui-ci.
    const autreAnnee = cotisation({ id: 'avant', echeance: '2025-11-05', montant_autres_impots: 118 })
    expect(cherche({ cotisations: [cotisation(), autreAnnee] }).map((x) => x.annee)).toEqual([2026])
  })

  it('compte l’échéance à la date du mouvement qui la paie, et celle de décembre aussi', () => {
    // Appelée le 5 novembre, prélevée le 3 décembre : toujours l'échéance de la fin d'année.
    expect(cherche({ lignes: [prelevement({ date: '2026-12-03' })] })[0].echeances[0].date).toBe('2026-12-03')
    // Appelée en novembre, payée en janvier suivant : elle compte en 2027, en janvier — rien ne se dit.
    expect(cherche({ lignes: [prelevement({ date: '2027-01-06' })] })).toEqual([])
  })

  it('se tait avant novembre : l’échéance de la CFP n’est pas encore comptée', () => {
    const octobre = cotisation({ id: 'oct', echeance: '2026-10-05' })
    expect(cherche({ cotisations: [octobre], lignes: [prelevement({ date: '2026-10-05', cotisation_id: 'oct' })] })).toEqual([])
  })

  it('ne se déclenche que sur une échéance de l’Urssaf dite, réelle, qui s’écrit', () => {
    expect(cherche({ cotisations: [cotisation({ organisme: 'carpimko' })] })).toEqual([])
    expect(cherche({ cotisations: [cotisation({ organisme: null })] })).toEqual([])
    expect(cherche({ cotisations: [cotisation({ previsionnel: true })], lignes: [] })).toEqual([])
    // Un rapprochement qui ne s'écrit pas (un mouvement déjà classé) ne déclenche rien.
    expect(cherche({ lignes: [prelevement({ categorie_id: 'frais' })] })).toEqual([])
    // Impayée, l'échéance compte à sa date : elle déclenche comme une payée.
    expect(cherche({ lignes: [] })).toHaveLength(1)
  })

  it('se tait sur une colonne absente de la ligne lue : absente n’est pas nulle', () => {
    const { montant_autres_impots: _absente, ...sansColonne } = cotisation()
    expect(cherche({ cotisations: [sansColonne as CotisationDeclaree] })).toEqual([])
    // Une autre échéance du même exercice sans la colonne suffit à taire l'exercice.
    const { montant_autres_impots: _aussi, ...mai } = cotisation({ id: 'mai', echeance: '2026-05-05' })
    expect(cherche({ cotisations: [cotisation(), mai as CotisationDeclaree] })).toEqual([])
  })

  it('se tait le drapeau baissé, en engagement, et sur un exercice validé', () => {
    expect(cherche({ prevus: false })).toEqual([])
    expect(cherche({ mode: 'engagement' })).toEqual([])
    expect(cherche({ frontiere: '2026-12-31' })).toEqual([])
    expect(cherche({ frontiere: '2025-12-31' })).toHaveLength(1)
  })

  it('range les exercices dans l’ordre et leurs échéances par date', () => {
    const c25 = cotisation({ id: 'c25', echeance: '2025-11-20' })
    const dec = cotisation({ id: 'dec', echeance: '2026-12-05' })
    const trouves = cherche({ cotisations: [dec, cotisation(), c25], lignes: [prelevement()] })
    expect(trouves.map((x) => x.annee)).toEqual([2025, 2026])
    expect(trouves[1].echeances.map((c) => c.cotisation.id)).toEqual(['nov', 'dec'])
  })
})

describe('les mots du point', () => {
  it('s’accordent avec leur nombre', () => {
    expect(accorderLeGroupe(1, LIBELLE_FORMATION_PROFESSIONNELLE_NON_SAISIE)).toMatch(/^1 exercice dont aucune échéance/)
    expect(accorderLeGroupe(2, LIBELLE_FORMATION_PROFESSIONNELLE_NON_SAISIE)).toMatch(/^2 exercices dont aucune échéance/)
  })

  it('nomment l’exercice, l’échéance, le geste et ce qui l’excuse ; rien sans exercice', () => {
    expect(detailDeLaFormationProfessionnelleNonSaisie([])).toBeUndefined()
    const detail = detailDeLaFormationProfessionnelleNonSaisie(cherche()) ?? ''
    expect(detail).toContain('2026 : échéance de l’Urssaf du 05/11/2026')
    expect(detail).toContain('Dans Cotisations')
    expect(detail).toContain('payée à part')
  })
})
