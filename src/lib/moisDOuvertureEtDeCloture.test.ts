import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  anneeDeMaBanque, courbesDesAnnees, dernierJourDuMois, libelleDeLaCouverture, sourceDUnCompte, type ControleAnalyse, type EtatDuMois,
  type MouvementAnalyse,
} from './analyseDeMaBanque'
import type { CompteDuClient } from './banqueClientParCompte'
import { moisNonCouverts } from './exportParPeriode'
import { comptesCouverts, jugerLaHausse, moisDeLaPeriode, moisRecusDuReleve } from './hausseDuChiffreDAffaires'
import { attenteDuReleve } from './projectionAttendLeReleve'
import { joursAttendusDuMois } from './releveParCompte'
import { jugerLeRegimeSpecial } from './regimeSpecialBnc'

// LE MOIS OÙ UN COMPTE BANCAIRE S'OUVRE OU SE CLÔT (25/12/2026). Un compte n'ATTEND un mois que sur les jours où il existe : le
// mois de son ouverture se reçoit couvert de `ouvert_le` à sa fin, celui de sa clôture du 1er à `clos_le` — un mouvement daté
// hors de ces bornes les élargit (le compte vivait déjà, ou encore). Avant, la règle partagée (`moisRecusDuReleve`) exigeait le
// mois du 1er au dernier jour : un compte ajouté le 15 juin laissait juin « non reçu » pour toujours, qu'aucun relevé ne peut
// couvrir du 1er au 14. Chaque lecteur en service s'y jouait faux : l'alerte du chiffre d'affaires muette sur tout trimestre qui
// contient juin, l'export par période qui dit juin non couvert, le seuil du micro-BNC muet sur l'année, et demain la projection
// (drapeau baissé) muette de juillet à décembre. « Mon année » (sa propre règle, la même source des bornes) le disait « non
// couvert » et invitait le client à envoyer un relevé qui ne peut exister. Le drapeau `COUVERTURE_RELUE_PREVUE` dans ses deux
// états (levé : la production depuis le 18/12/2026). Données FICTIVES.
const faux = vi.hoisted(() => ({ leve: false }))
vi.mock('./couvertureRelue', async (original) => ({
  ...await original<typeof import('./couvertureRelue')>(),
  get COUVERTURE_RELUE_PREVUE() { return faux.leve },
}))
afterEach(() => { faux.leve = false })

type Convention = 'matin' | 'veille_au_soir'
type Periode = readonly [string, string]

/** Des relevés FIDÈLES d'un compte, chaînés : chacun porte la somme des mouvements de son compte que sa convention compte. */
function releves(compte: string, periodes: readonly Periode[], mouvements: readonly MouvementAnalyse[], convention: Convention = 'matin'): ControleAnalyse[] {
  let solde = 100_000
  return periodes.map(([debut, fin], i) => {
    const somme = mouvements
      .filter((m) => m.compte_bancaire_id === compte && (convention === 'matin' ? m.date >= debut : m.date > debut) && m.date <= fin)
      .reduce((s, m) => s + Math.round(m.montant * 100), 0)
    const k: ControleAnalyse = {
      id: `${compte}-${i}`, coherent: true, periode_debut: debut, periode_fin: fin, solde_initial: solde / 100,
      solde_final: (solde + somme) / 100, somme_mouvements: somme / 100, convention_du_solde: convention, compte_bancaire_id: compte,
    }
    solde += somme
    return k
  })
}
const mensuelles = (premier: string, dernier: string): Periode[] =>
  moisDeLaPeriode(`${premier}-01`, `${dernier}-01`).map((m) => [`${m}-01`, dernierJourDuMois(m)] as const)
const mvt = (compte: string, date: string, montant = 100): MouvementAnalyse => ({ id: `${compte}-${date}-${montant}`, date, montant, compte_bancaire_id: compte })

const COMPTE = { libelle: 'Compte', fin_d_identifiant: null }
const PRINCIPAL: CompteDuClient = { ...COMPTE, id: 'cb-1', principal: true, ouvert_le: null, clos_le: null }
const MOUVEMENTS_DU_PRINCIPAL = moisDeLaPeriode('2025-01-01', '2026-12-01').map((m) => mvt('cb-1', `${m}-10`))

/** Le dossier : le principal couvert mois par mois de 2025 à 2026, et un second compte tel que décrit. */
function dossier(second: {
  ouvert_le: string | null; clos_le?: string | null; periodes: readonly Periode[]; mouvements: readonly MouvementAnalyse[]
  convention?: Convention; principalSansJuin?: boolean
}) {
  const compte: CompteDuClient = { ...COMPTE, id: 'cb-2', libelle: 'Second', principal: false, ouvert_le: second.ouvert_le, clos_le: second.clos_le ?? null }
  const periodesDuPrincipal = mensuelles('2025-01', '2026-12').filter(([d]) => !(second.principalSansJuin && d === '2026-06-01'))
  const lignes = [...MOUVEMENTS_DU_PRINCIPAL, ...second.mouvements]
  const controles = [...releves('cb-1', periodesDuPrincipal, lignes), ...releves('cb-2', second.periodes, lignes, second.convention)]
  const c = comptesCouverts({ etat: 'lus', comptes: [PRINCIPAL, compte] }, lignes, controles)
  if (!c.ok) throw new Error(c.motif)
  return { recu: moisRecusDuReleve(c.comptes), compte, lignes, controles }
}

// Un compte ouvert le 15 juin 2026 : son premier relevé commence ce jour (le relevé contrôlé que la préparée 69 lit pour le solde
// d'ouverture), puis un relevé par mois.
const OUVERT_LE_15 = {
  ouvert_le: '2026-06-15', periodes: [['2026-06-15', '2026-06-30'] as const, ...mensuelles('2026-07', '2026-12')],
  mouvements: [mvt('cb-2', '2026-06-15', 500), mvt('cb-2', '2026-06-20', 40), mvt('cb-2', '2026-07-08', 30)],
}

describe.each([false, true])('la règle partagée des mois reçus (COUVERTURE_RELUE_PREVUE %s)', (leve) => {
  const avec = <T,>(f: () => T): T => { faux.leve = leve; return f() }

  it('un compte ouvert en cours de mois : le mois se reçoit couvert de son ouverture à sa fin', () => avec(() => {
    expect(dossier(OUVERT_LE_15).recu('2026-06')).toBe(true)
    // Ouvert le 1er : comme hier.
    expect(dossier({ ouvert_le: '2026-06-01', periodes: mensuelles('2026-06', '2026-12'), mouvements: [mvt('cb-2', '2026-06-03')] }).recu('2026-06')).toBe(true)
    // Un mouvement d'un mois d'avant l'ouverture saisie : le compte vivait déjà, juin s'attend du 1er.
    const avantMai = { ouvert_le: '2026-06-15', periodes: mensuelles('2026-06', '2026-12'), mouvements: [mvt('cb-2', '2026-05-20'), mvt('cb-2', '2026-06-20')] }
    expect(dossier(avantMai).recu('2026-06')).toBe(true)
    expect(dossier({ ...avantMai, periodes: [['2026-06-15', '2026-06-30'], ...mensuelles('2026-07', '2026-12')] }).recu('2026-06')).toBe(false)
    // Ouvert le dernier jour, son relevé de ce seul jour.
    expect(dossier({ ouvert_le: '2026-06-30', periodes: [['2026-06-30', '2026-06-30'], ...mensuelles('2026-07', '2026-12')], mouvements: [mvt('cb-2', '2026-06-30')] }).recu('2026-06')).toBe(true)
  }))

  it('un compte clos en cours de mois, ou ouvert et clos le même mois : couvert jusqu’à sa clôture', () => avec(() => {
    const clos = dossier({ ouvert_le: '2025-01-01', clos_le: '2026-06-15', periodes: [...mensuelles('2025-01', '2026-05'), ['2026-06-01', '2026-06-15']], mouvements: [mvt('cb-2', '2026-06-05')] })
    expect(['2026-05', '2026-06', '2026-07'].map(clos.recu)).toEqual([true, true, true])
    const bref = dossier({ ouvert_le: '2026-06-10', clos_le: '2026-06-20', periodes: [['2026-06-10', '2026-06-20']], mouvements: [mvt('cb-2', '2026-06-10'), mvt('cb-2', '2026-06-20', -100)] })
    expect(bref.recu('2026-06')).toBe(true)
  }))

  it('un mois réellement troué ne devient jamais reçu', () => avec(() => {
    const juin = (o: Parameters<typeof dossier>[0]) => dossier(o).recu('2026-06')
    const suite = mensuelles('2026-07', '2026-12')
    // Le relevé commence le lendemain de l'ouverture, ou s'arrête la veille de la fin du mois.
    expect(juin({ ...OUVERT_LE_15, periodes: [['2026-06-16', '2026-06-30'], ...suite] })).toBe(false)
    expect(juin({ ...OUVERT_LE_15, periodes: [['2026-06-15', '2026-06-29'], ...suite] })).toBe(false)
    // Un mouvement daté avant l'ouverture saisie : le compte vivait déjà, le relevé doit commencer avant lui.
    expect(juin({ ...OUVERT_LE_15, mouvements: [...OUVERT_LE_15.mouvements, mvt('cb-2', '2026-06-12')] })).toBe(false)
    // Un mouvement daté après la clôture saisie : le relevé doit aller jusqu'à lui.
    expect(juin({ ouvert_le: '2025-01-01', clos_le: '2026-06-15', periodes: [...mensuelles('2025-01', '2026-05'), ['2026-06-01', '2026-06-15']], mouvements: [mvt('cb-2', '2026-06-18')] })).toBe(false)
    expect(juin({ ouvert_le: '2025-01-01', clos_le: '2026-06-15', periodes: [...mensuelles('2025-01', '2026-05'), ['2026-06-01', '2026-06-10']], mouvements: [] })).toBe(false)
    // Le principal sans son relevé de juin : le compte ajouté ne suffit pas.
    expect(juin({ ...OUVERT_LE_15, principalSansJuin: true })).toBe(false)
    // Un compte qui ne dit pas son ouverture : son premier mouvement ne la prouve pas, juin attend du 1er (comme hier).
    expect(juin({ ...OUVERT_LE_15, ouvert_le: null })).toBe(false)
  }))

  it('le principal, sans ouverture saisie (né avec le dossier), attend chaque mois du 1er : un premier relevé du 15 ne reçoit pas son mois', () => avec(() => {
    const lignes = [mvt('cb-1', '2026-06-20'), mvt('cb-1', '2026-07-10')]
    const controles = releves('cb-1', [['2026-06-15', '2026-06-30'], ...mensuelles('2026-07', '2026-07')], lignes)
    const c = comptesCouverts({ etat: 'lus', comptes: [PRINCIPAL] }, lignes, controles)
    if (!c.ok) throw new Error(c.motif)
    expect(['2026-06', '2026-07'].map(moisRecusDuReleve(c.comptes))).toEqual([false, true])
  }))
})

describe('levé : un premier relevé lu la veille au soir ne couvre pas le jour de l’ouverture (comme hier)', () => {
  it('juin n’est pas reçu', () => {
    faux.leve = true
    expect(dossier({ ...OUVERT_LE_15, convention: 'veille_au_soir' }).recu('2026-06')).toBe(false)
  })
})

describe('chaque lecteur en service, sur le compte ouvert le 15 juin (le drapeau levé, la production)', () => {
  it('l’alerte du chiffre d’affaires juge le 2e trimestre', () => {
    faux.leve = true
    const d = dossier(OUVERT_LE_15)
    const c = comptesCouverts({ etat: 'lus', comptes: [PRINCIPAL, d.compte] }, d.lignes, d.controles)
    if (!c.ok) throw new Error(c.motif)
    const h = jugerLaHausse({
      seuils: { hausse: 20, baisse: 20 }, aujourdHui: '2026-07-10', releve: [], comptes: c.comptes, vues: [],
      chiffreDAffaires: () => 1_000_000,
    })
    expect(h.etat).toBe('jugee')
  })

  it('l’export par période ne dit plus juin non couvert', () => {
    faux.leve = true
    expect(moisNonCouverts({ du: '2026-06-01', au: '2026-06-30' }, dossier(OUVERT_LE_15).recu)).toEqual([])
  })

  it('le seuil du micro-BNC juge 2027 sur 2026 et 2025', () => {
    faux.leve = true
    const r = jugerLeRegimeSpecial({
      annee: 2027, mode: 'tresorerie', chiffreDAffaires: () => 1_000_000, retranchements: () => 0,
      moisRecu: dossier(OUVERT_LE_15).recu, releve: [], debutActivite: { etat: 'lu', date: null },
    })
    expect(r.etat).toBe('juge')
  })

  it('la projection (drapeau baissé) n’attend plus juin en août', () => {
    faux.leve = true
    expect(attenteDuReleve('2026-08-10', 'tresorerie', dossier(OUVERT_LE_15).recu, '2025-01-01')).toEqual({ etat: 'libre' })
  })
})

describe('« Mon année » du compte ouvert le 15 juin', () => {
  const juinDe = (o: typeof OUVERT_LE_15 & { clos_le?: string | null }): EtatDuMois => {
    faux.leve = true
    const d = dossier(o)
    const source = sourceDUnCompte(d.lignes.filter((l) => l.compte_bancaire_id === 'cb-2'), d.controles.filter((k) => k.compte_bancaire_id === 'cb-2'),
      '2026-12-20', d.compte)
    if (source.etat !== 'lue') throw new Error(source.etat)
    return anneeDeMaBanque(source, 2026, '2026-12-20').mois[5]
  }

  it('juin se compte depuis l’ouverture, en partie (un point creux), jamais « non couvert »', () => {
    const juin = juinDe(OUVERT_LE_15)
    expect(juin).toEqual({ mois: '2026-06', etat: 'en_partie', depuis: '2026-06-15', jusquAu: '2026-06-30', entrees: 54_000, sorties: 0, difference: 54_000 })
    expect(libelleDeLaCouverture(juin)).toBe('depuis le 15/06/2026')
  })

  it('un mois troué reste « non couvert »', () => {
    expect(juinDe({ ...OUVERT_LE_15, periodes: [['2026-06-16', '2026-06-30'], ...mensuelles('2026-07', '2026-12')] }).etat).toBe('non_couvert')
    expect(juinDe({ ...OUVERT_LE_15, mouvements: [...OUVERT_LE_15.mouvements, mvt('cb-2', '2026-06-12')] }).etat).toBe('non_couvert')
    // Couvert de l'ouverture au 25 seulement : en partie, du 15 au 25.
    const coupe = juinDe({ ...OUVERT_LE_15, periodes: [['2026-06-15', '2026-06-25']] })
    expect(coupe).toMatchObject({ etat: 'en_partie', depuis: '2026-06-15', jusquAu: '2026-06-25' })
    expect(libelleDeLaCouverture(coupe)).toBe('du 15/06/2026 au 25/06/2026')
  })

  it('le mois de la clôture reste ce qu’il était : en partie jusqu’à elle', () => {
    faux.leve = true
    const d = dossier({ ouvert_le: '2025-01-01', clos_le: '2026-06-15', periodes: [...mensuelles('2025-01', '2026-05'), ['2026-06-01', '2026-06-15']], mouvements: [mvt('cb-2', '2026-06-05')] })
    const source = sourceDUnCompte(d.lignes.filter((l) => l.compte_bancaire_id === 'cb-2'), d.controles.filter((k) => k.compte_bancaire_id === 'cb-2'), '2026-12-20', d.compte)
    if (source.etat !== 'lue') throw new Error(source.etat)
    const juin = anneeDeMaBanque(source, 2026, '2026-12-20').mois[5]
    expect(juin).toMatchObject({ etat: 'en_partie', jusquAu: '2026-06-15' })
    expect(libelleDeLaCouverture(juin)).toBe('jusqu’au 15/06/2026')
    // La courbe : un point creux, non relié.
    const courbe = courbesDesAnnees(source, [2026], 'entrees', '2026-12-20')[0]
    expect(courbe.points[5]).toMatchObject({ etat: 'en_partie' })
  })
})

// Les bornes elles-mêmes (relecture adverse du 25/12/2026). En base, un mouvement hors de [`ouvert_le`, `clos_le`] est refusé
// (`comptes_bancaires`, 23514, à l'insertion d'un mouvement comme au changement des dates) : l'élargissement ne joue que sur une
// lecture qui le contredirait. Un mouvement d'un AUTRE mois ramène la borne au mois, jamais au-delà.
describe('joursAttendusDuMois', () => {
  const compte = (ouvert_le: string | null, clos_le: string | null) => ({ ouvert_le, clos_le })
  it('le mois entier, sans date du compte dans le mois', () => {
    expect(joursAttendusDuMois({ compte: null, lignes: [] }, '2024-02')).toEqual({ du: '2024-02-01', au: '2024-02-29' })
    expect(joursAttendusDuMois({ compte: compte('2026-05-15', '2026-07-15'), lignes: [] }, '2026-06')).toEqual({ du: '2026-06-01', au: '2026-06-30' })
  })
  it('de l’ouverture, jusqu’à la clôture, élargies par un mouvement et bornées au mois', () => {
    expect(joursAttendusDuMois({ compte: compte('2026-06-15', '2026-06-20'), lignes: [] }, '2026-06')).toEqual({ du: '2026-06-15', au: '2026-06-20' })
    expect(joursAttendusDuMois({ compte: compte('2026-06-15', '2026-06-20'), lignes: [{ date: '2026-06-12' }, { date: '2026-06-24' }] }, '2026-06'))
      .toEqual({ du: '2026-06-12', au: '2026-06-24' })
    expect(joursAttendusDuMois({ compte: compte('2026-06-15', '2026-06-20'), lignes: [{ date: '2026-05-30' }, { date: '2026-07-03' }] }, '2026-06'))
      .toEqual({ du: '2026-06-01', au: '2026-06-30' })
  })
})
