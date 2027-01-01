import { describe, expect, it } from 'vitest'
import { avisDeLOptionDes2Pourcent, PHRASE_DE_LA_LECTURE_DE_L_OPTION } from './blanchissageEtOptionDes2Pourcent'
import type { LectureDesDeductionsDuMedecin } from './deductionsDuMedecinLecture'
import type { DeductionsDuMedecinEnBase } from './deductionsDuMedecinVue'

// BLANCH-Q2 (A) : l'avis de l'option des 2 % avant la proposition de l'écriture du blanchissage.

const ligne = (o: Partial<DeductionsDuMedecinEnBase>): DeductionsDuMedecinEnBase => ({
  id: 'dm1', dossier_id: 'd1', annee: 2026, secteur: 'secteur_1', categorie: null, option_2_pourcent: true,
  option_2_pourcent_saisie_le: '2026-01-05T09:00:00Z', honoraires_conventionnels_centimes: null, depot_de_la_2035: null,
  modifiee_le: '2026-01-05T09:00:00Z', ...o,
})
const lues = (lignes: DeductionsDuMedecinEnBase[]): LectureDesDeductionsDuMedecin => ({
  dossierId: 'd1', etat: 'lues', lignes, codeNaf: '86.21Z', formeJuridique: '1000', voletSocial: { etat: 'lu', annees: [] },
})

describe('avisDeLOptionDes2Pourcent', () => {
  it('le secteur 1 et l’option choisie pour l’exercice : l’avis du renoncement', () => {
    const avis = avisDeLOptionDes2Pourcent(lues([ligne({})]), 'd1', 2026)
    expect(avis?.genre).toBe('option-choisie')
    expect(avis?.phrase).toBe('L’option des 2 % du médecin conventionné de secteur 1 (DF) est choisie pour 2026 : elle couvre déjà le '
      + 'blanchissage. Inscrire cette charge vaut renoncement à l’option pour l’année, ou la compte deux fois (BOI-BNC-SECT-40, § 130).')
  })

  it('muet hors du secteur 1, sans l’option (non choisie ou non dite), sans ligne de l’exercice, sans la table', () => {
    expect(avisDeLOptionDes2Pourcent(lues([ligne({ secteur: 'secteur_2' })]), 'd1', 2026)).toBeNull()
    expect(avisDeLOptionDes2Pourcent(lues([ligne({ secteur: 'non_conventionne' })]), 'd1', 2026)).toBeNull()
    expect(avisDeLOptionDes2Pourcent(lues([ligne({ secteur: null })]), 'd1', 2026)).toBeNull()
    expect(avisDeLOptionDes2Pourcent(lues([ligne({ option_2_pourcent: false })]), 'd1', 2026)).toBeNull()
    expect(avisDeLOptionDes2Pourcent(lues([ligne({ option_2_pourcent: null })]), 'd1', 2026)).toBeNull()
    expect(avisDeLOptionDes2Pourcent(lues([ligne({ annee: 2025 })]), 'd1', 2026)).toBeNull()
    expect(avisDeLOptionDes2Pourcent(lues([]), 'd1', 2026)).toBeNull()
    expect(avisDeLOptionDes2Pourcent({ dossierId: 'd1', etat: 'absentes' }, 'd1', 2026)).toBeNull()
  })

  it('l’année de l’exercice seule : celle d’une autre année ne parle pas pour lui', () => {
    const l = lues([ligne({ annee: 2025, option_2_pourcent: false }), ligne({ id: 'dm2', annee: 2026 })])
    expect(avisDeLOptionDes2Pourcent(l, 'd1', 2026)?.genre).toBe('option-choisie')
    expect(avisDeLOptionDes2Pourcent(l, 'd1', 2025)).toBeNull()
  })

  it('une lecture ratée ou partielle se dit illisible, son motif cité', () => {
    const avis = avisDeLOptionDes2Pourcent({ dossierId: 'd1', etat: 'illisibles', motif: 'le dossier : lecture incomplète' }, 'd1', 2026)
    expect(avis?.genre).toBe('illisible')
    expect(avis?.phrase).toContain('de 2026 est illisible (le dossier : lecture incomplète)')
    expect(avis?.phrase).toContain('Vérifiez-la dans l’onglet Clôture')
  })

  it('pas encore revenue, ou revenue pour un autre dossier : en cours de lecture, jamais muet ni un avis', () => {
    expect(avisDeLOptionDes2Pourcent(null, 'd1', 2026)).toEqual({ genre: 'lecture', phrase: PHRASE_DE_LA_LECTURE_DE_L_OPTION })
    expect(avisDeLOptionDes2Pourcent({ ...lues([ligne({})]), dossierId: 'd2' }, 'd1', 2026)?.genre).toBe('lecture')
  })
})
