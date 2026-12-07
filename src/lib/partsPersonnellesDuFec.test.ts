import { describe, expect, it, vi } from 'vitest'
import { NON_VALIDEE } from '../test/ecritures'
import { pieceDeVente } from '../test/dossierBascule'
import { SANS_ECRITURE_DE_VENTE, SANS_VENTE_FACTUREE } from '../test/ventesFacturees'
import { colonnes } from '../test/fecDgfip'
import { banquesDuDossier } from './banqueDuMouvement'
import type { ChoixChampsBnc } from './champsBncDuFec'
import { refusDesChampsBnc, type LigneAJuger } from './champsBncFiges'
import { OPERATIONS_DE_CAISSE_ABSENTES } from './controlesDeLaCaisse'
import { lignesPourPiece, type CibleComptable, type LigneAGenerer } from './ecritures'
import type { ModeleComptable } from './engagement'
import { formaterFec, numeroterFec, type ChampsBncDuFec, type NumerotationFec } from './fec'
import { refusDeLaNoteRembourseeAvecSaPart } from './noteDeFraisEnTresorerie'
import { PARTS_PERSONNELLES_ABSENTES, partsPersonnellesSelon, type PartsPersonnelles } from './partsPersonnellesDesMoteurs'
import { citationDeLaPartPersonnelle, genererPisteAuditCsv, pisteAudit, type RegistreAudit } from './pisteAudit'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { paiementsDesPieces, type PaiementsDesPieces, type PartPayeeParLaCaisse } from './rattachement'
import type { Categorie, EcritureBrouillon, LigneBancaire, Piece } from './types'
import { defautsDeNumerotation, demandeDeValidation } from './validationExercice'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT, modeleDeTest } from '../test/modeles'

// LA PART PERSONNELLE D'UNE PIÈCE DANS LE FEC ET LA PISTE D'AUDIT (conception 64, § 8, point 3). La génération écrit la part au
// compte de l'exploitant du plan, dans l'écriture de la pièce ; le FEC d'un BNC en trésorerie (le drapeau `CHAMPS_BNC_EXPORTES`
// joué levé par un accesseur) range cette ligne avec son écriture, sous la nature de l'écriture, sans poste de la 2035
// (PARTNDE3-Q2 (A)) — ce que `valider_exercice` accepte (`refusDesChampsBnc`, son jugement redit) —, et, une date réglée par deux
// moyens, dans l'écriture de son règlement, dans l'ordre de la génération (charge, part, TVA), sans ligne numérotée deux fois. La
// piste cite la part sur les lignes de sa pièce. Sans part, ou les parts absentes : le FEC et la piste d'hier. Données FICTIVES.

const generation = vi.hoisted(() => ({ choix: null as ChoixChampsBnc | null }))
vi.mock('./champsBncExportes', async (original) => {
  const vrai = await original<typeof import('./champsBncExportes')>()
  return { ...vrai, get CHAMPS_BNC_EXPORTES() { return generation.choix } }
})

const D = 'd-parts-fec'
const VIDES: ChoixChampsBnc = { sansReglement: 'vides' }
const TRESORERIE: ModeleComptable = { mode: 'tresorerie', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
const REPAS_CAT: Categorie = { id: 'c-repas', dossier_id: D, code: 'c-repas', libelle: 'Repas fictifs', ordre: 1, compte_comptable: '625700', poste_2035: 'Frais de réception, de représentation' }
const CATEGORIES = [REPAS_CAT]
const CIBLE: CibleComptable = { compte: '625700', immobilisation: false }

// Le repas du BOFiP (BOI-BNC-BASE-40-60-60, § 170) : 25 € en 2026, 15,90 € déductibles, 9,10 € personnels.
const piece = (o: Partial<Piece> & Pick<Piece, 'id'>): Piece => pieceDeVente({
  dossier_id: D, type_piece: 'achat', tiers: 'Restaurant fictif', nom_fichier: `${o.id}.pdf`, date_piece: '2026-03-10',
  montant_ht: null, montant_tva: null, montant_ttc: 25, categorie_id: 'c-repas', created_at: '2026-03-10T09:00:00Z',
  part_personnelle_raison: 'repas', part_personnelle_centimes: 910, repas_nombre: 1, repas_valeur_domicile_centimes: 550,
  repas_limite_centimes: 2140, ...o,
})
const mouvement = (o: Partial<LigneBancaire> & Pick<LigneBancaire, 'id' | 'date' | 'montant'>): LigneBancaire => ({
  dossier_id: D, compte_bancaire_id: 'cb-essai', libelle: 'CB FICTIVE', libelle_brut: null, source_fichier: null, statut: 'rapprochee', piece_id: null,
  cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false, emprunt_id: null, emprunt_echeance: null,
  emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null,
  id_externe: null, created_at: `${o.date}T08:00:00Z`, encaissements_de_factures: false, ...o,
})
const enBrouillon = (prefixe: string, lignes: readonly LigneAGenerer[]): EcritureBrouillon[] => lignes.map((l, i) => ({
  ...NON_VALIDEE, id: `${prefixe}-${String(i).padStart(2, '0')}`, dossier_id: l.dossier_id, piece_id: l.piece_id, date: l.date, libelle: l.libelle,
  sens: l.sens, statut: 'proposee', compte: l.compte, montant: l.montant, created_at: `${l.date}T12:00:00Z`,
  ligne_bancaire_id: l.ligne_bancaire_id ?? null, operation_caisse_id: l.operation_caisse_id ?? null, immobilisation_id: null, vehicule_id: null,
  declaration_tva_id: null, cotisation_id: null, encaissement_id: null, facture_id: null,
}))
function avecLeDrapeau<T>(choix: ChoixChampsBnc | null, f: () => T): T {
  const avant = generation.choix
  generation.choix = choix
  try { return f() } finally { generation.choix = avant }
}
const lues = (pieces: readonly Piece[]): PartsPersonnelles => partsPersonnellesSelon(pieces, true)!
// Ce que « Générer » écrit, le drapeau du FEC dans l'état demandé, tel que le brouillon le rend.
const genere = (choix: ChoixChampsBnc | null, p: Piece, paiements: PaiementsDesPieces, parts: PartsPersonnelles, assujetti = false, cible = CIBLE) =>
  avecLeDrapeau(choix, () => enBrouillon(`${p.id}-${choix === null ? 'hier' : 'leve'}`,
    lignesPourPiece(D, p, cible, assujetti, paiements.get(p.id) ?? [], TRESORERIE, banquesDuDossier({ etat: 'sans_objet' }, TRESORERIE.plan), parts)))
const exportes = (paiements: PaiementsDesPieces): ChampsBncDuFec => ({
  etat: 'exportes', entrees: {
    choix: VIDES, paiements, registre: [], factures: [], cotisations: [], ventilations: [], acquisitions: new Map(), plan: PLAN_PAR_DEFAUT,
  },
})
const numeroter = (brouillon: readonly EcritureBrouillon[], pieces: readonly Piece[], champs: ChampsBncDuFec, mouvements: LigneBancaire[]) =>
  numeroterFec(brouillon, pieces, CATEGORIES, [], modeleDeTest('tresorerie'), mouvements, SANS_ECRITURE_DE_VENTE, OPERATIONS_DE_CAISSE_ABSENTES, champs)
function aJuger(n: NumerotationFec): LigneAJuger[] {
  return demandeDeValidation(n, null).p_lignes.map((l, i) => {
    if (!('nature_operation' in l)) throw new Error('une ligne sans les cinq clés')
    return {
      journal: l.journal, numero: l.numero, compte: n.lignes[i].ecriture.compte, date_reglement: l.date_reglement,
      mode_reglement: l.mode_reglement, nature_operation: l.nature_operation, poste_rattache: l.poste_rattache,
      identification_client: l.identification_client,
    }
  })
}
const soldeParEcriture = (n: NumerotationFec) => {
  const soldes = new Map<string, number>()
  for (const l of n.lignes) {
    const cle = `${l.journal}${l.numero}`
    soldes.set(cle, (soldes.get(cle) ?? 0) + (l.ecriture.sens === 'debit' ? 1 : -1) * Math.round(l.ecriture.montant * 100))
  }
  return Object.fromEntries(soldes)
}

const REPAS = piece({ id: 'p-repas' })
const CB = mouvement({ id: 'm-repas', date: '2026-03-12', montant: -25, piece_id: 'p-repas' })
const PAYE_PAR_LA_BANQUE = paiementsDesPieces([CB], [], [], [])

describe('le FEC d’un BNC en trésorerie : la ligne de la part personnelle', () => {
  it('le repas payé par la banque : la ligne au 108 dans l’écriture de la pièce, sous sa nature, sans poste ; la base n’a rien à refuser', () => {
    const brouillon = genere(VIDES, REPAS, PAYE_PAR_LA_BANQUE, lues([REPAS]))
    const n = numeroter(brouillon, [REPAS], exportes(PAYE_PAR_LA_BANQUE), [CB])
    expect(n.lignes.map((l) => [`${l.journal}${l.numero}`, l.ecriture.compte, l.ecriture.sens, l.ecriture.montant, l.champsBnc?.modeRglt, l.champsBnc?.natOp]))
      .toEqual([
        ['AC1', '108000', 'debit', 9.1, 'Banque', 'Dépense'],
        ['AC1', '625700', 'debit', 15.9, 'Banque', 'Dépense — Frais de réception, de représentation et de congrès'],
        ['AC1', '512000', 'credit', 25, 'Banque', 'Dépense'],
      ])
    const lignes = aJuger(n)
    expect(lignes.map((l) => [l.compte, l.nature_operation, l.poste_rattache])).toEqual([
      ['108000', 'Dépense', null], ['625700', 'Dépense', 'Frais de réception, de représentation et de congrès'], ['512000', 'Dépense', null],
    ])
    expect(refusDesChampsBnc(lignes, [], '2026-12-04')).toBeNull()
    expect(defautsDeNumerotation(n)).toEqual([])
    // Le fichier : la ligne au compte de l'exploitant, sous la pièce du repas, NatOp « Dépense ».
    const fichier = colonnes(formaterFec(n, new Map(), 'tresorerie'))
    const entete = fichier[0]
    const ligne108 = fichier.slice(1).find((c) => c[entete.indexOf('CompteNum')] === '108000')!
    expect([ligne108[entete.indexOf('PieceRef')], ligne108[entete.indexOf('NatOp')], ligne108[entete.indexOf('Debit')]])
      .toEqual([n.lignes[0].pieceRef, 'Dépense', '9,10'])
  })

  // 25 € payés le 12/03/2026, 12,50 € par la carte et 12,50 € en espèces, 9,09 € personnels : chaque moitié de la charge (7,955 €)
  // et de la part (4,545 €) s'arrondit vers le haut ; la ligne qui vient en dernier prend le reste du règlement. Rangée dans un
  // autre ordre que celui de la génération, la part du premier règlement ne tombe plus sur ses centimes (4,54 au lieu de 4,55).
  const MIXTE = piece({ id: 'p-mixte', part_personnelle_raison: 'usage_mixte', part_personnelle_centimes: 909, repas_nombre: null,
    repas_valeur_domicile_centimes: null, repas_limite_centimes: null, usage_pro_numerateur: 6364, usage_pro_denominateur: 10000 })
  const MOITIE_CB = mouvement({ id: 'm-mixte', date: '2026-03-12', montant: -12.5, piece_id: 'p-mixte' })
  const MOITIE_ESPECES: PartPayeeParLaCaisse = { operation_caisse_id: 'op-mixte', piece_id: 'p-mixte', date: '2026-03-12', montant: -12.5 }
  const DEUX_MOYENS = paiementsDesPieces([MOITIE_CB], [], [], [MOITIE_ESPECES])

  it('payée le même jour par la banque et la caisse : chaque ligne rangée une fois, dans l’écriture de son règlement, chacune équilibrée', () => {
    const brouillon = genere(VIDES, MIXTE, DEUX_MOYENS, lues([MIXTE]))
    expect(brouillon.map((l) => [l.compte, l.montant, l.ligne_bancaire_id ?? l.operation_caisse_id ?? ''])).toEqual([
      ['625700', 7.96, ''], ['108000', 4.54, ''], ['625700', 7.95, ''], ['108000', 4.55, ''], ['512000', 12.5, 'm-mixte'], ['530000', 12.5, 'op-mixte'],
    ])
    const n = numeroter(brouillon, [MIXTE], exportes(DEUX_MOYENS), [MOITIE_CB])
    // Rangée, jamais scindée : chaque ligne du brouillon une fois, sous son identifiant.
    expect(n.lignes.map((l) => l.ecriture.id).sort()).toEqual(brouillon.map((l) => l.id).sort())
    expect(n.lignes.map((l) => [`${l.journal}${l.numero}`, l.ecriture.compte, l.ecriture.montant, l.champsBnc?.modeRglt])).toEqual([
      ['AC1', '108000', 4.54, 'Banque'], ['AC1', '625700', 7.96, 'Banque'], ['AC1', '512000', 12.5, 'Banque'],
      ['AC2', '108000', 4.55, 'Espèces'], ['AC2', '625700', 7.95, 'Espèces'], ['AC2', '530000', 12.5, 'Espèces'],
    ])
    expect(soldeParEcriture(n)).toEqual({ AC1: 0, AC2: 0 })
    expect(defautsDeNumerotation(n)).toEqual([])
    expect(refusDesChampsBnc(aJuger(n), [], '2026-12-04')).toBeNull()
  })

  it('un assujetti payé par deux moyens : la charge, la part, puis la TVA, qui prend le reste de chaque règlement', () => {
    const p = piece({ id: 'p-tva', montant_ht: 100, montant_tva: 20, montant_ttc: 120, part_personnelle_raison: 'usage_mixte',
      part_personnelle_centimes: 3001, repas_nombre: null, repas_valeur_domicile_centimes: null, repas_limite_centimes: null,
      usage_pro_numerateur: 7499, usage_pro_denominateur: 10000 })
    const cb = mouvement({ id: 'm-tva', date: '2026-03-12', montant: -70, piece_id: 'p-tva' })
    const paiements = paiementsDesPieces([cb], [], [], [{ operation_caisse_id: 'op-tva', piece_id: 'p-tva', date: '2026-03-12', montant: -50 }])
    const brouillon = genere(VIDES, p, paiements, lues([p]), true)
    const n = numeroter(brouillon, [p], exportes(paiements), [cb])
    expect(n.lignes.map((l) => l.ecriture.id).sort()).toEqual(brouillon.map((l) => l.id).sort())
    expect(soldeParEcriture(n)).toEqual({ AC1: 0, AC2: 0 })
    expect(defautsDeNumerotation(n)).toEqual([])
    expect(refusDesChampsBnc(aJuger(n), [], '2026-12-04')).toBeNull()
  })

  it('la note de frais de l’exploitant : sa ligne nette au 108 sous « Compte personnel », sans poste', () => {
    const note = piece({ id: 'p-note', type_piece: 'note_frais' })
    const aucun = paiementsDesPieces([], [], [], [])
    const n = numeroter(genere(VIDES, note, aucun, lues([note])), [note], exportes(aucun), [])
    expect(n.lignes.map((l) => [l.ecriture.compte, l.ecriture.sens, l.ecriture.montant, l.champsBnc?.modeRglt, l.champsBnc?.natOp])).toEqual([
      ['625700', 'debit', 15.9, 'Compte personnel', 'Dépense — Frais de réception, de représentation et de congrès'],
      ['108000', 'credit', 15.9, 'Compte personnel', 'Dépense'],
    ])
    expect(refusDesChampsBnc(aJuger(n), [], '2026-12-04')).toBeNull()
  })

  it('sans part, ou les parts absentes : le fichier d’hier, à l’octet, drapeau du FEC levé comme baissé', () => {
    const sansPart = piece({ id: 'p-sans', part_personnelle_raison: null, part_personnelle_centimes: null, repas_nombre: null,
      repas_valeur_domicile_centimes: null, repas_limite_centimes: null })
    const cb = mouvement({ id: 'm-sans', date: '2026-03-12', montant: -12.5, piece_id: 'p-sans' })
    const paiements = paiementsDesPieces([cb], [], [], [{ operation_caisse_id: 'op-sans', piece_id: 'p-sans', date: '2026-03-12', montant: -12.5 }])
    for (const choix of [null, VIDES]) {
      const champs = choix === null ? { etat: 'non_exportes' as const } : exportes(paiements)
      const hier = formaterFec(numeroter(genere(choix, sansPart, paiements, PARTS_PERSONNELLES_ABSENTES), [sansPart], champs, [cb]), new Map(), 'tresorerie')
      const lu = formaterFec(numeroter(genere(choix, sansPart, paiements, lues([sansPart, MIXTE])), [sansPart], champs, [cb]), new Map(), 'tresorerie')
      expect(lu).toBe(hier)
      // Une pièce qui porte la colonne, les parts absentes (le drapeau de la part baissé) : l'écriture et le fichier d'hier.
      const absentes = formaterFec(numeroter(genere(choix, { ...MIXTE, id: 'p-sans' }, paiements, PARTS_PERSONNELLES_ABSENTES), [sansPart], champs, [cb]), new Map(), 'tresorerie')
      expect(absentes).toBe(hier)
    }
  })
})

// LE CAS DE PARTNDF-Q1 : une note de frais de l'exploitant qui porte une part, remboursée par la banque LE JOUR de sa date — un
// rapprochement d'avant NDF-Q1, que la base refuse aujourd'hui et que la Vue d'ensemble dit déjà (`notes-de-frais-rapprochees`).
// Composée, l'écriture réunit les lignes de la date au compte de l'exploitant en une seule (PARTNDE3-Q3), que le FEC range tout
// entière à la poche de l'exploitant : les deux écritures de la date ne s'équilibrent plus. D'où la réponse (A) du cabinet du
// 07/12/2026 : la génération retient la pièce et le dit (`refusDeLaNoteRembourseeAvecSaPart`, partsPersonnellesDesEcritures.test.ts) ;
// ce test garde la raison de la retenue, et que rien ne serait silencieux (`defautsDeNumerotation`, « desequilibre »).
describe('la note de frais remboursée le jour même par la banque, avec une part (PARTNDF-Q1 (A) : retenue)', () => {
  it('composée, le FEC ne la rangerait pas en écritures équilibrées : la génération la retient', () => {
    const note = piece({ id: 'p-n2', type_piece: 'note_frais', montant_ttc: 80, part_personnelle_centimes: 2000 })
    const cb = mouvement({ id: 'm-n2', date: '2026-03-10', montant: -30, piece_id: 'p-n2' })
    const paiements = paiementsDesPieces([cb], [], [], [])
    const n = numeroter(genere(VIDES, note, paiements, lues([note])), [note], exportes(paiements), [cb])
    expect(soldeParEcriture(n)).toEqual({ AC1: -750, AC2: 750 })
    expect(defautsDeNumerotation(n).map((d) => d.type)).toEqual(['desequilibre', 'desequilibre'])
    expect(refusDeLaNoteRembourseeAvecSaPart(note, paiements.get('p-n2') ?? [], lues([note]), false, 'tresorerie')).toMatch(/annulez le rapprochement/)
  })
})

describe('la piste d’audit cite la part personnelle', () => {
  const registre: RegistreAudit = {
    ouverture: null, immobilisations: [], factures: [], vehicules: [], ventes: SANS_VENTE_FACTUREE, caisse: OPERATIONS_DE_CAISSE_ABSENTES,
    plan: PLAN_PAR_DEFAUT, banques: banquesDuDossier({ etat: 'sans_objet' }, PLAN_PAR_DEFAUT),
  }
  const brouillon = genere(VIDES, REPAS, PAYE_PAR_LA_BANQUE, lues([REPAS]))

  it('sur chaque ligne de sa pièce : le motif, la trace, le montant ; aucun texte saisi', () => {
    const piste = pisteAudit(brouillon, [REPAS], [CB], [], registre, lues([REPAS]))
    const citation = 'Repas (1 repas, valeur du repas au domicile 5,50 €, limite du repas normal 21,40 €, par repas) : '
      + 'part personnelle 9,10 € sur 25,00 €, au compte de l’exploitant, hors de la 2035'
    expect(piste.map((l) => [l.compte, l.partPersonnelle])).toEqual([['108000', citation], ['512000', citation], ['625700', citation]])
    const csv = genererPisteAuditCsv(piste).replace(/^﻿/, '').split('\r\n')
    expect(csv[0].split(';').at(-1)).toBe('Part personnelle')
    expect(csv[1].split(';')).toHaveLength(15)
    expect(csv[1].endsWith(`;${citation}`)).toBe(true)
  })

  it('l’usage mixte dit sa fraction ; un motif que la lecture ne rend pas se dit « non lu »', () => {
    expect(citationDeLaPartPersonnelle({ ...REPAS, part_personnelle_raison: 'usage_mixte', usage_pro_numerateur: 70, usage_pro_denominateur: 100 }, lues([REPAS])))
      .toBe('Usage mixte (part professionnelle 70/100) : part personnelle 9,10 € sur 25,00 €, au compte de l’exploitant, hors de la 2035')
    expect(citationDeLaPartPersonnelle({ ...REPAS, part_personnelle_raison: undefined }, lues([REPAS])))
      .toBe('Motif non lu : part personnelle 9,10 € sur 25,00 €, au compte de l’exploitant, hors de la 2035')
    expect(citationDeLaPartPersonnelle(REPAS, PARTS_PERSONNELLES_ABSENTES)).toBeNull()
  })

  it('les parts absentes, ou aucune part : la piste d’hier, à l’octet, sans la colonne', () => {
    const hier = genererPisteAuditCsv(pisteAudit(brouillon, [REPAS], [CB], [], registre, PARTS_PERSONNELLES_ABSENTES))
    expect(hier.replace(/^﻿/, '').split('\r\n')[0].split(';')).toHaveLength(14)
    const sansPart = { ...REPAS, part_personnelle_centimes: null }
    expect(genererPisteAuditCsv(pisteAudit(brouillon, [REPAS], [CB], [], registre, lues([sansPart])))).toBe(hier)
    expect(pisteAudit(brouillon, [REPAS], [CB], [], registre, PARTS_PERSONNELLES_ABSENTES).some((l) => 'partPersonnelle' in l)).toBe(false)
  })
})
