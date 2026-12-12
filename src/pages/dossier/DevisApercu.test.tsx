import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ceQueLeDevisImprime, quantiteImprimee } from '../../lib/devis'
import { devis } from '../../test/devis'
import DevisApercu from './DevisApercu'

// L'APERÇU D'UN DEVIS : la quantité s'imprime à la française (virgule, sans arrondi, sans zéro de fin). Données FICTIVES.
afterEach(cleanup)

const REDEVABLE = { statut_tva: 'redevable' as const, article_exoneration: null, numero_tva_attribue: false }

describe('la quantité imprimée d’un devis', () => {
  it('quantiteImprimee : virgule, jusqu’à six décimales, aucun zéro de fin', () => {
    expect(quantiteImprimee(1.5)).toBe('1,5')
    expect(quantiteImprimee(2)).toBe('2')
    expect(quantiteImprimee(0.123456)).toBe('0,123456')
    expect(quantiteImprimee(0.25)).toBe('0,25')
  })

  it('l’aperçu imprime « 1,5 » et « 2 », jamais « 1.5 »', () => {
    const d = devis({
      numero: 'D2026-0001', statut: 'emis', emetteur_nom: 'ÉMETTEUR FICTIF', emetteur_siret: '12345678200010', emetteur_adresse: '1 rue Fictive',
      lignes: [
        { designation: 'Demi-journées', quantite: 1.5, prix_unitaire_ht: 100, taux_tva: 20 },
        { designation: 'Forfait', quantite: 2, prix_unitaire_ht: 50, taux_tva: 20 },
      ],
    })
    const apercu = ceQueLeDevisImprime(d, null, REDEVABLE)
    if (apercu.etat !== 'pret') throw new Error(apercu.motif)
    const { container } = render(<DevisApercu espace="cabinet" apercu={apercu} avis={null} onClose={() => {}} />)
    const quantites = [...container.querySelectorAll('td[data-libelle="Qté"]')].map((td) => td.textContent)
    expect(quantites).toEqual(['1,5', '2'])
  })
})
