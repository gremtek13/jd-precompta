import { porteUnNumeroDeSecuriteSociale } from './numeroDeSecuriteSociale'
import type { BordereauDepose, SansTexteLu, TexteLuDUnDepot } from './bordereauxDeposes'

// LES DOCUMENTS DÉJÀ DÉPOSÉS QUI PORTENT UN NUMÉRO DE SÉCURITÉ SOCIALE (PATIENT-DOC-Q1 (A), la limite « les pièces déjà
// déposées », préparée le 24/12/2026 derrière le drapeau baissé de lib/numerosDeSecuriteSocialeDrapeau.ts). Le refus à la lecture
// arrête ce qui arrive ; ce qui est arrivé AVANT lui reste — une feuille de soins, une ordonnance, un décompte, dont le texte lu
// (`piece_textes_ocr`) porte un numéro d'inscription au répertoire à clé juste, dans un dossier qui n'est pas hébergé pour des
// données de santé (RGPD.md § 8.7).
//
// LE MODÈLE EXACT DES BORDEREAUX DÉJÀ DÉPOSÉS (lib/bordereauxDeposes.ts, BOR6T-Q2 (A)) : une attention de la Vue d'ensemble, côté
// cabinet seulement, jamais un préalable de la validation ; cherchée d'un clic, jamais à l'ouverture ; chaque pièce ou document
// nommé par sa DATE DE DÉPÔT et rien d'autre — ni le numéro, ni un extrait du texte, ni le nom du fichier, ni un tiers — ; sa
// fiche ouverte par lib/ficheDemandee.ts, où la suppression reste le geste existant, confirmé : rien n'est supprimé d'ici. La
// lecture est celle des bordereaux (`chercherParLeTexte`, lib/bordereauxDeposesLecture.ts) : une seule lecture partielle, et rien
// ne se conclut.
//
// LE JUGEMENT est `porteUnNumeroDeSecuriteSociale` (lib/numeroDeSecuriteSociale.ts, la règle du refus), jamais recopié, sur les
// lignes du texte telles qu'`extract-piece` les a jointes. Le texte n'entre que dans ce jugement : rien n'en sort qu'un identifiant.
//
// CE QU'ELLE NE DIT PAS : le numéro du praticien lui-même se reconnaît comme un autre (ses appels de cotisations, s'ils le portent,
// ses attestations d'indemnités journalières, ses bulletins) — la carte le dit, et le cabinet juge à la fiche (PATIENT-DOC-Q2) ;
// un document dont la lecture n'a pas vu le numéro (écrit à la main, coupé) ; un document sans texte lu, compté à part.

/**
 * Le tri que la BASE fait avant d'envoyer un texte (PostgREST, `match`, une expression POSIX) : un premier caractère 1, 2, 7 ou 8,
 * douze caractères parmi les chiffres, « A » et « B », chacun précédé d'au plus un séparateur, puis un premier chiffre de clé
 * après au plus trois séparateurs. Un SUR-ensemble de ce que `porteUnNumeroDeSecuriteSociale` reconnaît : ses quatre dispositions
 * ne mettent jamais plus d'un caractère entre deux caractères du corps (le bloc, aucun ; les sept groupes et les cases, une espace,
 * un point ou un tiret, la normalisation ne changeant qu'un caractère en un autre), ni plus de trois avant la clé
 * (`AVANT_LA_CLE`). Un IBAN, une longue référence passent le tri et ne se reconnaissent pas : le navigateur juge chaque candidat.
 * numerosDeSecuriteSocialeDeposes.test.ts éprouve le sur-ensemble sur chaque disposition.
 */
export const PREFILTRE_DES_NUMEROS_DE_SECURITE_SOCIALE = '[1278]([^0-9a-zA-Z]?[0-9AB]){12}[^0-9a-zA-Z]{0,3}[0-9]'

/** Les pièces et les documents dont le texte lu porte un numéro de sécurité sociale. Rend des identifiants, jamais un texte. */
export function ciblesDesNumerosDeSecuriteSociale(textes: readonly TexteLuDUnDepot[]): { pieces: string[]; documents: string[] } {
  const pieces = new Set<string>()
  const documents = new Set<string>()
  for (const { piece_id, document_id, texte } of textes) {
    if (!texte || !porteUnNumeroDeSecuriteSociale(texte.split('\n'))) continue
    if (piece_id) pieces.add(piece_id)
    else if (document_id) documents.add(document_id)
  }
  return { pieces: [...pieces], documents: [...documents] }
}

/** Ce que rend la recherche. `incomplete` : un texte ou une ligne n'a pas pu être lu en entier — rien ne se conclut. */
export type RechercheDesNumerosDeSecuriteSociale =
  | { readonly etat: 'trouves'; readonly dossierId: string; readonly depots: readonly BordereauDepose[]; readonly sansTexte: SansTexteLu }
  | { readonly etat: 'incomplete'; readonly dossierId: string; readonly motif: string }

/** Le nombre du point : les dépôts trouvés par une recherche finie, pour ce dossier ; zéro sinon (pas cherché, ou muette). */
export function nombreDeNumerosDeSecuriteSocialeDeposes(recherche: RechercheDesNumerosDeSecuriteSociale | null): number {
  return recherche?.etat === 'trouves' ? recherche.depots.length : 0
}

/** Où mène le point : Justificatifs dès qu'une pièce en est, Documents administratifs sinon. */
export function cibleDesNumerosDeSecuriteSociale(recherche: RechercheDesNumerosDeSecuriteSociale | null): 'pieces' | 'documents' {
  if (recherche?.etat !== 'trouves' || recherche.depots.length === 0) return 'pieces'
  return recherche.depots.some((d) => d.type === 'piece') ? 'pieces' : 'documents'
}

// Le nom d'un dépôt reconnu : `nomDuBordereau` (lib/bordereauxDeposes.ts), la date de dépôt seule, jamais recopié.

// ── Les mots du point et de la carte ─────────────────────────────────────────────────────────────────────────────────────

export const LIBELLE_NUMEROS_DE_SECURITE_SOCIALE_DEPOSES = 'pièce[s] ou document[s] déjà au dossier dont le texte lu porte un '
  + 'numéro de sécurité sociale — peut-être des données de santé, que le dossier n’a pas à garder'

export const DETAIL_DES_NUMEROS_DE_SECURITE_SOCIALE_DEPOSES = 'La carte « Numéros de sécurité sociale déjà déposés » les nomme par '
  + 'leur date de dépôt et ouvre la fiche de chacun : la suppression s’y fait, confirmée. Un document du praticien à son propre '
  + 'nom (appel de cotisations, indemnités journalières) porte aussi son numéro : à vous de juger, à sa fiche.'

export const TITRE_DE_LA_CARTE_DES_NUMEROS = 'Numéros de sécurité sociale déjà déposés'

export const PRESENTATION_DE_LA_RECHERCHE_DES_NUMEROS = 'La recherche lit, sur cet ordinateur, le texte des pièces et des '
  + 'documents du dossier et nomme ceux qui portent un numéro de sécurité sociale — celui d’un patient, ou celui du praticien sur '
  + 'ses propres documents ; elle ne montre jamais le numéro, et rien n’est supprimé sans vous.'

export const BOUTON_CHERCHER_LES_NUMEROS = 'Chercher les numéros de sécurité sociale déjà déposés'

/** La phrase d'une recherche finie. */
export function phraseDeLaRechercheDesNumeros(recherche: RechercheDesNumerosDeSecuriteSociale): string {
  if (recherche.etat === 'incomplete') {
    return `La recherche n’a pas pu tout lire (${recherche.motif}) : rien ne se conclut, ni qu’il y a de tels documents au `
      + 'dossier, ni qu’il n’y en a pas. Cherchez de nouveau.'
  }
  const n = recherche.depots.length
  if (n === 0) return 'Aucune pièce ni aucun document lu du dossier ne porte un numéro de sécurité sociale.'
  return n === 1
    ? 'Celui-ci porte un numéro de sécurité sociale : ouvrez sa fiche pour le juger, et le supprimer après confirmation.'
    : `Ces ${n} portent un numéro de sécurité sociale : ouvrez la fiche de chacun pour le juger, et le supprimer après confirmation.`
}
