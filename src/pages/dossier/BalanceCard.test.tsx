import type { OperationCaisse } from '../../lib/types'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import BalanceCard from './BalanceCard'
import { anneeEtMoisEcoules } from '../../lib/format'
import { AvecExercicesValides } from '../../test/exercicesValides'
import { PLAN_LU_DECALE, PLAN_LU_PAR_DEFAUT } from '../../test/modeles'

// Ce que ces tests gardent est le CÂBLAGE, pas la lecture ni le calcul : `balanceImport.ts` et
// `aNouveaux.ts` sont couverts à part. Ce qui ne peut se voir qu'ici :
//   - le verdict d'équilibre effectivement AFFICHÉ, la distinction entre « ce fichier n'est pas une
//     balance » et « balance vide », et le décodage d'un export CP1252, que le module ne voit pas
//     puisqu'il reçoit déjà du texte ;
//   - l'enregistrement des à-nouveaux (décision du cabinet du 26/09/2026) : ce qui part à la base,
//     sous verrou, ce qui ne part pas sur une balance fausse ou une ouverture illisible, et les deux
//     confirmations qui nomment ce qu'on perd.

const faux = vi.hoisted(() => ({
  aNouveaux: [] as Record<string, unknown>[],
  erreurLecture: null as string | null,
  appelsRpc: [] as Record<string, unknown>[],
  erreurRpc: null as string | null,
  // Retient la réponse de l'enregistrement jusqu'à ce que le test relâche : la fenêtre où un second
  // clic ne doit rien renvoyer.
  retenueRpc: null as Promise<void> | null,
  relacherRpc: null as (() => void) | null,
  suppressions: [] as [string, unknown][],
  erreurSuppression: null as string | null,
  // Les appels de suppression, les colonnes qu'ils relisent (`.select`), et trois issues : la réponse retenue (la fenêtre du
  // second clic), aucune ligne retirée, la réponse perdue après un retrait qui a eu lieu.
  appelsSuppression: 0,
  selectionsDeSuppression: [] as string[],
  retenueSuppression: null as Promise<void> | null,
  relacherSuppression: null as (() => void) | null,
  suppressionSansLigne: false,
  coupureSuppression: false,
  // L'enregistrement écrit, puis sa réponse se perd ; ou réussit, et retient les lectures qui le suivent.
  coupureRpc: false,
  retenirLesLecturesApresRpc: false,
  retenueLecture: null as Promise<void> | null,
  relacherLecture: null as (() => void) | null,
  lectures: 0,
}))

// La carte d'hier, que ce fichier éprouve, quel que soit le drapeau de PC6 : levé, la reprise propose le plan
// (BalanceCardPlan.test.tsx joue ses deux états), et l'état d'avant reste éprouvé ici tant que son code existe.
vi.mock('../../lib/planDepuisLaBalance', async (original) => ({
  ...(await original<typeof import('../../lib/planDepuisLaBalance')>()),
  PLAN_DEPUIS_LA_BALANCE_PREVU: false,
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
      let suppression = false
      const filtres: [string, unknown][] = []
      Object.assign(chaine, {
        select: (colonnes: string) => { if (suppression) faux.selectionsDeSuppression.push(colonnes); return chaine },
        order: () => chaine,
        eq: (colonne: string, valeur: unknown) => { filtres.push([colonne, valeur]); return chaine },
        range: (d: number, f: number) => { debut = d; fin = f; return chaine },
        delete: (options?: { count?: string }) => { suppression = true; faux.selectionsDeSuppression.push(options?.count ?? 'sans compte'); return chaine },
        then: (suite: (r: unknown) => unknown) => {
          if (table !== 'a_nouveaux') return Promise.resolve({ data: [], error: null, count: 0 }).then(suite)
          if (suppression) {
            faux.appelsSuppression++
            faux.suppressions.push(...filtres)
            return Promise.resolve(faux.retenueSuppression).then(() => {
              if (faux.erreurSuppression) return { data: null, error: { message: faux.erreurSuppression } }
              if (faux.suppressionSansLigne) return { data: null, error: null, count: 0 }
              const retirees = faux.aNouveaux.map((a) => ({ id: a.id }))
              faux.aNouveaux = []
              if (faux.coupureSuppression) return { data: null, error: { message: 'TypeError: Load failed' } }
              return { data: null, error: null, count: retirees.length }
            }).then(suite)
          }
          faux.lectures++
          return Promise.resolve(faux.retenueLecture).then(() => {
            if (faux.erreurLecture) return { data: null, error: { message: faux.erreurLecture }, count: null }
            return { data: faux.aNouveaux.slice(debut, fin + 1), error: null, count: faux.aNouveaux.length }
          }).then(suite)
        },
      })
      return chaine
    },
    // L'enregistrement MORD sur la table du faux, comme la vraie fonction : la relecture qui suit voit
    // l'ouverture qu'on vient d'écrire.
    rpc: async (nom: string, args: Record<string, unknown>) => {
      faux.appelsRpc.push({ nom, ...args })
      if (faux.retenueRpc) await faux.retenueRpc
      if (faux.erreurRpc) return { data: null, error: { message: faux.erreurRpc } }
      const lignes = args.p_lignes as Record<string, unknown>[]
      faux.aNouveaux = lignes.map((l, i) => ({
        id: `an-${i}`, dossier_id: args.p_dossier_id, date: args.p_date, ...l,
        compte_origine: l.compte_origine || null, source_nom: args.p_source_nom,
        source_empreinte: args.p_source_empreinte, created_at: '2026-09-26T10:00:00Z',
      }))
      if (faux.coupureRpc) return { data: null, error: { message: 'TypeError: Load failed' } }
      if (faux.retenirLesLecturesApresRpc) faux.retenueLecture = new Promise<void>((r) => { faux.relacherLecture = r })
      return { data: lignes.length, error: null }
    },
  },
}))

// L'empreinte du fichier : ce qui compte ici est qu'elle PARTE avec les à-nouveaux, pas son calcul.
vi.mock('../../lib/extraction', () => ({ hashFichier: () => Promise.resolve('c'.repeat(64)) }))

// jsdom fournit File/Blob mais pas toujours `arrayBuffer()` : on le pose, en gardant les OCTETS
// exacts — c'est tout l'enjeu du test d'encodage.
function fichier(octets: Uint8Array<ArrayBuffer>, nom = 'balance.csv'): File {
  const f = new File([octets], nom, { type: 'text/csv' })
  Object.defineProperty(f, 'arrayBuffer', {
    value: async () => octets.buffer.slice(octets.byteOffset, octets.byteOffset + octets.byteLength),
  })
  return f
}

function octetsUtf8(texte: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(texte)
}

async function deposer(f: File) {
  const entree = document.querySelector('input[type="file"]') as HTMLInputElement
  Object.defineProperty(entree, 'files', { value: [f], configurable: true })
  await act(async () => { entree.dispatchEvent(new Event('change', { bubbles: true })) })
}

const EQUILIBREE = [
  'Compte;Libelle;Debit;Credit',
  '401000;Fournisseurs;0,00;1 200,00',
  '606100;Achats;1 200,00;0,00',
  'TOTAUX;;1 200,00;1 200,00',
].join('\n')

// Une balance d'avant clôture, équilibrée : des comptes de bilan, et un bénéfice de 15 000 €.
const AVANT_CLOTURE = [
  'Compte;Libelle;Debit;Credit',
  '2183;Matériel informatique;3 000,00;0,00',
  '28183;Amortissements;0,00;1 200,00',
  '164;Emprunts;0,00;8 000,00',
  '51210000;Banque Populaire;10 000,00;4 000,00',
  '108;Compte de l’exploitant;15 200,00;0,00',
  '606100;Achats;5 000,00;0,00',
  '706000;Honoraires;0,00;20 000,00',
].join('\n')

// L'exercice que la carte propose est l'année au jour de Paris : lue de l'horloge de la machine (`getFullYear`), elle disait encore
// 2026 sous TZ=UTC le 31/12/2026 à 23 h 30, quand la carte propose déjà 2027 (rejoué sous faketime le 24/12/2026).
const ANNEE = anneeEtMoisEcoules().annee

// Les exercices validés que la page du dossier fournit (DossierDetail) : aucun par défaut.
async function monter(valides: readonly number[] = [], premiereAnneeTenue: number | null = null) {
  render(<AvecExercicesValides annees={valides}><BalanceCard dossierId="dossier-de-test" planLu={PLAN_LU_PAR_DEFAUT} onPlanRelu={() => {}} premiereAnneeTenue={premiereAnneeTenue} /></AvecExercicesValides>)
  // L'ouverture existante est lue au montage : l'enregistrement l'attend.
  await screen.findByText(/Aucun à-nouveau enregistré|Ouverture enregistrée|Les à-nouveaux du dossier n'ont pas pu/)
}

function ouvertureExistante() {
  faux.aNouveaux = [
    { id: 'x1', dossier_id: 'dossier-de-test', date: '2025-01-01', compte: '512000', compte_origine: '5121', libelle: 'Banque', sens: 'debit', montant: 900, source_nom: 'ancienne.csv', source_empreinte: 'd'.repeat(64), created_at: '2026-01-10T10:00:00Z' },
    { id: 'x2', dossier_id: 'dossier-de-test', date: '2025-01-01', compte: '108', compte_origine: '108', libelle: 'Compte de l’exploitant', sens: 'credit', montant: 900, source_nom: 'ancienne.csv', source_empreinte: 'd'.repeat(64), created_at: '2026-01-10T10:00:00Z' },
  ]
}

beforeEach(() => {
  caisseDuFaux.lecture = null
  caisseDuFaux.lectures = 0
  faux.aNouveaux = []
  faux.erreurLecture = null
  faux.appelsRpc = []
  faux.erreurRpc = null
  faux.retenueRpc = null
  faux.relacherRpc = null
  faux.suppressions = []
  faux.erreurSuppression = null
  faux.appelsSuppression = 0
  faux.selectionsDeSuppression = []
  faux.retenueSuppression = null
  faux.relacherSuppression = null
  faux.suppressionSansLigne = false
  faux.coupureSuppression = false
  faux.coupureRpc = false
  faux.retenirLesLecturesApresRpc = false
  faux.retenueLecture = null
  faux.relacherLecture = null
  faux.lectures = 0
})

afterEach(() => { vi.restoreAllMocks() })

describe('BalanceCard — lire et contrôler', () => {
  it('affiche le verdict d’équilibre, qui est la raison d’être de l’écran', async () => {
    await monter()
    await deposer(fichier(octetsUtf8(EQUILIBREE)))

    expect(screen.getByText('équilibrée')).toBeTruthy()
    expect(screen.getByText(/2 comptes lus/)).toBeTruthy()
    // DEUX écartées, et il faut les deux : l'en-tête, et la ligne TOTAUX — qui n'a pas de numéro de
    // compte. L'inclure doublerait la balance et ferait passer un fichier parfait pour un fichier en
    // écart.
    expect(screen.getByText(/2 lignes écartées/)).toBeTruthy()
  })

  it('un écart se dit en chiffres, et n’ouvre rien', async () => {
    const ampute = [
      'Compte;Libelle;Debit;Credit',
      '401000;Fournisseurs;0,00;1 200,00',
      '606100;Achats;850,00;0,00',
    ].join('\n')
    await monter()
    await deposer(fichier(octetsUtf8(ampute)))

    expect(screen.queryByText('équilibrée')).toBeNull()
    expect(screen.getByText(/écart de/)).toBeTruthy()
    expect(screen.getByText(/l’export ne contient pas tout/)).toBeTruthy()
    // Des soldes dont on sait qu'ils sont faux n'ouvrent pas un dossier.
    expect(screen.queryAllByText('Ouvrir le dossier avec ces soldes')).toHaveLength(0)
  })

  // BAL-REPRISE-CENTIME (A) : un seul centime d'écart n'est plus un arrondi d'export — la balance ne se dit pas équilibrée,
  // l'écart se chiffre dans le refus, et rien ne s'ouvre ; la base, elle, refuse des à-nouveaux à un centime près.
  it('un écart d’un centime se dit, chiffré, et n’ouvre rien (BAL-REPRISE-CENTIME)', async () => {
    const aUnCentime = [
      'Compte;Libelle;Debit;Credit',
      '401000;Fournisseurs;0,00;1 200,00',
      '606100;Achats;1 200,01;0,00',
    ].join('\n')
    await monter()
    await deposer(fichier(octetsUtf8(aUnCentime)))

    expect(screen.queryByText('équilibrée')).toBeNull()
    expect(screen.getByText(/Débit et crédit diffèrent de 0,01\s€ : une balance ne se reprend qu’à écart nul, au centime\./)).toBeTruthy()
    expect(screen.queryAllByText('Ouvrir le dossier avec ces soldes')).toHaveLength(0)
  })

  // balance-reprise#1 : trois paires (report, période, solde) sans paire du solde nommée — l'en-tête sur deux lignes d'un
  // export — se refusent en le disant : aucune ligne lue, aucun badge « équilibrée », rien à ouvrir.
  it('refuse, en le disant, une balance à plusieurs paires de colonnes sans paire du solde nommée', async () => {
    const troisPaires = [
      ';;Report;;Mouvements;;Solde;',
      'Compte;Libelle;Debit;Credit;Debit;Credit;Debit;Credit',
      '512000;Banque;10 000,00;0,00;50 000,00;45 000,00;15 000,00;0,00',
      '101000;Capital;0,00;10 000,00;0,00;0,00;0,00;10 000,00',
      '606100;Achats;0,00;0,00;45 000,00;0,00;45 000,00;0,00',
      '706000;Prestations;0,00;0,00;0,00;50 000,00;0,00;50 000,00',
    ].join('\n')
    await monter()
    await deposer(fichier(octetsUtf8(troisPaires), 'balance-2024.csv'))

    expect(screen.getByText(/L’en-tête nomme 3 colonnes au débit et 3 au crédit/)).toBeTruthy()
    expect(screen.queryByText(/ne ressemble pas à une balance/)).toBeNull()
    expect(screen.queryByText('équilibrée')).toBeNull()
    expect(screen.queryByText(/Colonnes retenues/)).toBeNull()
    expect(screen.queryAllByText('Ouvrir le dossier avec ces soldes')).toHaveLength(0)
  })

  it('lit la paire du solde quand l’en-tête la nomme à côté du report et de la période', async () => {
    const troisPaires = [
      'Compte;Libelle;Report debit;Report credit;Debit;Credit;Solde debiteur;Solde crediteur',
      '101000;Capital;0,00;10 000,00;0,00;0,00;0,00;10 000,00',
      '512000;Banque;10 000,00;0,00;50 000,00;45 000,00;15 000,00;0,00',
      '706000;Prestations;0,00;0,00;0,00;5 000,00;0,00;5 000,00',
    ].join('\n')
    await monter()
    await deposer(fichier(octetsUtf8(troisPaires)))

    expect(screen.getByText('équilibrée')).toBeTruthy()
    expect(screen.getByText(/débit n°7, crédit n°8/)).toBeTruthy()
  })

  it('distingue « pas une balance » de « balance vide »', async () => {
    // Un relevé bancaire déposé par erreur : des dates et des montants, aucun numéro de compte.
    const releve = ['Date;Libelle;Montant', '01/03/2025;VIREMENT;-120,00'].join('\n')
    await monter()
    await deposer(fichier(octetsUtf8(releve), 'releve.csv'))

    expect(screen.getByText(/ne ressemble pas à une balance/)).toBeTruthy()
    // Le mot qui compte : l'écran doit écarter l'idée d'une balance vide, qui enverrait chercher un
    // défaut dans le fichier plutôt que dans le geste.
    expect(screen.getByText(/pas une balance vide/)).toBeTruthy()
  })

  it('lit un export CP1252 sans abîmer les libellés', async () => {
    // Le cas réel : un logiciel comptable français exporte en windows-1252. Décodé en UTF-8
    // indulgent, « Charges à payer » deviendrait « Charges Ã  payer » — et les libellés SONT les noms
    // de comptes, soit l'essentiel de ce qu'un humain lit ici.
    const texte = ['Compte;Libelle;Debit;Credit', '408000;Charges à payer;0,00;50,00'].join('\n')
    const cp1252 = Uint8Array.from([...texte].map((c) => c.charCodeAt(0)))
    // Contrôle du cas de test lui-même : ces octets ne SONT pas de l'UTF-8 valide, sinon le test ne
    // prouverait rien (il passerait avec le décodeur indulgent).
    expect(() => new TextDecoder('utf-8', { fatal: true }).decode(cp1252)).toThrow()

    await monter()
    await deposer(fichier(cp1252))

    expect(screen.getByText('Charges à payer')).toBeTruthy()
  })
})

describe('BalanceCard — en faire les à-nouveaux du dossier', () => {
  it('montre ce qui sera écrit, puis l’enregistre avec l’empreinte de la balance', async () => {
    await monter()
    await deposer(fichier(octetsUtf8(AVANT_CLOTURE)))

    expect(screen.getByText(new RegExp(`^6 à-nouveaux au 01/01/${ANNEE} — 24\\s200,00\\s€ au débit comme au crédit\\.$`))).toBeTruthy()
    expect(screen.getByText(new RegExp(`Résultat de l’exercice ${ANNEE - 1} \\(bénéfice\\), en attente d’affectation : 15\\s000,00\\s€ au crédit du 120000`))).toBeTruthy()
    expect(screen.getByText(/51210000 Banque Populaire → 512000/)).toBeTruthy()

    await act(async () => { screen.getByRole('button', { name: 'Enregistrer les à-nouveaux' }).click() })

    expect(faux.appelsRpc).toHaveLength(1)
    const appel = faux.appelsRpc[0]
    expect(appel).toMatchObject({
      nom: 'enregistrer_a_nouveaux', p_dossier_id: 'dossier-de-test', p_date: `${ANNEE}-01-01`,
      p_source_nom: 'balance.csv', p_source_empreinte: 'c'.repeat(64),
    })
    expect(appel.p_lignes).toEqual([
      { compte: '2183', compte_origine: '2183', libelle: 'Matériel informatique', sens: 'debit', montant: 3000 },
      { compte: '28183', compte_origine: '28183', libelle: 'Amortissements', sens: 'credit', montant: 1200 },
      { compte: '164', compte_origine: '164', libelle: 'Emprunts', sens: 'credit', montant: 8000 },
      { compte: '512000', compte_origine: '51210000', libelle: 'Banque Populaire', sens: 'debit', montant: 6000 },
      { compte: '108', compte_origine: '108', libelle: 'Compte de l’exploitant', sens: 'debit', montant: 15200 },
      { compte: '120000', compte_origine: '', libelle: `Résultat de l’exercice ${ANNEE - 1} (bénéfice), en attente d’affectation`, sens: 'credit', montant: 15000 },
    ])
    expect(screen.getByText(`6 à-nouveaux enregistrés : ils ouvrent l’exercice ${ANNEE}.`)).toBeTruthy()
    // La relecture montre l'ouverture qu'on vient d'écrire.
    expect(await screen.findByText(/Ouverture enregistrée/)).toBeTruthy()
  })

  // LA CARTE RESTÉE OUVERTE LE 31 DÉCEMBRE (relecture du 19/12/2026, lib/jourDeParis.ts) : l'exercice proposé était l'année du
  // montage, et partait au clic. Tant que la carte est vierge, il suit l'année de Paris, relue au retour sur l'onglet.
  it('la carte vierge restée ouverte passé le 31 décembre : le fichier choisi en janvier ouvre l’année nouvelle', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2026-12-31T16:00:00Z'))
      await monter()
      vi.setSystemTime(new Date('2027-01-02T09:00:00Z'))
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
      act(() => { document.dispatchEvent(new Event('visibilitychange')) })
      await deposer(fichier(octetsUtf8(AVANT_CLOTURE)))
      expect((document.querySelector('#an-exercice') as HTMLSelectElement).value).toBe('2027')
      await act(async () => { screen.getByRole('button', { name: 'Enregistrer les à-nouveaux' }).click() })
      expect(faux.appelsRpc[0]).toMatchObject({ nom: 'enregistrer_a_nouveaux', p_date: '2027-01-01' })
    } finally {
      vi.useRealTimers()
    }
  })

  // UN APERÇU PRÉPARÉ LE 31 DÉCEMBRE (relecture adverse du 19/12/2026) : il passait seul à l'exercice suivant au retour en janvier,
  // et le clic écrivait celui-là, que le cabinet n'avait pas regardé. Dès qu'un fichier est chargé, l'exercice ne bouge plus seul.
  it('un aperçu préparé le 31 décembre garde son exercice au retour en janvier, et c’est lui qui part', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2026-12-31T16:00:00Z'))
      await monter()
      await deposer(fichier(octetsUtf8(AVANT_CLOTURE)))
      expect((document.querySelector('#an-exercice') as HTMLSelectElement).value).toBe('2026')
      vi.setSystemTime(new Date('2027-01-02T09:00:00Z'))
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
      act(() => { document.dispatchEvent(new Event('visibilitychange')) })
      expect((document.querySelector('#an-exercice') as HTMLSelectElement).value).toBe('2026')
      await act(async () => { screen.getByRole('button', { name: 'Enregistrer les à-nouveaux' }).click() })
      expect(faux.appelsRpc[0]).toMatchObject({ nom: 'enregistrer_a_nouveaux', p_date: '2026-01-01' })
    } finally {
      vi.useRealTimers()
    }
  })

  // BAL-EXERCICE-Q1 (A), 20/12/2026 : la balance de fin 2024 du premier dossier réel ouvre 2025, sa première année tenue ; un
  // clic distrait ouvrait l'année en cours.
  it('la première année tenue dite : c’est elle que la carte propose, et elle qui part', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2026-12-20T10:00:00Z'))
      await monter([], 2025)
      await deposer(fichier(octetsUtf8(AVANT_CLOTURE)))
      expect((document.querySelector('#an-exercice') as HTMLSelectElement).value).toBe('2025')
      await act(async () => { screen.getByRole('button', { name: 'Enregistrer les à-nouveaux' }).click() })
      expect(faux.appelsRpc[0]).toMatchObject({ nom: 'enregistrer_a_nouveaux', p_date: '2025-01-01' })
    } finally {
      vi.useRealTimers()
    }
  })

  it('un exercice choisi par le cabinet ne suit pas l’année', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2026-12-31T16:00:00Z'))
      await monter()
      await deposer(fichier(octetsUtf8(AVANT_CLOTURE)))
      fireEvent.change(document.querySelector('#an-exercice')!, { target: { value: '2025' } })
      vi.setSystemTime(new Date('2027-01-02T09:00:00Z'))
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
      act(() => { document.dispatchEvent(new Event('visibilitychange')) })
      expect((document.querySelector('#an-exercice') as HTMLSelectElement).value).toBe('2025')
    } finally {
      vi.useRealTimers()
    }
  })

  // La reprise ne range que la banque et deux comptes de TVA (lib/aNouveaux.ts) : un 164 ou un 108 de la balance s'ouvre
  // sous ce numéro, quand les échéances et le report écrivent au 164000 et au 108000. L'écran le dit avant le clic ; ce
  // qui part à la base, lui, ne change pas (le test précédent l'épingle).
  it('dit les comptes repris sous leur numéro alors que l’application écrit sous un autre', async () => {
    await monter()
    await deposer(fichier(octetsUtf8(AVANT_CLOTURE)))

    const phrase = screen.getByText(/^Repris sous leur numéro, alors que l’application écrit sous un autre ce qu’ils portent : /)
    expect(phrase.textContent).toContain('164 Emprunts (l’application : 164000)')
    expect(phrase.textContent).toContain('108 Compte de l’exploitant (l’application : 108000)')
    expect(phrase.textContent).toContain('28183 Amortissements (l’application : 281830)')
    expect(phrase.textContent).toContain('2183 Matériel informatique (l’application : 218300)')
    expect(phrase.textContent).not.toContain('51210000')
    expect(phrase.textContent).toMatch(/quand elle écrit le même rôle, la balance et le FEC en portent deux comptes\.$/)
  })

  it('se tait sur une balance tenue sur les comptes de l’application', async () => {
    await monter()
    await deposer(fichier(octetsUtf8(EQUILIBREE)))
    await screen.findByText('Ouvrir le dossier avec ces soldes')
    expect(screen.queryByText(/^Repris sous leur numéro/)).toBeNull()
  })

  it('refuse, en le disant, une balance dont la classe 8 n’est pas soldée', async () => {
    const avecCloture = [
      'Compte;Libelle;Debit;Credit',
      '512;Banque;5 700,00;0,00',
      '108;Exploitant;0,00;5 000,00',
      '890;Bilan d’ouverture;0,00;700,00',
    ].join('\n')
    await monter()
    await deposer(fichier(octetsUtf8(avecCloture)))

    expect(screen.getByText(/classe 8 de cette balance ne sont pas soldés/)).toBeTruthy()
    expect(screen.queryAllByRole('button', { name: /à-nouveaux/ })).toHaveLength(0)
  })

  it('trois clics rapprochés n’enregistrent qu’une fois', async () => {
    faux.retenueRpc = new Promise<void>((r) => { faux.relacherRpc = r })
    await monter()
    await deposer(fichier(octetsUtf8(AVANT_CLOTURE)))

    const bouton = screen.getByRole('button', { name: 'Enregistrer les à-nouveaux' })
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })
    expect(faux.appelsRpc).toHaveLength(1)

    await act(async () => { faux.relacherRpc!() })
    expect(await screen.findByText(/Ouverture enregistrée/)).toBeTruthy()
  })

  it('dit le refus de la base, et relâche le verrou pour un nouvel essai', async () => {
    faux.erreurRpc = 'À-nouveaux déséquilibrés : 10 au débit, 9 au crédit.'
    await monter()
    await deposer(fichier(octetsUtf8(AVANT_CLOTURE)))

    await act(async () => { screen.getByRole('button', { name: 'Enregistrer les à-nouveaux' }).click() })
    expect(screen.getByText('À-nouveaux déséquilibrés : 10 au débit, 9 au crédit.')).toBeTruthy()

    await act(async () => { screen.getByRole('button', { name: 'Enregistrer les à-nouveaux' }).click() })
    expect(faux.appelsRpc).toHaveLength(2)
  })

  // Relecture du 12/12/2026 : le verrou se relâchait avant la relecture de l'ouverture. Entre les deux, le bouton redevenait
  // « Enregistrer les à-nouveaux » sur l'ouverture d'avant, et un second clic réécrivait sans la confirmation qui la nomme.
  it('le verrou tient jusqu’à la relecture de l’ouverture : aucun second envoi entre les deux', async () => {
    faux.retenirLesLecturesApresRpc = true
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await monter()
    await deposer(fichier(octetsUtf8(AVANT_CLOTURE)))

    await act(async () => { screen.getByRole('button', { name: 'Enregistrer les à-nouveaux' }).click() })
    expect(faux.appelsRpc).toHaveLength(1)
    // La relecture est retenue : rien ne repart d'ici, ni sans confirmation ni avec.
    await act(async () => { (screen.getByRole('button', { name: /à-nouveaux|Enregistrement…/ }) as HTMLButtonElement).click() })
    expect(faux.appelsRpc).toHaveLength(1)
    expect(confirmer).not.toHaveBeenCalled()

    await act(async () => { faux.relacherLecture!() })
    expect(await screen.findByText(/Ouverture enregistrée/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Remplacer les à-nouveaux' }).hasAttribute('disabled')).toBe(false)
  })

  it('un enregistrement parti sans réponse se dit peut-être fait, en français, et l’ouverture est relue', async () => {
    faux.coupureRpc = true
    await monter()
    await deposer(fichier(octetsUtf8(AVANT_CLOTURE)))
    const avant = faux.lectures

    await act(async () => { screen.getByRole('button', { name: 'Enregistrer les à-nouveaux' }).click() })
    expect(screen.getByText('La connexion à internet s’est coupée avant la réponse : les à-nouveaux sont peut-être enregistrés. '
      + 'Relisez l’ouverture enregistrée une fois le réseau revenu, avant de recommencer.')).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/Load failed|n’ont pas pu être enregistrés/)
    expect(faux.lectures).toBe(avant + 1)
    // La base avait écrit : la relecture le montre, et le geste suivant est un remplacement, confirmé.
    expect(screen.getByText(/Ouverture enregistrée/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Remplacer les à-nouveaux' })).toBeTruthy()
  })

  it('demande avant de REMPLACER une ouverture, en la nommant', async () => {
    ouvertureExistante()
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await monter()
    await deposer(fichier(octetsUtf8(AVANT_CLOTURE)))

    await act(async () => { screen.getByRole('button', { name: 'Remplacer les à-nouveaux' }).click() })
    expect(confirmer).toHaveBeenCalledWith(expect.stringContaining('Remplacer les 2 à-nouveaux du 01/01/2025, repris de ancienne.csv'))
    expect(faux.appelsRpc).toHaveLength(0)

    confirmer.mockReturnValue(true)
    await act(async () => { screen.getByRole('button', { name: 'Remplacer les à-nouveaux' }).click() })
    expect(faux.appelsRpc).toHaveLength(1)
  })

  // GARDE SYMÉTRIQUE : sans elle, « on demande avant de remplacer » serait satisfait par un écran qui
  // demande toujours — une confirmation qu'on voit à chaque fois finit par se fermer sans être lue.
  it('ne demande rien quand il n’y a rien à remplacer', async () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await monter()
    await deposer(fichier(octetsUtf8(AVANT_CLOTURE)))

    await act(async () => { screen.getByRole('button', { name: 'Enregistrer les à-nouveaux' }).click() })
    expect(confirmer).not.toHaveBeenCalled()
    expect(faux.appelsRpc).toHaveLength(1)
  })

  // Ce test garde le BOUTON grisé. La garde posée dans le gestionnaire lui-même n'est atteinte par
  // aucun clic, le bouton l'étant déjà : c'est une seconde ceinture, et sa mutation survit à juste
  // titre — même statut que le refus côté gestionnaire de ClotureTab.
  it('suspend l’enregistrement quand l’ouverture existante n’a pas pu être lue', async () => {
    faux.erreurLecture = 'JWT expired'
    await monter()
    await deposer(fichier(octetsUtf8(AVANT_CLOTURE)))

    expect(screen.getByText(/Les à-nouveaux du dossier n'ont pas pu être lus en entier/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Enregistrer les à-nouveaux' }).hasAttribute('disabled')).toBe(true)
  })
})

describe('BalanceCard — retirer l’ouverture', () => {
  it('demande en nommant ce qu’on perd, et ne retire rien sans accord', async () => {
    ouvertureExistante()
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await monter()

    await act(async () => { screen.getByRole('button', { name: 'Retirer les à-nouveaux' }).click() })
    const message = confirmer.mock.calls[0][0] as string
    expect(message).toContain('Retirer les 2 à-nouveaux du 01/01/2025, repris de ancienne.csv')
    expect(message).toContain('repartiront de zéro')
    expect(message).toContain('il faudra la redéposer')
    expect(faux.suppressions).toHaveLength(0)
  })

  it('retire l’ouverture du seul dossier, en lisant les lignes retirées, puis le dit', async () => {
    ouvertureExistante()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await monter()

    await act(async () => { screen.getByRole('button', { name: 'Retirer les à-nouveaux' }).click() })
    expect(faux.suppressions).toEqual([['dossier_id', 'dossier-de-test']])
    expect(faux.selectionsDeSuppression).toEqual(['exact'])
    expect(await screen.findByText('Aucun à-nouveau enregistré pour ce dossier.')).toBeTruthy()
  })

  // Relecture du 12/12/2026 : le retrait n'avait pas de verrou — deux clics du même rendu envoyaient deux suppressions.
  it('deux clics rapprochés ne retirent qu’une fois', async () => {
    ouvertureExistante()
    faux.retenueSuppression = new Promise<void>((r) => { faux.relacherSuppression = r })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await monter()

    const bouton = screen.getByRole('button', { name: 'Retirer les à-nouveaux' })
    await act(async () => { bouton.click(); bouton.click() })
    expect(faux.appelsSuppression).toBe(1)

    await act(async () => { faux.relacherSuppression!() })
    expect(await screen.findByText('Aucun à-nouveau enregistré pour ce dossier.')).toBeTruthy()
  })

  // Une suppression lit les lignes retirées (VERS-Q4) : aucune rendue, rien n'a été retiré par ce geste — refusé sans le dire
  // (la RLS rend zéro ligne), ou déjà fait ailleurs. Le retrait le dit, et l'ouverture se relit.
  it('un retrait qui ne retire aucune ligne le dit, et relit l’ouverture', async () => {
    ouvertureExistante()
    faux.suppressionSansLigne = true
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await monter()
    const avant = faux.lectures

    await act(async () => { screen.getByRole('button', { name: 'Retirer les à-nouveaux' }).click() })
    expect(screen.getByText('Les à-nouveaux ne sont pas retirés : ils l’étaient déjà, ou la base a refusé de les retirer.')).toBeTruthy()
    expect(faux.lectures).toBe(avant + 1)
    expect(screen.getByText(/Ouverture enregistrée/)).toBeTruthy()
  })

  it('un retrait parti sans réponse se dit peut-être fait, et l’ouverture est relue avant que le verrou se relâche', async () => {
    ouvertureExistante()
    faux.coupureSuppression = true
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await monter()
    const avant = faux.lectures

    await act(async () => { screen.getByRole('button', { name: 'Retirer les à-nouveaux' }).click() })
    expect(screen.getByText('La connexion à internet s’est coupée avant la réponse : les à-nouveaux sont peut-être retirés. '
      + 'Relisez l’ouverture enregistrée une fois le réseau revenu, avant de recommencer.')).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/Load failed/)
    expect(faux.lectures).toBe(avant + 1)
    expect(screen.getByText('Aucun à-nouveau enregistré pour ce dossier.')).toBeTruthy()
  })

  it('dit un retrait refusé, et l’ouverture reste affichée', async () => {
    ouvertureExistante()
    faux.erreurSuppression = 'permission denied for table a_nouveaux'
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await monter()

    await act(async () => { screen.getByRole('button', { name: 'Retirer les à-nouveaux' }).click() })
    expect(screen.getByText('Les à-nouveaux ne sont pas retirés : permission denied for table a_nouveaux')).toBeTruthy()
    expect(screen.getByText(/Ouverture enregistrée/)).toBeTruthy()
  })
})

// UN EXERCICE VALIDÉ FIGE L'OUVERTURE (ligne 26.6, étape d) : dès qu'un exercice du dossier l'est, les à-nouveaux ne
// s'enregistrent, ne se remplacent ni ne se retirent plus (`garder_a_nouveaux_valides`). La carte le dit à la place des
// deux boutons ; la balance se lit et se contrôle toujours — c'est une question sur un fichier, pas une écriture.
describe('BalanceCard — une ouverture figée par un exercice validé', () => {
  const PHRASE = 'Un exercice de ce dossier est validé : son ouverture ne change plus.'

  it('ne se retire plus, et le dit', async () => {
    ouvertureExistante()
    await monter([2025])

    expect(screen.queryByRole('button', { name: 'Retirer les à-nouveaux' })).toBeNull()
    expect(screen.getByText(PHRASE)).toBeTruthy()
    expect(screen.getByText(/Ouverture enregistrée/)).toBeTruthy()
  })

  it('ne se remplace plus : la balance se contrôle, la préparation se lit, rien ne part', async () => {
    ouvertureExistante()
    await monter([2025])
    await deposer(fichier(octetsUtf8(AVANT_CLOTURE)))

    expect(screen.getByText('équilibrée')).toBeTruthy()
    expect(screen.getByText(new RegExp(`^6 à-nouveaux au 01/01/${ANNEE}`))).toBeTruthy()
    expect(screen.queryByRole('button', { name: /à-nouveaux/ })).toBeNull()
    expect(screen.getAllByText(PHRASE)).toHaveLength(2)
    expect(faux.appelsRpc).toHaveLength(0)
  })

  it('ne s’enregistre plus sur un dossier sans ouverture dont un exercice est validé', async () => {
    await monter([2025])
    await deposer(fichier(octetsUtf8(AVANT_CLOTURE)))

    expect(screen.queryByRole('button', { name: 'Enregistrer les à-nouveaux' })).toBeNull()
    expect(screen.getByText(PHRASE)).toBeTruthy()
  })
})

// LE PLAN DU DOSSIER (ligne 43, étape PC3) : la reprise range la banque de la balance sur la banque DU PLAN et ouvre le
// résultat d'avant sur ses comptes ; la carte nomme ces comptes-là, et aucun compte par défaut.
describe('BalanceCard — sous le plan du dossier', () => {
  it('range la banque sur celle du plan, et le dit', async () => {
    render(<AvecExercicesValides annees={[]}><BalanceCard dossierId="dossier-de-test" planLu={PLAN_LU_DECALE} onPlanRelu={() => {}} premiereAnneeTenue={null} /></AvecExercicesValides>)
    await screen.findByText(/Aucun à-nouveau enregistré|Ouverture enregistrée|Les à-nouveaux du dossier n'ont pas pu/)
    await deposer(fichier(octetsUtf8(AVANT_CLOTURE)))

    expect(screen.getByText(/Un compte de banque est repris sur le compte banque de l’application \(512100\)/)).toBeTruthy()
    expect(document.body.textContent).toMatch(/512100/)
    expect(document.body.textContent).not.toMatch(/512000|120000|108000|164000/)
  })
})

// sql-6#1 (relecture du 01/01/2027) : une caisse reprise à 400 €, une sortie de 350 € le 15 janvier ; la balance corrigée la reprend
// à 300 €. La base refuse en fin de transaction — la carte le dit AVANT le clic, aux mots de `texte_caisse_negative`, et retient
// le geste ; de même pour le retrait ; une caisse lue en partie retient aussi.
describe('BalanceCard — la caisse reprise, jamais négative', () => {
  const CAISSE = PLAN_LU_PAR_DEFAUT.plan.caisse
  const OUVERTURE_DE_LA_CAISSE = [
    { id: 'c1', dossier_id: 'dossier-de-test', date: '2026-01-01', compte: CAISSE, compte_origine: '531000', libelle: 'Caisse', sens: 'debit', montant: 400, source_nom: 'ancienne.csv', source_empreinte: 'd'.repeat(64), created_at: '2026-01-10T10:00:00Z' },
    { id: 'c2', dossier_id: 'dossier-de-test', date: '2026-01-01', compte: '101000', compte_origine: '101000', libelle: 'Capital', sens: 'credit', montant: 400, source_nom: 'ancienne.csv', source_empreinte: 'd'.repeat(64), created_at: '2026-01-10T10:00:00Z' },
  ]
  const BALANCE_CORRIGEE = ['Compte;Libelle;Debit;Credit', '531000;Caisse;300,00;0,00', '101000;Capital;0,00;300,00'].join('\n')
  const sortie: OperationCaisse = {
    id: 's1', dossier_id: 'dossier-de-test', genre: 'prelevement', date: '2026-01-15', montant: 350, categorie_id: null, taux_tva: null,
    encaissements_du_jour: null, piece_id: null, origine: 'cabinet', remplace_id: null, cree_le: '2026-01-15T08:00:00Z', cree_par: 'u',
    retire_le: null, retire_par: null,
  }
  function caisseLue() {
    faux.aNouveaux = OUVERTURE_DE_LA_CAISSE.map((a) => ({ ...a }))
    caisseDuFaux.lecture = {
      dossierId: 'dossier-de-test', etat: 'lue',
      donnees: { operations: [sortie], ouvertures: faux.aNouveaux as never, mouvements: [], especes: { etat: 'sans_objet' }, categories: [], piecesPayees: [] },
    }
  }

  it('dit le refus du remplacement avant le clic, retient le bouton, et rien ne part', async () => {
    caisseLue()
    await monter([], 2026)
    await deposer(fichier(octetsUtf8(BALANCE_CORRIGEE)))
    expect(screen.getByText('Ce changement de l’ouverture de la caisse la rendrait négative le 15/01/2026 (−50,00 €).'.replace('’', "'"))).toBeTruthy()
    const bouton = screen.getByRole('button', { name: 'Remplacer les à-nouveaux' }) as HTMLButtonElement
    expect(bouton.disabled).toBe(true)
    await act(async () => { bouton.click() })
    expect(faux.appelsRpc).toEqual([])
  })

  it('dit le refus du retrait avant le clic, et rien ne se supprime', async () => {
    caisseLue()
    await monter([], 2026)
    expect(screen.getByText(/Retirer l'ouverture de la caisse, 400,00 €, la rendrait négative le 15\/01\/2026 \(−350,00 €\)/)).toBeTruthy()
    const bouton = screen.getByRole('button', { name: 'Retirer les à-nouveaux' }) as HTMLButtonElement
    expect(bouton.disabled).toBe(true)
    await act(async () => { bouton.click() })
    expect(faux.appelsSuppression).toBe(0)
  })

  it('une caisse lue en partie retient les deux gestes, et le dit', async () => {
    caisseLue()
    caisseDuFaux.lecture = { dossierId: 'dossier-de-test', etat: 'incomplete', motif: 'les opérations de la caisse : lecture incomplète' }
    await monter([], 2026)
    await deposer(fichier(octetsUtf8(BALANCE_CORRIGEE)))
    expect(screen.getAllByText(/La caisse du dossier n’a pas pu être lue en entier/)).toHaveLength(2)
    expect((screen.getByRole('button', { name: 'Remplacer les à-nouveaux' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Retirer les à-nouveaux' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('une caisse qui tient laisse le remplacement partir', async () => {
    caisseLue()
    await monter([], 2026)
    await deposer(fichier(octetsUtf8(BALANCE_CORRIGEE.replace(/300,00/g, '350,00'))))
    expect(screen.queryByText(/rendrait négative/)).toBeTruthy() // le retrait, lui, reste refusé
    expect((screen.getByRole('button', { name: 'Remplacer les à-nouveaux' }) as HTMLButtonElement).disabled).toBe(false)
  })
})
