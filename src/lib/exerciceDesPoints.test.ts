import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { exerciceDesDates } from './pointsDeLaChecklist'

// L'EXERCICE OÙ MÈNE LE BOUTON D'UN POINT DE LA VUE D'ENSEMBLE (relecture adverse du 28/11/2026) : leur année commune, « toutes »
// dès deux années ou une date absente (une pièce sans date ne se voit que sous « toutes »), rien sans élément.
describe('exerciceDesDates', () => {
  it('rend l’année commune, « toutes » dès deux années ou une date absente, rien sans élément', () => {
    expect(exerciceDesDates([])).toBeUndefined()
    expect(exerciceDesDates(['2025-01-01', '2025-12-31'])).toBe(2025)
    expect(exerciceDesDates(['2025-12-31', '2026-01-01'])).toBe('toutes')
    expect(exerciceDesDates(['2025-03-10', null])).toBe('toutes')
    expect(exerciceDesDates([undefined])).toBe('toutes')
  })
})

// Le bouton règle l'exercice de l'EN-TÊTE, que plusieurs onglets partagent : seul un point qui mène à un onglet que cet exercice
// filtre et dont les éléments s'y voient à leur date (Pièces : `date_piece` ; Banque : la date du mouvement) le porte. Lu comme
// texte, objet par objet jusqu'à son accolade fermante — un point s'écrit `{ id: '…', …, severite: '…' }`.
describe('les points qui portent un exercice', () => {
  const source = readFileSync(new URL('./pointsDeLaChecklist.ts', import.meta.url), 'utf8')
  const points: { id: string; corps: string }[] = []
  for (const m of source.matchAll(/\{\s*id: '([a-z0-9-]+)'/g)) {
    let profondeur = 0
    let i = m.index!
    for (; i < source.length; i++) {
      if (source[i] === '{') profondeur++
      else if (source[i] === '}' && --profondeur === 0) break
    }
    points.push({ id: m[1], corps: source.slice(m.index!, i) })
  }
  const avecExercice = points.filter((p) => /\bexercice: /.test(p.corps))

  it('lit les points — le plancher qui distingue « aucun » d’« aveugle »', () => {
    expect(points.length).toBeGreaterThanOrEqual(60)
    expect(avecExercice.length).toBeGreaterThanOrEqual(20)
  })

  it('ne mène qu’à Pièces ou à Banque', () => {
    // Cinq points choisissent leur cible par une fonction qui ne rend que 'banque' ou 'pieces' (son type de retour le dit :
    // `cibleDesAmendes`, `cibleDesAssurancesVie`, `cibleDesImpotsPersonnels`, `cibleDesIndemnitesJournalieres`, `cibleDesIndemnitesEnGainsDivers`) : nommées ici, jamais une forme libre.
    const ailleurs = avecExercice.filter((p) => !/cible: 'pieces'|cible: 'banque'|cible: cibleDes(?:Amendes|AssurancesVie|ImpotsPersonnels|IndemnitesJournalieres|IndemnitesEnGainsDivers)\(/.test(p.corps)).map((p) => p.id)
    expect(ailleurs).toEqual([])
  })
})
