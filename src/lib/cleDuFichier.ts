// LA CLÉ D'UN FICHIER DÉPOSÉ AU SEAU DES PIÈCES NE REPREND PLUS SON NOM (PATIENT-Q2 (A), réponse du cabinet sur la recommandation,
// préparée le 02/12/2026). Module pur, sans client de la base.
//
// LE CONSTAT (relecture « aucune donnée de patient là où elle n'a pas à être », 02/12/2026) : le dépôt écrivait la clé
// `<dossier>/<horodatage>-<nom du fichier passé par slugify>`. Un fichier nommé d'après un patient (« Note honoraires DUPONT
// Jean.pdf ») mettait ce nom dans les journaux de requêtes du stockage de Supabase et dans l'historique du navigateur qui
// ouvre son lien signé — deux lieux qui se gardent et se lisent hors de l'application (RGPD.md § 8.7).
//
// LA RÈGLE : la clé d'un NOUVEAU dépôt est `<dossier>/<horodatage>-<32 chiffres hexadécimaux tirés au hasard>.<extension>`,
// l'extension tirée du TYPE que l'application a décidé (lib/bornesStockage.ts, jamais le nom ni le type déclaré). Le nom
// reste dans la ligne (`pieces.nom_fichier`, `documents_divers.nom_fichier`), d'où l'écran, le pack et les ZIP le tirent
// comme hier ; les anciennes clés restent lues telles quelles (rien ne les réécrit).
//
// POURQUOI CETTE FORME, ET PAS UN IDENTIFIANT SEUL : la policy du déposant (migration 276, `orphelin_du_depot_du_client`) n'ouvre
// le retrait d'un orphelin qu'à la forme `^<uuid>/[0-9]{1,20}-[A-Za-z0-9._]*$`. L'horodatage suivi d'un tiret, puis des
// chiffres hexadécimaux, un point et l'extension, y entre tel quel : aucune garde en base ne change, aucune migration, aucun
// drapeau (orphelinDuDepotDuClient.test.ts le confronte au prédicat exporté). Un identifiant seul (`<dossier>/<uuid>.pdf`)
// aurait demandé de remplacer cette policy, donc une migration collée et un drapeau, pour un gain nul : l'horodatage ne dit
// rien de personne. Les cent vingt-huit bits tirés au hasard rendent deux clés égales impossibles en pratique, à la même
// milliseconde comprise ; le stockage refuserait d'ailleurs la seconde (aucun dépôt n'écrase, `upsert` absent).
//
// Bloc copié à l'identique dans receive-email (auto-portée) : cleDuFichierCopie.test.ts compare la copie au caractère près.

// ── DÉBUT COPIE cleDuFichier ─────────────────────────────────────────────────────────────────────────────────────────
/** L'extension d'un fichier du seau des pièces, tirée du type décidé par l'application ; `null` pour un type qu'il n'admet pas. */
function extensionDuTypeDeLaPiece(type: string): "pdf" | "jpg" | "png" | "csv" | "txt" | null {
  const sansParametres = type.split(";")[0].trim().toLowerCase()
  if (sansParametres === "application/pdf") return "pdf"
  if (sansParametres === "image/jpeg") return "jpg"
  if (sansParametres === "image/png") return "png"
  if (sansParametres === "text/csv") return "csv"
  if (sansParametres === "text/plain") return "txt"
  return null
}

/** Trente-deux chiffres hexadécimaux tirés au hasard (128 bits), par le générateur cryptographique de la plateforme. */
function identifiantAleatoireDuFichier(): string {
  const octets = new Uint8Array(16)
  crypto.getRandomValues(octets)
  return Array.from(octets, (o) => o.toString(16).padStart(2, "0")).join("")
}

/**
 * La clé d'un fichier déposé au seau des pièces : `<dossier>/<sous-dossier>/<horodatage>-<aléatoire>.<extension>`, sans le
 * nom du fichier. `sousDossier` : `documents` pour un avis de cotisation, rien sinon. Un type que le seau n'admet pas LÈVE :
 * la clé ne se compose qu'après les bornes du seau, qui l'ont déjà refusé.
 */
function cleDuFichierDepose(
  dossierId: string, horodatage: number, type: string, sousDossier: "documents" | null = null,
  aleatoire: string = identifiantAleatoireDuFichier(),
): string {
  const extension = extensionDuTypeDeLaPiece(type)
  if (extension === null) throw new Error(`Type de fichier sans extension connue pour le seau des pièces : ${type}`)
  if (!/^[0-9a-f]{32}$/.test(aleatoire)) throw new Error("L'identifiant aléatoire d'un fichier tient en trente-deux chiffres hexadécimaux.")
  if (!Number.isSafeInteger(horodatage) || horodatage < 0) throw new Error("L'horodatage d'un fichier est un entier positif.")
  return `${dossierId}/${sousDossier === null ? "" : `${sousDossier}/`}${horodatage}-${aleatoire}.${extension}`
}
// ── FIN COPIE cleDuFichier ───────────────────────────────────────────────────────────────────────────────────────────

export { cleDuFichierDepose, extensionDuTypeDeLaPiece, identifiantAleatoireDuFichier }
