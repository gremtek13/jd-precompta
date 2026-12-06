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
// BNC-021 (comparaison n° 1), RELU LE 06/12/2026 : BOI-BNC-BASE-10-20-20170405 (bofip.impots.gouv.fr, version en vigueur depuis
// le 05/04/2017), § 80 : « Une immobilisation, amortissable ou non, doit être considérée comme affectée par nature à l'exercice
// d'une profession lorsqu'elle ne peut être utilisée que dans le cadre d'une activité professionnelle et, en aucun cas, pour un
// autre usage. » ; § 100 : « Ces éléments doivent être obligatoirement inscrits sur le registre des immobilisations et des
// amortissements. Mais, même en l'absence d'inscription, ils sont considérés comme faisant partie du patrimoine professionnel. »
// La phrase de la notice est complétée plutôt que doublée : ce que « affecté par nature » veut dire, et le patrimoine
// professionnel tenu même sans inscription.
//
// CE QUE LE MODULE FAIT : une phrase CONSTANTE sous la présentation des candidates. Aucune lecture, aucun calcul, rien de refusé.

/** La phrase de la carte « Candidates à l'immobilisation ». */
export const PHRASE_DE_L_INSCRIPTION_AU_REGISTRE =
  'Un bien affecté par nature à la profession, qui ne peut servir qu’à elle, s’inscrit obligatoirement au registre et fait '
  + 'partie du patrimoine professionnel même s’il n’y est pas inscrit (BOI-BNC-BASE-10-20, § 80 et 100) ; un bien seulement utilisé pour la '
  + 'profession peut l’être ; un bien qui n’y sert pas ne fait jamais partie du patrimoine professionnel. L’inscription emporte '
  + 'la déduction des charges de la propriété (amortissements, intérêts d’emprunt) et l’imposition corrélative des plus-values '
  + 'professionnelles (notice 2035, B).'
