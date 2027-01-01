import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fixerLaDateDeReprise, importerLeLot, lireLEtatDeLImport, retirerLImport } from './importDesFacturesLecture'
import type { FichierLu, LotPret } from './importDesFacturesVue'

// CE QUE L'ÉCRAN D'IMPORT DES FACTURES REPRISES LIT ET ÉCRIT (A8d2b). Ce que ces cas gardent : l'état de SON dossier, ses
// factures, ses lots et leurs factures reprises lus EN ENTIER (une lecture partielle, refusée, d'un autre dossier ou qui
// lève tombe « illisible », sans jamais rejeter) ; les gestes passent par leurs fonctions seules, sans original quand les
// originaux ne se déposent pas, et rendent le refus de la base. Données FICTIVES.

const faux = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  refus: null as string | null,
  leve: false,
  muetApres: Infinity,
  rpc: [] as { nom: string; args: Record<string, unknown> }[],
  rendu: { data: null as unknown, error: null as { message: string } | null },
  depots: [] as string[],
  retires: [] as string[][],
  // Le n-ième dépôt (à partir de 1) que le stockage laisse sans réponse ; 0 : aucun.
  envoiCoupe: 0,
}))

vi.mock('./supabase', async () => {
  const { filtrer, predicatEq } = await import('../test/filtresPostgrest')
  return {
    supabase: {
      rpc: (nom: string, args: Record<string, unknown>) => { faux.rpc.push({ nom, args }); return Promise.resolve(faux.rendu) },
      storage: { from: () => ({ upload: (chemin: string) => { faux.depots.push(chemin); return Promise.resolve({ error: faux.depots.length === faux.envoiCoupe ? { message: 'TypeError: Failed to fetch' } : null }) }, remove: (chemins: string[]) => { faux.retires.push(chemins); return Promise.resolve({ data: chemins.map((name) => ({ name })), error: null }) } }) },
      from: (table: string) => {
        const predicats: ((l: Record<string, unknown>) => boolean)[] = []
        let debut = 0
        let fin = Number.MAX_SAFE_INTEGER
        const lignes = () => filtrer(faux.tables[table] ?? [], predicats)
        const c: Record<string, unknown> = {}
        Object.assign(c, {
          select: () => c,
          eq: (k: string, v: unknown) => { predicats.push(predicatEq(k, v)); return c },
          order: () => c,
          range: (d: number, f: number) => { debut = d; fin = f; return c },
          maybeSingle: () => {
            if (faux.leve) return Promise.reject(new Error('réseau coupé'))
            return Promise.resolve({ data: lignes()[0] ?? null, error: faux.refus ? { message: faux.refus } : null })
          },
          then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => {
            const toutes = lignes()
            return Promise.resolve({ data: toutes.slice(debut, Math.min(fin + 1, toutes.length, faux.muetApres)), error: null, count: toutes.length })
              .then(suite, echec)
          },
        })
        return c
      },
    },
  }
})

beforeEach(() => {
  faux.refus = null
  faux.leve = false
  faux.muetApres = Infinity
  faux.rpc = []
  faux.depots = []
  faux.retires = []
  faux.envoiCoupe = 0
  faux.rendu = { data: null, error: null }
  faux.tables = {
    dossiers: [
      { id: 'd1', siret: '12345678200017', mode_comptable: 'tresorerie', ventes_par_les_factures: true,
        ventes_par_les_factures_depuis: '2026-11-04T23:30:00Z', reprise_des_factures_le: '2026-11-01' },
      { id: 'd2', siret: null, mode_comptable: 'tresorerie', ventes_par_les_factures: false, ventes_par_les_factures_depuis: null, reprise_des_factures_le: null },
    ],
    factures_emises: [
      { id: 'f1', dossier_id: 'd1', numero: 'FA-1', statut: 'importee', type: 'facture', date_emission: '2025-10-01', montant_ttc: 120 },
      { id: 'f2', dossier_id: 'd1', numero: 'F2026-000000001', statut: 'validee', type: 'facture', date_emission: '2026-11-06', montant_ttc: 50 },
      { id: 'f3', dossier_id: 'd1', numero: null, statut: 'brouillon', type: 'facture', date_emission: null, montant_ttc: null },
      { id: 'f4', dossier_id: 'd1', numero: 'AV-1', statut: 'importee', type: 'avoir', date_emission: '2025-10-05', montant_ttc: -20.5 },
      { id: 'f9', dossier_id: 'd2', numero: 'FA-1', statut: 'importee', type: 'facture', date_emission: '2025-10-01', montant_ttc: 120 },
    ],
    imports_factures: [{ id: 'l1', dossier_id: 'd1', format: 'cii', fichier_sha256: null, importe_le: '2026-11-10T10:00:00Z', nombre_factures: 2 }],
    factures_importees: [
      { facture_id: 'f1', dossier_id: 'd1', import_id: 'l1', rang: 1, fichier_sha256: 'a'.repeat(64), fichier_chemin: 'chemin', encaisse_avant_reprise: 30.25, origine_id: null },
      { facture_id: 'f4', dossier_id: 'd1', import_id: 'l1', rang: 2, fichier_sha256: null, fichier_chemin: null, encaisse_avant_reprise: 0, origine_id: 'f1' },
      { facture_id: 'f9', dossier_id: 'd2', import_id: 'l9', rang: 1, fichier_sha256: null, fichier_chemin: null, encaisse_avant_reprise: 0, origine_id: null },
    ],
  }
})

describe('la lecture de l’état', () => {
  it('rend l’état de SON dossier : la bascule au jour de Paris, le SIREN, les numéros, les reprises, les empreintes, les lots', async () => {
    const l = await lireLEtatDeLImport('d1')
    expect(l).toEqual({ etat: 'lue', lue: {
      dossierId: 'd1', modeComptable: 'tresorerie', bascule: true, basculeLe: '2026-11-05', repriseLe: '2026-11-01', siren: '123456782',
      numeros: ['FA-1', 'F2026-000000001', 'AV-1'], validees: ['F2026-000000001'],
      reprises: [
        { numero: 'FA-1', type: 'facture', date_emission: '2025-10-01', ttc_centimes: 12000, encaisse_centimes: 3025, origine_numero: null },
        { numero: 'AV-1', type: 'avoir', date_emission: '2025-10-05', ttc_centimes: -2050, encaisse_centimes: 0, origine_numero: 'FA-1' },
      ],
      empreintes: ['a'.repeat(64)],
      lots: [{ id: 'l1', format: 'cii', importe_le: '2026-11-10T10:00:00Z', nombre_factures: 2,
        factures: [{ facture_id: 'f1', numero: 'FA-1', rang: 1, fichier_chemin: 'chemin' }, { facture_id: 'f4', numero: 'AV-1', rang: 2, fichier_chemin: null }] }],
    } })
  })
  it('sans bascule, aucun jour de bascule ; sans SIRET, aucun SIREN', async () => {
    const l = await lireLEtatDeLImport('d2')
    expect(l.etat === 'lue' && [l.lue.bascule, l.lue.basculeLe, l.lue.siren, l.lue.lots]).toEqual([false, null, null, []])
  })
  it('tombe « illisible » sans jamais rejeter : refus, réseau, lecture partielle, lot incomplet', async () => {
    faux.refus = 'permission denied'
    expect(await lireLEtatDeLImport('d1')).toMatchObject({ etat: 'illisible', dossierId: 'd1' })
    faux.refus = null
    faux.leve = true
    expect(await lireLEtatDeLImport('d1')).toMatchObject({ etat: 'illisible' })
    faux.leve = false
    faux.muetApres = 1
    expect(await lireLEtatDeLImport('d1')).toMatchObject({ etat: 'illisible', motif: expect.stringMatching(/^les factures du dossier/) })
    faux.muetApres = Infinity
    faux.tables.imports_factures[0].nombre_factures = 3
    expect(await lireLEtatDeLImport('d1')).toMatchObject({ etat: 'illisible', motif: 'un import n’a pas rendu toutes ses factures' })
    faux.tables.imports_factures[0].nombre_factures = 2
    // Un TTC ou un encaissé qui ne s'écrit pas au centime, ou non rendu : l'étape 7 ne se redirait pas juste.
    faux.tables.factures_emises[0].montant_ttc = 120.005
    expect(await lireLEtatDeLImport('d1')).toMatchObject({ etat: 'illisible', motif: expect.stringMatching(/le montant ou l’encaissé/) })
    faux.tables.factures_emises[0].montant_ttc = 120
    delete faux.tables.factures_importees[0].encaisse_avant_reprise
    expect(await lireLEtatDeLImport('d1')).toMatchObject({ etat: 'illisible', motif: expect.stringMatching(/le montant ou l’encaissé/) })
  })
})

const PRET: LotPret = { format: 'cii', factures: [{ cle: 'a', facture: {
  numero: 'FA-2', type: 'facture', date_emission: '2025-10-02', tiers_nom: 'Société fictive', type_client: 'assujetti',
  nature_operation: 'services', option_debits: false, montant_ht: 100, montant_tva: 20, montant_ttc: 120,
  lignes: [{ designation: 'Conseil', quantite: 1, prix_unitaire_ht: 100, taux_tva: 20 }], encaisse_avant_reprise: 0, transmise_par: 'pdf',
} }], noms: ['fa2.xml'] }

const LOT = { id: 'l1', format: 'cii', importe_le: '2026-11-10T10:00:00Z', nombre_factures: 1,
  factures: [{ facture_id: 'f1', numero: 'FA-1', rang: 1, fichier_chemin: 'd1/imports/l1/a.xml' }] }

describe('les gestes', () => {
  it('retirer, originaux prévus : les lignes d’abord, puis l’original — au chef seul ; refusé, rien ne part du stockage', async () => {
    faux.rendu = { data: 1, error: null }
    expect(await retirerLImport('d1', LOT, true, true)).toEqual({ ok: true, message: expect.stringMatching(/^Import retiré : 1 document quitte le dossier\. Son original quitte le stockage/) })
    expect(faux.retires).toEqual([['d1/imports/l1/a.xml']])
    expect(await retirerLImport('d1', LOT, true, false)).toEqual({ ok: true, message: expect.stringMatching(/Son original reste dans le stockage/) })
    expect(faux.retires).toHaveLength(1)
    faux.rendu = { data: null, error: { message: 'La facture reprise FA-1 a un encaissement : son import ne se retire plus.' } }
    expect(await retirerLImport('d1', LOT, true, true)).toEqual({ ok: false, erreur: 'La facture reprise FA-1 a un encaissement : son import ne se retire plus.' })
    expect(faux.retires).toHaveLength(1)
  })

  // sql-10#1 (relecture du 01/01/2027) : un retrait dont la réponse se perd a peut-être été fait ; rien ne se retire du stockage
  // (une issue inconnue), et l'issue rend le lot et le nombre de ses originaux, que l'écran confronte à la liste relue.
  it('retirer, la réponse perdue : « peut-être fait », rien ne part du stockage, le lot et ses originaux rendus', async () => {
    faux.rendu = { data: null, error: { message: 'TypeError: Failed to fetch' } }
    expect(await retirerLImport('d1', LOT, true, true)).toEqual({
      ok: false, coupe: true, lotId: 'l1', deposes: 1,
      erreur: 'La connexion à internet s’est coupée avant la réponse : le retrait est peut-être fait, et son original n’a pas été retiré du stockage. Relisez la liste une fois le réseau revenu, avant de recommencer.',
    })
    expect(faux.retires).toEqual([])
    // Sans original (drapeau baissé ou lot sans fichier) : rien à compter.
    expect(await retirerLImport('d1', LOT, false, true)).toEqual({
      ok: false, coupe: true, lotId: 'l1', deposes: 0,
      erreur: 'La connexion à internet s’est coupée avant la réponse : le retrait est peut-être fait. Relisez la liste une fois le réseau revenu, avant de recommencer.',
    })
  })

  it('importer : la fonction seule, le lot sans fichier ni identifiant quand les originaux ne se déposent pas', async () => {
    faux.rendu = { data: '0b5d0d2e-0000-4000-8000-000000000001', error: null }
    expect(await importerLeLot('d1', PRET, [], false)).toEqual({ ok: true, message: '1 document repris de l’ancien logiciel.' })
    expect(faux.rpc).toEqual([{ nom: 'importer_factures', args: { p_dossier_id: 'd1', p_lot: { format: 'cii' }, p_factures: [PRET.factures[0].facture] } }])
    expect(faux.depots).toEqual([])
  })
  // UN ENVOI COUPÉ AU MILIEU (relecture du 12/12/2026, la règle de l'import en lot) : « un original n'a pas pu se déposer » l'affirmait,
  // alors qu'il a pu arriver. L'original déposé avant lui se retire (aucune ligne ne le désigne) ; le coupé, peut-être arrivé, reste
  // (une issue inconnue), et l'échec le dit ; la base n'est pas appelée.
  it('importer, originaux prévus : un original coupé à l’envoi se dit peut-être arrivé, les précédents se retirent, rien d’importé', async () => {
    const D = '0b5d0d2e-0000-4000-8000-0000000000d1'
    const xml = (n: string) => new File([`<?xml version="1.0"?><rsm:CrossIndustryInvoice>${n}</rsm:CrossIndustryInvoice>`], `${n}.xml`, { type: 'text/xml' })
    const lu = (cle: string, sha: string): FichierLu => ({ cle, nom: `${cle}.xml`, taille: 10, fichier: xml(cle), sha256: sha.repeat(64), lecture: { refus: [] }, original: null })
    const deux: LotPret = { format: 'cii', factures: [PRET.factures[0], { ...PRET.factures[0], cle: 'b' }], noms: ['a.xml', 'b.xml'] }
    faux.envoiCoupe = 2
    const console_ = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(await importerLeLot(D, deux, [lu('a', 'a'), lu('b', 'b')], true)).toEqual({
        ok: false,
        erreur: 'La connexion à internet s’est coupée : rien n’a été importé. Faute de réponse, on ne sait pas si le fichier envoyé est '
          + 'arrivé : s’il l’est, il reste dans le dossier, sans pièce ni document qui le désigne.',
      })
      expect(faux.depots).toHaveLength(2)
      expect(faux.retires).toEqual([[faux.depots[0]]])
      expect(faux.rpc).toEqual([])
    } finally {
      console_.mockRestore()
    }
  })

  // UNE RÉPONSE PERDUE (relecture adverse du câblage, 12/12/2026) : « refusé, aucun de ses fichiers n’est repris » se disait d'un import
  // que la base a peut-être fait, et ses originaux déposés se retiraient sur cette issue inconnue.
  it('importer : la réponse de la base perdue se dit « peut-être fait », et les originaux déposés ne se retirent pas', async () => {
    faux.rendu = { data: null, error: { message: 'TypeError: Load failed' } }
    expect(await importerLeLot('d1', PRET, [], false)).toEqual({
      ok: false, coupe: true,
      erreur: 'La connexion à internet s’est coupée avant la réponse : l’import est peut-être fait. Relisez la liste une fois le réseau revenu, avant de recommencer.',
    })
    const D = '0b5d0d2e-0000-4000-8000-0000000000d1'
    const fichier = new File(['<?xml version="1.0"?><rsm:CrossIndustryInvoice>a</rsm:CrossIndustryInvoice>'], 'a.xml', { type: 'text/xml' })
    const lu: FichierLu = { cle: PRET.factures[0].cle, nom: 'a.xml', taille: 10, fichier, sha256: 'a'.repeat(64), lecture: { refus: [] }, original: null }
    const issue = await importerLeLot(D, PRET, [lu], true)
    // COUP-Q5 : le lot parti et ses originaux déposés, pour que la liste relue dise s'ils restent sans facture.
    expect(issue).toMatchObject({ ok: false, coupe: true, deposes: 1, lotId: expect.stringMatching(/^[0-9a-f-]{36}$/) })
    expect(issue.ok ? '' : issue.erreur).toMatch(/l’import est peut-être fait, et son original envoyé n’a pas été retiré\./)
    expect(faux.depots).toHaveLength(1)
    expect(faux.retires).toEqual([])
  })

  it('importer : le refus de la base est rendu tel quel', async () => {
    faux.rendu = { data: null, error: { message: 'Rang 1 du lot : le numéro FA-2 est déjà celui d’une facture de ce dossier.' } }
    expect(await importerLeLot('d1', PRET, [], false)).toEqual({ ok: false, erreur: 'Rang 1 du lot : le numéro FA-2 est déjà celui d’une facture de ce dossier.' })
  })
  it('retirer et poser la date : leurs fonctions, leurs rendus vérifiés', async () => {
    faux.rendu = { data: 3, error: null }
    expect(await retirerLImport('d1', LOT, false, true)).toEqual({ ok: true, message: 'Import retiré : 3 documents quittent le dossier.' })
    expect(faux.retires).toEqual([])
    faux.rendu = { data: '2026-10-01', error: null }
    expect(await fixerLaDateDeReprise('d1', '2026-10-01')).toEqual({ ok: true, message: 'Date de reprise posée.' })
    faux.rendu = { data: null, error: null }
    expect(await fixerLaDateDeReprise('d1', '2026-10-01')).toMatchObject({ ok: false })
    expect(faux.rpc.map((r) => r.nom)).toEqual(['retirer_import', 'fixer_reprise_des_factures', 'fixer_reprise_des_factures'])
  })
})
