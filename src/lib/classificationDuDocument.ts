import { titreDeFacture } from './titreDeFacture'

// ── DÉBUT COPIE classificationDuDocument ───────────────────────────────────────────────────────────────────────────────────
// LA CLASSIFICATION PROPRE D'UN DOCUMENT LU (GARD-Q2 (A), 02/12/2026). `classifieDocument` décide, sur le texte que Textract a
// lu, si un document reste en PIÈCES (une facture, un bordereau de recette) ou part dans l'archive Documents (un relevé, un appel
// de cotisation, une attestation, un relevé d'activité ou d'épargne). Elle vivait dans extract-piece, hors de tout bloc copié :
// ses marqueurs et son seuil ne se gardaient que par une extraction ad hoc. L'original vit ici ; il est copié À L'IDENTIQUE dans
// extract-piece, auto-portée, juste après le bloc `titreDeFacture` dont il se sert, et classificationDuDocumentCopie.test.ts
// compare la copie au caractère près et l'exécute contre l'original. Rien de son comportement ne change.

// "facture" et "facture_vente" restent en PIÈCES, les autres partent dans l'archive Documents — c'est
// `orientationDe` (src/lib/extraction.ts) qui porte cette répartition côté application.
export type ClassificationDocument = "releve_bancaire" | "cotisation" | "attestation" | "autre" | "facture" | "facture_vente"

// Repère les documents qui ne sont pas des factures d'achat/vente avant même l'extraction HT/TVA/TTC —
// sur mots-clés caractéristiques cherchés dans le texte OCR brut (ces documents n'ont justement pas de
// champs de facture reconnus par Textract, donc pas de SummaryFields exploitables pour les distinguer).
// Aucun appel Textract supplémentaire : réutilise le même texte que la ventilation TVA ci-dessus. Le
// repli par défaut reste "facture" — en cas de doute, mieux vaut une pièce à vérifier qu'un document
// classé à tort dans une archive où personne ne relit les montants.
// Constaté sur un relevé Caisse d'Épargne réel : la mention explicite "relevé de compte" n'apparaît
// pas forcément (remplacée par "SYNTHESE DE VOTRE COMPTE" / "RESUME D'ACTIVITE" / "SOLDE PRECEDENT"
// selon la banque). Les codes d'opération ("VIR SEPA", "PRLV") sont un signal plus fiable mais peuvent
// apparaître une fois isolément sur une facture (conditions de paiement) — on exige plusieurs
// occurrences plutôt qu'une seule pour éviter un faux positif.
//
// DEUX FAMILLES DEPUIS LE 04/11/2026 (relecture, D4). Le nom du compte (« relevé de compte », « synthèse de votre compte »,
// « résumé d'activité ») ne s'imprime que sur un relevé, et passe avant tout. Un SOLDE (« solde précédent », « solde
// créditeur ») s'imprime aussi sur une facture de téléphone ou d'énergie, qui rappelle le solde de l'abonné : il ne vaut
// relevé que pour un document qui ne se donne pas pour une facture (`titreDeFacture`, plus bas).
const MARQUEURS_RELEVE_BANCAIRE = [
  /RELEV[EÉ]\s+DE\s+COMPTE/,
  /SYNTH[EÈ]SE\s+DE\s+VOTRE\s+COMPTE/,
  /R[EÉ]SUM[EÉ]\s+D.?ACTIVIT[EÉ]/,
]
const MARQUEURS_SOLDE = [
  /SOLDE\s+(CR[EÉ]DITEUR|D[EÉ]BITEUR|PR[EÉ]C[EÉ]DENT)/,
]

// Un APPEL DE COTISATION SOCIALE : l'organisme ET l'appel (ou l'échéancier), jamais l'un des deux seul (relecture du
// 04/11/2026, D4). « URSSAF » se lit sur les honoraires de l'expert-comptable qui fait les déclarations sociales, et
// « appel de cotisation » sur la cotisation à l'Ordre ou à un syndicat — une DÉPENSE, qu'aucune échéance de l'onglet
// Cotisations ne porte. Les cotisations sociales et provisionnelles, nommées comme telles, restent un marqueur à elles
// seules : elles ne s'impriment que sur un document de caisse. Les caisses de retraite des professions libérales de santé
// (CARPIMKO, CARMF, CARCDSF, CAVP) et la CIPAV y sont toutes : un appel de la CARMF restait une pièce d'achat (relecture adverse
// du 26/12/2026). Un mot entier pour les sigles courts, qu'un autre mot pourrait contenir. « APPEL » aussi (relecture adverse
// du 01/01/2027) : « Rappel : tout retard de paiement… », « appeler le cabinet » faisaient d'une facture qui cite l'URSSAF un appel
// de cotisation. Le `\b` de JavaScript n'est pas Unicode : « appelé » passe encore, ce qui reste un appel ; devant « É », il ne
// borne rien, et « échéancier » se cherche comme hier.
const ORGANISMES_SOCIAUX = /URSSAF|CARPIMKO|\bCARMF\b|\bCARCDSF\b|\bCIPAV\b|\bCAVP\b/
const APPEL_OU_ECHEANCIER = /\bAPPELS?\b|[EÉ]CH[EÉ]ANCIER/
const COTISATIONS_SOCIALES = /COTISATIONS?\s+(SOCIALES?|PROVISIONNELLES?)/

// Relevés d'ACTIVITÉ de l'Assurance Maladie (SNIR, relevé individuel d'activité et de prescriptions,
// relevé d'honoraires). Ce sont des états de ce que le praticien a facturé — jamais une dépense.
// Constaté en production : trois d'entre eux dormaient dans les Pièces du dossier test, statut « à
// valider », dont un à 52 357 € que l'OCR avait pris pour un montant de facture. Le jour où un
// opérateur leur donne une catégorie, les charges du dossier gonflent d'autant.
const MARQUEURS_RELEVE_ACTIVITE = [
  /RELEV[EÉ]\s+INDIVIDUEL\s+D.ACTIVIT[EÉ]/,
  /RELEV[EÉ]\s+D.HONORAIRES/,
  /\bSNIR\b/,
]

// Relevés de SITUATION d'un contrat d'épargne (assurance vie, épargne retraite, retraite
// professionnelle supplémentaire). Un relevé de situation donne un CAPITAL, pas un versement : ce
// n'est ni une charge ni une preuve de cotisation déductible — celle-ci passe par un avis de
// versement. Quatre d'entre eux étaient en Pièces pour 21 208 €.
//
// Volontairement fondés sur « relevé … de situation » et sur les libellés de produit, jamais sur le
// seul mot « assurance vie » : il figure aussi sur de vraies factures de courtier.
const MARQUEURS_SITUATION_EPARGNE = [
  /RELEV[EÉ]\s+(ANNUEL\s+|TRIMESTRIEL\s+)?(DE\s+)?SITUATION/,
  /[EÉ]PARGNE\s+RETRAITE/,
  /RETRAITE\s+PROFESSIONNELLE\s+SUPPL[EÉ]MENTAIRE/,
]

// Bordereau de télétransmission : le récapitulatif d'un lot de feuilles de soins électroniques envoyé
// à l'Assurance Maladie et aux mutuelles. C'est ce que le praticien a FACTURÉ, donc une pièce de
// RECETTE — la seule famille reconnue ici qui reste en Pièces sans être un achat.
//
// Le danger est double et silencieux : classé en achat (le défaut de tous les dépôts), son montant
// part en charge, et la recette qu'il justifie n'est comptée nulle part. Un même euro compte alors
// deux fois à l'envers dans le résultat.
//
// Le nom du document est réglementaire (SESAM-Vitale) et commun à tous les logiciels de facturation
// professionnels, contrairement à la mise en page : c'est donc lui, et lui seul, qui sert de marqueur.
// Les libellés propres à un éditeur (« LOT NON SECURISE », « Réalisé par ... ») sont volontairement
// écartés — ils ne diraient rien du bordereau du confrère qui utilise un autre logiciel. Ajouter une
// variante suppose de l'avoir lue sur un vrai document, jamais devinée.
const MARQUEURS_RECETTE = [
  /BORDEREAU\s+DE\s+T[EÉ]L[EÉ]TRANSMISSION/,
]

// Le SEUIL des codes d'opération bancaire (« VIR SEPA », « PRLV ») qui fait d'un document un relevé, sans le nom du compte : une
// facture en cite un ou deux (ses conditions de paiement, un rappel de prélèvement), un relevé bien davantage.
export const OCCURRENCES_D_UN_RELEVE = 3

export function classifieDocument(lignes: string[]): ClassificationDocument {
  const texte = lignes.join(" ").toUpperCase()
  const occurrencesOperationsBancaires = (texte.match(/VIR SEPA|PRLV\b/g) ?? []).length
  // En premier, volontairement : ce marqueur porte sur le TITRE du document, le signal le plus
  // spécifique de toute la fonction. Un mot-clé croisé au fil d'un long texte OCR (« attestation »
  // dans une mention de bas de page, un « PRLV » dans un libellé de règlement) ne doit pas primer sur
  // le nom que le document se donne lui-même — d'autant qu'ici l'erreur ne déclasse pas une pièce vers
  // une archive, elle perd une recette.
  if (MARQUEURS_RECETTE.some((m) => m.test(texte))) {
    return "facture_vente"
  }
  if (MARQUEURS_RELEVE_BANCAIRE.some((m) => m.test(texte)) || occurrencesOperationsBancaires >= OCCURRENCES_D_UN_RELEVE) {
    return "releve_bancaire"
  }
  // LE NOM QUE SE DONNE UNE FACTURE L'EMPORTE sur tout mot croisé plus loin (relecture du 04/11/2026, D4 ; voir le bloc
  // `titreDeFacture`) : une « attestation jointe », un « solde précédent », une « URSSAF » citée ne la sortent plus des
  // pièces. Après le bordereau et le nom d'un compte bancaire seulement, qui sont eux aussi le titre de leur document.
  if (titreDeFacture(lignes)) {
    return "facture"
  }
  if (MARQUEURS_SOLDE.some((m) => m.test(texte))) {
    return "releve_bancaire"
  }
  if ((ORGANISMES_SOCIAUX.test(texte) && APPEL_OU_ECHEANCIER.test(texte)) || COTISATIONS_SOCIALES.test(texte)) {
    return "cotisation"
  }
  // APRÈS les cotisations, volontairement : un courrier URSSAF parle lui aussi de « situation », et
  // c'est bien un appel de cotisation qu'il faut y voir, pas un relevé d'épargne.
  if (MARQUEURS_RELEVE_ACTIVITE.some((m) => m.test(texte)) || MARQUEURS_SITUATION_EPARGNE.some((m) => m.test(texte))) {
    return "autre"
  }
  // Constaté sur un avis de situation d'impôt réel : cet en-tête apparaît sur tout document officiel de
  // l'administration fiscale (avis d'impôt, taxe foncière, CFE...) — jamais sur une vraie facture.
  // Catégorie "attestation" la plus proche déjà existante, faute d'un poste dédié à ces documents.
  if (/ATTESTATION|CERTIFICAT\s+DE|[EÉ]CH[EÉ]ANCIER\s+ANNUEL|DIRECTION\s+G[EÉ]N[EÉ]RALE\s+DES\s+FINANCES\s+PUBLIQUES/.test(texte)) {
    return "attestation"
  }
  return "facture"
}
// ── FIN COPIE classificationDuDocument ─────────────────────────────────────────────────────────────────────────────────────
