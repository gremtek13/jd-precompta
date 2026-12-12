import { describe, expect, it } from 'vitest'
import {
  CADRE_1_SANS_CASE, CASES_DEDUITES_PREVUES, cadre1AvecLePraticien, cadre1Deduit, cadre1DuPdf, casesACocher, codeDuPraticien,
  comptabiliteTenue, dureeDeLaPeriode, montantDesImmobilisations,
} from './casesDeduites2035'
import type { EntreeDuCadre1 } from './casesDeduites2035'
import { tableauDesImmobilisations, totauxDesLignes } from './declaration2035SD'
import { SORTIES_ABSENTES, type SortiesDuRegistre } from './sortieDImmobilisation'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import type { Immobilisation } from './types'

// LES CASES DÉDUITES DU CADRE 1 DE LA 2035-A (conception 66, § 9) : AK, CV ou AT, DA — et rien d'autre.

const bien = (o: Partial<Immobilisation>): Immobilisation => ({
  id: 'i1', dossier_id: 'd', piece_id: 'p', nature_id: null, libelle: 'Ordinateur', valeur: 1000,
  date_acquisition: '2025-01-01', date_mise_en_service: null, duree_annees: 5, created_at: '2025-01-01T09:00:00Z', ...o,
})

const REGISTRE: Immobilisation[] = [
  bien({ id: 'a', libelle: 'Fauteuil', valeur: 4800.5, date_acquisition: '2023-03-15' }),
  bien({ id: 'b', libelle: 'Ordinateur', valeur: 1499.49, date_acquisition: '2025-11-30' }),
  // Acquis après le 31 décembre : ni au tableau I de 2025, ni en DA.
  bien({ id: 'c', libelle: 'Échographe', valeur: 20000, date_acquisition: '2026-01-05' }),
]

const entree = (o: Partial<EntreeDuCadre1> = {}): EntreeDuCadre1 => ({
  annee: 2025, mode: 'tresorerie', statutTva: 'redevable', assujettiTva: true, immobilisations: REGISTRE, sorties: SORTIES_ABSENTES, ...o,
})

describe('la tenue de la comptabilité au regard de la TVA (CV, AT)', () => {
  it('suit ce que les montants du PDF ont suivi : CV pour un redevable, AT pour la franchise en base', () => {
    expect(comptabiliteTenue('redevable', true)).toBe('hors_taxe')
    expect(comptabiliteTenue('franchise', false)).toBe('non_assujetti')
  })

  it('ne coche rien pour un exonéré (CASESD-Q1), un statut à préciser, ou un statut que `assujetti_tva` contredit', () => {
    expect(comptabiliteTenue('exonere', false)).toBeNull()
    expect(comptabiliteTenue(null, false)).toBeNull()
    expect(comptabiliteTenue(null, true)).toBeNull()
    expect(comptabiliteTenue('redevable', false)).toBeNull()
    expect(comptabiliteTenue('franchise', true)).toBeNull()
    expect(comptabiliteTenue('exonere', true)).toBeNull()
  })
})

describe('DA, le total de la colonne 4 du tableau I', () => {
  it('reporte le total que la 2035-SD imprime, chaque base arrondie à l’euro : 4 801 + 1 499 = 6 300', () => {
    expect(montantDesImmobilisations(2025, REGISTRE, SORTIES_ABSENTES)).toBe(6300)
    // Le même total que le tableau I de la 2035-SD, quelles que soient la TVA, CH et la ligne (B).
    const sd = tableauDesImmobilisations({
      annee: 2025, formulaire: new Map([['CH', 1234]]), immobilisations: REGISTRE, assujettiTva: true, vehiculesSousLeBareme: 'a_saisir',
      sorties: SORTIES_ABSENTES,
    })
    expect(totauxDesLignes(sd.lignes).base).toBe(6300)
  })

  it('compte le bien acquis le 31 décembre, pas celui du 1er janvier suivant ; un registre vide fait 0', () => {
    expect(montantDesImmobilisations(2026, REGISTRE, SORTIES_ABSENTES)).toBe(26300)
    expect(montantDesImmobilisations(2025, [...REGISTRE, bien({ id: 'd', valeur: 100, date_acquisition: '2025-12-31' })], SORTIES_ABSENTES)).toBe(6400)
    expect(montantDesImmobilisations(2022, REGISTRE, SORTIES_ABSENTES)).toBe(0)
    expect(montantDesImmobilisations(2025, [], SORTIES_ABSENTES)).toBe(0)
  })

  it('un bien sorti dans l’exercice reste au tableau I ; sorti avant lui, il n’y est plus (conception 63)', () => {
    const sortieDe = (immobilisation_id: string, date_sortie: string): SortieEnBase => ({
      id: `s-${immobilisation_id}`, dossier_id: 'd', immobilisation_id, nature: 'mise_au_rebut', date_sortie, prix: 0,
      quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: null, annees_sous_bareme: [], deduits_du_cumul_repris: null,
      exoneration_numerateur: null, exoneration_denominateur: null, modifiee_le: `${date_sortie}T09:00:00Z`,
    })
    const sorties: SortiesDuRegistre = { etat: 'lues', sorties: [sortieDe('a', '2025-10-15')] }
    expect(montantDesImmobilisations(2025, REGISTRE, sorties)).toBe(6300)
    expect(montantDesImmobilisations(2026, REGISTRE, sorties)).toBe(26300 - 4801)
    expect(cadre1Deduit(entree({ annee: 2026, sorties })).montantDesImmobilisations).toBe(26300 - 4801)
  })
})

describe('le cadre 1 déduit', () => {
  it('un dossier redevable en trésorerie : AK, CV et DA', () => {
    const c = cadre1Deduit(entree())
    expect(c).toEqual({ recettesDepenses: true, comptabiliteTenue: 'hors_taxe', montantDesImmobilisations: 6300, codeDuPraticien: null, dureeDeLaPeriode: null })
    expect(casesACocher(c)).toEqual(['AK', 'CV'])
  })

  it('un dossier en franchise : AK et AT ; exonéré ou à préciser : AK seule', () => {
    expect(casesACocher(cadre1Deduit(entree({ statutTva: 'franchise', assujettiTva: false })))).toEqual(['AK', 'AT'])
    expect(casesACocher(cadre1Deduit(entree({ statutTva: 'exonere', assujettiTva: false })))).toEqual(['AK'])
    expect(casesACocher(cadre1Deduit(entree({ statutTva: null, assujettiTva: false })))).toEqual(['AK'])
  })

  it('sans registre passé, DA n’est pas déduite ; en engagement, rien (aucune 2035)', () => {
    expect(cadre1Deduit(entree({ immobilisations: null })).montantDesImmobilisations).toBeNull()
    expect(cadre1Deduit(entree({ mode: 'engagement' }))).toEqual(CADRE_1_SANS_CASE)
    expect(casesACocher(CADRE_1_SANS_CASE)).toEqual([])
  })
})

describe('le drapeau CASES_DEDUITES_PREVUES', () => {
  it('est levé', () => {
    expect(CASES_DEDUITES_PREVUES).toBe(true)
  })

  it('baissé : aucun cadre, le PDF d’hier ; levé : les cases déduites', () => {
    expect(cadre1DuPdf(false, entree())).toBeNull()
    expect(cadre1DuPdf(false, entree({ statutTva: 'franchise', assujettiTva: false }))).toBeNull()
    expect(cadre1DuPdf(true, entree())).toEqual(cadre1Deduit(entree()))
  })
})

// NOT-061 et NOT-060 (comparaison n° 8, notice 2035-NOT-SD 2026, cadre 1, renvoi (1)).
describe('le code du praticien médical et AJ', () => {
  it('C3 pour le secteur 2 ; « à saisir » pour le secteur 1 (C1 ou C2) ; rien pour toute autre profession ni sans profession', () => {
    expect(codeDuPraticien('medecin_secteur_2')).toBe('C3')
    expect(codeDuPraticien('medecin_secteur_1')).toBe('a_saisir')
    for (const p of ['auxiliaire_medical', 'sage_femme', 'chirurgien_dentiste', 'liberal_cipav', null] as const) {
      expect(codeDuPraticien(p)).toBeNull()
    }
  })

  it('AJ « à saisir » l’année d’un début postérieur au 1er janvier ; rien sinon', () => {
    expect(dureeDeLaPeriode(2025, '2025-03-15')).toBe('a_saisir')
    expect(dureeDeLaPeriode(2025, '2025-01-02')).toBe('a_saisir')
    expect(dureeDeLaPeriode(2025, '2025-12-31')).toBe('a_saisir')
    expect(dureeDeLaPeriode(2025, '2025-01-01')).toBeNull()
    expect(dureeDeLaPeriode(2025, '2024-06-01')).toBeNull()
    expect(dureeDeLaPeriode(2025, '2026-02-01')).toBeNull()
    expect(dureeDeLaPeriode(2025, null)).toBeNull()
    expect(dureeDeLaPeriode(2025, '15/03/2025')).toBeNull()
  })

  it('complète le cadre déduit ; un cadre null ou sans case (engagement) reste tel quel', () => {
    const deduit = cadre1Deduit({ annee: 2025, mode: 'tresorerie', statutTva: 'exonere', assujettiTva: false, immobilisations: [], sorties: SORTIES_ABSENTES })
    expect(cadre1AvecLePraticien(deduit, 2025, { profession: 'medecin_secteur_2', debutActivite: '2025-04-01' }))
      .toEqual({ ...deduit, codeDuPraticien: 'C3', dureeDeLaPeriode: 'a_saisir' })
    expect(cadre1AvecLePraticien(null, 2025, { profession: 'medecin_secteur_2', debutActivite: '2025-04-01' })).toBeNull()
    expect(cadre1AvecLePraticien(CADRE_1_SANS_CASE, 2025, { profession: 'medecin_secteur_2', debutActivite: '2025-04-01' }))
      .toBe(CADRE_1_SANS_CASE)
  })
})
