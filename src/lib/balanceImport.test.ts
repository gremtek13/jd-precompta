import { describe, expect, it } from 'vitest'
import { classeDuCompte, controlerBalance, lireBalance, phraseDuRefusDesColonnes } from './balanceImport'
import { parseCsv } from './csv'

// Balances reconstruites, jamais copiées d'un export réel : ce qu'on teste est la STRUCTURE (un
// numéro de compte du PCG, deux colonnes de montants), pas le contenu d'un dossier.
const BALANCE_AVEC_ENTETE = `Compte;Libellé;Débit;Crédit
401000;Fournisseurs;0,00;1 250,00
512000;Banque;3 400,50;0,00
606100;Achats non stockés;1 250,00;0,00
706000;Prestations de services;0,00;3 400,50
TOTAUX;;4 650,50;4 650,50`

describe('lireBalance', () => {
  it('lit une balance avec en-tête', () => {
    const r = lireBalance(parseCsv(BALANCE_AVEC_ENTETE))
    expect(r.lignes).toHaveLength(4)
    expect(r.lignes[0]).toEqual({ compte: '401000', libelle: 'Fournisseurs', debit: 0, credit: 1250 })
    expect(r.lignes[1]).toEqual({ compte: '512000', libelle: 'Banque', debit: 3400.5, credit: 0 })
  })

  it("écarte l'en-tête et la ligne de totaux, et dit pourquoi", () => {
    // « TOTAUX » porte des montants mais pas de numéro de compte : l'inclure doublerait la balance
    // et ferait passer un fichier parfait pour un fichier en écart.
    const r = lireBalance(parseCsv(BALANCE_AVEC_ENTETE))
    expect(r.ignorees.map((i) => i.motif)).toEqual(['aucun numéro de compte', 'aucun numéro de compte'])
    expect(r.ignorees[1].ligne[0]).toBe('TOTAUX')
  })

  it('lit une balance SANS en-tête, sur la seule structure', () => {
    // Aucun mot ne dit « débit » : c'est le numéro de compte qui identifie sa colonne, et la
    // position qui départage les deux colonnes de montants.
    const r = lireBalance(parseCsv('401000;Fournisseurs;0,00;1250,00\n512000;Banque;1250,00;0,00\n606100;Achats;500,00;500,00'))
    expect(r.lignes).toHaveLength(3)
    expect(r.lignes[0]).toMatchObject({ compte: '401000', debit: 0, credit: 1250 })
  })

  it("l'en-tête l'emporte sur la position quand les colonnes sont inversées", () => {
    // Certains exports présentent Crédit avant Débit. Seul un en-tête peut le dire — deux colonnes
    // de nombres positifs de même nature ne se distinguent par aucun autre signal.
    const r = lireBalance(parseCsv('Compte;Libellé;Crédit;Débit\n401000;Fournisseurs;1250,00;0,00'))
    expect(r.lignes[0]).toMatchObject({ debit: 0, credit: 1250 })
  })

  it('accepte « Solde débiteur » / « Solde créditeur » comme en-têtes', () => {
    const r = lireBalance(parseCsv('Compte;Libellé;Solde débiteur;Solde créditeur\n512000;Banque;3400,50;0,00'))
    expect(r.lignes[0]).toMatchObject({ debit: 3400.5, credit: 0 })
  })

  it('choisit la colonne de comptes qui en porte le PLUS, pas la première venue', () => {
    // Une colonne « numéro de pièce » peut porter par hasard une valeur qui a l'air d'un compte ;
    // elle n'en portera pas sur toutes les lignes.
    const r = lireBalance(parseCsv('101;Pièce;401000;Fournisseurs;0,00;1250,00\nAB12;Pièce;512000;Banque;1250,00;0,00\nCD34;Pièce;606100;Achats;10,00;10,00'))
    expect(r.colonnes?.compte).toBe(2)
    expect(r.lignes.map((l) => l.compte)).toEqual(['401000', '512000', '606100'])
  })

  it("dit « aucun numéro de compte » plutôt que de rendre une balance vide", () => {
    // Un relevé bancaire déposé par erreur dans l'import de balance : la distinction compte, parce
    // qu'une liste vide se lirait « balance vide », ce qui n'est pas la même information.
    const r = lireBalance(parseCsv('Date;Libellé;Montant\n01/03/2025;Virement;1250,00'))
    expect(r.lignes).toEqual([])
    expect(r.colonnes).toBeNull()
    expect(r.ignorees).toHaveLength(2)
    expect(r.ignorees[0].motif).toBe('aucun numéro de compte')
  })

  it('écarte une ligne de compte dont aucun montant n\'est lisible', () => {
    const r = lireBalance(parseCsv('401000;Fournisseurs;0,00;1250,00\n512000;Banque;1250,00;0,00\n455000;Compte courant;;\n606100;Achats;10,00;10,00'))
    expect(r.lignes.map((l) => l.compte)).toEqual(['401000', '512000', '606100'])
    expect(r.ignorees.map((i) => i.motif)).toEqual(['aucun montant lisible'])
  })

  it('refuse un numéro de compte hors classes 1 à 8', () => {
    // La classe 9 est libre (comptabilité analytique) et « 0… » n'existe pas au PCG : les accepter
    // ferait entrer des codes analytiques dans une balance générale.
    const r = lireBalance(parseCsv('901000;Analytique;10,00;0,00\n012000;Inconnu;10,00;0,00\n401000;Fournisseurs;0,00;20,00\n512000;Banque;20,00;0,00\n606100;Achats;5,00;5,00'))
    expect(r.lignes.map((l) => l.compte)).toEqual(['401000', '512000', '606100'])
  })

  it("ne prend pour en-tête que les cinq premières lignes", () => {
    // Un pied de section qui réécrit « Crédit »/« Débit » plus bas dans le fichier n'est pas un
    // en-tête : le lire comme tel inverserait les deux colonnes sur TOUTE la balance, en silence.
    const lignes = [
      '401000;Fournisseurs;0,00;1250,00',
      '512000;Banque;1250,00;0,00',
      '606100;Achats;10,00;0,00',
      '607000;Achats bis;0,00;10,00',
      '613000;Loyers;5,00;0,00',
      '706000;Prestations;0,00;5,00',
      ';;Crédit;Débit',
    ].join('\n')
    const r = lireBalance(parseCsv(lignes))
    expect(r.lignes[0]).toMatchObject({ compte: '401000', debit: 0, credit: 1250 })
  })

  it("ne prend jamais une colonne de montants pour le libellé", () => {
    // Beaucoup d'exports écrivent « - » au lieu de zéro : cette colonne porte alors du texte non
    // numérique, et sans exclusion explicite elle battrait un libellé peu rempli. Le tableau
    // afficherait « - » en guise d'intitulé de compte.
    const lignes = [
      '401000;Fournisseurs;-;1250,00',
      '512000;;1250,00;0,00',
      '606100;;-;10,00',
      '706000;;10,00;0,00',
    ].join('\n')
    const r = lireBalance(parseCsv(lignes))
    expect(r.lignes.map((l) => l.libelle)).toEqual(['Fournisseurs', '', '', ''])
  })

  it("n'analyse PAS les montants avec une expression régulière à lui", () => {
    // parseMontantBancaire est le seul analyseur du projet : « 1.234,56 » vaut 1234,56 et non 1,23.
    const r = lireBalance(parseCsv('606100;Achats;1.234,56;0,00\n401000;Fournisseurs;0,00;1.234,56\n512000;Banque;0,01;0,01'))
    expect(r.lignes[0].debit).toBe(1234.56)
  })

  it('rend un libellé vide plutôt que de se tromper de colonne quand il n\'y en a pas', () => {
    const r = lireBalance(parseCsv('401000;0,00;1250,00\n512000;1250,00;0,00\n606100;10,00;10,00'))
    expect(r.lignes.every((l) => l.libelle === '')).toBe(true)
  })
})

// balance-reprise#1 (relecture du 01/01/2027) : une balance porte souvent trois paires — le report (ou l'antérieur), les
// mouvements de la période, le solde. Hier la première colonne nommée « Débit » l'emportait : la période, sans le report,
// équilibrée par la partie double, et des à-nouveaux tous faux sous le badge « équilibrée ». En-têtes à la forme des
// exports des logiciels (report / mouvements / solde, débit et crédit), montants fictifs.
describe('une balance à plusieurs paires de colonnes de montants', () => {
  // Le 512 : report 10 000 au débit, période 50 000 au débit et 45 000 au crédit, solde 15 000 au débit.
  const TROIS_PAIRES = [
    'Compte;Libellé;Report débit;Report crédit;Débit;Crédit;Solde débiteur;Solde créditeur',
    '101000;Capital;0,00;10 000,00;0,00;0,00;0,00;10 000,00',
    '512000;Banque;10 000,00;0,00;50 000,00;45 000,00;15 000,00;0,00',
    '606100;Achats;0,00;0,00;45 000,00;0,00;45 000,00;0,00',
    '706000;Prestations;0,00;0,00;0,00;50 000,00;0,00;50 000,00',
  ].join('\n')

  it('lit la paire du solde d’une balance à report, période et solde', () => {
    const r = lireBalance(parseCsv(TROIS_PAIRES))
    expect(r.refus).toBeNull()
    expect(r.colonnes).toMatchObject({ compte: 0, libelle: 1, debit: 6, credit: 7 })
    expect(r.lignes.find((l) => l.compte === '512000')).toEqual({ compte: '512000', libelle: 'Banque', debit: 15000, credit: 0 })
    expect(r.lignes.find((l) => l.compte === '101000')).toMatchObject({ debit: 0, credit: 10000 })
    expect(controlerBalance(r.lignes)).toMatchObject({ totalDebit: 60000, totalCredit: 60000, equilibree: true })
  })

  it('lit « Mouvements débit … Solde débit » sur la paire du solde, quel que soit son rang', () => {
    const r = lireBalance(parseCsv([
      'N° compte;Intitulé;Mouvements débit;Mouvements crédit;Solde débit;Solde crédit',
      '512000;Banque;50 000,00;45 000,00;15 000,00;0,00',
      '101000;Capital;0,00;10 000,00;0,00;10 000,00',
      '606100;Achats;5 000,00;0,00;5 000,00;0,00',
    ].join('\n')))
    expect(r.colonnes).toMatchObject({ debit: 4, credit: 5 })
    expect(r.lignes[0]).toMatchObject({ compte: '512000', debit: 15000, credit: 0 })
    // Le solde au crédit AVANT le solde au débit : l'en-tête fait foi, pas la place.
    const inverse = lireBalance(parseCsv('Compte;Libellé;Débit (période);Crédit (période);Solde créditeur;Solde débiteur\n512000;Banque;50,00;45,00;0,00;5,00'))
    expect(inverse.colonnes).toMatchObject({ debit: 5, credit: 4 })
    expect(inverse.lignes[0]).toMatchObject({ debit: 5, credit: 0 })
  })

  it('refuse un en-tête à deux paires dont aucune ne se nomme le solde (antérieur et période)', () => {
    const r = lireBalance(parseCsv([
      'Compte;Intitulé;Antérieur débit;Antérieur crédit;Débit période;Crédit période',
      '512000;Banque;10 000,00;0,00;50 000,00;45 000,00',
      '101000;Capital;0,00;10 000,00;0,00;0,00',
    ].join('\n')))
    expect(r.refus).toEqual({ motif: 'plusieurs paires nommées', debits: 2, credits: 2 })
    expect(r.colonnes).toBeNull()
    expect(r.lignes).toEqual([])
  })

  it('refuse un en-tête sur deux lignes (« Report | Mouvements | Solde », puis débit et crédit sous chacun)', () => {
    const r = lireBalance(parseCsv([
      ';;Report;;Mouvements;;Solde;',
      'Compte;Libellé;Débit;Crédit;Débit;Crédit;Débit;Crédit',
      '512000;Banque;10 000,00;0,00;50 000,00;45 000,00;15 000,00;0,00',
      '101000;Capital;0,00;10 000,00;0,00;0,00;0,00;10 000,00',
    ].join('\n')))
    expect(r.refus).toEqual({ motif: 'plusieurs paires nommées', debits: 3, credits: 3 })
    expect(r.lignes).toEqual([])
  })

  it('refuse deux paires de solde nommées', () => {
    const r = lireBalance(parseCsv('Compte;Libellé;Solde débit N-1;Solde crédit N-1;Solde débit;Solde crédit\n512000;Banque;1,00;0,00;2,00;0,00'))
    expect(r.refus).toEqual({ motif: 'plusieurs paires de solde' })
  })

  it('refuse une paire nommée à côté d’autres colonnes de montants (un solde signé que l’en-tête ne range pas)', () => {
    const r = lireBalance(parseCsv([
      'Compte;Libellé;Débit;Crédit;Solde débit/crédit',
      '512000;Banque;50 000,00;45 000,00;15 000,00',
      '101000;Capital;0,00;0,00;-10 000,00',
    ].join('\n')))
    expect(r.refus).toEqual({ motif: 'montants hors de la paire nommée', colonnes: 1 })
    expect(r.lignes).toEqual([])
  })

  it('refuse une balance sans en-tête à plus de deux colonnes de montants', () => {
    const r = lireBalance(parseCsv([
      '512000;Banque;10 000,00;0,00;50 000,00;45 000,00;15 000,00;0,00',
      '101000;Capital;0,00;10 000,00;0,00;0,00;0,00;10 000,00',
      '606100;Achats;;;45 000,00;;45 000,00;',
    ].join('\n')))
    expect(r.refus).toEqual({ motif: 'plus de deux colonnes de montants', colonnes: 6 })
    expect(r.colonnes).toBeNull()
  })

  it('lit toujours une paire seule, et une colonne de texte (libellé, n° de pièce) ne compte pas pour une paire', () => {
    expect(lireBalance(parseCsv(BALANCE_AVEC_ENTETE)).refus).toBeNull()
    expect(lireBalance(parseCsv('101;Pièce;401000;Fournisseurs;0,00;1250,00\nAB12;Pièce;512000;Banque;1250,00;0,00')).refus).toBeNull()
  })

  // jourd-1#3 (01/01/2027) : la branche se prend dès qu'un seul côté compte plusieurs colonnes — « 1 colonne », jamais « 1 colonnes ».
  it('une colonne au débit, deux au crédit : le refus s’accorde', () => {
    const r = lireBalance(parseCsv([
      'Compte;Libellé;Débit;Crédit;Solde créditeur',
      '411000;Client;10,00;0,00;0,00',
      '101000;Capital;0,00;10,00;10,00',
    ].join('\n')))
    expect(r.refus).toEqual({ motif: 'plusieurs paires nommées', debits: 1, credits: 2 })
    const p = phraseDuRefusDesColonnes(r.refus!)
    expect(p).toContain('L’en-tête nomme 1 colonne au débit et 2 au crédit')
    expect(p).not.toContain('1 colonnes')
    expect(phraseDuRefusDesColonnes({ motif: 'plusieurs paires nommées', debits: 2, credits: 1 })).toContain('2 colonnes au débit et 1 au crédit')
  })

  it('dit chaque refus au cabinet, avec son remède', () => {
    const p = phraseDuRefusDesColonnes({ motif: 'plusieurs paires nommées', debits: 3, credits: 3 })
    expect(p).toContain('3 colonnes au débit et 3 au crédit')
    expect(p).toContain('« Solde débiteur » et « Solde créditeur »')
    expect(phraseDuRefusDesColonnes({ motif: 'montants hors de la paire nommée', colonnes: 1 })).toContain('1 autre colonne porte des montants')
    expect(phraseDuRefusDesColonnes({ motif: 'montants hors de la paire nommée', colonnes: 2 })).toContain('2 autres colonnes portent des montants')
    expect(phraseDuRefusDesColonnes({ motif: 'plus de deux colonnes de montants', colonnes: 6 })).toContain('6 colonnes portent des montants')
    expect(phraseDuRefusDesColonnes({ motif: 'plusieurs paires de solde' })).toContain('plusieurs colonnes de solde')
  })
})

describe('une balance de très nombreuses lignes', () => {
  it('se lit sans lever : la largeur se mesure par une boucle, jamais en passant chaque ligne en argument', () => {
    // 300 000 lignes : `Math.max(...lignes.map())` dépasse la pile du moteur bien avant.
    const rows = Array.from({ length: 300_000 }, (_, i) => [String(401000 + (i % 1000)), 'Fournisseur', '10,00', ''])
    rows[7] = [...rows[7], 'colonne de plus']
    expect(() => lireBalance(rows)).not.toThrow()
  })
})

describe('controlerBalance', () => {
  it('confirme une balance équilibrée', () => {
    const r = controlerBalance(lireBalance(parseCsv(BALANCE_AVEC_ENTETE)).lignes)
    expect(r).toEqual({ totalDebit: 4650.5, totalCredit: 4650.5, ecart: 0, equilibree: true })
  })

  it("chiffre l'écart d'une balance amputée", () => {
    // Une balance qui ne boucle pas n'est pas une balance : c'est un fichier incomplet, et le
    // cabinet doit l'apprendre avant d'adosser une comptabilité dessus.
    const r = controlerBalance([
      { compte: '401000', libelle: '', debit: 0, credit: 1250 },
      { compte: '512000', libelle: '', debit: 900, credit: 0 },
    ])
    expect(r.ecart).toBe(-350)
    expect(r.equilibree).toBe(false)
  })

  // BAL-REPRISE-CENTIME (A), réponse du cabinet du 14/12/2026 : à écart NUL seulement, en centimes entiers (la règle de BAL-Q1).
  it('refuse un écart d’un centime, dans les deux sens, et le chiffre (BAL-REPRISE-CENTIME)', () => {
    const debitDePlus = controlerBalance([
      { compte: '401000', libelle: '', debit: 100.01, credit: 0 },
      { compte: '512000', libelle: '', debit: 0, credit: 100 },
    ])
    expect(debitDePlus).toEqual({ totalDebit: 100.01, totalCredit: 100, ecart: 0.01, equilibree: false })
    expect(controlerBalance([
      { compte: '401000', libelle: '', debit: 100, credit: 0 },
      { compte: '512000', libelle: '', debit: 0, credit: 100.01 },
    ])).toMatchObject({ ecart: -0.01, equilibree: false })
  })

  it('accepte un écart nul (BAL-REPRISE-CENTIME)', () => {
    expect(controlerBalance([
      { compte: '401000', libelle: '', debit: 100.01, credit: 0 },
      { compte: '512000', libelle: '', debit: 0, credit: 100.01 },
    ])).toEqual({ totalDebit: 100.01, totalCredit: 100.01, ecart: 0, equilibree: true })
  })

  it("n'annonce pas un écart né de l'addition de flottants, ni ne le prend pour équilibré quand il est réel", () => {
    // 0,1 + 0,2 ≠ 0,3 en binaire : sur une balance de plusieurs centaines de lignes, l'écart
    // affiché serait un artefact de représentation plutôt qu'un fait comptable.
    const lignes = Array.from({ length: 300 }, (_, i) => ({
      compte: '606100', libelle: '', debit: i % 2 === 0 ? 0.1 : 0.2, credit: i % 2 === 0 ? 0.2 : 0.1,
    }))
    expect(controlerBalance(lignes)).toMatchObject({ ecart: 0, equilibree: true })
    // 0,1 + 0,2 au débit contre 0,3 au crédit : égaux au centime, jamais un faux écart.
    expect(controlerBalance([
      { compte: '606100', libelle: '', debit: 0.1, credit: 0 },
      { compte: '606200', libelle: '', debit: 0.2, credit: 0 },
      { compte: '512000', libelle: '', debit: 0, credit: 0.3 },
    ])).toEqual({ totalDebit: 0.3, totalCredit: 0.3, ecart: 0, equilibree: true })
    // Et un vrai centime reste un centime, même noyé dans trois cents lignes de bruit.
    expect(controlerBalance([...lignes, { compte: '512000', libelle: '', debit: 0.01, credit: 0 }])).toMatchObject({ ecart: 0.01, equilibree: false })
  })

  it('rend des zéros sur une balance vide', () => {
    expect(controlerBalance([])).toEqual({ totalDebit: 0, totalCredit: 0, ecart: 0, equilibree: true })
  })
})

describe('classeDuCompte', () => {
  it('rend le premier chiffre du numéro', () => {
    expect(classeDuCompte('606100')).toBe(6)
    expect(classeDuCompte('706000')).toBe(7)
    expect(classeDuCompte(' 401000 ')).toBe(4)
  })

  it('refuse ce qui n\'est pas un numéro de compte', () => {
    expect(classeDuCompte('901000')).toBeNull()
    expect(classeDuCompte('40')).toBeNull()
    expect(classeDuCompte('TOTAUX')).toBeNull()
  })
})

// Filet du 01/01/2027 (filet2-G19) : la balance reprise est la porte d'entrée du premier dossier réel — elle devient ses
// à-nouveaux, une fois. Chaque cas ci-dessous a été joué sur le code d'aujourd'hui avant d'être épinglé.
describe('Filet du 01/01/2027 — la lecture et le contrôle d’une balance reprise', () => {
  it('refuse une balance sans en-tête à TROIS colonnes de montants (période puis solde), au lieu d’y lire la période (filet-balance#1)', () => {
    // Débit et crédit de la période, puis un solde signé. Lue par les deux colonnes les plus à gauche, la période passerait
    // pour le solde : le 512 à 5 000 au lieu de 15 000, le capital à zéro, et 95 000 = 95 000, « équilibrée ».
    const r = lireBalance(parseCsv([
      '512000;Banque;50 000,00;45 000,00;15 000,00',
      '101000;Capital;0,00;0,00;-10 000,00',
      '606100;Achats;45 000,00;0,00;45 000,00',
      '706000;Prestations;0,00;50 000,00;-50 000,00',
    ].join('\n')))
    expect(r.refus).toEqual({ motif: 'plus de deux colonnes de montants', colonnes: 3 })
    expect(r.colonnes).toBeNull()
    expect(r.lignes).toEqual([])
  })

  it('sans en-tête, garde le débit à gauche même quand la colonne du crédit est la plus remplie (filet-balance#2)', () => {
    // Les zéros du débit laissés vides : la colonne 2 ne porte qu'un montant, la colonne 3 en porte trois. Le tri par
    // densité les rend dans l'ordre [3, 2] ; la position, seule, dit débit puis crédit.
    const r = lireBalance(parseCsv([
      '401000;Fournisseurs;;1 250,00',
      '706000;Prestations;;500,00',
      '512000;Banque;1 750,00;0,00',
    ].join('\n')))
    expect(r.refus).toBeNull()
    expect(r.colonnes).toEqual({ compte: 0, libelle: 1, debit: 2, credit: 3 })
    expect(r.lignes).toEqual([
      { compte: '401000', libelle: 'Fournisseurs', debit: 0, credit: 1250 },
      { compte: '706000', libelle: 'Prestations', debit: 0, credit: 500 },
      { compte: '512000', libelle: 'Banque', debit: 1750, credit: 0 },
    ])
  })

  it('garde aussi débit et crédit dans leur ordre quand « - » tient lieu de zéro au débit (filet-balance#2)', () => {
    // Le cas du test « ne prend jamais une colonne de montants pour le libellé » : densités 2 et 4.
    const r = lireBalance(parseCsv([
      '401000;Fournisseurs;-;1250,00',
      '512000;;1250,00;0,00',
      '606100;;-;10,00',
      '706000;;10,00;0,00',
    ].join('\n')))
    expect(r.colonnes).toMatchObject({ debit: 2, credit: 3 })
    expect(r.lignes[0]).toMatchObject({ compte: '401000', debit: 0, credit: 1250 })
    expect(r.lignes[1]).toMatchObject({ compte: '512000', debit: 1250, credit: 0 })
  })

  it('arrondit chaque montant à ses centimes, jamais ne les tronque (filet-balance#3)', () => {
    // 4,35 × 100 vaut 434,99999999999994 en binaire : tronqué, une balance juste se dirait en écart d'un centime.
    expect(controlerBalance([
      { compte: '606100', libelle: '', debit: 4.35, credit: 0 },
      { compte: '401000', libelle: '', debit: 0, credit: 4 },
      { compte: '512000', libelle: '', debit: 0, credit: 0.35 },
    ])).toEqual({ totalDebit: 4.35, totalCredit: 4.35, ecart: 0, equilibree: true })
    // Et l'inverse : 0,29 × 100 = 28,999999999999996 et 0,28 × 100 = 28,000000000000004, un vrai centime d'écart que la
    // troncature effacerait.
    expect(controlerBalance([
      { compte: '606100', libelle: '', debit: 0.29, credit: 0 },
      { compte: '512000', libelle: '', debit: 0, credit: 0.28 },
    ])).toEqual({ totalDebit: 0.29, totalCredit: 0.28, ecart: 0.01, equilibree: false })
  })
})
