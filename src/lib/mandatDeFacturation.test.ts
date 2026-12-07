import { describe, expect, it } from 'vitest'
import type { LettreSansMontant, LectureDesMissions } from './lettresDeMissionVue'
import type { LectureDuMandataire } from './mentionsFigeesVue'
import { avisDuMandatDeFacturation, SOURCE_DU_MANDAT_DE_FACTURATION } from './mandatDeFacturation'

// LE MANDAT DE FACTURATION DIT À LA VALIDATION PAR LE CABINET (comparaison n° 9, OEC-033 ; FAC-091). Données FICTIVES.

const A = 'a0000000-0000-4000-8000-000000000001'
const B = 'b0000000-0000-4000-8000-000000000001'
const LU: LectureDuMandataire = { etat: 'lu', nom: 'Cabinet fictif' }
const lettre = (p: Partial<LettreSansMontant> = {}): LettreSansMontant => ({
  id: 'l1', remplace_id: null, dossier_client_id: A, missions: ['tenue_comptable', 'facturation_au_nom_du_client'],
  date_effet: '2026-01-01', fin_initiale: '2026-12-31', reconduction_tacite: true, proposee_le: '2025-12-10T10:00:00Z',
  acceptee_le: '2025-12-15T10:00:00Z', refusee_le: null, retiree_le: null, fin_au: null, ...p,
})
const lue = (lettres: LettreSansMontant[]): LectureDesMissions => ({ etat: 'lue', dossierClientId: A, lettres })
const avis = (missions: LectureDesMissions | null, dateEmission = '2026-03-10', mandataire: LectureDuMandataire | null = LU) =>
  avisDuMandatDeFacturation({ mandataire, missions, dossierId: A, dateEmission, piece: 'facture' })

describe('le mandat de facturation à la validation par le cabinet', () => {
  it('une lettre en vigueur à la date d’émission qui porte la mission : rien', () => {
    expect(avis(lue([lettre()]))).toBeNull()
  })

  it('aucune lettre, ou une lettre en vigueur sans la mission : l’avis, sa date et sa source, sans refus', () => {
    const attendu = 'Aucune lettre de mission en vigueur le 10/03/2026 ne porte la mission « Facturation au nom et pour le compte '
      + 'du client », ni donc la clause « Mandat de facturation » : le cabinet facture ici au nom du client sur un mandat que '
      + `l’application ne connaît pas (${SOURCE_DU_MANDAT_DE_FACTURATION}). La facture se valide quand même.`
    expect(avis(lue([]))).toBe(attendu)
    expect(avis(lue([lettre({ missions: ['tenue_comptable'] })]))).toBe(attendu)
  })

  it('la lettre se juge à la date d’émission : d’effet plus tard, résiliée avant, échue, proposée sans réponse, d’un autre dossier', () => {
    expect(avis(lue([lettre({ date_effet: '2026-04-01' })]))).toContain('10/03/2026')
    expect(avis(lue([lettre({ date_effet: '2026-04-01' })]), '2026-04-01')).toBeNull()
    expect(avis(lue([lettre({ retiree_le: '2026-02-01T10:00:00Z', fin_au: '2026-02-28' })]))).not.toBeNull()
    expect(avis(lue([lettre({ reconduction_tacite: false, fin_initiale: '2026-02-28' })]))).not.toBeNull()
    expect(avis(lue([lettre({ acceptee_le: null })]))).not.toBeNull()
    expect(avis(lue([lettre({ dossier_client_id: B })]))).not.toBeNull()
  })

  it('un avenant accepté remplace la lettre : c’est le sien qui compte', () => {
    const sansLaMission = lettre({ id: 'l2', remplace_id: 'l1', missions: ['tenue_comptable'], date_effet: '2026-03-01' })
    expect(avis(lue([lettre(), sansLaMission]))).not.toBeNull()
    expect(avis(lue([lettre(), sansLaMission]), '2026-02-15')).toBeNull()
  })

  it('une lecture refusée, fermée ou illisible : le mandat n’est pas vérifié, jamais « aucune lettre »', () => {
    expect(avis({ etat: 'illisible', dossierClientId: A, motif: 'réseau' }))
      .toBe('Les lettres de mission de ce dossier ne se lisent pas (réseau) : le mandat de facturation n’est pas vérifié.')
    expect(avis({ etat: 'refusee', dossierClientId: A, motif: 'Accès refusé à ce dossier.' })).toContain('n’est pas vérifié')
    expect(avis({ etat: 'fermee', dossierClientId: A })).toContain('ne s’ouvrent pas à ce compte')
  })

  it('se tait : missions pas revenues ou d’un autre dossier, aucun dossier du cabinet désigné, date illisible', () => {
    expect(avis(null)).toBeNull()
    expect(avis({ etat: 'lue', dossierClientId: B, lettres: [] })).toBeNull()
    expect(avis({ etat: 'sansDossierDuCabinet', dossierClientId: A })).toBeNull()
    expect(avis(lue([]), '')).toBeNull()
    expect(avis(lue([]), '2026-3-10')).toBeNull()
  })

  it('se tait sans mandataire figé : le dossier du cabinet, un mandataire illisible ou pas encore lu', () => {
    expect(avis(lue([]), '2026-03-10', { etat: 'sans_mandat' })).toBeNull()
    expect(avis(lue([]), '2026-03-10', { etat: 'illisible', motif: 'x' })).toBeNull()
    expect(avis(lue([]), '2026-03-10', null)).toBeNull()
  })
  it('l’avoir reçoit le même avis, à ses mots (OEC9-Q4 (C))', () => {
    const texte = avisDuMandatDeFacturation({ mandataire: LU, missions: lue([]), dossierId: A, dateEmission: '2026-03-10', piece: 'avoir' })
    expect(texte).toMatch(/^Aucune lettre de mission en vigueur le 10\/03\/2026 .* L’avoir se valide quand même\.$/)
    expect(avisDuMandatDeFacturation({ mandataire: LU, missions: null, dossierId: A, dateEmission: '2026-03-10', piece: 'avoir' })).toBeNull()
  })
})
