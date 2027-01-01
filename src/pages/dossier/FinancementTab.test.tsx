import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FinancementTab from './FinancementTab'
import { ModulesFournis } from '../../context/ModulesOuverts'
import { MODULES_OPTIONNELS, type ModuleOptionnel } from '../../lib/modulesDuCabinet'
import { PLAN_PAR_DEFAUT } from '../../lib/planComptable'
import { phraseDesInteretsDUnLocalEnConstruction } from '../../lib/interetsDUnLocalEnConstruction'
import type { Categorie, CotisationDeclaree, Immobilisation, LigneBancaire, Piece } from '../../lib/types'
import type { Emprunt } from '../../lib/emprunts'
import type { Predicat } from '../../test/filtresPostgrest'
import { ajouterMois, anneeEtMoisEcoules, premierJourDuMoisCourant } from '../../lib/format'
// L'année des essais se lit au jour de Paris, comme l'écran (`anneeEtMoisEcoules`), jamais par `getFullYear` : l'horloge de la
// machine disait encore 2026 sous TZ=UTC le 31/12/2026 à 23 h 30, quand l'écran compte déjà 2027 (rejoué sous faketime le 24/12/2026).

// LE CALCUL EST DANS `lib/situationIntermediaire.ts`, TESTÉ — CE QUI SE JOUE ICI EST LA PÉRIODE.
//
// Cet état porte en tête « Période du 1er janvier au <date choisie> » et part dans un dossier
// bancaire. La ligne « Amortissements » y comptait une ANNÉE ENTIÈRE de dotation quelle que soit
// cette date : au 31 janvier, un bien de 12 000 € sur 5 ans suffisait à afficher un résultat
// négatif sur des recettes bien positives.
//
// Aucun test de `src/lib` ne garde ce que la MODALE passe comme période : le même écran appelle la
// même fonction sur une année civile complète pour préremplir le prévisionnel, donc les deux usages
// coexistent et rien n'empêche l'un de prendre les bornes de l'autre.
// LA CAISSE (ligne 26.6, étape C3a) : sa lecture est celle du module (le drapeau baissé, la caisse absente, sans appel au
// réseau) tant qu'un cas n'en pose pas une autre — lue en entier, lue en partie —, pour jouer l'écran le drapeau levé.
const caisseDuTest = vi.hoisted(() => ({ lecture: null as null | ((dossierId: string) => unknown) }))
// L'état d'avant les comptes bancaires, que ces cas éprouvent : `COMPTES_BANCAIRES_PREVUS` est LEVÉ depuis le 27/11/2026
// (MCB5g en production, 258 et 259) ; ici forcé baissé — un drapeau levé garde son état d'avant éprouvé. L'écran sous le
// drapeau levé (un seul compte : celui d'hier ; plusieurs : chacun le sien) se joue dans les tests de MCB2 à MCB7.
vi.mock('../../lib/comptesBancaires', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/comptesBancaires')>()), COMPTES_BANCAIRES_PREVUS: false,
}))
vi.mock('../../lib/caisseLecture', async (original) => {
  const vrai = await original<typeof import('../../lib/caisseLecture')>()
  return {
    ...vrai,
    lireLaCaisse: (dossierId: string) => (caisseDuTest.lecture ? Promise.resolve(caisseDuTest.lecture(dossierId)) : vrai.lireLaCaisse(dossierId)),
  }
})
afterEach(() => { caisseDuTest.lecture = null })

// PUBLIER AU CLIENT (ligne 51.5, étape C4b) : le drapeau `SITUATIONS_PUBLIEES_EXPORTEES`, levé le 07/11/2026 avec sa
// migration, joué dans ses deux états par un accesseur (CLAUDE.md, Tests) ; levé par défaut, comme en production.
const situationsDuTest = vi.hoisted(() => ({ exportees: true }))
vi.mock('../../lib/situationsPubliees', async (original) => {
  const vrai = await original<typeof import('../../lib/situationsPubliees')>()
  return { ...vrai, get SITUATIONS_PUBLIEES_EXPORTEES() { return situationsDuTest.exportees } }
})
afterEach(() => { situationsDuTest.exportees = true })

// LA PRÉVISION PUBLIÉE AU CLIENT (C8-Q2) : le drapeau `PREVISIONS_PUBLIEES_PREVUES`, baissé tant que sa migration est
// préparée, joué dans ses deux états par un accesseur ; baissé par défaut, comme en production.
const previsionsDuTest = vi.hoisted(() => ({ prevues: false }))
vi.mock('../../lib/previsionsPubliees', async (original) => {
  const vrai = await original<typeof import('../../lib/previsionsPubliees')>()
  return { ...vrai, get PREVISIONS_PUBLIEES_PREVUES() { return previsionsDuTest.prevues } }
})
afterEach(() => { previsionsDuTest.prevues = false })

// RETVERS-Q1 : le drapeau `VERSION_DES_REPERES_PREVUE`, levé depuis que sa migration est en production (273, 30/11/2026), joué
// dans ses deux états par un accesseur (le code d'hier reste pour le retour) ; levé par défaut, comme en production. Levé, l'écriture du prévisionnel est doublée — sa forme se joue dans
// lib/versionDesReperes.test.ts — : ce qui se joue ici est le câblage (la ligne lue passée, la fenêtre, l'avis, la relecture).
const prevDuTest = vi.hoisted(() => ({
  leve: true,
  appels: [] as unknown[][],
  refus: null as null | { message: string; changee: boolean },
  porte: null as Promise<void> | null,
}))
vi.mock('../../lib/versionDesReperes', async (original) => {
  const vrai = await original<typeof import('../../lib/versionDesReperes')>()
  return {
    ...vrai,
    get VERSION_DES_REPERES_PREVUE() { return prevDuTest.leve },
    enregistrerPrevisionnel: async (...args: unknown[]) => {
      prevDuTest.appels.push(args)
      await prevDuTest.porte
      return prevDuTest.refus
    },
  }
})
afterEach(() => { prevDuTest.leve = true; prevDuTest.appels = []; prevDuTest.refus = null; prevDuTest.porte = null })

const faux = vi.hoisted(() => ({
  pieces: [] as unknown[],
  categories: [] as unknown[],
  immobilisations: [] as unknown[],
  ecritures: [] as unknown[],
  aNouveaux: [] as unknown[],
  // Les mouvements rapprochés, qui datent les pièces (lib/rattachement.ts).
  paiements: [] as unknown[],
  // Les parts des mouvements ventilés sur plusieurs comptes (lib/ventilationBanque.ts).
  ventilations: [] as unknown[],
  // Les parts des virements qui règlent plusieurs pièces (lib/reglementGroupe.ts).
  reglements: [] as unknown[],
  // Les échéances de cotisation, que le relevé paie ou non (lib/cotisationRapprochee.ts).
  cotisations: [] as unknown[],
  // Les tables dont la lecture ÉCHOUE. Un faux client qui ne sait pas refuser ne peut rien dire de
  // la famille « le vide est une affirmation » : il rend le même objet dans les deux cas.
  refusees: new Set<string>(),
  // Le serveur qui cesse de rendre au-delà de N lignes d'une table tout en annonçant le vrai total.
  muet: {} as Record<string, number>,
  // Les emprunts, et ce que l'écran en supprime ou en modifie — refusé à la demande.
  emprunts: [] as Emprunt[],
  suppressions: [] as { table: string }[],
  misesAJour: [] as { table: string; valeur: Record<string, unknown> }[],
  erreurSuppression: null as { message: string; code: string } | null,
  // Les lectures attendent que le test les libère (voir `retenir`) : on regarde l'écran PENDANT elles.
  porte: null as Promise<void> | null,
  // Les créations parties, dans l'ordre : UNE entrée = UN emprunt en base, que rien ne dédoublonne (`emprunts` n'a
  // d'unique que son identifiant, relevé en base le 09/10/2026). Leur réponse attend `porteCreation` quand le test la
  // pose : c'est la fenêtre pendant laquelle un second envoi arrive.
  creations: [] as { table: string; ligne: unknown }[],
  porteCreation: null as Promise<void> | null,
  erreurCreation: null as { message: string } | null,
  // Les tables que l'écran a nommées, dans l'ordre : ce qu'il lit (ou écrit) de la base.
  lues: [] as string[],
  // Le prévisionnel en base (RETVERS-Q1), rendu par sa lecture `maybeSingle` ; et les upserts partis, le code d'hier.
  previsionnel: null as unknown,
  upserts: [] as { table: string; valeur: unknown; options: unknown }[],
}))

vi.mock('../../lib/supabase', async () => {
  const { filtrer, predicatEq, predicatIs, predicatNot, predicatOr, predicatIn } = await import('../../test/filtresPostgrest')
  function chaine(table: string) {
    const c: Record<string, unknown> = {}
    let debut = 0
    let fin = Number.MAX_SAFE_INTEGER
    // `.not` et `.or` sont APPLIQUÉS (voir src/test/filtresPostgrest.ts) : acceptés sans effet, ils
    // laissaient ce test vert avec la lecture des mouvements rapprochés restreinte à ceux qui portent
    // une pièce — la situation, les ratios et le prévisionnel perdaient alors les recettes affectées.
    const predicats: Predicat[] = []
    let operation = 'select'
    Object.assign(c, {
      select: () => c, order: () => c,
      // Les filtres d'une mise à jour s'APPLIQUENT (audit du 28/11/2026) : ce sont eux qui retiennent l'emprunt lu.
      eq: (colonne: string, valeur: unknown) => { if (operation === 'update') predicats.push(predicatEq(colonne, valeur)); return c },
      is: (colonne: string, valeur: null) => { predicats.push(predicatIs(colonne, valeur)); return c },
      delete: () => { operation = 'delete'; faux.suppressions.push({ table }); return c },
      update: (valeur: Record<string, unknown>) => { operation = 'update'; faux.misesAJour.push({ table, valeur }); return c },
      insert: (ligne: unknown) => { operation = 'insert'; faux.creations.push({ table, ligne }); return c },
      upsert: (valeur: unknown, options: unknown) => { operation = 'upsert'; faux.upserts.push({ table, valeur, options }); return c },
      not: (colonne: string, operateur: string, valeur: unknown) => { predicats.push(predicatNot(colonne, operateur, valeur)); return c },
      // Les ventes facturées lisent les factures validées ET reprises (A8c : `.in('statut', etatsDesVentes())`) : le faux
      // applique ce filtre comme la base, une facture reprise d'un autre état écartée.
      in: (colonne: string, valeurs: readonly unknown[]) => { predicats.push(predicatIn(colonne, valeurs)); return c },
      or: (expression: string) => { predicats.push(predicatOr(expression)); return c },
      range: (d: number, f: number) => { debut = d; fin = f; return c },
      // VERS-Q4 : la suppression lit la ligne retirée — aucune quand la base l'a refusée.
      maybeSingle: () => operation === 'delete'
        ? Promise.resolve({ data: faux.erreurSuppression ? null : { id: 'retire' }, error: faux.erreurSuppression })
        : (operation === 'update' && table === 'emprunts'
        ? Promise.resolve((() => {
          // La mise à jour d'un emprunt rend la ligne écrite — aucune quand il a changé depuis la lecture.
          const visee = filtrer(faux.emprunts, predicats)[0]
          // Remplacée, jamais modifiée en place : les jeux d'essai sont des constantes que d'autres tests relisent.
          const valeur = faux.misesAJour[faux.misesAJour.length - 1].valeur
          if (visee) faux.emprunts = faux.emprunts.map((e) => (e === visee ? { ...e, ...valeur } : e))
          return { data: visee ? { id: visee.id } : null, error: null }
        })())
        : (faux.porte ?? Promise.resolve()).then(() => (faux.refusees.has(table)
        ? { data: null, error: { message: 'JWT expired' } }
        : { data: table === 'previsionnels_bancaires' ? faux.previsionnel : null, error: null }))),
      then: (suite: (r: unknown) => unknown) => {
        if (operation === 'delete') {
          return Promise.resolve({ data: null, error: faux.erreurSuppression }).then(suite)
        }
        if (operation === 'update') return Promise.resolve({ data: null, error: null }).then(suite)
        if (operation === 'upsert') return Promise.resolve({ data: null, error: null }).then(suite)
        if (operation === 'insert') {
          // Composée quand elle PART : une création retenue puis libérée répond selon l'état du moment de sa libération.
          const repondre = () => ({ data: null, error: faux.erreurCreation })
          return (faux.porteCreation ? faux.porteCreation.then(repondre) : Promise.resolve(repondre())).then(suite)
        }
        // Une lecture retenue rend l'état de la base à sa libération, comme un serveur lent.
        return (faux.porte ?? Promise.resolve()).then(() => lire()).then(suite)
      },
    })
    const lire = () => {
      // Une lecture REFUSÉE (relecture adverse du 12/12/2026) : `lireTout` la rend incomplète, avec son motif.
      if (faux.refusees.has(table)) return { data: null, error: { message: 'JWT expired' }, count: null }
      const donnees = filtrer(table === 'pieces' ? faux.pieces
        : table === 'emprunts' ? faux.emprunts
        : table === 'categories' ? faux.categories
        : table === 'immobilisations' ? faux.immobilisations
        : table === 'ecritures_brouillon' ? faux.ecritures
        : table === 'a_nouveaux' ? faux.aNouveaux
        : table === 'lignes_bancaires' ? faux.paiements
        : table === 'ventilations_bancaires' ? faux.ventilations
        : table === 'reglements_groupes' ? faux.reglements
        : table === 'cotisations_declarees' ? faux.cotisations : [], predicats)
      const muet = faux.muet[table]
      if (muet != null) return { data: donnees.slice(debut, Math.min(fin + 1, muet)), error: null, count: donnees.length }
      return { data: donnees, error: null, count: donnees.length }
    }
    return c
  }
  return { supabase: { from: (table: string) => { faux.lues.push(table); return chaine(table) } } }
})

// Typé sans `as` : le compilateur vérifie chaque champ contre la table (voir CLAUDE.md, quatre
// écrans où cette contrainte a mordu avant qu'un test n'ait tourné).
function recette(o: Partial<Piece> = {}): Piece {
  return {
    id: 'v1', dossier_id: 'd', uploaded_by: null, source: 'upload',
    storage_path: 'd/f.pdf', nom_fichier: 'f.pdf', storage_hash: null,
    date_piece: '2026-05-10', tiers: 'CPAM', montant_ht: 10000, montant_tva: null,
    montant_ttc: 10000, devise: 'EUR', montant_devise: null, taux_change: null,
    conversion_source: null, categorie_id: 'cat-recettes', sous_dossier_id: null,
    type_piece: 'vente', statut: 'validee', confiance: null,
    superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null, created_at: '2026-05-10T09:00:00Z', updated_at: '2026-05-10T09:00:00Z',
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, part_personnelle_centimes: null, vente_hors_des_factures: false,
    ...o,
  }
}

const CATEGORIE: Categorie = {
  id: 'cat-recettes', dossier_id: null, code: '706', libelle: 'Recettes', ordre: 1,
  compte_comptable: '706000', poste_2035: 'Recettes',
}

// Typé sans `as` : le compilateur confronte le jeu d'essai à la table. Le bien est en service depuis janvier
// 2025, donc amorti toute l'année 2026 — la dotation de l'exercice d'acquisition se compte prorata temporis
// depuis la mise en service (lib/amortissements.ts), et ce n'est pas ce que ces tests regardent.
function immobilisation(o: Partial<Immobilisation> = {}): Immobilisation {
  return {
    id: 'i1', dossier_id: 'd', piece_id: 'p1', nature_id: null, libelle: 'Matériel',
    valeur: 12000, duree_annees: 5, date_acquisition: '2025-01-05', date_mise_en_service: null,
    created_at: '2025-01-05T09:00:00Z', ...o,
  }
}

// Les quatre « Générer » attendent la lecture du dossier — avant elle, ils calculeraient sur des listes vides : on attend
// qu'ils s'offrent, HORS de l'`act`, puis on clique.
async function cliquerGenerer(titre: HTMLElement) {
  const bouton = within(titre.closest('div')!).getByRole('button', { name: 'Générer' }) as HTMLButtonElement
  await waitFor(() => expect(bouton.disabled).toBe(false))
  await act(async () => { bouton.click() })
}

async function ouvrirLaSituation(au: string, assujettiTva = true, modeComptable: 'tresorerie' | 'engagement' = 'tresorerie') {
  render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva={assujettiTva} modeComptable={modeComptable} />)
  const titre = await screen.findByRole('heading', { name: 'Situation intermédiaire', level: 3 })
  await cliquerGenerer(titre)
  // La date par défaut est « aujourd'hui » : on la fixe, sinon le test dirait autre chose chaque mois.
  await act(async () => { fireEvent.change(screen.getByLabelText('À la date du'), { target: { value: au } }) })
  return screen.getByRole('heading', { name: 'Situation intermédiaire', level: 2 }).closest('.card') as HTMLElement
}

// Le montant lu sur la LIGNE du poste, pas n'importe où dans la modale : les tuiles « Charges » et
// « Résultat » portent les mêmes chiffres, donc une recherche globale trouve plusieurs éléments et
// ne dit pas lequel elle a vu.
function totalDuPoste(modale: HTMLElement, poste: string): string | null {
  const cellule = within(modale).queryAllByRole('cell', { name: poste })[0]
  return cellule ? (cellule.nextElementSibling?.textContent ?? null) : null
}

// Combien de fois une phrase apparaît dans le TEXTE rendu — et non dans combien d'éléments. La
// différence décide : deux mises en garde recollées dans un même paragraphe restent un seul nœud.
function occurrences(racine: HTMLElement, phrase: string): number {
  return (racine.textContent ?? '').split(phrase).length - 1
}

afterEach(() => {
  vi.useRealTimers()
  // Le faux client est partagé par tout le fichier : une table laissée en refus contaminerait les
  // tests suivants, et le symptôme (un écran qui ne charge pas) ne ressemble à aucun des défauts
  // gardés ici.
  faux.refusees = new Set()
  faux.muet = {}
  faux.aNouveaux = []
  faux.paiements = []
  faux.ventilations = []
  faux.reglements = []
  faux.cotisations = []
  faux.emprunts = []
  faux.suppressions = []
  faux.misesAJour = []
  faux.erreurSuppression = null
  faux.porte = null
  faux.creations = []
  faux.porteCreation = null
  faux.erreurCreation = null
  faux.lues = []
})

describe('FinancementTab — situation intermédiaire', () => {
  it('rapporte la dotation à la période de l’état, pas à l’année', async () => {
    faux.pieces = [recette()]
    faux.categories = [CATEGORIE]
    faux.immobilisations = [immobilisation()]

    const modale = await ouvrirLaSituation('2026-06-30')

    // 12 000 € / 5 ans = 2 400 € par an, donc 1 200 € sur un premier semestre — et non 2 400.
    expect(totalDuPoste(modale, 'Amortissements')).toMatch(/^-1\s?200,00\s€$/)
    // Résultat 10 000 − 1 200, et non 10 000 − 2 400.
    expect(within(modale).getByText(/^8\s?800,00\s€$/)).toBeTruthy()
  })

  it('part du 1er janvier de l’exercice, pas plus tôt', async () => {
    // L'autre borne de la période. Trouvé par mutation : faire démarrer l'état un an plus tôt
    // laissait les cas ci-dessus entièrement verts, faute d'une pièce de l'année précédente dans le
    // jeu d'essai. Une période qui déborde sur l'exercice d'avant gonfle les recettes d'un état
    // qu'une banque lit comme « depuis le 1er janvier ».
    faux.pieces = [recette(), recette({ id: 'v-2025', date_piece: '2025-11-10', montant_ttc: 4000, montant_ht: 4000 })]
    faux.categories = [CATEGORIE]
    faux.immobilisations = []

    const modale = await ouvrirLaSituation('2026-06-30')

    expect(totalDuPoste(modale, 'Recettes')).toMatch(/^10\s?000,00\s€$/)
  })

  it('n’amortit pas un bien acquis après la date de l’état', async () => {
    faux.pieces = [recette()]
    faux.categories = [CATEGORIE]
    faux.immobilisations = [immobilisation({ date_acquisition: '2026-12-15' })]

    const modale = await ouvrirLaSituation('2026-06-30')

    expect(totalDuPoste(modale, 'Amortissements')).toBeNull()
    expect(within(modale).getAllByText(/^10\s?000,00\s€$/).length).toBeGreaterThan(0)
  })

  // GARDE SYMÉTRIQUE : sans elle, « la dotation est plus petite » serait satisfait par un écran qui
  // n'affiche jamais d'amortissement du tout.
  it('affiche bien la dotation entière sur une année civile complète', async () => {
    faux.pieces = [recette()]
    faux.categories = [CATEGORIE]
    faux.immobilisations = [immobilisation()]

    const modale = await ouvrirLaSituation('2026-12-31')

    expect(totalDuPoste(modale, 'Amortissements')).toMatch(/^-2\s?400,00\s€$/)
  })

  // LE DIVISEUR QUI ANNUALISE LA CAF, et l'étiquette qui l'annonce.
  //
  // L'écran lisait `new Date().getMonth() + 1` — le NUMÉRO du mois courant — et l'écrivait tel quel
  // sous les ratios : « sur 9 mois écoulés cette année » un 1er septembre, quand huit le sont. Le
  // nombre n'est exact que le DERNIER jour de chaque mois, et il DIVISE la CAF : au 1er février, la
  // valeur annoncée valait la moitié de la juste, sur un chiffre montré à une banque.
  //
  // Le temps est FIXÉ ici : lu sur l'horloge, ce test dirait autre chose chaque jour — et serait
  // juste par hasard le 30 du mois, c'est-à-dire précisément le jour où l'ancien calcul l'était.
  it('annonce les mois réellement écoulés, pas le numéro du mois', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 8, 1, 12, 0, 0))   // 1er septembre 2026, midi (heure locale)
    faux.pieces = [recette()]
    faux.categories = [CATEGORIE]
    faux.immobilisations = []

    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva modeComptable="tresorerie" />)

    // Le libellé est coupé en plusieurs nœuds par le `<strong>` du montant : on lit le texte du
    // paragraphe entier plutôt qu'un nœud, sinon le test échoue pour une raison qui n'est pas la
    // sienne.
    const titre = await screen.findByRole('heading', { name: 'Dettes & ratios bancaires', level: 3 })
    await cliquerGenerer(titre)

    // Le libellé est coupé en plusieurs nœuds par le `<strong>` du montant : on lit le texte du
    // paragraphe entier plutôt qu'un nœud, sinon le test échoue pour une raison qui n'est pas la
    // sienne.
    const ligne = (await screen.findByText(/CAF annuelle estimée/)).textContent ?? ''
    expect(ligne).toMatch(/sur 8,0 mois écoulés cette année/)
    expect(ligne).not.toMatch(/sur 9,0/)
  })

  it('compte en engagement la recette facturée, encaissée ou non', async () => {
    // La même recette qu'au test suivant, facturée en mai et encaissée en septembre : au 1er septembre,
    // un dossier en engagement la compte déjà — 10 000 € ramenés à douze mois sur 241 jours en
    // 30/360, soit 14 937,76 €.
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 8, 1, 12, 0, 0))
    faux.pieces = [recette()]
    faux.categories = [CATEGORIE]
    faux.immobilisations = []
    faux.paiements = [{
      id: 'l1', dossier_id: 'd', date: '2026-09-15', libelle: 'VIR CPAM', montant: 10000, statut: 'rapprochee',
      piece_id: 'v1', cotisation_id: null, prelevement_personnel: false, source_fichier: null, libelle_brut: null,
      created_at: '2026-09-15T09:00:00Z',
    }]

    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva modeComptable="engagement" />)
    const titre = await screen.findByRole('heading', { name: 'Dettes & ratios bancaires', level: 3 })
    await cliquerGenerer(titre)

    const ligne = (await screen.findByText(/CAF annuelle estimée/)).textContent ?? ''
    expect(ligne).toMatch(/14\s?937,76\s€/)
  })

  it('ne compte dans la CAF qu’une recette déjà encaissée', async () => {
    // Facturée en mai, encaissée le 15 septembre : au 1er septembre, rien n'est entré. Sans les
    // paiements, la CAF annualisée annonçait 15 000 € (10 000 × 12 / 8).
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 8, 1, 12, 0, 0))
    faux.pieces = [recette()]
    faux.categories = [CATEGORIE]
    faux.immobilisations = []
    faux.paiements = [{
      id: 'l1', dossier_id: 'd', date: '2026-09-15', libelle: 'VIR CPAM', montant: 10000, statut: 'rapprochee',
      piece_id: 'v1', cotisation_id: null, prelevement_personnel: false, source_fichier: null, libelle_brut: null,
      created_at: '2026-09-15T09:00:00Z',
    }]

    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva modeComptable="tresorerie" />)
    const titre = await screen.findByRole('heading', { name: 'Dettes & ratios bancaires', level: 3 })
    await cliquerGenerer(titre)

    const ligne = (await screen.findByText(/CAF annuelle estimée/)).textContent ?? ''
    // Sans recette encaissée, aucune CAF ne se dégage encore : l'écran dit « — », et c'est le
    // chiffre d'avant, 15 000 €, qui serait le défaut.
    expect(ligne).not.toMatch(/15\s?000,00/)
    expect(ligne).toMatch(/ramenée à 12\) : —$/)
  })
})


describe('FinancementTab — « Publier au client », drapeau par drapeau', () => {
  it('baissé : le bloc absent, et rien lu de situations_publiees', async () => {
    situationsDuTest.exportees = false
    faux.pieces = [recette()]
    faux.categories = [CATEGORIE]
    const modale = await ouvrirLaSituation('2026-06-30')
    // La situation s'est calculée (sa ligne de recettes est là) : l'absence du bloc n'est pas un écran vide.
    expect(totalDuPoste(modale, 'Recettes')).not.toBeNull()
    expect(within(modale).queryByRole('heading', { name: 'Publier au client' })).toBeNull()
    expect(faux.lues).not.toContain('situations_publiees')
  })

  it('levé : le bloc présent, et la lecture des situations partie', async () => {
    faux.pieces = [recette()]
    faux.categories = [CATEGORIE]
    const modale = await ouvrirLaSituation('2026-06-30')
    expect(await within(modale).findByRole('heading', { name: 'Publier au client' })).toBeTruthy()
    await waitFor(() => expect(faux.lues).toContain('situations_publiees'))
  })

  // LE CABINET SANS LA TENUE (sql-options-tenue#2, relecture du 01/01/2027) : la situation publiée est de la tenue (la case
  // « Comptes », « Mes comptes »), que `frontiere_de_la_tenue` exige en base à la publication ; le bloc s'offrait quand même et
  // le refus ne venait qu'après le clic. La situation se calcule toujours (Financement est du socle) ; l'avis du module à la place.
  it('la tenue fermée : la situation se calcule, sans « Publier au client », l’avis du module à sa place', async () => {
    faux.pieces = [recette()]
    faux.categories = [CATEGORIE]
    const ouverts = MODULES_OPTIONNELS.filter((m): m is ModuleOptionnel => m !== 'tenue')
    render(
      <ModulesFournis etat={{ etat: 'lus', ouverts }}>
        <FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva modeComptable="tresorerie" />
      </ModulesFournis>,
    )
    await cliquerGenerer(await screen.findByRole('heading', { name: 'Situation intermédiaire', level: 3 }))
    await act(async () => { fireEvent.change(screen.getByLabelText('À la date du'), { target: { value: '2026-06-30' } }) })
    const modale = screen.getByRole('heading', { name: 'Situation intermédiaire', level: 2 }).closest('.card') as HTMLElement
    expect(totalDuPoste(modale, 'Recettes')).not.toBeNull()
    expect(within(modale).queryByRole('heading', { name: 'Publier au client' })).toBeNull()
    expect(within(modale).queryByRole('button', { name: /Publier cette situation/ })).toBeNull()
    expect(faux.lues).not.toContain('situations_publiees')
    expect(modale.querySelector('[data-module-ferme="tenue"]')?.textContent).toMatch(/^La publication de la situation au client appartient au module /)
  })
})

// LA PRÉVISION PUBLIÉE AU CLIENT, SOUS LE PLAN DE TRÉSORERIE (C8-Q2) : le câblage — le bloc et sa lecture suivent le
// drapeau, la prévision porte les mois que le plan affiche, et une lecture partielle du dossier n'en publie rien. Le jour est
// figé au 15 novembre 2026, midi à Paris : le plan affiché et la prévision portent sur les mêmes mois sous les quatre fuseaux.
describe('FinancementTab — « Publier au client » sous le plan de trésorerie (C8-Q2), drapeau par drapeau', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-15T11:00:00Z'))
    faux.ecritures = ['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10']
      .map((mois) => ({ date: `${mois}-15`, sens: 'debit', montant: 600 }))
  })
  afterEach(() => { faux.ecritures = [] })

  async function ouvrirLePlanDeTresorerie() {
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva={false} modeComptable="tresorerie" />)
    const titre = await screen.findByRole('heading', { name: 'Plan de trésorerie', level: 3 })
    await cliquerGenerer(titre)
    return screen.getByRole('heading', { name: 'Plan de trésorerie', level: 2 }).closest('.card') as HTMLElement
  }

  it('baissé : le bloc absent, et rien lu des prévisions', async () => {
    const modale = await ouvrirLePlanDeTresorerie()
    expect(within(modale).getAllByRole('row').length).toBeGreaterThan(1)
    expect(within(modale).queryByRole('heading', { name: 'Publier au client' })).toBeNull()
    expect(faux.lues).not.toContain('previsions_publiees')
  })

  // « Ma trésorerie » est de l'espace client de gestion : sans lui, le cabinet publiait une prévision que le client ne voyait
  // nulle part (relecture du 01/01/2027, le scanner des sections étendu par sql-options-tenue#1).
  it('levé, l’espace client de gestion fermé : le plan se calcule, sans « Publier au client », l’avis du module à sa place', async () => {
    previsionsDuTest.prevues = true
    const ouverts = MODULES_OPTIONNELS.filter((m): m is ModuleOptionnel => m !== 'espace_client')
    render(
      <ModulesFournis etat={{ etat: 'lus', ouverts }}>
        <FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva={false} modeComptable="tresorerie" />
      </ModulesFournis>,
    )
    await cliquerGenerer(await screen.findByRole('heading', { name: 'Plan de trésorerie', level: 3 }))
    const modale = screen.getByRole('heading', { name: 'Plan de trésorerie', level: 2 }).closest('.card') as HTMLElement
    expect(within(modale).getAllByRole('row').length).toBeGreaterThan(1)
    expect(within(modale).queryByRole('heading', { name: 'Publier au client' })).toBeNull()
    expect(faux.lues).not.toContain('previsions_publiees')
    expect(modale.querySelector('[data-module-ferme="espace_client"]')?.textContent).toMatch(/^La publication de la prévision au client appartient au module /)
  })

  it('levé : le bloc présent, sa lecture partie, et la prévision porte les mois du plan affiché', async () => {
    previsionsDuTest.prevues = true
    const modale = await ouvrirLePlanDeTresorerie()
    expect(await within(modale).findByRole('heading', { name: 'Publier au client' })).toBeTruthy()
    expect(faux.lues).toContain('previsions_publiees')
    // Le raccord (C8Q2-Q3) d'abord : de la dernière écriture de banque, le 15/10/2026, à la fin du mois en cours ; puis le
    // premier mois complet, parti de sa fin.
    const lignes = within(modale).getAllByRole('row')
    expect(lignes[1].querySelector('td')?.textContent).toBe('Du 16/10/2026 au 30/11/2026')
    expect(lignes[2].querySelector('td')?.textContent).toBe('2026-12')
    expect(lignes[2].querySelectorAll('td')[1].textContent).toBe(lignes[1].querySelectorAll('td')[4].textContent)
    expect(modale.textContent).toContain('celui des écritures de banque au 15/10/2026 : la première ligne, le raccord')
    const bouton = await within(modale).findByRole('button', { name: 'Publier cette prévision' }) as HTMLButtonElement
    await waitFor(() => expect(bouton.disabled).toBe(false))
    fireEvent.click(bouton)
    const fenetre = screen.getByRole('alertdialog')
    expect(fenetre.textContent).toContain('de décembre 2026 à mai 2027')
    expect(fenetre.textContent).toContain('de mai 2026 à octobre 2026 (6 mois, des mouvements sur 6)')
  })

  it('levé, les écritures du compte de banque lues en partie : rien ne se publie', async () => {
    previsionsDuTest.prevues = true
    faux.muet = { ecritures_brouillon: 2 }
    const modale = await ouvrirLePlanDeTresorerie()
    expect(await within(modale).findByText(/Le plan ne repose pas sur des lectures entières/)).toBeTruthy()
    expect((within(modale).getByRole('button', { name: 'Publier cette prévision' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

// CE QU'AUCUN TEST DE `src/lib` NE PEUT VOIR : le plan de trésorerie lit `ecritures_brouillon`, pas
// les relevés importés. Mesuré le 22/09/2026 — les quatre dossiers de la base portent 0 écriture
// bancaire pour 954 lignes de relevé importées, donc TOUT dossier ouvrant cet écran aujourd'hui lit
// une projection plate à zéro. Le module a raison de rendre 0 ; ce qui manquait est que l'écran
// distingue ce zéro-là d'un zéro observé.
describe('FinancementTab — ce sur quoi la projection repose', () => {
  function ecritureBanque(mois: string, montant: number) {
    return { date: `${mois}-15`, sens: 'debit', montant }
  }
  // Les six mois complets qui précèdent le mois en cours — ceux que la moyenne regarde.
  function sixMoisServis() {
    return [1, 2, 3, 4, 5, 6].map((d) => ecritureBanque(ajouterMois(premierJourDuMoisCourant(), -d).slice(0, 7), 600))
  }

  async function ouvrir(carte: string) {
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva modeComptable="tresorerie" />)
    const titre = await screen.findByRole('heading', { name: carte, level: 3 })
    await cliquerGenerer(titre)
    return screen.getByRole('heading', { name: carte, level: 2 }).closest('.card') as HTMLElement
  }

  it('dit que la moyenne ne repose sur rien quand aucune écriture bancaire n’a été lue', async () => {
    faux.ecritures = []
    const modale = await ouvrir('Plan de trésorerie')
    // La cause est actionnable, et c'est le piège du dossier réel : le relevé est importé, mais les
    // écritures ne sont pas générées — l'écran lit les secondes.
    expect(within(modale).getByText(/rien de comptabilisé/)).toBeTruthy()
    // ET DITE UNE SEULE FOIS. Un historique vide implique une fenêtre vide, donc les deux réserves se
    // déclenchent ensemble et pour la même cause : les afficher toutes deux répéterait la même phrase
    // en rouge sous elle-même, et une mise en garde qu'on répète cesse d'être lue.
    //
    // ON COMPTE LES OCCURRENCES DANS LE TEXTE, PAS LES ÉLÉMENTS : `queryAllByText` compte des NŒUDS,
    // donc concaténer les deux réserves dans un seul paragraphe lui rendait encore « 1 ». La mutation
    // qui les recolle a survécu à cette assertion-là — c'est elle qui a exigé cette forme.
    expect(occurrences(modale, 'écritures générées')).toBe(1)
  })

  it('se tait quand les six mois demandés sont servis', async () => {
    // GARDE SYMÉTRIQUE : sans lui, « l'écran prévient » serait satisfait par un écran qui prévient
    // TOUJOURS, et la mise en garde cesserait d'être lue.
    faux.ecritures = sixMoisServis()
    const modale = await ouvrir('Plan de trésorerie')
    expect(within(modale).queryAllByText(/ne repose sur rien/)).toHaveLength(0)
    expect(within(modale).queryAllByText(/de ces 6 mois/)).toHaveLength(0)
  })

  it('annonce une assiette plus courte que l’étiquette quand l’historique est partiel', async () => {
    faux.ecritures = sixMoisServis().slice(0, 2)
    const modale = await ouvrir('Plan de trésorerie')
    expect(within(modale).getByText(/2 de ces 6 mois/)).toBeTruthy()
    expect(within(modale).getByText(/sous-estimée/)).toBeTruthy()
  })

  it('dit que la trésorerie de la situation intermédiaire n’est pas « zéro à la banque »', async () => {
    // TROISIÈME consommateur de la même source, et celui qu'il aurait été le plus facile d'oublier :
    // « Trésorerie à cette date : 0,00 € » est arithmétiquement juste, donc muet.
    faux.ecritures = []
    const modale = await ouvrir('Situation intermédiaire')
    expect(within(modale).getByText(/rien de comptabilisé/)).toBeTruthy()
  })

  it('se tait sur la trésorerie dès qu’une écriture bancaire existe', async () => {
    faux.ecritures = sixMoisServis()
    const modale = await ouvrir('Situation intermédiaire')
    expect(within(modale).queryAllByText(/rien de comptabilisé/)).toHaveLength(0)
  })

  it('dit POURQUOI le taux d’endettement est à « — »', async () => {
    // Ce ratio est le premier qu'une banque regarde, et son « — » ne distinguait pas « pas encore
    // d'historique » de « le rythme est nul ».
    faux.ecritures = []
    const modale = await ouvrir('Dettes & ratios bancaires')
    expect(within(modale).getByText(/ne repose sur rien/)).toBeTruthy()
  })

  it('laisse le taux d’endettement sans réserve quand la moyenne est servie', async () => {
    faux.ecritures = sixMoisServis()
    const modale = await ouvrir('Dettes & ratios bancaires')
    expect(within(modale).queryAllByText(/ne repose sur rien/)).toHaveLength(0)
  })
})

// UNE LECTURE REFUSÉE N'EST PAS « AUCUN PRÉVISIONNEL » (22/09/2026).
//
// QUATRIÈME COPIE DE « LECTURE → FORMULAIRE → UPSERT DE TOUS LES CHAMPS », et elle est arrivée par
// la porte que le scanner ne regardait pas : `lecturesVerifiees.test.ts` part de `await supabase`,
// or une entrée de `Promise.all` s'écrit sans `await`. Les trois premières copies
// (InformationsTab, ClientInformations, CabinetBrandingPage) ont été corrigées le 21/09/2026 par ce
// scanner même ; celle-ci a survécu un jour de plus, à six lignes d'une lecture qu'il voyait.
//
// Ce que ça coûtait : `previsionnel` nul est EXACTEMENT l'écran d'un dossier qui n'a jamais rien
// enregistré — bouton « Générer », pas de ligne « Dernière hypothèse enregistrée ». Le premier
// enregistrement écrase alors les deux taux ET `note_hypotheses`, du texte libre que personne ne
// relit, donc que personne ne verrait partir. Sur le document qu'un cabinet montre à une banque.
//
// Le module `lib/previsionnel.ts` est juste et le reste : ce qui se joue ici est le CÂBLAGE, qu'aucun
// test de `src/lib` ne peut voir.
describe('FinancementTab — le prévisionnel ne s’enregistre pas sur une lecture refusée', () => {
  // ON ATTEND QUE LE CHARGEMENT AIT ATTERRI, PAS QU'UN TITRE SOIT LÀ.
  //
  // Les titres de cet écran sont rendus dès le PREMIER rendu, avant que `load()` n'ait résolu son
  // `Promise.all` : s'y ancrer rend un test qui passe ou échoue selon l'ordonnancement des
  // microtâches — le mien a échoué une fois sur trois exécutions de `test:fuseaux`, ce qui est la
  // pire forme (assez rare pour passer pour du bruit de CI). La tuile « Trésorerie actuelle » affiche
  // « — » tant que `loading` est vrai : c'est le seul signal de fin de chargement que l'écran donne.
  async function attendreChargement() {
    const tuile = screen.getByText('Trésorerie actuelle (banque)').parentElement as HTMLElement
    await waitFor(() => expect(tuile.querySelector('strong')?.textContent).not.toBe('—'))
  }

  function carteDuPrevisionnel() {
    const titre = screen.getByRole('heading', { name: 'Prévisionnel à 3 ans', level: 3 })
    return { titre, entete: titre.parentElement as HTMLElement }
  }

  it('dit qu’on n’a pas lu, et ferme le formulaire', async () => {
    faux.refusees = new Set(['previsionnels_bancaires'])
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva modeComptable="tresorerie" />)
    await attendreChargement()

    const { entete } = carteDuPrevisionnel()
    // La phrase d'abord, le message de la base entre parenthèses : il ne la remplace plus (PRAT3-Q1).
    expect(screen.getByText(/^Le prévisionnel enregistré n'a pas pu être lu \(JWT expired\)\. Le formulaire reste fermé/)).toBeTruthy()
    expect(screen.getByText(/ce n'est pas « aucun prévisionnel »/i)).toBeTruthy()
    expect(within(entete).getByRole('button').hasAttribute('disabled')).toBe(true)
  })

  // LE GARDE SYMÉTRIQUE : sans lui, « le bouton est fermé » serait satisfait par un bouton toujours
  // fermé — et aucun des tests de situation intermédiaire ci-dessus ne le remarquerait, ils passent
  // par le bouton de l'AUTRE carte.
  it('mais laisse générer quand la lecture a réussi', async () => {
    faux.refusees = new Set()
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva modeComptable="tresorerie" />)
    await attendreChargement()

    const { entete } = carteDuPrevisionnel()
    expect(within(entete).getByRole('button').hasAttribute('disabled')).toBe(false)
    expect(screen.queryByText(/JWT expired/)).toBeNull()
  })
})

// LA PÉRIODE D'UNE PIÈCE EST CELLE DE SON PAIEMENT (lib/rattachement.ts), comme dans la 2035 dont cet
// état est la version « à ce jour ». Le calcul est testé à part ; ici c'est le CÂBLAGE — que l'écran
// lise les paiements et les passe aux trois usages de la situation.
describe('FinancementTab — une recette compte à son encaissement', () => {
  const ENCAISSEE_EN_JUILLET = {
    id: 'l1', dossier_id: 'd', date: '2026-07-02', libelle: 'VIR CPAM', montant: 10000, statut: 'rapprochee',
    piece_id: 'v1', cotisation_id: null, prelevement_personnel: false, source_fichier: null, libelle_brut: null,
    created_at: '2026-07-03T09:00:00Z',
  }

  it('ne porte pas au 30 juin une recette facturée en mai et encaissée en juillet', async () => {
    faux.pieces = [recette()]
    faux.categories = [CATEGORIE]
    faux.immobilisations = []
    faux.paiements = [ENCAISSEE_EN_JUILLET]

    const auJuin = await ouvrirLaSituation('2026-06-30')
    expect(totalDuPoste(auJuin, 'Recettes')).toBeNull()
    await act(async () => { fireEvent.change(screen.getByLabelText('À la date du'), { target: { value: '2026-07-31' } }) })
    expect(totalDuPoste(auJuin, 'Recettes')).toMatch(/^10\s?000,00\s€$/)
  })

  it('la porte à sa date de facture quand aucun encaissement n’est rapproché', async () => {
    // Le garde symétrique : sans lui, « suit l'encaissement » serait satisfait par un écran qui
    // écarte toute recette non rapprochée.
    faux.pieces = [recette()]
    faux.categories = [CATEGORIE]
    faux.immobilisations = []

    const auJuin = await ouvrirLaSituation('2026-06-30')
    expect(totalDuPoste(auJuin, 'Recettes')).toMatch(/^10\s?000,00\s€$/)
  })

  // EN ENGAGEMENT (lib/engagement.ts), la recette compte à la date de sa FACTURE : l'écran doit passer
  // le modèle du dossier à la situation, sans quoi une société à l'IS aurait un état daté à l'encaissement.
  it('en engagement, porte au 30 juin la recette facturée en mai, encaissée ou non', async () => {
    faux.pieces = [recette()]
    faux.categories = [CATEGORIE]
    faux.immobilisations = []
    faux.paiements = [ENCAISSEE_EN_JUILLET]

    const auJuin = await ouvrirLaSituation('2026-06-30', true, 'engagement')
    expect(totalDuPoste(auJuin, 'Recettes')).toMatch(/^10\s?000,00\s€$/)
  })

  it('dit la lecture partielle quand les PAIEMENTS sont lus en partie', async () => {
    faux.pieces = [recette()]
    faux.categories = [CATEGORIE]
    faux.immobilisations = []
    faux.paiements = [ENCAISSEE_EN_JUILLET]
    faux.muet = { lignes_bancaires: 0 }
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva modeComptable="tresorerie" />)

    expect(await screen.findByText(/n'ont pas pu être lu/)).toBeTruthy()
  })
})

// UN VIREMENT QUI RÈGLE PLUSIEURS RECETTES (ligne 26) : chacune compte à la date du virement, comme un
// encaissement rapproché seul. Le virement ne porte aucune pièce — elles sont dans ses parts, que l'écran doit
// lire : sans elles, les deux recettes retomberaient sur leur date de facture, avant l'état arrêté au 30 juin.
describe('FinancementTab — des recettes encaissées par un virement groupé', () => {
  const VIREMENT_DE_JUILLET = {
    id: 'g', dossier_id: 'd', date: '2026-07-02', libelle: 'VIR CPAM', montant: 15000, statut: 'rapprochee',
    piece_id: null, cotisation_id: null, reglement_groupe: true, prelevement_personnel: false, source_fichier: null,
    libelle_brut: null, created_at: '2026-07-03T09:00:00Z',
  }
  const PARTS = [
    { id: 'g1', dossier_id: 'd', ligne_bancaire_id: 'g', piece_id: 'v1', montant: 10000, created_at: '2026-07-03T09:00:00Z' },
    { id: 'g2', dossier_id: 'd', ligne_bancaire_id: 'g', piece_id: 'v2', montant: 5000, created_at: '2026-07-03T09:00:00Z' },
  ]

  it('ne les porte pas au 30 juin, et les porte au 31 juillet', async () => {
    faux.pieces = [recette(), recette({ id: 'v2', montant_ht: 5000, montant_ttc: 5000 })]
    faux.categories = [CATEGORIE]
    faux.immobilisations = []
    faux.paiements = [VIREMENT_DE_JUILLET]
    faux.reglements = PARTS

    const auJuin = await ouvrirLaSituation('2026-06-30')
    expect(totalDuPoste(auJuin, 'Recettes')).toBeNull()
    await act(async () => { fireEvent.change(screen.getByLabelText('À la date du'), { target: { value: '2026-07-31' } }) })
    expect(totalDuPoste(auJuin, 'Recettes')).toMatch(/^15\s?000,00\s€$/)
  })

  it('dit la lecture partielle quand les parts sont lues en partie', async () => {
    faux.pieces = [recette()]
    faux.categories = [CATEGORIE]
    faux.immobilisations = []
    faux.paiements = [VIREMENT_DE_JUILLET]
    faux.reglements = PARTS
    faux.muet = { reglements_groupes: 1 }
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva modeComptable="tresorerie" />)

    expect(await screen.findByText(/n'ont pas pu être lu/)).toBeTruthy()
  })
})

// LE PRÉREMPLISSAGE N'ÉCRIT RIEN LUI-MÊME — mais ce qu'il pose part tel quel au premier « Enregistrer »,
// sur le document qu'on montre à une banque, et la fenêtre recouvre le bandeau qui dirait que la
// lecture est incomplète. Sur une lecture partielle, il se suspend.
describe('FinancementTab — préremplir le prévisionnel', () => {
  const ANNEE_REFERENCE = anneeEtMoisEcoules().annee - 1

  async function ouvrirLePrevisionnel(modeComptable: 'tresorerie' | 'engagement' = 'tresorerie') {
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva modeComptable={modeComptable} />)
    const tuile = screen.getByText('Trésorerie actuelle (banque)').parentElement as HTMLElement
    await waitFor(() => expect(tuile.querySelector('strong')?.textContent).not.toBe('—'))
    const titre = screen.getByRole('heading', { name: 'Prévisionnel à 3 ans', level: 3 })
    await act(async () => { within(titre.parentElement as HTMLElement).getByRole('button').click() })
    return screen.getByRole('button', { name: 'Précharger depuis cette année' })
  }

  function poser() {
    faux.pieces = [
      recette({ id: 'v1', date_piece: `${ANNEE_REFERENCE}-03-10` }),
      recette({ id: 'v2', date_piece: `${ANNEE_REFERENCE}-09-10`, montant_ht: 5000, montant_ttc: 5000 }),
    ]
    faux.categories = [CATEGORIE]
    faux.immobilisations = []
    faux.ecritures = []
  }

  it('se suspend sur des pièces lues à moitié', async () => {
    poser()
    faux.muet = { pieces: 1 }
    const bouton = await ouvrirLePrevisionnel()

    expect(bouton.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText(/Préremplissage suspendu/)).toBeTruthy()
    await act(async () => { bouton.click() })
    expect((screen.getByLabelText('CA de référence (€)') as HTMLInputElement).value).toBe('0')
  })

  it('préremplit sans la recette encaissée l’année suivante', async () => {
    // La même règle que la 2035 : la recette de septembre encaissée en janvier suivant n'appartient
    // pas au chiffre d'affaires de l'année de référence.
    poser()
    faux.paiements = [{
      id: 'l2', dossier_id: 'd', date: `${ANNEE_REFERENCE + 1}-01-05`, libelle: 'VIR', montant: 5000, statut: 'rapprochee',
      piece_id: 'v2', cotisation_id: null, prelevement_personnel: false, source_fichier: null, libelle_brut: null,
      created_at: `${ANNEE_REFERENCE + 1}-01-05T09:00:00Z`,
    }]
    const bouton = await ouvrirLePrevisionnel()
    await act(async () => { bouton.click() })
    expect((screen.getByLabelText('CA de référence (€)') as HTMLInputElement).value).toBe('10000,00')
  })

  it('préremplit en engagement les recettes facturées dans l’année, encaissées ou non', async () => {
    poser()
    faux.paiements = [{
      id: 'l2', dossier_id: 'd', date: `${ANNEE_REFERENCE + 1}-01-05`, libelle: 'VIR', montant: 5000, statut: 'rapprochee',
      piece_id: 'v2', cotisation_id: null, prelevement_personnel: false, source_fichier: null, libelle_brut: null,
      created_at: `${ANNEE_REFERENCE + 1}-01-05T09:00:00Z`,
    }]
    const bouton = await ouvrirLePrevisionnel('engagement')
    await act(async () => { bouton.click() })
    expect((screen.getByLabelText('CA de référence (€)') as HTMLInputElement).value).toBe('15000,00')
  })

  it('préremplit, sur une lecture complète, les recettes de l’année entière', async () => {
    // Le garde symétrique : sans lui, « se suspend » serait satisfait par un bouton toujours fermé.
    poser()
    const bouton = await ouvrirLePrevisionnel()

    expect(screen.queryByText(/Préremplissage suspendu/)).toBeNull()
    await act(async () => { bouton.click() })
    expect((screen.getByLabelText('CA de référence (€)') as HTMLInputElement).value).toBe('15000,00')
  })
})

// L'OUVERTURE D'UN DOSSIER REPRIS (ligne 29, décision du cabinet du 26/09/2026). Le calcul est dans
// `lib/planTresorerie.ts` et `lib/aNouveaux.ts`, testés ; ce qui se joue ici est le CÂBLAGE — que les
// trois chiffres de trésorerie de l'écran partent du solde repris, et qu'une écriture antérieure à
// l'ouverture n'y soit pas comptée une seconde fois.
describe('FinancementTab — un dossier ouvert par des à-nouveaux', () => {
  const ouverture = [
    { id: 'an-1', dossier_id: 'd', date: '2026-01-01', compte: '512000', compte_origine: '51210000', libelle: 'Banque Populaire', sens: 'debit', montant: 4000, source_nom: 'balance-2025.csv', source_empreinte: 'a'.repeat(64), created_at: '2026-09-26T10:00:00Z' },
    { id: 'an-2', dossier_id: 'd', date: '2026-01-01', compte: '108', compte_origine: '108', libelle: 'Compte de l’exploitant', sens: 'credit', montant: 4000, source_nom: 'balance-2025.csv', source_empreinte: 'a'.repeat(64), created_at: '2026-09-26T10:00:00Z' },
  ]
  // Décembre est déjà dans les 4 000 € repris : l'ajouter le compterait deux fois.
  const mouvements = [
    { date: '2025-12-15', sens: 'debit', montant: 700 },
    { date: '2026-02-10', sens: 'debit', montant: 1000 },
    { date: '2026-03-05', sens: 'credit', montant: 250 },
  ]

  function montantDe(carte: HTMLElement): string {
    return carte.querySelector('strong')?.textContent ?? ''
  }

  it('part du solde repris pour la trésorerie actuelle, sans l’écriture antérieure', async () => {
    faux.aNouveaux = ouverture
    faux.ecritures = mouvements
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva modeComptable="tresorerie" />)
    const tuile = (await screen.findByText('Trésorerie actuelle (banque)')).closest('.card') as HTMLElement
    await waitFor(() => expect(montantDe(tuile)).toMatch(/^4\s?750,00\s€$/))
    expect(within(tuile).getByText('Depuis l’ouverture du 01/01/2026 (à-nouveaux).')).toBeTruthy()
  })

  // GARDE SYMÉTRIQUE : sans elle, « l'écran part du solde repris » serait satisfait par un écran qui
  // ajoute toujours quelque chose, ou qui annonce une ouverture qui n'existe pas.
  it('cumule tout l’historique quand rien n’ouvre le dossier, et ne parle pas d’ouverture', async () => {
    faux.ecritures = mouvements
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva modeComptable="tresorerie" />)
    const tuile = (await screen.findByText('Trésorerie actuelle (banque)')).closest('.card') as HTMLElement
    await waitFor(() => expect(montantDe(tuile)).toMatch(/^1\s?450,00\s€$/))
    expect(within(tuile).queryAllByText(/Depuis l’ouverture/)).toHaveLength(0)
  })

  async function situationAu(date: string) {
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva modeComptable="tresorerie" />)
    const titre = await screen.findByRole('heading', { name: 'Situation intermédiaire', level: 3 })
    // Attendre la fin du chargement : la modale reçoit l'ouverture à l'ouverture, pas après.
    await waitFor(() => expect(screen.queryAllByText('—')).toHaveLength(0))
    await cliquerGenerer(titre)
    await act(async () => { fireEvent.change(screen.getByLabelText('À la date du'), { target: { value: date } }) })
    const modale = screen.getByRole('heading', { name: 'Situation intermédiaire', level: 2 }).closest('.card') as HTMLElement
    const carte = within(modale).getByText('Trésorerie à cette date').closest('.card') as HTMLElement
    return { modale, tresorerie: montantDe(carte) }
  }

  it('part du solde repris pour la trésorerie à une date de la situation intermédiaire', async () => {
    faux.aNouveaux = ouverture
    faux.ecritures = mouvements
    const { modale, tresorerie } = await situationAu('2026-02-28')
    expect(tresorerie).toMatch(/^5\s?000,00\s€$/)
    expect(within(modale).queryAllByText(/rien de comptabilisé/)).toHaveLength(0)
  })

  it('tient le solde repris pour un vrai solde, même sans aucune écriture', async () => {
    // La banque soldée à la reprise est un zéro CONNU ; ici elle ne l'est pas, et le chiffre suffit.
    faux.aNouveaux = ouverture
    faux.ecritures = []
    const { modale, tresorerie } = await situationAu('2026-06-30')
    expect(tresorerie).toMatch(/^4\s?000,00\s€$/)
    expect(within(modale).queryAllByText(/rien de comptabilisé/)).toHaveLength(0)
  })

  it('dit qu’avant l’ouverture, aucun solde de départ n’est connu', async () => {
    faux.aNouveaux = ouverture
    faux.ecritures = mouvements
    const { modale, tresorerie } = await situationAu('2025-12-31')
    expect(tresorerie).toMatch(/^700,00\s€$/)
    expect(within(modale).getByText(/précède l'ouverture du dossier \(01\/01\/2026\)/)).toBeTruthy()
  })

  it('dit que la trésorerie part d’une ouverture incomplète quand elle est lue à moitié', async () => {
    faux.aNouveaux = ouverture
    faux.ecritures = mouvements
    faux.muet = { a_nouveaux: 1 }
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva modeComptable="tresorerie" />)
    expect(await screen.findByText(/Les à-nouveaux du dossier n'ont pas pu être lus en entier/)).toBeTruthy()
    // Le bandeau général se tait : ce n'est pas lui qui a manqué, et c'est lui qui suspend le
    // préremplissage du prévisionnel, qui ne lit pas l'ouverture.
    expect(screen.queryAllByText(/Les données du dossier bancaire/)).toHaveLength(0)
  })
})

// UN DOSSIER EXONÉRÉ COMPTE TVA COMPRISE (voir lib/montantRetenu.ts), sur les trois fenêtres qui
// appellent la situation intermédiaire — chacune par son propre appel, donc chacune gardée ici :
// l'état qu'on montre à une banque, la CAF qui fait la capacité de remboursement, et le
// préremplissage du prévisionnel.
describe('FinancementTab — un dossier exonéré compte TVA comprise', () => {
  const recetteAvecTva = (o: Partial<Piece> = {}) =>
    recette({ montant_ht: 10000, montant_tva: 2000, montant_ttc: 12000, ...o })

  it('la situation intermédiaire porte les recettes TTC', async () => {
    faux.pieces = [recetteAvecTva()]
    faux.categories = [CATEGORIE]
    faux.immobilisations = []
    const modale = await ouvrirLaSituation('2026-06-30', false)
    expect(totalDuPoste(modale, 'Recettes')).toMatch(/^12\s?000,00\s€$/)
  })

  it('la CAF des ratios bancaires part des recettes TTC', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 8, 1, 12, 0, 0))   // 1er septembre 2026 : 8 mois écoulés
    faux.pieces = [recetteAvecTva()]
    faux.categories = [CATEGORIE]
    faux.immobilisations = []
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva={false} modeComptable="tresorerie" />)
    const titre = await screen.findByRole('heading', { name: 'Dettes & ratios bancaires', level: 3 })
    await cliquerGenerer(titre)
    // 12 000 € ramenés à douze mois sur 241 jours en 30/360 (8,03 mois) : 17 925,31 € — et non
    // 14 937,76 €, le même calcul sur le hors taxes.
    const ligne = (await screen.findByText(/CAF annuelle estimée/)).textContent ?? ''
    expect(ligne).toMatch(/17\s?925,31\s€/)
  })

  it('le prévisionnel se préremplit des recettes TTC', async () => {
    const annee = anneeEtMoisEcoules().annee - 1
    faux.pieces = [recetteAvecTva({ date_piece: `${annee}-03-10` })]
    faux.categories = [CATEGORIE]
    faux.immobilisations = []
    faux.ecritures = []
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva={false} modeComptable="tresorerie" />)
    const tuile = screen.getByText('Trésorerie actuelle (banque)').parentElement as HTMLElement
    await waitFor(() => expect(tuile.querySelector('strong')?.textContent).not.toBe('—'))
    const titre = screen.getByRole('heading', { name: 'Prévisionnel à 3 ans', level: 3 })
    await act(async () => { within(titre.parentElement as HTMLElement).getByRole('button').click() })
    await act(async () => { screen.getByRole('button', { name: 'Précharger depuis cette année' }).click() })
    expect((screen.getByLabelText('CA de référence (€)') as HTMLInputElement).value).toBe('12000,00')
  })
})

// LIGNE 26.6 : un encaissement de l'Assurance maladie sans bordereau, affecté à une catégorie de
// recettes, entre dans l'état qu'on montre à une banque à la date du mouvement. Ce qui se joue ici
// est le CÂBLAGE : que l'écran lise les mouvements affectés — sa lecture ne prenait que ceux d'une
// pièce — et les passe à la situation intermédiaire.
describe('FinancementTab — les mouvements affectés sans justificatif', () => {
  const ENCAISSEMENT_AFFECTE = {
    id: 'l-cpam', dossier_id: 'd', date: '2026-05-12', libelle: 'VIR CPAM', montant: 4000, statut: 'rapprochee',
    piece_id: null, cotisation_id: null, categorie_id: 'cat-recettes', taux_tva: null, prelevement_personnel: false,
    source_fichier: null, libelle_brut: null, created_at: '2026-05-13T09:00:00Z',
  }

  it('porte au 30 juin un encaissement affecté de mai', async () => {
    faux.pieces = []
    faux.categories = [CATEGORIE]
    faux.immobilisations = []
    faux.paiements = [ENCAISSEMENT_AFFECTE]
    const auJuin = await ouvrirLaSituation('2026-06-30')
    expect(totalDuPoste(auJuin, 'Recettes')).toMatch(/^4\s?000,00\s€$/)
  })

  it('sur un dossier assujetti, porte un encaissement taxé au hors taxe — et entier sur un dossier qui ne l’est plus', async () => {
    faux.pieces = []
    faux.categories = [CATEGORIE]
    faux.immobilisations = []
    faux.paiements = [{ ...ENCAISSEMENT_AFFECTE, montant: 4800, taux_tva: 20 }]
    const assujetti = await ouvrirLaSituation('2026-06-30', true)
    expect(totalDuPoste(assujetti, 'Recettes')).toMatch(/^4\s?000,00\s€$/)
    cleanup()
    const exonere = await ouvrirLaSituation('2026-06-30', false)
    expect(totalDuPoste(exonere, 'Recettes')).toMatch(/^4\s?800,00\s€$/)
  })

  it('ne le porte pas à un état arrêté avant lui', async () => {
    faux.pieces = []
    faux.categories = [CATEGORIE]
    faux.immobilisations = []
    faux.paiements = [ENCAISSEMENT_AFFECTE]
    const auAvril = await ouvrirLaSituation('2026-04-30')
    expect(totalDuPoste(auAvril, 'Recettes')).toBeNull()
  })

  // Les deux autres appels de la même situation, chacun avec son propre câblage : la CAF que les ratios
  // annualisent, et le chiffre d'affaires de référence que le prévisionnel reprend. Un seul oubli
  // suffisait à montrer à une banque un cabinet d'infirmier sans recettes.
  it('compte l’encaissement affecté dans la CAF des ratios bancaires', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 8, 1, 12, 0, 0))   // 1er septembre 2026 : 241 jours en 30/360
    faux.pieces = []
    faux.categories = [CATEGORIE]
    faux.immobilisations = []
    faux.paiements = [{ ...ENCAISSEMENT_AFFECTE, montant: 10000 }]
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva={false} modeComptable="tresorerie" />)
    const titre = await screen.findByRole('heading', { name: 'Dettes & ratios bancaires', level: 3 })
    await cliquerGenerer(titre)
    // 10 000 € ramenés à douze mois : 14 937,76 €, comme la même recette portée par une pièce.
    const ligne = (await screen.findByText(/CAF annuelle estimée/)).textContent ?? ''
    expect(ligne).toMatch(/14\s?937,76\s€/)
  })

  it('préremplit le prévisionnel des encaissements affectés de l’année de référence', async () => {
    const annee = anneeEtMoisEcoules().annee - 1
    faux.pieces = []
    faux.categories = [CATEGORIE]
    faux.immobilisations = []
    faux.ecritures = []
    faux.paiements = [{ ...ENCAISSEMENT_AFFECTE, date: `${annee}-03-10`, montant: 12000 }]
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva={false} modeComptable="tresorerie" />)
    const tuile = screen.getByText('Trésorerie actuelle (banque)').parentElement as HTMLElement
    await waitFor(() => expect(tuile.querySelector('strong')?.textContent).not.toBe('—'))
    const titre = screen.getByRole('heading', { name: 'Prévisionnel à 3 ans', level: 3 })
    await act(async () => { within(titre.parentElement as HTMLElement).getByRole('button').click() })
    await act(async () => { screen.getByRole('button', { name: 'Précharger depuis cette année' }).click() })
    expect((screen.getByLabelText('CA de référence (€)') as HTMLInputElement).value).toBe('12000,00')
  })
})

// UNE ÉCHÉANCE D'EMPRUNT RAPPROCHÉE (lib/echeanceEmprunt.ts), VUE DEPUIS L'EMPRUNT. Ce que le module ne peut
// pas voir : que l'échéancier dise quand chaque échéance a été payée, qu'un emprunt rapproché ne se
// supprime pas sans qu'on sache pourquoi, que sa durée ne descende pas sous une échéance payée — et que
// le déblocage, compté dans le solde, n'entre pas dans la moyenne des encaissements qu'on montre à une
// banque.
describe('FinancementTab — les emprunts et le relevé', () => {
  // Le jour est FIXÉ (24/12/2026) : l'emprunt d'essai court du 05/01/2025 sur 24 mois ; à l'heure de la machine, il était remboursé
  // dès janvier 2027, et le taux d'endettement tombait à 0 %.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-15T11:00:00Z'))
  })
  afterEach(() => { vi.useRealTimers() })
  const EMPRUNT: Emprunt = {
    id: 'emp-1', dossier_id: 'd', nom: 'Prêt matériel', organisme_preteur: 'Banque du Midi',
    capital_initial: 12000, taux_annuel: 3.6, date_debut: '2025-01-05', duree_mois: 24, created_at: '2025-01-05T10:00:00Z', updated_at: '2025-01-05T10:00:00Z',
  }
  function mouvement(o: Partial<LigneBancaire>): LigneBancaire {
    return {
      id: 'l', dossier_id: 'd', compte_bancaire_id: 'cb-essai', date: '2025-03-06', libelle: 'PRLV ECHEANCE PRET', libelle_brut: null, montant: -540,
      statut: 'rapprochee', piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false,
      source_fichier: null, emprunt_id: 'emp-1', emprunt_echeance: 2, emprunt_interets: 34.55, emprunt_assurance: 21.03,
      ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null, created_at: '2025-03-06T09:00:00Z', encaissements_de_factures: false, ...o,
    }
  }
  const ECHEANCE_2 = mouvement({ id: 'l-ech-2' })
  const DEBLOCAGE = mouvement({
    id: 'l-deb', date: '2025-01-07', libelle: 'VIR DEBLOCAGE PRET', montant: 12000,
    emprunt_echeance: null, emprunt_interets: 0, emprunt_assurance: 0,
  })

  function preparer() {
    faux.pieces = []
    faux.categories = []
    faux.immobilisations = []
    faux.ecritures = []
    faux.emprunts = [EMPRUNT]
  }
  async function rendreEtAttendre() {
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva={false} modeComptable="tresorerie" />)
    return screen.findByText('Prêt matériel')
  }
  const ligneDeLEmprunt = async () => (await rendreEtAttendre()).closest('tr') as HTMLElement

  it('l’échéancier dit quand chaque échéance rapprochée a été payée, et le déblocage', async () => {
    preparer()
    faux.paiements = [ECHEANCE_2, DEBLOCAGE]
    const ligne = await ligneDeLEmprunt()
    // Le taux s'écrit à la virgule, dans la liste comme dans l'échéancier : « 3.6 % » s'affichait.
    expect(within(ligne).getByText('3,6 %')).toBeTruthy()
    await act(async () => { within(ligne).getByRole('button', { name: 'Échéancier' }).click() })
    const modale = screen.getByRole('heading', { name: 'Échéancier — Prêt matériel' }).closest('.card') as HTMLElement
    expect(within(modale).getByText(/sur 24 mois à 3,6 %,/)).toBeTruthy()
    const lignes = within(modale).getAllByRole('row')
    // L'en-tête, puis l'échéance 1 (non payée) et la 2 (payée le 6 mars).
    expect(within(lignes[1]).getAllByRole('cell').at(-1)?.textContent).toBe('—')
    expect(within(lignes[2]).getAllByRole('cell').at(-1)?.textContent).toBe('06/03/2025')
    expect(within(modale).getByText(/Fonds reçus le 07\/01\/2025\./)).toBeTruthy()
    expect(within(modale).getByText(/1 échéance rapprochée d’un mouvement du relevé : la 2035 en compte le découpage validé/)).toBeTruthy()
  })

  it('l’échéancier dit qu’aucune échéance n’est rapprochée, et que la 2035 n’en compte rien', async () => {
    preparer()
    const ligne = await ligneDeLEmprunt()
    await act(async () => { within(ligne).getByRole('button', { name: 'Échéancier' }).click() })
    expect(screen.getByText(/Aucune échéance n’est encore rapprochée d’un mouvement du relevé \(Banque\) : leurs intérêts ne comptent pas dans la 2035/)).toBeTruthy()
  })

  // UNE LECTURE PARTIELLE DES MOUVEMENTS RAPPROCHÉS (relecture adverse du 01/01/2027, financement#2) : l'échéancier affirmait
  // « aucune échéance rapprochée » d'une liste qui en taisait, et la fiche laissait réduire la durée sous une échéance payée non lue,
  // que la base ne confronte pas à `duree_mois`.
  it('sur une lecture partielle des mouvements rapprochés, l’échéancier ne dit pas « aucune échéance » et la fiche ne change pas la durée', async () => {
    preparer()
    faux.paiements = [DEBLOCAGE, ECHEANCE_2]
    faux.muet = { lignes_bancaires: 1 }
    const ligne = await ligneDeLEmprunt()
    await act(async () => { within(ligne).getByRole('button', { name: 'Échéancier' }).click() })
    const modale = screen.getByRole('heading', { name: 'Échéancier — Prêt matériel' }).closest('.card') as HTMLElement
    expect(within(modale).queryByText(/Aucune échéance n’est encore rapprochée/)).toBeNull()
    expect(within(modale).getByText(/on ne sait pas quelles échéances sont payées/)).toBeTruthy()
    expect(within(modale).getByText(/Les mouvements rapprochés du relevé n.ont pas pu être lus en entier/)).toBeTruthy()
    await act(async () => { within(modale).getByRole('button', { name: 'Fermer' }).click() })
    await act(async () => { within(ligne).getByRole('button', { name: 'Modifier' }).click() })
    fireEvent.change(screen.getByLabelText('Durée (mois)'), { target: { value: '1' } })
    await act(async () => { screen.getByRole('button', { name: 'Enregistrer' }).click() })
    expect(screen.getByText(/n’ont été lus qu’en partie .* la durée ne change donc pas/)).toBeTruthy()
    expect(faux.misesAJour).toEqual([])
    // La durée inchangée, le reste se modifie.
    fireEvent.change(screen.getByLabelText('Durée (mois)'), { target: { value: '24' } })
    await act(async () => { screen.getByRole('button', { name: 'Enregistrer' }).click() })
    expect(faux.misesAJour).toHaveLength(1)
  })

  it('refuse de supprimer un emprunt rapproché, et le dit AVANT de demander', async () => {
    preparer()
    faux.paiements = [ECHEANCE_2, DEBLOCAGE]
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    const confirmation = vi.spyOn(window, 'confirm').mockImplementation(() => true)
    const ligne = await ligneDeLEmprunt()
    await act(async () => { within(ligne).getByRole('button', { name: 'Supprimer' }).click() })
    expect(alerte).toHaveBeenCalledWith(expect.stringMatching(/« Prêt matériel » a 2 mouvements du relevé rapprochés.*annulez d’abord ces rapprochements dans Banque/))
    expect(confirmation).not.toHaveBeenCalled()
    expect(faux.suppressions).toEqual([])
  })

  it('supprime un emprunt que rien ne rapproche, après confirmation', async () => {
    preparer()
    vi.spyOn(window, 'confirm').mockImplementation(() => true)
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    const ligne = await ligneDeLEmprunt()
    await act(async () => { within(ligne).getByRole('button', { name: 'Supprimer' }).click() })
    expect(faux.suppressions).toEqual([{ table: 'emprunts' }])
    expect(alerte).not.toHaveBeenCalled()
  })

  // Relecture adverse du 12/12/2026 : sans verrou, deux clics partaient tous deux ; la base retirait la ligne au premier, et le
  // second, qui ne la trouvait plus (`AUCUNE_LIGNE_RETIREE`), faisait dire « n’a pas pu être supprimé » d'un emprunt supprimé.
  it('deux clics sur « Supprimer » dans le même instant ne suppriment qu’une fois', async () => {
    preparer()
    vi.spyOn(window, 'confirm').mockImplementation(() => true)
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    const ligne = await ligneDeLEmprunt()
    const bouton = within(ligne).getByRole('button', { name: 'Supprimer' })
    await act(async () => { bouton.click(); bouton.click() })
    expect(faux.suppressions).toEqual([{ table: 'emprunts' }])
    expect(alerte).not.toHaveBeenCalled()
  })

  it('dit le refus de la base, au lieu de recharger en silence', async () => {
    preparer()
    faux.erreurSuppression = { message: 'violates foreign key constraint', code: '23503' }
    vi.spyOn(window, 'confirm').mockImplementation(() => true)
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    const ligne = await ligneDeLEmprunt()
    await act(async () => { within(ligne).getByRole('button', { name: 'Supprimer' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringMatching(/n’a pas été supprimé : des mouvements du relevé y sont rapprochés/)))
  })

  it('refuse une durée plus courte qu’une échéance rapprochée, et dit que le découpage validé ne change pas', async () => {
    preparer()
    faux.paiements = [ECHEANCE_2]
    const ligne = await ligneDeLEmprunt()
    await act(async () => { within(ligne).getByRole('button', { name: 'Modifier' }).click() })
    expect(screen.getByText(/1 mouvement du relevé est rapproché de cet emprunt : son découpage validé ne change pas/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Durée (mois)'), { target: { value: '1' } })
    await act(async () => { screen.getByRole('button', { name: 'Enregistrer' }).click() })
    expect(screen.getByText(/L’échéance n° 2 de cet emprunt est rapprochée d’un mouvement du relevé : la durée ne peut pas descendre en dessous de 2 mois/)).toBeTruthy()
    expect(faux.misesAJour).toEqual([])
    // La borne est incluse : deux mois, l'échéance 2 existe encore.
    fireEvent.change(screen.getByLabelText('Durée (mois)'), { target: { value: '2' } })
    await act(async () => { screen.getByRole('button', { name: 'Enregistrer' }).click() })
    expect(faux.misesAJour).toHaveLength(1)
  })

  // LE SOLDE COMPTE LE DÉBLOCAGE, LA MOYENNE NON : 12 000 € reçus dans la fenêtre y ajouteraient 2 000 €
  // d'« activité » par mois, projetés sur tout le plan et dans le taux d'endettement.
  function ecrituresDuPlan(avecDeblocage: boolean) {
    const mois = (d: number) => ajouterMois(premierJourDuMoisCourant(), -d).slice(0, 7)
    const rythme = [1, 2, 3, 4, 5, 6].map((d) => ({ date: `${mois(d)}-15`, sens: 'debit', montant: 600, ligne_bancaire_id: null }))
    return avecDeblocage
      ? [...rythme, { date: `${mois(2)}-20`, sens: 'debit', montant: 12000, ligne_bancaire_id: 'l-deb' }]
      : rythme
  }
  async function ouvrirLePlan(carte: string) {
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva={false} modeComptable="tresorerie" />)
    const titre = await screen.findByRole('heading', { name: carte, level: 3 })
    await waitFor(() => expect(screen.getByText('Trésorerie actuelle (banque)').parentElement?.querySelector('strong')?.textContent).not.toBe('—'))
    await cliquerGenerer(titre)
    return screen.getByRole('heading', { name: carte, level: 2 }).closest('.card') as HTMLElement
  }

  it('le plan de trésorerie écarte le déblocage de la moyenne, pas du solde', async () => {
    preparer()
    faux.ecritures = ecrituresDuPlan(true)
    faux.paiements = [DEBLOCAGE]
    const modale = await ouvrirLePlan('Plan de trésorerie')
    // Ancré sur « complets : » : « 2 600,00 € » CONTIENT « 600,00 € », et l'assertion laissait passer la
    // moyenne qui compte le déblocage — trouvé par mutation.
    expect(modale.textContent).toMatch(/complets : 600,00\s€ d'encaissements/)
    expect(within(modale).getByText(/Les fonds reçus d’un emprunt n’entrent pas dans cette moyenne/)).toBeTruthy()
    // Le solde, lui, les compte : 6 × 600 + 12 000.
    expect(screen.getByText('Trésorerie actuelle (banque)').parentElement?.textContent).toMatch(/15\s?600,00\s€/)
  })

  it('un encaissement qui n’est pas un déblocage reste dans la moyenne, et rien n’est dit', async () => {
    preparer()
    faux.ecritures = ecrituresDuPlan(true)
    faux.paiements = []
    const modale = await ouvrirLePlan('Plan de trésorerie')
    expect(modale.textContent).toMatch(/complets : 2\s?600,00\s€ d'encaissements/)
    expect(within(modale).queryByText(/fonds reçus d’un emprunt/i)).toBeNull()
    expect(within(modale).queryByText(/compte de bilan/)).toBeNull()
  })

  // UN MOUVEMENT ÉCRIT SUR UN COMPTE DE BILAN (ligne 26.7, lib/compteDeBilan.ts) : rapatriée de l'épargne, la somme
  // flatterait le taux d'endettement. Le solde la compte, la moyenne non — comme un déblocage, et dit à part.
  const RAPATRIEMENT = mouvement({
    id: 'l-deb', date: '2025-01-07', libelle: 'VIR DEPUIS LIVRET A', montant: 12000,
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, compte_bilan: '580000',
  })

  it('le plan de trésorerie écarte un mouvement écrit sur un compte de bilan de la moyenne, pas du solde', async () => {
    preparer()
    faux.ecritures = ecrituresDuPlan(true)
    faux.paiements = [RAPATRIEMENT]
    const modale = await ouvrirLePlan('Plan de trésorerie')
    expect(modale.textContent).toMatch(/complets : 600,00\s€ d'encaissements/)
    expect(within(modale).getByText(/Ni un mouvement écrit sur un compte de bilan — un virement vers l’épargne ou depuis elle/)).toBeTruthy()
    // Pas un déblocage : la phrase des emprunts ne s'y ajoute pas.
    expect(within(modale).queryByText(/fonds reçus d’un emprunt/i)).toBeNull()
    expect(screen.getByText('Trésorerie actuelle (banque)').parentElement?.textContent).toMatch(/15\s?600,00\s€/)
  })

  it('le taux d’endettement ne compte pas un mouvement écrit sur un compte de bilan, et le dit', async () => {
    preparer()
    faux.ecritures = ecrituresDuPlan(true)
    faux.paiements = [RAPATRIEMENT]
    const modale = await ouvrirLePlan('Dettes & ratios bancaires')
    expect(within(modale).getByText(/Ni un mouvement écrit sur un compte de bilan — un virement depuis l’épargne/)).toBeTruthy()
    expect(modale.textContent).toMatch(/86,5\s%/)
  })

  // LE REMBOURSEMENT D'UN CRÉDIT DE TVA (ligne 26.8, lib/liquidationTva.ts) : le Trésor rend une fois ce qu'il a perçu en
  // trop. Le solde le compte, la moyenne non — comme un déblocage, et dit à part. Le prélèvement de la TVA, lui, revient
  // chaque mois ou chaque trimestre : il reste dans le rythme.
  const REMBOURSEMENT_TVA = mouvement({
    id: 'l-deb', date: '2025-01-07', libelle: 'VIR DGFIP REMBOURSEMENT CREDIT TVA', montant: 12000,
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, declaration_tva_id: 'decl-t4',
  })

  it('le plan de trésorerie écarte le remboursement d’un crédit de TVA de la moyenne, pas du solde', async () => {
    preparer()
    faux.ecritures = ecrituresDuPlan(true)
    faux.paiements = [REMBOURSEMENT_TVA]
    const modale = await ouvrirLePlan('Plan de trésorerie')
    expect(modale.textContent).toMatch(/complets : 600,00\s€ d'encaissements/)
    expect(within(modale).getByText(/Ni le remboursement d’un crédit de TVA : il ne se répète pas/)).toBeTruthy()
    // Ni un déblocage, ni un compte de bilan : leurs phrases ne s'y ajoutent pas.
    expect(within(modale).queryByText(/fonds reçus d’un emprunt/i)).toBeNull()
    expect(within(modale).queryByText(/compte de bilan/)).toBeNull()
    expect(screen.getByText('Trésorerie actuelle (banque)').parentElement?.textContent).toMatch(/15\s?600,00\s€/)
  })

  it('le taux d’endettement ne compte pas le remboursement d’un crédit de TVA, et le dit', async () => {
    preparer()
    faux.ecritures = ecrituresDuPlan(true)
    faux.paiements = [REMBOURSEMENT_TVA]
    const modale = await ouvrirLePlan('Dettes & ratios bancaires')
    expect(within(modale).getByText(/Ni le remboursement d’un crédit de TVA : le Trésor rend une fois/)).toBeTruthy()
    expect(modale.textContent).toMatch(/86,5\s%/)
  })

  // LE SOLDE D'OUVERTURE D'UN COMPTE AJOUTÉ ET L'OUVERTURE ÉCLATÉE (relecture adverse du 01/01/2027, financement#1) : écrits au 512
  // sans mouvement ni pièce, ils passaient les quatre filtres, et les 12 000 € déjà sur un compte entré au dossier se projetaient
  // comme 2 000 € d'encaissements par mois. Le solde les compte, la moyenne non.
  function ecrituresDesOuvertures() {
    const mois2 = ajouterMois(premierJourDuMoisCourant(), -2).slice(0, 7)
    const mois4 = ajouterMois(premierJourDuMoisCourant(), -4).slice(0, 7)
    return [
      ...ecrituresDuPlan(false),
      { date: `${mois2}-01`, sens: 'debit', montant: 12000, ligne_bancaire_id: null, piece_id: null, compte_bancaire_ajoute_id: 'cb-2' },
      { date: `${mois4}-01`, sens: 'debit', montant: 5000, ligne_bancaire_id: null, piece_id: null, ouverture_compte_bancaire_id: 'cb-3' },
      { date: `${mois4}-01`, sens: 'credit', montant: 5000, ligne_bancaire_id: null, piece_id: null, ouverture_compte_bancaire_id: 'cb-3' },
    ]
  }

  it('le plan de trésorerie écarte le solde d’ouverture d’un compte ajouté et l’ouverture éclatée de la moyenne, pas du solde', async () => {
    preparer()
    faux.ecritures = ecrituresDesOuvertures()
    faux.paiements = []
    const modale = await ouvrirLePlan('Plan de trésorerie')
    expect(modale.textContent).toMatch(/complets : 600,00\s€ d'encaissements, 0,00\s€ de décaissements/)
    expect(within(modale).getByText(/Ni l’ouverture d’un compte bancaire \(son solde d’ouverture, ou son ouverture éclatée\)/)).toBeTruthy()
    expect(within(modale).queryByText(/fonds reçus d’un emprunt/i)).toBeNull()
    // Le solde, lui, les compte : 6 × 600 + 12 000, la paire de l'éclatement nulle.
    expect(screen.getByText('Trésorerie actuelle (banque)').parentElement?.textContent).toMatch(/15\s?600,00\s€/)
  })

  it('le taux d’endettement ne compte ni le solde d’ouverture d’un compte ajouté ni l’ouverture éclatée, et le dit', async () => {
    preparer()
    faux.ecritures = ecrituresDesOuvertures()
    faux.paiements = []
    const modale = await ouvrirLePlan('Dettes & ratios bancaires')
    expect(within(modale).getByText(/Ni l’ouverture d’un compte bancaire/)).toBeTruthy()
    expect(modale.textContent).toMatch(/86,5\s%/)
  })

  // UNE ÉCRITURE LIBRE PASSÉE AU 512 (R1-libre, 01/01/2027) : l'expert-comptable corrige la banque d'une OD, sans mouvement ni
  // pièce (`ecriture_libre_id` seul) ; comme l'ouverture, elle passait les filtres, et ses 3 000 € se projetaient comme 500 €
  // d'encaissements par mois. Tout ce qui passe réellement par la banque est au relevé : elle ne dit pas le rythme de l'activité.
  function ecrituresAvecUneEcritureLibre() {
    const mois3 = ajouterMois(premierJourDuMoisCourant(), -3).slice(0, 7)
    return [
      ...ecrituresDuPlan(false),
      { date: `${mois3}-10`, sens: 'debit', montant: 3000, ligne_bancaire_id: null, piece_id: null, ecriture_libre_id: 'el-1' },
    ]
  }

  it('le plan de trésorerie écarte de la moyenne une écriture libre passée au 512, pas du solde, et le dit (R1-libre)', async () => {
    preparer()
    faux.ecritures = ecrituresAvecUneEcritureLibre()
    faux.paiements = []
    const modale = await ouvrirLePlan('Plan de trésorerie')
    expect(modale.textContent).toMatch(/complets : 600,00\s€ d'encaissements, 0,00\s€ de décaissements/)
    expect(within(modale).getByText(/Ni une écriture de l’expert-comptable passée au compte de banque/)).toBeTruthy()
    expect(within(modale).queryByText(/Ni l’ouverture d’un compte bancaire/)).toBeNull()
    expect(screen.getByText('Trésorerie actuelle (banque)').parentElement?.textContent).toMatch(/6\s?600,00\s€/)
  })

  it('le taux d’endettement ne compte pas une écriture libre passée au 512, et le dit (R1-libre)', async () => {
    preparer()
    faux.ecritures = ecrituresAvecUneEcritureLibre()
    faux.paiements = []
    const modale = await ouvrirLePlan('Dettes & ratios bancaires')
    expect(within(modale).getByText(/Ni une écriture de l’expert-comptable passée au compte de banque/)).toBeTruthy()
    expect(modale.textContent).toMatch(/86,5\s%/)
  })

  it('le prélèvement de la TVA reste dans le rythme des décaissements, et rien n’est dit', async () => {
    preparer()
    const mois2 = ajouterMois(premierJourDuMoisCourant(), -2).slice(0, 7)
    faux.ecritures = [...ecrituresDuPlan(false), { date: `${mois2}-20`, sens: 'credit', montant: 1200, ligne_bancaire_id: 'l-tva' }]
    faux.paiements = [mouvement({
      id: 'l-tva', date: `${mois2}-20`, libelle: 'PRLV DGFIP TVA', montant: -1200,
      emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, declaration_tva_id: 'decl-t4',
    })]
    const modale = await ouvrirLePlan('Plan de trésorerie')
    expect(modale.textContent).toMatch(/d'encaissements, 200,00\s€ de décaissements/)
    expect(within(modale).queryByText(/remboursement d’un crédit de TVA/)).toBeNull()
  })

  // LA SITUATION INTERMÉDIAIRE COMPTE LES INTÉRÊTS ET L'ASSURANCE d'une échéance rapprochée, à sa date,
  // par les parts du relevé que l'écran lui passe — et jamais son capital. Trouvé par mutation : la
  // situation privée des échéances laissait tout ce fichier vert.
  it('la situation intermédiaire porte les intérêts et l’assurance d’une échéance rapprochée, pas son capital', async () => {
    preparer()
    faux.paiements = [ECHEANCE_2]
    const modale = await ouvrirLaSituation('2025-06-30', false)
    expect(totalDuPoste(modale, 'Frais financiers')).toMatch(/^-34,55\s€$/)
    expect(totalDuPoste(modale, "Primes d'assurance")).toMatch(/^-21,03\s€$/)
    expect(modale.textContent).not.toMatch(/484,42/)
  })

  // LE PAIEMENT D'UN BIEN IMMOBILISÉ, écrit au 512 depuis que l'acquisition s'écrit (ligne 26.6, étape b) :
  // le solde le compte, la moyenne des décaissements non — un investissement ne se répète pas chaque mois.
  function ecrituresAvecAcquisition() {
    const mois = (d: number) => ajouterMois(premierJourDuMoisCourant(), -d).slice(0, 7)
    const rythme = [1, 2, 3, 4, 5, 6].map((d) => ({ date: `${mois(d)}-15`, sens: 'credit', montant: 600, ligne_bancaire_id: null, piece_id: null }))
    return [...rythme, { date: `${mois(3)}-20`, sens: 'credit', montant: 12000, ligne_bancaire_id: 'l-bien', piece_id: 'p1' }]
  }

  it('le plan de trésorerie écarte le paiement d’un bien immobilisé de la moyenne, pas du solde', async () => {
    preparer()
    faux.ecritures = ecrituresAvecAcquisition()
    faux.immobilisations = [immobilisation()]
    const modale = await ouvrirLePlan('Plan de trésorerie')
    expect(modale.textContent).toMatch(/d'encaissements, 600,00\s€ de décaissements/)
    expect(within(modale).getByText(/Le paiement d’un bien immobilisé non plus/)).toBeTruthy()
    // Le solde, lui, le compte : − (6 × 600 + 12 000).
    expect(screen.getByText('Trésorerie actuelle (banque)').parentElement?.textContent).toMatch(/-15\s?600,00\s€/)
  })

  it('un décaissement qui ne paie pas un bien reste dans la moyenne, et rien n’est dit', async () => {
    // Le garde symétrique : la même écriture, sans bien au registre, est un décaissement ordinaire.
    preparer()
    faux.ecritures = ecrituresAvecAcquisition()
    const modale = await ouvrirLePlan('Plan de trésorerie')
    expect(modale.textContent).toMatch(/d'encaissements, 2\s?600,00\s€ de décaissements/)
    expect(within(modale).queryByText(/bien immobilisé non plus/)).toBeNull()
  })

  it('le taux d’endettement ne compte pas le déblocage non plus, et le dit', async () => {
    preparer()
    faux.ecritures = ecrituresDuPlan(true)
    faux.paiements = [DEBLOCAGE]
    const modale = await ouvrirLePlan('Dettes & ratios bancaires')
    expect(within(modale).getByText(/Les fonds reçus d’un emprunt n’y comptent pas/)).toBeTruthy()
    // 518,97 € de mensualité sur 600 € d'encaissements, et non sur 2 600 € — écrit à la française.
    expect(modale.textContent).toMatch(/86,5\s%/)
  })
})

// UN MOUVEMENT VENTILÉ SUR PLUSIEURS COMPTES (lib/ventilationBanque.ts) entre dans l'état qu'on montre à
// une banque par ses parts, à la date du mouvement : la recette brute d'une remise en recettes, sa
// commission en frais, et la part personnelle nulle part. Ce qui se joue ici est le CÂBLAGE : les parts
// vivent dans leur propre table, l'écran les lit une fois et les passe aux trois fenêtres qui les
// comptent — la situation intermédiaire, les ratios et le prévisionnel.
describe('FinancementTab — les mouvements ventilés sur plusieurs comptes', () => {
  const FRAIS: Categorie = {
    id: 'cat-frais', dossier_id: null, code: 'frais_bancaires', libelle: 'Frais bancaires', ordre: 70,
    compte_comptable: '627000', poste_2035: 'Frais financiers',
  }
  function mouvement(o: Partial<LigneBancaire> = {}) {
    return {
      id: 'l-v', dossier_id: 'd', date: '2026-05-12', libelle: 'REMISE CB', montant: 4950, statut: 'rapprochee',
      piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false, ventilee: true, id_externe: null,
      source_fichier: null, libelle_brut: null, created_at: '2026-05-13T09:00:00Z', ...o,
    }
  }
  function part(id: string, categorieId: string | null, montant: number) {
    return {
      id, dossier_id: 'd', ligne_bancaire_id: 'l-v', categorie_id: categorieId,
      part_personnelle: categorieId === null, montant, created_at: '2026-05-13T09:00:00Z',
    }
  }
  function poser() {
    faux.pieces = []
    faux.categories = [CATEGORIE, FRAIS]
    faux.immobilisations = []
    faux.ecritures = []
  }

  it('porte au 30 juin la recette brute d’une remise et sa commission, chacune dans son poste', async () => {
    poser()
    faux.paiements = [mouvement()]
    faux.ventilations = [part('v1', 'cat-recettes', 5000), part('v2', 'cat-frais', -50)]
    const auJuin = await ouvrirLaSituation('2026-06-30')
    expect(totalDuPoste(auJuin, 'Recettes')).toMatch(/^5\s?000,00\s€$/)
    expect(totalDuPoste(auJuin, 'Frais financiers')).toMatch(/^-50,00\s€$/)
  })

  it('ne porte jamais la part personnelle', async () => {
    poser()
    faux.paiements = [mouvement({ libelle: 'PRLV OPERATEUR', montant: -120 })]
    faux.ventilations = [part('v1', 'cat-frais', -84), part('v2', null, -36)]
    const auJuin = await ouvrirLaSituation('2026-06-30')
    expect(totalDuPoste(auJuin, 'Frais financiers')).toMatch(/^-84,00\s€$/)
  })

  it('compte la part de recettes dans la CAF des ratios, pas l’apport personnel qui l’accompagne', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 8, 1, 12, 0, 0))   // 1er septembre 2026 : 241 jours en 30/360
    poser()
    // 10 500 € reçus : 10 000 € d'honoraires et 500 € d'apport de l'exploitant sur le même virement.
    faux.paiements = [mouvement({ montant: 10500 })]
    faux.ventilations = [part('v1', 'cat-recettes', 10000), part('v2', null, 500)]
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva={false} modeComptable="tresorerie" />)
    const titre = await screen.findByRole('heading', { name: 'Dettes & ratios bancaires', level: 3 })
    await cliquerGenerer(titre)
    // 10 000 € ramenés à douze mois : 14 937,76 €. Comptée, la part personnelle en ferait 15 684,65.
    const ligne = (await screen.findByText(/CAF annuelle estimée/)).textContent ?? ''
    expect(ligne).toMatch(/14\s?937,76\s€/)
  })

  it('préremplit le prévisionnel de la part de recettes de l’année de référence', async () => {
    const annee = anneeEtMoisEcoules().annee - 1
    poser()
    faux.paiements = [mouvement({ date: `${annee}-03-10`, montant: 11940 })]
    faux.ventilations = [part('v1', 'cat-recettes', 12000), part('v2', 'cat-frais', -60)]
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva={false} modeComptable="tresorerie" />)
    const tuile = screen.getByText('Trésorerie actuelle (banque)').parentElement as HTMLElement
    await waitFor(() => expect(tuile.querySelector('strong')?.textContent).not.toBe('—'))
    const titre = screen.getByRole('heading', { name: 'Prévisionnel à 3 ans', level: 3 })
    await act(async () => { within(titre.parentElement as HTMLElement).getByRole('button').click() })
    await act(async () => { screen.getByRole('button', { name: 'Précharger depuis cette année' }).click() })
    expect((screen.getByLabelText('CA de référence (€)') as HTMLInputElement).value).toBe('12000,00')
  })

  it('dit la lecture partielle quand les parts sont lues en partie', async () => {
    poser()
    faux.paiements = [mouvement()]
    faux.ventilations = [part('v1', 'cat-recettes', 5000), part('v2', 'cat-frais', -50)]
    faux.muet = { ventilations_bancaires: 1 }
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva modeComptable="tresorerie" />)
    expect(await screen.findByText(/Les données du dossier bancaire/)).toBeTruthy()
  })
})

// UNE ÉCHÉANCE QUE LE RELEVÉ PAIE N'EST PLUS UNE DETTE (lib/cotisationRapprochee.ts). Avant, seul un
// versement saisi la retirait des « cotisations sociales dues » et des échéances à venir : une cotisation
// prélevée restait due sur l'état qu'on montre à une banque. Et la situation intermédiaire la compte à la
// date et au montant du prélèvement, comme la 2035. Ce qui se joue ici est le CÂBLAGE : l'écran calcule
// deux listes — les échéances datées, celles qui restent à payer — et les passe à trois fenêtres, ce
// qu'aucun test de `src/lib` ne voit.
describe('FinancementTab — une échéance de cotisation payée par le relevé', () => {
  function echeance(o: Partial<CotisationDeclaree> = {}): CotisationDeclaree {
    return {
      id: 'c-due', dossier_id: 'd', echeance: '2026-11-05', montant_appele: 300, montant_verse: null,
      montant_csg_crds: null, previsionnel: false, created_at: '2026-01-02T09:00:00Z', paiement_personnel_le: null, ...o,
    }
  }
  function prelevement(o: Partial<LigneBancaire> = {}): LigneBancaire {
    return {
      id: 'l-passee', dossier_id: 'd', compte_bancaire_id: 'cb-essai', date: '2026-08-20', libelle: 'PRLV URSSAF', montant: -500, statut: 'rapprochee',
      piece_id: null, cotisation_id: 'c-passee', categorie_id: null, taux_tva: null, emprunt_id: null,
      emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false,
      reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, prelevement_personnel: false, source_fichier: null, libelle_brut: null,
      id_externe: null, created_at: '2026-08-21T09:00:00Z', encaissements_de_factures: false, ...o,
    }
  }
  // Une échéance passée, prélevée à sa date ; une à venir, payée d'avance ; une à venir que rien ne paie.
  const ECHEANCES = [
    echeance({ id: 'c-passee', echeance: '2026-08-20', montant_appele: 500 }),
    echeance({ id: 'c-avance', echeance: '2026-10-05', montant_appele: 400 }),
    echeance(),
  ]
  const PRELEVEMENTS = [
    prelevement(),
    prelevement({ id: 'l-avance', date: '2026-08-28', montant: -400, cotisation_id: 'c-avance' }),
  ]
  function poser(paiements: LigneBancaire[]) {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 8, 1, 12, 0, 0))   // 1er septembre 2026, midi (heure locale)
    faux.pieces = []
    faux.categories = []
    faux.immobilisations = []
    faux.ecritures = []
    faux.cotisations = ECHEANCES
    faux.paiements = paiements
  }
  async function ouvrirLaCarte(carte: string) {
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva={false} modeComptable="tresorerie" />)
    const titre = await screen.findByRole('heading', { name: carte, level: 3 })
    await waitFor(() => expect(screen.getByText('Trésorerie actuelle (banque)').parentElement?.querySelector('strong')?.textContent).not.toBe('—'))
    await cliquerGenerer(titre)
    return screen.getByRole('heading', { name: carte, level: 2 }).closest('.card') as HTMLElement
  }
  function cotisationsDues(modale: HTMLElement): string {
    return (within(modale).getByText('Cotisations sociales dues').parentElement?.querySelector('strong')?.textContent ?? '')
      .replace(/\s/g, ' ')
  }
  // Les montants des lignes « Cotisation sociale » d'une liste d'échéances, dans l'ordre des dates.
  function echeancesDeCotisation(modale: HTMLElement): string[] {
    return within(modale).queryAllByRole('row')
      .filter((r) => r.textContent?.includes('Cotisation sociale'))
      .map((r) => (r.lastElementChild?.textContent ?? '').replace(/\s/g, ' '))
  }

  it('ne compte plus dans les cotisations dues ni dans les échéances à venir ce que le relevé paie', async () => {
    poser(PRELEVEMENTS)
    const modale = await ouvrirLaCarte('Dettes & ratios bancaires')
    expect(cotisationsDues(modale)).toBe('300,00 €')
    expect(echeancesDeCotisation(modale)).toEqual(['300,00 €'])
  })

  it('compte en revanche ce que rien ne paie', async () => {
    // GARDE SYMÉTRIQUE : sans lui, « une échéance payée n'est plus due » serait satisfait par un écran qui
    // ne compte plus aucune cotisation.
    poser([])
    const modale = await ouvrirLaCarte('Dettes & ratios bancaires')
    expect(cotisationsDues(modale)).toBe('1 200,00 €')
    expect(echeancesDeCotisation(modale)).toEqual(['400,00 €', '300,00 €'])
  })

  it('ne compte pas non plus l’échéance payée depuis le compte personnel', async () => {
    // Payée de la poche de l'exploitant le 25 août, sans aucun mouvement (lib/cotisationPersonnelle.ts) : l'organisme est
    // payé, elle n'est plus une dette — et l'argent n'est jamais sorti du compte professionnel. C'est le CÂBLAGE de
    // l'écran (`c.ligne || c.paiementPersonnel`) qui le tient : sans le paiement personnel, elle resterait due.
    poser([])
    faux.cotisations = [echeance({ id: 'c-perso', echeance: '2026-10-05', montant_appele: 400, paiement_personnel_le: '2026-08-25' }), echeance()]
    const modale = await ouvrirLaCarte('Dettes & ratios bancaires')
    expect(cotisationsDues(modale)).toBe('300,00 €')
    expect(echeancesDeCotisation(modale)).toEqual(['300,00 €'])
  })

  it('un encaissement rapproché d’un appel ne le paie pas', async () => {
    // Le rapprochement qui ne s'écrit pas : un encaissement ne paie pas un appel de cotisation, donc
    // l'échéance reste due — sans quoi un rapprochement fait à l'envers effacerait une dette.
    poser([prelevement({ montant: 500 })])
    const modale = await ouvrirLaCarte('Dettes & ratios bancaires')
    expect(cotisationsDues(modale)).toBe('1 200,00 €')
  })

  it('le plan de trésorerie ne liste plus l’échéance payée d’avance', async () => {
    poser(PRELEVEMENTS)
    const modale = await ouvrirLaCarte('Plan de trésorerie')
    expect(echeancesDeCotisation(modale)).toEqual(['300,00 €'])
    cleanup()
    poser([])
    const sansPaiement = await ouvrirLaCarte('Plan de trésorerie')
    expect(echeancesDeCotisation(sansPaiement)).toEqual(['400,00 €', '300,00 €'])
  })

  it('la situation intermédiaire la compte à la date et au montant du prélèvement', async () => {
    // Appelée 500 € pour le 20 juin, prélevée 480 € le 3 juillet : rien au 30 juin, 480 € au 31 juillet.
    poser([prelevement({ id: 'l-juillet', date: '2026-07-03', montant: -480, cotisation_id: 'c-juin' })])
    faux.cotisations = [echeance({ id: 'c-juin', echeance: '2026-06-20', montant_appele: 500 })]
    const auJuin = await ouvrirLaSituation('2026-06-30', false)
    expect(totalDuPoste(auJuin, 'Cotisations sociales personnelles')).toBeNull()
    cleanup()
    const auJuillet = await ouvrirLaSituation('2026-07-31', false)
    expect(totalDuPoste(auJuillet, 'Cotisations sociales personnelles')).toMatch(/^-480,00\s€$/)
  })

  it('la situation intermédiaire la compte à son échéance quand rien ne la paie', async () => {
    poser([])
    faux.cotisations = [echeance({ id: 'c-juin', echeance: '2026-06-20', montant_appele: 500 })]
    const auJuin = await ouvrirLaSituation('2026-06-30', false)
    expect(totalDuPoste(auJuin, 'Cotisations sociales personnelles')).toMatch(/^-500,00\s€$/)
  })

  // Les deux autres calculs de l'écran qui comptent les cotisations, chacun par son propre câblage : la CAF
  // que les ratios annualisent, et les charges de référence que le prévisionnel reprend.
  it('la CAF des ratios compte l’échéance payée d’avance, au montant du prélèvement', async () => {
    // 10 000 € encaissés ; l'échéance du 5 octobre prélevée le 28 août : 9 600 € au 1er septembre, ramenés à
    // douze mois sur 241 jours (30/360) — 14 340,25 €. Comptée à son échéance, elle ne serait pas encore là.
    poser([
      prelevement({ id: 'l-cpam', date: '2026-05-12', libelle: 'VIR CPAM', montant: 10000, cotisation_id: null, categorie_id: 'cat-recettes' }),
      prelevement({ id: 'l-avance', date: '2026-08-28', montant: -400, cotisation_id: 'c-avance' }),
    ])
    faux.categories = [CATEGORIE]
    faux.cotisations = [echeance({ id: 'c-avance', echeance: '2026-10-05', montant_appele: 400 })]
    const modale = await ouvrirLaCarte('Dettes & ratios bancaires')
    const ligne = (within(modale).getByText(/CAF annuelle estimée/).textContent ?? '').replace(/\s/g, ' ')
    expect(ligne).toContain('14 340,25 €')
  })

  it('le prévisionnel se précharge des cotisations prélevées dans l’année de référence', async () => {
    // Année de référence 2025 : juin prélevé 198 € au lieu de 200 ; décembre prélevé en janvier 2026, donc hors
    // de l'année. Les charges de référence sont les 198 € que la 2035 de 2025 porte.
    poser([
      prelevement({ id: 'l-juin', date: '2025-06-09', montant: -198, cotisation_id: 'c-juin' }),
      prelevement({ id: 'l-dec', date: '2026-01-06', montant: -300, cotisation_id: 'c-dec' }),
    ])
    faux.cotisations = [
      echeance({ id: 'c-juin', echeance: '2025-06-05', montant_appele: 200 }),
      echeance({ id: 'c-dec', echeance: '2025-12-05', montant_appele: 300 }),
    ]
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva={false} modeComptable="tresorerie" />)
    await waitFor(() => expect(screen.getByText('Trésorerie actuelle (banque)').parentElement?.querySelector('strong')?.textContent).not.toBe('—'))
    const titre = screen.getByRole('heading', { name: 'Prévisionnel à 3 ans', level: 3 })
    await act(async () => { within(titre.parentElement as HTMLElement).getByRole('button').click() })
    await act(async () => { screen.getByRole('button', { name: 'Précharger depuis cette année' }).click() })
    expect((screen.getByLabelText('Charges de référence (€)') as HTMLInputElement).value).toBe('198,00')
  })
})

// LES TUILES ET LES « GÉNÉRER » ATTENDENT LA LECTURE. Avant elle, « Mensualités en cours » et « Capital restant dû »
// disaient « 0,00 € » d'un dossier qui rembourse peut-être un prêt — la trésorerie, elle, disait déjà « — » —, et les
// quatre « Générer » s'ouvraient sur des listes vides : une situation, un plan et des ratios faits de zéros, et un
// prévisionnel ouvert comme s'il n'en existait aucun, dont l'enregistrement remplace tous les champs de celui qui existe.
describe('FinancementTab — rien ne se chiffre avant la lecture', () => {
  const PRET: Emprunt = {
    id: 'emp-1', dossier_id: 'd', nom: 'Prêt matériel', organisme_preteur: 'Banque du Midi',
    capital_initial: 12000, taux_annuel: 3.6, date_debut: '2026-01-05', duree_mois: 60, created_at: '2026-01-05T10:00:00Z', updated_at: '2026-01-05T10:00:00Z',
  }
  const tuile = (libelle: string) => screen.getByText(libelle).parentElement?.querySelector('strong')?.textContent ?? ''
  const generer = () => screen.getAllByRole('button', { name: 'Générer' }) as HTMLButtonElement[]

  it('dit « — » et grise les quatre « Générer » tant que la lecture n’est pas revenue', async () => {
    // Le prêt est en cours ce jour-là : sans date figée, le test changerait d'avis à son terme.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-09T10:00:00Z'))
    faux.pieces = []
    faux.categories = []
    faux.immobilisations = []
    faux.ecritures = []
    faux.emprunts = [PRET]
    let liberer = () => {}
    faux.porte = new Promise<void>((resolve) => { liberer = resolve })
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva={false} modeComptable="tresorerie" />)
    await act(async () => { await new Promise<void>((resolve) => setTimeout(resolve, 0)) })

    expect(tuile('Mensualités en cours (total)')).toBe('—')
    expect(tuile('Capital restant dû (total)')).toBe('—')
    expect(generer()).toHaveLength(4)
    expect(generer().every((b) => b.disabled)).toBe(true)

    faux.porte = null
    await act(async () => { liberer() })
    await waitFor(() => expect(tuile('Capital restant dû (total)')).toMatch(/€$/))
    expect(tuile('Mensualités en cours (total)')).toMatch(/€$/)
    expect(tuile('Mensualités en cours (total)')).not.toMatch(/^0,00/)
    expect(generer().every((b) => !b.disabled)).toBe(true)
  })
})

// « NOUVEL EMPRUNT » NE SE PROTÉGEAIT QUE PAR UN ÉTAT (09/10/2026). `disabled={saving}` ne prend effet qu'au rendu suivant :
// deux soumissions du même rendu (deux « Entrée », un double clic) créaient deux emprunts, que la base ne dédoublonne pas —
// deux échéanciers, deux capitaux restant dus dans le dossier qu'on présente à la banque, et une échéance du relevé qui ne
// peut se rapprocher que de l'un des deux. Le cas à TROIS envois est le seul à distinguer un verrou posé dans le `try`.
describe('FinancementTab — le verrou de création d’un emprunt', () => {
  function retenirLaCreation(): () => Promise<void> {
    let ouvrir = () => {}
    faux.porteCreation = new Promise<void>((resolve) => { ouvrir = resolve })
    return async () => {
      faux.porteCreation = null
      await act(async () => { ouvrir() })
    }
  }

  // Les champs requis sont remplis : jsdom bloque la soumission d'un formulaire dont un champ requis est vide.
  async function ouvrirUnNouvelEmprunt() {
    faux.pieces = []
    faux.categories = []
    faux.immobilisations = []
    faux.ecritures = []
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva={false} modeComptable="tresorerie" />)
    await act(async () => { (await screen.findByRole('button', { name: '+ Nouvel emprunt' })).click() })
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Prêt véhicule' } })
      fireEvent.change(screen.getByLabelText('Capital initial (€)'), { target: { value: '15000' } })
      fireEvent.change(screen.getByLabelText('Taux annuel (%)'), { target: { value: '4.2' } })
      fireEvent.change(screen.getByLabelText('Durée (mois)'), { target: { value: '48' } })
    })
    const bouton = screen.getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement
    return { bouton, formulaire: bouton.closest('form')! }
  }

  it('ne crée qu’un emprunt quand le formulaire est soumis deux fois dans le même rendu', async () => {
    const { bouton } = await ouvrirUnNouvelEmprunt()
    const liberer = retenirLaCreation()

    // LES DEUX CLICS DANS LE MÊME `act` : séparés, le second tomberait sur un bouton déjà grisé et le test resterait vert
    // avec le défaut réinstallé.
    await act(async () => { bouton.click(); bouton.click() })

    expect(faux.creations).toHaveLength(1)
    expect(faux.creations[0]).toMatchObject({ table: 'emprunts', ligne: { nom: 'Prêt véhicule', capital_initial: 15000, duree_mois: 48 } })
    expect(bouton.disabled).toBe(true)
    expect(bouton.textContent).toBe('Enregistrement…')
    await liberer()
    expect(screen.queryByRole('heading', { name: 'Nouvel emprunt' })).toBeNull()
  })

  it('trois soumissions du formulaire — « Entrée » dans un champ — n’en créent qu’un', async () => {
    const { formulaire } = await ouvrirUnNouvelEmprunt()
    const liberer = retenirLaCreation()

    await act(async () => { for (let i = 0; i < 3; i++) fireEvent.submit(formulaire) })

    expect(faux.creations).toHaveLength(1)
    await liberer()
  })

  it('relâche le verrou sur un refus de la base, pour laisser réessayer', async () => {
    faux.erreurCreation = { message: 'permission denied' }
    const { bouton } = await ouvrirUnNouvelEmprunt()
    const liberer = retenirLaCreation()

    await act(async () => { bouton.click() })
    await liberer()

    expect(screen.getByText(/permission denied/)).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Nouvel emprunt' })).toBeTruthy()
    await act(async () => { screen.getByRole('button', { name: 'Enregistrer' }).click() })
    expect(faux.creations).toHaveLength(2)
  })

  // LES FENÊTRES DE FINANCEMENT EN DIALOGUES (02/12/2026, lib/focusApresGeste.ts) : la fenêtre s'ouvrait sans rôle, le focus resté
  // sur « + Nouvel emprunt » derrière le voile, et « Annuler » le rendait au document.
  it('la fenêtre est un dialogue : son titre prend le focus, « Annuler » le rend au bouton', async () => {
    faux.pieces = []
    faux.categories = []
    faux.immobilisations = []
    faux.ecritures = []
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva={false} modeComptable="tresorerie" />)
    const ouvrir = await screen.findByRole('button', { name: '+ Nouvel emprunt' })
    ouvrir.focus()
    await act(async () => { ouvrir.click() })
    const fenetre = screen.getByRole('dialog', { name: 'Nouvel emprunt' })
    expect(fenetre.getAttribute('aria-modal')).toBe('true')
    expect(document.activeElement).toBe(within(fenetre).getByRole('heading', { name: 'Nouvel emprunt' }))
    await act(async () => { within(fenetre).getByRole('button', { name: 'Annuler' }).click() })
    expect(screen.queryByRole('dialog', { name: 'Nouvel emprunt' })).toBeNull()
    expect(document.activeElement).toBe(ouvrir)
  })
})

const OPERATION_AOUT_2026 = { id: 'o', dossier_id: 'd', genre: 'recette' as const, date: '2026-08-14', montant: 600, categorie_id: 'cat-hono', taux_tva: null, encaissements_du_jour: [], piece_id: null, origine: 'cabinet' as const, remplace_id: null, cree_le: '2026-08-14T18:00:00Z', cree_par: 'u', retire_le: null, retire_par: null }


// LA CAISSE DANS FINANCEMENT (ligne 26.6, étape C3a), le drapeau levé : ses recettes en espèces entrent dans le rythme des
// encaissements du plan de trésorerie ; lue en partie, ni situation, ni plan, ni ratios — leurs « Générer » restent grisés,
// et l'écran le dit — ; le prévisionnel se saisit à la main.
describe('FinancementTab — les recettes de caisse', () => {
  const generer = () => screen.getAllByRole('button', { name: 'Générer' }) as HTMLButtonElement[]
  function poserVide() {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-09T10:00:00Z'))
    faux.pieces = []
    faux.categories = [{
      id: 'cat-hono', dossier_id: null, code: 'honoraires', libelle: 'Honoraires', ordre: 2, compte_comptable: '706000',
      poste_2035: 'Recettes encaissées y compris les remboursements de frais',
    }]
    faux.immobilisations = []
    faux.ecritures = []
    faux.emprunts = []
  }

  it('compte les espèces reçues dans le rythme des encaissements, et le dit', async () => {
    poserVide()
    caisseDuTest.lecture = (dossierId) => ({ dossierId, enBase: true, lignes: [OPERATION_AOUT_2026], complete: true, motif: null })
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva={false} modeComptable="tresorerie" />)
    await waitFor(() => expect(generer().every((b) => !b.disabled)).toBe(true))
    fireEvent.click(generer()[1])
    // 600 € reçus en août, sur six mois : 100 € par mois.
    expect(screen.getByText(/100,00\s€ d'encaissements/)).toBeTruthy()
    expect(screen.getByText(/Les recettes en espèces de la caisse y entrent/)).toBeTruthy()
  })

  it('une caisse lue en partie : la situation, le plan et les ratios ne se génèrent pas, et l’écran le dit', async () => {
    poserVide()
    caisseDuTest.lecture = (dossierId) => ({ dossierId, enBase: true, lignes: [], complete: false, motif: 'lecture interrompue' })
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva={false} modeComptable="tresorerie" />)
    await screen.findByText(/La caisse du dossier n.a pas pu être lue en entier \(lecture interrompue\)/)
    expect(generer().map((b) => b.disabled)).toEqual([true, true, true, false])
  })
})

// La situation dit une recette de caisse qu'aucune ligne ne porte (étape C3a), et ne la compte pas.
describe('FinancementTab — une recette de caisse sans poste', () => {
  it('la situation la dit, et ne la compte pas', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-09T10:00:00Z'))
    faux.pieces = []
    faux.categories = [{ id: 'cat-hono', dossier_id: null, code: 'honoraires', libelle: 'Honoraires', ordre: 2, compte_comptable: '706000', poste_2035: null }]
    faux.immobilisations = []
    faux.ecritures = []
    faux.emprunts = []
    caisseDuTest.lecture = (dossierId) => ({ dossierId, enBase: true, lignes: [OPERATION_AOUT_2026], complete: true, motif: null })
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva={false} modeComptable="tresorerie" />)
    const generer = () => screen.getAllByRole('button', { name: 'Générer' }) as HTMLButtonElement[]
    await waitFor(() => expect(generer()[0].disabled).toBe(false))
    fireEvent.click(generer()[0])
    expect(screen.getByText(/Recettes de caisse que la situation ne compte pas.*\(1\) : Recettes en espèces du 14\/08\/2026 — Honoraires\./)).toBeTruthy()
  })
})

// RETVERS-Q1 (A), 30/11/2026 : le prévisionnel, le drapeau levé, s'enregistre par lib/versionDesReperes.ts — la ligne LUE
// retenue par sa version, une insertion sans ligne lue — et plus par l'upsert d'hier, qui remplaçait la ligne sans la regarder
// et y écrivait l'heure du navigateur. Le drapeau baissé, l'upsert d'hier part, à l'identique. Changé depuis, la fenêtre se
// ferme, l'onglet relit le prévisionnel et le dit : rouverte, elle part de ce que la base porte.
describe('FinancementTab — RETVERS-Q1 : le prévisionnel retient la ligne lue', () => {
  const LU = {
    dossier_id: 'd', annee_reference: 2025, ca_reference: 60000, charges_reference: 25000, taux_croissance_ca: 3,
    taux_croissance_charges: 2, note_hypotheses: 'Ouverture d’un second cabinet', updated_by: null, updated_at: '2026-11-30T09:00:00Z',
  }
  beforeEach(() => {
    faux.previsionnel = LU
    faux.upserts = []
    faux.lues = []
    prevDuTest.leve = true
  })
  afterEach(() => { faux.previsionnel = null })

  async function ouvrir() {
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva modeComptable="tresorerie" />)
    const tuile = screen.getByText('Trésorerie actuelle (banque)').parentElement as HTMLElement
    await waitFor(() => expect(tuile.querySelector('strong')?.textContent).not.toBe('—'))
    const titre = screen.getByRole('heading', { name: 'Prévisionnel à 3 ans', level: 3 })
    const bouton = within(titre.parentElement as HTMLElement).getByRole('button', { name: 'Modifier' }) as HTMLButtonElement
    await waitFor(() => expect(bouton.disabled).toBe(false))
    await act(async () => { bouton.click() })
    return screen.getByRole('button', { name: 'Enregistrer les hypothèses' })
  }
  const lecturesDuPrevisionnel = () => faux.lues.filter((t) => t === 'previsionnels_bancaires').length

  it('le module reçoit les valeurs du formulaire et la ligne lue ; la fenêtre se ferme, aucun upsert ne part', async () => {
    const enregistrer = await ouvrir()
    await act(async () => { fireEvent.change(screen.getByLabelText('Croissance CA (%/an)'), { target: { value: '4' } }) })
    await act(async () => { enregistrer.click() })

    expect(prevDuTest.appels).toHaveLength(1)
    const [dossier, valeurs, lu] = prevDuTest.appels[0]
    expect(dossier).toBe('d')
    expect(valeurs).toEqual({
      annee_reference: 2025, ca_reference: 60000, charges_reference: 25000, taux_croissance_ca: 4, taux_croissance_charges: 2,
      note_hypotheses: 'Ouverture d’un second cabinet',
    })
    expect(lu).toMatchObject({ updated_at: '2026-11-30T09:00:00Z' })
    expect(faux.upserts).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Enregistrer les hypothèses' })).toBeNull()
  })

  it('changé depuis : la fenêtre se ferme, l’onglet relit le prévisionnel et le dit ; rouverte, l’avis s’efface', async () => {
    prevDuTest.refus = { message: 'Le prévisionnel a changé depuis sa lecture.', changee: true }
    const enregistrer = await ouvrir()
    const lectures = lecturesDuPrevisionnel()
    await act(async () => { enregistrer.click() })

    expect(await screen.findByText('Le prévisionnel a changé depuis sa lecture.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Enregistrer les hypothèses' })).toBeNull()
    await waitFor(() => expect(lecturesDuPrevisionnel()).toBeGreaterThan(lectures))
    const titre = screen.getByRole('heading', { name: 'Prévisionnel à 3 ans', level: 3 })
    const modifier = within(titre.parentElement as HTMLElement).getByRole('button', { name: 'Modifier' }) as HTMLButtonElement
    await waitFor(() => expect(modifier.disabled).toBe(false))
    await act(async () => { modifier.click() })
    expect(screen.queryByText('Le prévisionnel a changé depuis sa lecture.')).toBeNull()
  })

  it('refusé autrement : la fenêtre reste ouverte et dit la raison', async () => {
    prevDuTest.refus = { message: 'JWT expired', changee: false }
    const enregistrer = await ouvrir()
    await act(async () => { enregistrer.click() })
    expect(await screen.findByText('JWT expired')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Enregistrer les hypothèses' })).toBeTruthy()
  })

  it('deux envois du même rendu : un seul enregistrement, le drapeau levé comme baissé', async () => {
    let liberer: () => void = () => {}
    prevDuTest.porte = new Promise((r) => { liberer = r })
    let enregistrer = await ouvrir()
    await act(async () => { enregistrer.click(); enregistrer.click() })
    expect(prevDuTest.appels).toHaveLength(1)
    await act(async () => { liberer() })
    cleanup()

    prevDuTest.leve = false
    prevDuTest.appels = []
    enregistrer = await ouvrir()
    await act(async () => { enregistrer.click(); enregistrer.click() })
    expect(faux.upserts).toHaveLength(1)
    expect(prevDuTest.appels).toHaveLength(0)
  })

  it('le drapeau baissé : l’upsert d’hier part, l’instant du navigateur compris, et le module n’est pas appelé', async () => {
    prevDuTest.leve = false
    const enregistrer = await ouvrir()
    await act(async () => { enregistrer.click() })
    expect(faux.upserts).toHaveLength(1)
    expect(faux.upserts[0]).toMatchObject({
      table: 'previsionnels_bancaires',
      valeur: {
        dossier_id: 'd', annee_reference: 2025, ca_reference: 60000, charges_reference: 25000, taux_croissance_ca: 3,
        taux_croissance_charges: 2, note_hypotheses: 'Ouverture d’un second cabinet', updated_at: expect.any(String),
      },
      options: { onConflict: 'dossier_id' },
    })
    expect(prevDuTest.appels).toHaveLength(0)
  })
  // FEN1-Q1 (A), sur la recommandation, en autonomie : la fenêtre se pré-remplit du prévisionnel lu ; Échap ne demande
  // confirmation que si une valeur a changé depuis.
  it('Échap sans rien taper ferme sans question ; une valeur changée la pose (FEN1-Q1)', async () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await ouvrir()
    expect((screen.getByLabelText('CA de référence (€)') as HTMLInputElement).value).toBe('60000')
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    expect(confirmer).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog', { name: 'Prévisionnel à 3 ans' })).toBeNull()
    const titre = screen.getByRole('heading', { name: 'Prévisionnel à 3 ans', level: 3 })
    await act(async () => { within(titre.parentElement as HTMLElement).getByRole('button', { name: 'Modifier' }).click() })
    fireEvent.change(screen.getByLabelText('CA de référence (€)'), { target: { value: '61000' } })
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(String(confirmer.mock.calls[0][0])).toContain('le prévisionnel en cours de saisie')
    expect(screen.getByRole('dialog', { name: 'Prévisionnel à 3 ans' })).toBeTruthy()
    confirmer.mockRestore()
  })
})

// FRA-066 (lib/interetsDUnLocalEnConstruction.ts) : sous le titre « Emprunts », en trésorerie seulement.
describe('FinancementTab — les intérêts de l’emprunt d’un local en construction (FRA-066)', () => {
  it('le dit sous le titre des emprunts, en trésorerie', async () => {
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva={false} modeComptable="tresorerie" />)
    const titre = await screen.findByRole('heading', { name: 'Emprunts', level: 3 })
    const phrase = screen.getByText(phraseDesInteretsDUnLocalEnConstruction('tresorerie')!)
    expect(phrase.previousElementSibling).toBe(titre.parentElement)
  })

  it('le tait en engagement', async () => {
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva={false} modeComptable="engagement" />)
    await screen.findByRole('heading', { name: 'Emprunts', level: 3 })
    expect(screen.queryByText(/Les intérêts d’un emprunt contracté pour construire/)).toBeNull()
  })
})

// RELECTURE ADVERSE DU CÂBLAGE (12/12/2026, premier dossier réel, réseau qui peut se couper). Trois défauts : la liste des emprunts
// affirmait « Aucun emprunt enregistré » et « 0,00 € » sur une lecture refusée ; une création partie sans réponse laissait la
// fenêtre ouverte sur sa saisie, sans relecture — un second « Enregistrer » créait un second emprunt, que la base ne dédoublonne
// pas ; et la situation intermédiaire, calculée sur des pièces lues en partie, se publiait au client sous une fenêtre qui
// recouvre le bandeau de l'onglet.
describe('FinancementTab — relecture adverse du câblage', () => {
  const tuile = (libelle: string) => screen.getByText(libelle).parentElement?.querySelector('strong')?.textContent ?? ''
  function poserVide() {
    faux.pieces = []
    faux.categories = []
    faux.immobilisations = []
    faux.ecritures = []
  }

  it('des emprunts illisibles ne se disent ni absents ni à zéro', async () => {
    poserVide()
    faux.refusees = new Set(['emprunts'])
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva={false} modeComptable="tresorerie" />)
    expect(await screen.findByText(/Les emprunts n’ont pas pu être lus/)).toBeTruthy()
    expect(screen.queryByText('Aucun emprunt enregistré.')).toBeNull()
    expect(tuile('Mensualités en cours (total)')).toBe('—')
    expect(tuile('Capital restant dû (total)')).toBe('—')
  })

  it('des écritures de banque illisibles ne font pas une trésorerie à zéro', async () => {
    poserVide()
    faux.refusees = new Set(['ecritures_brouillon'])
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva={false} modeComptable="tresorerie" />)
    expect(await screen.findByText('Les écritures de banque n’ont pas pu être lues en entier.')).toBeTruthy()
    expect(tuile('Trésorerie actuelle (banque)')).toBe('—')
  })

  it('une création partie sans réponse : la fenêtre se ferme, la liste se relit, l’onglet dit « peut-être enregistré »', async () => {
    poserVide()
    faux.erreurCreation = { message: 'TypeError: Failed to fetch' }
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva={false} modeComptable="tresorerie" />)
    await act(async () => { (await screen.findByRole('button', { name: '+ Nouvel emprunt' })).click() })
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Prêt véhicule' } })
      fireEvent.change(screen.getByLabelText('Capital initial (€)'), { target: { value: '15000' } })
      fireEvent.change(screen.getByLabelText('Taux annuel (%)'), { target: { value: '4.2' } })
      fireEvent.change(screen.getByLabelText('Durée (mois)'), { target: { value: '48' } })
    })
    const lecturesAvant = faux.lues.filter((t) => t === 'emprunts').length
    await act(async () => { screen.getByRole('button', { name: 'Enregistrer' }).click() })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Nouvel emprunt' })).toBeNull())
    const avis = await screen.findByText(/l’emprunt est peut-être enregistré/)
    expect(avis.textContent).not.toMatch(/Failed to fetch/)
    await waitFor(() => expect(faux.lues.filter((t) => t === 'emprunts').length).toBeGreaterThan(lecturesAvant))
    expect(faux.creations).toHaveLength(1)
  })

  it('une situation calculée sur des pièces lues en partie : la fenêtre le dit, et rien ne se publie au client', async () => {
    poserVide()
    faux.pieces = [recette()]
    faux.categories = [CATEGORIE]
    faux.muet = { pieces: 0 }
    const modale = await ouvrirLaSituation('2026-06-30', false)
    expect(within(modale).getByText(/Les données du dossier bancaire n.ont pas pu être lues en entier/)).toBeTruthy()
    expect(await within(modale).findByText(/La situation ne repose pas sur des lectures entières/)).toBeTruthy()
    expect((within(modale).getByRole('button', { name: 'Publier cette situation' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

// LES FENÊTRES RESTÉES OUVERTES PASSÉ LE 31 DÉCEMBRE (relecture du 19/12/2026, lib/jourDeParis.ts) : l'arrêté de la situation
// et l'année de référence du prévisionnel se rangeaient à l'ouverture ; ils suivent le jour relu au retour sur l'onglet tant
// que la saisie ne les a pas changés.
describe('FinancementTab — les fenêtres restées ouvertes passé le 31 décembre', () => {
  const revenirLeLendemain = () => {
    vi.setSystemTime(new Date('2027-01-01T08:00:00Z'))
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
  }
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-31T16:00:00Z'))
  })
  afterEach(() => { vi.useRealTimers() })

  it('la situation intermédiaire s’arrête au jour relu, et une date saisie ne bouge plus', async () => {
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva modeComptable="tresorerie" />)
    await cliquerGenerer(await screen.findByRole('heading', { name: 'Situation intermédiaire', level: 3 }))
    const date = () => (screen.getByLabelText('À la date du') as HTMLInputElement).value
    expect(date()).toBe('2026-12-31')
    revenirLeLendemain()
    expect(date()).toBe('2027-01-01')
    fireEvent.change(screen.getByLabelText('À la date du'), { target: { value: '2026-12-31' } })
    vi.setSystemTime(new Date('2027-01-02T08:00:00Z'))
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(date()).toBe('2026-12-31')
  })

  it('l’année de référence proposée du prévisionnel suit l’année', async () => {
    render(<FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d" assujettiTva modeComptable="tresorerie" />)
    const tuile = screen.getByText('Trésorerie actuelle (banque)').parentElement as HTMLElement
    await waitFor(() => expect(tuile.querySelector('strong')?.textContent).not.toBe('—'))
    const titre = screen.getByRole('heading', { name: 'Prévisionnel à 3 ans', level: 3 })
    await act(async () => { within(titre.parentElement as HTMLElement).getByRole('button').click() })
    const annee = () => (screen.getByLabelText('Année de référence') as HTMLInputElement).value
    expect(annee()).toBe('2025')
    revenirLeLendemain()
    expect(annee()).toBe('2026')
  })
})
