import { numeroTvaFrancais, sirenValide, siretValide } from './factureCii'
import { formatDate } from './format'
import { accorderLeGroupe } from './pluriel'
import type { Source, TypePiece } from './types'

// FE-007 : UNE FACTURE D'UN FOURNISSEUR ÉTABLI EN FRANCE REÇUE HORS DE LA PLATEFORME DEPUIS LE 1ER SEPTEMBRE 2026 (référentiel des
// règles, comparaison n° 2, « À produire d'abord », rang 02). Depuis cette date, tout assujetti REÇOIT ses factures de fournisseurs
// assujettis établis en France par une plateforme agréée (CGI, art. 289 bis ; loi n° 2023-1322, art. 91 ; calendrier rappelé par
// lib/statutTva.ts) ; l'ÉMISSION, elle, n'est due qu'au 1er septembre 2026 pour les grandes entreprises et les ETI, au 1er
// septembre 2027 pour les PME et les micro-entreprises. Un petit fournisseur envoie donc encore légitimement un PDF jusqu'en 2027 :
// rien ici ne sait la taille d'un fournisseur, et le point n'est jamais qu'une ATTENTION, jamais un préalable de la validation.
//
// NE COMPTE QUE CE QUI EST LU. Une pièce d'achat déposée ou reçue par e-mail (source `upload` ou `email`, jamais `superpdp` ni
// `plateforme`), datée du 1er septembre 2026 ou après, ne se compte que si son texte lu (`piece_textes_ocr`) porte l'identité d'une
// entreprise française autre que celle du dossier : un numéro de TVA intracommunautaire FR dont la clé est celle de son SIREN
// (`numeroTvaFrancais`), ou un SIREN ou un SIRET précédé de son nom (SIREN, SIRET, RCS) et valide par sa clé (`sirenValide`,
// `siretValide`). Sans un tel signal — un ticket, un fournisseur établi hors de France, un texte non lu —, la pièce ne se compte pas.
// Le texte n'entre que dans ce jugement : rien de lui ne sort d'ici, que des identifiants et des dates.
//
// À LA DEMANDE, COMME LES BORDEREAUX DÉJÀ DÉPOSÉS (lib/bordereauxDeposes.ts) : la recherche lit des textes, elle part d'un clic.
// AU SOCLE : l'obligation de facture électronique est du socle (OPT3-Q2 (A)), et le point mène à Justificatifs, du socle.

/** Le premier jour où tout assujetti reçoit ses factures par une plateforme agréée. */
export const DEBUT_DE_LA_RECEPTION_OBLIGATOIRE = '2026-09-01'
/** Le premier jour où les PME et les micro-entreprises émettent leurs factures par une plateforme agréée. */
export const DEBUT_DE_L_EMISSION_DES_PME = '2027-09-01'

/** Les sources d'une pièce qui est arrivée par une plateforme agréée. */
const SOURCES_DE_LA_PLATEFORME: ReadonlySet<Source> = new Set<Source>(['superpdp', 'plateforme'])

/** Ce que la recherche lit d'une pièce : rien de ce qu'elle dit, ni tiers ni montant. */
export interface PieceExaminee {
  id: string
  source: Source
  type_piece: TypePiece
  date_piece: string | null
}

/** Une pièce d'achat datée depuis le début de la réception obligatoire, arrivée hors de la plateforme. */
export function estExaminee(p: PieceExaminee): boolean {
  return p.type_piece === 'achat' && p.date_piece !== null && p.date_piece >= DEBUT_DE_LA_RECEPTION_OBLIGATOIRE
    && !SOURCES_DE_LA_PLATEFORME.has(p.source)
}

/** Ce qui dit, dans le texte lu, que le fournisseur est une entreprise établie en France. */
export type SignalDuFournisseur = 'tva_fr' | 'siren'

const TVA_FR = /\bFR\s?(\d{2})\s?(\d{3})\s?(\d{3})\s?(\d{3})\b/g
const SIREN_NOMME = /\b(?:SIRET|SIREN|RCS)\b[^0-9\n]{0,30}((?:\d[ .]?){8,13}\d)/gi

/**
 * Le signal d'un fournisseur établi en France, lu dans le texte d'une pièce, ou rien. `sirenDuDossier` : le SIREN du dossier (le
 * client, qui figure sur la facture comme acheteur), jamais pris pour celui du fournisseur ; nul, aucun identifiant n'est écarté.
 */
export function signalDuFournisseur(texte: string, sirenDuDossier: string | null): SignalDuFournisseur | null {
  const majuscules = texte.toUpperCase()
  for (const m of majuscules.matchAll(TVA_FR)) {
    const siren = `${m[2]}${m[3]}${m[4]}`
    if (siren !== sirenDuDossier && sirenValide(siren) && numeroTvaFrancais(siren) === `FR${m[1]}${siren}`) return 'tva_fr'
  }
  for (const m of texte.matchAll(SIREN_NOMME)) {
    const chiffres = m[1].replace(/[ .]/g, '')
    const siren = chiffres.length === 14 && siretValide(chiffres) ? chiffres.slice(0, 9)
      : chiffres.length === 9 && sirenValide(chiffres) ? chiffres : null
    if (siren !== null && siren !== sirenDuDossier) return 'siren'
  }
  return null
}

/** Une facture reçue hors de la plateforme : son identifiant, sa date, son signal — jamais un nom ni un texte. */
export interface FactureHorsPlateforme {
  readonly id: string
  readonly datePiece: string
  readonly signal: SignalDuFournisseur
}

/** Un texte lu, tel que la base le rend. */
export interface TexteLuDUnePiece { piece_id: string | null; texte: string | null }

/**
 * Les factures reçues hors de la plateforme parmi les pièces examinées, et combien d'examinées n'ont aucun texte lu. Sur des
 * listes lues EN ENTIER : sinon l'appelant ne conclut rien.
 */
export function facturesHorsPlateforme(
  pieces: readonly PieceExaminee[], textes: readonly TexteLuDUnePiece[], sirenDuDossier: string | null,
): { factures: FactureHorsPlateforme[]; sansTexte: number } {
  const textesParPiece = new Map<string, string[]>()
  for (const t of textes) {
    if (t.piece_id === null || t.texte === null) continue
    const liste = textesParPiece.get(t.piece_id)
    if (liste) liste.push(t.texte)
    else textesParPiece.set(t.piece_id, [t.texte])
  }
  const factures: FactureHorsPlateforme[] = []
  let sansTexte = 0
  for (const p of pieces) {
    if (!estExaminee(p) || p.date_piece === null) continue
    const lus = textesParPiece.get(p.id)
    if (!lus) { sansTexte++; continue }
    const signal = lus.map((t) => signalDuFournisseur(t, sirenDuDossier)).find((s) => s !== null) ?? null
    if (signal !== null) factures.push({ id: p.id, datePiece: p.date_piece, signal })
  }
  factures.sort((a, b) => (a.datePiece < b.datePiece ? -1 : a.datePiece > b.datePiece ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  return { factures, sansTexte }
}

/** Ce que rend la recherche. `incomplete` : une lecture n'a pas été entière — rien ne se conclut. */
export type RechercheHorsPlateforme =
  | { readonly etat: 'trouvees'; readonly dossierId: string; readonly factures: readonly FactureHorsPlateforme[]; readonly sansTexte: number }
  | { readonly etat: 'incomplete'; readonly dossierId: string; readonly motif: string }

/** Le nombre du point : les factures d'une recherche finie ; zéro sinon (pas cherché, ou muette). */
export function nombreDeFacturesHorsPlateforme(recherche: RechercheHorsPlateforme | null): number {
  return recherche?.etat === 'trouvees' ? recherche.factures.length : 0
}

/** Les dates des factures trouvées, pour l'exercice où le point mène. */
export function datesDesFacturesHorsPlateforme(recherche: RechercheHorsPlateforme | null): string[] {
  return recherche?.etat === 'trouvees' ? recherche.factures.map((f) => f.datePiece) : []
}

// ── Les mots ────────────────────────────────────────────────────────────────────────────────────────────────────────

export const LIBELLE_FACTURES_HORS_PLATEFORME = 'facture[s] d’achat d’un fournisseur établi en France reçue[s] hors de la '
  + 'plateforme agréée depuis le 01/09/2026'

export const DETAIL_DES_FACTURES_HORS_PLATEFORME = 'Depuis le 01/09/2026, le dossier reçoit par sa plateforme agréée les '
  + 'factures de ses fournisseurs assujettis établis en France. Des cas restent légitimes : jusqu’au 01/09/2027, une PME ou '
  + 'une micro-entreprise n’a pas encore l’obligation d’émettre par une plateforme et peut envoyer un PDF ; l’application ne '
  + 'connaît pas la taille du fournisseur. À vérifier avec le client.'

export const TITRE_DE_LA_CARTE_HORS_PLATEFORME = 'Factures d’achat reçues hors de la plateforme'

export const PRESENTATION_DE_LA_RECHERCHE_HORS_PLATEFORME = 'Cette recherche lit, sur cet ordinateur, le texte des pièces d’achat '
  + 'datées depuis le 01/09/2026 qui ne sont pas arrivées par la plateforme agréée, et nomme celles qui portent le SIREN ou le '
  + 'numéro de TVA d’une entreprise établie en France ; une pièce sans ce signal ne se compte pas.'

export const BOUTON_CHERCHER_HORS_PLATEFORME = 'Chercher les factures reçues hors de la plateforme'

/** « Pièce du 12/10/2026 — numéro de TVA français lu » : la date de la pièce et le signal, jamais le fournisseur. */
export function nomDeLaFacture(f: Pick<FactureHorsPlateforme, 'datePiece' | 'signal'>): string {
  const signal = f.signal === 'tva_fr' ? 'numéro de TVA français lu' : 'SIREN ou SIRET lu'
  const legitime = f.datePiece < DEBUT_DE_L_EMISSION_DES_PME ? ', peut-être légitime avant le 01/09/2027' : ''
  return `Pièce du ${formatDate(f.datePiece)} — ${signal}${legitime}`
}

/** La phrase d'une recherche finie. */
export function phraseDeLaRechercheHorsPlateforme(recherche: RechercheHorsPlateforme): string {
  if (recherche.etat === 'incomplete') {
    return `La recherche n’a pas pu tout lire (${recherche.motif}) : rien ne se conclut. Cherchez de nouveau.`
  }
  const n = recherche.factures.length
  if (n === 0) return 'Aucune pièce d’achat lue depuis le 01/09/2026 ne porte l’identité d’un fournisseur établi en France reçu hors de la plateforme.'
  return `${accorderLeGroupe(n, 'pièce[s] d’achat reçue[s] hors de la plateforme [porte|portent]')} l’identité d’un fournisseur `
    + 'établi en France. Un fournisseur en franchise ou une PME peut encore envoyer un PDF jusqu’au 01/09/2027.'
}

/** Ce que la recherche n'a pas pu examiner, dit après elle et seulement s'il y en a. */
export function phraseDesPiecesSansTexte(recherche: RechercheHorsPlateforme | null): string | null {
  if (recherche?.etat !== 'trouvees' || recherche.sansTexte === 0) return null
  return `${accorderLeGroupe(recherche.sansTexte, 'pièce[s] d’achat sans texte lu [n’a|n’ont] pas pu être examinée[s]')}.`
}
