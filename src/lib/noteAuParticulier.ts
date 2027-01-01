// LA NOTE DUE À UN PARTICULIER POUR UNE PRESTATION DE SERVICES (FAC-096 à FAC-100 du référentiel, comparaison n° 2, rang 12
// de « À produire d'abord », 04/12/2026).
//
// Arrêté n° 83-50/A du 3 octobre 1983 relatif à la publicité des prix de tous les services, tel que le référentiel le lit
// (docs/referentiel/regles-comptables-france-5-facturation-ordre.txt, FAC-096 à FAC-100) : toute prestation de services rendue
// à un consommateur donne lieu à une note quand son prix est de 25 € TTC ou plus (art. 1) ; elle se délivre après l'exécution
// et avant le paiement du prix (art. 1) ; elle s'établit en double, l'original au client, le double gardé deux ans par le
// prestataire, classé par date (art. 1) ; elle porte notamment la date et le LIEU d'exécution (art. 3). Hier, rien ne le disait.
//
// Ce module DIT, il ne retient rien : une facture validée porte la date, l'émetteur, le client, les lignes, le hors taxe et le
// TTC, et se garde dans l'application ; le lieu d'exécution n'a pas de champ. L'avis paraît dans le formulaire d'une facture,
// sous le choix du client, quand le client est un particulier (`non_assujetti`), l'opération des SERVICES et le TTC de 25 € ou
// plus. Muet sur un avoir, une facture d'acompte (elle précède l'exécution) ou un brouillon dont on ne sait pas s'il en est
// une, sur des biens, et sur une opération MIXTE : son TTC mêle les biens, et la part des services ne se lit pas — jamais un
// avis à tort. Muet aussi tant que la catégorie de l'opération n'est pas dite. La phrase ne tutoie ni ne vouvoie : le
// formulaire sert les deux espaces. Rien n'est lu ni écrit ; le TTC est celui des lignes TELLES QU'ELLES PARTENT.
import type { NatureOperation, TypeClient } from './types'

/** Le seuil de l'arrêté, en centimes TTC (art. 1). */
export const SEUIL_DE_LA_NOTE_EN_CENTIMES = 2500

export interface FactureAUnParticulier {
  type: 'facture' | 'avoir'
  // Une facture d'acompte, ou un brouillon dont on ne sait pas encore s'il en est une : muet.
  acompteOuInconnu: boolean
  typeClient: TypeClient | ''
  nature: NatureOperation | ''
  // Le total TTC des lignes, en euros, tel qu'il part ; sur une finale, celui des lignes HORS reprise de l'acompte — le prix de la
  // prestation (art. 1), jamais le net à payer (nl-15#2).
  montantTtc: number
}

const SOURCE = '(arrêté n° 83-50/A du 3 octobre 1983, art. 1 et 3)'

/** L'avis du formulaire, ou null. */
export function avisDeLaNoteAuParticulier(f: FactureAUnParticulier): string | null {
  if (f.type !== 'facture' || f.acompteOuInconnu) return null
  if (f.typeClient !== 'non_assujetti' || f.nature !== 'services') return null
  if (!Number.isFinite(f.montantTtc) || Math.round(f.montantTtc * 100) < SEUIL_DE_LA_NOTE_EN_CENTIMES) return null
  return 'Prestation de services à un particulier de 25 € TTC ou plus : une note lui est due, délivrée après l’exécution '
    + 'de la prestation et avant le paiement du prix, établie en double, le double gardé deux ans par le prestataire et classé '
    + `par date ; elle porte la date et le lieu d’exécution ${SOURCE}. Une facture validée se garde dans l’application ; `
    + 'le lieu d’exécution n’y a pas de champ.'
}
