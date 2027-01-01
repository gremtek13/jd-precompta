import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import BalanceCard from './BalanceCard'
import { AvecExercicesValides } from '../../test/exercicesValides'
import { PLAN_LU_PAR_DEFAUT } from '../../test/modeles'
import { type LectureDuPlan } from '../../lib/planComptable'
import { ROLES_DE_LA_BASE } from '../../test/rolesDeLaBase'

// LA REPRISE PROPOSE LE PLAN (ligne 43, étape PC6), À L'ÉCRAN : le câblage de la carte de la balance en deux temps, sous
// ses deux états du drapeau (`PLAN_DEPUIS_LA_BALANCE_PREVU`, joué par un accesseur). Le calcul est gardé à part
// (planDepuisLaBalance.test.ts, planDepuisLaBalanceVue.test.ts) ; ici, ce qu'aucun calcul pur ne voit : la lecture des
// catégories qui retient tout geste, le choix entre plusieurs comptes, l'écarté dit avant le clic, le réglage sous verrou
// PUIS la relecture du plan, et les à-nouveaux rangés sur le plan relu — la carte d'hier, drapeau baissé. Et le rôle que la
// base porte hors de la lecture du plan (le personnel des notes de frais, B7), lu par la carte à son ouverture : un compte
// de la balance égal au sien s'ouvre sous son numéro, et le réglage qui le remettrait au catalogue se refuse.

const drapeau = vi.hoisted(() => ({ leve: true }))
vi.mock('../../lib/planDepuisLaBalance', async (original) => {
  const vrai = await original<typeof import('../../lib/planDepuisLaBalance')>()
  return { ...vrai, get PLAN_DEPUIS_LA_BALANCE_PREVU() { return drapeau.leve } }
})

const faux = vi.hoisted(() => ({
  categories: [] as Record<string, unknown>[],
  // Un `count` qui ment : la lecture des catégories revient en partie.
  categoriesEnPartie: false,
  lecturesCategories: 0,
  // Le plan que la base tient : le réglage le remplace, la relecture le rend.
  planEnBase: [] as { role: string; compte: string; libelle: string | null; prefixe_auxiliaire: string | null }[],
  // Le personnel des notes de frais tel que `plan_du_dossier` le rend (hors de la lecture du plan), et son origine.
  personnel: { compte: '421000', origine: 'application' } as { compte: string; origine: string },
  refusLecturePlan: null as string | null,
  appels: [] as { nom: string; args: Record<string, unknown> }[],
  refusReglage: null as string | null,
  // La base règle le plan, mais la réponse se perd en route (connexion coupée).
  coupureApresReglage: false,
  retenueReglage: null as Promise<void> | null,
  retenueRelecture: null as Promise<void> | null,
  // La création des catégories du troisième temps : la base écrit, et la réponse se perd (connexion coupée) quand ce levier est levé.
  coupureApresCreation: false,
  creations: [] as Record<string, unknown>[][],
  // L'ouverture déjà enregistrée du dossier (sql-plan#1) : vide d'ordinaire.
  aNouveaux: [] as Record<string, unknown>[],
  // La lecture de l'ouverture retenue (jourd-1#1) : tant qu'elle ne revient pas, les à-nouveaux sont « en lecture ».
  retenueANouveaux: null as Promise<void> | null,
}))

// La caisse du dossier (sql-6#1), rendue telle que le test la pose : absente d'ordinaire — la carte n'a rien à juger.
const caisseDuFaux = vi.hoisted(() => ({ lecture: null as import('../../lib/caisseDuDossierLecture').LectureDeLaCaisseDuDossier | null, lectures: 0 }))
vi.mock('../../lib/caisseDuDossierLecture', () => ({
  lireLaCaisseDuDossier: (dossierId: string) => {
    caisseDuFaux.lectures++
    return Promise.resolve(caisseDuFaux.lecture ?? { dossierId, etat: 'absente' })
  },
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const chaine: Record<string, unknown> = {}
      let debut = 0
      let fin = Number.MAX_SAFE_INTEGER
      let insertion: Record<string, unknown>[] | null = null
      Object.assign(chaine, {
        insert: (lignes: Record<string, unknown>[]) => { insertion = lignes; return chaine },
        select: () => chaine,
        order: () => chaine,
        eq: () => chaine,
        or: () => chaine,
        range: (d: number, f: number) => { debut = d; fin = f; return chaine },
        then: (suite: (r: unknown) => unknown) => {
          if (table === 'categories' && insertion !== null) {
            faux.creations.push(insertion)
            const creees = insertion.map((l, i) => ({ id: `n${faux.categories.length + i}`, ...l }))
            faux.categories = [...faux.categories, ...creees]
            if (faux.coupureApresCreation) return Promise.resolve({ data: null, error: { message: 'TypeError: Load failed' }, count: null }).then(suite)
            return Promise.resolve({ data: creees.map((c) => ({ id: c.id })), error: null, count: creees.length }).then(suite)
          }
          if (table === 'categories') {
            faux.lecturesCategories++
            const lignes = faux.categories.slice(debut, fin + 1)
            return Promise.resolve({ data: lignes, error: null, count: faux.categories.length + (faux.categoriesEnPartie ? 3 : 0) }).then(suite)
          }
          if (table === 'a_nouveaux') {
            return Promise.resolve(faux.retenueANouveaux)
              .then(() => ({ data: faux.aNouveaux.slice(debut, fin + 1), error: null, count: faux.aNouveaux.length })).then(suite)
          }
          return Promise.resolve({ data: [], error: null, count: 0 }).then(suite)
        },
      })
      return chaine
    },
    rpc: async (nom: string, args: Record<string, unknown>) => {
      faux.appels.push({ nom, args })
      if (nom === 'regler_plan_du_dossier') {
        if (faux.retenueReglage) await faux.retenueReglage
        if (faux.refusReglage) return { data: null, error: { message: faux.refusReglage } }
        faux.planEnBase = (args.p_comptes as typeof faux.planEnBase).map((l) => ({ ...l }))
        if (faux.coupureApresReglage) return { data: null, error: { message: 'TypeError: Failed to fetch' } }
        return { data: null, error: null }
      }
      if (nom === 'plan_du_dossier') {
        if (faux.retenueRelecture) await faux.retenueRelecture
        if (faux.refusLecturePlan) return { data: null, error: { message: faux.refusLecturePlan } }
        return {
          data: [
            ...ROLES_DE_LA_BASE.map((r) => {
              const regle = faux.planEnBase.find((l) => l.role === r.role)
              return {
                role: r.role,
                compte: regle?.compte ?? r.compteDefaut,
                libelle: regle?.libelle ?? r.libelleDefaut,
                prefixe_auxiliaire: regle?.prefixe_auxiliaire ?? r.prefixeAuxiliaireDefaut,
                origine: regle ? 'dossier' : 'application',
              }
            }),
            { role: 'personnel', compte: faux.personnel.compte, libelle: 'Personnel — rémunérations dues', prefixe_auxiliaire: null, origine: faux.personnel.origine },
          ],
          error: null,
        }
      }
      return { data: 1, error: null }
    },
  },
}))

vi.mock('../../lib/extraction', () => ({ hashFichier: () => Promise.resolve('c'.repeat(64)) }))

function fichier(texte: string): File {
  const octets = new TextEncoder().encode(texte)
  const f = new File([octets], 'balance.csv', { type: 'text/csv' })
  Object.defineProperty(f, 'arrayBuffer', { value: async () => octets.buffer.slice(0) })
  return f
}

async function deposer(texte: string) {
  const entree = document.querySelector('input[type="file"]') as HTMLInputElement
  Object.defineProperty(entree, 'files', { value: [fichier(texte)], configurable: true })
  await act(async () => { entree.dispatchEvent(new Event('change', { bubbles: true })) })
}

// Deux banques, un emprunt et le compte de l'exploitant au libellé du catalogue : seule la banque se choisit.
const DEUX_BANQUES = [
  'Compte;Libelle;Debit;Credit',
  '5121;Banque A;10 000,00;0,00',
  '5122;Banque B;2 000,00;0,00',
  '1640000;Emprunts auprès des établissements de crédit;0,00;8 000,00',
  '108;Compte de l\'exploitant;0,00;4 000,00',
].join('\n')

const plansRelus: [string, LectureDuPlan][] = []

async function monter(attendu: RegExp = /Aucun à-nouveau enregistré/) {
  render(
    <AvecExercicesValides annees={[]}>
      <BalanceCard dossierId="dossier-de-test" planLu={PLAN_LU_PAR_DEFAUT} onPlanRelu={(id, lecture) => { plansRelus.push([id, lecture]) }} premiereAnneeTenue={null} />
    </AvecExercicesValides>,
  )
  await screen.findByText(attendu)
}

const nomsDesAppels = () => faux.appels.map((a) => a.nom)

beforeEach(() => {
  caisseDuFaux.lecture = null
  caisseDuFaux.lectures = 0
  drapeau.leve = true
  faux.categories = [{ id: 'c1', dossier_id: null, code: 'achats', libelle: 'Achats', ordre: 0, compte_comptable: '606100', poste_2035: 'Achats' }]
  faux.categoriesEnPartie = false
  faux.lecturesCategories = 0
  faux.planEnBase = []
  faux.personnel = { compte: '421000', origine: 'application' }
  faux.refusLecturePlan = null
  faux.coupureApresReglage = false
  faux.appels = []
  faux.refusReglage = null
  faux.retenueReglage = null
  faux.retenueRelecture = null
  faux.coupureApresCreation = false
  faux.creations = []
  faux.aNouveaux = []
  faux.retenueANouveaux = null
  plansRelus.length = 0
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})

afterEach(() => { vi.restoreAllMocks() })

describe('BalanceCard — la reprise propose le plan (drapeau levé)', () => {
  it('fait choisir entre deux banques, règle le plan, le RELIT, puis range les à-nouveaux sur lui', async () => {
    await monter()
    await deposer(DEUX_BANQUES)

    expect(screen.getByText('1. Le plan que la balance propose')).toBeTruthy()
    // Tant que le cabinet n'a pas choisi : ni réglage, ni à-nouveaux.
    expect(screen.getByText(/La balance porte plusieurs comptes pour ce rôle : Banque\./)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Régler le plan' })).toBeNull()
    expect(screen.queryByText(/2\. Ouvrir le dossier/)).toBeNull()

    fireEvent.change(screen.getByLabelText('Compte du rôle « Banque »'), { target: { value: '512200' } })
    expect(screen.getByText('Banque : 512000 « Banque » → 512200 « Banque B »')).toBeTruthy()

    // La relecture est retenue : tant qu'elle n'est pas revenue, aucun à-nouveau ne se prépare.
    let relacher!: () => void
    faux.retenueRelecture = new Promise((r) => { relacher = r })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Régler le plan' })) })
    // La confirmation NOMME ce qui change.
    expect(vi.mocked(window.confirm).mock.calls[0][0]).toContain('Banque : 512000 « Banque » → 512200 « Banque B »')
    // La carte a lu le plan à son ouverture (les rôles hors de sa lecture), puis le règle et le relit.
    expect(nomsDesAppels()).toEqual(['plan_du_dossier', 'regler_plan_du_dossier', 'plan_du_dossier'])
    expect(faux.appels[1].args).toEqual({
      p_dossier_id: 'dossier-de-test',
      p_comptes: [{ role: 'banque', compte: '512200', libelle: 'Banque B', prefixe_auxiliaire: null }],
    })
    expect(screen.queryByText(/2\. Ouvrir le dossier/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Réglage…' })).toBeTruthy()

    await act(async () => { relacher() })
    expect(await screen.findByText('2. Ouvrir le dossier avec ces soldes, sur ce plan')).toBeTruthy()
    expect(screen.getByText(/Plan réglé et relu : un compte change\./)).toBeTruthy()
    expect(screen.getByText(/Le plan du dossier tient ce que vous retenez de la balance/)).toBeTruthy()
    // La page reçoit le plan relu, pour ce dossier.
    expect(plansRelus).toHaveLength(1)
    expect(plansRelus[0][0]).toBe('dossier-de-test')
    expect(plansRelus[0][1].plan?.banque).toBe('512200')
    // Les deux banques réunies sur la banque du plan RELU, dites, et le renvoi à la carte « Comptes bancaires ».
    expect(screen.getByText(/Les 2 comptes bancaires de la balance \(5121 Banque A, 5122 Banque B\) s’ouvrent réunis sur la banque du plan \(512200\)/)).toBeTruthy()
    expect(screen.getByText(/carte « Comptes bancaires »/)).toBeTruthy()

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les à-nouveaux' })) })
    const enregistrement = faux.appels.find((a) => a.nom === 'enregistrer_a_nouveaux')!
    const lignes = enregistrement.args.p_lignes as { compte: string; compte_origine: string }[]
    expect(lignes.filter((l) => l.compte_origine.startsWith('512')).map((l) => l.compte)).toEqual(['512200', '512200'])
    // Rangé à des zéros près sur le compte du rôle : le 1640000 au 164000.
    expect(lignes.find((l) => l.compte_origine === '1640000')?.compte).toBe('164000')
  })

  it('garder le compte du plan, et décocher une proposition, laissent le plan à jour sans réglage', async () => {
    await monter()
    await deposer(['Compte;Libelle;Debit;Credit', '5121;Banque A;10 000,00;0,00', '5122;Banque B;2 000,00;0,00',
      '4455100;TVA à payer;0,00;12 000,00'].join('\n'))

    fireEvent.change(screen.getByLabelText('Compte du rôle « Banque »'), { target: { value: '' } })
    // Le libellé de la balance change celui du rôle : proposé, et coché.
    expect(screen.getByText('TVA à décaisser : 445510 « TVA à décaisser » → 445510 « TVA à payer »')).toBeTruthy()
    // Le compte d'origine se dit quand il diffère du candidat (4455100 ramené à 445510), jamais répété (18/12/2026).
    expect(screen.getByLabelText('Retenir 445510 « TVA à payer » (4455100)')).toBeTruthy()
    fireEvent.click(screen.getByLabelText(/Retenir 445510 « TVA à payer »/))

    expect(screen.queryByRole('button', { name: 'Régler le plan' })).toBeNull()
    expect(screen.getByText('2. Ouvrir le dossier avec ces soldes, sur ce plan')).toBeTruthy()
    expect(nomsDesAppels()).toEqual(['plan_du_dossier'])
  })

  it('ne répète pas le compte proposé quand la balance le porte tel quel', async () => {
    await monter()
    await deposer(['Compte;Libelle;Debit;Credit', '512000;Banque;4 410,00;0,00', '101300;Capital individuel;0,00;4 410,00'].join('\n'))
    expect(screen.getByLabelText('Retenir 101300')).toBeTruthy()
    expect(screen.queryByText(/101300 \(101300\)/)).toBeNull()
  })

  it('dit avant le clic le compte écarté parce qu’il est celui d’une catégorie, et ne l’envoie pas', async () => {
    faux.categories = [{ id: 'c1', dossier_id: null, compte_comptable: '625100' }]
    await monter()
    await deposer(['Compte;Libelle;Debit;Credit', '512000;Banque;500,00;0,00', '625100;Carburant;100,00;0,00',
      '101;Capital;0,00;500,00', '706000;Honoraires;0,00;100,00'].join('\n'))

    expect(screen.getByText(/Écarté : 625100 Carburant : c’est, à des zéros près, le compte d’une catégorie du dossier \(625100\)/)).toBeTruthy()
    // Les honoraires changent le libellé du 706000 : le réglage part, sans le 625100.
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Régler le plan' })) })
    const comptes = faux.appels.find((a) => a.nom === 'regler_plan_du_dossier')!.args.p_comptes as { role: string }[]
    expect(comptes.map((c) => c.role)).not.toContain('indemnites_kilometriques')
  })

  it('deux clics dans le même act ne règlent le plan qu’une fois', async () => {
    await monter()
    await deposer(DEUX_BANQUES)
    fireEvent.change(screen.getByLabelText('Compte du rôle « Banque »'), { target: { value: '512100' } })

    let relacher!: () => void
    faux.retenueReglage = new Promise((r) => { relacher = r })
    const bouton = screen.getByRole('button', { name: 'Régler le plan' })
    await act(async () => { fireEvent.click(bouton); fireEvent.click(bouton) })
    await act(async () => { relacher() })
    await screen.findByText(/Plan réglé et relu/)
    expect(nomsDesAppels().filter((n) => n === 'regler_plan_du_dossier')).toHaveLength(1)
  })

  // sql-plan#1 (relecture du 01/01/2027) : la base refuse tout réglage d'un dossier qui porte des à-nouveaux ; la carte les
  // lit en entier — elle dit ce refus avant le clic et n'offre pas un bouton voué à lui.
  it('ne propose pas « Régler le plan » sur un dossier qui porte déjà des à-nouveaux, et dit le refus avant le clic', async () => {
    const aNouveau = (id: string, compte: string, sens: string) => ({
      id, dossier_id: 'dossier-de-test', date: '2026-01-01', compte, compte_origine: compte, libelle: 'Repris', sens, montant: 100,
      source_nom: 'ancienne.csv', source_hash: 'a'.repeat(64), created_at: '2026-01-02T09:00:00Z',
    })
    faux.aNouveaux = [aNouveau('an1', '512000', 'debit'), aNouveau('an2', '108000', 'credit')]
    await monter(/Ouverture enregistrée/)
    await deposer(DEUX_BANQUES)
    fireEvent.change(screen.getByLabelText('Compte du rôle « Banque »'), { target: { value: '512100' } })

    expect(screen.queryByRole('button', { name: 'Régler le plan' })).toBeNull()
    expect(screen.getByText(/ne se change plus : il porte déjà 2 à-nouveaux, qui resteraient sur les anciens comptes\. Retirez d’abord/)).toBeTruthy()
    expect(nomsDesAppels()).not.toContain('regler_plan_du_dossier')
  })

  // jourd-1#1 (01/01/2027) : des à-nouveaux pas encore revenus ne se disent pas « lus en partie » — l'attente se dit, sans geste.
  it('des à-nouveaux en lecture : l’attente se dit, jamais « pas pu être lus en entier », et rien ne s’offre', async () => {
    faux.retenueANouveaux = new Promise(() => {})
    render(
      <AvecExercicesValides annees={[]}>
        <BalanceCard dossierId="dossier-de-test" planLu={PLAN_LU_PAR_DEFAUT} onPlanRelu={() => {}} premiereAnneeTenue={null} />
      </AvecExercicesValides>,
    )
    await waitFor(() => expect(faux.lecturesCategories).toBeGreaterThan(0))
    await deposer(DEUX_BANQUES)
    await screen.findByText('1. Le plan que la balance propose')
    fireEvent.change(screen.getByLabelText('Compte du rôle « Banque »'), { target: { value: '512100' } })

    expect(screen.getByText('Lecture des à-nouveaux du dossier…')).toBeTruthy()
    expect(screen.queryByText(/n’ont pas pu être lus en entier/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Régler le plan' })).toBeNull()
  })

  // jourd-1#2 et jourd-4#1 (01/01/2027) : un exercice validé fige l'ouverture, la carte n'offre pas « Retirer les à-nouveaux » :
  // le remède du refus ne renvoie pas à ce bouton absent.
  it('une ouverture figée : le refus ne renvoie pas à « Retirer les à-nouveaux », que la carte n’offre pas', async () => {
    faux.aNouveaux = [
      { id: 'an1', dossier_id: 'dossier-de-test', date: '2026-01-01', compte: '512000', compte_origine: '512000', libelle: 'Repris', sens: 'debit', montant: 100, source_nom: 'ancienne.csv', source_hash: 'a'.repeat(64), created_at: '2026-01-02T09:00:00Z' },
      { id: 'an2', dossier_id: 'dossier-de-test', date: '2026-01-01', compte: '108000', compte_origine: '108000', libelle: 'Repris', sens: 'credit', montant: 100, source_nom: 'ancienne.csv', source_hash: 'a'.repeat(64), created_at: '2026-01-02T09:00:00Z' },
    ]
    render(
      <AvecExercicesValides annees={[2025]}>
        <BalanceCard dossierId="dossier-de-test" planLu={PLAN_LU_PAR_DEFAUT} onPlanRelu={() => {}} premiereAnneeTenue={null} />
      </AvecExercicesValides>,
    )
    await screen.findByText(/Ouverture enregistrée/)
    await deposer(DEUX_BANQUES)
    fireEvent.change(screen.getByLabelText('Compte du rôle « Banque »'), { target: { value: '512100' } })

    expect(screen.queryByRole('button', { name: 'Retirer les à-nouveaux' })).toBeNull()
    const refus = screen.getByText(/ne se change plus : il porte déjà 2 à-nouveaux/)
    expect(refus.textContent).not.toContain('Retirer les à-nouveaux')
    expect(refus.textContent).toContain('Gardez le plan du dossier pour chaque rôle')
    expect(screen.queryByRole('button', { name: 'Régler le plan' })).toBeNull()
  })

  it('dit le refus de la base, ne relit rien, et relâche le verrou', async () => {
    faux.refusReglage = 'Le plan comptable de ce dossier ne se change plus : il porte déjà 2 à-nouveau(x), qui resteraient sur les anciens comptes.'
    await monter()
    await deposer(DEUX_BANQUES)
    fireEvent.change(screen.getByLabelText('Compte du rôle « Banque »'), { target: { value: '512100' } })

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Régler le plan' })) })
    expect(screen.getByText(/ne se change plus : il porte déjà 2 à-nouveau/)).toBeTruthy()
    expect(nomsDesAppels()).toEqual(['plan_du_dossier', 'regler_plan_du_dossier'])
    expect(plansRelus).toHaveLength(0)
    expect(screen.queryByText(/2\. Ouvrir le dossier/)).toBeNull()

    faux.refusReglage = null
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Régler le plan' })) })
    expect(nomsDesAppels()).toEqual(['plan_du_dossier', 'regler_plan_du_dossier', 'regler_plan_du_dossier', 'plan_du_dossier'])
  })

  // RELECTURE ADVERSE DU 12/12/2026 : une réponse perdue se disait comme un refus et le plan n'était pas relu — « Régler le plan »
  // restait offert sur le plan d'avant, les à-nouveaux retenus, alors que la base l'avait peut-être déjà réglé. L'issue inconnue
  // se dit, et le plan se RELIT avant que le verrou se relâche.
  it('une connexion coupée : l’issue inconnue se dit, et le plan est relu avant que le verrou se relâche', async () => {
    faux.coupureApresReglage = true
    await monter()
    await deposer(DEUX_BANQUES)
    fireEvent.change(screen.getByLabelText('Compte du rôle « Banque »'), { target: { value: '512100' } })

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Régler le plan' })) })
    expect(screen.getByText('La connexion à internet s’est coupée avant la réponse : le plan est peut-être réglé. '
      + 'Relisez le plan du dossier une fois le réseau revenu, avant de recommencer.')).toBeTruthy()
    expect(nomsDesAppels()).toEqual(['plan_du_dossier', 'regler_plan_du_dossier', 'plan_du_dossier'])
    expect(plansRelus).toHaveLength(1)
    expect(plansRelus[0][1].plan?.banque).toBe('512100')
    // Le plan relu tient la balance : plus rien à régler, les à-nouveaux se préparent.
    expect(screen.queryByRole('button', { name: 'Régler le plan' })).toBeNull()
    expect(await screen.findByText('2. Ouvrir le dossier avec ces soldes, sur ce plan')).toBeTruthy()
  })

  // RELECTURE ADVERSE DU 13/12/2026 : le troisième temps relisait SES catégories, jamais celles de la carte — la proposition du plan
  // ignorait la catégorie qu'on venait de créer jusqu'au rechargement (le réglage d'un rôle sur ce compte, que la base refuse).
  async function creerLaCategorieDuCarburant() {
    await monter()
    await deposer(['Compte;Libelle;Debit;Credit', '512000;Banque;500,00;0,00', '625100;Carburant;100,00;0,00', '101;Capital;0,00;600,00'].join('\n'))
    // La proposition du plan sur le 625100 est décochée : le plan est à jour, le troisième temps s'ouvre.
    fireEvent.click(screen.getByLabelText(/Retenir 625100 « Carburant »/))
    await screen.findByRole('checkbox', { name: 'Créer la catégorie 625100' })
    // Les trois temps dans leur ordre : « 3. » ne se lit plus au-dessus de « 2. » (18/12/2026).
    expect(screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent?.slice(0, 2))).toEqual(['1.', '2.', '3.'])
    fireEvent.click(screen.getByRole('checkbox', { name: 'Créer la catégorie 625100' }))
    fireEvent.change(document.querySelector('#balance-poste-625100')!, { target: { value: 'Achats' } })
    fireEvent.click(screen.getByRole('button', { name: /Créer la catégorie cochée/ }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmer' })) })
  }

  it('une catégorie créée au troisième temps : la proposition du plan la relit, et écarte le compte devenu le sien', async () => {
    await creerLaCategorieDuCarburant()
    expect(faux.creations).toHaveLength(1)
    expect(await screen.findByText(/Écarté : 625100 Carburant : c’est, à des zéros près, le compte d’une catégorie du dossier \(625100\)/)).toBeTruthy()
  })

  it('la création du troisième temps partie sans réponse : la phrase du cabinet, et les catégories relues', async () => {
    faux.coupureApresCreation = true
    await creerLaCategorieDuCarburant()
    expect(await screen.findByText('La connexion à internet s’est coupée avant la réponse : les catégories sont peut-être créées. '
      + 'Relisez les catégories une fois le réseau revenu, avant de recommencer.')).toBeTruthy()
    // La base l'a écrite : la relecture la montre, et le plan en tient compte.
    expect(await screen.findByText(/Écarté : 625100 Carburant : c’est, à des zéros près, le compte d’une catégorie du dossier/)).toBeTruthy()
    expect(screen.queryByRole('checkbox', { name: 'Créer la catégorie 625100' })).toBeNull()
  })

  it('les catégories lues en partie retiennent tout geste : ni choix, ni réglage, ni à-nouveaux', async () => {
    faux.categoriesEnPartie = true
    await monter()
    await deposer(DEUX_BANQUES)

    expect(screen.getByText(/Les catégories du dossier n'ont pas pu être lues en entier/)).toBeTruthy()
    expect(screen.queryByLabelText('Compte du rôle « Banque »')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Régler le plan' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Enregistrer les à-nouveaux/ })).toBeNull()
    expect(nomsDesAppels()).toEqual(['plan_du_dossier'])
  })

  it('le personnel des notes de frais (B7) : un 4210000 de la balance s’ouvre sur le 421000 du rôle, comme la base le veut', async () => {
    await monter()
    await deposer(['Compte;Libelle;Debit;Credit', '512000;Banque;500,00;0,00', '4210000;Salaires dus;0,00;200,00',
      '108;Compte de l\'exploitant;0,00;300,00'].join('\n'))

    expect(await screen.findByText('2. Ouvrir le dossier avec ces soldes, sur ce plan')).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les à-nouveaux' })) })
    const lignes = faux.appels.find((a) => a.nom === 'enregistrer_a_nouveaux')!.args.p_lignes as { compte: string; compte_origine: string }[]
    expect(lignes.find((l) => l.compte_origine === '4210000')?.compte).toBe('421000')
  })

  it('un personnel que le dossier règle retient le réglage qui le remettrait au catalogue, et le dit avant le clic', async () => {
    faux.personnel = { compte: '421100', origine: 'modele_du_cabinet' }
    await monter()
    await deposer(DEUX_BANQUES)
    fireEvent.change(screen.getByLabelText('Compte du rôle « Banque »'), { target: { value: '512100' } })

    expect(screen.getByText(/Le plan du dossier règle le rôle « personnel » \(421100\), que cette carte ne lit pas/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Régler le plan' })).toBeNull()
    expect(screen.queryByText(/2\. Ouvrir le dossier/)).toBeNull()
    expect(nomsDesAppels()).toEqual(['plan_du_dossier'])
  })

  it('le plan lu en partie retient tout geste : ni choix, ni réglage, ni à-nouveaux', async () => {
    faux.refusLecturePlan = 'réseau coupé'
    await monter()
    await deposer(DEUX_BANQUES)

    expect(await screen.findByText(/Le plan du dossier n'a pas pu être lu en entier \(plan comptable refusé : réseau coupé\)/)).toBeTruthy()
    expect(screen.queryByLabelText('Compte du rôle « Banque »')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Régler le plan' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Enregistrer les à-nouveaux/ })).toBeNull()
    expect(nomsDesAppels()).toEqual(['plan_du_dossier'])
  })
})

describe('BalanceCard — drapeau baissé : la carte d’hier', () => {
  it('ne lit pas les catégories, ne propose aucun plan, et range toute banque sur celle du plan', async () => {
    drapeau.leve = false
    await monter()
    await deposer(DEUX_BANQUES)

    await waitFor(() => expect(screen.getByText('Ouvrir le dossier avec ces soldes')).toBeTruthy())
    expect(screen.queryByText('1. Le plan que la balance propose')).toBeNull()
    expect(faux.lecturesCategories).toBe(0)

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les à-nouveaux' })) })
    expect(nomsDesAppels()).toEqual(['enregistrer_a_nouveaux'])
    const lignes = faux.appels[0].args.p_lignes as { compte: string; compte_origine: string }[]
    expect(lignes.filter((l) => l.compte_origine.startsWith('512')).map((l) => l.compte)).toEqual(['512000', '512000'])
    // Le rangement d'hier : le 1640000 s'ouvre sous son numéro.
    expect(lignes.find((l) => l.compte_origine === '1640000')?.compte).toBe('1640000')
  })
})
