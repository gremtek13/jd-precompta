import { describe, expect, it } from 'vitest'
import { avisDeLaNoteAuParticulier, type FactureAUnParticulier } from './noteAuParticulier'

const facture = (f: Partial<FactureAUnParticulier> = {}): FactureAUnParticulier => ({
  type: 'facture', acompteOuInconnu: false, typeClient: 'non_assujetti', nature: 'services', montantTtc: 25, ...f,
})

describe('avisDeLaNoteAuParticulier — FAC-096 à FAC-100 (arrêté n° 83-50/A du 3 octobre 1983)', () => {
  it('une prestation de services à un particulier de 25 € TTC ou plus : l’avis, sa source et le lieu sans champ', () => {
    const avis = avisDeLaNoteAuParticulier(facture())!
    expect(avis).toContain('25 € TTC ou plus')
    expect(avis).toContain('après l’exécution de la prestation et avant le paiement du prix')
    expect(avis).toContain('le double gardé deux ans')
    expect(avis).toContain('(arrêté n° 83-50/A du 3 octobre 1983, art. 1 et 3)')
    expect(avis).toContain('le lieu d’exécution n’y a pas de champ')
    expect(avisDeLaNoteAuParticulier(facture({ montantTtc: 1200.5 }))).toBe(avis)
  })

  it('au seuil, au centime : 24,99 € se tait, 24,999 € arrondi à 25,00 € parle', () => {
    expect(avisDeLaNoteAuParticulier(facture({ montantTtc: 24.99 }))).toBeNull()
    expect(avisDeLaNoteAuParticulier(facture({ montantTtc: 24.999 }))).not.toBeNull()
    expect(avisDeLaNoteAuParticulier(facture({ montantTtc: Number.NaN }))).toBeNull()
  })

  it('muet hors de son cas : une entreprise, un client à préciser, des biens, une opération mixte ou non dite', () => {
    for (const typeClient of ['assujetti', 'organisme_public', 'etranger', ''] as const) {
      expect(avisDeLaNoteAuParticulier(facture({ typeClient }))).toBeNull()
    }
    for (const nature of ['biens', 'mixte', ''] as const) {
      expect(avisDeLaNoteAuParticulier(facture({ nature }))).toBeNull()
    }
  })

  it('muet sur un avoir, une facture d’acompte, un brouillon dont on ne sait pas s’il en est une', () => {
    expect(avisDeLaNoteAuParticulier(facture({ type: 'avoir' }))).toBeNull()
    expect(avisDeLaNoteAuParticulier(facture({ acompteOuInconnu: true }))).toBeNull()
  })

  it('ne tutoie ni ne vouvoie : le formulaire sert les deux espaces', () => {
    expect(avisDeLaNoteAuParticulier(facture())).not.toMatch(/\b(tu|te|ton|ta|tes|vous|votre|vos)\b/i)
  })
})
