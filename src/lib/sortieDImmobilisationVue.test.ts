import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { calculerDeclaration2035 } from './declaration2035'
import { valeursDesCases } from './cases2035'
import { AUCUNE_SAISIE_2035 } from './saisies2035'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { CAISSE_ABSENTE } from './recettesDeCaisse'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { ventesFactureesVides } from '../test/ventesFacturees'
import {
  ENTIER, plusEtMoinsValuesPourLa2035, REFUS_DE_DEUX_PARTS_D_UNE_ANNEE, refusDesExonerationsEnDesaccord, sortieDUnBien, sortieDUnBienAvecSesParts,
  SORTIES_ABSENTES, type SortieAJuger,
} from './sortieDImmobilisation'
import { PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES, REFUS_DE_LA_GARDE_DES_PARTS_PROFESSIONNELLES } from './partProfessionnelleDesBiens'
import { REFUS_DE_LA_GARDE_DES_SORTIES, type SortieEnBase } from './sortieDImmobilisationEnBase'
import {
  calculAvecLesParts, centimesSaisis, colonnesDeLaSortie, phraseDeLaProposition, exerciceAvecLaSaisie, avisDesExonerationsEnDesaccord, exerciceEtProposition, jugerLaSaisie, phraseDuReport, quotePartSaisie,
  PHRASE_DU_CHOIX_DE_L_EXONERATION, REFUS_DE_L_EXONERATION_NON_PROPOSEE, saisieDeLaSortieEnBase,
  refusDeLaGardeAvantLeClic, refusDeLaSortieGardee, SAISIE_DE_SORTIE_VIDE, type SaisieDeLaSortie, confirmationDuRetrait,
} from './sortieDImmobilisationVue'
import type { Immobilisation } from './types'
import { VEHICULES_AU_REEL_ABSENTS } from './vehiculesAuReelDeLa2035'

const ABSENTES = PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES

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
  quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: 9_900, annees_sous_bareme: [], deduits_du_cumul_repris: null, exoneration_numerateur: null, exoneration_denominateur: null,
  modifiee_le: '2023-06-02T10:00:00Z',
}

describe('la saisie d’une sortie, lue telle qu’elle part', () => {
  it('les montants en centimes : vide nul, illisible indéfini', () => {
    expect(centimesSaisis('18000')).toBe(1_800_000)
    expect(centimesSaisis('')).toBeNull()
    expect(centimesSaisis('dix-huit mille')).toBeUndefined()
    // La règle commune des nombres saisis : les milliers recopiés et le « € » se lisent, des espaces hors des milliers non.
    expect(centimesSaisis('1 234,56 €')).toBe(123_456)
    expect(centimesSaisis('12 50')).toBeUndefined()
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
    const j = jugerLaSaisie(VEHICULE, saisie(), [], ABSENTES)
    if (j.refus !== null) throw new Error(j.refus)
    expect(j.calcul.amortissementsPratiques).toBe(1_483_333)
    expect(j.calcul.valeurNette).toBe(1_516_667)
    expect(j.calcul.resultat).toBe(283_333)
    expect(j.calcul.amortissementsDeduits).toBe(489_500)
    expect(j.calcul.courtTerme).toBe(283_333)
    expect(j.calcul.longTerme).toBe(0)
  })

  it('les colonnes écrites sont celles de la saisie, en euros', () => {
    const j = jugerLaSaisie(VEHICULE, saisie(), [], ABSENTES)
    if (j.refus !== null) throw new Error(j.refus)
    expect(colonnesDeLaSortie(j.sortie, null)).toEqual({
      nature: 'cession', date_sortie: '2023-06-01', prix: 18_000, quote_part_numerateur: 1, quote_part_denominateur: 1,
      base_deductible: 9_900, annees_sous_bareme: [], deduits_du_cumul_repris: null, exoneration_numerateur: null, exoneration_denominateur: null,
    })
  })

  it('l’exercice compensé reporte la plus-value en CB, et le dit', () => {
    const j = jugerLaSaisie(VEHICULE, saisie(), [], ABSENTES)
    if (j.refus !== null) throw new Error(j.refus)
    const e = exerciceAvecLaSaisie([VEHICULE], [], 'v-1', 'd1', j.sortie, null, ABSENTES)
    expect(e.refus).toEqual([])
    expect(e.report2035B).toEqual({ case: 'CB', montant: 283_333 })
    expect(phraseDuReport(e)).toContain('en CB (ligne 35)')
  })

  it('la saisie remplace la sortie gardée du même bien, jamais ne s’y ajoute', () => {
    const j = jugerLaSaisie(VEHICULE, saisie({ prix: '15000' }), [], ABSENTES)
    if (j.refus !== null) throw new Error(j.refus)
    // 15 000 − 15 166,67 : une moins-value de 166,67 €, en CK ; la sortie gardée à 18 000 € ne compte plus.
    expect(exerciceAvecLaSaisie([VEHICULE], [SORTIE_DU_BOFIP], 'v-1', 'd1', j.sortie, null, ABSENTES).report2035B).toEqual({ case: 'CK', montant: 16_667 })
  })
})

describe('les refus dits avant le clic, aux mots de la garde', () => {
  const aJuger = (o: Partial<SortieAJuger> = {}): SortieAJuger => ({
    bien: VEHICULE, nature: 'cession', date: '2023-06-01', prixCentimes: 1_800_000, quotePart: ENTIER, baseDeductibleCentimes: 990_000,
    anneesSousBareme: [], deduitsDuCumulReprisCentimes: null, ...o,
  })

  it('une sortie datée d’un exercice validé', () => {
    expect(refusDeLaGardeAvantLeClic(aJuger(), [2023])).toMatch(/sort plus du registre/)
    expect(jugerLaSaisie(VEHICULE, saisie(), [2023], ABSENTES).refus).toMatch(/sort plus du registre/)
    expect(refusDeLaGardeAvantLeClic(aJuger(), [2022])).toBeNull()
  })

  it('une année sous le barème hors de la détention, ou deux fois', () => {
    expect(refusDeLaGardeAvantLeClic(aJuger({ anneesSousBareme: [2019] }), [])).toBe(REFUS_DE_LA_GARDE_DES_SORTIES.anneesSousBareme)
    expect(refusDeLaGardeAvantLeClic(aJuger({ anneesSousBareme: [2021, 2021] }), [])).toBe(REFUS_DE_LA_GARDE_DES_SORTIES.anneesSousBareme)
    expect(refusDeLaGardeAvantLeClic(aJuger({ anneesSousBareme: [2021, 2022] }), [])).toBeNull()
  })

  it('une saisie illisible se refuse avant le module', () => {
    expect(jugerLaSaisie(VEHICULE, saisie({ prix: 'beaucoup' }), [], ABSENTES).refus).toBe('Le prix se saisit en euros, deux décimales au plus.')
  })

  it('un bien sans nature se refuse avant tout, aux mots de la garde de la préparée n° 26 (que biens_sortis_figes fige ensuite)', () => {
    // Préparée, puis rangée dans l'export sous la version de sa ligne d'historique : cherchée aux deux endroits, elle n'est qu'à un.
    const [chemin, ...autres] = ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(process.cwd(), d))
      .filter((n) => /^\d{14}_sorties_d_immobilisations\.sql$/.test(n)).map((n) => `${d}/${n}`))
    expect(autres).toEqual([])
    const migration = readFileSync(resolve(process.cwd(), chemin), 'utf8')
    expect(migration).toContain(`raise exception '${REFUS_DE_LA_GARDE_DES_SORTIES.sansNature.replace(/'/g, "''")}' using errcode = '23514';`)
    for (const s of [saisie(), saisie({ prix: 'beaucoup' })]) {
      expect(jugerLaSaisie({ ...VEHICULE, nature_id: null }, s, [2023], ABSENTES).refus).toBe(REFUS_DE_LA_GARDE_DES_SORTIES.sansNature)
    }
    expect(jugerLaSaisie(VEHICULE, saisie(), [], ABSENTES).refus).toBeNull()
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

// SORTIE2-Q1 (B), le 07/12/2026 : l'exonération de l'article 151 septies retenue se garde avec la sortie (son taux), la même pour
// toutes celles de l'exercice ; la 2035 en déduit la part à court terme en CL (dont CQ quand la case est au tableau) et la rend au
// revenu brut social par DE à partir des revenus 2025.
describe('l’exonération retenue avec la sortie (SORTIE2-Q1 (B))', () => {
  const avec = (n: number, d: number): SortieEnBase => ({ ...SORTIE_DU_BOFIP, exoneration_numerateur: n, exoneration_denominateur: d })
  const declaration = (sorties: Parameters<typeof calculerDeclaration2035>[15]) => calculerDeclaration2035(
    2023, [], [], [VEHICULE], [], [], false, new Map(), [], [], PLAN_PAR_DEFAUT, ventesFactureesVides('d1'), { etat: 'sans_bascule' },
    CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, sorties, VEHICULES_AU_REEL_ABSENTS,
  )

  it('le taux gardé part avec les colonnes de la sortie', () => {
    const j = jugerLaSaisie(VEHICULE, saisie(), [], ABSENTES)
    if (j.refus !== null) throw new Error(j.refus)
    expect(colonnesDeLaSortie(j.sortie, { numerateur: 13, denominateur: 18 })).toMatchObject({ exoneration_numerateur: 13, exoneration_denominateur: 18 })
  })

  it('totale : la plus-value nette à court terme entière se déduit en CL, CB inchangée, le résultat d’autant plus bas', () => {
    const sans = valeursDesCases(declaration({ etat: 'lues', sorties: [SORTIE_DU_BOFIP] }), AUCUNE_SAISIE_2035).valeurs
    const d = declaration({ etat: 'lues', sorties: [avec(1, 1)] })
    expect(d.plusEtMoinsValues?.exoneration).toEqual({ taux: { numerateur: 1, denominateur: 1 }, courtTermeExonere: 283_333, longTermeExonere: 0 })
    const { valeurs } = valeursDesCases(d, AUCUNE_SAISIE_2035)
    expect(valeurs.get('CB')).toBe(2_833.33)
    expect(valeurs.get('CL')).toBe(2_833.33)
    expect(Math.round(((sans.get('CP') ?? 0) - (sans.get('CR') ?? 0) - (valeurs.get('CP') ?? 0) + (valeurs.get('CR') ?? 0)) * 100)).toBe(283_333)
  })

  it('partielle : le taux gardé, à l’arrondi de la proposition', () => {
    const e = plusEtMoinsValuesPourLa2035(2023, [VEHICULE], [avec(1, 3)], PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)
    expect(e.exoneration?.courtTermeExonere).toBe(94_444)
  })

  it('deux sorties de l’exercice qui ne gardent pas le même choix : chacune refusée, CB et CK se taisent', () => {
    const autreBien: Immobilisation = { ...VEHICULE, id: 'v-2', libelle: 'Ordinateur' }
    const autre: SortieEnBase = { ...SORTIE_DU_BOFIP, id: 's-2', immobilisation_id: 'v-2' }
    const e = plusEtMoinsValuesPourLa2035(2023, [VEHICULE, autreBien], [avec(1, 1), autre], PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)
    expect(e.exoneration).toBeNull()
    expect(e.refus.map((r) => r.refus)).toEqual([refusDesExonerationsEnDesaccord(2023), refusDesExonerationsEnDesaccord(2023)])
    // 2/2 et 1/1 sont le même taux : aucun refus.
    expect(plusEtMoinsValuesPourLa2035(2023, [VEHICULE, autreBien], [avec(1, 1), { ...autre, exoneration_numerateur: 2, exoneration_denominateur: 2 }], PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES).refus).toEqual([])
  })

  it('avant le clic : cochée sans proposition, elle se refuse ; autre que celle des autres sorties de l’exercice, elle se dit', () => {
    const j = jugerLaSaisie(VEHICULE, saisie(), [], ABSENTES)
    if (j.refus !== null) throw new Error(j.refus)
    const sansConditions = { debutActivite: null, recettes: new Map<number, number | null>(), motif: null }
    expect(exerciceEtProposition([VEHICULE], [], 'v-1', 'd1', j.sortie, true, sansConditions, ABSENTES).refusDuTaux).toBe(REFUS_DE_L_EXONERATION_NON_PROPOSEE)
    expect(exerciceEtProposition([VEHICULE], [], 'v-1', 'd1', j.sortie, false, sansConditions, ABSENTES)).toMatchObject({ taux: null, refusDuTaux: null })
    const conditions = { debutActivite: '2010-01-01', recettes: new Map<number, number | null>([[2021, 5_000_000], [2022, 5_000_000]]), motif: null }
    const autreBien: Immobilisation = { ...VEHICULE, id: 'v-2', libelle: 'Ordinateur' }
    const autre: SortieEnBase = { ...SORTIE_DU_BOFIP, id: 's-2', immobilisation_id: 'v-2' }
    const choix = exerciceEtProposition([VEHICULE, autreBien], [autre], 'v-1', 'd1', j.sortie, true, conditions, ABSENTES)
    expect(choix.taux).toEqual({ numerateur: 1, denominateur: 1 })
    // Le désaccord ne se refuse plus : il enfermait deux sorties de l'exercice dans leur choix. Il se dit, et la 2035 les refuse.
    expect(choix.refusDuTaux).toBeNull()
    expect(choix.avisDuTaux).toBe(avisDesExonerationsEnDesaccord(2023))
    expect(choix.exercice.refus.map((r) => r.refus)).toEqual([refusDesExonerationsEnDesaccord(2023), refusDesExonerationsEnDesaccord(2023)])
    // Les deux sorties qui suivent le même choix : ni refus ni avis.
    const memeChoix = exerciceEtProposition([VEHICULE, autreBien], [{ ...autre, exoneration_numerateur: 1, exoneration_denominateur: 1 }], 'v-1', 'd1', j.sortie, true, conditions, ABSENTES)
    expect(memeChoix).toMatchObject({ refusDuTaux: null, avisDuTaux: null })
    // Cochée sans proposition : le refus seul, l'avis se tait.
    expect(exerciceEtProposition([VEHICULE, autreBien], [autre], 'v-1', 'd1', j.sortie, true, sansConditions, ABSENTES)).toMatchObject({
      refusDuTaux: REFUS_DE_L_EXONERATION_NON_PROPOSEE, avisDuTaux: null,
    })
  })

  // SORTIE2Q1-Q2 (A), 08/12/2026 : de plein droit, la case suit la proposition tant que le cabinet ne l'a pas touchée — cochée
  // d'emblée au taux proposé, décochable ; sans proposition, décochée, sans refus.
  it('la case non touchée suit la proposition : cochée au taux proposé, décochée sans proposition ; un choix du cabinet l’emporte', () => {
    const j = jugerLaSaisie(VEHICULE, saisie(), [], ABSENTES)
    if (j.refus !== null) throw new Error(j.refus)
    expect(SAISIE_DE_SORTIE_VIDE.exonerationRetenue).toBeNull()
    const conditions = { debutActivite: '2010-01-01', recettes: new Map<number, number | null>([[2021, 5_000_000], [2022, 5_000_000]]), motif: null }
    const sansConditions = { debutActivite: null, recettes: new Map<number, number | null>(), motif: null }
    expect(exerciceEtProposition([VEHICULE], [], 'v-1', 'd1', j.sortie, null, conditions, ABSENTES))
      .toMatchObject({ retenue: true, taux: { numerateur: 1, denominateur: 1 }, refusDuTaux: null })
    expect(exerciceEtProposition([VEHICULE], [], 'v-1', 'd1', j.sortie, null, sansConditions, ABSENTES))
      .toMatchObject({ retenue: false, taux: null, refusDuTaux: null })
    expect(exerciceEtProposition([VEHICULE], [], 'v-1', 'd1', j.sortie, false, conditions, ABSENTES)).toMatchObject({ retenue: false, taux: null })
    // Une sortie gardée sans exonération se rouvre décochée : le choix gardé, pas la proposition.
    expect(saisieDeLaSortieEnBase(SORTIE_DU_BOFIP).exonerationRetenue).toBe(false)
  })

  it('la phrase de la proposition ne dit plus « un choix du déclarant » : de plein droit, décochable, signalée', () => {
    expect(PHRASE_DU_CHOIX_DE_L_EXONERATION).not.toMatch(/choix du déclarant|Une proposition seulement/)
    expect(PHRASE_DU_CHOIX_DE_L_EXONERATION).toMatch(/de plein droit \(CGI, art\. 151 septies, II\)/)
    expect(PHRASE_DU_CHOIX_DE_L_EXONERATION).toMatch(/cochée d’emblée au taux proposé/)
  })
})

describe('la proposition de l’article 151 septies, une minuscule après les deux-points', () => {
  it('le motif d’une exonération non proposée s’enchaîne en minuscule, la lecture entre parenthèses aussi', () => {
    const p = { proposee: false as const, motif: 'Aucune plus-value nette : rien à exonérer.' }
    expect(phraseDeLaProposition(p, null)).toBe('Article 151 septies : aucune plus-value nette : rien à exonérer.')
    expect(phraseDeLaProposition(p, 'les exercices validés : lecture incomplète'))
      .toBe('Article 151 septies : aucune plus-value nette : rien à exonérer. (à la lecture : les exercices validés : lecture incomplète.)')
  })
})

// LES PARTS PROFESSIONNELLES DES BIENS (conception 71, R6 ; MIXTE4) : l'écran juge la saisie et son exercice sous les parts que la
// 2035 lit, en paramètre obligatoire. Absentes, le jugement d'hier (`sortieDUnBien`) au centime ; lues, celui du module avec les
// parts de chaque année du bien (`sortieDUnBienAvecSesParts`), et l'exercice les compte comme la 2035.
describe('le jugement de la saisie sous les parts professionnelles des biens (MIXTE4)', () => {
  const part = (annee: number, n: number, d: number, bien = 'v-1') => ({
    id: `p-${bien}-${annee}-${n}`, dossier_id: 'd1', immobilisation_id: bien, annee, part_pro_numerateur: n, part_pro_denominateur: d,
    cree_par: null, cree_le: '2024-01-01T00:00:00Z', modifiee_le: '2024-01-01T00:00:00Z',
  })
  const lues = (...parts: ReturnType<typeof part>[]) => ({ etat: 'lues' as const, parts })

  it('absentes : le jugement d’hier, au centime', () => {
    const j = jugerLaSaisie(VEHICULE, saisie(), [], ABSENTES)
    if (!j.sortie) throw new Error('la saisie se juge')
    expect(j.calcul).toEqual(sortieDUnBien(j.sortie).sortie)
  })

  it('lues : les parts du bien, et elles seules, entrent dans le calcul et dans l’exercice', () => {
    // Un usage professionnel d'un dixième chaque année : les amortissements déduits tombent sous la plus-value, que le partage
    // range alors pour partie à long terme — l'exercice change avec eux.
    const parts = lues(...[2020, 2021, 2022, 2023].map((a) => part(a, 1, 10)), part(2021, 1, 4, 'autre'))
    const j = jugerLaSaisie(VEHICULE, saisie(), [], parts)
    const hier = jugerLaSaisie(VEHICULE, saisie(), [], ABSENTES)
    if (!j.sortie || !hier.sortie) throw new Error('la saisie se juge')
    const attendu = sortieDUnBienAvecSesParts(j.sortie, new Map([2020, 2021, 2022, 2023].map((a) => [a, { numerateur: 1, denominateur: 10 }])))
    expect(j.calcul).toEqual(attendu.sortie)
    expect(j.calcul).not.toEqual(hier.calcul)
    // Les parts d'un autre bien seules : le calcul d'hier.
    expect(jugerLaSaisie(VEHICULE, saisie(), [], lues(part(2021, 1, 4, 'autre'))).calcul).toEqual(hier.calcul)
    // L'exercice de la saisie : la 2035 sous les mêmes parts.
    const ligne = { ...SORTIE_DU_BOFIP, ...colonnesDeLaSortie(j.sortie, null), id: 'saisie', modifiee_le: '' }
    expect(exerciceAvecLaSaisie([VEHICULE], [], 'v-1', 'd1', j.sortie, null, parts))
      .toEqual(plusEtMoinsValuesPourLa2035(2023, [VEHICULE], [ligne], parts))
    expect(exerciceAvecLaSaisie([VEHICULE], [], 'v-1', 'd1', j.sortie, null, parts))
      .not.toEqual(exerciceAvecLaSaisie([VEHICULE], [], 'v-1', 'd1', j.sortie, null, ABSENTES))
  })

  it('deux parts d’une même année du bien : refusée avant le clic, comme la 2035 la refuse', () => {
    expect(jugerLaSaisie(VEHICULE, saisie(), [], lues(part(2021, 1, 2), part(2021, 3, 4))).refus).toBe(REFUS_DE_DEUX_PARTS_D_UNE_ANNEE)
  })

  it('une sortie datée d’une année qui précède une part du bien : refusée avant le clic, aux mots de la garde inverse (MIXTE3-Q2 (A))', () => {
    const refus = jugerLaSaisie(VEHICULE, saisie(), [], lues(part(2022, 1, 2), part(2025, 1, 2), part(2024, 1, 2))).refus
    expect(refus).toBe(REFUS_DE_LA_GARDE_DES_PARTS_PROFESSIONNELLES.sortieAvantUnePart.replace('%', '2024'))
    expect(refus).toBe('Ce bien porte une part professionnelle en 2024, une année qui suit cette sortie : retirez les parts des années d\'après la sortie avant de l\'enregistrer.')
    // L'année de la sortie garde sa part ; les parts d'un autre bien n'y touchent pas ; la garde des sorties parle d'abord.
    expect(jugerLaSaisie(VEHICULE, saisie(), [], lues(part(2023, 1, 2), part(2024, 1, 2, 'autre'))).refus).toBeNull()
    expect(jugerLaSaisie(VEHICULE, saisie(), [2023], lues(part(2024, 1, 2))).refus).toBe(refusDeLaGardeAvantLeClic(
      jugerLaSaisie(VEHICULE, saisie(), [], ABSENTES).sortie!, [2023]))
  })
})

// LA QUOTE-PART ET SON CALCUL DITS AVANT LE CLIC (MIXTE3-Q1 (A), tranchée par le cabinet le 21/12/2026) : pour un bien qui porte des
// parts professionnelles, les amortissements déduits année par année, la quote-part du résultat (celle de la sortie, MIXTE2-Q3 (A)) et
// les parts lues ; sans part, rien de plus (l'écran d'hier).
describe('la quote-part et son calcul, avant le clic (MIXTE3-Q1 (A))', () => {
  // L'ordinateur de la conception 71 : 3 000 €, acquis le 01/01/2025, trois ans, cédé 4 000 € le 01/01/2027.
  const ORDINATEUR: Immobilisation = {
    id: 'b1', dossier_id: 'd1', piece_id: null, nature_id: 'n-info', libelle: 'Ordinateur', valeur: 3000, date_acquisition: '2025-01-01',
    date_mise_en_service: null, duree_annees: 3, created_at: '2025-01-02T10:00:00Z',
  }
  const part = (annee: number, n: number, d: number, bien = 'b1') => ({
    id: `p-${bien}-${annee}`, dossier_id: 'd1', immobilisation_id: bien, annee, part_pro_numerateur: n, part_pro_denominateur: d,
    cree_par: null, cree_le: '2025-01-01T00:00:00Z', modifiee_le: '2025-01-01T00:00:00Z',
  })
  const lues = (...parts: ReturnType<typeof part>[]) => ({ etat: 'lues' as const, parts })
  const cession = (o: Partial<SaisieDeLaSortie> = {}) => ({ ...SAISIE_DE_SORTIE_VIDE, nature: 'cession' as const, date: '2027-01-01', prix: '4000', ...o })
  const espaces = (s: string) => s.replace(/\s/g, ' ')
  const dire = (s: SaisieDeLaSortie, parts: ReturnType<typeof lues>) => {
    const j = jugerLaSaisie(ORDINATEUR, s, [], parts)
    if (!j.sortie) throw new Error(j.refus ?? 'la saisie se juge')
    return { j, dit: calculAvecLesParts('b1', j.sortie, parts) }
  }

  it('la moitié en 2025, rien en 2026 : chaque année à sa part, sinon à la quote-part de la sortie, leur somme les déduits', () => {
    const { j, dit } = dire(cession({ quotePart: '2/3' }), lues(part(2025, 1, 2)))
    expect(dit?.lignes.map((l) => [espaces(l.libelle), espaces(l.valeur)])).toEqual([
      ['Déduits de 2025 : 1 000,00 € de dotation × 1/2, la part professionnelle de l’année', '500,00 €'],
      ['Déduits de 2026 : 1 000,00 € de dotation × 2/3, la quote-part de la sortie (l’année ne porte pas de part)', '666,67 €'],
    ])
    expect(j.calcul?.amortissementsDeduits).toBe(50000 + 66667)
    expect(dit?.phrase).toBe('La quote-part du résultat est celle de la sortie, 2/3 : l’usage professionnel qui a été fait du bien, que vous '
      + 'dites (BOI-BNC-BASE-30-20, § 10). Les parts professionnelles des années (2025 : 1/2) ne la remplacent pas : elles comptent les '
      + 'amortissements déduits, année par année, ci-dessus.')
    expect(dit?.avis).toBeNull()
  })

  it('la sortie à l’usage entier quand les parts disent un usage en partie privé : un avis, jamais un refus', () => {
    const { j, dit } = dire(cession(), lues(part(2025, 1, 2), part(2026, 3, 4)))
    expect(j.refus).toBeNull()
    expect(dit?.phrase).toContain('celle de la sortie, l’usage entier (champ vide)')
    expect(dit?.phrase).toContain('(2025 : 1/2 ; 2026 : 3/4)')
    expect(dit?.avis).toMatch(/^Les parts des années disent un usage en partie privé/)
    // Des parts toutes professionnelles : aucun avis.
    expect(dire(cession(), lues(part(2025, 1, 1), part(2026, 1, 1))).dit?.avis).toBeNull()
  })

  it('un cumul repris : sa part déduite dite, sur sa ligne ; la base admise d’un véhicule, sur l’année qu’elle limite', () => {
    const repris = { ...ORDINATEUR, cumul_repris: 1000, cumul_repris_au: '2025-12-31' }
    const j = jugerLaSaisie(repris, cession({ quotePart: '2/3', deduitsDuCumulRepris: '500' }), [], lues(part(2025, 1, 2), part(2026, 3, 4)))
    if (!j.sortie) throw new Error(j.refus ?? 'la saisie se juge')
    const dit = calculAvecLesParts('b1', j.sortie, lues(part(2025, 1, 2), part(2026, 3, 4)))
    expect(dit?.lignes.map((l) => espaces(l.libelle))).toEqual([
      'Déduits du cumul repris, arrêté au 31/12/2025 (la part que vous dites)',
      'Déduits de 2026 : 1 000,00 € de dotation × 3/4, la part professionnelle de l’année',
    ])
    expect(dit?.lignes.map((l) => espaces(l.valeur))).toEqual(['500,00 €', '750,00 €'])
    // Le véhicule du BOFiP, un dixième en 2021 : la base admise de 9 900 € sur 30 000 € se dit année par année.
    const v = jugerLaSaisie(VEHICULE, saisie(), [], { etat: 'lues', parts: [{ ...part(2021, 1, 10, 'v-1') }] })
    if (!v.sortie) throw new Error(v.refus ?? 'la saisie se juge')
    const lignes = calculAvecLesParts('v-1', v.sortie, { etat: 'lues', parts: [{ ...part(2021, 1, 10, 'v-1') }] })?.lignes.map((l) => espaces(l.libelle))
    expect(lignes?.[1]).toBe('Déduits de 2021 : 6 000,00 € de dotation × 9 900,00 € admis sur 30 000,00 € × 1/10, la part professionnelle de l’année')
    expect(lignes).toHaveLength(4)
  })

  it('sans part du bien — absentes, aucune, celles d’un autre bien — rien de plus : l’écran d’hier', () => {
    const j = jugerLaSaisie(ORDINATEUR, cession(), [], ABSENTES)
    if (!j.sortie) throw new Error(j.refus ?? 'la saisie se juge')
    expect(calculAvecLesParts('b1', j.sortie, ABSENTES)).toBeNull()
    expect(calculAvecLesParts('b1', j.sortie, lues())).toBeNull()
    expect(calculAvecLesParts('b1', j.sortie, lues(part(2025, 1, 2, 'autre')))).toBeNull()
  })
})

// La suppression de la sortie emporte en cascade les lignes de son écriture au brouillon : la confirmation le nomme.
describe('la confirmation du retrait nomme l’écriture au brouillon qui part avec la sortie', () => {
  const l = { nature: 'cession', date_sortie: '2026-03-01' } as const
  const HIER = 'Retirer la sortie de « Ordinateur » (cession le 01/03/2026) ? Le bien revient au registre, ses dotations reprennent, '
    + 'et sa plus ou moins-value quitte la 2035.'
  const PART = 'Son écriture au brouillon part avec elle : les dotations de l’année restent à écrire.'

  it('des lignes au brouillon : dites', () => {
    for (const ecriture of [{ etat: 'a_jour' }, { etat: 'a_retirer' }, { etat: 'a_reecrire', lignes: [] }] as const) {
      expect(confirmationDuRetrait('Ordinateur', l, ecriture)).toBe(`${HIER} ${PART}`)
    }
  })

  it('aucune ligne au brouillon : la phrase seule', () => {
    for (const ecriture of [{ etat: 'a_ecrire', lignes: [] }, { etat: 'rien_a_ecrire' }] as const) {
      expect(confirmationDuRetrait('Ordinateur', l, ecriture)).toBe(HIER)
    }
  })

  it('un état qui ne le dit pas : sous condition', () => {
    for (const ecriture of [null, { etat: 'refusee', refus: 'x' }] as const) {
      expect(confirmationDuRetrait('Ordinateur', l, ecriture)).toBe(`${HIER} S’il en est une au brouillon, son écriture part avec elle.`)
    }
  })
})
