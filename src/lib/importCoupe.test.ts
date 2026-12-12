import { describe, expect, it } from 'vitest'
import {
  decisionDeLaReprise, estUnImportCoupe, phraseDeLImportCoupe, REPRISE_SANS_EMPREINTE, REPRISE_SANS_LISTE_ENTIERE,
} from './importCoupe'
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
      + 'l’import, qui s’est arrêté : 0 fichier importé sur 1. Le fichier en cours est peut-être envoyé. Une fois le réseau '
      + 'revenu, « Relire la liste » dit ce qui reste à reprendre ; « Reprendre l’import » ne renvoie alors que cela.')
    expect(phraseDeLImportCoupe({ importes: 2, total: 4, nonEnvoyes: 1 }))
      .toContain(': 2 fichiers importés sur 4. Le fichier en cours est peut-être envoyé, le suivant n’a pas été envoyé. ')
    expect(phraseDeLImportCoupe({ importes: 1, total: 4, nonEnvoyes: 2 }))
      .toContain('peut-être envoyé, les 2 suivants n’ont pas été envoyés. ')
  })
})

// REPRENDRE UN IMPORT COUPÉ (12/12/2026) : ne repartent que les « non envoyés », et le « peut-être envoyé » absent de la liste
// relue EN ENTIER ; un fichier déjà importé jamais.
describe('decisionDeLaReprise', () => {
  const fenetre = [
    { statut: 'ok' },
    { statut: 'doublon' },
    { statut: 'erreur' },
    { statut: 'a_completer' },
    { statut: 'peut_etre', empreinte: 'e-en-cours' },
    { statut: 'non_envoye' },
    { statut: 'non_envoye' },
  ]

  it('la liste relue en partie : rien n’est offert, l’écran le dit', () => {
    expect(decisionDeLaReprise(fenetre, { complete: false }))
      .toEqual({ offerte: false, retrouves: [], aRelancer: [], phrase: REPRISE_SANS_LISTE_ENTIERE })
  })

  it('le fichier en cours absent de la liste : il repart avec les suivants, et rien d’autre', () => {
    const decision = decisionDeLaReprise(fenetre, { complete: true, empreintes: new Set(['autre']) })
    expect(decision).toEqual({
      offerte: true, retrouves: [], aRelancer: [4, 5, 6],
      phrase: 'La liste relue en entier : 3 fichiers restent à reprendre. « Reprendre l’import » ne renvoie qu’eux, jamais un '
        + 'fichier déjà importé.',
    })
  })

  it('le fichier en cours retrouvé : il est importé, ne repart pas ; les suivants seuls repartent', () => {
    const decision = decisionDeLaReprise(fenetre, { complete: true, empreintes: new Set(['e-en-cours']) })
    expect(decision.retrouves).toEqual([4])
    expect(decision.aRelancer).toEqual([5, 6])
    expect(decision.phrase).toBe('La liste relue en entier : le fichier en cours y est, il est importé ; 2 fichiers restent à '
      + 'reprendre. « Reprendre l’import » ne renvoie qu’eux, jamais un fichier déjà importé.')
  })

  it('le fichier en cours retrouvé et aucun suivant : rien à reprendre, la reprise n’est pas offerte', () => {
    const decision = decisionDeLaReprise([{ statut: 'ok' }, { statut: 'peut_etre', empreinte: 'e' }], { complete: true, empreintes: new Set(['e']) })
    expect(decision).toEqual({ offerte: false, retrouves: [1], aRelancer: [],
      phrase: 'La liste relue en entier : le fichier en cours y est, il est importé ; rien ne reste à reprendre.' })
  })

  it('un seul fichier à reprendre s’accorde au singulier', () => {
    expect(decisionDeLaReprise([{ statut: 'peut_etre', empreinte: 'e' }], { complete: true, empreintes: new Set() }).phrase)
      .toContain(': 1 fichier reste à reprendre.')
  })

  it('le fichier en cours sans empreinte ne se cherche pas : la reprise n’est pas offerte', () => {
    for (const empreinte of [null, undefined, '']) {
      expect(decisionDeLaReprise([{ statut: 'peut_etre', empreinte }, { statut: 'non_envoye' }], { complete: true, empreintes: new Set() }))
        .toEqual({ offerte: false, retrouves: [], aRelancer: [], phrase: REPRISE_SANS_EMPREINTE })
    }
  })
})
