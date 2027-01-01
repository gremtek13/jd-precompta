import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConversionImpossible, convertirEnJpeg, OUTILS_DU_NAVIGATEUR, type ImageDecodee, type OutilsDeConversion } from './conversionHeic'
import { AIRE_MAX, COTE_MAX, type EssaiDEncodage } from './conversionHeicRegle'

// jsdom et node n'ont ni canevas ni `createImageBitmap` : les outils du navigateur sont injectés. Ce qui est jugé ici, c'est
// l'ORDRE (le décodeur natif, puis libheif), les essais d'encodage, la signature du rendu et la libération de l'image. Le
// décodage et l'encodage réels s'éprouvent sous Chromium (libheif) ; Safari sur un iPhone (le décodeur natif) ne l'est pas ici.

const MIO = 1024 * 1024
const jpeg = (taille: number) => {
  const o = new Uint8Array(Math.max(3, taille))
  o.set([0xff, 0xd8, 0xff])
  return new Blob([o], { type: 'image/jpeg' })
}

interface Journal { natif: number; libheif: number; essais: EssaiDEncodage[]; liberations: number }

function outils(options: {
  natif?: 'ok' | 'leve'
  libheif?: 'ok' | 'leve' | 'non_chargee' | 'dimensions'
  largeur?: number
  hauteur?: number
  tailles?: number[]
  rendu?: (taille: number) => Blob
  encodageLeve?: boolean
}): { outils: OutilsDeConversion; journal: Journal } {
  const journal: Journal = { natif: 0, libheif: 0, essais: [], liberations: 0 }
  const image = (): ImageDecodee => ({
    largeur: options.largeur ?? 4032, hauteur: options.hauteur ?? 3024,
    dessiner: () => {},
    liberer: () => { journal.liberations += 1 },
  })
  const tailles = [...(options.tailles ?? [3 * MIO])]
  return {
    journal,
    outils: {
      decoderNativement: async () => {
        journal.natif += 1
        if ((options.natif ?? 'ok') === 'leve') throw new Error('HEIC illisible')
        return image()
      },
      decoderParLibheif: async () => {
        journal.libheif += 1
        if ((options.libheif ?? 'ok') === 'leve') throw new Error('libheif')
        // Le fichier de libheif qui ne se charge pas : l'erreur de Chromium pour un import dynamique raté.
        if (options.libheif === 'non_chargee') throw new TypeError('Failed to fetch dynamically imported module: https://exemple.invalid/assets/libheif-bundle.mjs')
        if (options.libheif === 'dimensions') throw new ConversionImpossible('dimensions')
        return image()
      },
      encoder: async (_i, essai) => {
        journal.essais.push(essai)
        if (options.encodageLeve) throw new Error('toBlob')
        const t = tailles.shift() ?? 1
        return (options.rendu ?? jpeg)(t)
      },
    },
  }
}

const photo = new Blob([new Uint8Array(16)])

describe('convertirEnJpeg', () => {
  it('le décodeur du navigateur d’abord : libheif n’est pas chargée quand il lit la photo', async () => {
    const { outils: o, journal } = outils({})
    const rendu = await convertirEnJpeg(photo, o)
    expect(rendu.type).toBe('image/jpeg')
    expect(rendu.size).toBe(3 * MIO)
    expect(journal).toMatchObject({ natif: 1, libheif: 0, liberations: 1 })
    expect(journal.essais).toEqual([{ largeur: 4032, hauteur: 3024, qualite: 0.9 }])
  })

  it('libheif quand le navigateur ne lit pas le HEIC (Chrome, Firefox)', async () => {
    const { outils: o, journal } = outils({ natif: 'leve' })
    expect((await convertirEnJpeg(photo, o)).type).toBe('image/jpeg')
    expect(journal).toMatchObject({ natif: 1, libheif: 1, liberations: 1 })
  })

  it('aucun des deux : `decodage`, rien d’encodé', async () => {
    const { outils: o, journal } = outils({ natif: 'leve', libheif: 'leve' })
    await expect(convertirEnJpeg(photo, o)).rejects.toMatchObject({ code: 'decodage' })
    expect(journal.essais).toEqual([])
  })

  it('une photo de 48 Mpx s’encode réduite sous 4 096 pixels', async () => {
    const { outils: o, journal } = outils({ largeur: 8064, hauteur: 6048 })
    await convertirEnJpeg(photo, o)
    expect(journal.essais[0]).toEqual({ largeur: 4096, hauteur: 3072, qualite: 0.9 })
  })

  it('un rendu plus lourd que la lecture se réencode, plus léger, jusqu’à passer sous les 10 Mio', async () => {
    const { outils: o, journal } = outils({ tailles: [14 * MIO, 11 * MIO, 7 * MIO, 4 * MIO] })
    const rendu = await convertirEnJpeg(photo, o)
    expect(rendu.size).toBe(7 * MIO)
    expect(journal.essais.map((e) => [e.largeur, e.qualite])).toEqual([[4032, 0.9], [4032, 0.8], [3024, 0.8]])
    expect(journal.liberations).toBe(1)
  })

  it('aucun rendu sous les 10 Mio : le plus léger sous la borne des pièces ; aucun sous la borne : `trop_lourde`', async () => {
    const lourds = outils({ tailles: [19 * MIO, 15 * MIO, 12 * MIO, 13 * MIO] })
    expect((await convertirEnJpeg(photo, lourds.outils)).size).toBe(12 * MIO)
    const tropLourds = outils({ tailles: [30 * MIO, 25 * MIO, 22 * MIO, 21 * MIO] })
    await expect(convertirEnJpeg(photo, tropLourds.outils)).rejects.toMatchObject({ code: 'trop_lourde' })
    expect(tropLourds.journal.liberations).toBe(1)
  })

  it('un encodage qui lève, ou un rendu qui n’est pas un JPEG (un navigateur qui rend un PNG) : `encodage`, l’image libérée', async () => {
    const leve = outils({ encodageLeve: true })
    await expect(convertirEnJpeg(photo, leve.outils)).rejects.toBeInstanceOf(ConversionImpossible)
    expect(leve.journal.liberations).toBe(1)
    const png = outils({ rendu: () => new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' }) })
    await expect(convertirEnJpeg(photo, png.outils)).rejects.toMatchObject({ code: 'encodage' })
    expect(png.journal.liberations).toBe(1)
  })

  // `dimensions` dit « trop grande pour cet appareil » (lib/pieceADeposer.ts) : une image de zéro pixel n'est pas trop grande.
  it('des dimensions illisibles : `decodage`, jamais `dimensions`, rien d’encodé', async () => {
    const { outils: o, journal } = outils({ largeur: 0 })
    await expect(convertirEnJpeg(photo, o)).rejects.toMatchObject({ code: 'decodage' })
    expect(journal.essais).toEqual([])
    expect(journal.liberations).toBe(1)
  })

  it('une photo plus lourde que 50 Mio : `trop_lourde` avant toute lecture, aucun décodeur appelé', async () => {
    const { outils: o, journal } = outils({})
    const lourde = new Blob([new Uint8Array(16)])
    Object.defineProperty(lourde, 'size', { value: 50 * MIO + 1 })
    await expect(convertirEnJpeg(lourde, o)).rejects.toMatchObject({ code: 'trop_lourde' })
    expect(journal).toMatchObject({ natif: 0, libheif: 0, liberations: 0 })
    const juste = new Blob([new Uint8Array(16)])
    Object.defineProperty(juste, 'size', { value: 50 * MIO })
    expect((await convertirEnJpeg(juste, outils({}).outils)).type).toBe('image/jpeg')
  })

  it('libheif qui ne se charge pas (la connexion coupée) : `chargement`, jamais `decodage`', async () => {
    const { outils: o, journal } = outils({ natif: 'leve', libheif: 'non_chargee' })
    await expect(convertirEnJpeg(photo, o)).rejects.toMatchObject({ code: 'chargement' })
    expect(journal.essais).toEqual([])
  })

  it('des dimensions que libheif refuse avant de décoder (un téléphone) : `dimensions`, gardé tel quel', async () => {
    const { outils: o } = outils({ natif: 'leve', libheif: 'dimensions' })
    await expect(convertirEnJpeg(photo, o)).rejects.toMatchObject({ code: 'dimensions' })
  })

  // Les photos par défaut des iPhone récents (24 Mpx) et leur plus grand format (48 Mpx) : lues par le décodeur du navigateur,
  // elles ne passent jamais par la borne de libheif, et s'encodent réduites.
  it.each([[5712, 4284], [8064, 6048], [4284, 5712]])('une photo de %i × %i lue par le navigateur : réduite à 4 096 pixels, libheif jamais appelée', async (l, h) => {
    const { outils: o, journal } = outils({ largeur: l, hauteur: h, libheif: 'dimensions' })
    expect((await convertirEnJpeg(photo, o)).type).toBe('image/jpeg')
    expect(journal).toMatchObject({ natif: 1, libheif: 0, liberations: 1 })
    const [premier] = journal.essais
    expect(Math.max(premier.largeur, premier.hauteur)).toBe(COTE_MAX)
    expect(premier.largeur * premier.hauteur).toBeLessThanOrEqual(AIRE_MAX)
    expect(premier.qualite).toBe(0.9)
  })
})

// UNE CONVERSION PAR LIBHEIF À LA FOIS (relecture adverse du 26/12/2026, depot-praticien#2). « Mes pièces » lit trois fichiers à
// la fois (lib/lectureDesPieces.ts, `DEPOTS_LUS_A_LA_FOIS`), et chaque lecture convertit sa photo : sans file, trois photos
// décodées par libheif gardaient ensemble leur `ImageData` et leur canevas pleine taille jusqu'à la fin de leur encodage, et la
// borne mémoire d'une photo sur un téléphone (`pixelsAdmisParLibheif`, pensée pour une seule) était triplée. La voie native,
// elle, ne passe pas par la file.
describe('une seule conversion par libheif à la fois', () => {
  // Un journal des événements de chaque photo, et un décodage libheif qui attend qu'on le relâche.
  function outilsTraces(nom: string, trace: string[], options: { natif?: 'leve' | 'ok'; libheif?: 'ok' | 'leve' } = {}) {
    let relacher: () => void = () => {}
    const relache = new Promise<void>((r) => { relacher = r })
    const image = (): ImageDecodee => ({
      largeur: 4032, hauteur: 3024, dessiner: () => {},
      liberer: () => { trace.push(`${nom}:libere`) },
    })
    const o: OutilsDeConversion = {
      decoderNativement: async () => {
        if ((options.natif ?? 'leve') === 'leve') throw new Error('HEIC illisible')
        trace.push(`${nom}:natif`)
        return image()
      },
      decoderParLibheif: async () => {
        trace.push(`${nom}:libheif`)
        await relache
        if (options.libheif === 'leve') throw new Error('libheif')
        return image()
      },
      encoder: async () => {
        trace.push(`${nom}:encode`)
        return jpeg(3 * MIO)
      },
    }
    return { outils: o, relacher }
  }
  const attendre = () => new Promise<void>((r) => { setTimeout(r, 0) })

  it('deux conversions demandées ensemble : la seconde ne décode qu’une fois la première encodée et libérée', async () => {
    const trace: string[] = []
    const a = outilsTraces('a', trace)
    const b = outilsTraces('b', trace)
    const pa = convertirEnJpeg(photo, a.outils)
    const pb = convertirEnJpeg(photo, b.outils)
    await attendre()
    expect(trace).toEqual(['a:libheif'])
    a.relacher()
    b.relacher()
    await Promise.all([pa, pb])
    expect(trace).toEqual(['a:libheif', 'a:encode', 'a:libere', 'b:libheif', 'b:encode', 'b:libere'])
  })

  it('un échec de la première ne bloque pas la seconde, et chacune garde son issue', async () => {
    const trace: string[] = []
    const a = outilsTraces('a', trace, { libheif: 'leve' })
    const b = outilsTraces('b', trace)
    const pa = convertirEnJpeg(photo, a.outils)
    const pb = convertirEnJpeg(photo, b.outils)
    await attendre()
    a.relacher()
    await expect(pa).rejects.toMatchObject({ code: 'decodage' })
    await attendre()
    expect(trace).toEqual(['a:libheif', 'b:libheif'])
    b.relacher()
    expect((await pb).type).toBe('image/jpeg')
  })

  it('la voie native n’attend pas la file : lue par le navigateur, une photo se convertit pendant qu’une autre décode par libheif', async () => {
    const trace: string[] = []
    const a = outilsTraces('a', trace)
    const n = outilsTraces('n', trace, { natif: 'ok' })
    const pa = convertirEnJpeg(photo, a.outils)
    await attendre()
    expect((await convertirEnJpeg(photo, n.outils)).type).toBe('image/jpeg')
    expect(trace).toEqual(['a:libheif', 'n:natif', 'n:encode', 'n:libere'])
    a.relacher()
    await pa
  })

  it('le poids se juge avant la file : une photo trop lourde se refuse sans attendre la conversion en cours', async () => {
    const trace: string[] = []
    const a = outilsTraces('a', trace)
    const pa = convertirEnJpeg(photo, a.outils)
    await attendre()
    const lourde = { size: 51 * MIO } as Blob
    await expect(convertirEnJpeg(lourde, outilsTraces('l', trace).outils)).rejects.toMatchObject({ code: 'trop_lourde' })
    a.relacher()
    await pa
  })
})

// LES OUTILS DU NAVIGATEUR EUX-MÊMES, sur un appareil TACTILE (`pointer: coarse` vrai), le décodeur natif simulé : ce qu'on juge,
// c'est qu'aucune borne de dimensions ne s'applique à la voie native, que le seul canevas créé est celui de l'encodage, sous la
// limite de Safari, et que l'image y est dessinée réduite. Le décodage réel de Safari n'est pas éprouvé ici (voir l'en-tête).
describe('les outils du navigateur, sur un appareil tactile, le HEIC lu par le navigateur', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  function navigateur(largeur: number, hauteur: number) {
    const journal = { canevas: [] as { largeur: number; hauteur: number }[], dessins: [] as number[][], fermes: 0, media: [] as string[] }
    const bitmap = { width: largeur, height: hauteur, close: () => { journal.fermes += 1 } }
    vi.stubGlobal('createImageBitmap', async (source: Blob, options: { imageOrientation?: string }) => {
      expect(source.type).toBe('image/heic')
      expect(options.imageOrientation).toBe('from-image')
      return bitmap
    })
    vi.stubGlobal('matchMedia', (requete: string) => { journal.media.push(requete); return { matches: true } })
    vi.stubGlobal('document', {
      createElement: (balise: string) => {
        expect(balise).toBe('canvas')
        const toile = {
          width: 0, height: 0,
          getContext: () => ({
            fillStyle: '', imageSmoothingEnabled: false, imageSmoothingQuality: 'low',
            fillRect: () => {},
            drawImage: (image: unknown, x: number, y: number, l: number, h: number) => {
              expect(image).toBe(bitmap)
              journal.dessins.push([x, y, l, h])
            },
          }),
          toBlob: (rappel: (b: Blob) => void, type: string) => {
            journal.canevas.push({ largeur: toile.width, hauteur: toile.height })
            rappel(new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], { type }))
          },
        }
        return toile
      },
    })
    return journal
  }

  it.each([[5712, 4284, 4096, 3072], [8064, 6048, 4096, 3072], [4200, 4200, 4096, 4096]])(
    '%i × %i : convertie en %i × %i, le canevas sous la limite de Safari, aucune borne consultée',
    async (l, h, attenduL, attenduH) => {
      const journal = navigateur(l, h)
      const rendu = await convertirEnJpeg(new Blob([new Uint8Array(16)]), OUTILS_DU_NAVIGATEUR)
      expect(rendu.type).toBe('image/jpeg')
      expect(journal.canevas).toEqual([{ largeur: attenduL, hauteur: attenduH }])
      expect(journal.dessins).toEqual([[0, 0, attenduL, attenduH]])
      for (const c of journal.canevas) expect(c.largeur * c.hauteur).toBeLessThanOrEqual(AIRE_MAX)
      // Le pointeur n'est consulté que par libheif : la voie native ne le lit pas.
      expect(journal.media).toEqual([])
      expect(journal.fermes).toBe(1)
    },
  )
})
