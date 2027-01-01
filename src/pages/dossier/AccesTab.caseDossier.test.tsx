import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AccesTab from './AccesTab'
import { ceQueDitLaCaseDossier } from '../../lib/droitsAcces'
import { QUESTION_DU_PROFIL, REFUS_SANS_LA_CASE_DOSSIER, REFUS_SANS_PROFIL } from '../../lib/caseDossier'

// LA CASE « DOSSIER » DANS L'ONGLET ACCÈS, LE DRAPEAU LEVÉ (B6b, conception 61, § 3.1) : sa colonne lue, sa case et sa phrase,
// la forme à NEUF de `changer_droits_acces`, la garde redite avant le clic (« Banque » grisée sans « Dossier »), et la question
// de la création (B6-Q3 (A)). L'état baissé est celui des autres tests de l'onglet, qui gardent l'onglet d'hier au caractère
// près ; les colonnes et les cases se calculent au chargement des modules, d'où le drapeau levé par `vi.mock`.

vi.mock('../../lib/caseDossier', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../lib/caseDossier')>(),
  CASE_DOSSIER_PREVUE: true,
  // Les lectures du client resserrées (B6c) : baissées, sauf dans le test qui offre « Un salarié » (B6B-Q1 (A)).
  get LECTURES_DU_CLIENT_RESSERREES() { return faux.resserrees },
}))
vi.mock('../../lib/situationsPubliees', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../lib/situationsPubliees')>(),
  SITUATIONS_PUBLIEES_EXPORTEES: true,
}))
vi.mock('../../lib/troisCasesDeLAcces', () => ({ TROIS_CASES_EXPORTEES: true }))
// La désignation du dossier du cabinet (LM2) a son test à part : ici, lue, et ce dossier n'est pas celui du cabinet.
vi.mock('../../lib/dossierDuCabinetLecture', () => ({
  useDesignationDuDossier: (dossierId: string) => ({ etat: 'lue', dossierId, dossierActuel: null }),
}))
vi.mock('../../components/DeuxFacteursDesComptes', () => ({ default: () => null }))
vi.mock('../../lib/reglageDuDossierLecture', () => ({
  lireLeReglageDuDossier: async (dossierId: string) => ({
    dossierId, reglage: { etat: 'bascule' }, caisse: { etat: 'exclu', statut: 'exonere' }, nature: { etat: 'lue', categorieId: null },
  }),
}))
vi.mock('../../lib/natureDesRecettesLecture', () => ({
  lireLesCategoriesDeLaNature: async (dossierId: string) => ({ dossierId, etat: 'lues', categories: [] }),
  fixerLaNatureDesRecettes: async () => { throw new Error('non jouée ici') },
}))
vi.mock('../../components/EnvoyerEmailModal', () => ({ default: () => null }))

type LigneAcces = Record<string, unknown> & { id: string; dossier_id: string }
const faux = vi.hoisted(() => ({
  lignes: [] as LigneAcces[],
  colonnes: [] as string[],
  appels: [] as { nom: string; args: Record<string, unknown> }[],
  liberer: [] as (() => void)[],
  // Un refus de `changer_droits_acces`, rendu sans attente (l'échec de la case du dirigeant).
  refus: null as string | null,
  resserrees: false,
}))

// La trace des droits (étape P1-trace) a sa lecture et son écran testés à part (traceDesDroitsLecture.test.ts, AccesTab.trace.test.tsx) :
// ici, lue en entier et vide, pour que les lectures que ce fichier compte restent celles des accès.
vi.mock('../../lib/traceDesDroitsLecture', () => ({
  lireLaTraceDuDossier: async (dossierId: string) => ({ dossierId, lignes: [], motif: null }),
  // Les adresses des accès retirés (P1T-E2, en base depuis le 11/11/2026), lues avec la trace : en entier, et aucune.
  lireLesAdressesDesAccesRetires: async (dossierId: string) => ({ dossierId, parAcces: new Map(), motif: null }),
  // Qui a ouvert un accès (P1TQ2-Q1, en base depuis le 16/11/2026), lu avec la trace : en entier, et aucune attestation.
  lireLesOuverturesAttestees: async (dossierId: string) => ({ dossierId, parTrace: new Map(), equipe: new Map(), motif: null }),
}))
vi.mock('../../lib/supabase', async () => {
  const { filtrer, predicatEq } = await import('../../test/filtresPostgrest')
  return {
    supabase: {
      functions: {
        invoke: async (nom: string, options: { body: Record<string, unknown> }) => {
          faux.appels.push({ nom, args: options.body })
          faux.lignes.push(accesNeuf('m2', String(options.body.email).trim()))
          return { data: { ok: true, compte: 'cree' }, error: null }
        },
      },
      rpc: (nom: string, args: Record<string, unknown>) => {
        faux.appels.push({ nom, args })
        if (faux.refus !== null) return Promise.resolve({ data: null, error: { message: faux.refus, code: '42501' } })
        return new Promise((r) => {
          faux.liberer.push(() => {
            const ligne = faux.lignes.find((l) => l.id === args.p_membership_id)
            // La base n'écrit que les droits non nuls (un droit nul est inchangé).
            for (const [cle, valeur] of Object.entries(args)) {
              if (ligne && cle !== 'p_membership_id' && typeof valeur === 'boolean') ligne[`droit_${cle.slice(2)}`] = valeur
            }
            r({ data: ligne ? { ...ligne } : null, error: null })
          })
        })
      },
      from: () => {
        const predicats: ReturnType<typeof predicatEq>[] = []
        let debut = 0
        let fin = Number.MAX_SAFE_INTEGER
        const chaine: Record<string, unknown> = {}
        Object.assign(chaine, {
          select: (colonnes: string) => { faux.colonnes.push(colonnes); return chaine },
          eq: (colonne: string, valeur: unknown) => { predicats.push(predicatEq(colonne, valeur)); return chaine },
          order: () => chaine,
          range: (d: number, f: number) => { debut = d; fin = f; return chaine },
          then: (suite: (r: { data: unknown[]; error: null; count: number }) => unknown) => {
            const lignes = filtrer(faux.lignes, predicats)
            return Promise.resolve({ data: lignes.slice(debut, fin + 1).map((l) => ({ ...l })), error: null, count: lignes.length })
              .then(suite)
          },
        })
        return chaine
      },
    },
  }
})

afterEach(() => { faux.lignes = []; faux.colonnes = []; faux.appels = []; faux.liberer = []; faux.refus = null; faux.resserrees = false })

const accesNeuf = (id: string, email: string): LigneAcces => ({
  id, dossier_id: 'd1', user_id: `u-${id}`, email, created_at: '2026-10-01T08:00:00Z',
  droit_ventes: false, droit_banque: false, droit_caisse: false, droit_comptes: false,
  droit_achats: false, droit_frais: false, droit_documents: false, droit_dossier: false,
})

const ouvrir = () => render(<AccesTab dossierId="d1" dossierNom="Cabinet Martin" codeEmail="abc123" versionDuDossier="v1"
  onNatureUpdated={() => {}} onDossierARelire={() => {}} />)
const laCase = (libelle: string, email: string) =>
  screen.getByRole('checkbox', { name: `Droit « ${libelle} » de ${email}` }) as HTMLInputElement
const soumettre = async () => {
  await act(async () => { fireEvent.submit(screen.getByRole('button', { name: 'Créer l\'accès' }).closest('form') as HTMLFormElement) })
}

describe('AccesTab — la case « Dossier » (B6b)', () => {
  it('levé : la colonne lue, la case et sa phrase ; « Banque » grisée sans elle, et cocher « Dossier » passe par la forme à neuf', async () => {
    faux.lignes = [accesNeuf('m1', 'client@exemple.fr')]
    ouvrir()
    await screen.findByText('client@exemple.fr')
    expect(faux.colonnes.some((c) => c.endsWith(', droit_dossier'))).toBe(true)
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toContain('Dossier')
    expect(screen.getByText(ceQueDitLaCaseDossier())).toBeTruthy()
    const dossier = laCase('Dossier', 'client@exemple.fr')
    await waitFor(() => expect(dossier.disabled).toBe(false))
    // La garde, redite avant le clic : « Banque » et « Achats » ne se cochent pas sans « Dossier », et le disent.
    for (const libelle of ['Banque', 'Achats']) {
      expect(laCase(libelle, 'client@exemple.fr').disabled, libelle).toBe(true)
      expect(laCase(libelle, 'client@exemple.fr').title, libelle).toBe(REFUS_SANS_LA_CASE_DOSSIER)
    }
    act(() => { fireEvent.click(dossier); fireEvent.click(dossier) })
    expect(faux.appels).toEqual([{
      nom: 'changer_droits_acces',
      args: {
        p_membership_id: 'm1', p_ventes: null, p_banque: null, p_caisse: null, p_comptes: null,
        p_achats: null, p_frais: null, p_documents: null, p_dossier: true,
      },
    }])
    await act(async () => { faux.liberer.forEach((l) => l()) })
    await waitFor(() => expect(laCase('Dossier', 'client@exemple.fr').checked).toBe(true))
    // « Dossier » cochée : « Banque » s'offre.
    await waitFor(() => expect(laCase('Banque', 'client@exemple.fr').disabled).toBe(false))
  })

  it('la création demande pour qui est l’accès : sans réponse rien ne part ; le salarié ne s’offre pas encore', async () => {
    ouvrir()
    await screen.findByText(QUESTION_DU_PROFIL)
    expect((screen.getByRole('radio', { name: /Un salarié/ }) as HTMLInputElement).disabled).toBe(true)
    expect((screen.getByRole('radio', { name: /Le dirigeant/ }) as HTMLInputElement).checked).toBe(false)
    fireEvent.change(screen.getByLabelText('Email du client'), { target: { value: 'dirigeant@exemple.fr' } })
    fireEvent.change(screen.getByLabelText('Mot de passe initial'), { target: { value: 'Abcdefgh1!' } })
    await soumettre()
    expect(screen.getByText(REFUS_SANS_PROFIL)).toBeTruthy()
    expect(faux.appels).toEqual([])
  })

  // B6B-Q1 (A) : « Un salarié » grisé avec sa raison jusqu'à B6c ; les lectures resserrées, il s'offre, sans raison, et l'accès
  // naît sans « Dossier » : la création seule part, aucune case n'est cochée ensuite.
  it('les lectures resserrées : « Un salarié » s’offre, et son accès naît sans la case « Dossier »', async () => {
    faux.resserrees = true
    ouvrir()
    await screen.findByText(QUESTION_DU_PROFIL)
    const salarie = screen.getByRole('radio', { name: /Un salarié/ }) as HTMLInputElement
    expect(salarie.disabled).toBe(false)
    expect(screen.queryByText(/Pas encore pour un salarié/)).toBeNull()
    fireEvent.click(salarie)
    fireEvent.change(screen.getByLabelText('Email du client'), { target: { value: 'salarie@exemple.fr' } })
    fireEvent.change(screen.getByLabelText('Mot de passe initial'), { target: { value: 'Abcdefgh1!' } })
    await soumettre()
    await waitFor(() => expect(faux.appels.map((a) => a.nom)).toEqual(['create-client-access']))
    await waitFor(() => expect(laCase('Dossier', 'salarie@exemple.fr').checked).toBe(false))
    expect(faux.appels.map((a) => a.nom)).toEqual(['create-client-access'])
    // « Banque » se dit refusée sans « Dossier », comme pour tout accès qui ne la porte pas.
    expect(laCase('Banque', 'salarie@exemple.fr').disabled).toBe(true)
  })

  it('le dirigeant : l’accès créé, relu, puis sa case « Dossier » cochée par la forme à neuf', async () => {
    ouvrir()
    await screen.findByText(QUESTION_DU_PROFIL)
    fireEvent.click(screen.getByRole('radio', { name: /Le dirigeant/ }))
    fireEvent.change(screen.getByLabelText('Email du client'), { target: { value: ' dirigeant@exemple.fr ' } })
    fireEvent.change(screen.getByLabelText('Mot de passe initial'), { target: { value: 'Abcdefgh1!' } })
    await soumettre()
    await waitFor(() => expect(faux.appels.map((a) => a.nom)).toEqual(['create-client-access', 'changer_droits_acces']))
    expect(faux.appels[1].args).toMatchObject({ p_membership_id: 'm2', p_dossier: true, p_banque: null })
    await act(async () => { faux.liberer.forEach((l) => l()) })
    await waitFor(() => expect(laCase('Dossier', 'dirigeant@exemple.fr').checked).toBe(true))
  })

  // Relecture adverse du 04/12/2026 : pendant l'écriture de la case du dirigeant, juste après la création, les cases et les
  // boutons de profil se grisent (aucun clic ignoré sans rien dire), puis se rendent une fois la relecture faite.
  it('le dirigeant : pendant l’écriture de sa case, tout est grisé — un double clic ne part qu’une fois, rien n’est ignoré en silence', async () => {
    faux.lignes = [accesNeuf('m1', 'client@exemple.fr')]
    ouvrir()
    await screen.findByText(QUESTION_DU_PROFIL)
    await screen.findByText('client@exemple.fr')
    fireEvent.click(screen.getByRole('radio', { name: /Le dirigeant/ }))
    fireEvent.change(screen.getByLabelText('Email du client'), { target: { value: 'dirigeant@exemple.fr' } })
    fireEvent.change(screen.getByLabelText('Mot de passe initial'), { target: { value: 'Abcdefgh1!' } })
    await soumettre()
    await waitFor(() => expect(faux.appels.map((a) => a.nom)).toEqual(['create-client-access', 'changer_droits_acces']))
    // L'écriture est retenue : l'état « en cours » est posé.
    const autre = laCase('Dossier', 'client@exemple.fr')
    expect(autre.disabled).toBe(true)
    expect(laCase('Dossier', 'dirigeant@exemple.fr').disabled).toBe(true)
    expect((screen.getByRole('radio', { name: /Le dirigeant/ }) as HTMLInputElement).disabled).toBe(true)
    expect((screen.getByRole('radio', { name: /Un salarié/ }) as HTMLInputElement).disabled).toBe(true)
    act(() => { fireEvent.click(autre); fireEvent.click(autre) })
    expect(faux.appels.map((a) => a.nom)).toEqual(['create-client-access', 'changer_droits_acces'])
    await act(async () => { faux.liberer.forEach((l) => l()) })
    await waitFor(() => expect(laCase('Dossier', 'dirigeant@exemple.fr').checked).toBe(true))
    await waitFor(() => expect(autre.disabled).toBe(false))
    expect((screen.getByRole('radio', { name: /Le dirigeant/ }) as HTMLInputElement).disabled).toBe(false)
  })

  // Relecture adverse du 04/12/2026 : « Caisse » se juge à la confirmation sur la ligne RELUE ; l'accès disparu de la liste
  // pendant que la fenêtre était ouverte se dit, et rien n'est appelé.
  it('« Caisse » : l’accès disparu de la liste relue pendant la fenêtre se dit, sans appel', async () => {
    faux.lignes = [{ ...accesNeuf('m1', 'client@exemple.fr'), droit_dossier: true }]
    ouvrir()
    await screen.findByText('client@exemple.fr')
    const caisse = laCase('Caisse', 'client@exemple.fr')
    await waitFor(() => expect(caisse.disabled).toBe(false))
    fireEvent.click(caisse)
    await screen.findByText('Ouvrir sa caisse à ce client ?')
    expect(faux.appels).toEqual([])
    // Une relecture passe pendant la fenêtre (une création) : m1 n'y est plus.
    faux.lignes = []
    faux.refus = 'Accès refusé à ce dossier.'
    fireEvent.click(screen.getByRole('radio', { name: /Le dirigeant/ }))
    fireEvent.change(screen.getByLabelText('Email du client'), { target: { value: 'autre@exemple.fr' } })
    fireEvent.change(screen.getByLabelText('Mot de passe initial'), { target: { value: 'Abcdefgh1!' } })
    await soumettre()
    await waitFor(() => expect(screen.getByText(/n’est plus dans la liste relue/)).toBeTruthy())
    expect(faux.appels.some((a) => a.nom === 'changer_droits_acces' && a.args.p_membership_id === 'm1')).toBe(false)
    const confirmer = screen.getByRole('button', { name: /Cocher/ }) as HTMLButtonElement
    expect(confirmer.disabled).toBe(true)
  })

  // Relecture adverse du 04/12/2026 : l'échec entre les deux gestes n'était éprouvé nulle part — la case du dirigeant
  // refusée, l'écran se taisait-il ? L'accès reste (rien n'est défait), sans la case, et le cabinet lit pourquoi et quoi faire.
  // Relecture adverse du 12/12/2026 : la case du dirigeant écrite sans réponse revenue (« Load failed ») se disait « n’a pas été
  // cochée » d'une case peut-être cochée ; elle se dit « peut-être cochée », la liste relue faisant foi.
  it('le dirigeant : la case sans réponse revenue se dit « peut-être cochée », jamais « n’a pas été cochée »', async () => {
    faux.refus = 'TypeError: Load failed'
    ouvrir()
    await screen.findByText(QUESTION_DU_PROFIL)
    fireEvent.click(screen.getByRole('radio', { name: /Le dirigeant/ }))
    fireEvent.change(screen.getByLabelText('Email du client'), { target: { value: 'dirigeant@exemple.fr' } })
    fireEvent.change(screen.getByLabelText('Mot de passe initial'), { target: { value: 'Abcdefgh1!' } })
    await soumettre()
    await waitFor(() => expect(faux.appels.map((a) => a.nom)).toEqual(['create-client-access', 'changer_droits_acces']))
    expect(await screen.findByText(/sa case « Dossier » est peut-être cochée/)).toBeTruthy()
    expect(screen.queryByText(/n’a pas été cochée/)).toBeNull()
    expect(screen.queryByText(/Load failed/)).toBeNull()
  })

  it('le dirigeant : la case refusée après la création se dit, l’accès reste sans elle', async () => {
    faux.refus = 'Accès refusé à ce dossier.'
    ouvrir()
    await screen.findByText(QUESTION_DU_PROFIL)
    fireEvent.click(screen.getByRole('radio', { name: /Le dirigeant/ }))
    fireEvent.change(screen.getByLabelText('Email du client'), { target: { value: 'dirigeant@exemple.fr' } })
    fireEvent.change(screen.getByLabelText('Mot de passe initial'), { target: { value: 'Abcdefgh1!' } })
    await soumettre()
    await waitFor(() => expect(faux.appels.map((a) => a.nom)).toEqual(['create-client-access', 'changer_droits_acces']))
    expect(await screen.findByText(/la case « Dossier » n’a pas été cochée \(Accès refusé à ce dossier\.\)/)).toBeTruthy()
    expect(laCase('Dossier', 'dirigeant@exemple.fr').checked).toBe(false)
    expect(faux.lignes.map((l) => l.email)).toEqual(['dirigeant@exemple.fr'])
  })
})

describe('Filet du 01/01/2027 — la case « Dossier » cochée se décoche (filet-droits#1)', () => {
  it('cochée, seule de ses cases, elle reste active, et un clic envoie p_dossier: false par la forme à neuf', async () => {
    faux.lignes = [{ ...accesNeuf('m1', 'client@exemple.fr'), droit_dossier: true }]
    ouvrir()
    await screen.findByText('client@exemple.fr')
    await waitFor(() => expect(laCase('Dossier', 'client@exemple.fr').disabled).toBe(false))
    expect(laCase('Dossier', 'client@exemple.fr').checked).toBe(true)
    act(() => { fireEvent.click(laCase('Dossier', 'client@exemple.fr')) })
    expect(faux.appels).toEqual([{
      nom: 'changer_droits_acces',
      args: {
        p_membership_id: 'm1', p_ventes: null, p_banque: null, p_caisse: null, p_comptes: null,
        p_achats: null, p_frais: null, p_documents: null, p_dossier: false,
      },
    }])
    await act(async () => { faux.liberer.forEach((l) => l()) })
    await waitFor(() => expect(laCase('Dossier', 'client@exemple.fr').checked).toBe(false))
  })
})
