import { describe, expect, it } from 'vitest'
import { PHRASE_DE_L_OPTAM, phraseDeLOptam } from './aideOptamNonEstimee'
import type { ProfessionLiberale } from './types'

describe('l’aide de l’OPTAM, dite et jamais estimée (PAMC-010)', () => {
  it('se dit sous l’estimation d’un médecin de secteur 2 seulement', () => {
    expect(phraseDeLOptam('medecin_secteur_2')).toBe(PHRASE_DE_L_OPTAM)
    const autres: (ProfessionLiberale | null)[] = ['medecin_secteur_1', 'auxiliaire_medical', 'sage_femme', 'chirurgien_dentiste', 'liberal_cipav', null]
    for (const p of autres) expect(phraseDeLOptam(p)).toBeNull()
  })

  it('nomme l’OPTAM, les rubriques de la notice, et ce que l’estimation compte à la place', () => {
    expect(PHRASE_DE_L_OPTAM).toMatch(/^Médecin de secteur 2 adhérent à l’OPTAM ou à l’OPTAM-CO : /)
    expect(PHRASE_DE_L_OPTAM).toMatch(/rubriques DSAX et DSAY/)
    expect(PHRASE_DE_L_OPTAM).toMatch(/n’est pas estimée ; l’estimation compte ses cotisations entières à sa charge/)
    // Aucun montant ni taux : la règle de l'aide n'est pas relue à sa source.
    expect(PHRASE_DE_L_OPTAM.replaceAll('secteur 2', 'secteur')).not.toMatch(/\d|%|€/)
  })
})
