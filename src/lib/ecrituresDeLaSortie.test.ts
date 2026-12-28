import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { espaces, sansCommentaires } from '../test/blocsSql'
import { amortissementCumuleCentimes, dotationAEcrire, rang360, refusDuCumulRepris, type BienAmortissable } from './amortissements'
import {
  ECRITURES_DES_SORTIES_PREVUES, NATURE_INTROUVABLE, REFUS_DE_L_ECRITURE_DE_LA_SORTIE, ROLES_DE_LA_SORTIE, compteDeLaNature,
  dotationAEcrireAvecSortie, ecritureDeLaSortie, type ComptesDeLaSortie, type DemandeDeLEcritureDeLaSortie,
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
  sortie: sortie(), libelleDuBien: 'Véhicule', compteImmobilisation: '218200', mode: 'tresorerie', ouverture: null, frontiere: null,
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

  it('une nature citée que la lecture ne rend pas : « introuvable », comme la base, jamais « choisissez »', () => {
    expect(ecritureDeLaSortie(demande({ compteImmobilisation: NATURE_INTROUVABLE })))
      .toEqual({ lignes: null, refus: REFUS_DE_L_ECRITURE_DE_LA_SORTIE.natureIntrouvable })
    const natures = new Map([['n-1', { compte_immobilisation: '218300' }]])
    expect(compteDeLaNature(null, natures)).toBeNull()
    expect(compteDeLaNature('n-1', natures)).toBe('218300')
    expect(compteDeLaNature('n-autre', natures)).toBe(NATURE_INTROUVABLE)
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

// La migration n° 30 vit dans `supabase/preparees/` tant qu'elle n'est pas appliquée, puis dans l'export sous la version de sa ligne
// d'historique (07/12/2026) : on la cherche aux deux endroits, et elle n'est qu'à un.
const LA_MIGRATION_30 = ['../../supabase/schema/', '../../supabase/preparees/'].map((d) => new URL(d, import.meta.url).pathname)
  .flatMap((d) => readdirSync(d).filter((n) => /^\d{14}_ecritures_des_sorties\.sql$/.test(n)).map((n) => d + n))

describe('la migration n° 30', () => {
  const migration = readFileSync(LA_MIGRATION_30[0], 'utf8')
  const enSql = (texte: string) => texte.replaceAll('’', "''")

  it('insère les trois rôles tels que le module les déclare', () => {
    for (const r of ROLES_DE_LA_SORTIE) {
      expect(migration).toMatch(new RegExp(`'${r.role}'[^)]*'${r.compteDefaut}'[^)]*${r.ordre}\\s*\\)`))
      expect(migration).toContain(`'${enSql(r.libelleDefaut.replaceAll("'", '’'))}'`)
    }
  })

  it('refuse avec les mots du module', () => {
    for (const texte of [REFUS_DE_L_ECRITURE_DE_LA_SORTIE.sansNature, REFUS_DE_L_ECRITURE_DE_LA_SORTIE.natureIntrouvable,
      REFUS_DE_L_ECRITURE_DE_LA_SORTIE.validee,
      REFUS_DE_L_ECRITURE_DE_LA_SORTIE.nonConforme, REFUS_DE_L_ECRITURE_DE_LA_SORTIE.avantSonJour('2018-06-01').replace('01/06/2018', '%'),
      REFUS_DE_L_ECRITURE_DE_LA_SORTIE.dotationEncoreEcrite(2018).replace('2018', '%')]) {
      expect(migration).toContain(enSql(texte))
    }
  })

  // Les lignes d'une sortie RÉSERVÉES à la fonction qui les écrit (06/12/2026, le modèle de G5) : sans quoi une ligne posée par
  // l'API après la validation de l'exercice de sa sortie, datée de l'exercice suivant, ne serait jugée par rien. Le comportement :
  // supabase/essais/lignesDesSorties.sql ; les trois déclencheurs et les colonnes de la validation : refusDeLaValidation.test.ts.
  const texte = espaces(sansCommentaires(migration))
  const POSE = "perform set_config('jd.ecriture_sortie', p_sortie_id::text, true);"
  const RENDU = "perform set_config('jd.ecriture_sortie', '', true);"
  const reglageAutourDuRemplacement = (t: string) =>
    t.includes(`${POSE} delete from public.ecritures_brouillon where sortie_id = p_sortie_id; insert into public.ecritures_brouillon `)
    && t.includes(`get diagnostics v_nb = row_count; ${RENDU}`) && t.split(POSE).length === 2 && t.split(RENDU).length === 2

  it('l’écrivain pose le réglage autour de son retrait et de son insertion, et le rend — un réglage déplacé se voit', () => {
    expect(reglageAutourDuRemplacement(texte)).toBe(true)
    const deplace = texte.replace(`${POSE} delete from`, `delete from`).replace('insert into public.ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, statut, sortie_id)',
      `${POSE} insert into public.ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, statut, sortie_id)`)
    expect(deplace).not.toBe(texte)
    expect(reglageAutourDuRemplacement(deplace)).toBe(false)
  })

  it('la garde des lignes : sous le réglage, l’insertion du super-administrateur (la restauration), le retrait en cascade', () => {
    const debut = texte.search(/create function public\.garder_lignes_de_la_sortie\(\)/i)
    expect(debut).toBeGreaterThanOrEqual(0)
    const suite = texte.slice(debut)
    const fin = suite.search(/create trigger ecritures_brouillon_sortie_lignes /i)
    expect(fin).toBeGreaterThan(0)
    const garde = suite.slice(0, fin)
    expect(garde).toContain('language plpgsql security definer set search_path = public as $$')
    expect(garde).toContain("v_reglage text := coalesce(current_setting('jd.ecriture_sortie', true), '');")
    expect(garde).toContain('if not exists (select 1 from public.dossiers d where d.id = old.dossier_id) '
      + 'or not exists (select 1 from public.sorties_d_immobilisations s where s.id = old.sortie_id) then return old; end if;')
    expect(garde).toContain('if v_reglage is distinct from new.sortie_id::text and not public.is_super_admin() then')
    // Le super-administrateur n'est excepté qu'à l'insertion ; chaque refus est un 42501.
    expect(garde.match(/is_super_admin/g)).toHaveLength(1)
    expect(garde.match(/using errcode = '(\d+)'/g)).toEqual(Array(3).fill("using errcode = '42501'"))
    expect(texte).toContain('revoke execute on function public.garder_lignes_de_la_sortie() from public, anon, authenticated;')
  })

  it('se lève avec la migration dans l’export (07/12/2026), qui n’est plus préparée', () => {
    expect(ECRITURES_DES_SORTIES_PREVUES).toBe(true)
    expect(LA_MIGRATION_30).toHaveLength(1)
    expect(LA_MIGRATION_30[0]).toContain('/supabase/schema/')
  })
})
