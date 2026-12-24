import { SOLDE_D_OUVERTURE_PREVU } from './soldeDOuvertureDrapeau'
import type { EcritureBrouillon } from './types'

// LE SOLDE D'OUVERTURE D'UN COMPTE BANCAIRE AJOUTÉ DANS LES EXPORTS (BANQUE-NEUF-Q1 (A), conception 72, § 2, lot 3). Pur, sans
// réseau : ce que le FEC (lib/fec.ts, la sorte `solde-d-ouverture`), la piste d'audit et `absenceFec` (lib/pisteAudit.ts) lisent
// d'une ligne du brouillon qui cite un compte ajouté (`ecritures_brouillon.compte_bancaire_ajoute_id`, la préparée n° 69).
//
// Tout se tire de la LIGNE seule : sa date est le jour d'ouverture du compte (la base l'y écrit, `ecrire_solde_d_ouverture`), son
// libellé celui que la base recompose (« Solde d'ouverture du 512xxx au JJ/MM/AAAA »), jamais le libellé du compte (texte libre que
// le client « Banque » lit). Aucun paramètre ne s'ajoute aux moteurs.
//
// LE DRAPEAU BAISSÉ (`SOLDE_D_OUVERTURE_PREVU`), `estUneLigneDuSoldeDOuverture` rend toujours faux : la colonne n'est pas en base,
// aucune ligne ne la porte, et le FEC comme la piste d'audit restent ceux d'hier, à l'octet.

/** Une ligne du brouillon qui est le solde d'ouverture d'un compte ajouté, le drapeau levé seulement (il se lit à l'appel). */
export function estUneLigneDuSoldeDOuverture(e: Pick<EcritureBrouillon, 'compte_bancaire_ajoute_id'>): boolean {
  return SOLDE_D_OUVERTURE_PREVU && typeof e.compte_bancaire_ajoute_id === 'string' && e.compte_bancaire_ajoute_id !== ''
}

/**
 * La pièce du solde d'ouverture au FEC (PieceRef) et dans la piste d'audit : le relevé du compte qui commence au jour de l'écriture
 * (PieceDate), celui dont la base a lu le solde initial (conception 72, § 2).
 */
export function referenceDuSoldeDOuverture(date: string): string {
  return `Relevé au ${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`
}
