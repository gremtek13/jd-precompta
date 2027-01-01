import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  cleDesOperationsVues, exerciceOuLesSaisiesSeVoient, lireLesOperationsVues, operationsMontreesParLOnglet, phraseDesSaisiesDuClient,
  retenirLesOperationsVues, saisiesDuClientNonVues,
} from './caisseDuClientAuCabinet'

// CE QUE LE CLIENT A SAISI DANS SA CAISSE, DIT AU CABINET (ligne 26.6, étape C11). Ce qui se garde : seule l'origine que la
// base a posée dit « par le client » ; la mémoire du navigateur ne retient que les opérations du client, et une mémoire
// manquante, illisible ou un stockage indisponible fait compter TOUT, jamais moins. Projet « logique » : un faux stockage.
const memoire = new Map<string, string>()
const stockage = {
  getItem: (cle: string) => memoire.get(cle) ?? null,
  setItem: (cle: string, valeur: string) => { memoire.set(cle, valeur) },
}
vi.stubGlobal('localStorage', stockage)
afterEach(() => { memoire.clear(); vi.stubGlobal('localStorage', stockage) })

const op = (id: string, origine: 'cabinet' | 'client') => ({ id, origine })

describe('les saisies du client dans sa caisse', () => {
  it('seule l’origine « client » compte ; sans mémoire, toutes', () => {
    const ops = [op('a', 'client'), op('b', 'cabinet'), op('c', 'client')]
    expect(saisiesDuClientNonVues(ops, { etat: 'aucune' }).map((o) => o.id)).toEqual(['a', 'c'])
    expect(saisiesDuClientNonVues(ops, { etat: 'retenues', ids: new Set(['a']) }).map((o) => o.id)).toEqual(['c'])
    expect(saisiesDuClientNonVues(ops, { etat: 'retenues', ids: new Set(['a', 'c']) })).toEqual([])
  })

  it('la mémoire retient les opérations du client, triées, sous la clé du dossier — et se relit', () => {
    retenirLesOperationsVues('d1', [op('c', 'client'), op('b', 'cabinet'), op('a', 'client')])
    expect(memoire.get(cleDesOperationsVues('d1'))).toBe('["a","c"]')
    expect(lireLesOperationsVues('d1')).toEqual({ etat: 'retenues', ids: new Set(['a', 'c']) })
    expect(lireLesOperationsVues('d2')).toEqual({ etat: 'aucune' })
  })

  it('retenir AJOUTE aux identifiants déjà retenus ; une mémoire illisible repart de rien (caisse-tab#1)', () => {
    retenirLesOperationsVues('d1', [op('a', 'client')])
    retenirLesOperationsVues('d1', [op('c', 'client'), op('b', 'cabinet')])
    expect(memoire.get(cleDesOperationsVues('d1'))).toBe('["a","c"]')
    memoire.set(cleDesOperationsVues('d1'), 'pas du JSON')
    retenirLesOperationsVues('d1', [op('d', 'client')])
    expect(memoire.get(cleDesOperationsVues('d1'))).toBe('["d"]')
  })

  it('l’onglet montre les opérations de l’exercice affiché et toutes les retirées ; sous « Toutes » ou « Sans date », toutes (caisse-tab#1)', () => {
    const ops = [
      { id: 'a', date: '2026-03-01', retire_le: null },
      { id: 'b', date: '2025-12-31', retire_le: null },
      { id: 'c', date: '2025-06-01', retire_le: '2026-01-02T00:00:00Z' },
    ]
    expect(operationsMontreesParLOnglet(ops, 2026).map((o) => o.id)).toEqual(['a', 'c'])
    expect(operationsMontreesParLOnglet(ops, 2025).map((o) => o.id)).toEqual(['b', 'c'])
    expect(operationsMontreesParLOnglet(ops, 'toutes').map((o) => o.id)).toEqual(['a', 'b', 'c'])
    expect(operationsMontreesParLOnglet(ops, 'sans_date').map((o) => o.id)).toEqual(['a', 'b', 'c'])
  })

  it('l’exercice où les saisies non vues se voient : inchangé si l’affiché les montre, le seul autre, sinon « Toutes » (diff-3#1)', () => {
    const de2026 = { date: '2026-03-01', retire_le: null }
    const de2027 = { date: '2027-01-10', retire_le: null }
    const retiree2025 = { date: '2025-06-01', retire_le: '2026-01-02T00:00:00Z' }
    expect(exerciceOuLesSaisiesSeVoient([de2026, retiree2025], 2026)).toBeUndefined()
    expect(exerciceOuLesSaisiesSeVoient([de2027], 2026)).toBe(2027)
    expect(exerciceOuLesSaisiesSeVoient([de2027, retiree2025], 2026)).toBe(2027)
    expect(exerciceOuLesSaisiesSeVoient([de2026, de2027], 2026)).toBe('toutes')
    expect(exerciceOuLesSaisiesSeVoient([{ date: '2025-02-01', retire_le: null }, de2027], 2026)).toBe('toutes')
    for (const annee of ['toutes', 'sans_date', undefined] as const) expect(exerciceOuLesSaisiesSeVoient([de2027], annee)).toBeUndefined()
    expect(exerciceOuLesSaisiesSeVoient([], 2026)).toBeUndefined()
  })

  it('une mémoire illisible, ou un stockage qui lève, vaut « aucune » ; retenir ne lève jamais', () => {
    for (const brute of ['pas du JSON', '{"a":1}', '[1,2]', '["a b"]', `["${'x'.repeat(65)}"]`]) {
      memoire.set(cleDesOperationsVues('d1'), brute)
      expect(lireLesOperationsVues('d1'), brute).toEqual({ etat: 'aucune' })
    }
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('SecurityError') },
      setItem: () => { throw new Error('QuotaExceededError') },
    })
    expect(lireLesOperationsVues('d1')).toEqual({ etat: 'aucune' })
    expect(() => retenirLesOperationsVues('d1', [op('a', 'client')])).not.toThrow()
  })

  it('la phrase dit le nombre, d’où vient la mémoire, et que la saisie compte déjà ; rien quand il n’y a rien ; aux mots du cabinet, vouvoyé (NEUF, 02/12/2026)', () => {
    expect(phraseDesSaisiesDuClient(0, { etat: 'aucune' })).toBeNull()
    expect(phraseDesSaisiesDuClient(1, { etat: 'retenues', ids: new Set() }))
      .toBe('1 opération de caisse saisie par le client que l’onglet Caisse ne vous a pas encore montrée sur ce navigateur : elle compte déjà, marquée « par le client ».')
    expect(phraseDesSaisiesDuClient(2, { etat: 'retenues', ids: new Set() }))
      .toBe('2 opérations de caisse saisies par le client que l’onglet Caisse ne vous a pas encore montrées sur ce navigateur : elles comptent déjà, marquées « par le client ».')
    expect(phraseDesSaisiesDuClient(3, { etat: 'aucune' }))
      .toBe('3 opérations de caisse saisies par le client, que ce navigateur ne vous a pas encore montrées dans l’onglet Caisse : elles comptent déjà, marquées « par le client ».')
    // Le point se lit dans la Vue d'ensemble du CABINET : jamais le tutoiement de l'espace client.
    for (const n of [1, 2]) {
      for (const vues of [{ etat: 'aucune' as const }, { etat: 'retenues' as const, ids: new Set<string>() }]) {
        expect(phraseDesSaisiesDuClient(n, vues)).not.toMatch(/(?<![\p{L}])(tu|ta|ton|tes|te|toi)(?![\p{L}])|(?<![\p{L}])t’/iu)
      }
    }
  })
})
