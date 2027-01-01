import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import ClientAchats from './ClientAchats'
import { motsDuCabinet, pourLEspace } from '../lib/espaceVentes'
import type { MesAchatsLus } from '../lib/achatsClientLecture'
import {
  phrasesDuBilan, type AppelsDeLaReleve, type BilanDeLaReleve, type FluxAchat, type ListeDesAchats, type ReponseReception,
} from '../lib/receptionParLeClient'
import type { DrapeauxPlateforme, ReponsePlateforme } from '../lib/receptionPlateforme'

// « RELEVER MA PLATEFORME » DIT LES REFUS DE LA FONCTION AU TUTOIEMENT (edge-plateforme-agreee-4001#1). `plateforme-agreee`
// parle au cabinet : la réception du cabinet et celle du praticien, sous la case « Achats », partagent ses refus et ses
// motifs (« réessayez », « récupérez-le sur la plateforme », « recevez celles-ci, puis relevez de nouveau »). Le module de la
// relève les recopie tels quels ; l'écran les passe, comme ses autres refus, par `pourLEspace('client', …)`, et le praticien
// lit « réessaie », « récupère-le sur ta plateforme », « reçois celles-ci, puis relève de nouveau ». Chaque message que ces
// essais font rendre à la fonction est confronté à sa source : un refus changé là-bas, et l'essai ne prouverait plus rien.

const faux = vi.hoisted(() => ({ lecture: null as MesAchatsLus | null, releve: null as AppelsDeLaReleve | null }))

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ dossierActifId: 'd1', session: { user: { id: 'u1' } } }) }))
vi.mock('../lib/supabase', () => ({ supabase: { rpc: () => Promise.resolve({ data: {}, error: null }) } }))
vi.mock('../lib/receptionPlateforme', () => ({
  appelsDeLaReleveDuClient: () => {
    if (!faux.releve) throw new Error('relève non attendue dans ce test')
    return faux.releve
  },
}))
vi.mock('../lib/achatsClientLecture', () => ({
  lireMesAchats: () => (faux.lecture ? Promise.resolve(faux.lecture) : new Promise(() => {})),
}))

beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2027-01-08T10:00:00Z')) })
afterAll(() => { vi.useRealTimers() })
afterEach(() => { faux.lecture = null; faux.releve = null })

const SOURCE = readFileSync(resolve(process.cwd(), 'supabase/functions/plateforme-agreee/index.ts'), 'utf8')

// Les refus tels que la fonction les assemble, chacun avec les morceaux de sa source qui le portent.
const RECHERCHE_INTERROMPUE = 'La recherche des factures s\'est interrompue : réessayez.'
const TROP_LOURD = 'Ce document dépasse 10 Mo : récupérez-le sur la plateforme.'
const SANS_REPONSE = 'La plateforme n\'a pas répondu à temps (description du flux). Réessayez dans un instant.'
const ADRESSE_DES_JETONS = 'La plateforme ne connaît pas l\'adresse des jetons (404) : vérifiez-la.'
const ACCES_REFUSE = 'La plateforme refuse l\'accès (description du flux, 403) : l\'identité ouverte au cabinet n\'a pas les droits '
  + 'de lecture des flux de cette entreprise, ou l\'organisation est à préciser.'
const PLAFOND = 'plus de 100 factures d\'achat à la fois : recevez celles-ci, puis relevez de nouveau pour la suite'
const TROP_LENTE = 'la plateforme met trop de temps à rendre ses pages : relevez de nouveau'
const MORCEAUX: readonly string[] = [
  RECHERCHE_INTERROMPUE, 'const MAX_FICHIER_OCTETS = 10 * 1024 * 1024', 'const MAX_FLUX = 100',
  'Ce document dépasse ${MAX_FICHIER_OCTETS / (1024 * 1024)} Mo : récupérez-le sur la plateforme.', 'description du flux', '). Réessayez dans un instant.',
  ADRESSE_DES_JETONS, 'La plateforme refuse l\'accès (', ' : l\'identité ouverte au cabinet n\'a ',
  'pas les droits ${droits} de cette entreprise, ou l\'organisation est à préciser.', '"de lecture des flux"',
  'à la fois : ${lecture.apresPlafond}', '"recevez celles-ci, puis relevez de nouveau pour la suite"',
  'la plateforme met trop de temps à rendre ses pages : ${lecture.relance}', 'relance: "relevez de nouveau"',
]

// Ce qu'un texte du cabinet porte et qu'un texte lu par le praticien ne porte jamais : le vouvoiement des consignes.
const CONSIGNES_DU_CABINET = /réessayez|récupérez|recevez|relevez|vérifiez|laissez|ouverte au cabinet/i

const sansErreur: DrapeauxPlateforme = { definitif: false, raison: null, perimee: false, acces_refuse: false, identifiants_refuses: false }
const refus = <T,>(erreur: string, drapeaux: Partial<DrapeauxPlateforme> = {}): ReponsePlateforme<T> =>
  ({ erreur, drapeaux: { ...sansErreur, ...drapeaux }, donnees: null })
const flux = (id: string, recuLe: string): FluxAchat => ({
  id, sens: 'achat', syntaxe: 'CII', recu_le: recuLe, mis_a_jour: recuLe, etat: 'pret', deja_recue: false,
})
const liste = (f: FluxAchat[], p: { complete?: boolean; motif?: string | null } = {}): ReponsePlateforme<ListeDesAchats> => ({
  erreur: null, drapeaux: sansErreur, donnees: {
    hote: 'pa.exemple.fr', version: 'v1', depuis: null, complete: p.complete ?? true, motif: p.motif ?? null, jusqua: null,
    ecartes: { illisible: 0, format: 0, statut_inconnu: 0, doublons: 0 }, flux: f,
  },
})

const lecture = (): MesAchatsLus => ({
  dossierId: 'd1', etat: 'lus', pieces: { lignes: [], complete: true, motif: null }, paiements: { lignes: [], complete: true, motif: null },
  regleesParLeReleve: { etat: 'non_demandes' }, vues: { lignes: [], complete: true, motif: null },
})

async function relever(): Promise<HTMLElement> {
  faux.lecture = lecture()
  render(<ClientAchats />)
  const bouton = await screen.findByRole('button', { name: 'Relever ma plateforme' })
  await act(async () => { fireEvent.click(bouton) })
  return screen.getByRole('region', { name: 'Ma plateforme' })
}

describe('« Relever ma plateforme » : les refus de la fonction, au tutoiement', () => {
  it('chaque refus que ces essais font rendre est celui que la fonction assemble, morceau par morceau', () => {
    for (const morceau of MORCEAUX) expect(SOURCE, morceau).toContain(morceau)
  })

  it('une liste refusée (la recherche interrompue, l’adresse des jetons) se dit tutoyée', async () => {
    for (const [erreur, attendu] of [
      [RECHERCHE_INTERROMPUE, 'Ta plateforme n’a pas pu être relevée : La recherche des factures s\'est interrompue : réessaie.'],
      [ADRESSE_DES_JETONS, 'Ta plateforme n’a pas pu être relevée : La plateforme ne connaît pas l\'adresse des jetons (404) : vérifie-la.'],
    ] as const) {
      faux.releve = { lister: async () => refus(erreur), recevoir: async () => { throw new Error('aucune facture à recevoir') } }
      const section = await relever()
      expect(within(section).getByText(attendu)).toBeTruthy()
      expect(section.textContent).not.toMatch(CONSIGNES_DU_CABINET)
      expect(motsDuCabinet(section.textContent ?? '')).toEqual([])
      document.body.innerHTML = ''
    }
  })

  it('les factures restées et le motif d’une relève incomplète se disent tutoyés, sous leur date de réception', async () => {
    const refusParFacture: Record<string, ReponsePlateforme<ReponseReception>> = {
      f1: refus(TROP_LOURD, { definitif: true, raison: 'trop_lourd' }),
      f2: refus(SANS_REPONSE),
    }
    faux.releve = {
      lister: async () => liste([flux('f1', '2027-01-08T09:00:00.000Z'), flux('f2', '2027-01-07T09:00:00.000Z')], { complete: false, motif: PLAFOND }),
      recevoir: async (_version, flowId) => refusParFacture[flowId],
    }
    const section = await relever()
    const restees = within(section).getByRole('list', { name: 'Factures non reçues cette fois' })
    expect(within(restees).getByText('Facture reçue le 08/01/2027 : Ce document dépasse 10 Mo : récupère-le sur ta plateforme.')).toBeTruthy()
    expect(within(restees).getByText('Facture reçue le 07/01/2027 : La plateforme n\'a pas répondu à temps (description du flux). '
      + 'Réessaie dans un instant.')).toBeTruthy()
    expect(within(section).getByText('La relève n’est pas allée au bout : plus de 100 factures d\'achat à la fois : reçois celles-ci, '
      + 'puis relève de nouveau pour la suite.')).toBeTruthy()
    expect(section.textContent).not.toMatch(CONSIGNES_DU_CABINET)
    expect(motsDuCabinet(section.textContent ?? '')).toEqual([])
  })

  it('l’accès refusé en cours de relève l’arrête, sans « l’identité ouverte au cabinet »', async () => {
    faux.releve = {
      lister: async () => liste([flux('f1', '2027-01-08T09:00:00.000Z')]),
      recevoir: async () => refus(ACCES_REFUSE, { acces_refuse: true }),
    }
    const section = await relever()
    expect(within(section).getByText('Ta plateforme n’a pas pu être relevée : La plateforme refuse l\'accès (description du flux, 403) : '
      + 'l\'identité enregistrée n\'a pas les droits de lecture des flux de cette entreprise, ou l\'organisation est à préciser.')).toBeTruthy()
    expect(section.textContent).not.toMatch(CONSIGNES_DU_CABINET)
    expect(motsDuCabinet(section.textContent ?? '')).toEqual([])
  })

  it('le motif d’une plateforme trop lente se dit tutoyé', async () => {
    faux.releve = { lister: async () => liste([], { complete: false, motif: TROP_LENTE }), recevoir: async () => refus('aucune') }
    const section = await relever()
    expect(within(section).getByText('La relève n’est pas allée au bout : la plateforme met trop de temps à rendre ses pages : relève de nouveau.')).toBeTruthy()
    expect(section.textContent).not.toMatch(CONSIGNES_DU_CABINET)
  })

  it('les mots du praticien que le module écrit lui-même restent les siens, au caractère près', () => {
    for (const n of [1, 2]) {
      const bilan: BilanDeLaReleve = {
        recues: n, sansLisible: n, dejaLa: n, doublons: n, auCabinet: n, autreEntreprise: n, enAttente: n, rejetees: n, ecartees: n,
        // Autant de refus passagers que de refus définitifs : les deux phrases du bilan paraissent, au singulier puis au pluriel.
        echecs: Array.from({ length: 2 * n }, () => 'Facture reçue le 08/01/2027 : refus'), definitifs: n, interruption: null, complete: false,
        motif: 'la relève s’arrête après un grand nombre de pages : relève de nouveau pour la suite',
      }
      for (const phrase of phrasesDuBilan(bilan)) expect(pourLEspace('client', phrase)).toBe(phrase)
    }
    expect(phrasesDuBilan({ recues: 0, sansLisible: 0, dejaLa: 0, doublons: 0, auCabinet: 0, autreEntreprise: 0,
      enAttente: 0, rejetees: 0, ecartees: 0, definitifs: 0, echecs: [], interruption: null, complete: true, motif: null }).map((p) => pourLEspace('client', p)))
      .toEqual(['Ta plateforme n’a aucune facture d’achat à recevoir.'])
  })
})
