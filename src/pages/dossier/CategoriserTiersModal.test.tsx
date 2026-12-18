import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import CategoriserTiersModal from './CategoriserTiersModal'
import type { Categorie, Piece } from '../../lib/types'

// « CATÉGORISER PAR FOURNISSEUR » (relecture adverse du lot 5, 13/12/2026). La fenêtre écrit fournisseur par fournisseur : les
// pièces, puis la règle. Ce que ces cas gardent, et qu'aucun calcul pur ne voit :
//  1. une réponse perdue en cours de lot n'est pas un échec : la fenêtre dit combien de fournisseurs sont faits, que le suivant
//     l'est peut-être, et RELIT la liste des pièces (l'écran d'avant montrait encore sans catégorie ce qui en a une) ;
//  2. un refus de la base à mi-chemin relit aussi la liste, et dit ce qui est déjà fait ;
//  3. UN verrou : deux clics du même rendu n'écrivent qu'une fois.
// Données FICTIVES.

const faux = vi.hoisted(() => ({
  appels: [] as string[],
  // Le rang (à partir de 1) de l'appel qui échoue, et le message qu'il rend ; nul : aucun.
  echecAuRang: null as number | null,
  messageDuRefus: 'TypeError: Load failed',
}))

vi.mock('../../lib/supabase', () => {
  const issue = (nom: string) => {
    faux.appels.push(nom)
    if (faux.echecAuRang === faux.appels.length) {
      return Promise.resolve({ count: null, error: { message: faux.messageDuRefus, details: '', hint: '', code: '' } })
    }
    return Promise.resolve({ count: 1, error: null })
  }
  return {
    supabase: {
      from: (table: string) => ({
        update: () => {
          const c = { in: () => c, is: () => issue(`${table} update`) }
          return c
        },
        upsert: () => issue(`${table} upsert`),
      }),
    },
  }
})

const categorie = (o: Partial<Categorie>): Categorie => ({
  id: 'c1', dossier_id: 'd1', code: 'divers', libelle: 'Divers', ordre: 1, compte_comptable: '606100', poste_2035: 'Achats', ...o,
})
const piece = (o: Partial<Piece>): Piece => ({
  id: 'p', dossier_id: 'd1', nom_fichier: 'x.pdf', statut: 'validee', type_piece: 'achat', tiers: null, categorie_id: null,
  date_piece: '2026-03-10', montant_ht: null, montant_tva: 20, montant_ttc: 120, devise: 'EUR', montant_devise: null,
  taux_change: null, created_at: '2026-03-10T00:00:00Z', ...o,
} as Piece)

const categories = [categorie({ id: 'c1', libelle: 'Divers' })]
// Deux fournisseurs, donc deux groupes à écrire ; chacun reçoit sa catégorie au clic (aucune règle ni mot-clé ne la propose).
const pieces = [
  piece({ id: 'p1', tiers: 'Papeterie Durand SARL' }),
  piece({ id: 'p2', tiers: 'Imprimerie Martin SAS' }),
]

function monter() {
  const onClose = vi.fn()
  const onApplied = vi.fn()
  render(
    <CategoriserTiersModal
      dossierId="d1" cabinetId={null} pieces={pieces} categories={categories} reglesDossier={[]} reglesCabinet={[]}
      onClose={onClose} onApplied={onApplied}
    />,
  )
  for (const choix of screen.getAllByRole('combobox')) fireEvent.change(choix, { target: { value: 'c1' } })
  return { onClose, onApplied }
}
const appliquer = () => screen.getByRole('button', { name: /Catégoriser/ })

beforeEach(() => {
  faux.appels = []
  faux.echecAuRang = null
  faux.messageDuRefus = 'TypeError: Load failed'
})

describe('Catégoriser par fournisseur — un lot qui réussit', () => {
  it('écrit les pièces puis la règle de chaque fournisseur, relit et ferme', async () => {
    const { onClose, onApplied } = monter()
    await act(async () => { fireEvent.click(appliquer()) })
    expect(faux.appels).toEqual(['pieces update', 'tiers_categories upsert', 'pieces update', 'tiers_categories upsert'])
    expect(onApplied).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('Catégoriser par fournisseur — la phrase de tête', () => {
  // La démonstration du 18/12/2026 : aucun fournisseur reconnu, la fenêtre ne promet plus des lignes pré-remplies.
  it('dit « À choisir » quand ni règle ni mot du nom ne propose de catégorie', () => {
    monter()
    const dialogue = screen.getByRole('dialog', { name: 'Catégoriser par fournisseur' })
    expect(dialogue.textContent).toMatch(/chaque ligne est « À choisir »/)
    expect(dialogue.textContent).not.toMatch(/Chaque ligne est pré-remplie/)
  })
})

describe('Catégoriser par fournisseur — une réponse perdue en cours de lot', () => {
  it('dit combien de fournisseurs sont faits, que le suivant l’est peut-être, et relit la liste', async () => {
    // Le 3e appel est la mise à jour des pièces du second fournisseur : le premier est fait, la réponse du second se perd.
    faux.echecAuRang = 3
    const { onClose, onApplied } = monter()
    await act(async () => { fireEvent.click(appliquer()) })
    const alerte = screen.getByText(/s’est coupée avant la réponse/)
    expect(alerte.textContent).not.toMatch(/Load failed/)
    expect(alerte.textContent).toMatch(/1 fournisseur sur 2 catégorisé/)
    expect(alerte.textContent).toMatch(/le suivant l’est peut-être/)
    expect(alerte.textContent).toMatch(/Relisez la liste des pièces/)
    // La liste est relue, sans quoi l'écran montre encore sans catégorie les pièces du premier fournisseur ; la fenêtre reste.
    expect(onApplied).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('un refus de la base à mi-chemin relit aussi la liste et dit ce qui est fait', async () => {
    faux.echecAuRang = 4
    faux.messageDuRefus = 'new row violates row-level security policy'
    const { onClose, onApplied } = monter()
    await act(async () => { fireEvent.click(appliquer()) })
    const alerte = screen.getByText(/new row violates row-level security policy/)
    expect(alerte.textContent).toMatch(/1 fournisseur sur 2 déjà catégorisé/)
    expect(onApplied).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('un refus avant tout écrit dit qu’aucun fournisseur n’est fait, sans le faire croire coupé', async () => {
    faux.echecAuRang = 1
    faux.messageDuRefus = 'permission denied'
    const { onApplied } = monter()
    await act(async () => { fireEvent.click(appliquer()) })
    const alerte = screen.getByText(/permission denied/)
    expect(alerte.textContent).toMatch(/Aucun fournisseur n’est encore catégorisé/)
    // Rien d'écrit : la relecture reste inoffensive, mais la liste d'avant est juste ; elle est relue par prudence seulement
    // quand la base a pu écrire (une coupure) ou a écrit (un fournisseur fait).
    expect(onApplied).not.toHaveBeenCalled()
  })
})

describe('Catégoriser par fournisseur — un seul verrou', () => {
  it('deux clics du même rendu n’écrivent qu’une fois', async () => {
    monter()
    await act(async () => {
      fireEvent.click(appliquer())
      fireEvent.click(appliquer())
    })
    expect(faux.appels).toEqual(['pieces update', 'tiers_categories upsert', 'pieces update', 'tiers_categories upsert'])
  })
})
