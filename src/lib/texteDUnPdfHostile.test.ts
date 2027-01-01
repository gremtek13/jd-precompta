import { deflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { lireLeTexteDUnPdf, type FragmentDuPdf, type LectureDuTexte } from './texteDUnPdf'

// LE LECTEUR DE PDF DEVANT UN FICHIER HOSTILE (relecture du 01/01/2027, edge-receive-email-951#1 et la relecture de ses boucles).
// receive-email lit la couche de texte de chaque PDF reçu, sous 1 s pour tout l'e-mail, AVANT tout dépôt (BOR6) : une boucle que
// le fichier fait durer sans que la durée se vérifie gèle la fonction, quelle que soit la borne. Chaque cas ci-dessous a été
// mesuré dans un sous-processus borné avant la correction : le /W d'une police composite au-delà de 2^53 ne finissait pas
// (600 octets) ; trois cent mille objets sans « s », 17 s ; cinquante mille objets « < » d'un flux d'objets, 4,7 s ; un tableau
// de 24 millions de nombres (quelques Kio compressés), 2,6 s d'un tenant. Les fichiers sont FICTIFS, écrits ici.

const octetsDe = (s: string) => new Uint8Array(Buffer.from(s, 'latin1'))
const compresse = (s: string) => new Uint8Array(deflateSync(octetsDe(s)))

/** Un objet : son texte, ou un flux (son dictionnaire sans /Length, ses octets) ; null laisse son numéro libre. */
type Objet = string | { dico: string; flux: Uint8Array } | null

function pdf(objets: readonly Objet[], queue = ''): Uint8Array {
  const morceaux: Buffer[] = [Buffer.from('%PDF-1.7\n', 'latin1')]
  objets.forEach((o, i) => {
    if (o === null) return
    if (typeof o === 'string') morceaux.push(Buffer.from(`${i + 1} 0 obj\n${o}\nendobj\n`, 'latin1'))
    else {
      morceaux.push(Buffer.from(`${i + 1} 0 obj\n<< ${o.dico} /Length ${o.flux.length} >>\nstream\n`, 'latin1'), Buffer.from(o.flux),
        Buffer.from('\nendstream\nendobj\n', 'latin1'))
    }
  })
  morceaux.push(Buffer.from(`${queue}trailer\n<< /Root 1 0 R >>\n%%EOF\n`, 'latin1'))
  return new Uint8Array(Buffer.concat(morceaux))
}

const HELVETICA = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
/** Une page : le catalogue (1), l'arbre (2), la page (3), sa police F1 (4), son contenu (5), puis `suite` (6 et après). */
const page = (contenu: string | Uint8Array, police: Objet = HELVETICA, suite: readonly Objet[] = []): Objet[] => [
  '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>', police,
  { dico: '/Filter /FlateDecode', flux: typeof contenu === 'string' ? compresse(contenu) : contenu }, ...suite,
]
const BONJOUR = page('BT /F1 12 Tf 72 700 Td (Bonjour) Tj ET')

interface Lu { lecture: LectureDuTexte; fragments: FragmentDuPdf[]; ms: number }
/** La lecture sous une horloge : réelle (dix secondes), ou injectée. `ms` est la durée réelle, mesurée ici. */
async function lire(octets: Uint8Array, horloge: { dureeMaxMs: number; maintenant: () => number } = {
  dureeMaxMs: 10_000, maintenant: () => performance.now(),
}): Promise<Lu> {
  const fragments: FragmentDuPdf[] = []
  const debut = performance.now()
  const lecture = await lireLeTexteDUnPdf(octets, { octetsDecompressesMax: 48 * 1024 * 1024, ...horloge }, (p) => {
    fragments.push(...p.fragments)
    return false
  })
  return { lecture, fragments, ms: performance.now() - debut }
}
const textes = (l: Lu) => l.fragments.map((f) => f.texte)
/** Une horloge qui avance d'un à chaque lecture : la lecture s'arrête à la (D + 1)-ième vérification de sa durée. */
const horlogeComptee = (dureeMaxMs: number) => {
  let t = 0
  return { dureeMaxMs, maintenant: () => t++ }
}

// ── /W : les largeurs d'une police composite ───────────────────────────────────────────────────────────────────────────

const TO_UNICODE_AB = '/CIDInit /ProcSet findresource begin 12 dict begin begincmap 1 begincodespacerange <0000> <FFFF> '
  + 'endcodespacerange 2 beginbfchar <0041> <0041> <0042> <0042> endbfchar endcmap CMapName currentdict /CMap defineresource pop end end'
/** « AB » en Identity-H, à la taille 9, sous une police composite au /DW 500 et au /W donné : la largeur du fragment le dit. */
const composite = (w: string) => pdf(page('BT /F1 9 Tf 72 700 Td <00410042> Tj ET',
  '<< /Type /Font /Subtype /Type0 /BaseFont /Fictive /Encoding /Identity-H /DescendantFonts [6 0 R] /ToUnicode 7 0 R >>', [
    `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Fictive /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /DW 500 /W [${w}] >>`,
    { dico: '', flux: octetsDe(TO_UNICODE_AB) },
  ]))
const largeurDeAB = async (w: string) => {
  const l = await lire(composite(w))
  expect(l.lecture).toEqual({ etat: 'lu', pages: 1, arrete: false })
  expect(textes(l)).toEqual(['AB'])
  expect(l.ms).toBeLessThan(5_000)
  return l.fragments[0].largeur
}

describe('/W : un CID est un entier sûr, et la lecture des largeurs a une fin', () => {
  it('un PDF honnête lit ses largeurs comme avant : un tableau, une plage', async () => {
    expect(await largeurDeAB('65 [700 800]')).toBeCloseTo(13.5, 9)
    expect(await largeurDeAB('65 66 700')).toBeCloseTo(12.6, 9)
    expect(await largeurDeAB('')).toBeCloseTo(9, 9)
  })

  it('un entier au-delà de 2^53 ou infini ne gèle plus la lecture : les largeurs par défaut, tout de suite', async () => {
    const vingtChiffres = '1' + '0'.repeat(20)
    for (const w of [`${vingtChiffres} ${vingtChiffres} 700`, '9007199254740992 9007199254740993 700', '-Infinity +Infinity 700',
      `-1${'0'.repeat(300)} 0 700`, `${vingtChiffres} [700 700]`]) {
      expect(await largeurDeAB(w)).toBeCloseTo(9, 9)
    }
  })

  it('ce qui précède l’entier hostile se lit ; une plage inversée arrête la lecture', async () => {
    expect(await largeurDeAB(`65 [700] 1${'0'.repeat(20)} 1${'0'.repeat(20)} 700`)).toBeCloseTo(10.8, 9)
    expect(await largeurDeAB('65 [700] 70 60 500 66 [800]')).toBeCloseTo(10.8, 9)
  })

  it('un CID fractionnaire, au début ou à la fin d’une plage, arrête la lecture, comme pdf.js', async () => {
    expect(await largeurDeAB('65.5 [900] 65 [700]')).toBeCloseTo(9, 9)
    expect(await largeurDeAB('65 65.5 900 65 [700]')).toBeCloseTo(9, 9)
  })

  it('des plages qui se recouvrent sans faire grandir la table : deux cent mille tours au plus', async () => {
    expect(await largeurDeAB('0 99998 700 '.repeat(20_000))).toBeCloseTo(12.6, 9)
  })
})

// ── Les objets du fichier : chaque octet lu une fois ───────────────────────────────────────────────────────────────────

/** Les objets honnêtes d'abord, que la lecture doit lire ; puis une queue hostile, qu'elle doit traverser vite. */
async function bonjourPuis(queue: string): Promise<void> {
  const l = await lire(pdf(BONJOUR, queue))
  expect(l.lecture).toEqual({ etat: 'lu', pages: 1, arrete: false })
  expect(textes(l)).toEqual(['Bonjour'])
  expect(l.ms).toBeLessThan(5_000)
}

describe('les objets du fichier se lisent en un passage', () => {
  it('cent mille « obj % » sur une seule ligne : le commentaire lu une fois', async () => {
    await bonjourPuis('10 0 obj %' + 'x 10 0 obj %'.repeat(100_000) + '\nendobj\n')
  })

  it('cinquante mille dictionnaires emboîtés avant un « stream » sans fin : le dictionnaire lu une fois', async () => {
    await bonjourPuis('10 0 obj << ' + '10 0 obj << '.repeat(50_000) + '>> stream\n')
  })

  it('cent mille « stream » sans « endstream » : la fin cherchée une fois', async () => {
    await bonjourPuis('10 0 obj<<>>stream\n'.repeat(100_000))
  })

  it('trois cent mille objets sans « s » : leur « stream » cherché jusqu’à leur fin, pas jusqu’au bout du fichier', async () => {
    await bonjourPuis('10 0 obj<<>>\n'.repeat(300_000))
  })

  it('vingt mille longueurs qui visent les mêmes 2 Mio de blancs : 64 blancs au plus avant « endstream »', async () => {
    const tete = Buffer.concat([Buffer.from(pdf(BONJOUR)).subarray(0, -Buffer.byteLength('trailer\n<< /Root 1 0 R >>\n%%EOF\n'))])
    const enTete = (n: number, longueur: number) => `${100_000 + n} 0 obj<</Length ${String(longueur).padStart(10, '0')}>>stream\n`
    const pas = enTete(0, 0).length + 'endstream\nendobj\n'.length
    const blancs = tete.length + 20_000 * pas
    const objets = Array.from({ length: 20_000 }, (_, n) => {
      const debut = tete.length + n * pas + enTete(n, 0).length
      return enTete(n, blancs - debut) + 'endstream\nendobj\n'
    }).join('')
    const l = await lire(new Uint8Array(Buffer.concat([tete, Buffer.from(objets + ' '.repeat(2 * 1024 * 1024) + 'x\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1')])))
    expect(l.lecture).toEqual({ etat: 'lu', pages: 1, arrete: false })
    expect(textes(l)).toEqual(['Bonjour'])
    expect(l.ms).toBeLessThan(5_000)
  })
})

// ── Les flux d'objets : chaque objet dans sa tranche ───────────────────────────────────────────────────────────────────

/** La page, sa police F1 (4) rangée dans un flux d'objets (6) non compressé, aux paires et au corps donnés. */
function policeDansUnFlux(paires: string, corps: string): Uint8Array {
  const objets = page('BT /F1 12 Tf 72 700 Td (Bonjour) Tj ET', null, [
    { dico: `/Type /ObjStm /N 100000 /First ${paires.length}`, flux: octetsDe(paires + corps) },
  ])
  return pdf(objets)
}

describe('un flux d’objets se lit objet par objet, dans sa tranche', () => {
  it('cent mille objets « < » sans « > » : chacun lu dans sa tranche, la police lue', async () => {
    const n = 100_000
    const paires = '4 0 ' + Array.from({ length: n - 1 }, (_, k) => `${k + 10} ${HELVETICA.length + 1 + 2 * k}`).join(' ') + ' '
    // Seize Mio de queue, compressés : chaque « < » y cherchait son « > », jusqu'au bout du flux (1,6 To parcourus).
    const objets = page('BT /F1 12 Tf 72 700 Td (Bonjour) Tj ET', null, [{
      dico: `/Type /ObjStm /N ${n} /First ${paires.length} /Filter /FlateDecode`,
      flux: compresse(`${paires}${HELVETICA} ${'< '.repeat(n - 1)}${'x'.repeat(16 * 1024 * 1024)}`),
    }])
    const l = await lire(pdf(objets))
    expect(textes(l)).toEqual(['Bonjour'])
    expect(l.ms).toBeLessThan(5_000)
  })

  it('des entiers seulement : une paire au décalage ou au numéro fractionnaire arrête la liste', async () => {
    for (const paires of ['9 0.5 4 10 ', '9.5 0 4 10 ']) {
      const l = await lire(policeDansUnFlux(paires, `null      ${HELVETICA}`))
      expect(l.lecture).toEqual({ etat: 'lu', pages: 1, arrete: false })
      expect(textes(l)).toEqual([])
    }
    expect(textes(await lire(policeDansUnFlux('9 0 4 10 ', `null      ${HELVETICA}`)))).toEqual(['Bonjour'])
  })

  it('des décalages croissants : la première paire qui recule arrête la liste, celles d’avant se lisent', async () => {
    expect(textes(await lire(policeDansUnFlux('4 0 5 0 ', HELVETICA)))).toEqual(['Bonjour'])
  })
})

// ── Les plages de codes d'un CMap ──────────────────────────────────────────────────────────────────────────────────────

describe('un CMap déclare mille plages de codes au plus', () => {
  it('la mille et unième ne compte pas : le code de deux octets se lit en deux codes d’un octet', async () => {
    const cmap = `begincmap 1001 begincodespacerange ${'<FF> <FF> '.repeat(1_000)}<0000> <FFFF> endcodespacerange `
      + '3 beginbfchar <4142> <0041> <41> <0042> <42> <0043> endbfchar endcmap'
    const l = await lire(pdf(page('BT /F1 9 Tf 72 700 Td <4142> Tj ET',
      '<< /Type /Font /Subtype /Type0 /BaseFont /Fictive /Encoding /Identity-H /DescendantFonts [6 0 R] /ToUnicode 7 0 R >>', [
        '<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Fictive /DW 500 >>', { dico: '', flux: octetsDe(cmap) },
      ])))
    expect(textes(l)).toEqual(['BC'])
  })

  it('vingt mille plages de texte et deux cent mille codes : la durée se vérifie en montrant le texte', async () => {
    const plages = Array.from({ length: 20_000 }, (_, k) => `<${k.toString(16).padStart(4, '0')}> <${k.toString(16).padStart(4, '0')}> <0041>`)
    const cmap = `begincmap 1 begincodespacerange <0000> <FFFF> endcodespacerange 20000 beginbfrange ${plages.join(' ')} endbfrange endcmap`
    const l = await lire(pdf(page(`BT /F1 9 Tf 72 700 Td <${'FFFF'.repeat(200_000)}> Tj ET`,
      '<< /Type /Font /Subtype /Type0 /BaseFont /Fictive /Encoding /Identity-H /DescendantFonts [6 0 R] /ToUnicode 7 0 R >>', [
        '<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Fictive /DW 500 >>', { dico: '/Filter /FlateDecode', flux: compresse(cmap) },
      ])), { dureeMaxMs: 500, maintenant: () => performance.now() })
    expect(l.lecture).toEqual({ etat: 'illisible', raison: 'borne' })
    expect(l.ms).toBeLessThan(5_000)
  })
})

// ── Chaque boucle longue vérifie la durée : une horloge comptée le montre, sans dépendre de la vitesse de la machine ────────

describe('la durée se vérifie dans chaque boucle que le fichier fait durer', () => {
  const sousDix = (octets: Uint8Array) => lire(octets, horlogeComptee(10))

  it('une page honnête ne vérifie sa durée que quelques fois : elle se lit sous une horloge de dix', async () => {
    expect((await sousDix(pdf(BONJOUR))).lecture).toEqual({ etat: 'lu', pages: 1, arrete: false })
  })

  it('les objets du fichier, tous les 4 096 : cent mille objets', async () => {
    const objets = Array.from({ length: 100_000 }, (_, k) => `${k + 10} 0 obj null endobj\n`).join('')
    expect((await sousDix(pdf(BONJOUR, objets))).lecture).toEqual({ etat: 'illisible', raison: 'borne' })
  })

  it('le lecteur de jetons, tous les 65 536 : un tableau d’un million et demi de nombres dans un objet', async () => {
    expect((await sousDix(pdf(BONJOUR, `10 0 obj [${'0 '.repeat(1_500_000)}] endobj\n`))).lecture)
      .toEqual({ etat: 'illisible', raison: 'borne' })
  })

  it('les objets d’un flux d’objets, tous les 256 : dix mille objets', async () => {
    const paires = Array.from({ length: 10_000 }, (_, k) => `${k + 10} ${5 * k}`).join(' ') + ' '
    const objets = page('BT ET', HELVETICA, [{ dico: `/Type /ObjStm /N 10000 /First ${paires.length}`, flux: octetsDe(paires + 'null '.repeat(10_000)) }])
    expect((await sousDix(pdf(objets))).lecture).toEqual({ etat: 'illisible', raison: 'borne' })
  })

  it('un objet d’un flux d’objets, par son lecteur de jetons : un tableau d’un million et demi de nombres', async () => {
    const objets = page('BT ET', HELVETICA, [{ dico: '/Type /ObjStm /N 1 /First 5 /Filter /FlateDecode', flux: compresse(`10 0 [${'0 '.repeat(1_500_000)}]`) }])
    expect((await sousDix(pdf(objets))).lecture).toEqual({ etat: 'illisible', raison: 'borne' })
  })

  it('les filtres d’un flux, à chacun : trente filtres', async () => {
    const objets = page(new Uint8Array(0), HELVETICA)
    objets[4] = { dico: `/Filter [${'/AHx '.repeat(30)}]`, flux: octetsDe('41>') }
    expect((await sousDix(pdf(objets))).lecture).toEqual({ etat: 'illisible', raison: 'borne' })
  })

  it('les polices, à chacune : trente polices nommées par la page', async () => {
    const noms = Array.from({ length: 30 }, (_, k) => `/F${k + 1} ${k + 6} 0 R`).join(' ')
    const objets = page(`BT ${Array.from({ length: 30 }, (_, k) => `/F${k + 1} 9 Tf`).join(' ')} ET`, HELVETICA,
      Array.from({ length: 30 }, () => HELVETICA))
    objets[2] = `<< /Type /Page /Parent 2 0 R /Resources << /Font << ${noms} >> >> /Contents 5 0 R >>`
    expect((await sousDix(pdf(objets))).lecture).toEqual({ etat: 'illisible', raison: 'borne' })
  })

  it('le CMap d’une police, par son lecteur de jetons : un tableau d’un million et demi de nombres', async () => {
    const police = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /ToUnicode 6 0 R >>'
    const objets = page('BT /F1 9 Tf ET', police, [{ dico: '/Filter /FlateDecode', flux: compresse(`[${'0 '.repeat(1_500_000)}]`) }])
    expect((await sousDix(pdf(objets))).lecture).toEqual({ etat: 'illisible', raison: 'borne' })
  })

  it('le contenu d’une page, par son lecteur de jetons : un TJ d’un million et demi de nombres', async () => {
    expect((await sousDix(pdf(page(`BT /F1 9 Tf [${'0 '.repeat(1_500_000)}] TJ ET`)))).lecture)
      .toEqual({ etat: 'illisible', raison: 'borne' })
  })

  it('les codes d’un texte, tous les 64 : un Tj de deux mille lettres', async () => {
    expect((await sousDix(pdf(page(`BT /F1 9 Tf (${'A'.repeat(2_000)}) Tj ET`)))).lecture)
      .toEqual({ etat: 'illisible', raison: 'borne' })
  })

  it('l’arbre des pages, tous les 4 096 enfants : deux cent mille enfants', async () => {
    const objets = [...BONJOUR]
    objets[1] = `<< /Type /Pages /Kids [${'3 0 R '.repeat(200_000)}] /Count 1 >>`
    expect((await lire(pdf(objets), horlogeComptee(20))).lecture).toEqual({ etat: 'illisible', raison: 'borne' })
  })
})
