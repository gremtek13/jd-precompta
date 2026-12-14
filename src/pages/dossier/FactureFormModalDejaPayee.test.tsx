import { CABINET_DU_DOSSIER } from '../../test/mentionsFigees'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SANS_ACOMPTE, acompteDeLaFacture, type AcompteDeLaFacture } from '../../lib/acomptesDesFactures'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FactureFormModal from './FactureFormModal'
import { MENTIONS_VIDES, NON_BASCULE } from '../../test/factures'
import { confirmationDeLaCaseDejaPayee, phraseDeLaCaseDejaPayee } from '../../lib/factureDejaPayee'
import { motsDuCabinet } from '../../lib/espaceVentes'
import type { FactureEmise } from '../../lib/types'

// LA FACTURE DÉJÀ PAYÉE À SON ÉMISSION DANS LE FORMULAIRE D'UNE FACTURE (MANQ2-Q1 (A), docs/conceptions/69-facture-deja-payee.md).
// Le drapeau `FACTURE_DEJA_PAYEE_PREVUE` joue ses deux états : baissé, ni case ni clé — l'en-tête d'hier ; levé, la case et sa
// phrase avant le clic, la clé qui part (vraie ou fausse), la confirmation qui nomme le cadre, la case absente d'une facture qui
// reprend un acompte, la case d'un brouillon rouvert. Les deux espaces : le cabinet et le client qui porte « Ventes ».
// Données FICTIVES.

const drapeau = vi.hoisted(() => ({ dejaPayee: false }))
vi.mock('../../lib/factureDejaPayee', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/factureDejaPayee')>()),
  get FACTURE_DEJA_PAYEE_PREVUE() { return drapeau.dejaPayee },
}))
vi.mock('../../lib/mentionsFigees', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/mentionsFigees')>()), MENTIONS_FIGEES_EXPORTEES: false,
}))

const faux = vi.hoisted(() => ({
  appels: [] as { nom: string; args: Record<string, unknown> }[],
  // Les lignes d'un brouillon rouvert, rendues par la lecture de `facture_lignes`.
  lignes: [] as Record<string, unknown>[],
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: (nom: string, args: Record<string, unknown>) => {
      faux.appels.push({ nom, args })
      return new Promise(() => {})
    },
    from: (table: string) => {
      if (table === 'articles' || table === 'contacts') {
        const vide = { select: () => vide, eq: () => vide, order: () => vide, range: () => Promise.resolve({ data: [], error: null, count: 0 }) }
        return vide
      }
      if (table !== 'facture_lignes') throw new Error(`Table non attendue dans ce test : ${table}`)
      const requete = { select: () => requete, eq: () => requete, order: () => Promise.resolve({ data: faux.lignes, error: null }) }
      return requete
    },
  },
}))

const BROUILLON: FactureEmise = {
  id: 'f1', dossier_id: 'd1', numero: null, statut: 'brouillon', type: 'facture', facture_origine_id: null,
  date_emission: '2026-11-15', date_echeance: null, tiers_nom: 'Client SARL', tiers_adresse: null, tiers_siret: null,
  montant_ht: 100, montant_tva: 0, montant_ttc: 100, mentions_legales: null, notes: null, emetteur_nom: null,
  emetteur_siret: null, emetteur_adresse: null, superpdp_invoice_id: null, superpdp_dernier_statut: null, tiers_email: null,
  created_by: null, valide_par: null, created_at: '2026-11-15T08:00:00Z', validated_at: null,
  source_de_la_vente: false, acompte: false, date_versement_acompte: null, ...MENTIONS_VIDES, nature_operation: 'services',
}

// La finale d'un devis de 1 000 € HT dont l'acompte de 300 € (F2026-0010) est validé : le brouillon f1 qui le reprend.
const FINALE: AcompteDeLaFacture = acompteDeLaFacture({
  dossierId: 'd1', etat: 'lue', mode: 'tresorerie',
  devis: [{ id: 'dv1', numero: 'D2026-0001', lignes: [{ designation: 'Mission', quantite: 1, prix_unitaire_ht: 1000, taux_tva: 0 }] }],
  liens: [
    { id: 'l1', devis_id: 'dv1', facture_id: 'fa1', cree_le: '2026-10-10T08:00:00Z', role: 'acompte' },
    { id: 'l2', devis_id: 'dv1', facture_id: 'f1', cree_le: '2026-10-20T08:00:00Z', role: 'finale' },
  ],
  factures: [
    { id: 'fa1', numero: 'F2026-0010', statut: 'validee', type: 'facture', date_emission: '2026-10-10', montant_ttc: 300, acompte: true, facture_origine_id: null },
    { id: 'f1', numero: null, statut: 'brouillon', type: 'facture', date_emission: '2026-11-15', montant_ttc: 700, acompte: false, facture_origine_id: null },
  ],
  lignes: [{ facture_id: 'fa1', ordre: 0, quantite: 1, prix_unitaire_ht: 300, taux_tva: 0, nature: null }],
  versements: [{ facture_id: 'fa1', date_versement_acompte: '2026-10-05' }],
  lignesDesFinales: [],
}, 'f1')

function monter(espace: 'cabinet' | 'client', facture: FactureEmise | null = null, acompte: AcompteDeLaFacture = SANS_ACOMPTE) {
  faux.appels = []
  const commun = {
    dossierId: 'd1', dossierNom: 'Dossier fictif', dossierSiret: null, dossierAdresse: null, statutTva: 'franchise' as const,
    articleExoneration: null, numeroTvaAttribue: false, tvaSurDebits: false, facture, reglageDesVentes: NON_BASCULE,
    onClose: () => {}, onSaved: () => {},
  }
  render(espace === 'client'
    ? <FactureFormModal acompte={acompte} modelesDeNumerotation={null} facturesDeLaSerie={[]} espace="client" {...commun} />
    : <FactureFormModal acompte={acompte} modelesDeNumerotation={null} facturesDeLaSerie={[]} espace="cabinet" onAdresseUpdated={() => {}}
      mandataire={CABINET_DU_DOSSIER} missionsDuDossier={null} {...commun} />)
  // Un brouillon rouvert lit d'abord ses lignes : le formulaire n'existe pas encore.
  if (facture) return
  fireEvent.change(document.querySelector('#tiers-nom')!, { target: { value: 'Client SARL' } })
  fireEvent.change(document.querySelectorAll('tbody input')[0]!, { target: { value: 'Séance' } })
}

const valider = () => screen.getByRole('button', { name: 'Valider la facture' }) as HTMLButtonElement
const enregistrerLeBrouillon = () => screen.getByRole('button', { name: 'Enregistrer le brouillon' }) as HTMLButtonElement
const caseDejaPayee = () => document.querySelector<HTMLInputElement>('#deja-payee')
const enTete = () => (faux.appels[0].args as { p_facture: Record<string, unknown> }).p_facture
const nature = (valeur: string) => fireEvent.change(document.querySelector('#nature-operation')!, { target: { value: valeur } })

beforeEach(() => { drapeau.dejaPayee = false; faux.lignes = [] })
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe.each(['cabinet', 'client'] as const)('FactureFormModal — la facture déjà payée, drapeau baissé — %s', (espace) => {
  it('ni case ni phrase, et l’en-tête part sans la clé, validé comme en brouillon : celui d’hier', async () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter(espace)
    expect(caseDejaPayee()).toBeNull()
    expect(document.querySelector('[data-case="deja-payee"]')).toBeNull()
    expect(screen.queryByText(/déjà payée/)).toBeNull()
    await act(async () => { valider().click() })
    expect(faux.appels).toHaveLength(1)
    expect(Object.keys(enTete())).not.toContain('deja_payee')
    expect(confirmer).not.toHaveBeenCalled()
    cleanup()
    monter(espace)
    await act(async () => { enregistrerLeBrouillon().click() })
    expect(Object.keys(enTete())).not.toContain('deja_payee')
  })

  it('un brouillon rouvert qui porterait la case ne la montre pas, et ne la renvoie pas', async () => {
    faux.lignes = [{ id: 'l1', facture_id: 'f1', ordre: 0, designation: 'Séance', quantite: 1, prix_unitaire_ht: 100, taux_tva: 0 }]
    monter(espace, { ...BROUILLON, deja_payee: true })
    await screen.findByDisplayValue('Séance')
    expect(caseDejaPayee()).toBeNull()
    await act(async () => { enregistrerLeBrouillon().click() })
    expect(Object.keys(enTete())).not.toContain('deja_payee')
  })
})

describe.each(['cabinet', 'client'] as const)('FactureFormModal — la facture déjà payée, drapeau levé — %s', (espace) => {
  beforeEach(() => { drapeau.dejaPayee = true })

  it('la case s’offre décochée, sa phrase dit avant le clic le cadre selon la nature et ce qu’elle n’écrit pas', () => {
    monter(espace)
    expect(caseDejaPayee()!.checked).toBe(false)
    const phrase = () => document.querySelector('[data-case="deja-payee"] p')!.textContent
    expect(phrase()).toBe(phraseDeLaCaseDejaPayee(''))
    nature('services')
    expect(phrase()).toBe(phraseDeLaCaseDejaPayee('services'))
    expect(phrase()).toContain('(S2) au lieu de S1')
    nature('biens')
    expect(phrase()).toContain('(B2) au lieu de B1')
    expect(motsDuCabinet(phrase()!)).toEqual([])
  })

  it('décochée, la clé part fausse, sans confirmation de plus', async () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter(espace)
    await act(async () => { valider().click() })
    expect(enTete()).toMatchObject({ deja_payee: false })
    expect(confirmer).not.toHaveBeenCalled()
  })

  it('cochée, la validation se confirme en nommant le cadre, puis la clé part vraie ; une confirmation refusée n’envoie rien', async () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    monter(espace)
    nature('services')
    fireEvent.click(caseDejaPayee()!)
    expect(caseDejaPayee()!.checked).toBe(true)
    await act(async () => { valider().click() })
    expect(confirmer).toHaveBeenCalledTimes(1)
    const phrase = confirmer.mock.calls[0][0] as string
    expect(phrase).toMatch(/^Facture à .+, .+ TTC, datée du \d{2}\/\d{2}\/\d{4}\.\n\n/)
    expect(phrase.slice(phrase.indexOf('\n\n') + 2)).toBe(`${confirmationDeLaCaseDejaPayee(true, 'services')}\n\nLa valider ?`)
    expect(faux.appels).toEqual([])
    confirmer.mockReturnValue(true)
    await act(async () => { valider().click() })
    expect(faux.appels).toHaveLength(1)
    expect(faux.appels[0].args.p_valider).toBe(true)
    expect(enTete()).toMatchObject({ deja_payee: true, nature_operation: 'services' })
  })

  it('cochée, le brouillon la garde sans confirmation ; décochée ensuite, il la rend fausse', async () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter(espace)
    fireEvent.click(caseDejaPayee()!)
    await act(async () => { enregistrerLeBrouillon().click() })
    expect(enTete()).toMatchObject({ deja_payee: true })
    expect(confirmer).not.toHaveBeenCalled()
  })

  it('un brouillon rouvert qui porte la case la montre cochée ; décochée, elle part fausse', async () => {
    faux.lignes = [{ id: 'l1', facture_id: 'f1', ordre: 0, designation: 'Séance', quantite: 1, prix_unitaire_ht: 100, taux_tva: 0 }]
    monter(espace, { ...BROUILLON, deja_payee: true })
    await screen.findByDisplayValue('Séance')
    expect(caseDejaPayee()!.checked).toBe(true)
    fireEvent.click(caseDejaPayee()!)
    await act(async () => { enregistrerLeBrouillon().click() })
    expect(enTete()).toMatchObject({ deja_payee: false })
  })

  it('une facture qui reprend un acompte ne l’offre pas, et la clé part fausse — la base la refuserait (G1.02)', async () => {
    faux.lignes = [
      { id: 'l1', facture_id: 'f1', ordre: 0, designation: 'Mission', quantite: 1, prix_unitaire_ht: 1000, taux_tva: 0 },
      { id: 'l2', facture_id: 'f1', ordre: 1, designation: 'Reprise de l’acompte F2026-0010', quantite: -1, prix_unitaire_ht: 300, taux_tva: 0, reprise_facture_id: 'fa1' },
    ]
    expect(FINALE.etat).toBe('finale')
    monter(espace, { ...BROUILLON, deja_payee: true, montant_ht: 700, montant_ttc: 700 }, FINALE)
    await screen.findByDisplayValue('Mission')
    expect(caseDejaPayee()).toBeNull()
    expect(document.querySelector('[data-case="deja-payee"]')).toBeNull()
    await act(async () => { enregistrerLeBrouillon().click() })
    expect(enTete()).toMatchObject({ deja_payee: false })
  })
})
