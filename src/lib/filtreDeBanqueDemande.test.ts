import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { filtreDeBanqueDuDetail, filtreDemandePour, nomDuFiltreDesStatuts } from './filtreDeBanqueDemande'

// VUE-Q3 (A) : le bouton d'un point ouvre Banque sur le filtre que son détail désigne. Données FICTIVES.
describe('filtreDeBanqueDuDetail', () => {
  it('lit le filtre que la phrase nomme, et rien d’autre', () => {
    expect(filtreDeBanqueDuDetail('Dans Banque, filtre « Rapprochés » : ils portent la pastille.')).toBe('rapprochee')
    expect(filtreDeBanqueDuDetail('Dans Banque, filtre « Non rapprochés » : réservés.')).toBe('non_rapprochee')
    expect(filtreDeBanqueDuDetail('Dans Banque, filtre « Ignorés » : 3 mouvements.')).toBe('ignoree')
    expect(filtreDeBanqueDuDetail('Dans Banque, filtre « Tous ».')).toBe('toutes')
    expect(filtreDeBanqueDuDetail('Dans Banque, filtre « Tout ce qui brille »')).toBeNull()
    expect(filtreDeBanqueDuDetail('Importer le relevé manquant')).toBeNull()
    expect(filtreDeBanqueDuDetail(undefined)).toBeNull()
  })

  // Le relevé part de TOUT le texte des points : chaque « Dans Banque, filtre « … » » nomme un filtre connu — sinon le bouton
  // tairait le filtre que la phrase dit. Le plancher dit que le relevé voit quelque chose.
  it('chaque filtre que les points nomment dans Banque est connu', () => {
    const source = readFileSync(new URL('./pointsDeLaChecklist.ts', import.meta.url), 'utf8')
    const phrases = [...source.matchAll(/Dans Banque, filtre « [^»]+ »/g)].map((m) => m[0])
    expect(phrases.length).toBeGreaterThanOrEqual(6)
    for (const phrase of phrases) expect([phrase, filtreDeBanqueDuDetail(phrase)]).not.toEqual([phrase, null])
  })
})

describe('nomDuFiltreDesStatuts', () => {
  it('le statut commun, sinon « Tous » ; relu, il redonne le filtre (relecture du 02/12/2026)', () => {
    expect(nomDuFiltreDesStatuts(['rapprochee', 'rapprochee'])).toBe('Rapprochés')
    expect(nomDuFiltreDesStatuts(['ignoree'])).toBe('Ignorés')
    expect(nomDuFiltreDesStatuts(['non_rapprochee'])).toBe('Non rapprochés')
    expect(nomDuFiltreDesStatuts(['rapprochee', 'ignoree'])).toBe('Tous')
    expect(nomDuFiltreDesStatuts(['rapprochee', undefined])).toBe('Tous')
    expect(nomDuFiltreDesStatuts([])).toBe('Tous')
    for (const s of ['rapprochee', 'ignoree', 'non_rapprochee'] as const) {
      expect(filtreDeBanqueDuDetail(`Dans Banque, filtre « ${nomDuFiltreDesStatuts([s])} ».`)).toBe(s)
    }
  })
})

describe('filtreDemandePour', () => {
  it('ne rend la demande qu’à son dossier', () => {
    const demande = { dossierId: 'd1', filtre: 'rapprochee' as const }
    expect(filtreDemandePour(demande, 'd1')).toBe(demande)
    expect(filtreDemandePour(demande, 'd2')).toBeNull()
    expect(filtreDemandePour(null, 'd1')).toBeNull()
  })
})
