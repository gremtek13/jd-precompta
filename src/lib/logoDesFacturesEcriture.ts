import { supabase } from './supabase'
import { messageErreur } from './messageErreur'
import { estUnDoublonDuStockage, logoPret, type LogoPret } from './logoDesFactures'
import { lireLeLogo } from './logoDesFacturesLecture'
import { CONNEXION_COUPEE_EN_TETE, estUneCoupureDuReseau } from './coupureDuReseau'

// LE DÉPÔT DU FICHIER D'UN LOGO DE FACTURE, DANS LE SEAU `ventes` (espace client, étape A5c2a). Le premier geste d'un logo
// posé ou changé ; le second, la version des paramètres qui le désigne (`enregistrerParametresFacturation`), est à l'écran,
// sous le même verrou. Les deux ne font pas une transaction : un fichier déposé dont la version est refusée RESTE dans le
// seau (A5C-Q3 : un logo qu'aucune version ne désigne plus reste là jusqu'à la suppression du dossier), et l'écran le dit.
//
// Le fichier est REJUGÉ ici, à l'instant du dépôt, par `logoPret` — le même juge que l'écran a consulté au choix : c'est lui
// qui rend le corps réétiqueté que le stockage jugera, et le nom du fichier est son empreinte. L'empreinte qu'on attend est
// celle que l'écran a montrée ; un fichier qui n'a plus la même ne part pas.
//
// Un NOM DÉJÀ PRIS n'est pas une faute : le nom d'un logo est son empreinte, reposer le même fichier bute sur l'unicité du
// seau (aucune mise à jour n'existe). Le fichier qui y est est alors RELU, son SHA-256 recalculé : le même, il est désigné
// sans nouveau dépôt ; autre chose, ou illisible, rien n'est enregistré. Tout refus se lève sous des mots neutres — le
// cabinet et le client les lisent —, et `messageErreur` dit celui du stockage.

/**
 * UN ENVOI COUPÉ AU MILIEU (relecture du 12/12/2026, la règle de l'import en lot, lib/importFichiers.ts) : le fichier a pu arriver
 * dans le seau sans que sa réponse revienne. Aucune version n'a été tentée — la phrase commune d'une coupure (« un enregistrement a
 * peut-être abouti ») et celle des gestes des ventes (« ton geste est peut-être enregistré ») le laissaient croire. Rien ne le
 * retire (une issue inconnue) ; reposer le même fichier le reprend sans nouveau dépôt, son nom étant son empreinte. Impersonnelle :
 * le cabinet et le client la lisent ; elle ne contient pas « avant la réponse », que `refusDUnGesteDesVentes` reconnaîtrait.
 */
export const ENVOI_DU_LOGO_SANS_REPONSE = `${CONNEXION_COUPEE_EN_TETE}. Faute de réponse, on ne sait pas si le fichier du logo est arrivé : `
  + 's’il l’est, aucune version des paramètres ne le désigne encore, et reposer le même fichier le reprendra.'

export interface DepotDuLogo {
  pret: LogoPret
  // Le fichier était déjà dans le seau (même empreinte, relue) : rien n'a été déposé.
  dejaLa: boolean
}

export async function deposerLeLogo(dossierId: string, fichier: Blob, empreinteAttendue: string): Promise<DepotDuLogo> {
  const pret = await logoPret(dossierId, fichier)
  if ('refus' in pret) throw new Error(`Ce logo n’est pas pris : ${pret.refus.message}.`)
  if (pret.empreinte !== empreinteAttendue) throw new Error('Le fichier choisi a changé depuis son choix : il faut le choisir de nouveau.')
  const { error } = await supabase.storage.from('ventes').upload(pret.chemin, pret.corps, { upsert: false })
  if (!error) return { pret, dejaLa: false }
  if (estUneCoupureDuReseau(error)) {
    console.error(`[logo des factures] l'envoi de ${pret.chemin} est resté sans réponse : le fichier a peut-être été reçu, sans version qui le désigne`)
    throw new Error(ENVOI_DU_LOGO_SANS_REPONSE)
  }
  if (!estUnDoublonDuStockage(error)) throw new Error(messageErreur(error, 'Le logo n’a pas pu être déposé.'))
  const present = await lireLeLogo({ chemin: pret.chemin, empreinte: pret.empreinte })
  if (present.etat === 'verifie') return { pret, dejaLa: true }
  const raison = present.etat === 'autre_empreinte'
    ? 'ce n’est pas ce logo (son empreinte diffère)'
    : present.etat === 'refuse' ? `le stockage refuse de le rendre (${present.motif})` : 'il n’a pas pu être relu pour le vérifier'
  throw new Error(`Un fichier de ce nom est déjà dans l’espace du dossier, mais ${raison} : rien n’est enregistré.`)
}
