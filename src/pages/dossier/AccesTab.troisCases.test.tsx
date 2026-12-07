import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AccesTab from './AccesTab'
import { ACHATS_REGLES_PAR_LE_RELEVE_PREVUS } from '../../lib/achatsReglesParLeReleve'
import {
  CASES_SANS_EFFET, ceQueDitLaCaseAchats, ceQueDitLaCaseAchatsSelon, ceQueDitLaCaseDocuments, ceQueDitLaCaseFrais, ceQueDitLaCaseSansEffet,
} from '../../lib/droitsAcces'

// LES TROIS CASES DE B1 DANS L'ONGLET ACCÈS (« Achats », « Notes de frais », « Documents »), LE DRAPEAU LEVÉ — avec celui
// de C4a, qu'il suppose : leurs colonnes lues, leurs cases, leurs phrases (« ne change encore rien »), et l'écriture par la
// forme à HUIT de `changer_droits_acces`, le seul droit cliqué non nul. Les colonnes et les cases se calculent au chargement
// des modules : le drapeau est levé depuis le 03/12/2026 (l'état réel), et l'état baissé est celui des autres tests de
// l'onglet, qui gardent l'onglet d'hier, et de troisCasesDeLAcces.test.ts (`domainesSelonLesMigrations`,
// `demandeDeChangementSelonLaForme`).

vi.mock('../../lib/situationsPubliees', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../lib/situationsPubliees')>(),
  SITUATIONS_PUBLIEES_EXPORTEES: true,
}))
vi.mock('../../lib/troisCasesDeLAcces', () => ({ TROIS_CASES_EXPORTEES: true }))
// La case « Dossier » (B6a, rangée dans l'export sous 296) baissée : ce fichier joue B1 seul, la forme à HUIT ; la forme à
// neuf, qui envoie aussi `p_dossier`, se joue dans AccesTab.caseDossier.test.tsx.
vi.mock('../../lib/caseDossier', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../lib/caseDossier')>(),
  CASE_DOSSIER_PREVUE: false,
}))
// La migration des documents (B2) : ses deux états joués par un accesseur — baissé, l'état d'avant le 03/12/2026 ; levé,
// l'état réel depuis, la case « Documents » dit ce qu'elle ouvre (étape B3a).
const drapeau = vi.hoisted(() => ({ documents: false, achats: false, frais: false }))
vi.mock('../../lib/documentsEtDemandes', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../lib/documentsEtDemandes')>()
  return { ...original, get DOCUMENTS_ET_DEMANDES_PREVUS() { return drapeau.documents } }
})
// La migration des achats (B4) : de même (levé depuis le 03/12/2026) ; levé, la case « Achats » dit ce qu'elle ouvre (étape B5).
vi.mock('../../lib/achatsClient', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../lib/achatsClient')>()
  return { ...original, get ACHATS_DU_CLIENT_PREVUS() { return drapeau.achats } }
})
// La migration des notes de frais (B7) : de même (levée depuis le 03/12/2026) ; levée, la case « Notes de frais » dit ce
// qu'elle ouvre (étape B8), et « Achats » les notes du dossier.
vi.mock('../../lib/notesDeFrais', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../lib/notesDeFrais')>()
  return { ...original, get NOTES_DE_FRAIS_PREVUES() { return drapeau.frais } }
})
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
      rpc: (nom: string, args: Record<string, unknown>) => {
        faux.appels.push({ nom, args })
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

afterEach(() => {
  faux.lignes = []; faux.colonnes = []; faux.appels = []; faux.liberer = []; drapeau.documents = false; drapeau.achats = false
  drapeau.frais = false
})

const acces = (id: string, email: string): LigneAcces => ({
  id, dossier_id: 'd1', user_id: `u-${id}`, email, created_at: '2026-10-01T08:00:00Z',
  droit_ventes: false, droit_banque: false, droit_caisse: false, droit_comptes: false,
  droit_achats: false, droit_frais: false, droit_documents: true,
})

describe('AccesTab — les trois cases de B1', () => {
  it('levé : les trois colonnes lues, les trois cases et leurs phrases ; cocher « Notes de frais » passe par la forme à huit, puis relit', async () => {
    faux.lignes = [acces('m1', 'client@exemple.fr')]
    render(<AccesTab dossierId="d1" dossierNom="Cabinet Martin" codeEmail="abc123" versionDuDossier="v1" onNatureUpdated={() => {}} onDossierARelire={() => {}} />)
    await screen.findByText('client@exemple.fr')
    expect(faux.colonnes.some((c) => ['droit_achats', 'droit_frais', 'droit_documents', 'droit_comptes'].every((n) => c.includes(n))))
      .toBe(true)
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(
      expect.arrayContaining(['Comptes', 'Achats', 'Notes de frais', 'Documents']))
    for (const d of CASES_SANS_EFFET) {
      expect(ceQueDitLaCaseSansEffet(d)).toContain('ne change encore rien')
      expect(screen.getByText(ceQueDitLaCaseSansEffet(d))).toBeTruthy()
    }
    // La case lue en base se montre telle quelle : « Documents » cochée, « Achats » non.
    expect((await screen.findByRole('checkbox', { name: 'Droit « Documents » de client@exemple.fr' }) as HTMLInputElement).checked)
      .toBe(true)
    expect((screen.getByRole('checkbox', { name: 'Droit « Achats » de client@exemple.fr' }) as HTMLInputElement).checked).toBe(false)
    const caseFrais = await screen.findByRole('checkbox', { name: 'Droit « Notes de frais » de client@exemple.fr' })
    await waitFor(() => expect((caseFrais as HTMLInputElement).disabled).toBe(false))
    act(() => { fireEvent.click(caseFrais); fireEvent.click(caseFrais) })
    expect(faux.appels).toEqual([{
      nom: 'changer_droits_acces',
      args: {
        p_membership_id: 'm1', p_ventes: null, p_banque: null, p_caisse: null, p_comptes: null,
        p_achats: null, p_frais: true, p_documents: null,
      },
    }])
    await act(async () => { faux.liberer.forEach((l) => l()) })
    await waitFor(() => expect((screen.getByRole('checkbox', { name: 'Droit « Notes de frais » de client@exemple.fr' }) as HTMLInputElement)
      .checked).toBe(true))
    expect((screen.getByRole('checkbox', { name: 'Droit « Documents » de client@exemple.fr' }) as HTMLInputElement).checked).toBe(true)
  })

  it('la case « Documents » sous les deux états de sa migration : « ne change encore rien », puis ce qu’elle ouvre', async () => {
    faux.lignes = [acces('m1', 'client@exemple.fr')]
    const baisse = render(<AccesTab dossierId="d1" dossierNom="Cabinet Martin" codeEmail="abc123" versionDuDossier="v1" onNatureUpdated={() => {}} onDossierARelire={() => {}} />)
    await screen.findByText('client@exemple.fr')
    expect(screen.getByText(ceQueDitLaCaseSansEffet('documents'))).toBeTruthy()
    expect(screen.queryByText(ceQueDitLaCaseDocuments())).toBeNull()
    baisse.unmount()
    drapeau.documents = true
    render(<AccesTab dossierId="d1" dossierNom="Cabinet Martin" codeEmail="abc123" versionDuDossier="v1" onNatureUpdated={() => {}} onDossierARelire={() => {}} />)
    await screen.findByText('client@exemple.fr')
    expect(screen.getByText(ceQueDitLaCaseDocuments())).toBeTruthy()
    expect(screen.queryByText(ceQueDitLaCaseSansEffet('documents'))).toBeNull()
    expect(screen.getByText(ceQueDitLaCaseSansEffet('achats'))).toBeTruthy()
    expect(screen.getByText(ceQueDitLaCaseSansEffet('frais'))).toBeTruthy()
  })

  it('la case « Achats » sous les deux états de sa migration : « ne change encore rien », puis ce qu’elle ouvre', async () => {
    faux.lignes = [acces('m1', 'client@exemple.fr')]
    const baisse = render(<AccesTab dossierId="d1" dossierNom="Cabinet Martin" codeEmail="abc123" versionDuDossier="v1" onNatureUpdated={() => {}} onDossierARelire={() => {}} />)
    await screen.findByText('client@exemple.fr')
    expect(screen.getByText(ceQueDitLaCaseSansEffet('achats'))).toBeTruthy()
    expect(screen.queryByText(ceQueDitLaCaseAchats())).toBeNull()
    baisse.unmount()
    drapeau.achats = true
    render(<AccesTab dossierId="d1" dossierNom="Cabinet Martin" codeEmail="abc123" versionDuDossier="v1" onNatureUpdated={() => {}} onDossierARelire={() => {}} />)
    await screen.findByText('client@exemple.fr')
    expect(screen.getByText(ceQueDitLaCaseAchats())).toBeTruthy()
    expect(screen.queryByText(ceQueDitLaCaseSansEffet('achats'))).toBeNull()
    expect(screen.getByText(ceQueDitLaCaseSansEffet('frais'))).toBeTruthy()
  })

  it('la case « Notes de frais » sous les deux états de sa migration : « ne change encore rien », puis ce qu’elle ouvre ; « Achats » dit alors les notes', async () => {
    faux.lignes = [acces('m1', 'client@exemple.fr')]
    drapeau.achats = true
    const baisse = render(<AccesTab dossierId="d1" dossierNom="Cabinet Martin" codeEmail="abc123" versionDuDossier="v1" onNatureUpdated={() => {}} onDossierARelire={() => {}} />)
    await screen.findByText('client@exemple.fr')
    expect(screen.getByText(ceQueDitLaCaseSansEffet('frais'))).toBeTruthy()
    expect(screen.queryByText(ceQueDitLaCaseFrais())).toBeNull()
    expect(screen.getByText(ceQueDitLaCaseAchatsSelon(false, ACHATS_REGLES_PAR_LE_RELEVE_PREVUS))).toBeTruthy()
    baisse.unmount()
    drapeau.frais = true
    render(<AccesTab dossierId="d1" dossierNom="Cabinet Martin" codeEmail="abc123" versionDuDossier="v1" onNatureUpdated={() => {}} onDossierARelire={() => {}} />)
    await screen.findByText('client@exemple.fr')
    expect(screen.getByText(ceQueDitLaCaseFrais())).toBeTruthy()
    expect(screen.queryByText(ceQueDitLaCaseSansEffet('frais'))).toBeNull()
    expect(screen.getByText(ceQueDitLaCaseAchatsSelon(true, ACHATS_REGLES_PAR_LE_RELEVE_PREVUS))).toBeTruthy()
    expect(screen.queryByText(ceQueDitLaCaseAchatsSelon(false, ACHATS_REGLES_PAR_LE_RELEVE_PREVUS))).toBeNull()
    expect(screen.getByText(ceQueDitLaCaseSansEffet('documents'))).toBeTruthy()
  })
})
