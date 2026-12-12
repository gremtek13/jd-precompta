import { CONNEXION_COUPEE, CONNEXION_COUPEE_EN_TETE, estUneCoupureDuReseau } from './coupureDuReseau'
import { fichierLaisseDe } from './orphelinDuDepot'
import { accorderLeGroupe } from './pluriel'

// UN IMPORT DU CABINET COUPÉ PAR LE RÉSEAU S'ARRÊTE (12/12/2026, « Ajouter des documents »). La boucle passait au fichier suivant
// après une coupure : chacun partait dans le même vide et se disait à son tour « en erreur », sans rien de vrai sur ce qui était
// arrivé. La règle des lots du cabinet (suppression de pièces ou de documents, virements, relecture des textes) : le lot s'arrête
// au premier fichier coupé ; lui est PEUT-ÊTRE envoyé (son envoi, ou l'enregistrement de sa ligne, est resté sans réponse —
// `lib/importFichiers.ts` le dit sur l'erreur typée), les suivants ne sont pas envoyés, et le compte dit combien sont importés sur
// combien. Ni nom de fichier ni identifiant dans la phrase : chaque ligne de la fenêtre porte le sien.

/** Vrai quand l'échec d'un fichier vient d'une connexion coupée, et non d'un refus : la suite du lot partirait dans le même vide. */
export function estUnImportCoupe(erreur: unknown): boolean {
  const laisse = fichierLaisseDe(erreur)
  // L'envoi au stockage resté sans réponse (`importerFichierDossier`, l'issue `envoi_sans_reponse` de lib/orphelinDuDepot.ts).
  if (laisse === 'envoi_sans_reponse') return true
  if (estUneCoupureDuReseau(erreur)) return true
  // L'enregistrement de la ligne resté sans réponse : l'issue `incertain`, sous la coupure en tête de son message.
  const message = erreur !== null && typeof erreur === 'object' ? (erreur as { message?: unknown }).message : undefined
  return laisse === 'incertain' && typeof message === 'string' && message.startsWith(CONNEXION_COUPEE)
}

/** Ce que porte la ligne du fichier en cours, devant ce que son erreur dit du fichier. */
export const FICHIER_PEUT_ETRE_ENVOYE = 'Peut-être envoyé'

/** Ce que porte la ligne d'un fichier qui suivait la coupure. */
export const FICHIER_NON_ENVOYE = 'Non envoyé : la connexion s’est coupée sur un fichier précédent'

/** Un import arrêté par une coupure : les fichiers importés avant elle, ceux du lot, et ceux qui suivaient le fichier coupé. */
export interface ImportCoupe {
  importes: number
  total: number
  nonEnvoyes: number
}

/** Le bilan d'un import arrêté par une coupure. */
export function phraseDeLImportCoupe(lot: ImportCoupe): string {
  const suivants = lot.nonEnvoyes <= 0 ? ''
    : `, ${lot.nonEnvoyes === 1 ? 'le suivant n’a pas été envoyé' : `les ${lot.nonEnvoyes} suivants n’ont pas été envoyés`}`
  return `${CONNEXION_COUPEE_EN_TETE} pendant l’import, qui s’est arrêté : ${accorderLeGroupe(lot.importes, 'fichier[s] importé[s]')} `
    + `sur ${lot.total}. Le fichier en cours est peut-être envoyé${suivants}. Relisez la liste une fois le réseau revenu, puis `
    + 'importez de nouveau ce qui n’y est pas.'
}
