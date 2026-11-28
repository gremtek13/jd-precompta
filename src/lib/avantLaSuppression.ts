import type { LectureDesCopies } from './copieDesFichiers'
import { dateAParis, formatDate } from './format'

// CE QUE LA ZONE DANGEREUSE D'UN DOSSIER RENVOIE AVANT SA SUPPRESSION (SAUV-Q1 (A), réponse du cabinet du 28/11/2026). Le geste
// « Exporter avant suppression » construisait un pack de toute l'histoire du dossier : les seules pièces validées et datées, et
// il se refusait au-delà de 50 Mio en proposant « une période plus courte » qu'il n'a pas — une année réelle de pièces dépasse
// la borne. Rien de complet n'en sortait. La seule source complète est la SAUVEGARDE du dossier (les lignes, et le logo des
// factures) PLUS la COPIE DES FICHIERS ATTESTÉE (tous les fichiers de tous les dossiers, relus à leur empreinte ; INAL6). La
// zone renvoie donc à ces deux gestes, faits avant le clic, et la confirmation de la suppression rappelle leur date ; le pack
// d'une période reste dans l'onglet Packs. Au cabinet, sous la forme de la zone d'hier.
//
// Un module PUR : ni base, ni horloge — l'instant de la sauvegarde vient de l'écran, la lecture des copies de son appelant.

/** Le renvoi, avant le clic. */
export const RENVOI_AVANT_LA_SUPPRESSION = 'Avant de supprimer ce dossier, mets-le à l’abri par deux gestes, dont aucun ne suffit '
  + 'seul : la sauvegarde des données (la carte « Sauvegarde des données » ci-dessus : ses lignes et le logo de ses factures) et la '
  + 'copie des fichiers attestée (sur le tableau de bord : chaque pièce, chaque document, relus à leur empreinte, son manifeste '
  + 'rechargé). Un pack ne porte que les pièces validées et datées : il ne remplace ni l’une ni l’autre — celui d’une période se '
  + 'fait dans l’onglet Packs. La suppression retire aussi définitivement toutes les écritures, immobilisations, factures et accès '
  + 'client rattachés, et rien de tout ça n’est récupérable ensuite.'

/** La sauvegarde téléchargée depuis cet onglet : la base n'en garde aucune trace, l'écran seul la connaît. */
export interface SauvegardeDeLOnglet {
  nom: string
  /** L'instant du téléchargement (ISO). */
  faiteLe: string
  /** Faux quand des liens y pointent une ligne qu'elle ne contient pas : elle ne se restaurerait pas en l'état. */
  restaurable: boolean
  /** Vrai quand un logo des factures n'a pas pu y entrer. */
  logosManquants: boolean
}

const HEURE_A_PARIS = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/** Ce que la confirmation rappelle de la sauvegarde. */
export function rappelDeLaSauvegarde(s: SauvegardeDeLOnglet | null): string {
  if (s === null) {
    return 'Sauvegarde des données : aucune n’a été téléchargée depuis l’ouverture de cet onglet (l’application n’en garde pas '
      + 'la trace) — sans elle, les lignes du dossier ne se reconstruisent pas.'
  }
  const jour = formatDate(dateAParis(s.faiteLe))
  const heure = HEURE_A_PARIS.format(new Date(s.faiteLe))
  const reserves = [
    s.restaurable ? null : 'elle ne pourra pas être restaurée en l’état : des liens y pointent une ligne qu’elle ne contient pas',
    s.logosManquants ? 'un logo des factures n’a pas pu y entrer' : null,
  ].filter((r): r is string => r !== null)
  return `Sauvegarde des données : « ${s.nom} », téléchargée le ${jour} à ${heure}${reserves.length > 0 ? ` ; ${reserves.join(' ; ')}` : ''}.`
}

/** Ce que la confirmation rappelle de la copie des fichiers : la dernière faite, attestée et complète (ni écart ni manquant). */
export function rappelDeLaCopieAvantLaSuppression(lecture: LectureDesCopies | null): string {
  if (lecture === null) return 'Copie des fichiers : sa date n’est pas encore lue.'
  if (!lecture.lue) return `Copie des fichiers : la date de la dernière copie attestée n’a pas pu être lue (${lecture.motif}).`
  if (lecture.derniereComplete === null) {
    return 'Copie des fichiers : aucune copie complète et attestée n’a encore été faite — les fichiers de ce dossier n’ont aucune '
      + 'copie hors de l’application.'
  }
  return `Copie des fichiers : la dernière complète et attestée date du ${formatDate(dateAParis(lecture.derniereComplete.faite_le))} ; `
    + 'les fichiers déposés depuis n’y sont pas.'
}
