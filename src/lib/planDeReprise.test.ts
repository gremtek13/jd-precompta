import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// docs-plan-de-reprise#1 et #3 (relecture adverse du 01/01/2027) : PLAN_DE_REPRISE.md confronté à ce qu'il décrit.
//  - L'étape 6 fait reverser la copie des fichiers : chaque nature du manifeste et chaque seau de la copie
//    (src/lib/copieDesFichiers.ts, lus dans la SOURCE : ce sont des types) y sont nommés, et rien ne renvoie plus tout au
//    seau `pieces` ni les originaux repris au pack seul.
//  - L'étape 2 dit autant de catégories communes que `reprise/categories_communes.sql` en insère, et ne date plus un compte
//    de migrations qui vieillit à chaque collage.
//  - L'étape 8 ne dit plus qu'une fonction se recopie, alors que les seize s'importent.

const RACINE = new URL('../../', import.meta.url)
const lire = (chemin: string) => readFileSync(new URL(chemin, RACINE), 'utf8')
const PLAN = lire('PLAN_DE_REPRISE.md')
const COPIE = lire('src/lib/copieDesFichiers.ts')

/** Le §4, « L'ordre de reprise » : d'autres sections ont aussi des listes numérotées. */
const ORDRE = PLAN.slice(PLAN.indexOf('## 4. L'), PLAN.indexOf('## 5. '))

/** Le texte d'une étape numérotée du §4, de « N. ** » à l'étape suivante. */
function etape(n: number): string {
  expect(ORDRE.length, 'le §4 introuvable').toBeGreaterThan(100)
  const debut = ORDRE.indexOf(`\n${n}. **`)
  const fin = ORDRE.indexOf(`\n${n + 1}. **`, debut)
  expect(debut, `étape ${n} introuvable`).toBeGreaterThan(0)
  return ORDRE.slice(debut, fin > debut ? fin : undefined)
}

/** Les membres d'une union de chaînes exportée par la source (`export type Nom = 'a' | 'b'`). */
function union(nom: string): string[] {
  const m = new RegExp(`export type ${nom} = ([^\\n]+)`).exec(COPIE)
  expect(m, `${nom} introuvable dans copieDesFichiers.ts`).not.toBeNull()
  return [...m![1].matchAll(/'([^']+)'/g)].map((x) => x[1])
}

const NOMBRES: Record<string, number> = { dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14 }

describe('PLAN_DE_REPRISE.md dit ce que l’application fait', () => {
  it('l’étape 6 reverse chaque nature de la copie dans son seau, chacun nommé', () => {
    const six = etape(6)
    const seaux = union('SeauCopie')
    const natures = union('NatureDuFichier')
    expect(seaux).toEqual(expect.arrayContaining(['pieces', 'ventes', 'documents-cabinet']))
    expect(natures.length).toBeGreaterThanOrEqual(5)
    for (const seau of seaux) expect(six, `le seau ${seau}`).toContain(`\`${seau}\``)
    // Chaque nature a sa ligne au tableau, avec son seau : celui que copieDesFichiers.ts lui donne.
    for (const nature of natures) {
      const ligne = six.split('\n').find((l) => l.trimStart().startsWith(`| \`${nature}\``))
      expect(ligne, `la nature ${nature} n’a pas sa ligne au tableau de l’étape 6`).toBeDefined()
      const seau = new RegExp(`nature: '${nature}', seau: '([^']+)'`).exec(COPIE)?.[1]
      expect(seau, nature).toBeDefined()
      expect(ligne).toContain(`\`${seau}\``)
    }
    expect(six).toContain('`documents_cabinet.chemin`')
    expect(six).not.toMatch(/reverser dans le seau `pieces`, aux chemins/)
    expect(six).not.toMatch(/reverser à la main depuis le\s+pack/)
  })

  it('le §2 compte les documents du cabinet dans le contenu de la copie', () => {
    const ligne = PLAN.split('\n').find((l) => l.startsWith('| **Les fichiers**'))
    expect(ligne).toMatch(/La copie des fichiers[^|]*document que le cabinet met à disposition/)
  })

  it('l’étape 2 dit autant de catégories communes que categories_communes.sql en insère', () => {
    const sql = lire('supabase/schema/reprise/categories_communes.sql')
      .split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n')
    const insertion = sql.slice(sql.indexOf('insert into public.categories'), sql.indexOf('do $$', sql.indexOf('insert into public.categories')))
    const nombre = [...insertion.matchAll(/\('[0-9a-f-]{36}'::uuid, /g)].length
    expect(nombre).toBeGreaterThan(0)
    const deux = etape(2)
    const dits = [...deux.matchAll(/\b(?:en a|vérifie les) (dix|onze|douze|treize|quatorze)\b/g)].map((m) => NOMBRES[m[1]])
    expect(dits.length).toBeGreaterThan(0)
    for (const dit of dits) expect(dit).toBe(nombre)
  })

  it('l’étape 2 ne donne plus un compte daté des migrations', () => {
    expect(etape(2)).not.toMatch(/\b\d{3} en production le \d{2}\/\d{2}\/\d{4}/)
  })

  it('l’étape 8 dit que chaque fonction du dépôt s’importe, et n’en dit aucune recopiée', () => {
    const huit = etape(8)
    const fonctions = readdirSync(new URL('supabase/functions/', RACINE), { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith('_')).map((d) => d.name)
    expect(fonctions).toHaveLength(16)
    expect(huit).toMatch(/Les seize fonctions ne se recopient plus/)
    expect(huit).not.toMatch(/se recopient encore/)
  })
})

// jour-14#1 (relecture adverse des documents du 01/01/2027) : l'étape 6 faisait reverser un fichier « sous le type de son
// extension » — l'original XML d'une facture reprise sous un type XML, que le seau `ventes` refuse, ou qu'il garde si ses
// bornes ont été levées. Le type à redonner est celui que l'application lui avait donné, confronté ici au vrai module.
describe('l’étape 6 reverse chaque fichier sous le type que l’application lui avait donné', () => {
  const ligneDe = (nature: string) => etape(6).split('\n').find((l) => l.trimStart().startsWith(`| \`${nature}\``)) ?? ''
  const types = (texte: string) => [...texte.matchAll(/`([a-z]+\/[a-z0-9.+-]+)`/g)].map((m) => m[1])

  it('l’original repris : les types de preparerOriginalDImport, le `.xml` en text/plain, jamais un type XML', async () => {
    const { TYPES_DES_ORIGINAUX_D_IMPORT, typeDUnOriginal, extensionDeLOriginal, TYPES_ADMIS } = await import('./bornesStockage')
    const ligne = ligneDe('original_repris')
    const derniere = ligne.split('|').filter((c) => c.trim() !== '').at(-1) ?? ''
    expect([...new Set(types(derniere))].sort()).toEqual([...TYPES_DES_ORIGINAUX_D_IMPORT].sort())
    // Le XML d'une facture est rangé en text/plain, sous l'extension `.xml` : c'est ce couple que le document dit.
    const xml = new TextEncoder().encode('<?xml version="1.0"?><rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100">')
    expect(typeDUnOriginal('facture.xml', xml)).toBe('text/plain')
    expect(extensionDeLOriginal('text/plain')).toBe('xml')
    expect(derniere).toMatch(/`\.xml` en `text\/plain`/)
    for (const type of types(derniere)) expect(TYPES_ADMIS.ventes as readonly string[]).toContain(type)
    const six = etape(6).replace(/\s+/g, ' ')
    expect(six).not.toMatch(/se reverse sous le type de son extension/)
    expect(six).toMatch(/jamais sous un type XML \(`application\/xml`, `text\/xml`\)/)
  })

  it('le document du cabinet et la version lisible : les types que leur seau admet', async () => {
    const { TYPES_DES_DOCUMENTS_DU_CABINET, TYPES_ADMIS } = await import('./bornesStockage')
    expect(types(ligneDe('document_du_cabinet')).sort()).toEqual([...TYPES_DES_DOCUMENTS_DU_CABINET].sort())
    expect(types(ligneDe('version_lisible'))).toEqual(['application/pdf'])
    expect(types(ligneDe('piece')).sort()).toEqual([...TYPES_ADMIS.pieces].sort())
  })

  // jourd-19#1 : l'étape 6 exigeait un type que le dépôt qu'elle décrivait (le tableau de bord) ne laisse pas choisir, et
  // levait les bornes de `pieces` « si le système impose un autre type » — le fichier y entrait alors sous ce type-là. Elle
  // nomme désormais un dépôt qui fixe le type, pour les trois seaux, et ne lève aucune borne.
  it('un dépôt qui fixe le type, pour les trois seaux, et aucune borne levée', () => {
    const six = etape(6).replace(/\s+/g, ' ')
    expect(six).not.toMatch(/impose un autre type, lever les bornes/)
    expect(six).not.toMatch(/lever les bornes le temps de reverser/)
    expect(six).toMatch(/Aucune borne ne se lève, pour aucun seau/)
    expect(six).toMatch(/Reverser donc par l'API du stockage, qui fixe le type\*\*, pour les trois seaux/)
    expect(six).toContain('{ contentType: <type>, upsert: false }')
    // Ce que l'étape dit du client installé se confronte à lui : sa version, et qu'un Blob y perd `contentType`.
    const version = (JSON.parse(lire('node_modules/@supabase/storage-js/package.json')) as { version: string }).version
    expect(six).toContain(`(storage-js ${version})`)
    expect(lire('src/lib/bornesStockage.ts')).toContain(`storage-js ${version}`)
    expect(lire('src/lib/bornesStockage.ts').replace(/\s*\/\/\s*/g, ' ')).toMatch(/`Blob` en multipart et y IGNORE l'option `contentType`/)
    expect(six).toMatch(/pour un `Blob`, ce client ignore `contentType` et envoie le type du Blob/)
    // Ce qu'aucun fichier du dépôt n'établit se dit à vérifier, jamais à l'indicatif.
    expect(six).toMatch(/restent à vérifier le jour venu/)
  })
})
