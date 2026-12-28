import { CABINET_DU_DOSSIER } from '../../test/mentionsFigees'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SANS_ACOMPTE } from '../../lib/acomptesDesFactures'
import { motsDuCabinet } from '../../lib/espaceVentes'
import { REFUS_SANS_DATE_D_EMISSION, type FactureDeLaSerie, type ModeleDeLaSerie } from '../../lib/validationDeLaFacture'
import { NON_BASCULE } from '../../test/factures'
import FactureFormModal from './FactureFormModal'

// LA DATE D'ÉMISSION, DITE AVANT LE CLIC (rangs 17 et 18 de la garde des factures ; lib/validationDeLaFacture.ts, que
// validationDeLaFacture.test.ts confronte au texte de la garde). Le formulaire juge la date TELLE QU'ELLE PART, dans les deux
// espaces : une date à venir, ou antérieure à la plus récente facture VALIDÉE de la série F de son année, retient « Valider la
// facture » sans empêcher le brouillon. L'état d'avant l'étape A7b (drapeau baissé), comme les autres tests du formulaire : ce
// que le drapeau levé ajoute ne change rien à la date.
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

const faux = vi.hoisted(() => ({ appels: [] as { nom: string; args: Record<string, unknown> }[] }))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: (nom: string, args: Record<string, unknown>) => {
      faux.appels.push({ nom, args })
      return new Promise(() => {})
    },
    from: (table: string) => {
      if (table === 'articles' || table === 'contacts') {
        const lecture = { select: () => lecture, eq: () => lecture, order: () => lecture, range: () => Promise.resolve({ data: [], error: null, count: 0 }) }
        return lecture
      }
      throw new Error(`Table non attendue dans ce test : ${table}`)
    },
  },
}))

// « Maintenant » : le 6 novembre 2026 à 10 h UTC, soit le même jour civil à Paris, à UTC, à New York et à Auckland — le test
// ne dépend donc pas du fuseau que les scripts npm lui donnent (`test:fuseaux`). Seule `Date` est figée.
const AUJOURDHUI = '2026-11-06'
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(`${AUJOURDHUI}T10:00:00Z`))
  faux.appels = []
})
afterEach(() => { cleanup(); vi.useRealTimers() })

const validee = (numero: string, date_emission: string): FactureDeLaSerie => ({ statut: 'validee', numero, date_emission })
const reprise = (numero: string, date_emission: string): FactureDeLaSerie => ({ statut: 'importee', numero, date_emission })

type Espace = 'cabinet' | 'client'

// LA SÉRIE DE QUI VALIDE (A9a, jour J du 10/11/2026) : le cabinet numérote dans celle de son mandataire (M…), un accès
// « Ventes » dans celle du client (F…). L'onglet du cabinet lit les modèles posés — aucun ici : le modèle par défaut —, le
// client ne les lit pas (la table ne s'ouvre qu'au cabinet du dossier).
const LETTRE: Record<Espace, string> = { cabinet: 'M', client: 'F' }
const MODELES: Record<Espace, readonly ModeleDeLaSerie[] | null> = { cabinet: [], client: null }
// La plus récente des factures validées de la série de l'espace, en 2026 : le 10 octobre.
const serie = (espace: Espace): FactureDeLaSerie[] => [
  validee(`${LETTRE[espace]}2026-0001`, '2026-09-01'),
  validee(`${LETTRE[espace]}2026-0002`, '2026-10-10'),
]

function monter(espace: Espace, facturesDeLaSerie: readonly FactureDeLaSerie[] | null, dateEmission: string,
  modelesDeNumerotation: readonly ModeleDeLaSerie[] | null) {
  const commun = {
    dossierId: 'd1', dossierNom: 'Dossier fictif', dossierSiret: null, dossierAdresse: null, statutTva: 'franchise' as const,
    articleExoneration: null, numeroTvaAttribue: false, tvaSurDebits: false, facture: null, reglageDesVentes: NON_BASCULE,
    acompte: SANS_ACOMPTE, facturesDeLaSerie, modelesDeNumerotation, onClose: () => {}, onSaved: () => {},
  }
  render(espace === 'client'
    ? <FactureFormModal espace="client" {...commun} />
    : <FactureFormModal espace="cabinet" onAdresseUpdated={() => {}} mandataire={CABINET_DU_DOSSIER} missionsDuDossier={null} {...commun} />)
  fireEvent.change(document.querySelector('#tiers-nom')!, { target: { value: 'Client SARL' } })
  fireEvent.change(document.querySelectorAll('tbody input')[0]!, { target: { value: 'Prestation' } })
  fireEvent.change(document.querySelector('#date-emission')!, { target: { value: dateEmission } })
}

const valider = () => screen.getByRole('button', { name: 'Valider la facture' }) as HTMLButtonElement
const brouillon = () => screen.getByRole('button', { name: 'Enregistrer le brouillon' }) as HTMLButtonElement
const alertes = () => screen.queryAllByRole('alert').map((a) => a.textContent ?? '')
const refusDeLaDate = () => alertes().filter((t) => /La date d'émission/.test(t))

const A_VENIR = "La date d'émission, le 07/11/2026, est à venir : nous sommes le 06/11/2026 à Paris."
const AVANT_LA_DERNIERE = "La date d'émission, le 05/10/2026, précède celle de M2026-0002 (le 10/10/2026), la plus récente de la même série"
const AVANT_LA_REPRISE = "La date d'émission, le 15/10/2026, précède celle de M2026-0007 (le 20/10/2026), la plus récente des factures reprises de la même série"

// LA DATE PROPOSÉE EST LE JOUR DE PARIS, LE MÊME QUE CELUI DE LA GARDE (12/12/2026) : `enregistrer_facture` refuse une date
// à venir au jour de Paris (`(now() at time zone 'Europe/Paris')::date`). Proposée au jour de l'appareil, une facture saisie à
// Auckland le 31 décembre à 13 h de Paris partait datée du 1er janvier, refusée ; à New York le 1er janvier passé à Paris,
// datée de la veille. Deux instants autour de minuit, joués sous deux fuseaux ; la date proposée n'est pas retouchée.
describe('FactureFormModal — la date proposée est le jour de Paris, celui de la garde', () => {
  const proposee = () => (document.querySelector('#date-emission') as HTMLInputElement).value
  const ouvrir = () => render(<FactureFormModal espace="client" dossierId="d1" dossierNom="Dossier fictif" dossierSiret={null}
    dossierAdresse={null} statutTva="franchise" articleExoneration={null} numeroTvaAttribue={false} tvaSurDebits={false}
    facture={null} reglageDesVentes={NON_BASCULE} acompte={SANS_ACOMPTE} facturesDeLaSerie={[]}
    modelesDeNumerotation={MODELES.client} onClose={() => {}} onSaved={() => {}} />)

  it('le 31 décembre à 13 h à Paris : le 31/12/2026, sans refus de date', () => {
    vi.setSystemTime(new Date('2026-12-31T12:00:00Z'))
    ouvrir()
    expect(proposee()).toBe('2026-12-31')
    expect(refusDeLaDate()).toEqual([])
  })

  it('le 1er janvier à 0 h 30 à Paris : le 01/01/2027, sans refus de date', () => {
    vi.setSystemTime(new Date('2026-12-31T23:30:00Z'))
    ouvrir()
    expect(proposee()).toBe('2027-01-01')
    expect(refusDeLaDate()).toEqual([])
  })
})

// LE FORMULAIRE RESTÉ OUVERT PASSÉ MINUIT (relecture du 19/12/2026, lib/jourDeParis.ts) : ouvert le 31 décembre et repris le
// 1er janvier, il proposait encore le 31 décembre, et la facture partait datée de la veille, dans la série de l'année finie. La
// date proposée suit le jour tant qu'on n'y a pas touché ; une date saisie ne bouge plus.
describe('FactureFormModal — le formulaire resté ouvert passé minuit', () => {
  const proposee = () => (document.querySelector('#date-emission') as HTMLInputElement).value
  const ouvrir = () => render(<FactureFormModal espace="client" dossierId="d1" dossierNom="Dossier fictif" dossierSiret={null}
    dossierAdresse={null} statutTva="franchise" articleExoneration={null} numeroTvaAttribue={false} tvaSurDebits={false}
    facture={null} reglageDesVentes={NON_BASCULE} acompte={SANS_ACOMPTE} facturesDeLaSerie={[]}
    modelesDeNumerotation={MODELES.client} onClose={() => {}} onSaved={() => {}} />)
  const revenirSurLOnglet = () => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
  }

  it('la date proposée passe au 1er janvier au retour sur l’onglet, et la facture part datée du jour', async () => {
    vi.setSystemTime(new Date('2026-12-31T16:00:00Z'))
    ouvrir()
    expect(proposee()).toBe('2026-12-31')
    vi.setSystemTime(new Date('2027-01-01T08:00:00Z'))
    revenirSurLOnglet()
    expect(proposee()).toBe('2027-01-01')
    expect(refusDeLaDate()).toEqual([])
    fireEvent.change(document.querySelector('#tiers-nom')!, { target: { value: 'Client SARL' } })
    fireEvent.change(document.querySelectorAll('tbody input')[0]!, { target: { value: 'Prestation' } })
    await act(async () => { fireEvent.click(brouillon()) })
    expect(faux.appels).toHaveLength(1)
    expect(JSON.stringify(faux.appels[0].args)).toContain('"date_emission":"2027-01-01"')
  })

  it('une date saisie ne suit pas le jour', () => {
    vi.setSystemTime(new Date('2026-12-31T16:00:00Z'))
    ouvrir()
    fireEvent.change(document.querySelector('#date-emission')!, { target: { value: '2026-12-30' } })
    vi.setSystemTime(new Date('2027-01-01T08:00:00Z'))
    revenirSurLOnglet()
    expect(proposee()).toBe('2026-12-30')
  })

  it('le refus « à venir » se juge contre le jour relu, pas celui de l’ouverture', () => {
    vi.setSystemTime(new Date('2026-12-31T16:00:00Z'))
    ouvrir()
    fireEvent.change(document.querySelector('#tiers-nom')!, { target: { value: 'Client SARL' } })
    fireEvent.change(document.querySelectorAll('tbody input')[0]!, { target: { value: 'Prestation' } })
    fireEvent.change(document.querySelector('#date-emission')!, { target: { value: '2027-01-01' } })
    expect(refusDeLaDate()).toHaveLength(1)
    vi.setSystemTime(new Date('2027-01-01T08:00:00Z'))
    revenirSurLOnglet()
    expect(refusDeLaDate()).toEqual([])
  })
})

describe.each(['cabinet', 'client'] as const)('FactureFormModal — la date d’émission, dans l’espace « %s »', (espace) => {
  it('une date à venir : le rang 17 se dit avant le clic, la validation est retenue, le brouillon reste enregistrable', async () => {
    monter(espace, serie(espace), '2026-11-07', MODELES[espace])
    const dits = refusDeLaDate()
    expect(dits).toHaveLength(1)
    expect(dits[0]).toContain(A_VENIR)
    expect(valider().disabled).toBe(true)
    expect(brouillon().disabled).toBe(false)
    // Un clic sur la validation grisée n'envoie rien ; le brouillon part, lui.
    await act(async () => { fireEvent.click(valider()) })
    expect(faux.appels).toHaveLength(0)
    await act(async () => { fireEvent.click(brouillon()) })
    expect(faux.appels).toHaveLength(1)
    expect(faux.appels[0].args.p_valider).toBe(false)
  })

  it('la date de la plus récente, ou d’après, ou celle d’aujourd’hui : rien ne retient la validation', () => {
    for (const date of ['2026-10-10', '2026-10-11', AUJOURDHUI]) {
      monter(espace, serie(espace), date, MODELES[espace])
      expect(refusDeLaDate(), date).toEqual([])
      expect(valider().disabled, date).toBe(false)
      cleanup()
    }
  })

  it('une liste lue en partie (null) : aucun rang 18, mais le rang 17 se dit encore', () => {
    monter(espace, null, '2026-10-05', MODELES[espace])
    expect(refusDeLaDate()).toEqual([])
    expect(valider().disabled).toBe(false)
    cleanup()
    monter(espace, null, '2026-11-07', MODELES[espace])
    const dits = refusDeLaDate()
    expect(dits).toHaveLength(1)
    expect(dits[0]).toContain(A_VENIR)
    expect(valider().disabled).toBe(true)
  })

  it('un dossier sans facture validée ne retient rien', () => {
    monter(espace, [], '2026-01-02', MODELES[espace])
    expect(refusDeLaDate()).toEqual([])
    expect(valider().disabled).toBe(false)
  })
})

describe('FactureFormModal — le cabinet juge la date dans la série de son mandataire (A9a)', () => {
  it('une date antérieure à la plus récente facture validée de la série M : le rang 18 nomme cette facture', () => {
    monter('cabinet', serie('cabinet'), '2026-10-05', [])
    const dits = refusDeLaDate()
    expect(dits).toHaveLength(1)
    expect(dits[0]).toContain(AVANT_LA_DERNIERE)
    expect(valider().disabled).toBe(true)
    expect(brouillon().disabled).toBe(false)
  })

  it('ne comptent pas : la série du client (F), une autre année, un avoir du mandataire (MA), un brouillon', () => {
    const quiNeCompteraient: FactureDeLaSerie[] = [
      validee('F2026-0009', '2026-10-30'),
      validee('M2025-0009', '2025-12-30'),
      validee('MA2026-0001', '2026-10-30'),
      { statut: 'brouillon', numero: null, date_emission: '2026-10-30' },
      { statut: 'brouillon', numero: 'M2026-0009', date_emission: '2026-10-30' },
    ]
    monter('cabinet', [...quiNeCompteraient, validee('M2026-0001', '2026-09-01')], '2026-09-15', [])
    expect(refusDeLaDate()).toEqual([])
    expect(valider().disabled).toBe(false)
  })

  it('une facture reprise de la série, plus récente que les validées : la garde de la numérotation la nomme, sous ses mots', () => {
    monter('cabinet', [...serie('cabinet'), reprise('M2026-0007', '2026-10-20')], '2026-10-15', [])
    const dits = refusDeLaDate()
    expect(dits).toHaveLength(1)
    expect(dits[0]).toContain(AVANT_LA_REPRISE)
    expect(valider().disabled).toBe(true)
  })

  const pose = (o: Partial<ModeleDeLaSerie>): ModeleDeLaSerie => ({ id: 'm1', nature: 'facture', emetteur: 'mandataire',
    modele: 'F{AAAA}-{N:4}', annuel: true, depuis: 2026, pose_le: '2026-11-10T10:00:00+00:00', ...o })

  it('un modèle posé pour sa série : la date se juge dans la série de ce modèle', () => {
    // La série d'hier (F) posée au mandataire : c'est elle qui compte, et plus la série M.
    monter('cabinet', [...serie('cabinet'), ...serie('client')], '2026-10-05', [pose({})])
    expect(refusDeLaDate()[0]).toContain("précède celle de F2026-0002 (le 10/10/2026), la plus récente de la même série")
    cleanup()
    // Un modèle posé pour une autre série (les avoirs, le client, une année à venir) ne change rien : la série M se juge.
    monter('cabinet', serie('cabinet'), '2026-10-05', [pose({ nature: 'avoir' }), pose({ id: 'm2', emetteur: 'client' }),
      pose({ id: 'm3', depuis: 2027 })])
    expect(refusDeLaDate()[0]).toContain(AVANT_LA_DERNIERE)
  })

  it('un modèle dont le préfixe dépend du compteur, ou des modèles non lus : le rang 18 se tait, et la base juge au clic', async () => {
    for (const modeles of [[pose({ modele: '{N:4}-M{AAAA}' })], null]) {
      monter('cabinet', serie('cabinet'), '2026-10-05', modeles)
      expect(refusDeLaDate()).toEqual([])
      expect(valider().disabled).toBe(false)
      cleanup()
    }
    monter('cabinet', serie('cabinet'), '2026-10-05', null)
    await act(async () => { fireEvent.click(valider()) })
    expect(faux.appels).toHaveLength(1)
    expect(faux.appels[0].args.p_valider).toBe(true)
  })
})

describe('FactureFormModal — le client ne lit pas sa série : le rang 18 se tait, la base juge au clic', () => {
  it('même devant une facture F plus récente, la validation part ; la base répondra, sous ses mots', async () => {
    monter('client', serie('client'), '2026-10-05', null)
    expect(refusDeLaDate()).toEqual([])
    expect(valider().disabled).toBe(false)
    await act(async () => { fireEvent.click(valider()) })
    expect(faux.appels).toHaveLength(1)
    expect(faux.appels[0].args.p_valider).toBe(true)
  })

  it('la migration en base (FACT2-Q4) : devant une facture validée plus récente, le client lit le refus et la validation est retenue', () => {
    chronologie.enBase = true
    try {
      monter('client', serie('client'), '2026-10-05', null)
      expect(document.body.textContent).toContain('toutes séries confondues')
      expect(valider().disabled).toBe(true)
    } finally {
      chronologie.enBase = false
    }
  })

  it('« Mes ventes » dit le refus de la date à venir sans un mot du cabinet', () => {
    monter('client', serie('client'), '2026-11-07', null)
    const dits = refusDeLaDate()
    expect(dits).toHaveLength(1)
    expect(motsDuCabinet(dits[0])).toEqual([])
  })
})

// LA DATE D'ÉMISSION VIDÉE (relecture adverse du 12/12/2026) : le sélecteur de date d'un téléphone s'efface d'un geste, et
// « Valider la facture », un bouton hors du `submit` du formulaire, passe outre l'attribut `required`. `enregistrer_facture`
// datait alors la facture de `current_date` — le jour du serveur de la base, en UTC, que l'écran ne montrait pas — et la
// figeait ainsi. La validation se retient avant le clic, dans les deux espaces ; le brouillon reste sous `required`.
describe.each(['cabinet', 'client'] as const)('FactureFormModal — la date d’émission vidée, dans l’espace « %s »', (espace) => {
  it('le refus se dit avant le clic, et la validation grisée n’envoie rien', async () => {
    monter(espace, serie(espace), '', MODELES[espace])
    const dits = alertes().filter((t) => t.includes(REFUS_SANS_DATE_D_EMISSION))
    expect(dits).toHaveLength(1)
    expect(motsDuCabinet(dits[0])).toEqual([])
    expect(valider().disabled).toBe(true)
    await act(async () => { fireEvent.click(valider()) })
    expect(faux.appels).toHaveLength(0)
  })

  it('la date saisie de nouveau : le refus se tait et la validation part', async () => {
    monter(espace, serie(espace), '', MODELES[espace])
    fireEvent.change(document.querySelector('#date-emission')!, { target: { value: AUJOURDHUI } })
    expect(alertes().filter((t) => t.includes(REFUS_SANS_DATE_D_EMISSION))).toEqual([])
    expect(valider().disabled).toBe(false)
  })
})

// LA FACTURE S'ÉMET DÈS LA RÉALISATION (FAC-007 ; lib/delaiDeFacturation.ts) : un avis sous la date de l'opération, dans les
// deux espaces, jamais un refus.
describe.each(['cabinet', 'client'] as const)('FactureFormModal — la facture datée après l’opération, dans l’espace « %s »', (espace) => {
  const avisDuDelaiDeFacturation = () => screen.queryAllByRole('status').map((s) => s.textContent ?? '')
    .filter((t) => /s’émet dès la réalisation|au plus tard à la fin de ce mois/.test(t))

  it('une opération réalisée avant la date de la facture : l’avis le dit, la validation reste offerte', () => {
    monter(espace, serie(espace), '2026-11-02', MODELES[espace])
    expect(avisDuDelaiDeFacturation()).toEqual([])
    fireEvent.change(document.querySelector('#prestation')!, { target: { value: 'date' } })
    fireEvent.change(document.querySelector('#date-prestation')!, { target: { value: '2026-10-20' } })
    const dits = avisDuDelaiDeFacturation()
    expect(dits).toHaveLength(1)
    expect(dits[0]).toContain('L’opération est réalisée le 20/10/2026 et la facture est datée du 02/11/2026')
    expect(dits[0]).not.toMatch(/\b(tu|vous)\b/)
    expect(valider().disabled).toBe(false)
  })

  it('une période d’un seul mois : rien jusqu’à la fin de ce mois', () => {
    monter(espace, serie(espace), '2026-10-31', MODELES[espace])
    fireEvent.change(document.querySelector('#prestation')!, { target: { value: 'periode' } })
    fireEvent.change(document.querySelector('#periode-debut')!, { target: { value: '2026-10-12' } })
    fireEvent.change(document.querySelector('#periode-fin')!, { target: { value: '2026-10-20' } })
    expect(avisDuDelaiDeFacturation()).toEqual([])
    fireEvent.change(document.querySelector('#date-emission')!, { target: { value: '2026-11-02' } })
    expect(avisDuDelaiDeFacturation()[0]).toContain('au plus tard à la fin de ce mois, le 31/10/2026')
  })
})

// LA NOTE DUE À UN PARTICULIER (FAC-096 à FAC-100 ; lib/noteAuParticulier.ts) : un avis, dans les deux espaces, jamais un refus,
// sur le TTC des lignes telles qu'elles partent (le dossier fictif est en franchise : le TTC est le prix).
describe.each(['cabinet', 'client'] as const)('FactureFormModal — la note due à un particulier, dans l’espace « %s »', (espace) => {
  const avisDeLaNote = () => screen.queryAllByRole('status').map((s) => s.textContent ?? '')
    .filter((t) => /une note lui est due/.test(t))

  it('des services à un particulier de 25 € ou plus : l’avis le dit ; sous le seuil, des biens ou une entreprise, rien', () => {
    monter(espace, serie(espace), AUJOURDHUI, MODELES[espace])
    fireEvent.change(document.querySelector('#type-client')!, { target: { value: 'non_assujetti' } })
    fireEvent.change(document.querySelector('#nature-operation')!, { target: { value: 'services' } })
    fireEvent.change(document.querySelectorAll('tbody input')[2]!, { target: { value: '24.99' } })
    expect(avisDeLaNote()).toEqual([])
    fireEvent.change(document.querySelectorAll('tbody input')[2]!, { target: { value: '25' } })
    const dits = avisDeLaNote()
    expect(dits).toHaveLength(1)
    expect(dits[0]).toContain('arrêté n° 83-50/A du 3 octobre 1983')
    expect(dits[0]).not.toMatch(/\b(tu|vous)\b/)
    expect(valider().disabled).toBe(false)
    fireEvent.change(document.querySelector('#nature-operation')!, { target: { value: 'biens' } })
    expect(avisDeLaNote()).toEqual([])
    fireEvent.change(document.querySelector('#nature-operation')!, { target: { value: 'services' } })
    fireEvent.change(document.querySelector('#type-client')!, { target: { value: 'assujetti' } })
    expect(avisDeLaNote()).toEqual([])
  })
})

// LA RÉDUCTION DE PRIX NOMMÉE COMME TELLE (FAC-037 et FAC-060 ; lib/remisesDeLaFacture.ts) : un avis sous les lignes, dans les deux
// espaces, jamais un refus, sur les lignes telles qu'elles partent.
describe.each(['cabinet', 'client'] as const)('FactureFormModal — la réduction de prix nommée, dans l’espace « %s »', (espace) => {
  const avisDesRemises = () => Array.from(document.querySelectorAll('[data-avis="remises"]')).map((s) => s.textContent ?? '')

  it('une ligne à prix négatif non nommée : l’avis la désigne ; nommée « Remise », il se tait', () => {
    monter(espace, serie(espace), AUJOURDHUI, MODELES[espace])
    fireEvent.change(document.querySelectorAll('tbody input')[2]!, { target: { value: '100' } })
    expect(avisDesRemises()).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: '+ Ligne' }))
    const rangs = Array.from(document.querySelectorAll('tbody tr')).filter((tr) => tr.querySelector('input'))
    const champs = rangs[rangs.length - 1]!.querySelectorAll('input')
    fireEvent.change(champs[0]!, { target: { value: 'Divers' } })
    fireEvent.change(champs[2]!, { target: { value: '-10' } })
    const dits = avisDesRemises()
    expect(dits).toHaveLength(1)
    expect(dits[0]).toContain('La ligne « Divers » : un montant négatif qui n’est pas nommé comme une réduction de prix')
    expect(dits[0]).toContain('CGI, ann. II, art. 242 nonies A, I-9°')
    expect(dits[0]).not.toMatch(/\b(tu|vous)\b/)
    expect(valider().disabled).toBe(false)
    fireEvent.change(champs[0]!, { target: { value: 'Remise fidélité' } })
    expect(avisDesRemises()).toEqual([])
  })
})

// UNE DATE NETTEMENT PASSÉE, OU D'UNE ANNÉE ANTÉRIEURE (FACT-ANTIDATE-Q1 (B), lib/dateDEmissionPassee.ts) : un avis sous la
// date, jamais un refus — la validation reste offerte, dans les deux espaces.
describe.each(['cabinet', 'client'] as const)('FactureFormModal — la date d’émission passée, dans l’espace « %s »', (espace) => {
  const avis = () => document.querySelector('[data-avis="date-d-emission-passee"]')?.textContent ?? null

  it('plus d’une semaine avant le jour de Paris : l’avis se dit, la validation reste offerte', () => {
    monter(espace, serie(espace), '2026-10-12', MODELES[espace])
    expect(avis()).toContain('La facture est datée du 12/10/2026, 25 jours avant aujourd’hui')
    expect(avis()).toContain('CGI, ann. II, art. 242 nonies A, I')
    expect(refusDeLaDate()).toEqual([])
    expect(valider().disabled).toBe(false)
  })

  it('une semaine ou moins : muet', () => {
    monter(espace, serie(espace), '2026-10-30', MODELES[espace])
    expect(avis()).toBeNull()
  })

  it('le 30/12 validé le 02/01 : l’année antérieure se dit, sans rien retenir', () => {
    vi.setSystemTime(new Date('2027-01-02T10:00:00Z'))
    monter(espace, [], '2026-12-30', MODELES[espace])
    expect(avis()).toContain('3 jours avant aujourd’hui, dans l’année 2026, antérieure à celle d’aujourd’hui')
    expect(valider().disabled).toBe(false)
  })
})
