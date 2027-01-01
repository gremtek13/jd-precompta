// L'IMPORT D'UN RELEVÉ BANCAIRE PAR FICHIER (corrections du 31/10/2026, avant l'import réel de l'année 2025 d'un
// praticien) : le séparateur, l'encodage, les en-têtes Débit / Crédit / Solde, le montant interprété, les lignes de solde,
// le dédoublonnage par multiplicité, le recouvrement d'une période déjà importée. Les exports de banques sont des jeux
// FICTIFS, à la forme des exports réels (point-virgule, virgule décimale, JJ/MM/AAAA, préambules, windows-1252).
import { describe, expect, it } from 'vitest'
import {
  colonnesParEntete, detectColumnMapping, estUnSoldeCourant, libelleDeLigne, lignesDeDonnees, montantDeLigne, parseCsv,
  parseMontantBancaire, separateurDuCsv, type DetectionDesColonnes,
} from './csv'
import { decoderUtf8OuWindows1252 } from './decodageTexte'
import { formatMoney } from './format'
import {
  AUCUNE_DECISION, douteDeLaDerniereLigne, douteDuSens, interpreterReleve, operationsDuPdf, partagerParMultiplicite, phraseDesEcartees,
  phraseDesDatesAVenir, phraseDuControleSansLesDatesAVenir, phraseDesRecouvrements, recouvrements, refusDesLignesATrancher, refusDuReglage, signatureMouvement, type DecisionDeSolde,
  type ReglageDeLImport,
} from './importReleve'
import { aLaFormeDUnSolde, aLaFormeDUnTotal, controlerSolde, lignesATrancher, lignesATrancherSelonLeGenre, lignesDeSolde, natureDuLibelle, phraseDesSoldes } from './soldeReleve'
import { parseLignesFromPdf } from './relevePdf'

// Un fichier tel qu'une banque l'écrit en windows-1252 : chaque caractère sur un octet (é = 0xE9, € = 0x80).
function octetsWindows1252(texte: string): Uint8Array {
  return Uint8Array.from([...texte].map((c) => (c === '€' ? 0x80 : c.charCodeAt(0))))
}

// De l'octet au relevé interprété, par les fonctions mêmes de l'import.
function lire(octets: Uint8Array) {
  const { texte, encodage } = decoderUtf8OuWindows1252(octets)
  const rows = parseCsv(texte)
  const detection = detectColumnMapping(rows)
  const { donnees, retirees } = lignesDeDonnees(rows, detection.hasHeader, detection.ligneEnTete)
  return { encodage, rows, detection, retirees, releve: interpreterReleve(donnees, detection, AUCUNE_DECISION, retirees, '2099-12-31') }
}
const utf8 = (texte: string) => new TextEncoder().encode(texte)

describe('le signe moins typographique', () => {
  it('se lit comme un trait d’union', () => {
    expect(parseMontantBancaire('\u221212,50')).toBe(-12.5)
    expect(parseMontantBancaire('\u22121 234,56 €')).toBe(-1234.56)
  })
  it('et la devise écrite en lettres reste illisible : une cellule qui n’est pas un montant ne compte pas comme tel', () => {
    expect(parseMontantBancaire('1 234,56 EUR')).toBeNull()
    expect(parseMontantBancaire('12,50 USD')).toBeNull()
  })
})

describe('separateurDuCsv — le séparateur le plus régulier', () => {
  it('garde la virgule d’un fichier à virgules dont un libellé porte un point-virgule', () => {
    const texte = 'Date,Libelle,Montant\n2025-03-05,CB PHARMACIE; CENTRE,-12.50\n2025-03-06,VIR CPAM,120.00\n2025-03-07,PRLV ORANGE,-40.00\n'
    expect(separateurDuCsv(texte)).toBe(',')
    expect(parseCsv(texte)[1]).toEqual(['2025-03-05', 'CB PHARMACIE; CENTRE', '-12.50'])
  })
  it('prend le point-virgule d’un fichier français sans en-tête, aussi régulier que ses virgules décimales', () => {
    expect(separateurDuCsv('05/03/2025;CB PHARMACIE;-12,50\n06/03/2025;VIR CPAM;120,00\n')).toBe(';')
  })
  it('garde le point-virgule d’un relevé dont les lignes de solde sont plus courtes, malgré ses virgules régulières', () => {
    // Une virgule décimale par ligne est plus RÉGULIÈRE que des points-virgules dont le nombre varie : la régularité seule
    // aurait découpé ce relevé à la virgule.
    expect(separateurDuCsv('01/03/2025;1 000,00;;SOLDE\n05/03/2025;-12,50;Carte;CB PHARMACIE;;\n07/03/2025;120,00;Virement;VIR CPAM;;\n31/03/2025;1 107,50;;SOLDE\n')).toBe(';')
  })
  it('départage par la régularité un fichier sans dates (une balance)', () => {
    expect(separateurDuCsv('Compte;Libelle;Debit;Credit\n411000;Clients;1 200,00;\n512000;Banque;;3 400,50\n')).toBe(';')
    expect(separateurDuCsv('Compte,Libelle,Debit,Credit\n411000,Clients,1200.00,\n512000,"Banque; courant",,3400.50\n')).toBe(',')
  })
  it('garde le point-virgule d’une balance dont certaines lignes omettent la dernière colonne', () => {
    // Sans aucune ligne d'opération, la régularité seule choisissait la virgule décimale : aucun compte lu.
    const balance = 'Compte;Libellé;Débit;Crédit;Lettrage\n411000;Clients;1 200,00;;A\n512000;Banque;;3 400,50\n'
      + '606000;Achats;2 200,50;\n401000;Fournisseurs;;12,00;B\n'
    expect(separateurDuCsv(balance)).toBe(';')
    expect(parseCsv(balance)[1]).toEqual(['411000', 'Clients', '1 200,00', '', 'A'])
  })
  it('ne compte pas un séparateur entre guillemets', () => {
    expect(separateurDuCsv('a,"b;c",d\ne,"f;g",h\n')).toBe(',')
  })
  it('reconnaît la tabulation', () => {
    expect(parseCsv('05/03/2025\tCB PHARMACIE\t-12,50\n06/03/2025\tVIR CPAM\t120,00\n')[0]).toEqual(['05/03/2025', 'CB PHARMACIE', '-12,50'])
  })
  it('ne se laisse pas tromper par un préambule plus court', () => {
    const texte = 'Compte courant;0123456789\nDate;Libellé;Débit;Crédit\n02/01/2025;CB;45,20;\n03/01/2025;VIR;;120,00\n'
    expect(separateurDuCsv(texte)).toBe(';')
  })
})

describe('decoderUtf8OuWindows1252', () => {
  it('lit un export windows-1252 : le symbole euro et les accents', () => {
    const { texte, encodage } = decoderUtf8OuWindows1252(octetsWindows1252('Libellé;-12,50 €'))
    expect(encodage).toBe('windows-1252')
    expect(texte).toBe('Libellé;-12,50 €')
  })
  it('garde l’UTF-8, et retire sa marque d’ordre', () => {
    expect(decoderUtf8OuWindows1252(utf8('Libellé;-12,50 €'))).toEqual({ texte: 'Libellé;-12,50 €', encodage: 'utf-8' })
    expect(decoderUtf8OuWindows1252(Uint8Array.from([0xef, 0xbb, 0xbf, ...utf8('Date')])).texte).toBe('Date')
  })
})

describe('montantDeLigne — la seule interprétation d’un montant de relevé', () => {
  const signe = { format: 'signe', colMontant: 2, colDebit: 2, colCredit: 3 } as const
  const deux = { format: 'debit_credit', colMontant: 2, colDebit: 2, colCredit: 3 } as const
  it('en montant signé : le montant, ou pourquoi il ne se lit pas', () => {
    expect(montantDeLigne(['05/03/2025', 'X', '-12,50'], signe)).toEqual({ montant: -12.5 })
    expect(montantDeLigne(['05/03/2025', 'X', ''], signe)).toEqual({ ecart: 'absent' })
    expect(montantDeLigne(['05/03/2025', 'X'], signe)).toEqual({ ecart: 'absent' })
    expect(montantDeLigne(['05/03/2025', 'X', '#VALEUR!'], signe)).toEqual({ ecart: 'illisible' })
  })
  it('en Débit / Crédit : le débit sort, écrit en positif comme en négatif', () => {
    expect(montantDeLigne(['05/03/2025', 'X', '45,20', ''], deux)).toEqual({ montant: -45.2 })
    expect(montantDeLigne(['05/03/2025', 'X', '-45,20', ''], deux)).toEqual({ montant: -45.2 })
    expect(montantDeLigne(['05/03/2025', 'X', '', '120,00'], deux)).toEqual({ montant: 120 })
    // Une banque écrit parfois 0,00 dans la colonne qui ne sert pas.
    expect(montantDeLigne(['05/03/2025', 'X', '0,00', '120,00'], deux)).toEqual({ montant: 120 })
  })
  it('n’écrit jamais zéro à la place d’un montant illisible ou absent', () => {
    expect(montantDeLigne(['05/03/2025', 'X', '1 234,56 EUR', ''], deux)).toEqual({ ecart: 'illisible' })
    expect(montantDeLigne(['05/03/2025', 'X', '', 'N/A'], deux)).toEqual({ ecart: 'illisible' })
    expect(montantDeLigne(['05/03/2025', 'X', '', ''], deux)).toEqual({ ecart: 'absent' })
    expect(montantDeLigne(['05/03/2025', 'X'], deux)).toEqual({ ecart: 'absent' })
  })
  it('refuse de deviner le sens : deux montants, ou un crédit négatif', () => {
    expect(montantDeLigne(['05/03/2025', 'X', '45,20', '120,00'], deux)).toEqual({ ecart: 'ambigu' })
    expect(montantDeLigne(['05/03/2025', 'X', '', '-120,00'], deux)).toEqual({ ecart: 'ambigu' })
  })
})

describe('colonnesParEntete', () => {
  it('reconnaît les variantes des banques : euros, EUR, €, accents, « opération »', () => {
    expect(colonnesParEntete([['Date', 'Libellé', 'Débit euros', 'Crédit euros']])).toMatchObject({ ligne: 0, date: 0, debit: 2, credit: 3 })
    expect(colonnesParEntete([['Date opération', 'Débit (EUR)', 'CREDIT (€)', 'Solde en euros']])).toMatchObject({ date: 0, debit: 1, credit: 2, solde: 3 })
    expect(colonnesParEntete([['Date de l\'opération', 'Libellé', 'Montant de l\'opération', 'Devise']])).toMatchObject({ date: 0, montant: 2 })
    expect(colonnesParEntete([['Date', 'Date de valeur', 'Montant(EUROS)']])).toMatchObject({ date: 0, dateValeur: 1, montant: 2 })
  })
  it('reconnaît « Date opé. » et « Date opé »', () => {
    expect(colonnesParEntete([['Date opé.', 'Libellé', 'Montant']])).toMatchObject({ date: 0, montant: 2 })
    expect(colonnesParEntete([['Date opé', 'Libellé', 'Débit', 'Crédit']])).toMatchObject({ date: 0, debit: 2, credit: 3 })
  })
  it('trouve l’en-tête après un préambule', () => {
    expect(colonnesParEntete([['Compte courant', '0123456789'], ['Période du 01/03/2025 au 31/03/2025'], ['Date', 'Libellé', 'Montant']]))
      .toMatchObject({ ligne: 2, date: 0, montant: 2 })
  })
  it('ne prend pas pour un en-tête une ligne sans colonne de montants, ni une opération', () => {
    expect(colonnesParEntete([['Date', 'Solde (EUR)']])).toBeNull()
    expect(colonnesParEntete([['05/03/2025', 'CB PHARMACIE', '-12,50']])).toBeNull()
    // Un libellé qui contient « débit » n'est pas l'en-tête d'une colonne.
    expect(colonnesParEntete([['Date', 'Libellé', 'Montant débité']])).toBeNull()
  })
})

describe('estUnSoldeCourant — un calcul, pas une supposition', () => {
  const montant = (r: string[]) => parseMontantBancaire(r[1])
  it('reconnaît un solde courant, du plus ancien au plus récent ou l’inverse', () => {
    const croissant = [['02/01', '-45,20', '1 954,80'], ['03/01', '120,00', '2 074,80'], ['06/01', '-89,00', '1 985,80']]
    expect(estUnSoldeCourant(croissant, 2, montant)).toBe(true)
    expect(estUnSoldeCourant([...croissant].reverse(), 2, montant)).toBe(true)
  })
  it('ne voit pas un solde dans une colonne qui n’en suit pas l’arithmétique, ni sur deux lignes', () => {
    expect(estUnSoldeCourant([['a', '-45,20', '10,00'], ['b', '120,00', '20,00'], ['c', '-89,00', '30,00']], 2, montant)).toBe(false)
    expect(estUnSoldeCourant([['a', '-45,20', '1 954,80'], ['b', '120,00', '2 074,80']], 2, montant)).toBe(false)
  })
})

// Les exports des banques françaises, en jeux fictifs : la détection, puis ce que l'import lirait.
describe('les exports des banques (fictifs)', () => {
  const montants = (r: ReturnType<typeof lire>) => r.releve.operations.map((o) => [o.libelle, o.montant])

  it('CIC / Crédit Mutuel : Débit négatif, Crédit, et une colonne Solde qui n’est jamais un montant', () => {
    const r = lire(utf8([
      'Date;Date de valeur;Débit;Crédit;Libellé;Solde',
      '02/01/2025;02/01/2025;-45,20;;CB PHARMACIE DU CENTRE;1 954,80',
      '03/01/2025;03/01/2025;;120,00;VIR CPAM DES YVELINES;2 074,80',
    ].join('\r\n')))
    expect(r.detection).toMatchObject({ format: 'debit_credit', colDate: 0, colDebit: 2, colCredit: 3, colSolde: 5, colLibelle: 4, hasHeader: true })
    expect(montants(r)).toEqual([['CB PHARMACIE DU CENTRE', -45.2], ['VIR CPAM DES YVELINES', 120]])
  })

  it('Crédit Agricole : préambule, « Débit euros » positif, windows-1252 et le symbole euro', () => {
    const r = lire(octetsWindows1252([
      'Téléchargement du 01/04/2025;',
      'Compte de dépôt n° 12345678901;',
      'Date;Libellé;Débit euros;Crédit euros;',
      '02/01/2025;CB PHARMACIE DE LA GARE;45,20 €;;',
      '06/01/2025;PRLV ORANGE;89,00 €;;',
      '07/01/2025;VIR CPAM DES BOUCHES-DU-RHÔNE;;120,00 €;',
    ].join('\r\n')))
    expect(r.encodage).toBe('windows-1252')
    expect(r.detection).toMatchObject({ format: 'debit_credit', colDebit: 2, colCredit: 3, colSolde: null, doute: null })
    expect(montants(r)).toEqual([['CB PHARMACIE DE LA GARE', -45.2], ['PRLV ORANGE', -89], ['VIR CPAM DES BOUCHES-DU-RHÔNE', 120]])
    // Le préambule et l'en-tête précèdent les données : ni lus comme des opérations, ni comptés « date illisible ».
    expect(r.detection.ligneEnTete).toBe(2)
    expect(r.retirees).toHaveLength(3)
    expect(r.releve.ecartees).toEqual([])
  })

  it('Société Générale : préambule, « Montant de l’opération » signé, la colonne Devise ignorée', () => {
    const r = lire(utf8([
      '="0123456789";Compte courant;',
      'Date de l\'opération;Libellé;Détail de l\'écriture;Montant de l\'opération;Devise',
      '05/03/2025;CARTE X1234;CARTE X1234 04/03 PHARMACIE;-12,50;EUR',
      '07/03/2025;VIR RECU;VIR RECU DE CPAM;120,00;EUR',
    ].join('\n')))
    expect(r.detection).toMatchObject({ format: 'signe', colMontant: 3, colDate: 0 })
    expect(r.releve.operations.map((o) => o.montant)).toEqual([-12.5, 120])
  })

  it('BNP Paribas : « Date opération » et « Montant opération »', () => {
    const r = lire(utf8([
      'Date opération;Libellé court;Type opération;Libellé opération;Montant opération',
      '05/03/2025;CB PHARMACIE;CARTE;FACTURE CARTE DU 04/03 PHARMACIE;-12,50',
      '07/03/2025;VIR CPAM;VIREMENT;VIR SEPA RECU CPAM;120,00',
    ].join('\n')))
    expect(r.detection).toMatchObject({ format: 'signe', colMontant: 4, colDate: 0 })
    expect(r.releve.operations.map((o) => o.montant)).toEqual([-12.5, 120])
  })

  it('La Banque Postale : un préambule qui porte un solde, puis « Montant(EUROS) »', () => {
    const r = lire(utf8([
      'Numéro Compte;0123456X020',
      'Type;CCP',
      'Date;Solde (EUR)',
      '31/03/2025;1 020,00',
      '',
      'Date;Libellé;Montant(EUROS)',
      '05/03/2025;ACHAT CB PHARMACIE;-12,50',
      '07/03/2025;VIREMENT DE CPAM;120,00',
    ].join('\n')))
    expect(r.detection).toMatchObject({ format: 'signe', colMontant: 2, colDate: 0 })
    expect(r.releve.operations.map((o) => o.montant)).toEqual([-12.5, 120])
  })

  it('Caisse d’Épargne : « Numéro d’opération » numérique, Débit négatif', () => {
    const r = lire(utf8([
      'Date;Numéro d\'opération;Libellé;Débit;Crédit;Détail;',
      '05/03/2025;1234567;CB PHARMACIE;-12,50;;CB PHARMACIE 04/03;',
      '07/03/2025;1234568;VIR CPAM;;120,00;VIR SEPA CPAM;',
    ].join('\n')))
    // La colonne que l'en-tête nomme « Libellé » l'emporte sur la plus dense (28/11/2026, `importReleveBanques.test.ts`) : le
    // « Détail », souvent vide, ou le numéro d'opération, plus long, n'est plus pris pour le libellé.
    expect(r.detection).toMatchObject({ format: 'debit_credit', colDebit: 3, colCredit: 4, colLibelle: 2 })
    expect(r.releve.operations.map((o) => o.montant)).toEqual([-12.5, 120])
  })

  it('LCL : sans en-tête, montant signé, lignes de solde plus courtes', () => {
    const r = lire(utf8([
      '01/03/2025;1 000,00;;SOLDE',
      '05/03/2025;-12,50;Carte;CB PHARMACIE;;',
      '07/03/2025;120,00;Virement;VIR CPAM;;',
      '31/03/2025;1 107,50;;SOLDE',
    ].join('\n')))
    expect(r.detection).toMatchObject({ format: 'signe', colMontant: 1, hasHeader: false })
    expect(r.releve.operations.map((o) => o.montant)).toEqual([-12.5, 120])
    expect(r.releve.soldes).toEqual([{ date: '2025-03-01', montant: 1000 }, { date: '2025-03-31', montant: 1107.5 }])
  })

  it('un débit qui omet la cellule vide du crédit s’importe, même quand les crédits sont les plus nombreux (12/12/2026)', () => {
    const r = lire(utf8([
      'Date;Libellé;Débit;Crédit',
      '05/01/2026;CB PHARMACIE;12,50',
      '06/01/2026;VIR PATIENT A;;45,00',
      '07/01/2026;VIR PATIENT B;;50,00',
      '08/01/2026;VIR PATIENT C;;60,00',
    ].join('\n')))
    expect(r.releve.operations.map((o) => [o.libelle, o.montant])).toEqual([
      ['CB PHARMACIE', -12.5], ['VIR PATIENT A', 45], ['VIR PATIENT B', 50], ['VIR PATIENT C', 60],
    ])
    expect(r.releve.soldes).toEqual([])
  })

  it('une ligne « SOLDE EN VOTRE FAVEUR » en Débit / Crédit est un solde, jamais un crédit', () => {
    const r = lire(utf8([
      'Date;Libellé;Débit;Crédit',
      '01/01/2025;SOLDE ANTERIEUR;;1 000,00',
      '05/01/2025;CB PHARMACIE;12,50;',
      '31/01/2025;SOLDE EN VOTRE FAVEUR AU 31/01/2025;;987,50',
    ].join('\n')))
    expect(r.releve.operations.map((o) => o.libelle)).toEqual(['CB PHARMACIE'])
    expect(r.releve.soldesNommes.map((l) => l.libelle)).toEqual(['SOLDE ANTERIEUR', 'SOLDE EN VOTRE FAVEUR AU 31/01/2025'])
  })

  it('sans en-tête, deux colonnes exclusives dont une négative : un Débit / Crédit, sans doute', () => {
    const r = lire(utf8('05/03/2025;CB PHARMACIE;-12,50;\n06/03/2025;PRLV ORANGE;-40,00;\n07/03/2025;VIR CPAM;;120,00\n'))
    expect(r.detection).toMatchObject({ format: 'debit_credit', colDebit: 2, colCredit: 3, doute: null })
  })

  it('sans en-tête, deux colonnes exclusives toutes deux positives : la première est le débit, et la détection le DIT', () => {
    const r = lire(utf8('05/03/2025;CB PHARMACIE;12,50;\n06/03/2025;PRLV ORANGE;40,00;\n07/03/2025;VIR CPAM;;120,00\n'))
    expect(r.detection).toMatchObject({ format: 'debit_credit', colDebit: 2, colCredit: 3 })
    expect(r.detection.doute).toMatch(/la colonne 3 est prise pour le débit, la colonne 4 pour le crédit/)
  })

  it('sans en-tête, un solde courant placé AVANT le montant n’est pas pris pour le montant', () => {
    const r = lire(utf8([
      '02/01/2025;CB PHARMACIE;1 954,80;-45,20',
      '03/01/2025;VIR CPAM;2 074,80;120,00',
      '06/01/2025;PRLV ORANGE;1 985,80;-89,00',
    ].join('\n')))
    expect(r.detection).toMatchObject({ format: 'signe', colMontant: 3, colSolde: 2 })
    expect(r.releve.operations.map((o) => o.montant)).toEqual([-45.2, 120, -89])
  })

  it('une ligne d’en-tête en débit / crédit dont la première opération est un crédit reste lue', () => {
    // La première ligne a sa colonne Débit vide : lue en montant signé, elle passait pour un en-tête, et l'opération
    // disparaissait sans être comptée.
    const rows = parseCsv('07/01/2025;VIR CPAM;;120,00\n05/03/2025;CB PHARMACIE;-12,50;\n06/03/2025;PRLV ORANGE;-40,00;\n')
    expect(detectColumnMapping(rows).hasHeader).toBe(false)
  })
})

describe('libelleDeLigne — les autres colonnes de montants', () => {
  it('ne recopie ni le débit, ni le crédit, ni le solde courant dans un libellé reconstitué', () => {
    const mapping = { colDate: 0, colMontant: 2, colLibelle: 4, hasHeader: true, autresMontants: [2, 3, 5] }
    expect(libelleDeLigne(['02/01/2025', '02/01/2025', '-45,20', '', '', '1 954,80', 'Carte'], mapping)).toBe('02/01/2025 Carte')
  })
  it('sans autres colonnes déclarées, rien ne change', () => {
    expect(libelleDeLigne(['02/01/2025', '-45,20', '', 'X'], { colDate: 0, colMontant: 1, colLibelle: 2, hasHeader: true })).toBe('X')
  })
})

describe('les lignes de solde — la forme d’un solde', () => {
  it('reconnaît ce qu’écrivent les banques', () => {
    for (const t of ['SOLDE CREDITEUR AU 28/02/2025', 'Nouveau solde', 'Solde précédent', 'SOLDE EN FIN DE PERIODE',
      'Ancien solde au 31 mars 2025', 'Solde au 31/03/2025 compte n° 12345', 'SOLDE', 'Solde (EUR)', 'SOLDE DEBITEUR AU 31.03.25',
      'SOLDE A REPORTER', 'SOLDE INTERMEDIAIRE A REPORTER', 'SOLDE EN VOTRE FAVEUR AU 31/01/2025', 'SOLDE ANTERIEUR',
      'Solde à ce jour', 'Solde après opération', 'Solde valeur', 'Solde total', 'Solde veille', 'SOLDE AU 31 JANV 2025',
      'SOLDE AU 30 SEPT. 2025 CR', 'Solde au 31/03/2025 compte 02871 073921S', 'SOLDE AU 31/03/2025 1 060,00 Page 1/3',
      'SOLDE DEBITEUR DB', 'Solde au 28 fevr 2025']) {
      expect(natureDuLibelle(t), t).toBe('solde')
      expect(aLaFormeDUnSolde(t), t).toBe(true)
    }
  })
  it('met « à trancher » une ligne qui dit « solde » sans en avoir la forme, et opération celle qui ne le dit pas', () => {
    for (const t of ['VIR M DUPONT SOLDE NOTE HONORAIRES', 'LES SOLDES DU PORT', 'PRLV SOLDE CARTE', 'VIR SOLDE', 'SOLDE DU COMPTE CLOS']) {
      expect(natureDuLibelle(t), t).toBe('a trancher')
    }
    for (const t of ['CB SOLDERIE', 'CB PHARMACIE', 'VIR CPAM 0325']) expect(natureDuLibelle(t), t).toBe('operation')
  })
  it('lignesDeSolde ne retient que les deux vrais soldes', () => {
    const rows = [
      ['01/03/2025', 'SOLDE CREDITEUR AU 28/02/2025', '1 000,00'],
      ['05/03/2025', 'VIR M DUPONT SOLDE NOTE HONORAIRES', '60,00'],
      ['31/03/2025', 'SOLDE CREDITEUR AU 31/03/2025', '1 060,00'],
    ]
    expect(lignesDeSolde(rows, { colDate: 0, colLibelle: 1, colMontant: 2, hasHeader: false }).map((l) => l.index)).toEqual([0, 2])
  })
  it('le chemin PDF coche « solde » d’office une ligne à trancher, et la signale', () => {
    // Une vraie ligne de solde que la liste ne connaît pas ne doit jamais entrer comme un mouvement : cochée, signalée,
    // l'opérateur la décoche si c'est une recette.
    const lignes = ['SOLDE AU 01/03/2025 1 000,00', '05/03/2025 VIR M DUPONT SOLDE NOTE HONORAIRES 60,00', 'SOLDE AU 31/03/2025 1 060,00',
      '10/03/2025 PRLV SEPA ORANGE -40,00']
      .map((texte) => ({ texte, xFin: 0 }))
    expect(parseLignesFromPdf(lignes, 'signe', 'tous').map((l) => [l.estSolde, l.soldeATrancher])).toEqual([
      [true, false], [true, true], [true, false], [false, false],
    ])
    expect(parseLignesFromPdf(lignes).map((l) => l.montant)).toEqual([-40])
  })
  it('le chemin PDF reconnaît la ligne de solde recollée avec la pagination', () => {
    const lignes = [{ texte: 'Page 1/3 SOLDE INTERMEDIAIRE A REPORTER 31/01/2025 1 087,50', xFin: 0 }]
    expect(parseLignesFromPdf(lignes, 'signe', 'tous').map((l) => [l.estSolde, l.soldeATrancher])).toEqual([[true, false]])
  })
  it('lignesATrancher : ni les soldes, ni les opérations', () => {
    const rows = [
      ['01/03/2025', 'SOLDE CREDITEUR AU 28/02/2025', '1 000,00'],
      ['05/03/2025', 'VIR M DUPONT SOLDE NOTE HONORAIRES', '60,00'],
      ['06/03/2025', 'CB PHARMACIE', '-12,50'],
    ]
    expect(lignesATrancher(rows, { colDate: 0, colLibelle: 1, colMontant: 2, hasHeader: false })).toEqual([1])
  })
  it('dit un relevé qui n’a pas exactement deux soldes', () => {
    expect(phraseDesSoldes(2)).toBeNull()
    expect(phraseDesSoldes(0)).toMatch(/Aucune ligne de solde reconnue/)
    expect(phraseDesSoldes(1)).toMatch(/^1 ligne de solde reconnue, alors qu’il en faut exactement deux/)
    expect(phraseDesSoldes(1)).toMatch(/Cette ligne ne s’importe pas\.$/)
    expect(phraseDesSoldes(3)).toMatch(/Ces lignes ne s’importent pas\.$/)
    expect(phraseDesSoldes(3)).toMatch(/^3 lignes de solde reconnues/)
  })
})

describe('interpreterReleve', () => {
  const reglage = (o: Partial<ReglageDeLImport> = {}): ReglageDeLImport => ({
    colDate: 0, colLibelle: 1, hasHeader: true, format: 'debit_credit', colMontant: 2, colDebit: 2, colCredit: 3, colSolde: null, ...o,
  })
  it('écarte et compte chaque ligne dont un champ ne se lit pas, avec sa raison', () => {
    const r = interpreterReleve([
      ['05/03/2025', 'PRLV LOYER', '1 234,56 EUR', ''],
      ['31/02/2025', 'DATE FAUSSE', '10,00', ''],
      ['06/03/2025', 'COMMENTAIRE', '', ''],
      ['07/03/2025', 'FRAIS OFFERTS', '0,00', ''],
      ['08/03/2025', 'DEUX MONTANTS', '10,00', '20,00'],
      ['09/03/2025', 'VIR CPAM', '', '120,00'],
    ], reglage(), AUCUNE_DECISION, [], '2099-12-31')
    expect(r.operations.map((o) => o.montant)).toEqual([120])
    expect(r.ecartees).toEqual([
      { raison: 'date illisible', nombre: 1 }, { raison: 'sans montant', nombre: 1 }, { raison: 'montant illisible', nombre: 1 },
      { raison: 'débit et crédit à la fois', nombre: 1 }, { raison: 'montant nul', nombre: 1 },
    ])
    expect(phraseDesEcartees(r.ecartees)).toBe('5 ignorées (1 date illisible, 1 sans montant, 1 montant illisible, 1 débit et crédit à la fois, 1 montant nul)')
    expect(phraseDesEcartees([])).toBeNull()
  })
  it('garde un solde à zéro, refuse une opération à zéro', () => {
    const r = interpreterReleve([
      ['01/03/2025', 'SOLDE AU 28/02/2025', '', '0,00'],
      ['05/03/2025', 'VIR CPAM', '', '120,00'],
      ['06/03/2025', 'RIEN', '0,00', ''],
      ['31/03/2025', 'SOLDE AU 31/03/2025', '', '120,00'],
    ], reglage(), AUCUNE_DECISION, [], '2099-12-31')
    expect(r.soldes).toEqual([{ date: '2025-03-01', montant: 0 }, { date: '2025-03-31', montant: 120 }])
    expect(r.operations).toHaveLength(1)
  })
  it('ne fait jamais entrer le solde courant dans le libellé reconstitué', () => {
    const r = interpreterReleve([['05/03/2025', '', '-12,50', '', '1 954,80']], reglage({ colSolde: 4 }), AUCUNE_DECISION, [], '2099-12-31')
    expect(r.operations[0].libelle).toBe('Mouvement bancaire')
    expect(r.operations[0].brut).toBe('05/03/2025 |  | -12,50 |  | 1 954,80')
  })
  // Une vraie ligne de solde en Débit / Crédit que la liste ne connaîtrait pas, et une recette qui dit « solde » : ni
  // l'une ni l'autre ne s'importe sans que le cabinet ait tranché, et les deux sont NOMMÉES.
  const AVEC_A_TRANCHER = [
    ['01/01/2025', 'SOLDE COMPTE JOINT AU 31/12/2024', '', '1 000,00'],
    ['05/01/2025', 'VIR M DUPONT SOLDE NOTE HONORAIRES', '', '60,00'],
    ['06/01/2025', 'CB PHARMACIE', '12,50', ''],
    ['31/01/2025', 'SOLDE EN VOTRE FAVEUR AU 31/01/2025', '', '1 047,50'],
  ]
  it('retient une ligne à trancher, la nomme, et refuse l’import tant qu’elle ne l’est pas', () => {
    const r = interpreterReleve(AVEC_A_TRANCHER, reglage(), AUCUNE_DECISION, [], '2099-12-31')
    expect(r.aTrancher.map((l) => [l.libelle, l.montant, l.decision])).toEqual([
      ['SOLDE COMPTE JOINT AU 31/12/2024', 1000, null], ['VIR M DUPONT SOLDE NOTE HONORAIRES', 60, null],
    ])
    expect(r.operations.map((o) => o.libelle)).toEqual(['CB PHARMACIE'])
    expect(r.soldesNommes.map((l) => [l.date, l.libelle, l.montant])).toEqual([['2025-01-31', 'SOLDE EN VOTRE FAVEUR AU 31/01/2025', 1047.5]])
    expect(r.lignes.map((l) => l.nature)).toEqual(['a trancher', 'a trancher', 'operation', 'solde'])
    expect(refusDesLignesATrancher(r.aTrancher)).toMatch(/^2 lignes disent « solde » sans en avoir la forme/)
  })
  it('suit la décision du cabinet, ligne par ligne', () => {
    const decisions = new Map<readonly string[], DecisionDeSolde>([[AVEC_A_TRANCHER[0], 'solde'], [AVEC_A_TRANCHER[1], 'operation']])
    const r = interpreterReleve(AVEC_A_TRANCHER, reglage(), decisions, [], '2099-12-31')
    expect(r.operations.map((o) => [o.libelle, o.montant])).toEqual([['VIR M DUPONT SOLDE NOTE HONORAIRES', 60], ['CB PHARMACIE', -12.5]])
    expect(r.soldes).toEqual([{ date: '2025-01-01', montant: 1000 }, { date: '2025-01-31', montant: 1047.5 }])
    expect(r.aTrancher.map((l) => l.decision)).toEqual(['solde', 'operation'])
    expect(refusDesLignesATrancher(r.aTrancher)).toBeNull()
    // Une seule tranchée : il en reste une, et le refus le dit au singulier.
    const partiel = interpreterReleve(AVEC_A_TRANCHER, reglage(), new Map([[AVEC_A_TRANCHER[0], 'solde' as const]]), [], '2099-12-31')
    expect(refusDesLignesATrancher(partiel.aTrancher)).toMatch(/^Une ligne dit « solde »/)
  })
})

// IMPORT-TOTAL-Q1 (A), réponse du cabinet du 12/12/2026 : une ligne datée qui a la forme d'un total devient « à trancher »,
// avec trois choix ; « TOTAL ENERGIES » reste une opération, sans clic.
describe('une ligne qui a la forme d’un total (IMPORT-TOTAL-Q1)', () => {
  const signe = (o: Partial<ReglageDeLImport> = {}): ReglageDeLImport => ({
    colDate: 0, colLibelle: 1, hasHeader: true, format: 'signe', colMontant: 2, colDebit: 2, colCredit: 3, colSolde: null, ...o,
  })
  it('reconnaît la forme d’un total, jamais une dépense chez TotalEnergies', () => {
    for (const t of ['Total des opérations', 'TOTAL DES MOUVEMENTS DU MOIS', 'Totaux débits crédits', 'TOTAL CARTE DU MOIS DE MARS', 'Total général',
      'Total débit/crédit', '31/03/2025 TOTAL DES OPERATIONS'])
      expect(aLaFormeDUnTotal(t), t).toBe(true)
    for (const t of ['CB TOTAL ENERGIES', 'TOTAL ENERGIES', 'PRLV TOTALENERGIES', 'VIR SARL TOTAL MEDICAL', 'Mouvements du mois', 'CB PHARMACIE'])
      expect(aLaFormeDUnTotal(t), t).toBe(false)
  })
  // Le mot « total » où qu'il soit, tant que tous les autres mots sont ceux d'un total : le côté prudent. « CB TOTAL » demande un
  // clic de trop, mais « Sous-total des opérations » ne s'importe pas comme un mouvement.
  it('prend pour un total le libellé fait des seuls mots d’un total, où que soit le mot', () => {
    for (const t of ['CB TOTAL', 'OPERATIONS TOTAL', 'Mouvements totaux'])
      expect(aLaFormeDUnTotal(t), t).toBe(true)
  })
  const RELEVE = [
    ['01/03/2025', 'SOLDE CREDITEUR AU 28/02/2025', '1 000,00'],
    ['10/03/2025', 'PRLV SEPA ORANGE', '-40,00'],
    ['12/03/2025', 'CB TOTAL ENERGIES', '-60,00'],
    ['31/03/2025', 'Total des opérations', '-100,00'],
    ['31/03/2025', 'SOLDE CREDITEUR AU 31/03/2025', '900,00'],
  ]
  it('la range « à trancher » sous son genre, et l’import attend', () => {
    expect(lignesATrancherSelonLeGenre(RELEVE, { colDate: 0, colLibelle: 1, colMontant: 2, hasHeader: false })).toEqual([{ index: 3, genre: 'total' }])
    const r = interpreterReleve(RELEVE, signe(), AUCUNE_DECISION, [], '2025-12-31')
    expect(r.aTrancher.map((l) => [l.libelle, l.montant, l.genre, l.decision])).toEqual([['Total des opérations', -100, 'total', null]])
    expect(r.operations.map((o) => [o.libelle, o.montant])).toEqual([['PRLV SEPA ORANGE', -40], ['CB TOTAL ENERGIES', -60]])
    expect(refusDesLignesATrancher(r.aTrancher)).toBe('Une ligne a la forme d’un total : dites pour chacune si c’est un mouvement, un '
      + 'solde, ou une ligne à ignorer avant d’importer. Prise pour un mouvement, la somme des opérations entrerait une seconde fois au relevé.')
  })
  it('« ignorer » l’écarte et la compte, sans toucher au contrôle ; « opération » l’importe ; « solde » la retient pour le contrôle', () => {
    const ignoree = interpreterReleve(RELEVE, signe(), new Map([[RELEVE[3], 'ignorer' as const]]), [], '2025-12-31')
    expect(refusDesLignesATrancher(ignoree.aTrancher)).toBeNull()
    expect(ignoree.operations.map((o) => o.montant)).toEqual([-40, -60])
    expect(ignoree.ecartees).toEqual([{ raison: 'ignorée à la main', nombre: 1 }])
    expect(ignoree.soldes).toEqual([{ date: '2025-03-01', montant: 1000 }, { date: '2025-03-31', montant: 900 }])
    expect(phraseDesEcartees(ignoree.ecartees)).toBe('1 ignorée (1 ignorée à la main)')
    const operation = interpreterReleve(RELEVE, signe(), new Map([[RELEVE[3], 'operation' as const]]), [], '2025-12-31')
    expect(operation.operations.map((o) => o.montant)).toEqual([-40, -60, -100])
    expect(operation.ecartees).toEqual([])
    const solde = interpreterReleve(RELEVE, signe(), new Map([[RELEVE[3], 'solde' as const]]), [], '2025-12-31')
    expect(solde.soldes).toHaveLength(3)
  })
  it('dit les deux genres dans le même refus', () => {
    const rows = [...RELEVE, ['15/03/2025', 'VIR M DUPONT SOLDE NOTE HONORAIRES', '60,00']]
    const r = interpreterReleve(rows, signe(), AUCUNE_DECISION, [], '2025-12-31')
    expect(r.aTrancher.map((l) => l.genre)).toEqual(['total', 'solde'])
    expect(refusDesLignesATrancher(r.aTrancher)).toMatch(/^Une ligne dit « solde » sans en avoir la forme : .* Une ligne a la forme d’un total : /)
  })
})

// IMPORT-FUTUR-Q1 (A), réponse du cabinet du 12/12/2026 : une opération datée après aujourd'hui s'écarte et se compte.
describe('une opération datée à venir (IMPORT-FUTUR-Q1)', () => {
  const signe = (o: Partial<ReglageDeLImport> = {}): ReglageDeLImport => ({
    colDate: 0, colLibelle: 1, hasHeader: true, format: 'signe', colMontant: 2, colDebit: 2, colCredit: 3, colSolde: null, ...o,
  })
  const RELEVE = [
    ['01/12/2026', 'SOLDE AU 30/11/2026', '500,00'],
    ['14/12/2026', 'CB PHARMACIE', '-12,50'],
    ['15/12/2026', 'PRLV EN ATTENTE', '-30,00'],
    ['01/01/69', 'VIR CPAM', '120,00'],
    ['31/12/2026', 'SOLDE AU 31/12/2026', '457,50'],
  ]
  it('importe le jour même, écarte le lendemain et « 01/01/69 » lu 2069, garde le solde de fin de mois à venir', () => {
    const r = interpreterReleve(RELEVE, signe(), AUCUNE_DECISION, [], '2026-12-14')
    expect(r.operations.map((o) => [o.date, o.montant])).toEqual([['2026-12-14', -12.5]])
    expect(r.ecartees).toEqual([{ raison: 'date à venir', nombre: 2 }])
    expect(r.soldes).toEqual([{ date: '2026-12-01', montant: 500 }, { date: '2026-12-31', montant: 457.5 }])
    expect(phraseDesEcartees(r.ecartees)).toBe('2 ignorées (2 date à venir)')
    expect(phraseDesDatesAVenir(r, '2026-12-14')).toBe('2 opérations datées après aujourd’hui (14/12/2026) : elles ne '
      + 's’importent pas. Une opération en attente de la banque reviendra à l’import suivant, sa date passée ; une date mal lue '
      + '(« 01/01/69 » lu 2069) se corrige dans le fichier.')
    // Le lendemain, l'opération en attente entre.
    expect(interpreterReleve(RELEVE, signe(), AUCUNE_DECISION, [], '2026-12-15').operations.map((o) => o.date)).toEqual(['2026-12-14', '2026-12-15'])
  })
  it('une seule : au singulier ; aucune : rien à dire', () => {
    const une = { date: '2026-12-15', libelle: 'PRLV', montant: -30 }
    expect(phraseDesDatesAVenir({ operationsAVenir: [une] }, '2026-12-14')).toMatch(/^1 opération datée après aujourd’hui \(14\/12\/2026\) : elle ne s’importe pas\./)
    expect(phraseDesDatesAVenir({ operationsAVenir: [] }, '2026-12-14')).toBeNull()
  })
  // Le contrôle de solde se fait sans elles, côté fermé : jamais « cohérent » pour une opération qui n'est pas au relevé.
  describe('le contrôle de solde d’un fichier dont une opération est datée à venir', () => {
    const fichier = (cloture: string) => [
      ['01/12/2026', 'SOLDE AU 30/11/2026', '500,00'],
      ['10/12/2026', 'CB PHARMACIE', '-12,50'],
      ['16/12/2026', 'PRLV EN ATTENTE', '-30,00'],
      ['14/12/2026', 'SOLDE AU 14/12/2026', cloture],
    ]
    it('le solde de clôture la compte : le contrôle, sans elle, ne boucle pas, et la phrase le dit avec son remède', () => {
      const r = interpreterReleve(fichier('457,50'), signe(), AUCUNE_DECISION, [], '2026-12-14')
      expect(r.operations.map((o) => o.montant)).toEqual([-12.5])
      expect(r.operationsAVenir).toEqual([{ date: '2026-12-16', libelle: 'PRLV EN ATTENTE', montant: -30 }])
      expect(controlerSolde(r.soldesDuControle, r.operations)).toMatchObject({ coherent: false, ecart: 30 })
      expect(phraseDuControleSansLesDatesAVenir(r)).toBe('Le solde de clôture du fichier compte déjà l’opération datée après '
        + `aujourd’hui (le 16/12/2026, « PRLV EN ATTENTE », ${formatMoney(-30)}) : sans elle, le relevé ne boucle pas, et son contrôle `
        + 'sera gardé « ne boucle pas » — jamais « cohérent » pour une opération qui n’est pas au relevé. L’import n’est pas refusé. '
        + 'Une fois sa date passée, réimportez ce fichier sous le même nom : elle seule s’importera, et son contrôle, refait, '
        + 'remplacera celui-ci.')
      // Sa date passée, le même fichier boucle, et rien n'est plus à dire.
      const lendemain = interpreterReleve(fichier('457,50'), signe(), AUCUNE_DECISION, [], '2026-12-16')
      expect(controlerSolde(lendemain.soldesDuControle, lendemain.operations)?.coherent).toBe(true)
      expect(phraseDuControleSansLesDatesAVenir(lendemain)).toBeNull()
    })
    it('le solde de clôture ne la compte pas : le contrôle boucle sans elle, rien à dire', () => {
      const r = interpreterReleve(fichier('487,50'), signe(), AUCUNE_DECISION, [], '2026-12-14')
      expect(controlerSolde(r.soldesDuControle, r.operations)?.coherent).toBe(true)
      expect(phraseDuControleSansLesDatesAVenir(r)).toBeNull()
    })
    it('un relevé qui ne boucle pas même avec elle, ou sans ses deux soldes : rien de plus que la phrase d’hier', () => {
      expect(phraseDuControleSansLesDatesAVenir(interpreterReleve(fichier('400,00'), signe(), AUCUNE_DECISION, [], '2026-12-14'))).toBeNull()
      expect(phraseDuControleSansLesDatesAVenir(interpreterReleve(fichier('457,50').slice(1), signe(), AUCUNE_DECISION, [], '2026-12-14'))).toBeNull()
    })
    it('au pluriel', () => {
      const rows = [...fichier('437,50').slice(0, 3), ['17/12/2026', 'PRLV EN ATTENTE 2', '-20,00'], ['14/12/2026', 'SOLDE AU 14/12/2026', '437,50']]
      expect(phraseDuControleSansLesDatesAVenir(interpreterReleve(rows, signe(), AUCUNE_DECISION, [], '2026-12-14')))
        .toMatch(/^Le solde de clôture du fichier compte déjà les 2 opérations datées après aujourd’hui \(.*\) : sans elles, .* pour des opérations qui ne sont pas au relevé\. .* Une fois leur date passée, .* : elles seules s’importeront, /)
    })
  })
  it('tait la colonne du solde courant, dont elle manquerait à l’arithmétique', () => {
    const rows = [
      ['13/12/2026', 'CB PHARMACIE', '-12,50', '487,50'],
      ['14/12/2026', 'VIR CPAM', '20,00', '507,50'],
      ['16/12/2026', 'PRLV EN ATTENTE', '-30,00', '477,50'],
    ]
    expect(interpreterReleve(rows, signe({ colSolde: 3 }), AUCUNE_DECISION, [], '2026-12-31').soldeCourant?.etat).toBe('suit')
    expect(interpreterReleve(rows, signe({ colSolde: 3 }), AUCUNE_DECISION, [], '2026-12-14').soldeCourant?.etat).toBe('muet')
  })
})

describe('lignesDeDonnees', () => {
  const rows = [['Compte 123'], ['Date', 'Libellé', 'Montant'], ['05/03/2025', 'CB', '-12,50']]
  it('prend les données après la ligne d’en-tête reconnue, préambule compris', () => {
    expect(lignesDeDonnees(rows, true, 1)).toEqual({ donnees: [rows[2]], retirees: [rows[0], rows[1]] })
  })
  it('retire la seule première ligne sans en-tête reconnu, et rien quand la case est décochée', () => {
    expect(lignesDeDonnees(rows, true, null)).toEqual({ donnees: [rows[1], rows[2]], retirees: [rows[0]] })
    expect(lignesDeDonnees(rows, false, 1)).toEqual({ donnees: rows, retirees: [] })
  })
})

describe('operationsDuPdf', () => {
  it('écarte et compte les montants nuls et les dates vides, met les soldes à part', () => {
    const r = operationsDuPdf([
      { date: '2025-03-01', libelle: 'SOLDE', montant: 1000, estSolde: true },
      { date: '2025-03-05', libelle: 'CB', montant: -12.5 },
      { date: '2025-03-06', libelle: 'EFFACÉ', montant: 0 },
      { date: '', libelle: 'SANS DATE', montant: 10 },
      { date: '2025-03-07', libelle: 'NAN', montant: Number.NaN },
    ], '2026-12-14')
    expect(r.operations.map((o) => o.libelle)).toEqual(['CB'])
    expect(r).toMatchObject({ soldes: [{ date: '2025-03-01', montant: 1000 }], nulles: 2, sansDate: 1, operationsAVenir: [] })
  })

  // IMPORT-FUTUR-PDF (A), réponse du cabinet du 14/12/2026 : la règle du CSV, de l'OFX et du QIF (`dateAVenir`), et ses deux
  // phrases, lues sur le même objet.
  const PDF = [
    { date: '2026-12-01', libelle: 'SOLDE AU 30/11/2026', montant: 500, estSolde: true },
    { date: '2026-12-10', libelle: 'CB PHARMACIE', montant: -12.5 },
    { date: '2026-12-14', libelle: 'CB DU JOUR', montant: -7 },
    { date: '2026-12-16', libelle: 'PRLV EN ATTENTE', montant: -30 },
    { date: '2026-12-17', libelle: 'EFFACÉ', montant: 0 },
    { date: '2026-12-14', libelle: 'SOLDE AU 14/12/2026', montant: 450.5, estSolde: true },
  ]
  it('écarte et compte une opération datée à venir, importe celle du jour, comme le CSV (IMPORT-FUTUR-PDF)', () => {
    const r = operationsDuPdf(PDF, '2026-12-14')
    expect(r.operations.map((o) => o.libelle)).toEqual(['CB PHARMACIE', 'CB DU JOUR'])
    expect(r.operationsAVenir).toEqual([{ date: '2026-12-16', libelle: 'PRLV EN ATTENTE', montant: -30 }])
    // Le montant nul se juge d'abord, comme dans `interpreterReleve` : compté nul, jamais « à venir ».
    expect(r.nulles).toBe(1)
    expect(phraseDesDatesAVenir(r, '2026-12-14')).toMatch(/^1 opération datée après aujourd’hui \(14\/12\/2026\) : elle ne s’importe pas\./)
    // Le lendemain du prélèvement, il entre.
    expect(operationsDuPdf(PDF, '2026-12-16').operations.map((o) => o.libelle)).toEqual(['CB PHARMACIE', 'CB DU JOUR', 'PRLV EN ATTENTE'])
  })

  it('le contrôle de solde d’un PDF suit la même phrase que celui d’un CSV (IMPORT-FUTUR-PDF)', () => {
    const r = operationsDuPdf(PDF, '2026-12-14')
    const pdf = { soldesDuControle: r.soldes, operations: r.operations, operationsAVenir: r.operationsAVenir }
    expect(controlerSolde(r.soldes, r.operations)).toMatchObject({ coherent: false, ecart: 30 })
    // Le même relevé en CSV rend la même phrase, au caractère près.
    const csv = interpreterReleve([
      ['01/12/2026', 'SOLDE AU 30/11/2026', '500,00'],
      ['10/12/2026', 'CB PHARMACIE', '-12,50'],
      ['14/12/2026', 'CB DU JOUR', '-7,00'],
      ['16/12/2026', 'PRLV EN ATTENTE', '-30,00'],
      ['14/12/2026', 'SOLDE AU 14/12/2026', '450,50'],
    ], { colDate: 0, colLibelle: 1, hasHeader: true, format: 'signe', colMontant: 2, colDebit: 2, colCredit: 3, colSolde: null },
    AUCUNE_DECISION, [], '2026-12-14')
    expect(phraseDuControleSansLesDatesAVenir(pdf)).toMatch(/^Le solde de clôture du fichier compte déjà l’opération datée après aujourd’hui \(le 16\/12\/2026, « PRLV EN ATTENTE »/)
    expect(phraseDuControleSansLesDatesAVenir(pdf)).toBe(phraseDuControleSansLesDatesAVenir(csv))
    expect(phraseDesDatesAVenir(r, '2026-12-14')).toBe(phraseDesDatesAVenir(csv, '2026-12-14'))
  })
})

describe('refusDuReglage', () => {
  const base: ReglageDeLImport = { colDate: 0, colLibelle: 4, hasHeader: true, format: 'debit_credit', colMontant: 2, colDebit: 2, colCredit: 3, colSolde: 5 }
  it('refuse le solde courant pris pour un montant, dans les deux formats', () => {
    expect(refusDuReglage({ ...base, format: 'signe', colMontant: 5 })).toMatch(/La colonne 6 est celle du solde courant/)
    expect(refusDuReglage({ ...base, colCredit: 5 })).toMatch(/La colonne 6 est celle du solde courant/)
  })
  it('refuse Débit et Crédit sur la même colonne', () => {
    expect(refusDuReglage({ ...base, colCredit: 2 })).toMatch(/même/)
  })
  it('laisse passer un réglage juste', () => {
    expect(refusDuReglage(base)).toBeNull()
    expect(refusDuReglage({ ...base, format: 'signe', colMontant: 2, colSolde: null })).toBeNull()
  })
})

describe('douteDuSens', () => {
  it('dit un relevé en montant signé sans aucun débit', () => {
    expect(douteDuSens({ format: 'signe' }, [{ montant: 45.2 }, { montant: 89 }, { montant: 120 }])).toMatch(/Aucun débit parmi les 3 opérations/)
  })
  it('se tait sur un relevé qui a un débit, sur deux colonnes, ou sur moins de trois lignes', () => {
    expect(douteDuSens({ format: 'signe' }, [{ montant: 45.2 }, { montant: -89 }, { montant: 120 }])).toBeNull()
    expect(douteDuSens({ format: 'debit_credit' }, [{ montant: 45.2 }, { montant: 89 }, { montant: 120 }])).toBeNull()
    expect(douteDuSens({ format: 'signe' }, [{ montant: 45.2 }, { montant: 89 }])).toBeNull()
  })
})

describe('partagerParMultiplicite', () => {
  const pharmacie = { date: '2025-03-05', libelle: 'CB PHARMACIE DU CENTRE', montant: -12.5 }
  it('importe n − m occurrences d’une même signature, jamais dédoublonnées à l’intérieur du fichier', () => {
    expect(partagerParMultiplicite([pharmacie, pharmacie], [])).toEqual({ nouvelles: [pharmacie, pharmacie], dejaPresentes: 0 })
    expect(partagerParMultiplicite([pharmacie, pharmacie], [pharmacie])).toEqual({ nouvelles: [pharmacie], dejaPresentes: 1 })
    expect(partagerParMultiplicite([pharmacie, pharmacie], [pharmacie, pharmacie])).toEqual({ nouvelles: [], dejaPresentes: 2 })
    expect(partagerParMultiplicite([pharmacie], [pharmacie, pharmacie])).toEqual({ nouvelles: [], dejaPresentes: 1 })
  })
  it('distingue au centime, au libellé et à la date', () => {
    const autres = [{ ...pharmacie, montant: -12.51 }, { ...pharmacie, libelle: 'CB PHARMACIE' }, { ...pharmacie, date: '2025-03-06' }]
    expect(partagerParMultiplicite(autres, [pharmacie]).nouvelles).toEqual(autres)
    expect(signatureMouvement(pharmacie)).toBe('2025-03-05|CB PHARMACIE DU CENTRE|-12.50')
  })
})

describe('recouvrements', () => {
  const ligne = (date: string, source_fichier: string | null) => ({ date, source_fichier })
  const fevrier = [ligne('2025-02-03', 'fevrier.pdf'), ligne('2025-02-27', 'fevrier.pdf')]
  const mars = [ligne('2025-03-03', 'mars.pdf'), ligne('2025-03-28', 'mars.pdf')]
  it('trouve le même mois importé sous un autre nom', () => {
    const r = recouvrements(['2025-03-03', '2025-03-28'], [...fevrier, ...mars])
    expect(r).toEqual([{ source: 'mars.pdf', du: '2025-03-03', au: '2025-03-28', mouvements: 2 }])
    expect(phraseDesRecouvrements(r, true)).toMatch(/« mars\.pdf » — 2 mouvements du 03\/03\/2025 au 28\/03\/2025\. Si c’est le même relevé/)
  })
  it('signale un seul jour partagé en bordure : janvier en PDF, puis un CSV du 31 janvier au 28 février', () => {
    const janvier = [ligne('2025-01-02', 'janvier.pdf'), ligne('2025-01-31', 'janvier.pdf')]
    expect(recouvrements(['2025-01-31', '2025-02-28'], janvier)).toEqual([{ source: 'janvier.pdf', du: '2025-01-02', au: '2025-01-31', mouvements: 2 }])
    expect(recouvrements(['2025-02-01', '2025-02-28'], janvier)).toEqual([])
  })
  it('ne voit pas un recouvrement entre deux mois qui ne partagent aucun jour', () => {
    expect(recouvrements(['2025-03-03', '2025-03-31'], fevrier)).toEqual([])
  })
  it('compte aussi les lignes du même nom de fichier : le dédoublonnage dépend du libellé', () => {
    // Le même « mars.pdf » relu avec un libellé reconstitué autrement : ses mouvements, restés nouveaux, recouvrent mars.
    expect(recouvrements(['2025-03-03', '2025-03-28'], mars)).toHaveLength(1)
  })
  it('nomme les mouvements sans fichier d’origine (connexion bancaire)', () => {
    const r = recouvrements(['2025-03-03', '2025-03-28'], [ligne('2025-03-02', null), ligne('2025-03-30', null)])
    expect(phraseDesRecouvrements(r, true)).toMatch(/des mouvements sans fichier d’origine \(connexion bancaire, import ancien\)/)
  })
  it('se tait sans rien à importer, ou sans recouvrement', () => {
    expect(recouvrements([], mars)).toEqual([])
    expect(phraseDesRecouvrements([], true)).toBeNull()
    expect(phraseDesRecouvrements([], false)).toBeNull()
  })
})

// IMPREL-Q2 (A) : la dernière ligne peut-être tronquée, dite sans refuser.
describe('douteDeLaDerniereLigne', () => {
  const lireTexte = (texte: string) => {
    const rows = parseCsv(texte)
    const detection = detectColumnMapping(rows)
    const { donnees, retirees } = lignesDeDonnees(rows, detection.hasHeader, detection.ligneEnTete)
    const releve = interpreterReleve(donnees, detection, AUCUNE_DECISION, retirees, '2099-12-31')
    return douteDeLaDerniereLigne(donnees, detection, releve, !/[\r\n]$/.test(texte))
  }
  const COUPE = 'Date;Libellé;Montant\n02/01/2025;CB PHARMACIE;-45,20\n03/01/2025;VIR CPAM;120,00\n04/01/2025;CB BOULANGERIE;-12'
  it('avertit d’un fichier sans fin de ligne ni soldes, la dernière ligne seule sans décimales', () => {
    expect(lireTexte(COUPE)).toMatch(/« CB BOULANGERIE ».*seule dont le montant n’a pas de décimales/)
  })
  it('se tait sur une fin de ligne, un contrôle de solde, une autre ligne ronde ou trop peu de lignes', () => {
    expect(lireTexte(`${COUPE}\n`)).toBeNull()
    expect(lireTexte(`${COUPE.replace('Montant\n', 'Montant\n01/01/2025;SOLDE CREDITEUR AU 31/12/2024;1 000,00\n')}\n04/01/2025;SOLDE CREDITEUR AU 04/01/2025;1 062,80`))
      .toBeNull()
    expect(lireTexte(COUPE.replace('120,00', '120'))).toBeNull()
    expect(lireTexte(COUPE.replace('-12', '-12,30'))).toBeNull()
    expect(lireTexte('Date;Libellé;Montant\n02/01/2025;CB PHARMACIE;-45,20\n04/01/2025;CB BOULANGERIE;-12')).toBeNull()
  })
  it('lit la cellule remplie en Débit / Crédit, un millier « 1.234 » sans décimales', () => {
    const texte = 'Date;Libellé;Débit;Crédit\n02/01/2025;CB PHARMACIE;45,20;\n03/01/2025;VIR CPAM;;120,00 €\n04/01/2025;LOYER;1.234;'
    expect(lireTexte(texte)).toMatch(/« LOYER »/)
  })
})

// Le type rendu par la détection porte tout ce que l'écran règle : une forme qui en perdrait un champ ne compilerait pas.
const _detectionComplete: (d: DetectionDesColonnes) => ReglageDeLImport = (d) => d
void _detectionComplete

describe('Filet du 01/01/2027 — csv (détection sans en-tête)', () => {
  // filet-csv#3 : sans en-tête, les crédits positifs AVANT les débits négatifs : la colonne négative (la 4e) est le débit.
  it('sans en-tête, la colonne des débits négatifs après celle des crédits : un Débit / Crédit rangé, sans doute', () => {
    const r = lire(utf8('05/03/2025;VIR CPAM;120,00;\n06/03/2025;CB PHARMACIE;;-12,50\n07/03/2025;PRLV ORANGE;;-40,00\n'))
    expect(r.detection).toMatchObject({ format: 'debit_credit', colDebit: 3, colCredit: 2, doute: null })
    expect(r.releve.operations.map((o) => o.montant)).toEqual([120, -12.5, -40])
    expect(r.releve.ecartees).toEqual([])
  })
})

describe('Filet du 01/01/2027 — importReleve', () => {
  const reglage = (o: Partial<ReglageDeLImport> = {}): ReglageDeLImport => ({
    colDate: 0, colLibelle: 1, hasHeader: true, format: 'debit_credit', colMontant: 2, colDebit: 2, colCredit: 3, colSolde: 4, ...o,
  })
  const DEBUT = [['02/01/2025', 'VIR CPAM', '', '120,00', '1120,00'], ['03/01/2025', 'CB', '20,00', '', '1100,00']]

  // filet-import-releve#2 : une ligne écartée qui pouvait être un mouvement (une date illisible, un débit et un crédit à la fois)
  // manque à l'arithmétique du solde courant : la colonne se tait, et aucun solde ne part au contrôle. Sans elle, le parcours
  // 1 120 − 20 = 1 100 se prouverait et le contrôle se dirait cohérent à 1 100 €, la dépense de 30 € absente.
  it('une date illisible en bout de fichier fait taire la colonne du solde courant', () => {
    const r = interpreterReleve([...DEBUT, ['31/02/2025', 'CB PHARMACIE', '30,00', '', '1070,00']], reglage(), AUCUNE_DECISION, [], '2099-12-31')
    expect(r.ecartees).toEqual([{ raison: 'date illisible', nombre: 1 }])
    expect(r.soldeCourant).toEqual({ etat: 'muet', raison: 'lignes écartées', nombre: 1 })
    expect(r.soldesDuControle).toEqual([])
  })
  it('un débit et un crédit à la fois en bout de fichier font taire la colonne du solde courant', () => {
    const r = interpreterReleve([...DEBUT, ['04/01/2025', 'DEUX MONTANTS', '30,00', '10,00', '1080,00']], reglage(), AUCUNE_DECISION, [], '2099-12-31')
    expect(r.ecartees).toEqual([{ raison: 'débit et crédit à la fois', nombre: 1 }])
    expect(r.soldeCourant).toEqual({ etat: 'muet', raison: 'lignes écartées', nombre: 1 })
    expect(r.soldesDuControle).toEqual([])
  })

  // filet-import-releve#3 : en Débit / Crédit, un zéro de remplissage (« 0,00 ») en Débit n'est pas la cellule du montant ; la
  // dernière ligne, « 120 » sans décimales, est dite.
  it('le doute de la dernière ligne lit la cellule remplie quand le Débit porte un zéro de remplissage', () => {
    const texte = 'Date;Libellé;Débit;Crédit\n02/01/2025;CB PHARMACIE;45,20;0,00\n03/01/2025;CB BOULANGERIE;12,30;0,00\n04/01/2025;VIR CPAM;0,00;120'
    const rows = parseCsv(texte)
    const detection = detectColumnMapping(rows)
    const { donnees, retirees } = lignesDeDonnees(rows, detection.hasHeader, detection.ligneEnTete)
    const releve = interpreterReleve(donnees, detection, AUCUNE_DECISION, retirees, '2099-12-31')
    expect(releve.operations.map((o) => o.montant)).toEqual([-45.2, -12.3, 120])
    expect(douteDeLaDerniereLigne(donnees, detection, releve, true)).toMatch(/« VIR CPAM ».*seule dont le montant n’a pas de décimales/)
  })
})
