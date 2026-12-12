import { CONNEXION_COUPEE, estUneCoupureDuReseau } from './coupureDuReseau'
import { messageErreur } from './messageErreur'
import { pourLEspace } from './espaceVentes'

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
