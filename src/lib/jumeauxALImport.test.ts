import { describe, expect, it } from 'vitest'
import { ReleveEnBase, releveDuMois, tirerLAnnee } from '../test/repetitionTiree'
import { decoderReleve, lireReleveOfxQif, REGLAGE_OFX_QIF } from './releveOfxQif'
import { AUCUNE_DECISION, interpreterReleve, partagerParMultiplicite, signatureMouvement, type MouvementSigne } from './importReleve'
import { periodesCouvertes, relireLesControles, type ControleARelire, type PeriodeCouverte } from './couvertureRelue'
import { partDuCompte, type CompteDuReleve } from './importParCompte'
import {
  compatibilite, DEBUT_COMMUN_MINIMAL, JUMEAUX_A_L_IMPORT_PREVUS, libelleNormalise, ligneDUnJumeau, partagerAvecLesJumeaux,
  phraseDesJumeaux, phraseDesJumeauxRetenus, rangsChanges,
} from './jumeauxALImport'
import type { ControleSolde } from './soldeReleve'

const m = (date: string, libelle: string, montant: number, source_fichier: string | null = 'releve.csv') =>
  ({ date, libelle, montant, source_fichier })
const JUIN: PeriodeCouverte[] = [{ debut: '2025-06-01', fin: '2025-06-30' }]
const AUCUN = new Set<number>()

describe('JUMEAUX_A_L_IMPORT_PREVUS', () => {
  it('est baissé : l’import est celui d’hier', () => {
    expect(JUMEAUX_A_L_IMPORT_PREVUS).toBe(false)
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
  it('le seuil du début commun est mordant : quinze caractères ne suffisent pas, seize oui', () => {
    expect(DEBUT_COMMUN_MINIMAL).toBe(16)
    expect(compatibilite('ABCDEFGHIJKLMNO X', 'ABCDEFGHIJKLMNO Y')).toBe('debut_commun') // « ABCDEFGHIJKLMNO » + espace
    expect(compatibilite('ABCDEFGHIJKLMN X', 'ABCDEFGHIJKLMN Y')).toBeNull()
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

  it('deux vrais paiements identiques le même jour, un seul déjà en base : un jumeau, le second s’importe', () => {
    const base = [m('2025-06-12', 'CB PHARMACIE FICTIVE', -12.5)]
    const fichier = [m('2025-06-12', 'CB PHARMACIE FICT', -12.5), m('2025-06-12', 'CB PHARMACIE FICT', -12.5)]
    const p = partagerAvecLesJumeaux(fichier, base, JUIN, AUCUN)
    expect(p.jumeaux.map((j) => j.rang)).toEqual([0])
    expect(p.nouvelles).toEqual([fichier[1]])
    // Sous le même libellé, le dédoublonnage d'hier les apparie déjà : l'un retrouvé, l'autre importé, aucun jumeau.
    const memes = [m('2025-06-12', 'CB PHARMACIE FICTIVE', -12.5), m('2025-06-12', 'CB PHARMACIE FICTIVE', -12.5)]
    const q = partagerAvecLesJumeaux(memes, base, JUIN, AUCUN)
    expect([q.dejaPresentes, q.jumeaux.length, q.nouvelles.length]).toEqual([1, 0, 1])
  })

  it('les deux paiements en base et le fichier sous un autre libellé : deux jumeaux, un pour un, rien ne s’importe', () => {
    const base = [m('2025-06-12', 'CB PHARMACIE FICTIVE', -12.5), m('2025-06-12', 'CB PHARMACIE FICTIVE', -12.5)]
    const fichier = [m('2025-06-12', 'PAIEMENT CB PHARMACIE FICTIVE', -12.5), m('2025-06-12', 'PAIEMENT CB PHARMACIE FICTIVE', -12.5), m('2025-06-12', 'PAIEMENT CB PHARMACIE FICTIVE', -12.5)]
    const p = partagerAvecLesJumeaux(fichier, base, JUIN, AUCUN)
    expect(p.jumeaux.map((j) => j.rang)).toEqual([0, 1])
    expect(new Set(p.jumeaux.map((j) => j.enBase)).size).toBe(2)
    // Le troisième : la base n'en porte que deux, il s'importe.
    expect(p.nouvelles).toEqual([fichier[2]])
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
      + 'mouvement déjà au relevé, sans que rien ne prouve que ce soit le même (libellés différents, ou jour qu’aucun relevé contrôlé ne '
      + 'couvre) : elle s’importera, sauf si vous décochez « Importer ». Chacune ne retrouve qu’un mouvement : deux paiements identiques '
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

  it('levé : chacun est un jumeau probable de son original, rien ne s’importe, et chaque relevé tient', () => {
    const p = partagerAvecLesJumeaux(avril, enBase.lignes, periodesCouvertes(controles, enBase.lignes), AUCUN)
    expect(p.jumeaux).toHaveLength(deLaBase.length)
    expect(p.jumeaux.every((j) => j.nature === 'probable')).toBe(true)
    // Un pour un, et chacun retrouve le mouvement dont il est la copie (le libellé original, au même jour et au même montant).
    expect(new Set(p.jumeaux.map((j) => j.enBase)).size).toBe(deLaBase.length)
    expect(p.jumeaux.every((j) => j.operation.libelle === `${j.enBase.libelle.toUpperCase().slice(0, 16)} OFX`)).toBe(true)
    expect(p.nouvelles).toEqual([])
    expect(relireLesControles(controles, [...enBase.lignes, ...p.nouvelles]).every((r) => r.tient)).toBe(true)
    // Un jumeau coché « importer quand même » défait avril, de son montant : la carte « ne tient plus » le dira.
    const coche = partagerAvecLesJumeaux(avril, enBase.lignes, periodesCouvertes(controles, enBase.lignes), new Set([0]))
    const relus = relireLesControles(controles, [...enBase.lignes, ...coche.nouvelles])
    expect(relus.find((r) => r.controle.id === 'releve-2025-4.csv')).toMatchObject({ tient: false, raison: 'mouvements_changes', ecartCentimes: Math.round(avril[0].montant * 100) })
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
