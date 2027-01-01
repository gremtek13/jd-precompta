import { useEffect, useState } from 'react'
import { DEUX_FACTEURS_EXIGES_EXPORTE, type ExigenceLue } from './deuxFacteursExiges'
import { lireMonExigence } from './deuxFacteursExigesAppels'
import { niveauDuJeton } from './doubleAuthentification'

/**
 * Ce que la base exige du compte connecté (C7, second temps), lu par compte et par niveau, à `aal1` comme à `aal2` : depuis
 * prep-20#3 (relecture des préparées du 01/01/2027), une session `aal2` dont le second facteur a été retiré après son jeton
 * n'est plus satisfaite, et la porte doit le savoir. Relu au retour sur l'onglet (l'appareil d'à côté apprend le retrait sans
 * recharger la page) : la réponse d'avant reste pendant la relecture — la porte ne repasse pas par « Chargement… », qui
 * démonterait tout l'écran et sa saisie —, et une relecture ratée la garde (la base reste la garde ; seule une PREMIÈRE lecture
 * ratée ferme). Le drapeau baissé, rien n'est lu (la porte reste ouverte, comme hier). Une réponse pour un autre compte ou un
 * autre niveau ne s'affiche jamais : la clé la garde.
 */
export function useExigenceDeuxFacteurs(userId: string | null, jeton: string | null): ExigenceLue {
  const niveau = jeton ? niveauDuJeton(jeton) : null
  const cle = DEUX_FACTEURS_EXIGES_EXPORTE && userId !== null ? `${userId}|${niveau ?? '?'}` : null
  const [lue, setLue] = useState<{ cle: string | null; valeur: ExigenceLue }>({ cle: null, valeur: { etat: 'lecture' } })
  const [retours, setRetours] = useState(0)
  useEffect(() => {
    if (cle === null) return
    const auRetour = () => { if (document.visibilityState === 'visible') setRetours((n) => n + 1) }
    document.addEventListener('visibilitychange', auRetour)
    return () => document.removeEventListener('visibilitychange', auRetour)
  }, [cle])
  useEffect(() => {
    if (cle === null) return
    let annule = false
    void lireMonExigence().then((issue) => {
      if (annule) return
      setLue((avant) => {
        if (issue.ok) return { cle, valeur: { etat: 'lue', valeur: issue.valeur } }
        return avant.cle === cle && avant.valeur.etat === 'lue' ? avant : { cle, valeur: { etat: 'illisible' } }
      })
    })
    return () => { annule = true }
  }, [cle, retours])
  return lue.cle === cle ? lue.valeur : { etat: 'lecture' }
}
