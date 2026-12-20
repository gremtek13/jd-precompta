import { describe, expect, it } from 'vitest'
import {
  AIRE_MAX, avisDeConversion, CONVERSION_HEIC_PREVUE, COTE_MAX, dimensionsBornees, encoreUnEssai, essaisDEncodage,
  mentionDuFichierConverti, nomEnJpg, photoAConvertir, pixelsAdmisParLibheif, POIDS_MAX_HEIC, poidsAdmisPourLaConversion,
  QUALITE_JPEG, renduGarde, TAILLE_VISEE,
} from './conversionHeicRegle'
import { TAILLE_MAX_PIECE } from './bornesStockage'

const MIO = 1024 * 1024

// Les premiers octets d'un fichier ISO : la taille de la boîte, « ftyp », puis la marque.
const iso = (marque: string) => new Uint8Array([0, 0, 0, 0x18, ...'ftyp'.split('').map((c) => c.charCodeAt(0)), ...marque.split('').map((c) => c.charCodeAt(0)), 0, 0, 0, 0])
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1])
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0, 0, 0])

describe('le drapeau', () => {
  it('est levé (HEIC-Q2, 19/12/2026) : la photo HEIC se convertit ; l’état d’avant reste éprouvé par les tests qui le forcent', () => {
    expect(CONVERSION_HEIC_PREVUE).toBe(true)
  })
})

describe('photoAConvertir : la photo que le dépôt refuse aujourd’hui comme une photo HEIC', () => {
  it('une photo HEIC à son extension, quelle que soit sa casse, et sous `.heif` ou `.hif`', () => {
    expect(photoAConvertir('IMG_0042.HEIC', iso('heic'))).toBe(true)
    expect(photoAConvertir('photo.heif', iso('mif1'))).toBe(true)
    expect(photoAConvertir('photo.hif', new Uint8Array(16))).toBe(true)
  })
  it('une photo HEIC sous un nom d’image, ou sans extension, reconnue à ses octets', () => {
    for (const marque of ['heic', 'heix', 'hevc', 'heim', 'heis', 'hevx', 'hevm', 'hevs']) {
      expect(photoAConvertir('image.jpg', iso(marque))).toBe(true)
    }
    expect(photoAConvertir('photo.png', iso('heic'))).toBe(true)
    expect(photoAConvertir('photo', iso('heic'))).toBe(true)
  })
  it('un JPEG nommé « .heic » reste un JPEG, qui part tel quel ; un PNG, un AVIF (`avif`, `mif1` sous un nom d’image) non plus', () => {
    expect(photoAConvertir('IMG_0042.HEIC', JPEG)).toBe(false)
    expect(photoAConvertir('photo.png', PNG)).toBe(false)
    expect(photoAConvertir('image.jpg', iso('avif'))).toBe(false)
    expect(photoAConvertir('image.jpg', iso('mif1'))).toBe(false)
    expect(photoAConvertir('facture.pdf', new Uint8Array([0x25, 0x50, 0x44, 0x46]))).toBe(false)
  })
})

describe('dimensionsBornees', () => {
  it('une photo de 12 Mpx d’iPhone passe entière', () => {
    expect(dimensionsBornees(4032, 3024)).toEqual({ largeur: 4032, hauteur: 3024 })
    expect(dimensionsBornees(3024, 4032)).toEqual({ largeur: 3024, hauteur: 4032 })
  })
  it('une photo de 24 ou de 48 Mpx se réduit sous 4 096 pixels, proportions gardées', () => {
    expect(dimensionsBornees(8064, 6048)).toEqual({ largeur: 4096, hauteur: 3072 })
    expect(dimensionsBornees(5712, 4284)).toEqual({ largeur: 4096, hauteur: 3072 })
  })
  it('jamais au-delà du côté ni de l’aire du canevas de Safari sur iOS', () => {
    for (const [l, h] of [[4097, 4097], [10000, 10000], [20000, 100], [4096, 4096], [6000, 4500]]) {
      const d = dimensionsBornees(l, h)
      expect(d).not.toBeNull()
      if (d === null) continue
      expect(Math.max(d.largeur, d.hauteur)).toBeLessThanOrEqual(COTE_MAX)
      expect(d.largeur * d.hauteur).toBeLessThanOrEqual(AIRE_MAX)
      expect(d.largeur).toBeGreaterThan(0)
      expect(d.hauteur).toBeGreaterThan(0)
    }
  })
  it('un facteur réduit encore ; une image d’un pixel ne tombe jamais à zéro', () => {
    expect(dimensionsBornees(4032, 3024, 0.5)).toEqual({ largeur: 2016, hauteur: 1512 })
    expect(dimensionsBornees(1, 1, 0.5)).toEqual({ largeur: 1, hauteur: 1 })
  })
  it('des dimensions illisibles ne rendent rien', () => {
    expect(dimensionsBornees(0, 10)).toBeNull()
    expect(dimensionsBornees(10.5, 10)).toBeNull()
    expect(dimensionsBornees(Number.NaN, 10)).toBeNull()
    expect(dimensionsBornees(10, 10, 0)).toBeNull()
    expect(dimensionsBornees(10, 10, 2)).toBeNull()
  })
})

describe('les essais d’encodage et le rendu gardé', () => {
  it('pleine taille à 0,9, puis 0,8, puis 75 % et 50 % à 0,8', () => {
    expect(essaisDEncodage(4032, 3024)).toEqual([
      { largeur: 4032, hauteur: 3024, qualite: QUALITE_JPEG },
      { largeur: 4032, hauteur: 3024, qualite: 0.8 },
      { largeur: 3024, hauteur: 2268, qualite: 0.8 },
      { largeur: 2016, hauteur: 1512, qualite: 0.8 },
    ])
  })
  it('deux essais identiques ne se refont pas (une image d’un pixel) ; des dimensions illisibles, aucun essai', () => {
    expect(essaisDEncodage(1, 1)).toEqual([{ largeur: 1, hauteur: 1, qualite: 0.9 }, { largeur: 1, hauteur: 1, qualite: 0.8 }])
    expect(essaisDEncodage(0, 1)).toEqual([])
  })
  it('le premier sous les 10 Mio de la lecture ; sinon le plus léger sous la borne des pièces ; sinon rien', () => {
    expect(renduGarde([3 * MIO], TAILLE_MAX_PIECE)).toBe(0)
    expect(renduGarde([12 * MIO, 9 * MIO], TAILLE_MAX_PIECE)).toBe(1)
    expect(renduGarde([TAILLE_VISEE], TAILLE_MAX_PIECE)).toBe(0)
    expect(renduGarde([15 * MIO, 12 * MIO, 13 * MIO], TAILLE_MAX_PIECE)).toBe(1)
    expect(renduGarde([25 * MIO, 21 * MIO], TAILLE_MAX_PIECE)).toBeNull()
    expect(renduGarde([], TAILLE_MAX_PIECE)).toBeNull()
  })
  it('un essai de plus tant que le dernier dépasse la taille visée', () => {
    expect(encoreUnEssai([])).toBe(true)
    expect(encoreUnEssai([TAILLE_VISEE + 1])).toBe(true)
    expect(encoreUnEssai([TAILLE_VISEE + 1, TAILLE_VISEE])).toBe(false)
  })
})

describe('le nom et les mots', () => {
  it('l’extension devient `.jpg` ; un nom d’image se garde ; un nom sans extension la reçoit', () => {
    expect(nomEnJpg('IMG_1234.HEIC')).toBe('IMG_1234.jpg')
    expect(nomEnJpg('ticket.boulangerie.heif')).toBe('ticket.boulangerie.jpg')
    expect(nomEnJpg('image.jpg')).toBe('image.jpg')
    expect(nomEnJpg('Photo.JPEG')).toBe('Photo.JPEG')
    expect(nomEnJpg('photo.png')).toBe('photo.jpg')
    expect(nomEnJpg('photo')).toBe('photo.jpg')
    expect(nomEnJpg('.heic')).toBe('.heic.jpg')
  })
  it('l’avis accorde et nomme les originaux, sans s’adresser à personne ; rien sans photo convertie', () => {
    expect(avisDeConversion([])).toBeNull()
    expect(avisDeConversion(['IMG_1.HEIC'])).toBe('1 photo HEIC convertie en JPEG avant l’envoi : IMG_1.HEIC.')
    expect(avisDeConversion(['IMG_1.HEIC', 'IMG_2.HEIC'])).toBe('2 photos HEIC converties en JPEG avant l’envoi : IMG_1.HEIC, IMG_2.HEIC.')
    expect(mentionDuFichierConverti('IMG_1.HEIC')).toBe('photo HEIC convertie en JPEG (IMG_1.HEIC)')
  })
})

// La relecture adverse de la conversion (19/12/2026) : le poids jugé avant toute lecture, les dimensions avant le décodage.
describe('les bornes de la conversion', () => {
  it('le poids : 50 Mio au plus, cinq fois la plus lourde photo attendue, et plus que la borne des pièces', () => {
    expect(POIDS_MAX_HEIC).toBe(50 * MIO)
    expect(POIDS_MAX_HEIC).toBeGreaterThan(TAILLE_MAX_PIECE)
    expect(poidsAdmisPourLaConversion(9 * MIO)).toBe(true)
    expect(poidsAdmisPourLaConversion(POIDS_MAX_HEIC)).toBe(true)
    expect(poidsAdmisPourLaConversion(POIDS_MAX_HEIC + 1)).toBe(false)
    expect(poidsAdmisPourLaConversion(Number.NaN)).toBe(false)
    expect(poidsAdmisPourLaConversion(-1)).toBe(false)
  })
  it('les dimensions annoncées : sur un appareil tactile, la limite du canevas de Safari ; sinon, aucune de plus', () => {
    expect(pixelsAdmisParLibheif(4032, 3024, true)).toBe(true)
    expect(pixelsAdmisParLibheif(4096, 4096, true)).toBe(true)
    expect(4096 * 4096).toBe(AIRE_MAX)
    expect(pixelsAdmisParLibheif(4096, 4097, true)).toBe(false)
    expect(pixelsAdmisParLibheif(8064, 6048, true)).toBe(false)
    expect(pixelsAdmisParLibheif(8064, 6048, false)).toBe(true)
    expect(pixelsAdmisParLibheif(0, 3024, false)).toBe(false)
    expect(pixelsAdmisParLibheif(4032.5, 3024, false)).toBe(false)
    // Les photos par défaut des iPhone récents (24 Mpx) et leur plus grand format (48 Mpx) : au-delà sur un téléphone, par libheif
    // seulement ; la voie native ne consulte pas cette borne (conversionHeic.test.ts).
    expect(pixelsAdmisParLibheif(5712, 4284, true)).toBe(false)
    expect(pixelsAdmisParLibheif(5712, 4284, false)).toBe(true)
    // « plus de 16,7 millions de pixels », dans la phrase du refus (lib/pieceADeposer.ts) : la borne arrondie au dixième.
    expect(Math.floor(AIRE_MAX / 100_000) / 10).toBe(16.7)
  })
})
