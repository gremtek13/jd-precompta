import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const feuille = readFileSync(new URL('../index.css', import.meta.url), 'utf8')

// Le libellé d'un bouton radio d'un groupe (« Pour qui est cet accès ? ») restait sous son bouton quand il passait à la ligne :
// le groupe pose le bouton et son texte côte à côte, le texte aligné à droite du bouton sur toutes ses lignes.
describe('index.css — le libellé d’un bouton radio reste à droite de son bouton', () => {
  it('le groupe pose son libellé en ligne flexible, le bouton fixe en largeur', () => {
    expect(feuille).toMatch(/fieldset\.field:not\(\[style\]\) > label:has\(> input\[type="radio"\]\)\s*\{[^}]*display:\s*flex;[^}]*align-items:\s*flex-start/)
    expect(feuille).toMatch(/fieldset\.field:not\(\[style\]\) > label > input\[type="radio"\]\s*\{[^}]*flex:\s*none/)
  })
})
