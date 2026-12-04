import { ECRITURES_DES_SORTIES_PREVUES } from './rolesDeLaSortie'
import type { EcritureBrouillon } from './types'

// L'ÉCRITURE DE LA SORTIE D'UNE IMMOBILISATION DANS LES EXPORTS (conception 63, § 8 ; SORTIE3, le branchement). Pur, sans réseau :
// ce que le FEC (lib/fec.ts, la sorte `sortie`), la piste d'audit et `absenceFec` (lib/pisteAudit.ts) lisent d'une ligne du
// brouillon qui cite une sortie (`ecritures_brouillon.sortie_id`, migration préparée n° 30).
//
// Rien ne se lit ici, et aucun paramètre ne s'ajoute aux moteurs : tout ce que l'export dit d'une telle ligne se tire de la LIGNE
// seule — sa date est le jour de la sortie (la base l'y écrit, `ecrire_sortie_d_immobilisation`), son libellé celui que la
// composition lui a donné (« Cession — <bien> », « Dotation AAAA jusqu'à la sortie — <bien> », lib/ecrituresDeLaSortie.ts), jamais
// un nom de personne : l'acquéreur n'est gardé nulle part. Le FEC d'un exercice validé le relira de la ligne seule.
//
// LE DRAPEAU BAISSÉ (`ECRITURES_DES_SORTIES_PREVUES`), `estUneLigneDeSortie` rend toujours faux : une ligne qui porterait
// `sortie_id` — aucune ne le peut, la colonne n'est pas en base — reste traitée comme hier (hors du FEC, sans justificatif).

/** Une ligne du brouillon qui est l'écriture d'une sortie, le drapeau levé seulement (il se lit à l'appel). */
export function estUneLigneDeSortie(e: Pick<EcritureBrouillon, 'sortie_id'>): boolean {
  return ECRITURES_DES_SORTIES_PREVUES && typeof e.sortie_id === 'string' && e.sortie_id !== ''
}

/**
 * La pièce de l'écriture d'une sortie au FEC (PieceRef) et dans la piste d'audit : la sortie du registre des immobilisations à son
 * jour, qui est la date de l'écriture (PieceDate) — l'acte de cession, l'attestation de retrait ou de mise au rebut que le cabinet
 * garde à côté. Jamais le libellé du bien (texte saisi) ni un nom.
 */
export function referenceDeLaSortie(date: string): string {
  return `Sortie d'immobilisation du ${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`
}
