import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import FactureApercu from './FactureApercu'
import { MENTIONS_VIDES } from '../../test/factures'
import { MENTION_DE_LA_FACTURE_DEJA_PAYEE } from '../../lib/factureDejaPayee'
import type { DossierCii } from '../../lib/factureCii'
import type { FactureEmise } from '../../lib/types'

// L'APERÇU D'UNE FACTURE DÉJÀ PAYÉE À SON ÉMISSION (MANQ2-Q1 (A), MANQ2Q1-Q3 (A)) : le drapeau `FACTURE_DEJA_PAYEE_PREVUE`
// joue ses deux états. Baissé, l'aperçu d'hier, même d'une facture qui porterait la case ; levé, « Facture déjà payée. » sous
// les totaux de la seule facture qui la porte — jamais d'un avoir, d'une facture qui ne la porte pas, ni d'une facture lue sans
// la colonne. Données FICTIVES.

const drapeau = vi.hoisted(() => ({ dejaPayee: false }))
vi.mock('../../lib/factureDejaPayee', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/factureDejaPayee')>()),
  get FACTURE_DEJA_PAYEE_PREVUE() { return drapeau.dejaPayee },
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      // Le numéro de la facture qu'un avoir corrige.
      if (table === 'factures_emises') {
        const origine = { select: () => origine, eq: () => origine, maybeSingle: () => Promise.resolve({ data: { numero: 'F2026-0011' }, error: null }) }
        return origine
      }
      if (table !== 'facture_lignes') throw new Error(`Table non attendue dans ce test : ${table}`)
      const lignes = [{ id: 'l1', facture_id: 'f1', ordre: 0, designation: 'Séance de suivi', quantite: 1, prix_unitaire_ht: 100, taux_tva: 20 }]
      const requete = { select: () => requete, eq: () => requete, order: () => requete, range: async () => ({ data: lignes, error: null, count: lignes.length }) }
      return requete
    },
  },
}))

function validee(o: Partial<FactureEmise> = {}): FactureEmise {
  return {
    id: 'f1', dossier_id: 'd1', numero: 'F2026-0012', statut: 'validee', type: 'facture', facture_origine_id: null,
    date_emission: '2026-11-30', date_echeance: '2026-12-30', tiers_nom: 'Client Fictif SAS', tiers_adresse: null, tiers_siret: null,
    montant_ht: 100, montant_tva: 20, montant_ttc: 120, mentions_legales: null, notes: null,
    emetteur_nom: 'Atelier Démo Conseil', emetteur_siret: null, emetteur_adresse: null, superpdp_invoice_id: null,
    superpdp_dernier_statut: null, tiers_email: null, created_by: null, valide_par: null, created_at: '2026-11-30T08:00:00Z',
    validated_at: '2026-11-30T08:05:00Z', ...MENTIONS_VIDES, source_de_la_vente: false, acompte: false, date_versement_acompte: null, ...o,
  }
}

const REDEVABLE: DossierCii = { statut_tva: 'redevable', article_exoneration: null, numero_tva_attribue: false }

async function apercu(f: FactureEmise): Promise<string> {
  render(<FactureApercu espace="cabinet" facture={f} dossier={REDEVABLE} onClose={() => {}} />)
  await screen.findByText('Séance de suivi')
  if (f.facture_origine_id) await screen.findByText(/F2026-0011/)
  const html = document.body.innerHTML
  cleanup()
  return html
}

afterEach(() => { cleanup(); drapeau.dejaPayee = false })

describe('FactureApercu — la facture déjà payée', () => {
  it('drapeau baissé : l’aperçu d’hier, au caractère près, même d’une facture qui porterait la case', async () => {
    const hier = await apercu(validee())
    expect(await apercu(validee({ deja_payee: true }))).toBe(hier)
    expect(hier).not.toContain(MENTION_DE_LA_FACTURE_DEJA_PAYEE)
  })

  it('drapeau levé : la mention sous les totaux de la facture qui porte la case, et rien d’autre ne change', async () => {
    const hier = await apercu(validee())
    drapeau.dejaPayee = true
    expect(await apercu(validee())).toBe(hier)
    expect(await apercu(validee({ deja_payee: false }))).toBe(hier)
    render(<FactureApercu espace="cabinet" facture={validee({ deja_payee: true })} dossier={REDEVABLE} onClose={() => {}} />)
    await screen.findByText('Séance de suivi')
    const mention = document.querySelector('[data-mention="deja-payee"]')!
    expect(mention.textContent).toBe(MENTION_DE_LA_FACTURE_DEJA_PAYEE)
    // Sous le « Total TTC » des totaux.
    const total = screen.getAllByText('Total TTC').find((e) => e.tagName === 'SPAN')!
    expect(total.compareDocumentPosition(mention) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // Retirée, la mention rend l'aperçu d'hier : elle est le seul ajout.
    mention.remove()
    expect(document.body.innerHTML).toBe(hier)
  })

  it('drapeau levé : jamais sur un avoir', async () => {
    drapeau.dejaPayee = true
    const avoir = validee({ type: 'avoir', numero: 'A2026-0001', facture_origine_id: 'f0', montant_ht: -100, montant_tva: -20, montant_ttc: -120 })
    expect(await apercu({ ...avoir, deja_payee: true })).toBe(await apercu(avoir))
  })
})
