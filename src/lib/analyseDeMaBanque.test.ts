import { describe, expect, it, vi } from 'vitest'
import * as module from './analyseDeMaBanque'
import {
  analyseDeMaBanque, anneeDeMaBanque, dernierJourDuMois, finDeCouverture, intervallesCouverts, memeJourLAnneeDAvant,
  motsDeLAnnee, sourceDUnCompte, variationEnPourcent, type ControleAnalyse, type MouvementAnalyse, type SourceDUnCompte,
} from './analyseDeMaBanque'
import { motsDuCabinet } from './espaceVentes'
import type { CompteDuClient } from './banqueClientParCompte'

// « MON ANNÉE » DANS « MA BANQUE » (demande du cabinet du 16/11/2026). Ce que ces cas gardent : un mois ne se compte que
// couvert par un relevé contrôlé cohérent ; un mois non couvert n'a aucun chiffre ; les montants en centimes entiers ; la
// comparaison au cumul à date, contre la même période couverte de l'année d'avant, sinon tue avec sa raison ; une lecture
// partielle muette ; plusieurs comptes, chacun le sien, jamais leur total. Données FICTIVES.
//
// Ces cas jugent la couverture comme à l'import : le drapeau `COUVERTURE_RELUE_PREVUE` y est tenu BAISSÉ (l'état d'avant la
// n° 55, gardé tant que son code existe, et le premier geste d'un retour) ; ses relevés ne portent ni soldes ni somme. Levé —
// la production depuis le 18/12/2026 —, la couverture relue se joue dans couvertureRelueBranchee.test.ts, dans ses deux états.
vi.mock('./couvertureRelue', async (original) => ({
  ...await original<typeof import('./couvertureRelue')>(),
  COUVERTURE_RELUE_PREVUE: false,
}))

const controle = (o: Partial<ControleAnalyse>): ControleAnalyse => ({
  id: 'c0', coherent: true, periode_debut: '2026-01-01', periode_fin: '2026-01-31', ...o,
})
const mvt = (id: string, date: string, montant: number, compte?: string): MouvementAnalyse => ({ id, date, montant, compte_bancaire_id: compte })
const lue = (s: SourceDUnCompte) => { if (s.etat !== 'lue') throw new Error('source non lue'); return s }
const AUJOURD_HUI = '2026-11-16'

describe('les périodes couvertes', () => {
  it('se réunissent quand elles se touchent ou se chevauchent ; un relevé incohérent ou non daté ne couvre rien', () => {
    expect(intervallesCouverts([
      controle({ id: 'a', periode_debut: '2026-02-01', periode_fin: '2026-02-28' }),
      controle({ id: 'b', periode_debut: '2026-01-01', periode_fin: '2026-01-31' }),
      controle({ id: 'c', periode_debut: '2026-02-20', periode_fin: '2026-03-10' }),
      controle({ id: 'd', periode_debut: '2026-05-01', periode_fin: '2026-05-31', coherent: false }),
      controle({ id: 'e', periode_debut: null, periode_fin: '2026-06-30' }),
      controle({ id: 'f', periode_debut: '2026-07-01', periode_fin: null }),
      controle({ id: 'g', periode_debut: '2026-09-10', periode_fin: '2026-09-01' }),
    ])).toEqual([{ debut: '2026-01-01', fin: '2026-03-10' }])
  })

  it('le calendrier civil : fin de mois, bissextile, même jour un an plus tôt', () => {
    expect(dernierJourDuMois('2024-02')).toBe('2024-02-29')
    expect(dernierJourDuMois('2026-02')).toBe('2026-02-28')
    expect(dernierJourDuMois('2026-12')).toBe('2026-12-31')
    expect(memeJourLAnneeDAvant('2028-02-29')).toBe('2027-02-28')
    expect(memeJourLAnneeDAvant('2026-11-10')).toBe('2025-11-10')
    expect(finDeCouverture([{ debut: '2026-01-01', fin: '2026-03-10' }], '2026-03-11')).toBeNull()
  })
})

describe('une année', () => {
  // 2026 : janvier à octobre couverts sans interruption, mars excepté (aucun relevé) ; novembre jusqu'au 10.
  const controles = [
    controle({ id: 'j', periode_debut: '2026-01-01', periode_fin: '2026-02-28' }),
    controle({ id: 'a', periode_debut: '2026-04-01', periode_fin: '2026-10-31' }),
    controle({ id: 'n', periode_debut: '2026-11-01', periode_fin: '2026-11-10' }),
  ]
  const mouvements = [
    mvt('1', '2026-01-05', 0.1), mvt('2', '2026-01-06', 0.2), mvt('3', '2026-01-20', -39.99),
    mvt('4', '2026-03-15', 1000), // un mois non couvert : il ne se compte nulle part
    mvt('5', '2026-11-05', 200), mvt('6', '2026-11-12', 50), // le 12 n'est couvert par aucun relevé
  ]
  const source = lue(sourceDUnCompte(mouvements, controles, AUJOURD_HUI))
  const a = anneeDeMaBanque(source, 2026, AUJOURD_HUI)

  it('chaque mois dit sa couverture ; un mois non couvert n’a aucun chiffre ; les montants en centimes entiers', () => {
    expect(a.mois.map((m) => m.etat)).toEqual(['couvert', 'couvert', 'non_couvert', 'couvert', 'couvert', 'couvert', 'couvert',
      'couvert', 'couvert', 'couvert', 'en_partie', 'a_venir'])
    expect(a.mois[0]).toEqual({ mois: '2026-01', etat: 'couvert', entrees: 30, sorties: 3999, difference: -3969 })
    expect(a.mois[2]).toEqual({ mois: '2026-03', etat: 'non_couvert' })
    expect(a.mois[10]).toEqual({ mois: '2026-11', etat: 'en_partie', jusquAu: '2026-11-10', entrees: 20000, sorties: 0, difference: 20000 })
    expect(a.totaux).toEqual({ entrees: 20030, sorties: 3999, difference: 16031 })
    expect(a.complete).toBe(false)
    expect(a.moisCouvertsEnEntier).toBe(9)
    const mots = motsDeLAnnee(a)
    expect(mots).toContain('9 mois sur 12')
    expect(mots).toContain('Non couvert : mars 2026')
    expect(mots).toContain('novembre 2026 se compte jusqu’au 10/11/2026')
    expect(mots).toContain('À venir : décembre 2026')
  })

  it('la comparaison se tait quand le 1er janvier de l’année d’avant n’est pas couvert, et le dit', () => {
    expect(a.comparaison).toEqual({ etat: 'tue', raison: 'Pas de comparaison avec 2025 : ton relevé n’y est pas couvert sans interruption du 01/01/2025 au 28/02/2025.' })
  })

  it('les années offertes : de la plus ancienne à l’année en cours, sans trou', () => {
    const s = lue(sourceDUnCompte([mvt('x', '2023-06-01', 1)], controles, AUJOURD_HUI))
    expect(s.annees).toEqual([2026, 2025, 2024, 2023])
  })
})

// Parcours du praticien (18/12/2026) : le mois civil en cours, qu'aucun relevé ne peut encore couvrir, se lisait « non
// couvert » et réclamait un relevé. Il se dit « en cours » ; il ne se compte toujours pas : aucun chiffre ne change.
describe('le mois en cours', () => {
  // 2025 et 2026 couverts jusqu'au 30/11 ; des mouvements en décembre 2026 (sans relevé), dont un daté après le jour même.
  const controles = [controle({ id: 'p', periode_debut: '2025-01-01', periode_fin: '2026-11-30' })]
  const mouvements = [
    mvt('1', '2025-03-10', 500), mvt('2', '2025-12-05', -120), mvt('3', '2026-03-10', 800), mvt('4', '2026-11-20', -50),
    mvt('5', '2026-12-02', 300), mvt('6', '2026-12-10', -75.5),
  ]
  const source = lue(sourceDUnCompte(mouvements, controles, '2026-12-18'))
  const enCours = anneeDeMaBanque(source, 2026, '2026-12-18')
  // « Avant » : la même source vue le 1er janvier suivant, décembre devenu un mois passé « non couvert » — la règle d'hier.
  const avant = anneeDeMaBanque(source, 2026, '2027-01-01')

  it('se dit « en cours », sans réclamer de relevé', () => {
    expect(enCours.mois[11]).toEqual({ mois: '2026-12', etat: 'en_cours' })
    expect(avant.mois[11]).toEqual({ mois: '2026-12', etat: 'non_couvert' })
    expect(module.libelleDeLaCouverture(enCours.mois[11])).toBe('en cours')
    const mots = motsDeLAnnee(enCours)
    expect(mots).toContain('En cours : décembre 2026.')
    expect(mots).not.toMatch(/Non couvert|envoie-le/)
    expect(motsDeLAnnee(avant)).toContain('Non couvert : décembre 2026 — s’il manque un relevé, envoie-le dans « Mes pièces ».')
    expect(motsDuCabinet(mots)).toEqual([])
  })

  it('ne se compte pas : totaux, mois couverts, année complète et comparaison égaux à ceux d’hier', () => {
    expect(enCours.totaux).toEqual(avant.totaux)
    expect(enCours.totaux).toEqual({ entrees: 80000, sorties: 5000, difference: 75000 })
    expect(enCours.moisCouvertsEnEntier).toBe(avant.moisCouvertsEnEntier)
    expect(enCours.complete).toBe(false)
    expect(enCours.comparaison).toEqual(avant.comparaison)
    // Les douze mois, chiffres compris, identiques à part l'état de décembre.
    expect(enCours.mois.slice(0, 11)).toEqual(avant.mois.slice(0, 11))
    const [courbe] = module.courbesDesAnnees(source, [2026], 'entrees', '2026-12-18')
    const [courbeAvant] = module.courbesDesAnnees(source, [2026], 'entrees', '2027-01-01')
    expect(courbe.points[11]).toEqual({ mois: '2026-12', etat: 'en_cours' })
    expect({ total: courbe.total, moisCouverts: courbe.moisCouverts, troncons: courbe.troncons })
      .toEqual({ total: courbeAvant.total, moisCouverts: courbeAvant.moisCouverts, troncons: courbeAvant.troncons })
  })

  it('un mois passé non couvert garde « non couvert » ; le mois en cours couvert en partie reste « en partie »', () => {
    const trou = lue(sourceDUnCompte(mouvements, [controle({ id: 'q', periode_debut: '2026-01-01', periode_fin: '2026-09-30' })], '2026-12-18'))
    expect(anneeDeMaBanque(trou, 2026, '2026-12-18').mois.slice(9).map((m) => m.etat)).toEqual(['non_couvert', 'non_couvert', 'en_cours'])
    const partiel = lue(sourceDUnCompte(mouvements, [controle({ id: 'r', periode_debut: '2026-01-01', periode_fin: '2026-12-05' })], '2026-12-18'))
    expect(anneeDeMaBanque(partiel, 2026, '2026-12-18').mois[11]).toMatchObject({ etat: 'en_partie', jusquAu: '2026-12-05', entrees: 30000 })
    // Relecture adverse du 18/12/2026 : un relevé contrôlé qui commence APRÈS le 1er du mois en cours prouve que celui des premiers
    // jours peut exister, et manque. Le mois n'est pas « en cours » (rien n'y serait réclamé) : il reste « non couvert ».
    const trouEnTete = lue(sourceDUnCompte(mouvements, [
      controle({ id: 's', periode_debut: '2026-01-01', periode_fin: '2026-11-30' }),
      controle({ id: 't', periode_debut: '2026-12-05', periode_fin: '2026-12-15' }),
    ], '2026-12-18'))
    const decembre = anneeDeMaBanque(trouEnTete, 2026, '2026-12-18')
    expect(decembre.mois[11]).toEqual({ mois: '2026-12', etat: 'non_couvert' })
    expect(motsDeLAnnee(decembre)).toContain('Non couvert : décembre 2026 — s’il manque un relevé, envoie-le dans « Mes pièces ».')
    // Une année passée n'a pas de mois en cours.
    expect(anneeDeMaBanque(trou, 2025, '2026-12-18').mois.every((m) => m.etat === 'non_couvert')).toBe(true)
  })
})

describe('la comparaison à l’année d’avant', () => {
  const mouvements = [
    mvt('a1', '2025-01-10', 1000), mvt('a2', '2025-06-10', -400), mvt('a3', '2025-11-11', 999), // après le 10/11 : hors du cumul
    mvt('b1', '2026-01-10', 1200), mvt('b2', '2026-06-10', -300),
  ]

  it('au cumul à date : du 1er janvier au dernier jour couvert sans interruption, contre la même période', () => {
    const s = lue(sourceDUnCompte(mouvements, [
      controle({ id: '1', periode_debut: '2025-01-01', periode_fin: '2025-12-31' }),
      controle({ id: '2', periode_debut: '2026-01-01', periode_fin: '2026-11-10' }),
    ], AUJOURD_HUI))
    const c = anneeDeMaBanque(s, 2026, AUJOURD_HUI).comparaison
    expect(c).toEqual({
      etat: 'lue', jusquAu: '2026-11-10', jusquAuN1: '2025-11-10', interrompue: false,
      n: { entrees: 120000, sorties: 30000, difference: 90000 },
      n1: { entrees: 100000, sorties: 40000, difference: 60000 },
    })
    expect(variationEnPourcent(120000, 100000)).toBe('+20 %')
    expect(variationEnPourcent(30000, 40000)).toBe('−25 %')
    expect(variationEnPourcent(1, 0)).toBeNull()
    // Une année passée, couverte en entier : toute l'année.
    const passee = anneeDeMaBanque(s, 2025, AUJOURD_HUI)
    expect(passee.complete).toBe(true)
    expect(passee.comparaison).toEqual({ etat: 'tue', raison: 'Pas de comparaison avec 2024 : ton relevé n’y est pas couvert sans interruption du 01/01/2024 au 31/12/2024.' })
  })

  it('le 1er janvier non couvert : tue ; une interruption plus tard : la comparaison s’arrête avant, et le dit', () => {
    const sansDebut = lue(sourceDUnCompte(mouvements, [controle({ periode_debut: '2026-02-01', periode_fin: '2026-10-31' })], AUJOURD_HUI))
    expect(anneeDeMaBanque(sansDebut, 2026, AUJOURD_HUI).comparaison)
      .toEqual({ etat: 'tue', raison: 'Pas de comparaison : le 1er janvier 2026 n’est couvert par aucun relevé contrôlé.' })
    const coupee = lue(sourceDUnCompte(mouvements, [
      controle({ id: '1', periode_debut: '2025-01-01', periode_fin: '2025-12-31' }),
      controle({ id: '2', periode_debut: '2026-01-01', periode_fin: '2026-03-31' }),
      controle({ id: '3', periode_debut: '2026-05-01', periode_fin: '2026-10-31' }),
    ], AUJOURD_HUI))
    const c = anneeDeMaBanque(coupee, 2026, AUJOURD_HUI).comparaison
    expect(c).toMatchObject({ etat: 'lue', jusquAu: '2026-03-31', jusquAuN1: '2025-03-31', interrompue: true })
    if (c.etat === 'lue') expect(c.n.entrees).toBe(120000)
  })
})

describe('« Comparer les années » : les courbes', () => {
  // 2025 : janvier à juin couverts, juillet non couvert, août à décembre couverts. 2026 : janvier et février couverts, mars
  // non couvert, avril à octobre couverts, novembre jusqu'au 10, décembre à venir. 2024 : aucun relevé.
  const controles = [
    controle({ id: 'p1', periode_debut: '2025-01-01', periode_fin: '2025-06-30' }),
    controle({ id: 'p2', periode_debut: '2025-08-01', periode_fin: '2025-12-31' }),
    controle({ id: 'j', periode_debut: '2026-01-01', periode_fin: '2026-02-28' }),
    controle({ id: 'a', periode_debut: '2026-04-01', periode_fin: '2026-10-31' }),
    controle({ id: 'n', periode_debut: '2026-11-01', periode_fin: '2026-11-10' }),
  ]
  const mouvements = [
    mvt('1', '2025-01-10', 1000), mvt('2', '2025-01-20', -1500.01), mvt('3', '2025-07-04', 999), // juillet 2025 : non couvert
    mvt('4', '2026-01-05', 0.1), mvt('5', '2026-01-06', 0.2), mvt('6', '2026-11-05', 200),
    mvt('7', '2024-05-01', 50),
  ]
  const source = lue(sourceDUnCompte(mouvements, controles, AUJOURD_HUI))

  it('les années cochées d’emblée : l’année en cours et la précédente, si le relevé la touche', () => {
    expect(module.anneesCocheesParDefaut(source, AUJOURD_HUI)).toEqual([2026, 2025])
    const seule = lue(sourceDUnCompte([], [controle({})], AUJOURD_HUI))
    expect(seule.annees).toEqual([2026])
    expect(module.anneesCocheesParDefaut(seule, AUJOURD_HUI)).toEqual([2026])
  })

  it('un point par mois couvert, aucun pour un mois non couvert ou à venir ; le mois en partie à part, non relié', () => {
    const [n, n1] = module.courbesDesAnnees(source, [2026, 2025], 'entrees', AUJOURD_HUI)
    expect(n.annee).toBe(2026)
    expect(n.points.map((p) => p.etat)).toEqual(['couvert', 'couvert', 'non_couvert', 'couvert', 'couvert', 'couvert', 'couvert',
      'couvert', 'couvert', 'couvert', 'en_partie', 'a_venir'])
    expect(n.points[0]).toEqual({ mois: '2026-01', etat: 'couvert', valeur: 30 })
    expect(n.points[2]).toEqual({ mois: '2026-03', etat: 'non_couvert' })
    expect(n.points[10]).toEqual({ mois: '2026-11', etat: 'en_partie', valeur: 20000, jusquAu: '2026-11-10' })
    expect(n.points[11]).toEqual({ mois: '2026-12', etat: 'a_venir' })
    // Le trou de mars coupe la courbe ; novembre, en partie, ne prolonge pas le tronçon d'octobre.
    expect(n.troncons).toEqual([{ debut: 0, fin: 1 }, { debut: 3, fin: 9 }])
    expect(n.total).toBe(20030)
    expect(n.moisCouverts).toBe(10)
    // Juillet 2025 n'est pas couvert : ses 999 € n'entrent nulle part, ni point ni total.
    expect(n1.points[6]).toEqual({ mois: '2025-07', etat: 'non_couvert' })
    expect(n1.troncons).toEqual([{ debut: 0, fin: 5 }, { debut: 7, fin: 11 }])
    expect(n1.total).toBe(100000)
  })

  it('la différence peut être négative, et l’échelle descend sous zéro en gardant la ligne de zéro', () => {
    const [n1] = module.courbesDesAnnees(source, [2025], 'difference', AUJOURD_HUI)
    expect(n1.points[0]).toEqual({ mois: '2025-01', etat: 'couvert', valeur: -50001 })
    expect(n1.total).toBe(-50001)
    const e = module.echelleDesCourbes([n1])
    expect(e.bas).toBeLessThanOrEqual(-50001)
    expect(e.haut).toBeGreaterThanOrEqual(0)
    expect(e.graduations).toContain(0)
    expect(e.graduations[0]).toBe(e.bas)
    expect(e.graduations[e.graduations.length - 1]).toBe(e.haut)
    expect(e.graduations.every((g) => Number.isInteger(g))).toBe(true)
    expect(e).toEqual({ bas: -60000, haut: 0, pas: 20000, graduations: [-60000, -40000, -20000, 0] })
  })

  it('une année sans aucun mois couvert : aucun point, aucun tronçon, un total nul (pas 0) ; l’échelle sans point : 0 à 1 €', () => {
    const [vide] = module.courbesDesAnnees(source, [2024], 'entrees', AUJOURD_HUI)
    expect(vide.points.every((p) => p.etat === 'non_couvert')).toBe(true)
    expect(vide.troncons).toEqual([])
    expect(vide.total).toBeNull()
    expect(vide.moisCouverts).toBe(0)
    expect(module.echelleDesCourbes([vide])).toEqual({ bas: 0, haut: 100, pas: 100, graduations: [0, 100] })
    expect(module.echelleDesCourbes([])).toEqual({ bas: 0, haut: 100, pas: 100, graduations: [0, 100] })
  })

  it('les sorties : la même couverture, une autre valeur', () => {
    const [n1] = module.courbesDesAnnees(source, [2025], 'sorties', AUJOURD_HUI)
    expect(n1.points[0]).toEqual({ mois: '2025-01', etat: 'couvert', valeur: 150001 })
    expect(n1.points[1]).toEqual({ mois: '2025-02', etat: 'couvert', valeur: 0 })
    expect(module.echelleDesCourbes([n1])).toMatchObject({ bas: 0, haut: 200000, pas: 50000 })
  })
})

describe('la lecture', () => {
  const complete = <T,>(lignes: T[]) => ({ complete: true as const, motif: null, lignes })
  const partielle = <T,>(lignes: T[]) => ({ complete: false as const, motif: 'lu en partie', lignes })

  it('muette sur une lecture partielle, ou des comptes illisibles : aucun chiffre', () => {
    const c = [controle({})]
    expect(analyseDeMaBanque({ mouvements: partielle([]), controles: complete(c), comptes: { etat: 'sans_objet' }, aujourdHui: AUJOURD_HUI }))
      .toEqual({ etat: 'muette', raison: module.ANALYSE_MUETTE_MOUVEMENTS })
    expect(analyseDeMaBanque({ mouvements: complete([]), controles: partielle(c), comptes: { etat: 'sans_objet' }, aujourdHui: AUJOURD_HUI }))
      .toEqual({ etat: 'muette', raison: module.ANALYSE_MUETTE_RELEVES })
    expect(analyseDeMaBanque({ mouvements: complete([]), controles: complete(c), comptes: { etat: 'illisible', motif: 'x' }, aujourdHui: AUJOURD_HUI }))
      .toEqual({ etat: 'muette', raison: module.ANALYSE_MUETTE_COMPTES })
    expect(analyseDeMaBanque({ mouvements: complete([]), controles: complete([controle({ coherent: false })]), comptes: { etat: 'sans_objet' }, aujourdHui: AUJOURD_HUI }))
      .toEqual({ etat: 'un', source: { etat: 'sans_releve' } })
  })

  it('plusieurs comptes : chacun ses mouvements et ses relevés, jamais leur total', () => {
    const compte = (id: string, principal: boolean): CompteDuClient => ({ id, libelle: id === 'k1' ? 'Courant' : 'Épargne', principal, fin_d_identifiant: null, ouvert_le: null, clos_le: null })
    const r = analyseDeMaBanque({
      mouvements: complete([mvt('1', '2026-01-05', 100, 'k1'), mvt('2', '2026-01-05', -100, 'k2')]),
      controles: complete([controle({ id: 'x', compte_bancaire_id: 'k1' }), controle({ id: 'y', compte_bancaire_id: 'k2' })]),
      comptes: { etat: 'lus', comptes: [compte('k2', false), compte('k1', true)] },
      aujourdHui: AUJOURD_HUI,
    })
    if (r.etat !== 'comptes') throw new Error(r.etat)
    expect(r.comptes.map((c) => c.compte.id)).toEqual(['k1', 'k2'])
    const janvier = (s: SourceDUnCompte) => anneeDeMaBanque(lue(s), 2026, AUJOURD_HUI).mois[0]
    expect(janvier(r.comptes[0].source)).toMatchObject({ etat: 'couvert', entrees: 10000, sorties: 0 })
    expect(janvier(r.comptes[1].source)).toMatchObject({ etat: 'couvert', entrees: 0, sorties: 10000 })
    expect(Object.keys(r)).toEqual(['etat', 'comptes'])
  })

  it('les mots du client : tutoiement, aucun nom d’onglet', () => {
    const textes = Object.values(module).filter((v): v is string => typeof v === 'string')
    expect(textes.length).toBeGreaterThan(5)
    for (const t of [...textes, module.comparaisonSansDebut(2026), module.comparaisonSansAnneeDAvant(2025, '2025-11-10')]) {
      expect(motsDuCabinet(t), t).toEqual([])
    }
  })
})

// Relecture adverse du 12/12/2026 : deux défauts de « Mon année ».
describe('le cumul à date qui finit au dernier jour de février', () => {
  // 2029 couverte jusqu'au 28 février, son dernier jour : février 2029 est entier, février 2028 doit l'être aussi — le
  // 29 compris (la règle que « Mon analyse » tient, `chiffreDAffairesFacture`). Le 28 seul laissait le 29/02/2028 dehors.
  it('compare février entier à février entier, le 29 de l’année bissextile compris', () => {
    expect(memeJourLAnneeDAvant('2029-02-28')).toBe('2028-02-29')
    expect(memeJourLAnneeDAvant('2028-02-28')).toBe('2027-02-28')
    const s = lue(sourceDUnCompte([
      mvt('a', '2028-01-10', 100), mvt('b', '2028-02-29', 50), mvt('c', '2029-01-10', 120),
    ], [
      controle({ id: '1', periode_debut: '2028-01-01', periode_fin: '2028-12-31' }),
      controle({ id: '2', periode_debut: '2029-01-01', periode_fin: '2029-02-28' }),
    ], '2029-03-10'))
    const c = anneeDeMaBanque(s, 2029, '2029-03-10').comparaison
    expect(c).toMatchObject({ etat: 'lue', jusquAu: '2029-02-28', jusquAuN1: '2028-02-29' })
    if (c.etat === 'lue') expect(c.n1.entrees).toBe(15000)
  })
})

describe('un compte ouvert ou clos en cours d’année', () => {
  const complete = <T,>(lignes: T[]) => ({ complete: true as const, motif: null, lignes })
  const compte = (o: Partial<CompteDuClient>): CompteDuClient => ({
    id: 'k1', libelle: 'Courant', principal: true, fin_d_identifiant: null, ouvert_le: null, clos_le: null, ...o,
  })
  // Le livret ouvert le 15/04/2026 et clos le 31/08/2026 : ses mois d'avant l'ouverture et d'après la clôture ne sont pas
  // « non couverts » — aucun relevé n'y manque, et le client ne doit pas être invité à en envoyer un.
  const r = analyseDeMaBanque({
    mouvements: complete([mvt('1', '2026-05-05', 100, 'k2'), mvt('2', '2026-01-05', 10, 'k1')]),
    controles: complete([
      controle({ id: 'x', compte_bancaire_id: 'k1', periode_debut: '2026-01-01', periode_fin: '2026-10-31' }),
      controle({ id: 'y', compte_bancaire_id: 'k2', periode_debut: '2026-05-01', periode_fin: '2026-08-31' }),
    ]),
    comptes: { etat: 'lus', comptes: [compte({}), compte({ id: 'k2', libelle: 'Livret', principal: false, ouvert_le: '2026-04-15', clos_le: '2026-08-31' })] },
    aujourdHui: AUJOURD_HUI,
  })
  if (r.etat !== 'comptes') throw new Error(r.etat)
  const livret = lue(r.comptes[1].source)

  it('ses mois hors de sa vie se disent tels, jamais « non couverts » ; le mois de l’ouverture, lui, peut manquer', () => {
    const a = anneeDeMaBanque(livret, 2026, AUJOURD_HUI)
    expect(a.mois.map((m) => m.etat)).toEqual(['hors_du_compte', 'hors_du_compte', 'hors_du_compte', 'non_couvert', 'couvert',
      'couvert', 'couvert', 'couvert', 'hors_du_compte', 'hors_du_compte', 'hors_du_compte', 'hors_du_compte'])
    expect(a.mois[0]).toEqual({ mois: '2026-01', etat: 'hors_du_compte', raison: 'avant_ouverture' })
    expect(a.mois[11]).toEqual({ mois: '2026-12', etat: 'hors_du_compte', raison: 'apres_cloture' })
    const mots = motsDeLAnnee(a)
    expect(mots).toContain('Non couvert : avril 2026 —')
    expect(mots).not.toContain('janvier 2026 —')
    expect(mots).toContain('Avant l’ouverture du compte, le 15/04/2026 : janvier 2026, février 2026, mars 2026.')
    expect(mots).toContain('Après sa clôture, le 31/08/2026 : septembre 2026, octobre 2026, novembre 2026, décembre 2026.')
    expect(mots).not.toContain('À venir')
    const [courbe] = module.courbesDesAnnees(livret, [2026], 'entrees', AUJOURD_HUI)
    expect(courbe.points[0]).toEqual({ mois: '2026-01', etat: 'hors_du_compte', raison: 'avant_ouverture' })
    expect(courbe.moisCouverts).toBe(4)
  })

  it('les années offertes s’arrêtent à celle de la clôture ; le compte ouvert sans date reste comme hier', () => {
    const clos = lue(sourceDUnCompte([], [controle({ periode_debut: '2024-01-01', periode_fin: '2024-03-31' })], AUJOURD_HUI,
      { ouvert_le: null, clos_le: '2024-03-31' }))
    expect(clos.annees).toEqual([2024])
    expect(module.anneesCocheesParDefaut(clos, AUJOURD_HUI)).toEqual([2024])
    expect(lue(r.comptes[0].source).annees).toEqual([2026])
    expect(anneeDeMaBanque(lue(r.comptes[0].source), 2026, AUJOURD_HUI).mois[11].etat).toBe('a_venir')
  })

  it('un seul compte, clos : ses dates comptent aussi', () => {
    const seul = analyseDeMaBanque({
      mouvements: complete([]),
      controles: complete([controle({ compte_bancaire_id: 'k1', periode_debut: '2026-01-01', periode_fin: '2026-06-30' })]),
      comptes: { etat: 'lus', comptes: [compte({ clos_le: '2026-06-30' })] },
      aujourdHui: AUJOURD_HUI,
    })
    if (seul.etat !== 'un') throw new Error(seul.etat)
    expect(anneeDeMaBanque(lue(seul.source), 2026, AUJOURD_HUI).mois[6]).toEqual({ mois: '2026-07', etat: 'hors_du_compte', raison: 'apres_cloture' })
  })
})

describe('Filet du 01/01/2027 — « Mon année » aux bornes exactes', () => {
  // filet-situation#3 : 2026 couverte jusqu'au 31/03, 2025 jusqu'au 31/03 aussi, pile le même jour : la comparaison se lit,
  // 1 200 € contre 1 000 €.
  it('la comparaison se lit quand l’année d’avant est couverte jusqu’au même jour, pas au-delà', () => {
    const s = lue(sourceDUnCompte([mvt('a', '2025-01-10', 1000), mvt('b', '2026-01-10', 1200)], [
      controle({ id: '1', periode_debut: '2025-01-01', periode_fin: '2025-03-31' }),
      controle({ id: '2', periode_debut: '2026-01-01', periode_fin: '2026-03-31' }),
    ], '2026-04-10'))
    expect(anneeDeMaBanque(s, 2026, '2026-04-10').comparaison).toEqual({
      etat: 'lue', jusquAu: '2026-03-31', jusquAuN1: '2025-03-31', interrompue: false,
      n: { entrees: 120000, sorties: 0, difference: 120000 },
      n1: { entrees: 100000, sorties: 0, difference: 100000 },
    })
  })

  // filet-situation#4 : clos le 15/06/2026, relevés jusqu'au 31/05 ; les jours du 1er au 15 juin manquent vraiment.
  it('le mois de la clôture sans relevé reste « non couvert », et se réclame ; le mois d’après est hors du compte', () => {
    const s = lue(sourceDUnCompte([], [controle({ periode_debut: '2026-01-01', periode_fin: '2026-05-31' })], AUJOURD_HUI,
      { ouvert_le: null, clos_le: '2026-06-15' }))
    const a = anneeDeMaBanque(s, 2026, AUJOURD_HUI)
    expect(a.mois[5]).toEqual({ mois: '2026-06', etat: 'non_couvert' })
    expect(a.mois[6]).toEqual({ mois: '2026-07', etat: 'hors_du_compte', raison: 'apres_cloture' })
    expect(motsDeLAnnee(a)).toContain('Non couvert : juin 2026 —')
  })
})
