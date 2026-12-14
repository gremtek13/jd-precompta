// CE QU'UN ACCÈS CLIENT ENVOIE PAR E-MAIL (MAIL-DEST-Q1 (A), décision du cabinet du 14/12/2026). Un client « Ventes » envoie,
// sous le domaine d'envoi commun de tous les cabinets, une facture, un devis ou la relance d'une facture : sans borne, c'était un
// relais d'hameçonnage possible (n'importe quelle adresse, un message libre où un lien devient cliquable). Pour le client
// seulement — le cabinet reste libre —, le message tient en 2 000 caractères, et l'e-mail ne part qu'à une adresse connue en
// base : celle du contact que le document cite, ou celle déjà mémorisée sur lui (`tiers_email`). send-email en porte la copie
// (bloc COPIE envoiDuClient, envoiDuClientCopie.test.ts) ; l'écran dit la règle avant le clic et refuse un message trop long.

// ── DÉBUT COPIE envoiDuClient ──
/** La plus longue saisie d'un message personnel que la fonction accepte d'un accès client, en caractères (points de code). */
export const LONGUEUR_MAX_DU_MESSAGE_DU_CLIENT = 2000

/** Le refus d'un message trop long, au client (tutoyé), ou null. */
export function refusDuMessageDuClient(message: string | null | undefined): string | null {
  if (message == null) return null
  const longueur = [...message.trim()].length
  return longueur > LONGUEUR_MAX_DU_MESSAGE_DU_CLIENT
    ? `Ton message compte ${longueur} caractères : il en tient ${LONGUEUR_MAX_DU_MESSAGE_DU_CLIENT} au plus. Raccourcis-le, puis renvoie.`
    : null
}

/** Une adresse comparée à une autre : sans blancs autour, sans distinction de casse. */
function adresseNormalisee(adresse: string): string {
  return adresse.trim().toLowerCase()
}

/** Vrai quand le destinataire est l'une des adresses connues en base (les vides et les absentes écartées). */
export function adresseConnue(destinataire: string, connues: readonly (string | null | undefined)[]): boolean {
  const cible = adresseNormalisee(destinataire)
  if (cible === '') return false
  return connues.some((a) => typeof a === 'string' && a.trim() !== '' && adresseNormalisee(a) === cible)
}

/** Le refus d'une adresse inconnue, au client (tutoyé). */
export const REFUS_D_UNE_ADRESSE_INCONNUE =
  'Cette adresse n’est ni celle de la fiche de ton client ni celle déjà utilisée pour ce document : l’e-mail n’est pas parti. '
  + 'Ajoute-la d’abord à la fiche de ton client, puis renvoie.'
// ── FIN COPIE envoiDuClient ──

/** Ce que la fenêtre d'envoi dit au client avant le clic. */
export const AVIS_DES_ENVOIS_DU_CLIENT =
  `L’e-mail ne part qu’à l’adresse de la fiche de ton client, ou à celle déjà utilisée pour ce document, et ton message tient en 2 000 caractères au plus.`
