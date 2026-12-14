// L'ADRESSE DE RÉPONSE DES E-MAILS D'UN DOSSIER (MAIL-REPONSE-Q1 (A), réponse du cabinet du 14/12/2026 sur la recommandation ;
// la préparée 52, `adresse_de_reponse`, appliquée par l'outil le 14/12/2026, en production depuis, 323 :
// supabase/schema/20261214173518_adresse_de_reponse.sql ; MAILREPONSE-migration (A)). Une facture, un devis ou la relance d'une
// facture que send-email envoie au client du praticien portait pour adresse de réponse celle du compte qui l'envoie : un membre du
// cabinet y mettait son adresse personnelle. La migration ajoute aux paramètres de facturation une adresse de réponse par version,
// saisie par qui saisit les paramètres (le cabinet du dossier et son client « Ventes »), et la lecture que send-email en fait ;
// sans elle, comme hier.
//
// Ce module la redit pour l'écran, et adresseDeReponse.test.ts le confronte au texte de la migration et à la copie de send-email :
//   - `ADRESSE_DE_REPONSE_PREVUE`, LEVÉ avec le rangement de la migration dans l'export, comme la constante
//     `ADRESSE_DE_REPONSE_EN_BASE` de send-email : le champ du formulaire des paramètres est offert (plus bas). Baissé — l'état
//     d'avant, et celui du retour, rebaissé avant que le retour se colle —, l'écran n'envoie pas la clé, que la base sans la
//     migration refuse (« n'est pas un paramètre de facturation ») ; les tests de l'écran jouent ses deux états ;
//   - la forme et la longueur que la base exige (la contrainte de la table, et le dixième rang d'`enregistrer_parametres_facturation`),
//     et son refus, mot pour mot ;
//   - les e-mails qui la portent : ceux qui partent au client du praticien.

/** LEVÉ : la migration `adresse_de_reponse` est en production (323). */
export const ADRESSE_DE_REPONSE_PREVUE: boolean = true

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

// ── Le champ du formulaire des paramètres (MAIL-REPONSE-Q1 (A)) ──────────────────────────────────────────────────────
// Le formulaire des paramètres de facturation (pages/dossier/ParametresSaisieModal.tsx) l'offre aux deux espaces qui saisissent
// les paramètres — le cabinet du dossier et son client « Ventes », ceux que la fonction admet (`gere_les_ventes`) —, sous ce
// drapeau. BAISSÉ, rien ne change à l'octet : ni champ, ni clé envoyée, ni ligne dans la carte ou l'historique. LEVÉ, la
// colonne se lit par la lecture des paramètres (`select('*')`) : une colonne ABSENTE de la ligne lue (`undefined`) n'est pas une
// adresse nulle — le champ ne s'offre alors pas, et la clé ne part pas : la base reprend l'adresse de la version remplacée.

/** Ce qu'une version porte de l'adresse : la colonne, absente de la lecture tant que la migration n'est pas en base. */
export interface AdresseDeLaVersion {
  adresse_de_reponse?: string | null
}

/** Ce qu'une saisie envoie de l'adresse : la clé (nulle, aucune adresse), ou rien (la base reprend celle de la version remplacée). */
export interface AdresseEnvoyee {
  adresse_de_reponse?: string | null
}

/** L'adresse d'une version : la sienne, nulle (aucune), ou « non lue » quand la lecture n'a pas rendu la colonne. */
export function adresseDeLaVersion(v: AdresseDeLaVersion): string | null | 'non lue' {
  return v.adresse_de_reponse === undefined ? 'non lue' : v.adresse_de_reponse
}

/**
 * Le champ s'offre-t-il ? Le drapeau levé (`prevue` : l'appelant passe `ADRESSE_DE_REPONSE_PREVUE`, comme `logoRepris` reçoit le
 * sien — un paramètre sans défaut, que chaque test joue dans ses deux états), et, pour une version qui en remplace une, la
 * colonne de celle-ci lue : une saisie qui partirait d'une adresse qu'on n'a pas lue l'effacerait en silence.
 */
export function champDeLAdresseOffert(remplacee: AdresseDeLaVersion | null, prevue: boolean): boolean {
  return prevue && (remplacee === null || adresseDeLaVersion(remplacee) !== 'non lue')
}

/** L'adresse telle qu'elle part : les blancs des bords retirés ; vide, nulle (aucune adresse : send-email répond comme hier). */
export function adresseQuiPart(saisie: string): string | null {
  const t = saisie.trim()
  return t === '' ? null : t
}

/** Ce que le formulaire envoie de l'adresse : la clé, le champ offert et saisi ; sinon rien. */
export function adresseEnvoyee(remplacee: AdresseDeLaVersion | null, saisie: string | undefined, prevue: boolean): AdresseEnvoyee {
  if (saisie === undefined || !champDeLAdresseOffert(remplacee, prevue)) return {}
  return { [CHAMP_DE_L_ADRESSE_DE_REPONSE]: adresseQuiPart(saisie) }
}

/** Le libellé de l'adresse dans la carte des paramètres en cours, et dans l'historique. */
export const LIBELLE_DE_L_ADRESSE_DE_REPONSE = 'Adresse de réponse des e-mails'
