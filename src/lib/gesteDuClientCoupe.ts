import { CONNEXION_COUPEE, CONNEXION_COUPEE_EN_TETE, estUneCoupureDuReseau } from './coupureDuReseau'
import { messageErreur } from './messageErreur'
import { pourLEspace } from './espaceVentes'
import type { PaiementDeclare } from './achatsClient'
import type { NoteDeFrais } from './notesDeFraisVue'
import type { SaisieDeNote } from './notesDeFrais'

// UN GESTE DU CLIENT PARTI SANS RÉPONSE (relecture adverse de « Mes achats », « Mes notes de frais » et « Mes demandes »,
// 12/12/2026). Le praticien déclare un paiement, enregistre une note ou répond à son cabinet depuis son téléphone, sous un réseau
// qui tombe : la requête que le navigateur n'a pas menée ne rend aucun refus de la base, et l'écran recopiait le message du
// moteur sous « n’est pas déclaré » — « Ton paiement n’est pas déclaré : TypeError: Load failed. » : de l'anglais, et peut-être
// faux, car la base a pu écrire sans que sa réponse revienne ; refaire le geste déclarerait deux fois le même paiement, ou
// doublerait le brouillon et la réponse. La phrase dit la coupure et ce qui est peut-être fait ; toute autre erreur reste la
// sienne, sous la phrase de l'écran, réécrite pour le client (`pourLEspace`).

/** Ce qui est peut-être fait, et où le regarder, geste par geste (sans majuscule ni point : la phrase les pose). */
export const PEUT_ETRE_FAIT = {
  paiement: { fait: 'ton paiement est peut-être déclaré', ou: 'ta facture' },
  retrait: { fait: 'ta déclaration est peut-être retirée', ou: 'ta facture' },
  echeance: { fait: 'l’échéance est peut-être enregistrée', ou: 'ta facture' },
  note: { fait: 'ton geste sur la note est peut-être enregistré', ou: 'tes notes' },
  reponse: { fait: 'ta réponse est peut-être partie', ou: 'la demande' },
  ouverture: { fait: 'la date de ton ouverture est peut-être enregistrée', ou: 'la liste de tes documents' },
  // La fenêtre d'une facture et d'un avoir de « Mes ventes › Factures » (relecture adverse du 12/12/2026).
  brouillon: { fait: 'ton brouillon est peut-être enregistré', ou: 'tes factures' },
  validation: { fait: 'ta facture est peut-être validée, sous son numéro', ou: 'tes factures' },
  avoir: { fait: 'ton avoir est peut-être créé, sous son numéro', ou: 'tes factures' },
} as const

export type GesteDuClient = keyof typeof PEUT_ETRE_FAIT

/** La phrase d'un geste du client dont la réponse n'est pas revenue (connexion coupée). */
export function gesteDuClientCoupe(geste: GesteDuClient): string {
  const { fait, ou } = PEUT_ETRE_FAIT[geste]
  return `La connexion à internet s’est coupée avant la réponse : ${fait}. Regarde ${ou} une fois le réseau revenu, avant de recommencer.`
}

/**
 * L'échec d'un geste du client, dit au client : la coupure, sinon « <ce qui n'est pas fait> : <le refus de la base> », réécrit
 * pour lui (`pourLEspace`), le repli quand l'erreur ne porte aucun message.
 */
export function echecDUnGesteDuClient(erreur: unknown, geste: GesteDuClient, rate: string, repli: string): string {
  return estUneCoupureDuReseau(erreur) ? gesteDuClientCoupe(geste) : pourLEspace('client', `${rate} : ${messageErreur(erreur, repli)}`)
}

/**
 * « Relever ma plateforme » interrompue par une connexion coupée (la suite de « Ta plateforme n’a pas pu être relevée : »). Une
 * relève se refait sans risque : une facture déjà reçue revient « déjà là » (lib/receptionParLeClient.ts, `dejaLa`).
 */
export const RELEVE_COUPEE = `${CONNEXION_COUPEE}. Relève-la de nouveau une fois le réseau revenu : une facture déjà reçue ne revient pas deux fois.`

// UN GESTE QUI CRÉE, COUPÉ AVANT SA RÉPONSE, SE TRANCHE PAR LA RELECTURE (relecture adverse du lot 5, 12/12/2026). « Déclarer ce
// paiement » et « Enregistrer le brouillon » d'une note neuve créent une ligne que la base ne dédoublonne pas : la réponse perdue,
// l'écran gardait son formulaire ouvert, et un second clic créait un second paiement, ou un second brouillon de kilomètres (une
// note qui cite un justificatif, elle, se heurte à « déjà citée »). Les lignes d'avant le geste sont gardées ; la liste relue
// EN ENTIER dit si une ligne neuve du compte porte la saisie : le geste a abouti (le formulaire se ferme, la phrase de la
// réussite), ou il n'a rien écrit (le formulaire reste, et la phrase le dit : on peut recommencer sans risque). Une relecture
// partielle ou refusée ne tranche rien : l'écran n'offre alors aucun geste, et la phrase de la coupure reste.

/** Les centimes d'un montant, jamais sa comparaison en décimaux. */
const centimes = (m: number) => Math.round(m * 100)

/** La déclaration neuve du compte qui porte cette saisie : sur la facture, ni retirée ni connue avant le geste. */
export function paiementRetrouve(
  avant: ReadonlySet<string>, apres: readonly PaiementDeclare[], moi: string,
  saisie: { pieceId: string; date: string; moyen: string; montant: number | null },
): boolean {
  const montant = saisie.montant
  if (montant === null) return false
  return apres.some((p) => !avant.has(p.id) && p.retire_le === null && p.declare_par === moi && p.piece_id === saisie.pieceId
    && p.date_paiement === saisie.date && p.moyen === saisie.moyen && centimes(Number(p.montant)) === centimes(montant))
}

/** Le brouillon neuf du compte qui porte cette saisie : même date, nature, motif, montant, bénéficiaire et justificatif. */
export function noteRetrouvee(avant: ReadonlySet<string>, apres: readonly NoteDeFrais[], moi: string, saisie: SaisieDeNote): boolean {
  const montantTtc = saisie.montantTtc
  if (montantTtc === null) return false
  return apres.some((n) => !avant.has(n.id) && n.auteur === moi && n.etat === 'brouillon'
    && n.date_depense === saisie.dateDepense && n.nature === saisie.nature && n.motif === saisie.motif
    && centimes(Number(n.montant_ttc)) === centimes(montantTtc)
    && n.beneficiaire_salarie === saisie.beneficiaireSalarie && n.piece_id === saisie.pieceId)
}

/** Les gestes dont la coupure se tranche par la relecture, et leur phrase quand la liste relue entière n'en porte aucune trace. */
export const SANS_TRACE_APRES_LA_COUPURE = {
  paiement: `${CONNEXION_COUPEE_EN_TETE} avant la réponse, et ta facture ne montre pas ce paiement : tu peux le déclarer de nouveau.`,
  note: `${CONNEXION_COUPEE_EN_TETE} avant la réponse, et tes notes ne montrent pas ce brouillon : tu peux l’enregistrer de nouveau.`,
} as const
