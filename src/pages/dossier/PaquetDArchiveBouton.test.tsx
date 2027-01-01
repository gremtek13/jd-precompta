import { act, fireEvent, render, screen } from '@testing-library/react'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// LE BOUTON SEUL (ligne 44, INAL3a) : son verrou, son refus dit sans téléchargement, et sa place — l'onglet Écritures du
// cabinet seul. La fabrication et la lecture sont gardées par leurs modules (paquetDArchive.test.ts,
// paquetDArchiveLecture.test.ts).
const faux = vi.hoisted(() => ({
  lectures: 0,
  liberer: null as null | (() => void),
  refus: null as string | null,
  telechargements: 0,
  enregistrements: [] as Record<string, unknown>[],
  enregistrement: { ok: true } as { ok: true } | { ok: false; message: string },
  piste: { etat: 'produite', contenu: '\uFEFFDate;Compte\r\n2025-02-03;606100' } as { etat: 'produite'; contenu: string } | { etat: 'refusee'; motif: string },
  pistes: 0,
  blob: null as Blob | null,
  pdf: { etat: 'rempli', octets: new Uint8Array([37, 80, 68, 70]), casesNonPlacees: [], avertissement: null } as
    { etat: 'rempli'; octets: Uint8Array; casesNonPlacees: string[]; avertissement: string | null } | { etat: 'impossible'; motif: string },
}))

// Le PDF de la 2035 (INAL3c) : remplir2035.ts charge pdf.js ; son module est gardé par paquetDArchive2035.test.ts.
vi.mock('../../lib/paquetDArchive2035', () => ({ la2035DuPaquet: async () => faux.pdf }))

// L'enregistrement du téléchargement (ligne 44, INAL5) : la lecture du départ simulée — le vrai module lit le drapeau, et
// n'écrit rien tant qu'il est baissé ; ici on voit ce que le bouton lui passe, et ce qu'il dit d'un refus.
vi.mock('../../lib/departDuClientLecture', () => ({
  enregistrerLePaquetTelecharge: async (p: Record<string, unknown>) => { faux.enregistrements.push(p); return faux.enregistrement },
}))

vi.mock('../../lib/paquetDArchiveLecture', () => ({
  lireLePaquet: () => {
    faux.lectures++
    return new Promise((resoudre) => {
      faux.liberer = () => resoudre(faux.refus !== null ? { etat: 'refusee', motif: faux.refus } : {
        etat: 'lue', piecesCitees: [], originaux: [],
        exercice: {
          dossier_id: 'd1', annee: 2025, valide_le: '2026-01-15T09:30:00Z', empreinte: 'e'.repeat(64),
          empreinte_precedente: null, forme_empreinte: 2, nb_ecritures: 1, nb_lignes: 2, declaration: { AG: 1200 },
        },
      })
    })
  },
}))

// Le commit injecté à la construction (DOCV-Q1) : Vitest ne lit pas vite.config.ts, la constante vaut null ; un commit fictif ici,
// pour voir que le bouton le passe au manifeste.
vi.mock('../../lib/versionDeLApplication', () => ({ COMMIT_DE_L_APPLICATION: 'c0ffee'.padEnd(40, '0') }))

import JSZip from 'jszip'
import { COPIES_DATEES_DE_LA_DOCUMENTATION } from '../../lib/copiesDeLaDocumentation'
import PaquetDArchiveBouton from './PaquetDArchiveBouton'

beforeEach(() => {
  faux.lectures = 0
  faux.liberer = null
  faux.refus = null
  faux.telechargements = 0
  faux.enregistrements = []
  faux.enregistrement = { ok: true }
  faux.piste = { etat: 'produite', contenu: '\uFEFFDate;Compte\r\n2025-02-03;606100' }
  faux.pistes = 0
  faux.pdf = { etat: 'rempli', octets: new Uint8Array([37, 80, 68, 70]), casesNonPlacees: [], avertissement: null }
  faux.blob = null
  URL.createObjectURL = (b: Blob | MediaSource) => { faux.blob = b as Blob; return 'blob:paquet' }
  URL.revokeObjectURL = () => {}
  HTMLAnchorElement.prototype.click = () => { faux.telechargements++ }
})

function monter(indisponible: string | null = null, sansEmpreinte = 0) {
  render(
    <PaquetDArchiveBouton
      dossierId="d1" dossierSiret="12345678900012" annee={2025} indisponible={indisponible} sansEmpreinte={sansEmpreinte}
      fec={() => ({ nom: '123456789FEC20251231.txt', contenu: 'JournalCode\r\nAC' })}
      pisteAudit={async () => { faux.pistes++; return faux.piste }}
    />,
  )
  return screen.getByRole('button', { name: /Paquet d’archive 2025/ })
}

describe('le bouton du paquet d’archive', () => {
  it('deux clics dans le même act ne lisent et ne fabriquent qu’un paquet', async () => {
    const bouton = monter()
    act(() => {
      fireEvent.click(bouton)
      fireEvent.click(bouton)
    })
    expect(faux.lectures).toBe(1)
    await act(async () => { faux.liberer!() })
    expect(await screen.findByText(/Paquet d’archive téléchargé : 5 fichiers vérifiés/)).toBeTruthy()
    expect(faux.telechargements).toBe(1)
    expect(faux.pistes).toBe(1)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('un refus de la lecture se dit, et rien ne se télécharge', async () => {
    faux.refus = 'les pièces du dossier sont lues en partie (3 lignes lues sur 4 annoncées).'
    fireEvent.click(monter())
    await act(async () => { faux.liberer!() })
    expect((await screen.findByRole('alert')).textContent).toContain('Aucun paquet d’archive : les pièces du dossier sont lues en partie')
    expect(faux.telechargements).toBe(0)
  })

  it('dit avant le clic les pièces citées sans empreinte de dépôt, qui entreront « non vérifiée » (INAL3-Q1)', async () => {
    const bouton = monter(null, 3)
    expect(screen.getByText(/3 pièces citées par l’exercice 2025 n’ont pas d’empreinte de dépôt : elles entreront au paquet/)
      .textContent).toMatch(/marquées « non vérifiée »/)
    expect(faux.lectures).toBe(0)
    fireEvent.click(bouton)
    await act(async () => { faux.liberer!() })
    expect(await screen.findByText(/Paquet d’archive téléchargé/)).toBeTruthy()
    expect(faux.telechargements).toBe(1)
  })

  it('sans pièce sans empreinte, rien n’est dit avant le clic', () => {
    monter(null, 0)
    expect(screen.queryByText(/n’ont pas d’empreinte de dépôt/)).toBeNull()
  })

  it('une lecture partielle de l’onglet retient le bouton', () => {
    const bouton = monter('Brouillon lu incomplètement')
    expect((bouton as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(bouton)
    expect(faux.lectures).toBe(0)
  })

  it('il ne vit que dans l’onglet Écritures, que seul l’espace du cabinet monte', () => {
    const fichiers: string[] = []
    const parcourir = (dossier: string) => {
      for (const nom of readdirSync(dossier)) {
        const chemin = join(dossier, nom)
        if (statSync(chemin).isDirectory()) parcourir(chemin)
        else if (/\.tsx?$/.test(nom) && !/\.test\.tsx?$/.test(nom)) fichiers.push(chemin.replaceAll('\\', '/'))
      }
    }
    parcourir('src')
    const importent = (module: RegExp) => fichiers.filter((f) => module.test(readFileSync(f, 'utf8'))).sort()
    expect(importent(/from '\.\/PaquetDArchiveBouton'/)).toEqual(['src/pages/dossier/EcrituresTab.tsx'])
    // Chargé à sa première visite depuis le 07/12/2026 (`lazy(() => import(…))`) : l'import dynamique compte comme l'autre.
    // L'import vit dans la seule table des chargeurs, que la page du dossier et le préchargement de sa route lisent, et, depuis
    // le 19/12/2026, la table des chargeurs des pages (la page préchargée dès le rôle lu).
    expect(importent(/(from |import\()'[./]*(dossier\/)?EcrituresTab'/)).toEqual(['src/pages/dossier/chargeursDesOnglets.ts'])
    expect(importent(/from '[./]*(dossier\/)?chargeursDesOnglets'/)).toEqual([
      'src/pages/DossierDetail.tsx', 'src/pages/chargeursDesPages.ts', 'src/pages/dossier/PrechargementDeLOnglet.tsx',
    ])
    // Aucun écran de l'espace client n'importe la lecture ni la fabrication ; l'onglet Écritures compte, avant le clic, les
    // pièces citées sans empreinte de dépôt (INAL3-Q1).
    // « Le FEC avec sa description » (lib pure, son bouton dans l'onglet Écritures seul) en reprend le nom de la documentation
    // et l'empreinte.
    expect(importent(/from '\.\/FecAvecSaDescriptionBouton'/)).toEqual(['src/pages/dossier/EcrituresTab.tsx'])
    expect(importent(/paquetDArchive(Lecture)?'/)).toEqual([
      'src/lib/fecAvecSaDescription.ts', 'src/lib/paquetDArchive2035.ts', 'src/lib/paquetDArchiveLecture.ts', 'src/pages/dossier/EcrituresTab.tsx', 'src/pages/dossier/PaquetDArchiveBouton.tsx',
    ])
  })
  it('le manifeste du paquet téléchargé porte le commit de l’application construite et la copie datée de sa documentation (DOCV-Q1, Q2)', async () => {
    const bouton = monter()
    act(() => { fireEvent.click(bouton) })
    await act(async () => { faux.liberer!() })
    await vi.waitFor(() => expect(faux.telechargements).toBe(1))
    const octets = await new Promise<ArrayBuffer>((resoudre) => {
      const lecteur = new FileReader()
      lecteur.onload = () => resoudre(lecteur.result as ArrayBuffer)
      lecteur.readAsArrayBuffer(faux.blob!)
    })
    const zip = await JSZip.loadAsync(new Uint8Array(octets))
    const manifeste = await zip.file('MANIFESTE.txt')!.async('string')
    expect(manifeste).toContain(`Version de l’application qui a fabriqué ce paquet : le commit ${'c0ffee'.padEnd(40, '0')} de son dépôt.`)
    // DOCV-Q2 : le bouton passe les copies datées du dépôt ; la documentation jointe est la dernière.
    expect(manifeste).toContain(`dans le dépôt : ${COPIES_DATEES_DE_LA_DOCUMENTATION.at(-1)!.chemin}.`)
  })

  it('le téléchargement s’enregistre APRÈS la remise au navigateur, à l’empreinte de l’exercice ; un refus se dit (INAL5)', async () => {
    faux.enregistrement = { ok: false, message: 'refus fictif' }
    const bouton = monter()
    act(() => { fireEvent.click(bouton) })
    await act(async () => { faux.liberer!() })
    await vi.waitFor(() => expect(faux.enregistrements).toHaveLength(1))
    expect(faux.telechargements).toBe(1)
    expect(faux.enregistrements[0]).toMatchObject({ dossierId: 'd1', annee: 2025, empreinteExercice: 'e'.repeat(64), nonVerifiees: 0 })
    expect(String(faux.enregistrements[0].empreinteDuManifeste)).toMatch(/^[0-9a-f]{64}$/)
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', expect.stringContaining('la base ne l’a pas enregistré (refus fictif)'))
  })

  // UNE RÉPONSE PERDUE (relecture adverse du câblage, 12/12/2026) : « la base ne l’a pas enregistré » se disait d'un enregistrement
  // peut-être fait, et « Relancez le paquet » faisait refabriquer un paquet sans raison.
  it('l’enregistrement sans réponse : « peut-être enregistré », jamais « ne l’a pas enregistré »', async () => {
    faux.enregistrement = { ok: false, message: 'La connexion à internet s’est coupée avant la réponse : une lecture se refait simplement, mais un enregistrement a peut-être abouti, à vérifier avant de recommencer.' }
    const bouton = monter()
    act(() => { fireEvent.click(bouton) })
    await act(async () => { faux.liberer!() })
    const alerte = await screen.findByRole('alert')
    expect(alerte.textContent).toBe('Le paquet est téléchargé. La connexion à internet s’est coupée avant la réponse : son téléchargement est peut-être enregistré. '
      + 'Relisez la carte du départ du client une fois le réseau revenu, avant de relancer le paquet.')
  })

  it('une piste d’audit refusée (lue en partie) : aucun paquet, rien ne se télécharge ni ne s’enregistre (INAL3c)', async () => {
    faux.piste = { etat: 'refusee', motif: 'Les mouvements bancaires n’ont pas pu être lus en entier (2 sur 3).' }
    fireEvent.click(monter())
    await act(async () => { faux.liberer!() })
    expect((await screen.findByRole('alert')).textContent)
      .toContain('Aucun paquet d’archive : la piste d’audit de l’exercice n’a pas pu se produire (Les mouvements bancaires')
    expect(faux.telechargements).toBe(0)
    expect(faux.enregistrements).toHaveLength(0)
  })

  it('un PDF de la 2035 impossible : le paquet part sans lui, et l’écran le dit après le téléchargement (INAL3c)', async () => {
    faux.pdf = { etat: 'impossible', motif: 'Formulaire 2035 introuvable (404)' }
    fireEvent.click(monter())
    await act(async () => { faux.liberer!() })
    expect(await screen.findByText(/Paquet d’archive téléchargé : 4 fichiers/)).toBeTruthy()
    expect(faux.telechargements).toBe(1)
    expect((await screen.findByRole('status')).textContent)
      .toContain('Attention : le PDF de la 2035 n’est pas dans le paquet (Formulaire 2035 introuvable (404))')
  })

})

// jour-10#1 : une clé par année démontait le bouton pendant qu'il fabriquait — l'issue (un enregistrement refusé) se perdait, et un
// retour sur l'exercice offrait un second paquet. Une seule instance par dossier, l'issue étiquetée de l'exercice qui l'a produite.
describe('PaquetDArchiveBouton — d’un exercice validé à l’autre, pendant la fabrication', () => {
  const rendu = (annee: number) => (
    <PaquetDArchiveBouton
      dossierId="d1" dossierSiret="12345678900012" annee={annee} indisponible={null} sansEmpreinte={annee === 2026 ? 1 : 0}
      fec={() => ({ nom: `123456789FEC${annee}1231.txt`, contenu: 'JournalCode\r\nAC' })}
      pisteAudit={async () => { faux.pistes++; return faux.piste }}
    />
  )

  it('l’issue reste à son exercice, et aucun second paquet ne part tant que le premier se fabrique', async () => {
    faux.enregistrement = { ok: false, message: 'refus fictif' }
    const { rerender } = render(rendu(2025))
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Paquet d’archive 2025' })) })
    rerender(rendu(2026))
    const autre = screen.getByRole('button', { name: /2025 en cours/ }) as HTMLButtonElement
    expect(autre.disabled).toBe(true)
    rerender(rendu(2025))
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Paquet en cours…' })) })
    expect(faux.lectures).toBe(1)
    rerender(rendu(2026))
    await act(async () => { faux.liberer!() })
    await vi.waitFor(() => expect(faux.enregistrements).toHaveLength(1))
    // Sous 2026 : ni l'issue de 2025, et l'avis d'avant le clic de 2026 reste.
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByText(/1 pièce citée par l’exercice 2026/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Paquet d’archive 2026' }) as HTMLButtonElement).disabled).toBe(false)
    rerender(rendu(2025))
    expect(screen.getByRole('alert').textContent).toContain('la base ne l’a pas enregistré (refus fictif)')
  })

  it('l’onglet Écritures ne clé plus le bouton par exercice : il ne se démonte pas pendant la fabrication', () => {
    const source = readFileSync('src/pages/dossier/EcrituresTab.tsx', 'utf8')
    const cle = /<PaquetDArchiveBouton\s+key=\{`([^`]*)`\}/.exec(source)?.[1]
    expect(cle).toBe('paquet-${dossierId}')
  })
})
