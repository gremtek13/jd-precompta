import { AUCUNE_PIECE_CITEE } from './facturesSources'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LigneDeFacture } from './encaissementsFactures'
import { SANS_ACOMPTE, ventesFacturees, type EncaissementVendu, type FactureVendue, type PartVendue } from './ventesFacturees'
import { lectureDuDossier, lireLesVentesFacturees, type LectureVentesFacturees } from './ventesFactureesLecture'

// LA LECTURE DES VENTES FACTURÉES (lib/ventesFactureesLecture.ts, chantier EC-Q3, étape VF3a) : cinq collections — les
// exemplaires des factures depuis l'étape VF5h, dont la lecture tire ce que les virements mixtes paient —, chacune EN
// ENTIER — ou rien ne se calcule, et l'état dit pourquoi ; la pagination d'un serveur qui rend moins qu'on ne demande ;
// une ligne d'un autre dossier ; un dossier changé en cours de route. Le faux client APPLIQUE les filtres
// (src/test/filtresPostgrest.ts), la jointure de `facture_lignes` comprise, ne rend que les colonnes demandées, et peut
// plafonner chaque réponse comme PostgREST. Données FICTIVES.
const faux = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  // Le plafond du serveur : au plus tant de lignes par réponse, quelle que soit la tranche demandée.
  plafond: Infinity,
  // Lecture partielle : la table cesse de rendre des lignes au-delà de ce rang, en annonçant le vrai total.
  muetApres: {} as Record<string, number>,
  refus: {} as Record<string, string>,
  // Une table qui ignore le filtre du dossier (une fuite que la lecture doit voir).
  fuite: {} as Record<string, boolean>,
  // Un constructeur qui lève.
  leve: false,
  // Les réponses retenues jusqu'à ce que leur dossier soit relâché.
  retenus: {} as Record<string, Promise<void>>,
  demandes: [] as string[],
  tranches: 0,
}))

// Le drapeau de l'acompte d'un devis (étape P5b3), baissé par défaut comme dans src/lib/devis.ts : ses deux états se jouent.
const drapeau = vi.hoisted(() => ({ acomptes: false, reprises: false, remises: false }))
// Le drapeau des factures reprises (étape A8c), baissé comme dans src/lib/facturesImportees.ts : ses deux états se jouent.
vi.mock('./facturesImportees', () => ({ get FACTURES_IMPORTEES_PREVUES() { return drapeau.reprises } }))
// Le drapeau de la remise d'une ligne (RL5), baissé comme dans src/lib/remiseParLigne.ts : ses deux états se jouent.
vi.mock('./remiseParLigne', async (importOriginal) => {
  const vrai = await importOriginal<typeof import('./remiseParLigne')>()
  return { ...vrai, get REMISES_DES_LIGNES_PREVUES() { return drapeau.remises } }
})
vi.mock('./devis', async (importOriginal) => {
  const vrai = await importOriginal<typeof import('./devis')>()
  return { ...vrai, get ACOMPTES_PREVUS() { return drapeau.acomptes } }
})

vi.mock('./supabase', async () => {
  const { filtrer, predicatEq, predicatIn, predicatNot } = await import('../test/filtresPostgrest')
  return {
    supabase: {
      from: (table: string) => {
        if (faux.leve) throw new Error('client indisponible')
        if (!(table in faux.tables)) throw new Error(`Table non attendue dans ce test : ${table}`)
        const predicats: ((l: Record<string, unknown>) => boolean)[] = []
        let colonnes: string[] = []
        let dossier: unknown = null
        const q: Record<string, unknown> = {
          select: (liste: string, options: { count?: string }) => {
            if (options?.count !== 'exact') throw new Error('une lecture de collection annonce son compte')
            // Les colonnes du premier niveau : la jointure `factures_emises!inner(…)` est rendue à part.
            colonnes = liste.replace(/[a-z_]+!inner\([^)]*\)/g, '').split(',').map((x) => x.trim()).filter(Boolean)
            faux.demandes.push(`${table}: ${liste}`)
            return q
          },
          eq: (c: string, v: unknown) => {
            if (c === 'dossier_id' || c === 'factures_emises.dossier_id') dossier = v
            if (faux.fuite[table] && (c === 'dossier_id' || c === 'factures_emises.dossier_id')) return q
            if (c.startsWith('factures_emises.')) {
              const champ = c.slice('factures_emises.'.length)
              predicats.push((l) => faux.tables.factures_emises.find((f) => f.id === l.facture_id)?.[champ] === v)
            } else {
              predicats.push(predicatEq(c, v))
            }
            return q
          },
          in: (c: string, v: readonly unknown[]) => {
            predicats.push(predicatIn(c, v))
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
            await (faux.retenus[String(dossier)] ?? Promise.resolve())
            if (faux.refus[table]) return { data: null, error: { message: faux.refus[table] }, count: null }
            const toutes = filtrer(faux.tables[table], predicats)
            const rendu = toutes
              .slice(debut, Math.min(fin + 1, debut + faux.plafond, faux.muetApres[table] ?? Infinity))
              .map((l) => {
                const projetee: Record<string, unknown> = Object.fromEntries(colonnes.map((k) => [k, l[k]]))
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

// Une facture et une ligne telles que la base les rend depuis la migration `acomptes_des_devis` : la marque et la reprise
// posées (fausse, nulle). Le drapeau baissé ne les nomme pas, et le faux ne rend que les colonnes demandées.
const facture = (o: Partial<FactureVendue & { acompte: boolean }> = {}): FactureVendue & { acompte: boolean } => ({
  id: 'f1', dossier_id: 'd1', statut: 'validee', type: 'facture', numero: 'F2027-0001', date_emission: '2027-01-10',
  tiers_nom: 'Client fictif', facture_origine_id: null, source_de_la_vente: true, nature_operation: 'services',
  option_debits: false, date_prestation: null, acompte: false, ...o,
})
const ligne = (o: Partial<LigneDeFacture & { id: string; reprise_facture_id: string | null }> = {}) => ({
  id: 'l1', facture_id: 'f1', ordre: 1, designation: 'Prestation fictive', quantite: 1, prix_unitaire_ht: 100, taux_tva: 20,
  reprise_facture_id: null, ...o,
})
const encaissement = (o: Partial<EncaissementVendu> = {}): EncaissementVendu => ({
  id: 'e1', dossier_id: 'd1', facture_id: 'f1', date_encaissement: '2027-02-01', montant: 40, moyen: 'virement',
  ligne_bancaire_id: null, annule_id: null, cree_le: '2027-02-01T10:00:00Z', retire_le: null, ...o,
})
const part = (o: Partial<PartVendue> = {}): PartVendue => ({ encaissement_id: 'e1', dossier_id: 'd1', taux: 20, montant: 40, ...o })

// Le jeu de d1 : une facture source, encaissée en trois fois ; et autour, ce qui ne doit pas entrer.
const ENCAISSEMENTS = ['e1', 'e2', 'e3'].map((id, i) => encaissement({ id, date_encaissement: `2027-02-0${i + 1}`, cree_le: `2027-02-0${i + 1}T10:00:00Z` }))
const PARTS = ENCAISSEMENTS.map((e) => part({ encaissement_id: e.id }))

beforeEach(() => {
  // Levé, comme en production depuis la migration ; l'état d'avant se joue par ses cas, le drapeau baissé.
  drapeau.acomptes = true
  drapeau.reprises = false
  drapeau.remises = false
  faux.plafond = Infinity
  faux.muetApres = {}
  faux.refus = {}
  faux.fuite = {}
  faux.leve = false
  faux.retenus = {}
  faux.demandes = []
  faux.tranches = 0
  faux.tables = {
    // Les liens des pièces citées par une facture reprise (A8c4) : aucun par défaut.
    pieces_des_factures_reprises: [],
    factures_emises: [
      facture(),
      facture({ id: 'f-hier', numero: 'F2026-0100', source_de_la_vente: false }),
      facture({ id: 'f-brouillon', statut: 'brouillon', numero: null, source_de_la_vente: false }),
      facture({ id: 'f-d2', dossier_id: 'd2', numero: 'F2027-0900' }),
    ],
    facture_lignes: [
      ligne(),
      ligne({ id: 'l-hier', facture_id: 'f-hier' }),
      ligne({ id: 'l-brouillon', facture_id: 'f-brouillon' }),
      ligne({ id: 'l-d2', facture_id: 'f-d2', prix_unitaire_ht: 50 }),
    ],
    encaissements_factures: [
      ...ENCAISSEMENTS,
      // La facture d'avant la bascule, encaissée sur un mouvement : un virement mixte, si ce mouvement est classé par ses
      // encaissements (étape VF5h) — la lecture n'en juge pas, `paiementsDesPieces` le relit.
      encaissement({ id: 'e-hier', facture_id: 'f-hier', ligne_bancaire_id: 'm-mixte' }),
      encaissement({ id: 'e-d2', dossier_id: 'd2', facture_id: 'f-d2', montant: 60 }),
    ],
    encaissements_factures_taux: [
      ...PARTS,
      part({ encaissement_id: 'e-hier' }),
      part({ encaissement_id: 'e-d2', dossier_id: 'd2', montant: 60 }),
    ],
    // L'exemplaire de la facture d'avant ; une pièce que rien ne désigne, qui ne se lit pas ; celui d'un autre dossier.
    pieces: [
      { id: 'p-hier', dossier_id: 'd1', facture_id: 'f-hier', statut: 'validee', type_piece: 'vente', nom_fichier: 'hier.pdf' },
      { id: 'p-libre', dossier_id: 'd1', facture_id: null, statut: 'validee', type_piece: 'vente', nom_fichier: 'libre.pdf' },
      { id: 'p-d2', dossier_id: 'd2', facture_id: 'f-d2', statut: 'validee', type_piece: 'vente', nom_fichier: 'd2.pdf' },
    ],
  }
})

const lue = (l: LectureVentesFacturees) => {
  if (l.etat !== 'lue') throw new Error(`lecture incomplète : ${l.motif}`)
  return l.ventes
}

describe('lireLesVentesFacturees', () => {
  it('lit les cinq collections du dossier, réduites à leurs colonnes, et calcule sur elles seules', async () => {
    const l = await lireLesVentesFacturees('d1')
    expect(l.dossierId).toBe('d1')
    // Ce que le virement mixte paie de l'exemplaire de la facture d'avant (étape VF5h) : tiré du même registre.
    expect(l.etat === 'lue' && l.encaissees).toEqual([{ ligne_bancaire_id: 'm-mixte', piece_id: 'p-hier', montant: 40 }])
    const v = lue(l)
    expect(v).toEqual(ventesFacturees({ piecesCitees: AUCUNE_PIECE_CITEE,
      acomptes: SANS_ACOMPTE, dossierId: 'd1', factures: [facture()],
      lignes: [{ facture_id: 'f1', ordre: 1, designation: 'Prestation fictive', quantite: 1, prix_unitaire_ht: 100, taux_tva: 20 }],
      encaissements: ENCAISSEMENTS, parts: PARTS,
    }))
    expect([...v.sources]).toEqual(['f1'])
    expect(v.parts.map((p) => [p.encaissementId, p.tvaCentimes])).toEqual([['e1', 667], ['e2', 666], ['e3', 667]])
    // Le drapeau levé : la marque d'acompte et la reprise d'une ligne avec le reste (baissé, le cas « baissé » plus bas).
    expect(faux.demandes).toEqual([
      'factures_emises: id, dossier_id, statut, type, numero, date_emission, tiers_nom, facture_origine_id, source_de_la_vente, nature_operation, option_debits, date_prestation, acompte',
      'facture_lignes: id, facture_id, ordre, designation, quantite, prix_unitaire_ht, taux_tva, reprise_facture_id, factures_emises!facture_lignes_facture_id_fkey!inner(dossier_id, source_de_la_vente)',
      'encaissements_factures: id, dossier_id, facture_id, date_encaissement, montant, moyen, ligne_bancaire_id, annule_id, cree_le, retire_le',
      'encaissements_factures_taux: encaissement_id, dossier_id, taux, montant',
      'pieces: id, dossier_id, facture_id, statut, type_piece',
    ])
  })

  it('pagine : un serveur qui rend une ligne par réponse rend le même calcul, en plus de tranches', async () => {
    const entiere = lue(await lireLesVentesFacturees('d1'))
    const tranchesEntieres = faux.tranches
    faux.tranches = 0
    faux.plafond = 1
    expect(lue(await lireLesVentesFacturees('d1'))).toEqual(entiere)
    expect(faux.tranches).toBeGreaterThan(tranchesEntieres)
  })

  it('une lecture partielle, de n’importe laquelle des cinq, et RIEN ne se calcule : l’état dit laquelle', async () => {
    const noms: Record<string, string> = {
      factures_emises: 'les factures sources', facture_lignes: 'leurs lignes',
      encaissements_factures: 'les encaissements', encaissements_factures_taux: 'leurs parts par taux',
      pieces: 'les exemplaires des factures',
    }
    for (const [table, nom] of Object.entries(noms)) {
      faux.muetApres = { [table]: 0 }
      const l = await lireLesVentesFacturees('d1')
      expect(l, table).toEqual({ dossierId: 'd1', etat: 'incomplete', motif: expect.stringContaining(nom) })
      expect(l.etat === 'incomplete' && l.motif, table).toMatch(/0 ligne lue sur \d annoncées?/)
    }
    // Les encaissements lus à moitié : le calcul d'une facture « à moitié payée » n'a jamais lieu.
    faux.muetApres = { encaissements_factures: 2 }
    expect((await lireLesVentesFacturees('d1')).etat).toBe('incomplete')
  })

  it('une lecture refusée, de n’importe laquelle des cinq, rend l’état incomplet avec le refus', async () => {
    for (const table of ['factures_emises', 'facture_lignes', 'encaissements_factures', 'encaissements_factures_taux', 'pieces']) {
      faux.refus = { [table]: 'permission refusée' }
      const l = await lireLesVentesFacturees('d1')
      expect(l.etat, table).toBe('incomplete')
      expect(l.etat === 'incomplete' && l.motif, table).toContain('permission refusée')
    }
  })

  it('une ligne d’un autre dossier, rendue par une lecture qui fuit, rend l’état incomplet — jamais un calcul', async () => {
    for (const table of ['factures_emises', 'facture_lignes', 'encaissements_factures', 'encaissements_factures_taux', 'pieces']) {
      faux.fuite = { [table]: true }
      const l = await lireLesVentesFacturees('d1')
      expect(l, table).toEqual({ dossierId: 'd1', etat: 'incomplete', motif: expect.stringContaining("n'est pas de ce dossier") })
    }
  })

  it('un client qui lève ne fait pas rejeter la lecture : l’état le dit', async () => {
    faux.leve = true
    await expect(lireLesVentesFacturees('d1')).resolves.toEqual({ dossierId: 'd1', etat: 'incomplete', motif: 'client indisponible' })
  })

  // Les exemplaires ne se lisent que si une part de virement mixte peut exister (étape VF5h) : une facture source lue, et
  // l'encaissement d'une facture qui ne l'est pas cité sur un mouvement. Sinon, aucune lecture de plus — et aucune raison
  // de plus d'être incomplète : refusée, la lecture des pièces ne compte pas.
  it('sans encaissement d’une facture d’avant cité sur un mouvement, ou sans facture source, les pièces ne se lisent pas', async () => {
    const tout = faux.tables
    const sansMouvement = tout.encaissements_factures.map((e) => (e.id === 'e-hier' ? { ...e, ligne_bancaire_id: null } : e))
    for (const [quoi, tables] of [
      ['l’encaissement d’avant sans mouvement', { ...tout, encaissements_factures: sansMouvement }],
      ['aucune facture source', { ...tout, factures_emises: tout.factures_emises.filter((f) => f.id !== 'f1') }],
    ] as const) {
      faux.tables = tables
      faux.demandes = []
      faux.refus = { pieces: 'permission refusée' }
      const l = await lireLesVentesFacturees('d1')
      expect(l.etat === 'lue' && l.encaissees, quoi).toEqual([])
      expect(faux.demandes.some((d) => d.startsWith('pieces:')), quoi).toBe(false)
    }
  })

  it('un autre dossier lit ses ventes à lui', async () => {
    const l = await lireLesVentesFacturees('d2')
    // Son exemplaire est celui d'une facture SOURCE : aucun virement mixte ne le paie.
    expect(l.etat === 'lue' && l.encaissees).toEqual([])
    const v = lue(l)
    expect(v.dossierId).toBe('d2')
    expect(v.parts.map((p) => [p.factureId, p.ttcCentimes])).toEqual([['f-d2', 6000]])
  })
})

describe('lectureDuDossier — un dossier changé en cours de route', () => {
  it('la réponse tardive d’un dossier quitté ne vaut jamais pour le dossier ouvert', async () => {
    let relacherD1!: () => void
    faux.retenus = { d1: new Promise<void>((r) => { relacherD1 = r }) }
    // Ce qu'un écran retiendrait : la DERNIÈRE réponse arrivée.
    let derniere: LectureVentesFacturees | null = null
    const enD1 = lireLesVentesFacturees('d1').then((l) => { derniere = l; return l })
    // Le cabinet ouvre d2 avant que d1 ne réponde.
    const reponseD2 = await lireLesVentesFacturees('d2').then((l) => { derniere = l; return l })
    expect(lectureDuDossier(derniere, 'd2')).toBe(reponseD2)
    // d1 répond enfin, après d2 : elle est la dernière arrivée, et ne vaut pas pour d2.
    relacherD1()
    const reponseD1 = await enD1
    expect(derniere).toBe(reponseD1)
    expect(lectureDuDossier(derniere, 'd2')).toBeNull()
    expect(lectureDuDossier(reponseD2, 'd2')).toBe(reponseD2)
    expect(lectureDuDossier(reponseD1, 'd1')).toBe(reponseD1)
    expect(lue(reponseD1).dossierId).toBe('d1')
    expect(lue(reponseD2).dossierId).toBe('d2')
  })

  it('rien de revenu : en cours', () => {
    expect(lectureDuDossier(null, 'd1')).toBeNull()
  })
})

describe('l’acompte d’un devis (étape P5b3), dans les deux états de `ACOMPTES_PREVUS`', () => {
  // Un acompte de biens payé à moitié, et la finale qui le reprend. La base de la réplique porte les colonnes ; la
  // production non : le faux client ne rend que ce qu'on lui demande.
  const jeuDesAcomptes = () => {
    faux.tables.factures_emises = [
      { ...facture({ id: 'fa', nature_operation: 'biens', date_emission: '2027-01-10' }), acompte: true },
      { ...facture({ id: 'ff', nature_operation: 'biens', date_emission: '2027-03-01', date_prestation: '2027-03-05' }), acompte: false },
    ]
    faux.tables.facture_lignes = [
      { ...ligne({ id: 'la', facture_id: 'fa', prix_unitaire_ht: 300 }), reprise_facture_id: null },
      { ...ligne({ id: 'lf1', facture_id: 'ff', prix_unitaire_ht: 1000 }), reprise_facture_id: null },
      { ...ligne({ id: 'lf2', facture_id: 'ff', ordre: 2, quantite: -1, prix_unitaire_ht: 300 }), reprise_facture_id: 'fa' },
    ]
    faux.tables.encaissements_factures = [encaissement({ id: 'ea', facture_id: 'fa', date_encaissement: '2027-01-15', montant: 180 })]
    faux.tables.encaissements_factures_taux = [part({ encaissement_id: 'ea', montant: 180 })]
  }
  const exigibilitesDeLAcompte = (v: ReturnType<typeof lue>) =>
    v.exigibilites.filter((x) => x.factureId === 'fa').map((x) => [x.origine, x.date, x.tvaCentimes])

  it('baissé : aucune colonne neuve n’est nommée, et aucune facture n’est un acompte (l’état d’avant)', async () => {
    drapeau.acomptes = false
    jeuDesAcomptes()
    const v = lue(await lireLesVentesFacturees('d1'))
    expect(faux.demandes.some((d) => /acompte|reprise/.test(d))).toBe(false)
    expect(exigibilitesDeLAcompte(v)).toEqual([['livraison', '2027-01-10', 6000]])
  })

  it('levé : la marque et la reprise sont lues, et l’acompte de biens n’est exigible qu’à son encaissement puis à la livraison', async () => {
    drapeau.acomptes = true
    jeuDesAcomptes()
    const v = lue(await lireLesVentesFacturees('d1'))
    expect(faux.demandes.slice(0, 2)).toEqual([
      'factures_emises: id, dossier_id, statut, type, numero, date_emission, tiers_nom, facture_origine_id, source_de_la_vente, nature_operation, option_debits, date_prestation, acompte',
      'facture_lignes: id, facture_id, ordre, designation, quantite, prix_unitaire_ht, taux_tva, reprise_facture_id, factures_emises!facture_lignes_facture_id_fkey!inner(dossier_id, source_de_la_vente)',
    ])
    expect(exigibilitesDeLAcompte(v)).toEqual([['encaissement', '2027-01-15', 3000], ['livraison', '2027-03-05', 3000]])
  })

  it('levé : une marque ou une reprise que la base n’a pas rendue est un manque, jamais un « non »', async () => {
    drapeau.acomptes = true
    jeuDesAcomptes()
    faux.tables.factures_emises = faux.tables.factures_emises.map(({ acompte: _sans, ...f }) => f)
    expect(await lireLesVentesFacturees('d1')).toEqual({
      dossierId: 'd1', etat: 'incomplete', motif: 'les factures sources : la marque d’acompte d’une facture n’est pas lue',
    })
    jeuDesAcomptes()
    faux.tables.facture_lignes = faux.tables.facture_lignes.map(({ reprise_facture_id: _sans, ...l }) => l)
    expect(await lireLesVentesFacturees('d1')).toEqual({
      dossierId: 'd1', etat: 'incomplete', motif: 'leurs lignes : la reprise d’une ligne n’est pas lue',
    })
  })
})

describe('les factures reprises (étape A8c), dans les deux états de `FACTURES_IMPORTEES_PREVUES`', () => {
  // Une facture reprise de d1 (FA-2026-118 : 100 € HT à 20 %), dont 40 € étaient encaissés avant la reprise ; un encaissement
  // de 80 € d'après la reprise la solde. Et la ligne de reprise d'un autre dossier, qui ne doit pas entrer.
  const ajouterLaReprise = () => {
    faux.tables.factures_emises.push({
      ...facture({ id: 'r1', statut: 'importee' as FactureVendue['statut'], numero: 'FA-2026-118', date_emission: '2026-11-20' }),
      montant_tva: 20,
    })
    faux.tables.facture_lignes.push(ligne({ id: 'l-r1', facture_id: 'r1' }))
    faux.tables.encaissements_factures.push(encaissement({ id: 'e-r1', facture_id: 'r1', montant: 80, date_encaissement: '2027-02-10' }))
    faux.tables.encaissements_factures_taux.push(part({ encaissement_id: 'e-r1', montant: 80 }))
    faux.tables.factures_importees = [
      { facture_id: 'r1', dossier_id: 'd1', origine_id: null, encaisse_par_taux: [{ taux: 20, encaisse: 40 }], rang: 1 },
    ]
  }

  it('baissé : la requête d’hier, et une base qui porterait déjà une reprise se dit incomplète, jamais un calcul faux', async () => {
    // Sans reprise, la lecture d'hier : les mêmes demandes, mot pour mot.
    lue(await lireLesVentesFacturees('d1'))
    expect(faux.demandes.some((d) => d.startsWith('factures_importees') || d.endsWith('montant_tva'))).toBe(false)
    // La migration appliquée sans le drapeau levé : la ligne d'une reprise, marquée source, arrive sans sa facture — la
    // lecture le dit. Le drapeau se lève le jour de la migration (src/lib/facturesImportees.ts).
    ajouterLaReprise()
    const l = await lireLesVentesFacturees('d1')
    expect(l.etat === 'incomplete' && l.motif).toBe('leurs lignes : une ligne rendue n\'est pas de ce dossier')
  })

  it('levé : la reprise et la TVA déclarée lues, et le cumul part de l’encaissé avant la reprise', async () => {
    drapeau.reprises = true
    ajouterLaReprise()
    const v = lue(await lireLesVentesFacturees('d1'))
    // V = 2 000, T = 12 000 ; 4 000 avant la reprise portaient 667 ; le paiement qui solde porte 2 000 − 667 = 1 333.
    expect(v.parts.filter((p) => p.factureId === 'r1').map((p) => [p.ttcCentimes, p.tvaCentimes])).toEqual([[8000, 1333]])
    expect(v.documents.some((d) => d.factureId === 'r1')).toBe(false)
    expect(faux.demandes).toContain('factures_importees: facture_id, dossier_id, origine_id, encaisse_par_taux')
    expect(faux.demandes).toContain('factures_emises: id, dossier_id, montant_tva')
  })

  it('levé : une ligne de reprise d’un autre dossier, ou une lecture partielle, rend la lecture incomplète', async () => {
    drapeau.reprises = true
    ajouterLaReprise()
    faux.fuite.factures_importees = true
    faux.tables.factures_importees.push({ facture_id: 'r9', dossier_id: 'd2', origine_id: null, encaisse_par_taux: [], rang: 1 })
    const l = await lireLesVentesFacturees('d1')
    expect(l.etat === 'incomplete' && l.motif).toBe('les factures reprises : une ligne rendue n\'est pas de ce dossier')
    faux.fuite.factures_importees = false
    faux.refus.factures_importees = 'permission refusée'
    const r = await lireLesVentesFacturees('d1')
    expect(r.etat === 'incomplete' && r.motif).toMatch(/^les factures reprises : .*permission refusée/)
  })
})

describe('la remise d’une ligne (RL5), sous son drapeau', () => {
  const LIGNES_DE_F1 = [{ facture_id: 'f1', ordre: 1, designation: 'Prestation fictive', quantite: 1, prix_unitaire_ht: 100, taux_tva: 20 }]
  const attendues = (lignes: typeof LIGNES_DE_F1 | (typeof LIGNES_DE_F1[number] & { remise_centimes: number | null })[]) =>
    ventesFacturees({ piecesCitees: AUCUNE_PIECE_CITEE, acomptes: SANS_ACOMPTE, dossierId: 'd1', factures: [facture()], lignes, encaissements: ENCAISSEMENTS, parts: PARTS })

  it('baissé : la colonne n’est pas nommée, et les ventes se comptent comme hier', async () => {
    const v = lue(await lireLesVentesFacturees('d1'))
    expect(faux.demandes.some((d) => d.includes('remise'))).toBe(false)
    expect(v).toEqual(attendues(LIGNES_DE_F1))
  })

  it('levé : la colonne est lue, et une ligne remisée se compte nette de sa remise', async () => {
    drapeau.remises = true
    faux.tables.facture_lignes = faux.tables.facture_lignes.map((l) => (l.id === 'l1' ? { ...l, remise_centimes: 1000 } : { ...l, remise_centimes: null }))
    const v = lue(await lireLesVentesFacturees('d1'))
    expect(faux.demandes[1]).toBe(
      'facture_lignes: id, facture_id, ordre, designation, quantite, prix_unitaire_ht, taux_tva, reprise_facture_id, remise_centimes, factures_emises!facture_lignes_facture_id_fkey!inner(dossier_id, source_de_la_vente)')
    const remisees = LIGNES_DE_F1.map((l) => ({ ...l, remise_centimes: 1000 }))
    expect(v).toEqual(attendues(remisees))
    expect(v).not.toEqual(attendues(LIGNES_DE_F1))
  })

  it('levé : une ligne rendue sans sa remise rend la lecture incomplète, jamais comptée brute', async () => {
    drapeau.remises = true
    const l = await lireLesVentesFacturees('d1')
    expect(l.etat).toBe('incomplete')
    expect(l.etat === 'incomplete' && l.motif).toMatch(/la remise d’une ligne n’est pas lue$/)
  })
})
