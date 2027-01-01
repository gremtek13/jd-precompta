import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Layout from '../components/Layout'
import ClientInformations, { INFORMATIONS_PEUT_ETRE_ENREGISTREES } from './ClientInformations'

// Un client suivi pour plusieurs sociétés change de société par le sélecteur de la coque, SANS
// quitter l'écran : même route, autre dossier. L'écran monté dans la vraie coque, parce que c'est elle
// qui décide s'il repart de zéro — rien dans l'écran lui-même ne peut le voir.
//
// Deux façons dont les réponses d'une société finissaient dans l'autre, et « Enregistrer » les y
// écrivait (l'enregistrement porte TOUS les champs, voir lib/informationsDossier.ts) :
// — sans course : une société qui n'a encore rien répondu ne remet pas le formulaire à zéro, il garde
//   celles de la société précédente ;
// — avec course : la lecture de la société précédente, plus lente, arrive APRÈS celle de la nouvelle.

const faux = vi.hoisted(() => ({
  informations: {} as Record<string, Record<string, unknown> | null>,
  retenues: {} as Record<string, Promise<void>>,
  refus: null as string | null,
  // Le refus d'une insertion (le message et le code de la base), nul quand elle passe.
  refusEcriture: null as { message: string; code?: string } | null,
  enregistrements: [] as Record<string, unknown>[],
  // accueil-ventes-client#1 : l'insertion écrit la ligne, puis sa réponse se perd.
  ecritAvantDeCouper: false,
  misesAJour: [] as { id: string; modification: Record<string, unknown> }[],
}))

// Le sélecteur de société écrit dans l'authentification : le double retient la société active et
// prévient les écrans abonnés, comme le vrai contexte le ferait.
const auth = vi.hoisted(() => ({ dossierActifId: 'a', abonnes: new Set<() => void>() }))

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: () => {
      let dossierId = ''
      let miseAJour: { id: string; modification: Record<string, unknown> } | null = null
      const chaine: Record<string, unknown> = {}
      Object.assign(chaine, {
        select: () => chaine,
        eq: (colonne: string, valeur: string) => {
          if (colonne === 'dossier_id') dossierId = valeur
          if (colonne === 'id' && miseAJour) miseAJour.id = valeur
          return chaine
        },
        is: () => chaine,
        update: (modification: Record<string, unknown>) => { miseAJour = { id: '', modification }; return chaine },
        maybeSingle: () => {
          if (miseAJour) {
            faux.misesAJour.push(miseAJour)
            const { id, modification } = miseAJour
            for (const [cle, ligne] of Object.entries(faux.informations)) {
              if (ligne?.id === id) faux.informations[cle] = { ...ligne, ...modification, updated_at: '2027-01-01T11:00:00Z' }
            }
            return Promise.resolve({ data: { id: miseAJour.id }, error: null })
          }
          const id = dossierId
          return (faux.retenues[id] ?? Promise.resolve()).then(() => (faux.refus
            ? { data: null, error: { message: faux.refus, code: '42501' } }
            : { data: faux.informations[id] ?? null, error: null }))
        },
        // Sans ligne lue, l'enregistrement insère (VERS-Q1, lib/informationsDossier.ts) ; une ligne lue se modifie.
        insert: (ligne: Record<string, unknown>) => {
          faux.enregistrements.push(ligne)
          if (faux.ecritAvantDeCouper) {
            faux.informations[String(ligne.dossier_id)] = { ...ligne, id: 'i-ecrite', updated_at: '2027-01-01T10:00:00Z' }
            return Promise.resolve({ error: { message: 'TypeError: Load failed' } })
          }
          return Promise.resolve({ error: faux.refusEcriture })
        },
      })
      return chaine
    },
  },
}))
vi.mock('../context/AuthContext', async () => {
  const { useSyncExternalStore } = await import('react')
  const abonner = (rappel: () => void) => { auth.abonnes.add(rappel); return () => { auth.abonnes.delete(rappel) } }
  return {
    useAuth: () => ({
      session: { user: { email: 'client@exemple.fr' } },
      role: 'client',
      isSuperAdmin: false,
      estChef: false,
      mesSocietes: [{ id: 'a', nom: 'Société Alpha' }, { id: 'b', nom: 'Société Bêta' }],
      dossierActifId: useSyncExternalStore(abonner, () => auth.dossierActifId),
      setDossierActifId: (id: string) => { auth.dossierActifId = id; auth.abonnes.forEach((rappel) => rappel()) },
      signOut: async () => {},
    }),
  }
})
vi.mock('../lib/branding', () => ({ useCabinetBranding: () => null }))
vi.mock('../lib/theme', () => ({ useTheme: () => ({ theme: 'light', toggleTheme: () => {} }) }))

async function afficher() {
  await act(async () => {
    render(
      <MemoryRouter initialEntries={['/mes-informations']}>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/mes-informations" element={<ClientInformations />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )
  })
}

function retenue(): { promesse: Promise<void>; relacher: () => void } {
  let relacher: () => void = () => {}
  const promesse = new Promise<void>((resolve) => { relacher = resolve })
  return { promesse, relacher }
}

async function choisirSociete(id: string) {
  await act(async () => { fireEvent.change(screen.getByLabelText('Activité'), { target: { value: id } }) })
}

const notes = async () => ((await screen.findByLabelText(/Autres informations utiles/)) as HTMLTextAreaElement).value

const reponses = (texte: string) => ({
  dossier_id: '', vehicule_type: 'aucun', vehicule_libelle: null, jours_travailles_an: 210,
  tickets_restaurant: false, cheques_vacances: false, notes: texte,
})

beforeEach(() => {
  auth.dossierActifId = 'a'
  faux.informations = { a: reponses('Mutuelle de la société Alpha') }
  faux.retenues = {}
  faux.refus = null
  faux.refusEcriture = null
  faux.enregistrements = []
  faux.ecritAvantDeCouper = false
  faux.misesAJour = []
})

describe('Mes informations — une lecture refusée', () => {
  it('dit au praticien ce qu’elle empêche, sans le message brut de la base, et n’offre aucun formulaire', async () => {
    faux.refus = 'permission denied for table informations_dossier'
    await afficher()
    const phrase = await screen.findByText(/^Tes réponses n’ont pas pu être chargées/)
    // Relecture adverse du 02/12/2026 : le message de la base se lisait en tête de la phrase, en anglais et au nom d'une table.
    expect(phrase.textContent).not.toContain('permission denied')
    expect(phrase.getAttribute('title')).toContain('permission denied for table informations_dossier')
    // Banc, 360 px, 18/12/2026 : le formulaire vide s'affichait au-dessus de la phrase, « Aucun » véhicule et rien de coché, comme si
    // le praticien n'avait jamais répondu. Une lecture ratée n'offre aucun formulaire : ni champ, ni « Enregistrer ».
    expect(phrase.getAttribute('role')).toBe('alert')
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull()
    expect(screen.queryByLabelText('Véhicule')).toBeNull()
    expect(screen.queryByLabelText(/Autres informations utiles/)).toBeNull()
    // L'apostrophe typographique, jamais la droite (parcours du praticien, 18/12/2026).
    expect(phrase.textContent).not.toMatch(/\p{L}'\p{L}/u)
  })

  it('le formulaire affiché porte l’apostrophe typographique, jamais la droite', async () => {
    await afficher()
    await notes()
    expect(screen.getByText('Jours travaillés dans l’année')).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/\p{L}'\p{L}/u)
  })
})

describe('Mes informations — un enregistrement refusé', () => {
  // Relecture adverse du 12/12/2026 : le refus de la base s'affichait tel quel au praticien — en anglais, au nom d'une table —,
  // et celui d'une ligne changée depuis la lecture le vouvoyait (« reprenez votre modification »), la phrase du cabinet.
  it('dit le refus de la base en français, tutoyé, le message brut en infobulle seulement', async () => {
    faux.informations = { a: null }
    faux.refusEcriture = { message: 'new row violates row-level security policy for table "informations_dossier"', code: '42501' }
    await afficher()
    await screen.findByLabelText(/Autres informations utiles/)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' })) })
    const phrase = await screen.findByText(/^Tes informations n’ont pas pu être enregistrées/)
    expect(document.body.textContent).not.toContain('violates')
    expect(phrase.getAttribute('title')).toContain('row-level security')
  })

  // Une connexion coupée : la base a pu écrire, la phrase ne dit pas « n’ont pas pu être enregistrées » (relecture du 12/12/2026).
  it('sans réponse (connexion coupée) : « peut-être enregistrées », ni l’anglais du navigateur ni l’échec affirmé', async () => {
    faux.informations = { a: null }
    faux.refusEcriture = { message: 'TypeError: Load failed' }
    await afficher()
    await screen.findByLabelText(/Autres informations utiles/)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' })) })
    await screen.findByText(INFORMATIONS_PEUT_ETRE_ENREGISTREES)
    expect(document.body.textContent).not.toMatch(/Load failed|n’ont pas pu être enregistrées/)
  })

  // accueil-ventes-client#1 (relecture adverse du 01/01/2027) : la réponse perdue ne relisait rien ; le réessai insérait de nouveau,
  // se heurtait à sa propre ligne (« ont changé depuis leur lecture ») et la saisie faite entre-temps disparaissait.
  it('une réponse perdue relit la ligne sans toucher à la saisie : le second Enregistrer modifie la ligne relue', async () => {
    faux.informations = { a: null }
    faux.ecritAvantDeCouper = true
    await afficher()
    const champ = (await screen.findByLabelText(/Autres informations utiles/)) as HTMLTextAreaElement
    fireEvent.change(champ, { target: { value: 'Première saisie' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' })) })
    await screen.findByText(INFORMATIONS_PEUT_ETRE_ENREGISTREES)
    faux.ecritAvantDeCouper = false
    fireEvent.change(await screen.findByLabelText(/Autres informations utiles/), { target: { value: 'Première saisie, mutuelle X' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' })) })
    expect(faux.enregistrements).toHaveLength(1)
    expect(faux.misesAJour).toHaveLength(1)
    expect(faux.misesAJour[0]).toMatchObject({ id: 'i-ecrite', modification: { notes: 'Première saisie, mutuelle X' } })
    expect(document.body.textContent).not.toMatch(/ont changé depuis leur lecture/)
    expect(await notes()).toBe('Première saisie, mutuelle X')
  })

  // jourb-15#1 (seconde relecture du 01/01/2027) : la réponse perdue, puis la relecture refusée elle aussi (le réseau toujours coupé) —
  // le formulaire ne disparaît pas sous « n'ont pas pu être chargées » : la saisie et « peut-être enregistrées » restent.
  it('une réponse perdue puis une relecture refusée : la saisie, la phrase « peut-être enregistrées » et le bouton restent', async () => {
    faux.informations = { a: null }
    faux.ecritAvantDeCouper = true
    await afficher()
    const champ = (await screen.findByLabelText(/Autres informations utiles/)) as HTMLTextAreaElement
    fireEvent.change(champ, { target: { value: 'Saisie à garder' } })
    faux.refus = 'TypeError: Failed to fetch'
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' })) })
    expect(await screen.findByText(INFORMATIONS_PEUT_ETRE_ENREGISTREES)).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/n’ont pas pu être chargées/)
    expect(await notes()).toBe('Saisie à garder')
    expect((screen.getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('une ligne créée depuis la lecture se dit au client en le tutoyant, jamais en le vouvoyant', async () => {
    faux.informations = { a: null }
    faux.refusEcriture = { message: 'duplicate key value violates unique constraint', code: '23505' }
    await afficher()
    await screen.findByLabelText(/Autres informations utiles/)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' })) })
    await screen.findByText(/reprends ta modification/)
    expect(document.body.textContent).not.toMatch(/reprenez|votre/)
  })
})

describe('Mes informations — changer de société sans quitter l’écran', () => {
  it('une société qui n’a encore rien répondu part d’un formulaire vide, pas des réponses de la précédente', async () => {
    await afficher()
    expect(await notes()).toBe('Mutuelle de la société Alpha')

    await choisirSociete('b')
    expect(await notes()).toBe('')

    // Le dégât n'est pas l'affichage : c'est ce qu'« Enregistrer » écrit dans la société Bêta.
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' })) })
    expect(faux.enregistrements).toHaveLength(1)
    expect(faux.enregistrements[0]).toMatchObject({ dossier_id: 'b', notes: null, jours_travailles_an: null })
  })

  it('la lecture de la société précédente, arrivée APRÈS celle de la nouvelle, ne la remplace pas', async () => {
    faux.informations.b = reponses('Local professionnel de la société Bêta')
    const alpha = retenue()
    faux.retenues.a = alpha.promesse
    await afficher()

    await choisirSociete('b')
    expect(await notes()).toBe('Local professionnel de la société Bêta')

    await act(async () => { alpha.relacher() })
    await act(async () => { await alpha.promesse })
    expect(await notes()).toBe('Local professionnel de la société Bêta')
  })
})
