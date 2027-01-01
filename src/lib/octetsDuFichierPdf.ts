// LA LECTURE DES OCTETS D'UN PDF CHOISI, SOUS UNE SEULE GARDE (jourc-24#1, relecture adverse du 01/01/2027). Un fichier que le
// navigateur ne lit plus entre le choix et la lecture (un fichier iCloud ou Fichiers sur iPhone, une clé retirée) fait rejeter
// `arrayBuffer()` d'une exception au message anglais (« NotReadableError »), que `messageErreur` rend tel quel. lib/pdfText.ts la
// disait déjà en français, mais l'onglet Banque lisait le fichier d'abord pour son empreinte, hors de cette garde : la phrase n'était
// jamais atteinte. Les deux lectures passent ici. Module sans pdf.js : l'onglet l'importe sans charger pdf.js, et ses tests aussi.
export const FICHIER_PDF_NON_LU = 'Le fichier n’a pas pu être lu : choisissez-le de nouveau.'

/** Les octets du fichier ; un refus de lecture du navigateur se lève en `FICHIER_PDF_NON_LU`. */
export async function octetsDuFichierPdf(fichier: Blob): Promise<ArrayBuffer> {
  try {
    return await fichier.arrayBuffer()
  } catch {
    throw new Error(FICHIER_PDF_NON_LU)
  }
}
