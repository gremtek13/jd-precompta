import type { ModeComptableDeLEcriture } from './ecritureLibre'

// LES INTÉRÊTS DE L'EMPRUNT QUI FINANCE LA CONSTRUCTION D'UN LOCAL PROFESSIONNEL (référentiel des règles, FRA-066 ;
// docs/referentiel/comparaison-8-bnc-complement.txt). Un praticien de santé fait parfois construire son cabinet : l'emprunt se
// saisit dans l'onglet Financement, ses intérêts entrent en charges à leur paiement, et rien ne disait qu'avant la mise en
// service du local leur déduction suppose deux gestes du praticien — l'inscription du prix de revient au registre chaque
// 31 décembre des travaux, et un engagement d'affectation joint à la 2035. L'application ne relie pas un emprunt au bien qu'il
// finance : elle le DIT, là où le cabinet saisit l'emprunt.
//
// SOURCE, RELUE LE 07/12/2026 : BOI-BNC-BASE-40-60-70-20120912 (bofip.impots.gouv.fr, 4641-PGP, « BNC - Base d'imposition -
// Dépenses - Frais généraux - Frais financiers », version en vigueur du 12/09/2012 à aujourd'hui), § 50 : « Lorsqu'un contribuable
// contracte un prêt pour la construction d'un local professionnel, la déduction des intérêts du bénéfice professionnel à compter
// de la première annuité est possible, sous réserve que ce contribuable inscrive sur le registre des immobilisations le prix de
// revient de l'immeuble au 31 décembre de chaque année écoulée entre le début des travaux et la date de mise en service des
// locaux et prenne en outre l'engagement d'affecter ce local, dès l'achèvement de sa construction, à l'exercice de sa profession
// non commerciale. La circonstance que le local ne serait pas, après son achèvement, affecté à l'exercice de la profession non
// commerciale, serait de nature à remettre en cause les déductions effectuées (RM Lequiller, n° 30855, JO AN du 16 août 1999,
// p. 4948). L'engagement d'affecter le local à l'exercice de la profession non commerciale dès l'achèvement de la construction,
// rédigé sur papier libre, doit être joint à la déclaration de bénéfices n° 2035 […] de la première année au titre de laquelle
// les intérêts d'emprunt afférents à l'immeuble en cours de construction ont été portés en charges ».
//
// CE QUE LE MODULE FAIT : une phrase CONSTANTE, à un dossier en trésorerie seulement (la source est celle des BNC ; un dossier en
// engagement peut tenir un BIC). Aucune lecture, aucun calcul, rien de refusé.

/** La phrase de la section « Emprunts » de l'onglet Financement ; nulle hors de la trésorerie. */
export function phraseDesInteretsDUnLocalEnConstruction(mode: ModeComptableDeLEcriture): string | undefined {
  if (mode !== 'tresorerie') return undefined
  return 'Les intérêts d’un emprunt contracté pour construire un local professionnel se déduisent dès la première annuité, '
    + 'sous réserve que le prix de revient de l’immeuble soit inscrit au registre des immobilisations au 31 décembre de chaque '
    + 'année écoulée entre le début des travaux et la mise en service, et que l’engagement d’affecter le local à la profession dès '
    + 'son achèvement, rédigé sur papier libre, soit joint à la 2035 de la première année où ces intérêts sont portés en charges ; '
    + 'un local qui n’est pas ensuite affecté à la profession remet ces déductions en cause (BOI-BNC-BASE-40-60-70, § 50). '
    + 'L’application ne relie pas un emprunt au bien qu’il finance.'
}
