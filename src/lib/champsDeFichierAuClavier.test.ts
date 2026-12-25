import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// LE CHAMP DE FICHIER RESTE DANS LE PARCOURS DU CLAVIER (25/12/2026). Six dépôts cachaient leur `<input type="file">` sous un
// libellé en forme de bouton par `display: none` ou `hidden` : Tab ne l'atteignait pas, et « Mes pièces », la photo de l'accueil,
// le dépôt depuis un mouvement de « Ma banque », « Ajouter des documents », le manifeste de la copie des fichiers et l'avis de
// Cotisations ne se déposaient qu'à la souris ou au doigt. Le champ se masque à la VUE seulement, par la classe
// `champ-de-fichier-masque` d'index.css (un pixel découpé), l'anneau de focus et l'aspect désactivé reportés sur le libellé.
//
// Le scanner part de TOUT `src/` (hors tests) et lit chaque élément `<input …/>` en entier : un champ de fichier qui porte
// `hidden`, `display: 'none'`, `visibility`, un `tabIndex` négatif ou `aria-hidden` est une faute, sans exception.

const racine = (chemin: string) => new URL(`../../${chemin}`, import.meta.url)

function champsDeFichier(): { fichier: string; ligne: number; corps: string }[] {
  const champs: { fichier: string; ligne: number; corps: string }[] = []
  for (const f of readdirSync(racine('src/'), { recursive: true }) as string[]) {
    if (!/\.tsx$/.test(f) || /\.test\.tsx$/.test(f)) continue
    const texte = readFileSync(racine(`src/${f}`), 'utf8')
    for (const m of texte.matchAll(/<input\b([\s\S]*?)\/>/g)) {
      if (!/type="file"/.test(m[1])) continue
      champs.push({ fichier: `src/${f}`, ligne: texte.slice(0, m.index).split('\n').length, corps: m[1] })
    }
  }
  return champs
}

/** Ce qui sort un champ du parcours du clavier, lu dans le corps de l'élément. */
function horsDuClavier(corps: string): boolean {
  return /display:\s*['"]none['"]/.test(corps) || /\shidden(\s|=|$)/.test(corps) || /visibility/.test(corps)
    || /tabIndex=\{\s*-/.test(corps) || /aria-hidden/.test(corps)
}

describe('les champs de fichier restent atteignables au clavier', () => {
  it('aucun champ de fichier n’est sorti du parcours du clavier', () => {
    const champs = champsDeFichier()
    // Le plancher : les sept dépôts corrigés sont dans le balayage, sans quoi « aucune faute » serait aussi ce que rend un
    // balayage aveugle.
    const lus = new Set(champs.map((c) => c.fichier))
    for (const f of [
      'src/pages/ClientUpload.tsx', 'src/pages/ClientHome.tsx', 'src/pages/ClientBanque.tsx', 'src/components/CopieDesFichiers.tsx',
      'src/pages/dossier/AjouterDocumentsModal.tsx', 'src/pages/dossier/CotisationsTab.tsx',
    ]) expect(lus).toContain(f)
    expect(champs.length).toBeGreaterThanOrEqual(20)
    expect(champs.filter((c) => horsDuClavier(c.corps)).map((c) => `${c.fichier}:${c.ligne}`)).toEqual([])
  })

  it('les champs masqués à la vue passent par la classe commune, et elle seule', () => {
    const masques = champsDeFichier().filter((c) => /champ-de-fichier-masque/.test(c.corps)).map((c) => c.fichier)
    expect(masques.sort()).toEqual([
      'src/components/CopieDesFichiers.tsx', 'src/pages/ClientBanque.tsx', 'src/pages/ClientHome.tsx',
      'src/pages/ClientUpload.tsx', 'src/pages/ClientUpload.tsx', 'src/pages/dossier/AjouterDocumentsModal.tsx',
    ])
  })

  it('la classe masque à la vue sans sortir du parcours, et reporte le focus et l’état désactivé sur le libellé', () => {
    const css = readFileSync(racine('src/index.css'), 'utf8')
    const regle = /\.champ-de-fichier-masque\s*\{([^}]*)\}/.exec(css)
    expect(regle).not.toBeNull()
    const corps = regle![1]
    expect(corps).toMatch(/position:\s*absolute/)
    expect(corps).toMatch(/width:\s*1px/)
    expect(corps).toMatch(/clip-path:\s*inset\(50%\)/)
    expect(corps).not.toMatch(/display:\s*none/)
    expect(corps).not.toMatch(/visibility/)
    // L'anneau du focus clavier, celui de tout ce qui est interactif (dérivé de la couleur d'accent, jamais une couleur en dur).
    expect(css).toMatch(/label:has\(> \.champ-de-fichier-masque:focus-visible\)\s*\{\s*outline: none; box-shadow: 0 0 0 3px var\(--ring-primary\);/)
    expect(css).toMatch(/\.btn:has\(> \.champ-de-fichier-masque:disabled\)/)
    // Un seul utilitaire de ce genre : la classe n'est déclarée qu'une fois.
    expect(css.match(/\.champ-de-fichier-masque\s*\{/g)).toHaveLength(1)
  })

  it('le scanner voit une faute plantée', () => {
    expect(horsDuClavier(' type="file" style={{ display: \'none\' }} ')).toBe(true)
    expect(horsDuClavier(' type="file" hidden aria-label="x" ')).toBe(true)
    // Relecture adverse du 25/12/2026 : `tabIndex={-1}` et `aria-hidden` sortent aussi le champ du parcours (ou du lecteur d'écran).
    expect(horsDuClavier(' type="file" className="champ-de-fichier-masque" tabIndex={-1} ')).toBe(true)
    expect(horsDuClavier(' type="file" className="champ-de-fichier-masque" aria-hidden="true" ')).toBe(true)
    expect(horsDuClavier(' type="file" className="champ-de-fichier-masque" ')).toBe(false)
  })
})
