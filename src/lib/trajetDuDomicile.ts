import type { VehiculeDossier } from './types'

// LES QUARANTE PREMIERS KILOMÈTRES DU TRAJET ENTRE LE DOMICILE ET LE LIEU D'EXERCICE (référentiel des règles, NOT-098 et BNC-069 ;
// docs/referentiel/comparaison-8-bnc-complement.txt et comparaison-1-bnc.txt). La carte Véhicules recevait les kilomètres
// professionnels saisis par le cabinet sans rien dire du trajet depuis le domicile : un praticien domicilié loin de son cabinet y
// compte volontiers tout le trajet, alors que la part au-delà de quarante kilomètres ne se déduit que si l'éloignement se justifie.
//
// SOURCES, RELUES LE 05/12/2026 :
//   - notice 2035-NOT-SD 2026 (cerfa n° 50532#28, impots.gouv.fr, formulaires/2035-sd/2026/2035-sd_5385.pdf, sha256 356e1e8d…),
//     renvoi (12) : « Les frais de déplacement afférents aux quarante premiers kilomètres du trajet entre le domicile et le lieu
//     de travail sont toujours admis en déduction même si aucune circonstance particulière ne justifie l'éloignement […], sous
//     réserve bien entendu de justifier de la réalité et du montant des frais correspondants. Au-delà des quarante premiers
//     kilomètres, les dépenses sont déductibles à la condition qu'elles soient justifiées et que des circonstances particulières
//     justifient d'un tel éloignement. » ;
//   - BOI-BNC-BASE-40-60-40-10-20120912 (bofip.impots.gouv.fr, 5630-PGP, « version en vigueur du 12/09/2012 à aujourd'hui »),
//     § 10 (l'éloignement anormal qui ne résulte pas de « circonstances indépendantes de la volonté de l'intéressé ») et § 40 (au-delà
//     de 40 km, « à condition de justifier du caractère normal de l'éloignement » ; l'exemple du médecin à 60 km : 3 500 × 40 / 60).
//
// CE QUE LE MODULE FAIT : il DIT la règle sur la carte, l'année où un véhicule de l'exercice est déclaré. Aucune distance n'est en
// base (ni l'adresse du domicile ni celle du lieu d'exercice n'y servent à un calcul) : il ne calcule, ne plafonne ni ne refuse rien.

/** La phrase de la carte Véhicules ; nulle quand l'exercice n'a aucun véhicule. */
export function phraseDuTrajetDuDomicile(vehicules: readonly Pick<VehiculeDossier, 'id'>[]): string | undefined {
  if (vehicules.length === 0) return undefined
  return 'Le trajet entre le domicile et le lieu d’exercice se déduit pour ses quarante premiers kilomètres, sur justification '
    + 'de la réalité et du montant des frais ; au-delà, seulement si des circonstances particulières justifient l’éloignement — '
    + 'à défaut, la part au-delà ne se déduit pas (un trajet de 60 km : les frais × 40 / 60) (notice 2035, renvoi 12 ; '
    + 'BOI-BNC-BASE-40-60-40-10, § 40). L’application ne connaît pas cette distance : rien ne la vérifie dans les kilomètres saisis.'
}
