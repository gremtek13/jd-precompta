import { describe, expect, it } from 'vitest'
import {
  COUVERTURE_RELUE_PREVUE, conventionsDesSoldes, estUnReleveControle, lectureIncomplete, periodesCouvertes, relireLesControles,
  type ControleARelire, type ControleRelu, type ConventionDuSolde, type MouvementARelire,
} from './couvertureRelue'
import { entierTire, tirage } from '../test/encaissementsBatterie'

// LE JOUR « COUVERT », REVÉRIFIÉ À LA LECTURE (REL-BQ1 (A), REL-BQ1-Q1 (A) ; docs/conceptions/70-…, § 2). Ce que ces cas
// gardent : la convention du solde d'ouverture d'un relevé (le matin de son premier jour, ou la veille au soir) se lit UNE
// fois, au chaînage des soldes, jamais à la somme qui tombe juste ; un contrôle cohérent ne couvre alors sa période que si
// les mouvements de son compte y font encore la somme mesurée à l'import, en centimes entiers ; sans chaînage qui tranche, il
// ne couvre rien. Deux relevés qui se recouvrent, le même fichier sous deux noms, un relevé coupé, un dédoublonnage manqué ;
// un mouvement retiré, ajouté ou réinséré à un autre jour ; une lecture incomplète ; la charge, linéaire. Données FICTIVES.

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
  it('le drapeau est baissé jusqu’à la décision du cabinet : aucun lecteur ne relit encore ses contrôles', () => {
    expect(COUVERTURE_RELUE_PREVUE).toBe(false)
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

  it('après un trou, la convention que tous les chaînages du compte disent ; s’ils se contredisent, aucune', () => {
    const KN = releve('novembre', '2025-11-01', '2025-11-30', 900, [m('2025-11-10', 100)])
    const KM = releve('mars', '2026-03-01', '2026-03-31', 0, [m('2026-03-03', 10)])
    // Novembre et décembre chaînés au matin ; mars vient après un trou (février absent) : il prend le matin du compte.
    expect(conventions([KN, KD, KM])).toEqual({ novembre: 'matin', decembre: 'matin', mars: 'matin' })
    // Un chaînage de la veille au soir ailleurs sur le compte : mars ne sait plus ; novembre garde celui de son suivant.
    const X = releve('x', '2026-01-31', '2026-02-27', KJ.solde_final, [])
    expect(conventions([KN, KD, KJ, X, KM])).toEqual({ novembre: 'matin', decembre: 'matin', janvier: 'matin', x: 'veille_au_soir', mars: null })
  })

  it('un relevé qui s’ouvre le jour où son précédent ferme, sur un autre solde, n’est pas de la veille au soir : le matin si le compte l’est, sinon rien', () => {
    const P = releve('p', '2026-01-01', '2026-01-31', 0, [m('2026-01-31', -50)])
    const S = releve('s', '2026-01-31', '2026-02-28', 0, [m('2026-01-31', -50), m('2026-02-02', 10)])
    expect(conventions([P, S])).toEqual({ p: null, s: null })
    const O = releve('o', '2025-12-01', '2025-12-31', 50, [m('2025-12-02', -50)])
    expect(conventions([O, P, S])).toEqual({ o: 'matin', p: 'matin', s: 'matin' })
  })

  it('une clôture la veille sur un autre solde ne chaîne rien : le relevé prend la convention du compte', () => {
    // La banque de la veille au soir ; le relevé suivant s'ouvre le lendemain de la clôture de janvier, 70 € plus haut : un jour
    // manque entre les deux (ses opérations ne sont dans aucun fichier), ce n'est pas un matin.
    const SM = releve('fevrier-soir', '2026-02-01', '2026-02-28', SJ.solde_final + 70, [m('2026-02-10', -30)])
    expect(conventions([SD, SJ, SM])).toEqual({ 'decembre-soir': 'veille_au_soir', 'janvier-soir': 'veille_au_soir', 'fevrier-soir': 'veille_au_soir' })
    // Lu la veille au soir, il ne couvre pas le 1er février, qu'une connexion bancaire a pu apporter.
    expect(relireLesControles([SD, SJ, SM], [...RELEVE_SOIR, m('2026-02-01', 70), m('2026-02-10', -30)]).map(tient)[2])
      .toEqual({ convention: 'veille_au_soir', couvre: { debut: '2026-02-02', fin: '2026-02-28' } })
  })

  it('un relevé inclus dans un autre ne sert pas de précédent : le suivant se chaîne à celui qui va le plus loin (lib/suiteDesReleves.ts)', () => {
    const T1 = [m('2026-01-05', 100), m('2026-02-10', -40), m('2026-03-20', 15)]
    const TRIMESTRE = releve('trimestre', '2026-01-01', '2026-03-31', 500, T1)
    const FEV = releve('fevrier-bis', '2026-02-01', '2026-02-28', 600, [m('2026-02-10', -40)])
    const AVRIL = releve('avril', '2026-04-01', '2026-04-30', TRIMESTRE.solde_final, [m('2026-04-02', 8)])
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

  it('cas (A), fidèle : R2 s’ouvre sur un autre solde que la clôture de R1, il se lit au matin du compte, et janvier est couvert', () => {
    expect(conventions([RN, R1, R2])).toEqual({ novembre: 'matin', r1: 'matin', r2: 'matin' })
    expect(periodesCouvertes([RN, R1, R2], EN_BASE_A)).toEqual([{ debut: '2025-11-01', fin: '2026-01-31' }])
  })

  it('cas (A) : le loyer réinséré le 2 janvier — R2 ne tient plus, janvier ne se dit plus couvert (le loyer compterait deux fois)', () => {
    // Lue la veille au soir, la somme de R2 retomberait juste (le loyer du 2 remplace celui du 1er) : jamais à la somme.
    expect(periodesCouvertes([RN, R1, R2], [...EN_BASE_A, LOYER_REINSERE])).toEqual([{ debut: '2025-11-01', fin: '2026-01-01' }])
    expect(tient(relireLesControles([RN, R1, R2], [...EN_BASE_A, LOYER_REINSERE])[2])).toEqual({ raison: 'mouvements_changes' })
  })

  it('cas (A), sans novembre : aucun chaînage ne tranche, ni R1 ni R2 ne couvrent rien', () => {
    expect(periodesCouvertes([R1, R2], [...DECEMBRE_A, m('2026-01-15', 500), LOYER_REINSERE])).toEqual([])
  })

  it('deux relevés fidèles qui se recouvrent (du 1er au 15 février) tiennent tous les deux, l’un au chaînage, l’autre à la convention du compte', () => {
    const A = releve('A', '2026-01-01', '2026-02-15', KD.solde_final, [...JANVIER, ...FEVRIER.filter((x) => x.date <= '2026-02-15')])
    const B = releve('B', '2026-02-01', '2026-02-28', KJ.solde_final, FEVRIER)
    expect(relireLesControles([KD, A, B], RELEVE).map((r) => r.tient)).toEqual([true, true, true])
    expect(periodesCouvertes([KD, A, B], RELEVE)).toEqual([{ debut: '2025-12-01', fin: '2026-02-28' }])
  })

  it('le même fichier importé sous deux noms : les deux tiennent', () => {
    const bis = { ...KF, id: 'fevrier-bis' }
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
    const B = releve('B', '2026-02-01', '2026-02-28', KJ.solde_final, FEVRIER)
    const enDouble = [...RELEVE, ...FEVRIER.filter((x) => x.date <= '2026-02-15')]
    expect(relireLesControles([KD, A, B], enDouble).map((r) => r.tient)).toEqual([true, false, false])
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
    // Un relevé par mois, deux cent cinquante fois : chaque mois s'ouvre au matin sur la clôture du précédent, et chacun se relit.
    const controles = Array.from({ length: 3000 }, (_, i) => {
      const mois = i % 12
      const fin = new Date(Date.UTC(2026, mois + 1, 0)).toISOString().slice(0, 10)
      return releve(`k${i}`, `2026-${String(mois + 1).padStart(2, '0')}-01`, fin, 0, [])
    })
    const relus = relireLesControles(controles, enBase)
    expect(relus.filter((r) => r.tient || r.raison === 'mouvements_changes')).toHaveLength(3000)
    // Une lecture par champ et par mouvement : une lecture qui filtrerait le relevé pour chaque contrôle en ferait neuf
    // millions de plus. Le temps, lui, se mesure au banc de charge (outils/charge/annee.mts, « Ma banque »).
    expect(lectures).toBe(6000)
  })
})
