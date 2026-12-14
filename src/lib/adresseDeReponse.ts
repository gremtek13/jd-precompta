// L'ADRESSE DE RÉPONSE DES E-MAILS D'UN DOSSIER (MAIL-REPONSE-Q1 (A), réponse du cabinet du 14/12/2026 sur la recommandation ;
// la préparée 48, `adresse_de_reponse`, PRÉPARÉE, PAS APPLIQUÉE). Une facture, un devis ou la relance d'une facture que send-email
// envoie au client du praticien portait pour adresse de réponse celle du compte qui l'envoie : un membre du cabinet y mettait son
// adresse personnelle. La préparée ajoute aux paramètres de facturation une adresse de réponse par version, saisie par qui saisit
// les paramètres (le cabinet du dossier et son client « Ventes »), et la lecture que send-email en fait ; sans elle, comme hier.
//
// Ce module la redit pour l'écran, et adresseDeReponse.test.ts le confronte au texte de la migration et à la copie de send-email :
//   - `ADRESSE_DE_REPONSE_PREVUE`, BAISSÉ tant que la migration n'est pas en base — l'écran n'envoie pas la clé, que la base
//     d'aujourd'hui refuse (« n'est pas un paramètre de facturation »). Il se lève dans le commit qui range la migration, avec la
//     constante `ADRESSE_DE_REPONSE_EN_BASE` de send-email et le champ du formulaire des paramètres (qui reste à écrire) ;
//   - la forme et la longueur que la base exige (la contrainte de la table, et le dixième rang d'`enregistrer_parametres_facturation`),
//     et son refus, mot pour mot ;
//   - les e-mails qui la portent : ceux qui partent au client du praticien.

/** BAISSÉ : la migration `adresse_de_reponse` n'est pas en base. */
export const ADRESSE_DE_REPONSE_PREVUE: boolean = false

/** Le nom de la clé dans la saisie des paramètres, et de la colonne. */
export const CHAMP_DE_L_ADRESSE_DE_REPONSE = 'adresse_de_reponse'

/** La longueur la plus grande d'une adresse électronique (RFC 5321, § 4.5.3.1.3), que la base tient. */
export const ADRESSE_DE_REPONSE_MAX = 254

/**
 * La forme que la base exige : UNE adresse — ni espace, ni virgule, ni point-virgule, ni chevron, ni guillemet, aucun signe qui en
 * ferait deux dans l'en-tête d'un e-mail —, un domaine qui finit par au moins deux lettres.
 */
export const FORME_DE_L_ADRESSE_DE_REPONSE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+([.][A-Za-z0-9-]+)*[.][A-Za-z]{2,}$/

/** Le refus de la base (22023), mot pour mot. */
export const REFUS_DE_L_ADRESSE_DE_REPONSE =
  'L\'adresse de réponse des e-mails est une seule adresse électronique, sans espace, de deux cent cinquante-quatre caractères au plus : « nom@domaine.fr ».'

/** Les e-mails de send-email qui portent l'adresse du dossier : ceux qui partent au client du praticien. */
export const TYPES_A_L_ADRESSE_DU_DOSSIER = ['facture', 'devis', 'relance_facture'] as const

/**
 * Ce que la base opposerait à cette adresse, ou nul : une saisie nulle retire l'adresse (send-email répond alors comme hier).
 * Une forme admise n'a que des caractères ASCII : la longueur se compte ici comme la base la compte.
 */
export function refusDeLAdresseDeReponse(adresse: string | null): string | null {
  if (adresse === null) return null
  return adresse.length > ADRESSE_DE_REPONSE_MAX || !FORME_DE_L_ADRESSE_DE_REPONSE.test(adresse) ? REFUS_DE_L_ADRESSE_DE_REPONSE : null
}
