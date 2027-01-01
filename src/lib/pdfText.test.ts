import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { MORCEAU_NON_CHARGE } from './coupureDuReseau'
import { messageErreur } from './messageErreur'
import {
  extractPdfLignes, FICHIER_PDF_NON_LU, pageDuPdfIllisible, PDF_ABIME_OU_AUTRE_FICHIER, PDF_DONT_LA_LECTURE_NE_FINIT_PAS,
  PDF_PROTEGE_PAR_UN_MOT_DE_PASSE, PDF_QUI_NE_S_OUVRE_PAS,
} from './pdfText'
import { DELAI_DE_LECTURE_D_UN_PDF_MS } from './delaiDeLecturePdf'

// LA LECTURE D'UN RELEVÉ PDF ET SES REFUS (nl-16#1, relecture adverse du 01/01/2027). pdf.js du navigateur touche au DOM dès
// l'import : la version hors navigateur, la même 6.2.108, le remplace, avec son VRAI `getDocument` — les refus viennent de
// pdf.js lui-même, pas d'un faux qui dirait ce qu'on attend. Seuls les cas que pdf.js ne produit pas hors navigateur
// (l'ouvrier qui ne se charge plus, une page illisible, un autre refus) passent par une tâche fausse. L'écran dit l'erreur
// par `messageErreur(err, 'Lecture du PDF impossible.')` (BanqueTab, `handlePdfBlob`) : c'est ce que les tests lisent.
const banc = vi.hoisted(() => ({
  faux: null as null | (() => { destroyed: boolean }),
  taches: [] as { destroyed: boolean }[],
  ouvriers: [] as { destroyed: boolean }[],
}))
vi.mock('pdfjs-dist', async () => {
  const vrai = await import('pdfjs-dist/legacy/build/pdf.mjs')
  return {
    // L'ouvrier que pdfText.ts pose vise le navigateur ; la version hors navigateur garde le sien.
    GlobalWorkerOptions: {},
    // L'ouvrier à elle de chaque lecture (R1-pdfjs) : le vrai hors navigateur (un faux ouvrier de pdf.js), ou un faux qui dit
    // s'il a été arrêté, avec une tâche fausse.
    PDFWorker: function PDFWorker() {
      const ouvrier = banc.faux ? { destroyed: false, destroy() { this.destroyed = true } } : new vrai.PDFWorker({ verbosity: 0 })
      banc.ouvriers.push(ouvrier)
      return ouvrier
    },
    getDocument: (options: { data: ArrayBuffer }) => {
      const tache = banc.faux ? banc.faux() : vrai.getDocument({ ...options, verbosity: 0 })
      banc.taches.push(tache)
      return tache
    },
  }
})
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({ default: 'ouvrier-du-navigateur.mjs' }))

beforeEach(() => {
  banc.faux = null
  banc.taches.length = 0
  banc.ouvriers.length = 0
})

const LECTURE_IMPOSSIBLE = 'Lecture du PDF impossible.'
const refusDe = (fichier: Blob) => extractPdfLignes(fichier).then(() => null, (e: unknown) => e)
const enPdf = (octets: Uint8Array) => new Blob([octets.slice(0)], { type: 'application/pdf' })

function tacheFausse(promise: Promise<unknown>) {
  const tache = { destroyed: false, promise, destroy: async () => { tache.destroyed = true } }
  return tache
}

async function pdfDeTexte(fragments: { texte: string; x: number; y: number }[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([600, 400])
  const police = await doc.embedFont(StandardFonts.Helvetica)
  for (const f of fragments) page.drawText(f.texte, { x: f.x, y: f.y, size: 10, font: police })
  return doc.save()
}

// Un PDF chiffré par le gestionnaire standard (RC4, 40 bits) dont le mot de passe d'ouverture n'est pas vide : la clé /U ne
// répond pas au mot de passe vide, et pdf.js le demande. Écrit objet par objet : pdf-lib ne chiffre pas.
function pdfProtegeParUnMotDePasse(): Uint8Array {
  const hexa = (octets: number) => `<${'ab'.repeat(octets)}>`
  const objets = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>',
    `<< /Filter /Standard /V 1 /R 2 /O ${hexa(32)} /U ${hexa(32)} /P -4 >>`,
  ]
  let texte = '%PDF-1.4\n'
  const positions: number[] = []
  objets.forEach((o, i) => { positions.push(texte.length); texte += `${i + 1} 0 obj\n${o}\nendobj\n` })
  const xref = texte.length
  texte += `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n${positions.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`
  texte += `trailer\n<< /Size ${objets.length + 1} /Root 1 0 R /Encrypt 4 0 R /ID [${hexa(16)} ${hexa(16)}] >>\nstartxref\n${xref}\n%%EOF\n`
  return new TextEncoder().encode(texte)
}

describe('extractPdfLignes — la lecture', () => {
  it('rend les lignes d’un vrai PDF, avec l’abscisse du dernier fragment, et libère pdf.js', async () => {
    const lignes = await extractPdfLignes(enPdf(await pdfDeTexte([
      { texte: '05/01/2026 VIR CPAM', x: 50, y: 300 }, { texte: '123,45', x: 400, y: 300 },
      { texte: '06/01/2026 PRLV URSSAF', x: 50, y: 280 }, { texte: '-517,00', x: 380, y: 280 },
    ])))
    expect(lignes).toEqual([
      { texte: '05/01/2026 VIR CPAM 123,45', xFin: 400 },
      { texte: '06/01/2026 PRLV URSSAF -517,00', xFin: 380 },
    ])
    expect(banc.taches.map((t) => t.destroyed)).toEqual([true])
    expect(banc.ouvriers.map((o) => o.destroyed)).toEqual([true])
  })
})

// UN PDF DONT LA LECTURE NE FINIT PAS (R1-pdfjs, 01/01/2027) : pdf.js du navigateur ne rend jamais la main sur le /W hostile d'une
// police composite (la forme du fichier : texteDUnPdfHostile.test.ts), et l'import l'attendait sans borne, « Lecture du PDF… »
// pour toujours. Le fichier hostile ne se charge pas ici (il gèlerait le test) : pdf.js est simulé par une promesse qui ne rend
// jamais, sous de faux minuteurs. La tâche de chargement attend, pour se détruire, la réponse d'un ouvrier occupé : c'est
// l'ouvrier de la lecture qui s'arrête.
describe('extractPdfLignes — une lecture qui ne finit pas s’arrête au délai (R1-pdfjs)', () => {
  afterEach(() => { vi.useRealTimers() })
  const jamais = () => new Promise<never>(() => undefined)
  function tacheQuiNeSeDetruitPas(promise: Promise<unknown>) {
    const tache = { destroyed: false, appelee: false, promise, destroy: () => { tache.appelee = true; return jamais() } }
    return tache
  }

  it('l’ouverture qui ne rend jamais : refusée au délai, l’ouvrier arrêté, rien de lu', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    banc.faux = () => tacheQuiNeSeDetruitPas(jamais())
    const refus = refusDe(enPdf(new Uint8Array([37])))
    await vi.advanceTimersByTimeAsync(DELAI_DE_LECTURE_D_UN_PDF_MS - 1)
    expect(banc.ouvriers.map((o) => o.destroyed)).toEqual([false])
    await vi.advanceTimersByTimeAsync(1)
    expect(messageErreur(await refus, LECTURE_IMPOSSIBLE)).toBe(PDF_DONT_LA_LECTURE_NE_FINIT_PAS)
    expect(banc.ouvriers.map((o) => o.destroyed)).toEqual([true])
    expect((banc.taches[0] as { appelee?: boolean }).appelee).toBe(true)
  })

  it('une page dont le texte ne rend jamais (le /W hostile se lit avec la police) : refusée au délai de même', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    banc.faux = () => tacheQuiNeSeDetruitPas(Promise.resolve({ numPages: 1, getPage: async () => ({ getTextContent: jamais }) }))
    const refus = refusDe(enPdf(new Uint8Array([37])))
    await vi.advanceTimersByTimeAsync(DELAI_DE_LECTURE_D_UN_PDF_MS)
    expect(messageErreur(await refus, LECTURE_IMPOSSIBLE)).toBe(PDF_DONT_LA_LECTURE_NE_FINIT_PAS)
    expect(banc.ouvriers.map((o) => o.destroyed)).toEqual([true])
  })

  it('une lecture qui finit dans le délai rend ses lignes, et le minuteur s’arrête avec elle', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    banc.faux = () => tacheFausse(Promise.resolve({
      numPages: 1, getPage: async () => ({ getTextContent: async () => ({ items: [{ str: '05/01/2026 VIR CPAM 123,45', transform: [1, 0, 0, 1, 50, 300] }] }) }),
    }))
    expect(await extractPdfLignes(enPdf(new Uint8Array([37])))).toEqual([{ texte: '05/01/2026 VIR CPAM 123,45', xFin: 50 }])
    expect(vi.getTimerCount()).toBe(0)
    expect(banc.ouvriers.map((o) => o.destroyed)).toEqual([true])
  })
})

describe('extractPdfLignes — un PDF qui ne s’ouvre pas se dit en français (nl-16#1)', () => {
  it('un fichier qui n’est pas un PDF, un PDF tronqué ou vide : la cause dite, jamais « Invalid PDF structure »', async () => {
    const bon = await pdfDeTexte([{ texte: 'RELEVE DE COMPTE', x: 50, y: 300 }])
    const fichiers = [
      new TextEncoder().encode('Date;Libellé;Montant\n05/01/2026;VIR CPAM;123,45\n'),
      bon.slice(0, Math.floor(bon.length / 2)),
      new Uint8Array(0),
    ]
    for (const octets of fichiers) {
      expect(messageErreur(await refusDe(enPdf(octets)), LECTURE_IMPOSSIBLE)).toBe(PDF_ABIME_OU_AUTRE_FICHIER)
    }
    expect(banc.taches.map((t) => t.destroyed)).toEqual([true, true, true])
  })

  it('un PDF protégé par un mot de passe : la cause dite, jamais « No password given »', async () => {
    expect(messageErreur(await refusDe(enPdf(pdfProtegeParUnMotDePasse())), LECTURE_IMPOSSIBLE)).toBe(PDF_PROTEGE_PAR_UN_MOT_DE_PASSE)
    expect(banc.taches.map((t) => t.destroyed)).toEqual([true])
  })

  it('un autre refus de pdf.js se dit sans cause, jamais sous son message', async () => {
    banc.faux = () => tacheFausse(Promise.reject(Object.assign(new Error('Unknown error'), { name: 'UnknownErrorException' })))
    expect(messageErreur(await refusDe(enPdf(new Uint8Array([37]))), LECTURE_IMPOSSIBLE)).toBe(PDF_QUI_NE_S_OUVRE_PAS)
    expect(banc.taches.map((t) => t.destroyed)).toEqual([true])
  })

  it('l’ouvrier de pdf.js qui ne se charge plus passe tel quel : l’écran dit la panne, pas le fichier', async () => {
    // pdf.js enveloppe l'import raté de son ouvrier : « Setting up fake worker failed: "<message du moteur>". ».
    const panne = new Error('Setting up fake worker failed: "Failed to fetch dynamically imported module: https://exemple.invalid/assets/pdf.worker.min-0a1b2c.mjs".')
    banc.faux = () => tacheFausse(Promise.reject(panne))
    const refus = await refusDe(enPdf(new Uint8Array([37])))
    expect(refus).toBe(panne)
    expect(messageErreur(refus, LECTURE_IMPOSSIBLE)).toBe(MORCEAU_NON_CHARGE)
  })

  it('une page qui ne se lit pas se nomme, et pdf.js se libère', async () => {
    banc.faux = () => tacheFausse(Promise.resolve({
      numPages: 2,
      getPage: async (numero: number) => {
        if (numero === 2) throw Object.assign(new Error('Invalid page request.'), { name: 'FormatError' })
        return { getTextContent: async () => ({ items: [{ str: '05/01/2026 VIR CPAM 123,45', transform: [1, 0, 0, 1, 50, 300] }] }) }
      },
    }))
    expect(messageErreur(await refusDe(enPdf(new Uint8Array([37]))), LECTURE_IMPOSSIBLE)).toBe(pageDuPdfIllisible(2))
    expect(banc.taches.map((t) => t.destroyed)).toEqual([true])
  })

  it('un fichier que le navigateur ne lit plus se dit, sans ouvrir pdf.js', async () => {
    class FichierIllisible extends Blob {
      arrayBuffer(): Promise<ArrayBuffer> {
        return Promise.reject(new Error('The requested file could not be read, typically due to permission problems that have occurred after a reference to a file was acquired.'))
      }
    }
    expect(messageErreur(await refusDe(new FichierIllisible(['%PDF'])), LECTURE_IMPOSSIBLE)).toBe(FICHIER_PDF_NON_LU)
    expect(banc.taches).toEqual([])
  })

  it('chaque phrase est française, impersonnelle, et nomme un remède au vouvoiement', () => {
    for (const phrase of [PDF_PROTEGE_PAR_UN_MOT_DE_PASSE, PDF_ABIME_OU_AUTRE_FICHIER, PDF_QUI_NE_S_OUVRE_PAS, pageDuPdfIllisible(3), FICHIER_PDF_NON_LU,
      PDF_DONT_LA_LECTURE_NE_FINIT_PAS]) {
      expect(phrase).not.toMatch(/password|invalid|structure|error|\btu\b|\bte\b|\bton\b|\bta\b/i)
      expect(phrase).toMatch(/Essayez|choisissez-le/)
    }
  })
})

describe('Filet du 01/01/2027 — la tolérance verticale qui regroupe les fragments en lignes (filet-releve-pdf#1)', () => {
  it('un montant à 1 pt de sa date reste sur sa ligne ; la ligne suivante à 11 pt en est une autre', async () => {
    const lignes = await extractPdfLignes(enPdf(await pdfDeTexte([
      { texte: '05/01/2026 VIR CPAM', x: 50, y: 300 }, { texte: '123,45', x: 400, y: 301 },
      { texte: '06/01/2026 PRLV URSSAF', x: 50, y: 289 }, { texte: '-517,00', x: 380, y: 289 },
    ])))
    expect(lignes).toEqual([
      { texte: '05/01/2026 VIR CPAM 123,45', xFin: 400 },
      { texte: '06/01/2026 PRLV URSSAF -517,00', xFin: 380 },
    ])
  })

  it('la borne est de 2 pt : à 2 pt le fragment rejoint la ligne, à 3 pt il en ouvre une autre', async () => {
    const lignes = await extractPdfLignes(enPdf(await pdfDeTexte([
      { texte: 'A', x: 50, y: 300 }, { texte: 'B', x: 100, y: 302 },
      { texte: 'C', x: 50, y: 250 }, { texte: 'D', x: 100, y: 247 },
    ])))
    expect(lignes).toEqual([{ texte: 'A B', xFin: 100 }, { texte: 'C', xFin: 50 }, { texte: 'D', xFin: 100 }])
  })
})
