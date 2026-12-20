import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// LES MENTIONS DES COMPOSANTS DE TIERS, SERVIES AVEC L'APPLICATION (relecture adverse de la conversion HEIC, 19/12/2026).
//
// Pourquoi ce test existe. La conversion d'une photo HEIC charge libheif-js (LGPL-3.0 : libheif et libde265 compilés en
// WebAssembly), et la construction en publie le fichier sur l'hébergement public à chaque déploiement, drapeau baissé compris.
// La LGPL-3.0 (§ 4 a et b) et la GPL-3.0 qu'elle complète (§ 6) demandent de dire le composant et sa licence, de joindre le texte
// des licences et de donner accès à la source : public/licences/COMPOSANTS.txt, LGPL-3.0.txt et GPL-3.0.txt, que Vite copie tels
// quels dans dist/licences/. Une montée de version qui ne met pas la mention à jour la rendrait fausse sans que rien le dise.
//
// Il garde :
//   - que toute dépendance du code livré sous une licence à réciprocité (GPL, LGPL, MPL…) est soit dans la liste fermée des
//     composants mentionnés, soit une exception nommée et motivée — le scanner part du fichier de verrouillage ENTIER ;
//   - que chaque composant mentionné a sa section, à la version EXACTE du verrouillage, épinglée dans package.json, et que
//     l'empreinte SHA-256 qu'elle donne est celle du fichier installé ;
//   - que les textes des licences sont ceux du paquet, à l'octet ;
//   - que le fichier distribué l'est tel que le paquet le publie (`?url`) : la mention dit « non modifié » ;
//   - que la construction écrit aussi les licences des autres bibliothèques (`build.license` de Vite).

const racine = (chemin: string) => new URL(`../../${chemin}`, import.meta.url)
const lire = (chemin: string) => readFileSync(racine(chemin), 'utf8')
const sha256 = (chemin: string) => createHash('sha256').update(readFileSync(racine(chemin))).digest('hex')

interface PaquetVerrouille { version?: string; license?: string; dev?: boolean; devOptional?: boolean }

/** Les composants sous une licence qui demande une mention, la licence jointe et l'accès à la source : la liste fermée. */
const COMPOSANTS_MENTIONNES: Record<string, { fichierDistribue: string }> = {
  'libheif-js': { fichierDistribue: 'node_modules/libheif-js/libheif-wasm/libheif-bundle.mjs' },
}

/** Les paquets du code livré dont la licence déclarée nomme une réciprocité, mais qui n'en portent pas ici : chacun motivé. */
const EXCEPTIONS: Record<string, string> = {
  // « (MIT OR GPL-3.0-or-later) » : une double licence ; l'application la prend sous la MIT, dont la notice est dans
  // dist/licences/DEPENDANCES.md (build.license).
  jszip: 'double licence, prise sous la MIT',
}

const RECIPROCITE = /\b(A?GPL|LGPL|MPL|EPL|EUPL|CDDL|OSL|SSPL|CPAL)\b/i

function verrouillage(): Record<string, PaquetVerrouille> {
  return (JSON.parse(lire('package-lock.json')) as { packages: Record<string, PaquetVerrouille> }).packages
}

/** Le nom d'un paquet d'après sa clé du verrouillage (« node_modules/a/node_modules/@b/c » → « @b/c »). */
function nomDuPaquet(cle: string): string {
  return cle.slice(cle.lastIndexOf('node_modules/') + 'node_modules/'.length)
}

const MENTIONS = lire('public/licences/COMPOSANTS.txt')

/** La section d'un composant : de son titre « == nom version == » au titre suivant. */
function section(nom: string, version: string): string | null {
  const titre = `== ${nom} ${version} ==`
  const debut = MENTIONS.indexOf(titre)
  if (debut < 0) return null
  const suite = MENTIONS.indexOf('\n== ', debut + titre.length)
  return MENTIONS.slice(debut, suite < 0 ? undefined : suite)
}

describe('les mentions des composants de tiers', () => {
  it('toute dépendance du code livré sous une licence à réciprocité est mentionnée, ou une exception motivée', () => {
    const fautes: string[] = []
    let vus = 0
    for (const [cle, paquet] of Object.entries(verrouillage())) {
      if (cle === '' || paquet.dev || paquet.devOptional) continue
      vus += 1
      const nom = nomDuPaquet(cle)
      if (paquet.license === undefined || !RECIPROCITE.test(paquet.license)) continue
      if (nom in COMPOSANTS_MENTIONNES || nom in EXCEPTIONS) continue
      fautes.push(`${nom} (${paquet.license})`)
    }
    expect(fautes).toEqual([])
    // Un plancher : un verrouillage lu de travers (aucun paquet de production) ne passe pas pour « rien à mentionner ».
    expect(vus).toBeGreaterThan(50)
    // Une exception sans objet se retire : le paquet est toujours là, sous une licence à réciprocité.
    for (const nom of Object.keys(EXCEPTIONS)) {
      expect(RECIPROCITE.test(verrouillage()[`node_modules/${nom}`]?.license ?? ''), nom).toBe(true)
    }
  })

  for (const [nom, { fichierDistribue }] of Object.entries(COMPOSANTS_MENTIONNES)) {
    it(`${nom} : sa section, à la version exacte du verrouillage, épinglée, et l'empreinte du fichier installé`, () => {
      const verrouille = verrouillage()[`node_modules/${nom}`]
      expect(verrouille?.version, `${nom} absent du verrouillage`).toMatch(/^\d+\.\d+\.\d+$/)
      const version = verrouille!.version!
      // Épinglée : « ^1.23.5 » laisserait une installation neuve prendre 1.24 sous une mention de 1.23.5.
      const dependances = (JSON.parse(lire('package.json')) as { dependencies: Record<string, string> }).dependencies
      expect(dependances[nom]).toBe(version)
      // La version installée est celle du verrouillage (une installation périmée ne juge pas la mention).
      expect((JSON.parse(lire(`node_modules/${nom}/package.json`)) as { version: string }).version).toBe(version)
      const texte = section(nom, version)
      expect(texte, `aucune section « == ${nom} ${version} == » dans public/licences/COMPOSANTS.txt`).not.toBeNull()
      expect(texte).toContain(`Paquet npm : ${nom}, version ${version}`)
      expect(texte).toContain(`https://registry.npmjs.org/${nom}/-/${nom}-${version}.tgz`)
      expect(texte).toContain(`SHA-256 : ${sha256(fichierDistribue)}`)
    })
  }

  it('libheif-js : les versions de libheif et de libde265 dites, et l’empreinte du binaire WebAssembly qu’il porte', () => {
    const texte = section('libheif-js', verrouillage()['node_modules/libheif-js'].version!)!
    expect(texte).toContain('libheif 1.23.5')
    expect(texte).toContain('libde265 1.0.15')
    expect(texte).toContain(`SHA-256 ${sha256('node_modules/libheif-js/libheif-wasm/libheif.wasm')}`)
    // Le binaire du fichier distribué est bien ce fichier .wasm (en base64 dans l'ESM) : l'empreinte dite est la sienne.
    const esm = lire('node_modules/libheif-js/libheif-wasm/libheif-bundle.mjs')
    const base64 = esm.match(/[A-Za-z0-9+/=]{100000,}/g) ?? []
    expect(base64).toHaveLength(1)
    expect(createHash('sha256').update(Buffer.from(base64[0] ?? '', 'base64')).digest('hex'))
      .toBe(sha256('node_modules/libheif-js/libheif-wasm/libheif.wasm'))
  })

  it('les textes des licences sont ceux du paquet, à l’octet', () => {
    expect(lire('public/licences/LGPL-3.0.txt')).toBe(lire('node_modules/libheif-js/LICENSE'))
    const lgpl = lire('public/licences/LGPL-3.0.txt')
    expect(lgpl).toContain('GNU LESSER GENERAL PUBLIC LICENSE')
    expect(lgpl).toContain('Version 3, 29 June 2007')
    const gpl = lire('public/licences/GPL-3.0.txt')
    expect(lire('node_modules/libheif-js/libheif/LICENSE')).toContain(gpl)
    expect(gpl.trimStart().startsWith('GNU GENERAL PUBLIC LICENSE')).toBe(true)
    expect(gpl).toContain('Version 3, 29 June 2007')
    expect(gpl).toContain('END OF TERMS AND CONDITIONS')
    expect(gpl).not.toContain('MIT License')
    expect(gpl).not.toContain('GNU LESSER GENERAL PUBLIC LICENSE')
    for (const f of ['LGPL-3.0.txt', 'GPL-3.0.txt', 'DEPENDANCES.md']) expect(MENTIONS).toContain(`/licences/${f}`)
  })

  it('le fichier de libheif est distribué tel que le paquet le publie : importé par `?url`, jamais par un import qui le réécrit', () => {
    const source = lire('src/lib/conversionHeic.ts')
    expect(source).toContain("from 'libheif-js/libheif-wasm/libheif-bundle.mjs?url'")
    // Un `import('…')` de TYPE (`= import(…)`, `typeof import(…)`) n'emporte rien dans la construction : seuls les autres comptent.
    const imports = [...source.matchAll(/(?:from\s*|(?<!(?:=|typeof)\s*)import\s*\(\s*)'(libheif-js[^']*)'/g)].map((m) => m[1])
    expect(imports.length).toBeGreaterThan(0)
    expect(imports.filter((i) => !i.endsWith('?url'))).toEqual([])
    expect(MENTIONS).toContain('NON MODIFIÉE')
  })

  it('la page « Licences des composants » lit ce fichier même (`?raw`), et ne recopie ni un nom de composant ni une version', () => {
    // Le code, sans ses commentaires (qui peuvent nommer le composant pour dire le pourquoi) : ce que la page affiche ou calcule.
    const sansCommentaires = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    const page = sansCommentaires(lire('src/pages/LicencesDesComposants.tsx'))
    expect(page).toContain("from '../../public/licences/COMPOSANTS.txt?raw'")
    const vue = sansCommentaires(lire('src/lib/licencesDesComposants.ts'))
    expect(vue).toContain('export function composantsDesMentions')
    for (const [nom] of Object.entries(COMPOSANTS_MENTIONNES)) {
      const version = verrouillage()[`node_modules/${nom}`].version!
      for (const source of [page, vue]) {
        expect(source).not.toContain(version)
        expect(source).not.toContain(nom)
      }
    }
    // Ni la version de ce qu'il embarque (libheif, libde265).
    for (const source of [page, vue]) expect(source).not.toMatch(/\b\d+\.\d+\.\d+\b/)
  })

  it('la construction écrit les licences des autres bibliothèques dans dist/licences/DEPENDANCES.md', () => {
    expect(lire('vite.config.ts')).toMatch(/build:\s*\{\s*license:\s*\{\s*fileName:\s*'licences\/DEPENDANCES\.md'\s*\}\s*\}/)
  })
})
