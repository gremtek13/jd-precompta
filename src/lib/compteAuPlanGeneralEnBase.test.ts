import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  COMPTE_AU_PLAN_GENERAL_EN_BASE_PREVU, CONTRAINTE_DU_COMPTE_EN_BASE, FORME_ADMISE_PAR_LA_BASE, jugerLeCompteAuPlanGeneral,
  refusDesComptesALaRestauration, refusDuCompteParLaBase,
} from './compteAuPlanGeneral'

// LES TROIS PREMIERS CARACTÈRES D'UN COMPTE D'ÉCRITURE, EN BASE (PCG3-Q4 (A) ; la préparée 37, 302) : le drapeau, la forme et le nom
// que le module redit confrontés au texte de la migration, de son retour et de son essai, et le refus dit avant le clic jugé
// sur une batterie, contre l'avertissement d'hier. Ce que la base fait de la contrainte, l'essai le joue :
// supabase/essais/compteAuPlanGeneral.sql.
const RACINE = process.cwd()
const NOM = 'compte_au_plan_general'
const LA_MIGRATION = ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const MIGRATION = readFileSync(resolve(RACINE, LA_MIGRATION[0]), 'utf8')
const RETOUR = readFileSync(resolve(RACINE, `supabase/preparees/retour/20261207210100_retour_${NOM}.sql`), 'utf8')
const ESSAI = readFileSync(resolve(RACINE, 'supabase/essais/compteAuPlanGeneral.sql'), 'utf8')
const SAUVEGARDE = readFileSync(resolve(RACINE, 'src/lib/sauvegardeDonnees.ts'), 'utf8')
/** Le texte d'une migration sans ses commentaires de ligne. */
const sansCommentaires = (sql: string) => sql.replace(/--.*$/gm, '')

describe('le compte d’une ligne du brouillon, en base : le drapeau et les fichiers', () => {
  it('se lève avec la migration dans l’export (302, 08/12/2026), qui n’est plus préparée ; son retour et son essai restent', () => {
    const exportee = readdirSync(resolve(RACINE, 'supabase/schema')).some((f) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(f))
    expect(COMPTE_AU_PLAN_GENERAL_EN_BASE_PREVU).toBe(exportee)
    expect(COMPTE_AU_PLAN_GENERAL_EN_BASE_PREVU).toBe(true)
    expect(LA_MIGRATION).toEqual([`supabase/schema/20261208052821_${NOM}.sql`])
    expect(existsSync(resolve(RACINE, 'supabase/essais/compteAuPlanGeneral.sql'))).toBe(true)
  })

  it('la migration pose une seule contrainte, sous le nom et la forme que le module redit, validée d’emblée', () => {
    const code = sansCommentaires(MIGRATION)
    expect(code.match(/add constraint/g)).toHaveLength(1)
    expect(code).toContain(`alter table public.ecritures_brouillon add constraint ${CONTRAINTE_DU_COMPTE_EN_BASE} check (compte ~ '${FORME_ADMISE_PAR_LA_BASE}');`)
    expect(code).not.toMatch(/not valid/i)
    // La garde de tête compte les lignes déjà fausses par la même forme ; la garde de fin relit la définition du catalogue.
    expect(code).toContain(`where e.compte !~ '${FORME_ADMISE_PAR_LA_BASE}'`)
    expect(code).toContain(`'CHECK ((compte ~ ''${FORME_ADMISE_PAR_LA_BASE}''::text))'`)
    // Par l'outil : aucun des mots qui retiennent l'outil d'application.
    expect(code).not.toMatch(/\b(drop|delete|truncate)\b/i)
  })

  it('le retour ne retire que cette contrainte ; l’essai attend son refus sous son nom', () => {
    const code = sansCommentaires(RETOUR)
    expect(code.match(/\bdrop\b/g)).toHaveLength(1)
    expect(code).toContain(`alter table public.ecritures_brouillon drop constraint ${CONTRAINTE_DU_COMPTE_EN_BASE};`)
    expect(ESSAI).toContain(`violates check constraint "${CONTRAINTE_DU_COMPTE_EN_BASE}"`)
    expect(ESSAI).toContain(`CHECK ((compte ~ ''${FORME_ADMISE_PAR_LA_BASE}''::text))`)
  })

  it('la restauration consulte le refus avant toute écriture, sous le drapeau', () => {
    expect(SAUVEGARDE).toContain('refus.push(...refusDesComptesALaRestauration(contenu, COMPTE_AU_PLAN_GENERAL_EN_BASE_PREVU))')
  })
})

describe('le compte d’une ligne du brouillon, en base : le refus dit avant le clic', () => {
  // La forme de la base, rejouée ici par l'expression POSIX la plus simple qui la dise : trois caractères ASCII.
  const admisParLaBase = (c: string) => c.length >= 3 && '12345678'.includes(c[0]) && /^[0-9]$/.test(c[1]) && /^[0-9]$/.test(c[2])

  it('refuse exactement ce que la base refuse, sur une batterie', () => {
    const batterie = ['628900', '401AE', '899', '191000', '610500', '512', '108000', '810000', '006000', '906000', 'AB1000',
      '6A1000', '60 6000', '', '٦٠٦000', '6', '60', '9', '0', ' 606000', '606000 ', '６０６０００', '7', '70', '706']
    for (const c of batterie) expect(refusDuCompteParLaBase(c) === null, JSON.stringify(c)).toBe(admisParLaBase(c))
    expect(refusDuCompteParLaBase('906000')).toContain('« 906000 »')
  })

  it('ne refuse rien que l’avertissement d’hier ne signale déjà : la base est plus large que le plan', () => {
    for (const c of ['628900', '401AE', '899', '191000', '634500', '610500', '006000', '906000', 'AB1000', '٦٠٦000']) {
      if (refusDuCompteParLaBase(c) !== null) expect(jugerLeCompteAuPlanGeneral(c).conforme, c).toBe(false)
    }
    // Et des comptes que l'avertissement signale passent en base : la classe 8, un chapitre absent, une racine absente
    // (634 : ni dans la liste, ni en zéro terminal — 610500, un XY0, est conforme, art. 1131-2).
    expect(jugerLeCompteAuPlanGeneral('610500').conforme).toBe(true)
    for (const c of ['899', '191000', '634500']) {
      expect(jugerLeCompteAuPlanGeneral(c).conforme, c).toBe(false)
      expect(refusDuCompteParLaBase(c), c).toBeNull()
    }
  })

  it('la restauration se refuse sous la migration seulement, et nomme les comptes une fois chacun', () => {
    const contenu = {
      ecritures_brouillon: [{ compte: '606000' }, { compte: '906000' }, { compte: '906000' }, { compte: 'AB1000' }, { compte: null }],
      pieces: [{ compte: '906000' }],
    }
    expect(refusDesComptesALaRestauration(contenu, false)).toEqual([])
    const refus = refusDesComptesALaRestauration(contenu, true)
    expect(refus).toHaveLength(1)
    expect(refus[0]).toContain('4 lignes du brouillon')
    expect(refus[0]).toContain('(« 906000 », « AB1000 », « null »)')
    // Chaque écriture nommée : sa date et son libellé court ; sans eux, dit ; trois au plus, puis « et N autres ».
    expect(refus[0]).toContain('Écritures : « 906000 » sans date, sans libellé, « 906000 » sans date, sans libellé, « AB1000 » sans date, sans libellé et 1 autre.')
    const date = refusDesComptesALaRestauration({ ecritures_brouillon: [
      { compte: '906000', date: '2026-03-15', libelle: 'Achat de fournitures de bureau pour le cabinet médical du centre' },
    ] }, true)[0]
    expect(date).toContain('1 ligne du brouillon')
    expect(date).toContain('Écriture : « 906000 » du 15/03/2026, « Achat de fournitures de bureau pour le c… ».')
    expect(refusDesComptesALaRestauration({ ecritures_brouillon: [{ compte: '512000' }] }, true)).toEqual([])
    expect(refusDesComptesALaRestauration({}, true)).toEqual([])
  })
})
