import { describe, expect, it } from 'vitest'
import { tirage } from '../test/encaissementsBatterie'
import {
  previsionnellesSansPaiement, remplaceLaPrevisionnelle, remplacementsDesPrevisionnelles, sortDeLaProposee, sortsDesProposees,
  texteDeLAmbiguite,
  texteDuRemplacement, texteDuSort,
  type ContexteDesRemplacements, type EcheanceProposee,
} from './previsionnelles'
import { formatMoney } from './format'
import type { CotisationDeclaree, LigneBancaire } from './types'

// L'ÉCHÉANCE PRÉVISIONNELLE ET L'APPEL DÉFINITIF (étape 2035S2, 2035S-Q4 (A)). Données FICTIVES.

const echeance = (o: Partial<CotisationDeclaree>): CotisationDeclaree => ({
  id: 'cot', dossier_id: 'd1', echeance: '2026-01-20', montant_appele: 300, montant_verse: null, montant_csg_crds: null,
  created_at: '2025-12-01T09:00:00Z', previsionnel: true, paiement_personnel_le: null, ...o,
})
const mouvement = (o: Partial<LigneBancaire>): LigneBancaire => ({
  id: 'l', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', date: '2026-01-05', libelle: 'VIR', montant: -10, statut: 'non_rapprochee',
  piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false, source_fichier: null,
  libelle_brut: null, emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false,
  reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null, created_at: '2026-01-06T09:00:00Z',
  encaissements_de_factures: false, ...o,
})
const appel = (date: string, montant = 320): EcheanceProposee => ({ date, montant, previsionnel: false })
const contexte = (o: Partial<ContexteDesRemplacements> = {}): ContexteDesRemplacements => ({
  payeeParUnMouvement: () => false, paiementsLus: true, figee: () => false, ...o,
})

describe('remplaceLaPrevisionnelle — 2035S-Q4, (A) : le même mois civil', () => {
  it('le même mois oui, le mois voisin non, quel que soit l’écart en jours', () => {
    expect(remplaceLaPrevisionnelle('2026-01-20', '2026-01-05')).toBe(true)
    expect(remplaceLaPrevisionnelle('2026-01-31', '2026-01-01')).toBe(true)
    expect(remplaceLaPrevisionnelle('2026-01-31', '2026-02-01')).toBe(false)
    expect(remplaceLaPrevisionnelle('2025-02-05', '2026-02-05')).toBe(false)
  })
})

describe('remplacementsDesPrevisionnelles', () => {
  it('l’appel d’une autre date du même mois remplacez la prévisionnelle qu’aucun paiement ne date', () => {
    const prev = echeance({ id: 'prev', echeance: '2026-02-20' })
    const r = remplacementsDesPrevisionnelles([appel('2026-02-05')], [prev], contexte(), null)
    expect([...r.remplacements]).toEqual([[0, prev]])
    expect(r.ambigues.size + r.inconnues.size).toBe(0)
    expect(texteDuRemplacement(prev).replace(/\s/g, ' ')).toBe('Remplace la prévisionnelle du 20/02/2026 (300,00 €)')
  })

  it('ne remplace rien d’un autre mois, ni à la même date (la confirmation d’hier la reconnaît), ni par une prévisionnelle', () => {
    const prev = echeance({ id: 'prev', echeance: '2026-01-20' })
    expect(remplacementsDesPrevisionnelles([appel('2026-02-05')], [prev], contexte(), null).remplacements.size).toBe(0)
    expect(remplacementsDesPrevisionnelles([appel('2026-01-20')], [prev], contexte(), null).remplacements.size).toBe(0)
    expect(remplacementsDesPrevisionnelles([{ ...appel('2026-01-05'), previsionnel: true }], [prev], contexte(), null).remplacements.size).toBe(0)
    // Une échéance existe déjà à la date de l'appel : il ne s'insère pas, et ne remplace rien.
    const existante = echeance({ id: 'def', echeance: '2026-01-05', previsionnel: false })
    expect(remplacementsDesPrevisionnelles([appel('2026-01-05')], [prev, existante], contexte(), null).remplacements.size).toBe(0)
  })

  it('ne remplace pas une prévisionnelle payée, versée, figée, ni une échéance définitive', () => {
    const cas: [string, CotisationDeclaree, Partial<ContexteDesRemplacements>][] = [
      ['prélevée', echeance({ id: 'p' }), { payeeParUnMouvement: (c) => c.id === 'p' }],
      ['payée depuis le compte personnel', echeance({ id: 'p', paiement_personnel_le: '2026-01-20' }), {}],
      ['versement saisi', echeance({ id: 'p', montant_verse: 300 }), {}],
      ['figée', echeance({ id: 'p' }), { figee: (c) => c.id === 'p' }],
      ['définitive', echeance({ id: 'p', previsionnel: false }), {}],
    ]
    for (const [nom, prev, ctx] of cas) {
      expect(remplacementsDesPrevisionnelles([appel('2026-01-05')], [prev], contexte(ctx), null).remplacements.size, nom).toBe(0)
    }
  })

  it('ne prend pas la prévisionnelle qu’une autre proposition confirme à sa date', () => {
    const prev = echeance({ id: 'prev', echeance: '2026-01-20' })
    const r = remplacementsDesPrevisionnelles([appel('2026-01-05'), appel('2026-01-20', 330)], [prev], contexte(), null)
    expect(r.remplacements.size).toBe(0)
  })

  it('deux prévisionnelles remplaçables du même mois : aucune n’est choisie, l’ambiguïté se dit', () => {
    const a = echeance({ id: 'a', echeance: '2026-01-10' })
    const b = echeance({ id: 'b', echeance: '2026-01-25' })
    const r = remplacementsDesPrevisionnelles([appel('2026-01-05')], [a, b], contexte(), null)
    expect(r.remplacements.size).toBe(0)
    expect([...r.ambigues]).toEqual([[0, [a, b]]])
    expect(texteDeLAmbiguite([a, b])).toBe('S’ajoute : 2 prévisionnelles de ce mois (10/01/2026, 25/01/2026), aucune n’est remplacée à votre place')
    // Une des deux prélevée : l'autre se remplace.
    expect([...remplacementsDesPrevisionnelles([appel('2026-01-05')], [a, b], contexte({ payeeParUnMouvement: (c) => c.id === 'a' }), null).remplacements])
      .toEqual([[0, b]])
  })

  it('une prévisionnelle ne se remplace qu’une fois : le premier appel du mois la prend, le suivant s’ajoute', () => {
    const prev = echeance({ id: 'prev', echeance: '2026-01-20' })
    // Données reçues dans le désordre : l'ordre des dates décide, et les indices restent ceux reçus.
    const r = remplacementsDesPrevisionnelles([appel('2026-01-28'), appel('2026-01-05')], [prev], contexte(), null)
    expect([...r.remplacements]).toEqual([[1, prev]])
    expect(r.ambigues.size).toBe(0)
  })

  it('sur des paiements lus en partie, une prévisionnelle remplaçable rend la proposition inconnue — rien n’est remplacé', () => {
    const prev = echeance({ id: 'prev', echeance: '2026-01-20' })
    const r = remplacementsDesPrevisionnelles([appel('2026-01-05'), appel('2026-03-05')], [prev], contexte({ paiementsLus: false }), null)
    expect(r.remplacements.size).toBe(0)
    expect([...r.inconnues]).toEqual([0])
    // Sans prévisionnelle du mois, rien d'inconnu : la création n'a pas à attendre.
    expect(remplacementsDesPrevisionnelles([appel('2026-03-05')], [prev], contexte({ paiementsLus: false }), null).inconnues.size).toBe(0)
  })
})

describe('previsionnellesSansPaiement — le point d’attention', () => {
  // Un relevé du 05/01/2026 au 30/04/2026 : la fenêtre va jusqu'au 30/04 moins la marge laissée au prélèvement.
  const releve = [mouvement({ id: 'm1', date: '2026-01-05' }), mouvement({ id: 'm2', date: '2026-04-30' })]

  it('dit la prévisionnelle qu’aucun prélèvement ne paie, dans la fenêtre que le relevé couvre', () => {
    const prev = echeance({ id: 'prev', echeance: '2026-01-20' })
    expect(previsionnellesSansPaiement([prev], releve, 'tresorerie', null)).toEqual([prev])
  })

  it('se tait sur une prévisionnelle prélevée ou payée depuis le compte personnel, et sur une échéance définitive', () => {
    const prelevee = echeance({ id: 'p1' })
    const lignes = [...releve, mouvement({ id: 'prlv', date: '2026-01-20', montant: -300, statut: 'rapprochee', cotisation_id: 'p1' })]
    expect(previsionnellesSansPaiement([prelevee], lignes, 'tresorerie', null)).toEqual([])
    expect(previsionnellesSansPaiement([echeance({ id: 'p2', paiement_personnel_le: '2026-01-22' })], releve, 'tresorerie', null)).toEqual([])
    expect(previsionnellesSansPaiement([echeance({ id: 'p3', previsionnel: false })], releve, 'tresorerie', null)).toEqual([])
  })

  it('se tait hors de la fenêtre du relevé : avant lui, rien n’est importé ; après, le prélèvement n’est peut-être pas passé', () => {
    expect(previsionnellesSansPaiement([echeance({ echeance: '2025-12-20' })], releve, 'tresorerie', null)).toEqual([])
    expect(previsionnellesSansPaiement([echeance({ echeance: '2026-04-28' })], releve, 'tresorerie', null)).toEqual([])
    expect(previsionnellesSansPaiement([echeance({})], [], 'tresorerie', null)).toEqual([])
  })

  it('se tait sur un exercice validé : la fenêtre commence après la frontière', () => {
    const lignes = [mouvement({ id: 'm0', date: '2025-11-05' }), ...releve]
    expect(previsionnellesSansPaiement([echeance({ echeance: '2025-12-20' })], lignes, 'tresorerie', null)).toHaveLength(1)
    expect(previsionnellesSansPaiement([echeance({ echeance: '2025-12-20' })], lignes, 'tresorerie', '2025-12-31')).toEqual([])
  })
})

// RELECTURE ADVERSE DU 02/12/2026 : le sort d'une proposition à une date déjà prise partage exactement ce que la création
// fait — insérer (rien ce jour-là), confirmer (la PREMIÈRE de ce jour est prévisionnelle, la proposition définitive), ignorer
// sinon —, et dit les ignorées sous leur vrai nom : « déjà enregistrée » seulement si ce jour porte ce montant.
// COTISR-Q3 (A) : L'ORGANISME DE L'AVIS, DIT AVANT DE CRÉER. Un avis de la CARMF ne confirme ni ne remplace une prévisionnelle
// de l'Urssaf du même jour ou du même mois, et une échéance d'un autre organisme à sa date ne le retient plus.
describe('l’organisme de l’avis (COTISR-Q3 (A))', () => {
  const urssaf = echeance({ id: 'u', echeance: '2027-01-05', montant_appele: 300, previsionnel: true, organisme: 'urssaf' })
  const sans = echeance({ id: 's', echeance: '2027-01-05', montant_appele: 300, previsionnel: true, organisme: null })
  const avis = { date: '2027-01-05', montant: 512, previsionnel: false }

  it('une échéance d’un autre organisme à cette date ne compte pas : la proposition est nouvelle', () => {
    expect(sortDeLaProposee(avis, [urssaf], 'carmf')).toEqual({ sort: 'nouvelle' })
    expect(sortDeLaProposee(avis, [urssaf], 'urssaf')).toEqual({ sort: 'confirme', prevue: urssaf })
    // Sans organisme dit (l'état d'avant) : la date seule.
    expect(sortDeLaProposee(avis, [urssaf], null)).toEqual({ sort: 'confirme', prevue: urssaf })
  })

  it('une échéance sans organisme à cette date retient la proposition, ni créée ni confirmée, et la ligne dit le remède', () => {
    const s = sortDeLaProposee(avis, [sans], 'carmf')
    expect(s).toEqual({ sort: 'sans-organisme', existantes: [sans] })
    expect(texteDuSort(avis, s)).toContain('sans organisme')
    expect(texteDuSort(avis, s)).toContain('« Modifier »')
    // Celle du même organisme passe devant celle qui n'en dit pas.
    const carmf = { ...urssaf, id: 'c', organisme: 'carmf' as const }
    expect(sortDeLaProposee(avis, [sans, carmf], 'carmf')).toEqual({ sort: 'confirme', prevue: carmf })
  })

  it('seule une prévisionnelle du même organisme se remplace dans le mois ; une sans organisme à la date retient l’appel', () => {
    const duMois = { ...urssaf, echeance: '2027-01-20' }
    const appelDu5 = [{ date: '2027-01-05', montant: 512, previsionnel: false }]
    expect(remplacementsDesPrevisionnelles(appelDu5, [duMois], contexte(), 'carmf').remplacements.size).toBe(0)
    expect([...remplacementsDesPrevisionnelles(appelDu5, [duMois], contexte(), 'urssaf').remplacements.values()]).toEqual([duMois])
    // Une prévisionnelle sans organisme du même mois ne se remplace pas à la place du cabinet.
    expect(remplacementsDesPrevisionnelles(appelDu5, [{ ...duMois, organisme: null }], contexte(), 'urssaf').remplacements.size).toBe(0)
    // À la date même : une échéance d'un autre organisme ne retient plus le remplacement, une sans organisme si.
    const carmfDu5 = { ...urssaf, id: 'c', organisme: 'carmf' as const, previsionnel: false }
    expect(remplacementsDesPrevisionnelles(appelDu5, [duMois, carmfDu5], contexte(), 'urssaf').remplacements.size).toBe(1)
    expect(remplacementsDesPrevisionnelles(appelDu5, [duMois, { ...sans, id: 's2', previsionnel: false }], contexte(), 'urssaf').remplacements.size).toBe(0)
  })
})

describe('sortDeLaProposee — la proposition à une date déjà prise', () => {
  it('sur une batterie tirée, le sort suit les prédicats de la création, et ne dit « déjà enregistrée » que du même montant', () => {
    const suivant = tirage(20261202)
    const parmi = <T,>(xs: readonly T[]) => xs[Math.floor(suivant() * xs.length)]
    const dates = ['2027-01-05', '2027-01-20', '2027-02-05', '2027-02-20']
    for (let n = 0; n < 2000; n += 1) {
      const cotisations = Array.from({ length: Math.floor(suivant() * 4) }, (_, i) => echeance({
        id: `c${i}`, echeance: parmi(dates), montant_appele: parmi([300, 320, 512]), previsionnel: suivant() < 0.5,
      }))
      const e = { date: parmi(dates), montant: parmi([300, 320, 512]), previsionnel: suivant() < 0.3 }
      const s = sortDeLaProposee(e, cotisations, null)
      const ceJour = cotisations.filter((c) => c.echeance === e.date)
      const inseree = ceJour.length === 0
      // Seule une prévisionnelle SEULE de son jour se confirme (relecture adverse du 12/12/2026) : à plusieurs, l'ordre de la liste
      // ne choisit pas à la place du cabinet.
      const confirmee = ceJour.length === 1 && ceJour[0].previsionnel && !e.previsionnel
      expect(s.sort === 'nouvelle').toBe(inseree)
      expect(s.sort === 'confirme').toBe(confirmee)
      if (s.sort === 'deja-enregistree') expect(cotisations.some((c) => c.echeance === e.date && c.montant_appele === e.montant)).toBe(true)
      if (s.sort === 'montant-different') expect(cotisations.some((c) => c.echeance === e.date && c.montant_appele === e.montant)).toBe(false)
      expect(texteDuSort(e, s) === null).toBe(inseree)
      // L'ordre de la liste lue (`echeance` puis `id`, un identifiant tiré au hasard) ne change jamais le sort.
      expect(sortDeLaProposee(e, [...cotisations].reverse(), null).sort).toBe(s.sort)
    }
  })

  // RELECTURE ADVERSE DU 12/12/2026 : une prévisionnelle et une définitive du même organisme le même jour. `ceJour[0]` décidait —
  // l'ordre de la lecture, départagé par un identifiant tiré au hasard : la prévisionnelle devant, l'appel de l'avis la
  // « confirmait » (son montant écrasé, rendue définitive) alors que la définitive du jour porte déjà ce montant.
  it('une prévisionnelle et une définitive le même jour : le sort ne dépend pas de leur ordre, et rien ne se confirme', () => {
    const prevue = echeance({ id: 'p', echeance: '2027-01-05', montant_appele: 300, organisme: 'urssaf' })
    const appelee = echeance({ id: 'd', echeance: '2027-01-05', montant_appele: 320, previsionnel: false, organisme: 'urssaf' })
    const e = appel('2027-01-05', 320)
    expect(sortDeLaProposee(e, [appelee, prevue], 'urssaf')).toEqual({ sort: 'deja-enregistree' })
    expect(sortDeLaProposee(e, [prevue, appelee], 'urssaf')).toEqual({ sort: 'deja-enregistree' })
    const autre = appel('2027-01-05', 512)
    expect(sortDeLaProposee(autre, [prevue, appelee], 'urssaf')).toEqual({ sort: 'montant-different', existantes: [prevue, appelee] })
    // Deux prévisionnelles du jour : aucune n'est choisie à la place du cabinet.
    const prevue2 = { ...prevue, id: 'p2', montant_appele: 280 }
    expect(sortDeLaProposee(appel('2027-01-05', 330), [prevue, prevue2], 'urssaf').sort).toBe('montant-different')
  })
})

// DEUX LIGNES D'UN MÊME AVIS SUR LA MÊME PRÉVISIONNELLE (vague 100, cotisations-tab#1). Une prévisionnelle seule de son jour, et
// un avis qui imprime deux lignes définitives à cette date (deux régimes, ou un appel et une régularisation prélevés le même
// jour) : chacune la « confirmait », la seconde mise à jour ne trouvait plus de prévisionnelle, et son montant se perdait.
describe('sortsDesProposees — les lignes de l’avis jugées ensemble', () => {
  const prevue = echeance({ id: 'p', echeance: '2027-02-05', montant_appele: 300, organisme: 'urssaf' })

  it('deux lignes définitives du même jour ne confirment pas la même prévisionnelle', () => {
    const lignes = [appel('2027-02-05', 280), appel('2027-02-05', 45)]
    const sorts = sortsDesProposees(lignes, [prevue], 'urssaf')
    expect(sorts.filter((s) => s.sort === 'confirme')).toEqual([])
    expect(sorts).toEqual([
      { sort: 'confirmation-partagee', prevue, lignes: 2 },
      { sort: 'confirmation-partagee', prevue, lignes: 2 },
    ])
    // Ce qui ne s'écrit pas se dit avant le clic, montants au centime.
    expect(texteDuSort(lignes[1], sorts[1])).toBe(
      `2 lignes de l’avis tombent sur la prévisionnelle de ce jour (${formatMoney(300)}) : aucune ne la confirme à votre place — `
      + 'décochez celle qui ne la confirme pas ; si l’avis porte les deux, corrigez la prévisionnelle avec « Modifier » et '
      + 'ajoutez l’autre à la main',
    )
  })

  it('une seule ligne retenue confirme comme hier ; une ligne prévisionnelle ou d’un autre jour n’y change rien', () => {
    expect(sortsDesProposees([appel('2027-02-05', 280)], [prevue], 'urssaf')).toEqual([{ sort: 'confirme', prevue }])
    expect(sortsDesProposees([appel('2027-02-05', 280), { date: '2027-02-05', montant: 45, previsionnel: true }, appel('2027-03-05', 45)],
      [prevue], 'urssaf').map((s) => s.sort)).toEqual(['confirme', 'montant-different', 'nouvelle'])
  })

  it('deux prévisionnelles de deux jours, chacune confirmée par sa ligne : rien n’est partagé', () => {
    const prevue2 = { ...prevue, id: 'p2', echeance: '2027-03-05' }
    expect(sortsDesProposees([appel('2027-02-05', 280), appel('2027-03-05', 45)], [prevue, prevue2], 'urssaf'))
      .toEqual([{ sort: 'confirme', prevue }, { sort: 'confirme', prevue: prevue2 }])
  })
})
