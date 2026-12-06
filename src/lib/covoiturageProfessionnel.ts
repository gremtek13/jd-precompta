import type { VehiculeDossier } from './types'

// LE COVOITURAGE FAIT À L'OCCASION D'UN DÉPLACEMENT PROFESSIONNEL (référentiel des règles, NOT-099 ;
// docs/referentiel/comparaison-8-bnc-complement.txt). Un praticien qui emmène des passagers lors d'une visite ou d'une garde
// reçoit d'eux une participation ; exonérée au titre de la co-consommation, elle ne s'ajoute pas aux recettes, mais les frais du
// déplacement ne se déduisent alors que nets de ce qu'elle rembourse. L'application ne connaît ni les passagers ni leurs
// remboursements : elle ne peut rien retrancher, elle le DIT, à côté du trajet depuis le domicile (lib/trajetDuDomicile.ts).
//
// SOURCE, RELUE LE 06/12/2026 : notice 2035-NOT-SD 2026 (cerfa n° 50532#28, impots.gouv.fr,
// formulaires/2035-sd/2026/2035-sd_5385.pdf, sha256 356e1e8d…), renvoi (12), dernier alinéa : « Lorsque le titulaire du BNC
// bénéficie de l'exonération prévue au BOI-IR-BASE-10-10-10-10 § 40 à 150 en cas d'activité de co-consommation pour les revenus
// qu'il tire d'une activité de covoiturage réalisée à l'occasion d'un déplacement professionnel, ses frais de déplacement ne
// peuvent être déduits que pour leur montant net des remboursements perçus auprès des co-voiturés (BOI-BNC-BASE-40-60-40-20
// § 25). » Le BOFiP cité par la notice n'a pas pu être relu ce jour (adresse introuvable sur bofip.impots.gouv.fr) : la phrase
// s'en tient aux mots de la notice et la cite comme elle le cite.
//
// CE QUE LE MODULE FAIT : une phrase, l'année où un véhicule de l'exercice est déclaré, rendue dans le même paragraphe que celle
// du trajet. Aucune lecture, aucun calcul.

/** La phrase du covoiturage, sur la carte Véhicules ; nulle quand l'exercice n'a aucun véhicule. */
export function phraseDuCovoiturage(vehicules: readonly Pick<VehiculeDossier, 'id'>[]): string | undefined {
  if (vehicules.length === 0) return undefined
  return 'Les frais d’un déplacement professionnel fait en covoiturage, dont les remboursements perçus des passagers sont '
    + 'exonérés au titre de la co-consommation, ne se déduisent que nets de ces remboursements (notice 2035, renvoi 12, '
    + 'citant BOI-BNC-BASE-40-60-40-20, § 25) ; l’application ne les connaît pas.'
}
