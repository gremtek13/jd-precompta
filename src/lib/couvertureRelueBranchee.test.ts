import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ANALYSE_MUETTE_MOUVEMENTS, ANALYSE_MUETTE_RELEVES, analyseDeMaBanque, anneeDeMaBanque, dernierJourDuMois, sourceDUnCompte,
  type ControleAnalyse, type MouvementAnalyse, type SourceDUnCompte,
} from './analyseDeMaBanque'
import type { CompteDuClient } from './banqueClientParCompte'
import { comptesCouverts, moisRecusDuReleve, type MouvementCouvert } from './hausseDuChiffreDAffaires'
import type { CompteDuReleve } from './importParCompte'

// REL-BQ1 (A), décision du cabinet du 14/12/2026 ; docs/conceptions/70-…, § 2 : les lecteurs de la couverture du relevé — « Mon
// année » du client (lib/analyseDeMaBanque.ts), les mois reçus de l'alerte du chiffre d'affaires et de l'export par période
// (lib/hausseDuChiffreDAffaires.ts) —, le drapeau `COUVERTURE_RELUE_PREVUE` dans ses deux états, joué par un accesseur (baissé
// par défaut : l'état d'avant, que la production a quitté le 18/12/2026 avec la n° 55 ; chaque cas levé le lève). Baissé, chacun
// rend ce qu'il rendait : la couverture jugée à l'import, un mouvement retiré laisse son mois couvert, une somme non lue ne compte
// pas. Levé, seuls couvrent les relevés dont le contrôle tient encore, compte par
// compte, et une somme, un solde ou un montant non lu est une lecture ratée, jamais « non couvert ». Données FICTIVES.
const faux = vi.hoisted(() => ({ leve: false }))
vi.mock('./couvertureRelue', async (original) => ({
  ...await original<typeof import('./couvertureRelue')>(),
  get COUVERTURE_RELUE_PREVUE() { return faux.leve },
}))

afterEach(() => { faux.leve = false })

const AUJOURD_HUI = '2026-11-16'
type Mouvement = { date: string; montant: number; compte_bancaire_id?: string | null }
const mvt = (id: string, date: string, montant: number, compte?: string): MouvementAnalyse => ({ id, date, montant, compte_bancaire_id: compte })
/** Des relevés mensuels FIDÈLES, chaînés au matin : chacun s'ouvre sur la clôture du précédent et porte la somme des mouvements
 *  de son compte datés de son mois — ce que l'import mesure d'un fichier complet. */
function mensuels(compte: string | undefined, mois: readonly string[], mouvements: readonly Mouvement[]): ControleAnalyse[] {
  let solde = 100_000
  return mois.map((m) => {
    const fin = dernierJourDuMois(m)
    const somme = mouvements
      .filter((x) => (x.compte_bancaire_id ?? undefined) === compte && x.date >= `${m}-01` && x.date <= fin)
      .reduce((s, x) => s + Math.round(x.montant * 100), 0)
    const k: ControleAnalyse = {
      id: `${compte ?? 'k'}-${m}`, coherent: true, periode_debut: `${m}-01`, periode_fin: fin, solde_initial: solde / 100,
      solde_final: (solde + somme) / 100, somme_mouvements: somme / 100, compte_bancaire_id: compte ?? null,
    }
    solde += somme
    return k
  })
}
const complete = <T,>(lignes: T[]) => ({ complete: true as const, motif: null, lignes })
const lue = (s: SourceDUnCompte) => { if (s.etat !== 'lue') throw new Error(s.etat); return s }

// Un compte, janvier, février et mars 2026, un relevé contrôlé par mois.
const MOUVEMENTS = [mvt('1', '2026-01-05', 100), mvt('2', '2026-02-05', 200), mvt('3', '2026-02-20', -50), mvt('4', '2026-03-05', 300)]
const CONTROLES = mensuels(undefined, ['2026-01', '2026-02', '2026-03'], MOUVEMENTS)
const SANS_LE_3 = MOUVEMENTS.filter((x) => x.id !== '3')
const premiersMois = (mouvements: readonly MouvementAnalyse[], controles: readonly ControleAnalyse[] = CONTROLES) =>
  anneeDeMaBanque(lue(sourceDUnCompte(mouvements, controles, AUJOURD_HUI)), 2026, AUJOURD_HUI).mois.slice(0, 3)

describe('« Mon année » du client, le drapeau baissé puis levé', () => {
  it('un mouvement retiré après le contrôle : baissé, février reste couvert, compté sans lui (hier) ; levé, il se dit « non couvert »', () => {
    expect(premiersMois(SANS_LE_3)).toEqual([
      { mois: '2026-01', etat: 'couvert', entrees: 10000, sorties: 0, difference: 10000 },
      { mois: '2026-02', etat: 'couvert', entrees: 20000, sorties: 0, difference: 20000 },
      { mois: '2026-03', etat: 'couvert', entrees: 30000, sorties: 0, difference: 30000 },
    ])
    faux.leve = true
    expect(premiersMois(SANS_LE_3)).toEqual([
      { mois: '2026-01', etat: 'couvert', entrees: 10000, sorties: 0, difference: 10000 },
      { mois: '2026-02', etat: 'non_couvert' },
      { mois: '2026-03', etat: 'couvert', entrees: 30000, sorties: 0, difference: 30000 },
    ])
    // Fidèle, le même relevé couvre ses trois mois.
    expect(premiersMois(MOUVEMENTS).map((x) => x.etat)).toEqual(['couvert', 'couvert', 'couvert'])
  })

  it('levé : un mouvement ajouté à la borne défait son mois ; ajouté hors de toute période, rien ne change', () => {
    faux.leve = true
    expect(premiersMois([...MOUVEMENTS, mvt('5', '2026-03-31', 1)])[2]).toEqual({ mois: '2026-03', etat: 'non_couvert' })
    expect(premiersMois([...MOUVEMENTS, mvt('5', '2026-04-02', 1)]).map((x) => x.etat)).toEqual(['couvert', 'couvert', 'couvert'])
  })

  it('aucun relevé qui tienne : levé, l’année se lit encore, ses mois « non couverts » — jamais « aucun relevé » ; baissé, comme hier', () => {
    const decales = MOUVEMENTS.map((x) => ({ ...x, montant: x.montant + 1 }))
    expect(premiersMois(decales).map((x) => x.etat)).toEqual(['couvert', 'couvert', 'couvert'])
    faux.leve = true
    expect(premiersMois(decales).map((x) => x.etat)).toEqual(['non_couvert', 'non_couvert', 'non_couvert'])
    expect(sourceDUnCompte(MOUVEMENTS, CONTROLES.map((k) => ({ ...k, coherent: false })), AUJOURD_HUI)).toEqual({ etat: 'sans_releve' })
  })

  it('une somme, un solde ou un montant non lu : levé, l’analyse se tait (relevés ou mouvements) ; baissé, elle se lit comme hier', () => {
    const analyse = (controles: ControleAnalyse[], mouvements: MouvementAnalyse[]) => analyseDeMaBanque({
      mouvements: complete(mouvements), controles: complete(controles), comptes: { etat: 'sans_objet' }, aujourdHui: AUJOURD_HUI,
    })
    const sansSomme = CONTROLES.map((k, i) => (i === 1 ? { ...k, somme_mouvements: undefined } : k))
    const sansSolde = CONTROLES.map((k, i) => (i === 2 ? { ...k, solde_initial: null } : k))
    const sansMontant = MOUVEMENTS.map((x, i) => (i === 0 ? { ...x, montant: Number.NaN } : x))
    expect(analyse(sansSomme, MOUVEMENTS).etat).toBe('un')
    expect(analyse(CONTROLES, sansMontant).etat).toBe('un')
    faux.leve = true
    expect(analyse(sansSomme, MOUVEMENTS)).toEqual({ etat: 'muette', raison: ANALYSE_MUETTE_RELEVES })
    expect(analyse(sansSolde, MOUVEMENTS)).toEqual({ etat: 'muette', raison: ANALYSE_MUETTE_RELEVES })
    expect(analyse(CONTROLES, sansMontant)).toEqual({ etat: 'muette', raison: ANALYSE_MUETTE_MOUVEMENTS })
    expect(analyse(CONTROLES, MOUVEMENTS).etat).toBe('un')
  })

  it('plusieurs comptes : levé, chacun se revérifie sur SES mouvements ; un mouvement retiré du second ne défait pas le premier', () => {
    const compte = (id: string, principal: boolean): CompteDuClient => ({ id, libelle: id, principal, fin_d_identifiant: null, ouvert_le: null, clos_le: null })
    const deux = [
      mvt('a', '2026-01-05', 100, 'k1'), mvt('b', '2026-01-05', -40, 'k2'), mvt('c', '2026-01-20', -60, 'k2'),
      mvt('d', '2026-02-03', 7, 'k1'), mvt('e', '2026-02-03', 9, 'k2'),
    ]
    const controles = [...mensuels('k1', ['2026-01', '2026-02'], deux), ...mensuels('k2', ['2026-01', '2026-02'], deux)]
    const janviers = () => {
      const r = analyseDeMaBanque({
        mouvements: complete(deux.filter((x) => x.id !== 'c')), controles: complete(controles),
        comptes: { etat: 'lus', comptes: [compte('k1', true), compte('k2', false)] }, aujourdHui: AUJOURD_HUI,
      })
      if (r.etat !== 'comptes') throw new Error(r.etat)
      return r.comptes.map((c) => anneeDeMaBanque(lue(c.source), 2026, AUJOURD_HUI).mois[0])
    }
    expect(janviers().map((x) => x.etat)).toEqual(['couvert', 'couvert'])
    faux.leve = true
    expect(janviers()).toEqual([
      { mois: '2026-01', etat: 'couvert', entrees: 10000, sorties: 0, difference: 10000 },
      { mois: '2026-01', etat: 'non_couvert' },
    ])
  })
})

describe('les mois reçus du cabinet (l’alerte du chiffre d’affaires, l’export par période), le drapeau baissé puis levé', () => {
  const sansMontantDeLaLigne = (x: MouvementAnalyse): MouvementCouvert & { compte_bancaire_id?: string | null } =>
    ({ date: x.date, montant: x.montant, compte_bancaire_id: x.compte_bancaire_id })
  const MOIS = ['2026-01', '2026-02', '2026-03']
  const recus = (lignes: readonly (MouvementCouvert & { compte_bancaire_id?: string | null })[], controles: readonly ControleAnalyse[]) => {
    const c = comptesCouverts({ etat: 'sans_objet' }, lignes, controles)
    if (!c.ok) throw new Error(c.motif)
    return MOIS.map(moisRecusDuReleve(c.comptes))
  }

  it('un mouvement retiré après le contrôle : baissé, février reste reçu (hier) ; levé, il ne l’est plus, janvier et mars si', () => {
    expect(recus(SANS_LE_3.map(sansMontantDeLaLigne), CONTROLES)).toEqual([true, true, true])
    faux.leve = true
    expect(recus(SANS_LE_3.map(sansMontantDeLaLigne), CONTROLES)).toEqual([true, false, true])
    expect(recus(MOUVEMENTS.map(sansMontantDeLaLigne), CONTROLES)).toEqual([true, true, true])
  })

  it('une somme, un solde ou un montant non lu : levé, la lecture est ratée (son motif), jamais « non couvert » ; baissé, comme hier', () => {
    const lignes = MOUVEMENTS.map(sansMontantDeLaLigne)
    const sansSomme = CONTROLES.map((k, i) => (i === 1 ? { ...k, somme_mouvements: undefined } : k))
    const sansSolde = CONTROLES.map((k, i) => (i === 0 ? { ...k, solde_final: null } : k))
    const sansMontant = lignes.map((l, i) => (i === 3 ? { date: l.date } : l))
    expect(comptesCouverts({ etat: 'sans_objet' }, lignes, sansSomme).ok).toBe(true)
    expect(comptesCouverts({ etat: 'sans_objet' }, sansMontant, CONTROLES).ok).toBe(true)
    faux.leve = true
    expect(comptesCouverts({ etat: 'sans_objet' }, lignes, sansSomme))
      .toEqual({ ok: false, motif: 'la somme ou les soldes d’un relevé contrôlé n’ont pas été lus' })
    expect(comptesCouverts({ etat: 'sans_objet' }, lignes, sansSolde))
      .toEqual({ ok: false, motif: 'la somme ou les soldes d’un relevé contrôlé n’ont pas été lus' })
    expect(comptesCouverts({ etat: 'sans_objet' }, sansMontant, CONTROLES))
      .toEqual({ ok: false, motif: 'le montant d’un mouvement du relevé n’a pas été lu' })
    expect(comptesCouverts({ etat: 'sans_objet' }, lignes, CONTROLES).ok).toBe(true)
  })

  it('plusieurs comptes : levé, chacun se revérifie sur SES mouvements ; un mouvement retiré du livret ne défait que lui', () => {
    const COURANT: CompteDuReleve = {
      id: 'cb-1', libelle: 'Courant', principal: true, fin_d_identifiant: null, compte: null, compte_propre_depuis: null, ouvert_le: null, clos_le: null,
    }
    const LIVRET: CompteDuReleve = { ...COURANT, id: 'cb-2', libelle: 'Livret', principal: false, compte: '512100' }
    const lignes = [
      { date: '2026-01-05', montant: 100, compte_bancaire_id: 'cb-1' }, { date: '2026-02-05', montant: 200, compte_bancaire_id: 'cb-1' },
      { date: '2026-01-10', montant: 40, compte_bancaire_id: 'cb-2' }, { date: '2026-02-10', montant: -15, compte_bancaire_id: 'cb-2' },
    ]
    const controles = [...mensuels('cb-1', ['2026-01', '2026-02'], lignes), ...mensuels('cb-2', ['2026-01', '2026-02'], lignes)]
    const sansFevrierDuLivret = lignes.filter((x) => !(x.compte_bancaire_id === 'cb-2' && x.date === '2026-02-10'))
    const parCompte = () => {
      const c = comptesCouverts({ etat: 'lus', comptes: [COURANT, LIVRET] }, sansFevrierDuLivret, controles)
      if (!c.ok) throw new Error(c.motif)
      return c.comptes.map((k) => ['2026-01', '2026-02'].map(moisRecusDuReleve([k])))
    }
    expect(parCompte()).toEqual([[true, true], [true, true]])
    faux.leve = true
    // Le courant tient ses deux mois ; le livret perd février — et le mois n'est reçu que si chaque compte qui l'attend le couvre.
    expect(parCompte()).toEqual([[true, true], [true, false]])
  })
})
