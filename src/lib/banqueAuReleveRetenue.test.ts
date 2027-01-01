// VALID-BANQUE-Q1 (préparé le 19/12/2026, tranché le 19/12/2026 par le cabinet, « Bloquer quand un relevé contrôlé finit le 31 décembre », le drapeau levé le même jour) : la répétition en base du 19/12/2026 (outils/repetition/enBase.mts,
// variante a2) rejouée sans base, sur l'année tirée de la troisième passe (src/test/repetitionTiree.ts) — avril réimporté en
// OFX, chaque doublon classé comme son original ou ignoré. Le drapeau baissé, la validation d'hier : un avertissement, l'exercice
// validable. Levé : l'écart retient, la phrase nomme l'écart au format de l'écran et le mois à chercher. L'année faite ne retient
// rien sous les deux états, et août jamais importé retient aussi, levé (le relevé de décembre fait foi).

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { composer, tirerLAnnee, type Composition } from '../test/repetitionTiree'
import { formatMoney } from './format'
import { BANQUE_AU_RELEVE_BLOQUANTE_PREVUE, estPartage, remedeDeLaRetenue, retenueDeLaBanque, soldeProuveAuTrenteEtUn } from './banqueAuReleveRetenue'
import type { BanqueDUnCompteDuPlan } from './releveParCompte'
import type { ControleReleveBancaire, LigneBancaire } from './types'

const drapeau = vi.hoisted(() => ({ leve: null as boolean | null, remede: null as boolean | null }))
vi.mock('./banqueAuReleveRetenue', async (original) => {
  const vrai = await original<typeof import('./banqueAuReleveRetenue')>()
  return { ...vrai, get BANQUE_AU_RELEVE_BLOQUANTE_PREVUE() { return drapeau.leve ?? vrai.BANQUE_AU_RELEVE_BLOQUANTE_PREVUE } }
})

vi.mock('./remedeDuReleve', async (original) => {
  const vrai = await original<typeof import('./remedeDuReleve')>()
  return { ...vrai, get REMEDE_DU_RELEVE_PREVU() { return drapeau.remede ?? vrai.REMEDE_DU_RELEVE_PREVU } }
})
afterEach(() => { drapeau.remede = null })
// VALID-RELEVE-Q2 (A), levé le 25/12/2026 : avril réimporté est aussi un relevé qui ne tient plus, et retiendrait la validation par
// son propre préalable. Ce fichier isole VALID-BANQUE-Q1 : le drapeau du relevé y reste baissé ; ses deux états se jouent dans
// relevesQuiNeTiennentPlusRetenus.test.ts, sur la même année tirée.
vi.mock('./relevesQuiNeTiennentPlus', async (original) => {
  const vrai = await original<typeof import('./relevesQuiNeTiennentPlus')>()
  return { ...vrai, RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU: false }
})

const sous = (leve: boolean, f: () => Composition): Composition => {
  drapeau.leve = leve
  try { return f() } finally { drapeau.leve = null }
}

const compositions = new Map<string, Composition>()
beforeAll(() => {
  const annee = tirerLAnnee(20251231)
  for (const leve of [false, true]) {
    compositions.set(`faite-${leve}`, sous(leve, () => composer(annee)))
    compositions.set(`a2-${leve}`, sous(leve, () => composer(annee, { avrilReimporte: true })))
    compositions.set(`aout-${leve}`, sous(leve, () => composer(annee, { perturbation: 'aout-non-importe' })))
  }
}, 120_000)

const prealable = (cle: string, id: string) => compositions.get(cle)!.validation.prealables.find((p) => p.id === id)

describe('VALID-BANQUE-Q1 : la répétition a2 (avril réimporté en OFX, ses doublons classés) sans base', () => {
  it('le drapeau est levé (décision du cabinet du 19/12/2026)', () => {
    expect(BANQUE_AU_RELEVE_BLOQUANTE_PREVUE).toBe(true)
  })

  it('les doublons d’avril sont dans le relevé et le 512, et la 2035 les compte deux fois', () => {
    const k = compositions.get('a2-false')!
    const faite = compositions.get('faite-false')!
    const ofx = k.lignes.filter((l) => l.source_fichier?.endsWith('-04.ofx'))
    expect(ofx.length).toBeGreaterThan(0)
    expect(ofx.some((l) => l.statut === 'rapprochee' && l.categorie_id !== null)).toBe(true)
    expect(k.cases).not.toEqual(faite.cases)
  })

  it('drapeau baissé : un avertissement, l’exercice validable — la répétition en base du 19/12/2026', () => {
    const k = compositions.get('a2-false')!
    expect(prealable('a2-false', 'banque-au-releve')).toMatchObject({ bloquant: false })
    expect(prealable('a2-false', 'banque-au-releve-retenue')).toBeUndefined()
    expect(k.validation.validable).toBe(true)
  })

  it('drapeau levé : retenu, l’écart au format de l’écran, le mois d’avril nommé comme à chercher', () => {
    const k = compositions.get('a2-true')!
    const retenu = prealable('a2-true', 'banque-au-releve-retenue')
    expect(retenu).toMatchObject({ bloquant: true, cible: 'banque', nb: null })
    expect(prealable('a2-true', 'banque-au-releve')).toBeUndefined()
    expect(k.validation.validable).toBe(false)
    // L'écart : la somme signée des doublons classés, dite au format de l'écran.
    const classes = k.lignes.filter((l) => l.source_fichier?.endsWith('-04.ofx') && l.statut === 'rapprochee')
      .reduce((s, l) => s + Math.round(l.montant * 100), 0)
    expect(classes).not.toBe(0)
    expect(retenu!.message).toContain(`un écart de ${formatMoney(Math.abs(classes) / 100)}.`)
    expect(retenu!.message).toContain('il fait foi, et la validation se retient tant que l’écart demeure.')
    expect(retenu!.detail).toMatch(/^Chercher d’abord un mois entré deux fois/)
    // La couverture relue nomme le relevé d'avril, qui ne tient plus : tous ses doublons, ignorés compris, s'y ajoutent.
    expect(retenu!.detail).toMatch(/Des relevés de l’exercice ne tiennent plus depuis leur import : du 01\/04\/2025 au 30\/04\/2025 : /)
    // Rien d'autre ne change : les mêmes préalables, sauf l'avertissement devenu bloquant.
    const avant = compositions.get('a2-false')!.validation.prealables.map((p) => p.id)
    expect(k.validation.prealables.map((p) => p.id).sort()).toEqual(avant.map((id) => (id === 'banque-au-releve' ? 'banque-au-releve-retenue' : id)).sort())
  })

  it('l’année faite ne retient rien, sous les deux états', () => {
    for (const leve of [false, true]) {
      const k = compositions.get(`faite-${leve}`)!
      expect(k.validation.prealables.map((p) => p.id)).not.toContain('banque-au-releve-retenue')
      expect(k.validation.prealables.map((p) => p.id)).not.toContain('banque-au-releve')
      expect(k.validation.validable).toBe(true)
    }
  })

  it('août jamais importé : un avertissement baissé, retenu levé', () => {
    expect(prealable('aout-false', 'banque-au-releve')).toMatchObject({ bloquant: false })
    expect(prealable('aout-true', 'banque-au-releve-retenue')).toMatchObject({ bloquant: true })
    expect(prealable('aout-true', 'banque-au-releve')).toBeUndefined()
  })
})

// La règle seule, sur des groupes écrits à la main (le reste se joue dans prealablesValidation.test.ts).
describe('retenueDeLaBanque', () => {
  type Groupe = BanqueDUnCompteDuPlan<LigneBancaire, ControleReleveBancaire>
  const controle = (o: Partial<ControleReleveBancaire> = {}): ControleReleveBancaire => ({
    id: 'k', dossier_id: 'd', compte_bancaire_id: 'cb', source_fichier: 'decembre.csv', solde_initial: 0, solde_final: 100,
    somme_mouvements: 100, ecart: 0, coherent: true, periode_debut: '2025-12-01', periode_fin: '2025-12-31', created_at: '2026-01-05T00:00:00Z', ...o,
  })
  const part = (principal = true) => ({ compte: { id: principal ? 'cp' : 'cs', principal, libelle: principal ? 'Principal' : 'Second', compte: principal ? '512000' : '512100', clos_le: null, ouvert_le: null, compte_propre_depuis: principal ? null : '2025-01-01' } as never, nom: null, lignes: [], controles: [] })
  const connu = (c: ControleReleveBancaire, lu: 'solde_final' | 'solde_initial' | 'corrige' = 'solde_final', principal = true): Groupe['soldes'][number] => ({
    part: part(principal), etat: 'connu', centimes: Math.round(c.solde_final * 100),
    lu: lu === 'solde_final' ? { controle: c, lu, centimes: Math.round(c.solde_final * 100), mouvementsModifies: false } : { controle: c, lu, centimes: Math.round(c.solde_final * 100) },
  })
  const groupe = (soldes: Groupe['soldes'], compte = '512000'): Groupe => ({
    compte, soldes, centimes: soldes.every((s) => s.etat === 'connu' || s.etat === 'clos') ? soldes.reduce((t, s) => t + (s.etat === 'connu' || s.etat === 'clos' ? s.centimes : 0), 0) : null,
  })
  const juge = (g: Groupe, solde: number, o: { figee?: boolean; ouverture?: number; veille?: Groupe[]; aTraiter?: number } = {}) => retenueDeLaBanque({
    groupe: g, role: '512000', soldeCentimes: solde, ouvertureCentimes: o.ouverture ?? 0, ouvertureFigee: o.figee ?? false,
    groupesALaVeille: () => o.veille ?? [], aTraiterCentimes: o.aTraiter ?? 0,
  })

  it('retient l’écart prouvé par le relevé qui finit le 31 décembre, sur une ouverture qui n’est pas figée', () => {
    expect(juge(groupe([connu(controle())]), 10_000)).toEqual({ retenue: false })
    expect(juge(groupe([connu(controle())]), 12_000)).toEqual({ retenue: true, ecartCentimes: 2_000, heriteCentimes: 0, aTraiterCentimes: 0 })
  })

  it('ne retient pas un solde que seul un relevé à cheval ou celui de janvier dit, ni un relevé qui ne boucle pas', () => {
    expect(juge(groupe([connu(controle({ periode_fin: '2026-01-15' }), 'corrige')]), 12_000)).toEqual({ retenue: false })
    expect(juge(groupe([connu(controle({ periode_debut: '2026-01-01', periode_fin: '2026-01-31' }), 'solde_initial')]), 12_000)).toEqual({ retenue: false })
    expect(soldeProuveAuTrenteEtUn(groupe([connu(controle({ periode_debut: null }))]))).toBe(false)
    expect(juge(groupe([{ part: part(), etat: 'inconnu', releves: { finissent: [], couvrent: [], regardes: [], soldes: [] } }]), 12_000)).toEqual({ retenue: false })
  })

  it('laisse le 512 partagé à `banque-partagee-retenue`', () => {
    const partage = groupe([connu(controle()), connu(controle({ id: 'k2' }), 'solde_final', false)])
    expect(estPartage(partage, '512000')).toBe(true)
    expect(juge(partage, 99_999)).toEqual({ retenue: false })
    // Le 512 propre du second compte n'est pas partagé.
    expect(estPartage(groupe([connu(controle(), 'solde_final', false)], '512100'), '512000')).toBe(false)
  })

  it('une ouverture figée : seul ce qui s’écarte de l’écart hérité retient ; un 31 décembre précédent illisible ne retient rien', () => {
    const veille = [groupe([connu(controle({ periode_debut: '2024-12-01', periode_fin: '2024-12-31', solde_final: 50 }))])]
    // Ouverture 80 €, relevé de la veille 50 € : 30 € hérités. Le 512 à 130 € contre 100 € au relevé : tout est hérité.
    expect(juge(groupe([connu(controle())]), 13_000, { figee: true, ouverture: 8_000, veille })).toEqual({ retenue: false })
    expect(juge(groupe([connu(controle())]), 14_000, { figee: true, ouverture: 8_000, veille })).toEqual({ retenue: true, ecartCentimes: 4_000, heriteCentimes: 3_000, aTraiterCentimes: 0 })
    // Aucun compte ne s'écrivait à ce 512 la veille : rien d'hérité qu'une ouverture sans relevé.
    expect(juge(groupe([connu(controle())]), 12_000, { figee: true, ouverture: 0, veille: [] })).toEqual({ retenue: true, ecartCentimes: 2_000, heriteCentimes: 0, aTraiterCentimes: 0 })
    const illisible = [groupe([{ part: part(), etat: 'inconnu', releves: { finissent: [], couvrent: [], regardes: [], soldes: [] } }])]
    expect(juge(groupe([connu(controle())]), 14_000, { figee: true, ouverture: 8_000, veille: illisible })).toEqual({ retenue: false })
  })

  // Relecture adverse avant la levée (19/12/2026) : des mouvements encore à traiter ne sont pas au 512 ; un écart qu'ils
  // expliquent seuls ne retient pas ici (`mouvements-a-traiter` retient déjà) ; ce qu'ils n'expliquent pas retient.
  it('les mouvements encore à traiter : l’écart qu’ils expliquent ne retient pas, le reste retient, leur part gardée', () => {
    // Le 512 à 80 € contre 100 € au relevé, 20 € de crédits encore à traiter : tout est expliqué.
    expect(juge(groupe([connu(controle())]), 8_000, { aTraiter: 2_000 })).toEqual({ retenue: false })
    // 30 € de plus au relevé qu'au 512, dont 20 € à traiter : 10 € restent, et retiennent.
    expect(juge(groupe([connu(controle())]), 7_000, { aTraiter: 2_000 })).toEqual({ retenue: true, ecartCentimes: -3_000, heriteCentimes: 0, aTraiterCentimes: 2_000 })
    // Avec l'écart hérité d'une ouverture figée : expliqué par les deux, rien ne retient.
    const veille = [groupe([connu(controle({ periode_debut: '2024-12-01', periode_fin: '2024-12-31', solde_final: 50 }))])]
    expect(juge(groupe([connu(controle())]), 11_000, { figee: true, ouverture: 8_000, veille, aTraiter: 2_000 })).toEqual({ retenue: false })
  })

  // Le remède ne nomme que ce qu'un écran offre : le geste « Ne pas comptabiliser » seul tant que `REMEDE_DU_RELEVE_PREVU` est baissé ; levé, aussi le bouton.
  it('le remède de la retenue ne promet un retrait que drapeau du remède levé', () => {
    for (const leve of [false, true]) {
      drapeau.remede = leve
      const phrase = remedeDeLaRetenue([], 2025)
      expect(phrase).toContain('« Ne pas comptabiliser » pour chaque doublon (il sort du compte de banque)')
      expect(phrase).toContain('Un vrai mouvement passé par « Ne pas comptabiliser » n’écrit rien non plus')
      expect(phrase).not.toContain('ignorer')
      expect(phrase.includes('Retirer ce mouvement')).toBe(leve)
      expect(phrase.includes('retirer chaque')).toBe(false)
    }
  })

  // filet-comptes-bancaires#1 : l'écart hérité d'un second compte au 512 propre se lit sur le groupe de la veille de SON compte du
  // plan, jamais sur le premier groupe ni sur celui du rôle.
  describe('Filet du 01/01/2027 — l’écart hérité se lit sur le groupe de la veille au même compte du plan', () => {
    const second = (c: ControleReleveBancaire) => groupe([connu(c, 'solde_final', false)], '512100')
    const veilleAuPrincipal = (solde: number) => groupe([connu(controle({ periode_debut: '2024-12-01', periode_fin: '2024-12-31', solde_final: solde }))])

    it('la veille n’a que le principal, illisible ou lu : rien d’hérité pour le 512100, l’écart retient', () => {
      const illisible = [groupe([{ part: part(), etat: 'inconnu', releves: { finissent: [], couvrent: [], regardes: [], soldes: [] } }])]
      // Le 512100 à 120 € contre 100 € au relevé, aucune ouverture à ce compte : 20 € d'écart propre à l'exercice.
      expect(juge(second(controle()), 12_000, { figee: true, ouverture: 0, veille: illisible }))
        .toEqual({ retenue: true, ecartCentimes: 2_000, heriteCentimes: 0, aTraiterCentimes: 0 })
      expect(juge(second(controle()), 12_000, { figee: true, ouverture: 0, veille: [veilleAuPrincipal(50)] }))
        .toEqual({ retenue: true, ecartCentimes: 2_000, heriteCentimes: 0, aTraiterCentimes: 0 })
    })

    it('la veille a les deux comptes, le principal en tête : le 512100 hérite de son propre relevé', () => {
      const veille = [veilleAuPrincipal(80), second(controle({ id: 'k0', periode_debut: '2024-12-01', periode_fin: '2024-12-31', solde_final: 50 }))]
      // Ouverture du 512100 à 80 €, son relevé de la veille à 50 € : 30 € hérités ; le 512100 à 130 € contre 100 € : tout hérité.
      expect(juge(second(controle()), 13_000, { figee: true, ouverture: 8_000, veille })).toEqual({ retenue: false })
      // 140 € : 10 € propres à l'exercice retiennent, 30 € hérités dits.
      expect(juge(second(controle()), 14_000, { figee: true, ouverture: 8_000, veille }))
        .toEqual({ retenue: true, ecartCentimes: 4_000, heriteCentimes: 3_000, aTraiterCentimes: 0 })
    })
  })
})
