import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ChecklistTab, { COCHE_CHANGEE_DEPUIS } from './ChecklistTab'
import type { ModeleComptable } from '../../lib/engagement'
import type {
  ANouveau, Categorie, CotisationDeclaree, DeclarationTva, EcritureBrouillon, Immobilisation, InformationsDossier,
  LigneBancaire, NatureImmobilisation, PeriodiciteTva, Piece, ReglementGroupe, StatutTva, TransmissionFacture,
  SoldeReporte, VehiculeDossier, VentilationBancaire,
} from '../../lib/types'
import type { Emprunt } from '../../lib/emprunts'
import type { DossierTab } from '../../components/DossierParcours'
import { NON_VALIDEE, A_NOUVEAU_NON_VALIDE } from '../../test/ecritures'
import { AvecExercicesValides } from '../../test/exercicesValides'
import { COMPTE_BANCAIRE_D_ESSAI, compteBancaireDEssai } from '../../test/compteBancaireDEssai'
import type { FacturePourJumelle } from '../../lib/ventesJumelles'
import { PLAN_PAR_DEFAUT } from '../../lib/planComptable'
import { anneeEtMoisEcoules } from '../../lib/format'
import { ETAT_FICTIF, ETAT_NEUF, adresseFictive, etatFictif } from '../../test/etatFactureElectronique'
import {
  CONSEIL_D_UN_RETRAIT, LECTURE_MANQUEE_AU_CABINET, LIBELLE_ALLER_AUX_FACTURES, NOM_DE_L_AVIS_DU_CABINET, avisDuChangement,
} from '../../lib/changementDeRib'
import { CONSEIL_VERIFICATION_RIB } from '../../lib/parametresFacturationVue'
import { changementFictif, toutesLesCombinaisons, valeurRendue } from '../../test/changementDeRib'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../../test/modeles'
import { AnneeProvider, useAnnee } from '../../context/AnneeContext'
import { ModulesFournis } from '../../context/ModulesOuverts'

// L'ÉCRAN QUI PRÉTEND DIRE CE QUI MANQUE — donc celui dont le SILENCE est le plus dangereux, parce
// qu'il est exactement ce qu'on attend de lui quand tout va bien. Un contrôle branché sur le mauvais
// sous-ensemble y est invisible : le module appelé derrière est juste, l'écran est calme, et il n'y a
// rien à regarder.
//
// Ce test garde ce câblage-là, et pas le calcul. Le projet connaissait déjà le piège — il est écrit
// en tête du composant, sur moisEnDoubleSurAbonnement — et il s'est reproduit quand même sur
// piecesADateImpossible : la SEULE pièce de la base à porter une date impossible est « à valider »,
// donc le contrôle était aveugle sur le cas même que son commentaire cite comme origine.
// LA CAISSE (ligne 26.6, étape C3b) : sa lecture est celle du module (le drapeau baissé, la caisse absente, sans appel au
// réseau) tant qu'un cas n'en pose pas une autre — lue en entier, lue en partie —, pour jouer l'écran le drapeau levé.
const caisseDuTest = vi.hoisted(() => ({ lecture: null as null | ((dossierId: string) => unknown) }))
vi.mock('../../lib/caisseLecture', async (original) => {
  const vrai = await original<typeof import('../../lib/caisseLecture')>()
  return {
    ...vrai,
    lireLaCaisse: (dossierId: string) => (caisseDuTest.lecture ? Promise.resolve(caisseDuTest.lecture(dossierId)) : vrai.lireLaCaisse(dossierId)),
  }
})
afterEach(() => { caisseDuTest.lecture = null })

// LES CONTRÔLES DES PAIEMENTS DE L'ASSURANCE MALADIE (NOE6) : leur drapeau joué par un accesseur (levé par défaut, l'état
// d'aujourd'hui depuis le 24/11/2026 ; baissé dans les cas qui le disent) et leur lecture remplacée — rien d'autre de l'écran
// ne la lit. Sans lecture posée (nulle), aucun point de plus.
const assuranceMaladieDuTest = vi.hoisted(() => ({ leve: true, lecture: null as unknown }))
vi.mock('../../lib/controlesAssuranceMaladie', async (original) => {
  const vrai = await original<typeof import('../../lib/controlesAssuranceMaladie')>()
  return { ...vrai, get CONTROLES_ASSURANCE_MALADIE_PREVUS() { return assuranceMaladieDuTest.leve } }
})
vi.mock('../../lib/paiementsAssuranceMaladieLecture', async (original) => {
  const vrai = await original<typeof import('../../lib/paiementsAssuranceMaladieLecture')>()
  return { ...vrai, lireLesPaiementsAssuranceMaladie: () => Promise.resolve(assuranceMaladieDuTest.lecture) }
})
afterEach(() => { assuranceMaladieDuTest.leve = true; assuranceMaladieDuTest.lecture = null })

// LES BORDEREAUX DÉJÀ DÉPOSÉS (BOR6T-Q2 (A)) : la recherche remplacée, et comptée — elle ne part qu'au clic, jamais à l'ouverture.
const bordereauxDuTest = vi.hoisted(() => ({ appels: 0, reponse: null as unknown, liberer: null as null | (() => void) }))
vi.mock('../../lib/bordereauxDeposesLecture', () => ({
  chercherLesBordereauxDeposes: (dossierId: string) => {
    bordereauxDuTest.appels++
    return new Promise((resoudre) => {
      bordereauxDuTest.liberer = () => resoudre({ ...(bordereauxDuTest.reponse as object), dossierId })
    })
  },
}))
afterEach(() => { bordereauxDuTest.appels = 0; bordereauxDuTest.reponse = null; bordereauxDuTest.liberer = null })

// PATIENT-DOC-Q1 (A) : la recherche des numéros de sécurité sociale déjà déposés, remplacée et comptée ; son drapeau joué par un
// accesseur (baissé par défaut, comme le vrai).
const numerosDuTest = vi.hoisted(() => ({ appels: 0, reponse: null as unknown, liberer: null as null | (() => void), leve: false }))
vi.mock('../../lib/numerosDeSecuriteSocialeDeposesLecture', () => ({
  chercherLesNumerosDeSecuriteSocialeDeposes: (dossierId: string) => {
    numerosDuTest.appels++
    return new Promise((resoudre) => {
      numerosDuTest.liberer = () => resoudre({ ...(numerosDuTest.reponse as object), dossierId })
    })
  },
}))
vi.mock('../../lib/numerosDeSecuriteSocialeDrapeau', () => ({
  get REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE() { return numerosDuTest.leve },
}))
afterEach(() => { numerosDuTest.appels = 0; numerosDuTest.reponse = null; numerosDuTest.liberer = null; numerosDuTest.leve = false })

// FE-007 : la recherche des factures reçues hors de la plateforme, remplacée et comptée — elle ne part qu'au clic.
const horsPlateformeDuTest = vi.hoisted(() => ({ appels: 0, reponse: null as unknown, liberer: null as null | (() => void) }))
vi.mock('../../lib/facturesRecuesHorsPlateformeLecture', () => ({
  chercherLesFacturesHorsPlateforme: (dossierId: string) => {
    horsPlateformeDuTest.appels++
    return new Promise((resoudre) => {
      horsPlateformeDuTest.liberer = () => resoudre({ ...(horsPlateformeDuTest.reponse as object), dossierId })
    })
  },
}))
afterEach(() => { horsPlateformeDuTest.appels = 0; horsPlateformeDuTest.reponse = null; horsPlateformeDuTest.liberer = null })
// BNC-138 : l'avis du régime déclaratif spécial a sa lecture et son propre test (AvisDuRegimeSpecialBnc.test.tsx) ; ici, muet.
vi.mock('../../lib/regimeSpecialBncLecture', () => ({
  lireLeRegimeSpecialDuDossier: (dossier: { id: string }) => Promise.resolve({ dossierId: dossier.id, regime: { etat: 'muet' }, dateDuReleve: { etat: 'muet' } }),
}))

const faux = vi.hoisted(() => ({
  parTable: {} as Record<string, unknown[]>,
  // Tables dont la lecture est REFUSÉE. Sans ce levier, « la liste des clôtures est inconnue »
  // et « aucun exercice n'est clos » rendent exactement le même écran — or c'est précisément ce
  // que la réserve existe pour distinguer.
  refusees: new Set<string>(),
  // Tables dont le serveur ANNONCE plus de lignes qu'il n'en rend : c'est la forme exacte du plafond
  // de PostgREST (voir lib/lectureComplete.ts), et le seul levier qui produise une lecture
  // INCOMPLÈTE plutôt qu'une lecture refusée. Les deux ne disent pas la même chose à l'écran.
  tronquees: new Set<string>(),
  // La mise à jour des informations du dossier (la coche d'un justificatif) que la base refuse, avec sa raison.
  refusMajInfos: null as string | null,
  // La lecture des relevés qui ne bouclent pas échoue : la Vue d'ensemble la lit vide, best-effort, et le journalise.
  relevesIllisibles: false,
  // La recherche des doublons de contenu échoue : de même, lue vide et journalisée.
  doublonsIllisibles: false,
  // L'état de la facture électronique que rend la base à la carte du cabinet (étape A6b2), ou son refus ; les fonctions appelées.
  etatFE: null as unknown,
  refusEtatFE: null as string | null,
  rpcs: [] as { nom: string; args: unknown }[],
  // La réponse de l'état retenue tant que le cas ne la libère pas (la Vue d'ensemble, elle, se lit sans l'attendre).
  retenirEtatFE: false,
  libererEtatFE: [] as (() => void)[],
  // Le dernier changement du RIB que rend la base à l'avis de la Vue d'ensemble (étape A5b3b) : la valeur de la fonction, ou son refus ;
  // par défaut « le RIB n'a jamais changé », qui ne dit rien. La réponse peut être retenue tant que le cas ne la libère pas.
  changementRib: { changement: null } as unknown,
  refusChangementRib: null as string | null,
  retenirChangementRib: false,
  libererChangementRib: [] as (() => void)[],
  // Les tables lues, dans l'ordre : un dossier qui n'a pas basculé ne lit pas ses ventes facturées (étape VF5f).
  lues: [] as string[],
}))

// Sous un exercice choisi (<AnneeProvider>), la Vue d'ensemble monte le crochet de Clôture (VUE-SEV-Q2 (A)), qui lit le compte.
vi.mock('../../context/AuthContext', async (original) => {
  const vrai = await original<typeof import('../../context/AuthContext')>()
  return { ...vrai, useAuth: () => ({ session: null, estChef: true, isSuperAdmin: false }) }
})

vi.mock('../../lib/supabase', async () => {
  // Chargé DANS la fabrique : `vi.mock` est remonté en tête du fichier, avant tout import du test.
  const { filtrer, predicatEq, predicatIn, predicatOr } = await import('../../test/filtresPostgrest')
  // Les tables dont le faux APPLIQUE les filtres : les natures du cabinet n'appartiennent à aucun dossier,
  // et une lecture qui ne demanderait que celles du dossier les perdrait toutes — avec elles le compte 28
  // de chaque dotation, qui paraîtrait alors à réécrire.
  // Et les factures émises et leurs transmissions (ligne 28.6) : la lecture ne demande que les validées du dossier.
  // Et les soldes reportés (O33-Q3) : ceux d'un autre dossier ne sont pas l'ouverture de celui-ci.
  const filtrees = new Set(['natures_immobilisation', 'factures_emises', 'transmissions_factures', 'soldes_reportes'])
  return {
    supabase: {
      rpc: async (nom: string, args: unknown) => {
        faux.rpcs.push({ nom, args })
        if (nom === 'dernier_changement_de_rib') {
          if (faux.retenirChangementRib) await new Promise<void>((r) => { faux.libererChangementRib.push(r) })
          return faux.refusChangementRib ? { data: null, error: { message: faux.refusChangementRib } } : { data: faux.changementRib, error: null }
        }
        if (nom !== 'etat_facture_electronique') return { data: null, error: { message: `fonction inattendue : ${nom}` } }
        if (faux.retenirEtatFE) await new Promise<void>((r) => { faux.libererEtatFE.push(r) })
        return faux.refusEtatFE ? { data: null, error: { message: faux.refusEtatFE } } : { data: faux.etatFE, error: null }
      },
      from: (table: string) => {
        faux.lues.push(table)
        const chaine: Record<string, unknown> = {}
        let debut = 0
        let fin = Number.MAX_SAFE_INTEGER
        const predicats: ReturnType<typeof predicatEq>[] = []
        // Le statut demandé décide de ce que rend la table `pieces` : c'est tout l'objet du test, les
        // deux piles devant être distinguables.
        let statut: string | null = null
        let valeurMaj: Record<string, unknown> | null = null
        // Les colonnes demandées des factures émises : seules elles reviennent (étape VF6e) — une lecture qui oublierait leur
        // montant tairait le symptôme d'une pièce déclarée à tort, sans erreur.
        let colonnes: string[] | null = null
        Object.assign(chaine, {
          select: (liste?: string) => {
            if (table === 'factures_emises' && liste && liste !== '*' && !liste.includes('(')) colonnes = liste.split(',').map((c) => c.trim())
            return chaine
          },
          update: (valeur: Record<string, unknown>) => { valeurMaj = valeur; return chaine },
          eq: (colonne: string, valeur: string) => {
            if (colonne === 'statut') statut = valeur
            // Les filtres d'une mise à jour s'appliquent toujours (audit du 28/11/2026) : ce sont eux qui retiennent la coche lue.
            if (filtrees.has(table) || valeurMaj) predicats.push(predicatEq(colonne, valeur))
            return chaine
          },
          is: () => chaine,
          not: () => chaine,
          // La lecture des ventes du crochet de Clôture (sous un exercice choisi) filtre par liste : sans `in`, elle levait, et la
          // tuile « Anomalies » d'un dossier tout lu disait ses préalables « lus en partie » (relecture adverse du 24/12/2026).
          in: (colonne: string, valeurs: readonly unknown[]) => { if (filtrees.has(table)) predicats.push(predicatIn(colonne, valeurs)); return chaine },
          or: (expression: string) => { if (filtrees.has(table)) predicats.push(predicatOr(expression)); return chaine },
          order: () => chaine,
          range: (d: number, f: number) => { debut = d; fin = f; return chaine },
          // Les informations du dossier, lues à l'unité : c'est d'elles que viennent les points à cocher.
          maybeSingle: () => {
            // La mise à jour d'une coche rend la ligne qu'elle a écrite — aucune quand la coche a changé depuis la lecture.
            if (valeurMaj && table === 'informations_dossier') {
              if (faux.refusMajInfos) return Promise.resolve({ data: null, error: { message: faux.refusMajInfos } })
              const maj = valeurMaj
              const visees = filtrer(faux.parTable.informations_dossier ?? [], predicats)
              faux.parTable.informations_dossier = faux.parTable.informations_dossier.map((l) => (visees.includes(l) ? { ...(l as object), ...maj } : l))
              return Promise.resolve({ data: visees[0] ? { id: (visees[0] as { id: string }).id } : null, error: null })
            }
            // Les informations du dossier et son début d'activité (l'onglet Cotisations, une ligne au plus par dossier) : lus à l'unité.
            return Promise.resolve({
              data: table === 'informations_dossier' || table === 'debuts_d_activite' ? (faux.parTable[table]?.[0] ?? null) : null,
              error: null,
            })
          },
          then: (suite: (r: { data: unknown[] | null; error: { message: string } | null; count: number }) => unknown) => {
            if (valeurMaj && table === 'informations_dossier') {
              // Refusée, la mise à jour n'applique rien : la relecture rend la coche d'avant.
              if (faux.refusMajInfos) return Promise.resolve({ data: null, error: { message: faux.refusMajInfos }, count: 0 }).then(suite)
              const maj = valeurMaj
              faux.parTable.informations_dossier = faux.parTable.informations_dossier.map((l) => ({ ...(l as object), ...maj }))
              return Promise.resolve({ data: null, error: null, count: 0 }).then(suite)
            }
            const cle = table === 'pieces' && statut ? `pieces:${statut}` : table
            if (faux.refusees.has(table)) {
              return Promise.resolve({ data: null, error: { message: 'permission denied' }, count: 0 }).then(suite)
            }
            const toutes = filtrer(faux.parTable[cle] ?? [], predicats)
            const demandees: string[] | null = colonnes
            const projetees = demandees === null ? toutes
              : toutes.map((l) => Object.fromEntries(demandees.map((c) => [c, (l as Record<string, unknown>)[c]])))
            return Promise.resolve({
              data: projetees.slice(debut, debut + (fin - debut + 1)),
              error: null,
              // `pieces:validee` ou `pieces:a_valider` : une seule des deux piles lue en partie.
              count: faux.tronquees.has(table) || faux.tronquees.has(cle) ? toutes.length + 5 : toutes.length,
            }).then(suite)
          },
        })
        return chaine
      },
    },
  }
})

// Deux lectures best-effort que le composant fait hors du client Supabase.
vi.mock('../../lib/controlesReleves', () => ({
  chargerControlesReleves: async () => {
    if (faux.relevesIllisibles) throw new Error('lecture des relevés refusée')
    return []
  },
}))
vi.mock('../../lib/doublonsTexte', () => ({
  chargerDoublonsDeTexte: async () => {
    if (faux.doublonsIllisibles) throw new Error('lecture des doublons refusée')
    return []
  },
}))
// La carte P10, « Espace client : ce qui a bougé » (étape B9b), a sa lecture à elle et son propre test
// (CarteEspaceClient.test.tsx) : doublée ici, ses lectures des tables de la vente ne se comptent pas dans celles de l'onglet.
vi.mock('./CarteEspaceClient', () => ({ default: () => <section aria-label="Espace client (doublée)" /> }))

// Le jeu d'essai est TYPÉ, et sans `as` : c'est le compilateur qui vérifie alors chaque champ
// contre `Piece`, donc contre la table — exhaustivement, à chaque build. Un `as Piece` ou un objet
// nu rendrait la vérification muette, et c'est ce qui avait laissé passer `devise: null` alors que
// la colonne est NOT NULL DEFAULT 'EUR' : chaque pièce du jeu d'essai comptait en « devise non
// convertie » (`piecesDeviseNonConvertie` teste `devise !== 'EUR'`, vrai pour null) sans qu'aucun
// test n'échoue. Un piège que le compilateur supprime vaut mieux qu'un piège gardé par un contrôle.
function piece(o: Partial<Piece> = {}): Piece {
  return {
    id: 'p1', dossier_id: 'dossier-de-test', uploaded_by: null, source: 'upload',
    storage_path: 'dossier-de-test/justificatif.pdf', nom_fichier: 'justificatif.pdf',
    storage_hash: 'a'.repeat(64), date_piece: null, tiers: null, montant_ht: null, montant_tva: null,
    montant_ttc: null, devise: 'EUR', montant_devise: null, taux_change: null,
    conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat',
    statut: 'a_valider', confiance: 'haute', superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, part_personnelle_centimes: null, vente_hors_des_factures: false,
    created_at: '2026-09-16T09:00:00Z', updated_at: '2026-09-16T09:00:00Z', ...o,
  }
}

// TYPÉ sans `as`, pour la même raison que `piece()` ci-dessus : c'est le compilateur qui confronte
// le jeu d'essai à la table.
function ligne(o: Partial<LigneBancaire> = {}): LigneBancaire {
  return {
    id: 'l1', dossier_id: 'dossier-de-test', compte_bancaire_id: COMPTE_BANCAIRE_D_ESSAI, date: '2026-03-10', libelle: 'PRLV SEPA FOURNISSEUR',
    montant: -120, statut: 'rapprochee', piece_id: 'p1', cotisation_id: null, categorie_id: null, taux_tva: null,
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null,
    prelevement_personnel: false, source_fichier: null, libelle_brut: null,
    created_at: '2026-03-10T00:00:00Z', encaissements_de_factures: false, ...o,
  }
}

// Typé sans `as`, comme les deux fabriques ci-dessus. Le défaut porte SON LIEN : `piece_id` nul
// n'est pas un état que la production produit, c'est celui que laisse une pièce supprimée.
function immobilisation(o: Partial<Immobilisation> = {}): Immobilisation {
  return {
    id: 'i1', dossier_id: 'dossier-de-test', piece_id: 'p1', nature_id: null,
    libelle: 'Ordinateur', valeur: 1200, date_acquisition: '2026-03-10', date_mise_en_service: null, duree_annees: 3,
    created_at: '2026-03-10T00:00:00Z', ...o,
  }
}

function poser(pieces: {
  validees?: unknown[]
  aValider?: unknown[]
  lignes?: unknown[]
  immos?: unknown[]
  clotures?: { annee: number }[]
  clotureRefusee?: boolean
  tronquees?: string[]
  ecritures?: unknown[]
  aNouveaux?: unknown[]
  // Les soldes reportés par la validation de chaque exercice (O33-Q3) : l'ouverture de l'exercice qui suit le dernier validé.
  soldes?: unknown[]
  refusees?: string[]
  categories?: unknown[]
  emprunts?: unknown[]
  ventilations?: unknown[]
  reglements?: unknown[]
  cotisations?: unknown[]
  natures?: unknown[]
  vehicules?: unknown[]
  lettrages?: unknown[]
  declarations?: DeclarationTva[]
  // Avec la source de leur vente (étape VF6a) et leur montant (étape VF6e) : la Checklist les lit avec elles.
  factures?: (FacturePourJumelle & { source_de_la_vente?: boolean; montant_ttc?: number })[]
  transmissions?: TransmissionLue[]
}) {
  faux.parTable = {
    // Le compte que portent les mouvements, présent dans le dossier comme en base.
    comptes_bancaires: [compteBancaireDEssai('dossier-de-test')],
    // Le début d'activité dit (l'onglet Cotisations) : un dossier dont le paramétrage est fait, sauf là où un cas le retire.
    debuts_d_activite: [{ date_debut: '2020-01-01' }],
    'pieces:validee': pieces.validees ?? [],
    'pieces:a_valider': pieces.aValider ?? [],
    pieces: [...(pieces.validees ?? []), ...(pieces.aValider ?? [])],
    cotisations_declarees: pieces.cotisations ?? [], lignes_bancaires: pieces.lignes ?? [], immobilisations: pieces.immos ?? [],
    natures_immobilisation: pieces.natures ?? [], categories: pieces.categories ?? [], ecritures_brouillon: pieces.ecritures ?? [],
    declarations_tva: pieces.declarations ?? [], documents_divers: [], informations_dossier: [],
    exercices_clotures: pieces.clotures ?? [], a_nouveaux: pieces.aNouveaux ?? [], soldes_reportes: pieces.soldes ?? [],
    emprunts: pieces.emprunts ?? [],
    ventilations_bancaires: pieces.ventilations ?? [], reglements_groupes: pieces.reglements ?? [],
    vehicules: pieces.vehicules ?? [], lettrages_manuels: pieces.lettrages ?? [],
    factures_emises: pieces.factures ?? [], transmissions_factures: pieces.transmissions ?? [],
  }
  faux.refusees = new Set([...(pieces.clotureRefusee ? ['exercices_clotures'] : []), ...(pieces.refusees ?? [])])
  faux.tronquees = new Set(pieces.tronquees ?? [])
  faux.refusMajInfos = null
  faux.relevesIllisibles = false
  faux.doublonsIllisibles = false
  faux.etatFE = ETAT_FICTIF
  faux.refusEtatFE = null
  faux.rpcs = []
  faux.retenirEtatFE = false
  faux.libererEtatFE = []
  faux.changementRib = { changement: null }
  faux.refusChangementRib = null
  faux.retenirChangementRib = false
  faux.libererChangementRib = []
  faux.lues = []
}

const TRESORERIE: ModeleComptable = { mode: 'tresorerie', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
const ENGAGEMENT: ModeleComptable = { mode: 'engagement', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }

// `valides` : les exercices validés que la page du dossier fournit à ses onglets (DossierDetail).
// `statutTva` : par défaut celui qu'implique `assujettiTva` — un dossier non assujetti des jeux d'essai est exonéré,
// pour que le point « statut à préciser » ne se mêle qu'aux tests écrits pour lui.
function monter(
  assujettiTva = false, modele: ModeleComptable = TRESORERIE, valides: readonly number[] = [], periodiciteTva: PeriodiciteTva = 'trimestrielle',
  statutTva: StatutTva | null = assujettiTva ? 'redevable' : 'exonere', onNavigate: (tab: DossierTab) => void = () => {},
  ventesParLesFactures = false,
) {
  return render(
    <AvecExercicesValides annees={valides}>
      <ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={null} codeNaf={null} ventesParLesFactures={ventesParLesFactures} dossierId="dossier-de-test" assujettiTva={assujettiTva} periodiciteTva={periodiciteTva} statutTva={statutTva} modele={modele} onNavigate={onNavigate} />
    </AvecExercicesValides>,
  )
}

const LIBELLE = /datées? après (son|leur) dépôt/

describe('ChecklistTab — une date impossible se voit AVANT la validation', () => {
  it('signale une pièce « à valider » datée après son dépôt', async () => {
    // Le cas réel, reconstruit : datée de 2028, déposée en 2026, sans tiers ni montant. Branché sur
    // les seules pièces validées, ce point reste à zéro et l'écran n'a rien à montrer.
    poser({ aValider: [piece({ id: 'futur', date_piece: '2028-09-27' })] })
    monter()

    const ligne = await screen.findByText(LIBELLE)
    expect(ligne.textContent).toMatch(/^1 /)

    // ET IL DIT COMMENT LA TROUVER. Le bouton ne suffit pas : la pièce est par définition dans un
    // exercice futur, donc écartée par le sélecteur d'exercice de l'en-tête, qui s'ouvre toujours
    // sur une année précise. Sans cette ligne, « Corrigez ces dates » menait vers une liste où la
    // pièce n'apparaît même pas. (Ce point s'annonçait « le seul » dans ce cas — il ne l'était que
    // parmi les pièces DATÉES, voir le bloc suivant.)
    expect(screen.getByText(/toutes les années/)).toBeDefined()
  })

  it('signale aussi une pièce VALIDÉE datée après son dépôt', async () => {
    // L'autre moitié : élargir aux deux piles ne doit pas faire perdre celle qui marchait déjà.
    poser({ validees: [piece({ id: 'futur', statut: 'validee', date_piece: '2028-09-27' })] })
    monter()

    const ligne = await screen.findByText(LIBELLE)
    expect(ligne.textContent).toMatch(/^1 /)
  })

  it('se tait quand toutes les dates sont antérieures au dépôt', async () => {
    poser({
      validees: [piece({ id: 'ok1', statut: 'validee', date_piece: '2026-03-10' })],
      aValider: [piece({ id: 'ok2', date_piece: '2026-01-05' })],
    })
    monter()

    // Le point d'ancrage est un AUTRE point de la même liste, que ce jeu de données déclenche
    // forcément (la pièce validée n'a pas de catégorie) : il prouve que le rendu a eu lieu et que la
    // liste est peuplée. Sans lui, un écran encore en chargement rendrait ce test vert pour une
    // raison fausse — c'est le piège d'un test qui vérifie une ABSENCE.
    await screen.findByText(/sans catégorie/)
    expect(screen.queryByText(LIBELLE)).toBeNull()
  })
})

describe('ChecklistTab — une pièce SANS date n’est sous aucun exercice, et le point le dit', () => {
  // LE CAS QUE LA RÈGLE AVAIT MANQUÉ. `PiecesTab` écarte toute pièce dont `date_piece` est nul dès
  // qu'un exercice précis est choisi — et il l'est toujours, `calculerAnneeParDefaut` ne rendant
  // « toutes » que sur un dossier vide. C'est PIRE que la date impossible traitée au-dessus :
  // celle-là se retrouve en changeant d'année, celle-ci ne se retrouve sous AUCUNE année.
  //
  // Aucun test de `src/lib` ne peut voir ça : `detailPiecesSansDate` est juste, c'est son CÂBLAGE
  // point par point qui décide — exactement le piège qui s'est déjà refermé deux fois sur cet écran.
  const SANS_CATEGORIE = /sans catégorie/

  it('accroche le détail au point « sans catégorie » quand la pièce comptée n’a pas de date', async () => {
    poser({ validees: [piece({ id: 'orpheline', statut: 'validee', date_piece: null })] })
    monter()

    await screen.findByText(SANS_CATEGORIE)
    expect(screen.getByText(/Elle est sans date/)).toBeDefined()
    // Les deux sorties, nommées : sans elles le détail dit qu'un problème existe sans dire quoi faire.
    expect(screen.getByText(/toutes les années/)).toBeDefined()
    expect(screen.getByText(/Sans date/)).toBeDefined()
  })

  it('ne l’accroche PAS quand la pièce comptée porte une date — sinon il ne prouverait rien', async () => {
    // Le garde symétrique. Un détail affiché en permanence satisferait le test ci-dessus tout en
    // cessant d'être lu, et emporterait ses voisins dans son discrédit.
    poser({ validees: [piece({ id: 'datee', statut: 'validee', date_piece: '2026-03-10' })] })
    monter()

    await screen.findByText(SANS_CATEGORIE)
    expect(screen.queryAllByText(/sans date/i)).toHaveLength(0)
  })

  it('l’accroche aussi au point « confiance basse », qui porte sur l’autre pile', async () => {
    // Un seul point câblé ne prouve pas le câblage : c'est en s'arrêtant à mi-chemin que les deux
    // badges manquants de `date-impossible` et `devise-non-convertie` avaient survécu.
    poser({ aValider: [piece({ id: 'floue', confiance: 'basse', date_piece: null })] })
    monter()

    await screen.findByText(/faible confiance d'extraction/)
    expect(screen.getByText(/Elle est sans date/)).toBeDefined()
  })
})

// LE POINT « FACTURES / PIÈCES » NE COMPTE PAS CE QUE LE CLIENT CROIT AVOIR ENVOYÉ.
//
// Il filtre sur `date_piece` (la date du DOCUMENT) ; `ClientHome` et `ClientUpload` comptent les
// DÉPÔTS. Mesuré sur le dossier vivant : 43 pièces déposées en 2026, UNE SEULE datée de 2026 — le
// dépôt suit la date de pièce de 549 jours en médiane. Les deux questions sont légitimes, elles ne
// doivent simplement plus se dire dans les mêmes mots ; et le commentaire du composant affirmait
// « toutes les pièces REÇUES cette année », soit exactement l'autre.
describe('ChecklistTab — le point « factures » dit ce qu’il compte', () => {
  // Le jour est FIXÉ (24/12/2026) : en janvier, les pièces de l'année qui commence ne se réclament pas encore (JANV-Q5), et le point
  // ne se disait plus — ces cas échouaient chaque mois de janvier.
  const ANNEE = 2026
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-06-15T10:00:00Z'))
  })
  afterEach(() => { vi.useRealTimers() })

  it('annonce des pièces DATÉES de l’année, jamais « déposées »', async () => {
    poser({ validees: [piece({ id: 'a', statut: 'validee', date_piece: `${ANNEE}-03-04` })] })
    monter()
    expect(await screen.findByText(/1 pièces? datées? de cet exercice/)).toBeTruthy()
  })

  it('NE DIT PLUS « aucune pièce déposée » quand le client a envoyé des pièces sans date', async () => {
    // Le cas qui envoie le cabinet relancer un client qui a déjà envoyé : l'écran du client compte
    // ces dépôts, celui du cabinet les ignorait en silence.
    poser({ aValider: [piece({ id: 'b', statut: 'a_valider', date_piece: null })] })
    monter()
    expect(await screen.findByText(/1 pièces? sans date, rattachées? à aucun exercice/)).toBeTruthy()
    expect(screen.queryAllByText(/Aucune pièce déposée/)).toHaveLength(0)
  })

  it('NE COMPTE PAS une pièce d’un autre exercice', async () => {
    // Sans ce cas, retirer le filtre d'année laissait les trois tests précédents VERTS : ils ne
    // posaient que des pièces de l'année en cours, donc l'assiette n'était gardée par rien. Une
    // mutation qui ne mord pas accuse d'abord le jeu d'essai.
    poser({
      validees: [
        piece({ id: 'ici', statut: 'validee', date_piece: `${ANNEE}-02-02` }),
        piece({ id: 'ailleurs', statut: 'validee', date_piece: `${ANNEE - 3}-02-02` }),
      ],
    })
    monter()
    expect(await screen.findByText(/1 pièces? datées? de cet exercice/)).toBeTruthy()
    expect(screen.queryAllByText(/2 pièces? datées?/)).toHaveLength(0)
  })

  it('SE TAIT sur les pièces sans date quand il n’y en a aucune', async () => {
    // Garde symétrique : sans lui, « l'écran le signale » serait satisfait par un écran qui le
    // signale TOUJOURS — et une mise en garde permanente cesse d'être lue.
    poser({ validees: [piece({ id: 'c', statut: 'validee', date_piece: `${ANNEE}-05-05` })] })
    monter()
    await screen.findByText(/1 pièces? datées? de cet exercice/)
    expect(screen.queryAllByText(/sans date, rattachée/)).toHaveLength(0)
  })
})

describe('ChecklistTab — le 1er janvier, l’exercice révolu reste réclamé jusqu’à sa clôture', () => {
  // AUCUN TEST DE `src/lib` NE PEUT VOIR CECI : `exercicesAReclamer` est juste et couvert par ses
  // propres mutations. Ce qui se joue ici est le CÂBLAGE — que l'écran lise vraiment
  // `exercices_clotures` et en tienne compte, là où il ne connaissait qu'une seule année.
  //
  // L'HORLOGE EST FIXÉE, et c'est ce qui décide de ce que ce test garde : lu sur l'heure courante,
  // il dirait autre chose chaque jour, et serait vert par hasard onze mois sur douze — le défaut
  // d'origine ne se voit qu'au passage d'une année (même raison que le test des ratios bancaires).
  const PREMIER_JANVIER = new Date('2027-01-05T09:00:00Z')

  // SEUL `Date` est feint : geler les minuteurs figerait aussi ceux dont `findByText` dépend pour
  // attendre le rendu, et chaque test partirait en expiration — une panne qui ne ressemble pas au
  // défaut gardé.
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(PREMIER_JANVIER) })
  afterEach(() => { vi.useRealTimers() })

  it('RÉCLAME L’EXERCICE RÉVOLU alors qu’aucun mois de la nouvelle année n’est écoulé', async () => {
    // Le défaut : au 1er janvier, `moisEcoules` vaut 0 et l'écran ne regardait que l'année en cours.
    // Il n'avait donc plus rien à réclamer — ni pour 2027 (aucun mois révolu), ni pour 2026 (qu'il ne
    // regardait pas) — au moment précis où le cabinet court après les pièces qu'il clôture.
    poser({ validees: [piece({ id: 'v1', statut: 'validee', date_piece: '2026-03-10' })] })
    monter()

    expect(await screen.findByText('Relevés bancaires 2026')).toBeTruthy()
    expect(screen.getByText('Relevés bancaires 2027')).toBeTruthy()
    // Douze mois dus sur l'exercice révolu, aucune ligne bancaire posée.
    expect(screen.getByText(/Mois manquants : janvier, février, mars/)).toBeTruthy()
  })

  // L'ANNÉE QUE LA VUE D'ENSEMBLE RÉCLAME EST CELLE DU JOUR DE PARIS (12/12/2026, `anneeEtMoisEcoules`), comme l'exercice
  // que la base tient pour en cours : lue sur l'appareil, Auckland réclamait 2027 dès le 31 décembre à 13 h de Paris, et
  // New York ne la réclamait pas encore le 1er janvier passé à Paris. Deux instants autour de minuit, sous deux fuseaux.
  it('le 31 décembre à 13 h à Paris, ne réclame pas encore 2027, quel que soit le fuseau de l’appareil', async () => {
    vi.setSystemTime(new Date('2026-12-31T12:00:00Z'))
    poser({ validees: [piece({ id: 'v1', statut: 'validee', date_piece: '2026-03-10' })] })
    monter()
    expect(await screen.findByText('Relevés bancaires 2026')).toBeTruthy()
    expect(screen.queryAllByText('Relevés bancaires 2027')).toHaveLength(0)
  })

  it('le 1er janvier à 0 h 30 à Paris, réclame déjà 2027, quel que soit le fuseau de l’appareil', async () => {
    vi.setSystemTime(new Date('2026-12-31T23:30:00Z'))
    poser({ validees: [piece({ id: 'v1', statut: 'validee', date_piece: '2026-03-10' })] })
    monter()
    expect(await screen.findByText('Relevés bancaires 2027')).toBeTruthy()
    expect(screen.getByText('Relevés bancaires 2026')).toBeTruthy()
  })

  // JANV-Q5 : jusqu'au 31 janvier inclus (jour de Paris), ni les appels ni les pièces de l'année qui commence ne se réclament — la
  // règle du client (`piecesEtAppelsReclames`) ; l'exercice révolu, toujours réclamé, garde les siens.
  it('LE 5 ET LE 31 JANVIER : ni « Appels de cotisation 2027 » ni « Factures / pièces 2027 », 2026 réclamé', async () => {
    for (const instant of [PREMIER_JANVIER, new Date('2027-01-31T21:00:00Z')]) {
      vi.setSystemTime(instant)
      poser({ validees: [] })
      const { unmount } = monter()
      expect(await screen.findByText('Factures / pièces 2026')).toBeTruthy()
      expect(screen.getByText('Appels de cotisation 2026')).toBeTruthy()
      expect(screen.getByText('Relevés bancaires 2027')).toBeTruthy()
      expect(screen.queryAllByText('Factures / pièces 2027')).toHaveLength(0)
      expect(screen.queryAllByText('Appels de cotisation 2027')).toHaveLength(0)
      unmount()
    }
  })

  // Le banc de la démonstration du 03/12/2026 : en janvier, « Factures / pièces 2027 — Aucune pièce datée de cet exercice »
  // s'allumait en rouge. Depuis JANV-Q5, le point n'apparaît qu'au 1er février : une attention tant que moins de deux mois sont
  // écoulés ; l'exercice révolu, toujours réclamé, garde son rouge.
  it('UN EXERCICE QUI COMMENCE, LE 1ER FÉVRIER : l’absence de pièce datée en attention, l’exercice révolu en rouge', async () => {
    vi.setSystemTime(new Date('2027-01-31T23:30:00Z'))
    poser({ validees: [] })
    monter()
    const pastille = (libelle: string) =>
      screen.getByText(libelle).closest('.check-ligne')!.querySelector('.check-dot')!
    expect(await screen.findByText('Factures / pièces 2027')).toBeTruthy()
    expect(screen.getByText('Appels de cotisation 2027')).toBeTruthy()
    expect(pastille('Factures / pièces 2027').className).toMatch(/check-attention/)
    expect(pastille('Factures / pièces 2027').className).not.toMatch(/check-manque/)
    expect(pastille('Factures / pièces 2027').getAttribute('aria-label')).toBe('Pas encore reçu')
    expect(pastille('Factures / pièces 2026').className).toMatch(/check-manque/)
    expect(pastille('Factures / pièces 2026').getAttribute('aria-label')).toBe('Manquant')
  })

  it('CESSE de le réclamer une fois la clôture cochée', async () => {
    poser({
      validees: [piece({ id: 'v1', statut: 'validee', date_piece: '2026-03-10' })],
      clotures: [{ annee: 2026 }],
    })
    monter()

    // Garde SYMÉTRIQUE : sans cette seconde attente, « 2026 a disparu » serait satisfait par un
    // écran qui n'affiche plus rien du tout.
    expect(await screen.findByText('Relevés bancaires 2027')).toBeTruthy()
    expect(screen.queryAllByText('Relevés bancaires 2026')).toHaveLength(0)
  })

  // RELECTURE ADVERSE DU 19/12/2026 : depuis JANV-Q5, le 5 janvier, l'exercice révolu clos, il ne reste à la Vue d'ensemble que
  // « Relevés bancaires 2027 — Aucun mois encore révolu », compté « reçu » en vert : l'anneau disait « 1 sur 1 reçus » quand l'accueil
  // du client dit « Rien à envoyer encore pour 2027 » sous une pastille neutre (JANV-Q6). Rien d'attendu ne se compte pas.
  it('LE 5 JANVIER, L’EXERCICE RÉVOLU CLOS : le relevé de 2027 ni « reçu » ni compté dans l’anneau', async () => {
    poser({ validees: [], clotures: [{ annee: 2026 }] })
    monter()
    expect(await screen.findByText('Relevés bancaires 2027')).toBeTruthy()
    const pastille = screen.getByText('Relevés bancaires 2027').closest('.check-ligne')!.querySelector('.check-dot')!
    expect(pastille.getAttribute('aria-label')).toBe('Rien à réclamer')
    // L'anneau ne compte que ce qui s'attend (ici les informations complémentaires, à recevoir) : « 1 sur 2 » avant la correction.
    expect(screen.getByRole('img', { name: /sur \d+ reçus$/ }).getAttribute('aria-label')).toBe('0 sur 1 reçus')
  })

  it('NE RÉCLAME PAS un exercice révolu qui n’a rien à envoyer', async () => {
    // Un point satisfait d'un exercice révolu n'apprend rien : sans ce filtre, un dossier à jour
    // afficherait six points pour dire qu'il ne reste rien, et une liste qui ne dit jamais rien
    // cesse d'être lue. L'exercice EN COURS, lui, garde ses points — ils disent où on en est.
    poser({ validees: [piece({ id: 'v1', statut: 'validee', date_piece: '2026-03-10' })] })
    faux.parTable.lignes_bancaires = Array.from({ length: 12 }, (_, i) => ({
      id: `l${i}`, date: `2026-${String(i + 1).padStart(2, '0')}-15`,
    }))
    faux.parTable.cotisations_declarees = [{ id: 'c1', echeance: '2026-05-05' }]
    monter()

    expect(await screen.findByText('Relevés bancaires 2027')).toBeTruthy()
    expect(screen.queryAllByText('Relevés bancaires 2026')).toHaveLength(0)
    expect(screen.queryAllByText('Appels de cotisation 2026')).toHaveLength(0)
    expect(screen.queryAllByText('Factures / pièces 2026')).toHaveLength(0)
  })

  it('UNE LISTE DE CLÔTURES ILLISIBLE RÉCLAME, ET LE DIT', async () => {
    // L'échec tombe du côté qui demande un document de trop, jamais du côté qui se tait : une
    // lecture refusée qui ferait cesser la réclamation serait indiscernable d'un dossier à jour,
    // c'est-à-dire la bonne nouvelle fabriquée que tout ce module existe pour empêcher.
    poser({
      validees: [piece({ id: 'v1', statut: 'validee', date_piece: '2026-03-10' })],
      clotureRefusee: true,
    })
    monter()

    expect(await screen.findByText('Relevés bancaires 2026')).toBeTruthy()
    // Et il ne l'avale pas : sans la phrase, ces points-là sont incompréhensibles pour un cabinet
    // qui vient justement de cocher la clôture.
    expect(screen.getByText(/Impossible de vérifier si l'exercice 2026 est clôturé/)).toBeTruthy()
  })

  it('SE TAIT sur les clôtures quand la lecture a réussi', async () => {
    // Garde symétrique de la précédente : une mise en garde permanente cesse d'être lue, puis
    // emporte ses voisines dans son discrédit.
    poser({ validees: [piece({ id: 'v1', statut: 'validee', date_piece: '2026-03-10' })] })
    monter()

    await screen.findByText('Relevés bancaires 2026')
    expect(screen.queryAllByText(/Impossible de vérifier si l'exercice/)).toHaveLength(0)
  })

  // NEUF3-Q3 (A) : LA PREMIÈRE ANNÉE TENUE (lib/premiereAnneeTenue.ts). Un dossier ouvert en 2027 que le cabinet tient depuis 2027 n'a
  // jamais eu de 2026 à clôturer : l'exercice révolu ne se réclame plus — ni ses points, ni la phrase sur sa clôture —, et l'exercice
  // en cours se réclame toujours. Le câblage seul se joue ici : la règle a ses tests dans src/lib. Le paramètre est obligatoire.
  function monterTenuDepuis(premiereAnneeTenue: number | null) {
    return render(
      <AvecExercicesValides>
        <ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={premiereAnneeTenue} codeNaf={null} ventesParLesFactures={false} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" statutTva="exonere" modele={TRESORERIE} onNavigate={() => {}} />
      </AvecExercicesValides>,
    )
  }

  it('TENU DEPUIS L’ANNÉE EN COURS : l’exercice révolu n’est plus réclamé, l’exercice en cours l’est toujours', async () => {
    poser({ validees: [piece({ id: 'v1', statut: 'validee', date_piece: '2026-03-10' })] })
    monterTenuDepuis(2027)

    // Garde SYMÉTRIQUE : sans cette attente, « 2026 a disparu » serait satisfait par un écran qui n'affiche plus rien.
    expect(await screen.findByText('Relevés bancaires 2027')).toBeTruthy()
    expect(screen.queryAllByText('Relevés bancaires 2026')).toHaveLength(0)
    expect(screen.queryAllByText('Appels de cotisation 2026')).toHaveLength(0)
    expect(screen.queryAllByText('Factures / pièces 2026')).toHaveLength(0)
  })

  // CABNEUF-Q5 : un dossier créé en décembre 2026 pour une tenue qui commence en 2027 ne se voit rien réclamer de 2026.
  it('TENU DEPUIS L’AN PROCHAIN, LE 19/12/2026 : rien de 2026 ne se réclame, ni relevé, ni appel, ni pièce', async () => {
    vi.setSystemTime(new Date('2026-12-19T10:00:00Z'))
    poser({ validees: [] })
    monterTenuDepuis(2027)
    expect(await screen.findByText('Tenue à partir de 2027 : rien à réclamer avant')).toBeTruthy()
    expect(screen.getByText('Relevés bancaires 2026')).toBeTruthy()
    expect(screen.getByText('tenue à partir de 2027')).toBeTruthy()
    expect(screen.queryAllByText('Relevés bancaires 2025')).toHaveLength(0)
    expect(screen.queryAllByText('Appels de cotisation 2026')).toHaveLength(0)
    expect(screen.queryAllByText('Factures / pièces 2026')).toHaveLength(0)
    expect(screen.queryAllByText(/Mois manquants/)).toHaveLength(0)
    // Jamais « reçu » d'une année non tenue : la pastille neutre, hors de l'anneau.
    expect(screen.getByLabelText('Rien à réclamer')).toBeTruthy()
    expect(screen.queryAllByRole('img', { name: /^[1-9]\d* sur \d+ reçus$/ })).toHaveLength(0)
  })

  it('NON DITE, OU TENU DEPUIS L’EXERCICE RÉVOLU : il se réclame comme hier', async () => {
    poser({ validees: [piece({ id: 'v1', statut: 'validee', date_piece: '2026-03-10' })] })
    monterTenuDepuis(null)
    expect(await screen.findByText('Relevés bancaires 2026')).toBeTruthy()
    cleanup()

    monterTenuDepuis(2026)
    expect(await screen.findByText('Relevés bancaires 2026')).toBeTruthy()
    expect(screen.getByText('Relevés bancaires 2027')).toBeTruthy()
  })

  it('UNE LISTE DE CLÔTURES ILLISIBLE ne se plaint pas d’un exercice qu’on ne réclame pas, et se plaint de celui qu’on réclame', async () => {
    poser({
      validees: [piece({ id: 'v1', statut: 'validee', date_piece: '2026-03-10' })],
      clotureRefusee: true,
    })
    monterTenuDepuis(2027)
    expect(await screen.findByText('Relevés bancaires 2027')).toBeTruthy()
    expect(screen.queryAllByText(/Impossible de vérifier si l'exercice/)).toHaveLength(0)
    cleanup()

    // Tenu depuis 2026, l'exercice 2026 se réclame : l'échec tombe du côté qui demande un document de trop, et le dit.
    monterTenuDepuis(2026)
    expect(await screen.findByText('Relevés bancaires 2026')).toBeTruthy()
    expect(screen.getByText(/Impossible de vérifier si l'exercice 2026 est clôturé/)).toBeTruthy()
  })

  it('UNE LECTURE TRONQUÉE DES CATÉGORIES ALLUME LE BANDEAU', async () => {
    // `categoriesSansCompte` et `categoriesSansPoste` partent des CATÉGORIES, `ecrituresSansObjet`
    // des immobilisations, le contrôle de TVA des déclarations : tronquée, aucune de ces listes ne
    // raccourcit un affichage — elle fait TAIRE un point de cette liste, et se taire est exactement
    // ce que cet écran fait quand tout va bien. Le drapeau `lectureIncomplete` ne couvrait que
    // quatre des neuf lectures, dont aucune de celles-là.
    poser({
      validees: [piece({ id: 'v1', statut: 'validee', date_piece: '2026-03-10' })],
      tronquees: ['categories'],
    })
    monter()

    expect(await screen.findByText(/n'ont pas pu être lues en entier/)).toBeTruthy()
  })

  it('SE TAIT quand toutes ses lectures sont complètes', async () => {
    // Garde symétrique : sans elle, « l'écran signale une lecture partielle » serait satisfait par
    // un écran qui l'annonce TOUJOURS — et une mise en garde permanente cesse d'être lue.
    poser({ validees: [piece({ id: 'v1', statut: 'validee', date_piece: '2026-03-10' })] })
    monter()

    await screen.findByText('Relevés bancaires 2026')
    expect(screen.queryAllByText(/n'ont pas pu être lues en entier/)).toHaveLength(0)
  })
})

// LE POINT QUI MANQUAIT À CET ÉCRAN — et le pire silence possible pour lui. La Checklist comptait
// les mouvements `non_rapprochee` et rien d'autre : un mouvement que le dossier DIT rapproché et qui
// ne désigne plus rien lui était donc invisible, sur l'écran dont le métier est de dire ce qui
// manque. Les deux clés du côté banque sont en `ON DELETE SET NULL` : supprimer la pièce ou
// l'échéance de cotisation défait le lien sans un mot et laisse `statut` à `'rapprochee'`.
//
// Une échéance retirée depuis l'onglet Cotisations passe par la base, qui remet son mouvement à traiter
// (`supprimer_echeance_cotisation`, 01/10/2026) ; supprimée autrement, le lien tombe sans un mot, et ce
// point est le seul à partir du MOUVEMENT — la piste d'audit et les contrôles d'Écritures partent de
// l'écriture ou de la pièce.
describe('ChecklistTab — un mouvement rapproché qui ne désigne plus rien', () => {
  const POINT = /rapprochés? sans justificatif/

  it('le compte', async () => {
    poser({ lignes: [ligne({ id: 'orphelin', piece_id: null, cotisation_id: null })] })
    monter()

    const trouve = await screen.findByText(POINT)
    expect(trouve.textContent).toMatch(/^1 /)
  })

  // GARDE SYMÉTRIQUE : sans elle, « la Checklist compte les orphelins » serait satisfait par un
  // point qui compte TOUS les mouvements rapprochés — et un point qui crie sur un dossier en ordre
  // finit par ne plus être lu, en emportant ses voisins.
  it('se tait sur un rapprochement qui désigne bien une pièce, et sur un mouvement à traiter', async () => {
    poser({
      lignes: [
        ligne({ id: 'sur-piece', piece_id: 'p1' }),
        ligne({ id: 'sur-cotisation', piece_id: null, cotisation_id: 'c1' }),
        // Celui-ci a son propre point, « ligne(s) bancaire(s) non rapprochée(s) » : le compter ici
        // aussi ferait dire deux fois la même chose, sous deux gravités différentes.
        ligne({ id: 'a-traiter', statut: 'non_rapprochee', piece_id: null, cotisation_id: null }),
      ],
    })
    monter()

    // Ancré sur un point que ce jeu d'essai déclenche forcément : vérifier une ABSENCE sur un écran
    // encore en chargement rendrait le test vert pour une raison fausse.
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(POINT)).toHaveLength(0)
  })
})

// LA TROISIÈME CLÉ EN `ON DELETE SET NULL` DE `pieces`, vue depuis l'écran qui prétend dire ce qui
// manque. La dotation d'une immobilisation détachée part en case CH d'une 2035 signée, et la piste
// d'audit ne couvre pas les immobilisations : sans ce point, plus rien ne pourrait la nommer.
describe('ChecklistTab — une immobilisation dont le justificatif a été supprimé', () => {
  const POINT = /justificatif a été supprimé/

  it('le compte', async () => {
    poser({ immos: [immobilisation({ id: 'detachee', piece_id: null })] })
    monter()

    const trouve = await screen.findByText(POINT)
    expect(trouve.textContent).toMatch(/^1 /)
  })

  // GARDE SYMÉTRIQUE : sans elle, « la Checklist compte les détachées » serait satisfait par un
  // point qui compte TOUTES les immobilisations du registre.
  it('se tait sur une immobilisation qui désigne bien sa pièce', async () => {
    poser({
      immos: [immobilisation({ piece_id: 'p1' })],
      lignes: [ligne({ statut: 'non_rapprochee', piece_id: null, cotisation_id: null })],
    })
    monter()

    // Ancré sur un point que ce jeu d'essai déclenche forcément : une ABSENCE vérifiée sur un écran
    // encore en chargement serait verte pour une raison fausse.
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(POINT)).toHaveLength(0)
  })
})

// LES DOTATIONS AUX AMORTISSEMENTS QUI MANQUENT AU BROUILLON (ligne 26.6, étape b). La 2035 compte la
// dotation depuis le registre, le FEC ne la porte que si elle est écrite : sans ce point, les deux livrables
// diffèrent de la case CH sans que rien le dise. `dotationsEnDefaut` est testée à part
// (amortissements.test.ts) ; ici c'est le CÂBLAGE — que l'écran passe le registre, les natures, le brouillon
// et l'ouverture, et ne réclame pas l'exercice en cours.
describe('ChecklistTab — les dotations aux amortissements', () => {
  const POINT = /dotations? aux amortissements à écrire/
  const NATURE: NatureImmobilisation = {
    id: 'n1', dossier_id: null, libelle: 'Matériel informatique', duree_annees_defaut: 3, ordre: 1, compte_immobilisation: '218300',
  }
  // Acquis le 1er juillet 2025 : 1 200 € en 2025, 2 400 € en 2026.
  const BIEN = immobilisation({ id: 'b1', nature_id: 'n1', valeur: 12000, duree_annees: 5, date_acquisition: '2025-07-01' })
  function dotation(annee: number, montant: number): EcritureBrouillon[] {
    const base = {
      dossier_id: 'dossier-de-test', piece_id: null, ligne_bancaire_id: null, date: `${annee}-12-31`,
      libelle: `Dotation ${annee} — Ordinateur`, montant, statut: 'proposee' as const, immobilisation_id: 'b1', vehicule_id: null, declaration_tva_id: null, cotisation_id: null, ...NON_VALIDEE,
      created_at: '2026-01-02T09:00:00Z',
    }
    return [
      { encaissement_id: null, facture_id: null, ...base, id: `d${annee}a`, compte: '681100', sens: 'debit' },
      { encaissement_id: null, facture_id: null, ...base, id: `d${annee}b`, compte: '281830', sens: 'credit' },
    ]
  }
  // Une ligne non rapprochée : un point que ce jeu d'essai déclenche forcément, pour qu'une ABSENCE ne soit
  // pas vérifiée sur un écran encore en chargement.
  const ANCRE = ligne({ statut: 'non_rapprochee', piece_id: null, cotisation_id: null })
  const OUVERTURE: ANouveau = {
    id: 'an1', dossier_id: 'dossier-de-test', date: '2026-01-01', compte: '512000', compte_origine: '512000',
    libelle: 'Banque', sens: 'debit', montant: 1000, source_nom: 'balance.csv', source_empreinte: 'e', ...A_NOUVEAU_NON_VALIDE,
    created_at: '2026-01-05T09:00:00Z',
  }

  // L'HORLOGE EST FIXÉE : c'est l'exercice en cours qui décide de ce qui est réclamé. Seul `Date` est feint.
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-10-01T10:00:00')) })
  afterEach(() => { vi.useRealTimers() })

  it('réclame la dotation d’un exercice fini qui n’est pas écrite', async () => {
    poser({ immos: [BIEN], natures: [NATURE] })
    monter()

    const trouve = await screen.findByText(POINT)
    expect(trouve.textContent).toMatch(/^1 /)
    screen.getByText('Exercice : 2025.')
  })

  it('réclame une dotation écrite qui ne suit plus le registre, même de l’exercice en cours', async () => {
    poser({ immos: [BIEN], natures: [NATURE], ecritures: [...dotation(2025, 1200), ...dotation(2026, 2000)] })
    monter()

    const trouve = await screen.findByText(POINT)
    expect(trouve.textContent).toMatch(/^1 /)
    screen.getByText('Exercice : 2026.')
  })

  // GARDE SYMÉTRIQUE : sans elle, « la Checklist réclame les dotations » serait satisfait par un point qui
  // réclamerait aussi l'exercice en cours, c'est-à-dire en permanence.
  it('ne réclame pas l’exercice en cours, ni une dotation écrite', async () => {
    poser({ immos: [BIEN], natures: [NATURE], ecritures: dotation(2025, 1200), lignes: [ANCRE] })
    monter()

    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(POINT)).toHaveLength(0)
  })

  it('ne réclame pas un exercice repris dans les à-nouveaux', async () => {
    poser({ immos: [BIEN], natures: [NATURE], aNouveaux: [OUVERTURE], lignes: [ANCRE] })
    monter()

    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(POINT)).toHaveLength(0)
  })

  it('se tait quand l’ouverture est lue à moitié, plutôt que de réclamer un exercice repris', async () => {
    poser({ immos: [BIEN], natures: [NATURE], aNouveaux: [OUVERTURE], tronquees: ['a_nouveaux'], lignes: [ANCRE] })
    monter()

    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(POINT)).toHaveLength(0)
  })

  // LIGNE 26.6 (d) : la dotation d'un exercice validé ne se réclame plus — la base refuse d'y écrire, et le point
  // resterait en erreur pour toujours, sans geste pour le lever. Le garde symétrique est dans le même test : celle de
  // l'exercice d'après, qui ne suit plus le registre, se réclame toujours.
  it('ne réclame plus la dotation d’un exercice validé, et réclame toujours celle d’après', async () => {
    poser({ immos: [BIEN], natures: [NATURE], ecritures: dotation(2026, 2000) })
    monter(false, TRESORERIE, [2025])

    const trouve = await screen.findByText(POINT)
    expect(trouve.textContent).toMatch(/^1 /)
    screen.getByText('Exercice : 2026.')
  })
})

// LE FORFAIT KILOMÉTRIQUE (lib/forfaitKilometrique.ts) : la 2035 le compte en case BJ depuis le cadre 7, le FEC
// depuis le brouillon. Celui d'un exercice fini qui n'est pas écrit, ou qui ne suit plus le cadre 7, est réclamé.
describe('ChecklistTab — les forfaits kilométriques', () => {
  const POINT = /forfaits? kilométriques? à écrire/
  // 12 000 km d'une 6 CV thermique : 5 945 € en 2025.
  const vehicule = (o: Partial<VehiculeDossier> = {}): VehiculeDossier => ({
    id: 'v1', dossier_id: 'dossier-de-test', annee: 2025, modele: 'Peugeot 308', type: 'voiture', puissance_fiscale: 6,
    bareme: 'bnc', motorisation: 'thermique', carburant: 'diesel', km_professionnel: 12_000, inscrit_immobilisations: false,
    amortissements_a_reintegrer: null, created_at: '2025-01-05T10:00:00Z', updated_at: '2025-01-05T10:00:00Z', ...o,
  })
  function forfait(annee: number, montant: number, compte = '108000'): EcritureBrouillon[] {
    const base = {
      dossier_id: 'dossier-de-test', piece_id: null, ligne_bancaire_id: null, immobilisation_id: null, vehicule_id: 'v1', declaration_tva_id: null, cotisation_id: null, ...NON_VALIDEE,
      date: `${annee}-12-31`, libelle: `Indemnités kilométriques ${annee}`, montant, statut: 'proposee' as const,
      created_at: '2026-01-02T09:00:00Z',
    }
    return [
      { encaissement_id: null, facture_id: null, ...base, id: `ik${annee}a`, compte: '625110', sens: 'debit' },
      { encaissement_id: null, facture_id: null, ...base, id: `ik${annee}b`, compte, sens: 'credit' },
    ]
  }
  const ANCRE = ligne({ statut: 'non_rapprochee', piece_id: null, cotisation_id: null })
  const OUVERTURE: ANouveau = {
    id: 'an1', dossier_id: 'dossier-de-test', date: '2026-01-01', compte: '512000', compte_origine: '512000',
    libelle: 'Banque', sens: 'debit', montant: 1000, source_nom: 'balance.csv', source_empreinte: 'e', ...A_NOUVEAU_NON_VALIDE,
    created_at: '2026-01-05T09:00:00Z',
  }

  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-10-01T10:00:00')) })
  afterEach(() => { vi.useRealTimers() })

  it('réclame le forfait d’un exercice fini qui n’est pas écrit', async () => {
    poser({ vehicules: [vehicule()] })
    monter()

    const trouve = await screen.findByText(POINT)
    expect(trouve.textContent).toMatch(/^1 /)
    screen.getByText('Exercice : 2025.')
  })

  it('mène à l’onglet Informations, où vit la carte qui écrit les forfaits', async () => {
    const onNavigate = vi.fn()
    poser({ vehicules: [vehicule()] })
    render(<AvecExercicesValides><ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={null} codeNaf={null} ventesParLesFactures={false} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" statutTva="exonere" modele={TRESORERIE} onNavigate={onNavigate} /></AvecExercicesValides>)
    await screen.findByText(POINT)
    screen.getByRole('button', { name: 'Écrire les forfaits' }).click()
    expect(onNavigate).toHaveBeenCalledWith('informations')
  })

  it('réclame un forfait écrit qui ne suit plus le cadre 7, même de l’exercice en cours', async () => {
    poser({ vehicules: [vehicule(), vehicule({ id: 'v2', annee: 2026 })], ecritures: [...forfait(2025, 5945), ...forfait(2026, 100).map((e) => ({ ...e, vehicule_id: 'v2', declaration_tva_id: null }))] })
    monter()

    const trouve = await screen.findByText(POINT)
    expect(trouve.textContent).toMatch(/^1 /)
    screen.getByText('Exercice : 2026.')
  })

  it('suit le compte du dirigeant du modèle comptable', async () => {
    // Écrit au 108000, le forfait d'un dossier en engagement ne suit plus le compte choisi pour le dirigeant.
    poser({ vehicules: [vehicule()], ecritures: forfait(2025, 5945) })
    monter(false, ENGAGEMENT)

    const trouve = await screen.findByText(POINT)
    expect(trouve.textContent).toMatch(/^1 /)
  })

  // GARDE SYMÉTRIQUE : sans elle, « la Checklist réclame les forfaits » serait satisfait par un point qui
  // réclamerait aussi l'exercice en cours, c'est-à-dire en permanence.
  it('ne réclame pas l’exercice en cours, ni un forfait écrit', async () => {
    poser({ vehicules: [vehicule(), vehicule({ id: 'v2', annee: 2026 })], ecritures: forfait(2025, 5945), lignes: [ANCRE] })
    monter()

    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(POINT)).toHaveLength(0)
  })

  it('ne réclame pas un exercice repris dans les à-nouveaux', async () => {
    poser({ vehicules: [vehicule()], aNouveaux: [OUVERTURE], lignes: [ANCRE] })
    monter()

    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(POINT)).toHaveLength(0)
  })

  it('se tait quand l’ouverture est lue à moitié, plutôt que de réclamer un exercice repris', async () => {
    poser({ vehicules: [vehicule()], aNouveaux: [OUVERTURE], tronquees: ['a_nouveaux'], lignes: [ANCRE] })
    monter()

    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(POINT)).toHaveLength(0)
  })

  it('dit une lecture partielle des véhicules', async () => {
    poser({ vehicules: [vehicule()], tronquees: ['vehicules'], lignes: [ANCRE] })
    monter()

    await screen.findByText(/non rapprochées?/)
    expect(screen.getAllByText(/n’ont pas pu être lues en entier|n'ont pas pu être lues en entier/).length).toBeGreaterThan(0)
  })

  // LIGNE 26.6 (d) : le cadre 7 d'un exercice validé ne change plus, et son forfait ne s'écrit plus — le réclamer
  // laisserait le point en erreur pour toujours. Celui de l'exercice d'après se réclame toujours.
  it('ne réclame plus le forfait d’un exercice validé, et réclame toujours celui d’après', async () => {
    poser({
      vehicules: [vehicule(), vehicule({ id: 'v2', annee: 2026 })],
      ecritures: forfait(2026, 100).map((e) => ({ ...e, vehicule_id: 'v2', declaration_tva_id: null })),
    })
    monter(false, TRESORERIE, [2025])

    const trouve = await screen.findByText(POINT)
    expect(trouve.textContent).toMatch(/^1 /)
    screen.getByText('Exercice : 2026.')
  })
})

// L'AUTRE MOITIÉ DE « LA BANQUE FAIT FOI » (décision du cabinet, 23/09/2026), vue depuis l'écran
// qui prétend dire ce qui manque. Sous le seuil la pièce est alignée au rapprochement et il n'y a
// rien à compter ; au-dessus, un écart large est presque toujours un paiement partiel, on ne touche à
// rien, et sans ce point plus rien ne le nommerait tant que les écritures ne sont pas générées.
//
// JUGÉ SUR LE TOTAL PAYÉ DE LA PIÈCE : le point d'avant comparait chaque mouvement à sa pièce, et comptait
// une facture réglée en deux fois — un acompte, puis la part d'un virement groupé — comme un écart.
describe('ChecklistTab — une pièce payée en partie', () => {
  const POINT = /pièces? payées? en partie — un paiement manque/

  it('la compte, en trésorerie', async () => {
    poser({
      validees: [piece({ id: 'p1', statut: 'validee', montant_ttc: 1000, date_piece: '2026-03-10' })],
      lignes: [ligne({ statut: 'rapprochee', piece_id: 'p1', cotisation_id: null, montant: -500 })],
    })
    monter()

    const trouve = await screen.findByText(POINT)
    expect(trouve.textContent).toMatch(/^1 /)
    // Le paiement qui manque se rapproche depuis la fiche de son mouvement, où la pièce est offerte pour son
    // reste : le dire, sans quoi le point enverrait chercher sous « Rapprochés » un mouvement qui n'y est pas.
    expect(screen.getByText(/se rapproche depuis sa fiche, dans Banque : la pièce y est offerte pour son reste/)).toBeTruthy()
  })

  // LE CAS QUI A FAIT ÉCRIRE CE POINT : un acompte rapproché de la pièce, puis le solde réglé par la part d'un
  // virement groupé. Chacun des deux paiements s'écarte de 500 € de la pièce ; leur total la règle.
  it('se tait sur une pièce réglée en deux fois', async () => {
    poser({
      validees: [piece({ id: 'p1', statut: 'validee', montant_ttc: 1000, date_piece: '2026-03-10' })],
      lignes: [
        ligne({ id: 'l1', statut: 'rapprochee', piece_id: 'p1', cotisation_id: null, montant: -500 }),
        ligne({ id: 'l2', statut: 'rapprochee', piece_id: null, cotisation_id: null, montant: -500, reglement_groupe: true }),
        ligne({ id: 'l3', statut: 'non_rapprochee', piece_id: null, cotisation_id: null }),
      ],
      reglements: [{ id: 'g1', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'l2', piece_id: 'p1', montant: -500, created_at: '2026-04-02T10:00:00Z' }],
    })
    monter()

    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(POINT)).toHaveLength(0)
  })

  // GARDE SYMÉTRIQUE : sans elle, « la Checklist compte les pièces payées en partie » serait satisfait par un
  // point qui compte TOUTES les pièces payées — y compris les exactes et celles que le seuil absorbe.
  it('se tait sur un paiement exact et sur un écart sous le seuil', async () => {
    poser({
      validees: [
        piece({ id: 'p1', statut: 'validee', montant_ttc: 100, date_piece: '2026-03-10' }),
        piece({ id: 'p2', statut: 'validee', montant_ttc: 100, date_piece: '2026-03-11' }),
      ],
      lignes: [
        ligne({ id: 'l1', statut: 'rapprochee', piece_id: 'p1', cotisation_id: null, montant: -100 }),
        ligne({ id: 'l2', statut: 'rapprochee', piece_id: 'p2', cotisation_id: null, montant: -99.97 }),
        ligne({ id: 'l3', statut: 'non_rapprochee', piece_id: null, cotisation_id: null }),
      ],
    })
    monter()

    // Ancré sur un point que ce jeu d'essai déclenche forcément : une ABSENCE vérifiée sur un écran
    // encore en chargement serait verte pour une raison fausse.
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(POINT)).toHaveLength(0)
  })

  // En engagement, une facture payée en partie est une dette qui court encore : son reste vit au 401.
  it('se tait en engagement', async () => {
    poser({
      validees: [piece({ id: 'p1', statut: 'validee', montant_ttc: 1000, date_piece: '2026-03-10' })],
      lignes: [
        ligne({ id: 'l1', statut: 'rapprochee', piece_id: 'p1', cotisation_id: null, montant: -500 }),
        ligne({ id: 'l3', statut: 'non_rapprochee', piece_id: null, cotisation_id: null }),
      ],
    })
    monter(false, ENGAGEMENT)

    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(POINT)).toHaveLength(0)
  })

  // Un paiement non lu ferait paraître une pièce réglée payée en partie : sur le relevé ou les parts lus en
  // partie, le point se tait — le bandeau dit pourquoi.
  it('se tait sur un relevé ou des parts lus en partie', async () => {
    for (const table of ['lignes_bancaires', 'reglements_groupes']) {
      poser({
        validees: [piece({ id: 'p1', statut: 'validee', montant_ttc: 1000, date_piece: '2026-03-10' })],
        lignes: [
          ligne({ id: 'l1', statut: 'rapprochee', piece_id: 'p1', cotisation_id: null, montant: -500 }),
          ligne({ id: 'l3', statut: 'non_rapprochee', piece_id: null, cotisation_id: null }),
        ],
        tronquees: [table],
      })
      const { unmount } = monter()

      await screen.findByText(/non rapprochées?/)
      expect(screen.queryAllByText(POINT)).toHaveLength(0)
      unmount()
    }
  })
})

describe('ChecklistTab — la tuile de trésorerie d’un dossier ouvert par des à-nouveaux', () => {
  // Une écriture de la banque : une sortie de 300 € en février.
  const SORTIE = {
    id: 'e1', dossier_id: 'dossier-de-test', piece_id: 'p1', ligne_bancaire_id: 'l1', date: '2026-02-10',
    compte: '512000', libelle: 'Prélèvement', montant: 300, sens: 'credit', statut: 'brouillon',
    created_at: '2026-02-10T00:00:00Z',
  }
  function aNouveau(id: string, compte: string, sens: 'debit' | 'credit', montant: number) {
    return {
      id, dossier_id: 'dossier-de-test', date: '2026-01-01', compte, compte_origine: compte, libelle: compte,
      sens, montant, source_nom: 'balance-2025.csv', source_empreinte: 'a'.repeat(64),
      created_at: '2026-09-26T10:00:00Z',
    }
  }
  const OUVERTURE = [aNouveau('an1', '512000', 'debit', 8400), aNouveau('an2', '108', 'credit', 8400)]

  function tuile(): HTMLElement {
    return screen.getByText('Trésorerie (brouillon)').closest('.kpi') as HTMLElement
  }

  it('part du solde repris, et ne passe pas au rouge sur un compte qui porte de l’argent', async () => {
    poser({ ecritures: [SORTIE], aNouveaux: OUVERTURE })
    monter()

    await screen.findByText('depuis l’ouverture du 01/01/2026')
    expect(tuile().querySelector('.kpi-valeur')!.textContent).toMatch(/^8\s?100,00\s€$/)
    expect(tuile().className).toContain('kpi-ok')
    // La variation nomme son mois, celui du dernier solde : « sur le mois » se lisait, en janvier, comme le mois du jour.
    expect(tuile().textContent).toMatch(/−300,00\s€ sur février 2026/)
    expect(tuile().textContent).not.toMatch(/sur le mois/)
  })

  // GARDE SYMÉTRIQUE : sans elle, « la tuile part de l'ouverture » serait satisfait par une tuile qui
  // en invente une. Sans à-nouveaux, elle reste le cumul du brouillon — et son rouge, qu'elle a.
  it('sans ouverture, reste le cumul du brouillon', async () => {
    poser({ ecritures: [SORTIE] })
    monter()

    await screen.findByText('1 mois d\'écritures')
    expect(tuile().querySelector('.kpi-valeur')!.textContent).toMatch(/^-300,00\s€$/)
    expect(tuile().className).toContain('kpi-danger')
  })

  // STATS-MOIS-Q1 (A) : un mois sans écriture de banque entre deux qui en ont se dit, la courbe coupée ; sans trou, rien.
  it('un mois sans écriture de banque se dit sous la tuile, la courbe coupée', async () => {
    poser({ ecritures: [{ ...SORTIE, id: 'e0', date: '2025-12-10' }, SORTIE] })
    monter()
    await screen.findByText('2 mois d\'écritures · 1 mois non couvert, la courbe coupée')
    // Deux tronçons : la courbe reprend après le trou, sans segment de décembre à février.
    expect(tuile().querySelector('.sparkline-ligne')?.getAttribute('d')?.match(/M/g)).toHaveLength(2)
    expect(tuile().querySelector('.sparkline-ligne')?.getAttribute('d')).not.toMatch(/L/)
  })

  // Ce test garde la TUILE masquée. L'écran refuse aussi de tirer une ouverture d'une lecture partielle
  // (`complete ?`), mais la tuile ne montre alors ni montant, ni couleur, ni tendance : cette seconde
  // ceinture n'a rien de visible à défendre aujourd'hui, et sa mutation survit à juste titre.
  it('n’affiche ni montant ni rouge quand l’ouverture n’a pas pu être lue, et le dit', async () => {
    poser({ ecritures: [SORTIE], aNouveaux: OUVERTURE, refusees: ['a_nouveaux'] })
    monter()

    await screen.findByText('ouverture illisible')
    expect(tuile().querySelector('.kpi-valeur')!.textContent).toBe('—')
    expect(tuile().className).toContain('kpi-neutral')
    expect(screen.getByText(/Les à-nouveaux du dossier n'ont pas pu être lus en entier/)).toBeTruthy()
    // Pas le bandeau des POINTS : l'ouverture n'en commande aucun, et dire que leur silence ne prouve
    // plus rien serait faux.
    expect(screen.queryAllByText(/Les données du dossier n'ont pas pu être lues/)).toHaveLength(0)
  })
})

// LE CONTRÔLE DES ÉCRITURES SUIT LE STATUT TVA DU DOSSIER (voir lib/montantRetenu.ts) : un dossier
// exonéré porte sa charge TTC sur une seule ligne. Sans le statut, la Checklist signalerait « à
// régénérer » une écriture juste, pour toujours — un point qui ne s'éteint jamais cesse d'être lu.
describe('ChecklistTab — les écritures à régénérer suivent le statut TVA', () => {
  const categorie = {
    id: 'cat-achats', dossier_id: null, code: 'achats_fournisseurs', libelle: 'Achats', ordre: 1,
    compte_comptable: '606100', poste_2035: 'Achats',
  }
  const pieceAvecTva = piece({
    statut: 'validee', date_piece: '2026-03-10', categorie_id: 'cat-achats',
    montant_ht: 100, montant_tva: 20, montant_ttc: 120,
  })
  const ecriture = (id: string, compte: string, montant: number) => ({
    id, dossier_id: 'dossier-de-test', piece_id: 'p1', ligne_bancaire_id: null, date: '2026-03-10',
    libelle: 'FOURNISSEUR', sens: 'debit', statut: 'proposee', compte, montant,
    created_at: '2026-03-10T09:00:00Z',
  })
  const LIBELLE_DESYNC = /écritures? à régénérer/

  it('sur un dossier exonéré, la charge TTC sur une seule ligne n’est pas à régénérer', async () => {
    poser({ validees: [pieceAvecTva], categories: [categorie], ecritures: [ecriture('e1', '606100', 120)] })
    monter(false)
    // L'ancre : un AUTRE point que ce jeu déclenche forcément — l'écriture n'a pas de contrepartie
    // bancaire. Vérifier une absence sur un écran encore en chargement serait vert pour rien.
    await screen.findByText(/en attente de rapprochement bancaire/)
    expect(screen.queryByText(LIBELLE_DESYNC)).toBeNull()
  })

  // LA DATE ATTENDUE EST CELLE DU PAIEMENT quand le rapprochement le connaît (lib/rattachement.ts).
  // Sans les mouvements rapprochés, la Checklist signalerait « à régénérer » toute écriture justement
  // datée à son paiement.
  it('une écriture datée à son paiement rapproché n’est pas à régénérer', async () => {
    const auPaiement = [
      { ...ecriture('e1', '606100', 120), date: '2026-04-02' },
      { ...ecriture('e2', '512000', 120), date: '2026-04-02', sens: 'credit', ligne_bancaire_id: 'l1' },
    ]
    poser({
      validees: [pieceAvecTva], categories: [categorie], ecritures: auPaiement,
      lignes: [ligne({ date: '2026-04-02', montant: -120 })],
    })
    monter(false)
    // L'ancre : ce que l'écran affiche forcément une fois chargé, quel que soit le jour — la ligne des
    // relevés bancaires de l'année en cours.
    await screen.findAllByText(/^Relevés bancaires \d{4}$/)
    expect(screen.queryByText(LIBELLE_DESYNC)).toBeNull()
  })

  it('une écriture restée à la date de facture alors que le paiement est rapproché est à régénérer', async () => {
    const aLaFacture = [
      ecriture('e1', '606100', 120),
      { ...ecriture('e2', '512000', 120), date: '2026-04-02', sens: 'credit', ligne_bancaire_id: 'l1' },
    ]
    poser({
      validees: [pieceAvecTva], categories: [categorie], ecritures: aLaFacture,
      lignes: [ligne({ date: '2026-04-02', montant: -120 })],
    })
    monter(false)
    await screen.findByText(LIBELLE_DESYNC)
  })

  it('sur un dossier exonéré, une TVA encore ventilée est à régénérer', async () => {
    poser({
      validees: [pieceAvecTva], categories: [categorie],
      ecritures: [ecriture('e1', '606100', 100), ecriture('e2', '445660', 20)],
    })
    monter(false)
    await screen.findByText(LIBELLE_DESYNC)
  })
})

// LIGNE 26.6 (d) : CE QU'UN EXERCICE VALIDÉ A FIGÉ NE SE COMPARE PLUS. La page du dossier fournit la frontière
// (DossierDetail), et la Checklist la passe à ses quatre contrôles du brouillon : une écriture validée que sa source ne
// produirait plus n'est ni « à régénérer », ni « à réaffecter », ni « à réécrire », ni « sans objet » — la base refuse
// de la réécrire ou de la retirer, et le point resterait en erreur pour toujours, sans geste pour le lever.
describe('ChecklistTab — ce qu’un exercice validé a figé ne se compare plus', () => {
  // Tout est de 2025, écrit puis validé avec 2025 ; les catégories ont changé de compte depuis.
  const categories = [
    { id: 'cat-achats', dossier_id: null, code: 'achats_fournisseurs', libelle: 'Achats', ordre: 1, compte_comptable: '606300', poste_2035: 'Achats' },
    { id: 'cat-frais', dossier_id: null, code: 'frais_bancaires', libelle: 'Frais bancaires', ordre: 2, compte_comptable: '627100', poste_2035: 'Frais financiers' },
    { id: 'cat-tel', dossier_id: null, code: 'telephone', libelle: 'Téléphone', ordre: 3, compte_comptable: '626100', poste_2035: 'Frais postaux' },
  ]
  const payee = piece({ statut: 'validee', date_piece: '2025-03-10', categorie_id: 'cat-achats', montant_ttc: 120, created_at: '2025-03-11T09:00:00Z' })
  // Sans catégorie : son écriture validée n'a plus d'objet. Cas défensif — la base fige la catégorie d'une pièce validée.
  const sansCategorie = piece({ id: 'p2', statut: 'validee', date_piece: '2025-04-10', montant_ttc: 50, created_at: '2025-04-11T09:00:00Z' })
  const ecriture = (id: string, o: Record<string, unknown>) => ({
    id, dossier_id: 'dossier-de-test', piece_id: null, ligne_bancaire_id: null, libelle: 'FOURNISSEUR', statut: 'validee',
    created_at: '2025-06-30T09:00:00Z', ...o,
  })
  const jeu = {
    validees: [payee, sansCategorie], categories,
    lignes: [
      ligne({ date: '2025-03-12', montant: -120 }),
      ligne({ id: 'l-aff', date: '2025-05-12', montant: -8.5, piece_id: null, categorie_id: 'cat-frais' }),
      ligne({ id: 'l-ven', date: '2025-06-12', montant: -120, piece_id: null, ventilee: true }),
    ],
    ventilations: [
      { id: 'v1', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'l-ven', categorie_id: 'cat-tel', part_personnelle: false, montant: -84, taux_tva: null, created_at: '2025-06-13T09:00:00Z' },
      { id: 'v2', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'l-ven', categorie_id: null, part_personnelle: true, montant: -36, taux_tva: null, created_at: '2025-06-13T09:00:00Z' },
    ],
    ecritures: [
      ecriture('e1', { piece_id: 'p1', date: '2025-03-12', compte: '606100', sens: 'debit', montant: 120 }),
      ecriture('e2', { piece_id: 'p1', ligne_bancaire_id: 'l1', date: '2025-03-12', compte: '512000', sens: 'credit', montant: 120 }),
      ecriture('e3', { piece_id: 'p2', date: '2025-04-10', compte: '606100', sens: 'debit', montant: 50 }),
      ecriture('e4', { ligne_bancaire_id: 'l-aff', date: '2025-05-12', compte: '627000', sens: 'debit', montant: 8.5 }),
      ecriture('e5', { ligne_bancaire_id: 'l-aff', date: '2025-05-12', compte: '512000', sens: 'credit', montant: 8.5 }),
      ecriture('e6', { ligne_bancaire_id: 'l-ven', date: '2025-06-12', compte: '626000', sens: 'debit', montant: 84 }),
      ecriture('e7', { ligne_bancaire_id: 'l-ven', date: '2025-06-12', compte: '108000', sens: 'debit', montant: 36 }),
      ecriture('e8', { ligne_bancaire_id: 'l-ven', date: '2025-06-12', compte: '512000', sens: 'credit', montant: 120 }),
    ],
  }
  const POINTS = [
    /écritures? à régénérer/,
    /mouvements? affectés? dont l’écriture ne suit plus la catégorie/,
    /mouvements? ventilés? dont l’écriture ne suit plus les parts/,
    /écritures? que la pièce ne justifie plus/,
  ]

  it('ne les dit plus quand leur exercice est validé', async () => {
    poser(jeu)
    monter(false, TRESORERIE, [2025])
    // L'ancre : ce que l'écran affiche forcément une fois chargé — la ligne des relevés bancaires de l'année.
    await screen.findAllByText(/^Relevés bancaires \d{4}$/)
    for (const point of POINTS) expect(screen.queryByText(point)).toBeNull()
  })

  // Le garde symétrique : sans exercice validé, chacun des quatre se dit — le jeu les déclenche bien tous.
  it('les dit tous quand aucun exercice n’est validé', async () => {
    poser(jeu)
    monter(false, TRESORERIE, [])
    for (const point of POINTS) await screen.findByText(point)
  })
})

// L'ÉCRITURE D'ACQUISITION (ligne 26.6, étape b) : la facture d'un bien s'écrit sur le compte de sa NATURE. La
// Checklist le lit des natures qu'elle charge déjà pour les dotations : une écriture restée en charge est « à
// régénérer » quand la nature est connue, « sans objet » sinon — et le bien ne dépend plus de sa catégorie.
describe('ChecklistTab — l’acquisition d’un bien immobilisé', () => {
  const NATURE = {
    id: 'n1', dossier_id: null, libelle: 'Matériel informatique', duree_annees_defaut: 3, ordre: 1, compte_immobilisation: '218300',
  }
  const categorie = {
    id: 'cat-achats', dossier_id: null, code: 'achats_fournisseurs', libelle: 'Achats', ordre: 1,
    compte_comptable: '606100', poste_2035: 'Achats',
  }
  const facture = (o: Partial<Piece> = {}) => piece({
    statut: 'validee', date_piece: '2026-03-10', categorie_id: 'cat-achats', montant_ht: 100, montant_tva: 20, montant_ttc: 120, ...o,
  })
  const ecriture = (id: string, compte: string, montant: number) => ({
    id, dossier_id: 'dossier-de-test', piece_id: 'p1', ligne_bancaire_id: null, date: '2026-03-10',
    libelle: 'FOURNISSEUR', sens: 'debit', statut: 'proposee', compte, montant, immobilisation_id: null, vehicule_id: null, declaration_tva_id: null,
    created_at: '2026-03-10T09:00:00Z',
  })
  const A_REGENERER = /écritures? à régénérer/
  const SANS_OBJET = /écritures? que la pièce ne justifie plus/
  // L'ancre : ce que l'écran affiche forcément une fois chargé — vérifier une absence avant serait vert pour rien.
  const charge = () => screen.findAllByText(/^Relevés bancaires \d{4}$/)

  it('dit « à régénérer » la charge d’une pièce immobilisée dont la nature est connue', async () => {
    poser({
      validees: [facture()], categories: [categorie], natures: [NATURE],
      immos: [immobilisation({ nature_id: 'n1' })], ecritures: [ecriture('e1', '606100', 100), ecriture('e2', '445660', 20)],
    })
    monter(true)
    await screen.findByText(A_REGENERER)
    expect(screen.queryByText(SANS_OBJET)).toBeNull()
  })

  it('dit « sans objet » la charge d’un bien sans nature : son compte n’est pas connu', async () => {
    poser({
      validees: [facture()], categories: [categorie], natures: [NATURE],
      immos: [immobilisation({ nature_id: null })], ecritures: [ecriture('e1', '606100', 100), ecriture('e2', '445660', 20)],
    })
    monter(true)
    await screen.findByText(SANS_OBJET)
    expect(screen.queryByText(A_REGENERER)).toBeNull()
  })

  it('se tait sur une acquisition écrite comme la génération l’écrit', async () => {
    poser({
      validees: [facture()], categories: [categorie], natures: [NATURE],
      immos: [immobilisation({ nature_id: 'n1' })], ecritures: [ecriture('e1', '218300', 100), ecriture('e2', '445620', 20)],
    })
    monter(true)
    await charge()
    expect(screen.queryByText(A_REGENERER)).toBeNull()
    expect(screen.queryByText(SANS_OBJET)).toBeNull()
  })

  it('ne réclame pas de catégorie, ni de compte ou de poste de catégorie, pour la facture d’un bien', async () => {
    // « Invisibles en compta » serait faux : son acquisition s'écrit sur le compte du bien, et le bien s'amortit ;
    // et la 2035 l'écarte, donc le poste de sa catégorie ne décide de rien non plus.
    const sansCompte = { ...categorie, id: 'cat-sans-compte', libelle: 'À classer', compte_comptable: null }
    const sansPoste = { ...categorie, id: 'cat-sans-poste', libelle: 'Divers', poste_2035: null }
    poser({
      validees: [
        facture({ categorie_id: null }), facture({ id: 'p2', categorie_id: 'cat-sans-compte' }),
        facture({ id: 'p3', categorie_id: 'cat-sans-poste' }),
      ],
      categories: [categorie, sansCompte, sansPoste], natures: [NATURE],
      immos: [
        immobilisation({ nature_id: 'n1' }), immobilisation({ id: 'i2', piece_id: 'p2', nature_id: 'n1' }),
        immobilisation({ id: 'i3', piece_id: 'p3', nature_id: 'n1' }),
      ],
    })
    monter(true)
    await charge()
    expect(screen.queryByText(/sans catégorie/)).toBeNull()
    expect(screen.queryByText(/catégories? sans compte comptable/)).toBeNull()
    expect(screen.queryByText(/catégories? sans poste 2035/)).toBeNull()
  })

  it('réclame toujours le poste de la catégorie d’une pièce qui n’est pas un bien', async () => {
    // Le garde symétrique du précédent, pour le poste.
    const sansPoste = { ...categorie, id: 'cat-sans-poste', libelle: 'Divers', poste_2035: null }
    poser({ validees: [facture({ categorie_id: 'cat-sans-poste' })], categories: [categorie, sansPoste], natures: [NATURE] })
    monter(true)
    await screen.findByText(/catégories? sans poste 2035/)
  })

  it('réclame toujours la catégorie d’une pièce qui n’est pas un bien', async () => {
    // Le garde symétrique : sans lui, « le bien n'est pas réclamé » serait satisfait par un point qui ne
    // réclame plus rien.
    poser({ validees: [facture({ categorie_id: null })], categories: [categorie], natures: [NATURE] })
    monter(true)
    await screen.findByText(/sans catégorie/)
  })

  // UN DOSSIER REPRIS : la balance reprise porte la valeur brute des biens acquis avant son ouverture. Toute
  // écriture de leur facture les compte une seconde fois — elle n'a plus d'objet, et rien n'est à régénérer.
  const OUVERTURE: ANouveau = {
    id: 'an1', dossier_id: 'dossier-de-test', date: '2026-01-01', compte: '218300', compte_origine: '2183',
    libelle: 'Matériel informatique', sens: 'debit', montant: 1200, source_nom: 'balance.csv', source_empreinte: 'e', ...A_NOUVEAU_NON_VALIDE,
    created_at: '2026-01-05T09:00:00Z',
  }

  it('dit « sans objet » l’écriture de la facture d’un bien acquis avant l’ouverture', async () => {
    poser({
      validees: [facture({ date_piece: '2025-03-10' })], categories: [categorie], natures: [NATURE], aNouveaux: [OUVERTURE],
      immos: [immobilisation({ nature_id: 'n1', date_acquisition: '2025-03-10' })],
      ecritures: [ecriture('e1', '218300', 100), ecriture('e2', '445620', 20)],
    })
    monter(true)
    await screen.findByText(SANS_OBJET)
    expect(screen.queryByText(A_REGENERER)).toBeNull()
  })

  // C'EST L'OUVERTURE QUI DIT SI UN BIEN EST REPRIS : lue à moitié, les points qui jugent l'écriture de la
  // facture d'un bien se taisent — comme celui des dotations —, et le bandeau le dit.
  it('se tait sur la facture d’un bien quand l’ouverture est lue à moitié, et le dit', async () => {
    poser({
      validees: [facture()], categories: [categorie], natures: [NATURE], aNouveaux: [OUVERTURE], tronquees: ['a_nouveaux'],
      immos: [immobilisation({ nature_id: 'n1' })], ecritures: [ecriture('e1', '606100', 100), ecriture('e2', '445660', 20)],
    })
    monter(true)
    await screen.findByText(/l’écriture de la facture d’un bien — c’est l’ouverture qui dit/)
    await charge()
    expect(screen.queryByText(A_REGENERER)).toBeNull()
    expect(screen.queryByText(SANS_OBJET)).toBeNull()
  })

  // Et la charge d'un bien SANS NATURE se tait aussi : « sans objet », elle le serait de toute façon, mais pour
  // une raison que l'ouverture décide — choisir sa nature ou retirer l'écriture d'un bien repris — et que la
  // Checklist ne peut pas dire sans la lire en entier.
  it('se tait sur la charge d’un bien sans nature quand l’ouverture est lue à moitié', async () => {
    poser({
      validees: [facture()], categories: [categorie], natures: [NATURE], aNouveaux: [OUVERTURE], tronquees: ['a_nouveaux'],
      immos: [immobilisation({ nature_id: null })], ecritures: [ecriture('e1', '606100', 100), ecriture('e2', '445660', 20)],
    })
    monter(true)
    await screen.findByText(/l’écriture de la facture d’un bien — c’est l’ouverture qui dit/)
    await charge()
    expect(screen.queryByText(SANS_OBJET)).toBeNull()
  })

  // GARDE SYMÉTRIQUE : la même lecture partielle ne fait pas taire une pièce qui n'est pas un bien.
  it('juge toujours l’écriture d’une pièce ordinaire quand l’ouverture est lue à moitié', async () => {
    poser({
      validees: [facture()], categories: [categorie], natures: [NATURE], aNouveaux: [OUVERTURE], tronquees: ['a_nouveaux'],
      ecritures: [ecriture('e1', '628000', 100), ecriture('e2', '445660', 20)],
    })
    monter(true)
    await screen.findByText(A_REGENERER)
  })
})

// EN ENGAGEMENT (lib/engagement.ts), la Checklist lit le brouillon dans le modèle du dossier : lue en
// trésorerie, chaque facture juste paraîtrait « à régénérer ».
describe('ChecklistTab — en engagement', () => {
  const categorie = {
    id: 'cat-achats', dossier_id: null, code: 'achats_fournisseurs', libelle: 'Achats', ordre: 1,
    compte_comptable: '606100', poste_2035: 'Achats',
  }
  const facture = piece({ statut: 'validee', date_piece: '2026-03-10', categorie_id: 'cat-achats', montant_ttc: 120 })
  const ligneEcriture = (id: string, compte: string, sens: string) => ({
    id, dossier_id: 'dossier-de-test', piece_id: 'p1', ligne_bancaire_id: null, date: '2026-03-10',
    libelle: 'FOURNISSEUR', sens, statut: 'proposee', compte, montant: 120, created_at: '2026-03-10T09:00:00Z',
  })
  const ecrituresDeFacture = [ligneEcriture('e1', '606100', 'debit'), ligneEcriture('e2', '401000', 'credit')]

  it('ne dit pas « à régénérer » une facture juste, et la compte sans règlement rapproché', async () => {
    poser({ validees: [facture], categories: [categorie], ecritures: ecrituresDeFacture })
    monter(false, ENGAGEMENT)
    await screen.findByText(/factures? sans règlement rapproché/)
    expect(screen.queryByText(/écritures? à régénérer/)).toBeNull()
    expect(screen.queryByText(/en attente de rapprochement bancaire/)).toBeNull()
  })

  it('lue en trésorerie, la même facture paraîtrait périmée — le modèle doit arriver jusqu’au contrôle', async () => {
    poser({ validees: [facture], categories: [categorie], ecritures: ecrituresDeFacture })
    monter(false, TRESORERIE)
    await screen.findByText(/écritures? à régénérer/)
  })

  // LE LETTRAGE FAIT À LA MAIN (lib/lettrage.ts) : une facture de 120 € lettrée avec un avoir de 100 € ne se solde
  // pas — un avoir corrigé depuis, par exemple. Le lettrage n'est pas porté au FEC, et la Vue d'ensemble le dit, en
  // menant à la Balance des comptes, où la liste des lettrages faits à la main dit pourquoi et les défait.
  const avoir = piece({
    id: 'p2', statut: 'validee', date_piece: '2026-03-20', categorie_id: 'cat-achats', montant_ttc: -100, tiers: 'Garage Martin',
  })
  const ecrituresAvoir = [
    { ...ligneEcriture('a1', '606100', 'credit'), piece_id: 'p2', montant: 100 },
    { ...ligneEcriture('a2', '401000', 'debit'), piece_id: 'p2', montant: 100 },
  ]
  const lettrage = ['p1', 'p2'].map((id) => ({
    id: `lm-${id}`, dossier_id: 'dossier-de-test', groupe: 'g1', piece_id: id, compte: '401000', created_at: '2026-04-01T09:00:00Z',
  }))

  it('compte un lettrage fait à la main qui ne se solde plus, et mène aux comptes de tiers', async () => {
    const onNavigate = vi.fn()
    poser({
      validees: [{ ...facture, tiers: 'Garage Martin' }, avoir], categories: [categorie],
      ecritures: [...ecrituresDeFacture, ...ecrituresAvoir], lettrages: lettrage,
    })
    render(<AvecExercicesValides><ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={null} codeNaf={null} ventesParLesFactures={false} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" statutTva="exonere" modele={ENGAGEMENT} onNavigate={onNavigate} /></AvecExercicesValides>)

    const point = await screen.findByText(/lettrages? faits? à la main qui ne se solde(nt)? plus/)
    expect(point.textContent).toMatch(/^1 /)
    screen.getByRole('button', { name: 'Voir les comptes de tiers' }).click()
    expect(onNavigate).toHaveBeenCalledWith('statistiques')
  })

  // GARDE SYMÉTRIQUE : un lettrage qui tient n'est pas un point à traiter. Et ses deux pièces ne sont pas « sans
  // règlement rapproché » : l'avoir solde la facture, aucun argent n'avait à circuler — les compter enverrait chercher
  // à la banque un paiement qui n'existe pas.
  const soldees = {
    validees: [{ ...facture, tiers: 'Garage Martin' }, { ...avoir, montant_ttc: -120 }], categories: [categorie],
    ecritures: [...ecrituresDeFacture, ...ecrituresAvoir.map((e) => ({ ...e, montant: 120 }))],
  }

  it('ne compte pas un lettrage fait à la main qui se solde, ni ses pièces parmi les factures sans règlement', async () => {
    poser({ ...soldees, lettrages: lettrage })
    monter(false, ENGAGEMENT)
    // L'ancre : ce que l'écran affiche forcément une fois chargé — vérifier une absence avant serait vert pour rien.
    await screen.findAllByText(/^Relevés bancaires \d{4}$/)
    expect(screen.queryAllByText(/lettrages? faits? à la main/)).toHaveLength(0)
    expect(screen.queryAllByText(/factures? sans règlement rapproché/)).toHaveLength(0)
  })

  // Le garde symétrique du précédent : sans le lettrage, les deux mêmes pièces sont bien sans règlement — c'est le
  // lettrage qui les retire, pas un jeu qui ne les compterait de toute façon pas.
  it('compte les deux pièces sans règlement quand rien ne les lettre', async () => {
    poser(soldees)
    monter(false, ENGAGEMENT)
    const point = await screen.findByText(/factures? sans règlement rapproché/)
    expect(point.textContent).toMatch(/^2 /)
  })

  // Un lettrage qui ne se solde plus ne retire rien : ses pièces restent ouvertes, donc sans règlement.
  it('garde sans règlement les pièces d’un lettrage qui ne se solde plus', async () => {
    poser({
      validees: [{ ...facture, tiers: 'Garage Martin' }, avoir], categories: [categorie],
      ecritures: [...ecrituresDeFacture, ...ecrituresAvoir], lettrages: lettrage,
    })
    monter(false, ENGAGEMENT)
    const point = await screen.findByText(/factures? sans règlement rapproché/)
    expect(point.textContent).toMatch(/^2 /)
  })

  // LE MONTANT INTROUVABLE EN BANQUE, point en ERREUR qui mène à l'onglet Banque : une facture qu'un lettrage qui tient
  // solde avec son avoir n'attend aucun mouvement, et son montant ne sera jamais dans le relevé. La compter, c'était une
  // alerte qu'aucun paiement ne viendrait éteindre — et l'onglet Banque, où mène le point, l'écarte de même.
  const MONTANT_INTROUVABLE = /pièces? validées? dont le montant ne correspond à aucun mouvement bancaire/

  it('ne compte pas parmi les montants introuvables les pièces d’un lettrage qui tient', async () => {
    poser({ ...soldees, lettrages: lettrage })
    monter(false, ENGAGEMENT)
    await screen.findAllByText(/^Relevés bancaires \d{4}$/)
    expect(screen.queryAllByText(MONTANT_INTROUVABLE)).toHaveLength(0)
  })

  // Le garde symétrique : sans lettrage, les deux montants sont introuvables — aucun relevé ne les porte.
  it('compte les deux montants introuvables quand rien ne les lettre', async () => {
    poser(soldees)
    monter(false, ENGAGEMENT)
    const point = await screen.findByText(MONTANT_INTROUVABLE)
    expect(point.textContent).toMatch(/^2 /)
  })

  it('compte les montants introuvables des pièces d’un lettrage qui ne se solde plus', async () => {
    poser({
      validees: [{ ...facture, tiers: 'Garage Martin' }, avoir], categories: [categorie],
      ecritures: [...ecrituresDeFacture, ...ecrituresAvoir], lettrages: lettrage,
    })
    monter(false, ENGAGEMENT)
    const point = await screen.findByText(MONTANT_INTROUVABLE)
    expect(point.textContent).toMatch(/^2 /)
  })

  // Les lettrages se revérifient sur TOUTES les pièces lues, comme la carte des comptes de tiers où on les défait. Un
  // avoir repassé « à valider » garde son écriture, et le lettrage qui le compte y tient encore : revérifié sur les seules
  // validées, il paraîtrait ne plus tenir — « une de ses pièces n'a pas pu être lue » —, et la facture redeviendrait sans
  // règlement ici, et ici seulement.
  it('revérifie un lettrage sur toutes les pièces, à valider comprises, comme la carte des comptes de tiers', async () => {
    const [factureSoldee, avoirSoldant] = soldees.validees
    poser({ ...soldees, validees: [factureSoldee], aValider: [{ ...avoirSoldant, statut: 'a_valider' }], lettrages: lettrage })
    monter(false, ENGAGEMENT)
    await screen.findAllByText(/^Relevés bancaires \d{4}$/)
    expect(screen.queryAllByText(/lettrages? faits? à la main/)).toHaveLength(0)
    expect(screen.queryAllByText(/factures? sans règlement rapproché/)).toHaveLength(0)
    expect(screen.queryAllByText(MONTANT_INTROUVABLE)).toHaveLength(0)
  })

  // Des lettrages lus en partie font paraître ouvertes des pièces soldées, et un lettrage amputé d'une pièce « ne plus
  // tenir » : le silence comme les points de la liste ne prouvent plus rien, et l'écran le dit.
  it('dit que les données sont lues en partie quand les lettrages faits à la main le sont', async () => {
    poser({ ...soldees, lettrages: lettrage, tronquees: ['lettrages_manuels'] })
    monter(false, ENGAGEMENT)
    expect(await screen.findByText(/Les données du dossier n'ont pas pu être lues en entier/)).toBeTruthy()
  })
})

// LIGNE 26.6 : un mouvement du relevé AFFECTÉ à une catégorie est rapproché sans pièce ni échéance,
// et son écriture n'a pas de pièce. Ni l'un ni l'autre n'est un défaut — le point « rapproché sans
// justificatif » et la « piste rompue » crieraient sinon sur chaque encaissement de l'Assurance
// maladie. Ce qui en est un : une écriture qui ne suit plus sa catégorie, et une recette affectée sur
// un dossier assujetti, dont la TVA collectée n'est dans aucune CA3.
describe('ChecklistTab — les mouvements affectés sans justificatif', () => {
  const RECETTES: Categorie = {
    id: 'cat-recettes', dossier_id: null, code: 'ventes_prestations', libelle: 'Ventes / prestations', ordre: 10,
    compte_comptable: '706000', poste_2035: 'Recettes',
  }
  const cpam = (o: Partial<LigneBancaire> = {}) => ligne({ id: 'l-cpam', libelle: 'VIR CPAM', montant: 250, piece_id: null, categorie_id: 'cat-recettes', ...o })
  function ecritureDe(o: Partial<EcritureBrouillon>): EcritureBrouillon {
    return {
      id: 'e1', dossier_id: 'dossier-de-test', piece_id: null, ligne_bancaire_id: 'l-cpam', date: '2026-03-10',
      compte: '706000', libelle: 'VIR CPAM', montant: 250, sens: 'credit', statut: 'proposee',
      immobilisation_id: null, vehicule_id: null, declaration_tva_id: null, cotisation_id: null, ...NON_VALIDEE, created_at: '2026-03-10T00:00:00Z', encaissement_id: null, facture_id: null, ...o,
    }
  }
  const ECRITURE_CPAM = [ecritureDe({ id: 'e1' }), ecritureDe({ id: 'e2', compte: '512000', sens: 'debit' })]

  it('ni orphelin, ni rupture de la piste d’audit, quand son écriture suit sa catégorie', async () => {
    poser({ lignes: [cpam(), ligne({ id: 'a-traiter', statut: 'non_rapprochee', piece_id: null })], categories: [RECETTES], ecritures: ECRITURE_CPAM })
    monter()
    // Ancré sur un point que ce jeu d'essai déclenche forcément.
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(/rapprochés? sans justificatif/)).toHaveLength(0)
    expect(screen.queryAllByText(/piste d'audit rompue/)).toHaveLength(0)
    expect(screen.queryAllByText(/ne suit plus la catégorie/)).toHaveLength(0)
    expect(screen.queryAllByText(/sur un dossier assujetti/)).toHaveLength(0)
  })

  it('compte le mouvement dont l’écriture ne suit plus sa catégorie', async () => {
    poser({ lignes: [cpam()], categories: [{ ...RECETTES, compte_comptable: '706100' }], ecritures: ECRITURE_CPAM })
    monter()
    const point = await screen.findByText(/ne suit plus la catégorie/)
    expect(point.textContent).toMatch(/^1 /)
  })

  it('compte la recette affectée SANS TAUX d’un dossier assujetti — et se tait sur un dossier exonéré', async () => {
    poser({ lignes: [cpam()], categories: [RECETTES], ecritures: ECRITURE_CPAM })
    const { unmount } = monter(true)
    const point = await screen.findByText(/en recette sans taux de TVA, sur un dossier assujetti/)
    expect(point.textContent).toMatch(/^1 /)
    // Le point dit où les trouver : sous le filtre « Rapprochés » de Banque, qui ne s'ouvre pas dessus.
    expect(screen.getByText(/filtre « Rapprochés » : ils portent la pastille « TVA à choisir »/)).toBeTruthy()
    unmount()
    poser({ lignes: [cpam(), ligne({ id: 'a-traiter', statut: 'non_rapprochee', piece_id: null })], categories: [RECETTES], ecritures: ECRITURE_CPAM })
    monter(false)
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(/sur un dossier assujetti/)).toHaveLength(0)
  })

  // Un dossier devenu assujetti APRÈS une validation : la recette d'un exercice validé ne se réaffecte plus — la base
  // le refuse —, donc la réclamer laisserait un point que rien ne lève.
  it('ne réclame pas le taux d’une recette d’un exercice validé, affectée ou ventilée', async () => {
    const ancre = ligne({ id: 'a-traiter', date: '2026-02-01', statut: 'non_rapprochee', piece_id: null })
    const ventile = ligne({ id: 'l-ven', libelle: 'REMISE CB', date: '2025-07-02', montant: 95, piece_id: null, ventilee: true })
    const jeu = {
      lignes: [cpam({ date: '2025-06-10' }), ventile, ancre], categories: [RECETTES], ecritures: [],
      ventilations: [
        { id: 'v1', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'l-ven', categorie_id: 'cat-recettes', part_personnelle: false, montant: 100, taux_tva: null, created_at: '2025-07-03T09:00:00Z' },
        { id: 'v2', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'l-ven', categorie_id: null, part_personnelle: true, montant: -5, taux_tva: null, created_at: '2025-07-03T09:00:00Z' },
      ],
    }
    poser(jeu)
    const { unmount } = monter(true, TRESORERIE, [2025])
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(/sur un dossier assujetti/)).toHaveLength(0)
    unmount()
    // Le garde symétrique : les mêmes recettes, sans exercice validé, se réclament — l'affectée et la ventilée.
    poser(jeu)
    monter(true)
    const point = await screen.findByText(/en recette sans taux de TVA, sur un dossier assujetti/)
    expect(point.textContent).toMatch(/^2 /)
  })

  it('se tait sur une recette affectée AVEC son taux — et attend alors son écriture au hors taxe, TVA à côté', async () => {
    // L'écriture en place est au TTC : avec un taux, l'affectation écrirait le hors taxe et la TVA collectée,
    // donc le mouvement est « à réaffecter » — c'est l'ancre qui prouve que l'écran a fini de lire.
    poser({ lignes: [cpam({ taux_tva: 20 })], categories: [RECETTES], ecritures: ECRITURE_CPAM })
    monter(true)
    const ancre = await screen.findByText(/affectés? dont l’écriture ne suit plus la catégorie/)
    expect(ancre.textContent).toMatch(/^1 /)
    expect(screen.queryAllByText(/sans taux de TVA, sur un dossier assujetti/)).toHaveLength(0)
  })

  it('compte la catégorie sans poste 2035 d’un mouvement affecté', async () => {
    poser({ lignes: [cpam()], categories: [{ ...RECETTES, poste_2035: null }], ecritures: ECRITURE_CPAM })
    monter()
    const point = await screen.findByText(/catégories? sans poste 2035/)
    expect(point.textContent).toMatch(/^1 /)
  })
})

// Un VIREMENT PERSONNEL s'écrit sur le compte du dirigeant depuis le 29/09/2026
// (lib/virementPersonnel.ts). Écrit, il n'est ni un point à traiter ni une rupture de la piste d'audit ;
// classé sans son écriture — tous ceux marqués avant —, il a l'air traité et manque au FEC. Le point le
// dit, et mène à l'onglet Virements, qui les montre et les écrit.
describe('ChecklistTab — les mouvements personnels', () => {
  const perso = () => ligne({
    id: 'l-perso', libelle: 'VIR PERSO', montant: -500, statut: 'ignoree', piece_id: null, prelevement_personnel: true,
  })
  function ecritureDe(o: Partial<EcritureBrouillon>): EcritureBrouillon {
    return {
      id: 'v1', dossier_id: 'dossier-de-test', piece_id: null, ligne_bancaire_id: 'l-perso', date: '2026-03-10',
      compte: '108000', libelle: 'VIR PERSO', montant: 500, sens: 'debit', statut: 'proposee',
      immobilisation_id: null, vehicule_id: null, declaration_tva_id: null, cotisation_id: null, ...NON_VALIDEE, created_at: '2026-03-10T00:00:00Z', encaissement_id: null, facture_id: null, ...o,
    }
  }
  const ecrit = (compte = '108000') => [ecritureDe({ id: 'v1', compte }), ecritureDe({ id: 'v2', compte: '512000', sens: 'credit' })]

  it('compte le virement classé sans son écriture, et mène à l’onglet Virements', async () => {
    const onNavigate = vi.fn()
    poser({ lignes: [perso()] })
    render(<AvecExercicesValides><ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={null} codeNaf={null} ventesParLesFactures={false} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" statutTva="exonere" modele={TRESORERIE} onNavigate={onNavigate} /></AvecExercicesValides>)

    const point = await screen.findByText(/virements? personnels? sans écriture/)
    expect(point.textContent).toMatch(/^1 /)
    screen.getByRole('button', { name: 'Écrire ces virements' }).click()
    expect(onNavigate).toHaveBeenCalledWith('virements')
  })

  it('écrit, il n’est ni un point à traiter ni une rupture de la piste d’audit', async () => {
    // Garde SYMÉTRIQUE : sans lui, « le point compte les virements sans écriture » serait satisfait par
    // un point qui compte TOUS les mouvements personnels.
    poser({ lignes: [perso(), ligne({ id: 'a-traiter', statut: 'non_rapprochee', piece_id: null })], ecritures: ecrit() })
    monter()

    // Ancré sur un point que ce jeu d'essai déclenche forcément.
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(/personnels? sans écriture/)).toHaveLength(0)
    expect(screen.queryAllByText(/piste d'audit rompue/)).toHaveLength(0)
  })

  it('en engagement, l’écriture attendue est sur le compte choisi pour le dirigeant', async () => {
    poser({ lignes: [perso()], ecritures: ecrit('108000') })
    monter(false, ENGAGEMENT)

    const point = await screen.findByText(/personnels? sans écriture/)
    expect(point.textContent).toMatch(/^1 /)
  })
  // Un virement d'un exercice validé ne s'écrit plus — la base le refuse : le réclamer laisserait un point que rien
  // ne lève.
  it('ne réclame pas l’écriture d’un virement d’un exercice validé', async () => {
    const ancre = ligne({ id: 'a-traiter', date: '2026-02-01', statut: 'non_rapprochee', piece_id: null })
    poser({ lignes: [perso(), ancre].map((l) => l.id === 'l-perso' ? { ...l, date: '2025-03-10' } : l) })
    const { unmount } = monter(false, TRESORERIE, [2025])
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(/personnels? sans écriture/)).toHaveLength(0)
    unmount()
    // Le garde symétrique : le même virement, sans exercice validé, se réclame.
    poser({ lignes: [perso(), ancre].map((l) => l.id === 'l-perso' ? { ...l, date: '2025-03-10' } : l) })
    monter()
    expect((await screen.findByText(/personnels? sans écriture/)).textContent).toMatch(/^1 /)
  })
})

// LES ÉCHÉANCES DE COTISATION PAYÉES (lib/cotisationRapprochee.ts). Ce que le module ne peut pas voir : que
// l'écran LISE les échéances avec le relevé et le brouillon, passe le MODE au contrôle, et mène chaque
// point à l'onglet qui sait le traiter.
describe('ChecklistTab — les échéances de cotisation payées', () => {
  const echeance = (o: Partial<CotisationDeclaree> = {}): CotisationDeclaree => ({
    id: 'cot-1', dossier_id: 'dossier-de-test', echeance: '2026-03-05', montant_appele: 100, montant_verse: null,
    montant_csg_crds: 9.7, previsionnel: false, created_at: '2026-01-10T09:00:00Z', paiement_personnel_le: null, ...o,
  })
  const prelevement = (o: Partial<LigneBancaire> = {}) => ligne({
    id: 'l-urssaf', libelle: 'PRLV URSSAF', montant: -100, statut: 'rapprochee', piece_id: null, cotisation_id: 'cot-1', ...o,
  })
  function ecritureDe(o: Partial<EcritureBrouillon>): EcritureBrouillon {
    return {
      id: 'u1', dossier_id: 'dossier-de-test', piece_id: null, ligne_bancaire_id: 'l-urssaf', date: '2026-03-10',
      compte: '646000', libelle: 'PRLV URSSAF', montant: 90.3, sens: 'debit', statut: 'proposee',
      immobilisation_id: null, vehicule_id: null, declaration_tva_id: null, cotisation_id: null, ...NON_VALIDEE, created_at: '2026-03-10T00:00:00Z', encaissement_id: null, facture_id: null, ...o,
    }
  }
  const ecrite = [
    ecritureDe({ id: 'u1' }),
    ecritureDe({ id: 'u2', compte: '108000', montant: 9.7 }),
    ecritureDe({ id: 'u3', compte: '512000', sens: 'credit', montant: 100 }),
  ]

  it('compte l’échéance rapprochée sans son écriture, et mène à l’onglet Cotisations', async () => {
    const onNavigate = vi.fn()
    poser({ lignes: [prelevement()], cotisations: [echeance()] })
    render(<AvecExercicesValides><ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={null} codeNaf={null} ventesParLesFactures={false} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" statutTva="exonere" modele={TRESORERIE} onNavigate={onNavigate} /></AvecExercicesValides>)

    const point = await screen.findByText(/échéances? de cotisation payées? dont l’écriture manque/)
    expect(point.textContent).toMatch(/^1 /)
    screen.getByRole('button', { name: 'Écrire ces échéances' }).click()
    expect(onNavigate).toHaveBeenCalledWith('cotisations')
  })

  it('écrite, elle n’est ni un point, ni un rapprochement sans justificatif, ni une rupture', async () => {
    // Garde SYMÉTRIQUE : sans lui, « le point compte les échéances sans écriture » serait satisfait par un
    // point qui compte toutes les échéances payées.
    poser({
      lignes: [prelevement(), ligne({ id: 'a-traiter', statut: 'non_rapprochee', piece_id: null })],
      cotisations: [echeance()], ecritures: ecrite,
    })
    monter()

    // Ancré sur un point que ce jeu d'essai déclenche forcément.
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(/de cotisation payées?/)).toHaveLength(0)
    expect(screen.queryAllByText(/rapprochés? sans justificatif/)).toHaveLength(0)
    expect(screen.queryAllByText(/piste d'audit rompue/)).toHaveLength(0)
  })

  it('le mode arrive jusqu’au contrôle : en engagement, la CSG-CRDS reste au 646000', async () => {
    // La même écriture — tout au 646000 — est périmée en trésorerie, où la CSG-CRDS passe au 108000, et
    // juste en engagement.
    const toutAu646 = [ecritureDe({ id: 'u1', montant: 100 }), ecritureDe({ id: 'u3', compte: '512000', sens: 'credit', montant: 100 })]
    poser({
      lignes: [prelevement(), ligne({ id: 'a-traiter', statut: 'non_rapprochee', piece_id: null })],
      cotisations: [echeance()], ecritures: toutAu646,
    })
    monter(false, ENGAGEMENT)
    // Ancré sur un point que ce jeu d'essai déclenche forcément.
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(/de cotisation payées?/)).toHaveLength(0)
  })

  it('le même jeu en trésorerie est compté', async () => {
    const toutAu646 = [ecritureDe({ id: 'u1', montant: 100 }), ecritureDe({ id: 'u3', compte: '512000', sens: 'credit', montant: 100 })]
    poser({ lignes: [prelevement()], cotisations: [echeance()], ecritures: toutAu646 })
    monter()
    const point = await screen.findByText(/de cotisation payées? dont l’écriture manque/)
    expect(point.textContent).toMatch(/^1 /)
  })

  it('compte le rapprochement qui ne peut pas s’écrire, et mène à Banque', async () => {
    const onNavigate = vi.fn()
    poser({ lignes: [prelevement({ montant: 100 })], cotisations: [echeance()] })
    render(<AvecExercicesValides><ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={null} codeNaf={null} ventesParLesFactures={false} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" statutTva="exonere" modele={TRESORERIE} onNavigate={onNavigate} /></AvecExercicesValides>)

    const point = await screen.findByText(/rapprochements? d’une échéance de cotisation qui ne (peut|peuvent) pas s’écrire/)
    expect(point.textContent).toMatch(/^1 /)
    // Il n'est pas « à écrire » : « Écrire » échouerait.
    expect(screen.queryAllByText(/de cotisation payées?/)).toHaveLength(0)
    // Et il dit où le trouver : Banque s'ouvre sur les non rapprochés, où il n'est pas.
    expect(screen.getByText('Dans Banque, filtre « Rapprochés » : ils portent la pastille « Ne s’écrit pas ».')).toBeTruthy()
    screen.getByRole('button', { name: 'Annuler ces rapprochements' }).click()
    expect(onNavigate).toHaveBeenCalledWith('banque', undefined, 'rapprochee')
  })

  it('le mode arrive jusqu’aux refus : une CSG-CRDS au-delà du mouvement ne gêne qu’en trésorerie', async () => {
    poser({ lignes: [prelevement()], cotisations: [echeance({ montant_csg_crds: 150 })] })
    monter()
    const refuse = await screen.findByText(/rapprochements? d’une échéance de cotisation qui ne (peut|peuvent) pas s’écrire/)
    expect(refuse.textContent).toMatch(/^1 /)
    cleanup()

    // En engagement elle reste au 646000 : rien n'empêche l'écriture, qui est seulement à écrire.
    poser({ lignes: [prelevement()], cotisations: [echeance({ montant_csg_crds: 150 })] })
    monter(false, ENGAGEMENT)
    await screen.findByText(/de cotisation payées? dont l’écriture manque/)
    expect(screen.queryAllByText(/qui ne peuvent pas s’écrire/)).toHaveLength(0)
  })

  // LIGNE 26.6 (d) : une échéance payée dans un exercice validé ne se réclame plus — la base refuse d'y écrire. Elle se
  // juge à la date du MOUVEMENT qui la paie, celle de son écriture : l'échéance de décembre prélevée en janvier est de
  // l'exercice d'après, et se réclame toujours.
  it('ne réclame plus l’écriture d’une échéance payée dans un exercice validé', async () => {
    poser({
      lignes: [
        prelevement({ id: 'l-mars', date: '2025-03-10', cotisation_id: 'cot-mars' }),
        prelevement({ id: 'l-dec', date: '2026-01-05', cotisation_id: 'cot-dec' }),
      ],
      cotisations: [echeance({ id: 'cot-mars', echeance: '2025-03-05' }), echeance({ id: 'cot-dec', echeance: '2025-12-05' })],
    })
    monter(false, TRESORERIE, [2025])

    const point = await screen.findByText(/échéances? de cotisation payées? dont l’écriture manque/)
    expect(point.textContent).toMatch(/^1 /)
  })

  it('ne compte plus le rapprochement refusé d’un exercice validé : ni le mouvement ni l’échéance n’y changent plus', async () => {
    poser({
      lignes: [
        prelevement({ id: 'l-2025', date: '2025-03-10', montant: 100, cotisation_id: 'cot-2025' }),
        prelevement({ montant: 100 }),
      ],
      cotisations: [echeance({ id: 'cot-2025', echeance: '2025-03-05' }), echeance()],
    })
    monter(false, TRESORERIE, [2025])

    const point = await screen.findByText(/rapprochements? d’une échéance de cotisation qui ne (peut|peuvent) pas s’écrire/)
    expect(point.textContent).toMatch(/^1 /)
  })
})

// LES ÉCHÉANCES D'EMPRUNT (lib/echeanceEmprunt.ts). Ce que le module ne peut pas voir : que l'écran LISE
// les emprunts, borne la réclamation à ce que le relevé couvre, et compte une échéance rapprochée comme un
// mouvement justifié — ni « rapproché sans justificatif », ni rupture de la piste d'audit.
describe('ChecklistTab — les échéances d’emprunt', () => {
  // Échéances le 5 de chaque mois à partir du 5 février 2025.
  const EMPRUNT: Emprunt = {
    id: 'emp-1', dossier_id: 'dossier-de-test', nom: 'Prêt matériel', organisme_preteur: null,
    capital_initial: 12000, taux_annuel: 3.6, date_debut: '2025-01-05', duree_mois: 24, created_at: '2025-01-05T10:00:00Z', updated_at: '2025-01-05T10:00:00Z',
  }
  const echeance2 = (o: Partial<LigneBancaire> = {}) => ligne({
    id: 'l-ech-2', date: '2025-03-06', libelle: 'PRLV ECHEANCE PRET', montant: -540, statut: 'rapprochee', piece_id: null,
    emprunt_id: 'emp-1', emprunt_echeance: 2, emprunt_interets: 34.55, emprunt_assurance: 21.03, ...o,
  })
  // Le relevé couvre du 1er février au 30 avril 2025 : moins la marge laissée au prélèvement, jusqu'au 20.
  const bornes = (fin = '2025-04-30') => [
    ligne({ id: 'debut', date: '2025-02-01', statut: 'non_rapprochee', piece_id: null }),
    ligne({ id: 'fin', date: fin, statut: 'non_rapprochee', piece_id: null }),
  ]
  function ecritureDe(o: Partial<EcritureBrouillon>): EcritureBrouillon {
    return {
      id: 'e', dossier_id: 'dossier-de-test', piece_id: null, ligne_bancaire_id: 'l-ech-2', date: '2025-03-06',
      compte: '512000', libelle: 'PRLV ECHEANCE PRET', montant: 540, sens: 'credit', statut: 'proposee',
      immobilisation_id: null, vehicule_id: null, declaration_tva_id: null, cotisation_id: null, ...NON_VALIDEE, created_at: '2025-03-06T09:00:00Z', encaissement_id: null, facture_id: null, ...o,
    }
  }
  const ecritureDeLEcheance2 = [
    ecritureDe({ id: 'e1', compte: '164000', sens: 'debit', montant: 484.42 }),
    ecritureDe({ id: 'e2', compte: '661100', sens: 'debit', montant: 34.55 }),
    ecritureDe({ id: 'e3', compte: '616800', sens: 'debit', montant: 21.03 }),
    ecritureDe({ id: 'e4' }),
  ]

  it('compte les échéances que le relevé couvre sans qu’aucun mouvement ne les paie, et mène à Banque', async () => {
    const onNavigate = vi.fn()
    // Échéances 1 (5 février), 2 (5 mars, payée) et 3 (5 avril) dans la fenêtre : deux manquent.
    poser({ lignes: [...bornes(), echeance2()], emprunts: [EMPRUNT], ecritures: ecritureDeLEcheance2 })
    render(<AvecExercicesValides><ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={null} codeNaf={null} ventesParLesFactures={false} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" statutTva="exonere" modele={TRESORERIE} onNavigate={onNavigate} /></AvecExercicesValides>)
    const point = await screen.findByText(/échéances? d’emprunt couvertes? par le relevé sans mouvement rapproché/)
    expect(point.textContent).toMatch(/^2 /)
    screen.getByRole('button', { name: 'Rapprocher ces prélèvements' }).click()
    expect(onNavigate).toHaveBeenCalledWith('banque')
  })

  // Les mouvements d'un exercice validé ne se rapprochent plus : une échéance qu'aucun ne paie ne le sera jamais.
  it('ne réclame pas l’échéance d’un exercice validé — celles d’après, si', async () => {
    // Le relevé court du 1er février 2025 au 30 avril 2026 ; 2025 est validé. Sans frontière, quatorze échéances
    // manqueraient (de février 2025 à avril 2026, moins celle de mars payée) ; avec, celles de janvier à avril 2026.
    poser({ lignes: [...bornes('2026-04-30'), echeance2()], emprunts: [EMPRUNT], ecritures: ecritureDeLEcheance2 })
    const { unmount } = monter(false, TRESORERIE, [2025])
    const point = await screen.findByText(/couvertes? par le relevé sans mouvement rapproché/)
    expect(point.textContent).toMatch(/^4 /)
    unmount()
    poser({ lignes: [...bornes('2026-04-30'), echeance2()], emprunts: [EMPRUNT], ecritures: ecritureDeLEcheance2 })
    monter()
    expect((await screen.findByText(/couvertes? par le relevé sans mouvement rapproché/)).textContent).toMatch(/^14 /)
  })

  it('ne réclame pas l’échéance que le relevé ne couvre pas encore — le garde symétrique', async () => {
    // Le relevé s'arrête le 12 avril : moins la marge, il couvre jusqu'au 2 avril, et l'échéance du 5
    // avril n'est pas réclamée. Seule reste la première.
    poser({ lignes: [...bornes('2025-04-12'), echeance2()], emprunts: [EMPRUNT], ecritures: ecritureDeLEcheance2 })
    monter()
    const point = await screen.findByText(/couvertes? par le relevé sans mouvement rapproché/)
    expect(point.textContent).toMatch(/^1 /)
  })

  // L'autre borne de la fenêtre : avant le premier mouvement importé, rien n'a été importé, donc rien ne
  // se réclame. Le relevé couvre ici d'avril à juin 2025 : les échéances de février et de mars tombent
  // avant lui, celles d'avril, mai et juin dedans — et aucune n'est payée.
  it('ne réclame pas les échéances d’avant le premier relevé importé', async () => {
    poser({
      lignes: [
        ligne({ id: 'debut', date: '2025-04-01', statut: 'non_rapprochee', piece_id: null }),
        ligne({ id: 'fin', date: '2025-06-30', statut: 'non_rapprochee', piece_id: null }),
      ],
      emprunts: [EMPRUNT], ecritures: [],
    })
    monter()
    const point = await screen.findByText(/couvertes? par le relevé sans mouvement rapproché/)
    expect(point.textContent).toMatch(/^3 /)
  })

  it('une échéance rapprochée et écrite n’est ni un point, ni un rapprochement sans justificatif, ni une rupture', async () => {
    poser({ lignes: [ligne({ id: 'a-traiter', date: '2025-03-01', statut: 'non_rapprochee', piece_id: null }), echeance2()], emprunts: [EMPRUNT], ecritures: ecritureDeLEcheance2 })
    monter()
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(/d’emprunt dont l’écriture ne suit plus/)).toHaveLength(0)
    expect(screen.queryAllByText(/rapprochés? sans justificatif/)).toHaveLength(0)
    expect(screen.queryAllByText(/piste d'audit rompue/)).toHaveLength(0)
  })

  it('compte l’échéance dont l’écriture ne suit plus le découpage', async () => {
    poser({ lignes: [echeance2()], emprunts: [EMPRUNT], ecritures: ecritureDeLEcheance2.map((e) => e.compte === '661100' ? { ...e, montant: 30 } : e) })
    monter()
    const point = await screen.findByText(/échéances? d’emprunt dont l’écriture ne suit plus le découpage/)
    expect(point.textContent).toMatch(/^1 /)
  })

  it('une lecture partielle des emprunts allume le bandeau : le silence du point ne prouve plus rien', async () => {
    poser({ lignes: [...bornes(), echeance2()], emprunts: [EMPRUNT], ecritures: ecritureDeLEcheance2, tronquees: ['emprunts'] })
    monter()
    expect(await screen.findByText(/n'ont pas pu être lu/)).toBeTruthy()
  })
})

// UN MOUVEMENT VENTILÉ SUR PLUSIEURS COMPTES (lib/ventilationBanque.ts). Écrit selon ses parts, il n'est ni
// un « rapproché sans justificatif » ni une rupture de la piste d'audit. Ce qui en est un point : une
// écriture qui ne suit plus ses parts (le compte d'une catégorie a changé depuis), des parts qui ne font
// plus le mouvement, et une part de recettes sur un dossier assujetti — dont la TVA n'est dans aucune CA3.
// Ce que le module ne peut pas voir : que l'écran LISE les parts, et se taise sur une lecture partielle.
describe('ChecklistTab — les mouvements ventilés sur plusieurs comptes', () => {
  const TELEPHONE: Categorie = {
    id: 'cat-tel', dossier_id: null, code: 'telephone', libelle: 'Téléphone', ordre: 40,
    compte_comptable: '626000', poste_2035: 'Frais postaux et de télécommunications',
  }
  const RECETTES: Categorie = {
    id: 'cat-recettes', dossier_id: null, code: 'ventes_prestations', libelle: 'Ventes / prestations', ordre: 10,
    compte_comptable: '706000', poste_2035: 'Recettes',
  }
  const ventile = (o: Partial<LigneBancaire> = {}) => ligne({
    id: 'l-v', libelle: 'PRLV OPERATEUR', montant: -120, piece_id: null, ventilee: true, id_externe: null, ...o,
  })
  function part(id: string, categorieId: string | null, montant: number): VentilationBancaire {
    return {
      id, dossier_id: 'dossier-de-test', ligne_bancaire_id: 'l-v', categorie_id: categorieId,
      part_personnelle: categorieId === null, montant, taux_tva: null, created_at: '2026-03-10T00:00:00Z',
    }
  }
  const PARTS = [part('v1', 'cat-tel', -84), part('v2', null, -36)]
  function ecritureDe(o: Partial<EcritureBrouillon>): EcritureBrouillon {
    return {
      id: 'e1', dossier_id: 'dossier-de-test', piece_id: null, ligne_bancaire_id: 'l-v', date: '2026-03-10',
      compte: '626000', libelle: 'PRLV OPERATEUR', montant: 84, sens: 'debit', statut: 'proposee',
      immobilisation_id: null, vehicule_id: null, declaration_tva_id: null, cotisation_id: null, ...NON_VALIDEE, created_at: '2026-03-10T00:00:00Z', encaissement_id: null, facture_id: null, ...o,
    }
  }
  const ECRITURE = [
    ecritureDe({ id: 'e1' }),
    ecritureDe({ id: 'e2', compte: '108000', montant: 36 }),
    ecritureDe({ id: 'e3', compte: '512000', montant: 120, sens: 'credit' }),
  ]
  const aTraiter = () => ligne({ id: 'a-traiter', statut: 'non_rapprochee', piece_id: null })

  it('écrit selon ses parts, il n’est ni un point, ni un rapprochement sans justificatif, ni une rupture', async () => {
    poser({ lignes: [ventile(), aTraiter()], categories: [TELEPHONE], ecritures: ECRITURE, ventilations: PARTS })
    monter()
    // Ancré sur un point que ce jeu d'essai déclenche forcément.
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(/rapprochés? sans justificatif/)).toHaveLength(0)
    expect(screen.queryAllByText(/piste d'audit rompue/)).toHaveLength(0)
    expect(screen.queryAllByText(/ventilés?/)).toHaveLength(0)
  })

  it('compte le mouvement dont l’écriture ne suit plus les parts, et mène à Écritures', async () => {
    const onNavigate = vi.fn()
    poser({ lignes: [ventile()], categories: [{ ...TELEPHONE, compte_comptable: '626100' }], ecritures: ECRITURE, ventilations: PARTS })
    render(<AvecExercicesValides><ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={null} codeNaf={null} ventesParLesFactures={false} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" statutTva="exonere" modele={TRESORERIE} onNavigate={onNavigate} /></AvecExercicesValides>)
    const point = await screen.findByText(/ventilés? dont l’écriture ne suit plus les parts/)
    expect(point.textContent).toMatch(/^1 /)
    screen.getByRole('button', { name: 'Réécrire ces ventilations' }).click()
    expect(onNavigate).toHaveBeenCalledWith('ecritures')
  })

  it('compte le mouvement dont les parts ne font plus le mouvement, et mène à Banque', async () => {
    const onNavigate = vi.fn()
    poser({ lignes: [ventile()], categories: [TELEPHONE], ecritures: ECRITURE, ventilations: [part('v1', 'cat-tel', -84), part('v2', null, -30)] })
    render(<AvecExercicesValides><ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={null} codeNaf={null} ventesParLesFactures={false} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" statutTva="exonere" modele={TRESORERIE} onNavigate={onNavigate} /></AvecExercicesValides>)
    const point = await screen.findByText(/ventilés? dont les parts ne font plus le mouvement/)
    expect(point.textContent).toMatch(/^1 /)
    screen.getByRole('button', { name: 'Modifier ou annuler ces ventilations' }).click()
    // Sur « Rapprochés », où ce mouvement rapproché se voit ; « Non rapprochés », le filtre d'hier, ne le montrait pas (VUE-Q3,
    // relecture adverse du 12/12/2026).
    expect(onNavigate).toHaveBeenCalledWith('banque', undefined, 'rapprochee')
    // Une ventilation incohérente ne se compte pas en plus comme une écriture à réécrire : on ne sait pas
    // ce qu'elle devrait porter.
    expect(screen.queryAllByText(/ne suit plus les parts/)).toHaveLength(0)
  })

  it('se tait sur des parts lues en partie, et le bandeau dit pourquoi', async () => {
    poser({ lignes: [ventile(), aTraiter()], categories: [TELEPHONE], ecritures: ECRITURE, ventilations: [PARTS[0]], tronquees: ['ventilations_bancaires'] })
    monter()
    await screen.findByText(/Les données du dossier/)
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(/ne font plus le mouvement/)).toHaveLength(0)
    expect(screen.queryAllByText(/ne suit plus les parts/)).toHaveLength(0)
  })

  it('compte la part de recettes SANS TAUX d’un dossier assujetti — et se tait sur un dossier exonéré', async () => {
    const encaissement = ventile({ libelle: 'REMISE CB', montant: 4950 })
    const parts = [part('v1', 'cat-recettes', 5000), part('v2', 'cat-tel', -50)]
    poser({ lignes: [encaissement], categories: [RECETTES, TELEPHONE], ventilations: parts })
    const { unmount } = monter(true)
    const point = await screen.findByText(/en recette sans taux de TVA, sur un dossier assujetti/)
    expect(point.textContent).toMatch(/^1 /)
    unmount()
    // Le garde symétrique : la part de recette porte son taux. Sans écriture posée, le mouvement est « à
    // réécrire » — l'ancre qui prouve que l'écran a fini de lire.
    poser({ lignes: [encaissement], categories: [RECETTES, TELEPHONE], ventilations: [{ ...parts[0], taux_tva: 20 }, parts[1]] })
    const second = monter(true)
    await screen.findByText(/ventilés? dont l’écriture ne suit plus les parts/)
    expect(screen.queryAllByText(/sans taux de TVA, sur un dossier assujetti/)).toHaveLength(0)
    second.unmount()
    poser({ lignes: [encaissement, aTraiter()], categories: [RECETTES, TELEPHONE], ventilations: parts })
    monter(false)
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(/sur un dossier assujetti/)).toHaveLength(0)
  })

  it('sur un dossier assujetti, la part de recette écrite avec sa TVA suit ses parts', async () => {
    // L'écriture que la base a vérifiée : la recette au hors taxe, la TVA collectée à côté. Comparée à une
    // écriture attendue sans TVA — le statut du dossier oublié —, elle serait « à réécrire » à tort.
    const encaissement = ventile({ libelle: 'REMISE CB', montant: 4950 })
    const parts = [{ ...part('v1', 'cat-recettes', 5000), taux_tva: 20 }, part('v2', 'cat-tel', -50)]
    const ecritures = [
      ecritureDe({ id: 'e1', compte: '706000', libelle: 'REMISE CB', montant: 4166.67, sens: 'credit' }),
      ecritureDe({ id: 'e2', compte: '445710', libelle: 'REMISE CB', montant: 833.33, sens: 'credit' }),
      ecritureDe({ id: 'e3', compte: '626000', libelle: 'REMISE CB', montant: 50 }),
      ecritureDe({ id: 'e4', compte: '512000', libelle: 'REMISE CB', montant: 4950 }),
    ]
    poser({ lignes: [encaissement, aTraiter()], categories: [RECETTES, TELEPHONE], ecritures, ventilations: parts })
    monter(true)
    // Ancré sur un point que ce jeu d'essai déclenche forcément.
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(/ne suit plus les parts/)).toHaveLength(0)
    expect(screen.queryAllByText(/sur un dossier assujetti/)).toHaveLength(0)
  })

  it('compte la catégorie sans poste 2035 qu’une part désigne', async () => {
    poser({ lignes: [ventile()], categories: [{ ...TELEPHONE, poste_2035: null }], ecritures: ECRITURE, ventilations: PARTS })
    monter()
    const point = await screen.findByText(/catégories? sans poste 2035/)
    expect(point.textContent).toMatch(/^1 /)
  })
})

// UN VIREMENT QUI RÈGLE PLUSIEURS PIÈCES (ligne 26). Ses parts sont des paiements de leurs pièces : le contrôle
// des écritures les attend comme des rapprochements simples, et deux points de cette liste en dépendent — une
// part qui ne justifie plus rien, une pièce payée plus que son montant.
describe('ChecklistTab — les virements qui règlent plusieurs pièces', () => {
  const ACHATS: Categorie = {
    id: 'cat-achats', dossier_id: null, code: 'achats', libelle: 'Achats', ordre: 20,
    compte_comptable: '606100', poste_2035: 'Achats',
  }
  const A = piece({ id: 'pa', statut: 'validee', tiers: 'ALPHA', montant_ttc: 300, date_piece: '2026-02-20', categorie_id: 'cat-achats' })
  const B = piece({ id: 'pb', statut: 'validee', tiers: 'BETA', montant_ttc: 200, date_piece: '2026-02-25', categorie_id: 'cat-achats' })
  const groupe = (o: Partial<LigneBancaire> = {}) => ligne({
    id: 'l-g', libelle: 'VIR FOURNISSEURS', montant: -500, piece_id: null, reglement_groupe: true, ...o,
  })
  const part = (id: string, pieceId: string | null, montant: number, ligneId = 'l-g'): ReglementGroupe => ({
    id, dossier_id: 'dossier-de-test', ligne_bancaire_id: ligneId, piece_id: pieceId, montant, created_at: '2026-03-10T00:00:00Z',
  })
  const PARTS = [part('g1', 'pa', -300), part('g2', 'pb', -200)]
  function ecritureDe(o: Partial<EcritureBrouillon>): EcritureBrouillon {
    return {
      id: 'e1', dossier_id: 'dossier-de-test', piece_id: 'pa', ligne_bancaire_id: null, date: '2026-03-10',
      compte: '606100', libelle: 'ALPHA', montant: 300, sens: 'debit', statut: 'proposee',
      immobilisation_id: null, vehicule_id: null, declaration_tva_id: null, cotisation_id: null, ...NON_VALIDEE, created_at: '2026-03-10T00:00:00Z', encaissement_id: null, facture_id: null, ...o,
    }
  }
  // Chaque pièce, réglée entière par sa part, porte sa charge à la date du virement et une contrepartie de
  // banque au montant de sa part.
  const ECRITURES = [
    ecritureDe({ id: 'ea', piece_id: 'pa' }),
    ecritureDe({ id: 'ea-b', piece_id: 'pa', compte: '512000', sens: 'credit', ligne_bancaire_id: 'l-g' }),
    ecritureDe({ id: 'eb', piece_id: 'pb', libelle: 'BETA', montant: 200 }),
    ecritureDe({ id: 'eb-b', piece_id: 'pb', libelle: 'BETA', montant: 200, compte: '512000', sens: 'credit', ligne_bancaire_id: 'l-g' }),
  ]
  const aTraiter = () => ligne({ id: 'a-traiter', statut: 'non_rapprochee', piece_id: null })

  it('réglé et écrit, il n’est ni un point, ni un rapprochement sans justificatif, ni une écriture à régénérer', async () => {
    poser({ validees: [A, B], lignes: [groupe(), aTraiter()], categories: [ACHATS], ecritures: ECRITURES, reglements: PARTS })
    monter()
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(/à régénérer/)).toHaveLength(0)
    expect(screen.queryAllByText(/rapprochés? sans justificatif/)).toHaveLength(0)
    expect(screen.queryAllByText(/piste d'audit rompue/)).toHaveLength(0)
    expect(screen.queryAllByText(/virements? groupés?/)).toHaveLength(0)
    expect(screen.queryAllByText(/payées? plus que (son|leur) montant/)).toHaveLength(0)
    // Réglées par leur part : leur montant n'est pas « introuvable » dans le relevé, ni la pièce sans paiement.
    expect(screen.queryAllByText(/ne correspond à aucun mouvement bancaire/)).toHaveLength(0)
  })

  it('compte le virement dont une part ne justifie plus rien, et mène à Banque', async () => {
    const onNavigate = vi.fn()
    poser({ validees: [A], lignes: [groupe()], categories: [ACHATS], reglements: [part('g1', 'pa', -300), part('g2', null, -200)] })
    render(<AvecExercicesValides><ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={null} codeNaf={null} ventesParLesFactures={false} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" statutTva="exonere" modele={TRESORERIE} onNavigate={onNavigate} /></AvecExercicesValides>)
    const point = await screen.findByText(/virements? groupés? dont une part ne justifie plus rien/)
    expect(point.textContent).toMatch(/^1 /)
    screen.getByRole('button', { name: 'Régler de nouveau ou annuler ces virements' }).click()
    // Sur « Rapprochés », où ce mouvement rapproché se voit ; « Non rapprochés », le filtre d'hier, ne le montrait pas (VUE-Q3,
    // relecture adverse du 12/12/2026).
    expect(onNavigate).toHaveBeenCalledWith('banque', undefined, 'rapprochee')
  })

  // Une pièce supprimée ET une part dont le montant ne tombe plus juste : deux raisons, un seul virement à
  // reprendre. Compté par raison, le point annoncerait deux virements là où il n'y en a qu'un.
  it('compte par MOUVEMENT, pas par raison', async () => {
    poser({ validees: [A], lignes: [groupe()], categories: [ACHATS], reglements: [part('g1', 'pa', -300), part('g2', null, -150)] })
    monter()
    const point = await screen.findByText(/virements? groupés? dont une part ne justifie plus rien/)
    expect(point.textContent).toMatch(/^1 /)
  })

  it('se tait sur des parts lues en partie, et le bandeau dit pourquoi', async () => {
    poser({
      validees: [A], lignes: [groupe(), aTraiter()], categories: [ACHATS], reglements: [part('g1', 'pa', -300)],
      tronquees: ['reglements_groupes'],
    })
    monter()
    await screen.findByText(/Les données du dossier/)
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(/virements? groupés?/)).toHaveLength(0)
  })

  it('compte la pièce payée deux fois — un rapprochement et la part d’un virement groupé', async () => {
    poser({
      validees: [A, B],
      lignes: [groupe(), ligne({ id: 'l-a', libelle: 'PRLV ALPHA', montant: -300, piece_id: 'pa' })],
      categories: [ACHATS], reglements: PARTS,
    })
    monter()
    const point = await screen.findByText(/payées? plus que (son|leur) montant/)
    expect(point.textContent).toMatch(/^1 /)
  })
})

// LIGNE 26.7 : LES MOUVEMENTS IGNORÉS NE SONT PAS AU FEC (lib/controles.ts), et un mouvement écrit sur un compte de bilan
// dont l'écriture ne suit plus le compte est une erreur (lib/compteDeBilan.ts). Ce que les modules ne voient pas : que
// l'écran LISE l'ouverture et les exercices validés pour les ignorés, se taise sur une ouverture lue à moitié, et que
// chaque point mène à l'onglet qui sait le traiter.
describe('ChecklistTab — les mouvements ignorés et les comptes de bilan', () => {
  const ANCRE = ligne({ id: 'a-traiter', statut: 'non_rapprochee', piece_id: null })
  const ignore = (o: Partial<LigneBancaire> = {}) =>
    ligne({ id: 'ig1', statut: 'ignoree', piece_id: null, libelle: 'VIR EN DOUBLE', montant: -120, ...o })
  const POINT = /mouvements? ignorés?, absents? du FEC/
  const OUVERTURE: ANouveau = {
    id: 'an1', dossier_id: 'dossier-de-test', date: '2026-01-01', compte: '512000', compte_origine: '512000',
    libelle: 'Banque', sens: 'debit', montant: 1000, source_nom: 'balance.csv', source_empreinte: 'e', ...A_NOUVEAU_NON_VALIDE,
    created_at: '2026-01-05T09:00:00Z',
  }
  const surBilan = () => ligne({ id: 'l-b', piece_id: null, compte_bilan: '580000', libelle: 'VIR VERS LIVRET A', montant: -1000 })
  function ecritureDe(o: Partial<EcritureBrouillon>): EcritureBrouillon {
    return {
      id: 'b1', dossier_id: 'dossier-de-test', piece_id: null, ligne_bancaire_id: 'l-b', date: '2026-03-10',
      compte: '580000', libelle: 'VIR VERS LIVRET A', montant: 1000, sens: 'debit', statut: 'proposee',
      immobilisation_id: null, vehicule_id: null, declaration_tva_id: null, cotisation_id: null, ...NON_VALIDEE, created_at: '2026-03-10T00:00:00Z', encaissement_id: null, facture_id: null, ...o,
    }
  }

  it('compte les mouvements ignorés, dit ce qu’ils emportent, et mène à Banque', async () => {
    const onNavigate = vi.fn()
    poser({ lignes: [ignore(), ignore({ id: 'ig2', montant: 300 })] })
    render(<AvecExercicesValides><ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={null} codeNaf={null} ventesParLesFactures={false} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" statutTva="exonere" modele={TRESORERIE} onNavigate={onNavigate} /></AvecExercicesValides>)

    const point = await screen.findByText(POINT)
    expect(point.textContent).toMatch(/^2 /)
    // « Attention », pas « erreur » : un doublon reste ignoré à juste titre.
    expect(point.closest('.check-ligne')!.querySelector('.check-dot')!.className).toContain('check-attention')
    expect(screen.getByText(/Dans Banque, filtre « Ignorés » : 300,00\s€ encaissés et 120,00\s€ payés\. Un doublon reste ignoré/)).toBeTruthy()
    screen.getByRole('button', { name: 'Voir les mouvements ignorés' }).click()
    expect(onNavigate).toHaveBeenCalledWith('banque', undefined, 'ignoree')
  })

  it('ne compte ni un mouvement personnel, ni un mouvement antérieur à l’ouverture', async () => {
    poser({ lignes: [ANCRE, ignore({ prelevement_personnel: true }), ignore({ id: 'ig-avant', date: '2025-12-20' })], aNouveaux: [OUVERTURE] })
    monter()
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(POINT)).toHaveLength(0)
  })

  it('se tait quand l’ouverture est lue à moitié, plutôt que de réclamer un mouvement repris', async () => {
    poser({ lignes: [ANCRE, ignore({ date: '2025-12-20' })], aNouveaux: [OUVERTURE], tronquees: ['a_nouveaux'] })
    const { unmount } = monter()
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(POINT)).toHaveLength(0)
    unmount()
    // Le garde symétrique : sans ouverture, le même mouvement se compte.
    poser({ lignes: [ANCRE, ignore({ date: '2025-12-20' })] })
    monter()
    expect((await screen.findByText(POINT)).textContent).toMatch(/^1 /)
  })

  it('ne compte pas un mouvement d’un exercice validé, que plus rien ne réécrit', async () => {
    poser({ lignes: [ANCRE, ignore({ date: '2025-03-10' })] })
    const { unmount } = monter(false, TRESORERIE, [2025])
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(POINT)).toHaveLength(0)
    unmount()
    poser({ lignes: [ANCRE, ignore({ date: '2025-03-10' })] })
    monter()
    expect((await screen.findByText(POINT)).textContent).toMatch(/^1 /)
  })

  it('un mouvement écrit sur un compte de bilan sans son écriture est une erreur, qui mène à Écritures', async () => {
    const onNavigate = vi.fn()
    poser({ lignes: [surBilan()] })
    render(<AvecExercicesValides><ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={null} codeNaf={null} ventesParLesFactures={false} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" statutTva="exonere" modele={TRESORERIE} onNavigate={onNavigate} /></AvecExercicesValides>)

    const point = await screen.findByText(/écrits? sur un compte de bilan dont l’écriture ne suit plus le compte/)
    expect(point.textContent).toMatch(/^1 /)
    expect(point.closest('.check-ligne')!.querySelector('.check-dot')!.className).toContain('check-manque')
    screen.getByRole('button', { name: 'Réécrire ces mouvements' }).click()
    expect(onNavigate).toHaveBeenCalledWith('ecritures')
  })

  // Un exercice validé ne se réécrit plus : la base refuserait, donc la Checklist ne le réclame pas.
  it('ne réclame pas la réécriture d’un mouvement d’un exercice validé', async () => {
    const bilan2025 = { ...surBilan(), date: '2025-03-10' }
    const POINT_BILAN = /sur un compte de bilan dont l’écriture/
    poser({ lignes: [ANCRE, bilan2025] })
    const { unmount } = monter(false, TRESORERIE, [2025])
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(POINT_BILAN)).toHaveLength(0)
    unmount()
    // Le garde symétrique : l'exercice ouvert, le même mouvement se réclame.
    poser({ lignes: [ANCRE, bilan2025] })
    monter()
    expect((await screen.findByText(POINT_BILAN)).textContent).toMatch(/^1 /)
  })

  // Garde SYMÉTRIQUE : écrit, il n'est ni un point à traiter, ni une rupture de la piste d'audit, ni un mouvement
  // « rapproché sans justificatif ».
  it('écrit, il n’est ni un point à traiter ni une rupture de la piste d’audit', async () => {
    poser({
      lignes: [ANCRE, surBilan()],
      ecritures: [ecritureDe({ id: 'b1' }), ecritureDe({ id: 'b2', compte: '512000', sens: 'credit' })],
    })
    monter()
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(/sur un compte de bilan dont l’écriture/)).toHaveLength(0)
    expect(screen.queryAllByText(/piste d'audit rompue/i)).toHaveLength(0)
    expect(screen.queryAllByText(/rapprochés? sans justificatif/)).toHaveLength(0)
  })
})

// LIGNE 26.8 : LA TVA LIQUIDÉE ET PAYÉE (lib/liquidationTva.ts). Trois points : une liquidation qui ne suit plus ce que
// sa déclaration a enregistré, un paiement dont l'écriture ne suit plus son mouvement — défensifs, la base les écrit
// ensemble —, et les périodes dont la déclaration manque, une fois son échéance passée. Ce qui se joue ici est le
// câblage : la lecture des déclarations, le régime du dossier, la frontière de validation, l'ouverture, et les lectures
// partielles qui font taire le dernier.
describe('ChecklistTab — la TVA liquidée et payée', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-10-06T10:00:00')) })
  afterEach(() => { vi.useRealTimers() })

  const ANCRE = ligne({ id: 'a-traiter', statut: 'non_rapprochee', piece_id: null, date: '2026-01-10' })
  const RETARD = /périodes? de TVA dont la déclaration n’est pas enregistrée/
  function declaration(o: Partial<DeclarationTva> = {}): DeclarationTva {
    return {
      id: 'decl-t1', dossier_id: 'dossier-de-test', periode_debut: '2026-01-01', periode_fin: '2026-03-31', tva_declaree: 79,
      credit_anterieur: 0, remboursement_demande: 0, date_declaration: '2026-04-15', notes: null, created_at: '2026-04-15T10:00:00Z',
      cases: { l16: 100, l19: 0, l20: 21, l21: 0, l22: 0, l23: 21, l25: 0, l26: 0, l27: 0, l28: 79, l32: 79 },
      tva_collectee: 100.40, tva_deductible: 20.60, tva_deductible_immobilisations: 0, ...o,
    }
  }
  function ecritureTva(o: Partial<EcritureBrouillon>): EcritureBrouillon {
    return {
      id: 'lq', dossier_id: 'dossier-de-test', piece_id: null, ligne_bancaire_id: null, date: '2026-03-31',
      compte: '445710', libelle: 'CA3 1er trimestre 2026', montant: 100.40, sens: 'debit', statut: 'proposee',
      immobilisation_id: null, vehicule_id: null, declaration_tva_id: 'decl-t1', cotisation_id: null, ...NON_VALIDEE, created_at: '2026-04-15T10:00:00Z', encaissement_id: null, facture_id: null, ...o,
    }
  }
  const LIQUIDATION = [
    ecritureTva({ id: 'lq1' }),
    ecritureTva({ id: 'lq2', compte: '445660', sens: 'credit', montant: 20.60 }),
    ecritureTva({ id: 'lq3', compte: '445510', sens: 'credit', montant: 79 }),
    ecritureTva({ id: 'lq4', compte: '758000', sens: 'credit', montant: 0.80 }),
  ]
  const prelevement = (o: Partial<LigneBancaire> = {}) => ligne({
    id: 'l-tva', date: '2026-04-28', libelle: 'PRLV SEPA DGFIP TVA', montant: -79, piece_id: null, declaration_tva_id: 'decl-t1', ...o,
  })
  const PAIEMENT = [
    ecritureTva({ id: 'pt1', declaration_tva_id: null, ligne_bancaire_id: 'l-tva', date: '2026-04-28', compte: '512000', sens: 'credit', montant: 79, libelle: 'PRLV SEPA DGFIP TVA' }),
    ecritureTva({ id: 'pt2', declaration_tva_id: null, ligne_bancaire_id: 'l-tva', date: '2026-04-28', compte: '445510', sens: 'debit', montant: 79, libelle: 'PRLV SEPA DGFIP TVA' }),
  ]
  // Les deuxième et troisième trimestres sont déclarés : seul le premier compte, quand il manque.
  const SUIVANTES = [
    declaration({ id: 'decl-t2', periode_debut: '2026-04-01', periode_fin: '2026-06-30', cases: null, tva_collectee: null, tva_deductible: null, tva_deductible_immobilisations: null }),
    declaration({ id: 'decl-t3', periode_debut: '2026-07-01', periode_fin: '2026-09-30', cases: null, tva_collectee: null, tva_deductible: null, tva_deductible_immobilisations: null }),
  ]

  it('une liquidation et un paiement conformes ne sont pas des points, ni des ruptures', async () => {
    poser({ lignes: [ANCRE, prelevement()], declarations: [declaration(), ...SUIVANTES], ecritures: [...LIQUIDATION, ...PAIEMENT] })
    monter(true)
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(/écriture de liquidation/)).toHaveLength(0)
    expect(screen.queryAllByText(/remboursements? de TVA dont l’écriture/)).toHaveLength(0)
    expect(screen.queryAllByText(RETARD)).toHaveLength(0)
    expect(screen.queryAllByText(/piste d'audit rompue/i)).toHaveLength(0)
    expect(screen.queryAllByText(/rapprochés? sans justificatif/)).toHaveLength(0)
  })

  it('une liquidation qui ne suit plus sa déclaration est une erreur, qui mène à Écritures', async () => {
    const onNavigate = vi.fn()
    poser({ lignes: [ANCRE], declarations: [declaration(), ...SUIVANTES], ecritures: LIQUIDATION.slice(0, 3) })
    render(<AvecExercicesValides><ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={null} codeNaf={null} ventesParLesFactures={false} dossierId="dossier-de-test" assujettiTva periodiciteTva="trimestrielle" statutTva="exonere" modele={TRESORERIE} onNavigate={onNavigate} /></AvecExercicesValides>)
    const point = await screen.findByText(/déclarations? de TVA dont l’écriture de liquidation manque ou ne suit plus la déclaration/)
    expect(point.textContent).toMatch(/^1 /)
    expect(point.closest('.check-ligne')!.querySelector('.check-dot')!.className).toContain('check-manque')
    screen.getByRole('button', { name: 'Réécrire ces liquidations' }).click()
    expect(onNavigate).toHaveBeenCalledWith('ecritures')
  })

  it('un paiement dont l’écriture ne suit plus le mouvement est une erreur, qui mène à Écritures', async () => {
    const onNavigate = vi.fn()
    poser({ lignes: [ANCRE, prelevement()], declarations: [declaration(), ...SUIVANTES], ecritures: [...LIQUIDATION, ...PAIEMENT.map((e) => ({ ...e, montant: 70 }))] })
    render(<AvecExercicesValides><ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={null} codeNaf={null} ventesParLesFactures={false} dossierId="dossier-de-test" assujettiTva periodiciteTva="trimestrielle" statutTva="exonere" modele={TRESORERIE} onNavigate={onNavigate} /></AvecExercicesValides>)
    const point = await screen.findByText(/paiements? ou remboursements? de TVA dont l’écriture ne suit plus le mouvement/)
    expect(point.textContent).toMatch(/^1 /)
    screen.getByRole('button', { name: 'Réécrire ces paiements' }).click()
    expect(onNavigate).toHaveBeenCalledWith('ecritures')
  })

  // Un exercice validé ne se réécrit plus : la base refuserait, donc la Checklist ne le réclame pas.
  it('ne réclame rien d’un exercice validé — le garde symétrique, si', async () => {
    const valides = [...LIQUIDATION.slice(0, 3), ...PAIEMENT.map((e) => ({ ...e, montant: 70 }))]
    poser({ lignes: [ANCRE, prelevement()], declarations: [declaration(), ...SUIVANTES], ecritures: valides })
    const { unmount } = monter(true, TRESORERIE, [2026])
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(/écriture de liquidation/)).toHaveLength(0)
    expect(screen.queryAllByText(/remboursements? de TVA dont l’écriture/)).toHaveLength(0)
    unmount()
    poser({ lignes: [ANCRE, prelevement()], declarations: [declaration(), ...SUIVANTES], ecritures: valides })
    monter(true)
    expect(await screen.findByText(/écriture de liquidation manque/)).toBeTruthy()
    expect(screen.getByText(/remboursements? de TVA dont l’écriture/)).toBeTruthy()
  })

  it('compte les périodes dont la déclaration manque une fois leur échéance passée, les nomme, et mène à l’onglet TVA', async () => {
    const onNavigate = vi.fn()
    // Ni le troisième trimestre, fini le 30 septembre : sa CA3 se dépose en octobre.
    poser({ lignes: [ANCRE], declarations: [declaration()] })
    render(<AvecExercicesValides><ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={null} codeNaf={null} ventesParLesFactures={false} dossierId="dossier-de-test" assujettiTva periodiciteTva="trimestrielle" statutTva="exonere" modele={TRESORERIE} onNavigate={onNavigate} /></AvecExercicesValides>)
    const point = await screen.findByText(RETARD)
    expect(point.textContent).toMatch(/^1 /)
    expect(point.closest('.check-ligne')!.querySelector('.check-dot')!.className).toContain('check-attention')
    expect(screen.getByText(/^2e trimestre 2026\. Une CA3 déposée ailleurs s’enregistre dans l’onglet TVA/)).toBeTruthy()
    screen.getByRole('button', { name: 'Préparer ces déclarations' }).click()
    expect(onNavigate).toHaveBeenCalledWith('tva')
  })

  it('suit le régime du dossier : mensuel, chaque mois compte', async () => {
    poser({ lignes: [ANCRE], declarations: [declaration()] })
    monter(true, TRESORERIE, [], 'mensuelle')
    const point = await screen.findByText(RETARD)
    // D'avril à août : septembre se dépose en octobre.
    expect(point.textContent).toMatch(/^5 /)
    expect(screen.getByText(/^avril 2026, mai 2026, juin 2026, juillet 2026, août 2026\. /)).toBeTruthy()
  })

  it('se tait sur un dossier non assujetti, ou des déclarations lues en partie, ou une ouverture lue à moitié', async () => {
    poser({ lignes: [ANCRE], declarations: [declaration()] })
    const premier = monter(false)
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(RETARD)).toHaveLength(0)
    premier.unmount()

    poser({ lignes: [ANCRE], declarations: [declaration()], tronquees: ['declarations_tva'] })
    const second = monter(true)
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(RETARD)).toHaveLength(0)
    // Et le bandeau dit que le silence des points ne prouve plus rien.
    expect(screen.getByText(/n'ont pas pu être lues en entier/)).toBeTruthy()
    second.unmount()

    poser({ lignes: [ANCRE], declarations: [declaration()], tronquees: ['a_nouveaux'] })
    monter(true)
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(RETARD)).toHaveLength(0)
  })

  it('ni les périodes d’avant l’ouverture, ni celles d’un exercice validé, ni d’une année sans activité', async () => {
    const ouverture: ANouveau = {
      id: 'an1', dossier_id: 'dossier-de-test', date: '2026-07-01', compte: '512000', compte_origine: '512000',
      libelle: 'Banque', sens: 'debit', montant: 1000, source_nom: 'balance.csv', source_empreinte: 'e', ...A_NOUVEAU_NON_VALIDE,
      created_at: '2026-07-05T09:00:00Z',
    }
    // L'ouverture au 1er juillet : les deux premiers trimestres sont repris, le troisième pas encore échu.
    poser({ lignes: [ANCRE], aNouveaux: [ouverture] })
    const { unmount } = monter(true)
    await screen.findByText(/non rapprochées?/)
    expect(screen.queryAllByText(RETARD)).toHaveLength(0)
    unmount()

    // Un mouvement de 2025 dans un exercice validé : 2025 ne se réclame pas ; 2026, oui.
    poser({ lignes: [ANCRE, ligne({ id: 'l-2025', date: '2025-05-10', piece_id: null, statut: 'ignoree' })], declarations: [declaration()] })
    monter(true, TRESORERIE, [2025])
    expect((await screen.findByText(RETARD)).textContent).toMatch(/^1 /)
    expect(screen.getByText(/^2e trimestre 2026\. /)).toBeTruthy()
  })

  it('une année sans activité ne se réclame pas — une pièce datée en fait une', async () => {
    poser({ lignes: [ANCRE], declarations: [declaration(), ...SUIVANTES], validees: [piece({ id: 'p2025', statut: 'validee', date_piece: '2025-11-20', categorie_id: null })] })
    monter(true)
    const point = await screen.findByText(RETARD)
    expect(point.textContent).toMatch(/^4 /)
    expect(screen.getByText(/^1er trimestre 2025, 2e trimestre 2025, 3e trimestre 2025, 4e trimestre 2025\. /)).toBeTruthy()
  })
})

// LE STATUT DE TVA À PRÉCISER EST UN PARAMÉTRAGE (ligne 28.5, étape a). Un dossier non assujetti d'avant ce statut, ou
// un dossier neuf, le porte nul : rien n'y est faux — ses pièces restent retenues TVA comprise —, mais la mention de ses
// factures et ce qu'il doit à la facturation électronique en dépendent. Le point le dit, sans nombre devant, et mène à
// l'onglet TVA où il se règle.
describe('ChecklistTab — le statut de TVA à préciser', () => {
  const ANCRE = ligne({ statut: 'non_rapprochee', piece_id: null, cotisation_id: null })
  const LIBELLE_STATUT = /^Statut de TVA à préciser — la mention de ses factures/

  it('se dit dans le paramétrage, sans « 1 » devant, et mène à l’onglet TVA', async () => {
    poser({ lignes: [ANCRE] })
    const onglets: DossierTab[] = []
    monter(false, TRESORERIE, [], 'trimestrielle', null, (tab) => { onglets.push(tab) })
    const point = await screen.findByText(LIBELLE_STATUT)
    expect(point.textContent).not.toMatch(/^1 /)
    expect(screen.queryAllByText(/^Rien à compléter/)).toHaveLength(0)
    screen.getByRole('button', { name: 'Préciser le statut' }).click()
    expect(onglets).toEqual(['tva'])
  })

  // GARDE SYMÉTRIQUE : un statut choisi — quel qu'il soit — ne réclame rien, et le bloc le dit.
  it('se tait sur un statut choisi', async () => {
    for (const [assujetti, statut] of [[true, 'redevable'], [false, 'franchise'], [false, 'exonere']] as const) {
      poser({ lignes: [ANCRE] })
      const { unmount } = monter(assujetti, TRESORERIE, [], 'trimestrielle', statut)
      await screen.findByText(/non rapprochées?/)
      expect(screen.queryAllByText(LIBELLE_STATUT)).toHaveLength(0)
      expect(screen.getByText('Rien à compléter — statut de TVA, comptes et postes 2035 sont renseignés.')).toBeTruthy()
      unmount()
    }
  })
})

// LE PARAMÉTRAGE D'UN DOSSIER NEUF (relecture du 12/12/2026, `pointsDuParametrageDUnDossierNeuf`) : le début d'activité, la première
// année tenue et le compte bancaire, dits dans « Paramétrage à compléter » sur ce qui a été LU seulement, chacun menant à l'onglet où
// il se règle. Données FICTIVES.
describe('ChecklistTab — le paramétrage d’un dossier neuf', () => {
  function monterNeuf(premiereAnneeTenueLue: number | null | undefined, onNavigate: (tab: DossierTab) => void = () => {}) {
    return render(
      <AvecExercicesValides annees={[]}>
        <ChecklistTab premiereAnneeTenueLue={premiereAnneeTenueLue} premiereAnneeTenue={premiereAnneeTenueLue ?? null} codeNaf={null} ventesParLesFactures={false} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" statutTva="exonere" modele={TRESORERIE} onNavigate={onNavigate} />
      </AvecExercicesValides>,
    )
  }
  const cadre = async () => (await screen.findByRole('heading', { name: 'Paramétrage à compléter' })).closest('section') as HTMLElement
  const DEBUT = 'Début d’activité non dit — sans lui, l’estimation des cotisations se tait ; il se dit dans l’onglet Cotisations'
  const PREMIERE = /^Première année tenue non dite — l’exercice précédent se réclame en entier/
  const COMPTE = 'Aucun compte bancaire — le premier relevé importé crée le compte principal'

  it('un dossier neuf : les trois lignes, chacune vers l’onglet où elle se règle', async () => {
    poser({})
    faux.parTable.debuts_d_activite = []
    faux.parTable.comptes_bancaires = []
    const allees: DossierTab[] = []
    monterNeuf(null, (tab) => { allees.push(tab) })
    const bloc = await cadre()
    await waitFor(() => expect(within(bloc).getByText(DEBUT)).toBeTruthy())
    expect(within(bloc).getByText(PREMIERE)).toBeTruthy()
    expect(within(bloc).getByText(COMPTE)).toBeTruthy()
    fireEvent.click(within(bloc).getByRole('button', { name: 'Dire le début d’activité' }))
    fireEvent.click(within(bloc).getByRole('button', { name: 'Dire la première année tenue' }))
    fireEvent.click(within(bloc).getByRole('button', { name: 'Voir les comptes bancaires' }))
    // Le début d'activité se dit dans l'onglet Cotisations, qui monte la carte des paramètres même sans 2035 (COT-DEBUT-Q1 (A)).
    expect(allees).toEqual(['cotisations', 'informations', 'informations'])
  })

  it('le paramétrage fait : aucune des trois lignes', async () => {
    poser({})
    monterNeuf(2026)
    const bloc = await cadre()
    await waitFor(() => expect(within(bloc).getByText('Rien à compléter — statut de TVA, comptes et postes 2035 sont renseignés.')).toBeTruthy())
    expect(within(bloc).queryByText(DEBUT)).toBeNull()
    expect(within(bloc).queryByText(PREMIERE)).toBeNull()
    expect(within(bloc).queryByText(COMPTE)).toBeNull()
  })

  it('rien ne s’affirme sur une lecture refusée, ni sur une première année non lue', async () => {
    poser({ refusees: ['comptes_bancaires', 'parametres_des_cotisations'] })
    faux.parTable.debuts_d_activite = []
    faux.parTable.comptes_bancaires = []
    monterNeuf(undefined)
    // Le cadre ne paraît qu'avec la lecture revenue, le début d'activité compris (la même lecture).
    const bloc = await cadre()
    expect(within(bloc).queryByText(DEBUT)).toBeNull()
    expect(within(bloc).queryByText(PREMIERE)).toBeNull()
    expect(within(bloc).queryByText(COMPTE)).toBeNull()
  })
})

// LE CALENDRIER FISCAL (ligne 48) : des dates que la Checklist ne tire pas du dossier, chacune avec la condition qui dit à
// qui elle s'adresse. Les dates sont éprouvées à part (echeancesFiscales.test.ts) ; ce qui se joue ici est le CÂBLAGE —
// l'horloge lue au rendu, les douze mois à venir, l'imminence à la pastille, et la liasse 2035 absente d'un dossier en
// engagement, qui ne la dépose pas.
describe('ChecklistTab — les échéances fiscales', () => {
  const ANCRE = ligne({ statut: 'non_rapprochee', piece_id: null, cotisation_id: null })
  // Un INSTANT, midi UTC : le 1er décembre 2026 à Paris sous les quatre fuseaux de `test:fuseaux` — le calendrier se lit
  // à Paris, et un « 10 h » local serait déjà le 30 novembre à Paris vu d'Auckland.
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-01T12:00:00Z')) })
  afterEach(() => { vi.useRealTimers() })

  const widget = async () => (await screen.findByText('Échéances fiscales')).closest('section')!
  const lignes = (section: Element) => [...section.querySelectorAll('.check-ligne')].map((l) => ({
    libelle: l.querySelector('.check-ligne-libelle')!.textContent ?? '',
    condition: l.querySelector('.check-ligne-detail')!.textContent ?? '',
    imminente: l.querySelector('.check-dot')!.classList.contains('check-attention'),
  }))

  it('dit les échéances des douze prochains mois, la plus proche d’abord, chacune avec sa condition', async () => {
    poser({ lignes: [ANCRE] })
    monter()
    const vues = lignes(await widget())
    expect(vues.map((v) => v.libelle.slice(0, 10))).toEqual([
      '15/12/2026', '31/12/2026', '15/01/2027', '04/05/2027', '04/05/2027', '04/05/2027', '19/05/2027', '31/05/2027', '15/06/2027',
      '15/06/2027', '15/06/2027', '30/06/2027', '15/09/2027', '30/11/2027',
    ])
    expect(vues[0].libelle).toBe('15/12/2026 — CFE 2026 : avis dans l’espace professionnel, paiement en ligne ou par prélèvement')
    // La taxe sur les salaires de 2026, au cabinet (lib/echeancesFiscales.ts, `prochainesEcheancesDeLEmployeur`).
    expect(vues[2].libelle).toBe('15/01/2027 — Taxe sur les salaires 2026 : déclaration annuelle (2502-SD) et paiement')
    expect(vues[2].condition).toMatch(/praticien de santé exonéré qui emploie un salarié/)
    // La DAS2 des versements de 2026, au cabinet, à la date de l'état préparatoire (lib/etatDas2.ts, `prochainesEcheancesDeLaDas2`).
    expect(vues[5].libelle).toBe('04/05/2027 — DAS2 des honoraires, commissions et rétrocessions versés en 2026 (DAS2-T-SD)')
    expect(vues[5].condition).toMatch(/sommes supérieures à 2\u202f400\u00a0€/)
    expect(vues[6].libelle).toBe('19/05/2027 — Déclaration 2035 des revenus 2026, avec son annexe 2035-E si elle est due')
    expect(vues[6].condition).toMatch(/chiffre d’affaires hors taxes de 2026 dépasse 152\u202f500\u00a0€/)
    // Le solde de CFE (dans quatorze jours) et la déclaration initiale (dans trente) sont imminents ; janvier et mai 2027 ne le sont pas.
    expect(vues.map((v) => v.imminente)).toEqual([true, true, ...Array<boolean>(12).fill(false)])
    // Les dates d'option du prélèvement de la CFE (CFE-056), au cabinet (lib/echeancesFiscales.ts, `prochainesEcheancesDesOptionsDeLaCfe`).
    expect(vues[7].libelle).toBe('31/05/2027 — CFE 2027 : dernier jour pour opter pour le prélèvement à l’échéance de l’acompte du 15 juin')
    expect(vues[9].libelle).toBe('15/06/2027 — CFE : dernier jour pour opter pour le prélèvement mensuel')
    expect(vues[9].condition).toMatch(/^Si la CFE dépasse 3\u202f000\u00a0€/)
    expect(vues[11].condition).toMatch(/^Si la CFE ne dépasse pas 3\u202f000\u00a0€/)
    expect(vues[13].libelle).toBe('30/11/2027 — CFE 2027 : dernier jour pour opter pour le prélèvement à l’échéance du 15 décembre')
    // Un dossier exonéré : aucune CA3 (lib/ca3AuCalendrierDuCabinet.ts).
    expect(vues.some((v) => /CA3/.test(v.libelle))).toBe(false)
  })

  it('ne dit pas la liasse 2035 d’un dossier tenu en engagement, mais garde la CFE et la CVAE', async () => {
    poser({ lignes: [ANCRE] })
    monter(false, ENGAGEMENT)
    const vues = lignes(await widget())
    expect(vues).toHaveLength(13)
    expect(vues.some((v) => /2035/.test(v.libelle))).toBe(false)
    expect(vues.filter((v) => /dernier jour pour opter/.test(v.libelle))).toHaveLength(4)
    expect(vues.some((v) => /Taxe sur les salaires 2026/.test(v.libelle))).toBe(true)
    expect(vues.some((v) => /^04\/05\/2027 — DAS2 /.test(v.libelle))).toBe(true)
    expect(vues.some((v) => /CVAE 2026 \(1329-DEF\)/.test(v.libelle))).toBe(true)
  })

  // TS-003 et la taxe d'un employeur qui n'est pas soumis à la TVA (lib/taxeSurLesSalaires.ts) : l'échéance de la 2502-SD se tait
  // pour un dossier en franchise ou redevable dont le statut est lu ; à préciser, elle se dit comme hier.
  it('tait la taxe sur les salaires d’un dossier en franchise ou redevable, la dit d’un statut à préciser', async () => {
    for (const [assujetti, statut, dite] of [[true, 'redevable', false], [false, 'franchise', false], [false, null, true]] as const) {
      poser({ lignes: [ANCRE] })
      const { unmount } = monter(assujetti, TRESORERIE, [], 'trimestrielle', statut)
      const vues = lignes(await widget())
      expect(vues.some((v) => /Taxe sur les salaires 2026/.test(v.libelle))).toBe(dite)
      expect(vues.some((v) => /CFE 2026/.test(v.libelle))).toBe(true)
      unmount()
    }
  })

  // TVA-271 (comparaison n° 5) : la CA3 que « Mon échéancier » annonce au client, au cabinet aussi, par la même règle
  // (lib/ca3AuCalendrierDuCabinet.ts) — au mois, sous la phrase du cabinet, imminente dès que le 15 du mois l'est.
  it('dit la CA3 d’un dossier redevable au mois, selon sa périodicité, et rien d’un autre statut', async () => {
    poser({ lignes: [ANCRE] })
    const trimestrielle = monter(true, TRESORERIE, [], 'trimestrielle', 'redevable')
    const vuesT = lignes(await widget()).filter((v) => /CA3/.test(v.libelle))
    expect(vuesT.map((v) => v.libelle)).toEqual([
      'courant janvier 2027 — TVA du 4e trimestre 2026 (octobre à décembre) : déclaration (CA3) et paiement',
      'courant avril 2027 — TVA du 1er trimestre 2027 (janvier à mars) : déclaration (CA3) et paiement',
      'courant juillet 2027 — TVA du 2e trimestre 2027 (avril à juin) : déclaration (CA3) et paiement',
      'courant octobre 2027 — TVA du 3e trimestre 2027 (juillet à septembre) : déclaration (CA3) et paiement',
    ])
    expect(vuesT[0].condition).toMatch(/du 15 au 24 du mois, dépend de la forme de l’entreprise/)
    expect(vuesT.map((v) => v.imminente)).toEqual([false, false, false, false])
    trimestrielle.unmount()

    poser({ lignes: [ANCRE] })
    const mensuelle = monter(true, TRESORERIE, [], 'mensuelle', 'redevable')
    const vuesM = lignes(await widget())
    // La CA3 de novembre, déposée en décembre : la première ligne, imminente (le 15 décembre est dans les trente jours).
    expect(vuesM[0]).toMatchObject({ libelle: 'courant décembre 2026 — TVA de novembre 2026 : déclaration (CA3) et paiement', imminente: true })
    expect(vuesM.filter((v) => /CA3/.test(v.libelle))).toHaveLength(12)
    mensuelle.unmount()

    for (const statut of ['franchise', 'exonere', null] as const) {
      poser({ lignes: [ANCRE] })
      const { unmount } = monter(false, TRESORERIE, [], 'mensuelle', statut)
      expect(lignes(await widget()).some((v) => /CA3/.test(v.libelle)), String(statut)).toBe(false)
      unmount()
    }
  })
})

// ── LIGNE 28.6 : LA MÊME VENTE PORTÉE PAR PLUSIEURS PIÈCES ────────────────────────────────────────────────────────────
// Ce que le module (lib/ventesJumelles.ts) ne peut pas voir : que l'écran LISE les factures émises et leurs
// transmissions, compte les deux piles, NOMME les pièces que l'onglet Justificatifs ne marque pas encore, et se taise
// sur une lecture partielle.

function factureEmise(o: Partial<FacturePourJumelle> = {}): FacturePourJumelle {
  return {
    id: 'f1', dossier_id: 'dossier-de-test', statut: 'validee', type: 'facture', numero: 'F2026-0007', date_emission: '2026-03-14',
    emetteur_siret: '12345678900012', superpdp_invoice_id: 4242, ...o,
  }
}

// Les colonnes que la Checklist lit, et le dossier, que sa lecture filtre (le faux client applique le filtre).
type TransmissionLue = Pick<TransmissionFacture, 'id' | 'dossier_id' | 'facture_id' | 'canal' | 'hote' | 'flux_id'>

function transmissionFacture(o: Partial<TransmissionLue> = {}): TransmissionLue {
  return { id: 't1', dossier_id: 'dossier-de-test', facture_id: 'f1', canal: 'plateforme', hote: 'pa.exemple.fr', flux_id: 'flux-9', ...o }
}

describe('ChecklistTab — la même vente portée par plusieurs pièces (ligne 28.6)', () => {
  const POINT = /portées? par plusieurs pièces/
  const INCOHERENTES = /dont les preuves contredisent une facture émise/
  // Reçue de la plateforme du client, encore à valider, reconnue par l'identité que son original dit.
  const recue = piece({
    id: 'recue', source: 'plateforme', flux_hote: 'pa.exemple.fr', flux_id: 'flux-1', type_piece: 'vente',
    nom_fichier: 'facture-0007.xml', identite_numero: 'F2026-0007', identite_siren_vendeur: '123456789',
    identite_date: '2026-03-14', identite_nature: 'facture',
  })
  // Synchronisée de Super PDP, validée, reconnue par l'identifiant que l'envoi a écrit sur la facture.
  const synchronisee = piece({
    id: 'spdp', source: 'superpdp', superpdp_invoice_id: 4242, type_piece: 'vente', statut: 'validee',
    nom_fichier: 'Facture Super PDP F2026-0007.txt',
  })

  it('la jumelle reçue de la plateforme et celle de Super PDP : sur les deux piles, la facture et ses pièces nommées', async () => {
    poser({ aValider: [recue], validees: [synchronisee], factures: [factureEmise()] })
    const onglets: DossierTab[] = []
    monter(false, TRESORERIE, [], 'trimestrielle', 'exonere', (tab) => { onglets.push(tab) })

    const ligne = await screen.findByText(POINT)
    expect(ligne.textContent).toMatch(/^1 /)
    // Les validées d'abord, puis celles à valider : l'ordre des deux piles de l'écran.
    expect(screen.getByText(/F2026-0007 : « Facture Super PDP F2026-0007\.txt », « facture-0007\.xml »\./)).toBeDefined()
    // Une erreur, comme un doublon de texte : la vente compte deux fois dans la 2035 et la CA3.
    expect(ligne.closest('.check-ligne')!.querySelector('.check-dot')!.className).toContain('check-manque')
    screen.getByRole('button', { name: 'Voir ces pièces' }).click()
    expect(onglets).toEqual(['pieces'])
  })

  it('la jumelle reconnue par le flux de sa transmission : les transmissions sont lues', async () => {
    const parLeFlux = piece({
      id: 'flux', source: 'plateforme', flux_hote: 'pa.exemple.fr', flux_id: 'flux-9', type_piece: 'vente', nom_fichier: 'flux-9.xml',
    })
    poser({ aValider: [parLeFlux], validees: [synchronisee], factures: [factureEmise()], transmissions: [transmissionFacture()] })
    monter()

    expect((await screen.findByText(POINT)).textContent).toMatch(/^1 /)
    expect(screen.getByText(/F2026-0007 : « Facture Super PDP F2026-0007\.txt », « flux-9\.xml »\./)).toBeDefined()
  })

  it('se tait quand une seule pièce porte chaque facture', async () => {
    poser({ aValider: [recue], validees: [synchronisee], factures: [factureEmise({ superpdp_invoice_id: 9999 })] })
    monter()

    // L'ancre : la pièce validée n'a pas de catégorie, ce point-là paraît forcément.
    await screen.findByText(/sans catégorie/)
    expect(screen.queryByText(POINT)).toBeNull()
  })

  it('se tait sur une lecture partielle des factures, des transmissions ou des pièces — le bandeau dit pourquoi', async () => {
    for (const table of ['factures_emises', 'transmissions_factures', 'pieces', 'pieces:validee', 'pieces:a_valider']) {
      poser({ aValider: [recue], validees: [synchronisee], factures: [factureEmise()], tronquees: [table] })
      const { unmount } = monter()

      await screen.findByText(/sans catégorie/)
      expect(screen.queryByText(POINT), table).toBeNull()
      expect(screen.getAllByText(/n’ont pas pu être lues en entier|n'ont pas pu être lues en entier/).length, table).toBeGreaterThan(0)
      unmount()
    }
  })

  it('une pièce que ses preuves rattachent à deux factures : le point d’attention, qui dit ce qu’elle désigne', async () => {
    const contradictoire = piece({
      id: 'x', source: 'plateforme', flux_hote: 'pa.exemple.fr', flux_id: 'flux-9', type_piece: 'vente', nom_fichier: 'contradictoire.xml',
      identite_numero: 'F2026-0008', identite_siren_vendeur: '123456789', identite_date: '2026-05-02', identite_nature: 'facture',
    })
    poser({
      aValider: [contradictoire], validees: [synchronisee],
      factures: [factureEmise({ superpdp_invoice_id: null }), factureEmise({ id: 'f2', numero: 'F2026-0008', superpdp_invoice_id: null })],
      transmissions: [transmissionFacture()],
    })
    const onglets: DossierTab[] = []
    monter(false, TRESORERIE, [], 'trimestrielle', 'exonere', (tab) => { onglets.push(tab) })

    const point = await screen.findByText(INCOHERENTES)
    expect(point.textContent).toMatch(/^1 /)
    // Une attention : rien ne compte deux fois, mais la pièce n'est la jumelle de rien tant qu'on ne l'a pas vérifiée.
    expect(point.closest('.check-ligne')!.querySelector('.check-dot')!.className).toContain('check-attention')
    point.closest('.check-ligne')!.querySelector('button')!.click()
    expect(onglets).toEqual(['pieces'])
    expect(screen.getByText(/« contradictoire\.xml » désigne F2026-0007 et F2026-0008\./)).toBeDefined()
    expect(screen.queryByText(POINT)).toBeNull()
  })
})

// UNE COCHE REFUSÉE SE DIT (09/10/2026, `ecrituresVerifiees.test.ts`). Marquer un justificatif reçu jetait le résultat
// de la mise à jour : refusée, la relecture remettait la coche comme avant, sans un mot — et l'opérateur, qui venait de
// cliquer, croyait le justificatif noté. Rouge sur le code d'avant.
describe('ChecklistTab — la coche d’un justificatif', () => {
  function infos(o: Partial<InformationsDossier> = {}): InformationsDossier {
    return {
      id: 'infos-1', dossier_id: 'dossier-de-test', vehicule_type: 'aucun', vehicule_libelle: null,
      jours_travailles_an: null, tickets_restaurant: true, justificatif_tickets_restaurant_recu: false,
      cheques_vacances: false, justificatif_cheques_vacances_recu: false, notes: null,
      updated_at: '2026-09-16T09:00:00Z', ...o,
    }
  }
  afterEach(() => { vi.restoreAllMocks() })

  it('refusée, elle le dit avec la raison de la base, et la base garde la coche d’avant', async () => {
    poser({})
    faux.parTable.informations_dossier = [infos()]
    faux.refusMajInfos = 'permission denied for table informations_dossier'
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    monter()
    await screen.findByText('Justificatif titres-restaurant reçu')
    const coche = screen.getByTitle('Cliquer pour marquer comme reçu/non reçu')
    await act(async () => { coche.click() })

    expect(alerte).toHaveBeenCalledWith('Ce justificatif n’a pas pu être marqué : permission denied for table informations_dossier.')
    expect((faux.parTable.informations_dossier[0] as InformationsDossier).justificatif_tickets_restaurant_recu).toBe(false)
  })

  // AUDIT DU 28/11/2026 : la coche lue se retient. Cochée depuis un autre onglet, la coche INVERSÉE ici l'aurait décochée,
  // pendant que chaque écran croyait l'avoir posée.
  it('changée depuis la lecture, elle n’est pas inversée une seconde fois, et le dit', async () => {
    poser({})
    faux.parTable.informations_dossier = [infos()]
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    monter()
    await screen.findByText('Justificatif titres-restaurant reçu')
    faux.parTable.informations_dossier = [infos({ justificatif_tickets_restaurant_recu: true })]
    const coche = screen.getByTitle('Cliquer pour marquer comme reçu/non reçu')
    await act(async () => { coche.click() })

    expect(alerte).toHaveBeenCalledWith(COCHE_CHANGEE_DEPUIS)
    expect((faux.parTable.informations_dossier[0] as InformationsDossier).justificatif_tickets_restaurant_recu).toBe(true)
  })

  it('acceptée, elle ne dit rien, et la base la garde', async () => {
    // Le garde SYMÉTRIQUE : sans lui, « dit son refus » serait satisfait par un écran qui crie à chaque coche.
    poser({})
    faux.parTable.informations_dossier = [infos()]
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    monter()
    await screen.findByText('Justificatif titres-restaurant reçu')
    const coche = screen.getByTitle('Cliquer pour marquer comme reçu/non reçu')
    await act(async () => { coche.click() })

    expect(alerte).not.toHaveBeenCalled()
    expect((faux.parTable.informations_dossier[0] as InformationsDossier).justificatif_tickets_restaurant_recu).toBe(true)
  })
})

// LES LECTURES SORTIES DE L'ÉCRAN (lib/checklistLecture.ts, ligne 41, étape R3) : la Vue d'ensemble dit ce qu'elle disait.
// Les relevés qui ne bouclent pas, illisibles, se lisent vides — best-effort, l'échec journalisé —, et une collection de
// référence tronquée allume le bandeau des données du dossier.
describe('ChecklistTab — ses lectures, sorties de l’écran', () => {
  it('des relevés incohérents illisibles se taisent, et l’échec se journalise', async () => {
    poser({ lignes: [] })
    faux.relevesIllisibles = true
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
    monter()
    expect(await screen.findByText('Travail à effectuer')).toBeDefined()
    expect(screen.queryByText(/relevés? bancaires? qui ne (boucle|bouclent) pas/)).toBeNull()
    expect(journal).toHaveBeenCalled()
    journal.mockRestore()
  })

  // Le silence d'une lecture best-effort se DIT (relecture adverse du câblage, 12/12/2026) : des contrôles des relevés ou des
  // doublons illisibles taisaient leurs points, et la liste disait « Rien à signaler — aucune anomalie détectée », la tuile
  // « rien à signaler », pastille verte, sans un mot à l'écran.
  it('des relevés incohérents illisibles : ni « rien à signaler » ni pastille verte, et la phrase le dit', async () => {
    poser({})
    faux.relevesIllisibles = true
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
    monter()
    expect(await screen.findByText(/Les contrôles des relevés bancaires n’ont pas pu être lus/)).toBeDefined()
    expect(screen.queryByText(/Rien à signaler pour l'instant/)).toBeNull()
    expect(screen.queryByText('rien à signaler')).toBeNull()
    journal.mockRestore()
  })

  it('des doublons de contenu illisibles : ni « rien à signaler » ni pastille verte, et la phrase le dit', async () => {
    poser({})
    faux.doublonsIllisibles = true
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
    monter()
    expect(await screen.findByText(/Les documents déposés plusieurs fois n’ont pas pu être cherchés/)).toBeDefined()
    expect(screen.queryByText(/Rien à signaler pour l'instant/)).toBeNull()
    expect(screen.queryByText('rien à signaler')).toBeNull()
    journal.mockRestore()
  })

  it('des paramètres des cotisations lus en partie : « Paramétrage à compléter » n’affirme pas « Rien à compléter »', async () => {
    poser({ tronquees: ['parametres_des_cotisations'] })
    monter()
    expect(await screen.findByText(/^Relevés \d{4}$/)).toBeDefined()
    expect(screen.queryByText(/^Rien à compléter —/)).toBeNull()
    expect(screen.getByText(/Rien à compléter dans ce qui a pu être lu/)).toBeDefined()
  })

  it('les natures d’immobilisation tronquées allument le bandeau des données du dossier', async () => {
    poser({ tronquees: ['natures_immobilisation'] })
    monter()
    expect(await screen.findByText(/Les données du dossier n'ont pas pu être lues en entier/)).toBeDefined()
  })
})

// LA CARTE « FACTURE ÉLECTRONIQUE » DE LA VUE D'ENSEMBLE (espace client, étape A6b2) : l'état lu en base, aux mots du cabinet. Sa lecture
// est la sienne : une lecture ratée ne tait que la carte, jamais la Vue d'ensemble ; ses lignes mènent à Justificatifs.
describe('ChecklistTab — la carte « Facture électronique »', () => {
  const carte = () => document.querySelector('section.encart-fe') as HTMLElement | null
  // Ses phrases passent par typo() : les espaces insécables qu'elle pose se ramènent ici à des espaces simples.
  const texteDeLaCarte = () => (carte()?.textContent ?? '').replace(/[\u00a0\u202f]/g, ' ')

  it('active : l’état, l’adresse et les plateformes, aux mots du cabinet, et pas « ce qui attend »', async () => {
    poser({})
    monter()
    await screen.findByText('Active')
    // Les deux lectures de la Vue d'ensemble qui passent par une fonction, et elles seules : le dernier changement du RIB (l'avis, étape
    // A5b3b, lu avec l'onglet) puis l'état de la facture électronique (la carte, lue après les points).
    expect(faux.rpcs).toEqual([
      { nom: 'dernier_changement_de_rib', args: { p_dossier_id: 'dossier-de-test' } },
      { nom: 'etat_facture_electronique', args: { p_dossier_id: 'dossier-de-test' } },
    ])
    expect(carte()?.textContent).toContain('Plateforme agréée : reliée (Plateforme fictive Alpha).')
    expect(texteDeLaCarte()).toContain('Non vérifiée : simple déclaration.')
    expect(carte()?.textContent).not.toMatch(/attend|refusée ou rejetée/)
    // Jamais le tutoiement du client (« Bêta » n'est pas « ta » : un mot entier, lettres accentuées comprises).
    expect(carte()?.textContent).not.toMatch(/(?<![\p{L}])(tu|ta|ton|tes)(?![\p{L}])/iu)
  })

  it('un dossier neuf : « À compléter », ce qui manque, et « le client »', async () => {
    poser({})
    faux.etatFE = ETAT_NEUF
    monter()
    await screen.findByText('À compléter : 2 points')
    expect(carte()?.textContent).toContain('Aucune adresse de réception déclarée.')
    expect((carte()?.textContent ?? '').split('adresse de réception').length - 1).toBe(1)
  })

  it('une adresse à venir : « À venir », et la carte est à compléter', async () => {
    poser({})
    faux.etatFE = etatFictif({ adresse: adresseFictive({ prise_effet: '2099-01-01' }) })
    monter()
    await screen.findByText('À compléter : 1 point')
    expect(texteDeLaCarte()).toContain('À venir : à partir du 01/01/2099.')
  })

  it('une valeur illisible ou un refus : la carte le dit, sans état — et le reste de la Vue d’ensemble se monte', async () => {
    poser({})
    faux.etatFE = { ...ETAT_FICTIF, portee: 'x' }
    const { unmount } = monter()
    await screen.findByText('Lecture impossible')
    expect(carte()?.textContent).not.toMatch(/Active|À compléter/)
    expect(carte()?.textContent).toContain('la base a répondu sous une forme que l’écran ne sait pas lire')
    expect(screen.getByText('Travail à effectuer')).toBeTruthy()
    unmount()
    faux.etatFE = ETAT_FICTIF
    faux.refusEtatFE = 'permission denied'
    monter()
    await screen.findByText('Lecture impossible')
    expect(carte()?.textContent).toContain('L’état de la facture électronique du client n’a pas pu être lu (permission denied).')
    expect(screen.getByText('Travail à effectuer')).toBeTruthy()
  })

  it('rien avant la lecture : le titre de la carte et « Chargement… », ni état ni ligne — la Vue d’ensemble, elle, se monte', async () => {
    poser({})
    faux.retenirEtatFE = true
    monter()
    await screen.findByText('Travail à effectuer')
    await act(async () => {})
    expect(carte()?.querySelector('.widget-sous-titre')?.textContent).toBe('Chargement…')
    expect(carte()?.querySelectorAll('.encart-fe-ligne')).toHaveLength(0)
    expect(carte()?.textContent).not.toMatch(/Active|À compléter|Aucune|reliée/)
    await act(async () => { for (const rendre of faux.libererEtatFE.splice(0)) rendre() })
    await screen.findByText('Active')
  })

  it('chaque ligne et le bouton de la carte mènent à Justificatifs', async () => {
    poser({})
    const onglets: DossierTab[] = []
    monter(false, TRESORERIE, [], 'trimestrielle', 'exonere', (t) => onglets.push(t))
    await screen.findByText('Active')
    const lignes = [...(carte()?.querySelectorAll('.encart-fe-ligne') ?? [])]
    expect(lignes.length).toBeGreaterThan(0)
    for (const ligne of lignes) act(() => { (ligne as HTMLElement).click() })
    act(() => { screen.getByRole('button', { name: 'Régler dans Justificatifs' }).click() })
    expect(onglets).toEqual([...lignes.map(() => 'pieces'), 'pieces'])
  })
})

// L'AVIS DU DERNIER CHANGEMENT DU RIB, EN TÊTE DE LA VUE D'ENSEMBLE (espace client, étape A5b3b ; décisions du cabinet du 17/10/2026,
// A5B3-Q4 et Q5) : le cabinet le lit dans la Vue d'ensemble de chaque dossier. Un RIB PROPOSÉ par un accès client y reste tant qu'il est
// le dernier changement ; tout le reste trente jours, le jour du changement compris. Sa lecture est la sienne : sa panne ne tait que
// l'avis, jamais la Vue d'ensemble, qui ne l'attend pas. Son bouton mène à l'onglet Factures, rien ne s'écrit d'ici. Les mots : ceux
// du module (changementDeRib.test.ts), jamais réécrits.
describe('ChecklistTab — l’avis du dernier changement du RIB', () => {
  // Le 17 octobre 2026 à Paris ; un changement du 12 est à J + 5.
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-10-17T10:00:00Z')) })
  afterEach(() => { vi.useRealTimers() })

  const avis = () => screen.queryByRole('region', { name: NOM_DE_L_AVIS_DU_CABINET })
  const PROPOSE = changementFictif({ jour: '2026-10-12', geste: 'pose', auteur: 'client', etat: 'propose', ribEnVigueur: 'aucun' })
  const CONFIRME = changementFictif({ jour: '2026-10-12', geste: 'confirme', auteur: 'cabinet', etat: 'confirme', ribEnVigueur: 'pose' })
  const appels = () => faux.rpcs.filter((r) => r.nom === 'dernier_changement_de_rib')

  it('rien avant le retour de la lecture : la Vue d’ensemble se monte sans l’attendre, aucune affirmation', async () => {
    poser({})
    faux.changementRib = valeurRendue(PROPOSE)
    faux.retenirChangementRib = true
    monter()
    expect(await screen.findByText('Travail à effectuer')).toBeTruthy()
    await act(async () => {})
    expect(appels()).toEqual([{ nom: 'dernier_changement_de_rib', args: { p_dossier_id: 'dossier-de-test' } }])
    expect(avis()).toBeNull()
    expect(document.body.textContent).not.toMatch(/RIB/)
    await act(async () => { for (const rendre of faux.libererChangementRib.splice(0)) rendre() })
    expect(await screen.findByRole('region', { name: NOM_DE_L_AVIS_DU_CABINET })).toBeTruthy()
  })

  it('un RIB proposé : la pastille d’attention, la phrase, ce que les factures porteront, le conseil, et le bouton', async () => {
    poser({})
    faux.changementRib = valeurRendue(PROPOSE)
    monter()
    const bloc = await screen.findByRole('region', { name: NOM_DE_L_AVIS_DU_CABINET })
    const a = avisDuChangement(PROPOSE, 'cabinet')
    expect(a.conseil).toBe(CONSEIL_VERIFICATION_RIB)
    expect(bloc.textContent).toBe(`${a.phrase}${a.factures}${CONSEIL_VERIFICATION_RIB}${LIBELLE_ALLER_AUX_FACTURES}`)
    expect(bloc.querySelector('.check-dot.check-attention')).not.toBeNull()
    expect(bloc.className).toContain('avis-rib-attente')
    // Aux mots du cabinet : vouvoyé, jamais le RIB lui-même ni la personne.
    expect(bloc.textContent).not.toMatch(/(?<![\p{L}])(tu|ta|ton|tes|te|toi)(?![\p{L}])/iu)
    expect(bloc.textContent).not.toMatch(/IBAN|BIC|titulaire/)
  })

  it('il est EN TÊTE : de toute la largeur, avant les tuiles chiffrées', async () => {
    poser({})
    faux.changementRib = valeurRendue(PROPOSE)
    monter()
    const bloc = await screen.findByRole('region', { name: NOM_DE_L_AVIS_DU_CABINET })
    expect(bloc.classList.contains('span-12')).toBe(true)
    const grille = document.querySelector('.bento') as Element
    expect(grille.firstElementChild).toBe(bloc)
    const premiereTuile = screen.getByText('Pièces à valider')
    expect(bloc.compareDocumentPosition(premiereTuile) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('son bouton mène à l’onglet Factures — pas à la vue « Paramètres », que son libellé ne promet pas', async () => {
    poser({})
    faux.changementRib = valeurRendue(PROPOSE)
    const onglets: DossierTab[] = []
    monter(false, TRESORERIE, [], 'trimestrielle', 'exonere', (t) => onglets.push(t))
    await screen.findByRole('region', { name: NOM_DE_L_AVIS_DU_CABINET })
    act(() => { screen.getByRole('button', { name: LIBELLE_ALLER_AUX_FACTURES }).click() })
    expect(onglets).toEqual(['factures'])
    expect(LIBELLE_ALLER_AUX_FACTURES).not.toMatch(/Paramètres/)
  })

  // LE CABINET AU SOCLE SEUL (NEUF, 02/12/2026) : l'onglet Factures ne se monte pas sans le module « Facturation » ; l'avis
  // offrait pourtant « Aller aux factures », vers un onglet fermé (la Vue d'ensemble qui dit « Ce module n'est pas ouvert… »).
  // Le RIB ne sert qu'aux factures : sans leur module, ni avis ni lecture, comme la liste des RIB à confirmer du tableau de bord.
  it('un cabinet sans le module « Facturation » : aucun avis, aucune lecture du dernier changement', async () => {
    poser({})
    faux.changementRib = valeurRendue(PROPOSE)
    render(
      <ModulesFournis etat={{ etat: 'lus', ouverts: [] }}>
        <AvecExercicesValides annees={[]}>
          <ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={null} codeNaf={null} ventesParLesFactures={false} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" statutTva="exonere" modele={TRESORERIE} onNavigate={() => {}} />
        </AvecExercicesValides>
      </ModulesFournis>,
    )
    expect(await screen.findByText('Travail à effectuer')).toBeTruthy()
    await act(async () => {})
    expect(avis()).toBeNull()
    expect(screen.queryByRole('button', { name: LIBELLE_ALLER_AUX_FACTURES })).toBeNull()
    expect(appels()).toEqual([])
  })

  it('un RIB confirmé par le cabinet : la pastille neutre, la phrase du module, pas de conseil de vérification', async () => {
    poser({})
    faux.changementRib = valeurRendue(CONFIRME)
    monter()
    const bloc = await screen.findByRole('region', { name: NOM_DE_L_AVIS_DU_CABINET })
    expect(bloc.textContent).toContain(avisDuChangement(CONFIRME, 'cabinet').phrase)
    expect(bloc.querySelector('.check-dot.check-neutre')).not.toBeNull()
    expect(bloc.querySelector('.check-attention')).toBeNull()
    expect(bloc.textContent).not.toContain(CONSEIL_VERIFICATION_RIB)
    expect(bloc.className).not.toContain('avis-rib-attente')
  })

  it('un retrait : le conseil du retrait', async () => {
    poser({})
    faux.changementRib = valeurRendue(changementFictif({ jour: '2026-10-12', geste: 'retire', auteur: 'inconnu', etat: 'retire', ribEnVigueur: 'retire' }))
    monter()
    const bloc = await screen.findByRole('region', { name: NOM_DE_L_AVIS_DU_CABINET })
    expect(bloc.textContent).toContain(CONSEIL_D_UN_RETRAIT)
  })

  it('chaque combinaison que la fonction rend se dit, avec sa phrase', async () => {
    for (const c of toutesLesCombinaisons('2026-10-12')) {
      poser({})
      faux.changementRib = valeurRendue(c)
      const { unmount } = monter()
      const bloc = await screen.findByRole('region', { name: NOM_DE_L_AVIS_DU_CABINET })
      const a = avisDuChangement(c, 'cabinet')
      expect(bloc.textContent, `${c.geste}|${c.auteur}|${c.etat}|${c.ribEnVigueur}`).toBe(`${a.phrase}${a.factures}${a.conseil ?? ''}${LIBELLE_ALLER_AUX_FACTURES}`)
      expect(bloc.querySelector('.check-attention') !== null, `${c.geste}|${c.auteur}`).toBe(c.etat === 'propose')
      unmount()
    }
  })

  it('« le RIB n’a jamais changé » : rien — ni avis, ni « aucun », ni ligne discrète — et la Vue d’ensemble est là', async () => {
    poser({})
    faux.changementRib = { changement: null }
    monter()
    expect(await screen.findByText('Travail à effectuer')).toBeTruthy()
    await act(async () => {})
    expect(appels()).toHaveLength(1)
    expect(avis()).toBeNull()
    expect(document.body.textContent).not.toMatch(/RIB/)
  })

  it('un changement du cabinet de plus de trente jours ne dit plus rien ; à J + 29, il se dit encore', async () => {
    poser({})
    faux.changementRib = valeurRendue(CONFIRME)
    vi.setSystemTime(new Date('2026-11-10T10:00:00Z'))
    const premier = monter()
    expect(await screen.findByRole('region', { name: NOM_DE_L_AVIS_DU_CABINET })).toBeTruthy()
    premier.unmount()

    poser({})
    faux.changementRib = valeurRendue(CONFIRME)
    vi.setSystemTime(new Date('2026-11-11T10:00:00Z'))
    monter()
    expect(await screen.findByText('Travail à effectuer')).toBeTruthy()
    await act(async () => {})
    expect(appels()).toHaveLength(1)
    expect(avis()).toBeNull()
    expect(document.body.textContent).not.toMatch(/RIB/)
  })

  it('chez le cabinet, un RIB PROPOSÉ reste affiché des mois plus tard : il attend toujours sa confirmation', async () => {
    poser({})
    faux.changementRib = valeurRendue(PROPOSE)
    vi.setSystemTime(new Date('2027-11-16T10:00:00Z'))
    monter()
    const bloc = await screen.findByRole('region', { name: NOM_DE_L_AVIS_DU_CABINET })
    expect(bloc.textContent).toContain(avisDuChangement(PROPOSE, 'cabinet').phrase)
    expect(bloc.querySelector('.check-attention')).not.toBeNull()
  })

  it.each([
    ['refusée', { refus: 'permission denied', valeur: null }, 'permission denied'],
    ['illisible', { refus: null, valeur: { changement: { jour: '2026-10-12', iban: 'FR76 0000' } } }, null],
  ])('%s : une ligne discrète — jamais le silence d’un « aucun changement » —, la Vue d’ensemble intacte', async (_nom, { refus, valeur }, motif) => {
    poser({})
    faux.refusChangementRib = refus
    faux.changementRib = valeur
    monter()
    const bloc = await screen.findByRole('region', { name: NOM_DE_L_AVIS_DU_CABINET })
    expect(bloc.textContent).toBe(`${LECTURE_MANQUEE_AU_CABINET}${LIBELLE_ALLER_AUX_FACTURES}`)
    expect(bloc.className).toContain('avis-rib-discret')
    expect(bloc.querySelector('.check-dot')).toBeNull()
    const phrase = screen.getByText(LECTURE_MANQUEE_AU_CABINET)
    if (motif === null) expect(phrase.getAttribute('title')).toBeNull()
    else expect(phrase.getAttribute('title')).toContain(motif)
    // Sa panne ne tait que l'avis : les tuiles, les points et la carte de la facture électronique sont là.
    expect(screen.getByText('Pièces à valider')).toBeTruthy()
    expect(screen.getByText('Travail à effectuer')).toBeTruthy()
    expect(await screen.findByText('Active')).toBeTruthy()
  })

  it('la lecture survit à la relecture des points (la coche d’un justificatif) : un seul appel pour le dossier', async () => {
    poser({})
    faux.parTable.informations_dossier = [{
      id: 'infos-1', dossier_id: 'dossier-de-test', vehicule_type: 'aucun', vehicule_libelle: null,
      jours_travailles_an: null, tickets_restaurant: true, justificatif_tickets_restaurant_recu: false,
      cheques_vacances: false, justificatif_cheques_vacances_recu: false, notes: null,
      updated_at: '2026-09-16T09:00:00Z',
    } satisfies InformationsDossier]
    faux.changementRib = valeurRendue(PROPOSE)
    monter()
    await screen.findByRole('region', { name: NOM_DE_L_AVIS_DU_CABINET })
    await screen.findByText('Justificatif titres-restaurant reçu')
    await act(async () => { screen.getByTitle('Cliquer pour marquer comme reçu/non reçu').click() })
    // La coche a relu les points (la Vue d'ensemble repasse par ses squelettes) ; l'avis, lui, n'a pas été relu.
    expect(await screen.findByRole('region', { name: NOM_DE_L_AVIS_DU_CABINET })).toBeTruthy()
    expect(appels()).toHaveLength(1)
  })
})

// LES VENTES FACTURÉES D'UN DOSSIER QUI A BASCULÉ (ligne 28.65, chantier EC-Q3, étape VF5f ; lib/ventesDeLaChecklist.ts) :
// deux points en « attention » — un mouvement réservé à des encaissements de factures, à classer, que l'onglet Banque montre
// sous sa pastille ; un encaissement par un moyen du relevé qui attend son mouvement, que la vue « Règlements » de l'onglet
// Factures montre, et que le détail nomme. Lues en partie ou refusées, les deux points se taisent et un bandeau le dit ; un
// dossier qui n'a pas basculé ne lit rien de plus. Données FICTIVES.
describe('ChecklistTab — les ventes facturées d’un dossier qui a basculé (VF5f)', () => {
  const D = 'dossier-de-test'
  function poserLesVentes(o: { tronquees?: string[]; refusees?: string[] } = {}) {
    poser({
      lignes: [
        // Le virement que l'encaissement de F2026-0031 cite, pas encore classé : RÉSERVÉ.
        ligne({ id: 'm-reserve', date: '2026-09-21', libelle: 'VIR SEPA HORIZON F2026-0031', montant: 600, statut: 'non_rapprochee', piece_id: null }),
        ligne({ id: 'm-ordinaire', date: '2026-09-22', libelle: 'PRLV SEPA TELEPHONIE', montant: -36, statut: 'non_rapprochee', piece_id: null }),
      ],
      tronquees: o.tronquees,
      refusees: o.refusees,
    })
    const facture = (id: string, numero: string, ttc: number) => ({
      id, dossier_id: D, statut: 'validee', type: 'facture', numero, date_emission: '2026-09-10', tiers_nom: 'Client fictif',
      facture_origine_id: null, source_de_la_vente: true, nature_operation: 'services', option_debits: false, date_prestation: null,
      montant_ttc: ttc, emetteur_siret: null, superpdp_invoice_id: null,
    })
    faux.parTable.factures_emises = [facture('fs1', 'F2026-0031', 600), facture('fs2', 'F2026-0032', 300)]
    faux.parTable.facture_lignes = [
      { id: 'l-fs1', facture_id: 'fs1', ordre: 1, designation: 'Prestation fictive', quantite: 1, prix_unitaire_ht: 500, taux_tva: 20, remise_centimes: null },
      { id: 'l-fs2', facture_id: 'fs2', ordre: 1, designation: 'Prestation fictive', quantite: 1, prix_unitaire_ht: 250, taux_tva: 20, remise_centimes: null },
    ]
    const encaissement = (id: string, facture_id: string, montant: number, moyen: string, ligne_bancaire_id: string | null) => ({
      id, dossier_id: D, facture_id, date_encaissement: '2026-09-21', montant, moyen, ligne_bancaire_id, annule_id: null,
      cree_le: '2026-09-21T10:00:00Z', retire_le: null, compte_contrepartie: null, cree_par: 'u-cabinet',
    })
    faux.parTable.encaissements_factures = [
      encaissement('e1', 'fs1', 600, 'virement', 'm-reserve'),
      // Le chèque de F2026-0032, enregistré sans mouvement ; et des espèces, qui n'en attendent pas.
      encaissement('e2', 'fs2', 200, 'cheque', null),
      encaissement('e3', 'fs2', 100, 'especes', null),
    ]
    faux.parTable.encaissements_factures_taux = [
      { encaissement_id: 'e1', dossier_id: D, taux: 20, montant: 600 },
      { encaissement_id: 'e2', dossier_id: D, taux: 20, montant: 200 },
      { encaissement_id: 'e3', dossier_id: D, taux: 20, montant: 100 },
    ]
  }
  const RESERVES = /mouvements? réservés? à des encaissements de factures, à classer/
  const SANS_MOUVEMENT = /encaissements? de factures par virement, prélèvement, chèque, carte ou effet sans mouvement du relevé/
  const NON_RAPPROCHEES = /lignes? bancaires? non rapprochées?/
  const BANDEAU = /^Les ventes facturées du dossier n'ont pas pu être lues en entier/

  it('basculé : les deux points, leurs nombres, leurs détails ; le réservé ne se compte plus parmi les non rapprochées', async () => {
    poserLesVentes()
    const onNavigate = vi.fn()
    monter(false, TRESORERIE, [], 'trimestrielle', 'exonere', onNavigate, true)
    expect((await screen.findByText(RESERVES)).textContent).toMatch(/^1 /)
    expect(screen.getByText(SANS_MOUVEMENT).textContent).toMatch(/^1 /)
    expect(screen.getByText(NON_RAPPROCHEES).textContent).toMatch(/^1 /)
    expect(screen.getByText(/ils portent la pastille « Réservé à l’encaissement de la facture … »/)).toBeDefined()
    expect(screen.getByText(/vue « Règlements », leur colonne « Mouvement » porte « — » : F2026-0032 \(chèque du 21\/09\/2026/)).toBeDefined()
    expect(screen.queryByText(BANDEAU)).toBeNull()
    // En « attention » : la pastille orange, jamais le rouge d'une erreur.
    const pastille = (motif: RegExp) => screen.getByText(motif).closest('.check-ligne')!.querySelector('.check-dot')!.className
    expect(pastille(RESERVES)).toContain('check-attention')
    expect(pastille(SANS_MOUVEMENT)).toContain('check-attention')
    // Chacun mène là où il se voit.
    await act(async () => { screen.getByRole('button', { name: 'Classer ces mouvements' }).click() })
    await act(async () => { screen.getByRole('button', { name: 'Voir ces règlements' }).click() })
    expect(onNavigate.mock.calls).toEqual([['banque', undefined, 'non_rapprochee'], ['factures']])
  })

  it.each([
    ['lues en partie', { tronquees: ['encaissements_factures'] }],
    ['refusées', { refusees: ['facture_lignes'] }],
  ])('basculé, ventes %s : le bandeau le dit, les deux points se taisent, les non rapprochées comptent tout', async (_, o) => {
    poserLesVentes(o)
    monter(false, TRESORERIE, [], 'trimestrielle', 'exonere', () => {}, true)
    expect(await screen.findByText(BANDEAU)).toBeDefined()
    expect(screen.getByText(/se taisent donc — leur silence ne prouve rien —/)).toBeDefined()
    expect(screen.getByText(NON_RAPPROCHEES).textContent).toMatch(/^2 /)
    expect(screen.queryByText(RESERVES)).toBeNull()
    expect(screen.queryByText(SANS_MOUVEMENT)).toBeNull()
    // Les autres points ne se taisent pas : le bandeau général ne parle pas.
    expect(screen.queryByText(/^Les données du dossier n'ont pas pu être lues/)).toBeNull()
  })

  it('un dossier qui n’a pas basculé ne lit pas ses ventes facturées, et rien ne change', async () => {
    poserLesVentes()
    // Le statut à préciser : depuis la 43 en production (310, `NATURE_TAXABLE_PREVUE` levé), un dossier exonéré lit ses recettes pour
    // le point des recettes taxables, ventes facturées comprises, comme un dossier en franchise (lib/franchiseDesRecettesTaxables.ts) ;
    // ce cas garde la lecture de la Vue d'ensemble seule.
    monter(false, TRESORERIE, [], 'trimestrielle', null)
    expect((await screen.findByText(NON_RAPPROCHEES)).textContent).toMatch(/^2 /)
    expect(screen.queryByText(RESERVES)).toBeNull()
    expect(screen.queryByText(SANS_MOUVEMENT)).toBeNull()
    expect(screen.queryByText(BANDEAU)).toBeNull()
    expect(faux.lues).not.toContain('encaissements_factures')
    expect(faux.lues).not.toContain('facture_lignes')
  })

  it('le dossier bascule pendant que l’onglet est ouvert : la Vue d’ensemble se relit et dit les deux points', async () => {
    poserLesVentes()
    const vue = monter()
    expect((await screen.findByText(NON_RAPPROCHEES)).textContent).toMatch(/^2 /)
    vue.rerender(
      <AvecExercicesValides annees={[]}>
        <ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={null} codeNaf={null} ventesParLesFactures dossierId={D} assujettiTva={false} periodiciteTva="trimestrielle" statutTva="exonere" modele={TRESORERIE} onNavigate={() => {}} />
      </AvecExercicesValides>,
    )
    expect((await screen.findByText(RESERVES)).textContent).toMatch(/^1 /)
  })

  it('basculé, il les lit — le registre, ses parts, les lignes des factures sources', async () => {
    poserLesVentes()
    monter(false, TRESORERIE, [], 'trimestrielle', 'exonere', () => {}, true)
    await screen.findByText(RESERVES)
    expect(faux.lues).toEqual(expect.arrayContaining(['encaissements_factures', 'encaissements_factures_taux', 'facture_lignes']))
  })

  it('un exercice validé fige le mouvement réservé : il n’est plus « à classer », il reste parmi les non rapprochées', async () => {
    poserLesVentes()
    monter(false, TRESORERIE, [2026], 'trimestrielle', 'exonere', () => {}, true)
    expect((await screen.findByText(NON_RAPPROCHEES)).textContent).toMatch(/^2 /)
    expect(screen.queryByText(RESERVES)).toBeNull()
    // Le chèque figé qui attend son mouvement se dit encore : il se rattache au crédit d'après (étape VF7a).
    expect((await screen.findByText(SANS_MOUVEMENT)).textContent).toMatch(/^1 /)
  })
})

// L'EXEMPLAIRE D'UNE FACTURE SOURCE (ligne 28.65, étape VF6a) : la Vue d'ensemble lit la source des factures émises avec
// elles, et l'exemplaire d'une facture source ne se compte pas parmi les pièces qui jugent une pièce comme une pièce qui
// compte ; celui d'une facture qui n'est pas source, comme hier. Le calcul de chaque point est éprouvé à part
// (lib/pointsDeLaChecklist.test.ts) ; ici, le CÂBLAGE de la lecture. Données FICTIVES.
describe('ChecklistTab — l’exemplaire d’une facture source (VF6a)', () => {
  const POINT = /pièces? validées? sans catégorie — invisibles? en compta/
  // Deux ventes validées sans catégorie : l'une désignée exemplaire de la facture F2026-0007, l'autre ordinaire.
  const exemplaire = piece({
    id: 'ex', type_piece: 'vente', statut: 'validee', date_piece: '2026-03-14', montant_ttc: 120, facture_id: 'f1', nom_fichier: 'F2026-0007.pdf',
  })
  const ordinaire = piece({ id: 'or', type_piece: 'vente', statut: 'validee', date_piece: '2026-03-20', montant_ttc: 60 })

  it('ne compte pas l’exemplaire d’une facture source parmi les pièces sans catégorie', async () => {
    poser({ validees: [exemplaire, ordinaire], factures: [{ ...factureEmise({ superpdp_invoice_id: null }), source_de_la_vente: true }] })
    monter()
    expect((await screen.findByText(POINT)).textContent).toMatch(/^1 /)
  })

  it('compte celui d’une facture qui n’est pas source, comme hier', async () => {
    poser({ validees: [exemplaire, ordinaire], factures: [{ ...factureEmise({ superpdp_invoice_id: null }), source_de_la_vente: false }] })
    monter()
    expect((await screen.findByText(POINT)).textContent).toMatch(/^2 /)
  })
})

// L'OUVERTURE DE L'EXERCICE QUI SUIT LE DERNIER VALIDÉ, CONFRONTÉE À LA CLÔTURE DU PRÉCÉDENT (ligne 33, O33-Q3) : un écart
// retient la validation depuis O33-Q1, et la Vue d'ensemble le dit avant le geste, en erreur, avec un renvoi à l'onglet Bilan.
// Le calcul est éprouvé à part (lib/pointsDeLaChecklist.test.ts) ; ici, le CÂBLAGE des lectures : tout le brouillon, les
// catégories, les pièces, la reprise, les soldes reportés — lus en entier, sinon le point se tait ET l'écran le dit. Données
// FICTIVES : 2024 validé, l'apport de l'exploitant (1 000 € en banque face au 108).
describe('ChecklistTab — l’ouverture de l’exercice qui suit le dernier validé reprend la clôture du précédent (O33-Q3)', () => {
  const ecritureDApport = (id: string, compte: string, sens: 'debit' | 'credit'): EcritureBrouillon => ({
    id, dossier_id: 'dossier-de-test', piece_id: null, ligne_bancaire_id: null, date: '2024-01-02', compte, libelle: 'Apport de l’exploitant',
    montant: 1000, sens, statut: 'validee', created_at: '2024-01-02T10:00:00Z', immobilisation_id: null, vehicule_id: null,
    declaration_tva_id: null, cotisation_id: null, encaissement_id: null, facture_id: null, ...NON_VALIDEE,
  })
  const APPORT = [ecritureDApport('a1', '512000', 'debit'), ecritureDApport('a2', '108000', 'credit')]
  const reporte = (id: string, compte: string, sens: 'debit' | 'credit', montant: number): SoldeReporte => ({
    id, dossier_id: 'dossier-de-test', date: '2025-01-01', compte, libelle: `Compte ${compte}`, sens, montant,
    source_nom: 'Exercice 2024 validé', source_empreinte: 'b'.repeat(64), created_at: '2025-01-01T00:00:00Z', ...A_NOUVEAU_NON_VALIDE,
  })
  const OUVERTURE_JUSTE = [reporte('s1', '512000', 'debit', 1000), reporte('s2', '101000', 'credit', 1000)]
  const OUVERTURE_EN_ECART = [reporte('s1', '512000', 'debit', 1000.01), reporte('s2', '101000', 'credit', 1000.01)]
  const POINT = /L'ouverture de l'exercice 2025 ne reprend pas la clôture de 2024 : 2 comptes et 2 rubriques du bilan en écart\./
  const ANCRE = /^Relevés bancaires \d{4}$/

  it('dit l’écart en erreur, sans nombre devant, avec son détail, et mène à l’onglet Bilan', async () => {
    poser({ ecritures: APPORT, soldes: OUVERTURE_EN_ECART })
    const onNavigate = vi.fn()
    monter(false, TRESORERIE, [2024], 'trimestrielle', 'exonere', onNavigate)

    const ligne = (await screen.findByText(POINT)).closest('.check-ligne') as HTMLElement
    // Un point qui ne compte rien : le libellé commence par la phrase, pas par « 1 ».
    expect(ligne.querySelector('.check-ligne-libelle')!.textContent).toMatch(/^L'ouverture de l'exercice 2025/)
    expect(ligne.querySelector('.check-dot')!.className).toContain('check-manque')
    expect(ligne.querySelector('.check-ligne-detail')!.textContent.replace(/[\u00a0\u202f]/g, ' ')).toContain("est dans l'onglet Bilan de l'exercice 2025, à la ligne « Ouverture ».")
    fireEvent.click(within(ligne).getByRole('button', { name: 'Voir l’ouverture dans le bilan' }))
    expect(onNavigate).toHaveBeenCalledWith('bilan')
    // Rendue hors d'un exercice choisi, la tuile ne compte aucun préalable (VUE-SEV-Q1 (A)) : elle dit « à traiter », jamais
    // « bloque la validation » — ce sont les préalables de Clôture qui le disent, sous un exercice (le cas plus bas).
    const tuileDesAnomalies = screen.getByText('Anomalies').closest('.kpi') as HTMLElement
    expect(tuileDesAnomalies.textContent).toMatch(/à traiter/)
    expect(tuileDesAnomalies.textContent).not.toMatch(/bloque/)
    expect(tuileDesAnomalies.className).not.toContain('kpi-danger')
  })

  it('se tait quand l’ouverture reprend la clôture', async () => {
    poser({ ecritures: APPORT, soldes: OUVERTURE_JUSTE })
    monter(false, TRESORERIE, [2024])

    // L'ancre : la liste est rendue (une absence vérifiée sur un écran en chargement serait verte pour rien).
    await screen.findAllByText(ANCRE)
    expect(screen.queryByText(POINT)).toBeNull()
  })

  it('ne lit que les soldes reportés de CE dossier : ceux d’un autre ne font pas un écart', async () => {
    poser({ ecritures: APPORT, soldes: [...OUVERTURE_JUSTE, { ...reporte('autre', '512000', 'debit', 5), dossier_id: 'autre-dossier' }] })
    monter(false, TRESORERIE, [2024])

    await screen.findAllByText(ANCRE)
    expect(screen.queryByText(POINT)).toBeNull()
  })

  it('se tait sans exercice validé : rien à confronter, quelles que soient les lectures', async () => {
    poser({ ecritures: APPORT, soldes: OUVERTURE_EN_ECART })
    monter(false, TRESORERIE, [])

    await screen.findAllByText(ANCRE)
    expect(screen.queryByText(POINT)).toBeNull()
  })

  // Une collection lue en partie — plafonnée (le serveur annonce plus qu'il ne rend) ou refusée — rend le point muet, jamais
  // « pas d'écart ». Chaque lecture de la confrontation a son cas : le brouillon, les catégories, les deux piles de pièces, la
  // reprise et les soldes reportés.
  const LECTURES = [
    { table: 'ecritures_brouillon', bandeau: /Les données du dossier n'ont pas pu être lues en entier/ },
    { table: 'categories', bandeau: /Les données du dossier n'ont pas pu être lues en entier/ },
    { table: 'pieces:validee', bandeau: /Les données du dossier n'ont pas pu être lues en entier/ },
    { table: 'pieces:a_valider', bandeau: /Les données du dossier n'ont pas pu être lues en entier/ },
    { table: 'a_nouveaux', bandeau: /Les à-nouveaux du dossier n'ont pas pu être lus en entier/ },
    { table: 'soldes_reportes', bandeau: /Les soldes reportés des exercices validés n'ont pas pu être lus en entier/ },
  ]
  for (const { table, bandeau } of LECTURES) {
    it(`se tait et le dit quand « ${table} » est lue en partie`, async () => {
      poser({ ecritures: APPORT, soldes: OUVERTURE_EN_ECART, tronquees: [table] })
      monter(false, TRESORERIE, [2024])

      await screen.findByText(bandeau)
      expect(screen.queryByText(POINT)).toBeNull()
    })
  }

  it('se tait et le dit quand les soldes reportés sont refusés — sans le bandeau des points des autres lectures', async () => {
    poser({ ecritures: APPORT, soldes: OUVERTURE_EN_ECART, refusees: ['soldes_reportes'] })
    monter(false, TRESORERIE, [2024])

    await screen.findByText(/Les soldes reportés des exercices validés n'ont pas pu être lus en entier/)
    expect(screen.queryByText(POINT)).toBeNull()
    // Les autres points portent sur tout ce qu'ils lisent : leur silence vaut, le bandeau de leurs lectures ne paraît pas.
    expect(screen.queryByText(/Les données du dossier n'ont pas pu être lues/)).toBeNull()
  })

  it('ne dit rien des soldes reportés quand ils sont lus en entier', async () => {
    poser({ ecritures: APPORT, soldes: OUVERTURE_EN_ECART })
    monter(false, TRESORERIE, [2024])

    await screen.findByText(POINT)
    expect(screen.queryByText(/Les soldes reportés des exercices validés n'ont pas pu être lus/)).toBeNull()
  })
})

// LA JUMELLE INVERSÉE (ligne 28.65, chantier EC-Q3, étape VF6e ; lib/ventesJumelles.ts) : dans un dossier dont les factures
// sont la source de leurs ventes, la pièce que le pont rattache à une facture sans être désignée est « à désigner », en
// attention ; deux exemplaires désignés d'une facture source ne sont pas une vente comptée deux fois ; une pièce déclarée
// hors des factures dont le TTC est celui d'une facture source sans exemplaire validé se vérifie (VF6-Q4). Ce que le module
// ne voit pas : que l'écran lise la source et le montant des factures, la bascule du dossier, et se taise sur une lecture
// partielle. Données FICTIVES.
describe('ChecklistTab — la jumelle inversée (VF6e)', () => {
  const A_DESIGNER = /pièces? de vente qui (correspond|correspondent) à une facture émise : à désigner comme l’exemplaire de cette facture/
  const HORS_FACTURES = /pièces? déclarées? vente hors des factures dont le montant est celui d’une facture source/
  const EN_DOUBLE = /portées? par plusieurs pièces/
  const source = factureEmise({ id: 'fs', numero: 'F2026-0021', superpdp_invoice_id: 21, date_emission: '2026-04-02' })
  const factures = [{ ...source, source_de_la_vente: true, montant_ttc: 360 }]
  const recue = piece({
    id: 'recue', source: 'superpdp', superpdp_invoice_id: 21, type_piece: 'vente', nom_fichier: 'original-0021.xml', date_piece: '2026-04-02',
  })
  const declaree = piece({
    id: 'pd', type_piece: 'vente', statut: 'validee', part_personnelle_centimes: null, vente_hors_des_factures: true, nom_fichier: 'formation.pdf',
    date_piece: '2026-06-30', montant_ttc: 360,
  })

  it('basculé : la pièce à désigner et la vente déclarée à vérifier, en attention, nommées, et menées à Justificatifs', async () => {
    poser({ aValider: [recue], validees: [declaree], factures })
    const onglets: DossierTab[] = []
    monter(false, TRESORERIE, [], 'trimestrielle', 'exonere', (tab) => { onglets.push(tab) }, true)
    const aDesigner = await screen.findByText(A_DESIGNER)
    expect(aDesigner.textContent).toMatch(/^1 /)
    expect(screen.getByText(/« original-0021\.xml » : F2026-0021\. Dans ce dossier, une pièce de vente ne se valide que désignée/)).toBeDefined()
    expect(screen.getByText(HORS_FACTURES).textContent).toMatch(/^1 /)
    expect(screen.getByText(/« formation\.pdf », 360,00\s€ : F2026-0021\./)).toBeDefined()
    const pastille = (motif: RegExp) => screen.getByText(motif).closest('.check-ligne')!.querySelector('.check-dot')!.className
    expect(pastille(A_DESIGNER)).toContain('check-attention')
    expect(pastille(HORS_FACTURES)).toContain('check-attention')
    aDesigner.closest('.check-ligne')!.querySelector('button')!.click()
    expect(onglets).toEqual(['pieces'])
  })

  it('basculé : la jumelle et le PDF tous deux désignés d’une facture source ne sont pas une vente comptée deux fois', async () => {
    const pdf = piece({ id: 'pdf', type_piece: 'vente', statut: 'validee', facture_id: 'fs', nom_fichier: 'F2026-0021.pdf' })
    // L'ancre : un achat validé sans catégorie, dont le point paraît forcément (l'exemplaire, lui, n'en réclame pas).
    const ancre = piece({ id: 'ancre', statut: 'validee' })
    poser({ aValider: [{ ...recue, facture_id: 'fs' }], validees: [pdf, ancre], factures })
    monter(false, TRESORERIE, [], 'trimestrielle', 'exonere', () => {}, true)
    expect((await screen.findByText(/sans catégorie/)).textContent).toMatch(/^1 /)
    expect(screen.queryByText(EN_DOUBLE)).toBeNull()
    expect(screen.queryByText(A_DESIGNER)).toBeNull()
    // Les mêmes pièces hors d'un dossier basculé, la facture source de rien : comptée deux fois, comme hier.
    cleanup()
    poser({ aValider: [{ ...recue, facture_id: 'fs' }], validees: [pdf], factures: [{ ...source, source_de_la_vente: false, montant_ttc: 360 }] })
    monter()
    expect((await screen.findByText(EN_DOUBLE)).textContent).toMatch(/^1 /)
  })

  it('les pièces ou les factures lues en partie : les deux points se taisent, et le bandeau le dit', async () => {
    for (const table of ['factures_emises', 'pieces:a_valider']) {
      poser({ aValider: [recue], validees: [declaree], factures, tronquees: [table] })
      const { unmount } = monter(false, TRESORERIE, [], 'trimestrielle', 'exonere', () => {}, true)
      expect((await screen.findAllByText(/n’ont pas pu être lues en entier|n'ont pas pu être lues en entier/)).length, table).toBeGreaterThan(0)
      expect(screen.queryByText(A_DESIGNER), table).toBeNull()
      expect(screen.queryByText(HORS_FACTURES), table).toBeNull()
      unmount()
    }
  })

  it('hors d’un dossier basculé : rien à désigner', async () => {
    poser({ aValider: [recue], validees: [declaree], factures: [{ ...source, source_de_la_vente: false, montant_ttc: 360 }] })
    monter()
    await screen.findByText(/sans catégorie/)
    expect(screen.queryByText(A_DESIGNER)).toBeNull()
    expect(screen.queryByText(HORS_FACTURES)).toBeNull()
  })
})

// LA CAISSE DANS LA VUE D'ENSEMBLE (ligne 26.6, étape C3b), le drapeau levé : ses points paraissent sur une caisse lue, se
// taisent sur une caisse lue en partie — et le bandeau le dit —, et la caisse absente n'ajoute rien. Des jeux FICTIFS.
describe('ChecklistTab — la caisse', () => {
  const APPORT = {
    id: 'oa', dossier_id: 'dossier-de-test', genre: 'apport', date: '2026-02-01', montant: 50, categorie_id: null, taux_tva: null,
    encaissements_du_jour: null, piece_id: null, origine: 'cabinet', remplace_id: null, cree_le: '2026-02-01T18:00:00Z', cree_par: 'u',
    retire_le: null, retire_par: null,
  }
  const POINT = /opérations? de caisse dont l’écriture manque/
  const ANCRE = /non rapprochées?/

  it('une opération sans son écriture : le point, son détail, et le bouton qui mène à la caisse', async () => {
    poser({ lignes: [ligne({ id: 'a-traiter', statut: 'non_rapprochee', piece_id: null, cotisation_id: null })] })
    caisseDuTest.lecture = (dossierId) => ({ dossierId, enBase: true, lignes: [APPORT], complete: true, motif: null })
    const allerA = vi.fn()
    monter(false, TRESORERIE, [], 'trimestrielle', 'exonere', allerA)
    const point = (await screen.findByText(POINT)).closest('.check-ligne') as HTMLElement
    expect(within(point).getByText(POINT).textContent).toMatch(/^1 /)
    within(point).getByText(/le 01\/02\/2026, apport de 50,00\s€ \(écriture absente\)\./)
    await act(async () => { fireEvent.click(within(point).getByRole('button', { name: 'Voir la caisse' })) })
    expect(allerA).toHaveBeenCalledWith('caisse')
  })

  it('lue en partie : ses points se taisent, et le bandeau le dit', async () => {
    poser({ lignes: [ligne({ id: 'a-traiter', statut: 'non_rapprochee', piece_id: null, cotisation_id: null })] })
    caisseDuTest.lecture = (dossierId) => ({ dossierId, enBase: true, lignes: [APPORT], complete: false, motif: 'lecture interrompue' })
    monter()
    await screen.findByText(ANCRE)
    screen.getByText(/La caisse du dossier n.a pas pu être lue en entier \(lecture interrompue\)/)
    expect(screen.queryByText(POINT)).toBeNull()
  })

  it('NEUTRE : la caisse absente (le drapeau baissé) — ni point, ni bandeau', async () => {
    poser({ lignes: [ligne({ id: 'a-traiter', statut: 'non_rapprochee', piece_id: null, cotisation_id: null })] })
    monter()
    await screen.findByText(ANCRE)
    expect(screen.queryByText(POINT)).toBeNull()
    expect(screen.queryByText(/La caisse du dossier/)).toBeNull()
  })
})

// LES SAISIES DU CLIENT DANS SA CAISSE (ligne 26.6, étape C11 ; CAISSE2-Q1) : un point d'information, sur une caisse lue en
// entier, de ce que l'onglet Caisse n'a pas encore montré dans ce navigateur — muet sur une caisse lue en partie, et quand il
// n'y a rien. La mémoire du navigateur est celle de lib/caisseDuClientAuCabinet.ts. Des jeux FICTIFS.
describe('ChecklistTab — les saisies du client dans sa caisse', () => {
  const operation = (id: string, origine: 'cabinet' | 'client') => ({
    id, dossier_id: 'dossier-de-test', genre: 'apport', date: '2026-02-01', montant: 50, categorie_id: null, taux_tva: null,
    encaissements_du_jour: null, piece_id: null, origine, remplace_id: null, cree_le: '2026-02-01T18:00:00Z', cree_par: 'u',
    retire_le: null, retire_par: null,
  })
  const POINT = /saisies? par le client/
  const ANCRE = /non rapprochées?/
  afterEach(() => { localStorage.clear() })

  it('jamais vues dans ce navigateur : toutes celles du client se comptent, et le bouton mène à la caisse', async () => {
    poser({ lignes: [ligne({ id: 'a-traiter', statut: 'non_rapprochee', piece_id: null, cotisation_id: null })] })
    caisseDuTest.lecture = (dossierId) => ({
      dossierId, enBase: true, complete: true, motif: null,
      lignes: [operation('oc1', 'client'), operation('oc2', 'client'), operation('ok', 'cabinet')],
    })
    const allerA = vi.fn()
    monter(false, TRESORERIE, [], 'trimestrielle', 'exonere', allerA)
    const point = (await screen.findByText(POINT)).closest('section') as HTMLElement
    expect(point.getAttribute('aria-label')).toBe('Saisies du client dans sa caisse')
    expect(within(point).getByText(POINT).textContent)
      .toBe('2 opérations de caisse saisies par le client, que ce navigateur ne vous a pas encore montrées dans l’onglet Caisse : elles comptent déjà, marquées « par le client ».')
    await act(async () => { fireEvent.click(within(point).getByRole('button', { name: 'Ouvrir la caisse' })) })
    expect(allerA).toHaveBeenCalledWith('caisse')
  })

  it('vues en partie : seules les suivantes se comptent', async () => {
    localStorage.setItem('jd-precompta-caisse-vue-dossier-de-test', JSON.stringify(['oc1']))
    poser({ lignes: [ligne({ id: 'a-traiter', statut: 'non_rapprochee', piece_id: null, cotisation_id: null })] })
    caisseDuTest.lecture = (dossierId) => ({
      dossierId, enBase: true, complete: true, motif: null, lignes: [operation('oc1', 'client'), operation('oc2', 'client')],
    })
    monter()
    expect((await screen.findByText(POINT)).textContent).toMatch(/^1 opération de caisse saisie par le client que l’onglet Caisse ne vous a pas encore montrée sur ce navigateur/)
  })

  // diff-3#1 : l'onglet ne retient « vue » qu'une saisie de l'exercice affiché (caisse-tab#1). En janvier 2027, sous 2026, la saisie
  // du client datée de 2027 revenait à chaque visite, sous une phrase qui disait « depuis votre dernière visite » : le bouton
  // mène désormais à l'exercice où elle se voit, et la phrase ne parle plus de visite.
  function Exercice() {
    const { annee } = useAnnee()
    return <output aria-label="exercice de l’en-tête">{String(annee)}</output>
  }
  it('une saisie d’un autre exercice : le bouton ouvre la caisse sous son exercice, sans parler de « dernière visite »', async () => {
    localStorage.setItem('jd-precompta-caisse-vue-dossier-de-test', JSON.stringify(['oc1']))
    poser({ lignes: [ligne({ id: 'a-traiter', statut: 'non_rapprochee', piece_id: null, cotisation_id: null })] })
    caisseDuTest.lecture = (dossierId) => ({
      dossierId, enBase: true, complete: true, motif: null,
      lignes: [operation('oc1', 'client'), { ...operation('oc2027', 'client'), date: '2027-01-10' }],
    })
    const onNavigate = vi.fn()
    render(
      <AvecExercicesValides annees={[]}>
        <AnneeProvider defaut={2026}>
          <Exercice />
          <ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={null} codeNaf={null} ventesParLesFactures={false} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" statutTva="exonere" modele={TRESORERIE} onNavigate={onNavigate} />
        </AnneeProvider>
      </AvecExercicesValides>,
    )
    const point = (await screen.findByText(POINT)).closest('section') as HTMLElement
    expect(within(point).getByText(POINT).textContent).not.toMatch(/dernière visite/)
    expect(screen.getByLabelText('exercice de l’en-tête').textContent).toBe('2026')
    await act(async () => { fireEvent.click(within(point).getByRole('button', { name: 'Ouvrir la caisse' })) })
    expect(screen.getByLabelText('exercice de l’en-tête').textContent).toBe('2027')
    expect(onNavigate).toHaveBeenCalledWith('caisse')
  })

  it('toutes vues, ou aucune du client : rien ; lue en partie : rien non plus', async () => {
    localStorage.setItem('jd-precompta-caisse-vue-dossier-de-test', JSON.stringify(['oc1']))
    poser({ lignes: [ligne({ id: 'a-traiter', statut: 'non_rapprochee', piece_id: null, cotisation_id: null })] })
    caisseDuTest.lecture = (dossierId) => ({ dossierId, enBase: true, complete: true, motif: null, lignes: [operation('oc1', 'client'), operation('ok', 'cabinet')] })
    const { unmount } = monter()
    await screen.findByText(ANCRE)
    expect(screen.queryByText(POINT)).toBeNull()
    unmount()
    localStorage.clear()
    caisseDuTest.lecture = (dossierId) => ({ dossierId, enBase: true, complete: false, motif: 'lecture interrompue', lignes: [operation('oc1', 'client')] })
    monter()
    await screen.findByText(ANCRE)
    expect(screen.queryByText(POINT)).toBeNull()
  })
})

// NOE6 : le câblage de l'écran — le code NAF du dossier et le module du cabinet passent aux points ; le drapeau baissé, rien.
describe('les contrôles des paiements de l’assurance maladie (NOE6)', () => {
  const POINT = /dans la période d’un import, qu’aucun paiement importé ne justifie/
  const ANCRE = /non rapprochées?/
  function monterAvec(codeNaf: string | null, imports = [{ id: 'i1', dossier_id: 'dossier-de-test', periode_du: '2026-03-01', periode_au: '2026-03-31' }],
    lecture: unknown = {
      dossierId: 'dossier-de-test', etat: 'lus',
      imports: { lignes: imports, complete: true },
      paiements: { lignes: [], complete: true }, associations: { lignes: [], complete: true },
    }, modele: ModeleComptable = TRESORERIE) {
    poser({ lignes: [ligne({ id: 'cpam', date: '2026-03-04', libelle: 'VIR CPAM FICTIF', montant: 123.45, statut: 'non_rapprochee', piece_id: null })] })
    assuranceMaladieDuTest.lecture = lecture
    return render(
      <AvecExercicesValides annees={[]}>
        <ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={null} codeNaf={codeNaf} ventesParLesFactures={false} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" statutTva="exonere" modele={modele} onNavigate={() => {}} />
      </AvecExercicesValides>,
    )
  }

  it('le drapeau levé, un dossier de santé : le crédit de l’assurance maladie sans paiement se dit, sans son libellé', async () => {
    assuranceMaladieDuTest.leve = true
    monterAvec('86.90E')
    const point = await screen.findByText(POINT)
    expect(point.closest('.check-ligne')?.textContent).not.toContain('FICTIF')
    expect(point.closest('.check-ligne')?.textContent).toContain('04/03/2026')
    // SAN-037, SAN-039, BNC-036 : l'aide de l'assurance maladie, que l'export CSV des paiements ne porte pas, dite sous le point
    // d'un dossier en trésorerie (lib/aidesDeLAssuranceMaladie.ts, relue le 06/12/2026).
    expect(point.closest('.check-ligne')?.textContent).toMatch(/n’est pas portée par l’export CSV des paiements\s:\sson crédit reste ici, et c’est une recette imposable/)
    expect(point.closest('.check-ligne')?.textContent).toContain('de l’année de son encaissement en trésorerie')
  })

  it('le drapeau levé, un dossier de santé en engagement : le point se dit, sans la phrase des aides (relecture du 06/12/2026)', async () => {
    assuranceMaladieDuTest.leve = true
    monterAvec('86.90E', undefined, undefined, ENGAGEMENT)
    const point = await screen.findByText(POINT)
    expect(point.closest('.check-ligne')?.textContent).toContain('04/03/2026')
    expect(point.closest('.check-ligne')?.textContent).not.toContain('Une aide de l’assurance maladie')
  })

  it('le drapeau baissé : rien, comme hier', async () => {
    assuranceMaladieDuTest.leve = false
    monterAvec('86.90E')
    await screen.findByText(ANCRE)
    expect(screen.queryByText(POINT)).toBeNull()
  })

  it('le drapeau levé, mais un dossier hors de la santé sans import : rien (la règle de la section)', async () => {
    assuranceMaladieDuTest.leve = true
    monterAvec('62.01Z', [])
    await screen.findByText(ANCRE)
    expect(screen.queryByText(POINT)).toBeNull()
    expect(screen.queryByText(/hors des périodes importées/)).toBeNull()
    expect(screen.queryByText(/n’est pas portée par l’export CSV/)).toBeNull()
  })

  // Une lecture des paiements refusée ne tait que leurs cinq points : jamais « les données du dossier » entières — la Vue
  // d'ensemble d'un dossier que la section n'offre pas reste celle d'hier, et celle d'un dossier de santé dit ce qui se tait.
  it('les paiements refusés, un dossier hors de la santé : aucun bandeau, comme hier', async () => {
    monterAvec('62.01Z', [], { dossierId: 'dossier-de-test', etat: 'echec', motif: 'refus de la base' })
    await screen.findByText(ANCRE)
    expect(screen.queryByText(/Les données du dossier n'ont pas pu être lues/)).toBeNull()
    expect(screen.queryByText(/assurance maladie/)).toBeNull()
  })

  it('les paiements refusés, un dossier de santé : leurs points se taisent, et la Vue d’ensemble le dit d’eux seuls', async () => {
    monterAvec('86.90E', [], { dossierId: 'dossier-de-test', etat: 'echec', motif: 'refus de la base' })
    expect(await screen.findByText(/Les paiements de l’assurance maladie ne se lisent pas \(refus de la base\).*leur silence ne prouve rien/)).toBeTruthy()
    expect(screen.queryByText(/Les données du dossier n'ont pas pu être lues/)).toBeNull()
    expect(screen.queryByText(POINT)).toBeNull()
  })
})

describe('ChecklistTab — les bordereaux de télétransmission déjà déposés (BOR6T-Q2)', () => {
  const BOUTON = 'Chercher les bordereaux déjà déposés'

  it('ne cherche rien à l’ouverture, une seule fois sous deux clics, puis nomme par la date et ouvre la fiche', async () => {
    poser({})
    const onNavigate = vi.fn()
    monter(false, TRESORERIE, [], 'trimestrielle', 'exonere', onNavigate)
    const bouton = await screen.findByRole('button', { name: BOUTON })
    expect(bordereauxDuTest.appels).toBe(0)
    // Avant le clic : le titre, ce que la recherche fait, le bouton — jamais la réserve d'une recherche qui n'a pas eu lieu.
    expect(screen.getByText(/^La recherche lit, sur cet ordinateur/)).toBeDefined()
    expect(screen.queryByText(/sans texte lu/)).toBeNull()
    expect(screen.queryByText(/ne se juge pas/)).toBeNull()
    bordereauxDuTest.reponse = {
      etat: 'trouves',
      bordereaux: [
        { type: 'document', id: 'd1', deposeLe: '2026-01-05' },
        { type: 'piece', id: 'p1', deposeLe: '2026-02-01' },
      ],
      sansTexte: { pieces: 4, documents: 0 },
    }
    act(() => { fireEvent.click(bouton); fireEvent.click(bouton) })
    expect(bordereauxDuTest.appels).toBe(1)
    await act(async () => { bordereauxDuTest.liberer?.() })
    expect(await screen.findByText('Pièce déposée le 01/02/2026')).toBeDefined()
    expect(screen.getByText('Document déposé le 05/01/2026')).toBeDefined()
    // Après elle, avec son résultat : ce qu'elle n'a pas pu examiner, en mots simples.
    expect(screen.getByText('4 pièces sans texte lu n’ont pas pu être examinées.')).toBeDefined()
    // Le point de la liste, en attention.
    expect(screen.getByText(/^2 pièces? ou documents? déjà au dossier/)).toBeDefined()
    const ouvrir = screen.getAllByRole('button', { name: 'Ouvrir sa fiche' })
    fireEvent.click(ouvrir[1])
    expect(onNavigate).toHaveBeenCalledWith('pieces', { dossierId: 'dossier-de-test', type: 'piece', id: 'p1' })
    fireEvent.click(ouvrir[0])
    expect(onNavigate).toHaveBeenCalledWith('documents', { dossierId: 'dossier-de-test', type: 'document', id: 'd1' })
  })

  it('une recherche qui n’a pas tout lu ne dit ni « aucun » ni un point', async () => {
    poser({})
    monter()
    bordereauxDuTest.reponse = { etat: 'incomplete', motif: 'les textes lus : coupée' }
    fireEvent.click(await screen.findByRole('button', { name: BOUTON }))
    await act(async () => { bordereauxDuTest.liberer?.() })
    expect(await screen.findByText(/rien ne se conclut/)).toBeDefined()
    expect(screen.queryByText(/^Aucune pièce ni aucun document/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Ouvrir sa fiche' })).toBeNull()
    expect(screen.queryByText(/déjà au dossier dont le texte lu/)).toBeNull()
    expect(screen.queryByText(/sans texte lu/)).toBeNull()
  })

  it('une recherche finie qui a tout examiné ne dit aucune réserve', async () => {
    poser({})
    monter()
    bordereauxDuTest.reponse = { etat: 'trouves', bordereaux: [], sansTexte: { pieces: 0, documents: 0 } }
    fireEvent.click(await screen.findByRole('button', { name: BOUTON }))
    await act(async () => { bordereauxDuTest.liberer?.() })
    expect(await screen.findByText(/^Aucune pièce ni aucun document/)).toBeDefined()
    expect(screen.queryByText(/sans texte lu/)).toBeNull()
  })
})

describe('ChecklistTab — les numéros de sécurité sociale déjà déposés (PATIENT-DOC-Q1)', () => {
  const BOUTON = 'Chercher les numéros de sécurité sociale déjà déposés'

  it('le drapeau baissé, ni carte ni bouton', async () => {
    poser({})
    monter()
    await screen.findByRole('button', { name: 'Chercher les bordereaux déjà déposés' })
    expect(screen.queryByRole('button', { name: BOUTON })).toBeNull()
    expect(screen.queryByText('Numéros de sécurité sociale déjà déposés')).toBeNull()
  })

  it('levé : rien à l’ouverture, une seule recherche sous deux clics, nommée par la date, jamais le numéro, et la fiche ouverte', async () => {
    numerosDuTest.leve = true
    poser({})
    const onNavigate = vi.fn()
    monter(false, TRESORERIE, [], 'trimestrielle', 'exonere', onNavigate)
    const bouton = await screen.findByRole('button', { name: BOUTON })
    expect(numerosDuTest.appels).toBe(0)
    numerosDuTest.reponse = {
      etat: 'trouves', depots: [{ type: 'piece', id: 'p9', deposeLe: '2026-03-02' }], sansTexte: { pieces: 0, documents: 1 },
    }
    act(() => { fireEvent.click(bouton); fireEvent.click(bouton) })
    expect(numerosDuTest.appels).toBe(1)
    await act(async () => { numerosDuTest.liberer?.() })
    expect(await screen.findByText('Pièce déposée le 02/03/2026')).toBeDefined()
    expect(screen.getByText(/^Celui-ci porte un numéro de sécurité sociale/)).toBeDefined()
    expect(screen.getByText('1 document sans texte lu n’a pas pu être examiné.')).toBeDefined()
    expect(screen.getByText(/^1 pièce ou document déjà au dossier dont le texte lu porte un numéro/)).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir sa fiche' }))
    expect(onNavigate).toHaveBeenCalledWith('pieces', { dossierId: 'dossier-de-test', type: 'piece', id: 'p9' })
  })

  it('levé : une recherche qui n’a pas tout lu ne dit ni « aucun » ni un point', async () => {
    numerosDuTest.leve = true
    poser({})
    monter()
    numerosDuTest.reponse = { etat: 'incomplete', motif: 'les textes lus : coupée' }
    fireEvent.click(await screen.findByRole('button', { name: BOUTON }))
    await act(async () => { numerosDuTest.liberer?.() })
    expect(await screen.findByText(/^La recherche n’a pas pu tout lire.*tels documents/)).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Ouvrir sa fiche' })).toBeNull()
    expect(screen.queryByText(/dont le texte lu porte un numéro/)).toBeNull()
  })
})

describe('ChecklistTab — les factures d’achat reçues hors de la plateforme (FE-007)', () => {
  const BOUTON = 'Chercher les factures reçues hors de la plateforme'

  it('ne cherche rien à l’ouverture, une seule fois sous deux clics, puis nomme par la date et ouvre la fiche', async () => {
    poser({})
    const onNavigate = vi.fn()
    monter(false, TRESORERIE, [], 'trimestrielle', 'exonere', onNavigate)
    const bouton = await screen.findByRole('button', { name: BOUTON })
    expect(horsPlateformeDuTest.appels).toBe(0)
    expect(screen.queryByText(/fournisseur établi en France reçues? hors de la plateforme/)).toBeNull()
    horsPlateformeDuTest.reponse = {
      etat: 'trouvees', sansTexte: 2,
      factures: [{ id: 'p1', datePiece: '2026-10-12', signal: 'tva_fr' }],
    }
    act(() => { fireEvent.click(bouton); fireEvent.click(bouton) })
    expect(horsPlateformeDuTest.appels).toBe(1)
    await act(async () => { horsPlateformeDuTest.liberer?.() })
    expect(await screen.findByText(/^Pièce du 12\/10\/2026 — numéro de TVA français lu/)).toBeDefined()
    expect(screen.getByText('2 pièces d’achat sans texte lu n’ont pas pu être examinées.')).toBeDefined()
    // Le point de la liste, en attention, avec les cas légitimes dits.
    expect(screen.getByText(/^1 facture d’achat d’un fournisseur établi en France reçue hors de la plateforme/)).toBeDefined()
    fireEvent.click(screen.getAllByRole('button', { name: 'Ouvrir sa fiche' })[0])
    expect(onNavigate).toHaveBeenCalledWith('pieces', { dossierId: 'dossier-de-test', type: 'piece', id: 'p1' })
  })

  it('une recherche qui n’a pas tout lu ne dit ni « aucune » ni un point', async () => {
    poser({})
    monter()
    horsPlateformeDuTest.reponse = { etat: 'incomplete', motif: 'les textes lus : coupée' }
    fireEvent.click(await screen.findByRole('button', { name: BOUTON }))
    await act(async () => { horsPlateformeDuTest.liberer?.() })
    expect(await screen.findByText(/^La recherche n’a pas pu tout lire \(les textes lus/)).toBeDefined()
    expect(screen.queryByText(/^Aucune pièce d’achat lue/)).toBeNull()
    expect(screen.queryByText(/fournisseur établi en France reçues? hors de la plateforme depuis/)).toBeNull()
  })
})

// LE BOUTON D'UN POINT MÈNE À L'EXERCICE OÙ SES ÉLÉMENTS SE VOIENT (relecture adverse du 28/11/2026) : les points comptent tout le
// dossier, Pièces et Banque ne montrent que l'exercice de l'en-tête. La répétition générale rejoue 2025 dans le dossier pendant que
// l'en-tête s'ouvre sur 2026 : « 2 pièces validées sans catégorie » menait à Pièces sous 2026, qui n'en montrait aucune.
describe('ChecklistTab — le bouton d’un point règle l’exercice de l’en-tête sur celui de ses éléments', () => {
  function Exercice() {
    const { annee } = useAnnee()
    return <output aria-label="exercice de l’en-tête">{String(annee)}</output>
  }
  function monterSous(defaut: number, onNavigate: (tab: DossierTab) => void, statutTva: StatutTva | null = 'exonere') {
    return render(
      <AvecExercicesValides annees={[]}>
        <AnneeProvider defaut={defaut}>
          <Exercice />
          <ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={null} codeNaf={null} ventesParLesFactures={false} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" statutTva={statutTva} modele={TRESORERIE} onNavigate={onNavigate} />
        </AnneeProvider>
      </AvecExercicesValides>,
    )
  }
  const exerciceAffiche = () => screen.getByLabelText('exercice de l’en-tête').textContent

  it('deux pièces de 2025 sans catégorie : l’en-tête passe de 2026 à 2025, puis Pièces s’ouvre', async () => {
    poser({ validees: [
      piece({ id: 'p1', statut: 'validee', date_piece: '2025-03-10', montant_ttc: 12 }),
      piece({ id: 'p2', statut: 'validee', date_piece: '2025-09-10', montant_ttc: 15, storage_hash: 'b'.repeat(64) }),
    ] })
    const onNavigate = vi.fn()
    monterSous(2026, onNavigate)
    const libelle = await screen.findByText(/^2 pièces? validées? sans catégorie/)
    expect(exerciceAffiche()).toBe('2026')
    fireEvent.click(within(libelle.closest('.check-ligne') as HTMLElement).getByRole('button', { name: 'Catégoriser ces pièces' }))
    expect(exerciceAffiche()).toBe('2025')
    expect(onNavigate).toHaveBeenCalledWith('pieces')
  })

  it('des pièces de deux exercices : l’en-tête passe à « toutes »', async () => {
    poser({ validees: [
      piece({ id: 'p1', statut: 'validee', date_piece: '2025-03-10', montant_ttc: 12 }),
      piece({ id: 'p2', statut: 'validee', date_piece: '2026-02-10', montant_ttc: 15, storage_hash: 'b'.repeat(64) }),
    ] })
    monterSous(2026, () => {})
    const libelle = await screen.findByText(/^2 pièces? validées? sans catégorie/)
    fireEvent.click(within(libelle.closest('.check-ligne') as HTMLElement).getByRole('button', { name: 'Catégoriser ces pièces' }))
    expect(exerciceAffiche()).toBe('toutes')
  })

  it('un mouvement non rapproché de 2025 : Banque s’ouvre sur 2025', async () => {
    poser({ lignes: [ligne({ id: 'l1', date: '2025-12-20', statut: 'non_rapprochee', piece_id: null })] })
    const onNavigate = vi.fn()
    monterSous(2026, onNavigate)
    const libelle = await screen.findByText(/^1 lignes? bancaires? non rapprochées?/)
    fireEvent.click(within(libelle.closest('.check-ligne') as HTMLElement).getByRole('button', { name: 'Voir les opérations à rapprocher' }))
    expect(exerciceAffiche()).toBe('2025')
    expect(onNavigate).toHaveBeenCalledWith('banque')
  })

  // VUE-Q3 (A) : le bouton ouvre Banque sur le filtre que la phrase du point désigne. Données FICTIVES.
  it('un mouvement ignoré : Banque s’ouvre sur le filtre « Ignorés », que la phrase nomme', async () => {
    poser({ lignes: [ligne({ id: 'l1', date: '2026-03-20', statut: 'ignoree', piece_id: null })] })
    const onNavigate = vi.fn()
    monterSous(2026, onNavigate)
    const libelle = await screen.findByText(/^1 mouvements? ignorés?/)
    expect(libelle.closest('.check-ligne')?.textContent?.replace(/[\u00a0\u202f]/g, ' ')).toContain('Dans Banque, filtre « Ignorés »')
    fireEvent.click(within(libelle.closest('.check-ligne') as HTMLElement).getByRole('button', { name: 'Voir les mouvements ignorés' }))
    expect(onNavigate).toHaveBeenCalledWith('banque', undefined, 'ignoree')
  })

  it('un point sans exercice (le statut de TVA) ne touche pas à l’en-tête', async () => {
    poser({})
    monterSous(2026, () => {}, null)
    fireEvent.click(await screen.findByRole('button', { name: 'Préciser le statut' }))
    expect(exerciceAffiche()).toBe('2026')
  })
})

// LA DAS2 DE L'AN DERNIER (lib/etatDas2.ts) : par la vraie lecture de la Vue d'ensemble, le point dit le bénéficiaire au-delà du
// seuil quand tout est lu ; les CATÉGORIES tronquées (le poste qui fait une pièce d'honoraires), il se tait — jamais un compte
// plus court affirmé sur une lecture partielle.
describe('ChecklistTab — la DAS2 de l’an dernier se tait sur des catégories lues en partie', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-02-10T12:00:00Z')) })
  afterEach(() => { vi.useRealTimers() })
  const RETRO = { id: 'c-retro', dossier_id: null, code: 'retro', libelle: 'Rétrocessions', ordre: 3, compte_comptable: '622600', poste_2035: 'Honoraires rétrocédés' }
  const retrocession = piece({ id: 'r1', statut: 'validee', date_piece: '2025-03-01', tiers: 'Remplaçante fictive', montant_ht: 3000, montant_tva: 0, montant_ttc: 3000, categorie_id: 'c-retro' })
  const paiement = ligne({ id: 'm-r1', date: '2025-03-10', montant: -3000, statut: 'rapprochee', piece_id: 'r1' })
  const POINT = /bénéficiaire d’honoraires ou de rétrocessions versés l’an dernier/

  it('lu en entier, le point nomme le bénéficiaire', async () => {
    poser({ validees: [retrocession], categories: [RETRO], lignes: [paiement] })
    monter()
    expect(await screen.findByText(POINT)).toBeTruthy()
  })
  it('les catégories tronquées, le point se tait', async () => {
    poser({ validees: [retrocession], categories: [RETRO], lignes: [paiement], tronquees: ['categories'] })
    monter()
    expect(await screen.findByText(/n'ont pas pu être lues en entier/)).toBeTruthy()
    expect(screen.queryByText(POINT)).toBeNull()
  })
})

// RELECTURE ADVERSE DU 12/12/2026 (la Vue d'ensemble, premier écran d'un dossier) : le câblage de ses tuiles, de ses documents
// attendus, de sa coche et de ses textes vides. Données FICTIVES.
describe('ChecklistTab — relecture adverse du 12/12/2026', () => {
  function Exercice() {
    const { annee } = useAnnee()
    return <output aria-label="exercice de l’en-tête">{String(annee)}</output>
  }
  function monterSous(defaut: number, onNavigate: (tab: DossierTab) => void = () => {}) {
    return render(
      <AvecExercicesValides annees={[]}>
        <AnneeProvider defaut={defaut}>
          <Exercice />
          <ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={null} codeNaf={null} ventesParLesFactures={false} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" statutTva="exonere" modele={TRESORERIE} onNavigate={onNavigate} />
        </AnneeProvider>
      </AvecExercicesValides>,
    )
  }
  const exerciceAffiche = () => screen.getByLabelText('exercice de l’en-tête').textContent

  describe('en janvier, l’exercice révolu se réclame : ses boutons ouvrent son exercice', () => {
    beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2027-01-15T12:00:00Z')) })
    afterEach(() => { vi.useRealTimers() })

    it('« Relevés bancaires 2026 » : Banque s’ouvre sur 2026, pas sur l’exercice de l’en-tête', async () => {
      poser({ validees: [piece({ id: 'v1', statut: 'validee', date_piece: '2027-01-05' })] })
      const onNavigate = vi.fn()
      monterSous(2027, onNavigate)
      const libelle = await screen.findByText('Relevés bancaires 2026')
      fireEvent.click(within(libelle.closest('.check-ligne') as HTMLElement).getByRole('button', { name: 'Importer le relevé manquant' }))
      expect(exerciceAffiche()).toBe('2026')
      expect(onNavigate).toHaveBeenCalledWith('banque')
    })

    // JANV-Q2 (décision du cabinet du 19/12/2026) : la tuile « Relevés » porte l'exercice que le cabinet clôt encore — hier
    // l'année en cours, « — » tout janvier, faute de mois révolu.
    it('la tuile « Relevés 2026 » : ses douze mois attendus, et Banque s’ouvre sur 2026', async () => {
      poser({ validees: [piece({ id: 'v1', statut: 'validee', date_piece: '2027-01-05' })] })
      const onNavigate = vi.fn()
      monterSous(2027, onNavigate)
      const tuile = (await screen.findByText('Relevés 2026')).closest('button') as HTMLElement
      expect(screen.queryByText('Relevés 2027')).toBeNull()
      expect(tuile.textContent).toContain('0/ 12')
      expect(tuile.textContent).toContain('12 mois manquants')
      fireEvent.click(tuile)
      expect(exerciceAffiche()).toBe('2026')
      expect(onNavigate).toHaveBeenCalledWith('banque')
    })

    it('la tuile « Relevés » : 2027 une fois 2026 clos, ou validé', async () => {
      poser({ clotures: [{ annee: 2026 }] })
      monterSous(2027)
      const tuile = (await screen.findByText('Relevés 2027')).closest('button') as HTMLElement
      expect(tuile.textContent).toContain('aucun mois encore révolu')
      cleanup()
      poser({})
      render(
        <AvecExercicesValides annees={[2026]}>
          <AnneeProvider defaut={2027}>
            <ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={null} codeNaf={null} ventesParLesFactures={false} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" statutTva="exonere" modele={TRESORERIE} onNavigate={vi.fn()} />
          </AnneeProvider>
        </AvecExercicesValides>,
      )
      expect(await screen.findByText('Relevés 2027')).toBeTruthy()
    })

    it('la tuile « Relevés » : 2027 quand la première année tenue est 2027', async () => {
      poser({})
      render(
        <AvecExercicesValides annees={[]}>
          <AnneeProvider defaut={2027}>
            <ChecklistTab premiereAnneeTenueLue={2027} premiereAnneeTenue={2027} codeNaf={null} ventesParLesFactures={false} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" statutTva="exonere" modele={TRESORERIE} onNavigate={vi.fn()} />
          </AnneeProvider>
        </AvecExercicesValides>,
      )
      expect(await screen.findByText('Relevés 2027')).toBeTruthy()
      expect(screen.queryByText('Relevés 2026')).toBeNull()
    })

    it('« Factures / pièces 2026 » : Pièces s’ouvre sur 2026', async () => {
      poser({ validees: [piece({ id: 'v1', statut: 'validee', date_piece: '2027-01-05' })] })
      monterSous(2027)
      const libelle = await screen.findByText('Factures / pièces 2026')
      fireEvent.click(within(libelle.closest('.check-ligne') as HTMLElement).getByRole('button', { name: 'Voir les pièces' }))
      expect(exerciceAffiche()).toBe('2026')
    })
  })

  it('la tuile « Pièces à valider » ouvre Pièces sur l’exercice de ces pièces', async () => {
    poser({ aValider: [piece({ id: 'a1', statut: 'a_valider', date_piece: '2025-04-02' })] })
    const onNavigate = vi.fn()
    monterSous(2026, onNavigate)
    const tuile = (await screen.findByText('Pièces à valider')).closest('button') as HTMLElement
    fireEvent.click(tuile)
    expect(exerciceAffiche()).toBe('2025')
    expect(onNavigate).toHaveBeenCalledWith('pieces')
  })

  it('la tuile « Relevés » de l’année ouvre Banque sur cette année', async () => {
    // L'année du jour de Paris, celle que la tuile porte, jamais celle de l'horloge de la machine dans son fuseau.
    const { annee } = anneeEtMoisEcoules()
    // L'exercice précédent clos : la tuile porte l'année en cours (JANV-Q2, sinon l'exercice encore réclamé).
    poser({ clotures: [{ annee: annee - 1 }] })
    const onNavigate = vi.fn()
    monterSous(annee - 1, onNavigate)
    fireEvent.click((await screen.findByText(`Relevés ${annee}`)).closest('button') as HTMLElement)
    expect(exerciceAffiche()).toBe(String(annee))
    expect(onNavigate).toHaveBeenCalledWith('banque')
  })

  it('une lecture partielle n’affirme ni « rien à signaler » ni « rien à compléter »', async () => {
    poser({ tronquees: ['categories'] })
    monter()
    expect(await screen.findByText(/n'ont pas pu être lues en entier/)).toBeTruthy()
    expect(screen.queryByText(/Rien à signaler pour l'instant/)).toBeNull()
    expect(screen.queryByText(/^Rien à compléter —/)).toBeNull()
    expect(screen.queryByText('rien à signaler')).toBeNull()
    expect(screen.getAllByText(/dans ce qui a pu être lu — la lecture est partielle/).length).toBeGreaterThan(0)
  })

  it('tout lu, le vide se dit encore (garde symétrique)', async () => {
    poser({})
    monter()
    await screen.findByText(/^Relevés \d{4}$/)
    expect(screen.queryAllByText(/^Rien à (signaler pour l'instant|compléter)/).length).toBeGreaterThan(0)
    expect(screen.queryAllByText(/dans ce qui a pu être lu/)).toHaveLength(0)
  })

  // LES TUILES ET LE GRAPHIQUE SUR UNE LECTURE PARTIELLE (relecture adverse du câblage, 12/12/2026, après celle du matin) : la tuile
  // « Anomalies » se taisait déjà ; « Pièces à valider » disait « aucune pièce en attente », pastille verte, d'une pile lue en
  // partie, « Trésorerie » un solde tiré d'un brouillon lu en partie, le graphique « Aucune écriture bancaire générée », et
  // « Relevés » un compte de mois reçus d'un relevé lu en partie.
  const tuile = (libelle: string | RegExp) => (screen.getByText(libelle).closest('.kpi') as HTMLElement)

  it('« Pièces à valider » ne dit ni « aucune » ni un compte d’une pile lue en partie', async () => {
    poser({ tronquees: ['pieces:a_valider'] })
    monter()
    await screen.findByText(/n'ont pas pu être lues en entier/)
    const t = tuile('Pièces à valider')
    expect(t.textContent).not.toMatch(/aucune pièce en attente/)
    expect(t.querySelector('.kpi-valeur')?.textContent).toBe('—')
    expect(t.className).toContain('kpi-neutral')
    expect(t.textContent).toMatch(/lues en partie/)
  })

  it('« Trésorerie » ne tire aucun solde, et le graphique n’affirme rien, d’un brouillon lu en partie', async () => {
    poser({
      ecritures: [{
        id: 'e1', dossier_id: 'dossier-de-test', piece_id: 'p1', ligne_bancaire_id: 'l1', date: '2026-02-10',
        compte: '512000', libelle: 'Prélèvement', montant: 300, sens: 'credit', statut: 'brouillon', created_at: '2026-02-10T00:00:00Z',
      }],
      tronquees: ['ecritures_brouillon'],
    })
    monter()
    await screen.findByText(/n'ont pas pu être lues en entier/)
    const t = tuile('Trésorerie (brouillon)')
    expect(t.querySelector('.kpi-valeur')?.textContent).toBe('—')
    expect(t.className).toContain('kpi-neutral')
    expect(t.textContent).toMatch(/écritures lues en partie/)
    expect(screen.queryByText(/Aucune écriture bancaire générée/)).toBeNull()
    expect(screen.getByText(/ce graphique ne se trace pas sur une partie/)).toBeTruthy()
  })

  it('des comptes bancaires illisibles : le graphique ne dit pas « aucune écriture bancaire »', async () => {
    poser({ refusees: ['comptes_bancaires'] })
    monter()
    await screen.findByText(/n'ont pas pu être lues en entier/)
    expect(screen.queryByText(/Aucune écriture bancaire générée/)).toBeNull()
    expect(screen.getByText(/ce graphique ne sait pas quels comptes sont la banque/)).toBeTruthy()
  })

  it('« Relevés » ne compte aucun mois d’un relevé lu en partie', async () => {
    poser({ tronquees: ['lignes_bancaires'] })
    monter()
    await screen.findByText(/n'ont pas pu être lues en entier/)
    const t = tuile(/^Relevés \d{4}$/)
    expect(t.querySelector('.kpi-valeur')?.textContent).toBe('—')
    expect(t.className).toContain('kpi-neutral')
    expect(t.textContent).toMatch(/relevé lu en partie/)
  })

  it('tout lu, les tuiles disent leur compte et le graphique son vide (garde symétrique)', async () => {
    poser({})
    monter()
    await screen.findByText(/^Relevés \d{4}$/)
    expect(tuile('Pièces à valider').textContent).toMatch(/aucune pièce en attente/)
    expect(tuile('Trésorerie (brouillon)').textContent).toMatch(/aucune écriture bancaire/)
    expect(screen.getByText(/Aucune écriture bancaire générée/)).toBeTruthy()
  })

  it('deux clics sur la coche d’un justificatif, dans le même act : une seule écriture, aucune alerte', async () => {
    poser({})
    faux.parTable.informations_dossier = [{
      id: 'infos-1', dossier_id: 'dossier-de-test', vehicule_type: 'aucun', vehicule_libelle: null,
      jours_travailles_an: null, tickets_restaurant: true, justificatif_tickets_restaurant_recu: false,
      cheques_vacances: false, justificatif_cheques_vacances_recu: false, notes: null, updated_at: '2026-09-16T09:00:00Z',
    }]
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    monter()
    await screen.findByText('Justificatif titres-restaurant reçu')
    const coche = screen.getByTitle('Cliquer pour marquer comme reçu/non reçu')
    await act(async () => { coche.click(); coche.click() })
    expect(alerte).not.toHaveBeenCalled()
    expect((faux.parTable.informations_dossier[0] as InformationsDossier).justificatif_tickets_restaurant_recu).toBe(true)
    alerte.mockRestore()
  })
})

// LA TUILE « ANOMALIES » SANS 2035 ET SUR UNE LECTURE PARTIELLE (relecture adverse du 24/12/2026) : par la vraie lecture et le vrai
// crochet de Clôture. Un dossier neuf, tout lu, sous un exercice choisi : la 2035 de l'exercice choisi se calcule même vide
// (`exercices`, l'exercice de l'en-tête), et la tuile ne reste pas à « … » — le doute est réfuté, ce test le garde ; une lecture
// partielle : aucun chiffre, comme les autres tuiles de l'écran (établi, corrigé). Données FICTIVES.
describe('ChecklistTab — la tuile « Anomalies » sans 2035 et sur une lecture partielle', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-06-15T12:00:00Z')) })
  afterEach(() => { vi.useRealTimers() })
  const tuile = () => screen.getByText('Anomalies').closest('.kpi') as HTMLElement
  function monterSous(defaut: number, modele: ModeleComptable = TRESORERIE, ventesParLesFactures = false) {
    return render(
      <AvecExercicesValides annees={[]}>
        <AnneeProvider defaut={defaut}>
          <ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={null} codeNaf={null} ventesParLesFactures={ventesParLesFactures} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" statutTva="exonere" modele={modele} onNavigate={() => {}} />
        </AnneeProvider>
      </AvecExercicesValides>,
    )
  }

  for (const [nom, modele, ventes] of [['trésorerie', TRESORERIE, false], ['engagement', ENGAGEMENT, false], ['trésorerie, basculé', TRESORERIE, true]] as const) {
    it(`un dossier neuf, tout lu, sous un exercice (${nom}) : la tuile finit par dire ce que Clôture dit, jamais « … » pour toujours`, async () => {
      poser({})
      monterSous(2026, modele, ventes)
      await screen.findByText(/^Relevés \d{4}$/)
      await waitFor(() => expect(tuile().textContent).not.toContain('…'))
      // Ce que Clôture dit de 2026 en cours (le préalable `exercice-en-cours`), jamais « lus en partie » d'un dossier tout lu.
      expect(tuile().textContent).toContain('1 point qui bloque la validation de 2026')
      expect(tuile().className).toContain('kpi-danger')
    })
  }

  it('une lecture partielle : aucun chiffre, « — », comme « Pièces à valider »', async () => {
    poser({ tronquees: ['pieces:a_valider'] })
    monter()
    await screen.findByText(/n'ont pas pu être lues en entier/)
    expect(tuile().querySelector('.kpi-valeur')?.textContent).toBe('—')
    expect(tuile().className).toContain('kpi-neutral')
  })

  it('une lecture partielle sous un exercice : aucun chiffre non plus', async () => {
    poser({ tronquees: ['pieces:a_valider'] })
    monterSous(2026)
    await screen.findByText(/n'ont pas pu être lues en entier/)
    expect(tuile().querySelector('.kpi-valeur')?.textContent).toBe('—')
    expect(tuile().className).not.toContain('kpi-danger')
  })
})
