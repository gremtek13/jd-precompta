import { afterEach, describe, expect, it, vi } from 'vitest'
import { phraseDesRecouvrements } from './importReleve'

// REL-BQ1-Q10 (A), pas encore tranchée : la phrase d'un relevé qui en recouvre un autre dit, levé, que le mouvement entré deux fois se
// retire depuis la carte d'un relevé qui ne tient plus ; baissée, la phrase d'hier, à l'octet. Le drapeau joué par un accesseur.
const drapeau = vi.hoisted(() => ({ leve: false }))
vi.mock('./remedeDuReleve', async (original) => {
  const module = await original<typeof import('./remedeDuReleve')>()
  return { ...module, get REMEDE_DU_RELEVE_PREVU() { return drapeau.leve } }
})
afterEach(() => { drapeau.leve = false })

const RECOUVERT = [{ source: 'releve-juin.csv', du: '2026-06-01', au: '2026-06-30', mouvements: 12 }]

describe('phraseDesRecouvrements — sous le remède d’un relevé qui ne tient plus', () => {
  it('baissé : la phrase d’hier', () => {
    expect(phraseDesRecouvrements(RECOUVERT)).toMatch(/le dédoublonnage ne reconnaît que les mêmes date, libellé et montant, et aucun écran ne retire un mouvement importé\.$/)
  })
  it('levé : le retrait, depuis la carte d’un relevé contrôlé qui ne tient plus seulement', () => {
    drapeau.leve = true
    expect(phraseDesRecouvrements(RECOUVERT)).toMatch(/et un mouvement entré deux fois ne se retire ensuite que depuis la carte d’un relevé contrôlé qui ne tient plus\.$/)
  })
})
