import { describe, expect, it } from 'vitest'
import {
  AMENDE_PAR_BENEFICIAIRE_HORS_VOIE_ELECTRONIQUE, TAUX_DE_L_AMENDE_DU_DEFAUT_DE_DAS2, amendeDuDefautDeDas2, amendeHorsVoieElectronique,
  phraseCourteDesSanctionsDeLaDas2, phraseDesSanctionsDeLaDas2, sanctionsDeLaDas2,
} from './sanctionsDeLaDas2'

// GRP-054 à GRP-056 (comparaison n° 8) : CGI, art. 1736, I-1 (50 % des sommes non déclarées, sauf la première infraction réparée
// à temps) et art. 1738, 2 (15 € par bénéficiaire hors de la voie électronique). Des cas refaits à la main.

describe('les deux amendes, en centimes', () => {
  it('les constantes sont celles des deux articles', () => {
    expect(TAUX_DE_L_AMENDE_DU_DEFAUT_DE_DAS2).toBe(50)
    expect(AMENDE_PAR_BENEFICIAIRE_HORS_VOIE_ELECTRONIQUE).toBe(1_500)
  })

  it('50 % des sommes non déclarées : 3 000 € → 1 500 € ; 2 400,01 € → 1 200,01 € (la moitié d’un centime vers le haut)', () => {
    expect(amendeDuDefautDeDas2(300_000)).toBe(150_000)
    expect(amendeDuDefautDeDas2(240_001)).toBe(120_001)
    expect(amendeDuDefautDeDas2(0)).toBe(0)
  })

  it('15 € par bénéficiaire : trois bénéficiaires → 45 €', () => {
    expect(amendeHorsVoieElectronique(3)).toBe(4_500)
    expect(amendeHorsVoieElectronique(0)).toBe(0)
  })

  it('une entrée qui n’est pas un nombre entier positif ou nul ne se chiffre pas', () => {
    for (const n of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(amendeDuDefautDeDas2(n)).toBeNull()
      expect(amendeHorsVoieElectronique(n)).toBeNull()
    }
  })
})

describe('sanctionsDeLaDas2', () => {
  it('additionne les bénéficiaires à déclarer : un remplaçant à 3 000 € et un confrère à 2 600 € → 2 800 € et 30 €', () => {
    expect(sanctionsDeLaDas2([{ totalCentimes: 300_000 }, { totalCentimes: 260_000 }])).toEqual({
      beneficiaires: 2, sommesCentimes: 560_000, amendeDuDefautCentimes: 280_000, amendeHorsVoieElectroniqueCentimes: 3_000,
    })
  })

  it('aucun bénéficiaire à déclarer, ou un total illisible : rien', () => {
    expect(sanctionsDeLaDas2([])).toBeNull()
    expect(sanctionsDeLaDas2([{ totalCentimes: 300_000 }, { totalCentimes: 12.5 }])).toBeNull()
  })
})

describe('les phrases', () => {
  const deux = [{ totalCentimes: 300_000 }, { totalCentimes: 260_000 }]

  it('la phrase de l’état chiffre les deux amendes, cite ses textes et dit les deux exceptions de l’article 1736, I-1', () => {
    expect(phraseDesSanctionsDeLaDas2(deux)).toBe(
      'Faute de déclaration, l’amende est égale à 50 % des sommes non déclarées (CGI, art. 1736, I-1 ; BOI-BIC-DECLA-30-70-20, '
      + '§ 420) : 2 800,00 € sur les 5 600,00 € à déclarer ci-dessus. Elle ne s’applique pas à une première '
      + 'infraction commise au cours de l’année civile en cours et des trois années précédentes, réparée spontanément ou à la '
      + 'première demande de l’administration avant la fin de l’année au cours de laquelle la déclaration devait être souscrite. '
      + 'Ni à la régularisation des trois années précédentes demandée pour la première fois, quand le déclarant justifie, '
      + 'notamment par une attestation des bénéficiaires, que les sommes non déclarées ont été comprises dans leurs propres '
      + 'déclarations déposées dans les délais légaux (même article, I-1, second alinéa). '
      + 'Déposée autrement que par voie électronique quand le déclarant y est tenu, la déclaration coûte une amende de 15 € par '
      + 'bénéficiaire (CGI, art. 1738, 2 ; même BOFiP, § 430) : 30,00 € pour 2 bénéficiaires.',
    )
    expect(phraseDesSanctionsDeLaDas2([{ totalCentimes: 250_000 }])).toContain(': 15,00 € pour 1 bénéficiaire.')
  })

  it('la phrase courte de la Vue d’ensemble : l’amende du défaut et où lire le reste', () => {
    expect(phraseCourteDesSanctionsDeLaDas2(deux)).toBe(
      'Faute de déclaration, l’amende est de 50 % des sommes non déclarées (CGI, art. 1736, I-1), soit 2 800,00 €, '
      + 'hors les deux exceptions du texte (une première infraction réparée à temps, des sommes comprises dans les déclarations '
      + 'de leurs bénéficiaires) ; l’état préparatoire en dit les conditions.',
    )
  })

  it('rien à déclarer : aucune phrase', () => {
    expect(phraseDesSanctionsDeLaDas2([])).toBeUndefined()
    expect(phraseCourteDesSanctionsDeLaDas2([])).toBeUndefined()
  })
})
