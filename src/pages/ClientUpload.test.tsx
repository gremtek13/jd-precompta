import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ClientUpload from './ClientUpload'
import type { DocumentDivers, Piece, PieceCommentaire } from '../lib/types'
import { typo } from '../lib/typographie'
import { ACCEPTES_PAR_MES_PIECES } from '../lib/releveOfxQifDuPraticien'
import { champDeFichierAuClavier } from '../test/champDeFichier'

// « MES PIÈCES », l'écran où le client dépose et vérifie ce qu'il a envoyé. Le dépôt lui-même vit
// dans `lib/depot.ts` et l'arithmétique d'exercice dans `lib/resteAEnvoyer.ts`, tous deux testés ; ce
// que ce test garde est le CÂBLAGE, qu'aucun test de `src/lib` ne peut voir :
//
//  1. le client voit ses envois, jamais un montant (accès volontairement restreint, CLAUDE.md) ;
//  2. « ce qu'il reste à envoyer » compte les DÉPÔTS de l'année — le critère propre aux écrans
//     client — et suit la clôture cochée par le cabinet ;
//  3. une lecture refusée n'affirme pas « aucun dépôt » : le client croirait ses envois perdus ;
//  4. tous les lots de l'écran partagent UN registre d'empreintes en vol, qui seul empêche deux copies
//     d'un même fichier, parties en parallèle, de passer toutes deux le contrôle anti-doublon (le comportement
//     du dépôt réel : ClientUpload.empreintes.test.tsx) ;
//  5. la zone de précision s'ouvre sur un dépôt unique, jamais au hasard dans un lot ;
//  6. tant que les lectures ne sont pas revenues, l'écran dit « Chargement… » : il ne réclame rien (les listes sont vides
//     faute d'avoir été lues, pas faute d'envois) et ne dit pas « aucun dépôt » ; la relecture qui suit un dépôt, elle,
//     laisse sous les yeux du client la liste déjà lue.
const faux = vi.hoisted(() => ({
  parTable: {} as Record<string, unknown[]>,
  refusees: new Set<string>(),
  // Tables dont la réponse attend que le test la libère (voir `retenir`) : c'est ainsi qu'on regarde l'écran PENDANT une
  // lecture, au lieu de parier sur la vitesse du faux client.
  retenues: new Map<string, Promise<void>>(),
  // Les tables demandées par l'écran, puis celles dont la réponse lui est parvenue, dans l'ordre : le test sait où en est
  // la lecture sans deviner combien de temps elle prend.
  demandees: [] as string[],
  livrees: [] as string[],
  deposer: vi.fn(),
}))

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const chaine: Record<string, unknown> = {}
      let debut = 0
      let fin = Number.MAX_SAFE_INTEGER
      Object.assign(chaine, {
        select: () => chaine,
        eq: () => chaine,
        order: () => chaine,
        // L'adresse e-mail du dossier (ligne 22.93) : un dossier SANS code, ce fichier n'étant pas celui de l'adresse
        // (ClientUpload.adresse.test.tsx) — rien ne s'en affiche, et aucune autre lecture n'en dépend.
        maybeSingle: () => Promise.resolve(table === 'dossiers'
          ? { data: { code_email: null }, error: null }
          : { data: null, error: { message: `lecture inattendue : ${table}` } }),
        range: (d: number, f: number) => { debut = d; fin = f; return chaine },
        then: (suite: (r: { data: unknown[] | null; error: { message: string } | null; count: number | null }) => unknown) => {
          faux.demandees.push(table)
          // La réponse se compose au moment où elle PART, pas à celui de la demande : une lecture retenue rend l'état de
          // la base à sa libération, comme le ferait un serveur lent.
          const repondre = () => {
            if (faux.refusees.has(table)) {
              return { data: null, error: { message: 'permission denied' }, count: null }
            }
            const toutes = faux.parTable[table] ?? []
            return { data: toutes.slice(debut, fin + 1), error: null, count: toutes.length }
          }
          const retenue = faux.retenues.get(table)
          return (retenue ? retenue.then(repondre) : Promise.resolve(repondre()))
            .then((reponse) => { faux.livrees.push(table); return suite(reponse) })
        },
      })
      return chaine
    },
    // La couverture du relevé (espace client, étape P7) : la même lecture que les mouvements, sous une autre forme — déduite
    // des mêmes lignes, refusée, retenue et notée avec elles. Ce fichier vaut ainsi drapeau levé comme baissé
    // (`COUVERTURE_EXPORTEE`, voir src/test/couvertureDuReleve.ts).
    rpc: async (nom: string) => {
      const { couvertureDe } = await import('../test/couvertureDuReleve')
      // Les pièces jointes écartées (ligne 22.9), lues dès que leur fonction est en base (`ECARTEES_DU_CLIENT_EXPORTEES`) :
      // une base qui n'en a aucune, et ce fichier vaut drapeau levé comme baissé (leur carte : ClientUpload.ecartees.test.tsx).
      if (nom === 'pieces_jointes_ecartees_du_client') return { data: [], error: null }
      // B6c (297) : « Mes pièces » relit la case « Dossier » ; l'accès de ces essais la porte, comme chaque accès de la production.
      if (nom === 'droits_sur_le_dossier') return { data: { dossier: true }, error: null }
      if (nom !== 'couverture_du_releve') return { data: null, error: { message: `fonction inattendue : ${nom}` } }
      faux.demandees.push('lignes_bancaires')
      await faux.retenues.get('lignes_bancaires')
      const reponse = faux.refusees.has('lignes_bancaires')
        ? { data: null, error: { message: 'permission denied' } }
        : { data: couvertureDe(faux.parTable.lignes_bancaires ?? []), error: null }
      faux.livrees.push('lignes_bancaires')
      return reponse
    },
  },
}))

vi.mock('../lib/depot', () => ({ deposerFichier: faux.deposer }))

// La conversion d'une photo HEIC (lib/pieceADeposer.ts), jouée par le vrai dépôt : le drapeau par un accesseur, baissé par
// défaut ; le navigateur simulé (jsdom n'a pas de canevas), qui échoue ici — le refus d'hier doit suivre.
const conversion = vi.hoisted(() => ({ prevue: false }))
vi.mock('../lib/conversionHeicRegle', async (importOriginal) => {
  const reel = await importOriginal<typeof import('../lib/conversionHeicRegle')>()
  return { ...reel, get CONVERSION_HEIC_PREVUE() { return conversion.prevue } }
})
vi.mock('../lib/conversionHeic', async (importOriginal) => {
  const reel = await importOriginal<typeof import('../lib/conversionHeic')>()
  return { ...reel, convertirEnJpeg: async () => { throw new reel.ConversionImpossible('decodage') } }
})

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ dossierActifId: 'dossier-de-test' }),
}))

// Typés sans `as` : le compilateur confronte chaque champ à la table.
function piece(o: Partial<Piece> = {}): Piece {
  return {
    id: 'p1', dossier_id: 'dossier-de-test', uploaded_by: null, source: 'upload',
    storage_path: 'dossier-de-test/facture.pdf', nom_fichier: 'facture.pdf', storage_hash: null,
    date_piece: '2026-09-01', tiers: 'FOURNISSEUR', montant_ht: null, montant_tva: null,
    montant_ttc: 120, devise: 'EUR', montant_devise: null, taux_change: null,
    conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat',
    statut: 'a_valider', confiance: 'haute', superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, vente_hors_des_factures: false,
    created_at: '2026-09-10T09:00:00Z', updated_at: '2026-09-10T09:00:00Z', ...o,
  }
}

function documentDivers(o: Partial<DocumentDivers> = {}): DocumentDivers {
  return {
    id: 'd1', dossier_id: 'dossier-de-test', sous_dossier_id: null,
    storage_path: 'dossier-de-test/releve.pdf', storage_hash: null, nom_fichier: 'releve.pdf',
    categorie: 'releve_bancaire', attached_to_cotisation_id: null, 
    created_at: '2026-09-02T09:00:00Z', ...o,
  }
}

function commentaire(o: Partial<PieceCommentaire> = {}): PieceCommentaire {
  return {
    id: 'c1', dossier_id: 'dossier-de-test', piece_id: 'p1', document_id: null, auteur_id: 'u1',
    origine: 'client', texte: 'Four de la salle d’attente.', created_at: '2026-09-10T09:05:00Z', ...o,
  }
}

function poser(o: {
  pieces?: Piece[]
  documents?: DocumentDivers[]
  commentaires?: PieceCommentaire[]
  clotures?: { annee: number }[]
} = {}) {
  faux.parTable = {
    pieces: o.pieces ?? [],
    documents_divers: o.documents ?? [],
    lignes_bancaires: [],
    cotisations_declarees: [],
    piece_commentaires: o.commentaires ?? [],
    exercices_clotures: o.clotures ?? [],
  }
  faux.refusees = new Set()
  faux.retenues = new Map()
  faux.demandees = []
  faux.livrees = []
  faux.deposer.mockReset()
}

// Retient la réponse de ces tables jusqu'à ce que le test appelle la fonction rendue. Les lectures déjà parties attendent
// alors la libération, et la base qu'elles rendent est celle de CE moment-là.
function retenir(...tables: string[]): () => void {
  let ouvrir = () => {}
  const porte = new Promise<void>((resolve) => { ouvrir = resolve })
  for (const table of tables) faux.retenues.set(table, porte)
  return () => {
    for (const table of tables) faux.retenues.delete(table)
    ouvrir()
  }
}

// Un tour d'horloge DANS l'`act` : tout ce que l'écran avait à faire des réponses déjà livrées est rendu avant qu'on le regarde.
// Sans lui, une assertion d'absence passerait aussi sur un écran qui s'apprêtait à se tromper.
function laisserPasserUnTour() {
  return act(async () => { await new Promise<void>((resolve) => setTimeout(resolve, 0)) })
}

// L'écran tel qu'il est au premier rendu : les titres sont là, les lectures n'ont pas encore répondu. Pour le regarder
// PENDANT qu'elles sont retenues (voir `retenir`).
async function monterSansAttendre() {
  const rendu = render(<MemoryRouter><ClientUpload /></MemoryRouter>)
  await screen.findByRole('heading', { name: 'Mes dépôts' })
  return rendu
}

async function monter() {
  const rendu = await monterSansAttendre()
  // Tant que les lectures ne sont pas revenues l'écran dit « Chargement… » : on attend la fin de cette parole, et non la
  // vitesse du faux client. C'est elle qui décidait si un test lisait, juste après `monter()`, l'état lu ou un état encore
  // vide — et les tests qui lisent « ce qu'il reste à envoyer » ou les dépôts n'ont ainsi plus à l'attendre un à un.
  await waitFor(() => expect(screen.queryAllByText('Chargement…')).toHaveLength(0))
  return rendu
}

// Le détail d'un point de « ce qu'il reste à envoyer », lu sous son libellé.
function detailDe(libelle: string): string {
  return screen.getByText(libelle).nextElementSibling?.textContent ?? ''
}

function deposer(conteneur: HTMLElement, noms: string[]) {
  const champ = conteneur.querySelector('input[type="file"][multiple]') as HTMLInputElement
  const fichiers = noms.map((nom) => new File(['contenu'], nom, { type: 'image/jpeg' }))
  return act(async () => { fireEvent.change(champ, { target: { files: fichiers } }) })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-09-25T10:00:00Z'))
})
afterEach(() => { vi.useRealTimers() })

describe('ClientUpload — ce que le client voit de ses envois', () => {
  it('liste chaque envoi avec son statut, sans jamais un montant', async () => {
    poser({
      pieces: [piece({ nom_fichier: 'facture-edf.pdf', statut: 'validee', montant_ttc: 1234.56 })],
      documents: [documentDivers({ nom_fichier: 'releve-aout.pdf' })],
    })
    await monter()

    within(screen.getByText('facture-edf.pdf').closest('tr') as HTMLElement).getByText('Facture — traitée')
    within(screen.getByText('releve-aout.pdf').closest('tr') as HTMLElement).getByText('Relevé bancaire')
    expect(document.body.textContent).not.toMatch(/1\s?234,56/)
  })

  it('compte les DÉPÔTS de l’année, pas les pièces datées de l’année', async () => {
    // Une facture de 2024 envoyée en mars 2026 est un envoi de 2026 : c'est la question du client
    // (« ai-je envoyé quelque chose ? »), là où la Checklist du cabinet compte les pièces DATÉES.
    poser({
      pieces: [piece({ date_piece: '2024-12-20', created_at: '2026-03-10T09:00:00Z' })],
      documents: [documentDivers({ created_at: '2026-05-02T09:00:00Z' })],
    })
    await monter()

    expect(detailDe('Factures et documents 2026')).toBe('2 déposés')
  })
})

describe('ClientUpload — au passage d’une année', () => {
  beforeEach(() => { vi.setSystemTime(new Date('2027-01-05T10:00:00Z')) })

  it('réclame encore l’exercice révolu tant que le cabinet ne l’a pas clôturé', async () => {
    poser()
    await monter()

    expect(detailDe('Relevés bancaires 2026')).toMatch(/^Mois manquants\s: janvier, février, mars/)
  })

  // JANV-Q4 (19/12/2026) : les pièces et les appels de 2027 ne se réclament qu'après la fin de janvier, la règle de l'accueil.
  it('ne réclame ni les pièces ni les appels de 2027 avant la fin de janvier ; ceux de 2026 restent dus', async () => {
    poser()
    await monter()

    expect(detailDe('Appels de cotisation 2026')).toBe('Aucun appel reçu pour l’instant')
    expect(screen.queryAllByText('Appels de cotisation 2027')).toHaveLength(0)
    expect(screen.queryAllByText('Factures et documents 2027')).toHaveLength(0)
  })

  it('cesse de le réclamer une fois la clôture cochée', async () => {
    poser({ clotures: [{ annee: 2026 }] })
    await monter()

    // On attend l'état LU (2027 réclamé) avant de vérifier l'absence de 2026 : vérifiée plus tôt, elle échouait au moindre
    // retard de la lecture des clôtures, et sur un écran qui n'a encore rien lu elle serait vraie sans rien prouver.
    await screen.findByText('Relevés bancaires 2027')
    expect(screen.queryAllByText('Relevés bancaires 2026')).toHaveLength(0)
  })
})

describe('ClientUpload — tant que les lectures ne sont pas revenues', () => {
  // Le 5 janvier, 2026 est un exercice révolu que le cabinet n'a pas (encore) clôturé : c'est lui qu'un écran qui n'a rien
  // lu réclame, avec les douze mois « manquants », puisque aucun relevé n'a été lu non plus.
  beforeEach(() => { vi.setSystemTime(new Date('2027-01-05T10:00:00Z')) })

  const TOUTES_LES_TABLES = [
    'pieces', 'documents_divers', 'lignes_bancaires', 'cotisations_declarees', 'piece_commentaires', 'exercices_clotures',
  ]

  it('ne réclame rien et ne dit pas « aucun dépôt » avant d’avoir lu quoi que ce soit', async () => {
    poser()
    const liberer = retenir(...TOUTES_LES_TABLES)
    await monterSansAttendre()

    // Les listes sont vides faute de lecture, pas faute d'envois : ni la demande d'un relevé, ni « aucun dépôt ».
    expect(screen.queryAllByText('Relevés bancaires 2026')).toHaveLength(0)
    expect(screen.queryAllByText("Aucun dépôt pour l’instant.")).toHaveLength(0)
    // Les deux blocs le disent, au lieu de rester vides sans explication.
    expect(screen.getAllByText('Chargement…')).toHaveLength(2)

    await act(async () => { liberer() })

    // Garde symétrique : l'état lu paraît juste après. Sans elle, l'absence ci-dessus se satisferait d'un écran qui ne
    // montrerait jamais rien.
    await screen.findByText("Aucun dépôt pour l’instant.")
    expect(detailDe('Relevés bancaires 2026')).toMatch(/^Mois manquants\s: janvier, février, mars/)
    expect(screen.queryAllByText('Chargement…')).toHaveLength(0)
  })

  it('attend aussi la dernière lecture : des clôtures en retard ne font pas réclamer un exercice déjà clos', async () => {
    // Le défaut tel que la CI l'a montré : tout est revenu SAUF les clôtures. L'écran réclamait 2026, que le cabinet a clos.
    poser({ clotures: [{ annee: 2026 }] })
    const liberer = retenir('exercices_clotures')
    await monterSansAttendre()

    await waitFor(() => expect(faux.livrees).toEqual(expect.arrayContaining([
      'pieces', 'documents_divers', 'lignes_bancaires', 'cotisations_declarees', 'piece_commentaires',
    ])))
    expect(faux.livrees).not.toContain('exercices_clotures')
    await laisserPasserUnTour()

    expect(screen.queryAllByText('Relevés bancaires 2026')).toHaveLength(0)
    expect(screen.queryAllByText("Aucun dépôt pour l’instant.")).toHaveLength(0)
    expect(screen.getAllByText('Chargement…')).toHaveLength(2)

    await act(async () => { liberer() })

    await screen.findByText('Relevés bancaires 2027')
    expect(screen.queryAllByText('Relevés bancaires 2026')).toHaveLength(0)
    screen.getByText("Aucun dépôt pour l’instant.")
    expect(screen.queryAllByText('Chargement…')).toHaveLength(0)
  })
})

describe('ClientUpload — une lecture qui échoue', () => {
  it('ne dit pas « aucun dépôt » quand les envois n’ont pas pu être lus', async () => {
    poser({ pieces: [piece()] })
    faux.refusees = new Set(['pieces'])
    await monter()

    screen.getByText(/Tes envois n'ont pas pu être affichés en entier/)
    screen.getByText("Tes envois n’ont pas pu être affichés — recharge la page.")
    expect(screen.queryAllByText("Aucun dépôt pour l’instant.")).toHaveLength(0)
  })

  it('le dit en revanche quand seuls les relevés manquent : la liste des dépôts, elle, est lue', async () => {
    // Le bandeau couvre les quatre collections de « ce qu'il reste à envoyer » ; l'état vide de la
    // liste ne dépend que des pièces et des documents. Fondre les deux ferait dire « tes envois n'ont
    // pas pu être affichés » à un client qui n'a simplement rien envoyé.
    poser()
    faux.refusees = new Set(['lignes_bancaires'])
    await monter()

    screen.getByText(/Tes envois n'ont pas pu être affichés en entier/)
    screen.getByText("Aucun dépôt pour l’instant.")
  })

  // PRAT-Q2 (A), 02/12/2026 : sous une lecture des cotisations refusée, le point disait « Aucun appel reçu pour l'instant » sous une
  // pastille rouge ; il dit qu'il n'a pas pu être lu, et les deux autres points restent dits.
  it('les cotisations refusées : leur point dit « lecture incomplète », jamais « Aucun appel reçu »', async () => {
    poser()
    faux.refusees = new Set(['cotisations_declarees'])
    await monter()
    expect(detailDe('Appels de cotisation 2026')).toBe('lecture incomplète, recharge la page')
    expect(screen.queryByText(/Aucun appel reçu/)).toBeNull()
    expect(detailDe('Factures et documents 2026')).toBe('Aucun fichier déposé')
  })
})

describe('ClientUpload — déposer', () => {
  // Le dépôt réussi écrit sa pièce, comme la base : la relecture qui suit la voit.
  function depotReussi(id: string) {
    return async (_dossier: string, fichier: File) => {
      faux.parTable.pieces = [...faux.parTable.pieces, piece({ id, nom_fichier: fichier.name, created_at: '2026-09-25T10:00:00Z' })]
      return { statut: 'ok' as const, cible: { type: 'piece' as const, id } }
    }
  }

  // LES DEUX DÉPÔTS AU CLAVIER (25/12/2026) : « Choisir des fichiers » et « Prendre une photo » cachaient leur champ par
  // `display: none` — Tab ne les atteignait pas. Les deux restent dans le parcours, nommés par leur bouton, `multiple`, `accept` et
  // `capture` gardés. Ils ne se désactivent pas pendant un envoi : un second lot part à côté du premier, sous le registre
  // d'empreintes commun à l'écran (le test suivant).
  it('les deux champs s’atteignent au clavier, nommés par leur bouton, et restent offerts pendant un envoi', async () => {
    poser()
    let liberer = () => {}
    faux.deposer.mockImplementation(async (dossier: string, fichier: File) => {
      await new Promise<void>((resolve) => { liberer = resolve })
      return depotReussi('au-clavier')(dossier, fichier)
    })
    await monter()
    const fichiers = champDeFichierAuClavier('Choisir des fichiers')
    expect(fichiers.multiple).toBe(true)
    expect(fichiers.accept).toBe(ACCEPTES_PAR_MES_PIECES)
    const photo = champDeFichierAuClavier(/Prendre une photo/)
    expect(photo.getAttribute('capture')).toBe('environment')
    expect(photo.accept).toBe('image/*')
    await act(async () => { fireEvent.change(fichiers, { target: { files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })] } }) })
    await screen.findByTestId('envoi-en-cours')
    expect(champDeFichierAuClavier('Choisir des fichiers').disabled).toBe(false)
    expect(champDeFichierAuClavier(/Prendre une photo/).disabled).toBe(false)
    await act(async () => { liberer() })
    await screen.findByTestId('depot-reussi')
  })

  // LA PHOTO HEIC CONVERTIE EN JPEG (demande du cabinet du 19/12/2026) : le dépôt rend le nom d'origine, l'écran le dit au lot.
  it('dit les photos HEIC converties en JPEG avant l’envoi, sous le succès du lot', async () => {
    poser()
    faux.deposer.mockImplementation(async (dossier: string, fichier: File) => {
      const rendu = await depotReussi(`conv-${fichier.name}`)(dossier, fichier)
      return fichier.name === 'IMG_0042.HEIC' ? { ...rendu, convertie: 'IMG_0042.HEIC' } : rendu
    })
    const { container } = await monter()
    await deposer(container, ['IMG_0042.HEIC', 'facture.pdf'])
    const avis = await screen.findByTestId('photos-converties')
    expect(avis.textContent).toBe(typo('1 photo HEIC convertie en JPEG avant l’envoi : IMG_0042.HEIC.'))
    expect(avis.getAttribute('role')).toBe('status')
    expect(screen.getByTestId('depot-reussi').textContent).toBe('2 fichiers envoyés')
  })

  it('aucun avis de conversion quand aucune photo n’a été convertie', async () => {
    poser()
    faux.deposer.mockImplementation(depotReussi('sans-conversion'))
    const { container } = await monter()
    await deposer(container, ['photo.jpg'])
    await screen.findByTestId('depot-reussi')
    expect(screen.queryByTestId('photos-converties')).toBeNull()
  })

  it('ouvre la zone de précision du fichier qu’on vient d’envoyer seul', async () => {
    poser()
    faux.deposer.mockImplementation(depotReussi('nouvelle'))
    const { container } = await monter()

    await deposer(container, ['photo.jpg'])

    await screen.findByPlaceholderText(/four de la salle d’attente/)
    within(screen.getByText('photo.jpg').closest('tr') as HTMLElement).getByText('Facture — en attente de traitement')
  })

  it('n’ouvre aucune zone sur un lot, et ses fichiers partagent UN registre d’empreintes', async () => {
    poser()
    let rang = 0
    faux.deposer.mockImplementation((dossier: string, fichier: File) => depotReussi(`lot-${rang++}`)(dossier, fichier))
    const { container } = await monter()

    await deposer(container, ['a.jpg', 'b.jpg'])
    await screen.findByText('b.jpg')

    const appels = faux.deposer.mock.calls
    expect(appels).toHaveLength(2)
    // Le MÊME Set pour les deux branches parallèles : c'est lui qui voit la seconde copie d'un même
    // fichier avant que la première ait écrit sa ligne.
    expect(appels[0][2]).toBeInstanceOf(Set)
    expect(appels[1][2]).toBe(appels[0][2])
    expect(screen.queryAllByPlaceholderText(/four de la salle d’attente/)).toHaveLength(0)

    // Et le MÊME au lot suivant : le dépôt y réserve l'empreinte avant toute attente et la libère à sa fin, de sorte que deux
    // lots lancés coup sur coup se voient, là où un registre neuf par lot les laissait passer tous deux.
    await deposer(container, ['c.jpg'])
    expect(faux.deposer.mock.calls[2][2]).toBe(appels[0][2])
  })

  it('laisse sous les yeux du client la liste déjà lue pendant la relecture qui suit le dépôt', async () => {
    // L'état de chargement ne vaut que pour la PREMIÈRE lecture : `load()` repart après chaque dépôt, et un écran qui
    // retomberait alors sur « Chargement… » ferait disparaître la liste au moment même où le client vérifie son envoi.
    poser({ pieces: [piece({ id: 'ancienne', nom_fichier: 'facture-edf.pdf' })] })
    faux.deposer.mockImplementation(depotReussi('nouvelle'))
    const { container } = await monter()
    screen.getByText('facture-edf.pdf')

    const liberer = retenir('pieces')
    await deposer(container, ['photo.jpg'])
    // La relecture est partie (deux demandes de `pieces` en tout) et ne rendra rien avant que le test le décide.
    await waitFor(() => expect(faux.demandees.filter((table) => table === 'pieces')).toHaveLength(2))
    await laisserPasserUnTour()

    screen.getByText('facture-edf.pdf')
    expect(screen.queryAllByText('Chargement…')).toHaveLength(0)

    await act(async () => { liberer() })
    await screen.findByText('photo.jpg')
    screen.getByText('facture-edf.pdf')
  })

  it('dit un doublon en nommant le fichier', async () => {
    poser()
    faux.deposer.mockResolvedValue({ statut: 'doublon' })
    const { container } = await monter()

    await deposer(container, ['photo.jpg'])

    await screen.findByText('photo.jpg : déjà déposé, pas réenvoyé.')
    // Un doublon n'est pas envoyé : aucune ligne de succès.
    expect(screen.queryByTestId('depot-reussi')).toBeNull()
  })

  // Relecture de « Mes pièces » (04/12/2026) : un dépôt réussi ne se disait nulle part près de la zone.
  it('dit le succès près de la zone, en une ligne, ramenée à la vue', async () => {
    poser()
    faux.deposer.mockImplementation(depotReussi('nouvelle'))
    const defiler = vi.fn()
    const avant = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = defiler
    try {
      const { container } = await monter()
      await deposer(container, ['photo.jpg'])
      const ligne = await screen.findByTestId('depot-reussi')
      expect(ligne.textContent).toBe('1 fichier envoyé')
      expect(ligne.getAttribute('role')).toBe('status')
      await waitFor(() => expect(defiler).toHaveBeenCalledWith({ block: 'nearest' }))
    } finally {
      Element.prototype.scrollIntoView = avant
    }
  })

  it('un lot mêlé dit les deux : les fichiers envoyés, et le refus', async () => {
    poser()
    let rang = 0
    faux.deposer.mockImplementation((dossier: string, fichier: File) => fichier.name === 'refus.pdf'
      ? Promise.resolve({ statut: 'erreur' as const, message: 'refusé par la base' })
      : depotReussi(`lot-${rang++}`)(dossier, fichier))
    const { container } = await monter()
    await deposer(container, ['a.jpg', 'refus.pdf', 'b.jpg'])
    expect((await screen.findByTestId('depot-reussi')).textContent).toBe('2 fichiers envoyés')
    await screen.findByText('refus.pdf : refusé par la base.')
  })

  // Relecture adverse de l'espace du praticien (12/12/2026) : un refus qui finit déjà sa phrase (« …ton fichier n’est pas parti. »)
  // recevait le point du bilan en plus — « pas parti.. » au téléphone (`finDePhrase`).
  it('un refus qui finit sa phrase ne reçoit pas un second point', async () => {
    poser()
    faux.deposer.mockResolvedValue({ statut: 'erreur', message: 'La vérification de ton compte n’a pas abouti : réessaie dans un instant, ton fichier n’est pas parti.' })
    const { container } = await monter()
    await deposer(container, ['photo.jpg'])
    const refus = await screen.findByText(/^photo\.jpg : La vérification/)
    expect(refus.textContent?.endsWith('pas parti.')).toBe(true)
    expect(refus.textContent?.endsWith('..')).toBe(false)
  })

  it('n’affirme aucun envoi quand tout le lot est refusé', async () => {
    poser()
    faux.deposer.mockResolvedValue({ statut: 'erreur', message: 'refusé par la base' })
    const { container } = await monter()
    await deposer(container, ['refus.pdf'])
    await screen.findByText('refus.pdf : refusé par la base.')
    expect(screen.queryByTestId('depot-reussi')).toBeNull()
  })

  it('la zone a ses deux phrases, la souris et le doigt, que la feuille de style départage', async () => {
    poser()
    await monter()
    expect(screen.getByText('Glisse tes fichiers ici').className).toBe('zone-depot-souris')
    expect(screen.getByText('Choisis tes fichiers ou prends une photo').className).toBe('zone-depot-doigt')
  })

  // Relecture du parcours du praticien à 390 px (04/12/2026) : après une photo, rien ne bougeait près de la zone, et le refus
  // s'écrivait sous elle, hors de l'écran du téléphone.
  it('dit l’envoi en cours dans la zone de dépôt, puis ramène son message à la vue', async () => {
    poser()
    let rendre: (r: unknown) => void = () => {}
    faux.deposer.mockImplementation(() => new Promise((r) => { rendre = r }))
    const defiler = vi.fn()
    const avant = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = defiler
    try {
      const { container } = await monter()
      await deposer(container, ['photo.jpg'])
      expect(screen.getByTestId('envoi-en-cours').textContent).toBe('Envoi en cours d’un fichier…')
      expect(defiler).not.toHaveBeenCalled()
      await act(async () => { rendre({ statut: 'doublon' }) })
      await screen.findByText('photo.jpg : déjà déposé, pas réenvoyé.')
      expect(screen.queryByTestId('envoi-en-cours')).toBeNull()
      await waitFor(() => expect(defiler).toHaveBeenCalledWith({ block: 'nearest' }))
    } finally {
      Element.prototype.scrollIntoView = avant
    }
  })
})

describe('ClientUpload — la recherche', () => {
  it('retrouve un dépôt par la précision qu’on y a laissée', async () => {
    // « salle d'attente » est souvent tout ce dont le client se souvient d'une photo, dont son
    // téléphone a choisi le nom tout seul.
    poser({
      pieces: [piece({ id: 'p1', nom_fichier: 'IMG_1234.jpg' }), piece({ id: 'p2', nom_fichier: 'IMG_5678.jpg' })],
      commentaires: [commentaire({ piece_id: 'p1' })],
    })
    await monter()

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'salle attente' } })

    screen.getByText('IMG_1234.jpg')
    expect(screen.queryAllByText('IMG_5678.jpg')).toHaveLength(0)
    screen.getByText('1 sur 2')
  })
})

// LES BORNES DU SEAU DES PIÈCES (ligne 22.6), jouées par le VRAI dépôt (lib/depot.ts) : le glisser-déposer et
// l'appareil photo laissaient partir n'importe quel fichier, de n'importe quel poids. Un fichier hors des bornes est dit
// au client avec son nom, ce qu'il pèse et la borne — avant tout envoi : le faux client de ce fichier n'a pas de
// stockage, un envoi y lèverait et dirait autre chose.
describe('ClientUpload — les bornes du seau', () => {
  async function deposerReellement() {
    const reel = await vi.importActual<typeof import('../lib/depot')>('../lib/depot')
    faux.deposer.mockImplementation(reel.deposerFichier)
  }

  it('dit chaque fichier refusé, son nom, son poids et la borne — dans le même lot', async () => {
    poser()
    await deposerReellement()
    const { container } = await monter()
    const heic = new File([new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63])], 'IMG_0042.HEIC', { type: 'image/heic' })
    const lourd = new File(['%PDF-1.7'], 'scan-complet.pdf', { type: 'application/pdf' })
    Object.defineProperty(lourd, 'size', { value: 25 * 1024 * 1024 })
    const champ = container.querySelector('input[type="file"][multiple]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [heic, lourd] } }) })

    // Lu dans `textContent` : `getByText` ramène l'insécable à une espace. Les deux fichiers partent en parallèle,
    // leurs refus arrivent dans l'ordre de leurs réponses.
    const erreur = await waitFor(() => {
      const texte = container.querySelector('.error-text')?.textContent ?? ''
      // Une photo d'iPhone : le refus dit le remède (relecture adverse du 12/12/2026), et celui de l'espace client, son bouton
      // « Prendre une photo » (relecture adverse du dépôt depuis un iPhone, 19/12/2026).
      expect(texte).toContain(typo('IMG_0042.HEIC : format HEIC (une photo d’iPhone) non pris en charge : la photo est à enregistrer en JPEG avant d’être déposée (sur l’iPhone, Réglages › Appareil photo › Formats › « Le plus compatible »), ou la photo se prend par le bouton « Prendre une photo », qui l’envoie en JPEG.'))
      return texte
    })
    expect(erreur).toContain(typo('scan-complet.pdf : il pèse 25 Mo, au-delà des 20 Mo qu’une pièce peut peser.'))
    // Le refus se dit aussi à qui n'a pas l'écran sous les yeux, comme l'avis et le succès (`status`) : banc, 360 px, 18/12/2026.
    expect(container.querySelector('.error-text')?.getAttribute('role')).toBe('alert')
  })

  it('drapeau levé, une conversion ratée : le refus d’hier et son remède, rien d’envoyé', async () => {
    conversion.prevue = true
    try {
      poser()
      await deposerReellement()
      const { container } = await monter()
      const heic = new File([new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63])], 'IMG_0042.HEIC', { type: 'image/heic' })
      const champ = container.querySelector('input[type="file"][multiple]') as HTMLInputElement
      await act(async () => { fireEvent.change(champ, { target: { files: [heic] } }) })
      await waitFor(() => {
        expect(container.querySelector('.error-text')?.textContent ?? '').toContain(typo('IMG_0042.HEIC : format HEIC (une photo d’iPhone) non pris en charge'))
      })
      expect(screen.queryByTestId('photos-converties')).toBeNull()
      expect(screen.queryByTestId('depot-reussi')).toBeNull()
    } finally {
      conversion.prevue = false
    }
  })

  it('un fichier glissé d’un format refusé est dit, comme un fichier choisi', async () => {
    poser()
    await deposerReellement()
    const { container } = await monter()
    const zone = screen.getByText('Glisse tes fichiers ici').closest('.card') as HTMLElement
    const tableur = new File(['PK'], 'compte.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    await act(async () => { fireEvent.drop(zone, { dataTransfer: { files: [tableur] } }) })

    // Le dépôt du praticien prend aussi un relevé OFX ou QIF (PRAT-OFX-Q1 (A)) : le refus le dit, le sélecteur le propose.
    await screen.findByText('compte.xlsx : format non pris en charge (une pièce se dépose en PDF, JPEG, PNG ou CSV, un relevé bancaire aussi en OFX ou en QIF).')
    expect(container.querySelector('input[type="file"][multiple]')?.getAttribute('accept')).toBe('.pdf,.jpg,.jpeg,.png,.csv,.ofx,.qif')
    // La borne se dit avant le choix, sous la zone de dépôt.
    expect(zone.textContent).toContain('plusieurs pièces à la fois, un fichier par pièce, 20 Mo au plus chacun.')
  })
})

// LE DÉPÔT PAR PETITS LOTS, LA LECTURE RATÉE DITE, UN SEUL RECHARGEMENT (relecture du 04/11/2026, D5, D6, D8 ; PIECES-Q4 et
// Q5). Le dépôt est simulé et TENU par le test : c'est ce qui laisse voir combien de fichiers sont lus à la fois.
describe('ClientUpload — trois lectures à la fois, et ce que la lecture n’a pas rendu', () => {
  /** Un dépôt que le test libère fichier par fichier ; il écrit sa pièce, comme la base, à sa libération. */
  function depotsTenus() {
    const tenus = new Map<string, () => void>()
    let enVol = 0
    let maxEnVol = 0
    faux.deposer.mockImplementation((_dossier: string, fichier: File) => {
      enVol += 1
      maxEnVol = Math.max(maxEnVol, enVol)
      return new Promise((resoudre) => {
        tenus.set(fichier.name, () => {
          enVol -= 1
          faux.parTable.pieces = [...faux.parTable.pieces, piece({ id: fichier.name, nom_fichier: fichier.name, created_at: '2026-09-25T10:00:00Z' })]
          resoudre({ statut: 'ok', cible: { type: 'piece', id: fichier.name } })
        })
      })
    })
    return {
      liberer: (nom: string) => act(async () => { tenus.get(nom)?.() }),
      get maxEnVol() { return maxEnVol },
      get enVol() { return enVol },
    }
  }

  it('un lot de cinq photos : trois lues à la fois, les autres « En attente… », et un seul rechargement à la fin', async () => {
    poser()
    const depots = depotsTenus()
    const { container } = await monter()
    const lecturesAvant = faux.demandees.filter((t) => t === 'pieces').length

    await deposer(container, ['1.jpg', '2.jpg', '3.jpg', '4.jpg', '5.jpg'])
    expect(faux.deposer).toHaveBeenCalledTimes(3)
    expect(screen.getAllByText('En attente…')).toHaveLength(2)
    expect(screen.getAllByText('Analyse en cours…')).toHaveLength(3)

    await depots.liberer('2.jpg')
    await waitFor(() => expect(faux.deposer).toHaveBeenCalledTimes(4))
    expect(faux.deposer.mock.calls.map((a) => (a[1] as File).name)).toEqual(['1.jpg', '2.jpg', '3.jpg', '4.jpg'])
    // Aucun rechargement par fichier fini (D8).
    expect(faux.demandees.filter((t) => t === 'pieces').length).toBe(lecturesAvant)

    for (const nom of ['1.jpg', '3.jpg', '4.jpg']) await depots.liberer(nom)
    await waitFor(() => expect(faux.deposer).toHaveBeenCalledTimes(5))
    await depots.liberer('5.jpg')
    await screen.findByText('5.jpg')
    expect(depots.maxEnVol).toBe(3)
    expect(faux.demandees.filter((t) => t === 'pieces').length).toBe(lecturesAvant + 1)
  })

  it('deux lots lancés coup sur coup partagent les trois places', async () => {
    poser()
    const depots = depotsTenus()
    const { container } = await monter()
    const champ = container.querySelector('input[type="file"][multiple]') as HTMLInputElement
    const fichiers = (noms: string[]) => noms.map((nom) => new File(['x'], nom, { type: 'image/jpeg' }))
    await act(async () => {
      fireEvent.change(champ, { target: { files: fichiers(['a1.jpg', 'a2.jpg']) } })
      fireEvent.change(champ, { target: { files: fichiers(['b1.jpg', 'b2.jpg']) } })
    })
    expect(faux.deposer).toHaveBeenCalledTimes(3)
    expect(depots.enVol).toBe(3)
    for (const nom of ['a1.jpg', 'a2.jpg', 'b1.jpg']) await depots.liberer(nom)
    await waitFor(() => expect(faux.deposer).toHaveBeenCalledTimes(4))
    await depots.liberer('b2.jpg')
    expect(depots.maxEnVol).toBe(3)
  })

  // RELECTURE ADVERSE DU DÉPÔT DU PRATICIEN (12/12/2026). Deux lots qui se chevauchent — une photo prise pendant qu'un lot se
  // lit encore, le cas ordinaire au téléphone, chaque photo faisant son lot — : le bilan du lot fini le dernier REMPLAÇAIT celui
  // de l'autre. Le succès d'un fichier envoyé, la lecture non aboutie d'un autre, disparaissaient sous un refus venu après.
  it('deux lots qui se chevauchent : le bilan dit les fichiers des deux, pas seulement celui du lot fini le dernier', async () => {
    poser()
    const tenus = new Map<string, () => void>()
    faux.deposer.mockImplementation((_dossier: string, fichier: File) => new Promise((resoudre) => {
      tenus.set(fichier.name, () => resoudre(fichier.name === 'refus.jpg'
        ? { statut: 'erreur', message: 'refusé par la base' }
        : { statut: 'ok', cible: { type: 'piece', id: fichier.name }, lectureNonAboutie: true }))
    }))
    const { container } = await monter()
    const champ = container.querySelector('input[type="file"][multiple]') as HTMLInputElement
    const photo = (nom: string) => new File(['x'], nom, { type: 'image/jpeg' })
    await act(async () => {
      fireEvent.change(champ, { target: { files: [photo('refus.jpg')] } })
      fireEvent.change(champ, { target: { files: [photo('ticket.jpg')] } })
    })
    // Le second lot finit d'abord : son fichier est envoyé, sa lecture n'a pas abouti.
    await act(async () => { tenus.get('ticket.jpg')?.() })
    expect((await screen.findByTestId('depot-reussi')).textContent).toBe('1 fichier envoyé')
    await screen.findByText('ticket.jpg : déposé, la lecture n’a pas abouti : ton cabinet le complétera.')
    // Le premier finit ensuite, refusé : son refus s'ajoute, rien de ce qui est déjà dit ne s'efface.
    await act(async () => { tenus.get('refus.jpg')?.() })
    await screen.findByText('refus.jpg : refusé par la base.')
    expect(screen.getByTestId('depot-reussi').textContent).toBe('1 fichier envoyé')
    expect(screen.getByText('ticket.jpg : déposé, la lecture n’a pas abouti : ton cabinet le complétera.')).toBeTruthy()

    // Un lot qui part quand plus rien n'est en vol repart d'un bilan vierge.
    faux.deposer.mockResolvedValue({ statut: 'ok', cible: { type: 'piece', id: 'neuve' } })
    await act(async () => { fireEvent.change(champ, { target: { files: [photo('neuve.jpg')] } }) })
    await waitFor(() => expect(screen.queryByText('refus.jpg : refusé par la base.')).toBeNull())
    expect(screen.getByTestId('depot-reussi').textContent).toBe('1 fichier envoyé')
    expect(screen.queryByText(/ticket\.jpg : déposé/)).toBeNull()
  })

  it('dit les fichiers déposés dont la lecture n’a pas abouti, et la ligne d’une pièce que rien n’a lue', async () => {
    poser()
    faux.deposer.mockImplementation(async (_dossier: string, fichier: File) => {
      faux.parTable.pieces = [...faux.parTable.pieces, piece({
        id: fichier.name, nom_fichier: fichier.name, montant_ttc: null, confiance: null, created_at: '2026-09-25T10:00:00Z',
      })]
      return { statut: 'ok', cible: { type: 'piece', id: fichier.name }, lectureNonAboutie: true }
    })
    const { container } = await monter()
    await deposer(container, ['ticket.jpg'])
    await screen.findByText('ticket.jpg : déposé, la lecture n’a pas abouti : ton cabinet le complétera.')
    within(screen.getByText('ticket.jpg').closest('tr') as HTMLElement)
      .getByText('Facture — lecture non aboutie, ton cabinet la complétera')
  })

  it('un PDF de plus de 10 Mo se dit avant l’envoi : gardé de côté sur « Annuler », déposé sur « OK »', async () => {
    poser()
    faux.deposer.mockResolvedValue({ statut: 'ok', cible: { type: 'piece', id: 'p' } })
    const { container } = await monter()
    const champ = container.querySelector('input[type="file"][multiple]') as HTMLInputElement
    const lourd = new File(['%PDF-1.7'], 'scan.pdf', { type: 'application/pdf' })
    Object.defineProperty(lourd, 'size', { value: 15 * 1024 * 1024 })
    const photo = new File(['x'], 'photo.jpg', { type: 'image/jpeg' })

    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await act(async () => { fireEvent.change(champ, { target: { files: [lourd, photo] } }) })
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(confirmer.mock.calls[0][0]).toMatch(/scan\.pdf \(15 Mo\) dépasse les 10 Mo que la lecture automatique accepte/)
    expect(confirmer.mock.calls[0][0]).toMatch(/scinder/)
    await waitFor(() => expect(faux.deposer).toHaveBeenCalledTimes(1))
    expect((faux.deposer.mock.calls[0][1] as File).name).toBe('photo.jpg')

    confirmer.mockReturnValue(true)
    await act(async () => { fireEvent.change(champ, { target: { files: [lourd] } }) })
    await waitFor(() => expect(faux.deposer).toHaveBeenCalledTimes(2))
    expect((faux.deposer.mock.calls[1][1] as File).name).toBe('scan.pdf')
    confirmer.mockRestore()
  })

  it('une relecture plus lente que la suivante n’écrit plus en dernier (D8)', async () => {
    poser({ pieces: [piece({ id: 'a', nom_fichier: 'ancienne.pdf' })] })
    faux.deposer.mockResolvedValue({ statut: 'ok', cible: { type: 'piece', id: 'x' } })
    const { container } = await monter()

    // Le premier lot finit : sa relecture part, et la base la retient.
    const liberer = retenir('pieces')
    await deposer(container, ['un.jpg'])
    await waitFor(() => expect(faux.demandees.filter((t) => t === 'pieces')).toHaveLength(2))
    // Le second lot finit : sa relecture rend la base d'aujourd'hui.
    faux.retenues.delete('pieces')
    faux.parTable.pieces = [piece({ id: 'b', nom_fichier: 'recente.pdf' })]
    await deposer(container, ['deux.jpg'])
    await screen.findByText('recente.pdf')
    // La première rend enfin… une base d'avant : elle ne s'écrit plus par-dessus.
    faux.parTable.pieces = [piece({ id: 'a', nom_fichier: 'ancienne.pdf' })]
    await act(async () => { liberer() })
    await laisserPasserUnTour()
    screen.getByText('recente.pdf')
    expect(screen.queryByText('ancienne.pdf')).toBeNull()
  })
})

// LE TRI PAR UN TOUCHER SUR L'EN-TÊTE (demande du cabinet du 16/11/2026, lib/triDesTableaux.ts).
describe('ClientUpload — le tri par l’en-tête', () => {
  it('croissant, décroissant, puis l’ordre d’origine (le plus récent d’abord), et aria-sort le dit', async () => {
    poser({
      pieces: [
        piece({ id: 'p1', nom_fichier: 'b.pdf', created_at: '2026-09-03T08:00:00Z' }),
        piece({ id: 'p2', nom_fichier: 'C.pdf', created_at: '2026-09-02T08:00:00Z' }),
        piece({ id: 'p3', nom_fichier: 'a.pdf', created_at: '2026-09-01T08:00:00Z' }),
      ],
    })
    await monter()
    const noms = () => [...document.querySelectorAll('tbody td[data-libelle="Fichier"]')].map((t) => t.textContent)
    const enTete = () => screen.getByRole('button', { name: /^Fichier/ })
    expect(noms()).toEqual(['b.pdf', 'C.pdf', 'a.pdf'])
    await act(async () => { fireEvent.click(enTete()) })
    expect(noms()).toEqual(['a.pdf', 'b.pdf', 'C.pdf'])
    expect(enTete().closest('th')!.getAttribute('aria-sort')).toBe('ascending')
    await act(async () => { fireEvent.click(enTete()) })
    expect(noms()).toEqual(['C.pdf', 'b.pdf', 'a.pdf'])
    await act(async () => { fireEvent.click(enTete()) })
    expect(noms()).toEqual(['b.pdf', 'C.pdf', 'a.pdf'])
    expect(enTete().closest('th')!.getAttribute('aria-sort')).toBe('none')
  })
})
