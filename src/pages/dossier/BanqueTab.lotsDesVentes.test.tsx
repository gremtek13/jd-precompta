import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ContexteDossier } from '../../test/exercicesValides'
import { COMPTE_BANCAIRE_D_ESSAI, compteBancaireDEssai } from '../../test/compteBancaireDEssai'
import BanqueTab from './BanqueTab'
import { EmplacementPanneauDroit, FournisseurPanneauDroit } from '../../components/PanneauDroit'
import type { LigneBancaire, Piece } from '../../lib/types'
import type { ModeleComptable } from '../../lib/engagement'
import { PLAN_PAR_DEFAUT } from '../../lib/planComptable'
import { COLONNES_ENCAISSEMENTS_ECRITURES } from '../../lib/ecrituresVentesFactureesLecture'
import { REFUS_GARDE_MOUVEMENTS } from '../../lib/encaissementsFactures'
import { SENS_DES_REGLES_IGNOREES_EXPORTE } from '../../lib/sensDesReglesIgnorees'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../../test/modeles'

// LES LOTS DU RELEVÉ ÉCARTENT LES MOUVEMENTS DES VENTES FACTURÉES (ligne 28.65, chantier EC-Q3, étape VF5a2). Les plans
// sont éprouvés à part (lib/lotsDuReleve.test.ts) ; ici, le CÂBLAGE : sur un dossier basculé, chaque lot — le rapprochement
// automatique, « Valider et rapprocher », l'affectation par les règles, la règle « toujours ignorer » — n'envoie JAMAIS le
// mouvement réservé à l'encaissement d'une facture, que le faux client verrait partir, et sa carte dit combien elle en
// écarte et pourquoi ; sur des ventes lues en partie, aucun ne part ; un dossier qui n'a pas basculé les envoie comme hier.
// Deux clics puis trois dans le même `act` n'envoient qu'une fois. Données FICTIVES.

const D = 'dossier-de-test'

const faux = vi.hoisted(() => ({
  parTable: {} as Record<string, Record<string, unknown>[]>,
  // `table|colonnes` → N : le serveur ne rend que N lignes en annonçant le vrai total (une lecture INCOMPLÈTE).
  muet: {} as Record<string, number>,
  // Chaque écriture qui part : la table, l'opération, la valeur, et les mouvements qu'elle vise (`.eq('id')` ou `.in('id')`).
  ecritures: [] as { table: string; operation: string; valeur: unknown; ids: unknown[] }[],
  rpcs: [] as { nom: string; args: Record<string, unknown> }[],
}))

// LA CAISSE (ligne 26.6, étape C3b) : sa lecture est celle du module (le drapeau baissé, la caisse absente, sans appel au
// réseau) tant qu'un cas n'en pose pas une autre, pour jouer l'écran le drapeau levé.
const caisseDuTest = vi.hoisted(() => ({ lecture: null as null | ((dossierId: string) => unknown) }))
vi.mock('../../lib/caisseLecture', async (original) => {
  const vrai = await original<typeof import('../../lib/caisseLecture')>()
  return {
    ...vrai,
    lireLaCaisse: (dossierId: string) => (caisseDuTest.lecture ? Promise.resolve(caisseDuTest.lecture(dossierId)) : vrai.lireLaCaisse(dossierId)),
  }
})
vi.mock('../../lib/pdfText', () => ({ extractPdfLignes: async () => [] }))
vi.mock('../../lib/depot', () => ({ ouvrirJustificatif: async () => {} }))

vi.mock('../../lib/supabase', async () => {
  const { filtrer, predicatEq, predicatIn } = await import('../../test/filtresPostgrest')
  function chaine(table: string) {
    let operation = 'select'
    let unique = false
    let colonnes = '*'
    let valeur: unknown = null
    // Le compte que l'appelant demande à une mise à jour (`update(valeurs, { count: 'exact' })`) : ce faux note les écritures sans
    // les appliquer, et rend alors pour compte les lignes que les filtres désignent — la mise à jour qui a réussi en entier.
    let compteDemande = false
    const ids: unknown[] = []
    const predicats: ((l: Record<string, unknown>) => boolean)[] = []
    let debut = 0
    let fin = Number.MAX_SAFE_INTEGER
    const c: Record<string, unknown> = {}
    const soi = () => c
    Object.assign(c, {
      select: (lues?: string) => { if (operation === 'select') colonnes = lues ?? '*'; return c },
      order: soi, neq: soi, gte: soi, lte: soi, lt: soi, gt: soi, is: soi, not: soi, or: soi, limit: soi,
      eq: (colonne: string, v: unknown) => {
        if (colonne === 'id') ids.push(v)
        if (colonne.startsWith('factures_emises.')) {
          const champ = colonne.slice('factures_emises.'.length)
          predicats.push((l) => (faux.parTable.factures_emises ?? []).some((f) => f.id === l.facture_id && f[champ] === v))
        } else predicats.push(predicatEq(colonne, v))
        return c
      },
      in: (colonne: string, valeurs: unknown[]) => {
        if (colonne === 'id') ids.push(...valeurs)
        predicats.push(predicatIn(colonne, valeurs))
        return c
      },
      range: (d: number, f: number) => { debut = d; fin = f; return c },
      maybeSingle: () => { unique = true; return c },
      single: () => { unique = true; return c },
      update: (v: unknown, options?: { count?: string }) => { operation = 'update'; valeur = v; compteDemande = options?.count === 'exact'; return c },
      insert: (v: unknown) => { operation = 'insert'; valeur = v; return c },
      upsert: (v: unknown) => { operation = 'upsert'; valeur = v; return c },
      delete: () => { operation = 'delete'; return c },
      then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => {
        if (operation !== 'select') {
          faux.ecritures.push({ table, operation, valeur, ids: [...ids] })
          // Une mise à jour rend les lignes que ses filtres désignent (audit du 28/11/2026) : la version lue qu'elle retient, et
          // la ligne qu'elle a écrite, lue par `.select('id').maybeSingle()`. Sans elles, l'écran la dit « changée depuis ».
          if (operation === 'update') {
            const rendues = filtrer(faux.parTable[table] ?? [], predicats).map((l) => ({ id: l.id }))
            return Promise.resolve({ data: unique ? (rendues[0] ?? null) : rendues, error: null, ...(compteDemande ? { count: ids.length } : {}) }).then(suite, echec)
          }
          return Promise.resolve({ data: null, error: null, ...(compteDemande ? { count: ids.length } : {}) }).then(suite, echec)
        }
        // La relecture de « Tout rapprocher » (VERROU57-Q4) : la pièce sous sa version lue, filtres appliqués, une ligne au plus.
        if (unique && table === 'pieces') return Promise.resolve({ data: filtrer(faux.parTable[table] ?? [], predicats)[0] ?? null, error: null }).then(suite, echec)
        if (unique) return Promise.resolve({ data: null, error: null }).then(suite, echec)
        const cle = `${table}|${colonnes}`
        const toutes = filtrer(faux.parTable[table] ?? [], predicats)
        const muet = faux.muet[cle]
        return Promise.resolve({
          data: toutes.slice(debut, Math.min(fin + 1, muet ?? Number.MAX_SAFE_INTEGER)), error: null, count: toutes.length,
        }).then(suite, echec)
      },
    })
    return c
  }
  const rpc = (nom: string, args: Record<string, unknown> = {}) => {
    faux.rpcs.push({ nom, args })
    return Promise.resolve({ data: null, error: null })
  }
  const functions = {
    invoke: async (nom: string) => {
      if (nom === 'banque-connexion') return { data: { configuree: false, connexion: null }, error: null }
      throw new Error(`Appel de fonction non attendu : ${nom}`)
    },
  }
  return { supabase: { from: (table: string) => chaine(table), rpc, functions } }
})

function mouvement(o: Partial<LigneBancaire> & Pick<LigneBancaire, 'id'>): LigneBancaire {
  return {
    dossier_id: D, compte_bancaire_id: COMPTE_BANCAIRE_D_ESSAI, date: '2026-06-02', montant: -100, libelle: 'PRLV SEPA FICTIF', libelle_brut: null,
    statut: 'non_rapprochee', piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false,
    source_fichier: null, emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false,
    reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null, created_at: '2026-06-02T09:00:00Z',
    encaissements_de_factures: false, ...o,
  }
}

function piece(o: Partial<Piece> & Pick<Piece, 'id'>): Piece {
  return {
    dossier_id: D, uploaded_by: null, source: 'upload', storage_path: `${D}/p.pdf`, nom_fichier: 'p.pdf', storage_hash: null,
    date_piece: '2026-06-01', tiers: 'Atelier fictif', montant_ht: null, montant_tva: null, montant_ttc: 100, devise: 'EUR',
    montant_devise: null, taux_change: null, conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat',
    statut: 'validee', confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, vente_hors_des_factures: false,
    created_at: '2026-06-01T09:00:00Z', updated_at: '2026-06-01T09:00:00Z', ...o,
  }
}

const facture = (id: string, numero: string, montant: number) => ({
  id, dossier_id: D, statut: 'validee', type: 'facture', numero, date_emission: '2026-05-20', tiers_nom: 'Client fictif',
  facture_origine_id: null, source_de_la_vente: true, nature_operation: 'services', option_debits: false, date_prestation: null,
  montant_ttc: montant,
})
const encaissement = (id: string, facture_id: string, montant: number, ligne_bancaire_id: string) => ({
  id, facture_id, montant, ligne_bancaire_id, dossier_id: D, date_encaissement: '2026-06-03', moyen: 'virement', annule_id: null,
  cree_le: '2026-06-03T10:00:00Z', retire_le: null, compte_contrepartie: null, cree_par: 'cabinet-1',
})

// Trois mouvements RÉSERVÉS, chacun pris par un lot s'il ne portait pas l'encaissement d'une facture : un crédit qu'une pièce
// validée rapprocherait seule (le rapprochement automatique), un crédit qu'une pièce à valider confirme par ses trois signaux
// (« Valider et rapprocher »), un crédit qu'une règle range en recette (l'affectation, et la règle « toujours ignorer »).
// Chacun a son jumeau LIBRE, que son lot prend ; et un mouvement CLASSÉ, déjà rapproché.
const RES_AUTO = mouvement({ id: 'm-res-auto', date: '2026-06-03', montant: 600, libelle: 'VIR SARL HORIZON F2026-0014' })
const RES_CERT = mouvement({ id: 'm-res-cert', date: '2026-06-04', montant: 250, libelle: 'VIR BETA CONSEIL F2026-0016' })
const RES_REGLE = mouvement({ id: 'm-res-regle', date: '2026-06-05', montant: 120, libelle: 'VIR GAMMA SANTE F2026-0017' })
const LIBRE_AUTO = mouvement({ id: 'm-libre-auto', libelle: 'PRLV ATELIER FICTIF' })
const LIBRE_CERT = mouvement({ id: 'm-libre-cert', date: '2026-06-05', montant: -75, libelle: 'CB IMPRIMERIE FICTIVE' })
const LIBRE_REGLE = mouvement({ id: 'm-libre-regle', date: '2026-06-06', montant: 80, libelle: 'VIR GAMMA SANTE ACOMPTE' })
const CLASSE = mouvement({
  id: 'm-cls', date: '2026-06-07', montant: 478.5, libelle: 'VIR CABINET DURAND', statut: 'rapprochee', encaissements_de_factures: true,
})

const MOTS = (numero: string) => REFUS_GARDE_MOUVEMENTS[3].modele.replace('%', numero)

function poser() {
  faux.muet = {}
  faux.ecritures = []
  faux.rpcs = []
  faux.parTable = {
    comptes_bancaires: [{ ...compteBancaireDEssai(D) }],
    lignes_bancaires: [RES_AUTO, RES_CERT, RES_REGLE, LIBRE_AUTO, LIBRE_CERT, LIBRE_REGLE, CLASSE] as unknown as Record<string, unknown>[],
    pieces: [
      piece({ id: 'p-auto' }),
      piece({ id: 'p-res-auto', type_piece: 'vente', tiers: 'Cliente Alpha', montant_ttc: 600, date_piece: '2026-06-02' }),
      piece({ id: 'p-cert', tiers: 'Imprimerie fictive', montant_ttc: 75, date_piece: '2026-06-05', statut: 'a_valider' }),
      piece({ id: 'p-res-cert', type_piece: 'vente', tiers: 'Beta Conseil', montant_ttc: 250, date_piece: '2026-06-03', statut: 'a_valider' }),
    ] as unknown as Record<string, unknown>[],
    categories: [{ id: 'c-rec', dossier_id: D, code: 'recettes', libelle: 'Recettes', ordre: 1, compte_comptable: '706000', poste_2035: 'Recettes' }],
    regles_affectation_bancaire: [{
      id: 'r-gamma', dossier_id: D, motif: 'gamma', sens: 'encaissement', categorie_id: 'c-rec', taux_tva: null,
      created_at: '2026-01-01T00:00:00Z',
    }],
    factures_emises: [
      facture('f1', 'F2026-0014', 600), facture('f2', 'F2026-0015', 480), facture('f3', 'F2026-0016', 250), facture('f4', 'F2026-0017', 120),
    ],
    facture_lignes: [['f1', 500], ['f2', 400], ['f3', 250], ['f4', 120]].map(([f, ht], i) => ({
      id: `fl${i}`, facture_id: f, ordre: 1, designation: 'Prestation fictive', quantite: 1, prix_unitaire_ht: ht, taux_tva: 0, remise_centimes: null,
    })),
    encaissements_factures: [
      encaissement('e1', 'f1', 600, 'm-res-auto'), encaissement('e2', 'f2', 480, 'm-cls'),
      encaissement('e3', 'f3', 250, 'm-res-cert'), encaissement('e4', 'f4', 120, 'm-res-regle'),
    ],
    encaissements_factures_taux: [['e1', 600], ['e2', 480], ['e3', 250], ['e4', 120]].map(([e, m]) => ({
      encaissement_id: e, dossier_id: D, taux: 0, montant: m,
    })),
    memberships: [],
  }
}

beforeEach(poser)
afterEach(() => { cleanup(); vi.restoreAllMocks(); caisseDuTest.lecture = null })

const TRESORERIE: ModeleComptable = { mode: 'tresorerie', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }

function rendre(ventesParLesFactures = true) {
  return render(
    <FournisseurPanneauDroit>
      <ContexteDossier annee="toutes" valides={[]}>
        <BanqueTab dossierId={D} modele={TRESORERIE} assujettiTva={false} ventesParLesFactures={ventesParLesFactures} statutTva="redevable" codeNaf="86.90D" />
      </ContexteDossier>
      <EmplacementPanneauDroit />
    </FournisseurPanneauDroit>,
  )
}

const volet = () => screen.getByRole('complementary', { name: 'Panneau contextuel' })
const espaces = (s: string) => s.replace(/\s/g, ' ')
const texteDe = (e: Element | null) => espaces(e?.textContent ?? '')

// Les mouvements qu'une écriture du relevé vise, et les écritures de pièces.
const mouvementsEcrits = () => faux.ecritures.filter((e) => e.table === 'lignes_bancaires' && e.operation === 'update').flatMap((e) => e.ids)
const piecesValidees = () => faux.ecritures.filter((e) => e.table === 'pieces' && e.operation === 'update').flatMap((e) => e.ids)
const affectes = () => faux.rpcs.filter((r) => r.nom === 'affecter_mouvements_bancaires')
  .flatMap((r) => (r.args.p_affectations as { ligne_bancaire_id: string }[]).map((a) => a.ligne_bancaire_id))

async function lot(nom: string | RegExp): Promise<HTMLButtonElement> {
  return await screen.findByRole('button', { name: nom }) as HTMLButtonElement
}
async function cliquer(bouton: HTMLElement, fois: number) {
  await act(async () => { for (let i = 0; i < fois; i++) bouton.click() })
}
// La carte d'un lot : le `details` qui dit ce qu'il écarte.
function ecartDe(lotNom: string): HTMLElement {
  const resume = screen.getAllByText((_, e) => e?.tagName === 'SUMMARY' && texteDe(e).startsWith(`${lotNom} — `))
  expect(resume).toHaveLength(1)
  return resume[0].closest('details') as HTMLElement
}
async function ligneDuReleve(libelle: string): Promise<HTMLElement> {
  const cellule = (await screen.findAllByText(libelle)).find((e) => e.closest('tr')?.classList.contains('clickable'))
  if (!cellule) throw new Error(`Aucune ligne du relevé ne porte « ${libelle} »`)
  return cellule.closest('tr') as HTMLElement
}
async function ouvrir(libelle: string) {
  const ligne = await ligneDuReleve(libelle)
  await act(async () => { ligne.click() })
}

describe('un dossier basculé, ses ventes facturées lues en entier : aucun lot n’envoie un mouvement réservé', () => {
  it('le rapprochement automatique : le mouvement libre part, le réservé non ; la carte dit lequel, et pourquoi', async () => {
    rendre()
    const bouton = await lot('Tout rapprocher automatiquement (1)')
    const ecart = ecartDe('Rapprochement automatique')
    expect(texteDe(ecart.querySelector('summary'))).toBe('Rapprochement automatique — 1 mouvement écarté : il porte des encaissements de factures.')
    expect(texteDe(ecart.querySelector('li'))).toBe(`03/06/2026 — VIR SARL HORIZON F2026-0014 — 600,00 € : ${MOTS('F2026-0014')}`)
    // Le réservé n'est pas compté parmi les ambigus.
    expect(screen.queryByText(/ont plusieurs pièces ou échéances possibles/)).toBeNull()
    await cliquer(bouton, 1)
    await waitFor(() => expect(mouvementsEcrits()).toEqual(['m-libre-auto']))
    expect(faux.rpcs.filter((r) => r.nom === 'rapprocher_cotisation')).toEqual([])
  })

  it('« Valider et rapprocher » : la paire du réservé ne part pas — ni la pièce validée, ni le mouvement rapproché', async () => {
    rendre()
    const bouton = await lot('Valider et rapprocher cette pièce')
    const ecart = ecartDe('Validation en lot')
    expect(texteDe(ecart.querySelector('summary'))).toBe('Validation en lot — 1 mouvement écarté : il porte des encaissements de factures.')
    expect(texteDe(ecart.querySelector('li'))).toBe(`04/06/2026 — VIR BETA CONSEIL F2026-0016 — 250,00 € : ${MOTS('F2026-0016')}`)
    await cliquer(bouton, 1)
    await waitFor(() => expect(mouvementsEcrits()).toEqual(['m-libre-cert']))
    expect(piecesValidees()).toEqual(['p-cert'])
  })

  it('une validation en lot qui n’aurait pris que le réservé : la carte dit ce qu’elle écarte, sans bouton', async () => {
    faux.parTable.pieces = faux.parTable.pieces.filter((p) => p.id !== 'p-cert')
    rendre()
    const ecart = await waitFor(() => ecartDe('Validation en lot'))
    const carte = ecart.closest('.card') as HTMLElement
    expect(texteDe(within(carte).getByRole('heading', { level: 3 }))).toBe('Rapprochements certains (0)')
    expect(within(carte).queryByRole('button')).toBeNull()
    expect(within(carte).queryByRole('table')).toBeNull()
  })

  it('l’affectation par les règles : le réservé que la règle désigne ne part pas, et la carte le dit', async () => {
    rendre()
    const bouton = await lot('Affecter ce mouvement')
    const ecart = ecartDe('Affectation par les règles')
    expect(texteDe(ecart.querySelector('li'))).toBe(`05/06/2026 — VIR GAMMA SANTE F2026-0017 — 120,00 € : ${MOTS('F2026-0017')}`)
    // Ni à rapprocher, ni refusé, ni en conflit.
    expect(screen.queryByText(/à rapprocher plutôt qu'affecter/)).toBeNull()
    await cliquer(bouton, 1)
    await waitFor(() => expect(affectes()).toEqual(['m-libre-regle']))
  })

  it('la règle « toujours ignorer » : la mise à jour n’emporte pas le réservé, et l’écran dit combien elle en laisse', async () => {
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue('gamma')
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await ouvrir('VIR GAMMA SANTE ACOMPTE')
    await cliquer(within(volet()).getByRole('button', { name: 'Ne jamais comptabiliser ce libellé…' }), 1)
    await waitFor(() => expect(mouvementsEcrits()).toEqual(['m-libre-regle']))
    expect(prompt).toHaveBeenCalledTimes(1)
    // Née d'un crédit : le drapeau du sens levé (REGLES-Q1), la règle retient « encaissement » ; baissé, la ligne d'hier.
    expect(faux.ecritures.filter((e) => e.table === 'regles_bancaires_ignorees').map((e) => e.valeur))
      .toEqual([{ dossier_id: D, motif: 'gamma', ...(SENS_DES_REGLES_IGNOREES_EXPORTE ? { sens: 'encaissement' } : {}) }])
    expect(alerte).toHaveBeenCalledTimes(1)
    expect(espaces(String(alerte.mock.calls[0][0]))).toContain('1 mouvement écarté : il porte des encaissements de factures.')
    expect(espaces(String(alerte.mock.calls[0][0]))).toContain(`05/06/2026 — VIR GAMMA SANTE F2026-0017 — 120,00 € : ${MOTS('F2026-0017')}`)
  })

  it('la règle qu’on retiendrait depuis une fiche ne compte pas le réservé parmi ceux qu’elle proposera', async () => {
    rendre()
    await ouvrir('VIR GAMMA SANTE ACOMPTE')
    await act(async () => { within(volet()).getByRole('checkbox', { name: /^Retenir : proposer aussi les autres encaissements/ }).click() })
    expect(within(volet()).getByText(/^Aucun autre mouvement à traiter ne le contient pour l’instant/)).toBeTruthy()
  })

  it('les comptes : le réservé se compte à part, avec son total ; jamais parmi les non rapprochés', async () => {
    rendre()
    const ecarts = (await screen.findByRole('heading', { name: 'Écarts à vérifier' })).closest('.card') as HTMLElement
    await waitFor(() => expect(texteDe(ecarts.querySelector('p'))).toContain(
      '3 mouvements bancaires non rapprochés (-95,00 €) · 3 mouvements réservés à des encaissements de factures, à '
      + 'classer par eux (970,00 €) · ',
    ))
  })
})

describe('deux clics, puis trois, dans le même act : un seul envoi par lot', () => {
  for (const fois of [2, 3]) {
    it(`${fois} clics sur chaque lot`, async () => {
      vi.spyOn(window, 'prompt').mockReturnValue('gamma')
      vi.spyOn(window, 'alert').mockImplementation(() => {})
      rendre()
      await cliquer(await lot('Tout rapprocher automatiquement (1)'), fois)
      await waitFor(() => expect(mouvementsEcrits()).toEqual(['m-libre-auto']))
      await cliquer(await lot('Valider et rapprocher cette pièce'), fois)
      await waitFor(() => expect(mouvementsEcrits()).toEqual(['m-libre-auto', 'm-libre-cert']))
      expect(piecesValidees()).toEqual(['p-cert'])
      await cliquer(await lot('Affecter ce mouvement'), fois)
      await waitFor(() => expect(affectes()).toEqual(['m-libre-regle']))
      expect(faux.rpcs.filter((r) => r.nom === 'affecter_mouvements_bancaires')).toHaveLength(1)
      await ouvrir('VIR GAMMA SANTE ACOMPTE')
      await cliquer(within(volet()).getByRole('button', { name: 'Ne jamais comptabiliser ce libellé…' }), fois)
      await waitFor(() => expect(faux.ecritures.filter((e) => e.table === 'regles_bancaires_ignorees')).toHaveLength(1))
      await waitFor(() => expect(mouvementsEcrits()).toEqual(['m-libre-auto', 'm-libre-cert', 'm-libre-regle']))
    })
  }
})

describe('ses ventes facturées lues en partie : aucun lot ne part', () => {
  it('ni le rapprochement automatique, ni la validation en lot, ni les règles, ni « toujours ignorer » ; les comptes le disent', async () => {
    faux.muet = { [`encaissements_factures|${COLONNES_ENCAISSEMENTS_ECRITURES}`]: 1 }
    vi.spyOn(window, 'prompt').mockReturnValue('gamma')
    rendre()
    await screen.findByText(/^Les ventes facturées du dossier n.ont pas pu être lues en entier/)
    // On ne sait pas lesquels sont réservés : les plans d'hier s'affichent, suspendus, et rien ne s'en écarte.
    for (const nom of ['Tout rapprocher automatiquement (2)', 'Valider et rapprocher les 2', 'Affecter les 2']) {
      const bouton = await lot(nom)
      expect(bouton.disabled, nom).toBe(true)
      await cliquer(bouton, 2)
    }
    expect(screen.queryByText(/ — \d+ mouvements? écartés? :/)).toBeNull()
    await ouvrir('VIR GAMMA SANTE ACOMPTE')
    expect(within(volet()).queryByRole('button', { name: 'Ne jamais comptabiliser ce libellé…' })).toBeNull()
    expect(faux.ecritures).toEqual([])
    expect(faux.rpcs).toEqual([])
    const ecarts = screen.getByRole('heading', { name: 'Écarts à vérifier' }).closest('.card') as HTMLElement
    expect(texteDe(ecarts.querySelector('p'))).toContain(
      '6 mouvements bancaires non rapprochés (875,00 €), dont peut-être des mouvements réservés à des encaissements de '
      + 'factures : les ventes facturées du dossier ne sont pas lues en entier',
    )
  })
})

describe('un dossier qui n’a pas basculé : les lots comme hier', () => {
  it('chaque lot prend aussi le mouvement « réservé » — il n’existe pas en base — et aucune carte n’écarte rien', async () => {
    vi.spyOn(window, 'prompt').mockReturnValue('gamma')
    vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre(false)
    const ecarts = (await screen.findByRole('heading', { name: 'Écarts à vérifier' })).closest('.card') as HTMLElement
    await waitFor(() => expect(texteDe(ecarts.querySelector('p'))).toContain('6 mouvements bancaires non rapprochés (875,00 €) · '))
    expect(screen.queryByText(/ — \d+ mouvements? écartés? :/)).toBeNull()
    await cliquer(await lot('Tout rapprocher automatiquement (2)'), 1)
    await waitFor(() => expect([...mouvementsEcrits()].sort()).toEqual(['m-libre-auto', 'm-res-auto']))
    faux.ecritures = []
    await cliquer(await lot('Valider et rapprocher les 2'), 1)
    await waitFor(() => expect([...mouvementsEcrits()].sort()).toEqual(['m-libre-cert', 'm-res-cert']))
    await cliquer(await lot('Affecter les 2'), 1)
    await waitFor(() => expect([...affectes()].sort()).toEqual(['m-libre-regle', 'm-res-regle']))
  })

  it('la règle « toujours ignorer » emporte tous les mouvements qu’elle reconnaît, sans rien dire de plus', async () => {
    vi.spyOn(window, 'prompt').mockReturnValue('gamma')
    // La confirmation qui nomme l'autre mouvement déjà importé que la règle ignore (vague du 26/12/2026), acceptée.
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre(false)
    await ouvrir('VIR GAMMA SANTE ACOMPTE')
    await cliquer(within(volet()).getByRole('button', { name: 'Ne jamais comptabiliser ce libellé…' }), 1)
    await waitFor(() => expect([...mouvementsEcrits()].sort()).toEqual(['m-libre-regle', 'm-res-regle']))
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(alerte).not.toHaveBeenCalled()
  })
})

// LE VERSEMENT D'ESPÈCES HORS DES LOTS (ligne 26.6, étape C3b ; conception, § 4 a), le drapeau levé : dans un dossier qui tient
// une caisse, un crédit dont le libellé dit un versement d'espèces n'entre dans aucun lot — une règle « gamma » le rangerait en
// recette, et la caisse a déjà compté ces espèces. La carte du lot le dit. La caisse absente, ou sans opération, les lots
// comme hier. Des jeux FICTIFS.
describe('un dossier qui tient une caisse : un versement d’espèces n’entre dans aucun lot', () => {
  const VERSEMENT = mouvement({ id: 'm-vrst', date: '2026-06-08', montant: 300, libelle: 'VERSEMENT ESPECES GAMMA' })
  const APPORT = {
    id: 'oa', dossier_id: D, genre: 'apport', date: '2026-06-01', montant: 300, categorie_id: null, taux_tva: null,
    encaissements_du_jour: null, piece_id: null, origine: 'cabinet', remplace_id: null, cree_le: '2026-06-01T18:00:00Z', cree_par: 'u',
    retire_le: null, retire_par: null,
  }
  const avecLeVersement = () => { faux.parTable.lignes_bancaires = [...faux.parTable.lignes_bancaires, VERSEMENT as unknown as Record<string, unknown>] }

  it('l’affectation par les règles l’écarte, et sa carte dit pourquoi', async () => {
    avecLeVersement()
    caisseDuTest.lecture = (dossierId) => ({ dossierId, enBase: true, lignes: [APPORT], complete: true, motif: null })
    rendre(false)
    const bouton = await lot('Affecter les 2')
    const ecart = ecartDe('Affectation par les règles')
    expect(texteDe(ecart.querySelector('summary'))).toBe(
      'Affectation par les règles — 1 mouvement écarté : 1 a un libellé de versement d’espèces, à classer sur la caisse depuis sa fiche.',
    )
    expect(texteDe(ecart.querySelector('li'))).toContain('08/06/2026 — VERSEMENT ESPECES GAMMA — 300,00 € : son libellé dit un versement d’espèces')
    await cliquer(bouton, 1)
    await waitFor(() => expect([...affectes()].sort()).toEqual(['m-libre-regle', 'm-res-regle']))
  })

  it('NEUTRE : la caisse absente (le drapeau baissé), ou sans opération vivante — le lot le prend, comme hier', async () => {
    for (const lecture of [null, (dossierId: string) => ({ dossierId, enBase: true, lignes: [{ ...APPORT, retire_le: '2026-06-02T10:00:00Z' }], complete: true, motif: null })]) {
      poser()
      avecLeVersement()
      caisseDuTest.lecture = lecture
      const { unmount } = rendre(false)
      await cliquer(await lot('Affecter les 3'), 1)
      await waitFor(() => expect([...affectes()].sort()).toEqual(['m-libre-regle', 'm-res-regle', 'm-vrst']))
      expect(screen.queryByText(/versement d’espèces/)).toBeNull()
      unmount()
    }
  })

  // C6-Q1 (réponse du cabinet du 31/10/2026) : un dossier basculé sans aucune opération de caisse la tient dès qu'un encaissement
  // en espèces d'une de ses factures sources y entre — sans mouvement, ni retiré. F2026-0018, 40 € reçus en espèces.
  const especesDeF5 = (o: Record<string, unknown> = {}) => {
    faux.parTable.factures_emises = [...faux.parTable.factures_emises, facture('f5', 'F2026-0018', 40)]
    faux.parTable.facture_lignes = [...faux.parTable.facture_lignes, {
      id: 'fl5', facture_id: 'f5', ordre: 1, designation: 'Prestation fictive', quantite: 1, prix_unitaire_ht: 40, taux_tva: 0, remise_centimes: null,
    }]
    faux.parTable.encaissements_factures = [...faux.parTable.encaissements_factures, {
      ...encaissement('e5', 'f5', 40, 'aucun'), ligne_bancaire_id: null, moyen: 'especes', ...o,
    }]
    faux.parTable.encaissements_factures_taux = [...faux.parTable.encaissements_factures_taux, { encaissement_id: 'e5', dossier_id: D, taux: 0, montant: 40 }]
  }
  const caisseSansOperation = (dossierId: string) => ({ dossierId, enBase: true, lignes: [], complete: true, motif: null })

  it('C6-Q1 : un dossier basculé sans opération, où les espèces d’une facture source entrent, l’écarte aussi', async () => {
    avecLeVersement()
    especesDeF5()
    caisseDuTest.lecture = caisseSansOperation
    rendre()
    const bouton = await lot('Affecter ce mouvement')
    expect(texteDe(ecartDe('Affectation par les règles').querySelector('summary'))).toBe(
      'Affectation par les règles — 2 mouvements écartés : 1 a un libellé de versement d’espèces, à classer sur la caisse depuis sa '
      + 'fiche ; 1 autre porte des encaissements de factures, ou une vente facturée le justifie peut-être.',
    )
    await cliquer(bouton, 1)
    await waitFor(() => expect(affectes()).toEqual(['m-libre-regle']))
  })

  it('C6-Q1, NEUTRE : les espèces retirées, aucune caisse — le lot prend le versement, comme hier', async () => {
    avecLeVersement()
    especesDeF5({ retire_le: '2026-06-04T10:00:00Z' })
    caisseDuTest.lecture = caisseSansOperation
    rendre()
    await cliquer(await lot('Affecter les 2'), 1)
    await waitFor(() => expect([...affectes()].sort()).toEqual(['m-libre-regle', 'm-vrst']))
    expect(screen.queryByText(/versement d’espèces/)).toBeNull()
  })

  // LA RELECTURE DU 31/10/2026 : le praticien arrive avec 300 € de caisse dans sa balance ; le cabinet importe le relevé avant
  // de saisir le brouillard. Aucune opération, rien de basculé : le dossier tient une caisse, et la règle « gamma » ne range pas
  // le versement en recette — les recettes du brouillard compteront ces espèces. Hier, le lot le prenait.
  const repriseDe = (montant: number, compte = PLAN_PAR_DEFAUT.caisse) => {
    faux.parTable.a_nouveaux = [{
      id: 'an1', dossier_id: D, date: '2026-01-01', compte, compte_origine: compte.slice(0, 3), libelle: 'Reprise', sens: 'debit',
      montant, source_nom: 'balance.csv', source_empreinte: 'x', created_at: '2026-01-01T00:00:00Z', compte_lib: null, ecriture_lib: null,
    }]
  }

  it('la relecture : sans opération, la caisse reprise dans la balance l’écarte aussi', async () => {
    avecLeVersement()
    repriseDe(300)
    caisseDuTest.lecture = caisseSansOperation
    rendre(false)
    const bouton = await lot('Affecter les 2')
    expect(texteDe(ecartDe('Affectation par les règles').querySelector('summary'))).toBe(
      'Affectation par les règles — 1 mouvement écarté : 1 a un libellé de versement d’espèces, à classer sur la caisse depuis sa fiche.',
    )
    await cliquer(bouton, 1)
    await waitFor(() => expect([...affectes()].sort()).toEqual(['m-libre-regle', 'm-res-regle']))
  })

  it('la relecture, NEUTRE : une reprise sans espèces (la banque seule), le lot prend le versement, comme hier', async () => {
    avecLeVersement()
    repriseDe(300, '512000')
    caisseDuTest.lecture = caisseSansOperation
    rendre(false)
    await cliquer(await lot('Affecter les 3'), 1)
    await waitFor(() => expect([...affectes()].sort()).toEqual(['m-libre-regle', 'm-res-regle', 'm-vrst']))
    expect(screen.queryByText(/versement d’espèces/)).toBeNull()
  })
})
