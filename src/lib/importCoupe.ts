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
    + `sur ${lot.total}. Le fichier en cours est peut-être envoyé${suivants}. Une fois le réseau revenu, « Relire la liste » `
    + 'dit ce qui reste à reprendre ; « Reprendre l’import » ne renvoie alors que cela.'
}

// REPRENDRE UN IMPORT COUPÉ SANS FERMER LA FENÊTRE (12/12/2026, « Ajouter des documents » et « Importer un dossier complet »). La
// fenêtre passait à « terminé » après une coupure : il fallait la fermer et tout rechoisir, et la boucle reprenait tous les
// fichiers. La reprise ne relance que ce que la coupure a laissé — les fichiers « non envoyés », et le fichier « peut-être envoyé »
// —, celui-ci SEULEMENT d'après la liste des fichiers du dossier relue EN ENTIER (les empreintes SHA-256 des pièces et des
// documents, `chargerHashsExistants`, la règle des doublons de lib/importFichiers.ts et lib/depot.ts) : son empreinte y est, il
// est arrivé et se dit importé ; elle n'y est pas, il repart. Une liste relue en partie ne prouve rien : la reprise n'est pas
// offerte, et l'écran le dit. Aucun autre fichier ne repart — importé, déjà présent, ou refusé : un fichier déjà importé jamais.

/** Ce que porte la ligne du fichier « peut-être envoyé » que la liste relue en entier a retrouvé. */
export const FICHIER_RETROUVE = 'Importé : retrouvé dans la liste relue'

/** La liste relue en partie, ou pas relue : la reprise n'est pas offerte. */
export const REPRISE_SANS_LISTE_ENTIERE = 'La liste des fichiers du dossier n’a pas pu être relue en entier : on ne sait pas si le '
  + 'fichier en cours est arrivé, et la reprise n’est pas offerte. Relisez-la une fois le réseau revenu.'

/** L'empreinte du fichier en cours n'a pas pu se calculer : on ne saurait pas le chercher dans la liste. */
export const REPRISE_SANS_EMPREINTE = 'L’empreinte du fichier en cours n’a pas pu être calculée : on ne sait pas s’il est arrivé, '
  + 'et la reprise n’est pas offerte. Fermez la fenêtre, relisez la liste, puis importez de nouveau ce qui n’y est pas.'

/** La liste des fichiers du dossier, relue après la coupure : ses empreintes quand elle l'est EN ENTIER, rien sinon. */
export type ListeRelue = { complete: true; empreintes: ReadonlySet<string> } | { complete: false }

/** Un fichier de la fenêtre au moment de la relecture : son statut, et l'empreinte du fichier « peut-être envoyé ». */
export interface FichierDeLaFenetre {
  statut: string
  empreinte?: string | null
}

/** Ce que la relecture décide : les fichiers « peut-être envoyés » retrouvés, ceux qui repartent, et la phrase qui le dit. */
export interface DecisionDeLaReprise {
  offerte: boolean
  /** Les rangs des fichiers « peut-être envoyés » dont l'empreinte est dans la liste relue : importés. */
  retrouves: number[]
  /** Les rangs des fichiers que « Reprendre l'import » relance, dans l'ordre de la fenêtre. */
  aRelancer: number[]
  phrase: string
}

/** Après la relecture de la liste, ce que la reprise relance — et si elle est offerte. */
export function decisionDeLaReprise(fichiers: readonly FichierDeLaFenetre[], liste: ListeRelue): DecisionDeLaReprise {
  if (!liste.complete) return { offerte: false, retrouves: [], aRelancer: [], phrase: REPRISE_SANS_LISTE_ENTIERE }
  const retrouves: number[] = []
  const aRelancer: number[] = []
  for (let i = 0; i < fichiers.length; i++) {
    const { statut, empreinte } = fichiers[i]
    if (statut === 'non_envoye') aRelancer.push(i)
    else if (statut === 'peut_etre') {
      // Sans son empreinte, il ne se cherche pas : le relancer risquerait un double, le taire une perte.
      if (typeof empreinte !== 'string' || empreinte === '') {
        return { offerte: false, retrouves: [], aRelancer: [], phrase: REPRISE_SANS_EMPREINTE }
      }
      if (liste.empreintes.has(empreinte)) retrouves.push(i)
      else aRelancer.push(i)
    }
  }
  const retrouve = retrouves.length === 0 ? ''
    : retrouves.length === 1 ? 'le fichier en cours y est, il est importé ; ' : `${retrouves.length} fichiers en cours y sont, importés ; `
  const phrase = aRelancer.length === 0
    ? `La liste relue en entier : ${retrouve}rien ne reste à reprendre.`
    : `La liste relue en entier : ${retrouve}${accorderLeGroupe(aRelancer.length, 'fichier[s] [reste|restent]')} à reprendre. `
      + '« Reprendre l’import » ne renvoie qu’eux, jamais un fichier déjà importé.'
  return { offerte: aRelancer.length > 0, retrouves, aRelancer, phrase }
}
