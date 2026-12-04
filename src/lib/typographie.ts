// La typographie française d'un texte VISIBLE, sans caractère invisible semé dans les sources : un guillemet ouvrant « ou
// fermant » ne reste jamais seul en fin ou en début de ligne, ni un « : », « ? », « ! », « ; » ou « % » orphelin en début de
// ligne. Pure ; à passer sur un mot COMPOSÉ pour l'écran, jamais sur un texte qu'un export, un e-mail, un fichier ou un
// message confronté au texte d'une fonction SQL reproduit mot pour mot.

const INSECABLE = ' '
const INSECABLE_FINE = ' '

/** Remet des espaces insécables : après « et avant », fine insécable avant « ; ? ! », insécable avant « : » et « % ». */
export function typo(texte: string): string {
  return texte
    .replace(/« +/g, `«${INSECABLE}`)
    .replace(/ +»/g, `${INSECABLE}»`)
    .replace(/ +([;?!])/g, `${INSECABLE_FINE}$1`)
    .replace(/ +([:%])/g, `${INSECABLE}$1`)
}

/** Comme `typo`, mais laisse passer l'absence de texte (un détail facultatif). */
export function typoOuRien(texte: string | null | undefined): string | undefined {
  return texte == null ? undefined : typo(texte)
}
