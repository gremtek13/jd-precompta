// LE TÉLÉCHARGEMENT D'UN FICHIER TIRÉ PAR L'APPLICATION, écrit une fois (12/12/2026, relecture de l'onglet Écritures). Neuf
// copies d'un même geste vivaient dans les écrans et les modules — le FEC, la sauvegarde, l'export vers un
// logiciel, le paquet d'archive, la 2035 et la 2035-SD, la lettre de mission, la copie des fichiers —, et la plupart révoquaient
// l'adresse locale juste après `a.click()`. Le clic ne fait que DEMANDER le téléchargement : Safari sur iPhone, où le cabinet suit
// l'application, lit l'adresse après coup, et une adresse déjà révoquée y annule le fichier sans rien dire.
//
// Le geste, ici seul (gardé par `telechargementsDifferes.test.ts`, qui interdit `revokeObjectURL` ailleurs, hors des aperçus
// nommés) : le lien entre dans le document (certains navigateurs ne suivent pas un lien détaché), est cliqué, en ressort, et
// l'adresse ne se libère qu'après `DELAI_AVANT_LIBERATION_MS`, que le clic ait réussi ou levé. Une erreur reste à l'appelant,
// qui la dit.

/** Le délai avant de libérer l'adresse locale d'un téléchargement : une minute, le temps que le navigateur prenne le fichier. */
export const DELAI_AVANT_LIBERATION_MS = 60_000

/** Télécharge un Blob sous le nom donné ; l'adresse locale se libère une minute plus tard. */
export function telechargerLeBlob(nomFichier: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  try {
    const lien = document.createElement('a')
    lien.href = url
    lien.download = nomFichier
    document.body.appendChild(lien)
    try {
      lien.click()
    } finally {
      document.body.removeChild(lien)
    }
  } finally {
    const minuteur: unknown = setTimeout(() => URL.revokeObjectURL(url), DELAI_AVANT_LIBERATION_MS)
    // Sous Node (les tests), un minuteur d'une minute ne doit pas retenir le processus ; un navigateur rend un nombre.
    if (typeof minuteur === 'object' && minuteur !== null && 'unref' in minuteur && typeof minuteur.unref === 'function') minuteur.unref()
  }
}

/** Un texte, en UTF-8 (le FEC, un CSV déjà muni de son BOM). */
export function telechargerLeTexte(nomFichier: string, contenu: string): void {
  telechargerLeBlob(nomFichier, new Blob([contenu], { type: 'text/plain;charset=utf-8' }))
}

/** Des octets, sous le type donné (un ZIP, un PDF). */
export function telechargerLesOctets(nomFichier: string, octets: Uint8Array, type: string): void {
  telechargerLeBlob(nomFichier, new Blob([octets as Uint8Array<ArrayBuffer>], { type }))
}

/** Suit une adresse distante (une URL signée du stockage, qui répond en pièce jointe) par un lien cliqué dans le document courant : jamais `window.open`. Rien à libérer. */
export function suivreUneAdresseEnTelechargement(adresse: string, nomFichier: string): void {
  const lien = document.createElement('a')
  lien.href = adresse
  lien.download = nomFichier
  document.body.appendChild(lien)
  try {
    lien.click()
  } finally {
    document.body.removeChild(lien)
  }
}
