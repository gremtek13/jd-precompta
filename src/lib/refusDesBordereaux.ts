// LE REFUS D'UN BORDEREAU DE TÉLÉTRANSMISSION AU DÉPÔT (conception 59, lot BOR6, première partie ; BOR-Q9 (A), réponse du
// cabinet du 17/11/2026, dans la suite de NOE-Q6 (A) ; docs/conceptions/59-facture-a-l-assurance-maladie-bordereaux.md).
//
// Un bordereau de télétransmission porte les noms, les numéros d'assuré et les dates de naissance des patients. L'application
// n'est pas hébergée pour des données de santé (RGPD.md § 8.7) : un tel fichier ne doit atteindre ni le stockage, ni la
// lecture de `extract-piece` (Textract, puis le modèle). Déposé par erreur comme une pièce ou un document, il se REFUSE dans
// le navigateur, AVANT tout envoi, et la phrase dit pourquoi et où en importer les totaux à la place : la section « Facturé à
// l'assurance maladie » de l'onglet Banque, ou de « Ma banque », où le fichier se lit sur l'appareil sans partir.
//
// LE JUGEMENT VIT DANS LES PRÉPARATEURS DU DÉPÔT (lib/bornesStockage.ts : `preparerPiece`, `preparerDocumentDuCabinet`,
// `preparerOriginalDImport`, `preparerProcesVerbal`), le passage obligé de tout fichier choisi par une personne vers un seau
// (depotsDansLesSeaux.test.ts) ; refusDesBordereauxAuDepot.test.ts exige que chacun l'appelle. La forme se reconnaît par
// `porteLaFormeDUnBordereau` (lib/bordereauDeTeletransmission.ts, BOR1), le texte des pages par pdf.js dans le navigateur
// (lib/refusDesBordereauxLecture.ts).
//
// CE QUE LE LOT NE COUVRE PAS, dit plutôt que laissé croire :
//   - la réception par e-mail (`receive-email`) : la seconde partie de BOR6 (21/11/2026) l'y écarte, par sa couche de texte lue
//     dans l'Edge Function (`lib/texteDUnPdf.ts`, copié) ;
//   - une image (une photo du bordereau) ou un PDF numérisé sans couche de texte : rien ne s'y lit sans OCR, et l'OCR sort du
//     navigateur. La troisième partie (27/11/2026) le refuse APRÈS Textract et AVANT le stockage : `extract-piece` reconnaît la
//     forme sur sa lecture, ne cite rien au modèle, ne rend rien, et les deux chemins du dépôt et receive-email ne déposent pas
//     (lib/lectureAuDepot.ts, `REFUS_D_UN_BORDEREAU_LU`) ; l'image, elle, est passée par Textract ;
//   - un PDF que pdf.js n'ouvre pas (abîmé, protégé par un mot de passe) : ce qui ne se lit pas ne se reconnaît pas, il part
//     comme hier (BOR6-Q1) ;
//   - l'état des paiements de l'assurance maladie (le « bordereau » du payé, par journée comptable) et l'export CSV des
//     retours NOEMIE : leur forme n'est pas encore connue (BOR0, NOE1) — les reconnaître sans elle serait deviner (NOE-Q6).

/**
 * Le drapeau du refus (BOR6, première partie) : BAISSÉ, les préparateurs ne lisent aucun PDF et laissent partir un
 * bordereau comme hier ; LEVÉ, tout PDF déposé est lu par pdf.js avant l'envoi, et celui qui a la forme d'un bordereau de
 * télétransmission se refuse. Aucune migration : le drapeau a gardé le temps de l'essai dans un vrai navigateur (le coût de
 * la lecture d'un gros PDF, l'ouvrier de pdf.js chargé au premier dépôt, en dev et sur le build de production :
 * outils/captures/refusDesBordereaux.mjs), levé le 20/11/2026. Ses deux états se jouent par un accesseur
 * (bornesStockageBordereaux.test.ts).
 */
export const REFUS_DES_BORDEREAUX_PREVU: boolean = true

/**
 * Le refus, dit au cabinet — sans majuscule ni point final, comme les autres refus d'un seau : l'écran le place après le nom
 * du fichier. Il ne cite rien du fichier.
 */
export const REFUS_D_UN_BORDEREAU =
  'ce fichier a la forme d’un bordereau de télétransmission : il porte des noms de patients et ne se dépose pas au dossier, '
  + 'qui n’est pas hébergé pour des données de santé ; ses totaux s’importent dans la section « Facturé à l’assurance maladie » '
  + 'de l’onglet Banque, où le fichier est lu sur cet ordinateur sans être envoyé'

/**
 * LE REFUS D'UN BORDEREAU RECONNU PAR LA LECTURE (BOR6, troisième partie, 27/11/2026 ; lib/lectureAuDepot.ts) : une photo ou un
 * PDF numérisé, que seule la lecture d'`extract-piece` (Textract) reconnaît. Rien n'est déposé ni gardé ; la section du facturé
 * ne lit qu'un PDF qui porte son texte, d'où le renvoi au PDF que le logiciel de télétransmission enregistre. Au cabinet, puis
 * au client.
 */
export const REFUS_D_UN_BORDEREAU_LU =
  'ce document a la forme d’un bordereau de télétransmission (reconnu à sa lecture) : il porte des noms de patients et ne se '
  + 'dépose pas au dossier, qui n’est pas hébergé pour des données de santé ; rien n’en a été gardé. Ses totaux s’importent '
  + 'depuis le PDF du bordereau, tel que le logiciel de télétransmission l’enregistre, dans la section « Facturé à l’assurance '
  + 'maladie » de l’onglet Banque'

/**
 * LA CONSIGNE AUX CLIENTS (BOR6T-Q1 (A), réponse du cabinet du 27/11/2026 ; RGPD.md § 8.7) : une photo d'un bordereau passe par
 * la lecture (Textract) avant d'être refusée — le reste du risque, dit au § 8.7 —, d'où la consigne de ne pas le photographier.
 * Le PDF que le logiciel de télétransmission enregistre porte son texte : il se lit dans le navigateur, sans partir, dans « Ma
 * banque ». Aux mots du client (le tutoiement, `MOTS_DU_CABINET`), sans majuscule ni point final : elle se place dans une phrase.
 */
export const CONSIGNE_DU_BORDEREAU_AU_CLIENT = 'un bordereau ne se photographie pas : il s’enregistre en PDF depuis ton logiciel '
  + 'de télétransmission, puis s’importe dans « Ma banque », section « Facturé à l’assurance maladie »'

/**
 * LE FICHIER D'UNE PIÈCE DÉJÀ AU DOSSIER, RECONNU À SA LECTURE (la fiche d'une pièce, « Extraire » sur le fichier attaché ;
 * BOR6T-Q2 (A)) : rien n'en est rempli, et la phrase dit le geste — la suppression, confirmée, au clic du cabinet. Au cabinet.
 */
export const BORDEREAU_DEJA_AU_DOSSIER = 'Le fichier de cette pièce a la forme d’un bordereau de télétransmission (reconnu à sa '
  + 'lecture) : il porte des noms de patients, que le dossier n’a pas à garder. Rien n’en est rempli ; « Supprimer » retire la '
  + 'pièce, après confirmation. Ses totaux s’importent dans la section « Facturé à l’assurance maladie » de l’onglet Banque, '
  + 'depuis le PDF du logiciel de télétransmission.'

// LE REFUS AU CLIENT SUIT LA RÈGLE DE LA LIGNE (BOR6TQ1Q1-Q2 (A), réponse du cabinet du 29/11/2026) : comme la ligne permanente
// de « Mes pièces » (lib/consigneDuBordereau.ts, `renvoiAMaBanque`), le refus ne renvoie à « Ma banque », section « Facturé à
// l'assurance maladie », qu'à qui y voit la section — le module ouvert et la case « Banque » relue à la base ; sinon il dit
// seulement que le bordereau s'enregistre en PDF depuis le logiciel de télétransmission. Le refus lui-même vaut pour tout
// dossier et ne change pas. `deposerFichier` (lib/depot.ts) rend la version SANS renvoi, le côté fermé, et la sorte du refus ;
// l'écran qui a relu la case la remplace par `refusDUnBordereauAuClient`.

/** La fin de la consigne sans le renvoi : la section que ce client ne voit pas ne se nomme pas. */
const CONSIGNE_SANS_MA_BANQUE = 'un bordereau ne se photographie pas : il s’enregistre en PDF depuis ton logiciel de télétransmission'

const DEBUT_DU_REFUS_LU = 'ce document a la forme d’un bordereau de télétransmission (reconnu à sa lecture) : il porte des noms '
  + 'de patients, il ne se dépose donc pas ici, et rien n’en a été gardé ; '

const DEBUT_DU_REFUS = 'ce fichier a la forme d’un bordereau de télétransmission : il porte des noms de patients, il ne se '
  + 'dépose donc pas ici'

/** Le refus d'un bordereau reconnu à sa lecture, au client qui voit la section du facturé dans « Ma banque ». */
export const REFUS_D_UN_BORDEREAU_LU_AU_CLIENT_AVEC_MA_BANQUE = `${DEBUT_DU_REFUS_LU}${CONSIGNE_DU_BORDEREAU_AU_CLIENT}`

/** Le même, sans le renvoi : ce que `deposerFichier` rend, le côté fermé. */
export const REFUS_D_UN_BORDEREAU_LU_AU_CLIENT = `${DEBUT_DU_REFUS_LU}${CONSIGNE_SANS_MA_BANQUE}`

/** Le refus d'un bordereau reconnu à sa forme, aux mots du client, quand il voit la section du facturé dans « Ma banque ». */
// En phrases courtes : sur un téléphone, une seule phrase à cinq deux-points ne se lisait pas (relecture du parcours du praticien
// à 390 px, 04/12/2026). La consigne d'abord, puis où importer.
export const REFUS_D_UN_BORDEREAU_AU_CLIENT_AVEC_MA_BANQUE = `${DEBUT_DU_REFUS}. `
  + 'Un bordereau ne se photographie pas : il s’enregistre en PDF depuis ton logiciel de télétransmission. Pour en importer '
  + 'les totaux, ouvre « Ma banque », section « Facturé à l’assurance maladie » : le fichier y est lu sur ton appareil, sans '
  + 'être envoyé'

/** Le même, sans le renvoi : ce que `deposerFichier` rend, le côté fermé. */
export const REFUS_D_UN_BORDEREAU_AU_CLIENT = `${DEBUT_DU_REFUS} (${CONSIGNE_SANS_MA_BANQUE})`

/** La sorte d'un refus de bordereau au dépôt du client : reconnu à sa forme (pdf.js), ou à sa lecture (extract-piece). */
export type SorteDuRefusDUnBordereau = 'forme' | 'lecture'

/** Le refus à dire, selon sa sorte et le renvoi que l'écran a relu (`renvoiAMaBanque`). Sans défaut. */
export function refusDUnBordereauAuClient(sorte: SorteDuRefusDUnBordereau, renvoi: boolean): string {
  if (sorte === 'lecture') return renvoi ? REFUS_D_UN_BORDEREAU_LU_AU_CLIENT_AVEC_MA_BANQUE : REFUS_D_UN_BORDEREAU_LU_AU_CLIENT
  return renvoi ? REFUS_D_UN_BORDEREAU_AU_CLIENT_AVEC_MA_BANQUE : REFUS_D_UN_BORDEREAU_AU_CLIENT
}
