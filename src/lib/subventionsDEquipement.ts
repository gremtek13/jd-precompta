import type { ModeComptableDeLEcriture } from './ecritureLibre'
import { formatMoney } from './format'

// LA SUBVENTION D'ÉQUIPEMENT ET L'AIDE À L'INFORMATISATION D'UN PROFESSIONNEL DE SANTÉ (référentiel des règles, NOT-076 de la
// comparaison n° 8, BNC-034 et BNC-035 de la comparaison n° 1 ; docs/referentiel/). Une subvention d'équipement publique entre
// comme toute recette, à son encaissement ; rien ne disait qu'elle peut, sur demande du praticien au dépôt de la 2035, s'étaler
// au rythme de l'article 42 septies du CGI, ni que l'aide à l'informatisation d'un professionnel de santé n'y est admise que
// dans une limite. L'application ne relie pas une recette au bien qu'elle finance et ne calcule pas l'étalement : elle le DIT,
// là où le cabinet inscrit un achat au registre (carte « Candidates à l'immobilisation »).
//
// SOURCES, RELUES LE 07/12/2026 :
//   - BOI-BNC-BASE-20-20-20260819 (bofip.impots.gouv.fr, 4650-PGP, « BNC - Base d'imposition - Recettes - Nature des recettes »,
//     version en vigueur du 19/08/2026 à aujourd'hui) : § 110, « les subventions reçues constituent des recettes professionnelles
//     imposables au titre de l'année de leur encaissement » ; § 120, l'article 42 septies vise « les subventions d'équipement
//     accordées par l'Union européenne ou les organismes créés par ses institutions, l'État, les collectivités publiques ou tout
//     organisme public à raison de la création ou de l'acquisition de biens d'équipement immobilisés » ; § 130, le 8 de
//     l'article 93 étend aux BNC sous la déclaration contrôlée « la possibilité de demander l'application du régime d'imposition
//     échelonnée » ; § 210, « Le choix pour l'application du régime d'étalement doit faire l'objet d'une demande transmise au
//     service des impôts dont dépend le contribuable, au moment du dépôt de la déclaration de résultats de l'année du versement
//     de la somme » ; § 430, l'aide à l'informatisation « affecté[e] par le praticien à l'acquisition de matériel informatique
//     inscrit à l'actif professionnel » peut en bénéficier « dans la limite de 1 070 € […] sous réserve que l'attribution de
//     l'aide soit antérieure à l'acquisition de l'équipement » ; § 440, « Le montant de l'aide qui excède 1 070 € constitue une
//     recette imposable dans les conditions de droit commun des BNC » ;
//   - notice 2035-NOT-SD 2026 (cerfa n° 50532#28, impots.gouv.fr, formulaires/2035-sd/2026/2035-sd_5385.pdf, sha256 356e1e8d…,
//     téléchargée de nouveau ce jour, même empreinte), renvoi (5) : « sur demande expresse des contribuables, les subventions
//     d'équipement […] ne sont pas comprises dans le résultat de l'exercice en cours à la date de leur versement mais sont
//     rapportées aux résultats ultérieurs aux conditions décrites au 1 de l'article 42 septies du Code général des impôts ».
//
// CE QUE LE MODULE FAIT : une phrase, à un dossier en trésorerie seulement (en engagement, l'année est celle de l'attribution,
// § 200, et un dossier en engagement peut tenir un BIC). Aucune lecture, aucun calcul, rien de refusé.

/** La phrase de la carte « Candidates à l'immobilisation », sous celle de l'inscription ; nulle hors de la trésorerie. */
export function phraseDesSubventionsDEquipement(mode: ModeComptableDeLEcriture): string | undefined {
  if (mode !== 'tresorerie') return undefined
  const limite = formatMoney(1070)
  return 'Une subvention d’équipement accordée par l’Union européenne, l’État, une collectivité ou un organisme public pour créer '
    + 'ou acquérir un bien immobilisé est une recette de l’année de son encaissement ; sur demande transmise au service des impôts '
    + 'au dépôt de la déclaration de l’année du versement, elle est rapportée aux résultats ultérieurs dans les conditions de '
    + 'l’article 42 septies du CGI (CGI, art. 93, 8 ; BOI-BNC-BASE-20-20, § 110 à 210 ; notice 2035, renvoi 5). L’aide à '
    + 'l’informatisation d’un professionnel de santé n’en bénéficie que pour la part affectée à un matériel informatique inscrit '
    + `au registre, dans la limite de ${limite}, quand son attribution précède l’achat ; le surplus est une recette de droit `
    + 'commun (§ 430 et 440). L’application ne calcule pas cet étalement.'
}
