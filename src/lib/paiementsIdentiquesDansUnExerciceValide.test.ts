import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { definitionsSql, fichiersDuSchema } from '../test/schema'
import {
  paiementsInseres, REFUS_DE_LA_FONCTION, refusAvantLEnvoi, type ImportAEnvoyer, type PaiementAgrege,
} from './paiementsAssuranceMaladie'
import {
  REFUS_DU_REMPLACEMENT, refusDuRemplacementAvantLEnvoi, remplacementDesJournees, type PaiementLuEnBase,
} from './remplacementDesJourneesAssuranceMaladie'

// UN PAIEMENT DE L'ASSURANCE MALADIE DÉJÀ EN BASE AUX MÊMES CHIFFRES NE RETIENT PLUS UN IMPORT DANS UN EXERCICE VALIDÉ
// (NOEAM-Q1 (A), 30/11/2026, sur la recommandation, en autonomie). La migration `paiements_identiques_dans_un_exercice_valide`
// (préparée, à coller ; collée par le cabinet le 01/12/2026, 275, rangée sous sa version `20261130160000` : ce test passe dans
// les deux états) remplace les deux
// fonctions qui jugent l'exercice validé — `importer_paiements_assurance_maladie` (NOE4R-Q1, 262) et
// `remplacer_journees_assurance_maladie` (NOE4R-Q2, 266) — par leurs corps de production, au seul filtre près : l'exercice
// validé ne se juge plus que sur les paiements que la base ne passe pas. Ce test confronte son texte au corps que l'export
// porte avant elle, et le module à la règle ; les essais (periodeDesImportsAssuranceMaladie.sql, 11 à 21 ;
// remplacementDesJourneesAssuranceMaladie.sql, 35 à 42) la jouent sur une réplique, mutations comprises. Aucun drapeau : l'écran
// ne dit pas l'exercice validé avant le clic (le client ne le lit pas), et ce qu'il dit des paiements « passés » devient vrai.

const md5 = (texte: string) => createHash('md5').update(texte, 'utf8').digest('hex')
const NOM = /^\d{14}_paiements_identiques_dans_un_exercice_valide\.sql$/
const RETOUR_NOM = /^\d{14}_retour_paiements_identiques_dans_un_exercice_valide\.sql$/
const IMPORT = 'importer_paiements_assurance_maladie'
const REMPLACEMENT = 'remplacer_journees_assurance_maladie'
/** Les corps de production d'avant la migration : NOE4R-Q1 (262) et NOE4R-Q2 (266). */
const PRODUCTION = { [IMPORT]: 'a7ebd230d249095bf4d247e0a6468f2f', [REMPLACEMENT]: 'cb3ec9804830793cd321070f213e3617' } as const

function trouves(motif: RegExp, dossiers: readonly string[]): string[] {
  return dossiers.flatMap((d) => {
    const chemin = resolve(process.cwd(), d)
    return existsSync(chemin) ? readdirSync(chemin).filter((n) => motif.test(n)).map((n) => `${d}/${n}`) : []
  })
}
const OU = trouves(NOM, ['supabase/preparees', 'supabase/schema'])
const MIGRATION = OU.length === 1 ? readFileSync(resolve(process.cwd(), OU[0]), 'utf8') : ''
const RETOURS = trouves(RETOUR_NOM, ['supabase/preparees/retour'])
const RETOUR = RETOURS.length === 1 ? readFileSync(resolve(process.cwd(), RETOURS[0]), 'utf8') : ''

/** Le corps tel que la base le garde (`prosrc`) : ce qui suit le délimiteur ouvrant, les retours chariot écartés. */
function corpsDe(definition: string): string {
  const ouverture = /\$(\w*)\$/.exec(definition)!
  return definition.slice(ouverture.index + ouverture[0].length).replace(/\r\n/g, '\n')
}
const unique = (nom: string, texte: string) => {
  const d = definitionsSql(nom, [{ chemin: 'x', texte }])
  expect(d, nom).toHaveLength(1)
  return d[0].definition
}
/** La dernière définition de l'export AVANT cette migration (rangée, elle en est exclue) : celle qu'elle remplace. */
const enProduction = (nom: string) => {
  const d = definitionsSql(nom, fichiersDuSchema().filter((f) => !NOM.test(f.chemin.replace(/^.*\//, ''))))
  return d[d.length - 1].definition
}
const sansCommentaires = (c: string) => c.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
const garde = (texte: string, etiquette: string) => new RegExp(`do \\$${etiquette}\\$([\\s\\S]*?)\\$${etiquette}\\$`).exec(texte)?.[1] ?? ''

// Le filtre que la migration ajoute au refus de l'exercice validé, mot pour mot dans les deux corps : un paiement du fichier
// qu'un paiement en base porte sous sa clé ET aux mêmes chiffres n'est pas jugé.
const CLE = [
  'p.dossier_id = p_dossier_id',
  'p.date_journee_comptable = (e ->> \'date_journee_comptable\')::date',
  'p.regime is not distinct from (e ->> \'regime\')::numeric::smallint',
  'p.caisse is not distinct from (e ->> \'caisse\')::numeric::smallint',
  'p.part = e ->> \'part\'',
  'p.organisme_complementaire is not distinct from (e ->> \'organisme_complementaire\')::numeric::bigint',
]
const CHIFFRES = [
  ['montant_centimes', 'bigint'], ['regularisations_centimes', 'bigint'], ['nombre_de_factures', 'integer'],
] as const
const FILTRE = '\n             where not exists (\n                select 1 from public.paiements_assurance_maladie p\n'
  + `                 where ${CLE[0]}\n`
  + [...CLE.slice(1), ...CHIFFRES.map(([c, t]) => `p.${c} = (e ->> '${c}')::numeric::${t}`)].map((l) => `                   and ${l}`).join('\n')
  + ')'
const EXERCICE = `'${REFUS_DE_LA_FONCTION.exerciceValide.replace(/'/g, '\'\'')}'`

describe('la migration, à un seul endroit, son retour et ses essais à côté', () => {
  it('préparée, ou rangée sous sa version le jour de son collage ; à coller (le `delete` du remplacement, d’hier) ; sans barre oblique inverse ni retour chariot', () => {
    expect(OU).toHaveLength(1)
    expect(RETOURS).toHaveLength(1)
    // À COLLER : le corps du remplacement porte le retrait des paiements remplacés, que l'outil d'application retient ; l'en-tête
    // le dit. Le retour de même.
    for (const texte of [MIGRATION, RETOUR]) {
      expect(texte).toMatch(/\bdelete from public\.paiements_assurance_maladie p where p\.import_id = v_ancien\b/)
      expect(texte).toContain('À COLLER')
      expect(texte).not.toMatch(/[\\\r]/)
      expect(texte).not.toContain('$historique$')
    }
    // Rien d'autre ne s'y retire : ni drop, ni truncate, et le seul delete est celui du corps d'hier.
    expect(MIGRATION).not.toMatch(/\b(drop|truncate)\b/i)
    expect([...MIGRATION.matchAll(/\bdelete\b/gi)]).toHaveLength(1 + [...MIGRATION.matchAll(/^--.*\bdelete\b/gim)].length)
    for (const essai of ['periodeDesImportsAssuranceMaladie', 'remplacementDesJourneesAssuranceMaladie']) {
      const texte = readFileSync(resolve(process.cwd(), `supabase/essais/${essai}.sql`), 'utf8')
      expect(texte, essai).toContain('NOEAM-Q1')
      expect(texte, essai).toContain('paiements_identiques_dans_un_exercice_valide')
    }
  })
})

describe('les deux corps : ceux de production, au seul filtre de l’exercice validé près (rien d’autre ne change)', () => {
  for (const nom of [IMPORT, REMPLACEMENT] as const) {
    it(`${nom} : la garde de tête nomme le corps de production, la garde de fin celui qu’elle pose ; hors du filtre et des commentaires, l’octet d’hier`, () => {
      const avant = enProduction(nom)
      const apres = unique(nom, MIGRATION)
      expect(md5(corpsDe(avant))).toBe(PRODUCTION[nom])
      expect(garde(MIGRATION, 'garde')).toContain(`'${PRODUCTION[nom]}'`)
      expect(garde(MIGRATION, 'garde')).toContain(`= '${md5(corpsDe(apres))}'`)
      expect(garde(MIGRATION, 'fin')).toContain(`'${md5(corpsDe(apres))}'`)
      // Le filtre, une fois, au refus de l'exercice validé ; ôté, avec les commentaires, le corps est celui d'hier à l'octet
      // (la signature, la sécurité, le chemin et le résultat compris).
      expect(corpsDe(apres).split(FILTRE)).toHaveLength(2)
      expect(sansCommentaires(apres.replace(FILTRE, ''))).toBe(sansCommentaires(avant.replace('create function', 'create or replace function')))
      // Le marqueur que les essais lisent : dans le corps, et dans le commentaire de la fonction.
      expect(corpsDe(apres)).toContain('NOEAM-Q1')
      expect(corpsDe(avant)).not.toContain('NOEAM-Q1')
      const commentaire = new RegExp(`comment on function public\\.${nom}\\([^)]*\\) is\\n {2}'(?:[^']|'')*';`)
      expect(commentaire.exec(MIGRATION)?.[0]).toContain('(NOEAM-Q1)')
    })
  }

  it('le filtre est la clé de l’insertion, plus les trois chiffres, chacun la négation exacte de la différence du conflit', () => {
    const imp = corpsDe(unique(IMPORT, MIGRATION))
    // La clé : celle sous laquelle l'import insère (son `not exists`), condition par condition.
    const insertion = imp.slice(imp.indexOf('insert into public.paiements_assurance_maladie'))
    for (const c of CLE) expect(insertion).toContain(c)
    // Les chiffres : la différence du conflit, retournée.
    const conflit = imp.slice(imp.indexOf('into v_conflit'), imp.indexOf('if v_conflit is not null'))
    for (const [c, t] of CHIFFRES) {
      expect(conflit).toContain(`p.${c} <> (e ->> '${c}')::numeric::${t}`)
      expect(FILTRE).toContain(`p.${c} = (e ->> '${c}')::numeric::${t}`)
    }
  })

  it('le refus garde ses mots et son rang : avant le conflit à l’import, à l’étape 3 du remplacement, avant « rien à remplacer »', () => {
    const imp = corpsDe(unique(IMPORT, MIGRATION))
    const rem = corpsDe(unique(REMPLACEMENT, MIGRATION))
    expect(imp.split(EXERCICE)).toHaveLength(2)
    expect(rem.split(EXERCICE)).toHaveLength(2)
    expect(imp.indexOf(FILTRE)).toBeLessThan(imp.indexOf(EXERCICE))
    expect(imp.indexOf(EXERCICE)).toBeLessThan(imp.indexOf('Un paiement de l\'\'import est déjà en base avec d\'\'autres chiffres'))
    expect(imp.indexOf(EXERCICE)).toBeLessThan(imp.indexOf(`'${REFUS_DE_LA_FONCTION.rienDeNeuf.replace(/'/g, '\'\'')}'`))
    expect(rem.indexOf('-- 3. Un exercice validé')).toBeLessThan(rem.indexOf(FILTRE))
    expect(rem.indexOf(EXERCICE)).toBeLessThan(rem.indexOf('raise exception \'%\', c_rien'))
    expect(rem).toContain(`c_rien constant text := '${REFUS_DU_REMPLACEMENT.rien.replace(/'/g, '\'\'')}';`)
  })

  it('le retour rend les deux corps de production à l’octet, et leurs commentaires', () => {
    for (const nom of [IMPORT, REMPLACEMENT] as const) {
      const rendu = unique(nom, RETOUR)
      expect(md5(corpsDe(rendu))).toBe(PRODUCTION[nom])
      expect(rendu).toBe(enProduction(nom).replace('create function', 'create or replace function'))
      const commentaire = new RegExp(`comment on function public\\.${nom}\\([^)]*\\) is\\n {2}'(?:[^']|'')*';`)
      const hier = fichiersDuSchema().filter((f) => !NOM.test(f.chemin.replace(/^.*\//, ''))).map((f) => commentaire.exec(f.texte)?.[0]).filter(Boolean)
      expect(commentaire.exec(RETOUR)?.[0]).toBe(hier[hier.length - 1])
      expect(garde(RETOUR, 'garde')).toContain(`'${md5(corpsDe(unique(nom, MIGRATION)))}'`)
      expect(garde(RETOUR, 'fin')).toContain(`'${PRODUCTION[nom]}'`)
    }
  })
})

describe('le module : la base ne juge que les paiements qu’elle ne passe pas — ceux de `paiementsInseres` (aucun drapeau)', () => {
  // Les paiements des essais : le 30/12/2025 en base (2025 validé), le 05/01/2026 de l'année ouverte.
  const p25: PaiementAgrege = {
    date_journee_comptable: '2025-12-30', regime: 1, caisse: 691, organisme_complementaire: null, part: 'obligatoire',
    montant_centimes: 12345, regularisations_centimes: 0, nombre_de_factures: 7,
  }
  const p26: PaiementAgrege = { ...p25, date_journee_comptable: '2026-01-05', montant_centimes: 900, nombre_de_factures: 1 }
  const importDe = (paiements: PaiementAgrege[]): ImportAEnvoyer => ({ version: 1, paiements, rejets: null })
  const JOUR = '2026-11-30'

  it('l’identique d’une année validée n’est pas jugé ; ce qui en diffère, ou n’y est pas, l’est (étapes 11 à 19 de l’essai)', () => {
    expect(paiementsInseres(importDe([p25, p26]), [p25])).toEqual([p26])
    for (const autre of [{ montant_centimes: 13000 }, { regularisations_centimes: -100 }, { nombre_de_factures: 8 }, { caisse: 692 },
      { part: 'complementaire' as const }, { date_journee_comptable: '2025-12-29' }]) {
      const p = { ...p25, ...autre }
      expect(paiementsInseres(importDe([p, p26]), [p25]), JSON.stringify(autre)).toEqual([p, p26])
    }
    // Ce que l'écran dit avant le clic est ce que la base fait sous la migration : rien de neuf pour l'identique seul, rien à
    // refuser pour l'identique et le neuf (la confirmation dit l'identique « passé »).
    expect(refusAvantLEnvoi(importDe([p25]), JOUR, [p25])).toBe(REFUS_DE_LA_FONCTION.rienDeNeuf)
    expect(refusAvantLEnvoi(importDe([p25, p26]), JOUR, [p25])).toBeNull()
  })

  it('au remplacement : le 30/12/2025 identique ne compte pas parmi les journées à remplacer ; un export identique, rien à remplacer (étapes 35 et 41)', () => {
    const enBase: PaiementLuEnBase[] = [{ ...p25, id: 'p25' }, { ...p26, id: 'p26' }]
    const r = remplacementDesJournees(importDe([p25, { ...p26, montant_centimes: 1000, nombre_de_factures: 2 }]), enBase, new Set())
    expect(r.journees.map((j) => j.journee)).toEqual(['2026-01-05'])
    expect(r.paiementsLus).toEqual(['p26'])
    expect(refusDuRemplacementAvantLEnvoi(importDe([p25, p26]), JOUR, remplacementDesJournees(importDe([p25, p26]), enBase, new Set())))
      .toBe(REFUS_DU_REMPLACEMENT.rien)
  })
})
