import { describe, expect, it } from 'vitest'
import {
  avisDeLaFactureTardive, avisDeLaPrestationAFacturer, facturerAuPlusTardLe, operationDuBrouillon, type OperationFacturee,
} from './delaiDeFacturation'

const operation = (o: Partial<OperationFacturee> = {}): OperationFacturee => ({
  type: 'facture', acompteOuInconnu: false, prestation: 'date', datePrestation: '', periodeDebut: '', periodeFin: '', ...o,
})

describe('facturerAuPlusTardLe — le jour où la facture devait être émise (CGI, art. 289, I-3)', () => {
  it('une opération datée : ce jour-là', () => {
    expect(facturerAuPlusTardLe(operation({ datePrestation: '2026-11-12' })))
      .toEqual({ realisee: '2026-11-12', auPlusTard: '2026-11-12', periodique: false })
  })

  it('une période d’un seul mois civil : la fin de ce mois (la facture périodique)', () => {
    expect(facturerAuPlusTardLe(operation({ prestation: 'periode', periodeDebut: '2026-02-03', periodeFin: '2026-02-10' })))
      .toEqual({ realisee: '2026-02-10', auPlusTard: '2026-02-28', periodique: true })
  })

  it('une période à cheval sur deux mois : sa fin, jamais plus tôt', () => {
    expect(facturerAuPlusTardLe(operation({ prestation: 'periode', periodeDebut: '2026-10-15', periodeFin: '2026-11-15' })))
      .toEqual({ realisee: '2026-11-15', auPlusTard: '2026-11-15', periodique: false })
  })

  it('muet : opération datée de la facture, date manquante ou illisible, période à l’envers, avoir, acompte', () => {
    expect(facturerAuPlusTardLe(operation({ prestation: 'facture', datePrestation: '2026-01-01' }))).toBeNull()
    expect(facturerAuPlusTardLe(operation({ datePrestation: '' }))).toBeNull()
    expect(facturerAuPlusTardLe(operation({ datePrestation: '12/11/2026' }))).toBeNull()
    expect(facturerAuPlusTardLe(operation({ prestation: 'periode', periodeDebut: '2026-02-10', periodeFin: '' }))).toBeNull()
    expect(facturerAuPlusTardLe(operation({ prestation: 'periode', periodeDebut: '2026-02-10', periodeFin: '2026-02-03' }))).toBeNull()
    expect(facturerAuPlusTardLe(operation({ type: 'avoir', datePrestation: '2026-11-12' }))).toBeNull()
    expect(facturerAuPlusTardLe(operation({ acompteOuInconnu: true, datePrestation: '2026-11-12' }))).toBeNull()
  })
})

describe('avisDeLaFactureTardive — sous les dates du formulaire', () => {
  it('se tait le jour même et avant ; parle dès le lendemain, sans rien retenir', () => {
    const o = operation({ datePrestation: '2026-11-12' })
    expect(avisDeLaFactureTardive({ ...o, dateEmission: '2026-11-12' })).toBeNull()
    expect(avisDeLaFactureTardive({ ...o, dateEmission: '2026-11-10' })).toBeNull()
    const avis = avisDeLaFactureTardive({ ...o, dateEmission: '2026-11-13' })
    expect(avis).toContain('réalisée le 12/11/2026')
    expect(avis).toContain('datée du 13/11/2026')
    expect(avis).toContain('CGI, art. 289, I-3')
    expect(avis).toContain('La validation reste offerte.')
  })

  it('une période d’un mois : la fin du mois passée seulement, et le jour limite nommé', () => {
    const o = operation({ prestation: 'periode', periodeDebut: '2026-11-02', periodeFin: '2026-11-20' })
    expect(avisDeLaFactureTardive({ ...o, dateEmission: '2026-11-30' })).toBeNull()
    const avis = avisDeLaFactureTardive({ ...o, dateEmission: '2026-12-01' })
    expect(avis).toContain('au plus tard à la fin de ce mois, le 30/11/2026')
  })

  it('muet sans date de facture lisible', () => {
    expect(avisDeLaFactureTardive({ ...operation({ datePrestation: '2026-11-12' }), dateEmission: '' })).toBeNull()
  })

  it('ne tutoie ni ne vouvoie : le formulaire sert les deux espaces', () => {
    const avis = avisDeLaFactureTardive({ ...operation({ datePrestation: '2026-11-12' }), dateEmission: '2026-12-01' }) ?? ''
    expect(avis).not.toMatch(/\b(tu|te|ta|tes|ton|vous|votre|vos)\b/i)
  })
})

describe('avisDeLaPrestationAFacturer — un brouillon dont l’opération est réalisée (FAC-014)', () => {
  it('un brouillon dont le jour limite est passé : la pastille et la phrase', () => {
    const avis = avisDeLaPrestationAFacturer('brouillon', operation({ datePrestation: '2026-11-12' }), '2026-11-13')
    expect(avis?.libelle).toBe('Réalisée le 12/11/2026')
    expect(avis?.phrase).toContain('n’est pas encore émise')
    expect(avis?.phrase).toContain('code de commerce, art. L441-9')
  })

  it('muet le jour limite, sur une facture validée, un avoir ou un acompte', () => {
    const o = operation({ datePrestation: '2026-11-12' })
    expect(avisDeLaPrestationAFacturer('brouillon', o, '2026-11-12')).toBeNull()
    expect(avisDeLaPrestationAFacturer('validee', o, '2026-12-01')).toBeNull()
    expect(avisDeLaPrestationAFacturer('brouillon', { ...o, type: 'avoir' }, '2026-12-01')).toBeNull()
    expect(avisDeLaPrestationAFacturer('brouillon', { ...o, acompteOuInconnu: true }, '2026-12-01')).toBeNull()
  })

  it('une période d’un mois : rien avant la fin du mois', () => {
    const o = operation({ prestation: 'periode', periodeDebut: '2026-11-02', periodeFin: '2026-11-20' })
    expect(avisDeLaPrestationAFacturer('brouillon', o, '2026-11-30')).toBeNull()
    expect(avisDeLaPrestationAFacturer('brouillon', o, '2026-12-01')?.phrase).toContain('le 30/11/2026')
  })
})

describe('operationDuBrouillon — lue des colonnes, comme le formulaire les relit', () => {
  const colonnes = {
    type_client: null, tiers_siren: null, tiers_adresse_electronique: null, code_service: null, numero_engagement: null,
    nature_operation: null, date_prestation: null, periode_debut: null, periode_fin: null, livraison_adresse: null,
    livraison_code_postal: null, livraison_ville: null, livraison_pays: null,
  }
  it('une date, une période, ou celle de la facture', () => {
    expect(operationDuBrouillon({ ...colonnes, type: 'facture', date_prestation: '2026-11-12' }, false))
      .toMatchObject({ prestation: 'date', datePrestation: '2026-11-12' })
    expect(operationDuBrouillon({ ...colonnes, type: 'facture', periode_debut: '2026-11-01', periode_fin: '2026-11-30' }, false))
      .toMatchObject({ prestation: 'periode', periodeDebut: '2026-11-01', periodeFin: '2026-11-30' })
    expect(operationDuBrouillon({ ...colonnes, type: 'facture' }, true)).toMatchObject({ prestation: 'facture', acompteOuInconnu: true })
  })
})

describe('Filet du 01/01/2027 — une période d’un seul jour', () => {
  // Le début égal à la fin n'est pas une période à l'envers : le jour limite est la fin de ce mois, comme toute période d'un mois.
  const o = operation({ prestation: 'periode', periodeDebut: '2026-11-05', periodeFin: '2026-11-05' })

  it('du 05/11 au 05/11 : réalisée le 05/11, à facturer au plus tard le 30/11, l’avis et la pastille au 01/12', () => {
    expect(facturerAuPlusTardLe(o)).toEqual({ realisee: '2026-11-05', auPlusTard: '2026-11-30', periodique: true })
    expect(avisDeLaFactureTardive({ ...o, dateEmission: '2026-11-30' })).toBeNull()
    expect(avisDeLaFactureTardive({ ...o, dateEmission: '2026-12-01' })).toContain('le 30/11/2026')
    expect(avisDeLaPrestationAFacturer('brouillon', o, '2026-12-01')?.libelle).toBe('Réalisée le 05/11/2026')
  })
})
