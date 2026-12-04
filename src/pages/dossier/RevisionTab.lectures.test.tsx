import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import RevisionTab from './RevisionTab'
import { EmplacementPanneauDroit, FournisseurPanneauDroit } from '../../components/PanneauDroit'
import { ContexteDossier } from '../../test/exercicesValides'
import { PLAN_PAR_DEFAUT } from '../../lib/planComptable'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../../test/modeles'
import type { ModeleComptable } from '../../lib/engagement'

// MESURE : CE QUE L'ONGLET RÉVISION LIT, TABLE PAR TABLE, À SON MONTAGE (04/12/2026). L'onglet monte la lecture de la Vue
// d'ensemble (lib/checklistLecture.ts) et le crochet de Clôture (useClotureDuDossier) : une lecture que deux écrans comptent
// s'écrit une fois. Un faux client permissif (toute collection vide, lue en entier) compte les `.from(table)` ; les drapeaux
// sont ceux du code, tels qu'ils partent en production. Données FICTIVES.

const etat = vi.hoisted(() => ({ appels: {} as Record<string, number> }))

vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'u1' } }, estChef: true, isSuperAdmin: false }) }))
vi.mock('../../lib/supabase', () => {
  // Une lecture se compte sous sa table, et sous son statut quand elle en filtre un (les pièces validées, les pièces à valider).
  const chaine = (table: string): unknown => {
    let cle = table
    const q: Record<string, unknown> = new Proxy({}, {
      get: (_c, nom) => {
        if (nom === 'then') {
          return (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve({ data: [], error: null, count: 0 }).then(ok, ko)
        }
        if (nom === 'maybeSingle' || nom === 'single') return () => Promise.resolve({ data: null, error: null })
        if (nom === 'eq') {
          return (colonne: string, valeur: unknown) => {
            if (colonne === 'statut') {
              etat.appels[cle] -= 1
              cle = `${table}[${String(valeur)}]`
              etat.appels[cle] = (etat.appels[cle] ?? 0) + 1
            }
            return q
          }
        }
        return () => q
      },
    })
    return q
  }
  return {
    supabase: {
      from: (table: string) => { etat.appels[table] = (etat.appels[table] ?? 0) + 1; return chaine(table) },
      rpc: (nom: string) => {
        if (nom === 'missions_du_client') return Promise.resolve({ data: { dossier_du_cabinet_designe: false, lettres: [] }, error: null })
        return chaine('rpc')
      },
      storage: { from: () => chaine('stockage') },
    },
  }
})

afterEach(() => { etat.appels = {} })

const TRESORERIE: ModeleComptable = {
  mode: 'tresorerie', compteNotesDeFrais: '108000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT,
}

async function monterEtAttendre() {
  render(
    <FournisseurPanneauDroit>
      <ContexteDossier annee={2025} valides={[]}>
        <RevisionTab
          premiereAnneeTenue={null} codeNaf={null} dossierId="d1" modele={TRESORERIE} assujettiTva={false} periodiciteTva="trimestrielle"
          statutTva="exonere" ventesParLesFactures={false} onNavigate={() => {}}
        />
      </ContexteDossier>
      <EmplacementPanneauDroit />
    </FournisseurPanneauDroit>,
  )
  // La section des préalables ne paraît qu'une fois Clôture lue ; les soldes, qu'une fois la révision lue.
  await screen.findByRole('heading', { name: 'Avant de valider l’exercice 2025' })
  await waitFor(() => expect(screen.queryByText(/Chargement/)).toBeNull())
}

// Les collections que la Vue d'ensemble et Clôture lisaient chacune (deux lectures par relecture, mesuré le 04/12/2026) et qu'elles
// reçoivent désormais d'une seule lecture (lib/lecturesPartageesDuDossier.ts). Les ventes facturées : la lecture de Clôture et de
// la revue analytique (`factures_importees`, `facture_lignes`, `encaissements_factures`… ; `factures_emises` est lue aussi par la Vue
// d'ensemble et par Clôture sous d'autres colonnes, hors du partage). Les notes de frais lisent aussi `memberships`.
const UNE_LECTURE = [
  'pieces[validee]', 'pieces[a_valider]', 'lignes_bancaires', 'ecritures_brouillon', 'immobilisations', 'natures_immobilisation',
  'emprunts', 'ventilations_bancaires', 'reglements_groupes', 'declarations_tva', 'transmissions_factures', 'soldes_reportes',
  'exercices_clotures', 'operations_caisse', 'factures_importees', 'facture_lignes', 'encaissements_factures', 'piece_textes_ocr',
  'notes_de_frais', 'memberships',
]
// Partagées entre la Vue d'ensemble et Clôture, mais qu'un TROISIÈME lecteur lit encore sous une autre forme : les cotisations, par
// la lecture des champs du FEC de Clôture (d'autres colonnes) ; les contrôles des relevés, par la révision elle-même (sa lecture
// garde le motif d'une lecture partielle, que `chargerControlesReleves` ne rend pas) ; les écritures libres, par `useEcrituresLibres`
// de l'onglet, que la revue analytique relit à part.
const DEUX_LECTURES = ['cotisations_declarees', 'controles_releves_bancaires', 'ecritures_libres']

describe('l’onglet Révision lit une fois ce que la Vue d’ensemble et Clôture comptent toutes deux', () => {
  it.each(UNE_LECTURE)('%s : une seule lecture au montage', async (table) => {
    await monterEtAttendre()
    expect(etat.appels[table]).toBe(1)
  })

  it.each(DEUX_LECTURES)('%s : une lecture partagée, plus celle de son troisième lecteur', async (table) => {
    await monterEtAttendre()
    expect(etat.appels[table]).toBe(2)
  })
})
