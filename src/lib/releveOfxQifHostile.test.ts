import { afterEach, describe, expect, it, vi } from 'vitest'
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

// jourd-10#1 (relecture adverse du 01/01/2027) : une balise fermante que la pile ne porte pas la parcourait en entier
// (`lastIndexOf`) sans rien retirer — quarante mille « <A> » puis quarante mille « </Z> » (280 Kio), 1,6 milliard de
// comparaisons. Le coût se borne ici par un COMPTE (les cases de la pile que `lastIndexOf` parcourt), jamais par une horloge :
// au plus deux fois le nombre de balises, quelle que soit la machine.
describe('lireReleveOfxQif : des fermantes sans ouvrante ne reparcourent pas la pile', () => {
  const N = 20_000
  let espion: ReturnType<typeof vi.spyOn> | null = null
  afterEach(() => { espion?.mockRestore(); espion = null })

  /** Lit le fichier en comptant les cases de tableau que `lastIndexOf` parcourt, depuis la fin. */
  function lireEnComptant(texte: string): { lu: LectureOfxQif | null; parcourues: number } {
    const original = Array.prototype.lastIndexOf
    let parcourues = 0
    espion = vi.spyOn(Array.prototype, 'lastIndexOf').mockImplementation(function (this: unknown[], ...args: [unknown, number?]) {
      const i = original.apply(this, args as [unknown, number])
      parcourues += i < 0 ? this.length : this.length - i
      return i
    })
    const lu = lireReleveOfxQif(texte)
    espion.mockRestore()
    espion = null
    return { lu, parcourues }
  }

  it('après </OFX> : l’opération lue, la pile parcourue au plus deux fois par balise', () => {
    const { lu, parcourues } = lireEnComptant(ofx(OPERATION, '<A>'.repeat(N) + '</Z>'.repeat(N)))
    expect(montants(lu)).toEqual(LUS)
    expect(parcourues).toBeLessThanOrEqual(2 * 2 * N)
  })

  it('dans le corps, avant </BANKTRANLIST> : l’opération et le solde lus, la pile parcourue au plus deux fois par balise', () => {
    const { lu, parcourues } = lireEnComptant(ofx(`${OPERATION}\r\n${'<A>'.repeat(N)}${'</Z>'.repeat(N)}`))
    expect(montants(lu)).toEqual(LUS)
    expect(parcourues).toBeLessThanOrEqual(2 * 2 * N)
  })

  it('des fermantes qui retrouvent leur ouvrante profonde : chaque case retirée une fois, jamais reparcourue', () => {
    const { lu, parcourues } = lireEnComptant(ofx(OPERATION, `<B>${'<A>'.repeat(N)}${'</B><B>'.repeat(N)}`))
    expect(montants(lu)).toEqual(LUS)
    expect(parcourues).toBeLessThanOrEqual(2 * 3 * N)
  })
})
