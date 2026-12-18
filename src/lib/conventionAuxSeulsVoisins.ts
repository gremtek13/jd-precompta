// LA CONVENTION DU SOLDE D'UN RELEVÉ, LUE AU CHAÎNAGE DE SES SEULS VOISINS (REL-BQ1-Q9, posée au cabinet le 18/12/2026 ; la
// préparée n° 56 `convention_du_solde_aux_seuls_voisins`, supabase/preparees/ ; docs/conceptions/70-releve-rapproche-sans-
// contrepartie-et-couverture-relue.md, § 6). Un module à part, et rien d'autre que son drapeau : lib/couvertureRelue.ts le lit
// en dedans de `conventionsDesSoldes`, et un test ne joue ses deux états qu'en remplaçant CE module (`vi.mock` et un accesseur).
//
// LE DÉFAUT. Sans convention gardée, et sans voisin qui la dise (ni son précédent, ni ses suivants), la convention d'un relevé
// était celle que TOUS les chaînages de son compte disent ensemble. Un relevé importé n'importe où sur le compte, des mois plus
// tard, y ajoute la sienne : un seul chaînage contraire, et des relevés d'avant que rien n'a touché perdent leur convention (ils
// ne couvrent plus rien dans « Mon année », l'alerte du chiffre d'affaires se tait, la base ne les relit plus) ; un premier
// chaînage, et d'autres en reçoivent une (un relevé dont le premier jour porte une opération se dit alors « ne tient plus », et
// `couverture_du_releve` retire son mois : le praticien se le voit réclamer de nouveau).
//
// LEVÉ (la n° 56 rangée dans l'export, dans le même commit) : le chaînage du compte ne date plus rien — la convention gardée,
// sinon celle du chaînage avec son précédent, sinon celle que ses suivants disent ensemble, sinon aucune. Un import ne change
// plus que la convention de ses voisins. BAISSÉ (aujourd'hui) : la règle de la n° 55, à l'octet.

/** REL-BQ1-Q9 : se lève avec la préparée n° 56 rangée dans l'export. Baissé, le chaînage de tout le compte date encore un relevé
 *  que ses voisins ne datent pas (la règle de la n° 55, en production). */
export const CONVENTION_AUX_SEULS_VOISINS_PREVUE: boolean = false
