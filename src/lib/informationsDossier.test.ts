import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  COLONNES_RETENUES,
  INFORMATIONS_CHANGEES_DEPUIS,
  chargerInformationsDossier,
  enregistrerInformationsDossier,
  payloadInformations,
  type SaisieInformations,
} from './informationsDossier'
import { VERSION_TENUE_PAR_LA_BASE_PREVUE } from './versionTenueParLaBase'
import type { InformationsDossier } from './types'

// CE QUE CE MODULE DOIT SAVOIR DIRE : la différence entre « ce dossier n'a rien rempli » et « on
// n'a pas pu lire ». Les deux rendaient jusqu'ici le même formulaire vide, et l'enregistrement qui
// suit porte TOUS les champs — donc écrase ce qu'on n'a pas lu.
const faux = vi.hoisted(() => ({
  lecture: { data: null as InformationsDossier | null, error: null as { message: string } | null },
  ecriture: { error: null as { message: string; code?: string } | null },
  // Ce que rend la modification d'une ligne lue : la ligne écrite, ou rien (changée depuis, ou écartée).
  modification: { data: { id: 'i1' } as { id: string } | null, error: null as { message: string } | null },
  payloads: [] as unknown[],
  insertions: [] as unknown[],
  modifications: [] as unknown[],
  filtres: [] as [string, string, unknown][],
}))

vi.mock('./supabase', () => ({
  supabase: {
    from: () => {
      const chaine: Record<string, unknown> = {}
      let enModification = false
      Object.assign(chaine, {
        select: () => chaine,
        eq: (colonne: string, valeur: unknown) => { faux.filtres.push(['eq', colonne, valeur]); return chaine },
        is: (colonne: string, valeur: unknown) => { faux.filtres.push(['is', colonne, valeur]); return chaine },
        maybeSingle: () => Promise.resolve(enModification ? faux.modification : faux.lecture),
        insert: (payload: unknown) => {
          faux.payloads.push(payload)
          faux.insertions.push(payload)
          return Promise.resolve(faux.ecriture)
        },
        update: (payload: unknown) => {
          enModification = true
          faux.payloads.push(payload)
          faux.modifications.push(payload)
          return chaine
        },
      })
      return chaine
    },
  },
}))

function ligne(o: Partial<InformationsDossier> = {}): InformationsDossier {
  return {
    id: 'i1', dossier_id: 'd1', vehicule_type: 'personnel_ik', vehicule_libelle: 'Peugeot 308',
    jours_travailles_an: 218, tickets_restaurant: true,
    justificatif_tickets_restaurant_recu: false, cheques_vacances: true,
    justificatif_cheques_vacances_recu: false, notes: 'Local partagé',
    updated_at: '2026-09-20T10:00:00Z', ...o,
  }
}

function saisie(o: Partial<SaisieInformations> = {}): SaisieInformations {
  return {
    vehiculeType: 'personnel_ik', vehiculeLibelle: 'Peugeot 308', joursTravailles: '218',
    ticketsRestaurant: true, chequesVacances: false, notes: 'Local partagé', ...o,
  }
}

beforeEach(() => {
  faux.lecture = { data: null, error: null }
  faux.ecriture = { error: null }
  faux.modification = { data: { id: 'i1' }, error: null }
  faux.payloads = []
  faux.insertions = []
  faux.modifications = []
  faux.filtres = []
})

describe('chargerInformationsDossier — « rien à lire » et « pas pu lire » ne sont pas la même chose', () => {
  it('rend la ligne du dossier', async () => {
    faux.lecture = { data: ligne(), error: null }
    const { informations, erreur } = await chargerInformationsDossier('d1')
    expect(informations?.vehicule_type).toBe('personnel_ik')
    expect(erreur).toBeNull()
  })

  it('rend « rien », sans erreur, sur un dossier qui n’a jamais rempli le formulaire', async () => {
    // Le garde SYMÉTRIQUE : sans lui, « l'écran refuse d'enregistrer quand ça a échoué » serait
    // satisfait par un écran qui refuse TOUJOURS — c'est-à-dire un formulaire qu'on ne peut plus
    // remplir sur un dossier neuf, qui est le cas le plus courant.
    faux.lecture = { data: null, error: null }
    const { informations, erreur } = await chargerInformationsDossier('d1')
    expect(informations).toBeNull()
    expect(erreur).toBeNull()
  })

  it('REND l’erreur quand la lecture échoue, au lieu de la jeter', async () => {
    // Le défaut d'origine : `const { data } = …` puis `if (data)`. Une session expirée laissait le
    // formulaire sur ses valeurs par défaut, sans un mot.
    faux.lecture = { data: null, error: { message: 'JWT expired' } }
    const { informations, erreur } = await chargerInformationsDossier('d1')
    expect(informations).toBeNull()
    expect(erreur).toContain('JWT expired')
  })

  it('lit le message d’une erreur Postgrest, qui n’est PAS une instance d’Error', async () => {
    // L'objet nu est exactement ce que rend le chemin non levant de postgrest-js, et c'est le piège
    // que `messageErreur` existe pour fermer : un `instanceof Error` jetterait la raison.
    faux.lecture = { data: null, error: { message: 'permission denied for table informations_dossier' } }
    const { erreur } = await chargerInformationsDossier('d1')
    // La phrase d'abord, le message entre parenthèses : il ne la remplace plus (PRAT3-Q1).
    expect(erreur).toBe("Les informations du dossier n'ont pas pu être lues (permission denied for table informations_dossier).")
  })

  it('retombe sur un repli parlant quand l’erreur ne porte pas de message', async () => {
    faux.lecture = { data: null, error: { message: '' } }
    const { erreur } = await chargerInformationsDossier('d1')
    expect(erreur).toBe("Les informations du dossier n'ont pas pu être lues.")
  })
})

describe('payloadInformations — ce que le formulaire envoie vraiment', () => {
  it('retire le libellé quand il n’y a aucun véhicule', () => {
    // Un champ grisé GARDE sa valeur : la règle est déjà payée sur la carte Véhicules, et ici elle
    // enverrait le modèle d'une voiture que le dossier déclare ne pas avoir.
    const p = payloadInformations('d1', saisie({ vehiculeType: 'aucun', vehiculeLibelle: 'Peugeot 308' }))
    expect(p.vehicule_type).toBe('aucun')
    expect(p.vehicule_libelle).toBeNull()
  })

  it('garde le libellé, nettoyé, quand il y a un véhicule', () => {
    const p = payloadInformations('d1', saisie({ vehiculeLibelle: '  Peugeot 308  ' }))
    expect(p.vehicule_libelle).toBe('Peugeot 308')
  })

  it('rend null plutôt qu’une chaîne vide sur les jours et les notes', () => {
    const p = payloadInformations('d1', saisie({ joursTravailles: '', notes: '   ' }))
    expect(p.jours_travailles_an).toBeNull()
    expect(p.notes).toBeNull()
  })

  it('convertit les jours travaillés en nombre', () => {
    expect(payloadInformations('d1', saisie({ joursTravailles: '218' })).jours_travailles_an).toBe(218)
  })

  it('n’écrit AUCUN des deux justificatifs reçus', () => {
    // Ils se cochent depuis la Checklist. Les poser ici les remettrait à faux à chaque
    // enregistrement du formulaire — un travail déjà fait, défait sans un signal.
    const p = payloadInformations('d1', saisie()) as Record<string, unknown>
    expect('justificatif_tickets_restaurant_recu' in p).toBe(false)
    expect('justificatif_cheques_vacances_recu' in p).toBe(false)
  })
})

describe('enregistrerInformationsDossier (VERS-Q1, VERS-Q3)', () => {
  it('sans ligne lue, une insertion — jamais un upsert qui écraserait une ligne créée entre-temps', async () => {
    expect(await enregistrerInformationsDossier('d1', saisie(), null)).toBeNull()
    expect(faux.insertions).toHaveLength(1)
    expect(faux.modifications).toHaveLength(0)
    expect(faux.insertions[0]).toMatchObject({ dossier_id: 'd1' })
    expect('updated_at' in (faux.insertions[0] as Record<string, unknown>)).toBe(false)
  })

  it('une ligne créée entre-temps (23505) se dit « changée depuis », pour que l’écran relise', async () => {
    faux.ecriture = { error: { message: 'duplicate key value violates unique constraint', code: '23505' } }
    expect(await enregistrerInformationsDossier('d1', saisie(), null)).toEqual({ message: INFORMATIONS_CHANGEES_DEPUIS, changee: true })
  })

  it('REND le message quand l’insertion échoue autrement', async () => {
    faux.ecriture = { error: { message: 'new row violates row-level security policy' } }
    const erreur = await enregistrerInformationsDossier('d1', saisie(), null)
    expect(erreur?.message).toContain('row-level security')
    expect(erreur?.changee).toBe(false)
  })

  it('une ligne lue se MODIFIE en retenant ses colonnes et la version que la base tient', async () => {
    expect(VERSION_TENUE_PAR_LA_BASE_PREVUE).toBe(true)
    const lue = ligne({ vehicule_libelle: null, notes: 'long texte libre' })
    expect(await enregistrerInformationsDossier('d1', saisie(), lue)).toBeNull()
    expect(faux.insertions).toHaveLength(0)
    expect(faux.modifications).toHaveLength(1)
    const modification = faux.modifications[0] as Record<string, unknown>
    expect('dossier_id' in modification).toBe(false)
    expect('updated_at' in modification).toBe(false)
    expect(faux.filtres).toEqual([
      ['eq', 'id', 'i1'], ['eq', 'dossier_id', 'd1'],
      ['eq', 'vehicule_type', 'personnel_ik'], ['is', 'vehicule_libelle', null], ['eq', 'jours_travailles_an', 218],
      ['eq', 'tickets_restaurant', true], ['eq', 'cheques_vacances', true], ['eq', 'updated_at', '2026-09-20T10:00:00Z'],
    ])
    // Le texte libre ne part pas dans l'adresse de la requête : la version le couvre.
    expect(COLONNES_RETENUES).not.toContain('notes')
  })

  it('aucune ligne rendue : « changée depuis, ou refusée », jamais un succès', async () => {
    faux.modification = { data: null, error: null }
    expect(await enregistrerInformationsDossier('d1', saisie(), ligne())).toEqual({ message: INFORMATIONS_CHANGEES_DEPUIS, changee: true })
  })

  it('une erreur de la modification se dit, sans relecture', async () => {
    faux.modification = { data: null, error: { message: 'JWT expired' } }
    expect(await enregistrerInformationsDossier('d1', saisie(), ligne())).toEqual({ message: 'JWT expired', changee: false })
  })

  // Relecture adverse du 13/12/2026 : une réponse perdue n'est ni « changée depuis » ni un refus ordinaire — l'écriture a pu passer ;
  // l'issue le marque, lu sur l'erreur brute, pour que l'écran relise la ligne sans toucher à la saisie.
  it('une connexion coupée, à la modification comme à l’insertion, se marque `coupee` ; un refus rendu non', async () => {
    faux.modification = { data: null, error: { message: 'TypeError: Load failed' } }
    const modifiee = await enregistrerInformationsDossier('d1', saisie(), ligne())
    expect(modifiee).toMatchObject({ changee: false, coupee: true })
    expect(modifiee?.message).toMatch(/peut-être abouti/)
    faux.ecriture = { error: { message: 'TypeError: Failed to fetch' } }
    expect(await enregistrerInformationsDossier('d1', saisie(), null)).toMatchObject({ changee: false, coupee: true })
    faux.ecriture = { error: { message: 'new row violates row-level security policy' } }
    expect((await enregistrerInformationsDossier('d1', saisie(), null))?.coupee).toBeUndefined()
  })
})
