import { CABINET_DU_DOSSIER } from '../../test/mentionsFigees'
import { cleanup, render, screen } from '@testing-library/react'
import { acompteDeLaFacture, type AcompteDeLaFacture } from '../../lib/acomptesDesFactures'
import { afterEach, describe, expect, it, vi } from 'vitest'
import FactureFormModal from './FactureFormModal'
import { MENTIONS_VIDES, NON_BASCULE } from '../../test/factures'
import type { FactureEmise } from '../../lib/types'

// LA NOTE DUE À UN PARTICULIER SUR UNE FINALE QUI REPREND UN ACOMPTE (nl-15#2, relecture du 01/01/2027 ; lib/noteAuParticulier.ts) :
// l'arrêté n° 83-50/A du 3 octobre 1983, art. 1, vise le PRIX DE LA PRESTATION. Une finale de 120 € qui reprend un acompte de 100 €
// a un TTC net de 20 € : l'avis se jugeait sur ce net et se taisait, alors que la prestation passe le seuil. Il se juge désormais
// sur les lignes hors reprise. Données FICTIVES.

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
  source_de_la_vente: false, acompte: false, date_versement_acompte: null, ...MENTIONS_VIDES, nature_operation: 'services', type_client: 'non_assujetti',
}

// La finale d'un devis de services de 120 € à un particulier, dont l'acompte de 100 € (F2026-0010) est validé : le brouillon f1.
const FINALE: AcompteDeLaFacture = acompteDeLaFacture({
  dossierId: 'd1', etat: 'lue', mode: 'tresorerie',
  devis: [{ id: 'dv1', numero: 'D2026-0001', lignes: [{ designation: 'Mission', quantite: 1, prix_unitaire_ht: 120, taux_tva: 0 }] }],
  liens: [
    { id: 'l1', devis_id: 'dv1', facture_id: 'fa1', cree_le: '2026-10-10T08:00:00Z', role: 'acompte' },
    { id: 'l2', devis_id: 'dv1', facture_id: 'f1', cree_le: '2026-10-20T08:00:00Z', role: 'finale' },
  ],
  factures: [
    { id: 'fa1', numero: 'F2026-0010', statut: 'validee', type: 'facture', date_emission: '2026-10-10', montant_ttc: 100, acompte: true, facture_origine_id: null },
    { id: 'f1', numero: null, statut: 'brouillon', type: 'facture', date_emission: '2026-11-15', montant_ttc: 20, acompte: false, facture_origine_id: null },
  ],
  lignes: [{ facture_id: 'fa1', ordre: 0, quantite: 1, prix_unitaire_ht: 100, taux_tva: 0, nature: null }],
  versements: [{ facture_id: 'fa1', date_versement_acompte: '2026-10-05' }],
  lignesDesFinales: [],
}, 'f1')

function monter(espace: 'cabinet' | 'client', facture: FactureEmise, acompte: AcompteDeLaFacture) {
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
}

const avisDeLaNote = () => screen.queryAllByRole('status').map((s) => s.textContent ?? '').filter((t) => /une note lui est due/.test(t))

afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe.each(['cabinet', 'client'] as const)('FactureFormModal — la note due sur une finale, dans l’espace « %s »', (espace) => {
  it('une prestation de 120 € qui reprend un acompte de 100 € : l’avis se dit, jugé sur la prestation et non sur le net', async () => {
    faux.lignes = [
      { id: 'l1', facture_id: 'f1', ordre: 0, designation: 'Séance', quantite: 1, prix_unitaire_ht: 120, taux_tva: 0 },
      { id: 'l2', facture_id: 'f1', ordre: 1, designation: 'Reprise de l’acompte F2026-0010', quantite: -1, prix_unitaire_ht: 100, taux_tva: 0, reprise_facture_id: 'fa1' },
    ]
    expect(FINALE.etat).toBe('finale')
    monter(espace, BROUILLON, FINALE)
    await screen.findByDisplayValue('Séance')
    expect(avisDeLaNote()).toHaveLength(1)
  })

  it('une prestation de 24 € qui reprend un acompte : rien', async () => {
    faux.lignes = [
      { id: 'l1', facture_id: 'f1', ordre: 0, designation: 'Séance', quantite: 1, prix_unitaire_ht: 24, taux_tva: 0 },
      { id: 'l2', facture_id: 'f1', ordre: 1, designation: 'Reprise de l’acompte F2026-0010', quantite: -1, prix_unitaire_ht: 10, taux_tva: 0, reprise_facture_id: 'fa1' },
    ]
    monter(espace, BROUILLON, FINALE)
    await screen.findByDisplayValue('Séance')
    expect(avisDeLaNote()).toEqual([])
  })
})
