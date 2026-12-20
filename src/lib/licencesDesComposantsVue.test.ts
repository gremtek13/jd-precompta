import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  adresseDuTexte, composantsDesMentions, MOTS_DES_LICENCES, nomDeLaLicence, TEXTES_SERVIS,
} from './licencesDesComposants'
import { motsDuCabinet } from './espaceVentes'

// LA PAGE « LICENCES DES COMPOSANTS » (HEIC-Q4) : ce qu'elle tire de public/licences/COMPOSANTS.txt, sans rien recopier.
// La cohérence du fichier avec le verrouillage, les fichiers installés et la construction : licencesDesComposants.test.ts.

const MENTIONS = readFileSync(new URL('../../public/licences/COMPOSANTS.txt', import.meta.url), 'utf8')

describe('composantsDesMentions', () => {
  it('lit libheif-js du fichier servi : sa version épinglée, sa licence, son usage et ce qu’il embarque', () => {
    const version = (JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { dependencies: Record<string, string> }).dependencies['libheif-js']
    const composants = composantsDesMentions(MENTIONS)
    expect(composants.map((c) => c.nom)).toEqual(['libheif-js'])
    const [libheif] = composants
    expect(libheif.version).toBe(version)
    expect(libheif.licence).toBe('LGPL-3.0')
    expect(libheif.usage).toMatch(/^la conversion en JPEG, dans le navigateur, d'une photo HEIC .* comme pièce\.$/)
    expect(libheif.contenu).toHaveLength(2)
    expect(libheif.contenu[0]).toMatch(/^libheif \d+\.\d+\.\d+, le décodeur du format HEIF\/HEIC, sous la GNU Lesser General Public License, version 3$/)
    expect(libheif.contenu[1]).toMatch(/^libde265 \d+\.\d+\.\d+, .* sous la GNU Lesser General Public License, version 3$/)
  })

  it('suit une montée de version : le titre et la ligne du paquet font la version, rien d’écrit ailleurs', () => {
    const monte = MENTIONS.replace(/libheif-js 1\.23\.5/g, 'libheif-js 1.24.0').replace('libheif-js, version 1.23.5', 'libheif-js, version 1.24.0')
    expect(composantsDesMentions(monte)[0].version).toBe('1.24.0')
  })

  it('refuse une section à moitié : la ligne du paquet ou celle de l’usage absente lève, jamais une page qui tait la licence', () => {
    expect(() => composantsDesMentions(MENTIONS.replace(/^Paquet npm : .*$/m, ''))).toThrow(/Paquet npm/)
    expect(() => composantsDesMentions(MENTIONS.replace("Ce qu'il fait ici : ", 'Usage : '))).toThrow(/Ce qu'il fait ici/)
    // Une version du titre qui ne suit pas celle du paquet : la ligne attendue manque.
    expect(() => composantsDesMentions(MENTIONS.replace('== libheif-js 1.23.5 ==', '== libheif-js 1.23.6 =='))).toThrow(/Paquet npm/)
  })

  it('un fichier en fins de ligne CRLF se lit de même ; un texte sans section ne rend aucun composant', () => {
    expect(composantsDesMentions(MENTIONS.replace(/\n/g, '\r\n'))).toEqual(composantsDesMentions(MENTIONS))
    expect(composantsDesMentions('rien')).toEqual([])
  })
})

describe('les textes servis et leurs adresses', () => {
  it('les quatre textes que COMPOSANTS.txt annonce, chacun un fichier de public/licences/ ou écrit par la construction', () => {
    expect(TEXTES_SERVIS.map((t) => t.fichier)).toEqual(['COMPOSANTS.txt', 'LGPL-3.0.txt', 'GPL-3.0.txt', 'DEPENDANCES.md'])
    for (const { fichier } of TEXTES_SERVIS) expect(MENTIONS.includes(`/licences/${fichier}`) || fichier === 'COMPOSANTS.txt').toBe(true)
  })
  it('des fichiers statiques sous la base de la construction, jamais une route du routeur (aucun « # »)', () => {
    expect(adresseDuTexte('/', 'LGPL-3.0.txt')).toBe('/licences/LGPL-3.0.txt')
    expect(adresseDuTexte('/sous/', 'GPL-3.0.txt')).toBe('/sous/licences/GPL-3.0.txt')
    expect(adresseDuTexte('/sous', 'GPL-3.0.txt')).toBe('/sous/licences/GPL-3.0.txt')
    expect(adresseDuTexte('/', 'COMPOSANTS.txt')).not.toContain('#')
  })
  it('le nom long de la LGPL ; une licence inconnue sous son identifiant', () => {
    expect(nomDeLaLicence('LGPL-3.0')).toBe('GNU Lesser General Public License, version 3 (LGPL-3.0)')
    expect(nomDeLaLicence('MIT')).toBe('MIT')
  })
})

describe('les mots', () => {
  it('le client est tutoyé, sans forme du cabinet ; le cabinet est vouvoyé, sans tutoiement', () => {
    const communs = [MOTS_DES_LICENCES.titre, MOTS_DES_LICENCES.presentation, MOTS_DES_LICENCES.servi, MOTS_DES_LICENCES.sources,
      MOTS_DES_LICENCES.garantie, MOTS_DES_LICENCES.textes, ...TEXTES_SERVIS.map((t) => t.titre)]
    expect([...communs, MOTS_DES_LICENCES.adresse.client].flatMap(motsDuCabinet)).toEqual([])
    expect(MOTS_DES_LICENCES.adresse.client).toMatch(/^Tu /)
    expect(MOTS_DES_LICENCES.adresse.cabinet).toMatch(/^Vous /)
    expect([...communs, MOTS_DES_LICENCES.adresse.cabinet].filter((t) => /\b(tu|ton|ta|tes|toi)\b/i.test(t))).toEqual([])
  })
})
