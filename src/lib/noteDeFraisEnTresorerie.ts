// LA NOTE DE FRAIS DE L'EXPLOITANT EN TRÉSORERIE N'EST LE JUSTIFICATIF D'AUCUN MOUVEMENT (conception 58, § 2.1 ; lot L1,
// 17/11/2026).
//
// Ce que l'exploitant paie de sa poche s'écrit, en trésorerie, charge face au compte de l'exploitant, à la date de la note
// (`ligneContrepartieDirigeant`, lib/ecritures.ts) : la dépense est « effectivement acquittée » ce jour-là, par lui (CGI,
// art. 93, 1). Le virement du compte professionnel qui le rembourse ensuite n'est pas le paiement de la dépense : c'est un
// prélèvement de l'exploitant, un mouvement personnel (lib/virementPersonnel.ts). Rapprochée de ce virement, la note perdait sa
// part « note de frais » et sa charge tombait à la date du REMBOURSEMENT — l'exercice suivant pour une dépense de décembre
// remboursée en janvier.
//
// D'où, en trésorerie seulement : une pièce « note de frais » n'est ni proposée ni acceptée comme justificatif d'un mouvement
// du relevé (`horsDesNotesDeLExploitant`, `refusNoteDeFraisAuReleve`) ; le débit du même montant qu'une note se propose en
// mouvement personnel (`notesRembourseesPeutEtre`, dans les quatre-vingt-douze jours qui suivent la note, NDF-Q1) et n'entre dans
// aucun lot des règles ; un rapprochement déjà fait se dit dans la Vue d'ensemble, en attention, sans rien réécrire (`notesDeFraisRapprochees`). En engagement rien ne change : la
// dette au dirigeant passe par le compte choisi, et son règlement par la banque. Les notes de frais d'un SALARIÉ (chantier B7,
// la table `notes_de_frais`, au 421) ne sont pas des pièces : ce module ne les voit pas.
import { JOURS_TOLERANCE, piecesEnFaceDansLaFenetre } from './appariementBanque'
import type { FacturesSources } from './facturesSources'
import { formatDate, formatMoney } from './format'
import { partageDansLesMoteurs, type PartsPersonnelles } from './partsPersonnellesDesMoteurs'
import { accorder } from './pluriel'
import { estParLeReleve, type PaiementDePiece, type PaiementsDesPieces } from './rattachement'
import type { LigneBancaire, ModeComptable, Piece } from './types'

/** La pièce est-elle une note de frais de l'exploitant tenue en trésorerie ? */
export function estNoteDeLExploitant(piece: Pick<Piece, 'type_piece'>, mode: ModeComptable): boolean {
  return mode === 'tresorerie' && piece.type_piece === 'note_frais'
}

/** Les pièces qui peuvent justifier un mouvement du relevé : toutes, moins les notes de frais de l'exploitant en trésorerie. */
export function horsDesNotesDeLExploitant<P extends Pick<Piece, 'type_piece'>>(pieces: readonly P[], mode: ModeComptable): P[] {
  return pieces.filter((p) => !estNoteDeLExploitant(p, mode))
}

// LA PIÈCE QUE PLUS AUCUN PAIEMENT NE RÈGLE, EN TRÉSORERIE (GEN-Q3 (A) ; `rendreAuxDatesDeFacture`, lib/contrepartieBanque.ts) :
// son écriture se RETIRE — elle attend son paiement (`attendSonPaiement`, lib/ecritures.ts) —, sauf la note de frais de
// l'exploitant qui garde une ligne à son compte, écrite face à lui : elle est rendue à sa date. Le TYPE de la pièce décide
// d'abord, et la ligne à l'exploitant ensuite : depuis PARTND (299), la part personnelle d'un ACHAT s'écrit elle aussi au compte de
// l'exploitant, et la seule ligne à ce compte faisait passer l'achat pour une note de frais (relecture du 24/12/2026).
// `lignesALExploitant` : le compte que la base a rendu des lignes de la pièce à ce compte — lu pour une note de frais seule ;
// nul (non rendu), la note est redatée, du côté prudent d'hier.
export function ecritureRedateeSansPaiement(
  piece: Pick<Piece, 'type_piece'>, mode: ModeComptable, lignesALExploitant: number | null,
): boolean {
  return estNoteDeLExploitant(piece, mode) && lignesALExploitant !== 0
}

export const REFUS_NOTE_DE_FRAIS_AU_RELEVE = 'En trésorerie, une note de frais de l’exploitant ne se rapproche d’aucun mouvement : '
  + 'elle compte à sa date, face au compte de l’exploitant, et le virement qui la rembourse se classe en mouvement personnel.'

/** Le refus d'associer cette pièce à un mouvement du relevé, ou rien. Une pièce non lue ne se refuse pas ici. */
export function refusNoteDeFraisAuReleve(piece: Pick<Piece, 'type_piece'> | null | undefined, mode: ModeComptable): string | null {
  return piece && estNoteDeLExploitant(piece, mode) ? REFUS_NOTE_DE_FRAIS_AU_RELEVE : null
}

// LA FENÊTRE D'UN REMBOURSEMENT POSSIBLE (NDF-Q1, option (A), tranchée en autonomie sur la recommandation à la demande du
// cabinet du 30/11/2026). Elle était celle de l'appariement des pièces (`JOURS_TOLERANCE`, sept jours autour de la note) : la
// répétition d'une année (quatrième passe) a montré la note de juin remboursée le 25, à plus de sept jours ; une règle qui
// désignait le libellé du virement l'affectait en lot à une charge, et la dépense comptait deux fois dans la 2035 — la note à sa
// date, le débit à la sienne —, sans que rien ne le dise. Un exploitant se rembourse quand il y pense : la fenêtre court donc
// sur les quatre-vingt-douze jours qui SUIVENT la note (un trimestre). Avant la note, elle garde
// les sept jours d'hier : une note établie après coup (le virement du 28, la note rédigée le 30) est un cas réel, et la fenêtre
// est celle qui RETIENT un lot — un faux positif coûte un clic, un faux négatif compte la dépense deux fois. L'appariement des
// PIÈCES garde ses sept jours (`JOURS_TOLERANCE`, lib/appariementBanque.ts) : ce qui suit ne propose aucun rapprochement.
/** Les jours qui suivent la note, dans lesquels un débit du même montant la rembourse peut-être. */
export const JOURS_DU_REMBOURSEMENT_APRES_LA_NOTE = 92
/** Les jours qui précèdent la note : ceux de l'appariement, ni plus ni moins (une note rédigée après le virement). */
export const JOURS_DU_REMBOURSEMENT_AVANT_LA_NOTE = JOURS_TOLERANCE

/**
 * Les notes de frais de l'exploitant que ce DÉBIT rembourse peut-être : du même montant, datées de quatre-vingt-douze jours au
 * plus avant lui (sept au plus après lui), pas encore rapprochées, la plus proche du mouvement d'abord. Aucune sur un crédit,
 * en engagement, ni sur l'exemplaire d'une facture source. La fiche nomme la première et propose le mouvement personnel ; le
 * lot des règles retient le mouvement.
 *
 * Une note déjà remboursée par un mouvement personnel le reste ici tant que la fenêtre court : ce virement ne cite aucune pièce,
 * rien ne dit laquelle il a remboursée, et un second débit du même montant est retenu à son tour (le côté sûr : un clic).
 */
export function notesRembourseesPeutEtre(
  ligne: LigneBancaire,
  pieces: readonly Piece[],
  dejaRapprochees: ReadonlySet<string>,
  sources: FacturesSources,
  mode: ModeComptable,
): Piece[] {
  if (mode !== 'tresorerie' || ligne.montant >= 0) return []
  // Le type d'abord, le moins cher : le lot pose la question pour chaque débit qu'une règle désigne, sur toutes les pièces.
  const notes = pieces.filter((p) => estNoteDeLExploitant(p, mode))
  if (notes.length === 0) return []
  return piecesEnFaceDansLaFenetre(ligne, notes, dejaRapprochees, sources, {
    // La note datée au plus quatre-vingt-douze jours AVANT le débit, au plus sept APRÈS lui.
    avantLeMouvement: JOURS_DU_REMBOURSEMENT_APRES_LA_NOTE, apresLeMouvement: JOURS_DU_REMBOURSEMENT_AVANT_LA_NOTE,
  })
}

export const RAISON_REMBOURSEMENT_D_UNE_NOTE = 'Une note de frais de l’exploitant du même montant est peut-être remboursée par ce '
  + 'mouvement : à classer en mouvement personnel, pas à affecter — la dépense compterait deux fois.'

/** La phrase de la fiche d'un mouvement devant la note qu'il rembourse peut-être. */
export function phraseDuRemboursementDUneNote(note: Pick<Piece, 'date_piece' | 'montant_ttc'>): string {
  return `Une note de frais de l’exploitant du ${formatDate(note.date_piece)}, de ${formatMoney(note.montant_ttc)}, est peut-être `
    + 'remboursée par ce mouvement. En trésorerie, elle compte à sa date, face au compte de l’exploitant : son remboursement '
    + 'est un prélèvement de l’exploitant, à classer en mouvement personnel, jamais son paiement.'
}

/** Une note de frais de l'exploitant déjà rapprochée d'un mouvement du relevé (ou d'une part d'un virement groupé). */
export interface NoteRapprochee {
  piece: Piece
  /** Les dates des mouvements qui la paient, triées. */
  datesDesMouvements: string[]
}

/**
 * Les notes de frais de l'exploitant qu'un ancien rapprochement fait payer par le relevé, en trésorerie : leur charge compte à
 * la date du remboursement, pas à la leur. Un mouvement d'un exercice validé est figé avec lui : la note ne se dit que si l'un
 * de ses mouvements au moins est d'un exercice ouvert.
 */
export function notesDeFraisRapprochees(
  pieces: readonly Piece[],
  paiements: PaiementsDesPieces,
  mode: ModeComptable,
  anneesValidees: readonly number[],
): NoteRapprochee[] {
  if (mode !== 'tresorerie') return []
  return pieces.flatMap((piece) => {
    if (!estNoteDeLExploitant(piece, mode)) return []
    const dates = (paiements.get(piece.id) ?? []).filter(estParLeReleve).map((p) => p.date).sort()
    if (!dates.some((d) => !anneesValidees.includes(Number(d.slice(0, 4))))) return []
    return [{ piece, datesDesMouvements: dates }]
  })
}

export const LIBELLE_NOTES_RAPPROCHEES = 'note[s] de frais de l’exploitant rapprochée[s] d’un mouvement du relevé — en trésorerie, '
  + 'la dépense compte à la date de la note, et son remboursement est un mouvement personnel'

export function detailDesNotesRapprochees(notes: readonly NoteRapprochee[]): string | undefined {
  if (notes.length === 0) return undefined
  const lignes = notes.slice(0, 5).map((n) =>
    `la note du ${formatDate(n.piece.date_piece)} (${formatMoney(n.piece.montant_ttc)}), payée par le mouvement du `
    + n.datesDesMouvements.map((d) => formatDate(d)).join(' et du '))
  return `${lignes.join(' ; ')}${notes.length > 5 ? ` ; et ${accorder(notes.length - 5, 'autre')}` : ''}. À reclasser dans Banque : annuler `
    + 'le rapprochement, puis classer le mouvement en mouvement personnel ; la note s’écrit alors face au compte de l’exploitant, à sa date.'
}

// LA NOTE DE FRAIS DE L'EXPLOITANT QUI PORTE UNE PART PERSONNELLE ET QU'UN ANCIEN RAPPROCHEMENT FAIT PAYER PAR LE RELEVÉ
// (PARTNDF-Q1 (A), réponse du cabinet du 07/12/2026 : « Retenir la pièce et le dire. »). Sa part personnelle se compense, à chaque
// date, avec la contrepartie au compte de l'exploitant (`lignesTresoreriePourPiece`, lib/ecritures.ts) ; le paiement par le relevé
// en plus, le FEC range la ligne réunie tout entière à la poche de l'exploitant, et les deux écritures de la date ne s'équilibrent
// plus (`partsPersonnellesDuFec.test.ts`). La génération et « Régénérer » retiennent donc la pièce et le disent sous « Générer »,
// avec le remède de NDF-Q1 : annuler le rapprochement, classer le mouvement en mouvement personnel. Aucune compensation par
// règlement (l'option (B), écartée). En trésorerie seulement : en engagement, une pièce partagée est déjà retenue
// (`refusDeLaPartPersonnelle`). La caisse ne paie jamais une note de frais (la base le refuse) : seul le relevé compte ici. Une
// pièce sans part, une part qui ne se partage pas (retenue par ailleurs) ou les parts absentes : rien, l'écriture d'hier.
export function refusDeLaNoteRembourseeAvecSaPart(
  piece: Pick<Piece, 'id' | 'type_piece' | 'date_piece' | 'montant_ht' | 'montant_tva' | 'montant_ttc'>,
  paiements: readonly PaiementDePiece[],
  parts: PartsPersonnelles,
  assujettiTva: boolean,
  mode: ModeComptable,
): string | null {
  if (!estNoteDeLExploitant(piece, mode)) return null
  if (partageDansLesMoteurs(piece, parts, assujettiTva).etat !== 'partagee') return null
  const dates = paiements.filter(estParLeReleve).map((p) => p.date).sort()
  if (dates.length === 0) return null
  return `La note de frais de l’exploitant${piece.date_piece ? ` du ${formatDate(piece.date_piece)}` : ''} (${formatMoney(piece.montant_ttc)}) porte une part `
    + `personnelle, et un ancien rapprochement la fait payer par le mouvement du ${dates.map((d) => formatDate(d)).join(' et du ')} : `
    + 'son écriture ne s’équilibrerait pas dans le FEC. Dans Banque, annulez le rapprochement, puis classez le mouvement en '
    + 'mouvement personnel ; la note s’écrira alors à sa date, face au compte de l’exploitant.'
}
