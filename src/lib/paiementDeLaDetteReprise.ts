import type { LigneEcritureMouvement } from './affectationBanque'
import { bienRepris } from './amortissements'
import { libelleDeLEcritureDuReleve } from './libellesDuReleve'
import { montantsAuFormatDeLApplication } from './montantsDesRefus'
import type { ANouveau, EcritureBrouillon, Immobilisation, LigneBancaire } from './types'

// LE PAIEMENT DE LA DETTE REPRISE D'UN BIEN ACQUIS AVANT L'OUVERTURE (BIENREPRIS-Q1 (C), réponse du cabinet du 25/12/2026 :
// « le rendre bloquant et ajouter le geste qui écrit le paiement au 404 de la reprise (débit 404, crédit 512), offert seulement
// quand la balance reprise porte ce compte »). La facture d'un bien repris n'écrit rien (son motif `repris`,
// `acquisitionsDesBiens`, lib/amortissements.ts) : le mouvement du relevé qui la paie après l'ouverture n'a pas d'écriture
// (lib/biensReprisPayesApresLOuverture.ts). Le geste écrit ce paiement : le compte du rôle `fournisseurs_immobilisations` face à la
// banque du mouvement, au montant et à la date du mouvement, la facture et le mouvement cités ; le mouvement reste rapproché.
//
// LA COMPOSITION, PURE, que la base VÉRIFIE (`ecrire_paiement_de_la_dette_reprise`, la n° 131, en production
// depuis le 29/12/2026, 344 : supabase/schema/20261226131000_paiement_de_la_dette_reprise.sql) : la règle du dépôt — la fonction SQL recompose l'écriture et la
// compare en multiensemble. Ses refus sont redits ici, dans son ordre et à ses mots, pour l'écran avant le clic
// (paiementDeLaDetteReprise.test.ts les confronte au texte de la préparée). Les montants en centimes entiers.
//
// DERRIÈRE `PAIEMENT_DE_LA_DETTE_REPRISE_PREVU`, LEVÉ le 29/12/2026 : la 131 collée par le cabinet (344), rangée dans l'export sous
// supabase/schema/20261226131000_paiement_de_la_dette_reprise.sql. Baissé (son retour joué), rien n'est lu ni offert, et le préalable
// redevient l'avertissement d'hier (lib/prealablesValidation.ts) — les deux états restent éprouvés par leurs tests.
export const PAIEMENT_DE_LA_DETTE_REPRISE_PREVU: boolean = true

type LigneDuBrouillon = Pick<EcritureBrouillon, 'compte' | 'sens' | 'montant' | 'date' | 'ligne_bancaire_id' | 'piece_id'>
  & Partial<Pick<EcritureBrouillon, 'facture_id' | 'encaissement_id'>>

const centimes = (euros: number) => Math.round(euros * 100)
/** Un montant comme la base l'écrit dans ses refus (`to_char(…, 'FM999999999990.00')`, la virgule). */
const commeLaBase = (c: number) => (Math.max(c, 0) / 100).toFixed(2).replace('.', ',')

/** Les pièces des biens repris : la facture d'un bien du registre acquis avant l'ouverture (`bienRepris`). Sans ouverture, aucune. */
export function piecesDesBiensRepris(
  immobilisations: readonly Pick<Immobilisation, 'piece_id' | 'date_acquisition'>[],
  ouverture: string | null,
): ReadonlySet<string> {
  return new Set(immobilisations.flatMap((b) => (b.piece_id != null && bienRepris(b, ouverture) ? [b.piece_id] : [])))
}

/** La dette reprise à ce compte : le solde créditeur de ses à-nouveaux, en centimes (zéro ou moins : la reprise n'en porte pas). */
export function detteRepriseEnCentimes(aNouveaux: readonly Pick<ANouveau, 'compte' | 'sens' | 'montant'>[], compte: string): number {
  return aNouveaux.reduce((s, a) => (a.compte !== compte ? s : s + (a.sens === 'credit' ? 1 : -1) * centimes(a.montant)), 0)
}

/** Ce que les AUTRES mouvements ont déjà payé de la dette reprise à ce compte, net, en centimes : leurs lignes à ce compte, qui
 *  citent un mouvement et la facture d'un bien repris — jamais une ligne d'une vente facturée. */
export function payeDeLaDetteRepriseEnCentimes(
  ecritures: readonly LigneDuBrouillon[], compte: string, piecesReprises: ReadonlySet<string>, sauf: string,
): number {
  return ecritures.reduce((s, e) => {
    if (e.compte !== compte || e.ligne_bancaire_id == null || e.ligne_bancaire_id === sauf) return s
    if (e.facture_id != null || e.encaissement_id != null || e.piece_id == null || !piecesReprises.has(e.piece_id)) return s
    return s + (e.sens === 'debit' ? 1 : -1) * centimes(e.montant)
  }, 0)
}

/** LA BORNE DE LA DETTE REPRISE, REJUGÉE À LA VALIDATION (le filet de la 131, sa troisième phrase ; la relecture adverse du
 *  25/12/2026) : ce que les mouvements ont payé de la dette reprise à ce compte, de l'ouverture au 31 décembre de l'exercice qui se
 *  valide — les lignes au compte qui citent un mouvement et la facture d'un bien repris, hors d'une vente facturée, nettes de leurs
 *  remboursements —, ne sort pas de la dette que la balance reprise y porte : ni au-delà, ni en deçà de zéro. Sans elle, la borne du
 *  geste se contournait : la balance reprise corrigée après un paiement, ou pendant, d'une autre session (le verrou de la
 *  validation est partagé des deux côtés), une ligne posée hors du geste — et l'exercice se validait, le compte débiteur. Null quand
 *  le payé tient ; sinon le payé et la dette reprise, en centimes entiers (la dette à zéro ou moins : la reprise n'en porte pas). */
export function paiementsHorsDeLaDetteReprise(entree: {
  ecritures: readonly (LigneDuBrouillon & Pick<EcritureBrouillon, 'facture_id' | 'encaissement_id'>)[]
  aNouveaux: readonly Pick<ANouveau, 'compte' | 'sens' | 'montant'>[]
  piecesReprises: ReadonlySet<string>
  /** Le compte du rôle `fournisseurs_immobilisations` du plan du dossier. */
  dette: string
  /** La date des à-nouveaux du dossier, ou null : sans défaut. */
  ouverture: string | null
  /** Le 31 décembre de l'exercice qui se valide. */
  fin: string
}): { payeCentimes: number; repriseCentimes: number } | null {
  const { ouverture } = entree
  if (ouverture === null) return null
  const repriseCentimes = detteRepriseEnCentimes(entree.aNouveaux, entree.dette)
  const payeCentimes = entree.ecritures.reduce((s, e) => {
    if (e.compte !== entree.dette || e.ligne_bancaire_id == null || e.facture_id != null || e.encaissement_id != null) return s
    if (e.piece_id == null || !entree.piecesReprises.has(e.piece_id) || e.date < ouverture || e.date > entree.fin) return s
    return s + (e.sens === 'debit' ? 1 : -1) * centimes(e.montant)
  }, 0)
  return payeCentimes > Math.max(repriseCentimes, 0) || payeCentimes < 0 ? { payeCentimes, repriseCentimes } : null
}

/** « Retirer l'écriture » d'un bien repris (EcrituresTab) retire toutes les lignes de sa pièce, celles du paiement de sa dette reprise
 *  comprises : un bien d'abord inscrit après l'ouverture, puis daté avant, garde son acquisition au brouillon à côté de ce paiement
 *  (la relecture adverse du 25/12/2026). Drapeau levé, la confirmation le dit quand la pièce en porte une ligne — une ligne au compte
 *  de la dette qui cite un mouvement ; sinon rien, à l'octet d'hier. */
export function phraseDuPaiementRetireAvecLeBienRepris(
  lignesDeLaPiece: readonly Pick<EcritureBrouillon, 'compte' | 'ligne_bancaire_id'>[], dette: string, paiementPrevu: boolean,
): string {
  if (!paiementPrevu || !lignesDeLaPiece.some((e) => e.compte === dette && e.ligne_bancaire_id != null)) return ''
  return "L'écriture du paiement de sa dette reprise, écrite depuis la fiche du mouvement, part aussi : elle s'y réécrit (Banque), et la "
    + 'validation la retient tant qu’elle manque. '
}

/** L'écriture du paiement : la banque du mouvement dans son sens (une sortie au crédit), la dette reprise en face. */
export function ecritureDuPaiementDeLaDetteReprise(
  mouvement: Pick<LigneBancaire, 'montant'>, comptes: { banque: string; dette: string }, libelle: string,
): LigneEcritureMouvement[] {
  const entree = mouvement.montant > 0
  const montant = Math.abs(mouvement.montant)
  return [
    { compte: comptes.banque, sens: entree ? 'debit' : 'credit', montant, libelle },
    { compte: comptes.dette, sens: entree ? 'credit' : 'debit', montant, libelle },
  ]
}

export type EtatDuPaiementDeLaDetteReprise = 'ecrit' | 'a_ecrire' | 'a_reecrire'

/** Les lignes du brouillon de ce paiement : celles de la facture qui citent le mouvement, hors d'une vente facturée. */
export function lignesDuPaiement<L extends LigneDuBrouillon>(ecritures: readonly L[], mouvementId: string, pieceId: string): L[] {
  return ecritures.filter((e) => e.ligne_bancaire_id === mouvementId && e.piece_id === pieceId
    && e.facture_id == null && e.encaissement_id == null)
}

/** L'état de l'écriture du paiement, comme le filet de la 131 le juge, à l'identique : rien (« à écrire ») ; deux lignes dont la
 *  somme signée à la date du mouvement fait, compte par compte, celle de l'écriture attendue — la banque au montant du mouvement,
 *  la dette à son opposé — (« écrit ») ; autre chose (« à réécrire »). En centimes entiers. */
export function etatDuPaiementDeLaDetteReprise(
  lignes: readonly Pick<EcritureBrouillon, 'compte' | 'sens' | 'montant' | 'date'>[],
  attendue: readonly LigneEcritureMouvement[], date: string,
): EtatDuPaiementDeLaDetteReprise {
  if (lignes.length === 0) return 'a_ecrire'
  if (lignes.length !== attendue.length) return 'a_reecrire'
  const signee = (l: Pick<LigneEcritureMouvement, 'sens' | 'montant'>) => (l.sens === 'debit' ? 1 : -1) * centimes(l.montant)
  for (const compte of new Set(attendue.map((a) => a.compte))) {
    const ecrite = lignes.reduce((t, l) => (l.compte === compte && l.date === date ? t + signee(l) : t), 0)
    const voulue = attendue.reduce((t, a) => (a.compte === compte ? t + signee(a) : t), 0)
    if (ecrite !== voulue) return 'a_reecrire'
  }
  return 'ecrit'
}

export interface EntreeDuPaiement {
  mouvement: Pick<LigneBancaire, 'statut' | 'piece_id' | 'montant' | 'date'>
  /** La date des à-nouveaux du dossier, ou null : sans défaut. */
  ouverture: string | null
  piecesReprises: ReadonlySet<string>
  /** Le compte du rôle `fournisseurs_immobilisations` du plan du dossier. */
  dette: string
  repriseCentimes: number
  /** `payeDeLaDetteRepriseEnCentimes`, ce mouvement écarté. */
  payeCentimes: number
}

/**
 * Ce que la base refuserait, dans l'ordre de `ecrire_paiement_de_la_dette_reprise`, à ses mots ; null si elle l'écrit. Ni l'accès
 * (l'écran ne montre que les dossiers ouverts au compte) ni l'écriture validée (l'écran ne propose pas un mouvement figé) ne se
 * jugent ici ; l'écriture composée par `ecritureDuPaiementDeLaDetteReprise` est celle que la base attend.
 */
export function refusDuPaiementDeLaDetteReprise(e: EntreeDuPaiement): string | null {
  const m = e.mouvement
  if (m.statut !== 'rapprochee' || m.piece_id == null) return "Ce mouvement n'est pas rapproché d'une pièce : il ne paie aucune dette reprise."
  if (centimes(m.montant) === 0) return "Un mouvement de zéro euro n'a rien à écrire."
  if (e.ouverture === null) return "Ce dossier n'a pas de balance reprise : aucune dette d'avant son ouverture ne se paie ici."
  if (!e.piecesReprises.has(m.piece_id)) {
    return "La pièce de ce mouvement n'est la facture d'aucun bien acquis avant l'ouverture du dossier : son paiement s'écrit avec elle, par la génération des écritures."
  }
  if (m.date < e.ouverture) return "Ce mouvement précède l'ouverture du dossier : la balance reprise porte déjà son paiement."
  if (e.repriseCentimes <= 0) {
    return `La balance reprise ne porte aucune dette au compte des fournisseurs d'immobilisations du plan (${e.dette}) : ce paiement ne s'écrit pas ici.`
  }
  const montant = Math.abs(centimes(m.montant))
  if (m.montant < 0 && e.payeCentimes + montant > e.repriseCentimes) {
    return `Ce paiement dépasserait la dette reprise au compte ${e.dette} : ${commeLaBase(e.repriseCentimes)} € repris, dont ${commeLaBase(e.payeCentimes)} € déjà payés depuis l'ouverture.`
  }
  if (m.montant > 0 && e.payeCentimes - montant < 0) {
    return `Ce remboursement dépasserait ce qui a été payé de la dette reprise au compte ${e.dette} depuis l'ouverture (${commeLaBase(e.payeCentimes)} €).`
  }
  return null
}

/** Le même refus, ses montants au format de l'écran (lib/montantsDesRefus.ts), comme `messageErreur` le dit d'un refus de la base. */
export function refusDuPaiementALEcran(e: EntreeDuPaiement): string | null {
  const refus = refusDuPaiementDeLaDetteReprise(e)
  return refus === null ? null : montantsAuFormatDeLApplication(refus)
}

// LE GESTE DE LA FICHE D'UN MOUVEMENT (« Écrire le paiement de la dette reprise »), sur ce que l'écran a lu
// (lib/paiementDeLaDetteRepriseLecture.ts). Rien (null) pour un mouvement qui ne paie pas la facture d'un bien repris, ou avant le
// retour de la lecture ; lue en partie ou refusée, la fiche le dit et n'offre rien ; la reprise sans dette au compte du rôle, la
// fiche dit pourquoi le geste ne s'offre pas et les deux autres remèdes ; sinon l'écriture composée, son état et le refus que la
// base opposerait, dit avant le clic.
export type DetteRepriseDeLEcran =
  | { etat: 'sans_objet' }
  | { etat: 'en_cours' }
  | { etat: 'illisible'; motif: string }
  | {
    etat: 'lue'
    ouverture: string | null
    aNouveaux: readonly Pick<ANouveau, 'compte' | 'sens' | 'montant'>[]
    immobilisations: readonly Pick<Immobilisation, 'piece_id' | 'date_acquisition'>[]
    lignes: readonly LigneDuBrouillon[]
  }

export type GesteDuPaiementDeLaDetteReprise =
  | { etat: 'illisible'; motif: string }
  | { etat: 'sans_dette'; dette: string }
  | {
    etat: 'offert'
    dette: string
    banque: string
    repriseCentimes: number
    payeCentimes: number
    ecriture: LigneEcritureMouvement[]
    ecrite: EtatDuPaiementDeLaDetteReprise
    refus: string | null
  }

export function gesteDuPaiementDeLaDetteReprise(entree: {
  lecture: DetteRepriseDeLEcran
  mouvement: Pick<LigneBancaire, 'id' | 'statut' | 'piece_id' | 'montant' | 'date' | 'libelle' | 'libelle_brut'>
  /** Le compte du rôle `fournisseurs_immobilisations` du plan du dossier. */
  dette: string
  /** Le 512 du compte bancaire du mouvement (lib/banqueDuMouvement.ts), ou null s'il ne se sait pas. */
  banque: string | null
}): GesteDuPaiementDeLaDetteReprise | null {
  const { lecture, mouvement: m } = entree
  if (lecture.etat === 'sans_objet' || lecture.etat === 'en_cours') return null
  if (m.statut !== 'rapprochee' || m.piece_id == null || centimes(m.montant) === 0) return null
  if (lecture.etat === 'illisible') return { etat: 'illisible', motif: lecture.motif }
  const piecesReprises = piecesDesBiensRepris(lecture.immobilisations, lecture.ouverture)
  if (lecture.ouverture === null || !piecesReprises.has(m.piece_id) || m.date < lecture.ouverture) return null
  const repriseCentimes = detteRepriseEnCentimes(lecture.aNouveaux, entree.dette)
  if (repriseCentimes <= 0) return { etat: 'sans_dette', dette: entree.dette }
  if (entree.banque === null) return { etat: 'illisible', motif: 'le compte bancaire de ce mouvement ne se lit pas' }
  const payeCentimes = payeDeLaDetteRepriseEnCentimes(lecture.lignes, entree.dette, piecesReprises, m.id)
  const comptes = { banque: entree.banque, dette: entree.dette }
  const ecriture = ecritureDuPaiementDeLaDetteReprise(m, comptes, libelleDeLEcritureDuReleve(m, [comptes.banque, comptes.dette]))
  return {
    etat: 'offert', ...comptes, repriseCentimes, payeCentimes, ecriture,
    ecrite: etatDuPaiementDeLaDetteReprise(lignesDuPaiement(lecture.lignes, m.id, m.piece_id), ecriture, m.date),
    refus: refusDuPaiementALEcran({ mouvement: m, ouverture: lecture.ouverture, piecesReprises, dette: entree.dette, repriseCentimes, payeCentimes }),
  }
}
