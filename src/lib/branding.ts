import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { useAuth } from '../context/AuthContext'
import { assombrir, eclaircir, normaliserCouleurHex } from './colors'
import { manifesteDuCabinet } from './manifesteCabinet'
import { cabinetDeLaCharte } from './cabinetDeLaCharte'
import { chargerPoliceCabinet, estPoliceCabinet } from './polices'

export interface CabinetBranding {
  nom: string
  couleurPrimaire: string | null
  policeGoogleFont: string | null
  logoUrl: string | null
}

// CabinetBrandingPage (formulaire) et Layout (application réelle de la charte) montent chacun leur
// propre instance de useCabinetBranding — sans ce petit bus d'événements, enregistrer un changement
// dans le formulaire n'avait aucun moyen de prévenir l'instance de Layout déjà montée, qui ne
// rechargeait donc qu'au prochain rechargement complet de la page (bug remonté : "ça change pas").
const EVENEMENT_MAJ = 'cabinet-branding:maj'

export function signalerMajBranding() {
  window.dispatchEvent(new Event(EVENEMENT_MAJ))
}

// Icônes par défaut (voir index.html, data-favicon-default) détachées du <head> pendant qu'un logo de
// cabinet est actif, pour les remettre à l'identique dès qu'il n'y en a plus. Au niveau du module (pas
// d'un state React) : Layout et CabinetBrandingPage montent chacun leur propre instance du hook (voir
// plus haut), les deux doivent partager la même mémoire de "qu'est-ce qui a été détaché" plutôt que
// risquer une double détache ou un oubli de restauration selon l'instance qui se démonte en premier.
let iconesDefautDetachees: Element[] | null = null
// URL blob du dernier manifest reconstruit (voir plus bas) — révoquée avant d'en créer une nouvelle,
// sinon chaque changement de cabinet/couleur en accumule une de plus pour la durée de l'onglet.
let dernierManifestBlobUrl: string | null = null

function appliquerFaviconCabinet(logoUrl: string | null, nom: string | null, couleurPrimaire: string | null) {
  // Toujours reconstruites depuis zéro (jamais réutilisées) : plus simple que de comparer à l'état
  // précédent, et sans coût réel vu le nombre de nœuds en jeu.
  document.querySelectorAll('[data-cabinet-favicon]').forEach((el) => el.remove())
  const ancienLienManifest = document.querySelector('link[rel="manifest"]') as HTMLLinkElement | null

  if (logoUrl) {
    if (!iconesDefautDetachees) {
      iconesDefautDetachees = [...document.querySelectorAll('[data-favicon-default]')]
      iconesDefautDetachees.forEach((el) => el.remove())
    }
    for (const rel of ['icon', 'apple-touch-icon']) {
      const lien = document.createElement('link')
      lien.rel = rel
      // Pas de type/sizes fixe : le logo uploadé peut être .png/.jpg/.svg/.webp, de dimensions
      // quelconques (voir CabinetBrandingPage) — laisser le navigateur sniffer plutôt que de mentir
      // sur le format évite qu'il rejette silencieusement l'icône par mismatch type/contenu.
      lien.href = logoUrl
      lien.setAttribute('data-cabinet-favicon', 'true')
      document.head.appendChild(lien)
    }
    // Le manifest statique (public/manifest.webmanifest) ne peut pas varier par cabinet — une seule
    // build pour toute la plateforme — donc reconstruit ici à la volée et servi via une URL blob. C'est
    // lui qui décide du nom et de l'icône de l'application INSTALLÉE (ordinateur comme Android) ; iOS
    // s'appuie sur apple-touch-icon ci-dessus. Ses adresses doivent être absolues : voir
    // lib/manifesteCabinet.ts, où vit la raison.
    const manifest = manifesteDuCabinet({ origine: window.location.origin, nom, logoUrl, couleurPrimaire })
    if (dernierManifestBlobUrl) URL.revokeObjectURL(dernierManifestBlobUrl)
    dernierManifestBlobUrl = URL.createObjectURL(new Blob([JSON.stringify(manifest)], { type: 'application/json' }))
    if (ancienLienManifest) ancienLienManifest.href = dernierManifestBlobUrl
  } else if (iconesDefautDetachees) {
    iconesDefautDetachees.forEach((el) => document.head.appendChild(el))
    iconesDefautDetachees = null
    if (ancienLienManifest) ancienLienManifest.href = '/manifest.webmanifest'
    if (dernierManifestBlobUrl) {
      URL.revokeObjectURL(dernierManifestBlobUrl)
      dernierManifestBlobUrl = null
    }
  }
}

// Charte graphique par cabinet (voir CabinetBrandingPage) — appliquée aussi bien aux comptables du
// cabinet qu'à ses clients, les deux partageant le même Layout : la couleur d'accent et la police
// choisies par un cabinet remplacent le turquoise/Inter par défaut de JD Precompta pour tout le monde
// connecté sous ce cabinet, comptables comme clients. Rien ne change pour un cabinet qui n'a encore
// rien configuré (couleur_primaire nulle) — les valeurs par défaut du CSS restent actives.
//
// Le cabinet qui habille l'écran se choisit dans `cabinetDeLaCharte` : pour un client, celui de la société AFFICHÉE
// (ligne 23.21). La charte lue se garde AVEC l'identifiant du cabinet lu : une réponse arrivée pour une société quittée
// ne s'applique pas, et rien ne s'affiche d'un cabinet avant que SA lecture soit revenue. Une lecture en échec ou vide
// tombe du côté sûr — la charte de l'application, jamais celle d'un autre cabinet.
export function useCabinetBranding(): CabinetBranding | null {
  const { role, monCabinetId, mesSocietes, dossierActifId } = useAuth()
  const cabinetCible = cabinetDeLaCharte({ role, monCabinetId, mesSocietes, dossierActifId })
  const [lue, setLue] = useState<{ cabinetId: string; charte: CabinetBranding | null } | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    function surMaj() { setVersion((v) => v + 1) }
    window.addEventListener(EVENEMENT_MAJ, surMaj)
    return () => window.removeEventListener(EVENEMENT_MAJ, surMaj)
  }, [])

  useEffect(() => {
    let annule = false
    if (!cabinetCible) return
    const cabinetLu = cabinetCible
    supabase
      .from('cabinets')
      .select('nom, couleur_primaire, police_google_font, logo_storage_path')
      .eq('id', cabinetLu)
      .maybeSingle()
      .then(({ data, error }) => {
        if (annule) return
        if (error || !data) {
          setLue({ cabinetId: cabinetLu, charte: null })
          return
        }
        const logoUrl = data.logo_storage_path
          ? supabase.storage.from('cabinet-logos').getPublicUrl(data.logo_storage_path).data.publicUrl
          : null
        setLue({
          cabinetId: cabinetLu,
          charte: { nom: data.nom, couleurPrimaire: data.couleur_primaire, policeGoogleFont: data.police_google_font, logoUrl },
        })
      }, () => {
        if (!annule) setLue({ cabinetId: cabinetLu, charte: null })
      })
    return () => { annule = true }
  }, [cabinetCible, version])

  // Déduite, jamais posée : la charte lue ne vaut que pour le cabinet qui habille l'écran MAINTENANT.
  const branding = cabinetCible !== null && lue?.cabinetId === cabinetCible ? lue.charte : null

  // Couleur : posée en style inline sur la racine — priorité systématique sur les valeurs de
  // index.css (thème clair ou sombre), qui restent la référence pour tout cabinet n'ayant rien
  // configuré. Trois variables à couvrir, pas seulement --color-primary : sans les deux autres, les
  // badges/survols garderaient la teinte JD par défaut à côté du nouvel accent, un mélange incohérent.
  useEffect(() => {
    const racine = document.documentElement
    // La valeur normalisée, jamais la chaîne lue : « 2f7a6f » n'est pas une couleur pour CSS (nl-6#1).
    const couleur = branding?.couleurPrimaire ? normaliserCouleurHex(branding.couleurPrimaire) : null
    if (couleur) {
      racine.style.setProperty('--color-primary', couleur)
      racine.style.setProperty('--color-primary-hover', assombrir(couleur, 0.12))
      racine.style.setProperty('--color-primary-light', eclaircir(couleur, 0.88))
    } else {
      racine.style.removeProperty('--color-primary')
      racine.style.removeProperty('--color-primary-hover')
      racine.style.removeProperty('--color-primary-light')
    }
    return () => {
      racine.style.removeProperty('--color-primary')
      racine.style.removeProperty('--color-primary-hover')
      racine.style.removeProperty('--color-primary-light')
    }
  }, [branding?.couleurPrimaire])

  // Favicon/icône d'écran d'accueil : reprend le logo du cabinet s'il en a un (voir
  // appliquerFaviconCabinet ci-dessus) — pas de nettoyage au démontage : quand branding.logoUrl
  // repasse à null (déconnexion, cabinet sans logo), cette même fonction revient déjà d'elle-même
  // aux icônes par défaut, inutile de dupliquer cette logique dans un retour de useEffect.
  useEffect(() => {
    appliquerFaviconCabinet(branding?.logoUrl ?? null, branding?.nom ?? null, branding?.couleurPrimaire ?? null)
  }, [branding?.logoUrl, branding?.nom, branding?.couleurPrimaire])

  // Police : servie par l'application elle-même et chargée pour le seul cabinet qui l'a choisie (voir
  // lib/polices.ts — plus rien ne part chez Google), puis appliquée au <body> — jamais sur :root, pour
  // ne pas casser d'éventuelles polices à part déjà choisies via une règle CSS plus spécifique
  // ailleurs (aucune actuellement, mais un <body> reste le point d'entrée le plus sûr). Un nom hors de
  // la liste garde la police par défaut. La colonne s'appelle toujours `police_google_font` : la
  // renommer coûterait une migration pour un nom, pas pour un comportement.
  useEffect(() => {
    const police = branding?.policeGoogleFont
    if (!police || !estPoliceCabinet(police)) return
    chargerPoliceCabinet(police).catch((erreur: unknown) => {
      // Sans ses fichiers, le navigateur passe à la police suivante de la pile : l'écran reste
      // lisible, l'échec ne mérite pas de message, mais il se journalise.
      console.error(`Police du cabinet non chargée (${police}) :`, erreur)
    })
    document.body.style.fontFamily = `"${police}", "Inter", -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`
    return () => { document.body.style.fontFamily = '' }
  }, [branding?.policeGoogleFont])

  return branding
}
