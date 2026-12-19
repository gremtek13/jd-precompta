import { describe, expect, it } from 'vitest'
import { PLAN_DECALE, PLAN_PAR_DEFAUT } from './planComptable'
import { calculerEvolutionMensuelle, soldesAvecLesMoisNonCouverts, soldesFinDeMois, variationDuDernierMois } from './tableauPilotage'
import { COMPTE_BANQUE } from './comptes'
import type { EcritureBrouillon } from './types'

const ligne = (date: string, sens: 'debit' | 'credit', montant: number, compte = COMPTE_BANQUE): EcritureBrouillon =>
  ({ id: `${date}-${montant}`, dossier_id: 'd1', piece_id: 'p1', ligne_bancaire_id: null,
     date, libelle: 'x', sens, statut: 'proposee', compte, montant,
     created_at: `${date}T00:00:00Z` } as EcritureBrouillon)

describe('calculerEvolutionMensuelle', () => {
  it('sépare encaissements et décaissements par mois', () => {
    // Le compte banque est un compte d'actif : une entrée d'argent le débite, une sortie le crédite.
    const evolution = calculerEvolutionMensuelle([
      ligne('2026-01-10', 'debit', 1000),
      ligne('2026-01-20', 'credit', 300),
      ligne('2026-02-05', 'credit', 250),
    ], 12, new Set([PLAN_PAR_DEFAUT.banque]))
    expect(evolution).toEqual([
      { mois: '2026-01', encaissements: 1000, decaissements: 300 },
      { mois: '2026-02', encaissements: 0, decaissements: 250 },
    ])
  })

  it('ignore tout ce qui n’est pas le compte banque', () => {
    const evolution = calculerEvolutionMensuelle([
      ligne('2026-01-10', 'debit', 1000, '606100'),
      ligne('2026-01-10', 'debit', 50),
    ], 12, new Set([PLAN_PAR_DEFAUT.banque]))
    expect(evolution).toEqual([{ mois: '2026-01', encaissements: 50, decaissements: 0 }])
  })

  it('ne garde que les derniers mois demandés, en ordre chronologique', () => {
    const evolution = calculerEvolutionMensuelle(
      ['2026-01-05', '2026-02-05', '2026-03-05'].map((d) => ligne(d, 'debit', 100)),
      2, new Set([PLAN_PAR_DEFAUT.banque])
    )
    expect(evolution.map((m) => m.mois)).toEqual(['2026-02', '2026-03'])
  })

  it('rend une série vide sans mouvement bancaire', () => {
    expect(calculerEvolutionMensuelle([], 12, new Set([PLAN_PAR_DEFAUT.banque]))).toEqual([])
  })
})

describe('soldesFinDeMois', () => {
  it('cumule le solde d’un mois sur l’autre', () => {
    // Solde relatif, cumulé depuis la première écriture du brouillon : c'est la pente qui compte,
    // pas le niveau absolu, que seul le relevé bancaire connaît.
    expect(soldesFinDeMois([
      ligne('2026-01-10', 'debit', 1000),
      ligne('2026-02-10', 'credit', 400),
      ligne('2026-03-10', 'debit', 200),
    ], 12, null, new Set([PLAN_PAR_DEFAUT.banque]))).toEqual([
      { mois: '2026-01', solde: 1000 },
      { mois: '2026-02', solde: 600 },
      { mois: '2026-03', solde: 800 },
    ])
  })

  it('garde le cumul des mois antérieurs même en n’en affichant qu’une partie', () => {
    // Tronquer la série ne doit pas repartir de zéro : le dernier solde reste le cumul total.
    const soldes = soldesFinDeMois([
      ligne('2026-01-10', 'debit', 1000),
      ligne('2026-02-10', 'debit', 500),
      ligne('2026-03-10', 'debit', 300),
    ], 1, null, new Set([PLAN_PAR_DEFAUT.banque]))
    expect(soldes).toEqual([{ mois: '2026-03', solde: 1800 }])
  })

  it('n’égrène que les mois ayant connu un mouvement', () => {
    // Choix assumé (voir le commentaire du module) : « les N derniers mois d'activité », pas les
    // N derniers mois du calendrier. Février est absent, pas à zéro.
    expect(soldesFinDeMois([
      ligne('2026-01-10', 'debit', 100),
      ligne('2026-03-10', 'debit', 100),
    ], 12, null, new Set([PLAN_PAR_DEFAUT.banque])).map((s) => s.mois)).toEqual(['2026-01', '2026-03'])
  })

  it('arrondit au centime', () => {
    expect(soldesFinDeMois([
      ligne('2026-01-10', 'debit', 0.1),
      ligne('2026-01-11', 'debit', 0.2),
    ], 12, null, new Set([PLAN_PAR_DEFAUT.banque]))).toEqual([{ mois: '2026-01', solde: 0.3 }]) // 0.30000000000000004 sans arrondi
  })
})

describe('soldesFinDeMois — un dossier ouvert par des à-nouveaux', () => {
  const OUVERTURE = { date: '2026-01-01', solde: 8400 }

  it('part du solde repris, et écarte les écritures antérieures qu’il contient déjà', () => {
    // Sans l'ouverture, ce dossier repris afficherait −300 € : un rouge fabriqué sur un compte qui
    // porte 8 100 €.
    expect(soldesFinDeMois([
      ligne('2025-12-15', 'credit', 5000),
      ligne('2026-02-10', 'credit', 300),
    ], 12, OUVERTURE, new Set([PLAN_PAR_DEFAUT.banque]))).toEqual([
      { mois: '2026-01', solde: 8400 },
      { mois: '2026-02', solde: 8100 },
    ])
  })

  it('compte l’écriture du jour même de l’ouverture, comme le solde de la trésorerie', () => {
    expect(soldesFinDeMois([ligne('2026-01-01', 'credit', 400)], 12, OUVERTURE, new Set([PLAN_PAR_DEFAUT.banque])))
      .toEqual([{ mois: '2026-01', solde: 8000 }])
  })

  it('donne un solde au dossier qu’on vient d’ouvrir, avant toute écriture', () => {
    expect(soldesFinDeMois([], 12, OUVERTURE, new Set([PLAN_PAR_DEFAUT.banque]))).toEqual([{ mois: '2026-01', solde: 8400 }])
  })

  it('tient une banque soldée à la reprise pour un zéro connu', () => {
    expect(soldesFinDeMois([ligne('2026-03-10', 'debit', 250)], 12, { date: '2026-01-01', solde: 0 }, new Set([PLAN_PAR_DEFAUT.banque])))
      .toEqual([{ mois: '2026-01', solde: 0 }, { mois: '2026-03', solde: 250 }])
  })
})

// LE PLAN DU DOSSIER (ligne 43, conception § 2.4) : la banque se lit au compte DU PLAN, jamais au compte par défaut.
describe('la banque du plan du dossier', () => {
  const ecritures = [
    ligne('2026-01-10', 'debit', 1000, PLAN_DECALE.banque),
    ligne('2026-01-20', 'credit', 300, COMPTE_BANQUE),
  ]

  it('sous un plan décalé, seule la banque du plan compte, et le compte par défaut ne compte plus', () => {
    expect(calculerEvolutionMensuelle(ecritures, 12, new Set([PLAN_DECALE.banque]))).toEqual([{ mois: '2026-01', encaissements: 1000, decaissements: 0 }])
    expect(soldesFinDeMois(ecritures, 12, null, new Set([PLAN_DECALE.banque]))).toEqual([{ mois: '2026-01', solde: 1000 }])
  })

  it('sous le plan par défaut, rien ne change', () => {
    expect(soldesFinDeMois(ecritures, 12, null, new Set([PLAN_PAR_DEFAUT.banque]))).toEqual([{ mois: '2026-01', solde: -300 }])
  })
})

// STATS-MOIS-Q1 (A) : un mois sans écriture de banque entre deux qui en ont se montre non couvert, jamais sauté.
describe('les mois non couverts de la tendance (STATS-MOIS-Q1)', () => {
  const banque = new Set([PLAN_PAR_DEFAUT.banque])
  it('les encaissements et décaissements : le mois manquant non couvert, à zéro et marqué ; la fenêtre en mois du calendrier', () => {
    const lignes = [ligne('2025-11-10', 'debit', 100), ligne('2026-01-10', 'debit', 300), ligne('2026-02-05', 'credit', 50)]
    expect(calculerEvolutionMensuelle(lignes, 12, banque)).toEqual([
      { mois: '2025-11', encaissements: 100, decaissements: 0 },
      { mois: '2025-12', encaissements: 0, decaissements: 0, nonCouvert: true },
      { mois: '2026-01', encaissements: 300, decaissements: 0 },
      { mois: '2026-02', encaissements: 0, decaissements: 50 },
    ])
    // Trois mois du calendrier, le mois non couvert compris : novembre sort de la fenêtre.
    expect(calculerEvolutionMensuelle(lignes, 3, banque).map((m) => m.mois)).toEqual(['2025-12', '2026-01', '2026-02'])
  })
  it('une écriture égarée des années plus tôt n’allonge pas la série au-delà de la fenêtre', () => {
    const lignes = [ligne('1990-01-10', 'debit', 1), ligne('2026-02-05', 'debit', 50)]
    expect(calculerEvolutionMensuelle(lignes, 2, banque)).toEqual([
      { mois: '2026-01', encaissements: 0, decaissements: 0, nonCouvert: true },
      { mois: '2026-02', encaissements: 50, decaissements: 0 },
    ])
  })
  it('les soldes de fin de mois : le mois manquant à null, la courbe s’y coupe ; aucun solde affirmé', () => {
    const soldes = soldesFinDeMois([ligne('2026-01-10', 'debit', 1000), ligne('2026-03-10', 'credit', 400)], 12, null, banque)
    expect(soldesAvecLesMoisNonCouverts(soldes, 12)).toEqual([
      { mois: '2026-01', solde: 1000 }, { mois: '2026-02', solde: null }, { mois: '2026-03', solde: 600 },
    ])
    expect(soldesAvecLesMoisNonCouverts(soldes, 2)).toEqual([{ mois: '2026-02', solde: null }, { mois: '2026-03', solde: 600 }])
    expect(soldesAvecLesMoisNonCouverts([], 12)).toEqual([])
    // Le passage d'année.
    expect(soldesAvecLesMoisNonCouverts([{ mois: '2025-12', solde: 1 }, { mois: '2026-02', solde: 2 }], 12).map((s) => s.mois))
      .toEqual(['2025-12', '2026-01', '2026-02'])
  })
})

describe('variationDuDernierMois', () => {
  it('nomme le mois du dernier solde : en janvier, « sur septembre 2026 », jamais « sur le mois » (parcours du 15/01/2027)', () => {
    expect(variationDuDernierMois([
      { mois: '2026-08', solde: 23223.39 }, { mois: '2026-09', solde: 18776.69 },
    ])).toEqual({ texte: '−4\u202f446,70\u00a0€ sur septembre 2026', positif: false })
  })
  it('une hausse se dit « + », une variation nulle aussi, sans « −0,00 € » d’un reste de flottant', () => {
    expect(variationDuDernierMois([{ mois: '2026-01', solde: 100 }, { mois: '2026-02', solde: 150.5 }])?.texte).toBe('+50,50\u00a0€ sur février 2026')
    expect(variationDuDernierMois([{ mois: '2026-01', solde: 0.1 + 0.2 }, { mois: '2026-02', solde: 0.3 }])).toEqual({ texte: '+0,00\u00a0€ sur février 2026', positif: true })
  })
  it('sans deux soldes, rien', () => {
    expect(variationDuDernierMois([])).toBeNull()
    expect(variationDuDernierMois([{ mois: '2026-01', solde: 10 }])).toBeNull()
  })
})
