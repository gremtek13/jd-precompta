// Utilitaires minimalistes de manipulation de couleur — servent uniquement à dériver automatiquement
// une teinte "survol" et une teinte "douce" (fond de badge) à partir de la seule couleur d'accent
// choisie par un cabinet (voir CabinetBrandingPage) : pas question de demander à quelqu'un de non
// technique de régler trois couleurs cohérentes entre elles alors qu'une seule a un sens pour lui.

function hexVersRgb(hex: string): [number, number, number] | null {
  const nettoye = hex.trim().replace('#', '')
  if (!/^[0-9a-fA-F]{6}$/.test(nettoye)) return null
  return [parseInt(nettoye.slice(0, 2), 16), parseInt(nettoye.slice(2, 4), 16), parseInt(nettoye.slice(4, 6), 16)]
}

function rgbVersHex(r: number, g: number, b: number): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')
  return `#${c(r)}${c(g)}${c(b)}`
}

export function estCouleurHexValide(hex: string): boolean {
  return hexVersRgb(hex) !== null
}

// LA FORME QUI S'ÉCRIT ET SE POSE (nl-6#1, relecture du 01/01/2027). `hexVersRgb` tolère une saisie sans « # » ou entourée
// d'espaces, mais CSS ne lit pas « 2f7a6f » comme une couleur : posée telle quelle dans `--color-primary`, elle ôtait leur fond
// aux boutons principaux du cabinet et de ses clients. Toute valeur écrite en base ou posée en CSS passe donc par ici : « #rrggbb »
// en minuscules, ou nul — ce qui répare aussi une valeur déjà écrite sans dièse.
export function normaliserCouleurHex(hex: string): string | null {
  const rgb = hexVersRgb(hex)
  return rgb === null ? null : rgbVersHex(...rgb)
}

// Mélange vers le blanc (ratio 0 = couleur d'origine, 1 = blanc pur) — sert de fond pour les badges et
// zones "douces" (voir --color-primary-light).
export function eclaircir(hex: string, ratio: number): string {
  const rgb = hexVersRgb(hex)
  if (!rgb) return hex
  const [r, g, b] = rgb
  return rgbVersHex(r + (255 - r) * ratio, g + (255 - g) * ratio, b + (255 - b) * ratio)
}

// Mélange vers le noir — sert d'état "survol" (voir --color-primary-hover).
export function assombrir(hex: string, ratio: number): string {
  const rgb = hexVersRgb(hex)
  if (!rgb) return hex
  const [r, g, b] = rgb
  return rgbVersHex(r * (1 - ratio), g * (1 - ratio), b * (1 - ratio))
}

// LE CONTRASTE DU TEXTE BLANC SUR L'ACCENT (relecture adverse du 12/12/2026). Les boutons principaux écrivent en blanc sur
// `--color-primary` (index.css, `.btn-primary`) : un accent clair, choisi par un cabinet, les rendait illisibles sans que l'écran
// de la charte le dise. Le rapport se calcule selon WCAG 2.1 (définitions « relative luminance » et « contrast ratio » :
// (L1 + 0,05) / (L2 + 0,05)) ; le critère 1.4.3 demande 4,5:1 pour un texte de taille normale. Nul pour une couleur illisible.
export const CONTRASTE_MINIMAL_DU_TEXTE = 4.5

function luminanceRelative([r, g, b]: [number, number, number]): number {
  const canal = (v: number) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b)
}

/** Le rapport de contraste du blanc sur cette couleur (1 à 21), ou nul si elle n'est pas un hexadécimal à six chiffres. */
export function contrasteDuBlancSur(hex: string): number | null {
  const rgb = hexVersRgb(hex)
  return rgb === null ? null : 1.05 / (luminanceRelative(rgb) + 0.05)
}
