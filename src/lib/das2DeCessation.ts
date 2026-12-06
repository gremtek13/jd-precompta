// LE DÉLAI DE LA DAS2 EN CAS DE CESSATION OU DE DÉCÈS (référentiel des règles, GRP-053 ; docs/referentiel/comparaison-8-bnc-complement.txt).
// L'état préparatoire de l'onglet Clôture (lib/etatDas2.ts) dit le délai ordinaire : en janvier, au plus tard avec la déclaration de
// résultats. Un praticien qui cesse son activité, ou dont la succession reprend les papiers, a un autre délai, et les rétrocessions
// versées à un remplaçant l'année de l'événement sont souvent les dernières sommes à déclarer. L'application ne tient pas la cessation
// (comparaison n° 8, CES-…) : elle ne peut ni dater ni retenir ce délai, elle le DIT.
//
// SOURCE, RELUE LE 06/12/2026 : BOI-BIC-DECLA-30-70-20-20250212 (bofip.impots.gouv.fr, 8661-PGP, en vigueur du 12/02/2025 à ce
// jour), § 410 : « Aux termes de l'article 89 du CGI, dans le cas de cession ou de cessation, en totalité ou en partie, […] la
// déclaration doit être produite, en ce qui concerne les sommes payées pendant l'année de la cession ou de la cessation, dans un délai
// de soixante jours, déterminé comme indiqué à l'article 201 du CGI et à l'article 202 du CGI. Il en est de même de la déclaration des
// rémunérations versées au cours de l'année précédente » ; puis « En cas de décès de la partie versante, la déclaration des sommes
// payées par le défunt doit être souscrite par les héritiers dans les six mois du décès, sans que ce délai puisse s'étendre au-delà du
// 31 janvier de l'année suivante ».
//
// CE QUE LE MODULE FAIT : une phrase CONSTANTE sous celle du seuil et du délai, dans l'état calculé. Aucune lecture, aucun calcul.

/** La phrase de l'état préparatoire de la DAS2, sous celle du millésime. */
export const PHRASE_DE_LA_DAS2_DE_CESSATION =
  'En cas de cession ou de cessation de l’activité, la déclaration des sommes versées pendant l’année de l’événement — de même que '
  + 'celle des sommes versées l’année précédente — se produit dans les soixante jours, comme la déclaration de cessation '
  + '(CGI, art. 89, 201 et 202). En cas de décès du praticien, ses héritiers la souscrivent dans les six mois du décès, sans dépasser '
  + 'le 31 janvier de l’année suivante (BOI-BIC-DECLA-30-70-20, § 410). L’application ne tient pas la cessation : ce délai ne se '
  + 'calcule pas ici.'
