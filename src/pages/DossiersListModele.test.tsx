import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import DossiersList, { CREATION_SANS_REPONSE, MODELE_SANS_REPONSE } from './DossiersList'
import { modeleDeLaReponse, type LectureDuModele } from '../lib/modeleDuCabinet'
import { ROLES_DE_LA_BASE } from '../test/rolesDeLaBase'

// « NOUVEAU DOSSIER » APPLIQUE LE MODÈLE DE PLAN DU CABINET (ligne 43, PC5), sous les deux états du drapeau
// (`MODELE_DU_CABINET_PREVU`, joué par un accesseur) : levé, la fenêtre dit avant le clic ce qu'elle fera du modèle, attend
// sa lecture, crée le dossier PUIS applique le modèle, une seule fois sous deux soumissions du même rendu ; un refus du
// modèle se dit, le dossier créé reste ; baissé, la création d'hier, sans lecture ni application.

const drapeau = vi.hoisted(() => ({ leve: true }))
vi.mock('../lib/modeleDuCabinet', async (original) => {
  const vrai = await original<typeof import('../lib/modeleDuCabinet')>()
  return { ...vrai, get MODELE_DU_CABINET_PREVU() { return drapeau.leve } }
})

// LA PREMIÈRE ANNÉE TENUE (NEUF3-Q3 (A)) : le drapeau de sa migration, par un accesseur — la création par le modèle est l'un des deux
// chemins d'insertion de « Nouveau dossier » (l'autre, sans modèle, est joué dans DossiersList.test.tsx).
const premiereAnnee = vi.hoisted(() => ({ prevue: false }))
vi.mock('../lib/premiereAnneeTenue', async (original) => ({
  ...(await original<typeof import('../lib/premiereAnneeTenue')>()),
  get PREMIERE_ANNEE_TENUE_PREVUE() { return premiereAnnee.prevue },
}))

const faux = vi.hoisted(() => ({
  modele: null as unknown as LectureDuModele,
  retenueModele: null as Promise<void> | null,
  lectures: 0,
  creations: [] as unknown[],
  applications: [] as string[],
  refusApplication: null as string | null,
  retenueCreation: null as Promise<void> | null,
  // Le refus de l'insertion du dossier (un objet nu, comme PostgREST le rend), nul sinon.
  refusCreation: null as { message: string; code: string } | null,
  signaux: 0,
}))

vi.mock('../lib/modeleDuCabinetLecture', () => ({
  lireLeModeleDuCabinet: async (cabinetId: string) => {
    faux.lectures++
    if (faux.retenueModele) await faux.retenueModele
    return { cabinetId, lecture: faux.modele }
  },
  appliquerLeModeleAuDossier: async (dossierId: string) => {
    faux.applications.push(dossierId)
    return faux.refusApplication ? { applique: false, refus: faux.refusApplication } : { applique: true, nombre: 1 }
  },
}))
// La profession tirée du SIRET (lib/sirene.ts) : une réponse par SIRET, retenue tant que le test ne la libère pas — la fenêtre
// où un SIRET changé reçoit la réponse d'un autre.
const sirene = vi.hoisted(() => ({
  reponses: {} as Record<string, { codeNaf: string; libelleNaf: string | null } | null>,
  retenues: {} as Record<string, Promise<void>>,
  appels: [] as string[],
}))
vi.mock('../lib/sirene', () => ({
  rechercherCodeNaf: async (siret: string) => {
    const net = siret.replace(/\D/g, '')
    sirene.appels.push(net)
    if (net.length !== 14) return null
    if (net in sirene.retenues) await sirene.retenues[net]
    return sirene.reponses[net] ?? null
  },
}))
vi.mock('../lib/listeDossiers', () => ({ signalerMajDossiers: () => { faux.signaux++ } }))
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'u-chef' } }, monCabinetId: 'cab', estChef: true }) }))
vi.mock('../lib/supabase', () => ({
  supabase: {
    rpc: () => Promise.resolve({ data: { dossiers: [] }, error: null }),
    from: () => {
      const chaine: Record<string, unknown> = {}
      let creation = false
      Object.assign(chaine, {
        select: () => chaine, eq: () => chaine, gte: () => chaine, order: () => chaine, range: () => chaine,
        single: () => chaine,
        insert: (ligne: unknown) => { creation = true; faux.creations.push(ligne); return chaine },
        then: (suite: (r: unknown) => unknown) => {
          if (creation) {
            const repondre = () => (faux.refusCreation ? { data: null, error: faux.refusCreation } : { data: { id: 'nouveau' }, error: null })
            return (faux.retenueCreation ? faux.retenueCreation.then(repondre) : Promise.resolve(repondre())).then(suite)
          }
          return Promise.resolve({ data: [], error: null, count: 0 }).then(suite)
        },
      })
      return chaine
    },
  },
}))

function lecture(regles: Record<string, string> = {}): LectureDuModele {
  return modeleDeLaReponse({
    data: ROLES_DE_LA_BASE.map((r) => ({
      role: r.role, compte: regles[r.role] ?? r.compteDefaut, libelle: r.libelleDefaut,
      prefixe_auxiliaire: r.prefixeAuxiliaireDefaut, origine: r.role in regles ? 'modele_du_cabinet' : 'application',
    })),
    error: null,
  })
}

async function monterFormulaireRempli() {
  await act(async () => { render(<MemoryRouter initialEntries={['/dossiers?nouveau=1']}><DossiersList /></MemoryRouter>) })
  const champ = screen.getByLabelText('Nom du client')
  await act(async () => { fireEvent.change(champ, { target: { value: 'Cabinet Martin' } }) })
}
const creer = () => screen.queryByRole('button', { name: /^(Créer|Création…)$/ }) as HTMLButtonElement | null

describe('« Nouveau dossier » et le modèle de plan du cabinet', () => {
  beforeEach(() => {
    drapeau.leve = true
    premiereAnnee.prevue = false
    faux.modele = lecture({ banque: '512100' })
    faux.retenueModele = null
    faux.lectures = 0
    faux.creations = []
    faux.applications = []
    faux.refusApplication = null
    faux.retenueCreation = null
    faux.signaux = 0
    faux.refusCreation = null
    sirene.reponses = {}
    sirene.retenues = {}
    sirene.appels = []
  })
  afterEach(() => { faux.retenueModele = null; faux.retenueCreation = null })

  // RELECTURE ADVERSE DU 12/12/2026 : les premières minutes du premier dossier réel.
  describe('le SIRET, le nom et la profession détectée', () => {
    const A = '73282932000074'
    const B = '55210055400013'
    const siret = () => screen.getByLabelText('SIRET') as HTMLInputElement
    const detecter = () => screen.getByRole('button', { name: 'Détecter la profession' }).click()
    const creation = () => faux.creations[0] as Record<string, unknown>

    it('l’insertion refusée se dit dans la fenêtre restée ouverte, sans modèle appliqué ni liste relue, et se refait', async () => {
      faux.refusCreation = { message: 'new row violates row-level security policy for table "dossiers"', code: '42501' }
      await monterFormulaireRempli()
      await act(async () => { creer()!.click() })
      expect(faux.creations).toHaveLength(1)
      expect(faux.applications).toEqual([])
      expect(faux.signaux).toBe(0)
      expect(screen.getByLabelText('Nom du client')).toBeTruthy()
      expect(document.querySelector('.error-text')?.textContent ?? '').not.toBe('')
      faux.refusCreation = null
      await act(async () => { creer()!.click() })
      expect(faux.creations).toHaveLength(2)
      expect(faux.applications).toEqual(['nouveau'])
    })

    it('le SIRET recopié avec ses espaces s’enregistre en chiffres seuls', async () => {
      await monterFormulaireRempli()
      await act(async () => { fireEvent.change(siret(), { target: { value: ' 732 829 320\u00a000074 ' } }) })
      expect(screen.queryByText(/quatorze chiffres|clé de contrôle/)).toBeNull()
      await act(async () => { creer()!.click() })
      expect(creation().siret).toBe(A)
    })

    it('un SIRET de treize chiffres, ou à la clé fausse, se dit avant le clic, sans retenir la création', async () => {
      await monterFormulaireRempli()
      await act(async () => { fireEvent.change(siret(), { target: { value: '7328293200007' } }) })
      expect(screen.getByText(/^Un SIRET a quatorze chiffres ; celui-ci en a 13/)).toBeTruthy()
      await act(async () => { fireEvent.change(siret(), { target: { value: '73282932000075' } }) })
      expect(screen.getByText(/^La clé de contrôle de ce SIRET ne correspond pas/)).toBeTruthy()
      expect(creer()!.disabled).toBe(false)
      await act(async () => { creer()!.click() })
      expect(faux.creations).toHaveLength(1)
    })

    it('un nom fait de blancs ne crée rien et le dit ; un nom bordé de blancs part sans eux', async () => {
      await monterFormulaireRempli()
      await act(async () => { fireEvent.change(screen.getByLabelText('Nom du client'), { target: { value: '   ' } }) })
      await act(async () => { fireEvent.submit(siret().form!) })
      expect(faux.creations).toHaveLength(0)
      expect(screen.getByText('Saisissez le nom du client.')).toBeTruthy()
      await act(async () => { fireEvent.change(screen.getByLabelText('Nom du client'), { target: { value: '  Cabinet Martin ' } }) })
      await act(async () => { fireEvent.change(screen.getByLabelText('Contact'), { target: { value: '   ' } }) })
      await act(async () => { creer()!.click() })
      expect(creation().nom).toBe('Cabinet Martin')
      expect(creation().contact_nom).toBeNull()
    })

    // « Toute API tierce part d'un clic » (CLAUDE.md, RGPD.md) : la sortie du champ n'envoie rien.
    it('la sortie du champ SIRET n’appelle pas l’API SIRENE ; seul « Détecter la profession » l’appelle, et l’échec se dit', async () => {
      await monterFormulaireRempli()
      expect(screen.queryByRole('button', { name: 'Détecter la profession' })).toBeNull()
      await act(async () => { fireEvent.change(siret(), { target: { value: A } }) })
      await act(async () => { fireEvent.blur(siret()) })
      expect(sirene.appels).toEqual([])
      const detecter = screen.getByRole('button', { name: 'Détecter la profession' }) as HTMLButtonElement
      expect(detecter.type).toBe('button')
      await act(async () => { detecter.click(); detecter.click() })
      expect(sirene.appels).toEqual([A])
      expect(screen.getByText(/Profession introuvable pour ce SIRET/)).toBeTruthy()
      expect(faux.creations).toEqual([])
      await act(async () => { fireEvent.change(siret(), { target: { value: B } }) })
      expect(screen.queryByText(/Profession introuvable/)).toBeNull()
    })

    it('la réponse lente d’un SIRET quitté n’écrase pas la profession du SIRET saisi', async () => {
      let libererA = () => {}
      sirene.retenues[A] = new Promise<void>((r) => { libererA = r })
      sirene.reponses[A] = { codeNaf: '86.21Z', libelleNaf: 'Activité des médecins généralistes' }
      sirene.reponses[B] = { codeNaf: '86.90E', libelleNaf: 'Activités des professionnels de la rééducation' }
      await monterFormulaireRempli()
      await act(async () => { fireEvent.change(siret(), { target: { value: A } }) })
      await act(async () => { detecter() })
      await act(async () => { fireEvent.change(siret(), { target: { value: B } }) })
      await act(async () => { detecter() })
      expect(screen.getByText(/rééducation/)).toBeTruthy()
      await act(async () => { libererA() })
      expect(screen.queryByText(/généralistes/)).toBeNull()
      await act(async () => { creer()!.click() })
      expect(creation().code_naf).toBe('86.90E')
    })

    it('un SIRET changé puis validé par Entrée, sans quitter le champ, ne part pas avec la profession de l’autre', async () => {
      sirene.reponses[A] = { codeNaf: '86.21Z', libelleNaf: 'Activité des médecins généralistes' }
      await monterFormulaireRempli()
      await act(async () => { fireEvent.change(siret(), { target: { value: A } }) })
      await act(async () => { detecter() })
      expect(screen.getByText(/généralistes/)).toBeTruthy()
      await act(async () => { fireEvent.change(siret(), { target: { value: B } }) })
      expect(screen.queryByText(/généralistes/)).toBeNull()
      await act(async () => { fireEvent.submit(siret().form!) })
      expect(creation().siret).toBe(B)
      expect(creation().code_naf).toBeNull()
      expect(creation().libelle_naf).toBeNull()
    })
  })

  it('dit avant le clic que le modèle s’appliquera, crée le dossier puis l’applique, et se referme', async () => {
    await monterFormulaireRempli()
    expect(screen.getByText('Le modèle de plan du cabinet s’appliquera au dossier créé : 1 rôle réglé (Banque 512100).')).toBeTruthy()
    await act(async () => { creer()!.click() })
    expect(faux.creations).toHaveLength(1)
    expect(faux.applications).toEqual(['nouveau'])
    expect(screen.queryByLabelText('Nom du client')).toBeNull()
  })

  it('tant que le modèle n’est pas lu, « Créer » attend', async () => {
    let liberer = () => {}
    faux.retenueModele = new Promise<void>((r) => { liberer = r })
    await monterFormulaireRempli()
    expect(screen.getByText('Lecture du modèle de plan du cabinet…')).toBeTruthy()
    expect(creer()!.disabled).toBe(true)
    await act(async () => { liberer() })
    expect(creer()!.disabled).toBe(false)
  })

  it('deux soumissions dans le même `act` : un dossier, une application', async () => {
    await monterFormulaireRempli()
    let liberer = () => {}
    faux.retenueCreation = new Promise<void>((r) => { liberer = r })
    const bouton = creer()!
    await act(async () => { bouton.click(); bouton.click() })
    await act(async () => { liberer() })
    expect(faux.creations).toHaveLength(1)
    expect(faux.applications).toEqual(['nouveau'])
  })

  it('le modèle refusé par la base : la fenêtre le dit, le dossier créé reste et la liste se relit', async () => {
    faux.refusApplication = 'Accès refusé à ce dossier.'
    await monterFormulaireRempli()
    await act(async () => { creer()!.click() })
    expect(faux.creations).toHaveLength(1)
    expect(screen.getByText('Le dossier est créé, mais le modèle de plan du cabinet ne lui a pas été appliqué : Accès refusé à ce dossier. Son plan reste celui de l’application.')).toBeTruthy()
    expect(creer()).toBeNull()
    expect(screen.getByRole('button', { name: 'Fermer' })).toBeTruthy()
    expect(faux.signaux).toBeGreaterThan(0)
  })

  // RELECTURE ADVERSE DU 12/12/2026 (les premiers écrans) : une connexion coupée pendant la création.
  describe('une connexion coupée pendant la création', () => {
    it('l’insertion sans réponse ne recopie pas le message du navigateur, dit que le dossier est peut-être créé, et n’offre plus « Créer »', async () => {
      // supabase-js rend la coupure comme un objet d'erreur ordinaire, au message du moteur (Safari, celui de l'iPhone).
      faux.refusCreation = { message: 'TypeError: Load failed', code: '' }
      await monterFormulaireRempli()
      await act(async () => { creer()!.click() })
      expect(faux.creations).toHaveLength(1)
      const textes = [...document.querySelectorAll('.error-text')].map((e) => e.textContent).join(' ')
      expect(textes).not.toMatch(/TypeError|Load failed/)
      expect(screen.getByText(CREATION_SANS_REPONSE)).toBeTruthy()
      // Un second clic créerait un second dossier si le premier est passé : « Créer » ne s'offre plus, « Fermer » oui.
      expect(creer()).toBeNull()
      expect(screen.getByRole('button', { name: 'Fermer' })).toBeTruthy()
      // La liste derrière la fenêtre et la barre latérale se relisent : le dossier, s'il est créé, y paraît.
      expect(faux.signaux).toBeGreaterThan(0)
      expect(faux.applications).toEqual([])
    })

    it('drapeau baissé, sans modèle : la même coupure se dit de même', async () => {
      drapeau.leve = false
      faux.refusCreation = { message: 'TypeError: Failed to fetch', code: '' }
      await monterFormulaireRempli()
      await act(async () => { creer()!.click() })
      expect(faux.creations).toHaveLength(1)
      expect(screen.getByText(CREATION_SANS_REPONSE)).toBeTruthy()
      expect(creer()).toBeNull()
      expect(faux.signaux).toBeGreaterThan(0)
    })

    it('le modèle sans réponse : le dossier est créé, le modèle peut-être appliqué — jamais « son plan reste celui de l’application »', async () => {
      faux.refusApplication = 'TypeError: Load failed'
      await monterFormulaireRempli()
      await act(async () => { creer()!.click() })
      expect(faux.creations).toHaveLength(1)
      const textes = [...document.querySelectorAll('.error-text')].map((e) => e.textContent).join(' ')
      expect(textes).not.toMatch(/TypeError|Load failed|reste celui de l’application/)
      expect(screen.getByText(MODELE_SANS_REPONSE)).toBeTruthy()
      expect(creer()).toBeNull()
    })
  })

  it('le dossier créé, le modèle refusé : Échap ferme sans demander de perdre un dossier « en cours de saisie »', async () => {
    faux.refusApplication = 'Accès refusé à ce dossier.'
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    try {
      await monterFormulaireRempli()
      await act(async () => { creer()!.click() })
      expect(screen.getByRole('button', { name: 'Fermer' })).toBeTruthy()
      await act(async () => { fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }) })
      expect(confirmer).not.toHaveBeenCalled()
      expect(screen.queryByRole('dialog')).toBeNull()
    } finally {
      confirmer.mockRestore()
    }
  })

  // RELECTURE ADVERSE DU 12/12/2026 (créer un dossier et le régler) : la fenêtre disait « Fermez cette fenêtre », puis Échap
  // demandait de « perdre le dossier en cours de saisie » — un dossier peut-être créé, que la question laissait croire à recréer.
  it('la création sans réponse : Échap ferme sans demander de perdre un dossier « en cours de saisie »', async () => {
    faux.refusCreation = { message: 'TypeError: Load failed', code: '' }
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    try {
      await monterFormulaireRempli()
      await act(async () => { creer()!.click() })
      expect(screen.getByText(CREATION_SANS_REPONSE)).toBeTruthy()
      await act(async () => { fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }) })
      expect(confirmer).not.toHaveBeenCalled()
      expect(screen.queryByRole('dialog')).toBeNull()
    } finally {
      confirmer.mockRestore()
    }
  })

  it('un modèle vide ou illisible : le dossier se crée sans application, et la fenêtre l’a dit', async () => {
    faux.modele = { modele: null, motif: 'modèle de plan refusé : X' }
    await monterFormulaireRempli()
    expect(screen.getByText(/n'a pas pu être lu \(modèle de plan refusé : X\)/)).toBeTruthy()
    await act(async () => { creer()!.click() })
    expect(faux.creations).toHaveLength(1)
    expect(faux.applications).toEqual([])
  })

  it('drapeau baissé : ni lecture du modèle, ni phrase, ni application', async () => {
    drapeau.leve = false
    await monterFormulaireRempli()
    expect(screen.queryByText(/modèle de plan/)).toBeNull()
    await act(async () => { creer()!.click() })
    expect(faux.lectures).toBe(0)
    expect(faux.creations).toHaveLength(1)
    expect(faux.applications).toEqual([])
  })

  // LA PREMIÈRE ANNÉE TENUE, sur le chemin du modèle : l'insertion qui rend l'identifiant du dossier pose la même année que l'autre.
  describe('la première année tenue', () => {
    afterEach(() => { vi.useRealTimers() })
    const LIGNE_D_HIER = { nom: 'Cabinet Martin', siret: null, contact_nom: null, contact_email: null, code_naf: null, libelle_naf: null }

    it('baissé : l’insertion est celle d’hier, sans la colonne, le modèle appliqué comme avant', async () => {
      await monterFormulaireRempli()
      await act(async () => { creer()!.click() })
      expect(faux.creations).toEqual([LIGNE_D_HIER])
      expect(faux.applications).toEqual(['nouveau'])
    })

    it('levé : l’année en cours du jour de Paris, et le modèle s’applique toujours', async () => {
      premiereAnnee.prevue = true
      vi.useFakeTimers({ toFake: ['Date'] })
      // 23 h 30 UTC le 31 janvier : déjà février à Paris, l'année en cours proposée (PREMIERE-ANNEE-JANV-Q1 (B), levé le 25/12/2026 :
      // en janvier, l'année précédente — l'heure de la machine, encore en janvier, proposerait 2026).
      vi.setSystemTime(new Date('2027-01-31T23:30:00Z'))
      await monterFormulaireRempli()
      await act(async () => { creer()!.click() })
      expect(faux.creations).toEqual([{ ...LIGNE_D_HIER, premiere_annee_tenue: 2027 }])
      expect(faux.applications).toEqual(['nouveau'])
    })
  })
})
