// LA RELECTURE AVANT D'ÉCRIRE : QUATRE GESTES QUI ÉCRIVENT DEPUIS LE NAVIGATEUR CE QU'UNE LECTURE A DÉCIDÉ (24/12/2026).
//
// « Générer les écritures manquantes », « Régénérer » (onglet Écritures) et l'import d'un relevé par fichier (onglet Banque)
// envoient des insertions que l'écran a composées sur SA lecture du brouillon ou du relevé. Aucune contrainte ni aucun
// déclencheur de `ecritures_brouillon` n'empêche une pièce de recevoir deux fois son écriture, et `lignes_bancaires` n'a, à
// dessein, aucune clé sur la date, le libellé et le montant (deux passages à la pharmacie le même jour s'importent tous deux) :
// le verrou de l'écran (`useRef`) ne tient qu'un onglet. Établi à deux sessions sur une réplique, sous la RLS du chef
// (24/12/2026) : deux « Générer » de la même pièce, ou un second clic d'un onglet resté ouvert sur sa lecture d'avant, écrivent
// la charge et la banque deux fois, puis trois ; deux « Régénérer » entrelacés laissent quatre lignes au lieu de deux ; le même
// relevé importé de deux onglets entre deux fois. La 2035 se calcule depuis les sources et ne double rien, mais la Balance, le
// Bilan et le FEC portent l'écriture deux fois jusqu'à « Régénérer », et un mouvement entré deux fois puis classé compte deux
// fois en recette ou en dépense, jusqu'à son retrait depuis la carte « Un relevé ne tient plus ».
//
// LE REMÈDE DE L'ÉCRAN : relire, juste avant d'écrire, ce que la décision a lu, et ne rien écrire si cela a changé — l'écran se
// relit et le dit. L'onglet resté ouvert (le cas courant : deux collaborateurs, ou le cabinet et un second onglet) est ainsi
// fermé ; la fenêtre qui reste est celle de deux clics à quelques centièmes de seconde, entre la relecture et l'insertion. La
// fermer demanderait d'écrire en base, sous un verrou du dossier, ce que l'écran compose — une décision du cabinet.
//
// LE QUATRIÈME (24/12/2026, le balayage des insertions du navigateur) : la création de l'échéancier lu sur un avis d'appel
// (onglet Cotisations) insère les échéances que SA lecture dit nouvelles ; `cotisations_declarees` n'a d'unique que son
// identifiant, et deux onglets qui créent le même avis comptaient chaque cotisation deux fois en BT et BK de la 2035.
//
// RESSERRÉE AUX PIÈCES À ÉCRIRE (24/12/2026) : « Générer » relisait toutes les lignes du brouillon qui citent une pièce, vingt
// tranches de plus par clic sur un brouillon de 10 000 lignes. Seules comptent celles des pièces que CE clic écrit : elles se
// relisent par `.in('piece_id', …)`, en paquets de `PIECES_PAR_PAQUET`, chaque paquet en entier ; un paquet partiel ou refusé
// arrête tout, comme la relecture entière d'hier. La décision est la même : `piecesEcritesDepuisLaLecture` ne regardait déjà
// que les lignes de ces pièces. « Régénérer » relisait déjà la seule pièce reprise.
//
// Module pur : la lecture vit dans l'écran (`lireTout`, dont le drapeau de complétude se lit là, `lecturesSignalees.test.ts`),
// ce module dit si elle a changé et avec quels mots.

import { accorderLeGroupe } from './pluriel'

/** Deux lectures portent-elles exactement les mêmes lignes (leurs identifiants, chacun une fois) ? Une ligne ajoutée, retirée
 *  ou remplacée depuis la première fait dire non. */
export function memesLignes(lues: readonly { id: string }[], relues: readonly { id: string }[]): boolean {
  const ids = new Set(lues.map((l) => l.id))
  const reIds = new Set(relues.map((l) => l.id))
  if (ids.size !== reIds.size) return false
  for (const id of reIds) if (!ids.has(id)) return false
  return true
}

/** Au plus, les pièces d'une relecture `.in('piece_id', …)` : l'adresse de PostgREST reste courte (cent identifiants de
 *  trente-six caractères, comme lib/bordereauxDeposesLecture.ts et lib/facturesRecuesHorsPlateformeLecture.ts). */
export const PIECES_PAR_PAQUET = 100

/** Les valeurs en paquets de `taille` au plus, dans leur ordre ; aucun paquet vide. La taille se passe toujours : un écran
 *  la prend de `PIECES_PAR_PAQUET`, un test la réduit pour jouer plusieurs paquets sur peu de pièces. */
export function enPaquets<T>(valeurs: readonly T[], taille: number): T[][] {
  if (!Number.isInteger(taille) || taille < 1) throw new Error(`Taille de paquet invalide : ${taille}.`)
  const paquets: T[][] = []
  for (let i = 0; i < valeurs.length; i += taille) paquets.push(valeurs.slice(i, i + taille))
  return paquets
}

/** Les pièces que « Générer » allait écrire et qui portent déjà, en base, une ligne du brouillon : la génération n'écrit que
 *  des pièces sans écriture (`ecrituresAGenerer`), toute ligne relue sous l'une d'elles a donc été écrite depuis la lecture. */
export function piecesEcritesDepuisLaLecture(
  aEcrire: readonly { id: string }[], relues: readonly { piece_id: string | null }[],
): string[] {
  const ecrites = new Set(relues.map((l) => l.piece_id).filter((id): id is string => id !== null))
  return aEcrire.filter((p) => ecrites.has(p.id)).map((p) => p.id)
}

/** Ce que « Générer » dit quand des pièces qu'il allait écrire ont reçu leur écriture depuis la lecture : rien n'est écrit. */
export function phraseDesPiecesEcritesDepuisLaLecture(nombre: number): string {
  return `${accorderLeGroupe(nombre, 'pièce[s] que la génération allait écrire [a|ont] reçu [son|leur] écriture')} `
    + 'depuis la lecture de cet écran, d’un autre onglet ou d’un autre membre du cabinet. Rien n’est écrit, pour n’écrire '
    + 'aucune pièce deux fois, et l’écran est relu : relancez « Générer les écritures manquantes » s’il reste des pièces à écrire.'
}

/** Ce que « Régénérer » dit quand les écritures de la pièce ont changé depuis la lecture : rien n'est retiré ni écrit. */
export const ECRITURES_DE_LA_PIECE_CHANGEES =
  'Les écritures de cette pièce ont changé depuis la lecture de cet écran, d’un autre onglet ou d’un autre membre du cabinet. '
  + 'Rien n’est retiré ni écrit, et l’écran est relu : relancez « Régénérer » si la pièce le propose encore.'

/** Ce que l'import dit quand le relevé du dossier a changé depuis l'aperçu : rien n'est importé. */
export const RELEVE_CHANGE_DEPUIS_L_APERCU =
  'Le relevé de ce dossier a changé depuis l’aperçu : des mouvements y ont été importés ou retirés, d’un autre onglet ou '
  + 'par un autre membre du cabinet. Rien n’est importé, pour n’importer aucun mouvement deux fois, et l’écran est relu : '
  + 'relancez l’import, l’aperçu dira ce qui reste à importer.'

/** Ce que la création d'un échéancier lu sur un avis juge de chaque échéance déjà enregistrée (`sortDeLaProposee`,
 *  lib/previsionnelles.ts) : sa date, son organisme, son montant appelé et son marqueur prévisionnel. */
export interface EcheanceRelue {
  id: string
  echeance: string
  organisme?: string | null
  montant_appele: number
  previsionnel: boolean
}

const signatureDeLEcheance = (e: EcheanceRelue) =>
  `${e.id}|${e.echeance}|${e.organisme ?? ''}|${Math.round(e.montant_appele * 100)}|${e.previsionnel ? 1 : 0}`

/** Les échéances relues sont-elles celles que la création a jugées, une à une, sur ce qu'elle en lit ? Une échéance ajoutée
 *  (un autre onglet a créé le même échéancier), retirée, ou changée de date, d'organisme, de montant ou de marqueur fait dire
 *  non : le sort de chaque échéance de l'avis (nouvelle, déjà enregistrée, à confirmer) ne vaut plus. */
export function memesEcheances(lues: readonly EcheanceRelue[], relues: readonly EcheanceRelue[]): boolean {
  if (lues.length !== relues.length) return false
  const signatures = new Set(lues.map(signatureDeLEcheance))
  return signatures.size === lues.length && relues.every((e) => signatures.has(signatureDeLEcheance(e)))
}

/** Ce que la création d'un échéancier dit quand les échéances du dossier ont changé depuis la lecture : rien n'est créé. */
export const ECHEANCES_CHANGEES_DEPUIS_LA_LECTURE =
  'Les échéances de ce dossier ont changé depuis la lecture de cet écran, d’un autre onglet ou d’un autre membre du cabinet. '
  + 'Rien n’est créé, pour ne compter aucune cotisation deux fois dans la 2035, et la liste est relue : vérifiez ce que '
  + 'l’avis propose encore, puis relancez la création.'

export type GesteRelu = 'generer' | 'regenerer' | 'importer' | 'creer-echeances'

/** Une relecture qui n'est pas revenue en entier (`lireTout`, son motif) ne prouve rien : le geste n'écrit rien, et le dit. */
export function phraseDeLaRelectureIncomplete(geste: GesteRelu, motif: string): string {
  if (geste === 'generer') {
    return `Les écritures du dossier n’ont pas pu être relues avant d’écrire (${motif}) : rien n’est écrit, pour n’écrire `
      + 'aucune pièce deux fois. Relancez « Générer les écritures manquantes ».'
  }
  if (geste === 'regenerer') {
    return `Les écritures de cette pièce n’ont pas pu être relues avant de les reprendre (${motif}) : rien n’est retiré `
      + 'ni écrit. Relancez « Régénérer ».'
  }
  if (geste === 'creer-echeances') {
    return `Les échéances du dossier n’ont pas pu être relues avant de créer celles de l’avis (${motif}) : rien n’est créé, `
      + 'pour ne compter aucune cotisation deux fois. Relancez la création.'
  }
  return `Le relevé du dossier n’a pas pu être relu avant l’import (${motif}) : rien n’est importé, pour n’importer aucun `
    + 'mouvement deux fois. Relancez l’import.'
}

