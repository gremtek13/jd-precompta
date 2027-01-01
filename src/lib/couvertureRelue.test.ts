import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  COUVERTURE_RELUE_PREVUE, conventionAGarder, conventionALImport, conventionsDesSoldes, estUnReleveControle, lectureIncomplete,
  periodesCouvertes, relireLesControles, type ControleARelire, type ControleRelu, type ConventionDuSolde, type MouvementARelire,
} from './couvertureRelue'
import { entierTire, tirage } from '../test/encaissementsBatterie'

// LE JOUR « COUVERT », REVÉRIFIÉ À LA LECTURE (REL-BQ1 (A), REL-BQ1-Q1 (A) ; docs/conceptions/70-…, § 2). Ce que ces cas
// gardent : la convention du solde d'ouverture d'un relevé (le matin de son premier jour, ou la veille au soir) se lit UNE
// fois, au chaînage des soldes, jamais à la somme qui tombe juste ; un contrôle cohérent ne couvre alors sa période que si
// les mouvements de son compte y font encore la somme mesurée à l'import, en centimes entiers ; sans chaînage qui tranche, il
// ne couvre rien. Deux relevés qui se recouvrent, le même fichier sous deux noms, un relevé coupé, un dédoublonnage manqué ;
// un mouvement retiré, ajouté ou réinséré à un autre jour ; une lecture incomplète ; la charge, linéaire. Données FICTIVES.
//
// REL-BQ1-Q9 (la n° 56, rangée dans l'export, 327) : sans convention gardée, un relevé se lit au chaînage de ses SEULS voisins
// (son précédent, sinon ses suivants), jamais à celui de tout le compte. Le drapeau se joue par un accesseur, levé d'emblée ;
// les cas dont le verdict changeait jouent aussi l'état d'avant (`drapeau.leve = false` : la règle de la n° 55, le vote du
// compte), tant que son code existe (lib/conventionAuxSeulsVoisins.ts).
const drapeau = vi.hoisted(() => ({ leve: true }))
vi.mock('./conventionAuxSeulsVoisins', () => ({ get CONVENTION_AUX_SEULS_VOISINS_PREVUE() { return drapeau.leve } }))
afterEach(() => { drapeau.leve = true })

type Controle = ControleARelire & { solde_initial: number; solde_final: number; somme_mouvements: number }
const m = (date: string, montant: number): MouvementARelire => ({ date, montant })
const cts = (x: number) => Math.round(x * 100)
/** Un relevé tel que son fichier l'a donné : sa période, son solde d'ouverture et ses mouvements ; sa somme et sa clôture s'en
 *  tirent, comme à l'import (lib/soldeReleve.ts). */
function releve(id: string, debut: string, fin: string, soldeInitial: number, fichier: readonly MouvementARelire[], o: Partial<Controle> = {}): Controle {
  const somme = fichier.reduce((s, x) => s + cts(x.montant as number), 0) / 100
  return {
    id, coherent: true, periode_debut: debut, periode_fin: fin, solde_initial: soldeInitial,
    solde_final: (cts(soldeInitial) + cts(somme)) / 100, somme_mouvements: somme, ...o,
  }
}
const tient = (r: ControleRelu<unknown>) => (r.tient ? { convention: r.convention, couvre: r.couvre } : { raison: r.raison })
const conventions = (controles: readonly Controle[]) => {
  const lues = conventionsDesSoldes(controles)
  return Object.fromEntries(controles.map((k) => [k.id, lues.get(k) ?? null]))
}
const jour = (n: number) => new Date(Date.UTC(2026, 0, 1 + n)).toISOString().slice(0, 10)

// Une banque qui date l'ouverture du MATIN du premier jour : décembre, janvier et février, chaînés, des opérations le premier
// et le dernier jour de chaque mois pour que chaque borne compte.
const DECEMBRE = [m('2025-12-01', 20), m('2025-12-31', -5)]
const JANVIER = [m('2026-01-01', 12.5), m('2026-01-02', -40), m('2026-01-15', 1000), m('2026-01-31', -7.25)]
const FEVRIER = [m('2026-02-01', 3.1), m('2026-02-10', -250.4), m('2026-02-28', 99.99)]
const RELEVE = [...DECEMBRE, ...JANVIER, ...FEVRIER]
const KD = releve('decembre', '2025-12-01', '2025-12-31', 1000, DECEMBRE)
const KJ = releve('janvier', '2026-01-01', '2026-01-31', KD.solde_final, JANVIER)
const KF = releve('fevrier', '2026-02-01', '2026-02-28', KJ.solde_final, FEVRIER)
const MENSUELS = [KD, KJ, KF]

// Une banque qui date l'ouverture de la VEILLE AU SOIR (« solde au 31/12 » en tête du relevé de janvier) : décembre porte +150
// le 31, janvier fait 90 (cas (B) de la relecture adverse).
const DECEMBRE_SOIR = [m('2025-12-05', -200), m('2025-12-31', 150)]
const JANVIER_SOIR = [m('2026-01-12', 150), m('2026-01-20', -60)]
const RELEVE_SOIR = [...DECEMBRE_SOIR, ...JANVIER_SOIR]
const SD = releve('decembre-soir', '2025-11-30', '2025-12-31', 1000, DECEMBRE_SOIR)
const SJ = releve('janvier-soir', '2025-12-31', '2026-01-31', SD.solde_final, JANVIER_SOIR)

describe('la convention du solde d’ouverture, lue une fois au chaînage des soldes', () => {
  // Levé avec la migration n° 55 rangée dans l'export (REL-BQ1-Q5 (A)) ; conventionDuSoldeEtCouvertureRelue.test.ts lie les deux.
  // L'état baissé reste éprouvé par les accesseurs des tests des lecteurs (couvertureRelueBranchee, couvertureRelueLectures…).
  it('le drapeau est levé avec sa migration : chaque lecteur relit ses contrôles', () => {
    expect(COUVERTURE_RELUE_PREVUE).toBe(true)
  })

  it('le matin : le relevé s’ouvre sur le solde que son précédent ferme la veille ; le premier prend celle de son suivant', () => {
    expect(conventions(MENSUELS)).toEqual({ decembre: 'matin', janvier: 'matin', fevrier: 'matin' })
  })

  it('la veille au soir : il s’ouvre, le jour où son précédent ferme, sur le solde de clôture de celui-ci', () => {
    expect(conventions([SD, SJ])).toEqual({ 'decembre-soir': 'veille_au_soir', 'janvier-soir': 'veille_au_soir' })
  })

  it('un relevé seul, sans chaînage : aucune convention, il ne couvre rien (le côté fermé)', () => {
    expect(conventions([KJ])).toEqual({ janvier: null })
    expect(relireLesControles([KJ], JANVIER).map(tient)).toEqual([{ raison: 'convention_inconnue' }])
    expect(periodesCouvertes([KJ], JANVIER)).toEqual([])
  })

  it('après un trou, sans suivant qui la dise, aucune convention : le compte ne date plus (REL-BQ1-Q9) ; baissé, celle que tous ses chaînages disent', () => {
    const KN = releve('novembre', '2025-11-01', '2025-11-30', 900, [m('2025-11-10', 100)])
    const KM = releve('mars', '2026-03-01', '2026-03-31', 0, [m('2026-03-03', 10)])
    // Novembre et décembre chaînés au matin ; mars vient après un trou (février absent), et rien ne le suit : aucun voisin ne le
    // date. Un relevé qui le suit au matin, si : avril.
    expect(conventions([KN, KD, KM])).toEqual({ novembre: 'matin', decembre: 'matin', mars: null })
    const KA = releve('avril', '2026-04-01', '2026-04-30', KM.solde_final, [])
    expect(conventions([KN, KD, KM, KA])).toEqual({ novembre: 'matin', decembre: 'matin', mars: 'matin', avril: 'matin' })
    // Un chaînage de la veille au soir ailleurs sur le compte ne change rien à mars ; novembre garde celui de son suivant.
    const X = releve('x', '2026-01-31', '2026-02-27', KJ.solde_final, [])
    const AVEC_X = { novembre: 'matin', decembre: 'matin', janvier: 'matin', x: 'veille_au_soir', mars: null }
    expect(conventions([KN, KD, KJ, X, KM])).toEqual(AVEC_X)
    // Baissé (la règle de la n° 55) : mars prenait le matin du compte, et le chaînage de la veille au soir de X le lui ôtait.
    drapeau.leve = false
    expect(conventions([KN, KD, KM])).toEqual({ novembre: 'matin', decembre: 'matin', mars: 'matin' })
    expect(conventions([KN, KD, KJ, X, KM])).toEqual(AVEC_X)
  })

  it('un relevé qui s’ouvre le jour où son précédent ferme, sur un autre solde, n’est pas de la veille au soir : le matin si son suivant le dit, sinon rien (baissé : si le compte l’est)', () => {
    const P = releve('p', '2026-01-01', '2026-01-31', 0, [m('2026-01-31', -50)])
    const S = releve('s', '2026-01-31', '2026-02-28', 0, [m('2026-01-31', -50), m('2026-02-02', 10)])
    expect(conventions([P, S])).toEqual({ p: null, s: null })
    const O = releve('o', '2025-12-01', '2025-12-31', 50, [m('2025-12-02', -50)])
    expect(conventions([O, P, S])).toEqual({ o: 'matin', p: 'matin', s: null })
    const T = releve('t', '2026-03-01', '2026-03-31', S.solde_final, [])
    expect(conventions([P, S, T])).toEqual({ p: null, s: 'matin', t: 'matin' })
    drapeau.leve = false
    expect(conventions([P, S])).toEqual({ p: null, s: null })
    expect(conventions([O, P, S])).toEqual({ o: 'matin', p: 'matin', s: 'matin' })
  })

  it('une clôture la veille sur un autre solde ne chaîne rien : sans suivant, le relevé n’a de convention que gardée (REL-BQ1-Q9) ; baissé, celle du compte', () => {
    // La banque de la veille au soir ; le relevé suivant s'ouvre le lendemain de la clôture de janvier, 70 € plus haut : un jour
    // manque entre les deux (ses opérations ne sont dans aucun fichier), ce n'est pas un matin.
    const SM = releve('fevrier-soir', '2026-02-01', '2026-02-28', SJ.solde_final + 70, [m('2026-02-10', -30)])
    const EN_BASE = [...RELEVE_SOIR, m('2026-02-01', 70), m('2026-02-10', -30)]
    expect(conventions([SD, SJ, SM])).toEqual({ 'decembre-soir': 'veille_au_soir', 'janvier-soir': 'veille_au_soir', 'fevrier-soir': null })
    expect(relireLesControles([SD, SJ, SM], EN_BASE).map(tient)[2]).toEqual({ raison: 'convention_inconnue' })
    // Gardée « la veille au soir » (la réponse du cabinet à l'import : ni le fichier ni l'enchaînement ne la prouvent), il ne couvre
    // pas le 1er février, qu'une connexion bancaire a pu apporter.
    const AU_SOIR = { convention: 'veille_au_soir', couvre: { debut: '2026-02-02', fin: '2026-02-28' } }
    expect(relireLesControles([SD, SJ, { ...SM, convention_du_solde: 'veille_au_soir' as const }], EN_BASE).map(tient)[2]).toEqual(AU_SOIR)
    drapeau.leve = false
    expect(conventions([SD, SJ, SM])).toEqual({ 'decembre-soir': 'veille_au_soir', 'janvier-soir': 'veille_au_soir', 'fevrier-soir': 'veille_au_soir' })
    expect(relireLesControles([SD, SJ, SM], EN_BASE).map(tient)[2]).toEqual(AU_SOIR)
  })

  it('un relevé inclus dans un autre ne sert pas de précédent : le suivant se chaîne à celui qui va le plus loin (lib/suiteDesReleves.ts)', () => {
    const T1 = [m('2026-01-05', 100), m('2026-02-10', -40), m('2026-03-20', 15)]
    const TRIMESTRE = releve('trimestre', '2026-01-01', '2026-03-31', 500, T1)
    const FEV = releve('fevrier-bis', '2026-02-01', '2026-02-28', 600, [m('2026-02-10', -40)])
    const AVRIL = releve('avril', '2026-04-01', '2026-04-30', TRIMESTRE.solde_final, [m('2026-04-02', 8)])
    // Le relevé inclus n'a ni précédent qui le date ni suivant : sans convention gardée, il ne couvre rien, et le trimestre couvre
    // son mois ; baissé, il prenait le matin du compte.
    expect(conventions([TRIMESTRE, FEV, AVRIL])).toEqual({ trimestre: 'matin', 'fevrier-bis': null, avril: 'matin' })
    expect(periodesCouvertes([TRIMESTRE, FEV, AVRIL], [...T1, m('2026-04-02', 8)])).toEqual([{ debut: '2026-01-01', fin: '2026-04-30' }])
    drapeau.leve = false
    expect(conventions([TRIMESTRE, FEV, AVRIL])).toEqual({ trimestre: 'matin', 'fevrier-bis': 'matin', avril: 'matin' })
    expect(periodesCouvertes([TRIMESTRE, FEV, AVRIL], [...T1, m('2026-04-02', 8)])).toEqual([{ debut: '2026-01-01', fin: '2026-04-30' }])
  })
})

describe('un relevé contrôlé, relu sous sa convention', () => {
  it('fidèle : il tient, et couvre sa période, bornes comprises', () => {
    expect(relireLesControles(MENSUELS, RELEVE).map(tient)).toEqual([
      { convention: 'matin', couvre: { debut: '2025-12-01', fin: '2025-12-31' } },
      { convention: 'matin', couvre: { debut: '2026-01-01', fin: '2026-01-31' } },
      { convention: 'matin', couvre: { debut: '2026-02-01', fin: '2026-02-28' } },
    ])
    expect(periodesCouvertes(MENSUELS, RELEVE)).toEqual([{ debut: '2025-12-01', fin: '2026-02-28' }])
  })

  it('un mouvement retiré après le contrôle : le relevé ne tient plus, ses jours ne sont plus couverts ; les autres mois restent', () => {
    const sansLe15 = RELEVE.filter((x) => x.date !== '2026-01-15')
    expect(relireLesControles(MENSUELS, sansLe15).map((r) => (r.tient ? 'tient' : r.raison))).toEqual(['tient', 'mouvements_changes', 'tient'])
    expect(periodesCouvertes(MENSUELS, sansLe15)).toEqual([{ debut: '2025-12-01', fin: '2025-12-31' }, { debut: '2026-02-01', fin: '2026-02-28' }])
    // Un centime retiré suffit : un relevé n'a pas d'arrondi.
    expect(tient(relireLesControles(MENSUELS, [...RELEVE, m('2026-01-20', -0.01)])[1])).toEqual({ raison: 'mouvements_changes' })
  })

  it('un mouvement ajouté dans la période le défait, à une borne comprise ; hors de toute période, rien ne change', () => {
    expect(tient(relireLesControles(MENSUELS, [...RELEVE, m('2026-01-31', 5)])[1])).toEqual({ raison: 'mouvements_changes' })
    expect(tient(relireLesControles(MENSUELS, [...RELEVE, m('2026-01-01', 5)])[1])).toEqual({ raison: 'mouvements_changes' })
    expect(periodesCouvertes(MENSUELS, [...RELEVE, m('2025-11-30', 5), m('2026-03-01', 5)])).toEqual([{ debut: '2025-12-01', fin: '2026-02-28' }])
  })

  it('en centimes entiers : le bruit des flottants n’existe pas, un centime réel compte', () => {
    // 1,10 + 2,20 font 330,000…06 centimes en flottants, et 3,30 en fait 330 : au centime entier, ils sont égaux.
    const bruit = [m('2026-01-05', 1.1), m('2026-01-06', 2.2)]
    const juste = releve('juste', '2026-01-01', '2026-01-31', KD.solde_final, bruit)
    expect(juste.somme_mouvements).toBe(3.3)
    expect(tient(relireLesControles([KD, juste], [...DECEMBRE, ...bruit])[1])).toEqual({ convention: 'matin', couvre: { debut: '2026-01-01', fin: '2026-01-31' } })
    const faux = { ...juste, somme_mouvements: 3.31 }
    expect(tient(relireLesControles([KD, faux], [...DECEMBRE, ...bruit])[1])).toEqual({ raison: 'mouvements_changes' })
  })

  it('un contrôle incohérent, sans ses deux dates ou à l’envers ne couvre rien, comme hier ; il ne compte pas pour relevé contrôlé', () => {
    const incoherent = { ...KJ, coherent: false }
    const sansDebut = { ...KJ, periode_debut: null }
    const sansFin = { ...KJ, periode_fin: null }
    const envers = { ...KJ, periode_debut: '2026-02-01', periode_fin: '2026-01-01' }
    expect(relireLesControles([KD, incoherent], RELEVE).map(tient)[1]).toEqual({ raison: 'incoherent' })
    expect([sansDebut, sansFin, envers].map((k) => tient(relireLesControles([KD, k], RELEVE)[1]))).toEqual([
      { raison: 'sans_periode' }, { raison: 'sans_periode' }, { raison: 'sans_periode' },
    ])
    expect([KJ, incoherent, sansDebut, sansFin, envers].map(estUnReleveControle)).toEqual([true, false, false, false, false])
  })

  it('aucun contrôle, aucun mouvement : rien de couvert ; des relevés vides et chaînés tiennent', () => {
    expect(periodesCouvertes([], RELEVE)).toEqual([])
    const v1 = releve('v1', '2026-01-01', '2026-01-31', 10, [])
    const v2 = releve('v2', '2026-02-01', '2026-02-28', 10, [])
    expect(periodesCouvertes([v1, v2], [])).toEqual([{ debut: '2026-01-01', fin: '2026-02-28' }])
  })
})

describe('une lecture incomplète n’est jamais « non couvert »', () => {
  it('une somme ou un solde non lu, un montant non lu : la lecture se dit incomplète, et rien ne se relit', () => {
    expect(lectureIncomplete(MENSUELS, RELEVE)).toBeNull()
    const sansSomme = { ...KJ, somme_mouvements: undefined }
    const sommeNaN = { ...KJ, somme_mouvements: Number.NaN }
    const sansSolde = { ...KJ, solde_initial: undefined }
    const sansCloture = { ...KJ, solde_final: null }
    for (const k of [sansSomme, sommeNaN, sansSolde, sansCloture]) {
      expect(lectureIncomplete([KD, k, KF], RELEVE)?.de).toBe('releves')
      expect(relireLesControles([KD, k, KF], RELEVE).map(tient)).toEqual(Array(3).fill({ raison: 'lecture_incomplete' }))
      expect(periodesCouvertes([KD, k, KF], RELEVE)).toEqual([])
    }
    const sansMontant: MouvementARelire = { date: '2026-01-15' }
    expect(lectureIncomplete(MENSUELS, [...RELEVE, sansMontant])?.de).toBe('mouvements')
    expect(lectureIncomplete(MENSUELS, [...RELEVE, sansMontant])?.motif).toMatch(/montant/)
    expect(periodesCouvertes(MENSUELS, [...RELEVE, sansMontant])).toEqual([])
  })
})

describe('la veille au soir', () => {
  it('fidèle : chaque relevé couvre du lendemain de son ouverture à sa clôture ; l’opération du 31 décembre reste à décembre', () => {
    expect(relireLesControles([SD, SJ], RELEVE_SOIR).map(tient)).toEqual([
      { convention: 'veille_au_soir', couvre: { debut: '2025-12-01', fin: '2025-12-31' } },
      { convention: 'veille_au_soir', couvre: { debut: '2026-01-01', fin: '2026-01-31' } },
    ])
    expect(periodesCouvertes([SD, SJ], RELEVE_SOIR)).toEqual([{ debut: '2025-12-01', fin: '2026-01-31' }])
  })

  it('cas (B) : un +150 du 12 janvier retiré, quand décembre porte +150 le 31 — janvier ne se dit plus couvert', () => {
    // Lue au matin, la somme de janvier retomberait juste (le +150 du 31 décembre remplace celui du 12) : la convention se lit
    // au chaînage, pas à la somme.
    const sansLe12 = RELEVE_SOIR.filter((x) => x.date !== '2026-01-12')
    expect(periodesCouvertes([SD, SJ], sansLe12)).toEqual([{ debut: '2025-12-01', fin: '2025-12-31' }])
    expect(tient(relireLesControles([SD, SJ], sansLe12)[1])).toEqual({ raison: 'mouvements_changes' })
  })

  it('un relevé d’un seul jour lu la veille au soir ne couvre aucun jour ; le lendemain d’une fin de février bissextile est le 29', () => {
    const unJour = releve('un-jour', '2026-01-31', '2026-01-31', SJ.solde_final, [])
    expect(tient(relireLesControles([SD, SJ, unJour], RELEVE_SOIR)[2])).toEqual({ convention: 'veille_au_soir', couvre: null })
    const P = releve('p', '2028-02-01', '2028-02-28', 0, [m('2028-02-28', 5)])
    const S = releve('s', '2028-02-28', '2028-03-31', 5, [m('2028-02-29', 7)])
    expect(tient(relireLesControles([P, S], [m('2028-02-28', 5), m('2028-02-29', 7)])[1]))
      .toEqual({ convention: 'veille_au_soir', couvre: { debut: '2028-02-29', fin: '2028-03-31' } })
  })
})

describe('deux relevés qui se recouvrent', () => {
  // Cas (A) : le relevé R1 va du 1er décembre au 1er janvier et porte le loyer du 1er ; R2 s'ouvre le matin du 1er janvier et
  // le porte aussi (le dédoublonnage le garde une fois, sous le nom de R1). Une connexion bancaire le réinsère daté du 2.
  const NOVEMBRE_A = [m('2025-11-10', -100)]
  const DECEMBRE_A = [m('2025-12-10', -300), m('2026-01-01', -800)]
  const JANVIER_A = [m('2026-01-01', -800), m('2026-01-15', 500)]
  const RN = releve('novembre', '2025-11-01', '2025-11-30', 2000, NOVEMBRE_A)
  const R1 = releve('r1', '2025-12-01', '2026-01-01', RN.solde_final, DECEMBRE_A)
  const R2 = releve('r2', '2026-01-01', '2026-01-31', RN.solde_final - 300, JANVIER_A)
  const EN_BASE_A = [...NOVEMBRE_A, ...DECEMBRE_A, m('2026-01-15', 500)]
  const LOYER_REINSERE = m('2026-01-02', -800)
  // R2 importé depuis la n° 55 : le loyer du 1er janvier, au fichier, prouve son matin (`conventionALImport`), et l'import le garde.
  const R2_GARDE = { ...R2, convention_du_solde: 'matin' as const }

  it('cas (A), fidèle : R2 s’ouvre sur un autre solde que la clôture de R1 — aucun voisin ne le date (REL-BQ1-Q9) ; gardé « matin », janvier est couvert', () => {
    expect(conventions([RN, R1, R2])).toEqual({ novembre: 'matin', r1: 'matin', r2: null })
    expect(periodesCouvertes([RN, R1, R2], EN_BASE_A)).toEqual([{ debut: '2025-11-01', fin: '2026-01-01' }])
    expect(periodesCouvertes([RN, R1, R2_GARDE], EN_BASE_A)).toEqual([{ debut: '2025-11-01', fin: '2026-01-31' }])
    // Baissé (la règle de la n° 55) : R2 se lisait au matin du compte.
    drapeau.leve = false
    expect(conventions([RN, R1, R2])).toEqual({ novembre: 'matin', r1: 'matin', r2: 'matin' })
    expect(periodesCouvertes([RN, R1, R2], EN_BASE_A)).toEqual([{ debut: '2025-11-01', fin: '2026-01-31' }])
  })

  it('cas (A) : le loyer réinséré le 2 janvier — R2 ne tient plus, janvier ne se dit plus couvert (le loyer compterait deux fois)', () => {
    // Lue la veille au soir, la somme de R2 retomberait juste (le loyer du 2 remplace celui du 1er) : jamais à la somme.
    const ENSUITE = [...EN_BASE_A, LOYER_REINSERE]
    expect(periodesCouvertes([RN, R1, R2_GARDE], ENSUITE)).toEqual([{ debut: '2025-11-01', fin: '2026-01-01' }])
    expect(tient(relireLesControles([RN, R1, R2_GARDE], ENSUITE)[2])).toEqual({ raison: 'mouvements_changes' })
    // Sans convention gardée (un contrôle d'avant la n° 55), aucun voisin ne le date : il ne couvrait déjà rien.
    expect(tient(relireLesControles([RN, R1, R2], ENSUITE)[2])).toEqual({ raison: 'convention_inconnue' })
    drapeau.leve = false
    expect(periodesCouvertes([RN, R1, R2], ENSUITE)).toEqual([{ debut: '2025-11-01', fin: '2026-01-01' }])
    expect(tient(relireLesControles([RN, R1, R2], ENSUITE)[2])).toEqual({ raison: 'mouvements_changes' })
  })

  it('cas (A), sans novembre : aucun chaînage ne tranche, ni R1 ni R2 ne couvrent rien', () => {
    expect(periodesCouvertes([R1, R2], [...DECEMBRE_A, m('2026-01-15', 500), LOYER_REINSERE])).toEqual([])
  })

  it('deux relevés fidèles qui se recouvrent (du 1er au 15 février) : l’un tient au chaînage, l’autre à la convention que son fichier prouve (REL-BQ1-Q9)', () => {
    const A = releve('A', '2026-01-01', '2026-02-15', KD.solde_final, [...JANVIER, ...FEVRIER.filter((x) => x.date <= '2026-02-15')])
    const B = releve('B', '2026-02-01', '2026-02-28', KJ.solde_final, FEVRIER)
    // B n'a ni précédent qui le date (A ferme le 15) ni suivant : sans convention gardée, il ne couvre rien ; l'opération de son
    // premier jour prouve son matin à l'import, et gardé, il tient.
    expect(relireLesControles([KD, A, B], RELEVE).map((r) => (r.tient ? 'tient' : r.raison))).toEqual(['tient', 'tient', 'convention_inconnue'])
    expect(periodesCouvertes([KD, A, B], RELEVE)).toEqual([{ debut: '2025-12-01', fin: '2026-02-15' }])
    const B_GARDE = { ...B, convention_du_solde: 'matin' as const }
    expect(relireLesControles([KD, A, B_GARDE], RELEVE).map((r) => r.tient)).toEqual([true, true, true])
    expect(periodesCouvertes([KD, A, B_GARDE], RELEVE)).toEqual([{ debut: '2025-12-01', fin: '2026-02-28' }])
    // Baissé (la règle de la n° 55) : B tenait à la convention du compte.
    drapeau.leve = false
    expect(relireLesControles([KD, A, B], RELEVE).map((r) => r.tient)).toEqual([true, true, true])
    expect(periodesCouvertes([KD, A, B], RELEVE)).toEqual([{ debut: '2025-12-01', fin: '2026-02-28' }])
  })

  it('le même fichier importé sous deux noms : le premier tient ; le second, que son jumeau ne date pas, tient à sa convention gardée (REL-BQ1-Q9)', () => {
    const bis = { ...KF, id: 'fevrier-bis' }
    // Rangé après son jumeau, le second n'a pas de précédent qui le date : sans convention gardée, il ne couvre rien — son mois
    // reste couvert par le premier.
    expect(relireLesControles([KD, KJ, KF, bis], RELEVE).map((r) => r.tient)).toEqual([true, true, true, false])
    expect(periodesCouvertes([KD, KJ, KF, bis], RELEVE)).toEqual([{ debut: '2025-12-01', fin: '2026-02-28' }])
    const bisGarde = { ...bis, convention_du_solde: 'matin' as const }
    expect(relireLesControles([KD, KJ, KF, bisGarde], RELEVE).map((r) => r.tient)).toEqual([true, true, true, true])
    drapeau.leve = false
    expect(relireLesControles([KD, KJ, KF, bis], RELEVE).map((r) => r.tient)).toEqual([true, true, true, true])
  })

  it('un relevé coupé avant une opération de son dernier jour, que le suivant porte : ni l’un ni l’autre ne couvrent (REL-BQ1-Q1 (A))', () => {
    const VIREMENT = m('2026-01-28', 300)
    const coupe = releve('coupe', '2026-01-01', '2026-01-28', KD.solde_final, JANVIER.filter((x) => x.date <= '2026-01-28'))
    const suite = releve('suite', '2026-01-28', '2026-02-28', coupe.solde_final, [VIREMENT, ...JANVIER.filter((x) => x.date > '2026-01-28'), ...FEVRIER])
    expect(conventions([KD, coupe, suite])).toEqual({ decembre: 'matin', coupe: 'matin', suite: 'veille_au_soir' })
    expect(periodesCouvertes([KD, coupe, suite], [...RELEVE, VIREMENT])).toEqual([{ debut: '2025-12-01', fin: '2025-12-31' }])
  })

  it('un dédoublonnage manqué (les mêmes mouvements réinsérés) défait les deux relevés qui les portent', () => {
    const A = releve('A', '2026-01-01', '2026-02-15', KD.solde_final, [...JANVIER, ...FEVRIER.filter((x) => x.date <= '2026-02-15')])
    // B gardé « matin » (l'opération de son premier jour le prouve à l'import) : sans elle, aucun voisin ne le daterait.
    const B = releve('B', '2026-02-01', '2026-02-28', KJ.solde_final, FEVRIER, { convention_du_solde: 'matin' })
    const enDouble = [...RELEVE, ...FEVRIER.filter((x) => x.date <= '2026-02-15')]
    expect(relireLesControles([KD, A, B], enDouble).map((r) => (r.tient ? 'tient' : r.raison))).toEqual(['tient', 'mouvements_changes', 'mouvements_changes'])
    expect(periodesCouvertes([KD, A, B], enDouble)).toEqual([{ debut: '2025-12-01', fin: '2025-12-31' }])
  })

  it('ce qu’une somme ne voit pas : deux changements qui se compensent dans la période laissent le contrôle tenir (limite dite)', () => {
    const compense = [...RELEVE.filter((x) => x.date !== '2026-01-15'), m('2026-01-20', 1000)]
    expect(tient(relireLesControles(MENSUELS, compense)[1])).toEqual({ convention: 'matin', couvre: { debut: '2026-01-01', fin: '2026-01-31' } })
  })
})

describe('la règle, rejouée contre une lecture naïve, sur une batterie tirée', () => {
  // La lecture naïve : pour chaque contrôle, les mouvements filtrés de nouveau (M × C), sous la convention lue au chaînage.
  function naive(c: Controle, convention: ConventionDuSolde | null, enBase: readonly MouvementARelire[]): ReturnType<typeof tient> {
    if (!c.coherent) return { raison: 'incoherent' }
    const debut = c.periode_debut as string
    const fin = c.periode_fin as string
    if (convention === null) return { raison: 'convention_inconnue' }
    const dedans = (d: string) => (convention === 'matin' ? d >= debut : d > debut) && d <= fin
    if (enBase.filter((x) => dedans(x.date)).reduce((s, x) => s + cts(x.montant as number), 0) !== cts(c.somme_mouvements)) {
      return { raison: 'mouvements_changes' }
    }
    if (convention === 'matin') return { convention, couvre: { debut, fin } }
    const lendemain = new Date(Date.UTC(Number(debut.slice(0, 4)), Number(debut.slice(5, 7)) - 1, Number(debut.slice(8, 10)) + 1))
      .toISOString().slice(0, 10)
    return { convention, couvre: lendemain <= fin ? { debut: lendemain, fin } : null }
  }

  it('2 000 suites de relevés tirées : la convention de leur banque retrouvée, mêmes verdicts, mêmes jours couverts', () => {
    const suivant = tirage(20261217)
    const montant = () => (entierTire(suivant, 200_001) - 100_000) / 100
    let tiennent = 0
    let auSoir = 0
    for (let t = 0; t < 2000; t += 1) {
      const banque: ConventionDuSolde = entierTire(suivant, 2) === 0 ? 'matin' : 'veille_au_soir'
      const controles: Controle[] = []
      const enBase: MouvementARelire[] = []
      let debut = entierTire(suivant, 10)
      let solde = montant()
      for (let i = 0, n = 1 + entierTire(suivant, 4); i < n; i += 1) {
        const fin = debut + 1 + entierTire(suivant, 20)
        const premier = banque === 'matin' ? debut : debut + 1
        const fichier = Array.from({ length: entierTire(suivant, 8) }, () => m(jour(premier + entierTire(suivant, fin - premier + 1)), montant()))
        controles.push(releve(`r${i}`, jour(debut), jour(fin), solde, fichier, { coherent: entierTire(suivant, 10) > 0 }))
        enBase.push(...fichier)
        solde = controles[i].solde_final
        debut = banque === 'matin' ? fin + 1 : fin
      }
      // Ce qui arrive en base après le contrôle : un mouvement retiré, un autre ajouté, une somme décalée d'un centime.
      if (entierTire(suivant, 3) === 0 && enBase.length > 0) enBase.splice(entierTire(suivant, enBase.length), 1)
      if (entierTire(suivant, 3) === 0) enBase.push(m(jour(entierTire(suivant, debut + 2)), montant()))
      if (entierTire(suivant, 5) === 0) {
        const i = entierTire(suivant, controles.length)
        controles[i] = { ...controles[i], somme_mouvements: (cts(controles[i].somme_mouvements) + 1) / 100 }
      }
      const lues = conventionsDesSoldes(controles)
      // Dès deux relevés, chaque relevé se lit sous la convention de sa banque ; seul, sous aucune.
      for (const c of controles) expect(lues.get(c) ?? null).toBe(controles.length > 1 ? banque : null)
      const relus = relireLesControles(controles, enBase)
      relus.forEach((r, i) => expect(tient(r)).toEqual(naive(controles[i], lues.get(controles[i]) ?? null, enBase)))
      tiennent += relus.filter((r) => r.tient).length
      auSoir += relus.filter((r) => r.tient && r.convention === 'veille_au_soir').length
    }
    // Le tirage passe par chaque branche, en nombre.
    expect(tiennent).toBeGreaterThan(1500)
    expect(auSoir).toBeGreaterThan(700)
  })
})

describe('la charge : chaque mouvement se lit une fois, quel que soit le nombre de relevés', () => {
  it('3 000 mouvements, 3 000 contrôles chaînés : 3 000 dates et 3 000 montants lus, jamais 3 000 × 3 000', () => {
    let lectures = 0
    const suivant = tirage(17)
    const enBase: MouvementARelire[] = Array.from({ length: 3000 }, () => {
      const date = jour(entierTire(suivant, 365))
      const montant = (entierTire(suivant, 200_001) - 100_000) / 100
      return { get date() { lectures += 1; return date }, get montant() { lectures += 1; return montant } }
    })
    // Un relevé par mois, deux cent cinquante fois : chaque mois s'ouvre au matin sur la clôture du précédent, chacun garde sa
    // convention (REL-BQ1-Q6 : seul le premier de chaque mois a un précédent qui le date), et chacun se relit.
    const controles = Array.from({ length: 3000 }, (_, i) => {
      const mois = i % 12
      const fin = new Date(Date.UTC(2026, mois + 1, 0)).toISOString().slice(0, 10)
      return releve(`k${i}`, `2026-${String(mois + 1).padStart(2, '0')}-01`, fin, 0, [], { convention_du_solde: 'matin' })
    })
    const relus = relireLesControles(controles, enBase)
    expect(relus.filter((r) => r.tient || r.raison === 'mouvements_changes')).toHaveLength(3000)
    // Une lecture par champ et par mouvement : une lecture qui filtrerait le relevé pour chaque contrôle en ferait neuf
    // millions de plus. Le temps, lui, se mesure au banc de charge (outils/charge/annee.mts, « Ma banque »).
    expect(lectures).toBe(6000)
  })
})

// LA CONVENTION GARDÉE AVEC LE CONTRÔLE (REL-BQ1-Q2 et Q3 (A), décisions du cabinet du 17/12/2026 ; préparée n° 55). Elle passe
// avant le chaînage, pour son relevé seul ; nulle, le chaînage d'hier.
describe('la convention gardée avec le contrôle (préparée n° 55)', () => {
  it('gardée, elle l’emporte sur le chaînage ; nulle ou absente, le chaînage dit la sienne', () => {
    const soir = { ...KJ, convention_du_solde: 'veille_au_soir' as const }
    expect(conventions([KD, soir, KF])).toEqual({ decembre: 'matin', janvier: 'veille_au_soir', fevrier: 'matin' })
    expect(conventions([KD, { ...KJ, convention_du_solde: null }, KF])).toEqual(conventions(MENSUELS))
    // Lu « la veille au soir », le 1er janvier (+12,50) n'est plus du relevé de janvier : il ne tient plus, et dit son écart.
    expect(relireLesControles([KD, soir, KF], RELEVE)[1]).toEqual({
      controle: soir, tient: false, raison: 'mouvements_changes', convention: 'veille_au_soir', ecartCentimes: -1250,
    })
  })

  it('une convention gardée ne vote pas pour ses voisins : un relevé seul et nul reste inconnu à côté d’un gardé', () => {
    const seul = releve('seul', '2026-03-01', '2026-03-31', 5, [m('2026-03-03', 1)])
    const garde = { ...releve('garde', '2026-05-01', '2026-05-31', 9, [m('2026-05-04', 1)]), convention_du_solde: 'matin' as const }
    expect(conventions([seul, garde])).toEqual({ seul: null, garde: 'matin' })
  })

  it('un relevé qui ne tient plus dit l’écart, en centimes, de la somme en base à celle de l’import', () => {
    expect(relireLesControles(MENSUELS, [...RELEVE, m('2026-01-20', -0.07)])[1]).toMatchObject({ convention: 'matin', ecartCentimes: -7 })
    expect(relireLesControles(MENSUELS, RELEVE.filter((x) => x.date !== '2026-01-02'))[1]).toMatchObject({ ecartCentimes: 4000 })
  })
})

// CE QUE L'IMPORT FAIT DE LA CONVENTION (REL-BQ1-Q3 (A)) : la poser quand le fichier la prouve, la demander sinon.
describe('la convention que le fichier prouve à l’import (`conventionALImport`)', () => {
  const controle = (coherent: boolean) => ({ coherent, dateInitiale: '2026-01-01', dateFinale: '2026-01-31', soldeInitial: 1000, soldeFinal: 1000 })
  it('un relevé qui boucle et porte, au jour de son ouverture, des opérations au total non nul s’ouvre le matin', () => {
    expect(conventionALImport(controle(true), [m('2026-01-01', 12.5), m('2026-01-02', -3)] as { date: string; montant: number }[], null))
      .toEqual({ etat: 'prouvee', convention: 'matin', par: 'fichier' })
  })
  it('sans opération ce jour-là, ou à un total nul au centime, le fichier ne prouve rien : la question se pose', () => {
    expect(conventionALImport(controle(true), [{ date: '2026-01-02', montant: -3 }], null)).toEqual({ etat: 'a_demander', jour: '2026-01-01' })
    expect(conventionALImport(controle(true), [{ date: '2026-01-01', montant: 0.1 }, { date: '2026-01-01', montant: 0.2 }, { date: '2026-01-01', montant: -0.3 }], null))
      .toEqual({ etat: 'a_demander', jour: '2026-01-01' })
  })
  it('sans contrôle, ou un relevé qui ne boucle pas, rien à demander : il ne couvre rien', () => {
    expect(conventionALImport(null, [{ date: '2026-01-01', montant: 5 }], null)).toEqual({ etat: 'sans_objet' })
    expect(conventionALImport(controle(false), [{ date: '2026-01-01', montant: 5 }], null)).toEqual({ etat: 'sans_objet' })
  })
  it('ce qui se garde : la prouvée — par le fichier ou par l’enchaînement —, la réponse du cabinet, nulle pour « je ne sais pas », sans réponse ou sans objet', () => {
    const prouvee = { etat: 'prouvee', convention: 'matin', par: 'fichier' } as const
    const enchainee = { etat: 'prouvee', convention: 'veille_au_soir', par: 'enchainement' } as const
    const aDemander = { etat: 'a_demander', jour: '2026-01-01' } as const
    expect(conventionAGarder(prouvee, 'veille_au_soir')).toBe('matin')
    expect([conventionAGarder(enchainee, 'matin'), conventionAGarder(enchainee, null), conventionAGarder(enchainee, 'inconnue')])
      .toEqual(['veille_au_soir', 'veille_au_soir', 'veille_au_soir'])
    expect(conventionAGarder(aDemander, 'veille_au_soir')).toBe('veille_au_soir')
    expect(conventionAGarder(aDemander, 'matin')).toBe('matin')
    expect([conventionAGarder(aDemander, 'inconnue'), conventionAGarder(aDemander, null), conventionAGarder({ etat: 'sans_objet' }, 'matin')])
      .toEqual([null, null, null])
  })
})

// REL-BQ1-Q6 (A), décision du cabinet du 17/12/2026 : « Ne demander que si ni le fichier ni l'enchaînement des relevés ne le
// prouvent ; sinon garder ce que dit l'enchaînement. » Le fichier d'abord ; puis le relevé PRÉCÉDENT du compte, celui que la
// lecture lui donnera (le chaînage de `conventionsDesSoldes`) ; jamais une présomption (son suivant, le reste du compte). Ce qui
// est prouvé s'écrit (`conventionAGarder`) : un fait du fichier, qui survit au retrait de son précédent. Données FICTIVES.
describe('la convention que l’enchaînement avec le relevé précédent prouve à l’import (REL-BQ1-Q6 (A))', () => {
  type Deja = Controle & { source_fichier: string | null }
  const deja = (k: Controle, source_fichier: string): Deja => ({ ...k, source_fichier })
  /** Le contrôle du fichier de mars, à l'import : ouvert le 01/03 à `ouverture`, aucune opération ce jour-là (le fichier ne
   *  prouve rien), clos le 31/03. */
  const MARS = { coherent: true, dateInitiale: '2026-03-01', dateFinale: '2026-03-31', soldeInitial: 500, soldeFinal: 480 }
  const OPERATIONS_DE_MARS = [{ date: '2026-03-10', montant: -20 }]
  const importer = (controles: readonly Deja[] | null, fichier: string | null = 'mars.csv', controle = MARS, operations = OPERATIONS_DE_MARS) =>
    conventionALImport(controle, operations, controles === null ? null : { controles, fichier })
  // Février, chaîné au matin (clos la veille du 01/03 sur 500), ou à la veille au soir (clos le 01/03 sur 500).
  const FEV_MATIN = deja(releve('fevrier', '2026-02-01', '2026-02-28', 520, [m('2026-02-05', -20)]), 'fevrier.csv')
  const FEV_SOIR = deja(releve('fevrier-soir', '2026-01-31', '2026-03-01', 520, [m('2026-02-05', -20)]), 'fevrier-soir.csv')

  it('l’enchaînement prouve le matin : le précédent se termine la veille sur le solde d’ouverture — aucune question, la convention gardée', () => {
    const a = importer([FEV_MATIN])
    expect(a).toEqual({ etat: 'prouvee', convention: 'matin', par: 'enchainement' })
    expect(conventionAGarder(a, null)).toBe('matin')
  })
  it('l’enchaînement prouve la veille au soir : le précédent se termine le jour même sur ce solde', () => {
    expect(importer([FEV_SOIR])).toEqual({ etat: 'prouvee', convention: 'veille_au_soir', par: 'enchainement' })
  })
  it('le fichier prouve avant l’enchaînement, même quand celui-ci dit autre chose (un précédent arrêté avant une opération de son dernier jour)', () => {
    const avecLePremier = { ...MARS, soldeFinal: 490 }
    const operations = [{ date: '2026-03-01', montant: 10 }, { date: '2026-03-10', montant: -20 }]
    expect(importer([FEV_SOIR], 'mars.csv', avecLePremier, operations)).toEqual({ etat: 'prouvee', convention: 'matin', par: 'fichier' })
  })
  it('ni l’un ni l’autre : le premier relevé du compte, un trou, un précédent clos la veille sur un autre solde, des relevés non lus', () => {
    const question = { etat: 'a_demander', jour: '2026-03-01' }
    expect(importer([])).toEqual(question)
    expect(importer([deja(releve('janvier', '2026-01-01', '2026-01-31', 520, []), 'janvier.csv')])).toEqual(question)
    expect(importer([deja(releve('fevrier', '2026-02-01', '2026-02-28', 521, [m('2026-02-05', -20)]), 'fevrier.csv')])).toEqual(question)
    expect(importer(null)).toEqual(question)
    // Le relevé qui suit (un import d'un mois passé) ne prouve rien de celui qu'on importe : une présomption de la même banque.
    expect(importer([deja(releve('avril', '2026-04-01', '2026-04-30', 480, []), 'avril.csv')])).toEqual(question)
    // Un solde du précédent non lu : rien ne s'enchaîne.
    expect(importer([{ ...FEV_MATIN, solde_final: null as unknown as number }])).toEqual(question)
  })
  it('un enchaînement contradictoire ne prouve rien : clos le jour même sur un autre solde (« pas la veille au soir »), ou un précédent qui dépend de l’identifiant', () => {
    const question = { etat: 'a_demander', jour: '2026-03-01' }
    expect(importer([deja(releve('fevrier-soir', '2026-01-31', '2026-03-01', 530, [m('2026-02-05', -20)]), 'fevrier-soir.csv')])).toEqual(question)
    // Un relevé d'un seul jour, le 01/03, déjà importé sous un autre nom, clos sur le même solde : rangé avant lui, le fichier a
    // février pour précédent (le matin) ; rangé après, ce relevé (la veille au soir). Deux conventions : rien n'est prouvé.
    const unJour = { ...MARS, dateFinale: '2026-03-01', soldeFinal: 500 }
    const jumeau = deja(releve('jumeau', '2026-03-01', '2026-03-01', 500, []), 'jumeau.pdf')
    expect(importer([FEV_MATIN, jumeau], 'un-jour.csv', unJour, [])).toEqual(question)
    // Le même relevé, sous le même nom : son contrôle est celui que l'import remplace, il ne s'enchaîne pas à lui-même.
    expect(importer([FEV_MATIN, jumeau], 'jumeau.pdf', unJour, [])).toEqual({ etat: 'prouvee', convention: 'matin', par: 'enchainement' })
  })
  it('le même relevé déjà importé sous un autre nom ne retire pas la preuve : rangé après lui, le fichier ne s’enchaîne à rien, rangé avant, à février', () => {
    const autreNom = deja(releve('mars-pdf', '2026-03-01', '2026-03-31', 500, [m('2026-03-10', -20)]), 'mars.pdf')
    expect(importer([FEV_MATIN, autreNom])).toEqual({ etat: 'prouvee', convention: 'matin', par: 'enchainement' })
    expect(importer([FEV_MATIN, autreNom], 'mars.pdf')).toEqual({ etat: 'prouvee', convention: 'matin', par: 'enchainement' })
    // Un jumeau d'un seul jour, clos le 01/03 sur un autre solde : « pas la veille au soir » ne dit aucune convention, celle de
    // février reste la seule.
    const unJour = { ...MARS, dateFinale: '2026-03-01', soldeFinal: 500 }
    const autreSolde = deja(releve('jumeau', '2026-03-01', '2026-03-01', 510, []), 'jumeau.pdf')
    expect(importer([FEV_MATIN, autreSolde], 'un-jour.csv', unJour, [])).toEqual({ etat: 'prouvee', convention: 'matin', par: 'enchainement' })
  })
  it('la preuve est celle de la lecture : gardée nulle, le chaînage dit la même convention ; gardée, elle survit au retrait de son précédent', () => {
    const fichier = releve('mars', '2026-03-01', '2026-03-31', 500, [m('2026-03-10', -20)])
    for (const precedent of [FEV_MATIN, FEV_SOIR]) {
      const a = importer([precedent])
      if (a.etat !== 'prouvee') throw new Error('prouvée attendue')
      expect(conventionsDesSoldes([precedent, fichier]).get(fichier)).toBe(a.convention)
      // Le précédent retiré : nulle, le relevé seul ne dirait plus rien ; gardée, il garde la sienne.
      expect(conventionsDesSoldes([fichier]).get(fichier)).toBeNull()
      const garde = { ...fichier, convention_du_solde: conventionAGarder(a, null) }
      expect(conventionsDesSoldes([garde]).get(garde)).toBe(a.convention)
      expect(relireLesControles([garde], [m('2026-03-10', -20)]).map(tient))
        .toEqual([{ convention: a.convention, couvre: { debut: a.convention === 'matin' ? '2026-03-01' : '2026-03-02', fin: '2026-03-31' } }])
    }
  })
})

// LES CAS DE L'ESSAI EN BASE (supabase/essais/conventionDuSoldeEtCouvertureRelue.sql, étapes 1 à 16), rejoués par le module : la
// couverture que `couverture_du_releve` rend sous la préparée n° 55 — les mois des mouvements, moins ceux d'un jour qu'un relevé
// qui ne tient plus perd (du premier jour le matin, du lendemain la veille au soir) et qu'aucun relevé qui tient du même compte ne
// couvre. Les mêmes chiffres : un écart entre le module et la base fait rougir l'un ou l'autre. Les mois attendus sont recopiés
// de l'essai ; la règle des comptes attendus (MCB4) est gardée ailleurs (lib/releveParCompte.test.ts).
describe('les cas de l’essai en base (préparée n° 55)', () => {
  type K = ControleARelire & { solde_initial: number; solde_final: number; somme_mouvements: number }
  const k = (id: string, si: number, sf: number, somme: number, coherent: boolean, debut: string, fin: string, convention: ConventionDuSolde | null): K => ({
    id, coherent, periode_debut: debut, periode_fin: fin, solde_initial: si, solde_final: sf, somme_mouvements: somme, convention_du_solde: convention,
  })
  const PRINCIPAL = [m('2025-12-31', -5), m('2026-01-01', 100), m('2026-01-15', -30), m('2026-02-10', -20), m('2026-03-05', -1)]
  const AJOUT = m('2026-01-20', -7)
  const B = [m('2026-01-12', -3), m('2026-02-12', -4), m('2026-03-12', -6)]
  const TOUS = '2025-12-01,2026-01-01,2026-02-01,2026-03-01'
  const SANS_JANVIER = '2025-12-01,2026-02-01,2026-03-01'
  const lendemain = (j: string) => new Date(Date.UTC(Number(j.slice(0, 4)), Number(j.slice(5, 7)) - 1, Number(j.slice(8, 10)) + 1)).toISOString().slice(0, 10)
  function couverture(comptes: readonly { controles: K[]; lignes: MouvementARelire[] }[]): string {
    const mois = new Set<string>()
    const perdus = new Set<string>()
    for (const { controles, lignes } of comptes) {
      for (const l of lignes) mois.add(`${l.date.slice(0, 7)}-01`)
      const couverts = periodesCouvertes(controles, lignes)
      for (const r of relireLesControles(controles, lignes)) {
        if (r.tient || r.raison !== 'mouvements_changes') continue
        const debut = r.controle.periode_debut as string
        for (let j = r.convention === 'matin' ? debut : lendemain(debut); j <= (r.controle.periode_fin as string); j = lendemain(j)) {
          if (!couverts.some((p) => p.debut <= j && j <= p.fin)) perdus.add(`${j.slice(0, 7)}-01`)
        }
      }
    }
    return [...mois].filter((x) => !perdus.has(x)).sort().join(',')
  }
  const seul = (controles: K[], ajout = false) => couverture([{ controles, lignes: ajout ? [...PRINCIPAL, AJOUT] : PRINCIPAL }])
  const janvier = (convention: ConventionDuSolde | null) => k('janvier', 1000, 1070, 70, true, '2026-01-01', '2026-01-31', convention)
  const janvierDuSoir = (convention: ConventionDuSolde) => k('janvier', 1000, 1070, 70, true, '2025-12-31', '2026-01-31', convention)
  const decembre = k('decembre', 1005, 1000, -5, true, '2025-12-01', '2025-12-31', null)

  it('1 à 3 : sans relevé, les mois des mouvements ; un relevé qui tient ne retire rien ; un mouvement ajouté retire janvier', () => {
    expect([seul([]), seul([janvier('matin')]), seul([janvier('matin')], true)]).toEqual([TOUS, TOUS, SANS_JANVIER])
  })
  it('4 à 6 : la veille au soir, le jour d’ouverture n’est pas au relevé ; gardé « matin », il perd aussi le 31/12', () => {
    expect([seul([janvierDuSoir('veille_au_soir')]), seul([janvierDuSoir('matin')]), seul([janvierDuSoir('veille_au_soir')], true)])
      .toEqual([TOUS, '2026-02-01,2026-03-01', SANS_JANVIER])
  })
  it('7 à 10 : le chaînage, l’inconnue, la gardée qui l’emporte, l’incohérent', () => {
    expect(seul([decembre, k('janvier', 1000, 1077, 77, true, '2026-01-01', '2026-01-31', null)])).toBe(SANS_JANVIER)
    expect(seul([k('janvier', 1000, 1077, 77, true, '2026-01-01', '2026-01-31', null)])).toBe(TOUS)
    expect(seul([decembre, k('janvier', 1000, 970, -30, true, '2026-01-01', '2026-01-31', 'veille_au_soir')])).toBe(TOUS)
    expect(seul([k('janvier', 1000, 1100, 77, false, '2026-01-01', '2026-01-31', 'matin')])).toBe(TOUS)
  })
  it('11 à 13 : deux relevés qui se recouvrent ; deux comptes, chacun sur ses mouvements', () => {
    expect(seul([k('a', 1000, 1050, 50, true, '2026-01-01', '2026-02-15', 'matin'), k('b', 1070, 1050, -20, true, '2026-02-01', '2026-02-28', 'matin')], true))
      .toBe(SANS_JANVIER)
    const principal = { controles: [k('p-fevrier', 1070, 1050, -20, true, '2026-02-01', '2026-02-28', 'matin')], lignes: PRINCIPAL }
    expect(couverture([principal, { controles: [k('b-fevrier', 500, 496, -4, true, '2026-02-01', '2026-02-28', 'matin')], lignes: B }])).toBe(TOUS)
    expect(couverture([principal, { controles: [k('b-fevrier', 500, 490, -10, true, '2026-02-01', '2026-02-28', 'matin')], lignes: B }]))
      .toBe('2025-12-01,2026-01-01,2026-03-01')
  })
  it('14 à 16 : le précédent qui va le plus loin, « pas la veille au soir », le relevé d’un seul jour', () => {
    expect(seul([k('a', 1005, 1070, 65, true, '2025-12-01', '2026-01-31', null), k('b', 1100, 1070, -30, true, '2026-01-10', '2026-01-20', null),
      k('c', 1070, 1045, -25, true, '2026-02-01', '2026-02-28', null)])).toBe('2025-12-01,2026-01-01,2026-03-01')
    expect(seul([k('x', 1000, 1070, 70, true, '2026-01-01', '2026-01-31', null), k('y', 2000, 1975, -25, true, '2026-01-31', '2026-02-28', null),
      k('z', 1975, 1974, -1, true, '2026-03-01', '2026-03-31', null), k('v', 1974, 1974, 0, true, '2026-04-01', '2026-04-30', null),
      k('w', 1974, 1974, 0, true, '2026-04-30', '2026-05-31', null)])).toBe('2025-12-01,2026-03-01')
    expect(seul([k('jour', 1000, 1005, 5, true, '2026-01-15', '2026-01-15', 'veille_au_soir')])).toBe(TOUS)
  })
})

describe('Filet du 01/01/2027 — couvertureRelue', () => {
  // filet-couverture#1 : les lecteurs rangent les contrôles par identifiant (un uuid), donc dans un ordre quelconque. Reçus
  // février, décembre, janvier, les trois mois se réunissent de nouveau en une seule période, du 1er décembre au 28 février.
  it('des contrôles reçus dans le désordre se réunissent comme s’ils étaient reçus dans l’ordre', () => {
    expect(periodesCouvertes([KF, KD, KJ], RELEVE)).toEqual([{ debut: '2025-12-01', fin: '2026-02-28' }])
    expect(periodesCouvertes([KJ, KF, KD], RELEVE)).toEqual([{ debut: '2025-12-01', fin: '2026-02-28' }])
  })
})
