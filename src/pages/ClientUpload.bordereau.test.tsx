import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useEffect } from 'react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LIGNE_DES_PAGES_DANS_MES_PIECES } from '../lib/consigneDesPages'
import ClientUpload from './ClientUpload'
import { LIGNE_DU_BORDEREAU_DANS_MES_PIECES, LIGNE_DU_BORDEREAU_SANS_MA_BANQUE } from '../lib/consigneDuBordereau'
import { ModulesFournis } from '../context/ModulesOuverts'
import { LIEN_DEPUIS_MES_PIECES, arriveeDemandee } from '../lib/assuranceMaladieDansMaBanque'
import { MODULES_OPTIONNELS } from '../lib/modulesDuCabinet'
import { REFUS_D_UN_BORDEREAU_AU_CLIENT, REFUS_D_UN_BORDEREAU_AU_CLIENT_AVEC_MA_BANQUE } from '../lib/refusDesBordereaux'
import { typo } from '../lib/typographie'
import { CONSIGNE_DES_NUMEROS_DE_SECURITE_SOCIALE_AU_CLIENT } from '../lib/refusDesNumerosDeSecuriteSociale'

// « MES PIÈCES » ET LA CONSIGNE DU BORDEREAU (BOR6TQ1-Q1 (A)) : ce que la page fait des trois lectures de la société affichée —
// la ligne sous la zone de dépôt sur un dossier de santé (code NAF, ou un import déjà lu), rien ailleurs, rien tant que la
// réponse n'est pas revenue, et une réponse arrivée pour une autre société ne s'affiche pas. Les trois lectures sont simulées
// (leur propre module se garde à part) ; le reste de la page lit un faux client aux listes vides. Données FICTIVES.

const faux = vi.hoisted(() => ({
  dossier: 'dossier-a',
  codes: {} as Record<string, string | null | undefined>,
  paiements: {} as Record<string, boolean>,
  facture: {} as Record<string, boolean>,
  portes: {} as Record<string, Promise<void>>,
  lus: [] as string[],
  // La case « Banque » que `droits_sur_le_dossier` rend, par dossier ; absente, une erreur de la base.
  droitsBase: {} as Record<string, { ventes: boolean; banque: boolean } | undefined>,
  // Les pièces jointes écartées que la base rend à la carte (mes-pieces-liste#1) : aucune d'emblée.
  ecartees: [] as { jour: string; raison: string; octets: number | null }[],
}))

// Le drapeau du refus d'un numéro de sécurité sociale lu (PATIENT-DOC-Q1 (A)), joué dans ses deux états par un accesseur.
const drapeauDesNumeros = vi.hoisted(() => ({ leve: false }))
vi.mock('../lib/numerosDeSecuriteSocialeDrapeau', () => ({
  get REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE() { return drapeauDesNumeros.leve },
}))

vi.mock('../lib/codeNafDuDossierLecture', () => ({
  lireLeCodeNafDuDossier: async (dossierId: string) => {
    faux.lus.push(dossierId)
    await faux.portes[dossierId]
    return faux.codes[dossierId]
  },
}))

// B6c (297) : la portée des lectures — la case « Dossier » relue à la base — se joue dans ClientHome.lecturesResserrees.test.tsx
// et ClientUpload.lecturesResserrees.test.tsx ; ici, celle d'un accès « Dossier », comme chaque accès de la production.
vi.mock('../lib/lecturesDuClientLecture', async (importOriginal) => {
  const DOSSIER_ENTIER = { etat: 'dossier' as const }
  return { ...await importOriginal<typeof import('../lib/lecturesDuClientLecture')>(), usePorteeDesLectures: () => DOSSIER_ENTIER }
})

vi.mock('../lib/paiementsAssuranceMaladieLecture', () => ({
  unImportDesPaiementsLu: async (dossierId: string) => faux.paiements[dossierId] === true,
}))
vi.mock('../lib/factureAssuranceMaladieLecture', () => ({
  unImportDuFactureLu: async (dossierId: string) => faux.facture[dossierId] === true,
}))
vi.mock('../lib/depot', () => ({
  deposerFichier: vi.fn(async () => ({ statut: 'erreur', message: 'le refus sans renvoi', bordereau: 'forme' })),
}))

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: () => {
      const chaine: Record<string, unknown> = {}
      Object.assign(chaine, {
        select: () => chaine, eq: () => chaine, order: () => chaine, range: () => chaine,
        maybeSingle: () => Promise.resolve({ data: { code_email: null }, error: null }),
        then: (suite: (r: { data: unknown[]; error: null; count: number }) => unknown) =>
          Promise.resolve({ data: [], error: null, count: 0 }).then(suite),
      })
      return chaine
    },
    rpc: (nom: string, args?: { p_dossier_id?: string }) => ({
      then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => {
        if (nom === 'droits_sur_le_dossier') {
          const droits = faux.droitsBase[args?.p_dossier_id ?? '']
          return Promise.resolve(droits ? { data: droits, error: null } : { data: null, error: { message: 'refusé' } }).then(suite, echec)
        }
        if (nom === 'pieces_jointes_ecartees_du_client') {
          return Promise.resolve({ data: faux.ecartees, error: null, count: null, status: 200, statusText: '' }).then(suite, echec)
        }
        return Promise.resolve({ data: [], error: null, count: null, status: 200, statusText: '' }).then(suite, echec)
      },
    }),
  },
}))

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ dossierActifId: faux.dossier }),
}))

const ligne = () => screen.queryByTestId('consigne-du-bordereau')

function retenir(dossier: string): () => void {
  let ouvrir = () => {}
  faux.portes[dossier] = new Promise<void>((resolve) => { ouvrir = resolve })
  return ouvrir
}

async function monter() {
  // La coque remonte l'écran à chaque changement de société (`<Outlet key>`) : la clé le rejoue.
  const rendu = render(<MemoryRouter><ClientUpload key={faux.dossier} /></MemoryRouter>)
  await screen.findByRole('heading', { name: 'Mes dépôts' })
  return rendu
}

beforeEach(() => {
  drapeauDesNumeros.leve = false
  Object.assign(faux, {
    dossier: 'dossier-a', codes: {}, paiements: {}, facture: {}, portes: {}, lus: [], ecartees: [],
    droitsBase: { 'dossier-a': { ventes: false, banque: true }, 'dossier-b': { ventes: false, banque: true } },
  })
})

describe('ClientUpload — la consigne du bordereau, sur les seuls dossiers de santé', () => {
  it('un code NAF de santé : la ligne, aux mots du client, après la lecture et pas avant', async () => {
    faux.codes['dossier-a'] = '86.90E'
    const ouvrir = retenir('dossier-a')
    await monter()
    expect(faux.lus).toEqual(['dossier-a'])
    expect(ligne()).toBeNull()
    await act(async () => { ouvrir() })
    await waitFor(() => expect(ligne()?.textContent).toBe(typo(LIGNE_DU_BORDEREAU_DANS_MES_PIECES)))
  })

  it('le refus d’un numéro de sécurité sociale lu (PATIENT-DOC-Q1 (A)) : levé, la ligne le dit à la suite ; baissé, celle d’hier', async () => {
    faux.codes['dossier-a'] = '86.90E'
    drapeauDesNumeros.leve = true
    const rendu = await monter()
    await waitFor(() => expect(ligne()?.textContent)
      .toBe(typo(`${LIGNE_DU_BORDEREAU_DANS_MES_PIECES} ${CONSIGNE_DES_NUMEROS_DE_SECURITE_SOCIALE_AU_CLIENT}`)))
    rendu.unmount()
    drapeauDesNumeros.leve = false
    await monter()
    await waitFor(() => expect(ligne()?.textContent).toBe(typo(LIGNE_DU_BORDEREAU_DANS_MES_PIECES)))
  })

  it('levé, hors de la santé, sans import lu : rien non plus', async () => {
    faux.codes['dossier-a'] = '62.01Z'
    drapeauDesNumeros.leve = true
    await monter()
    await waitFor(() => expect(faux.lus).toEqual(['dossier-a']))
    await act(async () => { await Promise.resolve() })
    expect(ligne()).toBeNull()
  })

  it('hors de la santé, sans import lu : rien', async () => {
    faux.codes['dossier-a'] = '62.01Z'
    await monter()
    await waitFor(() => expect(faux.lus).toEqual(['dossier-a']))
    await act(async () => { await Promise.resolve() })
    expect(ligne()).toBeNull()
  })

  // DEPOT-PAGES-Q1 (19/12/2026) : la consigne des pages, elle, se dit à tout client, d'emblée, sous ce que la zone accepte — qui dit
  // plusieurs PIÈCES à la fois, plus « plusieurs fichiers ».
  it('la consigne des pages : permanente, pour tout client, et la zone accorde « plusieurs pièces »', async () => {
    faux.codes['dossier-a'] = '62.01Z'
    await monter()
    expect(screen.getByTestId('consigne-des-pages').textContent).toBe(typo(LIGNE_DES_PAGES_DANS_MES_PIECES))
    expect(screen.getByText(/plusieurs pièces à la fois, un fichier par pièce/)).toBeTruthy()
    expect(screen.queryByText(/plusieurs fichiers à la fois/)).toBeNull()
  })

  it('hors de la santé, un import du facturé déjà en base : la ligne', async () => {
    faux.codes['dossier-a'] = null
    faux.facture['dossier-a'] = true
    await monter()
    await waitFor(() => expect(ligne()?.textContent).toBe(typo(LIGNE_DU_BORDEREAU_DANS_MES_PIECES)))
  })

  it('un code non lu (la lecture refusée) : rien', async () => {
    faux.codes['dossier-a'] = undefined
    await monter()
    await act(async () => { await Promise.resolve() })
    expect(ligne()).toBeNull()
  })

  it('relue pour la société affichée : la réponse d’une autre, arrivée après coup, ne s’affiche pas', async () => {
    faux.codes['dossier-a'] = '86.21Z'
    faux.codes['dossier-b'] = '62.01Z'
    const ouvrirA = retenir('dossier-a')
    const rendu = await monter()
    faux.dossier = 'dossier-b'
    rendu.rerender(<MemoryRouter><ClientUpload key={faux.dossier} /></MemoryRouter>)
    await waitFor(() => expect(faux.lus).toEqual(['dossier-a', 'dossier-b']))
    await act(async () => { ouvrirA() })
    await act(async () => { await Promise.resolve() })
    expect(ligne()).toBeNull()
  })
})

// BOR6TQ1Q1-Q1 (B) : la première phrase partout ; le renvoi à « Ma banque », section « Facturé à l'assurance maladie », seulement
// le module ouvert au cabinet ET la case « Banque » relue à la base. Données FICTIVES.
describe('ClientUpload — le renvoi à « Ma banque » suit le module et la case « Banque » relue', () => {
  function monterSous(ouverts: readonly (typeof MODULES_OPTIONNELS)[number][]) {
    render(
      <ModulesFournis etat={{ etat: 'lus', ouverts }}>
        <MemoryRouter><ClientUpload key={faux.dossier} /></MemoryRouter>
      </ModulesFournis>,
    )
  }

  it('le module ouvert, la case relue : le renvoi, et le lien qui mène aux sections de « Ma banque »', async () => {
    faux.codes['dossier-a'] = '86.90E'
    monterSous(MODULES_OPTIONNELS)
    await waitFor(() => expect(ligne()?.textContent).toBe(typo(LIGNE_DU_BORDEREAU_DANS_MES_PIECES)))
    const lien = screen.getByRole('link', { name: LIEN_DEPUIS_MES_PIECES })
    expect(lien.getAttribute('href')).toBe('/ma-banque')
    // Le clic porte l'état de navigation que « Ma banque » prend une fois (lib/assuranceMaladieDansMaBanque.ts).
    let etat: unknown = null
    function Arrivee() {
      const lu = useLocation().state
      useEffect(() => { etat = lu }, [lu])
      return null
    }
    cleanup()
    render(
      <ModulesFournis etat={{ etat: 'lus', ouverts: MODULES_OPTIONNELS }}>
        <MemoryRouter>
          <Routes>
            <Route path="/" element={<ClientUpload key={faux.dossier} />} />
            <Route path="/ma-banque" element={<Arrivee />} />
          </Routes>
        </MemoryRouter>
      </ModulesFournis>,
    )
    fireEvent.click(await screen.findByRole('link', { name: LIEN_DEPUIS_MES_PIECES }))
    await waitFor(() => expect(arriveeDemandee(etat)).toBe(true))
  })

  it('le module fermé au cabinet : la première phrase, sans renvoi', async () => {
    faux.codes['dossier-a'] = '86.90E'
    monterSous(MODULES_OPTIONNELS.filter((m) => m !== 'assurance_maladie'))
    await waitFor(() => expect(ligne()?.textContent).toBe(typo(LIGNE_DU_BORDEREAU_SANS_MA_BANQUE)))
    expect(ligne()?.textContent).not.toContain('Facturé à')
    expect(screen.queryByRole('link', { name: LIEN_DEPUIS_MES_PIECES })).toBeNull()
  })

  it('la case « Banque » que la base ne porte pas (même si la connexion la croyait), ou illisible : sans renvoi', async () => {
    faux.codes['dossier-a'] = '86.90E'
    faux.droitsBase = { 'dossier-a': { ventes: true, banque: false } }
    monterSous(MODULES_OPTIONNELS)
    await waitFor(() => expect(ligne()?.textContent).toBe(typo(LIGNE_DU_BORDEREAU_SANS_MA_BANQUE)))
    cleanup()
    faux.droitsBase = {}
    monterSous(MODULES_OPTIONNELS)
    await waitFor(() => expect(ligne()?.textContent).toBe(typo(LIGNE_DU_BORDEREAU_SANS_MA_BANQUE)))
  })
})

// MES-PIECES-LISTE#1 (relecture adverse du 26/12/2026) : la carte des pièces jointes écartées, sur le même écran, renvoyait à
// « Ma banque » sans condition ; elle suit désormais la règle de la ligne (`renvoiDuBordereau`). Données FICTIVES.
describe('ClientUpload — la carte des pièces jointes écartées suit la règle de la ligne', () => {
  const carte = () => document.querySelector('.pieces-jointes-ecartees')?.textContent ?? ''
  function monterSous(ouverts: readonly (typeof MODULES_OPTIONNELS)[number][]) {
    render(
      <ModulesFournis etat={{ etat: 'lus', ouverts }}>
        <MemoryRouter><ClientUpload key={faux.dossier} /></MemoryRouter>
      </ModulesFournis>,
    )
  }

  it('le module fermé : la carte d’un bordereau ne nomme pas la section ; ouvert et la case relue, elle la nomme', async () => {
    faux.codes['dossier-a'] = '86.90E'
    faux.ecartees = [{ jour: '2026-12-01', raison: 'bordereau', octets: 4120 }]
    monterSous(MODULES_OPTIONNELS.filter((m) => m !== 'assurance_maladie'))
    await waitFor(() => expect(ligne()?.textContent).toBe(typo(LIGNE_DU_BORDEREAU_SANS_MA_BANQUE)))
    await waitFor(() => expect(carte()).toContain('bordereau'))
    expect(carte()).not.toContain('Facturé à')
    expect(carte()).toContain(typo('demande-lui d’ouvrir « Ma banque »'))
    cleanup()
    monterSous(MODULES_OPTIONNELS)
    await waitFor(() => expect(ligne()?.textContent).toBe(typo(LIGNE_DU_BORDEREAU_DANS_MES_PIECES)))
    await waitFor(() => expect(carte()).toContain('Facturé à'))
  })
})

// BOR6TQ1Q1-Q2 (A) : le refus d'un bordereau au dépôt suit la règle de la ligne — le renvoi à « Ma banque » seulement sous le
// module ouvert et la case « Banque » relue ; sinon, le PDF du logiciel de télétransmission seul. Données FICTIVES.
describe('ClientUpload — le refus d’un bordereau suit la règle de la ligne', () => {
  async function deposerUnBordereau(ouverts: readonly (typeof MODULES_OPTIONNELS)[number][], attendue: string) {
    const { container } = render(
      <ModulesFournis etat={{ etat: 'lus', ouverts }}>
        <MemoryRouter><ClientUpload key={faux.dossier} /></MemoryRouter>
      </ModulesFournis>,
    )
    await waitFor(() => expect(ligne()?.textContent).toBe(typo(attendue)))
    const champ = container.querySelector('input[type="file"][multiple]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['x'], 'lot.pdf', { type: 'application/pdf' })] } }) })
    return waitFor(() => {
      const texte = container.querySelector('.error-text')?.textContent ?? ''
      expect(texte).toContain(typo('lot.pdf : '))
      return texte
    })
  }

  it('le module ouvert, la case relue : le refus renvoie à « Ma banque »', async () => {
    faux.codes['dossier-a'] = '86.90E'
    const texte = await deposerUnBordereau(MODULES_OPTIONNELS, LIGNE_DU_BORDEREAU_DANS_MES_PIECES)
    expect(texte).toBe(typo(`lot.pdf : ${REFUS_D_UN_BORDEREAU_AU_CLIENT_AVEC_MA_BANQUE}.`))
  })

  it('le module fermé : le refus sans renvoi, jamais le message rendu tel quel', async () => {
    faux.codes['dossier-a'] = '86.90E'
    const texte = await deposerUnBordereau(MODULES_OPTIONNELS.filter((m) => m !== 'assurance_maladie'), LIGNE_DU_BORDEREAU_SANS_MA_BANQUE)
    expect(texte).toBe(typo(`lot.pdf : ${REFUS_D_UN_BORDEREAU_AU_CLIENT}.`))
    expect(texte).not.toContain('Facturé à')
  })
})
