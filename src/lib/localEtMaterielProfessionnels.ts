import type { ModeComptableDeLEcriture } from './ecritureLibre'

// LE LOCAL ET LE MATÉRIEL DU PRATICIEN : PROPRIÉTÉ, LOCATION, ENTRETIEN (référentiel des règles, FRA-029 et FRA-033 de la
// comparaison n° 8 ; docs/referentiel/). La carte « Candidates à l'immobilisation » laisse le cabinet décider si un achat est un
// investissement ou une charge ; rien ne disait qu'un local dont le praticien est propriétaire ne donne jamais lieu à une valeur
// locative déduite, qu'un matériel loué ne s'amortit pas, ni où passe la frontière entre l'entretien, déductible, et
// l'amélioration, qui s'amortit. L'application ne juge pas la nature d'une dépense : elle le DIT, là où le cabinet en décide.
//
// SOURCE, RELUE LE 07/12/2026 : BOI-BNC-BASE-40-60-30-20120912 (bofip.impots.gouv.fr, 4659-PGP, « BNC – Base d'imposition –
// Dépenses - Frais généraux - Travaux, fournitures et services extérieurs », version en vigueur du 12/09/2012 à aujourd'hui) :
//   - I, § 1, remarque : « Lorsque l'exploitant est propriétaire des locaux professionnels, outre l'amortissement, il est fondé à
//     déduire notamment les frais d'assurances, les dépenses de réparation et d'entretien, de chauffage, d'électricité, etc. Mais,
//     en aucun cas, la valeur locative desdits locaux ne peut être admise en déduction. Si l'immeuble est conservé dans le
//     patrimoine privé, la déduction d'un loyer à soi-même est admise, sous certaines conditions » ;
//   - II, § 100 : « lorsque les matériels et mobiliers utilisés dans le cadre de la profession sont loués, les dépenses afférentes
//     à la location sont déductibles pour l'assiette de l'impôt. Dans ce cas, aucune annuité d'amortissement ne peut être
//     constatée » ; III, § 110 : le crédit-bail mobilier et immobilier renvoie aux BOI-BIC-BASE-60-20 et BOI-BIC-BASE-60-30 ;
//   - IV, § 120 : « les dépenses d'entretien et de réparation des locaux, du matériel et du mobilier professionnels, constituent
//     des charges déductibles » ; § 130 : « l'entretien d'un bien consiste à maintenir celui-ci en bon état. Dès lors, les
//     dépenses ayant pour conséquence l'amélioration ou l'aménagement du bien en question ne peuvent pas figurer parmi les charges
//     déductibles ; elles sont seulement susceptibles d'être amorties ».
// Les conditions du loyer à soi-même, que le § 1 ne détaille pas (FRA-030), ne sont pas dites : le référentiel les cite sous une
// référence marquée « ? ».
//
// CE QUE LE MODULE FAIT : une phrase, à un dossier en trésorerie seulement (la source est celle des BNC). Pas de lecture, pas de
// calcul, rien de refusé.

/** La phrase de la carte « Candidates à l'immobilisation », sous celle des subventions ; nulle hors de la trésorerie. */
export function phraseDuLocalEtDuMateriel(mode: ModeComptableDeLEcriture): string | undefined {
  if (mode !== 'tresorerie') return undefined
  return 'Un local professionnel dont le praticien est propriétaire et qu’il inscrit au registre s’amortit, et ses frais '
    + '(assurance, réparation et entretien, chauffage, électricité) se déduisent ; sa valeur locative ne se déduit jamais ; '
    + 'conservé dans le patrimoine privé, il admet sous certaines conditions la déduction d’un loyer à soi-même '
    + '(BOI-BNC-BASE-40-60-30, § 1). Un matériel ou un mobilier loué ne s’amortit pas : son loyer se déduit (§ 100) ; pour un '
    + 'crédit-bail, le § 110 renvoie aux règles des BIC. L’entretien '
    + 'et la réparation des locaux, du matériel et du mobilier professionnels, qui les maintiennent en bon état, se déduisent ; une '
    + 'dépense qui améliore ou aménage le bien ne se déduit pas, elle s’amortit (§ 120 et 130). L’application ne juge pas la '
    + 'nature de la dépense.'
}
