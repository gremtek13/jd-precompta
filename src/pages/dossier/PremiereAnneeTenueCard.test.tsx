import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import PremiereAnneeTenueCard from './PremiereAnneeTenueCard'
import { anneeEtMoisEcoules } from '../../lib/format'
// L'année des essais se lit au jour de Paris, comme l'écran (`anneeEtMoisEcoules`), jamais par `getFullYear` : l'horloge de la
// machine disait encore 2026 sous TZ=UTC le 31/12/2026 à 23 h 30, quand l'écran compte déjà 2027 (rejoué sous faketime le 24/12/2026).

// NEUF3-Q3 (A) : LA PREMIÈRE ANNÉE TENUE D'UN DOSSIER SE DIT ICI (onglet Informations, au cabinet seul). Ce que ce test garde, et
// qu'aucun test de src/lib ne peut voir : que rien ne s'écrive avant le clic, qu'une saisie hors de la borne se refuse AVANT le clic
// aux mots de la base, que l'écriture retienne la version du dossier lu (VERS-Q2) et que la page reçoive celle que la base rend,
// qu'un dossier changé depuis se dise et se relise, et qu'un double clic n'écrive qu'une fois. Données FICTIVES.

const faux = vi.hoisted(() => ({
  ecritures: [] as { table: string; valeurs: Record<string, unknown>; filtres: [string, unknown][]; colonnes: string }[],
  refus: null as string | null,
  // Non nul : la base retient sa réponse jusqu'à ce que le test la libère.
  retenue: null as null | Promise<void>,
  // VERS-Q1 : la version du dossier en base, que la base change à chaque mise à jour ; et les relectures demandées (VERS-Q2).
  version: '2026-12-03T08:00:00Z',
  versions: 0,
  // Vrai : la base écrit mais ne rend pas la version (une ligne rendue sans `updated_at`).
  sansVersionRendue: false,
  relectures: 0,
  // Non nul : la requête LÈVE (une exception du moteur) au lieu de rendre une erreur.
  leve: null as string | null,
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      update: (valeurs: Record<string, unknown>) => {
        const filtres: [string, unknown][] = []
        const chaine = {
          eq: (colonne: string, valeur: unknown) => { filtres.push([colonne, valeur]); return chaine },
          is: (colonne: string, valeur: null) => { filtres.push([colonne, valeur]); return chaine },
          select: (colonnes: string) => ({
            maybeSingle: () => {
              faux.ecritures.push({ table, valeurs, filtres: [...filtres], colonnes })
              return (faux.retenue ?? Promise.resolve()).then(() => {
                if (faux.leve) throw new TypeError(faux.leve)
                if (faux.refus) return { data: null, error: { message: faux.refus } }
                // La version retenue (VERS-Q2) : une autre version en base, aucune ligne rendue, sans erreur.
                if (!filtres.every(([c, v]) => c === 'id' || (c === 'updated_at' && v === faux.version))) return { data: null, error: null }
                faux.versions += 1
                faux.version = `2026-12-03T10:00:${String(faux.versions).padStart(2, '0')}Z`
                // La base ne rend que les colonnes demandées : une colonne oubliée dans le `select` arriverait absente à la page.
                const ligne: Record<string, unknown> = { ...valeurs, updated_at: faux.sansVersionRendue ? undefined : faux.version }
                return { data: Object.fromEntries(colonnes.split(',').map((c) => c.trim()).map((c) => [c, ligne[c]])), error: null }
              })
            },
          }),
        }
        return chaine
      },
    }),
  },
}))

function retenue(): { promesse: Promise<void>; relacher: () => void } {
  let relacher: () => void = () => {}
  const promesse = new Promise<void>((resolve) => { relacher = resolve })
  return { promesse, relacher }
}

interface Rendue { premiere_annee_tenue: number | null; updated_at?: string }

// Comme la page du dossier : ce que la base a écrit devient l'année que la carte reçoit, et la version rendue est gardée.
function Hote({ depart, rendus, closes = [], valides = [] }: { depart: number | null; rendus: Rendue[]; closes?: readonly number[]; valides?: readonly number[] }) {
  const [annee, setAnnee] = useState(depart)
  const [version, setVersion] = useState(faux.version)
  return (
    <PremiereAnneeTenueCard
      dossierId="d1"
      premiereAnnee={annee}
      versionDuDossier={version}
      onPremiereAnneeUpdated={(rendue) => {
        rendus.push(rendue)
        setAnnee(rendue.premiere_annee_tenue)
        if (rendue.updated_at) setVersion(rendue.updated_at)
      }}
      onDossierARelire={() => { faux.relectures += 1; setVersion(faux.version) }}
      exercicesClosOuValides={{ cloturees: closes, validees: valides }}
    />
  )
}

function monter(depart: number | null, closes: readonly number[] = [], valides: readonly number[] = []) {
  faux.ecritures = []
  faux.refus = null
  faux.retenue = null
  faux.version = '2026-12-03T08:00:00Z'
  faux.versions = 0
  faux.sansVersionRendue = false
  faux.relectures = 0
  faux.leve = null
  const rendus: Rendue[] = []
  render(<Hote depart={depart} rendus={rendus} closes={closes} valides={valides} />)
  return rendus
}

const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: nom })
const enregistrer = () => bouton('Enregistrer')
const champ = () => screen.getByLabelText('Première année tenue') as HTMLInputElement
const saisir = (valeur: string) => { fireEvent.change(champ(), { target: { value: valeur } }) }

describe('PremiereAnneeTenueCard — dire la première année que le cabinet tient pour le dossier', () => {
  it('non dite : la carte le dit, dit ce que cela change et ce que cela laisse, et n’écrit rien', () => {
    monter(null)
    expect(screen.getByText('Non dite')).toBeTruthy()
    // Les écrans du client suivent la même année (NEUF3Q3-Q1 (A)) : la phrase les nomme.
    expect(screen.getByText(/Tant qu’elle n’est pas dite, la Vue d’ensemble, le tableau de bord, « Mes pièces » et l’accueil de votre client réclament l’exercice précédent comme avant/)).toBeTruthy()
    expect(bouton('Dire la première année tenue')).toBeTruthy()
    expect(faux.ecritures).toHaveLength(0)
  })

  it('dite : l’année se lit, et la phrase dit qu’un exercice antérieur ne se réclame plus, l’exercice en cours compris', () => {
    monter(2026)
    expect(screen.getByText('2026')).toBeTruthy()
    expect(screen.getByText(/« Mes pièces » et l’accueil de votre client ne réclament plus rien d’avant 2026, l’exercice en cours compris\./)).toBeTruthy()
    expect(bouton('Changer l’année')).toBeTruthy()
  })

  it('« Enregistrer » reste grisé tant que rien ne change, et « Annuler » rend l’année enregistrée sans rien écrire', () => {
    monter(2026)
    fireEvent.click(bouton('Changer l’année'))
    expect(champ().value).toBe('2026')
    expect(enregistrer()).toHaveProperty('disabled', true)
    saisir('2025')
    expect(enregistrer()).toHaveProperty('disabled', false)
    fireEvent.click(bouton('Annuler'))
    expect(screen.getByText('2026')).toBeTruthy()
    fireEvent.click(bouton('Changer l’année'))
    expect(champ().value).toBe('2026')
    expect(faux.ecritures).toHaveLength(0)
  })

  it('une saisie hors de la borne ou mal formée se refuse AVANT le clic, aux mots de la borne, et rien ne part', async () => {
    monter(null)
    fireEvent.click(bouton('Dire la première année tenue'))
    for (const saisie of ['26', '20266', '2026.0', '1999', '2101', 'abcd']) {
      saisir(saisie)
      expect(enregistrer(), saisie).toHaveProperty('disabled', true)
      expect(champ().getAttribute('aria-invalid'), saisie).toBe('true')
      // Le refus se dit : quatre chiffres, ou la borne de 2000 à 2100.
      expect(document.body.textContent, saisie).toMatch(/quatre chiffres|hors de la borne/)
      await act(async () => { fireEvent.click(enregistrer()) })
    }
    expect(faux.ecritures).toHaveLength(0)
    // Une saisie juste lève le refus.
    saisir('2026')
    expect(enregistrer()).toHaveProperty('disabled', false)
    expect(champ().getAttribute('aria-invalid')).toBe('false')
  })

  it('une année dite part par UNE écriture qui retient la version lue, et la page reçoit l’année et la version que la base rend', async () => {
    const rendus = monter(null)
    fireEvent.click(bouton('Dire la première année tenue'))
    saisir(' 2026 ')
    // Une saisie qui change n'écrit rien : seul le clic sur « Enregistrer » le fait.
    expect(faux.ecritures).toHaveLength(0)
    await act(async () => { enregistrer().click() })
    expect(faux.ecritures).toEqual([{
      table: 'dossiers', valeurs: { premiere_annee_tenue: 2026 },
      // L'identifiant ET la version du dossier lu : la ligne n'est écrite que si elle est encore telle que la page l'a lue.
      filtres: [['id', 'd1'], ['updated_at', '2026-12-03T08:00:00Z']],
      // Et la ligne rendue porte l'année et sa version : une colonne oubliée dans le `select` n'arriverait pas à la page.
      colonnes: 'premiere_annee_tenue, updated_at',
    }])
    expect(rendus).toEqual([{ premiere_annee_tenue: 2026, updated_at: '2026-12-03T10:00:01Z' }])
    expect(faux.relectures).toBe(0)
    // De retour en lecture : l'année.
    expect(screen.getByText('2026')).toBeTruthy()
    expect(bouton('Changer l’année')).toBeTruthy()
  })

  it('deux enregistrements de suite passent : le second part de la version que le premier a rendue', async () => {
    const rendus = monter(null)
    fireEvent.click(bouton('Dire la première année tenue'))
    saisir('2026')
    await act(async () => { enregistrer().click() })
    fireEvent.click(bouton('Changer l’année'))
    saisir('2025')
    await act(async () => { enregistrer().click() })
    expect(rendus.map((r) => r.premiere_annee_tenue)).toEqual([2026, 2025])
    expect(faux.ecritures[1].filtres).toEqual([['id', 'd1'], ['updated_at', '2026-12-03T10:00:01Z']])
    expect(faux.version).toBe('2026-12-03T10:00:02Z')
    expect(faux.relectures).toBe(0)
  })

  it('une saisie vidée remet l’année à « non dite » : la colonne part nulle, tout se réclame comme avant', async () => {
    const rendus = monter(2026)
    fireEvent.click(bouton('Changer l’année'))
    saisir('')
    expect(enregistrer()).toHaveProperty('disabled', false)
    await act(async () => { enregistrer().click() })
    expect(faux.ecritures[0].valeurs).toEqual({ premiere_annee_tenue: null })
    expect(rendus.map((r) => r.premiere_annee_tenue)).toEqual([null])
    expect(screen.getByText('Non dite')).toBeTruthy()
  })

  it('un dossier changé entre-temps se refuse par sa version, se dit, et se relit ; l’essai suivant passe', async () => {
    const rendus = monter(null)
    // Une autre session a écrit le dossier : la version lue n'est plus la sienne.
    faux.version = '2026-12-03T09:00:00Z'
    fireEvent.click(bouton('Dire la première année tenue'))
    saisir('2026')
    await act(async () => { enregistrer().click() })
    expect(rendus).toEqual([])
    expect(screen.getByText(/La première année tenue n’a pas été enregistrée : le dossier a changé depuis sa lecture.*Il est relu/)).toBeTruthy()
    expect(faux.relectures).toBe(1)
    // La page a relu : la saisie reste, la version est celle d'aujourd'hui, l'essai suivant passe.
    expect(champ().value).toBe('2026')
    await act(async () => { enregistrer().click() })
    expect(rendus.map((r) => r.premiere_annee_tenue)).toEqual([2026])
    expect(faux.relectures).toBe(1)
  })

  it('un refus de la base se dit dans ses mots, l’édition reste ouverte, rien n’est rendu à la page, et un nouvel essai part', async () => {
    const rendus = monter(null)
    faux.refus = 'new row for relation "dossiers" violates check constraint "dossiers_premiere_annee_tenue_bornee"'
    fireEvent.click(bouton('Dire la première année tenue'))
    saisir('2026')
    await act(async () => { enregistrer().click() })
    expect(screen.getByText(/violates check constraint "dossiers_premiere_annee_tenue_bornee"/)).toBeTruthy()
    expect(rendus).toEqual([])
    expect(faux.relectures).toBe(0)
    expect(champ().value).toBe('2026')

    faux.refus = null
    await act(async () => { enregistrer().click() })
    expect(faux.ecritures).toHaveLength(2)
    expect(rendus.map((r) => r.premiere_annee_tenue)).toEqual([2026])
  })

  // Relecture adverse du 12/12/2026 : une réponse perdue (« Load failed ») laissait la page sur la ligne d'avant, alors que la base a
  // pu écrire (et changer la version du dossier) : la page relit le dossier, et la phrase dit l'issue inconnue.
  it('une réponse perdue : la phrase dit l’issue inconnue, et la page relit le dossier', async () => {
    const rendus = monter(null)
    faux.refus = 'TypeError: Load failed'
    fireEvent.click(bouton('Dire la première année tenue'))
    saisir('2026')
    await act(async () => { enregistrer().click() })
    expect(rendus).toEqual([])
    expect(screen.getByText(/peut-être abouti/)).toBeTruthy()
    expect(screen.queryByText(/Load failed/)).toBeNull()
    expect(faux.relectures).toBe(1)
  })

  // La même coupure, quand la requête LÈVE au lieu de rendre une erreur : le `catch` relit le dossier comme la branche de l'erreur
  // rendue (relecture adverse du 13/12/2026) ; un refus qui lève sans être une coupure ne relit rien.
  it('une coupure qui lève fait relire le dossier ; une autre exception non', async () => {
    monter(null)
    fireEvent.click(bouton('Dire la première année tenue'))
    saisir('2026')
    faux.leve = 'boom'
    await act(async () => { enregistrer().click() })
    expect(faux.relectures).toBe(0)
    faux.leve = 'Load failed'
    await act(async () => { enregistrer().click() })
    expect(faux.relectures).toBe(1)
    expect(screen.queryByText(/Load failed/)).toBeNull()
  })

  it('écrite sans que la base rende sa version, la page relit le dossier plutôt que de garder une version remplacée', async () => {
    const rendus = monter(null)
    faux.sansVersionRendue = true
    fireEvent.click(bouton('Dire la première année tenue'))
    saisir('2026')
    await act(async () => { enregistrer().click() })
    expect(rendus.map((r) => r.premiere_annee_tenue)).toEqual([2026])
    expect(faux.relectures).toBe(1)
  })

  it('deux clics dans le même rendu : une écriture ; le bouton se grise pendant qu’elle est en vol, puis le verrou se relâche', async () => {
    const rendus = monter(null)
    fireEvent.click(bouton('Dire la première année tenue'))
    saisir('2026')
    const reponse = retenue()
    faux.retenue = reponse.promesse
    // LES DEUX CLICS DANS LE MÊME `act` : deux `click` successifs ouvriraient chacun le leur, et le second tomberait sur un bouton
    // déjà grisé — le test resterait vert avec le verrou retiré (CLAUDE.md).
    await act(async () => { fireEvent.click(enregistrer()); fireEvent.click(enregistrer()) })
    expect(faux.ecritures).toHaveLength(1)
    expect(bouton('Enregistrement…')).toHaveProperty('disabled', true)
    expect(champ().disabled).toBe(true)
    await act(async () => { reponse.relacher() })
    expect(rendus.map((r) => r.premiere_annee_tenue)).toEqual([2026])
    // Le verrou est relâché : un geste suivant part.
    fireEvent.click(bouton('Changer l’année'))
    saisir('2025')
    await act(async () => { enregistrer().click() })
    expect(faux.ecritures).toHaveLength(2)
  })

  it('un refus de la base relâche aussi le verrou : le nouvel essai part', async () => {
    monter(null)
    faux.refus = 'permission denied'
    fireEvent.click(bouton('Dire la première année tenue'))
    saisir('2026')
    await act(async () => { enregistrer().click() })
    await act(async () => { enregistrer().click() })
    expect(faux.ecritures).toHaveLength(2)
  })
})

describe('PremiereAnneeTenueCard — ce que le choix réclame (CABNEUF-Q4)', () => {
  it('sous le champ, la phrase suit la saisie ; vidé ou refusé, elle se tait', () => {
    monter(null)
    fireEvent.click(bouton('Dire la première année tenue'))
    expect(document.getElementById('premiere-annee-reclamee')).toBeNull()
    const annee = anneeEtMoisEcoules().annee
    saisir(String(annee))
    expect(document.getElementById('premiere-annee-reclamee')?.textContent).toMatch(/chaque mois fini|Aucun mois/)
    saisir('26')
    expect(document.getElementById('premiere-annee-reclamee')).toBeNull()
  })
})

// an-exercice-propose#1 (relecture adverse du 01/01/2027) : au 15/01/2027, un dossier tenu depuis 2026, 2026 clos — la phrase
// réclamait encore « les 12 mois de 2026 » et conseillait de choisir 2027 pour les taire, quand rien ne les réclame plus.
describe('PremiereAnneeTenueCard — l’exercice précédent clos ne se réclame pas (an-exercice-propose#1)', () => {
  it('au 15/01/2027, 2026 clos : ni ses 12 mois, ni le conseil de changer l’année', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-15T10:00:00+01:00'))
    try {
      monter(2026, [2026])
      fireEvent.click(bouton('Changer l’année'))
      const phrase = document.getElementById('premiere-annee-reclamee')?.textContent ?? ''
      expect(phrase).toContain('L’exercice 2026, clos ou validé, ne se réclame plus.')
      expect(phrase).not.toContain('12 mois de 2026')
      expect(phrase).not.toContain('rien de 2026 ne sera réclamé')
    } finally {
      vi.useRealTimers()
    }
  })
  // jourb-2#1 : validé sans être clos, 2026 ne se réclame plus au cabinet, mais l'accueil du client et « Mes pièces », qui ne lisent
  // que les clôtures, le réclament encore ; la phrase le borne.
  it('au 01/06/2027, 2026 validé sans être clos : la phrase dit que le client le réclame jusqu’à sa clôture', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-06-01T10:00:00+02:00'))
    try {
      monter(2026, [], [2026])
      fireEvent.click(bouton('Changer l’année'))
      const phrase = document.getElementById('premiere-annee-reclamee')?.textContent ?? ''
      expect(phrase).toContain('L’exercice 2026, validé, ne se réclame plus à la Vue d’ensemble ni au tableau de bord ; « Mes pièces » et '
        + 'l’accueil de votre client le réclament jusqu’à sa clôture.')
      expect(phrase).not.toContain('clos ou validé')
    } finally {
      vi.useRealTimers()
    }
  })
  it('2026 ni clos ni validé : ses 12 mois se réclament, comme hier', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-15T10:00:00+01:00'))
    try {
      monter(2026)
      fireEvent.click(bouton('Changer l’année'))
      expect(document.getElementById('premiere-annee-reclamee')?.textContent).toContain('Les relevés des 12 mois de 2026 seront réclamés')
    } finally {
      vi.useRealTimers()
    }
  })
})

// informations-dossier#1 : en édition, la carte disait « l'exercice en cours se réclame toujours » à côté de la phrase du champ qui,
// pour une année à venir, dit « Rien ne sera réclamé … de <l'année en cours> » (CABNEUF-Q5 : rien avant la première année tenue,
// l'exercice en cours compris). Le paragraphe d'édition dit la règle de la phrase.
describe('PremiereAnneeTenueCard — l’édition ne se contredit pas (informations-dossier#1)', () => {
  it('le paragraphe d’édition dit l’exercice en cours compris, comme la phrase sous le champ', () => {
    monter(null)
    fireEvent.click(bouton('Dire la première année tenue'))
    const annee = anneeEtMoisEcoules().annee
    saisir(String(annee + 1))
    expect(document.getElementById('premiere-annee-reclamee')?.textContent).toContain(`Rien ne sera réclamé avant janvier ${annee + 1}`)
    const texte = document.body.textContent ?? ''
    expect(texte).not.toContain('se réclame toujours')
    expect(texte).toContain('l’exercice en cours compris s’il la précède')
  })
})
