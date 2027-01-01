import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lireLesControlesDuClient } from './banqueClientLecture'
import { lireLesMoisRecusDuReleve } from './exportParPeriodeLecture'
import { moisRecusDuReleve } from './hausseDuChiffreDAffaires'
import { lireLaCouvertureDuReleve } from './hausseDuChiffreDAffairesLecture'
import type { LigneBancaire } from './types'

// CE QUE LES LECTURES DE LA COUVERTURE DU RELEVÉ DEMANDENT À LA BASE (REL-BQ1 (A), relecture adverse du 17/12/2026 : les
// colonnes demandées n'étaient gardées par aucun test). Le faux client APPLIQUE les filtres (src/test/filtresPostgrest.ts) et
// ne rend QUE les colonnes demandées, comme PostgREST : une colonne oubliée dans un `select` arrive absente, et la relecture le
// dit — une lecture ratée, jamais « non couvert ». Le drapeau `COUVERTURE_RELUE_PREVUE` dans ses deux états, par un accesseur :
// baissé, chaque lecture demande à l'octet ses colonnes d'hier ; levé, aussi les montants, les soldes et la somme. Données FICTIVES.
const faux = vi.hoisted(() => ({
  leve: false,
  tables: {} as Record<string, Record<string, unknown>[]>,
  demandes: [] as string[],
}))

vi.mock('./couvertureRelue', async (original) => ({
  ...await original<typeof import('./couvertureRelue')>(),
  get COUVERTURE_RELUE_PREVUE() { return faux.leve },
}))

vi.mock('./supabase', async () => {
  const { filtrer, predicatEq } = await import('../test/filtresPostgrest')
  return {
    supabase: {
      from: (table: string) => {
        const predicats: ((l: Record<string, unknown>) => boolean)[] = []
        let colonnes: string[] | null = null
        const q: Record<string, unknown> = {
          select: (liste: string) => {
            colonnes = liste === '*' ? null : liste.split(',').map((x) => x.trim())
            faux.demandes.push(`${table} : ${liste}`)
            return q
          },
          eq: (c: string, v: unknown) => { predicats.push(predicatEq(c, v)); return q },
          order: () => q,
          range: (debut: number, fin: number) => {
            const toutes = filtrer(faux.tables[table] ?? [], predicats)
              .map((l) => (colonnes ? Object.fromEntries(colonnes.map((k) => [k, l[k]])) : l))
            return Promise.resolve({ data: toutes.slice(debut, fin + 1), error: null, count: toutes.length })
          },
        }
        return q
      },
    },
  }
})

const D = 'd1'
const ligne = (o: Partial<LigneBancaire>): LigneBancaire => ({
  id: 'l', dossier_id: D, compte_bancaire_id: 'cb-1', date: '2026-01-05', libelle: 'VIR', montant: 100, statut: 'rapprochee',
  piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false,
  emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null,
  source_fichier: null, libelle_brut: null, created_at: '2026-01-05T09:00:00Z', encaissements_de_factures: false, ...o,
})
// Janvier, février et mars 2026 sur un compte, un relevé contrôlé par mois, chaînés au matin, fidèles.
const LIGNES: LigneBancaire[] = [
  ligne({ id: 'l1', date: '2026-01-05', montant: 100 }), ligne({ id: 'l2', date: '2026-02-05', montant: 200 }),
  ligne({ id: 'l3', date: '2026-02-20', montant: -50 }), ligne({ id: 'l4', date: '2026-03-05', montant: 300 }),
]
const controle = (id: string, debut: string, fin: string, soldeInitial: number, somme: number) => ({
  id, dossier_id: D, compte_bancaire_id: 'cb-1', coherent: true, periode_debut: debut, periode_fin: fin,
  solde_initial: soldeInitial, solde_final: soldeInitial + somme, somme_mouvements: somme, created_at: `${fin}T20:00:00Z`,
})
const CONTROLES = [
  controle('k1', '2026-01-01', '2026-01-31', 1000, 100), controle('k2', '2026-02-01', '2026-02-28', 1100, 150),
  controle('k3', '2026-03-01', '2026-03-31', 1250, 300),
]
const COMPTE = {
  id: 'cb-1', dossier_id: D, libelle: 'Courant', principal: true, fin_d_identifiant: null, compte: null, compte_propre_depuis: null,
  ouvert_le: null, clos_le: null,
}
const SANS_L3 = LIGNES.filter((l) => l.id !== 'l3')
/** Les lignes telles que la table les tient, pour le faux client. */
const nues = (lignes: readonly object[]): Record<string, unknown>[] => lignes.map((l) => ({ ...l }))

// Les colonnes d'hier, à l'octet (origin/main du 17/12/2026).
const HIER = {
  comptes: 'comptes_bancaires : id, libelle, principal, fin_d_identifiant, compte, compte_propre_depuis, ouvert_le, clos_le',
  lignes: 'lignes_bancaires : id, date, compte_bancaire_id',
  controles: 'controles_releves_bancaires : id, coherent, periode_debut, periode_fin, compte_bancaire_id',
}
const LEVE = {
  lignes: 'lignes_bancaires : id, date, montant, compte_bancaire_id',
  controles: 'controles_releves_bancaires : id, coherent, periode_debut, periode_fin, solde_initial, solde_final, somme_mouvements, convention_du_solde, compte_bancaire_id',
}

beforeEach(() => {
  faux.tables = { comptes_bancaires: nues([COMPTE]), lignes_bancaires: nues(LIGNES), controles_releves_bancaires: nues(CONTROLES) }
  faux.demandes = []
})
afterEach(() => { faux.leve = false })

const MOIS = ['2026-01', '2026-02', '2026-03']

describe('les mois reçus de l’export par période (lib/exportParPeriodeLecture.ts)', () => {
  const recus = async () => {
    const r = await lireLesMoisRecusDuReleve(D, 'cabinet')
    return r.ok ? MOIS.map(r.recu) : r.motif
  }

  it('au client « Banque » (« Ma simulation ») : les comptes par les colonnes que « Ma banque » montre, jamais leur compte du plan', async () => {
    const r = await lireLesMoisRecusDuReleve(D, 'client')
    expect(r.ok ? MOIS.map(r.recu) : r.motif).toEqual([true, true, true])
    expect([...faux.demandes].sort()).toEqual(['comptes_bancaires : id, libelle, principal, fin_d_identifiant, ouvert_le, clos_le', HIER.controles, HIER.lignes])
  })

  it('le premier jour qu’un relevé contrôlé cohérent couvre, tous comptes ; nul sans aucun (SIM-COUV-Q1, la précision du 24/12/2026)', async () => {
    const r = await lireLesMoisRecusDuReleve(D, 'cabinet')
    expect(r.ok ? r.premierJourControle : r.motif).toBe([...CONTROLES].map((c) => c.periode_debut).sort()[0])
    faux.tables.controles_releves_bancaires = nues(CONTROLES.map((c) => ({ ...c, coherent: false })))
    const sans = await lireLesMoisRecusDuReleve(D, 'cabinet')
    expect(sans.ok ? sans.premierJourControle : sans.motif).toBeNull()
  })

  it('les comptes un par un (SIM-COUV-Q2) : un compte, sans nom ; deux, chacun son libellé et SON premier jour contrôlé, des mêmes lectures', async () => {
    const un = await lireLesMoisRecusDuReleve(D, 'cabinet')
    expect(un.ok ? un.parCompte.map((c) => [c.nom, c.premierJourControle]) : un.motif).toEqual([[null, '2026-01-01']])
    const avant = faux.demandes.length
    faux.tables.comptes_bancaires = nues([COMPTE, { ...COMPTE, id: 'cb-2', libelle: 'Livret', principal: false }])
    faux.tables.lignes_bancaires = nues([...LIGNES, ligne({ id: 'l9', compte_bancaire_id: 'cb-2', date: '2026-02-10', montant: 5 })])
    for (const lecteur of ['cabinet', 'client'] as const) {
      const deux = await lireLesMoisRecusDuReleve(D, lecteur)
      expect(deux.ok ? deux.parCompte.map((c) => [c.nom, c.premierJourControle, c.attendu('2026-03'), c.recu('2026-03')]) : deux.motif)
        .toEqual([['Courant', '2026-01-01', true, true], ['Livret', null, true, false]])
    }
    // Rien de plus demandé à la base : trois lectures par appel, comme hier.
    expect(faux.demandes.length - avant).toBe(6)
  })

  it('baissé : les colonnes d’hier, à l’octet ; un mouvement retiré après le contrôle laisse son mois reçu, comme hier', async () => {
    faux.tables.lignes_bancaires = nues(SANS_L3)
    expect(await recus()).toEqual([true, true, true])
    expect([...faux.demandes].sort()).toEqual([HIER.comptes, HIER.controles, HIER.lignes])
  })

  it('levé : les montants, les soldes et la somme sont demandés ; le mois d’un mouvement retiré n’est plus reçu', async () => {
    faux.leve = true
    expect(await recus()).toEqual([true, true, true])
    expect([...faux.demandes].sort()).toEqual([HIER.comptes, LEVE.controles, LEVE.lignes])
    faux.tables.lignes_bancaires = nues(SANS_L3)
    expect(await recus()).toEqual([true, false, true])
  })

  it('levé : la convention gardée avec le contrôle est demandée, et passe avant le chaînage (REL-BQ1-Q2, préparée n° 55)', async () => {
    faux.leve = true
    // Un crédit de 10 € le 1er février, que le relevé de février porte (somme 160) : chaîné au matin, il tient.
    const avecLe1er = [...LIGNES, ligne({ id: 'l5', date: '2026-02-01', montant: 10 })]
    const fevrier = (convention: string | null) => nues(CONTROLES.map((k) => (k.id === 'k2'
      ? { ...k, solde_final: 1260, somme_mouvements: 160, convention_du_solde: convention } : k.id === 'k3' ? { ...k, solde_initial: 1260, solde_final: 1560 } : k)))
    faux.tables.lignes_bancaires = nues(avecLe1er)
    faux.tables.controles_releves_bancaires = fevrier(null)
    expect(await recus()).toEqual([true, true, true])
    // Gardée « la veille au soir », le 1er février n'est plus du relevé : sa somme ne tombe plus juste, février n'est plus reçu.
    faux.tables.controles_releves_bancaires = fevrier('veille_au_soir')
    expect(await recus()).toEqual([true, false, true])
    faux.tables.controles_releves_bancaires = fevrier('matin')
    expect(await recus()).toEqual([true, true, true])
  })

  it('levé : une somme ou un montant que la base ne rend pas est une lecture ratée, jamais « non couvert »', async () => {
    faux.leve = true
    faux.tables.controles_releves_bancaires = nues(CONTROLES.map((k) => (k.id === 'k2' ? { ...k, somme_mouvements: null } : k)))
    expect(await recus()).toBe('la somme ou les soldes d’un relevé contrôlé n’ont pas été lus')
    faux.tables.controles_releves_bancaires = nues(CONTROLES)
    faux.tables.lignes_bancaires = nues(LIGNES.map((l) => (l.id === 'l4' ? { ...l, montant: null } : l)))
    expect(await recus()).toBe('le montant d’un mouvement du relevé n’a pas été lu')
  })
})

describe('les mois reçus de l’alerte du chiffre d’affaires (lib/hausseDuChiffreDAffairesLecture.ts)', () => {
  const recus = async (lignes: readonly LigneBancaire[]) => {
    const r = await lireLaCouvertureDuReleve(D, lignes)
    return r.ok ? MOIS.map(moisRecusDuReleve(r.comptes)) : r.motif
  }

  it('baissé : les colonnes d’hier, à l’octet ; un mouvement retiré laisse son mois reçu, comme hier', async () => {
    expect(await recus(SANS_L3)).toEqual([true, true, true])
    expect([...faux.demandes].sort()).toEqual([HIER.comptes, HIER.controles])
  })

  it('levé : les soldes et la somme demandés ; le mois d’un mouvement retiré n’est plus reçu ; une somme non rendue, une lecture ratée', async () => {
    faux.leve = true
    expect(await recus(LIGNES)).toEqual([true, true, true])
    expect([...faux.demandes].sort()).toEqual([HIER.comptes, LEVE.controles])
    expect(await recus(SANS_L3)).toEqual([true, false, true])
    faux.tables.controles_releves_bancaires = nues(CONTROLES.map((k) => (k.id === 'k1' ? { ...k, solde_initial: null } : k)))
    expect(await recus(LIGNES)).toBe('la somme ou les soldes d’un relevé contrôlé n’ont pas été lus')
  })
})

describe('les contrôles que « Ma banque » du client lit (lib/banqueClientLecture.ts)', () => {
  const HIER_CLIENT = 'controles_releves_bancaires : id, solde_final, coherent, periode_debut, periode_fin, created_at'
  const LEVE_CLIENT = 'controles_releves_bancaires : id, solde_final, coherent, periode_debut, periode_fin, solde_initial, somme_mouvements, convention_du_solde, created_at'

  it('baissé : les colonnes d’hier, avec ou sans le compte, et les lignes rendues sans solde d’ouverture ni somme', async () => {
    const sans = await lireLesControlesDuClient(D, false)
    const avec = await lireLesControlesDuClient(D, true)
    expect(faux.demandes).toEqual([HIER_CLIENT, `${HIER_CLIENT}, compte_bancaire_id`])
    expect(sans.complete && avec.complete).toBe(true)
    expect(Object.keys(sans.lignes[0]).sort()).toEqual(['coherent', 'created_at', 'id', 'periode_debut', 'periode_fin', 'solde_final'])
  })

  it('levé : le solde d’ouverture et la somme aussi, avec ou sans le compte', async () => {
    faux.leve = true
    const avec = await lireLesControlesDuClient(D, true)
    await lireLesControlesDuClient(D, false)
    expect(faux.demandes).toEqual([`${LEVE_CLIENT}, compte_bancaire_id`, LEVE_CLIENT])
    expect(avec.lignes.map((k) => [k.id, k.solde_initial, k.somme_mouvements])).toEqual([['k1', 1000, 100], ['k2', 1100, 150], ['k3', 1250, 300]])
  })
})

// Filet du 01/01/2027 (filet-projection#1) : la base rend les contrôles par `id`, un UUID, sans rapport avec la chronologie (le
// faux client n'ordonne rien : l'ordre de la table est celui de la réponse). Le premier jour contrôlé, du dossier comme de chaque
// compte, est le plus ancien des débuts, jamais celui du premier contrôle rendu.
describe('Filet du 01/01/2027 — le premier jour contrôlé, des contrôles rendus à rebours', () => {
  it('du dossier et du compte : le 1er janvier, les contrôles arrivés mars, février, janvier', async () => {
    faux.tables.controles_releves_bancaires = nues([...CONTROLES].reverse())
    const r = await lireLesMoisRecusDuReleve(D, 'cabinet')
    expect(r.ok ? [r.premierJourControle, r.parCompte.map((c) => c.premierJourControle)] : r.motif).toEqual(['2026-01-01', ['2026-01-01']])
  })
})
