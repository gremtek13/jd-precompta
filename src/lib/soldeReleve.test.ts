import { describe, expect, it } from 'vitest'
import { controlerSolde, lignesDeSolde, natureDuLibelle, phraseDuReleveQuiNeBouclePas } from './soldeReleve'
import { formatMoney } from './format'
import type { ColumnMapping } from './csv'

const mapping: ColumnMapping = { colDate: 0, colMontant: 1, colLibelle: 4, hasHeader: false }

// Extrait fidèle du premier relevé réel : les opérations ont huit colonnes, les deux lignes de solde
// quatre, et elles portent le numéro de compte en guise de libellé — le mot « solde » n'apparaît
// nulle part.
const releveReel = [
  ['01/01/2025', '8270,84', '', '02871 073921S'],
  ['06/01/2025', '-38,4', 'Virement', '', 'PRLV SEPA TRANSMEDICAL', '', '', ''],
  ['05/02/2025', '-198', 'Virement', '', 'PRLV SEPA TRANSMEDICAL', '', '', ''],
  ['27/08/2025', '60', 'Virement', '', '', 'ASSISTANCE PUBLIQUE', '', ''],
  ['31/12/2025', '20023,55', '', '02871 073921S'],
]

describe('lignesDeSolde', () => {
  it('repère les lignes de solde qui n’écrivent jamais le mot « solde »', () => {
    // Le cas réel : rien dans le texte ne les distingue, mais la banque produit un enregistrement
    // plus court parce qu'elle n'a ni type d'opération ni libellé à y mettre.
    const trouvees = lignesDeSolde(releveReel, mapping)
    expect(trouvees.map((l) => l.index)).toEqual([0, 4])
    expect(trouvees.every((l) => l.motif === 'ligne plus courte que les opérations')).toBe(true)
  })

  it('repère aussi celles qui le disent', () => {
    const trouvees = lignesDeSolde([
      ['01/01/2025', '1000', 'x', '', 'SOLDE AU 01/01/2025', ''],
      ['06/01/2025', '-38,4', 'Virement', '', 'PRLV SEPA TRANSMEDICAL', ''],
      ['31/12/2025', '961,6', 'x', '', 'Nouveau solde', ''],
    ], mapping)
    expect(trouvees.map((l) => l.index)).toEqual([0, 2])
    expect(trouvees.every((l) => l.motif === 'libellé de solde')).toBe(true)
  })

  it('ne prend pas « soldes » dans un nom de commerçant pour un solde', () => {
    // « SOLDERIE » ou « LES SOLDES DU PORT » ne doivent pas faire disparaître une vraie dépense :
    // la limite de mot évite ça pour le premier, et le second reste un vrai risque assumé — c'est
    // pour ça que l'appelant propose au lieu d'exclure tout seul.
    const trouvees = lignesDeSolde([
      ['06/01/2025', '-38,4', 'Carte', '', 'CB SOLDERIE DU PORT', ''],
      ['07/01/2025', '-12', 'Carte', '', 'CB BOULANGERIE', ''],
    ], mapping)
    expect(trouvees).toEqual([])
  })

  it('prend la largeur la PLUS FRÉQUENTE, pas la plus grande', () => {
    // Une seule ligne anormalement longue ne doit pas faire passer toutes les autres pour des soldes.
    const trouvees = lignesDeSolde([
      ['06/01/2025', '-38,4', 'Virement', '', 'A', ''],
      ['07/01/2025', '-12', 'Carte', '', 'B', ''],
      ['08/01/2025', '-15', 'Carte', '', 'C', ''],
      ['09/01/2025', '-15', 'Carte', '', 'D', '', 'colonne en trop'],
    ], mapping)
    expect(trouvees).toEqual([])
  })

  it('ne trouve rien sur un relevé homogène', () => {
    expect(lignesDeSolde([
      ['06/01/2025', '-38,4', 'Virement', '', 'A', ''],
      ['07/01/2025', '-12', 'Carte', '', 'B', ''],
    ], mapping)).toEqual([])
  })

  it('tient un tableau vide', () => {
    expect(lignesDeSolde([], mapping)).toEqual([])
  })

  // Relecture adverse du 12/12/2026 : un débit qui s'arrête après son montant, sans la cellule vide du crédit (« 05/01/2026;CB
  // PHARMACIE;12,50 » parmi des crédits « 06/01/2026;VIR;;45,00 »), était plus court qu'eux dès que les crédits étaient les
  // plus nombreux, et pris pour un solde : la dépense ne s'importait pas. Il porte sa date, son libellé et son montant ; ce qui
  // lui manque, la colonne du crédit, il n'en a pas besoin. Une ligne de solde, elle, n'a pas de libellé (le relevé réel).
  it('ne prend pas pour un solde un débit qui omet la cellule vide du crédit', () => {
    const debitCredit: ColumnMapping = { colDate: 0, colLibelle: 1, colMontant: 2, autresMontants: [2, 3], hasHeader: true }
    expect(lignesDeSolde([
      ['05/01/2026', 'CB PHARMACIE', '12,50'],
      ['06/01/2026', 'VIR PATIENT A', '', '45,00'],
      ['07/01/2026', 'VIR PATIENT B', '', '50,00'],
      ['08/01/2026', 'VIR PATIENT C', '', '60,00'],
    ], debitCredit)).toEqual([])
    // Une ligne plus courte qui n'a pas de libellé reste un solde.
    expect(lignesDeSolde([
      ['01/01/2026', '', '1000,00'],
      ['06/01/2026', 'VIR PATIENT A', '', '45,00'],
      ['07/01/2026', 'VIR PATIENT B', '', '50,00'],
    ], { ...debitCredit, colLibelle: 3, colMontant: 1, autresMontants: [1, 2] }).map((l) => l.index)).toEqual([0])
  })
})

describe('controlerSolde', () => {
  it('confirme un relevé qui boucle', () => {
    const c = controlerSolde(
      [{ date: '2025-01-01', montant: 1000 }, { date: '2025-12-31', montant: 1200 }],
      [{ montant: 500 }, { montant: -300 }],
    )
    expect(c).toMatchObject({ attendu: 1200, ecart: 0, coherent: true })
  })

  it('chiffre l’écart d’un relevé qui ne boucle pas', () => {
    // Le cas réel : le relevé porte plus d'entrées que le solde de clôture ne le justifie, donc il
    // manque des sorties. C'est ce qu'un cabinet doit savoir avant de bâtir une comptabilité dessus.
    const c = controlerSolde(
      [{ date: '2025-01-01', montant: 8270.84 }, { date: '2025-12-31', montant: 20023.55 }],
      [{ montant: 17111.71 }],
    )
    expect(c).toMatchObject({ attendu: 25382.55, ecart: 5359, coherent: false })
  })

  it('remet les soldes dans l’ordre des dates, quel que soit l’ordre du fichier', () => {
    const c = controlerSolde(
      [{ date: '2025-12-31', montant: 1200 }, { date: '2025-01-01', montant: 1000 }],
      [{ montant: 200 }],
    )
    expect(c).toMatchObject({ soldeInitial: 1000, soldeFinal: 1200, coherent: true })
  })

  // IMPORT-CENTIME-Q1 (A) : un relevé n'a pas d'arrondi. L'ancienne tolérance de 0,01 € disait « cohérent » un relevé auquel
  // manquait une opération d'un centime ; l'écart est désormais nul, compté en centimes entiers.
  it('refuse un écart d’un centime, dans les deux sens (IMPORT-CENTIME-Q1)', () => {
    const enPlus = controlerSolde(
      [{ date: '2025-01-01', montant: 1000 }, { date: '2025-12-31', montant: 1200.01 }],
      [{ montant: 200 }],
    )
    expect(enPlus).toMatchObject({ attendu: 1200, ecart: -0.01, coherent: false })

    const enMoins = controlerSolde(
      [{ date: '2025-01-01', montant: 1000 }, { date: '2025-12-31', montant: 1199.99 }],
      [{ montant: 200 }],
    )
    expect(enMoins).toMatchObject({ attendu: 1200, ecart: 0.01, coherent: false })

    const manquant = controlerSolde(
      [{ date: '2025-01-01', montant: 1000 }, { date: '2025-12-31', montant: 1199 }],
      [{ montant: 200 }],
    )
    expect(manquant).toMatchObject({ ecart: 1, coherent: false })
  })

  it('compte en centimes entiers : mille opérations de 0,07 € et un remboursement de 0,03 € bouclent au centime près', () => {
    // 1 000 × 0,07 = 70,00 ; − 0,03 ; en flottants, la somme dérive de quelques 1e-13, et l'égalité stricte la verrait.
    const mouvements = [...Array.from({ length: 1000 }, () => ({ montant: 0.07 })), { montant: -0.03 }]
    const juste = controlerSolde([{ date: '2025-01-01', montant: 12.34 }, { date: '2025-12-31', montant: 82.31 }], mouvements)
    expect(juste).toMatchObject({ sommeMouvements: 69.97, attendu: 82.31, ecart: 0, coherent: true })
    expect(Object.is(juste?.ecart, 0)).toBe(true)
    // La même année à laquelle manque une seule opération de 0,07 € : sept centimes d'écart, jamais « cohérent ».
    const incomplet = controlerSolde([{ date: '2025-01-01', montant: 12.34 }, { date: '2025-12-31', montant: 82.31 }], mouvements.slice(1))
    expect(incomplet).toMatchObject({ sommeMouvements: 69.9, attendu: 82.24, ecart: -0.07, coherent: false })
  })

  it('un débit de 0,01 € manquant au fichier rend le relevé incohérent', () => {
    const c = controlerSolde(
      [{ date: '2025-03-01', montant: 250.5 }, { date: '2025-03-31', montant: 300.49 }],
      [{ montant: 50 }],
    )
    expect(c).toMatchObject({ attendu: 300.5, ecart: 0.01, coherent: false })
  })

  it('refuse de conclure sans les deux soldes', () => {
    // Un seul solde ne permet aucun contrôle. Rendre « cohérent » serait un faux résultat rassurant.
    expect(controlerSolde([{ date: '2025-01-01', montant: 1000 }], [{ montant: 200 }])).toBeNull()
    expect(controlerSolde([], [{ montant: 200 }])).toBeNull()
    expect(controlerSolde(
      [{ date: '2025-01-01', montant: 1 }, { date: '2025-06-30', montant: 2 }, { date: '2025-12-31', montant: 3 }],
      [],
    )).toBeNull()
  })

  it('gère l’accumulation flottante sans faire apparaître un faux écart', () => {
    // 0,1 + 0,2 ≠ 0,3 en flottant : sans arrondi, un relevé qui boucle serait signalé incohérent.
    const c = controlerSolde(
      [{ date: '2025-01-01', montant: 0 }, { date: '2025-12-31', montant: 0.3 }],
      [{ montant: 0.1 }, { montant: 0.2 }],
    )
    expect(c?.coherent).toBe(true)
    expect(c?.ecart).toBe(0)
  })
})

describe('controlerSolde — dates des soldes', () => {
  it('rend les dates d’ouverture et de clôture, dans l’ordre chronologique', () => {
    // C'est ce qui permet de dire QUEL relevé ne boucle pas, une fois le contrôle conservé en base
    // et relu des mois plus tard : sans elles, l'écran n'aurait qu'un montant sans période.
    // Les soldes sont fournis à l'envers exprès — la fonction les trie, elle ne suppose pas l'ordre.
    const c = controlerSolde(
      [{ date: '2025-12-31', montant: 20023.55 }, { date: '2025-01-01', montant: 8270.84 }],
      [{ montant: 100 }],
    )
    expect(c?.dateInitiale).toBe('2025-01-01')
    expect(c?.dateFinale).toBe('2025-12-31')
  })
})

describe('phraseDuReleveQuiNeBouclePas', () => {
  // Les montants comme l'écran les écrit, jamais `toFixed` (« 1000.00 € ») ; l'écart en valeur absolue, dans les deux sens.
  it('dit les quatre montants et l’écart en euros écrits à la française', () => {
    const controle = controlerSolde([{ date: '2025-06-01', montant: 1000 }, { date: '2025-06-30', montant: 1050 }], [{ montant: -100 }, { montant: 250 }])
    expect(controle?.coherent).toBe(false)
    const phrase = phraseDuReleveQuiNeBouclePas(controle!)
    expect(phrase).toBe(`⚠ Ce relevé ne boucle pas.\nSolde d'ouverture ${formatMoney(1000)} + mouvements ${formatMoney(150)} = ${formatMoney(1150)}, `
      + `alors que le solde de clôture indique ${formatMoney(1050)}.\nÉcart de ${formatMoney(100)} : il manque probablement des opérations dans le fichier.`)
    expect(phrase).not.toMatch(/\d\.\d{2} €/)
  })

  it('dit un écart négatif (une sortie de trop) sans son signe', () => {
    const controle = controlerSolde([{ date: '2025-06-01', montant: 1000 }, { date: '2025-06-30', montant: 1200 }], [{ montant: 150 }])
    expect(phraseDuReleveQuiNeBouclePas(controle!)).toContain(`Écart de ${formatMoney(50)} :`)
  })
})

// Filet du 01/01/2027 : la largeur habituelle à égalité de fréquence, et le pluriel « soldes ».
describe('Filet du 01/01/2027 — les lignes de solde d’un relevé', () => {
  // filet-ofx-enchainement#3 : un mois à deux opérations au format du premier relevé réel (soldes sur quatre colonnes, opérations
  // sur huit) : deux largeurs à égalité, la plus large l'emporte, et les deux soldes restent des soldes (8 270,84 − 38,40 + 60,00 =
  // 8 292,44 €), jamais 16 563,28 € de crédits.
  it('à égalité de fréquence, la largeur habituelle est la plus large', () => {
    const trouvees = lignesDeSolde([
      ['01/12/2026', '8270,84', '', '02871 073921S'],
      ['06/12/2026', '-38,4', 'Virement', '', 'PRLV SEPA TRANSMEDICAL', '', '', ''],
      ['27/12/2026', '60', 'Virement', '', '', 'ASSISTANCE PUBLIQUE', '', ''],
      ['31/12/2026', '8292,44', '', '02871 073921S'],
    ], mapping)
    expect(trouvees).toEqual([
      { index: 0, motif: 'ligne plus courte que les opérations' }, { index: 3, motif: 'ligne plus courte que les opérations' },
    ])
    const controle = controlerSolde([{ date: '2026-12-01', montant: 8270.84 }, { date: '2026-12-31', montant: 8292.44 }],
      [{ montant: -38.4 }, { montant: 60 }])
    expect(controle).toMatchObject({ attendu: 8292.44, ecart: 0, coherent: true })
  })

  // filet-ofx-enchainement#4 : « soldes » au pluriel dit un solde comme « solde ».
  it('« SOLDES » au pluriel : un solde quand tout le reste en a la forme, à trancher sinon', () => {
    expect(natureDuLibelle('SOLDES AU 31/12/2026')).toBe('solde')
    expect(natureDuLibelle('LES SOLDES DU PORT')).toBe('a trancher')
    expect(natureDuLibelle('CB SOLDERIE DU PORT')).toBe('operation')
  })
})
