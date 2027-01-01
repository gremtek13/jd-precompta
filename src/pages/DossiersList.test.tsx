import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { anneeEtMoisEcoules } from '../lib/format'
import { lireLaSaisieDeLaPremiereAnnee } from '../lib/premiereAnneeTenue'
import DossiersList, {
  CREATION_AU_CHEF_SEUL, LISTE_SANS_DOSSIER, PRIORITES_SANS_DOSSIER, PRIORITES_SANS_DOSSIER_OUVERT, TUILES_SANS_DOSSIER, phraseSansDossier,
} from './DossiersList'

// L'état de navigation que porte le dernier lien suivi (nl-15#1).
const adresse: { etat: unknown } = { etat: undefined }
function SondeDeLAdresse() {
  adresse.etat = useLocation().state
  return null
}

// « Une recherche filtre l'affichage, jamais un total » — la règle que cet écran violait, et dans le
// sens le plus dangereux du dépôt : elle ne fabriquait pas une alerte, elle en EFFAÇAIT une.
//
// `nbAvecAlerte` était calculé sur les dossiers retenus par la recherche, puis servi à trois chiffres
// qui décrivent le CABINET et sont rendus AU-DESSUS de la liste : la tuile « À examiner », la tuile
// « À jour » (valant `dossiers.length - nbAvecAlerte`, donc un MÉLANGE des deux ensembles) et le
// sous-titre des priorités. Taper un nom faisait monter « À jour » jusqu'au total des dossiers.
//
// CE TEST GARDE CE QU'UN SCANNER DE SOURCE NE PEUT PAS VOIR. `recherchesEtTotaux.test.ts` interdit
// les formes fautives (`X.reduce`, `X.filter(…).length`, `total={X.length}`) ; il ne peut rien dire
// d'un `valeur={filtered.length - nbAvecAlerte}`, où `filtered.length` est par ailleurs parfaitement
// légitime. Seul le rendu le montre : on tape, et le tableau de bord ne bouge pas.
const faux = vi.hoisted(() => ({
  // Le drapeau de la première année tenue (NEUF3-Q3 (A)), joué dans ses deux états par un accesseur : baissé partout dans ce fichier
  // sauf sous « la première année tenue », qui le lève.
  premiereAnneeTenuePrevue: false,
  // PREMIERE-ANNEE-JANV-Q1 (B), levé le 25/12/2026 : l'année précédente proposée en janvier ; baissé ici, levé par son bloc.
  precedenteEnJanvier: false,
  parTable: {} as Record<string, unknown[]>,
  signaux: 0,
  // Les lignes envoyées à `insert`, dans l'ordre : UNE entrée = UN dossier créé en base, que rien ne dédoublonne.
  creations: [] as unknown[],
  // La réponse de la création attend que le test la libère (voir `retenirLaCreation`) : c'est la fenêtre réelle pendant laquelle
  // une seconde soumission arrive. La résoudre aussitôt supprimerait la fenêtre que le verrou ferme.
  porteCreation: null as Promise<void> | null,
  erreurCreation: null as { message: string } | null,
  // Les lectures refusées, par « table|colonnes » (la même table sert deux lectures : les pièces à valider et les dépôts récents).
  refus: {} as Record<string, string>,
  compteEnPlus: {} as Record<string, number>,
}))

// La barre latérale tient sa propre liste des dossiers (voir lib/listeDossiers.ts) ; ce qui compte
// ici est que la création la PRÉVIENNE — on compte les signaux au lieu de monter la barre.
vi.mock('../lib/listeDossiers', () => ({ signalerMajDossiers: () => { faux.signaux++ } }))

// Le tableau de bord lit le compte connecté (la clé de la liste des RIB proposés, étape A5b3d) : un chef de cabinet de test. Ce fichier
// ne juge pas cette liste (DossiersList.ribsAConfirmer.test.tsx) ; sa fonction lui répond « aucun », qui ne se dit pas.
// `estChef` : la base ne laisse créer un dossier qu'au chef du cabinet (la policy `dossiers_write`, `est_chef_du_cabinet`) ; un membre
// de l'équipe se joue en le baissant.
const compteDuTest = vi.hoisted(() => ({ estChef: true }))
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'u-chef' } }, estChef: compteDuTest.estChef }) }))

// LE MODÈLE DE PLAN DU CABINET (ligne 43, PC5 ; drapeau levé le 12/11/2026, la migration en production) : ce fichier
// garde l'état d'avant, le drapeau baissé — la levée a ses propres tests (DossiersListModele.test.tsx).
vi.mock('../lib/modeleDuCabinet', async (original) => ({ ...(await original<typeof import('../lib/modeleDuCabinet')>()), MODELE_DU_CABINET_PREVU: false }))

// LA PREMIÈRE ANNÉE TENUE (NEUF3-Q3 (A)) : le drapeau de la migration, par un accesseur que `faux` commande. La création par le
// modèle du cabinet (l'autre chemin d'insertion) est jouée dans DossiersListModele.test.tsx.
vi.mock('../lib/premiereAnneeTenue', async (original) => ({
  ...(await original<typeof import('../lib/premiereAnneeTenue')>()),
  get PREMIERE_ANNEE_TENUE_PREVUE() { return faux.premiereAnneeTenuePrevue },
}))
vi.mock('../lib/premiereAnneeEnJanvierDrapeau', () => ({
  get PREMIERE_ANNEE_PRECEDENTE_EN_JANVIER_PREVUE() { return faux.precedenteEnJanvier },
}))
beforeEach(() => { faux.premiereAnneeTenuePrevue = false; faux.precedenteEnJanvier = false; faux.refus = {}; faux.compteEnPlus = {} })

vi.mock('../lib/supabase', () => ({
  supabase: {
    rpc: () => Promise.resolve({ data: { dossiers: [] }, error: null }),
    from: (table: string) => {
      const chaine: Record<string, unknown> = {}
      // Le faux client honore `range` et annonce un `count` : sans quoi `lireTout` déclarerait toute
      // lecture INCOMPLÈTE et l'écran afficherait son bandeau au lieu de ses tuiles.
      let debut = 0
      let fin = Number.MAX_SAFE_INTEGER
      // Vrai pour une CRÉATION : sa réponse est celle de l'écriture, pas une tranche de la table.
      let creation = false
      let colonnes = ''
      Object.assign(chaine, {
        select: (c: string) => { colonnes = c; return chaine },
        eq: () => chaine,
        gte: () => chaine,
        order: () => chaine,
        range: (d: number, f: number) => { debut = d; fin = f; return chaine },
        // La création d'un dossier : seule son erreur est lue, et elle vaut null sauf si le test en pose une.
        insert: (ligne: unknown) => { creation = true; faux.creations.push(ligne); return chaine },
        then: (suite: (r: { data: unknown[] | null; error: { message: string } | null; count?: number }) => unknown) => {
          if (creation) {
            // Composée quand elle PART : une création retenue puis libérée répond selon l'état du moment de sa libération.
            const repondre = () => ({ data: null, error: faux.erreurCreation })
            return (faux.porteCreation ? faux.porteCreation.then(repondre) : Promise.resolve(repondre())).then(suite)
          }
          const refus = faux.refus[`${table}|${colonnes}`]
          if (refus) return Promise.resolve({ data: null, error: { message: refus } }).then(suite)
          const toutes = faux.parTable[table] ?? []
          return Promise.resolve({
            data: toutes.slice(debut, fin + 1), error: null, count: toutes.length + (faux.compteEnPlus[`${table}|${colonnes}`] ?? 0),
          }).then(suite)
        },
      })
      return chaine
    },
  },
}))

// Le même appel que l'écran, et non une constante : « à jour » veut dire « un relevé par mois
// écoulé », donc un nombre qui dépend du jour où le test tourne. L'année AUSSI vient de là, au jour de Paris : lue de l'horloge
// de la machine (`getFullYear`), elle disait encore 2026 sous TZ=UTC le 31/12/2026 à 23 h 30, quand l'écran compte déjà 2027
// (rejoué sous faketime le 24/12/2026 : neuf cas rouges, la CI en deux fuseaux comprise).
const { annee: ANNEE, moisEcoules: MOIS_ECOULES } = anneeEtMoisEcoules()

function dossier(id: string, nom: string) {
  return {
    id, nom, cabinet_id: 'cabinet-de-test', siret: null, contact_nom: null, contact_email: null,
    notes: null, archive: false, created_at: `${ANNEE}-01-02T00:00:00Z`, code_email: id,
    assujetti_tva: false, statut_tva: null, article_exoneration: null, code_naf: null, libelle_naf: null, adresse: null,
  }
}

// Un relevé par mois écoulé : c'est ce qui fait qu'un dossier n'est PAS en alerte.
function relevesComplets(dossierId: string) {
  return Array.from({ length: MOIS_ECOULES }, (_, i) => ({
    dossier_id: dossierId, date: `${ANNEE}-${String(i + 1).padStart(2, '0')}-05`,
  }))
}

async function afficher() {
  faux.parTable.dossiers = [
    dossier('alpha', 'Alpha Santé'),
    dossier('bravo', 'Bravo Cabinet'),
    dossier('charlie', 'Charlie Soins'),
  ]
  // Une seule pièce à valider, sur Alpha : c'est le seul dossier en alerte des trois.
  faux.parTable.pieces = [
    { dossier_id: 'alpha', nom_fichier: 'facture.pdf', created_at: `${ANNEE}-09-01T08:00:00Z`, statut: 'a_valider' },
  ]
  faux.parTable.lignes_bancaires = [...relevesComplets('bravo'), ...relevesComplets('charlie')]
  faux.parTable.cotisations_declarees = [
    { dossier_id: 'bravo', echeance: `${ANNEE}-02-05` },
    { dossier_id: 'charlie', echeance: `${ANNEE}-02-05` },
  ]
  // L'exercice précédent clos chez les trois : il ne se réclame plus (VUE-Q2 (A) a son propre test plus bas).
  faux.parTable.exercices_clotures = ['alpha', 'bravo', 'charlie'].map((d) => ({ dossier_id: d, annee: ANNEE - 1 }))
  faux.parTable.exercices_valides = []
  await act(async () => { render(<MemoryRouter><DossiersList /></MemoryRouter>) })
}

function valeurTuile(libelle: string): string {
  const tuile = [...document.querySelectorAll('.kpi')].find(
    (t) => t.querySelector('.kpi-libelle')?.textContent?.trim() === libelle,
  )
  if (!tuile) throw new Error(`Tuile « ${libelle} » introuvable — l’écran ne s’est pas affiché.`)
  return tuile.querySelector('.kpi-valeur')?.textContent?.trim() ?? ''
}

// `.cellule-identite-nom` n'appartient qu'aux lignes du tableau des dossiers : le widget des
// priorités porte les mêmes noms sous une autre classe, et les confondre ferait croire la liste
// inchangée alors qu'elle s'est vidée.
function nomsDeLaListe(): string[] {
  return [...document.querySelectorAll('.cellule-identite-nom')].map((n) => n.textContent ?? '')
}

describe('DossiersList — la recherche filtre la liste, jamais le tableau de bord', () => {
  it('les chiffres du cabinet ne bougent pas quand on cherche un dossier', async () => {
    await afficher()

    expect(nomsDeLaListe()).toEqual(['Alpha Santé', 'Bravo Cabinet', 'Charlie Soins'])
    expect(valeurTuile('Dossiers suivis')).toBe('3')
    expect(valeurTuile('À examiner')).toBe('1')
    expect(valeurTuile('À jour')).toBe('2')
    expect(screen.getByText(/1 dossier avec un point ouvert/)).toBeTruthy()

    await act(async () => {
      fireEvent.change(screen.getByPlaceholderText(/Rechercher un dossier/), { target: { value: 'Bravo' } })
    })

    // La liste se réduit : c'est tout ce qu'une recherche doit faire.
    expect(nomsDeLaListe()).toEqual(['Bravo Cabinet'])

    // Et rien d'autre ne bouge. Avant correction : « À examiner » tombait à 0 avec la mention « aucun
    // point ouvert », « À jour » montait à 3, et le widget des priorités continuait d'afficher Alpha
    // sous un sous-titre annonçant « 0 dossier(s) avec un point ouvert ».
    expect(valeurTuile('Dossiers suivis')).toBe('3')
    expect(valeurTuile('À examiner')).toBe('1')
    expect(valeurTuile('À jour')).toBe('2')
    expect(screen.getByText(/1 dossier avec un point ouvert/)).toBeTruthy()
  })

  it('la tuile « À examiner » d’un seul dossier en alerte dit « dossier avec un point ouvert », au singulier', async () => {
    await afficher()
    expect(valeurTuile('À examiner')).toBe('1')
    const tuile = [...document.querySelectorAll('.kpi')].find((t) => t.querySelector('.kpi-libelle')?.textContent?.trim() === 'À examiner')!
    expect(tuile.querySelector('.kpi-detail')?.textContent).toBe('dossier avec un point ouvert')
  })

  it('et une recherche sans résultat ne déclare pas le cabinet à jour', async () => {
    // Le cas extrême, et celui qui rendait le défaut dangereux : à zéro dossier trouvé, les deux
    // tuiles annonçaient « aucun point ouvert » et « 3 à jour » — une bonne nouvelle fabriquée par
    // le texte tapé, que personne ne va vérifier.
    await afficher()

    await act(async () => {
      fireEvent.change(screen.getByPlaceholderText(/Rechercher un dossier/), { target: { value: 'zzz' } })
    })

    expect(nomsDeLaListe()).toEqual([])
    expect(screen.getByText('Aucun dossier ne correspond.')).toBeTruthy()
    expect(valeurTuile('À examiner')).toBe('1')
    expect(valeurTuile('À jour')).toBe('2')
  })
})

// L'ANNÉE DES EN-TÊTES VOYAGE AVEC LES CHIFFRES QU'ELLE ÉTIQUETTE. Les lectures de cet écran sont
// filtrées sur l'année (elles portent sur tout le cabinet), donc les chiffres d'une liste restée
// ouverte au Nouvel An sont ceux de l'année finie. L'en-tête, lui, était recalculé à chaque rendu :
// la première recherche tapée le faisait passer à la nouvelle année au-dessus de « 11/11 mois ».
// Le jeu d'essai ne porte aucun relevé : seuls les en-têtes sont regardés, et ils ne dépendent que
// de l'année. On ne feint que `Date` — feindre aussi les minuteurs gèlerait ceux dont
// `findByText` dépend, et chaque test partirait en expiration.
describe('DossiersList — l’année affichée est celle des chiffres, pas celle de l’horloge', () => {
  const VEILLE_DU_NOUVEL_AN = new Date('2026-12-31T17:00:00Z') // 18 h à Paris : l'année se lit à Paris (12/12/2026)
  const LENDEMAIN = new Date('2027-01-02T08:00:00Z') // 9 h à Paris

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(VEILLE_DU_NOUVEL_AN)
    faux.parTable = { dossiers: [dossier('alpha', 'Alpha Santé'), dossier('bravo', 'Bravo Cabinet')] }
  })
  afterEach(() => { vi.useRealTimers() })

  async function monter() {
    let rendu!: ReturnType<typeof render>
    await act(async () => { rendu = render(<MemoryRouter><DossiersList /></MemoryRouter>) })
    return rendu
  }

  it('passer le Nouvel An écran ouvert recharge la liste : l’en-tête change d’année AVEC ses chiffres', async () => {
    await monter()
    expect(screen.getByText('Relevés 2026')).toBeTruthy()

    vi.setSystemTime(LENDEMAIN)
    // Un rendu quelconque — ici une recherche tapée — relit le mois de Paris (lib/jourDeParis.ts, 19/12/2026) : la liste se
    // recharge, et l'en-tête passe à 2027 avec les chiffres lus sur 2027. Avant le crochet, l'en-tête restait sur 2026 au-dessus
    // des chiffres de 2026, juste mais périmé ; avant encore, il passait seul à 2027 au-dessus des chiffres de 2026.
    await act(async () => {
      fireEvent.change(screen.getByPlaceholderText(/Rechercher un dossier/), { target: { value: 'Bravo' } })
    })

    expect(await screen.findByText('Relevés 2027')).toBeTruthy()
    expect(screen.getByText('Cotisations 2027')).toBeTruthy()
    expect(screen.queryAllByText(/^(Relevés|Cotisations) 2026$/)).toHaveLength(0)
  })

  it('la liste restée ouverte se recharge au retour sur l’onglet, passé le Nouvel An', async () => {
    await monter()
    vi.setSystemTime(LENDEMAIN)
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(await screen.findByText('Relevés 2027')).toBeTruthy()
    expect(screen.queryAllByText(/Relevés 2026/)).toHaveLength(0)
  })

  it('une liste RECHARGÉE après le Nouvel An change d’année avec ses chiffres', async () => {
    // Créer un dossier relance `load()` sur la liste ouverte, sans la remonter. Sans ce cas, « l'en-
    // tête ne bouge pas » serait satisfait par un en-tête figé au montage — qui, après ce
    // rechargement, étiquetterait 2026 des chiffres désormais lus sur 2027 : le même défaut, inversé.
    await monter()
    vi.setSystemTime(LENDEMAIN)

    await act(async () => { screen.getByRole('button', { name: '+ Nouveau dossier' }).click() })
    const champ = screen.getByLabelText('Nom du client')
    await act(async () => { fireEvent.change(champ, { target: { value: 'Charlie Soins' } }) })
    await act(async () => { fireEvent.submit(champ.closest('form')!) })

    expect(await screen.findByText('Relevés 2027')).toBeTruthy()
    expect(screen.queryAllByText(/Relevés 2026/)).toHaveLength(0)
  })

  // Le parcours du cabinet rejoué au 01/01/2027 lisait « Vendredi 1 janvier » en tête du tableau de bord : « 1er » en français.
  it('le 1er janvier, l’en-tête dit « Vendredi 1er janvier », jamais « 1 janvier »', async () => {
    vi.setSystemTime(new Date('2027-01-01T08:00:00Z'))
    await monter()
    expect(screen.getByText('Vendredi 1er janvier')).toBeTruthy()
    expect(screen.queryByText(/Vendredi 1 janvier/)).toBeNull()
  })

  it('et une liste affichée de nouveau repart sur la nouvelle année', async () => {
    // Garde symétrique : sans lui, « l'en-tête garde l'année de ses chiffres » serait satisfait par un
    // écran qui fige l'année pour toute la session — le défaut d'origine de « maintenant figé ».
    const premier = await monter()
    premier.unmount()
    vi.setSystemTime(LENDEMAIN)
    await monter()

    expect(await screen.findByText('Relevés 2027')).toBeTruthy()
  })
})

// Ce qui relie le tableau de bord à la barre latérale, et qu'aucun test de la barre seule ne peut
// voir : « Nouveau dossier » y arrive par l'URL, et la création doit prévenir la barre, qui ne
// « revient » pas au tableau de bord pour se relire puisqu'on y est déjà.
describe('DossiersList — le formulaire de création et la barre latérale', () => {
  beforeEach(() => {
    faux.parTable = { dossiers: [dossier('alpha', 'Alpha Santé')] }
    faux.signaux = 0
  })

  it('`?nouveau=1` ouvre le formulaire : c’est ce qu’envoie « Nouveau dossier » depuis la barre', async () => {
    await act(async () => {
      render(<MemoryRouter initialEntries={['/dossiers?nouveau=1']}><DossiersList /></MemoryRouter>)
    })
    expect(screen.getByLabelText('Nom du client')).toBeTruthy()
  })

  // Garde symétrique : sans lui, « le paramètre ouvre le formulaire » serait satisfait par un
  // formulaire toujours ouvert.
  it('sans le paramètre, le formulaire reste fermé', async () => {
    await act(async () => { render(<MemoryRouter initialEntries={['/dossiers']}><DossiersList /></MemoryRouter>) })
    expect(screen.queryByLabelText('Nom du client')).toBeNull()
  })

  it('créer un dossier prévient la barre latérale, puis referme le formulaire', async () => {
    await act(async () => { render(<MemoryRouter initialEntries={['/dossiers']}><DossiersList /></MemoryRouter>) })
    await act(async () => { screen.getByRole('button', { name: '+ Nouveau dossier' }).click() })
    const champ = screen.getByLabelText('Nom du client')
    await act(async () => { fireEvent.change(champ, { target: { value: 'Charlie Soins' } }) })
    await act(async () => { fireEvent.submit(champ.closest('form')!) })

    expect(faux.signaux).toBe(1)
    expect(screen.queryByLabelText('Nom du client')).toBeNull()
  })
})

// UN MEMBRE DE L'ÉQUIPE NE CRÉE PAS DE DOSSIER (la relecture adverse des premiers écrans, 12/12/2026). La base ne laisse créer un
// dossier qu'au chef du cabinet (la policy `dossiers_write`, `est_chef_du_cabinet`) : le tableau de bord offrait pourtant « Nouveau
// dossier » à tout compte du cabinet, et le formulaire rempli finissait sur le refus brut de la base, en anglais (« new row violates
// row-level security policy for table "dossiers" »). Le geste ne s'offre plus, et l'adresse de la barre latérale le dit avant toute saisie.
describe('DossiersList — un membre de l’équipe qui n’est pas chef du cabinet', () => {
  beforeEach(() => {
    faux.parTable = { dossiers: [dossier('alpha', 'Alpha Santé')] }
    faux.signaux = 0
    compteDuTest.estChef = false
  })
  afterEach(() => { compteDuTest.estChef = true })

  it('« + Nouveau dossier » ne s’offre pas ; `?nouveau=1` dit pourquoi, sans formulaire, et se ferme', async () => {
    await act(async () => { render(<MemoryRouter initialEntries={['/dossiers']}><DossiersList /></MemoryRouter>) })
    expect(screen.queryByRole('button', { name: '+ Nouveau dossier' })).toBeNull()
    cleanup()
    await act(async () => { render(<MemoryRouter initialEntries={['/dossiers?nouveau=1']}><DossiersList /></MemoryRouter>) })
    expect(screen.queryByLabelText('Nom du client')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Créer' })).toBeNull()
    expect(screen.getByRole('dialog').textContent).toContain(CREATION_AU_CHEF_SEUL)
    await act(async () => { screen.getByRole('button', { name: 'Fermer' }).click() })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  // La relecture adverse du 12/12/2026 : sans dossier, le membre lisait deux fois « « Nouveau dossier » crée le premier », un bouton
  // qu'il n'a pas. Il lit la sienne, aux deux endroits ; le chef garde la sienne.
  it('sans dossier : ni « Nouveau dossier » dans les priorités ni dans la liste, la phrase du membre aux deux endroits', async () => {
    faux.parTable = { dossiers: [] }
    await act(async () => { render(<MemoryRouter initialEntries={['/dossiers']}><DossiersList /></MemoryRouter>) })
    expect(await screen.findAllByText(PRIORITES_SANS_DOSSIER_OUVERT)).toHaveLength(2)
    expect(document.body.textContent).not.toContain('« Nouveau dossier »')
  })

  it('la phrase ne se choisit qu’au rôle connu : en chargement, rien sur la création', () => {
    expect(phraseSansDossier('priorites', { estChef: false, loading: true })).not.toMatch(/Nouveau dossier|chef du cabinet/)
    expect(phraseSansDossier('liste', { estChef: true, loading: true })).not.toMatch(/Nouveau dossier|chef du cabinet/)
    expect(phraseSansDossier('priorites', { estChef: true })).toBe(PRIORITES_SANS_DOSSIER)
    expect(phraseSansDossier('liste', { estChef: true })).toBe(LISTE_SANS_DOSSIER)
    expect(phraseSansDossier('liste', { estChef: false })).toBe(PRIORITES_SANS_DOSSIER_OUVERT)
  })
})

// UN FORMULAIRE QUI NE SE PROTÈGE QUE PAR UN ÉTAT CRÉE DEUX DOSSIERS.
//
// « Nouveau dossier » n'avait pour garde que `disabled={saving}` sur son bouton : `setSaving(true)` ne prend effet qu'au rendu
// SUIVANT, donc deux soumissions rapprochées (deux « Entrée », un double clic) entraient toutes deux dans le gestionnaire, qui ne
// testait rien, et chacune écrivait sa ligne. La base ne rattrape pas le doublon : `dossiers` n'a d'unique que le code e-mail que
// ses déclencheurs fabriquent pour chaque ligne — ni le nom ni le SIRET. Deux dossiers identiques, donc, dont le second est à
// repérer puis à supprimer.
//
// Ce que `verrousExecution.test.ts` ne pouvait pas voir : il part des verrous qui EXISTENT (`x.current = true`) pour vérifier qu'ils
// se relâchent dans un `finally` ; un gestionnaire sans aucun verrou ne lui présente rien à examiner. Seul le test d'écran le montre,
// et le cas à TROIS envois est le seul à distinguer un verrou posé avant le `try` d'un verrou posé dedans.
describe('DossiersList — le verrou de création d’un dossier', () => {
  beforeEach(() => {
    faux.parTable = { dossiers: [dossier('alpha', 'Alpha Santé')] }
    faux.signaux = 0
    faux.creations = []
    faux.porteCreation = null
    faux.erreurCreation = null
  })
  // Une porte ou un refus laissés par un test qui échoue ne doivent pas faire échouer les suivants.
  afterEach(() => {
    faux.porteCreation = null
    faux.erreurCreation = null
  })

  // Retient la réponse des créations suivantes jusqu'à ce que le test appelle la fonction rendue.
  function retenirLaCreation(): () => Promise<void> {
    let ouvrir = () => {}
    faux.porteCreation = new Promise<void>((resolve) => { ouvrir = resolve })
    return async () => {
      faux.porteCreation = null
      await act(async () => { ouvrir() })
    }
  }

  // Le formulaire s'ouvre par l'URL, comme depuis la barre latérale, et le nom est saisi : le champ est `required`, et jsdom bloque
  // la soumission d'un formulaire tant qu'un champ requis est vide — sans ça le clic n'atteindrait jamais le gestionnaire.
  async function monterFormulaireRempli() {
    await act(async () => {
      render(<MemoryRouter initialEntries={['/dossiers?nouveau=1']}><DossiersList /></MemoryRouter>)
    })
    const champ = screen.getByLabelText('Nom du client')
    await act(async () => { fireEvent.change(champ, { target: { value: 'Cabinet Martin' } }) })
    return { bouton: screen.getByRole('button', { name: 'Créer' }) as HTMLButtonElement, formulaire: champ.closest('form')! }
  }

  it('ne crée qu’un dossier quand le formulaire est soumis deux fois dans le même rendu', async () => {
    const { bouton } = await monterFormulaireRempli()
    const liberer = retenirLaCreation()

    // LES DEUX SOUMISSIONS DANS LE MÊME `act`. Deux `click` successifs ouvrent chacun leur `act`, qui rend le composant en sortant :
    // le second tomberait sur un bouton déjà grisé, et le test resterait VERT avec le défaut réinstallé (CLAUDE.md).
    await act(async () => { bouton.click(); bouton.click() })

    expect(faux.creations).toHaveLength(1)
    expect(faux.creations[0]).toMatchObject({ nom: 'Cabinet Martin' })
    // L'état, lui, reste pour l'AFFICHAGE : le bouton se grise et le dit pendant que la création est en vol.
    expect(bouton.disabled).toBe(true)
    expect(bouton.textContent).toBe('Création…')

    await liberer()
    // Une seule création : la barre latérale n'est prévenue qu'une fois, et le formulaire se referme.
    expect(faux.signaux).toBe(1)
    expect(screen.queryByLabelText('Nom du client')).toBeNull()
  })

  // IL FAUT TROIS ENVOIS pour distinguer un verrou posé avant le `try` d'un verrou posé dedans : si le test du verrou vivait DANS le
  // `try`, le `return` du deuxième envoi sortirait par le `finally`, qui relâcherait le verrou du PREMIER, encore en cours, et le
  // troisième repartirait pour une seconde création (CLAUDE.md, motif déjà vu sur FactureAvoirModal et consorts).
  it('un troisième envoi ne déclenche pas de seconde création', async () => {
    const { bouton } = await monterFormulaireRempli()
    const liberer = retenirLaCreation()

    await act(async () => { bouton.click(); bouton.click(); bouton.click() })

    expect(faux.creations).toHaveLength(1)
    await liberer()
    expect(faux.signaux).toBe(1)
  })

  it('trois soumissions du formulaire lui-même — « Entrée » dans un champ — n’en créent qu’une, et restent annulées', async () => {
    // L'événement de soumission arrive aussi sans clic sur le bouton (« Entrée » dans un champ, `requestSubmit()`) : le garde vit dans
    // le gestionnaire du formulaire, pas dans un `onClick`, et ne dépend pas de l'attribut `disabled` du bouton.
    const { formulaire } = await monterFormulaireRempli()
    const liberer = retenirLaCreation()

    // `fireEvent` rend false quand le gestionnaire a annulé l'événement.
    const annulees: boolean[] = []
    await act(async () => {
      for (let i = 0; i < 3; i++) annulees.push(!fireEvent.submit(formulaire))
    })

    expect(faux.creations).toHaveLength(1)
    // Même ignorée, une soumission reste ANNULÉE : le test du verrou passe après `preventDefault`, sinon le navigateur soumettrait
    // lui-même le formulaire (GET sur la page, rechargement de l'application).
    expect(annulees).toEqual([true, true, true])
    await liberer()
    expect(faux.signaux).toBe(1)
  })

  // Le garde symétrique : sans lui, « un seul envoi » serait satisfait par un verrou qui ne se relâche jamais.
  it('relâche le verrou sur un refus de la base, pour laisser réessayer', async () => {
    faux.erreurCreation = { message: 'permission denied' }
    const { bouton } = await monterFormulaireRempli()
    const liberer = retenirLaCreation()

    await act(async () => { bouton.click() })
    expect(faux.creations).toHaveLength(1)
    await liberer()

    // Le refus est dit ; le formulaire reste ouvert avec ce qui a été saisi, et la barre n'est pas prévenue d'un dossier qui n'existe pas.
    expect(screen.getByText(/permission denied/)).toBeTruthy()
    expect((screen.getByLabelText('Nom du client') as HTMLInputElement).value).toBe('Cabinet Martin')
    expect(faux.signaux).toBe(0)

    // Le verrou est relâché : un nouvel essai part.
    await act(async () => { screen.getByRole('button', { name: 'Créer' }).click() })
    expect(faux.creations).toHaveLength(2)
  })

  // La frappe dans le SIRET n'efface que ce qui porte sur le SIRET (son avis, recalculé à chaque frappe) : un refus de la base ou
  // « Saisissez le nom du client. » restent jusqu'au prochain envoi (relecture du 12/12/2026).
  it('taper dans le SIRET n’efface pas le refus de la base, qui reste jusqu’au prochain envoi', async () => {
    faux.erreurCreation = { message: 'permission denied' }
    const { bouton } = await monterFormulaireRempli()
    await act(async () => { bouton.click() })
    expect(screen.getByText(/permission denied/)).toBeTruthy()

    await act(async () => { fireEvent.change(screen.getByLabelText('SIRET'), { target: { value: '1234' } }) })
    expect(screen.getByText(/permission denied/)).toBeTruthy()
    // L'avis du SIRET, lui, suit la frappe.
    expect(screen.getByText(/celui-ci en a 4/)).toBeTruthy()
    await act(async () => { fireEvent.change(screen.getByLabelText('SIRET'), { target: { value: '' } }) })
    expect(screen.queryByText(/celui-ci en a/)).toBeNull()
    expect(screen.getByText(/permission denied/)).toBeTruthy()

    // Le prochain envoi, réussi, l'efface et referme le formulaire.
    faux.erreurCreation = null
    await act(async () => { screen.getByRole('button', { name: 'Créer' }).click() })
    expect(screen.queryByText(/permission denied/)).toBeNull()
  })

  it('taper dans le SIRET n’efface pas « Saisissez le nom du client. »', async () => {
    const { bouton } = await monterFormulaireRempli()
    await act(async () => { fireEvent.change(screen.getByLabelText('Nom du client'), { target: { value: '   ' } }) })
    await act(async () => { bouton.click() })
    expect(screen.getByText('Saisissez le nom du client.')).toBeTruthy()
    await act(async () => { fireEvent.change(screen.getByLabelText('SIRET'), { target: { value: '732829320' } }) })
    expect(screen.getByText('Saisissez le nom du client.')).toBeTruthy()
    expect(faux.creations).toHaveLength(0)
  })
})

// VUE-Q2 (A) : le tableau de bord réclame l'exercice précédent comme la Vue d'ensemble — ni clos, ni validé —, sous un badge à
// part ; validé sans être marqué clos, il ne se réclame plus (VUE-Q1 (A)). Le faux client ne filtre pas l'année : les jeux le
// font. Données FICTIVES.
describe('DossiersList — l’exercice précédent encore réclamé', () => {
  it('ni clos ni validé : le dossier passe « À examiner », sous le badge de son année ; validé : à jour', async () => {
    await afficher()
    cleanup()
    faux.parTable.exercices_clotures = [{ dossier_id: 'alpha', annee: ANNEE - 1 }]
    faux.parTable.exercices_valides = [{ dossier_id: 'charlie', annee: ANNEE - 1 }]
    faux.parTable.lignes_bancaires = [
      ...relevesComplets('bravo'), ...relevesComplets('charlie'),
      { dossier_id: 'bravo', date: `${ANNEE - 1}-03-05` },
    ]
    await act(async () => { render(<MemoryRouter><DossiersList /></MemoryRouter>) })
    // Alpha (sa pièce) et Bravo (onze mois de l'an dernier) : Charlie, validé sans marque, est à jour.
    expect(valeurTuile('À examiner')).toBe('2')
    expect(valeurTuile('À jour')).toBe('1')
    expect(screen.getAllByText(`11 relevés ${ANNEE - 1} manquants`).length).toBeGreaterThan(0)
  })
})

// LA PREMIÈRE ANNÉE TENUE (NEUF3-Q3 (A), lib/premiereAnneeTenue.ts) : un dossier que le cabinet tient depuis cette année ne se voit pas
// réclamer l'exercice d'avant, au tableau de bord comme à sa Vue d'ensemble — sous le drapeau de sa migration, joué dans ses deux états.
// Le scénario est celui de « l'exercice précédent encore réclamé » : Bravo n'a qu'un relevé de l'an dernier, onze mois manquants.
describe('DossiersList — la première année tenue : l’exercice d’avant ne se réclame pas', () => {
  async function monterLeScenario(colonneDeBravo: { premiere_annee_tenue: number | null } | null) {
    await afficher()
    cleanup()
    faux.parTable.exercices_clotures = [{ dossier_id: 'alpha', annee: ANNEE - 1 }]
    faux.parTable.exercices_valides = [{ dossier_id: 'charlie', annee: ANNEE - 1 }]
    faux.parTable.lignes_bancaires = [
      ...relevesComplets('bravo'), ...relevesComplets('charlie'),
      { dossier_id: 'bravo', date: `${ANNEE - 1}-03-05` },
    ]
    // « null » côté test : la lecture ne porte PAS la colonne (la base d'avant la migration) — ce n'est pas une année nulle.
    faux.parTable.dossiers = [
      dossier('alpha', 'Alpha Santé'),
      { ...dossier('bravo', 'Bravo Cabinet'), ...(colonneDeBravo ?? {}) },
      dossier('charlie', 'Charlie Soins'),
    ]
    await act(async () => { render(<MemoryRouter><DossiersList /></MemoryRouter>) })
  }
  const badgeDeBravo = () => screen.queryAllByText(`11 relevés ${ANNEE - 1} manquants`).length

  it('levé, tenu depuis l’année en cours : Bravo n’a plus de relevé de l’an dernier à fournir — seule Alpha reste « À examiner »', async () => {
    faux.premiereAnneeTenuePrevue = true
    await monterLeScenario({ premiere_annee_tenue: ANNEE })
    expect(valeurTuile('À examiner')).toBe('1')
    expect(valeurTuile('À jour')).toBe('2')
    expect(badgeDeBravo()).toBe(0)
  })

  it('levé, tenu depuis l’an dernier : l’exercice précédent se réclame comme hier', async () => {
    faux.premiereAnneeTenuePrevue = true
    await monterLeScenario({ premiere_annee_tenue: ANNEE - 1 })
    expect(valeurTuile('À examiner')).toBe('2')
    expect(valeurTuile('À jour')).toBe('1')
    expect(badgeDeBravo()).toBeGreaterThan(0)
  })

  it('levé, année non dite (nulle) : tout se réclame comme hier — jamais « tenu depuis toujours » ni « depuis cette année »', async () => {
    faux.premiereAnneeTenuePrevue = true
    await monterLeScenario({ premiere_annee_tenue: null })
    expect(valeurTuile('À examiner')).toBe('2')
    expect(badgeDeBravo()).toBeGreaterThan(0)
  })

  it('levé, colonne absente de la lecture : comme une année non dite', async () => {
    faux.premiereAnneeTenuePrevue = true
    await monterLeScenario(null)
    expect(valeurTuile('À examiner')).toBe('2')
    expect(badgeDeBravo()).toBeGreaterThan(0)
  })

  it('baissé : une année portée par la lecture ne change rien — la colonne n’existe pas encore en base, la règle est celle d’hier', async () => {
    await monterLeScenario({ premiere_annee_tenue: ANNEE })
    expect(valeurTuile('À examiner')).toBe('2')
    expect(valeurTuile('À jour')).toBe('1')
    expect(badgeDeBravo()).toBeGreaterThan(0)
  })
})

// CABNEUF-Q5 : un dossier créé le 19/12/2026 pour une tenue qui commence en 2027 — rien n'est réclamé avant, l'exercice en cours compris :
// ni relevé de 2026, ni cotisations, et jamais « à jour » d'une année qu'il ne tient pas. Bravo, sans année dite, en témoin.
describe('DossiersList — une tenue qui commence l’an prochain (CABNEUF-Q5)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T10:00:00Z'))
    faux.premiereAnneeTenuePrevue = true
  })
  afterEach(() => { vi.useRealTimers() })

  it('le 19 décembre 2026 : Alpha, tenu depuis 2027, n’a rien à fournir ; Bravo, sans année dite, onze relevés et ses cotisations', async () => {
    faux.parTable.dossiers = [{ ...dossier('alpha', 'Alpha Santé'), premiere_annee_tenue: 2027 }, dossier('bravo', 'Bravo Cabinet')]
    faux.parTable.pieces = []
    faux.parTable.lignes_bancaires = []
    faux.parTable.cotisations_declarees = []
    faux.parTable.exercices_clotures = []
    faux.parTable.exercices_valides = []
    await act(async () => { render(<MemoryRouter><DossiersList /></MemoryRouter>) })
    expect(valeurTuile('À examiner')).toBe('1')
    expect(valeurTuile('À jour')).toBe('1')
    expect(screen.getAllByText('Tenue à partir de 2027')).toHaveLength(1)
    expect(screen.getAllByText('pas encore réclamées')).toHaveLength(1)
    expect(screen.getAllByText('cotisations 2025 absentes')).toHaveLength(1)
  })
})

// « NOUVEAU DOSSIER » POSE L'ANNÉE EN COURS (NEUF3-Q3 (A)) : le dossier que le cabinet crée est tenu depuis l'année du jour, AU JOUR DE
// PARIS lu au clic ; baissé, l'insertion part exactement comme hier — la colonne n'existe pas, et la base refuserait une clé inconnue.
describe('DossiersList — « Nouveau dossier » pose la première année tenue', () => {
  beforeEach(() => {
    faux.parTable = { dossiers: [dossier('alpha', 'Alpha Santé')] }
    faux.signaux = 0
    faux.creations = []
    faux.porteCreation = null
    faux.erreurCreation = null
  })
  afterEach(() => { vi.useRealTimers() })

  async function creerUnDossier() {
    await act(async () => { render(<MemoryRouter initialEntries={['/dossiers?nouveau=1']}><DossiersList /></MemoryRouter>) })
    await act(async () => { fireEvent.change(screen.getByLabelText('Nom du client'), { target: { value: 'Cabinet Martin' } }) })
    await act(async () => { screen.getByRole('button', { name: 'Créer' }).click() })
  }
  // La ligne d'hier, clé pour clé : un `toEqual` sur elle voit la colonne de trop comme la colonne manquante.
  const LIGNE_D_HIER = { nom: 'Cabinet Martin', siret: null, contact_nom: null, contact_email: null, code_naf: null, libelle_naf: null }

  it('baissé : l’insertion est celle d’hier, sans la colonne', async () => {
    await creerUnDossier()
    expect(faux.creations).toEqual([LIGNE_D_HIER])
  })

  it('levé : l’année en cours du jour de Paris, et rien d’autre de changé', async () => {
    faux.premiereAnneeTenuePrevue = true
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-03T10:00:00Z'))
    await creerUnDossier()
    expect(faux.creations).toEqual([{ ...LIGNE_D_HIER, premiere_annee_tenue: 2026 }])
  })

  it('levé, le soir du 31 décembre : minuit passé à Paris, l’année suivante — jamais l’année UTC', async () => {
    faux.premiereAnneeTenuePrevue = true
    vi.useFakeTimers({ toFake: ['Date'] })
    // 23 h 30 UTC le 31 décembre : 0 h 30 le 1er janvier 2027 à Paris.
    vi.setSystemTime(new Date('2026-12-31T23:30:00Z'))
    await creerUnDossier()
    expect(faux.creations).toEqual([{ ...LIGNE_D_HIER, premiere_annee_tenue: 2027 }])
  })

  it('levé, le 31 décembre à 23 h 59 à Paris : encore l’année qui finit — la frontière est celle de Paris, des deux côtés', async () => {
    faux.premiereAnneeTenuePrevue = true
    vi.useFakeTimers({ toFake: ['Date'] })
    // 22 h 59 UTC le 31 décembre : 23 h 59 le 31 décembre à Paris (heure d'hiver, UTC+1) — encore 2026.
    vi.setSystemTime(new Date('2026-12-31T22:59:00Z'))
    await creerUnDossier()
    expect(faux.creations).toEqual([{ ...LIGNE_D_HIER, premiere_annee_tenue: 2026 }])
  })

  // PREMIERE-ANNEE-Q1 (A) (18/12/2026) : la fenêtre DEMANDE l'année, l'année en cours proposée, modifiable ; mêmes bornes et mêmes mots
  // que la carte « Changer l'année » (`lireLaSaisieDeLaPremiereAnnee`).
  async function ouvrirLaFenetre() {
    faux.premiereAnneeTenuePrevue = true
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-03T10:00:00Z'))
    await act(async () => { render(<MemoryRouter initialEntries={['/dossiers?nouveau=1']}><DossiersList /></MemoryRouter>) })
    await act(async () => { fireEvent.change(screen.getByLabelText('Nom du client'), { target: { value: 'Cabinet Martin' } }) })
  }
  const champDeLAnnee = () => screen.getByLabelText('Première année tenue') as HTMLInputElement

  it('levé : la fenêtre propose l’année en cours, et ce que le cabinet y met part dans la création', async () => {
    await ouvrirLaFenetre()
    expect(champDeLAnnee().value).toBe('2026')
    await act(async () => { fireEvent.change(champDeLAnnee(), { target: { value: '2025' } }) })
    await act(async () => { screen.getByRole('button', { name: 'Créer' }).click() })
    expect(faux.creations).toEqual([{ ...LIGNE_D_HIER, premiere_annee_tenue: 2025 }])
  })

  it('levé : vidée, l’année part nulle (« non dite »), tout se réclamant comme hier', async () => {
    await ouvrirLaFenetre()
    await act(async () => { fireEvent.change(champDeLAnnee(), { target: { value: '' } }) })
    await act(async () => { screen.getByRole('button', { name: 'Créer' }).click() })
    expect(faux.creations).toEqual([{ ...LIGNE_D_HIER, premiere_annee_tenue: null }])
  })

  it.each(['26', '1999', '2101', '2025.0', 'abcd'])('levé : « %s » se refuse avant le clic, aux mots de la carte, et rien ne part', async (saisie) => {
    await ouvrirLaFenetre()
    await act(async () => { fireEvent.change(champDeLAnnee(), { target: { value: saisie } }) })
    const attendu = lireLaSaisieDeLaPremiereAnnee(saisie)
    expect(attendu.etat).toBe('refusee')
    if (attendu.etat === 'refusee') expect(document.body.textContent).toContain(attendu.motif)
    expect(champDeLAnnee().getAttribute('aria-invalid')).toBe('true')
    expect((screen.getByRole('button', { name: 'Créer' }) as HTMLButtonElement).disabled).toBe(true)
    await act(async () => { fireEvent.submit(champDeLAnnee().closest('form')!) })
    expect(faux.creations).toEqual([])
  })

  // RELECTURE ADVERSE DU 18/12/2026 : seule l'année changée, Échap fermait sans la question — la saisie perdue sans un mot.
  it('levé : l’année seule changée, Échap demande avant de fermer', async () => {
    faux.premiereAnneeTenuePrevue = true
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-03T10:00:00Z'))
    await act(async () => { render(<MemoryRouter initialEntries={['/dossiers?nouveau=1']}><DossiersList /></MemoryRouter>) })
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    try {
      await act(async () => { fireEvent.change(champDeLAnnee(), { target: { value: '2024' } }) })
      await act(async () => { fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }) })
      expect(confirmer).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('dialog')).not.toBeNull()
    } finally {
      confirmer.mockRestore()
    }
  })

  // RELECTURE ADVERSE DU 18/12/2026 : la frappe dans l'année effaçait le refus de la base, contre la règle du SIRET (12/12/2026).
  it('levé : taper dans l’année n’efface pas le refus de la base, qui reste jusqu’au prochain envoi', async () => {
    faux.erreurCreation = { message: 'permission denied' }
    await ouvrirLaFenetre()
    await act(async () => { screen.getByRole('button', { name: 'Créer' }).click() })
    expect(screen.getByText(/permission denied/)).toBeTruthy()
    await act(async () => { fireEvent.change(champDeLAnnee(), { target: { value: '2025' } }) })
    expect(screen.getByText(/permission denied/)).toBeTruthy()
  })

  it('baissé : aucun champ, la fenêtre est celle d’hier', async () => {
    await act(async () => { render(<MemoryRouter initialEntries={['/dossiers?nouveau=1']}><DossiersList /></MemoryRouter>) })
    expect(screen.queryByLabelText('Première année tenue')).toBeNull()
  })

  // PREMIERE-ANNEE-JANV-Q1 (B), tranchée le 25/12/2026 : `PREMIERE_ANNEE_PRECEDENTE_EN_JANVIER_PREVUE` levé. En
  // janvier, au jour de Paris, l'année précédente proposée ; hors janvier, l'année en cours. Le jour fixé par le test, jamais l'horloge.
  async function ouvrirLe(instant: string) {
    faux.premiereAnneeTenuePrevue = true
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(instant))
    await act(async () => { render(<MemoryRouter initialEntries={['/dossiers?nouveau=1']}><DossiersList /></MemoryRouter>) })
    await act(async () => { fireEvent.change(screen.getByLabelText('Nom du client'), { target: { value: 'Cabinet Martin' } }) })
  }
  const aide = () => document.getElementById('premiere-annee-nouveau-dossier-aide')?.textContent ?? ''

  it('baissé, le 31/12 à 23 h 30 UTC (le 1er janvier à Paris) : l’année en cours, la phrase d’hier', async () => {
    await ouvrirLe('2026-12-31T23:30:00Z')
    expect(champDeLAnnee().value).toBe('2027')
    expect(aide()).toBe('Aucun mois de 2027 n’est encore fini : rien n’est réclamé avant la fin de janvier. Si la tenue commence avec 2026, '
      + 'l’exercice qui vient de finir, choisissez 2026.')
  })

  it('levé, le 31/12 à 23 h 30 UTC (le 1er janvier à Paris) : l’année précédente proposée, ce qu’elle réclame dit, et elle part', async () => {
    faux.precedenteEnJanvier = true
    await ouvrirLe('2026-12-31T23:30:00Z')
    expect(champDeLAnnee().value).toBe('2026')
    expect(aide()).toBe('Les relevés des 12 mois de 2026 seront réclamés ; aucun mois de 2027 n’est encore fini. Si la tenue ne commence '
      + 'qu’avec 2027, choisissez 2027 : rien de 2026 ne sera réclamé.')
    await act(async () => { screen.getByRole('button', { name: 'Créer' }).click() })
    expect(faux.creations).toEqual([{ ...LIGNE_D_HIER, premiere_annee_tenue: 2026 }])
  })

  it('levé, le 31/12 à 22 h 59 UTC (23 h 59 à Paris) : encore décembre, l’année en cours', async () => {
    faux.precedenteEnJanvier = true
    await ouvrirLe('2026-12-31T22:59:00Z')
    expect(champDeLAnnee().value).toBe('2026')
    expect(aide()).toContain('Les relevés de chaque mois fini de 2026 seront réclamés : 11 mois à ce jour.')
  })

  it('levé, le 1er février : l’année en cours, comme hier', async () => {
    faux.precedenteEnJanvier = true
    await ouvrirLe('2027-02-01T10:00:00Z')
    expect(champDeLAnnee().value).toBe('2027')
    expect(aide()).toBe('Les relevés de chaque mois fini de 2027 seront réclamés : 1 mois à ce jour. Si la tenue commence en janvier 2028, choisissez 2028.')
  })

  it('levé, la fenêtre restée ouverte du 31 janvier au 1er février : la proposition suit le jour, une saisie tapée reste', async () => {
    faux.precedenteEnJanvier = true
    await ouvrirLe('2027-01-31T22:30:00Z')
    expect(champDeLAnnee().value).toBe('2026')
    vi.setSystemTime(new Date('2027-01-31T23:30:00Z'))
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    expect(champDeLAnnee().value).toBe('2027')
    await act(async () => { fireEvent.change(champDeLAnnee(), { target: { value: '2026' } }) })
    vi.setSystemTime(new Date('2027-02-02T10:00:00Z'))
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    expect(champDeLAnnee().value).toBe('2026')
  })
})

// LE CABINET NEUF (02/12/2026) : son premier jour, aucun dossier. Le tableau de bord disait « Tous les dossiers sont à jour —
// Rien à traiter — beau travail. » : vrai de zéro dossier, mais un vide affirmé comme un état atteint, au chef qui n'a encore
// rien créé. La liste lue en entier et vide dit qu'il n'y a pas encore de dossier, et où en créer un.
describe('DossiersList — un cabinet sans aucun dossier', () => {
  beforeEach(() => { faux.parTable = { dossiers: [] } })

  it('ne dit pas « tous à jour » ni « beau travail » : il dit qu’aucun dossier n’est encore suivi', async () => {
    await act(async () => { render(<MemoryRouter><DossiersList /></MemoryRouter>) })
    expect(await screen.findByText(PRIORITES_SANS_DOSSIER)).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/Tous les dossiers sont à jour|beau travail/)
  })

  // Les tuiles disaient « aucun point ouvert » sous une pastille verte, et « À jour » la sienne, sur zéro dossier : la phrase des
  // priorités, corrigée le 02/12/2026, ne l'était pas pour elles (la relecture du 12/12/2026).
  it('les tuiles « À examiner » et « À jour » : ni pastille verte ni « aucun point ouvert », la phrase des priorités', async () => {
    await act(async () => { render(<MemoryRouter><DossiersList /></MemoryRouter>) })
    await screen.findByText(PRIORITES_SANS_DOSSIER)
    for (const libelle of ['À examiner', 'À jour']) {
      const tuile = [...document.querySelectorAll('.kpi')].find((t) => t.querySelector('.kpi-libelle')?.textContent?.trim() === libelle)!
      expect(tuile.classList.contains('kpi-ok')).toBe(false)
      expect(tuile.querySelector('.kpi-dot')).toBeNull()
      expect(tuile.textContent).toContain(TUILES_SANS_DOSSIER)
    }
    expect(document.body.textContent).not.toMatch(/aucun point ouvert|relevés et cotisations reçus/)
  })

  it('dès un dossier, la phrase du cabinet sans dossier ne se dit plus', async () => {
    faux.parTable = { dossiers: [dossier('alpha', 'Alpha Santé')] }
    await act(async () => { render(<MemoryRouter><DossiersList /></MemoryRouter>) })
    expect(screen.queryByText(PRIORITES_SANS_DOSSIER)).toBeNull()
  })

  // La date du jour, sous le titre : `text-transform: capitalize` mettait une majuscule à chaque mot (« Mercredi 2 Décembre »).
  it('la date du jour : la majuscule au premier mot seul, le mois en minuscules, sans `text-transform`', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-02T10:00:00Z'))
    try {
      await act(async () => { render(<MemoryRouter><DossiersList /></MemoryRouter>) })
      const date = document.querySelector('[data-aujourdhui]') as HTMLElement
      expect(date.textContent).toBe('Mercredi 2 décembre')
      expect(date.style.textTransform).toBe('')
    } finally {
      vi.useRealTimers()
    }
  })
})

// UNE SOURCE ILLISIBLE NE S'AFFIRME PAS (la relecture adverse du tableau de bord, 12/12/2026). Les relevés, les cotisations et les
// exercices refusés tombent du côté qui réclame (un relevé manquant, « aucune ») ; les PIÈCES À VALIDER et les DÉPÔTS refusés
// tombaient du côté qui rassure : « Pièces à valider 0 », « À jour 3 », « Tous les dossiers sont à jour », un badge « à jour » sur
// chaque ligne, « Aucun dépôt ces 12 dernières semaines » — sous un bandeau rendu plus bas, que la démonstration ne fait pas lire.
describe('DossiersList — une lecture refusée des pièces ou des dépôts n’affirme ni zéro ni « à jour »', () => {
  async function afficherSansAlerte() {
    faux.parTable.dossiers = [dossier('alpha', 'Alpha Santé'), dossier('bravo', 'Bravo Cabinet'), dossier('charlie', 'Charlie Soins')]
    faux.parTable.pieces = []
    faux.parTable.lignes_bancaires = [...relevesComplets('alpha'), ...relevesComplets('bravo'), ...relevesComplets('charlie')]
    faux.parTable.cotisations_declarees = ['alpha', 'bravo', 'charlie'].map((d) => ({ dossier_id: d, echeance: `${ANNEE}-12-05` }))
    faux.parTable.exercices_clotures = ['alpha', 'bravo', 'charlie'].map((d) => ({ dossier_id: d, annee: ANNEE - 1 }))
    faux.parTable.exercices_valides = []
    await act(async () => { render(<MemoryRouter><DossiersList /></MemoryRouter>) })
  }

  it('témoin : tout lu, le cabinet est à jour et le dit', async () => {
    await afficherSansAlerte()
    expect(valeurTuile('Pièces à valider')).toBe('0')
    expect(valeurTuile('À jour')).toBe('3')
    expect(screen.getByText('Tous les dossiers sont à jour')).toBeTruthy()
    expect(screen.getByText(/Aucun dépôt ces 12 dernières semaines/)).toBeTruthy()
  })

  it('les pièces à valider refusées : ni « 0 », ni « À jour », ni « tous à jour », ni badge « à jour »', async () => {
    faux.refus['pieces|dossier_id'] = 'permission denied'
    await afficherSansAlerte()
    expect(valeurTuile('Pièces à valider')).toBe('—')
    expect(valeurTuile('À examiner')).toBe('—')
    expect(valeurTuile('À jour')).toBe('—')
    expect(screen.queryByText('Tous les dossiers sont à jour')).toBeNull()
    expect(screen.queryByText('Aucun dossier ne demande d’intervention.')).toBeNull()
    expect(screen.getByText(/n’ont pas pu être lus en entier/)).toBeTruthy()
    const badgesPieces = [...document.querySelectorAll('tbody tr td:nth-child(2) .badge')].map((b) => b.textContent)
    expect(badgesPieces).toEqual(['non lues', 'non lues', 'non lues'])
    // Le bandeau des indicateurs reste.
    expect(screen.getByText(/Certains indicateurs/)).toBeTruthy()
  })

  it('les dépôts récents refusés : ni « aucun dépôt », ni « stable cette semaine », ni courbe', async () => {
    faux.refus['pieces|dossier_id, nom_fichier, created_at, statut'] = 'permission denied'
    await afficherSansAlerte()
    expect(screen.queryByText(/Aucun dépôt ces 12 dernières semaines/)).toBeNull()
    expect(screen.queryByText('stable cette semaine')).toBeNull()
    expect(screen.queryByText(/dépôt cette semaine|dépôts cette semaine/)).toBeNull()
    expect(screen.getByText(/Les derniers dépôts n’ont pas pu être lus en entier/)).toBeTruthy()
    // Les pièces à valider, elles, sont lues : leur tuile se dit.
    expect(valeurTuile('Pièces à valider')).toBe('0')
  })
})

// LE DOSSIER DU CABINET NE COMPTE PAS D'UNE LECTURE PARTIELLE (relecture adverse du câblage, 12/12/2026) : les lignes des clients
// taisent leur badge de pièces quand les pièces à valider n'ont pas été lues en entier ; la carte « Mon cabinet » disait encore
// « 1 pièce à valider », un compte tiré d'une lecture tronquée, donc peut-être faux.
describe('DossiersList — la carte « Mon cabinet » ne compte pas sur des pièces lues en partie', () => {
  async function afficherAvecLeCabinet() {
    faux.parTable.dossiers = [dossier('alpha', 'Alpha Santé'), dossier('cab', 'Cabinet Martin')]
    faux.parTable.cabinets = [{ id: 'cabinet-de-test', dossier_du_cabinet: 'cab' }]
    faux.parTable.pieces = [{ dossier_id: 'cab', nom_fichier: 'f.pdf', created_at: `${ANNEE}-09-01T08:00:00Z`, statut: 'a_valider' }]
    faux.parTable.lignes_bancaires = [...relevesComplets('alpha'), ...relevesComplets('cab')]
    faux.parTable.cotisations_declarees = ['alpha', 'cab'].map((d) => ({ dossier_id: d, echeance: `${ANNEE}-12-05` }))
    faux.parTable.exercices_clotures = ['alpha', 'cab'].map((d) => ({ dossier_id: d, annee: ANNEE - 1 }))
    faux.parTable.exercices_valides = []
    await act(async () => { render(<MemoryRouter><DossiersList /></MemoryRouter>) })
  }
  afterEach(() => { delete faux.parTable.cabinets })

  it('témoin : lues en entier, la pièce du cabinet se dit', async () => {
    await afficherAvecLeCabinet()
    expect(screen.getByText('1 pièce à valider')).toBeTruthy()
  })

  it('lues en partie : aucun compte sur la carte du cabinet', async () => {
    faux.compteEnPlus['pieces|dossier_id'] = 5
    await afficherAvecLeCabinet()
    expect(valeurTuile('Pièces à valider')).toBe('—')
    expect(screen.queryByText(/pièces? à valider$/)).toBeNull()
  })
})

// UN MOIS MANQUANT MASQUÉ PAR LE MOIS EN COURS (la relecture adverse du tableau de bord, 12/12/2026). Les mois « présents » se
// comptaient sur TOUTE l'année lue, mois en cours compris, et la jauge se remplissait par position : un relevé de mars absent,
// compensé par une ligne du mois en cours, laissait « 11/11 mois », le dossier « à jour », et la jauge pleine.
describe('DossiersList — un mois écoulé sans relevé se voit, même si le mois en cours en porte un', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 12, 10, 0))
  })
  afterEach(() => { vi.useRealTimers() })

  it('mars absent, décembre présent : 10/11 mois, un relevé manquant, la jauge creuse en mars', async () => {
    faux.parTable.dossiers = [dossier('alpha', 'Alpha Santé')]
    faux.parTable.pieces = []
    faux.parTable.lignes_bancaires = [1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12]
      .map((m) => ({ dossier_id: 'alpha', date: `2026-${String(m).padStart(2, '0')}-05` }))
    faux.parTable.cotisations_declarees = [{ dossier_id: 'alpha', echeance: '2026-02-05' }]
    faux.parTable.exercices_clotures = [{ dossier_id: 'alpha', annee: 2025 }]
    faux.parTable.exercices_valides = []
    await act(async () => { render(<MemoryRouter><DossiersList /></MemoryRouter>) })

    expect(document.querySelector('tbody .jauge-legende')?.textContent).toBe('10/11 mois')
    const segments = [...document.querySelectorAll('tbody .jauge-segment')].map((s) => s.classList.contains('ok'))
    expect(segments).toEqual([true, true, false, true, true, true, true, true, true, true, true])
    expect(valeurTuile('À examiner')).toBe('1')
    expect(screen.getByText('1 relevé manquant')).toBeTruthy()
  })
})

// LA LISTE DES DOSSIERS ILLISIBLE (la relecture adverse du 12/12/2026) : rien ne s'affiche sous la panne, et la phrase disait
// pourtant « Des clients peuvent manquer ci-dessous », dans une parenthèse qui en contenait une autre.
describe('DossiersList — la liste des dossiers refusée se dit sans renvoyer à une liste absente', () => {
  it('ni « ci-dessous », ni parenthèse dans la parenthèse ; aucune tuile', async () => {
    faux.refus['dossiers|*'] = 'permission denied'
    faux.parTable.dossiers = [dossier('alpha', 'Alpha Santé')]
    await act(async () => { render(<MemoryRouter><DossiersList /></MemoryRouter>) })
    const panne = screen.getByText(/Données indisponibles/)
    // Le refus se dit en français, par son code seul : jamais le message du moteur (lireTout, 12/12/2026).
    expect(panne.textContent).toContain('la base n’a pas rendu la suite de la liste, code inconnu')
    expect(panne.textContent).not.toContain('permission denied')
    expect(panne.textContent).not.toMatch(/ci-dessous/)
    expect(panne.textContent).not.toMatch(/\([^)]*\(/)
    expect(document.querySelector('.kpi')).toBeNull()
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeTruthy()
  })
})

// UN CABINET DE PLUS DE CINQ CENTS DOSSIERS (la relecture adverse du 12/12/2026) : la liste se lit par tranches jusqu'au total
// annoncé, et chaque compte porte sur elle entière — aucun dossier perdu à la coupure d'une tranche.
describe('DossiersList — 501 dossiers : lus en entier, comptés en entier', () => {
  it('« Dossiers suivis », le sous-titre et les lignes disent 501', async () => {
    faux.parTable.dossiers = Array.from({ length: 501 }, (_, i) => dossier(`d${String(i).padStart(3, '0')}`, `Dossier ${String(i).padStart(3, '0')}`))
    faux.parTable.pieces = [{ dossier_id: 'd500', nom_fichier: 'f.pdf', created_at: `${ANNEE}-01-03T08:00:00Z`, statut: 'a_valider' }]
    faux.parTable.lignes_bancaires = []
    faux.parTable.cotisations_declarees = []
    faux.parTable.exercices_clotures = []
    faux.parTable.exercices_valides = []
    await act(async () => { render(<MemoryRouter><DossiersList /></MemoryRouter>) })
    expect(valeurTuile('Dossiers suivis')).toBe('501')
    expect(valeurTuile('Pièces à valider')).toBe('1')
    expect(nomsDeLaListe()).toHaveLength(501)
    expect(screen.getByText('501 dossiers')).toBeTruthy()
    expect(screen.queryByText(/Données indisponibles/)).toBeNull()
  })
})

// Les deux blocs qui suivent jouent au 15/12/2026 (24/12/2026, le parcours du cabinet rejoué en janvier 2027) : à l'heure de la
// machine, ils échouaient chaque mois de janvier, où ni les cotisations ni les relevés de l'année qui commence ne se réclament encore
// (JANV-Q5, COTIS-1ERJANV-Q1) — Bravo, sans cotisations, ne menait plus à Cotisations. Leur année et leurs relevés suivent ce jour.
const ANNEE_DU_TRI = 2026
function relevesDuTri(dossierId: string) {
  return Array.from({ length: 11 }, (_, i) => ({ dossier_id: dossierId, date: `${ANNEE_DU_TRI}-${String(i + 1).padStart(2, '0')}-05` }))
}

// LE TABLEAU « TOUS LES DOSSIERS » SE TRIE PAR UN CLIC SUR L'EN-TÊTE (la relecture du 12/12/2026, lib/triDesTableaux.ts) : l'ordre
// habituel d'abord (en alerte, puis par nom), puis chaque colonne dans les deux sens, les vides en fin ; un tri n'ordonne que les
// lignes, jamais une tuile ; une colonne non lue ne se trie pas comme un zéro.
describe('DossiersList — le tableau des dossiers se trie par un clic sur l’en-tête', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-15T10:00:00Z'))
  })
  afterEach(() => { vi.useRealTimers() })

  async function afficherQuatre() {
    faux.parTable.dossiers = [dossier('alpha', 'Alpha Santé'), dossier('bravo', 'Bravo Cabinet'), dossier('charlie', 'Charlie Soins'), dossier('delta', 'Delta Kiné')]
    faux.parTable.pieces = [
      ...Array.from({ length: 3 }, () => ({ dossier_id: 'charlie', nom_fichier: 'c.pdf', created_at: `${ANNEE_DU_TRI}-01-03T08:00:00Z`, statut: 'a_valider' })),
      { dossier_id: 'bravo', nom_fichier: 'b.pdf', created_at: `${ANNEE_DU_TRI}-01-03T08:00:00Z`, statut: 'a_valider' },
    ]
    faux.parTable.lignes_bancaires = ['alpha', 'bravo', 'charlie', 'delta'].flatMap((d) => relevesDuTri(d))
    faux.parTable.cotisations_declarees = ['alpha', 'bravo', 'charlie', 'delta'].map((d) => ({ dossier_id: d, echeance: `${ANNEE_DU_TRI}-12-05` }))
    faux.parTable.exercices_clotures = ['alpha', 'bravo', 'charlie', 'delta'].map((d) => ({ dossier_id: d, annee: ANNEE_DU_TRI - 1 }))
    faux.parTable.exercices_valides = []
    await act(async () => { render(<MemoryRouter><DossiersList /></MemoryRouter>) })
  }
  const enTete = (nom: string) => screen.getByRole('button', { name: nom })

  it('l’ordre habituel, puis croissant, décroissant et retour ; les tuiles ne bougent pas', async () => {
    await afficherQuatre()
    // Habituel : en alerte d'abord (Bravo, Charlie), puis par nom.
    expect(nomsDeLaListe()).toEqual(['Bravo Cabinet', 'Charlie Soins', 'Alpha Santé', 'Delta Kiné'])
    await act(async () => { fireEvent.click(enTete('Pièces')) })
    expect(nomsDeLaListe()).toEqual(['Alpha Santé', 'Delta Kiné', 'Bravo Cabinet', 'Charlie Soins'])
    expect(enTete('Pièces').closest('th')?.getAttribute('aria-sort')).toBe('ascending')
    await act(async () => { fireEvent.click(enTete('Pièces')) })
    // Décroissant, et stable à égalité sur l'ordre habituel (Alpha avant Delta).
    expect(nomsDeLaListe()).toEqual(['Charlie Soins', 'Bravo Cabinet', 'Alpha Santé', 'Delta Kiné'])
    await act(async () => { fireEvent.click(enTete('Pièces')) })
    expect(nomsDeLaListe()).toEqual(['Bravo Cabinet', 'Charlie Soins', 'Alpha Santé', 'Delta Kiné'])
    await act(async () => { fireEvent.click(enTete('Dossier')); fireEvent.click(enTete('Dossier')) })
    expect(nomsDeLaListe()).toEqual(['Delta Kiné', 'Charlie Soins', 'Bravo Cabinet', 'Alpha Santé'])
    expect(valeurTuile('À examiner')).toBe('2')
    expect(valeurTuile('À jour')).toBe('2')
    expect(valeurTuile('Pièces à valider')).toBe('4')
    expect(screen.getByText('4 dossiers')).toBeTruthy()
  })

  // Toutes les valeurs de la colonne sont vides (la source est lue ou non pour tout le cabinet) : rien ne remonte ni ne descend.
  it('une colonne non lue ne se trie pas comme un zéro : l’ordre habituel tient dans les deux sens', async () => {
    faux.refus['pieces|dossier_id'] = 'permission denied'
    await afficherQuatre()
    const habituel = nomsDeLaListe()
    await act(async () => { fireEvent.click(enTete('Pièces')) })
    expect(nomsDeLaListe()).toEqual(habituel)
    await act(async () => { fireEvent.click(enTete('Pièces')) })
    expect(nomsDeLaListe()).toEqual(habituel)
  })

  it('les cotisations : « aucune » d’abord en croissant ; la recherche se trie aussi', async () => {
    await afficherQuatre()
    cleanup()
    faux.parTable.cotisations_declarees = [{ dossier_id: 'alpha', echeance: `${ANNEE_DU_TRI}-12-05` }, { dossier_id: 'charlie', echeance: `${ANNEE_DU_TRI}-12-05` }]
    await act(async () => { render(<MemoryRouter><DossiersList /></MemoryRouter>) })
    await act(async () => { fireEvent.click(enTete(`Cotisations ${ANNEE_DU_TRI}`)) })
    expect(nomsDeLaListe()).toEqual(['Bravo Cabinet', 'Delta Kiné', 'Charlie Soins', 'Alpha Santé'])
    await act(async () => { fireEvent.change(screen.getByPlaceholderText(/Rechercher un dossier/), { target: { value: 'a' } }) })
    expect(nomsDeLaListe()[0]).toBe('Bravo Cabinet')
  })
})

// OÙ MÈNE UNE LIGNE DES PRIORITÉS (la relecture du 12/12/2026) : là où sa phrase se règle. « N pièces à valider » menait à la Vue
// d'ensemble ; une seule raison mène à son onglet, plusieurs à la Vue d'ensemble, qui les dit toutes.
describe('DossiersList — une ligne des priorités mène là où sa phrase se règle', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-15T10:00:00Z'))
  })
  afterEach(() => { vi.useRealTimers() })

  it('pièces seules → Justificatifs ; cotisations seules → Cotisations ; relevés → Vue d’ensemble ; plusieurs → Vue d’ensemble', async () => {
    faux.parTable.dossiers = [dossier('alpha', 'Alpha Santé'), dossier('bravo', 'Bravo Cabinet'), dossier('charlie', 'Charlie Soins'), dossier('delta', 'Delta Kiné')]
    faux.parTable.pieces = [
      { dossier_id: 'alpha', nom_fichier: 'a.pdf', created_at: `${ANNEE_DU_TRI}-01-03T08:00:00Z`, statut: 'a_valider' },
      { dossier_id: 'delta', nom_fichier: 'd.pdf', created_at: `${ANNEE_DU_TRI}-01-03T08:00:00Z`, statut: 'a_valider' },
    ]
    // Charlie : un relevé de l'an dernier seulement (l'exercice précédent, non clos, réclamé) ; les autres complets.
    faux.parTable.lignes_bancaires = [...relevesDuTri('alpha'), ...relevesDuTri('bravo'), ...relevesDuTri('charlie'), ...relevesDuTri('delta')]
    // Bravo et Delta sans cotisations.
    faux.parTable.cotisations_declarees = [{ dossier_id: 'alpha', echeance: `${ANNEE_DU_TRI}-12-05` }, { dossier_id: 'charlie', echeance: `${ANNEE_DU_TRI}-12-05` }]
    faux.parTable.exercices_clotures = ['alpha', 'bravo', 'delta'].map((d) => ({ dossier_id: d, annee: ANNEE_DU_TRI - 1 }))
    faux.parTable.exercices_valides = []
    await act(async () => { render(<MemoryRouter><DossiersList /><SondeDeLAdresse /></MemoryRouter>) })
    const cible = (nom: string) => [...document.querySelectorAll('.ligne-priorite')]
      .find((l) => l.querySelector('.ligne-priorite-nom')?.textContent === nom)?.getAttribute('href')
    expect(cible('Alpha Santé')).toBe('/dossiers/alpha/pieces')
    // nl-15#1 : le lien des pièces porte sa demande (« À valider », tous les exercices), que Justificatifs prend ; les autres, rien.
    const lien = (nom: string) => [...document.querySelectorAll<HTMLAnchorElement>('.ligne-priorite')]
      .find((l) => l.querySelector('.ligne-priorite-nom')?.textContent === nom)!
    await act(async () => { fireEvent.click(lien('Alpha Santé')) })
    expect(adresse.etat).toEqual({ piecesAValider: true })
    await act(async () => { fireEvent.click(lien('Bravo Cabinet')) })
    expect(adresse.etat).toBeNull()
    expect(cible('Bravo Cabinet')).toBe('/dossiers/bravo/cotisations')
    expect(cible('Charlie Soins')).toBe('/dossiers/charlie/checklist')
    expect(cible('Delta Kiné')).toBe('/dossiers/delta/checklist')
  })
})

// AU 1ER JANVIER, LES COTISATIONS DE L'ANNÉE QUI COMMENCE (COTIS-1ERJANV-Q1 (B), réponse du cabinet du 14/12/2026 ; le constat de la
// relecture du 12/12/2026 : chaque dossier passait « À examiner » sous « cotisations 2027 absentes »). La borne des relevés : tant que
// 2026 n'est pas clos, ses cotisations se réclament ; une fois clos, celles de 2027. Le faux client n'applique pas le filtre de date :
// le jeu d'essai est ce que la base rendrait sous `echeance >= 2026-01-01`.
describe('DossiersList — le 2 janvier, les cotisations de l’exercice encore ouvert (COTIS-1ERJANV-Q1)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2027, 0, 2, 10, 0))
  })
  afterEach(() => { vi.useRealTimers() })

  function jeu() {
    faux.parTable.dossiers = [dossier('alpha', 'Alpha Santé'), dossier('bravo', 'Bravo Cabinet')]
    faux.parTable.pieces = []
    faux.parTable.lignes_bancaires = ['alpha', 'bravo'].flatMap((d) => Array.from({ length: 12 }, (_, i) => ({
      dossier_id: d, date: `2026-${String(i + 1).padStart(2, '0')}-05`,
    })))
    faux.parTable.cotisations_declarees = ['alpha', 'bravo'].map((d) => ({ dossier_id: d, echeance: '2026-12-05' }))
    faux.parTable.exercices_clotures = []
    faux.parTable.exercices_valides = []
  }

  it('2026 encore ouvert : ses cotisations se réclament, et les dossiers à jour en 2026 restent à jour', async () => {
    jeu()
    await act(async () => { render(<MemoryRouter><DossiersList /></MemoryRouter>) })
    expect(valeurTuile('À examiner')).toBe('0')
    expect(valeurTuile('À jour')).toBe('2')
    expect(screen.queryByText(/cotisations 202[67] absentes/)).toBeNull()
    expect(screen.queryByText(/relevés? 2026 manquants?/)).toBeNull()
  })

  // JANV-Q5 : l'année qui commence ne se réclame qu'après son premier mois (jour de Paris), la règle de la Vue d'ensemble et du
  // client. Le 2 et le 31 janvier, un dossier dont 2026 est clos n'a rien à réclamer ; dès le 1er février, ses cotisations de 2027.
  it('2026 clos pour un dossier, le 2 janvier : ses cotisations de 2027 ne se réclament pas encore (JANV-Q5)', async () => {
    jeu()
    faux.parTable.exercices_clotures = [{ dossier_id: 'alpha', annee: 2026 }]
    await act(async () => { render(<MemoryRouter><DossiersList /></MemoryRouter>) })
    expect(valeurTuile('À examiner')).toBe('0')
    expect(screen.queryByText(/cotisations 202[67] absentes/)).toBeNull()
    expect(screen.getAllByText('pas encore réclamées')).toHaveLength(1)
  })

  it('le 31 janvier à 22 h à Paris : toujours rien ; le 1er février à 0 h 30 : « cotisations 2027 absentes », à lui seul', async () => {
    vi.setSystemTime(new Date('2027-01-31T21:00:00Z'))
    jeu()
    faux.parTable.exercices_clotures = [{ dossier_id: 'alpha', annee: 2026 }]
    const { unmount } = await act(async () => render(<MemoryRouter><DossiersList /></MemoryRouter>))
    expect(screen.queryByText(/cotisations 202[67] absentes/)).toBeNull()
    unmount()
    vi.setSystemTime(new Date('2027-01-31T23:30:00Z'))
    await act(async () => { render(<MemoryRouter><DossiersList /></MemoryRouter>) })
    expect(screen.getAllByText('cotisations 2027 absentes')).toHaveLength(1)
    expect(screen.queryAllByText('pas encore réclamées')).toHaveLength(0)
  })

  it('2026 encore ouvert sans échéance de 2026 : « cotisations 2026 absentes »', async () => {
    jeu()
    faux.parTable.cotisations_declarees = [{ dossier_id: 'alpha', echeance: '2026-12-05' }]
    await act(async () => { render(<MemoryRouter><DossiersList /></MemoryRouter>) })
    expect(valeurTuile('À examiner')).toBe('1')
    expect(screen.getAllByText('cotisations 2026 absentes')).toHaveLength(1)
  })
})

// CABNEUF-Q3 (19/12/2026) : la carte « Premiers pas » d'un cabinet sans dossier — lue en entier et vide seulement, au chef seul.
describe('DossiersList — « Premiers pas » d’un cabinet sans dossier', () => {
  beforeEach(() => { faux.parTable = { dossiers: [] }; faux.signaux = 0 })
  afterEach(() => { compteDuTest.estChef = true })
  const monter = () => act(async () => { render(<MemoryRouter initialEntries={['/dossiers']}><DossiersList /></MemoryRouter>) })

  it('sans dossier : la carte, en tête, avec ses trois liens vers les écrans existants', async () => {
    await monter()
    const carte = document.querySelector('[data-premiers-pas]')!
    expect(carte.textContent).toContain('Premiers pas')
    const liens = Array.from(carte.querySelectorAll('a')).map((a) => [a.textContent, a.getAttribute('href')])
    expect(liens).toEqual([['Apparence du cabinet', '/apparence'], ['Équipe', '/equipe'], ['Nouveau dossier', '/dossiers?nouveau=1']])
    // En tête : avant les tuiles.
    expect(carte.compareDocumentPosition(document.querySelector('.bento')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('avec un dossier : aucune carte', async () => {
    faux.parTable = { dossiers: [dossier('alpha', 'Alpha Santé')] }
    await monter()
    expect(document.querySelector('[data-premiers-pas]')).toBeNull()
  })

  // Relecture adverse du 19/12/2026 : la liste des clients exclut le dossier du cabinet (LM1) ; un cabinet qui n'avait que le sien
  // s'entendait dire qu'il n'avait « pas encore de dossier », sous sa carte « Mon cabinet ».
  it('avec son seul dossier du cabinet : aucune carte', async () => {
    faux.parTable = { dossiers: [dossier('cab', 'Cabinet Martin')], cabinets: [{ id: 'cabinet-de-test', dossier_du_cabinet: 'cab' }] }
    await monter()
    expect(screen.getAllByText('Cabinet Martin').length).toBeGreaterThan(0)
    expect(document.querySelector('[data-premiers-pas]')).toBeNull()
  })

  it('sur une lecture refusée ou partielle : aucune carte (jamais « aucun dossier » d’une liste qu’on n’a pas lue)', async () => {
    faux.refus = { 'dossiers|*': 'panne' }
    await monter()
    expect(document.querySelector('[data-premiers-pas]')).toBeNull()
    cleanup()
    faux.refus = {}
    faux.compteEnPlus = { 'dossiers|*': 5 }
    await monter()
    expect(document.querySelector('[data-premiers-pas]')).toBeNull()
  })

  it('un membre de l’équipe qui n’est pas chef : aucune carte, ses liens ne lui sont pas offerts', async () => {
    compteDuTest.estChef = false
    await monter()
    expect(document.querySelector('[data-premiers-pas]')).toBeNull()
  })
})

// CABNEUF-Q4 (19/12/2026) : sous le champ « première année tenue » de la création, ce que le choix réclame.
// Le jour est FIXÉ (24/12/2026) : lu à l'heure de la machine, le cas d'hier échouait chaque mois de janvier — aucun mois fini, donc
// ni « chaque mois fini de » ni « choisissez l'année suivante » (le parcours du cabinet rejoué en janvier 2027).
describe('DossiersList — la phrase sous « Première année tenue » à la création', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T10:00:00Z'))
    faux.parTable = { dossiers: [] }
    faux.premiereAnneeTenuePrevue = true
  })
  afterEach(() => { vi.useRealTimers() })

  it('en janvier : 2027 proposée, la phrase dit qu’aucun mois n’est fini et nomme 2026, l’exercice qui vient de finir', async () => {
    vi.setSystemTime(new Date('2027-01-05T09:00:00Z'))
    await act(async () => { render(<MemoryRouter initialEntries={['/dossiers?nouveau=1']}><DossiersList /></MemoryRouter>) })
    const champ = screen.getByLabelText('Première année tenue') as HTMLInputElement
    expect(champ.value).toBe('2027')
    const aide = () => document.getElementById('premiere-annee-nouveau-dossier-aide')!.textContent!
    expect(aide()).toContain('Aucun mois de 2027 n’est encore fini')
    expect(aide()).toContain('choisissez 2026')
    expect(aide()).not.toContain('2028')
    fireEvent.change(champ, { target: { value: '2026' } })
    expect(aide()).toBe('Les relevés des 12 mois de 2026 seront réclamés ; aucun mois de 2027 n’est encore fini.')
  })

  it('l’année en cours proposée d’emblée, et la phrase dit les mois finis réclamés, accordés, suivant la saisie', async () => {
    await act(async () => { render(<MemoryRouter initialEntries={['/dossiers?nouveau=1']}><DossiersList /></MemoryRouter>) })
    const champ = screen.getByLabelText('Première année tenue') as HTMLInputElement
    const { annee, moisEcoules } = anneeEtMoisEcoules()
    expect(champ.value).toBe(String(annee))
    const aide = () => document.getElementById('premiere-annee-nouveau-dossier-aide')!.textContent!
    expect(aide()).toContain(`chaque mois fini de ${annee}`)
    expect(aide()).toContain(`choisissez ${annee + 1}`)
    if (moisEcoules >= 2) expect(aide()).toContain(`${moisEcoules} mois à ce jour`)
    fireEvent.change(champ, { target: { value: String(annee + 1) } })
    // CABNEUF-Q5 : une tenue qui commence l'an prochain ne réclame rien avant, l'exercice en cours compris.
    expect(aide()).toContain(`Rien ne sera réclamé avant janvier ${annee + 1}`)
    fireEvent.change(champ, { target: { value: '' } })
    expect(aide()).toContain('non dite')
  })
})
