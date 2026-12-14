import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { blocsDo, litterauxReunis, sansCommentaires } from '../test/blocsSql'
import { definitionsSql, fichiersDuSchema, fichiersPrepares, indiceSql, migrationRangee, type DefinitionSql } from '../test/schema'
import { REFUS_SANS_DATE_D_EMISSION, refusSansDateDEmission } from './validationDeLaFacture'

// LA DATE D'ÉMISSION EXIGÉE À LA VALIDATION, EN BASE (DATEEM, 12/12/2026 ; la migration n° 45, collée par le cabinet le
// 14/12/2026, 316 : supabase/schema/20261212090000_date_d_emission_exigee.sql, son essai supabase/essais/dateDEmissionExigee.sql). Une
// facture validée sans date d'émission se datait du jour du SERVEUR (`coalesce(…, current_date)`, en UTC), une date que
// personne n'a saisie et que la validation fige ; la 45 la refuse, pour tout auteur, sous les mots que le formulaire dit
// avant le clic (`REFUS_SANS_DATE_D_EMISSION`), et date un brouillon sans date du jour de PARIS. Ce garde confronte le texte
// de la migration au module, mot pour mot ; son corps d'`enregistrer_facture` à celui de la production, la ligne de la
// date seule changée ; ses empreintes, celles de son retour et de la n° 44 reprise sur elle ; et relève, dans tout l'export,
// les fonctions qui datent encore du jour du serveur. Le récit : HISTORIQUE.md, « 12/12/2026 — DATEEM ». Données FICTIVES.

const MIGRATION = /\/\d{14}_date_d_emission_exigee\.sql$/
const RETOUR = /^\d{14}_retour_date_d_emission_exigee\.sql$/
const MIGRATION_44 = /\/\d{14}_facture_deja_payee\.sql$/
const RETOUR_44 = /^\d{14}_retour_facture_deja_payee\.sql$/
const FONCTION_DE_LA_DATE = 'public.date_d_emission_a_enregistrer(jsonb, boolean)'

// La ligne que la 45 remplace dans `enregistrer_facture`, et les siennes, au caractère près.
const LIGNE_D_HIER = "  v_date_emission := coalesce(nullif(p_facture->>'date_emission', '')::date, current_date);\n"
const LIGNES_DE_LA_45 = "  -- DATEEM (préparée 45) : la date d'émission que le document porte ; sans elle, refusée à la validation, le jour de Paris\n"
  + '  -- pour un brouillon (date_d_emission_a_enregistrer).\n'
  + '  v_date_emission := public.date_d_emission_a_enregistrer(p_facture, p_valider);\n'

// Le jour du serveur, sous ses formes : ce qu'aucune fonction de l'export ne doit plus lire pour dater (le jour de Paris
// s'écrit `(now() at time zone 'Europe/Paris')::date`).
const JOUR_DU_SERVEUR = /\bcurrent_date\b|\blocaltimestamp\b|\bnow\s*\(\s*\)\s*::\s*date\b|\bcurrent_timestamp\s*::\s*date\b/i

const md5 = (texte: string) => createHash('md5').update(texte, 'utf8').digest('hex')
const nomDuFichier = (chemin: string) => chemin.split('/').pop() as string

/** Ce que la base garde (`prosrc`) : ce qui suit le délimiteur ouvrant, jusqu'au fermant s'il est là, retours chariot écartés. */
function corps(definition: string): string {
  const ouverture = /\$(\w*)\$/.exec(definition)!
  const debut = ouverture.index + ouverture[0].length
  const fin = definition.indexOf(ouverture[0], debut)
  return (fin < 0 ? definition.slice(debut) : definition.slice(debut, fin)).replace(/\r\n/g, '\n')
}

function laMigration(): { chemin: string; texte: string } {
  const trouvees = [...fichiersPrepares(), ...fichiersDuSchema()].filter((f) => MIGRATION.test(f.chemin))
  expect(trouvees.map((f) => f.chemin), 'la migration date_d_emission_exigee, une fois').toHaveLength(1)
  return trouvees[0]
}

function retourDe(motif: RegExp): string {
  const racine = new URL('../../supabase/preparees/retour/', import.meta.url).pathname
  const noms = readdirSync(racine).filter((n) => motif.test(n))
  expect(noms, `le retour ${motif}`).toHaveLength(1)
  return readFileSync(racine + noms[0], 'utf8')
}

/** La seule définition d'une fonction dans un texte. */
function seuleDefinition(nom: string, texte: string): DefinitionSql {
  const definitions = definitionsSql(nom, [{ chemin: 'texte', texte }])
  expect(definitions, `${nom}, définie une fois`).toHaveLength(1)
  return definitions[0]
}

/** La définition d'`enregistrer_facture` que la 45 remplace : la dernière de l'export, ou celle d'avant elle une fois rangée. */
function enregistrerFactureAvant(): DefinitionSql {
  const limite = nomDuFichier(laMigration().chemin)
  const fichiers = fichiersDuSchema().filter((f) => !migrationRangee('date_d_emission_exigee') || nomDuFichier(f.chemin) < limite)
  return definitionsSql('enregistrer_facture', fichiers).at(-1) as DefinitionSql
}

/** Le texte de la fonction de la date, de son `create function` au délimiteur fermant compris. */
function fonctionDeLaDate(texte: string): string {
  const debut = indiceSql(texte, 'create function public.date_d_emission_a_enregistrer(')
  expect(debut, 'la fonction de la date').toBeGreaterThanOrEqual(0)
  expect(indiceSql(texte, 'create function public.date_d_emission_a_enregistrer(', debut + 1), 'définie deux fois').toBe(-1)
  const fin = texte.indexOf('$function$;', texte.indexOf('$function$', debut) + 1)
  return texte.slice(debut, fin + '$function$;'.length)
}

/** Les codes des caractères d'une liste `chr(…) || chr(…)` qui suit `v_blancs … :=`, jusqu'au point-virgule. */
function blancsDe(texte: string): number[] {
  const m = /\bv_blancs\b[^:;]*:=([^;]+);/.exec(sansCommentaires(texte))
  expect(m, 'la liste v_blancs').not.toBeNull()
  return [...m![1].matchAll(/chr\((\d+)\)/g)].map((c) => Number(c[1]))
}

/** Le corps d'un bloc `do $balise$ … $balise$` d'un texte, sans ses commentaires. */
function bloc(texte: string, balise: string): string {
  const b = blocsDo(texte).filter((x) => texte.slice(x.debut, x.fin).startsWith(`do $${balise}$`))
  expect(b, `le bloc ${balise}`).toHaveLength(1)
  return sansCommentaires(b[0].corps)
}

describe('la date d’émission exigée à la validation (DATEEM, préparée 45)', () => {
  it('la migration, une fois — préparée, ou rangée dans l’export le jour de son application —, et son retour', () => {
    expect(laMigration().chemin).toMatch(/^supabase\/(preparees|schema)\/\d{14}_date_d_emission_exigee\.sql$/)
    expect(retourDe(RETOUR)).toContain(`drop function ${FONCTION_DE_LA_DATE};`)
  })

  it('le refus de la base est celui de l’écran, mot pour mot, sous le code 22023, une seule fois ; l’essai l’attend tel quel', () => {
    const texte = laMigration().texte
    // Aucune apostrophe droite dans les mots de l'écran : le littéral SQL n'en double aucune, il est le texte du module.
    expect(REFUS_SANS_DATE_D_EMISSION).not.toContain("'")
    expect(texte.split(`'${REFUS_SANS_DATE_D_EMISSION}'`)).toHaveLength(2)
    const apres = texte.slice(texte.indexOf(`'${REFUS_SANS_DATE_D_EMISSION}'`) + REFUS_SANS_DATE_D_EMISSION.length + 2)
    expect(apres.trimStart().startsWith("using errcode = '22023';")).toBe(true)
    const essai = readFileSync(new URL('../../supabase/essais/dateDEmissionExigee.sql', import.meta.url), 'utf8')
    expect(litterauxReunis(essai)).toContain(`'${REFUS_SANS_DATE_D_EMISSION}'`)
  })

  it('la fonction de la date : la date portée lue comme hier ; sans elle, refusée à la validation, le jour de Paris pour un brouillon', () => {
    const texte = laMigration().texte
    const f = fonctionDeLaDate(texte)
    const code = sansCommentaires(f)
    expect(code).toMatch(/\blanguage plpgsql stable set search_path = public as \$function\$/)
    expect(code).not.toMatch(/security\s+definer/i)
    expect(code).not.toMatch(JOUR_DU_SERVEUR)
    const porte = code.indexOf("if btrim(coalesce(p_facture->>'date_emission', ''), v_blancs) <> '' then")
    const lueCommeHier = code.indexOf("return (p_facture->>'date_emission')::date;")
    const validation = code.indexOf('if p_valider then')
    const refus = code.indexOf(`'${REFUS_SANS_DATE_D_EMISSION}'`)
    const paris = code.indexOf("return (now() at time zone 'Europe/Paris')::date;")
    for (const [quoi, i] of Object.entries({ porte, lueCommeHier, validation, refus, paris })) expect(i, quoi).toBeGreaterThan(0)
    expect([porte, lueCommeHier, validation, refus, paris]).toEqual([...[porte, lueCommeHier, validation, refus, paris]].sort((a, b) => a - b))
    // Une fois chacune : un second chemin vers le jour du serveur ou vers un refus se lirait ici.
    expect(code.split('return ')).toHaveLength(3)
    expect(code.split('raise exception')).toHaveLength(2)
    // Ni l'anonyme ni un connecté ne l'appellent : `enregistrer_facture` (security definer) l'appelle sous son propriétaire.
    expect(texte).toContain(`revoke all on function ${FONCTION_DE_LA_DATE} from public, anon, authenticated;`)
  })

  it('ses blancs : ceux que String.prototype.trim retire, ceux d’enregistrer_facture — une date faite de blancs est absente des deux côtés', () => {
    const blancs = blancsDe(fonctionDeLaDate(laMigration().texte))
    const trim: number[] = []
    for (let c = 0; c <= 0xffff; c++) if (String.fromCharCode(c).trim() === '') trim.push(c)
    expect(blancs).toEqual(trim)
    expect(blancs).toEqual(blancsDe(corps(enregistrerFactureAvant().definition)))
    // L'écran juge la saisie rognée de ces mêmes blancs.
    expect(refusSansDateDEmission('')).toBe(REFUS_SANS_DATE_D_EMISSION)
    expect(refusSansDateDEmission(' \t 　')).toBe(REFUS_SANS_DATE_D_EMISSION)
    expect(refusSansDateDEmission(' 2026-01-02 ')).toBeNull()
  })

  it('enregistrer_facture : le corps de production, sa ligne de la date seule changée — plus aucun jour du serveur', () => {
    const avant = enregistrerFactureAvant()
    expect(avant.definition.split(LIGNE_D_HIER)).toHaveLength(2)
    const posee = seuleDefinition('enregistrer_facture', laMigration().texte)
    expect(posee.definition).toBe(avant.definition.replace(LIGNE_D_HIER, LIGNES_DE_LA_45))
    expect(sansCommentaires(corps(posee.definition))).not.toMatch(JOUR_DU_SERVEUR)
  })

  it('les empreintes : la garde de tête nomme le corps de production, la garde de fin ceux qu’elle pose ; la 44 reprise sur eux', () => {
    const texte = laMigration().texte
    const production = md5(corps(enregistrerFactureAvant().definition))
    const posee = md5(corps(seuleDefinition('enregistrer_facture', texte).definition))
    const fonction = md5(corps(fonctionDeLaDate(texte)))
    expect(bloc(texte, 'garde')).toMatch(new RegExp(`'${production}'`))
    expect(bloc(texte, 'fin')).toMatch(new RegExp(`'${posee}'`))
    expect(bloc(texte, 'fin')).toMatch(new RegExp(`'${fonction}\\|s\\|false\\|search_path=public\\|false\\|false'`))
    // La 44 (`facture_deja_payee`), préparée ou rangée dans l'export après la 45 (317, collée le 14/12/2026) : reprise sur le
    // corps que la 45 pose, qu'elle nomme en tête et que son retour rend à l'octet ; sur le corps d'avant la 45, elle se refuse.
    const la44 = [...fichiersPrepares(), ...fichiersDuSchema()].filter((f) => MIGRATION_44.test(f.chemin))
    expect(la44.map((f) => f.chemin), 'la migration facture_deja_payee, une fois').toHaveLength(1)
    for (const p of la44) {
      const garde44 = bloc(p.texte, 'garde')
      expect(garde44).toMatch(new RegExp(`'${posee}'`))
      expect(garde44).toMatch(new RegExp(`=\\s*'${production}'\\s+then\\s+raise exception 'facture_deja_payee se colle après date_d_emission_exigee`))
      const corps44 = sansCommentaires(corps(seuleDefinition('enregistrer_facture', p.texte).definition))
      expect(corps44).toContain('v_date_emission := public.date_d_emission_a_enregistrer(p_facture, p_valider);')
      expect(corps44).not.toMatch(JOUR_DU_SERVEUR)
      expect(seuleDefinition('enregistrer_facture', retourDe(RETOUR_44)).definition)
        .toBe(seuleDefinition('enregistrer_facture', texte).definition)
    }
  })

  it('le retour : refusé tant qu’une autre fonction appelle la fonction de la date ; il rend le corps de production à l’octet', () => {
    const retour = retourDe(RETOUR)
    const texte = laMigration().texte
    const production = md5(corps(enregistrerFactureAvant().definition))
    const posee = md5(corps(seuleDefinition('enregistrer_facture', texte).definition))
    const garde = bloc(retour, 'garde')
    expect(garde).toMatch(/strpos\(p\.prosrc, 'date_d_emission_a_enregistrer'\) > 0/)
    expect(garde).toMatch(new RegExp(`is distinct from '${posee}'`))
    expect(seuleDefinition('enregistrer_facture', retour).definition).toBe(enregistrerFactureAvant().definition)
    expect(bloc(retour, 'fin')).toMatch(new RegExp(`'${production}'`))
  })

  it('la table des préparées : la 45 d’abord, la 44 après elle (tant que l’une et l’autre sont préparées)', () => {
    const tableau = JSON.parse(readFileSync(new URL('../../outils/preparees/tableau.json', import.meta.url), 'utf8')) as {
      ordre_de_la_chaine: string[]; preparees: { no: string; fichier: string; apres: string[] }[]
    }
    const ligne = (no: string) => tableau.preparees.find((p) => p.no === no)
    if (!migrationRangee('date_d_emission_exigee')) {
      expect(ligne('45')?.fichier).toBe(nomDuFichier(laMigration().chemin))
      expect(ligne('45')?.apres).toEqual([])
      if (ligne('44')) {
        expect(ligne('44')?.apres).toContain('45')
        expect(tableau.ordre_de_la_chaine.indexOf('45')).toBeLessThan(tableau.ordre_de_la_chaine.indexOf('44'))
      }
    }
  })

  // Le relevé parcourt tout l'export (plus de trois cents fonctions, chacune cherchée dans tous les fichiers) : il se paie une
  // fois, dans un `beforeAll` au délai large, jamais dans le délai du test (il passait les cinq secondes sur une machine chargée).
  const releve: { noms: number; auJourDuServeur: string[] } = { noms: 0, auJourDuServeur: [] }
  beforeAll(() => {
    const fichiers = fichiersDuSchema()
    const noms = new Set(fichiers.flatMap((f) => [...f.texte.matchAll(/create\s+(?:or\s+replace\s+)?function\s+public\.(\w+)\s*\(/gi)].map((m) => m[1].toLowerCase())))
    releve.noms = noms.size
    releve.auJourDuServeur = [...noms].filter((nom) => {
      const derniere = definitionsSql(nom, fichiers).at(-1)
      return derniere !== undefined && JOUR_DU_SERVEUR.test(sansCommentaires(corps(derniere.definition)))
    })
  }, 120_000)

  it('dans tout l’export, seule enregistrer_facture date encore du jour du serveur, et la 45 la corrige', () => {
    // Le plancher : un relevé aveugle (aucune fonction lue) ne passerait pas pour un relevé propre.
    expect(releve.noms).toBeGreaterThan(300)
    expect(releve.auJourDuServeur).toEqual(migrationRangee('date_d_emission_exigee') ? [] : ['enregistrer_facture'])
  })
})
