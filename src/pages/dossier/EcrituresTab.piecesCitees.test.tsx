import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ContexteDossier } from '../../test/exercicesValides'
import type { Predicat } from '../../test/filtresPostgrest'
import type { ModeleComptable } from '../../lib/engagement'
import { PLAN_PAR_DEFAUT } from '../../lib/planComptable'
import EcrituresTab from './EcrituresTab'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../../test/modeles'

// LA PIÈCE CITÉE PAR UNE FACTURE REPRISE DANS L'ONGLET ÉCRITURES (étape A8c4) : en trésorerie, elle ne s'écrit qu'à ses
// paiements — le registre de sa facture reprise règle son reste (`resteRegleParSaReprise`, lib/facturesSources.ts). Le calcul
// est éprouvé à part (lib/pieceCiteeParUneReprise.test.ts) ; ce qui se joue ici est le CÂBLAGE des deux chemins qui écrivent
// une pièce : « Générer » et « Régénérer » doivent écrire les mêmes lignes. Le faux client APPLIQUE les filtres, et
// l'insertion et la suppression MORDENT sur ses tables. Données FICTIVES.
const faux = vi.hoisted(() => ({
  parTable: {} as Record<string, Record<string, unknown>[]>,
  insertions: [] as { table: string; lignes: Record<string, unknown>[] }[],
  suppressions: [] as { table: string; lignes: Record<string, unknown>[] }[],
}))

vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ isSuperAdmin: true }) }))

vi.mock('../../lib/supabase', async () => {
  const { filtrer, predicatEq, predicatIn, predicatIs, predicatNot, predicatOr } = await import('../../test/filtresPostgrest')
  function chaine(table: string) {
    const predicats: Predicat[] = []
    let colonnes: string[] | null = null
    let debut = 0
    let fin = Number.MAX_SAFE_INTEGER
    let insertion: Record<string, unknown>[] | null = null
    let suppression = false
    const c: Record<string, unknown> = {}
    const reponse = () => {
      if (insertion) {
        const lignes = insertion.map((l, i) => ({ id: `ins-${faux.insertions.length}-${i}`, created_at: '2026-10-23T09:00:00Z', ...l }))
        faux.insertions.push({ table, lignes })
        faux.parTable[table] = [...(faux.parTable[table] ?? []), ...lignes]
        return { data: null, error: null, count: 0 }
      }
      if (suppression) {
        const visees = filtrer(faux.parTable[table] ?? [], predicats)
        faux.suppressions.push({ table, lignes: visees })
        faux.parTable[table] = (faux.parTable[table] ?? []).filter((l) => !visees.includes(l))
        return { data: null, error: null, count: 0 }
      }
      const toutes = filtrer(faux.parTable[table] ?? [], predicats)
      const rendu = toutes.slice(debut, fin + 1).map((l) => (colonnes == null ? l : Object.fromEntries(colonnes.map((k) => [k, l[k]]))))
      return { data: rendu, error: null, count: toutes.length }
    }
    Object.assign(c, {
      select: (liste: string) => {
        if (liste !== '*') colonnes = liste.replace(/[a-z_]+!inner\([^)]*\)/g, '').split(',').map((x) => x.trim()).filter(Boolean)
        return c
      },
      insert: (lignes: Record<string, unknown> | Record<string, unknown>[]) => { insertion = Array.isArray(lignes) ? lignes : [lignes]; return c },
      delete: () => { suppression = true; return c },
      order: () => c,
      eq: (colonne: string, valeur: unknown) => {
        if (colonne.startsWith('factures_emises.')) {
          const champ = colonne.slice('factures_emises.'.length)
          predicats.push((l) => (faux.parTable.factures_emises ?? []).some((f) => f.id === l.facture_id && f[champ] === valeur))
        } else predicats.push(predicatEq(colonne, valeur))
        return c
      },
      gt: (colonne: string, valeur: unknown) => { predicats.push((l) => String(l[colonne]) > String(valeur)); return c },
      or: (expression: string) => { predicats.push(predicatOr(expression)); return c },
      not: (colonne: string, operateur: string, valeur: unknown) => { predicats.push(predicatNot(colonne, operateur, valeur)); return c },
      // Les liens ACTIFS des pièces citées (`retire_le` nul, lib/ventesFactureesLecture.ts).
      is: (colonne: string, valeur: unknown) => { predicats.push(predicatIs(colonne, valeur)); return c },
      in: (colonne: string, valeurs: readonly unknown[]) => { predicats.push(predicatIn(colonne, valeurs)); return c },
      range: (d: number, f: number) => { debut = d; fin = f; return c },
      then: (suite: (r: unknown) => unknown) => Promise.resolve().then(reponse).then(suite),
    })
    return c
  }
  return { supabase: { from: (table: string) => chaine(table), rpc: () => Promise.resolve({ data: null, error: null }) } }
})

const D = 'd1'
const TRESORERIE: ModeleComptable = { mode: 'tresorerie', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }

const HONORAIRES = {
  id: 'c-vente', dossier_id: null, code: 'honoraires', libelle: 'Honoraires', ordre: 1, compte_comptable: '706200', poste_2035: 'Recettes',
}
// La facture reprise de l'ancien logiciel (A8, statut `importee`) qui cite la pièce pour original, et sa ligne de reprise.
const REPRISE = {
  id: 'fr1', dossier_id: D, statut: 'importee', type: 'facture', numero: 'R2025-0001', date_emission: '2025-11-20', tiers_nom: 'Client fictif',
  tiers_siret: null, facture_origine_id: null, source_de_la_vente: true, nature_operation: 'services', option_debits: false,
  date_prestation: null, montant_ttc: 100, montant_tva: 0,
}
const LIGNE_DE_REPRISE = { facture_id: 'fr1', dossier_id: D, origine_id: null, encaisse_par_taux: [] }
const LIEN = { id: 'lien1', dossier_id: D, piece_id: 'p1', retire_le: null }
// La pièce de vente citée, 100 € à la date de sa facture, payée de 40 € seulement par le relevé.
const PIECE = {
  id: 'p1', dossier_id: D, nom_fichier: 'R2025-0001.pdf', statut: 'validee', part_personnelle_centimes: null, type_piece: 'vente',
  date_piece: '2025-11-20', montant_ht: 100, montant_tva: 0, montant_ttc: 100, tiers: 'Client fictif', categorie_id: 'c-vente', confiance: 'haute',
  storage_path: `${D}/R2025-0001.pdf`, storage_hash: null, facture_id: null, devise: 'EUR', taux_change: null, created_at: '2025-11-20T09:00:00Z',
}
const PAIEMENT = {
  id: 'm1', dossier_id: D, date: '2025-11-25', montant: 40, libelle: 'VIR CLIENT FICTIF', statut: 'rapprochee', piece_id: 'p1',
  cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false, emprunt_id: null, ventilee: false,
  reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, encaissements_de_factures: false, source_fichier: 'releve.csv',
  compte_bancaire_id: null, created_at: '2025-11-26T09:00:00Z',
}
const ecriture = (o: Record<string, unknown>) => ({
  dossier_id: D, piece_id: 'p1', ligne_bancaire_id: null, libelle: 'Client fictif', statut: 'proposee', created_at: '2025-11-26T09:00:00Z',
  immobilisation_id: null, vehicule_id: null, declaration_tva_id: null, cotisation_id: null, facture_id: null, encaissement_id: null, ...o,
})
// L'écriture d'AVANT la citation : la pièce entière, son reste impayé à la date de sa facture — ce que le registre de la
// reprise compte déjà à ses encaissements. Le contrôle la dit « à régénérer ».
const ECRITURE_ENTIERE = [
  ecriture({ id: 'x1', date: '2025-11-20', compte: '706200', montant: 60, sens: 'credit' }),
  ecriture({ id: 'x2', date: '2025-11-25', compte: '706200', montant: 40, sens: 'credit' }),
  ecriture({ id: 'x3', date: '2025-11-25', compte: PLAN_PAR_DEFAUT.banque, montant: 40, sens: 'debit', ligne_bancaire_id: 'm1' }),
]

function poser(tables: Partial<Record<string, Record<string, unknown>[]>> = {}) {
  faux.insertions = []
  faux.suppressions = []
  faux.parTable = {
    categories: [HONORAIRES], pieces: [PIECE], ecritures_brouillon: [], immobilisations: [], natures_immobilisation: [],
    a_nouveaux: [], ventilations_bancaires: [], reglements_groupes: [], lettrages_manuels: [], declarations_tva: [], soldes_reportes: [],
    factures_emises: [REPRISE], facture_lignes: [], encaissements_factures: [], encaissements_factures_taux: [],
    factures_importees: [LIGNE_DE_REPRISE], pieces_des_factures_reprises: [LIEN], lignes_bancaires: [PAIEMENT],
    ...tables,
  }
}

function monter() {
  return render(
    <ContexteDossier annee="toutes" valides={[]}>
      <EcrituresTab codeNaf={null} periodiciteTva="trimestrielle"
        dossierId={D} dossierNom="Dossier fictif" dossierSiret={null} assujettiTva={false} modele={TRESORERIE}
        ventesParLesFactures onModeleUpdated={() => {}} versionDuDossier={null} onDossierARelire={() => {}}
      />
    </ContexteDossier>,
  )
}

// Les lignes qu'un geste a écrites, sans ce que le faux client y ajoute (identifiant, date de création), dans un ordre fixe.
const lignesEcrites = () => faux.insertions.flatMap((i) => i.lignes)
  .map(({ id: _id, created_at: _cree, ...ligne }) => ligne)
  .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))

describe('generation-ecritures#1 : « Régénérer » écrit la pièce citée par une facture reprise comme « Générer »', () => {
  it('payée en partie : les deux chemins écrivent les mêmes lignes, rien à la date de sa facture', async () => {
    // « Générer » d'abord, sur un brouillon vide : ce qu'il écrit est la référence — le paiement seul.
    poser()
    monter()
    const generer = await screen.findByRole('button', { name: /^Générer les écritures manquantes/ })
    await waitFor(() => expect(generer.textContent).toBe('Générer les écritures manquantes (1)'))
    await act(async () => { fireEvent.click(generer) })
    await waitFor(() => expect(faux.insertions).toHaveLength(1))
    const parGenerer = lignesEcrites()
    expect(parGenerer.map((l) => [l.date, l.compte, l.sens, l.montant, l.ligne_bancaire_id ?? null])).toEqual(expect.arrayContaining([
      ['2025-11-25', '706200', 'credit', 40, null],
      ['2025-11-25', PLAN_PAR_DEFAUT.banque, 'debit', 40, 'm1'],
    ]))
    expect(parGenerer).toHaveLength(2)
    cleanup()

    // « Régénérer » ensuite, sur l'écriture d'avant la citation : elle doit rendre les mêmes lignes.
    poser({ ecritures_brouillon: ECRITURE_ENTIERE })
    monter()
    const regenerer = await screen.findByRole('button', { name: 'Régénérer' })
    await act(async () => { fireEvent.click(regenerer) })
    await waitFor(() => expect(faux.insertions).toHaveLength(1))
    expect(faux.suppressions.flatMap((s) => s.lignes.map((l) => l.id)).sort()).toEqual(['x1', 'x2', 'x3'])
    expect(lignesEcrites()).toEqual(parGenerer)
    expect(lignesEcrites().some((l) => l.date === '2025-11-20')).toBe(false)
    // Relue, la pièce n'est plus à régénérer : son écriture est celle que le contrôle attend.
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Régénérer' })).toBeNull())
  })
})
