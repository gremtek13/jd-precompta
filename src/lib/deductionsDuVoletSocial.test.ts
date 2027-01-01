import { describe, expect, it } from 'vitest'
import {
  centimesDuNumerique, ecartsAuVoletSocial, phraseDeLaProposition, propositionDuVoletSocial, saisieAvecLaProposition,
  voletSocialDeLaLigne, type VoletSocialDeLAnnee,
} from './deductionsDuVoletSocial'
import { SAISIE_VIERGE, type DeductionsDuMedecinEnBase } from './deductionsDuMedecinVue'

// LA PROPOSITION DU VOLET SOCIAL (MEDS2-Q1 (A)) : le secteur tiré de la profession, les honoraires conventionnels DSAV − DSAW, rien
// de deviné ; la saisie remplie sans rien écrire ; l'écart d'une valeur gardée dit, jamais refusé.

const volet = (v: Partial<VoletSocialDeLAnnee> = {}): VoletSocialDeLAnnee => ({
  annee: 2026, profession: 'medecin_secteur_1', honorairesConventionnesCentimes: 8_500_000, depassementsCentimes: 500_000, ...v,
})
const ligne = (l: Partial<DeductionsDuMedecinEnBase> = {}): DeductionsDuMedecinEnBase => ({
  id: 'm1', dossier_id: 'd1', annee: 2026, secteur: 'secteur_1', categorie: null, option_2_pourcent: null,
  option_2_pourcent_saisie_le: null, honoraires_conventionnels_centimes: 8_000_000, depot_de_la_2035: null,
  modifiee_le: '2026-01-02T09:00:00+00:00', ...l,
})

describe('la lecture d’une ligne du volet social', () => {
  it('un numeric(14,2) en centimes entiers ; une autre forme refusée', () => {
    expect(centimesDuNumerique(null)).toBeNull()
    expect(centimesDuNumerique(0)).toBe(0)
    expect(centimesDuNumerique(85000.5)).toBe(8_500_050)
    expect(centimesDuNumerique(0.29)).toBe(29)
    expect(centimesDuNumerique(12.345)).toBeUndefined()
    expect(centimesDuNumerique(-1)).toBeUndefined()
    expect(centimesDuNumerique('12.00')).toBeUndefined()
    expect(centimesDuNumerique(Number.NaN)).toBeUndefined()
  })

  it('la ligne du dossier, de la forme que la base écrit ; sinon nulle', () => {
    const l = { id: 'v1', dossier_id: 'd1', annee: 2026, profession: null, honoraires_conventionnes: 100, depassements: null }
    expect(voletSocialDeLaLigne(l, 'd1')).toEqual({ annee: 2026, profession: null, honorairesConventionnesCentimes: 10_000, depassementsCentimes: null })
    expect(voletSocialDeLaLigne(l, 'd2')).toBeNull()
    expect(voletSocialDeLaLigne({ ...l, annee: '2026' }, 'd1')).toBeNull()
    expect(voletSocialDeLaLigne({ ...l, profession: 3 }, 'd1')).toBeNull()
    expect(voletSocialDeLaLigne({ ...l, depassements: 'x' }, 'd1')).toBeNull()
  })
})

describe('la proposition', () => {
  it('le secteur de la profession et DSAV − DSAW', () => {
    expect(propositionDuVoletSocial(volet(), 2026)).toEqual({ proposee: true, secteur: 'secteur_1', honorairesCentimes: 8_000_000, reserve: null })
    expect(propositionDuVoletSocial(volet({ profession: 'medecin_secteur_2' }), 2026))
      .toMatchObject({ proposee: true, secteur: 'secteur_2' })
    expect(propositionDuVoletSocial(volet({ depassementsCentimes: 0 }), 2026)).toMatchObject({ honorairesCentimes: 8_500_000 })
  })

  it('rien de deviné : sans volet, hors d’un médecin, DSAV ou DSAW non dits, DSAW au-dessus de DSAV', () => {
    expect(propositionDuVoletSocial(undefined, 2026)).toEqual({
      proposee: false, phrase: 'Le volet social de 2026 n’est pas saisi (onglet Cotisations) : rien n’en est proposé.',
    })
    for (const profession of [null, 'auxiliaire_medical', 'chirurgien_dentiste', 'sage_femme']) {
      expect(propositionDuVoletSocial(volet({ profession }), 2026).proposee, String(profession)).toBe(false)
    }
    expect(propositionDuVoletSocial(volet({ honorairesConventionnesCentimes: null }), 2026))
      .toMatchObject({ proposee: true, honorairesCentimes: null, reserve: expect.stringContaining('DSAV') })
    expect(propositionDuVoletSocial(volet({ depassementsCentimes: null }), 2026))
      .toMatchObject({ proposee: true, honorairesCentimes: null, reserve: expect.stringContaining('DSAW') })
    expect(propositionDuVoletSocial(volet({ depassementsCentimes: 9_000_000 }), 2026))
      .toMatchObject({ proposee: true, honorairesCentimes: null, reserve: expect.stringContaining('dépassent') })
  })

  it('la saisie remplie des seuls champs proposés, le reste intact', () => {
    const p = propositionDuVoletSocial(volet(), 2026)
    if (!p.proposee) throw new Error('proposée')
    const avant = { ...SAISIE_VIERGE, categorie: 'omnipraticien' as const, honoraires: '1,00', option: 'oui' as const }
    expect(saisieAvecLaProposition(avant, p)).toEqual({ ...avant, secteur: 'secteur_1', honoraires: '80000,00' })
    const sansHonoraires = propositionDuVoletSocial(volet({ depassementsCentimes: null }), 2026)
    if (!sansHonoraires.proposee) throw new Error('proposée')
    expect(saisieAvecLaProposition(avant, sansHonoraires)).toEqual({ ...avant, secteur: 'secteur_1' })
    expect(phraseDeLaProposition(p, 2026)).toMatch(/^Le volet social de 2026 propose : secteur I, 80\s000,00\s€ d’honoraires conventionnels \(DSAV − DSAW\)\.$/)
    expect(phraseDeLaProposition(sansHonoraires, 2026)).toContain('pas d’honoraires (les dépassements (DSAW) n’y sont pas dits')
  })
})

describe('les écarts', () => {
  it('le secteur et les honoraires gardés qui s’écartent, une phrase chacun ; une valeur non dite ne s’écarte de rien', () => {
    const p = propositionDuVoletSocial(volet({ profession: 'medecin_secteur_2', depassementsCentimes: 0 }), 2026)
    expect(ecartsAuVoletSocial(ligne(), p)).toEqual([
      'le secteur gardé n’est pas celui du volet social de 2026 (secteur II)',
      expect.stringMatching(/^les honoraires conventionnels gardés \(80\s000,00\s€\) ne sont pas ceux du volet social de 2026 \(85\s000,00\s€, DSAV − DSAW\)$/),
    ])
    expect(ecartsAuVoletSocial(ligne({ secteur: null, honoraires_conventionnels_centimes: null }), p)).toEqual([])
    expect(ecartsAuVoletSocial(ligne(), propositionDuVoletSocial(volet(), 2026))).toEqual([])
    expect(ecartsAuVoletSocial(ligne(), propositionDuVoletSocial(undefined, 2026))).toEqual([])
    expect(ecartsAuVoletSocial(ligne({ secteur: 'secteur_2' }), propositionDuVoletSocial(volet({ depassementsCentimes: null }), 2026)))
      .toEqual(['le secteur gardé n’est pas celui du volet social de 2026 (secteur I)'])
  })
})

describe('Filet du 01/01/2027 — des dépassements égaux aux honoraires conventionnés', () => {
  it('DSAW égal à DSAV propose 0 € d’honoraires, sans réserve, et l’écart d’une valeur gardée se dit', () => {
    for (const centimes of [6_000_000, 0]) {
      expect(propositionDuVoletSocial(volet({ honorairesConventionnesCentimes: centimes, depassementsCentimes: centimes }), 2026))
        .toEqual({ proposee: true, secteur: 'secteur_1', honorairesCentimes: 0, reserve: null })
    }
    const p = propositionDuVoletSocial(volet({ honorairesConventionnesCentimes: 6_000_000, depassementsCentimes: 6_000_000 }), 2026)
    expect(ecartsAuVoletSocial(ligne({ honoraires_conventionnels_centimes: 1_000_000 }), p)).toEqual([
      expect.stringMatching(/^les honoraires conventionnels gardés \(10\s000,00\s€\) ne sont pas ceux du volet social de 2026 \(0,00\s€, DSAV − DSAW\)$/),
    ])
  })
})
