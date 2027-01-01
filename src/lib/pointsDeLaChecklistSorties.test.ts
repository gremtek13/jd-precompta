import { PARTS_DES_BIENS_DES_CONTROLES_ABSENTES } from './partProfessionnelleDesBiensDesMoteurs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SORTIES_ABSENTES, type SortiesDuRegistre } from './sortieDImmobilisation'
import { CONDITIONS_DES_SORTIES_SANS_OBJET } from './sortiesDeLaValidation'
import type { OperationCaisse } from './types'
import { piece as pieceFictive } from '../test/compositionsAuPlan'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { VEHICULES_AU_REEL_DES_CONTROLES_ABSENTS } from './vehiculesAuReelDesMoteurs'
import { pointsDeLaChecklist, type ContexteDeLaChecklist, type DonneesDeLaChecklist } from './pointsDeLaChecklist'
import { SANS_FACTURE_SOURCE } from '../test/ventesFacturees'
import { CAISSE_PAS_EN_BASE } from './controlesDeLaCaisse'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../test/modeles'
import { bien, ecritureEquilibree, nature } from '../test/revision'

// LE POINT DES DOTATIONS DEVANT UN BIEN SORTI (conception 63, SORTIE6). La Vue d'ensemble reçoit les sorties de sa lecture
// (lib/checklistLecture.ts) et les passe aux dotations sous le drapeau de la migration n° 30, joué ici par un accesseur, dans ses
// deux états : baissé (l'état d'avant la migration, que le code garde) — la dotation d'hier, réclamée —, levé (le drapeau du jour
// depuis le 07/12/2026), la dotation du 31 décembre d'un bien vendu ne se réclame plus, et des sorties illisibles taisent le point.
const drapeau = vi.hoisted(() => ({ leve: null as boolean | null }))
vi.mock('./rolesDeLaSortie', async (original) => {
  const module = await original<typeof import('./rolesDeLaSortie')>()
  return { ...module, get ECRITURES_DES_SORTIES_PREVUES() { return drapeau.leve ?? module.ECRITURES_DES_SORTIES_PREVUES } }
})
afterEach(() => { drapeau.leve = null })

const informatique = nature({ id: 'n-info', compte_immobilisation: '218300' })
const ordinateur = bien({ id: 'b1', nature_id: 'n-info', piece_id: null, valeur: 1200, date_acquisition: '2025-01-01', duree_annees: 3 })
const sortie: SortieEnBase = {
  id: 's1', dossier_id: ordinateur.dossier_id, immobilisation_id: 'b1', nature: 'cession', date_sortie: '2026-07-01', prix: 500,
  quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: null, annees_sous_bareme: [], deduits_du_cumul_repris: null, exoneration_numerateur: null, exoneration_denominateur: null,
  modifiee_le: '2026-07-02T10:00:00Z',
}
const LUES: SortiesDuRegistre = { etat: 'lues', sorties: [sortie] }

function donnees(sorties: SortiesDuRegistre | null): DonneesDeLaChecklist {
  return {
    notesDeFrais: { etat: 'sans_objet' }, facturesDejaPayees: { etat: 'sans_objet' }, bordereauxDeposes: null, numerosDeSecuriteSociale: null, facturesHorsPlateforme: null, libellesARegenererEnSante: null, franchise: null, fichesHorsDeFrance: null,
    ecrituresLibres: ECRITURES_LIBRES_ABSENTES, sorties, vehiculesAuReel: VEHICULES_AU_REEL_DES_CONTROLES_ABSENTS, partsDesBiens: PARTS_DES_BIENS_DES_CONTROLES_ABSENTES,
    // Les conditions de 151 septies, lues avec les sorties : aucune exonération gardée ici, rien à reprendre.
    conditionsDesSorties: sorties === null ? null : CONDITIONS_DES_SORTIES_SANS_OBJET,
    piecesValidees: [], piecesAValider: [], cotisations: [], lignes: [], relevesIncoherents: [], controlesReleves: [],
    comptesBancaires: { etat: 'sans_objet' }, doublonsTexte: [], immobilisations: [ordinateur], natures: [informatique], categories: [],
    ecritures: ecritureEquilibree('dot', '2025-12-31', '681100', '281830', 400, { immobilisation_id: 'b1' }),
    emprunts: [], ventilations: [], ventilationsPartielles: false, reglements: [], reglementsPartiels: false, paiementsPartiels: false,
    lettragesManuels: [], vehicules: [], declarationsTva: [], declarationsPartielles: false, facturesEmises: [], transmissions: [],
    jumellesPartielles: false, info: null, infoInconnue: null, anneesCloturees: [], ouverture: null, ouvertureIncomplete: null,
    aNouveaux: [], soldesReportes: [], entreesDeLOuvertureIncompletes: null, ventesFacturees: null, facturesSources: SANS_FACTURE_SOURCE,
    caisse: CAISSE_PAS_EN_BASE, entreesDeLaCaisseIncompletes: null, entreesDeLaDas2Incompletes: null, entreesDesRapprochementsIncompletes: null,
    entreesDeLaRepriseDesBiensIncompletes: null, entreesDesCumulsApresLaValidationIncompletes: null, inventaire: { etat: 'sans_objet' }, assuranceMaladie: null,
  }
}

const CONTEXTE: ContexteDeLaChecklist = {
  assujettiTva: false, periodiciteTva: 'trimestrielle', statutTva: 'exonere',
  modele: { mode: 'tresorerie', compteNotesDeFrais: '108000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT },
  frontiere: null, anneesValidees: [], aujourdHui: '2027-02-10', anneeCourante: 2027, moisEcoules: 1, premierJourDuMois: '2027-02-01',
  premiereAnneeTenue: null, offreAssuranceMaladie: { codeNaf: null, moduleOuvert: false },
}

const pointDesDotations = (sorties: SortiesDuRegistre | null) =>
  pointsDeLaChecklist(donnees(sorties), CONTEXTE).tousLesPointsATraiter.find((p) => p.id === 'dotations-a-ecrire')

describe('le point des dotations et les sorties du registre (SORTIE6)', () => {
  it('le drapeau de la migration n° 30 baissé : la dotation 2026 se réclame, quoi qu’on ait lu — la base l’écrit encore entière', () => {
    drapeau.leve = false
    for (const sorties of [SORTIES_ABSENTES, LUES, null]) {
      expect(pointDesDotations(sorties), JSON.stringify(sorties)).toMatchObject({ nb: 1, detail: 'Exercice : 2026.' })
    }
  })

  it('le drapeau levé : la dotation du 31 décembre d’un bien sorti ne se réclame plus ; illisibles, le point se tait', () => {
    drapeau.leve = true
    expect(pointDesDotations(LUES)?.nb).toBe(0)
    expect(pointDesDotations(null)?.nb).toBe(0)
    // Sans sortie lue, le bien n'est pas sorti : la dotation 2026 manque, comme hier.
    expect(pointDesDotations({ etat: 'lues', sorties: [] })).toMatchObject({ nb: 1, detail: 'Exercice : 2026.' })
  })
})

// LE PRIX D'UNE CESSION ENCAISSÉ AU RELEVÉ (CONC-SORTIE-Q1 (A), 13/12/2026 ; lib/prixDeCessionEncaisse.ts) : la Vue d'ensemble le
// dit sous ses mots, une attention rangé à part, une erreur au-delà des prix de l'exercice, et sa catégorie sans poste ne réclame
// pas de poste — « Compléter le poste 2035 » le compterait deux fois. Sans classement, la liste d'hier.
describe('le prix de cession encaissé au relevé, dans la Vue d’ensemble (CONC-SORTIE-Q1 (A))', () => {
  const PLAN = { ...PLAN_PAR_DEFAUT, valeur_des_immobilisations_cedees: '657000', produits_des_cessions: '757000', creances_sur_cessions: '462000' }
  const PRIX_SANS_POSTE = { id: 'c-prix', dossier_id: ordinateur.dossier_id, code: 'prix', libelle: 'Prix de cession', ordre: 50, compte_comptable: '757000', poste_2035: null }
  const credit = (montant: number) => ({
    id: 'l-prix', dossier_id: ordinateur.dossier_id, compte_bancaire_id: 'cb', date: '2026-07-10', libelle: 'VIR ACHETEUR', montant,
    statut: 'rapprochee' as const, piece_id: null, cotisation_id: null, categorie_id: 'c-prix', taux_tva: null, prelevement_personnel: false,
    source_fichier: null, libelle_brut: null, emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null,
    ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null, created_at: '2026-07-11T09:00:00Z',
    encaissements_de_factures: false,
  })
  const points = (montant: number, sorties: SortiesDuRegistre | null, o: Partial<ContexteDeLaChecklist> = {}) => {
    const tous = pointsDeLaChecklist({ ...donnees(sorties), lignes: [credit(montant)], categories: [PRIX_SANS_POSTE] },
      { ...CONTEXTE, modele: { ...CONTEXTE.modele, plan: PLAN }, ...o }).tousLesPointsATraiter
    const point = (id: string) => tous.find((p) => p.id === id)
    return { encaisses: point('prix-de-cession-encaisses'), auDela: point('prix-de-cession-au-dela'), postes: point('postes-manquants')?.nb }
  }

  it('dans le total des prix de l’exercice : une attention qui le range à part, et aucun poste réclamé', () => {
    const r = points(500, LUES)
    expect(r.encaisses).toMatchObject({
      nb: 1, severite: 'attention', cible: 'banque', exercice: 2026,
      label: 'mouvement du relevé rangé en « prix de cession encaissé » — ni recette ni exclusion de la 2035, la plus ou moins-value de la sortie le porte (CB ou CK)',
      detail: '2026 : 500,00 € encaissés au 757000, pour 500,00 € de prix des cessions et des mises au rebut de l’exercice. Dans Banque, filtre « Rapprochés ».',
    })
    expect(r.auDela?.nb).toBe(0)
    expect(r.postes).toBe(0)
  })

  it('au-delà : une erreur qui dit de combien, et toujours aucun poste réclamé', () => {
    const r = points(600, LUES)
    expect(r.auDela).toMatchObject({ nb: 1, severite: 'erreur', cible: 'banque', exercice: 2026 })
    expect(r.auDela?.detail).toMatch(/600,00 € encaissés, 100,00 € de trop, pour 500,00 € de prix/)
    expect(r.encaisses?.nb).toBe(0)
    expect(r.postes).toBe(0)
  })

  it('sans classement — sorties illisibles ou absentes, engagement — la liste d’hier ; un exercice validé ne se dit plus', () => {
    for (const [sorties, o] of [[null, {}], [SORTIES_ABSENTES, {}], [LUES, { modele: { ...CONTEXTE.modele, mode: 'engagement' as const, plan: PLAN } }]] as const) {
      const r = points(500, sorties, o)
      expect([r.encaisses?.nb, r.auDela?.nb, r.postes], JSON.stringify(sorties)).toEqual([0, 0, 1])
    }
    // Validé, le classement de 2026 couvre encore son mouvement : sa catégorie ne réclame toujours pas de poste.
    const valide = points(500, LUES, { anneesValidees: [2026], frontiere: '2026-12-31' })
    expect([valide.encaisses?.nb, valide.auDela?.nb, valide.postes]).toEqual([0, 0, 0])
  })

  // CONC-SORTIE-Q3 (A) : la pièce de vente (payée par un crédit du 15/07) et la recette de caisse au 757 sans poste s'additionnent au
  // relevé — 200 + 150 + 150 = 500 € pour un prix de 500 € ; 200 € en espèces font 50 € de trop. Ni l'une ni l'autre ne réclame de poste.
  const toutesSources = (especes: number) => {
    const vente = pieceFictive({ id: 'p-prix', dossier_id: ordinateur.dossier_id, type_piece: 'vente', categorie_id: 'c-prix', date_piece: '2026-07-05',
      montant_ht: 150, montant_tva: 0, montant_ttc: 150 })
    const paiement = { ...credit(150), id: 'l-vente', date: '2026-07-15', categorie_id: null, piece_id: 'p-prix' }
    const operation: OperationCaisse = {
      id: 'o-prix', dossier_id: ordinateur.dossier_id, genre: 'recette', date: '2026-07-20', montant: especes, categorie_id: 'c-prix', taux_tva: null,
      encaissements_du_jour: [], piece_id: null, origine: 'cabinet', remplace_id: null, cree_le: '2026-07-20T09:00:00Z', cree_par: null, retire_le: null, retire_par: null,
    }
    const tous = pointsDeLaChecklist({
      ...donnees(LUES), lignes: [credit(200), paiement], categories: [PRIX_SANS_POSTE], piecesValidees: [vente],
      caisse: { dossierId: ordinateur.dossier_id, enBase: true, complete: true, motif: null, lignes: [operation] },
    }, { ...CONTEXTE, modele: { ...CONTEXTE.modele, plan: PLAN } }).tousLesPointsATraiter
    const point = (id: string) => tous.find((p) => p.id === id)
    return { encaisses: point('prix-de-cession-encaisses'), auDela: point('prix-de-cession-au-dela'), postes: point('postes-manquants')?.nb }
  }

  it('toutes les sources additionnées (CONC-SORTIE-Q3) : relevé, pièce de vente et caisse dans la même limite', () => {
    const r = toutesSources(150)
    expect(r.encaisses).toMatchObject({
      nb: 3, severite: 'attention', exercice: 2026,
      label: 'encaissements (relevé, caisse ou pièce de vente) rangés en « prix de cession encaissé » — ni recette ni exclusion de la 2035, la plus ou moins-value de la sortie les porte (CB ou CK)',
    })
    expect(r.encaisses?.detail).toMatch(/^2026 : 500,00.€ encaissés au 757000, pour 500,00.€ de prix .* Dont 1 recette de caisse \(150,00.€, onglet Caisse\) et 1 pièce de vente \(150,00.€, onglet Justificatifs\)\./)
    expect([r.auDela?.nb, r.postes]).toEqual([0, 0])
    const trop = toutesSources(200)
    expect(trop.auDela).toMatchObject({ nb: 3, severite: 'erreur' })
    expect(trop.auDela?.detail).toMatch(/550,00.€ encaissés, 50,00.€ de trop, pour 500,00.€/)
    expect([trop.encaisses?.nb, trop.postes]).toEqual([0, 0])
  })
})

// nl-23#1 : un terrain sorti ne se nomme plus « terrain amorti » après l'année de sa sortie ; des sorties illisibles taisent le point.
describe('le point des terrains amortis et les sorties du registre', () => {
  const terrainNature = nature({ id: 'n-terrain', compte_immobilisation: '211000' })
  const terrain = bien({ id: 'b1', nature_id: 'n-terrain', piece_id: null, valeur: 50_000, date_acquisition: '2022-01-01', duree_annees: 20 })
  const point = (sorties: SortiesDuRegistre | null) => pointsDeLaChecklist({ ...donnees(sorties), immobilisations: [terrain], natures: [terrainNature] },
    CONTEXTE).tousLesPointsATraiter.find((p) => p.id === 'terrains-amortis')
  it('non sorti : nommé ; sorti en 2026 avec les annuités d’avant seulement hors validation : nommé ; illisibles : tu', () => {
    expect(point({ etat: 'lues', sorties: [] })?.nb).toBe(1)
    expect(point(SORTIES_ABSENTES)?.nb).toBe(1)
    expect(point(LUES)?.nb).toBe(1)
    expect(point(null)?.nb).toBe(0)
  })
  // jourc-4#1 : l'année de la sortie, encore ouverte, l'amortit jusqu'à la veille ; le point ne se tait qu'elle validée.
  const valide = (frontiere: string, anneesValidees: number[]) => pointsDeLaChecklist({ ...donnees(LUES), immobilisations: [terrain],
    natures: [terrainNature] }, { ...CONTEXTE, frontiere, anneesValidees }).tousLesPointsATraiter.find((p) => p.id === 'terrains-amortis')
  it('sorti, l’exercice d’avant sa sortie validé : nommé pour la dotation de 2026 jusqu’à la veille, la sortie à retirer d’abord', () => {
    const r = valide('2025-12-31', [2022, 2023, 2024, 2025])
    expect(r?.nb).toBe(1)
    expect(r?.detail).toMatch(/dont 1.250,00.€ de dotations hors des exercices validés, sorti le 01\/07\/2026 : retirez d’abord sa sortie/)
  })
  it('sorti, l’exercice de sa sortie validé : tu', () => {
    expect(valide('2026-12-31', [2022, 2023, 2024, 2025, 2026])?.nb).toBe(0)
  })
})
