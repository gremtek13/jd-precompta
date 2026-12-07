import { supabase } from './supabase'
import { lireTout } from './lectureComplete'
import { messageErreur } from './messageErreur'
import { equipeNommable, type MembreLu } from './ouverturesAttestees'
import {
  COLONNES_DU_JOURNAL_DES_EXPORTS, exportNoteLisible, JOURNAL_DES_EXPORTS_PREVU, refusDeLaNote,
  type LectureDuJournal, type NoteDUnExport,
} from './journalDesExports'
import type { ExportVersUnLogiciel } from './types'

// CE QUE L'EXPORT VERS UN LOGICIEL COMPTABLE LIT ET ÉCRIT DE SON JOURNAL (EXP-Q3 (A), docs/conceptions/57-…, § 11). Le jugement
// et les mots sont ceux du module pur (lib/journalDesExports.ts) ; ici, la lecture des exports notés d'un dossier pour un
// logiciel sur un exercice, et la note d'un export parti, par sa fonction SQL, son erreur lue et dite. Ni l'une ni l'autre ne
// REJETTE : une lecture refusée, partielle, d'un autre dossier ou d'une forme que la base ne donne pas revient « illisible »,
// avec son motif, et l'écran n'en tire alors aucune attention — jamais un « aucun export noté » sur ce qu'il n'a pas lu en
// entier ; une note refusée revient avec son motif, et le fichier, parti, reste parti. Drapeau `JOURNAL_DES_EXPORTS_PREVU`
// baissé (l'état d'avant le 07/12/2026, gardé éprouvé), rien ne part vers la base.

/** Ce qui se dit quand la note n'a pas abouti sans motif de la base. */
export const NOTE_NON_ECRITE = 'la note n’a pas pu s’écrire'

/**
 * Les exports notés du dossier pour un logiciel dont la période recoupe l'exercice (un jour commun suffit), lus en entier, et
 * les adresses de leurs auteurs que la session lit dans l'équipe ; ou « illisible », avec son motif.
 */
export async function lireLeJournalDesExports(
  dossierId: string, logiciel: string, exercice: { debut: string; fin: string },
): Promise<LectureDuJournal> {
  const illisible = (motif: string): LectureDuJournal => ({ etat: 'illisible', dossierId, logiciel, motif })
  if (!JOURNAL_DES_EXPORTS_PREVU) return illisible('le journal des exports ne se garde pas encore en base')
  try {
    const lecture = await lireTout<ExportVersUnLogiciel>((debut, fin) =>
      supabase.from('exports_vers_un_logiciel').select(COLONNES_DU_JOURNAL_DES_EXPORTS, { count: 'exact' })
        .eq('dossier_id', dossierId).eq('logiciel', logiciel).lte('du', exercice.fin).gte('au', exercice.debut)
        .order('exporte_le').order('id').range(debut, fin),
    )
    if (!lecture.complete) return illisible(lecture.motif ?? 'lecture incomplète')
    if (lecture.lignes.some((l) => l.dossier_id !== dossierId || l.logiciel !== logiciel)) {
      return illisible('une ligne rendue n’est pas celle de ce dossier et de ce logiciel')
    }
    if (!lecture.lignes.every(exportNoteLisible)) return illisible('une ligne rendue n’a pas la forme que la base lui donne')
    const auteurs = [...new Set(lecture.lignes.map((l) => l.exporte_par))].sort()
    return { etat: 'lu', dossierId, logiciel, exports: lecture.lignes, equipe: await lireLesAuteursNommables(auteurs) }
  } catch (erreur) {
    return illisible(messageErreur(erreur, 'la lecture du journal des exports a échoué'))
  }
}

/**
 * Les adresses des comptes qui ont exporté, lues dans l'équipe SOUS LA SESSION de qui regarde : la policy de `cabinet_admins` ne
 * rend l'adresse qu'au chef du cabinet, au super-administrateur et au membre lui-même (la règle de l'onglet Accès,
 * lib/traceDesDroitsLecture.ts, et de l'alerte du chiffre d'affaires). Ce qui ne revient pas — une ligne que la policy ne rend
 * pas, un membre parti, une lecture partielle ou en échec — se dit « le cabinet », ce qui reste vrai : rien ne se devine.
 */
async function lireLesAuteursNommables(auteurs: readonly string[]): Promise<ReadonlyMap<string, string>> {
  if (auteurs.length === 0) return new Map()
  try {
    const equipe = await lireTout<MembreLu>((debut, fin) =>
      supabase.from('cabinet_admins').select('user_id, email', { count: 'exact' })
        .in('user_id', [...auteurs]).order('user_id').range(debut, fin),
    )
    return equipe.complete ? equipeNommable(equipe.lignes) : new Map()
  } catch {
    return new Map()
  }
}

/**
 * Note un export parti, d'un seul geste (`noter_export_vers_un_logiciel`), APRÈS le téléchargement : l'auteur et l'instant, la
 * base les pose. Rend l'identifiant et l'instant de la note, ou le motif qui l'a empêchée — le refus du module avant l'appel,
 * sous les mots de la base, puis celui de la base. Ne rejette jamais.
 */
export async function noterLExport(dossierId: string, note: NoteDUnExport):
  Promise<{ ok: true; id: string; exporteLe: string } | { ok: false; erreur: string }> {
  if (!JOURNAL_DES_EXPORTS_PREVU) return { ok: false, erreur: 'le journal des exports ne se garde pas encore en base' }
  const refus = refusDeLaNote(note)
  if (refus !== null) return { ok: false, erreur: refus }
  try {
    const { data, error } = await supabase.rpc('noter_export_vers_un_logiciel', {
      p_dossier_id: dossierId, p_logiciel: note.logiciel, p_annee: note.annee, p_du: note.du, p_au: note.au,
      p_sans_a_nouveaux: note.sansANouveaux, p_nb_ecritures: note.nbEcritures, p_nb_lignes: note.nbLignes,
      p_empreinte_du_fichier: note.empreinteDuFichier, p_empreinte_des_lignes: note.empreinteDesLignes,
    })
    if (error) return { ok: false, erreur: messageErreur(error, NOTE_NON_ECRITE) }
    const ligne = Array.isArray(data) ? (data[0] as { id?: unknown; exporte_le?: unknown } | undefined) : undefined
    if (!ligne || typeof ligne.id !== 'string' || typeof ligne.exporte_le !== 'string') {
      return { ok: false, erreur: 'la base n’a rendu aucune note' }
    }
    return { ok: true, id: ligne.id, exporteLe: ligne.exporte_le }
  } catch (erreur) {
    return { ok: false, erreur: messageErreur(erreur, NOTE_NON_ECRITE) }
  }
}
