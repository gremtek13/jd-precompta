// LES COTISATIONS DU CONJOINT COLLABORATEUR (référentiel des règles, SOC-097 ; docs/referentiel/comparaison-6-cotisations-
// sociales.txt). Le conjoint qui collabore au cabinet d'un praticien de santé sans être rémunéré cotise en son nom ; ses
// échéances se paient souvent avec celles de l'exploitant. L'onglet Cotisations les reçoit comme les autres, et l'estimation
// des cotisations ne les calcule pas (lib/retraiteAffichee.ts le dit) ; rien ne disait qu'elles se déduisent, ni sous quelles
// limites. L'application ne distingue pas les échéances du conjoint : elle le DIT, là où le cabinet ajoute une échéance.
//
// SOURCE, RELUE LE 07/12/2026 : notice 2035-NOT-SD 2026 (cerfa n° 50532#28, impots.gouv.fr,
// formulaires/2035-sd/2026/2035-sd_5385.pdf, sha256 356e1e8d…, téléchargée de nouveau ce jour, même empreinte), renvoi (13) :
// « Sont déductibles pour leur montant réel et justifié les cotisations obligatoires d'allocations familiales, d'invalidité-décès,
// d'assurance maladie ou maternité, les cotisations volontaires ou obligatoires à ces régimes du conjoint collaborateur non
// rémunéré qui n'exerce aucune activité professionnelle ou qui exerce cette activité au plus à mi-temps. Les conjoints
// collaborateurs sont en effet tous affiliés personnellement et à titre obligatoire à l'assurance vieillesse de leur époux ou de
// leur épouse. Sont déductibles, dans les limites prévues à l'article 154 bis du Code général des impôts, les cotisations versées
// par l'exploitant et son conjoint collaborateur au régime d'allocations vieillesse de base et complémentaire […] ».
// La page de l'Urssaf que cite le référentiel n'a pas été relue : la phrase s'en tient aux mots de la notice.
//
// CE QUE LE MODULE FAIT : une phrase CONSTANTE sous celle des contrats facultatifs (lib/conditionsDesContratsFacultatifs.ts),
// dans la carte « Ajouter une échéance ». Aucune lecture, aucun calcul, rien de refusé.
// « n'exerce pas d'activité » plutôt que « aucune activité » : le garde des écrans avant lecture (ecransAvantLecture.test.tsx)
// lit « aucun » comme l'affirmation d'un vide, et le sens de la notice est le même.

/** La phrase de l'onglet Cotisations, sous celle des conditions des contrats facultatifs. */
export const PHRASE_DES_COTISATIONS_DU_CONJOINT_COLLABORATEUR =
  'Les cotisations du conjoint collaborateur non rémunéré qui n’exerce pas d’activité professionnelle, ou l’exerce au plus à '
  + 'mi-temps, se déduisent pour leur montant réel et justifié (allocations familiales, invalidité-décès, maladie et maternité) ; '
  + 'ses cotisations d’assurance vieillesse de base et complémentaire se déduisent dans les limites de l’article 154 bis du CGI '
  + '(notice 2035, renvoi 13). L’application ne distingue pas ses échéances de celles de l’exploitant, et l’estimation des '
  + 'cotisations ne les calcule pas.'
