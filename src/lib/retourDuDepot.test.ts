import { describe, expect, it } from 'vitest'
import {
  avisDeLaCoupure, heureDuDepot, nomsDistinctsDuLot, nomsQuiReviennent, succesDuDepot, ZONE_A_LA_SOURIS, ZONE_AU_DOIGT,
} from './retourDuDepot'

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

// LE DÉPÔT DEPUIS UN IPHONE (relecture adverse du 19/12/2026).
describe('le dépôt depuis un iPhone : les noms, l’heure, la coupure', () => {
  it('un nom qui revient dans le lot reçoit son rang ; un nom seul reste tel quel', () => {
    expect(nomsDistinctsDuLot(['image.jpg', 'facture.pdf', 'IMAGE.JPG'])).toEqual(['image.jpg (1er sur 3)', 'facture.pdf', 'IMAGE.JPG (3e sur 3)'])
    expect(nomsDistinctsDuLot(['a.pdf', 'b.pdf'])).toEqual(['a.pdf', 'b.pdf'])
    expect(nomsDistinctsDuLot([])).toEqual([])
  })

  it('les noms qui reviennent dans la liste, sans tenir compte de la casse', () => {
    expect([...nomsQuiReviennent(['image.jpg', 'Image.jpg', 'facture.pdf'])]).toEqual(['image.jpg'])
    expect(nomsQuiReviennent(['a.pdf', 'b.pdf']).size).toBe(0)
  })

  it('l’heure d’un dépôt, à l’heure de qui regarde ; rien d’un instant illisible', () => {
    const instant = '2026-12-19T13:05:00Z'
    const d = new Date(instant)
    expect(heureDuDepot(instant)).toBe(`${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}`)
    expect(heureDuDepot(instant)).toMatch(/^\d{1,2} h \d{2}$/)
    expect(heureDuDepot('pas une date')).toBe('')
  })

  it('après une coupure : combien sont arrivés, et que le lot se redépose sans doublon ; rien sans coupure', () => {
    expect(avisDeLaCoupure(false, 3, 10)).toBeNull()
    expect(avisDeLaCoupure(true, 3, 10)).toBe('La connexion s’est coupée pendant l’envoi : 3 fichiers sur 10 sont arrivés. '
      + 'Le lot entier peut être redéposé une fois le réseau revenu : les fichiers déjà arrivés seront reconnus et pas envoyés deux fois.')
    expect(avisDeLaCoupure(true, 1, 10)).toMatch(/: 1 fichier sur 10 est arrivé\./)
    expect(avisDeLaCoupure(true, 0, 10)).toMatch(/: aucun des 10 fichiers n’est arrivé\./)
    expect(avisDeLaCoupure(true, 0, 1)).toMatch(/: le fichier n’est pas arrivé\./)
    expect(avisDeLaCoupure(true, 0, 0)).toBeNull()
  })
})
