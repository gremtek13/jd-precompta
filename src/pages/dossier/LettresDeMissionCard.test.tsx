import { act, fireEvent, render, screen } from '@testing-library/react'
import { COUPURE_D_UNE_LECTURE, MORCEAU_NON_CHARGE } from '../../lib/coupureDuReseau'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../../test/ecrans'
import { motsDuRefus, REFUS_DE_LA_PROPOSITION } from '../../lib/lettresDeMission'
import type { LectureDesLettres, LectureDesMissions } from '../../lib/lettresDeMissionLecture'
import { PROPOSITION_RETENUE_PAR_LE_BROUILLON_OUVERT, type LettreComplete, type ModeleLu } from '../../lib/lettresDeMissionVue'
import LettresDeMissionCard from './LettresDeMissionCard'
import MissionsEnVigueurCard from './MissionsEnVigueurCard'

// L'ÉCRAN DES LETTRES DE MISSION (ligne 47, LM5). Les deux états du drapeau : baissé, aucune des deux cartes ne rend rien ni
// ne lit ; levé, la carte du dossier du cabinet dit ses lectures, n'offre aucun geste sur une lecture partielle, dit ses refus
// AVANT le clic aux mots du module, nomme dans chaque confirmation ce qui se fige, passe la fonction de la base seule sous un
// verrou (deux clics du même `act` : un appel) et fait relire ; la carte d'un client dit ses missions sans montant, et ne dit
// jamais « aucune » quand le dossier du cabinet ne lui est pas ouvert. Données FICTIVES.

const etat = vi.hoisted(() => ({
  leve: true,
  // LM7RR-Q1 : la continuation des forfaits d'un avenant (baissée par défaut, comme l'export).
  continuation: false,
  lecture: null as LectureDesLettres | null,
  missions: null as LectureDesMissions | null,
  appels: [] as [string, unknown[]][],
  lectures: 0,
  // L'issue que rendent les gestes (réussie d'emblée ; une coupure se règle par test).
  issue: { ok: true } as { ok: true } | { ok: false; message: string; coupe: boolean },
}))

vi.mock('../../lib/lettresDeMission', async (original) => {
  const reel = await original<typeof import('../../lib/lettresDeMission')>()
  return {
    ...reel,
    get LETTRES_DE_MISSION_PREVUES() { return etat.leve },
    get CONTINUATION_DES_FORFAITS_PREVUE() { return etat.continuation },
  }
})
vi.mock('../../lib/lettresDeMissionLecture', () => {
  const geste = (nom: string) => async (...args: unknown[]) => { etat.appels.push([nom, args]); return etat.issue }
  return {
    useLettresDuCabinet: (_d: string, _a: boolean, relecture: number) => { etat.lectures = relecture; return etat.lecture },
    useMissionsDuClient: () => etat.missions,
    enregistrerLeModele: geste('enregistrer_modele_de_lettre'),
    retirerLeModele: geste('retirer_modele_de_lettre'),
    enregistrerLeBrouillon: geste('enregistrer_brouillon_de_lettre'),
    proposerLaLettre: geste('proposer_lettre_de_mission'),
    enregistrerLaReponse: geste('enregistrer_reponse_a_la_lettre'),
    retirerLaLettre: geste('retirer_lettre_de_mission'),
  }
})
vi.mock('../../lib/supabase', () => ({ supabase: {} }))
// Le PDF d'une lettre proposée : tiré au clic, réglé par le test (réussi, ou en échec comme un chargement de pdf-lib coupé).
const pdf = vi.hoisted(() => ({ tirages: 0, echec: null as string | null, telecharges: [] as string[] }))
vi.mock('../../lib/pdfLettreDeMission', () => ({
  pdfDeLaLettre: async () => {
    pdf.tirages += 1
    await new Promise((r) => setTimeout(r, 0))
    if (pdf.echec !== null) throw new Error(pdf.echec)
    return new Uint8Array([1])
  },
}))
vi.mock('../../lib/telechargement', () => ({ telechargerLesOctets: (nom: string) => { pdf.telecharges.push(nom) } }))

const K = 'k0000000-0000-4000-8000-000000000001'
const C = 'c0000000-0000-4000-8000-000000000001'
const modele = (p: Partial<ModeleLu> = {}): ModeleLu => ({
  id: 'm1', titre: 'Modèle fictif', conditions_generales: 'Règles de l’Ordre.', missions: { tenue_comptable: 'Tenir.' },
  clauses: { sous_traitance: 'Clause.' }, remplace_id: null, cree_le: '2026-11-01T10:00:00Z', retire_le: null, ...p,
})
const lettre = (p: Partial<LettreComplete> = {}): LettreComplete => ({
  id: 'l1', remplace_id: null, dossier_client_id: C, date_effet: '2027-01-01', fin_initiale: '2027-12-31', reconduction_tacite: true,
  proposee_le: null, acceptee_le: null, refusee_le: null, retiree_le: null, fin_au: null, modele_id: 'm1', missions: ['tenue_comptable'],
  repartition: [{ tache: 'Déposer les pièces', par: 'client' }], honoraires: [{ forme: 'forfait', libelle: 'Tenue', montant_ht: 150, periodicite: 'mois' }],
  premier_exercice: 2027, preavis_mois: 3, signataire_nom: 'Signataire fictif', signataire_qualite: null, signataire_compte: null,
  modifiee_le: '2026-11-10T10:00:00.123456Z', identite_client: null, identite_cabinet: null, clauses: null, empreinte: null,
  mode_acceptation: null, document_signe_id: null, empreinte_papier: null, signee_le: null, cree_le: '2026-11-10T10:00:00Z', ...p,
})
const lue = (p: Partial<Extract<LectureDesLettres, { etat: 'lue' }>> = {}): LectureDesLettres => ({
  etat: 'lue', dossierId: K, modeles: [modele()], lettres: [lettre()], documents: [], clients: [{ id: C, nom: 'Client fictif', adresse: '1 rue fictive' }],
  identiteDuCabinet: { siret: '11111111111111', adresse: '2 rue fictive' }, conserves: new Set(), ...p,
})

beforeEach(() => { etat.leve = true; etat.continuation = false; etat.lecture = lue(); etat.missions = null; etat.appels = []; etat.lectures = 0; etat.issue = { ok: true } })
afterEach(() => { vi.restoreAllMocks() })

describe('la carte des lettres de mission', () => {
  it('baissé : rien ; levé hors du dossier du cabinet : rien', () => {
    etat.leve = false
    expect(render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />).container.innerHTML).toBe('')
    etat.leve = true
    expect(render(<LettresDeMissionCard dossierId={C} estLeDossierDuCabinet={false} />).container.innerHTML).toBe('')
  })

  it('pas revenue : « Chargement… » ; lue en partie : le motif, aucun geste', () => {
    etat.lecture = null
    const { unmount } = render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />)
    expect(screen.getByText('Chargement…')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
    unmount()
    etat.lecture = { etat: 'illisible', dossierId: K, motif: 'lecture tronquée' }
    render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />)
    expect(screen.getByRole('alert').textContent).toContain('lecture tronquée')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('proposer : la confirmation nomme ce qui se fige, la fonction reçoit la version lue, une seule fois, puis relit', async () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />)
    const bouton = screen.getByRole('button', { name: 'Proposer' })
    await act(async () => { fireEvent.click(bouton); fireEvent.click(bouton) })
    expect(confirmer.mock.calls[0][0]).toContain('« Client fictif »')
    expect(confirmer.mock.calls[0][0]).toContain('Tenue : 150,00 € HT par mois')
    expect(etat.appels).toEqual([['proposer_lettre_de_mission', [K, 'l1', '2026-11-10T10:00:00.123456Z']]])
    expect(etat.lectures).toBe(1)
    expect(await screen.findByText('Lettre proposée : elle est figée ✓')).toBeTruthy()
  })

  it('le refus de la proposition se dit AVANT le clic, aux mots de la fonction', () => {
    etat.lecture = lue({ clients: [{ id: C, nom: 'Client fictif', adresse: null }] })
    render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />)
    expect((screen.getByRole('button', { name: 'Proposer' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(motsDuRefus(REFUS_DE_LA_PROPOSITION, 'adresseDuClient'))).toBeTruthy()
  })

  // LM-BROUILLON-Q1 (A), 14/12/2026 : « Proposer » fige la version enregistrée ; le brouillon de la lettre ouvert, le bouton attend.
  it('le brouillon de la lettre ouvert : « Proposer » désactivé sous sa phrase, rendu à la fermeture', () => {
    render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />)
    expect((screen.getByRole('button', { name: 'Proposer' }) as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Reprendre' }))
    expect((screen.getByRole('button', { name: 'Proposer' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(PROPOSITION_RETENUE_PAR_LE_BROUILLON_OUVERT)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect((screen.getByRole('button', { name: 'Proposer' }) as HTMLButtonElement).disabled).toBe(false)
    expect(screen.queryByText(PROPOSITION_RETENUE_PAR_LE_BROUILLON_OUVERT)).toBeNull()
  })

  it('un nouveau modèle : refusé avant le clic tant qu’incomplet, puis confirmé et écrit sous verrou', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />)
    fireEvent.click(screen.getByRole('button', { name: 'Nouveau modèle' }))
    const enregistrer = screen.getByRole('button', { name: 'Enregistrer le modèle' }) as HTMLButtonElement
    expect(enregistrer.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Titre'), { target: { value: 'Modèle 2027' } })
    fireEvent.change(screen.getByLabelText(/^Conditions générales/), { target: { value: 'Conditions sans le mot.' } })
    fireEvent.change(screen.getByLabelText(/^Tenue de la comptabilité/), { target: { value: 'Tenir les comptes.' } })
    expect(screen.getByText(/ne nomment pas l’Ordre/)).toBeTruthy()
    await act(async () => { fireEvent.click(enregistrer); fireEvent.click(enregistrer) })
    expect(etat.appels).toHaveLength(1)
    expect(etat.appels[0]).toEqual(['enregistrer_modele_de_lettre', [K, {
      titre: 'Modèle 2027', conditions: 'Conditions sans le mot.', missions: { tenue_comptable: 'Tenir les comptes.' }, clauses: {}, remplaceId: null,
    }]])
  })

  it('la réponse sur papier : le document et la date, la confirmation qui dit que le papier ne se supprimera plus', async () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const p = lettre({ proposee_le: '2026-11-10T09:00:00Z', empreinte: 'a'.repeat(64), clauses: ['sous_traitance'], identite_client: {}, identite_cabinet: {} })
    etat.lecture = lue({ lettres: [p], documents: [{ id: 'd1', nom_fichier: 'signee.pdf', storage_hash: 'b'.repeat(64), created_at: '2026-11-10T12:00:00Z' }] })
    render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />)
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la réponse' }))
    const enregistrer = screen.getAllByRole('button', { name: 'Enregistrer la réponse' }).at(-1) as HTMLButtonElement
    expect(enregistrer.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText(/Le papier signé/), { target: { value: 'd1' } })
    fireEvent.change(screen.getByLabelText('Signé le'), { target: { value: '2026-11-10' } })
    await act(async () => { fireEvent.click(enregistrer) })
    expect(confirmer.mock.calls[0][0]).toContain('il ne se supprimera plus')
    expect(etat.appels).toEqual([['enregistrer_reponse_a_la_lettre', [K, 'l1', 'acceptee_sur_papier', 'd1', '2026-11-10']]])
  })

  it('le PDF n’est offert que pour une lettre proposée', () => {
    render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />)
    expect(screen.queryByRole('button', { name: 'PDF' })).toBeNull()
  })

  // Relecture adverse du 12/12/2026 : le PDF se tire sous son verrou (deux clics du même `act` : un tirage), et un tirage
  // qui échoue — pdf-lib chargé au clic, une connexion coupée — se DIT, au lieu de laisser le bouton se rallumer en silence.
  it('le PDF : deux clics du même act, un tirage et un téléchargement ; un tirage en échec se dit', async () => {
    pdf.tirages = 0; pdf.echec = null; pdf.telecharges = []
    const p = lettre({ proposee_le: '2026-11-10T09:00:00Z', empreinte: 'a'.repeat(64), clauses: ['sous_traitance'], identite_client: {}, identite_cabinet: {} })
    etat.lecture = lue({ lettres: [p] })
    const { unmount } = render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />)
    const bouton = screen.getByRole('button', { name: 'PDF' })
    await act(async () => { fireEvent.click(bouton); fireEvent.click(bouton) })
    await act(async () => { await new Promise((r) => setTimeout(r, 5)) })
    expect(pdf.tirages).toBe(1)
    expect(pdf.telecharges).toEqual(['lettre-de-mission-2026-11-10-aaaaaaaa.pdf'])
    expect(screen.queryByRole('alert')).toBeNull()
    unmount()
    pdf.echec = 'Failed to fetch dynamically imported module'
    render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'PDF' })) })
    await act(async () => { await new Promise((r) => setTimeout(r, 5)) })
    expect(pdf.telecharges).toHaveLength(1)
    expect(screen.getByRole('alert').textContent).toMatch(/^Le PDF de la lettre n’a pas pu être tiré/)
    expect((screen.getByRole('button', { name: 'PDF' }) as HTMLButtonElement).disabled).toBe(false)
  })

  // Relecture du 12/12/2026 : une coupure disait « n’a pas pu être tiré : […] un enregistrement a peut-être abouti […]. Rien n’a été
  // écrit » — contradictoire. Le PDF n'écrit rien : une coupure dit la phrase d'une lecture, un morceau non chargé la sienne.
  it('le PDF en échec : la coupure et le morceau non chargé ont leur phrase, sans celle d’un enregistrement', async () => {
    const p = lettre({ proposee_le: '2026-11-10T09:00:00Z', empreinte: 'a'.repeat(64), clauses: ['sous_traitance'], identite_client: {}, identite_cabinet: {} })
    etat.lecture = lue({ lettres: [p] })
    const cas: [string, string][] = [
      ['TypeError: Load failed', `Le PDF de la lettre n’a pas pu être tiré : ${COUPURE_D_UNE_LECTURE}.`],
      ['Failed to fetch dynamically imported module: https://x/assets/pdf-lib.js', `Le PDF de la lettre n’a pas pu être tiré. ${MORCEAU_NON_CHARGE}`],
      ['boom', 'Le PDF de la lettre n’a pas pu être tiré : boom. Rien n’a été écrit ; vous pouvez réessayer.'],
    ]
    for (const [echec, attendu] of cas) {
      pdf.echec = echec
      const { unmount } = render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />)
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'PDF' })) })
      await act(async () => { await new Promise((r) => setTimeout(r, 5)) })
      const dit = screen.getByRole('alert').textContent ?? ''
      expect(dit, echec).toBe(attendu)
      expect(dit).not.toMatch(/enregistrement|TypeError|Load failed|dynamically/)
      unmount()
    }
    pdf.echec = null
  })

  // OEC-037 (comparaison n° 9) : la signature qui suit la date d'effet se dit avant le clic et sur la ligne, sans refus.
  it('une date de signature après l’effet se dit avant le clic, la réponse reste offerte ; sur la ligne une fois acceptée', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const p = lettre({ date_effet: '2026-11-01', fin_initiale: '2027-10-31', premier_exercice: 2026, proposee_le: '2026-10-20T09:00:00Z',
      empreinte: 'a'.repeat(64), clauses: ['sous_traitance'], identite_client: {}, identite_cabinet: {} })
    etat.lecture = lue({ lettres: [p], documents: [{ id: 'd1', nom_fichier: 'signee.pdf', storage_hash: 'b'.repeat(64), created_at: '2026-11-10T12:00:00Z' }] })
    const { unmount } = render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />)
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la réponse' }))
    fireEvent.change(screen.getByLabelText(/Le papier signé/), { target: { value: 'd1' } })
    fireEvent.change(screen.getByLabelText('Signé le'), { target: { value: '2026-10-25' } })
    expect(screen.queryByText(/après sa date d’effet/)).toBeNull()
    fireEvent.change(screen.getByLabelText('Signé le'), { target: { value: '2026-11-10' } })
    expect(screen.getByText(/Signée le 10\/11\/2026, après sa date d’effet du 01\/11\/2026/).textContent).toContain('ordonnance n° 45-2138, art. 24')
    const enregistrer = screen.getAllByRole('button', { name: 'Enregistrer la réponse' }).at(-1) as HTMLButtonElement
    expect(enregistrer.disabled).toBe(false)
    await act(async () => { fireEvent.click(enregistrer) })
    expect(etat.appels).toEqual([['enregistrer_reponse_a_la_lettre', [K, 'l1', 'acceptee_sur_papier', 'd1', '2026-11-10']]])
    unmount()
    etat.lecture = lue({ lettres: [{ ...p, acceptee_le: '2026-11-10T15:00:00Z', mode_acceptation: 'papier', document_signe_id: 'd1',
      empreinte_papier: 'b'.repeat(64), signee_le: '2026-11-10' }] })
    render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />)
    expect(screen.getByText(/Signée le 10\/11\/2026, après sa date d’effet du 01\/11\/2026/)).toBeTruthy()
  })

  // OEC-031 (comparaison n° 9) : les dossiers qu'aucune lettre en vigueur ne couvre, chacun avec ce que dit sa dernière lettre.
  it('les dossiers sans lettre en vigueur se nomment ; un dossier couvert ne s’y dit pas', () => {
    const D = 'd0000000-0000-4000-8000-000000000001'
    etat.lecture = lue({ clients: [{ id: C, nom: 'Client fictif', adresse: '1 rue fictive' }, { id: D, nom: 'Autre fictif', adresse: null }] })
    const { unmount } = render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />)
    expect(screen.getByText('Dossiers sans lettre de mission en vigueur aujourd’hui')).toBeTruthy()
    const items = screen.getAllByRole('listitem').map((li) => li.textContent).filter((t) => /^(Client|Autre) fictif — /.test(t ?? ''))
    expect(items).toEqual(['Client fictif — une lettre en brouillon', 'Autre fictif — aucune lettre'])
    unmount()
    // LM-CONSERVES-Q1 (A) : le dossier conservé d'un client parti n'y entre pas.
    etat.lecture = lue({ clients: [{ id: C, nom: 'Client fictif', adresse: '1 rue fictive' }, { id: D, nom: 'Autre fictif', adresse: null }],
      conserves: new Set([D]) })
    const conserve = render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />)
    expect(screen.getAllByRole('listitem').map((li) => li.textContent).filter((t) => /^(Client|Autre) fictif — /.test(t ?? '')))
      .toEqual(['Client fictif — une lettre en brouillon'])
    conserve.unmount()
    etat.lecture = lue({ lettres: [lettre({ date_effet: '2026-01-01', fin_initiale: '2026-12-31', premier_exercice: 2026,
      proposee_le: '2025-12-01T09:00:00Z', acceptee_le: '2025-12-02T09:00:00Z', mode_acceptation: 'papier', document_signe_id: 'd1',
      empreinte_papier: 'b'.repeat(64), signee_le: '2025-12-02', empreinte: 'a'.repeat(64) })] })
    render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />)
    expect(screen.queryByText('Dossiers sans lettre de mission en vigueur aujourd’hui')).toBeNull()
  })

  // OEC9-Q1 (A) : la mission reconduite tacitement se rappelle chaque année, à la date anniversaire de sa lettre.
  it('une lettre reconduite tacitement se rappelle à son anniversaire, et se tait le reste de l’année', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2026-12-07T10:00:00Z'))
      etat.lecture = lue({ lettres: [lettre({ date_effet: '2025-12-01', fin_initiale: '2026-11-30', reconduction_tacite: true, premier_exercice: 2025,
        proposee_le: '2025-11-01T09:00:00Z', acceptee_le: '2025-11-02T09:00:00Z', mode_acceptation: 'papier', document_signe_id: 'd1',
        empreinte_papier: 'b'.repeat(64), signee_le: '2025-11-02', empreinte: 'a'.repeat(64) })] })
      const { unmount } = render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />)
      expect(screen.getByText('Missions reconduites tacitement, à réexaminer')).toBeTruthy()
      expect(screen.getAllByRole('listitem').some((li) => li.textContent === 'Client fictif — anniversaire le 01/12/2026')).toBe(true)
      unmount()
      vi.setSystemTime(new Date('2027-03-07T10:00:00Z'))
      render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />)
      expect(screen.queryByText('Missions reconduites tacitement, à réexaminer')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})

// L'AVENANT DIT CE QUE CHACUN DE SES FORFAITS CONTINUE (LM7RR-Q1 (A)) : baissé, la nouvelle version n'offre aucun choix ; levé,
// chaque forfait d'un avenant offre « rien de déclaré » (d'emblée : rien ne se libère sans un geste), « continue » un forfait
// de la version d'avant, ou « mission neuve » ; ce qui part est le rang continué, ou nul ; la confirmation le nomme.
describe('la continuation des forfaits d’un avenant, à l’écran', () => {
  const acceptee = lettre({
    proposee_le: '2026-11-10T09:00:00Z', acceptee_le: '2026-11-12T09:00:00Z', empreinte: 'a'.repeat(64), clauses: ['sous_traitance'],
    identite_client: {}, identite_cabinet: {}, mode_acceptation: 'papier', document_signe_id: 'd1', empreinte_papier: 'b'.repeat(64),
    signee_le: '2026-11-11', honoraires: [{ forme: 'forfait', libelle: 'Tenue', montant_ht: 150, periodicite: 'mois' }],
  })
  const ouvrirLaNouvelleVersion = () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    etat.lecture = lue({ lettres: [acceptee] })
    render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />)
    // Le modèle a aussi sa « Nouvelle version » : celle de la lettre vient après lui.
    fireEvent.click(screen.getAllByRole('button', { name: 'Nouvelle version' }).at(-1)!)
  }

  it('baissé : aucun choix, aucune déclaration ne part', async () => {
    ouvrirLaNouvelleVersion()
    expect(screen.queryByLabelText('Ce que continue le forfait de la ligne 1')).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le brouillon' })) })
    expect(etat.appels).toHaveLength(1)
    const contenu = etat.appels[0][1][2] as { honoraires: object[]; remplace_id: string }
    expect(contenu.remplace_id).toBe('l1')
    expect(contenu.honoraires.every((h) => !('continue' in h))).toBe(true)
  })

  it('le montant d’une ligne se lit par la règle commune des nombres : « 12 50 » retenu avant le clic, « 1 234,56 » part', async () => {
    ouvrirLaNouvelleVersion()
    const montant = screen.getByLabelText('Montant HT de la ligne 1')
    const enregistrer = screen.getByRole('button', { name: 'Enregistrer le brouillon' }) as HTMLButtonElement
    fireEvent.change(montant, { target: { value: '12 50' } })
    expect(enregistrer.disabled).toBe(true)
    fireEvent.change(montant, { target: { value: '1 234,56' } })
    expect(enregistrer.disabled).toBe(false)
    await act(async () => { fireEvent.click(enregistrer) })
    expect(etat.appels).toHaveLength(1)
    expect((etat.appels[0][1][2] as { honoraires: { montant_ht: number }[] }).honoraires[0].montant_ht).toBe(1234.56)
  })

  it('levé : rien de déclaré d’emblée ; « mission neuve » part nulle, « continue » part le rang, sous un seul appel', async () => {
    etat.continuation = true
    ouvrirLaNouvelleVersion()
    const choix = screen.getByLabelText('Ce que continue le forfait de la ligne 1') as HTMLSelectElement
    expect(choix.value).toBe('')
    expect([...choix.options].map((o) => o.textContent)).toEqual([
      'Rien de déclaré : comparé à tous les forfaits d’avant', 'Continue « Tenue : 150,00 € HT par mois »',
      'Mission neuve : facturée à côté des forfaits d’avant'])
    expect(screen.getByText(/dites ce qu’il continue de la version d’avant/)).toBeTruthy()
    fireEvent.change(choix, { target: { value: 'neuve' } })
    const enregistrer = screen.getByRole('button', { name: 'Enregistrer le brouillon' })
    await act(async () => { fireEvent.click(enregistrer); fireEvent.click(enregistrer) })
    expect(etat.appels).toHaveLength(1)
    expect((etat.appels[0][1][2] as { honoraires: object[] }).honoraires).toEqual([
      { forme: 'forfait', libelle: 'Tenue', montant_ht: 150, periodicite: 'mois', continue: null }])
  })

  it('levé : le brouillon d’un avenant relit sa déclaration, et la confirmation de sa proposition la nomme', () => {
    etat.continuation = true
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const avenant = lettre({ id: 'l2', remplace_id: 'l1', honoraires: [{ forme: 'forfait', libelle: 'Tenue', montant_ht: 160, periodicite: 'mois', continue: 1 }] })
    etat.lecture = lue({ lettres: [acceptee, avenant] })
    render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Proposer' }).at(-1)!)
    expect(confirmer.mock.calls[0][0]).toContain('« Tenue » : continue « Tenue » de la version d’avant')
    fireEvent.click(screen.getByRole('button', { name: 'Reprendre' }))
    expect((screen.getByLabelText('Ce que continue le forfait de la ligne 1') as HTMLSelectElement).value).toBe('1')
  })
})

describe('les missions en vigueur, dans le dossier d’un client', () => {
  it('baissé : rien ; dans le dossier du cabinet : rien', () => {
    etat.leve = false
    expect(render(<MissionsEnVigueurCard dossierId={C} estLeDossierDuCabinet={false} />).container.innerHTML).toBe('')
    etat.leve = true
    expect(render(<MissionsEnVigueurCard dossierId={K} estLeDossierDuCabinet />).container.innerHTML).toBe('')
  })

  it('le dossier du cabinet fermé à ce compte : jamais « aucune lettre »', () => {
    etat.missions = { etat: 'fermee', dossierClientId: C }
    render(<MissionsEnVigueurCard dossierId={C} estLeDossierDuCabinet={false} />)
    expect(screen.queryByText(/Aucune lettre/)).toBeNull()
    expect(screen.getByText(/ne vous est pas ouvert/)).toBeTruthy()
    // Relecture adverse du 12/12/2026 : « cette lettre » ne renvoyait à aucune lettre nommée ; la phrase dit celles du client.
    expect(screen.getByText(/ne vous est pas ouvert/).textContent).toBe('Les lettres de mission se lisent dans le dossier du cabinet, '
      + 'qui ne vous est pas ouvert : ce que les lettres de ce client confient au cabinet ne se dit pas ici.')
  })

  it('la lecture refusée par la base (LM5-Q2) : dite refusée, à ses mots, jamais « aucune lettre »', () => {
    etat.missions = { etat: 'refusee', dossierClientId: C, motif: 'Accès refusé à ce dossier.' }
    render(<MissionsEnVigueurCard dossierId={C} estLeDossierDuCabinet={false} />)
    expect(screen.queryByText(/Aucune lettre/)).toBeNull()
    expect(screen.getByRole('status').textContent).toBe('La base a refusé la lecture des lettres de mission de ce client '
      + '(Accès refusé à ce dossier.) : ce qu’elles confient au cabinet ne se dit pas ici.')
  })

  it('lue : les missions et leurs dates, aucun montant', () => {
    etat.missions = {
      etat: 'lue', dossierClientId: C, lettres: [{ ...lettre({ proposee_le: '2026-11-10T09:00:00Z', acceptee_le: '2026-11-10T12:00:00Z', date_effet: '2026-01-01' }) }],
    }
    const { container } = render(<MissionsEnVigueurCard dossierId={C} estLeDossierDuCabinet={false} />)
    expect(container.textContent).toContain('Tenue de la comptabilité')
    expect(container.textContent).not.toContain('€')
    expect(container.textContent).not.toContain('En préparation')
  })

  it('un brouillon (LM5Q2-Q1 (B)) et une proposition sans réponse se disent en préparation, chacun par son état', () => {
    etat.missions = {
      etat: 'lue', dossierClientId: C, lettres: [
        { ...lettre({ id: 'b1', proposee_le: null, acceptee_le: null, date_effet: '2027-01-01' }) },
        { ...lettre({ id: 'p1', proposee_le: '2026-11-10T09:00:00Z', acceptee_le: null, date_effet: '2026-12-01' }) },
        { ...lettre({ id: 'r1', proposee_le: null, acceptee_le: null, retiree_le: '2026-11-10T09:00:00Z' }) },
      ],
    }
    const { container } = render(<MissionsEnVigueurCard dossierId={C} estLeDossierDuCabinet={false} />)
    expect(screen.getByText('Aucune lettre de mission en vigueur aujourd’hui.')).toBeTruthy()
    const items = [...container.querySelectorAll('h4 + ul li')].map((li) => li.textContent)
    expect(items).toHaveLength(2)
    expect(items[0]).toContain('Brouillon')
    expect(items[0]).toContain('effet prévu le 01/01/2027 — le cabinet la rédige : elle peut encore changer')
    expect(items[1]).toContain('Proposée')
    expect(items[1]).toContain('en attente de sa réponse')
    expect(container.textContent).not.toContain('€')
  })
})

// UNE RÉPONSE PERDUE (relecture adverse du câblage, 12/12/2026). Une création partie sans réponse a peut-être écrit : un modèle ou
// une lettre de plus ne s'efface jamais (retirés, ils restent). La carte le dit en français, relit, et retient l'enregistrement de la
// même saisie tant que la fenêtre reste ouverte ; la fermer et la rouvrir rend le geste. Un refus rendu ne retient rien.
describe('une création partie sans réponse', () => {
  const COUPURE = 'La connexion à internet s’est coupée avant la réponse : le modèle est peut-être enregistré. Relisez la liste une fois le réseau revenu, avant de recommencer.'

  const remplirLeModele = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Nouveau modèle' }))
    fireEvent.change(screen.getByLabelText('Titre'), { target: { value: 'Modèle 2027' } })
    fireEvent.change(screen.getByLabelText(/^Conditions générales/), { target: { value: 'Règles de l’Ordre.' } })
    fireEvent.change(screen.getByLabelText(/^Tenue de la comptabilité/), { target: { value: 'Tenir les comptes.' } })
  }

  it('un nouveau modèle coupé : la phrase dite, la liste relue, le second enregistrement retenu tant que la saisie reste ouverte', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    etat.issue = { ok: false, message: COUPURE, coupe: true }
    render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />)
    remplirLeModele()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le modèle' })) })
    expect(screen.getByRole('alert').textContent).toBe(COUPURE)
    expect(etat.lectures).toBe(1)
    const enregistrer = screen.getByRole('button', { name: 'Enregistrer le modèle' }) as HTMLButtonElement
    expect(enregistrer.disabled).toBe(true)
    expect(screen.getByText(/est peut-être déjà enregistré/)).toBeTruthy()
    await act(async () => { fireEvent.submit(enregistrer.closest('form')!) })
    expect(etat.appels).toHaveLength(1)
    // Fermée puis rouverte : une saisie neuve, le geste rendu.
    etat.issue = { ok: true }
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    remplirLeModele()
    expect((screen.getByRole('button', { name: 'Enregistrer le modèle' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('une nouvelle lettre coupée : retenue de même ; un refus rendu ne retient rien', async () => {
    etat.issue = { ok: false, message: 'La base a refusé.', coupe: false }
    render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />)
    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle lettre' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le brouillon' })) })
    expect((screen.getByRole('button', { name: 'Enregistrer le brouillon' }) as HTMLButtonElement).disabled).toBe(false)
    etat.issue = { ok: false, message: 'coupée', coupe: true }
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le brouillon' })) })
    expect((screen.getByRole('button', { name: 'Enregistrer le brouillon' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(/est peut-être déjà enregistré/)).toBeTruthy()
    expect(etat.appels).toHaveLength(2)
  })

  // LA FRAPPE N'EFFACE QU'UN SUCCÈS (relecture adverse du câblage, 12/12/2026) : chaque frappe repassait par `ouvrir`, qui vidait
  // l'avis ; la phrase « peut-être enregistré » ou un refus disparaissait dès qu'on retapait. Elle reste jusqu'au geste suivant.
  it('une coupure ou un refus restent dits pendant la frappe ; un succès s’efface', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    etat.issue = { ok: false, message: COUPURE, coupe: true }
    render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />)
    remplirLeModele()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le modèle' })) })
    fireEvent.change(screen.getByLabelText('Titre'), { target: { value: 'Modèle 2027 bis' } })
    expect(screen.getByRole('alert').textContent).toBe(COUPURE)
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))

    etat.issue = { ok: false, message: 'La base a refusé.', coupe: false }
    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle lettre' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le brouillon' })) })
    fireEvent.change(screen.getByLabelText('Signataire (nom)'), { target: { value: 'A. Martin' } })
    expect(screen.getByRole('alert').textContent).toBe('La base a refusé.')

    etat.issue = { ok: true }
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le brouillon' })) })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByText(/✓/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle lettre' }))
    fireEvent.change(screen.getByLabelText('Signataire (nom)'), { target: { value: 'B. Durand' } })
    expect(screen.queryByText(/✓/)).toBeNull()
  })

  it('la réécriture d’un brouillon lu n’est pas retenue : la base refuse d’elle-même une version dépassée', async () => {
    etat.issue = { ok: false, message: 'coupée', coupe: true }
    render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />)
    fireEvent.click(screen.getByRole('button', { name: 'Reprendre' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le brouillon' })) })
    expect((screen.getByRole('button', { name: 'Enregistrer le brouillon' }) as HTMLButtonElement).disabled).toBe(false)
  })
})

// UN MONTANT NE SE COUPE PAS EN FIN DE LIGNE (CLAUDE.md, Vérification visuelle) : à l'écran, les honoraires d'une lettre portent
// les espaces insécables de `formatMoney` ; le PDF garde ses espaces simples (Helvetica n'a pas l'espace fine).
describe('les honoraires à l’écran', () => {
  it('la résiliation dit les honoraires avec un montant insécable', () => {
    const acceptee = lettre({
      proposee_le: '2026-11-10T09:00:00Z', acceptee_le: '2026-11-12T09:00:00Z', empreinte: 'a'.repeat(64), clauses: ['sous_traitance'],
      identite_client: {}, identite_cabinet: {}, mode_acceptation: 'papier', document_signe_id: 'd1', empreinte_papier: 'b'.repeat(64),
      signee_le: '2026-11-11', honoraires: [{ forme: 'forfait', libelle: 'Tenue', montant_ht: 1200.5, periodicite: 'mois' }],
    })
    etat.lecture = lue({ lettres: [acceptee] })
    render(<LettresDeMissionCard dossierId={K} estLeDossierDuCabinet />)
    fireEvent.click(screen.getByRole('button', { name: 'Résilier' }))
    const texte = screen.getByText(/^Ses honoraires/).textContent ?? ''
    expect(texte).toContain('1\u202f200,50\u00a0€')
    expect(texte).not.toMatch(/\d \d/)
  })
})
