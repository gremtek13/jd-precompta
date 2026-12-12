// L'ACCORD D'UN MOT AVEC UN NOMBRE, écrit une fois (04/12/2026). Avant, chaque module portait sa copie d'une fonction de
// pluriel, et les écrans écrivaient « 3 pièce(s) à valider » : devant un cabinet, cela fait brouillon.
//
// LA RÈGLE DU FRANÇAIS : zéro et un se disent au singulier (« 0 pièce », « 1 pièce »), et un nombre décimal aussi tant qu'il
// reste sous deux (« 1,5 kilomètre ») ; le pluriel commence à deux. Le signe ne compte pas : un écart de −3 se dit au
// pluriel comme un écart de 3.
//
// LE NOMBRE s'écrit comme les écrans l'écrivaient déjà (`${n}`), sauf à partir de mille : ses milliers se séparent par
// l'espace fine insécable de `formatMoney` (U+202F, celle d'`Intl.NumberFormat('fr-FR')`), pour que « 5 000 lignes » se lise
// comme « 5 000,00 € » et ne se coupe jamais en fin de ligne (relecture de l'onglet Écritures, 12/12/2026 : « 5000 lignes »).
// La partie décimale reste telle quelle. CE NOMBRE EST POUR L'ÉCRAN : U+202F n'est pas dans WinAnsi, et un PDF de pdf-lib à
// police standard lève dessus (« Intl.NumberFormat('fr-FR') casse pdf-lib ») — un texte imprimé dans un PDF, ou écrit dans un
// fichier, écrit son nombre lui-même et passe par `forme` ou `formeDuGroupe`. Un écran qui formate son nombre autrement aussi.
//
// UN GROUPE ACCORDÉ ENTIER se décrit par un gabarit : chaque partie qui varie s'écrit entre crochets, `[singulier|pluriel]`,
// ou `[s]` (`[x]`…) quand le pluriel ne fait qu'ajouter une terminaison — « pièce[s] validée[s] qui ne [suit|suivent] plus ».
// Des crochets, pas des accolades : des tests lisent un point de la Vue d'ensemble comme texte, jusqu'à son accolade
// fermante. Un crochet qui n'ouvre pas une partie bien formée passe tel quel, sans lever : un libellé peut citer un nom saisi
// (un compte, une catégorie), et un crochet dans ce nom ne doit pas faire tomber la Vue d'ensemble. Les gabarits du code,
// eux, sont gardés par les tests de leurs modules, qui lisent le texte accordé.

/** Le singulier se garde pour zéro, un et tout nombre sous deux. */
export function estAuPluriel(n: number): boolean {
  return Math.abs(n) >= 2
}

/** Le mot seul, accordé : `forme(3, 'pièce')` → « pièces » ; `forme(2, 'journal', 'journaux')` → « journaux ». */
export function forme(n: number, singulier: string, pluriel = `${singulier}s`): string {
  return estAuPluriel(n) ? pluriel : singulier
}

/** L'espace qui sépare les milliers : l'espace fine insécable de `formatMoney`. */
export const ESPACE_DES_MILLIERS = '\u202f'

/** Le nombre tel qu'`accorder` l'écrit : `${n}`, ses milliers séparés à partir de mille (« 5 000 », « 1 234.5 »). */
export function nombreEcrit(n: number): string {
  return `${n}`.replace(/^(-?)(\d{4,})/, (_, signe: string, entier: string) =>
    signe + entier.replace(/\B(?=(\d{3})+(?!\d))/g, ESPACE_DES_MILLIERS))
}

/** Le nombre et le mot accordé : `accorder(1, 'pièce')` → « 1 pièce » ; `accorder(3, 'pièce')` → « 3 pièces ». */
export function accorder(n: number, singulier: string, pluriel = `${singulier}s`): string {
  return `${nombreEcrit(n)} ${forme(n, singulier, pluriel)}`
}

// Une partie variable : `[a|b]` (a au singulier, b au pluriel) ou `[b]` (rien au singulier, b au pluriel). Ni crochet ni
// barre dans une partie : le gabarit reste lisible, et un crochet de trop se voit.
const PARTIE = /\[([^[\]|]*)(?:\|([^[\]|]*))?\]/g

/** Le groupe accordé, sans le nombre : `formeDuGroupe(1, 'pièce[s] validée[s]')` → « pièce validée ». */
export function formeDuGroupe(n: number, gabarit: string): string {
  const pluriel = estAuPluriel(n)
  return gabarit.replace(PARTIE, (_, a: string, b: string | undefined) =>
    b === undefined ? (pluriel ? a : '') : (pluriel ? b : a))
}

/** Le nombre et le groupe accordé entier : `accorderLeGroupe(3, 'pièce[s] validée[s]')` → « 3 pièces validées ». */
export function accorderLeGroupe(n: number, gabarit: string): string {
  return `${nombreEcrit(n)} ${formeDuGroupe(n, gabarit)}`
}

/**
 * Une liste de noms dite en entier jusqu'à `auPlus`, puis « et N autre[s] » : `enumererAuPlus(['a', 'b'], 3)` → « a et b » ;
 * `enumererAuPlus(['a', 'b', 'c', 'd', 'e'], 3)` → « a, b, c et 2 autres ». Une liste vide rend une chaîne vide.
 */
export function enumererAuPlus(noms: readonly string[], auPlus: number): string {
  const dits = noms.slice(0, Math.max(1, auPlus))
  const reste = noms.length - dits.length
  if (reste > 0) return `${dits.join(', ')} et ${accorder(reste, 'autre')}`
  if (dits.length <= 1) return dits.join('')
  return `${dits.slice(0, -1).join(', ')} et ${dits[dits.length - 1]}`
}
