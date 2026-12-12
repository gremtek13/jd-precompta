import { messageErreur } from './messageErreur'

// UNE CONNEXION COUPÉE, DITE EN FRANÇAIS (relecture adverse de l'espace du praticien, 12/12/2026). Le praticien dépose et saisit
// au téléphone, souvent sous un réseau qui tombe. Une requête que le navigateur n'a pas pu mener ne rend aucun refus de la base :
// supabase-js porte le message du moteur — « TypeError: Load failed » (Safari, celui de l'iPhone), « TypeError: Failed to fetch »
// (Chromium), « NetworkError when attempting to fetch resource. » (Firefox) — sur un objet d'erreur ordinaire, et l'écran le
// recopiait tel quel : « facture.jpg : Vérification des doublons impossible : TypeError: Load failed. ». Reconnu ici à ces seules
// formes, sur le texte que `messageErreur` en tire (un message composé qui l'enchâsse compris) ; toute autre erreur reste la sienne.
const MESSAGES_D_UNE_COUPURE = /\b(?:Failed to fetch|Load failed|NetworkError when attempting to fetch resource|Network request failed|fetch failed)\b/i

/** Vrai quand l'erreur est celle d'une requête que le navigateur n'a pas pu mener (connexion coupée), jamais d'un refus rendu. */
export function estUneCoupureDuReseau(erreur: unknown): boolean {
  return MESSAGES_D_UNE_COUPURE.test(messageErreur(erreur, ''))
}

/**
 * La coupure, sans s'adresser à personne (sans majuscule ni point final, comme les autres refus du dépôt) : elle ne dit pas ce que
 * la base a fait ou non — une requête partie peut avoir abouti sans que sa réponse revienne ; l'appelant ajoute ce qu'il en sait.
 */
export const CONNEXION_COUPEE = 'la connexion à internet s’est coupée'

/** Le refus d'un dépôt dont une requête n'a pas abouti, la ligne n'ayant pas été tentée : le fichier est à renvoyer. */
export const DEPOT_SANS_CONNEXION = `${CONNEXION_COUPEE} : le fichier est à renvoyer une fois le réseau revenu`

// UN IMPORT OU UN RETRAIT PARTI SANS RÉPONSE (relecture adverse de « Ma banque », 12/12/2026). Les sections de l'assurance maladie
// servent les deux espaces ; leur refus recopiait le message du navigateur (« TypeError: Load failed », au téléphone du praticien).
// La base a pu écrire sans que la réponse revienne : la phrase le dit, et renvoie à la liste des imports avant de refaire le geste.
const GESTES_COUPES: Record<'import' | 'retrait', Record<'cabinet' | 'client', string>> = {
  import: {
    client: 'ton import est peut-être fait. Regarde tes imports une fois le réseau revenu, avant de le refaire.',
    cabinet: 'l’import est peut-être fait. Relisez les imports une fois le réseau revenu, avant de le refaire.',
  },
  retrait: {
    client: 'ton retrait est peut-être fait. Regarde tes imports une fois le réseau revenu, avant de le refaire.',
    cabinet: 'le retrait est peut-être fait. Relisez les imports une fois le réseau revenu, avant de le refaire.',
  },
}

/** Le message d'un import ou d'un retrait dont la réponse n'est pas revenue (connexion coupée), aux mots de l'espace. */
export function gesteDImportCoupe(geste: 'import' | 'retrait', espace: 'cabinet' | 'client'): string {
  return `La connexion à internet s’est coupée avant la réponse : ${GESTES_COUPES[geste][espace]}`
}

// UN GESTE DU CABINET PARTI SANS RÉPONSE (relecture adverse de l'onglet Cotisations, 12/12/2026). L'onglet recopiait le message du
// navigateur sous « n’a pas pu être retirée » ou « n’a pas pu être déclaré » : de l'anglais, et peut-être faux — la base a pu écrire
// sans que la réponse revienne. `peutEtre` dit ce qui l'est (« l’échéance est peut-être enregistrée ») ; nul pour toute autre erreur,
// que l'appelant dit comme avant.
/** La phrase d'un geste du cabinet dont la réponse n'est pas revenue (connexion coupée), sinon nul. */
export function gesteDuCabinetCoupe(erreur: unknown, peutEtre: string): string | null {
  return estUneCoupureDuReseau(erreur)
    ? `La connexion à internet s’est coupée avant la réponse : ${peutEtre}. Relisez la liste une fois le réseau revenu, avant de recommencer.`
    : null
}
