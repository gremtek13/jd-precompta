import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import ImportDossierModal from './ImportDossierModal'
import { DepotSansSaLigne, fichierLaisseAuCabinet } from '../../lib/orphelinDuDepot'
import { hashFichier } from '../../lib/extraction'

// L'écran où le défaut a RÉELLEMENT eu lieu : deux clics rapprochés sur « Importer » faisaient
// entrer deux exécutions dans lancerImport(), chacune repartant avec SON ensemble d'empreintes
// (chargerHashsExistants est appelé une fois par exécution) — deux boucles parallèles aveugles
// l'une à l'autre. Constaté sur un import réel : 141 lignes pour 78 fichiers.
//
// Le test porte donc sur le nombre d'appels à chargerHashsExistants autant que sur celui des
// imports : c'est ce jeu d'empreintes dupliqué qui rendait le dédoublonnage inopérant.
const faux = vi.hoisted(() => ({
  chargerHashs: vi.fn(),
  importer: vi.fn(),
  resoudreHashs: null as null | (() => void),
  rejeterHashs: null as null | ((e: unknown) => void),
  // Relecture adverse du 12/12/2026 (lot 35) : la session qui ne se relit plus, les sous-dossiers créés et ceux que la base a
  // déjà (l'index unique (dossier_id, nom) refuse le second en 23505), ce que rend chaque import.
  sansSession: false,
  sousDossiersCrees: [] as string[],
  sousDossiersEnBase: new Map<string, string>(),
  reponses: [] as (() => Promise<unknown>)[],
  // Les empreintes que rend la lecture de la liste des fichiers du dossier (12/12/2026, la reprise d'un import coupé).
  empreintesRelues: new Set<string>(),
}))

// Ce que la fenêtre écarte au choix se juge par les VRAIES bornes du seau (lib/bornesStockage.ts, ligne 22.6).
// Le refus d'un bordereau (BOR6, drapeau levé le 20/11/2026) lirait le PDF choisi par pdf.js, dont le premier chargement sous
// jsdom dépasse l'`act` du choix : ce test garde un verrou, pas la lecture (bornesStockageBordereaux.test.ts la garde) ;
// le PDF choisi n'est pas un bordereau.
vi.mock('../../lib/refusDesBordereauxLecture', () => ({ bordereauDansLeFichier: () => Promise.resolve(false) }))

vi.mock('../../lib/importFichiers', () => ({
  chargerHashsExistants: (...args: unknown[]) => {
    faux.chargerHashs(...args)
    // Laissée en attente : c'est la fenêtre réelle pendant laquelle le second clic arrive.
    return new Promise((resoudre, rejeter) => {
      faux.resoudreHashs = () => resoudre(new Set(faux.empreintesRelues))
      faux.rejeterHashs = rejeter
    })
  },
  importerFichierDossier: (...args: unknown[]) => {
    faux.importer(...args)
    const suivante = faux.reponses.shift()
    return suivante ? suivante() : Promise.resolve({ statut: 'ok', message: 'Importé' })
  },
}))

// LA PHOTO HEIC CONVERTIE EN JPEG (drapeau `CONVERSION_HEIC_PREVUE`, lib/pieceADeposer.ts), levé ici par un accesseur : la
// conversion simulée (jsdom n'a pas de canevas) rend un JPEG fixe pour un nom en « .HEIC », le même objet à chaque appel, comme la
// `WeakMap` du vrai module. Baissé (par défaut), le module réel, à l'octet.
const conversion = vi.hoisted(() => ({ prevue: false, rendus: new WeakMap<File, File>() }))
vi.mock('../../lib/pieceADeposer', async (importOriginal) => {
  const reel = await importOriginal<typeof import('../../lib/pieceADeposer')>()
  const { refusDUnePiece } = await import('../../lib/bornesStockage')
  const fichierADeposer = async (f: File) => {
    if (!conversion.prevue || !f.name.endsWith('.HEIC')) return reel.fichierADeposer(f)
    let jpeg = conversion.rendus.get(f)
    if (jpeg === undefined) {
      jpeg = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], f.name.replace(/\.HEIC$/, '.jpg'), { type: 'image/jpeg' })
      conversion.rendus.set(f, jpeg)
    }
    return { fichier: jpeg, convertie: { nomOriginal: f.name, original: f } }
  }
  return { ...reel, fichierADeposer, refusDUnePieceADeposer: async (f: File) => refusDUnePiece((await fichierADeposer(f)).fichier) }
})

vi.mock('../../lib/supabase', () => ({
  supabase: {
    auth: { getUser: () => Promise.resolve({ data: { user: faux.sansSession ? null : { id: 'utilisateur-de-test' } }, error: null }) },
    from: (table: string) => {
      if (table !== 'sous_dossiers') throw new Error(`Table non attendue dans ce test : ${table}`)
      const filtres: Record<string, unknown> = {}
      let nom = ''
      const chaine = {
        insert: (ligne: { nom: string }) => { nom = ligne.nom; return chaine },
        select: () => chaine,
        eq: (colonne: string, valeur: unknown) => { filtres[colonne] = valeur; return chaine },
        single: () => {
          const deja = faux.sousDossiersEnBase.get(nom)
          if (deja) return Promise.resolve({ data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "sous_dossiers_dossier_id_nom_key"' } })
          const id = `sd-${faux.sousDossiersCrees.length + 1}`
          faux.sousDossiersCrees.push(nom)
          faux.sousDossiersEnBase.set(nom, id)
          return Promise.resolve({ data: { id, nom }, error: null })
        },
        maybeSingle: () => {
          const id = faux.sousDossiersEnBase.get(String(filtres.nom))
          return Promise.resolve({ data: id ? { id } : null, error: null })
        },
      }
      return chaine
    },
  },
}))

function reinitialiser() {
  faux.chargerHashs.mockClear()
  faux.importer.mockClear()
  faux.sansSession = false
  faux.sousDossiersCrees = []
  faux.sousDossiersEnBase = new Map()
  faux.reponses = []
  faux.empreintesRelues = new Set()
}

function fichierDans(chemin: string, contenu = 'x'): File {
  const nom = chemin.split('/').pop() ?? chemin
  const fichier = new File([contenu], nom, { type: 'application/pdf' })
  Object.defineProperty(fichier, 'webkitRelativePath', { value: chemin })
  return fichier
}

async function choisir(fichiers: File[], props: Partial<{ onClose: () => void; onImported: () => unknown }> = {}) {
  render(<ImportDossierModal dossierId="dossier-de-test" sousDossiers={[]} onClose={props.onClose ?? (() => {})} onImported={props.onImported ?? (() => {})} />)
  const champ = document.getElementById('dossier') as HTMLInputElement
  await act(async () => { fireEvent.change(champ, { target: { files: fichiers } }) })
}

describe('ImportDossierModal', () => {
  it("n'importe qu'une fois quand « Importer » est cliqué deux fois de suite", async () => {
    render(
      <ImportDossierModal
        dossierId="dossier-de-test"
        sousDossiers={[]}
        onClose={() => {}}
        onImported={() => {}}
      />,
    )

    const champ = document.getElementById('dossier') as HTMLInputElement
    await act(async () => {
      fireEvent.change(champ, { target: { files: [new File(['x'], 'facture.pdf', { type: 'application/pdf' })] } })
    })

    // Les deux clics dans le MÊME `act` : deux `fireEvent.click` de suite rendraient le composant
    // entre les deux, donc le second tomberait sur un bouton déjà `disabled={running}` — le test
    // resterait vert avec le défaut réinstallé (voir VehiculesCard.test.tsx).
    const bouton = screen.getByRole('button', { name: /Importer 1 fichier/ })
    await act(async () => {
      bouton.click()
      bouton.click()
    })

    expect(faux.chargerHashs).toHaveBeenCalledTimes(1)
    expect(faux.importer).not.toHaveBeenCalled()

    await act(async () => { faux.resoudreHashs?.() })
    expect(faux.importer).toHaveBeenCalledTimes(1)
  })
})

// UN IMPORT QUI ÉCHOUE AVANT LA BOUCLE ANNONÇAIT « 0 EN ERREUR ».
//
// `chargerHashsExistants` LÈVE délibérément quand les empreintes ne peuvent pas se dire complètes
// (lib/importFichiers). Ce `try` n'avait aucun `catch` : l'exception s'échappait d'un gestionnaire
// d'`onClick`, que personne n'attend — rejet non capturé, aucun message — et le `finally` posait
// quand même `done`. Or le résumé ne s'affiche QUE si `done` : l'écran écrivait alors
// « 0 importé(s), 0 déjà importé(s), 0 en erreur », c'est-à-dire une bonne nouvelle fabriquée
// (CLAUDE.md, « le vide est une AFFIRMATION ») au moment précis où tout avait échoué.
describe('ImportDossierModal — un échec avant la boucle', () => {
  it("nomme la cause et n'annonce pas « 0 en erreur »", async () => {
    render(
      <ImportDossierModal
        dossierId="dossier-de-test"
        sousDossiers={[]}
        onClose={() => {}}
        onImported={() => {}}
      />,
    )
    const champ = document.getElementById('dossier') as HTMLInputElement
    await act(async () => {
      fireEvent.change(champ, { target: { files: [new File(['x'], 'facture.pdf', { type: 'application/pdf' })] } })
    })
    await act(async () => { screen.getByRole('button', { name: /Importer 1 fichier/ }).click() })
    await act(async () => { faux.rejeterHashs?.(new Error('Empreintes illisibles')) })

    expect(screen.getByText(/Empreintes illisibles/)).toBeTruthy()
    expect(screen.queryByText(/0 en erreur/)).toBeNull()
    // `done` n'est observable que par le libellé du bouton de gauche.
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeTruthy()
    // Le verrou est relâché : le bouton d'import est toujours là et repart.
    await act(async () => { screen.getByRole('button', { name: /Importer 1 fichier/ }).click() })
    expect(faux.chargerHashs).toHaveBeenCalledTimes(2)
  })

  // GARDE SYMÉTRIQUE — sans lui, « pas de 0 en erreur » serait satisfait par un écran qui n'affiche
  // jamais son résumé, et « la cause est nommée » par un écran qui crie toujours à l'erreur.
  it('affiche bien son résumé quand l’import aboutit', async () => {
    faux.chargerHashs.mockClear()
    render(
      <ImportDossierModal
        dossierId="dossier-de-test"
        sousDossiers={[]}
        onClose={() => {}}
        onImported={() => {}}
      />,
    )
    const champ = document.getElementById('dossier') as HTMLInputElement
    await act(async () => {
      fireEvent.change(champ, { target: { files: [new File(['x'], 'facture.pdf', { type: 'application/pdf' })] } })
    })
    await act(async () => { screen.getByRole('button', { name: /Importer 1 fichier/ }).click() })
    await act(async () => { faux.resoudreHashs?.() })

    expect(screen.getByText(/1 importé, 0 déjà importé, 0 en erreur/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Fermer' })).toBeTruthy()
  })
})

// LES BORNES DU SEAU DES PIÈCES (ligne 22.6), au choix du dossier : un export de logiciel, un document Word ou une photo
// HEIC rangés dans le dossier choisi sont écartés avant tout envoi, et comptés avec leur raison, sans leur nom.
describe('ImportDossierModal — les bornes du seau', () => {
  function monterLaFenetre() {
    faux.importer.mockClear()
    render(<ImportDossierModal dossierId="dossier-de-test" sousDossiers={[]} onClose={() => {}} onImported={() => {}} />)
    return document.getElementById('dossier') as HTMLInputElement
  }

  it('compte ce qui est écarté, et ne retient que le reste', async () => {
    const champ = monterLaFenetre()
    const lourd = new File(['%PDF-1.7'], 'scan.pdf', { type: 'application/pdf' })
    Object.defineProperty(lourd, 'size', { value: 21 * 1024 * 1024 })
    await act(async () => {
      fireEvent.change(champ, { target: { files: [new File(['PK'], 'notes.docx'), lourd, new File(['x'], 'releve.csv')] } })
    })
    expect([...document.querySelectorAll('p.muted')].map((p) => p.textContent).find((t) => t?.startsWith('1 fichier')))
      .toBe('1 fichier à importer — 2 ignorés : 1 au format non pris en charge ; 1 au-delà de 20\u00a0Mo (21\u00a0Mo)')
    expect(screen.queryByText('notes.docx')).toBeNull()
    expect(screen.getByText('releve.csv')).toBeTruthy()
  })

  it('un dossier dont rien n’est retenu le dit', async () => {
    const champ = monterLaFenetre()
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['GIF89a'], 'animation.gif')] } }) })
    expect(screen.getByText(/Aucun fichier à importer/).textContent)
      .toBe('Aucun fichier à importer dans ce dossier — 1 ignoré : 1 au format non pris en charge.')
  })
})

// RELECTURE ADVERSE DE L'IMPORT EN LOT DU CABINET (12/12/2026, lot 35) : un premier praticien réel arrive, ses pièces entrent en lot.
describe('ImportDossierModal — la relecture adverse du lot', () => {
  it('une session qui ne se relit plus : rien ne part, rien ne se crée, et c’est dit en français', async () => {
    reinitialiser()
    faux.sansSession = true
    await choisir([fichierDans('Praticien/Achats/a.pdf'), fichierDans('Praticien/Achats/b.pdf', 'y')])
    await act(async () => { screen.getByRole('button', { name: /Importer 2 fichiers/ }).click() })
    await act(async () => { faux.resoudreHashs?.() })
    expect(faux.importer).not.toHaveBeenCalled()
    expect(faux.sousDossiersCrees).toEqual([])
    expect(document.body.textContent).not.toMatch(/Cannot read|null/)
    expect(screen.getByText(/votre session n’a pas pu être relue/)).toBeTruthy()
    expect(screen.queryByText(/en erreur/)).toBeNull()
  })

  it('les empreintes illisibles : aucun sous-dossier n’est créé avant elles', async () => {
    reinitialiser()
    await choisir([fichierDans('Praticien/Achats/a.pdf')])
    await act(async () => { screen.getByRole('button', { name: /Importer 1 fichier/ }).click() })
    await act(async () => { faux.rejeterHashs?.(new Error('Empreintes illisibles')) })
    expect(faux.sousDossiersCrees).toEqual([])
    expect(document.body.textContent).not.toMatch(/`|index unique|dossier_id/)
  })

  it('un sous-dossier que la base a déjà, absent de la liste de l’onglet : repris, jamais un import bloqué', async () => {
    reinitialiser()
    faux.sousDossiersEnBase.set('Praticien / Achats', 'sd-existant')
    await choisir([fichierDans('Praticien/Achats/a.pdf')])
    await act(async () => { screen.getByRole('button', { name: /Importer 1 fichier/ }).click() })
    await act(async () => { faux.resoudreHashs?.() })
    expect(faux.importer).toHaveBeenCalledTimes(1)
    expect((faux.importer.mock.calls[0][0] as { sousDossierId: string }).sousDossierId).toBe('sd-existant')
    expect(screen.getByText(/1 importé, 0 déjà importé, 0 en erreur/)).toBeTruthy()
  })

  it('un lot dont un fichier échoue : le bilan compte chacun, la ligne dit pourquoi, les suivants partent', async () => {
    reinitialiser()
    faux.reponses = [
      () => Promise.resolve({ statut: 'ok', message: 'Importé' }),
      () => Promise.reject(new Error('refus de la base ; le fichier envoyé n’a pas pu être retiré : il reste dans le dossier')),
      () => Promise.resolve({ statut: 'doublon', message: 'Déjà présent dans ce dossier — ignoré' }),
      () => Promise.resolve({ statut: 'ok', message: 'Importé' }),
    ]
    await choisir(['a', 'b', 'c', 'd'].map((n) => fichierDans(`Praticien/${n}.pdf`, n)))
    await act(async () => { screen.getByRole('button', { name: /Importer 4 fichiers/ }).click() })
    await act(async () => { faux.resoudreHashs?.() })
    expect(faux.importer).toHaveBeenCalledTimes(4)
    expect(screen.getByText(/2 importés, 1 déjà importé, 1 en erreur/)).toBeTruthy()
    expect(screen.getByText(/il reste dans le dossier/)).toBeTruthy()
  })

  // RELECTURE ADVERSE DE L'IMPORT EN LOT (12/12/2026) : un fichier resté au stockage ne se disait que sur sa ligne, parmi deux
  // cents. Le bilan du haut les compte, sur l'erreur TYPÉE (`DepotSansSaLigne`) : une erreur ordinaire qui porte le même texte
  // ne compte pas — le bilan ne relit pas les messages.
  it('le bilan compte les fichiers restés au stockage, sur l’erreur typée, jamais sur son texte', async () => {
    reinitialiser()
    const reste = `permission denied ; ${fichierLaisseAuCabinet('reste', 1)}`
    faux.reponses = [
      () => Promise.reject(new DepotSansSaLigne(reste, 'reste')),
      // Une issue incertaine qui n'est pas une coupure (une coupure arrête le lot depuis le 12/12/2026, plus bas).
      () => Promise.reject(new DepotSansSaLigne(`l’enregistrement n’a rien rendu ; ${fichierLaisseAuCabinet('incertain', 1)}`, 'incertain')),
      () => Promise.reject(new DepotSansSaLigne(reste, 'reste')),
      () => Promise.reject(new Error(reste)),
      () => Promise.resolve({ statut: 'ok', message: 'Importé' }),
    ]
    await choisir(['a', 'b', 'c', 'd', 'e'].map((n) => fichierDans(`Praticien/${n}.pdf`, n)))
    await act(async () => { screen.getByRole('button', { name: /Importer 5 fichiers/ }).click() })
    await act(async () => { faux.resoudreHashs?.() })
    expect(screen.getByText(/1 importé, 0 déjà importé, 4 en erreur \(dont 2 fichiers restés au stockage et 1 fichier peut-être resté au stockage\)/)).toBeTruthy()
    expect(screen.getByText(/l’enregistrement n’a rien rendu ; /)).toBeTruthy()
  })

  it('sans fichier laissé, le bilan ne dit rien de plus', async () => {
    reinitialiser()
    faux.reponses = [() => Promise.reject(new Error('refusé'))]
    await choisir([fichierDans('Praticien/a.pdf')])
    await act(async () => { screen.getByRole('button', { name: /Importer 1 fichier/ }).click() })
    await act(async () => { faux.resoudreHashs?.() })
    expect(screen.getByText(/0 importé, 0 déjà importé, 1 en erreur$/)).toBeTruthy()
  })

  it('Échap pendant l’import ne ferme pas la fenêtre', async () => {
    reinitialiser()
    const fermer = vi.fn()
    await choisir([fichierDans('Praticien/a.pdf')], { onClose: fermer })
    await act(async () => { screen.getByRole('button', { name: /Importer 1 fichier/ }).click() })
    await act(async () => { fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' }) })
    expect(fermer).not.toHaveBeenCalled()
    await act(async () => { faux.resoudreHashs?.() })
  })
})

// UN IMPORT COUPÉ PAR LE RÉSEAU S'ARRÊTE, ET SE REPREND SANS FERMER LA FENÊTRE (12/12/2026, lib/importCoupe.ts). Rouge avant : la
// boucle passait au fichier suivant, qui partait dans le même vide ; la liste se relisait après le verrou relâché ; et seule la
// fermeture de la fenêtre permettait de recommencer — tous les fichiers à rechoisir.
describe('ImportDossierModal — une connexion coupée', () => {
  const coupure = () => Promise.reject(new DepotSansSaLigne(`la connexion à internet s’est coupée ; ${fichierLaisseAuCabinet('envoi_sans_reponse', 1)}`, 'envoi_sans_reponse'))
  const nomsImportes = () => faux.importer.mock.calls.map((appel) => (appel[0] as { file: File }).file.name)

  async function importerQuatre(onImported: () => unknown = () => {}) {
    const fichiers = ['a', 'b', 'c', 'd'].map((n) => fichierDans(`Praticien/${n}.pdf`, n))
    await choisir(fichiers, { onImported })
    await act(async () => { screen.getByRole('button', { name: /Importer 4 fichiers/ }).click() })
    await act(async () => { faux.resoudreHashs?.() })
    return fichiers
  }

  it('l’envoi coupé arrête le lot : le fichier en cours peut-être envoyé, les suivants non envoyés, le compte « N sur M »', async () => {
    reinitialiser()
    faux.reponses = [() => Promise.resolve({ statut: 'ok', message: 'Importé' }), coupure]
    await importerQuatre()
    expect(faux.importer).toHaveBeenCalledTimes(2)
    expect(screen.getByText('La connexion à internet s’est coupée pendant l’import, qui s’est arrêté : 1 fichier importé sur 4. Le '
      + 'fichier en cours est peut-être envoyé, les 2 suivants n’ont pas été envoyés. Une fois le réseau revenu, « Relire la liste » '
      + 'dit ce qui reste à reprendre ; « Reprendre l’import » ne renvoie alors que cela.')).toBeTruthy()
    expect(screen.getByText(/^Peut-être envoyé : /).className).toContain('badge-warning')
    expect(screen.getAllByText('Non envoyé : la connexion s’est coupée sur un fichier précédent')).toHaveLength(2)
  })

  it('la liste se relit avant que le verrou se relâche', async () => {
    reinitialiser()
    let relacher: () => void = () => {}
    const onImported = vi.fn(() => new Promise<void>((resoudre) => { relacher = resoudre }))
    faux.reponses = [coupure]
    await importerQuatre(onImported)
    expect(onImported).toHaveBeenCalledTimes(1)
    expect((screen.getByRole('button', { name: 'Fermer' }) as HTMLButtonElement).disabled).toBe(true)
    await act(async () => { relacher() })
    expect((screen.getByRole('button', { name: 'Fermer' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('la reprise ne relance que le fichier en cours, absent de la liste relue en entier, et les suivants', async () => {
    reinitialiser()
    faux.reponses = [() => Promise.resolve({ statut: 'ok', message: 'Importé' }), coupure]
    await importerQuatre()
    expect(screen.queryByRole('button', { name: 'Reprendre l’import' })).toBeNull()
    await act(async () => { screen.getByRole('button', { name: 'Relire la liste' }).click() })
    await act(async () => { faux.resoudreHashs?.() })
    expect(faux.chargerHashs).toHaveBeenCalledTimes(2)
    expect(await screen.findByText(/La liste relue en entier : 3 fichiers restent à reprendre\./)).toBeTruthy()
    faux.importer.mockClear()
    await act(async () => { screen.getByRole('button', { name: 'Reprendre l’import' }).click() })
    await act(async () => { faux.resoudreHashs?.() })
    expect(nomsImportes()).toEqual(['b.pdf', 'c.pdf', 'd.pdf'])
    expect(screen.getByText(/4 importés, 0 déjà importé, 0 en erreur/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Reprendre l’import' })).toBeNull()
  })

  // RELECTURE ADVERSE DE LA CONVERSION HEIC (19/12/2026) : la base garde l'empreinte du JPEG déposé, jamais celle de la photo
  // choisie. La liste relue après une coupure cherchait l'empreinte du HEIC : le JPEG arrivé n'y était jamais.
  it('drapeau levé, la photo HEIC en cours se cherche dans la liste relue par l’empreinte de son JPEG', async () => {
    reinitialiser()
    conversion.prevue = true
    try {
      faux.reponses = [coupure]
      const heic = new File([new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63])], 'IMG_0042.HEIC', { type: 'image/heic' })
      Object.defineProperty(heic, 'webkitRelativePath', { value: 'Praticien/IMG_0042.HEIC' })
      await choisir([heic])
      await act(async () => { screen.getByRole('button', { name: /Importer 1 fichier/ }).click() })
      await act(async () => { faux.resoudreHashs?.() })
      const { fichierADeposer } = await import('../../lib/pieceADeposer')
      faux.empreintesRelues = new Set([await hashFichier((await fichierADeposer(heic)).fichier)])
      await act(async () => { screen.getByRole('button', { name: 'Relire la liste' }).click() })
      await act(async () => { faux.resoudreHashs?.() })
      expect(await screen.findByText('Importé : retrouvé dans la liste relue')).toBeTruthy()
      expect(screen.queryByRole('button', { name: 'Reprendre l’import' })).toBeNull()
    } finally {
      conversion.prevue = false
    }
  })

  it('le fichier en cours retrouvé dans la liste relue se dit importé, et ne repart pas', async () => {
    reinitialiser()
    faux.reponses = [() => Promise.resolve({ statut: 'ok', message: 'Importé' }), coupure]
    const fichiers = await importerQuatre()
    faux.empreintesRelues = new Set([await hashFichier(fichiers[1])])
    await act(async () => { screen.getByRole('button', { name: 'Relire la liste' }).click() })
    await act(async () => { faux.resoudreHashs?.() })
    expect(await screen.findByText('Importé : retrouvé dans la liste relue')).toBeTruthy()
    faux.importer.mockClear()
    await act(async () => { screen.getByRole('button', { name: 'Reprendre l’import' }).click() })
    await act(async () => { faux.resoudreHashs?.() })
    expect(nomsImportes()).toEqual(['c.pdf', 'd.pdf'])
  })

  it('la liste relue en partie : la reprise n’est pas offerte, et l’écran le dit', async () => {
    reinitialiser()
    faux.reponses = [coupure]
    await importerQuatre()
    await act(async () => { screen.getByRole('button', { name: 'Relire la liste' }).click() })
    await act(async () => { faux.rejeterHashs?.(new Error('Empreintes des fichiers déjà importés illisibles : lecture partielle')) })
    expect(await screen.findByText(/n’a pas pu être relue en entier : on ne sait pas si le fichier en cours est arrivé/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Reprendre l’import' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Relire la liste' })).toBeTruthy()
  })
})

// RÉESSAYER LES FICHIERS EN ERREUR (IMPORTLOT-REJEU-Q1 (A), lib/rejeuDuLot.ts) : sans fermer la fenêtre ni rechoisir le dossier, le
// bouton ne renvoie que les fichiers restés en erreur qu'un nouvel essai peut faire passer, par la même boucle.
describe('ImportDossierModal — réessayer les fichiers en erreur', () => {
  const nomsImportes = () => faux.importer.mock.calls.map((appel) => (appel[0] as { file: File }).file.name)
  const definitif = () => Promise.resolve({ statut: 'erreur', message: 'Non importé : format non pris en charge', definitif: true })

  async function importerTrois() {
    faux.reponses = [
      () => Promise.resolve({ statut: 'ok', message: 'Importé' }),
      () => Promise.reject(new Error('Taux de change illisibles')),
      definitif,
    ]
    await choisir(['a', 'b', 'c'].map((n) => fichierDans(`Praticien/${n}.pdf`, n)))
    await act(async () => { screen.getByRole('button', { name: /Importer 3 fichiers/ }).click() })
    await act(async () => { faux.resoudreHashs?.() })
  }

  it('ne renvoie que le fichier rejouable, une seule fois sous deux clics, les empreintes relues avant lui', async () => {
    reinitialiser()
    await importerTrois()
    expect(screen.getByText(/1 importé, 0 déjà importé, 2 en erreur$/)).toBeTruthy()
    expect(screen.getByText(/^1 fichier en erreur peut être réessayé ; 1 autre a un refus qu’un nouvel essai ne changerait pas/)).toBeTruthy()
    const bouton = screen.getByRole('button', { name: 'Réessayer le fichier en erreur (1)' })
    faux.importer.mockClear()
    faux.chargerHashs.mockClear()
    await act(async () => {
      bouton.click()
      bouton.click()
    })
    expect(faux.chargerHashs).toHaveBeenCalledTimes(1)
    await act(async () => { faux.resoudreHashs?.() })
    expect(nomsImportes()).toEqual(['b.pdf'])
    expect(screen.getByText(/2 importés, 0 déjà importé, 1 en erreur$/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Réessayer/ })).toBeNull()
    expect(screen.getByText(/^1 fichier en erreur a un refus qu’un nouvel essai ne changerait pas .* rien n’est à réessayer\.$/)).toBeTruthy()
  })

  it('un refus rendu par la base, ou une ligne refusée dont le fichier est resté, ne se propose pas', async () => {
    reinitialiser()
    faux.reponses = [
      () => Promise.reject({ code: '42501', message: 'new row violates row-level security policy', details: null, hint: null }),
      () => Promise.reject(new DepotSansSaLigne(`refus ; ${fichierLaisseAuCabinet('reste', 1)}`, 'reste')),
    ]
    await choisir(['a', 'b'].map((n) => fichierDans(`Praticien/${n}.pdf`, n)))
    await act(async () => { screen.getByRole('button', { name: /Importer 2 fichiers/ }).click() })
    await act(async () => { faux.resoudreHashs?.() })
    expect(screen.getByText(/2 en erreur/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Réessayer/ })).toBeNull()
    expect(screen.getByText(/^2 fichiers en erreur ont un refus qu’un nouvel essai ne changerait pas/)).toBeTruthy()
  })

  it('un fichier arrivé malgré son erreur se reconnaît à son empreinte au rejeu : déjà importé, jamais doublé', async () => {
    reinitialiser()
    faux.reponses = [() => Promise.reject(new DepotSansSaLigne(`l’enregistrement n’a rien rendu ; ${fichierLaisseAuCabinet('incertain', 1)}`, 'incertain'))]
    await choisir([fichierDans('Praticien/a.pdf')])
    await act(async () => { screen.getByRole('button', { name: /Importer 1 fichier/ }).click() })
    await act(async () => { faux.resoudreHashs?.() })
    // L'importation réelle relit les empreintes et rend « doublon » : le faux rend ce que `importerFichierDossier` rendrait.
    faux.reponses = [() => Promise.resolve({ statut: 'doublon', message: 'Déjà présent dans ce dossier — ignoré' })]
    await act(async () => { screen.getByRole('button', { name: 'Réessayer le fichier en erreur (1)' }).click() })
    await act(async () => { faux.resoudreHashs?.() })
    expect(screen.getByText(/0 importé, 1 déjà importé, 0 en erreur$/)).toBeTruthy()
    expect(faux.chargerHashs).toHaveBeenCalledTimes(2)
  })

  it('un rejeu coupé par le réseau s’arrête et dit « N sur M »', async () => {
    reinitialiser()
    faux.reponses = [
      () => Promise.reject(new Error('Taux de change illisibles')),
      () => Promise.reject(new Error('Taux de change illisibles')),
    ]
    await choisir(['a', 'b'].map((n) => fichierDans(`Praticien/${n}.pdf`, n)))
    await act(async () => { screen.getByRole('button', { name: /Importer 2 fichiers/ }).click() })
    await act(async () => { faux.resoudreHashs?.() })
    faux.importer.mockClear()
    faux.reponses = [() => Promise.reject(new DepotSansSaLigne(`la connexion à internet s’est coupée ; ${fichierLaisseAuCabinet('envoi_sans_reponse', 1)}`, 'envoi_sans_reponse'))]
    await act(async () => { screen.getByRole('button', { name: 'Réessayer les fichiers en erreur (2)' }).click() })
    await act(async () => { faux.resoudreHashs?.() })
    expect(nomsImportes()).toEqual(['a.pdf'])
    expect(screen.getByText(/0 fichier importé sur 2\. Le fichier en cours est peut-être envoyé, le suivant n’a pas été envoyé\./)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Relire la liste' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Réessayer/ })).toBeNull()
  })

  it('le focus perdu après le rejeu se rend au bilan du lot', async () => {
    reinitialiser()
    await importerTrois()
    const bouton = screen.getByRole('button', { name: 'Réessayer le fichier en erreur (1)' })
    bouton.focus()
    await act(async () => { bouton.click() })
    await act(async () => { faux.resoudreHashs?.() })
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    expect(document.activeElement?.textContent).toMatch(/^3 fichiers à importer — 2 importés/)
  })
})
