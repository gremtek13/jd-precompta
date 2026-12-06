import type { VehiculeDossier } from './types'

// LA BATTERIE ET LA RECHARGE D'UN VÉHICULE ÉLECTRIQUE SOUS LE BARÈME KILOMÉTRIQUE (référentiel des règles, FRA-021 ;
// docs/referentiel/comparaison-8-bnc-complement.txt). La carte Véhicules disait ce que le barème couvre — carburant, entretien,
// pneus, assurance, réparations (VEH-Q1) — sans dire qu'un véhicule électrique n'a pas d'autre « carburant » que sa recharge et,
// le cas échéant, la location de sa batterie : un praticien qui paie un loyer de batterie le range volontiers en location, à côté
// du barème, et l'attention `carburant-sous-bareme` (lib/cases2035.ts) ne le voit pas, puisqu'elle ne suit que la catégorie
// commune « Carburant / déplacements ».
//
// SOURCE, LUE LE 05/12/2026 : BOI-BNC-BASE-40-60-40-20-20190821 (bofip.impots.gouv.fr, 4634-PGP, « version en vigueur du
// 21/08/2019 à aujourd'hui »), § 125 : les frais de carburant « doivent être entendus au sens large, c'est-à-dire comme
// correspondant à toute dépense destinée à fournir une alimentation aux véhicules utilisés par le contribuable. Ainsi, en ce qui
// concerne les véhicules électriques, la location de batterie et les frais liés à la recharge de la batterie (fourniture
// d'électricité) sont assimilés à des frais de carburant. Ces frais sont donc inclus dans le barème forfaitaire et ne peuvent
// donner lieu à une déduction complémentaire pour leur montant réel et justifié. »
//
// CE QUE LE MODULE FAIT : il DIT la règle sur la carte, l'année où un véhicule de l'exercice est électrique ou hybride ; il ne
// cherche aucune dépense — un loyer de batterie ne se reconnaît pas sûrement à son libellé — et ne refuse rien. Le § 125 ne nomme
// que les véhicules électriques : la recharge d'un hybride rechargeable, « une alimentation » du véhicule au sens large que le
// paragraphe pose, s'en déduit par le même principe, et la phrase le dit ainsi, sans l'attribuer au § 125 (relecture fiscale du
// 06/12/2026).

/** Les motorisations dont la batterie se recharge. */
const MOTORISATIONS_RECHARGEABLES: ReadonlySet<NonNullable<VehiculeDossier['motorisation']>> = new Set(['electrique', 'hybride'])

/** La phrase de la carte Véhicules ; nulle quand aucun véhicule de l'exercice n'est électrique ni hybride. */
export function phraseDuVehiculeElectrique(vehicules: readonly Pick<VehiculeDossier, 'motorisation'>[]): string | undefined {
  if (!vehicules.some((v) => v.motorisation !== null && MOTORISATIONS_RECHARGEABLES.has(v.motorisation))) return undefined
  return 'Pour un véhicule électrique, la recharge de la batterie (la fourniture d’électricité) et la location de la batterie sont '
    + 'des frais de carburant : le barème les couvre, et elles ne se déduisent pas en plus pour leur montant réel '
    + '(BOI-BNC-BASE-40-60-40-20, § 125). Par le même principe, la recharge d’un hybride rechargeable est couverte par le barème.'
}
