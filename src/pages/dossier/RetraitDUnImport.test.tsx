import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../../test/ecrans'
import type { LectureDesComptes } from '../../lib/importParCompte'
import { phraseDesPropositionsEcarteesDeLImport } from '../../lib/remedeDuReleve'
import type { ControleReleveBancaire, LigneBancaire } from '../../lib/types'
import { RetraitDUnImport } from './RetraitDUnImport'

// IMPORT-COMPTE-Q1 et Q2 (A), préparée le 25/12/2026, étendue le 28/12/2026 à l'import sans contrôle, désigné par son lot
// (RETRAITIMPORT-Q6 (A) ; lib/retraitDUnImport.ts, la préparée n° 128) : la carte « Relevés importés » de
// l'onglet Banque, que l'onglet ne monte que drapeau levé (BanqueTab.test.tsx joue les deux états). Ce que l'écran garde et qu'aucun
// calcul pur ne voit : aucun geste sur une lecture partielle, le refus dit avant le clic, ce qui cite les mouvements lu au clic pour
// eux seuls, la confirmation qui nomme, le verrou (deux clics dans le même `act`), ce que la fonction reçoit, ses refus et la
// coupure dits, la relecture après. Données FICTIVES.
const faux = vi.hoisted(() => ({
  citations: {} as Record<string, { ligne_bancaire_id: string; retire_le?: string | null }[]>,
  tronquees: new Set<string>(),
  lus: [] as string[][],
  rpcs: [] as { nom: string; args: Record<string, unknown> }[],
  reponse: { data: { retrait: 'trace-1', mouvements: 2 }, error: null } as { data: unknown; error: unknown },
}))
vi.mock('../../lib/supabase', () => {
  function chaine(table: string) {
    const filtres: [string, unknown][] = []
    const c = {
      select: () => c,
      eq: (col: string, v: unknown) => { filtres.push([col, v]); return c },
      in: (col: string, v: unknown) => { filtres.push([col, v]); return c },
      is: (col: string, v: unknown) => { filtres.push([col, v]); return c },
      order: () => c,
      range: () => c,
      then: (resoudre: (v: unknown) => unknown, rejeter: (e: unknown) => unknown) => {
        const ids = (filtres.find(([col]) => col === 'ligne_bancaire_id')?.[1] ?? []) as string[]
        faux.lus.push([table, ...ids])
        // `.is('retire_le', null)` : les seules propositions qui attendent.
        const quiAttendent = filtres.some(([col, v]) => col === 'retire_le' && v === null)
        const lignes = (faux.citations[table] ?? []).filter((l) => ids.includes(l.ligne_bancaire_id) && (!quiAttendent || (l.retire_le ?? null) === null))
        return Promise.resolve({ data: lignes, error: null, count: faux.tronquees.has(table) ? lignes.length + 1 : lignes.length }).then(resoudre, rejeter)
      },
    }
    return c
  }
  return {
    supabase: {
      from: (table: string) => chaine(table),
      rpc: (nom: string, args: Record<string, unknown>) => { faux.rpcs.push({ nom, args }); return Promise.resolve(faux.reponse) },
    },
  }
})

const ligne = (id: string, valeurs: Partial<LigneBancaire> = {}): LigneBancaire => ({
  id, dossier_id: 'dossier-1', compte_bancaire_id: 'cb-s', date: '2025-03-05', libelle: 'PRLV SEPA FICTIF', montant: -100,
  statut: 'non_rapprochee', piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, emprunt_id: null,
  emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null,
  declaration_tva_id: null, encaissements_de_factures: false, prelevement_personnel: false, source_fichier: 'x.csv',
  libelle_brut: null, id_externe: null, created_at: '2026-04-01T10:00:00Z', ...valeurs,
})
const X: ControleReleveBancaire = {
  id: 'k-x', dossier_id: 'dossier-1', compte_bancaire_id: 'cb-s', source_fichier: 'x.csv', solde_initial: 1000, solde_final: 860,
  somme_mouvements: -140, ecart: 0, coherent: true, periode_debut: '2025-03-01', periode_fin: '2025-03-31',
  created_at: '2026-04-01T10:00:00Z', convention_du_solde: 'matin',
}
const R: ControleReleveBancaire = { ...X, id: 'k-r', compte_bancaire_id: 'cb-p', source_fichier: 'r.csv', solde_final: 900, somme_mouvements: -100 }
const LIGNES = [ligne('a1'), ligne('a2', { date: '2025-03-10', montant: -40 }), ligne('r1', { compte_bancaire_id: 'cb-p', source_fichier: 'r.csv', statut: 'rapprochee' })]
const COMPTES: LectureDesComptes = {
  etat: 'lus',
  comptes: [
    { id: 'cb-p', libelle: 'Compte courant', principal: true, fin_d_identifiant: null, compte: null, compte_propre_depuis: null, ouvert_le: null, clos_le: null },
    { id: 'cb-s', libelle: 'Compte épargne', principal: false, fin_d_identifiant: null, compte: '512200', compte_propre_depuis: '2025-01-01', ouvert_le: '2025-01-01', clos_le: null },
  ],
}
const texte = (e: Element | null) => (e?.textContent ?? '').replace(/[\u00a0\u202f]/g, ' ')

function rendre(o: { controles?: ControleReleveBancaire[] | null; lignes?: LigneBancaire[]; incompletes?: string | null; comptes?: LectureDesComptes; enRelecture?: boolean } = {}) {
  const onRelire = vi.fn(async () => {})
  render(<RetraitDUnImport dossierId="dossier-1" controles={o.controles === undefined ? [X, R] : o.controles} lignes={o.lignes ?? LIGNES}
    lignesIncompletes={o.incompletes ?? null} frontiere={null} lectureDesComptes={o.comptes ?? COMPTES} enRelecture={o.enRelecture ?? false}
    onRelire={onRelire} />)
  return onRelire
}
const ligneDe = (nom: string) => within(screen.getByRole('list', { name: 'Relevés importés' })).getAllByRole('listitem')
  .find((li) => texte(li).startsWith(`« ${nom} »`))!

beforeEach(() => {
  faux.citations = {}
  faux.tronquees = new Set()
  faux.lus = []
  faux.rpcs = []
  faux.reponse = { data: { retrait: 'trace-1', mouvements: 2 }, error: null }
})
afterEach(() => { vi.restoreAllMocks() })

describe('RetraitDUnImport — « Relevés importés » et « Retirer cet import »', () => {
  it('chaque relevé contrôlé, son compte et ses mouvements ; le retrait offert au relevé libre, le refus dit sur l’autre', () => {
    rendre()
    expect(texte(ligneDe('x.csv'))).toMatch(/^« x\.csv », compte « Compte épargne », du 01\/03\/2025 au 31\/03\/2025 — 2 mouvements, -140,00 € en tout/)
    expect(within(ligneDe('x.csv')).getByRole('button', { name: 'Retirer cet import' })).toBeTruthy()
    expect(within(ligneDe('r.csv')).queryByRole('button')).toBeNull()
    expect(texte(ligneDe('r.csv'))).toContain('Le relevé « r.csv » ne se retire pas : son mouvement du 05/03/2025 (-100,00 €) est déjà rapproché ou classé.')
  })

  it('aucun geste sur une lecture partielle, et la carte le dit ; aucune carte sans import', () => {
    rendre({ controles: null })
    expect(screen.getByText(/^Les relevés importés n’ont pas été lus en entier : aucun retrait ne s’offre/)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
    // La première lecture de l'onglet pas encore revenue (les contrôles nuls, l'onglet en lecture) : « Lecture… », jamais l'échec.
    document.body.innerHTML = ''
    rendre({ controles: null, enRelecture: true })
    expect(screen.getByText('Lecture des relevés importés…')).toBeTruthy()
    expect(screen.queryByText(/pas été lus en entier/)).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
    document.body.innerHTML = ''
    rendre({ incompletes: 'coupée à la page 2' })
    expect(screen.getByText(/^Le relevé n’a pas été lu en entier \(coupée à la page 2\)/)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
    document.body.innerHTML = ''
    rendre({ comptes: { etat: 'illisible', motif: 'refusée' } })
    expect(screen.queryByRole('button')).toBeNull()
    document.body.innerHTML = ''
    rendre({ controles: [], lignes: [] })
    expect(screen.queryByText(/Relevés importés/)).toBeNull()
    // Aucun contrôle, mais le relevé lu en partie : le vide ne s'affirme pas, la carte le dit.
    document.body.innerHTML = ''
    rendre({ controles: [], lignes: [], incompletes: 'coupée à la page 2' })
    expect(screen.getByText(/^Le relevé n’a pas été lu en entier \(coupée à la page 2\)/)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('IMPORT-COMPTE-Q2 (A) : un import sans contrôle se liste et se retire — ses jours, son compte, ce que la fonction reçoit', async () => {
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true)
    // « x.csv » importé sans ses soldes sous le compte épargne ; « r.csv » contrôlé sous le compte courant, son mouvement rapproché.
    const onRelire = rendre({ controles: [R] })
    expect(texte(screen.getByText(/^Relevés importés/))).toBe('Relevés importés (2)')
    expect(texte(ligneDe('x.csv'))).toMatch(/^« x\.csv », compte « Compte épargne », importé sans contrôle de solde le 01\/04\/2026 à 12:00, du 05\/03\/2025 au 10\/03\/2025 — 2 mouvements, -140,00 € en tout/)
    const bouton = within(ligneDe('x.csv')).getByRole('button', { name: 'Retirer cet import' })
    await act(async () => { fireEvent.click(bouton); fireEvent.click(bouton) })
    expect(new Set(faux.lus.map(([, ...ids]) => ids.join(',')))).toEqual(new Set(['a1,a2']))
    const question = String(confirmation.mock.calls[0][0]).replace(/[\u00a0\u202f]/g, ' ')
    expect(question).toContain('Cet import a été fait sans contrôle de solde, le 01/04/2026 à 12:00 : ses 2 mouvements, datés du 05/03/2025 au 10/03/2025, -140,00 € en tout seront retirés du dossier.')
    expect(faux.rpcs).toEqual([{ nom: 'retirer_import_de_releve', args: {
      p_dossier_id: 'dossier-1', p_compte_bancaire_id: 'cb-s', p_source_fichier: 'x.csv', p_controle_id: null, p_lot: '2026-04-01T10:00:00Z',
      p_periode_debut_lue: '2025-03-05', p_periode_fin_lue: '2025-03-10', p_mouvements_lus: 2,
    } }])
    expect(texte(screen.getByRole('status'))).toBe('Import retiré : « x.csv » et 2 mouvements ne sont plus sous le compte « Compte épargne ». '
      + 'Le fichier peut s’importer sous le bon compte.')
    expect(onRelire).toHaveBeenCalledTimes(1)
  })

  it('IMPORT-COMPTE-Q2 (A) : un dossier dont aucun relevé n’a de contrôle montre ses imports, et chacun se juge', () => {
    // Aucun contrôle : « x.csv » (compte épargne, libre) s'offre ; « r.csv » (compte courant, son mouvement rapproché) se refuse
    // avant le clic.
    rendre({ controles: [] })
    expect(texte(screen.getByText(/^Relevés importés/))).toBe('Relevés importés (2)')
    expect(within(ligneDe('x.csv')).getByRole('button', { name: 'Retirer cet import' })).toBeTruthy()
    expect(texte(ligneDe('r.csv'))).toMatch(/^« r\.csv », compte « Compte courant », importé sans contrôle de solde le 01\/04\/2026 à 12:00, le 05\/03\/2025 — 1 mouvement, -100,00 € en tout/)
    expect(within(ligneDe('r.csv')).queryByRole('button')).toBeNull()
    // Un mouvement sans nom de fichier n'est d'aucun import : rien à retirer, aucune carte.
    document.body.innerHTML = ''
    rendre({ controles: [], lignes: [ligne('n1', { source_fichier: null })] })
    expect(screen.queryByText(/Relevés importés/)).toBeNull()
  })

  it('RETRAITIMPORT-Q6 (A) : deux imports sans soldes d’un même nom, chacun sur sa ligne, chacun retiré seul — par son lot', async () => {
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true)
    // « x.csv » de mars (a1, a2) et « x.csv » d'avril (b6), importés sans leurs soldes sous le compte épargne, à deux instants.
    const avril = ligne('b6', { date: '2025-04-10', montant: -30, created_at: '2026-04-15T08:30:00.000001+00:00' })
    faux.reponse = { data: { retrait: 'trace-2', mouvements: 1 }, error: null }
    rendre({ controles: [R], lignes: [...LIGNES, avril] })
    expect(texte(screen.getByText(/^Relevés importés/))).toBe('Relevés importés (3)')
    const lignesDeX = within(screen.getByRole('list', { name: 'Relevés importés' })).getAllByRole('listitem').filter((li) => texte(li).startsWith('« x.csv »'))
    expect(lignesDeX.map(texte).map((t) => t.replace(/ Retirer cet import$/, ''))).toEqual([
      '« x.csv », compte « Compte épargne », importé sans contrôle de solde le 01/04/2026 à 12:00, du 05/03/2025 au 10/03/2025 — 2 mouvements, -140,00 € en tout',
      '« x.csv », compte « Compte épargne », importé sans contrôle de solde le 15/04/2026 à 10:30, le 10/04/2025 — 1 mouvement, -30,00 € en tout',
    ])
    await act(async () => { fireEvent.click(within(lignesDeX[1]).getByRole('button', { name: 'Retirer cet import' })) })
    // Ce qui cite le seul mouvement d'avril ; la confirmation ne dit pas que tous partent, mais que le nom reste pris.
    expect(new Set(faux.lus.map(([, ...ids]) => ids.join(',')))).toEqual(new Set(['b6']))
    const question = String(confirmation.mock.calls[0][0]).replace(/[\u00a0\u202f]/g, ' ')
    expect(question).not.toContain('tous partent')
    expect(question).toContain('D’autres imports de ce nom restent sous ce compte, chacun sur sa ligne de cette carte')
    expect(faux.rpcs).toEqual([{ nom: 'retirer_import_de_releve', args: {
      p_dossier_id: 'dossier-1', p_compte_bancaire_id: 'cb-s', p_source_fichier: 'x.csv', p_controle_id: null,
      p_lot: '2026-04-15T08:30:00.000001+00:00', p_periode_debut_lue: '2025-04-10', p_periode_fin_lue: '2025-04-10', p_mouvements_lus: 1,
    } }])
    expect(texte(screen.getByRole('status'))).toBe('Import retiré : « x.csv » et 1 mouvement ne sont plus sous le compte « Compte épargne ». '
      + 'D’autres imports de ce nom y restent : le fichier ne s’importera sous le bon compte qu’une fois retirés eux aussi.')
  })

  it('RETRAITIMPORT-Q6 (A) : le relevé de mars contrôlé, retenu par l’import d’avril du même nom, dit le remède ; l’import d’avril a sa ligne', () => {
    rendre({ controles: [X], lignes: [...LIGNES.slice(0, 2), ligne('b6', { date: '2025-04-10', montant: -30, created_at: '2026-04-15T08:30:00Z' })] })
    expect(texte(ligneDe('x.csv'))).toContain('Retirez d’abord l’import de ce mouvement, sa ligne dans cette carte, puis celui-ci.')
    const lignesDeX = within(screen.getByRole('list', { name: 'Relevés importés' })).getAllByRole('listitem').filter((li) => texte(li).startsWith('« x.csv »'))
    expect(lignesDeX).toHaveLength(2)
    expect(texte(lignesDeX[1])).toMatch(/importé sans contrôle de solde le 15\/04\/2026 à 10:30, le 10\/04\/2025 — 1 mouvement/)
    expect(within(lignesDeX[1]).getByRole('button', { name: 'Retirer cet import' })).toBeTruthy()
  })

  it('le clic lit ce qui cite ses seuls mouvements, confirme en nommant, appelle la fonction avec ce qu’il a lu, puis relit', async () => {
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const onRelire = rendre()
    const bouton = within(ligneDe('x.csv')).getByRole('button', { name: 'Retirer cet import' })
    // Deux clics dans le même `act` : un seul retrait.
    await act(async () => { fireEvent.click(bouton); fireEvent.click(bouton) })
    // Les sept tables, plus les propositions qui attendent.
    expect(faux.lus.length).toBe(8)
    expect(new Set(faux.lus.map(([, ...ids]) => ids.join(',')))).toEqual(new Set(['a1,a2']))
    expect(confirmation).toHaveBeenCalledTimes(1)
    const question = String(confirmation.mock.calls[0][0]).replace(/[\u00a0\u202f]/g, ' ')
    expect(question).toContain('Retirer l’import « x.csv » du compte « Compte épargne » ?')
    expect(question).toContain('(du 01/03/2025 au 31/03/2025, solde d’ouverture 1 000,00 €, de clôture 860,00 €) et ses 2 mouvements, '
      + 'datés du 05/03/2025 au 10/03/2025, -140,00 € en tout seront retirés du dossier.')
    expect(faux.rpcs).toEqual([{ nom: 'retirer_import_de_releve', args: {
      p_dossier_id: 'dossier-1', p_compte_bancaire_id: 'cb-s', p_source_fichier: 'x.csv', p_controle_id: 'k-x', p_lot: null, p_periode_debut_lue: '2025-03-01',
      p_periode_fin_lue: '2025-03-31', p_mouvements_lus: 2,
    } }])
    expect(texte(screen.getByRole('status'))).toBe('Import retiré : « x.csv » et 2 mouvements ne sont plus sous le compte « Compte épargne ». '
      + 'Le fichier peut s’importer sous le bon compte.')
    expect(onRelire).toHaveBeenCalledTimes(1)
  })

  it('ce qui cite un mouvement, lu au clic, retient le retrait aux mots de la base : ni confirmation ni appel', async () => {
    faux.citations = { ecritures_brouillon: [{ ligne_bancaire_id: 'a2' }] }
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true)
    rendre()
    await act(async () => { fireEvent.click(within(ligneDe('x.csv')).getByRole('button', { name: 'Retirer cet import' })) })
    expect(texte(screen.getByRole('status'))).toBe('L’import n’est pas retiré : Le relevé « x.csv » ne se retire pas : son mouvement du '
      + '10/03/2025 (-40,00 €) est déjà écrit au brouillon. Retirez d’abord ce qui le classe, dans l’onglet Banque.')
    expect(confirmation).not.toHaveBeenCalled()
    expect(faux.rpcs).toEqual([])
  })

  it('une pièce proposée qui attend retient le retrait ; une proposition écartée, non (elle part avec son mouvement)', async () => {
    faux.citations = { justificatifs_proposes: [{ ligne_bancaire_id: 'a1', retire_le: '2026-04-02T08:00:00Z' }] }
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(false)
    rendre()
    const bouton = within(ligneDe('x.csv')).getByRole('button', { name: 'Retirer cet import' })
    await act(async () => { fireEvent.click(bouton) })
    expect(confirmation).toHaveBeenCalledTimes(1)
    // La confirmation dit qu'elle part, et ses traces du journal de l'espace client (REMEDEPROP-Q2 (A), relecture adverse du
    // 01/01/2027, sql-retrait-import#1).
    expect(confirmation.mock.calls[0][0]).toContain(phraseDesPropositionsEcarteesDeLImport(1, 1).trimEnd())
    faux.citations = { justificatifs_proposes: [{ ligne_bancaire_id: 'a1', retire_le: null }] }
    await act(async () => { fireEvent.click(bouton) })
    expect(texte(screen.getByRole('status'))).toBe('L’import n’est pas retiré : Le relevé « x.csv » ne se retire pas : son mouvement du '
      + '05/03/2025 (-100,00 €) porte une précision ou une pièce proposée, que le retrait effacerait. Retirez d’abord la précision, ou '
      + 'écartez la proposition, dans la fiche du mouvement.')
    expect(confirmation).toHaveBeenCalledTimes(1)
    expect(faux.rpcs).toEqual([])
  })

  it('ce qui cite lu en partie : rien ne part ; la confirmation refusée : rien ne part', async () => {
    faux.tronquees.add('precisions_mouvements')
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(false)
    rendre()
    const bouton = within(ligneDe('x.csv')).getByRole('button', { name: 'Retirer cet import' })
    await act(async () => { fireEvent.click(bouton) })
    expect(texte(screen.getByRole('status'))).toMatch(/^L’import n’est pas retiré : ce qui cite ses mouvements n’a pas pu être lu en entier/)
    faux.tronquees = new Set()
    await act(async () => { fireEvent.click(bouton) })
    expect(confirmation).toHaveBeenCalledTimes(1)
    expect(faux.rpcs).toEqual([])
  })

  it('le refus de la base et la coupure se disent ; l’onglet se relit après', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.reponse = { data: null, error: { code: '23514', message: 'Ce relevé n\'est plus celui que vous avez lu : il a été retiré ou réimporté depuis. Relisez l\'onglet Banque.' } }
    const onRelire = rendre()
    const bouton = within(ligneDe('x.csv')).getByRole('button', { name: 'Retirer cet import' })
    await act(async () => { fireEvent.click(bouton) })
    expect(texte(screen.getByRole('status'))).toMatch(/^L’import n’a pas été retiré : Ce relevé n.est plus celui que vous avez lu/)
    expect(onRelire).toHaveBeenCalledTimes(1)
    faux.reponse = { data: null, error: { message: 'TypeError: Failed to fetch', details: '', hint: '', code: '' } }
    await act(async () => { fireEvent.click(bouton) })
    expect(texte(screen.getByRole('status'))).toMatch(/^La connexion à internet s’est coupée avant la réponse : l’import est peut-être retiré\. Relisez l’onglet Banque/)
  })

  it('pendant une relecture de l’onglet, aucun geste', () => {
    rendre({ enRelecture: true })
    expect((within(ligneDe('x.csv')).getByRole('button', { name: 'Retirer cet import' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
