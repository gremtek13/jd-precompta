import { fichierLaisseDe } from './orphelinDuDepot'
import { refusRenduParLaBase } from './retraitDuDepot'
import { accorderLeGroupe, formeDuGroupe } from './pluriel'
import { REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE } from './numerosDeSecuriteSocialeDrapeau'

// RÉESSAYER LES FICHIERS EN ERREUR D'UN LOT DU CABINET (IMPORTLOT-REJEU-Q1 (A), 14/12/2026 : « Oui, un bouton qui ne renvoie que
// les fichiers en erreur »). Pour rejouer les erreurs d'un import, il fallait refermer la fenêtre et rechoisir le dossier : chaque
// fichier déjà importé repassait, reconnu doublon à son empreinte, et l'on cherchait les erreurs parmi deux cents lignes. Le bouton ne
// renvoie que les fichiers restés EN ERREUR, par le même chemin que le premier envoi (`importerFichierDossier` : les bornes du seau,
// l'empreinte SHA-256 relue en entier avant le premier dépôt, le refus d'un bordereau, la lecture avant le stockage) — et seulement
// ceux qu'un nouvel essai peut faire passer. Un refus qui tient au FICHIER ou que la base a RENDU ne change pas d'un essai à l'autre :
// le reproposer ferait seulement repartir le même fichier vers le même refus (et, pour une ligne refusée dont le fichier n'a pas pu
// être retiré, laisserait un orphelin de plus au stockage).
//
// UN FICHIER ARRIVÉ MALGRÉ SON ERREUR NE SE DOUBLE PAS : chaque essai relit en entier les empreintes des pièces et des documents du
// dossier (`chargerHashsExistants`) avant son premier dépôt ; un fichier dont la ligne a été écrite sans que la réponse revienne
// (l'issue `incertain`), ou dont le texte lu n'a pas suivi sa ligne, s'y trouve, et se dit « déjà présent ».

/** Les classes SQLSTATE d'un échec passager : connexion (08), transaction annulée (40), ressources (53), intervention (57), système (58). */
const CLASSES_PASSAGERES = new Set(['08', '40', '53', '57', '58'])

/** Les codes de PostgREST d'un échec passager : la base injoignable ou saturée (PGRST000 à 003), le jeton expiré (PGRST301, 303). */
const CODES_PASSAGERS_DE_POSTGREST = new Set(['PGRST000', 'PGRST001', 'PGRST002', 'PGRST003', 'PGRST301', 'PGRST303'])

/** Les statuts du stockage qu'un nouvel essai peut faire passer : session (401), délai (408), clé déjà prise (409), débit (429). */
const STATUTS_PASSAGERS_DU_STOCKAGE = new Set([401, 408, 409, 429])

function codePassager(code: string): boolean {
  return CODES_PASSAGERS_DE_POSTGREST.has(code) || (/^[0-9A-Z]{5}$/.test(code) && CLASSES_PASSAGERES.has(code.slice(0, 2)))
}

/**
 * Un fichier dont l'import a LEVÉ cette erreur peut-il passer à un nouvel essai ?
 *   - la base a refusé sa ligne et le fichier est resté au stockage (`reste`) : non, la base a rendu son refus ;
 *   - une issue inconnue (`incertain`, `envoi_sans_reponse`) : oui, l'empreinte relue tranche ;
 *   - un refus du stockage : non pour un 4xx (le fichier lui-même), sauf session, délai, clé déjà prise ou débit ;
 *   - un refus rendu par la base (un code) : seulement un échec passager (classes 08, 40, 53, 57, 58, base injoignable, jeton expiré) ;
 *   - tout le reste (le cache des taux illisible, un 5xx du stockage, une erreur sans code) : oui.
 */
export function erreurRejouable(erreur: unknown): boolean {
  const laisse = fichierLaisseDe(erreur)
  if (laisse === 'reste') return false
  if (laisse !== null) return true
  if (erreur !== null && typeof erreur === 'object' && (erreur as { __isStorageError?: unknown }).__isStorageError === true) {
    const statut = (erreur as { status?: unknown }).status
    if (typeof statut !== 'number') return true
    return statut < 400 || statut >= 500 || STATUTS_PASSAGERS_DU_STOCKAGE.has(statut)
  }
  if (refusRenduParLaBase(erreur)) return codePassager(String((erreur as { code: string }).code).trim())
  return true
}

/** Un fichier de la fenêtre : son statut, et, en erreur, si un nouvel essai peut le faire passer. */
export interface FichierDuLot {
  statut: string
  rejouable?: boolean
}

/** Les rangs que « Réessayer » renvoie, dans l'ordre de la fenêtre : les fichiers en erreur qu'un nouvel essai peut faire passer. */
export function rangsARejouer(fichiers: readonly FichierDuLot[]): number[] {
  return fichiers.flatMap((f, i) => (f.statut === 'erreur' && f.rejouable === true ? [i] : []))
}

/** Le libellé du bouton : « Réessayer le fichier en erreur (1) », « Réessayer les fichiers en erreur (3) ». */
export function libelleDuRejeu(n: number): string {
  return `Réessayer ${formeDuGroupe(n, '[le|les] fichier[s] en erreur')} (${n})`
}

/** Ce qui ne se réessaie pas, nommé ; le numéro de sécurité sociale lu (PATIENT-DOC-Q1) le drapeau levé seulement, lu à l'appel. */
function refusQuiNeChangentPas(): string {
  return REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE
    ? 'format, poids, bordereau de télétransmission, numéro de sécurité sociale, ou refus rendu par la base'
    : 'format, poids, bordereau de télétransmission, ou refus rendu par la base'
}

/** La phrase qui suit le bilan d'un lot fini : combien de fichiers en erreur se réessaient, et pourquoi les autres non. Vide sans erreur. */
export function phraseDesErreurs(enErreur: number, rejouables: number): string {
  if (enErreur <= 0) return ''
  const autres = enErreur - rejouables
  if (rejouables <= 0) {
    return `${accorderLeGroupe(enErreur, 'fichier[s] en erreur [a|ont]')} un refus qu’un nouvel essai ne changerait pas (${refusQuiNeChangentPas()}) : `
      + 'rien n’est à réessayer.'
  }
  const sauf = autres <= 0 ? ''
    : ` ; ${accorderLeGroupe(autres, 'autre[s] [a|ont]')} un refus qu’un nouvel essai ne changerait pas (${refusQuiNeChangentPas()})`
  return `${accorderLeGroupe(rejouables, 'fichier[s] en erreur peu[t|vent] être réessayé[s]')}${sauf}. « Réessayer » ne renvoie `
    + `${formeDuGroupe(rejouables, '[que lui|qu’eux]')}, par le même chemin que le premier envoi ; un fichier arrivé malgré son erreur `
    + 'se reconnaît à son empreinte et n’est pas doublé.'
}
