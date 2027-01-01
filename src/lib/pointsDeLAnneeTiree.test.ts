import { PARTS_DES_BIENS_DES_CONTROLES_ABSENTES } from './partProfessionnelleDesBiensDesMoteurs'
import { beforeAll, describe, expect, it } from 'vitest'
import { pointsDeLaChecklist, type ContexteDeLaChecklist, type DonneesDeLaChecklist, type PointATraiter } from './pointsDeLaChecklist'
import { POINTS_DE_LA_CHECKLIST_ECARTES, prealablesDeValidation, type EtatDeValidation } from './prealablesValidation'
import { BANQUE_AU_RELEVE_BLOQUANTE_PREVUE } from './banqueAuReleveRetenue'
import { CAISSE_PAS_EN_BASE, OPERATIONS_DE_CAISSE_ABSENTES } from './controlesDeLaCaisse'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { VEHICULES_AU_REEL_DES_CONTROLES_ABSENTS } from './vehiculesAuReelDesMoteurs'
import { CONDITIONS_DES_SORTIES_SANS_OBJET } from './sortiesDeLaValidation'
import { CHAMPS_BNC_NON_EXPORTES } from './fec'
import { AUCUNE_SAISIE_2035 } from './saisies2035'
import { INVENTAIRE_SANS_OBJET } from './inventaireDeLaValidation'
import { AUCUNE_CONSERVATION } from './departDuClient'
import { AUCUNE_PIECE_CITEE } from './facturesSources'
import type { ANouveau, Categorie, ControleReleveBancaire, CotisationDeclaree, EcritureBrouillon, LigneBancaire, Piece } from './types'
import { POSTE_DU_PETIT_OUTILLAGE } from './petitOutillageAuDelaDuSeuil'
import { ouvertureBanque } from './aNouveaux'
import { concordance2035, sortiesDeLaConcordance } from './concordance2035'
import { ventesFactureesVides } from '../test/ventesFacturees'
import { entierTire, tirage } from '../test/encaissementsBatterie'
import { categories } from '../test/anneeBncTiree'
import { A_NOUVEAU_NON_VALIDE } from '../test/ecritures'
import { ANNEE, CAT, D, type AnneeTiree } from '../test/anneeBncTiree'
import { MODELE, NATURE, PLAN, c, composer, contexte, type Composition } from '../test/ecrituresDeLAnneeTiree'
import { citationsSansLecture } from './relevesRetenusParLeRemede'
import { BAREMES_A_CONFIRMER } from './baremeKilometrique'

// LES POINTS DE LA VUE D'ENSEMBLE ET LES PRÉALABLES DE LA VALIDATION, JOUÉS SUR UNE ANNÉE TIRÉE (relecture adverse du 12/12/2026,
// la suite de src/lib/ecrituresDeLAnneeTiree.test.ts). L'année fictive d'un BNC de santé exonéré en trésorerie (src/test/
// anneeBncTiree.ts), rendue PROPRE (`propre`) et ouverte au 1er janvier par une balance reprise tirée d'elle (`ouvrir`), ses écritures
// composées comme les écrans les écrivent (src/test/ecrituresDeLAnneeTiree.ts), son relevé contrôlé mois par mois ; puis :
//   (a) l'année propre ne rend aucun point en erreur ni aucun préalable qui retient, et chaque attention qu'elle rend se recalcule
//       à part de l'année (les durées écartées de leur nature, les montants inhabituels, la CSG-CRDS non saisie) ;
//   (b) chaque défaut planté (`DEFAUTS`) fait paraître son point et ses préalables, et rien d'autre ne change ;
//   (c) le compte de chaque point est le nombre de défauts plantés (un à trois), le mois manquant nommé dans les documents attendus ;
//   (d) les entrées dans l'ordre inverse rendent les mêmes points et les mêmes préalables, détails et messages compris ;
//   (e) un point en erreur a son préalable qui retient, hors de `POINTS_DE_LA_CHECKLIST_ECARTES`, et réciproquement.
// Hors de l'année propre : un mouvement rapproché AVANT l'ouverture du dossier, dont rien n'est écrit, la Vue d'ensemble le disait
// en erreur (`affectes-perimes`, `echeances-emprunt-perimees`, `desynchronisees`), et son remède, écrire, aurait fait refuser la
// validation (`ecritures-anterieures`) ; depuis VUE-AVANTOUV-Q1 (A), 14/12/2026, ces trois points le taisent (lib/avantLOuverture.ts,
// éprouvé par pointsDeLaChecklist.test.ts et avantLOuverture.test.ts).

const AUJOURDHUI = `${ANNEE + 1}-02-10`
const deux = (n: number) => String(n).padStart(2, '0')

/** Les pièces que la composition a vues, chacune avec sa part personnelle comme la base la rend (nulle sans part). */
// Ce que l'année tirée ne pose pas (ses pièces sont partielles) et que la base rend : la devise, l'empreinte du fichier déposé.
const commeEnBase = (a: AnneeTiree, pieces: readonly Piece[]): Piece[] =>
  pieces.map((p) => ({ ...p, part_personnelle_centimes: a.parts.get(p.id) ?? null, devise: 'EUR', storage_hash: `sha-${p.id}` }))

const OUVERTURE = `${ANNEE}-01-01`
/** L'OUVERTURE du dossier au 1er janvier : une balance reprise tirée de ce que l'année porte avant (le relevé d'avant, les biens
 *  et leurs dotations d'avant), le solde au compte de l'exploitant ; les écritures d'avant sortent du brouillon. */
function ouvrir(k: Composition): { brouillon: EcritureBrouillon[]; aNouveaux: ANouveau[] } {
  const an = (compte: string, centimesAuDebit: number, n: number): ANouveau => ({
    id: `an-${n}`, dossier_id: D, date: OUVERTURE, compte, compte_origine: compte, libelle: compte, sens: centimesAuDebit >= 0 ? 'debit' : 'credit',
    montant: Math.abs(centimesAuDebit) / 100, source_nom: 'balance.csv', source_empreinte: 'sha-balance', created_at: `${ANNEE}-01-02T10:00:00Z`,
    ...A_NOUVEAU_NON_VALIDE,
  } as ANouveau)
  const soldes = new Map<string, number>()
  const ajouter = (compte: string, centimes: number) => soldes.set(compte, (soldes.get(compte) ?? 0) + centimes)
  for (const l of k.lignes) if (l.date < OUVERTURE && !k.sansEcriture.has(l.id)) ajouter(PLAN.banque, c(l.montant))
  for (const e of k.brouillon) if (e.date < OUVERTURE && e.immobilisation_id) ajouter(e.compte, (e.sens === 'debit' ? 1 : -1) * c(e.montant))
  for (const b of k.immobilisations) if (b.date_acquisition < OUVERTURE) ajouter(NATURE.compte_immobilisation, c(b.valeur))
  soldes.delete(PLAN.dotations_amortissements)
  const total = [...soldes.values()].reduce((x, y) => x + y, 0)
  ajouter(PLAN.exploitant, -total)
  return {
    brouillon: k.brouillon.filter((e) => e.date >= OUVERTURE),
    aNouveaux: [...soldes].filter(([, v]) => v !== 0).map(([compte, v], i) => an(compte, v, i)),
  }
}

function entrees(k: Composition, absents: readonly LigneBancaire[] = []) {
  const { brouillon, aNouveaux } = ouvrir(k)
  const concordance = concordance2035(k.declaration, brouillon, contexte(k.validees, k.immobilisations), null,
    sortiesDeLaConcordance(k.sorties, k.immobilisations, PLAN, null))
  // Le relevé de l'exercice, contrôlé MOIS PAR MOIS, un fichier par mois qui porte des mouvements, la suite des soldes partie de
  // zéro à l'ouverture (« banque-au-releve » confronte le 512 au dernier, « releves-en-rupture » juge la suite) ; chaque
  // mouvement porte le nom du fichier de son mois, comme l'import le garde.
  const fichier = (date: string) => `releve-${date.slice(0, 7)}.csv`
  const lignes = k.lignes.map((l) => ({ ...l, source_fichier: fichier(l.date) }))
  // Un mois jamais importé (`absents`) : ses mouvements comptent dans la suite des soldes de la banque, mais ni eux ni leur
  // fichier ne sont en base.
  const moisAbsents = new Set(absents.map((l) => l.date.slice(0, 7)))
  const tout = [...lignes, ...absents]
  const controlesReleves: ControleReleveBancaire[] = []
  let solde = 0
  for (let m = 1; m <= 12; m++) {
    const mois = `${ANNEE}-${deux(m)}`
    const duMois = tout.filter((l) => l.date.startsWith(mois))
    if (duMois.length === 0) continue
    const somme = duMois.reduce((x, l) => x + c(l.montant), 0)
    const fin = new Date(Date.UTC(ANNEE, m, 0)).getUTCDate()
    if (!moisAbsents.has(mois)) controlesReleves.push({
      id: `ctl-${m}`, dossier_id: D, compte_bancaire_id: 'cb', source_fichier: fichier(mois), solde_initial: solde / 100,
      solde_final: (solde + somme) / 100, somme_mouvements: somme / 100, ecart: 0, coherent: true, periode_debut: `${mois}-01`,
      periode_fin: `${mois}-${deux(fin)}`, created_at: `${ANNEE + 1}-01-05T10:00:00Z`,
    })
    solde += somme
  }
  const validees = commeEnBase(k.a, k.validees)
  const aValider = commeEnBase(k.a, k.a.pieces.filter((p) => p.statut === 'a_valider'))
  const sources = ventesFactureesVides(D).sources
  const donnees: DonneesDeLaChecklist = {
    notesDeFrais: { etat: 'sans_objet' }, facturesDejaPayees: { etat: 'sans_objet' }, bordereauxDeposes: null, numerosDeSecuriteSociale: null, facturesHorsPlateforme: null, libellesARegenererEnSante: null, franchise: null, fichesHorsDeFrance: null,
    ecrituresLibres: ECRITURES_LIBRES_ABSENTES, sorties: k.sorties, vehiculesAuReel: VEHICULES_AU_REEL_DES_CONTROLES_ABSENTS, partsDesBiens: PARTS_DES_BIENS_DES_CONTROLES_ABSENTES,
    conditionsDesSorties: CONDITIONS_DES_SORTIES_SANS_OBJET,
    piecesValidees: validees, piecesAValider: aValider, cotisations: k.cotisations, lignes, relevesIncoherents: [], controlesReleves,
    comptesBancaires: { etat: 'sans_objet' }, doublonsTexte: [], immobilisations: k.immobilisations, natures: [NATURE], categories: k.categories,
    ecritures: brouillon, emprunts: [], ventilations: [], ventilationsPartielles: false, reglements: [], reglementsPartiels: false,
    paiementsPartiels: false, lettragesManuels: [], vehicules: k.a.vehicules, declarationsTva: [], declarationsPartielles: false,
    facturesEmises: [], transmissions: [], jumellesPartielles: false, info: null, infoInconnue: null, anneesCloturees: [], ouverture: ouvertureBanque(aNouveaux, new Set([PLAN.banque])),
    ouvertureIncomplete: null, aNouveaux, soldesReportes: [], entreesDeLOuvertureIncompletes: null, ventesFacturees: null,
    facturesSources: sources, caisse: CAISSE_PAS_EN_BASE, entreesDeLaCaisseIncompletes: null, entreesDeLaDas2Incompletes: null, entreesDesRapprochementsIncompletes: null,
    entreesDeLaRepriseDesBiensIncompletes: null, entreesDesCumulsApresLaValidationIncompletes: null, inventaire: { etat: 'sans_objet' }, assuranceMaladie: null,
  }
  const contexteChecklist: ContexteDeLaChecklist = {
    assujettiTva: false, periodiciteTva: 'trimestrielle', statutTva: 'exonere', modele: MODELE, frontiere: null, anneesValidees: [],
    aujourdHui: AUJOURDHUI, anneeCourante: ANNEE + 1, moisEcoules: 1, premierJourDuMois: `${ANNEE + 1}-02-01`, premiereAnneeTenue: ANNEE,
    offreAssuranceMaladie: { codeNaf: null, moduleOuvert: false },
  }
  return { donnees, contexteChecklist, validees, aValider, sources, brouillon, aNouveaux, concordance, lignes, controlesReleves }
}

function juger(k: Composition, absents: readonly LigneBancaire[] = []): { points: PointATraiter[]; validation: EtatDeValidation } {
  const { donnees, contexteChecklist, validees, aValider, sources, brouillon, aNouveaux, concordance, lignes, controlesReleves } = entrees(k, absents)
  const points = pointsDeLaChecklist(donnees, contexteChecklist).tousLesPointsATraiter
  const validation = prealablesDeValidation({
    notesDeFrais: { etat: 'sans_objet' }, facturesDejaPayees: { etat: 'sans_objet' }, annee: ANNEE, anneeCourante: ANNEE + 1, aujourdHui: AUJOURDHUI, modele: MODELE, assujettiTva: false,
    anneesValidees: [], lectureIncomplete: null, ecrituresLibres: ECRITURES_LIBRES_ABSENTES, piecesValidees: validees, piecesAValider: aValider,
    categories: k.categories, immobilisations: k.immobilisations, natures: [NATURE], ecritures: brouillon, lignes, ventilations: [],
    reglements: [], encaissees: [], cotisations: k.cotisations, vehicules: k.a.vehicules, emprunts: [], aNouveaux, soldesReportes: [],
    declarationsTva: [], periodiciteTva: 'trimestrielle', comptesBancaires: { etat: 'sans_objet' }, controlesReleves, doublonsTexte: [],
    citationsDuRemede: citationsSansLecture({ etat: 'sans_objet' }, lignes, controlesReleves, null),
    facturesEmises: [], transmissions: [], facturesSources: sources, piecesCitees: AUCUNE_PIECE_CITEE, etatsDesVentes: { etat: 'sans_objet' },
    ventesDeLaChecklist: { etat: 'sans_objet' }, operationsDeCaisse: OPERATIONS_DE_CAISSE_ABSENTES, champsBnc: CHAMPS_BNC_NON_EXPORTES,
    declaration: k.declaration, saisies2035: AUCUNE_SAISIE_2035, inventaire: INVENTAIRE_SANS_OBJET, conservation: AUCUNE_CONSERVATION,
    sorties: k.sorties, conditionsDesSorties: CONDITIONS_DES_SORTIES_SANS_OBJET, concordance,
  })
  return { points, validation }
}

/** L'année PROPRE : le relevé commence à l'ouverture du dossier (un mouvement d'avant, la Vue d'ensemble le juge — voir le
 *  rapport), sans pièce à valider ni pièce sans date, toute pièce validée payée en entier dans le relevé ou pas du tout (une note
 *  de frais de l'exercice), sans avoir, toute échéance de cotisation payée. */
function propre(a: AnneeTiree): AnneeTiree {
  const lignes = a.lignes.filter((l) => l.date >= OUVERTURE)
  const paye = new Map<string, number>()
  for (const l of lignes) if (l.piece_id) paye.set(l.piece_id, (paye.get(l.piece_id) ?? 0) - c(l.montant))
  // Un avoir de fournisseur seul dans sa case la rendrait négative, ce que la validation retient à juste titre (`cases-negatives`,
  // six graines sur six cents) : l'année propre n'en a pas.
  const retirees = new Set(a.pieces.filter((p) => p.statut !== 'validee' || p.date_piece === null || (p.montant_ttc ?? 0) < 0
    || (paye.has(p.id) ? paye.get(p.id) !== c(p.montant_ttc!) : p.type_piece !== 'note_frais' || p.date_piece < OUVERTURE)).map((p) => p.id))
  const payees = new Set(lignes.map((l) => l.cotisation_id).filter((x) => x !== null))
  return {
    ...a, pieces: a.pieces.filter((p) => !retirees.has(p.id)), lignes: lignes.filter((l) => !l.piece_id || !retirees.has(l.piece_id)),
    cotisations: a.cotisations.filter((x) => payees.has(x.id)), parts: new Map([...a.parts].filter(([id]) => !retirees.has(id))),
  }
}

// ── Les défauts plantés ─────────────────────────────────────────────────────────────────────────────────────────────────
const CAT_OUTILLAGE = { id: 'c-outil', dossier_id: D, code: 'c-outil', libelle: 'Petit outillage', compte_comptable: '606300', poste_2035: POSTE_DU_PETIT_OUTILLAGE } as unknown as Categorie
const CAT_COTISATIONS = {
  id: 'c-cotis', dossier_id: D, code: 'c-cotis', libelle: 'Cotisations Urssaf', compte_comptable: '646100', poste_2035: 'Cotisations sociales personnelles',
} as unknown as Categorie

interface Plantage {
  annee: AnneeTiree
  categories?: Categorie[]
  /** Ce que le geste oublié laisse au brouillon. */
  brouillon?: (k: Composition) => EcritureBrouillon[]
  /** Les mouvements d'un mois jamais importé, retirés de l'année : la suite des soldes les compte encore. */
  absents?: LigneBancaire[]
}
interface Defaut {
  nom: string
  /** Planter `n` fois le défaut dans l'année propre ; nul quand l'année ne s'y prête pas (aucun mois sans pièce ni cotisation). */
  planter: (a: AnneeTiree, n: number, tirer: (x: number) => number) => Plantage | null
  /** Ce qui doit paraître, et rien d'autre : les points (identifiant → compte) et les préalables (identifiant → « B » s'il retient,
   *  « a » sinon, et son compte), pour `n` défauts plantés. */
  attendu: (n: number, p: Plantage) => { points: [string, number][]; prealables: [string, string][] }
  /** Combien de fois le planter (1 seul pour un défaut qui ne se compte pas en lignes). */
  plusieurs: boolean
}

const ligneLibre = (a: AnneeTiree, o: Partial<LigneBancaire> & Pick<LigneBancaire, 'id' | 'date' | 'montant'>): LigneBancaire => ({
  ...a.lignes[0], statut: 'rapprochee', piece_id: null, cotisation_id: null, categorie_id: null, emprunt_id: null, emprunt_echeance: null,
  emprunt_interets: null, emprunt_assurance: null, prelevement_personnel: false, libelle: 'MVT', libelle_brut: null, created_at: `${o.date}T09:00:00Z`, ...o,
})
const date2026 = (tirer: (x: number) => number) => `${ANNEE}-${deux(1 + tirer(12))}-${deux(1 + tirer(25))}`
const achatsPayes = (a: AnneeTiree) => a.pieces.filter((p) => p.type_piece === 'achat' && p.statut === 'validee' && p.date_piece !== null
  && p.date_piece >= OUVERTURE && p.date_piece <= `${ANNEE}-12-25` && (p.montant_ttc ?? 0) > 0 && !a.parts.has(p.id))

// Le 512 qui ne vaut plus le relevé contrôlé du 31 décembre : retenu depuis la levée de VALID-BANQUE-Q1 (19/12/2026,
// lib/banqueAuReleveRetenue.ts) ; un simple avertissement avant elle, et quand aucun relevé contrôlé ne finit le 31 décembre
// (décembre jamais importé), ou que les mouvements encore à traiter expliquent l'écart (`mouvements-a-traiter` retient déjà).
// Les deux états du drapeau se jouent dans banqueAuReleveRetenue.test.ts et prealablesValidation.test.ts.
const ecartAuReleve = (seulementDit = false): [string, string] =>
  BANQUE_AU_RELEVE_BLOQUANTE_PREVUE && !seulementDit ? ['banque-au-releve-retenue', 'B:null'] : ['banque-au-releve', 'a:null']

const DEFAUTS: Defaut[] = [
  {
    nom: 'une pièce à valider', // Aucun point : la Vue d'ensemble les compte dans sa tuile « Pièces à valider » (ChecklistTab), toutes années.
    attendu: (n) => ({ points: [], prealables: [['pieces-a-valider', `B:${n}`]] }), plusieurs: true,
    planter: (a, n, tirer) => ({
      annee: {
        ...a, pieces: [...a.pieces, ...Array.from({ length: n }, (_, i) => ({
          ...a.pieces[0], id: `p-av-${i}`, statut: 'a_valider', type_piece: 'achat', categorie_id: CAT.achats.id, date_piece: `${ANNEE}-0${1 + i}-1${tirer(9)}`,
          montant_ttc: 12.34 + i, created_at: `${ANNEE}-06-01T10:00:00Z`,
        } as Piece))],
      },
    }),
  },
  {
    nom: 'une pièce validée sans catégorie, payée', // Hors de la 2035 (`exclusions-2035`), et sans écriture (« Générer » ne l'écrit pas) : le 512 ne vaut plus le relevé.
    attendu: (n) => ({ points: [['sans-categorie', n]], prealables: [['sans-categorie', `B:${n}`], ['exclusions-2035', `B:${n}`], ecartAuReleve()] }), plusieurs: true,
    planter: (a, n, tirer) => {
      const pieces = Array.from({ length: n }, (_, i) => ({
        ...a.pieces[0], id: `p-sc-${i}`, statut: 'validee', type_piece: 'achat', categorie_id: null, date_piece: `${ANNEE}-0${1 + i}-10`,
        montant_ttc: 40 + tirer(100), created_at: `${ANNEE}-06-01T10:00:00Z`,
      } as Piece))
      return {
        annee: {
          ...a, pieces: [...a.pieces, ...pieces],
          lignes: [...a.lignes, ...pieces.map((p, i) => ligneLibre(a, { id: `l-sc-${i}`, date: `${ANNEE}-0${1 + i}-20`, montant: -p.montant_ttc!, piece_id: p.id }))],
        },
      }
    },
  },
  {
    // Un débit du relevé que personne n'a classé : ni catégorie, ni pièce, ni cotisation.
    nom: 'un mouvement à traiter', attendu: (n) => ({ points: [['lignes-non-rapprochees', n]], prealables: [['mouvements-a-traiter', 'B:null'], ecartAuReleve(true)] }), plusieurs: true,
    planter: (a, n, tirer) => ({
      annee: { ...a, lignes: [...a.lignes, ...Array.from({ length: n }, (_, i) => ligneLibre(a, { id: `l-at-${i}`, date: date2026(tirer), montant: -(5 + i), statut: 'non_rapprochee' }))] },
    }),
  },
  {
    // Une amende classée en frais divers (classe 6), avec son écriture.
    nom: 'une amende en charge', attendu: (n) => ({ points: [['amendes-en-charge', n]], prealables: [] }), plusieurs: true,
    planter: (a, n, tirer) => ({
      annee: {
        ...a, lignes: [...a.lignes, ...Array.from({ length: n }, (_, i) => ligneLibre(a, {
          id: `l-am-${i}`, date: date2026(tirer), montant: -(35 + i), categorie_id: CAT.frais.id, libelle: `AMENDE ANTAI ${100 + i}`,
        }))],
      },
    }),
  },
  {
    // Un achat payé, déposé de nouveau en note de frais trois jours plus tard : la même dépense deux fois.
    nom: 'un doublon à trois jours', attendu: () => ({ points: [['doublons-probables', 1]], prealables: [['doublons-probables', 'a:1']] }), plusieurs: false,
    planter: (a, _n, tirer) => {
      const candidats = achatsPayes(a)
      if (candidats.length === 0) return null
      const o = candidats[tirer(candidats.length)]
      const jour = new Date(`${o.date_piece}T12:00:00Z`)
      jour.setUTCDate(jour.getUTCDate() + 3)
      const date = jour.toISOString().slice(0, 10)
      return { annee: { ...a, pieces: [...a.pieces, { ...o, id: 'p-doublon', type_piece: 'note_frais', date_piece: date, created_at: `${date}T18:00:00Z` }] } }
    },
  },
  {
    nom: 'un achat de 600 € HT en petit outillage', attendu: (n) => ({ points: [['petit-outillage-au-dela-du-seuil', n]], prealables: [] }), plusieurs: true,
    planter: (a, n) => {
      const pieces = Array.from({ length: n }, (_, i) => ({
        ...a.pieces[0], id: `p-po-${i}`, statut: 'validee', type_piece: 'achat', categorie_id: CAT_OUTILLAGE.id, date_piece: `${ANNEE}-0${2 + i}-03`,
        montant_ht: 600, montant_tva: 120, montant_ttc: 720, created_at: `${ANNEE}-0${2 + i}-04T10:00:00Z`,
      } as Piece))
      return {
        annee: {
          ...a, pieces: [...a.pieces, ...pieces],
          lignes: [...a.lignes, ...pieces.map((p, i) => ligneLibre(a, { id: `l-po-${i}`, date: `${ANNEE}-0${2 + i}-05`, montant: -720, piece_id: p.id }))],
        },
      }
    },
  },
  {
    // Un prélèvement de l'Urssaf classé par une catégorie au poste « Cotisations sociales personnelles », sans échéance.
    nom: 'une échéance classée par catégorie', attendu: (n) => ({ points: [['cotisations-classees-par-categorie', n]], prealables: [['cotisations-classees-par-categorie', `B:${n}`]] }), plusieurs: true,
    planter: (a, n, tirer) => ({
      annee: {
        ...a, lignes: [...a.lignes, ...Array.from({ length: n }, (_, i) => ligneLibre(a, {
          id: `l-cc-${i}`, date: date2026(tirer), montant: -(300 + i), categorie_id: CAT_COTISATIONS.id, libelle: `PRLV URSSAF ${i}`,
        }))],
      },
    }),
  },
  {
    // L'écriture d'un débit affecté que la catégorie ne suit plus : son montant changé d'un euro, des deux côtés (des débits seuls :
    // un crédit et un débit changés ensemble laisseraient le 512 au relevé).
    nom: 'une écriture pas à jour', // L'écriture changée s'écarte aussi de la 2035 (`concordance`, un écart par mouvement) et du relevé.
    attendu: (n) => ({ points: [['affectes-perimes', n]], prealables: [['affectes-perimes', `B:${n}`], ['concordance', `B:${n}`], ecartAuReleve()] }), plusieurs: true,
    planter: (a, n, tirer) => {
      const affectes = a.lignes.filter((l) => l.categorie_id !== null && l.montant < 0 && l.date.startsWith(`${ANNEE}-`))
      const choisis = new Set<string>()
      while (choisis.size < Math.min(n, affectes.length)) choisis.add(affectes[tirer(affectes.length)].id)
      return {
        annee: a,
        brouillon: (k) => k.brouillon.map((e) => e.ligne_bancaire_id !== null && choisis.has(e.ligne_bancaire_id) ? { ...e, montant: e.montant + 1 } : e),
      }
    },
  },
  {
    // Un mois du relevé jamais importé : un mois sans paiement de pièce ni de cotisation (l'année tirée en a souvent un).
    nom: 'un mois de relevé manquant', // La suite des soldes rompue entre le mois d'avant et celui d'après (aucune paire en janvier ni en décembre) ; le mois se dit
    // aussi dans les documents attendus (vérifié à part) ; le 512 ne vaut plus le relevé — ce que la validation retient (`ecartAuReleve`).
    attendu: (_n, p) => {
      const m = Number(p.absents![0].date.slice(5, 7))
      return { points: m > 1 && m < 12 ? [['releves-en-rupture', 1]] : [], prealables: [ecartAuReleve(m === 12)] }
    }, plusieurs: false,
    planter: (a, _n, tirer) => {
      const mois = Array.from({ length: 12 }, (_, i) => `${ANNEE}-${deux(i + 1)}`).filter((m) =>
        !a.lignes.some((l) => l.date.startsWith(m) && (l.piece_id !== null || l.cotisation_id !== null)))
      if (mois.length === 0) return null
      const m = mois[tirer(mois.length)]
      return { annee: { ...a, lignes: a.lignes.filter((l) => !l.date.startsWith(m)) }, absents: a.lignes.filter((l) => l.date.startsWith(m)) }
    },
  },
  {
    // Une sortie que le module refuse : une part déduite du cumul repris dite pour un bien qui n'en porte pas.
    nom: 'une sortie à reprendre', // Refusée, elle ne s'écrit pas : `sorties-a-ecrire` et la concordance le redisent.
    attendu: () => ({ points: [['sorties-a-reprendre', 1]], prealables: [['sorties-a-reprendre', 'B:1'], ['sorties-a-ecrire', 'B:1'], ['concordance', 'B:1']] }), plusieurs: false,
    planter: (a) => ({ annee: { ...a, sorties: a.sorties.map((x) => ({ ...x, deduits_du_cumul_repris: 1 })) } }),
  },
]

/** La composition d'une année plantée : le brouillon que le geste oublié laisse, et, pour un mois jamais importé, les
 *  mouvements que la composition ajoute à l'année (le virement personnel) retirés aussi, avec leurs écritures. */
function appliquer(k: Composition, p: Plantage): [Composition, LigneBancaire[]] {
  const brouillon = p.brouillon ? p.brouillon(k) : k.brouillon
  if (!p.absents?.length) return [{ ...k, brouillon }, []]
  const mois = p.absents[0].date.slice(0, 7)
  const ajoutes = k.lignes.filter((l) => l.date.startsWith(mois))
  const retires = new Set(ajoutes.map((l) => l.id))
  return [
    { ...k, lignes: k.lignes.filter((l) => !retires.has(l.id)), brouillon: brouillon.filter((e) => e.ligne_bancaire_id === null || !retires.has(e.ligne_bancaire_id)) },
    [...p.absents, ...ajoutes],
  ]
}

const visibles = (r: { points: PointATraiter[]; validation: EtatDeValidation }) => ({
  points: new Map(r.points.filter((p) => p.nb > 0).map((p) => [p.id, p.nb])),
  prealables: new Map(r.validation.prealables.filter((p) => p.nb !== 0).map((p) => [p.id, `${p.bloquant ? 'B' : 'a'}:${p.nb}`])),
})
const difference = (x: Map<string, unknown>, y: Map<string, unknown>) =>
  [...new Set([...x.keys(), ...y.keys()])].filter((id) => x.get(id) !== y.get(id)).map((id) => `${id}:${String(x.get(id))}→${String(y.get(id))}`)


/** Les mêmes entrées, chaque liste dans l'ordre inverse. */
function inverser(k: Composition, absents: readonly LigneBancaire[]): [Composition, LigneBancaire[]] {
  const r = <T,>(l: readonly T[]) => [...l].reverse()
  return [{
    ...k, a: { ...k.a, pieces: r(k.a.pieces), vehicules: r(k.a.vehicules) }, categories: r(k.categories), lignes: r(k.lignes), cotisations: r(k.cotisations),
    immobilisations: r(k.immobilisations), validees: r(k.validees), brouillon: r(k.brouillon), sorties: { etat: 'lues', sorties: r(k.sorties.sorties) },
  }, r(absents)]
}
const complet = (r: { points: PointATraiter[]; validation: EtatDeValidation }) => ({
  points: r.points.map((p) => [p.id, p.nb, p.severite, p.detail ?? null]),
  prealables: r.validation.prealables.map((p) => [p.id, p.nb, p.bloquant, p.message, p.detail ?? null]),
})

// (e) Un point en erreur de la Vue d'ensemble a son préalable qui retient, sauf ceux que `POINTS_DE_LA_CHECKLIST_ECARTES` écarte ;
// un préalable qui retient sous l'identifiant d'un point de la Vue d'ensemble a ce point.
function accordDesDeux(r: { points: PointATraiter[]; validation: EtatDeValidation }): string[] {
  const fautes: string[] = []
  const retenus = new Set(r.validation.prealables.filter((p) => p.bloquant && p.nb !== 0).map((p) => p.id))
  const idsDesPoints = new Set(r.points.map((p) => p.id))
  for (const p of r.points) {
    if (p.nb > 0 && p.severite === 'erreur' && !(p.id in POINTS_DE_LA_CHECKLIST_ECARTES) && !retenus.has(p.id)) fautes.push(`point ${p.id} sans préalable`)
  }
  for (const id of retenus) if (idsDesPoints.has(id) && !r.points.some((p) => p.id === id && p.nb > 0)) fautes.push(`préalable ${id} sans point`)
  return fautes
}

// Ce que l'année propre dit, recalculé sans l'application.
function attentionsDeLAnneePropre(k: Composition): { points: [string, number][]; prealables: [string, string][] } {
  // Une durée à plus de 20 % de celle de la nature (5 ans) : 3 ou 7 ans (lib/dureeEcarteeDeSaNature.ts, IMMO5-Q1).
  const durees = k.immobilisations.filter((b) => Math.abs(b.duree_annees - NATURE.duree_annees_defaut!) * 100 > 20 * NATURE.duree_annees_defaut!).length
  // Un mouvement au-delà de dix fois la médiane de son sens et de son année, dès trente de ce sens (lib/montantsInhabituels.ts).
  let inhabituels = 0
  for (const annee of [ANNEE - 1, ANNEE, ANNEE + 1]) {
    for (const signe of [1, -1]) {
      const m = k.lignes.filter((l) => l.date.startsWith(`${annee}-`) && Math.sign(l.montant) === signe).map((l) => Math.abs(c(l.montant))).sort((x, y) => x - y)
      if (m.length < 30) continue
      const demi = m.length % 2 === 1 ? 2 * m[(m.length - 1) / 2] : m[m.length / 2 - 1] + m[m.length / 2]
      inhabituels += m.filter((x) => 2 * x > 10 * demi).length
    }
  }
  // Une échéance payée dans l'exercice (son prélèvement, ou du compte personnel) sans CSG-CRDS saisie.
  const payeeDans = (x: CotisationDeclaree) => (x.paiement_personnel_le ?? k.lignes.find((l) => l.cotisation_id === x.id)?.date ?? '').startsWith(`${ANNEE}-`)
  const csg = k.cotisations.filter((x) => payeeDans(x) && x.montant_csg_crds === null).length
  // Le barème kilométrique de l'exercice repris de l'année d'avant et pas encore publié, dès qu'une ligne du cadre 7 de l'exercice
  // porte des kilomètres (lib/forfaitKilometrique.ts, avisDuBaremeDesVehicules ; relecture adverse du 01/01/2027, an-bareme-km#1) :
  // un avertissement sans nombre, qui se tait le jour où l'entrée du millésime sort de `BAREMES_A_CONFIRMER`.
  const bareme = BAREMES_A_CONFIRMER.has(ANNEE) && k.a.vehicules.some((v) => v.annee === ANNEE && v.km_professionnel > 0)
  return {
    points: [...(durees > 0 ? [['durees-ecartees-de-leur-nature', durees]] : []), ...(inhabituels > 0 ? [['montants-inhabituels', inhabituels]] : [])] as [string, number][],
    prealables: [...(bareme ? [['bareme-kilometrique-a-confirmer', 'a:null']] : []), ...(csg > 0 ? [['csg-non-saisie', `a:${csg}`]] : [])] as [string, string][],
  }
}

// 60 graines dans la suite ; un balayage plus large hors d'elle : GRAINES_DES_POINTS=600 npx vitest run <ce fichier>.
const GRAINES = Array.from({ length: Number(process.env.GRAINES_DES_POINTS ?? 60) }, (_, i) => 20261212 + i * 7919)
const TOUTES = [...categories, CAT_OUTILLAGE, CAT_COTISATIONS]
interface Jeu { k: Composition; base: ReturnType<typeof juger>; plantes: Map<string, { n: number; p: Plantage; r: ReturnType<typeof juger>; k: Composition; absents: LigneBancaire[] } | null> }
const jeux = new Map<number, Jeu>()

describe('les points de la Vue d’ensemble et les préalables de la validation, sur une année tirée d’un BNC exonéré en trésorerie', () => {
  beforeAll(() => {
    for (const g of GRAINES) {
      const k = composer(g, propre, TOUTES)
      const plantes: Jeu['plantes'] = new Map()
      for (const d of DEFAUTS) {
        const suivant = tirage(g ^ (0x1234 + d.nom.length))
        const n = d.plusieurs ? 1 + entierTire(suivant, 3) : 1
        let plantage: Plantage | null = null
        const kp = composer(g, (a) => {
          plantage = d.planter(propre(a), n, (x) => entierTire(suivant, x))
          return plantage?.annee ?? propre(a)
        }, TOUTES)
        if (plantage === null) { plantes.set(d.nom, null); continue }
        const [k2, absents] = appliquer(kp, plantage)
        plantes.set(d.nom, { n, p: plantage, r: juger(k2, absents), k: k2, absents })
      }
      jeux.set(g, { k, base: juger(k), plantes })
    }
  }, 900_000)

  it.each(GRAINES)('graine %i : (a) l’année propre ne rend ni erreur ni préalable qui retient, et chaque attention se recalcule', (g) => {
    const { k, base } = jeux.get(g)!
    expect(k.sortiesRefusees).toEqual([])
    const v = visibles(base)
    const attendu = attentionsDeLAnneePropre(k)
    expect(v.points).toEqual(new Map(attendu.points))
    expect(v.prealables).toEqual(new Map(attendu.prealables))
    expect(base.validation.prealables.filter((p) => p.bloquant && p.nb !== 0)).toEqual([])
  })

  it.each(GRAINES)('graine %i : (b, c) chaque défaut planté fait paraître son point, à son compte, et rien d’autre ne change', (g) => {
    const { base, plantes } = jeux.get(g)!
    const avant = visibles(base)
    for (const d of DEFAUTS) {
      const x = plantes.get(d.nom)
      if (!x) continue
      const apres = visibles(x.r)
      const attendu = d.attendu(x.n, x.p)
      // Les montants inhabituels se recalculent sur l'année plantée : un mouvement planté déplace la médiane, ou la passe.
      const points = new Map([...avant.points].filter(([id]) => id !== 'montants-inhabituels'))
      for (const [id, nb] of attentionsDeLAnneePropre(x.k).points) if (id === 'montants-inhabituels') points.set(id, nb)
      for (const [id, nb] of attendu.points) { expect(avant.points.has(id), `${d.nom} : ${id} déjà là`).toBe(false); points.set(id, nb) }
      const prealables = new Map(avant.prealables)
      for (const [id, v] of attendu.prealables) { expect(avant.prealables.has(id), `${d.nom} : ${id} déjà là`).toBe(false); prealables.set(id, v) }
      expect(difference(points, apres.points), d.nom).toEqual([])
      expect(difference(prealables, apres.prealables), d.nom).toEqual([])
    }
  })

  it.each(GRAINES)('graine %i : (c) le mois jamais importé se dit dans les documents attendus, et lui seul', (g) => {
    const x = jeux.get(g)!.plantes.get('un mois de relevé manquant')
    if (!x) return
    const e = entrees(x.k, x.absents)
    const releves = pointsDeLaChecklist(e.donnees, e.contexteChecklist).documentsAttendus.find((doc) => doc.id === `banque-${ANNEE}`)
    const mois = new Intl.DateTimeFormat('fr-FR', { month: 'long', timeZone: 'UTC' }).format(new Date(`${x.absents[0].date}T12:00:00Z`))
    expect(releves).toMatchObject({ ok: false, detail: `Mois manquants : ${mois}` })
  })

  it.each(GRAINES)('graine %i : (d) l’ordre des entrées ne change rien', (g) => {
    const { k, base, plantes } = jeux.get(g)!
    expect(complet(juger(...inverser(k, [])))).toEqual(complet(base))
    for (const x of plantes.values()) if (x) expect(complet(juger(...inverser(x.k, x.absents)))).toEqual(complet(x.r))
  })

  it.each(GRAINES)('graine %i : (e) un point en erreur a son préalable qui retient, et réciproquement', (g) => {
    const { base, plantes } = jeux.get(g)!
    expect(accordDesDeux(base)).toEqual([])
    for (const [nom, x] of plantes) if (x) expect(accordDesDeux(x.r), nom).toEqual([])
  })

  it('chaque défaut se plante sur la plupart des graines', () => {
    for (const d of DEFAUTS) expect([...jeux.values()].filter((j) => j.plantes.get(d.nom)).length, d.nom).toBeGreaterThanOrEqual(45)
  })
})
