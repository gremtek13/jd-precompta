// VALID-RELEVE-Q1 (décision du cabinet du 19/12/2026, « Bloquer la validation, comme un relevé qui ne boucle pas à l'import », qui
// renverse REL-BQ1-Q4 (A) pour la validation) : un relevé contrôlé de l'exercice qui ne tient plus depuis son import en retient la
// validation (`releves-qui-ne-tiennent-plus-retenus`), derrière `RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU`, BAISSÉ tant qu'aucun écran
// ne retire un mouvement en trop (REL-BQ1-Q10). Les deux états se jouent par l'accesseur, sur l'année tirée de la troisième passe
// (src/test/repetitionTiree.ts) — la variante a2, avril réimporté en OFX — et sur des relevés écrits à la main. Données FICTIVES.

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { composer, tirerLAnnee, type Composition } from '../test/repetitionTiree'
import type { ControleARelire, MouvementARelire } from './couvertureRelue'
import { formatMoney } from './format'
import {
  ceQueRetientLeReleve, detailDuPrealable, joursQuIlCouvrirait, RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU, relevesQuiNeTiennentPlus,
  relevesQuiRetiennentLaValidation,
} from './relevesQuiNeTiennentPlus'

const drapeau = vi.hoisted(() => ({ bloquant: null as boolean | null, remede: null as boolean | null }))
vi.mock('./relevesQuiNeTiennentPlus', async (original) => {
  const vrai = await original<typeof import('./relevesQuiNeTiennentPlus')>()
  return { ...vrai, get RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU() { return drapeau.bloquant ?? vrai.RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU } }
})
vi.mock('./remedeDuReleve', async (original) => {
  const vrai = await original<typeof import('./remedeDuReleve')>()
  return { ...vrai, get REMEDE_DU_RELEVE_PREVU() { return drapeau.remede ?? vrai.REMEDE_DU_RELEVE_PREVU } }
})
afterEach(() => { drapeau.bloquant = null; drapeau.remede = null })

const sous = <R,>(bloquant: boolean, f: () => R): R => {
  drapeau.bloquant = bloquant
  try { return f() } finally { drapeau.bloquant = null }
}

const ID = 'releves-qui-ne-tiennent-plus-retenus'
const compositions = new Map<string, Composition>()
beforeAll(() => {
  const annee = tirerLAnnee(20251231)
  for (const bloquant of [false, true]) {
    compositions.set(`faite-${bloquant}`, sous(bloquant, () => composer(annee)))
    compositions.set(`a2-${bloquant}`, sous(bloquant, () => composer(annee, { avrilReimporte: true })))
  }
}, 120_000)
const prealable = (cle: string, id: string) => compositions.get(cle)!.validation.prealables.find((p) => p.id === id)

describe('VALID-RELEVE-Q1 : la répétition a2 (avril réimporté en OFX) sans base', () => {
  it('le drapeau est baissé : aucun écran ne retire aujourd’hui un mouvement en trop', () => {
    expect(RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU).toBe(false)
  })

  it('baissé : rien ne change — le préalable n’existe pas, l’attention de la Vue d’ensemble reste une attention', () => {
    expect(prealable('a2-false', ID)).toBeUndefined()
    expect(compositions.get('a2-false')!.checklist.find((p) => p.id === 'releves-qui-ne-tiennent-plus')).toMatchObject({ severite: 'attention' })
    expect(ceQueRetientLeReleve(RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU)).toBe('Rien n’est bloqué.')
  })

  it('levé : avril retient, nommé comme la carte de Banque le nomme, à côté du 512 retenu, sans le contredire', () => {
    const p = prealable('a2-true', ID)
    expect(p).toMatchObject({ bloquant: true, cible: 'banque' })
    expect(p!.nb).toBeGreaterThanOrEqual(1)
    expect(p!.detail).toMatch(/Le relevé du 01\/04\/2025 au 30\/04\/2025 \(« [^»]+ »\) ne tient plus depuis son import : les mouvements de sa période font /)
    // Le remède de REL-BQ1-Q10 (A), levé le 20/12/2026 : le geste de la carte, et l'ignorer ne fait pas tenir le relevé (l'état
    // d'avant, aucun écran qui retire, se joue plus bas par l'accesseur).
    expect(p!.detail).toContain('« Retirer ce mouvement » retire celui qu’une preuve désigne et dont le retrait rapproche l’écart de zéro.')
    expect(p!.detail).toContain('Ignorer un doublon le sort du compte de banque, pas du relevé')
    expect(p!.detail).not.toContain('ne se retire aujourd’hui d’aucun écran.')
    // Le 512 retenu aussi (VALID-BANQUE-Q1) : les deux préalables coexistent, chacun sa cause.
    expect(prealable('a2-true', 'banque-au-releve-retenue')).toMatchObject({ bloquant: true })
    expect(compositions.get('a2-true')!.validation.validable).toBe(false)
    // Rien d'autre ne change.
    const avant = compositions.get('a2-false')!.validation.prealables.map((x) => x.id)
    expect(compositions.get('a2-true')!.validation.prealables.map((x) => x.id).sort()).toEqual([...avant, ID].sort())
    expect(compositions.get('a2-true')!.checklist.find((x) => x.id === 'releves-qui-ne-tiennent-plus')).toMatchObject({ severite: 'erreur' })
  })

  it('l’année faite ne retient rien, sous les deux états', () => {
    for (const bloquant of [false, true]) {
      expect(prealable(`faite-${bloquant}`, ID)).toBeUndefined()
      expect(compositions.get(`faite-${bloquant}`)!.validation.validable).toBe(true)
    }
  })

  it('levé, le remède de REL-BQ1-Q10 levé aussi : la phrase renvoie au geste de la carte', () => {
    const releves = relevesQuiNeTiennentPlus([{ nom: null, controles: [k('avril', '2025-04-01', '2025-04-30', 0, 10)], lignes: [m('2025-04-02', 10), m('2025-04-02', 10)] }])!
    drapeau.remede = true
    expect(detailDuPrealable(releves)).toContain('« Retirer ce mouvement » retire celui qu’une preuve désigne et dont le retrait rapproche l’écart de zéro.')
    drapeau.remede = false
    expect(detailDuPrealable(releves)).not.toContain('Retirer ce mouvement')
    expect(ceQueRetientLeReleve(true)).toBe('Tant qu’il ne tient pas de nouveau, il retient la validation de l’exercice qu’il couvre.')
  })
})

type K = ControleARelire & { source_fichier: string | null }
const m = (date: string, montant: number): MouvementARelire => ({ date, montant })
const k = (id: string, debut: string, fin: string, si: number, somme: number, o: Partial<K> = {}): K => ({
  id, coherent: true, periode_debut: debut, periode_fin: fin, solde_initial: si, solde_final: si + somme, somme_mouvements: somme,
  source_fichier: `${id}.csv`, convention_du_solde: 'matin', ...o,
})

describe('`relevesQuiRetiennentLaValidation` : quel exercice un relevé retient', () => {
  it('un relevé à cheval retient les deux exercices qu’il couvrirait ; un autre exercice, rien', () => {
    const parts = [{ nom: null, controles: [k('cheval', '2025-12-15', '2026-01-15', 0, 10)], lignes: [m('2025-12-20', 10), m('2026-01-05', 5)] }]
    expect(relevesQuiRetiennentLaValidation(parts, 2025)?.map((r) => r.controle.id)).toEqual(['cheval'])
    expect(relevesQuiRetiennentLaValidation(parts, 2026)?.map((r) => r.controle.id)).toEqual(['cheval'])
    expect(relevesQuiRetiennentLaValidation(parts, 2024)).toEqual([])
  })

  it('ouvert « la veille au soir » du 31 décembre : il ne couvre que janvier, et ne retient pas l’exercice précédent', () => {
    const janvier = k('janvier', '2025-12-31', '2026-01-31', 0, 10, { convention_du_solde: 'veille_au_soir' })
    const parts = [{ nom: null, controles: [janvier], lignes: [m('2026-01-05', 10), m('2026-01-06', 1)] }]
    const dits = relevesQuiRetiennentLaValidation(parts, 2026)!
    expect(dits.map((r) => r.controle.id)).toEqual(['janvier'])
    expect(joursQuIlCouvrirait(dits[0])).toEqual({ debut: '2026-01-01', fin: '2026-01-31' })
    expect(relevesQuiRetiennentLaValidation(parts, 2025)).toEqual([])
  })

  it('plusieurs comptes : chaque relevé nommé avec son compte ; un relevé qui tient, rien', () => {
    const courant = { nom: 'Courant', controles: [k('courant', '2025-03-01', '2025-03-31', 0, 10)], lignes: [m('2025-03-02', 10)] }
    const livret = { nom: 'Livret', controles: [k('livret', '2025-03-01', '2025-03-31', 0, 10)], lignes: [] }
    const dits = relevesQuiRetiennentLaValidation([courant, livret], 2025)!
    expect(dits.map((r) => [r.controle.id, r.nomDuCompte])).toEqual([['livret', 'Livret']])
    const detail = detailDuPrealable(dits)
    expect(detail).toMatch(new RegExp('^Le relevé du 01/03/2025 au 31/03/2025 \\(« livret\\.csv »\\), compte « Livret » ne tient plus depuis '
      + `son import : les mouvements de sa période font ${formatMoney(10).replace(/\s/g, '\\s')} de moins qu’à l’import\\. Un mouvement en trop`))
    // Le signe de l'écart ne dit pas la cause (a2 : des doublons de débits font « de moins ») : les deux remèdes se disent toujours.
    expect(detail).toMatch(/ Un mouvement qui manque revient en réimportant le fichier du relevé sous le même nom : seul ce qui manque s’importe, et le contrôle refait remplace l’ancien\.$/)
  })

  it('muet quand une part ne se relit pas en entier, et pour un relevé incohérent ou sans contrôle', () => {
    expect(relevesQuiRetiennentLaValidation([{ nom: null, controles: [k('x', '2025-03-01', '2025-03-31', 0, 10)], lignes: [{ date: '2025-03-02', montant: null }] }], 2025)).toBeNull()
    expect(relevesQuiRetiennentLaValidation([{ nom: null, controles: [k('x', '2025-03-01', '2025-03-31', 0, 10, { coherent: false })], lignes: [] }], 2025)).toEqual([])
    expect(relevesQuiRetiennentLaValidation([{ nom: null, controles: [], lignes: [m('2025-03-02', 10)] }], 2025)).toEqual([])
  })
})
