import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import FichePiece from './FichePiece'
import { AUCUNE_PIECE_SUPPRIMEE } from '../../lib/bilanSuppression'
import type { Piece } from '../../lib/types'
import type { DonneesHorsDeFrance } from './FicheHorsDeFrance'
import { ECARTS_ET_DECLARATIONS_VIDES } from '../../test/ereportingDeLaPiece'

const HORS_DE_FRANCE: DonneesHorsDeFrance = {
  lecture: { fiches: [], taux: [], motif: null }, relire: async () => {}, anneeFigeante: null, gelIncomplet: null, pieces: [],
  ...ECARTS_ET_DECLARATIONS_VIDES,
}

// « SUPPRIMER » UNE PIÈCE DEPUIS SA FICHE RETIRAIT SES FICHIERS SUR LA SEULE ABSENCE D'ERREUR (09/10/2026,
// `ecrituresVerifiees.test.ts`). Or PostgREST rend une suppression qui ne touche AUCUNE ligne sans erreur — la policy a
// écarté la ligne, ou un autre onglet l'a déjà retirée : la pièce restait visible, et son fichier était parti. La ligne
// supprimée se lit désormais avant tout retrait. Rouge sur le code d'avant.
//
// À part de `FichePiece.test.tsx` : ce fichier ne porte que ce que la suppression rend, et son faux client le programme.
const faux = vi.hoisted(() => ({
  // Ce que rend la suppression : la ligne supprimée, rien (zéro ligne, sans erreur), ou un refus.
  rendu: 'supprimee' as 'supprimee' | 'aucune' | 'refus' | 'coupure',
  suppressions: [] as unknown[],
  retraits: [] as string[][],
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      // Le texte lu d'une pièce d'achat, que la fiche « hors de France » lit pour ses signaux : aucun ici.
      if (table === 'piece_textes_ocr') {
        return { select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: null }) }) }) }
      }
      // Les documents du dossier qui désignent encore un fichier de la pièce supprimée (relecture du 12/12/2026,
      // lib/fichierEncoreDesigne.ts) : un compte, sans ligne ; aucun ici.
      if (table === 'documents_divers') {
        const chaine = {
          eq: () => chaine,
          then: (suite: (r: { data: null; error: null; count: number }) => unknown) => Promise.resolve({ data: null, error: null, count: 0 }).then(suite),
        }
        return { select: () => chaine }
      }
      if (table !== 'pieces') throw new Error(`Table non attendue dans ce test : ${table}`)
      return {
        // Les AUTRES pièces du dossier qui désignent encore un fichier de la pièce supprimée (lot 35) : un compte ; aucune ici.
        select: () => {
          const compte = {
            eq: () => compte,
            then: (suite: (r: { data: null; error: null; count: number }) => unknown) => Promise.resolve({ data: null, error: null, count: 0 }).then(suite),
          }
          return compte
        },
        delete: () => ({
          eq: (colonne: string, id: unknown) => {
            if (colonne === 'id') faux.suppressions.push(id)
            return {
              select: () => ({
                maybeSingle: () => Promise.resolve(
                  faux.rendu === 'refus' ? { data: null, error: { message: 'permission denied for table pieces' } }
                    : faux.rendu === 'coupure' ? { data: null, error: { message: 'TypeError: Load failed' } }
                    : faux.rendu === 'aucune' ? { data: null, error: null }
                      : { data: { id }, error: null },
                ),
              }),
            }
          },
        }),
      }
    },
    storage: {
      from: () => ({
        createSignedUrl: () => Promise.resolve({ data: null, error: { message: 'non utilisé' } }),
        remove: (chemins: string[]) => {
          faux.retraits.push(chemins)
          return Promise.resolve({ error: null })
        },
      }),
    },
    auth: { getUser: () => Promise.resolve({ data: { user: { id: 'u1' } } }) },
  },
}))

vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ monCabinetId: null }) }))
vi.mock('../../lib/extraction', () => ({
  hashFichier: () => Promise.resolve('empreinte-de-test'),
  fichierDejaPresent: () => Promise.resolve(false),
  extractPiece: () => Promise.resolve({}),
}))

function pieceDeTest(o: Partial<Piece> = {}): Piece {
  return {
    id: 'piece-1', dossier_id: 'd1', uploaded_by: null, source: 'upload',
    storage_path: 'd1/facture.pdf', nom_fichier: 'facture.pdf', storage_hash: null,
    date_piece: '2026-03-10', tiers: 'Fournisseur', montant_ht: null, montant_tva: null,
    montant_ttc: 120, devise: 'EUR', montant_devise: null, taux_change: null,
    conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat',
    statut: 'validee', confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, vente_hors_des_factures: false,
    created_at: '2026-03-10T09:00:00Z', updated_at: '2026-03-10T09:00:00Z', ...o,
  }
}

async function supprimer(rendu: typeof faux.rendu) {
  faux.rendu = rendu
  faux.suppressions = []
  faux.retraits = []
  const surEnregistree = vi.fn()
  render(
    <FichePiece
      dossierId="d1" categories={[]} sousDossiers={[]} tiersCategories={[]} tiersCategoriesCabinet={[]} tiersConnus={[]}
      piece={pieceDeTest()} commentaires={[]} onClose={() => {}} onSaved={surEnregistree} horsDeFrance={HORS_DE_FRANCE}
      onCommentaireAjoute={() => {}} onCommentaireSupprime={() => {}}
    />,
  )
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  await act(async () => { screen.getByRole('button', { name: /Supprimer/ }).click() })
  return surEnregistree
}

afterEach(() => { vi.restoreAllMocks() })

describe('FichePiece — une suppression qui ne supprime rien', () => {
  it('ne retire pas le fichier d’une pièce que la base n’a pas supprimée, et le dit', async () => {
    const surEnregistree = await supprimer('aucune')

    expect(faux.suppressions).toEqual(['piece-1'])
    expect(faux.retraits).toEqual([])
    expect(screen.getByText(`La pièce n’a pas pu être supprimée, et aucun de ses fichiers n’a été touché : ${AUCUNE_PIECE_SUPPRIMEE}.`)).toBeTruthy()
    // La fiche ne se ferme pas sur un succès qu'elle n'a pas obtenu.
    expect(surEnregistree).not.toHaveBeenCalled()
  })

  it('ne retire rien non plus sur un refus, et rend la raison de la base', async () => {
    const surEnregistree = await supprimer('refus')

    expect(faux.retraits).toEqual([])
    expect(screen.getByText('permission denied for table pieces')).toBeTruthy()
    expect(surEnregistree).not.toHaveBeenCalled()
  })

  // Relecture adverse du câblage des gestes d'une pièce (12/12/2026) : une réponse perdue laissait la fiche telle quelle, la liste
  // non relue ; le second clic, la pièce partie, disait « aucune pièce supprimée ». La liste se relit, et la phrase dit l'issue
  // inconnue, le fichier resté dans ce cas.
  it('une connexion coupée : rien n’est retiré, la liste se relit, et la fiche dit la pièce peut-être supprimée', async () => {
    const surEnregistree = await supprimer('coupure')

    expect(faux.retraits).toEqual([])
    expect(surEnregistree).toHaveBeenCalledTimes(1)
    const dit = screen.getByText(/connexion à internet s’est coupée avant la réponse/)
    expect(dit.textContent).toContain('la pièce est peut-être supprimée')
    expect(dit.textContent).not.toMatch(/Load failed|n’a pas pu/)
  })

  it('retire la ligne puis son fichier quand la base l’a supprimée', async () => {
    // Le garde SYMÉTRIQUE : sans lui, « ne retire rien » serait satisfait par une fiche qui ne retire jamais.
    const surEnregistree = await supprimer('supprimee')

    expect(faux.retraits).toEqual([['d1/facture.pdf']])
    expect(surEnregistree).toHaveBeenCalledTimes(1)
  })
})
