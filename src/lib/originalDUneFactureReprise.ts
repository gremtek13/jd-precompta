import { supabase } from './supabase'
import { messageErreur } from './messageErreur'
import { cheminDuDossier } from './cheminDuDossier'

// L'ORIGINAL D'UNE FACTURE REPRISE (FACT-REPRISE-Q1 (A), réponse du cabinet du 14/12/2026).
//
// Une facture reprise de l'ancien logiciel ne s'ouvrait plus : son aperçu l'imprimerait sous la mise en page de l'application,
// comme si elle y avait été émise. Le clic sur sa ligne ouvre désormais le VRAI document de l'ancien logiciel, conservé dans le
// seau `ventes` à l'import (A8d2a) et désigné par `factures_importees.fichier_chemin`.
//
// Au cabinet seul : `factures_importees` ne s'ouvre qu'à lui (une lecture que la RLS refuserait rendrait ZÉRO ligne sans
// erreur, et dirait à tort « aucun original »). La lecture ne rejette jamais ; le chemin rendu se juge contre son dossier avant
// le stockage, comme `ouvrirApercu` le refait (lib/cheminDuDossier.ts). Un import d'avant les originaux, ou dont l'original
// n'a pas été gardé, n'a pas de chemin : on le dit, sans rien ouvrir.

export type OriginalDUneReprise =
  | { etat: 'chemin'; chemin: string }
  | { etat: 'absent' }
  | { etat: 'illisible'; motif: string }

export const PHRASE_SANS_ORIGINAL = 'Cette facture reprise n’a pas d’original conservé : l’import qui l’a reprise n’a pas gardé le fichier de l’ancien logiciel.'

export async function lireLOriginalDUneReprise(dossierId: string, factureId: string): Promise<OriginalDUneReprise> {
  try {
    const { data, error } = await supabase.from('factures_importees').select('facture_id, dossier_id, fichier_chemin')
      .eq('dossier_id', dossierId).eq('facture_id', factureId).maybeSingle()
    if (error) return { etat: 'illisible', motif: messageErreur(error, 'l’original n’a pas pu être lu') }
    if (!data) return { etat: 'illisible', motif: 'la facture reprise n’a pas été trouvée parmi les imports du dossier' }
    const ligne = data as { facture_id?: unknown; dossier_id?: unknown; fichier_chemin?: unknown }
    if (ligne.facture_id !== factureId || ligne.dossier_id !== dossierId) {
      return { etat: 'illisible', motif: 'la ligne rendue n’est pas celle de cette facture' }
    }
    if (ligne.fichier_chemin === null) return { etat: 'absent' }
    if (typeof ligne.fichier_chemin !== 'string') return { etat: 'illisible', motif: 'le chemin de l’original n’a pas été rendu' }
    if (!cheminDuDossier(ligne.fichier_chemin, dossierId)) {
      return { etat: 'illisible', motif: 'le chemin de l’original n’est pas dans ce dossier : fichier non lu, à signaler' }
    }
    return { etat: 'chemin', chemin: ligne.fichier_chemin }
  } catch (e) {
    return { etat: 'illisible', motif: messageErreur(e, 'l’original n’a pas pu être lu') }
  }
}
