import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AnneeProvider } from '../../context/AnneeContext'
import { ExercicesValidesProvider } from '../../context/ExercicesValidesContext'
import { modeleDeTest } from '../../test/modeles'
import { lireLesLecturesPartagees } from '../../lib/lecturesPartageesDuDossier'
import type { PrealableDeValidation } from '../../lib/prealablesValidation'
import { REGLE_DU_TIERS_D_HIER } from '../../lib/tiersDesPiecesEnSante'
import { useClotureDuDossier } from './useClotureDuDossier'

// VALID-RELEVE-Q2 (A) BRANCHÉE DANS LE CROCHET DE CLÔTURE, DERRIÈRE `RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU` (24/12/2026) : le jour
// du oui ne lève plus qu'une constante. Les trois écrans qui montent le crochet — Clôture (« propres », `validationDe`), la Révision
// et la Vue d'ensemble (« de_l_appelant », `chargerAvec`, `prealablesDeLExercice`) — se jouent ici dans les deux états du drapeau,
// par l'accesseur. Baissé : aucune requête de plus, aucun préalable du relevé. Levé : ce qui cite les mouvements se lit dans la
// même relecture, et seulement quand un relevé ne tient plus ; lu, le relevé que la carte répare retient ; refusé, il retient du
// côté fermé, la phrase disant la relecture, jamais le message de la base. Un faux client compte chaque lecture d'une citation
// (`.in('ligne_bancaire_id', …)`) et toutes les lectures. Données FICTIVES.

const etat = vi.hoisted(() => ({
  leve: false,
  appels: 0,
  citations: 0,
  donnees: {} as Record<string, unknown[]>,
  refusees: new Set<string>(),
}))

vi.mock('../../lib/relevesQuiNeTiennentPlus', async (importOriginal) => {
  const vrai = await importOriginal<typeof import('../../lib/relevesQuiNeTiennentPlus')>()
  return { ...vrai, get RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU() { return etat.leve } }
})
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ estChef: true, isSuperAdmin: false }) }))
vi.mock('../../lib/supabase', () => {
  const chaine = (table: string): unknown => {
    let cite = false
    const q: Record<string, unknown> = new Proxy({}, {
      get: (_c, nom) => {
        if (nom === 'then') {
          if (cite) etat.citations += 1
          const lignes = etat.donnees[table] ?? []
          const reponse = cite && etat.refusees.has(table)
            ? { data: null, error: { code: '42501', message: 'permission denied for table ' + table }, count: null }
            : { data: lignes, error: null, count: lignes.length }
          return (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(reponse).then(ok, ko)
        }
        if (nom === 'maybeSingle' || nom === 'single') return () => Promise.resolve({ data: null, error: null })
        if (nom === 'in') return (colonne: string) => { if (colonne === 'ligne_bancaire_id') cite = true; return q }
        return () => q
      },
    })
    return q
  }
  return {
    supabase: {
      from: (table: string) => { etat.appels += 1; return chaine(table) },
      rpc: () => chaine('rpc'),
      storage: { from: () => chaine('stockage') },
    },
  }
})

afterEach(() => { etat.leve = false; etat.appels = 0; etat.citations = 0; etat.donnees = {}; etat.refusees = new Set() })

const ligne = (id: string, valeurs: Record<string, unknown> = {}) => ({
  id, dossier_id: 'd1', compte_bancaire_id: null, date: '2026-06-10', libelle: 'PRLV SEPA EDF', montant: -42.5, statut: 'non_rapprochee',
  source_fichier: 'juin.csv', created_at: '2026-07-02T10:00:00Z', id_externe: null, piece_id: null, cotisation_id: null, categorie_id: null,
  emprunt_id: null, compte_bilan: null, declaration_tva_id: null, ventilee: false, reglement_groupe: false, encaissements_de_factures: false,
  prelevement_personnel: false, mode_reglement: null, date_valeur: null, ...valeurs,
})
const JUIN = {
  id: 'juin', dossier_id: 'd1', compte_bancaire_id: null, coherent: true, periode_debut: '2026-06-01', periode_fin: '2026-06-30',
  solde_initial: 0, solde_final: -42.5, somme_mouvements: -42.5, source_fichier: 'juin.csv', convention_du_solde: 'matin',
  created_at: '2026-07-02T10:00:00Z',
}
// Le relevé de juin tient : son seul mouvement, celui de l'import.
const QUI_TIENT = { lignes_bancaires: [ligne('edf')], controles_releves_bancaires: [JUIN] }
// Juin réimporté en OFX : le doublon le fait ne plus tenir, et la carte offre de le retirer.
const EN_ECART = {
  lignes_bancaires: [ligne('edf'), ligne('edf-ofx', { libelle: 'PRLV SEPA EDF OFX', source_fichier: 'juin.ofx', created_at: '2026-07-05T09:00:00Z' })],
  controles_releves_bancaires: [JUIN],
}
const CITATIONS = ['encaissements_factures', 'ecritures_brouillon', 'precisions_mouvements', 'justificatifs_proposes',
  'paiements_assurance_maladie_mouvements', 'ventilations_bancaires', 'reglements_groupes']

function monter(lectures: 'propres' | 'de_l_appelant') {
  const enveloppe = ({ children }: { children: ReactNode }) => (
    <AnneeProvider defaut={2026}>
      <ExercicesValidesProvider exercices={[]} relire={() => Promise.resolve()}>{children}</ExercicesValidesProvider>
    </AnneeProvider>
  )
  return renderHook(() => useClotureDuDossier({
    dossierId: 'd1', assujettiTva: false, periodiciteTva: 'trimestrielle', modele: modeleDeTest('tresorerie'), ventesParLesFactures: false,
    lectures, tiersDesPieces: REGLE_DU_TIERS_D_HIER,
  }), { wrapper: enveloppe })
}

type Monte = ReturnType<typeof monter>
// Les trois lecteurs : Clôture (sa carte « Valider l'exercice »), la Révision et la Vue d'ensemble (les préalables de l'exercice).
async function cloture() {
  const m = monter('propres')
  await waitFor(() => expect(m.result.current.loading).toBe(false))
  return m
}
async function revisionOuVueDEnsemble() {
  const m = monter('de_l_appelant')
  await act(async () => { await m.result.current.chargerAvec(lireLesLecturesPartagees('d1')) })
  expect(m.result.current.loading).toBe(false)
  return m
}
const prealablesDeClôture = (m: Monte) => {
  const formulaire = m.result.current.formulaires.find((f) => f.declaration.annee === 2026)
  return m.result.current.validationDe(2026, formulaire)?.etat?.prealables ?? []
}
const prealablesDeLaRevision = (m: Monte) => {
  const p = m.result.current.prealablesDeLExercice(2026)
  return p.etat === 'lus' ? [...p.bloquants, ...p.attentions] : []
}
const LECTEURS = [
  { nom: 'Clôture', monter: cloture, prealables: prealablesDeClôture },
  { nom: 'la Révision et la Vue d’ensemble', monter: revisionOuVueDEnsemble, prealables: prealablesDeLaRevision },
] as const
const duReleve = (p: readonly PrealableDeValidation[]) => p.filter((x) => x.id.startsWith('releves-qui-ne-tiennent-plus'))

describe.each(LECTEURS)('VALID-RELEVE-Q2 (A) dans le crochet de Clôture : $nom', ({ monter: ouvrir, prealables }) => {
  it('drapeau baissé : aucune citation lue, pas une requête de plus qu’un dossier dont le relevé tient, aucun préalable du relevé', async () => {
    etat.donnees = QUI_TIENT
    await ouvrir()
    const reference = etat.appels
    etat.appels = 0
    etat.donnees = EN_ECART
    const m = await ouvrir()
    expect(etat.citations).toBe(0)
    expect(etat.appels).toBe(reference)
    const p = prealables(m)
    expect(p.length).toBeGreaterThan(0)
    expect(duReleve(p).filter((x) => x.nb !== 0)).toEqual([])
  })

  it('levé, aucun relevé qui ne tient plus : aucune citation lue', async () => {
    etat.leve = true
    etat.donnees = QUI_TIENT
    const m = await ouvrir()
    expect(etat.citations).toBe(0)
    expect(duReleve(prealables(m)).filter((x) => x.nb !== 0)).toEqual([])
  })

  it('levé, un relevé que la carte répare : ses citations lues dans la relecture (une par table), il retient, le mouvement offert nommé', async () => {
    etat.leve = true
    etat.donnees = EN_ECART
    const m = await ouvrir()
    expect(etat.citations).toBe(CITATIONS.length)
    const [retenu] = duReleve(prealables(m))
    expect(retenu).toMatchObject({ id: 'releves-qui-ne-tiennent-plus-retenus', nb: 1, bloquant: true })
    expect(retenu.detail).toContain('« Retirer ce mouvement » s’offre sur ce mouvement')
  })

  it('levé, une citation refusée : le relevé retient par prudence, la phrase dit la relecture, jamais le message de la base', async () => {
    etat.leve = true
    etat.donnees = EN_ECART
    etat.refusees = new Set(['precisions_mouvements'])
    const m = await ouvrir()
    const [retenu] = duReleve(prealables(m))
    expect(retenu).toMatchObject({ id: 'releves-qui-ne-tiennent-plus-retenus', nb: 1, bloquant: true })
    expect(retenu.detail).not.toContain('permission denied')
    expect(retenu.detail).not.toContain('« Retirer ce mouvement » s’offre')
  })
})
