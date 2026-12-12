import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SauvegardeCard from './SauvegardeCard'
import { ATTESTATION_COUPEE } from '../../lib/sauvegardesTelechargees'
import { COUPURE_AVANT_LA_REPONSE } from '../../lib/coupureDuReseau'
import type { LogosDuManifeste } from '../../lib/sauvegardeLogos'
import { AVIS_APRES_LA_SAUVEGARDE, AVIS_AVANT_LA_SAUVEGARDE, type AuteurDeLaSauvegarde } from '../../lib/affectationsHorsDeLaSauvegarde'

// LA CARTE DE LA SAUVEGARDE ET LE LOGO DES FACTURES (étape A5c2b). Ce qu'aucun calcul pur ne voit : un logo que la sauvegarde
// n'a pas pu lire se DIT à l'écran, en clair, sous le nom du fichier téléchargé — jamais seulement dans le repli « Ce que ce
// fichier ne contient pas », qu'on n'ouvre pas. La lecture du dossier est simulée : son module a ses propres tests.

const faux = vi.hoisted(() => ({
  logos: undefined as unknown, rendues: [] as unknown[], liensPerdus: [] as unknown[],
  // L'attestation en base (SAUVQ1-Q1 (A)) : ce qu'elle rend, et ce qui est parti.
  attestation: { etat: 'attestee', faiteLe: '2026-10-17T10:00:01Z' } as unknown,
  attestations: [] as unknown[],
  telechargements: 0,
  auteurs: [] as unknown[],
}))

vi.mock('../../lib/sauvegardeDonnees', () => ({
  // L'auteur passé est retenu ; un membre de l'équipe reçoit la marque, comme le vrai module (sauvegardeDonnees.test.ts).
  exporterDossier: async (_dossierId: string, auteur: string) => {
    faux.auteurs.push(auteur)
    return {
      manifeste: {
        version: 2, dossierId: 'd1', dossierNom: 'Atelier fictif', cabinetId: 'c1', faiteLe: '2026-10-17T10:00:00.000Z',
        lignesParTable: { dossiers: 1, parametres_facturation: 2 }, comptes: { obligatoires: [], facultatifs: [] },
        referencesExternes: [], liensPerdus: faux.liensPerdus, horsPerimetre: ['Une ligne de ce que la sauvegarde ne porte pas.'], logos: faux.logos,
        ...(auteur === 'membre_de_l_equipe' ? { affectationsDesMembres: 'non_portees' } : {}),
      },
      contenu: { dossiers: [{ id: 'd1' }], parametres_facturation: [{ id: 'v1' }, { id: 'v2' }] },
      fichiers: [],
    }
  },
  telechargerSauvegarde: async () => {
    faux.telechargements += 1
    return 'sauvegarde_Atelier_fictif_2026-10-17.json'
  },
}))
// L'attestation : son module a ses propres tests (sauvegardesTelechargees.test.ts).
vi.mock('../../lib/sauvegardesTelechargeesLecture', () => ({
  attesterLaSauvegardeDuDossier: async (dossierId: string, nbLignes: number) => {
    faux.attestations.push([dossierId, nbLignes])
    return faux.attestation
  },
}))

const MANQUE = 'Le stockage du dossier ne rend pas ce fichier (il manque au seau, ou la session qui sauvegarde ne le lit pas) : il '
  + 'n’est pas dans cette sauvegarde.'

beforeEach(() => {
  faux.logos = { inclus: [], manquants: [] } satisfies LogosDuManifeste
  faux.rendues = []
  faux.attestation = { etat: 'attestee', faiteLe: '2026-10-17T10:00:01Z' }
  faux.attestations = []
  faux.telechargements = 0
  faux.liensPerdus = []
  faux.auteurs = []
})

function carte(auteur: AuteurDeLaSauvegarde = 'chef_ou_super_administrateur') {
  return <SauvegardeCard dossierId="d1" dossierNom="Atelier fictif" auteur={auteur} onSauvegardee={(s) => { faux.rendues.push(s) }} />
}

async function sauvegarder(auteur: AuteurDeLaSauvegarde = 'chef_ou_super_administrateur') {
  render(carte(auteur))
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Télécharger la sauvegarde' })) })
  await screen.findByText('sauvegarde_Atelier_fictif_2026-10-17.json')
}

describe('la carte de la sauvegarde et le logo des factures', () => {
  it('dit, avant le clic, que le fichier porte le logo des factures — et qu’il est confidentiel', () => {
    render(carte())
    expect(screen.getByText(/s'il en a un, le\s+logo de ses factures/)).toBeTruthy()
    expect(screen.getByText(/le seul fichier que ni la copie ni un pack ne portent : le logo des factures/)).toBeTruthy()
    // SAUV-Q1 (A) : les fichiers se mettent à l'abri par la copie des fichiers ; un pack n'en porte qu'une partie.
    expect(screen.getByText(/se mettent à l'abri par la copie des fichiers, sur le tableau de bord/)).toBeTruthy()
    expect(screen.getByText(/le logo des factures, qui peut\s+porter le nom d'un entrepreneur individuel/)).toBeTruthy()
  })

  it('un logo que la sauvegarde ne porte pas : dit en clair, hors du repli, avec sa raison', async () => {
    faux.logos = { inclus: [], manquants: [{ chemin: 'c', empreinte: 'h', raison: 'absent', explication: MANQUE }] } satisfies LogosDuManifeste
    await sauvegarder()
    const dit = screen.getByRole('status')
    expect(dit.textContent).toBe('1 logo des factures n’est pas dans cette sauvegarde, que les versions des paramètres désignent '
      + `pourtant ; le reste du dossier y est. ${MANQUE}`)
    expect(dit.closest('details')).toBeNull()
    expect(dit.className).toBe('alerte-tva')
  })

  it('aucun manque : rien n’en est dit', async () => {
    faux.logos = {
      inclus: [{ chemin: 'c', empreinte: 'h', type: 'image/png', octets: 70 }], manquants: [],
    } satisfies LogosDuManifeste
    await sauvegarder()
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByText(/n’est pas dans cette sauvegarde/)).toBeNull()
  })
})

// SAUV-Q1 (A) : la carte passe à l'onglet la sauvegarde téléchargée, que la confirmation de la suppression rappelle.
describe('la sauvegarde téléchargée, rendue à l’onglet', () => {
  it('son nom, son instant, et ses réserves', async () => {
    await sauvegarder()
    expect(faux.rendues).toHaveLength(1)
    expect(faux.rendues[0]).toMatchObject({
      nom: 'sauvegarde_Atelier_fictif_2026-10-17.json', restaurable: true, logosManquants: false, affectationsNonPortees: false,
    })
    expect(Number.isNaN(Date.parse((faux.rendues[0] as { faiteLe: string }).faiteLe))).toBe(false)
  })

  it('un logo manquant se rend aussi', async () => {
    faux.logos = { inclus: [], manquants: [{ chemin: 'c', empreinte: 'h', raison: 'absent', explication: MANQUE }] } satisfies LogosDuManifeste
    await sauvegarder()
    expect(faux.rendues[0]).toMatchObject({ logosManquants: true })
  })
})

// SAUVQ1-Q1 (A) : chaque téléchargement réussi s'atteste en base, et un refus se dit sans rien défaire.
describe('la sauvegarde téléchargée, attestée en base (SAUVQ1-Q1 (A))', () => {
  it('après le téléchargement : l’attestation part avec le dossier et le nombre de lignes du fichier, et se dit', async () => {
    await sauvegarder()
    expect(faux.telechargements).toBe(1)
    expect(faux.attestations).toEqual([['d1', 3]])
    expect((await screen.findByTestId('attestation-de-la-sauvegarde')).textContent).toContain('Sa date est gardée en base')
  })

  it('une attestation refusée se dit en clair ; le téléchargement reste fait, rendu à l’onglet', async () => {
    faux.attestation = { etat: 'refusee', message: 'Accès refusé à ce dossier.' }
    await sauvegarder()
    const dit = await screen.findByTestId('attestation-de-la-sauvegarde')
    expect(dit.className).toBe('error-text')
    expect(dit.textContent).toContain('La sauvegarde est téléchargée, mais sa date n’a pas pu être gardée en base : Accès refusé à ce dossier.')
    expect(faux.telechargements).toBe(1)
    expect(faux.rendues).toHaveLength(1)
    expect(screen.getByText('sauvegarde_Atelier_fictif_2026-10-17.json')).toBeTruthy()
  })

  // Relecture adverse du 12/12/2026 : coupée avant la réponse, l'attestation disait « sa date n’a pas pu être gardée » suivi de la
  // phrase de la coupure (« un enregistrement a peut-être abouti ») : deux affirmations contraires dans la même phrase.
  it('une attestation coupée par le réseau dit l’issue inconnue, jamais « n’a pas pu être gardée »', async () => {
    faux.attestation = { etat: 'refusee', message: COUPURE_AVANT_LA_REPONSE }
    await sauvegarder()
    const dit = await screen.findByTestId('attestation-de-la-sauvegarde')
    expect(dit.textContent).toBe(ATTESTATION_COUPEE)
    expect(dit.textContent).not.toMatch(/n’a pas pu être gardée|Failed to fetch/)
    expect(faux.telechargements).toBe(1)
  })

  it('le drapeau baissé (la migration défaite) : rien ne se dit de l’attestation', async () => {
    faux.attestation = { etat: 'non_gardee' }
    await sauvegarder()
    expect(screen.queryByTestId('attestation-de-la-sauvegarde')).toBeNull()
  })

  it('deux clics du même rendu : un seul téléchargement, une seule attestation', async () => {
    render(carte())
    const bouton = screen.getByRole('button', { name: 'Télécharger la sauvegarde' })
    await act(async () => { fireEvent.click(bouton); fireEvent.click(bouton) })
    await screen.findByText('sauvegarde_Atelier_fictif_2026-10-17.json')
    expect(faux.telechargements).toBe(1)
    expect(faux.attestations).toHaveLength(1)
  })
})

// SAUVQ1-R1 (A) : seule une sauvegarde restaurable et complète s'atteste ; une autre se télécharge comme hier, et la carte dit
// pourquoi sa date n'est pas gardée.
describe('une sauvegarde qui n’est pas restaurable ou pas complète ne s’atteste pas (SAUVQ1-R1 (A))', () => {
  it('un lien perdu, même effaçable : téléchargée, rendue à l’onglet, aucune attestation, et la raison dite', async () => {
    faux.liensPerdus = [{ table: 'lignes_bancaires', colonne: 'piece_id', parent: 'pieces', valeur: 'p-absente', effacable: true }]
    await sauvegarder()
    expect(faux.telechargements).toBe(1)
    expect(faux.rendues[0]).toMatchObject({ restaurable: false, logosManquants: false })
    expect(faux.attestations).toEqual([])
    const dit = await screen.findByTestId('attestation-de-la-sauvegarde')
    expect(dit.className).toBe('alerte-tva')
    expect(dit.textContent).toBe('Sa date n’est pas gardée en base : elle ne pourra pas être restaurée en l’état (des liens y pointent '
      + 'une ligne qu’elle ne contient pas). La confirmation d’une suppression de ce dossier ne la rappellera que depuis cet onglet ; '
      + 'ailleurs, elle rappellera la dernière sauvegarde complète.')
    expect(screen.queryByText(/Sa date est gardée en base/)).toBeNull()
  })

  it('un logo des factures manquant : téléchargée, aucune attestation, et la raison dite', async () => {
    faux.logos = { inclus: [], manquants: [{ chemin: 'c', empreinte: 'h', raison: 'absent', explication: MANQUE }] } satisfies LogosDuManifeste
    await sauvegarder()
    expect(faux.telechargements).toBe(1)
    expect(faux.attestations).toEqual([])
    const dit = await screen.findByTestId('attestation-de-la-sauvegarde')
    expect(dit.textContent).toContain('Sa date n’est pas gardée en base : un logo des factures n’a pas pu y entrer.')
    expect(dit.textContent).not.toContain('restaurée')
  })

  it('les deux à la fois : les deux raisons, aucune attestation', async () => {
    faux.liensPerdus = [{ table: 'ecritures_brouillon', colonne: 'piece_id', parent: 'pieces', valeur: 'p-absente', effacable: false }]
    faux.logos = { inclus: [], manquants: [{ chemin: 'c', empreinte: 'h', raison: 'absent', explication: MANQUE }] } satisfies LogosDuManifeste
    await sauvegarder()
    expect(faux.attestations).toEqual([])
    expect((await screen.findByTestId('attestation-de-la-sauvegarde')).textContent)
      .toContain('ne pourra pas être restaurée en l’état (des liens y pointent une ligne qu’elle ne contient pas) ; un logo des factures n’a pas pu y entrer.')
  })
})

// Une sauvegarde faite par un membre de l'équipe ne porte pas les affectations (lib/affectationsHorsDeLaSauvegarde.ts) : la carte
// le dit avant le clic et sous le fichier, l'auteur part au module, et elle ne s'atteste pas comme complète.
describe('la sauvegarde d’un membre de l’équipe : sans les affectations, dit avant et après', () => {
  it('le chef : rien n’en est dit, l’auteur part tel quel, l’attestation part', async () => {
    await sauvegarder()
    expect(screen.queryByTestId('affectations-avant-la-sauvegarde')).toBeNull()
    expect(screen.queryByTestId('affectations-apres-la-sauvegarde')).toBeNull()
    expect(faux.auteurs).toEqual(['chef_ou_super_administrateur'])
    expect(faux.attestations).toEqual([['d1', 3]])
  })

  it('un membre : dit avant le clic, sous le fichier, rendu à l’onglet, et aucune attestation, la raison dite', async () => {
    render(carte('membre_de_l_equipe'))
    expect(screen.getByTestId('affectations-avant-la-sauvegarde').textContent).toBe(AVIS_AVANT_LA_SAUVEGARDE)
    expect(AVIS_AVANT_LA_SAUVEGARDE).toMatch(/^Vous n’êtes pas chef du cabinet/)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Télécharger la sauvegarde' })) })
    await screen.findByText('sauvegarde_Atelier_fictif_2026-10-17.json')
    expect(faux.auteurs).toEqual(['membre_de_l_equipe'])
    expect(screen.getByTestId('affectations-apres-la-sauvegarde').textContent).toBe(AVIS_APRES_LA_SAUVEGARDE)
    expect(faux.rendues[0]).toMatchObject({ restaurable: true, logosManquants: false, affectationsNonPortees: true })
    expect(faux.attestations).toEqual([])
    expect((await screen.findByTestId('attestation-de-la-sauvegarde')).textContent).toContain(
      'Sa date n’est pas gardée en base : faite par un compte qui n’est pas chef du cabinet, elle ne porte pas les affectations')
  })
})
