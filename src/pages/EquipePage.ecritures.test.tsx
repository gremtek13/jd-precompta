import { COUPURE_AVANT_LA_REPONSE } from '../lib/coupureDuReseau'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import EquipePage from './EquipePage'
import type { CabinetAdmin, Dossier, DossierAssignation } from '../lib/types'

// ASSIGNER UN DOSSIER À UN COMPTABLE JETAIT LE RÉSULTAT DE L'ÉCRITURE (09/10/2026, `ecrituresVerifiees.test.ts`) :
// refusée, la relecture remettait la case comme avant, sans un mot — et le comptable gardait, ou n'avait jamais, l'accès
// au dossier que le chef croyait lui avoir retiré ou donné. C'est une écriture qui décide de QUI VOIT QUOI. Rouges sur
// le code d'avant.
const faux = vi.hoisted(() => ({
  assignations: [] as DossierAssignation[],
  refus: null as string | null,
  // Les écritures parties (insertions et suppressions), et un retrait que la RLS écarte sans erreur : aucune ligne rendue.
  ecritures: 0,
  retraitSansLigne: false,
  // Le rôle d'un membre : une mise à jour que la base écarte sans erreur (aucune ligne écrite).
  roles: [] as unknown[],
  roleSansLigne: false,
  // Les filtres de chaque retrait d'un membre (`cabinet_admins`), et une liste des dossiers lue en partie.
  retraitsDeMembre: [] as Record<string, unknown>[],
  partielle: false,
  // Le refus d'un retrait de membre (`cabinet_admins`) : nul, le retrait passe.
  refusRetraitMembre: null as { message: string } | null,
}))

vi.mock('../lib/supabase', async () => {
  const { filtrer, predicatEq } = await import('../test/filtresPostgrest')
  return {
    supabase: {
      from: (table: string) => {
        const c: Record<string, unknown> = {}
        let operation: 'select' | 'insert' | 'delete' | 'update' = 'select'
        let insertion: Record<string, unknown> = {}
        const predicats: ReturnType<typeof predicatEq>[] = []
        const filtres: Record<string, unknown> = {}
        Object.assign(c, {
          select: () => c,
          maybeSingle: () => c,
          insert: (valeur: Record<string, unknown>) => { operation = 'insert'; insertion = valeur; return c },
          delete: () => { operation = 'delete'; return c },
          update: (valeur: Record<string, unknown>) => { operation = 'update'; faux.roles.push(valeur); return c },
          eq: (colonne: string, valeur: unknown) => {
            filtres[colonne] = valeur
            if (colonne !== 'cabinet_id') predicats.push(predicatEq(colonne, valeur))
            return c
          },
          order: () => c,
          range: () => c,
          then: (suite: (r: unknown) => unknown) => {
            if (operation !== 'select') {
              faux.ecritures += 1
              if (table === 'cabinet_admins' && operation === 'delete') {
                faux.retraitsDeMembre.push({ ...filtres })
                if (faux.refusRetraitMembre) return Promise.resolve({ data: null, error: faux.refusRetraitMembre }).then(suite)
                return Promise.resolve({ data: { user_id: filtres.user_id }, error: null }).then(suite)
              }
              if (operation === 'update') {
                return Promise.resolve({ data: faux.roleSansLigne ? null : { user_id: 'u-comptable' }, error: null }).then(suite)
              }
              if (operation === 'delete' && faux.retraitSansLigne) return Promise.resolve({ data: null, error: null }).then(suite)
              // Refusée, l'écriture n'applique rien : la relecture rend la case telle qu'elle est restée.
              if (faux.refus) return Promise.resolve({ data: null, error: { message: faux.refus } }).then(suite)
              if (operation === 'delete') {
                const visees = filtrer(faux.assignations, predicats)
                faux.assignations = faux.assignations.filter((a) => !visees.includes(a))
                return Promise.resolve({ data: visees[0] ? { id: visees[0].id } : null, error: null }).then(suite)
              } else {
                faux.assignations = [...faux.assignations, {
                  id: `a-${faux.assignations.length + 1}`, dossier_id: String(insertion.dossier_id), user_id: String(insertion.user_id),
                  created_at: '2026-10-09T09:00:00Z',
                }]
              }
              return Promise.resolve({ data: null, error: null }).then(suite)
            }
            const lignes: readonly unknown[] = table === 'cabinet_admins' ? [membre()]
              : table === 'dossiers' ? [dossier()]
                : table === 'dossier_assignations' ? faux.assignations : []
            // Lue en partie : les assignations reviennent sans total annoncé, donc sans garantie que ce soit tout.
            const annonce = faux.partielle && table === 'dossier_assignations' ? null : lignes.length
            return Promise.resolve({ data: lignes, error: null, count: annonce }).then(suite)
          },
        })
        return c
      },
    },
  }
})

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: null, monCabinetId: 'cab1' }) }))

function membre(o: Partial<CabinetAdmin> = {}): CabinetAdmin {
  return { user_id: 'u-comptable', cabinet_id: 'cab1', role: 'comptable', email: 'comptable@exemple.test', ...o }
}

function dossier(o: Partial<Dossier> = {}): Dossier {
  return {
    id: 'd1', nom: 'Dossier fictif', cabinet_id: 'cab1', siret: '12345678901234', contact_nom: null, contact_email: null,
    archive: false, created_at: '2026-01-05T09:00:00Z', updated_at: '2026-01-05T09:00:00Z', code_email: 'abc123', assujetti_tva: true,
    statut_tva: 'redevable', article_exoneration: null, numero_tva_attribue: false, tva_periodicite: 'trimestrielle',
    tva_sur_debits: false, mode_comptable: 'tresorerie', compte_notes_de_frais: '108000', code_naf: null, libelle_naf: null,
    adresse: null, ventes_par_les_factures: false, ventes_par_les_factures_depuis: null, reprise_des_factures_le: null, categorie_recettes_client: null, ...o,
  }
}

const assignation = (): DossierAssignation => ({ id: 'a-1', dossier_id: 'd1', user_id: 'u-comptable', created_at: '2026-09-01T09:00:00Z' })

beforeEach(() => {
  faux.assignations = []
  faux.refus = null
  faux.ecritures = 0
  faux.retraitSansLigne = false
  faux.roles = []
  faux.roleSansLigne = false
  faux.retraitsDeMembre = []
  faux.partielle = false
  faux.refusRetraitMembre = null
})
afterEach(() => { vi.restoreAllMocks() })

async function cocherLeDossier() {
  render(<MemoryRouter><EquipePage /></MemoryRouter>)
  const gerer = await screen.findByRole('button', { name: /dossiers? — gérer/ })
  await act(async () => { gerer.click() })
  const caseDossier = screen.getByRole('checkbox', { name: 'Dossier fictif' })
  await act(async () => { fireEvent.click(caseDossier) })
  return caseDossier as HTMLInputElement
}

describe('EquipePage — une assignation refusée se dit', () => {
  it('une assignation refusée le dit avec la raison de la base, et la case reste décochée', async () => {
    faux.refus = 'permission denied for table dossier_assignations'
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    const caseDossier = await cocherLeDossier()

    expect(alerte).toHaveBeenCalledWith('L’assignation n’a pas pu être ajoutée : permission denied for table dossier_assignations.')
    expect(faux.assignations).toEqual([])
    expect(caseDossier.checked).toBe(false)
  })

  it('un retrait d’assignation refusé le dit, et l’accès reste', async () => {
    faux.assignations = [assignation()]
    faux.refus = 'JWT expired'
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    const caseDossier = await cocherLeDossier()

    expect(alerte).toHaveBeenCalledWith('L’assignation n’a pas pu être retirée : JWT expired.')
    expect(faux.assignations).toHaveLength(1)
    expect(caseDossier.checked).toBe(true)
  })

  it('une assignation acceptée ne dit rien, et la case suit la base', async () => {
    // Le garde SYMÉTRIQUE : sans lui, « dit son refus » serait satisfait par un écran qui crie à chaque case.
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    await cocherLeDossier()

    expect(alerte).not.toHaveBeenCalled()
    expect(faux.assignations.map((a) => a.dossier_id)).toEqual(['d1'])
    expect((screen.getByRole('checkbox', { name: 'Dossier fictif' }) as HTMLInputElement).checked).toBe(true)
  })
})

describe('EquipePage — relecture adverse du 12/12/2026', () => {
  it('deux clics sur une case d’assignation dans le même geste n’écrivent qu’une fois', async () => {
    // Le second partait sur l'état d'avant le premier : une seconde insertion, que l'unicité refuse — et l'écran disait
    // « n'a pas pu être ajoutée » d'une assignation pourtant faite.
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    render(<MemoryRouter><EquipePage /></MemoryRouter>)
    const gerer = await screen.findByRole('button', { name: /dossiers? — gérer/ })
    await act(async () => { gerer.click() })
    const caseDossier = screen.getByRole('checkbox', { name: 'Dossier fictif' })
    await act(async () => { fireEvent.click(caseDossier); fireEvent.click(caseDossier) })
    expect(faux.ecritures).toBe(1)
    expect(alerte).not.toHaveBeenCalled()
  })

  it('un retrait d’assignation que la base écarte sans erreur (aucune ligne retirée) se dit', async () => {
    faux.assignations = [assignation()]
    faux.retraitSansLigne = true
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    const caseDossier = await cocherLeDossier()
    expect(alerte).toHaveBeenCalledTimes(1)
    expect(String(alerte.mock.calls[0][0])).toMatch(/^L’assignation n’a pas pu être retirée : /)
    expect(caseDossier.checked).toBe(true)
  })

  it('un changement de rôle que la base n’écrit pas (aucune ligne rendue) se dit, au lieu d’un retour muet', async () => {
    faux.roleSansLigne = true
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    render(<MemoryRouter><EquipePage /></MemoryRouter>)
    const choix = await screen.findByRole('combobox', { name: /^Rôle actuel/ })
    await act(async () => { fireEvent.change(choix, { target: { value: 'comptable_en_chef' } }) })
    expect(faux.roles).toEqual([{ role: 'comptable_en_chef' }])
    expect(alerte).toHaveBeenCalledTimes(1)
    expect(String(alerte.mock.calls[0][0])).toMatch(/^Le rôle de comptable@exemple\.test n’a pas été changé : /)
  })

  it('le mot de passe saisi, en clair, ne reste pas dans la fenêtre après « Annuler »', async () => {
    render(<MemoryRouter><EquipePage /></MemoryRouter>)
    await screen.findByRole('button', { name: /dossiers? — gérer/ })
    await act(async () => { screen.getByRole('button', { name: '+ Ajouter un membre' }).click() })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'nouveau@exemple.test' } })
    fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: 'Secret-2026!x' } })
    await act(async () => { screen.getByRole('button', { name: 'Annuler' }).click() })
    expect(screen.queryByText(/Secret-2026/)).toBeNull()
    await act(async () => { screen.getByRole('button', { name: '+ Ajouter un membre' }).click() })
    expect((screen.getByLabelText('Mot de passe') as HTMLInputElement).value).toBe('')
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('')
  })
})

describe('EquipePage — trois restes de la relecture du 12/12/2026', () => {
  it('sur une liste lue en partie, les cases d’assignation sont grisées, le disent, et n’écrivent rien', async () => {
    // Comme l'onglet Accès : une affectation qu'on ne voit pas ne se juge pas, et une case cochée d'ici partirait d'une liste
    // où le dossier, ou son assignation, peut manquer.
    faux.partielle = true
    faux.assignations = [assignation()]
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    render(<MemoryRouter><EquipePage /></MemoryRouter>)
    const gerer = await screen.findByRole('button', { name: /dossiers? — gérer/ })
    await act(async () => { gerer.click() })
    const cases = screen.getAllByRole('checkbox', { name: 'Dossier fictif' }) as HTMLInputElement[]
    expect(cases.length).toBeGreaterThan(0)
    expect(cases.every((c) => c.disabled)).toBe(true)
    expect(screen.getByText(/ne se changent pas d’ici avant sa relecture/)).toBeTruthy()
    await act(async () => { fireEvent.click(cases[0]) })
    expect(faux.ecritures).toBe(0)
    expect(alerte).not.toHaveBeenCalled()
  })

  it('« Retirer » vise le membre dans CE cabinet — la clé de `cabinet_admins` est (user_id, cabinet_id)', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    render(<MemoryRouter><EquipePage /></MemoryRouter>)
    const retirer = await screen.findByRole('button', { name: 'Retirer' })
    await act(async () => { retirer.click() })
    expect(faux.retraitsDeMembre).toEqual([{ user_id: 'u-comptable', cabinet_id: 'cab1' }])
    expect(alerte).not.toHaveBeenCalled()
  })

  it('deux clics sur « Retirer » dans le même geste ne retirent qu’une fois, et ne disent aucun refus', async () => {
    // Le second partait du même rendu : sa suppression ne trouvait plus la ligne, et l'écran disait « aucune ligne retirée »
    // d'un membre que le premier venait de retirer.
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    render(<MemoryRouter><EquipePage /></MemoryRouter>)
    const retirer = await screen.findByRole('button', { name: 'Retirer' })
    await act(async () => { fireEvent.click(retirer); fireEvent.click(retirer) })
    expect(faux.retraitsDeMembre).toHaveLength(1)
    expect(alerte).not.toHaveBeenCalled()
  })
})

// LE MESSAGE BRUT D'UN REFUS (relecture adverse du 12/12/2026) : « Retirer » disait le message seul (« TypeError: Load failed » au
// téléphone, l'anglais de la base, ou « la ligne était déjà retirée… » sans dire de quoi) ; une coupure, sous « n’a pas pu être »,
// affirmait un échec que la base a pu ne pas rendre.
describe('EquipePage — un refus se dit sous sa phrase, une coupure sans affirmer l’échec', () => {
  async function retirerLeMembre() {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    render(<MemoryRouter><EquipePage /></MemoryRouter>)
    const retirer = await screen.findByRole('button', { name: 'Retirer' })
    await act(async () => { retirer.click() })
    return alerte
  }

  it('« Retirer » refusé par la base : la phrase nomme le membre, puis la raison', async () => {
    faux.refusRetraitMembre = { message: 'permission denied for table cabinet_admins' }
    const alerte = await retirerLeMembre()
    expect(alerte).toHaveBeenCalledWith('comptable@exemple.test n’a pas été retiré du cabinet : permission denied for table cabinet_admins.')
  })

  it('« Retirer » sans réponse (connexion coupée) : ni l’anglais du navigateur ni « n’a pas été retiré »', async () => {
    faux.refusRetraitMembre = { message: 'TypeError: Load failed' }
    const alerte = await retirerLeMembre()
    expect(alerte).toHaveBeenCalledTimes(1)
    const texte = String(alerte.mock.calls[0][0])
    expect(texte).toBe(COUPURE_AVANT_LA_REPONSE)
  })

  it('une assignation sans réponse (connexion coupée) : l’issue inconnue, jamais « n’a pas pu être ajoutée »', async () => {
    faux.refus = 'TypeError: Load failed'
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    await cocherLeDossier()
    expect(alerte).toHaveBeenCalledWith(COUPURE_AVANT_LA_REPONSE)
  })
})
