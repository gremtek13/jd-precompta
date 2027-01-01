import { act, fireEvent, render, screen } from '@testing-library/react'
import { AuthWeakPasswordError, FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CONSIGNE_DU_PREMIER_MOT_DE_PASSE, REGLE_DU_MOT_DE_PASSE, refusDuMotDePasse } from '../lib/recuperationMotDePasse'
import SuperAdminPage from './SuperAdminPage'

// « NOUVEAU CABINET » NE SE PROTÉGEAIT QUE PAR UN ÉTAT (09/10/2026).
//
// `disabled={enregistrement}` ne prend effet qu'au rendu suivant : deux soumissions du même rendu appelaient deux fois
// `create-cabinet`. Chaque appel crée SON cabinet, puis son premier comptable en chef ; le second bute sur l'adresse que le
// premier vient d'inscrire, retire le cabinet qu'il venait de créer (la compensation de la fonction) et répond « Un compte
// existe déjà avec cet e-mail » — une erreur affichée sur une création réussie, et, si la compensation échoue, un cabinet
// fantôme dans le parc.
//
// LA COMPENSATION GARDE SA RAISON D'ÊTRE une fois le verrou posé : elle existe pour une adresse DÉJÀ inscrite ailleurs,
// saisie une seule fois, ou pour deux super-administrateurs qui créeraient le même cabinet depuis deux postes — deux cas
// qu'aucun verrou d'écran ne voit. Le verrou ne retire que le chemin du double envoi.
//
// Le cas à TROIS envois est le seul à distinguer un verrou posé dans le `try`.
const faux = vi.hoisted(() => ({
  appels: [] as { nom: string; body: unknown }[],
  // La réponse de la fonction attend `porte` quand le test la pose : la fenêtre pendant laquelle un second envoi arrive.
  porte: null as Promise<void> | null,
  refus: null as string | null,
  // L'erreur que supabase-js rend sur un statut non-2xx (`FunctionsHttpError`, le corps sur son contexte), quand elle est posée.
  erreur: null as unknown,
  // Le parc que lisent les tests des plafonds (OPT1-Q3) : vide ailleurs.
  cabinets: [] as Record<string, unknown>[],
  // Ce que rend `plafonds_de_l_assistant()` ; `refusPlafonds` posé, la fonction refuse.
  plafonds: [] as Record<string, unknown>[],
  refusPlafonds: null as { message: string; code: string } | null,
  rpcs: [] as string[],
  // Le journal de consommation (ASSIST-Q1) : le drapeau, joué par un accesseur ; ce que rend `consommation_de_l_assistant`, et
  // les arguments qu'elle a reçus ; `refusConsommations` posé, elle refuse.
  tenue: false,
  consommations: [] as Record<string, unknown>[],
  refusConsommations: null as { message: string; code: string } | null,
  argumentsRpc: [] as unknown[],
  // Les lignes `agent_conversations` que l'assistant recopie (le compteur d'hier).
  conversations: [] as Record<string, unknown>[],
  // Les lignes `cabinet_admins` du parc (super-admin#1) : vides ailleurs.
  admins: [] as Record<string, unknown>[],
  // Les mises à jour de `cabinets` (les plafonds) et la ligne que la base en rend (nulle : écartée, ou changée depuis).
  misesAJour: [] as unknown[],
  ligneRendue: { id: 'c1' } as unknown,
  // La réponse d'une fonction qui réussit, quand le test la pose (l'avertissement de `delete-cabinet`) ; sinon `{ ok: true }`.
  reponse: null as Record<string, unknown> | null,
  // Le compte des règles apprises « pour tout le cabinet » (`tiers_categories_cabinet`, une lecture `head`) : ce que la base rend.
  regles: { count: 0, error: null } as { count: number | null; error: { message: string; code: string } | null },
  // Le drapeau de la préparée n° 101 (`REGLES_PARTENT_AVEC_LE_CABINET_EN_BASE`), joué par un accesseur : ses deux états (prep-101#1).
  reglesPartent: false,
}))

vi.mock('../lib/consommationDeLAssistant', async (importOriginal) => {
  const reel = await importOriginal<typeof import('../lib/consommationDeLAssistant')>()
  return { ...reel, get CONSOMMATION_TENUE_PAR_LA_FONCTION() { return faux.tenue } }
})

vi.mock('../lib/suppressionDuCabinet', async (importOriginal) => {
  const reel = await importOriginal<typeof import('../lib/suppressionDuCabinet')>()
  return { ...reel, get REGLES_PARTENT_AVEC_LE_CABINET_EN_BASE() { return faux.reglesPartent } }
})

vi.mock('../lib/supabase', () => ({
  supabase: {
    // Les lectures du parc — cabinets, dossiers, membres, accès, usage de l'assistant — rendent un parc vide, lu en
    // entier : rien de ce que ce test garde n'en dépend.
    from: (table: string) => {
      const lignes = table === 'cabinets' ? faux.cabinets : table === 'agent_conversations' ? faux.conversations
        : table === 'cabinet_admins' ? faux.admins : []
      const chaine: Record<string, unknown> = {}
      Object.assign(chaine, {
        select: () => chaine,
        update: (valeurs: unknown) => { faux.misesAJour.push(valeurs); return chaine },
        maybeSingle: () => Promise.resolve({ data: faux.ligneRendue, error: null }),
        eq: () => chaine,
        order: () => chaine,
        range: () => chaine,
        then: (suite: (r: unknown) => unknown) => Promise.resolve(table === 'tiers_categories_cabinet'
          ? { data: null, error: faux.regles.error, count: faux.regles.count }
          : { data: lignes, error: null, count: lignes.length }).then(suite),
      })
      return chaine
    },
    // Les plafonds de l'assistant (OPT1-Q3, en production depuis le 20/11/2026) : une fonction qui rend une table, paginée.
    rpc: (nom: string, args?: unknown) => {
      faux.rpcs.push(nom)
      faux.argumentsRpc.push(args)
      const rendu = nom === 'plafonds_de_l_assistant'
        ? (faux.refusPlafonds ? { data: null, error: faux.refusPlafonds, count: null } : { data: faux.plafonds, error: null, count: faux.plafonds.length })
        : nom === 'consommation_de_l_assistant'
          ? (faux.refusConsommations ? { data: null, error: faux.refusConsommations, count: null } : { data: faux.consommations, error: null, count: faux.consommations.length })
          : { data: null, error: { message: `fonction inconnue : ${nom}`, code: 'PGRST202' }, count: null }
      const chaine: Record<string, unknown> = {}
      Object.assign(chaine, {
        order: () => chaine,
        range: () => chaine,
        then: (suite: (r: unknown) => unknown) => Promise.resolve(rendu).then(suite),
      })
      return chaine
    },
    functions: {
      invoke: async (nom: string, options: { body: unknown }) => {
        faux.appels.push({ nom, body: options.body })
        await faux.porte
        if (faux.erreur) return { data: null, error: faux.erreur }
        return faux.refus ? { data: { error: faux.refus }, error: null } : { data: faux.reponse ?? { ok: true }, error: null }
      },
    },
  },
}))

// La restauration vit sur cet écran et a ses propres tests ; elle ne lit ni n'écrit rien de ce qu'on garde ici.
vi.mock('./RestaurationCard', () => ({ default: () => null }))

beforeEach(() => {
  faux.appels = []
  faux.porte = null
  faux.refus = null
  faux.erreur = null
  faux.cabinets = []
  faux.plafonds = []
  faux.refusPlafonds = null
  faux.rpcs = []
  faux.tenue = false
  faux.consommations = []
  faux.refusConsommations = null
  faux.argumentsRpc = []
  faux.conversations = []
  faux.admins = []
  faux.misesAJour = []
  faux.ligneRendue = { id: 'c1' }
  faux.reponse = null
  faux.regles = { count: 0, error: null }
  faux.reglesPartent = false
})

// Une porte laissée par un test qui échoue ne doit pas faire échouer les suivants.
afterEach(() => { faux.porte = null })

function retenirLaReponse(): () => Promise<void> {
  let ouvrir = () => {}
  faux.porte = new Promise<void>((resolve) => { ouvrir = resolve })
  return async () => {
    faux.porte = null
    await act(async () => { ouvrir() })
  }
}

const creations = () => faux.appels.filter((a) => a.nom === 'create-cabinet')

// Un mot de passe qui suit la règle du projet (lib/recuperationMotDePasse.ts) : sans elle, le formulaire refuse avant tout appel.
const MOT_DE_PASSE = 'Mot-de-passe-fictif-1'

// Les champs requis sont remplis : jsdom bloque la soumission d'un formulaire dont un champ requis est vide.
async function ouvrirLeFormulaire() {
  await act(async () => { render(<SuperAdminPage />) })
  await act(async () => { screen.getByRole('button', { name: '+ Nouveau cabinet' }).click() })
  await act(async () => {
    fireEvent.change(screen.getByLabelText('Nom du cabinet'), { target: { value: 'Cabinet Fictif' } })
    fireEvent.change(screen.getByLabelText('Email du comptable en chef'), { target: { value: 'chef@cabinet-fictif.fr' } })
    fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: MOT_DE_PASSE } })
  })
  const bouton = screen.getByRole('button', { name: 'Créer le cabinet' }) as HTMLButtonElement
  return { bouton, formulaire: bouton.closest('form')! }
}

describe('SuperAdminPage — le verrou de la création d’un cabinet', () => {
  it('ne crée le cabinet qu’une fois quand le formulaire est soumis deux fois dans le même rendu', async () => {
    const { bouton } = await ouvrirLeFormulaire()
    const liberer = retenirLaReponse()

    await act(async () => { bouton.click(); bouton.click() })

    expect(creations()).toHaveLength(1)
    expect(creations()[0].body).toEqual({ nom: 'Cabinet Fictif', email: 'chef@cabinet-fictif.fr', password: MOT_DE_PASSE })
    expect(bouton.disabled).toBe(true)
    expect(bouton.textContent).toBe('Création…')
    await liberer()
    expect(screen.queryByRole('heading', { name: 'Nouveau cabinet' })).toBeNull()
  })

  it('trois soumissions du formulaire — « Entrée » dans un champ — ne le créent qu’une fois', async () => {
    const { formulaire } = await ouvrirLeFormulaire()
    const liberer = retenirLaReponse()

    await act(async () => { for (let i = 0; i < 3; i++) fireEvent.submit(formulaire) })

    expect(creations()).toHaveLength(1)
    await liberer()
  })

  it('relâche le verrou sur un refus de la fonction, et le dit', async () => {
    faux.refus = 'Un compte existe déjà avec cet e-mail — utilisez une autre adresse pour le premier comptable en chef de ce cabinet.'
    const { bouton } = await ouvrirLeFormulaire()

    await act(async () => { bouton.click() })
    expect(screen.getByText(/Un compte existe déjà avec cet e-mail/)).toBeTruthy()
    await act(async () => { screen.getByRole('button', { name: 'Créer le cabinet' }).click() })

    expect(creations()).toHaveLength(2)
  })
})

// LA RÈGLE DES MOTS DE PASSE DU PROJET (défaut 23.5, 10/10/2026). `create-cabinet` prenait le refus d'un mot de passe par
// le service pour une adresse déjà inscrite — après avoir écrit le cabinet, qu'il retire. L'écran dit la règle avant le
// clic, refuse avant tout appel ce qui ne la suit pas (aucun cabinet écrit), et montre tel quel le refus que la fonction
// traduit.
describe('SuperAdminPage — la règle des mots de passe du projet', () => {
  async function ouvrir(motDePasse: string) {
    await act(async () => { render(<SuperAdminPage />) })
    await act(async () => { screen.getByRole('button', { name: '+ Nouveau cabinet' }).click() })
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Nom du cabinet'), { target: { value: 'Cabinet Fictif' } })
      fireEvent.change(screen.getByLabelText('Email du comptable en chef'), { target: { value: 'chef@cabinet-fictif.fr' } })
      fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: motDePasse } })
    })
  }

  it('dit la règle sous le champ, avant le clic — et le navigateur n’y remplit pas le mot de passe du super-administrateur', async () => {
    await ouvrir('')
    const champ = screen.getByLabelText<HTMLInputElement>('Mot de passe')
    const regle = screen.getByText(REGLE_DU_MOT_DE_PASSE)
    // CABNEUF-Q2 (A) : la consigne à remettre avec le mot de passe, dite sous le champ.
    const consigne = screen.getByText(CONSIGNE_DU_PREMIER_MOT_DE_PASSE)
    expect(champ.getAttribute('aria-describedby')).toBe(`${regle.id} ${consigne.id}`)
    expect(champ.autocomplete).toBe('new-password')
    expect(champ.minLength).toBe(10)
  })

  it('un mot de passe qui ne suit pas la règle ne part pas : aucun cabinet écrit, et l’écran dit ce qui manque', async () => {
    await ouvrir('Motdepasse12')
    await act(async () => { screen.getByRole('button', { name: 'Créer le cabinet' }).click() })
    expect(creations()).toEqual([])
    expect(screen.getByText('Ce mot de passe ne suit pas la règle du mot de passe : il doit contenir un symbole.')).toBeTruthy()
    await act(async () => { fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: MOT_DE_PASSE } }) })
    await act(async () => { screen.getByRole('button', { name: 'Créer le cabinet' }).click() })
    expect(creations()).toHaveLength(1)
  })

  // 23-Q5 : le maximum de bcrypt, 72 OCTETS (la fonction le rendait en 500 et en anglais, après avoir écrit le cabinet).
  // Trente-neuf caractères pour soixante-quatorze octets : l'écran dit la limite sous le champ, puis refuse avant tout appel.
  it('un mot de passe de plus de 72 octets ne part pas, même court en caractères : la limite est dite avant le clic, puis le refus', async () => {
    await ouvrir(`${'é'.repeat(35)}Aa1!`)
    expect(screen.getByText(REGLE_DU_MOT_DE_PASSE).textContent).toContain('72 caractères au plus')
    await act(async () => { screen.getByRole('button', { name: 'Créer le cabinet' }).click() })
    expect(creations()).toEqual([])
    expect(screen.getByText(
      'Ce mot de passe ne suit pas la règle du mot de passe : il doit faire 72 caractères au plus (une lettre accentuée ou un symbole comme « € » en compte plusieurs, et celui-ci en compte 74).',
    )).toBeTruthy()
    // Soixante-douze octets tout juste : il part.
    await act(async () => { fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: `${'é'.repeat(34)}Aa1!` } }) })
    await act(async () => { screen.getByRole('button', { name: 'Créer le cabinet' }).click() })
    expect(creations()).toHaveLength(1)
  })

  it('le refus du service, traduit par la fonction (400), se dit tel quel, et le formulaire reste ouvert', async () => {
    const refus = refusDuMotDePasse(new AuthWeakPasswordError('Password should contain at least one character of each: …', 422, ['characters']))
    expect(refus).toMatch(/il lui manque une sorte de caractères/)
    faux.erreur = new FunctionsHttpError(new Response(JSON.stringify({ error: refus }), { status: 400, headers: { 'Content-Type': 'application/json' } }))
    await ouvrir(MOT_DE_PASSE)
    await act(async () => { screen.getByRole('button', { name: 'Créer le cabinet' }).click() })
    expect(await screen.findByText(refus as string)).toBeTruthy()
    expect(screen.queryAllByText(/Un compte existe déjà/)).toHaveLength(0)
    expect(screen.getByRole('heading', { name: 'Nouveau cabinet' })).toBeTruthy()
  })
})

// LES PLAFONDS DE L'ASSISTANT HORS DE LA LECTURE DU CLIENT (OPT1-Q3, en production depuis le 20/11/2026). Les rôles de l'API ne
// lisent plus les deux colonnes des plafonds dans `cabinets` : l'écran les lit par `plafonds_de_l_assistant()`. Un cabinet que
// la fonction ne rend pas, ou rend illisible, se dit « Illisibles » et n'offre pas « Plafond IA » — un formulaire prérempli de
// vide effacerait le plafond.
describe('SuperAdminPage — les plafonds de l’assistant, lus par la fonction', () => {
  const cabinet = (id: string, nom: string) => ({ id, nom, couleur_primaire: null, logo_storage_path: null, created_at: '2026-11-01T10:00:00Z' })
  // La ligne du parc : le nom d'un cabinet paraît aussi dans la carte de ses modules (OPT4), sans « Supprimer ».
  const ligne = (nom: string) => {
    const lignes = screen.getAllByText(nom).map((e) => e.closest('tr')).filter((tr) => tr?.textContent?.includes('Supprimer'))
    expect(lignes).toHaveLength(1)
    return lignes[0] as HTMLElement
  }
  const boutons = (nom: string) => [...ligne(nom).querySelectorAll('button')].map((b) => b.textContent)

  it('lit les plafonds par la fonction ; un cabinet rendu offre « Plafond IA », un cabinet absent ou illisible non', async () => {
    faux.cabinets = [cabinet('a', 'Cabinet Alpha'), cabinet('b', 'Cabinet Bêta'), cabinet('c', 'Cabinet Gamma')]
    faux.plafonds = [
      { cabinet_id: 'a', limite_ia_alerte_usd: '10', limite_ia_blocage_usd: 20 },
      { cabinet_id: 'c', limite_ia_alerte_usd: 'beaucoup', limite_ia_blocage_usd: null },
    ]
    await act(async () => { render(<SuperAdminPage />) })

    expect(faux.rpcs).toContain('plafonds_de_l_assistant')
    expect(ligne('Cabinet Alpha').textContent).toMatch(/alerte .*10.*blocage .*20/)
    expect(boutons('Cabinet Alpha')).toContain('Plafond IA')
    for (const nom of ['Cabinet Bêta', 'Cabinet Gamma']) {
      expect(ligne(nom).textContent).toContain('Illisibles')
      expect(boutons(nom)).not.toContain('Plafond IA')
    }
  })

  it('la fonction refusée : chaque cabinet « Illisibles », aucun « Plafond IA »', async () => {
    faux.cabinets = [cabinet('a', 'Cabinet Alpha')]
    faux.refusPlafonds = { message: 'permission denied for function plafonds_de_l_assistant', code: '42501' }
    await act(async () => { render(<SuperAdminPage />) })

    expect(ligne('Cabinet Alpha').textContent).toContain('Illisibles')
    expect(boutons('Cabinet Alpha')).not.toContain('Plafond IA')
  })
})

// LE JOURNAL DE CONSOMMATION DE L'ASSISTANT (ASSIST-Q1, `CONSOMMATION_TENUE_PAR_LA_FONCTION`). Drapeau baissé, l'écran somme les
// tokens que l'assistant recopie dans `agent_conversations`, comme hier, et n'appelle pas la lecture du journal ; levé, il lit les
// sommes du journal par `consommation_de_l_assistant`, depuis le premier instant du mois UTC — la frontière du plafond —, et
// plus aucune ligne recopiée ; une somme illisible, ou la lecture refusée, se disent par le bandeau, jamais un zéro deviné.
describe('SuperAdminPage — la consommation de l’assistant', () => {
  const cabinet = (id: string, nom: string) => ({ id, nom, couleur_primaire: null, logo_storage_path: null, created_at: '2026-11-01T10:00:00Z' })
  const ligne = (nom: string) => screen.getAllByText(nom).map((e) => e.closest('tr')).find((tr) => tr?.textContent?.includes('Supprimer')) as HTMLElement
  beforeEach(() => {
    faux.cabinets = [cabinet('a', 'Cabinet Alpha')]
    faux.plafonds = [{ cabinet_id: 'a', limite_ia_alerte_usd: null, limite_ia_blocage_usd: 5 }]
  })

  it('drapeau baissé : les lignes que l’assistant recopie, et pas la lecture du journal', async () => {
    faux.conversations = [{ dossier_id: 'd', tokens_entree: 1000, tokens_sortie: 2000, created_at: new Date().toISOString(), id: '1' }]
    await act(async () => { render(<SuperAdminPage />) })
    expect(faux.rpcs).not.toContain('consommation_de_l_assistant')
  })

  it('drapeau levé : les sommes du journal, depuis toujours et depuis le mois UTC, que le plafond compare', async () => {
    faux.tenue = true
    faux.conversations = [{ dossier_id: 'd', tokens_entree: 9_000_000, tokens_sortie: 9_000_000, created_at: new Date().toISOString(), id: '1' }]
    faux.consommations = [{ cabinet_id: 'a', tokens_entree: '400000', tokens_sortie: 300000, tokens_entree_depuis: 100000, tokens_sortie_depuis: 200000 }]
    await act(async () => { render(<SuperAdminPage />) })

    const i = faux.rpcs.indexOf('consommation_de_l_assistant')
    expect(i).toBeGreaterThanOrEqual(0)
    const maintenant = new Date()
    expect(faux.argumentsRpc[i]).toEqual({ p_depuis: new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth(), 1)).toISOString() })
    const texte = ligne('Cabinet Alpha').textContent ?? ''
    // Depuis toujours : 400 000 / 300 000 tokens ; le mois, au tarif du profil européen (ASSIST-TARIF-Q1 (A), 3,30 $ et 16,50 $
    // par million) : 0,33 $ + 3,30 $ = 3,63 $, sous le blocage de 5 $.
    expect(texte.replace(/\s/g, ' ')).toContain('400 000 / 300 000')
    expect(texte).toMatch(/3[,.]63/)
    expect(document.body.textContent).not.toContain('pas pu être lus en entier')
  })

  it('drapeau levé : une somme illisible, ou la lecture refusée, se disent par le bandeau', async () => {
    faux.tenue = true
    faux.consommations = [{ cabinet_id: 'a', tokens_entree: -1, tokens_sortie: 0, tokens_entree_depuis: 0, tokens_sortie_depuis: 0 }]
    await act(async () => { render(<SuperAdminPage />) })
    expect(document.body.textContent).toContain('la consommation de 1 cabinet ne se lit pas')
  })

  it('drapeau levé, la lecture refusée : le bandeau dit son motif', async () => {
    faux.tenue = true
    faux.refusConsommations = { message: 'Seul le super-administrateur lit la consommation de l’assistant.', code: '42501' }
    await act(async () => { render(<SuperAdminPage />) })
    // L'écran espace l'insécable avant les deux-points : `\s` la reconnaît.
    expect(document.body.textContent).toMatch(/lecture interrompue après 0 ligne\s: la base n’a pas rendu la suite de la liste, code 42501/)
  })
})

// LE PARCOURS « UN CABINET NEUF », RELU EN ADVERSAIRE (12/12/2026) : le mot de passe gardé après « Annuler », la connexion
// coupée dite « pas fait » d'une création peut-être faite, la suppression d'un cabinet sans verrou et sans dire ce qui part, le
// plafond écrit sans lire sa ligne.
describe('SuperAdminPage — le parcours d’un cabinet neuf, relu', () => {
  const UN_CABINET = { id: 'c1', nom: 'Cabinet Vide', couleur_primaire: null, logo_storage_path: null, created_at: '2026-12-01T10:00:00Z' }
  const lecturesDesPlafonds = () => faux.rpcs.filter((n) => n === 'plafonds_de_l_assistant').length

  it('« Annuler » efface le cabinet en cours de saisie : rouvert, le formulaire ne montre plus le mot de passe', async () => {
    await ouvrirLeFormulaire()
    await act(async () => { screen.getByRole('button', { name: 'Annuler' }).click() })
    await act(async () => { screen.getByRole('button', { name: '+ Nouveau cabinet' }).click() })
    expect((screen.getByLabelText('Mot de passe') as HTMLInputElement).value).toBe('')
    expect((screen.getByLabelText('Email du comptable en chef') as HTMLInputElement).value).toBe('')
  })

  it('une réponse qui ne revient pas (connexion coupée) : le cabinet est dit peut-être créé, et la liste se relit', async () => {
    faux.erreur = new FunctionsFetchError(new TypeError('Load failed'))
    const { bouton } = await ouvrirLeFormulaire()
    const avant = lecturesDesPlafonds()
    await act(async () => { bouton.click() })
    expect(screen.getByText(/« Cabinet Fictif » a peut-être été créé/)).toBeTruthy()
    expect(lecturesDesPlafonds()).toBe(avant + 1)
  })

  it('la suppression d’un cabinet : une seule demande sur deux clics du même rendu, et la confirmation dit ce qui part avec lui', async () => {
    faux.cabinets = [UN_CABINET]
    faux.plafonds = [{ cabinet_id: 'c1', limite_ia_alerte_usd: null, limite_ia_blocage_usd: null }]
    await act(async () => { render(<SuperAdminPage />) })
    await act(async () => { screen.getByRole('button', { name: 'Supprimer' }).click() })
    expect(screen.getByText(/sa charte et son logo/)).toBeTruthy()
    expect(screen.getByText(/ses modules ouverts/)).toBeTruthy()
    await act(async () => { fireEvent.change(screen.getByLabelText('Tapez « Cabinet Vide » pour confirmer'), { target: { value: 'Cabinet Vide' } }) })
    const liberer = retenirLaReponse()
    const confirmer = screen.getByRole('button', { name: 'Supprimer définitivement' })
    await act(async () => { confirmer.click(); confirmer.click() })
    expect(faux.appels.filter((a) => a.nom === 'delete-cabinet')).toHaveLength(1)
    await liberer()
  })

  // Relecture adverse du 25/12/2026 : la confirmation ne nommait pas les règles apprises « pour tout le cabinet », qui retiennent le
  // cabinet en base tant que la préparée n° 101 n'est pas collée (lib/suppressionDuCabinet.ts) ; leur compte lu, ou dit illisible.
  it('la confirmation nomme les règles apprises « pour tout le cabinet » : leur compte, qui retient le cabinet (drapeau baissé)', async () => {
    faux.cabinets = [UN_CABINET]
    faux.plafonds = [{ cabinet_id: 'c1', limite_ia_alerte_usd: null, limite_ia_blocage_usd: null }]
    faux.regles = { count: 3, error: null }
    await act(async () => { render(<SuperAdminPage />) })
    await act(async () => { screen.getByRole('button', { name: 'Supprimer' }).click() })
    expect(await screen.findByText(/3 règles de catégorie apprises « pour tout le cabinet » le retiennent encore en base : tant qu’elles restent, la suppression est refusée/)).toBeTruthy()
    expect(screen.queryByText(/Partent aussi avec lui/)).toBeNull()
  })
  // prep-101#1 (01/01/2027) : la 101 collée, la suppression passe et emporte les règles ; la confirmation le dit dès que le drapeau
  // est levé, jamais un refus. Le drapeau suit le rangement de la 101 (suppressionDuCabinet.test.ts).
  it('drapeau levé (la 101 en base) : la confirmation dit que les règles partent avec lui, sans retour, et n’annonce aucun refus', async () => {
    faux.cabinets = [UN_CABINET]
    faux.plafonds = [{ cabinet_id: 'c1', limite_ia_alerte_usd: null, limite_ia_blocage_usd: null }]
    faux.regles = { count: 3, error: null }
    faux.reglesPartent = true
    await act(async () => { render(<SuperAdminPage />) })
    await act(async () => { screen.getByRole('button', { name: 'Supprimer' }).click() })
    expect(await screen.findByText(/Partent aussi avec lui, sans retour : 3 règles de catégorie apprises « pour tout le cabinet »\./)).toBeTruthy()
    expect(screen.queryByText(/la suppression est refusée/)).toBeNull()
    expect(screen.queryByText(/le retiennent encore en base/)).toBeNull()
  })
  it('aucune règle : la confirmation le dit ; le compte refusé : elle dit qu’il n’a pas pu être lu, jamais zéro', async () => {
    faux.cabinets = [UN_CABINET]
    faux.plafonds = [{ cabinet_id: 'c1', limite_ia_alerte_usd: null, limite_ia_blocage_usd: null }]
    await act(async () => { render(<SuperAdminPage />) })
    await act(async () => { screen.getByRole('button', { name: 'Supprimer' }).click() })
    expect(await screen.findByText(/Il n’a appris aucune règle de catégorie « pour tout le cabinet »\./)).toBeTruthy()
    await act(async () => { screen.getByRole('button', { name: 'Annuler' }).click() })
    faux.regles = { count: null, error: { message: 'permission denied for table tiers_categories_cabinet', code: '42501' } }
    await act(async () => { screen.getByRole('button', { name: 'Supprimer' }).click() })
    expect(await screen.findByText(/Ses règles de catégorie apprises « pour tout le cabinet » n’ont pas pu être comptées/)).toBeTruthy()
    expect(screen.queryByText(/aucune règle de catégorie/)).toBeNull()
  })

  // Relecture adverse du 13/12/2026 : sur une réponse perdue, la suppression a pu aboutir. La fenêtre restait ouverte sur un cabinet
  // peut-être parti (« Supprimer définitivement » une seconde fois : « introuvable »), et la liste n'était pas relue.
  it('une suppression dont la réponse ne revient pas : la fenêtre se ferme, la liste se relit, le cabinet est dit peut-être supprimé', async () => {
    faux.cabinets = [UN_CABINET]
    faux.plafonds = [{ cabinet_id: 'c1', limite_ia_alerte_usd: null, limite_ia_blocage_usd: null }]
    faux.erreur = new FunctionsFetchError(new TypeError('Load failed'))
    await act(async () => { render(<SuperAdminPage />) })
    const avant = lecturesDesPlafonds()
    await act(async () => { screen.getByRole('button', { name: 'Supprimer' }).click() })
    await act(async () => { fireEvent.change(screen.getByLabelText('Tapez « Cabinet Vide » pour confirmer'), { target: { value: 'Cabinet Vide' } }) })
    await act(async () => { screen.getByRole('button', { name: 'Supprimer définitivement' }).click() })
    expect(screen.queryByRole('button', { name: 'Supprimer définitivement' })).toBeNull()
    expect(screen.getByText(/« Cabinet Vide » a peut-être été supprimé/)).toBeTruthy()
    expect(lecturesDesPlafonds()).toBe(avant + 1)
  })

  // CABNEUF-Q1 (A) : un cabinet sans dossier, son chef seul membre — la fonction nomme son adresse, la page la fait taper, et le
  // second appel la porte ; jamais sans elle.
  it('le chef à confirmer : une seconde confirmation nomme son adresse, et le second appel la porte', async () => {
    faux.cabinets = [UN_CABINET]
    faux.plafonds = [{ cabinet_id: 'c1', limite_ia_alerte_usd: null, limite_ia_blocage_usd: null }]
    const adresse = 'chef@cabinet-neuf.invalid'
    faux.erreur = new FunctionsHttpError(new Response(JSON.stringify({ error: 'Confirmez son adresse.', chefAConfirmer: adresse }), { status: 409, headers: { 'Content-Type': 'application/json' } }))
    await act(async () => { render(<SuperAdminPage />) })
    await act(async () => { screen.getByRole('button', { name: 'Supprimer' }).click() })
    await act(async () => { fireEvent.change(screen.getByLabelText('Tapez « Cabinet Vide » pour confirmer'), { target: { value: 'Cabinet Vide' } }) })
    await act(async () => { screen.getByRole('button', { name: 'Supprimer définitivement' }).click() })
    expect(faux.appels.filter((a) => a.nom === 'delete-cabinet').map((a) => a.body)).toEqual([{ cabinetId: 'c1' }])
    // La seconde fenêtre : l'adresse nommée, à taper ; le bouton fermé tant qu'elle ne l'est pas.
    expect(screen.getByText(new RegExp(`son comptable en chef, ${adresse.replace('.', '\\.')}`))).toBeTruthy()
    const bouton = screen.getByRole('button', { name: 'Supprimer le cabinet et son chef' }) as HTMLButtonElement
    expect(bouton.disabled).toBe(true)
    faux.erreur = null
    await act(async () => { fireEvent.change(screen.getByLabelText(`Tapez « ${adresse} » pour confirmer`), { target: { value: adresse } }) })
    await act(async () => { screen.getByRole('button', { name: 'Supprimer le cabinet et son chef' }).click() })
    expect(faux.appels.filter((a) => a.nom === 'delete-cabinet').map((a) => a.body)).toEqual([{ cabinetId: 'c1' }, { cabinetId: 'c1', chefConfirme: adresse }])
    expect(screen.queryByRole('button', { name: 'Supprimer le cabinet et son chef' })).toBeNull()
  })

  // super-admin#1 (relecture du 01/01/2027) : `create-cabinet` écrit toujours le chef, et le faux client d'hier ne rendait aucune
  // ligne `cabinet_admins` — le bouton, grisé dès un membre, fermait le chemin de CABNEUF-Q1 (A) dans l'application. Le chef seul
  // le laisse offert ; un second membre le retient, et l'infobulle dit lequel retirer.
  it('un cabinet sans dossier dont le chef est le seul membre offre « Supprimer », puis la confirmation de son adresse', async () => {
    faux.cabinets = [UN_CABINET]
    faux.admins = [{ cabinet_id: 'c1', user_id: 'u-chef' }]
    faux.plafonds = [{ cabinet_id: 'c1', limite_ia_alerte_usd: null, limite_ia_blocage_usd: null }]
    const adresse = 'chef@cabinet-neuf.invalid'
    faux.erreur = new FunctionsHttpError(new Response(JSON.stringify({ error: 'Confirmez son adresse.', chefAConfirmer: adresse }), { status: 409, headers: { 'Content-Type': 'application/json' } }))
    await act(async () => { render(<SuperAdminPage />) })
    const supprimer = screen.getByRole('button', { name: 'Supprimer' }) as HTMLButtonElement
    expect(supprimer.disabled).toBe(false)
    expect(supprimer.title).toBe('')
    await act(async () => { supprimer.click() })
    await act(async () => { fireEvent.change(screen.getByLabelText('Tapez « Cabinet Vide » pour confirmer'), { target: { value: 'Cabinet Vide' } }) })
    await act(async () => { screen.getByRole('button', { name: 'Supprimer définitivement' }).click() })
    expect(screen.getByRole('button', { name: 'Supprimer le cabinet et son chef' })).toBeTruthy()
  })

  it('deux membres : « Supprimer » retenu, l’infobulle dit ce qu’il faut retirer', async () => {
    faux.cabinets = [UN_CABINET]
    faux.admins = [{ cabinet_id: 'c1', user_id: 'u-chef' }, { cabinet_id: 'c1', user_id: 'u-membre' }]
    await act(async () => { render(<SuperAdminPage />) })
    const supprimer = screen.getByRole('button', { name: 'Supprimer' }) as HTMLButtonElement
    expect(supprimer.disabled).toBe(true)
    expect(supprimer.title).toBe('Retirez d\'abord les autres membres de son équipe que son comptable en chef.')
  })

  it('le chef à confirmer, puis « Annuler » : la fenêtre suivante repart de la première confirmation, sans adresse', async () => {
    faux.cabinets = [UN_CABINET]
    faux.plafonds = [{ cabinet_id: 'c1', limite_ia_alerte_usd: null, limite_ia_blocage_usd: null }]
    faux.erreur = new FunctionsHttpError(new Response(JSON.stringify({ error: 'Confirmez.', chefAConfirmer: 'chef@cabinet-neuf.invalid' }), { status: 409, headers: { 'Content-Type': 'application/json' } }))
    await act(async () => { render(<SuperAdminPage />) })
    await act(async () => { screen.getByRole('button', { name: 'Supprimer' }).click() })
    await act(async () => { fireEvent.change(screen.getByLabelText('Tapez « Cabinet Vide » pour confirmer'), { target: { value: 'Cabinet Vide' } }) })
    await act(async () => { screen.getByRole('button', { name: 'Supprimer définitivement' }).click() })
    await act(async () => { screen.getByRole('button', { name: 'Annuler' }).click() })
    await act(async () => { screen.getByRole('button', { name: 'Supprimer' }).click() })
    expect(screen.getByRole('button', { name: 'Supprimer définitivement' })).toBeTruthy()
  })

  it('un refus rendu de la suppression laisse la fenêtre ouverte, sans relire la liste', async () => {
    faux.cabinets = [UN_CABINET]
    faux.plafonds = [{ cabinet_id: 'c1', limite_ia_alerte_usd: null, limite_ia_blocage_usd: null }]
    faux.refus = 'Ce cabinet a encore des dossiers.'
    await act(async () => { render(<SuperAdminPage />) })
    const avant = lecturesDesPlafonds()
    await act(async () => { screen.getByRole('button', { name: 'Supprimer' }).click() })
    await act(async () => { fireEvent.change(screen.getByLabelText('Tapez « Cabinet Vide » pour confirmer'), { target: { value: 'Cabinet Vide' } }) })
    await act(async () => { screen.getByRole('button', { name: 'Supprimer définitivement' }).click() })
    expect(screen.getByRole('button', { name: 'Supprimer définitivement' })).toBeTruthy()
    expect(screen.getByText('Ce cabinet a encore des dossiers.')).toBeTruthy()
    expect(lecturesDesPlafonds()).toBe(avant)
  })

  it('un logo resté dans le seau public après la suppression : la fenêtre se ferme, et l’avertissement de la fonction reste affiché', async () => {
    faux.cabinets = [UN_CABINET]
    faux.plafonds = [{ cabinet_id: 'c1', limite_ia_alerte_usd: null, limite_ia_blocage_usd: null }]
    const avertissement = 'Le cabinet est supprimé, mais 1 logo n\'a pas pu être retiré : un logo resté dans le seau public « cabinet-logos » reste accessible par son adresse.'
    faux.reponse = { ok: true, logos: { liste: 'lue', retires: 0, echecs: 1 }, avertissement }
    await act(async () => { render(<SuperAdminPage />) })
    await act(async () => { screen.getByRole('button', { name: 'Supprimer' }).click() })
    await act(async () => { fireEvent.change(screen.getByLabelText('Tapez « Cabinet Vide » pour confirmer'), { target: { value: 'Cabinet Vide' } }) })
    await act(async () => { screen.getByRole('button', { name: 'Supprimer définitivement' }).click() })
    expect(screen.queryByRole('button', { name: 'Supprimer définitivement' })).toBeNull()
    expect(screen.getByText(avertissement)).toBeTruthy()
  })

  it('une suppression sans rien de resté ne dit aucun avertissement', async () => {
    faux.cabinets = [UN_CABINET]
    faux.plafonds = [{ cabinet_id: 'c1', limite_ia_alerte_usd: null, limite_ia_blocage_usd: null }]
    faux.reponse = { ok: true, logos: { liste: 'lue', retires: 1, echecs: 0 } }
    await act(async () => { render(<SuperAdminPage />) })
    await act(async () => { screen.getByRole('button', { name: 'Supprimer' }).click() })
    await act(async () => { fireEvent.change(screen.getByLabelText('Tapez « Cabinet Vide » pour confirmer'), { target: { value: 'Cabinet Vide' } }) })
    await act(async () => { screen.getByRole('button', { name: 'Supprimer définitivement' }).click() })
    expect(screen.queryByText(/seau public/)).toBeNull()
  })

  it('un plafond que la base n’écrit pas (aucune ligne rendue) ne se dit pas enregistré : la fenêtre reste, et le dit', async () => {
    faux.cabinets = [UN_CABINET]
    faux.plafonds = [{ cabinet_id: 'c1', limite_ia_alerte_usd: null, limite_ia_blocage_usd: null }]
    faux.ligneRendue = null
    await act(async () => { render(<SuperAdminPage />) })
    await act(async () => { screen.getByRole('button', { name: 'Plafond IA' }).click() })
    await act(async () => { fireEvent.change(screen.getByLabelText('Seuil d\'alerte (USD)'), { target: { value: '10' } }) })
    await act(async () => { screen.getByRole('button', { name: 'Enregistrer' }).click() })
    expect(faux.misesAJour).toHaveLength(1)
    expect(screen.getByText(/n’a pas été enregistré/)).toBeTruthy()
    expect(screen.getByRole('heading', { name: /Plafond IA — Cabinet Vide/ })).toBeTruthy()
  })
})
