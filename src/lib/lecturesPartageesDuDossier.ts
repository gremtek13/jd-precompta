import { supabase } from './supabase'
import { lireTout, type LectureComplete, type TrancheLue } from './lectureComplete'
import { lireLesSoldesReportes } from './soldesReportesLecture'
import { lireAnneesCloturees } from './clotureExercice'
import { lireLaCaisse, type LectureDeLaCaisse } from './caisseLecture'
import { lireLesVentesFacturees, type LectureVentesFacturees } from './ventesFactureesLecture'
import type {
  CotisationDeclaree, DeclarationTva, EcritureBrouillon, Immobilisation, LigneBancaire, NatureImmobilisation, Piece, ReglementGroupe,
  VentilationBancaire,
} from './types'
import type { Emprunt } from './emprunts'
import type { TransmissionPourJumelle } from './ventesJumelles'
import { chargerControlesReleves } from './controlesReleves'
import { chargerDoublonsDeTexte } from './doublonsTexte'
import { lireLesNotesDeFraisDesControles } from './notesDeFraisLecture'
import { lireLesDejaPayeesDesControles } from './dejaPayeesSansEncaissementLecture'
import { lireLesEcrituresLibres } from './ecrituresLibresLecture'

// LES LECTURES QUE LA VUE D'ENSEMBLE ET CLÔTURE PARTAGENT DANS L'ONGLET RÉVISION (04/12/2026). L'onglet monte la lecture de la Vue
// d'ensemble (lib/checklistLecture.ts) et le crochet de Clôture (pages/dossier/useClotureDuDossier.ts) : chacun lisait le dossier
// de son côté, et le relevé, les pièces et le brouillon partaient deux fois par relecture — le double du coût, et deux états du
// dossier possibles dans le même écran. Une lecture que deux écrans comptent s'écrit une fois : l'onglet prend ces lectures une
// fois et les passe aux deux. Seules celles dont les deux requêtes sont LES MÊMES (filtres, colonnes, ordre) en font partie ; le
// brouillon, que les deux trient autrement, part dans l'ordre de Clôture et la Vue d'ensemble le retrie (`dansLOrdreDesId`).
//
// Chaque lecture garde sa forme : une lecture partielle ou refusée revient `complete: false` avec son motif, et CHACUN des deux
// la juge comme il jugeait la sienne — du côté fermé. Chaque consommateur reçoit sa COPIE des lignes (`copieDe`) : deux écrans
// qui lisaient chacun les leurs ne se partagent pas un tableau qu'un tri en place changerait sous l'autre.

export interface LecturesPartagees {
  // Le dossier lu : un consommateur ne prend jamais la lecture d'un autre dossier (`partageesDu`).
  dossierId: string
  piecesValidees: Promise<LectureComplete<Piece>>
  piecesAValider: Promise<LectureComplete<Piece>>
  lignes: Promise<LectureComplete<LigneBancaire>>
  // Dans l'ordre de Clôture (date, puis id).
  brouillon: Promise<LectureComplete<EcritureBrouillon>>
  cotisations: Promise<LectureComplete<CotisationDeclaree>>
  immobilisations: Promise<LectureComplete<Immobilisation>>
  natures: Promise<LectureComplete<NatureImmobilisation>>
  emprunts: Promise<LectureComplete<Emprunt>>
  ventilations: Promise<LectureComplete<VentilationBancaire>>
  reglements: Promise<LectureComplete<ReglementGroupe>>
  declarationsTva: Promise<LectureComplete<DeclarationTva>>
  transmissions: Promise<LectureComplete<TransmissionPourJumelle & { id: string }>>
  soldesReportes: ReturnType<typeof lireLesSoldesReportes>
  clotures: ReturnType<typeof lireAnneesCloturees>
  // Ne rejette jamais ; le drapeau baissé, sans un appel (la caisse absente).
  caisse: Promise<LectureDeLaCaisse>
  // La lecture des ventes facturées (lib/ventesFactureesLecture.ts) que Clôture et la revue analytique de la Révision font : ne
  // rejette jamais.
  ventesFacturees: Promise<LectureVentesFacturees>
  // Les contrôles de tous les relevés et les doublons de contenu : celles-ci REJETTENT sur un échec, que chaque consommateur rend
  // nul (`.catch`) comme hier. Leur rejet est marqué tenu dès la prise (`tenue`) : la Vue d'ensemble ne les attend qu'après ses
  // autres lectures, et un rejet arrivé avant ne doit pas passer pour un rejet que personne n'attend.
  controlesReleves: ReturnType<typeof chargerControlesReleves>
  doublonsTexte: ReturnType<typeof chargerDoublonsDeTexte>
  // Ne rejettent jamais ; les drapeaux baissés, sans un appel.
  notesDeFrais: ReturnType<typeof lireLesNotesDeFraisDesControles>
  // Les factures déjà payées et leur registre (MANQ2Q1-Q5 (A)) : ne rejette jamais ; le drapeau baissé, sans un appel.
  facturesDejaPayees: ReturnType<typeof lireLesDejaPayeesDesControles>
  ecrituresLibres: ReturnType<typeof lireLesEcrituresLibres>
}

function tenue<T>(lecture: Promise<T>): Promise<T> {
  lecture.catch(() => { console.warn('[lecturesPartagees] une lecture partagée a été rejetée : chaque consommateur la juge nulle') })
  return lecture
}

// Une collection lue par tranches (lib/lectureComplete.ts), rendue avec son drapeau et son motif : ce sont ses consommateurs qui les
// jugent, chacun comme il jugeait sa propre lecture.
async function lireLaCollection<T>(tranche: (debut: number, fin: number) => PromiseLike<TrancheLue<T>>): Promise<LectureComplete<T>> {
  const lecture = await lireTout<T>(tranche)
  return { lignes: lecture.lignes, complete: lecture.complete, motif: lecture.motif }
}

// Les lectures, prises une fois. Les requêtes sont celles des deux modules, au caractère près.
export function lireLesLecturesPartagees(dossierId: string): LecturesPartagees {
  return {
    dossierId,
    piecesValidees: lireLaCollection<Piece>((debut, fin) =>
      supabase.from('pieces').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).eq('statut', 'validee').order('id').range(debut, fin),
    ),
    piecesAValider: lireLaCollection<Piece>((debut, fin) =>
      supabase.from('pieces').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).eq('statut', 'a_valider').order('id').range(debut, fin),
    ),
    lignes: lireLaCollection<LigneBancaire>((debut, fin) =>
      supabase.from('lignes_bancaires').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    brouillon: lireLaCollection<EcritureBrouillon>((debut, fin) =>
      supabase.from('ecritures_brouillon').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('date').order('id').range(debut, fin),
    ),
    cotisations: lireLaCollection<CotisationDeclaree>((debut, fin) =>
      supabase.from('cotisations_declarees').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    immobilisations: lireLaCollection<Immobilisation>((debut, fin) =>
      supabase.from('immobilisations').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    natures: lireLaCollection<NatureImmobilisation>((debut, fin) =>
      supabase.from('natures_immobilisation').select('*', { count: 'exact' })
        .or(`dossier_id.eq.${dossierId},dossier_id.is.null`).order('id').range(debut, fin),
    ),
    emprunts: lireLaCollection<Emprunt>((debut, fin) =>
      supabase.from('emprunts').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('date_debut').order('id').range(debut, fin),
    ),
    ventilations: lireLaCollection<VentilationBancaire>((debut, fin) =>
      supabase.from('ventilations_bancaires').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    reglements: lireLaCollection<ReglementGroupe>((debut, fin) =>
      supabase.from('reglements_groupes').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    declarationsTva: lireLaCollection<DeclarationTva>((debut, fin) =>
      supabase.from('declarations_tva').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('periode_debut').order('id').range(debut, fin),
    ),
    transmissions: lireLaCollection<TransmissionPourJumelle & { id: string }>((debut, fin) =>
      supabase.from('transmissions_factures').select('id, facture_id, canal, hote, flux_id', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    soldesReportes: lireLesSoldesReportes(dossierId),
    clotures: lireAnneesCloturees(dossierId),
    caisse: lireLaCaisse(dossierId),
    ventesFacturees: lireLesVentesFacturees(dossierId),
    controlesReleves: tenue(chargerControlesReleves(dossierId)),
    doublonsTexte: tenue(chargerDoublonsDeTexte(dossierId)),
    notesDeFrais: lireLesNotesDeFraisDesControles(dossierId),
    facturesDejaPayees: lireLesDejaPayeesDesControles(dossierId),
    ecrituresLibres: lireLesEcrituresLibres(dossierId),
  }
}

// Les lectures partagées de CE dossier, ou rien : celles d'un autre dossier ne servent jamais, le consommateur lit alors les
// siennes comme hier.
export function partageesDu(partagees: LecturesPartagees | null, dossierId: string): LecturesPartagees | null {
  return partagees !== null && partagees.dossierId === dossierId ? partagees : null
}

// La copie d'une lecture pour un consommateur : ses lignes, et chacune d'elles, à lui seul — comme s'il l'avait lue.
export function copieDe<T>(lecture: Promise<T>): Promise<T> {
  return lecture.then((lue) => structuredClone(lue))
}

// Le brouillon dans l'ordre de la Vue d'ensemble (`order('id')`) : l'ordre d'un uuid dans la base est celui de sa forme écrite en
// minuscules, que la comparaison des chaînes rend.
export function dansLOrdreDesId<T extends { id: string }>(lecture: LectureComplete<T>): LectureComplete<T> {
  return { ...lecture, lignes: [...lecture.lignes].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) }
}
