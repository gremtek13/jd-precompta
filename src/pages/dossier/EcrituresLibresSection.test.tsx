import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import EcrituresLibresSection from './EcrituresLibresSection'
import { MORCEAU_NON_CHARGE } from '../../lib/coupureDuReseau'
import type { LectureDesEcrituresLibres } from '../../lib/ecrituresLibresVue'
import type { EcritureLibreDeLEtat } from '../../lib/ecrituresLibresDesExports'
import type { Piece } from '../../lib/types'
import type { La2035DeLaContrePassation } from '../../lib/caseNegativeDeLaContrePassation'
import { avecDesEcrituresLibresEnPlus } from '../../lib/caseNegativeDeLaContrePassation'
import { calculerDeclaration2035 } from '../../lib/declaration2035'
import { PLAN_PAR_DEFAUT } from '../../lib/planComptable'
import { paiementsDesPieces } from '../../lib/rattachement'
import { CAISSE_ABSENTE } from '../../lib/recettesDeCaisse'
import { modeleDeTest } from '../../test/modeles'
import { ventesFactureesVides } from '../../test/ventesFacturees'
import { SORTIES_ABSENTES } from '../../lib/sortieDImmobilisation'
import { VEHICULES_AU_REEL_ABSENTS } from '../../lib/vehiculesAuReelDeLa2035'
import { REGLE_DU_TIERS_D_HIER } from '../../lib/tiersDesPiecesEnSante'

// LA SECTION « ÉCRITURES DE L'EXPERT-COMPTABLE » (EL5) : ce qu'aucun calcul pur ne voit — une lecture partielle n'offre AUCUN
// geste ; le refus du module se dit avant le clic et retient le bouton ; deux clics dans le même `act` ne font qu'UN appel ; la
// confirmation nomme ce qui part ; le retrait passe par sa fonction seule, contre la version lue.

const faux = vi.hoisted(() => ({
  rpcs: [] as { nom: string; args: Record<string, unknown> }[],
  erreur: null as { message: string } | null,
  tables: [] as string[],
  // Le drapeau de la contre-passation (EL7) : baissé pour les tests d'EL5, qui gardent ainsi leur état éprouvé quel que soit
  // celui du dépôt ; levé par ceux d'EL7, plus bas.
  contrePassation: false,
  // Les fichiers texte que la section télécharge (l'état des écritures libres en CSV).
  telecharges: [] as { nom: string; contenu: string }[],
  // La 2035 que la lecture de Clôture rend au formulaire de la contre-passation (REPBASE2-Q1 (A)).
  la2035: { etat: 'en_cours' } as La2035DeLaContrePassation,
  // Le PDF de l'état : le vrai, sauf quand un cas pose son échec (pdf-lib, chargé à la demande, qui n'a pas pu se charger).
  echecDuPdf: null as Error | null,
  pdfs: 0,
  // La liste que la section relit elle-même après une coupure, pour juger si l'écriture neuve est passée.
  relue: { dossierId: 'd1', etat: 'illisibles', motif: 'la lecture a échoué' } as LectureDesEcrituresLibres,
  relectures: 0,
  // Les déductions du médecin que l'évaluation du blanchissage lit (BLANCH-Q2 (A)) : absentes par défaut, celles d'un médecin
  // de secteur 1 qui a choisi les 2 % dans leurs cas, plus bas.
  deductions: { dossierId: 'd1', etat: 'absentes' } as import('../../lib/deductionsDuMedecinLecture').LectureDesDeductionsDuMedecin | null,
  lecturesDesDeductions: [] as string[],
}))
vi.mock('../../lib/deductionsDuMedecinLecture', () => ({
  // `null` : une lecture qui ne revient pas.
  lireLesDeductionsDuMedecin: (dossierId: string) => {
    faux.lecturesDesDeductions.push(dossierId)
    return faux.deductions === null ? new Promise(() => {}) : Promise.resolve(faux.deductions)
  },
}))
vi.mock('../../lib/ecrituresLibresLecture', async (original) => {
  const m = await original<typeof import('../../lib/ecrituresLibresLecture')>()
  return { ...m, lireLesEcrituresLibres: async () => { faux.relectures += 1; return faux.relue } }
})
vi.mock('./useClotureDuDossier', () => ({ useClotureDuDossier: () => ({ la2035DeLaContrePassation: faux.la2035 }) }))
vi.mock('../../lib/fec', async (original) => {
  const m = await original<typeof import('../../lib/fec')>()
  return { ...m, telechargerTexte: (nom: string, contenu: string) => { faux.telecharges.push({ nom, contenu }) } }
})
vi.mock('../../lib/etatDesEcrituresLibres', async (original) => {
  const m = await original<typeof import('../../lib/etatDesEcrituresLibres')>()
  return {
    ...m,
    pdfDeLEtat: (...args: Parameters<typeof m.pdfDeLEtat>) => ++faux.pdfs && faux.echecDuPdf ? Promise.reject(faux.echecDuPdf) : m.pdfDeLEtat(...args),
  }
})
vi.mock('../../lib/contrePassationDesEcrituresLibres', async (original) => {
  const m = await original<typeof import('../../lib/contrePassationDesEcrituresLibres')>()
  return { ...m, get CONTRE_PASSATION_DES_ECRITURES_LIBRES_PREVUE() { return faux.contrePassation } }
})
vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: (nom: string, args: Record<string, unknown>) => {
      faux.rpcs.push({ nom, args })
      return new Promise((r) => setTimeout(() => r({ data: 'e-neuve', error: faux.erreur }), 0))
    },
    from: (table: string) => { faux.tables.push(table); throw new Error('aucune lecture ici') },
  },
}))

const ECRITURE: EcritureLibreDeLEtat = {
  id: 'e1', dossier_id: 'd1', exercice: 2025, numero: 1, date: '2025-06-30', libelle: 'Part privée', motif: 'Usage mixte',
  lignes: [
    { compte: '108000', sens: 'debit', centimes: 12000, poste_2035: null, compte_lib: null },
    { compte: '626200', sens: 'credit', centimes: 12000, poste_2035: 'Fournitures de bureau', compte_lib: null },
  ],
  avec_extourne: false, piece_citee_id: null, version: 4, cree_par: 'u1', cree_le: '2025-07-01T10:00:00Z', modifie_par: null, modifie_le: null,
}
const LUES: LectureDesEcrituresLibres = { dossierId: 'd1', etat: 'lues', ecritures: [ECRITURE], auteurs: new Map([['u1', 'expert@exemple.fr']]), motifDesAuteurs: null }

// Des pièces VALIDÉES du dossier, telles que l'onglet les lit, et une d'un autre dossier qui ne doit jamais se proposer.
const piece = (o: Partial<Piece>): Piece => ({
  id: 'p1', dossier_id: 'd1', uploaded_by: null, source: 'upload', storage_path: 'd1/fictif.pdf', nom_fichier: 'fichier-fictif.pdf',
  storage_hash: null, date_piece: '2025-06-12', tiers: 'Papeterie fictive', montant_ht: 42.5, montant_tva: 0, montant_ttc: 42.5,
  devise: 'EUR', montant_devise: null, taux_change: null, conversion_source: null, categorie_id: null, sous_dossier_id: null,
  type_piece: 'achat', statut: 'validee', confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null,
  lisible_path: null, identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null,
  vente_hors_des_factures: false, created_at: '2025-06-13T09:00:00Z', updated_at: '2025-06-13T09:00:00Z', ...o,
})
const PIECES: Piece[] = [
  piece({}),
  piece({ id: 'p2', date_piece: '2025-09-01', tiers: 'Énergie fictive', montant_ttc: 120 }),
  piece({ id: 'p9', dossier_id: 'd2', tiers: 'Autre dossier fictif' }),
  // Une pièce « à valider » du dossier : proposée, et dite telle (ELQ8-Q1 (B)).
  piece({ id: 'p4', date_piece: '2025-11-20', tiers: 'Loyer fictif', montant_ttc: 800, statut: 'a_valider' }),
]

const relire = vi.fn(async () => {})
const REGLAGES = { assujettiTva: false, periodiciteTva: 'trimestrielle' as const, modele: modeleDeTest('tresorerie'), ventesParLesFactures: false, tiersDesPieces: REGLE_DU_TIERS_D_HIER }
function monter(
  lecture: LectureDesEcrituresLibres | null,
  o: { ouverture?: string | null | undefined; pieces?: Piece[]; piecesIncompletes?: string | null } = {},
) {
  const ouverture = 'ouverture' in o ? o.ouverture : null
  return render(
    <EcrituresLibresSection dossierId="d1" annee={2025} mode="tresorerie" lecture={lecture} frontiere={null} ouverture={ouverture}
      categories={[]} pieces={o.pieces ?? []} piecesIncompletes={o.piecesIncompletes ?? null} relecture={false} relire={relire} reglagesDeLa2035={REGLAGES} compteDeLExploitant="108000" />,
  )
}

function saisir(libelle: string, ligne: number, champ: 'Compte' | 'Montant', valeur: string) {
  const fieldset = screen.getByRole('group', { name: `Ligne ${ligne}` })
  const input = Array.from(fieldset.querySelectorAll('label')).find((l) => l.textContent?.startsWith(champ))?.querySelector('input')
  if (!input) throw new Error(`${libelle} : champ ${champ} introuvable`)
  fireEvent.change(input, { target: { value: valeur } })
}

function remplirUneEcritureEquilibree() {
  fireEvent.click(screen.getByText('Nouvelle écriture libre'))
  fireEvent.change(screen.getByLabelText('Libellé'), { target: { value: 'Reclassement' } })
  fireEvent.change(screen.getByLabelText(/^Motif/), { target: { value: 'Mauvais compte' } })
  saisir('débit', 1, 'Compte', '6262')
  saisir('débit', 1, 'Montant', '50')
  saisir('crédit', 2, 'Compte', '6061')
  saisir('crédit', 2, 'Montant', '50')
}

beforeEach(() => {
  faux.rpcs = []
  faux.erreur = null
  faux.tables = []
  faux.contrePassation = false
  faux.telecharges = []
  faux.echecDuPdf = null
  faux.pdfs = 0
  faux.relue = { dossierId: 'd1', etat: 'illisibles', motif: 'la lecture a échoué' }
  faux.relectures = 0
  relire.mockClear()
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})

describe('EcrituresLibresSection (EL5)', () => {
  it('pas encore revenue : « Chargement… », aucun geste', () => {
    monter(null)
    expect(screen.getByText('Chargement…')).toBeDefined()
    expect(screen.queryByText('Nouvelle écriture libre')).toBeNull()
  })

  it('lue en partie : le motif, et AUCUN geste — ni saisie, ni retrait, ni état', () => {
    monter({ dossierId: 'd1', etat: 'illisibles', motif: 'lecture interrompue après 500 lignes' })
    expect(screen.getByText(/lecture interrompue après 500/)).toBeDefined()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  // ELRA-Q1 (A), réponse du cabinet du 28/11/2026 : l'état des écritures libres ne part pas sur des pièces lues en partie.
  it('les pièces lues en partie : les deux boutons de l’état retenus, la phrase dite ; un clic ne télécharge rien', () => {
    monter(LUES, { pieces: PIECES, piecesIncompletes: 'lecture refusée' })
    for (const nom of ['État des écritures libres (CSV)', 'État des écritures libres (PDF)']) {
      expect((screen.getByText(nom) as HTMLButtonElement).disabled, nom).toBe(true)
      fireEvent.click(screen.getByText(nom))
    }
    expect(faux.telecharges).toEqual([])
    expect(screen.getByText(/Les pièces du dossier ne sont pas lues en entier \(lecture refusée\) : l’état des écritures libres ne se télécharge pas/))
      .toBeDefined()
    cleanup()
    monter(LUES, { pieces: PIECES })
    expect((screen.getByText('État des écritures libres (CSV)') as HTMLButtonElement).disabled).toBe(false)
    expect(screen.queryByText(/l’état des écritures libres ne se télécharge pas/)).toBeNull()
  })

  // ELRA-Q2 (A), réponse du cabinet du 28/11/2026 : la phrase d'EL-Q7 (A), adaptée, sous le libellé d'un compte saisi.
  it('le libellé d’un compte saisi : la phrase du FEC dite sous lui, sans rien retenir', () => {
    monter(LUES)
    remplirUneEcritureEquilibree()
    expect(screen.queryByText(/Ce libellé de compte part au FEC/)).toBeNull()
    const fieldset = screen.getByRole('group', { name: 'Ligne 1' })
    const champ = Array.from(fieldset.querySelectorAll('label')).find((l) => l.textContent?.startsWith('Libellé du compte'))!.querySelector('input')!
    fireEvent.change(champ, { target: { value: 'Compte d’attente' } })
    const phrase = within(fieldset).getByText(/Ce libellé de compte part au FEC : il ne porte jamais le nom d’un patient/)
    expect(champ.getAttribute('aria-describedby')).toBe(phrase.id)
    expect((screen.getByText('Passer l’écriture') as HTMLButtonElement).disabled).toBe(false)
  })

  it('une lecture d’un autre dossier ne se montre pas', () => {
    monter({ ...LUES, dossierId: 'd2' })
    expect(screen.queryByText('Part privée')).toBeNull()
  })

  it('l’absence (le drapeau baissé) : rien ne se monte', () => {
    const { container } = monter({ dossierId: 'd1', etat: 'absentes' })
    expect(container.innerHTML).toBe('')
  })

  it('la liste de l’exercice : sa référence, ses lignes, son effet sur la 2035, son auteur', () => {
    monter(LUES)
    expect(screen.getByText('EL2025-0001')).toBeDefined()
    expect(screen.getByText(/2035 : Fournitures de bureau/)).toBeDefined()
    expect(screen.getByText(/expert@exemple\.fr/)).toBeDefined()
  })

  it('le refus se dit avant le clic et retient le bouton ; l’équilibre se lit', () => {
    monter(LUES)
    fireEvent.click(screen.getByText('Nouvelle écriture libre'))
    saisir('banque', 1, 'Compte', '512')
    saisir('banque', 1, 'Montant', '10')
    expect(screen.getByText(/Le 512 est le compte du relevé/)).toBeDefined()
    expect(screen.getByText(/écart de/)).toBeDefined()
    expect((screen.getByText('Passer l’écriture') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByText('Passer l’écriture'))
    expect(faux.rpcs).toHaveLength(0)
  })

  it('sans à-nouveaux lus en entier, aucune saisie ne s’ouvre', () => {
    monter(LUES, { ouverture: undefined })
    expect((screen.getByText('Nouvelle écriture libre') as HTMLButtonElement).disabled).toBe(true)
  })

  it('deux clics dans le même act : UN appel, par la fonction seule, la confirmation qui nomme les lignes', async () => {
    monter(LUES)
    remplirUneEcritureEquilibree()
    const bouton = screen.getByText('Passer l’écriture')
    expect((bouton as HTMLButtonElement).disabled).toBe(false)
    await act(async () => {
      fireEvent.click(bouton)
      fireEvent.click(bouton)
      await new Promise((r) => setTimeout(r, 5))
    })
    expect(faux.rpcs).toHaveLength(1)
    expect(faux.rpcs[0].nom).toBe('enregistrer_ecriture_libre')
    expect(faux.rpcs[0].args).toMatchObject({ p_dossier_id: 'd1', p_version_lue: null })
    expect((faux.rpcs[0].args.p_ecritures as unknown[]).length).toBe(1)
    const confirmation = vi.mocked(window.confirm).mock.calls[0][0] as string
    expect(confirmation).toContain('626200')
    expect(confirmation).toContain('606100')
    expect(confirmation).toContain('Total : débit')
    expect(relire).toHaveBeenCalledTimes(1)
    expect(faux.tables).toEqual([])
  })

  it('le montant d’une ligne se lit par la règle commune : « 1 234,56 » passe, « 12 50 » retient le geste', () => {
    monter(LUES)
    remplirUneEcritureEquilibree()
    saisir('débit', 1, 'Montant', '12 50')
    expect((screen.getByText('Passer l’écriture') as HTMLButtonElement).disabled).toBe(true)
    saisir('débit', 1, 'Montant', '1 234,56')
    saisir('crédit', 2, 'Montant', '1 234,56 €')
    expect((screen.getByText('Passer l’écriture') as HTMLButtonElement).disabled).toBe(false)
    expect(faux.rpcs).toEqual([])
  })

  it('une confirmation refusée n’écrit rien', () => {
    vi.mocked(window.confirm).mockReturnValue(false)
    monter(LUES)
    remplirUneEcritureEquilibree()
    fireEvent.click(screen.getByText('Passer l’écriture'))
    expect(faux.rpcs).toHaveLength(0)
  })

  it('le refus de la base se dit', async () => {
    faux.erreur = { message: 'Accès refusé à ce dossier.' }
    monter(LUES)
    remplirUneEcritureEquilibree()
    await act(async () => {
      fireEvent.click(screen.getByText('Passer l’écriture'))
      await new Promise((r) => setTimeout(r, 5))
    })
    expect(screen.getByText(/Accès refusé à ce dossier/)).toBeDefined()
  })

  // UNE CONNEXION COUPÉE (relecture adverse du 12/12/2026) : la base a pu passer l'écriture sans que la réponse revienne. L'écran
  // disait « L’écriture n’a pas été passée : La connexion … a peut-être abouti » — un constat que la suite contredit — et le formulaire,
  // resté ouvert sur une écriture NEUVE (sans identifiant), la passait une seconde fois au clic suivant : deux numéros, jusque dans le
  // FEC et la 2035. La section relit la liste et juge ; tant qu'elle n'a pas pu, rien ne se repasse.
  const passer = async () => {
    await act(async () => {
      fireEvent.click(screen.getByText(/Passer l’écriture|Vérifier si l’écriture est passée/))
      await new Promise((r) => setTimeout(r, 5))
    })
  }
  const NEUVE_RELUE: EcritureLibreDeLEtat = {
    ...ECRITURE, id: 'e-neuve', numero: 2, date: '2025-12-31', libelle: 'Reclassement', motif: 'Mauvais compte',
    lignes: [
      { compte: '626200', sens: 'debit', centimes: 5000, poste_2035: null, compte_lib: null },
      { compte: '606100', sens: 'credit', centimes: 5000, poste_2035: null, compte_lib: null },
    ],
  }

  it('une réponse perdue, la liste relue sans pouvoir juger : « peut-être passée », aucun second passage, le bouton vérifie', async () => {
    faux.erreur = { message: 'TypeError: Load failed' }
    monter(LUES)
    remplirUneEcritureEquilibree()
    await passer()
    expect(screen.getByText(/l’écriture est peut-être passée\./)).toBeDefined()
    expect(screen.queryByText(/n’a pas été passée|Load failed/)).toBeNull()
    expect(relire).toHaveBeenCalledTimes(1)
    expect(faux.rpcs).toHaveLength(1)
    // Un second clic ne repasse RIEN : il relit. Rouge avant : le formulaire repassait l'écriture, un doublon.
    await passer()
    await passer()
    expect(faux.rpcs).toHaveLength(1)
    expect(faux.relectures).toBe(3)
    expect(screen.getByText('Vérifier si l’écriture est passée')).toBeDefined()
  })

  it('une réponse perdue, la liste relue la porte : écriture passée, formulaire fermé', async () => {
    faux.erreur = { message: 'TypeError: Load failed' }
    faux.relue = { dossierId: 'd1', etat: 'lues', ecritures: [ECRITURE, NEUVE_RELUE], auteurs: new Map(), motifDesAuteurs: null }
    monter(LUES)
    remplirUneEcritureEquilibree()
    await passer()
    expect(screen.getByText(/Écriture libre passée : la connexion s’était coupée avant la réponse/)).toBeDefined()
    expect(screen.queryByText('Passer l’écriture')).toBeNull()
    expect(faux.rpcs).toHaveLength(1)
  })

  it('une réponse perdue, la liste relue ne la porte pas : dite non passée, le formulaire reste et se repasse', async () => {
    faux.erreur = { message: 'TypeError: Load failed' }
    faux.relue = { dossierId: 'd1', etat: 'lues', ecritures: [ECRITURE], auteurs: new Map(), motifDesAuteurs: null }
    monter(LUES)
    remplirUneEcritureEquilibree()
    await passer()
    expect(screen.getByText(/L’écriture n’a pas été passée : la connexion s’était coupée avant la réponse, et la liste relue ne la porte pas/)).toBeDefined()
    faux.erreur = null
    await passer()
    expect(faux.rpcs).toHaveLength(2)
  })

  it('un retrait dont la réponse se perd : « peut-être retirée », jamais « n’a pas été retirée »', async () => {
    faux.erreur = { message: 'TypeError: Failed to fetch' }
    monter(LUES)
    await act(async () => {
      fireEvent.click(screen.getByText('Retirer'))
      await new Promise((r) => setTimeout(r, 5))
    })
    expect(screen.getByText(/La connexion à internet s’est coupée avant la réponse : l’écriture est peut-être retirée\./)).toBeDefined()
    expect(screen.queryByText(/n’a pas été retirée|Failed to fetch/)).toBeNull()
  })

  // Le PDF de l'état passe par pdf-lib, chargé à la demande : son chargement raté (réseau coupé, application republiée) restait
  // une promesse rejetée sans un mot à l'écran.
  it('le PDF de l’état dont pdf-lib ne se charge pas : la phrase du morceau, en français ; deux clics, un seul essai', async () => {
    faux.echecDuPdf = new TypeError('Failed to fetch dynamically imported module: https://compta.example/assets/pdf-lib.js')
    monter(LUES)
    const bouton = screen.getByText('État des écritures libres (PDF)')
    await act(async () => {
      fireEvent.click(bouton)
      fireEvent.click(bouton)
      await new Promise((r) => setTimeout(r, 5))
    })
    expect(screen.getByText(MORCEAU_NON_CHARGE)).toBeDefined()
    expect(screen.queryByText(/dynamically imported/)).toBeNull()
    expect(faux.pdfs).toBe(1)
  })

  it('le retrait : sa fonction seule, contre la version lue, un seul appel pour deux clics', async () => {
    monter(LUES)
    const bouton = screen.getByText('Retirer')
    await act(async () => {
      fireEvent.click(bouton)
      fireEvent.click(bouton)
      await new Promise((r) => setTimeout(r, 5))
    })
    expect(faux.rpcs).toEqual([{ nom: 'retirer_ecriture_libre', args: { p_id: 'e1', p_version_lue: 4 } }])
    expect(vi.mocked(window.confirm).mock.calls[0][0]).toContain('EL2025-0001')
  })

  it('« Modifier » remplit le formulaire et retient la version lue', async () => {
    monter(LUES)
    fireEvent.click(screen.getByText('Modifier'))
    expect(screen.getByText('Remplacer la version 4')).toBeDefined()
    await act(async () => {
      fireEvent.click(screen.getByText('Remplacer l’écriture'))
      await new Promise((r) => setTimeout(r, 5))
    })
    expect(faux.rpcs[0].args).toMatchObject({ p_version_lue: 4 })
    expect((faux.rpcs[0].args.p_ecriture as { id: string }).id).toBe('e1')
  })

  // RELECTURE ADVERSE DU 28/11/2026 : le choix du poste ne se montre que sur une ligne de charge ou de produit ; le compte changé
  // vers un compte de bilan (ou vers l'autre classe), le poste restait dans la saisie, invisible — le refus de la base se disait
  // sous la ligne, et rien à l'écran ne permettait de le lever. Un poste devenu sans objet se remet à « hors de la 2035 ».
  it('un compte changé vers une classe que le poste ne sert pas : le poste se remet à « hors de la 2035 », aucun refus caché', async () => {
    monter(LUES)
    fireEvent.click(screen.getByText('Modifier'))
    saisir('crédit', 2, 'Compte', '401000')
    expect(screen.queryByText(/Seule une ligne de charge ou de produit/)).toBeNull()
    saisir('crédit', 2, 'Compte', '706000')
    expect(screen.queryByText(/Ce poste n’est pas un poste de la 2035/)).toBeNull()
    expect((screen.getByText('Remplacer l’écriture') as HTMLButtonElement).disabled).toBe(false)
    await act(async () => {
      fireEvent.click(screen.getByText('Remplacer l’écriture'))
      await new Promise((r) => setTimeout(r, 5))
    })
    const lignes = (faux.rpcs[0].args.p_ecriture as { lignes: { compte: string; poste_2035: string | null }[] }).lignes
    expect(lignes[1]).toMatchObject({ compte: '706000', poste_2035: null })
  })

  it('un compte de la même classe garde son poste', () => {
    monter(LUES)
    fireEvent.click(screen.getByText('Modifier'))
    saisir('crédit', 2, 'Compte', '626100')
    const selects = screen.getByRole('group', { name: 'Ligne 2' }).querySelectorAll('select')
    expect((selects[selects.length - 1] as HTMLSelectElement).value).toBe('Fournitures de bureau')
  })

  describe('la pièce citée, facultative (EL-Q8 (A))', () => {
    async function passer() {
      await act(async () => {
        fireEvent.click(screen.getByText('Passer l’écriture'))
        await new Promise((r) => setTimeout(r, 5))
      })
    }

    it('lues en entier : le choix propose les pièces du dossier, « à valider » comprises (ELQ8-Q1 (B)) ; la pièce choisie part et la confirmation la nomme', async () => {
      monter(LUES, { pieces: PIECES })
      remplirUneEcritureEquilibree()
      expect(screen.getByText(/Pièce justificative/)).toBeDefined()
      fireEvent.click(screen.getByRole('button', { name: 'Choisir une pièce du dossier' }))
      const liste = screen.getByRole('list', { name: 'Choisir une pièce du dossier' })
      expect(liste.textContent).toContain('01/09/2025 — Énergie fictive')
      expect(liste.textContent).toContain('12/06/2025 — Papeterie fictive')
      expect(liste.textContent).not.toContain('Autre dossier fictif')
      expect(liste.textContent).not.toContain('fichier-fictif.pdf')
      expect(liste.textContent).toMatch(/20\/11\/2025 — Loyer fictif.*800,00\s€ TTC · Dépense · à valider/)
      fireEvent.click(screen.getByRole('button', { name: /01\/09\/2025 — Énergie fictive/ }))
      expect(screen.getByRole('button', { name: 'Ne rien citer' })).toBeDefined()
      await passer()
      expect(faux.rpcs).toHaveLength(1)
      expect((faux.rpcs[0].args.p_ecriture as { piece_citee_id: string | null }).piece_citee_id).toBe('p2')
      expect(vi.mocked(window.confirm).mock.calls[0][0]).toContain('Pièce citée : 01/09/2025 — Énergie fictive')
    })

    it('sans pièce choisie, l’écriture part sans pièce, et la confirmation le dit', async () => {
      monter(LUES, { pieces: PIECES })
      remplirUneEcritureEquilibree()
      await passer()
      expect((faux.rpcs[0].args.p_ecriture as { piece_citee_id: string | null }).piece_citee_id).toBeNull()
      expect(vi.mocked(window.confirm).mock.calls[0][0]).toContain('Aucune pièce citée')
    })

    it('lues en partie : aucun choix, le motif dit, et rien n’empêche de passer l’écriture sans pièce', async () => {
      monter(LUES, { pieces: PIECES, piecesIncompletes: '3 lignes lues sur 9 annoncées' })
      remplirUneEcritureEquilibree()
      // Le motif se dit au choix de la pièce, et sous les boutons de l'état, retenus (ELRA-Q1 (A)).
      expect(screen.getAllByText(/3 lignes lues sur 9/)).toHaveLength(2)
      expect(screen.queryByRole('button', { name: 'Choisir une pièce du dossier' })).toBeNull()
      expect((screen.getByText('Passer l’écriture') as HTMLButtonElement).disabled).toBe(false)
      await passer()
      expect((faux.rpcs[0].args.p_ecriture as { piece_citee_id: string | null }).piece_citee_id).toBeNull()
    })

    it('la liste nomme la pièce citée ; « Modifier » la garde, « Ne rien citer » la retire de ce qui part', async () => {
      monter({ ...LUES, ecritures: [{ ...ECRITURE, piece_citee_id: 'p1' }] }, { pieces: PIECES })
      expect(screen.getByText('Pièce citée : 12/06/2025 — Papeterie fictive (42,50 € TTC · Dépense).')).toBeDefined()
      fireEvent.click(screen.getByText('Modifier'))
      fireEvent.click(screen.getByRole('button', { name: 'Ne rien citer' }))
      await act(async () => {
        fireEvent.click(screen.getByText('Remplacer l’écriture'))
        await new Promise((r) => setTimeout(r, 5))
      })
      expect((faux.rpcs[0].args.p_ecriture as { piece_citee_id: string | null }).piece_citee_id).toBeNull()
    })

    it('la pièce citée d’une écriture relue, les pièces lues en partie : elle reste citée et se dit sans être devinée', async () => {
      monter({ ...LUES, ecritures: [{ ...ECRITURE, piece_citee_id: 'p1' }] }, { pieces: PIECES, piecesIncompletes: 'lecture refusée' })
      expect(screen.getByText(/celle qui est déjà citée \(les pièces du dossier ne sont pas lues en entier\)/)).toBeDefined()
      fireEvent.click(screen.getByText('Modifier'))
      await act(async () => {
        fireEvent.click(screen.getByText('Remplacer l’écriture'))
        await new Promise((r) => setTimeout(r, 5))
      })
      expect((faux.rpcs[0].args.p_ecriture as { piece_citee_id: string | null }).piece_citee_id).toBe('p1')
    })
  })
})

// EL7 : LA CONTRE-PASSATION D'UNE ÉCRITURE FIGÉE, le drapeau levé. Ce qu'aucun calcul pur ne voit : une écriture figée ne s'offre
// plus à « Modifier » ni à « Retirer », elle s'offre à « Contre-passer » ; ce que son état retient se dit avant le clic ; le
// formulaire propose, le refus du module retient le bouton ; deux clics dans le même `act` ne font qu'UN appel, par la fonction
// seule, contre la version lue ; la confirmation nomme ce qui part ; une contre-passation ne se modifie pas, elle se retire.
describe('EcrituresLibresSection — la contre-passation (EL7)', () => {
  const CONTRE: EcritureLibreDeLEtat = {
    ...ECRITURE, id: 'c1', exercice: 2026, numero: 1, date: '2026-01-01', libelle: 'Contre-passation de EL2025-0001 — Part privée',
    motif: 'Le téléphone était personnel.', version: 1, contre_passe_id: 'e1',
    lignes: [
      { compte: '108000', sens: 'credit', centimes: 12000, poste_2035: null, compte_lib: null },
      { compte: '626200', sens: 'debit', centimes: 12000, poste_2035: null, compte_lib: null },
    ],
  }
  const lues = (ecritures: EcritureLibreDeLEtat[]): LectureDesEcrituresLibres => ({ ...LUES, ecritures })
  function monterFigee(lecture: LectureDesEcrituresLibres, o: { annee?: number; frontiere?: string | null } = {}) {
    return render(
      <EcrituresLibresSection dossierId="d1" annee={o.annee ?? 2025} mode="tresorerie" lecture={lecture}
        frontiere={'frontiere' in o ? o.frontiere ?? null : '2025-12-31'} ouverture={null} categories={[]} pieces={[]}
        piecesIncompletes={null} relecture={false} relire={relire} reglagesDeLa2035={REGLAGES} compteDeLExploitant="108000" />,
    )
  }
  const ouvrir = () => fireEvent.click(screen.getByText('Contre-passer'))
  const motif = (texte: string) => fireEvent.change(screen.getByLabelText(/^Motif de la contre-passation/), { target: { value: texte } })
  const lignesProposees = () => screen.getByRole('list', { name: 'Lignes de la contre-passation' }).textContent ?? ''

  beforeEach(() => { faux.contrePassation = true })

  it('l’état en CSV nomme l’écriture contre-passée d’après le lien, le libellé changé ; baissé, l’état d’hier (RA253-Q1 (A))', () => {
    const renommee = { ...CONTRE, libelle: 'Annulation de la part privée' }
    monterFigee(lues([ECRITURE, renommee]), { annee: 2026 })
    fireEvent.click(screen.getByText('État des écritures libres (CSV)'))
    expect(faux.telecharges.map((t) => t.nom)).toEqual(['etat-des-ecritures-libres-2026.csv'])
    const rangs = faux.telecharges[0].contenu.slice(1).split('\r\n')
    expect(rangs[0]).toContain(';Extourne au 1er janvier;Contre-passation;Version;')
    expect(rangs.slice(1).map((r) => r.split(';')[10])).toEqual(['Contre-passe EL2025-0001 du 30/06/2025', 'Contre-passe EL2025-0001 du 30/06/2025'])
    cleanup()
    faux.contrePassation = false
    faux.telecharges = []
    monterFigee(lues([ECRITURE, renommee]), { annee: 2026 })
    fireEvent.click(screen.getByText('État des écritures libres (CSV)'))
    expect(faux.telecharges[0].contenu).not.toContain('Contre-passe ')
    expect(faux.telecharges[0].contenu.slice(1).split('\r\n')[0]).not.toContain('Contre-passation')
  })

  it('le drapeau baissé, la même écriture figée : les deux gestes d’EL5, aucune contre-passation', () => {
    faux.contrePassation = false
    monterFigee(LUES)
    expect(screen.getByText('Modifier')).toBeDefined()
    expect(screen.getByText('Retirer')).toBeDefined()
    expect(screen.queryByText('Contre-passer')).toBeNull()
  })

  it('levé : une écriture figée ne se modifie ni ne se retire, elle se contre-passe ; ouverte, ses gestes d’hier', () => {
    monterFigee(LUES)
    expect(screen.queryByText('Modifier')).toBeNull()
    expect(screen.queryByText('Retirer')).toBeNull()
    expect(screen.getByText('Contre-passer')).toBeDefined()
    expect(screen.getByText('Figée par la validation de 2025.')).toBeDefined()
    cleanup()
    monterFigee(LUES, { frontiere: null })
    expect(screen.getByText('Modifier')).toBeDefined()
    expect(screen.queryByText('Contre-passer')).toBeNull()
  })

  it('le formulaire propose le premier jour de l’exercice ouvert et le libellé ; le motif manque : le refus retient le bouton', () => {
    monterFigee(LUES)
    ouvrir()
    expect((screen.getByLabelText('Date de la contre-passation') as HTMLInputElement).value).toBe('2026-01-01')
    expect((screen.getByLabelText('Libellé de la contre-passation') as HTMLInputElement).value).toBe('Contre-passation de EL2025-0001 — Part privée')
    expect(screen.getByText(/Le motif de l’écriture tient en 1 à 2 000 caractères/)).toBeDefined()
    const bouton = screen.getByText('Contre-passer l’écriture') as HTMLButtonElement
    expect(bouton.disabled).toBe(true)
    fireEvent.click(bouton)
    expect(faux.rpcs).toHaveLength(0)
    // Les lignes au sens inverse, hors de la 2035 d'emblée.
    expect(lignesProposees()).toContain('108000 : crédit')
    expect(lignesProposees()).toContain('626200 : débit 120,00')
    expect(lignesProposees()).toContain('2035 : hors de la 2035')
  })

  it('une date de l’exercice validé se refuse avant le clic', () => {
    monterFigee(LUES)
    ouvrir()
    motif('Elle était fausse.')
    fireEvent.change(screen.getByLabelText('Date de la contre-passation'), { target: { value: '2025-12-31' } })
    expect(screen.getByText(/Cette date est dans un exercice validé/)).toBeDefined()
    expect((screen.getByText('Contre-passer l’écriture') as HTMLButtonElement).disabled).toBe(true)
  })

  it('deux clics dans le même act : UN appel, par la fonction seule, contre la version lue ; la confirmation nomme ce qui part', async () => {
    monterFigee(LUES)
    ouvrir()
    motif('  Elle était fausse.  ')
    const bouton = screen.getByText('Contre-passer l’écriture')
    await act(async () => {
      fireEvent.click(bouton)
      fireEvent.click(bouton)
      await new Promise((r) => setTimeout(r, 5))
    })
    expect(faux.rpcs).toHaveLength(1)
    expect(faux.rpcs[0]).toEqual({ nom: 'contre_passer_ecriture_libre', args: {
      p_id: 'e1', p_version_lue: 4,
      p_contre_passation: { date: '2026-01-01', libelle: 'Contre-passation de EL2025-0001 — Part privée', motif: 'Elle était fausse.', hors_de_la_2035: true },
      p_ecritures: [{ date: '2026-01-01', journal: 'OD', libelle: 'Contre-passation de EL2025-0001 — Part privée',
        lignes: [{ compte: '108000', sens: 'credit', centimes: 12000 }, { compte: '626200', sens: 'debit', centimes: 12000 }] }],
    } })
    const confirmation = vi.mocked(window.confirm).mock.calls[0][0] as string
    expect(confirmation).toContain('Contre-passer l’écriture libre EL2025-0001 du 30/06/2025')
    expect(confirmation).toContain('La 2035 de 2025, validée, ne change pas')
    expect(confirmation).toContain('Motif : Elle était fausse.')
    expect(relire).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Écriture libre EL2025-0001 contre-passée.')).toBeDefined()
    expect(faux.tables).toEqual([])
  })

  it('les postes de l’écriture d’origine, au sens inverse : le choix part tel quel', async () => {
    monterFigee(LUES)
    ouvrir()
    motif('Elle était fausse.')
    fireEvent.click(screen.getByLabelText(/Les postes de l’écriture d’origine/))
    expect(lignesProposees()).toContain('2035 : Fournitures de bureau')
    await act(async () => {
      fireEvent.click(screen.getByText('Contre-passer l’écriture'))
      await new Promise((r) => setTimeout(r, 5))
    })
    expect((faux.rpcs[0].args.p_contre_passation as { hors_de_la_2035: boolean }).hors_de_la_2035).toBe(false)
  })

  it('une confirmation refusée n’écrit rien ; le refus de la base se dit', async () => {
    vi.mocked(window.confirm).mockReturnValue(false)
    monterFigee(LUES)
    ouvrir()
    motif('Elle était fausse.')
    fireEvent.click(screen.getByText('Contre-passer l’écriture'))
    expect(faux.rpcs).toHaveLength(0)
    vi.mocked(window.confirm).mockReturnValue(true)
    faux.erreur = { message: 'Cette écriture libre a déjà sa contre-passation : une écriture ne se contre-passe qu’une fois.' }
    await act(async () => {
      fireEvent.click(screen.getByText('Contre-passer l’écriture'))
      await new Promise((r) => setTimeout(r, 5))
    })
    expect(screen.getByText(/L’écriture n’a pas été contre-passée : Cette écriture libre a déjà sa contre-passation/)).toBeDefined()
  })

  it('ce que l’état retient se dit avant le clic : extournée, ou déjà contre-passée (la mention le dit)', () => {
    monterFigee(lues([{ ...ECRITURE, date: '2025-12-31', avec_extourne: true }]))
    expect(screen.queryByText('Contre-passer')).toBeNull()
    expect(screen.getByText(/son extourne la défait déjà/)).toBeDefined()
    cleanup()
    monterFigee(lues([ECRITURE, CONTRE]))
    expect(screen.queryByText('Contre-passer')).toBeNull()
    expect(screen.getByText('Contre-passée par EL2026-0001 du 01/01/2026.')).toBeDefined()
  })

  it('une contre-passation ouverte ne se modifie pas : elle se retire, et sa confirmation dit l’écriture qui redevient à contre-passer', async () => {
    monterFigee(lues([ECRITURE, CONTRE]), { annee: 2026 })
    expect(screen.getByText('Contre-passe EL2025-0001 du 30/06/2025.')).toBeDefined()
    expect(screen.queryByText('Modifier')).toBeNull()
    await act(async () => {
      fireEvent.click(screen.getByText('Retirer'))
      await new Promise((r) => setTimeout(r, 5))
    })
    expect(faux.rpcs).toEqual([{ nom: 'retirer_ecriture_libre', args: { p_id: 'c1', p_version_lue: 1 } }])
    expect(vi.mocked(window.confirm).mock.calls[0][0]).toContain('L’écriture EL2025-0001 qu’elle contre-passe redevient à contre-passer.')
  })
})

// REPBASE2-Q1 (A) : LA CASE QUE LA CONTRE-PASSATION « SOUS LES POSTES D'ORIGINE » RENDRAIT NÉGATIVE, dite avant le clic, sur la 2035
// que la lecture de Clôture rend (le moteur même) ; un avertissement, jamais un refus ; muet en le disant tant qu'elle n'est pas lue.
describe('EcrituresLibresSection — la case négative de la contre-passation (REPBASE2-Q1)', () => {
  const ACHAT: EcritureLibreDeLEtat = {
    ...ECRITURE, id: 'a1', libelle: 'Achat fictif',
    lignes: [
      { compte: '606100', sens: 'debit', centimes: 5000, poste_2035: 'Achats', compte_lib: null },
      { compte: '108000', sens: 'credit', centimes: 5000, poste_2035: null, compte_lib: null },
    ],
  }
  const lues: LectureDesEcrituresLibres = { ...LUES, ecritures: [ACHAT] }
  const la2035Lue: La2035DeLaContrePassation = {
    etat: 'lue',
    declarationDe: (annee, enPlus) => calculerDeclaration2035(
      annee, [], [], [], [], [], false, paiementsDesPieces([], [], [], []), [], [], PLAN_PAR_DEFAUT, ventesFactureesVides('d1'),
      { etat: 'sans_bascule' }, CAISSE_ABSENTE, avecDesEcrituresLibresEnPlus({ etat: 'lues', ecritures: [ACHAT], auteurs: new Map() }, enPlus), SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS),
  }
  function ouvrirLaContrePassation() {
    render(
      <EcrituresLibresSection dossierId="d1" annee={2025} mode="tresorerie" lecture={lues} frontiere="2025-12-31" ouverture={null}
        categories={[]} pieces={[]} piecesIncompletes={null} relecture={false} relire={relire} reglagesDeLa2035={REGLAGES} compteDeLExploitant="108000" />,
    )
    fireEvent.click(screen.getByText('Contre-passer'))
    fireEvent.change(screen.getByLabelText(/^Motif de la contre-passation/), { target: { value: 'Elle était fausse.' } })
  }

  beforeEach(() => { faux.contrePassation = true; faux.la2035 = la2035Lue })

  it('hors de la 2035 (d’emblée) : rien ; sous les postes d’origine : la case dite, le bouton toujours offert', async () => {
    ouvrirLaContrePassation()
    expect(screen.queryByText(/rend négative/)).toBeNull()
    fireEvent.click(screen.getByLabelText(/Les postes de l’écriture d’origine/))
    const avis = screen.getByText(/Sous les postes d’origine, cette contre-passation rend négative une case de la 2035 de 2026/)
    expect(avis.className).toBe('alerte-tva')
    expect(avis.textContent).toContain('retiendra la validation de 2026')
    expect(avis.textContent).toMatch(/0,00\s€ → -50,00\s€|0,00\s€ → −50,00\s€/)
    const bouton = screen.getByText('Contre-passer l’écriture') as HTMLButtonElement
    expect(bouton.disabled).toBe(false)
    await act(async () => {
      fireEvent.click(bouton)
      await new Promise((r) => setTimeout(r, 5))
    })
    expect(faux.rpcs.map((r) => r.nom)).toEqual(['contre_passer_ecriture_libre'])
  })

  it('la 2035 pas encore lue, ou lue en partie : muet, et le disant', () => {
    faux.la2035 = { etat: 'en_cours' }
    ouvrirLaContrePassation()
    fireEvent.click(screen.getByLabelText(/Les postes de l’écriture d’origine/))
    expect(screen.getByText('Ce que ce choix fait aux cases de la 2035 de 2026 se calcule…')).toBeDefined()
    cleanup()
    faux.la2035 = { etat: 'illisible', motif: 'la caisse du dossier, lue en partie' }
    ouvrirLaContrePassation()
    fireEvent.click(screen.getByLabelText(/Les postes de l’écriture d’origine/))
    expect(screen.getByText(/ne se dit pas : la caisse du dossier, lue en partie/)).toBeDefined()
    expect(screen.queryByText(/rend négative/)).toBeNull()
  })
})

// Relecture adverse du 01/12/2026 : une date saisie dans l'exercice validé est refusée avant le clic ; l'avertissement ne doit pas
// promettre, en face du refus, que la carte « Case négative » « retiendra la validation » d'un exercice déjà validé.
describe('EcrituresLibresSection — la case négative ne se dit pas d’une date que la contre-passation refuse', () => {
  it('date dans l’exercice validé : le refus seul, aucun avertissement sur la 2035 de cet exercice', () => {
    faux.contrePassation = true
    const ACHAT: EcritureLibreDeLEtat = {
      ...ECRITURE, id: 'a1', libelle: 'Achat fictif',
      lignes: [
        { compte: '606100', sens: 'debit', centimes: 5000, poste_2035: 'Achats', compte_lib: null },
        { compte: '108000', sens: 'credit', centimes: 5000, poste_2035: null, compte_lib: null },
      ],
    }
    faux.la2035 = {
      etat: 'lue',
      declarationDe: (annee, enPlus) => calculerDeclaration2035(
        annee, [], [], [], [], [], false, paiementsDesPieces([], [], [], []), [], [], PLAN_PAR_DEFAUT, ventesFactureesVides('d1'),
        { etat: 'sans_bascule' }, CAISSE_ABSENTE, avecDesEcrituresLibresEnPlus({ etat: 'lues', ecritures: [], auteurs: new Map() }, enPlus), SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS),
    }
    render(
      <EcrituresLibresSection dossierId="d1" annee={2025} mode="tresorerie" lecture={{ ...LUES, ecritures: [ACHAT] }} frontiere="2025-12-31"
        ouverture={null} categories={[]} pieces={[]} piecesIncompletes={null} relecture={false} relire={relire} reglagesDeLa2035={REGLAGES} compteDeLExploitant="108000" />,
    )
    fireEvent.click(screen.getByText('Contre-passer'))
    fireEvent.change(screen.getByLabelText(/^Motif de la contre-passation/), { target: { value: 'Elle était fausse.' } })
    fireEvent.click(screen.getByLabelText(/Les postes de l’écriture d’origine/))
    expect(screen.getByText(/rend négative une case de la 2035 de 2026/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Date de la contre-passation'), { target: { value: '2025-12-31' } })
    expect(screen.queryByText(/retiendra la validation de 2025/)).toBeNull()
    expect(screen.queryByText(/de la 2035 de 2025/)).toBeNull()
  })
})

describe('EcrituresLibresSection — le blanchissage à domicile (BNC-067)', () => {
  const CATEGORIES = [{ id: 'c1', dossier_id: 'd1', code: 'divers', libelle: 'Divers', ordre: 1, compte_comptable: '618000', poste_2035: 'Autres frais divers de gestion' }]
  // `aNouveaux` faux : les à-nouveaux ne sont pas lus en entier (`ouverture` indéfinie).
  function monterAvecCategories(lecture: LectureDesEcrituresLibres, aNouveaux = true, mode: 'tresorerie' | 'engagement' = 'tresorerie') {
    const ouverture = aNouveaux ? null : undefined
    return render(
      <EcrituresLibresSection dossierId="d1" annee={2025} mode={mode} lecture={lecture} frontiere={null} ouverture={ouverture}
        categories={CATEGORIES} pieces={[]} piecesIncompletes={null} relecture={false} relire={relire} reglagesDeLa2035={REGLAGES}
        compteDeLExploitant="108000" />,
    )
  }
  function remplirLEvaluation() {
    fireEvent.click(screen.getByText('Évaluer le blanchissage à domicile'))
    fireEvent.change(screen.getByLabelText(/^Source du tarif/), { target: { value: 'Blanchisserie du quartier, tarif relevé le 15/01/2025' } })
    fireEvent.change(screen.getByLabelText('Article'), { target: { value: 'Blouses' } })
    fireEvent.change(screen.getByLabelText('Pièces par semaine'), { target: { value: '5' } })
    fireEvent.change(screen.getByLabelText('Semaines d’exercice'), { target: { value: '46' } })
    fireEvent.change(screen.getByLabelText('Prix d’une pièce (€)'), { target: { value: '2,50' } })
  }

  it('le refus se dit avant le clic et retient la proposition ; rien ne s’écrit en saisissant', () => {
    monterAvecCategories(LUES)
    fireEvent.click(screen.getByText('Évaluer le blanchissage à domicile'))
    const proposer = screen.getByText('Proposer l’écriture libre') as HTMLButtonElement
    expect(proposer.disabled).toBe(true)
    expect(screen.getByText(/d’après quel tarif de blanchisseur/)).toBeTruthy()
    fireEvent.click(proposer)
    // Le tarif se lit par la règle commune des nombres saisis : « 2 50 » se refuse, « 1 234,56 » se compte.
    remplirLEvaluation()
    fireEvent.change(screen.getByLabelText('Prix d’une pièce (€)'), { target: { value: '2 50' } })
    expect(screen.getByText(/Le prix du blanchisseur pour une pièce se tape en euros/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Prix d’une pièce (€)'), { target: { value: '1 234,56' } })
    expect(screen.queryByText(/Le prix du blanchisseur pour une pièce se tape en euros/)).toBeNull()
    expect(screen.queryByRole('form', { name: 'Saisie de l’écriture libre' })).toBeNull()
    expect(faux.rpcs).toEqual([])
  })

  it('la proposition remplit le formulaire (la charge, l’apport, la trace pour motif) ; seul « Passer l’écriture » écrit, une fois', async () => {
    monterAvecCategories(LUES)
    remplirLEvaluation()
    expect(screen.getByText('575,00 €')).toBeTruthy()
    expect(screen.getByLabelText('Trace du calcul').textContent).toContain('Blouses : 5 pièces par semaine × 46 semaines × 2,50 € = 575,00 €.')
    fireEvent.click(screen.getByText('Proposer l’écriture libre'))
    expect(faux.rpcs).toEqual([])
    expect(screen.queryByText('Proposer l’écriture libre')).toBeNull()
    expect((screen.getByLabelText('Libellé') as HTMLInputElement).value).toBe('Blanchissage à domicile 2025')
    expect((screen.getByLabelText(/^Motif/) as HTMLTextAreaElement).value).toContain('Tarif retenu : Blanchisserie du quartier')
    const bouton = screen.getByText('Passer l’écriture') as HTMLButtonElement
    expect(bouton.disabled).toBe(false)
    await act(async () => {
      fireEvent.click(bouton)
      fireEvent.click(bouton)
      await new Promise((r) => setTimeout(r, 5))
    })
    expect(faux.rpcs).toHaveLength(1)
    expect(faux.rpcs[0].nom).toBe('enregistrer_ecriture_libre')
    const lignes = (faux.rpcs[0].args.p_ecritures as { lignes: { compte: string; sens: string; centimes: number }[] }[])[0].lignes
    expect(lignes).toEqual([
      { compte: '618000', sens: 'debit', centimes: 57500 },
      { compte: '108000', sens: 'credit', centimes: 57500 },
    ])
  })

  it('une évaluation déjà passée pour l’exercice se dit, sans rien retenir', () => {
    monterAvecCategories({ ...LUES, ecritures: [{ ...ECRITURE, id: 'e-b', numero: 2, libelle: 'Blanchissage à domicile 2025' }] } as LectureDesEcrituresLibres)
    remplirLEvaluation()
    expect(screen.getByText(/compterait le blanchissage deux fois/)).toBeTruthy()
    expect((screen.getByText('Proposer l’écriture libre') as HTMLButtonElement).disabled).toBe(false)
  })

  // FRA-036 (lib/vetementsDeTravail.ts) : les vêtements de travail, dits à côté du linge professionnel, en trésorerie seulement.
  it('dit les vêtements de travail spéciaux en trésorerie, et se tait en engagement', () => {
    monterAvecCategories(LUES)
    fireEvent.click(screen.getByText('Évaluer le blanchissage à domicile'))
    expect(screen.getByText(/^Une dépense vestimentaire ne se déduit que pour des vêtements de travail spéciaux/).textContent)
      .toContain('(BOI-BNC-BASE-40-60-60, § 310 et 320)')
    cleanup()
    monterAvecCategories(LUES, true, 'engagement')
    fireEvent.click(screen.getByText('Évaluer le blanchissage à domicile'))
    expect(screen.getByText(/linge professionnel lavé au domicile/)).toBeTruthy()
    expect(screen.queryByText(/dépense vestimentaire/)).toBeNull()
  })

  // BLANCH-Q2 (A) : l'option des 2 % d'un médecin de secteur 1, lue des déductions du médecin, se dit avant la proposition, jamais
  // un refus ; muette hors du secteur 1 ou sans l'option ; une lecture ratée se dit illisible.
  describe('l’option des 2 % du médecin de secteur 1 (BLANCH-Q2)', () => {
    const ligne = (o: Record<string, unknown>) => ({
      id: 'dm1', dossier_id: 'd1', annee: 2025, secteur: 'secteur_1', categorie: null, option_2_pourcent: true,
      option_2_pourcent_saisie_le: '2025-01-05T09:00:00Z', honoraires_conventionnels_centimes: null, depot_de_la_2035: null,
      modifiee_le: '2025-01-05T09:00:00Z', ...o,
    }) as never
    const lues = (lignes: never[]) => ({
      dossierId: 'd1', etat: 'lues', lignes, codeNaf: '86.21Z', formeJuridique: '1000', voletSocial: { etat: 'lu', annees: [] },
    }) as typeof faux.deductions
    beforeEach(() => { faux.deductions = { dossierId: 'd1', etat: 'absentes' }; faux.lecturesDesDeductions = [] })

    it('un médecin qui a choisi les 2 % voit l’avis du renoncement avant de proposer l’écriture, qui reste offerte', async () => {
      faux.deductions = lues([ligne({})])
      monterAvecCategories(LUES)
      remplirLEvaluation()
      const avis = await screen.findByText(/L’option des 2 % du médecin conventionné de secteur 1 \(DF\) est choisie pour 2025/)
      expect(avis.textContent).toContain('vaut renoncement à l’option pour l’année')
      expect(faux.lecturesDesDeductions).toEqual(['d1'])
      expect((screen.getByText('Proposer l’écriture libre') as HTMLButtonElement).disabled).toBe(false)
    })

    it('muet hors du secteur 1, sans l’option, pour une autre année, et sans la table', async () => {
      for (const lecture of [lues([ligne({ secteur: 'secteur_2' })]), lues([ligne({ option_2_pourcent: false })]),
        lues([ligne({ annee: 2024 })]), lues([]), { dossierId: 'd1', etat: 'absentes' } as typeof faux.deductions]) {
        faux.deductions = lecture
        monterAvecCategories(LUES)
        fireEvent.click(screen.getByText('Évaluer le blanchissage à domicile'))
        await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
        expect(screen.queryByText(/option des 2 %/)).toBeNull()
        cleanup()
      }
    })

    it('avant le retour de la lecture, elle se dit en cours, sans avis ni silence', () => {
      faux.deductions = null
      monterAvecCategories(LUES)
      fireEvent.click(screen.getByText('Évaluer le blanchissage à domicile'))
      expect(screen.getByText('Lecture de l’option des 2 % du médecin conventionné…')).toBeTruthy()
      expect(screen.queryByText(/vaut renoncement/)).toBeNull()
    })

    it('une lecture ratée ou partielle se dit illisible, jamais le silence', async () => {
      faux.deductions = { dossierId: 'd1', etat: 'illisibles', motif: 'les données : lecture incomplète' }
      monterAvecCategories(LUES)
      fireEvent.click(screen.getByText('Évaluer le blanchissage à domicile'))
      const avis = await screen.findByText(/L’option des 2 % du médecin conventionné de 2025 est illisible/)
      expect(avis.textContent).toContain('(les données : lecture incomplète)')
    })
  })

  it('sans à-nouveaux lus en entier, l’évaluation ne s’ouvre pas', () => {
    monterAvecCategories(LUES, false)
    expect((screen.getByText('Évaluer le blanchissage à domicile') as HTMLButtonElement).disabled).toBe(true)
  })
})
