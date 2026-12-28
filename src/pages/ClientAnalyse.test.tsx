import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ClientAnalyse from './ClientAnalyse'
import { DROITS_ILLISIBLES, MUET_ETAT, MUET_VENTES, RIEN_D_OUVERT, SOURCE_CHIFFRE_D_AFFAIRES } from '../lib/analyseClient'
import { JOURNAL_MUET_DU_CLIENT, LIMITE_DU_JOURNAL_DU_CLIENT, LIMITE_DU_JOURNAL_DU_CLIENT_SANS_VENTES } from '../lib/journalDeLEspaceClient'
import { formatMoney } from '../lib/format'

// « MON ANALYSE » (étape B9a) : rien avant le retour des lectures ; les cases relues à la base d'abord, et une section ne se
// lit que sous la case que la base ET l'écran ouvrent ; un indicateur dont la liste revient en partie est MUET, jamais
// « 0 » ; le CSV d'un état. Le faux client APPLIQUE les filtres d'égalité (src/test/filtresPostgrest.ts) et annonce un
// `count`, qu'un test peut gonfler pour jouer une lecture partielle.

const faux = vi.hoisted(() => ({
  parTable: {} as Record<string, Record<string, unknown>[]>,
  // Un total annoncé plus grand que les lignes rendues : `lireTout` dit la lecture partielle.
  comptesGonfles: {} as Record<string, number>,
  demandes: [] as string[],
  droitsContexte: {} as Record<string, { ventes: boolean; banque: boolean; caisse: boolean }>,
  droitsBase: { ventes: true, banque: true, caisse: false } as Record<string, boolean>,
  porte: null as Promise<void> | null,
  telecharges: [] as { nom: string; contenu: string }[],
}))

vi.mock('../lib/supabase', async () => {
  const { filtrer, predicatEq, predicatIn } = await import('../test/filtresPostgrest')
  const repondre = async <T,>(rendre: () => T) => { await faux.porte; return rendre() }
  return {
    supabase: {
      rpc: (nom: string) => {
        faux.demandes.push(`rpc:${nom}`)
        return { then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => repondre(() => ({ data: faux.droitsBase, error: null })).then(suite, echec) }
      },
      from: (table: string) => {
        faux.demandes.push(table)
        // Une jointure filtrée (`factures_emises.dossier_id`) se lit sur la colonne que le jeu d'essai porte sous ce chemin.
        const predicats: ReturnType<typeof predicatEq>[] = []
        let debut = 0
        let fin = Number.MAX_SAFE_INTEGER
        const chaine: Record<string, unknown> = {
          select: () => chaine,
          eq: (c: string, v: unknown) => { predicats.push(predicatEq(c, v)); return chaine },
          in: (c: string, v: readonly unknown[]) => { predicats.push(predicatIn(c, v)); return chaine },
          // `.gte(colonne, jour)` : une date ISO se compare en texte à un instant ISO ; une colonne nulle n'est pas retenue.
          gte: (c: string, v: string) => { predicats.push((l) => typeof l[c] === 'string' && (l[c] as string) >= v); return chaine },
          order: () => chaine,
          range: (d: number, f: number) => { debut = d; fin = f; return chaine },
          then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => repondre(() => {
            const lignes = filtrer(faux.parTable[table] ?? [], predicats)
            return { data: lignes.slice(debut, fin + 1), error: null, count: lignes.length + (faux.comptesGonfles[table] ?? 0) }
          }).then(suite, echec),
        }
        return chaine
      },
    },
  }
})

// Le drapeau des lectures resserrées (B6b, seconde partie), joué par un accesseur : baissé d'emblée, l'état de la production.
const drapeau = vi.hoisted(() => ({ leve: false }))
vi.mock('../lib/caseDossier', async (importOriginal) => {
  const reel = await importOriginal<typeof import('../lib/caseDossier')>()
  return { ...reel, get LECTURES_DU_CLIENT_RESSERREES() { return drapeau.leve } }
})

vi.mock('../lib/fec', async (original) => ({
  ...await original<typeof import('../lib/fec')>(),
  telechargerTexte: (nom: string, contenu: string) => { faux.telecharges.push({ nom, contenu }) },
}))

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ dossierActifId: 'd1', droitsParDossier: faux.droitsContexte, session: { user: { id: MOI } } }),
}))

// Les comptes du journal (étape B9c) : jamais rendus à l'écran, quel que soit l'auteur.
const MOI = 'u-client-connecte'
const MEMBRE = 'u-membre-du-cabinet'
const AUTRE = 'u-autre-acces'

const FACTURE = {
  dossier_id: 'd1', statut: 'validee', type: 'facture', facture_origine_id: null, numero: 'F1', source_de_la_vente: false,
  acompte: false, montant_tva: 200, tiers_nom: 'Atelier Fictif',
}

function poser() {
  faux.parTable = {
    factures_emises: [
      { ...FACTURE, id: 'f1', date_emission: '2026-11-02', date_echeance: '2026-10-31', montant_ht: 1000, montant_ttc: 1200 },
      { ...FACTURE, id: 'f0', date_emission: '2025-11-03', date_echeance: null, montant_ht: 400, montant_ttc: 480, tiers_nom: 'Boutique Essai' },
      // Une autre société : jamais comptée ici.
      { ...FACTURE, id: 'fx', dossier_id: 'd2', date_emission: '2026-11-02', date_echeance: null, montant_ht: 9999, montant_ttc: 9999 },
    ],
    facture_lignes: [
      { id: 'l1', facture_id: 'f1', ordre: 1, designation: 'Séance', quantite: 1, prix_unitaire_ht: 1000, taux_tva: 20, remise_centimes: null, article_id: 'art-1', reference: 'SEA', reprise_facture_id: null, 'factures_emises.dossier_id': 'd1' },
      { id: 'l0', facture_id: 'f0', ordre: 1, designation: 'Séance', quantite: 1, prix_unitaire_ht: 400, taux_tva: 20, remise_centimes: null, article_id: 'art-1', reference: null, reprise_facture_id: null, 'factures_emises.dossier_id': 'd1' },
      { id: 'lx', facture_id: 'fx', ordre: 1, designation: 'Autre', quantite: 1, prix_unitaire_ht: 9999, taux_tva: 0, remise_centimes: null, article_id: null, reference: null, reprise_facture_id: null, 'factures_emises.dossier_id': 'd2' },
    ],
    encaissements_factures: [
      { id: 'e0', dossier_id: 'd1', facture_id: 'f0', date_encaissement: '2025-11-10', montant: 480, moyen: 'virement', ligne_bancaire_id: null, annule_id: null, cree_par: null, cree_le: '2025-11-10T10:00:00Z', retire_le: null },
    ],
    encaissements_factures_taux: [{ dossier_id: 'd1', encaissement_id: 'e0', taux: 20, montant: 480 }],
    controles_releves_bancaires: [
      { id: 'c1', dossier_id: 'd1', compte_bancaire_id: 'cb1', solde_final: 4321.5, coherent: true, periode_fin: '2026-10-31', created_at: '2026-11-01T08:00:00Z' },
      { id: 'cx', dossier_id: 'd2', compte_bancaire_id: 'cbx', solde_final: 1, coherent: true, periode_fin: '2026-11-30', created_at: '2026-11-01T08:00:00Z' },
    ],
    // Le journal (étape B9c) : des gestes du client connecté, d'un autre accès, du cabinet, et d'une autre société.
    pieces: [
      { id: 'p1', dossier_id: 'd1', uploaded_by: MOI, created_at: '2026-11-05T09:00:00Z' },
      { id: 'p2', dossier_id: 'd1', uploaded_by: AUTRE, created_at: '2026-11-04T09:00:00Z' },
      { id: 'p-vieille', dossier_id: 'd1', uploaded_by: MOI, created_at: '2026-09-01T09:00:00Z' },
      { id: 'px', dossier_id: 'd2', uploaded_by: MOI, created_at: '2026-11-05T09:30:00Z' },
    ],
    piece_commentaires: [{ id: 'c1', dossier_id: 'd1', auteur_id: MEMBRE, origine: 'cabinet', created_at: '2026-11-03T09:00:00Z' }],
    justificatifs_proposes: [
      { id: 'j1', dossier_id: 'd1', auteur_id: MOI, origine: 'client', created_at: '2026-11-02T09:00:00Z', retire_par: null, retire_le: null },
    ],
    emails_envoyes: [
      { id: 'm1', dossier_id: 'd1', type: 'facture', envoye_par: MEMBRE, created_at: '2026-11-01T09:00:00Z' },
      { id: 'm2', dossier_id: 'd1', type: 'relance', envoye_par: MEMBRE, created_at: '2026-11-01T09:30:00Z' },
    ],
  }
  faux.comptesGonfles = {}
  faux.demandes = []
  faux.droitsContexte = { d1: { ventes: true, banque: true, caisse: false } }
  faux.droitsBase = { ventes: true, banque: true, caisse: false }
  faux.porte = null
  faux.telecharges = []
  drapeau.leve = false
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-06T10:00:00Z'))
  poser()
})
afterEach(() => { vi.useRealTimers() })

const page = () => render(<MemoryRouter><ClientAnalyse /></MemoryRouter>)
const region = (nom: string) => screen.getByRole('region', { name: nom })

describe('« Mon analyse »', () => {
  it('ne dit rien avant le retour des lectures, puis ses indicateurs et ses états', async () => {
    let ouvrir = () => {}
    faux.porte = new Promise<void>((r) => { ouvrir = r })
    page()
    expect(screen.getByText('Chargement…')).toBeTruthy()
    expect(screen.queryByText(/€/)).toBeNull()
    expect(screen.queryByText(SOURCE_CHIFFRE_D_AFFAIRES)).toBeNull()
    await act(async () => { ouvrir() })
    await screen.findByText('Tes indicateurs')
    expect(screen.queryByText('Chargement…')).toBeNull()

    const ca = region('Chiffre d’affaires facturé').textContent ?? ''
    // Le 6 novembre contre le 6 novembre de l’an passé : des périodes comparables.
    expect(ca).toContain(`Du 1er au 6 novembre 2026 : ${formatMoney(1000)}`)
    expect(ca).toContain(`du 1er au 6 novembre 2025 : ${formatMoney(400)}, +150 %`)
    expect(ca).toContain(SOURCE_CHIFFRE_D_AFFAIRES)
    const du = region('Ce que tes clients te doivent').textContent ?? ''
    expect(du).toContain(`En retard : ${formatMoney(1200)}`)
    expect(du).toContain(`Total : ${formatMoney(1200)} (1 facture)`)
    expect(region('Solde de ton compte').textContent).toContain(`Solde au relevé du 31/10/2026 : ${formatMoney(4321.5)}`)

    const parClient = within(region('Par client'))
    expect(parClient.getByText('Atelier Fictif')).toBeTruthy()
    expect(parClient.queryByText('Boutique Essai')).toBeNull()
    expect(region('Par article').textContent).toContain('Séance (SEA)')
    // La société d'à côté n'est comptée nulle part.
    expect(document.body.textContent).not.toContain(formatMoney(9999))
  })

  it('le mois, puis le cumul depuis janvier ; en janvier, une seule ligne, jamais la même deux fois (parcours du client, 04/12/2026)', async () => {
    page()
    await screen.findByText('Tes indicateurs')
    const lignes = () => within(region('Chiffre d’affaires facturé')).getAllByRole('listitem').map((li) => li.textContent ?? '')
    expect(lignes()).toHaveLength(2)
    expect(lignes()[1]).toMatch(/^Du 1er janvier au 6 novembre 2026 : /)
    cleanup()
    vi.setSystemTime(new Date('2027-01-14T09:00:00Z'))
    page()
    await screen.findByText('Tes indicateurs')
    expect(lignes()).toHaveLength(1)
    expect(lignes()[0]).toMatch(/^Du 1er au 14 janvier 2027 : /)
    // Le mois à peine commencé ne se compare plus à janvier 2026 entier (« −100 % », vu au téléphone).
    expect(lignes()[0]).toContain('(du 1er au 14 janvier 2026 :')
  })

  it('en janvier, « Tes ventes en détail » garde 2027, dit « Rien encore en 2027 » et mène à 2026 (CLI6-Q1 (B))', async () => {
    vi.setSystemTime(new Date('2027-01-14T09:00:00Z'))
    page()
    await screen.findByText('Tes indicateurs')
    const choix = screen.getByLabelText('Année') as HTMLSelectElement
    expect(choix.value).toBe('2027')
    expect(screen.getByTestId('rien-encore').textContent).toContain('Rien encore en 2027.')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Voir 2026' })) })
    expect((screen.getByLabelText('Année') as HTMLSelectElement).value).toBe('2026')
    expect(screen.queryByTestId('rien-encore')).toBeNull()
  })

  // L'état vide nomme son année (12/12/2026) : « cette année », lu sous un sélecteur d'année, ne disait pas laquelle.
  it('un état sans facture dit l’année choisie, jamais « cette année »', async () => {
    vi.setSystemTime(new Date('2027-01-14T09:00:00Z'))
    page()
    await screen.findByText('Tes indicateurs')
    expect(within(region('Par client')).getByText('Pas de facture validée en 2027.')).toBeTruthy()
    expect(screen.queryAllByText(/Pas de facture validée cette année/)).toHaveLength(0)
  })

  it('une lecture partielle des factures ne dit jamais « Rien encore » (CLI6-Q1)', async () => {
    vi.setSystemTime(new Date('2027-01-14T09:00:00Z'))
    faux.comptesGonfles = { factures_emises: 1 }
    page()
    await screen.findByText('Tes indicateurs')
    expect(screen.queryByTestId('rien-encore')).toBeNull()
  })

  it('un indicateur muet sur une lecture partielle des factures, jamais « 0 » ; la trésorerie, d’une autre source, reste dite', async () => {
    faux.comptesGonfles = { factures_emises: 1 }
    page()
    await screen.findByText('Tes indicateurs')
    expect(within(region('Chiffre d’affaires facturé')).getByText(MUET_VENTES)).toBeTruthy()
    expect(within(region('Ce que tes clients te doivent')).getByText(MUET_VENTES)).toBeTruthy()
    expect(region('Chiffre d’affaires facturé').textContent).not.toContain(formatMoney(0))
    expect(within(region('Par client')).getByText(MUET_ETAT)).toBeTruthy()
    expect(within(region('Par mois')).getByText(MUET_ETAT)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Exporter (CSV)' })).toBeNull()
    expect(region('Solde de ton compte').textContent).toContain(formatMoney(4321.5))
  })

  it('le registre lu en partie fait taire « ce que tes clients te doivent », pas le chiffre d’affaires', async () => {
    faux.comptesGonfles = { encaissements_factures: 1 }
    page()
    await screen.findByText('Tes indicateurs')
    expect(within(region('Ce que tes clients te doivent')).getByText(MUET_VENTES)).toBeTruthy()
    expect(region('Chiffre d’affaires facturé').textContent).toContain(formatMoney(1000))
  })

  it('sans la case « Ventes », aucun indicateur ni état des ventes, et aucune vente demandée', async () => {
    faux.droitsContexte = { d1: { ventes: false, banque: true, caisse: false } }
    page()
    await screen.findByText('Tes indicateurs')
    expect(screen.queryByRole('region', { name: 'Chiffre d’affaires facturé' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Ce que tes clients te doivent' })).toBeNull()
    expect(screen.queryByText('Tes ventes en détail')).toBeNull()
    expect(faux.demandes).not.toContain('factures_emises')
    expect(region('Solde de ton compte').textContent).toContain(formatMoney(4321.5))
  })

  it('la case « Ventes » retirée en base depuis la connexion : rien des ventes ne se lit ni ne se dit', async () => {
    faux.droitsBase = { ventes: false, banque: true, caisse: false }
    page()
    await screen.findByText('Tes indicateurs')
    expect(faux.demandes[0]).toBe('rpc:droits_sur_le_dossier')
    expect(faux.demandes).not.toContain('factures_emises')
    expect(faux.demandes).not.toContain('facture_lignes')
    expect(screen.queryByText('Tes ventes en détail')).toBeNull()
  })

  it('sans la case « Banque », la trésorerie ne se lit pas', async () => {
    faux.droitsContexte = { d1: { ventes: true, banque: false, caisse: false } }
    page()
    await screen.findByText('Tes indicateurs')
    expect(screen.queryByRole('region', { name: 'Solde de ton compte' })).toBeNull()
    expect(faux.demandes).not.toContain('controles_releves_bancaires')
  })

  // Relecture adverse du 12/12/2026 : avec deux comptes bancaires, le solde du relevé le plus récent, d'un seul compte, se
  // disait « Solde de ton compte » — celui de l'épargne pour celui du compte courant, sans le nom du compte. Plusieurs comptes
  // se lisent un à un (l'accueil, « Ma banque »), jamais un seul pour tous.
  it('deux comptes bancaires : aucun solde d’un seul compte présenté comme « ton compte »', async () => {
    faux.parTable.controles_releves_bancaires.push(
      { id: 'c2', dossier_id: 'd1', compte_bancaire_id: 'cb2', solde_final: 77.25, coherent: true, periode_fin: '2026-10-31', created_at: '2026-11-02T08:00:00Z' },
    )
    page()
    await screen.findByText('Tes indicateurs')
    const solde = region('Solde de ton compte').textContent ?? ''
    expect(solde).not.toContain(formatMoney(77.25))
    expect(solde).not.toContain(formatMoney(4321.5))
    expect(solde).toContain('plusieurs comptes')
  })

  // Le reste de la même relecture : deux comptes non clos dont UN SEUL porte un relevé contrôlé, et l'écran disait encore « Solde de
  // ton compte » de celui-là. Les comptes se lisent comme l'accueil les lit (`comptes_bancaires`, que la case « Banque » ouvre
  // déjà : `comptes_bancaires_lecture_banque`), et le solde se tait dès que le dossier tient plus d'un compte non clos.
  it('deux comptes ouverts, un seul relevé contrôlé : aucun solde présenté comme « ton compte »', async () => {
    faux.parTable.comptes_bancaires = [
      { id: 'cb1', dossier_id: 'd1', libelle: 'Compte courant', principal: true, fin_d_identifiant: null, ouvert_le: null, clos_le: null },
      { id: 'cb2', dossier_id: 'd1', libelle: 'Épargne', principal: false, fin_d_identifiant: null, ouvert_le: null, clos_le: null },
    ]
    page()
    await screen.findByText('Tes indicateurs')
    const solde = region('Solde de ton compte').textContent ?? ''
    expect(solde).not.toContain(formatMoney(4321.5))
    expect(solde).toContain('plusieurs comptes')
    expect(faux.demandes).toContain('comptes_bancaires')
  })

  it('un second compte clos : le solde du seul compte ouvert se dit', async () => {
    faux.parTable.comptes_bancaires = [
      { id: 'cb1', dossier_id: 'd1', libelle: 'Compte courant', principal: true, fin_d_identifiant: null, ouvert_le: null, clos_le: null },
      { id: 'cb2', dossier_id: 'd1', libelle: 'Ancien compte', principal: false, fin_d_identifiant: null, ouvert_le: null, clos_le: '2025-12-31' },
    ]
    page()
    await screen.findByText('Tes indicateurs')
    expect(region('Solde de ton compte').textContent).toContain(formatMoney(4321.5))
  })

  it('« Ce qui a bougé » : rien avant les lectures, puis les évènements de la société, sans aucun nom', async () => {
    let ouvrir = () => {}
    faux.porte = new Promise<void>((r) => { ouvrir = r })
    page()
    expect(screen.queryByRole('region', { name: 'Ce qui a bougé' })).toBeNull()
    expect(screen.queryByText(/Rien n’a bougé|évènement/)).toBeNull()
    await act(async () => { ouvrir() })
    const section = await screen.findByRole('region', { name: 'Ce qui a bougé' })
    expect(within(section).getByText('Ce qui a bougé depuis le 08/10/2026')).toBeTruthy()
    const lignes = within(section).getAllByRole('listitem').map((l) => l.textContent)
    expect(lignes).toEqual([
      'Pièce déposée par toi, le 05/11/2026',
      'Pièce déposée, le 04/11/2026',
      'Précision sur une pièce par ton cabinet, le 03/11/2026',
      'Justificatif proposé pour un mouvement par toi, le 02/11/2026',
      'E-mail envoyé, le 01/11/2026',
    ])
    expect(within(section).getByText('5 évènements.')).toBeTruthy()
    expect(within(section).getByText(LIMITE_DU_JOURNAL_DU_CLIENT)).toBeTruthy()
    // Aucun compte rendu, quel que soit l'auteur ; la relance du cabinet n'est pas demandée.
    for (const compte of [MOI, MEMBRE, AUTRE]) expect(document.body.textContent).not.toContain(compte)
    expect(faux.demandes).not.toContain('memberships')
  })

  // MAIL-ISSUE-Q2 (A) : un e-mail dont Resend n'a pas dit l'issue n'est pas dit « envoyé ».
  it('« Ce qui a bougé » : un e-mail à l’issue inconnue se dit tel', async () => {
    faux.parTable.emails_envoyes = [
      { id: 'm1', dossier_id: 'd1', type: 'facture', envoye_par: MEMBRE, created_at: '2026-11-01T09:00:00Z', issue_inconnue: true },
    ]
    page()
    const section = await screen.findByRole('region', { name: 'Ce qui a bougé' })
    const lignes = within(section).getAllByRole('listitem').map((l) => l.textContent)
    expect(lignes).toContain('E-mail à l’issue inconnue, le 01/11/2026')
    expect(lignes).not.toContain('E-mail envoyé, le 01/11/2026')
  })

  it('« Ce qui a bougé » muet sur une lecture partielle, sans rien lister ; les indicateurs restent dits', async () => {
    faux.comptesGonfles = { pieces: 1 }
    page()
    const section = await screen.findByRole('region', { name: 'Ce qui a bougé' })
    expect(within(section).getByText(JOURNAL_MUET_DU_CLIENT)).toBeTruthy()
    expect(within(section).queryByRole('list')).toBeNull()
    expect(section.textContent).not.toContain('Pièce déposée')
    expect(region('Chiffre d’affaires facturé').textContent).toContain(formatMoney(1000))
  })

  it('sans « Banque » en base, aucun évènement de la banque n’est lu ni dit, et l’écran dit ce qu’il ne montre pas', async () => {
    faux.droitsBase = { ventes: true, banque: false, caisse: false }
    page()
    const section = await screen.findByRole('region', { name: 'Ce qui a bougé' })
    await within(section).findByText('4 évènements.')
    expect(section.textContent).not.toContain('Justificatif')
    expect(faux.demandes).not.toContain('justificatifs_proposes')
    expect(faux.demandes).not.toContain('precisions_mouvements')
    expect(faux.demandes).not.toContain('operations_caisse')
    expect(within(section).getByText('Cette liste ne montre rien de ta banque ni de ta caisse : ton accès à cette société ne les inclut pas.')).toBeTruthy()
  })

  it('sans aucune case, « Ce qui a bougé » montre encore les pièces de la société', async () => {
    faux.droitsBase = { ventes: false, banque: false, caisse: false }
    page()
    await screen.findByText(RIEN_D_OUVERT)
    const section = await screen.findByRole('region', { name: 'Ce qui a bougé' })
    expect(within(section).getAllByRole('listitem').map((l) => l.textContent))
      .toEqual(['Pièce déposée par toi, le 05/11/2026', 'Pièce déposée, le 04/11/2026', 'Précision sur une pièce par ton cabinet, le 03/11/2026'])
    expect(faux.demandes).not.toContain('emails_envoyes')
    // Parcours du praticien à 390 px (18/12/2026) : sans « Ventes », la limite du journal ne parle ni de factures ni de devis.
    expect(within(section).getByText(LIMITE_DU_JOURNAL_DU_CLIENT_SANS_VENTES)).toBeTruthy()
    expect(within(section).queryByText(LIMITE_DU_JOURNAL_DU_CLIENT)).toBeNull()
  })

  // B6b, seconde partie (conception 61, § 6.6) : sous B6c, un accès sans « Dossier » ne lit plus que SES pièces et leurs
  // précisions — le journal ne compterait qu'elles. Baissé : la case n'est pas relue (deux lectures des droits, comme hier).
  // Levé : relue ; sans elle, la source se tait et la phrase le dit ; illisible, rien ne se lit.
  it('le drapeau baissé : la case « Dossier » n’est pas relue, les pièces se lisent comme hier', async () => {
    faux.droitsBase = { ventes: false, banque: false, caisse: false, dossier: false }
    page()
    const section = await screen.findByRole('region', { name: 'Ce qui a bougé' })
    await waitFor(() => expect(section.textContent).toContain('Pièce déposée par toi, le 05/11/2026'))
    expect(faux.demandes.filter((d) => d === 'rpc:droits_sur_le_dossier')).toHaveLength(2)
    expect(faux.demandes).toContain('pieces')
  })

  it('le drapeau levé, sans « Dossier » : ni pièces ni précisions lues ni dites, et la phrase le dit — jamais un zéro', async () => {
    drapeau.leve = true
    faux.droitsBase = { ventes: true, banque: false, caisse: false, dossier: false }
    page()
    const section = await screen.findByRole('region', { name: 'Ce qui a bougé' })
    expect(await within(section).findByText(/des pièces du dossier/)).toBeTruthy()
    expect(section.textContent).not.toContain('Pièce déposée')
    expect(faux.demandes).not.toContain('pieces')
    expect(faux.demandes).not.toContain('piece_commentaires')
    expect(faux.demandes.filter((d) => d === 'rpc:droits_sur_le_dossier')).toHaveLength(3)
  })

  it('le drapeau levé, avec « Dossier » : les pièces comme hier', async () => {
    drapeau.leve = true
    faux.droitsBase = { ventes: false, banque: false, caisse: false, dossier: true }
    page()
    const section = await screen.findByRole('region', { name: 'Ce qui a bougé' })
    await waitFor(() => expect(section.textContent).toContain('Pièce déposée par toi, le 05/11/2026'))
  })

  it('le drapeau levé, la case illisible : rien ne se lit', async () => {
    drapeau.leve = true
    faux.droitsBase = { ventes: true, banque: true, caisse: false }
    page()
    await screen.findByText(DROITS_ILLISIBLES)
    expect(faux.demandes).not.toContain('pieces')
    expect(faux.demandes).not.toContain('factures_emises')
  })

  it('exporte un état en CSV : BOM UTF-8, l’année dans le nom, les lignes de l’état', async () => {
    page()
    await screen.findByText('Tes indicateurs')
    fireEvent.click(within(region('Par client')).getByRole('button', { name: 'Exporter (CSV)' }))
    expect(faux.telecharges).toHaveLength(1)
    const [{ nom, contenu }] = faux.telecharges
    expect(nom).toBe('ventes-par-client-2026.csv')
    expect(contenu.startsWith('﻿')).toBe(true)
    expect(contenu.slice(1).split('\r\n')).toEqual(['Client;Factures et avoirs;Chiffre d\'affaires HT 2026', 'Atelier Fictif;1;1000,00'])
    // L'année d'avant se choisit, et l'état la suit.
    fireEvent.change(screen.getByLabelText('Année'), { target: { value: '2025' } })
    expect(within(region('Par client')).getByText('Boutique Essai')).toBeTruthy()
  })
})
