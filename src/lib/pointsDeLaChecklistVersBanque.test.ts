import { PARTS_DES_BIENS_DES_CONTROLES_ABSENTES } from './partProfessionnelleDesBiensDesMoteurs'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { pointsDeLaChecklist, type ContexteDeLaChecklist, type DonneesDeLaChecklist, type PointATraiter } from './pointsDeLaChecklist'
import { filtreDeBanqueDuDetail, type FiltreDeBanque } from './filtreDeBanqueDemande'
import { SORTIES_ABSENTES } from './sortieDImmobilisation'
import { CONDITIONS_DES_SORTIES_SANS_OBJET } from './sortiesDeLaValidation'
import { VEHICULES_AU_REEL_DES_CONTROLES_ABSENTS } from './vehiculesAuReelDesMoteurs'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { SANS_FACTURE_SOURCE } from '../test/ventesFacturees'
import { CAISSE_PAS_EN_BASE } from './controlesDeLaCaisse'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../test/modeles'
import type { Categorie, LigneBancaire, Piece, ReglementGroupe, VentilationBancaire } from './types'

// UN POINT QUI MÈNE À BANQUE L'OUVRE SUR UN FILTRE QUI MONTRE CE QU'IL COMPTE (VUE-Q3 (A) ; relecture adverse de la Vue
// d'ensemble du 12/12/2026 : neuf points comptaient des mouvements rapprochés, ou de statuts mêlés, sans nommer de filtre, et Banque
// s'ouvrait sur « Non rapprochés », qui ne les montre pas). « Un point de Checklist vérifie que sa cible peut MONTRER ce qu'il
// compte » (CLAUDE.md). Le relevé part de TOUT le texte de `pointsDeLaChecklist.ts` : chaque point dont la cible est Banque a ici sa
// preuve — un cas joué, qui exige que le filtre ouvert (celui que la phrase nomme, sinon « Non rapprochés », celui de BanqueTab) et
// l'exercice du bouton montrent chaque mouvement compté —, ou la raison écrite pour laquelle il n'en a pas besoin. Un point neuf
// vers Banque fait échouer le relevé tant qu'il n'est pas rangé. Données FICTIVES.

// ── Les fabriques (celles de pointsDeLaChecklist.test.ts, réduites à ce que ces cas lisent) ────────────────────────────────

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

function ligne(o: Partial<LigneBancaire>): LigneBancaire {
  return {
    id: 'l', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', date: '2026-03-15', libelle: 'MOUVEMENT FICTIF', montant: -10, statut: 'non_rapprochee', piece_id: null,
    cotisation_id: null, categorie_id: null, taux_tva: null, emprunt_id: null, emprunt_echeance: null, emprunt_interets: null,
    emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null,
    prelevement_personnel: false, source_fichier: 'releve.csv', libelle_brut: 'MOUVEMENT FICTIF', id_externe: null,
    created_at: '2026-03-16T10:00:00Z', encaissements_de_factures: false, ...o,
  }
}

function piece(o: Partial<Piece>): Piece {
  return {
    id: 'p', dossier_id: 'd1', uploaded_by: null, source: 'upload', storage_path: 'd1/p.pdf', nom_fichier: 'p.pdf', storage_hash: null,
    date_piece: '2026-03-01', tiers: 'Fournisseur fictif', montant_ht: 100, montant_tva: 20, montant_ttc: 120, devise: 'EUR', montant_devise: null,
    taux_change: null, conversion_source: null, categorie_id: 'c-achat', sous_dossier_id: null, type_piece: 'achat', statut: 'validee',
    confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null, identite_numero: null,
    identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, part_personnelle_centimes: null, vente_hors_des_factures: false,
    created_at: '2026-03-01T09:00:00Z', updated_at: '2026-03-01T09:00:00Z', ...o,
  }
}

const ventilation = (o: Partial<VentilationBancaire>): VentilationBancaire => ({
  id: 'v', dossier_id: 'd1', ligne_bancaire_id: 'l', categorie_id: 'c-achat', part_personnelle: false, montant: -10, taux_tva: null,
  created_at: '2026-03-16T10:00:00Z', ...o,
})
const part = (o: Partial<ReglementGroupe>): ReglementGroupe => ({
  id: 'r', dossier_id: 'd1', ligne_bancaire_id: 'l', piece_id: null, montant: -10, created_at: '2026-03-16T10:00:00Z', ...o,
})

const ACHATS: Categorie = { id: 'c-achat', dossier_id: 'd1', code: 'achats', libelle: 'Achats', ordre: 1, compte_comptable: '606000', poste_2035: 'Achats' }
const RECETTES: Categorie = { id: 'c-rec', dossier_id: 'd1', code: 'honoraires', libelle: 'Honoraires', ordre: 2, compte_comptable: '706000', poste_2035: 'Recettes' }
// CONC-SORTIE-Q1 (A) : le prix d'une cession classé au 757 sans poste. Le plan par défaut ne porte pas les rôles de la sortie
// (lib/planComptable.ts : `ROLES_COMPTABLES` seuls) ; celui que la base rend les porte, le drapeau de leur migration levé.
const AVEC_LE_PRIX: ContexteDeLaChecklist = { ...CONTEXTE, modele: { ...CONTEXTE.modele, plan: { ...PLAN_PAR_DEFAUT, produits_des_cessions: '757000' } } }
const PRIX_DE_CESSION: Categorie = { id: 'c-prix', dossier_id: 'd1', code: 'prix', libelle: 'Prix de cession', ordre: 4, compte_comptable: '757000', poste_2035: null }
const cession = (prix: number): DonneesDeLaChecklist['sorties'] => ({
  etat: 'lues',
  sorties: [{
    id: 's1', dossier_id: 'd1', immobilisation_id: 'b1', nature: 'cession', date_sortie: '2026-06-01', prix, quote_part_numerateur: 1,
    quote_part_denominateur: 1, base_deductible: null, annees_sous_bareme: [], deduits_du_cumul_repris: null, exoneration_numerateur: null,
    exoneration_denominateur: null, modifiee_le: '2026-06-02T09:00:00Z',
  }],
})
// Un crédit de 1 200 € TTC à 20 % : 1 000 € au 757, ce que le classement compare au prix.
const prixEncaisse = () => ligne({ id: 'px', date: '2026-06-10', montant: 1200, statut: 'rapprochee', categorie_id: 'c-prix', taux_tva: 20 })
const URSSAF: Categorie = {
  id: 'c-urssaf', dossier_id: 'd1', code: 'urssaf', libelle: 'Urssaf', ordre: 3, compte_comptable: '646000', poste_2035: 'Cotisations sociales personnelles',
}

// ── Les preuves ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Un cas joué : le dossier, et les mouvements que le point y compte (ses mouvements, ou ceux qui paient ses pièces). */
/** `contexte` : celui d'un cas qui lit un rôle hors du plan par défaut (le prix de cession, au 757 des rôles de la sortie). */
interface Cas { joue: { d: Partial<DonneesDeLaChecklist>; nb: number; mouvements: readonly string[]; contexte?: ContexteDeLaChecklist } }
/** Pas de cas joué : le filtre se nomme par une fonction prouvée ailleurs, ou rien de rapproché n'est compté. */
interface Raison { raison: string; prouveePar?: RegExp }

const PREUVES: Readonly<Record<string, Cas | Raison>> = {
  'releve-incoherent': { raison: 'compte des relevés, pas des mouvements : Banque les montre sous tout filtre' },
  'releves-en-rupture': { raison: 'compte des paires de relevés, pas des mouvements' },
  'releves-qui-ne-tiennent-plus': { raison: 'compte des relevés, pas des mouvements : Banque les montre sous tout filtre' },
  'montant-suspect': { raison: 'compte des pièces dont le montant n’est sur AUCUN mouvement : rien à montrer d’un mouvement compté' },
  'pieces-payees-en-partie': { raison: 'le geste est de rapprocher le paiement qui manque, un mouvement à traiter : « Non rapprochés »' },
  'sans-contrepartie': { raison: 'des écritures qui attendent leur mouvement, à traiter : « Non rapprochés »' },
  'paiements-rejetes-non-repris': { raison: 'des pièces dont le paiement rejeté attend sa reprise : le mouvement qui la reprend se cherche à traiter' },
  'pieces-en-attente-de-paiement': { raison: 'des pièces qu’aucun mouvement ne paie encore : le paiement se cherche à traiter' },
  'echeances-emprunt-non-rapprochees': { raison: 'des échéances qu’aucun mouvement ne paie : le prélèvement se cherche à traiter' },
  'cotisations-rapprochement-refuse': { raison: 'un rapprochement d’échéance, donc un mouvement rapproché', prouveePar: /Dans Banque, filtre « Rapprochés »/ },
  'caisse-mouvements-avant-ouverture': { raison: 'un mouvement classé sur la caisse, donc rapproché', prouveePar: /Dans Banque, filtre « Rapprochés »/ },
  'mouvements-reserves': { raison: 'un mouvement réservé à un encaissement reste à traiter', prouveePar: /Dans Banque, filtre « Non rapprochés »/ },
  'versements-especes-en-recette': { raison: 'un versement classé en recette, donc rapproché', prouveePar: /Dans Banque, filtre « Rapprochés »/ },
  'assurance-maladie-credits-sans-paiement': { raison: 'nommé par les statuts des crédits (controlesAssuranceMaladie.test.ts)', prouveePar: /detailDesCreditsSansPaiement\(/ },
  'assurance-maladie-credits-hors-des-imports': { raison: 'nommé par les statuts des crédits (controlesAssuranceMaladie.test.ts)', prouveePar: /detailDesCreditsHorsDesImports\(/ },
  'assurance-maladie-paiements-sans-credit': { raison: 'des paiements de l’assurance maladie sans crédit : aucun mouvement à montrer', prouveePar: /detailDesPaiementsSansCredit\(/ },
  'assurance-maladie-associations-a-revoir': { raison: 'nommé par les statuts des crédits (controlesAssuranceMaladie.test.ts)', prouveePar: /detailDesAssociationsARevoir\(/ },
  'assurance-maladie-exercices-en-ecart': { raison: 'nommé par les statuts des crédits (controlesAssuranceMaladie.test.ts)', prouveePar: /detailDesExercicesEnEcart\(/ },
  'banque-${ex.annee}': { raison: 'un document attendu (le relevé à importer), pas un point' },

  'lignes-non-rapprochees': { joue: { d: { lignes: [ligne({ id: 'a' })] }, nb: 1, mouvements: ['a'] } },
  'mouvements-ignores': { joue: { d: { lignes: [ligne({ id: 'i', statut: 'ignoree' })] }, nb: 1, mouvements: ['i'] } },
  'recettes-affectees-assujetti': {
    joue: { d: { categories: [RECETTES], lignes: [ligne({ id: 'rec', statut: 'rapprochee', categorie_id: 'c-rec', montant: 100 })] }, nb: 1, mouvements: ['rec'] },
  },
  'rapproches-sans-objet': { joue: { d: { lignes: [ligne({ id: 's', statut: 'rapprochee' })] }, nb: 1, mouvements: ['s'] } },
  'pieces-payees-en-trop': {
    joue: {
      d: {
        categories: [ACHATS], piecesValidees: [piece({ id: 'p1' })],
        lignes: [ligne({ id: 'x1', statut: 'rapprochee', piece_id: 'p1', montant: -120, date: '2026-03-05' }), ligne({ id: 'x2', statut: 'rapprochee', piece_id: 'p1', montant: -120, date: '2026-03-06' })],
      },
      nb: 1, mouvements: ['x1', 'x2'],
    },
  },
  // Statuts mêlés : un virement groupé rapproché dont une part ne justifie plus rien, et des parts sur un mouvement à traiter.
  'reglements-groupes-incoherents': {
    joue: {
      d: {
        lignes: [ligne({ id: 'g1', statut: 'rapprochee', reglement_groupe: true, montant: -100 }), ligne({ id: 'g2', montant: -50 })],
        reglements: [part({ id: 'r1', ligne_bancaire_id: 'g1', montant: -100 }), part({ id: 'r2', ligne_bancaire_id: 'g2', piece_id: 'p9', montant: -50 })],
      },
      nb: 2, mouvements: ['g1', 'g2'],
    },
  },
  'echeances-emprunt-perimees': {
    joue: {
      d: { lignes: [ligne({ id: 'e1', statut: 'rapprochee', emprunt_id: 'emp', emprunt_echeance: 500, emprunt_interets: 50, montant: -500 })] },
      nb: 1, mouvements: ['e1'],
    },
  },
  // Statuts mêlés : un mouvement ventilé rapproché sans ses parts, et des parts sur un mouvement à traiter.
  'ventilations-incoherentes': {
    joue: {
      d: {
        categories: [ACHATS], lignes: [ligne({ id: 'v1', statut: 'rapprochee', ventilee: true, montant: -80 }), ligne({ id: 'v2', montant: -30 })],
        ventilations: [ventilation({ id: 'vp', ligne_bancaire_id: 'v2', montant: -30 })],
      },
      nb: 2, mouvements: ['v1', 'v2'],
    },
  },
  'cotisations-classees-par-categorie': {
    joue: { d: { categories: [URSSAF], lignes: [ligne({ id: 'u1', statut: 'rapprochee', categorie_id: 'c-urssaf', montant: -800 })] }, nb: 1, mouvements: ['u1'] },
  },
  'notes-de-frais-rapprochees': {
    joue: {
      d: {
        piecesValidees: [piece({ id: 'n1', type_piece: 'note_frais', tiers: null, montant_ht: null, montant_tva: null, montant_ttc: 40, categorie_id: null, date_piece: '2026-02-20' })],
        lignes: [ligne({ id: 'm1', date: '2026-03-02', montant: -40, statut: 'rapprochee', piece_id: 'n1' })],
      },
      nb: 1, mouvements: ['m1'],
    },
  },
  // Statuts mêlés : un chèque rapproché, un à traiter.
  'cheques-du-passage-d-annee': {
    joue: {
      d: {
        categories: [RECETTES],
        lignes: [
          ligne({ id: 'c1', date: '2026-01-05', libelle: 'REMISE CHEQUES 12', montant: 300, statut: 'rapprochee', categorie_id: 'c-rec', taux_tva: 20 }),
          ligne({ id: 'c2', date: '2026-01-06', libelle: 'REMISE CHEQUES 13', montant: 200 }),
        ],
      },
      nb: 2, mouvements: ['c1', 'c2'],
    },
  },
  'prix-de-cession-encaisses': { joue: { d: { categories: [PRIX_DE_CESSION], lignes: [prixEncaisse()], sorties: cession(1000) }, nb: 1, mouvements: ['px'], contexte: AVEC_LE_PRIX } },
  'prix-de-cession-au-dela': { joue: { d: { categories: [PRIX_DE_CESSION], lignes: [prixEncaisse()], sorties: cession(999.99) }, nb: 1, mouvements: ['px'], contexte: AVEC_LE_PRIX } },
  // Statuts mêlés : deux débits hors du commun, l'un rapproché, l'autre ignoré, parmi trente à traiter.
  'montants-inhabituels': {
    joue: {
      d: {
        lignes: [
          ...Array.from({ length: 30 }, (_, i) => ligne({ id: `d${i}`, date: '2026-03-02', montant: -40 })),
          ligne({ id: 'gros1', date: '2026-06-10', montant: -2_000, statut: 'rapprochee' }),
          ligne({ id: 'gros2', date: '2026-06-11', montant: -3_000, statut: 'ignoree' }),
        ],
      },
      nb: 2, mouvements: ['gros1', 'gros2'],
    },
  },
}

// ── Le relevé de la source ──────────────────────────────────────────────────────────────────────────────────────────────

const SOURCE = readFileSync(new URL('./pointsDeLaChecklist.ts', import.meta.url), 'utf8')

/** Chaque identifiant écrit dans la source, avec son texte jusqu'à l'identifiant suivant, quand ce texte mène à Banque. */
function pointsVersBanque(): Map<string, string> {
  const ids = [...SOURCE.matchAll(/\bid: (['`])([^'`]+)\1/g)]
  const vers = new Map<string, string>()
  ids.forEach((m, i) => {
    const segment = SOURCE.slice(m.index, i + 1 < ids.length ? ids[i + 1].index : SOURCE.length)
    if (/cible: 'banque'/.test(segment)) vers.set(m[2], segment)
  })
  return vers
}

/** Le filtre sur lequel Banque s'ouvre : celui que le détail nomme, sinon celui de BanqueTab (« Non rapprochés »). */
const filtreOuvert = (p: PointATraiter): FiltreDeBanque => filtreDeBanqueDuDetail(p.detail) ?? 'non_rapprochee'

describe('chaque point qui mène à Banque l’ouvre sur ce qu’il compte (VUE-Q3)', () => {
  it('le relevé de la source voit chaque point vers Banque, et chacun a sa preuve', () => {
    const vers = pointsVersBanque()
    // Le plancher : le relevé voit quelque chose (vingt-neuf le 12/12/2026).
    expect(vers.size).toBeGreaterThanOrEqual(29)
    expect([...vers.keys()].filter((id) => !(id in PREUVES)), 'un point vers Banque sans preuve').toEqual([])
    expect(Object.keys(PREUVES).filter((id) => !vers.has(id)), 'une preuve sans point').toEqual([])
    for (const [id, preuve] of Object.entries(PREUVES)) {
      if ('prouveePar' in preuve && preuve.prouveePar) expect([id, preuve.prouveePar.test(vers.get(id) ?? '')]).toEqual([id, true])
    }
  })

  for (const [id, preuve] of Object.entries(PREUVES)) {
    if (!('joue' in preuve)) continue
    it(`« ${id} » : le filtre et l’exercice du bouton montrent chaque mouvement compté`, () => {
      const d = donnees(preuve.joue.d)
      const point = pointsDeLaChecklist(d, preuve.joue.contexte ?? CONTEXTE).tousLesPointsATraiter.find((p) => p.id === id)
      expect(point?.cible).toBe('banque')
      expect(point?.nb, 'le cas compte ce qu’il dit').toBe(preuve.joue.nb)
      const filtre = filtreOuvert(point!)
      for (const mouvement of preuve.joue.mouvements) {
        const l = d.lignes.find((x) => x.id === mouvement)!
        expect([mouvement, filtre === 'toutes' || l.statut === filtre], `filtre « ${filtre} », statut ${l.statut}`).toEqual([mouvement, true])
        const exercice = point!.exercice
        expect([mouvement, exercice === 'toutes' || exercice === Number(l.date.slice(0, 4))], `exercice ${String(exercice)}`).toEqual([mouvement, true])
      }
    })
  }
})
