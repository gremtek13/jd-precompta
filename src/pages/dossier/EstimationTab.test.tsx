import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import EstimationTab from './EstimationTab'
import { PLAN_PAR_DEFAUT } from '../../lib/planComptable'
import type {
  Categorie, CotisationDeclaree, ModeComptable, Piece, ReferenceAnnuelle, ReferencePosteAnnuel,
} from '../../lib/types'
import type { Predicat } from '../../test/filtresPostgrest'
import { anneeEtMoisEcoules } from '../../lib/format'
import { PROJECTION_SANS_RELEVE_CONTROLE, phraseDeLaBorneAuCabinet, phraseDesComptesSansReleveAuCabinet, type CompteDeLaProjection } from '../../lib/projectionAttendLeReleve'
import { couvertureSelon } from '../../test/moisRecusDuReleve'
// L'année des essais se lit au jour de Paris, comme l'écran (`anneeEtMoisEcoules`), jamais par `getFullYear` : l'horloge de la
// machine disait encore 2026 sous TZ=UTC le 31/12/2026 à 23 h 30, quand l'écran compte déjà 2027 (rejoué sous faketime le 24/12/2026).

// LE CALCUL EST DANS `lib/estimation.ts`, TESTÉ — CE QUI SE JOUE ICI EST LE CÂBLAGE.
//
// Deux écrivains alimentaient `references_postes_annuels` avec deux conventions de signe : le bouton
// « Calculer le détail par poste » écrivait des montants NÉGATIFS pour une charge, le formulaire
// juste au-dessus ce que le cabinet tape. Les deux s'affichent dans le même tableau, sous un titre
// qui dit « autres charges ».
//
// Et l'écran porte DEUX jeux de pièces — `piecesValidees` et `recettesValidees` — dont CLAUDE.md
// raconte qu'un nom y a déjà menti. Se tromper d'argument ne se verrait pas au type, les deux étant
// des `Piece[]` : c'est ce qu'aucun test de `src/lib` ne peut voir.
// LA CAISSE (ligne 26.6, étape C3a) : sa lecture est celle du module (le drapeau baissé, la caisse absente, sans appel au
// réseau) tant qu'un cas n'en pose pas une autre — lue en entier, lue en partie —, pour jouer l'écran le drapeau levé.
const caisseDuTest = vi.hoisted(() => ({ lecture: null as null | ((dossierId: string) => unknown) }))
vi.mock('../../lib/caisseLecture', async (original) => {
  const vrai = await original<typeof import('../../lib/caisseLecture')>()
  return {
    ...vrai,
    lireLaCaisse: (dossierId: string) => (caisseDuTest.lecture ? Promise.resolve(caisseDuTest.lecture(dossierId)) : vrai.lireLaCaisse(dossierId)),
  }
})
afterEach(() => { caisseDuTest.lecture = null })

// RETVERS-Q1 : le drapeau `VERSION_DES_REPERES_PREVUE`, levé depuis que sa migration est en production (273, 30/11/2026), joué
// dans ses deux états par un accesseur (le code d'hier reste pour le retour). BAISSÉ par défaut ici, contre la production, et
// voulu : les tests du calcul des repères (une vingtaine) lisent les totaux dans ce qu'écrit l'upsert d'hier, et ces totaux se
// calculent avant l'embranchement, identiques dans les deux états ; le câblage du drapeau levé (le describe RETVERS-Q1, qui le
// lève dans son beforeEach) se joue sur les écritures doublées. Levé, les écritures du module sont doublées — leur forme se joue dans
// lib/versionDesReperes.test.ts — : ce qui se joue ici est le câblage (la ligne lue passée, le message dit, la relecture, le
// verrou). Le reste du module (la ligne lue d'une année, la phrase d'un détail refusé en route) est le vrai.
const reperesDuTest = vi.hoisted(() => ({
  leve: false,
  appels: [] as { fonction: string; args: unknown[] }[],
  refus: null as null | { message: string; changee: boolean },
  issue: null as null | { ecrits: number; refus: { message: string; changee: boolean } | null },
  porte: null as Promise<void> | null,
}))
vi.mock('../../lib/versionDesReperes', async (original) => {
  const vrai = await original<typeof import('../../lib/versionDesReperes')>()
  const doubler = (fonction: string, rendu: () => unknown) => async (...args: unknown[]) => {
    reperesDuTest.appels.push({ fonction, args })
    await reperesDuTest.porte
    return rendu()
  }
  return {
    ...vrai,
    get VERSION_DES_REPERES_PREVUE() { return reperesDuTest.leve },
    enregistrerRepereAnnuel: doubler('repere', () => reperesDuTest.refus),
    enregistrerPosteAnnuel: doubler('poste', () => reperesDuTest.refus),
    enregistrerPostesCalcules: doubler('postes', () => reperesDuTest.issue ?? { ecrits: 0, refus: null }),
  }
})
afterEach(() => {
  reperesDuTest.leve = false
  reperesDuTest.appels = []
  reperesDuTest.refus = null
  reperesDuTest.issue = null
  reperesDuTest.porte = null
})

const faux = vi.hoisted(() => ({
  pieces: [] as unknown[],
  categories: [] as unknown[],
  immobilisations: [] as unknown[],
  upserts: [] as Record<string, unknown>[],
  upsertsAnnuels: [] as Record<string, unknown>[],
  // Le serveur qui cesse de rendre les pièces au-delà de N tout en annonçant le vrai total : la
  // panne qui produit une lecture INCOMPLÈTE (voir lib/lectureComplete.ts).
  muetPieces: null as number | null,
  cotisations: [] as unknown[],
  // Les mouvements rapprochés, qui datent chaque pièce comme dans la 2035 (lib/rattachement.ts).
  paiements: [] as unknown[],
  // Les parts des mouvements ventilés sur plusieurs comptes (lib/ventilationBanque.ts).
  ventilations: [] as unknown[],
  // Les parts des virements qui règlent plusieurs pièces (lib/reglementGroupe.ts).
  reglements: [] as unknown[],
  // Les tables dont la lecture est REFUSÉE : `lireTout` les rend incomplètes, sans aucune ligne.
  refusees: new Set<string>(),
  // Les lectures d'une ancienne 2035 demandées — chacune FACTURÉE —, la porte qui retient leur réponse, et l'échec
  // qu'un test peut leur faire rendre.
  extractions: 0,
  porteExtraction: null as Promise<void> | null,
  erreurExtraction: null as Error | null,
  // Les repères en base, et le retrait que la base refuse (avec sa raison).
  references: [] as unknown[],
  referencesPostes: [] as unknown[],
  refusRetrait: null as string | null,
  // Les suppressions envoyées : deux clics du même rendu n'en envoient qu'une.
  suppressions: 0,
  // La porte qui retient la lecture des écritures libres : l'onglet rendu, elles ne sont pas encore revenues.
  porteLibres: null as Promise<void> | null,
  // Les écritures libres de l'expert-comptable (EL4-Q1), lues par `useEcrituresLibres` (le drapeau levé) : vides par défaut.
  ecrituresLibres: [] as unknown[],
  // Les lectures des repères et de leurs postes (RETVERS-Q1) : une écriture refusée parce que changée depuis les relit.
  lecturesDesReperes: 0,
}))

// Doublée pour ne rien facturer : ce qui se joue ici est le NOMBRE de lectures, pas ce qu'elles lisent.
// SIM-COUV-Q1 (A), préparée le 24/12/2026 : le drapeau, baissé sauf dans le bloc qui le lève, et la lecture des mois reçus du
// relevé (la règle de « Mon année », gardée par ses propres tests), doublée : ce qu'elle rend, et ses appels.
const couverture = vi.hoisted(() => ({
  leve: false,
  // SIM-COUV-Q2 (A), préparée le 25/12/2026 : le second drapeau, et les comptes un par un que la lecture rend.
  parCompte: false,
  rendu: { ok: true, recu: (_mois: string) => true, premierJourControle: '2024-01-01' } as
    { ok: true; recu: (mois: string) => boolean; premierJourControle: string | null; parCompte?: readonly CompteDeLaProjection[] } | { ok: false; motif: string },
  lecteur: null as string | null,
  appels: 0,
}))
vi.mock('../../lib/projectionAttendLeReleveDrapeau', () => ({
  get PROJECTION_ATTEND_LE_RELEVE_PREVUE() { return couverture.leve },
  get PROJECTION_ATTEND_PAR_COMPTE_PREVUE() { return couverture.parCompte },
}))
// SIM-MOIS-Q1 (A) : la règle du dossier complétée d'un seul compte qui la suit, quand le cas ne donne pas les siens (src/test/moisRecusDuReleve.ts).
vi.mock('../../lib/exportParPeriodeLecture', async () => {
  const { avecSesComptes } = await import('../../test/moisRecusDuReleve')
  return {
    lireLesMoisRecusDuReleve: (_dossier: string, lecteur: string) => {
      couverture.appels += 1; couverture.lecteur = lecteur; return Promise.resolve(avecSesComptes(couverture.rendu))
    },
  }
})
afterEach(() => { couverture.leve = false; couverture.parCompte = false; couverture.rendu = { ok: true, recu: () => true, premierJourControle: '2024-01-01' }; couverture.appels = 0; couverture.lecteur = null })

vi.mock('../../lib/extraction', () => ({
  extractPiece: async () => {
    faux.extractions += 1
    await faux.porteExtraction
    if (faux.erreurExtraction) throw faux.erreurExtraction
    return { lecture_2035: { recettes: 52000, charges_sociales_personnelles: 9000, resultat: null } }
  },
}))

vi.mock('../../lib/supabase', async () => {
  const { filtrer, predicatNot, predicatOr } = await import('../../test/filtresPostgrest')
  function chaine(table: string) {
    let venteSeulement = false
    let debut = 0
    let fin = Number.MAX_SAFE_INTEGER
    // `.not` et `.or` sont APPLIQUÉS (voir src/test/filtresPostgrest.ts) : acceptés sans effet, ils
    // laissaient ce test vert avec la lecture des mouvements rapprochés restreinte à ceux qui portent
    // une pièce — l'estimation perdait alors les recettes affectées sans qu'un test tombe.
    const predicats: Predicat[] = []
    let suppression = false
    let ecriture = false
    let idVise: unknown = undefined
    const c: Record<string, unknown> = {}
    Object.assign(c, {
      select: () => c,
      eq: (colonne: string, valeur: unknown) => {
        if (colonne === 'type_piece' && valeur === 'vente') venteSeulement = true
        if (colonne === 'id') idVise = valeur
        return c
      },
      or: (expression: string) => { predicats.push(predicatOr(expression)); return c },
      not: (colonne: string, operateur: string, valeur: unknown) => { predicats.push(predicatNot(colonne, operateur, valeur)); return c },
      order: () => c, in: () => c,
      delete: () => { suppression = true; return c },
      // VERS-Q4 : la suppression lit la ligne retirée (`.select('id').maybeSingle()`), rendue par `then` ci-dessous.
      maybeSingle: () => c,
      range: (d: number, f: number) => { debut = d; fin = f; return c },
      upsert: (valeur: Record<string, unknown>) => {
        ecriture = true
        if (table === 'references_postes_annuels') faux.upserts.push(valeur)
        if (table === 'references_annuelles') faux.upsertsAnnuels.push(valeur)
        return c
      },
      then: (suite: (r: unknown) => unknown) => {
        // `pieces` est lu DEUX fois par cet écran : une fois restreint aux ventes
        // (`recettesValidees`), une fois pour toutes les validées (`piecesValidees`). Le faux
        // respecte la distinction, sans quoi le test ne pourrait pas voir l'écran se tromper de jeu.
        if (suppression) {
          // Refusé, le retrait n'applique rien : la relecture rend le repère toujours là.
          faux.suppressions += 1
          if (faux.refusRetrait) return Promise.resolve({ data: null, error: { message: faux.refusRetrait } }).then(suite)
          const garder = (l: unknown) => (l as { id: unknown }).id !== idVise
          // Comme la base : une ligne déjà partie n'est plus rendue par `.select('id').maybeSingle()`.
          const lignes = table === 'references_annuelles' ? faux.references : faux.referencesPostes
          if (lignes.every(garder)) return Promise.resolve({ data: null, error: null }).then(suite)
          if (table === 'references_annuelles') faux.references = faux.references.filter(garder)
          if (table === 'references_postes_annuels') faux.referencesPostes = faux.referencesPostes.filter(garder)
          return Promise.resolve({ data: { id: idVise }, error: null }).then(suite)
        }
        if (!ecriture && (table === 'references_annuelles' || table === 'references_postes_annuels')) faux.lecturesDesReperes += 1
        if (faux.refusees.has(table)) {
          return Promise.resolve({ data: null, error: { message: 'permission denied' }, count: null }).then(suite)
        }
        const donnees = filtrer(table === 'pieces'
          ? (venteSeulement ? faux.pieces.filter((p) => (p as Piece).type_piece === 'vente') : faux.pieces)
          : table === 'categories' ? faux.categories
          : table === 'immobilisations' ? faux.immobilisations
          : table === 'cotisations_declarees' ? faux.cotisations
          : table === 'lignes_bancaires' ? faux.paiements
          : table === 'ventilations_bancaires' ? faux.ventilations
          : table === 'reglements_groupes' ? faux.reglements
          : table === 'references_annuelles' ? faux.references
          : table === 'references_postes_annuels' ? faux.referencesPostes
          : table === 'ecritures_libres' ? faux.ecrituresLibres : [], predicats)
        if (table === 'pieces' && faux.muetPieces != null) {
          const rendu = donnees.slice(debut, Math.min(fin + 1, faux.muetPieces))
          return Promise.resolve({ data: rendu, error: null, count: donnees.length }).then(suite)
        }
        if (table === 'ecritures_libres' && faux.porteLibres) {
          return faux.porteLibres.then(() => ({ data: donnees, error: null, count: donnees.length })).then(suite)
        }
        return Promise.resolve({ data: donnees, error: null, count: donnees.length }).then(suite)
      },
    })
    return c
  }
  return { supabase: { from: (table: string) => chaine(table) } }
})

// TYPÉ SANS `as` : le compilateur vérifie alors chaque champ contre la table — le remède appliqué à
// `ChecklistTab`, `BanqueTab` puis `PiecesTab` après qu'un `devise: null` impossible en base eut fait
// prouver autre chose à un test.
function pieceDeTest(o: Partial<Piece> = {}): Piece {
  return {
    id: 'p1', dossier_id: 'dossier-de-test', uploaded_by: null, source: 'upload',
    storage_path: 'dossier/f.pdf', nom_fichier: 'f.pdf', storage_hash: null,
    date_piece: '2025-03-01', tiers: 'Bailleur', montant_ht: 1000, montant_tva: null,
    montant_ttc: 1200, devise: 'EUR', montant_devise: null, taux_change: null,
    conversion_source: null, categorie_id: 'cat-loyer', sous_dossier_id: null, type_piece: 'achat',
    statut: 'validee', confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, part_personnelle_centimes: null, vente_hors_des_factures: false,
    created_at: '2025-03-01T09:00:00Z', updated_at: '2025-03-01T09:00:00Z', ...o,
  }
}

// Sans `as`, là encore : la première version de ce jeu d'essai portait un champ `nom` et un `type`
// que `Categorie` n'a pas (elle porte `code` et `libelle`), et c'est le compilateur qui l'a dit.
function categorieDeTest(o: Partial<Categorie> = {}): Categorie {
  return {
    id: 'cat-loyer', dossier_id: null, code: '613200', libelle: 'Loyer', ordre: 1,
    compte_comptable: '613200', poste_2035: 'Loyer', ...o,
  }
}

function cotisationDeTest(o: Partial<CotisationDeclaree> = {}): CotisationDeclaree {
  return {
    id: 'e1', dossier_id: 'dossier-de-test', echeance: '2026-01-05', montant_appele: 100,
    montant_verse: null, montant_csg_crds: null, previsionnel: false,
    created_at: '2026-01-02T09:00:00Z', paiement_personnel_le: null, ...o,
  }
}

// Le montant affiché sous un libellé, espaces normalisés (`Intl` sépare les milliers par une espace
// fine insécable).
function valeur(libelle: string): string {
  const bloc = screen.getByText(libelle).parentElement as HTMLElement
  return (bloc.querySelector('strong')?.textContent ?? '').replace(/\s/g, ' ')
}

async function rendre(assujettiTva = true, modeComptable: ModeComptable = 'tresorerie') {
  render(<EstimationTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="dossier-de-test" assujettiTva={assujettiTva} modeComptable={modeComptable} />)
  return screen.findByRole('button', { name: 'Calculer le détail par poste' })
}

describe('EstimationTab — détail par poste', () => {
  // Le jour est FIXÉ (24/12/2026) : le détail par poste s'écrit pour l'exercice précédent, et les pièces d'essai sont de 2025 — à
  // l'heure de la machine, ces cas échouaient dès le 1er janvier 2027.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
  })
  afterEach(() => { vi.useRealTimers() })

  it('enregistre des montants POSITIFS pour une charge', async () => {
    faux.pieces = [pieceDeTest()]
    faux.categories = [categorieDeTest()]
    faux.immobilisations = []
    faux.upserts = []

    const bouton = await rendre()
    await act(async () => { bouton.click() })

    expect(faux.upserts).toHaveLength(1)
    expect(faux.upserts[0]).toMatchObject({ annee: 2025, poste: 'Loyer', montant: 1000 })
  })

  it('n’écrit aucune recette dans une carte intitulée « autres charges »', async () => {
    // Et le test le prouve sur un jeu qui contient les DEUX : sans la charge à côté, « n'écrit pas
    // la recette » serait satisfait par un écran qui n'écrit jamais rien.
    faux.pieces = [
      pieceDeTest({ id: 'charge' }),
      pieceDeTest({ id: 'recette', type_piece: 'vente', categorie_id: 'cat-hono', montant_ht: 4500 }),
    ]
    faux.categories = [categorieDeTest(), categorieDeTest({ id: 'cat-hono', code: '706000', libelle: 'Honoraires', poste_2035: 'Honoraires' })]
    faux.immobilisations = []
    faux.upserts = []

    const bouton = await rendre()
    await act(async () => { bouton.click() })

    expect(faux.upserts.map((u) => u.poste)).toEqual(['Loyer'])
  })

  it('n’écrit pas une dépense capitalisée, qui serait comptée deux fois', async () => {
    // Une pièce immobilisée est déjà couverte par son amortissement : la porter aussi en charge
    // courante la compterait deux fois. Trouvé par mutation — l'écran peut très bien appeler le bon
    // calcul en lui passant un ensemble vide, et aucun test de `src/lib` ne le verrait.
    faux.pieces = [pieceDeTest({ id: 'immo' }), pieceDeTest({ id: 'charge', montant_ht: 300 })]
    faux.categories = [categorieDeTest()]
    faux.immobilisations = [{ piece_id: 'immo', id: 'i1' }]
    faux.upserts = []

    const bouton = await rendre()
    await act(async () => { bouton.click() })

    expect(faux.upserts).toHaveLength(1)
    expect(faux.upserts[0]).toMatchObject({ poste: 'Loyer', montant: 300 })
  })

  it('le dit plutôt que d’écrire quand aucune pièce ne porte de poste', async () => {
    // GARDE SYMÉTRIQUE de l'écran : sans elle, « n'écrit pas les recettes » serait satisfait par un
    // bouton muet, et l'opérateur cliquerait sans jamais rien obtenir ni comprendre pourquoi.
    faux.pieces = [pieceDeTest({ categorie_id: null })]
    faux.categories = [categorieDeTest()]
    faux.immobilisations = []
    faux.upserts = []

    const bouton = await rendre()
    await act(async () => { bouton.click() })

    expect(faux.upserts).toHaveLength(0)
    await screen.findByText(/Aucune pièce ni aucun mouvement affecté avec un poste 2035 renseigné/)
  })
})

// UNE LECTURE PARTIELLE NE COMMANDE PAS D'ÉCRITURE. Les deux calculs ENREGISTRENT leur résultat comme
// repère annuel : faits sur une partie des pièces, ils gravaient un chiffre trop bas, qui survivait au
// rechargement de la page alors que le bandeau, lui, disparaissait avec la panne.
describe('EstimationTab — les repères ne se calculent pas sur une lecture partielle', () => {
  function poser() {
    faux.pieces = [pieceDeTest({ id: 'p1' }), pieceDeTest({ id: 'p2', montant_ht: 300 })]
    faux.categories = [categorieDeTest()]
    faux.immobilisations = []
    faux.upserts = []
    faux.upsertsAnnuels = []
    faux.muetPieces = null
  }

  it('grise les deux calculs et n’enregistre rien', async () => {
    poser()
    faux.muetPieces = 1
    await rendre()

    await screen.findByText(/Calcul suspendu/)
    const postes = screen.getByRole('button', { name: 'Calculer le détail par poste' })
    const annuel = screen.getByRole('button', { name: 'Calculer CA + cotisations' })
    expect(postes.hasAttribute('disabled')).toBe(true)
    expect(annuel.hasAttribute('disabled')).toBe(true)
    await act(async () => { postes.click(); annuel.click() })
    expect(faux.upserts).toHaveLength(0)
    expect(faux.upsertsAnnuels).toHaveLength(0)
  })

  it('calcule le repère annuel sur une lecture complète', async () => {
    // Garde symétrique pour le second bouton — le premier a les siens plus haut.
    poser()
    await rendre()
    expect(screen.queryByText(/Calcul suspendu/)).toBeNull()
    await act(async () => { screen.getByRole('button', { name: 'Calculer CA + cotisations' }).click() })
    // L'année proposée est celle d'avant l'année en cours : lue ici comme l'écran la lit, pour que ce
    // test ne dépende pas du jour où il tourne.
    expect(faux.upsertsAnnuels).toEqual([expect.objectContaining({ annee: anneeEtMoisEcoules().annee - 1, source: 'calculee' })])
  })
})

// LA PROJECTION DE L'ANNÉE, jumelle de celle de la Simulation client. Le calcul est
// `projectionAnnuelle` (lib/estimation.ts), testé à l'unité ; ce qui se joue ici est que CET écran
// l'appelle avec l'horloge du rendu — il divisait l'échéancier ENTIER par le numéro du mois.
describe('EstimationTab — la projection de l’année', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
    faux.pieces = [
      pieceDeTest({ id: 'r1', type_piece: 'vente', categorie_id: null, date_piece: '2026-03-02', montant_ht: 600 }),
      pieceDeTest({ id: 'r2', type_piece: 'vente', categorie_id: null, date_piece: '2026-11-30', montant_ht: 9000 }),
    ]
    faux.categories = []
    faux.immobilisations = []
    faux.muetPieces = null
    // Un échéancier créé d'avance pour toute l'année : douze échéances de 100 €, le 5 de chaque mois.
    faux.cotisations = Array.from({ length: 12 }, (_, i) =>
      cotisationDeTest({ id: `e${i}`, echeance: `2026-${String(i + 1).padStart(2, '0')}-05` }))
  })
  afterEach(() => {
    vi.useRealTimers()
    faux.cotisations = []
    faux.paiements = []
  })

  it('une échéance compte au jour et pour le montant de son prélèvement (lib/cotisationRapprochee.ts)', async () => {
    // Janvier prélevé 98 € au lieu de 100, mars prélevé le 25 — après le 20 : « à date », 98 + 100 (février).
    const prelevement = (cotisationId: string, date: string, montant: number) => ({
      id: `l-${cotisationId}`, dossier_id: 'dossier-de-test', date, libelle: 'PRLV URSSAF', montant, statut: 'rapprochee',
      piece_id: null, cotisation_id: cotisationId, categorie_id: null, emprunt_id: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null,
      prelevement_personnel: false, source_fichier: null, libelle_brut: null, created_at: `${date}T09:00:00Z`,
    })
    faux.paiements = [prelevement('e0', '2026-01-06', -98), prelevement('e2', '2026-03-25', -100)]
    await rendre()
    expect(valeur('Cotisations appelées à date')).toBe('198,00 €')
  })

  it('ne ramène à douze mois que ce qui est échu, sur les mois réellement écoulés', async () => {
    await rendre()

    screen.getByRole('heading', { name: 'Projection 2026' })
    screen.getByText(/D'après les 2,7 mois écoulés cette année/)
    expect(valeur('Cotisations appelées à date')).toBe('300,00 €')
    expect(valeur('CA encaissé à date')).toBe('600,00 €')
    expect(valeur("Cotisations projetées sur l'année")).toBe('1 350,00 €')
    expect(document.querySelector('[data-projection-vide]')).toBeNull()
  })

  // L'ANNÉE DE LA PROJECTION EST CELLE DU JOUR DE PARIS (12/12/2026), comme l'exercice que la base tient pour en cours : lue
  // sur l'appareil, un cabinet à Auckland projetait 2027 dès le 31 décembre à 13 h de Paris, et un cabinet à New York projetait
  // encore 2026 le 1er janvier passé à Paris. Deux instants autour de minuit, joués sous `npm run test:fuseaux`.
  it('le 31 décembre à 13 h à Paris, projette encore 2026, quel que soit le fuseau de l’appareil', async () => {
    vi.setSystemTime(new Date('2026-12-31T12:00:00Z'))
    await rendre()
    screen.getByRole('heading', { name: 'Projection 2026' })
    expect(valeur('CA encaissé à date')).toBe('9 600,00 €')
  })

  it('le 1er janvier à 0 h 30 à Paris, projette déjà 2027, quel que soit le fuseau de l’appareil', async () => {
    vi.setSystemTime(new Date('2026-12-31T23:30:00Z'))
    await rendre()
    screen.getByRole('heading', { name: 'Projection 2027' })
    screen.getByText(/Moins d'un mois écoulé depuis le 1er janvier/)
  })
})

// EL4-Q1 : « COTISATIONS APPELÉES À DATE » MÊLE L'ÉCHÉANCIER ET LES ÉCRITURES LIBRES DE L'EXPERT sous le poste des cotisations ;
// leur part se dit sous le total, et SEULEMENT quand le module la rend (`cotisDontEcrituresLibres`, non nulle). Une écriture dont la
// ligne de charge est hors de la 2035 ne compte pas : la phrase ne paraît pas, le total reste celui de l'échéancier.
describe('EstimationTab — la part des écritures de l’expert-comptable dans les cotisations (EL4-Q1)', () => {
  const ecriture = (poste: string | null) => ({
    id: 'el1', dossier_id: 'dossier-de-test', exercice: 2026, numero: 1, date: '2026-02-15', libelle: 'Cotisation reclassée',
    motif: 'Prélèvement passé sur le compte personnel', avec_extourne: false, piece_citee_id: null, version: 1, cree_par: 'u-expert',
    cree_le: '2026-02-16T09:00:00Z', modifie_par: null, modifie_le: null,
    lignes: [
      { compte: '646100', sens: 'debit', centimes: 25000, poste_2035: poste, compte_lib: null },
      { compte: '108000', sens: 'credit', centimes: 25000, poste_2035: null, compte_lib: null },
    ],
  })
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
    faux.pieces = []
    faux.categories = []
    faux.immobilisations = []
    faux.muetPieces = null
    faux.cotisations = Array.from({ length: 12 }, (_, i) =>
      cotisationDeTest({ id: `e${i}`, echeance: `2026-${String(i + 1).padStart(2, '0')}-05` }))
  })
  afterEach(() => {
    vi.useRealTimers()
    faux.cotisations = []
    faux.ecrituresLibres = []
  })
  const phrase = /par une écriture de l’expert-comptable/

  it('une part non nulle : le total la compte, et la phrase la dit', async () => {
    faux.ecrituresLibres = [ecriture('Cotisations sociales personnelles')]
    await rendre()
    expect(await screen.findByText(phrase)).toBeDefined()
    expect(screen.getByText(phrase).textContent?.replace(/\s/g, ' ')).toBe('dont 250,00 € par une écriture de l’expert-comptable')
    expect(valeur('Cotisations appelées à date')).toBe('550,00 €')
  })

  // REL2035-Q2 (A), 28/11/2026 : l'autre poste générique de BK compte de même.
  it('une écriture sous « Charges sociales personnelles » compte aussi, et la phrase la dit', async () => {
    faux.ecrituresLibres = [ecriture('Charges sociales personnelles')]
    await rendre()
    expect(await screen.findByText(phrase)).toBeDefined()
    expect(valeur('Cotisations appelées à date')).toBe('550,00 €')
  })

  it('sans écriture libre : aucune phrase, le total de l’échéancier', async () => {
    await rendre()
    await screen.findByText(/D'après les 2,7 mois écoulés cette année/)
    expect(valeur('Cotisations appelées à date')).toBe('300,00 €')
    expect(screen.queryByText(phrase)).toBeNull()
  })

  it('une écriture dont la charge est hors de la 2035 : sa part est nulle, la phrase ne paraît pas', async () => {
    faux.ecrituresLibres = [ecriture(null)]
    await rendre()
    await screen.findByText(/D'après les 2,7 mois écoulés cette année/)
    expect(valeur('Cotisations appelées à date')).toBe('300,00 €')
    expect(screen.queryByText(phrase)).toBeNull()
  })
})

// « AUCUN » NE SE DIT QUE D'UNE LISTE LUE EN ENTIER. Sur une lecture refusée, l'affirmer invite à
// ressaisir un repère qui existe déjà — et le bandeau en tête dit déjà que la lecture a échoué.
describe('EstimationTab — des repères qui n’ont pas pu être lus', () => {
  beforeEach(() => {
    faux.pieces = []
    faux.categories = []
    faux.immobilisations = []
    faux.muetPieces = null
  })
  afterEach(() => { faux.refusees = new Set() })

  it('ne dit pas « aucun repère » quand les repères annuels n’ont pas pu être lus', async () => {
    faux.refusees = new Set(['references_annuelles'])
    await rendre()

    screen.getByText("Les repères annuels n'ont pas pu être lus.")
    expect(screen.queryAllByText("Aucun repère annuel enregistré pour l'instant.")).toHaveLength(0)
    // Le détail par poste, lui, a été lu en entier : son « aucun » reste vrai.
    screen.getByText("Aucun détail par poste enregistré pour l'instant.")
  })

  it('ni « aucun détail par poste » quand c’est le détail qui n’a pas pu être lu', async () => {
    faux.refusees = new Set(['references_postes_annuels'])
    await rendre()

    screen.getByText("Le détail par poste n'a pas pu être lu.")
    expect(screen.queryAllByText("Aucun détail par poste enregistré pour l'instant.")).toHaveLength(0)
    screen.getByText("Aucun repère annuel enregistré pour l'instant.")
  })
})

// UN DOSSIER EXONÉRÉ COMPTE TVA COMPRISE (voir lib/montantRetenu.ts). L'onglet appelle TROIS calculs
// qui en dépendent — le détail par poste, le repère annuel et la projection — et chacun reçoit le
// statut par son propre appel : un seul oublié suffirait à les faire diverger sur le même écran.
describe('EstimationTab — un dossier exonéré compte TVA comprise', () => {
  const avecTva = { montant_ht: 1000, montant_tva: 200, montant_ttc: 1200 }
  beforeEach(() => {
    faux.categories = [categorieDeTest()]
    faux.immobilisations = []
    faux.upserts = []
    faux.upsertsAnnuels = []
    faux.muetPieces = null
  })
  afterEach(() => {
    vi.useRealTimers()
    faux.cotisations = []
  })

  it('le détail par poste enregistre la charge TTC', async () => {
    // Le jour fixé, comme au « détail par poste » : la pièce d'essai est de 2025, l'exercice précédent du 20/03/2026.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
    faux.pieces = [pieceDeTest(avecTva)]
    const bouton = await rendre(false)
    await act(async () => { bouton.click() })
    expect(faux.upserts[0]).toMatchObject({ poste: 'Loyer', montant: 1200 })
  })

  it('le repère annuel enregistre le chiffre d’affaires TTC', async () => {
    const annee = anneeEtMoisEcoules().annee - 1
    faux.pieces = [pieceDeTest({ ...avecTva, type_piece: 'vente', categorie_id: null, date_piece: `${annee}-06-01` })]
    await rendre(false)
    await act(async () => { screen.getByRole('button', { name: 'Calculer CA + cotisations' }).click() })
    expect(faux.upsertsAnnuels[0]).toMatchObject({ annee, chiffre_affaires: 1200 })
  })

  it('la projection compte le chiffre d’affaires TTC', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
    faux.pieces = [pieceDeTest({ ...avecTva, type_piece: 'vente', categorie_id: null, date_piece: '2026-03-02' })]
    await rendre(false)
    expect(valeur('CA encaissé à date')).toBe('1 200,00 €')
  })
})

// L'ANNÉE D'UNE PIÈCE EST CELLE DE SON PAIEMENT, comme dans la 2035 dont ces repères sont
// l'estimation (lib/rattachement.ts). Le calcul est testé à part ; ici c'est le CÂBLAGE — que l'écran
// lise les paiements et les passe aux deux calculs qui ENREGISTRENT un repère, et à la projection.
describe('EstimationTab — une pièce compte à la date de son paiement', () => {
  const annee = anneeEtMoisEcoules().annee - 1
  const paiement = (pieceId: string, date: string, montant: number) => ({
    id: `l-${pieceId}`, dossier_id: 'dossier-de-test', date, libelle: 'VIR', montant, statut: 'rapprochee',
    piece_id: pieceId, cotisation_id: null, prelevement_personnel: false, source_fichier: null,
    libelle_brut: null, created_at: `${date}T09:00:00Z`,
  })
  beforeEach(() => {
    faux.categories = [categorieDeTest()]
    faux.immobilisations = []
    faux.upserts = []
    faux.upsertsAnnuels = []
    faux.muetPieces = null
  })
  afterEach(() => { faux.paiements = []; faux.cotisations = [] })

  it('le repère annuel compte une échéance de cotisation au jour et pour le montant de son prélèvement', async () => {
    // Juin prélevé 198 € au lieu de 200 ; décembre prélevé en janvier de l'année suivante, donc hors de
    // l'année. Le repère enregistre 198 €, ce que la 2035 de l'année portera ligne 25.
    faux.pieces = []
    faux.cotisations = [
      cotisationDeTest({ id: 'juin', echeance: `${annee}-06-05`, montant_appele: 200 }),
      cotisationDeTest({ id: 'dec', echeance: `${annee}-12-05`, montant_appele: 300 }),
    ]
    faux.paiements = [
      { ...paiement('x', `${annee}-06-07`, -198), id: 'l-juin', piece_id: null, cotisation_id: 'juin' },
      { ...paiement('x', `${annee + 1}-01-06`, -300), id: 'l-dec', piece_id: null, cotisation_id: 'dec' },
    ]
    await rendre()
    await act(async () => { screen.getByRole('button', { name: 'Calculer CA + cotisations' }).click() })
    expect(faux.upsertsAnnuels[0]).toMatchObject({ annee, total_cotisations_sociales: 198 })
  })

  it('le repère annuel ne compte pas une recette encaissée l’année suivante', async () => {
    faux.pieces = [pieceDeTest({ type_piece: 'vente', categorie_id: null, date_piece: `${annee}-12-28` })]
    faux.paiements = [paiement('p1', `${annee + 1}-01-04`, 1200)]
    await rendre()
    await act(async () => { screen.getByRole('button', { name: 'Calculer CA + cotisations' }).click() })
    expect(faux.upsertsAnnuels[0]).toMatchObject({ annee, chiffre_affaires: null })
  })

  it('le détail par poste ne compte pas une charge payée l’année suivante', async () => {
    faux.pieces = [
      pieceDeTest({ id: 'payee-apres', date_piece: `${annee}-12-30` }),
      pieceDeTest({ id: 'payee-dans-l-annee', date_piece: `${annee}-03-01`, montant_ht: 300 }),
    ]
    faux.paiements = [paiement('payee-apres', `${annee + 1}-01-02`, -1200)]
    const bouton = await rendre()
    await act(async () => { bouton.click() })
    expect(faux.upserts).toEqual([expect.objectContaining({ annee, poste: 'Loyer', montant: 300 })])
  })

  it('la projection ne compte pas une recette facturée mais pas encore encaissée', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
    faux.pieces = [pieceDeTest({ type_piece: 'vente', categorie_id: null, date_piece: '2026-03-02' })]
    // Le paiement RÈGLE la facture, 1 200 € TTC : un paiement de 1 000 € n'en réglerait qu'une partie,
    // et le reste compterait à la date de facture — 166,67 € « encaissés » sur ce jeu, pour une bonne
    // raison. La première version de ce test portait ce montant-là et échouait sur le code juste.
    faux.paiements = [paiement('p1', '2026-04-10', 1200)]
    await rendre()
    expect(valeur('CA encaissé à date')).toBe('0,00 €')
    // Rien de l'année n'est compté : le zéro reste affiché, sous la phrase qui dit d'où viendront les chiffres (18/12/2026).
    expect(document.querySelector('[data-projection-vide]')?.textContent).toMatch(/^Aucune recette ni aucune cotisation de 2026 n’est encore comptée/)
    vi.useRealTimers()
  })

  // EN ENGAGEMENT (lib/engagement.ts), la date de la FACTURE : l'écran doit passer le modèle du dossier
  // aux trois calculs, sans quoi une société à l'IS verrait ses repères datés à l'encaissement.
  it('en engagement, le repère annuel compte la recette de l’année de sa facture, encaissée ou non', async () => {
    faux.pieces = [pieceDeTest({ type_piece: 'vente', categorie_id: null, date_piece: `${annee}-12-28` })]
    faux.paiements = [paiement('p1', `${annee + 1}-01-04`, 1200)]
    await rendre(true, 'engagement')
    await act(async () => { screen.getByRole('button', { name: 'Calculer CA + cotisations' }).click() })
    expect(faux.upsertsAnnuels[0]).toMatchObject({ annee, chiffre_affaires: 1000 })
  })

  it('en engagement, le détail par poste compte la charge de l’année de sa facture', async () => {
    faux.pieces = [pieceDeTest({ id: 'payee-apres', date_piece: `${annee}-12-30` })]
    faux.paiements = [paiement('payee-apres', `${annee + 1}-01-02`, -1200)]
    const bouton = await rendre(true, 'engagement')
    await act(async () => { bouton.click() })
    expect(faux.upserts).toEqual([expect.objectContaining({ annee, poste: 'Loyer', montant: 1000 })])
  })

  it('en engagement, la projection compte une facture pas encore encaissée', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
    faux.pieces = [pieceDeTest({ type_piece: 'vente', categorie_id: null, date_piece: '2026-03-02' })]
    faux.paiements = [paiement('p1', '2026-04-10', 1200)]
    await rendre(true, 'engagement')
    expect(valeur('CA facturé à date')).toBe('1 000,00 €')
    expect(screen.queryByText('CA encaissé à date')).toBeNull()
    vi.useRealTimers()
  })

  it('les deux calculs se suspendent quand les PAIEMENTS sont lus en partie', async () => {
    faux.pieces = [pieceDeTest()]
    faux.paiements = [paiement('p1', `${annee}-03-05`, -1200)]
    faux.refusees = new Set(['lignes_bancaires'])
    await rendre()
    await screen.findByText(/Calcul suspendu/)
    expect(screen.getByRole('button', { name: 'Calculer CA + cotisations' }).hasAttribute('disabled')).toBe(true)
    faux.refusees = new Set()
  })
})

// UN VIREMENT QUI RÈGLE PLUSIEURS PIÈCES (ligne 26) : chaque part date sa pièce comme un rapprochement simple.
// Le virement ne porte aucune pièce — elles sont dans ses parts, que l'écran doit lire : sans elles, les
// pièces retomberaient sur leur date de facture, dans l'exercice d'avant.
describe('EstimationTab — une pièce réglée par un virement groupé', () => {
  const annee = anneeEtMoisEcoules().annee - 1
  const groupe = (date: string, montant: number) => ({
    id: 'g', dossier_id: 'dossier-de-test', date, libelle: 'VIR GROUPE', montant, statut: 'rapprochee',
    piece_id: null, cotisation_id: null, reglement_groupe: true, prelevement_personnel: false, source_fichier: null,
    libelle_brut: null, created_at: `${date}T09:00:00Z`,
  })
  const part = (id: string, pieceId: string, montant: number) => ({
    id, dossier_id: 'dossier-de-test', ligne_bancaire_id: 'g', piece_id: pieceId, montant, created_at: '2026-01-01T09:00:00Z',
  })
  beforeEach(() => {
    faux.categories = [categorieDeTest()]
    faux.immobilisations = []
    faux.upserts = []
    faux.upsertsAnnuels = []
    faux.muetPieces = null
  })
  afterEach(() => { faux.paiements = []; faux.reglements = []; faux.refusees = new Set() })

  it('le repère annuel ne compte pas des recettes qu’un virement groupé encaisse l’année suivante', async () => {
    faux.pieces = [
      pieceDeTest({ id: 'va', type_piece: 'vente', categorie_id: null, date_piece: `${annee}-12-28` }),
      pieceDeTest({ id: 'vb', type_piece: 'vente', categorie_id: null, date_piece: `${annee}-12-29`, montant_ht: 500, montant_ttc: 600 }),
    ]
    faux.paiements = [groupe(`${annee + 1}-01-04`, 1800)]
    faux.reglements = [part('g1', 'va', 1200), part('g2', 'vb', 600)]
    await rendre()
    await act(async () => { screen.getByRole('button', { name: 'Calculer CA + cotisations' }).click() })
    expect(faux.upsertsAnnuels[0]).toMatchObject({ annee, chiffre_affaires: null })
  })

  it('le détail par poste ne compte pas une charge qu’un virement groupé paie l’année suivante', async () => {
    faux.pieces = [
      pieceDeTest({ id: 'payee-apres', date_piece: `${annee}-12-30` }),
      pieceDeTest({ id: 'aussi-apres', date_piece: `${annee}-12-31`, montant_ht: 200, montant_ttc: 240 }),
      pieceDeTest({ id: 'payee-dans-l-annee', date_piece: `${annee}-03-01`, montant_ht: 300 }),
    ]
    faux.paiements = [groupe(`${annee + 1}-01-02`, -1440)]
    faux.reglements = [part('g1', 'payee-apres', -1200), part('g2', 'aussi-apres', -240)]
    const bouton = await rendre()
    await act(async () => { bouton.click() })
    expect(faux.upserts).toEqual([expect.objectContaining({ annee, poste: 'Loyer', montant: 300 })])
  })

  it('les deux calculs se suspendent quand les parts sont lues en partie', async () => {
    faux.pieces = [pieceDeTest()]
    faux.refusees = new Set(['reglements_groupes'])
    await rendre()
    await screen.findByText(/Calcul suspendu/)
    expect(screen.getByRole('button', { name: 'Calculer CA + cotisations' }).hasAttribute('disabled')).toBe(true)
  })
})

// LIGNE 26.6 : un mouvement du relevé affecté à une catégorie sans justificatif compte dans les
// repères, à sa date — c'est l'essentiel du chiffre d'affaires d'un infirmier. Ce qui se joue ici est
// le CÂBLAGE : que l'écran lise les mouvements affectés (sa lecture ne prenait que ceux d'une pièce)
// et les passe aux trois calculs.
describe('EstimationTab — les mouvements affectés sans justificatif', () => {
  const annee = anneeEtMoisEcoules().annee - 1
  const RECETTES = categorieDeTest({ id: 'cat-recettes', code: 'ventes_prestations', libelle: 'Ventes / prestations', compte_comptable: '706000', poste_2035: 'Recettes' })
  const FRAIS = categorieDeTest({ id: 'cat-frais', code: 'frais_bancaires', libelle: 'Frais bancaires', compte_comptable: '627000', poste_2035: 'Frais financiers' })
  const mouvement = (id: string, categorieId: string, date: string, montant: number) => ({
    id, dossier_id: 'dossier-de-test', date, libelle: 'VIR', montant, statut: 'rapprochee',
    piece_id: null, cotisation_id: null, categorie_id: categorieId, taux_tva: null, prelevement_personnel: false,
    source_fichier: null, libelle_brut: null, created_at: `${date}T09:00:00Z`,
  })
  beforeEach(() => {
    faux.categories = [categorieDeTest(), RECETTES, FRAIS]
    faux.immobilisations = []
    faux.upserts = []
    faux.upsertsAnnuels = []
    faux.muetPieces = null
    faux.pieces = []
  })
  afterEach(() => { faux.paiements = [] })

  it('le repère annuel compte un encaissement affecté dans le chiffre d’affaires', async () => {
    faux.paiements = [mouvement('cpam', 'cat-recettes', `${annee}-06-10`, 5000)]
    await rendre()
    await act(async () => { screen.getByRole('button', { name: 'Calculer CA + cotisations' }).click() })
    expect(faux.upsertsAnnuels[0]).toMatchObject({ annee, chiffre_affaires: 5000 })
  })

  it('sur un dossier assujetti, le repère compte un encaissement taxé au hors taxe', async () => {
    faux.paiements = [{ ...mouvement('cpam', 'cat-recettes', `${annee}-06-10`, 6000), taux_tva: 20 }]
    await rendre(true)
    await act(async () => { screen.getByRole('button', { name: 'Calculer CA + cotisations' }).click() })
    expect(faux.upsertsAnnuels[0]).toMatchObject({ annee, chiffre_affaires: 5000 })
  })

  it('sur un dossier qui a cessé d’être assujetti, le même encaissement compte entier', async () => {
    faux.paiements = [{ ...mouvement('cpam', 'cat-recettes', `${annee}-06-10`, 6000), taux_tva: 20 }]
    await rendre(false)
    await act(async () => { screen.getByRole('button', { name: 'Calculer CA + cotisations' }).click() })
    expect(faux.upsertsAnnuels[0]).toMatchObject({ annee, chiffre_affaires: 6000 })
  })

  it('le détail par poste compte une dépense affectée dans son poste', async () => {
    faux.paiements = [mouvement('frais', 'cat-frais', `${annee}-06-10`, -8.5)]
    const bouton = await rendre()
    await act(async () => { bouton.click() })
    expect(faux.upserts).toEqual([expect.objectContaining({ annee, poste: 'Frais financiers', montant: 8.5 })])
  })

  // UNE ÉCHÉANCE D'EMPRUNT RAPPROCHÉE (lib/echeanceEmprunt.ts) : ses intérêts en frais financiers, son
  // assurance en primes d'assurance, jamais son capital — par les parts du relevé que l'écran passe au
  // calcul. Trouvé par mutation : l'écran privé des échéances laissait ce fichier vert.
  it('le détail par poste compte les intérêts et l’assurance d’une échéance d’emprunt, pas son capital', async () => {
    faux.paiements = [{
      ...mouvement('ech', 'cat-frais', `${annee}-03-06`, -540), categorie_id: null,
      emprunt_id: 'emp-1', emprunt_echeance: 2, emprunt_interets: 34.55, emprunt_assurance: 21.03,
    }]
    const bouton = await rendre()
    await act(async () => { bouton.click() })
    expect(faux.upserts).toHaveLength(2)
    expect(faux.upserts).toEqual(expect.arrayContaining([
      expect.objectContaining({ annee, poste: 'Frais financiers', montant: 34.55 }),
      expect.objectContaining({ annee, poste: "Primes d'assurance", montant: 21.03 }),
    ]))
  })

  it('la projection compte un encaissement affecté déjà reçu', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
    faux.paiements = [mouvement('cpam', 'cat-recettes', '2026-03-10', 900)]
    await rendre()
    expect(valeur('CA encaissé à date')).toBe('900,00 €')
    vi.useRealTimers()
  })
})

// UN MOUVEMENT VENTILÉ SUR PLUSIEURS COMPTES (lib/ventilationBanque.ts) compte dans les repères par ses
// parts, chacune dans le poste de sa catégorie, la part personnelle dans aucun. Les parts vivent dans
// leur propre table : ce qui se joue ici est que l'écran la LISE, la passe aux trois calculs, et qu'une
// lecture partielle des parts suspende les repères comme celle des pièces.
describe('EstimationTab — les mouvements ventilés sur plusieurs comptes', () => {
  const annee = anneeEtMoisEcoules().annee - 1
  const RECETTES = categorieDeTest({ id: 'cat-recettes', code: 'ventes_prestations', libelle: 'Ventes / prestations', compte_comptable: '706000', poste_2035: 'Recettes' })
  const FRAIS = categorieDeTest({ id: 'cat-frais', code: 'frais_bancaires', libelle: 'Frais bancaires', compte_comptable: '627000', poste_2035: 'Frais financiers' })
  const mouvement = (date: string, montant: number) => ({
    id: 'l-v', dossier_id: 'dossier-de-test', date, libelle: 'REMISE CB', montant, statut: 'rapprochee',
    piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false, ventilee: true,
    source_fichier: null, libelle_brut: null, created_at: `${date}T09:00:00Z`,
  })
  const part = (id: string, categorieId: string | null, montant: number) => ({
    id, dossier_id: 'dossier-de-test', ligne_bancaire_id: 'l-v', categorie_id: categorieId,
    part_personnelle: categorieId === null, montant, created_at: '2025-06-11T09:00:00Z',
  })
  beforeEach(() => {
    faux.categories = [categorieDeTest(), RECETTES, FRAIS]
    faux.immobilisations = []
    faux.upserts = []
    faux.upsertsAnnuels = []
    faux.muetPieces = null
    faux.pieces = []
  })
  afterEach(() => {
    faux.paiements = []
    faux.ventilations = []
    faux.refusees = new Set()
  })

  it('le repère annuel compte la recette brute d’une remise, pas le net versé', async () => {
    faux.paiements = [mouvement(`${annee}-06-10`, 4950)]
    faux.ventilations = [part('v1', 'cat-recettes', 5000), part('v2', 'cat-frais', -50)]
    await rendre()
    await act(async () => { screen.getByRole('button', { name: 'Calculer CA + cotisations' }).click() })
    expect(faux.upsertsAnnuels[0]).toMatchObject({ annee, chiffre_affaires: 5000 })
  })

  it('le détail par poste compte la part de chaque catégorie, jamais la part personnelle', async () => {
    faux.paiements = [mouvement(`${annee}-06-10`, -120)]
    faux.ventilations = [part('v1', 'cat-frais', -84), part('v2', null, -36)]
    const bouton = await rendre()
    await act(async () => { bouton.click() })
    expect(faux.upserts).toEqual([expect.objectContaining({ annee, poste: 'Frais financiers', montant: 84 })])
  })

  it('suspend les deux calculs quand les parts n’ont pas pu être lues', async () => {
    faux.paiements = [mouvement(`${annee}-06-10`, 4950)]
    faux.refusees = new Set(['ventilations_bancaires'])
    await rendre()
    await screen.findByText(/Calcul suspendu/)
    const annuel = screen.getByRole('button', { name: 'Calculer CA + cotisations' })
    expect(annuel.hasAttribute('disabled')).toBe(true)
    await act(async () => { annuel.click() })
    expect(faux.upsertsAnnuels).toHaveLength(0)
  })

  it('la projection compte la recette ventilée déjà reçue', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-20T10:00:00Z'))
    faux.paiements = [mouvement('2026-03-10', 870)]
    faux.ventilations = [part('v1', 'cat-recettes', 900), part('v2', 'cat-frais', -30)]
    await rendre()
    expect(valeur('CA encaissé à date')).toBe('900,00 €')
    vi.useRealTimers()
  })
})

// « IMPORTER DEPUIS UNE ANCIENNE 2035 » NE SE PROTÉGEAIT QUE PAR UN ÉTAT (09/10/2026). `disabled={lecture2035Loading}` ne
// prend effet qu'au rendu suivant : deux dépôts du même rendu payaient deux lectures du même formulaire, et la plus lente
// des deux réécrivait le CA et les cotisations que l'opérateur avait peut-être déjà corrigés. Le cas à TROIS dépôts est le
// seul à distinguer un verrou posé dans le `try`.
describe('EstimationTab — le verrou de la lecture d’une ancienne 2035', () => {
  afterEach(() => {
    faux.extractions = 0
    faux.porteExtraction = null
    faux.erreurExtraction = null
  })
  function retenirLaLecture(): () => Promise<void> {
    let ouvrir = () => {}
    faux.porteExtraction = new Promise<void>((resolve) => { ouvrir = resolve })
    return async () => {
      faux.porteExtraction = null
      await act(async () => { ouvrir() })
    }
  }
  const champ = () => document.querySelector('#lecture2035') as HTMLInputElement
  const formulaire2035 = () => new File(['%PDF'], '2035-2025.pdf', { type: 'application/pdf' })

  it('ne lit le formulaire qu’une fois quand il est déposé deux fois dans le même rendu', async () => {
    await rendre()
    const liberer = retenirLaLecture()

    await act(async () => {
      fireEvent.change(champ(), { target: { files: [formulaire2035()] } })
      fireEvent.change(champ(), { target: { files: [formulaire2035()] } })
    })

    expect(faux.extractions).toBe(1)
    expect(champ().disabled).toBe(true)
    expect(screen.getByText('Lecture en cours…')).toBeTruthy()
    await liberer()
  })

  it('trois dépôts dans le même rendu ne le lisent qu’une fois', async () => {
    await rendre()
    const liberer = retenirLaLecture()

    await act(async () => { for (let i = 0; i < 3; i++) fireEvent.change(champ(), { target: { files: [formulaire2035()] } }) })

    expect(faux.extractions).toBe(1)
    await liberer()
  })

  it('relâche le verrou sur un échec de la lecture, et le dit', async () => {
    faux.erreurExtraction = new Error('Le service de lecture ne répond pas.')
    await rendre()

    await act(async () => { fireEvent.change(champ(), { target: { files: [formulaire2035()] } }) })
    expect(screen.getByText('Le service de lecture ne répond pas.')).toBeTruthy()
    await act(async () => { fireEvent.change(champ(), { target: { files: [formulaire2035()] } }) })

    expect(faux.extractions).toBe(2)
  })
})

// UN RETRAIT REFUSÉ SE DIT (09/10/2026, `ecrituresVerifiees.test.ts`). « Retirer » un repère annuel ou un poste jetait le
// résultat de sa suppression : la relecture remettait la ligne, sans un mot, sur un geste que l'opérateur venait de
// confirmer. Rouges sur le code d'avant.
describe('EstimationTab — un retrait refusé se dit', () => {
  function referenceDeTest(o: Partial<ReferenceAnnuelle> = {}): ReferenceAnnuelle {
    return {
      id: 'ref-2024', dossier_id: 'dossier-de-test', annee: 2024, chiffre_affaires: 50000,
      total_cotisations_sociales: 12000, resultat_net: null, source: 'saisie_manuelle', notes: null,
      created_at: '2025-01-10T09:00:00Z', updated_at: '2025-01-10T09:00:00Z', ...o,
    }
  }
  function posteDeTest(o: Partial<ReferencePosteAnnuel> = {}): ReferencePosteAnnuel {
    return {
      id: 'poste-loyer', dossier_id: 'dossier-de-test', annee: 2024, poste: 'Loyer', montant: 6000,
      created_at: '2025-01-10T09:00:00Z', updated_at: '2025-01-10T09:00:00Z', ...o,
    }
  }
  beforeEach(() => {
    faux.pieces = []
    faux.categories = []
    faux.immobilisations = []
    faux.muetPieces = null
    faux.references = [referenceDeTest()]
    faux.referencesPostes = [posteDeTest()]
    faux.refusRetrait = null
    faux.suppressions = 0
    vi.spyOn(window, 'confirm').mockReturnValue(true)
  })
  afterEach(() => {
    vi.restoreAllMocks()
    faux.references = []
    faux.referencesPostes = []
  })

  function boutonsRetirer() {
    // Le premier « Retirer » est celui du repère annuel, le second celui du poste : les deux tableaux se suivent.
    return screen.getAllByRole('button', { name: 'Retirer' })
  }

  it('un repère annuel dont le retrait est refusé le dit, et reste', async () => {
    faux.refusRetrait = 'permission denied for table references_annuelles'
    await rendre()
    await act(async () => { boutonsRetirer()[0].click() })

    expect(await screen.findByText(
      'Le repère annuel n’a pas pu être retiré : permission denied for table references_annuelles.',
    )).toBeTruthy()
    expect(faux.references).toHaveLength(1)
  })

  it('un poste dont le retrait est refusé le dit, et reste', async () => {
    faux.refusRetrait = 'JWT expired'
    await rendre()
    await act(async () => { boutonsRetirer()[1].click() })

    expect(await screen.findByText('Le poste n’a pas pu être retiré : JWT expired.')).toBeTruthy()
    expect(faux.referencesPostes).toHaveLength(1)
  })

  // UNE SUPPRESSION SE CONFIRME EN NOMMANT CE QUI PART, ET SOUS UN VERROU (relecture adverse du 12/12/2026) : « Retirer ce repère
  // annuel ? » ne disait pas l'année, et deux clics du même rendu envoyaient deux suppressions — la seconde, ne trouvant plus la
  // ligne, faisait dire « n’a pas pu être retiré » d'un repère parti. Rouges sur le code d'avant.
  it('la confirmation nomme le repère et le poste qui partent', async () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await rendre()
    await act(async () => { boutonsRetirer()[0].click() })
    expect(confirmer).toHaveBeenLastCalledWith(expect.stringContaining('Retirer le repère annuel de 2024 ?'))
    await act(async () => { boutonsRetirer()[1].click() })
    expect(confirmer.mock.lastCall?.[0]).toMatch(/^Retirer le poste « Loyer » de 2024 \(6\s000,00\s€\) \?/)
    expect(faux.suppressions).toBe(0)
  })

  it('deux clics du même rendu ne retirent qu’une fois, et ne disent aucun refus', async () => {
    await rendre()
    await act(async () => {
      boutonsRetirer()[0].click()
      boutonsRetirer()[0].click()
    })
    expect(faux.suppressions).toBe(1)
    expect(await screen.findByText("Aucun repère annuel enregistré pour l'instant.")).toBeTruthy()
    expect(screen.queryByText(/n’a pas pu être retiré/)).toBeNull()

    faux.suppressions = 0
    await act(async () => {
      boutonsRetirer()[0].click()
      boutonsRetirer()[0].click()
    })
    expect(faux.suppressions).toBe(1)
    expect(await screen.findByText("Aucun détail par poste enregistré pour l'instant.")).toBeTruthy()
    expect(screen.queryByText(/n’a pas pu être retiré/)).toBeNull()
  })

  it('un retrait accepté ne dit rien, et la ligne part', async () => {
    // Le garde SYMÉTRIQUE : sans lui, « dit son refus » serait satisfait par un écran qui crie à chaque retrait.
    await rendre()
    await act(async () => { boutonsRetirer()[0].click() })

    expect(await screen.findByText("Aucun repère annuel enregistré pour l'instant.")).toBeTruthy()
    expect(screen.queryByText(/n’a pas pu être retiré/)).toBeNull()
  })
})

const OPERATION_ESTIMATION = { id: 'o', dossier_id: 'dossier-de-test', genre: 'recette' as const, date: '2025-06-01', montant: 500, categorie_id: 'cat-hono', taux_tva: null, encaissements_du_jour: [], piece_id: null, origine: 'cabinet' as const, remplace_id: null, cree_le: '2025-06-01T18:00:00Z', cree_par: 'u', retire_le: null, retire_par: null }


// LA CAISSE DANS L'ESTIMATION (ligne 26.6, étape C3a), le drapeau levé : ses recettes en espèces entrent dans le chiffre
// d'affaires d'un repère calculé ; lue en partie, ce calcul est suspendu, et l'écran le dit.
describe('EstimationTab — les recettes de caisse', () => {
  const HONORAIRES = categorieDeTest({ id: 'cat-hono', code: 'honoraires', libelle: 'Honoraires', compte_comptable: '706000', poste_2035: 'Recettes' })
  const annee = () => anneeEtMoisEcoules().annee - 1
  function poser() {
    faux.pieces = [pieceDeTest()]
    faux.categories = [categorieDeTest(), HONORAIRES]
    faux.immobilisations = []
    faux.upserts = []
    faux.upsertsAnnuels = []
    faux.muetPieces = null
  }
  const operation = (o: Record<string, unknown>) => ({ ...OPERATION_ESTIMATION, date: `${annee()}-06-01`, cree_le: `${annee()}-06-01T18:00:00Z`, ...o })

  it('compte les espèces reçues au chiffre d’affaires du repère calculé', async () => {
    poser()
    caisseDuTest.lecture = (dossierId) => ({ dossierId, enBase: true, lignes: [operation({})], complete: true, motif: null })
    await rendre()
    await act(async () => { screen.getByRole('button', { name: 'Calculer CA + cotisations' }).click() })
    expect(faux.upsertsAnnuels).toEqual([expect.objectContaining({ annee: annee(), chiffre_affaires: 500, source: 'calculee' })])
  })

  it('une caisse lue en partie : le calcul du chiffre d’affaires est suspendu, et l’écran le dit', async () => {
    poser()
    caisseDuTest.lecture = (dossierId) => ({ dossierId, enBase: true, lignes: [], complete: false, motif: 'lecture interrompue' })
    await rendre()
    expect(screen.getByText(/La caisse du dossier n.a pas pu être lue en entier \(lecture interrompue\)/)).toBeTruthy()
    expect(screen.getByText(/Calcul du chiffre d’affaires suspendu : la caisse du dossier/)).toBeTruthy()
    const annuel = screen.getByRole('button', { name: 'Calculer CA + cotisations' })
    expect(annuel.hasAttribute('disabled')).toBe(true)
    await act(async () => { annuel.click() })
    expect(faux.upsertsAnnuels).toHaveLength(0)
    // La carte de la projection dit CE qui la suspend (relecture adverse du 12/12/2026) : elle disait les ventes facturées « pas
    // lues en entier » sur une caisse lue en partie, des ventes revenues entières. Rouge sur le code d'avant.
    expect(screen.queryByText(/La projection attend les ventes facturées/)).toBeNull()
    expect(screen.getByText('La projection attend la caisse du dossier, qui n’a pas pu être lue en entier.')).toBeTruthy()
  })

  it('les écritures de l’expert-comptable pas encore revenues : la projection les attend, et le calcul du repère ne s’offre pas', async () => {
    poser()
    let relacher: () => void = () => {}
    faux.porteLibres = new Promise<void>((r) => { relacher = r })
    try {
      await rendre()
      expect(screen.getByText('La projection attend la lecture des écritures de l’expert-comptable.')).toBeTruthy()
      // Son gestionnaire ne ferait rien : le bouton ne s'offre pas, plutôt que de se taire au clic.
      expect(screen.getByRole('button', { name: 'Calculer CA + cotisations' }).hasAttribute('disabled')).toBe(true)
      await act(async () => { relacher() })
      expect(await screen.findByText(/^Projection \d{4}$/)).toBeTruthy()
      expect(screen.getByRole('button', { name: 'Calculer CA + cotisations' }).hasAttribute('disabled')).toBe(false)
    } finally {
      faux.porteLibres = null
    }
  })

  it('les écritures de l’expert-comptable illisibles : la projection le dit, sans accuser les ventes facturées', async () => {
    poser()
    faux.refusees = new Set(['ecritures_libres'])
    try {
      await rendre()
      expect(await screen.findByText(/^La projection est suspendue : les écritures de l’expert-comptable/)).toBeTruthy()
      expect(screen.queryByText(/La projection attend les ventes facturées/)).toBeNull()
    } finally {
      faux.refusees = new Set()
    }
  })
})

// RETVERS-Q1 (A), 30/11/2026 : les quatre écritures des repères, le drapeau levé, passent par lib/versionDesReperes.ts — la
// ligne LUE de l'année (et du poste) retenue par sa version, une insertion sans ligne lue — et plus par l'upsert d'hier, qui
// remplaçait la ligne sans la regarder. Le drapeau baissé, l'upsert d'hier part, à l'identique. Les deux états ici ; un même
// verrou garde les quatre gestes (deux envois du même rendu : un seul part), rouge sur le code d'avant.
describe('EstimationTab — RETVERS-Q1 : les repères retiennent la ligne lue', () => {
  const annee = () => anneeEtMoisEcoules().annee - 1
  // La ligne telle que la base la rendra, la migration appliquée : sa version en plus.
  function repereLuDeTest(o: Partial<ReferenceAnnuelle & { updated_at: string }> = {}): ReferenceAnnuelle & { updated_at: string } {
    return {
      id: 'ref-lue', dossier_id: 'dossier-de-test', annee: annee(), chiffre_affaires: 50000, total_cotisations_sociales: 12000,
      resultat_net: 31000, source: 'saisie_manuelle', notes: null, created_at: '2025-01-10T09:00:00Z', updated_at: '2026-11-30T09:00:00Z', ...o,
    }
  }
  function posteLuDeTest(o: Partial<ReferencePosteAnnuel & { updated_at: string }> = {}): ReferencePosteAnnuel & { updated_at: string } {
    return {
      id: 'poste-lu', dossier_id: 'dossier-de-test', annee: annee(), poste: 'Loyer', montant: 6000,
      created_at: '2025-01-10T09:00:00Z', updated_at: '2026-11-30T09:00:00Z', ...o,
    }
  }
  beforeEach(() => {
    faux.pieces = [pieceDeTest({ date_piece: `${annee()}-03-01` })]
    faux.categories = [categorieDeTest()]
    faux.immobilisations = []
    faux.muetPieces = null
    faux.upserts = []
    faux.upsertsAnnuels = []
    faux.references = [repereLuDeTest()]
    faux.referencesPostes = [posteLuDeTest()]
    faux.lecturesDesReperes = 0
    reperesDuTest.leve = true
  })
  afterEach(() => {
    faux.references = []
    faux.referencesPostes = []
  })

  async function saisirLeRepere(an: number, ca: string) {
    await rendre()
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Année (saisie manuelle, ex. depuis la 2035)'), { target: { value: String(an) } })
      fireEvent.change(screen.getByLabelText('Chiffre d\'affaires'), { target: { value: ca } })
    })
  }
  const envoyerLeRepere = () => screen.getByRole('button', { name: 'Enregistrer ce repère' }).click()

  it('le repère saisi d’une année lue : le module reçoit cette ligne, aucun upsert ne part, la saisie se vide et les repères se relisent', async () => {
    await saisirLeRepere(annee(), '52000')
    const lectures = faux.lecturesDesReperes
    await act(async () => { envoyerLeRepere() })

    expect(reperesDuTest.appels).toHaveLength(1)
    const [dossier, valeurs, lu] = reperesDuTest.appels[0].args
    expect(reperesDuTest.appels[0].fonction).toBe('repere')
    expect(dossier).toBe('dossier-de-test')
    expect(valeurs).toEqual({ annee: annee(), chiffre_affaires: 52000, total_cotisations_sociales: null, resultat_net: null, source: 'saisie_manuelle' })
    expect(lu).toMatchObject({ id: 'ref-lue', updated_at: '2026-11-30T09:00:00Z' })
    expect(faux.upsertsAnnuels).toHaveLength(0)
    expect(faux.lecturesDesReperes).toBeGreaterThan(lectures)
    expect((screen.getByLabelText('Chiffre d\'affaires') as HTMLInputElement).value).toBe('')
  })

  it('une année sans repère lu : le module reçoit null — une insertion', async () => {
    await saisirLeRepere(annee() - 3, '40000')
    await act(async () => { envoyerLeRepere() })
    expect(reperesDuTest.appels[0].args[2]).toBeNull()
  })

  it('changé depuis : la phrase se dit, la saisie reste, et les repères se relisent', async () => {
    reperesDuTest.refus = { message: 'Le repère de cette année a changé depuis sa lecture.', changee: true }
    await saisirLeRepere(annee(), '52000')
    const lectures = faux.lecturesDesReperes
    await act(async () => { envoyerLeRepere() })

    expect(await screen.findByText('Le repère de cette année a changé depuis sa lecture.')).toBeTruthy()
    expect((screen.getByLabelText('Chiffre d\'affaires') as HTMLInputElement).value).toBe('52000')
    expect(faux.lecturesDesReperes).toBeGreaterThan(lectures)
  })

  it('refusé autrement : la raison se dit, sans relecture', async () => {
    reperesDuTest.refus = { message: 'JWT expired', changee: false }
    await saisirLeRepere(annee(), '52000')
    const lectures = faux.lecturesDesReperes
    await act(async () => { envoyerLeRepere() })

    expect(await screen.findByText('JWT expired')).toBeTruthy()
    expect(faux.lecturesDesReperes).toBe(lectures)
  })

  it('deux envois du même rendu : un seul enregistrement, le drapeau levé comme baissé', async () => {
    let liberer: () => void = () => {}
    reperesDuTest.porte = new Promise((r) => { liberer = r })
    await saisirLeRepere(annee(), '52000')
    await act(async () => { envoyerLeRepere(); envoyerLeRepere() })
    expect(reperesDuTest.appels).toHaveLength(1)
    await act(async () => { liberer() })
    cleanup()

    reperesDuTest.leve = false
    reperesDuTest.appels = []
    await saisirLeRepere(annee(), '52000')
    await act(async () => { envoyerLeRepere(); envoyerLeRepere() })
    expect(faux.upsertsAnnuels).toHaveLength(1)
    expect(reperesDuTest.appels).toHaveLength(0)
  })

  it('le drapeau baissé : l’upsert d’hier part, à l’identique, et le module n’est pas appelé', async () => {
    reperesDuTest.leve = false
    await saisirLeRepere(annee(), '52000')
    await act(async () => { envoyerLeRepere() })
    expect(faux.upsertsAnnuels).toEqual([{
      dossier_id: 'dossier-de-test', annee: annee(), chiffre_affaires: 52000, total_cotisations_sociales: null, resultat_net: null,
      source: 'saisie_manuelle',
    }])
    expect(reperesDuTest.appels).toHaveLength(0)
  })

  it('le repère calculé : le chiffre d’affaires et les cotisations, contre le repère lu de l’année, jamais le bénéfice', async () => {
    faux.pieces = [pieceDeTest({ type_piece: 'vente', categorie_id: null, date_piece: `${annee()}-06-01`, montant_ht: 1500 })]
    await rendre()
    await act(async () => { screen.getByRole('button', { name: 'Calculer CA + cotisations' }).click() })

    expect(reperesDuTest.appels).toHaveLength(1)
    const [, valeurs, lu] = reperesDuTest.appels[0].args
    expect(valeurs).toEqual({ annee: annee(), chiffre_affaires: 1500, total_cotisations_sociales: null, source: 'calculee' })
    expect(lu).toMatchObject({ id: 'ref-lue' })
    expect(faux.upsertsAnnuels).toHaveLength(0)
  })

  it('le détail calculé : les totaux et les postes lus au module ; un refus en route dit ce qui est écrit, puis le détail se relit', async () => {
    const ASSURANCE = categorieDeTest({ id: 'cat-assurance', code: '616000', libelle: 'Assurance', compte_comptable: '616000', poste_2035: 'Assurance' })
    faux.categories = [categorieDeTest(), ASSURANCE]
    faux.pieces = [
      pieceDeTest({ id: 'loyer', date_piece: `${annee()}-03-01` }),
      pieceDeTest({ id: 'assurance', categorie_id: 'cat-assurance', date_piece: `${annee()}-04-01`, montant_ht: 300 }),
    ]
    reperesDuTest.issue = { ecrits: 1, refus: { message: 'Le poste « Assurance » de cette année a changé depuis sa lecture.', changee: true } }
    const bouton = await rendre()
    const lectures = faux.lecturesDesReperes
    await act(async () => { bouton.click() })

    expect(reperesDuTest.appels).toHaveLength(1)
    const [dossier, an, totaux, lus] = reperesDuTest.appels[0].args
    expect(reperesDuTest.appels[0].fonction).toBe('postes')
    expect(dossier).toBe('dossier-de-test')
    expect(an).toBe(annee())
    expect([...(totaux as Map<string, number>)].sort()).toEqual([['Assurance', 300], ['Loyer', 1000]])
    expect(lus).toEqual([expect.objectContaining({ id: 'poste-lu' })])
    expect(await screen.findByText('1 poste sur 2 enregistré avant le refus. Le poste « Assurance » de cette année a changé depuis sa lecture.')).toBeTruthy()
    expect(faux.upserts).toHaveLength(0)
    expect(faux.lecturesDesReperes).toBeGreaterThan(lectures)
  })

  it('le poste saisi : la ligne lue de l’année et du libellé exact, blancs retirés ; la saisie se vide', async () => {
    await rendre()
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Année'), { target: { value: String(annee()) } })
      fireEvent.change(screen.getByLabelText('Poste'), { target: { value: '  Loyer  ' } })
      fireEvent.change(screen.getByLabelText('Montant'), { target: { value: '6100' } })
    })
    await act(async () => { screen.getByRole('button', { name: 'Ajouter ce poste' }).click() })

    expect(reperesDuTest.appels).toHaveLength(1)
    const [, valeurs, lu] = reperesDuTest.appels[0].args
    expect(reperesDuTest.appels[0].fonction).toBe('poste')
    expect(valeurs).toEqual({ annee: annee(), poste: 'Loyer', montant: 6100 })
    expect(lu).toMatchObject({ id: 'poste-lu' })
    expect(faux.upserts).toHaveLength(0)
    expect((screen.getByLabelText('Poste') as HTMLInputElement).value).toBe('')
  })
})

// SIM-COUV-Q1 (A), préparée le 24/12/2026 : au 1er février, sans le relevé de janvier, la projection disait 0,00 € encaissés et
// 0,00 € projetés. Levé, elle attend le relevé du mois écoulé non couvert (la règle de « Mon année ») ; baissé, celle d'hier, sans
// aucune lecture de plus.
describe('EstimationTab — la projection attend le relevé (SIM-COUV-Q1 (A))', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-02-01T10:00:00Z'))
    faux.pieces = []
    faux.categories = []
    faux.immobilisations = []
    faux.muetPieces = null
    faux.cotisations = []
  })
  afterEach(() => { vi.useRealTimers() })
  const PHRASE = 'La projection attend le relevé de janvier 2027 : tant que ce mois n’est pas couvert par un relevé contrôlé, sur '
    + 'chaque compte bancaire qui l’attend, les recettes à ce jour seraient comptées trop bas, et la projection avec elles. '
    + 'Dernier mois couvert : décembre 2026. Importez le relevé de ce mois dans l’onglet Banque, avec son solde. S’il y est déjà, '
    + 'importé sans son solde ou sans contrôle, il ne couvre aucun jour : réimportez-le avec son solde, ou importez ce relevé en PDF ou '
    + 'en OFX contrôlé. S’il y est déjà contrôlé, la carte « Un relevé ne tient plus depuis son import » dit pourquoi il ne compte pas.'

  it('baissé : le zéro d’hier, et rien n’est demandé', async () => {
    couverture.rendu = { ok: true, recu: (m) => m <= '2026-12', premierJourControle: '2024-01-01' }
    await rendre()
    expect(valeur('CA encaissé à date')).toBe('0,00 €')
    expect(screen.queryByTestId('projection-attend-le-releve')).toBeNull()
    expect(couverture.appels).toBe(0)
  })

  it('levé : janvier non couvert, les quatre chiffres se taisent, le mois attendu et le dernier couvert se disent', async () => {
    couverture.leve = true
    couverture.rendu = { ok: true, recu: (m) => m <= '2026-12', premierJourControle: '2024-01-01' }
    await rendre()
    await waitFor(() => expect(screen.getByTestId('projection-attend-le-releve').textContent).toBe(PHRASE))
    screen.getByRole('heading', { name: 'Projection 2027' })
    for (const libelle of ['CA encaissé à date', 'CA projeté sur l\'année', 'Cotisations appelées à date', 'Cotisations projetées sur l\'année']) {
      expect(screen.queryByText(libelle), libelle).toBeNull()
    }
    expect(couverture.appels).toBe(1)
    expect(couverture.lecteur).toBe('cabinet')
  })

  // estimation-tab#2 (relecture adverse du 26/12/2026) : le repère calculé de 2026 se gravait sans mai, que le relevé ne couvre pas,
  // sans un mot. Le mois se dit avant le clic ; le calcul reste offert (un avertissement, jamais un refus).
  it('levé : un mois de l’année à calculer non couvert se dit sous le bouton, qui reste offert ; tout couvert, rien', async () => {
    couverture.leve = true
    couverture.rendu = { ok: true, recu: (m) => m <= '2026-12' && m !== '2026-05', premierJourControle: '2024-01-01' }
    await rendre()
    await waitFor(() => expect(screen.getByTestId('mois-non-recus-du-repere').textContent).toBe(
      'Un mois de 2026 n’est pas couvert par un relevé contrôlé (mai 2026) : ses recettes ne se comptent pas, et un repère calculé '
      + 'maintenant serait enregistré trop bas. Importez ce relevé dans l’onglet Banque avant de calculer, ou saisissez à la main les '
      + 'chiffres de la 2035 déposée.'))
    expect(screen.getByRole('button', { name: 'Calculer CA + cotisations' }).hasAttribute('disabled')).toBe(false)
    cleanup()
    couverture.rendu = { ok: true, recu: (m) => m <= '2026-12', premierJourControle: '2024-01-01' }
    await rendre()
    await waitFor(() => expect(couverture.appels).toBe(2))
    expect(screen.queryByTestId('mois-non-recus-du-repere')).toBeNull()
  })

  // SIM-MOIS-Q1 (A) : février sans relevé, la projection compte et annualise jusqu'au 31 janvier, et le dit.
  it('levé : janvier couvert, la projection se calcule jusqu’au 31 janvier, le dernier jour couvert, et le dit', async () => {
    couverture.leve = true
    couverture.rendu = { ok: true, recu: (m) => m <= '2027-01', premierJourControle: '2024-01-01' }
    await rendre()
    expect(await screen.findByText('CA encaissé au 31/01/2027')).toBeTruthy()
    expect(screen.getByText('Cotisations appelées au 31/01/2027')).toBeTruthy()
    expect(screen.getByTestId('projection-periode').textContent).toBe(phraseDeLaBorneAuCabinet(2027, '2027-01-31', 1, true))
    expect(screen.queryByTestId('projection-attend-le-releve')).toBeNull()
  })

  // SIM-COUV-Q2 : le principal couvert jusqu'à janvier, un second compte qui a des mouvements mais aucun relevé contrôlé.
  const DEUX_COMPTES = {
    ok: true as const, recu: (_mois: string) => false, premierJourControle: '2024-01-01',
    parCompte: [
      { nom: 'Courant', premierJourControle: '2024-01-01', attendu: () => true, recu: (m: string) => m <= '2027-01', couverture: couvertureSelon((m) => m <= '2027-01') },
      { nom: 'Livret', premierJourControle: null, attendu: () => true, recu: () => false, couverture: couvertureSelon(() => false) },
    ] satisfies CompteDeLaProjection[],
  }

  it('SIM-COUV-Q2, le défaut d’aujourd’hui : un second compte sans relevé contrôlé suspend la projection, « aucun mois couvert »', async () => {
    couverture.leve = true
    couverture.rendu = DEUX_COMPTES
    await rendre()
    await waitFor(() => expect(screen.getByTestId('projection-attend-le-releve').textContent).toMatch(/Aucun mois n’est encore couvert par un relevé contrôlé\./))
    expect(screen.queryByTestId('projection-comptes-sans-releve')).toBeNull()
  })

  it('SIM-COUV-Q2 (A) levé : la projection se calcule et nomme le compte qu’elle n’attend pas', async () => {
    couverture.leve = true
    couverture.parCompte = true
    couverture.rendu = DEUX_COMPTES
    await rendre()
    expect(await screen.findByText('CA encaissé au 31/01/2027')).toBeTruthy()
    expect(screen.queryByTestId('projection-attend-le-releve')).toBeNull()
    expect(screen.getByTestId('projection-comptes-sans-releve').textContent).toBe(phraseDesComptesSansReleveAuCabinet(['Livret']))
  })

  it('levé : aucun relevé contrôlé au dossier, la projection se calcule comme hier et le dit', async () => {
    couverture.leve = true
    couverture.rendu = { ok: true, recu: () => false, premierJourControle: null }
    await rendre()
    expect(await screen.findByText('CA encaissé à date')).toBeTruthy()
    expect(screen.getByTestId('projection-sans-releve-controle').textContent).toBe(PROJECTION_SANS_RELEVE_CONTROLE)
    expect(screen.queryByTestId('projection-attend-le-releve')).toBeNull()
  })

  it('levé : les mois reçus illisibles suspendent la projection, et le disent', async () => {
    couverture.leve = true
    couverture.rendu = { ok: false, motif: 'lecture incomplète des relevés contrôlés' }
    await rendre()
    await waitFor(() => expect(screen.getByTestId('projection-attend-le-releve').textContent)
      .toBe('La projection attend les relevés contrôlés du dossier, qui n’ont pas pu être lus en entier.'))
    expect(screen.queryByText('CA encaissé à date')).toBeNull()
  })

  it('levé, en engagement : rien n’attend le relevé, même illisible', async () => {
    couverture.leve = true
    couverture.rendu = { ok: false, motif: 'lecture incomplète des relevés contrôlés' }
    await rendre(true, 'engagement')
    expect(await screen.findByText('CA facturé à date')).toBeTruthy()
    expect(screen.queryByTestId('projection-attend-le-releve')).toBeNull()
  })
})
