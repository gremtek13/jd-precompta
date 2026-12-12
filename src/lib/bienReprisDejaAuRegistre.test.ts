import { describe, expect, it } from 'vitest'
import { avisDuBienReprisEnDouble, biensDeMemeSaisie } from './bienReprisDejaAuRegistre'

const REGISTRE = [
  { id: 'a', libelle: 'Fauteuil de soins', valeur: 4800, date_acquisition: '2022-03-15' },
  { id: 'b', libelle: 'Ordinateur', valeur: 1200.5, date_acquisition: '2023-01-10' },
]
const saisie = (o: Partial<{ libelle: string; valeur: string; dateAcquisition: string }> = {}) => ({
  libelle: 'Fauteuil de soins', valeur: '4800', dateAcquisition: '2022-03-15', ...o,
})

describe('biensDeMemeSaisie', () => {
  it('trouve le bien de même libellé, valeur et date', () => {
    expect(biensDeMemeSaisie(saisie(), REGISTRE).map((b) => b.id)).toEqual(['a'])
  })

  it('compare le libellé sans casse ni blancs de bord, mais pas l’intérieur', () => {
    expect(biensDeMemeSaisie(saisie({ libelle: '  FAUTEUIL de Soins ' }), REGISTRE)).toHaveLength(1)
    expect(biensDeMemeSaisie(saisie({ libelle: 'Fauteuil  de soins' }), REGISTRE)).toHaveLength(0)
    expect(biensDeMemeSaisie(saisie({ libelle: 'Fauteuil de soin' }), REGISTRE)).toHaveLength(0)
  })

  it('compare la valeur au centime, virgule comprise', () => {
    expect(biensDeMemeSaisie(saisie({ libelle: 'ordinateur', valeur: '1200,50', dateAcquisition: '2023-01-10' }), REGISTRE)).toHaveLength(1)
    expect(biensDeMemeSaisie(saisie({ valeur: '4800.01' }), REGISTRE)).toHaveLength(0)
  })

  it('exige la même date d’acquisition', () => {
    expect(biensDeMemeSaisie(saisie({ dateAcquisition: '2022-03-16' }), REGISTRE)).toHaveLength(0)
  })

  it('se tait sur un registre non lu en entier, et sur une saisie illisible', () => {
    expect(biensDeMemeSaisie(saisie(), null)).toHaveLength(0)
    expect(biensDeMemeSaisie(saisie({ valeur: '' }), REGISTRE)).toHaveLength(0)
    expect(biensDeMemeSaisie(saisie({ valeur: 'abc' }), REGISTRE)).toHaveLength(0)
    expect(biensDeMemeSaisie(saisie({ libelle: '   ' }), [{ ...REGISTRE[0], libelle: '' }])).toHaveLength(0)
    expect(biensDeMemeSaisie(saisie({ dateAcquisition: '' }), REGISTRE)).toHaveLength(0)
  })
})

describe('avisDuBienReprisEnDouble', () => {
  it('dit le doublon probable sans refuser, et se tait sinon', () => {
    expect(avisDuBienReprisEnDouble(saisie(), REGISTRE)).toMatch(/déjà au registre.*L’inscription reste possible\.$/)
    expect(avisDuBienReprisEnDouble(saisie({ valeur: '4900' }), REGISTRE)).toBeNull()
    expect(avisDuBienReprisEnDouble(saisie(), null)).toBeNull()
  })
})
