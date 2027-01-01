import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CabinetBrandingPage from './CabinetBrandingPage'
import type { Cabinet } from '../lib/types'
import { ModulesFournis } from '../context/ModulesOuverts'
import { PHRASE_ILLISIBLE } from '../lib/moduleFerme'

// « ENREGISTRER » LA CHARTE NE SE PROTÉGEAIT QUE PAR UN ÉTAT (09/10/2026).
//
// `disabled={saving}` ne prend effet qu'au rendu suivant : deux soumissions du même rendu, un nouveau logo choisi, envoyaient
// DEUX fichiers au seau `cabinet-logos` (`logo-<horodatage>`), retiraient deux fois l'ancien, et la seconde mise à jour du
// cabinet désignait son propre fichier — le premier restait dans le seau sans que rien ne le désigne : un orphelin, que
// seul un ménage à la main retrouverait. Sur la même milliseconde, le second envoi butait sur le premier et l'écran disait
// l'échec d'un enregistrement réussi. Le cas à TROIS envois est le seul à distinguer un verrou posé dans le `try`.
const faux = vi.hoisted(() => ({
  cabinet: null as unknown,
  envois: [] as string[],
  // Le type que porte chaque corps envoyé au seau public : c'est lui qu'il sert (lib/bornesStockage.ts, ligne 22.6).
  typesEnvoyes: [] as string[],
  // La réponse d'un envoi au seau attend `porteEnvoi` quand le test la pose : la fenêtre pendant laquelle un second
  // envoi arrive.
  porteEnvoi: null as Promise<void> | null,
  erreurEnvoi: null as { message: string } | null,
  // Le refus de la lecture de la charte (PRAT3-Q1), nul : la charte rendue.
  refusLecture: null as string | null,
  misesAJour: [] as Record<string, unknown>[],
  retraits: [] as string[][],
  // Ce que la base rend d'une mise à jour de `cabinets` : son refus, ou la ligne écrite (nulle : écartée sans erreur).
  refusMiseAJour: null as { message: string } | null,
  ligneEcrite: { id: 'cab1' } as unknown,
  // L'ordre des gestes : chaque mise à jour et chaque retrait du seau, à la suite.
  ordre: [] as string[],
}))

// LE MODÈLE DE PLAN DU CABINET (ligne 43, PC5 ; drapeau levé le 12/11/2026, la migration en production) : ce fichier
// garde l'état d'avant, le drapeau baissé — la levée a ses propres tests (ModeleDuCabinetCarte.test.tsx).
vi.mock('../lib/modeleDuCabinet', async (original) => ({ ...(await original<typeof import('../lib/modeleDuCabinet')>()), MODELE_DU_CABINET_PREVU: false }))

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      if (table !== 'cabinets') throw new Error(`table inattendue : ${table}`)
      const chaine: Record<string, unknown> = {}
      let miseAJour = false
      Object.assign(chaine, {
        select: () => chaine,
        update: (valeur: Record<string, unknown>) => { miseAJour = true; faux.misesAJour.push(valeur); faux.ordre.push('mise à jour'); return chaine },
        eq: () => chaine,
        maybeSingle: () => Promise.resolve(miseAJour
          ? (faux.refusMiseAJour ? { data: null, error: faux.refusMiseAJour } : { data: faux.ligneEcrite, error: null })
          : faux.refusLecture
            ? { data: null, error: { message: faux.refusLecture } }
            : { data: faux.cabinet, error: null }),
      })
      return chaine
    },
    storage: {
      from: () => ({
        upload: (chemin: string, corps?: Blob) => {
          faux.envois.push(chemin)
          faux.typesEnvoyes.push(corps?.type ?? '(aucun corps)')
          return (faux.porteEnvoi ?? Promise.resolve()).then(() => ({ error: faux.erreurEnvoi }))
        },
        remove: (chemins: string[]) => {
          faux.retraits.push(chemins)
          faux.ordre.push(`retrait ${chemins.join(', ')}`)
          return Promise.resolve({ data: [], error: null })
        },
        getPublicUrl: (chemin: string) => ({ data: { publicUrl: `https://stockage.exemple/${chemin}` } }),
      }),
    },
  },
}))

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ monCabinetId: 'cab1' }) }))
// La barre latérale relit la charte sur ce signal : rien à relire ici.
vi.mock('../lib/branding', () => ({ signalerMajBranding: () => {} }))

// Typé sans `as` : le compilateur confronte le jeu d'essai à la table.
function cabinet(o: Partial<Cabinet> = {}): Cabinet {
  return {
    id: 'cab1', nom: 'Cabinet Fictif', couleur_primaire: '#2f7a6f', couleur_primaire_claire: null,
    police_google_font: null, logo_storage_path: 'cab1/logo-ancien.png', created_at: '2026-09-01T10:00:00Z', ...o,
  }
}

beforeEach(() => {
  // jsdom n'implémente pas `createObjectURL`, que l'aperçu du logo choisi appelle.
  URL.createObjectURL = () => 'blob:apercu'
  URL.revokeObjectURL = () => {}
  faux.cabinet = cabinet()
  faux.envois = []
  faux.typesEnvoyes = []
  faux.porteEnvoi = null
  faux.erreurEnvoi = null
  faux.misesAJour = []
  faux.retraits = []
  faux.refusMiseAJour = null
  faux.ligneEcrite = { id: 'cab1' }
  faux.ordre = []
})

// Une porte laissée par un test qui échoue ne doit pas faire échouer les suivants.
afterEach(() => { faux.porteEnvoi = null; faux.refusLecture = null })

// LA CHARTE ILLISIBLE (PRAT3-Q1, 02/12/2026) : le message de la base remplaçait la phrase qui dit ce qui n'a pas pu être lu
// (« permission denied for table cabinets La charte affichée ci-dessus… »). La phrase d'abord, le message entre parenthèses.
describe('CabinetBrandingPage — la charte illisible', () => {
  it('dit ce qui n’a pas pu être lu, puis le message de la base entre parenthèses, et n’offre pas d’enregistrer', async () => {
    faux.refusLecture = 'permission denied for table cabinets'
    await act(async () => { render(<CabinetBrandingPage />) })
    expect(await screen.findByText(
      /^La charte du cabinet n'a pas pu être lue \(permission denied for table cabinets\)\. La charte affichée ci-dessus/,
    )).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

function retenirLEnvoi(): () => Promise<void> {
  let ouvrir = () => {}
  faux.porteEnvoi = new Promise<void>((resolve) => { ouvrir = resolve })
  return async () => {
    faux.porteEnvoi = null
    await act(async () => { ouvrir() })
  }
}

// Les huit octets qui ouvrent tout PNG : le logo se juge à sa signature, plus à son nom (ligne 22.6).
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d])

// La charte lue, un nouveau logo choisi : l'enregistrement l'enverra au seau.
async function choisirUnLogo() {
  await act(async () => { render(<CabinetBrandingPage />) })
  const logo = new File([PNG], 'logo.png', { type: 'image/png' })
  await act(async () => { fireEvent.change(screen.getByLabelText('Logo'), { target: { files: [logo] } }) })
  const bouton = screen.getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement
  return { bouton, formulaire: bouton.closest('form')! }
}

describe('CabinetBrandingPage — le verrou de l’enregistrement de la charte', () => {
  it('n’envoie qu’un logo quand le formulaire est soumis deux fois dans le même rendu', async () => {
    const { bouton } = await choisirUnLogo()
    const liberer = retenirLEnvoi()

    await act(async () => { bouton.click(); bouton.click() })

    expect(faux.envois).toHaveLength(1)
    expect(bouton.disabled).toBe(true)
    expect(bouton.textContent).toBe('Enregistrement…')
    await liberer()
    // Un seul fichier, et c'est lui que le cabinet désigne : l'ancien est retiré une fois.
    expect(faux.misesAJour).toEqual([expect.objectContaining({ logo_storage_path: faux.envois[0] })])
    expect(faux.retraits).toEqual([['cab1/logo-ancien.png']])
    expect(screen.getByText('Enregistré.')).toBeTruthy()
  })

  it('trois soumissions du formulaire — « Entrée » dans un champ — n’en envoient qu’un', async () => {
    const { formulaire } = await choisirUnLogo()
    const liberer = retenirLEnvoi()

    await act(async () => { for (let i = 0; i < 3; i++) fireEvent.submit(formulaire) })

    expect(faux.envois).toHaveLength(1)
    await liberer()
    expect(faux.misesAJour).toHaveLength(1)
  })

  it('relâche le verrou sur un envoi refusé, et le dit', async () => {
    faux.erreurEnvoi = { message: 'The resource already exists' }
    const { bouton } = await choisirUnLogo()

    await act(async () => { bouton.click() })
    expect(screen.getByText(/The resource already exists/)).toBeTruthy()
    // Rien n'a désigné un fichier qui n'est pas arrivé.
    expect(faux.misesAJour).toEqual([])
    faux.erreurEnvoi = null
    await act(async () => { screen.getByRole('button', { name: 'Enregistrer' }).click() })

    expect(faux.envois).toHaveLength(2)
    expect(faux.misesAJour).toHaveLength(1)
  })
})

// LE SEAU DES LOGOS EST PUBLIC (ligne 22.6) : il sert chaque fichier sous le type qu'on lui a dit, à quiconque a
// l'adresse. Le champ ne propose plus le SVG, qui peut porter du script ; un logo se juge à ses premiers octets — un SVG
// renommé .png est refusé, un PNG nommé .svg part en PNG, sous un chemin .png — et à son poids (500 Kio).
describe('CabinetBrandingPage — les bornes du seau public des logos', () => {
  const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')

  async function choisir(fichier: File) {
    await act(async () => { render(<CabinetBrandingPage />) })
    await act(async () => { fireEvent.change(screen.getByLabelText('Logo'), { target: { files: [fichier] } }) })
  }

  it('le champ ne propose plus le SVG, et dit les formats et la borne', async () => {
    await act(async () => { render(<CabinetBrandingPage />) })
    expect(screen.getByLabelText('Logo').getAttribute('accept')).toBe('.png,.jpg,.jpeg,.webp')
    expect(screen.getByText(/PNG, JPEG ou WebP/).textContent).toBe('PNG, JPEG ou WebP, 500\u00a0Ko au plus.')
  })

  it('un SVG, même renommé .png, est refusé au choix, et rien ne part à l’enregistrement', async () => {
    await choisir(new File([SVG], 'logo.png', { type: 'image/png' }))
    expect(document.querySelector('.error-text')?.textContent)
      .toBe('Ce logo n’est pas pris : format non pris en charge (un logo se dépose en PNG, JPEG ou WebP).')
    await act(async () => { screen.getByRole('button', { name: 'Enregistrer' }).click() })
    expect(faux.envois).toEqual([])
    // La charte s'enregistre sans toucher au logo en place.
    expect(faux.misesAJour).toEqual([expect.objectContaining({ logo_storage_path: 'cab1/logo-ancien.png' })])
  })

  it('un logo trop lourd est refusé, avec son poids et la borne', async () => {
    const lourd = new File([PNG], 'logo.png', { type: 'image/png' })
    Object.defineProperty(lourd, 'size', { value: 800 * 1024 })
    await choisir(lourd)
    expect(document.querySelector('.error-text')?.textContent)
      .toBe('Ce logo n’est pas pris : il pèse 800\u00a0Ko, au-delà des 500\u00a0Ko qu’un logo peut peser.')
  })

  it('un PNG nommé .svg part en PNG, sous un chemin .png', async () => {
    await choisir(new File([PNG], 'logo.svg', { type: 'image/svg+xml' }))
    expect(document.querySelector('.error-text')).toBeNull()
    await act(async () => { screen.getByRole('button', { name: 'Enregistrer' }).click() })
    expect(faux.envois).toEqual([expect.stringMatching(/^cab1\/logo-\d+\.png$/)])
    expect(faux.typesEnvoyes).toEqual(['image/png'])
  })
})

// NEUF-Q2 (A), 02/12/2026 : la carte « Modules de votre cabinet », en lecture seule, sur l'état que la coque a lu — aucune
// lecture de plus (le faux client lève sur toute table autre que `cabinets`, et `cabinets` n'est lue que par la charte).
describe('CabinetBrandingPage — les modules de votre cabinet (NEUF-Q2)', () => {
  const page = async (etat: Parameters<typeof ModulesFournis>[0]['etat']) => {
    await act(async () => { render(<ModulesFournis etat={etat}><CabinetBrandingPage /></ModulesFournis>) })
  }
  const carte = () => screen.getByRole('heading', { name: 'Modules de votre cabinet' }).closest('section') as HTMLElement

  it('au socle seul : les huit modules fermés, sans geste dans la carte', async () => {
    await page({ etat: 'lus', ouverts: [] })
    expect(carte().textContent).toContain('Aucun des 8 modules n’est ouvert à votre cabinet.')
    expect(carte().querySelectorAll('[data-module]')).toHaveLength(8)
    expect(carte().querySelectorAll('button, input, select')).toHaveLength(0)
  })

  it('tout ouvert : les huit ouverts', async () => {
    await page({ etat: 'lus', ouverts: ['tenue', 'facturation', 'facture_electronique', 'assurance_maladie', 'espace_client', 'assistant', 'honoraires', 'connexion_bancaire'] })
    expect(carte().textContent).toContain('Les 8 modules sont ouverts à votre cabinet.')
  })

  // NEUF3-Q5 (A), 02/12/2026 : la carte en TÊTE de la page, avant la charte (sa couleur, sa police, son logo), dans les trois états.
  it.each([
    ['lus', { etat: 'lus' as const, ouverts: [] }],
    ['en lecture', { etat: 'lecture' as const, ouverts: [] }],
    ['illisibles', { etat: 'illisibles' as const, ouverts: [], motif: 'refusé' }],
  ])('en tête de la page, avant la charte : %s', async (_nom, etat) => {
    await page(etat)
    const formulaire = screen.getByLabelText("Couleur d'accent").closest('form') as HTMLElement
    expect(carte().compareDocumentPosition(formulaire) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const titre = screen.getByRole('heading', { level: 1, name: 'Apparence du cabinet' })
    expect(titre.compareDocumentPosition(carte()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('illisible : la carte le dit, sans aucun module', async () => {
    await page({ etat: 'illisibles', ouverts: [], motif: 'refusé' })
    expect(carte().textContent).toContain(PHRASE_ILLISIBLE)
    expect(carte().querySelectorAll('[data-module]')).toHaveLength(0)
  })
})

// LE LOGO D'UN CABINET NE SE PERD PLUS SUR UNE ÉCRITURE REFUSÉE (relecture adverse du parcours « un cabinet neuf », 12/12/2026).
// L'enregistrement retirait l'ANCIEN logo du seau AVANT d'écrire la ligne : une écriture refusée laissait le cabinet désigner un
// fichier retiré — un logo cassé sur tous les écrans du cabinet et de ses clients. Et une écriture que la base écarte sans erreur
// (zéro ligne) se disait « Enregistré. ». « Retirer le logo » retirait de même le fichier avant la ligne.
describe('CabinetBrandingPage — le logo ne se perd pas sur une écriture refusée', () => {
  it('la mise à jour refusée : l’ancien logo reste, le nouveau envoyé se retire, et l’échec se dit', async () => {
    faux.refusMiseAJour = { message: 'délai dépassé' }
    await choisirUnLogo()
    await act(async () => { screen.getByRole('button', { name: 'Enregistrer' }).click() })
    expect(faux.retraits.flat()).not.toContain('cab1/logo-ancien.png')
    expect(faux.retraits).toEqual([[faux.envois[0]]])
    expect(screen.queryByText('Enregistré.')).toBeNull()
    expect(screen.getByText(/délai dépassé/)).toBeTruthy()
  })

  it('la mise à jour écartée sans erreur (aucune ligne rendue) ne se dit pas « Enregistré. », et l’ancien logo reste', async () => {
    faux.ligneEcrite = null
    await choisirUnLogo()
    await act(async () => { screen.getByRole('button', { name: 'Enregistrer' }).click() })
    expect(faux.retraits.flat()).not.toContain('cab1/logo-ancien.png')
    expect(screen.queryByText('Enregistré.')).toBeNull()
    expect(screen.getByText(/n’a pas été enregistrée/)).toBeTruthy()
  })

  it('enregistrée : la ligne d’abord, l’ancien logo ensuite', async () => {
    await choisirUnLogo()
    await act(async () => { screen.getByRole('button', { name: 'Enregistrer' }).click() })
    expect(faux.ordre).toEqual(['mise à jour', 'retrait cab1/logo-ancien.png'])
  })

  it('la réponse perdue en route (connexion coupée) : aucun logo ne se retire, ni l’ancien ni le nouveau, et l’écran le dit', async () => {
    faux.refusMiseAJour = { message: 'TypeError: Load failed' }
    await choisirUnLogo()
    await act(async () => { screen.getByRole('button', { name: 'Enregistrer' }).click() })
    expect(faux.retraits).toEqual([])
    expect(screen.getByText(/la charte est peut-être enregistrée\. Relisez la charte une fois le réseau revenu/)).toBeTruthy()
  })

  // UN ENVOI DU LOGO COUPÉ AU MILIEU (relecture du 12/12/2026, la règle de l'import en lot) : « la charte est peut-être
  // enregistrée » se disait, alors qu'aucune écriture de la charte n'était partie. Le logo peut-être arrivé se dit, rien ne se retire.
  it('l’envoi du logo coupé au milieu : la charte pas écrite, le logo peut-être arrivé dit, rien de retiré', async () => {
    faux.erreurEnvoi = { message: 'TypeError: Failed to fetch' }
    const console_ = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await choisirUnLogo()
      await act(async () => { screen.getByRole('button', { name: 'Enregistrer' }).click() })
      expect(faux.misesAJour).toEqual([])
      expect(faux.retraits).toEqual([])
      expect(screen.getByText(/La connexion à internet s’est coupée/).textContent).toBe(
        'La connexion à internet s’est coupée. La charte n’est pas enregistrée ; faute de réponse, on ne sait pas si le logo envoyé est '
        + 'arrivé : s’il l’est, il reste dans l’espace du cabinet, sans charte qui le désigne.',
      )
    } finally {
      console_.mockRestore()
    }
  })

  it('« Retirer le logo » : la ligne d’abord ; refusée, le fichier reste', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.cabinet = cabinet()
    faux.refusMiseAJour = { message: 'délai dépassé' }
    await act(async () => { render(<CabinetBrandingPage />) })
    await act(async () => { screen.getByRole('button', { name: 'Retirer le logo' }).click() })
    expect(faux.retraits).toEqual([])
    expect(screen.getByText(/délai dépassé/)).toBeTruthy()
  })
})

// UNE COULEUR D'ACCENT ILLISIBLE SE DIT (relecture adverse du 12/12/2026) : le texte des boutons est blanc sur l'accent
// (index.css, `.btn-primary`) ; un accent clair le rendait illisible sans que l'écran le dise. Un avis, jamais un refus.
describe('CabinetBrandingPage — le contraste de la couleur d’accent', () => {
  it('nl-6#1 : une couleur tapée sans dièse s’écrit normalisée', async () => {
    faux.cabinet = cabinet()
    await act(async () => { render(<CabinetBrandingPage />) })
    await act(async () => { fireEvent.change(screen.getByPlaceholderText('#2f7a6f'), { target: { value: ' 1D4587 ' } }) })
    await act(async () => { screen.getByRole('button', { name: 'Enregistrer' }).click() })
    expect(faux.misesAJour.at(-1)).toMatchObject({ couleur_primaire: '#1d4587' })
  })

  it('un jaune clair : l’avis dit le contraste du texte blanc ; la couleur par défaut, aucun avis', async () => {
    faux.cabinet = cabinet()
    await act(async () => { render(<CabinetBrandingPage />) })
    expect(screen.queryByText(/peu lisible/)).toBeNull()
    await act(async () => { fireEvent.change(screen.getByPlaceholderText('#2f7a6f'), { target: { value: '#ffeb3b' } }) })
    expect(screen.getByText(/peu lisible/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement).disabled).toBe(false)
  })
})
