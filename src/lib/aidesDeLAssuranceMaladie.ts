// UNE AIDE DE L'ASSURANCE MALADIE EST UNE RECETTE (référentiel des règles, SAN-037, SAN-039 et BNC-036 ;
// docs/referentiel/comparaison-8-bnc-complement.txt et comparaison-1-bnc.txt). L'aide à la télétransmission, le forfait structure,
// la rémunération sur objectifs de santé publique et les autres aides conventionnelles arrivent au relevé comme un virement de
// l'assurance maladie, mais AUCUNE n'est un paiement importé : l'export CSV des paiements ne porte que les parts obligatoire et
// complémentaire (lib/paiementsAssuranceMaladie.ts). Leur crédit reste donc libre, et le contrôle 1 de
// lib/controlesAssuranceMaladie.ts le nomme « qu'aucun paiement importé ne justifie », ou « hors des périodes importées » en
// invitant à importer des paiements qui n'existent pas. Rien ne disait que ce crédit-là se classe en recette.
//
// SOURCES, RELUES LE 06/12/2026 :
//   - BOI-BNC-BASE-20-20 (bofip.impots.gouv.fr, « BNC - Base d'imposition - Recettes - Nature des recettes », publié le
//     19/08/2026), § 410 à 420 : l'aide forfaitaire versée aux professionnels de santé qui télétransmettent « constitue, pour le
//     praticien libéral, une recette imposable » ; § 510 : « l'aide à la télé-transmission constitue pour le praticien libéral une
//     recette professionnelle imposable » ; § 110 : les subventions reçues sont des recettes « au titre de l'année de leur
//     encaissement » ;
//   - CGI, art. 93, 1 (legifrance.gouv.fr) : le bénéfice est l'excédent des recettes TOTALES sur les dépenses de la profession. Le
//     forfait structure et la rémunération sur objectifs, versés au praticien en raison de son exercice conventionné, sont de ces
//     recettes ; le BOFiP ne les nomme pas un à un (la phrase ne cite donc pour eux que l'article).
//
// CE QUE LE MODULE FAIT : une phrase CONSTANTE, ajoutée au détail des deux points du contrôle 1, qui ne s'affichent que sous la
// règle de la section de l'assurance maladie (lib/sectionAssuranceMaladie.ts : un dossier de santé, ou un import déjà en base) et
// seulement quand un crédit y est nommé. Aucune lecture de plus, aucun organisme deviné d'un libellé (la reconnaissance du crédit
// reste celle du rapprochement, jamais recopiée dans un mot), rien de classé ni de refusé : un constat, le classement reste le
// geste du cabinet.

/** La phrase des aides, sous le détail d'un crédit de l'assurance maladie qu'aucun paiement importé ne justifie. */
export const PHRASE_DES_AIDES_DE_L_ASSURANCE_MALADIE =
  'Une aide de l’assurance maladie (aide à la télétransmission, forfait structure, rémunération sur objectifs, autre aide '
  + 'conventionnelle) n’est jamais un paiement importé : son crédit reste ici, et c’est une recette de l’année de son encaissement '
  + '(BOI-BNC-BASE-20-20, § 420 et § 510 ; CGI, art. 93, 1).'
