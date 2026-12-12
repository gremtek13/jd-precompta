import { describe, expect, it } from 'vitest'
import { estUnImportCoupe, phraseDeLImportCoupe } from './importCoupe'
import { DepotSansSaLigne } from './orphelinDuDepot'

// UN IMPORT DU CABINET COUPÉ PAR LE RÉSEAU S'ARRÊTE (12/12/2026) : seule une coupure arrête le lot, jamais un refus rendu.
describe('estUnImportCoupe', () => {
  it('l’envoi au stockage sans réponse, ou la coupure du navigateur : coupé', () => {
    expect(estUnImportCoupe(new DepotSansSaLigne('la connexion à internet s’est coupée ; faute de réponse', 'envoi_sans_reponse'))).toBe(true)
    expect(estUnImportCoupe({ message: 'TypeError: Load failed' })).toBe(true)
    expect(estUnImportCoupe({ message: 'TypeError: Failed to fetch' })).toBe(true)
  })
  it('l’enregistrement resté sans réponse sous la coupure : coupé ; une issue incertaine d’une autre cause, non', () => {
    expect(estUnImportCoupe(new DepotSansSaLigne('la connexion à internet s’est coupée ; faute de réponse, on ne sait pas', 'incertain'))).toBe(true)
    expect(estUnImportCoupe(new DepotSansSaLigne('l’enregistrement n’a rien rendu ; faute de réponse, on ne sait pas', 'incertain'))).toBe(false)
  })
  it('un refus rendu, un fichier resté, une erreur quelconque : le lot continue', () => {
    expect(estUnImportCoupe(new DepotSansSaLigne('permission denied ; le fichier envoyé n’a pas pu être retiré', 'reste'))).toBe(false)
    expect(estUnImportCoupe({ message: 'permission denied' })).toBe(false)
    expect(estUnImportCoupe(null)).toBe(false)
  })
})

describe('phraseDeLImportCoupe', () => {
  it('le compte « N sur M », le fichier en cours peut-être envoyé, les suivants accordés', () => {
    expect(phraseDeLImportCoupe({ importes: 0, total: 1, nonEnvoyes: 0 })).toBe('La connexion à internet s’est coupée pendant '
      + 'l’import, qui s’est arrêté : 0 fichier importé sur 1. Le fichier en cours est peut-être envoyé. Relisez la liste une fois le '
      + 'réseau revenu, puis importez de nouveau ce qui n’y est pas.')
    expect(phraseDeLImportCoupe({ importes: 2, total: 4, nonEnvoyes: 1 }))
      .toContain(': 2 fichiers importés sur 4. Le fichier en cours est peut-être envoyé, le suivant n’a pas été envoyé. ')
    expect(phraseDeLImportCoupe({ importes: 1, total: 4, nonEnvoyes: 2 }))
      .toContain('peut-être envoyé, les 2 suivants n’ont pas été envoyés. ')
  })
})
