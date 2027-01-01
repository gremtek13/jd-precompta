import { describe, expect, it } from 'vitest'
import { ReleveEnBase, releveDuMois, tirerLAnnee } from '../test/repetitionTiree'
import { decoderReleve, lireReleveOfxQif, REGLAGE_OFX_QIF } from './releveOfxQif'
import { AUCUNE_DECISION, interpreterReleve, partagerParMultiplicite, signatureMouvement, type MouvementSigne } from './importReleve'
import { periodesCouvertes, relireLesControles, type ControleARelire, type PeriodeCouverte } from './couvertureRelue'
import { partDuCompte, type CompteDuReleve } from './importParCompte'
import {
  compatibilite, DEBUT_COMMUN_DU_NAME, DEBUT_COMMUN_MINIMAL, JUMEAUX_A_L_IMPORT_PREVUS, libelleNormalise, ligneDUnJumeau, partagerAvecLesJumeaux,
  phraseDesJumeaux, phraseDesJumeauxRetenus, rangsChanges, rangsDesChoix,
} from './jumeauxALImport'
import type { ControleSolde } from './soldeReleve'

const m = (date: string, libelle: string, montant: number, source_fichier: string | null = 'releve.csv') =>
  ({ date, libelle, montant, source_fichier })
const JUIN: PeriodeCouverte[] = [{ debut: '2025-06-01', fin: '2025-06-30' }]
const AUCUN = new Set<number>()

describe('JUMEAUX_A_L_IMPORT_PREVUS', () => {
  it('est levé (JUMEAUX-Q1 (A), 20/12/2026) : un jumeau probable décoché et listé, recochable ligne par ligne', () => {
    expect(JUMEAUX_A_L_IMPORT_PREVUS).toBe(true)
  })
})

describe('compatibilite', () => {
  it('égaux une fois normalisés (accents, casse, ponctuation, espaces)', () => {
    expect(libelleNormalise('  Prlv  SEPA — Échéance/prêt ')).toBe('PRLV SEPA ECHEANCE PRET')
    expect(compatibilite('Prlv sepa échéance prêt', 'PRLV SEPA ECHEANCE PRET')).toBe('egaux')
  })
  it('le NAME d’un OFX tronqué à 32 caractères se retrouve dans le libellé entier du CSV', () => {
    const entier = 'PRLV SEPA URSSAF FICTIVE COTISATIONS PROVISIONNELLES'
    expect(compatibilite(entier.slice(0, 32), entier)).toBe('inclus')
    // Le NAME tronqué puis le MEMO (`libelleDe` de lib/releveOfxQif.ts) : un même début, au-delà de seize caractères.
    expect(compatibilite(`${entier.slice(0, 32)} — REF 0042`, entier)).toBe('debut_commun')
  })
  it('les mots d’une autre forme d’export autour du même libellé', () => {
    expect(compatibilite('PHARMACIE FICTIVE', 'CARTE X1234 12/06 PHARMACIE FICTIVE')).toBe('inclus')
  })
  it('un autre tiers n’est pas compatible, même sous les mêmes mots de la banque', () => {
    expect(compatibilite('CB PHARMACIE FICTIVE', 'CB BOULANGERIE FICTIVE')).toBeNull()
    expect(compatibilite('PRLV SEPA URSSAF FICTIVE', 'PRLV SEPA CARMF FICTIVE')).toBeNull()
    // Un libellé court ne se retrouve pas « dans » un autre : « CB » est partout.
    expect(compatibilite('CB', 'CB PHARMACIE FICTIVE')).toBeNull()
    expect(compatibilite('', 'CB PHARMACIE FICTIVE')).toBeNull()
  })
  // Mesuré à la relecture adverse du 19/12/2026 : sur 28 libellés DISTINCTS qu'un praticien de santé voit le même jour au même
  // montant (fictifs, aux formes publiques des banques), seize caractères de début commun en rapprochaient 16 paires sur 378 —
  // toutes de deux tiers ou de deux opérations différentes : les mots de la banque dépassent seize caractères (« PAIEMENT PAR CARTE
  // X1234 », vingt-cinq), et deux virements de l'assurance maladie ne diffèrent que par leur référence.
  it('deux tiers, ou deux références, sous les mêmes mots de la banque ne sont jamais compatibles', () => {
    const paires: [string, string][] = [
      ['VIR SEPA CPAM DES BOUCHES DU RHONE REF 2025061200001', 'VIR SEPA CPAM DES BOUCHES DU RHONE REF 2025061200002'],
      ['VIR SEPA CPAM DU VAR PAIEMENT LOT 0412', 'VIR SEPA CPAM DU VAR PAIEMENT LOT 0413'],
      ['VIREMENT DE CPAM BOUCHES DU RHONE NOEMIE 123456', 'VIREMENT DE CPAM BOUCHES DU RHONE NOEMIE 123457'],
      ['VIR SEPA MUTUELLE FICTIVE SANTE TIERS PAYANT 0001', 'VIR SEPA MUTUELLE FICTIVE SANTE TIERS PAYANT 0002'],
      ['PRLV SEPA URSSAF PACA COTISATIONS 06/2025', 'PRLV SEPA URSSAF PACA REGULARISATION 2024'],
      ['PRLV SEPA CARPIMKO COTISATION PROVISIONNELLE', 'PRLV SEPA CARPIMKO COTISATION REGULARISATION'],
      ['PAIEMENT PAR CARTE X1234 PHARMACIE CENTRALE 12/06', 'PAIEMENT PAR CARTE X1234 BOULANGERIE DU PORT 12/06'],
      ['PAIEMENT PAR CARTE X1234 PARKING INDIGO 12/06', 'PAIEMENT PAR CARTE X1234 PARKING INDIGO 13/06'],
      ['CARTE X1234 12/06 STATION TOTAL', 'CARTE X1234 12/06 STATION ESSO'],
      ['FACTURE CARTE DU 120625 PHARMACIE CENTRALE CARTE 4974XXXXXXXX1234', 'FACTURE CARTE DU 120625 BOULANGERIE DU PORT CARTE 4974XXXXXXXX1234'],
      ['REMISE CHEQUE N 1234567', 'REMISE CHEQUE N 1234568'],
      ['VIR SEPA RETROCESSION DR FICTIF JUIN', 'VIR SEPA RETROCESSION DR FICTIVE JUIN'],
    ]
    expect(paires.filter(([a, b]) => compatibilite(a, b) !== null)).toEqual([])
  })
  it('le NAME d’un OFX coupé en fin de mot, puis un MEMO sans rapport : le même début, au-delà de 32 caractères', () => {
    const entier = 'PRLV SEPA URSSAF FICTIVE COTISATIONS PROVISIONNELLES'
    expect(compatibilite(`${'PRLV SEPA URSSAF FICTIVE COTISATIONS'.slice(0, 32)} — REF 0042`, entier)).toBe('debut_commun')
    expect(compatibilite('VIR SEPA HONORAIRES FICTIFS DUPONT — REF 0042', 'VIR SEPA HONORAIRES FICTIFS DUPONT JUIN')).toBe('debut_commun')
  })
  it('le seuil du début commun est mordant : quinze caractères ne suffisent pas, seize oui ; coupé entre deux mots, trente-deux', () => {
    expect(DEBUT_COMMUN_MINIMAL).toBe(16)
    expect(compatibilite('ABCDEFGHIJKLMNOP REF', 'ABCDEFGHIJKLMNOPQRS')).toBe('debut_commun') // coupé au milieu d'un mot
    expect(compatibilite('ABCDEFGHIJKLMNO REF', 'ABCDEFGHIJKLMNOQRS')).toBeNull()
    expect(DEBUT_COMMUN_DU_NAME).toBe(32)
    expect(compatibilite(`${'A'.repeat(31)} X`, `${'A'.repeat(31)} Y`)).toBe('debut_commun') // 31 lettres et l'espace : 32
    expect(compatibilite(`${'A'.repeat(30)} X`, `${'A'.repeat(30)} Y`)).toBeNull()
  })
})

describe('partagerAvecLesJumeaux', () => {
  it('sans jumeau, le partage du dédoublonnage d’hier, à l’identique', () => {
    const base = [m('2025-06-02', 'PRLV SEPA FOURNISSEUR', -100), m('2025-06-12', 'CB PHARMACIE', -12.5)]
    const fichier = [m('2025-06-02', 'PRLV SEPA FOURNISSEUR', -100), m('2025-06-05', 'VIR CLIENT DUPONT', 250), m('2025-06-12', 'CB PHARMACIE', -12.5), m('2025-06-12', 'CB PHARMACIE', -12.5)]
    const p = partagerAvecLesJumeaux(fichier, base, JUIN, AUCUN)
    const hier = partagerParMultiplicite(fichier, base)
    expect(p.nouvelles).toEqual(hier.nouvelles)
    expect(p.dejaPresentes).toBe(hier.dejaPresentes)
    expect(p.jumeaux).toEqual([])
    expect(p.retenus).toBe(0)
  })

  it('un jour couvert et un libellé compatible : probable, non importé par défaut, importé si le cabinet le coche', () => {
    const base = [m('2025-06-05', 'PRLV SEPA URSSAF FICTIVE COTISATIONS PROVISIONNELLES', -900)]
    const fichier = [m('2025-06-05', 'PRLV SEPA URSSAF FICTIVE COTISAT', -900, null)]
    const p = partagerAvecLesJumeaux(fichier, base, JUIN, AUCUN)
    expect(p.jumeaux).toEqual([expect.objectContaining({ rang: 0, nature: 'probable', raison: null, importee: false, enBase: base[0] })])
    expect(p.nouvelles).toEqual([])
    expect(p.retenus).toBe(1)
    const coche = partagerAvecLesJumeaux(fichier, base, JUIN, new Set([0]))
    expect(coche.nouvelles).toEqual(fichier)
    expect(coche.retenus).toBe(0)
  })

  it('deux vrais paiements identiques le même jour, un seul déjà en base : un jumeau, possible, et les deux s’importent', () => {
    const base = [m('2025-06-12', 'CB PHARMACIE FICTIVE', -12.5)]
    const fichier = [m('2025-06-12', 'CB PHARMACIE FICT', -12.5), m('2025-06-12', 'CB PHARMACIE FICT', -12.5)]
    const p = partagerAvecLesJumeaux(fichier, base, JUIN, AUCUN)
    expect(p.jumeaux.map((j) => j.rang)).toEqual([0])
    // Le relevé qui couvre le 12/06 porte un paiement, le fichier deux : ils ne concordent pas (relecture adverse du 19/12/2026),
    // l'un des deux ne dit pas tout, et rien ne dit lequel — le jumeau n'est que possible, et s'importe (le cabinet peut le décocher).
    expect(p.jumeaux[0]).toMatchObject({ nature: 'possible', raison: 'releve_different', importee: true })
    expect(p.nouvelles).toEqual(fichier)
    expect(partagerAvecLesJumeaux(fichier, base, JUIN, new Set([0])).nouvelles).toEqual([fichier[1]])
    // Sous le même libellé, le dédoublonnage d'hier les apparie déjà : l'un retrouvé, l'autre importé, aucun jumeau.
    const memes = [m('2025-06-12', 'CB PHARMACIE FICTIVE', -12.5), m('2025-06-12', 'CB PHARMACIE FICTIVE', -12.5)]
    const q = partagerAvecLesJumeaux(memes, base, JUIN, AUCUN)
    expect([q.dejaPresentes, q.jumeaux.length, q.nouvelles.length]).toEqual([1, 0, 1])
  })

  it('les deux paiements en base et le fichier sous un autre libellé : deux jumeaux, un pour un, rien ne s’importe', () => {
    const base = [m('2025-06-12', 'CB PHARMACIE FICTIVE', -12.5), m('2025-06-12', 'CB PHARMACIE FICTIVE', -12.5)]
    const fichier = [m('2025-06-12', 'PAIEMENT CB PHARMACIE FICTIVE', -12.5), m('2025-06-12', 'PAIEMENT CB PHARMACIE FICTIVE', -12.5)]
    const p = partagerAvecLesJumeaux(fichier, base, JUIN, AUCUN)
    expect(p.jumeaux.map((j) => [j.rang, j.nature])).toEqual([[0, 'probable'], [1, 'probable']])
    expect(new Set(p.jumeaux.map((j) => j.enBase)).size).toBe(2)
    expect(p.nouvelles).toEqual([])
    // Un troisième au fichier : la base n'en porte que deux, il s'importe — et le fichier ne concorde plus avec le relevé du 12/06,
    // les deux autres ne sont que possibles (relecture adverse du 19/12/2026).
    const trois = [...fichier, m('2025-06-12', 'PAIEMENT CB PHARMACIE FICTIVE', -12.5)]
    const q = partagerAvecLesJumeaux(trois, base, JUIN, AUCUN)
    expect(q.jumeaux.map((j) => [j.rang, j.nature])).toEqual([[0, 'possible'], [1, 'possible']])
    expect(q.nouvelles).toEqual(trois)
  })

  it('un mouvement d’un autre tiers, même jour et même montant : jamais probable — possible dans un jour couvert, rien ailleurs', () => {
    const base = [m('2025-06-12', 'CB BOULANGERIE FICTIVE', -12.5)]
    const fichier = [m('2025-06-12', 'CB PHARMACIE FICTIVE', -12.5)]
    const couvert = partagerAvecLesJumeaux(fichier, base, JUIN, AUCUN)
    expect(couvert.jumeaux).toEqual([expect.objectContaining({ nature: 'possible', raison: 'libelles_differents', importee: true })])
    expect(couvert.nouvelles).toEqual(fichier)
    expect(couvert.retenus).toBe(0)
    // Le cabinet peut le décocher.
    expect(partagerAvecLesJumeaux(fichier, base, JUIN, new Set([0])).nouvelles).toEqual([])
    const nonCouvert = partagerAvecLesJumeaux(fichier, base, [], AUCUN)
    expect(nonCouvert.jumeaux).toEqual([])
    expect(nonCouvert.nouvelles).toEqual(fichier)
  })

  it('le libellé compatible l’emporte sur l’ordre : chaque opération retrouve son tiers', () => {
    const base = [m('2025-06-12', 'CB BOULANGERIE FICTIVE', -12.5), m('2025-06-12', 'CB PHARMACIE FICTIVE', -12.5)]
    const fichier = [m('2025-06-12', 'PAIEMENT CB PHARMACIE FICTIVE', -12.5), m('2025-06-12', 'PAIEMENT CB BOULANGERIE FICTIVE', -12.5)]
    const p = partagerAvecLesJumeaux(fichier, base, JUIN, AUCUN)
    expect(p.jumeaux.map((j) => [j.operation.libelle, j.enBase.libelle, j.nature])).toEqual([
      ['PAIEMENT CB PHARMACIE FICTIVE', 'CB PHARMACIE FICTIVE', 'probable'],
      ['PAIEMENT CB BOULANGERIE FICTIVE', 'CB BOULANGERIE FICTIVE', 'probable'],
    ])
  })

  it('un relevé non contrôlé en base (aucun jour couvert) : le jumeau n’est que possible, et s’importe', () => {
    const base = [m('2025-06-05', 'PRLV SEPA URSSAF FICTIVE COTISATIONS PROVISIONNELLES', -900, 'sans-soldes.csv')]
    const fichier = [m('2025-06-05', 'PRLV SEPA URSSAF FICTIVE COTISAT', -900)]
    const p = partagerAvecLesJumeaux(fichier, base, [], AUCUN)
    expect(p.jumeaux).toEqual([expect.objectContaining({ nature: 'possible', raison: 'jour_non_couvert', importee: true })])
    expect(p.nouvelles).toEqual(fichier)
  })

  it('le même montant au signe contraire n’est pas un jumeau', () => {
    const p = partagerAvecLesJumeaux([m('2025-06-05', 'VIR FICTIF', 90)], [m('2025-06-05', 'VIR FICTIF REMBOURSE', -90)], JUIN, AUCUN)
    expect(p.jumeaux).toEqual([])
  })

  it('plusieurs comptes : la part du compte seule (`partDuCompte`) — le même mouvement sur l’autre compte n’est jamais un jumeau', () => {
    const compte = (id: string): CompteDuReleve => ({ id, libelle: id, principal: id === 'a', fin_d_identifiant: null, compte: '512000', compte_propre_depuis: null, ouvert_le: null, clos_le: null })
    const lignes = [{ ...m('2025-06-12', 'CB PHARMACIE FICTIVE', -12.5), compte_bancaire_id: 'a' }]
    const surB = partDuCompte(lignes, { cas: 'compte', compte: compte('b'), seul: false })
    const p = partagerAvecLesJumeaux([m('2025-06-12', 'CB PHARMACIE FICT', -12.5)], surB, JUIN, AUCUN)
    expect(p.jumeaux).toEqual([])
    expect(p.nouvelles).toHaveLength(1)
    const surA = partDuCompte(lignes, { cas: 'compte', compte: compte('a'), seul: false })
    expect(partagerAvecLesJumeaux([m('2025-06-12', 'CB PHARMACIE FICT', -12.5)], surA, JUIN, AUCUN).retenus).toBe(1)
  })

  it('les rangs changés se lisent par l’objet de l’opération de l’aperçu', () => {
    const ops = [{ a: 1 }, { a: 2 }, { a: 3 }]
    expect([...rangsChanges(ops, new Set([ops[2], { a: 2 }]))]).toEqual([2])
  })

  // jumeaux-import#1 (relecture adverse du 26/12/2026) : un choix gardé comme « changé » se retournait quand la nature du jumeau
  // changeait sous lui. Le choix gardé est ce que le cabinet veut ; les rangs, là où il diffère du défaut.
  it('le choix du cabinet vaut sous les deux natures : « importer » coché reste coché quand le jumeau passe de probable à possible', () => {
    const operation = m('2025-06-12', 'CB PHARMACIE FICT', -12.5)
    const enBase = [m('2025-06-12', 'CB PHARMACIE FICTIVE', -12.5)]
    const choix = new Map<object, boolean>([[operation, true]])
    // Probable (le jour couvert) : son défaut est de ne pas s'importer ; le choix « importer » le change.
    const probable = partagerAvecLesJumeaux([operation], enBase, JUIN, AUCUN)
    expect(probable.jumeaux.map((j) => [j.nature, j.importee])).toEqual([['probable', false]])
    expect([...rangsDesChoix(probable.jumeaux, [operation], choix)]).toEqual([0])
    expect(partagerAvecLesJumeaux([operation], enBase, JUIN, rangsDesChoix(probable.jumeaux, [operation], choix)).jumeaux[0].importee).toBe(true)
    // Possible (aucun jour couvert) : son défaut est de s'importer ; le même choix ne change rien, la case reste cochée.
    const possible = partagerAvecLesJumeaux([operation], enBase, [], AUCUN)
    expect(possible.jumeaux.map((j) => [j.nature, j.importee])).toEqual([['possible', true]])
    expect([...rangsDesChoix(possible.jumeaux, [operation], choix)]).toEqual([])
    // Hier : le rang « changé » gardé tel quel retournait la case sous la nouvelle nature.
    expect(partagerAvecLesJumeaux([operation], enBase, [], new Set([0])).jumeaux[0].importee).toBe(false)
    // « Ne pas importer » sur un possible : son rang ; sans choix, aucun.
    expect([...rangsDesChoix(possible.jumeaux, [operation], new Map([[operation, false]]))]).toEqual([0])
    expect([...rangsDesChoix(possible.jumeaux, [operation], new Map())]).toEqual([])
  })
})

// LA RELECTURE ADVERSE DU 19/12/2026 : l'argument « un jour couvert par un relevé qui tient porte toutes ses opérations » suppose que
// le fichier date les opérations comme le relevé en base. Le même mois sous deux formats peut les dater autrement : un paiement
// par carte passé au compte le lendemain de l'achat (la date de comptabilisation du CSV) et daté de l'achat (la date en tête de
// ligne d'un PDF, lib/relevePdf.ts).
describe('partagerAvecLesJumeaux — le fichier qui ne date pas comme le relevé (relecture adverse)', () => {
  const MARS: PeriodeCouverte[] = [{ debut: '2025-03-01', fin: '2025-03-31' }]
  const jour = (j: number) => `2025-03-${String(j).padStart(2, '0')}`
  // Un parking à 3,50 € chaque jour du 28 février au 31 mars. Le CSV de mars en base, à la date de comptabilisation (le lendemain) :
  // les passages du 28/02 au 30/03, datés du 01/03 au 31/03 ; le passage du 31/03 est daté du 01/04, hors du relevé de mars.
  const parkingsEnBase = Array.from({ length: 31 }, (_, k) => m(jour(k + 1), 'CB PARKING FICTIF CENTRE', -3.5, 'mars.csv'))
  // Le PDF de mars, à la date de l'achat : les passages du 01/03 au 31/03.
  const parkingsDuPdf = Array.from({ length: 31 }, (_, k) => m(jour(k + 1), 'PAIEMENT CB PARKING FICTIF CENTRE', -3.5, null))
  const virement = m('2025-03-10', 'VIR CLIENT FICTIF', 400, 'mars.csv')

  it('un autre achat par carte change de jour : le fichier ne concorde pas, aucun jumeau probable — le passage du 31/03 n’est pas écarté', () => {
    // Un achat du 14/03 en librairie, compté au 15/03.
    const base = [...parkingsEnBase, virement, m('2025-03-15', 'CB LIBRAIRIE FICTIVE', -27.9, 'mars.csv')]
    const fichier = [...parkingsDuPdf, { ...virement, source_fichier: null }, m('2025-03-14', 'PAIEMENT CB LIBRAIRIE FICTIVE', -27.9, null)]
    const p = partagerAvecLesJumeaux(fichier, base, MARS, AUCUN)
    // Le virement est au même jour sous le même libellé : un double exact. Les 31 parkings retrouvent chacun un parking au même jour.
    expect(p.dejaPresentes).toBe(1)
    expect(p.jumeaux).toHaveLength(31)
    // Hier (le commit relu), tous probables : le passage réel du 31/03, que la base n'a pas (il est au 01/04 du CSV), était écarté.
    expect(p.jumeaux.filter((j) => j.nature === 'probable')).toEqual([])
    expect(p.jumeaux.every((j) => j.raison === 'releve_different' && j.importee)).toBe(true)
    expect(p.nouvelles).toContain(fichier[30])
  })

  it('ce que la règle ne voit pas : SEULS des montants égaux changent de jour — le passage du 31/03 reste écarté (écrit, pas corrigé)', () => {
    const p = partagerAvecLesJumeaux([...parkingsDuPdf, { ...virement, source_fichier: null }], [...parkingsEnBase, virement], MARS, AUCUN)
    expect(p.jumeaux.every((j) => j.nature === 'probable')).toBe(true)
    expect(p.nouvelles).not.toContain(parkingsDuPdf[30])
  })

  it('un relevé qui tient et un fichier qui porte une opération de plus dans ses jours : le jumeau n’est que possible', () => {
    // Le relevé en base tient (rien n'a bougé depuis son import), mais le fichier porte, dans les mêmes jours, un paiement de plus
    // que lui : l'un des deux ne dit pas tout, et rien ne dit lequel.
    const base = [m('2025-06-05', 'PRLV SEPA URSSAF FICTIVE COTISATIONS PROVISIONNELLES', -900)]
    const fichier = [m('2025-06-05', 'PRLV SEPA URSSAF FICTIVE COTISAT', -900, null), m('2025-06-08', 'CB LIBRAIRIE FICTIVE', -27.9, null)]
    const p = partagerAvecLesJumeaux(fichier, base, JUIN, AUCUN)
    expect(p.jumeaux).toEqual([expect.objectContaining({ nature: 'possible', raison: 'releve_different', importee: true })])
    expect(p.nouvelles).toEqual(fichier)
  })

  it('un fichier qui ne recouvre qu’une partie du relevé se juge sur les jours qu’il couvre', () => {
    const base = [m('2025-06-02', 'PRLV SEPA FOURNISSEUR FICTIF', -100), m('2025-06-20', 'PRLV SEPA URSSAF FICTIVE COTISATIONS PROVISIONNELLES', -900)]
    // Du 15/06 au 15/07 : le 02/06 n'est pas dans le fichier, et ne compte pas.
    const fichier = [m('2025-06-20', 'PRLV SEPA URSSAF FICTIVE COTISAT', -900, null), m('2025-07-15', 'VIR CLIENT FICTIF', 400, null)]
    const p = partagerAvecLesJumeaux(fichier, base, JUIN, AUCUN)
    expect(p.jumeaux).toEqual([expect.objectContaining({ nature: 'probable', rang: 0 })])
    expect(p.nouvelles).toEqual([fichier[1]])
  })
})

describe('partagerAvecLesJumeaux — l’appariement ne dépend pas de l’ordre du fichier (relecture adverse)', () => {
  // Deux virements de l'assurance maladie au même jour et au même montant, déjà en base sous deux formes ; le fichier les porte
  // sous la forme de l'un. Le virement 0002 commence comme le 0001 (seize caractères et plus) : pris dans l'ordre du fichier, il
  // prenait le mouvement du 0001, et le 0001, copie exacte, n'était plus que « possible ».
  const B1 = m('2025-06-12', 'VIR SEPA CPAM FICTIVE DES BOUCHES REF 0001', 61.25)
  const B2 = m('2025-06-12', 'VIREMENT ASSURANCE MALADIE 0002', 61.25)
  const F1 = m('2025-06-12', 'VIR SEPA CPAM FICTIVE DES BOUCHES REF 0001 ', 61.25, null)
  const F2 = m('2025-06-12', 'VIR SEPA CPAM FICTIVE DES BOUCHES REF 0002', 61.25, null)
  for (const [nom, fichier] of [['dans l’ordre', [F1, F2]], ['à rebours', [F2, F1]]] as const) {
    it(`${nom} : la copie exacte retrouve son mouvement, et seule elle est probable`, () => {
      const p = partagerAvecLesJumeaux(fichier, [B1, B2], JUIN, AUCUN)
      const de = (f: typeof F1) => p.jumeaux.find((j) => j.operation === f)
      expect(de(F1)).toMatchObject({ enBase: B1, nature: 'probable' })
      expect(de(F2)).toMatchObject({ enBase: B2, nature: 'possible', raison: 'libelles_differents' })
    })
  }
})

describe('les phrases', () => {
  const base = [m('2025-06-05', 'PRLV SEPA URSSAF FICTIVE COTISATIONS PROVISIONNELLES', -900), m('2025-06-12', 'CB BOULANGERIE FICTIVE', -12.5)]
  const fichier = [m('2025-06-05', 'PRLV SEPA URSSAF FICTIVE COTISAT', -900, null), m('2025-06-12', 'CB PHARMACIE FICTIVE', -12.5, null)]
  const p = partagerAvecLesJumeaux(fichier, base, JUIN, AUCUN)
  const espaces = (t: string | null) => t?.replace(/[\u202f\u00a0]/g, ' ') ?? null

  it('l’aperçu dit les probables et les possibles, accordés, avant le clic', () => {
    expect(phraseDesJumeaux([])).toBeNull()
    expect(phraseDesJumeaux(p.jumeaux)).toBe('Une opération de ce fichier est probablement déjà au relevé sous un autre libellé : même jour '
      + 'et même montant qu’un mouvement de ce compte, un libellé compatible, et un jour qu’un relevé contrôlé couvre déjà et qui tient. '
      + 'Elle ne s’importera pas, sauf si vous cochez « Importer quand même ». Une opération de ce fichier a le jour et le montant d’un '
      + 'mouvement déjà au relevé, sans que rien ne prouve que ce soit le même (libellés différents, jour qu’aucun relevé contrôlé ne '
      + 'couvre, ou fichier qui ne porte pas les mêmes opérations que le relevé contrôlé de ce jour) : elle s’importera, sauf si vous décochez « Importer ». Chacune ne retrouve qu’un mouvement : deux paiements identiques '
      + 'le même jour restent deux opérations.')
    const deux = partagerAvecLesJumeaux([fichier[0], fichier[0]], [base[0], base[0]], JUIN, AUCUN)
    expect(phraseDesJumeaux(deux.jumeaux)).toMatch(/^2 opérations de ce fichier sont probablement .* Elles ne s’importeront pas/)
  })

  it('chaque ligne nomme l’opération, le mouvement qu’elle retrouve, son fichier et le doute', () => {
    expect(espaces(ligneDUnJumeau(p.jumeaux[0]))).toBe('05/06/2025 — « PRLV SEPA URSSAF FICTIVE COTISAT » — -900,00 € ; déjà au relevé : '
      + '« PRLV SEPA URSSAF FICTIVE COTISATIONS PROVISIONNELLES » (« releve.csv »)')
    expect(espaces(ligneDUnJumeau(p.jumeaux[1]))).toMatch(/« CB BOULANGERIE FICTIVE » \(« releve\.csv »\) — libellés différents$/)
  })

  it('l’alerte de fin d’import compte les jumeaux non importés', () => {
    expect(phraseDesJumeauxRetenus(0)).toBeNull()
    expect(phraseDesJumeauxRetenus(1)).toBe('1 opération déjà au relevé sous un autre libellé, non importée')
    expect(phraseDesJumeauxRetenus(24)).toBe('24 opérations déjà au relevé sous un autre libellé, non importées')
  })
})

// LA RÉPÉTITION, VARIANTE A2 (src/test/repetitionTiree.ts, `avrilReimporte` ; outils/repetition/enBase.mts) : l'année tirée
// importée mois par mois en CSV (chaque mois ses deux soldes : un relevé contrôlé), puis avril une seconde fois en OFX, chaque
// libellé « tronqué » comme la variante l'écrit (`${libelle.toUpperCase().slice(0, 16)} OFX`).
describe('la répétition, avril réimporté en OFX (variante a2)', () => {
  const annee = tirerLAnnee(20251231)
  const enBase = new ReleveEnBase()
  for (let mois = 1; mois <= 12; mois++) enBase.importer(`releve-2025-${mois}.csv`, releveDuMois(annee, mois, 'csv'))
  const controle = (id: string, k: ControleSolde): ControleARelire => ({
    id, coherent: k.coherent, periode_debut: k.dateInitiale, periode_fin: k.dateFinale, solde_initial: k.soldeInitial,
    solde_final: k.soldeFinal, somme_mouvements: k.sommeMouvements, convention_du_solde: null,
  })
  const controles = [...enBase.controles].map(([nom, k]) => controle(nom, k))
  const ofxDAvril = releveDuMois(annee, 4, 'ofx').replace(/<NAME>(.*)/g, (_, l: string) => `<NAME>${l.toUpperCase().slice(0, 16)} OFX`)
  const lu = lireReleveOfxQif(decoderReleve(new TextEncoder().encode(ofxDAvril)).texte)
  if (!lu || lu.refus !== null) throw new Error('OFX refusé')
  const avril = interpreterReleve(lu.lignes, REGLAGE_OFX_QIF, AUCUNE_DECISION, [], '2099-12-31').operations
  const deLaBase = annee.mouvements.filter((x) => x.date.startsWith('2025-04'))

  it('les douze relevés CSV tiennent et couvrent l’année entière', () => {
    expect(controles).toHaveLength(12)
    expect(relireLesControles(controles, enBase.lignes).every((r) => r.tient)).toBe(true)
    expect(periodesCouvertes(controles, enBase.lignes)).toEqual([{ debut: '2025-01-01', fin: '2025-12-31' }])
  })

  it('hier : aucun mouvement d’avril n’est reconnu, tous entreraient deux fois, et avril ne tiendrait plus', () => {
    const hier = partagerParMultiplicite(avril, enBase.lignes)
    expect(hier.dejaPresentes).toBe(0)
    expect(hier.nouvelles).toHaveLength(deLaBase.length)
    const apres = [...enBase.lignes, ...hier.nouvelles]
    expect(relireLesControles(controles, apres).filter((r) => !r.tient).map((r) => r.controle.id)).toEqual(['releve-2025-4.csv'])
  })

  it('levé : chacun est un jumeau de son original, probable sauf un libellé coupé entre deux mots, et seul celui-là s’importe', () => {
    const p = partagerAvecLesJumeaux(avril, enBase.lignes, periodesCouvertes(controles, enBase.lignes), AUCUN)
    expect(p.jumeaux).toHaveLength(deLaBase.length)
    // Un pour un, et chacun retrouve le mouvement dont il est la copie (le libellé original, au même jour et au même montant).
    expect(new Set(p.jumeaux.map((j) => j.enBase)).size).toBe(deLaBase.length)
    expect(p.jumeaux.every((j) => j.operation.libelle === `${j.enBase.libelle.toUpperCase().slice(0, 16)} OFX`)).toBe(true)
    // La variante coupe à SEIZE caractères (un vrai NAME d'OFX, à trente-deux) : « VIR FOURNISSEUR  OFX » est coupé entre deux mots,
    // suivi d'un mot sans rapport, et seize caractères de début commun entre deux mots ne rapprochent plus deux libellés (relecture
    // adverse du 19/12/2026 : « PAIEMENT PAR CARTE X1234 » en a vingt-cinq) — possible, et importé, avril ne tient plus de son montant.
    const possibles = p.jumeaux.filter((j) => j.nature === 'possible')
    expect(possibles.map((j) => [j.operation.libelle, j.raison])).toEqual([['VIR FOURNISSEUR  OFX', 'libelles_differents']])
    expect(p.nouvelles).toEqual(possibles.map((j) => j.operation))
    const relus = relireLesControles(controles, [...enBase.lignes, ...p.nouvelles])
    expect(relus.filter((r) => !r.tient)).toEqual([expect.objectContaining({ controle: expect.objectContaining({ id: 'releve-2025-4.csv' }),
      ecartCentimes: Math.round(possibles[0].operation.montant * 100) })])
    // Décoché par le cabinet, rien ne s'importe, et chaque relevé tient.
    const decoche = partagerAvecLesJumeaux(avril, enBase.lignes, periodesCouvertes(controles, enBase.lignes), new Set(possibles.map((j) => j.rang)))
    expect(decoche.nouvelles).toEqual([])
    expect(relireLesControles(controles, [...enBase.lignes, ...decoche.nouvelles]).every((r) => r.tient)).toBe(true)
    // Un jumeau coché « importer quand même » défait avril, de son montant : la carte « ne tient plus » le dira.
    const premier = p.jumeaux.find((j) => j.nature === 'probable')
    if (!premier) throw new Error('aucun probable')
    const coche = partagerAvecLesJumeaux(avril, enBase.lignes, periodesCouvertes(controles, enBase.lignes), new Set([...possibles.map((j) => j.rang), premier.rang]))
    const relusCoche = relireLesControles(controles, [...enBase.lignes, ...coche.nouvelles])
    expect(relusCoche.find((r) => r.controle.id === 'releve-2025-4.csv')).toMatchObject({ tient: false, raison: 'mouvements_changes', ecartCentimes: Math.round(premier.operation.montant * 100) })
  })

  it('sans relevé contrôlé (les CSV sans leurs soldes) : les jumeaux ne sont que possibles, et s’importent comme hier', () => {
    const p = partagerAvecLesJumeaux(avril, enBase.lignes, [], AUCUN)
    expect(p.jumeaux.every((j) => j.nature === 'possible' && j.raison === 'jour_non_couvert' && j.importee)).toBe(true)
    expect(p.nouvelles.map(signatureMouvement)).toEqual(avril.map(signatureMouvement))
  })

  it('la même année en OFX, NAME tronqué à 32 caractères : rien n’entre deux fois, chaque relevé CSV tient encore', () => {
    const ofx = ['OFXHEADER:100', 'DATA:OFXSGML', 'VERSION:102', 'SECURITY:NONE', 'ENCODING:USASCII', 'CHARSET:1252', 'COMPRESSION:NONE',
      'OLDFILEUID:NONE', 'NEWFILEUID:NONE', '', '<OFX>', '<BANKMSGSRSV1>', '<STMTTRNRS>', '<TRNUID>0', '<STMTRS>', '<CURDEF>EUR',
      '<BANKACCTFROM>', '<BANKID>99999', '<BRANCHID>00001', '<ACCTID>00000000000', '<ACCTTYPE>CHECKING', '</BANKACCTFROM>',
      '<BANKTRANLIST>', '<DTSTART>20250101', '<DTEND>20251231',
      ...annee.mouvements.flatMap((o, i) => ['<STMTTRN>', `<TRNTYPE>${o.montant < 0 ? 'DEBIT' : 'CREDIT'}`, `<DTPOSTED>${o.date.replaceAll('-', '')}`,
        `<TRNAMT>${o.montant.toFixed(2)}`, `<FITID>FICTIF${i}`, `<NAME>${o.libelle.slice(0, 32)}`, `<MEMO>REF ${i}`, '</STMTTRN>']),
      '</BANKTRANLIST>', '</STMTRS>', '</STMTTRNRS>', '</BANKMSGSRSV1>', '</OFX>', ''].join('\r\n')
    const l = lireReleveOfxQif(ofx)
    if (!l || l.refus !== null) throw new Error('OFX refusé')
    const operations = interpreterReleve(l.lignes, REGLAGE_OFX_QIF, AUCUNE_DECISION, [], '2099-12-31').operations
    expect(operations).toHaveLength(annee.mouvements.length)
    // Hier : le MEMO change chaque libellé, rien n'est reconnu.
    expect(partagerParMultiplicite(operations, enBase.lignes).dejaPresentes).toBe(0)
    const p = partagerAvecLesJumeaux(operations, enBase.lignes, periodesCouvertes(controles, enBase.lignes), AUCUN)
    expect(p.jumeaux).toHaveLength(annee.mouvements.length)
    expect(p.jumeaux.every((j) => j.nature === 'probable')).toBe(true)
    expect(p.nouvelles).toEqual([])
  })
})

// Le type des mouvements reçus : la signature seule compte, et une ligne en base peut porter d'autres colonnes.
const _type: MouvementSigne = m('2025-06-01', 'x', 1)
void _type

describe('Filet du 01/01/2027 — la concordance se rompt dans les deux sens (filet-jumeaux#1)', () => {
  it('un mouvement que le relevé en base porte et que le fichier n’a pas rompt la concordance : le jumeau n’est que possible', () => {
    // Fenêtre du fichier : 05/06 au 15/06. Écart par (jour, centimes) : 05/06|-90000 → +1 −1 = 0 ; 15/06|40000 → +1 −1 = 0 ;
    // 10/06|-2790 → −1 (la librairie n'est qu'en base). Un écart NÉGATIF seul : la concordance tombe.
    const base = [m('2025-06-05', 'PRLV SEPA URSSAF FICTIVE COTISATIONS PROVISIONNELLES', -900), m('2025-06-10', 'CB LIBRAIRIE FICTIVE', -27.9),
      m('2025-06-15', 'VIR CLIENT FICTIF', 400)]
    const fichier = [m('2025-06-05', 'PRLV SEPA URSSAF FICTIVE COTISAT', -900, null), m('2025-06-15', 'VIR CLIENT FICTIF', 400, null)]
    const p = partagerAvecLesJumeaux(fichier, base, JUIN, AUCUN)
    // Le virement : même date, même libellé, même montant — un double exact (la source du fichier ne compte pas à la signature).
    expect(p.dejaPresentes).toBe(1)
    expect(p.jumeaux).toEqual([expect.objectContaining({ rang: 0, nature: 'possible', raison: 'releve_different', importee: true })])
    expect(p.nouvelles).toEqual([fichier[0]])
    expect(p.retenus).toBe(0)
  })

  it('le parking passé au compte le lendemain et une librairie que seul le relevé en base porte : le passage du 31/03 entre', () => {
    const MARS: PeriodeCouverte[] = [{ debut: '2025-03-01', fin: '2025-03-31' }]
    const jour = (j: number) => `2025-03-${String(j).padStart(2, '0')}`
    const parkingsEnBase = Array.from({ length: 31 }, (_, k) => m(jour(k + 1), 'CB PARKING FICTIF CENTRE', -3.5, 'mars.csv'))
    const parkingsDuPdf = Array.from({ length: 31 }, (_, k) => m(jour(k + 1), 'PAIEMENT CB PARKING FICTIF CENTRE', -3.5, null))
    const virement = m('2025-03-10', 'VIR CLIENT FICTIF', 400, 'mars.csv')
    // La librairie achetée le 28/02, au relevé en base le 01/03, au PDF de février : absente du fichier de mars.
    const base = [...parkingsEnBase, virement, m('2025-03-01', 'CB LIBRAIRIE FICTIVE', -27.9, 'mars.csv')]
    const fichier = [...parkingsDuPdf, { ...virement, source_fichier: null }]
    const p = partagerAvecLesJumeaux(fichier, base, MARS, AUCUN)
    expect(p.dejaPresentes).toBe(1)
    expect(p.jumeaux).toHaveLength(31)
    expect(p.jumeaux.filter((j) => j.nature === 'probable')).toEqual([])
    expect(p.jumeaux.every((j) => j.raison === 'releve_different' && j.importee)).toBe(true)
    expect(p.retenus).toBe(0)
    expect(p.nouvelles).toContain(parkingsDuPdf[30])
  })
})
