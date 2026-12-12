import { CONNEXION_COUPEE_EN_TETE, COUPURE_AVANT_LA_REPONSE } from './coupureDuReseau'
import { cleDuFichierDepose } from './cleDuFichier'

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
 * `incertain` quand la base n'a pas répondu — la ligne a peut-être été écrite, et le fichier n'est pas retiré.
 */
export type FichierLaisse = 'reste' | 'incertain'

/**
 * Ajouté à l'erreur quand la base a refusé la ligne et que le fichier déposé n'a pas pu être retiré. Dit au client, qui se tutoie :
 * « votre dossier » le vouvoyait (relecture adverse du dépôt du praticien, 12/12/2026).
 */
export const FICHIER_RESTE_AU_DEPOT = 'le fichier envoyé n’a pas pu être retiré : il reste dans le dossier, sans pièce qui le désigne'

/** Ajouté à l'erreur quand la base n'a pas répondu à l'enregistrement : la pièce l'a peut-être été, le fichier n'est pas retiré. */
export const ENREGISTREMENT_INCERTAIN_AU_DEPOT = 'faute de réponse, on ne sait pas si la pièce a été enregistrée : le fichier envoyé n’a pas été retiré'

// LE MÊME BILAN AU DÉPÔT DU CABINET (DEPOT-CABINET-Q1 (A), 01/12/2026) : l'import d'un dossier et « Ajouter des documents »
// (lib/importFichiers.ts), la réception par la plateforme du client (lib/receptionPlateforme.ts), le dépôt des honoraires chez
// le client (lib/depotDesHonorairesLecture.ts). La même règle que celui du client — retirer sur un refus rendu par la base
// seulement, un retrait vérifié — et les mots du cabinet, qui ne parlent pas de « ton dossier ».

/** Ce qu'une erreur du dépôt du cabinet ajoute quand le fichier déposé n'est pas parti. `fichiers` : combien ont été déposés. */
export function fichierLaisseAuCabinet(laisse: FichierLaisse, fichiers: number): string {
  const plusieurs = fichiers > 1
  if (laisse === 'incertain') {
    return `faute de réponse, on ne sait pas si la pièce a été enregistrée : ${plusieurs ? 'les fichiers envoyés n’ont pas été retirés' : 'le fichier envoyé n’a pas été retiré'}`
  }
  return plusieurs
    ? 'les fichiers envoyés n’ont pas pu être retirés : ils restent dans le dossier, sans pièce ni document qui les désigne'
    : 'le fichier envoyé n’a pas pu être retiré : il reste dans le dossier, sans pièce ni document qui le désigne'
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
