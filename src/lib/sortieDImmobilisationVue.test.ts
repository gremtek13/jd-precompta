import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { calculerDeclaration2035 } from './declaration2035'
import { valeursDesCases } from './cases2035'
import { AUCUNE_SAISIE_2035 } from './saisies2035'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { CAISSE_ABSENTE } from './recettesDeCaisse'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { ventesFactureesVides } from '../test/ventesFacturees'
import { ENTIER, SORTIES_ABSENTES, type SortieAJuger } from './sortieDImmobilisation'
import { REFUS_DE_LA_GARDE_DES_SORTIES, type SortieEnBase } from './sortieDImmobilisationEnBase'
import {
  centimesSaisis, colonnesDeLaSortie, exerciceAvecLaSaisie, jugerLaSaisie, phraseDuReport, quotePartSaisie,
  refusDeLaGardeAvantLeClic, refusDeLaSortieGardee, SAISIE_DE_SORTIE_VIDE, type SaisieDeLaSortie,
} from './sortieDImmobilisationVue'
import type { Immobilisation } from './types'
import { VEHICULES_AU_REEL_ABSENTS } from './vehiculesAuReelDeLa2035'

// LA SORTIE D'UN BIEN, CE QUE L'ÉCRAN JUGE AVANT LE CLIC, ET LA 2035 QUI EN SORT (conception 63, SORTIE2). L'exemple est celui du
// BOFiP (BOI-BNC-BASE-30-20, § 90) que garde déjà sortieDImmobilisation.test.ts : un véhicule de 30 000 €, mis en service le
// 11 décembre 2020 (vingt jours en décembre, la convention de l'application), cinq ans, base admise 9 900 €, revendu 18 000 € le
// 1er juin 2023 — amortissements pratiqués 14 833,33 €, valeur nette 15 166,67 €, plus-value 2 833,33 €, déduits 4 895 €, la
// plus-value entière à court terme. Ici, de la saisie telle qu'elle part jusqu'aux cases de la 2035 de 2023.
const VEHICULE: Immobilisation = {
  id: 'v-1', dossier_id: 'd1', piece_id: 'piece-1', nature_id: 'n-vehicule', libelle: 'Véhicule',
  valeur: 30_000, date_acquisition: '2020-12-10', date_mise_en_service: '2020-12-11', duree_annees: 5,
  created_at: '2020-12-10T09:00:00Z',
}

const saisie = (o: Partial<SaisieDeLaSortie> = {}): SaisieDeLaSortie => ({
  ...SAISIE_DE_SORTIE_VIDE, nature: 'cession', date: '2023-06-01', prix: '18000', baseDeductible: '9900', ...o,
})

const SORTIE_DU_BOFIP: SortieEnBase = {
  id: 's-1', dossier_id: 'd1', immobilisation_id: 'v-1', nature: 'cession', date_sortie: '2023-06-01', prix: 18_000,
  quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: 9_900, annees_sous_bareme: [], deduits_du_cumul_repris: null,
  modifiee_le: '2023-06-02T10:00:00Z',
}

describe('la saisie d’une sortie, lue telle qu’elle part', () => {
  it('les montants en centimes : vide nul, illisible indéfini', () => {
    expect(centimesSaisis('18000')).toBe(1_800_000)
    expect(centimesSaisis('')).toBeNull()
    expect(centimesSaisis('dix-huit mille')).toBeUndefined()
  })

  it('la quote-part : vide l’usage entier, une fraction, un pourcentage ; illisible indéfinie', () => {
    expect(quotePartSaisie('')).toEqual(ENTIER)
    expect(quotePartSaisie('2/3')).toEqual({ numerateur: 2, denominateur: 3 })
    const q = quotePartSaisie('80 %')!
    expect(q.numerateur / q.denominateur).toBe(0.8)
    expect(quotePartSaisie('deux tiers')).toBeUndefined()
  })
})

describe('le calcul dit avant le clic — l’exemple du BOFiP, § 90', () => {
  it('la saisie jugée rend le calcul du module, au centime', () => {
    const j = jugerLaSaisie(VEHICULE, saisie(), [])
    if (j.refus !== null) throw new Error(j.refus)
    expect(j.calcul.amortissementsPratiques).toBe(1_483_333)
    expect(j.calcul.valeurNette).toBe(1_516_667)
    expect(j.calcul.resultat).toBe(283_333)
    expect(j.calcul.amortissementsDeduits).toBe(489_500)
    expect(j.calcul.courtTerme).toBe(283_333)
    expect(j.calcul.longTerme).toBe(0)
  })

  it('les colonnes écrites sont celles de la saisie, en euros', () => {
    const j = jugerLaSaisie(VEHICULE, saisie(), [])
    if (j.refus !== null) throw new Error(j.refus)
    expect(colonnesDeLaSortie(j.sortie)).toEqual({
      nature: 'cession', date_sortie: '2023-06-01', prix: 18_000, quote_part_numerateur: 1, quote_part_denominateur: 1,
      base_deductible: 9_900, annees_sous_bareme: [], deduits_du_cumul_repris: null,
    })
  })

  it('l’exercice compensé reporte la plus-value en CB, et le dit', () => {
    const j = jugerLaSaisie(VEHICULE, saisie(), [])
    if (j.refus !== null) throw new Error(j.refus)
    const e = exerciceAvecLaSaisie([VEHICULE], [], 'v-1', 'd1', j.sortie)
    expect(e.refus).toEqual([])
    expect(e.report2035B).toEqual({ case: 'CB', montant: 283_333 })
    expect(phraseDuReport(e)).toContain('en CB (ligne 35)')
  })

  it('la saisie remplace la sortie gardée du même bien, jamais ne s’y ajoute', () => {
    const j = jugerLaSaisie(VEHICULE, saisie({ prix: '15000' }), [])
    if (j.refus !== null) throw new Error(j.refus)
    // 15 000 − 15 166,67 : une moins-value de 166,67 €, en CK ; la sortie gardée à 18 000 € ne compte plus.
    expect(exerciceAvecLaSaisie([VEHICULE], [SORTIE_DU_BOFIP], 'v-1', 'd1', j.sortie).report2035B).toEqual({ case: 'CK', montant: 16_667 })
  })
})

describe('les refus dits avant le clic, aux mots de la garde', () => {
  const aJuger = (o: Partial<SortieAJuger> = {}): SortieAJuger => ({
    bien: VEHICULE, nature: 'cession', date: '2023-06-01', prixCentimes: 1_800_000, quotePart: ENTIER, baseDeductibleCentimes: 990_000,
    anneesSousBareme: [], deduitsDuCumulReprisCentimes: null, ...o,
  })

  it('une sortie datée d’un exercice validé', () => {
    expect(refusDeLaGardeAvantLeClic(aJuger(), [2023])).toMatch(/sort plus du registre/)
    expect(jugerLaSaisie(VEHICULE, saisie(), [2023]).refus).toMatch(/sort plus du registre/)
    expect(refusDeLaGardeAvantLeClic(aJuger(), [2022])).toBeNull()
  })

  it('une année sous le barème hors de la détention, ou deux fois', () => {
    expect(refusDeLaGardeAvantLeClic(aJuger({ anneesSousBareme: [2019] }), [])).toBe(REFUS_DE_LA_GARDE_DES_SORTIES.anneesSousBareme)
    expect(refusDeLaGardeAvantLeClic(aJuger({ anneesSousBareme: [2021, 2021] }), [])).toBe(REFUS_DE_LA_GARDE_DES_SORTIES.anneesSousBareme)
    expect(refusDeLaGardeAvantLeClic(aJuger({ anneesSousBareme: [2021, 2022] }), [])).toBeNull()
  })

  it('une saisie illisible se refuse avant le module', () => {
    expect(jugerLaSaisie(VEHICULE, saisie({ prix: 'beaucoup' }), []).refus).toBe('Le prix se saisit en euros, deux décimales au plus.')
  })

  it('un bien sans nature se refuse avant tout, aux mots de la garde de la préparée n° 26 (que biens_sortis_figes fige ensuite)', () => {
    const migration = readFileSync(resolve(process.cwd(), 'supabase/preparees/20261204220000_sorties_d_immobilisations.sql'), 'utf8')
    expect(migration).toContain(`raise exception '${REFUS_DE_LA_GARDE_DES_SORTIES.sansNature.replace(/'/g, "''")}' using errcode = '23514';`)
    for (const s of [saisie(), saisie({ prix: 'beaucoup' })]) {
      expect(jugerLaSaisie({ ...VEHICULE, nature_id: null }, s, [2023]).refus).toBe(REFUS_DE_LA_GARDE_DES_SORTIES.sansNature)
    }
    expect(jugerLaSaisie(VEHICULE, saisie(), []).refus).toBeNull()
  })

  it('une sortie gardée ne se corrige ni ne se retire une fois son exercice validé', () => {
    expect(refusDeLaSortieGardee(SORTIE_DU_BOFIP, [])).toEqual({ corriger: null, retirer: null })
    const fige = refusDeLaSortieGardee(SORTIE_DU_BOFIP, [2023])
    expect(fige.corriger).not.toBeNull()
    expect(fige.retirer).not.toBeNull()
  })
})

describe('de bout en bout : la 2035 de l’année de la sortie (SORTIE3)', () => {
  const declaration = (sorties: Parameters<typeof calculerDeclaration2035>[15]) => calculerDeclaration2035(
    2023, [], [], [VEHICULE], [], [], false, new Map(), [], [], PLAN_PAR_DEFAUT, ventesFactureesVides('d1'), { etat: 'sans_bascule' },
    CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, sorties, VEHICULES_AU_REEL_ABSENTS,
  )

  it('la dotation arrêtée à la veille (CH 2 500 € au lieu de 6 000 €), la plus-value en CB', () => {
    const d = declaration({ etat: 'lues', sorties: [SORTIE_DU_BOFIP] })
    const { valeurs } = valeursDesCases(d, AUCUNE_SAISIE_2035)
    expect(valeurs.get('CH')).toBe(2_500)
    expect(valeurs.get('CB')).toBe(2_833.33)
    expect(valeurs.get('CK') ?? 0).toBe(0)
    expect(d.plusEtMoinsValues?.cadreII).toHaveLength(1)
  })

  it('les sorties absentes (le drapeau baissé) : la 2035 d’hier, sans la clé ni le report', () => {
    const d = declaration(SORTIES_ABSENTES)
    expect('plusEtMoinsValues' in d).toBe(false)
    const { valeurs } = valeursDesCases(d, AUCUNE_SAISIE_2035)
    expect(valeurs.get('CH')).toBe(6_000)
    expect(valeurs.get('CB') ?? 0).toBe(0)
    expect(valeurs.get('CK') ?? 0).toBe(0)
  })

  it('lues mais vides : la même 2035 que les absentes', () => {
    const absentes = valeursDesCases(declaration(SORTIES_ABSENTES), AUCUNE_SAISIE_2035).valeurs
    const vides = valeursDesCases(declaration({ etat: 'lues', sorties: [] }), AUCUNE_SAISIE_2035).valeurs
    expect([...vides]).toEqual([...absentes])
  })

  it('une sortie que le module refuse tait CB et CK, jamais un report partiel', () => {
    const avant = { ...SORTIE_DU_BOFIP, date_sortie: '2023-06-01', immobilisation_id: 'absent' }
    const d = declaration({ etat: 'lues', sorties: [SORTIE_DU_BOFIP, avant] })
    expect(d.plusEtMoinsValues?.refus).toHaveLength(1)
    const { valeurs } = valeursDesCases(d, AUCUNE_SAISIE_2035)
    expect(valeurs.get('CB') ?? 0).toBe(0)
  })
})
