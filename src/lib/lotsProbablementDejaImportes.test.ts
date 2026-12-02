import { describe, expect, it } from 'vitest'
import type { BordereauLu } from './bordereauDeTeletransmission'
import type { ChoixDuRegime, ParametresDuFacture } from './factureAssuranceMaladie'
import { MOTS_DU_CABINET } from './espaceVentes'
import {
  lotsDejaImportesDits, lotsProbablementDejaImportes, type LotsDejaImportes, type TotalEnBasePourLaComparaison,
} from './lotsProbablementDejaImportes'

// UN LOT PROBABLEMENT DÉJÀ IMPORTÉ (SANTE-Q1 (A)), sur des bordereaux fictifs : des numéros de lot faits de 9, des caisses
// « VILLE FICTIVE », des montants inventés.

const AUJOURDHUI = '2026-11-19'

function bordereau(o: Partial<BordereauLu> & { caisse?: number; mutuelle?: number } = {}): BordereauLu {
  const caisse = o.caisse ?? 45780
  const mutuelle = o.mutuelle ?? 0
  return {
    lot: o.lot ?? 999999001,
    creeLe: o.creeLe ?? '2026-10-05',
    securise: false,
    organisme: o.organisme ?? { code: '999', libelle: 'CPAM - VILLE FICTIVE' },
    nombreDeFactures: o.nombreDeFactures ?? 3,
    totaux: { totalCentimes: caisse + mutuelle, caisseCentimes: caisse, mutuelleCentimes: mutuelle, assureCentimes: 0 },
  }
}

const parametres = (regimesChoisis: readonly ChoixDuRegime[] = []): ParametresDuFacture => ({ aujourdHui: AUJOURDHUI, regimesChoisis })

function total(o: Partial<TotalEnBasePourLaComparaison> = {}): TotalEnBasePourLaComparaison {
  return {
    import_id: o.import_id ?? 'imp-1',
    date_creation_lot: o.date_creation_lot ?? '2026-10-05',
    part: o.part ?? 'obligatoire',
    regime: o.regime === undefined ? 1 : o.regime,
    caisse: o.caisse === undefined ? 999 : o.caisse,
    organisme_complementaire: o.organisme_complementaire ?? null,
    montant_centimes: o.montant_centimes ?? 45780,
    nombre_de_lots: o.nombre_de_lots ?? 1,
  }
}

const entiere = (lignes: TotalEnBasePourLaComparaison[]) => ({ lignes, complete: true })

function rangs(r: LotsDejaImportes): number[][] {
  return r.etat === 'probables' ? r.semblables.map((s) => [...s.rangs]) : []
}

describe('lotsProbablementDejaImportes : les quatre critères, en égalité stricte', () => {
  it('le même jour, le même organisme, la même part et le même montant qu’un lot seul en base : probable', () => {
    const r = lotsProbablementDejaImportes([bordereau()], parametres(), entiere([total()]))
    expect(r).toEqual<LotsDejaImportes>({
      etat: 'probables',
      semblables: [{ rangs: [1], date: '2026-10-05', regime: 1, caisse: 999, parts: [{ part: 'obligatoire', montantCentimes: 45780 }] }],
    })
  })

  it.each<[string, Partial<TotalEnBasePourLaComparaison>]>([
    ['un autre jour', { date_creation_lot: '2026-10-06' }],
    ['un autre régime', { regime: 2 }],
    ['une autre caisse', { caisse: 998 }],
    ['une autre part', { part: 'complementaire', regime: null, caisse: null }],
    ['un centime de plus', { montant_centimes: 45781 }],
    ['un centime de moins', { montant_centimes: 45779 }],
  ])('un critère qui diffère (%s) : silence', (_, o) => {
    expect(lotsProbablementDejaImportes([bordereau()], parametres(), entiere([total(o)]))).toEqual({ etat: 'aucun' })
  })

  it('un total de plusieurs lots ne se compare pas lot à lot, même au montant égal', () => {
    expect(lotsProbablementDejaImportes([bordereau()], parametres(), entiere([total({ nombre_de_lots: 2 })]))).toEqual({ etat: 'aucun' })
  })

  it('aucun total en base : silence', () => {
    expect(lotsProbablementDejaImportes([bordereau()], parametres(), entiere([]))).toEqual({ etat: 'aucun' })
  })

  it('la mutuelle de l’envoi, « non dite », ne rencontre qu’un total d’organisme complémentaire nul', () => {
    const b = bordereau({ caisse: 0, mutuelle: 1234 })
    const nonDit = total({ part: 'complementaire', regime: null, caisse: null, montant_centimes: 1234 })
    expect(rangs(lotsProbablementDejaImportes([b], parametres(), entiere([nonDit])))).toEqual([[1]])
    const dit = { ...nonDit, organisme_complementaire: 12 }
    expect(lotsProbablementDejaImportes([b], parametres(), entiere([dit]))).toEqual({ etat: 'aucun' })
  })

  it('un lot à deux parts : chacune doit se retrouver, dans un même import', () => {
    const b = bordereau({ caisse: 8000, mutuelle: 2000 })
    const oblig = total({ montant_centimes: 8000 })
    const compl = total({ part: 'complementaire', regime: null, caisse: null, montant_centimes: 2000 })
    expect(rangs(lotsProbablementDejaImportes([b], parametres(), entiere([oblig, compl])))).toEqual([[1]])
    // La mutuelle seule retrouvée : silence.
    expect(lotsProbablementDejaImportes([b], parametres(), entiere([oblig]))).toEqual({ etat: 'aucun' })
    // Les deux, mais dans deux imports différents : silence.
    expect(lotsProbablementDejaImportes([b], parametres(), entiere([oblig, { ...compl, import_id: 'imp-2' }]))).toEqual({ etat: 'aucun' })
  })

  it('le régime d’un organisme à choisir est celui du choix : un autre choix, silence', () => {
    const msa = { code: '091', libelle: 'CAISSE - VILLE FICTIVE' }
    const b = bordereau({ organisme: msa })
    const choix = (regime: number) => parametres([{ ...msa, regime }])
    const enBase = entiere([total({ regime: 2, caisse: 91 })])
    expect(rangs(lotsProbablementDejaImportes([b], choix(2), enBase))).toEqual([[1]])
    expect(lotsProbablementDejaImportes([b], choix(3), enBase)).toEqual({ etat: 'aucun' })
    // Le régime pas encore choisi : l'envoi n'est pas prêt, rien ne se compare.
    expect(lotsProbablementDejaImportes([b], parametres(), enBase)).toEqual({ etat: 'aucun' })
  })
})

describe('lotsProbablementDejaImportes : plusieurs lots', () => {
  it('parmi trois lots, seul celui qui se retrouve est dit, sous son rang', () => {
    const envoi = [
      bordereau({ lot: 999999001, creeLe: '2026-10-04', caisse: 100 }),
      bordereau({ lot: 999999002, creeLe: '2026-10-05', caisse: 200 }),
      bordereau({ lot: 999999003, creeLe: '2026-10-06', caisse: 300 }),
    ]
    const enBase = entiere([total({ montant_centimes: 200 }), total({ date_creation_lot: '2026-10-06', montant_centimes: 301 })])
    expect(rangs(lotsProbablementDejaImportes(envoi, parametres(), enBase))).toEqual([[2]])
  })

  it('deux lots d’un même jour et d’une même caisse, choisis de nouveau : le total en base de deux lots au même montant', () => {
    const envoi = [bordereau({ lot: 999999001, caisse: 100 }), bordereau({ lot: 999999002, caisse: 250 })]
    const deux = total({ montant_centimes: 350, nombre_de_lots: 2 })
    expect(lotsProbablementDejaImportes(envoi, parametres(), entiere([deux]))).toEqual<LotsDejaImportes>({
      etat: 'probables',
      semblables: [{ rangs: [1, 2], date: '2026-10-05', regime: 1, caisse: 999, parts: [{ part: 'obligatoire', montantCentimes: 350 }] }],
    })
    // Le même montant, mais trois lots en base : silence.
    expect(lotsProbablementDejaImportes(envoi, parametres(), entiere([{ ...deux, nombre_de_lots: 3 }]))).toEqual({ etat: 'aucun' })
    // Deux lots, mais un centime d'écart : silence.
    expect(lotsProbablementDejaImportes(envoi, parametres(), entiere([{ ...deux, montant_centimes: 351 }]))).toEqual({ etat: 'aucun' })
  })

  it('deux lots déjà dits un par un ne se redisent pas en groupe', () => {
    const envoi = [bordereau({ lot: 999999001, caisse: 100 }), bordereau({ lot: 999999002, caisse: 250 })]
    const enBase = entiere([total({ montant_centimes: 100 }), total({ montant_centimes: 250, import_id: 'imp-2' }),
      total({ montant_centimes: 350, nombre_de_lots: 2, import_id: 'imp-3' })])
    expect(rangs(lotsProbablementDejaImportes(envoi, parametres(), enBase))).toEqual([[1], [2]])
  })
})

describe('lotsProbablementDejaImportes : une lecture partielle n’affirme rien', () => {
  it('les totaux en base lus en partie : non jugé, même quand une ligne lue ressemblerait', () => {
    expect(lotsProbablementDejaImportes([bordereau()], parametres(), { lignes: [total()], complete: false })).toEqual({ etat: 'non_juge' })
    expect(lotsProbablementDejaImportes([bordereau()], parametres(), { lignes: [], complete: false })).toEqual({ etat: 'non_juge' })
  })
})

describe('lotsDejaImportesDits', () => {
  const un = lotsProbablementDejaImportes([bordereau()], parametres(), entiere([total()]))

  it('rien à dire : nulle', () => {
    expect(lotsDejaImportesDits({ etat: 'aucun' }, 'cabinet')).toBeNull()
    expect(lotsDejaImportesDits({ etat: 'aucun' }, 'client')).toBeNull()
  })

  it('le cabinet : le rang, le jour, l’organisme, la part et le montant ; la base qui tranchera ; aucun refus', () => {
    const t = lotsDejaImportesDits(un, 'cabinet') ?? ''
    expect(t).toContain('Probablement déjà importé : le bordereau 1 de l’envoi (lot créé le 05/10/2026, ')
    expect(t).toContain('caisse 999 : part obligatoire (caisse) ')
    expect(t).toContain('tranchera à la confirmation')
    expect(t).toContain('Rien n’est refusé ici')
    expect(t).not.toContain('999999001')
  })

  it('le client : tutoyé, sans aucune forme du cabinet ; le cabinet n’est pas tutoyé', () => {
    const textes = [lotsDejaImportesDits(un, 'client'), lotsDejaImportesDits({ etat: 'non_juge' }, 'client')]
    for (const t of textes) {
      expect(t).not.toBeNull()
      for (const m of MOTS_DU_CABINET) expect(t, m.nom).not.toMatch(m.motif)
    }
    expect(textes[0]).toContain('quand tu confirmeras')
    expect(lotsDejaImportesDits(un, 'cabinet')).not.toMatch(/\b(tu|ta|tes|ton)\b/)
  })

  it('plusieurs lots : au pluriel, les rangs dits ensemble', () => {
    const envoi = [bordereau({ lot: 999999001, caisse: 100 }), bordereau({ lot: 999999002, caisse: 250 })]
    const r = lotsProbablementDejaImportes(envoi, parametres(), entiere([total({ montant_centimes: 350, nombre_de_lots: 2 })]))
    const t = lotsDejaImportesDits(r, 'cabinet') ?? ''
    expect(t).toContain('Probablement déjà importés : les bordereaux 1 et 2 de l’envoi (2 lots créés le 05/10/2026, ')
    expect(t).toContain('Ils ont le même jour de création')
  })

  it('non jugé : il le dit, sans rien affirmer', () => {
    expect(lotsDejaImportesDits({ etat: 'non_juge' }, 'cabinet')).toBe(
      'Les lots déjà importés ne sont pas tous lus : rien ne se compare ici à l’envoi. La base tranchera à la confirmation.')
  })
})
