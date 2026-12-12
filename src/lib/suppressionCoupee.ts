import { cheminDuDossier } from './cheminDuDossier'
import { CONNEXION_COUPEE_EN_TETE } from './coupureDuReseau'
import { accorder, accorderLeGroupe } from './pluriel'

// LA SUPPRESSION D'UNE PIÈCE COUPÉE PAR LE RÉSEAU, TRANCHÉE PAR LA LISTE RELUE (12/12/2026).
//
// Une suppression dont la réponse s'est perdue a pu aboutir : la ligne est peut-être partie, et son fichier, que rien ne retire
// sans la ligne rendue (CLAUDE.md, « la ligne d'abord, le fichier seulement si la base a rendu la ligne »), resté au stockage,
// désigné par plus rien. La liste se relit après la coupure ; c'est ELLE qui tranche, et seulement revenue en entier
// (`lib/lectureComplete.ts`) : une liste lue en partie ne prouve pas l'absence d'une pièce, une lecture échouée rien du tout.
//   - Absente d'une liste entière : la pièce est supprimée (une pièce ne change pas de dossier, SECU4-Q2) ; ses fichiers peuvent
//     partir, sous les mêmes règles que la suppression rendue — dans le dossier (`cheminDuDossier`), désignés par aucune autre
//     ligne (`lib/fichierEncoreDesigne.ts`), retirés par le point unique du stockage, qui dit ce qu'il a vraiment retiré.
//   - Présente : elle n'a pas été supprimée, et rien ne part.
//   - Sinon : on ne sait pas, rien ne part, et la phrase d'hier (« peut-être ») reste.
//
// Ni nom de fichier ni identifiant dans les phrases : des comptes et des raisons, comme `lib/bilanSuppression.ts`.

/** Ce que la relecture de la liste a rendu des pièces du dossier : ses identifiants, et si elle est revenue en entier. */
export interface PiecesRelues {
  complete: boolean
  ids: readonly string[]
}

/** Ce qu'une relecture a rendu, s'il a la forme de `PiecesRelues` ; nul sinon (un appelant qui ne rend rien, ou autre chose). */
export function commePiecesRelues(rendu: unknown): PiecesRelues | null {
  if (rendu === null || typeof rendu !== 'object') return null
  const { complete, ids } = rendu as { complete?: unknown; ids?: unknown }
  return typeof complete === 'boolean' && Array.isArray(ids) && ids.every((id) => typeof id === 'string') ? { complete, ids } : null
}

export type IssueDeLaSuppressionCoupee = 'supprimee' | 'restee' | 'inconnue'

/** L'issue d'une suppression coupée, d'après la liste relue après la coupure (nulle : la relecture a échoué). */
export function issueDeLaSuppressionCoupee(pieceId: string, relue: PiecesRelues | null): IssueDeLaSuppressionCoupee {
  if (relue === null || !relue.complete) return 'inconnue'
  return relue.ids.includes(pieceId) ? 'restee' : 'supprimee'
}

/** Les chemins de la pièce qu'un retrait peut viser — ceux de ce dossier —, et le compte des autres, qui restent. */
export function cheminsDansLeDossier(chemins: readonly string[], dossierId: string): { dansLeDossier: string[]; horsDuDossier: number } {
  const dansLeDossier = chemins.filter((c) => cheminDuDossier(c, dossierId))
  return { dansLeDossier, horsDuDossier: chemins.length - dansLeDossier.length }
}

/** Ce qu'il est advenu des fichiers d'une pièce supprimée : chacun retiré, ou resté pour l'une de trois raisons. */
export interface FichiersDeLaSuppressionCoupee {
  /** Tous les fichiers de la pièce. */
  total: number
  /** Ceux que le stockage a RENDUS retirés. */
  retires: number
  /** Ceux qu'une autre ligne du dossier désigne encore (ou dont le compte ne s'est pas lu) : non demandés. */
  encoreDesignes: number
  /** Ceux dont le chemin n'est pas dans le dossier : non demandés. */
  horsDuDossier: number
}

/** La phrase d'hier, quand rien ne tranche : la pièce est peut-être supprimée. */
export const PHRASE_DE_L_ISSUE_INCONNUE = `${CONNEXION_COUPEE_EN_TETE} avant la réponse : la pièce est peut-être supprimée, et son `
  + 'fichier, dans ce cas, resté au stockage. Relisez la liste une fois le réseau revenu, avant de recommencer.'

const MAIS = `${CONNEXION_COUPEE_EN_TETE} avant la réponse, mais la liste relue en entier`

function phraseDesFichiers(f: FichiersDeLaSuppressionCoupee): string {
  if (f.total <= 0) return ''
  const restes = f.total - f.retires
  if (restes <= 0) return f.total === 1 ? ' Son fichier est retiré du stockage.' : ` Ses ${f.total} fichiers sont retirés du stockage.`
  const nonRendus = restes - f.encoreDesignes - f.horsDuDossier
  const raisons = [
    f.encoreDesignes > 0 ? `une autre ligne du dossier ${f.encoreDesignes >= 2 ? 'les désigne' : 'le désigne'} encore, ou ce compte ne s’est pas lu` : null,
    f.horsDuDossier > 0 ? `${f.horsDuDossier >= 2 ? 'leur chemin n’est' : 'son chemin n’est'} pas dans ce dossier, à signaler` : null,
    nonRendus > 0 ? `le stockage ne ${nonRendus >= 2 ? 'les ' : 'l’'}a pas rendu${nonRendus >= 2 ? 's' : ''} retiré${nonRendus >= 2 ? 's' : ''}` : null,
  ].filter((r) => r !== null).join(' ; ')
  if (f.retires === 0) {
    return f.total === 1 ? ` Son fichier reste au stockage : ${raisons}.` : ` Ses ${f.total} fichiers restent au stockage : ${raisons}.`
  }
  const autres = restes === 1 ? 'l’autre y reste' : `les ${restes} autres y restent`
  return ` ${accorder(f.retires, 'fichier')} sur ${f.total} ${f.retires >= 2 ? 'sont retirés' : 'est retiré'} du stockage ; ${autres} : ${raisons}.`
}

/** La phrase tranchée sur une pièce, désignée par `laPiece` (« la pièce », « la pièce en cours »). */
function phraseTranchee(issue: 'supprimee' | 'restee', fichiers: FichiersDeLaSuppressionCoupee | null, laPiece: string): string {
  if (issue === 'restee') {
    return `${MAIS} montre encore ${laPiece} : elle n’a pas été supprimée, et aucun de ses fichiers n’a été touché.`
  }
  return `${MAIS} ne montre plus ${laPiece} : elle est supprimée.${fichiers === null ? '' : phraseDesFichiers(fichiers)}`
}

/** Ce que la fiche d'une pièce dit d'une suppression coupée, une fois la liste relue (`fichiers` : ce qu'il en est advenu). */
export function phraseDeLaSuppressionCoupee(issue: IssueDeLaSuppressionCoupee, fichiers: FichiersDeLaSuppressionCoupee | null): string {
  if (issue === 'inconnue') return PHRASE_DE_L_ISSUE_INCONNUE
  const tranchee = phraseTranchee(issue, fichiers, 'la pièce')
  return issue === 'restee' ? `${tranchee} Vous pouvez recommencer une fois le réseau revenu.` : tranchee
}

/** Une suppression en lot arrêtée par une coupure sur l'une de ses pièces. */
export interface LotCoupe {
  issue: IssueDeLaSuppressionCoupee
  fichiers: FichiersDeLaSuppressionCoupee | null
  /** Les pièces que la base a rendues supprimées avant la coupure. */
  supprimeesAvant: number
  /** Les pièces que le lot demandait. */
  total: number
  /** Celles qui n'ont pas été envoyées, après la pièce coupée. */
  restantes: number
  /** Les raisons des pièces refusées avant la coupure, une par pièce. */
  refus: readonly string[]
}

/** Le bilan d'une suppression en lot arrêtée par une coupure, une fois la liste relue. */
export function phraseDuLotCoupe(lot: LotCoupe): string {
  if (lot.issue === 'inconnue') {
    // La phrase d'hier, à l'octet (relecture adverse du 12/12/2026).
    const peutEtre = lot.total === 1 ? PHRASE_DE_L_ISSUE_INCONNUE
      : `${CONNEXION_COUPEE_EN_TETE} avant la réponse : la pièce en cours est peut-être supprimée, et son fichier, dans ce cas, `
        + 'resté au stockage ; les suivantes n’ont pas été envoyées. Relisez la liste une fois le réseau revenu, avant de recommencer.'
    return `${accorderLeGroupe(lot.supprimeesAvant, 'pièce[s] supprimée[s]')} sur ${lot.total} avant la coupure. ${peutEtre}`
      + (lot.refus.length > 0 ? ` Avant elle, ${accorderLeGroupe(lot.refus.length, 'refus')} : ${lot.refus[0]}` : '')
  }
  const supprimees = lot.supprimeesAvant + (lot.issue === 'supprimee' ? 1 : 0)
  const suivantes = lot.restantes <= 0 ? (lot.issue === 'restee' ? ' Vous pouvez recommencer une fois le réseau revenu.' : '')
    : ` ${lot.restantes === 1 ? 'La suivante n’a pas été envoyée' : `Les ${lot.restantes} suivantes n’ont pas été envoyées`} : `
      + 'relancez la suppression une fois le réseau revenu.'
  return `${accorderLeGroupe(supprimees, 'pièce[s] supprimée[s]')} sur ${lot.total}. `
    + phraseTranchee(lot.issue, lot.fichiers, lot.total === 1 ? 'la pièce' : 'la pièce en cours')
    + suivantes
    + (lot.refus.length > 0 ? ` Avant la coupure, ${accorderLeGroupe(lot.refus.length, 'refus')} : ${lot.refus[0]}` : '')
}
