import { describe, expect, it } from 'vitest'
import type { LettreLue } from './lettresDeMission'
import {
  avisDeLaSignatureApresLEffet, dossiersSansLettreEnVigueur, jourDeLAcceptation, lettresAReexaminer, phraseDesDossiersSansLettre,
  SOURCE_DU_CONTRAT_AVANT_LA_MISSION,
} from './contratAvantLaMission'

// LE CONTRAT ÉCRIT AVANT LA MISSION (comparaison n° 9, OEC-031 et OEC-037). Données FICTIVES.

const A = 'a0000000-0000-4000-8000-000000000001'
const B = 'b0000000-0000-4000-8000-000000000001'
const lettre = (p: Partial<LettreLue & { cree_le: string }> = {}): LettreLue & { cree_le: string } => ({
  id: 'l1', remplace_id: null, dossier_client_id: A, date_effet: '2026-01-01', fin_initiale: '2026-12-31', reconduction_tacite: true,
  proposee_le: '2025-12-10T10:00:00Z', acceptee_le: '2025-12-15T10:00:00Z', refusee_le: null, retiree_le: null, fin_au: null,
  cree_le: '2025-12-01T10:00:00Z', ...p,
})

describe('la signature après la date d’effet', () => {
  it('signée avant ou le jour de l’effet : rien ; après : la date de signature, l’effet et la source', () => {
    expect(avisDeLaSignatureApresLEffet({ acceptee_le: 'x', date_effet: '2026-01-01', signee_le: '2025-12-15' })).toBeNull()
    expect(avisDeLaSignatureApresLEffet({ acceptee_le: 'x', date_effet: '2026-01-01', signee_le: '2026-01-01' })).toBeNull()
    expect(avisDeLaSignatureApresLEffet({ acceptee_le: 'x', date_effet: '2026-01-01', signee_le: '2026-01-02' }))
      .toBe(`Signée le 02/01/2026, après sa date d’effet du 01/01/2026 (${SOURCE_DU_CONTRAT_AVANT_LA_MISSION}).`)
  })

  it('avant le clic, sur la date saisie (aucune acceptation encore) ; une date vide ou illisible ne dit rien', () => {
    expect(avisDeLaSignatureApresLEffet({ acceptee_le: null, date_effet: '2026-01-01', signee_le: '2026-03-01' })).toContain('01/03/2026')
    expect(avisDeLaSignatureApresLEffet({ acceptee_le: null, date_effet: '2026-01-01', signee_le: '' })).toBeNull()
    expect(avisDeLaSignatureApresLEffet({ acceptee_le: null, date_effet: '2026-01-01', signee_le: null })).toBeNull()
    expect(avisDeLaSignatureApresLEffet({ acceptee_le: null, date_effet: null, signee_le: '2026-03-01' })).toBeNull()
    expect(avisDeLaSignatureApresLEffet({ acceptee_le: null, date_effet: '2026-01-01', signee_le: '2026-3-1' })).toBeNull()
  })

  it('sans papier signé, le jour de l’acceptation à Paris (un instant du soir UTC est le lendemain à Paris)', () => {
    expect(jourDeLAcceptation({ acceptee_le: '2025-12-31T23:30:00Z', signee_le: null })).toBe('2026-01-01')
    expect(avisDeLaSignatureApresLEffet({ acceptee_le: '2025-12-31T23:30:00Z', date_effet: '2026-01-01', signee_le: null })).toBeNull()
    expect(avisDeLaSignatureApresLEffet({ acceptee_le: '2026-01-01T23:30:00Z', date_effet: '2026-01-01', signee_le: null }))
      .toContain('Signée le 02/01/2026')
  })
})

describe('les dossiers sans lettre en vigueur', () => {
  const dossiers = [{ id: A, nom: 'Alpha fictif' }, { id: B, nom: 'Bêta fictif' }]

  it('une lettre en vigueur couvre son dossier ; un dossier sans lettre se dit « aucune lettre », dans l’ordre reçu', () => {
    expect(dossiersSansLettreEnVigueur(dossiers, [lettre()], '2026-06-01', new Set())).toEqual([{ id: B, nom: 'Bêta fictif', constat: 'aucune lettre' }])
    expect(dossiersSansLettreEnVigueur(dossiers, [], '2026-06-01', new Set()).map((d) => d.nom)).toEqual(['Alpha fictif', 'Bêta fictif'])
  })

  it('chaque état de la dernière lettre se dit, la plus récemment créée l’emportant', () => {
    const constat = (l: LettreLue & { cree_le: string }, jour = '2026-06-01') =>
      dossiersSansLettreEnVigueur([dossiers[0]], [l], jour, new Set())[0]?.constat
    expect(constat(lettre({ proposee_le: null, acceptee_le: null }))).toBe('une lettre en brouillon')
    expect(constat(lettre({ acceptee_le: null }))).toBe('une lettre proposée le 10/12/2025, sans réponse')
    expect(constat(lettre({ date_effet: '2026-09-01', fin_initiale: '2027-08-31' }))).toBe('une lettre acceptée, d’effet le 01/09/2026')
    expect(constat(lettre({ reconduction_tacite: false }), '2027-02-01')).toBe('la dernière lettre a pris fin le 31/12/2026, sans reconduction')
    expect(constat(lettre({ retiree_le: '2026-04-01T10:00:00Z', fin_au: '2026-04-30' }))).toBe('la dernière lettre est résiliée au 30/04/2026')
    expect(constat(lettre({ acceptee_le: null, refusee_le: '2025-12-20T10:00:00Z' }))).toBe('la dernière lettre a été refusée')
    expect(constat(lettre({ acceptee_le: null, retiree_le: '2025-12-20T10:00:00Z' }))).toBe('la dernière lettre a été retirée')
    const ancienne = lettre({ id: 'l0', acceptee_le: null, refusee_le: '2025-11-20T10:00:00Z', cree_le: '2025-11-01T10:00:00Z' })
    const recente = lettre({ id: 'l2', proposee_le: null, acceptee_le: null, cree_le: '2026-02-01T10:00:00Z' })
    expect(dossiersSansLettreEnVigueur([dossiers[0]], [recente, ancienne], '2026-06-01', new Set())[0].constat).toBe('une lettre en brouillon')
  })

  // LM-CONSERVES-Q1 (A), 14/12/2026 : un client parti, son dossier conservé dix ans, n'attend plus de mission.
  it('un dossier conservé n’y entre pas, avec ou sans lettre', () => {
    expect(dossiersSansLettreEnVigueur(dossiers, [], '2026-06-01', new Set([A]))).toEqual([{ id: B, nom: 'Bêta fictif', constat: 'aucune lettre' }])
    expect(dossiersSansLettreEnVigueur(dossiers, [lettre({ reconduction_tacite: false })], '2027-02-01', new Set([A, B]))).toEqual([])
  })

  it('une lettre d’un autre dossier ne couvre rien ici', () => {
    expect(dossiersSansLettreEnVigueur([dossiers[1]], [lettre()], '2026-06-01', new Set())).toEqual([{ id: B, nom: 'Bêta fictif', constat: 'aucune lettre' }])
  })
})

describe('la ligne du tableau de bord (OEC9-Q3 (A))', () => {
  it('se tait sur zéro, s’accorde au-delà', () => {
    expect(phraseDesDossiersSansLettre(0)).toBeNull()
    expect(phraseDesDossiersSansLettre(1)).toMatch(/^1 dossier sans lettre de mission en vigueur aujourd’hui — .*art\. 24\)\.$/)
    expect(phraseDesDossiersSansLettre(3)).toMatch(/^3 dossiers sans lettre de mission en vigueur aujourd’hui/)
  })
})

describe('le réexamen d’une mission reconduite tacitement (OEC9-Q1 (A))', () => {
  const dossiers = [{ id: A, nom: 'Alpha fictif' }]
  it('dit la lettre reconduite du jour de son anniversaire pendant trente jours, puis se tait', () => {
    const l = lettre({ date_effet: '2025-03-15', fin_initiale: '2026-03-14' })
    expect(lettresAReexaminer(dossiers, [l], '2027-03-14')).toEqual([])
    expect(lettresAReexaminer(dossiers, [l], '2027-03-15')).toEqual([{ id: 'l1', nom: 'Alpha fictif', anniversaire: '2027-03-15' }])
    expect(lettresAReexaminer(dossiers, [l], '2027-04-13')).toHaveLength(1)
    expect(lettresAReexaminer(dossiers, [l], '2027-04-14')).toEqual([])
  })
  it('rien avant la fin initiale, rien sans reconduction tacite, rien d’une lettre résiliée', () => {
    const l = lettre({ date_effet: '2026-01-01', fin_initiale: '2026-12-31' })
    expect(lettresAReexaminer(dossiers, [l], '2026-01-05')).toEqual([])
    expect(lettresAReexaminer(dossiers, [l], '2027-01-05')).toEqual([{ id: 'l1', nom: 'Alpha fictif', anniversaire: '2027-01-01' }])
    expect(lettresAReexaminer(dossiers, [lettre({ ...l, reconduction_tacite: false })], '2027-01-05')).toEqual([])
    expect(lettresAReexaminer(dossiers, [lettre({ ...l, fin_au: '2027-01-02' })], '2027-01-05')).toEqual([])
  })
  it('un anniversaire de fin décembre se dit encore en janvier ; le 29 février tombe le 28', () => {
    const decembre = lettre({ date_effet: '2025-12-20', fin_initiale: '2026-12-19' })
    expect(lettresAReexaminer(dossiers, [decembre], '2028-01-10')).toEqual([{ id: 'l1', nom: 'Alpha fictif', anniversaire: '2027-12-20' }])
    const bissextile = lettre({ date_effet: '2024-02-29', fin_initiale: '2025-02-27' })
    expect(lettresAReexaminer(dossiers, [bissextile], '2027-02-28')).toEqual([{ id: 'l1', nom: 'Alpha fictif', anniversaire: '2027-02-28' }])
  })
})
