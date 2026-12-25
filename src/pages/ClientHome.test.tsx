import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LIGNE_DES_PAGES_SOUS_LA_PHOTO } from '../lib/consigneDesPages'
import ClientHome from './ClientHome'
import type { ResultatDepot } from '../lib/depot'
import { typo } from '../lib/typographie'
import { champDeFichierAuClavier } from '../test/champDeFichier'

// L'ÉCRAN OÙ LA BONNE NOUVELLE FABRIQUÉE COÛTAIT LE PLUS CHER, et le premier écran CLIENT à
// recevoir un test de rendu.
//
// Au passage d'une année, « ce qu'il reste à envoyer » repartait à zéro : `moisEcoules` vaut 0 le
// 1er janvier et cet écran ne connaissait que l'année EN COURS, donc il annonçait « Relevés
// bancaires 2027 » avec RIEN à envoyer pendant que les douze mois de 2026 étaient dus. Personne ne
// va vérifier une bonne nouvelle — et le client, lui, n'a aucun autre endroit où la démentir.
//
// CE QUE CE TEST GARDE, ET QU'AUCUN TEST DE `src/lib` NE PEUT GARDER : le CÂBLAGE.
// `exercicesAReclamer` est juste et couvert par ses propres mutations ; ce qui se joue ici est que
// cet écran-ci lise vraiment `exercices_clotures` et en tienne compte, et qu'il le fasse avec la
// MÊME année que son compte de mois (l'appariement qui avait déjà divergé une fois).
const faux = vi.hoisted(() => ({
  parTable: {} as Record<string, unknown[]>,
  refusees: new Set<string>(),
  // Les dépôts partis par la prise de photo — chacun un envoi, une lecture FACTURÉE, une pièce —, la porte qui retient
  // leur réponse, et ce qu'ils rendent.
  depots: 0,
  porteDepot: null as Promise<void> | null,
  resultatDepot: { statut: 'ok', cible: { type: 'piece', id: 'p-nouvelle' } } as ResultatDepot,
  depotReel: false,
  // La société affichée : changée pendant un envoi par le test de la photo (relecture de « Mes pièces », 12/12/2026, A2).
  dossierActif: 'dossier-de-test',
}))

// Le pipeline du dépôt (empreinte, envoi, lecture, insertion) est gardé par ses propres tests : on compte ici ce que
// l'écran lui DEMANDE.
// `depotReel` y substitue le VRAI dépôt : les bornes du seau des pièces (ligne 22.6) se jugent avant tout envoi.
vi.mock('../lib/depot', async (importOriginal) => {
  const reel = await importOriginal<typeof import('../lib/depot')>()
  return {
    deposerFichier: async (...args: Parameters<typeof reel.deposerFichier>) => {
      faux.depots += 1
      if (faux.depotReel) return reel.deposerFichier(...args)
      await faux.porteDepot
      return faux.resultatDepot
    },
  }
})

// La couverture se charge DANS la fabrique, une fois, au montage du faux client : chargée dans `rpc`, elle se transformait
// pendant le premier test qui la demandait, et sous la charge de la barrière ce chargement mangeait l'attente des
// `findByText` jusqu'au délai du test.
vi.mock('../lib/supabase', async () => {
  const { couvertureDe } = await import('../test/couvertureDuReleve')
  return {
    supabase: {
      from: (table: string) => {
        const chaine: Record<string, unknown> = {}
        let debut = 0
        let fin = Number.MAX_SAFE_INTEGER
        Object.assign(chaine, {
          select: () => chaine,
          eq: () => chaine,
          or: () => chaine,
          order: () => chaine,
          range: (d: number, f: number) => { debut = d; fin = f; return chaine },
          maybeSingle: () => Promise.resolve({ data: (faux.parTable[table] ?? [])[0] ?? null, error: null }),
          then: (suite: (r: { data: unknown[] | null; error: { message: string } | null; count: number }) => unknown) => {
            if (faux.refusees.has(table)) {
              return Promise.resolve({ data: null, error: { message: 'permission denied' }, count: 0 }).then(suite)
            }
            const toutes = faux.parTable[table] ?? []
            return Promise.resolve({
              data: toutes.slice(debut, debut + (fin - debut + 1)),
              error: null,
              count: toutes.length,
            }).then(suite)
          },
        })
        return chaine
      },
      // La couverture du relevé (espace client, étape P7) : déduite des mêmes mouvements, refusée avec eux — ce fichier vaut
      // drapeau levé comme baissé (`COUVERTURE_EXPORTEE`, voir src/test/couvertureDuReleve.ts).
      // Et les pièces jointes écartées (ligne 22.94), que l'accueil lit à part : aucune, lue en entier — ce fichier n'est pas celui de
      // la ligne qui les signale (ClientHome.ecartees.test.tsx), et rien d'autre ne dépend de cette lecture.
      rpc: async (nom: string) => {
        if (nom === 'pieces_jointes_ecartees_du_client') return { data: [], error: null }
        // B6c (297) : l'accueil relit la case « Dossier » ; l'accès de ces essais la porte, comme chaque accès de la production.
        if (nom === 'droits_sur_le_dossier') return { data: { dossier: true }, error: null }
        if (nom !== 'couverture_du_releve') return { data: null, error: { message: `fonction inattendue : ${nom}` } }
        if (faux.refusees.has('lignes_bancaires')) return { data: null, error: { message: 'permission denied' } }
        return { data: couvertureDe(faux.parTable.lignes_bancaires ?? []), error: null }
      },
    },
  }
})

// Monter un `AuthProvider` complet ferait dépendre ce test d'une session Supabase — même doublure
// que `PiecesTab` (voir CLAUDE.md, « deux doublures à connaître »).
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ dossierActifId: faux.dossierActif, prenom: null, mesSocietes: [] }),
}))

function poser(o: {
  lignes?: { id: string; date: string }[]
  clotures?: { annee: number }[]
  clotureRefusee?: boolean
} = {}) {
  faux.parTable = {
    dossiers: [{ id: 'dossier-de-test', nom: 'Dossier de test' }],
    pieces: [],
    documents_divers: [],
    lignes_bancaires: o.lignes ?? [],
    cotisations_declarees: [],
    exercices_clotures: o.clotures ?? [],
  }
  faux.refusees = new Set(o.clotureRefusee ? ['exercices_clotures'] : [])
}

function monter() {
  return render(<MemoryRouter><ClientHome /></MemoryRouter>)
}

describe('ClientHome — au 1er janvier, l’exercice révolu reste réclamé', () => {
  // L'HORLOGE EST FIXÉE, et c'est ce qui décide de ce que ce test garde : le défaut ne se voit qu'au
  // passage d'une année, donc lu sur l'heure courante il serait vert par hasard onze mois sur douze.
  // Seul `Date` est feint — geler les minuteurs ferait expirer chaque `findByText` (voir
  // ChecklistTab.test.tsx).
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2027-01-05T09:00:00Z')) })
  afterEach(() => { vi.useRealTimers() })

  it('RÉCLAME 2026 EN ENTIER alors qu’aucun mois de 2027 n’est écoulé', async () => {
    poser()
    monter()

    expect(await screen.findByText('Relevés bancaires 2026')).toBeTruthy()
    expect(screen.getByText(/Mois manquants : janvier, février, mars/)).toBeTruthy()
    // Garde d'APPARIEMENT : l'année de l'exercice en cours et son compte de mois viennent du même
    // instant. C'est l'écart entre les deux qui produisait « 2026 » et « rien à envoyer ».
    expect(screen.getByText('Relevés bancaires 2027')).toBeTruthy()
    expect(screen.getByText('Aucun mois encore terminé cette année')).toBeTruthy()
  })

  it('CESSE de réclamer 2026 une fois la clôture cochée par le cabinet', async () => {
    poser({ clotures: [{ annee: 2026 }] })
    monter()

    // Garde SYMÉTRIQUE d'abord : sans elle, « 2026 a disparu » serait satisfait par un écran vide.
    expect(await screen.findByText('Relevés bancaires 2027')).toBeTruthy()
    expect(screen.queryAllByText('Relevés bancaires 2026')).toHaveLength(0)
  })

  it('NE MONTRE PAS un exercice révolu qui n’a plus rien à envoyer', async () => {
    // Douze relevés pour 2026 : le point est satisfait, donc il n'apprend rien et disparaît. Sans ce
    // filtre, un client à jour lirait SIX points pour s'entendre dire qu'il ne reste rien.
    poser({
      lignes: Array.from({ length: 12 }, (_, i) => ({ id: `l${i}`, date: `2026-${String(i + 1).padStart(2, '0')}-15` })),
    })
    monter()

    expect(await screen.findByText('Relevés bancaires 2027')).toBeTruthy()
    expect(screen.queryAllByText('Relevés bancaires 2026')).toHaveLength(0)
  })

  it('CONTINUE de réclamer quand la liste des clôtures est illisible, ET LE DIT', async () => {
    // L'échec tombe du côté qui demande un document de trop, jamais du côté qui se tait : cesser de
    // réclamer sur une panne est indiscernable d'un dossier à jour.
    poser({ clotureRefusee: true })
    monter()

    expect(await screen.findByText('Relevés bancaires 2026')).toBeTruthy()
    // Registre CLIENT : on ne lui sert ni le mot « exercice » ni un motif technique.
    expect(screen.getByText(/déjà clôturée par ton cabinet/)).toBeTruthy()
  })

  it('SE TAIT sur les clôtures quand la lecture a réussi', async () => {
    // Garde symétrique : une mise en garde permanente cesse d'être lue.
    poser()
    monter()

    await screen.findByText('Relevés bancaires 2026')
    expect(screen.queryAllByText(/déjà clôturée par ton cabinet/)).toHaveLength(0)
  })
})

// « PRENDRE UNE PHOTO » NE SE PROTÉGEAIT QUE PAR UN ÉTAT (09/10/2026). `disabled={capturing}` ne prend effet qu'au rendu
// suivant, et chaque dépôt partait avec son propre ensemble d'empreintes (`new Set()`) : deux envois du même rendu
// passaient tous deux la vérification en base, et le même reçu entrait deux fois — deux pièces, et deux lectures
// FACTURÉES. `pieces` n'a pas d'index unique sur l'empreinte (voir lib/depot.ts). Le cas à TROIS envois est le seul à
// distinguer un verrou posé dans le `try`.
// JANV-Q4, décision du cabinet du 19/12/2026 : le 1er janvier, l'anneau montrait 25 % pour 2027, ses pièces et ses appels réclamés
// avant d'exister. Ils ne se réclament ni ne se comptent qu'après le premier mois, comme les relevés ; 2026, non clôturé, reste réclamé.
describe('ClientHome — les pièces et les appels de l’année qui commence attendent la fin de janvier (JANV-Q4)', () => {
  afterEach(() => { vi.useRealTimers() })
  const auJour = (instant: string) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(instant)) }

  it('le 1er janvier 2027 (0 h 30 à Paris) : ni « Factures et documents 2027 » ni « Appels de cotisation 2027 », l’anneau sans eux', async () => {
    auJour('2026-12-31T23:30:00Z')
    poser()
    monter()

    expect(await screen.findByText('Relevés bancaires 2026')).toBeTruthy()
    expect(screen.getByText('Appels de cotisation 2026')).toBeTruthy()
    expect(screen.getByText('Factures et documents 2026')).toBeTruthy()
    expect(screen.getByText('Relevés bancaires 2027')).toBeTruthy()
    expect(screen.queryAllByText('Appels de cotisation 2027')).toHaveLength(0)
    expect(screen.queryAllByText('Factures et documents 2027')).toHaveLength(0)
    // Les trois points de 2026 en attente ; le relevé de 2027, sans mois attendu, ne compte pas (JANV-Q6) : zéro sur trois, l'anneau
    // de l'exercice précédent gardé, jamais « 1 sur 4 ».
    expect(screen.getByRole('img', { name: '0 sur 3 points à jour' })).toBeTruthy()
    expect(screen.getByLabelText('Rien d’attendu encore')).toBeTruthy()
    expect(screen.queryAllByText('Rien à envoyer encore pour 2027')).toHaveLength(0)
    // La tuile des cotisations ne dit pas « aucun appel reçu » en alerte : rien n'est encore attendu, comme pour les relevés.
    expect(screen.queryAllByText('aucun appel reçu')).toHaveLength(0)
    expect(screen.getAllByText('rien à envoyer encore')).toHaveLength(2)
    // L'en-tête dit le premier du mois « 1er » (parcours du praticien rejoué au 01/01/2027 : « vendredi 1 janvier »).
    expect(screen.getByText('vendredi 1er janvier')).toBeTruthy()
  })

  it('le 31 janvier 2027 (23 h 30 à Paris), 2026 clôturé : rien de 2027 que son relevé', async () => {
    auJour('2027-01-31T22:30:00Z')
    poser({ clotures: [{ annee: 2026 }] })
    monter()

    expect(await screen.findByText('Relevés bancaires 2027')).toBeTruthy()
    expect(screen.queryAllByText('Appels de cotisation 2027')).toHaveLength(0)
    expect(screen.queryAllByText('Factures et documents 2027')).toHaveLength(0)
    // JANV-Q6 : plus d'anneau « 1 sur 1 » d'une année qui n'attend rien, la phrase à sa place ; le relevé ni reçu ni en attente.
    expect(screen.getByText('Rien à envoyer encore pour 2027')).toBeTruthy()
    expect(screen.queryAllByRole('img', { name: /sur .* à jour/ })).toHaveLength(0)
    expect(screen.getByLabelText('Rien d’attendu encore')).toBeTruthy()
    expect(screen.queryAllByLabelText('Reçu')).toHaveLength(0)
  })

  it('le 1er février 2027 (0 h 30 à Paris) : les deux points de 2027 se réclament, et comptent', async () => {
    auJour('2027-01-31T23:30:00Z')
    poser({ clotures: [{ annee: 2026 }] })
    monter()

    expect(await screen.findByText('Appels de cotisation 2027')).toBeTruthy()
    expect(screen.getByText('Factures et documents 2027')).toBeTruthy()
    expect(screen.getByText('Mois manquants : janvier')).toBeTruthy()
    expect(screen.getByRole('img', { name: '0 sur 3 points à jour' })).toBeTruthy()
    expect(screen.getByText('aucun appel reçu')).toBeTruthy()
    expect(screen.queryAllByText('Rien à envoyer encore pour 2027')).toHaveLength(0)
  })
})

describe('ClientHome — le verrou de la prise de photo', () => {
  beforeEach(() => {
    poser()
    faux.depots = 0
    faux.porteDepot = null
    faux.resultatDepot = { statut: 'ok', cible: { type: 'piece', id: 'p-nouvelle' } }
  })
  afterEach(() => { faux.porteDepot = null })

  function retenirLeDepot(): () => Promise<void> {
    let ouvrir = () => {}
    faux.porteDepot = new Promise<void>((resolve) => { ouvrir = resolve })
    return async () => {
      faux.porteDepot = null
      await act(async () => { ouvrir() })
    }
  }
  const champ = () => document.querySelector('input[type=file][accept="image/*"]') as HTMLInputElement
  const photo = () => new File(['jpeg'], 'recu.jpg', { type: 'image/jpeg' })

  // LA PHOTO AU CLAVIER (25/12/2026) : le champ, caché par `display: none`, ne s'atteignait pas par Tab. Il reste dans le parcours,
  // nommé par sa tuile, l'appareil photo arrière gardé (`capture`), et désactivé pendant l'envoi.
  it('le champ de la photo s’atteint au clavier, nommé par sa tuile, et se désactive pendant l’envoi', async () => {
    monter()
    await screen.findByText('Prendre une photo')
    const photoAuClavier = champDeFichierAuClavier(/Prendre une photo/)
    expect(photoAuClavier).toBe(champ())
    expect(photoAuClavier.getAttribute('capture')).toBe('environment')
    expect(photoAuClavier.accept).toBe('image/*')
    expect(photoAuClavier.closest('label')?.classList.contains('tuile')).toBe(true)
    const liberer = retenirLeDepot()
    await act(async () => { fireEvent.change(photoAuClavier, { target: { files: [photo()] } }) })
    expect(champ().disabled).toBe(true)
    expect(champ().closest('label')?.classList.contains('tuile-desactivee')).toBe(true)
    await liberer()
    expect(champ().disabled).toBe(false)
  })

  // DEPOT-PAGES-Q1 (19/12/2026) : sous le bouton, la photo ne prend qu'une page ; la ligne reste visible sur téléphone (hors de la
  // tuile, dont la description s'y cache).
  it('sous « Prendre une photo », la consigne des pages, hors de la tuile', async () => {
    monter()
    await screen.findByText('Prendre une photo')
    const consigne = screen.getByTestId('consigne-des-pages')
    expect(consigne.textContent).toBe(typo(LIGNE_DES_PAGES_SOUS_LA_PHOTO))
    expect(consigne.closest('.tuile')).toBeNull()
    expect(consigne.previousElementSibling?.classList.contains('tuiles')).toBe(true)
  })

  it('ne dépose qu’une fois quand la photo arrive deux fois dans le même rendu', async () => {
    monter()
    await screen.findByText('Prendre une photo')
    const liberer = retenirLeDepot()

    await act(async () => {
      fireEvent.change(champ(), { target: { files: [photo()] } })
      fireEvent.change(champ(), { target: { files: [photo()] } })
    })

    expect(faux.depots).toBe(1)
    expect(champ().disabled).toBe(true)
    expect(screen.getByText('Analyse en cours…')).toBeTruthy()
    await liberer()
  })

  it('trois envois dans le même rendu ne déposent qu’une fois', async () => {
    monter()
    await screen.findByText('Prendre une photo')
    const liberer = retenirLeDepot()

    await act(async () => { for (let i = 0; i < 3; i++) fireEvent.change(champ(), { target: { files: [photo()] } }) })

    expect(faux.depots).toBe(1)
    await liberer()
  })

  it('relâche le verrou sur un dépôt refusé, et le dit', async () => {
    faux.resultatDepot = { statut: 'erreur', message: 'envoi refusé' }
    monter()
    await screen.findByText('Prendre une photo')

    await act(async () => { fireEvent.change(champ(), { target: { files: [photo()] } }) })
    expect(screen.getByText('recu.jpg : envoi refusé.')).toBeTruthy()
    await act(async () => { fireEvent.change(champ(), { target: { files: [photo()] } }) })

    expect(faux.depots).toBe(2)
  })

  // Relecture de « Mes pièces » (12/12/2026, A2) : la société affichée change pendant l'envoi de la photo ; l'instance de
  // l'ancienne société, à la réponse, menait le praticien vers « Mes pièces » — de la NOUVELLE société, la zone de précision
  // ouverte sur une pièce qui n'y est pas. Elle ne navigue plus.
  it('la société change pendant l’envoi : l’accueil ne mène pas vers « Mes pièces » de la nouvelle', async () => {
    function Ou() { return <p data-testid="ou">{useLocation().pathname}</p> }
    const arbre = () => (
      <MemoryRouter>
        <Routes>
          {/* La clé par société, comme l'`<Outlet key>` de la coque du client. */}
          <Route path="/" element={<ClientHome key={faux.dossierActif} />} />
          <Route path="/mes-pieces" element={<p>Mes pièces affichées</p>} />
        </Routes>
        <Ou />
      </MemoryRouter>
    )
    try {
      const { rerender } = render(arbre())
      await screen.findByText('Prendre une photo')
      const liberer = retenirLeDepot()
      await act(async () => { fireEvent.change(champ(), { target: { files: [photo()] } }) })
      faux.dossierActif = 'autre-societe'
      rerender(arbre())
      await liberer()
      expect(screen.getByTestId('ou').textContent).toBe('/')
      expect(screen.queryByText('Mes pièces affichées')).toBeNull()
    } finally {
      faux.dossierActif = 'dossier-de-test'
    }
  })

  // Relecture adverse de l'espace du praticien (12/12/2026) : « …pas parti.. » au téléphone (`finDePhrase`).
  it('un refus qui finit sa phrase ne reçoit pas un second point', async () => {
    faux.resultatDepot = { statut: 'erreur', message: 'Ta session ne se lit pas : reconnecte-toi, puis dépose de nouveau ce fichier.' }
    monter()
    await screen.findByText('Prendre une photo')
    await act(async () => { fireEvent.change(champ(), { target: { files: [photo()] } }) })
    expect(screen.getByText('recu.jpg : Ta session ne se lit pas : reconnecte-toi, puis dépose de nouveau ce fichier.')).toBeTruthy()
  })
})

// LES BORNES DU SEAU DES PIÈCES (ligne 22.6), jouées par le VRAI dépôt : `accept="image/*"` laisse choisir, depuis un
// ordinateur, une image que le seau n'admet pas (HEIC, GIF, SVG…) ou une photo trop lourde. Le refus se dit avant tout
// envoi — le faux client de ce fichier n'a pas de stockage —, et l'accueil reste où il est.
describe('ClientHome — les bornes du seau', () => {
  beforeEach(() => {
    poser()
    faux.depots = 0
    faux.depotReel = true
  })
  afterEach(() => { faux.depotReel = false })
  const champ = () => document.querySelector('input[type=file][accept="image/*"]') as HTMLInputElement

  it('une image que le seau n’admet pas : refusée, dite, et l’écran ne part pas vers « Mes pièces »', async () => {
    const { container } = monter()
    await screen.findByText('Prendre une photo')
    const svg = new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], 'dessin.svg', { type: 'image/svg+xml' })

    await act(async () => { fireEvent.change(champ(), { target: { files: [svg] } }) })

    expect(container.querySelector('.error-text')?.textContent)
      .toBe(typo('dessin.svg : format non pris en charge (une pièce se dépose en PDF, JPEG, PNG ou CSV, un relevé bancaire aussi en OFX ou en QIF).'))
    expect(screen.getByText('Prendre une photo')).toBeTruthy()
  })

  it('une photo trop lourde : son poids et la borne', async () => {
    const { container } = monter()
    await screen.findByText('Prendre une photo')
    const lourde = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'IMG_0001.jpg', { type: 'image/jpeg' })
    Object.defineProperty(lourde, 'size', { value: 31 * 1024 * 1024 })

    await act(async () => { fireEvent.change(champ(), { target: { files: [lourde] } }) })

    expect(container.querySelector('.error-text')?.textContent)
      .toBe(typo('IMG_0001.jpg : il pèse 31 Mo, au-delà des 20 Mo qu’une pièce peut peser.'))
  })
})

// « MES DERNIERS ENVOIS » OUVRE LE FICHIER DE CHAQUE LIGNE (16/11/2026) : l'accueil passe à la liste le fichier que chaque
// envoi désigne ; le geste lui-même (verrou, stockage, échecs) est gardé par DerniersEnvoisAccueil.test.tsx.
describe('ClientHome — « Mes derniers envois »', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-09-25T09:00:00Z')) })
  afterEach(() => { vi.useRealTimers() })

  it('chaque envoi est un bouton qui ouvre son fichier, la pièce comme le document', async () => {
    poser()
    faux.parTable.pieces = [{
      id: 'p1', dossier_id: 'dossier-de-test', nom_fichier: 'facture.pdf', storage_path: 'dossier-de-test/facture.pdf',
      lisible_path: null, statut: 'validee', created_at: '2026-09-10T09:00:00Z',
    }]
    faux.parTable.documents_divers = [{
      id: 'd1', dossier_id: 'dossier-de-test', nom_fichier: 'releve.pdf', storage_path: 'dossier-de-test/releve.pdf',
      categorie: 'releve_bancaire', created_at: '2026-09-02T09:00:00Z',
    }]
    monter()
    expect(await screen.findByRole('button', { name: 'Voir le fichier facture.pdf (Pièce traitée)' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Voir le fichier releve.pdf (Relevé bancaire)' })).toBeTruthy()
  })
})

// LES TUILES NE DISENT LEUR NOMBRE QUE D'UNE LISTE LUE EN ENTIER (relecture adverse du 27/11/2026) : le bandeau disait la
// lecture partielle, mais « En cours de vérification » affirmait « 0 — tout est traité », « Envoyés » « 0 », « Cotisations »
// « aucun appel reçu » et « Mes derniers envois » « Rien d'envoyé pour l'instant » sur une lecture des pièces refusée. Le vide
// est une affirmation : il ne se dit que d'une liste lue en entier.
describe('ClientHome — une liste lue en partie ne fait dire « 0 » à aucune tuile', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-09-25T09:00:00Z')) })
  afterEach(() => { vi.useRealTimers() })

  const tuile = (libelle: string) => screen.getByText(libelle).closest('.kpi')?.textContent ?? ''

  it('les pièces refusées : ni « tout est traité », ni « 0 envoyé », ni « Rien d’envoyé »', async () => {
    poser()
    faux.refusees.add('pieces')
    monter()
    await screen.findByText('En cours de vérification')
    expect(screen.queryByText('tout est traité')).toBeNull()
    expect(screen.queryByText(/Rien d’envoyé pour l’instant/)).toBeNull()
    expect(screen.getByText(/Tes envois n’ont pas pu être lus en entier/)).toBeTruthy()
    expect(tuile('En cours de vérification')).toContain('—')
    expect(tuile('Envoyés en 2026')).toContain('—')
    expect(screen.queryByText('comme le mois dernier')).toBeNull()
  })

  it('les cotisations refusées : pas « aucun appel reçu »', async () => {
    poser()
    faux.refusees.add('cotisations_declarees')
    monter()
    await screen.findByText('Cotisations 2026')
    expect(screen.queryByText('aucun appel reçu')).toBeNull()
    expect(tuile('Cotisations 2026')).toContain('—')
  })

  it('la couverture refusée : aucun « mois à envoyer » compté', async () => {
    poser()
    faux.refusees.add('lignes_bancaires')
    monter()
    await screen.findByText('Relevés 2026')
    expect(screen.queryByText(/\d+ mois à envoyer/)).toBeNull()
    expect(tuile('Relevés 2026')).toContain('—')
  })

  it('tout lu en entier et vide : les mots d’hier', async () => {
    poser()
    monter()
    await screen.findByText('tout est traité')
    expect(screen.getByText(/Rien d’envoyé pour l’instant/)).toBeTruthy()
    expect(screen.getByText('aucun appel reçu')).toBeTruthy()
  })

  it('une échéance reçue se dit au singulier, deux au pluriel (parcours du client, 04/12/2026 : « 1 échéances reçues »)', async () => {
    poser()
    faux.parTable.cotisations_declarees = [{ id: 'c1', dossier_id: 'dossier-de-test', echeance: '2026-10-05' }]
    monter()
    await waitFor(() => expect(tuile('Cotisations 2026')).toContain('échéance reçue'))
    expect(tuile('Cotisations 2026')).not.toContain('échéances')
    cleanup()
    faux.parTable.cotisations_declarees = [
      { id: 'c1', dossier_id: 'dossier-de-test', echeance: '2026-10-05' },
      { id: 'c2', dossier_id: 'dossier-de-test', echeance: '2026-11-05' },
    ]
    monter()
    await waitFor(() => expect(tuile('Cotisations 2026')).toContain('échéances reçues'))
  })
})

// « CE QU'IL RESTE À ENVOYER » SUR UNE LISTE LUE EN PARTIE (PRAT-Q2 (A), 02/12/2026) : le point disait « Aucun appel reçu pour
// l'instant », comptait « en attente » dans l'anneau et offrait « Envoyer » sous une lecture des cotisations refusée. Il dit
// désormais « lecture incomplète, recharge la page », ne compte pas, et n'offre rien.
describe('ClientHome — « Ce qu’il reste à envoyer » ne compte ni ne réclame un point lu en partie', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-09-25T09:00:00Z')) })
  afterEach(() => { vi.useRealTimers() })

  const ligneDu = (libelle: string) => screen.getByText(libelle).closest('.check-ligne') as HTMLElement

  it('les cotisations refusées : le point le dit, sans « Envoyer » ; l’anneau ne compte que les deux autres', async () => {
    poser()
    faux.refusees.add('cotisations_declarees')
    monter()
    await screen.findByText('Appels de cotisation 2026')
    const ligne = ligneDu('Appels de cotisation 2026')
    expect(ligne.textContent).toContain('lecture incomplète, recharge la page')
    expect(ligne.textContent).not.toContain('Aucun appel reçu')
    expect(within(ligne).queryByRole('link', { name: 'Envoyer' })).toBeNull()
    expect(ligne.querySelector('[aria-label="Lecture incomplète"]')).toBeTruthy()
    // Les autres points, lus, comptent seuls (relevés manquants et aucun dépôt, de 2026 et de 2025 non close) : chacun offre
    // « Envoyer », et l'anneau en compte autant, aucun de plus.
    const lus = screen.getAllByRole('link', { name: 'Envoyer' }).length
    expect(lus).toBeGreaterThan(0)
    expect(screen.getByRole('img', { name: `0 sur ${lus} points à jour` })).toBeTruthy()
    expect(screen.getByText(new RegExp(`^${lus} ${lus > 1 ? "points" : "point"} en attente de ta part ; d’autres n’ont pas pu être lus`))).toBeTruthy()
    expect(within(ligneDu('Relevés bancaires 2026')).getByRole('link', { name: 'Envoyer' })).toBeTruthy()
  })

  it('tout refusé : aucun anneau, aucun « Envoyer », ni « à jour »', async () => {
    poser()
    for (const t of ['cotisations_declarees', 'pieces', 'lignes_bancaires']) faux.refusees.add(t)
    monter()
    await screen.findByText('Appels de cotisation 2026')
    expect(screen.queryAllByRole('link', { name: 'Envoyer' })).toEqual([])
    expect(screen.queryByText(/points à jour/)).toBeNull()
    expect(screen.queryByText(/Ton dossier est à jour/)).toBeNull()
    expect(screen.getByText('Certains points n’ont pas pu être lus : recharge la page.')).toBeTruthy()
  })

  // Relecture adverse du 12/12/2026 : l'anneau d'un seul point lu disait « 0 sur 1 points à jour » (lib/pluriel.ts, `forme`).
  it('un seul point lu : l’anneau le dit au singulier', async () => {
    poser({ clotures: [{ annee: 2025 }] })
    for (const t of ['cotisations_declarees', 'lignes_bancaires']) faux.refusees.add(t)
    monter()
    await screen.findByText('Appels de cotisation 2026')
    expect(screen.getAllByRole('link', { name: 'Envoyer' })).toHaveLength(1)
    expect(screen.getByRole('img', { name: '0 sur 1 point à jour' })).toBeTruthy()
  })
})

// Relecture adverse du 12/12/2026 (l'arrivée du premier praticien) : un stockage qui lève (Safari sous « Bloquer tous les
// cookies ») faisait lever l'effet qui lit « Comment ça marche » déjà vu, et l'accueil tombait. Une préférence illisible
// montre l'aide ; « Compris » la masque pour l'onglet.
describe('ClientHome — un stockage du navigateur qui lève', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('l’accueil s’affiche, l’aide aussi, et « Compris » la masque sans lever', async () => {
    poser()
    const insecure = () => { throw new DOMException('The operation is insecure.', 'SecurityError') }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(insecure)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(insecure)
    monter()
    expect(await screen.findByText('Comment ça marche')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Compris' }))
    expect(screen.queryByText('Comment ça marche')).toBeNull()
  })
})
