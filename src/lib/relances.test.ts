import { describe, expect, it } from 'vitest'
import { PROPOSITIONS_PAR_DEFAUT } from './parametresFacturation'
import {
  INDEMNITE_FORFAITAIRE_CENTIMES, RAISON_PARTICULIER, RELANCES_EXPORTEES, TAUX_REFINANCEMENT_BCE, derniereRelance, derniereRelanceEtSonIssue, relanceDite,
  origineDuTauxEnMots, penalitesDeRetard, retardDeLaFacture, semestreDe, tauxDeLaFacture, tauxEnMots,
  type EntreeDesPenalites,
} from './relances'

// LES RELANCES ET LES PÉNALITÉS DE RETARD (étape C5, ligne 51.5) : le module au jour près, sur le calendrier de Paris.

const entree = (o: Partial<EntreeDesPenalites>): EntreeDesPenalites => ({
  typeClient: 'assujetti', mentionsFigees: true, penalitesFigees: null, dateEcheance: '2026-06-15',
  aujourdHui: '2026-07-10', resteCentimes: 100_000, tauxBce: TAUX_REFINANCEMENT_BCE, ...o,
})

describe('le drapeau et la table des taux', () => {
  it('le drapeau est levé depuis le 08/11/2026 : la migration et send-email v11 sont en production', () => {
    expect(RELANCES_EXPORTEES).toBe(true)
  })

  it('la table porte les seuls semestres relus sur la page de la BCE, en centièmes de point', () => {
    expect(TAUX_REFINANCEMENT_BCE).toEqual({
      '2023-S1': 250, '2023-S2': 400, '2024-S1': 450, '2024-S2': 425,
      '2025-S1': 315, '2025-S2': 215, '2026-S1': 215, '2026-S2': 240,
    })
    expect(Object.isFrozen(TAUX_REFINANCEMENT_BCE)).toBe(true)
  })

  it('le semestre d’une date : le 30 juin au premier, le 1er juillet au second', () => {
    expect(semestreDe('2026-06-30')).toBe('2026-S1')
    expect(semestreDe('2026-07-01')).toBe('2026-S2')
    expect(semestreDe('2026-01-01')).toBe('2026-S1')
  })
})

describe('une facture en retard, au jour près', () => {
  const f = { statut: 'validee', type: 'facture', date_echeance: '2026-09-30' }
  it('le jour de l’échéance, elle n’est pas en retard ; le lendemain, d’un jour', () => {
    expect(retardDeLaFacture(f, 1000, '2026-09-30')).toEqual({ etat: 'a_jour' })
    expect(retardDeLaFacture(f, 1000, '2026-10-01')).toEqual({ etat: 'en_retard', jours: 1, resteCentimes: 1000 })
    expect(retardDeLaFacture(f, 1000, '2026-11-06')).toEqual({ etat: 'en_retard', jours: 37, resteCentimes: 1000 })
  })

  it('soldée, elle est à jour ; ses encaissements pas lus en entier, rien ne s’affirme', () => {
    expect(retardDeLaFacture(f, 0, '2026-11-06')).toEqual({ etat: 'a_jour' })
    expect(retardDeLaFacture(f, null, '2026-11-06').etat).toBe('illisible')
  })

  it('ni un brouillon, ni un avoir, ni une facture sans échéance', () => {
    expect(retardDeLaFacture({ ...f, statut: 'brouillon' }, 1000, '2026-11-06').etat).toBe('a_jour')
    expect(retardDeLaFacture({ ...f, type: 'avoir' }, 1000, '2026-11-06').etat).toBe('a_jour')
    expect(retardDeLaFacture({ ...f, date_echeance: null }, 1000, '2026-11-06').etat).toBe('a_jour')
  })
})

describe('« Relancée le … » : le jour de Paris de la dernière relance du journal', () => {
  it('23 h 30 UTC le 5 novembre est déjà le 6 à Paris ; 22 h 30 UTC le 1er juillet, le 2', () => {
    expect(derniereRelance([{ facture_id: 'f1', created_at: '2026-11-05T23:30:00.000Z' }], 'f1')).toBe('2026-11-06')
    expect(derniereRelance([{ facture_id: 'f1', created_at: '2026-07-01T22:30:00.000Z' }], 'f1')).toBe('2026-07-02')
    expect(derniereRelance([{ facture_id: 'f1', created_at: '2026-11-05T22:59:59.000Z' }], 'f1')).toBe('2026-11-05')
  })

  it('la plus récente de SA facture, aucune quand le journal n’en porte pas', () => {
    const journal = [
      { facture_id: 'f1', created_at: '2026-10-02T08:00:00.000Z' },
      { facture_id: 'f2', created_at: '2026-11-01T08:00:00.000Z' },
      { facture_id: 'f1', created_at: '2026-10-20T08:00:00.000Z' },
      { facture_id: null, created_at: '2026-11-03T08:00:00.000Z' },
    ]
    expect(derniereRelance(journal, 'f1')).toBe('2026-10-20')
    expect(derniereRelance(journal, 'f3')).toBeNull()
  })

  // MAIL-ISSUE-Q2 (A) : la dernière relance dont Resend n'a pas dit l'issue le dit ; une relance d'avant, partie, n'y change rien.
  it('l’issue inconnue de la DERNIÈRE relance se dit à côté de « Relancée le … »', () => {
    const journal = [
      { facture_id: 'f1', created_at: '2026-10-02T08:00:00.000Z', issue_inconnue: false },
      { facture_id: 'f1', created_at: '2026-10-20T08:00:00.000Z', issue_inconnue: true },
      { facture_id: 'f2', created_at: '2026-10-20T08:00:00.000Z', issue_inconnue: true },
      { facture_id: 'f2', created_at: '2026-10-25T08:00:00.000Z' },
    ]
    expect(derniereRelanceEtSonIssue(journal, 'f1')).toEqual({ jour: '2026-10-20', issueInconnue: true })
    expect(relanceDite(derniereRelanceEtSonIssue(journal, 'f1')!)).toBe('Relancée le 20/10/2026 (issue inconnue)')
    expect(relanceDite(derniereRelanceEtSonIssue(journal, 'f2')!)).toBe('Relancée le 25/10/2026')
    expect(derniereRelanceEtSonIssue(journal, 'f3')).toBeNull()
  })
})

describe('le taux que la facture a figé, lu sans deviner', () => {
  it('un pourcentage seul se lit, à deux décimales au plus', () => {
    expect(tauxDeLaFacture(true, 'Pénalités de retard : 12 % l’an.')).toEqual({ origine: 'facture', centiemes: 1200 })
    expect(tauxDeLaFacture(true, 'Taux des pénalités : 10,5%')).toEqual({ origine: 'facture', centiemes: 1050 })
    expect(tauxDeLaFacture(true, 'Pénalités au taux annuel de 12,345 %')).toEqual({ origine: 'loi', motif: 'texte_illisible' })
  })

  it('le texte proposé par défaut renvoie au taux de la loi', () => {
    expect(tauxDeLaFacture(true, PROPOSITIONS_PAR_DEFAUT.penalites)).toEqual({ origine: 'loi', motif: 'renvoi_a_la_loi' })
  })

  it('un taux rapporté à un autre, ou deux taux, ne se devinent pas', () => {
    for (const texte of [
      'Une pénalité égale à trois fois le taux d’intérêt légal sera exigible.',
      'Taux BCE + 10 %', 'Pénalités : 12 % puis 15 % après 60 jours.', 'Pénalités de retard exigibles.',
    ]) expect(tauxDeLaFacture(true, texte), texte).toEqual({ origine: 'loi', motif: 'texte_illisible' })
  })

  it('un taux rapporté au mois, à la semaine ou au jour ne se lit pas comme un taux annuel', () => {
    for (const texte of [
      'Pénalités de retard : 1,5 % par mois de retard.', 'Pénalités : 0,05 % par jour de retard.', 'Intérêts de retard : 1 %/mois',
      'Pénalités au taux mensuel de 1,5 %', 'Pénalités : 0,5 % par semaine', 'Pénalités de 1 % mensuellement',
      'Pénalités : 0,05 % par jour calendaire', 'Pénalités journalières de 0,05 %', 'Pénalités : 3 % par trimestre',
    ]) expect(tauxDeLaFacture(true, texte), texte).toEqual({ origine: 'loi', motif: 'texte_illisible' })
    // « le jour suivant » n'est pas une périodicité : la mention légale de l'exigibilité laisse le taux se lire.
    expect(tauxDeLaFacture(true, 'Pénalités de 12 % l’an, exigibles le jour suivant la date de règlement.'))
      .toEqual({ origine: 'facture', centiemes: 1200 })
  })

  // jourc-22#1 : « par jour de retard » ou « pour chaque jour de retard » dit comment le retard se compte, pas la période du
  // taux, quand le taux lui-même est dit annuel (« 12 % l’an », « par an », « taux annuel ») : il se lit. Un taux sans unité
  // (RELANCE-UNITE-Q1, au cabinet) n'est pas jugé ici, et un taux au jour reste illisible, même sur une « base annuelle ».
  it('un taux dit annuel, compté par jour de retard, se lit ; un taux au jour, jamais', () => {
    for (const texte of [
      'Pénalités de retard au taux annuel de 12 %, pour chaque jour de retard.', '12 % l’an, calculées par jour de retard',
      'Pénalités : 12 % par an, par jour de retard.', 'Pénalités de 12 % annuels, pour chaque mois de retard commencé.',
    ]) expect(tauxDeLaFacture(true, texte), texte).toEqual({ origine: 'facture', centiemes: 1200 })
    for (const texte of [
      'Pénalités : 0,05 % par jour de retard, calculées sur une base annuelle de 365 jours.',
      'Pénalités au taux annuel de 12 %, soit 1 % par mois.', 'Pénalités de 12 % l’an, facturées chaque mois.',
    ]) expect(tauxDeLaFacture(true, texte), texte).toEqual({ origine: 'loi', motif: 'texte_illisible' })
  })

  it('sans texte, ou sans conditions figées, le taux de la loi', () => {
    expect(tauxDeLaFacture(true, null)).toEqual({ origine: 'loi', motif: 'aucun_texte' })
    expect(tauxDeLaFacture(true, '  ')).toEqual({ origine: 'loi', motif: 'aucun_texte' })
    expect(tauxDeLaFacture(false, '12 %')).toEqual({ origine: 'loi', motif: 'conditions_non_figees' })
  })
})

describe('les pénalités entre entreprises (C. com., L441-10)', () => {
  it('chaque jour sous le taux de son semestre : 15 jours à 12,15 %, puis 10 jours à 12,40 % sur 1 000 €', () => {
    const p = penalitesDeRetard(entree({}))
    expect(p).toMatchObject({
      etat: 'calculees', regime: 'commerce', jours: 25, indemniteCentimes: INDEMNITE_FORFAITAIRE_CENTIMES,
      periodes: [
        { du: '2026-06-16', au: '2026-06-30', jours: 15, centiemes: 1215 },
        { du: '2026-07-01', au: '2026-07-10', jours: 10, centiemes: 1240 },
      ],
    })
    // 100 000 × (1215 × 15 + 1240 × 10) / 3 650 000 = 839,04… centimes.
    expect(p.etat === 'calculees' && p.penalitesCentimes).toBe(839)
  })

  it('le passage de l’année : le 31 décembre au second semestre, le 1er janvier au premier', () => {
    const p = penalitesDeRetard(entree({ dateEcheance: '2025-12-20', aujourdHui: '2026-01-05' }))
    expect(p.etat === 'calculees' && p.periodes).toEqual([
      { du: '2025-12-21', au: '2025-12-31', jours: 11, centiemes: 1215 },
      { du: '2026-01-01', au: '2026-01-05', jours: 5, centiemes: 1215 },
    ])
  })

  it('le premier jour de retard compte un jour ; le jour de l’échéance, rien', () => {
    expect(penalitesDeRetard(entree({ aujourdHui: '2026-06-16' }))).toMatchObject({ etat: 'calculees', jours: 1 })
    expect(penalitesDeRetard(entree({ aujourdHui: '2026-06-15' })).etat).toBe('sans_objet')
  })

  it('le taux figé lisible prévaut, un seul pour tout le retard', () => {
    const p = penalitesDeRetard(entree({ penalitesFigees: 'Pénalités : 12 % l’an.', dateEcheance: '2026-10-07', aujourdHui: '2026-11-06' }))
    // 100 000 × 1200 × 30 / 3 650 000 = 986,30… centimes.
    expect(p).toMatchObject({ etat: 'calculees', taux: { origine: 'facture' }, penalitesCentimes: 986, periodes: [{ jours: 30, centiemes: 1200 }] })
  })

  it('« 1,5 % par mois » ne se compte pas comme 1,5 % l’an : 60 jours sur 1 000 € sous le taux de la loi, pas 2,47 €', () => {
    const p = penalitesDeRetard(entree({
      penalitesFigees: 'Pénalités de retard : 1,5 % par mois de retard.', dateEcheance: '2026-10-07', aujourdHui: '2026-12-06',
    }))
    // Lu comme annuel, 100 000 × 150 × 60 / 3 650 000 = 246,57… centimes ; sous la loi, 100 000 × 1240 × 60 / 3 650 000 = 2 038,35….
    expect(p).toMatchObject({
      etat: 'calculees', taux: { origine: 'loi', motif: 'texte_illisible' }, jours: 60, penalitesCentimes: 2038,
      periodes: [{ du: '2026-10-08', au: '2026-12-06', jours: 60, centiemes: 1240 }],
    })
  })

  // jourc-22#1 : le taux annuel de la facture, lisible, ne passe plus à la loi — au 15/01/2027, sans le taux de 2027-S1, tout le
  // retard se calcule à 12 % l'an ; illisible, l'état sans taux porte le motif, que l'écran cite avec le texte figé.
  it('« 12 % l’an, pour chaque jour de retard » : une seule période au taux de la facture, même sans le taux de 2027', () => {
    const p = penalitesDeRetard(entree({
      penalitesFigees: 'Pénalités de retard au taux annuel de 12 %, pour chaque jour de retard.', dateEcheance: '2026-12-15', aujourdHui: '2027-01-15',
    }))
    expect(p).toMatchObject({
      etat: 'calculees', taux: { origine: 'facture', centiemes: 1200 }, periodes: [{ du: '2026-12-16', au: '2027-01-15', jours: 31, centiemes: 1200 }],
    })
    const illisible = penalitesDeRetard(entree({
      penalitesFigees: 'Pénalités : 0,05 % par jour de retard.', dateEcheance: '2026-12-15', aujourdHui: '2027-01-15',
    }))
    expect(illisible).toMatchObject({ etat: 'taux_manquant', taux: { origine: 'loi', motif: 'texte_illisible' } })
  })

  it('l’arrondi au centime, une fois, le demi vers le haut', () => {
    const un = (reste: number) => penalitesDeRetard(entree({ penalitesFigees: '10 %', resteCentimes: reste, aujourdHui: '2026-06-16' }))
    expect(un(1825)).toMatchObject({ penalitesCentimes: 1 })
    expect(un(1824)).toMatchObject({ penalitesCentimes: 0 })
  })

  it('un semestre que la table ne porte pas se demande, jamais deviné', () => {
    const p = penalitesDeRetard(entree({ dateEcheance: '2026-12-20', aujourdHui: '2027-01-10' }))
    expect(p).toMatchObject({ etat: 'taux_manquant', semestres: ['2027-S1'] })
    expect(p.etat === 'taux_manquant' && p.raison).toMatch(/du 1er semestre 2027/)
    // Le taux figé n'en a pas besoin ; une table donnée par l'appelant non plus.
    expect(penalitesDeRetard(entree({ penalitesFigees: '12 %', dateEcheance: '2026-12-20', aujourdHui: '2027-01-10' })).etat).toBe('calculees')
    expect(penalitesDeRetard(entree({ dateEcheance: '2026-12-20', aujourdHui: '2027-01-10', tauxBce: { ...TAUX_REFINANCEMENT_BCE, '2027-S1': 265 } })).etat).toBe('calculees')
  })
})

// an-penalites-bce#1 (relecture du passage à 2027) : le taux du 1er semestre 2027 manque (BCE2027S1-Q1, au cabinet) ; l'indemnité,
// qui ne dépend d'aucun taux, et la part des semestres au taux connu se montrent, la part sans taux se DIT manquante — jamais
// un total partiel présenté comme entier.
describe('un semestre sans taux : l’indemnité et la part calculable se montrent, le reste se dit manquant', () => {
  it('au 15/01/2027, une facture échue le 15/12/2026 : 16 jours de 2026 à 12,40 % sur 1 000 €, 15 jours de 2027 sans taux', () => {
    const p = penalitesDeRetard(entree({ penalitesFigees: null, dateEcheance: '2026-12-15', aujourdHui: '2027-01-15', resteCentimes: 100_000 }))
    // 100 000 × 1240 × 16 / 3 650 000 = 543,56… centimes.
    expect(p).toMatchObject({
      etat: 'taux_manquant', semestres: ['2027-S1'], indemniteCentimes: 4000, jours: 31,
      calculees: { periodes: [{ du: '2026-12-16', au: '2026-12-31', jours: 16, centiemes: 1240 }], penalitesCentimes: 544 },
      sansTaux: [{ du: '2027-01-01', au: '2027-01-15', jours: 15, semestre: '2027-S1' }],
    })
  })

  it('un organisme public dont le retard commence en 2027 : l’indemnité seule, aucune part calculée', () => {
    const p = penalitesDeRetard(entree({ typeClient: 'organisme_public', dateEcheance: '2026-12-31', aujourdHui: '2027-01-15' }))
    expect(p).toMatchObject({
      etat: 'taux_manquant', semestres: ['2027-S1'], indemniteCentimes: 4000,
      calculees: { periodes: [], penalitesCentimes: 0 }, sansTaux: [{ du: '2027-01-01', au: '2027-01-15', jours: 15 }],
    })
  })

  it('l’état d’hier, un semestre au taux connu, ne change pas', () => {
    expect(penalitesDeRetard(entree({ dateEcheance: '2026-12-15', aujourdHui: '2026-12-31' })))
      .toMatchObject({ etat: 'calculees', penalitesCentimes: 544, indemniteCentimes: 4000, periodes: [{ jours: 16, centiemes: 1240 }] })
  })
})

describe('un organisme public (C. commande publique, R2192-31), un particulier, un type inconnu', () => {
  it('l’organisme public : le taux du semestre où le retard commence, majoré de 8 points, pour tout le retard', () => {
    const p = penalitesDeRetard(entree({ typeClient: 'organisme_public', penalitesFigees: '12 %' }))
    // 100 000 × 1015 × 25 / 3 650 000 = 695,2… centimes.
    expect(p).toMatchObject({
      etat: 'calculees', regime: 'commande_publique', penalitesCentimes: 695, indemniteCentimes: 4000,
      periodes: [{ du: '2026-06-16', au: '2026-07-10', jours: 25, centiemes: 1015 }],
    })
    expect(p.etat === 'calculees' && origineDuTauxEnMots(p.regime, p.taux)).toMatch(/R2192-31/)
  })

  it('un particulier : rien, et l’écran dit pourquoi', () => {
    expect(penalitesDeRetard(entree({ typeClient: 'non_assujetti' }))).toEqual({ etat: 'sans_objet', raison: RAISON_PARTICULIER })
  })

  it('un client établi hors de France, ou un type à préciser : rien, sous sa raison', () => {
    expect(penalitesDeRetard(entree({ typeClient: 'etranger' }))).toMatchObject({ etat: 'sans_objet', raison: expect.stringMatching(/hors de France/) })
    expect(penalitesDeRetard(entree({ typeClient: null }))).toMatchObject({ etat: 'sans_objet', raison: expect.stringMatching(/ne dit pas/) })
  })

  it('rien ne reste dû : rien', () => {
    expect(penalitesDeRetard(entree({ resteCentimes: 0 })).etat).toBe('sans_objet')
  })
})

describe('les mots', () => {
  it('un taux à la française', () => {
    expect(tauxEnMots(1215)).toBe('12,15 %')
    expect(tauxEnMots(1000)).toBe('10,00 %')
    expect(tauxEnMots(1015)).toBe('10,15 %')
  })
})

describe('Filet du 01/01/2027 — le taux figé : chaque mot qui l’écarte, et ses bornes', () => {
  // Chaque texte porte UN seul mot (ou tournure) de la liste, devant un seul pourcentage : le même texte sans ce mot se lit
  // comme le taux de la facture (le témoin), donc c'est ce mot seul qui l'écarte — retirer un mot de la liste rend son cas rouge.
  // Les mots sont écrits ici, jamais importés du module : la boucle ne suit pas une liste mutée.
  const PERIODES: ReadonlyArray<readonly [string, string]> = [
    ['Pénalités : 0,05 % chaque jour de retard.', 'chaque jour'],
    ['Pénalités : 1 % tous les mois.', 'tous les mois'],
    ['Pénalités : 0,5 % toutes les semaines.', 'toutes les semaines'],
    ['Pénalités : 0,05 % tous les jours.', 'tous les jours'],
    ['Pénalités : 0,5 % par quinzaine.', 'par quinzaine'],
    ['Pénalités : 0,5 % toutes les quinzaines.', 'toutes les quinzaines'],
    ['Pénalités : 4 % tous les trimestres.', 'tous les trimestres'],
    ['Pénalités : 6 % par semestre.', 'par semestre'],
    ['Pénalités : 6 % tous les semestres.', 'tous les semestres'],
    ['Pénalités quotidiennes de 0,05 %.', 'quotidiennes'],
    ['Pénalités hebdomadaires de 0,2 %.', 'hebdomadaires'],
    ['Intérêts de retard : 4 % trimestriels.', 'trimestriels'],
    ['Pénalités : 6 % semestriels.', 'semestriels'],
  ]
  const AUTRES_TAUX: ReadonlyArray<readonly [string, string]> = [
    ['Pénalités au taux d’intérêt légal en vigueur, 4,12 %.', 'légal'],
    ['Pénalités au taux legal en vigueur, 4,12 %.', 'legal'],
    ['Pénalités : trois fois 4,12 %.', 'fois'],
    ['Taux de base majoré, soit 12 %.', 'majoré'],
    ['Taux de base majore, soit 12 %.', 'majore'],
    ['Taux Euribor, soit 2,10 %.', 'Euribor'],
    ['Taux de refinancement, 2,40 %.', 'refinancement'],
    ['10 points au-dessus, soit 12,40 %.', 'points'],
    ['Un point au-dessus, soit 3 %.', 'point'],
    ['Taux de la Banque centrale européenne, 2,40 %.', 'Banque centrale'],
    ['Taux BCE, soit 2,40 %.', 'BCE'],
    ['Pénalités : taux directeur + 3 %.', '+'],
  ]

  it('chaque mot d’une autre période que l’année, seul, écarte le taux ; sans lui, le taux se lit', () => {
    for (const [texte, mot] of PERIODES) {
      expect(tauxDeLaFacture(true, texte), texte).toEqual({ origine: 'loi', motif: 'texte_illisible' })
      expect(tauxDeLaFacture(true, texte.replace(mot, '')).origine, `témoin de ${texte}`).toBe('facture')
    }
  })

  it('chaque mot qui rapporte le pourcentage à un autre taux, seul, l’écarte ; sans lui, le taux se lit', () => {
    for (const [texte, mot] of AUTRES_TAUX) {
      expect(tauxDeLaFacture(true, texte), texte).toEqual({ origine: 'loi', motif: 'texte_illisible' })
      expect(tauxDeLaFacture(true, texte.replace(mot, '')).origine, `témoin de ${texte}`).toBe('facture')
    }
  })

  it('« quotidiennes de 0,05 % » : 60 jours sur 1 000 € au taux de la loi (20,38 €), pas 0,08 €', () => {
    // 100 000 × 1240 × 60 / 3 650 000 = 2 038,35… ; lu comme 0,05 % l'an : 100 000 × 5 × 60 / 3 650 000 = 8,2….
    expect(penalitesDeRetard(entree({ penalitesFigees: 'Pénalités quotidiennes de 0,05 %.', dateEcheance: '2026-10-07', aujourdHui: '2026-12-06' })))
      .toMatchObject({ etat: 'calculees', taux: { origine: 'loi' }, penalitesCentimes: 2038, periodes: [{ jours: 60, centiemes: 1240 }] })
  })

  it('« taux d’intérêt légal, 4,12 % » : 30 jours sur 1 000 € au taux de la loi (10,19 €), pas 3,39 €', () => {
    // 100 000 × 1240 × 30 / 3 650 000 = 1 019,17… ; lu comme 4,12 % : 100 000 × 412 × 30 / 3 650 000 = 338,6….
    expect(penalitesDeRetard(entree({ penalitesFigees: 'Pénalités au taux d’intérêt légal en vigueur, 4,12 %.', dateEcheance: '2026-10-07', aujourdHui: '2026-11-06' })))
      .toMatchObject({ etat: 'calculees', taux: { origine: 'loi' }, penalitesCentimes: 1019 })
  })

  it('un taux nul ne se lit pas ; 100 % se lit, 100,01 % non', () => {
    expect(tauxDeLaFacture(true, 'Pénalités de retard : 0 %.')).toEqual({ origine: 'loi', motif: 'texte_illisible' })
    expect(tauxDeLaFacture(true, 'Pénalités de retard : 0,00 %.')).toEqual({ origine: 'loi', motif: 'texte_illisible' })
    expect(penalitesDeRetard(entree({ penalitesFigees: 'Pénalités de retard : 0 %.', dateEcheance: '2026-10-07', aujourdHui: '2026-11-06' })))
      .toMatchObject({ etat: 'calculees', taux: { origine: 'loi' }, penalitesCentimes: 1019 })
    expect(tauxDeLaFacture(true, 'Pénalités : 100 %.')).toEqual({ origine: 'facture', centiemes: 10_000 })
    expect(tauxDeLaFacture(true, 'Pénalités : 100,01 %.')).toEqual({ origine: 'loi', motif: 'texte_illisible' })
    expect(tauxDeLaFacture(true, 'Pénalités : 0,01 %.')).toEqual({ origine: 'facture', centiemes: 1 })
  })
})
