import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AssistantDossier, { BoutonAssistant } from './AssistantDossier'
import { EmplacementPanneauDroit, FournisseurPanneauDroit } from '../../components/PanneauDroit'
import { FERMETURE_RETENUE_PENDANT_LA_REPONSE } from '../../lib/assistantDuNavigateur'
import { DELAI_DU_RETOUR_DE_LA_BULLE_MS } from '../../lib/bulleAuDefilement'

// L'assistant dans le panneau de droite (voir AssistantDossier, AssistantTab). Ce qui le ferait
// mentir : un bouton qui s'enfonce sans que rien ne s'ouvre, une bulle mobile qui n'ouvre pas le même
// volet, et surtout — le panneau restant ouvert d'un dossier à l'autre — la conversation d'un dossier
// affichée sous un autre, par un fil resté sélectionné ou par une lecture plus lente arrivée en
// dernier. Le message suivant partirait alors dans le fil d'un autre client.

interface Ligne {
  id: string
  conversation_id: string
  role: 'user' | 'assistant'
  texte: string
  outils_utilises: string[] | null
  created_at: string
}

const faux = vi.hoisted(() => ({
  historiques: {} as Record<string, Ligne[]>,
  // Lecture retenue jusqu'à ce que le test la relâche : c'est ce qui fait arriver une lecture APRÈS
  // une autre partie plus tard.
  retenues: {} as Record<string, Promise<void>>,
  muetApres: null as number | null,
  inserts: [] as Record<string, unknown>[],
  retraits: [] as string[],
  appels: [] as { nom: string; body: Record<string, unknown> }[],
  // La réponse de l'assistant attend `porteAssistant` quand le test la pose — la fenêtre pendant laquelle un second
  // envoi arrive — et porte `refusAssistant` quand il y en a un (le blocage par le plafond du cabinet, par exemple).
  porteAssistant: null as Promise<void> | null,
  refusAssistant: null as string | null,
  // Les deux états du drapeau de la consommation (ASSIST-Q1), joués par un accesseur ; et la réponse que la fonction marque
  // quand elle n'a pas pu noter sa consommation.
  tenue: false,
  nonNotee: false,
  // L'erreur que `invoke` rend (un statut non-2xx, une connexion perdue), et le corps rendu à la place de la réponse ordinaire.
  erreurAssistant: null as unknown,
  donneesAssistant: undefined as unknown,
  alerteCout: false,
}))

vi.mock('../../lib/consommationDeLAssistant', async (importOriginal) => {
  const reel = await importOriginal<typeof import('../../lib/consommationDeLAssistant')>()
  return { ...reel, get CONSOMMATION_TENUE_PAR_LA_FONCTION() { return faux.tenue } }
})

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      if (table !== 'agent_conversations') throw new Error(`table inattendue : ${table}`)
      let dossier = ''
      let debut = 0
      let fin = Number.MAX_SAFE_INTEGER
      const chaine: Record<string, unknown> = {}
      Object.assign(chaine, {
        select: () => chaine,
        eq: (colonne: string, valeur: string) => { if (colonne === 'dossier_id') dossier = valeur; return chaine },
        order: () => chaine,
        range: (d: number, f: number) => { debut = d; fin = f; return chaine },
        insert: (ligne: Record<string, unknown>) => { faux.inserts.push(ligne); return Promise.resolve({ error: null }) },
        // Comme la base : le retrait d'un fil compte ses lignes, et un fil déjà parti n'en compte plus aucune.
        delete: () => {
          const filtres: Record<string, string> = {}
          const retrait: Record<string, unknown> = {}
          Object.assign(retrait, {
            eq: (colonne: string, valeur: string) => { filtres[colonne] = valeur; return retrait },
            then: (suite: (r: unknown) => unknown) => {
              faux.retraits.push(filtres.conversation_id)
              const avant = faux.historiques[filtres.dossier_id] ?? []
              const restent = avant.filter((l) => l.conversation_id !== filtres.conversation_id)
              faux.historiques[filtres.dossier_id] = restent
              return Promise.resolve({ data: null, error: null, count: avant.length - restent.length }).then(suite)
            },
          })
          return retrait
        },
        then: (suite: (r: unknown) => unknown) => {
          const lignes = faux.historiques[dossier] ?? []
          const servies = faux.muetApres === null ? lignes : lignes.slice(0, faux.muetApres)
          return (faux.retenues[dossier] ?? Promise.resolve())
            .then(() => ({ data: servies.slice(debut, fin + 1), error: null, count: lignes.length }))
            .then(suite)
        },
      })
      return chaine
    },
    functions: {
      invoke: async (nom: string, { body }: { body: Record<string, unknown> }) => {
        faux.appels.push({ nom, body })
        await faux.porteAssistant
        if (faux.refusAssistant) return { data: { error: faux.refusAssistant }, error: null }
        if (faux.erreurAssistant) return { data: null, error: faux.erreurAssistant }
        if (faux.donneesAssistant !== undefined) return { data: faux.donneesAssistant, error: null }
        return {
          data: {
            reponse: 'Réponse de l’assistant', outils_utilises: ['lister_pieces'], usage: { tokens_entree: 10, tokens_sortie: 5 },
            ...(faux.nonNotee ? { consommation_non_notee: true } : {}),
            ...(faux.alerteCout ? { alerte_cout: true, cout_mois_usd: 41.5, limite_alerte_usd: 40 } : {}),
          },
          error: null,
        }
      },
    },
  },
}))

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ session: { user: { id: 'u1' } } }),
}))

function ligne(dossier: string, conversation: string, texte: string, minute: number): Ligne {
  return {
    id: `${dossier}-${minute}`, conversation_id: conversation, role: 'user', texte, outils_utilises: null,
    created_at: `2026-09-20T10:${String(minute).padStart(2, '0')}:00Z`,
  }
}

function Page({ dossierId, dossierNom }: { dossierId: string; dossierNom: string }) {
  return (
    <FournisseurPanneauDroit>
      <main>
        <BoutonAssistant />
        <AssistantDossier dossierId={dossierId} dossierNom={dossierNom} />
      </main>
      <EmplacementPanneauDroit />
    </FournisseurPanneauDroit>
  )
}

const volet = () => screen.getByRole('complementary', { name: 'Panneau contextuel' })
const boutonEntete = () => screen.getByRole('button', { name: 'Assistant' })

beforeEach(() => {
  faux.historiques = {
    dA: [ligne('dA', 'fil-A', 'Question du dossier A', 1)],
    dB: [ligne('dB', 'fil-B-ancien', 'Ancienne question B', 2), ligne('dB', 'fil-B', 'Question du dossier B', 3)],
  }
  faux.retenues = {}
  faux.muetApres = null
  faux.inserts = []
  faux.retraits = []
  faux.appels = []
  faux.porteAssistant = null
  faux.refusAssistant = null
  faux.tenue = false
  faux.nonNotee = false
  faux.erreurAssistant = null
  faux.donneesAssistant = undefined
  faux.alerteCout = false
})

describe('Assistant — dans le panneau de droite', () => {
  it('le bouton de l’en-tête l’ouvre DANS le volet, s’enfonce, et le referme', async () => {
    render(<Page dossierId="dA" dossierNom="Dossier A" />)
    expect(boutonEntete().getAttribute('aria-pressed')).toBe('false')
    expect(volet().childElementCount).toBe(0)

    await act(async () => { fireEvent.click(boutonEntete()) })
    expect(within(volet()).getByRole('heading', { name: 'Assistant' })).toBeTruthy()
    expect(within(volet()).getByText('Dossier A')).toBeTruthy()
    expect(await within(volet()).findByText('Question du dossier A')).toBeTruthy()
    expect(boutonEntete().getAttribute('aria-pressed')).toBe('true')

    await act(async () => { fireEvent.click(boutonEntete()) })
    expect(volet().childElementCount).toBe(0)
    expect(boutonEntete().getAttribute('aria-pressed')).toBe('false')
  })

  it('la croix du volet le referme et relâche le bouton de l’en-tête', async () => {
    render(<Page dossierId="dA" dossierNom="Dossier A" />)
    await act(async () => { fireEvent.click(boutonEntete()) })
    await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: 'Fermer le panneau' })) })
    expect(volet().childElementCount).toBe(0)
    expect(boutonEntete().getAttribute('aria-pressed')).toBe('false')
  })

  it('la bulle mobile ouvre le MÊME volet que le bouton de l’en-tête', async () => {
    render(<Page dossierId="dA" dossierNom="Dossier A" />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: "Ouvrir l'assistant" })) })
    expect(within(volet()).getByRole('heading', { name: 'Assistant' })).toBeTruthy()
    const bulle = screen.getByRole('button', { name: "Fermer l'assistant" })
    expect(bulle.getAttribute('aria-expanded')).toBe('true')
    expect(boutonEntete().getAttribute('aria-pressed')).toBe('true')
  })

  // ASSIST-BULLE-Q1 (B), 20/12/2026 : la bulle s'efface pendant un défilement — de la page ou d'un conteneur — et revient à
  // l'arrêt ; l'assistant ouvert, elle reste, c'est elle qui le ferme.
  it('la bulle s’efface pendant le défilement et revient à l’arrêt ; ouverte, elle reste', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      render(<Page dossierId="dA" dossierNom="Dossier A" />)
      const bulle = () => screen.getByRole('button', { name: /l'assistant$/ })
      expect(bulle().classList.contains('masquee')).toBe(false)
      act(() => { fireEvent.scroll(document.body) })
      expect(bulle().classList.contains('masquee')).toBe(true)
      act(() => { vi.advanceTimersByTime(DELAI_DU_RETOUR_DE_LA_BULLE_MS) })
      expect(bulle().classList.contains('masquee')).toBe(false)
      await act(async () => { fireEvent.click(bulle()) })
      act(() => { fireEvent.scroll(window) })
      expect(screen.getByRole('button', { name: "Fermer l'assistant" }).classList.contains('masquee')).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('d’un dossier à l’autre, volet ouvert : le fil le plus récent du NOUVEAU dossier, rien de l’ancien', async () => {
    const { rerender } = render(<Page dossierId="dA" dossierNom="Dossier A" />)
    await act(async () => { fireEvent.click(boutonEntete()) })
    expect(await within(volet()).findByText('Question du dossier A')).toBeTruthy()

    await act(async () => { rerender(<Page dossierId="dB" dossierNom="Dossier B" />) })
    expect(await within(volet()).findByText('Question du dossier B')).toBeTruthy()
    expect(within(volet()).queryByText('Question du dossier A')).toBeNull()
    expect(within(volet()).getByText('Dossier B')).toBeTruthy()
  })

  it('une lecture de l’ancien dossier arrivée APRÈS celle du nouveau ne la remplace pas', async () => {
    let relacherA: () => void = () => {}
    faux.retenues.dA = new Promise<void>((resolve) => { relacherA = resolve })
    const { rerender } = render(<Page dossierId="dA" dossierNom="Dossier A" />)
    await act(async () => { fireEvent.click(boutonEntete()) })

    await act(async () => { rerender(<Page dossierId="dB" dossierNom="Dossier B" />) })
    expect(await within(volet()).findByText('Question du dossier B')).toBeTruthy()

    await act(async () => { relacherA() })
    expect(within(volet()).getByText('Question du dossier B')).toBeTruthy()
    expect(within(volet()).queryByText('Question du dossier A')).toBeNull()
  })

  it('envoyer une question l’adresse à l’assistant avec le fil affiché, et montre la réponse', async () => {
    render(<Page dossierId="dA" dossierNom="Dossier A" />)
    await act(async () => { fireEvent.click(boutonEntete()) })
    await within(volet()).findByText('Question du dossier A')

    const zone = within(volet()).getByRole('textbox', { name: 'Question' })
    expect((within(volet()).getByRole('button', { name: 'Envoyer' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(zone, { target: { value: 'Et la TVA ?' } })
    await act(async () => { fireEvent.keyDown(zone, { key: 'Enter' }) })

    expect(await within(volet()).findByText('Réponse de l’assistant')).toBeTruthy()
    expect(faux.appels).toHaveLength(1)
    expect(faux.appels[0].nom).toBe('agent-comptable')
    expect(faux.appels[0].body).toEqual({
      dossierId: 'dA', message: 'Et la TVA ?', historique: [{ role: 'user', texte: 'Question du dossier A' }],
    })
    expect(faux.inserts.map((i) => [i.role, i.conversation_id, i.dossier_id])).toEqual([
      ['user', 'fil-A', 'dA'],
      ['assistant', 'fil-A', 'dA'],
    ])
  })

  it('un historique lu en partie le dit dans le volet', async () => {
    faux.muetApres = 0
    render(<Page dossierId="dA" dossierNom="Dossier A" />)
    await act(async () => { fireEvent.click(boutonEntete()) })
    expect(await within(volet()).findByText(/L’historique des échanges n'a pas pu être lu en entier/)).toBeTruthy()
  })
})

// LE JOURNAL DE CONSOMMATION QUE LA FONCTION TIENT (ASSIST-Q1). Drapeau baissé, l'écran recopie dans `agent_conversations` les
// tokens que la réponse lui rend — le compteur d'hier, que le plafond somme ; levé, il n'en recopie plus aucun : le plafond ne lit
// que le journal de la fonction. Et la réponse que la fonction marque « non notée » se dit sous elle, dans les deux états.
describe('Assistant — la consommation de la réponse', () => {
  async function poser() {
    render(<Page dossierId="dA" dossierNom="Dossier A" />)
    await act(async () => { fireEvent.click(boutonEntete()) })
    await within(volet()).findByText('Question du dossier A')
    const zone = within(volet()).getByRole('textbox', { name: 'Question' })
    fireEvent.change(zone, { target: { value: 'Et la TVA ?' } })
    await act(async () => { fireEvent.keyDown(zone, { key: 'Enter' }) })
    await within(volet()).findByText('Réponse de l’assistant')
    return faux.inserts.find((i) => i.role === 'assistant')!
  }

  it('drapeau baissé : la réponse recopie ses tokens, comme hier', async () => {
    const ligneAssistant = await poser()
    expect([ligneAssistant.tokens_entree, ligneAssistant.tokens_sortie]).toEqual([10, 5])
  })

  it('drapeau levé : la réponse ne recopie plus aucun token', async () => {
    faux.tenue = true
    const ligneAssistant = await poser()
    expect([ligneAssistant.tokens_entree, ligneAssistant.tokens_sortie]).toEqual([null, null])
    expect(faux.inserts.every((i) => i.tokens_entree === null && i.tokens_sortie === null)).toBe(true)
  })

  it('la réponse dont la consommation n’a pas été notée le dit sous elle, et la suivante l’efface', async () => {
    faux.nonNotee = true
    await poser()
    expect(within(volet()).getByText(/La consommation de cette réponse n’a pas pu être notée par le serveur/)).toBeTruthy()
    faux.nonNotee = false
    const zone = within(volet()).getByRole('textbox', { name: 'Question' })
    fireEvent.change(zone, { target: { value: 'Et ensuite ?' } })
    await act(async () => { fireEvent.keyDown(zone, { key: 'Enter' }) })
    expect(within(volet()).queryByText(/La consommation de cette réponse n’a pas pu être notée/)).toBeNull()
  })

  it('sans la marque, rien n’est dit', async () => {
    await poser()
    expect(within(volet()).queryByText(/n’a pas pu être notée/)).toBeNull()
  })
})

// L'ENVOI D'UNE QUESTION NE SE PROTÉGEAIT QUE PAR UN ÉTAT (09/10/2026). `if (… loading …) return` lisait `loading` dans la
// fermeture du rendu : deux « Entrée » du même rendu le voyaient tous deux à `false`, et la question partait deux fois —
// deux appels au modèle FACTURÉS, deux lignes « user » et deux réponses comptées dans le plafond du cabinet. Le cas à TROIS
// envois est le seul à distinguer un verrou posé dans le `try`.
describe('Assistant — le verrou de l’envoi d’une question', () => {
  const versLAssistant = () => faux.appels.filter((a) => a.nom === 'agent-comptable')
  function retenirLaReponse(): () => Promise<void> {
    let ouvrir = () => {}
    faux.porteAssistant = new Promise<void>((resolve) => { ouvrir = resolve })
    return async () => {
      faux.porteAssistant = null
      await act(async () => { ouvrir() })
    }
  }
  async function zoneDeSaisie() {
    render(<Page dossierId="dA" dossierNom="Dossier A" />)
    await act(async () => { fireEvent.click(boutonEntete()) })
    await within(volet()).findByText('Question du dossier A')
    const zone = within(volet()).getByRole('textbox', { name: 'Question' })
    fireEvent.change(zone, { target: { value: 'Et la TVA ?' } })
    return zone
  }

  it('ne pose la question qu’une fois quand « Entrée » part deux fois dans le même rendu', async () => {
    const zone = await zoneDeSaisie()
    const liberer = retenirLaReponse()

    await act(async () => {
      fireEvent.keyDown(zone, { key: 'Enter' })
      fireEvent.keyDown(zone, { key: 'Enter' })
    })

    expect(versLAssistant()).toHaveLength(1)
    expect(faux.inserts.filter((i) => i.role === 'user')).toHaveLength(1)
    expect((zone as HTMLTextAreaElement).disabled).toBe(true)
    await liberer()
    expect(within(volet()).getAllByText('Réponse de l’assistant')).toHaveLength(1)
    expect(faux.inserts.filter((i) => i.role === 'assistant')).toHaveLength(1)
  })

  // ASSIST4-Q1 (A), 14/12/2026 : fermer le volet pendant la réponse le démontait, et la réponse n'y paraissait plus. La garde du
  // panneau retient la fermeture, le dit, et la relâche au retour de la réponse.
  it('pendant la réponse, le volet ne se ferme pas et le dit ; il se ferme une fois la réponse revenue', async () => {
    const zone = await zoneDeSaisie()
    const liberer = retenirLaReponse()
    await act(async () => { fireEvent.keyDown(zone, { key: 'Enter' }) })
    await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: 'Fermer le panneau' })) })
    expect(within(volet()).getByText(FERMETURE_RETENUE_PENDANT_LA_REPONSE)).toBeTruthy()
    await act(async () => { fireEvent.click(boutonEntete()) })
    expect(within(volet()).getByRole('textbox', { name: 'Question' })).toBeTruthy()
    await liberer()
    expect(within(volet()).getAllByText('Réponse de l’assistant')).toHaveLength(1)
    expect(within(volet()).queryByText(FERMETURE_RETENUE_PENDANT_LA_REPONSE)).toBeNull()
    await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: 'Fermer le panneau' })) })
    expect(screen.queryByRole('textbox', { name: 'Question' })).toBeNull()
  })

  it('trois soumissions du même rendu ne la posent qu’une fois', async () => {
    const zone = await zoneDeSaisie()
    const formulaire = zone.closest('form')!
    const liberer = retenirLaReponse()

    await act(async () => { for (let i = 0; i < 3; i++) fireEvent.submit(formulaire) })

    expect(versLAssistant()).toHaveLength(1)
    await liberer()
  })

  it('relâche le verrou sur un refus, et le dit', async () => {
    faux.refusAssistant = 'Plafond de l’assistant atteint pour ce mois.'
    const zone = await zoneDeSaisie()

    await act(async () => { fireEvent.keyDown(zone, { key: 'Enter' }) })
    expect(within(volet()).getByText('Plafond de l’assistant atteint pour ce mois.')).toBeTruthy()
    fireEvent.change(zone, { target: { value: 'Et maintenant ?' } })
    await act(async () => { fireEvent.keyDown(zone, { key: 'Enter' }) })

    expect(versLAssistant()).toHaveLength(2)
  })
})

// LA RELECTURE ADVERSE DU 12/12/2026 : l'assistant montré en démonstration. Ce que le cabinet lit d'un refus, ce que l'écran
// envoie, ce qu'il interprète d'une réponse, et où il rend la main.
describe('Assistant — relecture adverse : refus, bornes, rendu, focus', () => {
  async function ouvrir(dossierId = 'dA') {
    const rendu = render(<Page dossierId={dossierId} dossierNom={`Dossier ${dossierId}`} />)
    await act(async () => { fireEvent.click(boutonEntete()) })
    await within(volet()).findByText(dossierId === 'dA' ? 'Question du dossier A' : 'Question du dossier B')
    return rendu
  }
  async function poser(texte = 'Et la TVA ?') {
    const zone = within(volet()).getByRole('textbox', { name: 'Question' })
    fireEvent.change(zone, { target: { value: texte } })
    await act(async () => { fireEvent.keyDown(zone, { key: 'Enter' }) })
    return zone as HTMLTextAreaElement
  }

  it('SÉCURITÉ : une réponse faite de HTML ou d’un lien `javascript:` s’affiche en texte, jamais interprétée', async () => {
    const piege = '<img src=x onerror="window.__xss=1"> [cliquer](javascript:alert(1)) <a href="javascript:alert(2)">ici</a>'
    faux.donneesAssistant = { reponse: piege, outils_utilises: ['<b>gras</b>'] }
    await ouvrir()
    await poser()
    expect(await within(volet()).findByText(piege)).toBeTruthy()
    expect(volet().querySelector('img, a, b, script')).toBeNull()
    expect((window as unknown as { __xss?: number }).__xss).toBeUndefined()
  })

  it('une réponse longue (10 000 caractères, tableau, liste, code) se montre entière, en texte', async () => {
    const longue = `| Compte | Solde |\n|---|---|\n| 6251 | 1 200 |\n\n- un\n- deux\n\n\`\`\`\nselect 1;\n\`\`\`\n${'x'.repeat(10_000)}`
    faux.donneesAssistant = { reponse: longue }
    await ouvrir()
    await poser()
    const bloc = await within(volet()).findByText((_, el) => el?.textContent === longue && !el.classList.contains('assistant-message-reponse'))
    expect(bloc.parentElement?.classList.contains('assistant-message-reponse')).toBe(true)
  })

  it('un 401 de la passerelle (jeton expiré, sans phrase) dit la session expirée, pas l’anglais du client', async () => {
    faux.erreurAssistant = new FunctionsHttpError(new Response('{"code":401,"message":"Invalid JWT"}', { status: 401 }))
    await ouvrir()
    await poser()
    expect(await within(volet()).findByText('Votre session a expiré : reconnectez-vous, puis reposez la question.')).toBeTruthy()
    expect(within(volet()).queryByText(/non-2xx/)).toBeNull()
  })

  it('le refus d’un plafond atteint (402) dit la phrase de la fonction, dans une alerte', async () => {
    const phrase = 'Plafond mensuel d’usage de l’agent atteint pour ce cabinet.'
    faux.erreurAssistant = new FunctionsHttpError(new Response(JSON.stringify({ error: phrase }), { status: 402 }))
    await ouvrir()
    await poser()
    expect((await within(volet()).findByRole('alert')).textContent).toBe(phrase)
  })

  it('une connexion perdue se dit en français, et dit que la question a pu compter au plafond', async () => {
    faux.erreurAssistant = new FunctionsFetchError(new TypeError('Failed to fetch'))
    await ouvrir()
    await poser()
    const alerte = await within(volet()).findByText(/L’assistant n’a pas pu être joint/)
    expect(alerte.textContent).toMatch(/a pu compter au plafond mensuel du cabinet/)
    expect(alerte.textContent).not.toMatch(/fetch/i)
  })

  it('la plateforme qui coupe la fonction (546) dit son délai, et que la question a déjà compté au plafond', async () => {
    faux.erreurAssistant = new FunctionsHttpError(new Response('{"code":"WORKER_LIMIT","message":"Function exceeded the wall clock limit"}', { status: 546 }))
    await ouvrir()
    await poser()
    const alerte = await within(volet()).findByText(/n’a pas répondu dans le délai de la plateforme/)
    expect(alerte.textContent).toMatch(/compte au plafond mensuel du cabinet/)
    expect(alerte.textContent).not.toMatch(/WORKER_LIMIT|wall clock/)
  })

  it('une réponse vide, ou qui n’est pas un texte, se dit sans faire tomber le volet', async () => {
    faux.donneesAssistant = { reponse: '   ' }
    await ouvrir()
    await poser()
    expect(await within(volet()).findByText('L’assistant n’a rendu aucune réponse : reposez la question.')).toBeTruthy()

    faux.donneesAssistant = { reponse: { texte: 'objet' }, outils_utilises: 'pas une liste' }
    await poser('Encore ?')
    expect(within(volet()).getByRole('heading', { name: 'Assistant' })).toBeTruthy()
    expect(await within(volet()).findByText('L’assistant n’a rendu aucune réponse : reposez la question.')).toBeTruthy()
    expect(faux.inserts.filter((i) => i.role === 'assistant')).toHaveLength(0)
  })

  it('une question plus longue que ce que la fonction lit se refuse avant le clic, et rien ne part', async () => {
    await ouvrir()
    const zone = within(volet()).getByRole('textbox', { name: 'Question' })
    fireEvent.change(zone, { target: { value: 'a'.repeat(20_000) } })
    expect(within(volet()).getByText(/Votre question compte 20\s000 caractères/)).toBeTruthy()
    expect((within(volet()).getByRole('button', { name: 'Envoyer' }) as HTMLButtonElement).disabled).toBe(true)
    await act(async () => { fireEvent.keyDown(zone, { key: 'Enter' }); fireEvent.submit(zone.closest('form')!) })
    expect(faux.appels).toHaveLength(0)
    expect(faux.inserts).toHaveLength(0)
  })

  it('le fil envoyé est borné à ce que la fonction lit : vingt tours, 4 000 caractères chacun', async () => {
    faux.historiques.dA = Array.from({ length: 30 }, (_, i) => ({
      ...ligne('dA', 'fil-A', `${i}:${'y'.repeat(6_000)}`, i), id: `dA-${i}`, role: i % 2 === 0 ? 'user' as const : 'assistant' as const,
    }))
    render(<Page dossierId="dA" dossierNom="Dossier A" />)
    await act(async () => { fireEvent.click(boutonEntete()) })
    await within(volet()).findByText((t) => t.startsWith('29:'))
    await poser()
    const historique = faux.appels[0].body.historique as { texte: string }[]
    expect(historique).toHaveLength(20)
    expect(historique[0].texte.startsWith('10:')).toBe(true)
    expect(historique.every((t) => t.texte.length === 4000)).toBe(true)
  })

  it('la réponse tardive d’un dossier quitté n’entre pas dans le nouveau, et s’écrit dans le sien', async () => {
    let ouvrirLaPorte = () => {}
    faux.porteAssistant = new Promise<void>((resolve) => { ouvrirLaPorte = resolve })
    const { rerender } = await ouvrir('dA')
    await poser()
    await act(async () => { rerender(<Page dossierId="dB" dossierNom="Dossier dB" />) })
    await within(volet()).findByText('Question du dossier B')
    await act(async () => { ouvrirLaPorte() })
    expect(within(volet()).queryByText('Réponse de l’assistant')).toBeNull()
    expect(within(volet()).queryByText('Et la TVA ?')).toBeNull()
    await waitFor(() => expect(faux.inserts.filter((i) => i.role === 'assistant')).toHaveLength(1))
    expect(faux.inserts.map((i) => i.dossier_id)).toEqual(['dA', 'dA'])
    // Le nouveau dossier pose sa question sans attendre l'ancienne.
    await poser('Et pour B ?')
    expect(faux.appels[faux.appels.length - 1].body.dossierId).toBe('dB')
  })

  it('après la réponse, le focus revient au champ de la question', async () => {
    await ouvrir()
    const zone = await poser()
    await within(volet()).findByText('Réponse de l’assistant')
    await waitFor(() => expect(document.activeElement).toBe(zone))
  })

  it('le seuil d’alerte ne renvoie pas le cabinet à un écran qu’il n’a pas', async () => {
    faux.alerteCout = true
    await ouvrir()
    await poser()
    const note = await within(volet()).findByText(/Seuil d'alerte du cabinet atteint/)
    expect(note.textContent).not.toMatch(/Comptes master/)
    expect(note.textContent).toMatch(/éditeur de l’application/)
  })

  it('l’erreur d’une question ne reste pas sous un autre fil choisi dans le menu', async () => {
    faux.refusAssistant = 'Dossier introuvable.'
    await ouvrir('dB')
    await poser()
    expect(within(volet()).getByText('Dossier introuvable.')).toBeTruthy()
    await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: /Conversations/ })) })
    await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: /Ancienne question B/ })) })
    expect(within(volet()).queryByText('Dossier introuvable.')).toBeNull()
  })

  it('deux clics du même rendu sur « Supprimer cette conversation » ne la retirent qu’une fois, sans dire un refus', async () => {
    // Le retrait compte ses lignes : sans verrou, le second envoi n'en trouvait plus aucune, et l'écran disait « n'a pas pu
    // être supprimée … Elle est toujours lisible par le cabinet » d'une conversation bien partie (relecture du 12/12/2026).
    const alertes: string[] = []
    vi.stubGlobal('confirm', () => true)
    vi.stubGlobal('alert', (m: string) => { alertes.push(m) })
    try {
      render(<Page dossierId="dB" dossierNom="Dossier B" />)
      await act(async () => { fireEvent.click(boutonEntete()) })
      await within(volet()).findByText('Question du dossier B')
      await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: /Conversations/ })) })
      const croix = within(volet()).getAllByRole('button', { name: 'Supprimer cette conversation' })[1]
      await act(async () => { fireEvent.click(croix); fireEvent.click(croix) })

      expect(alertes).toEqual([])
      expect(faux.retraits).toEqual(['fil-B-ancien'])
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

// RELECTURE ADVERSE DU CÂBLAGE (12/12/2026, lot 78) : une question part, et pendant les deux minutes qu'elle peut attendre, le
// cabinet change de fil, supprime celui de la question, ou l'historique n'a été lu qu'en partie.
describe('Assistant — relecture adverse du câblage : le fil de la question en attente', () => {
  function retenir(): () => Promise<void> {
    let ouvrirLaPorte = () => {}
    faux.porteAssistant = new Promise<void>((resolve) => { ouvrirLaPorte = resolve })
    return async () => {
      faux.porteAssistant = null
      await act(async () => { ouvrirLaPorte() })
    }
  }
  async function ouvrirB() {
    render(<Page dossierId="dB" dossierNom="Dossier B" />)
    await act(async () => { fireEvent.click(boutonEntete()) })
    await within(volet()).findByText('Question du dossier B')
  }
  async function poser(texte = 'Et la TVA ?') {
    const zone = within(volet()).getByRole('textbox', { name: 'Question' })
    fireEvent.change(zone, { target: { value: texte } })
    await act(async () => { fireEvent.keyDown(zone, { key: 'Enter' }) })
  }
  async function choisirLeFil(nom: RegExp) {
    await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: /Conversations/ })) })
    await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: nom })) })
  }

  it('le refus d’une question arrivé sous un autre fil ne s’y dit pas, ni « réfléchit », et se retrouve dans le sien', async () => {
    const relacher = retenir()
    faux.refusAssistant = 'Dossier introuvable.'
    await ouvrirB()
    await poser()
    await choisirLeFil(/Ancienne question B/)
    expect(within(volet()).queryByText('L\'assistant réfléchit…')).toBeNull()
    await relacher()
    expect(within(volet()).queryByText('Dossier introuvable.')).toBeNull()
    await choisirLeFil(/Question du dossier B/)
    expect(within(volet()).getByText('Dossier introuvable.')).toBeTruthy()
  })

  it('la conversation dont la question attend sa réponse ne se supprime pas : le dit, et rien ne la ressuscite', async () => {
    const alertes: string[] = []
    let confirmations = 0
    vi.stubGlobal('confirm', () => { confirmations++; return true })
    vi.stubGlobal('alert', (m: string) => { alertes.push(m) })
    try {
      const relacher = retenir()
      await ouvrirB()
      await poser()
      await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: /Conversations/ })) })
      // Le plus récent d'abord : fil-B, celui de la question.
      const croix = within(volet()).getAllByRole('button', { name: 'Supprimer cette conversation' })[0]
      await act(async () => { fireEvent.click(croix) })
      expect(faux.retraits).toEqual([])
      expect(confirmations).toBe(0)
      expect(alertes).toHaveLength(1)
      expect(alertes[0]).toMatch(/attend encore sa réponse/)
      await relacher()
      // La réponse s'écrit dans un fil qui existe toujours.
      await waitFor(() => expect(faux.inserts.filter((i) => i.role === 'assistant')).toHaveLength(1))
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('un historique lu en partie ouvre un fil neuf, et ne pose pas de question dans un fil dont la fin peut manquer', async () => {
    faux.muetApres = 1
    render(<Page dossierId="dB" dossierNom="Dossier B" />)
    await act(async () => { fireEvent.click(boutonEntete()) })
    const bandeau = await within(volet()).findByText(/L’historique des échanges n'a pas pu être lu en entier/)
    // Lu dans l'ordre des dates : ce qui manque, ce sont les DERNIERS échanges, et rien d'autre ne se calcule de cette liste ici.
    expect(bandeau.textContent).not.toMatch(/premiers échanges|coût du mois/)
    expect(bandeau.textContent).toMatch(/derniers échanges/)
    // Le fil ouvert est neuf : le dernier fil LU n'est pas le plus récent.
    expect(within(volet()).queryByText('Ancienne question B')).toBeNull()
    await choisirLeFil(/Ancienne question B/)
    await poser()
    expect(faux.appels).toHaveLength(0)
    expect(faux.inserts).toHaveLength(0)
    expect((within(volet()).getByRole('button', { name: 'Envoyer' }) as HTMLButtonElement).disabled).toBe(true)
    expect(within(volet()).getByText(/n’a peut-être pas été lue jusqu’à sa fin/)).toBeTruthy()
    // Un fil neuf n'a rien à perdre : la question y part, sans historique.
    await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: /Conversations/ })) })
    await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: /Nouvelle conversation/ })) })
    await poser()
    expect(faux.appels).toHaveLength(1)
    expect(faux.appels[0].body.historique).toEqual([])
  })

  it('avant que l’historique soit lu, « Envoyer » ne s’offre pas (la question partirait sans fil, ou pas du tout, sans un mot)', async () => {
    let lacher = () => {}
    faux.retenues.dA = new Promise<void>((resolve) => { lacher = resolve })
    render(<Page dossierId="dA" dossierNom="Dossier A" />)
    await act(async () => { fireEvent.click(boutonEntete()) })
    const zone = within(volet()).getByRole('textbox', { name: 'Question' })
    fireEvent.change(zone, { target: { value: 'Et la TVA ?' } })
    expect((within(volet()).getByRole('button', { name: 'Envoyer' }) as HTMLButtonElement).disabled).toBe(true)
    await act(async () => { lacher() })
    await within(volet()).findByText('Question du dossier A')
    expect((within(volet()).getByRole('button', { name: 'Envoyer' }) as HTMLButtonElement).disabled).toBe(false)
  })

  // assistant-ecran#1 : par Entrée, la question partait pendant la lecture, facturée et écrite, puis le retour de la lecture
  // l'effaçait de l'écran — et sa réponse avec elle.
  it('avant que l’historique soit lu, « Nouvelle conversation » puis Entrée n’envoie rien', async () => {
    let lacher = () => {}
    faux.retenues.dA = new Promise<void>((resolve) => { lacher = resolve })
    render(<Page dossierId="dA" dossierNom="Dossier A" />)
    await act(async () => { fireEvent.click(boutonEntete()) })
    await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: /Conversations/ })) })
    await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: /Nouvelle conversation/ })) })
    const zone = within(volet()).getByRole('textbox', { name: 'Question' }) as HTMLTextAreaElement
    fireEvent.change(zone, { target: { value: 'Et la TVA ?' } })
    await act(async () => { fireEvent.keyDown(zone, { key: 'Enter' }) })
    expect(faux.appels).toHaveLength(0)
    expect(faux.inserts).toHaveLength(0)
    await act(async () => { lacher() })
    expect((within(volet()).getByRole('textbox', { name: 'Question' }) as HTMLTextAreaElement).value).toBe('Et la TVA ?')
  })
})
