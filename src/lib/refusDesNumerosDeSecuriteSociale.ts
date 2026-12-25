// LE REFUS D'UN DOCUMENT QUI PORTE UN NUMÉRO DE SÉCURITÉ SOCIALE (PATIENT-DOC-Q1 (A), préparé le 24/12/2026 derrière son drapeau
// baissé, lib/numerosDeSecuriteSocialeDrapeau.ts ; HISTORIQUE.md, « 24/12/2026 — PATIENT-DOC-Q1 (A) »). Une feuille de soins, une
// ordonnance, un décompte de mutuelle ou un état des paiements nominatif, déposés par un praticien de santé, passaient par la
// lecture d'`extract-piece` (Textract, puis le modèle de citation) et se gardaient, leur texte lu compris (`piece_textes_ocr`) ;
// l'application n'est pas hébergée pour des données de santé (RGPD.md § 8.7). Constante levée, `extract-piece` reconnaît sur sa
// lecture un numéro de sécurité sociale à clé juste (lib/numeroDeSecuriteSociale.ts, copié) et refuse le document en 422, sous le
// code ci-dessous, sans rien citer au modèle ni rien rendre ; les chemins du dépôt lisent AVANT le stockage, comme pour le
// bordereau (lib/lectureAuDepot.ts), et ne déposent rien ; receive-email l'écarte sous la raison du même nom.
//
// CE QUE LE REFUS NE COUVRE PAS, dit plutôt que laissé croire : un document qui ne porte aucun numéro lisible (une ordonnance
// écrite à la main, une photo floue, un numéro coupé par la lecture) ; un document que la lecture ne voit pas (un fichier que
// Textract ne lit pas, un PDF trop lourd : déposé sans lecture, comme hier) ; la lecture elle-même, que Textract a faite et
// facturée avant le refus ; les pièces déjà déposées. Et il refuse aussi le document du praticien qui porte son propre numéro
// (un avis de cotisations, des indemnités journalières, une attestation, un bulletin de paie) : la règle (A) ne les distingue pas,
// et le cabinet l'a voulu ainsi (PATIENT-DOC-Q2 (D), 25/12/2026 : tout refuser) — le praticien masque son numéro avant le dépôt, et
// le cabinet saisit à la main l'échéancier d'un avis refusé. Chaque phrase ci-dessous le dit, au cabinet comme au praticien.
//
// Sans majuscule ni point final, comme les refus d'un seau : l'écran place le refus après le nom du fichier ou un « Non
// importé : ». Aucun ne cite rien du fichier, ni le numéro.

import { REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE } from './numerosDeSecuriteSocialeDrapeau'

/**
 * Le code du refus d'`extract-piece` (422) ET la raison d'une pièce jointe écartée par receive-email : une seule chaîne, celle
 * que la préparée 71 ajoute à la contrainte `pieces_jointes_ecartees_raison`. Pas `donnees_de_sante` : ce qui se reconnaît est un
 * numéro, qu'un bulletin de paie porte aussi sans donnée de santé.
 */
export const CODE_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU = 'numero_de_securite_sociale' as const

/** Le refus, dit au cabinet (l'import, la fiche d'une pièce, l'avis de Cotisations). */
export const REFUS_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU =
  'ce document porte un numéro de sécurité sociale (reconnu à sa lecture) : il ne se dépose pas au dossier, qui n’est pas '
  + 'hébergé pour des données de santé, et rien n’en a été gardé ; une feuille de soins, une ordonnance ou un décompte d’un '
  + 'patient reste chez le praticien, et un document à son nom (un avis de cotisations, une attestation) se dépose une fois '
  + 'son numéro masqué'

/** Le refus d'un avis dans l'onglet Cotisations (PATIENT-DOC-Q2 (D)) : l'avis porte le plus souvent le numéro du praticien
 *  lui-même ; rien n'en est proposé, et l'échéancier se saisit à la main, ou l'avis se redépose son numéro masqué. Au cabinet. */
export const REFUS_D_UN_AVIS_PORTANT_UN_NUMERO_DE_SECURITE_SOCIALE =
  'cet avis porte un numéro de sécurité sociale (reconnu à sa lecture) : il ne se dépose pas au dossier, qui n’est pas '
  + 'hébergé pour des données de santé, et rien n’en a été gardé ni proposé ; saisissez son échéancier à la main '
  + '(« Ajouter une échéance »), ou redéposez l’avis une fois le numéro masqué'

/** Le refus, dit au client : `deposerFichier` (lib/depot.ts) le rend, « Mes pièces » le place après le nom du fichier. */
export const REFUS_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU_AU_CLIENT =
  'ce document porte un numéro de sécurité sociale (reconnu à sa lecture) : il peut porter des données de santé, il ne se '
  + 'dépose donc pas ici, et rien n’en a été gardé. Une feuille de soins, une ordonnance ou un décompte de tes patients ne se '
  + 'dépose jamais ici ; s’il est à ton nom (un avis de cotisations, une attestation), masque d’abord ton numéro, puis dépose-le '
  + 'de nouveau'

/**
 * Le fichier d'une pièce déjà au dossier, reconnu à sa lecture (la fiche d'une pièce, « Extraire » sur le fichier attaché) : rien
 * n'en est rempli, et la phrase dit le geste — la suppression, confirmée, au clic du cabinet. Au cabinet.
 */
export const NUMERO_DE_SECURITE_SOCIALE_DEJA_AU_DOSSIER = 'Le fichier de cette pièce porte un numéro de sécurité sociale '
  + '(reconnu à sa lecture) : il peut porter des données de santé, que le dossier n’a pas à garder. Rien n’en est rempli ; '
  + '« Supprimer » retire la pièce, après confirmation.'

/**
 * La consigne de « Mes pièces », dite après celle du bordereau sur les seuls dossiers de santé (lib/consigneDuBordereau.ts), le
 * drapeau levé : ce que le refus écarte, nommé AVANT le dépôt — une photo passe par la lecture avant d'être refusée. Aux mots du
 * client.
 */
export const CONSIGNE_DES_NUMEROS_DE_SECURITE_SOCIALE_AU_CLIENT = 'Une feuille de soins, une ordonnance, un décompte de '
  + 'mutuelle ou tout document qui porte le numéro de sécurité sociale d’un patient ne se dépose pas ici non plus ; un document '
  + 'à ton nom qui porte ton numéro (un avis de cotisations, une attestation) se dépose une fois ce numéro masqué.'

/** La consigne à ajouter à la ligne de « Mes pièces », ou nulle tant que le drapeau est baissé : lu à l'appel. */
export function consigneDesNumerosDeSecuriteSociale(): string | null {
  return REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE ? CONSIGNE_DES_NUMEROS_DE_SECURITE_SOCIALE_AU_CLIENT : null
}

/** La consigne du dépôt d'un avis dans l'onglet Cotisations (PATIENT-DOC-Q2 (D)), dite AVANT le dépôt : un avis qui porte le
 *  numéro du praticien se refuse à sa lecture. Au cabinet. */
export const CONSIGNE_DES_AVIS_PORTANT_UN_NUMERO_DE_SECURITE_SOCIALE = 'Un avis qui porte un numéro de sécurité sociale se '
  + 'refuse à sa lecture : masquez le numéro avant de le déposer, ou saisissez son échéancier à la main.'

/** Cette consigne, ou nulle tant que le drapeau est baissé : lu à l'appel. */
export function consigneDesAvisPortantUnNumero(): string | null {
  return REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE ? CONSIGNE_DES_AVIS_PORTANT_UN_NUMERO_DE_SECURITE_SOCIALE : null
}
