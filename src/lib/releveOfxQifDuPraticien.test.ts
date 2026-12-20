import { describe, expect, it } from 'vitest'
import { motsDuCabinet } from './espaceVentes'
import { formatOfxQif } from './formatOfxQif'
import { formatOfxQif as formatDeLImport } from './releveOfxQif'
import {
  aLaFormeDUnReleveOfxQif, ACCEPTES_PAR_MES_PIECES, FORMATS_DU_DEPOT_DU_PRATICIEN, OCTETS_LUS_POUR_LE_FORMAT,
  porteLExtensionDUnReleveOfxQif, REFUS_D_UN_RELEVE_SANS_SA_FORME, releveAImporterDepuisLesDocuments, texteDuDebut,
  TYPE_D_UN_RELEVE_OFX_QIF,
} from './releveOfxQifDuPraticien'

// LE RELEVÉ OFX OU QIF DÉPOSÉ PAR LE PRATICIEN (PRAT-OFX-Q1 (A), 20/12/2026) : le module pur. Le préparateur qui s'en sert est
// éprouvé dans bornesStockage.test.ts, le dépôt dans depot.test.ts.

const octets = (texte: string) => new TextEncoder().encode(texte)

const OFX_SGML = 'OFXHEADER:100\r\nDATA:OFXSGML\r\nVERSION:102\r\nENCODING:USASCII\r\nCHARSET:1252\r\n\r\n<OFX><BANKMSGSRSV1></BANKMSGSRSV1></OFX>'
const OFX_XML = '<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n<!-- export fictif -->\n<?OFX OFXHEADER="200" VERSION="220"?>\n<OFX></OFX>'
const QIF = '!Type:Bank\nD05/11/2026\nT-12,50\nPCARTE FICTIVE\n^\n'

/** Un texte en UTF-16 précédé de sa marque d'ordre, comme l'écrit un tableur en « Texte Unicode ». */
function utf16(texte: string, boutisme: 'le' | 'be'): Uint8Array {
  const rendu = new Uint8Array(2 + texte.length * 2)
  rendu.set(boutisme === 'le' ? [0xff, 0xfe] : [0xfe, 0xff], 0)
  for (let i = 0; i < texte.length; i += 1) {
    const code = texte.charCodeAt(i)
    const [fort, faible] = [code >> 8, code & 0xff]
    rendu.set(boutisme === 'le' ? [faible, fort] : [fort, faible], 2 + i * 2)
  }
  return rendu
}

describe('la reconnaissance, la règle de l’import de l’onglet Banque', () => {
  it('la feuille est la fonction que l’import lit : une seule règle, réexportée sous le même nom', () => {
    expect(formatDeLImport).toBe(formatOfxQif)
  })

  it('reconnaît les trois formats au début du fichier, marque UTF-8 comprise', () => {
    expect(aLaFormeDUnReleveOfxQif(octets(OFX_SGML))).toBe(true)
    expect(aLaFormeDUnReleveOfxQif(octets(OFX_XML))).toBe(true)
    expect(aLaFormeDUnReleveOfxQif(octets(QIF))).toBe(true)
    expect(aLaFormeDUnReleveOfxQif(new Uint8Array([0xef, 0xbb, 0xbf, ...octets(QIF)]))).toBe(true)
    expect(aLaFormeDUnReleveOfxQif(octets(`  \r\n${OFX_SGML}`))).toBe(true)
  })

  it('lit un début en UTF-16 annoncé par sa marque, dans les deux boutismes', () => {
    expect(texteDuDebut(utf16('!Type:Bank', 'le'))).toBe('!Type:Bank')
    expect(texteDuDebut(utf16('!Type:Bank', 'be'))).toBe('!Type:Bank')
    expect(aLaFormeDUnReleveOfxQif(utf16(OFX_SGML, 'le'))).toBe(true)
    expect(aLaFormeDUnReleveOfxQif(utf16(QIF, 'be'))).toBe(true)
  })

  it('ne reconnaît ni un CSV, ni un PDF, ni une page web, ni un texte vide', () => {
    expect(aLaFormeDUnReleveOfxQif(octets('Date;Libellé;Montant\n02/06/2025;OFXHEADER:100;-1,00'))).toBe(false)
    expect(aLaFormeDUnReleveOfxQif(octets('%PDF-1.7\n'))).toBe(false)
    expect(aLaFormeDUnReleveOfxQif(octets('<!DOCTYPE html><html><body>OFX</body></html>'))).toBe(false)
    expect(aLaFormeDUnReleveOfxQif(octets('<?xml version="1.0"?><OFX></OFX>'))).toBe(false)
    expect(aLaFormeDUnReleveOfxQif(new Uint8Array())).toBe(false)
  })

  it('lit 16 Kio du début : un OFX 2.x dont la déclaration vient après se reconnaît, celui dont elle vient au-delà, non', () => {
    expect(OCTETS_LUS_POUR_LE_FORMAT).toBe(16_384)
    const commentaire = (n: number) => `<?xml version="1.0"?>\n<!--${'x'.repeat(n)}-->\n<?OFX OFXHEADER="200"?>\n<OFX></OFX>`
    expect(aLaFormeDUnReleveOfxQif(octets(commentaire(100)).subarray(0, OCTETS_LUS_POUR_LE_FORMAT))).toBe(true)
    expect(aLaFormeDUnReleveOfxQif(octets(commentaire(20_000)).subarray(0, OCTETS_LUS_POUR_LE_FORMAT))).toBe(false)
  })
})

describe('l’extension, celle que la réponse nomme', () => {
  it('.ofx et .qif, sans tenir compte de la casse', () => {
    for (const nom of ['releve.ofx', 'RELEVE.OFX', 'compte.courant.qif', 'export.Qif']) expect(porteLExtensionDUnReleveOfxQif(nom), nom).toBe(true)
  })

  it('ni un QFX, ni un texte, ni un nom sans extension, ni un nom qui finit par « ofx » sans point', () => {
    for (const nom of ['releve.qfx', 'releve.txt', 'releve.csv', 'releve', 'releveofx', 'releve.ofx.pdf']) {
      expect(porteLExtensionDUnReleveOfxQif(nom), nom).toBe(false)
    }
  })
})

describe('le type, le sélecteur et les mots', () => {
  it('part en texte brut, jamais sous un type XML', () => {
    expect(TYPE_D_UN_RELEVE_OFX_QIF).toBe('text/plain')
  })

  it('le sélecteur de « Mes pièces » propose les formats d’hier, puis l’OFX et le QIF', () => {
    expect(ACCEPTES_PAR_MES_PIECES).toBe('.pdf,.jpg,.jpeg,.png,.csv,.ofx,.qif')
  })

  it('les refus ne s’adressent à personne, sans majuscule ni point final, et ne portent aucun mot du cabinet', () => {
    for (const phrase of [FORMATS_DU_DEPOT_DU_PRATICIEN, REFUS_D_UN_RELEVE_SANS_SA_FORME]) {
      expect(phrase).toMatch(/^[a-zé]/)
      expect(phrase).not.toMatch(/[.]$/)
      expect(phrase).not.toMatch(/\b(tu|ton|ta|tes|toi|vous|votre|vos)\b/i)
      expect(motsDuCabinet(phrase)).toEqual([])
    }
  })
})

describe('« Déjà dans Documents » : les relevés que l’onglet Banque propose d’importer', () => {
  it('un CSV comme hier, un OFX ou un QIF déposé par le praticien', () => {
    for (const nom of ['releve.csv', 'RELEVE.CSV', 'releve.ofx', 'releve.QIF']) expect(releveAImporterDepuisLesDocuments(nom), nom).toBe(true)
  })

  it('ni un PDF (son sous-onglet le propose), ni une image, ni un nom sans extension', () => {
    for (const nom of ['releve.pdf', 'releve.jpg', 'releve', 'csv', 'releve.txt']) expect(releveAImporterDepuisLesDocuments(nom), nom).toBe(false)
  })
})
