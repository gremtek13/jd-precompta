import { formatOfxQif } from './formatOfxQif'

// LE RELEVÉ OFX OU QIF DÉPOSÉ PAR LE PRATICIEN (PRAT-OFX-Q1 (A), décision du cabinet du 20/12/2026). « Mes pièces » n'acceptait
// que le PDF, le JPEG, le PNG et le CSV, et « Ma banque » y renvoie le praticien pour un relevé qui manque : un relevé exporté en
// OFX (« Money ») ou en QIF (« Quicken »), que l'onglet Banque du cabinet importe pourtant (lib/releveOfxQif.ts), était refusé
// (« format non pris en charge »). Le cabinet a tranché : le dépôt du praticien l'accepte, rangé comme un relevé.
//
// AU PÉRIMÈTRE DE LA RÉPONSE, PAS PLUS. Le dépôt du praticien seul (lib/depot.ts, `deposerFichier`, par
// `preparerDepotDuPraticien` de lib/bornesStockage.ts) : l'import du cabinet (« Ajouter des documents », l'import d'un dossier,
// la fiche d'une pièce, Cotisations) garde `preparerPiece` et ses quatre formats — il importe un OFX dans l'onglet Banque. La
// réception par e-mail (receive-email) suit la même règle depuis PRATOFX-Q2 (A), décision du cabinet du 21/12/2026 : le bloc
// releveOfxQif ci-dessous et le bloc formatOfxQif (lib/formatOfxQif.ts) y sont copiés.
//
// CE QUI FAIT UN RELEVÉ : son extension (`.ofx` ou `.qif`, ce que la réponse nomme) ET le début de son contenu, reconnu par la
// règle de l'import de l'onglet Banque (`formatOfxQif`, lib/formatOfxQif.ts) — l'en-tête d'un OFX 1.x, la déclaration d'un
// OFX 2.x, la première ligne d'un QIF. L'extension seule laisserait entrer sous ce nom n'importe quel texte ; le contenu seul,
// tout fichier texte de toute extension, plus large que la réponse. Un fichier sous l'une de ces extensions qui n'en a pas la
// forme suit la règle d'hier (`preparerPiece` : un PDF ainsi nommé reste une pièce, comme avant), et son refus le dit.
//
// SON TYPE : le texte brut (`text/plain`), que le seau des pièces admet déjà (la migration `bornes_du_stockage`, pour le texte
// des originaux reçus d'une plateforme) — aucune migration. Jamais un type XML : un OFX 2.x est du XML, et servi sous un type
// XML il pourrait porter du script, comme un SVG ; en texte brut, il se lit (la même règle que l'original d'une facture reprise,
// `preparerOriginalDImport`). Sa clé finit par `.txt` (lib/cleDuFichier.ts) ; son nom, gardé dans la ligne, reste le sien.
//
// SON RANGEMENT : un relevé bancaire (`documents_divers`, `releve_bancaire`), sans lecture par Textract — qui ne lit ni l'OFX ni
// le QIF —, comme un CSV ; l'onglet Banque le propose sous « Déjà dans Documents » et le lit à son contenu, comme un fichier choisi.
//
// Un module PUR : ni base, ni stockage, ni horloge.

// ── DÉBUT COPIE releveOfxQif ─────────────────────────────────────────────────────────────────────────────────────────
// Ce qui fait un relevé OFX ou QIF, son extension ET le début de son contenu, et le type sous lequel il se dépose : copié À
// L'IDENTIQUE dans receive-email (PRATOFX-Q2 (A), décision du cabinet du 21/12/2026), avec le bloc formatOfxQif ;
// releveOfxQifALaReceptionCopie.test.ts compare la copie au caractère près et l'exécute contre ce module.
/** Le type sous lequel un relevé OFX ou QIF part au seau des pièces. */
export const TYPE_D_UN_RELEVE_OFX_QIF = 'text/plain'

/** Les extensions d'un relevé OFX ou QIF, celles que la réponse du cabinet nomme. */
const EXTENSIONS_D_UN_RELEVE_OFX_QIF: ReadonlySet<string> = new Set(['ofx', 'qif'])

/**
 * Ce que l'on lit d'un fichier pour reconnaître son format : 16 Kio. L'en-tête d'un OFX 1.x et la première ligne d'un QIF
 * tiennent dans les premiers octets ; un OFX 2.x peut faire précéder sa déclaration d'une déclaration XML et de commentaires,
 * que l'import lit en entier (`formatOfxQif`) — au-delà de 16 Kio de commentaires, le fichier n'est pas reconnu ici, et son
 * refus le dit.
 */
export const OCTETS_LUS_POUR_LE_FORMAT = 16 * 1024

function extensionDe(nom: string): string | null {
  const point = nom.lastIndexOf('.')
  return point < 0 ? null : nom.slice(point + 1).toLowerCase()
}

/** Le nom d'un fichier porte-t-il l'extension d'un relevé OFX ou QIF ? */
export function porteLExtensionDUnReleveOfxQif(nom: string): boolean {
  const extension = extensionDe(nom)
  return extension !== null && EXTENSIONS_D_UN_RELEVE_OFX_QIF.has(extension)
}

/**
 * Le début d'un fichier en texte, pour sa reconnaissance : l'UTF-16 annoncé par sa marque d'ordre, sinon l'UTF-8 indulgent (sa
 * marque retirée) — les en-têtes que la règle reconnaît sont en ASCII, qu'un octet d'un autre encodage plus loin ne trouble pas.
 * La lecture du relevé, elle, se fait à l'import, par `decoderReleve`, qui en juge l'encodage entier.
 */
export function texteDuDebut(debut: Uint8Array): string {
  if (debut[0] === 0xff && debut[1] === 0xfe) return new TextDecoder('utf-16le').decode(debut.subarray(2))
  if (debut[0] === 0xfe && debut[1] === 0xff) return new TextDecoder('utf-16be').decode(debut.subarray(2))
  return new TextDecoder('utf-8').decode(debut)
}

/** Le début d'un fichier a-t-il la forme d'un relevé OFX ou QIF, par la règle de l'import de l'onglet Banque ? */
export function aLaFormeDUnReleveOfxQif(debut: Uint8Array): boolean {
  return formatOfxQif(texteDuDebut(debut)) !== null
}

// ── FIN COPIE releveOfxQif ───────────────────────────────────────────────────────────────────────────────────────────

/** Les formats du dépôt du praticien, dits dans son refus : ceux d'une pièce, et le relevé en plus. */
export const FORMATS_DU_DEPOT_DU_PRATICIEN = 'une pièce se dépose en PDF, JPEG, PNG ou CSV, un relevé bancaire aussi en OFX ou en QIF'

/**
 * Le refus d'un fichier qui porte l'extension d'un relevé OFX ou QIF sans en avoir la forme : sans majuscule ni point final,
 * comme les autres refus d'un dépôt (l'écran le place après le nom du fichier), et sans s'adresser à personne.
 */
export const REFUS_D_UN_RELEVE_SANS_SA_FORME =
  'son nom est celui d’un relevé OFX ou QIF, mais son contenu n’en a pas la forme : le relevé est à exporter de nouveau depuis la '
  + 'banque, en OFX, en QIF ou en CSV'

/** Ce que le sélecteur de fichiers de « Mes pièces » propose : les formats d'une pièce, et ceux d'un relevé OFX ou QIF. */
export const ACCEPTES_PAR_MES_PIECES = '.pdf,.jpg,.jpeg,.png,.csv,.ofx,.qif'

/**
 * Un relevé que l'onglet Banque du cabinet propose sous « Déjà dans Documents » pour l'importer : un CSV, comme hier, et
 * désormais un OFX ou un QIF déposé par le praticien. Le nom gardé dans la ligne décide de la liste ; le fichier, lui, se lit
 * à son contenu une fois choisi.
 */
export function releveAImporterDepuisLesDocuments(nomFichier: string): boolean {
  return extensionDe(nomFichier) === 'csv' || porteLExtensionDUnReleveOfxQif(nomFichier)
}
