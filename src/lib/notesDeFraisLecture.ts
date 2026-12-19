import { lireTout, type LectureComplete } from './lectureComplete'
import { messageErreur } from './messageErreur'
import { supabase } from './supabase'
import { BAREME_DU_DERNIER_MILLESIME_PREVU, JUSTIFICATIF_AU_NOM_DE_PREVU, NOTES_DE_FRAIS_PREVUES } from './notesDeFrais'
import type { NoteDeFrais, PieceDeLAuteur } from './notesDeFraisVue'
import type { TypePiece } from './types'
import { NOTES_DE_FRAIS_SANS_OBJET, type NotesDeFraisDesControles } from './notesDeFraisEnComptabilite'

// LES NOTES DE FRAIS, CE QUE LES ÉCRANS LISENT (espace client, ligne 51.5, étape B8 ; le patron : lib/achatsClientLecture.ts).
// Aucune de ces lectures ne rejette : une requête qui lève ou un refus tombent du côté signalé, avec leur motif — jamais une
// liste vide. Chacune se rend AVEC le dossier qu'elle a lu. Les écrans ne lisent que sous `NOTES_DE_FRAIS_PREVUES` : avant la
// migration, la table n'existe pas.

const COLONNES_NOTE = 'id, dossier_id, auteur, beneficiaire_salarie, date_depense, nature, motif, montant_ttc, montant_tva, distance_km, vehicule_type, puissance_fiscale, electrique, piece_id, etat, version, cree_le, soumise_le, approuvee_le, refusee_le, motif_refus, remboursee_le, date_remboursement, moyen_remboursement'

const COLONNES_NOTE_ET_SON_JUSTIFICATIF = 'id, dossier_id, auteur, beneficiaire_salarie, date_depense, nature, motif, montant_ttc, montant_tva, distance_km, vehicule_type, puissance_fiscale, electrique, piece_id, etat, version, cree_le, soumise_le, approuvee_le, refusee_le, motif_refus, remboursee_le, date_remboursement, moyen_remboursement, justificatif_au_nom_de'

const COLONNES_NOTE_LA_PLUS_LARGE = 'id, dossier_id, auteur, beneficiaire_salarie, date_depense, nature, motif, montant_ttc, montant_tva, distance_km, vehicule_type, puissance_fiscale, electrique, piece_id, etat, version, cree_le, soumise_le, approuvee_le, refusee_le, motif_refus, remboursee_le, date_remboursement, moyen_remboursement, justificatif_au_nom_de, millesime_du_bareme'

/** Les colonnes lues d'une note : celles de B7, plus `justificatif_au_nom_de` sous son drapeau seul (MANQ2-Q2 (A), la préparée
 *  n° 41), plus `millesime_du_bareme` sous le sien (KM2027-Q1, la préparée n° 60) — nommer une colonne avant sa migration ferait
 *  refuser toute la lecture par PostgREST. `justificatifEnBase` et `millesimeEnBase` sans défaut. Le type annoncé est la forme
 *  la plus large : une colonne absente de la ligne se lit absente (facultative dans `NoteDeFrais`). */
export function colonnesDeLaNote(justificatifEnBase: boolean, millesimeEnBase: boolean): typeof COLONNES_NOTE_LA_PLUS_LARGE {
  const colonnes = `${justificatifEnBase ? COLONNES_NOTE_ET_SON_JUSTIFICATIF : COLONNES_NOTE}${millesimeEnBase ? ', millesime_du_bareme' : ''}`
  return colonnes as typeof COLONNES_NOTE_LA_PLUS_LARGE
}
const COLONNES_PIECE = 'id, dossier_id, nom_fichier, statut, uploaded_by, date_piece, montant_ttc, created_at'

const echec = <T>(motif: string): LectureComplete<T> => ({ lignes: [], complete: false, motif })

/** Une lecture dont une ligne n'est pas du dossier demandé ne se croit pas ; une lecture incomplète se rend telle quelle. */
function duDossier<T extends { dossier_id: string }>(lecture: LectureComplete<T>, dossierId: string): LectureComplete<T> {
  if (!lecture.complete || lecture.lignes.every((l) => l.dossier_id === dossierId)) return lecture
  return echec(lecture.motif ?? 'une ligne rendue n’est pas de ce dossier')
}

// ── Côté client ───────────────────────────────────────────────────────────────────────────────────────────────────────
// « MES NOTES DE FRAIS » : LA CASE SE LIT DEUX FOIS — à la connexion (AuthContext), pour la route et l'entrée ; puis à la BASE,
// dans la même vague que les notes (`droits_sur_le_dossier`) : une case retirée entre-temps rendrait les notes VIDES, sans
// erreur, et l'écran dirait « aucune note » d'un dossier qui en a. La case « Achats » se relit de même : elle ouvre la saisie
// pour un salarié et les décisions — et, seule, l'écran des décisions (B8-Q1) : sans l'une ni l'autre, `sans_frais`. Les
// notes, la base les filtre (les siennes ; avec « Achats », celles des autres dès leur soumission) ; les pièces, celles que
// le compte a déposées — les seules qu'une note cite.
export type MesNotesDeFraisLues =
  | { dossierId: string; etat: 'echec'; motif: string }
  | { dossierId: string; etat: 'sans_frais' }
  | {
    dossierId: string; etat: 'lues'; frais: boolean; achats: boolean
    lesNotes: LectureComplete<NoteDeFrais>; pieces: LectureComplete<PieceDeLAuteur>
  }

export async function lireMesNotesDeFrais(dossierId: string, moi: string): Promise<MesNotesDeFraisLues> {
  // Drapeau baissé, la table n'existe pas : rien ne se lit (l'écran ne se monte pas non plus).
  if (!NOTES_DE_FRAIS_PREVUES) return { dossierId, etat: 'echec', motif: 'tes notes de frais ne sont pas encore ouvertes' }
  try {
    const [droits, lesNotes, pieces] = await Promise.all([
      supabase.rpc('droits_sur_le_dossier', { p_dossier_id: dossierId }),
      lireTout<NoteDeFrais>((debut, fin) =>
        supabase.from('notes_de_frais').select(colonnesDeLaNote(JUSTIFICATIF_AU_NOM_DE_PREVU, BAREME_DU_DERNIER_MILLESIME_PREVU), { count: 'exact' })
          .eq('dossier_id', dossierId).order('cree_le').order('id').range(debut, fin)),
      lireTout<PieceDeLAuteur>((debut, fin) =>
        supabase.from('pieces').select(COLONNES_PIECE, { count: 'exact' })
          .eq('dossier_id', dossierId).eq('uploaded_by', moi).order('created_at').order('id').range(debut, fin)),
    ])
    if (droits.error) {
      return { dossierId, etat: 'echec', motif: `ton accès à tes notes de frais n’a pas pu être vérifié (${messageErreur(droits.error, 'droits illisibles')})` }
    }
    const data: unknown = droits.data
    if (data === null || typeof data !== 'object' || Array.isArray(data)) {
      return { dossierId, etat: 'echec', motif: 'ton accès à tes notes de frais n’a pas pu être vérifié (droits illisibles)' }
    }
    const lus = data as Record<string, unknown>
    const frais = lus.frais === true
    const achats = lus.achats === true
    if (!frais && !achats) return { dossierId, etat: 'sans_frais' }
    return {
      dossierId, etat: 'lues', frais, achats,
      lesNotes: lesNotes.complete ? duDossier(lesNotes, dossierId) : lesNotes,
      pieces: pieces.complete ? duDossier(pieces, dossierId) : pieces,
    }
  } catch (erreur) {
    return { dossierId, etat: 'echec', motif: messageErreur(erreur, 'tes notes de frais n’ont pas pu être lues') }
  }
}

// ── Côté cabinet ──────────────────────────────────────────────────────────────────────────────────────────────────────
// La section de l'onglet Justificatifs : toutes les notes du dossier (la base les ouvre au cabinet), et le nom des pièces
// qu'elles citent — lues dans une seconde vague, par leurs identifiants.
/** Le justificatif d'une note, tel que la section du cabinet le dit : son type décide de son écriture (lot L3). */
export interface JustificatifDUneNote {
  id: string
  dossier_id: string
  nom_fichier: string
  statut: string
  type_piece: TypePiece
}

/** Un accès du dossier et sa case « Achats » (lot L3 : la proposition de pour qui est une note saisie pour soi). */
export interface AccesDUneNote {
  id: string
  dossier_id: string
  user_id: string
  droit_achats: boolean | null
}

export interface NotesDeFraisDuDossierLues {
  dossierId: string
  lesNotes: LectureComplete<NoteDeFrais>
  justificatifs: LectureComplete<JustificatifDUneNote>
  /** Lue à part : illisible, rien ne se propose pour une note saisie pour soi, et le reste de la section se dit. */
  acces: LectureComplete<AccesDUneNote>
}

// Les accès du dossier et leur case « Achats », sans jamais lever : une lecture refusée tombe du côté signalé.
async function lireLesAcces(dossierId: string): Promise<LectureComplete<AccesDUneNote>> {
  try {
    const lus = await lireTout<AccesDUneNote>((debut, fin) =>
      supabase.from('memberships').select('id, dossier_id, user_id, droit_achats', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin))
    return lus.complete ? duDossier(lus, dossierId) : lus
  } catch (erreur) {
    return echec(messageErreur(erreur, 'lecture refusée'))
  }
}

export async function lireLesNotesDeFraisDuDossier(dossierId: string): Promise<NotesDeFraisDuDossierLues> {
  if (!NOTES_DE_FRAIS_PREVUES) {
    const motif = 'les notes de frais ne sont pas encore en base'
    return { dossierId, lesNotes: echec(motif), justificatifs: echec(motif), acces: echec(motif) }
  }
  const acces = await lireLesAcces(dossierId)
  try {
    const lues = await lireTout<NoteDeFrais>((debut, fin) =>
      supabase.from('notes_de_frais').select(colonnesDeLaNote(JUSTIFICATIF_AU_NOM_DE_PREVU, BAREME_DU_DERNIER_MILLESIME_PREVU), { count: 'exact' })
        .eq('dossier_id', dossierId).order('cree_le').order('id').range(debut, fin))
    const lesNotes = lues.complete ? duDossier(lues, dossierId) : lues
    if (!lesNotes.complete) return { dossierId, lesNotes, justificatifs: echec(lesNotes.motif ?? 'les notes de frais n’ont pas été lues'), acces }
    const ids = [...new Set(lesNotes.lignes.flatMap((n) => (n.piece_id === null ? [] : [n.piece_id])))].sort()
    if (ids.length === 0) return { dossierId, lesNotes, justificatifs: { lignes: [], complete: true, motif: null }, acces }
    const justificatifs = await lireTout<JustificatifDUneNote>((debut, fin) =>
      supabase.from('pieces').select('id, dossier_id, nom_fichier, statut, type_piece', { count: 'exact' })
        .eq('dossier_id', dossierId).in('id', ids).order('id').range(debut, fin))
    return { dossierId, lesNotes, justificatifs: justificatifs.complete ? duDossier(justificatifs, dossierId) : justificatifs, acces }
  } catch (erreur) {
    const motif = messageErreur(erreur, 'lecture refusée')
    return { dossierId, lesNotes: echec(motif), justificatifs: echec(motif), acces }
  }
}

/**
 * Ce que les contrôles reçoivent (L3-Q3 (A), lib/notesDeFraisEnComptabilite.ts) : sans objet le drapeau baissé, ou une lecture pas
 * revenue ou d'un autre dossier — aucun point ; les trois lectures de la section sinon, que le calcul juge (partielles : muet).
 */
export function notesDeFraisDesControles(lecture: NotesDeFraisDuDossierLues | null, dossierId: string): NotesDeFraisDesControles {
  if (!NOTES_DE_FRAIS_PREVUES || lecture === null || lecture.dossierId !== dossierId) return NOTES_DE_FRAIS_SANS_OBJET
  return { etat: 'lues', lesNotes: lecture.lesNotes, justificatifs: lecture.justificatifs, acces: lecture.acces }
}

/** La lecture des contrôles : sans un appel le drapeau baissé. Ne rejette jamais. */
export async function lireLesNotesDeFraisDesControles(dossierId: string): Promise<NotesDeFraisDesControles> {
  if (!NOTES_DE_FRAIS_PREVUES) return NOTES_DE_FRAIS_SANS_OBJET
  return notesDeFraisDesControles(await lireLesNotesDeFraisDuDossier(dossierId), dossierId)
}
