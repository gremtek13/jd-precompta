import { describe, expect, it, vi } from 'vitest'
import {
  confronterLesCumulsApresLaValidation, detailDesCumulsApresLaValidation, type DemandeDeLaConfrontationDesCumuls,
} from './cumulsApresLaValidationConfrontes'
import { formatMoney } from './format'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { SORTIES_ABSENTES } from './sortieDImmobilisation'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import type { ANouveau, EcritureBrouillon, Immobilisation, NatureImmobilisation } from './types'

// BIENREPRIS4-Q1 (A) : le cumul de l'ancien tableau d'un bien oublié à la reprise, inscrit après la validation, confronté au compte 28
// des écritures à la frontière. Le dossier : ouvert le 01/01/2025, 2025 validé.
//   - « Échographe », oublié : 6 000 €, cinq ans depuis le 01/07/2022, l'ancien tableau arrête 3 600 € au 31/12/2025 ; l'ancienne
//     balance portait 3 000 € pour lui au 31/12/2024 ;
//   - « Ordinateur », au registre depuis la reprise : 3 000 €, trois ans depuis le 01/01/2024 — 1 000 € dans la balance reprise, la
//     dotation 2025 de 1 000 € passée et validée.
// Le 281830 aux écritures : 4 000 € repris + 1 000 € de 2025 = 5 000 € ; au registre : 3 600 + 2 000 = 5 600 € ; écart 600 €, la
// dotation de 2025 de l'échographe que l'ancien tableau porte et que les écritures n'ont jamais eue.

const drapeau = vi.hoisted(() => ({ leve: true }))
vi.mock('./bienReprisApresLaValidationDrapeau', () => ({ get BIEN_REPRIS_APRES_LA_VALIDATION_PREVU() { return drapeau.leve } }))

const NATURES: NatureImmobilisation[] = [
  { id: 'n-mat', dossier_id: null, libelle: 'Matériel', duree_annees_defaut: 5, ordre: 1, compte_immobilisation: '218300' },
  { id: 'n-med', dossier_id: null, libelle: 'Médical', duree_annees_defaut: 5, ordre: 2, compte_immobilisation: '215400' },
]
const bien = (o: Partial<Immobilisation>): Immobilisation => ({
  id: 'b', dossier_id: 'd1', piece_id: null, nature_id: 'n-mat', libelle: 'Bien', valeur: 1000, date_acquisition: '2024-01-01',
  date_mise_en_service: null, duree_annees: 5, created_at: '2025-01-10T09:00:00Z', ...o,
})
const ECHOGRAPHE = bien({
  id: 'echo', libelle: 'Échographe', valeur: 6000, date_acquisition: '2022-07-01', cumul_repris: 3600, cumul_repris_au: '2025-12-31',
})
const ORDINATEUR = bien({ id: 'ordi', piece_id: 'p-ordi', libelle: 'Ordinateur', valeur: 3000, duree_annees: 3, date_acquisition: '2024-01-01' })
const an = (compte: string, montant: number, sens: 'debit' | 'credit' = 'credit', date = '2025-01-01') =>
  ({ date, compte, sens, montant }) as Pick<ANouveau, 'date' | 'compte' | 'sens' | 'montant'>
const ligne = (compte: string, montant: number, date = '2025-12-31', sens: 'debit' | 'credit' = 'credit') =>
  ({ date, compte, sens, montant }) as Pick<EcritureBrouillon, 'date' | 'compte' | 'sens' | 'montant'>
const demande = (o: Partial<DemandeDeLaConfrontationDesCumuls> = {}): DemandeDeLaConfrontationDesCumuls => ({
  immobilisations: [ECHOGRAPHE, ORDINATEUR], natures: NATURES, reprise: [an('281830', 4000), an('512000', 10, 'debit')],
  ecritures: [ligne('281830', 1000), ligne('681100', 1000, '2025-12-31', 'debit')], frontiere: '2025-12-31', sorties: SORTIES_ABSENTES,
  plan: PLAN_PAR_DEFAUT, ...o,
})
const ecarts = (o: Partial<DemandeDeLaConfrontationDesCumuls> = {}) =>
  confronterLesCumulsApresLaValidation(demande(o))?.ecarts.map((e) => [e.compte, e.biens, e.registreCentimes, e.ecrituresCentimes, e.ecartCentimes])
const sortie = (immobilisation_id: string, date_sortie: string): SortieEnBase => ({
  id: `s-${immobilisation_id}`, dossier_id: 'd1', immobilisation_id, nature: 'mise_au_rebut', date_sortie, prix: 0, quote_part_numerateur: 1,
  quote_part_denominateur: 1, base_deductible: null, annees_sous_bareme: [], deduits_du_cumul_repris: null, exoneration_numerateur: null,
  exoneration_denominateur: null, modifiee_le: '',
})

describe('le cumul d’un bien oublié à la reprise confronté au compte 28 (BIENREPRIS4-Q1 (A))', () => {
  it('l’écart : la dotation de 2025 que l’ancien tableau porte et que les écritures n’ont pas, 600 €', () => {
    expect(ecarts()).toEqual([['281830', ['Échographe'], 560000, 500000, 60000]])
  })

  it('un bien que l’ancienne balance ne portait pas non plus : tout son cumul, 3 600 €', () => {
    expect(ecarts({ reprise: [an('281830', 1000)] })).toEqual([['281830', ['Échographe'], 560000, 200000, 360000]])
  })

  it('les écritures : l’ouverture et le brouillon jusqu’à la frontière, sur ce compte seul ; le registre sous son seul compte', () => {
    // Une ligne d'après la frontière, une d'avant l'ouverture, une autre compte : aucune ne compte.
    expect(ecarts({ ecritures: [ligne('281830', 1000), ligne('281830', 1200, '2026-12-31'), ligne('281830', 50, '2024-12-31'), ligne('281540', 70)] }))
      .toEqual([['281830', ['Échographe'], 560000, 500000, 60000]])
    // Un à-nouveau d'un autre jour que l'ouverture (un report d'après) ne compte pas deux fois.
    expect(ecarts({ reprise: [an('281830', 4000), an('281830', 5000, 'credit', '2026-01-01')] })).toEqual([['281830', ['Échographe'], 560000, 500000, 60000]])
    // Un débit réduit le compte : une écriture de sortie au 28.
    expect(ecarts({ ecritures: [ligne('281830', 1000), ligne('281830', 300, '2025-06-30', 'debit')] })).toEqual([['281830', ['Échographe'], 560000, 470000, 90000]])
    // Un bien d'un autre compte n'entre pas au registre du 281830.
    expect(ecarts({ immobilisations: [ECHOGRAPHE, ORDINATEUR, bien({ id: 'f', nature_id: 'n-med', valeur: 9000 })] }))
      .toEqual([['281830', ['Échographe'], 560000, 500000, 60000]])
  })

  it('la reprise sous un autre numéro que l’application range au même compte compte avec lui', () => {
    expect(ecarts({ reprise: [an('28183', 4000)] })).toEqual([['281830', ['Échographe'], 560000, 500000, 60000]])
  })

  it('un bien sorti à la frontière ou avant n’est plus au registre ; après, il y est', () => {
    expect(ecarts({ sorties: { etat: 'lues', sorties: [sortie('ordi', '2025-12-31')] } })).toEqual([['281830', ['Échographe'], 360000, 500000, -140000]])
    expect(ecarts({ sorties: { etat: 'lues', sorties: [sortie('ordi', '2026-03-01')] } })).toEqual([['281830', ['Échographe'], 560000, 500000, 60000]])
  })

  it('moins d’un euro, rien ; un euro, l’écart', () => {
    expect(ecarts({ ecritures: [ligne('281830', 1599.01)] })).toEqual([])
    expect(ecarts({ ecritures: [ligne('281830', 1599)] })).toEqual([['281830', ['Échographe'], 560000, 559900, 100]])
  })

  it('se tait le drapeau baissé, sans exercice validé, sans reprise, sans bien oublié ; et range à part un bien sans nature', () => {
    drapeau.leve = false
    expect(confronterLesCumulsApresLaValidation(demande())).toBeNull()
    drapeau.leve = true
    expect(confronterLesCumulsApresLaValidation(demande({ frontiere: null }))).toBeNull()
    expect(confronterLesCumulsApresLaValidation(demande({ reprise: [] }))).toBeNull()
    // Le cumul d'hier, à la veille de l'ouverture, n'est pas celui d'un bien oublié : la confrontation d'IMMO-Q1 le juge.
    expect(confronterLesCumulsApresLaValidation(demande({ immobilisations: [{ ...ECHOGRAPHE, cumul_repris_au: '2024-12-31' }, ORDINATEUR] }))).toBeNull()
    // Un bien qui a sa pièce n'est pas un bien oublié.
    expect(confronterLesCumulsApresLaValidation(demande({ immobilisations: [{ ...ECHOGRAPHE, piece_id: 'p' }, ORDINATEUR] }))).toBeNull()
    const sansNature = confronterLesCumulsApresLaValidation(demande({ immobilisations: [{ ...ECHOGRAPHE, nature_id: null }, ORDINATEUR] }))
    expect(sansNature).toEqual({ date: '2025-12-31', ecarts: [], biensSansCompte: [{ ...ECHOGRAPHE, nature_id: null }] })
  })

  it('le détail nomme le compte, le bien, ses deux cumuls et ce que l’écart veut dire', () => {
    const c = confronterLesCumulsApresLaValidation(demande())!
    expect(detailDesCumulsApresLaValidation(c)).toBe(
      `Au 31/12/2025, 281830 (« Échographe ») : registre ${formatMoney(5600)}, compte aux écritures ${formatMoney(5000)}, écart ${formatMoney(600)} `
      + '(le compte 28 en dessous). Le cumul saisi est celui de l’ancien tableau d’amortissement : la dotation des exercices validés que '
      + 'l’écart représente n’a jamais été passée aux écritures, elle ne se déduira plus, et le compte 28 ne rejoindra pas la valeur du '
      + 'bien en fin de plan. L’écart comprend aussi celui de tout autre bien du même compte. Rien ne change d’office.')
  })
})
