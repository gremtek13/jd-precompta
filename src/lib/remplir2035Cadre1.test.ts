import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { CADRE_1_SANS_CASE } from './casesDeduites2035'
import type { Cadre1ARemplir } from './casesDeduites2035'

// LES CASES DÉDUITES DU CADRE 1, SUR LE VRAI FORMULAIRE (conception 66, § 9 ; 04/12/2026). Le pdf.js du navigateur touche au DOM
// dès l'import : il est remplacé par sa version « legacy », comme dans remplir2035.test.ts.
vi.mock('pdfjs-dist', async () => await import('pdfjs-dist/legacy/build/pdf.mjs'))
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', async () => {
  const { createRequire } = await import('node:module')
  const { pathToFileURL } = await import('node:url')
  return { default: pathToFileURL(createRequire(import.meta.url).resolve('pdfjs-dist/legacy/build/pdf.worker.mjs')).href }
})

const { remplir2035 } = await import('./remplir2035')

const ENTETE = { nom: 'DUPONT', activite: 'Infirmier', siret: '12345678900011' }
// La date de modification que pdf-lib inscrit à chaque chargement : figée, pour que deux PDF identiques le soient à l'octet.
const INSTANT = new Date('2026-12-04T10:00:00Z')

// Le haché du PDF de ces mêmes cases, relevé le 04/12/2026 sur le code d'AVANT ce changement (remplir2035 à cinq paramètres) :
// sans cadre, ou sans case déduite, le PDF doit rester celui-là, à l'octet près. Relevé de nouveau le 05/12/2026 : la relecture à
// l'œil a déplacé la nature de l'activité (« Infirmier ») passé le filet de sa cellule (gabarit2035.ts) ; sans activité, le PDF
// de ce jour est celui d'avant, à l'octet près (f6029eaa…, relevé sur les deux codes), seule l'activité a bougé.
// Relevée de nouveau le 12/12/2026 : le chiffre de la case étroite du SIRET (page 2) s'écrit à 7,5 points (`tailleDansLaCellule`), seul changement.
const HACHE_D_HIER = '1a4a20ed4396aa08e54f0249438266e146f47606d225cf8ed1261ca62f66a2fd'

interface Fragment { texte: string; x: number; y: number; largeur: number }

async function fragmentsDeLaPage1(pdf: Uint8Array): Promise<Fragment[]> {
  const doc = await pdfjs.getDocument({ data: pdf.slice(0) }).promise
  const items = (await (await doc.getPage(1)).getTextContent()).items
  return items.flatMap((i) => ('str' in i && i.str.trim() !== ''
    ? [{ texte: i.str.trim(), x: i.transform[4], y: i.transform[5], largeur: i.width }] : []))
}

const hache = (pdf: Uint8Array) => createHash('sha256').update(pdf).digest('hex')
// Ce que l'application a écrit, et seulement cela : les fragments absents du formulaire vierge rempli des mêmes cases.
const ajoutes = (page: Fragment[], base: Fragment[]) =>
  page.filter((f) => !base.some((b) => b.texte === f.texte && Math.abs(b.x - f.x) < 0.01 && Math.abs(b.y - f.y) < 0.01))

const REDEVABLE: Cadre1ARemplir = { recettesDepenses: true, comptabiliteTenue: 'hors_taxe', montantDesImmobilisations: 12345, codeDuPraticien: null, dureeDeLaPeriode: null }
const FRANCHISE: Cadre1ARemplir = { recettesDepenses: true, comptabiliteTenue: 'non_assujetti', montantDesImmobilisations: 0, codeDuPraticien: null, dureeDeLaPeriode: null }
// NOT-061 et NOT-060 (comparaison n° 8) : le code C3 d'un médecin de secteur 2, puis le secteur 1 et un début en cours d'année.
const SECTEUR_2: Cadre1ARemplir = { ...FRANCHISE, comptabiliteTenue: null, codeDuPraticien: 'C3' }
const SECTEUR_1_DEBUT: Cadre1ARemplir = { ...FRANCHISE, comptabiliteTenue: null, codeDuPraticien: 'a_saisir', dureeDeLaPeriode: 'a_saisir' }

const pdfs: Record<string, Uint8Array> = {}
const sansAncrage: Record<string, string[]> = {}
beforeAll(async () => {
  vi.stubGlobal('fetch', async (chemin: string) => {
    const octets = readFileSync(`public${chemin}`)
    return { ok: true, status: 200, arrayBuffer: async () => octets.buffer.slice(octets.byteOffset, octets.byteOffset + octets.byteLength) }
  })
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(INSTANT)
  try {
    const cas: [string, Cadre1ARemplir | null][] = [['nul', null], ['sansCase', CADRE_1_SANS_CASE], ['redevable', REDEVABLE], ['franchise', FRANCHISE], ['secteur2', SECTEUR_2], ['secteur1', SECTEUR_1_DEBUT]]
    for (const [nom, cadre1] of cas) {
      const r = await remplir2035(new Map([['BA', 1000]]), ENTETE, null, 2025, null, cadre1)
      pdfs[nom] = r.pdf
      sansAncrage[nom] = r.codesSansAncrage
    }
  } finally {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})

describe('remplir2035 — les cases déduites du cadre 1', () => {
  it('sans cadre, ou sans case déduite : le PDF d’hier, à l’octet près', () => {
    expect(hache(pdfs.nul)).toBe(HACHE_D_HIER)
    expect(hache(pdfs.sansCase)).toBe(HACHE_D_HIER)
  })

  it('un dossier redevable : AK et CV cochées au centre de leur case, DA alignée sur le bord droit de la sienne', async () => {
    expect(sansAncrage.redevable).toEqual([])
    const ecrits = ajoutes(await fragmentsDeLaPage1(pdfs.redevable), await fragmentsDeLaPage1(pdfs.nul))
    expect(ecrits.map((f) => f.texte).sort()).toEqual(['12 345', 'X', 'X'])
    const croix = ecrits.filter((f) => f.texte === 'X').map((f) => ({ milieu: f.x + f.largeur / 2, y: f.y }))
    // AK : la case 308,7 → 328,5, sur la ligne de base du code (674,2) ; CV : 188,8 → 209,6 (661,4).
    expect(croix).toContainEqual({ milieu: expect.closeTo(318.6, 1), y: expect.closeTo(674.2, 1) })
    expect(croix).toContainEqual({ milieu: expect.closeTo(199.2, 1), y: expect.closeTo(661.4, 1) })
    // DA : la cellule 328,5 → 389,8 ; le montant finit à 4 points du filet.
    const da = ecrits.find((f) => f.texte === '12 345')!
    expect(da.x + da.largeur).toBeCloseTo(385.8, 0)
    expect(da.y).toBeCloseTo(631.9, 0)
  })

  it('un dossier en franchise : AK et AT cochées, rien en CV ni en DA (un total nul ne s’écrit pas)', async () => {
    expect(sansAncrage.franchise).toEqual([])
    const ecrits = ajoutes(await fragmentsDeLaPage1(pdfs.franchise), await fragmentsDeLaPage1(pdfs.nul))
    expect(ecrits.map((f) => f.texte)).toEqual(['X', 'X'])
    const milieux = ecrits.map((f) => f.x + f.largeur / 2).sort((a, b) => a - b)
    expect(milieux[0]).toBeCloseTo(318.6, 0)
    // AT : la case 493,2 → 513,9, sur la ligne de base 661,4.
    expect(milieux[1]).toBeCloseTo(503.6, 0)
    expect(ecrits.every((f) => f.y > 660 && f.y < 676)).toBe(true)
  })

  it('un médecin de secteur 2 : « C » puis « 3 », chacun au centre de sa cellule de la case « Code activité pour les praticiens médicaux »', async () => {
    expect(sansAncrage.secteur2).toEqual([])
    const ecrits = ajoutes(await fragmentsDeLaPage1(pdfs.secteur2), await fragmentsDeLaPage1(pdfs.nul))
    expect(ecrits.map((f) => f.texte).sort()).toEqual(['3', 'C', 'X'])
    const milieu = (t: string) => ecrits.filter((f) => f.texte === t).map((f) => ({ milieu: f.x + f.largeur / 2, y: f.y }))[0]
    const [c, trois] = [milieu('C'), milieu('3')]
    // Les cellules 513,9 → 534,6 et 534,6 → 555,3 ; entre les deux lignes du libellé (712,0 et 703,4).
    expect(c.milieu).toBeCloseTo(524.25, 0)
    expect(trois.milieu).toBeCloseTo(544.95, 0)
    expect(c.y).toBeCloseTo(707.7, 0)
  })

  it('le secteur 1 et l’année d’un début : « à saisir » à droite du peigne du code et de AJ, et aucun chiffre', async () => {
    expect(sansAncrage.secteur1).toEqual([])
    const ecrits = ajoutes(await fragmentsDeLaPage1(pdfs.secteur1), await fragmentsDeLaPage1(pdfs.nul))
    expect(ecrits.map((f) => f.texte).sort()).toEqual(['X', 'à saisir', 'à saisir'])
    // Relecture à l'œil du 05/12/2026 : centré sur le peigne, le filet du milieu barrait « à saisir ». Il commence désormais après
    // le filet de droite du code (555,3), dans la marge, sans sortir de la page ; après « mois » (309,7 → 328), pour AJ.
    const marques = ecrits.filter((f) => f.texte === 'à saisir')
    expect(marques.map((f) => [Math.round(f.x * 10) / 10, Math.round(f.y)]).sort()).toEqual([[331, 743], [558.3, 708]])
    for (const f of marques) expect(f.x + f.largeur).toBeLessThan(595.3 - 10)
  })
})
