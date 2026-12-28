import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import AjouterDocumentsModal from './AjouterDocumentsModal'
import { DepotSansSaLigne } from '../../lib/orphelinDuDepot'
import { hashFichier } from '../../lib/extraction'
import { champDeFichierAuClavier } from '../../test/champDeFichier'

// ONZIÈME PORTEUR DU MOTIF, ET LE JUMEAU EXACT DU DÉFAUT D'ORIGINE (voir ImportDossierModal.test).
//
// Même mécanique, à un détail près qui la rend plus fine à voir : le bouton n'est pas `disabled`,
// il est RENDU SOUS CONDITION — `{peutImporter && !running && <button …>}`. `running` étant un état
// React, les deux clics du même rendu voient tous deux le bouton présent, et deux exécutions
// entrent dans `lancerImport`. Chacune repart avec SON ensemble d'empreintes
// (`chargerHashsExistants` est appelé une fois par exécution) : deux boucles parallèles aveugles
// l'une à l'autre, donc un dédoublonnage qui ne rattrape que les paires où le minutage joue en sa
// faveur — 141 lignes pour 78 fichiers sur l'import réel qui a fait naître cette famille.
//
// ET C'EST PIRE ICI QU'À L'ORIGINE : `ImportDossierModal` importe une arborescence entière, geste
// rare et délibéré ; celui-ci est le POINT D'ENTRÉE UNIQUE ouvert depuis Pièces comme depuis
// Documents, donc le geste quotidien.
//
// POURQUOI LE BALAYAGE DU 20/09/2026 NE L'A PAS VU : il cherchait `.insert(` / `functions.invoke` /
// `storage…upload` dans le CORPS du gestionnaire. Ici ces écritures vivent dans
// `importerFichierDossier` (src/lib), donc hors du corps — seconde forme de la même panne qu'a
// révélée `FactureFormModal` par la porte `.rpc(`.
const faux = vi.hoisted(() => ({
  chargerHashs: vi.fn(),
  importer: vi.fn(),
  resoudreHashs: null as null | (() => void),
  rejeterHashs: null as null | ((e: unknown) => void),
  // Ce que rend l'import d'un fichier : un import réussi, sauf mention contraire.
  resultat: { statut: 'ok', message: 'Importé' } as Record<string, unknown>,
  // L'erreur que lève l'import d'un fichier, à la place d'un résultat (nul : aucune).
  rejet: null as unknown,
  // Les issues des imports successifs, une par appel (vide : `resultat` ou `rejet` pour tous) ; `{ rejet }` lève.
  issues: [] as ({ rejet: unknown } | Record<string, unknown>)[],
  // La session qui ne se relit plus : `getUser` rend un utilisateur nul.
  sansSession: false,
  // La relecture de la session coupée (relecture adverse du 12/12/2026) : `getUser` rend l'erreur du navigateur.
  sessionCoupee: false,
  // Les empreintes que rend la lecture de la liste des fichiers du dossier (12/12/2026, la reprise d'un import coupé).
  empreintesRelues: new Set<string>(),
}))

// Ce que la fenêtre écarte au choix se juge par les VRAIES bornes du seau (lib/bornesStockage.ts, ligne 22.6).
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
    const issue = faux.issues.shift()
    if (issue !== undefined) return 'rejet' in issue ? Promise.reject(issue.rejet) : Promise.resolve(issue)
    return faux.rejet !== null ? Promise.reject(faux.rejet) : Promise.resolve(faux.resultat)
  },
}))

// Le refus d'un bordereau (BOR6, drapeau levé le 20/11/2026) lirait le PDF choisi par pdf.js, dont le premier chargement sous
// jsdom dépasse l'`act` du choix : le bouton « Importer » n'était pas encore là. Ce test garde le verrou d'import, pas la
// lecture (AjouterDocumentsModalVerification.test.tsx la garde) : le PDF choisi n'est pas un bordereau.
vi.mock('../../lib/refusDesBordereauxLecture', () => ({ bordereauDansLeFichier: () => Promise.resolve(false) }))

// LA PHOTO HEIC CONVERTIE EN JPEG (drapeau `CONVERSION_HEIC_PREVUE`, lib/pieceADeposer.ts), levé ici par un accesseur : la
// conversion simulée (jsdom n'a pas de canevas) rend un JPEG fixe pour un nom en « .HEIC », le même objet à chaque appel, comme la
// `WeakMap` du vrai module. Baissé (par défaut), le module réel, à l'octet.
const conversion = vi.hoisted(() => ({
  prevue: false,
  rendus: new WeakMap<File, File>(),
  // La vérification d'un fichier retenue jusqu'à ce que le test la relâche (par son nom) : un choix encore vérifié quand
  // l'import d'un fichier choisi avant part (import-lot-cabinet#2, relecture adverse du 26/12/2026).
  retenues: new Map<string, Promise<void>>(),
}))
// Le drapeau lui-même suit le même accesseur depuis qu'il est levé dans le dépôt (HEIC-Q2, 20/12/2026) : sans cela, le module
// réel tenterait une vraie conversion sous jsdom pour « photo.heic », et le bilan des bornes arrivait après l'`act` du choix.
vi.mock('../../lib/conversionHeicRegle', async (importOriginal) => {
  const reel = await importOriginal<typeof import('../../lib/conversionHeicRegle')>()
  return { ...reel, get CONVERSION_HEIC_PREVUE() { return conversion.prevue } }
})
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
  return {
    ...reel,
    fichierADeposer,
    refusDUnePieceADeposer: async (f: File) => {
      await conversion.retenues.get(f.name)
      return refusDUnePiece((await fichierADeposer(f)).fichier)
    },
  }
})

vi.mock('../../lib/supabase', () => ({
  supabase: { auth: { getUser: () => Promise.resolve(faux.sessionCoupee
    ? { data: { user: null }, error: { message: 'Load failed', name: 'AuthRetryableFetchError' } }
    : { data: { user: faux.sansSession ? null : { id: 'utilisateur-de-test' } } }) } },
}))

async function monterAvecUnFichier() {
  faux.chargerHashs.mockClear()
  faux.importer.mockClear()
  faux.resoudreHashs = null
  faux.rejeterHashs = null
  render(
    <AjouterDocumentsModal
      dossierId="dossier-de-test"
      sousDossiers={[]}
      onClose={() => {}}
      onImported={() => {}}
    />,
  )
  // Le champ est caché dans son `<label>` et n'a pas d'id : on le désigne par son type plutôt que
  // d'en ajouter un à la production pour le seul confort du test.
  const champ = document.querySelector('input[type=file]') as HTMLInputElement
  await act(async () => {
    fireEvent.change(champ, { target: { files: [new File(['x'], 'facture.pdf', { type: 'application/pdf' })] } })
  })
  return screen.getByRole('button', { name: /Importer 1 fichier/ })
}

describe('AjouterDocumentsModal — le verrou d’import', () => {
  it("ne charge qu'un seul jeu d'empreintes quand « Importer » part deux fois de suite", async () => {
    const bouton = await monterAvecUnFichier()

    // Les deux clics dans le MÊME `act` : deux `.click()` successifs rendraient le composant entre
    // les deux, donc le second tomberait sur un bouton déjà retiré du rendu — le test resterait VERT
    // avec le défaut réinstallé (CLAUDE.md).
    await act(async () => { bouton.click(); bouton.click() })

    // C'est le jeu d'empreintes DUPLIQUÉ qui rend le dédoublonnage inopérant : l'assertion porte
    // donc sur lui autant que sur le nombre d'imports.
    expect(faux.chargerHashs).toHaveBeenCalledTimes(1)

    await act(async () => { faux.resoudreHashs?.() })
    expect(faux.importer).toHaveBeenCalledTimes(1)
  })

  // IL FAUT TROIS CLICS pour distinguer un verrou posé AVANT le `try` d'un verrou posé dedans : si
  // la pose vivait dans le `try`, le `return` du deuxième sortirait par le `finally`, qui relâcherait
  // le verrou du PREMIER, encore en cours.
  it('un troisième clic ne relance pas un second import', async () => {
    const bouton = await monterAvecUnFichier()
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })
    expect(faux.chargerHashs).toHaveBeenCalledTimes(1)
    await act(async () => { faux.resoudreHashs?.() })
    expect(faux.importer).toHaveBeenCalledTimes(1)
  })

  // LE VERROU DOIT ÊTRE RELÂCHÉ, et il n'y a qu'UN chemin où l'import se rejoue dans le même
  // montage — c'est celui de l'échec. `chargerHashsExistants` LÈVE sur une lecture tronquée ou
  // refusée (un dédoublonnage incomplet vaut moins que pas de dédoublonnage, CLAUDE.md) ; les
  // fichiers restent alors « en attente », donc `peutImporter` redevient vrai et le bouton revient.
  // Un verrou resté pris ferait de ce bouton-là un bouton qui ne fait VISIBLEMENT RIEN, sans un
  // message, au moment précis où réessayer est le geste naturel.
  //
  // (Reprendre un SECOND LOT n'est pas producible : la zone de dépôt est masquée par `done`, donc
  // ajouter d'autres fichiers demande de rouvrir la modale — ce qui remonte le composant et remet
  // le `useRef` à zéro de toute façon.)
  it('relâche le verrou quand le chargement des empreintes échoue, pour laisser réessayer', async () => {
    const bouton = await monterAvecUnFichier()
    await act(async () => { bouton.click() })
    expect(faux.chargerHashs).toHaveBeenCalledTimes(1)

    await act(async () => { faux.rejeterHashs?.(new Error('Lecture des empreintes refusée')) })
    expect(faux.importer).not.toHaveBeenCalled()

    // LA CAUSE EST NOMMÉE, ET L'ÉCRAN NE SE DÉCLARE PAS TERMINÉ. Sans `catch`, l'exception
    // s'échappait d'un gestionnaire d'`onClick` — rejet non capturé, aucun message — pendant que le
    // `finally` posait `done`, donc l'affichage de fin. Le libellé du bouton de gauche est le seul
    // signal observable de `done` : « Fermer » au lieu d'« Annuler ».
    expect(screen.getByText(/Lecture des empreintes refusée/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeTruthy()

    await act(async () => { screen.getByRole('button', { name: /Importer 1 fichier/ }).click() })
    expect(faux.chargerHashs).toHaveBeenCalledTimes(2)
  })

  // GARDE SYMÉTRIQUE — sans lui, « on n'importe qu'une fois » serait satisfait par un écran qui
  // n'importe JAMAIS.
  it('importe bien le fichier quand on clique une seule fois', async () => {
    const bouton = await monterAvecUnFichier()
    await act(async () => { bouton.click() })
    await act(async () => { faux.resoudreHashs?.() })
    expect(faux.importer).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Importé')).toBeTruthy()
    // GARDE SYMÉTRIQUE de l'assertion ci-dessus : sans lui, « l'écran ne se déclare pas terminé »
    // serait satisfait par un écran qui ne se déclare JAMAIS terminé, et « la cause est nommée » par
    // un écran qui crie à l'erreur sur un import parfaitement réussi.
    expect(screen.getByRole('button', { name: 'Fermer' })).toBeTruthy()
    // L'assertion porte sur la phrase que le paragraphe d'erreur porte TOUJOURS, pas sur le repli
    // de `messageErreur` : ce repli n'apparaît que si `erreur` est renseigné, donc le viser
    // laisserait passer un paragraphe affiché en permanence avec un message vide (mutation M8).
    expect(screen.queryByText(/Aucun fichier n'a été importé/)).toBeNull()
  })
})

// LA LIGNE D'UN FICHIER PENDANT L'IMPORT (import-lot-cabinet#1 et #2, relecture adverse du 26/12/2026). Le « ✕ » d'un fichier
// encore en attente restait offert pendant l'import : le lot partait sur la liste d'avant le retrait (le fichier retiré partait
// quand même) et les statuts se posaient par rang sur la liste d'après (ils glissaient d'une ligne). Et « Importer N fichiers »
// comptait tout le lot, les fichiers déjà importés compris, et non ceux qui partent.
describe('AjouterDocumentsModal — la ligne d’un fichier pendant l’import', () => {
  function monter() {
    faux.chargerHashs.mockClear()
    faux.importer.mockClear()
    faux.resoudreHashs = null
    render(<AjouterDocumentsModal dossierId="dossier-de-test" sousDossiers={[]} onClose={() => {}} onImported={() => {}} />)
    return document.querySelector('input[type=file]') as HTMLInputElement
  }

  it('aucun « ✕ » pendant l’import : chaque fichier choisi part, une fois', async () => {
    const champ = monter()
    await act(async () => {
      fireEvent.change(champ, { target: { files: [
        new File(['a'], 'premiere.pdf', { type: 'application/pdf' }),
        new File(['b'], 'seconde.pdf', { type: 'application/pdf' }),
      ] } })
    })
    expect(screen.getAllByTitle('Retirer')).toHaveLength(2)
    await act(async () => { screen.getByRole('button', { name: /Importer 2 fichiers/ }).click() })
    // Les empreintes pas encore relues : les deux fichiers sont encore « en attente », et aucun ne se retire plus.
    expect(screen.getAllByText('En attente')).toHaveLength(2)
    expect(screen.queryAllByTitle('Retirer')).toHaveLength(0)
    await act(async () => { faux.resoudreHashs?.() })
    expect(faux.importer.mock.calls.map((c) => (c[0] as { file: File }).file.name)).toEqual(['premiere.pdf', 'seconde.pdf'])
    // Hors import, le « ✕ » d'un fichier en attente revient (garde symétrique) : aucun ici, tout est importé.
    expect(screen.getAllByText('Importé')).toHaveLength(2)
  })

  it('« Importer N fichiers » compte ceux qui partent, jamais ceux déjà importés', async () => {
    const champ = monter()
    await act(async () => {
      fireEvent.change(champ, { target: { files: [new File(['a'], 'premiere.pdf', { type: 'application/pdf' })] } })
    })
    // Un second choix dont la vérification dure encore quand l'import du premier part.
    let relacher: () => void = () => {}
    conversion.retenues.set('seconde.pdf', new Promise<void>((r) => { relacher = r }))
    try {
      await act(async () => {
        fireEvent.change(champ, { target: { files: [new File(['b'], 'seconde.pdf', { type: 'application/pdf' })] } })
      })
      await act(async () => { screen.getByRole('button', { name: /Importer 1 fichier/ }).click() })
      await act(async () => { faux.resoudreHashs?.() })
      expect(await screen.findByText('Importé')).toBeTruthy()
      await act(async () => { relacher() })
      expect(await screen.findByText('En attente')).toBeTruthy()
      // Deux lignes, une seule partira.
      expect(screen.getByRole('button', { name: /^Importer 1 fichier$/ })).toBeTruthy()
      expect(screen.queryByRole('button', { name: /Importer 2 fichiers/ })).toBeNull()
    } finally {
      conversion.retenues.delete('seconde.pdf')
    }
  })
})

// LES BORNES DU SEAU DES PIÈCES (ligne 22.6). Ce que le seau refuserait est écarté AU CHOIX, avant tout envoi, et le
// bilan le dit sans nom de fichier : combien, et pourquoi — le format, ou le poids de chacun face à la borne. Jusqu'ici un
// lot dont rien n'était retenu ne disait RIEN : la ligne du bilan ne s'affichait qu'avec au moins un fichier retenu.
describe('AjouterDocumentsModal — les bornes du seau', () => {
  const HEIC = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63])

  async function choisir(fichiers: File[]) {
    faux.importer.mockClear()
    render(<AjouterDocumentsModal dossierId="dossier-de-test" sousDossiers={[]} onClose={() => {}} onImported={() => {}} />)
    const champ = document.querySelector('input[type=file]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: fichiers } }) })
  }

  it('écarte au choix ce que le seau refuserait, compte chaque raison, et n’importe que le reste', async () => {
    const lourd = new File(['%PDF-1.7'], 'scan.pdf', { type: 'application/pdf' })
    Object.defineProperty(lourd, 'size', { value: 25 * 1024 * 1024 })
    await choisir([new File([HEIC], 'photo.heic'), lourd, new File(['%PDF-1.7'], 'facture.pdf', { type: 'application/pdf' })])

    const bilan = [...document.querySelectorAll('p.muted')].map((p) => p.textContent).find((t) => t?.startsWith('1 fichier'))
    expect(bilan).toBe('1 fichier — 2 ignorés : 1 au format non pris en charge ; 1 au-delà de 20\u00a0Mo (25\u00a0Mo)')
    expect(screen.queryByText('photo.heic')).toBeNull()
    expect(screen.queryByText('scan.pdf')).toBeNull()
    expect(screen.getByText('facture.pdf')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Importer 1 fichier' })).toBeTruthy()
  })

  it('un lot dont rien n’est retenu le dit, au lieu de se taire', async () => {
    await choisir([new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' })])
    expect(screen.getByText(/Aucun fichier retenu/).textContent).toBe('Aucun fichier retenu — 1 ignoré : 1 au format non pris en charge.')
    expect(screen.queryByRole('button', { name: /Importer/ })).toBeNull()
  })

  // LE DÉPÔT AU CLAVIER (25/12/2026) : le champ, caché par `display: none`, ne s'atteignait pas par Tab — la fenêtre ne se
  // remplissait qu'à la souris. Il reste dans le parcours, nommé par sa zone, `multiple` et `accept` gardés ; pendant l'import la zone
  // se retire, son champ avec elle (rien ne se choisit plus).
  it('le champ de la zone de dépôt s’atteint au clavier, nommé par elle, et se retire pendant l’import', async () => {
    const bouton = await monterAvecUnFichier()
    const champ = champDeFichierAuClavier(/Déposez des fichiers ici/)
    expect(champ.multiple).toBe(true)
    expect(champ.closest('label')?.classList.contains('dropzone')).toBe(true)
    await act(async () => { bouton.click() })
    expect(document.querySelector('input[type=file]')).toBeNull()
    await act(async () => { faux.resoudreHashs?.() })
  })

  it('la zone de dépôt dit la borne avant le choix, et le champ ne propose que les formats du seau', async () => {
    render(<AjouterDocumentsModal dossierId="dossier-de-test" sousDossiers={[]} onClose={() => {}} onImported={() => {}} />)
    expect(document.querySelector('.dropzone')?.textContent).toContain('(PDF, JPG, PNG, CSV — 20\u00a0Mo au plus par fichier)')
    expect(document.querySelector('input[type=file]')?.getAttribute('accept')).toBe('.pdf,.jpg,.jpeg,.png,.csv')
  })
})

// LA LECTURE RATÉE DITE (relecture du 04/11/2026, D5) : un fichier importé dont la lecture n'a pas rendu sa date ou son
// montant se marque et se compte à part des imports réussis ; un PDF de plus de 10 Mo le dit avant l'envoi.
describe('AjouterDocumentsModal — ce que la lecture n’a pas rendu', () => {
  function monter() {
    faux.chargerHashs.mockClear()
    faux.importer.mockClear()
    render(<AjouterDocumentsModal dossierId="dossier-de-test" sousDossiers={[]} onClose={() => {}} onImported={() => {}} />)
    return document.querySelector('input[type=file]') as HTMLInputElement
  }

  it('un import à compléter porte un badge d’attention, et se compte à part', async () => {
    faux.resultat = { statut: 'ok', message: 'Classé « Facture » → Justificatifs — montant non lu, à saisir', aCompleter: true }
    const champ = monter()
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['x'], 'ticket.pdf', { type: 'application/pdf' })] } }) })
    await act(async () => { screen.getByRole('button', { name: /Importer 1 fichier/ }).click() })
    await act(async () => { faux.resoudreHashs?.() })
    const badge = await screen.findByText('Classé « Facture » → Justificatifs — montant non lu, à saisir')
    expect(badge.className).toContain('badge-warning')
    await screen.findByText(/0 importé et lu, 1 importé sans lecture complète, à compléter, 0 déjà présent, 0 en erreur/)
    faux.resultat = { statut: 'ok', message: 'Importé' }
  })

  // Relecture adverse de l'import en lot (12/12/2026) : le fichier resté au stockage se compte au bilan, sur l'erreur typée.
  it('un fichier resté au stockage se compte au bilan, sur l’erreur typée', async () => {
    faux.rejet = new DepotSansSaLigne('permission denied ; le fichier envoyé n’a pas pu être retiré', 'reste')
    try {
      const champ = monter()
      await act(async () => { fireEvent.change(champ, { target: { files: [new File(['x'], 'ticket.pdf', { type: 'application/pdf' })] } }) })
      await act(async () => { screen.getByRole('button', { name: /Importer 1 fichier/ }).click() })
      await act(async () => { faux.resoudreHashs?.() })
      await screen.findByText(/0 importé, 0 déjà présent, 1 en erreur \(dont 1 fichier resté au stockage\)/)
    } finally {
      faux.rejet = null
    }
  })

  it('un PDF de plus de 10 Mo le dit dans sa ligne, avant l’envoi', async () => {
    const champ = monter()
    const lourd = new File(['%PDF-1.7'], 'scan.pdf', { type: 'application/pdf' })
    Object.defineProperty(lourd, 'size', { value: 15 * 1024 * 1024 })
    await act(async () => { fireEvent.change(champ, { target: { files: [lourd, new File(['x'], 'petit.pdf', { type: 'application/pdf' })] } }) })
    await screen.findByText('En attente — plus de 10 Mo : sera déposé sans être lu — mieux vaut le scinder')
    expect(screen.getAllByText('En attente')).toHaveLength(1)
    expect(faux.importer).not.toHaveBeenCalled()
  })
})

// RELECTURE DU 12/12/2026 : sans session relue, `userData.user!.id` levait pour chaque fichier, et chaque ligne disait en anglais
// « Cannot read properties of null » ; et le nom d'un fichier long, sans espace, élargissait le tableau de la fenêtre.
describe('AjouterDocumentsModal — la session et le nom d’un fichier', () => {
  it('sans session relue, rien ne part et la fenêtre le dit en français', async () => {
    faux.sansSession = true
    try {
      const bouton = await monterAvecUnFichier()
      await act(async () => { bouton.click() })
      await act(async () => { faux.resoudreHashs?.() })
      expect(faux.importer).not.toHaveBeenCalled()
      expect(screen.getByText(/votre session n’a pas pu être relue/)).toBeTruthy()
      expect(screen.queryByText(/Cannot read|seule la lecture des empreintes/)).toBeNull()
    } finally {
      faux.sansSession = false
    }
  })

  // Une coupure n'est pas une session perdue (relecture adverse du 12/12/2026) : « reconnectez-vous » ne la répare pas.
  it('la session relue sous une coupure : la coupure se dit, jamais « reconnectez-vous »', async () => {
    faux.sessionCoupee = true
    try {
      const bouton = await monterAvecUnFichier()
      await act(async () => { bouton.click() })
      await act(async () => { faux.resoudreHashs?.() })
      expect(faux.importer).not.toHaveBeenCalled()
      expect(screen.getByText(/la connexion à internet s’est coupée avant la relecture de votre session/)).toBeTruthy()
      expect(screen.queryByText(/Reconnectez-vous|Load failed/)).toBeNull()
    } finally {
      faux.sessionCoupee = false
    }
  })

  it('le nom d’un fichier porte `.nom-fichier`', async () => {
    await monterAvecUnFichier()
    const cellule = screen.getAllByText('facture.pdf').find((e) => e.closest('td') !== null)
    expect(cellule?.closest('td')?.classList.contains('nom-fichier')).toBe(true)
  })
})

// UN IMPORT COUPÉ PAR LE RÉSEAU S'ARRÊTE (12/12/2026, lib/importCoupe.ts). Rouge avant : la boucle passait au fichier suivant, qui
// partait dans le même vide, et chacun se disait « en erreur » ; la liste se relisait après le verrou relâché.
describe('AjouterDocumentsModal — une connexion coupée', () => {
  const pdf = (nom: string) => new File(['x'], nom, { type: 'application/pdf' })

  async function importerTrois(onImported: () => unknown = () => {}) {
    faux.chargerHashs.mockClear()
    faux.importer.mockClear()
    render(<AjouterDocumentsModal dossierId="dossier-de-test" sousDossiers={[]} onClose={() => {}} onImported={onImported} />)
    const champ = document.querySelector('input[type=file]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [pdf('a.pdf'), pdf('b.pdf'), pdf('c.pdf'), pdf('d.pdf')] } }) })
    await act(async () => { screen.getByRole('button', { name: /Importer 4 fichiers/ }).click() })
    await act(async () => { faux.resoudreHashs?.() })
  }

  it('l’envoi coupé arrête le lot : le fichier en cours peut-être envoyé, les suivants non envoyés, le compte « N sur M »', async () => {
    faux.issues = [
      { statut: 'ok', message: 'Importé' },
      { rejet: new DepotSansSaLigne('la connexion à internet s’est coupée ; faute de réponse, on ne sait pas si le fichier envoyé est '
        + 'arrivé : s’il l’est, il reste dans le dossier, sans pièce ni document qui le désigne', 'envoi_sans_reponse') },
    ]
    try {
      await importerTrois()
      expect(faux.importer).toHaveBeenCalledTimes(2)
      expect(await screen.findByText('La connexion à internet s’est coupée pendant l’import, qui s’est arrêté : 1 fichier importé '
        + 'sur 4. Le fichier en cours est peut-être envoyé, les 2 suivants n’ont pas été envoyés. Une fois le réseau revenu, '
        + '« Relire la liste » dit ce qui reste à reprendre ; « Reprendre l’import » ne renvoie alors que cela.')).toBeDefined()
      expect(screen.getByText(/^Peut-être envoyé : /).className).toContain('badge-warning')
      expect(screen.getAllByText('Non envoyé : la connexion s’est coupée sur un fichier précédent')).toHaveLength(2)
      expect(screen.queryByText(/en erreur \(|0 en erreur, |1 en erreur/)).toBeNull()
    } finally {
      faux.issues = []
    }
  })

  // LA VÉRIFICATION DES DOUBLONS COUPÉE AVANT L'ENVOI (24/12/2026, lib/importFichiers.ts) : rien n'est parti ; le fichier se dit
  // « non envoyé », rejouable, et le lot continue — jamais « Peut-être envoyé » ni le lot arrêté.
  it('une vérification des doublons coupée avant l’envoi : « non envoyé », rejouable, le lot continue', async () => {
    const message = 'Non envoyé : la connexion à internet s’est coupée pendant la vérification des doublons, rien n’est parti'
    faux.issues = [{ statut: 'erreur', message }, { statut: 'ok', message: 'Importé' }, { statut: 'ok', message: 'Importé' }, { statut: 'ok', message: 'Importé' }]
    try {
      await importerTrois()
      expect(faux.importer).toHaveBeenCalledTimes(4)
      expect(screen.getByText(message)).toBeDefined()
      expect(screen.queryByText(/Peut-être envoyé/)).toBeNull()
      expect(screen.queryByText(/pendant l’import, qui s’est arrêté/)).toBeNull()
      expect(screen.getByRole('button', { name: 'Réessayer le fichier en erreur (1)' })).toBeDefined()
    } finally {
      faux.issues = []
    }
  })

  it('l’enregistrement coupé (l’issue incertaine) arrête aussi le lot ; un refus rendu, non', async () => {
    faux.issues = [
      { rejet: new DepotSansSaLigne('permission denied ; le fichier envoyé n’a pas pu être retiré', 'reste') },
      { rejet: new DepotSansSaLigne('la connexion à internet s’est coupée ; faute de réponse, on ne sait pas si la pièce a été '
        + 'enregistrée : le fichier envoyé n’a pas été retiré', 'incertain') },
    ]
    try {
      await importerTrois()
      expect(faux.importer).toHaveBeenCalledTimes(2)
      expect(await screen.findByText(/0 fichier importé sur 4\. Le fichier en cours est peut-être envoyé, les 2 suivants/)).toBeDefined()
      expect(screen.getByText(/^permission denied/).className).toContain('badge-danger')
    } finally {
      faux.issues = []
    }
  })

  it('la liste se relit avant que le verrou se relâche', async () => {
    let relacher: () => void = () => {}
    const onImported = vi.fn(() => new Promise<void>((resoudre) => { relacher = resoudre }))
    faux.issues = [{ rejet: new DepotSansSaLigne('la connexion à internet s’est coupée ; faute de réponse', 'envoi_sans_reponse') }]
    try {
      await importerTrois(onImported)
      expect(onImported).toHaveBeenCalledTimes(1)
      // La relecture pendante : la fenêtre reste occupée, son bouton de fermeture retenu.
      expect((screen.getByRole('button', { name: 'Fermer' }) as HTMLButtonElement).disabled).toBe(true)
      await act(async () => { relacher() })
      expect((screen.getByRole('button', { name: 'Fermer' }) as HTMLButtonElement).disabled).toBe(false)
    } finally {
      faux.issues = []
    }
  })
})

// REPRENDRE UN IMPORT COUPÉ SANS FERMER LA FENÊTRE (12/12/2026, lib/importCoupe.ts). Rouge avant : après une coupure, la fenêtre
// passait à « terminé », sans autre geste que la fermer — et la boucle aurait repris tous ses fichiers.
describe('AjouterDocumentsModal — reprendre un import coupé', () => {
  const pdf = (nom: string) => new File([nom], nom, { type: 'application/pdf' })
  const coupure = () => ({ rejet: new DepotSansSaLigne('la connexion à internet s’est coupée ; faute de réponse', 'envoi_sans_reponse') })
  const nomsImportes = () => faux.importer.mock.calls.map((appel) => (appel[0] as { file: File }).file.name)

  async function couperAuDeuxieme() {
    faux.chargerHashs.mockClear()
    faux.importer.mockClear()
    faux.empreintesRelues = new Set()
    faux.issues = [{ statut: 'ok', message: 'Importé' }, coupure()]
    const fichiers = [pdf('a.pdf'), pdf('b.pdf'), pdf('c.pdf'), pdf('d.pdf')]
    render(<AjouterDocumentsModal dossierId="dossier-de-test" sousDossiers={[]} onClose={() => {}} onImported={() => {}} />)
    const champ = document.querySelector('input[type=file]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: fichiers } }) })
    await act(async () => { screen.getByRole('button', { name: /Importer 4 fichiers/ }).click() })
    await act(async () => { faux.resoudreHashs?.() })
    faux.issues = []
    return fichiers
  }

  it('la liste relue en entier : « Reprendre l’import » ne relance que le fichier en cours et les suivants', async () => {
    await couperAuDeuxieme()
    expect(screen.queryByRole('button', { name: 'Reprendre l’import' })).toBeNull()
    await act(async () => { screen.getByRole('button', { name: 'Relire la liste' }).click() })
    await act(async () => { faux.resoudreHashs?.() })
    expect(await screen.findByText(/La liste relue en entier : 3 fichiers restent à reprendre\./)).toBeTruthy()
    faux.importer.mockClear()
    await act(async () => { screen.getByRole('button', { name: 'Reprendre l’import' }).click() })
    await act(async () => { faux.resoudreHashs?.() })
    expect(nomsImportes()).toEqual(['b.pdf', 'c.pdf', 'd.pdf'])
    expect(screen.getByText(/4 importés, 0 déjà présent, 0 en erreur/)).toBeTruthy()
  })

  it('le fichier en cours retrouvé dans la liste relue se dit importé, et ne repart pas', async () => {
    const fichiers = await couperAuDeuxieme()
    faux.empreintesRelues = new Set([await hashFichier(fichiers[1])])
    await act(async () => { screen.getByRole('button', { name: 'Relire la liste' }).click() })
    await act(async () => { faux.resoudreHashs?.() })
    expect(await screen.findByText('Importé : retrouvé dans la liste relue')).toBeTruthy()
    faux.importer.mockClear()
    await act(async () => { screen.getByRole('button', { name: 'Reprendre l’import' }).click() })
    await act(async () => { faux.resoudreHashs?.() })
    expect(nomsImportes()).toEqual(['c.pdf', 'd.pdf'])
  })

  // RELECTURE ADVERSE DE LA CONVERSION HEIC (19/12/2026) : la base garde l'empreinte du JPEG déposé, jamais celle de la photo
  // choisie. La liste relue après une coupure cherchait l'empreinte du HEIC : le JPEG arrivé n'y était jamais, et la fenêtre
  // le disait « à reprendre ».
  it('drapeau levé, la photo HEIC en cours se cherche dans la liste relue par l’empreinte de son JPEG', async () => {
    conversion.prevue = true
    try {
      faux.chargerHashs.mockClear()
      faux.importer.mockClear()
      faux.empreintesRelues = new Set()
      faux.issues = [coupure()]
      const heic = new File([new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63])], 'IMG_0042.HEIC', { type: 'image/heic' })
      render(<AjouterDocumentsModal dossierId="dossier-de-test" sousDossiers={[]} onClose={() => {}} onImported={() => {}} />)
      const champ = document.querySelector('input[type=file]') as HTMLInputElement
      await act(async () => { fireEvent.change(champ, { target: { files: [heic] } }) })
      await act(async () => { screen.getByRole('button', { name: /Importer 1 fichier/ }).click() })
      await act(async () => { faux.resoudreHashs?.() })
      faux.issues = []
      const { fichierADeposer } = await import('../../lib/pieceADeposer')
      faux.empreintesRelues = new Set([await hashFichier((await fichierADeposer(heic)).fichier)])
      await act(async () => { screen.getByRole('button', { name: 'Relire la liste' }).click() })
      await act(async () => { faux.resoudreHashs?.() })
      expect(await screen.findByText('Importé : retrouvé dans la liste relue')).toBeTruthy()
      expect(screen.queryByRole('button', { name: 'Reprendre l’import' })).toBeNull()
    } finally {
      conversion.prevue = false
      faux.issues = []
    }
  })

  it('la liste relue en partie : la reprise n’est pas offerte, et l’écran le dit', async () => {
    await couperAuDeuxieme()
    await act(async () => { screen.getByRole('button', { name: 'Relire la liste' }).click() })
    await act(async () => { faux.rejeterHashs?.(new Error('Empreintes des fichiers déjà importés illisibles : lecture partielle')) })
    expect(await screen.findByText(/n’a pas pu être relue en entier : on ne sait pas si le fichier en cours est arrivé/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Reprendre l’import' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Relire la liste' })).toBeTruthy()
  })

  it('deux clics sur « Reprendre l’import » dans le même rendu ne lancent qu’une reprise', async () => {
    await couperAuDeuxieme()
    await act(async () => { screen.getByRole('button', { name: 'Relire la liste' }).click() })
    await act(async () => { faux.resoudreHashs?.() })
    faux.chargerHashs.mockClear()
    const bouton = await screen.findByRole('button', { name: 'Reprendre l’import' })
    await act(async () => { bouton.click(); bouton.click() })
    expect(faux.chargerHashs).toHaveBeenCalledTimes(1)
    await act(async () => { faux.resoudreHashs?.() })
  })
})

// RÉESSAYER LES FICHIERS EN ERREUR (IMPORTLOT-REJEU-Q1 (A), lib/rejeuDuLot.ts) : le même bouton que l'import d'un dossier complet.
describe('AjouterDocumentsModal — réessayer les fichiers en erreur', () => {
  const pdf = (nom: string) => new File([nom], nom, { type: 'application/pdf' })
  const nomsImportes = () => faux.importer.mock.calls.map((appel) => (appel[0] as { file: File }).file.name)

  it('ne renvoie que le fichier rejouable, une seule fois sous deux clics ; un bordereau ne repart jamais', async () => {
    faux.chargerHashs.mockClear()
    faux.importer.mockClear()
    faux.issues = [
      { rejet: { __isStorageError: true, name: 'StorageApiError', message: 'Service indisponible', status: 500 } },
      { statut: 'erreur', message: 'Non importé : bordereau de télétransmission', definitif: true },
      { statut: 'ok', message: 'Importé' },
    ]
    try {
      render(<AjouterDocumentsModal dossierId="dossier-de-test" sousDossiers={[]} onClose={() => {}} onImported={() => {}} />)
      const champ = document.querySelector('input[type=file]') as HTMLInputElement
      await act(async () => { fireEvent.change(champ, { target: { files: [pdf('a.pdf'), pdf('b.pdf'), pdf('c.pdf')] } }) })
      await act(async () => { screen.getByRole('button', { name: /Importer 3 fichiers/ }).click() })
      await act(async () => { faux.resoudreHashs?.() })
      expect(screen.getByText(/1 importé, 0 déjà présent, 2 en erreur$/)).toBeTruthy()
      const bouton = screen.getByRole('button', { name: 'Réessayer le fichier en erreur (1)' })
      faux.importer.mockClear()
      faux.chargerHashs.mockClear()
      await act(async () => { bouton.click(); bouton.click() })
      expect(faux.chargerHashs).toHaveBeenCalledTimes(1)
      await act(async () => { faux.resoudreHashs?.() })
      expect(nomsImportes()).toEqual(['a.pdf'])
      expect(screen.getByText(/2 importés, 0 déjà présent, 1 en erreur$/)).toBeTruthy()
      expect(screen.queryByRole('button', { name: /Réessayer/ })).toBeNull()
      expect(screen.getByText(/rien n’est à réessayer\.$/)).toBeTruthy()
    } finally {
      faux.issues = []
    }
  })
})
