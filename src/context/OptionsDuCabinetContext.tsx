import { useEffect, useState, type ReactNode } from 'react'
import { useAuth } from './AuthContext'
import { EN_LECTURE, etatDeLaLecture, ModulesFournis, TOUT_OUVERT_SANS_LECTURE, useModulesOuverts, type EtatDesModules } from './ModulesOuverts'
import { droitsSur, type DroitsAcces } from '../lib/droitsAccesParDossier'
import { droitsMasques, OPTIONS_DES_CABINETS_PREVUES } from '../lib/modulesDuCabinet'
import { lireLesModulesDuCabinet, lireLesModulesDuDossier } from '../lib/optionsDuCabinetLecture'

// LE FOURNISSEUR DES MODULES OUVERTS (conception 56, § 2.3, lot OPT3), sur le patron d'`AuthContext` : une lecture au
// changement d'IDENTIFIANT de ce qu'elle lit — le cabinet du compte du cabinet, la société affichée du client —, jamais à
// chaque retour sur l'onglet. La réponse se garde avec sa clé : une réponse pour une autre clé ne s'affiche pas, l'état repart
// en lecture. Ce que les écrans lisent : ModulesOuverts.tsx (`useModulesOuverts`).
//
// HORS D'UN DOSSIER SEULEMENT, côté cabinet (OPT3-Q1 (A), 19/11/2026) : la coque, la liste, le tableau de bord suivent le cabinet
// du compte ; à l'intérieur d'un dossier, ModulesDuDossier.tsx les remplace par ceux du cabinet DU DOSSIER.

/** La clé de ce que la coque lit : `cabinet:<id>` ou `dossier:<id>`, ou nul quand rien n'est à lire. */
export function cleDesOptions(role: 'cabinet' | 'client' | null, cabinetId: string | null, dossierId: string | null): string | null {
  if (role === 'cabinet') return cabinetId ? `cabinet:${cabinetId}` : null
  if (role === 'client') return dossierId ? `dossier:${dossierId}` : null
  return null
}

/** `prevues` : le drapeau, en propriété pour que les tests jouent ses deux états. */
export function OptionsDuCabinetProvider({ children, prevues = OPTIONS_DES_CABINETS_PREVUES }: { children: ReactNode; prevues?: boolean }) {
  const { role, monCabinetId, dossierActifId, isSuperAdmin } = useAuth()
  const cle = cleDesOptions(role, monCabinetId, dossierActifId)
  const [lu, setLu] = useState<{ cle: string; etat: EtatDesModules } | null>(null)

  useEffect(() => {
    // Le drapeau baissé : aucune lecture, jamais.
    if (!prevues || cle === null) return
    let annule = false
    const separateur = cle.indexOf(':')
    const id = cle.slice(separateur + 1)
    const lecture = cle.slice(0, separateur) === 'cabinet' ? lireLesModulesDuCabinet(id, prevues) : lireLesModulesDuDossier(id, prevues)
    void lecture.then((resultat) => {
      if (!annule) setLu({ cle, etat: etatDeLaLecture(resultat) })
    })
    return () => { annule = true }
  }, [cle, prevues])

  let valeur: EtatDesModules
  if (!prevues) valeur = TOUT_OUVERT_SANS_LECTURE
  else if (cle === null) {
    // Le super-administrateur dont le compte n'a PAS de cabinet n'a pas d'options à lire : hors d'un dossier, tout ouvert, sans
    // bandeau (décision de la session du 19/11/2026) ; dans un dossier, ceux du cabinet du dossier (ModulesDuDossier.tsx,
    // OPT3-Q1). Un autre compte du cabinet dont le cabinet n'est pas connu ne se juge pas : fermé. Un client sans société
    // affichée (ou une session sans rôle) n'a rien à ouvrir.
    if (role === 'cabinet' && isSuperAdmin) valeur = TOUT_OUVERT_SANS_LECTURE
    else valeur = role === 'cabinet' ? { etat: 'illisibles', ouverts: [], motif: 'le cabinet du compte n’est pas connu' } : { etat: 'lus', ouverts: [] }
  } else valeur = lu !== null && lu.cle === cle ? lu.etat : EN_LECTURE

  return <ModulesFournis etat={valeur}>{children}</ModulesFournis>
}

/** Les droits de la société AFFICHÉE du client, chaque case masquée par son module (`droitsMasques`) : ce que les routes, les
 *  entrées et les tuiles lisent. Tous les modules ouverts, ce sont les droits d'hier, champ par champ. */
export function useDroitsAffiches(): DroitsAcces {
  const { droitsParDossier, dossierActifId } = useAuth()
  const { ouverts } = useModulesOuverts()
  return droitsMasques(droitsSur(droitsParDossier ?? {}, dossierActifId), ouverts)
}
