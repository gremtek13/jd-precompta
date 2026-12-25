import { formatMoney } from '../lib/format'
import { REFUS_SANS_NOM_DE_FICHIER_EN_BASE } from '../lib/pieceSansNomDeFichier'

// LA PIÈCE DANS LES MOTS DE G3, DE G4 ET DES GARDES DE L'ORIGINAL D'UNE FACTURE REPRISE, TELLE QU'UN ÉCRAN LA MONTRE (PATIENTSQL-Q2,
// la préparée n° 141 `refus_sans_nom_de_fichier`). Hier, son fichier entre guillemets ; sous la n° 141, le drapeau
// `REFUS_SANS_NOM_DE_FICHIER_EN_BASE` levé, sa date et son montant TTC, ce montant au format de l'application, comme
// `montantsAuFormatDeLApplication` le remet à l'écran (la base l'écrit « 600,00 € »). Les tests d'écran s'y fient pour
// suivre le drapeau dans ses deux états ; les mots eux-mêmes, et leur forme dans la base, se jugent dans
// refusSansNomDeFichier.test.ts, contre la préparée et son essai. À remplir dans un modèle « sans nom de fichier » (« % »
// nu) : hier, ce modèle rempli des guillemets et du fichier est le modèle d'hier rempli du fichier, à l'octet.

/** `jour` au format JJ/MM/AAAA, ou nul (« sans date ») ; `ttc` positif ou négatif, nul ou zéro taisant le montant. */
export function laPieceALEcran(fichier: string, jour: string | null, ttc: number | null): string {
  if (!REFUS_SANS_NOM_DE_FICHIER_EN_BASE) return `« ${fichier} »`
  const quand = jour === null ? 'sans date' : `du ${jour}`
  if (ttc === null || ttc === 0) return quand
  return `${quand} (${ttc < 0 ? '−' : ''}${formatMoney(Math.abs(ttc))})`
}
