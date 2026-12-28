import type { LectureDesCopies } from './copieDesFichiers'
import { dateAParis, formatDate } from './format'
import { accorder, accorderLeGroupe } from './pluriel'
import { phraseDeLaDerniereSauvegarde, type DerniereSauvegarde } from './sauvegardesTelechargees'

// CE QUE LA ZONE DANGEREUSE D'UN DOSSIER RENVOIE AVANT SA SUPPRESSION (SAUV-Q1 (A), réponse du cabinet du 28/11/2026). Le geste
// « Exporter avant suppression » construisait un pack de toute l'histoire du dossier : les seules pièces validées et datées, et
// il se refusait au-delà de 50 Mio en proposant « une période plus courte » qu'il n'a pas — une année réelle de pièces dépasse
// la borne. Rien de complet n'en sortait. La seule source complète est la SAUVEGARDE du dossier (les lignes, et le logo des
// factures) PLUS la COPIE DES FICHIERS ATTESTÉE (tous les fichiers de tous les dossiers, relus à leur empreinte ; INAL6). La
// zone renvoie donc à ces deux gestes, faits avant le clic, et la confirmation de la suppression rappelle leur date ; le pack
// d'une période reste dans l'onglet Packs. Au cabinet, sous la forme de la zone d'hier.
//
// Depuis le 29/11/2026 (SAUVQ1-Q1 (A), `sauvegardes_telechargees`, 269), la base garde aussi la date de chaque sauvegarde
// téléchargée : sans sauvegarde faite depuis l'onglet ouvert, la confirmation rappelle la DERNIÈRE que la base garde, lue par
// son appelant (lib/sauvegardesTelechargees.ts) — pas encore lue, illisible ou absente, elle le dit, jamais « aucune » sur une
// lecture ratée.
//
// Un module PUR : ni base, ni horloge — l'instant de la sauvegarde vient de l'écran, la lecture des copies et celle de la
// dernière sauvegarde de son appelant.

/** Le renvoi, avant le clic. */
export const RENVOI_AVANT_LA_SUPPRESSION = 'Avant de supprimer ce dossier, mettez-le à l’abri par deux gestes, dont aucun ne suffit '
  + 'seul : la sauvegarde des données (la carte « Sauvegarde des données » ci-dessus : ses lignes et le logo de ses factures) et la '
  + 'copie des fichiers attestée (sur le tableau de bord : chaque pièce, chaque document, relus à leur empreinte, son manifeste '
  + 'rechargé). Un pack ne porte que les pièces validées et datées : il ne remplace ni l’une ni l’autre — celui d’une période se '
  + 'fait dans l’onglet Packs. La suppression retire aussi définitivement toutes les écritures, immobilisations, factures et accès '
  + 'client rattachés, et rien de tout ça n’est récupérable ensuite.'

/** La sauvegarde téléchargée depuis cet onglet : l'écran en connaît le nom et les réserves, que la base ne garde pas. */
export interface SauvegardeDeLOnglet {
  nom: string
  /** L'instant du téléchargement (ISO). */
  faiteLe: string
  /** Faux quand des liens y pointent une ligne qu'elle ne contient pas : elle ne se restaurerait pas en l'état. */
  restaurable: boolean
  /** Vrai quand un logo des factures n'a pas pu y entrer. */
  logosManquants: boolean
  /** Vrai quand un membre de l'équipe l'a faite : elle ne porte pas les affectations (lib/affectationsHorsDeLaSauvegarde.ts). */
  affectationsNonPortees: boolean
}

const HEURE_A_PARIS = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/** « 28/11/2026 à 09:05 », au jour et à l'heure de Paris. */
function jourEtHeureAParis(instant: string): string {
  return `${formatDate(dateAParis(instant))} à ${HEURE_A_PARIS.format(new Date(instant))}`
}

/** Ce que la confirmation rappelle de la sauvegarde : celle de l'onglet, sinon la dernière que la base garde (`derniere`, nulle
 *  tant que sa lecture n'est pas revenue ; « non gardée » quand la migration n'est pas en base). */
export function rappelDeLaSauvegarde(s: SauvegardeDeLOnglet | null, derniere: DerniereSauvegarde | null): string {
  if (s === null) {
    if (derniere === null) {
      return 'Sauvegarde des données : aucune depuis l’ouverture de cet onglet, et la date de la dernière gardée en base n’est '
        + 'pas encore lue.'
    }
    const phrase = phraseDeLaDerniereSauvegarde(derniere, jourEtHeureAParis)
    if (phrase === null) {
      return 'Sauvegarde des données : aucune n’a été téléchargée depuis l’ouverture de cet onglet (l’application n’en garde pas '
        + 'la trace) — sans elle, les lignes du dossier ne se reconstruisent pas.'
    }
    return `Sauvegarde des données : aucune depuis l’ouverture de cet onglet. ${phrase}`
  }
  const quand = jourEtHeureAParis(s.faiteLe)
  const reserves = [
    s.restaurable ? null : 'elle ne pourra pas être restaurée en l’état : des liens y pointent une ligne qu’elle ne contient pas',
    s.logosManquants ? 'un logo des factures n’a pas pu y entrer' : null,
    s.affectationsNonPortees ? 'elle ne porte pas les affectations des membres de l’équipe' : null,
  ].filter((r): r is string => r !== null)
  return `Sauvegarde des données : « ${s.nom} », téléchargée le ${quand}${reserves.length > 0 ? ` ; ${reserves.join(' ; ')}` : ''}.`
}

/**
 * Ce que la confirmation rappelle de la copie des fichiers : la dernière attestée et complète (ni écart ni manquant), sinon la
 * dernière attestée et ce qui lui manque ; « aucune copie hors de l'application » quand aucune n'est attestée.
 */
export function rappelDeLaCopieAvantLaSuppression(lecture: LectureDesCopies | null): string {
  if (lecture === null) return 'Copie des fichiers : sa date n’est pas encore lue.'
  if (!lecture.lue) return `Copie des fichiers : la date de la dernière copie attestée n’a pas pu être lue (${lecture.motif}).`
  if (lecture.derniereComplete === null) {
    // Une copie ATTESTÉE mais incomplète existe : les fichiers ont une copie, à ses écarts et ses manquants près, qui peuvent
    // être ceux d'un AUTRE dossier du cabinet (la copie et ses comptes sont du cabinet entier : le dossier « Démonstration »
    // en porte 47 par construction, des pièces sans fichier). Dire « aucune copie » serait faux (répétition du jour J,
    // 24/12/2026). La dernière ATTESTÉE, et non la dernière faite (relecture adverse du 26/12/2026, suppression-dossier#2) : une
    // copie commencée, pas encore attestée, masquait l'attestée d'avant.
    const d = lecture.derniereAttestee
    if (d !== null) {
      return `Copie des fichiers : la dernière copie attestée, du ${formatDate(dateAParis(d.faite_le))}, n’est pas complète `
        + `(${accorder(d.nb_ecarts, 'écart')}, ${accorderLeGroupe(d.nb_manquants, 'fichier[s] manquant[s]')}, dans ce dossier `
        + 'ou un autre du cabinet : son MANIFESTE.txt dit lesquels) ; aucune copie complète n’a encore été faite.'
    }
    return 'Copie des fichiers : aucune copie complète et attestée n’a encore été faite — les fichiers de ce dossier n’ont aucune '
      + 'copie hors de l’application.'
  }
  return `Copie des fichiers : la dernière complète et attestée date du ${formatDate(dateAParis(lecture.derniereComplete.faite_le))} ; `
    + 'les fichiers déposés depuis n’y sont pas.'
}
