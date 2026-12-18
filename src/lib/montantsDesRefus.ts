import { formatMoney } from './format'

// LES MONTANTS D'UN REFUS DE LA BASE, AU FORMAT DE L'APPLICATION (relevé au banc de l'espace du praticien, 18/12/2026). La base
// écrit ses montants par `replace(to_char(x, 'FM999999999990.00'), '.', ',')` suivi de « € » (`texte_caisse_negative` et ses
// voisines) : « 5000,00 € », « −4748,50 € », sans séparateur de milliers ni espaces insécables, quand tout le reste de l'écran
// dit « 5 000,00 € » (`formatMoney`). Le module qui redit ces refus avant le clic (`lib/caisse.ts`, `texteCaisseNegative`) écrit
// les MÊMES mots que la base, à l'octet — ses tests le confrontent au texte exporté —, et ne change donc pas : c'est ici, au
// moment où un refus (de la base ou du module) devient un message d'écran, que ses montants prennent le format de l'application.
//
// RECONNU À SA FORME, RIEN D'AUTRE : un entier de douze chiffres au plus sans zéro de tête (`FM999999999990`), une virgule, deux
// décimales, une espace ordinaire et « € » ; le signe moins (typographique « − », ou « - ») qui le précède immédiatement est
// gardé tel quel. Un nombre collé à un chiffre, une virgule ou un point avant lui n'est pas un montant de la base. Tout autre
// texte reste à l'octet ; un texte déjà au format de l'application (l'insécable avant « € ») ne se reconnaît plus : la
// réécriture est idempotente.
const MONTANT_DE_LA_BASE = /(?<![\d.,])([−-]?)(0|[1-9]\d{0,11}),(\d{2}) €/g

/** Le texte, chaque montant en euros écrit à la manière de la base (« 5000,00 € ») remis au format de l'application. */
export function montantsAuFormatDeLApplication(texte: string): string {
  return texte.replace(MONTANT_DE_LA_BASE, (_tout, signe: string, entier: string, decimales: string) =>
    `${signe}${formatMoney(Number(`${entier}.${decimales}`))}`)
}

/** La même, pour un refus qui peut manquer : rien reste rien. */
export function montantsOuRien(texte: string | null): string | null {
  return texte === null ? null : montantsAuFormatDeLApplication(texte)
}
