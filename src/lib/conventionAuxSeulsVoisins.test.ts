import { afterEach, describe, expect, it, vi } from 'vitest'
import { conventionsDesSoldes, periodesCouvertes, relireLesControles, type ControleARelire, type MouvementARelire } from './couvertureRelue'
import { moisRecusDuReleve } from './hausseDuChiffreDAffaires'
import { relevesQuiNeTiennentPlus } from './relevesQuiNeTiennentPlus'

// REL-BQ1-Q9 : LA CONVENTION D'UN RELEVÉ SANS CONVENTION GARDÉE, LUE AU CHAÎNAGE DE SES SEULS VOISINS (lib/conventionAuxSeulsVoisins.ts,
// la n° 56, en production depuis le 18/12/2026, 327). Le drapeau dans ses deux états, joué par un accesseur : BAISSÉ, la règle de
// la n° 55 (l'état d'avant, celui que rend le retour de la n° 56), dont
// ces cas établissent le défaut — un import lointain ôte ou impose la convention de relevés d'avant que rien n'a touché ; LEVÉ,
// un import ne change plus que ses voisins. Les deux scénarios sont ceux que la base rejoue (supabase/essais/
// conventionDuSoldeAuxSeulsVoisins.sql, étapes 1 à 4), où `couverture_du_releve` décide de même. Données FICTIVES.
const drapeau = vi.hoisted(() => ({ leve: false }))
vi.mock('./conventionAuxSeulsVoisins', () => ({ get CONVENTION_AUX_SEULS_VOISINS_PREVUE() { return drapeau.leve } }))
afterEach(() => { drapeau.leve = false })

type Controle = ControleARelire & { solde_initial: number; solde_final: number; somme_mouvements: number }
const m = (date: string, montant: number): MouvementARelire => ({ date, montant })
const cts = (x: number) => Math.round(x * 100)
/** Un relevé tel que son fichier l'a donné (sa somme et sa clôture s'en tirent, comme à l'import). */
function releve(id: string, debut: string, fin: string, soldeInitial: number, fichier: readonly MouvementARelire[], o: Partial<Controle> = {}): Controle {
  const somme = fichier.reduce((s, x) => s + cts(x.montant as number), 0) / 100
  return {
    id, coherent: true, periode_debut: debut, periode_fin: fin, solde_initial: soldeInitial,
    solde_final: (cts(soldeInitial) + cts(somme)) / 100, somme_mouvements: somme, convention_du_solde: null, ...o,
  }
}
const conventions = (controles: readonly Controle[]) => {
  const lues = conventionsDesSoldes(controles)
  return Object.fromEntries(controles.map((k) => [k.id, lues.get(k) ?? null]))
}
const verdicts = (controles: readonly Controle[], lignes: readonly MouvementARelire[]) => Object.fromEntries(relireLesControles(controles, lignes)
  .map((r) => [r.controle.id, r.tient ? 'tient' : r.raison === 'mouvements_changes' ? `ne tient plus (${r.ecartCentimes})` : r.raison]))
const recu = (controles: readonly Controle[], lignes: readonly MouvementARelire[], mois: string) =>
  moisRecusDuReleve([{ compte: null, lignes, controles }] as Parameters<typeof moisRecusDuReleve>[0])(mois)
const quiNeTiennentPlus = (controles: readonly Controle[], lignes: readonly MouvementARelire[]) =>
  relevesQuiNeTiennentPlus([{ nom: null, lignes, controles }])?.map((r) => `${r.controle.id} ${r.ecartCentimes}`)

// Deux relevés de 2026, importés bien après ceux de 2025 et sans lien avec eux (un trou de neuf mois) : janvier gardé « matin »,
// février gardé « la veille au soir » — il s'ouvre le 31 janvier sur la clôture de janvier, que l'enchaînement a prouvé (REL-BQ1-Q6).
const K1 = releve('k1', '2026-01-01', '2026-01-31', 5000, [m('2026-01-10', 1)], { convention_du_solde: 'matin' })
const K2 = releve('k2', '2026-01-31', '2026-02-28', 5001, [m('2026-02-10', 2)], { convention_du_solde: 'veille_au_soir' })
const DE_2026 = [m('2026-01-10', 1), m('2026-02-10', 2)]

// LE CONSTAT : trois relevés de 2025 d'avant la n° 55 (aucune convention gardée), janvier et février chaînés au matin ; mars
// s'ouvre sur un autre solde que la clôture de février (10 € plus haut), et rien ne le suit : seul le compte le date.
const J = releve('janvier', '2025-01-01', '2025-01-31', 1000, [m('2025-01-10', 100)])
const F = releve('fevrier', '2025-02-01', '2025-02-28', 1100, [m('2025-02-10', -50)])
const M = releve('mars', '2025-03-01', '2025-03-31', 1060, [m('2025-03-10', 10)])
const LIGNES_F = [m('2025-01-10', 100), m('2025-02-10', -50), m('2025-03-10', 10), ...DE_2026]

// L'INVERSE : deux relevés de 2025 qu'aucun chaînage ne date (février manque) ; janvier porte une opération à son premier jour
// (il s'ouvre donc le matin : lu la veille au soir, il ne boucle pas).
const A = releve('a', '2025-01-01', '2025-01-31', 1000, [m('2025-01-01', 100), m('2025-01-15', -50)])
const B = releve('b', '2025-03-01', '2025-03-31', 2000, [m('2025-03-10', 10)])
const LIGNES_R = [m('2025-01-01', 100), m('2025-01-15', -50), m('2025-03-10', 10), ...DE_2026]

describe('REL-BQ1-Q9, le drapeau baissé (la règle de la n° 55) : un import lointain change des relevés d’avant', () => {
  it('le constat : mars 2025, que seul le compte datait, perd sa convention, et son mois sa couverture ; l’attention se tait', () => {
    expect(conventions([J, F, M]).mars).toBe('matin')
    expect(verdicts([J, F, M], LIGNES_F).mars).toBe('tient')
    expect(recu([J, F, M], LIGNES_F, '2025-03')).toBe(true)
    // Après l'import de 2026 : le chaînage de février 2026 dit « la veille au soir », le compte ne dit plus rien.
    const apres = [J, F, M, K1, K2]
    expect(conventions(apres)).toEqual({ janvier: 'matin', fevrier: 'matin', mars: null, k1: 'matin', k2: 'veille_au_soir' })
    expect(verdicts(apres, LIGNES_F).mars).toBe('convention_inconnue')
    expect(periodesCouvertes(apres, LIGNES_F).filter((p) => p.debut < '2026-01-01')).toEqual([{ debut: '2025-01-01', fin: '2025-02-28' }])
    expect(recu(apres, LIGNES_F, '2025-03')).toBe(false)
    expect(quiNeTiennentPlus(apres, LIGNES_F)).toEqual([])
  })

  it('l’inverse : deux relevés qu’aucun chaînage ne datait en reçoivent une ; janvier « ne tient plus », à tort, et mars se couvre en partie', () => {
    expect(conventions([A, B])).toEqual({ a: null, b: null })
    expect(quiNeTiennentPlus([A, B], LIGNES_R)).toEqual([])
    const apres = [A, B, K1, K2]
    expect(conventions(apres)).toEqual({ a: 'veille_au_soir', b: 'veille_au_soir', k1: 'matin', k2: 'veille_au_soir' })
    expect(verdicts(apres, LIGNES_R)).toEqual({ a: 'ne tient plus (-10000)', b: 'tient', k1: 'tient', k2: 'tient' })
    expect(quiNeTiennentPlus(apres, LIGNES_R)).toEqual(['a -10000'])
    expect(periodesCouvertes(apres, LIGNES_R).filter((p) => p.debut < '2026-01-01')).toEqual([{ debut: '2025-03-02', fin: '2025-03-31' }])
  })
})

describe('REL-BQ1-Q9, le drapeau levé (la n° 56) : la convention se lit au chaînage des seuls voisins', () => {
  it('le constat : rien ne change de 2025 à l’import de 2026 — mars, que ses voisins ne datent pas, ne couvrait déjà rien', () => {
    drapeau.leve = true
    const avant = { conventions: conventions([J, F, M]), verdicts: verdicts([J, F, M], LIGNES_F), couvertes: periodesCouvertes([J, F, M], LIGNES_F) }
    expect(avant.conventions).toEqual({ janvier: 'matin', fevrier: 'matin', mars: null })
    expect(avant.verdicts.mars).toBe('convention_inconnue')
    expect(recu([J, F, M], LIGNES_F, '2025-03')).toBe(false)
    const apres = [J, F, M, K1, K2]
    expect(conventions(apres)).toEqual({ ...avant.conventions, k1: 'matin', k2: 'veille_au_soir' })
    expect(verdicts(apres, LIGNES_F)).toEqual({ ...avant.verdicts, k1: 'tient', k2: 'tient' })
    expect(periodesCouvertes(apres, LIGNES_F).filter((p) => p.debut < '2026-01-01')).toEqual(avant.couvertes)
    expect(recu(apres, LIGNES_F, '2025-03')).toBe(false)
  })

  it('l’inverse : janvier et mars restent sans convention, rien ne se dit « ne tient plus »', () => {
    drapeau.leve = true
    const apres = [A, B, K1, K2]
    expect(conventions(apres)).toEqual({ a: null, b: null, k1: 'matin', k2: 'veille_au_soir' })
    expect(quiNeTiennentPlus(apres, LIGNES_R)).toEqual([])
    expect(periodesCouvertes(apres, LIGNES_R).filter((p) => p.debut < '2026-01-01')).toEqual([])
  })

  it('un voisin date encore : le relevé importé à la suite d’un relevé d’avant lui donne la sienne, par son chaînage', () => {
    drapeau.leve = true
    const suite = releve('avril', '2025-04-01', '2025-04-30', M.solde_final, [m('2025-04-03', -2)], { convention_du_solde: 'matin' })
    expect(conventions([J, F, M, suite]).mars).toBe('matin')
    expect(verdicts([J, F, M, suite], [...LIGNES_F, m('2025-04-03', -2)]).mars).toBe('tient')
    // « Pas la veille au soir » (ouvert le jour où son précédent ferme, sur un autre solde) : le matin que dit son suivant, seul.
    const P = releve('p', '2025-01-01', '2025-01-31', 0, [m('2025-01-31', -50)])
    const S = releve('s', '2025-01-31', '2025-02-28', 0, [m('2025-01-31', -50), m('2025-02-02', 10)])
    const T = releve('t', '2025-03-01', '2025-03-31', S.solde_final, [])
    expect(conventions([P, S])).toEqual({ p: null, s: null })
    expect(conventions([P, S, T])).toEqual({ p: null, s: 'matin', t: 'matin' })
  })

  it('le double d’un mois (« Démonstration », mars 2025 importé deux fois) : sa convention tombe, son jumeau couvre le mois', () => {
    const fichier = [m('2025-02-10', -50)]
    const jumeaux = [J, F, releve('fevrier-bis', '2025-02-01', '2025-02-28', 1100, fichier)]
    const lignes = [m('2025-01-10', 100), ...fichier]
    const baisse = { conventions: conventions(jumeaux), couvertes: periodesCouvertes(jumeaux, lignes) }
    drapeau.leve = true
    expect(baisse.conventions).toEqual({ janvier: 'matin', fevrier: 'matin', 'fevrier-bis': 'matin' })
    expect(conventions(jumeaux)).toEqual({ janvier: 'matin', fevrier: 'matin', 'fevrier-bis': null })
    expect(periodesCouvertes(jumeaux, lignes)).toEqual(baisse.couvertes)
  })
})
