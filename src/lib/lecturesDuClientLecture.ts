import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { messageErreur } from './messageErreur'
import { caseDossierDuRendu } from './caseDossier'
import { porteeDuRendu, type PorteeDesLectures } from './lecturesDuClient'

// La case « Dossier » de l'appelant, RELUE en base (`droits_sur_le_dossier`, au jeton de la session) pour les écrans du client
// que B6c resserre (B6b, seconde partie ; conception 61, § 6.6). Pas celle d'AuthContext, lue à la connexion : le cabinet a pu
// la décocher depuis, et un écran qui lirait le dossier entier sur une case périmée croirait vide ce que la base lui tait.

/** Relit la case ; un refus, une forme inattendue ou une exception : illisible, le côté fermé. */
export async function lireLaPorteeDesLectures(dossierId: string): Promise<PorteeDesLectures> {
  try {
    const { data, error } = await supabase.rpc('droits_sur_le_dossier', { p_dossier_id: dossierId })
    return porteeDuRendu(caseDossierDuRendu(data, error))
  } catch (e) {
    return { etat: 'illisible', motif: messageErreur(e, 'les droits de l’accès n’ont pas pu être lus') }
  }
}

const DOSSIER_ENTIER: PorteeDesLectures = { etat: 'dossier' }
const EN_COURS: PorteeDesLectures = { etat: 'en_cours' }

/**
 * La portée des lectures de l'accès sur ce dossier. `resserrees` baissé (le drapeau, passé par l'appelant) : le dossier entier,
 * sur-le-champ, sans AUCUN appel — l'écran d'hier, à la requête près. Levé : « en cours » jusqu'au retour, gardé avec son
 * dossier (un retour pour une société quittée ne s'affiche pas) ; sans dossier, illisible.
 */
export function usePorteeDesLectures(dossierId: string | null, resserrees: boolean): PorteeDesLectures {
  const [lue, setLue] = useState<{ dossierId: string; portee: PorteeDesLectures } | null>(null)
  useEffect(() => {
    if (!resserrees || dossierId === null) return
    let annule = false
    void lireLaPorteeDesLectures(dossierId).then((portee) => { if (!annule) setLue({ dossierId, portee }) })
    return () => { annule = true }
  }, [dossierId, resserrees])
  if (!resserrees) return DOSSIER_ENTIER
  if (dossierId === null) return { etat: 'illisible', motif: 'aucune société affichée' }
  return lue !== null && lue.dossierId === dossierId ? lue.portee : EN_COURS
}
