import { beforeEach, describe, expect, it, vi } from 'vitest'

// Le drapeau joué dans ses deux états par un accesseur, et la conversion du navigateur simulée (jsdom n'a pas de canevas).
const etat = { prevue: false, appels: 0, echoue: false, nonChargee: 0, tropGrande: false }
vi.mock('./conversionHeicRegle', async (importOriginal) => {
  const reel = await importOriginal<typeof import('./conversionHeicRegle')>()
  return { ...reel, get CONVERSION_HEIC_PREVUE() { return etat.prevue } }
})
vi.mock('./conversionHeic', async (importOriginal) => {
  const reel = await importOriginal<typeof import('./conversionHeic')>()
  return {
    ...reel,
    convertirEnJpeg: async () => {
      etat.appels += 1
      await Promise.resolve()
      if (etat.echoue) throw new reel.ConversionImpossible('decodage')
      if (etat.tropGrande) throw new reel.ConversionImpossible('dimensions')
      // Le décodeur qui ne se charge pas, pour les `nonChargee` premiers appels.
      if (etat.nonChargee > 0) {
        etat.nonChargee -= 1
        throw new reel.ConversionImpossible('chargement')
      }
      return new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], { type: 'image/jpeg' })
    },
  }
})

const { CONVERSION_NON_CHARGEE, CONVERSION_TROP_GRANDE, fichierADeposer, refusDUnePieceADeposer, seraConvertie } = await import('./pieceADeposer')

const HEIC = [0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0, 0, 0, 0]
const heic = (nom = 'IMG_0042.HEIC') => new File([new Uint8Array(HEIC)], nom, { type: nom.endsWith('.jpg') ? 'image/jpeg' : 'image/heic', lastModified: 1_700_000_000_000 })
const pdf = () => new File(['%PDF-1.7 facture'], 'facture.pdf', { type: 'application/pdf' })

beforeEach(() => {
  etat.prevue = false
  etat.appels = 0
  etat.echoue = false
  etat.nonChargee = 0
  etat.tropGrande = false
})

describe('drapeau baissé : le dépôt d’hier, à l’octet', () => {
  it('le fichier rendu est celui reçu, rien converti, et la photo HEIC se refuse avec son remède', async () => {
    const photo = heic()
    const issue = await fichierADeposer(photo)
    expect(issue.fichier).toBe(photo)
    expect(issue.convertie).toBeNull()
    expect(issue.refus).toBeNull()
    expect(etat.appels).toBe(0)
    expect(await refusDUnePieceADeposer(photo)).toMatchObject({ raison: 'format', photoHeic: true })
  })

  it('`seraConvertie` répond non sans rien lire', async () => {
    const photo = heic()
    Object.defineProperty(photo, 'slice', { value: () => { throw new Error('lu, drapeau baissé') } })
    expect(await seraConvertie(photo)).toBe(false)
  })
})

describe('drapeau levé', () => {
  beforeEach(() => { etat.prevue = true })

  it('une photo HEIC devient un JPEG : `image/jpeg`, nommé `.jpg`, sa date gardée ; l’original nommé', async () => {
    const photo = heic()
    const issue = await fichierADeposer(photo)
    expect(issue.fichier).not.toBe(photo)
    expect(issue.fichier.name).toBe('IMG_0042.jpg')
    expect(issue.fichier.type).toBe('image/jpeg')
    expect(issue.fichier.lastModified).toBe(1_700_000_000_000)
    expect([...new Uint8Array(await issue.fichier.slice(0, 3).arrayBuffer())]).toEqual([0xff, 0xd8, 0xff])
    expect(issue.convertie).toEqual({ nomOriginal: 'IMG_0042.HEIC', original: photo })
    expect(await refusDUnePieceADeposer(photo)).toBeNull()
  })

  it('une photo HEIC nommée « image.jpg » se convertit aussi, et garde son nom', async () => {
    const issue = await fichierADeposer(heic('image.jpg'))
    expect(issue.fichier.name).toBe('image.jpg')
    expect(issue.convertie?.nomOriginal).toBe('image.jpg')
  })

  it('une seule conversion par fichier choisi : le jugement au choix puis le dépôt la partagent', async () => {
    const photo = heic()
    const [a, b] = await Promise.all([fichierADeposer(photo), refusDUnePieceADeposer(photo)])
    expect(b).toBeNull()
    expect((await fichierADeposer(photo)).fichier).toBe(a.fichier)
    expect(etat.appels).toBe(1)
  })

  it('tout autre fichier part tel quel, sans conversion', async () => {
    const facture = pdf()
    expect(await fichierADeposer(facture)).toEqual({ fichier: facture, convertie: null, refus: null })
    const jpegNommeHeic = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'IMG.HEIC')
    expect((await fichierADeposer(jpegNommeHeic)).fichier).toBe(jpegNommeHeic)
    expect(etat.appels).toBe(0)
  })

  it('une conversion ratée rend la photo telle quelle : le refus d’hier suit, avec son remède — jamais un dépôt silencieux', async () => {
    etat.echoue = true
    const photo = heic()
    const issue = await fichierADeposer(photo)
    expect(issue).toEqual({ fichier: photo, convertie: null, refus: null })
    expect(await refusDUnePieceADeposer(photo)).toMatchObject({ raison: 'format', photoHeic: true })
  })

  it('un fichier illisible rend le fichier reçu, que les bornes disent illisible', async () => {
    const illisible = heic()
    Object.defineProperty(illisible, 'slice', { value: () => ({ arrayBuffer: () => Promise.reject(new Error('NotReadableError')) }) })
    expect((await fichierADeposer(illisible)).fichier).toBe(illisible)
    expect(etat.appels).toBe(0)
  })

  it('`seraConvertie` : oui pour une photo HEIC, non pour tout autre fichier', async () => {
    expect(await seraConvertie(heic())).toBe(true)
    expect(await seraConvertie(heic('image.jpg'))).toBe(true)
    expect(await seraConvertie(pdf())).toBe(false)
    expect(etat.appels).toBe(0)
  })

  it('le décodeur qui ne se charge pas : dit comme tel, jamais « format non pris en charge », et un nouvel essai le retente', async () => {
    etat.nonChargee = 1
    const photo = heic()
    const issue = await fichierADeposer(photo)
    expect(issue.fichier).toBe(photo)
    expect(issue.convertie).toBeNull()
    expect(issue.refus).toEqual({ raison: 'illisible', taille: photo.size, message: CONVERSION_NON_CHARGEE })
    expect(issue.refus?.photoHeic).toBeUndefined()
    // L'échec ne se garde pas pour ce fichier : le choix suivant reconvertit, et réussit.
    expect(await refusDUnePieceADeposer(photo)).toBeNull()
    expect(etat.appels).toBe(2)
    expect((await fichierADeposer(photo)).convertie?.nomOriginal).toBe('IMG_0042.HEIC')
    expect(etat.appels).toBe(2)
  })

  it('le refus au choix d’un décodeur non chargé est le sien', async () => {
    etat.nonChargee = 1
    expect(await refusDUnePieceADeposer(heic())).toMatchObject({ raison: 'illisible', message: CONVERSION_NON_CHARGEE })
  })

  // Une photo que libheif ne décode pas sur un appareil tactile (au-delà de 16 777 216 pixels) : sa phrase à elle, jamais le
  // « format non pris en charge » d'hier ; la photo HEIC en cause (le remède du client s'y ajoute) ; gardé pour ce fichier.
  it('une photo trop grande pour cet appareil : sa phrase, la photo HEIC en cause, rien converti, une seule tentative', async () => {
    etat.tropGrande = true
    const photo = heic()
    const issue = await fichierADeposer(photo)
    expect(issue.fichier).toBe(photo)
    expect(issue.convertie).toBeNull()
    expect(issue.refus).toEqual({ raison: 'format', taille: photo.size, photoHeic: true, message: CONVERSION_TROP_GRANDE })
    expect(await refusDUnePieceADeposer(photo)).toEqual(issue.refus)
    expect(etat.appels).toBe(1)
  })

  it('la phrase de la photo trop grande : ni « non pris en charge », le remède en JPEG ou par un ordinateur, sans s’adresser à personne', () => {
    expect(CONVERSION_TROP_GRANDE).not.toMatch(/non pris en charge/)
    expect(CONVERSION_TROP_GRANDE).toMatch(/^photo HEIC trop grande pour être convertie en JPEG sur cet appareil \(plus de 16,7 millions de pixels\) : /)
    expect(CONVERSION_TROP_GRANDE).toMatch(/« Le plus compatible »/)
    expect(CONVERSION_TROP_GRANDE).toMatch(/depuis un ordinateur, qui la convertit$/)
    expect(CONVERSION_TROP_GRANDE).not.toMatch(/\b(tu|te|ton|ta|tes|toi|vous|votre|vos)\b/i)
  })
})
