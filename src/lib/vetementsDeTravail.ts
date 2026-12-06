import type { ModeComptableDeLEcriture } from './ecritureLibre'

// LES DÉPENSES VESTIMENTAIRES D'UN PRATICIEN (référentiel des règles, FRA-036 ; docs/referentiel/comparaison-8-bnc-complement.txt).
// Un achat de vêtements entre comme toute autre pièce : rien ne distingue la tenue de travail spéciale, déductible, d'un vêtement
// qu'on porte aussi dans la vie courante, qui ne l'est jamais. Le classement reste le jugement du cabinet ; l'application le DIT
// là où elle parle déjà du linge professionnel, l'évaluation du blanchissage à domicile (lib/blanchissageADomicile.ts).
//
// SOURCE, RELUE LE 06/12/2026 : BOI-BNC-BASE-40-60-60-20260722 (bofip.impots.gouv.fr, « BNC - Base d'imposition - Dépenses -
// Frais généraux - Frais divers de gestion, dons et subventions », version en vigueur depuis le 22/07/2026), VIII, § 310 :
// « Les dépenses vestimentaires supportées dans l'exercice de leur profession par les contribuables sont déductibles de leur
// résultat imposable dans la mesure où elles sont exposées pour l'acquisition du revenu. Elles ne peuvent être déduites que si
// les vêtements utilisés dans l'exercice de la profession ne sont pas ceux qui sont portés dans la vie courante. Les dépenses
// vestimentaires ne sont ainsi déductibles que dans la mesure où elles correspondent à l'acquisition de vêtements de travail
// spéciaux. Il en est ainsi de la robe portée par les avocats. Aucune déduction ne saurait en revanche être admise lorsque les
// vêtements ne se distinguent pas de ceux portés dans les circonstances courantes de la vie » ; § 320 : aucune déduction quand
// la profession n'impose pas d'autres vêtements que ceux de la vie courante. Le référentiel cite « la blouse du soignant » :
// le BOFiP relu ne la nomme pas, la phrase s'en tient à ses mots.
//
// CE QUE LE MODULE FAIT : une phrase CONSTANTE, à un dossier en trésorerie seulement (la source est celle des BNC). Aucune
// lecture, aucun calcul, rien de refusé.

/** La phrase des vêtements de travail ; nulle hors de la trésorerie. */
export function phraseDesVetementsDeTravail(mode: ModeComptableDeLEcriture): string | undefined {
  if (mode !== 'tresorerie') return undefined
  return 'Une dépense vestimentaire ne se déduit que pour des vêtements de travail spéciaux, qui ne sont pas ceux portés dans la '
    + 'vie courante ; un vêtement qui ne s’en distingue pas ne se déduit jamais (BOI-BNC-BASE-40-60-60, § 310 et 320). '
    + 'L’application ne distingue pas un achat de vêtements des autres achats.'
}
