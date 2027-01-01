import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import RestaurationCard from './RestaurationCard'
import type { EcartRestauration, ResultatRestauration, SauvegardeDossier } from '../lib/sauvegardeDonnees'
import { EXPLICATION_REDEPOSE, explicationDuDepotEchoue } from '../lib/sauvegardeLogos'
import { AVIS_A_LA_RESTAURATION } from '../lib/affectationsHorsDeLaSauvegarde'
import {
  CreationDuDossierIncertaine, HORS_PERIMETRE_DES_SECRETS, LIBELLE_RELECTURE_DU_DOSSIER, LIBELLE_RETRAIT_DU_DOSSIER_PARTIEL, RestaurationInterrompue,
  type DossierPartiel,
} from '../lib/restaurationInterrompue'

// LA CARTE DE LA RESTAURATION ET LES LOGOS DES FACTURES (étape A5c2b). Ce qu'aucun calcul pur ne voit : AVANT le clic, la
// carte dit ce que la sauvegarde porte des logos ; APRÈS, le bilan de chaque logo — redéposé, ou non et pourquoi —, que la
// relecture soit juste ou non ; un nouveau fichier choisi efface le bilan d'avant. La lecture du fichier, la restauration
// et la relecture sont simulées : leurs modules ont leurs propres tests.

const D = 'a5c00000-0000-4000-8000-0000000000d1'
const CA = `${D}/logos/${'a'.repeat(64)}.png`
const CB = `${D}/logos/${'b'.repeat(64)}.png`

const faux = vi.hoisted(() => ({
  sauvegarde: null as unknown,
  resultat: null as unknown,
  ecarts: [] as unknown[],
  // Ce que la relecture du dossier restauré lève (une connexion coupée) : la restauration, elle, est écrite.
  erreurDeRelecture: null as unknown,
  restaurations: 0,
  // RESTAU-Q2 : ce que la restauration lève, et les retraits demandés (le second, s'il y en a un, resterait en attente).
  erreur: null as unknown,
  retraits: [] as unknown[],
  retraitRefuse: null as unknown,
  liberer: null as null | (() => void),
  // RESTAU-COUP-Q1 : ce que la relecture du dossier rend (présent, absent, ou une erreur), et combien de fois elle est faite.
  enBase: false as boolean | Error,
  relectures: 0,
  // La lecture d'un fichier choisi, par son texte : nulle, la sauvegarde du jeu d'essai d'emblée (restauration#2).
  lire: null as null | ((texte: string) => Promise<unknown>),
}))

vi.mock('../lib/sauvegardeFichier', () => ({ lireSauvegarde: async (texte: string) => (faux.lire ? faux.lire(texte) : faux.sauvegarde) }))
vi.mock('../lib/sauvegardeDonnees', () => ({
  restaurerSauvegarde: async () => {
    faux.restaurations += 1
    if (faux.erreur) throw faux.erreur
    return faux.resultat
  },
  verifierRestauration: async () => {
    if (faux.erreurDeRelecture) throw faux.erreurDeRelecture
    return faux.ecarts
  },
  dossierEnBase: async () => {
    faux.relectures += 1
    if (faux.enBase instanceof Error) throw faux.enBase
    return faux.enBase
  },
  retirerDossierPartiel: (partiel: unknown) => {
    faux.retraits.push(partiel)
    return new Promise<void>((resoudre, rejeter) => {
      faux.liberer = () => (faux.retraitRefuse ? rejeter(faux.retraitRefuse) : resoudre())
    })
  },
}))

function sauvegarde(): SauvegardeDossier {
  const fichier = (chemin: string, empreinte: string) => ({ seau: 'ventes' as const, chemin, empreinte, type: 'image/png' as const, octets: 70, base64: 'AA==' })
  return {
    manifeste: {
      version: 2, dossierId: D, dossierNom: 'Atelier fictif', cabinetId: 'c1', faiteLe: '2026-10-17T10:00:00.000Z',
      lignesParTable: { dossiers: 1, parametres_facturation: 2 }, comptes: { obligatoires: [], facultatifs: [] },
      referencesExternes: [], liensPerdus: [], horsPerimetre: [],
      logos: { inclus: [{ chemin: CA, empreinte: 'a'.repeat(64), type: 'image/png', octets: 70 }], manquants: [] },
    },
    contenu: {
      dossiers: [{ id: D }],
      parametres_facturation: [
        { id: 'v1', dossier_id: D, logo_chemin: CA, logo_sha256: 'a'.repeat(64) },
        { id: 'v2', dossier_id: D, logo_chemin: CB, logo_sha256: 'b'.repeat(64), remplace_id: 'v1' },
      ],
    },
    fichiers: [fichier(CA, 'a'.repeat(64))],
  }
}

function resultat(logos: ResultatRestauration['logos']): ResultatRestauration {
  return { lignesParTable: { dossiers: 1, parametres_facturation: 2 }, partageesConservees: 0, liensReposes: 0, logos }
}

beforeEach(() => {
  faux.sauvegarde = sauvegarde()
  faux.resultat = resultat([
    { chemin: CA, empreinte: 'a'.repeat(64), issue: 'redepose', explication: EXPLICATION_REDEPOSE },
    { chemin: CB, empreinte: 'b'.repeat(64), issue: 'non_redepose', explication: explicationDuDepotEchoue('permission refusée') },
  ])
  faux.ecarts = []
  faux.erreurDeRelecture = null
  faux.restaurations = 0
  faux.erreur = null
  faux.retraits = []
  faux.retraitRefuse = null
  faux.liberer = null
  faux.lire = null
})

async function choisir() {
  const champ = document.querySelector('input[type="file"]') as HTMLInputElement
  await act(async () => { fireEvent.change(champ, { target: { files: [new File(['{}'], 'sauvegarde.json', { type: 'application/json' })] } }) })
}
const restaurer = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Restaurer « Atelier fictif »/ })) })

// docs-plan-de-reprise#2 (relecture du 01/01/2027) : la carte ne disait que les comptes des colonnes NOT NULL ; un compte qui a
// déposé une pièce, et dont la colonne accepte NULL, arrête pourtant la restauration (sa clé vers auth.users). Tous se disent.
describe('la carte de la restauration et les comptes utilisateurs', () => {
  it('un compte cité par une colonne qui accepte NULL se dit à recréer, comme les autres', async () => {
    const s = sauvegarde()
    s.manifeste.comptes = { obligatoires: [], facultatifs: ['u-deposant'] }
    faux.sauvegarde = s
    render(<RestaurationCard />)
    await choisir()
    expect(screen.getByText(/^Pour restaurer cette sauvegarde, 1 compte utilisateur doit exister avec son identifiant d’origine/).textContent)
      .toContain('sans lui, la restauration s’arrêtera sur la première ligne qui le cite — un accès client, une affectation d’équipe, un pack, mais aussi une pièce')
  })

  it('aucun compte cité : rien n’en est dit ; obligatoires et facultatifs se comptent ensemble', async () => {
    render(<RestaurationCard />)
    await choisir()
    expect(screen.queryByText(/^Pour restaurer cette sauvegarde/)).toBeNull()
    cleanup()
    const s = sauvegarde()
    s.manifeste.comptes = { obligatoires: ['u-client'], facultatifs: ['u-deposant', 'u-auteur'] }
    faux.sauvegarde = s
    render(<RestaurationCard />)
    await choisir()
    expect(screen.getByText(/^Pour restaurer cette sauvegarde, 3 comptes utilisateurs doivent exister avec leur identifiant d’origine \(le manifeste les liste\) : sans l’un d’eux,/)).toBeTruthy()
  })
})

describe('la carte de la restauration et les logos des factures', () => {
  it('avant le clic : ce que deviennent les notes des anciennes colonnes d’une sauvegarde d’avant leur suppression', async () => {
    const s = sauvegarde()
    s.contenu.pieces = [{ id: 'p1', dossier_id: D, notes: 'Gardée.' }, { id: 'p2', dossier_id: D, notes: 'Écrite après.' }]
    s.contenu.notes_internes = [
      { id: 'n1', dossier_id: D, piece_id: 'p1', document_id: null, texte: 'Gardée.', created_at: 't0', updated_at: 't0' },
      { id: 'n2', dossier_id: D, piece_id: 'p2', document_id: null, texte: 'Autre.', created_at: 't0', updated_at: 't0' },
    ]
    faux.sauvegarde = s
    render(<RestaurationCard />)
    await choisir()
    const liste = await screen.findByRole('list', { name: 'Anciennes notes de la sauvegarde' })
    expect([...liste.querySelectorAll('li')].map((li) => li.textContent)).toEqual([
      '2 notes des anciennes colonnes des pièces et des documents : la restauration ne les écrit plus, seules les notes internes se restaurent.',
      '1 déjà dans les notes internes de la sauvegarde, au caractère près : rien ne se perd.',
      '1 perdue : sa cible porte une note interne au texte différent, jamais reprise — le texte de l\'ancienne colonne ne sera pas restauré.',
    ])
  })

  it('une sauvegarde sans ancienne note n’en dit rien', async () => {
    render(<RestaurationCard />)
    await choisir()
    await screen.findByText(/^Logos des factures :/)
    expect(screen.queryByRole('list', { name: 'Anciennes notes de la sauvegarde' })).toBeNull()
  })

  it('avant le clic : ce que la sauvegarde porte des logos, et ce qu’elle ne porte pas', async () => {
    render(<RestaurationCard />)
    await choisir()
    expect(await screen.findByText(/^Logos des factures : 1 fichier porté, .* ; 1 logo désigné que la sauvegarde ne porte pas\.$/)).toBeTruthy()
    expect(screen.queryByRole('list', { name: 'Bilan des logos des factures' })).toBeNull()
  })

  it('après : le bilan de chaque logo, une ligne chacun, la relecture juste', async () => {
    render(<RestaurationCard />)
    await choisir()
    await restaurer()
    const bilan = await screen.findByRole('list', { name: 'Bilan des logos des factures' })
    expect(within(bilan).getAllByRole('listitem').map((l) => l.textContent)).toEqual([
      `Redéposé — ${CA} : ${EXPLICATION_REDEPOSE}`,
      `Non redéposé — ${CB} : ${explicationDuDepotEchoue('permission refusée')}`,
    ])
    expect(screen.getByText(/^Restauration vérifiée/)).toBeTruthy()
  })

  // Relecture adverse du 12/12/2026 : la relecture coupée par le réseau se disait « La restauration a échoué » (le message du
  // moteur, ou sa phrase française) alors que toutes les lignes étaient écrites ; un nouvel essai aurait été refusé.
  it('la relecture coupée par le réseau : la restauration se dit écrite, le dossier en base, jamais « a échoué » ni l’anglais', async () => {
    faux.erreurDeRelecture = { message: 'TypeError: Failed to fetch', details: '', hint: '', code: '' }
    render(<RestaurationCard />)
    await choisir()
    await restaurer()
    const texte = document.querySelector('.error-text')?.textContent ?? ''
    expect(texte).toMatch(/^Restauration écrite \(3 lignes réinsérées\), mais sa relecture n’a pas pu se faire : la connexion à internet s’est coupée/i)
    expect(texte).toContain('Le dossier « Atelier fictif » est en base : ne relancez pas la restauration')
    expect(texte).not.toMatch(/Failed to fetch|a échoué/)
    expect(screen.queryByText(/^Restauration vérifiée/)).toBeNull()
    // Le bilan des logos reste dit : les dépôts ont eu lieu.
    expect(screen.getByRole('list', { name: 'Bilan des logos des factures' })).toBeTruthy()
  })

  it('un fichier qui n’est pas revenu : le bilan le dit, ET la relecture dit la restauration incomplète', async () => {
    faux.ecarts = [{ table: 'ventes', motif: 'fichier_absent', identite: CB }] satisfies EcartRestauration[]
    render(<RestaurationCard />)
    await choisir()
    await restaurer()
    expect(await screen.findByRole('list', { name: 'Bilan des logos des factures' })).toBeTruthy()
    expect(screen.getByText(/^Restauration terminée mais INCOMPLÈTE : 1 écart à la relecture\. ventes fichier_absent/)).toBeTruthy()
    expect(screen.queryByText(/^Restauration vérifiée/)).toBeNull()
  })

  // Relecture adverse du 12/12/2026 : la restauration écrit des milliers de lignes ; deux clics du même rendu n'en lancent qu'une.
  it('deux clics dans le même act sur « Restaurer » : une seule restauration', async () => {
    render(<RestaurationCard />)
    await choisir()
    const bouton = screen.getByRole('button', { name: /^Restaurer « Atelier fictif »/ })
    await act(async () => { fireEvent.click(bouton); fireEvent.click(bouton) })
    expect(faux.restaurations).toBe(1)
  })

  it('un nouveau fichier choisi efface le bilan d’avant', async () => {
    render(<RestaurationCard />)
    await choisir()
    await restaurer()
    await screen.findByRole('list', { name: 'Bilan des logos des factures' })
    await choisir()
    expect(screen.queryByRole('list', { name: 'Bilan des logos des factures' })).toBeNull()
    expect(faux.restaurations).toBe(1)
  })
})

// RESTAU-COUP-Q1 (A), 14/12/2026 : la connexion coupée pendant la création du dossier ; une relecture tranche.
describe('la création du dossier coupée par le réseau (RESTAU-COUP-Q1)', () => {
  const candidat: DossierPartiel = { id: D, nom: 'Atelier fictif', lignesEcrites: {}, partageesEcrites: 0 }
  beforeEach(() => {
    faux.erreur = new CreationDuDossierIncertaine('Restauration interrompue sur « dossiers » : la connexion à internet s’est coupée avant la réponse', candidat)
    faux.enBase = false
    faux.relectures = 0
  })

  it('ne propose rien avant la relecture ; présent à la relecture, le retrait du dossier partiel se propose', async () => {
    faux.enBase = true
    render(<RestaurationCard />)
    await choisir()
    await restaurer()
    expect(screen.getByText(/pendant la création du dossier « Atelier fictif » : il est peut-être en base/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: LIBELLE_RETRAIT_DU_DOSSIER_PARTIEL })).toBeNull()
    expect((screen.getByRole('button', { name: /^Restaurer « Atelier fictif »/ }) as HTMLButtonElement).disabled).toBe(true)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: LIBELLE_RELECTURE_DU_DOSSIER })) })
    expect(faux.relectures).toBe(1)
    expect(screen.getByRole('button', { name: LIBELLE_RETRAIT_DU_DOSSIER_PARTIEL })).toBeTruthy()
    expect(screen.queryByRole('button', { name: LIBELLE_RELECTURE_DU_DOSSIER })).toBeNull()
  })

  it('absent à la relecture : rien ne se propose, et la restauration peut repartir', async () => {
    render(<RestaurationCard />)
    await choisir()
    await restaurer()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: LIBELLE_RELECTURE_DU_DOSSIER })) })
    expect(screen.getByText(/n’est pas en base : sa création n’a pas abouti/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: LIBELLE_RETRAIT_DU_DOSSIER_PARTIEL })).toBeNull()
    expect((screen.getByRole('button', { name: /^Restaurer « Atelier fictif »/ }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('une relecture ratée se dit, et le bouton de relecture reste', async () => {
    faux.enBase = new Error('TypeError: Failed to fetch')
    render(<RestaurationCard />)
    await choisir()
    await restaurer()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: LIBELLE_RELECTURE_DU_DOSSIER })) })
    expect(screen.getByRole('button', { name: LIBELLE_RELECTURE_DU_DOSSIER })).toBeTruthy()
    expect(screen.queryByRole('button', { name: LIBELLE_RETRAIT_DU_DOSSIER_PARTIEL })).toBeNull()
    expect(screen.getAllByText(/connexion à internet s’est coupée/).length).toBeGreaterThan(0)
  })
})

describe('la restauration interrompue après la création du dossier (RESTAU-Q2)', () => {
  const partiel: DossierPartiel = { id: D, nom: 'Atelier fictif', lignesEcrites: { dossiers: 1, pieces: 3 }, partageesEcrites: 0 }
  const interrompue = () => new RestaurationInterrompue('Restauration interrompue sur « lignes_bancaires » : délai dépassé', partiel)
  const champDuNom = () => screen.getByLabelText('Tapez « Atelier fictif » pour confirmer')
  const boutonRetirer = () => screen.getByRole('button', { name: 'Retirer définitivement' })

  async function ouvrirLaConfirmation() {
    render(<RestaurationCard />)
    await choisir()
    await restaurer()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: LIBELLE_RETRAIT_DU_DOSSIER_PARTIEL })) })
  }

  beforeEach(() => { faux.erreur = interrompue() })

  it('propose le retrait, sur une confirmation qui nomme le dossier et dit ce qui part ; la restauration attend', async () => {
    await ouvrirLaConfirmation()
    expect(screen.getByText(/^Restauration interrompue sur « lignes_bancaires »/)).toBeTruthy()
    expect(screen.getByText(/s'est arrêtée après avoir créé le dossier « Atelier fictif »/)).toBeTruthy()
    expect(screen.getByText(/supprime définitivement le dossier « Atelier fictif » \(a5c00000-.*4 lignes déjà réinsérées sur 2 tables/)).toBeTruthy()
    expect(screen.getByText(/Le stockage n'est pas touché/)).toBeTruthy()
    expect((screen.getByRole('button', { name: /^Restaurer « Atelier fictif »/ }) as HTMLButtonElement).disabled).toBe(true)
    expect(faux.retraits).toEqual([])
  })

  it('une erreur d’une autre forme ne propose aucun retrait', async () => {
    faux.erreur = Object.assign(new Error('Restauration refusée, rien n\'a été écrit :\n- Le dossier existe déjà'), { dossierPartiel: partiel })
    render(<RestaurationCard />)
    await choisir()
    await restaurer()
    expect(screen.getByText(/^Restauration refusée/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: LIBELLE_RETRAIT_DU_DOSSIER_PARTIEL })).toBeNull()
  })

  it('confirmation refusée : rien ne part', async () => {
    await ouvrirLaConfirmation()
    // Un nom qui n'est pas le sien laisse le bouton fermé.
    await act(async () => { fireEvent.change(champDuNom(), { target: { value: 'Atelier' } }) })
    expect((boutonRetirer() as HTMLButtonElement).disabled).toBe(true)
    await act(async () => { fireEvent.click(boutonRetirer()) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Annuler' })) })
    expect(screen.queryByRole('button', { name: 'Retirer définitivement' })).toBeNull()
    expect(faux.retraits).toEqual([])
    // Le dossier partiel reste désigné : le retrait reste offert.
    expect(screen.getByRole('button', { name: LIBELLE_RETRAIT_DU_DOSSIER_PARTIEL })).toBeTruthy()
  })

  it('deux clics dans le même act : un seul retrait ; puis la restauration peut repartir', async () => {
    await ouvrirLaConfirmation()
    await act(async () => { fireEvent.change(champDuNom(), { target: { value: 'Atelier fictif' } }) })
    await act(async () => {
      fireEvent.click(boutonRetirer())
      fireEvent.click(boutonRetirer())
    })
    expect(faux.retraits).toEqual([partiel])
    await act(async () => { faux.liberer?.() })
    expect(screen.getByText('Dossier partiel « Atelier fictif » retiré, avec ce que la tentative avait écrit. Le stockage n\'a pas été touché. La restauration peut repartir.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: LIBELLE_RETRAIT_DU_DOSSIER_PARTIEL })).toBeNull()
    faux.erreur = null
    await restaurer()
    expect(faux.restaurations).toBe(2)
    expect(screen.getByText(/^Restauration vérifiée/)).toBeTruthy()
  })

  it('un retrait refusé se dit dans la confirmation, et le dossier reste désigné', async () => {
    faux.retraitRefuse = new Error('Le dossier partiel n’a pas été retiré : la base n’a rendu aucune ligne supprimée.')
    await ouvrirLaConfirmation()
    await act(async () => { fireEvent.change(champDuNom(), { target: { value: 'Atelier fictif' } }) })
    await act(async () => { fireEvent.click(boutonRetirer()) })
    await act(async () => { faux.liberer?.() })
    expect(screen.getByText(/aucune ligne supprimée/)).toBeTruthy()
    expect(screen.getByRole('button', { name: LIBELLE_RETRAIT_DU_DOSSIER_PARTIEL })).toBeTruthy()
  })

  it('un autre fichier choisi oublie le dossier partiel de la tentative d’avant', async () => {
    render(<RestaurationCard />)
    await choisir()
    await restaurer()
    expect(screen.getByRole('button', { name: LIBELLE_RETRAIT_DU_DOSSIER_PARTIEL })).toBeTruthy()
    await choisir()
    expect(screen.queryByRole('button', { name: LIBELLE_RETRAIT_DU_DOSSIER_PARTIEL })).toBeNull()
  })
})

describe('ce que la sauvegarde ne contient pas, dit avant le clic (RESTAU-Q3)', () => {
  it('la liste du manifeste, puis ce qu’une sauvegarde d’avant taisait', async () => {
    const s = sauvegarde()
    s.manifeste.horsPerimetre = ['Les comptes utilisateurs ne sont ni lus ni restaurés.']
    faux.sauvegarde = s
    render(<RestaurationCard />)
    await choisir()
    const liste = screen.getByRole('list', { name: 'Hors périmètre de la sauvegarde' })
    expect([...liste.querySelectorAll('li')].map((li) => li.textContent)).toEqual([
      'Les comptes utilisateurs ne sont ni lus ni restaurés.', ...HORS_PERIMETRE_DES_SECRETS,
    ])
  })
})

// Une sauvegarde faite par un membre de l'équipe ne porte pas les affectations (lib/affectationsHorsDeLaSauvegarde.ts) : la carte
// le dit avant d'écrire, sans refuser ; un fichier d'avant, sans la marque, se restaure comme hier, sans rien en dire.
describe('la sauvegarde d’un membre de l’équipe, sans les affectations, à la restauration', () => {
  it('la marque : dite avant le clic, et la restauration part quand même', async () => {
    const s = sauvegarde()
    s.manifeste.affectationsDesMembres = 'non_portees'
    faux.sauvegarde = s
    render(<RestaurationCard />)
    await choisir()
    const avis = screen.getByTestId('affectations-a-la-restauration')
    expect(avis.textContent).toBe(AVIS_A_LA_RESTAURATION)
    expect(avis.textContent).toMatch(/^Les affectations des membres ne seront pas restaurées : .* Le chef les refait dans Équipe\.$/)
    await restaurer()
    expect(faux.restaurations).toBe(1)
  })

  it('sans la marque (un fichier d’avant, ou fait par le chef) : rien n’en est dit', async () => {
    render(<RestaurationCard />)
    await choisir()
    await screen.findByText(/^Logos des factures :/)
    expect(screen.queryByTestId('affectations-a-la-restauration')).toBeNull()
  })
})

// RELECTURE ADVERSE DU 26/12/2026 (restauration#2). Rouge avant : deux fichiers choisis l'un après l'autre, la lecture du premier,
// plus lente, revenait en dernier et la carte proposait de restaurer CE premier fichier — ou disait son refus sous le second.
describe('deux fichiers choisis l’un après l’autre : seul le dernier choisi compte', () => {
  function choisirLe(texte: string) {
    const champ = document.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(champ, { target: { files: [new File([texte], `${texte}.json`, { type: 'application/json' })] } })
  }
  function sauvegardeNommee(nom: string): SauvegardeDossier {
    const s = sauvegarde()
    return { ...s, manifeste: { ...s.manifeste, dossierNom: nom } }
  }

  it('la lecture du premier, revenue après celle du second, n’écrit rien', async () => {
    let libererLePremier: () => void = () => {}
    faux.lire = (texte) => texte === 'premier'
      ? new Promise((resoudre) => { libererLePremier = () => resoudre(sauvegardeNommee('Premier fictif')) })
      : Promise.resolve(sauvegardeNommee('Second fictif'))
    render(<RestaurationCard />)
    await act(async () => { choisirLe('premier') })
    await act(async () => { choisirLe('second') })
    expect(await screen.findByRole('button', { name: /^Restaurer « Second fictif »/ })).toBeTruthy()
    await act(async () => { libererLePremier() })
    expect(screen.queryByRole('button', { name: /^Restaurer « Premier fictif »/ })).toBeNull()
    expect(screen.getByRole('button', { name: /^Restaurer « Second fictif »/ })).toBeTruthy()
  })

  it('le refus du premier, revenu après le second, ne se dit pas sous lui', async () => {
    let refuserLePremier: () => void = () => {}
    faux.lire = (texte) => texte === 'premier'
      ? new Promise((_, rejeter) => { refuserLePremier = () => rejeter(new Error('Empreinte fictive fausse.')) })
      : Promise.resolve(sauvegardeNommee('Second fictif'))
    render(<RestaurationCard />)
    await act(async () => { choisirLe('premier') })
    await act(async () => { choisirLe('second') })
    await screen.findByRole('button', { name: /^Restaurer « Second fictif »/ })
    await act(async () => { refuserLePremier() })
    expect(screen.queryByText(/Empreinte fictive fausse/)).toBeNull()
    expect(screen.getByRole('button', { name: /^Restaurer « Second fictif »/ })).toBeTruthy()
  })
})
