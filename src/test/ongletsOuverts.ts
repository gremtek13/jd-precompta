import { vi } from 'vitest'

// UN FAUX `window.open` FIDÈLE À CE QUE FAIT lib/apercu.ts DEPUIS LE 18/12/2026 : l'onglet s'ouvre VIDE dans le geste, puis
// reçoit l'adresse signée par `location.replace`, ou se referme sur un refus. Un test d'écran lit ici ce que l'opérateur verrait :
// les adresses où un onglet est arrivé (`adresses`), les onglets ouverts puis refermés (`refermes`), et ce que `window.open`
// a reçu (`appels`, pour prouver qu'il part vide). `bloquer` modélise le navigateur qui refuse la fenêtre : `null`.

export interface OngletFactice {
  opener: unknown
  closed: boolean
  /** L'adresse où l'onglet a été mené, `null` tant qu'il est vide. */
  adresse: string | null
  location: { replace: (url: string) => void }
  close: () => void
}

export interface OngletsOuverts {
  /** Ce que `window.open` a reçu, dans l'ordre ; `contexte`, ce que l'observateur donné a rendu à cet instant-là. */
  appels: { url: string; cible: string | undefined; contexte?: unknown }[]
  onglets: OngletFactice[]
  /** Les adresses où un onglet est arrivé, dans l'ordre. */
  adresses: () => string[]
  /** Le nombre d'onglets ouverts puis refermés sans adresse. */
  refermes: () => number
  /** Mis à vrai, le navigateur refuse la fenêtre. */
  bloquer: boolean
}

// `observer`, s'il est donné, est lu À L'INSTANT de chaque ouverture : un test y prouve ce qui s'est fait AVANT (une lecture en
// base qui ne doit pas précéder l'onglet, sans quoi Safari iOS le refuserait).
export function espionnerLesOnglets(observer?: () => unknown): OngletsOuverts {
  const etat: OngletsOuverts = {
    appels: [],
    onglets: [],
    adresses: () => etat.onglets.flatMap((o) => (o.adresse === null ? [] : [o.adresse])),
    refermes: () => etat.onglets.filter((o) => o.closed && o.adresse === null).length,
    bloquer: false,
  }
  vi.spyOn(window, 'open').mockImplementation((url?: string | URL, cible?: string) => {
    etat.appels.push(observer ? { url: String(url ?? ''), cible, contexte: observer() } : { url: String(url ?? ''), cible })
    if (etat.bloquer) return null
    const onglet: OngletFactice = {
      opener: window,
      closed: false,
      adresse: null,
      location: { replace: (adresse: string) => { onglet.adresse = adresse } },
      close: () => { onglet.closed = true },
    }
    etat.onglets.push(onglet)
    return onglet as unknown as Window
  })
  return etat
}
