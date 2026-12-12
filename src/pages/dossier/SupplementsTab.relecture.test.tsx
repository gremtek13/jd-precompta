import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SupplementsTab from './SupplementsTab'
import type { CompteCourantAssocie, MouvementCca } from '../../lib/cca'
import type { Supplement } from '../../lib/supplements'

// RELECTURE ADVERSE DES PRESTATIONS PONCTUELLES ET DES COMPTES COURANTS (12/12/2026). Ce que ce fichier garde :
//   - le vide ne s'affirme que d'une liste lue en entier : refusées, les prestations et les comptes disaient « Aucune… » ;
//   - un solde de compte courant tiré d'un historique lu en partie ne se montre pas : le bandeau le disait FAUX, la carte et la
//     fenêtre l'affichaient quand même, et la fenêtre disait « Aucun mouvement enregistré » d'un historique refusé ;
//   - une mise à jour lit la ligne qu'elle écrit et retient la version lue : sans ligne rendue, elle ne se dit pas faite ;
//   - « Marquer facturée » passe un verrou `useRef` ;
//   - un refus se dit en français, et une coupure ne se dit pas « refusée » d'un geste peut-être fait.

type Table = 'supplements' | 'comptes_courants_associes' | 'mouvements_cca' | 'factures_emises'

const faux = vi.hoisted(() => ({
  lignes: {} as Record<string, Record<string, unknown>[]>,
  // Les lectures refusées, par table.
  refusLecture: {} as Record<string, string>,
  // L'erreur rendue à une écriture, par table (une coupure : un message du navigateur sans code).
  erreurEcriture: {} as Record<string, { message: string; code?: string }>,
  // Les mises à jour parties : leur table, ce qu'elles écrivent, et leurs filtres.
  misesAJour: [] as { table: string; valeurs: Record<string, unknown>; filtres: [string, unknown][] }[],
  // La réponse d'une mise à jour attend que le test la libère.
  porte: null as Promise<void> | null,
}))

vi.mock('../../lib/supabase', async () => {
  const { filtrer, predicatEq, predicatIn, predicatIs } = await import('../../test/filtresPostgrest')
  return {
    supabase: {
      from: (table: Table) => {
        const predicats: ReturnType<typeof predicatEq>[] = []
        const filtres: [string, unknown][] = []
        let geste: 'lecture' | 'maj' | 'insertion' | 'suppression' = 'lecture'
        let valeurs: Record<string, unknown> = {}
        const chaine: Record<string, unknown> = {}
        const ecrire = () => {
          const erreur = faux.erreurEcriture[table]
          if (erreur) return { data: null, error: erreur }
          const visees = filtrer(faux.lignes[table] ?? [], predicats)
          if (geste === 'maj') {
            faux.lignes[table] = (faux.lignes[table] ?? []).map((l) => (visees.includes(l) ? { ...l, ...valeurs } : l))
          }
          if (geste === 'suppression') faux.lignes[table] = (faux.lignes[table] ?? []).filter((l) => !visees.includes(l))
          return { data: visees[0] ? { id: visees[0].id } : null, error: null }
        }
        Object.assign(chaine, {
          select: () => chaine,
          eq: (c: string, v: unknown) => { predicats.push(predicatEq(c, v)); filtres.push([c, v]); return chaine },
          is: (c: string, v: unknown) => { predicats.push(predicatIs(c, v)); filtres.push([c, v]); return chaine },
          in: (c: string, v: unknown[]) => { predicats.push(predicatIn(c, v)); return chaine },
          order: () => chaine,
          range: () => chaine,
          update: (v: Record<string, unknown>) => { geste = 'maj'; valeurs = v; return chaine },
          insert: (v: Record<string, unknown>) => { geste = 'insertion'; valeurs = v; return chaine },
          delete: () => { geste = 'suppression'; return chaine },
          maybeSingle: () => {
            if (geste === 'maj') faux.misesAJour.push({ table, valeurs, filtres })
            return (faux.porte ?? Promise.resolve()).then(ecrire)
          },
          then: (suite: (r: unknown) => unknown) => {
            if (geste === 'maj') faux.misesAJour.push({ table, valeurs, filtres })
            if (geste !== 'lecture') {
              const erreur = faux.erreurEcriture[table] ?? null
              if (!erreur && geste === 'insertion') faux.lignes[table] = [...(faux.lignes[table] ?? []), { id: `n${(faux.lignes[table] ?? []).length + 1}`, ...valeurs }]
              return Promise.resolve({ data: null, error: erreur }).then(suite)
            }
            if (faux.refusLecture[table]) return Promise.resolve({ data: null, error: { message: faux.refusLecture[table] }, count: null }).then(suite)
            const lignes = filtrer(faux.lignes[table] ?? [], predicats)
            return Promise.resolve({ data: lignes, error: null, count: lignes.length }).then(suite)
          },
        })
        return chaine
      },
    },
  }
})

function supplement(o: Partial<Supplement> = {}): Supplement {
  return {
    id: 's1', dossier_id: 'd1', type: 'situation_intermediaire', libelle: 'Situation au 30 juin', montant_ht: 400,
    statut: 'a_facturer', date_demande: '2026-07-01', facture_id: null, notes: null, created_at: '2026-07-01T09:00:00Z', ...o,
  }
}
function compte(o: Partial<CompteCourantAssocie> = {}): CompteCourantAssocie {
  return { id: 'c1', dossier_id: 'd1', nom_associe: 'ASSOCIE FICTIF', taux_interet_annuel: null, created_at: '2026-09-01T10:00:00Z', ...o }
}
function mouvement(o: Partial<MouvementCca> = {}): MouvementCca {
  return { id: 'm1', compte_id: 'c1', date: '2026-03-10', type: 'apport', montant: 1500, libelle: 'Apport initial', created_at: '2026-03-10T09:00:00Z', ...o }
}

beforeEach(() => {
  faux.lignes = {
    supplements: [{ ...supplement() }],
    comptes_courants_associes: [{ ...compte() }],
    mouvements_cca: [{ ...mouvement() }],
    factures_emises: [],
  }
  faux.refusLecture = {}
  faux.erreurEcriture = {}
  faux.misesAJour = []
  faux.porte = null
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})
afterEach(() => { vi.restoreAllMocks() })

async function monter() {
  render(<SupplementsTab dossierId="d1" />)
  await act(async () => {})
}

describe('SupplementsTab — le vide et le solde ne s’affirment que d’une lecture entière', () => {
  it('des prestations refusées ne se disent pas « aucune »', async () => {
    faux.refusLecture = { supplements: 'refus simulé' }
    await monter()
    expect(screen.getByText('Les prestations ponctuelles n’ont pas pu être lues.')).toBeTruthy()
    expect(screen.queryAllByText(/Aucune prestation ponctuelle/)).toHaveLength(0)
  })

  it('des comptes refusés ne se disent pas « aucun »', async () => {
    faux.refusLecture = { comptes_courants_associes: 'refus simulé' }
    await monter()
    expect(screen.getByText('Les comptes courants d’associés n’ont pas pu être lus.')).toBeTruthy()
    expect(screen.queryAllByText(/Aucun compte courant/)).toHaveLength(0)
  })

  it('un historique refusé ne donne aucun solde, ni sur la carte ni dans la fenêtre', async () => {
    faux.refusLecture = { mouvements_cca: 'refus simulé' }
    await monter()
    const carte = screen.getByText('ASSOCIE FICTIF').closest('.card') as HTMLElement
    expect(within(carte).getByText('non calculé : l’historique n’a pas pu être lu en entier')).toBeTruthy()
    expect(within(carte).queryAllByText(/0,00/)).toHaveLength(0)

    await act(async () => { within(carte).getByRole('button', { name: 'Mouvements' }).click() })
    const fenetre = screen.getByRole('dialog')
    expect(within(fenetre).queryAllByText(/Aucun mouvement enregistré/)).toHaveLength(0)
    expect(within(fenetre).getAllByText(/n’a pas pu être lu en entier/).length).toBeGreaterThan(0)
    expect(within(fenetre).queryAllByText(/0,00/)).toHaveLength(0)
  })

  it('un historique lu en entier donne son solde', async () => {
    await monter()
    const carte = screen.getByText('ASSOCIE FICTIF').closest('.card') as HTMLElement
    expect(within(carte).getByText(/1\s500,00/)).toBeTruthy()
  })
})

describe('SupplementsTab — « Marquer facturée »', () => {
  async function ouvrir() {
    await monter()
    await act(async () => { screen.getByRole('button', { name: 'Marquer facturée' }).click() })
    return within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirmer' })
  }

  it('ne part qu’une fois sous deux clics du même rendu, et retient le statut lu', async () => {
    let liberer = () => {}
    faux.porte = new Promise<void>((r) => { liberer = r })
    const confirmer = await ouvrir()
    await act(async () => { confirmer.click(); confirmer.click() })
    await act(async () => { liberer() })
    expect(faux.misesAJour).toHaveLength(1)
    expect(faux.misesAJour[0].filtres).toContainEqual(['statut', 'a_facturer'])
  })

  it('une prestation déjà facturée ailleurs ne se dit pas marquée', async () => {
    const confirmer = await ouvrir()
    faux.lignes.supplements = [{ ...supplement({ statut: 'facturee' }) }]
    await act(async () => { confirmer.click() })
    expect(within(screen.getByRole('dialog')).getByText(/a changé depuis/)).toBeTruthy()
  })

  it('une coupure se dit en français, le geste peut-être fait', async () => {
    faux.erreurEcriture = { supplements: { message: 'TypeError: Load failed', code: '' } }
    const confirmer = await ouvrir()
    await act(async () => { confirmer.click() })
    const dit = within(screen.getByRole('dialog')).getByText(/coupée/).textContent ?? ''
    expect(dit).toContain('la prestation est peut-être marquée facturée')
    expect(dit).not.toContain('Load failed')
  })
})

describe('SupplementsTab — les fiches se mettent à jour sur la version lue', () => {
  it('la prestation modifiée ailleurs ne s’écrase pas, et le formulaire le dit', async () => {
    await monter()
    await act(async () => { within(screen.getByText('Situation au 30 juin').closest('tr')!).getByRole('button', { name: 'Modifier' }).click() })
    faux.lignes.supplements = [{ ...supplement({ libelle: 'Changé ailleurs' }) }]
    fireEvent.change(screen.getByLabelText('Libellé'), { target: { value: 'Situation au 30 septembre' } })
    await act(async () => { fireEvent.submit(screen.getByLabelText('Libellé').closest('form')!) })
    expect(faux.misesAJour[0].filtres).toContainEqual(['libelle', 'Situation au 30 juin'])
    expect(faux.lignes.supplements[0].libelle).toBe('Changé ailleurs')
    expect(screen.getByRole('dialog').textContent).toMatch(/a changé depuis/)
  })

  it('le compte courant modifié ailleurs ne s’écrase pas', async () => {
    await monter()
    const carte = screen.getByText('ASSOCIE FICTIF').closest('.card') as HTMLElement
    await act(async () => { within(carte).getByRole('button', { name: 'Modifier' }).click() })
    faux.lignes.comptes_courants_associes = [{ ...compte({ nom_associe: 'AUTRE NOM' }) }]
    fireEvent.change(screen.getByLabelText('Nom de l\'associé'), { target: { value: 'NOM CORRIGÉ' } })
    await act(async () => { fireEvent.submit(screen.getByLabelText('Nom de l\'associé').closest('form')!) })
    expect(faux.lignes.comptes_courants_associes[0].nom_associe).toBe('AUTRE NOM')
    expect(screen.getByRole('dialog').textContent).toMatch(/a changé depuis/)
  })

  it('une modification qui passe ferme la fenêtre', async () => {
    await monter()
    await act(async () => { within(screen.getByText('Situation au 30 juin').closest('tr')!).getByRole('button', { name: 'Modifier' }).click() })
    fireEvent.change(screen.getByLabelText('Libellé'), { target: { value: 'Situation au 30 septembre' } })
    await act(async () => { fireEvent.submit(screen.getByLabelText('Libellé').closest('form')!) })
    expect(faux.lignes.supplements[0].libelle).toBe('Situation au 30 septembre')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('une coupure à l’enregistrement se dit en français, la prestation peut-être enregistrée', async () => {
    faux.erreurEcriture = { supplements: { message: 'TypeError: Failed to fetch', code: '' } }
    await monter()
    await act(async () => { screen.getByRole('button', { name: '+ Nouvelle prestation' }).click() })
    fireEvent.change(screen.getByLabelText('Libellé'), { target: { value: 'Création de SASU' } })
    await act(async () => { fireEvent.submit(screen.getByLabelText('Libellé').closest('form')!) })
    const dit = screen.getByRole('dialog').textContent ?? ''
    expect(dit).toContain('la prestation est peut-être enregistrée')
    expect(dit).not.toContain('Failed to fetch')
  })
})

describe('SupplementsTab — une suppression lit la ligne retirée, sous un verrou', () => {
  it('deux clics du même rendu ne disent pas « déjà retirée » d’une prestation bien supprimée', async () => {
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    await monter()
    const bouton = within(screen.getByText('Situation au 30 juin').closest('tr')!).getByRole('button', { name: 'Supprimer' })
    await act(async () => { bouton.click(); bouton.click() })
    expect(alerte).not.toHaveBeenCalled()
    expect(faux.lignes.supplements).toHaveLength(0)
  })

  it('une prestation déjà retirée ailleurs ne se dit pas supprimée par ce geste', async () => {
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    await monter()
    faux.lignes.supplements = []
    await act(async () => { within(screen.getByText('Situation au 30 juin').closest('tr')!).getByRole('button', { name: 'Supprimer' }).click() })
    expect(alerte).toHaveBeenCalledWith(expect.stringMatching(/déjà retirée/))
  })
})
