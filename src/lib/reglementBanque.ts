import { supabase } from './supabase'
import { retenirLaVersionLue } from './versionLue'
import { DEVISE_PIVOT, reglerSurMontantReel } from './devises'
import { PART_QUI_GARDE_LE_TTC, alignerMontantsSurBanque, ecartAvecBanque, porteUnePartPersonnelle } from './alignementBanque'
import { messageErreur } from './messageErreur'
import { estUneCoupureDuReseau } from './coupureDuReseau'
import type { LigneBancaire, Piece } from './types'

// Règle définitivement une pièce sur le mouvement bancaire qui la paie.
//
// DEUX CAS, ET UN SEUL EST SANS SEUIL. En DEVISE, la valeur posée au dépôt au taux BCE n'est qu'un
// provisoire : le débit réel est indéniablement meilleur, quel que soit l'écart. En EUROS, la pièce
// porte déjà un montant lu sur un document, donc on n'aligne que sous le seuil — au-delà c'est
// presque toujours un paiement partiel ou groupé, et `piecesPayeesEnPartie` le SIGNALE — sur le total payé
// de la pièce — plutôt que de l'écraser (décision du cabinet, 23/09/2026 ; voir alignementBanque.ts).
//
// Le nom du module a changé avec ce second cas : `reglementDevise` aurait menti sur ce qu'il fait,
// et c'est le piège que ce dépôt nomme sous « un nom qui ment sur son filtre ».
//
// C'est l'aboutissement de la conversion, et ce qui rend le cours du jour facultatif : la valeur
// posée au dépôt au taux BCE n'est qu'un provisoire, le chiffre juste est celui que la banque a
// réellement débité. En BNC la dépense déductible est ce qui a quitté le compte — spread et frais de
// change compris — là où le taux de référence n'en est qu'une approximation à quelques pourcents.
//
// Appelée au rapprochement, avant la contrepartie comptable : celle-ci reprend les montants de la
// pièce, et les écrirait donc avec la valeur provisoire si l'ordre était inversé.
//
// Ne touche à rien d'autre qu'une pièce en devise déjà rapprochée d'un mouvement : une pièce en euros
// n'a pas de conversion à régler, et une pièce dont le montant d'origine n'a pas été lu n'a rien à
// partir de quoi déduire un taux.
//
// `paiements` : TOUT ce qui a payé CETTE pièce, le paiement qu'on vient de poser compris — chaque mouvement rapproché
// d'elle, la part qui la règle dans un virement groupé (lib/reglementGroupe.ts), et chacun de ses paiements par la caisse
// (étape C9a : BanqueTab `reglerSiLibre` les passe parmi les autres ; la relecture du 01/11/2026 l'épingle, BanqueTab.test.tsx,
// « la caisse comprise »). Seuls leurs montants comptent, et c'est leur TOTAL qui la règle : une pièce payée en partie en
// espèces s'aligne sur ce que la banque ET la caisse ont payé, jamais sur le relevé seul. La caisse, elle, n'aligne jamais
// la pièce : un paiement en espèces qui laisserait un reste dans cette zone se refuse (`resteAuCentime`,
// lib/paiementParLaCaisse.ts). Réglée sur un paiement seul, une pièce payée en plusieurs fois
// ne valait qu'une fraction de ce qu'elle coûte — une pièce en devise passait au montant de son DERNIER paiement — ;
// et en euros, une pièce de 40 € payée 20 + 19,99 gardait un centime que rien n'écrit, qui déséquilibrait son
// écriture et faisait refuser la validation de son exercice, sans qu'aucun geste puisse le réparer.
//
// CE QUI N'A PAS SUIVI LA BANQUE SE DIT (relecture adverse du 01/01/2027, sql-15#1) : `nonAlignee` porte la raison, à dire par
// l'appelant (« Associer » et les lots) — une pièce qui porte une part personnelle, que la base garde sur son TTC et qu'on ne
// tente donc pas d'aligner, ou un refus RENDU par la base. Avant, ce refus tombait dans un `console.error`, et le rapprochement
// s'annonçait réussi, son écriture de banque au montant du mouvement en écart avec la pièce.
export type ReglementDeLaPiece = { piece: Piece; nonAlignee: string | null }

export async function reglerPieceSurBanque(piece: Piece, paiements: readonly Pick<LigneBancaire, 'montant'>[]): Promise<ReglementDeLaPiece> {
  const total = { montant: Math.round(paiements.reduce((somme, p) => somme + p.montant, 0) * 100) / 100 }
  const regle = piece.devise && piece.devise !== DEVISE_PIVOT
    ? reglerPieceEnDevise(piece, total)
    : reglerPieceEnEuros(piece, total)
  if (!regle) return { piece, nonAlignee: null }
  // La garde `garder_part_personnelle` refuserait ce changement du TTC : rien ne part, et la raison se dit. Un règlement qui
  // laisse le TTC au centime (en devise, un débit égal au provisoire) part, lui : la garde n'y refuse rien, et la pièce quitte
  // son cours provisoire (jourc-7#1).
  if (porteUnePartPersonnelle(piece) && enCentimes(regle.montant_ttc) !== enCentimes(piece.montant_ttc)) {
    return { piece, nonAlignee: PART_QUI_GARDE_LE_TTC }
  }

  // La pièce telle que lue (audit du 28/11/2026) : ses montants et son change, d'où le règlement se calcule. Corrigée depuis
  // un autre onglet, elle n'est pas réalignée sur des montants que personne ne regarde plus ; et la ligne rendue dit qu'elle
  // l'a été — une mise à jour que la base n'applique pas ne lève rien.
  const { data: reglee, error } = await retenirLaVersionLue(supabase
    .from('pieces')
    .update({
      montant_ht: regle.montant_ht,
      montant_tva: regle.montant_tva,
      montant_ttc: regle.montant_ttc,
      // Une pièce en euros n'a AUCUN taux de change à poser, et lui en écrire un la ferait passer
      // pour convertie — donc afficher un cours qui n'a jamais existé sur un document en euros.
      ...(regle.taux_change != null ? { taux_change: regle.taux_change, conversion_source: 'banque' } : {}),
    })
    .eq('id', piece.id), piece as unknown as Record<string, unknown>, ['montant_ht', 'montant_tva', 'montant_ttc', 'devise', 'taux_change'])
    .select('id').maybeSingle()

  // Échoue sans faire échouer le rapprochement, qui lui est déjà écrit (remonter l'erreur déferait un rapprochement correct) :
  // la pièce garde ses montants. Un refus RENDU par la base se dit à l'appelant (sql-15#1) ; une pièce changée depuis sa lecture
  // (aucune ligne rendue) reste au journal, comme hier.
  // UNE RÉPONSE PERDUE N'EST PAS UN REFUS (jourc-7#2, jourc-10#2, jourc-15#1) : la base a peut-être aligné la pièce, et « n'a pas
  // suivi la banque » l'affirmerait. Elle se LÈVE : l'appelant dit ce qui est peut-être fait (`gesteDuCabinetCoupe`), et un lot
  // s'arrête à la coupure, comme pour ses autres écritures.
  if (error && estUneCoupureDuReseau(error)) throw error
  if (error) return { piece, nonAlignee: messageErreur(error, 'raison inconnue') }
  if (!reglee) {
    console.error('Règlement de la pièce sur le montant bancaire écarté : la pièce a changé depuis sa lecture, ou la base l’a écartée')
    return { piece, nonAlignee: null }
  }

  return {
    piece: regle.taux_change != null
      ? { ...piece, ...regle, conversion_source: 'banque' }
      : { ...piece, montant_ht: regle.montant_ht, montant_tva: regle.montant_tva, montant_ttc: regle.montant_ttc },
    nonAlignee: null,
  }
}

function enCentimes(montant: number | null): number | null {
  return montant == null ? null : Math.round(montant * 100)
}

// Le cas d'origine : un provisoire au taux BCE remplacé par le débit réel, sans seuil.
function reglerPieceEnDevise(piece: Piece, ligne: Pick<LigneBancaire, 'montant'>) {
  if (piece.montant_devise == null) return null
  return reglerSurMontantReel(piece, piece.montant_devise, ligne.montant)
}

// Le cas ajouté le 23/09/2026 : la banque fait foi SOUS LE SEUIL. Au-delà, on ne touche à rien —
// c'est `piecesPayeesEnPartie` (ou `piecesPayeesEnTrop`) qui le dit, et le montant d'origine reste intact.
function reglerPieceEnEuros(piece: Piece, ligne: Pick<LigneBancaire, 'montant'>) {
  const ecart = ecartAvecBanque(piece, ligne)
  if (!ecart || !ecart.alignable) return null
  return { ...alignerMontantsSurBanque(piece, ligne.montant), taux_change: null as number | null }
}
