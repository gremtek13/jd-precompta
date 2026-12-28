import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { refusDuCumulReprisSelon } from './amortissements'
import { horsDesLignesDeLaSortie } from './concordance2035'
import { ecritureDeLaSortie, type ComptesDeLaSortie, type DemandeDeLEcritureDeLaSortie } from './ecrituresDeLaSortie'
import { PLAN_PAR_DEFAUT, type PlanComptable } from './planComptable'
import { sortieAJugerDeLaLigne } from './sortieDImmobilisation'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import { sortiesQuiRetiennentLaValidation } from './sortiesDeLaValidation'
import type { Immobilisation, NatureImmobilisation } from './types'

// BIENREPRIS2-Q1 (B) : L'ÉCRITURE D'UNE SORTIE ET LA CONCORDANCE RECONNAISSENT LE CUMUL D'UN BIEN OUBLIÉ À LA REPRISE, comme la base de
// la préparée n° 142 (`ecrire_sortie_d_immobilisation` et `garder_sorties_a_la_validation` : un cumul daté d'un autre jour que la
// veille de l'ouverture ne se refuse plus quand `cumul_repris_apres_la_validation` le dit). Les deux états du drapeau, le cas de
// l'essai supabase/essais/bienReprisApresLaValidation.sql : un bien de 6 000 €, cinq ans depuis le 01/07/2022, dossier ouvert le
// 01/01/2025, inscrit après la validation de 2025 avec 3 600 € de cumul au 31/12/2025, mis au rebut le 01/07/2026.
//   - le complément de dotation de 2026 jusqu'à la veille : la valeur nette restante (2 400 €) × 180 jours ÷ les 540 jours qui
//     restent du plan après le cumul = 800 € ;
//   - les amortissements pratiqués à la veille : 3 600 + 800 = 4 400 € ; la valeur nette au 657 : 6 000 − 4 400 = 1 600 €.

const drapeau = vi.hoisted(() => ({ leve: false }))
vi.mock('./bienReprisApresLaValidationDrapeau', () => ({ get BIEN_REPRIS_APRES_LA_VALIDATION_PREVU() { return drapeau.leve } }))

const OUVERTURE = '2025-01-01'
const FRONTIERE = '2025-12-31'
const COMPTES: ComptesDeLaSortie = {
  dotations_amortissements: '681100', exploitant: '108000', valeur_des_immobilisations_cedees: '657000',
  produits_des_cessions: '757000', creances_sur_cessions: '462000',
}
const AVEC_LES_ROLES: PlanComptable = {
  ...PLAN_PAR_DEFAUT, valeur_des_immobilisations_cedees: '657000', produits_des_cessions: '757000', creances_sur_cessions: '462000',
}
const NATURE = { id: 'n1', compte_immobilisation: '218300' } as NatureImmobilisation
const bien = (o: Partial<Immobilisation> = {}): Immobilisation => ({
  id: 'b1', dossier_id: 'd1', piece_id: null, nature_id: 'n1', libelle: 'Bien oublié', valeur: 6000, date_acquisition: '2022-07-01',
  date_mise_en_service: '2022-07-01', duree_annees: 5, created_at: '2026-01-05T10:00:00Z', cumul_repris: 3600,
  cumul_repris_au: FRONTIERE, ...o,
})
const SORTIE: SortieEnBase = {
  id: 's1', dossier_id: 'd1', immobilisation_id: 'b1', nature: 'mise_au_rebut', date_sortie: '2026-07-01', prix: 0,
  quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: null, annees_sous_bareme: [], deduits_du_cumul_repris: null,
  exoneration_numerateur: null, exoneration_denominateur: null, modifiee_le: '2026-07-02T10:00:00Z',
}
const demande = (b: Immobilisation, frontiere: string | null): DemandeDeLEcritureDeLaSortie => ({
  sortie: sortieAJugerDeLaLigne(b, SORTIE), libelleDuBien: b.libelle, compteImmobilisation: '218300', mode: 'tresorerie',
  ouverture: OUVERTURE, frontiere, aujourdhui: '2026-12-10', comptes: COMPTES,
})
const lignes = (b: Immobilisation, frontiere: string | null) => {
  const r = ecritureDeLaSortie(demande(b, frontiere))
  return r.refus ?? r.lignes.map((l) => [l.compte, l.sens, l.montant])
}
const REFUS_D_HIER = 'Le cumul repris de ce bien est daté du 31/12/2025 : l’ouverture du dossier, le 01/01/2025, en demande un au 31/12/2024.'
const CONCORDANCE = { valeurNette: '657000', produits: '757000' }
const etatsALaValidation = (anneesValidees: number[]) => sortiesQuiRetiennentLaValidation({
  annee: 2026, sorties: { etat: 'lues', sorties: [SORTIE] }, anneesValidees, immobilisations: [bien()], natures: [NATURE],
  ecritures: [], mode: 'tresorerie', ouverture: OUVERTURE, aujourdhui: '2027-01-20', plan: AVEC_LES_ROLES,
}).map((s) => [s.etat?.etat, s.etat?.etat === 'refusee' ? s.etat.refus : null])

describe('le drapeau baissé : le refus d’hier, au caractère près', () => {
  it('le cumul se juge comme un cumul daté d’un autre jour, partout', () => {
    drapeau.leve = false
    expect(refusDuCumulReprisSelon(bien(), OUVERTURE, FRONTIERE)).toBe(REFUS_D_HIER)
    expect(lignes(bien(), FRONTIERE)).toBe(REFUS_D_HIER)
    expect(horsDesLignesDeLaSortie(SORTIE, bien(), OUVERTURE, FRONTIERE, CONCORDANCE)).toBeNull()
    expect(etatsALaValidation([2025])).toEqual([['refusee', REFUS_D_HIER]])
  })
})

describe('le drapeau levé : la sortie d’un bien oublié à la reprise se compose comme celle d’un autre', () => {
  it('l’écriture : 800 € de complément, 4 400 € pratiqués, 1 600 € de valeur nette', () => {
    drapeau.leve = true
    expect(refusDuCumulReprisSelon(bien(), OUVERTURE, FRONTIERE)).toBeNull()
    expect(lignes(bien(), FRONTIERE)).toEqual([
      ['681100', 'debit', 800], ['281830', 'credit', 800],
      ['281830', 'debit', 4400], ['657000', 'debit', 1600], ['218300', 'credit', 6000],
    ])
  })

  it('la concordance : la valeur nette au 657 dite à part, −1 600 €', () => {
    drapeau.leve = true
    expect(horsDesLignesDeLaSortie(SORTIE, bien(), OUVERTURE, FRONTIERE, CONCORDANCE)).toEqual(new Map([['657000', -160000]]))
  })

  it('la validation de 2026 : la sortie est à écrire, plus refusée', () => {
    drapeau.leve = true
    expect(etatsALaValidation([2025])).toEqual([['a_ecrire', null]])
  })

  it('hors du cas de la n° 142, le refus d’hier : sans exercice validé, un cumul après la frontière, sans ouverture', () => {
    drapeau.leve = true
    expect(lignes(bien(), null)).toBe(REFUS_D_HIER)
    expect(horsDesLignesDeLaSortie(SORTIE, bien(), OUVERTURE, null, CONCORDANCE)).toBeNull()
    expect(etatsALaValidation([])).toEqual([['refusee', REFUS_D_HIER]])
    // Un cumul arrêté au 31/12/2026, après la frontière : `cumul_repris_apres_la_validation` le dit faux.
    expect(refusDuCumulReprisSelon(bien({ cumul_repris_au: '2026-12-31' }), OUVERTURE, FRONTIERE)).toMatch(/daté du 31\/12\/2026/)
    expect(refusDuCumulReprisSelon(bien(), null, FRONTIERE)).toMatch(/suppose un dossier ouvert par une balance reprise/)
    // Le cumul d'hier, à la veille de l'ouverture, reste admis dans les deux états.
    expect(refusDuCumulReprisSelon(bien({ cumul_repris_au: '2024-12-31' }), OUVERTURE, FRONTIERE)).toBeNull()
  })
})

// LA PRÉPARÉE QUE CES MOTEURS REDISENT : les deux corps qui composent ou jugent la sortie posent la même exception au refus d'hier.
describe('la préparée n° 142, confrontée', () => {
  const PREPAREE = readFileSync('supabase/preparees/20261228100000_bien_repris_apres_la_validation.sql', 'utf8').replace(/\s+/g, ' ')
  it('`ecrire_sortie_d_immobilisation` et `garder_sorties_a_la_validation` lèvent le refus du cumul sous `cumul_repris_apres_la_validation`', () => {
    const exception = 'and (v_ouverture is null or v_immo.cumul_repris_au <> make_date(extract(year from v_ouverture)::integer - 1, 12, 31)) '
      + 'and not public.cumul_repris_apres_la_validation(v_dossier, v_immo.cumul_repris_au) then'
    expect(PREPAREE.split(exception).length - 1).toBe(2)
  })
})
