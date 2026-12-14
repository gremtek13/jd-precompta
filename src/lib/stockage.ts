import { supabase } from './supabase'
import { messageErreur } from './messageErreur'
import { cheminDuDossier } from './cheminDuDossier'
import { cheminsRetires, nomsRendusRetires } from './retraitDuDepot'

// La règle du retrait d'un fichier déposé vit dans un module pur, que deux Edge Functions copient (DEPOT-EDGE-Q1) : les écrans
// la lisent d'ici, comme hier.
export { refusRenduParLaBase } from './retraitDuDepot'

// Retirer un fichier du stockage, sans jamais le faire en silence.
//
// POURQUOI UN SEUL ENDROIT. Six écrans retiraient un fichier après avoir supprimé sa ligne, tous en
// `.remove([...]).catch(() => {})` — c'est-à-dire la façon la plus explicite possible de dire « je ne
// veux pas savoir ». Le balayage du 20/09/2026 sur les écritures non vérifiées avait posé la bonne
// question — *quelque chose recharge-t-il derrière ?* — mais il l'avait posée des TABLES : là, un
// `load()` suit presque toujours, donc l'échec se voit, la ligne supprimée réapparaît.
// **Pour le STOCKAGE la réponse est toujours non.** Aucun écran de l'application ne relit jamais un
// seau ; un retrait raté n'a donc strictement aucun témoin.
//
// CE QUE ÇA COÛTE ICI, ET POURQUOI CE N'EST PAS LA SUPPRESSION D'UN DOSSIER. Le résidu est un fichier
// qu'aucun écran ne montre — mais il reste sous `dossierId/`, donc la suppression du dossier finira
// par le ramasser (voir suppressionDossier.ts, où l'enjeu est tout autre : la ligne `dossiers` part
// aussi, et plus rien ne peut retrouver les fichiers ensuite). Le geste de l'utilisateur, lui, est
// bien accompli et visible : la ligne a disparu de l'écran. D'où l'arbitrage — on JOURNALISE au lieu
// de bâtir un message par écran, comme `tauxChange.tauxBce` le fait déjà pour un best-effort.
//
// Le `catch` est nécessaire : `remove()` rend `{ error }` sur un refus du serveur, mais REJETTE sur
// une coupure réseau. Les deux laissent le même fichier en place.
//
// ET UN RETRAIT SANS ERREUR N'EST PAS UN RETRAIT (DEPOT-CLIENT-Q1, 01/12/2026). Le stockage supprime en nommant ses lignes et
// en les rendant : un objet que sa policy n'ouvre pas à l'appelant n'est simplement pas supprimé, et la réponse est une liste
// VIDE, sans erreur — c'est ce que recevait le dépôt du client (lib/depot.ts), qu'aucune policy ne laissait retirer son propre
// fichier. `retirerFichiers` ne journalise que l'erreur, comme hier ; qui doit SAVOIR ce qui est parti appelle
// `retirerEtVerifier`, qui lit la liste rendue et nomme ce qui reste.

type Seau = 'pieces' | 'packs' | 'cabinet-logos' | 'ventes' | 'documents-cabinet'

/**
 * Ce que le stockage a rendu d'un retrait, chemin par chemin — jamais un succès supposé. `retires` : les chemins que sa réponse
 * NOMME retirés. `restes` : tous les autres — refusés par sa policy (une liste vide, sans erreur), déjà absents, hors de la
 * racine, ou d'issue inconnue (une erreur, une coupure, une réponse qui n'est pas une liste).
 */
export interface BilanDuRetrait {
  retires: string[]
  restes: string[]
}

/** Le retrait lui-même, le seul appel au stockage de ce module (retraitsStockage.test.ts en compte un) : la racine jugée
 * d'abord ; rend les chemins demandés, les noms que la réponse rend (nul quand elle n'en dit rien de lisible) et l'erreur. */
async function retirer(
  bucket: Seau, chemins: string[], contexte: string, racine: string,
): Promise<{ aRetirer: string[]; rendus: string[] | null; erreur: string | null }> {
  // LA RACINE EST EXIGÉE (CFCS-Q1, 12/11/2026) : le dossier — ou, pour `cabinet-logos`, le cabinet — que chaque chemin
  // doit avoir pour premier segment. Un chemin lu d'une ligne que le client peut écrire (`pieces.storage_path`,
  // `lisible_path`, `documents_divers.storage_path`) peut nommer un autre dossier, que la base ne refuse pas : aux droits
  // du cabinet, le retrait supprimerait le fichier de cet autre dossier. Il n'est pas retiré, et le journal le compte sans
  // le recopier.
  const horsDeLaRacine = chemins.filter((c) => !cheminDuDossier(c, racine)).length
  if (horsDeLaRacine > 0) {
    console.error(`[${contexte}] ${horsDeLaRacine} chemin(s) hors du dossier, non retiré(s) de ${bucket} : à signaler`)
  }
  const aRetirer = chemins.filter((c) => cheminDuDossier(c, racine))
  if (aRetirer.length === 0) return { aRetirer, rendus: [], erreur: null }
  try {
    const { data, error } = await supabase.storage.from(bucket).remove(aRetirer)
    if (error) return { aRetirer, rendus: null, erreur: messageErreur(error, 'retrait refusé par le stockage') }
    // Les objets retirés, sous leur nom entier (le stockage rend les lignes qu'il a supprimées) ; une réponse d'une autre forme
    // ne dit rien : aucun chemin ne s'y lit retiré.
    return { aRetirer, rendus: nomsRendusRetires(data), erreur: null }
  } catch (err) {
    return { aRetirer, rendus: null, erreur: messageErreur(err, 'retrait interrompu') }
  }
}

export async function retirerFichiers(
  bucket: Seau,
  chemins: string[],
  contexte: string,
  racine: string,
): Promise<void> {
  const { aRetirer, erreur } = await retirer(bucket, chemins, contexte, racine)
  if (erreur !== null) console.error(`[${contexte}] fichier(s) ORPHELIN(S) laissé(s) dans ${bucket} : ${aRetirer.join(', ')}`, erreur)
}

/**
 * Le même retrait, qui rend ce que le stockage a VRAIMENT retiré (`BilanDuRetrait`) et journalise, chemin à chemin, ce qui
 * reste — refusé avec ou sans erreur, ou d'issue inconnue. Ne lève jamais.
 */
export async function retirerEtVerifier(
  bucket: Seau,
  chemins: string[],
  contexte: string,
  racine: string,
): Promise<BilanDuRetrait> {
  const { aRetirer, rendus, erreur } = await retirer(bucket, chemins, contexte, racine)
  const retires = cheminsRetires(aRetirer, rendus)
  const restesDuDossier = aRetirer.filter((c) => !retires.includes(c))
  if (restesDuDossier.length > 0) {
    console.error(
      `[${contexte}] fichier(s) ORPHELIN(S) laissé(s) dans ${bucket} : ${restesDuDossier.join(', ')}`,
      erreur ?? (rendus === null
        ? 'réponse du stockage illisible : rien ne s’y lit retiré'
        : 'le stockage ne les a pas rendus retirés (sa policy ne les ouvre pas à ce compte, ou ils étaient déjà absents)'),
    )
  }
  return { retires, restes: chemins.filter((c) => !retires.includes(c)) }
}

// UN ENVOI SANS RÉPONSE, RELU PAR SON RETRAIT (DEPOT-PERDU (A), 14/12/2026). La réponse du stockage perdue après l'écriture, le fichier
// restait déposé sans ligne, et l'écran disait « l'envoi a échoué » : le renvoi en déposait un second. Aucune ligne n'a été tentée,
// rien ne le désigne : le retirer ne peut défaire aucune pièce. Le retrait vérifié EST la relecture : le stockage rend ce qu'il a
// retiré, donc ce qui y était. `true` : le fichier y était, il est retiré ; `false` : rien ne s'y lit retiré — absent, ou le
// stockage encore injoignable (l'écran garde alors la phrase de l'issue inconnue). Ne lève jamais.
export async function retirerLEnvoiSansReponse(bucket: Seau, chemin: string, contexte: string, racine: string): Promise<boolean> {
  const bilan = await retirerEtVerifier(bucket, [chemin], contexte, racine)
  return bilan.retires.includes(chemin)
}
