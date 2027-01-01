import { describe, expect, it } from 'vitest'
import { phraseDesRelevesControlesAtteints, relevesControlesAtteints } from './importDansUnMoisCouvert'

// IMPORT-TARDIF-Q1 (A), 25/12/2026 : une opération qui partirait dans un jour qu'un relevé contrôlé couvre encore se dit avant le
// clic. Données FICTIVES : décembre 2026 contrôlé (deux mouvements, 300 €), le fichier de février porte une opération de décembre.
const controle = (o: Partial<{ id: string; source_fichier: string; periode_debut: string; periode_fin: string; somme_mouvements: number; coherent: boolean }> = {}) => ({
  id: 'c-dec', source_fichier: 'releve-decembre.csv', coherent: true, periode_debut: '2026-12-01', periode_fin: '2026-12-31',
  solde_initial: 1000, solde_final: 1300, somme_mouvements: 300, convention_du_solde: 'matin' as const, ...o,
})
const DECEMBRE = [{ date: '2026-12-03', montant: 100 }, { date: '2026-12-20', montant: 200 }]

describe('relevesControlesAtteints', () => {
  it('un fichier de février qui porte une opération de décembre : décembre, contrôlé, est atteint', () => {
    expect(relevesControlesAtteints(['2027-02-03', '2026-12-15', '2027-02-10'], [controle()], DECEMBRE, 'releve-fevrier.csv'))
      .toEqual([{ source: 'releve-decembre.csv', du: '2026-12-01', au: '2026-12-31', mois: [{ mois: '2026-12', operations: 1 }] }])
  })

  it('rien hors des jours couverts : un fichier de février seul ne dit rien', () => {
    expect(relevesControlesAtteints(['2027-02-03', '2027-02-10'], [controle()], DECEMBRE, 'releve-fevrier.csv')).toEqual([])
  })

  it('aucune opération qui parte (le dédoublonnage les a toutes écartées) : rien', () => {
    expect(relevesControlesAtteints([], [controle()], DECEMBRE, 'releve-fevrier.csv')).toEqual([])
  })

  it('le relevé du fichier lui-même, réimporté sous son nom, ne compte pas : son contrôle se remplace', () => {
    expect(relevesControlesAtteints(['2026-12-15'], [controle()], DECEMBRE, 'releve-decembre.csv')).toEqual([])
  })

  it('un relevé qui ne tient déjà plus, ou incohérent dès l’import, ne se dit pas ici (la carte le montre)', () => {
    expect(relevesControlesAtteints(['2026-12-15'], [controle({ somme_mouvements: 250 })], DECEMBRE, 'f.csv')).toEqual([])
    expect(relevesControlesAtteints(['2026-12-15'], [controle({ coherent: false })], DECEMBRE, 'f.csv')).toEqual([])
  })

  it('un contrôle sans nom de fichier compte, et se dit sans nom', () => {
    const atteints = relevesControlesAtteints(['2026-12-15'], [{ ...controle(), source_fichier: null }], DECEMBRE, 'f.csv')
    expect(atteints).toEqual([{ source: null, du: '2026-12-01', au: '2026-12-31', mois: [{ mois: '2026-12', operations: 1 }] }])
    expect(phraseDesRelevesControlesAtteints(atteints, 'fichier')).toContain('— un relevé sans nom de fichier (du 01/12/2026 au 31/12/2026) :')
  })

  it('plusieurs relevés et plusieurs mois, comptés et triés', () => {
    const novembre = controle({ id: 'c-nov', source_fichier: 'releve-novembre.csv', periode_debut: '2026-11-01', periode_fin: '2026-11-30', somme_mouvements: 50 })
    const mouvements = [...DECEMBRE, { date: '2026-11-10', montant: 50 }]
    expect(relevesControlesAtteints(['2026-12-15', '2026-11-02', '2026-12-31', '2027-02-01'], [controle(), novembre], mouvements, 'f.csv')).toEqual([
      { source: 'releve-novembre.csv', du: '2026-11-01', au: '2026-11-30', mois: [{ mois: '2026-11', operations: 1 }] },
      { source: 'releve-decembre.csv', du: '2026-12-01', au: '2026-12-31', mois: [{ mois: '2026-12', operations: 2 }] },
    ])
  })

  it('un relevé lu la veille au soir ne couvre pas son premier jour : une opération de ce jour ne l’atteint pas', () => {
    const veille = controle({ periode_debut: '2026-11-30' })
    const lu = { ...veille, convention_du_solde: 'veille_au_soir' as const }
    expect(relevesControlesAtteints(['2026-11-30'], [lu], DECEMBRE, 'f.csv')).toEqual([])
    expect(relevesControlesAtteints(['2026-12-01'], [lu], DECEMBRE, 'f.csv')).toHaveLength(1)
  })
})

describe('phraseDesRelevesControlesAtteints', () => {
  it('rien à dire : nulle', () => {
    expect(phraseDesRelevesControlesAtteints([], 'fichier')).toBeNull()
  })

  it('une opération, un relevé : au singulier, le mois et le relevé nommés', () => {
    expect(phraseDesRelevesControlesAtteints([{ source: 'releve-decembre.csv', du: '2026-12-01', au: '2026-12-31', mois: [{ mois: '2026-12', operations: 1 }] }], 'fichier'))
      .toBe('1 opération de ce fichier tombe dans des jours qu’un relevé contrôlé couvre déjà — « releve-decembre.csv » (du 01/12/2026 '
        + 'au 31/12/2026) : 1 opération de décembre 2026. Importée, ce relevé ne tiendra plus : la carte « Un relevé ne tient plus depuis '
        + 'son import » le dira, et ses jours ne compteront plus comme couverts. Une telle opération est le plus souvent déjà au relevé '
        + 'sous une autre date ou un autre libellé : vérifiez avant d’importer.')
  })

  it('trois opérations, deux relevés : au pluriel, « d’avril » élidé', () => {
    const phrase = phraseDesRelevesControlesAtteints([
      { source: 'avril.ofx', du: '2027-04-01', au: '2027-04-30', mois: [{ mois: '2027-04', operations: 2 }] },
      { source: 'mai.ofx', du: '2027-05-01', au: '2027-05-31', mois: [{ mois: '2027-05', operations: 1 }] },
    ], 'fichier')
    expect(phrase).toMatch(/^3 opérations de ce fichier tombent dans des jours/)
    expect(phrase).toContain('« avril.ofx » (du 01/04/2027 au 30/04/2027) : 2 opérations d’avril 2027 ; « mai.ofx »')
    expect(phrase).toContain('Importées, ces relevés ne tiendront plus')
    expect(phrase).toContain('leurs jours ne compteront plus')
    expect(phrase).toContain('De telles opérations sont le plus souvent')
  })

  // BANQUE-CONNEXION#1 : l'import par la connexion bancaire n'a pas de fichier.
  it('à la connexion : les opérations récupérées de la banque, le reste de la phrase inchangé', () => {
    const atteints = [{ source: 'releve-decembre.csv', du: '2026-12-01', au: '2026-12-31', mois: [{ mois: '2026-12', operations: 2 }] }]
    expect(phraseDesRelevesControlesAtteints(atteints, 'connexion'))
      .toBe(phraseDesRelevesControlesAtteints(atteints, 'fichier')!.replace('2 opérations de ce fichier tombent', '2 opérations récupérées de la banque tombent'))
  })
})

describe('Filet du 01/01/2027 — importDansUnMoisCouvert', () => {
  // filet-import-compte#3 : un fichier sans ses soldes n'écrit aucun contrôle (`fichier` nul) ; un contrôle ancien sans nom de
  // fichier n'est pas « le sien » et reste atteint : l'avis se dit avant le clic.
  it('sans contrôle à écrire, un relevé contrôlé sans nom de fichier reste atteint', () => {
    expect(relevesControlesAtteints(['2026-12-15'], [{ ...controle(), source_fichier: null }], DECEMBRE, null))
      .toEqual([{ source: null, du: '2026-12-01', au: '2026-12-31', mois: [{ mois: '2026-12', operations: 1 }] }])
  })
})
