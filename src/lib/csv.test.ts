import { describe, expect, it } from 'vitest'
import {
  dateDeLaCellule, dateUniverselleAuJourDeParis, detectColumnMapping, enTeteEnHeureLocale, enTeteEnTempsUniversel, jourUniversel,
  libelleDeLigne, parseCsv, parseDateBancaire, parseMontantBancaire, refusDuDecoupage,
} from './csv'

describe('parseMontantBancaire', () => {
  it('lit le format français courant', () => {
    expect(parseMontantBancaire('1 234,56')).toBe(1234.56)
    expect(parseMontantBancaire('1 234,56')).toBe(1234.56) // espace insécable
    expect(parseMontantBancaire('1 234,56')).toBe(1234.56) // espace fine insécable
    expect(parseMontantBancaire('-45,20')).toBe(-45.2)
    expect(parseMontantBancaire('45,20 €')).toBe(45.2)
  })

  it('ne suppose pas quel séparateur porte les décimales', () => {
    // Selon la banque, le point sépare les milliers ou les décimales. L'ancienne version
    // remplaçait la première virgule par un point et laissait parseFloat s'arrêter au séparateur
    // suivant : ces deux montants devenaient 1,23 €.
    expect(parseMontantBancaire('1.234,56')).toBe(1234.56)
    expect(parseMontantBancaire('1,234.56')).toBe(1234.56)
    expect(parseMontantBancaire('1.234.567,89')).toBe(1234567.89)
  })

  it('traite un séparateur suivi de trois chiffres comme des milliers', () => {
    // Un montant n'a jamais trois décimales : "1.234" vaut mille deux cent trente-quatre.
    expect(parseMontantBancaire('1.234')).toBe(1234)
    expect(parseMontantBancaire('1,234')).toBe(1234)
    expect(parseMontantBancaire('12,50')).toBe(12.5) // deux chiffres : bien des décimales
  })

  it('reconnaît un signe rejeté en fin ou porté par des parenthèses', () => {
    // Sans cela, un débit ressortait en crédit — le sens de l'opération inversé en silence.
    expect(parseMontantBancaire('45,20-')).toBe(-45.2)
    expect(parseMontantBancaire('(45,20)')).toBe(-45.2)
    expect(parseMontantBancaire('+45,20')).toBe(45.2)
  })

  it('refuse ce qui n’est pas un montant', () => {
    expect(parseMontantBancaire('')).toBeNull()
    expect(parseMontantBancaire('   ')).toBeNull()
    expect(parseMontantBancaire('VIREMENT')).toBeNull()
    expect(parseMontantBancaire('12abc')).toBeNull() // parseFloat rendait 12
    expect(parseMontantBancaire('01/01/2026')).toBeNull()
  })

  it('garde zéro distinct de l’absence de montant', () => {
    expect(parseMontantBancaire('0,00')).toBe(0)
  })
})

// LE TIRET DEMI-CADRATIN ET LE TIRET NUMÉRIQUE COLLÉS AU MONTANT (R1-moins, 01/01/2027) : un traitement de texte ou un
// générateur de relevé imprime « –123,45 » (U+2013) ou « ‒123,45 » (U+2012) à la place du trait d'union ; collés aux chiffres,
// ils ne disent qu'un moins, comme « − » (U+2212). Séparés des chiffres par un espace, ils peuvent séparer un libellé d'un
// montant : le montant reste illisible, écarté et compté, jamais deviné.
describe('parseMontantBancaire — le tiret demi-cadratin ou numérique collé au montant (R1-moins)', () => {
  it('collé devant ou derrière les chiffres, c’est un moins', () => {
    expect(parseMontantBancaire('\u2013123,45')).toBe(-123.45)
    expect(parseMontantBancaire('\u2012123,45')).toBe(-123.45)
    expect(parseMontantBancaire('45,20\u2013')).toBe(-45.2)
    expect(parseMontantBancaire('45,20\u2012')).toBe(-45.2)
    expect(parseMontantBancaire('\u20131 234,56 €')).toBe(-1234.56)
    expect(parseMontantBancaire('\u2212123,45')).toBe(-123.45)
  })

  it('séparé des chiffres par un espace, ou dit deux fois, le montant ne se lit pas', () => {
    expect(parseMontantBancaire('\u2013 123,45')).toBeNull()
    expect(parseMontantBancaire('123,45 \u2013')).toBeNull()
    expect(parseMontantBancaire('(\u201312,50)')).toBeNull()
    expect(parseMontantBancaire('\u2013\u201312,50')).toBeNull()
    expect(parseMontantBancaire('01\u201302\u20132026')).toBeNull()
  })
})

// UNE ANNÉE À TROIS CHIFFRES N'EST PAS UNE ANNÉE (relecture adverse de l'entrée des données, 02/12/2026) : l'expression
// admettait de deux à quatre chiffres sans borne de fin — « 15/01/202 » (une cellule tronquée) rendait « 202-01-15 », qui
// n'est pas une date ISO et faisait échouer l'insertion de tout le lot, « 15/01/20261 » le 15 janvier 2026, et « 15/01/0025 »,
// écrit sur quatre chiffres, prenait le siècle d'une année à deux.
describe('parseDateBancaire — l’année sur deux ou quatre chiffres, entière', () => {
  it.each(['15/01/202', '15/01/20261', '15/01/0025', '2025-01-155', '15.01.2'])('« %s » ne se lit pas', (brut) => {
    expect(parseDateBancaire(brut)).toBeNull()
  })
  it('lit toujours l’année à deux chiffres, une heure qui suit, et l’ISO', () => {
    expect(parseDateBancaire('15/01/25')).toBe('2025-01-15')
    expect(parseDateBancaire('15/01/2025 12:30')).toBe('2025-01-15')
    expect(parseDateBancaire('2025-01-15T10:00:00')).toBe('2025-01-15')
  })
})

describe('parseDateBancaire', () => {
  it('lit le format français et l’ISO', () => {
    expect(parseDateBancaire('02/09/2026')).toBe('2026-09-02')
    expect(parseDateBancaire('2/9/2026')).toBe('2026-09-02')
    expect(parseDateBancaire('02.09.2026')).toBe('2026-09-02')
    expect(parseDateBancaire('2026-09-02')).toBe('2026-09-02')
  })

  it('complète une année sur deux chiffres autour du pivot 70', () => {
    expect(parseDateBancaire('02/09/26')).toBe('2026-09-02')
    expect(parseDateBancaire('02/09/99')).toBe('1999-09-02')
  })

  it('refuse ce qui n’est pas une date', () => {
    expect(parseDateBancaire('VIREMENT')).toBeNull()
    expect(parseDateBancaire('')).toBeNull()
  })

  it('refuse une date qui n’existe pas au calendrier', () => {
    // Rendait auparavant la chaîne « 2026-02-31 », que Postgres rejette : l'insertion échouait pour
    // tout le lot, pas seulement pour cette ligne. La refuser fait ignorer la seule ligne fautive,
    // comme n'importe quelle autre ligne illisible.
    expect(parseDateBancaire('31/02/2026')).toBeNull()
    expect(parseDateBancaire('31/04/2026')).toBeNull()
    expect(parseDateBancaire('2026-04-31')).toBeNull()
    expect(parseDateBancaire('02/13/2026')).toBeNull() // mois 13 — une date américaine mal lue
  })

  it('suit les années bissextiles', () => {
    expect(parseDateBancaire('29/02/2023')).toBeNull()
    expect(parseDateBancaire('29/02/2024')).toBe('2024-02-29')
  })

  it('laisse intactes les fins de mois légitimes', () => {
    expect(parseDateBancaire('31/01/2026')).toBe('2026-01-31')
    expect(parseDateBancaire('30/04/2026')).toBe('2026-04-30')
    expect(parseDateBancaire('2026-12-31')).toBe('2026-12-31')
  })
})

describe('parseCsv', () => {
  it('détecte le point-virgule, courant sur les exports français', () => {
    // Le montant portant déjà une virgule décimale, la virgule ne peut pas être le délimiteur.
    expect(parseCsv('date;libelle;montant\n02/09/2026;LOYER;-1 200,00')).toEqual([
      ['date', 'libelle', 'montant'],
      ['02/09/2026', 'LOYER', '-1 200,00'],
    ])
  })

  it('respecte les guillemets, y compris autour du délimiteur', () => {
    expect(parseCsv('a,"b,c",d')).toEqual([['a', 'b,c', 'd']])
    expect(parseCsv('a,"il a dit ""oui""",c')).toEqual([['a', 'il a dit "oui"', 'c']])
  })

  it('accepte CRLF comme LF, et ignore les lignes vides', () => {
    expect(parseCsv('a,b\r\nc,d\r\n\r\n')).toEqual([['a', 'b'], ['c', 'd']])
  })
})

describe('libelleDeLigne', () => {
  const mapping = { colDate: 0, colMontant: 1, colLibelle: 4, hasHeader: true }

  it('prend la colonne choisie quand elle dit quelque chose', () => {
    expect(libelleDeLigne(['06/01/2025', '-38,4', 'Virement', '', 'PRLV SEPA TRANSMEDICAL', ''], mapping))
      .toBe('PRLV SEPA TRANSMEDICAL')
  })

  it('reconstitue le libellé depuis les autres colonnes quand la sienne est vide', () => {
    // Le cas qui rendait un tiers du relevé illisible : sur les crédits, la colonne retenue est vide
    // et le texte se trouve ailleurs. Un générique à la place perdrait le seul indice disponible.
    expect(libelleDeLigne(['27/08/2025', '60', 'Virement', '', '', 'ASSISTANCE PUBLIQUE MARSEILLE'], mapping))
      .toBe('Virement ASSISTANCE PUBLIQUE MARSEILLE')
  })

  it('assemble les colonnes utiles d’un chèque, dont le numéro', () => {
    expect(libelleDeLigne(['24/04/2025', '-77', 'Chèque', '0697298', '', ''], mapping))
      .toBe('Chèque 0697298')
  })

  it('n’écrit jamais la date ni le montant dans le libellé', () => {
    // Les répéter polluerait toute recherche sur un montant : taper « 38,40 » remonterait la ligne
    // par son libellé autant que par son montant.
    const libelle = libelleDeLigne(['06/01/2025', '-38,4', 'Virement', '', '', ''], mapping)
    expect(libelle).toBe('Virement')
    expect(libelle).not.toContain('38')
    expect(libelle).not.toContain('2025')
  })

  it('rend une chaîne vide quand il n’y a vraiment rien', () => {
    // C'est à l'appelant de décider du générique — pas à cette fonction d'en inventer un.
    expect(libelleDeLigne(['06/01/2025', '-38,4', '', '', '', ''], mapping)).toBe('')
  })

  it('tient les lignes plus courtes que le mapping', () => {
    // Les lignes de solde d'ouverture et de clôture ont moins de colonnes que les opérations.
    expect(libelleDeLigne(['01/01/2025', '8270,84', '', '02871 073921S'], mapping)).toBe('02871 073921S')
  })
})

describe('detectColumnMapping', () => {
  const entete = ['Date', 'Libellé', 'Montant']

  // Extrait d'un relevé réel : la banque sépare le libellé des débits (colonne 4) de celui des
  // crédits (colonne 5), les deux ne sont jamais remplies ensemble.
  const releveDeuxColonnes = [
    ['Date', 'Montant', 'Type', 'Réf', 'Libellé débit', 'Libellé crédit'],
    ['06/01/2025', '-38,4', 'Virement', '', 'PRLV SEPA TRANSMEDICAL', ''],
    ['05/02/2025', '-38,4', 'Virement', '', 'PRLV SEPA TRANSMEDICAL', ''],
    ['05/03/2025', '-198', 'Virement', '', 'PRLV SEPA TRANSMEDICAL', ''],
    ['07/04/2025', '-19,73', 'Virement', '', 'PRLV SEPA MACSF-ASSU-', ''],
    ['27/08/2025', '60', 'Virement', '', '', '2025-2043ASSISTANCE PUBLIQUE MARSEILLE'],
  ]

  it('préfère la colonne la plus souvent remplie, pas celle aux textes les plus longs', () => {
    // Le défaut, constaté sur un vrai relevé : la moyenne était calculée sur les seules valeurs non
    // vides, donc une colonne remplie 135 fois sur 385 avec des libellés longs battait une colonne
    // remplie 247 fois. Les deux tiers du relevé sont entrés sans libellé — invisibles pour la
    // recherche, pour les règles « toujours ignorer » et pour la détection de récurrence.
    expect(detectColumnMapping(releveDeuxColonnes).colLibelle).toBe(4)
  })

  it('trouve la colonne des montants même au-delà de mille', () => {
    // Le défaut qui a motivé ces tests : `isFullMontant` rejetait les séparateurs de milliers que
    // l'analyseur acceptait. Aucune colonne n'obtenait de correspondance, et le montant était
    // deviné par défaut — en pratique la colonne du libellé.
    const mapping = detectColumnMapping([
      entete,
      ['02/09/2026', 'VIREMENT CLIENT ALPHA', '12 500,00'],
      ['05/09/2026', 'LOYER CABINET', '-2 300,00'],
      ['09/09/2026', 'ACHAT MATERIEL MEDICAL', '-4 780,50'],
    ])
    expect(mapping).toMatchObject({ colDate: 0, colMontant: 2, colLibelle: 1, hasHeader: true, format: 'signe', colSolde: null, doute: null })
  })

  it('ne dépend pas de l’ordre des colonnes', () => {
    const mapping = detectColumnMapping([
      ['Montant', 'Date', 'Libellé'],
      ['12 500,00', '02/09/2026', 'VIREMENT CLIENT ALPHA'],
      ['-2 300,00', '05/09/2026', 'LOYER CABINET'],
    ])
    expect(mapping).toMatchObject({ colDate: 1, colMontant: 0, colLibelle: 2 })
  })

  it('repère l’absence d’en-tête', () => {
    const mapping = detectColumnMapping([
      ['02/09/2026', 'VIREMENT CLIENT ALPHA', '12 500,00'],
      ['05/09/2026', 'LOYER CABINET', '-2 300,00'],
    ])
    expect(mapping.hasHeader).toBe(false)
  })

  it('ne confond pas une date en points avec un montant', () => {
    const mapping = detectColumnMapping([
      entete,
      ['02.09.2026', 'VIREMENT CLIENT ALPHA', '125,00'],
      ['05.09.2026', 'LOYER CABINET', '-230,00'],
    ])
    expect(mapping).toMatchObject({ colDate: 0, colMontant: 2 })
  })

  it('tolère des lignes de longueurs inégales', () => {
    // Une ligne de solde plus courte que les lignes d'opérations ne doit pas tronquer l'analyse.
    const mapping = detectColumnMapping([
      entete,
      ['02/09/2026', 'VIREMENT', '12 500,00'],
      ['Solde'],
      ['05/09/2026', 'LOYER', '-2 300,00'],
    ])
    expect(mapping).toMatchObject({ colDate: 0, colMontant: 2, colLibelle: 1 })
  })
})

// BANQ-Q3 (B), 28/11/2026 : une date-heure en temps universel, ramenée au jour civil de Paris par `Intl`, quel que soit le
// fuseau de la machine (la suite tourne sous Paris, UTC, New York et Auckland, `test:fuseaux`).
describe('dateUniverselleAuJourDeParis', () => {
  it.each([
    ['31-12-2026 23:30:00', '2027-01-01'], // heure d'hiver, UTC+1 : le 1er janvier à Paris
    ['31-12-2026 22:59:59', '2026-12-31'],
    ['30-11-2026 23:00:00', '2026-12-01'], // minuit à Paris
    ['30-11-2026 22:59', '2026-11-30'],
    ['24-10-2026 22:30:00', '2026-10-25'], // encore l'heure d'été, UTC+2
    ['25-10-2026 22:30:00', '2026-10-25'], // l'heure d'hiver revenue à 1 h UTC ce jour-là
    ['28-03-2026 22:30:00', '2026-03-28'], // la veille du passage à l'heure d'été, UTC+1
    ['29-03-2026 22:30:00', '2026-03-30'], // le passage fait, UTC+2
    ['31/07/2026 22:00', '2026-08-01'],
    ['2026-07-31T21:59:59Z', '2026-07-31'],
    ['2026-07-31 22:00:00', '2026-08-01'],
  ])('%s → %s', (brut, jour) => {
    expect(dateUniverselleAuJourDeParis(brut)).toBe(jour)
    expect(dateDeLaCellule(brut, true)).toBe(jour)
  })
  it.each(['31/12/2026', '31-12-2026', '2026-12-31', '31-12-2026 24:00:00', '31-02-2026 10:00:00', '2026-12-31T23:30:00+01:00', ''])(
    'refuse « %s » : sans heure, ou ce qui ne se lit pas sûrement', (brut) => {
      expect(dateUniverselleAuJourDeParis(brut)).toBeNull()
      expect(dateDeLaCellule(brut, true)).toBeNull()
    })
  it('sans en-tête « UTC », la lecture d’hier', () => {
    expect(dateDeLaCellule('31/12/2026 23:30', false)).toBe('2026-12-31')
    expect(dateDeLaCellule('31-12-2026 23:30:00', false)).toBe(parseDateBancaire('31-12-2026 23:30:00'))
  })
  it('le jour universel tel qu’il est écrit', () => {
    expect(jourUniversel('31-12-2026 23:30:00')).toBe('2026-12-31')
    expect(jourUniversel('31/12/2026')).toBeNull()
  })
  it('l’en-tête dit le temps universel, ou l’heure locale', () => {
    expect(enTeteEnTempsUniversel('Settlement date (UTC)')).toBe(true)
    expect(enTeteEnTempsUniversel('settlement_date_utc')).toBe(true)
    expect(enTeteEnTempsUniversel('Settlement date (local)')).toBe(false)
    expect(enTeteEnTempsUniversel('Date de l’opération')).toBe(false)
    expect(enTeteEnTempsUniversel('Bitcoin')).toBe(false)
    expect(enTeteEnHeureLocale('settlement_date_local')).toBe(true)
    expect(enTeteEnHeureLocale('Date')).toBe(false)
  })
})

// RELECTURE ADVERSE DU 12/12/2026 : le découpage d'un fichier qui perdait des opérations sans rien dire.
describe('le découpage d’un relevé : un guillemet ou une virgule qui avalent des opérations', () => {
  it('un guillemet au milieu d’un champ non entouré de guillemets est un caractère du libellé', () => {
    // « CB ECRAN 27" DARTY » ouvrait une chaîne entre guillemets jusqu'au guillemet suivant : les lignes d'entre les deux
    // fondaient dans un seul libellé, et leurs opérations disparaissaient sans être comptées.
    expect(parseCsv('Date;Libellé;Montant\n05/01/2026;CB ECRAN 27" DARTY;-129,90\n06/01/2026;VIR PATIENT;45,00\n'
      + '07/01/2026;CB PNEU 17" NORAUTO;-60,10\n08/01/2026;CB PHARMACIE;-12,50\n')).toEqual([
      ['Date', 'Libellé', 'Montant'],
      ['05/01/2026', 'CB ECRAN 27" DARTY', '-129,90'],
      ['06/01/2026', 'VIR PATIENT', '45,00'],
      ['07/01/2026', 'CB PNEU 17" NORAUTO', '-60,10'],
      ['08/01/2026', 'CB PHARMACIE', '-12,50'],
    ])
    // Un guillemet que la banque n'a pas doublé, dans un champ entre guillemets, ne rouvre rien.
    expect(parseCsv('05/01/2026;"CB 27" ECRAN";-129,90\n06/01/2026;VIR;45,00\n')).toEqual([
      ['05/01/2026', 'CB 27 ECRAN"', '-129,90'],
      ['06/01/2026', 'VIR', '45,00'],
    ])
    // Les guillemets d'un champ qui les ouvre restent lus comme hier.
    expect(parseCsv('a;"b;c";"il a dit ""oui"""')).toEqual([['a', 'b;c', 'il a dit "oui"']])
  })

  it('un guillemet ouvert jamais fermé refuse le fichier', () => {
    const texte = 'Date;Libellé;Montant\n05/01/2026;"CB DARTY;-129,90\n06/01/2026;VIR PATIENT;45,00\n07/01/2026;PRLV EDF;-60,10\n'
    expect(refusDuDecoupage(texte)).toMatch(/guillemet/)
    expect(refusDuDecoupage('Date;Libellé;Montant\n05/01/2026;"CB ""DARTY""";-129,90\n')).toBeNull()
  })

  it('un fichier à virgules dont les montants portent une virgule décimale sans guillemets se refuse', () => {
    // Coupé à la virgule, « -12,50 » devenait deux cellules, « -12 » et « 50 » : chaque mouvement entrait à l'euro, les
    // centimes perdus, sans écart ni doute.
    expect(refusDuDecoupage('Date,Libellé,Montant\n05/01/2026,CB PHARMACIE,-12,50\n06/01/2026,VIR PATIENT,45,00\n'))
      .toMatch(/virgule/)
    expect(refusDuDecoupage('05/01/2026,CB PHARMACIE,-1 234,50\n06/01/2026,VIR PATIENT,45,00\n')).toMatch(/virgule/)
    expect(refusDuDecoupage('Date,Libellé,Débit,Crédit\n05/01/2026,CB,12,50,\n06/01/2026,VIR,,45,00\n')).toMatch(/virgule/)
    // Les montants entre guillemets, ou au point décimal, se lisent.
    expect(refusDuDecoupage('Date,Libellé,Montant\n05/01/2026,CB PHARMACIE,"-12,50"\n06/01/2026,VIR PATIENT,"45,00"\n')).toBeNull()
    expect(refusDuDecoupage('Date,Description,Amount,Balance\n05/01/2026,CB,-12.50,987.50\n06/01/2026,VIR,45,1032.50\n')).toBeNull()
    // Le point-virgule ne coupe pas les montants.
    expect(refusDuDecoupage('Date;Libellé;Montant\n05/01/2026;CB;-12,50\n')).toBeNull()
  })
})

describe('Filet du 01/01/2027 — csv', () => {
  // filet-csv#1 : un montant coupé à la virgule dont la seconde moitié porte la devise (« 50 € », « 30 EUR ») reste un fragment.
  it('un fichier à virgules dont les montants portent « € » ou « EUR » derrière la virgule décimale se refuse', () => {
    expect(refusDuDecoupage('Date,Libellé,Montant\n05/01/2026,CB PHARMACIE,-12,50 €\n06/01/2026,VIR PATIENT,45,30 €\n')).toMatch(/virgule/)
    expect(refusDuDecoupage('Date,Libellé,Montant\n05/01/2026,CB PHARMACIE,-12,50 EUR\n06/01/2026,VIR PATIENT,45,30 EUR\n')).toMatch(/virgule/)
    // Entre guillemets, le montant reste entier : rien à refuser.
    expect(refusDuDecoupage('Date,Libellé,Montant\n05/01/2026,CB PHARMACIE,"-12,50 €"\n06/01/2026,VIR PATIENT,"45,30 €"\n')).toBeNull()
  })

  // filet-csv#2 : au point décimal, une ligne qui a la forme d'un montant coupé (« 8 » puis le solde « 90 ») ne fait pas refuser
  // le fichier tant que les vraies décimales sont au moins aussi nombreuses.
  it('un fichier au point décimal dont une ligne a la forme d’un montant coupé se lit, jusqu’à la borne', () => {
    expect(refusDuDecoupage('Date,Description,Amount,Balance\n05/01/2026,CB PHARMACIE,-12.50,37.50\n06/01/2026,VIR CPAM,45.00,82.50\n07/01/2026,VIR PATIENT,8,90\n'))
      .toBeNull()
    // Une ligne coupée, une ligne à décimales : la borne, encore lue.
    expect(refusDuDecoupage('Date,Description,Amount,Balance\n05/01/2026,CB PHARMACIE,-12.50,37.50\n07/01/2026,VIR PATIENT,8,90\n')).toBeNull()
    // La ligne coupée seule : refusée.
    expect(refusDuDecoupage('Date,Description,Amount,Balance\n07/01/2026,VIR PATIENT,8,90\n')).toMatch(/virgule/)
  })
})
