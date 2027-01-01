import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fichiersDuSchema, fichiersPrepares } from '../test/schema'

// L'ORDRE ÉCRIT DE LA DOUBLE AUTHENTIFICATION EXIGÉE (C7, second temps ; la préparée 20 `deux_facteurs_exiges` et son retour ;
// relecture des préparées du 01/01/2027, prep-20#1).
//
// La base ne voit pas les deux drapeaux : `DEUX_FACTEURS_EXIGES_EXPORTE` vit dans l'application, `DEUX_FACTEURS_EXIGES_EN_BASE`
// dans chaque Edge Function qui porte le bloc DEUX FACTEURS. Levés, l'écran appelle `ma_double_authentification` et les
// fonctions `deux_facteurs_satisfaits`, que le second temps du retour supprime : joué avant de les baisser, le retour fermerait
// toute session sans code (« rien ne s'ouvre ») et rendrait 503 à chaque appel de ces fonctions. Aucune garde ne peut le
// refuser ; seul l'ordre écrit le tient. Ce garde vérifie qu'il l'est : dans l'en-tête du retour, AVANT le premier temps (les
// deux drapeaux, chaque fonction qui porte le bloc nommée, et leur nombre, lu dans le dépôt), dans les refus de la garde du
// second temps, dans l'en-tête de la migration (l'aller : les fonctions avant l'écran, qui seul offre de poser une exigence)
// et dans le point « 20 en dernier » du document de l'ordre de collage (docs/conceptions/60-…). Des fautes plantées le prouvent.

const RACINE = new URL('../../', import.meta.url).pathname
const EXPORTE = 'DEUX_FACTEURS_EXIGES_EXPORTE'
const EN_BASE = 'DEUX_FACTEURS_EXIGES_EN_BASE'
const DEBUT_DU_BLOC = '// ── DÉBUT DEUX FACTEURS'
/** Le nombre des fonctions, tel que les textes l'écrivent ; un nombre sans mot est lui-même une faute, à compléter ici. */
const NOMBRES: Record<number, string> = { 12: 'douze', 13: 'treize', 14: 'quatorze', 15: 'quinze', 16: 'seize', 17: 'dix-sept' }

interface Textes {
  retour: string
  migration: string
  document: string
  /** Les Edge Functions qui portent le bloc DEUX FACTEURS, lues dans supabase/functions/. */
  fonctions: string[]
}

function entre(texte: string, debut: string, fin: string): string {
  const i = texte.indexOf(debut)
  const j = i >= 0 ? texte.indexOf(fin, i + debut.length) : -1
  return i >= 0 && j > i ? texte.slice(i, j) : ''
}

const nomme = (texte: string, fonction: string) => new RegExp(`(^|[^a-z-])${fonction}([^a-z-]|$)`, 'm').test(texte)

function fautesDeLOrdre({ retour, migration, document, fonctions }: Textes): string[] {
  const fautes: string[] = []
  const nombre = NOMBRES[fonctions.length]
  if (!nombre) fautes.push(`aucun mot pour ${fonctions.length} fonctions : compléter NOMBRES`)

  // Le retour : L'ORDRE, dans l'en-tête, avant le premier temps.
  const premierTemps = retour.indexOf('-- ══ PREMIER TEMPS')
  const entete = premierTemps >= 0 ? retour.slice(0, premierTemps) : ''
  const debutDeLOrdre = entete.indexOf("L'ORDRE : D'ABORD l'application")
  if (debutDeLOrdre < 0) fautes.push("retour : l'en-tête ne dit pas « L'ORDRE : D'ABORD l'application » avant le premier temps")
  const ordre = debutDeLOrdre >= 0 ? entete.slice(debutDeLOrdre) : ''
  for (const drapeau of [EXPORTE, EN_BASE]) if (!ordre.includes(drapeau)) fautes.push(`retour : l'ordre ne nomme pas ${drapeau}`)
  for (const f of fonctions) if (!nomme(ordre, f)) fautes.push(`retour : l'ordre ne nomme pas la fonction ${f}`)
  if (nombre && !ordre.includes(`les ${nombre} fonctions`)) fautes.push(`retour : l'ordre ne dit pas « les ${nombre} fonctions »`)
  const baisser = ordre.search(/-- +1\. [^\n]*baisser/)
  const redeployer = ordre.search(/-- +2\. [^\n]*remise en ligne/)
  const lesDeuxTemps = ordre.search(/-- +3\. Le premier temps/)
  if (baisser < 0 || redeployer < baisser || lesDeuxTemps < redeployer) {
    fautes.push("retour : l'ordre ne va pas des drapeaux baissés à la remise en ligne, puis au premier temps")
  }

  // La garde du second temps redit l'ordre dans ses refus.
  const garde = entre(retour, 'do $garde_second$', '$garde_second$;')
  if (!garde) fautes.push('retour : pas de garde du second temps')
  for (const drapeau of [EXPORTE, EN_BASE]) if (garde && !garde.includes(drapeau)) fautes.push(`retour : la garde du second temps ne redit pas ${drapeau}`)

  // La migration : l'aller, dans son en-tête — les fonctions levées avant l'écran, le retour après les drapeaux baissés.
  const enTete = migration.slice(0, Math.max(migration.indexOf('\ndo $garde$'), 0))
  const aller = enTete.includes('-- ORDRE :') ? enTete.slice(enTete.indexOf('-- ORDRE :')) : ''
  if (!aller) fautes.push("migration : son en-tête n'a pas d'ORDRE")
  const iBase = aller.indexOf(EN_BASE)
  const iExporte = aller.indexOf(EXPORTE)
  if (iBase < 0 || iExporte < iBase) fautes.push(`migration : l'aller ne lève pas ${EN_BASE} avant ${EXPORTE}`)
  if (!/Retour :[\s\S]*les deux drapeaux baissés[\s\S]*PUIS ses deux temps/.test(aller)) {
    fautes.push("migration : l'ordre ne dit pas le retour APRÈS les deux drapeaux baissés")
  }

  // Le document de l'ordre de collage : le point « 20 en dernier ».
  const point = entre(document, '3. **20 en dernier**', '\n4. ')
  if (!point) fautes.push('document : pas de point « 20 en dernier »')
  else {
    const pBase = point.indexOf(EN_BASE)
    const pExporte = point.indexOf(EXPORTE)
    if (pBase < 0 || pExporte < pBase) fautes.push(`document : l'aller ne lève pas ${EN_BASE} avant ${EXPORTE}`)
    const retourDit = point.indexOf('Son retour')
    const baisses = point.indexOf('drapeaux baissés', retourDit)
    const puis = point.indexOf('PUIS le premier temps', baisses)
    if (retourDit < 0 || baisses < 0 || puis < 0) fautes.push('document : le retour ne dit pas les drapeaux baissés avant le premier temps')
    if (nombre && !point.includes(`les ${nombre} fonctions`)) fautes.push(`document : le point ne dit pas « les ${nombre} fonctions »`)
  }
  return fautes
}

function lire(chemin: string): string {
  return readFileSync(RACINE + chemin, 'utf8')
}

function textesDuDepot(): Textes {
  const fonctions = readdirSync(RACINE + 'supabase/functions')
    .filter((n) => existsSync(`${RACINE}supabase/functions/${n}/index.ts`))
    .filter((n) => lire(`supabase/functions/${n}/index.ts`).includes(DEBUT_DU_BLOC))
    .sort()
  // La migration, préparée ou rangée dans l'export sous la version de son application ; son retour reste dans preparees/retour.
  const migration = [...fichiersDuSchema(), ...fichiersPrepares()].find((f) => /\d{14}_deux_facteurs_exiges\.sql$/.test(f.chemin))?.texte ?? ''
  const retour = readdirSync(RACINE + 'supabase/preparees/retour').find((n) => /^\d{14}_retour_deux_facteurs_exiges\.sql$/.test(n))
  const document = readdirSync(RACINE + 'docs/conceptions').find((n) => n.startsWith('60-'))
  return {
    fonctions,
    migration,
    retour: retour ? lire(`supabase/preparees/retour/${retour}`) : '',
    document: document ? lire(`docs/conceptions/${document}`) : '',
  }
}

describe('l’ordre écrit de la double authentification exigée (prep-20#1)', () => {
  const depot = textesDuDepot()

  it('les textes existent, et les drapeaux qu’ils nomment aussi', () => {
    expect(depot.migration).not.toBe('')
    expect(depot.retour).not.toBe('')
    expect(depot.document).not.toBe('')
    // Le plancher : les quatorze du 12/11/2026 (edgeFunctionsDeuxFacteurs.test.ts) ; un garde qui n'en lirait aucune serait aveugle.
    expect(depot.fonctions.length).toBeGreaterThanOrEqual(14)
    expect(lire('src/lib/deuxFacteursExiges.ts')).toMatch(new RegExp(`export const ${EXPORTE} = (true|false)\\b`))
    for (const f of depot.fonctions) expect(lire(`supabase/functions/${f}/index.ts`), f).toMatch(new RegExp(`const ${EN_BASE} = (true|false)\\b`))
  })

  it('l’en-tête du retour, sa garde, l’en-tête de la migration et le document disent l’ordre', () => {
    expect(fautesDeLOrdre(depot)).toEqual([])
  })

  describe('des fautes plantées le prouvent', () => {
    it('une fonction qui porte le bloc sans être nommée par l’ordre du retour, et le nombre qui ne suit plus', () => {
      const fautes = fautesDeLOrdre({ ...depot, fonctions: [...depot.fonctions, 'nouvelle-fonction'] })
      expect(fautes).toContain("retour : l'ordre ne nomme pas la fonction nouvelle-fonction")
      expect(fautes.some((f) => f.startsWith("retour : l'ordre ne dit pas « les "))).toBe(true)
      expect(fautes.some((f) => f.startsWith('document : le point ne dit pas « les '))).toBe(true)
    })

    it('une fonction nommée qui quitte l’ordre du retour', () => {
      const retour = depot.retour.replace(/\bsend-email, /, '')
      expect(retour).not.toBe(depot.retour)
      expect(fautesDeLOrdre({ ...depot, retour })).toEqual(["retour : l'ordre ne nomme pas la fonction send-email"])
    })

    it('le premier temps avant les drapeaux baissés, ou l’ordre sorti de l’en-tête', () => {
      const ligne = depot.retour.match(/-- +3\. Le premier temps[^\n]*\n/)?.[0] ?? ''
      expect(ligne).not.toBe('')
      const interverti = depot.retour.replace(ligne, '').replace(/-- +1\. /, (debut) => ligne + debut)
      expect(fautesDeLOrdre({ ...depot, retour: interverti })).toContain(
        "retour : l'ordre ne va pas des drapeaux baissés à la remise en ligne, puis au premier temps")
      const sansOrdre = depot.retour.replace("L'ORDRE : D'ABORD l'application", 'Ordre libre')
      expect(fautesDeLOrdre({ ...depot, retour: sansOrdre })).toContain(
        "retour : l'en-tête ne dit pas « L'ORDRE : D'ABORD l'application » avant le premier temps")
    })

    it('la garde du second temps qui ne redit plus les drapeaux', () => {
      const garde = entre(depot.retour, 'do $garde_second$', '$garde_second$;')
      const retour = depot.retour.replace(garde, garde.replaceAll(EXPORTE, 'le drapeau de l’écran'))
      expect(fautesDeLOrdre({ ...depot, retour })).toEqual([`retour : la garde du second temps ne redit pas ${EXPORTE}`])
    })

    it('l’aller inversé dans l’en-tête de la migration, ou dans le document', () => {
      const inverser = (t: string) => t.replace(EN_BASE, '@@').replace(EXPORTE, EN_BASE).replace('@@', EXPORTE)
      // La section ORDRE seule : l'en-tête nomme les deux drapeaux plus haut, dans l'ordre inverse (ce qu'ils gardent).
      const enTete = depot.migration.slice(0, depot.migration.indexOf('\ndo $garde$'))
      const aller = enTete.slice(enTete.indexOf('-- ORDRE :'))
      const migration = depot.migration.replace(aller, inverser(aller))
      expect(migration).not.toBe(depot.migration)
      expect(fautesDeLOrdre({ ...depot, migration })).toContain(`migration : l'aller ne lève pas ${EN_BASE} avant ${EXPORTE}`)
      const point = entre(depot.document, '3. **20 en dernier**', '\n4. ')
      const document = depot.document.replace(point, inverser(point))
      expect(fautesDeLOrdre({ ...depot, document })).toContain(`document : l'aller ne lève pas ${EN_BASE} avant ${EXPORTE}`)
    })

    it('le retour du document sans ses drapeaux baissés avant le premier temps', () => {
      const point = entre(depot.document, '3. **20 en dernier**', '\n4. ')
      const document = depot.document.replace(point, point.replace('PUIS le premier temps', 'et le premier temps'))
      expect(fautesDeLOrdre({ ...depot, document })).toEqual(['document : le retour ne dit pas les drapeaux baissés avant le premier temps'])
    })
  })
})
