import { dernierJourDuMois } from '../lib/analyseDeMaBanque'
import type { MoisRecus } from '../lib/exportParPeriodeLecture'
import type { CompteDeLaProjection } from '../lib/projectionAttendLeReleve'

// LES MOIS REÇUS DU RELEVÉ DANS LES FAUX DES ÉCRANS DE LA PROJECTION (SIM-MOIS-Q1 (A), 27/12/2026) : la projection lit, compte par
// compte, la couverture du mois en cours (`couverture`, `dernierJourCouvertDeLaProjection`). Un faux qui ne rend que la règle du
// dossier (`recu`, `premierJourControle`) se complète ici d'un SEUL compte qui la suit : un mois reçu est couvert du 1er à son
// dernier jour, un mois non reçu ne l'est pas du tout — la fin du dernier mois reçu borne alors la projection.

/** La couverture d'un compte qui suit `recu` : tout le mois, ou rien. */
export function couvertureSelon(recu: (mois: string) => boolean): CompteDeLaProjection['couverture'] {
  return (mois) => ({ du: `${mois}-01`, au: dernierJourDuMois(mois), fin: recu(mois) ? dernierJourDuMois(mois) : null })
}

/** Les mois reçus tels que la lecture les rend, `parCompte` complété d'un seul compte quand le faux ne le donne pas. */
export function avecSesComptes(
  rendu: { ok: true; recu: (mois: string) => boolean; premierJourControle: string | null; parCompte?: readonly CompteDeLaProjection[] }
    | { ok: false; motif: string },
): MoisRecus {
  if (!rendu.ok) return rendu
  return {
    ...rendu,
    parCompte: rendu.parCompte ?? [{
      nom: null, premierJourControle: rendu.premierJourControle, attendu: () => true, recu: rendu.recu, couverture: couvertureSelon(rendu.recu),
    }],
  }
}
