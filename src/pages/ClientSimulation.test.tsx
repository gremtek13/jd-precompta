import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ClientSimulation from './ClientSimulation'
import {
  CONSEQUENCE_DE_LA_PROJECTION_MUETTE, CONSEQUENCE_DES_REPERES_PARTIELS, PROJECTION_MUETTE, SIMULATION_SANS_RELEVE_CONTROLE,
} from '../lib/projectionDeLaSimulation'
import { DRAPEAU_DES_REPRISES_AU_CLIENT } from '../lib/reprisesAuClient'
import type { CompteDeLaProjection } from '../lib/projectionAttendLeReleve'
import { couvertureSelon } from '../test/moisRecusDuReleve'
import { phraseDeLaBorneAuClient, phraseDesComptesSansReleveAuClient } from '../lib/projectionDeLaSimulation'
import type {
  Categorie, CotisationDeclaree, LigneBancaire, Piece, ReferenceAnnuelle, ReglementGroupe, VentilationBancaire,
} from '../lib/types'
import type { Predicat } from '../test/filtresPostgrest'

// LA SIMULATION DU CLIENT, dernier écran client sans test de rendu — et celui dont la projection
// portait trois défauts à la fois (voir `projectionAnnuelle`, lib/estimation.ts, qui les garde à
// l'unité). Ce que ce test garde et qu'aucun test de `src/lib` ne peut voir : que CET écran appelle
// bien le calcul partagé, avec l'horloge du RENDU, et qu'il ne dise pas « aucun repère » sur une
// lecture refusée.
//
// LA DATE DE CHARGEMENT DU MODULE EST POSÉE AVANT LES IMPORTS, et c'est ce qui rend le défaut
// d'appariement reproductible : l'écran figeait son année au chargement et relisait le mois au rendu.
// Sans cette précaution, le module se chargerait à la date réelle, et le test ne distinguerait le
// défaut que les années où la date réelle diffère de celle du rendu — vert par hasard le reste du temps.
vi.hoisted(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-20T10:00:00Z'))
})

const faux = vi.hoisted(() => ({
  parTable: {} as Record<string, unknown[]>,
  refusees: new Set<string>(),
  // Le serveur qui cesse de rendre une table au-delà de N lignes tout en annonçant le vrai total :
  // la panne qui produit une lecture INCOMPLÈTE (voir lib/lectureComplete.ts).
  muet: {} as Record<string, number>,
  // Les ventes facturées de la simulation (étape VF8e) : le drapeau de leur migration — baissé, comme dans ce lot, sauf
  // dans le bloc qui le lève —, ce que la fonction rend, et les appels faits.
  drapeau: false,
  ventes: { data: { par_mois: {}, sources: [] }, error: null } as { data: unknown; error: unknown },
  // Une réponse retenue de cette fonction, que le test rend quand il le décide : l'ordre des réponses.
  ventesRetenues: null as Promise<{ data: unknown; error: unknown }> | null,
  appels: [] as { nom: string; args: unknown }[],
  // Les pièces citées par une facture reprise (A8Q5-Q2), ce que `pieces_citees_de_la_simulation` rend.
  piecesCitees: { data: [], error: null } as { data: unknown; error: unknown },
}))

// LA CAISSE (ligne 26.6, étape C3a) : son drapeau, baissé comme dans ce lot sauf dans le bloc qui le lève.
const drapeauCaisse = vi.hoisted(() => ({ leve: false }))
vi.mock('../lib/caisse', async (original) => {
  const vrai = await original<typeof import('../lib/caisse')>()
  return { ...vrai, get CAISSE_EXPORTEE() { return drapeauCaisse.leve } }
})
afterEach(() => { drapeauCaisse.leve = false })

// SIM-COUV-Q1 (A), préparée le 24/12/2026 : le drapeau, baissé comme dans ce lot sauf dans le bloc qui le lève, et la lecture des
// mois reçus du relevé (la règle de « Mon année », gardée par ses propres tests), doublée : ce qu'elle rend, et ses appels.
const couverture = vi.hoisted(() => ({
  leve: false,
  // SIM-COUV-Q2 (A), préparée le 25/12/2026 : le second drapeau, et les comptes un par un que la lecture rend.
  parCompte: false,
  rendu: { ok: true, recu: (_mois: string) => true, premierJourControle: '2024-01-01' } as
    { ok: true; recu: (mois: string) => boolean; premierJourControle: string | null; parCompte?: readonly CompteDeLaProjection[] } | { ok: false; motif: string },
  lecteur: null as string | null,
  appels: 0,
}))
vi.mock('../lib/projectionAttendLeReleveDrapeau', () => ({
  get PROJECTION_ATTEND_LE_RELEVE_PREVUE() { return couverture.leve },
  get PROJECTION_ATTEND_PAR_COMPTE_PREVUE() { return couverture.parCompte },
}))
// SIM-MOIS-Q1 (A) : la règle du dossier complétée d'un seul compte qui la suit, quand le cas ne donne pas les siens (src/test/moisRecusDuReleve.ts).
vi.mock('../lib/exportParPeriodeLecture', async () => {
  const { avecSesComptes } = await import('../test/moisRecusDuReleve')
  return {
    lireLesMoisRecusDuReleve: (_dossier: string, lecteur: string) => {
      couverture.appels += 1; couverture.lecteur = lecteur; return Promise.resolve(avecSesComptes(couverture.rendu))
    },
  }
})
afterEach(() => { couverture.leve = false; couverture.parCompte = false; couverture.rendu = { ok: true, recu: () => true, premierJourControle: '2024-01-01' }; couverture.appels = 0; couverture.lecteur = null })

vi.mock('../lib/simulationVentesFacturees', async (original) => {
  const vrai = await original<typeof import('../lib/simulationVentesFacturees')>()
  return { ...vrai, get SIMULATION_VENTES_FACTUREES_EXPORTEE() { return faux.drapeau } }
})

vi.mock('../lib/supabase', async () => {
  const { filtrer, predicatEq, predicatNot, predicatOr } = await import('../test/filtresPostgrest')
  return {
    supabase: {
      from: (table: string) => {
        const chaine: Record<string, unknown> = {}
        let debut = 0
        let fin = Number.MAX_SAFE_INTEGER
        // Les filtres sont APPLIQUÉS (voir src/test/filtresPostgrest.ts). Acceptés sans effet, ils
        // laissaient ce test vert sur deux lectures qui cachent tout ce que la ligne 26.6 ajoute : les
        // mouvements rapprochés restreints à ceux qui portent une pièce, et les catégories lues sur le
        // seul dossier — celles du cabinet, les seules qui existent en production, n'y sont pas.
        const predicats: Predicat[] = []
        // Les colonnes demandées : la ligne seule (`maybeSingle`) n'en rend pas d'autres, comme PostgREST — une colonne
        // oubliée dans la sélection se lirait sinon quand même (étape VF3b3 : le réglage `ventes_par_les_factures`).
        let colonnes: string[] | null = null
        Object.assign(chaine, {
          select: (liste?: string) => {
            colonnes = !liste || liste === '*' ? null : liste.split(',').map((c) => c.trim())
            return chaine
          },
          eq: (colonne: string, valeur: unknown) => { predicats.push(predicatEq(colonne, valeur)); return chaine },
          not: (colonne: string, operateur: string, valeur: unknown) => { predicats.push(predicatNot(colonne, operateur, valeur)); return chaine },
          // Les catégories se lisent sur le dossier ET le cabinet (`dossier_id` nul).
          or: (expression: string) => { predicats.push(predicatOr(expression)); return chaine },
          order: () => chaine,
          range: (d: number, f: number) => { debut = d; fin = f; return chaine },
          // La lecture du statut TVA du dossier, une seule ligne.
          maybeSingle: () => {
            const ligne = ((faux.parTable[table] ?? [])[0] ?? null) as Record<string, unknown> | null
            const rendue = ligne && colonnes ? Object.fromEntries(colonnes.map((c) => [c, ligne[c]])) : ligne
            return Promise.resolve(
              faux.refusees.has(table)
                ? { data: null, error: { message: 'permission denied' } }
                : { data: rendue, error: null },
            )
          },
          then: (suite: (r: { data: unknown[] | null; error: { message: string } | null; count: number | null }) => unknown) => {
            if (faux.refusees.has(table)) {
              return Promise.resolve({ data: null, error: { message: 'permission denied' }, count: null }).then(suite)
            }
            const toutes = filtrer(faux.parTable[table] ?? [], predicats)
            const plafond = faux.muet[table] ?? Number.MAX_SAFE_INTEGER
            return Promise.resolve({
              data: toutes.slice(debut, Math.min(fin + 1, plafond)),
              error: null,
              count: toutes.length,
            }).then(suite)
          },
        })
        return chaine
      },
      // Les cases de l'appelant vues par la base (espace client, étape P7) : la case « Banque », comme la doublure du
      // contexte — ce fichier vaut drapeau levé comme baissé (`COUVERTURE_EXPORTEE`). Ce qui distingue les deux états :
      // espaceClientAvantCouverture.test.tsx et ClientSimulation.banque.test.tsx.
      rpc: (nom: string, args?: unknown) => {
        faux.appels.push({ nom, args })
        return Promise.resolve(nom === 'droits_sur_le_dossier'
          ? { data: { cabinet: false, membre: true, ventes: false, banque: true }, error: null }
          : nom === 'ventes_facturees_de_la_simulation'
            ? (faux.ventesRetenues ?? faux.ventes)
            : nom === 'pieces_citees_de_la_simulation'
              ? faux.piecesCitees
              : { data: null, error: { message: `fonction inattendue : ${nom}` } })
      },
    },
  }
})

// Même doublure que les autres écrans client : un `AuthProvider` complet ferait dépendre le test
// d'une session Supabase.
// La case « Banque » sur le dossier (espace client, étape P7) : la simulation la demande dès que la couverture du relevé
// est en base, et ce fichier garde ses CALCULS, pas sa fermeture.
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ dossierActifId: 'dossier-de-test', droitsParDossier: { 'dossier-de-test': { ventes: false, banque: true } } }),
}))

// Typés sans `as` : le compilateur confronte chaque champ à la table.
function recette(o: Partial<Piece> = {}): Piece {
  return {
    id: 'r1', dossier_id: 'dossier-de-test', uploaded_by: null, source: 'upload',
    storage_path: 'dossier-de-test/r.pdf', nom_fichier: 'r.pdf', storage_hash: null,
    date_piece: '2026-03-02', tiers: 'CPAM', montant_ht: null, montant_tva: null,
    montant_ttc: 600, devise: 'EUR', montant_devise: null, taux_change: null,
    conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'vente',
    statut: 'validee', confiance: 'haute', superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, vente_hors_des_factures: false,
    created_at: '2026-03-02T09:00:00Z', updated_at: '2026-03-02T09:00:00Z', ...o,
  }
}

function echeance(o: Partial<CotisationDeclaree> = {}): CotisationDeclaree {
  return {
    id: 'e1', dossier_id: 'dossier-de-test', echeance: '2026-01-05', montant_appele: 100,
    montant_verse: null, montant_csg_crds: null, previsionnel: false,
    created_at: '2026-01-02T09:00:00Z', paiement_personnel_le: null, ...o,
  }
}

function repere(o: Partial<ReferenceAnnuelle> = {}): ReferenceAnnuelle {
  return {
    id: 'ref-2025', dossier_id: 'dossier-de-test', annee: 2025, chiffre_affaires: 3000,
    total_cotisations_sociales: 1500, resultat_net: null, source: 'saisie_manuelle', notes: null,
    created_at: '2026-02-01T09:00:00Z', updated_at: '2026-02-01T09:00:00Z', ...o,
  }
}

// Un échéancier créé d'avance pour toute l'année, comme le fait « Créer l'échéancier » depuis un
// appel de cotisation : douze échéances de 100 €, le 5 de chaque mois.
const ECHEANCIER_2026 = Array.from({ length: 12 }, (_, i) =>
  echeance({ id: `e${i}`, echeance: `2026-${String(i + 1).padStart(2, '0')}-05` }))

function poser(o: {
  recettes?: Piece[]; cotisations?: CotisationDeclaree[]; reperes?: ReferenceAnnuelle[]; assujetti?: boolean
  paiements?: LigneBancaire[]; modeComptable?: 'tresorerie' | 'engagement'; categories?: Categorie[]
  ventilations?: VentilationBancaire[]; reglements?: ReglementGroupe[]
} = {}) {
  faux.parTable = {
    dossiers: [{ assujetti_tva: o.assujetti ?? false, mode_comptable: o.modeComptable ?? 'tresorerie' }],
    pieces: o.recettes ?? [],
    cotisations_declarees: o.cotisations ?? [],
    references_annuelles: o.reperes ?? [],
    references_postes_annuels: [],
    lignes_bancaires: o.paiements ?? [],
    categories: o.categories ?? [],
    ventilations_bancaires: o.ventilations ?? [],
    reglements_groupes: o.reglements ?? [],
  }
  faux.refusees = new Set()
  faux.muet = {}
  faux.drapeau = false
  faux.ventes = { data: { par_mois: {}, sources: [] }, error: null }
  faux.ventesRetenues = null
  faux.piecesCitees = { data: [], error: null }
  DRAPEAU_DES_REPRISES_AU_CLIENT.REPRISES_AU_CLIENT_PREVUES = false
  faux.appels = []
}

// Le montant affiché sous un libellé, espaces normalisés : `Intl` sépare les milliers par une espace
// fine insécable et précède « € » d'une insécable.
function valeur(libelle: string): string {
  const bloc = screen.getByText(libelle).parentElement as HTMLElement
  return (bloc.querySelector('strong')?.textContent ?? '').replace(/\s/g, ' ')
}

async function monter() {
  render(<ClientSimulation />)
  await screen.findByRole('heading', { name: /^Projection / })
}

afterEach(() => { vi.useRealTimers() })

describe('ClientSimulation — la projection de l’année', () => {
  it('ne ramène à douze mois que ce qui est échu, sur les mois réellement écoulés', async () => {
    // Le 20 mars : trois échéances échues sur les douze créées, une recette à venir déjà saisie.
    // L'écran affichait les douze échéances comme « appelées à date » et les multipliait par 12/3,
    // soit 4 800 € projetés pour un échéancier de 1 200 €.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
    poser({
      recettes: [recette(), recette({ id: 'r2', date_piece: '2026-11-30', montant_ttc: 9000 })],
      cotisations: ECHEANCIER_2026,
      reperes: [repere()],
    })
    await monter()

    screen.getByRole('heading', { name: 'Projection 2026' })
    // 80 jours en 30/360, soit 2,7 mois — et non « 3 mois entamés ».
    screen.getByText(/D’après les 2,7 mois écoulés cette année/)
    expect(valeur('Recettes encaissées à ce jour')).toBe('600,00 €')
    expect(valeur('Cotisations appelées à date')).toBe('300,00 €')
    expect(valeur('Recettes projetées sur l’année')).toBe('2 700,00 €')
    expect(valeur('Cotisations projetées sur l’année')).toBe('1 350,00 €')
    // L'écart se compare à l'année d'AVANT celle de la projection.
    expect(screen.getAllByText('(-10 % vs 2025)')).toHaveLength(2)
  })

  it('au 5 janvier, ne ramène pas l’année qui vient de finir à douze fois sa valeur', async () => {
    // Le module a été chargé le 20 décembre (voir en tête) : l'année figée à ce moment-là, face au
    // mois relu au rendu, faisait afficher « Projection 2026 » à 600 000 € — l'année 2026 entière
    // multipliée par douze.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-05T10:00:00Z'))
    poser({
      recettes: [recette({ date_piece: '2026-12-10', montant_ttc: 50000 })],
      cotisations: ECHEANCIER_2026,
      reperes: [repere({ id: 'ref-2026', annee: 2026, chiffre_affaires: 48000 })],
    })
    await monter()

    screen.getByRole('heading', { name: 'Projection 2027' })
    expect(valeur('Recettes encaissées à ce jour')).toBe('0,00 €')
    expect(valeur('Recettes projetées sur l’année')).toBe('—')
    expect(valeur('Cotisations projetées sur l’année')).toBe('—')
    screen.getByText(/Moins d’un mois s’est écoulé depuis le 1er janvier/)
    expect(screen.queryAllByText(/vs 2026\)/)).toHaveLength(0)
    // Le texte affiché porte l'apostrophe typographique, jamais la droite (parcours du praticien, 18/12/2026).
    expect(document.body.textContent).not.toMatch(/\p{L}'\p{L}/u)
  })

  // Relecture adverse du 12/12/2026 : l'année de la projection se lisait au jour de l'APPAREIL (`aujourdHuiSql`), quand
  // tout l'espace client lit celui de Paris. Ces deux instants le montrent dans les quatre fuseaux de `test:fuseaux`.
  it('l’année de la projection est celle du jour de Paris, quel que soit le fuseau de l’appareil', async () => {
    poser({ recettes: [], cotisations: ECHEANCIER_2026, reperes: [] })
    vi.useFakeTimers({ toFake: ['Date'] })
    // Le 31 décembre à 13 h à Paris ; déjà le 1er janvier à Auckland.
    vi.setSystemTime(new Date('2026-12-31T12:00:00Z'))
    await monter()
    screen.getByRole('heading', { name: 'Projection 2026' })
    cleanup()

    // Le 1er janvier à 0 h 30 à Paris ; encore le 31 décembre en UTC et à New York.
    vi.setSystemTime(new Date('2026-12-31T23:30:00Z'))
    await monter()
    screen.getByRole('heading', { name: 'Projection 2027' })
  })
})

// « CA ENCAISSÉ À DATE » DIT ENFIN VRAI : une recette compte à la date de son encaissement quand le
// rapprochement la connaît (lib/rattachement.ts), comme dans l'Estimation du cabinet.
describe('ClientSimulation — le chiffre d’affaires encaissé', () => {
  const encaissement = (date: string): LigneBancaire => ({
    id: 'l1', dossier_id: 'dossier-de-test', compte_bancaire_id: 'cb-essai', date, libelle: 'VIR CPAM', montant: 600, statut: 'rapprochee',
    piece_id: 'r1', cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false, source_fichier: null,
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null,
    libelle_brut: null, created_at: `${date}T09:00:00Z`, encaissements_de_factures: false,
  })

  it('ne compte pas une recette facturée en mars et encaissée en avril', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
    poser({ recettes: [recette()], paiements: [encaissement('2026-04-10')] })
    await monter()
    expect(valeur('Recettes encaissées à ce jour')).toBe('0,00 €')
  })

  it('compte une recette de décembre encaissée en janvier dans l’année qui commence', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
    poser({ recettes: [recette({ date_piece: '2025-12-29' })], paiements: [encaissement('2026-01-06')] })
    await monter()
    expect(valeur('Recettes encaissées à ce jour')).toBe('600,00 €')
  })

  // EN ENGAGEMENT (lib/engagement.ts), la facture fait le chiffre d'affaires, encaissée ou non : la
  // simulation lit le modèle sur la ligne du dossier, comme le statut TVA.
  it('compte, pour un dossier en engagement, la recette facturée en mars et encaissée en avril', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
    poser({ recettes: [recette()], paiements: [encaissement('2026-04-10')], modeComptable: 'engagement' })
    await monter()
    // Et l'écran dit « facturé » : « encaissé » y serait faux.
    expect(valeur('Facturé à ce jour')).toBe('600,00 €')
    expect(screen.queryByText('Recettes encaissées à ce jour')).toBeNull()
  })

  it('dit la lecture partielle quand les encaissements n’ont pas pu être lus', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
    poser({ recettes: [recette()], paiements: [encaissement('2026-04-10')] })
    faux.refusees = new Set(['lignes_bancaires'])
    await monter()
    const bandeau = screen.getByText(/Tes données n'ont pas pu être affichées en entier/)
    // Sous le titre, comme sur les autres écrans du client : le titre d'abord, puis ce qui n'a pas pu être lu.
    const titre = screen.getByRole('heading', { level: 1, name: 'Ma simulation' })
    expect(titre.compareDocumentPosition(bandeau) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

// UNE RECETTE RÉGLÉE AVEC D'AUTRES PAR UN SEUL VIREMENT (ligne 26) : encaissée à la date de ce virement, pour
// sa part. Le virement ne porte aucune pièce — elles sont dans ses parts, que l'écran du client lit aussi.
describe('ClientSimulation — des recettes encaissées par un virement groupé', () => {
  const virement = (date: string): LigneBancaire => ({
    id: 'g', dossier_id: 'dossier-de-test', compte_bancaire_id: 'cb-essai', date, libelle: 'VIR CPAM', montant: 900, statut: 'rapprochee',
    piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false, source_fichier: null,
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: true, compte_bilan: null, declaration_tva_id: null,
    id_externe: null, libelle_brut: null, created_at: `${date}T09:00:00Z`, encaissements_de_factures: false,
  })
  const part = (id: string, pieceId: string, montant: number): ReglementGroupe => ({
    id, dossier_id: 'dossier-de-test', ligne_bancaire_id: 'g', piece_id: pieceId, montant, created_at: '2026-01-06T09:00:00Z',
  })
  const RECETTES = [recette({ date_piece: '2025-12-29' }), recette({ id: 'r2', date_piece: '2025-12-30', montant_ttc: 300 })]

  it('compte des recettes de décembre encaissées en janvier par un seul virement dans l’année qui commence', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
    poser({ recettes: RECETTES, paiements: [virement('2026-01-06')], reglements: [part('g1', 'r1', 600), part('g2', 'r2', 300)] })
    await monter()
    expect(valeur('Recettes encaissées à ce jour')).toBe('900,00 €')
  })

  it('ne compte pas des recettes qu’un virement groupé encaissera plus tard', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
    poser({
      recettes: [recette(), recette({ id: 'r2', montant_ttc: 300 })],
      paiements: [virement('2026-04-10')], reglements: [part('g1', 'r1', 600), part('g2', 'r2', 300)],
    })
    await monter()
    expect(valeur('Recettes encaissées à ce jour')).toBe('0,00 €')
  })

  it('prévient quand les parts ne sont lues qu’en partie', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
    poser({ recettes: RECETTES, paiements: [virement('2026-01-06')], reglements: [part('g1', 'r1', 600), part('g2', 'r2', 300)] })
    faux.muet = { reglements_groupes: 1 }
    await monter()
    screen.getByText(/Tes données n'ont pas pu être affichées en entier/)
  })
})

describe('ClientSimulation — une lecture qui échoue', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
  })

  it('ne dit pas « aucun repère » quand les repères n’ont pas pu être lus', async () => {
    poser({ reperes: [repere()] })
    faux.refusees = new Set(['references_annuelles'])
    await monter()

    screen.getByText(/Tes données n'ont pas pu être affichées en entier/)
    screen.getByText('Tes repères n’ont pas pu être affichés.')
    expect(screen.queryAllByText('Ton cabinet n’a encore enregistré les chiffres d’aucune année passée.')).toHaveLength(0)
  })

  it('dit en revanche « aucun repère » quand la liste, lue en entier, est vide', async () => {
    // Le garde symétrique : sans lui, « ne dit pas aucun repère sur une panne » serait satisfait par
    // un écran qui crie à la panne sur tout dossier neuf.
    poser()
    await monter()

    screen.getByText('Ton cabinet n’a encore enregistré les chiffres d’aucune année passée.')
    expect(screen.queryAllByText(/n’ont pas pu être affiché/)).toHaveLength(0)
    expect(document.body.textContent).not.toMatch(/\p{L}'\p{L}/u)
  })

  it('prévient quand les recettes ne sont lues qu’en partie', async () => {
    // Tronquées, elles font une projection plausible et BASSE — la bonne nouvelle qu'on ne vérifie pas.
    poser({ recettes: [recette(), recette({ id: 'r2', date_piece: '2026-02-10' })] })
    faux.muet = { pieces: 1 }
    await monter()

    screen.getByText(/Tes données n'ont pas pu être affichées en entier/)
  })
})

// RACLI-Q1 (A) : sur une lecture partielle de ce dont elle se calcule, la projection se tait — ni ses quatre chiffres, ni 0 — et
// les repères annuels restent ; les repères seuls lus en partie ne la font pas taire. Données FICTIVES.
describe('ClientSimulation — la projection muette sur une lecture partielle (RACLI-Q1 (A))', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
  })

  it('les recettes lues en partie : aucun des quatre chiffres, la phrase, et les repères gardés', async () => {
    poser({ recettes: [recette(), recette({ id: 'r2', date_piece: '2026-02-10' })], reperes: [repere()] })
    faux.muet = { pieces: 1 }
    await monter()
    expect(screen.getByTestId('projection-muette').textContent).toBe(PROJECTION_MUETTE)
    for (const libelle of ['Recettes encaissées à ce jour', 'Recettes projetées sur l’année', 'Cotisations appelées à date', 'Cotisations projetées sur l’année']) {
      expect(screen.queryByText(libelle), libelle).toBeNull()
    }
    screen.getByText(/Tes données n'ont pas pu être affichées en entier/)
    screen.getByText(new RegExp(CONSEQUENCE_DE_LA_PROJECTION_MUETTE.slice(0, 40)))
    // Les repères : le cabinet les a saisis, ils restent.
    expect(screen.getByRole('cell', { name: '2025' })).toBeTruthy()
  })

  it('le statut du dossier non lu : muette aussi', async () => {
    poser({ recettes: [recette()] })
    faux.refusees = new Set(['dossiers'])
    await monter()
    expect(screen.getByTestId('projection-muette')).toBeTruthy()
    expect(screen.queryByText('Recettes encaissées à ce jour')).toBeNull()
  })

  it('les repères seuls lus en partie : la projection parle, le bandeau dit les repères', async () => {
    poser({ recettes: [recette()], reperes: [repere()] })
    faux.refusees = new Set(['references_annuelles'])
    await monter()
    expect(screen.queryByTestId('projection-muette')).toBeNull()
    expect(screen.getByText('Recettes encaissées à ce jour')).toBeTruthy()
    screen.getByText(new RegExp(CONSEQUENCE_DES_REPERES_PARTIELS.slice(0, 40)))
  })

  it('tout lu en entier : ni la phrase ni le bandeau', async () => {
    poser({ recettes: [recette()] })
    await monter()
    expect(screen.queryByTestId('projection-muette')).toBeNull()
    expect(screen.queryAllByText(/n'ont pas pu être affichées en entier/)).toHaveLength(0)
  })
})

describe('ClientSimulation — le montant d’une recette suit le statut TVA du dossier', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
  })

  // Les mêmes chiffres que l'Estimation du cabinet (lib/montantRetenu.ts) : hors taxes pour un
  // dossier assujetti, TVA comprise pour un dossier exonéré. Sans le statut, l'écran retombait sur le
  // HT pour tout le monde.
  const recetteAvecTva = () => recette({ montant_ht: 500, montant_tva: 100, montant_ttc: 600 })

  it('compte le hors taxes pour un dossier assujetti', async () => {
    poser({ recettes: [recetteAvecTva()], assujetti: true })
    await monter()
    expect(valeur('Recettes encaissées à ce jour')).toBe('500,00 €')
  })

  it('compte la TVA comprise pour un dossier exonéré', async () => {
    poser({ recettes: [recetteAvecTva()], assujetti: false })
    await monter()
    expect(valeur('Recettes encaissées à ce jour')).toBe('600,00 €')
    expect(screen.queryAllByText(/n'ont pas pu être affichées en entier/)).toHaveLength(0)
  })

  it('prévient quand le statut TVA du dossier n’a pas pu être lu', async () => {
    poser({ recettes: [recetteAvecTva()] })
    faux.refusees = new Set(['dossiers'])
    await monter()
    screen.getByText(/Tes données n'ont pas pu être affichées en entier/)
  })
})

// LIGNE 26.6 : la simulation du client compte, comme l'Estimation du cabinet, les encaissements du
// relevé affectés à une catégorie de recettes — pour un infirmier, presque tout son chiffre
// d'affaires, qui n'a pas de bordereau. Elle lit pour cela les catégories, et n'en montre rien.
describe('ClientSimulation — les encaissements affectés sans justificatif', () => {
  const RECETTES: Categorie = {
    id: 'cat-recettes', dossier_id: null, code: 'ventes_prestations', libelle: 'Ventes / prestations', ordre: 10,
    compte_comptable: '706000', poste_2035: 'Recettes',
  }
  const affecte = (date: string, o: Partial<LigneBancaire> = {}): LigneBancaire => ({
    id: 'l-cpam', dossier_id: 'dossier-de-test', compte_bancaire_id: 'cb-essai', date, libelle: 'VIR CPAM', montant: 900, statut: 'rapprochee',
    piece_id: null, cotisation_id: null, categorie_id: 'cat-recettes', taux_tva: null, prelevement_personnel: false,
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null,
    source_fichier: null, libelle_brut: null, created_at: `${date}T09:00:00Z`, encaissements_de_factures: false, ...o,
  })

  it('compte un encaissement affecté déjà reçu dans le chiffre d’affaires à date', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
    poser({ paiements: [affecte('2026-03-10')], categories: [RECETTES] })
    await monter()
    expect(valeur('Recettes encaissées à ce jour')).toBe('900,00 €')
  })

  it('sur un dossier assujetti, compte un encaissement taxé au hors taxe — entier quand il ne l’est plus', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
    poser({ paiements: [affecte('2026-03-10', { montant: 1080, taux_tva: 20 })], categories: [RECETTES], assujetti: true })
    await monter()
    expect(valeur('Recettes encaissées à ce jour')).toBe('900,00 €')
    cleanup()
    poser({ paiements: [affecte('2026-03-10', { montant: 1080, taux_tva: 20 })], categories: [RECETTES], assujetti: false })
    await monter()
    expect(valeur('Recettes encaissées à ce jour')).toBe('1 080,00 €')
  })

  it('ne compte pas un encaissement à venir, ni un mouvement dont la catégorie n’a pas été lue', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
    poser({ paiements: [affecte('2026-04-10'), affecte('2026-03-10', { id: 'l-2', categorie_id: 'cat-inconnue' })], categories: [RECETTES] })
    await monter()
    expect(valeur('Recettes encaissées à ce jour')).toBe('0,00 €')
  })

  // Une catégorie qui manque à la lecture retire son mouvement du chiffre d'affaires, en silence : la
  // projection baisse, et c'est la bonne nouvelle qu'on ne vérifie pas. La lecture partielle se dit.
  it('prévient quand les catégories ne sont lues qu’en partie', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
    const FRAIS: Categorie = { ...RECETTES, id: 'cat-frais', code: 'frais_bancaires', libelle: 'Frais bancaires', compte_comptable: '627000', poste_2035: 'Frais financiers' }
    poser({ paiements: [affecte('2026-03-10')], categories: [RECETTES, FRAIS] })
    faux.muet = { categories: 1 }
    await monter()
    screen.getByText(/Tes données n'ont pas pu être affichées en entier/)
  })
})

// UN ENCAISSEMENT VENTILÉ SUR PLUSIEURS COMPTES (lib/ventilationBanque.ts) — une remise de carte dont
// la banque a retenu sa commission — compte dans le chiffre d'affaires du client par sa part de
// recettes, BRUTE : c'est ce qu'il a facturé, la commission étant une charge. Les parts vivent dans leur
// propre table, que l'écran doit lire.
describe('ClientSimulation — les encaissements ventilés sur plusieurs comptes', () => {
  const RECETTES: Categorie = {
    id: 'cat-recettes', dossier_id: null, code: 'ventes_prestations', libelle: 'Ventes / prestations', ordre: 10,
    compte_comptable: '706000', poste_2035: 'Recettes',
  }
  const FRAIS: Categorie = { ...RECETTES, id: 'cat-frais', code: 'frais_bancaires', libelle: 'Frais bancaires', ordre: 70, compte_comptable: '627000', poste_2035: 'Frais financiers' }
  const remise = (date: string): LigneBancaire => ({
    id: 'l-v', dossier_id: 'dossier-de-test', compte_bancaire_id: 'cb-essai', date, libelle: 'REMISE CB', montant: 870, statut: 'rapprochee',
    piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false,
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: true, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null,
    source_fichier: null, libelle_brut: null, created_at: `${date}T09:00:00Z`, encaissements_de_factures: false,
  })
  const part = (id: string, categorieId: string | null, montant: number): VentilationBancaire => ({
    id, dossier_id: 'dossier-de-test', ligne_bancaire_id: 'l-v', categorie_id: categorieId,
    part_personnelle: categorieId === null, montant, taux_tva: null, created_at: '2026-03-10T09:00:00Z',
  })

  it('compte la recette brute d’une remise, pas le net versé ni la part personnelle', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
    // 870 € versés : 900 € d'honoraires, 50 € d'apport personnel, moins 80 € de commission.
    poser({
      paiements: [remise('2026-03-10')], categories: [RECETTES, FRAIS],
      ventilations: [part('v1', 'cat-recettes', 900), part('v2', null, 50), part('v3', 'cat-frais', -80)],
    })
    await monter()
    expect(valeur('Recettes encaissées à ce jour')).toBe('900,00 €')
  })

  it('prévient quand les parts ne sont lues qu’en partie', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
    poser({
      paiements: [remise('2026-03-10')], categories: [RECETTES, FRAIS],
      ventilations: [part('v1', 'cat-recettes', 950), part('v2', 'cat-frais', -80)],
    })
    faux.muet = { ventilations_bancaires: 1 }
    await monter()
    screen.getByText(/Tes données n'ont pas pu être affichées en entier/)
  })
})

// UNE ÉCHÉANCE DE COTISATION COMPTE À LA DATE ET AU MONTANT DU PRÉLÈVEMENT QUI LA PAIE
// (lib/cotisationRapprochee.ts), comme dans l'Estimation du cabinet et dans la 2035 : « appelées à date »
// ne doit pas dire au client autre chose que ce que son cabinet déclare.
describe('ClientSimulation — les cotisations prélevées', () => {
  const prelevement = (o: Partial<LigneBancaire>): LigneBancaire => ({
    id: 'l-urssaf', dossier_id: 'dossier-de-test', compte_bancaire_id: 'cb-essai', date: '2026-03-06', libelle: 'PRLV URSSAF', montant: -130, statut: 'rapprochee',
    piece_id: null, cotisation_id: 'e2', categorie_id: null, taux_tva: null, prelevement_personnel: false, source_fichier: null,
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null,
    libelle_brut: null, created_at: '2026-03-07T09:00:00Z', encaissements_de_factures: false, ...o,
  })

  it('compte une échéance à la date et au montant de son prélèvement', async () => {
    // Le 20 mars : l'échéance du 5 mars prélevée 130 € le 6, celle du 5 avril prélevée d'avance le 18 mars.
    // « À date » : 100 + 100 + 130 + 100 = 430 €, et non les 300 € des trois échéances échues — le test de
    // la projection, plus haut, garde ce second chiffre quand rien ne les paie.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
    poser({
      cotisations: ECHEANCIER_2026,
      paiements: [prelevement({}), prelevement({ id: 'l-avance', date: '2026-03-18', montant: -100, cotisation_id: 'e3' })],
    })
    await monter()
    expect(valeur('Cotisations appelées à date')).toBe('430,00 €')
    // 430 € sur 2,7 mois, ramenés à douze.
    expect(valeur('Cotisations projetées sur l’année')).toBe('1 935,00 €')
  })
})

// LES VENTES FACTURÉES (ligne 28.6, chantier EC-Q3, étape VF3b3 ; EC3-Q11). La session du client ne lit pas les factures : la
// simulation ne les compte pas jusqu'à VF8, qui lui rendra le total mensuel seul. Elle compte ses pièces comme hier — celle
// qu'un cabinet a désignée exemplaire d'une facture comprise, faute de savoir laquelle est source —, et DIT ce qu'elle ne
// compte pas quand le dossier a basculé, ou quand elle n'a pas pu le lire. Aucune lecture nouvelle : le réglage se lit sur la
// ligne du dossier que sa policy lui ouvre déjà.
describe('ClientSimulation — les ventes facturées', () => {
  const LIGNE = /^Cette simulation ne compte pas encore les factures validées dans l’application/

  async function monterAvec(ventesParLesFactures: boolean | undefined) {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-06-30T10:00:00Z'))
    poser({ recettes: [recette({ facture_id: 'f-designee' })] })
    faux.parTable.dossiers = [{ assujetti_tva: false, mode_comptable: 'tresorerie', ventes_par_les_factures: ventesParLesFactures }]
    await monter()
  }

  it('le dossier a basculé : la simulation dit qu’elle ne compte pas les factures validées, et compte ses pièces comme hier', async () => {
    await monterAvec(true)
    expect(screen.getByText(LIGNE).textContent).toBe(
      'Cette simulation ne compte pas encore les factures validées dans l’application : seulement tes pièces de vente et les '
      + 'recettes que ton cabinet a classées sur ton relevé.',
    )
    // La pièce désignée compte : la simulation ne sait pas qu'elle est l'exemplaire d'une facture source.
    expect(valeur('Recettes encaissées à ce jour')).toBe('600,00 €')
  })

  it('le dossier n’a pas basculé : aucune facture n’est source, la simulation se tait', async () => {
    await monterAvec(false)
    expect(screen.queryByText(LIGNE)).toBeNull()
    expect(valeur('Recettes encaissées à ce jour')).toBe('600,00 €')
  })

  it('le réglage n’a pas pu être lu : la simulation le dit quand même', async () => {
    await monterAvec(undefined)
    screen.getByText(LIGNE)
    cleanup()
    poser({ recettes: [recette()] })
    faux.refusees = new Set(['dossiers'])
    await monter()
    screen.getByText(LIGNE)
  })

  it('ne demande rien des factures ni de leurs encaissements', async () => {
    const { supabase } = await import('../lib/supabase')
    const espion = vi.spyOn(supabase, 'from')
    await monterAvec(true)
    const tables = espion.mock.calls.map(([t]) => String(t))
    espion.mockRestore()
    expect(tables).toContain('dossiers')
    expect(tables.filter((t) => ['factures_emises', 'facture_lignes', 'encaissements_factures', 'encaissements_factures_taux'].includes(t))).toEqual([])
    // Le drapeau de l'étape VF8e baissé, comme dans ce lot : sa fonction non plus.
    expect(faux.appels.map((a) => a.nom)).toEqual(['droits_sur_le_dossier'])
  })
})

// LES VENTES FACTURÉES, LE DRAPEAU LEVÉ (chantier EC-Q3, étape VF8e ; VF8-Q2). La base rend, d'un dossier basculé, le total
// hors taxe de chaque mois de l'année et ses factures et avoirs sources (lib/simulationVentesFacturees.ts) : l'écran les
// compte quand la lecture est revenue entière, et l'exemplaire d'une facture source n'y compte plus comme une pièce ; sinon,
// il dit le manque, ne projette rien et garde la phrase d'aujourd'hui. Le drapeau est faux dans ce lot : ce bloc le lève par
// la doublure du module ; le bloc d'au-dessus garde l'état baissé.
describe('ClientSimulation — les ventes facturées, le drapeau levé (VF8e)', () => {
  const SOURCE = 'aaaaaaaa-0000-4000-8000-000000000101'
  const AUTRE = 'aaaaaaaa-0000-4000-8000-000000000999'
  const PHRASE = /^Cette simulation ne compte pas encore les factures validées dans l’application/
  const BANDEAU = 'Tes factures validées dans l’application n\'ont pas pu être affichées en entier. Recharge la page : ta '
    + 'projection ne s’affiche pas sans elles.'

  // Le 30 juin 2026, un dossier basculé : l'exemplaire de la facture source SOURCE (600 €) et celui d'une facture qui ne
  // l'est pas (300 €), deux pièces de vente validées.
  function poserLeve(o: Parameters<typeof poser>[0] = {}, reglage: boolean = true) {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-06-30T10:00:00Z'))
    poser({ recettes: [recette({ facture_id: SOURCE }), recette({ id: 'r2', montant_ttc: 300, facture_id: AUTRE })], ...o })
    faux.parTable.dossiers = [{ assujetti_tva: false, mode_comptable: o.modeComptable ?? 'tresorerie', ventes_par_les_factures: reglage }]
    faux.drapeau = true
  }

  it('compte le total de chaque mois écoulé, et l’exemplaire d’une facture source ne compte plus — celui d’une autre, si', async () => {
    poserLeve()
    faux.ventes = { data: { par_mois: { '2026-02': 10000, '2026-05': 5000, '2026-07': 99900 }, sources: [SOURCE] }, error: null }
    await monter()
    // 300 € de la pièce qui n'est pas l'exemplaire d'une source, 100 € et 50 € des mois écoulés ; juillet n'est pas encore là.
    expect(valeur('Recettes encaissées à ce jour')).toBe('450,00 €')
    expect(faux.appels.filter((a) => a.nom === 'ventes_facturees_de_la_simulation'))
      .toEqual([{ nom: 'ventes_facturees_de_la_simulation', args: { p_dossier_id: 'dossier-de-test', p_annee: 2026 } }])
    expect(screen.queryByText(PHRASE)).toBeNull()
    expect(screen.queryByText(BANDEAU)).toBeNull()
  })

  // A8Q5-Q2 (migration `reprises_au_client`) : la pièce qui est l'original d'une facture reprise (PC, 200 €, jamais payée) ne
  // compte plus que ses paiements — aucun —, le drapeau des reprises levé ; le registre de sa facture reprise compte le reste.
  const PC = 'c0000000-0000-4000-8000-000000000001'
  const AVEC_LA_PIECE_CITEE = [recette({ facture_id: SOURCE }), recette({ id: 'r2', montant_ttc: 300, facture_id: AUTRE }), recette({ id: PC, montant_ttc: 200 })]

  it('A8Q5-Q2, le drapeau des reprises baissé : les pièces citées ne sont pas demandées, la pièce compte comme hier', async () => {
    poserLeve({ recettes: AVEC_LA_PIECE_CITEE })
    faux.ventes = { data: { par_mois: { '2026-02': 10000, '2026-05': 5000 }, sources: [SOURCE] }, error: null }
    faux.piecesCitees = { data: [PC], error: null }
    await monter()
    expect(valeur('Recettes encaissées à ce jour')).toBe('650,00 €')
    expect(faux.appels.map((a) => a.nom)).not.toContain('pieces_citees_de_la_simulation')
  })

  it('A8Q5-Q2, le drapeau des reprises levé : la pièce citée ne compte que ses paiements, et l’appel nomme le dossier', async () => {
    poserLeve({ recettes: AVEC_LA_PIECE_CITEE })
    DRAPEAU_DES_REPRISES_AU_CLIENT.REPRISES_AU_CLIENT_PREVUES = true
    faux.ventes = { data: { par_mois: { '2026-02': 10000, '2026-05': 5000 }, sources: [SOURCE] }, error: null }
    faux.piecesCitees = { data: [PC], error: null }
    await monter()
    expect(valeur('Recettes encaissées à ce jour')).toBe('450,00 €')
    expect(faux.appels.filter((a) => a.nom === 'pieces_citees_de_la_simulation'))
      .toEqual([{ nom: 'pieces_citees_de_la_simulation', args: { p_dossier_id: 'dossier-de-test' } }])
  })

  it('A8Q5-Q2, le drapeau levé, les pièces citées refusées : le bandeau, aucune projection — jamais la pièce comptée en entier', async () => {
    poserLeve({ recettes: AVEC_LA_PIECE_CITEE })
    DRAPEAU_DES_REPRISES_AU_CLIENT.REPRISES_AU_CLIENT_PREVUES = true
    faux.piecesCitees = { data: null, error: { message: 'Accès refusé à ce dossier.' } }
    await monter()
    await screen.findByText(BANDEAU)
    expect(screen.queryByText('650,00 €')).toBeNull()
  })

  it('en engagement, le CA facturé à date', async () => {
    poserLeve({ modeComptable: 'engagement' })
    faux.ventes = { data: { par_mois: { '2026-06': 12345 }, sources: [SOURCE] }, error: null }
    await monter()
    expect(valeur('Facturé à ce jour')).toBe('423,45 €')
  })

  it('un dossier qui n’a pas basculé : rien à compter, la pièce désignée compte comme hier, et la phrase se tait', async () => {
    poserLeve({}, false)
    faux.ventes = { data: { par_mois: {}, sources: [] }, error: null }
    await monter()
    expect(valeur('Recettes encaissées à ce jour')).toBe('900,00 €')
    expect(screen.queryByText(PHRASE)).toBeNull()
  })

  it('la lecture refusée : le bandeau, aucune projection, et la phrase d’aujourd’hui', async () => {
    poserLeve()
    faux.ventes = { data: null, error: { message: 'Accès refusé à ce dossier.', code: '42501' } }
    await monter()
    expect(screen.getByText(BANDEAU).getAttribute('title')).toBe('ventes facturées refusées : Accès refusé à ce dossier.')
    expect(screen.getByRole('heading', { name: 'Projection 2026' })).toBeTruthy()
    for (const libelle of ['Recettes encaissées à ce jour', 'Recettes projetées sur l’année', 'Cotisations appelées à date', 'Cotisations projetées sur l’année']) {
      expect(screen.queryByText(libelle)).toBeNull()
    }
    expect(screen.queryByText(/€/)).toBeNull()
    screen.getByText(PHRASE)
  })

  it('une valeur illisible — un mois d’une autre année — : de même', async () => {
    poserLeve()
    faux.ventes = { data: { par_mois: { '2025-12': 100 }, sources: [] }, error: null }
    await monter()
    expect(screen.getByText(BANDEAU).getAttribute('title')).toBe('ventes facturées illisibles')
    expect(screen.queryByText('Recettes encaissées à ce jour')).toBeNull()
    screen.getByText(PHRASE)
  })

  it('l’écran resté ouvert au passage d’une année relit les ventes de la nouvelle, et n’en compte aucune d’une autre', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-31T10:00:00Z'))
    poser()
    faux.parTable.dossiers = [{ assujetti_tva: false, mode_comptable: 'tresorerie', ventes_par_les_factures: true }]
    faux.drapeau = true
    faux.ventes = { data: { par_mois: { '2026-12': 20000 }, sources: [] }, error: null }
    const { rerender } = render(<ClientSimulation />)
    await screen.findByRole('heading', { name: 'Projection 2026' })
    expect(valeur('Recettes encaissées à ce jour')).toBe('200,00 €')
    vi.setSystemTime(new Date('2027-02-15T10:00:00Z'))
    faux.ventes = { data: { par_mois: { '2027-01': 7000 }, sources: [] }, error: null }
    rerender(<ClientSimulation />)
    // Tant que celles de 2027 ne sont pas revenues, les ventes lues pour 2026 ne valent pas : l'écran attend.
    expect(screen.getByText('Chargement…')).toBeTruthy()
    await screen.findByRole('heading', { name: 'Projection 2027' })
    expect(valeur('Recettes encaissées à ce jour')).toBe('70,00 €')
    expect(faux.appels.filter((a) => a.nom === 'ventes_facturees_de_la_simulation').map((a) => (a.args as { p_annee: number }).p_annee))
      .toEqual([2026, 2027])
  })

  it('une lecture plus lente, celle d’une année passée, n’écrit pas après celle qui l’a remplacée', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-31T10:00:00Z'))
    poser()
    faux.parTable.dossiers = [{ assujetti_tva: false, mode_comptable: 'tresorerie', ventes_par_les_factures: true }]
    faux.drapeau = true
    let rendre2026: (r: { data: unknown; error: unknown }) => void = () => undefined
    faux.ventesRetenues = new Promise((r) => { rendre2026 = r })
    const { rerender } = render(<ClientSimulation />)
    vi.setSystemTime(new Date('2027-02-15T10:00:00Z'))
    faux.ventesRetenues = null
    faux.ventes = { data: { par_mois: { '2027-01': 7000 }, sources: [] }, error: null }
    rerender(<ClientSimulation />)
    await screen.findByRole('heading', { name: 'Projection 2027' })
    expect(valeur('Recettes encaissées à ce jour')).toBe('70,00 €')
    // La réponse de 2026 arrive après celle de 2027 : elle n'écrit rien.
    await act(async () => { rendre2026({ data: { par_mois: { '2026-12': 20000 }, sources: [] }, error: null }) })
    expect(screen.getByRole('heading', { name: 'Projection 2027' })).toBeTruthy()
    expect(valeur('Recettes encaissées à ce jour')).toBe('70,00 €')
    expect(faux.appels.filter((a) => a.nom === 'ventes_facturees_de_la_simulation').map((a) => (a.args as { p_annee: number }).p_annee))
      .toEqual([2026, 2027])
  })

  it('ne demande toujours rien des factures ni de leurs encaissements : la seule fonction de la base', async () => {
    const { supabase } = await import('../lib/supabase')
    const espion = vi.spyOn(supabase, 'from')
    poserLeve()
    await monter()
    const tables = espion.mock.calls.map(([t]) => String(t))
    espion.mockRestore()
    expect(tables.filter((t) => ['factures_emises', 'facture_lignes', 'encaissements_factures', 'encaissements_factures_taux'].includes(t))).toEqual([])
    expect(faux.appels.map((a) => a.nom).sort()).toEqual(['droits_sur_le_dossier', 'ventes_facturees_de_la_simulation'])
  })
})


// LA CAISSE, LE DRAPEAU LEVÉ (ligne 26.6, étape C3a) : la session du client ne la lit pas — aucune table de la caisse n'est
// demandée —, la projection est celle d'hier, et la simulation dit qu'elle ne compte pas les recettes en espèces, pour un
// dossier en trésorerie, le seul qui en tienne une. Le drapeau baissé, la phrase se tait (tous les cas ci-dessus).
describe('ClientSimulation — la caisse, le drapeau levé', () => {
  const PHRASE = 'Cette simulation ne compte pas tes recettes en espèces : ta caisse n’y entre pas.'

  it('dit qu’elle ne compte pas les espèces, sans lire la caisse ni changer un chiffre', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
    poser({ recettes: [recette()] })
    await monter()
    const avant = valeur('Recettes encaissées à ce jour')
    expect(screen.queryByText(PHRASE)).toBeNull()
    cleanup()
    drapeauCaisse.leve = true
    poser({ recettes: [recette()] })
    await monter()
    expect(screen.getByText(PHRASE)).toBeTruthy()
    expect(valeur('Recettes encaissées à ce jour')).toBe(avant)
    expect(Object.keys(faux.parTable)).not.toContain('operations_caisse')
  })

  it('en engagement, elle se tait : la base n’y tient pas de caisse', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
    drapeauCaisse.leve = true
    poser({ recettes: [recette()], modeComptable: 'engagement' })
    await monter()
    expect(screen.queryByText(PHRASE)).toBeNull()
  })
})

// SIM-COUV-Q1 (A), préparée le 24/12/2026 : au 1er février, sans le relevé de janvier, la simulation disait 0,00 € encaissés et
// 0,00 € projetés — un faux zéro. Levé, elle attend le relevé du mois écoulé non couvert (la règle de « Mon année ») ; baissé,
// la projection d'hier, sans aucune lecture de plus.
describe('ClientSimulation — la projection attend le relevé (SIM-COUV-Q1 (A))', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-02-01T10:00:00Z'))
  })
  const PHRASE = 'Ta simulation attend le relevé de janvier : tant que ce mois n’est pas couvert par un relevé contrôlé, tes recettes à '
    + 'ce jour seraient comptées trop bas, et ta projection avec elles. Dernier mois couvert : décembre 2026.'

  it('baissé : le faux zéro d’hier, et rien n’est demandé', async () => {
    poser()
    couverture.rendu = { ok: true, recu: (m) => m <= '2026-12', premierJourControle: '2024-01-01' }
    await monter()
    expect(valeur('Recettes encaissées à ce jour')).toBe('0,00 €')
    expect(screen.queryByTestId('projection-attend-le-releve')).toBeNull()
    expect(couverture.appels).toBe(0)
  })

  it('levé : janvier non couvert, les quatre chiffres se taisent, le mois attendu et le dernier couvert se disent', async () => {
    poser({ reperes: [repere({ annee: 2026 })] })
    couverture.leve = true
    couverture.rendu = { ok: true, recu: (m) => m <= '2026-12', premierJourControle: '2024-01-01' }
    await monter()
    expect(screen.getByTestId('projection-attend-le-releve').textContent).toBe(PHRASE)
    for (const libelle of ['Recettes encaissées à ce jour', 'Recettes projetées sur l’année', 'Cotisations appelées à date', 'Cotisations projetées sur l’année']) {
      expect(screen.queryByText(libelle), libelle).toBeNull()
    }
    expect(couverture.appels).toBe(1)
    // Les comptes se lisent par les colonnes que « Ma banque » montre au client, jamais leur compte du plan.
    expect(couverture.lecteur).toBe('client')
    // Les repères restent : le cabinet les a saisis.
    expect(screen.getByRole('cell', { name: '2026' })).toBeTruthy()
  })

  // SIM-MOIS-Q1 (A) : février sans relevé, la simulation compte et annualise jusqu'au 31 janvier, et le dit : 600 € sur un mois.
  it('levé : janvier couvert, la simulation se calcule jusqu’au 31 janvier, le dernier jour couvert, et le dit', async () => {
    poser({ recettes: [recette({ date_piece: '2027-01-12' })] })
    couverture.leve = true
    couverture.rendu = { ok: true, recu: (m) => m <= '2027-01', premierJourControle: '2024-01-01' }
    await monter()
    expect(screen.queryByTestId('projection-attend-le-releve')).toBeNull()
    expect(valeur('Recettes encaissées au 31/01/2027')).toBe('600,00 €')
    expect(valeur('Recettes projetées sur l’année')).toBe('7 200,00 €')
    expect(screen.getByTestId('projection-periode').textContent).toBe(phraseDeLaBorneAuClient(2027, '2027-01-31', 1, true))
  })

  // SIM-COUV-Q2 : le principal couvert jusqu'à janvier, un second compte qui a des mouvements mais aucun relevé contrôlé ; la règle du
  // dossier (`recu`) ne reçoit donc aucun mois.
  const DEUX_COMPTES = {
    ok: true as const, recu: (_mois: string) => false, premierJourControle: '2024-01-01',
    parCompte: [
      { nom: 'Courant', premierJourControle: '2024-01-01', attendu: () => true, recu: (m: string) => m <= '2027-01', couverture: couvertureSelon((m) => m <= '2027-01') },
      { nom: 'Livret', premierJourControle: null, attendu: () => true, recu: () => false, couverture: couvertureSelon(() => false) },
    ] satisfies CompteDeLaProjection[],
  }

  it('SIM-COUV-Q2, le défaut d’aujourd’hui : un second compte sans relevé contrôlé tait la simulation, « aucun mois couvert »', async () => {
    poser({ recettes: [recette({ date_piece: '2027-01-12' })] })
    couverture.leve = true
    couverture.rendu = DEUX_COMPTES
    await monter()
    expect(screen.getByTestId('projection-attend-le-releve').textContent).toMatch(/Aucun mois n’est encore couvert par un relevé contrôlé\.$/)
    expect(screen.queryByTestId('projection-comptes-sans-releve')).toBeNull()
  })

  it('SIM-COUV-Q2 (A) levé : la simulation se calcule et nomme le compte qu’elle n’attend pas', async () => {
    poser({ recettes: [recette({ date_piece: '2027-01-12' })] })
    couverture.leve = true
    couverture.parCompte = true
    couverture.rendu = DEUX_COMPTES
    await monter()
    expect(screen.queryByTestId('projection-attend-le-releve')).toBeNull()
    expect(screen.getByTestId('projection-comptes-sans-releve').textContent).toBe(phraseDesComptesSansReleveAuClient(['Livret']))
    expect(valeur('Recettes encaissées au 31/01/2027')).toBe('600,00 €')
  })

  it('levé : aucun relevé contrôlé au dossier (tenu par ses pièces), la projection parle comme hier et le dit', async () => {
    poser({ recettes: [recette({ date_piece: '2027-01-12' })] })
    couverture.leve = true
    couverture.rendu = { ok: true, recu: () => false, premierJourControle: null }
    await monter()
    expect(screen.queryByTestId('projection-attend-le-releve')).toBeNull()
    expect(screen.getByTestId('projection-sans-releve-controle').textContent).toBe(SIMULATION_SANS_RELEVE_CONTROLE)
    expect(valeur('Recettes encaissées à ce jour')).toBe('600,00 €')
  })

  it('baissé : la phrase du dossier sans relevé contrôlé ne se dit pas', async () => {
    poser()
    couverture.rendu = { ok: true, recu: () => false, premierJourControle: null }
    await monter()
    expect(screen.queryByTestId('projection-sans-releve-controle')).toBeNull()
  })

  it('levé : les mois reçus illisibles, la projection muette et le bandeau', async () => {
    poser()
    couverture.leve = true
    couverture.rendu = { ok: false, motif: 'lecture incomplète des relevés contrôlés' }
    await monter()
    expect(screen.getByTestId('projection-muette').textContent).toBe(PROJECTION_MUETTE)
    expect(screen.queryByTestId('projection-attend-le-releve')).toBeNull()
  })

  it('levé, en engagement : rien n’attend le relevé, même illisible', async () => {
    poser({ modeComptable: 'engagement' })
    couverture.leve = true
    couverture.rendu = { ok: false, motif: 'lecture incomplète des relevés contrôlés' }
    await monter()
    expect(screen.queryByTestId('projection-muette')).toBeNull()
    expect(screen.queryByTestId('projection-attend-le-releve')).toBeNull()
    expect(screen.getByText('Facturé à ce jour')).toBeTruthy()
  })
})
