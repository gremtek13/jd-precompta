// LES CONDITIONS DE DÉDUCTION D'UN CONTRAT DE GROUPE DE FRAIS DE SANTÉ ET D'UN PLAN D'ÉPARGNE RETRAITE (référentiel des règles,
// NOT-103 et NOT-104 ; docs/referentiel/comparaison-8-bnc-complement.txt). L'onglet Cotisations disait déjà où se classe un contrat
// facultatif (une catégorie au poste « Cotisations facultatives Madelin », case BZ, ou « Plan d'épargne retraite », case BU) ; rien
// ne disait que la prime d'une complémentaire santé ne se déduit que d'un contrat responsable, ni que la part d'un versement à un
// plan d'épargne retraite qui finance sa garantie complémentaire ne se déduit pas. Un praticien de santé souscrit volontiers les
// deux : la catégorie le range en BK sans rien savoir du contrat.
//
// SOURCES, RELUES LE 06/12/2026 :
//   - notice 2035-NOT-SD 2026 (cerfa n° 50532#28, impots.gouv.fr, formulaires/2035-sd/2026/2035-sd_5385.pdf, sha256 356e1e8d…),
//     renvoi (13) : les cotisations ou primes des contrats d'assurance de groupe « pour le remboursement ou l'indemnisation de frais
//     occasionnés par une maladie, une maternité ou un accident » se déduisent « à la condition que les contrats concernés ne
//     couvrent pas la participation forfaitaire d'un euro mise à la charge des assurés sociaux et qu'ils respectent les conditions de
//     l'article L 871-1 du Code de la sécurité sociale » ; de même les versements à un plan d'épargne retraite des articles L. 224-13
//     et L. 224-28 du code monétaire et financier, « à l'exception de la part de ces versements correspondant à la garantie
//     complémentaire prévue au 6° de l'article L. 142-3 du code des assurances » ;
//   - CGI, art. 154 bis, I (Légifrance, LEGIARTI000047288764, en vigueur depuis le 11/03/2023) : les mêmes conditions (« que ces
//     garanties respectent les conditions mentionnées à l'article L. 871-1 » ; l'exception de la garantie complémentaire), et
//     « sauf application de l'option prévue au deuxième alinéa de l'article L. 224-20 du code monétaire et financier » (le titulaire
//     qui renonce à la déduction de ses versements).
//
// CE QUE LE MODULE FAIT : une phrase CONSTANTE sous la précédente, dans la carte « Ajouter une échéance » de l'onglet Cotisations.
// Aucune lecture : l'application ne lit pas les contrats, elle ne calcule, ne réintègre ni ne refuse rien ; le classement reste le
// geste du cabinet.

/** La phrase de l'onglet Cotisations, sous celle des contrats facultatifs. */
export const PHRASE_DES_CONDITIONS_DES_CONTRATS_FACULTATIFS =
  'La prime d’un contrat de groupe de frais de santé (maladie, maternité, accident) ne se déduit que si le contrat ne couvre pas '
  + 'la participation forfaitaire d’un euro et respecte l’article L. 871-1 du code de la sécurité sociale (contrat responsable). '
  + 'Un versement à un plan d’épargne retraite (code monétaire et financier, art. L. 224-13 et L. 224-28) se déduit, sauf la part '
  + 'qui finance la garantie complémentaire du 6° de l’article L. 142-3 du code des assurances, et sauf si le titulaire a renoncé à '
  + 'sa déduction (art. L. 224-20) (notice 2035, renvoi 13 ; CGI, art. 154 bis, I). L’application ne lit pas les contrats et ne '
  + 'vérifie pas ces conditions dans les catégories.'
