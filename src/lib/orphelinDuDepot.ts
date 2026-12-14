import { CONNEXION_COUPEE_EN_TETE, COUPURE_AVANT_LA_REPONSE } from './coupureDuReseau'
import { cleDuFichierDepose } from './cleDuFichier'
import { accorderLeGroupe } from './pluriel'

// LE FICHIER QUE LE CLIENT DÉPOSE, ET CE QUE L'ÉCRAN DIT QUAND IL RESTE SANS PIÈCE (DEPOT-CLIENT-Q1 (A), 01/12/2026). Module
// pur, sans client de la base : le dépôt du client (lib/depot.ts) compose le chemin et les mots d'ici, et
// orphelinDuDepotDuClient.test.ts confronte le chemin à la forme que la policy du déposant ouvre au retrait (migration
// `orphelin_du_depot_du_client`, préparée).

/**
 * Le chemin du fichier que le client dépose : `<dossier>/<horodatage>-<aléatoire>.<extension>`, sans le nom du fichier
 * (PATIENT-Q2 (A), lib/cleDuFichier.ts ; `type` : celui que les bornes du seau ont décidé). La forme entre dans celle, la seule,
 * que la policy du déposant ouvre au retrait : une autre forme ici, et le retrait d'un orphelin se refuserait.
 */
export function cheminDuDepotDuClient(dossierId: string, horodatage: number, type: string): string {
  return cleDuFichierDepose(dossierId, horodatage, type)
}

/**
 * Ce que devient le fichier déposé quand sa ligne n'est pas écrite, hors du cas où il est retiré : `reste` quand la base a
 * refusé la ligne et que le stockage n'a pas rendu le fichier retiré (sans la policy du déposant, c'est toujours le cas) ;
 * `incertain` quand la base n'a pas répondu — la ligne a peut-être été écrite, et le fichier n'est pas retiré ;
 * `envoi_sans_reponse` quand c'est l'ENVOI au stockage qui est resté sans réponse (connexion coupée) — la ligne n'a pas été
 * tentée, mais le fichier a pu arriver, et rien ne le retire : on ne retire jamais sur une issue inconnue (relecture adverse
 * de l'import en lot, 12/12/2026 : l'erreur ne disait que la coupure, ou « le fichier est à renvoyer »).
 */
export type FichierLaisse = 'reste' | 'incertain' | 'envoi_sans_reponse'

/**
 * Ajouté à l'erreur quand la base a refusé la ligne et que le fichier déposé n'a pas pu être retiré. Dit au client, qui se tutoie :
 * « votre dossier » le vouvoyait (relecture adverse du dépôt du praticien, 12/12/2026).
 */
export const FICHIER_RESTE_AU_DEPOT = 'le fichier envoyé n’a pas pu être retiré : il reste dans le dossier, sans pièce qui le désigne'

/** Ajouté à l'erreur quand la base n'a pas répondu à l'enregistrement : la pièce l'a peut-être été, le fichier n'est pas retiré. */
export const ENREGISTREMENT_INCERTAIN_AU_DEPOT = 'faute de réponse, on ne sait pas si la pièce a été enregistrée : le fichier envoyé n’a pas été retiré'

/**
 * Ajouté à l'erreur quand l'envoi au stockage est resté sans réponse : aucune pièce n'est enregistrée, le fichier est à renvoyer,
 * et celui qui est peut-être arrivé n'est pas retiré. Dit au client : sans « vous » ni « votre ».
 */
export const ENVOI_SANS_REPONSE_AU_DEPOT =
  'faute de réponse, on ne sait pas si le fichier est arrivé : aucune pièce n’est enregistrée, il est à renvoyer une fois le réseau revenu ; '
  + 's’il est arrivé, il reste dans le dossier, sans pièce qui le désigne'

/**
 * Ajouté à l'erreur quand l'envoi au stockage est resté sans réponse et que le fichier, arrivé quand même, a été retiré (DEPOT-PERDU
 * (A)) : aucune pièce n'est enregistrée, rien ne reste, le fichier est à renvoyer. Sans « vous » ni « tu » : les deux espaces le lisent.
 */
export const ENVOI_SANS_REPONSE_RETIRE_AU_DEPOT =
  'le fichier était arrivé sans que la réponse revienne : il a été retiré, aucune pièce n’est enregistrée, il est à renvoyer une fois le réseau revenu'

// LE MÊME BILAN AU DÉPÔT DU CABINET (DEPOT-CABINET-Q1 (A), 01/12/2026) : l'import d'un dossier et « Ajouter des documents »
// (lib/importFichiers.ts), la réception par la plateforme du client (lib/receptionPlateforme.ts), le dépôt des honoraires chez
// le client (lib/depotDesHonorairesLecture.ts). La même règle que celui du client — retirer sur un refus rendu par la base
// seulement, un retrait vérifié — et les mots du cabinet, qui ne parlent pas de « ton dossier ».

/** Ce qu'une erreur du dépôt du cabinet ajoute quand le fichier déposé n'est pas parti. `fichiers` : combien ont été déposés. */
export function fichierLaisseAuCabinet(laisse: FichierLaisse, fichiers: number): string {
  const plusieurs = fichiers > 1
  if (laisse === 'envoi_sans_reponse') {
    return plusieurs
      ? 'faute de réponse, on ne sait pas si les fichiers envoyés sont arrivés : s’ils le sont, ils restent dans le dossier, sans pièce ni document qui les désigne'
      : 'faute de réponse, on ne sait pas si le fichier envoyé est arrivé : s’il l’est, il reste dans le dossier, sans pièce ni document qui le désigne'
  }
  if (laisse === 'incertain') {
    return `faute de réponse, on ne sait pas si la pièce a été enregistrée : ${plusieurs ? 'les fichiers envoyés n’ont pas été retirés' : 'le fichier envoyé n’a pas été retiré'}`
  }
  return plusieurs
    ? 'les fichiers envoyés n’ont pas pu être retirés : ils restent dans le dossier, sans pièce ni document qui les désigne'
    : 'le fichier envoyé n’a pas pu être retiré : il reste dans le dossier, sans pièce ni document qui le désigne'
}

/**
 * L'échec d'un dépôt du cabinet dont le fichier n'est pas parti (DEPOT-CABINET-Q1) : le message dit déjà ce qui lui est arrivé,
 * et `fichierLaisse` le porte TYPÉ, pour qu'un bilan de lot compte ces fichiers sans relire le texte du message (relecture adverse
 * de l'import en lot, 12/12/2026 : il fallait faire défiler deux cents lignes pour les trouver).
 */
export class DepotSansSaLigne extends Error {
  readonly fichierLaisse: FichierLaisse
  constructor(message: string, fichierLaisse: FichierLaisse) {
    super(message)
    this.name = 'DepotSansSaLigne'
    this.fichierLaisse = fichierLaisse
  }
}

/** Ce qu'une erreur de dépôt dit du fichier laissé, ou `null` : seule une `DepotSansSaLigne` le porte. */
export function fichierLaisseDe(erreur: unknown): FichierLaisse | null {
  return erreur instanceof DepotSansSaLigne ? erreur.fichierLaisse : null
}

/**
 * Ce que le bilan d'un lot du cabinet ajoute à « N en erreur » : les fichiers restés au stockage (`reste`) et ceux qui y sont
 * peut-être (`incertain`, `envoi_sans_reponse`), comptés sur ce que les erreurs TYPÉES portent ; vide quand il n'y en a aucun.
 */
export function dontLesFichiersLaisses(laisses: readonly (FichierLaisse | null | undefined)[]): string {
  const restes = laisses.filter((l) => l === 'reste').length
  const peutEtre = laisses.filter((l) => l === 'incertain' || l === 'envoi_sans_reponse').length
  const parties = [
    ...(restes > 0 ? [accorderLeGroupe(restes, 'fichier[s] resté[s] au stockage')] : []),
    ...(peutEtre > 0 ? [accorderLeGroupe(peutEtre, 'fichier[s] peut-être resté[s] au stockage')] : []),
  ]
  return parties.length === 0 ? '' : ` (dont ${parties.join(' et ')})`
}

/** Un message d'échec du cabinet, suivi de ce qui est arrivé aux fichiers déposés quand ils ne sont pas partis (nul : rien). */
export function avecLeFichierLaisse(message: string, laisse: string | null): string {
  if (laisse === null) return message
  // Une connexion coupée (la phrase de `messageErreur`) devant l'issue incertaine : celle-ci dit déjà qu'on ne sait pas si la pièce
  // a été enregistrée, la phrase longue le redirait (12/12/2026).
  const dit = message === COUPURE_AVANT_LA_REPONSE && laisse.startsWith('faute de réponse') ? CONNEXION_COUPEE_EN_TETE : message
  const fin = /[.!?…]\s*$/.test(dit) ? dit.trimEnd() : `${dit}.`
  return `${fin} ${laisse.charAt(0).toUpperCase()}${laisse.slice(1)}.`
}
