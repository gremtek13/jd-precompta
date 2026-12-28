import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../../test/ecrans'
import type { ReleveQuiNeTientPlus } from '../../lib/relevesQuiNeTiennentPlus'
import type { ControleReleveBancaire, LigneBancaire } from '../../lib/types'
import { RemedeDuReleve } from './RemedeDuReleve'

// REL-BQ1-Q10 (A) et REMEDE-Q2 (A), tranchées le 20/12/2026 (lib/remedeDuReleve.ts) : le remède d'un relevé qui ne tient plus, dans la carte de l'onglet
// Banque. Ce que l'écran garde et qu'aucun calcul pur ne voit : rien avant que les citations reviennent, aucun geste sur une lecture
// partielle, la confirmation qui nomme, le verrou (deux clics dans le même `act`), la relecture des citations juste avant, la ligne
// retirée lue, la relecture du relevé après. Données FICTIVES.
const faux = vi.hoisted(() => ({
  citations: {} as Record<string, { ligne_bancaire_id: string; retire_le?: string | null }[]>,
  tronquees: new Set<string>(),
  // Les lectures retenues jusqu'à `relacher` : la carte avant que les citations reviennent.
  retenir: false,
  enAttente: [] as (() => void)[],
  suppressions: [] as [string, string, unknown][][],
  retire: true,
  lectures: 0,
}))
vi.mock('../../lib/supabase', () => {
  function chaine(table: string) {
    let operation = 'select'
    let colonnes: string[] = []
    const filtres: [string, string, unknown][] = []
    const lire = () => {
      faux.lectures += 1
      const ids = (filtres.find(([op, col]) => op === 'in' && col === 'ligne_bancaire_id')?.[2] ?? []) as string[]
      // Les seules colonnes demandées, comme PostgREST : une date de retrait non lue n'arrive pas à l'écran (REMEDE-PROP-Q1).
      const lignes = (faux.citations[table] ?? []).filter((l) => ids.includes(l.ligne_bancaire_id))
        .map((l) => Object.fromEntries(colonnes.map((k) => [k, (l as Record<string, unknown>)[k] ?? null])))
      return { data: lignes, error: null, count: faux.tronquees.has(table) ? lignes.length + 1 : lignes.length }
    }
    const c = {
      select: (liste?: string) => { colonnes = (liste ?? '').split(',').map((k) => k.trim()).filter(Boolean); return c },
      delete: () => { operation = 'delete'; return c },
      eq: (col: string, v: unknown) => { filtres.push(['eq', col, v]); return c },
      in: (col: string, v: unknown) => { filtres.push(['in', col, v]); return c },
      is: (col: string, v: unknown) => { filtres.push(['is', col, v]); return c },
      order: () => c,
      range: () => c,
      maybeSingle: () => {
        if (operation !== 'delete') throw new Error('lecture d’une seule ligne inattendue')
        faux.suppressions.push(filtres)
        return Promise.resolve({ data: faux.retire ? { id: filtres.find(([, col]) => col === 'id')?.[2] } : null, error: null })
      },
      then: (resoudre: (v: unknown) => unknown, rejeter: (e: unknown) => unknown) => {
        if (!faux.retenir) return Promise.resolve(lire()).then(resoudre, rejeter)
        return new Promise((r) => { faux.enAttente.push(() => r(lire())) }).then(resoudre, rejeter)
      },
    }
    return c
  }
  return { supabase: { from: (table: string) => chaine(table) } }
})

// VALID-RELEVE-Q2 (A), `RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU` levé le 25/12/2026 : ses deux états par l'accesseur.
const drapeauDuReleve = vi.hoisted(() => ({ leve: null as boolean | null }))
vi.mock('../../lib/relevesQuiNeTiennentPlus', async (original) => {
  const vrai = await original<typeof import('../../lib/relevesQuiNeTiennentPlus')>()
  return { ...vrai, get RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU() { return drapeauDuReleve.leve ?? vrai.RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU } }
})

// REMEDE-PROP-Q1 (A), tranchée le 27/12/2026, `REMEDE_SANS_LES_PROPOSITIONS_ECARTEES_PREVU` LEVÉ : ses deux états par l'accesseur.
const drapeauDesEcartees = vi.hoisted(() => ({ leve: null as boolean | null }))
vi.mock('../../lib/remedeDuReleve', async (original) => {
  const vrai = await original<typeof import('../../lib/remedeDuReleve')>()
  return { ...vrai, get REMEDE_SANS_LES_PROPOSITIONS_ECARTEES_PREVU() {
    return drapeauDesEcartees.leve ?? vrai.REMEDE_SANS_LES_PROPOSITIONS_ECARTEES_PREVU } }
})

const ligne = (id: string, valeurs: Partial<LigneBancaire> = {}): LigneBancaire => ({
  id, dossier_id: 'dossier-1', compte_bancaire_id: 'cb-1', date: '2026-06-10', libelle: 'PRLV SEPA EDF', montant: -42.5,
  statut: 'non_rapprochee', piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, emprunt_id: null,
  emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null,
  declaration_tva_id: null, encaissements_de_factures: false, prelevement_personnel: false, source_fichier: 'releve-juin.csv',
  libelle_brut: null, id_externe: null, created_at: '2026-07-02T10:00:00Z', ...valeurs,
})
const CONTROLE: ControleReleveBancaire = {
  id: 'controle-juin', dossier_id: 'dossier-1', compte_bancaire_id: 'cb-1', source_fichier: 'releve-juin.csv', solde_initial: 1000,
  solde_final: 957.5, somme_mouvements: -42.5, ecart: 0, coherent: true, periode_debut: '2026-06-01', periode_fin: '2026-06-30',
  created_at: '2026-07-02T10:00:00Z', convention_du_solde: 'matin',
}
const RELEVES: ReleveQuiNeTientPlus<ControleReleveBancaire>[] = [{ controle: CONTROLE, nomDuCompte: null, convention: 'matin', ecartCentimes: -4250 }]
const LIGNES = [
  ligne('edf-releve'),
  ligne('edf-ofx', { libelle: 'EDF', source_fichier: 'export.ofx', created_at: '2026-07-05T09:00:00Z' }),
  ligne('marche', { libelle: 'CB MARCHE', montant: -10, source_fichier: 'mai-juin.ofx', created_at: '2026-06-20T00:00:00Z' }),
]

function rendre(onRelire = vi.fn(async () => {})) {
  render(<RemedeDuReleve dossierId="dossier-1" releves={RELEVES} controles={[CONTROLE]} lignes={LIGNES} frontiere={null} enRelecture={false} onRelire={onRelire} />)
  return onRelire
}

beforeEach(() => {
  faux.citations = {}
  faux.tronquees = new Set()
  faux.retenir = false
  faux.enAttente = []
  faux.suppressions = []
  faux.retire = true
  faux.lectures = 0
})
afterEach(() => { vi.restoreAllMocks(); drapeauDuReleve.leve = null; drapeauDesEcartees.leve = null })

describe('RemedeDuReleve — les mouvements que l’import du relevé n’a pas écrits', () => {
  it('rien n’est offert avant que les citations reviennent', async () => {
    faux.retenir = true
    rendre()
    expect(screen.getByText('Lecture de ce qui cite ces mouvements…')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Retirer ce mouvement' })).toBeNull()
    faux.retenir = false
    await act(async () => { for (const r of faux.enAttente.splice(0)) r() })
    expect(await screen.findByRole('button', { name: 'Retirer ce mouvement' })).toBeTruthy()
  })

  it('le jumeau importé après se retire ; le mouvement sans preuve se montre, sa raison dite, sans geste', async () => {
    rendre()
    const liste = await screen.findByRole('list', { name: 'Mouvements en trop du relevé « releve-juin.csv »' })
    // Rangés par jour, puis par instant d'import : le marché (importé le 20/06) avant EDF (le 05/07).
    const [marche, edf] = within(liste).getAllByRole('listitem')
    expect(edf.textContent?.replace(/[\u00a0\u202f]/g, ' ')).toMatch(/^10\/06\/2026 — EDF — -42,50 € : importé par « export\.ofx », après le relevé/)
    expect(within(edf).getByRole('button', { name: 'Retirer ce mouvement' })).toBeTruthy()
    expect(marche.textContent).toMatch(/Rien ne montre que ce mouvement soit en trop/)
    expect(within(marche).queryByRole('button')).toBeNull()
  })

  it('une citation lue en partie retient tout retrait', async () => {
    faux.tronquees.add('precisions_mouvements')
    rendre()
    expect(await screen.findAllByText(/Ce qui cite ce mouvement n’a pas pu être lu en entier/)).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Retirer ce mouvement' })).toBeNull()
  })

  // REMEDE-Q2 (A), tranchée le 20/12/2026 : un mouvement désigné (importé après le relevé) dont le retrait éloignerait l'écart de zéro
  // se montre, sa raison dite, sans geste ; le jumeau qui fait tenir le relevé garde le sien.
  it('un mouvement dont le retrait n’approcherait pas l’écart de zéro se montre sans geste, la raison dite', async () => {
    const credit = ligne('credit', { libelle: 'VIR FICTIF', montant: 20, source_fichier: 'export.ofx', created_at: '2026-07-05T09:00:01Z' })
    render(<RemedeDuReleve dossierId="dossier-1" releves={RELEVES} controles={[CONTROLE]} lignes={[...LIGNES, credit]} frontiere={null} enRelecture={false} onRelire={vi.fn()} />)
    const liste = await screen.findByRole('list', { name: 'Mouvements en trop du relevé « releve-juin.csv »' })
    const items = within(liste).getAllByRole('listitem')
    const duCredit = items.find((li) => li.textContent?.includes('VIR FICTIF')) as HTMLElement
    expect(duCredit.textContent?.replace(/[\u00a0\u202f]/g, ' ')).toMatch(/Le retirer ne rapprocherait pas de zéro l’écart du relevé \(-42,50 € ; sans lui, -62,50 €\)/)
    expect(within(duCredit).queryByRole('button')).toBeNull()
    const deLEdf = items.find((li) => li.textContent?.startsWith('10/06/2026 — EDF')) as HTMLElement
    expect(within(deLEdf).getByRole('button', { name: 'Retirer ce mouvement' })).toBeTruthy()
  })

  // La garde de la préparée 62 juge les parts d'une ventilation et d'un règlement groupé par leur table : l'écran les lit aussi.
  it('une part de ventilation ou de règlement groupé qui cite le mouvement retient son retrait, dit avant le clic', async () => {
    faux.citations = { ventilations_bancaires: [{ ligne_bancaire_id: 'edf-ofx' }] }
    rendre()
    expect(await screen.findByText(/Ce mouvement est ventilé : annulez d’abord sa ventilation\./)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Retirer ce mouvement' })).toBeNull()
  })

  it('une précision qui cite le mouvement retient son retrait, dit avant le clic', async () => {
    faux.citations = { precisions_mouvements: [{ ligne_bancaire_id: 'edf-ofx' }] }
    rendre()
    expect(await screen.findByText(/Un échange de précisions concerne ce mouvement : le retirer l’effacerait\./)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Retirer ce mouvement' })).toBeNull()
  })
})

describe('RemedeDuReleve — « Retirer ce mouvement »', () => {
  it('confirme en nommant le mouvement, ne retire qu’une fois sous deux clics, lit la ligne retirée, puis relit le relevé', async () => {
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const onRelire = rendre()
    const bouton = await screen.findByRole('button', { name: 'Retirer ce mouvement' })
    await act(async () => { fireEvent.click(bouton); fireEvent.click(bouton) })
    await waitFor(() => expect(onRelire).toHaveBeenCalledTimes(1))
    expect(confirmation).toHaveBeenCalledTimes(1)
    expect(String(confirmation.mock.calls[0][0]).replace(/[\u00a0\u202f]/g, ' '))
      .toMatch(/^Retirer ce mouvement du relevé \?\n\n10\/06\/2026 — EDF — -42,50 €\nImporté par « export\.ofx » le 05\/07\/2026\./)
    expect(faux.suppressions).toHaveLength(1)
    // Retiré seulement s'il est resté tel que lu : à traiter, sans aucun lien, hors de la connexion bancaire.
    expect(faux.suppressions[0]).toEqual(expect.arrayContaining([
      ['eq', 'id', 'edf-ofx'], ['eq', 'dossier_id', 'dossier-1'], ['eq', 'statut', 'non_rapprochee'], ['is', 'piece_id', null],
      ['is', 'categorie_id', null], ['is', 'cotisation_id', null], ['is', 'compte_bilan', null], ['is', 'id_externe', null],
      ['eq', 'ventilee', false], ['eq', 'encaissements_de_factures', false], ['eq', 'prelevement_personnel', false],
    ]))
    expect(screen.getByRole('status').textContent?.replace(/[\u00a0\u202f]/g, ' ')).toBe('Mouvement retiré : 10/06/2026 — EDF — -42,50 €.')
  })

  it('une confirmation refusée ne retire rien', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    const onRelire = rendre()
    const bouton = await screen.findByRole('button', { name: 'Retirer ce mouvement' })
    await act(async () => { fireEvent.click(bouton) })
    expect(faux.suppressions).toHaveLength(0)
    expect(onRelire).not.toHaveBeenCalled()
  })

  it('une précision posée depuis la lecture, relue juste avant, retient le retrait', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const onRelire = rendre()
    const bouton = await screen.findByRole('button', { name: 'Retirer ce mouvement' })
    faux.citations = { precisions_mouvements: [{ ligne_bancaire_id: 'edf-ofx' }] }
    await act(async () => { fireEvent.click(bouton) })
    await waitFor(() => expect(onRelire).toHaveBeenCalledTimes(1))
    expect(faux.suppressions).toHaveLength(0)
    expect(screen.getByRole('status').textContent).toBe('Le mouvement n’est pas retiré : Un échange de précisions concerne ce mouvement : '
      + 'le retirer l’effacerait.')
  })

  it('aucune ligne rendue : rien n’a été retiré, et l’écran le dit, puis relit', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.retire = false
    const onRelire = rendre()
    const bouton = await screen.findByRole('button', { name: 'Retirer ce mouvement' })
    await act(async () => { fireEvent.click(bouton) })
    await waitFor(() => expect(onRelire).toHaveBeenCalledTimes(1))
    expect(screen.getByRole('status').textContent).toMatch(/^Le mouvement n’a pas été retiré : la ligne était déjà retirée, ou la base a refusé de la retirer/)
  })

  it('aucun mouvement d’un autre fichier : la phrase le dit, sans liste ni geste, et rien n’est lu', async () => {
    render(<RemedeDuReleve dossierId="dossier-1" releves={RELEVES} controles={[CONTROLE]} lignes={[LIGNES[0]]} frontiere={null} enRelecture={false} onRelire={vi.fn()} />)
    expect(await screen.findByText(/^« releve-juin\.csv » : aucun mouvement de sa période ne vient d’un autre fichier\./)).toBeTruthy()
    expect(screen.queryByRole('list')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
    expect(faux.lectures).toBe(0)
  })
})

describe('RemedeDuReleve — ce que chaque relevé retient (VALID-RELEVE-Q2 (A))', () => {
  const RETIENT = 'Tant qu’il ne tient pas de nouveau, ce relevé retient la validation de l’exercice qu’il couvre.'
  const NE_RETIENT_PAS = 'Aucun mouvement ne s’en retire d’ici : ce relevé ne retient pas la validation, il reste une attention.'
  const texte = () => document.body.textContent?.replace(/[\u00a0\u202f]/g, ' ') ?? ''

  it('baissé : rien de plus, la carte d’hier', async () => {
    drapeauDuReleve.leve = false
    rendre()
    await screen.findByRole('button', { name: 'Retirer ce mouvement' })
    expect(texte()).not.toContain(RETIENT)
    expect(texte()).not.toContain(NE_RETIENT_PAS)
  })

  it('levé : un relevé qui offre un retrait le dit retenu ; sans retrait offert, une attention', async () => {
    drapeauDuReleve.leve = true
    rendre()
    await screen.findByRole('button', { name: 'Retirer ce mouvement' })
    expect(texte()).toContain(RETIENT)
    drapeauDuReleve.leve = true
    render(<RemedeDuReleve dossierId="dossier-1" releves={RELEVES} controles={[CONTROLE]} lignes={[LIGNES[0]]} frontiere={null} enRelecture={false} onRelire={vi.fn()} />)
    expect(await screen.findByText(NE_RETIENT_PAS)).toBeTruthy()
  })
})

describe('RemedeDuReleve — une pièce proposée par le client puis écartée (REMEDE-PROP-Q1)', () => {
  const ECARTEE = { ligne_bancaire_id: 'edf-ofx', retire_le: '2026-07-10T08:00:00Z' }
  const QUI_ATTEND = { ligne_bancaire_id: 'edf-ofx', retire_le: null }
  const ATTENDS = /Le client a proposé une pièce pour ce mouvement : écartez d’abord la proposition\./

  it('DÉFAUT REMEDE-PROP-Q1 (baissé, l’état d’hier) : une proposition déjà écartée retient encore le retrait, sous « écartez d’abord »', async () => {
    drapeauDesEcartees.leve = false
    faux.citations = { justificatifs_proposes: [ECARTEE] }
    rendre()
    expect(await screen.findByText(ATTENDS)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Retirer ce mouvement' })).toBeNull()
  })

  it('le drapeau est levé : REMEDE-PROP-Q1 (A), tranchée par le cabinet le 27/12/2026', async () => {
    const vrai = await vi.importActual<typeof import('../../lib/remedeDuReleve')>('../../lib/remedeDuReleve')
    expect(vrai.REMEDE_SANS_LES_PROPOSITIONS_ECARTEES_PREVU).toBe(true)
  })

  it('levé : une proposition qui attend retient toujours le retrait', async () => {
    drapeauDesEcartees.leve = true
    faux.citations = { justificatifs_proposes: [QUI_ATTEND, ECARTEE] }
    rendre()
    expect(await screen.findByText(ATTENDS)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Retirer ce mouvement' })).toBeNull()
  })

  it('levé : une proposition écartée ne retient plus rien, et la confirmation dit qu’elle partira avec le mouvement', async () => {
    drapeauDesEcartees.leve = true
    faux.citations = { justificatifs_proposes: [ECARTEE, { ...ECARTEE, retire_le: '2026-07-11T08:00:00Z' }] }
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const onRelire = rendre()
    const bouton = await screen.findByRole('button', { name: 'Retirer ce mouvement' })
    await act(async () => { fireEvent.click(bouton) })
    await waitFor(() => expect(onRelire).toHaveBeenCalledTimes(1))
    expect(String(confirmation.mock.calls[0][0])).toContain(
      'Le client avait fait 2 propositions de pièce pour ce mouvement, écartées depuis : elles partiront avec lui.\n'
      // REMEDEPROP-Q2 (A) : leurs traces quittent le journal de l'espace client, dit dans la même confirmation.
      + 'Les traces de ces propositions quitteront aussi le journal de l’espace client : « Mon analyse » du client et la carte '
      + '« Espace client : ce qui a bougé » ne diront plus le justificatif proposé ni la proposition retirée.\n')
    expect(faux.suppressions).toHaveLength(1)
  })

  // Relecture adverse du 25/12/2026 : levé, la lecture des propositions demande une colonne de plus ; lue en partie, elle tombe
  // toujours du côté fermé — aucune proposition, écartée ou non, ne s'affirme d'une liste incomplète.
  it('levé : des propositions lues en partie retiennent tout retrait, écartées comprises', async () => {
    drapeauDesEcartees.leve = true
    // Une proposition annoncée par le compte, aucune rendue (le faux client ne pagine pas : une ligne rendue se relirait).
    faux.tronquees.add('justificatifs_proposes')
    rendre()
    expect(await screen.findAllByText(/Ce qui cite ce mouvement n’a pas pu être lu en entier/)).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Retirer ce mouvement' })).toBeNull()
  })

  // Une pièce proposée, écartée, puis proposée de nouveau : la nouvelle proposition attend, et retient le retrait.
  it('levé : une proposition écartée puis faite de nouveau retient le retrait', async () => {
    drapeauDesEcartees.leve = true
    faux.citations = { justificatifs_proposes: [ECARTEE, { ...QUI_ATTEND }] }
    rendre()
    expect(await screen.findByText(ATTENDS)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Retirer ce mouvement' })).toBeNull()
  })

  it('levé : sans proposition écartée, la confirmation est celle d’hier', async () => {
    drapeauDesEcartees.leve = true
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(false)
    rendre()
    const bouton = await screen.findByRole('button', { name: 'Retirer ce mouvement' })
    await act(async () => { fireEvent.click(bouton) })
    expect(String(confirmation.mock.calls[0][0])).not.toContain('Le client avait fait')
  })

  it('levé : une proposition écartée depuis la confirmation, relue juste avant, retient le retrait', async () => {
    drapeauDesEcartees.leve = true
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const onRelire = rendre()
    const bouton = await screen.findByRole('button', { name: 'Retirer ce mouvement' })
    faux.citations = { justificatifs_proposes: [ECARTEE] }
    await act(async () => { fireEvent.click(bouton) })
    await waitFor(() => expect(onRelire).toHaveBeenCalledTimes(1))
    expect(faux.suppressions).toHaveLength(0)
    expect(screen.getByRole('status').textContent).toBe('Le mouvement n’est pas retiré : Les pièces proposées par le client pour ce '
      + 'mouvement ont changé depuis la confirmation : relisez la ligne avant de le retirer.')
  })
})
