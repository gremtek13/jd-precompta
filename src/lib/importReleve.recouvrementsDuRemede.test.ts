import { afterEach, describe, expect, it, vi } from 'vitest'
import { phraseDesRecouvrements } from './importReleve'

// REL-BQ1-Q10 (A), pas encore tranchée : la phrase d'un relevé qui en recouvre un autre dit, levé, que le mouvement entré deux fois se
// retire depuis la carte d'un relevé qui ne tient plus ; baissée, la phrase d'hier, à l'octet. Le drapeau joué par un accesseur.
// Les jumeaux à l'import (JUMEAUX-Q1 (A), levés le 20/12/2026) : le second paramètre, sous ses deux états, avec chacun du remède.
const drapeau = vi.hoisted(() => ({ leve: false }))
vi.mock('./remedeDuReleve', async (original) => {
  const module = await original<typeof import('./remedeDuReleve')>()
  return { ...module, get REMEDE_DU_RELEVE_PREVU() { return drapeau.leve } }
})
afterEach(() => { drapeau.leve = false })

const RECOUVERT = [{ source: 'releve-juin.csv', du: '2026-06-01', au: '2026-06-30', mouvements: 12 }]
const DEBUT = 'La période de ce relevé recouvre celle d’un relevé déjà importé : « releve-juin.csv » — 12 mouvements du 01/06/2026 au '
  + '30/06/2026. Si c’est le même relevé sous un autre format (PDF puis CSV, par exemple), '
const SANS_JUMEAUX = 'ses mouvements entreraient deux fois : le dédoublonnage ne reconnaît que les mêmes date, libellé et montant, '
const AVEC_JUMEAUX = 'le dédoublonnage n’écarte que les mêmes date, libellé et montant ; une opération au jour et au montant d’un mouvement '
  + 'déjà au relevé, sous un autre libellé, est listée sous une case ; toute autre — datée autrement par ce format — entrerait deux fois, '
const SANS_REMEDE = 'et aucun écran ne retire un mouvement importé.'
const AVEC_REMEDE = 'et un mouvement entré deux fois ne se retire ensuite que depuis la carte d’un relevé contrôlé qui ne tient plus.'

describe('phraseDesRecouvrements — sous le remède d’un relevé qui ne tient plus', () => {
  it('baissé, jumeaux baissés : la phrase d’hier, à l’octet', () => {
    expect(phraseDesRecouvrements(RECOUVERT, false)).toBe(DEBUT + SANS_JUMEAUX + SANS_REMEDE)
  })
  it('levé, jumeaux baissés : le retrait, depuis la carte d’un relevé contrôlé qui ne tient plus seulement', () => {
    drapeau.leve = true
    expect(phraseDesRecouvrements(RECOUVERT, false)).toBe(DEBUT + SANS_JUMEAUX + AVEC_REMEDE)
  })
})

describe('phraseDesRecouvrements — sous les jumeaux à l’import (JUMEAUX-Q1 (A))', () => {
  it('jumeaux levés, remède baissé : la liste sous une case, et ce qui entrerait encore deux fois', () => {
    expect(phraseDesRecouvrements(RECOUVERT, true)).toBe(DEBUT + AVEC_JUMEAUX + SANS_REMEDE)
  })
  it('jumeaux levés, remède levé', () => {
    drapeau.leve = true
    expect(phraseDesRecouvrements(RECOUVERT, true)).toBe(DEBUT + AVEC_JUMEAUX + AVEC_REMEDE)
  })
})
