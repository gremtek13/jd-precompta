import { fichiersDeLaPiece } from './fichiersPiece'
import { fichiersQuiPeuventPartir } from './fichierEncoreDesigneLecture'
import { retirerEtVerifier } from './stockage'
import {
  cheminsDansLeDossier, issueDeLaSuppressionCoupee,
  type FichiersDeLaSuppressionCoupee, type IssueDeLaSuppressionCoupee, type PiecesRelues,
} from './suppressionCoupee'
import type { Piece } from './types'

// LE RETRAIT QUI SUIT UNE SUPPRESSION COUPÉE, TRANCHÉE PAR LA LISTE RELUE (12/12/2026 ; la règle dans lib/suppressionCoupee.ts).
// Écrit une fois pour la fiche d'une pièce et la suppression en lot de l'onglet Pièces.
//
// Le retrait passe par `retirerEtVerifier`, le point unique du stockage qui juge lui aussi chaque chemin contre la racine du
// dossier, et pas par `retirerFichiers` : la phrase dit ce qui est vraiment retiré, et seul le premier le rend (le stockage ne
// retire pas sans erreur un objet que sa policy n'ouvre pas, DEPOT-CLIENT-Q1).

export interface SuppressionCoupeeTranchee {
  issue: IssueDeLaSuppressionCoupee
  /** Ce qu'il est advenu des fichiers ; nul quand la pièce n'est pas supprimée, ou qu'on ne le sait pas : rien n'a été demandé. */
  fichiers: FichiersDeLaSuppressionCoupee | null
}

/**
 * Tranche une suppression coupée d'après la liste relue, et retire les fichiers de la pièce si — et seulement si — elle est absente
 * d'une liste revenue en entier. Ne lève jamais (les comptes et le retrait ne lèvent pas).
 */
export async function trancherLaSuppressionCoupee(
  piece: Pick<Piece, 'id' | 'storage_path' | 'lisible_path'>, dossierId: string, relue: PiecesRelues | null, contexte: string,
): Promise<SuppressionCoupeeTranchee> {
  const issue = issueDeLaSuppressionCoupee(piece.id, relue)
  if (issue !== 'supprimee') return { issue, fichiers: null }
  const chemins = fichiersDeLaPiece(piece)
  const { dansLeDossier, horsDuDossier } = cheminsDansLeDossier(chemins, dossierId)
  // Comptés après la suppression de la ligne, comme la suppression rendue : seules les AUTRES lignes désignent encore.
  const libres = await fichiersQuiPeuventPartir(dossierId, dansLeDossier, ['documents_divers', 'pieces'], contexte)
  const bilan = libres.length > 0 ? await retirerEtVerifier('pieces', libres, contexte, dossierId) : { retires: [], restes: [] }
  return {
    issue,
    fichiers: { total: chemins.length, retires: bilan.retires.length, encoreDesignes: dansLeDossier.length - libres.length, horsDuDossier },
  }
}
