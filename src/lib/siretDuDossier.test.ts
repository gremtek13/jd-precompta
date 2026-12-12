import { describe, expect, it } from 'vitest'
import { avisDuSiretDuDossier, siretDuDossierAEnregistrer } from './siretDuDossier'

// Le SIRET d'un dossier : enregistré sans ses blancs (la base ne reconnaît que des chiffres), et dit avant le clic quand il est
// mal formé — jamais refusé. Les SIRET d'essai sont fictifs ; leur clé est calculée.
const VALIDE = '73282932000074'

describe('siretDuDossierAEnregistrer', () => {
  it('retire tous les blancs, espace insécable compris, et rend nul ce qui est vide', () => {
    expect(siretDuDossierAEnregistrer('732 829 320 00074')).toBe(VALIDE)
    expect(siretDuDossierAEnregistrer(' 732 829 320 00074 ')).toBe(VALIDE)
    expect(siretDuDossierAEnregistrer('')).toBeNull()
    expect(siretDuDossierAEnregistrer('   ')).toBeNull()
  })
})

describe('avisDuSiretDuDossier', () => {
  it('se tait sur un champ vide et sur un SIRET bien formé, espaces compris', () => {
    expect(avisDuSiretDuDossier('')).toBeNull()
    expect(avisDuSiretDuDossier(VALIDE)).toBeNull()
    expect(avisDuSiretDuDossier('732 829 320 00074')).toBeNull()
  })

  it('dit treize chiffres, une lettre, une clé fausse, un SIREN', () => {
    expect(avisDuSiretDuDossier('7328293200007')).toMatch(/^Un SIRET a quatorze chiffres ; celui-ci en a 13/)
    expect(avisDuSiretDuDossier('73282932O00074')).toMatch(/^Un SIRET ne s’écrit qu’en chiffres/)
    expect(avisDuSiretDuDossier('73282932000075')).toMatch(/^La clé de contrôle de ce SIRET ne correspond pas/)
    expect(avisDuSiretDuDossier('732829320')).toMatch(/^Neuf chiffres : c’est un SIREN/)
    expect(avisDuSiretDuDossier('732829321')).toMatch(/^Neuf chiffres dont la clé de contrôle ne correspond pas/)
  })

  it('vouvoie le cabinet', () => {
    for (const s of ['7328293200007', '73282932O00074', '73282932000075', '732829320']) {
      expect(avisDuSiretDuDossier(s)).not.toMatch(/(?<![\p{L}])(tu|ta|ton|tes|vérifie)(?![\p{L}])/iu)
    }
  })
})
