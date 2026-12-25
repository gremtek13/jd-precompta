import { poids, poidsFaceALaBorne, TAILLE_MAX_PIECE } from './bornesStockage'
import { formatDate } from './format'
import type { LectureComplete } from './lectureComplete'
import type { PieceJointeEcartee } from './types'

// LES PIÈCES JOINTES ÉCARTÉES À LA RÉCEPTION PAR E-MAIL, DITES AU CABINET (ligne 22.7 ; décision du cabinet du
// 13/10/2026, S226-Q3 : « une pièce jointe écartée à la réception par e-mail se dit au cabinet, sans nom de fichier »).
//
// receive-email écarte une pièce jointe dont le format n'est pas celui d'une pièce, ou qui pèse plus que sa borne, et
// la consigne dans `pieces_jointes_ecartees` — le dossier, l'instant, la raison, le poids, jamais le nom. Depuis la ligne
// 22.8 (décision du cabinet du 13/10/2026, S227-Q3), elle y consigne aussi celle dont le DÉPÔT A ÉCHOUÉ — Resend ne l'a
// pas rendue, son téléchargement, la recherche de doublon, le stockage ou l'insertion ont échoué, une exception — : ce
// n'est pas du fait du client, et son poids est inconnu (null) quand rien n'a été lu. Depuis la ligne 22.91 (décision du
// cabinet du 13/10/2026, S228-Q2), celle qui est ARRIVÉE VIDE (0 octet) : il n'y avait rien à déposer, et le client doit
// vérifier son fichier avant de la renvoyer. Ce module dit,
// pour l'onglet Justificatifs : combien, quand, pourquoi, et ce que le cabinet peut faire ; il range les lignes non vues
// avant les vues, et redit avant le clic les refus de `marquer_pieces_jointes_vues` (migration
// `pieces_jointes_ecartees`), dans leur ordre et sous leurs mots — `piecesJointesEcartees.test.ts` les confronte au texte
// de la migration. Pur : il ne lit ni n'écrit rien (la lecture : `piecesJointesEcarteesLecture.ts`).

/** Les refus de `marquer_pieces_jointes_vues`, mot pour mot, dans l'ordre de la fonction. */
export const REFUS_DE_MARQUER = {
  acces: 'Accès refusé à ce dossier.',
  aucune: 'Aucune pièce jointe désignée.',
  autreDossier: "Une pièce jointe désignée n'est pas de ce dossier : relire la liste avant de la marquer vue.",
} as const

/** Ce que l'écran dit avant toute lecture revenue, et d'une lecture partielle : il ne marque rien. */
export const SANS_LISTE_EN_COURS = 'La liste des pièces jointes écartées est en cours de lecture : rien ne se marque avant elle.'
export const SANS_LISTE_PARTIELLE = 'La liste des pièces jointes écartées n’a pas été lue en entier : rien ne se marque d’ici.'

/**
 * Les lignes d'un dossier, rangées pour l'écran : celles à signaler (pas encore vues), puis les déjà vues — chacune des
 * plus récentes aux plus anciennes, l'identifiant départageant deux instants égaux.
 */
export function rangerLesEcarts(
  dossierId: string, lignes: readonly PieceJointeEcartee[],
): { aSignaler: PieceJointeEcartee[]; dejaVues: PieceJointeEcartee[] } {
  const triees = lignes.filter((l) => l.dossier_id === dossierId).sort((a, b) =>
    a.recue_le !== b.recue_le ? (Date.parse(b.recue_le) - Date.parse(a.recue_le)) : a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  return { aSignaler: triees.filter((l) => l.vue_le === null), dejaVues: triees.filter((l) => l.vue_le !== null) }
}

/**
 * Pourquoi elle n'a pas été déposée, avec son poids — comme un dépôt refusé se dit (src/lib/bornesStockage.ts) : le
 * format, ou le poids face à la borne, à l'octet quand une décimale les confondrait ; ou le dépôt qui a échoué (ligne
 * 22.8) : lue, son format et son poids allaient, et son poids se dit ; pas lue, rien ne se dit d'elle que son poids
 * inconnu — ni un poids, ni un format ; ou arrivée vide (ligne 22.91), son poids de zéro. Jamais de nom : la base n'en
 * garde aucun.
 */
export function phraseDeLaRaison(e: Pick<PieceJointeEcartee, 'raison' | 'octets'>): string {
  // Le poids d'une pièce jointe arrivée vide est zéro, et la base ne l'admet que d'elle (`pieces_jointes_ecartees_octets`) :
  // un autre poids, qu'elle refuse, ne se dit pas, et zéro ne s'invente pas non plus.
  if (e.raison === 'vide') return e.octets === 0 ? `arrivée vide (${poids(0)})` : 'arrivée vide'
  // Le bordereau de télétransmission (BOR6) : son poids est connu et de plus de zéro (la base l'exige comme du format) ;
  // la phrase sert aussi au client, d'où ses mots neutres — ni onglet, ni « le client ».
  if (e.raison === 'bordereau') {
    const forme = 'a la forme d’un bordereau de télétransmission, qui porte des noms de patients : il ne se dépose pas'
    return e.octets === null ? forme : `${forme} (${poids(e.octets)})`
  }
  // Le numéro de sécurité sociale lu (PATIENT-DOC-Q1 (A)) : son poids est connu (lu, puis refusé à la lecture) ; des mots neutres,
  // comme ceux du bordereau.
  if (e.raison === 'numero_de_securite_sociale') {
    const lu = 'porte un numéro de sécurité sociale, reconnu à sa lecture : un document qui peut porter des données de santé ne se dépose pas'
    return e.octets === null ? lu : `${lu} (${poids(e.octets)})`
  }
  if (e.raison === 'depot') {
    return e.octets === null
      ? 'le dépôt a échoué avant toute lecture de la pièce jointe (poids inconnu)'
      : `le dépôt a échoué, alors que son format et son poids allaient (${poids(e.octets)})`
  }
  // Le format et la taille ont toujours leur poids — la base l'exige (`pieces_jointes_ecartees_poids_connu`) — : sans
  // lui, rien ne s'invente non plus.
  if (e.raison === 'format') return e.octets === null ? 'format non pris en charge' : `format non pris en charge (${poids(e.octets)})`
  // La borne et un octet : ce que receive-email consigne quand sa lecture s'arrête à la borne sans que le poids soit annoncé
  // (relecture de sécurité du 19/12/2026) — « au moins », pas un poids : dit sans chiffre, comme un poids inconnu.
  if (e.octets === null || e.octets === TAILLE_MAX_PIECE + 1) return `au-delà des ${poids(TAILLE_MAX_PIECE)} qu’une pièce peut peser`
  const dits = poidsFaceALaBorne([e.octets], TAILLE_MAX_PIECE)
  return `au-delà des ${dits.borne} qu’une pièce peut peser (${dits.lus[0]})`
}

/**
 * Quand : « le 12/10/2026 à 14 h 03 ». Un INSTANT (`timestamptz`) : son jour et son heure sont ceux de qui regarde,
 * comme `formatDate` le fait de tout horodatage.
 */
export function quandRecue(recueLe: string): string {
  const d = new Date(recueLe)
  if (Number.isNaN(d.getTime())) return recueLe
  return `le ${formatDate(recueLe)} à ${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}`
}

/** Combien, en titre du signalement. */
export function titreDuSignalement(n: number): string {
  return n === 1
    ? '1 pièce jointe reçue par e-mail n’a pas été déposée'
    : `${n} pièces jointes reçues par e-mail n’ont pas été déposées`
}

/**
 * Ce que le cabinet peut faire des pièces jointes signalées : le client croit les avoir envoyées. Refusée à son format ou
 * à son poids, elle se renvoie autrement ; son dépôt échoué (ligne 22.8), elle se renvoie TELLE QUELLE — ce n'est pas du
 * fait du client ; arrivée vide (ligne 22.91), le client VÉRIFIE SON FICHIER avant de la renvoyer — la renvoyer telle
 * quelle la ferait arriver vide de nouveau. Signalées ensemble, chacune garde sa consigne.
 */
export function ceQueLeCabinetPeutFaire(lignes: readonly Pick<PieceJointeEcartee, 'raison'>[]): string {
  // Le bordereau de télétransmission (BOR6) ne se renvoie pas : il porte des noms de patients, et le dossier n'est pas
  // hébergé pour des données de santé. Ses totaux s'importent dans la section de l'onglet Banque, le fichier lu sur place
  // (celui du cabinet, ou du praticien), remis de la main à la main, jamais par e-mail (RGPD.md § 8.7, BOR3-RGPD (B)).
  // Le numéro de sécurité sociale lu (PATIENT-DOC-Q1 (A)) ne se renvoie pas non plus : sa phrase vient après celle du bordereau.
  const bordereaux = lignes.filter((l) => l.raison === 'bordereau').length
  const numeros = lignes.filter((l) => l.raison === 'numero_de_securite_sociale').length
  const autres = lignes.filter((l) => l.raison !== 'bordereau' && l.raison !== 'numero_de_securite_sociale')
  if (bordereaux === 0 && numeros === 0) return consigneDesAutres(autres)
  // « Elle » quand elle est seule de son espèce, « Celle qui » quand d'autres sont signalées avec elle.
  const seules = (n: number) => autres.length === 0 && bordereaux + numeros === n
  const phrases = autres.length === 0 ? [] : [consigneDesAutres(autres)]
  if (bordereaux > 0) {
    const sujet = bordereaux === 1
      ? (seules(bordereaux) ? 'Elle a la forme' : 'Celle qui a la forme') + ' d’un bordereau de télétransmission : ne demandez pas au client de la renvoyer, '
        + 'elle porte des noms de patients'
      : (seules(bordereaux) ? 'Elles ont la forme' : 'Celles qui ont la forme') + ' d’un bordereau de télétransmission : ne demandez pas au client de les renvoyer, '
        + 'elles portent des noms de patients'
    phrases.push(`${sujet}. ${bordereaux === 1 ? 'Ses' : 'Leurs'} totaux s’importent dans la section « Facturé à l’assurance maladie » de l’onglet Banque, `
      + 'où le fichier est lu sur place sans être envoyé — remis de la main à la main, jamais par e-mail.')
  }
  if (numeros > 0) {
    const sujet = numeros === 1
      ? (seules(numeros) ? 'Elle porte' : 'Celle qui porte') + ' un numéro de sécurité sociale, reconnu à sa lecture : ne demandez pas au client de la renvoyer, '
        + 'elle peut porter des données de santé'
      : (seules(numeros) ? 'Elles portent' : 'Celles qui portent') + ' un numéro de sécurité sociale, reconnu à sa lecture : ne demandez pas au client de les renvoyer, '
        + 'elles peuvent porter des données de santé'
    // PATIENT-DOC-Q2 (D), 25/12/2026 : tout se refuse ; le praticien masque son propre numéro, le cabinet saisit l'échéancier à la main.
    phrases.push(`${sujet}. Une feuille de soins, une ordonnance ou un décompte d’un patient reste chez le praticien ; un document à son nom `
      + '(un avis de cotisations, une attestation) se dépose de nouveau une fois son numéro masqué, et l’échéancier d’un avis refusé se '
      + 'saisit à la main dans l’onglet Cotisations.')
  }
  return phrases.join(' ')
}

/**
 * UNE PHOTO D'IPHONE (19/12/2026) : Mail d'iOS joint souvent la photo telle que l'iPhone l'a prise, en HEIC, parfois sous un nom
 * « .jpg » ; receive-email l'écarte à ses octets sous `format`, et le client, qui croit avoir envoyé un JPEG, ne comprendrait pas
 * « renvoyez-la en JPEG ». La base ne garde que la raison (ni le type ni le nom) : la phrase se dit dès qu'un format est refusé,
 * sous « peut ». Sans s'adresser à personne, le remède de la photo HEIC au dépôt (lib/bornesStockage.ts).
 */
export const PHOTO_HEIC_AU_CABINET = 'Une photo d’iPhone peut être au format HEIC, même nommée « .jpg » : elle se renvoie enregistrée en JPEG '
  + '(sur l’iPhone, Réglages › Appareil photo › Formats › « Le plus compatible »).'

/** La consigne des pièces jointes qui se renvoient, et la phrase de la photo d'iPhone dès qu'un format est refusé. */
function consigneDesAutres(lignes: readonly Pick<PieceJointeEcartee, 'raison'>[]): string {
  const consigne = consigneSansLaPhoto(lignes)
  return lignes.some((l) => l.raison === 'format') ? `${consigne} ${PHOTO_HEIC_AU_CABINET}` : consigne
}

/** La consigne des pièces jointes qui se renvoient : refusées à leur format ou à leur poids, au dépôt échoué, ou vides. */
function consigneSansLaPhoto(lignes: readonly Pick<PieceJointeEcartee, 'raison'>[]): string {
  const echouees = lignes.filter((l) => l.raison === 'depot').length
  const vides = lignes.filter((l) => l.raison === 'vide').length
  const refusees = lignes.length - echouees - vides
  const borne = poids(TAILLE_MAX_PIECE)
  const ou = 'à l’adresse de collecte du dossier ou dans « Mes pièces »'
  if (echouees === 0 && vides === 0) {
    return refusees === 1
      ? `Le client croit l’avoir envoyée : demandez-lui de la renvoyer en PDF, JPEG, PNG ou CSV, un relevé bancaire aussi en OFX ou en QIF, et sous ${borne} — ${ou}.`
      : `Le client croit les avoir envoyées : demandez-lui de les renvoyer en PDF, JPEG, PNG ou CSV, un relevé bancaire aussi en OFX ou en QIF, et sous ${borne} chacune — ${ou}.`
  }
  if (refusees === 0 && vides === 0) {
    return echouees === 1
      ? `Le client croit l’avoir envoyée, et ce n’est pas de son fait si elle n’est pas arrivée : demandez-lui de la renvoyer telle quelle — ${ou}.`
      : `Le client croit les avoir envoyées, et ce n’est pas de son fait si elles ne sont pas arrivées : demandez-lui de les renvoyer telles quelles — ${ou}.`
  }
  if (refusees === 0 && echouees === 0) {
    return vides === 1
      ? `Le client croit l’avoir envoyée, mais elle est arrivée vide : demandez-lui de vérifier son fichier (qu’il s’ouvre et ne soit pas vide), puis de la renvoyer — ${ou}.`
      : `Le client croit les avoir envoyées, mais elles sont arrivées vides : demandez-lui de vérifier ses fichiers (qu’ils s’ouvrent et ne soient pas vides), puis de les renvoyer — ${ou}.`
  }
  // Mêlées : chacune sa consigne, dans une seule phrase — celles à renvoyer d'abord, puis celles à vérifier.
  const autrement = refusees === 0 ? null : refusees === 1
    ? `celle refusée à son format ou à son poids en PDF, JPEG, PNG ou CSV, un relevé bancaire aussi en OFX ou en QIF, et sous ${borne}`
    : `celles refusées à leur format ou à leur poids en PDF, JPEG, PNG ou CSV, un relevé bancaire aussi en OFX ou en QIF, et sous ${borne} chacune`
  const telleQuelle = echouees === 0 ? null : echouees === 1
    ? 'telle quelle celle dont le dépôt a échoué (ce n’est pas de son fait)'
    : 'telles quelles celles dont le dépôt a échoué (ce n’est pas de son fait)'
  const aVerifier = vides === 0 ? null : vides === 1
    ? 'de vérifier le fichier de celle arrivée vide (qu’il s’ouvre et ne soit pas vide) avant de la renvoyer'
    : 'de vérifier les fichiers de celles arrivées vides (qu’ils s’ouvrent et ne soient pas vides) avant de les renvoyer'
  const aRenvoyer = [autrement, telleQuelle].filter((c) => c !== null).join(', et ')
  return `Le client croit les avoir envoyées : demandez-lui ${[`de renvoyer ${aRenvoyer}`, aVerifier].filter((c) => c !== null).join(', et ')} — ${ou}.`
}

/** Ce que « Marquer comme vue » change, dit à côté du bouton. */
export const CE_QUE_FAIT_LA_MARQUE =
  'Une fois marquées vues, elles ne sont plus signalées ici, pour personne du cabinet ; elles restent dans l’historique.'

/** Le libellé du bouton. */
export function libelleDuGeste(n: number): string {
  return n === 1 ? 'Marquer comme vue' : 'Marquer comme vues'
}

/** Ce qu'on dit d'une ligne déjà vue, dans l'historique : quand elle est arrivée, pourquoi, et quand le cabinet l'a vue. */
export function phraseDeLaLigneVue(e: PieceJointeEcartee): string {
  return `${quandRecue(e.recue_le)} — ${phraseDeLaRaison(e)} ; vue le ${formatDate(e.vue_le)}`
}

/**
 * Le refus de marquer vues ces pièces jointes, tel que la base le dirait, ou null : avant toute lecture revenue ou sur
 * une lecture partielle, rien ne se marque ; puis les rangs 2 et 3 de la fonction, sous ses mots. Le rang 1 (l'accès)
 * ne se redit pas : qui lit la liste a l'accès.
 */
export function refusDeMarquerVues(d: {
  dossierId: string
  lecture: LectureComplete<PieceJointeEcartee> | null
  ids: readonly string[]
}): string | null {
  if (d.lecture === null) return SANS_LISTE_EN_COURS
  if (!d.lecture.complete) return SANS_LISTE_PARTIELLE
  if (d.ids.length === 0) return REFUS_DE_MARQUER.aucune
  const duDossier = new Set(d.lecture.lignes.filter((l) => l.dossier_id === d.dossierId).map((l) => l.id))
  if (d.ids.some((id) => !duDossier.has(id))) return REFUS_DE_MARQUER.autreDossier
  return null
}
