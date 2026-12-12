import { describe, expect, it } from 'vitest'
import {
  cheminsDansLeDossier, commePiecesRelues, issueDeLaSuppressionCoupee, phraseDeLaSuppressionCoupee, phraseDeLaSuppressionCoupeeDUnDocument,
  phraseDuLotCoupe, phraseDuLotDeDocumentsCoupe, PHRASE_DE_L_ISSUE_INCONNUE, PHRASE_DE_L_ISSUE_INCONNUE_D_UN_DOCUMENT,
} from './suppressionCoupee'

// LA SUPPRESSION D'UNE PIÈCE COUPÉE PAR LE RÉSEAU, TRANCHÉE PAR LA LISTE RELUE (12/12/2026). La règle : seule une relecture
// revenue EN ENTIER tranche ; la pièce absente est supprimée (ses fichiers peuvent partir), présente elle ne l'est pas (rien ne
// part) ; partielle ou échouée, on ne sait pas, et rien ne part.

const D = 'dossier-1'

describe('issueDeLaSuppressionCoupee', () => {
  it('une relecture entière sans la pièce : supprimée', () => {
    expect(issueDeLaSuppressionCoupee('p1', { complete: true, ids: ['p2'] })).toBe('supprimee')
  })
  it('une relecture entière qui la montre encore : restée', () => {
    expect(issueDeLaSuppressionCoupee('p1', { complete: true, ids: ['p2', 'p1'] })).toBe('restee')
  })
  it('une relecture partielle ne tranche rien, même sans la pièce', () => {
    expect(issueDeLaSuppressionCoupee('p1', { complete: false, ids: [] })).toBe('inconnue')
    expect(issueDeLaSuppressionCoupee('p1', { complete: false, ids: ['p1'] })).toBe('inconnue')
  })
  it('une relecture échouée (nulle) ne tranche rien', () => {
    expect(issueDeLaSuppressionCoupee('p1', null)).toBe('inconnue')
  })
})

describe('commePiecesRelues', () => {
  it('ne prend que la forme d’une relecture ; rien, ou autre chose, ne tranche rien', () => {
    expect(commePiecesRelues({ complete: true, ids: ['p1'] })).toEqual({ complete: true, ids: ['p1'] })
    expect(commePiecesRelues(undefined)).toBeNull()
    expect(commePiecesRelues({ complete: 'oui', ids: [] })).toBeNull()
    expect(commePiecesRelues({ complete: true, ids: [1] })).toBeNull()
  })
})

describe('cheminsDansLeDossier', () => {
  it('ne propose au retrait que les chemins de ce dossier, et compte les autres', () => {
    expect(cheminsDansLeDossier([`${D}/a.pdf`, 'autre-dossier/b.pdf', `${D}/../autre/c.pdf`], D))
      .toEqual({ dansLeDossier: [`${D}/a.pdf`], horsDuDossier: 2 })
  })
})

describe('phraseDeLaSuppressionCoupee', () => {
  it('inconnue : la phrase d’hier, « peut-être », le fichier resté dans ce cas', () => {
    expect(phraseDeLaSuppressionCoupee('inconnue', null)).toBe(PHRASE_DE_L_ISSUE_INCONNUE)
    expect(PHRASE_DE_L_ISSUE_INCONNUE).toBe('La connexion à internet s’est coupée avant la réponse : la pièce est peut-être supprimée, '
      + 'et son fichier, dans ce cas, resté au stockage. Relisez la liste une fois le réseau revenu, avant de recommencer.')
  })
  it('restée : elle n’a pas été supprimée, rien n’a été touché', () => {
    const phrase = phraseDeLaSuppressionCoupee('restee', null)
    expect(phrase).toBe('La connexion à internet s’est coupée avant la réponse, mais la liste relue en entier montre encore la pièce : '
      + 'elle n’a pas été supprimée, et aucun de ses fichiers n’a été touché. Vous pouvez recommencer une fois le réseau revenu.')
  })
  it('supprimée, son fichier retiré', () => {
    expect(phraseDeLaSuppressionCoupee('supprimee', { total: 1, retires: 1, encoreDesignes: 0, horsDuDossier: 0 }))
      .toBe('La connexion à internet s’est coupée avant la réponse, mais la liste relue en entier ne montre plus la pièce : elle est '
        + 'supprimée. Son fichier est retiré du stockage.')
  })
  it('supprimée, ses deux fichiers retirés', () => {
    expect(phraseDeLaSuppressionCoupee('supprimee', { total: 2, retires: 2, encoreDesignes: 0, horsDuDossier: 0 }))
      .toMatch(/elle est supprimée\. Ses 2 fichiers sont retirés du stockage\.$/)
  })
  it('supprimée, son fichier resté parce qu’une autre ligne le désigne', () => {
    expect(phraseDeLaSuppressionCoupee('supprimee', { total: 1, retires: 0, encoreDesignes: 1, horsDuDossier: 0 }))
      .toMatch(/elle est supprimée\. Son fichier reste au stockage : une autre ligne du dossier le désigne encore, ou ce compte ne s’est pas lu\.$/)
  })
  it('supprimée, un fichier sur deux retiré, l’autre que le stockage n’a pas rendu retiré', () => {
    expect(phraseDeLaSuppressionCoupee('supprimee', { total: 2, retires: 1, encoreDesignes: 0, horsDuDossier: 0 }))
      .toMatch(/elle est supprimée\. 1 fichier sur 2 est retiré du stockage ; l’autre y reste : le stockage ne l’a pas rendu retiré\.$/)
  })
  it('supprimée, un chemin hors du dossier reste, à signaler', () => {
    expect(phraseDeLaSuppressionCoupee('supprimee', { total: 1, retires: 0, encoreDesignes: 0, horsDuDossier: 1 }))
      .toMatch(/Son fichier reste au stockage : son chemin n’est pas dans ce dossier, à signaler\.$/)
  })
  it('supprimée, ses deux fichiers que le stockage n’a pas rendus retirés', () => {
    expect(phraseDeLaSuppressionCoupee('supprimee', { total: 2, retires: 0, encoreDesignes: 0, horsDuDossier: 0 }))
      .toMatch(/Ses 2 fichiers restent au stockage : le stockage ne les a pas rendus retirés\.$/)
  })
  it('supprimée sans fichier : rien n’en est dit', () => {
    expect(phraseDeLaSuppressionCoupee('supprimee', { total: 0, retires: 0, encoreDesignes: 0, horsDuDossier: 0 }))
      .toMatch(/elle est supprimée\.$/)
  })
})

describe('phraseDuLotCoupe', () => {
  it('inconnue : la phrase d’hier, à l’octet', () => {
    expect(phraseDuLotCoupe({ issue: 'inconnue', fichiers: null, supprimeesAvant: 0, total: 2, restantes: 1, refus: [] }))
      .toBe('0 pièce supprimée sur 2 avant la coupure. La connexion à internet s’est coupée avant la réponse : la pièce en cours est '
        + 'peut-être supprimée, et son fichier, dans ce cas, resté au stockage ; les suivantes n’ont pas été envoyées. Relisez la '
        + 'liste une fois le réseau revenu, avant de recommencer.')
    expect(phraseDuLotCoupe({ issue: 'inconnue', fichiers: null, supprimeesAvant: 0, total: 1, restantes: 0, refus: [] }))
      .toBe(`0 pièce supprimée sur 1 avant la coupure. ${PHRASE_DE_L_ISSUE_INCONNUE}`)
  })
  it('supprimée : la pièce en cours comptée parmi les supprimées, les suivantes dites', () => {
    const phrase = phraseDuLotCoupe({
      issue: 'supprimee', fichiers: { total: 1, retires: 1, encoreDesignes: 0, horsDuDossier: 0 },
      supprimeesAvant: 1, total: 3, restantes: 1, refus: ['refus de la base'],
    })
    expect(phrase).toBe('2 pièces supprimées sur 3. La connexion à internet s’est coupée avant la réponse, mais la liste relue en entier '
      + 'ne montre plus la pièce en cours : elle est supprimée. Son fichier est retiré du stockage. La suivante n’a pas été envoyée : '
      + 'relancez la suppression une fois le réseau revenu. Avant la coupure, 1 refus : refus de la base')
  })
  it('restée : la pièce en cours non comptée, rien de touché', () => {
    const phrase = phraseDuLotCoupe({ issue: 'restee', fichiers: null, supprimeesAvant: 0, total: 1, restantes: 0, refus: [] })
    expect(phrase).toBe('0 pièce supprimée sur 1. La connexion à internet s’est coupée avant la réponse, mais la liste relue en entier '
      + 'montre encore la pièce : elle n’a pas été supprimée, et aucun de ses fichiers n’a été touché. Vous pouvez recommencer une fois '
      + 'le réseau revenu.')
  })
})

// LE DOCUMENT AUSSI (12/12/2026) : la même règle, ses mots à lui ; « peut-être », la phrase d'hier de l'onglet à l'octet.
describe('la suppression coupée d’un document', () => {
  it('inconnue : la phrase d’hier de l’onglet, à l’octet', () => {
    expect(phraseDeLaSuppressionCoupeeDUnDocument('inconnue', null)).toBe(PHRASE_DE_L_ISSUE_INCONNUE_D_UN_DOCUMENT)
    expect(PHRASE_DE_L_ISSUE_INCONNUE_D_UN_DOCUMENT).toBe('La connexion à internet s’est coupée avant la réponse : le document est '
      + 'peut-être supprimé, et son fichier, dans ce cas, resté au stockage. Relisez la liste une fois le réseau revenu, avant de recommencer.')
  })
  it('resté : il n’a pas été supprimé, son fichier pas touché', () => {
    expect(phraseDeLaSuppressionCoupeeDUnDocument('restee', null)).toBe('La connexion à internet s’est coupée avant la réponse, mais '
      + 'la liste relue en entier montre encore le document : il n’a pas été supprimé, et son fichier n’a pas été touché. Vous pouvez '
      + 'recommencer une fois le réseau revenu.')
  })
  it('supprimé, son fichier retiré ; ou resté, désigné ailleurs', () => {
    expect(phraseDeLaSuppressionCoupeeDUnDocument('supprimee', { total: 1, retires: 1, encoreDesignes: 0, horsDuDossier: 0 }))
      .toBe('La connexion à internet s’est coupée avant la réponse, mais la liste relue en entier ne montre plus le document : il est '
        + 'supprimé. Son fichier est retiré du stockage.')
    expect(phraseDeLaSuppressionCoupeeDUnDocument('supprimee', { total: 1, retires: 0, encoreDesignes: 1, horsDuDossier: 0 }))
      .toMatch(/il est supprimé\. Son fichier reste au stockage : une autre ligne du dossier le désigne encore, ou ce compte ne s’est pas lu\.$/)
  })
  it('le lot inconnu : la phrase d’hier de l’onglet, à l’octet', () => {
    expect(phraseDuLotDeDocumentsCoupe({ issue: 'inconnue', fichiers: null, supprimeesAvant: 0, total: 3, restantes: 2, refus: [] }))
      .toBe('0 document supprimé sur 3 avant la coupure. La connexion à internet s’est coupée avant la réponse : le document en cours '
        + 'est peut-être supprimé, et son fichier, dans ce cas, resté au stockage ; les suivants n’ont pas été envoyés. Relisez la '
        + 'liste une fois le réseau revenu, avant de recommencer.')
    expect(phraseDuLotDeDocumentsCoupe({ issue: 'inconnue', fichiers: null, supprimeesAvant: 1, total: 2, restantes: 0, refus: ['refus'] }))
      .toBe(`1 document supprimé sur 2 avant la coupure. ${PHRASE_DE_L_ISSUE_INCONNUE_D_UN_DOCUMENT.replace('le document est', 'le document en cours est').replace('au stockage.', 'au stockage ; les suivants n’ont pas été envoyés.')} Avant elle, 1 refus : refus`)
  })
  it('le lot tranché : le document en cours compté, les suivants dits', () => {
    expect(phraseDuLotDeDocumentsCoupe({
      issue: 'supprimee', fichiers: { total: 1, retires: 1, encoreDesignes: 0, horsDuDossier: 0 },
      supprimeesAvant: 0, total: 3, restantes: 2, refus: [],
    })).toBe('1 document supprimé sur 3. La connexion à internet s’est coupée avant la réponse, mais la liste relue en entier ne montre '
      + 'plus le document en cours : il est supprimé. Son fichier est retiré du stockage. Les 2 suivants n’ont pas été envoyés : '
      + 'relancez la suppression une fois le réseau revenu.')
    expect(phraseDuLotDeDocumentsCoupe({ issue: 'restee', fichiers: null, supprimeesAvant: 2, total: 4, restantes: 1, refus: [] }))
      .toBe('2 documents supprimés sur 4. La connexion à internet s’est coupée avant la réponse, mais la liste relue en entier montre '
        + 'encore le document en cours : il n’a pas été supprimé, et son fichier n’a pas été touché. Le suivant n’a pas été envoyé : '
        + 'relancez la suppression une fois le réseau revenu.')
  })
})
