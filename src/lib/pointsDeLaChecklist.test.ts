import { PARTS_DES_BIENS_DES_CONTROLES_ABSENTES } from './partProfessionnelleDesBiensDesMoteurs'
import { CONDITIONS_DES_SORTIES_SANS_OBJET } from './sortiesDeLaValidation'
import { SORTIES_ABSENTES } from './sortieDImmobilisation'
import { VEHICULES_AU_REEL_DES_CONTROLES_ABSENTS } from './vehiculesAuReelDesMoteurs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { MESSAGE_PIECES_SANS_EMPREINTE } from './empreinteDeDepot'
import { formeDuGroupe } from './pluriel'
import {
  NATURES_ABSENTES, NATURES_ET_SEUILS_PROPRES_PREVUS, RESERVE_DES_RECETTES_SANS_CATEGORIE, type FranchiseParNatureLue,
  type NaturesDeLaFranchise, type RecettesDeLaFranchise,
} from './franchiseParNature'
import type { SourcesDuChiffreDAffaires } from './hausseDuChiffreDAffaires'
import { NATURE_TAXABLE_PREVUE, RESERVE_DES_RECETTES_TAXABLES } from './franchiseDesRecettesTaxables'
import { chiffresDeLaFranchise } from './soinsRemboursesDeLaFranchise'
import { SANS_FACTURE_SOURCE, SANS_VIREMENT_MIXTE, ventesFactureesVides } from '../test/ventesFacturees'
import {
  piecesPasEncoreAttendues, pointsDeLaChecklist, pointsDuParametrageDUnDossierNeuf, pointsSousLesModules, type ContexteDeLaChecklist, type DonneesDeLaChecklist,
} from './pointsDeLaChecklist'
import { compteBancaireDEssai } from '../test/compteBancaireDEssai'
import type {
  ANouveau, Categorie, ControleReleveBancaire, CotisationDeclaree, DeclarationTva, EcritureBrouillon, Immobilisation, InformationsDossier, LigneBancaire, NatureImmobilisation, OperationCaisse,
  Piece, SoldeReporte,
} from './types'
import { ecritureDeLOperation } from './caisse'
import type { CaisseLue } from './recettesDeCaisse'
import type { LectureDesVentesDuReleve } from './mouvementsDesVentes'
import { COMPTE_BANQUE } from './comptes'
import { formatMoney } from './format'
import { A_NOUVEAU_NON_VALIDE, NON_VALIDEE } from '../test/ecritures'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { CAISSE_PAS_EN_BASE } from './controlesDeLaCaisse'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../test/modeles'
import { LIBELLE_DEJA_PAYEES_SANS_ENCAISSEMENT } from './dejaPayeesSansEncaissement'
import { LIBELLE_DU_POINT_DES_LIBELLES } from './libellesARegenererEnSante'
import { lignesPourPiece } from './ecritures'
import { paiementsDesPieces } from './rattachement'
import { banquesDuDossier } from './banqueDuMouvement'
import { PARTS_PERSONNELLES_ABSENTES } from './partsPersonnellesDesMoteurs'
import { facture as factureCii } from '../test/facturesCii'

// Les points de la Vue d'ensemble, sortis de ChecklistTab (ligne 41, étape R3) : `ChecklistTab.test.tsx` garde ce que
// l'écran en affiche, mot pour mot. Ici, ce que le module seul décide : il ne lit pas l'horloge — le premier jour du mois
// et les mois écoulés viennent de l'appelant —, et il NOMME le justificatif qu'un document attendu coche, sans en faire
// le geste.

// Le drapeau de la migration `paiement_par_la_caisse` (étape C9b), joué par un accesseur : son état d'aujourd'hui par défaut,
// que tous les cas d'avant jouent.
const drapeau = vi.hoisted(() => ({ leve: null as boolean | null }))
vi.mock('./paiementParLaCaisse', async (original) => {
  const module = await original<typeof import('./paiementParLaCaisse')>()
  return { ...module, get PAIEMENT_PAR_LA_CAISSE_EXPORTE() { return drapeau.leve ?? module.PAIEMENT_PAR_LA_CAISSE_EXPORTE } }
})
// Le drapeau des natures de recette (préparée 39, TVA4-Q1 (A)), joué de même : levé avec la migration, baissé pour l'état d'hier.
const drapeauDesNatures = vi.hoisted(() => ({ leve: null as boolean | null }))
vi.mock('./franchiseParNature', async (original) => {
  const module = await original<typeof import('./franchiseParNature')>()
  return { ...module, get NATURES_ET_SEUILS_PROPRES_PREVUS() { return drapeauDesNatures.leve ?? module.NATURES_ET_SEUILS_PROPRES_PREVUS } }
})
// Le drapeau de la nature « taxable » (préparée 43, TVACMP-Q1 (A), en production depuis le 10/12/2026, 310), joué de même : levé
// avec la migration, baissé pour l'état d'hier.
const drapeauTaxable = vi.hoisted(() => ({ leve: null as boolean | null }))
vi.mock('./franchiseDesRecettesTaxables', async (original) => {
  const module = await original<typeof import('./franchiseDesRecettesTaxables')>()
  return { ...module, get NATURE_TAXABLE_PREVUE() { return drapeauTaxable.leve ?? module.NATURE_TAXABLE_PREVUE } }
})
// Le drapeau de la couverture relue (REL-BQ1, la préparée n° 55), joué de même : baissé, comme le vrai, la liste d'hier ; levé, le
// point des relevés qui ne tiennent plus.
const drapeauDeLaCouverture = vi.hoisted(() => ({ leve: null as boolean | null }))
vi.mock('./couvertureRelue', async (original) => {
  const module = await original<typeof import('./couvertureRelue')>()
  return { ...module, get COUVERTURE_RELUE_PREVUE() { return drapeauDeLaCouverture.leve ?? module.COUVERTURE_RELUE_PREVUE } }
})
// Le drapeau du refus des numéros de sécurité sociale (PATIENT-DOC-Q1 (A)), joué de même : baissé, comme le vrai, le point n'est
// pas dans la liste ; levé, la recherche des documents déjà déposés.
const drapeauDesNumeros = vi.hoisted(() => ({ leve: null as boolean | null }))
vi.mock('./numerosDeSecuriteSocialeDrapeau', async (original) => {
  const module = await original<typeof import('./numerosDeSecuriteSocialeDrapeau')>()
  return { get REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE() { return drapeauDesNumeros.leve ?? module.REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE } }
})
const drapeauDuBienOublie = vi.hoisted(() => ({ leve: null as boolean | null }))
vi.mock('./bienReprisApresLaValidationDrapeau', async (original) => {
  const module = await original<typeof import('./bienReprisApresLaValidationDrapeau')>()
  return { get BIEN_REPRIS_APRES_LA_VALIDATION_PREVU() { return drapeauDuBienOublie.leve ?? module.BIEN_REPRIS_APRES_LA_VALIDATION_PREVU } }
})
afterEach(() => { drapeau.leve = null; drapeauDesNatures.leve = null; drapeauTaxable.leve = null; drapeauDeLaCouverture.leve = null; drapeauDesNumeros.leve = null; drapeauDuBienOublie.leve = null })

function donnees(o: Partial<DonneesDeLaChecklist>): DonneesDeLaChecklist {
  return {
      notesDeFrais: { etat: 'sans_objet' as const }, facturesDejaPayees: { etat: 'sans_objet' as const },
      bordereauxDeposes: null, numerosDeSecuriteSociale: null, facturesHorsPlateforme: null, libellesARegenererEnSante: null, franchise: null, fichesHorsDeFrance: null, vehiculesAuReel: VEHICULES_AU_REEL_DES_CONTROLES_ABSENTS, partsDesBiens: PARTS_DES_BIENS_DES_CONTROLES_ABSENTES, ecrituresLibres: ECRITURES_LIBRES_ABSENTES, sorties: SORTIES_ABSENTES, conditionsDesSorties: CONDITIONS_DES_SORTIES_SANS_OBJET,
    piecesValidees: [], piecesAValider: [], cotisations: [], lignes: [], relevesIncoherents: [], controlesReleves: [], comptesBancaires: { etat: 'sans_objet' }, doublonsTexte: [], immobilisations: [],
    natures: [], categories: [], ecritures: [], emprunts: [], ventilations: [], ventilationsPartielles: false, reglements: [],
    reglementsPartiels: false, paiementsPartiels: false, lettragesManuels: [], vehicules: [], declarationsTva: [],
    declarationsPartielles: false, facturesEmises: [], transmissions: [], jumellesPartielles: false, info: null, infoInconnue: null,
    anneesCloturees: [], ouverture: null, ouvertureIncomplete: null, aNouveaux: [], soldesReportes: [], entreesDeLOuvertureIncompletes: null,
    ventesFacturees: null, facturesSources: SANS_FACTURE_SOURCE, caisse: CAISSE_PAS_EN_BASE, entreesDeLaCaisseIncompletes: null, entreesDeLaDas2Incompletes: null, entreesDesRapprochementsIncompletes: null,
    entreesDeLaRepriseDesBiensIncompletes: null, entreesDesCumulsApresLaValidationIncompletes: null, inventaire: { etat: 'sans_objet' }, assuranceMaladie: null, ...o,
  }
}

const CONTEXTE: ContexteDeLaChecklist = {
  assujettiTva: true, periodiciteTva: 'trimestrielle', statutTva: 'redevable', modele: { mode: 'tresorerie', compteNotesDeFrais: '108000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT },
  frontiere: null, anneesValidees: [], aujourdHui: '2026-10-24', anneeCourante: 2026, moisEcoules: 9, premierJourDuMois: '2026-10-01', premiereAnneeTenue: null, offreAssuranceMaladie: { codeNaf: null, moduleOuvert: false },
}

function informations(o: Partial<InformationsDossier>): InformationsDossier {
  return {
    id: 'i1', dossier_id: 'd1', vehicule_type: 'aucun', vehicule_libelle: null, jours_travailles_an: null, tickets_restaurant: false,
    justificatif_tickets_restaurant_recu: false, cheques_vacances: false, justificatif_cheques_vacances_recu: false, notes: null,
    updated_at: '2026-01-01T10:00:00Z', ...o,
  }
}

function ligne(o: Partial<LigneBancaire>): LigneBancaire {
  return {
    id: 'l', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', date: '2026-01-15', libelle: 'MOUVEMENT FICTIF', montant: 10, statut: 'ignoree', piece_id: null,
    cotisation_id: null, categorie_id: null, taux_tva: null, emprunt_id: null, emprunt_echeance: null, emprunt_interets: null,
    emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null,
    prelevement_personnel: false, source_fichier: 'releve.pdf', libelle_brut: 'MOUVEMENT FICTIF', id_externe: null,
    created_at: '2026-01-16T10:00:00Z', encaissements_de_factures: false, ...o,
  }
}

function declaration(o: Partial<DeclarationTva>): DeclarationTva {
  return {
    id: 'dt', dossier_id: 'd1', periode_debut: '2026-01-01', periode_fin: '2026-03-31', tva_declaree: 0, credit_anterieur: 0,
    remboursement_demande: 0, date_declaration: null, notes: null, created_at: '2026-04-10T10:00:00Z', cases: null,
    tva_collectee: null, tva_deductible: null, tva_deductible_immobilisations: null, ...o,
  }
}

describe('pointsDeLaChecklist', () => {
  it('la piste rompue ne compte pas les écritures d’une vente facturée, comme l’onglet Écritures où elle renvoie (VF4c1)', () => {
    const ecriture = (o: Partial<EcritureBrouillon>): EcritureBrouillon => ({
      id: 'e', dossier_id: 'd1', piece_id: null, ligne_bancaire_id: null, date: '2026-03-10', compte: '411000', libelle: 'Vente facturée',
      montant: 120, sens: 'debit', statut: 'proposee', created_at: '2026-03-10T10:00:00Z', immobilisation_id: null, vehicule_id: null,
      declaration_tva_id: null, cotisation_id: null, encaissement_id: null, facture_id: null, valide_le: null, journal_code: null,
      numero_ecriture: null, piece_ref: null, piece_date: null, compte_lib: null, comp_aux_num: null, comp_aux_lib: null,
      date_reglement: null, mode_reglement: null, nature_operation: null, poste_rattache: null, identification_client: null, ...o,
    })
    const ecritures = [
      ecriture({ id: 'v1', facture_id: 'f1' }),
      ecriture({ id: 'v2', compte: '512000', ligne_bancaire_id: 'm1', encaissement_id: 'e1' }),
      ecriture({ id: 'v3', compte: '512000', ligne_bancaire_id: 'm2' }),
      ecriture({ id: 'v4', compte: '511000', sens: 'credit', ligne_bancaire_id: 'm2' }),
    ]
    const lignes = [ligne({ id: 'm1', statut: 'rapprochee', encaissements_de_factures: true }), ligne({ id: 'm2', statut: 'rapprochee', encaissements_de_factures: true })]
    const piste = (d: Partial<DonneesDeLaChecklist>) => pointsDeLaChecklist(donnees(d), CONTEXTE).tousLesPointsATraiter.find((p) => p.id === 'piste-rompue')?.nb
    expect(piste({ ecritures, lignes })).toBe(0)
    // Une ligne sans pièce ni source, et celles d'un mouvement déclassé, restent des ruptures.
    const declasse = [lignes[0], ligne({ id: 'm2', statut: 'non_rapprochee', encaissements_de_factures: false })]
    expect(piste({ ecritures: [...ecritures, ecriture({ id: 'o', compte: '606100' })], lignes: declasse })).toBe(3)
  })

  // La troisième passe de la répétition (repetitionDUneAnnee3.test.ts) : la note de frais de décembre, que l'exploitant se
  // rembourse en janvier — ou jamais —, n'a aucun mouvement dans le relevé de l'année, et L1 lui interdit d'en justifier un.
  it('« montant suspect » ne compte pas une note de frais de l’exploitant en trésorerie ; en engagement, si', () => {
    const note: Piece = {
      id: 'n1', dossier_id: 'd1', uploaded_by: null, source: 'upload', storage_path: 'd1/n1.pdf', nom_fichier: 'n1.pdf', storage_hash: 'h-n1',
      date_piece: '2026-03-20', tiers: 'Fournisseur fictif', montant_ht: 47.3, montant_tva: 0, montant_ttc: 47.3, devise: 'EUR', montant_devise: null,
      taux_change: null, conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'note_frais', statut: 'validee',
      confiance: 'haute', superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null, identite_numero: null,
      identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, part_personnelle_centimes: null, vente_hors_des_factures: false,
      created_at: '2026-03-20T09:00:00Z', updated_at: '2026-03-20T09:00:00Z',
    }
    const lignes = [ligne({ id: 'm1', montant: -812.4 })]
    const suspect = (piece: Piece, mode: 'tresorerie' | 'engagement') => pointsDeLaChecklist(donnees({ piecesValidees: [piece], lignes }),
      { ...CONTEXTE, modele: { ...CONTEXTE.modele, mode } }).tousLesPointsATraiter.find((x) => x.id === 'montant-suspect')?.nb
    expect(suspect(note, 'tresorerie')).toBe(0)
    // La même pièce en achat, et la note en engagement (une dette au dirigeant, réglée par la banque) : comme hier.
    expect(suspect({ ...note, type_piece: 'achat' }, 'tresorerie')).toBe(1)
    expect(suspect(note, 'engagement')).toBe(1)
  })

  it('« rapprochés sans justificatif » ne compte pas un mouvement classé par ses encaissements de factures (VF5a1)', () => {
    const compte = (lignes: LigneBancaire[]) =>
      pointsDeLaChecklist(donnees({ lignes }), CONTEXTE).tousLesPointsATraiter.find((p) => p.id === 'rapproches-sans-objet')?.nb
    const classe = ligne({ id: 'm1', statut: 'rapprochee', montant: 598.5, encaissements_de_factures: true })
    expect(compte([classe])).toBe(0)
    // Sans le drapeau, le même mouvement ne désigne rien : un point en erreur.
    expect(compte([{ ...classe, encaissements_de_factures: false }])).toBe(1)
  })

  // LA PRÉVISIONNELLE QU'AUCUN PRÉLÈVEMENT NE PAIE (étape 2035S2, 2035S-Q4 (A)) : en attention, dans la fenêtre du relevé ;
  // tue sur un relevé lu en partie, où un prélèvement non lu la ferait paraître impayée.
  it('dit en attention la prévisionnelle qu’aucun prélèvement ne paie dans la fenêtre du relevé, et se tait sur un relevé partiel', () => {
    const cotisations = [{
      id: 'prev', dossier_id: 'd1', echeance: '2026-01-20', montant_appele: 300, montant_verse: null, montant_csg_crds: null,
      created_at: '2025-12-01T09:00:00Z', previsionnel: true, paiement_personnel_le: null,
    }]
    const lignes = [ligne({ id: 'a', date: '2026-01-02' }), ligne({ id: 'b', date: '2026-04-30' })]
    const point = (d: Partial<DonneesDeLaChecklist>) =>
      pointsDeLaChecklist(donnees({ cotisations, lignes, ...d }), CONTEXTE).tousLesPointsATraiter.find((p) => p.id === 'previsionnelles-sans-paiement')
    expect(point({})).toMatchObject({ nb: 1, severite: 'attention', cible: 'cotisations' })
    expect(point({ paiementsPartiels: true })?.nb).toBe(0)
    expect(point({ cotisations: [{ ...cotisations[0], previsionnel: false }] })?.nb).toBe(0)
  })

  it('nomme le justificatif que coche un document attendu, sans en faire le geste', () => {
    const { documentsAttendus } = pointsDeLaChecklist(
      donnees({ info: informations({ tickets_restaurant: true, cheques_vacances: true, justificatif_cheques_vacances_recu: true }) }),
      CONTEXTE,
    )
    expect(documentsAttendus.find((d) => d.id === 'tickets')).toMatchObject({ ok: false, coche: 'justificatif_tickets_restaurant_recu' })
    expect(documentsAttendus.find((d) => d.id === 'vacances')).toMatchObject({ ok: true, coche: 'justificatif_cheques_vacances_recu' })
    expect(documentsAttendus.find((d) => d.id === 'banque-2026')?.coche).toBeUndefined()
  })

  // VUE-Q1 (A) : un exercice validé n'est plus réclamé dans la Vue d'ensemble, même sans la marque de clôture, et rien ne la
  // pose. Données FICTIVES.
  it('ne réclame plus l’exercice précédent validé, même non marqué clos', () => {
    const ids = (c: ContexteDeLaChecklist) => pointsDeLaChecklist(donnees({}), c).documentsAttendus.map((d) => d.id)
    expect(ids(CONTEXTE)).toContain('banque-2025')
    expect(ids({ ...CONTEXTE, anneesValidees: [2025], frontiere: '2025-12-31' })).not.toContain('banque-2025')
    expect(ids({ ...CONTEXTE, anneesValidees: [2025], frontiere: '2025-12-31' })).toContain('banque-2026')
  })

  // NEUF3-Q3 (A) : la première année tenue du dossier (lib/premiereAnneeTenue.ts). Un exercice antérieur ne se réclame plus ; celui
  // de l'année en cours, toujours, quelle que soit l'année dite. Le paramètre est OBLIGATOIRE : « non dite » s'écrit `null`.
  it('ne réclame plus l’exercice précédent antérieur à la première année tenue, jamais l’exercice en cours', () => {
    const ids = (c: ContexteDeLaChecklist) => pointsDeLaChecklist(donnees({}), c).documentsAttendus.map((d) => d.id)
    // « Non dite » : comme hier, l'exercice précédent se réclame.
    expect(ids(CONTEXTE)).toContain('banque-2025')
    // Tenu depuis 2026 : 2025 n'a jamais été tenu, il ne se réclame plus ; 2026 si.
    expect(ids({ ...CONTEXTE, premiereAnneeTenue: 2026 })).not.toContain('banque-2025')
    expect(ids({ ...CONTEXTE, premiereAnneeTenue: 2026 })).toContain('banque-2026')
    // Tenu depuis 2025 (ou avant) : l'exercice précédent se réclame comme hier.
    expect(ids({ ...CONTEXTE, premiereAnneeTenue: 2025 })).toContain('banque-2025')
    expect(ids({ ...CONTEXTE, premiereAnneeTenue: 2020 })).toContain('banque-2025')
    // Une année dite dans l'avenir ne tait pas l'année où l'on est : l'exercice en cours se réclame toujours.
    expect(ids({ ...CONTEXTE, premiereAnneeTenue: 2030 })).toContain('banque-2026')
  })

  it('les périodes de TVA échues se lisent au premier jour du mois que donne l’appelant, pas à l’horloge', () => {
    // Une activité en 2026, aucune déclaration : au 1er octobre, les deux premiers trimestres sont échus ; au 1er avril,
    // aucun encore.
    const d = donnees({ lignes: [ligne({ date: '2026-01-15' })] })
    const enRetard = (premierJourDuMois: string) => pointsDeLaChecklist(d, { ...CONTEXTE, premierJourDuMois })
      .tousLesPointsATraiter.find((p) => p.id === 'periodes-tva-non-declarees')?.nb
    expect(enRetard('2026-10-01')).toBeGreaterThan(0)
    expect(enRetard('2026-04-01')).toBe(0)
    // Déclarée, la période ne se réclame plus.
    const declare = pointsDeLaChecklist(donnees({ lignes: [ligne({})], declarationsTva: [declaration({})] }), { ...CONTEXTE, premierJourDuMois: '2026-07-01' })
    expect(declare.tousLesPointsATraiter.find((p) => p.id === 'periodes-tva-non-declarees')?.nb).toBe(0)
  })

  it('les mois écoulés viennent de l’appelant : ils disent quels relevés sont attendus', () => {
    const neuf = pointsDeLaChecklist(donnees({}), CONTEXTE)
    expect(neuf.exerciceCourant.moisAttendus).toHaveLength(9)
    expect(neuf.moisManquants).toHaveLength(9)
    expect(neuf.moisRecus).toBe(0)
    const zero = pointsDeLaChecklist(donnees({}), { ...CONTEXTE, moisEcoules: 0 })
    expect(zero.exerciceCourant.moisAttendus).toEqual([])
  })

  // JANV-Q2 (décision du cabinet du 19/12/2026) : la tuile « Relevés » porte l'exercice que le cabinet clôt encore — le précédent
  // tant qu'il se réclame, ses douze mois —, et l'exercice en cours une fois le précédent clos, validé, ou antérieur à la première
  // année tenue. Ses mois sont ceux de la liste (`manquantsDe`), jamais un autre calcul.
  it('la tuile « Relevés » suit l’exercice que le cabinet clôt encore', () => {
    const d = donnees({ lignes: [ligne({ date: '2025-02-10' }), ligne({ id: 'l-2', date: '2026-03-10' })] })
    const reclame = pointsDeLaChecklist(d, { ...CONTEXTE, moisEcoules: 0 }).relevesDeLaTuile
    expect(reclame.exercice.annee).toBe(2025)
    expect(reclame.exercice.moisAttendus).toHaveLength(12)
    expect(reclame.moisRecus).toBe(1)
    expect(reclame.moisManquants).toHaveLength(11)
    expect(reclame.moisManquants).not.toContain(2)
    const valide = pointsDeLaChecklist(d, { ...CONTEXTE, anneesValidees: [2025] }).relevesDeLaTuile
    expect(valide.exercice.annee).toBe(2026)
    expect(valide.moisRecus).toBe(1)
    expect(valide.moisManquants).toHaveLength(8)
    expect(pointsDeLaChecklist(donnees({ ...d, anneesCloturees: [2025] }), CONTEXTE).relevesDeLaTuile.exercice.annee).toBe(2026)
    expect(pointsDeLaChecklist(d, { ...CONTEXTE, premiereAnneeTenue: 2026 }).relevesDeLaTuile.exercice.annee).toBe(2026)
  })

  it('ne montre que les points qui comptent quelque chose, rangés en paramétrage et en travail', () => {
    const r = pointsDeLaChecklist(donnees({ lignes: [ligne({ statut: 'non_rapprochee' })] }), { ...CONTEXTE, statutTva: null })
    expect(r.pointsATraiter.map((p) => p.id)).toEqual(expect.arrayContaining(['statut-tva', 'lignes-non-rapprochees']))
    expect(r.pointsParametrage.map((p) => p.id)).toEqual(['statut-tva'])
    expect(r.pointsTravail.map((p) => p.id)).toContain('lignes-non-rapprochees')
    expect(r.pointsATraiter.every((p) => p.nb > 0)).toBe(true)
    expect(r.tousLesPointsATraiter.length).toBeGreaterThan(r.pointsATraiter.length)
  })
})

// COT-Q2 (relecture du 03/11/2026, D2 ; écrite sur la recommandation le 04/11/2026) : un prélèvement de cotisations classé par
// une catégorie au poste des échéances de l'onglet Cotisations, en ERREUR, nommé — le même calcul que le préalable de la
// validation (prealablesValidation.test.ts), sur le dossier hors exercices figés.
describe('pointsDeLaChecklist : un prélèvement de cotisations classé par une catégorie (COT-Q2)', () => {
  const URSSAF: Categorie = {
    id: 'c-urssaf', dossier_id: 'd1', code: 'urssaf', libelle: 'Urssaf', ordre: 3, compte_comptable: '646000',
    poste_2035: 'Cotisations sociales personnelles',
  }
  const prelevement = (o: Partial<LigneBancaire> = {}) =>
    ligne({ id: 'u1', statut: 'rapprochee', categorie_id: URSSAF.id, date: '2026-03-05', montant: -800, ...o })
  const point = (d: Partial<DonneesDeLaChecklist>, contexte: Partial<ContexteDeLaChecklist> = {}) =>
    pointsDeLaChecklist(donnees({ categories: [URSSAF], ...d }), { ...CONTEXTE, ...contexte })
      .tousLesPointsATraiter.find((p) => p.id === 'cotisations-classees-par-categorie')

  it('dit en erreur chaque mouvement, date, montant et catégorie, et mène à Banque', () => {
    expect(point({ lignes: [prelevement(), prelevement({ id: 'u2', date: '2026-04-05', montant: -1200 })] })).toEqual({
      id: 'cotisations-classees-par-categorie',
      label: 'mouvements de cotisations classés par une catégorie au poste « Cotisations sociales personnelles » — leur CSG-CRDS reste dans la ligne 25 (BK) de la 2035',
      action: 'Les passer par l’onglet Cotisations', nb: 2, cible: 'banque', severite: 'erreur', exercice: 2026,
      detail: `Le prélèvement du 05/03/2026 (${formatMoney(800)}, catégorie « Urssaf ») ; le prélèvement du 05/04/2026 (${formatMoney(1200)}, `
        + 'catégorie « Urssaf »). Dans Banque, filtre « Rapprochés » : annulez leur classement, puis rapprochez chacun d’une échéance de l’onglet Cotisations, où sa CSG-CRDS se saisit.',
    })
  })

  it('au-delà de six, en compte le reste', () => {
    const lignes = Array.from({ length: 8 }, (_, i) => prelevement({ id: `u${i}`, date: `2026-0${i + 1}-05` }))
    expect(point({ lignes })?.detail).toContain(' ; et 2 autres. Dans Banque')
  })

  it('se tait sur un exercice figé, en engagement, sur des ventilations lues en partie, et sans le poste — le garde symétrique', () => {
    expect(point({ lignes: [prelevement()] }, { frontiere: '2026-12-31', anneesValidees: [2026] })?.nb).toBe(0)
    expect(point({ lignes: [prelevement()] }, { modele: { mode: 'engagement', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT } })?.nb).toBe(0)
    expect(point({ lignes: [prelevement()], ventilationsPartielles: true })?.nb).toBe(0)
    expect(point({ lignes: [prelevement()], categories: [{ ...URSSAF, poste_2035: 'Charges sociales personnelles' }] })?.nb).toBe(0)
    // Un mouvement à traiter n'est classé par rien.
    expect(point({ lignes: [prelevement({ statut: 'non_rapprochee' })] })?.nb).toBe(0)
  })
})

// L'EXEMPLAIRE D'UNE FACTURE SOURCE (ligne 28.65, étape VF6a ; lib/facturesSources.ts) : sa facture compte la vente, et les
// points qui jugent une pièce comme une pièce qui compte l'écartent — le même exemplaire, désigné à une facture qui n'est
// pas source, se compte comme hier. L'écriture déjà passée sur lui, elle, devient sans objet. Données FICTIVES.
describe('pointsDeLaChecklist : l’exemplaire d’une facture source (VF6a)', () => {
  const piece = (o: Partial<Piece>): Piece => ({
    id: 'x', dossier_id: 'd1', uploaded_by: null, source: 'upload', storage_path: 'd1/x.pdf', nom_fichier: 'x.pdf', storage_hash: null,
    date_piece: '2026-03-10', tiers: 'Client fictif', montant_ht: 100, montant_tva: 20, montant_ttc: 120, devise: 'EUR', montant_devise: null,
    taux_change: null, conversion_source: null, categorie_id: 'c-vente', sous_dossier_id: null, type_piece: 'vente', statut: 'validee',
    confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null, identite_numero: null,
    identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: 'f1', part_personnelle_centimes: null, vente_hors_des_factures: false, created_at: '2026-03-10T09:00:00Z',
    updated_at: '2026-03-10T09:00:00Z', ...o,
  })
  const ecriture = (o: Partial<EcritureBrouillon>): EcritureBrouillon => ({
    id: 'e', dossier_id: 'd1', piece_id: 'x', ligne_bancaire_id: null, date: '2026-03-10', compte: '706000', libelle: 'Client fictif',
    montant: 100, sens: 'credit', statut: 'proposee', created_at: '2026-03-10T10:00:00Z', immobilisation_id: null, vehicule_id: null,
    declaration_tva_id: null, cotisation_id: null, encaissement_id: null, facture_id: null, valide_le: null, journal_code: null,
    numero_ecriture: null, piece_ref: null, piece_date: null, compte_lib: null, comp_aux_num: null, comp_aux_lib: null,
    date_reglement: null, mode_reglement: null, nature_operation: null, poste_rattache: null, identification_client: null, ...o,
  })
  const HONORAIRES: Categorie = {
    id: 'c-vente', dossier_id: null, code: 'honoraires', libelle: 'Honoraires', ordre: 1, compte_comptable: '706000', poste_2035: 'Recettes',
  }
  // Son écriture telle que la génération l'écrit en trésorerie, encaissée le 20 mars.
  const ENCAISSEMENT = ligne({ id: 'm1', statut: 'rapprochee', piece_id: 'x', montant: 120, date: '2026-03-20' })
  const REJET = ligne({ id: 'm2', statut: 'rapprochee', piece_id: 'x', montant: -120, date: '2026-04-02' })
  const REPRISE = ligne({ id: 'm3', statut: 'rapprochee', piece_id: 'x', montant: 120, date: '2026-04-15' })
  const ECRITURE = [
    ecriture({ id: 'e1', date: '2026-03-20' }),
    ecriture({ id: 'e2', date: '2026-03-20', compte: '445710', montant: 20 }),
    ecriture({ id: 'e3', date: '2026-03-20', compte: '512000', montant: 120, sens: 'debit', ligne_bancaire_id: 'm1' }),
  ]
  const cas: [string, Partial<DonneesDeLaChecklist>, { source: number; autre: number }][] = [
    ['montant-suspect', { piecesValidees: [piece({})], lignes: [ligne({ id: 'm9', montant: -50 })], categories: [HONORAIRES] }, { source: 0, autre: 1 }],
    ['montant-suspect', { piecesValidees: [piece({})], lignes: [ligne({ id: 'm9', montant: -50 })], categories: [HONORAIRES], ventesFacturees: { dossierId: 'd1', etat: 'incomplete', motif: 'les encaissements' } }, { source: 0, autre: 0 }],
    ['sans-categorie', { piecesValidees: [piece({ categorie_id: null })] }, { source: 0, autre: 1 }],
    ['tva-impossible', { piecesValidees: [piece({ montant_tva: 50 })], categories: [HONORAIRES] }, { source: 0, autre: 1 }],
    // Sur les deux piles, comme hier : à valider aussi.
    ['tva-impossible', { piecesAValider: [piece({ statut: 'a_valider', montant_tva: 50 })] }, { source: 0, autre: 1 }],
    ['devise-non-convertie', { piecesValidees: [piece({ devise: 'USD', montant_devise: 140, montant_ht: null, montant_tva: null, montant_ttc: null })] }, { source: 0, autre: 1 }],
    ['devise-non-convertie', { piecesAValider: [piece({ statut: 'a_valider', devise: 'USD', montant_devise: 140, montant_ht: null, montant_tva: null, montant_ttc: null })] }, { source: 0, autre: 1 }],
    ['sans-tva', { piecesValidees: [piece({ montant_tva: null, montant_ht: null })], categories: [HONORAIRES] }, { source: 0, autre: 1 }],
    ['pieces-payees-en-partie', {
      piecesValidees: [piece({ montant_ttc: 500, montant_ht: null, montant_tva: null })], categories: [HONORAIRES],
      lignes: [ligne({ id: 'm1', statut: 'rapprochee', piece_id: 'x', montant: 50 })],
    }, { source: 0, autre: 1 }],
    // L'écriture déjà passée : sans objet pour l'exemplaire d'une facture source, juste pour celui d'une autre.
    ['ecritures-sans-objet', { piecesValidees: [piece({})], categories: [HONORAIRES], lignes: [ENCAISSEMENT], ecritures: ECRITURE }, { source: 1, autre: 0 }],
    // Sans sa banque, elle n'attend pas de rapprochement ; mal équilibrée, elle ne se régénère pas ; modifiée, non plus.
    ['sans-contrepartie', { piecesValidees: [piece({})], categories: [HONORAIRES], ecritures: ECRITURE.slice(0, 2) }, { source: 0, autre: 1 }],
    ['desequilibrees', {
      piecesValidees: [piece({})], categories: [HONORAIRES], lignes: [ENCAISSEMENT],
      ecritures: [...ECRITURE.slice(0, 2), { ...ECRITURE[2], montant: 90 }],
    }, { source: 0, autre: 1 }],
    ['desynchronisees', { piecesValidees: [piece({ montant_ttc: 150, montant_ht: 125, montant_tva: 25 })], categories: [HONORAIRES], lignes: [ENCAISSEMENT], ecritures: ECRITURE }, { source: 0, autre: 1 }],
    // Le témoin : la pièce telle que son écriture l'a écrite est à jour — l'écriture est bien celle de la génération.
    ['desynchronisees', { piecesValidees: [piece({})], categories: [HONORAIRES], lignes: [ENCAISSEMENT], ecritures: ECRITURE }, { source: 0, autre: 0 }],
    ['desequilibrees', { piecesValidees: [piece({})], categories: [HONORAIRES], lignes: [ENCAISSEMENT], ecritures: ECRITURE }, { source: 0, autre: 0 }],    // GEN-Q4 : sans écriture et sans paiement, la pièce attend son paiement ; rapprochée, ou déjà écrite, elle n'attend plus.
    ['pieces-en-attente-de-paiement', { piecesValidees: [piece({})], categories: [HONORAIRES] }, { source: 0, autre: 1 }],
    ['pieces-en-attente-de-paiement', { piecesValidees: [piece({})], categories: [HONORAIRES], lignes: [ENCAISSEMENT] }, { source: 0, autre: 0 }],
    ['pieces-en-attente-de-paiement', { piecesValidees: [piece({})], categories: [HONORAIRES], ecritures: ECRITURE.slice(0, 2) }, { source: 0, autre: 0 }],
    ['pieces-en-attente-de-paiement', { piecesValidees: [piece({})], categories: [HONORAIRES], paiementsPartiels: true }, { source: 0, autre: 0 }],
    // checklist-1#1 (relecture du 26/12/2026) : les ventes facturées lues en partie taisent les deux points, comme leurs voisins — la
    // part d'un virement mixte qui paie la pièce n'y est pas lue, et la pièce paraîtrait sans paiement, ou introuvable en banque.
    ['pieces-en-attente-de-paiement', { piecesValidees: [piece({})], categories: [HONORAIRES], ventesFacturees: { dossierId: 'd1', etat: 'incomplete', motif: 'les encaissements' } }, { source: 0, autre: 0 }],
    // 2035-REJET-Q1 (A) : l'encaissement puis son rejet, rapprochés tous deux, se soldent à zéro — la pièce attend son paiement ;
    // reprise, elle n'attend plus ; sur des paiements lus en partie, le point se tait.
    ['paiements-rejetes-non-repris', { piecesValidees: [piece({})], categories: [HONORAIRES], lignes: [ENCAISSEMENT, REJET] }, { source: 0, autre: 1 }],
    ['paiements-rejetes-non-repris', { piecesValidees: [piece({})], categories: [HONORAIRES], lignes: [ENCAISSEMENT, REJET, REPRISE] }, { source: 0, autre: 0 }],
    ['paiements-rejetes-non-repris', { piecesValidees: [piece({})], categories: [HONORAIRES], lignes: [ENCAISSEMENT] }, { source: 0, autre: 0 }],
    ['paiements-rejetes-non-repris', { piecesValidees: [piece({})], categories: [HONORAIRES], lignes: [ENCAISSEMENT, REJET], paiementsPartiels: true }, { source: 0, autre: 0 }],
    // BANQUE-SANSCONTRE-Q1 (A) : la pièce payée, rapprochée, sans aucune écriture — le mouvement attend sa contrepartie ; écrite avec
    // sa banque, rien ; écrite sans elle, elle est « à régénérer », et ce point l'écarte (BANQUE-SANSCONTRE2-Q1 (A)) ; muet sur une
    // lecture partielle de ses entrées.
    ['rapproches-sans-contrepartie', { piecesValidees: [piece({})], categories: [HONORAIRES], lignes: [ENCAISSEMENT] }, { source: 0, autre: 1 }],
    ['rapproches-sans-contrepartie', { piecesValidees: [piece({})], categories: [HONORAIRES], lignes: [ENCAISSEMENT], ecritures: ECRITURE }, { source: 0, autre: 0 }],
    ['rapproches-sans-contrepartie', { piecesValidees: [piece({})], categories: [HONORAIRES], lignes: [ENCAISSEMENT], ecritures: ECRITURE.slice(0, 2) }, { source: 0, autre: 0 }],
    ['desynchronisees', { piecesValidees: [piece({})], categories: [HONORAIRES], lignes: [ENCAISSEMENT], ecritures: ECRITURE.slice(0, 2) }, { source: 0, autre: 1 }],
    ['rapproches-sans-contrepartie', { piecesValidees: [piece({})], categories: [HONORAIRES], lignes: [ENCAISSEMENT], entreesDesRapprochementsIncompletes: 'le brouillon : 1 000 lues sur 1 200' }, { source: 0, autre: 0 }],
  ]
  const nb = (d: Partial<DonneesDeLaChecklist>, id: string, sources: ReadonlySet<string>) =>
    pointsDeLaChecklist(donnees({ ...d, facturesSources: sources }), CONTEXTE).tousLesPointsATraiter.find((p) => p.id === id)?.nb

  for (const [i, [id, d, attendu]] of cas.entries()) {
    it(`${i + 1}. « ${id} » : l’exemplaire d’une facture source ${attendu.source ? 'y compte' : 'n’y compte pas'}, celui d’une autre ${attendu.autre ? 'y compte' : 'non'}`, () => {
      expect(nb(d, id, new Set(['f1'])), 'facture source').toBe(attendu.source)
      // La même pièce, désignée à une facture qui n'est pas source, ou un dossier sans facture source : comme hier.
      expect(nb(d, id, new Set(['f2'])), 'facture qui n’est pas source').toBe(attendu.autre)
      expect(nb(d, id, SANS_FACTURE_SOURCE), 'aucune facture source').toBe(attendu.autre)
    })
  }

  // VUE-AVANTOUV-Q1 (A), 14/12/2026 : l'écriture d'une pièce payée avant l'ouverture du dossier n'a rien à suivre ; « à régénérer »
  // se tait. L'ouverture lue en partie, rien ne se tait ; une ouverture d'avant le paiement non plus.
  it('une pièce désynchronisée payée avant l’ouverture se tait ; à l’ouverture ou après, ou l’ouverture illisible, elle se dit', () => {
    const d: Partial<DonneesDeLaChecklist> = {
      piecesValidees: [piece({ montant_ttc: 150, montant_ht: 125, montant_tva: 25 })], categories: [HONORAIRES], lignes: [ENCAISSEMENT], ecritures: ECRITURE,
    }
    expect(nb({ ...d, ouverture: { date: '2026-04-01', solde: 0 } }, 'desynchronisees', SANS_FACTURE_SOURCE)).toBe(0)
    expect(nb({ ...d, ouverture: { date: '2026-03-20', solde: 0 } }, 'desynchronisees', SANS_FACTURE_SOURCE)).toBe(1)
    expect(nb({ ...d, ouverture: { date: '2026-04-01', solde: 0 }, ouvertureIncomplete: 'coupée' }, 'desynchronisees', SANS_FACTURE_SOURCE)).toBe(1)
  })

  // BANQUE-SANSCONTRE-Q1 (A) : une attention vers Écritures (sans exercice), qui nomme le filtre de Banque des mouvements ; la
  // note de l'exploitant (dite par `notes-de-frais-rapprochees`), un mouvement figé par la validation ou d'avant l'ouverture se taisent.
  it('dit les mouvements rapprochés sans contrepartie en attention, et se tait sur ce que la génération n’écrit pas ou plus', () => {
    const d: Partial<DonneesDeLaChecklist> = { piecesValidees: [piece({ facture_id: null })], categories: [HONORAIRES], lignes: [ENCAISSEMENT] }
    const point = (o: Partial<DonneesDeLaChecklist>, c: ContexteDeLaChecklist = CONTEXTE) =>
      pointsDeLaChecklist(donnees({ ...d, ...o }), c).tousLesPointsATraiter.find((p) => p.id === 'rapproches-sans-contrepartie')
    expect(point({})).toMatchObject({
      nb: 1, severite: 'attention', cible: 'ecritures',
      detail: '1 mouvement est rapproché d’une pièce validée qui n’a encore aucune écriture. Dans Banque, filtre « Rapprochés » : les mouvements concernés.',
    })
    expect(point({})?.exercice).toBeUndefined()
    expect(point({ piecesValidees: [piece({ facture_id: null, type_piece: 'note_frais' })] })?.nb).toBe(0)
    expect(point({}, { ...CONTEXTE, frontiere: '2026-03-31' })?.nb).toBe(0)
    expect(point({ ouverture: { date: '2026-04-01', solde: 0 } })?.nb).toBe(0)
    expect(point({ ouverture: { date: '2026-03-20', solde: 0 } })?.nb).toBe(1)
    // Une pièce à régénérer et une autre sans écriture : un signal chacune, jamais deux pour la même.
    const deux = point({
      piecesValidees: [piece({ facture_id: null }), piece({ id: 'y', facture_id: null })],
      lignes: [ENCAISSEMENT, ligne({ id: 'm4', statut: 'rapprochee', piece_id: 'y', montant: 120, date: '2026-05-04' })],
      ecritures: ECRITURE.slice(0, 2),
    })
    expect(deux?.nb).toBe(1)
    expect(deux?.detail).toContain('« Rapprochés »')
  })

  it('n’écarte que l’exemplaire : une autre pièce du même défaut se compte toujours', () => {
    const d = { piecesValidees: [piece({ categorie_id: null }), piece({ id: 'y', facture_id: null, categorie_id: null })] }
    expect(nb(d, 'sans-categorie', new Set(['f1']))).toBe(1)
  })

  // LES TROIS POINTS QUE VF6a LAISSAIT (étape VF6e) : la catégorie de l'exemplaire ne réclame ni compte ni poste — il ne
  // s'écrit pas, la 2035 l'écarte —, et il ne se dit pas payé en trop — il ne se règle pas, sa facture s'encaisse.
  const SANS_COMPTE: Categorie = { ...HONORAIRES, id: 'c-nue', code: 'autre', compte_comptable: null, poste_2035: null }
  const casVF6e: [string, Partial<DonneesDeLaChecklist>, { source: number; autre: number }][] = [
    ['comptes-manquants', { piecesValidees: [piece({ categorie_id: 'c-nue' })], categories: [SANS_COMPTE] }, { source: 0, autre: 1 }],
    ['postes-manquants', { piecesValidees: [piece({ categorie_id: 'c-nue' })], categories: [SANS_COMPTE] }, { source: 0, autre: 1 }],
    ['pieces-payees-en-trop', {
      piecesValidees: [piece({})], categories: [HONORAIRES],
      lignes: [ENCAISSEMENT, ligne({ id: 'm2', statut: 'rapprochee', piece_id: 'x', montant: 120, date: '2026-03-21' })],
    }, { source: 0, autre: 1 }],
  ]
  for (const [i, [id, d, attendu]] of casVF6e.entries()) {
    it(`VF6e ${i + 1}. « ${id} » : l’exemplaire d’une facture source ${attendu.source ? 'y compte' : 'n’y compte pas'}, celui d’une autre ${attendu.autre ? 'y compte' : 'non'}`, () => {
      expect(nb(d, id, new Set(['f1'])), 'facture source').toBe(attendu.source)
      expect(nb(d, id, new Set(['f2'])), 'facture qui n’est pas source').toBe(attendu.autre)
      expect(nb(d, id, SANS_FACTURE_SOURCE), 'aucune facture source').toBe(attendu.autre)
    })
  }

  it('VF6e : une catégorie qu’une autre pièce emploie aussi réclame toujours son compte et son poste', () => {
    const d = { piecesValidees: [piece({ categorie_id: 'c-nue' }), piece({ id: 'y', facture_id: null, categorie_id: 'c-nue' })], categories: [SANS_COMPTE] }
    expect(nb(d, 'comptes-manquants', new Set(['f1']))).toBe(1)
    expect(nb(d, 'postes-manquants', new Set(['f1']))).toBe(1)
  })
})

// LE PONT PAR RÉGIME (ligne 28.65, étape VF6e ; lib/ventesJumelles.ts) : la vente comptée deux fois se juge par le régime de
// sa facture ; dans un dossier basculé, la pièce que le pont rattache sans désignation est à désigner ; et une vente déclarée
// hors des factures dont le TTC est celui d'une facture source sans exemplaire validé se vérifie (VF6-Q4). Le dossier a
// basculé quand il lit ses ventes facturées (`ventesFacturees` non nulle, lue ou non). Données FICTIVES.
describe('pointsDeLaChecklist : le pont par régime (VF6e)', () => {
  const piece = (o: Partial<Piece>): Piece => ({
    id: 'x', dossier_id: 'd1', uploaded_by: null, source: 'superpdp', storage_path: 'd1/x.pdf', nom_fichier: 'x.pdf', storage_hash: null,
    date_piece: '2026-04-02', tiers: 'Client fictif', montant_ht: 300, montant_tva: 60, montant_ttc: 360, devise: 'EUR', montant_devise: null,
    taux_change: null, conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'vente', statut: 'a_valider',
    confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null, identite_numero: null,
    identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, part_personnelle_centimes: null, vente_hors_des_factures: false,
    created_at: '2026-04-03T09:00:00Z', updated_at: '2026-04-03T09:00:00Z', ...o,
  })
  const facture = (o: Partial<DonneesDeLaChecklist['facturesEmises'][number]> = {}): DonneesDeLaChecklist['facturesEmises'][number] => ({
    id: 'fs', dossier_id: 'd1', statut: 'validee', type: 'facture', numero: 'F2026-0021', date_emission: '2026-04-02',
    emetteur_siret: '12345678900012', superpdp_invoice_id: 21, montant_ttc: 360, ...o,
  })
  const FACTURES = [facture(), facture({ id: 'fa', numero: 'F2026-0003', superpdp_invoice_id: 3, date_emission: '2026-02-01' })]
  const BASCULE = { ventesFacturees: { dossierId: 'd1', etat: 'incomplete' as const, motif: 'lecture fictive' }, facturesSources: new Set(['fs']) }
  const points = (d: Partial<DonneesDeLaChecklist>) => pointsDeLaChecklist(donnees({ facturesEmises: FACTURES, ...d }), CONTEXTE).tousLesPointsATraiter
  const point = (d: Partial<DonneesDeLaChecklist>, id: string) => points(d).find((p) => p.id === id)

  it('deux exemplaires désignés d’une facture source ne sont pas une vente comptée deux fois ; une pièce validée non désignée, si', () => {
    const exemplaires = [piece({ id: 'p1', statut: 'validee', superpdp_invoice_id: 21, facture_id: 'fs' }), piece({ id: 'p2', statut: 'validee', facture_id: 'fs' })]
    expect(point({ ...BASCULE, piecesValidees: exemplaires }, 'ventes-en-double')?.nb).toBe(0)
    // Le régime d'hier, sur les mêmes pièces : comptée deux fois.
    expect(point({ piecesValidees: exemplaires }, 'ventes-en-double')?.nb).toBe(1)
    const validee = [piece({ id: 'p1', statut: 'validee', superpdp_invoice_id: 21, nom_fichier: 'original-0021.xml' })]
    expect(point({ ...BASCULE, piecesValidees: validee }, 'ventes-en-double')).toMatchObject({
      nb: 1, severite: 'erreur', detail: expect.stringContaining('F2026-0021, source de sa vente, et « original-0021.xml ».') as unknown as string,
    })
  })

  it('« exemplaires-a-designer » : dans un dossier basculé, la pièce que le pont rattache sans désignation, en attention', () => {
    const d = {
      piecesAValider: [piece({ id: 'p1', superpdp_invoice_id: 21, nom_fichier: 'original-0021.xml' }), piece({ id: 'p2', facture_id: 'fs' })],
      piecesValidees: [piece({ id: 'a1', statut: 'validee', superpdp_invoice_id: 3, nom_fichier: 'facture-0003.pdf' })],
    }
    expect(point({ ...BASCULE, ...d }, 'exemplaires-a-designer')).toEqual({
      id: 'exemplaires-a-designer',
      label: 'pièces de vente qui correspondent à une facture émise : à désigner comme l’exemplaire de cette facture',
      action: 'Désigner ces pièces', nb: 2, cible: 'pieces', severite: 'attention',
      detail: '« facture-0003.pdf » : F2026-0003. « original-0021.xml » : F2026-0021. Dans ce dossier, une pièce de vente ne se '
        + 'valide que désignée exemplaire de la facture que le pont prouve : sa fiche, dans Justificatifs, la désigne.',
    })
    // Hors d'un dossier basculé : rien.
    expect(point(d, 'exemplaires-a-designer')?.nb).toBe(0)
    // La jumelle VALIDÉE d'une facture source, sans désignation : comptée deux fois, en erreur — pas « à désigner » aussi.
    const validee = { piecesValidees: [piece({ id: 'p1', statut: 'validee', superpdp_invoice_id: 21 })] }
    expect(point({ ...BASCULE, ...validee }, 'ventes-en-double')?.nb).toBe(1)
    expect(point({ ...BASCULE, ...validee }, 'exemplaires-a-designer')?.nb).toBe(0)
    // Pièces, factures ou transmissions lues en partie : le point se tait.
    expect(point({ ...BASCULE, ...d, jumellesPartielles: true }, 'exemplaires-a-designer')?.nb).toBe(0)
  })

  it('« ventes-hors-factures-a-verifier » : une pièce déclarée du montant d’une facture source sans exemplaire validé, en attention', () => {
    const declaree = piece({ id: 'pd', statut: 'validee', part_personnelle_centimes: null, vente_hors_des_factures: true, nom_fichier: 'formation.pdf', date_piece: '2026-06-30' })
    const p = point({ ...BASCULE, piecesValidees: [declaree] }, 'ventes-hors-factures-a-verifier')
    expect(p).toMatchObject({
      label: 'pièce déclarée vente hors des factures dont le montant est celui d’une facture source sans exemplaire validé',
      action: 'Vérifier ces pièces', nb: 1, cible: 'pieces', severite: 'attention',
    })
    expect(p?.detail?.replace(/\s/g, ' ')).toContain('« formation.pdf », 360,00 € : F2026-0021.')
    // Son exemplaire validé, ailleurs : rien à vérifier.
    expect(point({ ...BASCULE, piecesValidees: [declaree, piece({ id: 'ex', statut: 'validee', facture_id: 'fs' })] }, 'ventes-hors-factures-a-verifier')?.nb).toBe(0)
    // Lue en partie : le point se tait.
    expect(point({ ...BASCULE, piecesValidees: [declaree], jumellesPartielles: true }, 'ventes-hors-factures-a-verifier')?.nb).toBe(0)
    // Sans facture source : rien.
    expect(point({ piecesValidees: [declaree] }, 'ventes-hors-factures-a-verifier')?.nb).toBe(0)
  })
})

// L'OUVERTURE DE L'EXERCICE QUI SUIT LE DERNIER VALIDÉ, CONFRONTÉE À LA CLÔTURE DU PRÉCÉDENT (O33-Q3) : le même calcul que
// l'onglet Bilan et le préalable de la validation (`ouverture-en-ecart`, O33-Q1, prealablesValidation.test.ts), dit AVANT le geste
// de validation. Le dossier fictif du préalable : 2024 validé, l'apport de l'exploitant (1 000 € en banque face au 108), dont la
// clôture, telle que le report la verse, est 512000 1 000 D et 101000 1 000 C (PCG, art. 1211-10).
describe('pointsDeLaChecklist : l’ouverture confrontée à la clôture du précédent (O33-Q3)', () => {
  const ecriture = (id: string, date: string, compte: string, sens: 'debit' | 'credit'): EcritureBrouillon => ({
    id, dossier_id: 'd1', piece_id: null, ligne_bancaire_id: null, date, compte, libelle: 'Apport de l’exploitant', montant: 1000, sens,
    statut: 'validee', created_at: `${date}T10:00:00Z`, immobilisation_id: null, vehicule_id: null, declaration_tva_id: null,
    cotisation_id: null, encaissement_id: null, facture_id: null, ...NON_VALIDEE,
  })
  const apport = (annee: number) => [
    ecriture(`a${annee}1`, `${annee}-01-02`, COMPTE_BANQUE, 'debit'), ecriture(`a${annee}2`, `${annee}-01-02`, '108000', 'credit'),
  ]
  const reporte = (id: string, date: string, compte: string, sens: 'debit' | 'credit', montant: number): SoldeReporte => ({
    id, dossier_id: 'd1', date, compte, libelle: `Compte ${compte}`, sens, montant, source_nom: `Exercice ${Number(date.slice(0, 4)) - 1} validé`,
    source_empreinte: 'b'.repeat(64), created_at: `${date}T00:00:00Z`, ...A_NOUVEAU_NON_VALIDE,
  })
  const ouvrir = (date: string, montant: number) => [
    reporte(`s${date}1`, date, COMPTE_BANQUE, 'debit', montant), reporte(`s${date}2`, date, '101000', 'credit', montant),
  ]
  const apresLa2024: Partial<DonneesDeLaChecklist> = { ecritures: apport(2024) }
  const dans = (anneesValidees: number[]): ContexteDeLaChecklist => ({ ...CONTEXTE, anneesValidees })
  const resultat = (d: Partial<DonneesDeLaChecklist>, c: ContexteDeLaChecklist = dans([2024])) => pointsDeLaChecklist(donnees(d), c)
  const point = (d: Partial<DonneesDeLaChecklist>, c?: ContexteDeLaChecklist) =>
    resultat(d, c).tousLesPointsATraiter.find((x) => x.id === 'ouverture-en-ecart')

  // Les mots du préalable (prealablesValidation.test.ts, « un écart d’un centime ») : ils sont écrits une fois, dans
  // lib/ouvertureConfrontee.ts, et dits pareils où l'écart retient la validation et où il se voit avant.
  const MESSAGE = "L'ouverture de l'exercice 2025 ne reprend pas la clôture de 2024 : 2 comptes et 2 rubriques du bilan en écart. "
    + "Le bilan d'ouverture doit correspondre au bilan de clôture de l'exercice précédent (code de commerce, art. L123-19 ; "
    + "PCG, art. 112-2) : l'exercice 2025 ne se valide pas sur cet écart."
  const DETAIL = `En écart : Disponibilités (actif), ouverture ${formatMoney(1000.01)}, clôture de 2024 ${formatMoney(1000)} (compte 512000) ; `
    + `Capital social ou individuel (passif), ouverture ${formatMoney(1000.01)}, clôture de 2024 ${formatMoney(1000)} (compte 101000). `
    + "L'ouverture de 2025 est faite des soldes reportés à la validation de 2024, figés avec lui : l'écart ne vient pas d'une saisie et ne "
    + "se corrige pas dans l'application. Le signaler. Le détail, compte par compte, est dans l'onglet Bilan de l'exercice 2025, à la ligne « Ouverture »."

  it('un écart d’un centime se dit en erreur, avec les mots du préalable, et renvoie à l’onglet Bilan', () => {
    const r = resultat({ ...apresLa2024, soldesReportes: ouvrir('2025-01-01', 1000.01) })
    const p = r.tousLesPointsATraiter.find((x) => x.id === 'ouverture-en-ecart')
    expect(p).toEqual({
      id: 'ouverture-en-ecart', label: MESSAGE, detail: DETAIL, action: 'Voir l’ouverture dans le bilan', nb: 1, cible: 'bilan',
      severite: 'erreur', sansNombre: true,
    })
    // Un point du travail à effectuer, que l'écran montre : il compte, et la révision le range dans l'« ensemble ».
    expect(r.pointsATraiter.map((x) => x.id)).toContain('ouverture-en-ecart')
    expect(r.pointsTravail.map((x) => x.id)).toContain('ouverture-en-ecart')
    expect(r.pointsParametrage.map((x) => x.id)).not.toContain('ouverture-en-ecart')
  })

  it('une ouverture qui reprend la clôture ne dit rien', () => {
    const d = { ...apresLa2024, soldesReportes: ouvrir('2025-01-01', 1000) }
    expect(point(d)?.nb).toBe(0)
    expect(resultat(d).pointsATraiter.map((x) => x.id)).not.toContain('ouverture-en-ecart')
  })

  it('des soldes reportés qui manquent à l’ouverture sont un écart, pas un silence', () => {
    expect(point({ ...apresLa2024, soldesReportes: [] })?.nb).toBe(1)
  })

  it('sans exercice validé, il n’y a rien à confronter : ni écart, ni premier exercice, ni balance reprise', () => {
    const ecart = { ...apresLa2024, soldesReportes: ouvrir('2025-01-01', 1000.01) }
    expect(point(ecart, dans([]))?.nb).toBe(0)
    // 2025 s'ouvre par une balance reprise, contrôlée à son import (O33-Q2, plus tard) : 2024 est tenu dans l'ancien logiciel.
    const reprise: ANouveau[] = [{
      id: 'an1', dossier_id: 'd1', date: '2025-01-01', compte: COMPTE_BANQUE, compte_origine: '512', libelle: 'Banque', sens: 'debit',
      montant: 1000, source_nom: 'balance.csv', source_empreinte: 'a'.repeat(64), ...A_NOUVEAU_NON_VALIDE, created_at: '2025-02-01T00:00:00Z',
    }]
    expect(point({ aNouveaux: reprise, ecritures: [] }, dans([]))?.nb).toBe(0)
  })

  it('ne juge que l’exercice qui suit le dernier validé : l’ouverture d’un exercice déjà validé est figée avec lui', () => {
    // 2023 validé (apport de 1 000 €), 2024 ouvert par 999 € : un écart de 2024 sur 2023, figé quand 2024 a été validé. Les soldes
    // reportés de 2025 reprennent bien la clôture de 2024, restée à 999 €.
    const d = { ecritures: apport(2023), soldesReportes: [...ouvrir('2024-01-01', 999), ...ouvrir('2025-01-01', 999)] }
    expect(point(d, dans([2023, 2024]))?.nb).toBe(0)
    // 2024 pas encore validé : c'est lui que la validation réclame ensuite, et son ouverture ne reprend pas la clôture de 2023.
    expect(point(d, dans([2023]))?.nb).toBe(1)
  })

  it('l’exercice qui suit le dernier validé se juge même s’il n’est pas clos : l’écart se voit dès qu’il existe', () => {
    const d = { ...apresLa2024, soldesReportes: ouvrir('2025-01-01', 1000.01) }
    expect(point(d, { ...dans([2024]), anneeCourante: 2025, aujourdHui: '2025-06-15' })?.nb).toBe(1)
  })

  it('se tait sur une lecture partielle — et ne dit jamais « aucun écart » de ce qu’il n’a pas lu en entier', () => {
    const d = { ...apresLa2024, soldesReportes: ouvrir('2025-01-01', 1000.01) }
    expect(point({ ...d, entreesDeLOuvertureIncompletes: 'lecture interrompue après 500 lignes : permission denied' })?.nb).toBe(0)
    expect(point(d)?.nb).toBe(1)
  })

  it('un 401 qui porte deux fournisseurs, une créance et une dette, concorde : les pièces des deux piles sont celles du préalable', () => {
    // Une société en engagement. 401 : Alpha payé 150 pour 100 (50 D, une créance), Beta 300 non payé (300 C), l'une des pièces
    // validée et l'autre à valider : les deux piles sont données à la confrontation, comme au préalable de la validation (le tiers
    // d'une pièce ne change ni un compte ni une rubrique en écart, mais l'entrée est celle de l'onglet Bilan).
    const societe = { mode: 'engagement' as const, compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
    const pieceDe = (id: string, tiers: string, statut: 'validee' | 'a_valider'): Piece => ({
      id, dossier_id: 'd1', uploaded_by: null, source: 'upload', storage_path: `d1/${id}.pdf`, nom_fichier: `${id}.pdf`, storage_hash: null,
      date_piece: '2025-02-01', tiers, montant_ht: null, montant_tva: null, montant_ttc: 100, devise: 'EUR', montant_devise: null,
      taux_change: null, conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat', statut, 
      confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null, identite_numero: null,
      identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, part_personnelle_centimes: null, vente_hors_des_factures: false, created_at: '2025-02-01T09:00:00Z',
      updated_at: '2025-02-01T09:00:00Z',
    })
    const ligne = (id: string, date: string, compte: string, sens: 'debit' | 'credit', montant: number, pieceId: string | null = null) =>
      ({ ...ecriture(id, date, compte, sens), montant, piece_id: pieceId })
    const ecritures = [
      ligne('b1', '2025-01-02', COMPTE_BANQUE, 'debit', 1000), ligne('b2', '2025-01-02', '101000', 'credit', 1000),
      ligne('c1', '2025-02-01', '606000', 'debit', 100, 'pa'), ligne('c2', '2025-02-01', '401000', 'credit', 100, 'pa'),
      ligne('c3', '2025-02-15', '401000', 'debit', 150, 'pa'), ligne('c4', '2025-02-15', COMPTE_BANQUE, 'credit', 150, 'pa'),
      ligne('c5', '2025-03-01', '606000', 'debit', 300, 'pb'), ligne('c6', '2025-03-01', '401000', 'credit', 300, 'pb'),
    ]
    const d = {
      ecritures, piecesValidees: [pieceDe('pa', 'Alpha Essai', 'validee')], piecesAValider: [pieceDe('pb', 'Beta Essai', 'a_valider')],
      soldesReportes: [
        reporte('t1', '2026-01-01', '101000', 'credit', 1000), reporte('t2', '2026-01-01', '129000', 'debit', 400),
        reporte('t3', '2026-01-01', '401000', 'credit', 250), reporte('t4', '2026-01-01', COMPTE_BANQUE, 'debit', 850),
      ],
    }
    const contexte = { ...dans([2025]), modele: societe, anneeCourante: 2027, aujourdHui: '2027-03-15' }
    expect(point(d, contexte)?.nb).toBe(0)
  })

  it('N−1 ouvert par une balance reprise : sa clôture part de la reprise, que la Vue d’ensemble lit', () => {
    // 2024 s'ouvre par la balance reprise du 1er janvier (1 000 € en banque face au capital), sans autre écriture, et 2024 est
    // validé : sa clôture est la reprise, et les soldes reportés de 2025 la reprennent. Sans la reprise, 2024 serait un exercice
    // sans ouverture ni mouvement, et 2025 s'ouvrirait sur 1 000 € que rien ne précède.
    const ligne = (id: string, compte: string, sens: 'debit' | 'credit'): ANouveau => ({
      id, dossier_id: 'd1', date: '2024-01-01', compte, compte_origine: compte.slice(0, 3), libelle: `Compte ${compte}`, sens, montant: 1000,
      source_nom: 'balance.csv', source_empreinte: 'a'.repeat(64), ...A_NOUVEAU_NON_VALIDE, created_at: '2024-02-01T00:00:00Z',
    })
    const reprise = [ligne('r1', COMPTE_BANQUE, 'debit'), ligne('r2', '101000', 'credit')]
    expect(point({ aNouveaux: reprise, soldesReportes: ouvrir('2025-01-01', 1000) })?.nb).toBe(0)
    expect(point({ aNouveaux: reprise, soldesReportes: ouvrir('2025-01-01', 1000.01) })?.nb).toBe(1)
  })

  it('juge sur le modèle du dossier : en engagement, la perte d’une société reste au 129000', () => {
    // La clôture de 2024 d'une société en engagement : un achat de 120 € à crédit, donc une perte de 120 € et une dette de 120 €.
    const engagement = { mode: 'engagement' as const, compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
    const achat = [
      { ...ecriture('x1', '2024-06-01', '606100', 'debit'), montant: 120 }, { ...ecriture('x2', '2024-06-01', '401000', 'credit'), montant: 120 },
    ]
    const juste = [
      reporte('s1', '2025-01-01', '129000', 'debit', 120), reporte('s2', '2025-01-01', '401000', 'credit', 120),
    ]
    expect(point({ ecritures: achat, soldesReportes: juste }, { ...dans([2024]), modele: engagement })?.nb).toBe(0)
    // La même ouverture, jugée comme celle d'une entreprise individuelle (trésorerie) : la perte irait au capital, 101000.
    expect(point({ ecritures: achat, soldesReportes: juste })?.nb).toBe(1)
  })
})

// LA CAISSE DANS LA VUE D'ENSEMBLE (ligne 26.6, étape C3b ; lib/controlesDeLaCaisse.ts) : quatre points, qui ne paraissent que
// sur une caisse lue — absente (le drapeau baissé), la liste est celle d'hier, point pour point. Chacun dans ses deux sens,
// tu sur une lecture partielle. Des jeux FICTIFS.
describe('pointsDeLaChecklist — la caisse (étape C3b)', () => {
  const HONORAIRES: Categorie = {
    id: 'k-hono', dossier_id: 'd1', code: 'honoraires', libelle: 'Honoraires', compte_comptable: '706000', poste_2035: 'Recettes encaissées',
    ordre: 1, created_at: '2026-01-01T00:00:00Z',
  } as Categorie
  const operation = (o: Partial<OperationCaisse>): OperationCaisse => ({
    id: 'o', dossier_id: 'd1', genre: 'apport', date: '2026-03-02', montant: 50, categorie_id: null, taux_tva: null,
    encaissements_du_jour: null, piece_id: null, origine: 'cabinet', remplace_id: null, cree_le: '2026-03-02T18:00:00Z',
    cree_par: null, retire_le: null, retire_par: null, ...o,
  })
  const lignesDe = (o: OperationCaisse): EcritureBrouillon[] => ecritureDeLOperation({
    genre: o.genre as 'apport', date: o.date, montant: o.montant, taux_tva: null,
    categorie: o.categorie_id ? { libelle: HONORAIRES.libelle, compte_comptable: HONORAIRES.compte_comptable } : null,
  }, CONTEXTE.modele).map((l, i) => ({
    id: `${o.id}-${i}`, dossier_id: 'd1', piece_id: null, ligne_bancaire_id: null, date: o.date, compte: l.compte, libelle: l.libelle,
    montant: l.montant, sens: l.sens, statut: 'proposee', created_at: '2026-03-02T18:00:00Z', immobilisation_id: null, vehicule_id: null,
    declaration_tva_id: null, cotisation_id: null, encaissement_id: null, facture_id: null, ...NON_VALIDEE, operation_caisse_id: o.id,
  }))
  const caisseLue = (operations: OperationCaisse[], o: Partial<CaisseLue> = {}): CaisseLue =>
    ({ dossierId: 'd1', enBase: true, lignes: operations, complete: true, motif: null, ...o })
  const A = operation({ id: 'a1', montant: 50 })
  const IDS = ['caisse-a-reprendre', 'caisse-negative', 'recettes-de-caisse-a-revoir', 'versements-especes-en-recette']
  const tous = (d: Partial<DonneesDeLaChecklist>, c: ContexteDeLaChecklist = CONTEXTE) => pointsDeLaChecklist(donnees(d), c).tousLesPointsATraiter
  const nb = (d: Partial<DonneesDeLaChecklist>, id: string, c: ContexteDeLaChecklist = CONTEXTE) => tous(d, c).find((p) => p.id === id)?.nb

  it('NEUTRE : la caisse absente n’ajoute aucun point — la liste est celle d’hier, au caractère près', () => {
    // L'état d'aujourd'hui, écrit : la migration `paiement_par_la_caisse` pas en base (étape C9b ; levé, la caisse lue y ajoute
    // le point du mouvement d'avant l'ouverture — le cas suivant).
    drapeau.leve = false
    const avant = tous({ lignes: [ligne({ statut: 'non_rapprochee' })] })
    expect(avant.some((p) => IDS.includes(p.id))).toBe(false)
    // Lue, les quatre paraissent, à zéro quand tout tient — et les autres points ne changent pas d'un caractère.
    const apres = tous({ lignes: [ligne({ statut: 'non_rapprochee' })], caisse: caisseLue([]) })
    expect(apres.filter((p) => IDS.includes(p.id)).map((p) => [p.id, p.nb, p.severite])).toEqual([
      ['caisse-a-reprendre', 0, 'erreur'], ['caisse-negative', 0, 'erreur'], ['recettes-de-caisse-a-revoir', 0, 'erreur'],
      ['versements-especes-en-recette', 0, 'attention'],
    ])
    expect(apres.filter((p) => !IDS.includes(p.id))).toEqual(avant)
  })

  // Et, depuis la relecture du 01/11/2026, les deux points du paiement d'une pièce : le paiement que sa pièce contredit depuis
  // (« erreur », repris par la validation) et la pièce à valider qu'un paiement cite (« attention »).
  it('NEUTRE, la migration en base : la caisse lue ajoute aussi le mouvement d’avant l’ouverture et les deux points du paiement, et rien d’autre', () => {
    drapeau.leve = true
    const avant = tous({ lignes: [ligne({ statut: 'non_rapprochee' })] })
    const apres = tous({ lignes: [ligne({ statut: 'non_rapprochee' })], caisse: caisseLue([]) })
    const ids = [...IDS, 'caisse-mouvements-avant-ouverture', 'caisse-paiements-a-retirer', 'pieces-a-valider-payees-par-la-caisse']
    expect(apres.filter((p) => ids.includes(p.id)).map((p) => [p.id, p.nb, p.severite])).toEqual([
      ['caisse-a-reprendre', 0, 'erreur'], ['caisse-negative', 0, 'erreur'], ['caisse-mouvements-avant-ouverture', 0, 'erreur'],
      ['recettes-de-caisse-a-revoir', 0, 'erreur'], ['caisse-paiements-a-retirer', 0, 'erreur'],
      ['versements-especes-en-recette', 0, 'attention'], ['pieces-a-valider-payees-par-la-caisse', 0, 'attention'],
    ])
    expect(apres.filter((p) => !ids.includes(p.id))).toEqual(avant)
  })

  // L'ÉTAPE C4 : le point « postes-manquants » compte la catégorie sans poste 2035 qu'une recette de caisse range — Clôture la
  // compte déjà (`recettesDeCaisseSansPoste`) : la 2035 ne la compterait nulle part, et la Vue d'ensemble se taisait.
  it('postes-manquants : la catégorie sans poste d’une recette de caisse compte — une seule fois, comme celle d’un mouvement', () => {
    const sansPoste: Categorie = { ...HONORAIRES, poste_2035: null }
    const recette = operation({ id: 'r1', genre: 'recette', montant: 85, categorie_id: sansPoste.id, encaissements_du_jour: [] })
    const autre = operation({ id: 'r2', genre: 'recette', date: '2026-03-03', montant: 40, categorie_id: sansPoste.id, encaissements_du_jour: [] })
    const lue = (operations: OperationCaisse[]) => ({ categories: [sansPoste], caisse: caisseLue(operations) })
    expect(nb(lue([recette]), 'postes-manquants')).toBe(1)
    expect(nb(lue([recette, autre]), 'postes-manquants')).toBe(1)
    // Un poste renseigné, un apport sans catégorie, une recette retirée ou remplacée : rien à compléter.
    expect(nb({ categories: [HONORAIRES], caisse: caisseLue([recette]) }, 'postes-manquants')).toBe(0)
    expect(nb(lue([A]), 'postes-manquants')).toBe(0)
    expect(nb(lue([{ ...recette, retire_le: '2026-03-04T08:00:00Z' }]), 'postes-manquants')).toBe(0)
    expect(nb(lue([{ ...recette, retire_le: '2026-03-04T08:00:00Z' }, { ...autre, remplace_id: 'r1' }]), 'postes-manquants')).toBe(1)
  })

  it('postes-manquants, NEUTRE : la caisse absente, ou lue en partie, laisse le point tel qu’il était', () => {
    const sansPoste: Categorie = { ...HONORAIRES, poste_2035: null }
    const recette = operation({ id: 'r1', genre: 'recette', montant: 85, categorie_id: sansPoste.id, encaissements_du_jour: [] })
    expect(nb({ categories: [sansPoste] }, 'postes-manquants')).toBe(0)
    expect(nb({ categories: [sansPoste], caisse: caisseLue([recette], { complete: false, motif: '500 lues sur 900' }) }, 'postes-manquants')).toBe(0)
  })

  it('caisse-a-reprendre : l’écriture manque ; à jour, rien ; ce que la frontière fige, rien', () => {
    expect(nb({ caisse: caisseLue([A]), ecritures: lignesDe(A) }, 'caisse-a-reprendre')).toBe(0)
    const p = tous({ caisse: caisseLue([A]) }).find((x) => x.id === 'caisse-a-reprendre')!
    expect([p.nb, p.cible, p.severite]).toEqual([1, 'caisse', 'erreur'])
    expect(p.detail!.replace(/[\u00a0\u202f]/g, ' ')).toBe('le 02/03/2026, apport de 50,00 € (écriture absente).')
    expect(nb({ caisse: caisseLue([A]) }, 'caisse-a-reprendre', { ...CONTEXTE, frontiere: '2026-12-31' })).toBe(0)
  })

  // ERP-001 (comparaison n° 2, 04/12/2026 ; lib/caisseDUnRedevable.ts) : les jours de recettes en espèces d'un dossier redevable.
  it('caisse-d-un-dossier-redevable : une attention vers la caisse, muette hors du statut, en partie ou figée', () => {
    const r1 = operation({ id: 'r1', genre: 'recette', date: '2026-03-02', montant: 85, encaissements_du_jour: [] })
    const r2 = operation({ id: 'r2', genre: 'recette', date: '2026-03-02', montant: 15, encaissements_du_jour: [] })
    const r3 = operation({ id: 'r3', genre: 'recette', date: '2026-04-10', montant: 40, encaissements_du_jour: [] })
    const p = tous({ caisse: caisseLue([r1, r2, r3, A]) }).find((x) => x.id === 'caisse-d-un-dossier-redevable')!
    expect([p.nb, p.cible, p.severite, p.exercice]).toEqual([2, 'caisse', 'attention', undefined])
    expect(p.detail).toContain('CGI, art. 286, I, 3° bis')
    expect(nb({ caisse: caisseLue([r1, r3]) }, 'caisse-d-un-dossier-redevable', { ...CONTEXTE, statutTva: 'exonere' })).toBe(0)
    expect(nb({ caisse: caisseLue([r1, r3]) }, 'caisse-d-un-dossier-redevable', { ...CONTEXTE, statutTva: 'franchise' })).toBe(0)
    expect(nb({ caisse: caisseLue([r1, r3], { complete: false, motif: '2 lues sur 3' }) }, 'caisse-d-un-dossier-redevable')).toBe(0)
    expect(nb({ caisse: caisseLue([r1, r3]) }, 'caisse-d-un-dossier-redevable', { ...CONTEXTE, frontiere: '2026-03-31' })).toBe(1)
    expect(nb({}, 'caisse-d-un-dossier-redevable')).toBe(0)
  })

  it('caisse-negative : le jour et le solde, un point qui ne compte rien', () => {
    const P = operation({ id: 'p1', genre: 'prelevement', date: '2026-03-05', montant: 80 })
    const p = tous({ caisse: caisseLue([A, P]), ecritures: [...lignesDe(A), ...lignesDe(P)] }).find((x) => x.id === 'caisse-negative')!
    expect([p.nb, p.sansNombre, p.severite, p.cible, p.action]).toEqual([1, true, 'erreur', 'caisse', 'Voir la caisse'])
    expect(p.label.replace(/[\u00a0\u202f]/g, ' ')).toBe('La caisse est négative le 05/03/2026 (−30,00 €) — son solde est débiteur ou nul')
    expect(nb({ caisse: caisseLue([A, { ...P, montant: 50 }]) }, 'caisse-negative')).toBe(0)
  })

  it('recettes-de-caisse-a-revoir : un encaissement en espèces de son jour enregistré depuis, dans un dossier basculé', () => {
    const R = operation({ id: 'r1', genre: 'recette', date: '2026-03-12', montant: 120, categorie_id: HONORAIRES.id, encaissements_du_jour: [] })
    const ventes = (encaissements: unknown[]): LectureDesVentesDuReleve => ({
      dossierId: 'd1', etat: 'lue',
      sources: { dossierId: 'd1', factures: [{ id: 'f1', numero: 'F2026-0012', source_de_la_vente: true }], encaissements, mouvements: [], exemplaires: [] },
    } as unknown as LectureDesVentesDuReleve)
    const especes = { id: 'e1', facture_id: 'f1', date_encaissement: '2026-03-12', montant: 30, moyen: 'especes', ligne_bancaire_id: null, annule_id: null, retire_le: null }
    const d = { caisse: caisseLue([R]), categories: [HONORAIRES], ecritures: lignesDe(R) }
    const p = tous({ ...d, ventesFacturees: ventes([especes]) }).find((x) => x.id === 'recettes-de-caisse-a-revoir')!
    expect([p.nb, p.cible, p.action]).toEqual([1, 'caisse', 'Voir la caisse'])
    expect(p.detail!.replace(/[\u00a0\u202f]/g, ' ')).toBe('le 12/03/2026, recette de 120,00 € (F2026-0012).')
    expect(nb({ ...d, ventesFacturees: ventes([]) }, 'recettes-de-caisse-a-revoir')).toBe(0)
    // Les ventes facturées lues en partie : ce point et la caisse négative se taisent, sous leur bandeau ; « à reprendre » reste.
    const partielles: LectureDesVentesDuReleve = { dossierId: 'd1', etat: 'incomplete', motif: 'les encaissements' }
    expect(nb({ ...d, ventesFacturees: partielles }, 'recettes-de-caisse-a-revoir')).toBe(0)
    expect(nb({ caisse: caisseLue([A]), ventesFacturees: partielles }, 'caisse-a-reprendre')).toBe(1)
    // Même une recette qui a reconnu des espèces, que la lecture partielle ne montre plus ; même une caisse négative.
    const reconnue = { ...R, encaissements_du_jour: ['e1'] }
    expect(nb({ caisse: caisseLue([reconnue]), categories: [HONORAIRES], ecritures: lignesDe(reconnue), ventesFacturees: partielles }, 'recettes-de-caisse-a-revoir')).toBe(0)
    expect(nb({ caisse: caisseLue([reconnue]), categories: [HONORAIRES], ecritures: lignesDe(reconnue), ventesFacturees: ventes([]) }, 'recettes-de-caisse-a-revoir')).toBe(1)
    const P = operation({ id: 'p1', genre: 'prelevement', date: '2026-03-05', montant: 80 })
    expect(nb({ caisse: caisseLue([A, P]), ecritures: [...lignesDe(A), ...lignesDe(P)], ventesFacturees: partielles }, 'caisse-negative')).toBe(0)
    expect(nb({ caisse: caisseLue([A, P]), ecritures: [...lignesDe(A), ...lignesDe(P)], ventesFacturees: ventes([]) }, 'caisse-negative')).toBe(1)
  })

  it('versements-especes-en-recette : un crédit libellé « VERSEMENT ESPECES » rangé en recette, dans un dossier qui tient une caisse', () => {
    const versement = ligne({ id: 'v1', date: '2026-03-14', montant: 400, libelle: 'VERSEMENT ESPECES', statut: 'rapprochee', categorie_id: HONORAIRES.id })
    const d = { categories: [HONORAIRES], lignes: [versement], caisse: caisseLue([A]), ecritures: lignesDe(A) }
    const p = tous(d).find((x) => x.id === 'versements-especes-en-recette')!
    expect([p.nb, p.cible, p.severite]).toEqual([1, 'banque', 'attention'])
    expect(p.detail!.replace(/[\u00a0\u202f]/g, ' ')).toBe('Dans Banque, filtre « Rapprochés » : le 14/03/2026, 400,00 € (VERSEMENT ESPECES). Un versement se remet à '
      + 'traiter, puis se classe sur la caisse.')
    // Sans opération vivante, aucune caisse : le symptôme ne se dit pas.
    expect(nb({ ...d, caisse: caisseLue([{ ...A, retire_le: '2026-03-03T10:00:00Z' }]), ecritures: [] }, 'versements-especes-en-recette')).toBe(0)
    expect(nb({ ...d, lignes: [{ ...versement, libelle: 'VIR CPAM', libelle_brut: 'VIR CPAM' }] }, 'versements-especes-en-recette')).toBe(0)
  })

  // C6-Q1 (réponse du cabinet du 31/10/2026) : un dossier basculé tient une caisse dès qu'un encaissement en espèces d'une de ses
  // factures sources y entre — même sans aucune opération saisie : le symptôme se dit alors.
  it('versements-especes-en-recette, C6-Q1 : les espèces d’une facture source disent la caisse, sans aucune opération', () => {
    const versement = ligne({ id: 'v1', date: '2026-03-14', montant: 400, libelle: 'VERSEMENT ESPECES', statut: 'rapprochee', categorie_id: HONORAIRES.id })
    const ventes = (encaissements: unknown[]): LectureDesVentesDuReleve => ({
      dossierId: 'd1', etat: 'lue',
      sources: { dossierId: 'd1', factures: [{ id: 'f1', numero: 'F2026-0012', source_de_la_vente: true }], encaissements, mouvements: [], exemplaires: [] },
    } as unknown as LectureDesVentesDuReleve)
    const especes = (o: object = {}) => ({
      id: 'e1', facture_id: 'f1', date_encaissement: '2026-03-12', montant: 30, moyen: 'especes', ligne_bancaire_id: null, annule_id: null,
      retire_le: null, ...o,
    })
    const d = { categories: [HONORAIRES], lignes: [versement], caisse: caisseLue([]) }
    expect(nb({ ...d, ventesFacturees: ventes([especes()]) }, 'versements-especes-en-recette')).toBe(1)
    // NEUTRE : aucune espèce, des espèces rattachées à un crédit, ou retirées — aucune caisse, rien ne se dit.
    expect(nb({ ...d, ventesFacturees: ventes([]) }, 'versements-especes-en-recette')).toBe(0)
    expect(nb({ ...d, ventesFacturees: ventes([especes({ ligne_bancaire_id: 'm1' })]) }, 'versements-especes-en-recette')).toBe(0)
    expect(nb({ ...d, ventesFacturees: ventes([especes({ retire_le: '2026-03-13T10:00:00Z' })]) }, 'versements-especes-en-recette')).toBe(0)
    // Les ventes lues en partie : peut-être, que la Vue d'ensemble tait.
    const partielles: LectureDesVentesDuReleve = { dossierId: 'd1', etat: 'incomplete', motif: 'les encaissements' }
    expect(nb({ ...d, ventesFacturees: partielles }, 'versements-especes-en-recette')).toBe(0)
  })

  // LA RELECTURE DU 31/10/2026 : la caisse qui n'existe encore que par la reprise ou le relevé est tenue — le point se dit dès
  // l'import du relevé, avant la première opération saisie (hier, il attendait cette opération).
  it('versements-especes-en-recette, la relecture : la caisse reprise, ou un mouvement classé sur elle, sans aucune opération', () => {
    const versement = ligne({ id: 'v1', date: '2026-03-14', montant: 400, libelle: 'VERSEMENT ESPECES', statut: 'rapprochee', categorie_id: HONORAIRES.id })
    const reprise = (compte: string, montant = 300): ANouveau => ({
      id: 'an1', dossier_id: 'd1', date: '2026-01-01', compte, compte_origine: compte.slice(0, 3), libelle: 'Reprise', sens: 'debit',
      montant, source_nom: 'balance.csv', source_empreinte: 'x', created_at: '2026-01-01T00:00:00Z', compte_lib: null, ecriture_lib: null,
    })
    const d = { categories: [HONORAIRES], lignes: [versement], caisse: caisseLue([]) }
    expect(nb({ ...d, aNouveaux: [reprise(PLAN_PAR_DEFAUT.caisse)] }, 'versements-especes-en-recette')).toBe(1)
    const retrait = ligne({ id: 'dab', date: '2026-03-02', montant: -80, libelle: 'RETRAIT DAB', statut: 'rapprochee', compte_bilan: PLAN_PAR_DEFAUT.caisse })
    expect(nb({ ...d, lignes: [versement, retrait] }, 'versements-especes-en-recette')).toBe(1)
    // NEUTRE : une reprise sans espèces, un solde repris nul, rien sur la caisse — aucune caisse, rien ne se dit.
    expect(nb({ ...d, aNouveaux: [reprise('512000')] }, 'versements-especes-en-recette')).toBe(0)
    expect(nb({ ...d, aNouveaux: [reprise(PLAN_PAR_DEFAUT.caisse, 0)] }, 'versements-especes-en-recette')).toBe(0)
    expect(nb(d, 'versements-especes-en-recette')).toBe(0)
    // Une entrée de la caisse pas lue en entier : les quatre se taisent, la reprise n'y change rien.
    expect(nb({ ...d, aNouveaux: [reprise(PLAN_PAR_DEFAUT.caisse)], entreesDeLaCaisseIncompletes: 'la reprise : coupée' },
      'versements-especes-en-recette')).toBe(0)
    // La caisse absente : le point ne paraît pas.
    expect(nb({ ...d, aNouveaux: [reprise(PLAN_PAR_DEFAUT.caisse)], caisse: CAISSE_PAS_EN_BASE }, 'versements-especes-en-recette')).toBeUndefined()
  })

  it('lue en partie, ou une de ses entrées : les quatre se taisent', () => {
    const incompletes = tous({ caisse: caisseLue([A], { complete: false, motif: 'coupée' }) })
    expect(incompletes.some((p) => IDS.includes(p.id))).toBe(false)
    const entree = tous({ caisse: caisseLue([A]), entreesDeLaCaisseIncompletes: 'le brouillon : 1 000 lues sur 1 200' })
    expect(entree.filter((p) => IDS.includes(p.id)).map((p) => p.nb)).toEqual([0, 0, 0, 0])
  })
})

// LE PAIEMENT D'UNE PIÈCE PAR LA CAISSE, DANS LA VUE D'ENSEMBLE (ligne 26.6, étape C9b) : `caisse-a-reprendre` compte la
// contrepartie qui manque ; une caisse lue en partie ne fait paraître aucune pièce payée en espèces « à régénérer », ni « en
// attente de rapprochement » ; un mouvement d'avant l'ouverture classé sur la caisse se dit, à retirer. Le drapeau baissé, rien
// de tout cela. Données FICTIVES : un dossier non assujetti, une fourniture de 50 € payée en espèces le 12/03/2026.
describe('pointsDeLaChecklist : le paiement d’une pièce par la caisse (C9b)', () => {
  const C: ContexteDeLaChecklist = { ...CONTEXTE, assujettiTva: false, statutTva: 'exonere' }
  const CAISSE = PLAN_PAR_DEFAUT.caisse
  const FOURNITURES: Categorie = { id: 'c-fourn', dossier_id: null, code: 'fournitures', libelle: 'Fournitures', ordre: 2, compte_comptable: '606400', poste_2035: 'Achats' }
  const piece = (o: Partial<Piece> = {}): Piece => ({
    id: 'x', dossier_id: 'd1', uploaded_by: null, source: 'upload', storage_path: 'd1/x.pdf', nom_fichier: 'x.pdf', storage_hash: null,
    date_piece: '2026-03-10', tiers: 'Papeterie fictive', montant_ht: null, montant_tva: null, montant_ttc: 50, devise: 'EUR', montant_devise: null,
    taux_change: null, conversion_source: null, categorie_id: 'c-fourn', sous_dossier_id: null, type_piece: 'achat', statut: 'validee',
    confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null, identite_numero: null,
    identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, part_personnelle_centimes: null, vente_hors_des_factures: false,
    created_at: '2026-03-10T09:00:00Z', updated_at: '2026-03-10T09:00:00Z', ...o,
  })
  const ecriture = (o: Partial<EcritureBrouillon>): EcritureBrouillon => ({
    id: 'e', dossier_id: 'd1', piece_id: 'x', ligne_bancaire_id: null, date: '2026-03-12', compte: '606400', libelle: 'Papeterie fictive',
    montant: 50, sens: 'debit', statut: 'proposee', created_at: '2026-03-12T10:00:00Z', immobilisation_id: null, vehicule_id: null,
    declaration_tva_id: null, cotisation_id: null, encaissement_id: null, facture_id: null, operation_caisse_id: null, ...NON_VALIDEE, ...o,
  })
  const operation = (o: Partial<OperationCaisse>): OperationCaisse => ({
    id: 'o', dossier_id: 'd1', genre: 'apport', date: '2026-03-01', montant: 200, categorie_id: null, taux_tva: null,
    encaissements_du_jour: null, piece_id: null, origine: 'cabinet', remplace_id: null, cree_le: '2026-03-01T18:00:00Z',
    cree_par: null, retire_le: null, retire_par: null, ...o,
  })
  const APPORT = operation({ id: 'ap' })
  const APPORT_ECRIT = ecritureDeLOperation({ genre: 'apport', date: '2026-03-01', montant: 200, taux_tva: null, categorie: null }, C.modele)
    .map((l, i) => ecriture({ id: `ap-${i}`, piece_id: null, date: '2026-03-01', compte: l.compte, sens: l.sens, montant: l.montant, operation_caisse_id: 'ap' }))
  const PAYE = operation({ id: 'pa', genre: 'paiement', date: '2026-03-12', montant: -50, piece_id: 'x' })
  const CHARGE = ecriture({ id: 'c1' })
  const CONTREPARTIE = ecriture({ id: 'k1', compte: CAISSE, sens: 'credit', operation_caisse_id: 'pa' })
  const caisseLue = (operations: OperationCaisse[], o: Partial<CaisseLue> = {}): CaisseLue =>
    ({ dossierId: 'd1', enBase: true, lignes: operations, complete: true, motif: null, ...o })
  const base = (o: Partial<DonneesDeLaChecklist> = {}): Partial<DonneesDeLaChecklist> => ({
    piecesValidees: [piece()], categories: [FOURNITURES], caisse: caisseLue([APPORT, PAYE]), ecritures: [...APPORT_ECRIT, CHARGE, CONTREPARTIE], ...o,
  })
  const tous = (d: Partial<DonneesDeLaChecklist>) => pointsDeLaChecklist(donnees(d), C).tousLesPointsATraiter
  const nb = (d: Partial<DonneesDeLaChecklist>, id: string) => tous(d).find((p) => p.id === id)?.nb

  it('levé, la caisse lue : la pièce payée en espèces et écrite avec sa contrepartie n’est ni à régénérer, ni en attente, ni à reprendre', () => {
    drapeau.leve = true
    for (const id of ['desynchronisees', 'sans-contrepartie', 'caisse-a-reprendre', 'montant-suspect', 'pieces-payees-en-partie']) {
      expect(nb(base(), id), id).toBe(0)
    }
  })

  it('levé : caisse-a-reprendre compte le paiement d’une pièce écrite dont la contrepartie manque, et nomme son remède', () => {
    drapeau.leve = true
    const p = tous(base({ ecritures: [...APPORT_ECRIT, CHARGE] })).find((x) => x.id === 'caisse-a-reprendre')!
    expect([p.nb, p.cible, p.severite]).toEqual([1, 'caisse', 'erreur'])
    expect(p.detail).toMatch(/paiement de 50,00.€ \(contrepartie absente des écritures de sa pièce : les régénérer, dans l’onglet Écritures\)\.$/)
    expect(p.label).toMatch(/pour le paiement d’une pièce, à régénérer avec ses écritures$/)
  })

  it('le drapeau baissé : aucun paiement compté, le libellé d’hier', () => {
    drapeau.leve = false
    const p = tous(base({ ecritures: [...APPORT_ECRIT, CHARGE] })).find((x) => x.id === 'caisse-a-reprendre')!
    expect(p.nb).toBe(0)
    expect(p.label).toBe('opération de caisse dont l’écriture manque, ne suit plus l’opération ou ne peut plus s’écrire — à retirer et saisir de nouveau')
  })

  it('levé, la caisse lue EN PARTIE : la pièce payée en espèces ne paraît ni à régénérer, ni en attente, ni introuvable en banque', () => {
    drapeau.leve = true
    const partielle = base({ caisse: caisseLue([APPORT, PAYE], { complete: false, motif: '1 lue sur 2' }), entreesDeLaCaisseIncompletes: '1 lue sur 2' })
    expect(nb(partielle, 'desynchronisees')).toBe(0)
    expect(nb(partielle, 'sans-contrepartie')).toBe(0)
    expect(nb(partielle, 'montant-suspect')).toBe(0)
    expect(nb(partielle, 'pieces-payees-en-partie')).toBe(0)
    // Écrite AVANT son paiement (sans contrepartie) : ni « en attente de rapprochement » — témoin, la caisse absente le dit.
    const sansContrepartie = { ...partielle, ecritures: [...APPORT_ECRIT, CHARGE] }
    expect(nb(sansContrepartie, 'sans-contrepartie')).toBe(0)
    expect(nb({ ...sansContrepartie, caisse: CAISSE_PAS_EN_BASE, entreesDeLaCaisseIncompletes: null }, 'sans-contrepartie')).toBe(1)
    // Payée en partie par la banque, le reste en espèces : la banque seule la ferait paraître payée en partie.
    const banque = ligne({ id: 'm1', statut: 'rapprochee', piece_id: 'x', montant: -20, date: '2026-03-12' })
    const enDeux = { ...partielle, lignes: [banque], caisse: caisseLue([APPORT, { ...PAYE, montant: -30 }], { complete: false, motif: '1 lue sur 2' }) }
    expect(nb(enDeux, 'pieces-payees-en-partie')).toBe(0)
    expect(nb({ ...enDeux, caisse: CAISSE_PAS_EN_BASE, entreesDeLaCaisseIncompletes: null }, 'pieces-payees-en-partie')).toBe(1)
    expect(nb({ ...enDeux, caisse: caisseLue([APPORT, { ...PAYE, montant: -30 }]), entreesDeLaCaisseIncompletes: null }, 'pieces-payees-en-partie')).toBe(0)
    // Le témoin : la même écriture, le paiement retiré et la caisse lue en entier — la contrepartie ne suit plus, « à régénérer ».
    expect(nb(base({ caisse: caisseLue([APPORT, { ...PAYE, retire_le: '2026-03-13T00:00:00Z' }]) }), 'desynchronisees')).toBe(1)
    // Une autre pièce, que la caisse ne touche pas et qui est à régénérer, le reste : seule la pièce payée en espèces se tait.
    const autre = piece({ id: 'y', montant_ttc: 70 })
    const ecritAutre = ecriture({ id: 'c2', piece_id: 'y', montant: 60 })
    expect(nb({ ...partielle, piecesValidees: [piece(), autre], ecritures: [...APPORT_ECRIT, CHARGE, CONTREPARTIE, ecritAutre] }, 'desynchronisees')).toBe(1)
  })

  it('le mouvement d’avant l’ouverture classé sur la caisse : levé, un point en erreur vers Banque ; baissé, absent de la liste', () => {
    const reprise: ANouveau = {
      id: 'an', dossier_id: 'd1', date: '2026-01-01', compte: CAISSE, compte_origine: '530', libelle: 'Caisse', sens: 'debit', montant: 300,
      source_nom: 'balance.csv', source_empreinte: 'x', created_at: '2026-01-02T00:00:00Z', ...A_NOUVEAU_NON_VALIDE,
    }
    const dab = ligne({ id: 'dab', date: '2025-12-20', montant: -100, libelle: 'RETRAIT DAB', statut: 'rapprochee', compte_bilan: CAISSE })
    const d = { aNouveaux: [reprise], lignes: [dab], caisse: caisseLue([]) }
    drapeau.leve = true
    const p = tous(d).find((x) => x.id === 'caisse-mouvements-avant-ouverture')!
    expect([p.nb, p.cible, p.severite]).toEqual([1, 'banque', 'erreur'])
    expect(p.detail!.split(String.fromCharCode(0xa0)).join(' ').split(String.fromCharCode(0x202f)).join(' '))
      .toBe('le 20/12/2025, -100,00 € (RETRAIT DAB). Dans Banque, filtre « Rapprochés » : sa fiche le remet à traiter.')
    expect(nb({ ...d, lignes: [{ ...dab, date: '2026-01-02' }] }, 'caisse-mouvements-avant-ouverture')).toBe(0)
    // La caisse lue en partie : il se tait.
    expect(nb({ ...d, entreesDeLaCaisseIncompletes: 'la reprise : coupée' }, 'caisse-mouvements-avant-ouverture')).toBe(0)
    drapeau.leve = false
    expect(tous(d).some((x) => x.id === 'caisse-mouvements-avant-ouverture')).toBe(false)
  })

  // LA RELECTURE DU 01/11/2026. Le défaut 1 : la pièce à valider qu'un paiement cite, en « attention », vers Justificatifs.
  it('la pièce à valider qu’un paiement par la caisse cite : levé, un point en attention qui nomme le paiement ; baissé, absent', () => {
    const aValider = piece({ statut: 'a_valider', date_piece: '2025-12-20' })
    const d = { piecesAValider: [aValider], categories: [FOURNITURES], caisse: caisseLue([APPORT, PAYE]), ecritures: APPORT_ECRIT }
    drapeau.leve = true
    const p = tous(d).find((x) => x.id === 'pieces-a-valider-payees-par-la-caisse')!
    expect([p.nb, p.cible, p.severite, p.action]).toEqual([1, 'pieces', 'attention', 'Valider ces pièces'])
    expect(p.detail!.replace(/[\u00a0\u202f]/g, ' ')).toMatch(/^Payée par la caisse : une pièce du 20\/12\/2025, payée en espèces le 12\/03\/2026 \(50,00 €\)\./)
    // Validée, ou son paiement retiré, ou ce que la frontière fige : rien.
    expect(nb({ ...d, piecesAValider: [], piecesValidees: [piece()] }, 'pieces-a-valider-payees-par-la-caisse')).toBe(0)
    expect(nb({ ...d, caisse: caisseLue([APPORT, { ...PAYE, retire_le: '2026-03-13T00:00:00Z' }]) }, 'pieces-a-valider-payees-par-la-caisse')).toBe(0)
    expect(pointsDeLaChecklist(donnees(d), { ...C, frontiere: '2026-12-31' }).tousLesPointsATraiter
      .find((x) => x.id === 'pieces-a-valider-payees-par-la-caisse')?.nb).toBe(0)
    drapeau.leve = false
    expect(tous(d).some((x) => x.id === 'pieces-a-valider-payees-par-la-caisse')).toBe(false)
  })

  // Les défauts 2 et 4 : le paiement que sa pièce contredit depuis, en « erreur », vers la caisse ; lus en partie, le relevé ou
  // ses parts taisent le reste au centime, jamais le sens.
  it('le paiement que sa pièce contredit depuis : levé, un point en erreur ; le reste au centime tu sur des paiements lus en partie', () => {
    drapeau.leve = true
    const vente = { ...base(), piecesValidees: [piece({ type_piece: 'vente' })] }
    const p = tous(vente).find((x) => x.id === 'caisse-paiements-a-retirer')!
    expect([p.nb, p.cible, p.severite, p.action]).toEqual([1, 'caisse', 'erreur', 'Voir la caisse'])
    expect(p.detail).toMatch(/^le paiement en espèces du 12\/03\/2026 \(50,00.€\), une sortie d’espèces pour une pièce devenue une vente/)
    const auCentime = base({ piecesValidees: [piece({ montant_ttc: 50.02 })] })
    expect(nb(auCentime, 'caisse-paiements-a-retirer')).toBe(1)
    expect(nb({ ...auCentime, paiementsPartiels: true }, 'caisse-paiements-a-retirer')).toBe(0)
    expect(nb({ ...vente, paiementsPartiels: true }, 'caisse-paiements-a-retirer')).toBe(1)
    expect(nb(base(), 'caisse-paiements-a-retirer')).toBe(0)
    // Une caisse lue en partie : ses points ne paraissent pas (le bandeau de la caisse le dit) ; lue en entier, ses entrées en
    // partie (la reprise, le relevé), la caisse n'est pas jugée : zéro.
    expect(nb({ ...vente, caisse: caisseLue([APPORT, PAYE], { complete: false, motif: '1 lue sur 2' }) }, 'caisse-paiements-a-retirer')).toBeUndefined()
    expect(nb({ ...vente, entreesDeLaCaisseIncompletes: 'la reprise : coupée' }, 'caisse-paiements-a-retirer')).toBe(0)
    drapeau.leve = false
    expect(tous(vente).some((x) => x.id === 'caisse-paiements-a-retirer')).toBe(false)
  })
})

// LA REPRISE CONFRONTÉE AU REGISTRE (IMMO-Q1) ET LE BIEN REPRIS SANS PIÈCE (IMMO-Q2), relecture des immobilisations du
// 03/11/2026, D5 et D6 : deux points « attention » — un écart de cumul, un compte repris sous un autre numéro —, muets sur une
// lecture partielle de leurs entrées et dès qu'un exercice de la reprise est validé ; et un bien acquis avant l'ouverture,
// inscrit sans pièce, n'est pas un justificatif supprimé.
describe('pointsDeLaChecklist : la reprise des immobilisations (IMMO-Q1, IMMO-Q2)', () => {
  const MEDICAL: NatureImmobilisation = {
    id: 'n-med', dossier_id: null, libelle: 'Matériel médical', duree_annees_defaut: 5, ordre: 1, compte_immobilisation: '215400',
  }
  const FAUTEUIL: Immobilisation = {
    id: 'fauteuil', dossier_id: 'd1', piece_id: null, nature_id: 'n-med', libelle: 'Fauteuil fictif', valeur: 4800,
    date_acquisition: '2022-03-15', date_mise_en_service: null, duree_annees: 5, created_at: '2025-01-10T09:00:00Z',
  }
  const amortissement = (compte: string, montant: number): ANouveau => ({
    id: `an-${compte}`, dossier_id: 'd1', date: '2025-01-01', compte, compte_origine: compte, libelle: 'Amortissements', sens: 'credit',
    montant, source_nom: 'balance.csv', source_empreinte: 'a'.repeat(64), ...A_NOUVEAU_NON_VALIDE, created_at: '2025-01-05T00:00:00Z',
  })
  const OUVERTURE = { date: '2025-01-01', solde: 0 }
  const tous = (d: Partial<DonneesDeLaChecklist>, c: ContexteDeLaChecklist = CONTEXTE) => pointsDeLaChecklist(donnees(d), c).tousLesPointsATraiter
  const point = (d: Partial<DonneesDeLaChecklist>, id: string, c: ContexteDeLaChecklist = CONTEXTE) => tous(d, c).find((p) => p.id === id)
  const repris = { immobilisations: [FAUTEUIL], natures: [MEDICAL], ouverture: OUVERTURE }

  it('nomme l’écart du cumul repris, en attention, et renvoie au registre', () => {
    const p = point({ ...repris, aNouveaux: [amortissement('281540', 2690.63)] }, 'amortissements-repris-en-ecart')
    expect(p).toMatchObject({ nb: 1, severite: 'attention', cible: 'immobilisations' })
    expect(p?.detail).toContain(`281540 : registre ${formatMoney(2682.67)}, balance reprise ${formatMoney(2690.63)}, écart ${formatMoney(7.96)}`)
    // Le cumul égal : rien à dire — le garde symétrique.
    expect(point({ ...repris, aNouveaux: [amortissement('281540', 2682.67)] }, 'amortissements-repris-en-ecart')?.nb).toBe(0)
  })

  it('dit à part un compte repris sous un autre numéro, sans l’écart qu’il ferait', () => {
    const d = { ...repris, aNouveaux: [amortissement('28154', 2690.63)] }
    expect(point(d, 'amortissements-repris-en-ecart')?.nb).toBe(0)
    expect(point(d, 'amortissements-repris-sous-un-autre-numero')).toMatchObject({ nb: 1, severite: 'attention' })
  })

  it('se tait sur une lecture partielle de ses entrées, sans balance reprise, et une fois la reprise validée', () => {
    const d = { ...repris, aNouveaux: [amortissement('281540', 1000)] }
    expect(point(d, 'amortissements-repris-en-ecart')?.nb).toBe(1)
    expect(point({ ...d, entreesDeLaRepriseDesBiensIncompletes: 'le registre : 1 lu sur 2' }, 'amortissements-repris-en-ecart')?.nb).toBe(0)
    expect(point({ ...repris, aNouveaux: [], ouverture: null }, 'amortissements-repris-en-ecart')?.nb).toBe(0)
    expect(point(d, 'amortissements-repris-en-ecart', { ...CONTEXTE, anneesValidees: [2025], frontiere: '2025-12-31' })?.nb).toBe(0)
  })

  // BIENREPRIS4-Q1 (A) : le cumul d'un bien oublié à la reprise, inscrit après la validation de 2025, confronté au compte 28 à la
  // frontière (lib/cumulsApresLaValidationConfrontes.ts, ses cas chiffrés à côté). Le fauteuil de la reprise (4 800 €, cinq ans depuis
  // le 15/03/2022) porte le cumul de son ancien tableau, 3 500 € au 31/12/2025 ; la balance reprise portait 2 690,63 € à son 281540,
  // et aucune dotation de 2025 n'a été passée : 809,37 € d'écart.
  it('BIENREPRIS4-Q1 (A) : dit l’écart du cumul d’un bien oublié avec le compte 28, en attention ; muet baissé et en partie', () => {
    const oublie = { ...FAUTEUIL, cumul_repris: 3500, cumul_repris_au: '2025-12-31' }
    const d = { ...repris, immobilisations: [oublie], aNouveaux: [amortissement('281540', 2690.63)] }
    const valide = { ...CONTEXTE, anneesValidees: [2025], frontiere: '2025-12-31' }
    drapeauDuBienOublie.leve = true
    const p = point(d, 'cumuls-apres-la-validation-en-ecart', valide)
    expect(p).toMatchObject({ nb: 1, severite: 'attention', cible: 'immobilisations' })
    expect(p?.detail).toContain(`281540 (« Fauteuil fictif ») : registre ${formatMoney(3500)}, compte aux écritures ${formatMoney(2690.63)}, écart ${formatMoney(809.37)} (le compte 28 en dessous)`)
    // Muet sur une lecture partielle de ses entrées, ou des sorties.
    expect(point({ ...d, entreesDesCumulsApresLaValidationIncompletes: 'le brouillon : 1 lu sur 2' }, 'cumuls-apres-la-validation-en-ecart', valide)?.nb).toBe(0)
    expect(point({ ...d, sorties: null }, 'cumuls-apres-la-validation-en-ecart', valide)?.nb).toBe(0)
    // Aucun chiffre ne change : la confrontation d'IMMO-Q1 reste muette une fois la reprise validée.
    expect(point(d, 'amortissements-repris-en-ecart', valide)?.nb).toBe(0)
    drapeauDuBienOublie.leve = false
    expect(point(d, 'cumuls-apres-la-validation-en-ecart', valide)?.nb).toBe(0)
  })

  it('ne dit pas « justificatif supprimé » d’un bien repris inscrit sans pièce ; d’un bien acquis depuis, si', () => {
    const depuis: Immobilisation = { ...FAUTEUIL, id: 'depuis', date_acquisition: '2025-02-01' }
    const d = { ...repris, immobilisations: [FAUTEUIL, depuis], aNouveaux: [amortissement('281540', 2682.67)] }
    expect(point(d, 'immos-sans-justificatif')?.nb).toBe(1)
    // Sans reprise, les deux ont perdu leur justificatif ; l'ouverture lue en partie, le point se tait.
    expect(point({ ...d, aNouveaux: [], ouverture: null }, 'immos-sans-justificatif')?.nb).toBe(2)
    expect(point({ ...d, ouverture: null, ouvertureIncomplete: '1 lue sur 2' }, 'immos-sans-justificatif')?.nb).toBe(0)
  })
})

// LE DOUBLON PROBABLE (relecture du 04/11/2026, D1 ; PIECES-Q2, sur la recommandation ; lib/doublonsProbables.ts) : en
// attention, sur les deux piles ; une paire que chaque paiement règle se tait, des paiements lus en partie n'en taisent
// aucune ; une paire qu'un exercice validé fige entière ne se dit plus. Données FICTIVES.
describe('pointsDeLaChecklist — le doublon probable (D1)', () => {
  const pieceDe = (id: string, statut: 'validee' | 'a_valider', date: string, tiers: string | null): Piece => ({
    id, dossier_id: 'd1', uploaded_by: null, source: 'upload', storage_path: `d1/${id}.pdf`, nom_fichier: `${id}.pdf`, storage_hash: null,
    date_piece: date, tiers, montant_ht: null, montant_tva: null, montant_ttc: 86.4, devise: 'EUR', montant_devise: null,
    taux_change: null, conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat', statut, 
    confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null, identite_numero: null,
    identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, part_personnelle_centimes: null, vente_hors_des_factures: false,
    created_at: '2026-03-20T09:00:00Z', updated_at: '2026-03-20T09:00:00Z',
  })
  const pdf = pieceDe('pdf', 'validee', '2026-03-14', 'MEDICAL PLUS')
  const photo = pieceDe('photo', 'a_valider', '2026-03-15', null)
  const point = (d: Partial<DonneesDeLaChecklist>, c: Partial<ContexteDeLaChecklist> = {}) =>
    pointsDeLaChecklist(donnees({ piecesValidees: [pdf], piecesAValider: [photo], ...d }), { ...CONTEXTE, ...c })
      .tousLesPointsATraiter.find((p) => p.id === 'doublons-probables')

  it('se dit en attention, sur les deux piles, et nomme les deux pièces', () => {
    const p = point({})
    expect(p).toMatchObject({ nb: 1, severite: 'attention', cible: 'pieces' })
    expect(p?.detail).toContain('« pdf.pdf »')
    expect(p?.detail).toContain('fournisseur non lu sur l’une')
  })

  it('se tait quand chaque pièce a son paiement ; des paiements lus en partie n’en taisent aucune', () => {
    const lignes = [
      ligne({ id: 'm1', statut: 'rapprochee', piece_id: 'pdf', montant: -86.4, date: '2026-03-15' }),
      ligne({ id: 'm2', statut: 'rapprochee', piece_id: 'photo', montant: -86.4, date: '2026-03-16' }),
    ]
    expect(point({ lignes })?.nb).toBe(0)
    expect(point({ lignes, paiementsPartiels: true })?.nb).toBe(1)
  })

  it('une paire qu’un exercice validé fige entière ne se dit plus', () => {
    expect(point({}, { frontiere: '2026-12-31', anneesValidees: [2026] })?.nb).toBe(0)
    expect(point({}, { frontiere: '2025-12-31', anneesValidees: [2025] })?.nb).toBe(1)
  })
})

// LA PIÈCE VALIDÉE SANS EMPREINTE DE FICHIER (INAL12-Q2 ; lib/empreinteDeDepot.ts) : en attention, le message de la
// validation ; une pièce à valider ne compte pas encore, une pièce qu'un exercice validé fige ne se dit plus. FICTIVES.
describe('pointsDeLaChecklist — la pièce validée sans empreinte de fichier (INAL12-Q2)', () => {
  const pieceDe = (id: string, statut: 'validee' | 'a_valider', storage_hash: string | null): Piece => ({
    id, dossier_id: 'd1', uploaded_by: null, source: 'upload', storage_path: `d1/${id}.pdf`, nom_fichier: `${id}.pdf`, storage_hash,
    date_piece: '2026-03-14', tiers: 'FOURNISSEUR', montant_ht: null, montant_tva: null, montant_ttc: 40, devise: 'EUR', montant_devise: null,
    taux_change: null, conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat', statut,
    confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null, identite_numero: null,
    identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, part_personnelle_centimes: null, vente_hors_des_factures: false,
    created_at: '2026-03-20T09:00:00Z', updated_at: '2026-03-20T09:00:00Z',
  })
  const point = (d: Partial<DonneesDeLaChecklist>, c: Partial<ContexteDeLaChecklist> = {}) =>
    pointsDeLaChecklist(donnees(d), { ...CONTEXTE, ...c }).tousLesPointsATraiter.find((p) => p.id === 'pieces-sans-empreinte')

  it('se dit en attention, une empreinte nulle, vide ou blanche, avec le message de la validation', () => {
    const p = point({ piecesValidees: [pieceDe('a', 'validee', null), pieceDe('b', 'validee', ''), pieceDe('c', 'validee', ' '), pieceDe('d', 'validee', 'ab'.repeat(32))] })
    expect(p).toMatchObject({ nb: 3, severite: 'attention', cible: 'pieces', label: formeDuGroupe(3, MESSAGE_PIECES_SANS_EMPREINTE) })
  })

  it('une pièce à valider ne compte pas encore ; une pièce qu’un exercice validé fige ne se dit plus', () => {
    expect(point({ piecesAValider: [pieceDe('a', 'a_valider', null)] })?.nb ?? 0).toBe(0)
    expect(point({ piecesValidees: [pieceDe('a', 'validee', null)] }, { frontiere: '2026-12-31', anneesValidees: [2026] })?.nb ?? 0).toBe(0)
    expect(point({ piecesValidees: [pieceDe('a', 'validee', null)] }, { frontiere: '2025-12-31', anneesValidees: [2025] })?.nb).toBe(1)
  })

  it('checklist-1#2 : une pièce validée SANS DATE ne se tait pas parce qu’un exercice est validé — son détail la nomme', () => {
    const sansDate = { ...pieceDe('a', 'validee', null), date_piece: null }
    const p = point({ piecesValidees: [sansDate] }, { frontiere: '2025-12-31', anneesValidees: [2025] })
    expect(p?.nb).toBe(1)
    expect(point({ piecesValidees: [sansDate] })?.nb).toBe(1)
  })
})

// RELEVE-Q1 : deux relevés qui ne se suivent pas, en « attention », vers l'onglet Banque ; muet quand les contrôles ou le
// relevé n'ont pas été lus en entier (`controlesReleves` nul).
describe('le point « releves-en-rupture »', () => {
  const controle = (id: string, debut: string, fin: string, initial: number, final: number): ControleReleveBancaire => ({
    id, dossier_id: 'd1', compte_bancaire_id: 'cb-essai', source_fichier: `${id}.csv`, solde_initial: initial, solde_final: final, somme_mouvements: final - initial,
    ecart: 0, coherent: true, periode_debut: debut, periode_fin: fin, created_at: '2025-10-01T10:00:00Z',
  })
  const AOUT = controle('aout', '2025-08-01', '2025-08-15', 1200, 1000)
  const SEPTEMBRE = controle('septembre', '2025-09-01', '2025-09-30', 750, 800)
  const point = (controlesReleves: ControleReleveBancaire[] | null) =>
    pointsDeLaChecklist(donnees({ controlesReleves }), CONTEXTE).tousLesPointsATraiter.find((p) => p.id === 'releves-en-rupture')

  it('compte chaque rupture, en attention, et en dit les périodes et l’écart', () => {
    expect(point([SEPTEMBRE, AOUT])).toMatchObject({
      nb: 1, severite: 'attention', cible: 'banque', detail: `du 01/08/2025 au 15/08/2025, puis du 01/09/2025 au 30/09/2025 : un écart de ${formatMoney(250)}.`,
    })
    expect(point([AOUT, { ...SEPTEMBRE, solde_initial: 1000 }])?.nb).toBe(0)
  })

  it('se tait sur une lecture partielle', () => {
    expect(point(null)?.nb).toBe(0)
  })
})

// REL-BQ1-Q4 (A), décision du cabinet du 17/12/2026 : un relevé contrôlé dont un mouvement de sa période a changé depuis son import,
// en « attention », vers l'onglet Banque, jamais un préalable ; muet sur une lecture partielle. Le drapeau `COUVERTURE_RELUE_PREVUE`
// baissé, le point n'existe pas.
describe('le point « releves-qui-ne-tiennent-plus » (REL-BQ1-Q4)', () => {
  const JUIN: ControleReleveBancaire = {
    id: 'juin', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', source_fichier: 'juin.csv', solde_initial: 1000, solde_final: 950,
    somme_mouvements: -50, ecart: 0, coherent: true, periode_debut: '2025-06-01', periode_fin: '2025-06-30', created_at: '2025-07-01T10:00:00Z',
    convention_du_solde: 'matin',
  }
  const LIGNES = [ligne({ id: 'l-juin', date: '2025-06-10', montant: -100 })]
  const point = (controlesReleves: ControleReleveBancaire[] | null, lignes: LigneBancaire[] = LIGNES) =>
    pointsDeLaChecklist(donnees({ controlesReleves, lignes }), CONTEXTE).tousLesPointsATraiter.find((p) => p.id === 'releves-qui-ne-tiennent-plus')

  // Le drapeau est levé avec la migration n° 55 (REL-BQ1-Q5 (A)) : l'état baissé, celui d'avant et le premier geste d'un retour,
  // se joue par l'accesseur, jamais par la valeur du module.
  it('baissé : le point n’existe pas', () => {
    drapeauDeLaCouverture.leve = false
    expect(point([JUIN])).toBeUndefined()
  })

  it('levé : chaque relevé qui ne tient plus, en attention vers Banque, sa période et son écart ; un relevé qui tient, rien', () => {
    drapeauDeLaCouverture.leve = true
    expect(point([JUIN])).toMatchObject({
      nb: 1, severite: 'attention', cible: 'banque', detail: `du 01/06/2025 au 30/06/2025 : ${formatMoney(50)} de moins qu’à l’import.`,
    })
    expect(point([{ ...JUIN, solde_final: 900, somme_mouvements: -100 }])?.nb).toBe(0)
  })

  it('levé : muet sur une lecture partielle, et sur une somme non lue', () => {
    drapeauDeLaCouverture.leve = true
    expect(point(null)?.nb).toBe(0)
    expect(point([{ ...JUIN, somme_mouvements: null as unknown as number }])?.nb).toBe(0)
  })
})

// MCB4 : la suite des soldes et les mois manquants, compte par compte, dès deux comptes lus ; drapeau baissé (la fabrique,
// `sans_objet`), les deux points d'hier, que les blocs qui précèdent éprouvent.
describe('les points du relevé, compte par compte (MCB4)', () => {
  const compteLu = (id: string, libelle: string, principal: boolean) => ({
    id, libelle, principal, fin_d_identifiant: null, compte: principal ? null : '512100', compte_propre_depuis: principal ? null : '2027-01-01',
    ouvert_le: null, clos_le: null,
  })
  const deux = { etat: 'lus' as const, comptes: [compteLu('P', 'Principal', true), compteLu('B', 'Livret pro', false)] }
  const k = (id: string, compte: string, debut: string, fin: string, initial: number, final: number): ControleReleveBancaire => ({
    id, dossier_id: 'd1', compte_bancaire_id: compte, source_fichier: `${id}.csv`, solde_initial: initial, solde_final: final,
    somme_mouvements: final - initial, ecart: 0, coherent: true, periode_debut: debut, periode_fin: fin, created_at: '2025-10-01T10:00:00Z',
  })
  // Août du principal, septembre du second : mêlés, une rupture inventée ; par compte, aucune.
  const controlesReleves = [k('aout', 'P', '2025-08-01', '2025-08-31', 1200, 1000), k('sept', 'B', '2025-09-01', '2025-09-30', 750, 800)]
  const rupture = (d: Partial<DonneesDeLaChecklist>) =>
    pointsDeLaChecklist(donnees(d), CONTEXTE).tousLesPointsATraiter.find((p) => p.id === 'releves-en-rupture')?.nb

  it('deux relevés de deux comptes ne se suivent pas', () => {
    expect(rupture({ controlesReleves })).toBe(1)
    expect(rupture({ controlesReleves, comptesBancaires: deux })).toBe(0)
    expect(rupture({ controlesReleves, comptesBancaires: { etat: 'illisible', motif: 'refus' } })).toBe(0)
  })

  it('le mois manquant d’un compte se dit sous son nom', () => {
    const lignes = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((m) => ligne({ id: `p${m}`, compte_bancaire_id: 'P', date: `2026-0${m}-05` }))
      .concat([2, 3, 5, 6, 7, 8, 9].map((m) => ligne({ id: `b${m}`, compte_bancaire_id: 'B', date: `2026-0${m}-06` })))
    const releves = (d: Partial<DonneesDeLaChecklist>) =>
      pointsDeLaChecklist(donnees(d), CONTEXTE).documentsAttendus.find((x) => x.id === 'banque-2026')
    expect(releves({ lignes })).toMatchObject({ ok: true })
    expect(releves({ lignes, comptesBancaires: deux })).toMatchObject({ ok: false, detail: 'Mois manquants : avril (compte « Livret pro »)' })
  })
})

// MCB5g : l'ouverture de la banque éclatée entre les comptes bancaires, dite AVANT le geste de validation, aux mots de la carte de
// l'onglet Écritures et du préalable (`phraseDeLEclatement`, lib/ouvertureEclatee.ts). Le dossier fictif du préalable : 2025
// validé, 2026 ouvert à 1 250 € au 512000 ; le principal finit 2025 à 1 000 €, le second à 250 €, et tient son 512200 depuis
// le 01/01/2026. Drapeau baissé (la fabrique, `sans_objet`), rien ; et rien non plus sur ce qui n'est pas lu en entier.
describe('l’ouverture de la banque à éclater (MCB5g)', () => {
  const compteLu = (id: string, libelle: string, principal: boolean, depuis: string | null = null) => ({
    id, libelle, principal, fin_d_identifiant: null, compte: principal ? null : '512200', compte_propre_depuis: depuis,
    ouvert_le: null, clos_le: null,
  })
  const LUS = { etat: 'lus' as const, comptes: [compteLu('cp', 'Compte principal', true), compteLu('cs', 'Compte second fictif', false, '2026-01-01')] }
  const k = (id: string, compte: string, initial: number, final: number): ControleReleveBancaire => ({
    id, dossier_id: 'd1', compte_bancaire_id: compte, source_fichier: `${id}.csv`, solde_initial: initial, solde_final: final,
    somme_mouvements: final - initial, ecart: 0, coherent: true, periode_debut: '2025-12-01', periode_fin: '2025-12-31', created_at: '2026-01-05T10:00:00Z',
  })
  const LIBELLE = 'Ouverture du 512200 au relevé du 31/12/2025'
  const ecrite = (id: string, date: string, compte: string, sens: 'debit' | 'credit', montant: number): EcritureBrouillon => ({
    id, dossier_id: 'd1', piece_id: null, ligne_bancaire_id: null, date, compte, libelle: LIBELLE, montant, sens, statut: 'validee',
    created_at: `${date}T10:00:00Z`, immobilisation_id: null, vehicule_id: null, declaration_tva_id: null, cotisation_id: null,
    encaissement_id: null, facture_id: null, ...NON_VALIDEE, ouverture_compte_bancaire_id: 'cs',
  })
  const paire = (montant: number) => [ecrite('o1', '2026-01-01', '512200', 'debit', montant), ecrite('o2', '2026-01-01', '512000', 'credit', montant)]
  const reporte = (id: string, compte: string, sens: 'debit' | 'credit'): SoldeReporte => ({
    id, dossier_id: 'd1', date: '2026-01-01', compte, libelle: `Compte ${compte}`, sens, montant: 1250, source_nom: 'Exercice 2025 validé',
    source_empreinte: 'b'.repeat(64), created_at: '2026-01-01T00:00:00Z', ...A_NOUVEAU_NON_VALIDE,
  })
  const mouvements = (second: number) => [
    ligne({ id: 'mp', compte_bancaire_id: 'cp', date: '2025-12-15', montant: 100, source_fichier: 'rp.csv' }),
    ligne({ id: 'ms', compte_bancaire_id: 'cs', date: '2025-12-10', montant: second, source_fichier: 'rs.csv' }),
  ]
  const base = (o: Partial<DonneesDeLaChecklist> = {}): Partial<DonneesDeLaChecklist> => ({
    comptesBancaires: LUS, lignes: mouvements(50), controlesReleves: [k('rp', 'cp', 900, 1000), k('rs', 'cs', 200, 250)],
    soldesReportes: [reporte('r1', '512000', 'debit'), reporte('r2', '101000', 'credit')], ...o,
  })
  const APRES_2025: ContexteDeLaChecklist = { ...CONTEXTE, anneesValidees: [2025], frontiere: '2025-12-31' }
  const resultat = (d: Partial<DonneesDeLaChecklist>, c: ContexteDeLaChecklist = APRES_2025) => pointsDeLaChecklist(donnees(d), c)
  const point = (d: Partial<DonneesDeLaChecklist>, c?: ContexteDeLaChecklist) =>
    resultat(d, c).tousLesPointsATraiter.find((x) => x.id === 'ouverture-a-eclater')

  it('à écrire : en erreur, vers Écritures, aux mots du préalable, l’exercice nommé', () => {
    const r = resultat(base())
    expect(r.tousLesPointsATraiter.find((x) => x.id === 'ouverture-a-eclater')).toEqual({
      id: 'ouverture-a-eclater',
      label: 'L’ouverture du 01/01/2026 porte au compte de banque du rôle l’argent de tous les comptes bancaires : l’écriture qui passe le '
        + 'solde de chaque compte à son 512, d’après ses relevés du 31/12/2025, n’est pas écrite.',
      action: 'Éclater l’ouverture dans Écritures', nb: 1, cible: 'ecritures', severite: 'erreur', sansNombre: true,
      detail: 'Dans Écritures, sur l’exercice 2026, la carte « Ouverture de la banque par compte » l’écrit, la réécrit ou la retire d’un clic.',
    })
    expect(r.pointsTravail.map((x) => x.id)).toContain('ouverture-a-eclater')
    expect(r.pointsParametrage.map((x) => x.id)).not.toContain('ouverture-a-eclater')
  })

  it('à jour : rien ; à réécrire et à retirer : dits', () => {
    expect(point(base({ ecritures: paire(250) }))?.nb).toBe(0)
    expect(resultat(base({ ecritures: paire(250) })).pointsATraiter.map((x) => x.id)).not.toContain('ouverture-a-eclater')
    expect(point(base({ ecritures: paire(200) }))?.label)
      .toMatch(/^L’écriture qui éclate l’ouverture de la banque au 01\/01\/2026 n’est plus celle que les relevés du 31\/12\/2025 commandent/)
    // Le second compte fini à zéro : plus rien à éclater, l'écriture est à retirer.
    const aZero = base({ ecritures: paire(250), lignes: mouvements(-50), controlesReleves: [k('rp', 'cp', 900, 1000), k('rs', 'cs', 50, 0)] })
    expect(point(aZero)).toMatchObject({ nb: 1, label: expect.stringMatching(/la retirer/) })
  })

  it('deux exercices ouverts : la phrase du plus ancien, les deux nommés', () => {
    const p = point(base({ ecritures: [ecrite('x', '2027-01-01', '512200', 'debit', 10), ecrite('y', '2027-01-01', '512000', 'credit', 10)] }))
    expect(p).toMatchObject({ nb: 2, label: expect.stringMatching(/^L’ouverture du 01\/01\/2026/) })
    expect(p?.detail).toBe('Dans Écritures, sur les exercices 2026 et 2027, la carte « Ouverture de la banque par compte » l’écrit, '
      + 'la réécrit ou la retire d’un clic.')
  })

  it('se tait : drapeau baissé, comptes illisibles, relevé ou entrées lus en partie, exercice validé, ouverture retenue', () => {
    expect(point(base({ comptesBancaires: { etat: 'sans_objet' } }))?.nb).toBe(0)
    expect(point(base({ comptesBancaires: { etat: 'illisible', motif: 'refus' } }))?.nb).toBe(0)
    expect(point(base({ controlesReleves: null }))?.nb).toBe(0)
    expect(point(base({ entreesDeLOuvertureIncompletes: 'le brouillon : lecture incomplète' }))?.nb).toBe(0)
    expect(point(base(), { ...APRES_2025, anneesValidees: [2025, 2026], frontiere: '2026-12-31' })?.nb).toBe(0)
    // Le relevé du second compte au 31/12 manque : la carte et le préalable le disent ; rien ne s'y écrit d'un clic.
    expect(point(base({ controlesReleves: [k('rp', 'cp', 900, 1000)] }))?.nb).toBe(0)
  })
})

// L'INVENTAIRE DANS LA VUE D'ENSEMBLE (ligne 35, INV6) : trois points en attention, cible Inventaire, rangés à l'ensemble. Sans
// objet (le drapeau baissé : la lecture rend `sans_objet`) ou en trésorerie, aucun ne compte et la liste montrée est celle d'hier.
describe('les trois points de l’inventaire (INV6)', () => {
  const ENGAGEMENT = { mode: 'engagement' as const, compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
  const IDS = ['inventaire-a-declarer', 'regularisations-a-recomposer', 'extournes-a-reprendre']
  const ecriture = (id: string, date: string, compte: string, sens: 'debit' | 'credit', montant: number, operation: string | null = null): EcritureBrouillon => ({
    id, dossier_id: 'd1', piece_id: null, ligne_bancaire_id: null, date, compte, libelle: 'Écriture fictive', montant, sens,
    statut: 'proposee', created_at: `${date}T10:00:00Z`, immobilisation_id: null, vehicule_id: null, declaration_tva_id: null,
    cotisation_id: null, encaissement_id: null, facture_id: null, ...NON_VALIDEE, operation_inventaire_id: operation,
  })
  // Le premier exercice du dossier : 2024, par sa première écriture.
  const OUVERTURE = [ecriture('a1', '2024-01-02', '512000', 'debit', 1000), ecriture('a2', '2024-01-02', '101000', 'credit', 1000)]
  // Une charge constatée d'avance de 2024, constatée au 31/12/2024 sans son extourne au 1er janvier 2025.
  const CCA = {
    id: 'o1', exercice: 2024, nature: 'cca' as const, compte_resultat: '616000', compte_regularisation: '486000', montant_centimes: 12000,
    tva_centimes: 0, objet: 'Assurance fictive', provision_id: null, reprise: false, piece_citee_id: null,
  }
  const CONSTATEE = [ecriture('c1', '2024-12-31', '486000', 'debit', 120, 'o1'), ecriture('c2', '2024-12-31', '616000', 'credit', 120, 'o1')]
  const A_RECOMPOSER = { ...CCA, id: 'o2', exercice: 2025, objet: 'Abonnement fictif' }
  const inventaire = { etat: 'lu' as const, operations: [CCA, A_RECOMPOSER], declarations: [], provisions: [] }
  const points = (d: Partial<DonneesDeLaChecklist>, c: Partial<ContexteDeLaChecklist> = {}) =>
    pointsDeLaChecklist(donnees({ ecritures: [...OUVERTURE, ...CONSTATEE], ...d }), { ...CONTEXTE, modele: ENGAGEMENT, anneesValidees: [2024], ...c })
  const parId = (r: ReturnType<typeof points>, id: string) => r.tousLesPointsATraiter.find((p) => p.id === id)

  it('lu en engagement : chacun compte, en attention, mène à l’onglet Inventaire et nomme ses exercices', () => {
    const r = points({ inventaire })
    expect(parId(r, 'inventaire-a-declarer')).toMatchObject({
      nb: 1, severite: 'attention', cible: 'inventaire',
      detail: 'Exercice 2025 : la validation attend l’inventaire déclaré, même sans aucune régularisation.',
    })
    expect(parId(r, 'regularisations-a-recomposer')).toMatchObject({
      nb: 1, severite: 'attention', cible: 'inventaire', detail: 'Dans l’onglet Inventaire, sur l’exercice 2025 : chacune s’y dit « à recomposer ».',
    })
    expect(parId(r, 'extournes-a-reprendre')).toMatchObject({
      nb: 1, severite: 'attention', cible: 'inventaire', detail: 'Constatées en 2024 : l’exercice suivant ne se validera pas sans elles.',
    })
    expect(r.pointsATraiter.map((p) => p.id).filter((id) => IDS.includes(id))).toEqual(IDS)
  })

  it('sans objet (le drapeau baissé) ou en trésorerie : aucun ne compte, aucun ne se montre', () => {
    for (const r of [points({ inventaire: { etat: 'sans_objet' } }), points({ inventaire }, { modele: CONTEXTE.modele })]) {
      for (const id of IDS) expect(parId(r, id)?.nb, id).toBe(0)
      expect(r.pointsATraiter.some((p) => IDS.includes(p.id))).toBe(false)
    }
  })
})

// UN COMPTE, UN SEUL POSTE DE LA 2035 (conception 58, § 1.3 ; lib/unCompteUnPoste.ts). Données FICTIVES.
describe('pointsDeLaChecklist : un compte de charge sur plusieurs lignes de la 2035', () => {
  const ACHATS: Categorie = { id: 'c-achats', dossier_id: 'd1', code: 'achats', libelle: 'Achats', ordre: 1, compte_comptable: '606400', poste_2035: 'Achats' }
  const BUREAU: Categorie = { ...ACHATS, id: 'c-bureau', code: 'bureau', libelle: 'Bureau', poste_2035: 'Fournitures de bureau' }
  const piece = (id: string, categorie_id: string): Piece => ({
    id, dossier_id: 'd1', uploaded_by: null, source: 'upload', storage_path: `d1/${id}.pdf`, nom_fichier: `${id}.pdf`, storage_hash: null,
    date_piece: '2026-03-10', tiers: 'Fournisseur fictif', montant_ht: null, montant_tva: null, montant_ttc: 50, devise: 'EUR', montant_devise: null,
    taux_change: null, conversion_source: null, categorie_id, sous_dossier_id: null, type_piece: 'achat', statut: 'validee',
    confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null, identite_numero: null,
    identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, part_personnelle_centimes: null, vente_hors_des_factures: false,
    created_at: '2026-03-10T09:00:00Z', updated_at: '2026-03-10T09:00:00Z',
  })
  const ecriture = (id: string, piece_id: string): EcritureBrouillon => ({
    id, dossier_id: 'd1', piece_id, ligne_bancaire_id: null, date: '2026-03-12', compte: '606400', libelle: 'Achat fictif',
    montant: 50, sens: 'debit', statut: 'proposee', created_at: '2026-03-12T10:00:00Z', immobilisation_id: null, vehicule_id: null,
    declaration_tva_id: null, cotisation_id: null, encaissement_id: null, facture_id: null, operation_caisse_id: null, ...NON_VALIDEE,
  })
  const d = donnees({
    categories: [ACHATS, BUREAU], piecesValidees: [piece('p1', ACHATS.id), piece('p2', BUREAU.id)],
    ecritures: [ecriture('e1', 'p1'), ecriture('e2', 'p2')],
  })
  const point = (c: ContexteDeLaChecklist = CONTEXTE) =>
    pointsDeLaChecklist(d, c).tousLesPointsATraiter.find((p) => p.id === 'comptes-sur-plusieurs-postes')

  it('se dit en attention, au paramétrage, et nomme le compte, l’exercice et ses lignes', () => {
    const p = point()
    expect(p).toMatchObject({ nb: 1, severite: 'attention', cible: 'cloture' })
    expect(p?.detail).toContain('606400 (2026) : Achats / Fournitures de bureau')
    expect(pointsDeLaChecklist(d, CONTEXTE).pointsParametrage.map((x) => x.id)).toContain('comptes-sur-plusieurs-postes')
  })

  it('se tait sur un exercice validé, et quand les deux catégories disent le même poste', () => {
    expect(point({ ...CONTEXTE, anneesValidees: [2026], frontiere: '2026-12-31' })?.nb).toBe(0)
    const memePoste = donnees({ ...d, categories: [ACHATS, { ...BUREAU, poste_2035: 'Achats' }] })
    expect(pointsDeLaChecklist(memePoste, CONTEXTE).tousLesPointsATraiter.find((p) => p.id === 'comptes-sur-plusieurs-postes')?.nb).toBe(0)
  })

  // REL2035-Q3 (A), réponse du cabinet du 28/11/2026 : une écriture libre au compte d'une pièce, sous un autre poste, se dit ; des
  // écritures libres lues en partie taisent le point.
  it('lit les écritures libres lues en entier, et se tait quand elles ne le sont pas', () => {
    const seule = donnees({ ...d, piecesValidees: [piece('p1', ACHATS.id)], ecritures: [ecriture('e1', 'p1')] })
    const pointDe = (x: typeof d) => pointsDeLaChecklist(x, CONTEXTE).tousLesPointsATraiter.find((p) => p.id === 'comptes-sur-plusieurs-postes')
    expect(pointDe(seule)?.nb).toBe(0)
    const libre = {
      id: 'el1', dossier_id: 'd1', exercice: 2026, numero: 1, date: '2026-06-30', libelle: 'Reclassement', avec_extourne: false,
      piece_citee_id: null, version: 1, cree_par: 'u', cree_le: '2026-07-01T09:00:00Z', modifie_par: null, modifie_le: null,
      lignes: [
        { compte: '606400', sens: 'debit' as const, centimes: 5000, poste_2035: 'Petit outillage', compte_lib: null },
        { compte: '108000', sens: 'credit' as const, centimes: 5000, poste_2035: null, compte_lib: null },
      ],
    }
    const avecLibre = donnees({ ...seule, ecrituresLibres: { etat: 'lues', ecritures: [libre], auteurs: new Map() } })
    expect(pointDe(avecLibre)).toMatchObject({ nb: 1, severite: 'attention' })
    expect(pointDe(donnees({ ...d, ecrituresLibres: null }))?.nb).toBe(0)
  })
})

// LA NOTE DE FRAIS DE L'EXPLOITANT RAPPROCHÉE DE SON REMBOURSEMENT (conception 58, § 2.1 ; lib/noteDeFraisEnTresorerie.ts).
describe('pointsDeLaChecklist : une note de frais de l’exploitant rapprochée d’un mouvement, en trésorerie', () => {
  const note: Piece = {
    id: 'n1', dossier_id: 'd1', uploaded_by: null, source: 'upload', storage_path: 'd1/n1.pdf', nom_fichier: 'n1.pdf', storage_hash: null,
    date_piece: '2026-02-20', tiers: null, montant_ht: null, montant_tva: null, montant_ttc: 40, devise: 'EUR', montant_devise: null,
    taux_change: null, conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'note_frais', statut: 'validee',
    confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null, identite_numero: null,
    identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, part_personnelle_centimes: null, vente_hors_des_factures: false,
    created_at: '2026-02-20T09:00:00Z', updated_at: '2026-02-20T09:00:00Z',
  }
  const d = donnees({ piecesValidees: [note], lignes: [ligne({ id: 'm1', date: '2026-03-02', montant: -40, statut: 'rapprochee', piece_id: 'n1' })] })
  const point = (c: ContexteDeLaChecklist) => pointsDeLaChecklist(d, c).tousLesPointsATraiter.find((p) => p.id === 'notes-de-frais-rapprochees')

  it('se dit en attention, mène à Banque et nomme la note et son mouvement', () => {
    expect(point(CONTEXTE)).toMatchObject({ nb: 1, severite: 'attention', cible: 'banque' })
    expect(point(CONTEXTE)?.detail).toContain('la note du 20/02/2026')
  })

  it('se tait en engagement', () => {
    expect(point({ ...CONTEXTE, modele: { ...CONTEXTE.modele, mode: 'engagement', compteNotesDeFrais: '455000' } })?.nb).toBe(0)
  })
})

// L3-Q3 (A) : le justificatif d'une note de frais rangé sous un autre type, en attention, mène à l'onglet Justificatifs.
describe('pointsDeLaChecklist — le justificatif d’une note de frais à ranger (L3-Q3)', () => {
  const notesDeFrais = (complete: boolean) => ({
    etat: 'lues' as const,
    lesNotes: { complete, lignes: [{ id: 'n1', auteur: 'u1', beneficiaire_salarie: null, etat: 'approuvee' as const, piece_id: 'p1' }] },
    justificatifs: { complete: true, lignes: [{ id: 'p1', nom_fichier: 'repas.pdf', type_piece: 'achat' as const }] },
    acces: { complete: true, lignes: [{ user_id: 'u1', droit_achats: true }] },
  })
  const point = (d: DonneesDeLaChecklist) =>
    pointsDeLaChecklist(d, CONTEXTE).tousLesPointsATraiter.find((p) => p.id === 'justificatifs-de-notes-a-ranger')

  it('se dit en attention, mène aux Justificatifs et nomme le fichier ; muet sur une lecture partielle et le drapeau baissé', () => {
    expect(point(donnees({ notesDeFrais: notesDeFrais(true) }))).toMatchObject({ nb: 1, severite: 'attention', cible: 'pieces' })
    expect(point(donnees({ notesDeFrais: notesDeFrais(true) }))?.detail).toContain('repas.pdf')
    expect(point(donnees({ notesDeFrais: notesDeFrais(false) }))?.nb).toBe(0)
    expect(point(donnees({}))?.nb).toBe(0)
  })
})

// MANQ2Q1-Q5 (A), réponse du cabinet du 12/12/2026 : la facture dite déjà payée à son émission, que le registre des encaissements
// ne solde pas, en attention, mène à l'onglet Factures — le module et ses silences : dejaPayeesSansEncaissement.test.ts.
describe('pointsDeLaChecklist — la facture déjà payée sans son paiement au registre (MANQ2Q1-Q5)', () => {
  const LIGNE = { ordre: 1, designation: 'Conseil', quantite: 1, prix_unitaire_ht: 1000, taux_tva: 20 }
  const facturesDejaPayees = (incomplete: string | null) => ({
    etat: 'lues' as const, factures: [factureCii([LIGNE], { deja_payee: true })], lignes: [{ facture_id: 'f1', ...LIGNE }],
    encaissements: [], parts: [], incomplete,
  })
  const point = (d: DonneesDeLaChecklist, c: ContexteDeLaChecklist = CONTEXTE) =>
    pointsDeLaChecklist(d, c).tousLesPointsATraiter.find((p) => p.id === 'factures-deja-payees-sans-encaissement')

  it('se dit en attention, mène aux Factures et nomme la facture ; muet sur une lecture partielle et le drapeau baissé', () => {
    expect(point(donnees({ facturesDejaPayees: facturesDejaPayees(null) }))).toMatchObject({
      nb: 1, severite: 'attention', cible: 'factures', label: formeDuGroupe(1, LIBELLE_DEJA_PAYEES_SANS_ENCAISSEMENT),
      detail: 'F2026-0001 du 15/09/2026 (À encaisser)',
    })
    expect(point(donnees({ facturesDejaPayees: facturesDejaPayees('registre lu en partie') }))?.nb).toBe(0)
    expect(point(donnees({}))?.nb).toBe(0)
  })

  it('se tait sur une facture datée du dernier exercice validé', () => {
    expect(point(donnees({ facturesDejaPayees: facturesDejaPayees(null) }), { ...CONTEXTE, anneesValidees: [2026] })?.nb).toBe(0)
  })
})

// PATIENT-DOC-Q1 (A) : les numéros de sécurité sociale déjà déposés, sur le modèle des bordereaux ; le point n'existe que le
// drapeau levé.
describe('pointsDeLaChecklist — les numéros de sécurité sociale déjà déposés (PATIENT-DOC-Q1)', () => {
  const point = (d: DonneesDeLaChecklist) =>
    pointsDeLaChecklist(d, CONTEXTE).tousLesPointsATraiter.find((p) => p.id === 'numeros-de-securite-sociale-deposes')
  const trouves = (types: ('piece' | 'document')[]) => ({
    etat: 'trouves' as const, dossierId: 'd',
    depots: types.map((type, i) => ({ type, id: `n${i}`, deposeLe: '2026-01-05T10:00:00Z' })),
    sansTexte: { pieces: 0, documents: 0 },
  })

  it('le drapeau baissé (le vrai), le point n’est pas dans la liste, même d’une recherche faite', () => {
    expect(point(donnees({ numerosDeSecuriteSociale: trouves(['piece']) }))).toBeUndefined()
  })

  it('levé : une recherche finie compte, en attention, vers la pièce ou le document ; muet sinon', () => {
    drapeauDesNumeros.leve = true
    expect(point(donnees({ numerosDeSecuriteSociale: trouves(['document', 'piece']) }))).toMatchObject({ nb: 2, severite: 'attention', cible: 'pieces' })
    expect(point(donnees({ numerosDeSecuriteSociale: trouves(['document']) }))).toMatchObject({ nb: 1, cible: 'documents' })
    expect(point(donnees({}))?.nb).toBe(0)
    expect(point(donnees({ numerosDeSecuriteSociale: { etat: 'incomplete', dossierId: 'd', motif: 'coupée' } }))?.nb).toBe(0)
    // Une attention, jamais un préalable de la validation.
    const r = pointsDeLaChecklist(donnees({ numerosDeSecuriteSociale: trouves(['piece']) }), CONTEXTE)
    expect(r.tousLesPointsATraiter.filter((p) => p.severite === 'erreur').map((p) => p.id)).not.toContain('numeros-de-securite-sociale-deposes')
  })
})

// BOR6T-Q2 (A) : les bordereaux déjà déposés, en attention, jamais une erreur ; zéro tant que la recherche n'est pas faite ou
// qu'elle n'a pas tout lu ; le détail ne nomme aucun fichier.
describe('pointsDeLaChecklist — les bordereaux de télétransmission déjà déposés (BOR6T-Q2)', () => {
  const point = (d: DonneesDeLaChecklist) =>
    pointsDeLaChecklist(d, CONTEXTE).tousLesPointsATraiter.find((p) => p.id === 'bordereaux-deposes')
  const trouves = (types: ('piece' | 'document')[]) => ({
    etat: 'trouves' as const, dossierId: 'd',
    bordereaux: types.map((type, i) => ({ type, id: `b${i}`, deposeLe: '2026-01-05T10:00:00Z' })),
    sansTexte: { pieces: 0, documents: 0 },
  })

  it('compte une recherche finie, en attention, vers la pièce ou le document', () => {
    expect(point(donnees({ bordereauxDeposes: trouves(['document', 'piece']) }))).toMatchObject({ nb: 2, severite: 'attention', cible: 'pieces' })
    expect(point(donnees({ bordereauxDeposes: trouves(['document']) }))).toMatchObject({ nb: 1, cible: 'documents' })
    expect(point(donnees({ bordereauxDeposes: trouves(['piece']) }))?.detail).not.toMatch(/\.pdf|\.jpg/)
  })

  it('se tait sans recherche et sur une recherche qui n’a pas tout lu', () => {
    expect(point(donnees({}))?.nb).toBe(0)
    expect(point(donnees({ bordereauxDeposes: { etat: 'incomplete', dossierId: 'd', motif: 'coupée' } }))?.nb).toBe(0)
  })
})

// Le banc de la démonstration du 03/12/2026 : une Vue d'ensemble ouverte en janvier allumait en rouge « Factures / pièces » de
// l'exercice qui commence. Moins de deux mois écoulés de l'exercice EN COURS : une attention ; ensuite, et pour un exercice
// passé, le rouge d'hier (aucune sévérité posée).
describe('pointsDeLaChecklist — les pièces d’un exercice qui commence', () => {
  const documentDe = (moisEcoules: number, annee: number) =>
    pointsDeLaChecklist(donnees({}), {
      ...CONTEXTE, anneeCourante: 2027, moisEcoules, aujourdHui: '2027-01-15', premierJourDuMois: '2027-01-01',
    }).documentsAttendus.find((d) => d.id === `factures-${annee}`)

  it('février de l’exercice en cours : en attention (en janvier, le point ne se réclame pas, JANV-Q5)', () => {
    expect(documentDe(0, 2027)).toBeUndefined()
    expect(documentDe(1, 2027)).toMatchObject({ ok: false, severite: 'attention' })
  })

  it('à partir du troisième mois, et pour l’exercice révolu encore réclamé : le rouge d’hier', () => {
    expect(documentDe(2, 2027)).toMatchObject({ ok: false })
    expect(documentDe(2, 2027)?.severite).toBeUndefined()
    expect(documentDe(0, 2026)).toMatchObject({ ok: false })
    expect(documentDe(0, 2026)?.severite).toBeUndefined()
  })

  it('la règle seule', () => {
    expect(piecesPasEncoreAttendues(2027, 2027, 0)).toBe(true)
    expect(piecesPasEncoreAttendues(2027, 2027, 1)).toBe(true)
    expect(piecesPasEncoreAttendues(2027, 2027, 2)).toBe(false)
    expect(piecesPasEncoreAttendues(2026, 2027, 0)).toBe(false)
  })
})

// JANV-Q5 : la Vue d'ensemble suit la règle du client (JANV-Q4, `piecesEtAppelsReclames`) — ni « Appels de cotisation » ni
// « Factures / pièces » de l'année qui commence jusqu'au 31 janvier inclus (jour de Paris : `moisEcoules` nul), dès le 1er février
// comme hier. L'exercice révolu encore réclamé garde les siens. Données FICTIVES.
describe('pointsDeLaChecklist — l’année qui commence, avant la fin de son premier mois (JANV-Q5)', () => {
  const piece = (o: Partial<Piece> = {}): Piece => ({
    id: 'x', dossier_id: 'd1', uploaded_by: null, source: 'upload', storage_path: 'd1/x.pdf', nom_fichier: 'x.pdf', storage_hash: null,
    date_piece: '2026-03-10', tiers: 'Papeterie fictive', montant_ht: null, montant_tva: null, montant_ttc: 50, devise: 'EUR', montant_devise: null,
    taux_change: null, conversion_source: null, categorie_id: 'c-fourn', sous_dossier_id: null, type_piece: 'achat', statut: 'a_valider',
    confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null, identite_numero: null,
    identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, part_personnelle_centimes: null, vente_hors_des_factures: false,
    created_at: '2026-03-10T09:00:00Z', updated_at: '2026-03-10T09:00:00Z', ...o,
  })
  const au = (aujourdHui: string, moisEcoules: number, d: Partial<DonneesDeLaChecklist> = {}, c: Partial<ContexteDeLaChecklist> = {}) =>
    pointsDeLaChecklist(donnees(d), {
      ...CONTEXTE, anneeCourante: 2027, moisEcoules, aujourdHui, premierJourDuMois: `${aujourdHui.slice(0, 7)}-01`, ...c,
    }).documentsAttendus.map((x) => x.id)

  it('le 1er et le 31 janvier 2027 : les relevés de 2027 seuls, 2026 réclamé en entier', () => {
    for (const jour of ['2027-01-01', '2027-01-31']) {
      expect(au(jour, 0)).toEqual(expect.arrayContaining(['banque-2026', 'cotisations-2026', 'factures-2026', 'banque-2027']))
      expect(au(jour, 0)).not.toContain('cotisations-2027')
      expect(au(jour, 0)).not.toContain('factures-2027')
    }
  })

  it('le 1er février 2027 : les appels et les pièces de 2027 se réclament comme hier', () => {
    expect(au('2027-02-01', 1)).toEqual(expect.arrayContaining(['banque-2027', 'cotisations-2027', 'factures-2027']))
  })

  it('2026 clos, en janvier : rien de 2027 que ses relevés, aucun appel ni pièce réclamé', () => {
    const ids = au('2027-01-31', 0, {}, { anneesValidees: [2026], frontiere: '2026-12-31' })
    expect(ids.filter((id) => /-202[67]$/.test(id))).toEqual(['banque-2027'])
  })

  it('la mention des pièces sans date passe sur l’exercice révolu en janvier, même satisfait ; sur 2027 dès février', () => {
    const d = { piecesAValider: [piece({ id: 'sd', date_piece: null }), piece({ id: 'p26', date_piece: '2026-04-02' })] }
    const detail = (jour: string, mois: number, id: string) => pointsDeLaChecklist(donnees(d), {
      ...CONTEXTE, anneeCourante: 2027, moisEcoules: mois, aujourdHui: jour, premierJourDuMois: `${jour.slice(0, 7)}-01`,
    }).documentsAttendus.find((x) => x.id === id)
    expect(detail('2027-01-15', 0, 'factures-2026')).toMatchObject({ ok: true })
    expect(detail('2027-01-15', 0, 'factures-2026')?.detail).toMatch(/1 pièce sans date, rattachée à aucun exercice/)
    expect(detail('2027-01-15', 0, 'factures-2026')).not.toHaveProperty('mention')
    expect(detail('2027-02-01', 1, 'factures-2026')).toBeUndefined()
    expect(detail('2027-02-01', 1, 'factures-2027')?.detail).toMatch(/1 pièce sans date/)
  })
})

// FE-007 : les factures d'achat reçues hors de la plateforme, en attention, jamais une erreur ; zéro tant que la recherche n'est
// pas faite ou qu'elle n'a pas tout lu ; le bouton mène à Justificatifs, sur l'exercice des pièces comptées.
describe('pointsDeLaChecklist — les factures d’achat reçues hors de la plateforme (FE-007)', () => {
  const point = (d: DonneesDeLaChecklist) =>
    pointsDeLaChecklist(d, CONTEXTE).tousLesPointsATraiter.find((p) => p.id === 'achats-recus-hors-de-la-plateforme')

  it('compte une recherche finie, en attention, vers Justificatifs et l’exercice des pièces', () => {
    const recherche = {
      etat: 'trouvees' as const, dossierId: 'd', sansTexte: 0,
      factures: [{ id: 'p1', datePiece: '2026-10-12', signal: 'tva_fr' as const }, { id: 'p2', datePiece: '2026-11-03', signal: 'siren' as const }],
    }
    expect(point(donnees({ facturesHorsPlateforme: recherche }))).toMatchObject({ nb: 2, severite: 'attention', cible: 'pieces', exercice: 2026 })
    expect(point(donnees({ facturesHorsPlateforme: recherche }))?.detail).toMatch(/01\/09\/2027/)
  })

  it('se tait sans recherche et sur une recherche qui n’a pas tout lu', () => {
    expect(point(donnees({}))?.nb).toBe(0)
    expect(point(donnees({ facturesHorsPlateforme: { etat: 'incomplete', dossierId: 'd', motif: 'coupée' } }))?.nb).toBe(0)
  })
})

// BNC-027 et BNC-136 : les chèques du relevé passés dans les premiers jours de janvier, en attention, vers Banque et l'exercice
// des mouvements ; rien en engagement ni sous un exercice précédent validé (lib/chequesDuPassageDAnnee.ts).
describe('pointsDeLaChecklist — les chèques du passage d’année (BNC-027, BNC-136)', () => {
  const point = (d: DonneesDeLaChecklist, c: ContexteDeLaChecklist = CONTEXTE) =>
    pointsDeLaChecklist(d, c).tousLesPointsATraiter.find((p) => p.id === 'cheques-du-passage-d-annee')
  const lignes = [
    ligne({ id: 'r', date: '2026-01-05', libelle: 'REMISE CHEQUES 12', montant: 300, statut: 'non_rapprochee' }),
    ligne({ id: 'v', date: '2026-01-06', libelle: 'VIR SEPA', montant: 50, statut: 'non_rapprochee' }),
  ]

  it('compte le chèque, en attention, vers Banque et son exercice', () => {
    expect(point(donnees({ lignes }))).toMatchObject({
      nb: 1, severite: 'attention', cible: 'banque', exercice: 2026, action: 'Voir ces mouvements',
      label: 'chèque passé au relevé entre le 1er et le 15 janvier — reçu ou émis en décembre, il compte dans l’exercice précédent',
    })
    expect(point(donnees({ lignes }))?.detail).toContain('exercice 2025 s’il date de décembre')
  })

  it('se tait en engagement et sous un exercice précédent validé', () => {
    expect(point(donnees({ lignes }), { ...CONTEXTE, anneesValidees: [2025] })?.nb).toBe(0)
    expect(point(donnees({ lignes }), { ...CONTEXTE, modele: { ...CONTEXTE.modele, mode: 'engagement' } })?.nb).toBe(0)
  })
})

// OEC9Q2-Q1 (A) : un mouvement du relevé au-delà de dix fois la médiane des mouvements du même sens de son exercice, dès trente
// mouvements de ce sens (lib/montantsInhabituels.ts) ; une attention vers Banque et l'exercice ; muette sur un relevé lu en partie.
describe('pointsDeLaChecklist — le montant inhabituel d’un mouvement du relevé (OEC9Q2-Q1)', () => {
  const point = (d: DonneesDeLaChecklist, c: ContexteDeLaChecklist = CONTEXTE) =>
    pointsDeLaChecklist(d, c).tousLesPointsATraiter.find((p) => p.id === 'montants-inhabituels')
  const lignes = [
    ...Array.from({ length: 30 }, (_, i) => ligne({ id: `d${i}`, date: '2026-03-02', montant: -40 })),
    ligne({ id: 'gros', date: '2026-06-10', libelle: 'VIR NOM FICTIF', montant: -2_000 }),
  ]

  it('nomme le mouvement, en attention, vers Banque et son exercice, sans le libellé de la banque', () => {
    const p = point(donnees({ lignes }))
    expect(p).toMatchObject({ nb: 1, severite: 'attention', cible: 'banque', exercice: 2026, action: 'Voir ces mouvements' })
    expect(p?.detail).toMatch(/le débit du 10\/06\/2026/)
    expect(p?.detail).not.toContain('NOM FICTIF')
  })

  it('se tait sous trente mouvements du sens, sur un relevé lu en partie, dans un exercice validé', () => {
    expect(point(donnees({ lignes: lignes.slice(2) }))?.nb).toBe(0)
    expect(point(donnees({ lignes, controlesReleves: null }))?.nb).toBe(0)
    expect(point(donnees({ lignes }), { ...CONTEXTE, anneesValidees: [2026] })?.nb).toBe(0)
    expect(point(donnees({}))).toMatchObject({ nb: 0, severite: 'attention' })
  })
})

// DAS2 : le point de l'an dernier, et son silence quand les CATÉGORIES (ou les pièces) ne sont pas lues en entier — une catégorie
// non lue ferait manquer le poste d'une pièce d'honoraires, donc un bénéficiaire : le point se tait plutôt que de compter moins.
describe('la DAS2 de l’an dernier', () => {
  const RETRO: Categorie = { id: 'c-retro', dossier_id: null, code: 'retro', libelle: 'Rétrocessions', ordre: 3, compte_comptable: '622600', poste_2035: 'Honoraires rétrocédés' }
  const retrocession: Piece = {
    id: 'r1', dossier_id: 'd1', uploaded_by: null, source: 'upload', storage_path: 'd1/r1.pdf', nom_fichier: 'r1.pdf', storage_hash: null,
    date_piece: '2025-03-01', tiers: 'Remplaçante fictive', montant_ht: 3000, montant_tva: 0, montant_ttc: 3000, devise: 'EUR', montant_devise: null,
    taux_change: null, conversion_source: null, categorie_id: 'c-retro', sous_dossier_id: null, type_piece: 'achat', statut: 'validee',
    confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null, identite_numero: null,
    identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, part_personnelle_centimes: null, vente_hors_des_factures: false,
    created_at: '2025-03-01T09:00:00Z', updated_at: '2025-03-01T09:00:00Z',
  }
  const paiement = ligne({ id: 'm-r1', date: '2025-03-10', montant: -3000, statut: 'rapprochee', piece_id: 'r1' })
  const FEVRIER: ContexteDeLaChecklist = { ...CONTEXTE, aujourdHui: '2026-02-10', moisEcoules: 1, premierJourDuMois: '2026-02-01' }
  const das2 = (o: Partial<DonneesDeLaChecklist>) => pointsDeLaChecklist(
    donnees({ piecesValidees: [retrocession], categories: [RETRO], lignes: [paiement], ...o }), FEVRIER,
  ).tousLesPointsATraiter.find((x) => x.id === 'das2-a-deposer')
  it('compte le bénéficiaire au-delà du seuil, lu en entier', () => {
    expect(das2({})?.nb).toBe(1)
    expect(das2({})?.detail).toContain('Remplaçante fictive')
  })
  it('se tait quand les catégories ou les pièces sont lues en partie', () => {
    expect(das2({ entreesDeLaDas2Incompletes: 'les catégories : 1 000 lues sur 1 200' })?.nb).toBe(0)
    expect(das2({ entreesDeLaDas2Incompletes: 'les catégories : 1 000 lues sur 1 200' })?.detail).toBeUndefined()
  })
  // das2#1 (relecture adverse du 01/01/2027) : un virement au remplaçant classé sur le relevé, sans pièce, que la 2035 compte en AC ;
  // le détail le rappelle, et des ventilations lues en partie font taire le point.
  it('rappelle la somme classée sans pièce ; se tait sur des ventilations lues en partie', () => {
    const virement = ligne({ id: 'm-sans-piece', date: '2025-06-10', montant: -800, statut: 'rapprochee', categorie_id: 'c-retro' })
    const point = das2({ lignes: [paiement, virement] })
    expect(point?.nb).toBe(1)
    expect(point?.detail).toContain('1 somme classée sans pièce (800,00\u00a0€), bénéficiaire à identifier, s’ajoute peut-être à l’un d’eux.')
    expect(das2({ lignes: [paiement, virement], ventilationsPartielles: true })?.nb).toBe(0)
  })
})

// BNC-048 : une amende probable classée sous une catégorie de charge, en attention, vers Banque ; rien en engagement, rien sur des
// ventilations lues en partie (lib/amendesEnCharge.ts).
describe('pointsDeLaChecklist — les amendes classées en charge (BNC-048)', () => {
  const point = (d: DonneesDeLaChecklist, c: ContexteDeLaChecklist = CONTEXTE) =>
    pointsDeLaChecklist(d, c).tousLesPointsATraiter.find((p) => p.id === 'amendes-en-charge')
  const FRAIS: Categorie = {
    id: 'c-frais', dossier_id: null, code: 'frais_vehicule', libelle: 'Frais de véhicules', ordre: 1, compte_comptable: '625100', poste_2035: 'Frais de véhicules',
  }
  const lignes = [
    ligne({ id: 'a', date: '2026-03-10', libelle: 'PAIEMENT CB AMENDES.GOUV', montant: -135, statut: 'rapprochee', categorie_id: 'c-frais' }),
    ligne({ id: 'b', date: '2026-03-12', libelle: 'PAIEMENT CB PEAGE', montant: -12, statut: 'rapprochee', categorie_id: 'c-frais' }),
  ]

  it('compte l’amende, en attention, vers Banque et son exercice, sans le libellé de la banque', () => {
    const p = point(donnees({ lignes, categories: [FRAIS] }))
    expect(p).toMatchObject({
      nb: 1, severite: 'attention', cible: 'banque', exercice: 2026, action: 'Voir ces amendes',
      label: 'amende probable classée en charge — une amende pénale n’est pas déductible',
    })
    expect(p?.detail).toContain('le mouvement du 10/03/2026')
    expect(p?.detail).not.toContain('AMENDES.GOUV')
  })

  it('se tait en engagement et sur des ventilations lues en partie', () => {
    expect(point(donnees({ lignes, categories: [FRAIS] }), { ...CONTEXTE, modele: { ...CONTEXTE.modele, mode: 'engagement' } })?.nb).toBe(0)
    expect(point(donnees({ lignes, categories: [FRAIS], ventilationsPartielles: true }))?.nb).toBe(0)
  })
})

// IJ-GAINS-Q1 (A) : une indemnité journalière probable rangée en « Gains divers », en attention, vers Banque ; le point NOT-075 ne la
// lit pas (un autre poste) ; rien en engagement, rien sur des ventilations lues en partie (lib/indemnitesJournalieresEnGainsDivers.ts).
describe('pointsDeLaChecklist — les indemnités journalières rangées en gains divers (IJ-GAINS-Q1)', () => {
  const point = (d: DonneesDeLaChecklist, c: ContexteDeLaChecklist = CONTEXTE, id = 'indemnites-journalieres-en-gains-divers') =>
    pointsDeLaChecklist(d, c).tousLesPointsATraiter.find((p) => p.id === id)
  const GAINS: Categorie = {
    id: 'c-gd', dossier_id: null, code: 'gains_divers', libelle: 'Gains divers', ordre: 91, compte_comptable: '758000', poste_2035: 'Gains divers',
  }
  const lignes = [
    ligne({ id: 'a', date: '2026-03-10', libelle: 'VIR CPAM DE PARIS IJ', montant: 1240, statut: 'rapprochee', categorie_id: 'c-gd' }),
    ligne({ id: 'b', date: '2026-03-12', libelle: 'REMB ASSURANCE', montant: 80, statut: 'rapprochee', categorie_id: 'c-gd' }),
  ]

  it('compte l’indemnité, en attention, vers Banque et son exercice, sans le libellé de la banque ; l’autre point se tait', () => {
    const d = donnees({ lignes, categories: [GAINS] })
    const p = point(d)
    expect(p).toMatchObject({
      nb: 1, severite: 'attention', cible: 'banque', exercice: 2026, action: 'Voir ces recettes',
      label: 'indemnité journalière probable rangée en gains divers — hors de la case DB',
    })
    expect(p?.detail).toContain('le mouvement du 10/03/2026')
    expect(p?.detail).not.toContain('CPAM')
    expect(point(d, CONTEXTE, 'indemnites-journalieres-a-verifier')?.nb).toBe(0)
  })

  it('se tait en engagement et sur des ventilations lues en partie', () => {
    expect(point(donnees({ lignes, categories: [GAINS] }), { ...CONTEXTE, modele: { ...CONTEXTE.modele, mode: 'engagement' } })?.nb).toBe(0)
    expect(point(donnees({ lignes, categories: [GAINS], ventilationsPartielles: true }))?.nb).toBe(0)
  })
})

// BNC-066 : un versement probable à une assurance-vie classé sous une catégorie de charge, en attention, vers Banque ; rien en
// engagement, rien sur des ventilations lues en partie (lib/assurancesVieEnCharge.ts).
describe('pointsDeLaChecklist — les assurances-vie classées en charge (BNC-066)', () => {
  const point = (d: DonneesDeLaChecklist, c: ContexteDeLaChecklist = CONTEXTE) =>
    pointsDeLaChecklist(d, c).tousLesPointsATraiter.find((p) => p.id === 'assurances-vie-en-charge')
  const ASSURANCE: Categorie = {
    id: 'c-assurance', dossier_id: null, code: 'assurance', libelle: 'Assurances', ordre: 1, compte_comptable: '616000', poste_2035: 'Primes d\'assurances',
  }
  const lignes = [
    ligne({ id: 'a', date: '2026-03-10', libelle: 'PRLV SEPA PREDICA ASSURANCE VIE', montant: -150, statut: 'rapprochee', categorie_id: 'c-assurance' }),
    ligne({ id: 'b', date: '2026-03-12', libelle: 'PRLV SEPA RC PRO', montant: -40, statut: 'rapprochee', categorie_id: 'c-assurance' }),
  ]

  it('compte le versement, en attention, vers Banque et son exercice, sans le libellé de la banque', () => {
    const p = point(donnees({ lignes, categories: [ASSURANCE] }))
    expect(p).toMatchObject({
      nb: 1, severite: 'attention', cible: 'banque', exercice: 2026, action: 'Voir ces versements',
      label: 'versement probable à une assurance-vie classé en charge — une prime d’assurance-vie n’est pas déductible',
    })
    expect(p?.detail).toContain('le mouvement du 10/03/2026')
    expect(p?.detail).not.toContain('PREDICA')
  })

  it('l’assurance-vie adossée à un emprunt ou à une prévoyance se dit à part, « à confirmer », jamais dans les deux (ASSVIE-Q1 (B))', () => {
    const adossees = [
      ...lignes,
      ligne({ id: 'c', date: '2026-04-10', libelle: 'PRLV ASSURANCE VIE EMPRUNTEUR', montant: -30, statut: 'rapprochee', categorie_id: 'c-assurance' }),
      ligne({ id: 'd', date: '2026-04-11', libelle: 'PRLV ASS VIE PREVOYANCE', montant: -25, statut: 'rapprochee', categorie_id: 'c-assurance' }),
    ]
    const tous = pointsDeLaChecklist(donnees({ lignes: adossees, categories: [ASSURANCE] }), CONTEXTE).tousLesPointsATraiter
    expect(tous.find((x) => x.id === 'assurances-vie-en-charge')?.nb).toBe(1)
    const p = tous.find((x) => x.id === 'assurances-vie-a-confirmer')
    expect(p).toMatchObject({
      nb: 2, severite: 'attention', cible: 'banque', exercice: 2026,
      label: 'versements à une assurance-vie adossée à une prévoyance, une retraite ou un emprunt, classés en charge — à confirmer',
    })
    expect(p?.detail).toContain('BOI-BNC-BASE-40-60-30, § 340')
    expect(p?.detail).not.toContain('EMPRUNTEUR')
    expect(pointsDeLaChecklist(donnees({ lignes: adossees, categories: [ASSURANCE], ventilationsPartielles: true }), CONTEXTE)
      .tousLesPointsATraiter.find((x) => x.id === 'assurances-vie-a-confirmer')?.nb).toBe(0)
  })

  it('se tait en engagement et sur des ventilations lues en partie', () => {
    expect(point(donnees({ lignes, categories: [ASSURANCE] }), { ...CONTEXTE, modele: { ...CONTEXTE.modele, mode: 'engagement' } })?.nb).toBe(0)
    expect(point(donnees({ lignes, categories: [ASSURANCE], ventilationsPartielles: true }))?.nb).toBe(0)
  })
})

// NOT-084 (comparaison n° 8) : un prélèvement probable de l'impôt sur le revenu classé sous une catégorie de charge, en attention,
// vers Banque ; rien en engagement, rien sur des ventilations lues en partie (lib/impotsPersonnelsEnCharge.ts).
describe('pointsDeLaChecklist — les impôts personnels classés en charge (NOT-084)', () => {
  const point = (d: DonneesDeLaChecklist, c: ContexteDeLaChecklist = CONTEXTE) =>
    pointsDeLaChecklist(d, c).tousLesPointsATraiter.find((p) => p.id === 'impots-personnels-en-charge')
  const IMPOTS: Categorie = {
    id: 'c-impots', dossier_id: null, code: 'impots', libelle: 'Autres impôts', ordre: 1, compte_comptable: '637800', poste_2035: 'Autres impôts',
  }
  const lignes = [
    ligne({ id: 'a', date: '2026-03-15', libelle: 'PRLV SEPA DGFIP PRELEVEMENT A LA SOURCE', montant: -420, statut: 'rapprochee', categorie_id: 'c-impots' }),
    ligne({ id: 'b', date: '2026-03-20', libelle: 'PRLV SEPA DGFIP CFE 2026', montant: -310, statut: 'rapprochee', categorie_id: 'c-impots' }),
  ]

  it('compte le prélèvement, en attention, vers Banque et son exercice, sans le libellé de la banque ; la CFE n’y est pas', () => {
    const p = point(donnees({ lignes, categories: [IMPOTS] }))
    expect(p).toMatchObject({
      nb: 1, severite: 'attention', cible: 'banque', exercice: 2026, action: 'Voir ces prélèvements',
      label: 'impôt personnel probable classé en charge — l’impôt sur le revenu n’est pas déductible',
    })
    expect(p?.detail).toContain('le mouvement du 15/03/2026')
    expect(p?.detail).not.toContain('DGFIP')
  })

  it('se tait en engagement et sur des ventilations lues en partie', () => {
    expect(point(donnees({ lignes, categories: [IMPOTS] }), { ...CONTEXTE, modele: { ...CONTEXTE.modele, mode: 'engagement' } })?.nb).toBe(0)
    expect(point(donnees({ lignes, categories: [IMPOTS], ventilationsPartielles: true }))?.nb).toBe(0)
  })
})

// Comparaison n° 6 (SOC-043, PAMC-023) : l'échéance de novembre de l'Urssaf sans part « autres impôts » dans tout l'exercice, en
// attention, vers Cotisations, sans exercice ; rien en engagement, rien sur un relevé lu en partie (lib/formationProfessionnelleNonSaisie.ts).
describe('pointsDeLaChecklist — la contribution à la formation professionnelle restée en BK (comparaison n° 6)', () => {
  const point = (d: DonneesDeLaChecklist, c: ContexteDeLaChecklist = CONTEXTE) =>
    pointsDeLaChecklist(d, c).tousLesPointsATraiter.find((p) => p.id === 'formation-professionnelle-non-saisie')
  const novembre: CotisationDeclaree = {
    id: 'nov', dossier_id: 'd1', echeance: '2026-11-05', montant_appele: 640, montant_verse: null, montant_csg_crds: 60,
    created_at: '2026-10-20T09:00:00Z', previsionnel: false, paiement_personnel_le: null,
    organisme: 'urssaf', annee_payee: 2026, nature: 'provisionnelle', part_regularisation: null, montant_autres_impots: null,
  }
  const lignes = [ligne({ id: 'p', date: '2026-11-05', libelle: 'PRLV URSSAF', montant: -640, statut: 'rapprochee', cotisation_id: 'nov' })]

  it('compte l’exercice, en attention, vers Cotisations, sans exercice ni libellé de la banque', () => {
    const p = point(donnees({ cotisations: [novembre], lignes }))
    expect(p).toMatchObject({ nb: 1, severite: 'attention', cible: 'cotisations', action: 'Saisir la part dans Cotisations' })
    expect(p?.exercice).toBeUndefined()
    expect(p?.detail).toContain('2026 : échéance de l’Urssaf du 05/11/2026')
    expect(p?.detail).not.toContain('PRLV')
  })

  it('se tait la part saisie, en engagement et sur un relevé lu en partie', () => {
    expect(point(donnees({ cotisations: [{ ...novembre, montant_autres_impots: 120 }], lignes }))?.nb).toBe(0)
    expect(point(donnees({ cotisations: [novembre], lignes }), { ...CONTEXTE, modele: { ...CONTEXTE.modele, mode: 'engagement' } })?.nb).toBe(0)
    expect(point(donnees({ cotisations: [novembre], lignes, paiementsPartiels: true }))?.nb).toBe(0)
  })
})

// TVA-179 à TVA-182 : le dépassement des seuils de la franchise en base, en attention, vers l'onglet TVA, dans le paramétrage ;
// muet hors de la franchise et sur une lecture partielle (lib/seuilsDeLaFranchise.ts).
describe('pointsDeLaChecklist — les seuils de la franchise en base (TVA-179 à TVA-182)', () => {
  const recettes = { etat: 'lues' as const, dossierId: 'd1', chiffreDAffaires: (debut: string, fin: string) => (debut <= '2026-08-03' && fin >= '2026-08-03' ? 4_200_000 : 0), debutActivite: { etat: 'lu' as const, date: null }, soinsRembourses: () => 0 }
  const enFranchise: ContexteDeLaChecklist = { ...CONTEXTE, assujettiTva: false, statutTva: 'franchise' }
  const point = (d: DonneesDeLaChecklist, c: ContexteDeLaChecklist) => pointsDeLaChecklist(d, c)

  it('dit le dépassement, en attention, dans le paramétrage, vers l’onglet TVA, sans régler l’exercice de l’en-tête', () => {
    const p = point(donnees({ franchise: recettes }), enFranchise)
    expect(p.pointsParametrage.find((x) => x.id === 'franchise-en-base-depassee'))
      .toMatchObject({ nb: 1, severite: 'attention', cible: 'tva' })
    expect(p.tousLesPointsATraiter.find((x) => x.id === 'franchise-en-base-depassee')?.detail).toMatch(/le 03\/08\/2026/)
  })

  it('se tait hors de la franchise, sans lecture et sur une lecture partielle', () => {
    const nb = (d: DonneesDeLaChecklist, c: ContexteDeLaChecklist) =>
      point(d, c).tousLesPointsATraiter.find((x) => x.id === 'franchise-en-base-depassee')?.nb
    expect(nb(donnees({ franchise: recettes }), CONTEXTE)).toBe(0)
    expect(nb(donnees({}), enFranchise)).toBe(0)
    expect(nb(donnees({ franchise: { etat: 'illisible', dossierId: 'd1', motif: 'coupée' } }), enFranchise)).toBe(0)
  })
})

// TVA4-Q1 (A), TVA3-Q1 (A) : le même point lu par nature de recette (lib/franchiseParNatureLecture.ts). Ses natures absentes, ou le
// drapeau de la préparée 39 baissé, le point est celui d'hier à l'octet (le jugement sur les chiffres que la lecture d'hier en tire) ;
// le drapeau levé en simulation, les natures lues le changent, et le détail le dit par nature.
describe('pointsDeLaChecklist — la franchise en base jugée par nature de recette (TVA4-Q1, préparée 39)', () => {
  const HONORAIRES: Categorie = {
    id: 'c-hon', dossier_id: 'd1', code: 'hon', libelle: 'Honoraires', ordre: 1, compte_comptable: '706000', poste_2035: 'Recettes',
  }
  const EXONEREES: Categorie = {
    id: 'c-exo', dossier_id: 'd1', code: 'exo', libelle: 'Exonérées', ordre: 2, compte_comptable: '706200', poste_2035: 'Recettes',
  }
  // 2025 : 36 000 € d'honoraires et 12 000 € exonérés ; le cumul passe le seuil majoré d'hier (dit en 2025 et pour 2026), pas sans
  // les exonérées. 2026 : 60 000 € d'honoraires, au-delà des seuils propres de l'activité d'un avocat.
  const lignes = [
    ligne({ id: 'h', date: '2025-03-01', montant: 36_000, statut: 'rapprochee', categorie_id: HONORAIRES.id }),
    ligne({ id: 'x', date: '2025-04-01', montant: 12_000, statut: 'rapprochee', categorie_id: EXONEREES.id }),
  ]
  const de2026 = ligne({ id: 'h26', date: '2026-06-01', montant: 60_000, statut: 'rapprochee', categorie_id: HONORAIRES.id })
  const sourcesDe = (l: LigneBancaire[]): SourcesDuChiffreDAffaires => ({
    dossierId: 'd1', piecesDeVente: [], lignes: l, ventilations: [], reglements: [], categories: [HONORAIRES, EXONEREES],
    ventesFacturees: ventesFactureesVides('d1'), encaissees: [],
    caisse: { dossierId: 'd1', enBase: false, lignes: [], complete: false, motif: 'la caisse n’est pas en base' },
    ecrituresLibres: ECRITURES_LIBRES_ABSENTES,
  })
  const recettesDe = (l: LigneBancaire[]): RecettesDeLaFranchise => ({
    etat: 'lues', dossierId: 'd1', sources: sourcesDe(l), mouvementsDesSoins: new Set(), assujettiTva: false, debutActivite: { etat: 'lu', date: null },
  })
  const recettes = recettesDe(lignes)
  const parNature = (natures: NaturesDeLaFranchise, r: RecettesDeLaFranchise = recettes): FranchiseParNatureLue =>
    ({ etat: 'par_nature', dossierId: 'd1', recettes: r, natures })
  const exonerees: NaturesDeLaFranchise = {
    etat: 'lues', dossierId: 'd1', seuilsPropres: false, natures: [{ dossier_id: 'd1', categorie_id: EXONEREES.id, nature: 'exoneree' }],
  }
  const avocat: NaturesDeLaFranchise = {
    etat: 'lues', dossierId: 'd1', seuilsPropres: true, natures: [{ dossier_id: 'd1', categorie_id: HONORAIRES.id, nature: 'activite_propre' }],
  }
  const enFranchise: ContexteDeLaChecklist = { ...CONTEXTE, assujettiTva: false, statutTva: 'franchise' }
  const point = (f: DonneesDeLaChecklist['franchise']) =>
    pointsDeLaChecklist(donnees({ franchise: f }), enFranchise).tousLesPointsATraiter.find((x) => x.id === 'franchise-en-base-depassee')
  // Le chemin d'hier : la lecture d'hier (lib/seuilsDeLaFranchiseLecture.ts) rend ces chiffres, que le point juge.
  const commeHier = (l: LigneBancaire[]) => {
    const chiffres = chiffresDeLaFranchise(sourcesDe(l), new Set(), false, 'tresorerie')
    if (!chiffres.ok) throw new Error(chiffres.motif)
    return point({
      etat: 'lues', dossierId: 'd1', chiffreDAffaires: chiffres.chiffreDAffaires, soinsRembourses: chiffres.soinsRembourses,
      debutActivite: { etat: 'lu', date: null },
    })
  }
  const hier = commeHier(lignes)

  it('le drapeau est levé avec la migration ; le chemin d’hier dit le dépassement de 2025', () => {
    expect(NATURES_ET_SEUILS_PROPRES_PREVUS).toBe(true)
    expect(hier).toMatchObject({ nb: 2, severite: 'attention', cible: 'tva' })
  })

  it('les natures absentes, ou le drapeau baissé, rendent le point d’hier à l’octet', () => {
    drapeauDesNatures.leve = false
    expect(JSON.stringify(point(parNature(NATURES_ABSENTES)))).toBe(JSON.stringify(hier))
    expect(JSON.stringify(point(parNature(exonerees)))).toBe(JSON.stringify(hier))
    expect(JSON.stringify(point(parNature(avocat)))).toBe(JSON.stringify(hier))
    const avec2026 = [...lignes, de2026]
    expect(JSON.stringify(point(parNature(avocat, recettesDe(avec2026))))).toBe(JSON.stringify(commeHier(avec2026)))
    drapeauDesNatures.leve = true
    expect(JSON.stringify(point(parNature(NATURES_ABSENTES)))).toBe(JSON.stringify(hier))
  })

  it('levé en simulation : les exonérées hors du cumul, le point se tait ; les seuils propres disent leur détail par nature', () => {
    drapeauDesNatures.leve = true
    expect(point(parNature(exonerees))?.nb).toBe(0)
    const avec2026 = [...lignes, de2026]
    const propre = point(parNature(avocat, recettesDe(avec2026)))
    expect(propre).toMatchObject({ nb: 1, severite: 'attention', cible: 'tva', action: hier?.action })
    expect(propre?.detail).not.toBe(commeHier(avec2026)?.detail)
    expect(propre?.detail).toContain(RESERVE_DES_RECETTES_SANS_CATEGORIE)
  })

  it('levé en simulation, des natures lues en partie : le point se tait', () => {
    drapeauDesNatures.leve = true
    expect(point(parNature({ etat: 'illisibles', dossierId: 'd1', motif: 'coupée' }))?.nb).toBe(0)
    expect(point(parNature({ ...exonerees, dossierId: 'd2' }))?.nb).toBe(0)
  })
})

// TVACMP-Q1 (A), la préparée 43 : les recettes des catégories « taxable » d'un dossier exonéré, confrontées aux seuils de la franchise
// (lib/franchiseDesRecettesTaxables.ts). Le drapeau baissé (le vrai), aucun point — la liste d'hier ; levé en simulation, une attention
// du paramétrage, vers l'onglet TVA, muette sans catégorie « taxable », sur une lecture partielle et hors d'un dossier exonéré.
describe('pointsDeLaChecklist — les recettes taxables d’un dossier exonéré (TVACMP-Q1, préparée 43)', () => {
  const SOINS: Categorie = {
    id: 'c-soins', dossier_id: 'd1', code: 'soins', libelle: 'Soins', ordre: 1, compte_comptable: '706000', poste_2035: 'Recettes',
  }
  const EXPERTISES: Categorie = {
    id: 'c-exp', dossier_id: 'd1', code: 'exp', libelle: 'Expertises', ordre: 2, compte_comptable: '706100', poste_2035: 'Recettes',
  }
  // 2026 : 80 000 € de soins ; 30 000 € d'expertises en mars et 12 000 € le 03/08 — leur cumul passe 41 250 € ce jour-là.
  const lignes = [
    ligne({ id: 's', date: '2026-02-01', montant: 80_000, statut: 'rapprochee', categorie_id: SOINS.id }),
    ligne({ id: 'e1', date: '2026-03-01', montant: 30_000, statut: 'rapprochee', categorie_id: EXPERTISES.id }),
    ligne({ id: 'e2', date: '2026-08-03', montant: 12_000, statut: 'rapprochee', categorie_id: EXPERTISES.id }),
  ]
  const recettes: RecettesDeLaFranchise = {
    etat: 'lues', dossierId: 'd1', mouvementsDesSoins: new Set(), assujettiTva: false, debutActivite: { etat: 'lu', date: null },
    sources: {
      dossierId: 'd1', piecesDeVente: [], lignes, ventilations: [], reglements: [], categories: [SOINS, EXPERTISES],
      ventesFacturees: ventesFactureesVides('d1'), encaissees: [],
      caisse: { dossierId: 'd1', enBase: false, lignes: [], complete: false, motif: 'la caisse n’est pas en base' },
      ecrituresLibres: ECRITURES_LIBRES_ABSENTES,
    },
  }
  const taxables: NaturesDeLaFranchise = {
    etat: 'lues', dossierId: 'd1', seuilsPropres: false, natures: [{ dossier_id: 'd1', categorie_id: EXPERTISES.id, nature: 'taxable' }],
  }
  const parNature = (natures: NaturesDeLaFranchise): FranchiseParNatureLue => ({ etat: 'par_nature', dossierId: 'd1', recettes, natures })
  const EXONERE: ContexteDeLaChecklist = { ...CONTEXTE, assujettiTva: false, statutTva: 'exonere' }
  const ID = 'franchise-des-recettes-taxables-depassee'
  const points = (f: DonneesDeLaChecklist['franchise'], c: ContexteDeLaChecklist = EXONERE) => pointsDeLaChecklist(donnees({ franchise: f }), c)

  it('le drapeau, levé avec la migration (310), passé baissé : aucun point, la liste d’hier', () => {
    expect(NATURE_TAXABLE_PREVUE).toBe(true)
    drapeauTaxable.leve = false
    const baisse = points(parNature(taxables))
    expect(baisse.tousLesPointsATraiter.find((x) => x.id === ID)).toBeUndefined()
    // Les mêmes points, les mêmes mots, qu'une Vue d'ensemble d'hier sans les natures ni les recettes.
    expect(JSON.stringify(baisse.tousLesPointsATraiter)).toBe(JSON.stringify(points(null).tousLesPointsATraiter))
  })

  it('levé en simulation : le dépassement des recettes taxables, en attention, dans le paramétrage, vers l’onglet TVA', () => {
    drapeauTaxable.leve = true
    const p = points(parNature(taxables))
    expect(p.pointsParametrage.find((x) => x.id === ID)).toMatchObject({
      nb: 1, severite: 'attention', cible: 'tva', action: 'Voir le statut de TVA',
      label: 'seuil de la franchise en base dépassé par les recettes dites taxables — leur TVA est à examiner',
    })
    const detail = p.tousLesPointsATraiter.find((x) => x.id === ID)?.detail
    expect(detail).toMatch(/^Recettes taxables de 2026 : le cumul depuis le 1er janvier passe au-delà du seuil de 41\s250,00\s€ le 03\/08\/2026/)
    expect(detail).toContain(RESERVE_DES_RECETTES_TAXABLES)
    // Les soins ne comptent pas : 42 000 €, jamais 122 000 €.
    expect(detail).toMatch(/\(42\s000,00\s€\)/)
    // Le point de la franchise d'un dossier en franchise reste muet pour un exonéré.
    expect(p.tousLesPointsATraiter.find((x) => x.id === 'franchise-en-base-depassee')?.nb).toBe(0)
  })

  it('levé en simulation : muet sans catégorie « taxable », sur des natures lues en partie, hors d’un dossier exonéré, sans lecture', () => {
    drapeauTaxable.leve = true
    const nb = (f: DonneesDeLaChecklist['franchise'], c: ContexteDeLaChecklist = EXONERE) => points(f, c).tousLesPointsATraiter.find((x) => x.id === ID)?.nb
    expect(nb(parNature({ ...taxables, natures: [] }))).toBe(0)
    expect(nb(parNature({ etat: 'illisibles', dossierId: 'd1', motif: 'coupée' }))).toBe(0)
    expect(nb(parNature({ ...taxables, dossierId: 'd2' }))).toBe(0)
    expect(nb(parNature(taxables), { ...EXONERE, statutTva: 'franchise' })).toBe(0)
    expect(nb(parNature(taxables), { ...EXONERE, statutTva: 'redevable', assujettiTva: true })).toBe(0)
    expect(nb(null)).toBe(0)
    expect(nb({ etat: 'par_nature', dossierId: 'd1', recettes: { etat: 'illisible', dossierId: 'd1', motif: 'coupée' }, natures: taxables })).toBe(0)
    // Une année validée ne se dit plus.
    expect(nb(parNature(taxables), { ...EXONERE, anneesValidees: [2026] })).toBe(0)
  })
})

// TS-001 à TS-003 : un dossier exonéré de TVA dont l'année porte des salaires (BB) — la taxe sur les salaires à examiner, en
// attention, sans nombre ni exercice, vers l'onglet TVA ; rien d'un autre statut, ni sur une lecture partielle
// (lib/taxeSurLesSalaires.ts).
describe('pointsDeLaChecklist — la taxe sur les salaires à examiner (TS-001 à TS-003)', () => {
  const point = (d: DonneesDeLaChecklist, c: ContexteDeLaChecklist) =>
    pointsDeLaChecklist(d, c).tousLesPointsATraiter.find((p) => p.id === 'taxe-sur-les-salaires-a-examiner')
  const SALAIRES: Categorie = {
    id: 'c-sal', dossier_id: null, code: 'salaires', libelle: 'Salaires', ordre: 1, compte_comptable: '641000', poste_2035: 'Salaires',
  }
  const lignes = [ligne({ id: 's', date: '2026-03-31', libelle: 'VIR SALAIRE', montant: -1500, statut: 'rapprochee', categorie_id: 'c-sal' })]
  const EXONERE: ContexteDeLaChecklist = { ...CONTEXTE, statutTva: 'exonere', assujettiTva: false }

  it('se dit d’un dossier exonéré qui verse des salaires, sans nombre ni exercice, vers l’onglet TVA', () => {
    const p = point(donnees({ lignes, categories: [SALAIRES] }), EXONERE)
    expect(p).toMatchObject({
      nb: 1, severite: 'attention', cible: 'tva', sansNombre: true, action: 'Voir le statut de TVA',
      label: 'taxe sur les salaires à examiner — des salaires versés par un dossier exonéré de TVA',
    })
    expect(p).not.toHaveProperty('exercice')
    expect(p?.detail).toMatch(/^En 2026, 1 500,00 € de salaires nets/)
    expect(p?.detail).not.toContain('VIR SALAIRE')
  })

  it('se tait d’un autre statut, en engagement, et sur une lecture partielle', () => {
    for (const statutTva of ['redevable', 'franchise', null] as const) {
      expect(point(donnees({ lignes, categories: [SALAIRES] }), { ...EXONERE, statutTva })?.nb).toBe(0)
    }
    expect(point(donnees({ lignes, categories: [SALAIRES] }), { ...EXONERE, modele: { ...EXONERE.modele, mode: 'engagement' } })?.nb).toBe(0)
    expect(point(donnees({ lignes, categories: [SALAIRES], ventilationsPartielles: true }), EXONERE)?.nb).toBe(0)
    expect(point(donnees({ lignes, categories: [SALAIRES], paiementsPartiels: true }), EXONERE)?.nb).toBe(0)
    expect(point(donnees({ lignes, categories: [SALAIRES], entreesDeLaDas2Incompletes: 'les catégories : 1 000 lues sur 1 200' }), EXONERE)?.nb).toBe(0)
  })
})

// LES VÉHICULES AUX FRAIS RÉELS (conception 65, § 8) : le même calcul que le préalable de la validation ; absents (le drapeau
// baissé), le point compte zéro — rien à l'écran ; illisibles, il le dit sans compte ; un exercice validé ne se réclame plus.
describe('pointsDeLaChecklist — les véhicules aux frais réels à reprendre (conception 65)', () => {
  const pointDe = (d: DonneesDeLaChecklist, c: ContexteDeLaChecklist = CONTEXTE) =>
    pointsDeLaChecklist(d, c).tousLesPointsATraiter.find((p) => p.id === 'vehicules-au-reel-a-reprendre')
  const location = {
    id: 'l1', dossier_id: 'd1', annee: 2025, immobilisation_id: null, libelle: 'LLD 308', genre: 'voiture_particuliere' as const,
    norme_co2: 'wltp' as const, co2: 120, premiere_mise_en_circulation: '2023-11-15', part_pro_numerateur: 1, part_pro_denominateur: 1,
    loyer_non_deductible: null, loyers_de_l_annee: null, location_debut: '2025-06-01', location_fin: null, modifiee_le: '2025-01-02T10:00:00Z',
  }
  const lus = { etat: 'lus' as const, vehicules: [location], sorties: SORTIES_ABSENTES }

  it('absents : zéro, en erreur, rien à l’écran', () => {
    expect(pointDe(donnees({}))).toMatchObject({ nb: 0, severite: 'erreur', cible: 'informations' })
    expect(pointsDeLaChecklist(donnees({}), CONTEXTE).pointsATraiter.map((p) => p.id)).not.toContain('vehicules-au-reel-a-reprendre')
  })

  it('une location dont la part du loyer reste à saisir : nommée, son année dans le détail ; validé, plus rien', () => {
    const p = pointDe(donnees({ vehiculesAuReel: lus }))
    expect(p).toMatchObject({ nb: 1, detail: expect.stringContaining('LLD 308 (2025)') })
    // Vers Informations, que l'exercice de l'en-tête ne filtre pas : aucun exercice porté (exerciceDesPoints.test.ts).
    expect(p).not.toHaveProperty('exercice')
    expect(pointDe(donnees({ vehiculesAuReel: lus }), { ...CONTEXTE, anneesValidees: [2025] })?.nb).toBe(0)
  })

  it('illisibles : le motif dit, sans compte', () => {
    expect(pointDe(donnees({ vehiculesAuReel: { etat: 'illisibles', motif: 'Les véhicules n’ont pas été lus.' } })))
      .toMatchObject({ nb: 1, sansNombre: true, severite: 'attention', label: 'Les véhicules n’ont pas été lus.' })
  })
})

// LES SORTIES DU REGISTRE À REPRENDRE (conception 63, § 10) : le même calcul que le préalable de la validation ; absentes (le drapeau
// baissé), le point compte zéro — rien à l'écran ; lues en partie, il se tait (`lectureIncomplete` le dit) ; un exercice validé ne se
// réclame plus.
describe('pointsDeLaChecklist — les sorties du registre à reprendre (conception 63)', () => {
  const pointDe = (d: DonneesDeLaChecklist, c: ContexteDeLaChecklist = CONTEXTE) =>
    pointsDeLaChecklist(d, c).tousLesPointsATraiter.find((p) => p.id === 'sorties-a-reprendre')
  const bien = {
    id: 'b1', dossier_id: 'd1', piece_id: null, nature_id: null, libelle: 'Échographe', valeur: 12_000, date_acquisition: '2023-01-01',
    date_mise_en_service: '2023-01-01', duree_annees: 5, created_at: '2023-01-02T09:00:00Z',
  } as Immobilisation
  const sortie = {
    id: 's1', dossier_id: 'd1', immobilisation_id: 'b1', nature: 'cession' as const, date_sortie: '2025-07-01', prix: 9_000,
    quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: null, annees_sous_bareme: [], deduits_du_cumul_repris: null,
    exoneration_numerateur: 1, exoneration_denominateur: 2, modifiee_le: '2025-07-02T10:00:00Z',
  }
  // Une activité commencée en 2022 : l'exercice ne propose aucune exonération, le taux gardé ne l'est plus.
  const conditions = { etat: 'lues' as const, conditions: { debutActivite: '2022-03-01', recettes: new Map<number, number | null>(), motif: null } }
  const lues = { sorties: { etat: 'lues' as const, sorties: [sortie] }, conditionsDesSorties: conditions, immobilisations: [bien] }

  it('absentes : zéro, en erreur, rien à l’écran', () => {
    expect(pointDe(donnees({}))).toMatchObject({ nb: 0, severite: 'erreur', cible: 'immobilisations' })
    expect(pointsDeLaChecklist(donnees({}), CONTEXTE).pointsATraiter.map((p) => p.id)).not.toContain('sorties-a-reprendre')
  })

  it('une exonération gardée que l’exercice ne propose plus : nommée, son année dans le détail ; validé, plus rien', () => {
    const p = pointDe(donnees(lues))
    expect(p).toMatchObject({ nb: 1, detail: expect.stringContaining('« Échographe » (2025) : l’exonération de l’article 151 septies est gardée au taux 1/2') })
    expect(p).not.toHaveProperty('exercice')
    expect(pointDe(donnees(lues), { ...CONTEXTE, anneesValidees: [2025] })?.nb).toBe(0)
  })

  it('lues en partie (les sorties ou leurs conditions) : il se tait', () => {
    expect(pointDe(donnees({ ...lues, sorties: null }))?.nb).toBe(0)
    expect(pointDe(donnees({ ...lues, conditionsDesSorties: null }))?.nb).toBe(0)
  })

  // SORTIE2Q1-Q2 (A), 08/12/2026 : l'exonération proposée mais qu'aucune sortie ne retient, une attention ; décochée, jamais un refus.
  describe('l’exonération proposée mais non retenue', () => {
    const attention = (d: DonneesDeLaChecklist, c: ContexteDeLaChecklist = CONTEXTE) =>
      pointsDeLaChecklist(d, c).tousLesPointsATraiter.find((p) => p.id === 'exonerations-non-retenues')
    const soutenue = { etat: 'lues' as const, conditions: { debutActivite: '2010-01-01', recettes: new Map<number, number | null>([[2023, 5_000_000], [2024, 5_000_000]]), motif: null } }
    const decochee = { ...lues, sorties: { etat: 'lues' as const, sorties: [{ ...sortie, exoneration_numerateur: null, exoneration_denominateur: null }] }, conditionsDesSorties: soutenue }

    it('absentes : zéro, en attention, rien à l’écran', () => {
      expect(attention(donnees({}))).toMatchObject({ nb: 0, severite: 'attention', cible: 'immobilisations' })
    })

    it('proposée et décochée : nommée, son année dans le détail, en attention ; retenue ou validé, plus rien', () => {
      const p = attention(donnees(decochee))
      expect(p).toMatchObject({ nb: 1, severite: 'attention', detail: expect.stringContaining('« Échographe » (2025) : l’exercice remplit les conditions d’une exonération totale') })
      expect(p).not.toHaveProperty('exercice')
      expect(pointDe(donnees(decochee))?.nb).toBe(0)
      expect(attention(donnees({ ...decochee, sorties: { etat: 'lues' as const, sorties: [{ ...sortie, exoneration_numerateur: 1, exoneration_denominateur: 1 }] } }))?.nb).toBe(0)
      expect(attention(donnees(decochee), { ...CONTEXTE, anneesValidees: [2025] })?.nb).toBe(0)
    })

    it('lues en partie : elle se tait', () => {
      expect(attention(donnees({ ...decochee, sorties: null }))?.nb).toBe(0)
      expect(attention(donnees({ ...decochee, conditionsDesSorties: null }))?.nb).toBe(0)
    })
  })
})

// Comparaison n° 7, PCG-104 : un exercice écrit et non validé dont la clôture doit se faire avant la fin de l'exercice suivant
// (lib/delaiDeCloture.ts), en attention, vers Clôture, sans exercice ; muet sur un brouillon ou un relevé lus en partie.
describe('pointsDeLaChecklist — le délai de clôture (PCG-104)', () => {
  const point = (d: DonneesDeLaChecklist, c: ContexteDeLaChecklist = CONTEXTE) =>
    pointsDeLaChecklist(d, c).tousLesPointsATraiter.find((p) => p.id === 'exercices-a-clore')
  const lignes = [ligne({ id: 'a', date: '2025-06-02', montant: 40, statut: 'non_rapprochee' })]

  it('dit l’exercice précédent écrit et non validé, en attention, vers Clôture, sans exercice', () => {
    const p = point(donnees({ lignes }))
    expect(p).toMatchObject({
      nb: 1, severite: 'attention', cible: 'cloture', action: 'Valider dans Clôture',
      label: 'exercice écrit et non validé — la clôture se fait au plus tard avant la fin de l’exercice suivant',
    })
    expect(p?.exercice).toBeUndefined()
    expect(p?.detail).toContain('2025 : à valider au plus tard le 31/12/2026')
  })

  it('se tait l’exercice validé, avant le 1er octobre, et sur une lecture partielle', () => {
    expect(point(donnees({ lignes }), { ...CONTEXTE, anneesValidees: [2025], frontiere: '2025-12-31' })?.nb).toBe(0)
    expect(point(donnees({ lignes }), { ...CONTEXTE, aujourdHui: '2026-09-30' })?.nb).toBe(0)
    expect(point(donnees({ lignes, paiementsPartiels: true }))?.nb).toBe(0)
    expect(point(donnees({ lignes, entreesDeLOuvertureIncompletes: 'le brouillon : lu en partie' }))?.nb).toBe(0)
  })
})

// Comparaison n° 4, le registre relu : un bien mis en service avant son acquisition (BOI-BIC-AMT-20-10, § 120 et § 140) et un bien
// inscrit pour 500 € ou moins (BOI-BNC-BASE-40-60-30, § 150) ; deux attentions vers Immobilisations, sans exercice, muettes sur un
// registre lu en partie et sur un bien acquis dans un exercice validé.
describe('pointsDeLaChecklist — le registre relu (comparaison n° 4)', () => {
  const INFORMATIQUE: NatureImmobilisation = {
    id: 'n-info', dossier_id: null, libelle: 'Matériel informatique', duree_annees_defaut: 3, ordre: 1, compte_immobilisation: '218300',
  }
  const ECHOGRAPHE: Immobilisation = {
    id: 'echo', dossier_id: 'd1', piece_id: null, nature_id: 'n-info', libelle: 'Échographe fictif', valeur: 6000,
    date_acquisition: '2026-03-10', date_mise_en_service: '2025-03-10', duree_annees: 5, created_at: '2026-03-11T09:00:00Z',
  }
  const CLAVIER: Immobilisation = { ...ECHOGRAPHE, id: 'clavier', libelle: 'Clavier fictif', valeur: 120, date_mise_en_service: null }
  const point = (d: Partial<DonneesDeLaChecklist>, id: string, c: ContexteDeLaChecklist = CONTEXTE) =>
    pointsDeLaChecklist(donnees(d), c).tousLesPointsATraiter.find((p) => p.id === id)
  const registre = { immobilisations: [ECHOGRAPHE, CLAVIER], natures: [INFORMATIQUE] }

  it('la mise en service avant l’acquisition : nommée, en attention, vers Immobilisations, sans exercice', () => {
    const p = point(registre, 'mise-en-service-avant-l-acquisition')
    expect(p).toMatchObject({
      nb: 1, severite: 'attention', cible: 'immobilisations', action: 'Corriger la date dans le registre',
      label: 'bien du registre mis en service avant son acquisition — l’amortissement ne part pas avant l’acquisition',
    })
    expect(p).not.toHaveProperty('exercice')
    expect(p?.detail).toContain('« Échographe fictif » (acquis le 10/03/2026, mis en service le 10/03/2025)')
  })

  it('le bien inscrit pour 500 € ou moins : nommé, en attention, vers Immobilisations, sans exercice', () => {
    const p = point(registre, 'bien-inscrit-sous-le-seuil')
    expect(p).toMatchObject({
      nb: 1, severite: 'attention', cible: 'immobilisations', action: 'Voir le registre',
      label: 'bien inscrit au registre pour 500 € ou moins — la tolérance permet de le porter en charges',
    })
    expect(p).not.toHaveProperty('exercice')
    expect(p?.detail).toContain('« Clavier fictif »')
  })

  it('muets sur un registre lu en partie, et le second sur une ouverture lue en partie', () => {
    const partiel = { ...registre, entreesDeLaRepriseDesBiensIncompletes: 'le registre : 1 lu sur 2' }
    expect(point(partiel, 'mise-en-service-avant-l-acquisition')?.nb).toBe(0)
    expect(point(partiel, 'bien-inscrit-sous-le-seuil')?.nb).toBe(0)
    expect(point({ ...registre, ouvertureIncomplete: '1 lue sur 2' }, 'bien-inscrit-sous-le-seuil')?.nb).toBe(0)
    expect(point({ ...registre, ouvertureIncomplete: '1 lue sur 2' }, 'mise-en-service-avant-l-acquisition')?.nb).toBe(1)
  })

  it('le bien inscrit pour 500 € ou moins : muet en engagement (le BOFiP des BNC cité, relecture fiscale du 06/12/2026)', () => {
    const engagement = { ...CONTEXTE, modele: { ...CONTEXTE.modele, mode: 'engagement' as const } }
    expect(point(registre, 'bien-inscrit-sous-le-seuil', engagement)?.nb).toBe(0)
    expect(point(registre, 'mise-en-service-avant-l-acquisition', engagement)?.nb).toBe(1)
    expect(CONTEXTE.modele.mode).toBe('tresorerie')
  })

  it('muets sur un bien acquis dans un exercice validé', () => {
    const valide = { ...CONTEXTE, anneesValidees: [2026], frontiere: '2026-12-31' }
    expect(point(registre, 'mise-en-service-avant-l-acquisition', valide)?.nb).toBe(0)
    expect(point(registre, 'bien-inscrit-sous-le-seuil', valide)?.nb).toBe(0)
  })

  it('jamais des préalables : aucun ne retient la validation', () => {
    const r = pointsDeLaChecklist(donnees(registre), CONTEXTE)
    for (const id of ['mise-en-service-avant-l-acquisition', 'bien-inscrit-sous-le-seuil']) {
      expect(r.tousLesPointsATraiter.find((p) => p.id === id)?.severite).toBe('attention')
    }
  })
})

// IMMO5-Q1 (A) : une durée d'amortissement écartée de plus de 20 % de celle de sa nature (BOI-BIC-AMT-10-40-10, § 40) ; une
// attention vers Immobilisations, sans exercice, muette sur un registre lu en partie et sur un bien acquis dans un exercice validé.
describe('pointsDeLaChecklist — la durée écartée de sa nature (IMMO5-Q1)', () => {
  const INFORMATIQUE: NatureImmobilisation = {
    id: 'n-info', dossier_id: null, libelle: 'Matériel informatique', duree_annees_defaut: 3, ordre: 1, compte_immobilisation: '218300',
  }
  const ORDINATEUR: Immobilisation = {
    id: 'ordi', dossier_id: 'd1', piece_id: null, nature_id: 'n-info', libelle: 'Ordinateur fictif', valeur: 1500,
    date_acquisition: '2026-03-10', date_mise_en_service: null, duree_annees: 1, created_at: '2026-03-11T09:00:00Z',
  }
  const ECRAN: Immobilisation = { ...ORDINATEUR, id: 'ecran', libelle: 'Écran fictif', duree_annees: 3 }
  const ID = 'durees-ecartees-de-leur-nature'
  const point = (d: Partial<DonneesDeLaChecklist>, c: ContexteDeLaChecklist = CONTEXTE) =>
    pointsDeLaChecklist(donnees(d), c).tousLesPointsATraiter.find((p) => p.id === ID)
  const registre = { immobilisations: [ORDINATEUR, ECRAN], natures: [INFORMATIQUE] }

  it('nommée, en attention, vers Immobilisations, sans exercice, au cycle des immobilisations', () => {
    const p = point(registre)
    expect(p).toMatchObject({
      nb: 1, severite: 'attention', cible: 'immobilisations', action: 'Voir le registre',
      label: 'bien dont la durée d’amortissement s’écarte de plus de 20 % de celle de sa nature',
    })
    expect(p).not.toHaveProperty('exercice')
    expect(p?.detail).toContain('« Ordinateur fictif » (acquis le 10/03/2026, 1 an, plus courte que les 3 ans de la nature « Matériel informatique »)')
    expect(p?.detail).not.toContain('Écran fictif')
  })

  it('muette sur un registre lu en partie et sur un bien acquis dans un exercice validé', () => {
    expect(point({ ...registre, entreesDeLaRepriseDesBiensIncompletes: 'le registre : 1 lu sur 2' })?.nb).toBe(0)
    expect(point(registre, { ...CONTEXTE, anneesValidees: [2026], frontiere: '2026-12-31' })?.nb).toBe(0)
  })
})

// TVACMP-Q2 (B) et TVACMP-Q3 (B) (09/12/2026) : deux attentions de la TVA, sans écriture ni CA3 changée. Données FICTIVES : un
// abonnement à un logiciel facturé d'Irlande, un plein de carburant.
describe('pointsDeLaChecklist : l’autoliquidation d’un service hors de France et la TVA exclue du droit à déduction', () => {
  const CARBURANT: Categorie = { id: 'c-carb', dossier_id: null, code: 'carburant_deplacements', libelle: 'Carburant / déplacements', ordre: 4, compte_comptable: '625100', poste_2035: 'Autres frais de déplacements' }
  const piece = (o: Partial<Piece> = {}): Piece => ({
    id: 'x', dossier_id: 'd1', uploaded_by: null, source: 'upload', storage_path: 'd1/x.pdf', nom_fichier: 'x.pdf', storage_hash: null,
    date_piece: '2026-03-10', tiers: null, montant_ht: 100, montant_tva: null, montant_ttc: 100, devise: 'EUR', montant_devise: null,
    taux_change: null, conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat', statut: 'validee',
    confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null, identite_numero: null,
    identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, part_personnelle_centimes: null, vente_hors_des_factures: false,
    created_at: '2026-03-10T09:00:00Z', updated_at: '2026-03-10T09:00:00Z', ...o,
  })
  const fiche = {
    id: 'f1', piece_id: 'x', remplace_id: null, retire_le: null, type_document: '380', pays: 'IE', nature: 'services' as const, autoliquidation: true,
  }
  const point = (d: Partial<DonneesDeLaChecklist>, id: string, c: ContexteDeLaChecklist = CONTEXTE) =>
    pointsDeLaChecklist(donnees(d), c).tousLesPointsATraiter.find((p) => p.id === id)

  it('autoliquidation-hors-de-france : une attention vers les pièces, chiffrée au taux normal, muette hors de son statut', () => {
    const exonere = { ...CONTEXTE, assujettiTva: false, statutTva: 'exonere' as const }
    const d = { piecesValidees: [piece()], fichesHorsDeFrance: { etat: 'lues' as const, fiches: [fiche] } }
    const p = point(d, 'autoliquidation-hors-de-france', exonere)!
    expect([p.nb, p.cible, p.severite, p.exercice, p.sansNombre]).toEqual([1, 'pieces', 'attention', 2026, undefined])
    expect(p.detail!.replace(/[  ]/g, ' ')).toContain('TVA de 20,00 € au taux normal')
    expect(point(d, 'autoliquidation-hors-de-france', { ...exonere, statutTva: 'franchise' })?.nb).toBe(1)
    // Une pièce à valider aussi : la TVA est due que la pièce soit validée ou non.
    expect(point({ ...d, piecesValidees: [], piecesAValider: [piece({ statut: 'a_valider' })] }, 'autoliquidation-hors-de-france', exonere)?.nb).toBe(1)
    expect(point(d, 'autoliquidation-hors-de-france')?.nb).toBe(0)
    expect(point({ ...d, fichesHorsDeFrance: null }, 'autoliquidation-hors-de-france', exonere)?.nb).toBe(0)
    expect(point(d, 'autoliquidation-hors-de-france', { ...exonere, frontiere: '2026-12-31' })?.nb).toBe(0)
  })

  it('autoliquidation-hors-de-france : des fiches lues en partie se disent, sans nombre, jamais « rien »', () => {
    const exonere = { ...CONTEXTE, assujettiTva: false, statutTva: 'exonere' as const }
    const d = { piecesValidees: [piece()], fichesHorsDeFrance: { etat: 'partielles' as const, motif: '1 ligne lue sur 2' } }
    const p = point(d, 'autoliquidation-hors-de-france', exonere)!
    expect([p.nb, p.sansNombre, p.severite]).toEqual([1, true, 'attention'])
    expect(p.label).toContain('1 ligne lue sur 2')
    // Un redevable ne lit pas les fiches : rien à dire.
    expect(point(d, 'autoliquidation-hors-de-france')?.nb).toBe(0)
  })

  it('tva-exclue-du-droit-a-deduction : une attention d’un dossier redevable, la CA3 intacte, muette ailleurs', () => {
    const d = { piecesValidees: [piece({ categorie_id: 'c-carb', montant_tva: 16.67, montant_ttc: 100, montant_ht: 83.33 })], categories: [CARBURANT] }
    const p = point(d, 'tva-exclue-du-droit-a-deduction')!
    expect([p.nb, p.cible, p.severite, p.exercice]).toEqual([1, 'pieces', 'attention', 2026])
    expect(p.detail).toContain('80 %')
    expect(point(d, 'tva-exclue-du-droit-a-deduction', { ...CONTEXTE, statutTva: 'exonere', assujettiTva: false })?.nb).toBe(0)
    expect(point(d, 'tva-exclue-du-droit-a-deduction', { ...CONTEXTE, frontiere: '2026-12-31' })?.nb).toBe(0)
    expect(point({ ...d, piecesValidees: [piece({ categorie_id: 'c-carb' })] }, 'tva-exclue-du-droit-a-deduction')?.nb).toBe(0)
  })
})

// LE PARAMÉTRAGE D'UN DOSSIER NEUF (relecture du 12/12/2026) : trois attentions, sur ce qui a été LU seulement. Données FICTIVES.
describe('pointsDuParametrageDUnDossierNeuf', () => {
  const lus = (debutActivite: string | null) => ({ dossierId: 'd1', etat: 'lus' as const, debutActivite, parExercice: new Map() })
  const aucunCompte = { etat: 'lus' as const, comptes: [] }
  const ids = (p: Parameters<typeof pointsDuParametrageDUnDossierNeuf>[1]) => pointsDuParametrageDUnDossierNeuf('d1', p).map((x) => `${x.id}>${x.cible}:${x.severite}`)

  it('un dossier neuf, tout lu : les trois, chacune vers son onglet, en attention', () => {
    expect(ids({ parametresDesCotisations: lus(null), premiereAnneeTenueLue: null, comptesBancaires: aucunCompte })).toEqual([
      'debut-d-activite-non-dit>cotisations:attention', 'premiere-annee-tenue-non-dite>informations:attention', 'aucun-compte-bancaire>informations:attention',
    ])
  })

  // RELECTURE ADVERSE DU 18/12/2026 : le point menait à Clôture (la tenue), il mène à Cotisations (le socle) ; un cabinet au socle seul,
  // qui n'a pas l'estimation des cotisations, se voyait réclamer le début d'activité « sans lequel l'estimation se tait ».
  it('le début d’activité reste sous la tenue : un cabinet au socle seul ne le voit pas', () => {
    const points = pointsDuParametrageDUnDossierNeuf('d1', { parametresDesCotisations: lus(null), premiereAnneeTenueLue: null, comptesBancaires: aucunCompte })
    expect(pointsSousLesModules(points, []).map((p) => p.id)).not.toContain('debut-d-activite-non-dit')
    expect(pointsSousLesModules(points, ['tenue']).map((p) => p.id)).toContain('debut-d-activite-non-dit')
  })

  it('le paramétrage fait : rien', () => {
    expect(ids({
      parametresDesCotisations: lus('2020-01-01'), premiereAnneeTenueLue: 2026,
      comptesBancaires: { etat: 'lus', comptes: [compteBancaireDEssai('d1')] },
    })).toEqual([])
  })

  it('rien ne s’affirme de ce qui n’a pas été lu : pas revenu, partiel, d’un autre dossier, drapeau baissé', () => {
    for (const parametresDesCotisations of [
      null, { dossierId: 'd1', etat: 'incomplets' as const, motif: 'refus' }, { dossierId: 'd1', etat: 'absents' as const },
      { ...lus(null), dossierId: 'd2' },
    ]) {
      expect(ids({ parametresDesCotisations, premiereAnneeTenueLue: undefined, comptesBancaires: { etat: 'illisible', motif: 'refus' } })).toEqual([])
    }
    for (const comptesBancaires of [{ etat: 'sans_objet' as const }, { etat: 'en_cours' as const }]) {
      expect(ids({ parametresDesCotisations: null, premiereAnneeTenueLue: undefined, comptesBancaires })).toEqual([])
    }
  })
})

// LES PARTS PROFESSIONNELLES DES BIENS (conception 71, MIXTE3) : le même calcul que le préalable de la validation ; absentes (le
// drapeau baissé), aucun point — la liste d'avant ; illisibles, il le dit sans compte ; une part d'un bien hors du registre
// se compte ; un exercice validé ne se réclame plus.
describe('pointsDeLaChecklist — les parts professionnelles des biens à reprendre (conception 71)', () => {
  const pointDe = (d: DonneesDeLaChecklist, c: ContexteDeLaChecklist = CONTEXTE) =>
    pointsDeLaChecklist(d, c).tousLesPointsATraiter.find((p) => p.id === 'parts-des-biens-a-reprendre')
  const partDUnBienAbsent = {
    id: 'p1', dossier_id: 'd1', immobilisation_id: 'b-absent', annee: 2025, part_pro_numerateur: 2, part_pro_denominateur: 3,
    cree_par: null, cree_le: '2025-02-01T10:00:00Z', modifiee_le: '2025-02-01T10:00:00Z',
  }

  it('absentes : aucun point, rien à l’écran', () => {
    expect(pointDe(donnees({}))).toBeUndefined()
    expect(pointsDeLaChecklist(donnees({}), CONTEXTE).pointsATraiter.map((p) => p.id)).not.toContain('parts-des-biens-a-reprendre')
  })

  it('une part d’un bien hors du registre se compte, nommée ; un exercice validé ne se réclame plus', () => {
    const d = donnees({ partsDesBiens: { etat: 'lues', parts: [partDUnBienAbsent] } })
    expect(pointDe(d)).toMatchObject({ nb: 1, severite: 'erreur' })
    expect(pointDe(d)?.detail).toContain('(2025) : Le bien de cette part n’est plus au registre.')
    expect(pointDe(d, { ...CONTEXTE, anneesValidees: [2025] })?.nb).toBe(0)
  })

  it('illisibles : dit, sans compte, en attention', () => {
    expect(pointDe(donnees({ partsDesBiens: { etat: 'illisibles', motif: 'Les parts n’ont pas été lues.' } })))
      .toMatchObject({ label: 'Les parts n’ont pas été lues.', sansNombre: true, severite: 'attention' })
  })
})

// PATIENT-FEC-Q2 (A) : les pièces « autre » d'un dossier de santé dont l'écriture garde un libellé d'avant la règle du tiers
// (lib/libellesARegenererEnSante.ts) ; le point n'existe que ses entrées données (le drapeau levé, `pointDesLibellesSelon`), en
// attention, un compte de pièces vers Écritures, muet sur une lecture partielle. Le brouillon d'hier est COMPOSÉ par la génération
// elle-même, la règle d'hier (le tiers au libellé) : à jour pour tout le reste, seul son libellé diffère. Données FICTIVES.
describe('pointsDeLaChecklist — les libellés d’avant la règle du tiers en santé (PATIENT-FEC-Q2)', () => {
  const ID = 'libelles-a-regenerer-en-sante'
  const SANTE = { regle: { etat: 'regle' as const, sante: true }, nonLue: null }
  const DIVERS: Categorie = { id: 'c-divers', dossier_id: null, code: 'divers', libelle: 'Divers', ordre: 1, compte_comptable: '628000', poste_2035: 'Autres frais divers de gestion' }
  const piece = (o: Partial<Piece>): Piece => ({
    id: 'pa', dossier_id: 'd1', uploaded_by: null, source: 'upload', storage_path: 'd1/pa.pdf', nom_fichier: 'pa.pdf', storage_hash: null,
    date_piece: '2026-03-05', tiers: 'TIERS FICTIF 140', montant_ht: 50, montant_tva: 0, montant_ttc: 50, devise: 'EUR', montant_devise: null,
    taux_change: null, conversion_source: null, categorie_id: 'c-divers', sous_dossier_id: null, type_piece: 'autre', statut: 'validee',
    confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null, identite_numero: null,
    identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, part_personnelle_centimes: null, vente_hors_des_factures: false,
    created_at: '2026-03-06T09:00:00Z', updated_at: '2026-03-06T09:00:00Z', ...o,
  })
  const ecriture = (o: Partial<EcritureBrouillon>): EcritureBrouillon => ({
    id: 'e1', dossier_id: 'd1', piece_id: 'pa', ligne_bancaire_id: null, date: '2026-03-05', compte: '628000', libelle: 'TIERS FICTIF 140',
    montant: 50, sens: 'debit', statut: 'proposee', created_at: '2026-03-06T10:00:00Z', immobilisation_id: null, vehicule_id: null,
    declaration_tva_id: null, cotisation_id: null, encaissement_id: null, facture_id: null, valide_le: null, journal_code: null,
    numero_ecriture: null, piece_ref: null, piece_date: null, compte_lib: null, comp_aux_num: null, comp_aux_lib: null,
    date_reglement: null, mode_reglement: null, nature_operation: null, poste_rattache: null, identification_client: null, ...o,
  })
  // La pièce payée par un mouvement rapproché, et ce que la génération en écrivait hier, ligne par ligne.
  const brouillonDHier = (p: Piece, paiement: LigneBancaire, prefixe: string): EcritureBrouillon[] =>
    lignesPourPiece('d1', p, { compte: '628000', immobilisation: false }, CONTEXTE.assujettiTva,
      paiementsDesPieces([paiement], [], SANS_VIREMENT_MIXTE, []).get(p.id) ?? [], CONTEXTE.modele,
      banquesDuDossier({ etat: 'sans_objet' }, CONTEXTE.modele.plan), PARTS_PERSONNELLES_ABSENTES)
      .map((l, i) => ecriture({ ...l, id: `${prefixe}${i}`, ligne_bancaire_id: l.ligne_bancaire_id ?? null }))
  const PAIEMENT = ligne({ id: 'm1', statut: 'rapprochee', piece_id: 'pa', montant: -50, date: '2026-03-20' })
  const jeu = (o: Partial<DonneesDeLaChecklist>) => donnees({
    piecesValidees: [piece({})], categories: [DIVERS], lignes: [PAIEMENT], ecritures: brouillonDHier(piece({}), PAIEMENT, 'e'), ...o,
  })
  const point = (d: DonneesDeLaChecklist, c: ContexteDeLaChecklist = CONTEXTE) => pointsDeLaChecklist(d, c).tousLesPointsATraiter.find((p) => p.id === ID)
  const nb = (d: DonneesDeLaChecklist, id: string, c: ContexteDeLaChecklist = CONTEXTE) =>
    pointsDeLaChecklist(d, c).tousLesPointsATraiter.find((p) => p.id === id)?.nb

  it('le jeu : le brouillon d’hier est à jour pour tout ce que le contrôle des écritures compare, et porte le tiers', () => {
    const d = jeu({})
    expect(d.ecritures.length).toBeGreaterThan(1)
    expect(d.ecritures.every((e) => e.libelle === 'TIERS FICTIF 140')).toBe(true)
    expect(nb(d, 'desynchronisees')).toBe(0)
  })

  it('le drapeau baissé (des entrées nulles), le point n’est pas dans la liste, et la liste ne change en rien d’autre', () => {
    const baisse = pointsDeLaChecklist(jeu({ libellesARegenererEnSante: null }), CONTEXTE)
    const leve = pointsDeLaChecklist(jeu({ libellesARegenererEnSante: { tiers: SANTE, incompletes: null } }), CONTEXTE)
    expect(baisse.tousLesPointsATraiter.map((p) => p.id)).not.toContain(ID)
    expect(leve.tousLesPointsATraiter.filter((p) => p.id !== ID)).toEqual(baisse.tousLesPointsATraiter)
    expect(leve.pointsATraiter.filter((p) => p.id !== ID)).toEqual(baisse.pointsATraiter)
  })

  it('levé : un compte de pièces, en attention, vers Écritures ; le libellé ne nomme personne', () => {
    const p = point(jeu({ libellesARegenererEnSante: { tiers: SANTE, incompletes: null } }))
    expect(p).toMatchObject({ nb: 1, severite: 'attention', cible: 'ecritures', action: 'Régénérer ces écritures', label: formeDuGroupe(1, LIBELLE_DU_POINT_DES_LIBELLES) })
    expect(p?.detail).toBeUndefined()
    expect(JSON.stringify(p)).not.toMatch(/TIERS|FICTIF/)
  })

  it('le libellé d’aujourd’hui ne compte pas ; une pièce déjà « à régénérer » n’est dite qu’une fois, là', () => {
    const aJour = jeu({}).ecritures.map((e) => ({ ...e, libelle: 'Pièce du 05/03/2026' }))
    expect(point(jeu({ libellesARegenererEnSante: { tiers: SANTE, incompletes: null }, ecritures: aJour }))?.nb).toBe(0)
    // Le montant changé depuis : la pièce est « à régénérer », et « Régénérer » récrit aussi son libellé.
    const change = jeu({ libellesARegenererEnSante: { tiers: SANTE, incompletes: null }, piecesValidees: [piece({ montant_ht: 40, montant_ttc: 40 })], lignes: [{ ...PAIEMENT, montant: -40 }] })
    expect(nb(change, 'desynchronisees')).toBe(1)
    expect(nb(change, ID)).toBe(0)
  })

  it('muet sur une lecture partielle ou une règle pas encore lue ; rien hors d’un dossier de santé', () => {
    expect(point(jeu({ libellesARegenererEnSante: { tiers: SANTE, incompletes: 'le brouillon : 1 lue sur 2' } }))?.nb).toBe(0)
    expect(point(jeu({ libellesARegenererEnSante: { tiers: { ...SANTE, nonLue: 'pas encore lu' }, incompletes: null } }))?.nb).toBe(0)
    expect(point(jeu({ libellesARegenererEnSante: { tiers: { regle: { etat: 'regle', sante: false }, nonLue: null }, incompletes: null } }))?.nb).toBe(0)
  })

  it('une ligne d’un exercice validé se dit à part, dans le détail, jamais comptée ; ce que l’ouverture précède se tait', () => {
    const ancienne = piece({ id: 'pb', date_piece: '2025-11-02' })
    const payeeEn2025 = ligne({ id: 'm2', statut: 'rapprochee', piece_id: 'pb', montant: -50, date: '2025-11-10' })
    const d = jeu({
      libellesARegenererEnSante: { tiers: SANTE, incompletes: null }, piecesValidees: [piece({}), ancienne], lignes: [PAIEMENT, payeeEn2025],
      ecritures: [...brouillonDHier(piece({}), PAIEMENT, 'e'), ...brouillonDHier(ancienne, payeeEn2025, 'f')],
    })
    const p = point(d, { ...CONTEXTE, frontiere: '2025-12-31', anneesValidees: [2025] })
    expect(p?.nb).toBe(1)
    expect(p?.detail).toMatch(/^2 lignes d’un exercice validé gardent aussi un libellé d’avant la règle \(1 pièce\)/)
    expect(point(jeu({ libellesARegenererEnSante: { tiers: SANTE, incompletes: null }, ouverture: { date: '2026-06-01', solde: 0 } }))?.nb).toBe(0)
    // Une ouverture lue en partie ne tait rien.
    expect(point(jeu({
      libellesARegenererEnSante: { tiers: SANTE, incompletes: null }, ouverture: { date: '2026-06-01', solde: 0 }, ouvertureIncomplete: 'coupée',
    }))?.nb).toBe(1)
  })
})

describe('Filet du 01/01/2027 — trois points de la Vue d’ensemble (filet-attentions-charges#3, filet-checklist#3, #4)', () => {
  const pieceFilet = (o: Partial<Piece>): Piece => ({
    id: 'p', dossier_id: 'd1', uploaded_by: null, source: 'upload', storage_path: 'd1/p.pdf', nom_fichier: 'p.pdf', storage_hash: null,
    date_piece: '2026-03-10', tiers: 'FOURNISSEUR FICTIF', montant_ht: null, montant_tva: null, montant_ttc: 86.4, devise: 'EUR', montant_devise: null,
    taux_change: null, conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat', statut: 'validee',
    confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null, identite_numero: null,
    identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, part_personnelle_centimes: null, vente_hors_des_factures: false,
    created_at: '2026-03-20T09:00:00Z', updated_at: '2026-03-20T09:00:00Z', ...o,
  })
  const point = (d: Partial<DonneesDeLaChecklist>, id: string, c: Partial<ContexteDeLaChecklist> = {}) =>
    pointsDeLaChecklist(donnees(d), { ...CONTEXTE, ...c }).tousLesPointsATraiter.find((p) => p.id === id)

  it('le petit outillage inscrit au registre ne se dit plus (filet-attentions-charges#3)', () => {
    const PETIT: Categorie = {
      id: 'c-po', dossier_id: null, code: 'po', libelle: 'Petit matériel', ordre: 1, compte_comptable: '606300', poste_2035: 'Petit outillage',
    }
    const MATERIEL: NatureImmobilisation = {
      id: 'n-mat', dossier_id: null, libelle: 'Matériel médical', duree_annees_defaut: 5, ordre: 1, compte_immobilisation: '215400',
    }
    const achat = pieceFilet({ id: 'p-po', montant_ht: 1200, montant_tva: 240, montant_ttc: 1440, categorie_id: 'c-po' })
    const bien: Immobilisation = {
      id: 'b-po', dossier_id: 'd1', piece_id: 'p-po', nature_id: 'n-mat', libelle: 'Appareil fictif', valeur: 1200,
      date_acquisition: '2026-03-10', date_mise_en_service: null, duree_annees: 5, created_at: '2026-03-11T09:00:00Z',
    }
    const avant = point({ piecesValidees: [achat], categories: [PETIT], natures: [MATERIEL] }, 'petit-outillage-au-dela-du-seuil')
    expect(avant).toMatchObject({ nb: 1, cible: 'immobilisations' })
    expect(avant?.detail).toContain('la pièce du 10/03/2026')
    expect(avant?.detail).toContain('catégorie « Petit matériel »')
    expect(point({ piecesValidees: [achat], categories: [PETIT], natures: [MATERIEL], immobilisations: [bien] }, 'petit-outillage-au-dela-du-seuil')?.nb)
      .toBe(0)
  })

  it('un doublon probable à cheval sur la frontière se dit tant que l’une des deux pièces reste ouverte (filet-checklist#3)', () => {
    const figee = pieceFilet({ id: 'pdf', statut: 'validee', date_piece: '2025-12-29', tiers: 'MEDICAL PLUS' })
    const ouverte = pieceFilet({ id: 'photo', statut: 'a_valider', date_piece: '2026-01-02', tiers: 'MEDICAL PLUS' })
    const validee2025 = { frontiere: '2025-12-31', anneesValidees: [2025] }
    expect(point({ piecesValidees: [figee], piecesAValider: [ouverte] }, 'doublons-probables', validee2025)?.nb).toBe(1)
    // Les deux figées : rien ne s'y corrige.
    const figeeAussi = { ...ouverte, date_piece: '2025-12-30' }
    expect(point({ piecesValidees: [figee], piecesAValider: [figeeAussi] }, 'doublons-probables', validee2025)?.nb).toBe(0)
  })

  it('la facture d’achat du véhicule de société est attendue tant qu’aucun véhicule n’est au registre (filet-checklist#4)', () => {
    const vehicule = (d: Partial<DonneesDeLaChecklist>) =>
      pointsDeLaChecklist(donnees(d), CONTEXTE).documentsAttendus.find((x) => x.id === 'vehicule')
    const societe = informations({ vehicule_type: 'societe' })
    expect(vehicule({ info: societe })).toMatchObject({
      ok: false, detail: 'Aucune immobilisation de type véhicule enregistrée', cible: 'immobilisations',
      label: "Facture d'achat du véhicule de société",
    })
    const VOITURE: NatureImmobilisation = {
      id: 'n-voit', dossier_id: null, libelle: 'Voiture de tourisme', duree_annees_defaut: 5, ordre: 1, compte_immobilisation: '218200',
    }
    const bien: Immobilisation = {
      id: 'b-voit', dossier_id: 'd1', piece_id: null, nature_id: 'n-voit', libelle: 'Voiture fictive', valeur: 20000,
      date_acquisition: '2026-02-01', date_mise_en_service: null, duree_annees: 5, created_at: '2026-02-02T09:00:00Z',
    }
    const trouve = vehicule({ info: societe, immobilisations: [bien], natures: [VOITURE] })
    expect(trouve?.ok).toBe(true)
    expect(trouve?.detail).toBeUndefined()
    expect(vehicule({ info: informations({ vehicule_type: 'personnel_ik' }) })).toBeUndefined()
  })
})
