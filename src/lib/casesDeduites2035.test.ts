import { describe, expect, it } from 'vitest'
import {
  CADRE_1_SANS_CASE, CASES_DEDUITES_PREVUES, cadre1Deduit, cadre1DuPdf, casesACocher, comptabiliteTenue, montantDesImmobilisations,
} from './casesDeduites2035'
import type { EntreeDuCadre1 } from './casesDeduites2035'
import { tableauDesImmobilisations, totauxDesLignes } from './declaration2035SD'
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
  annee: 2025, mode: 'tresorerie', statutTva: 'redevable', assujettiTva: true, immobilisations: REGISTRE, ...o,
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
    expect(montantDesImmobilisations(2025, REGISTRE)).toBe(6300)
    // Le même total que le tableau I de la 2035-SD, quelles que soient la TVA, CH et la ligne (B).
    const sd = tableauDesImmobilisations({
      annee: 2025, formulaire: new Map([['CH', 1234]]), immobilisations: REGISTRE, assujettiTva: true, vehiculesSousLeBareme: 'a_saisir',
    })
    expect(totauxDesLignes(sd.lignes).base).toBe(6300)
  })

  it('compte le bien acquis le 31 décembre, pas celui du 1er janvier suivant ; un registre vide fait 0', () => {
    expect(montantDesImmobilisations(2026, REGISTRE)).toBe(26300)
    expect(montantDesImmobilisations(2025, [...REGISTRE, bien({ id: 'd', valeur: 100, date_acquisition: '2025-12-31' })])).toBe(6400)
    expect(montantDesImmobilisations(2022, REGISTRE)).toBe(0)
    expect(montantDesImmobilisations(2025, [])).toBe(0)
  })
})

describe('le cadre 1 déduit', () => {
  it('un dossier redevable en trésorerie : AK, CV et DA', () => {
    const c = cadre1Deduit(entree())
    expect(c).toEqual({ recettesDepenses: true, comptabiliteTenue: 'hors_taxe', montantDesImmobilisations: 6300 })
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
