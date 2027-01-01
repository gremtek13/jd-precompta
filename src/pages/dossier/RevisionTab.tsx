import { useBanquesDuDossier } from '../../lib/useBanquesDuDossier'
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { lireTout } from '../../lib/lectureComplete'
import { messageErreur } from '../../lib/messageErreur'
import { estUneCoupureDuReseau } from '../../lib/coupureDuReseau'
import { anneeDe, anneeEtMoisEcoules, aujourdHuiAParis, formatDate, premierJourDuMoisCourant } from '../../lib/format'
import type { ModeleComptable } from '../../lib/engagement'
import type { PlanComptable } from '../../lib/planComptable'
import { lireLaChecklist } from '../../lib/checklistLecture'
import { pointsDeLaChecklist, type DonneesDeLaChecklist } from '../../lib/pointsDeLaChecklist'
import { phraseDuSilence } from '../../lib/controlesAssuranceMaladie'
import { controlesPourLaRevision, type ControleExistant } from '../../lib/controlesDeLaRevision'
import { inventaireDeLaRevision, inventaireDesControles } from '../../lib/inventaireDesControles'
import {
  argumentsDeJustifierSolde, revisionDeLExercice, type CompteEnRevision, type ContexteDeJustification, type DecisionComposee,
  type DonneesDeLaRevision, type EtatDuSolde, type RevisionDeLExercice,
} from '../../lib/revision'
import { DESCRIPTION_DES_CYCLES, type CycleRevision } from '../../lib/revisionCycles'
import { soldeEnMots, type DocumentPourRevision, type TypeDeReference } from '../../lib/revisionPreuves'
import { CAUSES_DU_CYCLE, ETAT_DU_CYCLE, ETAT_DU_SOLDE, PASTILLE_DU_VERDICT } from '../../lib/revisionLibelles'
import {
  argumentsDeConclureCycle, argumentsDeNoterRevision, argumentsDeRevoirCycle, cyclesDeLExercice, type ConclusionComposee,
  type ContexteDesCycles, type CycleRevu, type CyclesDeLExercice, type EtatDuCycle, type ExercicePourLesCycles,
} from '../../lib/revisionRevue'
import {
  argumentsDeFixerSeuil, argumentsDExpliquerVariation, revueAnalytiqueDeLExercice, type CleDeLigne, type ContexteDeLExplication, type ContexteDuSeuil,
  type LigneDeLaRevue, type ReperesAnnuels,
} from '../../lib/revueAnalytique'
import { donneesDeLaRevueAnalytique, identifiantDeLaLigne, memeCleDeLigne } from '../../lib/revueAnalytiqueEcran'
import { vehiculesAuReelDeLaRevue } from '../../lib/vehiculesAuReelDesMoteurs'
import { partsDesBiensDeLaRevue } from '../../lib/partProfessionnelleDesBiensDesMoteurs'
import { MOTIF_DES_PARTS_PERSONNELLES, partsPersonnellesPourLesMoteurs } from '../../lib/partsPersonnellesDesMoteurs'
import { lectureDuDossier, type LectureVentesFacturees } from '../../lib/ventesFactureesLecture'
import type { LectureDeLaCaisse } from '../../lib/caisseLecture'
import { paiementsParLaCaisseDuDossier } from '../../lib/paiementParLaCaisse'
import { recettesDeCaisseDuDossier, recettesPourLesMoteurs } from '../../lib/recettesDeCaisse'
import { ecrituresDesVentesPourLa2035 } from '../../lib/ecrituresVentesFactureesEcran'
import type { LectureSourcesDesEcrituresDeVente } from '../../lib/ecrituresVentesFactureesLecture'
import {
  argumentsDeConsigner, argumentsDeRetirer, entreesDuDossierPermanent, type ContexteDuDossierPermanent, type SaisieDuDossierPermanent,
} from '../../lib/dossierPermanent'
import { lireLeDossierPermanent } from '../../lib/dossierPermanentLecture'
import type {
  AvisRevueRevision, ControleReleveBancaire, NatureNoteRevision, PeriodiciteTva,
  RevisionConclusion, RevisionExplication, RevisionJustification, RevisionNote, RevisionPreuve, RevisionRevue, RevisionSeuil,
  SoldeReporte, StatutTva,
} from '../../lib/types'
import type { DossierTab } from '../../lib/ongletsDossier'
import { useAnnee } from '../../context/AnneeContext'
import { useExercicesValides } from '../../context/ExercicesValidesContext'
import { useAuth } from '../../context/AuthContext'
import { useModulesOuverts } from '../../context/ModulesOuverts'
import { estOuvert } from '../../lib/modulesDuCabinet'
import { useGardePanneau, usePanneauDroit } from '../../lib/panneauDroit'
import PanneauDroit from '../../components/PanneauDroit'
import BandeauLecturePartielle, { type AccordLecture } from '../../components/BandeauLecturePartielle'
import { useClotureDuDossier } from './useClotureDuDossier'
import { useRegleDuTiersDesPieces } from '../../lib/regleDuTiersDesPiecesLecture'
import { lireLesLecturesPartagees, type LecturesPartagees } from '../../lib/lecturesPartageesDuDossier'
import { ListePrealables } from './ValidationExerciceCard'
import type { PrealablesDeLaRevision } from '../../lib/prealablesDeLaRevision'
import KpiTile from '../../components/widgets/KpiTile'
import FicheSolde from './FicheSolde'
import FicheCycle, { type GesteDuCycle } from './FicheCycle'
import FicheExplication from './FicheExplication'
import RevueAnalytiqueSection, { type MotifDeLectureDeLaRevue } from './RevueAnalytiqueSection'
import DossierPermanentSection, { type LectureDuDossierPermanent } from './DossierPermanentSection'
import { anneesDActivite } from '../../lib/dossierPermanentEcran'
import FicheDossierPermanent from './FicheDossierPermanent'
import { useEcrituresLibres } from '../../lib/useEcrituresLibres'
import { ecrituresLibresPourLesMoteurs } from '../../lib/ecrituresLibresVue'
import { referenceDeLEcritureLibre } from '../../lib/ecrituresLibresDesExports'
import type { FicheDemandee } from '../../lib/ficheDemandee'
import { filtreDeBanqueDuDetail, type FiltreDeBanque } from '../../lib/filtreDeBanqueDemande'
import { typo, typoOuRien } from '../../lib/typographie'
import { sortiesDesDotationsHorsDeLaValidation } from '../../lib/sortiesDeLaValidation'
import { ECRITURES_DES_SORTIES_PREVUES } from '../../lib/rolesDeLaSortie'
import { caisseDesPreuves } from '../../lib/caisseDesPreuves'

/** Aller à un onglet ; vers Banque, sur le filtre que le contrôle désigne (VUE-Q3 (A), comme la Vue d'ensemble). */
type AllerA = (tab: DossierTab, fiche?: FicheDemandee, filtre?: FiltreDeBanque) => void

// LA RÉVISION DES SOLDES DE BILAN D'UN EXERCICE (ligne 41, étape R3 ; conception du 09/10/2026, HISTORIQUE.md, « LA
// RÉVISION DES COMPTES : LA CONCEPTION », § 4.1 à 4.3). Chaque solde de bilan au 31 décembre se JUSTIFIE par une pièce,
// s'ACCEPTE sur motif ou se SIGNALE en anomalie — une décision datée, à son auteur, qui ne s'efface pas : elle se
// remplace, et l'historique reste. L'état d'un solde se DÉDUIT (lib/revision.ts) ; l'application PROPOSE une preuve
// (lib/revisionPreuves.ts) et ne décide jamais à la place du cabinet. Les comptes et les contrôles existants se rangent
// par cycle (lib/revisionCycles.ts) ; ceux de la Vue d'ensemble sont les MÊMES points, tirés des mêmes lectures
// (lib/checklistLecture.ts, lib/pointsDeLaChecklist.ts).
//
// TOUT SE LIT EN ENTIER, ET RIEN NE SE DIT SUR UNE LECTURE PARTIELLE : un état déduit d'une liste tronquée mentirait, et
// une décision est une écriture. Avant la première réponse, « Chargement… » ; sur une lecture partielle, le bandeau de
// chacune, et ni état, ni preuve, ni geste.
//
// UNE DÉCISION S'ÉCRIT PAR `justifier_solde` SEULE (base, étape R1), sous un verrou `useRef` relâché APRÈS la relecture :
// ses refus se disent avant le clic (lib/revision.ts, `refusDeJustifierSolde`), et la base reste juge.
//
// Les hypothèses de l'étape R1 sont celles de la base (Q2, Q3, Q7, Q8, Q11) ; l'écran n'en tranche aucune autre, et dit
// ce qui reste au jugement du cabinet.
//
// LES CYCLES (étape R4, phase C ; conception, § 4.4) : chaque carte porte aussi le TRAVAIL du cycle — son état DÉDUIT
// (`cyclesDeLExercice`, jamais stocké), sa conclusion courante, ce que l'exercice précédent a laissé à suivre — et son
// panneau (`FicheCycle`, volet `cycle`) le programme proposé, la conclusion, le journal et la revue du chef. Les trois
// tables de l'étape se lisent EN ENTIER avec le reste ; une conclusion, une note et une revue s'écrivent par
// `conclure_cycle`, `noter_revision` et `revoir_cycle` SEULES, sous un verrou `useRef` relâché après la relecture. La
// revue ne s'offre qu'au chef du cabinet (hypothèse Q2) ; la base le vérifie de toute façon.
//
// LA REVUE ANALYTIQUE (étape R5, phase C ; conception, § 4.5) : une section de l'exercice révisé (`RevueAnalytiqueSection`) —
// le seuil de signification FIXÉ par le cabinet, le tableau de l'exercice face au précédent, les recettes mois par mois,
// les dépenses sans pièce — et son panneau (`FicheExplication`, volet `explication`). Le module (`lib/revueAnalytique.ts`)
// calcule et refuse ; l'écran lui donne ce qu'il a lu EN ENTIER (les lectures de la Vue d'ensemble, plus les seuils, les
// explications et les repères annuels) et n'écrit que par `fixer_seuil_de_signification` et `expliquer_variation` SEULES,
// sous un verrou `useRef` relâché après la relecture. Les quatre lectures propres à la revue, ratées, ne cachent pas
// l'onglet : la section dit pourquoi et ne montre rien.
//
// LE DOSSIER PERMANENT (étape R7, phase C ; conception, § 1.2, 3.3 et 3.7) : une section qui vaut pour TOUS les exercices
// (`DossierPermanentSection`) — les entrées courantes rangées dans l'ordre de A9, leur validité, ce que leur citation prouve
// encore, l'historique, les entrées retirées, et ce que la norme propose sans qu'aucune entrée le porte (une information) — et
// son panneau (`FicheDossierPermanent`, volet `dossier-permanent`). Sa lecture est à part : ratée ou partielle, elle seule se
// tait. Une entrée se consigne et se retire par `consigner_au_dossier_permanent` et `retirer_du_dossier_permanent` SEULES, sous
// un verrou `useRef` relâché après la relecture, relue aussi sur un refus.

interface MotifDeLecture { quoi: string; accord: AccordLecture; motif: string }

interface LectureDeLaRevision {
  checklist: DonneesDeLaChecklist
  reprise: DonneesDeLaRevision['reprise']
  reportes: SoldeReporte[]
  controlesReleves: ControleReleveBancaire[]
  documents: DocumentPourRevision[]
  decisions: RevisionJustification[]
  preuves: RevisionPreuve[]
  // Les tables des cycles (étape R4). Les lignes de `revision_notes` s'appellent ici le `journal`, comme dans le module :
  // une clé ou une lecture nommée `notes` serait comptée parmi les anciennes colonnes des notes internes.
  conclusions: RevisionConclusion[]
  journal: RevisionNote[]
  revues: RevisionRevue[]
  // La revue analytique (étape R5) : le seuil et les explications de TOUS les exercices (le précédent reprend sa chaîne),
  // et les repères annuels de l'onglet Estimation (le précédent s'y compare à défaut d'exercice validé).
  seuils: RevisionSeuil[]
  explications: RevisionExplication[]
  reperes: ReperesAnnuels
  motifs: MotifDeLecture[]
  // Les motifs des lectures de la revue analytique, À PART : ils ne cachent que sa section.
  motifsRevue: MotifDeLectureDeLaRevue[]
  // Les ventes facturées du dossier (ligne 28.6, étape VF3b1) : la 2035 de la revue les compte, comme celle de Clôture.
  // Elles ne servent qu'à la revue analytique — ni les soldes, ni les cycles, ni le dossier permanent ne les lisent —, et
  // leur lecture incomplète rejoint donc les motifs de la revue, qui se tait seule.
  ventesFacturees: LectureVentesFacturees
  // La caisse du dossier (ligne 26.6, étape C3a) : la 2035 de la revue en compte les recettes en espèces, comme celle de
  // Clôture. Elle ne sert qu'à la revue analytique, et sa lecture incomplète rejoint donc les motifs de la revue, qui se tait
  // seule ; le drapeau baissé, rien n'est lu (la caisse absente, qui ne change rien). Depuis l'étape C3b, c'est la lecture
  // même de la Vue d'ensemble (lib/checklistLecture.ts), dont les points de la caisse se tirent aussi : une lecture que deux
  // écrans comptent s'écrit une fois.
  caisse: LectureDeLaCaisse
  // Les sources des écritures des ventes facturées d'un dossier qui a basculé (VF4C3-Q1) : la 2035 de la revue en tire les
  // frais d'un mouvement d'encaissements, comme celle de Clôture. Nulles pour un dossier qui n'a pas basculé, jamais lues.
  // Une lecture incomplète ne cache que sa section. Depuis l'étape VF5f, c'est la lecture même de la Vue d'ensemble
  // (lib/checklistLecture.ts), dont deux points s'en tirent — lue une fois pour les deux.
  sourcesDesVentes: LectureSourcesDesEcrituresDeVente | null
  // Son motif quand elle n'est pas entière (étape VF5f) : les deux points des ventes facturées se taisent dans les cycles
  // Trésorerie et Recettes, et un bandeau le dit ; les soldes et les cycles demeurent, comme la revue le voulait déjà.
  ventesIncompletes: string | null
  // Le dossier permanent (étape R7), tous exercices, À PART : sa lecture ratée ou partielle ne cache que sa section.
  permanent: LectureDuDossierPermanent
  // Ce que la section lit D'AUTRE que ses entrées — les pièces et les documents, de quoi nommer une citation et dire son état —
  // quand l'une des deux lectures n'est pas entière. Elle seule se tait alors : les relevés, la revue analytique ou les cycles
  // lus en partie ne la regardent pas.
  motifsDuPermanent: MotifDeLecture[]
  // Le motif de la seule lecture de l'inventaire (ligne 35, INV6), quand elle n'est pas entière : la section ne rapproche alors
  // pas ses contrats des régularisations (R7), et le dit.
  inventaireIncomplet: string | null
}

// Le dossier permanent, lu EN ENTIER ; une lecture qui lève tombe du côté signalé — la section se tait et le dit.
async function lireLePermanent(dossierId: string): Promise<LectureDuDossierPermanent> {
  try {
    const lecture = await lireLeDossierPermanent(dossierId)
    return { lignes: lecture.lignes, complete: lecture.complete, motif: lecture.motif }
  } catch (erreur) {
    console.error(erreur)
    return { lignes: [], complete: false, motif: 'la lecture a échoué' }
  }
}

// Tout ce que la révision lit du dossier : les lectures de la Vue d'ensemble — ses points s'y rangent, et le module y
// trouve le brouillon, la reprise, le relevé, les pièces, le registre, les emprunts, les déclarations et les catégories —,
// et ce qu'elles ne portent pas : les soldes reportés, les contrôles de TOUS les relevés, les documents, les décisions de
// la révision et leurs preuves. Le dossier ENTIER, tous exercices : l'ouverture lit ceux d'avant, la reprise le précédent,
// une citation sa source quel que soit son exercice.
// `bascule` : le réglage du dossier — un dossier qui n'a pas basculé ne lit pas les sources de ses écritures de vente.
// `plan` : le plan du dossier (ligne 43), que la Vue d'ensemble lit avec lui. `partagees` : les lectures prises une fois pour la Vue
// d'ensemble et pour Clôture (lib/lecturesPartageesDuDossier.ts) — au montage, Clôture reçoit les mêmes ; après un geste, la
// révision seule relit, et les prend pour elle.
async function lireLaRevision(dossierId: string, bascule: boolean, plan: PlanComptable, partagees: LecturesPartagees): Promise<LectureDeLaRevision> {
  const [
    checklist, lectureControles, lectureDocuments, lectureDecisions, lecturePreuves, lectureConclusions,
    lectureJournal, lectureRevues, lectureSeuils, lectureExplications, lectureReperes, lectureReperesDesPostes, permanent,
    ventesFacturees,
  ] = await Promise.all([
    // Un dossier qui a basculé y lit aussi les sources de ses écritures de vente : elles servent à la revue, plus bas. Elle lit
    // aussi les soldes reportés (O33-Q3), que la révision reprend tels quels : une lecture que deux écrans comptent s'écrit une fois.
    lireLaChecklist(dossierId, bascule, plan, partagees),
    lireTout<ControleReleveBancaire>((debut, fin) =>
      supabase.from('controles_releves_bancaires').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    // Les colonnes que la révision lit, et le nom que l'écran montre : rien d'autre d'un document.
    lireTout<DocumentPourRevision>((debut, fin) =>
      supabase.from('documents_divers').select('id, nom_fichier, categorie, storage_hash', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    lireTout<RevisionJustification>((debut, fin) =>
      supabase.from('revision_justifications').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    lireTout<RevisionPreuve>((debut, fin) =>
      supabase.from('revision_preuves').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    // Les cycles, tous exercices : les points à suivre se lisent sur l'exercice précédent.
    lireTout<RevisionConclusion>((debut, fin) =>
      supabase.from('revision_conclusions').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    lireTout<RevisionNote>((debut, fin) =>
      supabase.from('revision_notes').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    lireTout<RevisionRevue>((debut, fin) =>
      supabase.from('revision_revues').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    // La revue analytique, tous exercices : le seuil et les explications d'un exercice se lisent en chaîne, et le précédent
    // reprend la sienne.
    lireTout<RevisionSeuil>((debut, fin) =>
      supabase.from('revision_seuils').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    lireTout<RevisionExplication>((debut, fin) =>
      supabase.from('revision_explications').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    // Les repères annuels de l'onglet Estimation, les colonnes que la base lit d'eux et rien d'autre.
    lireTout<ReperesAnnuels['annuels'][number]>((debut, fin) =>
      supabase.from('references_annuelles').select('annee, chiffre_affaires, resultat_net', { count: 'exact' })
        .eq('dossier_id', dossierId).order('annee').order('id').range(debut, fin),
    ),
    lireTout<ReperesAnnuels['postes'][number]>((debut, fin) =>
      supabase.from('references_postes_annuels').select('annee, poste, montant', { count: 'exact' })
        .eq('dossier_id', dossierId).order('annee').order('poste').order('id').range(debut, fin),
    ),
    lireLePermanent(dossierId),
    // Ne rejette jamais : refusée ou partielle, elle revient « incomplète », avec son motif. La lecture même de Clôture.
    partagees.ventesFacturees,
  ])
  const caisse = checklist.caisse
  // Chaque lecture a son bandeau : dire laquelle manque, c'est dire où chercher.
  const motifs: MotifDeLecture[] = []
  if (checklist.lectureIncomplete) motifs.push({ quoi: 'Les données du dossier', accord: 'lues', motif: checklist.lectureIncomplete })
  if (checklist.ouvertureIncomplete) motifs.push({ quoi: 'Les à-nouveaux du dossier', accord: 'lus', motif: checklist.ouvertureIncomplete })
  if (checklist.relevesIncoherents === null) {
    motifs.push({ quoi: 'Les relevés qui ne bouclent pas', accord: 'lus', motif: 'la lecture a échoué' })
  }
  if (checklist.doublonsTexte === null) {
    motifs.push({ quoi: 'Les doublons de contenu du dossier', accord: 'lus', motif: 'la lecture a échoué' })
  }
  if (checklist.infoInconnue) motifs.push({ quoi: 'Les informations complémentaires du dossier', accord: 'lues', motif: checklist.infoInconnue })
  if (checklist.clotureInconnue) motifs.push({ quoi: 'Les exercices clos du dossier', accord: 'lus', motif: checklist.clotureInconnue })
  if (checklist.soldesReportesIncomplets) {
    motifs.push({ quoi: 'Les soldes reportés des exercices validés', accord: 'lus', motif: checklist.soldesReportesIncomplets })
  }
  if (lectureControles.motif) motifs.push({ quoi: 'Les contrôles des relevés bancaires', accord: 'lus', motif: lectureControles.motif })
  if (lectureDocuments.motif) motifs.push({ quoi: 'Les documents du dossier', accord: 'lus', motif: lectureDocuments.motif })
  if (lectureDecisions.motif) motifs.push({ quoi: 'Les décisions de la révision', accord: 'lues', motif: lectureDecisions.motif })
  if (lecturePreuves.motif) motifs.push({ quoi: 'Les preuves citées par la révision', accord: 'lues', motif: lecturePreuves.motif })
  if (lectureConclusions.motif) motifs.push({ quoi: 'Les conclusions des cycles', accord: 'lues', motif: lectureConclusions.motif })
  if (lectureJournal.motif) motifs.push({ quoi: 'Le journal des cycles', accord: 'lu', motif: lectureJournal.motif })
  if (lectureRevues.motif) motifs.push({ quoi: 'Les revues des cycles', accord: 'lues', motif: lectureRevues.motif })
  const motifsDuPermanent: MotifDeLecture[] = []
  if (checklist.piecesIncompletes) motifsDuPermanent.push({ quoi: 'Les pièces du dossier', accord: 'lues', motif: checklist.piecesIncompletes })
  if (lectureDocuments.motif) motifsDuPermanent.push({ quoi: 'Les documents du dossier', accord: 'lus', motif: lectureDocuments.motif })
  const motifsRevue: MotifDeLectureDeLaRevue[] = []
  if (lectureSeuils.motif) motifsRevue.push({ quoi: 'Les seuils de signification', accord: 'lus', motif: lectureSeuils.motif })
  if (lectureExplications.motif) motifsRevue.push({ quoi: 'Les explications de la revue analytique', accord: 'lues', motif: lectureExplications.motif })
  if (lectureReperes.motif) motifsRevue.push({ quoi: 'Les repères annuels de l’onglet Estimation', accord: 'lus', motif: lectureReperes.motif })
  if (lectureReperesDesPostes.motif) motifsRevue.push({ quoi: 'Les repères par poste de l’onglet Estimation', accord: 'lus', motif: lectureReperesDesPostes.motif })
  if (ventesFacturees.etat === 'incomplete') motifsRevue.push({ quoi: 'Les ventes facturées du dossier', accord: 'lues', motif: ventesFacturees.motif })
  // Une caisse absente (le drapeau baissé) n'est pas une lecture qui manque : elle ne se dit pas.
  if (caisse.enBase && !caisse.complete) {
    motifsRevue.push({ quoi: 'La caisse du dossier', accord: 'lue', motif: caisse.motif ?? 'la lecture de la caisse est incomplète' })
  }
  return {
    checklist: { ...checklist, relevesIncoherents: checklist.relevesIncoherents ?? [], doublonsTexte: checklist.doublonsTexte ?? [] },
    reprise: checklist.aNouveaux,
    reportes: checklist.soldesReportes,
    controlesReleves: lectureControles.lignes,
    documents: lectureDocuments.lignes,
    decisions: lectureDecisions.lignes,
    preuves: lecturePreuves.lignes,
    conclusions: lectureConclusions.lignes,
    journal: lectureJournal.lignes,
    revues: lectureRevues.lignes,
    seuils: lectureSeuils.lignes,
    explications: lectureExplications.lignes,
    reperes: { annuels: lectureReperes.lignes, postes: lectureReperesDesPostes.lignes },
    motifs,
    motifsRevue,
    ventesFacturees,
    caisse,
    sourcesDesVentes: checklist.ventesFacturees,
    ventesIncompletes: checklist.ventesIncompletes,
    permanent,
    motifsDuPermanent,
    inventaireIncomplet: checklist.inventaireIncomplet,
  }
}

// L'avancement des cycles de l'exercice, en mots : « 9 cycles — revu : 1 ; en cours : 2 ; non commencé : 6. » L'état
// avant son nombre : il ne s'accorde pas.
function resumeDesCycles(avancement: Record<EtatDuCycle, number>): string {
  const total = Object.values(avancement).reduce((s, n) => s + n, 0)
  const parts = (Object.entries(avancement) as [EtatDuCycle, number][]).filter(([, n]) => n > 0)
    .map(([etat, n]) => `${ETAT_DU_CYCLE[etat].mot} : ${n}`)
  return `${total} cycle${total > 1 ? 's' : ''} — ${parts.join(' ; ')}.`
}

// Un résumé de l'avancement d'un cycle : « 3 soldes : 1 justifié, 2 à justifier ».
function resumeDeLAvancement(avancement: Record<EtatDuSolde, number>): string {
  const total = Object.values(avancement).reduce((s, n) => s + n, 0)
  const parts = (Object.entries(avancement) as [EtatDuSolde, number][]).filter(([, n]) => n > 0)
    .map(([etat, n]) => `${n} ${ETAT_DU_SOLDE[etat].mot}`)
  return `${total} solde${total > 1 ? 's' : ''} de bilan : ${parts.join(', ')}.`
}

export default function RevisionTab({ dossierId, modele, assujettiTva, periodiciteTva, statutTva, ventesParLesFactures, codeNaf, premiereAnneeTenue, onNavigate }: {
  dossierId: string
  // La première année que le cabinet tient pour ce dossier (NEUF3-Q3 (A), lib/premiereAnneeTenue.ts), nulle quand il ne l'a pas dite —
  // ou le drapeau baissé : les points de la Vue d'ensemble que la révision range dans ses cycles suivent la même règle qu'elle.
  // Sans valeur par défaut.
  premiereAnneeTenue: number | null
  // Le code NAF du dossier tel que lu (`undefined` tant qu'il ne l'est pas) : les contrôles des paiements de l'assurance maladie
  // (NOE6) ne se rangent que là où leur section s'offre, sous le module du cabinet.
  codeNaf: string | null | undefined
  // Le modèle ENTIER, sans valeur par défaut : il décide des cycles du dossier (les tiers en engagement) et de ses
  // preuves, comme de ses points de contrôle.
  modele: ModeleComptable
  assujettiTva: boolean
  periodiciteTva: PeriodiciteTva
  statutTva: StatutTva | null
  // Le réglage du dossier (`ventes_par_les_factures`) : basculé, la 2035 de la revue compte les frais d'un mouvement
  // d'encaissements (VF4C3-Q1), et l'onglet lit les sources des écritures de ses ventes. Sans valeur par défaut.
  ventesParLesFactures: boolean
  onNavigate: AllerA
}) {
  // Les banques du dossier (MCB5) : la composition des ventes facturées écrit la jambe de banque au 512 du mouvement.
  const { banques, relireLesComptes } = useBanquesDuDossier(dossierId, modele.plan)
  const { annee, setAnnee } = useAnnee()
  // LES PRÉALABLES DE LA VALIDATION (ligne 41) : la lecture et les calculs mêmes de Clôture (useClotureDuDossier), jamais une
  // seconde lecture ni une règle recopiée — la section « Avant de valider l'exercice » dit ce que la carte de Clôture juge.
  // Ses lectures, c'est l'onglet qui les lui passe au montage : celles qu'il prend une fois pour la Vue d'ensemble et pour elle.
  // La règle du tiers des pièces en santé (PATIENT-FEC-Q1), que les préalables lisent comme Clôture : le drapeau baissé, rien de lu.
  const tiersDesPieces = useRegleDuTiersDesPieces(dossierId, codeNaf, null)
  const cloture = useClotureDuDossier({ dossierId, assujettiTva, periodiciteTva, modele, ventesParLesFactures, lectures: 'de_l_appelant', tiersDesPieces })
  // Les écritures libres de l'expert-comptable (EL5), que la 2035 de la revue compte : le drapeau baissé, l'absence sans requête.
  const { lu: lectureDesLibres } = useEcrituresLibres(dossierId)
  const { exercices, frontiere } = useExercicesValides()
  const { session, estChef } = useAuth()
  // Le module des paiements de l'assurance maladie (NOE6) : ses contrôles ne se rangent que s'il est ouvert au cabinet.
  const { ouverts: modulesOuverts } = useModulesOuverts()
  const [lecture, setLecture] = useState<LectureDeLaRevision | null>(null)

  // La décision : un verrou d'exécution, posé avant le `try`, relâché après la relecture — un second clic du même
  // rendu enverrait une seconde décision, que la base refuserait (refus 10) sans que l'écran ait rien relu.
  const decisionEnCours = useRef(false)
  const [enCours, setEnCours] = useState(false)
  // Le refus d'une décision, gardé AVEC son exercice et son compte (relecture adverse du 12/12/2026) : un autre exercice choisi en
  // tête, le panneau du même compte ne dit pas le refus d'un exercice quitté.
  const [erreurDecision, setErreurDecision] = useState<{ annee: number; compte: string; message: string } | null>(null)

  // « Vérifier l'empreinte » de l'exercice précédent (`verifier_exercice_valide`) : la preuve du 101000 la lit. Gardée
  // AVEC l'exercice vérifié : un autre exercice choisi en tête ne s'en sert pas.
  const verificationEnCours = useRef(false)
  const [verification, setVerification] = useState<{ annee: number; resultat: boolean | null } | null>(null)
  // Son refus de même, AVEC l'exercice vérifié : il ne se dit pas sous le bouton qui vérifie un autre exercice.
  const [erreurVerification, setErreurVerification] = useState<{ annee: number; message: string } | null>(null)

  // Le panneau « justifier » vit dans le volet de droite ; sa garde retient une saisie non enregistrée.
  const panneau = usePanneauDroit('solde')
  const [compteOuvert, setCompteOuvert] = useState<string | null>(null)
  const ficheModifiee = useRef(false)
  const noterModification = useCallback((modifiee: boolean) => { ficheModifiee.current = modifiee }, [])
  const confirmerAbandon = useCallback(
    () => !ficheModifiee.current || window.confirm('La décision en cours de saisie n’est pas enregistrée. L’abandonner ?'),
    [],
  )
  useGardePanneau('solde', compteOuvert ? confirmerAbandon : null)

  // LE TRAVAIL D'UN CYCLE : un verrou d'exécution pour les trois fonctions, posé avant le `try` et relâché APRÈS la
  // relecture — un second clic du même rendu enverrait une seconde conclusion (que la base refuserait, refus 10), une
  // seconde note (qu'elle écrirait : le journal ne refuse pas un doublon) ou une seconde revue (refus 9). Une décision sur
  // un solde et le travail d'un cycle s'attendent l'un l'autre : chacun relit tout, et une relecture plus lente ne doit
  // pas écrire par-dessus celle qui suit l'autre écriture.
  const cycleEnCours = useRef(false)
  const [cycleOccupe, setCycleOccupe] = useState(false)
  const [erreurCycle, setErreurCycle] = useState<{ annee: number; cycle: CycleRevision; geste: GesteDuCycle; message: string } | null>(null)
  const panneauCycle = usePanneauDroit('cycle')
  const [cycleOuvert, setCycleOuvert] = useState<CycleRevision | null>(null)
  const cycleModifie = useRef(false)
  const noterModificationDuCycle = useCallback((modifie: boolean) => { cycleModifie.current = modifie }, [])
  const confirmerAbandonDuCycle = useCallback(
    () => !cycleModifie.current || window.confirm('La saisie en cours sur ce cycle n’est pas enregistrée. L’abandonner ?'),
    [],
  )
  useGardePanneau('cycle', cycleOuvert ? confirmerAbandonDuCycle : null)

  // LA REVUE ANALYTIQUE : un verrou d'exécution pour ses deux fonctions, posé avant le `try` et relâché APRÈS la relecture —
  // un second clic du même rendu enverrait un second seuil (que la base refuserait, refus 7) ou une seconde explication
  // (refus 10) sans que l'écran ait rien relu. Il s'attend avec les deux autres verrous de l'onglet : chacun relit tout.
  const revueEnCours = useRef(false)
  const [revueOccupee, setRevueOccupee] = useState(false)
  const [erreurRevue, setErreurRevue] = useState<{ annee: number; geste: 'seuil' | 'explication'; ligne: string | null; message: string } | null>(null)
  const panneauExplication = usePanneauDroit('explication')
  const [ligneOuverte, setLigneOuverte] = useState<CleDeLigne | null>(null)
  const explicationModifiee = useRef(false)
  const noterModificationDeLExplication = useCallback((modifiee: boolean) => { explicationModifiee.current = modifiee }, [])
  const confirmerAbandonDeLExplication = useCallback(
    () => !explicationModifiee.current || window.confirm('L’explication en cours de saisie n’est pas enregistrée. L’abandonner ?'),
    [],
  )
  useGardePanneau('explication', ligneOuverte ? confirmerAbandonDeLExplication : null)

  // LE DOSSIER PERMANENT : un verrou d'exécution pour ses deux fonctions, posé avant le `try` et relâché APRÈS la relecture — un
  // second clic du même rendu enverrait une seconde version (que la base refuserait, refus 8) ou un second retrait (refus 3 ou
  // 4) sans que l'écran ait rien relu. Il s'attend avec les trois autres verrous de l'onglet. Seul le dossier permanent est
  // relu : rien de ce que la révision lit ne dépend de lui.
  const permanentEnCours = useRef(false)
  const [permanentOccupe, setPermanentOccupe] = useState(false)
  const [erreurPermanent, setErreurPermanent] = useState<{ geste: 'consigner' | 'retirer'; entreeId: string | null; message: string } | null>(null)
  const panneauPermanent = usePanneauDroit('dossier-permanent')
  // Le panneau ouvert : une entrée nouvelle, ou la nouvelle version de l'entrée dont voici la PREMIÈRE version (la chaîne
  // garde son identité quand une version s'ajoute).
  const [permanentOuvert, setPermanentOuvert] = useState<{ premiere: string | null } | null>(null)
  const permanentModifie = useRef(false)
  const noterModificationDuPermanent = useCallback((modifie: boolean) => { permanentModifie.current = modifie }, [])
  const confirmerAbandonDuPermanent = useCallback(
    () => !permanentModifie.current || window.confirm('L’entrée en cours de saisie n’est pas enregistrée. L’abandonner ?'),
    [],
  )
  useGardePanneau('dossier-permanent', permanentOuvert ? confirmerAbandonDuPermanent : null)

  useEffect(() => {
    let annule = false
    // Une lecture que deux écrans comptent s'écrit une fois : les pièces, le relevé, le brouillon… prises ici une fois, pour la Vue
    // d'ensemble et pour Clôture, qui ne lit plus rien d'elle-même dans cet onglet (sa propre relecture, numérotée, écarte une
    // lecture d'avant).
    const lectures = lireLesLecturesPartagees(dossierId)
    void cloture.chargerAvec(lectures)
    void lireLaRevision(dossierId, ventesParLesFactures, modele.plan, lectures).then((lue) => { if (!annule) setLecture(lue) })
    return () => { annule = true }
    // Un dossier qui bascule relit les sources de ses ventes facturées.
  }, [dossierId, ventesParLesFactures, modele.plan])
  // Les comptes bancaires se relisent avec la révision et son relevé, après eux (relecture adverse du 27/11/2026,
  // lib/useBanquesDuDossier.ts).
  useEffect(() => { if (lecture !== null) relireLesComptes() }, [lecture, relireLesComptes])

  async function decider(decision: DecisionComposee): Promise<boolean> {
    if (decisionEnCours.current || cycleEnCours.current || revueEnCours.current || permanentEnCours.current || typeof annee !== 'number') return false
    // Posé AVANT le `try` et avant le premier `await` : un verrou posé après ne verrouille rien.
    decisionEnCours.current = true
    setEnCours(true)
    setErreurDecision(null)
    let ecrite = false
    try {
      const { error } = await supabase.rpc('justifier_solde', argumentsDeJustifierSolde(dossierId, annee, decision))
      if (error) {
        setErreurDecision({ annee, compte: decision.compte, message: messageErreur(error, 'La décision n’a pas pu être enregistrée.') })
      } else {
        ficheModifiee.current = false
        ecrite = true
      }
      // Relue dans les deux cas, AVANT de relâcher le verrou : écrite, la décision paraît dans l'historique et l'état du
      // solde change ; refusée, la base a peut-être vu ce que l'écran n'avait pas lu (une autre décision, une écriture).
      setLecture(await lireLaRevision(dossierId, ventesParLesFactures, modele.plan, lireLesLecturesPartagees(dossierId)))
    } finally {
      decisionEnCours.current = false
      setEnCours(false)
    }
    return ecrite
  }

  async function conclure(cycle: CycleRevision, composee: ConclusionComposee): Promise<boolean> {
    if (cycleEnCours.current || decisionEnCours.current || revueEnCours.current || permanentEnCours.current || typeof annee !== 'number') return false
    // Posé AVANT le `try` et avant le premier `await`.
    cycleEnCours.current = true
    setCycleOccupe(true)
    setErreurCycle(null)
    let ecrite = false
    try {
      const { error } = await supabase.rpc('conclure_cycle', argumentsDeConclureCycle(dossierId, annee, composee))
      if (error) {
        setErreurCycle({ annee, cycle, geste: 'conclure', message: messageErreur(error, 'La conclusion n’a pas pu être enregistrée.') })
      } else {
        ecrite = true
      }
      // Relue dans les deux cas, AVANT de relâcher le verrou : écrite, elle devient la courante et l'état du cycle change ;
      // refusée, la base a peut-être vu ce que l'écran n'avait pas lu (une autre conclusion prise depuis).
      setLecture(await lireLaRevision(dossierId, ventesParLesFactures, modele.plan, lireLesLecturesPartagees(dossierId)))
    } finally {
      cycleEnCours.current = false
      setCycleOccupe(false)
    }
    return ecrite
  }

  async function noter(cycle: CycleRevision, nature: NatureNoteRevision, texte: string): Promise<boolean> {
    if (cycleEnCours.current || decisionEnCours.current || revueEnCours.current || permanentEnCours.current || typeof annee !== 'number') return false
    cycleEnCours.current = true
    setCycleOccupe(true)
    setErreurCycle(null)
    let ecrite = false
    // Les notes du journal d'avant le geste : seule leur différence dit, après une coupure, si la note est partie.
    const dejaLues = new Set((lecture?.journal ?? []).map((n) => n.id))
    try {
      const { error } = await supabase.rpc('noter_revision', argumentsDeNoterRevision(dossierId, annee, cycle, nature, texte))
      if (error) {
        setErreurCycle({ annee, cycle, geste: 'noter', message: messageErreur(error, 'La note n’a pas pu être ajoutée au journal.') })
      } else {
        ecrite = true
      }
      const relue = await lireLaRevision(dossierId, ventesParLesFactures, modele.plan, lireLesLecturesPartagees(dossierId))
      setLecture(relue)
      // UNE RÉPONSE PERDUE NE LAISSE PAS LA NOTE AU FORMULAIRE (relecture adverse du 12/12/2026) : le journal ne se corrige ni ne se
      // retire, et la base ne refuse pas une note en double — la saisie gardée, un second clic l'aurait écrite deux fois. Le journal
      // relu en entier tranche : la même note (exercice, cycle, nature, texte) qui n'y était pas, la note est écrite, la saisie se
      // vide, sans refus à dire ; sinon rien n'est parti, la coupure se dit et la saisie reste pour un nouvel essai. Un journal lu en
      // partie ne tranche rien : les gestes ne sont alors plus offerts (le bandeau le dit).
      if (error && estUneCoupureDuReseau(error)
        && relue.journal.some((n) => !dejaLues.has(n.id) && n.annee === annee && n.cycle === cycle && n.nature === nature && n.texte === texte)) {
        ecrite = true
        setErreurCycle(null)
      }
    } finally {
      cycleEnCours.current = false
      setCycleOccupe(false)
    }
    return ecrite
  }

  async function revoir(cycle: CycleRevision, conclusionId: string, avis: AvisRevueRevision, observation: string | null): Promise<boolean> {
    if (cycleEnCours.current || decisionEnCours.current || revueEnCours.current || permanentEnCours.current || typeof annee !== 'number') return false
    cycleEnCours.current = true
    setCycleOccupe(true)
    setErreurCycle(null)
    let ecrite = false
    try {
      const { error } = await supabase.rpc('revoir_cycle', argumentsDeRevoirCycle(dossierId, annee, conclusionId, avis, observation))
      if (error) {
        setErreurCycle({ annee, cycle, geste: 'revoir', message: messageErreur(error, 'La revue n’a pas pu être enregistrée.') })
      } else {
        ecrite = true
      }
      setLecture(await lireLaRevision(dossierId, ventesParLesFactures, modele.plan, lireLesLecturesPartagees(dossierId)))
    } finally {
      cycleEnCours.current = false
      setCycleOccupe(false)
    }
    return ecrite
  }

  async function fixerSeuil(centimes: number, motif: string, remplaceId: string | null): Promise<boolean> {
    if (revueEnCours.current || decisionEnCours.current || cycleEnCours.current || permanentEnCours.current || typeof annee !== 'number') return false
    // Posé AVANT le `try` et avant le premier `await`.
    revueEnCours.current = true
    setRevueOccupee(true)
    setErreurRevue(null)
    let ecrit = false
    try {
      const { error } = await supabase.rpc('fixer_seuil_de_signification', argumentsDeFixerSeuil(dossierId, annee, centimes, motif, remplaceId))
      if (error) {
        setErreurRevue({ annee, geste: 'seuil', ligne: null, message: messageErreur(error, 'Le seuil n’a pas pu être enregistré.') })
      } else {
        ecrit = true
      }
      // Relue dans les deux cas, AVANT de relâcher le verrou : écrit, le seuil devient le courant et l'état des lignes change ;
      // refusé, la base a peut-être vu ce que l'écran n'avait pas lu (un autre seuil fixé depuis).
      setLecture(await lireLaRevision(dossierId, ventesParLesFactures, modele.plan, lireLesLecturesPartagees(dossierId)))
    } finally {
      revueEnCours.current = false
      setRevueOccupee(false)
    }
    return ecrit
  }

  async function expliquer(ligne: LigneDeLaRevue, explication: string, remplaceId: string | null): Promise<boolean> {
    if (revueEnCours.current || decisionEnCours.current || cycleEnCours.current || permanentEnCours.current || typeof annee !== 'number') return false
    revueEnCours.current = true
    setRevueOccupee(true)
    setErreurRevue(null)
    let ecrite = false
    try {
      const { error } = await supabase.rpc('expliquer_variation', argumentsDExpliquerVariation(dossierId, annee, ligne, explication, remplaceId))
      if (error) {
        setErreurRevue({
          annee, geste: 'explication', ligne: identifiantDeLaLigne(ligne.cle),
          message: messageErreur(error, 'L’explication n’a pas pu être enregistrée.'),
        })
      } else {
        ecrite = true
      }
      // Relue dans les deux cas : écrite, elle devient la courante ; refusée, la base a vu des montants ou une explication
      // que l'écran n'avait pas lus.
      setLecture(await lireLaRevision(dossierId, ventesParLesFactures, modele.plan, lireLesLecturesPartagees(dossierId)))
    } finally {
      revueEnCours.current = false
      setRevueOccupee(false)
    }
    return ecrite
  }

  async function consigner(saisie: SaisieDuDossierPermanent, remplaceId: string | null): Promise<boolean> {
    if (permanentEnCours.current || decisionEnCours.current || cycleEnCours.current || revueEnCours.current) return false
    // Posé AVANT le `try` et avant le premier `await`.
    permanentEnCours.current = true
    setPermanentOccupe(true)
    setErreurPermanent(null)
    let ecrite = false
    const envoyee = argumentsDeConsigner(dossierId, saisie, remplaceId)
    // Les entrées d'avant le geste : seule leur différence dit, après une coupure, si l'entrée est partie.
    const dejaLues = new Set((lecture?.permanent.lignes ?? []).map((e) => e.id))
    try {
      const { error } = await supabase.rpc('consigner_au_dossier_permanent', envoyee)
      if (error) {
        setErreurPermanent({ geste: 'consigner', entreeId: null, message: messageErreur(error, 'L’entrée n’a pas pu être consignée.') })
      } else {
        ecrite = true
        permanentModifie.current = false
      }
      // Relu dans les deux cas, AVANT de relâcher le verrou : écrite, l'entrée devient la courante ; refusée, la base a peut-être
      // vu ce que l'écran n'avait pas lu (une autre version consignée, l'entrée retirée depuis).
      const relu = await lireLePermanent(dossierId)
      setLecture((avant) => (avant === null ? avant : { ...avant, permanent: relu }))
      // UNE RÉPONSE PERDUE NE LAISSE PAS L'ENTRÉE AU PANNEAU (relecture adverse du 12/12/2026) : une entrée NEUVE ne se refuse pas en
      // double (aucune version à remplacer), et sa copie ne s'efface plus de l'historique. Le dossier permanent relu en entier
      // tranche : la même entrée (nature, titre, texte, citation, validité, version remplacée) qui n'y était pas, elle est écrite,
      // le panneau se ferme ; sinon rien n'est parti, la coupure se dit et la saisie reste pour un nouvel essai.
      if (error && estUneCoupureDuReseau(error) && relu.complete && relu.lignes.some((e) => !dejaLues.has(e.id)
        && e.nature === envoyee.p_nature && e.titre === envoyee.p_titre && e.texte === envoyee.p_texte
        && (e.piece_id?.toLowerCase() ?? null) === ((envoyee.p_citation as { piece_id?: string } | null)?.piece_id?.toLowerCase() ?? null)
        && (e.document_id?.toLowerCase() ?? null) === ((envoyee.p_citation as { document_id?: string } | null)?.document_id?.toLowerCase() ?? null)
        && e.valable_du === envoyee.p_valable_du && e.valable_jusqu_au === envoyee.p_valable_jusqu_au
        && e.remplace_id === envoyee.p_remplace_id)) {
        ecrite = true
        permanentModifie.current = false
        setErreurPermanent(null)
      }
    } finally {
      permanentEnCours.current = false
      setPermanentOccupe(false)
    }
    return ecrite
  }

  async function retirerDuPermanent(entreeId: string): Promise<boolean> {
    if (permanentEnCours.current || decisionEnCours.current || cycleEnCours.current || revueEnCours.current) return false
    permanentEnCours.current = true
    setPermanentOccupe(true)
    setErreurPermanent(null)
    let retiree = false
    try {
      const { error } = await supabase.rpc('retirer_du_dossier_permanent', argumentsDeRetirer(dossierId, entreeId))
      if (error) {
        setErreurPermanent({ geste: 'retirer', entreeId, message: messageErreur(error, 'L’entrée n’a pas pu être retirée.') })
      } else {
        retiree = true
      }
      const relu = await lireLePermanent(dossierId)
      setLecture((avant) => (avant === null ? avant : { ...avant, permanent: relu }))
    } finally {
      permanentEnCours.current = false
      setPermanentOccupe(false)
    }
    return retiree
  }

  async function verifierEmpreinte(anneeVerifiee: number) {
    if (verificationEnCours.current) return
    verificationEnCours.current = true
    setErreurVerification(null)
    try {
      const { data, error } = await supabase.rpc('verifier_exercice_valide', { p_dossier_id: dossierId, p_annee: anneeVerifiee })
      if (error) {
        setErreurVerification({ annee: anneeVerifiee, message: messageErreur(error, 'L’empreinte n’a pas pu être vérifiée.') })
        return
      }
      // Vrai, faux, ou rien quand la base ne trouve pas l'exercice validé : le module lit les trois.
      setVerification({ annee: anneeVerifiee, resultat: data === true ? true : data === false ? false : null })
    } finally {
      verificationEnCours.current = false
    }
  }

  function ouvrir(compte: string) {
    if (panneau.ouvert && compteOuvert !== null && compteOuvert !== compte && !confirmerAbandon()) return
    if (!panneau.ouvrir()) return
    ficheModifiee.current = false
    setErreurDecision(null)
    setCompteOuvert(compte)
  }

  function fermer() {
    if (panneau.fermer()) setCompteOuvert(null)
  }

  function ouvrirCycle(cycle: CycleRevision) {
    if (panneauCycle.ouvert && cycleOuvert !== null && cycleOuvert !== cycle && !confirmerAbandonDuCycle()) return
    if (!panneauCycle.ouvrir()) return
    cycleModifie.current = false
    setErreurCycle(null)
    setCycleOuvert(cycle)
  }

  function fermerCycle() {
    if (panneauCycle.fermer()) setCycleOuvert(null)
  }

  function ouvrirLePermanent(premiere: string | null) {
    if (panneauPermanent.ouvert && permanentOuvert !== null && permanentOuvert.premiere !== premiere && !confirmerAbandonDuPermanent()) return
    if (!panneauPermanent.ouvrir()) return
    permanentModifie.current = false
    setErreurPermanent(null)
    setPermanentOuvert({ premiere })
  }

  function fermerLePermanent() {
    if (panneauPermanent.fermer()) setPermanentOuvert(null)
  }

  function ouvrirLaLigne(cle: CleDeLigne) {
    if (panneauExplication.ouvert && ligneOuverte !== null && !memeCleDeLigne(ligneOuverte, cle) && !confirmerAbandonDeLExplication()) return
    if (!panneauExplication.ouvrir()) return
    explicationModifiee.current = false
    setErreurRevue(null)
    setLigneOuverte(cle)
  }

  function fermerLaLigne() {
    if (panneauExplication.fermer()) setLigneOuverte(null)
  }

  if (!lecture) {
    return <div className="card"><p className="muted" style={{ margin: 0 }}>Chargement…</p></div>
  }
  // LE DOSSIER PERMANENT ne dépend ni de l'exercice choisi ni de ce que la partie annuelle a lu : il se prépare AVANT les retours
  // anticipés de la partie annuelle, qui le rendent tous. Seules ses lectures comptent — ses entrées, les pièces et les documents.
  // « Aujourd'hui » se lit ici, au rendu : sans exercice choisi, la section regarde le jour, et la page ne se recharge pas d'un
  // jour à l'autre.
  const pieces = [...lecture.checklist.piecesValidees, ...lecture.checklist.piecesAValider]
  const anneeChoisie = typeof annee === 'number' ? annee : null
  // Ce que la base refuserait à la section, dit avant le clic : l'accès comme pour les soldes (hypothèse Q2), les entrées lues EN
  // ENTIER, les pièces et les documents du dossier. Une lecture du dossier permanent partielle ne donne ni chaîne, ni panneau.
  const contexteDuPermanent: ContexteDuDossierPermanent = {
    accesAuDossier: true, entrees: lecture.permanent.lignes, pieces: pieces.map((x) => x.id), documents: lecture.documents.map((x) => x.id),
  }
  const sourcesDuPermanentLues = lecture.motifsDuPermanent.length === 0
  const entreesDuPermanent = lecture.permanent.complete ? entreesDuDossierPermanent(lecture.permanent.lignes) : null
  const panneauDuPermanent = permanentOuvert !== null && panneauPermanent.ouvert && sourcesDuPermanentLues
    && entreesDuPermanent !== null && entreesDuPermanent.lisible
    ? permanentOuvert : null
  const entreeDuPanneau = panneauDuPermanent === null || panneauDuPermanent.premiere === null ? null
    : entreesDuPermanent?.entrees.find((x) => x.versions[0].id === panneauDuPermanent.premiere) ?? null
  const sectionDuPermanent = (
    <DossierPermanentSection
      annee={anneeChoisie}
      jour={aujourdHuiAParis()}
      dossierId={dossierId}
      // L'inventaire (ligne 35, INV6, R7) : sans objet le drapeau baissé ou en trésorerie ; nul lu en partie — la section le dit.
      inventaire={inventaireDeLaRevision(lecture.checklist.inventaire, lecture.inventaireIncomplet, modele.mode)}
      lecture={lecture.permanent}
      motifsDesSources={lecture.motifsDuPermanent}
      pieces={pieces}
      documents={lecture.documents}
      contexte={contexteDuPermanent}
      utilisateur={session?.user.id ?? null}
      occupe={permanentOccupe || revueOccupee || enCours || cycleOccupe}
      erreur={erreurPermanent !== null && erreurPermanent.geste === 'retirer' && erreurPermanent.entreeId !== null
        ? { entreeId: erreurPermanent.entreeId, message: erreurPermanent.message } : null}
      ouverte={panneauDuPermanent === null ? null : panneauDuPermanent.premiere ?? 'nouvelle'}
      onConsigner={() => ouvrirLePermanent(null)}
      onNouvelleVersion={(entree) => ouvrirLePermanent(entree.versions[0].id)}
      onRetirer={(entree) => retirerDuPermanent(entree.courante.id)}
    />
  )
  const voletDuPermanent = panneauDuPermanent !== null && (panneauDuPermanent.premiere === null || entreeDuPanneau !== null) && (
    <PanneauDroit nom="dossier-permanent">
      {/* `key` : une saisie par entrée (la chaîne garde son identité quand une version s'ajoute) ; une entrée écrite ferme le
          panneau, et la version remplacée est RETENUE à l'ouverture — le module dit avant le clic qu'une autre a été prise. */}
      <FicheDossierPermanent
        key={panneauDuPermanent.premiere ?? 'nouvelle'}
        dossierId={dossierId}
        entree={entreeDuPanneau}
        contexte={contexteDuPermanent}
        pieces={pieces}
        documents={lecture.documents}
        occupe={permanentOccupe || revueOccupee || enCours || cycleOccupe}
        erreur={erreurPermanent !== null && erreurPermanent.geste === 'consigner' ? erreurPermanent.message : null}
        onConsigner={consigner}
        onModifiee={noterModificationDuPermanent}
        onFermer={fermerLePermanent}
      />
    </PanneauDroit>
  )

  if (lecture.motifs.length > 0) {
    return (
      <>
        <div className="card">
          {lecture.motifs.map((m) => (
            <BandeauLecturePartielle
              key={m.quoi}
              quoi={m.quoi}
              accord={m.accord}
              motif={m.motif}
              consequence="La révision ne dit rien d’une lecture incomplète — ni l’état d’un solde ou d’un cycle, ni sa preuve —, et n’offre aucune décision, conclusion, note ni revue. Rechargez la page."
            />
          ))}
        </div>
        {sectionDuPermanent}
        {voletDuPermanent}
      </>
    )
  }
  // LES ÉCRITURES LIBRES DE L'EXPERT-COMPTABLE (EL6) : la preuve d'un compte dit la part qu'elles y portent et propose leur pièce
  // citée ; le programme de l'ensemble ajoute leur relecture. Illisibles, la révision ne dit rien, comme d'une autre lecture
  // partielle ; pas encore revenues, elle attend — une preuve sans elles tairait la décision de l'expert.
  const libresDeLaRevision = ecrituresLibresPourLesMoteurs(lectureDesLibres, dossierId)
  if (lectureDesLibres?.etat === 'illisibles') {
    return (
      <>
        <div className="card">
          <BandeauLecturePartielle
            quoi="Les écritures de l’expert-comptable"
            accord="lues"
            motif={lectureDesLibres.motif}
            consequence="La révision ne dit rien d’une lecture incomplète — ni l’état d’un solde ou d’un cycle, ni sa preuve —, et n’offre aucune décision, conclusion, note ni revue. Rechargez la page."
          />
        </div>
        {sectionDuPermanent}
        {voletDuPermanent}
      </>
    )
  }
  // LES SORTIES DU REGISTRE (SORTIE6), telles que les dotations les reçoivent : la preuve du compte 28 n'attend plus le cumul d'un bien
  // sorti, ni celle du compte du bien sa valeur. Illisibles, `lectureIncomplete` a arrêté l'écran plus haut ; nulles ici, il attend.
  const sortiesDeLaRevision = sortiesDesDotationsHorsDeLaValidation(lecture.checklist.sorties, ECRITURES_DES_SORTIES_PREVUES)
  if (libresDeLaRevision === null || sortiesDeLaRevision === null) {
    return <div className="card"><p className="muted" style={{ margin: 0 }}>Chargement…</p></div>
  }
  if (typeof annee !== 'number') {
    // Les années que l'en-tête du dossier offrirait : aucune, et il n'a pas de sélecteur à proposer — c'est un dossier neuf.
    const aucuneAnnee = anneesDActivite({
      pieces, lignes: lecture.checklist.lignes, ecritures: lecture.checklist.ecritures, anneesValidees: exercices.map((e) => e.annee),
    }).length === 0
    return (
      <>
        <div className="card">
          {aucuneAnnee ? (
            <>
              <p style={{ margin: 0 }}>
                Aucun exercice n’est encore à réviser : la révision des soldes attendra la première pièce datée ou le premier mouvement
                daté du dossier.
              </p>
              <p className="muted" style={{ margin: '8px 0 0' }}>
                Le dossier permanent, lui, se consigne dès maintenant, ci-dessous : la lettre de mission précède les travaux.
              </p>
            </>
          ) : (
            <>
              <p style={{ margin: 0 }}>La révision porte sur les soldes d’un exercice au 31 décembre : choisissez-en un en tête du dossier.</p>
              <p className="muted" style={{ margin: '8px 0 0' }}>
                Le dossier permanent, lui, ne dépend pas de l’exercice : il se consigne ci-dessous.
              </p>
            </>
          )}
        </div>
        {sectionDuPermanent}
        {voletDuPermanent}
      </>
    )
  }

  // « Aujourd'hui » se lit au rendu, jamais au chargement du module : la page ne se recharge pas d'un jour à l'autre. La
  // base lit l'année À PARIS ; la Vue d'ensemble compte ses mois comme elle l'a toujours fait (`anneeEtMoisEcoules`).
  const aujourdHui = aujourdHuiAParis()
  const anneeCourante = anneeDe(aujourdHui)
  const { annee: anneeDesPoints, moisEcoules } = anneeEtMoisEcoules()
  const points = pointsDeLaChecklist(lecture.checklist, {
    assujettiTva, periodiciteTva, statutTva, modele, frontiere, anneesValidees: exercices.map((e) => e.annee),
    aujourdHui, anneeCourante: anneeDesPoints, moisEcoules, premierJourDuMois: premierJourDuMoisCourant(), premiereAnneeTenue,
    offreAssuranceMaladie: { codeNaf, moduleOuvert: estOuvert('assurance_maladie', modulesOuverts) },
  })
  const donnees: DonneesDeLaRevision = {
    annee, anneeCourante, modele, assujettiTva, periodiciteTva,
    ecritures: lecture.checklist.ecritures, reprise: lecture.reprise, reportes: lecture.reportes, exercicesValides: exercices,
    verificationPrecedent: verification !== null && verification.annee === annee - 1 ? verification.resultat : null,
    lignes: lecture.checklist.lignes, controlesReleves: lecture.controlesReleves, comptesBancaires: lecture.checklist.comptesBancaires,
    pieces, documents: lecture.documents,
    immobilisations: lecture.checklist.immobilisations, natures: lecture.checklist.natures, emprunts: lecture.checklist.emprunts,
    declarationsTva: lecture.checklist.declarationsTva, lectureIncomplete: null, categories: lecture.checklist.categories,
    decisions: lecture.decisions, preuves: lecture.preuves,
    // L'inventaire (INV6) : celui de la Vue d'ensemble, lu en entier — lu en partie, `lectureIncomplete` l'a dit plus haut.
    inventaire: lecture.checklist.inventaire,
    // Les écritures libres (EL6), lues en entier : illisibles ou pas encore revenues, l'écran s'est arrêté plus haut.
    ecrituresLibres: libresDeLaRevision,
    sorties: sortiesDeLaRevision,
    // La caisse (REV-CAISSE-Q1) : celle de la Vue d'ensemble, rejouée sur la reprise et le relevé lus en entier, et les espèces des
    // factures sources d'un dossier basculé ; lue en partie, la preuve du compte de la caisse ne propose rien.
    caisse: caisseDesPreuves(lecture.caisse, lecture.sourcesDesVentes, modele.plan.caisse, lecture.reprise, lecture.checklist.lignes),
  }
  const revision = revisionDeLExercice(donnees, controlesPourLaRevision(points, annee))
  // Ce qu'il faut pour dire les refus de `justifier_solde` : l'accès est celui de la session — cet onglet ne s'ouvre que
  // sur un dossier que la base laisse lire au compte (`admin_du_dossier`, hypothèse Q2), et la base reste juge.
  const contexte: ContexteDeJustification = {
    accesAuDossier: true, anneeCourante, decisions: lecture.decisions, pieces, documents: lecture.documents,
    reprise: lecture.reprise, reportes: lecture.reportes, anneesValidees: exercices.map((e) => e.annee),
    ecritures: lecture.checklist.ecritures,
  }
  const valide = exercices.find((e) => e.annee === annee) ?? null
  const precedentValide = exercices.some((e) => e.annee === annee - 1)

  // Les cycles de l'exercice, leur état DÉDUIT (lib/revisionRevue.ts) : la lecture est entière à ce point — sinon l'écran
  // s'est arrêté à ses bandeaux.
  const cycles = cyclesDeLExercice(
    revision,
    { conclusions: lecture.conclusions, journal: lecture.journal, revues: lecture.revues, decisions: lecture.decisions },
    null,
    anneeCourante,
  )
  // Ce qu'il faut pour dire les refus des trois fonctions : l'accès comme pour les soldes ; le chef du cabinet tel que la
  // session le dit (le super-administrateur compris, comme `est_chef_du_cabinet`). La base reste juge.
  const contexteDesCycles: ContexteDesCycles = {
    accesAuDossier: true, chefDuCabinet: estChef, anneeCourante, conclusions: lecture.conclusions, revues: lecture.revues,
  }
  const cycleAffiche = cycleOuvert !== null && panneauCycle.ouvert ? cycles.cycles.find((x) => x.cycle === cycleOuvert) ?? null : null

  // LA REVUE ANALYTIQUE de l'exercice (lib/revueAnalytique.ts) : le module reçoit ce que l'onglet a lu EN ENTIER. Ses quatre
  // lectures propres, ratées ou partielles, lui sont dites — il n'affirme alors rien, et la section nomme ce qui manque.
  // Les ventes facturées de CE dossier : celles d'un autre — une lecture d'avant un changement de dossier — ne valent pas, et la
  // revue le dit comme une lecture qui manque, plutôt que de calculer une 2035 sans elles.
  const lectureDesVentes = lectureDuDossier(lecture.ventesFacturees, dossierId)
  const ventesDeLaRevue = lectureDesVentes?.etat === 'lue' ? lectureDesVentes.ventes : null
  // Les frais d'un mouvement d'encaissements (VF4C3-Q1) : ce que la 2035 reçoit des écritures des ventes facturées, sur les
  // lectures de CE dossier, comme Clôture le calcule ; une lecture qui manque se dit parmi celles de la revue.
  const pourLa2035 = ventesDeLaRevue === null ? null : ecrituresDesVentesPourLa2035({
    dossierId, ventesParLesFactures, facturesSources: ventesDeLaRevue.sources, lecture: lecture.sourcesDesVentes, mode: modele.mode,
    plan: modele.plan, banques,
  })
  // LES RECETTES DE CAISSE de CE dossier (étape C3a), résolues sur ses catégories : la 2035 de la revue les compte, comme
  // celle de Clôture ; lues en partie, la revue n'a pas de 2035 (son motif est déjà parmi ceux de la revue).
  const etatDeLaCaisse = recettesDeCaisseDuDossier(lecture.caisse, dossierId, lecture.checklist.categories, assujettiTva)
  const motifsDeLaRevue: MotifDeLectureDeLaRevue[] = [
    ...lecture.motifsRevue,
    ...(lectureDesVentes === null
      ? [{ quoi: 'Les ventes facturées du dossier', accord: 'lues' as const, motif: 'la lecture rendue est celle d’un autre dossier' }] : []),
    ...(pourLa2035?.etat === 'incomplete'
      ? [{ quoi: 'Les écritures des ventes facturées du dossier', accord: 'lues' as const, motif: pourLa2035.motif }] : []),
    ...(pourLa2035?.etat === 'en_attente'
      ? [{ quoi: 'Les écritures des ventes facturées du dossier', accord: 'lues' as const, motif: 'pas encore lues pour ce dossier' }] : []),
    // La caisse d'un autre dossier — une lecture d'avant un changement de dossier — ne vaut pas, comme les ventes facturées.
    ...(etatDeLaCaisse.etat === 'en_attente'
      ? [{ quoi: 'La caisse du dossier', accord: 'lue' as const, motif: 'la lecture rendue est celle d’un autre dossier' }] : []),
    // Les écritures de l'expert-comptable illisibles (EL5) : depuis EL6, la révision entière s'arrête plus haut sur elles.
    // Les véhicules aux frais réels illisibles (conception 65) : la revue n'a pas de 2035, et le dit ; le reste de la révision demeure.
    ...(lecture.checklist.vehiculesAuReel.etat === 'illisibles'
      ? [{ quoi: 'Les véhicules aux frais réels du dossier', accord: 'lus' as const, motif: lecture.checklist.vehiculesAuReel.motif }] : []),
    ...(lecture.checklist.partsDesBiens.etat === 'illisibles'
      ? [{ quoi: 'Les parts professionnelles des biens du dossier', accord: 'lues' as const, motif: lecture.checklist.partsDesBiens.motif }] : []),
    // La part personnelle des pièces (conception 64) : sans sa colonne, la revue n'a pas de 2035, et le dit.
    ...(partsPersonnellesPourLesMoteurs(lecture.checklist.piecesValidees) === null
      ? [{ quoi: 'La part personnelle des pièces', accord: 'lue' as const, motif: MOTIF_DES_PARTS_PERSONNELLES }] : []),
  ]
  const donneesDeLaRevue = donneesDeLaRevueAnalytique(annee, anneeCourante, modele, assujettiTva, {
    dossier: lecture.checklist, reprise: lecture.reprise, reportes: lecture.reportes, exercicesValides: exercices,
    reperes: lecture.reperes, seuils: lecture.seuils, explications: lecture.explications, ventesFacturees: ventesDeLaRevue,
    // Ce que les virements mixtes paient de leurs exemplaires (étape VF5h), lu avec elles ; sans elles, aucune 2035.
    encaissees: lectureDesVentes?.etat === 'lue' ? lectureDesVentes.encaissees : [],
    ecrituresDesVentes: pourLa2035?.etat === 'pret' ? pourLa2035.ecritures : null,
    recettesDeCaisse: recettesPourLesMoteurs(etatDeLaCaisse),
    // Les paiements de pièces par la caisse (étape C9a), de la même lecture : aucun tant que la migration n'est pas en base.
    paiementsParLaCaisse: paiementsParLaCaisseDuDossier(lecture.caisse, dossierId),
    ecrituresLibres: libresDeLaRevision,
    vehiculesAuReel: vehiculesAuReelDeLaRevue(lecture.checklist.vehiculesAuReel),
    partsDesBiens: partsDesBiensDeLaRevue(lecture.checklist.partsDesBiens),
  })
  const lectureDeLaRevueIncomplete = motifsDeLaRevue.length > 0
    ? motifsDeLaRevue.map((m) => `${m.quoi} : ${m.motif}`).join(' ; ')
    : null
  const revueAnalytique = revueAnalytiqueDeLExercice(donneesDeLaRevue, lectureDeLaRevueIncomplete)
  // Ce qu'il faut pour dire les refus des deux fonctions : l'accès comme pour les soldes (hypothèse Q2), le dossier en entier.
  const contexteDuSeuil: ContexteDuSeuil = { accesAuDossier: true, anneeCourante, seuils: lecture.seuils }
  const contexteDeLExplication: ContexteDeLExplication = {
    accesAuDossier: true, anneeCourante, ecritures: lecture.checklist.ecritures, reprise: lecture.reprise, reportes: lecture.reportes,
    exercicesValides: exercices, reperes: lecture.reperes, explications: lecture.explications,
  }
  const ligneExpliquee = ligneOuverte !== null && panneauExplication.ouvert
    ? [...revueAnalytique.la2035.lignes, ...revueAnalytique.comptes.lignes].find((x) => memeCleDeLigne(x.cle, ligneOuverte)) ?? null
    : null

  // Le nom de ce qu'une ligne de détail désigne : la preuve ne porte que des identifiants, jamais un texte saisi.
  function nommer(reference: { type: TypeDeReference; id: string }): string | null {
    const c = lecture?.checklist
    if (!c) return null
    switch (reference.type) {
      case 'releve': return lecture?.controlesReleves.find((r) => r.id === reference.id)?.source_fichier ?? null
      case 'mouvement': {
        const l = c.lignes.find((x) => x.id === reference.id)
        return l ? `${formatDate(l.date)} ${l.libelle}` : null
      }
      case 'ecriture': return c.ecritures.find((e) => e.id === reference.id)?.libelle ?? null
      case 'bien': return c.immobilisations.find((b) => b.id === reference.id)?.libelle ?? null
      case 'emprunt': return c.emprunts.find((e) => e.id === reference.id)?.nom ?? null
      case 'declaration': {
        const d = c.declarationsTva.find((x) => x.id === reference.id)
        return d ? `du ${formatDate(d.periode_debut)} au ${formatDate(d.periode_fin)}` : null
      }
      case 'a-nouveau': return lecture?.reprise.find((a) => a.id === reference.id)?.libelle ?? null
      case 'solde-reporte': return lecture?.reportes.find((s) => s.id === reference.id)?.libelle ?? null
      // Une écriture libre se nomme par son numéro, jamais par son libellé ni son motif, des textes de l'expert (EL6).
      case 'ecriture-libre': {
        const e = libresDeLaRevision?.etat === 'lues' ? libresDeLaRevision.ecritures.find((x) => x.id === reference.id) : undefined
        return e ? `État des écritures libres ${e.exercice}, n° ${referenceDeLEcritureLibre(e)}` : null
      }
    }
  }

  const compteAffiche = compteOuvert !== null && panneau.ouvert ? revision.comptes.find((c) => c.compte === compteOuvert) ?? null : null
  const raisonSansDecision = revision.message ?? null

  return (
    <>
      <EnTete
        annee={annee}
        revision={revision}
        cycles={cycles}
        valideLe={valide?.valide_le ?? null}
        precedentValide={precedentValide}
        verification={verification !== null && verification.annee === annee - 1 ? verification.resultat : undefined}
        erreurVerification={erreurVerification !== null && erreurVerification.annee === annee - 1 ? erreurVerification.message : null}
        onVerifier={() => verifierEmpreinte(annee - 1)}
        onNavigate={onNavigate}
      />

      {/* Les ventes facturées d'un dossier qui a basculé, lues en partie (étape VF5f) : deux points de la Vue d'ensemble se
          taisent sous leurs cycles. Le reste de la révision ne les lit pas, et demeure. */}
      <BandeauLecturePartielle
        quoi="Les ventes facturées du dossier"
        motif={lecture.ventesIncompletes}
        consequence={
          'Les cycles Trésorerie et Recettes ne disent donc ni les mouvements réservés à des encaissements de factures, ni les '
          + 'encaissements sans mouvement du relevé : leur silence ne prouve rien. Rechargez la page.'
        }
      />

      {/* Les paiements de l'assurance maladie (NOE6), lus en partie ou refusés : leurs cinq points se taisent sous le cycle
          Recettes ; le reste de la révision ne les lit pas, et demeure. Muet hors de la section, le module fermé ou tout lu. */}
      {phraseDuSilence(points.assuranceMaladie) && <p className="error-text">{typoOuRien(phraseDuSilence(points.assuranceMaladie))}</p>}

      {/* La caisse du dossier (étape C3b), ou une lecture dont ses points dépendent, lue en partie : ses quatre points de la Vue
          d'ensemble se taisent sous leurs cycles. Muet pour une caisse absente (le drapeau baissé). */}
      <BandeauLecturePartielle
        quoi="La caisse du dossier"
        accord="lue"
        motif={lecture.checklist.entreesDeLaCaisseIncompletes}
        consequence={
          'Les cycles Trésorerie et Recettes ne disent donc ni une opération de caisse à reprendre, ni une caisse négative, ni une '
          + 'recette en espèces à revoir, ni un versement d’espèces rangé en recette : leur silence ne prouve rien. Rechargez la page.'
        }
      />

      {revision.exercice?.type === 'revisable' && (
        <div className="bento" style={{ marginTop: 20 }}>
          <div className="span-3">
            <KpiTile
              libelle="Soldes à justifier"
              valeur={revision.avancement['a-justifier']}
              statut={revision.avancement['a-justifier'] > 0 ? 'warning' : 'ok'}
              detail="sans décision, solde non nul"
            />
          </div>
          <div className="span-3">
            <KpiTile
              libelle="Justifiés ou acceptés"
              valeur={revision.avancement.justifie + revision.avancement.accepte}
              statut="neutral"
              detail={`dont ${revision.avancement.accepte} accepté${revision.avancement.accepte > 1 ? 's' : ''} sur motif`}
            />
          </div>
          <div className="span-3">
            <KpiTile
              libelle="À revoir"
              valeur={revision.avancement['a-revoir']}
              statut={revision.avancement['a-revoir'] > 0 ? 'warning' : 'ok'}
              detail="décision qui ne tient plus"
            />
          </div>
          <div className="span-3">
            <KpiTile
              libelle="Anomalies"
              valeur={revision.avancement.anomalie}
              statut={revision.avancement.anomalie > 0 ? 'danger' : 'ok'}
              detail="signalées par le cabinet"
            />
          </div>
        </div>
      )}

      {/* Les cycles que la révision des soldes retient, et ceux qu'une conclusion ou une note nomme : rien d'écrit ne se
          cache (`cyclesDeLExercice`). */}
      {cycles.cycles.map((revu) => {
        const soldes = revision.cycles.find((x) => x.cycle === revu.cycle)
        return (
          <CarteDuCycle
            key={revu.cycle}
            cycle={revu.cycle}
            annee={annee}
            comptes={(soldes?.comptes ?? []).map((compte) => revision.comptes.find((c) => c.compte === compte) as CompteEnRevision)}
            avancement={soldes?.avancement ?? null}
            controles={soldes?.controles ?? []}
            peutDecider={revision.peutDecider}
            revu={revu}
            exercice={cycles.exercice}
            onOuvrir={ouvrir}
            onOuvrirCycle={ouvrirCycle}
            onNavigate={onNavigate}
          />
        )
      })}

      {/* `key` : la saisie du seuil, et le seuil qu'elle RETIENT au premier mot, sont ceux d'un exercice — un autre choisi en tête
          repart d'une saisie vide, comme les panneaux d'une décision, d'un cycle et d'une explication. */}
      <RevueAnalytiqueSection
        key={annee}
        dossierId={dossierId}
        annee={annee}
        revue={revueAnalytique}
        motifs={motifsDeLaRevue}
        enEngagement={modele.mode === 'engagement'}
        contexteDuSeuil={contexteDuSeuil}
        utilisateur={session?.user.id ?? null}
        occupe={revueOccupee || enCours || cycleOccupe || permanentOccupe}
        erreur={erreurRevue !== null && erreurRevue.annee === annee && erreurRevue.geste === 'seuil' ? erreurRevue.message : null}
        ligneOuverte={ligneExpliquee === null ? null : ligneExpliquee.cle}
        libelleDuMouvement={(ligneId) => lecture.checklist.lignes.find((l) => l.id === ligneId)?.libelle ?? null}
        onFixerSeuil={fixerSeuil}
        onOuvrirLaLigne={ouvrirLaLigne}
      />

      <AvantDeValider
        annee={annee} prealables={cloture.prealablesDeLExercice(annee)} onNavigate={onNavigate} onChoisirExercice={setAnnee}
      />

      {sectionDuPermanent}

      {(revision.horsDuMotif.length > 0 || revision.controlesHorsCycle.length > 0 || revision.controlesInconnus.length > 0) && (
        <section className="card" style={{ marginTop: 20 }}>
          <h3 style={{ marginTop: 0 }}>Hors des cycles</h3>
          {revision.horsDuMotif.length > 0 && (
            <>
              <p className="muted">
                Ces comptes portent un solde sans être ni de bilan (classes 1 à 5) ni de résultat : aucun ne se justifie, et la
                validation de l’exercice les refuse.
              </p>
              <ul style={{ marginTop: 0, paddingLeft: 20 }}>
                {revision.horsDuMotif.map((h) => <li key={h.compte}>{typo(`${h.compte} : ${soldeEnMots(h.soldeCentimes)}`)}</li>)}
              </ul>
            </>
          )}
          {[...revision.controlesHorsCycle, ...revision.controlesInconnus].length > 0 && (
            <ListeDesControles controles={[...revision.controlesHorsCycle, ...revision.controlesInconnus]} onNavigate={onNavigate} />
          )}
        </section>
      )}

      {compteAffiche && (
        <PanneauDroit nom="solde">
          {/* `key` : un formulaire par compte et par exercice — une décision écrite remet la saisie à vide (`onDecider` rend
              vrai), un refus la garde pour la corriger, et la décision qu'elle remplace, RETENUE au premier changement, survit à
              une relecture qui apporte celle d'un collègue : le module dit alors, avant le clic, qu'une autre a été prise
              (revision-ecran#1). */}
          <FicheSolde
            key={`${annee}|${compteAffiche.compte}`}
            dossierId={dossierId}
            annee={annee}
            compte={compteAffiche}
            peutDecider={revision.peutDecider}
            raisonSansDecision={raisonSansDecision}
            contexte={contexte}
            pieces={pieces}
            documents={lecture.documents}
            preuves={lecture.preuves}
            valideLe={valide?.valide_le ?? null}
            utilisateur={session?.user.id ?? null}
            nommer={nommer}
            occupe={enCours || cycleOccupe || revueOccupee || permanentOccupe}
            erreur={erreurDecision !== null && erreurDecision.annee === annee && erreurDecision.compte === compteAffiche.compte ? erreurDecision.message : null}
            onDecider={decider}
            onModifiee={noterModification}
            onFermer={fermer}
          />
        </PanneauDroit>
      )}

      {cycleAffiche && cycles.exercice !== null && (
        <PanneauDroit nom="cycle">
          {/* `key` : une saisie par cycle et par exercice ; une conclusion, une note ou une revue écrite remet sa propre
              saisie à zéro, et laisse les autres. */}
          <FicheCycle
            key={`${annee}|${cycleAffiche.cycle}`}
            dossierId={dossierId}
            annee={annee}
            cycle={cycleAffiche}
            exercice={cycles.exercice}
            contexte={contexteDesCycles}
            inventaireOffert={inventaireDesControles(lecture.checklist.inventaire, modele.mode).etat === 'lu'}
            ecrituresLibres={libresDeLaRevision.etat === 'lues' && libresDeLaRevision.ecritures.some((e) => e.exercice === annee)}
            utilisateur={session?.user.id ?? null}
            occupe={cycleOccupe || enCours || revueOccupee || permanentOccupe}
            erreur={erreurCycle !== null && erreurCycle.annee === annee && erreurCycle.cycle === cycleAffiche.cycle ? erreurCycle : null}
            onConclure={(composee) => conclure(cycleAffiche.cycle, composee)}
            onNoter={(nature, texte) => noter(cycleAffiche.cycle, nature, texte)}
            onRevoir={(conclusionId, avis, observation) => revoir(cycleAffiche.cycle, conclusionId, avis, observation)}
            onModifiee={noterModificationDuCycle}
            onFermer={fermerCycle}
          />
        </PanneauDroit>
      )}

      {voletDuPermanent}

      {ligneExpliquee && (
        <PanneauDroit nom="explication">
          {/* `key` : une saisie par ligne et par exercice ; une explication écrite remet la sienne à zéro, et la courante RETENUE
              au premier mot survit à une relecture (le module dit avant le clic qu'une autre a été donnée depuis). */}
          <FicheExplication
            key={`${annee}|${identifiantDeLaLigne(ligneExpliquee.cle)}`}
            dossierId={dossierId}
            annee={annee}
            ligne={ligneExpliquee}
            contexte={contexteDeLExplication}
            utilisateur={session?.user.id ?? null}
            occupe={revueOccupee || enCours || cycleOccupe || permanentOccupe}
            erreur={erreurRevue !== null && erreurRevue.annee === annee && erreurRevue.geste === 'explication' && erreurRevue.ligne === identifiantDeLaLigne(ligneExpliquee.cle)
              ? erreurRevue.message : null}
            onExpliquer={expliquer}
            onModifiee={noterModificationDeLExplication}
            onFermer={fermerLaLigne}
          />
        </PanneauDroit>
      )}
    </>
  )
}

// AVANT DE VALIDER L'EXERCICE (ligne 41) : les préalables de la validation, EN LECTURE SEULE, tels que la carte « Valider
// l'exercice » de Clôture les juge (lib/prealablesDeLaRevision.ts) — bloquants et attentions à part, chacun avec l'onglet qui le
// règle. Aucun geste de validation : elle se fait dans Clôture. Rien avant la lecture revenue, rien sur une lecture partielle.
function AvantDeValider({ annee, prealables, onNavigate, onChoisirExercice }: {
  annee: number
  prealables: PrealablesDeLaRevision
  onNavigate: (tab: DossierTab) => void
  onChoisirExercice: (annee: number | 'toutes') => void
}) {
  return (
    <section className="card" style={{ marginTop: 20 }} aria-label="Avant de valider l’exercice">
      <h3 style={{ marginTop: 0 }}>{`Avant de valider l’exercice ${annee}`}</h3>
      <p className="muted">
        Ce que la carte « Valider l’exercice » de l’onglet Clôture juge, tel qu’elle le dit : la révision le montre, la validation
        se fait dans Clôture.
      </p>
      {prealables.etat === 'en_cours' ? (
        <p className="muted" style={{ marginBottom: 0 }}>Chargement…</p>
      ) : prealables.etat === 'incomplete' ? (
        <BandeauLecturePartielle
          quoi="Les entrées de la validation"
          accord="lues"
          motif={prealables.motif}
          consequence="Ses préalables ne se disent pas sur une lecture incomplète : ni ce qui la retient, ni ce qui se lit avant. Rechargez la page."
        />
      ) : prealables.etat === 'valide' ? (
        <p style={{ marginBottom: 0 }}>{`L’exercice ${annee} est validé : plus rien ne le retient.`}</p>
      ) : (
        <>
          {prealables.bloquants.length > 0 ? (
            <>
              <p style={{ marginBottom: 4 }}><strong>Ce qui empêche de valider</strong></p>
              <ListePrealables ici="revision" prealables={prealables.bloquants} onNavigate={onNavigate} onChoisirExercice={onChoisirExercice} />
            </>
          ) : (
            <p>Rien n’empêche de valider cet exercice.</p>
          )}
          {prealables.attentions.length > 0 && (
            <>
              <p style={{ marginBottom: 4 }}><strong>À lire avant de valider</strong></p>
              <ListePrealables ici="revision" prealables={prealables.attentions} onNavigate={onNavigate} onChoisirExercice={onChoisirExercice} />
            </>
          )}
        </>
      )}
      <div className="field-row">
        <button className="btn btn-outline btn-sm" onClick={() => onNavigate('cloture')}>Aller à la Clôture</button>
      </div>
    </section>
  )
}

function EnTete({ annee, revision, cycles, valideLe, precedentValide, verification, erreurVerification, onVerifier, onNavigate }: {
  annee: number
  revision: RevisionDeLExercice<ControleExistant>
  cycles: CyclesDeLExercice
  valideLe: string | null
  precedentValide: boolean
  // La vérification de l'empreinte de l'exercice précédent : vrai, faux, rien (la base ne le trouve pas), ou pas faite.
  verification: boolean | null | undefined
  erreurVerification: string | null
  onVerifier: () => void
  onNavigate: AllerA
}) {
  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>{`Révision des soldes de bilan au 31/12/${annee}`}</h3>
      {revision.message && <p className="error-text">{typo(revision.message)}</p>}
      {revision.exercice?.type === 'en-attente' && (
        <div style={{ marginBottom: 12 }}>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => onNavigate('cloture')}>
            {`Valider l’exercice ${annee - 1} dans Clôture`}
          </button>
        </div>
      )}
      <p className="muted">
        Chaque solde de bilan se justifie par une pièce ou un document, s’accepte sur motif, ou se signale en anomalie.
        L’application propose une preuve et dit ce qu’elle établit et ce qu’elle n’établit pas ; seul votre clic en fait une
        décision — datée, à votre nom, qui ne s’efface pas : elle se remplace par une autre, et l’historique reste.
      </p>
      <p className="muted">
        Chaque cycle se travaille sur son programme, se conclut — révisé, ou en anomalie —, garde son journal, et se revoit
        par le chef du cabinet ; le cycle « Ensemble » porte la synthèse.
        {cycles.cycles.length > 0 && ` Pour ${annee} : ${resumeDesCycles(cycles.avancement)}`}
      </p>
      {valideLe && (
        <p className="muted">
          {`L’exercice ${annee} est validé depuis le ${formatDate(valideLe)} : ses soldes sont définitifs. La révision reste ouverte, `
            + 'et une décision prise désormais le dit (« après la validation »).'}
        </p>
      )}
      {precedentValide && (
        <div style={{ marginBottom: 12 }}>
          <div className="fiche-mouvement-boutons">
            <button type="button" className="btn btn-outline btn-sm" onClick={onVerifier}>
              {`Vérifier l’empreinte de l’exercice ${annee - 1}`}
            </button>
          </div>
          {verification === true && (
            <p className="muted" style={{ marginBottom: 0 }}>{typo(`L’exercice ${annee - 1} se relit tel qu’il a été validé : son empreinte est intacte.`)}</p>
          )}
          {verification === false && (
            <p className="error-text" style={{ marginBottom: 0 }}>
              {typo(`L’empreinte de l’exercice ${annee - 1} ne correspond plus à ce qu’il porte : l’ouverture de ${annee} ne se prouve pas par lui.`)}
            </p>
          )}
          {verification === null && (
            <p className="muted" style={{ marginBottom: 0 }}>{`La base ne trouve pas l’exercice ${annee - 1} validé.`}</p>
          )}
          {erreurVerification && <p className="error-text" style={{ marginBottom: 0 }}>{typo(erreurVerification)}</p>}
        </div>
      )}
      <details>
        <summary>Ce que la révision ne tranche pas</summary>
        <ul style={{ margin: '8px 0 0', paddingLeft: 20, display: 'grid', gap: 6 }}>
          <li>La suffisance d’une preuve, le seuil de signification, l’explication d’un écart : votre jugement. L’application ne marque jamais un solde « justifié » d’elle-même, même quand sa preuve tombe juste au centime.</li>
          <li>La révision n’empêche pas encore de valider l’exercice : un cycle non conclu ne retient pas la validation.</li>
          <li>Tout membre du cabinet affecté au dossier décide d’un solde et prépare un cycle ; seul le chef du cabinet revoit un cycle, et il peut revoir ce qu’il a préparé — la trace le dit.</li>
          <li>Le programme de chaque cycle est une proposition de l’application : le cocher, l’annoter, le compléter, et juger s’il suffit, c’est votre travail. Un travail non fait n’empêche pas de conclure.</li>
          <li>La nature de la mission ne s’enregistre pas : la conclusion envisagée d’une attestation s’écrit dans la conclusion du cycle « Ensemble ». Le dossier de travail ne se fige pas encore.</li>
          <li>Un solde s’accepte sans pièce, sur un motif obligatoire.</li>
          <li>Une pièce ou un document cité ne se supprime plus, sauf avec son dossier.</li>
          <li>Seul un exercice terminé se révise.</li>
          <li>Les points de la Vue d’ensemble rangés sous chaque cycle portent sur tout le dossier ; les préalables de la validation se lisent dans cet onglet, sous « Avant de valider l’exercice ».</li>
        </ul>
      </details>
    </div>
  )
}

function CarteDuCycle({
  cycle, annee, comptes, avancement, controles, peutDecider, revu, exercice, onOuvrir, onOuvrirCycle, onNavigate,
}: {
  cycle: CycleRevision
  annee: number
  comptes: CompteEnRevision[]
  // Nul pour un cycle que seule une conclusion ou une note nomme : la révision des soldes ne l'a pas retenu.
  avancement: Record<EtatDuSolde, number> | null
  controles: ControleExistant[]
  peutDecider: boolean
  revu: CycleRevu
  exercice: ExercicePourLesCycles | null
  onOuvrir: (compte: string) => void
  onOuvrirCycle: (cycle: CycleRevision) => void
  onNavigate: AllerA
}) {
  const description = DESCRIPTION_DES_CYCLES[cycle]
  const etat = ETAT_DU_CYCLE[revu.etat]
  const courante = revu.chaine.courante
  return (
    <section className="card" style={{ marginTop: 20 }} aria-label={`Cycle ${description.libelle}`}>
      <h3 style={{ marginTop: 0 }}>{description.libelle}</h3>
      {description.nonCouvert && <p className="muted">{typo(description.nonCouvert)}</p>}
      <TravailDuCycle revu={revu} libelle={description.libelle} etat={etat} courante={courante} exercice={exercice} onOuvrirCycle={onOuvrirCycle} />
      {comptes.length === 0 || avancement === null ? (
        cycle !== 'ensemble' && <p className="muted">{`Aucun solde de bilan de ce cycle au 31/12/${annee}.`}</p>
      ) : (
        <>
          <p className="muted">{typo(resumeDeLAvancement(avancement))}</p>
          <div className="table-scroll tableau-adaptable">
            <table className="table-empilable">
              <thead>
                <tr><th>Compte</th><th>Solde au 31/12</th><th>Preuve proposée</th><th>État</th><th></th></tr>
              </thead>
              <tbody>
                {comptes.map((c) => (
                  <tr key={c.compte}>
                    {/* Le contenu de chaque cellule dans UNE `div` : repliée en fiche, la cellule est une rangée flex, et deux
                        enfants directs s'y serreraient côte à côte — le numéro du compte s'y coupait au milieu. */}
                    <td data-libelle="Compte">
                      <div>
                        <strong style={{ whiteSpace: 'nowrap' }}>{c.compte}</strong>
                        <div className="muted">{c.libelle}</div>
                      </div>
                    </td>
                    <td data-libelle="Solde au 31/12">{soldeEnMots(c.soldeCentimes)}</td>
                    <td data-libelle="Preuve proposée">
                      <div>
                        <span className={`badge ${PASTILLE_DU_VERDICT[c.preuve.verdict].classe}`}>{PASTILLE_DU_VERDICT[c.preuve.verdict].mot}</span>
                        <div className="muted">{typo(c.preuve.resume)}</div>
                      </div>
                    </td>
                    <td data-libelle="État">
                      <div>
                        <span className={`badge ${ETAT_DU_SOLDE[c.etat].classe}`}>{ETAT_DU_SOLDE[c.etat].mot}</span>
                        {(c.reprise || c.apresLaValidation || c.repriseDeLExercicePrecedent || c.chaine.decisions.length > 0) && (
                          <div className="muted">
                            {[
                              c.chaine.decisions.length > 0 ? `${c.chaine.decisions.length} décision${c.chaine.decisions.length > 1 ? 's' : ''}` : null,
                              c.repriseDeLExercicePrecedent ? `reprise de ${annee - 1}` : null,
                              c.apresLaValidation ? 'après la validation' : null,
                              c.reprise ? `justification de ${annee - 1} à reprendre` : null,
                            ].filter((x) => x !== null).join(' · ')}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="td-actions">
                      <button type="button" className="btn btn-outline btn-sm" aria-label={`Ouvrir le compte ${c.compte}`} onClick={() => onOuvrir(c.compte)}>
                        {peutDecider && (c.etat === 'a-justifier' || c.etat === 'a-revoir') ? 'Justifier' : 'Ouvrir'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {controles.length > 0 && (
        <>
          <h4 style={{ marginBottom: 4 }}>Ce que la Vue d’ensemble signale</h4>
          <ListeDesControles controles={controles} onNavigate={onNavigate} />
        </>
      )}
    </section>
  )
}

// Le travail du cycle, en tête de sa carte : son état déduit et ce qui le retient, la conclusion courante et sa revue, ce
// que l'exercice précédent a laissé à suivre — et le panneau, où tout se lit et se fait.
function TravailDuCycle({ revu, libelle, etat, courante, exercice, onOuvrirCycle }: {
  revu: CycleRevu
  libelle: string
  etat: { mot: string; classe: string }
  courante: CycleRevu['chaine']['courante']
  exercice: ExercicePourLesCycles | null
  onOuvrirCycle: (cycle: CycleRevision) => void
}) {
  // Les travaux non faits sont un constat, jamais un refus : la carte les compte, sans rien en conclure.
  const travaux = revu.programme !== null && revu.programme.lisible ? revu.programme.travaux.length : null
  const faits = travaux === null ? 0 : travaux - revu.travauxNonFaits
  const resume = [
    courante
      ? `Conclusion du ${formatDate(courante.cree_le)}${travaux === null ? '' : travaux === 0 ? ' — programme vide' : ` — programme : ${faits} fait${faits > 1 ? 's' : ''} sur ${travaux}`}`
      : null,
    revu.revue ? `revue le ${formatDate(revu.revue.revue.revu_le)}` : null,
    revu.journal.length > 0 ? `journal : ${revu.journal.length} note${revu.journal.length > 1 ? 's' : ''}` : null,
  ].filter((x) => x !== null)
  return (
    <div className="check-ligne" style={{ marginBottom: 12 }}>
      <div className="check-ligne-corps">
        <div className="check-ligne-libelle">
          <span className={`badge ${etat.classe}`}>{etat.mot}</span>
        </div>
        {revu.causes.length > 0 && (
          <div className="check-ligne-detail">{`Ce qui le retient : ${revu.causes.map((x) => CAUSES_DU_CYCLE[x]).join(' ; ')}.`}</div>
        )}
        {resume.length > 0 && <div className="check-ligne-detail">{resume.join(' · ')}</div>}
        {revu.pointsASuivre && (
          <div className="check-ligne-detail" style={{ whiteSpace: 'pre-wrap' }}>
            {`Laissé à suivre par ${revu.pointsASuivre.annee} : ${revu.pointsASuivre.texte}`}
          </div>
        )}
      </div>
      <button type="button" className="btn btn-outline btn-sm" aria-label={`Ouvrir le cycle ${libelle}`} onClick={() => onOuvrirCycle(revu.cycle)}>
        {exercice === 'ouvert' && courante === null ? 'Conclure' : 'Ouvrir le cycle'}
      </button>
    </div>
  )
}

function ListeDesControles({ controles, onNavigate }: { controles: ControleExistant[]; onNavigate: AllerA }) {
  return (
    <div>
      {controles.map((c) => (
        <div key={c.id} className="check-ligne">
          <span className={`check-dot ${c.gravite === 'erreur' ? 'check-manque' : 'check-attention'}`} />
          <div className="check-ligne-corps">
            <div className="check-ligne-libelle">{c.libelle}</div>
            {c.detail && <div className="check-ligne-detail">{c.detail}</div>}
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => {
            // Le filtre de Banque que le détail nomme (relecture à l'écran du 02/12/2026 : la Révision ouvrait Banque sur
            // « Non rapprochés », où un crédit classé ou ignoré qu'un contrôle cite ne se voit pas).
            const filtre = c.cible === 'banque' ? filtreDeBanqueDuDetail(c.detail ?? undefined) : null
            if (filtre) onNavigate(c.cible, undefined, filtre)
            else onNavigate(c.cible)
          }}>{c.action}</button>
        </div>
      ))}
    </div>
  )
}
