import {
  cheminDUnDocumentDuCabinet, preparerDocumentDuCabinet, TYPES_DES_DOCUMENTS_DU_CABINET, type TypeDUnDocumentDuCabinet,
} from './bornesStockage'
import { refusDeLaPublication } from './documentsEtDemandes'
import { empreinteSha256 } from './logoDesFactures'
import { finDePhrase, messageErreur } from './messageErreur'
import { avecLeFichierLaisse, fichierLaisseAuCabinet } from './orphelinDuDepot'
import { refusRenduParLaBase, retirerEtVerifier } from './stockage'
import { CONNEXION_COUPEE_EN_TETE, estUneCoupureDuReseau } from './coupureDuReseau'
import { supabase } from './supabase'
import type { DocumentDuCabinet } from './documentsEtDemandesVue'

// DÉPOSER PUIS PUBLIER UN DOCUMENT DU CABINET (espace client, ligne 51.5, étape B3a ; la base : B2). Deux temps, que la
// base exige dans cet ordre : le fichier dans le seau privé `documents-cabinet`, sous `<dossier>/<document>/<empreinte>.<ext>`
// (le nom d'origine n'y va jamais), puis `publier_document_du_cabinet`, qui lit son type et son poids DANS le stockage et
// écrit la ligne. L'identifiant du document se tire ici : le chemin le porte, et la fonction le reprend.
//
// Le fichier est jugé AVANT tout envoi (`preparerDocumentDuCabinet` : la signature, jamais le nom ni le type du navigateur ;
// 20 Mio) et la saisie aussi (`refusDeLaPublication`, les mots de la base). L'appelant tient le verrou.
//
// LE FICHIER D'UNE PUBLICATION REFUSÉE (relecture du 12/12/2026, la règle de DEPOT-CABINET-Q1 (A), comme lib/importFichiers.ts) :
// hier il restait dans le seau sans ligne, toujours. Il se retire sur un REFUS que la base a rendu (`refusRenduParLaBase` :
// rien n'est écrit), le retrait vérifié sur ce que le stockage rend (`retirerEtVerifier`) — la policy du seau n'ouvre la
// suppression qu'au chef du cabinet du dossier : pour un membre de l'équipe, le fichier reste, et le message le dit. Sans
// réponse de la base, il ne se retire pas : le document a peut-être été publié, et le retirer lui ôterait son fichier.

/** Le type que le préparateur a décidé, relu dans la liste fermée du seau : le chemin en tire son extension. */
const estUnTypeDeDocument = (type: string): type is TypeDUnDocumentDuCabinet =>
  (TYPES_DES_DOCUMENTS_DU_CABINET as readonly string[]).includes(type)

/** Ajouté au refus quand la base n'a pas répondu à la publication : le document l'a peut-être été, son fichier reste. */
export const PUBLICATION_INCERTAINE = 'faute de réponse, on ne sait pas si le document a été publié : le fichier envoyé n’a pas été retiré'

export type IssueDeLaPublication =
  | { ok: true; document: DocumentDuCabinet }
  // `incertaine` : la base n'a pas rendu de refus (connexion coupée, réponse perdue) — le document est PEUT-ÊTRE publié, et
  // l'écran retient le même envoi tant que sa saisie reste ouverte (relecture adverse du câblage, 12/12/2026).
  | { ok: false; message: string; incertaine?: true }

export async function deposerEtPublierUnDocument(
  dossierId: string, saisie: { titre: string; nature: string; exercice: number | null }, fichier: File,
): Promise<IssueDeLaPublication> {
  const refus = refusDeLaPublication({ ...saisie, nomFichier: fichier.name })
  if (refus !== null) return { ok: false, message: refus }
  const pret = await preparerDocumentDuCabinet(fichier)
  if ('refus' in pret) return { ok: false, message: `Le fichier n’est pas déposé : ${pret.refus.message}.` }
  const documentId = crypto.randomUUID()
  const type = pret.type
  const chemin = estUnTypeDeDocument(type) ? cheminDUnDocumentDuCabinet(dossierId, documentId, await empreinteSha256(pret.corps), type) : null
  if (chemin === null) return { ok: false, message: 'Le chemin du fichier n’a pas pu se composer : rien n’est déposé.' }
  const { error: erreurDuDepot } = await supabase.storage.from('documents-cabinet').upload(chemin, pret.corps, {
    upsert: false, contentType: pret.type,
  })
  if (erreurDuDepot) {
    // UN ENVOI COUPÉ AU MILIEU (relecture du 12/12/2026, la règle de l'import en lot, lib/importFichiers.ts) : le fichier a pu
    // arriver dans le seau sans que sa réponse revienne, et aucune ligne ne le désigne. Rien ne le retire (une issue inconnue), et
    // l'échec le dit — « n'est pas déposé » l'affirmait.
    if (estUneCoupureDuReseau(erreurDuDepot)) {
      console.error(`[documents du cabinet] l'envoi de ${chemin} est resté sans réponse : le fichier a peut-être été reçu, sans ligne qui le désigne`)
      return { ok: false, message: avecLeFichierLaisse(CONNEXION_COUPEE_EN_TETE, fichierLaisseAuCabinet('envoi_sans_reponse', 1)) }
    }
    return { ok: false, message: `Le fichier n’est pas déposé : ${finDePhrase(messageErreur(erreurDuDepot, 'refus du stockage'))}` }
  }
  const { data, error } = await supabase.rpc('publier_document_du_cabinet', {
    p_dossier_id: dossierId, p_document_id: documentId, p_titre: saisie.titre, p_nature: saisie.nature,
    p_exercice: saisie.exercice, p_nom_fichier: fichier.name, p_chemin: chemin,
  })
  if (error) {
    const refus = `Le document n’est pas publié : ${messageErreur(error, 'refus de la base')}`
    // Une coupure ne dit pas « n'est pas publié » : la suite dit déjà l'issue inconnue.
    if (!refusRenduParLaBase(error)) {
      return { ok: false, incertaine: true, message: avecLeFichierLaisse(estUneCoupureDuReseau(error) ? CONNEXION_COUPEE_EN_TETE : refus, PUBLICATION_INCERTAINE) }
    }
    const bilan = await retirerEtVerifier('documents-cabinet', [chemin], 'publication d’un document du cabinet', dossierId)
    return { ok: false, message: avecLeFichierLaisse(refus, bilan.restes.length > 0 ? fichierLaisseAuCabinet('reste', 1) : null) }
  }
  return { ok: true, document: data as DocumentDuCabinet }
}
