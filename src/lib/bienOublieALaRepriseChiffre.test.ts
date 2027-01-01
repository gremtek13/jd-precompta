import { describe, expect, it, vi } from 'vitest'
import { dotationAEcrire, dotationAEcrireAvecSortie, dotationDansLeCumulRepris, planAmortissement } from './amortissements'
import { horsDesLignesDeLaSortie } from './concordance2035'
import { confronterLesCumulsApresLaValidation, type DemandeDeLaConfrontationDesCumuls } from './cumulsApresLaValidationConfrontes'
import { ecritureDeLaSortie, type ComptesDeLaSortie } from './ecrituresDeLaSortie'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { dotationDeLExerciceAvecSortie, sortieAJugerDeLaLigne, sortieDUnBien } from './sortieDImmobilisation'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import type { ANouveau, EcritureBrouillon, Immobilisation, NatureImmobilisation } from './types'

// BIENREPRIS142-levee : LA VIE ENTIÈRE D'UN BIEN OUBLIÉ À LA REPRISE, CHIFFRÉE À LA MAIN (simulation de la levée du 01/01/2027). Le
// cas que les tests voisins n'enchaînent pas : un cumul CORRIGÉ après la validation, une année pleine de dotation, la validation de
// cette année, puis une cession l'année d'après, et le compte 28 à chaque frontière. Le dossier : ouvert le 01/01/2025, sa balance
// reprise porte le bien (215400 au débit, 12 000 €) et son ancien cumul au 31/12/2024 (281540 au crédit, 2 400 €) ; 2025 validé sans
// que le bien soit au registre, donc sans sa dotation 2025.
//   - Le bien : 12 000 €, cinq ans, acquis et mis en service le 01/01/2024, l'ancien tableau à 2 400 € par an. Inscrit en 2026 avec
//     son cumul au 31/12/2025, saisi 4 800 €, puis corrigé à 5 000 € avant la validation de 2026 (la n° 142 et `garder_cumul_repris`
//     le permettent : l'essai, étape 5c).
//   - Le plan continué depuis le cumul (30/360) : rang(01/01/2024) = 728 640, rang(31/12/2025) = 729 359 ; restent 360 × 5 − 720 =
//     1 080 jours. La dotation 2026 = (12 000 − 5 000) × 360 ÷ 1 080 = 2 333,33 € (le cumul s'arrondit, pas l'annuité : 7 333,33 au
//     31/12/2026). Avec 4 800 € : 7 200 × 360 ÷ 1 080 = 2 400 €.
//   - La cession le 15/06/2027 pour 3 000 € : la veille est au rang 729 883, 524 jours après le cumul. Pratiqués à la veille =
//     5 000 + 7 000 × 524 ÷ 1 080 = 8 396,30 € (arrondi du cumul) ; complément 2027 = 8 396,30 − 7 333,33 = 1 062,97 € ; valeur nette
//     = 3 603,70 € ; moins-value 603,70 €, à court terme (bien amortissable, CGI art. 39 duodecies, 2 ; BOI-BIC-PVMV-20-10).
//   - L'écriture : 681100 D 1 062,97 / 281540 C 1 062,97 / 281540 D 8 396,30 / 657000 D 3 603,70 / 215400 C 12 000 — 13 062,97 € de
//     chaque côté. Le prix encaissé au relevé va au 757 par le classement du mouvement, hors de cette écriture (trésorerie).
//   - Le compte 28 aux écritures : 2 400 (repris) + 2 333,33 (2026) + 1 062,97 − 8 396,30 = −2 600 € : DÉBITEUR. La dotation 2025
//     (2 400 €) et la correction (200 €) ne sont jamais passées. L'attention le dit à chaque frontière — 2 600 € —, et encore après la
//     sortie ; une écriture libre qui porte le 281540 de 2 600 € la fait taire, et la sortie solde alors le compte à zéro.
// Les fonctions de la base rendent les mêmes montants (réplique à 352, `dotation_amortissement_continue` et
// `amortissement_cumule_continue_centimes` : 2 333,33, 2 400,00, 733 333, 839 630, 829 333 centimes).

const drapeau = vi.hoisted(() => ({ leve: true }))
vi.mock('./bienReprisApresLaValidationDrapeau', () => ({ get BIEN_REPRIS_APRES_LA_VALIDATION_PREVU() { return drapeau.leve } }))

const OUVERTURE = '2025-01-01'
const NATURE: NatureImmobilisation = { id: 'n-med', dossier_id: null, libelle: 'Médical', duree_annees_defaut: 5, ordre: 1, compte_immobilisation: '215400' }
const COMPTES: ComptesDeLaSortie = {
  dotations_amortissements: '681100', exploitant: '108000', valeur_des_immobilisations_cedees: '657000',
  produits_des_cessions: '757000', creances_sur_cessions: '462000',
}
const bien = (cumul: number): Immobilisation => ({
  id: 'oublie', dossier_id: 'd1', piece_id: null, nature_id: 'n-med', libelle: 'Appareil oublié', valeur: 12000,
  date_acquisition: '2024-01-01', date_mise_en_service: '2024-01-01', duree_annees: 5, created_at: '2026-02-01T09:00:00Z',
  cumul_repris: cumul, cumul_repris_au: '2025-12-31',
})
const SORTIE: SortieEnBase = {
  id: 's1', dossier_id: 'd1', immobilisation_id: 'oublie', nature: 'cession', date_sortie: '2027-06-15', prix: 3000,
  quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: null, annees_sous_bareme: [], deduits_du_cumul_repris: null,
  exoneration_numerateur: null, exoneration_denominateur: null, modifiee_le: '2027-06-20T10:00:00Z',
}
const REPRISE: Pick<ANouveau, 'date' | 'compte' | 'sens' | 'montant'>[] = [
  { date: OUVERTURE, compte: '215400', sens: 'debit', montant: 12000 }, { date: OUVERTURE, compte: '281540', sens: 'credit', montant: 2400 },
]
type Ligne = Pick<EcritureBrouillon, 'date' | 'compte' | 'sens' | 'montant'>
const DOTATION_2026: Ligne[] = [
  { date: '2026-12-31', compte: '681100', sens: 'debit', montant: 2333.33 }, { date: '2026-12-31', compte: '281540', sens: 'credit', montant: 2333.33 },
]
const ecritureDeCession = (b: Immobilisation) => {
  const r = ecritureDeLaSortie({
    sortie: sortieAJugerDeLaLigne(b, SORTIE), libelleDuBien: b.libelle, compteImmobilisation: '215400', mode: 'tresorerie',
    ouverture: OUVERTURE, frontiere: '2026-12-31', aujourdhui: '2027-07-10', comptes: COMPTES,
  })
  if (r.refus !== null) throw new Error(r.refus)
  return r.lignes
}
const SORTIES_LUES = { etat: 'lues', sorties: [SORTIE] } as const
const AUCUNE_SORTIE = { etat: 'lues', sorties: [] } as const
const ecartsAu = (frontiere: string, ecritures: Ligne[], sorties: DemandeDeLaConfrontationDesCumuls['sorties'] = AUCUNE_SORTIE) =>
  confronterLesCumulsApresLaValidation({
    immobilisations: [bien(5000)], natures: [NATURE], reprise: REPRISE, ecritures, frontiere, sorties, plan: PLAN_PAR_DEFAUT,
  })?.ecarts.map((e) => [e.compte, e.registreCentimes, e.ecrituresCentimes, e.ecartCentimes]) ?? 'muette'

describe('le plan continue depuis le cumul corrigé après la validation', () => {
  it('2025, dans le cumul, ne s’écrit pas ; 2026 au plan continué : 2 333,33 € (2 400 € avec le cumul d’avant la correction)', () => {
    expect([2025, 2026].map((a) => dotationDansLeCumulRepris(bien(5000), a))).toEqual([true, false])
    expect([2025, 2026, 2027, 2028].map((a) => dotationAEcrire(bien(5000), a, OUVERTURE))).toEqual([0, 2333.33, 2333.34, 2333.33])
    expect(planAmortissement(bien(5000)).map((l) => l.cumul)).toEqual([7333.33, 9666.67, 12000])
    expect([2026, 2027, 2028].map((a) => dotationAEcrire(bien(4800), a, OUVERTURE))).toEqual([2400, 2400, 2400])
  })
})

describe('la cession du 15/06/2027, 2026 validé', () => {
  it('le complément, les pratiqués, la valeur nette, la moins-value à court terme', () => {
    const j = sortieDUnBien(sortieAJugerDeLaLigne(bien(5000), SORTIE))
    expect(j.refus).toBeNull()
    expect(j.sortie && [j.sortie.dotationDeLAnnee, j.sortie.amortissementsPratiques, j.sortie.valeurNette, j.sortie.resultat,
      j.sortie.courtTerme, j.sortie.longTerme]).toEqual([106297, 839630, 360370, -60370, -60370, 0])
    // La dotation de l'année de la sortie, jusqu'à la veille, compte en CH ; elle est dans l'écriture de la sortie : aucune dotation
    // du 31 décembre ne se réclame en plus.
    expect(dotationDeLExerciceAvecSortie(bien(5000), 2027, '2027-06-15')).toBe(1062.97)
    expect(dotationAEcrireAvecSortie(bien(5000), 2027, OUVERTURE, '2027-06-15')).toBe(0)
  })

  it('l’écriture de la sortie, équilibrée au centime : 13 062,97 € de chaque côté', () => {
    const lignes = ecritureDeCession(bien(5000))
    expect(lignes.map((l) => [l.compte, l.sens, l.montant])).toEqual([
      ['681100', 'debit', 1062.97], ['281540', 'credit', 1062.97], ['281540', 'debit', 8396.3], ['657000', 'debit', 3603.7],
      ['215400', 'credit', 12000],
    ])
    const total = (sens: 'debit' | 'credit') => lignes.filter((l) => l.sens === sens).reduce((t, l) => t + Math.round(l.montant * 100), 0)
    expect([total('debit'), total('credit')]).toEqual([1306297, 1306297])
  })

  it('la concordance : la valeur nette au 657 dite à part, −3 603,70 €', () => {
    const hors = horsDesLignesDeLaSortie(SORTIE, bien(5000), OUVERTURE, '2026-12-31', { valeurNette: '657000', produits: '757000' })
    expect(hors && [...hors]).toEqual([['657000', -360370]])
  })
})

describe('le compte 28 confronté au registre, à chaque frontière', () => {
  it('2 600 € d’écart au 31/12/2025, au 31/12/2026, et encore après la sortie : le compte 28 reste débiteur', () => {
    const apresLaSortie = [...DOTATION_2026, ...ecritureDeCession(bien(5000)).map((l) => ({ ...l, date: '2027-06-15' }))]
    expect(ecartsAu('2025-12-31', [])).toEqual([['281540', 500000, 240000, 260000]])
    expect(ecartsAu('2026-12-31', DOTATION_2026)).toEqual([['281540', 733333, 473333, 260000]])
    expect(ecartsAu('2027-12-31', apresLaSortie, SORTIES_LUES)).toEqual([['281540', 0, -260000, 260000]])
  })

  it('une écriture libre qui porte le 281540 de 2 600 € fait taire l’attention, et la sortie solde le compte à zéro', () => {
    const regularisation: Ligne[] = [{ date: '2026-03-31', compte: '281540', sens: 'credit', montant: 2600 }]
    const apresLaSortie = [...regularisation, ...DOTATION_2026, ...ecritureDeCession(bien(5000)).map((l) => ({ ...l, date: '2027-06-15' }))]
    expect(ecartsAu('2026-12-31', [...regularisation, ...DOTATION_2026])).toEqual([])
    expect(ecartsAu('2027-12-31', apresLaSortie, SORTIES_LUES)).toEqual([])
  })
})

describe('le drapeau baissé', () => {
  it('le cumul daté du 31/12/2025 se refuse à la sortie, et l’attention se tait', () => {
    drapeau.leve = false
    try {
      expect(() => ecritureDeCession(bien(5000))).toThrow('Le cumul repris de ce bien est daté du 31/12/2025')
      expect(ecartsAu('2026-12-31', DOTATION_2026)).toBe('muette')
    } finally {
      drapeau.leve = true
    }
  })
})
