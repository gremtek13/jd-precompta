// L'ARRONDI FISCAL À L'EURO, une seule règle pour les formulaires (la 2035, ses annexes, la liasse 2033).
//
// LES SOURCES, lues le 14/12/2026 :
//   [B] BOI-IR-LIQ-20-20-40-20180704, § 50 (bofip.impots.gouv.fr), qui renvoie au 1 de l'article 1657 du CGI : « Le
//       calcul de la base d'imposition et de l'impôt se fait à l'euro le plus proche » ; « les fractions d'euro
//       inférieures à 0,50 € sont négligées » ; « les fractions de 0,50 € égales ou supérieures à 0,50 € sont comptés
//       pour 1 € ». L'article 1657 lui-même n'a pas pu être relu sur Légifrance (refus du serveur) : il est cité par le
//       BOFiP, pas recopié de mémoire ;
//   [N] la notice 2033-NOT-SD 2026 (n° 50448#28), § « Les arrondis fiscaux » : « la fraction d'euro égale à 0,50 est
//       comptée pour 1 » (lib/compteDeResultat2033.ts, qui la cite avec son empreinte).
//
// La notice 2035-NOT-SD 2026 ne dit aucune règle d'arrondi (2035-ARRONDI-Q1) ; le cabinet a choisi d'y appliquer celle-ci
// (2035-ARRONDI-Q2 (A), 14/12/2026).
//
// UN MONTANT NÉGATIF S'ARRONDIT COMME SA VALEUR ABSOLUE, puis reprend son signe : −12,50 € compte pour −13 €, comme
// +12,50 € pour +13 €. `Math.round` seul arrondirait −12,50 vers zéro (−12) : la fraction de 0,50 n'y « compte pour 1 »
// que d'un côté. Un résultat nul n'a pas de signe (jamais −0, qu'un `Object.is` ou un affichage distinguerait).

/** L'arrondi fiscal d'un montant en euros à l'euro le plus proche, 0,50 € compté pour 1 [B, N], un négatif comme sa valeur absolue. */
export function arrondiFiscalALEuro(euros: number): number {
  const entier = Math.round(Math.abs(euros))
  return euros < 0 && entier !== 0 ? -entier : entier
}

/** La même règle sur un montant en centimes entiers ; le résultat est en euros. */
export function arrondiFiscalDesCentimes(centimes: number): number {
  if (!Number.isInteger(centimes)) throw new Error(`Montant hors centimes entiers : ${centimes}`)
  // Un nombre entier de centimes divisé par 100 tombe sur le flottant le plus proche de k/100 : une fraction de 0,50 y est
  // exacte, une de 0,49 reste en dessous, et l'arrondi rend celui de `Math.floor((|k| + 50) / 100)`.
  return arrondiFiscalALEuro(centimes / 100)
}
