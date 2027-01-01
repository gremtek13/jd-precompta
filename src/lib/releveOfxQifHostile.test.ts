import { describe, expect, it } from 'vitest'
import { lireReleveOfxQif, type LectureOfxQif } from './releveOfxQif'

// L'IMPORT D'UN RELEVÉ OFX, EN TEMPS LINÉAIRE SUR UN FICHIER HOSTILE (relecture du 01/01/2027). L'import de l'onglet Banque lit
// le fichier ENTIER : un relevé déposé par le praticien ou reçu par e-mail, que le cabinet importe, ne doit pas geler l'onglet.
// Deux expressions se relisaient jusqu'au bout du texte depuis chaque ouverture non refermée — quadratiques, mesurées dans un
// sous-processus borné : quarante mille « <!-- » (160 Kio) 4,1 s, quarante mille « <A » sans « > » (120 Kio) 5,4 s. Les
// fichiers sont FICTIFS.

const ENTETE = 'OFXHEADER:100\r\nDATA:OFXSGML\r\nVERSION:102\r\nSECURITY:NONE\r\nENCODING:USASCII\r\nCHARSET:1252\r\n\r\n'
const OPERATION = '<STMTTRN>\r\n<TRNTYPE>DEBIT\r\n<DTPOSTED>20261103\r\n<TRNAMT>-45.20\r\n<FITID>FICTIF1\r\n<NAME>CB FICTIVE\r\n</STMTTRN>'
function ofx(operations: string, queue = ''): string {
  return `${ENTETE}<OFX>\r\n<BANKMSGSRSV1><STMTTRNRS><TRNUID>0<STATUS><CODE>0<SEVERITY>INFO</STATUS>\r\n<STMTRS><CURDEF>EUR\r\n`
    + '<BANKACCTFROM><BANKID>99999<BRANCHID>00001<ACCTID>00012345678<ACCTTYPE>CHECKING</BANKACCTFROM>\r\n'
    + `<BANKTRANLIST><DTSTART>20261101<DTEND>20261130\r\n${operations}\r\n</BANKTRANLIST>\r\n`
    + '<LEDGERBAL><BALAMT>100.00<DTASOF>20261130</LEDGERBAL>\r\n</STMTRS></STMTTRNRS></BANKMSGSRSV1>\r\n</OFX>\r\n' + queue
}
// Les montants lus (la troisième colonne d'une ligne), ou le refus : l'opération, puis le solde comptable que le fichier donne.
const LUS = ['-45.2', '100']
const montants = (l: LectureOfxQif | null) => (l !== null && l.refus === null ? l.lignes.map((x) => x[2]) : l?.refus ?? null)

describe('lireReleveOfxQif : des ouvertures jamais refermées se lisent en un passage', () => {
  it('quarante mille « <!-- » jamais refermés : lu tout de suite, l’opération comprise', () => {
    const debut = performance.now()
    const lu = lireReleveOfxQif(ofx(OPERATION, '<!--'.repeat(40_000)))
    expect(performance.now() - debut).toBeLessThan(1_000)
    expect(montants(lu)).toEqual(LUS)
  })

  it('quarante mille « <A » sans « > » : lu tout de suite, l’opération comprise', () => {
    const debut = performance.now()
    const lu = lireReleveOfxQif(ofx(OPERATION, '<A '.repeat(40_000)))
    expect(performance.now() - debut).toBeLessThan(1_000)
    expect(montants(lu)).toEqual(LUS)
  })

  it('un commentaire se retire jusqu’au premier « --> » ; jamais refermé, il reste, et ce qui le suit se lit', () => {
    const cachee = OPERATION.replace('FICTIF1', 'FICTIF2').replace('-45.20', '-999.00')
    expect(montants(lireReleveOfxQif(ofx(`<!-- ${cachee} -->\r\n${OPERATION}`)))).toEqual(LUS)
    expect(montants(lireReleveOfxQif(ofx(`<!-- a --> ${OPERATION} <!-- b -->`)))).toEqual(LUS)
    expect(montants(lireReleveOfxQif(ofx(`<!-- jamais refermé ${OPERATION}`)))).toEqual(LUS)
  })
})
