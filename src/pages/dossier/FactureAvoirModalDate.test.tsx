import { quiCree } from '../../test/mentionsFigees'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SANS_ACOMPTE } from '../../lib/acomptesDesFactures'
import { motsDuCabinet, type EspaceVentes } from '../../lib/espaceVentes'
import type { FactureEmise } from '../../lib/types'
import type { FactureDeLaSerie, ModeleDeLaSerie } from '../../lib/validationDeLaFacture'
import { MENTIONS_VIDES, NON_BASCULE } from '../../test/factures'
import FactureAvoirModal from './FactureAvoirModal'

// LA DATE D'ÉMISSION D'UN AVOIR, DITE AVANT LE CLIC (rangs 17 et 18 de la garde des factures ; lib/validationDeLaFacture.ts).
// L'avoir se numérote dans la série A de l'année de sa date : une date à venir, ou antérieure au plus récent avoir VALIDÉ de
// cette série, retient « Valider l'avoir » dans les deux espaces. L'état d'avant l'étape A7b (drapeau baissé), comme
// FactureAvoirModal.test.tsx.
vi.mock('../../lib/mentionsFigees', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/mentionsFigees')>()), MENTIONS_FIGEES_EXPORTEES: false,
}))

// LA CHRONOLOGIE DU DOSSIER (FACT2-Q4, `signe_et_chronologie_a_la_validation`, en production depuis le 03/12/2026) : ces tests
// gardent l'état d'avant la migration (le client se tait, la base juge), et un test joue le drapeau levé.
const chronologie = vi.hoisted(() => ({ enBase: false }))
vi.mock('../../lib/signeEtChronologieALaValidation', async (importOriginal) => {
  const reel = await importOriginal<typeof import('../../lib/signeEtChronologieALaValidation')>()
  return {
    ...reel,
    chronologieDuDossierAvantLeClic: (d: Parameters<typeof reel.chronologieDuDossierAvantLeClic>[0]) =>
      reel.chronologieDuDossierAvantLeClic(d, chronologie.enBase),
  }
})

const faux = vi.hoisted(() => ({ appelsRpc: [] as { nom: string; params: Record<string, unknown> }[] }))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      if (table === 'facture_lignes') {
        const lecture = { select: () => lecture, eq: () => lecture, order: () => Promise.resolve({ data: LIGNES, error: null }) }
        return lecture
      }
      throw new Error(`Table non attendue dans ce test : ${table}`)
    },
    rpc: (nom: string, params: Record<string, unknown>) => {
      faux.appelsRpc.push({ nom, params })
      return new Promise(() => {})
    },
  },
}))

const LIGNES = vi.hoisted(() => [{ designation: 'Consultation', quantite: 1, prix_unitaire_ht: 100, taux_tva: 20 }])

// « Maintenant » : le 6 novembre 2026 à 10 h UTC, soit le même jour civil à Paris, à UTC, à New York et à Auckland — le test
// ne dépend donc pas du fuseau que les scripts npm lui donnent (`test:fuseaux`). Seule `Date` est figée.
const AUJOURDHUI = '2026-11-06'
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(`${AUJOURDHUI}T10:00:00Z`))
  faux.appelsRpc = []
})
afterEach(() => { cleanup(); vi.useRealTimers() })

const origine: FactureEmise = {
  id: 'f1', dossier_id: 'd1', numero: 'F2026-0001', statut: 'validee', type: 'facture', facture_origine_id: null,
  date_emission: '2026-09-01', date_echeance: null, tiers_nom: 'Client Test', tiers_adresse: null, tiers_siret: null,
  montant_ht: 100, montant_tva: 20, montant_ttc: 120, mentions_legales: 'Mentions de la facture', notes: null,
  emetteur_nom: 'Cabinet Test', emetteur_siret: null, emetteur_adresse: null, superpdp_invoice_id: null,
  superpdp_dernier_statut: null, tiers_email: null, created_by: null, valide_par: null,
  created_at: '2026-09-01T00:00:00Z', validated_at: '2026-09-01T00:00:00Z', source_de_la_vente: false, acompte: false,
  date_versement_acompte: null, ...MENTIONS_VIDES,
}

const validee = (numero: string, date_emission: string): FactureDeLaSerie => ({ statut: 'validee', numero, date_emission })
// LA SÉRIE DE QUI VALIDE (A9a, jour J du 10/11/2026) : le cabinet crée l'avoir dans la série de son mandataire (MA…), un accès
// « Ventes » dans celle du client (A…). Le plus récent des avoirs validés de la série MA de 2026 : le 10 octobre ; ceux de la
// série A du client, et les factures, plus récentes, ne comptent pas pour le cabinet. Le client ne lit pas les modèles : la
// série ne se juge pas avant son clic.
const SERIE: FactureDeLaSerie[] = [
  validee('F2026-0001', '2026-09-01'),
  validee('F2026-0002', '2026-10-25'),
  validee('A2026-0001', '2026-09-20'),
  validee('A2026-0002', '2026-10-30'),
  validee('MA2026-0001', '2026-09-20'),
  validee('MA2026-0002', '2026-10-10'),
]
const MODELES: Record<EspaceVentes, readonly ModeleDeLaSerie[] | null> = { cabinet: [], client: null }

async function monter(espace: EspaceVentes, facturesDeLaSerie: readonly FactureDeLaSerie[] | null, dateEmission: string) {
  render(
    <FactureAvoirModal
      acompte={SANS_ACOMPTE} {...quiCree(espace)} dossierId="d1" factureOrigine={origine} credite={0} reglageDesVentes={NON_BASCULE}
      modelesDeNumerotation={MODELES[espace]} facturesDeLaSerie={facturesDeLaSerie} onClose={() => {}} onCreated={() => {}}
    />,
  )
  await screen.findByDisplayValue('Consultation')
  fireEvent.change(document.querySelector('#avoir-date')!, { target: { value: dateEmission } })
}

const valider = () => screen.getByRole('button', { name: "Valider l'avoir" }) as HTMLButtonElement
const refusDeLaDate = () => screen.queryAllByText(/La date d'émission/).map((p) => p.textContent ?? '')

const A_VENIR = "La date d'émission, le 07/11/2026, est à venir : nous sommes le 06/11/2026 à Paris."
const AVANT_LE_DERNIER = "La date d'émission, le 05/10/2026, précède celle de MA2026-0002 (le 10/10/2026), la plus récente de la même série"

describe.each(['cabinet', 'client'] as const)('FactureAvoirModal — la date d’émission, dans l’espace « %s »', (espace) => {
  it('une date à venir : le rang 17 se dit avant le clic, la création est retenue', async () => {
    await monter(espace, SERIE, '2026-11-07')
    const dits = refusDeLaDate()
    expect(dits).toHaveLength(1)
    expect(dits[0]).toContain(A_VENIR)
    expect(valider().disabled).toBe(true)
    await act(async () => { fireEvent.click(valider()) })
    expect(faux.appelsRpc).toHaveLength(0)
  })

  it('une date antérieure au plus récent avoir validé de sa série : le cabinet le nomme (MA) ; le client se tait, la base juge', async () => {
    await monter(espace, SERIE, '2026-10-05')
    const dits = refusDeLaDate()
    if (espace === 'client') {
      expect(dits).toEqual([])
      expect(valider().disabled).toBe(false)
      return
    }
    expect(dits).toHaveLength(1)
    expect(dits[0]).toContain(AVANT_LE_DERNIER)
    expect(valider().disabled).toBe(true)
  })

  it('la migration en base (FACT2-Q4) : le client lit le refus d’une date d’avant le plus récent validé, la création est retenue', async () => {
    if (espace !== 'client') return
    chronologie.enBase = true
    try {
      await monter(espace, SERIE, '2026-10-05')
      expect(document.body.textContent).toContain('toutes séries confondues')
      expect(valider().disabled).toBe(true)
    } finally {
      chronologie.enBase = false
    }
  })

  it('la date de cet avoir, ou d’après, ou celle d’aujourd’hui : rien ne retient la création', async () => {
    for (const date of ['2026-10-10', '2026-10-11', AUJOURDHUI]) {
      await monter(espace, SERIE, date)
      expect(refusDeLaDate(), date).toEqual([])
      expect(valider().disabled, date).toBe(false)
      cleanup()
    }
  })

  it('ne comptent pas : un avoir validé d’une autre année, une facture (série F), un brouillon', async () => {
    const quiNeCompteraient: FactureDeLaSerie[] = [
      validee('A2025-0009', '2025-12-30'),
      validee('F2026-0009', '2026-10-30'),
      { statut: 'brouillon', numero: null, date_emission: '2026-10-30' },
      { statut: 'brouillon', numero: 'A2026-0009', date_emission: '2026-10-30' },
    ]
    await monter(espace, [...quiNeCompteraient, validee('A2026-0001', '2026-09-20')], '2026-09-25')
    expect(refusDeLaDate()).toEqual([])
    expect(valider().disabled).toBe(false)
  })

  it('une liste lue en partie (null) : aucun rang 18, mais le rang 17 se dit encore', async () => {
    await monter(espace, null, '2026-10-05')
    expect(refusDeLaDate()).toEqual([])
    expect(valider().disabled).toBe(false)
    cleanup()
    await monter(espace, null, '2026-11-07')
    const dits = refusDeLaDate()
    expect(dits).toHaveLength(1)
    expect(dits[0]).toContain(A_VENIR)
    expect(valider().disabled).toBe(true)
  })
})

describe('FactureAvoirModal — la date d’émission, les mots du client', () => {
  // Le client ne lit pas sa série (A9a) : seul le refus de la date à venir se dit avant son clic.
  it('« Mes ventes » dit le refus de la date à venir sans un mot du cabinet', async () => {
    for (const date of ['2026-11-07']) {
      await monter('client', SERIE, date)
      const dits = refusDeLaDate()
      expect(dits, date).toHaveLength(1)
      expect(motsDuCabinet(dits[0]), date).toEqual([])
      cleanup()
    }
  })
})

// LA FENÊTRE RESTÉE OUVERTE PASSÉ MINUIT (relecture du 19/12/2026, lib/jourDeParis.ts) : la date proposée suit le jour de Paris
// tant qu'on n'y a pas touché, relu au retour sur l'onglet ; une date saisie ne bouge plus.
describe('FactureAvoirModal — la fenêtre restée ouverte passé minuit', () => {
  const proposee = () => (document.querySelector('#avoir-date') as HTMLInputElement).value
  const revenirSurLOnglet = () => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
  }
  const ouvrir = async () => {
    render(
      <FactureAvoirModal
        acompte={SANS_ACOMPTE} {...quiCree('cabinet')} dossierId="d1" factureOrigine={origine} credite={0} reglageDesVentes={NON_BASCULE}
        modelesDeNumerotation={MODELES.cabinet} facturesDeLaSerie={SERIE} onClose={() => {}} onCreated={() => {}}
      />,
    )
    await screen.findByDisplayValue('Consultation')
  }

  it('la date proposée passe au lendemain au retour sur l’onglet', async () => {
    vi.setSystemTime(new Date('2026-12-31T16:00:00Z'))
    await ouvrir()
    expect(proposee()).toBe('2026-12-31')
    vi.setSystemTime(new Date('2027-01-01T08:00:00Z'))
    revenirSurLOnglet()
    expect(proposee()).toBe('2027-01-01')
    expect(refusDeLaDate()).toEqual([])
  })

  it('une date saisie ne suit pas le jour', async () => {
    vi.setSystemTime(new Date('2026-12-31T16:00:00Z'))
    await ouvrir()
    fireEvent.change(document.querySelector('#avoir-date')!, { target: { value: '2026-12-30' } })
    vi.setSystemTime(new Date('2027-01-01T08:00:00Z'))
    revenirSurLOnglet()
    expect(proposee()).toBe('2026-12-30')
  })
})

// UNE DATE NETTEMENT PASSÉE, OU D'UNE ANNÉE ANTÉRIEURE (FACT-ANTIDATE-Q1 (B), lib/dateDEmissionPassee.ts) : un avis sous la
// date de l'avoir, jamais un refus.
describe.each(['cabinet', 'client'] as const)('FactureAvoirModal — la date d’émission passée, dans l’espace « %s »', (espace) => {
  const avis = () => document.querySelector('[data-avis="date-d-emission-passee"]')?.textContent ?? null

  it('plus d’une semaine avant le jour de Paris : l’avis se dit, la création reste offerte', async () => {
    await monter(espace, SERIE, '2026-10-11')
    expect(avis()).toContain('L’avoir est daté du 11/10/2026, 26 jours avant aujourd’hui')
    expect(valider().disabled).toBe(false)
  })

  it('une semaine ou moins : muet', async () => {
    await monter(espace, SERIE, '2026-11-01')
    expect(avis()).toBeNull()
  })
})
