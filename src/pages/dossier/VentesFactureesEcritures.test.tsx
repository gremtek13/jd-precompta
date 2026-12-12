import { AUCUNE_PIECE_CITEE } from '../../lib/facturesSources'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { etatsDesVentesFacturees, type EtatsDesVentes, type LigneDuBrouillonLue } from '../../lib/ecrituresVentesFactureesEcran'
import { lignesAuBrouillon } from '../../lib/ecrituresVentesFacturees'
import { PLAN_PAR_DEFAUT } from '../../lib/planComptable'
import VentesFactureesEcritures from './VentesFactureesEcritures'

// LA SECTION SEULE (étape VF4c1), sur des états que l'on fixe : le câblage de l'onglet est éprouvé par
// EcrituresTab.ventesFacturees.test.tsx ; ici, ce que l'onglet ne peut pas produire sur des lectures qui se tiennent — un
// geste que la base refuserait. Le refus se DIT avant le clic, le bouton est grisé, et rien ne part. Données FICTIVES.
const faux = vi.hoisted(() => ({ rpcs: [] as string[], erreur: null as { message: string; code?: string } | null }))
vi.mock('../../lib/supabase', () => ({
  supabase: { rpc: (nom: string) => { faux.rpcs.push(nom); return Promise.resolve({ data: null, error: faux.erreur }) } },
}))

function etats(): Extract<EtatsDesVentes, { etat: 'lus' }> {
  const r = etatsDesVentesFacturees({
    sources: { piecesCitees: AUCUNE_PIECE_CITEE,
      dossierId: 'd1',
      factures: [{
        id: 'f1', dossier_id: 'd1', statut: 'validee', type: 'facture', numero: 'F2025-0001', date_emission: '2025-11-10',
        tiers_nom: 'Client fictif', tiers_siret: null, facture_origine_id: null, source_de_la_vente: true, nature_operation: 'services',
        option_debits: false, date_prestation: null, montant_ttc: 120,
      }],
      lignes: [{ facture_id: 'f1', ordre: 1, designation: 'Prestation fictive', quantite: 1, prix_unitaire_ht: 100, taux_tva: 20 }],
      encaissements: [], parts: [], mouvements: [], exemplaires: [], reprises: [],
    },
    brouillon: [], mode: 'engagement', plan: PLAN_PAR_DEFAUT, banques: { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null }, anneesValidees: [], ventesParLesFactures: true,
  })
  if (r.etat !== 'lus') throw new Error(r.motif)
  return r
}

describe('la section des ventes facturées, seule', () => {
  it('un geste que la base refuserait : le refus dit avant le clic, le bouton grisé, rien ne part', () => {
    const r = etats()
    expect(r.sources.map((s) => [s.cle, s.geste, s.refus])).toEqual([['facture|f1', 'ecrire', null]])
    const refusee = { ...r, sources: r.sources.map((s) => ({ ...s, refus: 'Refus fictif de la base.' })) }
    vi.spyOn(window, 'confirm').mockImplementation(() => true)
    render(<VentesFactureesEcritures etats={refusee} annee="toutes" motifIncomplet={null} relecture={false} relire={async () => {}} lettrageDesFactures={new Map()} />)
    const ligne = screen.getByText(/^La facture F2025-0001/).closest('tr') as HTMLElement
    expect(within(ligne).getByText('Refus fictif de la base.')).toBeTruthy()
    const bouton = within(ligne).getByRole('button', { name: 'Écrire' })
    expect(bouton.hasAttribute('disabled')).toBe(true)
    expect(bouton.getAttribute('title')).toBe('Refus fictif de la base.')
    fireEvent.click(bouton)
    expect(faux.rpcs).toEqual([])
  })

  it('« Changer le compte » ne s’ouvre pas pendant une relecture : les états affichés sont ceux d’avant', () => {
    const r = etatsDesVentesFacturees({
      sources: { piecesCitees: AUCUNE_PIECE_CITEE,
        dossierId: 'd1',
        factures: [{
          id: 'f1', dossier_id: 'd1', statut: 'validee', type: 'facture', numero: 'F2025-0001', date_emission: '2025-11-10',
          tiers_nom: 'Client fictif', tiers_siret: null, facture_origine_id: null, source_de_la_vente: true,
          nature_operation: 'services', option_debits: false, date_prestation: null, montant_ttc: 120,
        }],
        lignes: [{ facture_id: 'f1', ordre: 1, designation: 'Prestation fictive', quantite: 1, prix_unitaire_ht: 100, taux_tva: 20 }],
        encaissements: [{
          id: 'e1', dossier_id: 'd1', facture_id: 'f1', date_encaissement: '2025-11-20', montant: 120, moyen: 'compensation',
          ligne_bancaire_id: null, annule_id: null, cree_le: '2025-11-20T10:00:00Z', retire_le: null, compte_contrepartie: '467100',
          cree_par: null,
        }],
        parts: [{ encaissement_id: 'e1', dossier_id: 'd1', taux: 20, montant: 120 }], mouvements: [], exemplaires: [], reprises: [],
      },
      brouillon: [], mode: 'tresorerie', plan: PLAN_PAR_DEFAUT, banques: { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null }, anneesValidees: [], ventesParLesFactures: true,
    })
    const vue = render(<VentesFactureesEcritures etats={r} annee="toutes" motifIncomplet={null} relecture relire={async () => {}} lettrageDesFactures={new Map()} />)
    const changer = screen.getByRole('button', { name: 'Changer le compte' })
    expect(changer.hasAttribute('disabled')).toBe(true)
    fireEvent.click(changer)
    expect(screen.queryByRole('textbox')).toBeNull()
    vue.rerender(<VentesFactureesEcritures etats={r} annee="toutes" motifIncomplet={null} relecture={false} relire={async () => {}} lettrageDesFactures={new Map()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Changer le compte' }))
    expect(screen.getByRole('textbox')).toBeTruthy()
    expect(faux.rpcs).toEqual([])
  })

  it('sans refus, le même état offre son geste', () => {
    render(<VentesFactureesEcritures etats={etats()} annee="toutes" motifIncomplet={null} relecture={false} relire={async () => {}} lettrageDesFactures={new Map()} />)
    expect(screen.getByRole('button', { name: 'Écrire' }).hasAttribute('disabled')).toBe(false)
  })
})

// UN GESTE COUPÉ (relecture du 12/12/2026) : la fonction a pu écrire sans que sa réponse revienne, et la section gardait l'état d'avant
// — « à écrire » sur une source peut-être écrite. La section se relit après une coupure (les fonctions remplacent : un nouveau clic
// ne double rien), et la coupure se dit en français. Un refus rendu par la base ne relit rien : rien n'a changé.
describe('un geste coupé se relit', () => {
  afterEach(() => { faux.erreur = null; faux.rpcs = []; vi.restoreAllMocks() })

  it('une coupure : la section relue, la coupure dite en français ; un refus rendu : aucune relecture', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const relire = vi.fn(async () => {})
    faux.erreur = { message: 'TypeError: Failed to fetch' }
    render(<VentesFactureesEcritures etats={etats()} annee="toutes" motifIncomplet={null} relecture={false} relire={relire} lettrageDesFactures={new Map()} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Écrire' })) })
    expect(faux.rpcs).toEqual(['ecrire_vente_facturee'])
    expect(relire).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/La connexion à internet s’est coupée avant la réponse/)).toBeTruthy()
    expect(screen.queryByText(/Failed to fetch/)).toBeNull()

    faux.erreur = { message: 'La source n’est pas à écrire.', code: 'P0001' }
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Écrire' })) })
    expect(relire).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/La source n’est pas à écrire\./)).toBeTruthy()
  })
})

// DEMO2-Q7 (A) : l'exercice choisi, et ses sources validées repliées. En trésorerie, l'exercice 2025 validé : F2025-0001
// encaissée en 2025 (validée), F2025-0002 encaissée en 2026 (son écriture est de 2026 : à écrire), F2026-0001 encaissée en
// 2026 (à écrire). Rien ne se lit ni ne s'écrit ici : un affichage.
describe('la section des ventes facturées suit l’exercice choisi (DEMO2-Q7)', () => {
  const facture = (id: string, numero: string, date: string) => ({
    id, dossier_id: 'd1', statut: 'validee' as const, type: 'facture' as const, numero, date_emission: date, tiers_nom: 'Client fictif',
    tiers_siret: null, facture_origine_id: null, source_de_la_vente: true, nature_operation: 'services' as const, option_debits: false,
    date_prestation: null, montant_ttc: 120,
  })
  const encaissement = (id: string, factureId: string, date: string) => ({
    id, dossier_id: 'd1', facture_id: factureId, date_encaissement: date, montant: 120, moyen: 'compensation' as const,
    ligne_bancaire_id: null, annule_id: null, cree_le: `${date}T10:00:00Z`, retire_le: null, compte_contrepartie: '467100', cree_par: null,
  })
  // `ecritesAuBrouillon` : les sources dont l'écriture composée est posée au brouillon, donc « à jour » (DEMO3-Q1 (A)).
  function lus(ecritesAuBrouillon: readonly string[] = []): Extract<EtatsDesVentes, { etat: 'lus' }> {
    const factures = [facture('f1', 'F2025-0001', '2025-03-10'), facture('f2', 'F2025-0002', '2025-12-15'), facture('f3', 'F2026-0001', '2026-02-01')]
    const encaissements = [encaissement('e1', 'f1', '2025-03-20'), encaissement('e2', 'f2', '2026-01-10'), encaissement('e3', 'f3', '2026-02-05')]
    const entrees = (brouillon: LigneDuBrouillonLue[]) => etatsDesVentesFacturees({
      sources: { piecesCitees: AUCUNE_PIECE_CITEE, dossierId: 'd1', factures,
        lignes: factures.map((f) => ({ facture_id: f.id, ordre: 1, designation: 'Prestation fictive', quantite: 1, prix_unitaire_ht: 100, taux_tva: 20 })),
        encaissements, parts: encaissements.map((e) => ({ encaissement_id: e.id, dossier_id: 'd1', taux: 20, montant: 120 })),
        mouvements: [], exemplaires: [], reprises: [],
      },
      brouillon, mode: 'tresorerie', plan: PLAN_PAR_DEFAUT, banques: { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null },
      anneesValidees: [2025], ventesParLesFactures: true,
    })
    const avant = entrees([])
    if (avant.etat !== 'lus') throw new Error(avant.motif)
    let n = 0
    const brouillon: LigneDuBrouillonLue[] = avant.sources.filter((s) => ecritesAuBrouillon.includes(s.cle)).flatMap((s) => s.aEcrire)
      .flatMap((e) => lignesAuBrouillon('d1', e).map((l) => ({
        ...l, id: `b${++n}`, immobilisation_id: null, vehicule_id: null, declaration_tva_id: null, cotisation_id: null,
      })))
    const r = entrees(brouillon)
    if (r.etat !== 'lus') throw new Error(r.motif)
    return r
  }
  const lignes = () => screen.queryAllByRole('row').slice(1).map((tr) => (tr.textContent ?? '').match(/F20\d\d-\d{4}/)?.[0])
  const section = (annee: number | 'toutes') => (
    <VentesFactureesEcritures etats={lus()} annee={annee} motifIncomplet={null} relecture={false} relire={async () => {}} lettrageDesFactures={new Map()} />
  )

  it('les états : chaque source rangée par l’exercice de son ÉCRITURE', () => {
    expect(lus().sources.map((s) => [s.cle, s.etat, s.annees])).toEqual([
      ['encaissement|e1', 'validee', [2025]], ['encaissement|e2', 'a_ecrire', [2026]], ['encaissement|e3', 'a_ecrire', [2026]],
    ])
  })

  it('2026 : ses sources seules, la validée de 2025 comptée sans être montrée ; les compteurs inchangés', () => {
    render(section(2026))
    expect(lignes()).toEqual(['F2025-0002', 'F2026-0001'])
    screen.getByText(/1 source d’autres exercices, à jour ou validée, n’est pas montrée ici : son exercice, ou « Toutes », la montre\./)
    expect(screen.queryByRole('button', { name: /source validée/ })).toBeNull()
    screen.getByText('2 à écrire')
  })

  it('2025 : la validée repliée sous son bouton, ce qui reste à écrire de 2026 toujours montré ; déplier, replier', () => {
    const vue = render(section(2025))
    expect(lignes()).toEqual(['F2025-0002', 'F2026-0001'])
    screen.getByText('1 source validée de 2025, repliée : rien ne s’y écrit plus.')
    fireEvent.click(screen.getByRole('button', { name: 'Montrer la source validée' }))
    expect(lignes()).toEqual(['F2025-0001', 'F2025-0002', 'F2026-0001'])
    expect(screen.getByRole('button', { name: 'Replier la source validée' }).getAttribute('aria-expanded')).toBe('true')
    // Un autre exercice choisi, puis 2025 de nouveau : repliée.
    vue.rerender(section(2026))
    vue.rerender(section(2025))
    expect(lignes()).toEqual(['F2025-0002', 'F2026-0001'])
    fireEvent.click(screen.getByRole('button', { name: 'Montrer la source validée' }))
    fireEvent.click(screen.getByRole('button', { name: 'Replier la source validée' }))
    expect(lignes()).toEqual(['F2025-0002', 'F2026-0001'])
  })

  it('« Toutes » : aucun exercice filtré, la validée repliée de même', () => {
    render(section('toutes'))
    expect(lignes()).toEqual(['F2025-0002', 'F2026-0001'])
    screen.getByText('1 source validée du dossier, repliée : rien ne s’y écrit plus.')
  })

  // DEMO3-Q1 (A) : F2026-0001 écrite au brouillon, « à jour » ; F2025-0002 encore à écrire.
  const sectionAJour = (annee: number | 'toutes') => (
    <VentesFactureesEcritures etats={lus(['encaissement|e3'])} annee={annee} motifIncomplet={null} relecture={false} relire={async () => {}} lettrageDesFactures={new Map()} />
  )

  it('les états : F2026-0001 à jour, son écriture posée', () => {
    expect(lus(['encaissement|e3']).sources.map((s) => [s.cle, s.etat])).toEqual([
      ['encaissement|e1', 'validee'], ['encaissement|e2', 'a_ecrire'], ['encaissement|e3', 'a_jour'],
    ])
  })

  it('2026 : la source à jour repliée sous SON bouton, ce qui reste à écrire montré ; déplier, replier, le repli revient', () => {
    const vue = render(sectionAJour(2026))
    expect(lignes()).toEqual(['F2025-0002'])
    screen.getByText(/^1 source à jour de 2026, repliée : son écriture est passée\. 1 source d’autres exercices/)
    expect(screen.queryByRole('button', { name: /source validée/ })).toBeNull()
    const montrer = screen.getByRole('button', { name: 'Montrer la source à jour' })
    expect(montrer.getAttribute('aria-expanded')).toBe('false')
    // Le compteur de tête ne compte pas les à jour, et celui des à écrire ne bouge pas.
    screen.getByText('1 à écrire')
    fireEvent.click(montrer)
    expect(lignes()).toEqual(['F2025-0002', 'F2026-0001'])
    expect(screen.getByRole('button', { name: 'Replier la source à jour' }).getAttribute('aria-expanded')).toBe('true')
    screen.getByText(/^1 source à jour de 2026, montrée ci-dessous\./)
    // Un autre exercice choisi, puis 2026 de nouveau : repliée.
    vue.rerender(sectionAJour(2025))
    vue.rerender(sectionAJour(2026))
    expect(lignes()).toEqual(['F2025-0002'])
    fireEvent.click(screen.getByRole('button', { name: 'Montrer la source à jour' }))
    fireEvent.click(screen.getByRole('button', { name: 'Replier la source à jour' }))
    expect(lignes()).toEqual(['F2025-0002'])
  })

  it('« Toutes » : deux replis, deux boutons indépendants', () => {
    render(sectionAJour('toutes'))
    expect(lignes()).toEqual(['F2025-0002'])
    screen.getByText('1 source à jour du dossier, repliée : son écriture est passée. 1 source validée du dossier, repliée : rien ne s’y écrit plus.')
    fireEvent.click(screen.getByRole('button', { name: 'Montrer la source validée' }))
    expect(lignes()).toEqual(['F2025-0001', 'F2025-0002'])
    expect(screen.getByRole('button', { name: 'Montrer la source à jour' }).getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: 'Montrer la source à jour' }))
    expect(lignes()).toEqual(['F2025-0001', 'F2025-0002', 'F2026-0001'])
  })
})
