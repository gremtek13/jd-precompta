import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FactureApercu from './FactureApercu'
import { facture as factureCii, ligne } from '../../test/facturesCii'
import { poserLesTables, tablesDuDossier } from '../../test/acomptesFactures'
import type { DossierCii } from '../../lib/factureCii'
import type { FactureEmise } from '../../lib/types'

// L'APERÇU EST LE DOCUMENT QU'ON IMPRIME (relecture adverse du 27/11/2026) : tant que ses lignes ne sont pas revenues, ou
// qu'elles n'ont pas pu être lues, le tableau dit « Chargement… » ou l'erreur sous des totaux bien présents ; et l'avoir dont
// la facture corrigée n'est pas lue dit « En référence à la facture … » ou « — non lu ». L'impression s'offrait pourtant : un
// PDF enregistré ainsi part chez le client, une facture qui se contredit ou un avoir sans la facture qu'il corrige. Elle
// attend désormais ce qu'elle imprime, comme elle attendait déjà l'acompte. Le faux client APPLIQUE les filtres
// (src/test/acomptesFactures.ts). Données FICTIVES.
vi.mock('../../lib/devis', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../lib/devis')>()), ACOMPTES_PREVUS: false }))
// Le plafond de PostgREST (CLAUDE.md, « Lectures et écritures Supabase ») : `tronque` posé, la lecture des lignes de l'aperçu
// (`select('*')`) rend une ligne de moins que la table, sans erreur, et le compte qu'elle annonce reste celui de la table.
const plafond = vi.hoisted(() => ({ tronque: false }))
vi.mock('../../lib/supabase', async () => {
  const { fauxClient } = await import('../../test/acomptesFactures')
  return {
    supabase: {
      ...fauxClient,
      from(table: string) {
        const q = fauxClient.from(table)
        if (table !== 'facture_lignes') return q
        let toutes = false
        const select = q.select.bind(q)
        const range = q.range
        const then = q.then.bind(q)
        const couper = <R extends { data: unknown[] | null }>(r: R): R => (plafond.tronque && toutes && r.data ? { ...r, data: r.data.slice(0, -1) } : r)
        return Object.assign(q, {
          select(liste: string, options?: { count?: string }) { toutes = liste === '*'; select(liste, options); return q },
          range: async (debut: number, fin: number) => {
            const r = await range(0, Number.MAX_SAFE_INTEGER)
            return { ...r, data: couper(r).data?.slice(debut, fin + 1) ?? null }
          },
          then(ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) { return then((r) => ok(couper(r)), ko) },
        })
      },
    },
  }
})

const EXONERE: DossierCii = { statut_tva: 'exonere', article_exoneration: 'cgi_261_4_1', numero_tva_attribue: false }
const passee = (o: Partial<FactureEmise>) => factureCii([ligne()], { dossier_id: 'd1', ...o })
const FACTURE = passee({ id: 'fin', numero: 'F2026-0007', date_emission: '2026-11-02' })
const AVOIR = passee({ id: 'av1', numero: 'A2026-0001', date_emission: '2026-10-20', type: 'avoir', facture_origine_id: 'a1' })

const monter = (f: FactureEmise) => render(<FactureApercu espace="cabinet" facture={f} dossier={EXONERE} onClose={() => {}} />)
const imprimer = () => screen.getByRole('button', { name: 'Imprimer / Enregistrer en PDF' }) as HTMLButtonElement

beforeEach(() => { poserLesTables(tablesDuDossier()); plafond.tronque = false })
afterEach(cleanup)

describe('FactureApercu — l’impression attend ce qu’elle imprime', () => {
  it('les lignes pas encore revenues : l’impression ne s’offre pas ; revenues, elle s’offre', async () => {
    monter(FACTURE)
    expect(screen.getByText('Chargement…')).toBeTruthy()
    expect(imprimer().disabled).toBe(true)
    await screen.findByText('Mission d’aménagement')
    await waitFor(() => expect(imprimer().disabled).toBe(false))
  })

  it('les lignes illisibles : l’écran le dit, et l’impression ne s’offre pas', async () => {
    poserLesTables(tablesDuDossier(), { facture_lignes: 'permission refusée' })
    monter(FACTURE)
    // La phrase d'abord, le message de la base entre parenthèses : il ne la remplace plus (PRAT3-Q1).
    expect(await screen.findByText('Les lignes n\'ont pas pu être lues (permission refusée).')).toBeTruthy()
    expect(imprimer().disabled).toBe(true)
  })

  it('les lignes lues en partie (le plafond de PostgREST) : l’écran le dit, n’imprime pas une facture tronquée', async () => {
    poserLesTables({ ...tablesDuDossier(), facture_lignes: [...tablesDuDossier().facture_lignes.filter((l) => l.facture_id !== 'fin'),
      { id: 'l1', facture_id: 'fin', ordre: 0, designation: 'Première ligne', quantite: 1, prix_unitaire_ht: 100, taux_tva: 0 },
      { id: 'l2', facture_id: 'fin', ordre: 1, designation: 'Seconde ligne', quantite: 1, prix_unitaire_ht: 100, taux_tva: 0 }] })
    plafond.tronque = true
    monter(FACTURE)
    expect(await screen.findByText(/^Les lignes n'ont pas pu être lues en entier \(1 ligne lue sur 2 annoncées\)\.$/)).toBeTruthy()
    expect(screen.queryByText('Première ligne')).toBeNull()
    expect(imprimer().disabled).toBe(true)
  })

  it('au client, les lignes illisibles : la phrase seule, le message de la base en infobulle (PRAT-Q1, PRAT3-Q1)', async () => {
    poserLesTables(tablesDuDossier(), { facture_lignes: 'permission refusée' })
    render(<FactureApercu espace="client" facture={FACTURE} dossier={EXONERE} onClose={() => {}} />)
    const phrase = await screen.findByText('Les lignes n\'ont pas pu être lues.')
    expect(phrase.getAttribute('title')).toBe('permission refusée')
    expect(document.body.textContent).not.toContain('permission refusée')
    expect(imprimer().disabled).toBe(true)
  })

  it('un avoir dont la facture corrigée n’est pas lue : l’impression ne s’offre pas', async () => {
    poserLesTables(tablesDuDossier(), { factures_emises: 'permission refusée' })
    monter(AVOIR)
    expect(await screen.findByText(/En référence à la facture — non lu/)).toBeTruthy()
    await screen.findByText('Acompte de 30 % sur le devis D2026-0002')
    expect(imprimer().disabled).toBe(true)
  })

  it('un avoir dont la facture corrigée est lue : sa référence, et l’impression s’offre', async () => {
    monter(AVOIR)
    expect(await screen.findByText('En référence à la facture F2026-0003')).toBeTruthy()
    await waitFor(() => expect(imprimer().disabled).toBe(false))
  })
})
