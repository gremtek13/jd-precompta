import { describe, expect, it } from 'vitest'
import { operationsDuPdf, phraseDesMontantsIllisiblesDuPdf } from './importReleve'
import { parseLignesFromPdf, seuilDeuxColonnes, soldesDuPdf } from './relevePdf'
import type { LignePdf } from './relevePdf'
import { controlerSolde } from './soldeReleve'

// Un relevé PDF converti en lignes : une opération par ligne, date en tête, montant en queue.
// `xFin` (abscisse du montant) ne sert qu'au format à deux colonnes — sans lui, toutes les lignes
// sont réputées dans la même colonne.
const releve = (...textes: string[]): LignePdf[] => textes.map((texte) => ({ texte, xFin: 0 }))
const operations = (lignes: LignePdf[]) => parseLignesFromPdf(lignes)

describe('parseLignesFromPdf — lecture du montant', () => {
  it('lit un montant à quatre chiffres écrit sans séparateur de milliers', () => {
    // 144 des 569 lignes en base dépassent 1 000 €. L'expression régulière ne connaissait que la
    // forme groupée : faute de séparateur elle s'accrochait aux trois derniers chiffres avant la
    // virgule, et 20 846,47 € entrait en base à 846,47 € — sans le moindre signal.
    expect(operations(releve('05/01/2026 VIREMENT SALAIRE 1234,56')))
      .toEqual([{ date: '2026-01-05', libelle: 'VIREMENT SALAIRE', montant: 1234.56 }])
    expect(operations(releve('05/01/2026 GROS VIREMENT 20846,47'))[0].montant).toBe(20846.47)
  })

  it('perd le signe d’un débit écrit sans séparateur : non', () => {
    // Le pire des deux : le montant tronqué ET le sens inversé. 361 des 569 lignes sont des débits.
    expect(operations(releve('05/01/2026 PRELEVEMENT URSSAF -1500,00'))[0].montant).toBe(-1500)
  })

  it('accepte les trois séparateurs de milliers rencontrés selon la banque', () => {
    const montants = operations(releve(
      '05/01/2026 ESPACE 1 234,56 €',
      '06/01/2026 POINT 1.234,56 €',
      '07/01/2026 ANGLO 1,234.56 €',
    )).map((l) => l.montant)
    expect(montants).toEqual([1234.56, 1234.56, 1234.56])
  })

  it('résiste aux espaces doublés laissés par le recollage des fragments pdf.js', () => {
    // pdf.js rend des fragments positionnés, pas des lignes ; les recoller insère un espace là où il
    // y en avait déjà un. "1  234,56" ne ressemblait plus à un montant groupé.
    expect(operations(releve('05/01/2026 VIREMENT  1  234,56  €'))[0].montant).toBe(1234.56)
  })

  it('reconnaît le signe rejeté en fin et celui porté par des parenthèses', () => {
    const montants = operations(releve(
      '05/01/2026 FRAIS TENUE DE COMPTE 45,20-',
      '06/01/2026 COMMISSION (45,20)',
    )).map((l) => l.montant)
    expect(montants).toEqual([-45.2, -45.2])
  })

  it('accepte « € » comme « EUR », avec ou sans symbole', () => {
    const montants = operations(releve(
      '05/01/2026 CARTE DIFFEREE 45,20 EUR',
      '06/01/2026 ACHAT CB 45,20 €',
      '07/01/2026 ACHAT CB 45,20',
    )).map((l) => l.montant)
    expect(montants).toEqual([45.2, 45.2, 45.2])
  })

  it('ignore une ligne sans montant en fin plutôt que d’en inventer un', () => {
    expect(operations(releve('05/01/2026 LIBELLE QUI DEBORDE SUR LA LIGNE SUIVANTE'))).toEqual([])
  })
})

// LA FIN DU LIBELLÉ COLLÉE AU MONTANT (nl-19#1, relecture adverse du 01/01/2027). Le recollage des fragments ramène les blancs
// à un seul espace : la fin du libellé touche le montant. Un nombre d'un à trois chiffres qui suivait « / » ou « - » — la fin
// d'une date d'achat ou de valeur, d'une référence — se prenait pour les milliers d'un montant de trois chiffres, l'espace pour
// leur séparateur : « 27/12/25 123,45 » se lisait 25 123,45 €, « 03/01 123,45 » 1 123,45 €, « REF-12 123,45 » −12 123,45 €.
// La date en points était déjà lue juste (le point refusé avant un montant) ; la barre oblique et le tiret, non.
describe('parseLignesFromPdf — la fin du libellé ne se colle pas au montant (nl-19#1)', () => {
  const une = (texte: string) => operations(releve(texte))

  it('la date d’achat d’une carte, en « JJ/MM/AA » ou en « JJ/MM », rappelée en fin de libellé', () => {
    expect(une('05/01/26 CB LECLERC 27/12/25 123,45'))
      .toEqual([{ date: '2026-01-05', libelle: 'CB LECLERC 27/12/25', montant: 123.45 }])
    expect(une('05/01/26 CB LECLERC 03/01 123,45'))
      .toEqual([{ date: '2026-01-05', libelle: 'CB LECLERC 03/01', montant: 123.45 }])
  })

  it('la date de valeur imprimée juste avant le montant, en barre oblique, en tiret ou en point', () => {
    // La mise en page « Date | Libellé | Valeur | Débit | Crédit » : la colonne de la valeur touche celle des montants.
    const texte = releve(
      'Relevé de votre compte au 31/01/26',
      '05/01 PRLV SEPA URSSAF 05/01 123,45',
      '06/01 PRLV SEPA CARPIMKO 06/01/26 456,78',
      '07/01 PRLV SEPA ORANGE 07-01 789,01',
      '08/01 PRLV SEPA EDF 08-01-26 234,56',
      '09/01 PRLV SEPA SFR 09.01 345,67',
    )
    expect(operations(texte).map((l) => [l.date, l.libelle, l.montant])).toEqual([
      ['2026-01-05', 'PRLV SEPA URSSAF 05/01', 123.45],
      ['2026-01-06', 'PRLV SEPA CARPIMKO 06/01/26', 456.78],
      ['2026-01-07', 'PRLV SEPA ORANGE 07-01', 789.01],
      ['2026-01-08', 'PRLV SEPA EDF 08-01-26', 234.56],
      ['2026-01-09', 'PRLV SEPA SFR 09.01', 345.67],
    ])
  })

  it('une référence écrite avec un tiret ne donne au montant ni ses milliers ni son signe', () => {
    expect(une('05/01/26 VIR REF-12 123,45'))
      .toEqual([{ date: '2026-01-05', libelle: 'VIR REF-12', montant: 123.45 }])
  })

  it('le signe rejeté en fin se lit sur le seul montant', () => {
    expect(une('05/01/26 CB LECLERC 03/01 123,45-')[0].montant).toBe(-123.45)
  })

  it('un solde daté en « JJ/MM/AA » garde son montant, et le contrôle du relevé avec lui', () => {
    expect(soldesDuPdf(releve('SOLDE AU 31/12/25 954,80', '05/01/26 VIR CPAM 123,45', 'SOLDE AU 31/01/26 1 078,25')))
      .toEqual([{ date: '2025-12-31', montant: 954.8 }, { date: '2026-01-31', montant: 1078.25 }])
  })

  it('en Débit / Crédit aussi, où chaque montant s’imprime sans signe', () => {
    const lignes: LignePdf[] = [
      { texte: '05/01/26 PRLV URSSAF 05/01/26 517,00', xFin: 400 },
      { texte: '08/01/26 VIR CPAM 08/01/26 250,00', xFin: 500 },
    ]
    expect(parseLignesFromPdf(lignes, 'debit_credit').map((l) => l.montant)).toEqual([-517, 250])
  })

  it('ce qui se lisait juste le reste : l’année sur quatre chiffres, un chèque, un code postal, des milliers voulus, un signe détaché', () => {
    expect([
      '05/01/2026 CB LECLERC 27/12/2025 123,45',
      '05/01/26 CHEQUE 1234567 123,45',
      '05/01/26 CB PHARMACIE 75001 123,45',
      '05/01/26 VIR CPAM 03/01 1 234,56',
      '05/01/26 CB LECLERC 03/01 -123,45',
      '05/01/26 VIREMENT 1 234,56',
    ].map((t) => une(t)[0].montant)).toEqual([123.45, 123.45, 123.45, 1234.56, -123.45, 1234.56])
  })

  // LE SIGNE MOINS TYPOGRAPHIQUE (relu avec nl-19#1) : `parseMontantBancaire` lit « − » (U+2212) comme un moins, mais
  // l'expression qui repère le montant ne le connaissait pas — « −123,45 » se lisait +123,45, le débit pris pour un crédit, et
  // « 45,20− » ne se lisait pas du tout, la ligne écartée sans rien dire.
  it('le signe moins typographique, devant ou derrière le montant, est un moins', () => {
    expect(une('05/01/26 PRLV URSSAF \u2212123,45')[0].montant).toBe(-123.45)
    expect(une('05/01/26 CB LECLERC 03/01 \u2212123,45')[0].montant).toBe(-123.45)
    expect(une('05/01/26 FRAIS TENUE DE COMPTE 45,20\u2212'))
      .toEqual([{ date: '2026-01-05', libelle: 'FRAIS TENUE DE COMPTE', montant: -45.2 }])
    expect(une('05/01/26 VIR REF\u221212 123,45')[0].montant).toBe(123.45)
  })

  // L'aperçu et l'import lisent le même objet (BanqueTab : `parseLignesFromPdf(…, 'tous')` une fois au fichier choisi, puis
  // `operationsDuPdf` pour l'aperçu comme pour le clic) : la lecture corrigée vaut pour les deux, et le relevé boucle.
  it('l’aperçu (« tous ») et l’import (`operationsDuPdf`) lisent le montant seul, et le relevé boucle', () => {
    const lignes = releve(
      'SOLDE AU 31/12/25 954,80',
      '05/01/26 VIR CPAM 27/12/25 123,45',
      '08/01/26 VIR M DUPONT 08/01 250,00',
      'SOLDE AU 31/01/26 1 328,25',
    )
    const apercu = parseLignesFromPdf(lignes, 'signe', 'tous')
    expect(apercu.map((l) => [l.montant, l.estSolde])).toEqual([[954.8, true], [123.45, false], [250, false], [1328.25, true]])
    const lecture = operationsDuPdf(apercu, '2026-02-15')
    expect(lecture.operations.map((o) => [o.libelle, o.montant])).toEqual([['VIR CPAM 27/12/25', 123.45], ['VIR M DUPONT 08/01', 250]])
    expect(controlerSolde(lecture.soldesDuControle, lecture.operations)).toMatchObject({ coherent: true, ecart: 0 })
  })

  // AMBIGU PAR CONSTRUCTION, la règle au cabinet : un nombre d'un à trois chiffres en fin de libellé, un espace, puis un montant
  // de trois chiffres. « 042 123,45 » dit-il 123,45 € après la référence 042, ou 42 123,45 € ? Le texte seul ne le dit pas, et
  // les abscisses des fragments sont perdues au recollage (`extractPdfLignes` ne garde que celle du dernier). Ce test FIGE la
  // lecture d'aujourd'hui — la première position qui tient, donc la plus longue —, pas une règle voulue.
  it('fige la lecture d’aujourd’hui d’un nombre en fin de libellé suivi d’un espace (ambigu, au cabinet)', () => {
    expect(une('05/01/26 PRLV SEPA 042 123,45')[0].montant).toBe(42123.45)
    expect(une('05/01/26 CB PARIS 75 123,45')[0].montant).toBe(75123.45)
  })
})

// LE TIRET DEMI-CADRATIN ET LE TIRET NUMÉRIQUE (R1-moins, 01/01/2027) : « PRLV –123,45 » (U+2013) se lisait +123,45 — l'expression
// commençait le montant après le tiret qu'elle ne connaissait pas, et le débit entrait en crédit sans rien dire.
describe('parseLignesFromPdf — le tiret demi-cadratin ou numérique collé au montant (R1-moins)', () => {
  const une = (texte: string) => operations(releve(texte))

  it('collé devant ou derrière le montant, c’est un moins', () => {
    expect(une('05/01/26 PRLV URSSAF \u2013123,45')).toEqual([{ date: '2026-01-05', libelle: 'PRLV URSSAF', montant: -123.45 }])
    expect(une('05/01/26 PRLV URSSAF \u2012123,45')[0].montant).toBe(-123.45)
    expect(une('05/01/26 CB LECLERC 03/01 \u20131 234,56')[0].montant).toBe(-1234.56)
    expect(une('05/01/26 FRAIS TENUE DE COMPTE 45,20\u2013'))
      .toEqual([{ date: '2026-01-05', libelle: 'FRAIS TENUE DE COMPTE', montant: -45.2 }])
  })

  it('après une lettre ou un chiffre, le tiret n’est pas un moins : ni celui d’une référence, ni le montant deviné', () => {
    expect(une('05/01/26 VIR REF\u201312 123,45')[0].montant).toBe(123.45)
    // Le montant collé à une lettre ne se lit pas (ni +12,50 ni −12,50) : écarté du flux des opérations.
    expect(une('05/01/26 FRAIS\u201312,50')).toEqual([])
  })

  it('séparé du montant par des espaces, le tiret se lit comme le trait d’union d’aujourd’hui (la règle au cabinet)', () => {
    expect(une('05/01/26 VIR \u2013 123,45')[0].montant).toBe(une('05/01/26 VIR - 123,45')[0].montant)
    expect(une('05/01/26 VIR \u2013 123,45')[0].montant).toBe(123.45)
    // Une période « 01/01 – 31/01 » n'a pas la forme d'un montant.
    expect(une('05/01/26 RELEVE 01/01 \u2013 31/01')).toEqual([])
  })
})

describe('parseLignesFromPdf — choix de la date', () => {
  it('retient la date de début de ligne, pas celle rappelée dans le libellé', () => {
    // Une ligne de paiement par carte rappelle couramment la date d'achat. Sur les relevés où la
    // date d'opération est écrite en jour/mois, chercher une date complète n'importe où dans la
    // ligne faisait gagner celle du libellé : mauvaise date, et libellé amputé de son début.
    const texte = releve(
      'Relevé de votre compte au 31/01/23',
      '05/01 CB FACTURE DU 03/01/26 CARREFOUR 45,20',
    )
    expect(operations(texte))
      .toEqual([{ date: '2023-01-05', libelle: 'CB FACTURE DU 03/01/26 CARREFOUR', montant: 45.2 }])
  })

  it('se rabat sur une date trouvée ailleurs quand la ligne n’en porte pas au début', () => {
    // Mise en page qui fait précéder la date d'un code opération : mieux vaut une date tardive que
    // pas de ligne du tout.
    expect(operations(releve('OP 44 12/03/2026 VIREMENT 45,20'))[0].date).toBe('2026-03-12')
  })

  it('complète une date jour/mois avec l’année de la période du relevé', () => {
    const texte = releve(
      'Relevé de votre compte au 31/01/23',
      '05/01 ACHAT CB 45,20',
    )
    expect(operations(texte)[0].date).toBe('2023-01-05')
  })

  it('attribue à l’année précédente un mois postérieur à celui de la période', () => {
    // Un relevé de janvier commence souvent par des opérations de décembre.
    const texte = releve(
      'Relevé de votre compte au 31/01/23',
      '28/12 ACHAT CB 45,20',
    )
    expect(operations(texte)[0].date).toBe('2022-12-28')
  })

  it('ignore une date jour/mois faute de période : aucune année à lui attribuer', () => {
    expect(operations(releve('05/01 ACHAT CB 45,20'))).toEqual([])
  })

  it('ignore une date qui n’existe pas au calendrier', () => {
    // Laisser passer "2026-02-31" ferait échouer l'insertion de tout le lot, pas seulement de cette
    // ligne.
    expect(operations(releve('31/02/2026 ACHAT CB 45,20'))).toEqual([])
  })

  it('ne confond pas une date écrite en points avec le montant', () => {
    expect(operations(releve('05.01.2026 ACHAT CB 1234,56')))
      .toEqual([{ date: '2026-01-05', libelle: 'ACHAT CB', montant: 1234.56 }])
  })
})

describe('parseLignesFromPdf — lignes écartées et libellé', () => {
  it('écarte les lignes de solde, qui ne sont pas des opérations', () => {
    const texte = releve(
      'SOLDE PRECEDENT AU 31/12/2025 1 000,00',
      '05/01/2026 ACHAT CB 45,20',
      'SOLDE EN FIN DE PERIODE 954,80',
    )
    expect(operations(texte).map((l) => l.libelle)).toEqual(['ACHAT CB'])
  })

  it('donne un libellé de repli quand il ne reste rien entre la date et le montant', () => {
    expect(operations(releve('05/01/2026 45,20'))[0].libelle).toBe('Mouvement bancaire')
  })

  it('rend une liste vide sur un texte sans opération', () => {
    expect(operations([])).toEqual([])
    expect(operations(releve('BANQUE POPULAIRE', 'Relevé de compte', ''))).toEqual([])
  })
})

describe('seuilDeuxColonnes', () => {
  it('sépare deux colonnes au plus grand écart horizontal', () => {
    // Débits imprimés vers 400, crédits vers 500 : la frontière tombe entre les deux.
    expect(seuilDeuxColonnes([400, 402, 398, 500, 503])).toBe(451)
  })

  it('ne sépare rien quand tous les montants sont dans la même colonne', () => {
    // Le désalignement d'un relevé (symbole € présent sur certaines lignes seulement) ne doit pas
    // passer pour une seconde colonne. Rendre null plutôt que de couper au milieu du bruit : une
    // seule colonne occupée ne dit pas *laquelle*, et deviner inverserait une ligne sur deux.
    expect(seuilDeuxColonnes([400, 402, 398, 405])).toBeNull()
    expect(seuilDeuxColonnes([400])).toBeNull()
    expect(seuilDeuxColonnes([])).toBeNull()
  })
})

describe('parseLignesFromPdf — relevé à deux colonnes Débit / Crédit', () => {
  // Mise en page la plus répandue sur les relevés français : le sens ne se lit pas dans le montant,
  // qui est toujours imprimé positif, mais dans la colonne qui le porte. C'est ce qui manquait à
  // l'import PDF, et pourquoi 84 lignes d'un relevé de test sont en base sans un seul débit.
  const deuxColonnes: LignePdf[] = [
    { texte: '05/01/2026 PRLV URSSAF 1517,00', xFin: 400 },
    { texte: '08/01/2026 VIR SEPA CLIENT 1000,00', xFin: 500 },
    { texte: '09/01/2026 CB CARREFOUR 43,10', xFin: 400 },
  ]

  it('signe d’après la colonne : à gauche le débit, à droite le crédit', () => {
    expect(parseLignesFromPdf(deuxColonnes, 'debit_credit').map((l) => l.montant))
      .toEqual([-1517, 1000, -43.1])
  })

  it('laisse le montant tel quel dans le format à une colonne', () => {
    // Le même relevé lu en « montant signé » : la position est ignorée, tout reste positif — c'est
    // exactement le comportement qui a produit les 84 lignes sans débit.
    expect(parseLignesFromPdf(deuxColonnes, 'signe').map((l) => l.montant))
      .toEqual([1517, 1000, 43.1])
  })

  it('ignore le signe imprimé, qui ne veut plus rien dire à deux colonnes', () => {
    const avecSignes: LignePdf[] = [
      { texte: '05/01/2026 PRLV URSSAF -1517,00', xFin: 400 },
      { texte: '08/01/2026 VIR SEPA CLIENT -1000,00', xFin: 500 },
    ]
    expect(parseLignesFromPdf(avecSignes, 'debit_credit').map((l) => l.montant)).toEqual([-1517, 1000])
  })

  it('passe tout en débit quand une seule colonne est occupée', () => {
    // Faute de savoir laquelle, le débit est le choix le moins faux : c'est le cas le plus fréquent,
    // et la prévisualisation reste modifiable. L'écran le dit à l'utilisateur.
    const uneSeule: LignePdf[] = [
      { texte: '05/01/2026 PRLV URSSAF 1517,00', xFin: 400 },
      { texte: '09/01/2026 CB CARREFOUR 43,10', xFin: 402 },
    ]
    expect(parseLignesFromPdf(uneSeule, 'debit_credit').map((l) => l.montant)).toEqual([-1517, -43.1])
  })

  it('choisit le format « signé » par défaut, comportement d’avant', () => {
    expect(parseLignesFromPdf(deuxColonnes).map((l) => l.montant)).toEqual([1517, 1000, 43.1])
  })
})

describe('soldesDuPdf', () => {
  it('rend les soldes d’ouverture et de clôture, et eux seuls', () => {
    // Ils étaient jusqu'ici jetés au parsing : le chemin PDF n'avait donc aucun moyen de vérifier
    // que le relevé bouclait. Les voici rendus à part, pour `controlerSolde`.
    const lignes = releve(
      'SOLDE AU 01/01/2025 8270,84',
      '15/01/2025 VIR SEPA CPAM MARSEILLE 5675,02',
      '20/01/2025 PRLV URSSAF -1200,00',
      'SOLDE AU 31/12/2025 20023,55',
    )
    expect(soldesDuPdf(lignes)).toEqual([
      { date: '2025-01-01', montant: 8270.84 },
      { date: '2025-12-31', montant: 20023.55 },
    ])
  })

  it('n’emporte aucune opération avec lui', () => {
    // Le miroir du test précédent : ce que `soldesDuPdf` prend, `parseLignesFromPdf` ne doit pas le
    // rendre, et réciproquement. Une ligne comptée des deux côtés fausserait le contrôle.
    const lignes = releve(
      'SOLDE AU 01/01/2025 8270,84',
      '15/01/2025 VIR SEPA CPAM MARSEILLE 5675,02',
      'SOLDE AU 31/12/2025 20023,55',
    )
    expect(parseLignesFromPdf(lignes).map((l) => l.libelle)).toEqual(['VIR SEPA CPAM MARSEILLE'])
    expect(soldesDuPdf(lignes)).toHaveLength(2)
  })

  it('ne reconnaît PAS un solde qui n’écrit pas le mot — limite assumée', () => {
    // Sur le relevé réel du dossier de test, les deux lignes de solde portent le NUMÉRO DE COMPTE en
    // guise de libellé. Le chemin CSV les attrape par un signal structurel (moins de colonnes que les
    // opérations) qui ne survit pas au recollage de pdf.js.
    //
    // Une heuristique textuelle — « aucun mot d'au moins trois lettres » — a été essayée et ÉCARTÉE :
    // confrontée aux données réelles elle attrapait 32 vrais encaissements CPAM, dont un à 14 812 €,
    // pour 2 lignes de solde. Ce test fige le comportement actuel ET la raison de ne pas l'« améliorer »
    // à l'aveugle : mieux vaut un contrôle qui ne tourne pas qu'un import qui perd des recettes.
    const lignes = releve(
      '01/01/2025 02871 073921S 8270,84',
      '25/03/2025 0000001366072490830101250325 14812,01',
      '31/12/2025 02871 073921S 20023,55',
    )
    expect(soldesDuPdf(lignes)).toEqual([])
    // Les trois restent donc des opérations — y compris le vrai encaissement de 14 812,01 €, que
    // l'heuristique écartée aurait supprimé.
    expect(parseLignesFromPdf(lignes).map((l) => l.montant)).toEqual([8270.84, 14812.01, 20023.55])
  })
})

describe('parseLignesFromPdf — mode « tous » (aperçu d’import)', () => {
  it('rend toutes les lignes en marquant celles qui sont des soldes', () => {
    // L'aperçu montre TOUT : c'est ce qui permet à l'opérateur de cocher lui-même les soldes que sa
    // banque n'a pas nommés. Rien n'est caché, rien n'est jeté avant qu'il ait vu.
    const lignes = releve(
      'SOLDE AU 01/01/2025 8270,84',
      '15/01/2025 VIR SEPA CPAM MARSEILLE 5675,02',
      'SOLDE AU 31/12/2025 20023,55',
    )
    // Le drapeau et le montant, pas le libellé : celui-ci se lit ENTRE la date et le montant, or
    // « SOLDE AU » est écrit avant la date — il ne survit donc pas au découpage, et c'est sans
    // importance puisque la ligne ne s'importe pas.
    expect(parseLignesFromPdf(lignes, 'signe', 'tous').map((l) => [l.montant, l.estSolde])).toEqual([
      [8270.84, true],
      [5675.02, false],
      [20023.55, true],
    ])
  })

  it('marque « false » un solde que la banque n’a pas nommé — à l’opérateur de cocher', () => {
    // Le relevé réel du dossier de test : les lignes de solde portent le numéro de compte. Aucune
    // heuristique fiable ne les distingue d'un encaissement CPAM (voir soldesDuPdf), donc elles
    // arrivent décochées et l'écran demande explicitement de les désigner.
    const lignes = releve(
      '01/01/2025 02871 073921S 8270,84',
      '25/03/2025 0000001366072490830101250325 14812,01',
    )
    expect(parseLignesFromPdf(lignes, 'signe', 'tous').every((l) => l.estSolde === false)).toBe(true)
  })

  it('ne pose le drapeau que dans ce mode', () => {
    // En mode 'operations', `estSolde` n'a aucun sens : les soldes ont déjà été retirés. Le laisser
    // traîner à `false` inviterait à s'y fier là où il ne veut rien dire.
    const lignes = releve('15/01/2025 VIR SEPA CPAM 5675,02')
    expect(parseLignesFromPdf(lignes).every((l) => l.estSolde === undefined)).toBe(true)
  })
})

// UN MONTANT ILLISIBLE S'ÉCARTE ET SE COMPTE, JAMAIS EN SILENCE (R1-colle, 01/01/2027). Depuis nl-19#1, un signe collé à une
// lettre (« FRAIS-12,50 ») ne se lit plus — ni +12,50 ni −12,50, à raison —, mais la ligne datée disparaissait de l'aperçu sans
// rien dire : le relevé ne bouclait plus et rien ne disait pourquoi. Elle est rendue en mode « tous », montant nul et marqué
// illisible, pour que l'aperçu la montre, que l'opérateur saisisse le montant à la main, et qu'`operationsDuPdf` la compte à part.
describe('parseLignesFromPdf — une ligne datée au montant illisible (R1-colle)', () => {
  const tous = (...textes: string[]) => parseLignesFromPdf(releve(...textes), 'signe', 'tous')

  it('le signe collé à une lettre : la ligne est rendue, montant nul et marqué illisible, son texte entier en libellé', () => {
    expect(tous('05/01/26 FRAIS-12,50', '06/01/26 FRAIS\u201312,50', '07/01/26 X 1.23.456,78')).toEqual([
      { date: '2026-01-05', libelle: 'FRAIS-12,50', montant: 0, estSolde: false, soldeATrancher: false, montantIllisible: true },
      { date: '2026-01-06', libelle: 'FRAIS\u201312,50', montant: 0, estSolde: false, soldeATrancher: false, montantIllisible: true },
      { date: '2026-01-07', libelle: 'X 1.23.456,78', montant: 0, estSolde: false, soldeATrancher: false, montantIllisible: true },
    ])
  })

  it('ni une ligne sans date, ni une date en fin de ligne, ni une ligne sans rien en forme de montant, ni un solde', () => {
    expect(tous('FRAIS-12,50', '05/01/26 VIR REF-12', 'Relevé du 01.01.26 au 31.01.26', '05/01/26 CB 12,5%', 'SOLDE AU 31/01/26 X-1,00')).toEqual([])
  })

  it('hors du mode « tous », rien ne change : la ligne n’est pas une opération', () => {
    expect(operations(releve('05/01/26 FRAIS-12,50'))).toEqual([])
    expect(soldesDuPdf(releve('05/01/26 FRAIS-12,50'))).toEqual([])
  })

  it('en Débit / Crédit aussi, sans déplacer la frontière des colonnes', () => {
    const lignes: LignePdf[] = [
      { texte: '05/01/26 PRLV URSSAF 517,00', xFin: 400 },
      { texte: '06/01/26 FRAIS-12,50', xFin: 900 },
      { texte: '08/01/26 VIR CPAM 250,00', xFin: 500 },
    ]
    expect(parseLignesFromPdf(lignes, 'debit_credit', 'tous').map((l) => [l.montant, l.montantIllisible ?? false]))
      .toEqual([[-517, false], [0, true], [250, false]])
  })

  it('`operationsDuPdf` la compte à part, ne l’importe pas, et le contrôle du relevé la voit manquer', () => {
    const apercu = tous('SOLDE AU 31/12/25 100,00', '05/01/26 VIR CPAM 50,00', '06/01/26 FRAIS-12,50', 'SOLDE AU 31/01/26 137,50')
    const lecture = operationsDuPdf(apercu, '2026-02-15')
    expect(lecture.operations.map((o) => o.montant)).toEqual([50])
    expect([lecture.illisibles, lecture.nulles]).toEqual([1, 0])
    expect(controlerSolde(lecture.soldesDuControle, lecture.operations)).toMatchObject({ coherent: false })
    // Le montant saisi à la main dans l'aperçu : la ligne s'importe, et le relevé boucle.
    const corrige = apercu.map((l) => (l.montantIllisible ? { ...l, montant: -12.5 } : l))
    const relu = operationsDuPdf(corrige, '2026-02-15')
    expect([relu.operations.map((o) => o.montant), relu.illisibles]).toEqual([[50, -12.5], 0])
    expect(controlerSolde(relu.soldesDuControle, relu.operations)).toMatchObject({ coherent: true, ecart: 0 })
    // Cochée « solde » sans montant saisi, elle ne donne pas un solde de zéro au contrôle.
    const cochee = operationsDuPdf(apercu.map((l) => (l.montantIllisible ? { ...l, estSolde: true } : l)), '2026-02-15')
    expect([cochee.soldes.length, cochee.illisibles]).toEqual([2, 1])
  })

  it('l’aperçu les nomme par leur date et leur texte, accordées, et se tait quand le montant est saisi', () => {
    expect(phraseDesMontantsIllisiblesDuPdf(tous('05/01/26 VIR CPAM 50,00', '06/01/26 FRAIS-12,50'))).toBe(
      '1 ligne datée dont le montant ne se lit pas, et qu’aucune lecture ne devine : 06/01/2026 — « FRAIS-12,50 ». Saisissez le '
      + 'montant à la main dans le tableau, ou retirez la ligne : tant qu’il manque, elle ne s’importe pas, et le contrôle du relevé '
      + 'la voit manquer.')
    const sept = tous(...[1, 2, 3, 4, 5, 6, 7].map((j) => `0${j}/01/26 FRAIS-1${j},50`))
    const phrase = phraseDesMontantsIllisiblesDuPdf(sept) ?? ''
    expect(phrase.startsWith('7 lignes datées dont')).toBe(true)
    expect(phrase).toContain('05/01/2026 — « FRAIS-15,50 » ; et 2 autres. ')
    expect(phrase).toContain('elles ne s’importent pas, et le contrôle du relevé les voit manquer.')
    expect(phraseDesMontantsIllisiblesDuPdf(sept.map((l) => ({ ...l, montant: -1 })))).toBeNull()
    expect(phraseDesMontantsIllisiblesDuPdf(tous('05/01/26 VIR CPAM 50,00'))).toBeNull()
  })
})

describe('Filet du 01/01/2027 — le seuil des deux colonnes et le libellé d’une date trouvée ailleurs (filet-releve-pdf#2, #3)', () => {
  it('le seuil sépare dès un écart de 28 unités, jamais en deçà', () => {
    // Débits de 430 à 450, crédits de 490 à 510 : le plus grand écart est 40 (450 → 490), le seuil au milieu, 470.
    expect(seuilDeuxColonnes([430, 440, 450, 490, 500, 510])).toBe(470)
    // Une seule colonne au désalignement de 20 unités : pas deux colonnes.
    expect(seuilDeuxColonnes([430, 450])).toBeNull()
    // À la borne : 28 sépare (au milieu, 414), 27,5 non.
    expect(seuilDeuxColonnes([400, 428])).toBe(414)
    expect(seuilDeuxColonnes([400, 427.5])).toBeNull()
  })

  it('de bout en bout : un crédit à 40 unités à droite du débit se lit en crédit', () => {
    const lignes: LignePdf[] = [{ texte: '05/01/2026 PRLV URSSAF 1517,00', xFin: 430 }, { texte: '15/01/2026 VIR SEPA CPAM 5675,02', xFin: 470 }]
    expect(parseLignesFromPdf(lignes, 'debit_credit').map((l) => l.montant)).toEqual([-1517, 5675.02])
  })

  it('une date précédée d’un code d’opération : le libellé commence après elle', () => {
    expect(operations(releve('OP 44 12/03/2026 VIREMENT CPAM 45,20'))).toEqual([{ date: '2026-03-12', libelle: 'VIREMENT CPAM', montant: 45.2 }])
  })
})
