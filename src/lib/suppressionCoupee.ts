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
//
// LE DOCUMENT AUSSI (12/12/2026) : l'onglet Documents administratifs disait encore « peut-être supprimé » sans rien retirer. La
// règle est la même ; seuls les mots changent (un jeu par sorte, comme `lib/bilanSuppression.ts`) — et les phrases des pièces
// restent à l'octet celles d'hier (suppressionCoupee.test.ts les garde).

/** Ce que la relecture de la liste a rendu des lignes du dossier (pièces ou documents) : leurs identifiants, et si elle est revenue
 * en entier. */
export interface LignesRelues {
  complete: boolean
  ids: readonly string[]
}

/** Le nom d'hier, celui des pièces. */
export type PiecesRelues = LignesRelues

/** Ce qu'une relecture a rendu, s'il a la forme de `LignesRelues` ; nul sinon (un appelant qui ne rend rien, ou autre chose). */
export function commePiecesRelues(rendu: unknown): LignesRelues | null {
  if (rendu === null || typeof rendu !== 'object') return null
  const { complete, ids } = rendu as { complete?: unknown; ids?: unknown }
  return typeof complete === 'boolean' && Array.isArray(ids) && ids.every((id) => typeof id === 'string') ? { complete, ids } : null
}

export type IssueDeLaSuppressionCoupee = 'supprimee' | 'restee' | 'inconnue'

/** L'issue d'une suppression coupée, d'après la liste relue après la coupure (nulle : la relecture a échoué). */
export function issueDeLaSuppressionCoupee(id: string, relue: LignesRelues | null): IssueDeLaSuppressionCoupee {
  if (relue === null || !relue.complete) return 'inconnue'
  return relue.ids.includes(id) ? 'restee' : 'supprimee'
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

/** Les mots d'une sorte de ligne : ce qu'on supprime, son accord, et ce qu'on dit de ses fichiers et des suivantes d'un lot. */
interface MotsDeLaSuppressionCoupee {
  /** « la pièce » / « le document », puis la même en cours d'un lot. */
  la: string
  laEnCours: string
  /** Le pronom et le participe accordés. */
  elle: string
  supprimee: string
  /** Le gabarit de `accorderLeGroupe`. */
  groupe: string
  /** Ce qu'on dit des fichiers d'une ligne restée. */
  aucunFichierTouche: string
  /** Les suivantes d'un lot non envoyées : en minuscule (dans une phrase), puis une seule, puis plusieurs. */
  suivantesNonEnvoyees: string
  laSuivante: string
  lesSuivantes: (n: number) => string
}

const MOTS_DE_LA_PIECE: MotsDeLaSuppressionCoupee = {
  la: 'la pièce', laEnCours: 'la pièce en cours', elle: 'elle', supprimee: 'supprimée', groupe: 'pièce[s] supprimée[s]',
  aucunFichierTouche: 'aucun de ses fichiers n’a été touché',
  suivantesNonEnvoyees: 'les suivantes n’ont pas été envoyées',
  laSuivante: 'La suivante n’a pas été envoyée',
  lesSuivantes: (n) => `Les ${n} suivantes n’ont pas été envoyées`,
}

const MOTS_DU_DOCUMENT: MotsDeLaSuppressionCoupee = {
  la: 'le document', laEnCours: 'le document en cours', elle: 'il', supprimee: 'supprimé', groupe: 'document[s] supprimé[s]',
  aucunFichierTouche: 'son fichier n’a pas été touché',
  suivantesNonEnvoyees: 'les suivants n’ont pas été envoyés',
  laSuivante: 'Le suivant n’a pas été envoyé',
  lesSuivantes: (n) => `Les ${n} suivants n’ont pas été envoyés`,
}

/** « Peut-être supprimée » : `la` désigne la ligne, `suite` ajoute ce qu'il en est des suivantes d'un lot. */
function phraseInconnue(mots: MotsDeLaSuppressionCoupee, la: string, suite: string): string {
  return `${CONNEXION_COUPEE_EN_TETE} avant la réponse : ${la} est peut-être ${mots.supprimee}, et son fichier, dans ce cas, `
    + `resté au stockage${suite}. Relisez la liste une fois le réseau revenu, avant de recommencer.`
}

/** La phrase d'hier, quand rien ne tranche : la pièce est peut-être supprimée. */
export const PHRASE_DE_L_ISSUE_INCONNUE = phraseInconnue(MOTS_DE_LA_PIECE, 'la pièce', '')

/** La phrase d'hier de l'onglet Documents administratifs, quand rien ne tranche : le document est peut-être supprimé. */
export const PHRASE_DE_L_ISSUE_INCONNUE_D_UN_DOCUMENT = phraseInconnue(MOTS_DU_DOCUMENT, 'le document', '')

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

/** La phrase tranchée sur une ligne, désignée par `la` (« la pièce », « le document en cours »…). */
function phraseTranchee(
  mots: MotsDeLaSuppressionCoupee, issue: 'supprimee' | 'restee', fichiers: FichiersDeLaSuppressionCoupee | null, la: string,
): string {
  if (issue === 'restee') {
    return `${MAIS} montre encore ${la} : ${mots.elle} n’a pas été ${mots.supprimee}, et ${mots.aucunFichierTouche}.`
  }
  return `${MAIS} ne montre plus ${la} : ${mots.elle} est ${mots.supprimee}.${fichiers === null ? '' : phraseDesFichiers(fichiers)}`
}

function phraseDUneSuppression(
  mots: MotsDeLaSuppressionCoupee, issue: IssueDeLaSuppressionCoupee, fichiers: FichiersDeLaSuppressionCoupee | null,
): string {
  if (issue === 'inconnue') return phraseInconnue(mots, mots.la, '')
  const tranchee = phraseTranchee(mots, issue, fichiers, mots.la)
  return issue === 'restee' ? `${tranchee} Vous pouvez recommencer une fois le réseau revenu.` : tranchee
}

/** Ce que la fiche d'une pièce dit d'une suppression coupée, une fois la liste relue (`fichiers` : ce qu'il en est advenu). */
export function phraseDeLaSuppressionCoupee(issue: IssueDeLaSuppressionCoupee, fichiers: FichiersDeLaSuppressionCoupee | null): string {
  return phraseDUneSuppression(MOTS_DE_LA_PIECE, issue, fichiers)
}

/** Ce que l'onglet Documents administratifs dit de la suppression coupée d'UN document, une fois la liste relue. */
export function phraseDeLaSuppressionCoupeeDUnDocument(
  issue: IssueDeLaSuppressionCoupee, fichiers: FichiersDeLaSuppressionCoupee | null,
): string {
  return phraseDUneSuppression(MOTS_DU_DOCUMENT, issue, fichiers)
}

/** Une suppression en lot arrêtée par une coupure sur l'une de ses lignes (pièces ou documents). */
export interface LotCoupe {
  issue: IssueDeLaSuppressionCoupee
  fichiers: FichiersDeLaSuppressionCoupee | null
  /** Les lignes que la base a rendues supprimées avant la coupure. */
  supprimeesAvant: number
  /** Les lignes que le lot demandait. */
  total: number
  /** Celles qui n'ont pas été envoyées, après la ligne coupée. */
  restantes: number
  /** Les raisons des lignes refusées avant la coupure, une par ligne. */
  refus: readonly string[]
}

function phraseDUnLotCoupe(mots: MotsDeLaSuppressionCoupee, lot: LotCoupe): string {
  if (lot.issue === 'inconnue') {
    // La phrase d'hier, à l'octet (relecture adverse du 12/12/2026).
    const peutEtre = lot.total === 1 ? phraseInconnue(mots, mots.la, '')
      : phraseInconnue(mots, mots.laEnCours, ` ; ${mots.suivantesNonEnvoyees}`)
    return `${accorderLeGroupe(lot.supprimeesAvant, mots.groupe)} sur ${lot.total} avant la coupure. ${peutEtre}`
      + (lot.refus.length > 0 ? ` Avant elle, ${accorderLeGroupe(lot.refus.length, 'refus')} : ${lot.refus[0]}` : '')
  }
  const supprimees = lot.supprimeesAvant + (lot.issue === 'supprimee' ? 1 : 0)
  const suivantes = lot.restantes <= 0 ? (lot.issue === 'restee' ? ' Vous pouvez recommencer une fois le réseau revenu.' : '')
    : ` ${lot.restantes === 1 ? mots.laSuivante : mots.lesSuivantes(lot.restantes)} : `
      + 'relancez la suppression une fois le réseau revenu.'
  return `${accorderLeGroupe(supprimees, mots.groupe)} sur ${lot.total}. `
    + phraseTranchee(mots, lot.issue, lot.fichiers, lot.total === 1 ? mots.la : mots.laEnCours)
    + suivantes
    + (lot.refus.length > 0 ? ` Avant la coupure, ${accorderLeGroupe(lot.refus.length, 'refus')} : ${lot.refus[0]}` : '')
}

/** Le bilan d'une suppression de pièces en lot arrêtée par une coupure, une fois la liste relue. */
export function phraseDuLotCoupe(lot: LotCoupe): string {
  return phraseDUnLotCoupe(MOTS_DE_LA_PIECE, lot)
}

/** Le même, pour une sélection de documents (onglet Documents administratifs). */
export function phraseDuLotDeDocumentsCoupe(lot: LotCoupe): string {
  return phraseDUnLotCoupe(MOTS_DU_DOCUMENT, lot)
}
