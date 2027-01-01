import { CONNEXION_COUPEE, estUneCoupureDuReseau } from './coupureDuReseau'
import { echecDuGeste } from './messageErreur'

// LE MOUVEMENT D'UNE ÉCHÉANCE DE COTISATION RELU JUSTE AVANT SON RAPPROCHEMENT (relecture adverse du 01/01/2027, sql-5#1).
// `rapprocher_cotisation` ne refuse pas un mouvement déjà rapproché d'une AUTRE échéance : elle pose la sienne, retire les lignes
// propres du mouvement et écrit son écriture (« rejouée sur un mouvement déjà rapproché d'une échéance, elle remplace son
// rapprochement », son commentaire). « Associer cette échéance » et « Tout rapprocher » (onglet Banque), partis d'un relevé lu
// avant qu'un autre onglet ou une autre session rapproche ce mouvement d'une autre échéance, REMPLAÇAIENT ce rapprochement en
// silence : l'autre échéance redevenait non rapprochée, et rien ne le disait. L'onglet Cotisations a fermé la même course le
// 28/11/2026 (`paiementChangeDepuisLaLecture`). Le remède est celui de lib/relectureAvantDEcrire.ts : relire, juste avant
// l'appel, le statut et l'échéance du mouvement ; s'ils ne sont plus ceux que l'écran a lus, ou si la relecture échoue, rien ne
// part, la phrase le dit et l'écran se relit. La fenêtre de quelques millisecondes entre la relecture et l'appel ne se
// fermerait qu'en base (la fonction recevant l'échéance lue) : une décision du cabinet.
//
// Module PUR : la relecture vit dans l'écran, ce module juge ce qu'elle a rendu.

/** Les colonnes que la relecture demande : celles que le jugement compare. */
export const COLONNES_DU_MOUVEMENT_RELU = 'id, statut, cotisation_id'

/** Ce que la relecture compare : le statut du mouvement et l'échéance qui le rapproche. */
export type EtatDuMouvement = { id: string; statut: string; cotisation_id: string | null }

/** Le mouvement relu est-il encore tel que l'écran l'a lu ? `relu` nul : aucune ligne rendue (retiré, ou plus lisible). */
export function mouvementTelQueLu(lu: EtatDuMouvement, relu: EtatDuMouvement | null): boolean {
  return relu !== null && relu.id === lu.id && relu.statut === lu.statut && (relu.cotisation_id ?? null) === (lu.cotisation_id ?? null)
}

/** La phrase d'« Associer cette échéance » quand le mouvement a changé depuis la lecture du relevé. */
export function phraseDuMouvementChange(lu: EtatDuMouvement): string {
  return lu.statut === 'non_rapprochee'
    ? 'Le rapprochement n’a pas été enregistré : ce mouvement n’est plus à traiter (rapproché, ignoré ou classé entre-temps, '
      + 'depuis un autre écran). Rien n’y a été écrit ; l’écran se relit.'
    : 'Le rapprochement n’a pas été enregistré : le rapprochement de ce mouvement a changé depuis que l’écran l’a lu (dans un '
      + 'autre onglet ou une autre session). Rien n’y a été écrit ; l’écran se relit : vérifiez-le, puis recommencez.'
}

/**
 * Le refus d'« Associer cette échéance » d'après la relecture du mouvement, ou nul quand il est encore tel que lu.
 * `erreur` : celle de la relecture ; `relu` : la ligne rendue (nulle : aucune).
 */
export function refusDuMouvementRelu(erreur: unknown, relu: EtatDuMouvement | null, lu: EtatDuMouvement): string | null {
  // Une coupure pendant la relecture : rien n'est parti, jamais « peut-être ».
  if (erreur && estUneCoupureDuReseau(erreur)) {
    return `Le rapprochement n’a pas été enregistré : ${CONNEXION_COUPEE} pendant la relecture du mouvement, avant toute écriture. `
      + 'Associez-le de nouveau une fois le réseau revenu.'
  }
  if (erreur) return echecDuGeste('Le rapprochement n’a pas été enregistré : le mouvement n’a pas pu être relu avant d’écrire', erreur)
  return mouvementTelQueLu(lu, relu) ? null : phraseDuMouvementChange(lu)
}
