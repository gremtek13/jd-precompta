// LA LECTURE D'UN PDF DANS LE NAVIGATEUR, SOUS UN DÉLAI (R1-pdfjs, 01/01/2027). pdf.js (6.2.108) ne rend jamais la main sur un PDF
// hostile — le tableau /W d'une police composite aux plages géantes, le fichier qui gelait `receive-email` (corrigé dans
// lib/texteDUnPdf.ts, texteDUnPdfHostile.test.ts) — : son ouvrier tourne sans fin, et l'import d'un relevé PDF ou le dépôt d'un
// PDF l'attendaient sans borne. Détruire la tâche de chargement ne suffit pas : `destroy()` attend la réponse de l'ouvrier à
// son message « Terminate », qu'un ouvrier occupé ne lit jamais. La lecture se fait donc sur un ouvrier à elle, que l'on arrête
// (`PDFWorker.destroy()`, qui termine le Web Worker) quand le délai passe.

/** Le délai d'une lecture : large devant un relevé ou un bordereau de quelques dizaines de pages, même sur un téléphone lent. */
export const DELAI_DE_LECTURE_D_UN_PDF_MS = 60_000

export type IssueSousLeDelai<T> = { etat: 'fini'; valeur: T } | { etat: 'delai' }

/**
 * La promesse, ou le délai passé. Rejette comme elle tant que le délai ne l'a pas devancée ; après, son issue — rendue ou
 * levée — est ignorée (la lecture abandonnée ne lève pas dans le vide). Le minuteur s'arrête avec elle.
 */
export function sousLeDelai<T>(promesse: Promise<T>, ms: number): Promise<IssueSousLeDelai<T>> {
  return new Promise((resoudre, rejeter) => {
    let fini = false
    const minuteur = setTimeout(() => {
      if (fini) return
      fini = true
      resoudre({ etat: 'delai' })
    }, ms)
    promesse.then(
      (valeur) => {
        if (fini) return
        fini = true
        clearTimeout(minuteur)
        resoudre({ etat: 'fini', valeur })
      },
      (erreur: unknown) => {
        if (fini) return
        fini = true
        clearTimeout(minuteur)
        rejeter(erreur)
      },
    )
  })
}
