import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { amortissementCumuleCentimes, dotationAEcrire, rang360, refusDuCumulRepris, type BienAmortissable } from './amortissements'
import {
  ECRITURES_DES_SORTIES_PREVUES, REFUS_DE_L_ECRITURE_DE_LA_SORTIE, ROLES_DE_LA_SORTIE, dotationAEcrireAvecSortie, ecritureDeLaSortie,
  type ComptesDeLaSortie, type DemandeDeLEcritureDeLaSortie,
} from './ecrituresDeLaSortie'
import { ENTIER, type SortieAJuger } from './sortieDImmobilisation'

// Le plan d'un dossier qui a déplacé chacun de ses comptes : aucun numéro par défaut ne doit paraître dans l'écriture.
const COMPTES: ComptesDeLaSortie = {
  dotations_amortissements: '681120', exploitant: '108100', valeur_des_immobilisations_cedees: '657100',
  produits_des_cessions: '757100', creances_sur_cessions: '462100',
}
// Le cas de l'essai (supabase/essais/ecrituresDesSorties.sql) : 30 000 € mis en service le 11/12/2015, sur cinq ans, sorti le 01/06/2018.
const bien = (o: Partial<BienAmortissable> = {}): BienAmortissable => ({
  valeur: 30000, duree_annees: 5, date_acquisition: '2015-12-11', date_mise_en_service: null, cumul_repris: null, cumul_repris_au: null, ...o,
})
const sortie = (o: Partial<SortieAJuger> = {}): SortieAJuger => ({
  bien: bien(), nature: 'cession', date: '2018-06-01', prixCentimes: 1_800_000, quotePart: ENTIER, baseDeductibleCentimes: null,
  anneesSousBareme: [], deduitsDuCumulReprisCentimes: null, ...o,
})
const demande = (o: Partial<DemandeDeLEcritureDeLaSortie> = {}): DemandeDeLEcritureDeLaSortie => ({
  sortie: sortie(), libelleDuBien: 'Véhicule', compteImmobilisation: '218200', mode: 'tresorerie', ouverture: null,
  aujourdhui: '2026-12-04', comptes: COMPTES, ...o,
})
const lignes = (d: DemandeDeLEcritureDeLaSortie): string[] => {
  const r = ecritureDeLaSortie(d)
  if (r.refus !== null) throw new Error(r.refus)
  return r.lignes.map((l) => `${l.compte} ${l.sens} ${l.montant.toFixed(2)}`)
}
const SORTIE_DE_L_ACTIF = ['281820 debit 14833.33', '657100 debit 15166.67', '218200 credit 30000.00']

describe('ecritureDeLaSortie', () => {
  it('en trésorerie : le complément jusqu’à la veille, puis la sortie de l’actif ; le prix attend le relevé', () => {
    // 333,33 (20 jours de 2015) + 6 000 + 6 000 = 12 333,33 au 31/12/2017 ; 150 jours de 2018 = 2 500 ; la valeur nette 15 166,67.
    expect(lignes(demande())).toEqual(['681120 debit 2500.00', '281820 credit 2500.00', ...SORTIE_DE_L_ACTIF])
  })

  it('en engagement : le prix au crédit des produits des cessions, face à la créance sur cession', () => {
    expect(lignes(demande({ mode: 'engagement' }))).toEqual([
      '681120 debit 2500.00', '281820 credit 2500.00', ...SORTIE_DE_L_ACTIF, '462100 debit 18000.00', '757100 credit 18000.00',
    ])
  })

  it('un retrait, dans les deux modes : la valeur vénale au 757 face au compte de l’exploitant', () => {
    for (const mode of ['tresorerie', 'engagement'] as const) {
      expect(lignes(demande({ mode, sortie: sortie({ nature: 'retrait', prixCentimes: 1_000_000 }) }))).toEqual([
        '681120 debit 2500.00', '281820 credit 2500.00', ...SORTIE_DE_L_ACTIF, '108100 debit 10000.00', '757100 credit 10000.00',
      ])
    }
  })

  it('un bien entièrement amorti, mis au rebut sans rien rapporter : aucune ligne nulle', () => {
    const vieux = sortie({ bien: bien({ valeur: 1000, date_acquisition: '2010-01-01' }), nature: 'mise_au_rebut', prixCentimes: 0 })
    expect(lignes(demande({ mode: 'engagement', sortie: vieux }))).toEqual(['281820 debit 1000.00', '218200 credit 1000.00'])
  })

  it('chaque écriture s’équilibre au centime, et aucun compte par défaut ne paraît sous un plan qui les déplace', () => {
    for (const d of [demande(), demande({ mode: 'engagement' }), demande({ sortie: sortie({ nature: 'retrait', prixCentimes: 123_457 }) })]) {
      const r = ecritureDeLaSortie(d)
      if (r.refus !== null) throw new Error(r.refus)
      const solde = r.lignes.reduce((s, l) => s + (l.sens === 'debit' ? 1 : -1) * Math.round(l.montant * 100), 0)
      expect(solde).toBe(0)
      expect(r.lignes.map((l) => l.compte).filter((c) => ['657000', '757000', '462000', '681100', '108000'].includes(c))).toEqual([])
    }
  })

  it('le jour de l’ouverture s’écrit (sans complément) ; une sortie d’avant l’ouverture n’écrit rien', () => {
    const auPremier = sortie({ date: '2018-01-01' })
    expect(lignes(demande({ sortie: auPremier, ouverture: '2018-01-01' })))
      .toEqual(['281820 debit 12333.33', '657100 debit 17666.67', '218200 credit 30000.00'])
    expect(ecritureDeLaSortie(demande({ ouverture: '2019-01-01' }))).toEqual({ lignes: [], refus: null })
  })

  it('une sortie à venir se refuse ; celle du jour s’écrit', () => {
    expect(ecritureDeLaSortie(demande({ aujourdhui: '2018-05-31' })))
      .toEqual({ lignes: null, refus: REFUS_DE_L_ECRITURE_DE_LA_SORTIE.avantSonJour('2018-06-01') })
    expect(lignes(demande({ aujourdhui: '2018-06-01' }))).toHaveLength(5)
  })

  it('sans nature, pas de compte : refusée ; une sortie que la règle refuse aussi', () => {
    expect(ecritureDeLaSortie(demande({ compteImmobilisation: null })))
      .toEqual({ lignes: null, refus: REFUS_DE_L_ECRITURE_DE_LA_SORTIE.sansNature })
    expect(ecritureDeLaSortie(demande({ sortie: sortie({ date: '2014-01-01' }) })).refus).not.toBeNull()
  })

  it('un cumul repris : le complément part de lui ; arrêté ailleurs qu’à la veille de l’ouverture, refusé', () => {
    const repris = bien({ valeur: 10000, date_acquisition: '2021-01-01', cumul_repris: 4000, cumul_repris_au: '2023-12-31' })
    expect(amortissementCumuleCentimes(repris, rang360('2023-12-31'))).toBe(400_000n)
    const veille = amortissementCumuleCentimes(repris, rang360('2024-07-01') - 1)
    expect(veille > 400_000n).toBe(true)
    const r = ecritureDeLaSortie(demande({ ouverture: '2024-01-01', sortie: sortie({ bien: repris, date: '2024-07-01', prixCentimes: 500_000 }) }))
    if (r.refus !== null) throw new Error(r.refus)
    expect(r.lignes.find((l) => l.compte === '681120')?.montant).toBe(Number(veille - 400_000n) / 100)
    expect(r.lignes.find((l) => l.compte === '657100')?.montant).toBe(Number(1_000_000n - veille) / 100)
    const ailleurs = bien({ ...repris, cumul_repris_au: '2022-12-31' })
    expect(refusDuCumulRepris(ailleurs, '2024-01-01')).not.toBeNull()
    expect(ecritureDeLaSortie(demande({ ouverture: '2024-01-01', sortie: sortie({ bien: ailleurs, date: '2024-07-01' }) })).refus)
      .toBe(refusDuCumulRepris(ailleurs, '2024-01-01'))
  })
})

describe('dotationAEcrireAvecSortie', () => {
  it('rien l’année de la sortie ni après ; avant, et sans sortie, la dotation d’hier', () => {
    expect(dotationAEcrireAvecSortie(bien(), 2017, null, '2018-06-01')).toBe(dotationAEcrire(bien(), 2017, null))
    expect(dotationAEcrire(bien(), 2017, null)).toBe(6000)
    expect(dotationAEcrireAvecSortie(bien(), 2018, null, '2018-06-01')).toBe(0)
    expect(dotationAEcrireAvecSortie(bien(), 2019, null, '2018-06-01')).toBe(0)
    expect(dotationAEcrireAvecSortie(bien(), 2018, null, null)).toBe(6000)
  })
})

describe('la migration préparée n° 30', () => {
  const migration = readFileSync(new URL('../../supabase/preparees/20261205000000_ecritures_des_sorties.sql', import.meta.url), 'utf8')
  const enSql = (texte: string) => texte.replaceAll('’', "''")

  it('insère les trois rôles tels que le module les déclare', () => {
    for (const r of ROLES_DE_LA_SORTIE) {
      expect(migration).toMatch(new RegExp(`'${r.role}'[^)]*'${r.compteDefaut}'[^)]*${r.ordre}\\s*\\)`))
      expect(migration).toContain(`'${enSql(r.libelleDefaut.replaceAll("'", '’'))}'`)
    }
  })

  it('refuse avec les mots du module', () => {
    for (const texte of [REFUS_DE_L_ECRITURE_DE_LA_SORTIE.sansNature, REFUS_DE_L_ECRITURE_DE_LA_SORTIE.validee,
      REFUS_DE_L_ECRITURE_DE_LA_SORTIE.nonConforme, REFUS_DE_L_ECRITURE_DE_LA_SORTIE.avantSonJour('2018-06-01').replace('01/06/2018', '%'),
      REFUS_DE_L_ECRITURE_DE_LA_SORTIE.dotationEncoreEcrite(2018).replace('2018', '%')]) {
      expect(migration).toContain(enSql(texte))
    }
  })

  it('reste baissée tant que la migration n’est pas collée', () => {
    expect(ECRITURES_DES_SORTIES_PREVUES).toBe(false)
  })
})
