import { describe, expect, it } from 'vitest'
import { succesDuDepot, ZONE_A_LA_SOURIS, ZONE_AU_DOIGT } from './retourDuDepot'

describe('le retour d’un dépôt de « Mes pièces »', () => {
  it('dit le succès au singulier et au pluriel, rien sans fichier envoyé', () => {
    expect(succesDuDepot(1)).toBe('1 fichier envoyé')
    expect(succesDuDepot(3)).toBe('3 fichiers envoyés')
    expect(succesDuDepot(0)).toBeNull()
    expect(succesDuDepot(-1)).toBeNull()
    expect(succesDuDepot(1.5)).toBeNull()
  })

  it('la zone parle au geste : glisser à la souris, choisir ou photographier au doigt', () => {
    expect(ZONE_A_LA_SOURIS).toBe('Glisse tes fichiers ici')
    expect(ZONE_AU_DOIGT).not.toMatch(/glisse/i)
    expect(ZONE_AU_DOIGT).toMatch(/photo/)
  })
})
