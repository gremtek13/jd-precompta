import { describe, expect, it } from 'vitest'
import { formatOfxQif } from './formatOfxQif'

// LA RECONNAISSANCE D'UN OFX 2.x EN TEMPS LINÉAIRE (relecture du 01/01/2027, nl-11#1). Le motif d'hier laissait le corps
// paresseux d'un commentaire franchir un « --> » : une suite de k commentaires non suivie de « <?OFX » essayait ses 2^(k-1)
// découpages, et quarante commentaires (321 octets, une pièce jointe « releve.ofx » ou un dépôt de « Mes pièces ») gelaient
// receive-email et le navigateur du praticien — mesuré dans un sous-processus borné : 20 commentaires 74 ms, 24 965 ms,
// 26 4 105 ms, 40 tué au bout de 20 s. La règle est copiée dans receive-email (releveOfxQifALaReceptionCopie.test.ts garde
// la copie au caractère près).

describe('formatOfxQif : une suite de commentaires se juge en temps linéaire', () => {
  it('quarante commentaires puis « x » : null, tout de suite', () => {
    const debut = performance.now()
    expect(formatOfxQif('<!--a-->'.repeat(40) + 'x')).toBeNull()
    expect(formatOfxQif('<?xml version="1.0"?>' + '<!--a--> '.repeat(2_000) + 'x')).toBeNull()
    expect(performance.now() - debut).toBeLessThan(1_000)
  })

  it('deux mille commentaires puis la déclaration : un OFX 2.x, comme hier', () => {
    expect(formatOfxQif('<!--a-->'.repeat(2_000) + '<?OFX OFXHEADER="200" VERSION="220"?>')).toBe('ofx-xml')
  })

  it('les formes honnêtes d’hier se reconnaissent toujours', () => {
    expect(formatOfxQif('\uFEFF<?xml version="1.0" encoding="UTF-8"?>\n<!-- export -- banque fictive -->\n<?OFX OFXHEADER="200"?>\n<OFX>'))
      .toBe('ofx-xml')
    expect(formatOfxQif('<?OFX OFXHEADER="200"?>')).toBe('ofx-xml')
    expect(formatOfxQif('  <!---->\r\n<!-- - -->\n<?ofx OFXHEADER="200"?>')).toBe('ofx-xml')
    expect(formatOfxQif('OFXHEADER:100\nDATA:OFXSGML')).toBe('ofx-sgml')
    expect(formatOfxQif('!Type:Bank\nD01/12/2026')).toBe('qif')
    expect(formatOfxQif('<!-- jamais refermé <?OFX OFXHEADER="200"?>')).toBeNull()
  })

  it('un « --> » orphelin entre deux commentaires, hors de la syntaxe XML, ne passe plus', () => {
    // Hier, le corps d'un commentaire s'étendait jusqu'au « --> » qui suivait : « <!--a--> --> » passait pour un commentaire.
    expect(formatOfxQif('<!--a--> --> <?OFX OFXHEADER="200"?>')).toBeNull()
  })
})
