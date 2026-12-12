// Thème clair/sombre — bascule manuelle persistée, avec le système comme réglage initial (voir aussi
// le script inline dans index.html qui pose l'attribut avant le premier rendu pour éviter le flash).
import { useEffect, useState } from 'react'

export type Theme = 'light' | 'dark'

const STORAGE_KEY = 'jd-precompta-theme'

// Un navigateur qui refuse le stockage (Safari sous « Bloquer tous les cookies » lève une SecurityError dès `getItem`) faisait
// lever le premier rendu de la coque (relecture adverse du 12/12/2026) : illisible, le thème du système ; non retenu, celui
// de l'onglet.
function themeRetenu(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

function themeInitial(): Theme {
  const stored = themeRetenu()
  if (stored === 'light' || stored === 'dark') return stored
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(themeInitial)

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    try {
      localStorage.setItem(STORAGE_KEY, theme)
    } catch {
      // Stockage refusé : le thème vaut pour cet onglet.
    }
  }, [theme])

  function toggleTheme() {
    setTheme((t) => (t === 'dark' ? 'light' : 'dark'))
  }

  return { theme, toggleTheme }
}
