import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState, type ReactNode } from 'react'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MemoryRouter, Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Layout from './Layout'
import PanneauDroit from './PanneauDroit'
import { signalerMajDossiers } from '../lib/listeDossiers'
import { usePanneauDroit } from '../lib/panneauDroit'
import { reponseDesModules } from '../test/modulesDuCabinet'
import { MOTS_DU_REFUS } from '../lib/modulesDuCabinet'
import { motsDuCabinet } from '../lib/espaceVentes'
import { ModulesFournis, type EtatDesModules } from '../context/ModulesOuverts'
import * as useAuthImporte from '../context/AuthContext'
import { usePublierLeModeDuDossier } from '../context/ModeDuDossierOuvert'

// La barre latérale d'ordinateur (Layout + BarreDossiers) : ce qu'elle promet, c'est de montrer les
// écrans du dossier ouvert et TOUS les dossiers du cabinet, à un clic chacun. Ce qui la ferait mentir
// sans que rien ne casse visiblement : un dossier qui manque sans le dire (lecture tronquée ou
// refusée présentée comme la liste entière), une recherche qui ne trouve pas « Hélène » en tapant
// « helene », un écran affiché que la barre ne désigne pas, et une liste qui ne se relit jamais — ou
// à chaque clic.
const faux = vi.hoisted(() => ({
  dossiers: [] as { id: string; nom: string }[],
  erreur: null as string | null,
  // Serveur qui CESSE de rendre des lignes au-delà de N tout en annonçant le vrai total : c'est ce qui
  // produit une lecture incomplète — un simple plafond de tranche, lui, est recollé par `lireTout`.
  muetApres: null as number | null,
  // Dossier que la base ne rend qu'à partir de la DEUXIÈME lecture : créé ou restauré ailleurs
  // pendant que la barre était déjà chargée.
  apparaitALaRelecture: null as { id: string; nom: string } | null,
  lectures: 0,
  // Les accès client que la base rend (`memberships_select`) : ceux du compte connecté, et ceux des clients de ses dossiers,
  // qu'un chef lit aussi — le filtre `user_id` de la lecture les écarte, et le faux client l'APPLIQUE (23Q2Q2Q1-Q1).
  acces: [] as { id: string; user_id: string; dossier_id: string }[],
  erreurAcces: null as string | null,
  // Ce qu'`admin_du_dossier` répond, dossier par dossier. Un dossier absent de la table fait lever le faux client : la liste
  // ne doit demander l'ouverture que d'un dossier où le compte a un accès client.
  ouvertures: {} as Record<string, boolean | { erreur: string }>,
  ouverturesDemandees: [] as string[],
  lecturesAcces: 0,
}))

vi.mock('../lib/supabase', async () => {
  const { filtrer, predicatEq } = await import('../test/filtresPostgrest')
  return {
    supabase: {
      from: (table: string) => {
        if (table === 'memberships') {
          faux.lecturesAcces++
          const predicats: ReturnType<typeof predicatEq>[] = []
          let debut = 0
          let fin = Number.MAX_SAFE_INTEGER
          const acces: Record<string, unknown> = {}
          Object.assign(acces, {
            select: () => acces,
            eq: (colonne: string, valeur: unknown) => { predicats.push(predicatEq(colonne, valeur)); return acces },
            order: () => acces,
            range: (d: number, f: number) => { debut = d; fin = f; return acces },
            then: (suite: (r: unknown) => unknown) => {
              if (faux.erreurAcces) {
                return Promise.resolve({ data: null, error: { message: faux.erreurAcces, code: '42501' }, count: null }).then(suite)
              }
              const lignes = filtrer(faux.acces, predicats)
              return Promise.resolve({ data: lignes.slice(debut, fin + 1), error: null, count: lignes.length }).then(suite)
            },
          })
          return acces
        }
        if (table !== 'dossiers') throw new Error(`Faux client : la table ${table} n’est pas attendue.`)
        faux.lectures++
        const chaine: Record<string, unknown> = {}
        let debut = 0
        let fin = Number.MAX_SAFE_INTEGER
        Object.assign(chaine, {
          select: () => chaine,
          eq: () => chaine,
          order: () => chaine,
          range: (d: number, f: number) => { debut = d; fin = f; return chaine },
          then: (suite: (r: unknown) => unknown) => {
            if (faux.erreur) {
              return Promise.resolve({ data: null, error: { message: faux.erreur, code: '42501' }, count: null }).then(suite)
            }
            const connus = faux.apparaitALaRelecture && faux.lectures >= 2
              ? [...faux.dossiers, faux.apparaitALaRelecture]
              : faux.dossiers
            const servies = faux.muetApres === null ? connus : connus.slice(0, faux.muetApres)
            return Promise.resolve({
              data: servies.slice(debut, fin + 1), error: null, count: connus.length,
            }).then(suite)
          },
        })
        return chaine
      },
      rpc: (nom: string, args: { p_dossier_id: string }) => {
        // Les modules du cabinet du dossier ouvert (OPT3-Q1, ModulesDuDossier.tsx, que la coque monte) : tous ouverts.
        const modules = reponseDesModules(nom)
        if (modules !== null) return Promise.resolve(modules)
        if (nom !== 'admin_du_dossier') throw new Error(`Faux client : la fonction ${nom} n’est pas attendue.`)
        faux.ouverturesDemandees.push(args.p_dossier_id)
        const reponse = faux.ouvertures[args.p_dossier_id]
        if (reponse === undefined) throw new Error(`Faux client : l’ouverture de ${args.p_dossier_id} n’est pas prévue.`)
        if (typeof reponse === 'object') return Promise.resolve({ data: null, error: { message: reponse.erreur } })
        return Promise.resolve({ data: reponse, error: null })
      },
    },
  }
})

// Monter un `AuthProvider` complet ferait dépendre ce test d'une session Supabase ; la charte et le
// thème, eux, touchent au navigateur (`matchMedia` n'existe pas sous jsdom).
// Le chef de cabinet par défaut ; un comptable dans le test qui vérifie à qui l'apparence est réservée, un client dans ceux
// de sa navigation.
// Les sociétés d'un client et la société affichée, que le sélecteur change comme `AuthContext` : un état qui fait re-rendre.
const compte = vi.hoisted(() => ({
  estChef: true, role: 'cabinet' as 'cabinet' | 'client', superAdminIllisible: false,
  mesSocietes: [] as { id: string; nom: string }[], dossierActifId: null as string | null,
  abonnes: new Set<() => void>(),
  // Les droits du client par société (AuthContext) : aucun d'emblée, comme hier dans ce fichier.
  droitsParDossier: {} as Record<string, Record<string, boolean>>,
}))
// Le drapeau des lectures resserrées (B6b, seconde partie), joué par un accesseur : baissé d'emblée, l'état de la production.
const drapeau = vi.hoisted(() => ({ leve: false }))
vi.mock('../lib/caseDossier', async (importOriginal) => {
  const reel = await importOriginal<typeof import('../lib/caseDossier')>()
  return { ...reel, get LECTURES_DU_CLIENT_RESSERREES() { return drapeau.leve } }
})
vi.mock('../context/AuthContext', async () => {
  const { useSyncExternalStore } = await import('react')
  const abonner = (f: () => void) => { compte.abonnes.add(f); return () => { compte.abonnes.delete(f) } }
  return {
    useAuth: () => {
      const dossierActifId = useSyncExternalStore(abonner, () => compte.dossierActifId)
      return {
        session: { user: { id: 'u-equipe', email: 'chef@cabinet-de-test.fr' } },
        role: compte.role,
        isSuperAdmin: false,
        superAdminIllisible: compte.superAdminIllisible,
        estChef: compte.estChef,
        mesSocietes: compte.mesSocietes,
        dossierActifId,
        droitsParDossier: compte.droitsParDossier,
        setDossierActifId: (id: string) => { compte.dossierActifId = id; compte.abonnes.forEach((f) => f()) },
        signOut: async () => {},
      }
    },
  }
})
// La charte du cabinet : nulle par défaut, un logo dans le test qui vérifie sous quel nom
// l'application s'installe.
const charte = vi.hoisted(() => ({
  valeur: null as null | { nom: string; couleurPrimaire: null; policeGoogleFont: null; logoUrl: string | null },
}))
vi.mock('../lib/branding', () => ({ useCabinetBranding: () => charte.valeur }))
vi.mock('../lib/theme', () => ({ useTheme: () => ({ theme: 'light', toggleTheme: () => {} }) }))

// Un écran qui ouvre et ferme un contenu du volet de droite, comme l'assistant d'un dossier.
function EcranAvecVolet() {
  const { ouvert, ouvrir, fermer } = usePanneauDroit('essai')
  return (
    <>
      <button type="button" onClick={() => (ouvert ? fermer() : ouvrir())}>{ouvert ? 'Fermer le volet' : 'Ouvrir le volet'}</button>
      <PanneauDroit nom="essai"><p>Contenu du volet</p></PanneauDroit>
    </>
  )
}

// Un écran du client qui garde un état et lance un geste lent : ce que la société quittée laisserait derrière elle.
const gestes = vi.hoisted(() => ({ partis: [] as string[], finir: null as null | (() => void) }))
function EcranDUneSociete() {
  const { useAuth } = useAuthImporte
  const { dossierActifId } = useAuth()
  const [saisie, setSaisie] = useState('')
  const [issue, setIssue] = useState<string | null>(null)
  return (
    <>
      <label>Saisie de la société<input value={saisie} onChange={(e) => setSaisie(e.target.value)} /></label>
      <button type="button" onClick={() => {
        const dossier = dossierActifId ?? ''
        void new Promise<void>((fin) => { gestes.finir = fin }).then(() => { gestes.partis.push(dossier); setIssue(`écrit sur ${dossier}`) })
      }}>Geste lent</button>
      {issue && <p>{issue}</p>}
    </>
  )
}

// L'écran d'un dossier publie le mode comptable de son dossier, comme DossierDetail (LIB-Q4 (A)) ; aucun d'emblée.
const modesPublies = vi.hoisted(() => ({ parDossier: {} as Record<string, 'tresorerie' | 'engagement'> }))
function EcranDuDossier() {
  const { id } = useParams()
  usePublierLeModeDuDossier(id ?? null, (id !== undefined ? modesPublies.parDossier[id] : undefined) ?? null)
  return <p>Écran du dossier</p>
}

// Le bouton retour du navigateur, joué depuis un écran : un POP, comme le geste de l'opérateur.
function EcranAvecPrecedent({ texte }: { texte: string }) {
  const navigate = useNavigate()
  return (
    <>
      <p>{texte}</p>
      <button type="button" onClick={() => navigate(-1)}>Précédent du navigateur</button>
    </>
  )
}

// `modules` : l'état des modules du cabinet que la coque lit ; sans lui, celui des tests d'écran (src/test/ecrans.ts, tout ouvert).
async function afficher(chemin: string, modules?: EtatDesModules) {
  const coque = (enfant: ReactNode) => (modules ? <ModulesFournis etat={modules}>{enfant}</ModulesFournis> : enfant)
  await act(async () => {
    render(coque(
      <MemoryRouter initialEntries={[chemin]}>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/dossiers" element={<p>Écran du tableau de bord</p>} />
            <Route path="/dossiers/:id/:tab" element={<EcranDuDossier />} />
            {/* L'onglet par défaut d'un dossier, posé par une redirection comme dans DossierDetail. */}
            <Route path="/dossiers/:id" element={<Navigate to="checklist" replace />} />
            {/* Sans elle, choisir « Apparence » démonterait toute la coque — et un menu qui ne se
                refermerait pas disparaîtrait quand même, pour une raison qui n'est pas la bonne. */}
            <Route path="/apparence" element={<p>Écran de l'apparence</p>} />
            <Route path="/essai-volet" element={<EcranAvecVolet />} />
            {/* L'accueil du client et l'un de ses autres écrans : sa navigation se lit sur les deux. */}
            <Route path="/accueil" element={<p>Écran de l’accueil</p>} />
            <Route path="/mes-pieces" element={<EcranAvecPrecedent texte="Écran des pièces du client" />} />
            <Route path="/mon-echeancier" element={<p>Écran de l’échéancier du client</p>} />
            <Route path="/ma-banque" element={<p>Écran de la banque du client</p>} />
            <Route path="/mes-informations" element={<EcranDUneSociete />} />
            {/* L'arrivée sur la racine, redirigée comme dans App.tsx : une redirection n'empile rien. */}
            <Route path="/" element={<Navigate to={compte.role === 'client' ? '/accueil' : '/dossiers'} replace />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    ))
  })
}

beforeEach(() => {
  localStorage.clear()
  compte.role = 'cabinet'
  compte.superAdminIllisible = false
  compte.mesSocietes = []
  compte.dossierActifId = null
  gestes.partis = []
  gestes.finir = null
  modesPublies.parDossier = {}
  charte.valeur = null
  faux.dossiers = [
    { id: 'd1', nom: 'Cabinet Hélène' },
    { id: 'd2', nom: 'Bravo Santé' },
    { id: 'd3', nom: 'Clinique Ébène' },
  ]
  faux.erreur = null
  faux.muetApres = null
  faux.apparaitALaRelecture = null
  faux.lectures = 0
  faux.acces = []
  faux.erreurAcces = null
  faux.ouvertures = {}
  faux.ouverturesDemandees = []
  faux.lecturesAcces = 0
})

// COUP-Q4 (A), 14/12/2026 : le rôle de super-administrateur illisible se dit d'une ligne, au cabinet seulement.
describe('La coque — le rôle de super-administrateur illisible', () => {
  it('se dit d’une ligne quand la lecture a échoué, et se tait sinon', async () => {
    compte.superAdminIllisible = true
    await afficher('/dossiers')
    expect(screen.getByText(/Le rôle de super-administrateur de ce compte n’a pas pu être lu : rechargez la page/)).toBeTruthy()
    cleanup()
    compte.superAdminIllisible = false
    await afficher('/dossiers')
    expect(screen.queryByText(/Le rôle de super-administrateur de ce compte/)).toBeNull()
  })
})

describe('Barre latérale — le dossier ouvert et ses écrans', () => {
  it('nomme le dossier ouvert et désigne l’écran affiché', async () => {
    await afficher('/dossiers/d1/pieces')
    const ouvert = screen.getByRole('region', { name: 'Dossier ouvert' })
    expect(within(ouvert).getByText('Cabinet Hélène')).toBeTruthy()
    expect(within(ouvert).getByRole('link', { name: 'Justificatifs' }).getAttribute('aria-current')).toBe('page')
    // Le dossier ouvert n'est pas répété parmi les autres.
    expect(within(screen.getByRole('region', { name: 'Dossiers' })).queryByText('Cabinet Hélène')).toBeNull()
  })

  it('un groupe replié se déplie, et ses écrans mènent au bon onglet du bon dossier', async () => {
    await afficher('/dossiers/d1/pieces')
    const ouvert = screen.getByRole('region', { name: 'Dossier ouvert' })
    expect(within(ouvert).queryByRole('link', { name: 'Écritures' })).toBeNull()

    fireEvent.click(within(ouvert).getByRole('button', { name: 'Comptabilité' }))
    const ecritures = within(ouvert).getByRole('link', { name: 'Écritures' })
    expect(ecritures.getAttribute('href')).toBe('/dossiers/d1/ecritures')

    fireEvent.click(ecritures)
    expect(within(ouvert).getByRole('link', { name: 'Écritures' }).getAttribute('aria-current')).toBe('page')
  })

  it('le groupe de l’écran affiché s’ouvre de lui-même quand l’opérateur n’a rien choisi', async () => {
    await afficher('/dossiers/d1/cloture')
    const ouvert = screen.getByRole('region', { name: 'Dossier ouvert' })
    expect(within(ouvert).getByRole('link', { name: 'Clôture' }).getAttribute('aria-current')).toBe('page')
  })
})

describe('Barre latérale — la liste des dossiers', () => {
  it('trouve un dossier sans qu’on tape ses accents', async () => {
    await afficher('/dossiers/d1/pieces')
    fireEvent.change(screen.getByLabelText('Rechercher un dossier'), { target: { value: 'ebene' } })
    const liste = screen.getByRole('region', { name: 'Dossiers' })
    expect(within(liste).getByRole('link', { name: 'Clinique Ébène' })).toBeTruthy()
    expect(within(liste).queryByRole('link', { name: 'Bravo Santé' })).toBeNull()
  })

  it('une liste tronquée le dit, au lieu de passer pour la liste entière', async () => {
    faux.muetApres = 1
    await afficher('/dossiers')
    expect(screen.getByText(/Liste des dossiers incomplète/)).toBeTruthy()
  })

  it('une lecture refusée ne se fait pas passer pour un cabinet sans dossier', async () => {
    faux.erreur = 'permission denied for table dossiers'
    await afficher('/dossiers')
    expect(screen.getByText(/Liste des dossiers incomplète.*code 42501/)).toBeTruthy()
    expect(screen.queryByText(/Aucun dossier pour l’instant/)).toBeNull()
  })

  // Garde symétrique : sans lui, « la panne ne dit pas "aucun dossier" » serait satisfait par une barre
  // qui ne le dit jamais.
  it('un cabinet réellement sans dossier le dit', async () => {
    faux.dossiers = []
    await afficher('/dossiers')
    expect(screen.getByText(/Aucun dossier pour l’instant/)).toBeTruthy()
  })

  it('se relit au retour sur le tableau de bord, pas à chaque changement d’écran', async () => {
    await afficher('/dossiers/d1/pieces')
    const avant = faux.lectures
    const ouvert = screen.getByRole('region', { name: 'Dossier ouvert' })

    await act(async () => { fireEvent.click(within(ouvert).getByRole('link', { name: 'Banque' })) })
    expect(faux.lectures).toBe(avant)

    await act(async () => { fireEvent.click(screen.getByRole('link', { name: /Tableau de bord/ })) })
    expect(faux.lectures).toBe(avant + 1)
  })

  it('un dossier ouvert que la liste ne connaît pas la fait relire, une fois', async () => {
    faux.apparaitALaRelecture = { id: 'd9', nom: 'Écho Kiné' }
    await afficher('/dossiers/d9/pieces')
    expect(within(screen.getByRole('region', { name: 'Dossier ouvert' })).getByText('Écho Kiné')).toBeTruthy()
    expect(faux.lectures).toBe(2)
  })

  // Un dossier qu'une liste incomplète ne contient pas ne doit pas faire relire EN BOUCLE : une
  // relecture par identifiant inconnu, pas une de plus.
  it('un dossier introuvable ne fait pas relire en boucle', async () => {
    await afficher('/dossiers/inconnu/pieces')
    expect(faux.lectures).toBe(2)
  })

  it('un dossier créé depuis le tableau de bord apparaît sur signal, sans recharger la page', async () => {
    await afficher('/dossiers')
    faux.dossiers = [...faux.dossiers, { id: 'd4', nom: 'Delta Soins' }]
    await act(async () => { signalerMajDossiers() })
    expect(screen.getByRole('link', { name: 'Delta Soins' })).toBeTruthy()
  })

  it('« Nouveau dossier » ouvre le formulaire du tableau de bord, par l’URL', async () => {
    await afficher('/dossiers/d1/pieces')
    expect(screen.getByRole('link', { name: 'Nouveau dossier' }).getAttribute('href')).toBe('/dossiers?nouveau=1')
  })

  // La base ne laisse créer un dossier qu'au chef du cabinet : le lien de la barre ne s'offre qu'à lui, et `estChef` reste faux tant
  // que le rôle n'est pas lu (relecture du 12/12/2026).
  it('n’offre « Nouveau dossier » ni à un membre de l’équipe qui n’est pas chef, ni dans le menu du compte ou du téléphone', async () => {
    compte.estChef = false
    try {
      await afficher('/dossiers')
      expect(screen.queryByRole('link', { name: 'Nouveau dossier' })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Compte de chef@cabinet-de-test.fr' }))
      expect(screen.queryByRole('link', { name: 'Nouveau dossier' })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: "Plus d'options" }))
      expect(screen.queryByRole('link', { name: 'Nouveau dossier' })).toBeNull()
      expect(screen.queryByText('Nouveau dossier')).toBeNull()
    } finally { compte.estChef = true }
  })
})

// LA LISTE NE MONTRE QUE LES DOSSIERS QUE LE CABINET OUVRE AU COMPTE (23Q2Q2Q1-Q1, voir lib/dossiersOuverts.ts). La base rend
// aussi à un membre de l'équipe les dossiers dont il est client ; la barre ne les montre que si `admin_du_dossier` les lui
// ouvre, demandée pour eux seuls. Ce qui n'a pas pu être vérifié manque, et la barre le dit — jamais « aucun dossier ».
describe('Barre latérale — les dossiers que le cabinet ouvre au compte', () => {
  const liste = () => screen.getByRole('region', { name: 'Dossiers' })
  // Les noms seuls : le lien porte aussi les initiales de sa pastille.
  const nomsAffiches = () => [...liste().querySelectorAll('.barre-nom')].map((nom) => nom.textContent)

  it('ne montre pas un dossier que le compte ne lit que par son accès client', async () => {
    faux.acces = [{ id: 'm1', user_id: 'u-equipe', dossier_id: 'd2' }]
    faux.ouvertures = { d2: false }
    await afficher('/dossiers')
    expect(nomsAffiches()).toEqual(['Cabinet Hélène', 'Clinique Ébène'])
    expect(faux.ouverturesDemandees).toEqual(['d2'])
    expect(screen.queryByText(/Liste des dossiers incomplète/)).toBeNull()
  })

  it('garde un dossier dont il est client quand le cabinet le lui ouvre aussi', async () => {
    faux.acces = [{ id: 'm1', user_id: 'u-equipe', dossier_id: 'd2' }]
    faux.ouvertures = { d2: true }
    await afficher('/dossiers')
    expect(nomsAffiches()).toEqual(['Cabinet Hélène', 'Bravo Santé', 'Clinique Ébène'])
  })

  // Un chef lit aussi les accès des clients de ses dossiers : ils ne sont pas les siens, et ne retirent rien.
  it('l’accès client d’un autre compte ne retire rien, et ne fait rien demander', async () => {
    faux.acces = [{ id: 'm1', user_id: 'u-client', dossier_id: 'd2' }]
    await afficher('/dossiers')
    expect(nomsAffiches()).toEqual(['Cabinet Hélène', 'Bravo Santé', 'Clinique Ébène'])
    expect(faux.ouverturesDemandees).toEqual([])
  })

  it('des accès illisibles : aucun dossier, et la barre le dit, jamais « aucun dossier »', async () => {
    faux.erreurAcces = 'permission denied for table memberships'
    await afficher('/dossiers')
    expect(nomsAffiches()).toEqual([])
    expect(screen.getByText(/Liste des dossiers incomplète \(les accès client de ce compte .*code 42501/)).toBeTruthy()
    expect(screen.queryByText(/Aucun dossier pour l’instant/)).toBeNull()
  })

  it('une ouverture illisible : ce dossier manque, et la barre le dit', async () => {
    faux.acces = [{ id: 'm1', user_id: 'u-equipe', dossier_id: 'd2' }]
    faux.ouvertures = { d2: { erreur: 'canceling statement due to statement timeout' } }
    await afficher('/dossiers')
    expect(nomsAffiches()).toEqual(['Cabinet Hélène', 'Clinique Ébène'])
    expect(screen.getByText(/Liste des dossiers incomplète \(l’ouverture d’un dossier .*statement timeout/)).toBeTruthy()
  })

  // Le dossier fermé ouvert par son adresse : la barre ne le connaît pas, se relit UNE fois, et ne l'ajoute pas.
  it('ouvert par son adresse, un dossier fermé ne paraît pas dans la liste et ne la fait relire qu’une fois', async () => {
    faux.acces = [{ id: 'm1', user_id: 'u-equipe', dossier_id: 'd2' }]
    faux.ouvertures = { d2: false }
    await afficher('/dossiers/d2/pieces')
    expect(faux.lectures).toBe(2)
    expect(within(screen.getByRole('region', { name: 'Dossier ouvert' })).queryByText('Bravo Santé')).toBeNull()
    expect(nomsAffiches()).toEqual(['Cabinet Hélène', 'Clinique Ébène'])
  })

  it('un compte client ne lit ni les dossiers ni ses accès', async () => {
    compte.role = 'client'
    faux.acces = [{ id: 'm1', user_id: 'u-equipe', dossier_id: 'd2' }]
    await afficher('/accueil')
    expect(faux.lectures).toBe(0)
    expect(faux.lecturesAcces).toBe(0)
    expect(faux.ouverturesDemandees).toEqual([])
  })
})

describe('Barre latérale — réduite à ses icônes', () => {
  it('réduite, elle garde les dossiers en pastilles, et s’en souvient au prochain affichage', async () => {
    await afficher('/dossiers/d1/pieces')
    fireEvent.click(screen.getByRole('button', { name: 'Réduire la barre latérale' }))

    expect(document.querySelector('.app-shell')?.classList.contains('barre-reduite')).toBe(true)
    // L'arborescence ne tient pas dans la barre réduite : c'est la barre d'onglets du dossier qui
    // reprend ce rôle (voir index.css).
    expect(screen.queryByRole('region', { name: 'Dossier ouvert' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Cabinet Hélène' }).getAttribute('aria-current')).toBe('page')

    cleanup()
    await afficher('/dossiers/d1/pieces')
    expect(screen.getByRole('button', { name: 'Déployer la barre latérale' })).toBeTruthy()
  })

  it('la loupe de la barre réduite la déploie et met la recherche sous le curseur', async () => {
    localStorage.setItem('jd-precompta-barre-reduite', '1')
    await afficher('/dossiers')
    fireEvent.click(screen.getByRole('button', { name: 'Rechercher un dossier' }))
    expect(document.activeElement).toBe(screen.getByLabelText('Rechercher un dossier'))
  })
})

// LA NAVIGATION DU CLIENT PARAÎT TOUJOURS DANS LA BARRE LATÉRALE, L'ACCUEIL COMPRIS (09/10/2026). La coque la retirait du DOM à
// l'accueil — ses grosses tuiles y font office de navigation, et sur téléphone la barre du bas les aurait doublées — : sur
// ordinateur, la colonne de gauche s'y affichait alors SANS entrée, et le cabinet s'en est étonné (« pourquoi il n'y a pas
// d'onglet sur le panneau de gauche ? »). C'est la LARGEUR qui décide, pas le rendu : la même `<nav>` reste dans le DOM
// (une seule dans `.sidebar`), et index.css la cache sous la requête qui fait de la barre latérale une barre du haut.
// jsdom n'évalue aucune requête de largeur : le test lit donc la feuille, et c'est le banc de captures
// (`pc-client-accueil`, `mobile-client-accueil`) qui montre ce que le navigateur en fait.
describe('Barre latérale — la navigation du client', () => {
  beforeEach(() => { compte.role = 'client' })

  const CSS = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../index.css'), 'utf8')
  // Les mêmes six entrées que sur ses autres écrans (« Mon échéancier », ouvert à tout accès, depuis l'étape C1 ; « Mes
  // demandes », à tout accès aussi, depuis que `DOCUMENTS_ET_DEMANDES_PREVUS` est levé, B2 en production le 03/12/2026 — son
  // état baissé, sans l'entrée, éprouvé par `mesDemandesOuvertes`, documentsEtDemandesVue.test.ts) : cette correction n'ouvre
  // rien de plus au client.
  // SIM-Q1 (A) : ce client n'a pas « Banque » — « Ma simulation » n'est pas à son menu (sa route garde son explication).
  const ENTREES = [
    ['Accueil', '/accueil'], ['Mes pièces', '/mes-pieces'], ['Mes demandes', '/mes-demandes'], ['Mon échéancier', '/mon-echeancier'],
    ['Mes informations', '/mes-informations'],
  ]
  const barre = () => document.querySelector('.sidebar') as HTMLElement
  const entreesDe = () => within(within(barre()).getByRole('navigation')).getAllByRole('link')
    .map((lien) => [lien.getAttribute('title'), lien.getAttribute('href')])

  // Les corps des blocs `@media (max-width: 720px)` — la requête où `.sidebar nav` devient la barre du bas —, et la
  // feuille privée d'eux. Les commentaires partent d'abord : une accolade y trouverait de quoi décaler le décompte.
  function blocsTelephone(feuille: string): { corps: string[]; reste: string } {
    const css = feuille.replace(/\/\*[\s\S]*?\*\//g, '')
    const ouverture = '@media (max-width: 720px) {'
    const corps: string[] = []
    let reste = ''
    let curseur = 0
    for (let debut = css.indexOf(ouverture); debut !== -1; debut = css.indexOf(ouverture, curseur)) {
      reste += css.slice(curseur, debut)
      let profondeur = 1
      let i = debut + ouverture.length
      while (profondeur > 0) {
        if (i >= css.length) throw new Error('bloc @media non refermé')
        if (css[i] === '{') profondeur++
        else if (css[i] === '}') profondeur--
        i++
      }
      corps.push(css.slice(debut + ouverture.length, i - 1))
      curseur = i
    }
    return { corps, reste: reste + css.slice(curseur) }
  }

  it('garde à l’accueil ses cinq entrées dans la barre latérale, comme sur ses autres écrans', async () => {
    await afficher('/accueil')
    expect(entreesDe()).toEqual(ENTREES)
    cleanup()
    await afficher('/mes-pieces')
    expect(entreesDe()).toEqual(ENTREES)
  })

  // B6b, seconde partie (conception 61, § 6.6) : « Mes demandes », « Mon échéancier » et « Mes informations » ne lisent que ce
  // que B6c ferme sans la case « Dossier ». Baissé, les six entrées d'hier, quelle que soit la case (ci-dessus, sans elle) ;
  // levé, elles s'effacent pour un accès sans la case, restent pour un accès qui l'a.
  describe('le drapeau des lectures resserrées levé', () => {
    afterEach(() => { drapeau.leve = false; compte.droitsParDossier = {}; compte.dossierActifId = null })

    it('sans la case « Dossier » : ni « Mes demandes », ni « Mon échéancier », ni « Mes informations »', async () => {
      drapeau.leve = true
      compte.dossierActifId = 'societe-1'
      compte.droitsParDossier = { 'societe-1': { dossier: false } }
      await afficher('/accueil')
      expect(entreesDe()).toEqual([['Accueil', '/accueil'], ['Mes pièces', '/mes-pieces']])
    })

    it('avec la case : les cinq entrées', async () => {
      drapeau.leve = true
      compte.dossierActifId = 'societe-1'
      compte.droitsParDossier = { 'societe-1': { dossier: true } }
      await afficher('/accueil')
      expect(entreesDe()).toEqual(ENTREES)
    })
  })

  // Les cinq entrées de gestion (B3a, B5, B8, LM6) sont dans la `<nav>` (la barre latérale d'ordinateur les montre) mais PAS dans la
  // barre du bas du téléphone, qui à quinze entrées sortait de l'écran à 390 px (banc `client` : 22 fautes ; `client-banque` : 63) : leurs
  // tuiles de l'accueil y mènent (ClientHome.entreesDeGestion.test.tsx). Comme « Ma trésorerie » avant elles.
  it('« Mes demandes » est cachée de la barre du bas du téléphone, et la règle n’y vaut que sous la requête du téléphone', async () => {
    await afficher('/accueil')
    const lien = within(barre()).getAllByRole('link').find((l) => l.getAttribute('title') === 'Mes demandes')!
    expect(lien.className).toContain('nav-hors-barre-du-bas')
    const { corps, reste } = blocsTelephone(CSS)
    expect(corps.some((c) => c.includes('.sidebar nav a.nav-hors-barre-du-bas { display: none; }'))).toBe(true)
    expect(reste).not.toContain('nav-hors-barre-du-bas { display: none; }')
  })

  // MOB-Q1 (A) : la barre du bas du téléphone ne porte que quatre entrées — l'accueil, les pièces, puis les deux premières ouvertes
  // parmi les ventes, la banque, la caisse et les comptes (lib/barreDuBasDuClient.ts) ; toute autre porte la classe qui la retire
  // de la barre du bas, et vit dans le menu « … ». La barre latérale d'ordinateur garde tout.
  describe('la barre du bas du téléphone : quatre entrées, le reste au menu « … » (MOB-Q1 (A))', () => {
    afterEach(() => { compte.droitsParDossier = {}; compte.dossierActifId = null })
    const dansLaBarreDuBas = () => within(within(barre()).getByRole('navigation')).getAllByRole('link')
      .filter((l) => !l.className.includes('nav-hors-barre-du-bas')).map((l) => l.getAttribute('title'))

    it('toutes les cases cochées : l’accueil, les pièces, les ventes et la banque ; les autres hors de la barre, dans le menu', async () => {
      compte.dossierActifId = 'societe-1'
      compte.droitsParDossier = { 'societe-1': {
        ventes: true, banque: true, caisse: true, comptes: true, documents: true, achats: true, frais: true, dossier: true,
      } }
      await afficher('/mes-pieces')
      expect(dansLaBarreDuBas()).toEqual(['Accueil', 'Mes pièces', 'Mes ventes', 'Ma banque'])
      const toutes = within(within(barre()).getByRole('navigation')).getAllByRole('link').map((l) => l.getAttribute('title'))
      expect(toutes.length).toBeGreaterThan(8)
      fireEvent.click(within(barre()).getByRole('button', { name: 'Plus d\'options' }))
      const menu = barre().querySelector('.sidebar-actions-mobile .options-menu') as HTMLElement
      const auMenu = within(menu).getAllByRole('link').map((l) => l.textContent)
      // Les entrées du client que la barre du bas ne porte pas, puis celles du compte.
      expect(auMenu).toEqual([...toutes.filter((t) => !['Accueil', 'Mes pièces', 'Mes ventes', 'Ma banque'].includes(t ?? '')), 'Sécurité du compte', 'Licences des composants'])
      expect(auMenu).toEqual(expect.arrayContaining(['Ma caisse', 'Mes comptes', 'Mon échéancier', 'Mes informations', 'Ma simulation']))
      // Toujours une seule `<nav>` dans la barre : le menu n'en est pas une.
      expect(barre().querySelectorAll('nav')).toHaveLength(1)
    })

    it('sans « Ventes » ni « Banque » : la caisse et les comptes prennent les deux places', async () => {
      compte.dossierActifId = 'societe-1'
      compte.droitsParDossier = { 'societe-1': { caisse: true, comptes: true, dossier: true } }
      await afficher('/mes-pieces')
      expect(dansLaBarreDuBas()).toEqual(['Accueil', 'Mes pièces', 'Ma caisse', 'Mes comptes'])
    })

    it('aucune case : l’accueil et les pièces seuls ; l’échéancier et les informations au menu, la simulation nulle part (SIM-Q1)', async () => {
      await afficher('/mes-pieces')
      expect(dansLaBarreDuBas()).toEqual(['Accueil', 'Mes pièces'])
      fireEvent.click(within(barre()).getByRole('button', { name: 'Plus d\'options' }))
      const menu = barre().querySelector('.sidebar-actions-mobile .options-menu') as HTMLElement
      expect(within(menu).getByRole('link', { name: /Mon échéancier/ })).toBeTruthy()
      expect(within(menu).queryByRole('link', { name: /Ma simulation/ })).toBeNull()
    })

    it('SIM-Q1 : avec « Banque » seule, « Ma simulation » revient au menu', async () => {
      compte.dossierActifId = 'societe-1'
      compte.droitsParDossier = { 'societe-1': { banque: true, dossier: true } }
      await afficher('/mes-pieces')
      fireEvent.click(within(barre()).getByRole('button', { name: 'Plus d\'options' }))
      const menu = barre().querySelector('.sidebar-actions-mobile .options-menu') as HTMLElement
      expect(within(menu).getByRole('link', { name: /Ma simulation/ })).toBeTruthy()
    })
  })

  // LES OPTIONS DU CABINET ILLISIBLES (relecture adverse du 12/12/2026) : le praticien, sur un réseau mobile qui se coupe à la
  // connexion, lisait « Les options du cabinet n’ont pas pu être lues : seul le socle s’affiche. » — les mots de l'éditeur, en
  // tête de chaque écran, sans lui dire quoi faire. L'état d'une lecture ratée est fourni à la coque.
  const ILLISIBLES: EtatDesModules = { etat: 'illisibles', ouverts: [], motif: 'TypeError: Failed to fetch' }
  it('des options illisibles se disent au client à ses mots, jamais « le socle »', async () => {
    await afficher('/accueil', ILLISIBLES)
    const ligne = screen.getByText(MOTS_DU_REFUS.optionsIllisiblesDuClient)
    expect(ligne.getAttribute('role')).toBe('status')
    expect(screen.queryByText(MOTS_DU_REFUS.optionsIllisibles)).toBeNull()
    expect(document.querySelector('.main')?.textContent).not.toMatch(/socle|options du cabinet/i)
    expect(motsDuCabinet(MOTS_DU_REFUS.optionsIllisiblesDuClient)).toEqual([])
  })

  it('le cabinet, lui, garde sa phrase', async () => {
    compte.role = 'cabinet'
    await afficher('/dossiers', ILLISIBLES)
    expect(screen.getByText(MOTS_DU_REFUS.optionsIllisibles)).toBeTruthy()
    expect(screen.queryByText(MOTS_DU_REFUS.optionsIllisiblesDuClient)).toBeNull()
  })

  it('désigne l’accueil comme l’écran affiché', async () => {
    await afficher('/accueil')
    const accueil = within(barre()).getAllByRole('link').find((lien) => lien.getAttribute('title') === 'Accueil')!
    expect(accueil.getAttribute('aria-current')).toBe('page')
  })

  it('n’a qu’une `<nav>` dans la barre, et c’est celle que le téléphone cache à l’accueil seulement', async () => {
    await afficher('/accueil')
    expect(barre().querySelectorAll('nav')).toHaveLength(1)
    expect(barre().querySelector('nav')!.className).toBe('app-nav-accueil-client')
    cleanup()
    await afficher('/mes-pieces')
    expect(barre().querySelectorAll('nav')).toHaveLength(1)
    expect(barre().querySelector('nav')!.className).toBe('')
  })

  it('ne change rien à la navigation du cabinet, ni à celle de son dossier', async () => {
    compte.role = 'cabinet'
    await afficher('/dossiers')
    expect(barre().querySelector('nav')!.className).toBe('')
    cleanup()
    await afficher('/dossiers/d1/pieces')
    expect(barre().querySelector('nav')!.className).toBe('app-nav-en-dossier')
    cleanup()
    // La classe est celle du CLIENT : à la même adresse, un compte du cabinet n'en reçoit pas.
    await afficher('/accueil')
    expect(barre().querySelector('nav')!.className).toBe('')
  })

  // La règle qui cache la barre à l'accueil : dans le bloc où elle devient la barre du bas, et NULLE PART AILLEURS — hors de
  // ce bloc, elle la cacherait aussi sur ordinateur, le défaut d'origine.
  it('index.css ne cache cette navigation que sous la requête du téléphone', () => {
    const { corps, reste } = blocsTelephone(CSS)
    const regle = '.sidebar nav.app-nav-accueil-client { display: none; }'
    const bloc = corps.find((c) => c.includes(regle))
    expect(bloc, 'règle absente du bloc téléphone').toBeDefined()
    // Ce bloc est bien celui où la navigation se fixe en bas de l'écran, et celui qui cache déjà la barre d'un dossier.
    expect(bloc).toMatch(/\.sidebar nav \{\s*position: fixed;/)
    expect(bloc).toContain('.sidebar nav.app-nav-en-dossier { display: none; }')
    expect(reste, 'la règle vaut aussi sur ordinateur').not.toContain('app-nav-accueil-client')
  })

  it('l’extraction des blocs du téléphone voit une règle posée dehors, et celle qui est dedans', () => {
    // Une accolade dans un commentaire — ici une fermante, dans le bloc — ne ferme rien.
    const dedans = '.a { color: red; }\n@media (max-width: 720px) {\n  /* une } trompeuse */\n  .b { color: blue; }\n  @container x (max-width: 5px) { .c { color: green; } }\n}\n/* une { trompeuse */\n.d { color: pink; }'
    const { corps, reste } = blocsTelephone(dedans)
    expect(corps).toHaveLength(1)
    expect(corps[0]).toContain('.b { color: blue; }')
    expect(corps[0]).toContain('.c { color: green; }')
    expect(reste).toContain('.a { color: red; }')
    expect(reste).toContain('.d { color: pink; }')
    expect(reste).not.toContain('.b')
    expect(() => blocsTelephone('@media (max-width: 720px) { .a { color: red; }')).toThrow('non refermé')
  })
})

// L'APPARENCE ET L'INSTALLATION VIVENT DANS LE MENU DU COMPTE, à côté du thème et de la déconnexion —
// là où le cabinet les a voulues, plutôt qu'en lien permanent dans la navigation et en bouton au-dessus
// du compte. Les deux menus (le bas de la barre sur ordinateur, « … » sur téléphone) portent les MÊMES
// entrées : écrites une fois, elles ne peuvent pas diverger.
// UN CLIENT DE DEUX SOCIÉTÉS (relecture adverse du 01/12/2026) : changer de société remonte l'écran (`<Outlet key>`), et rien
// de la société quittée ne passe sur l'autre — ni une saisie à l'écran, ni l'issue d'un geste parti avant le changement, qui
// s'écrit là où il a été demandé.
describe('Le client de deux sociétés change de société', () => {
  beforeEach(() => {
    compte.role = 'client'
    compte.mesSocietes = [{ id: 'd1', nom: 'Société Alpha' }, { id: 'd2', nom: 'Société Bravo' }]
    compte.dossierActifId = 'd1'
  })

  it('une saisie de la société quittée ne reste pas à l’écran de l’autre', async () => {
    await afficher('/mes-informations')
    fireEvent.change(screen.getByLabelText('Saisie de la société'), { target: { value: 'IBAN de la société Alpha' } })
    await act(async () => { fireEvent.change(screen.getByLabelText('Activité'), { target: { value: 'd2' } }) })
    expect((screen.getByLabelText('Saisie de la société') as HTMLInputElement).value).toBe('')
  })

  it('un geste parti avant le changement s’écrit sur sa société, et son issue ne s’affiche pas sur l’autre', async () => {
    await afficher('/mes-informations')
    fireEvent.click(screen.getByRole('button', { name: 'Geste lent' }))
    await act(async () => { fireEvent.change(screen.getByLabelText('Activité'), { target: { value: 'd2' } }) })
    await act(async () => { gestes.finir?.() })
    expect(gestes.partis).toEqual(['d1'])
    expect(screen.queryByText(/écrit sur/)).toBeNull()
  })
})

describe('Barre latérale — le menu du compte', () => {
  afterEach(() => { compte.estChef = true })

  const ouvrirLeCompte = () => fireEvent.click(screen.getByRole('button', { name: 'Compte de chef@cabinet-de-test.fr' }))
  const ouvrirLeMenuMobile = () => fireEvent.click(screen.getByRole('button', { name: "Plus d'options" }))

  it('porte l’apparence du cabinet, qui a quitté la navigation', async () => {
    await afficher('/dossiers')
    expect(within(screen.getByRole('navigation')).queryByRole('link', { name: /Apparence/ })).toBeNull()

    ouvrirLeCompte()
    const lien = screen.getByRole('link', { name: 'Apparence' })
    expect(lien.getAttribute('href')).toBe('/apparence')
    screen.getByRole('button', { name: 'Mode sombre' })
    screen.getByRole('button', { name: 'Déconnexion' })
  })

  it('et le menu « … » du téléphone porte les mêmes entrées', async () => {
    await afficher('/dossiers')
    ouvrirLeMenuMobile()
    screen.getByRole('link', { name: 'Apparence' })
    screen.getByRole('button', { name: 'Déconnexion' })
  })

  it('dit en tête du menu « … » quel compte est connecté, son adresse et son rôle', async () => {
    await afficher('/dossiers')
    ouvrirLeMenuMobile()
    const menu = document.querySelector('.sidebar-actions-mobile .options-menu') as HTMLElement
    const identite = menu.querySelector('.options-menu-identite') as HTMLElement
    expect(menu.firstElementChild).toBe(identite)
    expect(identite.querySelector('.courriel')?.textContent).toBe('chef@cabinet-de-test.fr')
    expect(identite.textContent).toContain('Chef de cabinet')
  })

  it('porte « Licences des composants » (HEIC-Q4), au chef comme au membre de l’équipe, dans le menu du compte et dans le menu « … »', async () => {
    for (const chef of [true, false]) {
      compte.estChef = chef
      await afficher('/dossiers')
      ouvrirLeCompte()
      expect(screen.getByRole('link', { name: 'Licences des composants' }).getAttribute('href')).toBe('/licences-des-composants')
      fireEvent.click(screen.getByRole('button', { name: 'Compte de chef@cabinet-de-test.fr' }))
      ouvrirLeMenuMobile()
      screen.getByRole('link', { name: 'Licences des composants' })
      cleanup()
    }
  })

  it('réserve l’apparence au chef de cabinet, comme sa page', async () => {
    compte.estChef = false
    await afficher('/dossiers')
    ouvrirLeCompte()
    expect(screen.queryByRole('link', { name: 'Apparence' })).toBeNull()
    screen.getByRole('button', { name: 'Déconnexion' })
  })

  it('se referme quand on choisit l’apparence', async () => {
    await afficher('/dossiers')
    ouvrirLeCompte()
    fireEvent.click(screen.getByRole('link', { name: 'Apparence' }))
    screen.getByText("Écran de l'apparence")
    expect(screen.queryByRole('button', { name: 'Déconnexion' })).toBeNull()
  })
})

describe('Barre latérale — installer l’application', () => {
  const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'
  afterEach(() => { delete (navigator as { userAgent?: string }).userAgent })

  // L'entrée vit dans le menu du compte : on l'ouvre d'abord, comme l'utilisateur.
  function consigne(): string {
    fireEvent.click(screen.getByRole('button', { name: 'Compte de chef@cabinet-de-test.fr' }))
    fireEvent.click(screen.getByRole('button', { name: /Installer l'application/ }))
    return screen.getByRole('note').textContent ?? ''
  }

  it('n’est plus un bouton permanent de la barre, menu fermé', async () => {
    Object.defineProperty(navigator, 'userAgent', { value: CHROME, configurable: true })
    await afficher('/dossiers')
    expect(screen.queryByRole('button', { name: /Installer l'application/ })).toBeNull()
  })

  it('propose l’installation sous le nom de JD Precompta quand le cabinet n’a pas de logo', async () => {
    Object.defineProperty(navigator, 'userAgent', { value: CHROME, configurable: true })
    await afficher('/dossiers')
    expect(consigne()).toContain('« JD Precompta »')
  })

  it('sous le nom du cabinet quand il a son logo, celui du manifeste qu’il reçoit', async () => {
    Object.defineProperty(navigator, 'userAgent', { value: CHROME, configurable: true })
    charte.valeur = { nom: 'Cabinet Exemple', couleurPrimaire: null, policeGoogleFont: null, logoUrl: 'https://stockage.exemple.test/logo.png' }
    await afficher('/dossiers')
    expect(consigne()).toContain('« Cabinet Exemple »')
  })
})

// NEUF3-Q4 (A), 02/12/2026 : la coque nomme le cabinet connecté dès que sa charte est lue, même sans logo, à côté de la
// marque par défaut ; rien d'affirmé avant ni sur un échec (la charte reste nulle) ; le client garde la règle d'hier.
describe('Barre latérale — le nom du cabinet', () => {
  const nomDeLaBarre = () => (document.querySelector('.sidebar .logo .logo-nom') as HTMLElement).textContent
  const SANS_LOGO = { nom: 'Cabinet Neuf et Associés', couleurPrimaire: null, policeGoogleFont: null, logoUrl: null }

  it('charte pas encore lue, ou illisible : la marque de l’application, rien d’affirmé', async () => {
    await afficher('/dossiers')
    expect(nomDeLaBarre()).toBe('JD Precompta')
  })

  it('côté cabinet, sans charte posée : le nom lu, à côté de la marque par défaut, le titre le portant entier', async () => {
    charte.valeur = SANS_LOGO
    await afficher('/dossiers')
    expect(nomDeLaBarre()).toBe('Cabinet Neuf et Associés')
    expect(document.querySelector('.sidebar .logo .brand-mark')?.textContent).toBe('JD')
    expect(document.querySelector('.sidebar .logo .logo-nom')?.getAttribute('title')).toBe('Cabinet Neuf et Associés')
    expect(document.querySelectorAll('.sidebar nav')).toHaveLength(1)
  })

  it('côté client, sans logo : la marque de l’application, comme hier', async () => {
    compte.role = 'client'
    charte.valeur = SANS_LOGO
    await afficher('/accueil')
    expect(nomDeLaBarre()).toBe('JD Precompta')
  })

  it('côté client, avec logo : le nom, comme hier', async () => {
    compte.role = 'client'
    charte.valeur = { ...SANS_LOGO, logoUrl: 'https://stockage.exemple.test/logo.png' }
    await afficher('/accueil')
    expect(nomDeLaBarre()).toBe('Cabinet Neuf et Associés')
  })

  it('sur téléphone, le logo peut rétrécir : un nom long se coupe, jamais ne pousse le menu « … »', () => {
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../index.css'), 'utf8')
    expect(css).toMatch(/\.sidebar \.logo \{[^}]*white-space: nowrap;[^}]*min-width: 0;[^}]*\}/)
    expect(css).toMatch(/\.logo-nom \{[^}]*text-overflow: ellipsis;[^}]*\}/)
  })
})

// LA LARGEUR DES VOLETS, choisie en glissant leur bord (lib/largeurVolets.ts, PoigneeRedimensionnement). Ce que la
// coque promet : la largeur choisie s'applique et se retrouve au prochain affichage, une valeur qu'elle ne reconnaît
// pas laisse la largeur d'origine, la fenêtre d'aujourd'hui borne ce qu'on a choisi sans l'oublier — et le bord du
// volet de droite n'existe que tant que le volet a un contenu.
describe('Coque — la largeur des volets', () => {
  const fenetreDOrigine = window.innerWidth
  function fenetre(largeur: number) {
    Object.defineProperty(window, 'innerWidth', { value: largeur, configurable: true })
  }
  afterEach(() => fenetre(fenetreDOrigine))
  const variable = (nom: string) => (document.querySelector('.app-shell') as HTMLElement).style.getPropertyValue(nom)
  const poignee = (nom: string) => screen.queryByRole('separator', { name: nom })

  it('sans choix, les deux volets gardent leur largeur d’origine', async () => {
    fenetre(1440)
    await afficher('/dossiers')
    expect(variable('--largeur-barre')).toBe('264px')
    expect(variable('--largeur-panneau')).toBe('403px')
  })

  it('la largeur glissée de la barre s’applique, se retient, et se retrouve au prochain affichage', async () => {
    fenetre(1440)
    await afficher('/dossiers')
    const bord = poignee('Largeur de la barre latérale')!
    fireEvent.pointerDown(bord, { clientX: 264, pointerId: 1, button: 0 })
    fireEvent.pointerMove(bord, { clientX: 330, pointerId: 1 })
    expect(variable('--largeur-barre')).toBe('330px')
    expect(document.querySelector('.app-shell')?.classList.contains('redimensionnement')).toBe(true)
    fireEvent.pointerUp(bord, { clientX: 330, pointerId: 1 })
    expect(document.querySelector('.app-shell')?.classList.contains('redimensionnement')).toBe(false)
    expect(localStorage.getItem('jd-precompta-largeur-barre')).toBe('330')

    cleanup()
    await afficher('/dossiers')
    expect(variable('--largeur-barre')).toBe('330px')
  })

  it('une valeur retenue qu’elle ne reconnaît pas laisse la largeur d’origine', async () => {
    fenetre(1440)
    localStorage.setItem('jd-precompta-largeur-barre', '12')
    localStorage.setItem('jd-precompta-largeur-panneau', 'large')
    await afficher('/dossiers')
    expect(variable('--largeur-barre')).toBe('264px')
    expect(variable('--largeur-panneau')).toBe('403px')
  })

  it('le double-clic rend la largeur d’origine et oublie le choix', async () => {
    fenetre(1440)
    localStorage.setItem('jd-precompta-largeur-barre', '360')
    await afficher('/dossiers')
    expect(variable('--largeur-barre')).toBe('360px')
    fireEvent.doubleClick(poignee('Largeur de la barre latérale')!)
    expect(variable('--largeur-barre')).toBe('264px')
    expect(localStorage.getItem('jd-precompta-largeur-barre')).toBeNull()
  })

  it('réduite à ses icônes, la barre n’a pas de largeur à choisir', async () => {
    fenetre(1440)
    await afficher('/dossiers')
    expect(poignee('Largeur de la barre latérale')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Réduire la barre latérale' }))
    expect(poignee('Largeur de la barre latérale')).toBeNull()
  })

  it('le bord du volet de droite n’existe que tant que le volet a un contenu', async () => {
    fenetre(1440)
    await afficher('/essai-volet')
    expect(poignee('Largeur du panneau de droite')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le volet' }))
    expect(await screen.findByRole('separator', { name: 'Largeur du panneau de droite' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Fermer le volet' }))
    await vi.waitFor(() => expect(poignee('Largeur du panneau de droite')).toBeNull())
  })

  it('le volet s’élargit vers la gauche, sans rogner le panneau central sous sa largeur minimale', async () => {
    fenetre(1440)
    await afficher('/essai-volet')
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le volet' }))
    const bord = await screen.findByRole('separator', { name: 'Largeur du panneau de droite' })
    fireEvent.pointerDown(bord, { clientX: 1000, pointerId: 1, button: 0 })
    fireEvent.pointerMove(bord, { clientX: 700, pointerId: 1 })
    fireEvent.pointerUp(bord, { clientX: 700, pointerId: 1 })
    // 1 440 − 264 − 16 − 560 : la place que laisse le panneau central.
    expect(variable('--largeur-panneau')).toBe('600px')
    expect(localStorage.getItem('jd-precompta-largeur-panneau')).toBe('600')

    // Élargir la barre rétrécit le volet ; la réduire le lui rend.
    fireEvent.keyDown(poignee('Largeur de la barre latérale')!, { key: 'ArrowRight', shiftKey: true })
    expect(variable('--largeur-barre')).toBe('328px')
    expect(variable('--largeur-panneau')).toBe('536px')
    fireEvent.click(screen.getByRole('button', { name: 'Réduire la barre latérale' }))
    expect(variable('--largeur-panneau')).toBe('600px')
  })

  it('la fenêtre d’aujourd’hui borne la largeur choisie sans la faire oublier', async () => {
    fenetre(1440)
    localStorage.setItem('jd-precompta-largeur-panneau', '700')
    await afficher('/dossiers')
    expect(variable('--largeur-panneau')).toBe('600px')
    await act(async () => {
      fenetre(1920)
      window.dispatchEvent(new Event('resize'))
    })
    expect(variable('--largeur-panneau')).toBe('700px')
    expect(localStorage.getItem('jd-precompta-largeur-panneau')).toBe('700')
  })
})

describe('Coque — le bouton « Retour »', () => {
  // Rendu à deux places (barre du haut du téléphone, tête du panneau central), une seule visible à chaque largeur : jsdom
  // ne lit pas la feuille, les deux sont là ou aucune.
  const boutons = (nom: string | RegExp = /^Retour/) => screen.queryAllByRole('button', { name: nom })
  const barre = () => document.querySelector('.sidebar') as HTMLElement
  const central = () => document.querySelector('.main-contenu') as HTMLElement
  const lienDuClient = (titre: string) => within(barre()).getAllByRole('link').find((l) => l.getAttribute('title') === titre)!

  it('LIB-Q4 (A) : vers l’écran Bilan d’un dossier en trésorerie, « Retour à Situation de clôture » ; sans mode publié, « Bilan »', async () => {
    modesPublies.parDossier = { d1: 'tresorerie' }
    await afficher('/dossiers/d1/bilan')
    const ouvert = screen.getByRole('region', { name: 'Dossier ouvert' })
    fireEvent.click(within(ouvert).getByRole('link', { name: 'Banque' }))
    expect(boutons('Retour à Situation de clôture')).toHaveLength(2)
    expect(boutons('Retour à Bilan')).toHaveLength(0)
    cleanup()
    modesPublies.parDossier = {}
    await afficher('/dossiers/d1/bilan')
    fireEvent.click(within(screen.getByRole('region', { name: 'Dossier ouvert' })).getByRole('link', { name: 'Banque' }))
    expect(boutons('Retour à Bilan')).toHaveLength(2)
  })

  it('cabinet : absent à l’arrivée, présent après un changement d’onglet, et un clic ramène à l’onglet d’avant', async () => {
    await afficher('/dossiers/d1/checklist')
    expect(boutons()).toHaveLength(0)

    const ouvert = screen.getByRole('region', { name: 'Dossier ouvert' })
    fireEvent.click(within(ouvert).getByRole('link', { name: 'Banque' }))
    expect(within(ouvert).getByRole('link', { name: 'Banque' }).getAttribute('aria-current')).toBe('page')
    // Un vrai bouton, à chaque place, qui dit où il ramène.
    expect(within(barre()).getByRole('button', { name: "Retour à Vue d'ensemble" })).toBeTruthy()
    const retour = within(central()).getByRole('button', { name: "Retour à Vue d'ensemble" })
    expect(retour.tagName).toBe('BUTTON')
    expect(retour.textContent).toBe('Retour')

    fireEvent.click(retour)
    expect(within(ouvert).getByRole('link', { name: "Vue d'ensemble" }).getAttribute('aria-current')).toBe('page')
    // La pile vidée, le bouton disparaît : il ne mène jamais hors de ce qu'on a visité.
    expect(boutons()).toHaveLength(0)
  })

  it('cabinet : changer de dossier puis revenir rend le dossier d’avant, à son onglet', async () => {
    await afficher('/dossiers/d1/banque')
    fireEvent.click(within(screen.getByRole('region', { name: 'Dossiers' })).getByRole('link', { name: 'Bravo Santé' }))
    expect(within(screen.getByRole('region', { name: 'Dossier ouvert' })).getByText('Bravo Santé')).toBeTruthy()
    // L'onglet d'un AUTRE dossier ne se nomme pas.
    fireEvent.click(within(central()).getByRole('button', { name: 'Retour' }))
    const ouvert = screen.getByRole('region', { name: 'Dossier ouvert' })
    expect(within(ouvert).getByText('Cabinet Hélène')).toBeTruthy()
    expect(within(ouvert).getByRole('link', { name: 'Banque' }).getAttribute('aria-current')).toBe('page')
  })

  it('une redirection à l’arrivée n’empile rien', async () => {
    await afficher('/')
    expect(screen.getByText('Écran du tableau de bord')).toBeTruthy()
    expect(boutons()).toHaveLength(0)
  })

  it('rouvrir l’écran affiché n’ajoute pas de retour', async () => {
    await afficher('/dossiers')
    fireEvent.click(within(barre()).getAllByRole('link').find((l) => l.getAttribute('title') === 'Tableau de bord')!)
    expect(boutons()).toHaveLength(0)
  })

  describe('client', () => {
    beforeEach(() => { compte.role = 'client' })

    it('absent à l’arrivée, présent après une navigation, un clic ramène à l’écran d’avant, puis il disparaît', async () => {
      await afficher('/accueil')
      expect(boutons()).toHaveLength(0)

      fireEvent.click(lienDuClient('Mes pièces'))
      expect(screen.getByText('Écran des pièces du client')).toBeTruthy()
      expect(within(barre()).getByRole('button', { name: 'Retour à Accueil' })).toBeTruthy()

      fireEvent.click(within(central()).getByRole('button', { name: 'Retour à Accueil' }))
      expect(screen.getByText('Écran de l’accueil')).toBeTruthy()
      expect(boutons()).toHaveLength(0)
    })

    // COQUE#2 (relecture adverse du 26/12/2026) : « Ma banque » ouverte pour Alpha, fermée pour Bravo. Le retour vers elle,
    // après le passage à Bravo, ne la nomme plus.
    it('après un changement de société, un écran que la nouvelle n’ouvre pas ne se nomme pas', async () => {
      compte.mesSocietes = [{ id: 'd1', nom: 'Société Alpha' }, { id: 'd2', nom: 'Société Bravo' }]
      compte.dossierActifId = 'd1'
      compte.droitsParDossier = { d1: { banque: true, dossier: true }, d2: { dossier: true } }
      try {
        await afficher('/ma-banque')
        fireEvent.click(lienDuClient('Mes pièces'))
        expect(boutons('Retour à Ma banque')).toHaveLength(2)
        await act(async () => { fireEvent.change(screen.getByLabelText('Activité'), { target: { value: 'd2' } }) })
        expect(boutons('Retour à Ma banque')).toHaveLength(0)
        expect(boutons('Retour')).toHaveLength(2)
      } finally {
        compte.mesSocietes = []
        compte.dossierActifId = null
        compte.droitsParDossier = {}
      }
    })

    it('le retour du navigateur dépile aussi', async () => {
      await afficher('/mon-echeancier')
      fireEvent.click(lienDuClient('Mes pièces'))
      expect(boutons('Retour à Mon échéancier')).toHaveLength(2)
      fireEvent.click(screen.getByRole('button', { name: 'Précédent du navigateur' }))
      expect(screen.getByText('Écran de l’échéancier du client')).toBeTruthy()
      expect(boutons()).toHaveLength(0)
    })

    it('deux clics avant que l’adresse change ne reculent que d’un écran', async () => {
      await afficher('/accueil')
      fireEvent.click(lienDuClient('Mon échéancier'))
      fireEvent.click(lienDuClient('Mes pièces'))
      const retour = within(central()).getByRole('button', { name: 'Retour à Mon échéancier' })
      act(() => {
        fireEvent.click(retour)
        fireEvent.click(retour)
      })
      expect(screen.getByText('Écran de l’échéancier du client')).toBeTruthy()
      expect(boutons('Retour à Accueil')).toHaveLength(2)
    })
  })

  it('index.css : une seule place visible à chaque largeur, la barre du haut au téléphone seulement', () => {
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const debutTelephone = css.indexOf('.bouton-retour-panneau { display: none; }')
    const blocTelephone = css.lastIndexOf('@media (max-width: 720px) {', debutTelephone)
    expect(blocTelephone).toBeGreaterThan(css.indexOf('.bouton-retour-barre-haut { display: none; }'))
    expect(css.slice(blocTelephone)).toMatch(/\.bouton-retour-barre-haut \{\s*display: inline-flex;/)
  })
})
