import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  detteRepriseEnCentimes, ecritureDuPaiementDeLaDetteReprise, etatDuPaiementDeLaDetteReprise, gesteDuPaiementDeLaDetteReprise, lignesDuPaiement,
  PAIEMENT_DE_LA_DETTE_REPRISE_PREVU, paiementsHorsDeLaDetteReprise, payeDeLaDetteRepriseEnCentimes, phraseDuPaiementRetireAvecLeBienRepris,
  piecesDesBiensRepris, refusDuPaiementALEcran,
  refusDuPaiementDeLaDetteReprise, type EntreeDuPaiement,
} from './paiementDeLaDetteReprise'
import { formatMoney } from './format'
import type { EcritureBrouillon, LigneBancaire } from './types'
import { champsDuPaiementDUneDetteReprise, type ChampsBnc, type LigneACaracteriser } from './champsBncDuFec'
import { NON_VALIDEE } from '../test/ecritures'
import { messagesSql } from '../test/raiseSql'
import { definitionsSql, migrationRangee } from '../test/schema'

// BIENREPRIS-Q1 (C) : la composition du paiement de la dette reprise, que la préparée n° 131 vérifie, et ses refus redits avant le
// clic, confrontés au texte de la préparée — chaque refus de la fonction a son cas ici, dans son ordre, et rien d'autre.

// Préparée jusqu'au 29/12/2026, collée par le cabinet ce jour-là (344) et rangée dans l'export sous la même version.
const PREPAREE = readFileSync(new URL('../../supabase/schema/20261226131000_paiement_de_la_dette_reprise.sql', import.meta.url), 'utf8')
// Sa définition, par le motif commun (capitales comprises), de `create function` à la fin de son corps.
const FONCTION = (() => {
  const definitions = definitionsSql('ecrire_paiement_de_la_dette_reprise', [{ chemin: 'la préparée 131', texte: PREPAREE }])
  if (definitions.length !== 1) throw new Error(`La préparée 131 définit ${definitions.length} fois la fonction du paiement de la dette reprise.`)
  return definitions[0].definition
})()

const ligne = (id: string, o: Partial<EcritureBrouillon>): EcritureBrouillon => ({
  id, dossier_id: 'd1', piece_id: 'p9', ligne_bancaire_id: 'l9', date: '2025-01-20', compte: '404000', libelle: 'Mobilier',
  montant: 1200, sens: 'debit', statut: 'proposee', immobilisation_id: null, vehicule_id: null, declaration_tva_id: null,
  cotisation_id: null, ...NON_VALIDEE, created_at: '2025-01-21T09:00:00Z', encaissement_id: null, facture_id: null, ...o,
})
const ENTREE: EntreeDuPaiement = {
  mouvement: { statut: 'rapprochee', piece_id: 'p9', montant: -1200, date: '2025-01-20' },
  ouverture: '2025-01-01', piecesReprises: new Set(['p9']), dette: '404000', repriseCentimes: 120000, payeCentimes: 0,
}
const avec = (o: Partial<EntreeDuPaiement>, m: Partial<EntreeDuPaiement['mouvement']> = {}): EntreeDuPaiement =>
  ({ ...ENTREE, ...o, mouvement: { ...ENTREE.mouvement, ...m } })

describe('le paiement de la dette reprise, composé', () => {
  it('une sortie : la banque au crédit, la dette au débit ; une entrée, l’inverse — au montant du mouvement', () => {
    expect(ecritureDuPaiementDeLaDetteReprise({ montant: -1200 }, { banque: '512000', dette: '404000' }, 'Mobilier')).toEqual([
      { compte: '512000', sens: 'credit', montant: 1200, libelle: 'Mobilier' },
      { compte: '404000', sens: 'debit', montant: 1200, libelle: 'Mobilier' },
    ])
    expect(ecritureDuPaiementDeLaDetteReprise({ montant: 200 }, { banque: '512100', dette: '404000' }, '').map((l) => [l.compte, l.sens]))
      .toEqual([['512100', 'debit'], ['404000', 'credit']])
    // Le sens que la fonction attend, lu dans son texte.
    expect(FONCTION).toContain("select v_banque as compte, case when v_ligne.montant > 0 then 'debit' else 'credit' end as sens")
    expect(FONCTION).toContain("select v_dette, case when v_ligne.montant > 0 then 'credit' else 'debit' end, abs(v_ligne.montant)")
  })

  it('la dette reprise : le solde créditeur des à-nouveaux au compte, en centimes', () => {
    expect(detteRepriseEnCentimes([
      { compte: '404000', sens: 'credit', montant: 1200.1 }, { compte: '404000', sens: 'debit', montant: 0.1 },
      { compte: '401000', sens: 'credit', montant: 999 },
    ], '404000')).toBe(120000)
    expect(detteRepriseEnCentimes([{ compte: '404000', sens: 'debit', montant: 50 }], '404000')).toBe(-5000)
  })

  it('le déjà payé : les lignes des autres mouvements au compte, sur la facture d’un bien repris, jamais celles d’une vente', () => {
    const reprises = new Set(['p9', 'p8'])
    const lignes = [
      ligne('a', { ligne_bancaire_id: 'l1', montant: 600 }),
      ligne('b', { ligne_bancaire_id: 'l2', piece_id: 'p8', montant: 200, sens: 'credit' }),
      ligne('c', { ligne_bancaire_id: 'l9', montant: 1200 }),
      ligne('d', { ligne_bancaire_id: 'l3', piece_id: 'p7', montant: 999 }),
      ligne('e', { ligne_bancaire_id: null, montant: 999 }),
      ligne('f', { ligne_bancaire_id: 'l4', montant: 999, facture_id: 'f1' }),
      ligne('g', { ligne_bancaire_id: 'l5', compte: '512000', montant: 999 }),
    ]
    expect(payeDeLaDetteRepriseEnCentimes(lignes, '404000', reprises, 'l9')).toBe(40000)
  })

  it('l’état de l’écriture, comme le filet le juge : à écrire, écrite, à réécrire', () => {
    const attendue = ecritureDuPaiementDeLaDetteReprise({ montant: -1200 }, { banque: '512000', dette: '404000' }, '')
    const juste = [ligne('a', {}), ligne('b', { compte: '512000', sens: 'credit' })]
    const toutes = [...juste, ligne('x', { piece_id: 'p1' }), ligne('y', { ligne_bancaire_id: 'l1' })]
    expect(lignesDuPaiement(toutes, 'l9', 'p9').map((l) => l.id)).toEqual(['a', 'b'])
    expect(etatDuPaiementDeLaDetteReprise([], attendue, '2025-01-20')).toBe('a_ecrire')
    expect(etatDuPaiementDeLaDetteReprise(juste, attendue, '2025-01-20')).toBe('ecrit')
    expect(etatDuPaiementDeLaDetteReprise(juste, attendue, '2025-01-21')).toBe('a_reecrire')
    expect(etatDuPaiementDeLaDetteReprise([...juste, ligne('z', { compte: '606000' }), ligne('w', { compte: '758000', sens: 'credit' })], attendue, '2025-01-20')).toBe('a_reecrire')
  })

  it('les pièces des biens repris : la facture d’un bien acquis avant l’ouverture ; sans ouverture, aucune', () => {
    const biens = [{ piece_id: 'p9', date_acquisition: '2024-12-15' }, { piece_id: 'p8', date_acquisition: '2025-01-01' }, { piece_id: null, date_acquisition: '2024-01-01' }]
    expect([...piecesDesBiensRepris(biens, '2025-01-01')]).toEqual(['p9'])
    expect(piecesDesBiensRepris(biens, null).size).toBe(0)
  })
})

// La relecture adverse du 25/12/2026 : la borne du geste se contournait — la balance reprise corrigée après un paiement (ou pendant,
// d'une autre session : le verrou de la validation est partagé des deux côtés), une ligne posée hors du geste — et l'exercice se
// validait, le compte des fournisseurs d'immobilisations débiteur. Le filet la rejuge au 31 décembre ; l'écran la redit avant le clic.
describe('la borne de la dette reprise, rejugée à la validation', () => {
  const REPRISE = [{ compte: '404000', sens: 'credit' as const, montant: 1200 }]
  const juge = (ecritures: EcritureBrouillon[], o: Partial<Parameters<typeof paiementsHorsDeLaDetteReprise>[0]> = {}) =>
    paiementsHorsDeLaDetteReprise({ ecritures, aNouveaux: REPRISE, piecesReprises: new Set(['p9']), dette: '404000',
      ouverture: '2025-01-01', fin: '2025-12-31', ...o })
  const paye = (id: string, montant: number, o: Partial<EcritureBrouillon> = {}) => ligne(id, { ligne_bancaire_id: `m${id}`, montant, ...o })

  it('le payé qui tient dans la dette reprise : rien ; jusqu’à la dette entière, rien', () => {
    expect(juge([])).toBeNull()
    expect(juge([paye('a', 1200)])).toBeNull()
    expect(juge([paye('a', 1500), paye('b', 300, { sens: 'credit' })])).toBeNull()
  })
  it('la balance reprise baissée après le paiement, ou sans dette au compte : hors de la dette, en centimes', () => {
    expect(juge([paye('a', 1200)], { aNouveaux: [{ compte: '404000', sens: 'credit', montant: 600 }] })).toEqual({ payeCentimes: 120000, repriseCentimes: 60000 })
    expect(juge([paye('a', 1200)], { aNouveaux: [{ compte: '401000', sens: 'credit', montant: 1200 }] })).toEqual({ payeCentimes: 120000, repriseCentimes: 0 })
    expect(juge([paye('a', 1200.01)])).toEqual({ payeCentimes: 120001, repriseCentimes: 120000 })
  })
  it('plus de remboursements que de paiements : en deçà de zéro, hors de la dette aussi', () => {
    expect(juge([paye('a', 200, { sens: 'credit' })])).toEqual({ payeCentimes: -20000, repriseCentimes: 120000 })
  })
  it('ne comptent que les lignes du compte qui citent un mouvement et la facture d’un bien repris, de l’ouverture au 31 décembre', () => {
    const horsDuCompte = [
      paye('a', 999, { date: '2026-01-02' }), paye('b', 999, { date: '2024-12-31' }), paye('c', 999, { piece_id: 'p1' }),
      paye('d', 999, { facture_id: 'f1' }), paye('e', 999, { encaissement_id: 'e1' }), ligne('f', { ligne_bancaire_id: null, montant: 999 }),
      paye('g', 999, { compte: '401000' }), paye('h', 999, { piece_id: null }),
    ]
    expect(juge([paye('x', 1200), ...horsDuCompte])).toBeNull()
    expect(juge([paye('x', 1200), ...horsDuCompte], { fin: '2026-12-31' })).toEqual({ payeCentimes: 219900, repriseCentimes: 120000 })
    expect(juge([paye('x', 1200)], { ouverture: null })).toBeNull()
  })
})

// « Retirer l'écriture » d'un bien repris (EcrituresTab) retire toutes les lignes de sa pièce, celles du paiement de sa dette reprise
// comprises (la relecture adverse du 25/12/2026 : un bien d'abord inscrit après l'ouverture, puis daté avant, garde son acquisition
// au brouillon à côté de ce paiement) ; la confirmation le dit, drapeau levé, plutôt que de laisser croire qu'il reste.
describe('le retrait de l’écriture d’un bien repris nomme le paiement de sa dette reprise', () => {
  const paiement = [ligne('a', { ligne_bancaire_id: 'm1' }), ligne('b', { ligne_bancaire_id: 'm1', compte: '512000', sens: 'credit' })]
  const acquisition = [ligne('c', { ligne_bancaire_id: null, compte: '218300' })]
  it('drapeau levé, une ligne au compte de la dette qui cite un mouvement : dit', () => {
    expect(phraseDuPaiementRetireAvecLeBienRepris([...acquisition, ...paiement], '404000', true)).toBe(
      "L'écriture du paiement de sa dette reprise, écrite depuis la fiche du mouvement, part aussi : elle s'y réécrit (Banque), et la "
      + 'validation la retient tant qu’elle manque. ')
  })
  it('rien sans elle, ni drapeau baissé, ni pour une ligne au compte qui ne cite aucun mouvement', () => {
    expect(phraseDuPaiementRetireAvecLeBienRepris(acquisition, '404000', true)).toBe('')
    expect(phraseDuPaiementRetireAvecLeBienRepris([...acquisition, ...paiement], '404000', false)).toBe('')
    expect(phraseDuPaiementRetireAvecLeBienRepris([ligne('d', { ligne_bancaire_id: null })], '404000', true)).toBe('')
  })
})

describe('les refus du paiement de la dette reprise, redits avant le clic et confrontés à la préparée n° 131', () => {
  // Chaque refus de la fonction, dans son ordre ; l'accès et l'écriture validée ne se redisent pas (l'écran ne les propose pas), ni
  // les deux qui jugent l'écriture composée (`ecritureDuPaiementDeLaDetteReprise` est celle que la base attend) ni l'équilibre.
  const CAS: [string, EntreeDuPaiement][] = [
    ["Ce mouvement n'est pas rapproché d'une pièce : il ne paie aucune dette reprise.", avec({}, { statut: 'non_rapprochee', piece_id: null })],
    ["Un mouvement de zéro euro n'a rien à écrire.", avec({}, { montant: 0.001 })],
    ["Ce dossier n'a pas de balance reprise : aucune dette d'avant son ouverture ne se paie ici.", avec({ ouverture: null })],
    ["La pièce de ce mouvement n'est la facture d'aucun bien acquis avant l'ouverture du dossier : son paiement s'écrit avec elle, par la génération des écritures.", avec({ piecesReprises: new Set() })],
    ["Ce mouvement précède l'ouverture du dossier : la balance reprise porte déjà son paiement.", avec({}, { date: '2024-12-31' })],
    ["La balance reprise ne porte aucune dette au compte des fournisseurs d'immobilisations du plan (404000) : ce paiement ne s'écrit pas ici.", avec({ repriseCentimes: 0 })],
    ["Ce paiement dépasserait la dette reprise au compte 404000 : 1200,00 € repris, dont 600,00 € déjà payés depuis l'ouverture.", avec({ payeCentimes: 60000 })],
    ["Ce remboursement dépasserait ce qui a été payé de la dette reprise au compte 404000 depuis l'ouverture (100,00 €).", avec({ payeCentimes: 10000 }, { montant: 200 })],
  ]
  const ECARTES = new Set([
    'Accès refusé à ce mouvement.', "L'écriture de ce mouvement est validée : elle ne se remplace plus.",
    "L'écriture proposée est incomplète.", "L'écriture proposée ne correspond pas à ce mouvement et à sa dette reprise.",
    'Écriture déséquilibrée : % au débit, % au crédit.',
  ])
  const gabarit = (m: string) => new RegExp(`^${m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.+?')}$`)

  it('chaque refus de la fonction a son cas, dans son ordre, à ses mots ; un écart est nommé', () => {
    const lus = messagesSql(FONCTION).map((m) => m.replace(/''/g, "'"))
    expect(lus.length).toBe(CAS.length + ECARTES.size)
    const dits = lus.filter((m) => !ECARTES.has(m))
    expect(dits).toHaveLength(CAS.length)
    CAS.forEach(([attendu, entree], i) => {
      expect(refusDuPaiementDeLaDetteReprise(entree), attendu).toBe(attendu)
      expect(attendu, dits[i]).toMatch(gabarit(dits[i]))
    })
  })

  it('l’écriture juste passe ; le paiement qui solde la dette juste, aussi ; un remboursement d’un paiement, aussi', () => {
    expect(refusDuPaiementDeLaDetteReprise(ENTREE)).toBeNull()
    expect(refusDuPaiementDeLaDetteReprise(avec({ payeCentimes: 60000 }, { montant: -600 }))).toBeNull()
    expect(refusDuPaiementDeLaDetteReprise(avec({ payeCentimes: 60000 }, { montant: 200 }))).toBeNull()
  })

  it('à l’écran, les montants au format de l’application', () => {
    expect(refusDuPaiementALEcran(avec({ payeCentimes: 60000 }))).toBe(
      `Ce paiement dépasserait la dette reprise au compte 404000 : ${formatMoney(1200)} repris, dont ${formatMoney(600)} déjà payés depuis l'ouverture.`)
    expect(refusDuPaiementALEcran(ENTREE)).toBeNull()
  })

  it('le drapeau ne se lève qu’avec la 131 rangée dans l’export', () => {
    expect(PAIEMENT_DE_LA_DETTE_REPRISE_PREVU).toBe(migrationRangee('paiement_de_la_dette_reprise'))
  })
})

describe('le geste de la fiche d’un mouvement', () => {
  const MOUVEMENT: Pick<LigneBancaire, 'id' | 'statut' | 'piece_id' | 'montant' | 'date' | 'libelle' | 'libelle_brut'> = {
    id: 'l9', statut: 'rapprochee', piece_id: 'p9', montant: -1200, date: '2025-01-20', libelle: 'PRLV MOBILIER SA', libelle_brut: null,
  }
  const LUE = {
    etat: 'lue' as const, ouverture: '2025-01-01',
    aNouveaux: [{ compte: '404000', sens: 'credit' as const, montant: 1200 }],
    immobilisations: [{ piece_id: 'p9', date_acquisition: '2024-12-15' }],
    lignes: [] as EcritureBrouillon[],
  }
  const geste = (o: { lecture?: Parameters<typeof gesteDuPaiementDeLaDetteReprise>[0]['lecture']; m?: Partial<typeof MOUVEMENT>; banque?: string | null } = {}) =>
    gesteDuPaiementDeLaDetteReprise({ lecture: o.lecture ?? LUE, mouvement: { ...MOUVEMENT, ...o.m }, dette: '404000', banque: o.banque === undefined ? '512000' : o.banque })

  it('rien drapeau baissé, avant le retour de la lecture, ni pour un mouvement qui ne paie pas la facture d’un bien repris', () => {
    expect(geste({ lecture: { etat: 'sans_objet' } })).toBeNull()
    expect(geste({ lecture: { etat: 'en_cours' } })).toBeNull()
    expect(geste({ m: { statut: 'non_rapprochee', piece_id: null } })).toBeNull()
    expect(geste({ m: { piece_id: 'p1' } })).toBeNull()
    expect(geste({ m: { date: '2024-12-31' } })).toBeNull()
    expect(geste({ lecture: { ...LUE, ouverture: null } })).toBeNull()
  })
  it('lue en partie : dit, rien d’offert ; la banque du mouvement inconnue, de même', () => {
    expect(geste({ lecture: { etat: 'illisible', motif: 'registre : 500 lus sur 600' } })).toEqual({ etat: 'illisible', motif: 'registre : 500 lus sur 600' })
    expect(geste({ banque: null })?.etat).toBe('illisible')
  })
  it('la reprise sans dette au compte du rôle : dit, le compte nommé, rien d’offert', () => {
    expect(geste({ lecture: { ...LUE, aNouveaux: [{ compte: '401000', sens: 'credit', montant: 1200 }] } })).toEqual({ etat: 'sans_dette', dette: '404000' })
  })
  it('offert : l’écriture que la base attend, sous le libellé de la banque d’un débit ; écrite, elle se dit écrite', () => {
    const g = geste()
    expect(g).toMatchObject({ etat: 'offert', repriseCentimes: 120000, payeCentimes: 0, ecrite: 'a_ecrire', refus: null })
    if (g?.etat !== 'offert') throw new Error('offert attendu')
    expect(g.ecriture.map((l) => [l.compte, l.sens, l.montant])).toEqual([['512000', 'credit', 1200], ['404000', 'debit', 1200]])
    expect(new Set(g.ecriture.map((l) => l.libelle)).size).toBe(1)
    const ecrites = [ligne('a', {}), ligne('b', { compte: '512000', sens: 'credit' })]
    expect(geste({ lecture: { ...LUE, lignes: ecrites } })).toMatchObject({ ecrite: 'ecrit' })
  })
  it('le refus que la base opposerait, dit avant le clic, aux montants de l’écran', () => {
    const deja = [ligne('a', { ligne_bancaire_id: 'l1', montant: 600 }), ligne('b', { ligne_bancaire_id: 'l1', compte: '512000', sens: 'credit', montant: 600 })]
    const g = geste({ lecture: { ...LUE, lignes: deja } })
    expect(g).toMatchObject({ etat: 'offert', payeCentimes: 60000 })
    expect(g?.etat === 'offert' ? g.refus : null).toBe(
      `Ce paiement dépasserait la dette reprise au compte 404000 : ${formatMoney(1200)} repris, dont ${formatMoney(600)} déjà payés depuis l'ouverture.`)
  })
})

describe('le paiement de la dette reprise dans le FEC (derrière le drapeau)', () => {
  it('une opération de bilan, son règlement gardé', () => {
    const champs: ChampsBnc = { dateRglt: '2025-01-20', modeRglt: 'Banque', nature: 'Dépense', natOp: new Map([['a', 'Dépense']]), idClient: '' }
    const lignes: LigneACaracteriser[] = [{ id: 'a', compte: '404000', libelle: 'Mobilier', poste: { de: 'categorie', categorie: null } }, { id: 'b', compte: '512000', libelle: 'Mobilier', poste: { de: 'categorie', categorie: null } }]
    const lu = champsDuPaiementDUneDetteReprise(champs, lignes)
    expect([lu.dateRglt, lu.modeRglt, lu.nature, lu.idClient]).toEqual(['2025-01-20', 'Banque', 'Opération de bilan', ''])
    expect([...lu.natOp.values()]).toEqual(['Opération de bilan', 'Opération de bilan'])
  })
})

// Filet du 01/01/2027 (filet-sorties-validation#2 à #4) : les bornes que la n° 131 tient (20261226131000), redites par le module —
// le jour de l'ouverture est DANS la période du paiement (`v_ligne.date < v_ouverture` refuse la veille seule), le 31 décembre est
// DANS l'exercice que le filet rejuge (`y.date <= v_fin`), et une reprise débitrice au compte ne porte aucune dette
// (`greatest(v_reprise, 0)`).
describe('Filet du 01/01/2027 — les bornes de la dette reprise, comme la n° 131', () => {
  const REPRISE = [{ compte: '404000', sens: 'credit' as const, montant: 1200 }]
  const juge = (ecritures: EcritureBrouillon[], o: Partial<Parameters<typeof paiementsHorsDeLaDetteReprise>[0]> = {}) =>
    paiementsHorsDeLaDetteReprise({ ecritures, aNouveaux: REPRISE, piecesReprises: new Set(['p9']), dette: '404000',
      ouverture: '2025-01-01', fin: '2025-12-31', ...o })
  const paye = (id: string, montant: number, o: Partial<EcritureBrouillon> = {}) => ligne(id, { ligne_bancaire_id: `m${id}`, montant, ...o })
  const MOUVEMENT: Pick<LigneBancaire, 'id' | 'statut' | 'piece_id' | 'montant' | 'date' | 'libelle' | 'libelle_brut'> = {
    id: 'l9', statut: 'rapprochee', piece_id: 'p9', montant: -1200, date: '2025-01-01', libelle: 'PRLV MOBILIER SA', libelle_brut: null,
  }
  const LUE = {
    etat: 'lue' as const, ouverture: '2025-01-01',
    aNouveaux: REPRISE,
    immobilisations: [{ piece_id: 'p9', date_acquisition: '2024-12-15' }],
    lignes: [] as EcritureBrouillon[],
  }

  it('un prélèvement daté du jour de l’ouverture reçoit le geste, à écrire, sans refus ; la veille, rien', () => {
    const g = gesteDuPaiementDeLaDetteReprise({ lecture: LUE, mouvement: MOUVEMENT, dette: '404000', banque: '512000' })
    expect(g).toMatchObject({ etat: 'offert', repriseCentimes: 120000, payeCentimes: 0, ecrite: 'a_ecrire', refus: null })
    if (g?.etat !== 'offert') throw new Error('offert attendu')
    expect(g.ecriture.map((l) => [l.compte, l.sens, l.montant])).toEqual([['512000', 'credit', 1200], ['404000', 'debit', 1200]])
    expect(gesteDuPaiementDeLaDetteReprise({ lecture: LUE, mouvement: { ...MOUVEMENT, date: '2024-12-31' }, dette: '404000', banque: '512000' })).toBeNull()
  })

  it('le refus ne dit pas « précède l’ouverture » d’un mouvement du jour même, que la base écrit', () => {
    expect(refusDuPaiementDeLaDetteReprise(avec({}, { date: '2025-01-01' }))).toBeNull()
    expect(refusDuPaiementDeLaDetteReprise(avec({}, { date: '2024-12-31' }))).toBe(
      "Ce mouvement précède l'ouverture du dossier : la balance reprise porte déjà son paiement.")
  })

  it('un paiement du 31 décembre compte dans la borne : au-delà de la dette, retenu ; un remboursement ce jour-là la ramène dedans', () => {
    // 1 200 € + 600 € = 1 800 € payés pour 1 200 € repris.
    expect(juge([paye('a', 1200), paye('b', 600, { date: '2025-12-31' })])).toEqual({ payeCentimes: 180000, repriseCentimes: 120000 })
    // Le jour de l'ouverture aussi, l'autre borne.
    expect(juge([paye('a', 1200), paye('b', 600, { date: '2025-01-01' })])).toEqual({ payeCentimes: 180000, repriseCentimes: 120000 })
    // 1 500 € payés, 300 € rendus le 31 décembre : 1 200 €, dans la dette.
    expect(juge([paye('a', 1500), paye('b', 300, { sens: 'credit', date: '2025-12-31' })])).toBeNull()
  })

  it('une reprise débitrice au compte (une avance, 50 €) : aucun paiement, rien ; un paiement de 10 €, hors de la dette', () => {
    const DEBITRICE = [{ compte: '404000', sens: 'debit' as const, montant: 50 }]
    expect(juge([], { aNouveaux: DEBITRICE })).toBeNull()
    expect(juge([paye('a', 10)], { aNouveaux: DEBITRICE })).toEqual({ payeCentimes: 1000, repriseCentimes: -5000 })
  })
})
