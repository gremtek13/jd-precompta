import { describe, expect, it } from 'vitest'
import {
  estUnReleveControle, periodesCouvertes, relireLesControles, type ControleARelire, type ControleRelu, type MouvementARelire,
} from './couvertureRelue'
import { entierTire, tirage } from '../test/encaissementsBatterie'

// LE JOUR « COUVERT », REVÉRIFIÉ À LA LECTURE (REL-BQ1 (A), REL-BQ1-Q1 (A) ; docs/conceptions/70-…, § 2). Ce que ces cas
// gardent : un contrôle cohérent ne couvre sa période que si les mouvements de son compte y font encore la somme mesurée à
// l'import, en centimes entiers ; la lecture du matin d'abord (bornes comprises), celle de la veille au soir ensuite, qui ne
// couvre que du lendemain ; deux relevés qui se recouvrent, le même fichier sous deux noms, un relevé coupé, un dédoublonnage
// manqué ; un mouvement retiré ou ajouté ; un contrôle incohérent ou sans dates ; la charge, linéaire. Données FICTIVES.

const k = (o: Partial<ControleARelire> & { id?: string }): ControleARelire & { id: string } => ({
  id: 'k', coherent: true, periode_debut: '2026-01-01', periode_fin: '2026-01-31', somme_mouvements: 0, ...o,
})
const m = (date: string, montant: number): MouvementARelire => ({ date, montant })
const somme = (mouvements: readonly MouvementARelire[], du: string, au: string) =>
  mouvements.filter((x) => x.date >= du && x.date <= au).reduce((s, x) => s + Math.round(x.montant * 100), 0) / 100
const tient = (r: ControleRelu<unknown>) => (r.tient ? { lecture: r.lecture, couvre: r.couvre } : { raison: r.raison })

// Janvier et février 2026, un relevé par mois, chacun daté du matin de son premier jour au soir de son dernier : des
// opérations le premier et le dernier jour de chaque mois, pour que chaque borne compte.
const JANVIER = [m('2026-01-01', 12.5), m('2026-01-02', -40), m('2026-01-15', 1000), m('2026-01-31', -7.25)]
const FEVRIER = [m('2026-02-01', 3.1), m('2026-02-10', -250.4), m('2026-02-28', 99.99)]
const RELEVE = [...JANVIER, ...FEVRIER]
const KJ = k({ id: 'janvier', somme_mouvements: somme(JANVIER, '2026-01-01', '2026-01-31') })
const KF = k({ id: 'fevrier', periode_debut: '2026-02-01', periode_fin: '2026-02-28', somme_mouvements: somme(FEVRIER, '2026-02-01', '2026-02-28') })

describe('un relevé contrôlé, relu', () => {
  it('fidèle : il tient, lu au matin de son premier jour, et couvre sa période, bornes comprises', () => {
    expect(relireLesControles([KJ, KF], RELEVE).map(tient)).toEqual([
      { lecture: 'matin', couvre: { debut: '2026-01-01', fin: '2026-01-31' } },
      { lecture: 'matin', couvre: { debut: '2026-02-01', fin: '2026-02-28' } },
    ])
    expect(periodesCouvertes([KJ, KF], RELEVE)).toEqual([{ debut: '2026-01-01', fin: '2026-02-28' }])
  })

  it('un mouvement retiré après le contrôle : le relevé ne tient plus, ses jours ne sont plus couverts ; l’autre mois reste', () => {
    const sansLe15 = RELEVE.filter((x) => x.date !== '2026-01-15')
    expect(relireLesControles([KJ, KF], sansLe15).map(tient)).toEqual([
      { raison: 'mouvements_changes' }, { lecture: 'matin', couvre: { debut: '2026-02-01', fin: '2026-02-28' } },
    ])
    expect(periodesCouvertes([KJ, KF], sansLe15)).toEqual([{ debut: '2026-02-01', fin: '2026-02-28' }])
    // Un centime retiré suffit : un relevé n'a pas d'arrondi.
    expect(tient(relireLesControles([KJ], [...RELEVE, m('2026-01-20', -0.01)])[0])).toEqual({ raison: 'mouvements_changes' })
  })

  it('un mouvement ajouté dans la période le défait ; hors de la période, rien ne change', () => {
    expect(tient(relireLesControles([KJ], [...RELEVE, m('2026-01-31', 5)])[0])).toEqual({ raison: 'mouvements_changes' })
    expect(tient(relireLesControles([KJ], [...RELEVE, m('2026-01-01', 5)])[0])).toEqual({ raison: 'mouvements_changes' })
    expect(tient(relireLesControles([KJ], [...RELEVE, m('2025-12-31', 5), m('2026-02-01', 5)])[0]))
      .toEqual({ lecture: 'matin', couvre: { debut: '2026-01-01', fin: '2026-01-31' } })
  })

  it('en centimes entiers : le bruit des flottants n’existe pas, un centime réel compte', () => {
    // 1,10 + 2,20 font 330,000…06 centimes en flottants, et 3,30 en fait 330 : au centime entier, ils sont égaux.
    const bruit = [m('2026-01-05', 1.1), m('2026-01-06', 2.2)]
    expect(tient(relireLesControles([k({ somme_mouvements: 3.3 })], bruit)[0])).toEqual({ lecture: 'matin', couvre: { debut: '2026-01-01', fin: '2026-01-31' } })
    expect(tient(relireLesControles([k({ somme_mouvements: 3.31 })], bruit)[0])).toEqual({ raison: 'mouvements_changes' })
  })

  it('un relevé incohérent à l’import, sans dates ou à l’envers ne couvre rien, même si la somme tombe juste ; une somme absente non plus', () => {
    const sansSomme = { ...KJ, somme_mouvements: undefined } as unknown as ControleARelire
    expect(relireLesControles([
      { ...KJ, coherent: false }, { ...KJ, periode_debut: null }, { ...KJ, periode_fin: null },
      { ...KJ, periode_debut: '2026-02-01', periode_fin: '2026-01-01' }, sansSomme, { ...KJ, somme_mouvements: Number.NaN },
    ], RELEVE).map(tient)).toEqual([
      { raison: 'incoherent' }, { raison: 'sans_periode' }, { raison: 'sans_periode' }, { raison: 'sans_periode' },
      { raison: 'somme_illisible' }, { raison: 'somme_illisible' },
    ])
    expect(periodesCouvertes([{ ...KJ, coherent: false }], RELEVE)).toEqual([])
    expect([KJ, { ...KJ, coherent: false }, { ...KJ, periode_debut: undefined }, sansSomme].map(estUnReleveControle))
      .toEqual([true, false, false, true])
  })

  it('aucun mouvement ni contrôle : rien de couvert ; un relevé vide qui dit zéro tient', () => {
    expect(periodesCouvertes([], RELEVE)).toEqual([])
    expect(tient(relireLesControles([k({ periode_debut: '2026-03-01', periode_fin: '2026-03-31' })], RELEVE)[0]))
      .toEqual({ lecture: 'matin', couvre: { debut: '2026-03-01', fin: '2026-03-31' } })
    expect(tient(relireLesControles([k({ somme_mouvements: 1 })], [])[0])).toEqual({ raison: 'mouvements_changes' })
  })
})

describe('la veille au soir : une banque qui date le solde d’ouverture du soir d’avant', () => {
  // Le relevé de février commence par « ancien solde au 31/01 » : sa période va du 31 janvier au 28 février, et ses mouvements
  // sont ceux de février seuls. Le 31 janvier porte une opération, celle du relevé de janvier.
  const KF31 = k({ id: 'fevrier', periode_debut: '2026-01-31', periode_fin: '2026-02-28', somme_mouvements: somme(FEVRIER, '2026-02-01', '2026-02-28') })

  it('il tient, lu la veille au soir, et ne couvre que du lendemain : le 31 janvier reste au relevé de janvier', () => {
    expect(relireLesControles([KJ, KF31], RELEVE).map(tient)).toEqual([
      { lecture: 'matin', couvre: { debut: '2026-01-01', fin: '2026-01-31' } },
      { lecture: 'veille_au_soir', couvre: { debut: '2026-02-01', fin: '2026-02-28' } },
    ])
    expect(periodesCouvertes([KJ, KF31], RELEVE)).toEqual([{ debut: '2026-01-01', fin: '2026-02-28' }])
    // Le relevé de janvier défait (un mouvement du 15 retiré) : le 31 janvier n'est plus couvert par personne.
    expect(periodesCouvertes([KJ, KF31], RELEVE.filter((x) => x.date !== '2026-01-15')))
      .toEqual([{ debut: '2026-02-01', fin: '2026-02-28' }])
  })

  it('sans mouvement le jour du solde d’ouverture, la lecture du matin suffit : rien ne bouge par rapport à hier', () => {
    const sansLe31 = RELEVE.filter((x) => x.date !== '2026-01-31')
    expect(tient(relireLesControles([KF31], sansLe31)[0])).toEqual({ lecture: 'matin', couvre: { debut: '2026-01-31', fin: '2026-02-28' } })
  })

  it('un relevé d’un seul jour, lu la veille au soir, tient sans rien couvrir', () => {
    const unJour = k({ periode_debut: '2026-01-31', periode_fin: '2026-01-31', somme_mouvements: 0 })
    expect(tient(relireLesControles([unJour], RELEVE)[0])).toEqual({ lecture: 'veille_au_soir', couvre: null })
    expect(periodesCouvertes([unJour], RELEVE)).toEqual([])
  })

  it('le lendemain du 31 décembre, du 28 février d’une année bissextile', () => {
    const r = relireLesControles([
      k({ periode_debut: '2025-12-31', periode_fin: '2026-01-31', somme_mouvements: somme(JANVIER, '2026-01-01', '2026-01-31') }),
      k({ periode_debut: '2028-02-28', periode_fin: '2028-03-31', somme_mouvements: 0 }),
    ], [...RELEVE, m('2025-12-31', 1), m('2028-02-28', 1)])
    expect(r.map(tient)).toEqual([
      { lecture: 'veille_au_soir', couvre: { debut: '2026-01-01', fin: '2026-01-31' } },
      { lecture: 'veille_au_soir', couvre: { debut: '2028-02-29', fin: '2028-03-31' } },
    ])
  })
})

describe('deux relevés qui se recouvrent', () => {
  it('deux relevés fidèles qui se recouvrent tiennent tous les deux : le dédoublonnage garde chaque mouvement une fois', () => {
    // A du 1er janvier au 15 février, B du 1er au 28 février : les mouvements du 1er au 15 février sont dans les deux fichiers,
    // une fois en base.
    const A = k({ id: 'A', periode_debut: '2026-01-01', periode_fin: '2026-02-15', somme_mouvements: somme(RELEVE, '2026-01-01', '2026-02-15') })
    const B = k({ id: 'B', periode_debut: '2026-02-01', periode_fin: '2026-02-28', somme_mouvements: somme(RELEVE, '2026-02-01', '2026-02-28') })
    expect(relireLesControles([A, B], RELEVE).every((r) => r.tient)).toBe(true)
    expect(periodesCouvertes([A, B], RELEVE)).toEqual([{ debut: '2026-01-01', fin: '2026-02-28' }])
  })

  it('le même fichier importé sous deux noms (« mars » et « mars bis ») : deux contrôles égaux, qui tiennent', () => {
    const MARS = [m('2026-03-03', 10), m('2026-03-30', -2)]
    const mars = k({ id: 'mars', periode_debut: '2026-03-01', periode_fin: '2026-03-31', somme_mouvements: 8 })
    expect(relireLesControles([mars, { ...mars, id: 'mars-bis' }], [...RELEVE, ...MARS]).every((r) => r.tient)).toBe(true)
  })

  it('un relevé arrêté avant une opération de son dernier jour, que le suivant porte : il ne tient plus (REL-BQ1-Q1 (A))', () => {
    // Janvier exporté le 28 avant le virement du jour ; le suivant commence au matin du 28 et le porte.
    const VIREMENT = m('2026-01-28', 500)
    const coupe = k({ id: 'janvier', periode_debut: '2026-01-01', periode_fin: '2026-01-28', somme_mouvements: somme(JANVIER, '2026-01-01', '2026-01-28') })
    const suivant = k({ id: 'suivant', periode_debut: '2026-01-28', periode_fin: '2026-02-28', somme_mouvements: somme([...RELEVE, VIREMENT], '2026-01-28', '2026-02-28') })
    const releve = [...RELEVE, VIREMENT]
    expect(relireLesControles([coupe, suivant], releve).map(tient)).toEqual([
      { raison: 'mouvements_changes' }, { lecture: 'matin', couvre: { debut: '2026-01-28', fin: '2026-02-28' } },
    ])
    // Janvier n'est plus couvert que du 28 : du 1er au 27, aucun relevé qui tienne.
    expect(periodesCouvertes([coupe, suivant], releve)).toEqual([{ debut: '2026-01-28', fin: '2026-02-28' }])
  })

  it('un dédoublonnage manqué (les mêmes mouvements réimportés sous d’autres libellés) défait les deux relevés', () => {
    const A = k({ id: 'A', periode_debut: '2026-01-01', periode_fin: '2026-02-15', somme_mouvements: somme(RELEVE, '2026-01-01', '2026-02-15') })
    const B = k({ id: 'B', periode_debut: '2026-02-01', periode_fin: '2026-02-28', somme_mouvements: somme(RELEVE, '2026-02-01', '2026-02-28') })
    const enDouble = [...RELEVE, ...FEVRIER.filter((x) => x.date <= '2026-02-15')]
    expect(relireLesControles([A, B], enDouble).map((r) => r.tient)).toEqual([false, false])
    expect(periodesCouvertes([A, B], enDouble)).toEqual([])
  })

  it('ce qu’une somme ne voit pas : deux changements qui se compensent dans la période laissent le contrôle tenir (limite dite)', () => {
    const compense = [...RELEVE.filter((x) => x.date !== '2026-01-15'), m('2026-01-20', 1000)]
    expect(tient(relireLesControles([KJ], compense)[0])).toEqual({ lecture: 'matin', couvre: { debut: '2026-01-01', fin: '2026-01-31' } })
  })
})

describe('la règle, rejouée contre une lecture naïve, sur une batterie tirée', () => {
  // La lecture naïve : pour chaque contrôle, les mouvements filtrés de nouveau (M × C) ; la même règle, écrite autrement.
  function naive(c: ControleARelire, releve: readonly MouvementARelire[]): ReturnType<typeof tient> {
    if (!c.coherent) return { raison: 'incoherent' }
    if (!c.periode_debut || !c.periode_fin || c.periode_debut > c.periode_fin) return { raison: 'sans_periode' }
    const attendu = Math.round(c.somme_mouvements * 100)
    const total = (dedans: (d: string) => boolean) => releve.filter((x) => dedans(x.date)).reduce((s, x) => s + Math.round(x.montant * 100), 0)
    const debut = c.periode_debut
    const fin = c.periode_fin
    if (total((d) => d >= debut && d <= fin) === attendu) return { lecture: 'matin', couvre: { debut, fin } }
    if (total((d) => d > debut && d <= fin) === attendu) {
      const lendemain = new Date(Date.UTC(Number(debut.slice(0, 4)), Number(debut.slice(5, 7)) - 1, Number(debut.slice(8, 10)) + 1))
        .toISOString().slice(0, 10)
      return { lecture: 'veille_au_soir', couvre: lendemain <= fin ? { debut: lendemain, fin } : null }
    }
    return { raison: 'mouvements_changes' }
  }

  it('2 000 tirages : mêmes verdicts, mêmes jours couverts', () => {
    const suivant = tirage(20261217)
    const jour = (n: number) => new Date(Date.UTC(2026, 0, 1 + n)).toISOString().slice(0, 10)
    let tiennent = 0
    let auSoir = 0
    for (let t = 0; t < 2000; t += 1) {
      const releve = Array.from({ length: entierTire(suivant, 40) }, () =>
        m(jour(entierTire(suivant, 60)), (entierTire(suivant, 200_001) - 100_000) / 100))
      const controles = Array.from({ length: 1 + entierTire(suivant, 4) }, () => {
        const a = entierTire(suivant, 60)
        const b = entierTire(suivant, 60)
        const [debut, fin] = [jour(Math.min(a, b)), jour(Math.max(a, b))]
        const juste = [somme(releve, debut, fin), somme(releve.filter((x) => x.date !== debut), debut, fin)][entierTire(suivant, 2)]
        const decale = [0, 0, 0, 0.01, -0.01, 1][entierTire(suivant, 6)]
        return k({ coherent: entierTire(suivant, 10) > 0, periode_debut: debut, periode_fin: fin, somme_mouvements: Math.round((juste + decale) * 100) / 100 })
      })
      const relus = relireLesControles(controles, releve)
      relus.forEach((r, i) => expect(tient(r)).toEqual(naive(controles[i], releve)))
      tiennent += relus.filter((r) => r.tient).length
      auSoir += relus.filter((r) => r.tient && r.lecture === 'veille_au_soir').length
    }
    // Le tirage passe par chaque branche, en nombre.
    expect(tiennent).toBeGreaterThan(1500)
    expect(auSoir).toBeGreaterThan(300)
  })
})

describe('la charge : chaque mouvement se lit une fois, quel que soit le nombre de relevés', () => {
  it('3 000 mouvements, 3 000 contrôles : 3 000 dates et 3 000 montants lus, jamais 3 000 × 3 000', () => {
    let lectures = 0
    const suivant = tirage(17)
    const releve: MouvementARelire[] = Array.from({ length: 3000 }, () => {
      const date = new Date(Date.UTC(2026, 0, 1 + entierTire(suivant, 365))).toISOString().slice(0, 10)
      const montant = (entierTire(suivant, 200_001) - 100_000) / 100
      return { get date() { lectures += 1; return date }, get montant() { lectures += 1; return montant } }
    })
    const controles = Array.from({ length: 3000 }, (_, i) =>
      k({ periode_debut: `2026-${String(1 + (i % 12)).padStart(2, '0')}-01`, periode_fin: `2026-${String(1 + (i % 12)).padStart(2, '0')}-28`, somme_mouvements: 0 }))
    const relus = relireLesControles(controles, releve)
    expect(relus).toHaveLength(3000)
    // Une lecture par champ et par mouvement : une lecture qui filtrerait le relevé pour chaque contrôle en ferait neuf
    // millions de plus. Le temps, lui, se mesure au banc de charge (outils/charge/annee.mts, « Ma banque »).
    expect(lectures).toBe(6000)
  })
})
