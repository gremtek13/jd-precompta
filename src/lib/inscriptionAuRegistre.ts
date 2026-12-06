// L'INSCRIPTION D'UN BIEN AU REGISTRE DES IMMOBILISATIONS ET CE QU'ELLE EMPORTE (référentiel des règles, NOT-032 et NOT-033 ;
// docs/referentiel/comparaison-8-bnc-complement.txt). La carte « Candidates à l'immobilisation » de l'onglet Immobilisations
// laisse au cabinet le choix d'inscrire un achat au registre ; rien n'y disait quels biens doivent, peuvent ou ne peuvent jamais
// l'être, ni que l'inscription fait entrer le bien dans le patrimoine professionnel — ses charges de propriété se déduisent, sa
// plus-value se taxe en plus-value professionnelle. Un praticien de santé y inscrit son matériel, parfois son véhicule ou ses
// locaux : le choix reste le jugement du cabinet, l'application le DIT.
//
// SOURCE, RELUE LE 06/12/2026 : notice 2035-NOT-SD 2026 (cerfa n° 50532#28, impots.gouv.fr,
// formulaires/2035-sd/2026/2035-sd_5385.pdf, sha256 356e1e8d…), « B/ Tableau des immobilisations et des amortissements
// (page 3) » : « les éléments affectés par nature à l'exercice de la profession doivent obligatoirement être inscrits sur le
// registre des immobilisations et des amortissements ; les éléments non affectés par nature à l'exercice de la profession, mais
// utilisés dans le cadre de la profession, peuvent faire l'objet d'une inscription ; les éléments non utilisés pour l'exercice de
// la profession, ne peuvent jamais faire partie du patrimoine professionnel. […] L'inscription d'un bien à l'actif professionnel
// emporte déduction des charges de la propriété correspondantes (amortissements, intérêts d'emprunts…) et l'imposition
// corrélative des plus-values professionnelles. »
//
// CE QUE LE MODULE FAIT : une phrase CONSTANTE sous la présentation des candidates. Aucune lecture, aucun calcul, rien de refusé.

/** La phrase de la carte « Candidates à l'immobilisation ». */
export const PHRASE_DE_L_INSCRIPTION_AU_REGISTRE =
  'Un bien affecté par nature à la profession s’inscrit obligatoirement au registre ; un bien seulement utilisé pour la '
  + 'profession peut l’être ; un bien qui n’y sert pas ne fait jamais partie du patrimoine professionnel. L’inscription emporte '
  + 'la déduction des charges de la propriété (amortissements, intérêts d’emprunt) et l’imposition corrélative des plus-values '
  + 'professionnelles (notice 2035, B).'
