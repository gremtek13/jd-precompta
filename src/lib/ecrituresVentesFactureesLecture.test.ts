import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { EncaissementDesEcritures, FactureDesEcritures, MouvementDesEcritures } from './ecrituresVentesFactureesEcran'
import {
  lireLesEcrituresDesVentes, lireLesSourcesDesEcrituresDeVente, type LectureSourcesDesEcrituresDeVente,
} from './ecrituresVentesFactureesLecture'
import type { LigneDeFacture } from './encaissementsFactures'
import type { PartVendue } from './ventesFacturees'

// LA LECTURE DES VENTES FACTURÉES QUE L'ONGLET ÉCRITURES ÉCRIT (lib/ecrituresVentesFactureesLecture.ts, chantier EC-Q3,
// étape VF4c1) : six collections — les exemplaires des factures depuis l'étape VF5h —, chacune EN ENTIER — ou rien ne se
// décide, et l'état dit pourquoi ; la pagination d'un
// serveur qui rend moins qu'on ne demande ; une ligne d'un autre dossier. Le faux client est celui du test de
// lib/ventesFactureesLecture.ts : il APPLIQUE les filtres (src/test/filtresPostgrest.ts), la jointure de `facture_lignes`
// comprise, ne rend que les colonnes demandées, et peut plafonner chaque réponse. Données FICTIVES.
const faux = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  plafond: Infinity,
  muetApres: {} as Record<string, number>,
  refus: {} as Record<string, string>,
  fuite: {} as Record<string, boolean>,
  leve: false,
  demandes: [] as string[],
  tranches: 0,
}))

// Le drapeau des factures reprises (étape A8c3), joué dans ses deux états par un accesseur : baissé par défaut, les six
// collections d'hier ; levé, les reprises en plus (le bloc à part, plus bas).
const drapeau = vi.hoisted(() => ({ reprises: false, comptes: true }))
vi.mock('./facturesImportees', () => ({ get FACTURES_IMPORTEES_PREVUES() { return drapeau.reprises } }))
// Le drapeau des comptes bancaires (MCB), LEVÉ depuis le 27/11/2026 (MCB5g en production) : levé par défaut, les mouvements se
// lisent avec leur compte bancaire ; baissé, l'état d'avant, que le premier contrôle rejoue aussi.
vi.mock('./comptesBancaires', async (importOriginal) => {
  const reel = await importOriginal<typeof import('./comptesBancaires')>()
  return { ...reel, get COMPTES_BANCAIRES_PREVUS() { return drapeau.comptes } }
})

vi.mock('./supabase', async () => {
  const { filtrer, predicatEq, predicatNot } = await import('../test/filtresPostgrest')
  return {
    supabase: {
      from: (table: string) => {
        if (faux.leve) throw new Error('client indisponible')
        if (!(table in faux.tables)) throw new Error(`Table non attendue dans ce test : ${table}`)
        const predicats: ((l: Record<string, unknown>) => boolean)[] = []
        let colonnes: string[] = []
        const q: Record<string, unknown> = {
          select: (liste: string, options: { count?: string }) => {
            if (options?.count !== 'exact') throw new Error('une lecture de collection annonce son compte')
            colonnes = liste.replace(/[a-z_]+!inner\([^)]*\)/g, '').split(',').map((x) => x.trim()).filter(Boolean)
            faux.demandes.push(`${table}: ${liste}`)
            return q
          },
          eq: (c: string, v: unknown) => {
            if (faux.fuite[table] && (c === 'dossier_id' || c === 'factures_emises.dossier_id')) return q
            if (c.startsWith('factures_emises.')) {
              const champ = c.slice('factures_emises.'.length)
              predicats.push((l) => faux.tables.factures_emises.find((f) => f.id === l.facture_id)?.[champ] === v)
            } else {
              predicats.push(predicatEq(c, v))
            }
            return q
          },
          not: (c: string, operateur: string, v: unknown) => {
            predicats.push(predicatNot(c, operateur, v))
            return q
          },
          // Le lien actif d'une pièce citée par une facture reprise (A8c4) : `retire_le` nul.
          is: (c: string, v: unknown) => {
            predicats.push((l) => (l[c] ?? null) === v)
            return q
          },
          order: () => q,
          range: async (debut: number, fin: number) => {
            faux.tranches++
            if (faux.refus[table]) return { data: null, error: { message: faux.refus[table] }, count: null }
            const toutes = filtrer(faux.tables[table], predicats)
            const rendu = toutes
              .slice(debut, Math.min(fin + 1, debut + faux.plafond, faux.muetApres[table] ?? Infinity))
              .map((l) => {
                // `*` : la ligne entière (le brouillon, étape VF4c3).
                const projetee: Record<string, unknown> = colonnes.includes('*') ? { ...l } : Object.fromEntries(colonnes.map((k) => [k, l[k]]))
                if (table === 'facture_lignes') {
                  const f = faux.tables.factures_emises.find((x) => x.id === l.facture_id)
                  projetee.factures_emises = f ? { dossier_id: f.dossier_id, source_de_la_vente: f.source_de_la_vente } : null
                }
                return projetee
              })
            return { data: rendu, error: null, count: toutes.length }
          },
        }
        return q
      },
    },
  }
})

const facture = (o: Partial<FactureDesEcritures> = {}): FactureDesEcritures => ({
  id: 'f1', dossier_id: 'd1', statut: 'validee', type: 'facture', numero: 'F2027-0001', date_emission: '2027-01-10',
  tiers_nom: 'Client fictif', tiers_siret: null, facture_origine_id: null, source_de_la_vente: true, nature_operation: 'services',
  option_debits: false, date_prestation: null, montant_ttc: 120, ...o,
})
const ligne = (o: Partial<LigneDeFacture & { id: string }> = {}) => ({
  id: 'l1', facture_id: 'f1', ordre: 1, designation: 'Prestation fictive', quantite: 1, prix_unitaire_ht: 100, taux_tva: 20, remise_centimes: null, ...o,
})
const encaissement = (o: Partial<EncaissementDesEcritures> = {}): EncaissementDesEcritures => ({
  id: 'e1', dossier_id: 'd1', facture_id: 'f1', date_encaissement: '2027-02-01', montant: 120, moyen: 'compensation',
  ligne_bancaire_id: null, annule_id: null, cree_le: '2027-02-01T10:00:00Z', retire_le: null, compte_contrepartie: '467100',
  cree_par: null, ...o,
})
const part = (o: Partial<PartVendue> = {}): PartVendue => ({ encaissement_id: 'e1', dossier_id: 'd1', taux: 20, montant: 120, ...o })
const mouvement = (o: Partial<MouvementDesEcritures> = {}): MouvementDesEcritures => ({
  id: 'm1', dossier_id: 'd1', date: '2027-02-03', montant: 120, libelle: 'VIR FICTIF', source_fichier: 'releve.csv',
  encaissements_de_factures: false, statut: 'non_rapprochee', piece_id: null, cotisation_id: null, categorie_id: null,
  emprunt_id: null, compte_bilan: null, declaration_tva_id: null, ventilee: false, reglement_groupe: false,
  prelevement_personnel: false, ...o,
})

const TABLES = [
  'factures_emises', 'facture_lignes', 'encaissements_factures', 'encaissements_factures_taux', 'lignes_bancaires', 'pieces',
] as const

beforeEach(() => {
  drapeau.reprises = false
  drapeau.comptes = true
  faux.plafond = Infinity
  faux.muetApres = {}
  faux.refus = {}
  faux.fuite = {}
  faux.leve = false
  faux.demandes = []
  faux.tranches = 0
  faux.tables = {
    factures_emises: [
      facture(),
      // Une facture d'avant la bascule, et un brouillon : lus aussi — les refus les disent « non source », « introuvable ».
      facture({ id: 'f-hier', numero: 'F2026-0100', source_de_la_vente: false }),
      facture({ id: 'f-brouillon', statut: 'brouillon', numero: null, source_de_la_vente: false }),
      facture({ id: 'f-d2', dossier_id: 'd2', numero: 'F2027-0900' }),
    ],
    facture_lignes: [ligne(), ligne({ id: 'l-hier', facture_id: 'f-hier' }), ligne({ id: 'l-d2', facture_id: 'f-d2' })],
    encaissements_factures: [
      encaissement(),
      encaissement({ id: 'e2', moyen: 'virement', ligne_bancaire_id: 'm1', compte_contrepartie: null, retire_le: '2027-02-04T10:00:00Z' }),
      encaissement({ id: 'e-d2', dossier_id: 'd2', facture_id: 'f-d2' }),
    ],
    encaissements_factures_taux: [part(), part({ encaissement_id: 'e2' }), part({ encaissement_id: 'e-d2', dossier_id: 'd2' })],
    lignes_bancaires: [mouvement(), mouvement({ id: 'm2', date: '2027-03-01', montant: -40 }), mouvement({ id: 'm-d2', dossier_id: 'd2' })],
    // Les pièces désignées (étape VF5h) : l'exemplaire de la facture d'avant, lu ; une pièce que rien ne désigne, non ; celui
    // d'un autre dossier, non plus.
    pieces: [
      { id: 'p-hier', dossier_id: 'd1', facture_id: 'f-hier', statut: 'a_valider', type_piece: 'vente', nom_fichier: 'hier.pdf' },
      { id: 'p-libre', dossier_id: 'd1', facture_id: null, statut: 'validee', type_piece: 'achat', nom_fichier: 'libre.pdf' },
      { id: 'p-d2', dossier_id: 'd2', facture_id: 'f-d2', statut: 'validee', type_piece: 'vente', nom_fichier: 'd2.pdf' },
    ],
    // Le brouillon entier, que l'onglet TVA lit avec les sources (étape VF4c3) : une ligne d'une vente facturée, une ligne
    // d'une pièce, et une ligne d'un autre dossier.
    ecritures_brouillon: [
      { id: 'b1', dossier_id: 'd1', encaissement_id: 'e1', facture_id: null, piece_id: null, date: '2027-02-01', compte: '445710', sens: 'credit', montant: 20, statut: 'proposee' },
      { id: 'b2', dossier_id: 'd1', encaissement_id: null, facture_id: null, piece_id: 'p1', date: '2027-01-15', compte: '606100', sens: 'debit', montant: 30, statut: 'proposee' },
      { id: 'b-d2', dossier_id: 'd2', encaissement_id: 'e-d2', facture_id: null, piece_id: null, date: '2027-02-01', compte: '445710', sens: 'credit', montant: 20, statut: 'proposee' },
    ],
    // Les reprises (étape A8c3) : aucune par défaut ; le bloc des reprises les pose.
    factures_importees: [],
    // Les liens des pièces citées par une facture reprise (A8c4) : aucun par défaut.
    pieces_des_factures_reprises: [],
  }
})

const lue = (l: LectureSourcesDesEcrituresDeVente) => {
  if (l.etat !== 'lue') throw new Error(`lecture incomplète : ${l.motif}`)
  return l.sources
}

describe('lireLesSourcesDesEcrituresDeVente', () => {
  it.each([true, false])('lit les six collections du dossier, réduites à leurs colonnes : toutes ses factures, tout son registre, tout son relevé (drapeau des comptes bancaires levé : %s)', async (comptes) => {
    drapeau.comptes = comptes
    const s = lue(await lireLesSourcesDesEcrituresDeVente('d1'))
    expect(s.dossierId).toBe('d1')
    expect(s.factures.map((f) => f.id)).toEqual(['f1', 'f-hier', 'f-brouillon'])
    expect(s.factures[0]).toEqual(facture())
    // Les lignes des seules factures sources.
    expect(s.lignes).toEqual([{ facture_id: 'f1', ordre: 1, designation: 'Prestation fictive', quantite: 1, prix_unitaire_ht: 100, taux_tva: 20, remise_centimes: null }])
    // Le registre entier, retirés compris, avec le compte de contrepartie.
    expect(s.encaissements.map((e) => [e.id, e.compte_contrepartie, e.retire_le])).toEqual([
      ['e1', '467100', null], ['e2', null, '2027-02-04T10:00:00Z'],
    ])
    expect(s.parts.map((p) => p.encaissement_id)).toEqual(['e1', 'e2'])
    // Tous les mouvements du dossier, avec ce qui les classe.
    expect(s.mouvements).toEqual([mouvement(), mouvement({ id: 'm2', date: '2027-03-01', montant: -40 })])
    // Les pièces désignées du dossier, validées ou non — c'est le module qui juge l'exemplaire unique et validé.
    expect(s.exemplaires).toEqual([{ id: 'p-hier', dossier_id: 'd1', facture_id: 'f-hier', statut: 'a_valider', type_piece: 'vente' }])
    expect(faux.demandes).toEqual([
      'factures_emises: id, dossier_id, statut, type, numero, date_emission, tiers_nom, tiers_siret, facture_origine_id, source_de_la_vente, nature_operation, option_debits, date_prestation, montant_ttc',
      // La remise d’une ligne, nommée depuis la 42 en production (311, `REMISES_DES_LIGNES_PREVUES` levé).
      'facture_lignes: id, facture_id, ordre, designation, quantite, prix_unitaire_ht, taux_tva, remise_centimes, factures_emises!facture_lignes_facture_id_fkey!inner(dossier_id, source_de_la_vente)',
      'encaissements_factures: id, dossier_id, facture_id, date_encaissement, montant, moyen, ligne_bancaire_id, annule_id, cree_le, retire_le, compte_contrepartie, cree_par',
      'encaissements_factures_taux: encaissement_id, dossier_id, taux, montant',
      // Le compte bancaire de chaque mouvement, le drapeau levé seulement (MCB5 : la jambe de banque au 512 de son compte).
      `lignes_bancaires: id, dossier_id, date, montant, libelle, source_fichier, encaissements_de_factures, statut, piece_id, cotisation_id, categorie_id, emprunt_id, compte_bilan, declaration_tva_id, ventilee, reglement_groupe, prelevement_personnel${comptes ? ', compte_bancaire_id' : ''}`,
      'pieces: id, dossier_id, facture_id, statut, type_piece',
    ])
  })

  it('pagine : un serveur qui rend une ligne par réponse rend les mêmes lignes, en plus de tranches', async () => {
    const entiere = lue(await lireLesSourcesDesEcrituresDeVente('d1'))
    const tranchesEntieres = faux.tranches
    faux.tranches = 0
    faux.plafond = 1
    expect(lue(await lireLesSourcesDesEcrituresDeVente('d1'))).toEqual(entiere)
    expect(faux.tranches).toBeGreaterThan(tranchesEntieres)
  })

  it('une lecture partielle, de n’importe laquelle des six, et RIEN ne se rend : l’état dit laquelle', async () => {
    const noms: Record<(typeof TABLES)[number], string> = {
      factures_emises: 'les factures du dossier', facture_lignes: 'les lignes des factures sources',
      encaissements_factures: 'les encaissements', encaissements_factures_taux: 'leurs parts par taux',
      lignes_bancaires: 'les mouvements du relevé', pieces: 'les exemplaires des factures',
    }
    for (const table of TABLES) {
      faux.muetApres = { [table]: 0 }
      const l = await lireLesSourcesDesEcrituresDeVente('d1')
      expect(l, table).toEqual({ dossierId: 'd1', etat: 'incomplete', motif: expect.stringContaining(noms[table]) })
      expect(l.etat === 'incomplete' && l.motif, table).toMatch(/0 ligne lue sur \d annoncées?/)
    }
  })

  it('une lecture refusée, de n’importe laquelle des six, rend l’état incomplet avec le refus', async () => {
    for (const table of TABLES) {
      faux.refus = { [table]: 'permission refusée' }
      const l = await lireLesSourcesDesEcrituresDeVente('d1')
      expect(l.etat, table).toBe('incomplete')
      expect(l.etat === 'incomplete' && l.motif, table).toContain('permission refusée')
    }
  })

  it('une ligne d’un autre dossier, rendue par une lecture qui fuit, rend l’état incomplet', async () => {
    for (const table of TABLES) {
      faux.fuite = { [table]: true }
      const l = await lireLesSourcesDesEcrituresDeVente('d1')
      expect(l, table).toEqual({ dossierId: 'd1', etat: 'incomplete', motif: expect.stringContaining("n'est pas de ce dossier") })
    }
  })

  it('un client qui lève ne fait pas rejeter la lecture : l’état le dit', async () => {
    faux.leve = true
    await expect(lireLesSourcesDesEcrituresDeVente('d1')).resolves.toEqual({ dossierId: 'd1', etat: 'incomplete', motif: 'client indisponible' })
  })

  it('un autre dossier lit ses lignes à lui', async () => {
    const s = lue(await lireLesSourcesDesEcrituresDeVente('d2'))
    expect(s.factures.map((f) => f.id)).toEqual(['f-d2'])
    expect(s.encaissements.map((e) => e.id)).toEqual(['e-d2'])
    expect(s.mouvements.map((m) => m.id)).toEqual(['m-d2'])
    expect(s.exemplaires.map((p) => p.id)).toEqual(['p-d2'])
  })
})

// LES SOURCES ET LE BROUILLON ENTIER, LUS ENSEMBLE (étape VF4c3) : ce que l'onglet TVA confronte avant de liquider la TVA d'une
// période qui porte une vente facturée. Tout ou rien, comme les sources ; chaque ligne du brouillon confrontée au dossier.
describe('lireLesEcrituresDesVentes', () => {
  it('lit les sources et le brouillon entier du dossier, et rien d’un autre', async () => {
    const l = await lireLesEcrituresDesVentes('d1')
    if (l.etat !== 'lue') throw new Error(l.motif)
    expect(l.sources).toEqual(lue(await lireLesSourcesDesEcrituresDeVente('d1')))
    expect(l.brouillon.map((b) => b.id)).toEqual(['b1', 'b2'])
    expect(faux.demandes).toContain('ecritures_brouillon: *')
  })

  it('le brouillon lu en partie, refusé, ou qui fuit : RIEN ne se rend, et l’état dit pourquoi', async () => {
    faux.muetApres = { ecritures_brouillon: 1 }
    expect(await lireLesEcrituresDesVentes('d1')).toEqual({
      dossierId: 'd1', etat: 'incomplete', motif: expect.stringMatching(/^le brouillon : 1 ligne lue sur 2 annoncées/),
    })
    faux.muetApres = {}
    faux.refus = { ecritures_brouillon: 'permission refusée' }
    const refusee = await lireLesEcrituresDesVentes('d1')
    expect(refusee.etat === 'incomplete' && refusee.motif).toMatch(/^le brouillon : .*permission refusée/)
    faux.refus = {}
    faux.fuite = { ecritures_brouillon: true }
    expect(await lireLesEcrituresDesVentes('d1')).toEqual({
      dossierId: 'd1', etat: 'incomplete', motif: "le brouillon : une ligne rendue n'est pas de ce dossier",
    })
  })

  it('une source lue en partie : son motif, et le brouillon seul ne se rend pas', async () => {
    for (const table of TABLES) {
      faux.muetApres = { [table]: 0 }
      const l = await lireLesEcrituresDesVentes('d1')
      expect(l.etat, table).toBe('incomplete')
      expect(l.etat === 'incomplete' && l.motif, table).not.toMatch(/^le brouillon/)
    }
  })

  it('un client qui lève ne fait pas rejeter la lecture', async () => {
    faux.leve = true
    await expect(lireLesEcrituresDesVentes('d1')).resolves.toMatchObject({ dossierId: 'd1', etat: 'incomplete' })
  })
})

// LES FACTURES REPRISES (étape A8c3) : le drapeau levé, la lecture des sources des écritures lit aussi les reprises du
// dossier — sa ligne de `factures_importees` par document repris, avec la TVA déclarée du document —, par la lecture des
// moteurs (`lireLesReprisesDuDossier`), APRÈS les six autres et tout ou rien comme elles. Le drapeau baissé, elle ne les
// demande pas : la table n'existerait pas.
describe('les reprises du dossier, dans les deux états de `FACTURES_IMPORTEES_PREVUES`', () => {
  const poserUneReprise = () => {
    faux.tables.factures_emises.push(
      { ...facture({ id: 'r1', numero: 'FA-2026-118', date_emission: '2026-11-20', montant_ttc: 36.04 }), statut: 'importee', montant_tva: 6.01 },
      { ...facture({ id: 'r-d2', dossier_id: 'd2', numero: 'FA-2026-900' }), statut: 'importee', montant_tva: 20 },
    )
    faux.tables.factures_importees = [
      { facture_id: 'r1', dossier_id: 'd1', origine_id: null, encaisse_par_taux: [{ taux: 20, encaisse: 10 }], numero_d_origine: 'ignoré' },
      { facture_id: 'r-d2', dossier_id: 'd2', origine_id: null, encaisse_par_taux: [] },
    ]
  }

  it('baissé : aucune reprise demandée, la liste vide', async () => {
    poserUneReprise()
    const s = lue(await lireLesSourcesDesEcrituresDeVente('d1'))
    expect(s.reprises).toEqual([])
    expect(faux.demandes.some((d) => d.startsWith('factures_importees'))).toBe(false)
    expect(faux.demandes).toHaveLength(6)
  })

  it('levé : les reprises du dossier, chacune avec la TVA déclarée de son document, et rien d’un autre dossier', async () => {
    drapeau.reprises = true
    poserUneReprise()
    const s = lue(await lireLesSourcesDesEcrituresDeVente('d1'))
    expect(s.reprises).toEqual([
      { facture_id: 'r1', dossier_id: 'd1', origine_id: null, encaisse_par_taux: [{ taux: 20, encaisse: 10 }], montant_tva: 6.01 },
    ])
    expect(faux.demandes.slice(6)).toEqual([
      'factures_importees: facture_id, dossier_id, origine_id, encaisse_par_taux',
      'factures_emises: id, dossier_id, montant_tva',
      // Une reprise lue, les liens de ses pièces citées aussi (A8c4) : aucun ici.
      'pieces_des_factures_reprises: id, dossier_id, piece_id',
    ])
    expect([...s.piecesCitees]).toEqual([])
    expect(lue(await lireLesSourcesDesEcrituresDeVente('d2')).reprises.map((r) => r.facture_id)).toEqual(['r-d2'])
    // La lecture des sources et du brouillon ensemble les rend aussi.
    const l = await lireLesEcrituresDesVentes('d1')
    expect(l.etat === 'lue' && l.sources.reprises.map((r) => r.facture_id)).toEqual(['r1'])
  })

  it('levé : une session qui ne lit pas la table (A8C-Q1) reçoit zéro ligne — la liste vide, que la composition DIT écartée', async () => {
    drapeau.reprises = true
    poserUneReprise()
    faux.tables.factures_importees = []
    expect(lue(await lireLesSourcesDesEcrituresDeVente('d1')).reprises).toEqual([])
  })

  it('levé : une reprise lue en partie, refusée, qui fuit, ou sans sa TVA déclarée — RIEN ne se rend, l’état dit pourquoi', async () => {
    drapeau.reprises = true
    poserUneReprise()
    faux.muetApres = { factures_importees: 0 }
    expect(await lireLesSourcesDesEcrituresDeVente('d1'))
      .toEqual({ dossierId: 'd1', etat: 'incomplete', motif: expect.stringContaining('les factures reprises') })
    faux.muetApres = {}
    faux.refus = { factures_importees: 'permission refusée' }
    expect(await lireLesSourcesDesEcrituresDeVente('d1'))
      .toEqual({ dossierId: 'd1', etat: 'incomplete', motif: expect.stringContaining('permission refusée') })
    faux.refus = {}
    faux.fuite = { factures_importees: true }
    expect(await lireLesSourcesDesEcrituresDeVente('d1'))
      .toEqual({ dossierId: 'd1', etat: 'incomplete', motif: expect.stringContaining("n'est pas de ce dossier") })
    faux.fuite = {}
    faux.tables.factures_emises = faux.tables.factures_emises.filter((f) => f.id !== 'r1')
    expect(await lireLesSourcesDesEcrituresDeVente('d1'))
      .toEqual({ dossierId: 'd1', etat: 'incomplete', motif: expect.stringContaining("une facture reprise n'est pas lue en entier") })
  })
})
