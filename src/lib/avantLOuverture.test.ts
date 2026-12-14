import { describe, expect, it } from 'vitest'
import { horsDeLAvantOuverture } from './avantLOuverture'

// VUE-AVANTOUV-Q1 (A), 14/12/2026 : ce qui précède l'ouverture du dossier se tait ; sans ouverture, rien.
describe('ce qui précède l’ouverture', () => {
  const elements = [{ id: 'a', dates: ['2025-11-30'] }, { id: 'b', dates: ['2026-01-01'] }, { id: 'c', dates: [] }, { id: 'd', dates: ['2025-12-31', '2026-02-01'] }]
  it('se tait quand toutes ses dates précèdent l’ouverture ; une date à l’ouverture ou après, ou aucune, le garde', () => {
    expect(horsDeLAvantOuverture(elements, (e) => e.dates, '2026-01-01').map((e) => e.id)).toEqual(['b', 'c', 'd'])
  })
  it('sans ouverture lue, rien ne se tait', () => {
    expect(horsDeLAvantOuverture(elements, (e) => e.dates, null).map((e) => e.id)).toEqual(['a', 'b', 'c', 'd'])
  })
})
