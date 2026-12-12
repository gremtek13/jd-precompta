import { describe, expect, it } from 'vitest'
import {
  NB_LIGNES_MAXIMUM, SAUVEGARDES_TELECHARGEES_PREVUES, attesterLaSauvegarde, lireLaDerniereSauvegarde, nombreDeLignesAccepte,
  phraseDeLaDerniereSauvegarde, raisonDeNePasAttester, type ClientDesSauvegardes,
} from './sauvegardesTelechargees'
import { fichiersDuSchema, fichiersPrepares } from '../test/schema'

// SAUVQ1-Q1 (A) : la date de chaque sauvegarde téléchargée, gardée en base. Ces tests confrontent le module au texte de la
// migration, en production depuis le 29/11/2026 (269), et jouent ses deux états sur un faux client.

const EXPORTEE = 'supabase/schema/20261129140356_sauvegardes_telechargees.sql'
const textePrepare = () => fichiersDuSchema().find((f) => f.chemin === EXPORTEE)?.texte ?? ''

function faux(lecture: { data: unknown; error: unknown }, appel: { data: unknown; error: unknown }) {
  const vus: unknown[] = []
  const client: ClientDesSauvegardes = {
    from: () => ({
      select: (colonnes) => ({
        eq: (colonne, valeur) => ({
          order: () => ({ order: () => ({ limit: () => ({ maybeSingle: async () => { vus.push([colonnes, colonne, valeur]); return lecture } }) }) }),
        }),
      }),
    }),
    rpc: async (fonction, args) => { vus.push([fonction, args]); return appel },
  }
  return { client, vus }
}

describe('les sauvegardes téléchargées (SAUVQ1-Q1)', () => {
  it('le drapeau est levé : la migration est dans l’export, et plus parmi les préparées', () => {
    expect(SAUVEGARDES_TELECHARGEES_PREVUES).toBe(true)
    expect(textePrepare()).toContain('create table public.sauvegardes_telechargees')
    expect(fichiersPrepares().some((f) => f.chemin.includes('sauvegardes_telechargees'))).toBe(false)
  })

  it('le module redit la migration : la borne, la fonction et ses deux paramètres, la lecture du cabinet', () => {
    const texte = textePrepare()
    expect(texte).toContain('check (nb_lignes between 0 and 100000000)')
    expect(NB_LIGNES_MAXIMUM).toBe(100000000)
    expect(texte).toContain('create function public.attester_sauvegarde_telechargee(p_dossier_id uuid, p_nb_lignes integer)')
    expect(texte).toContain('for select to authenticated using (public.admin_du_dossier(dossier_id))')
    expect(texte).toContain('values (p_dossier_id, auth.uid(), p_nb_lignes)')
  })

  it('le drapeau baissé, rien ne se lit ni ne s’écrit', async () => {
    const { client, vus } = faux({ data: null, error: null }, { data: null, error: null })
    expect(await lireLaDerniereSauvegarde(client, 'd', false)).toEqual({ etat: 'non_gardee' })
    expect(await attesterLaSauvegarde(client, 'd', 3, false)).toEqual({ etat: 'non_gardee' })
    expect(vus).toEqual([])
    expect(phraseDeLaDerniereSauvegarde({ etat: 'non_gardee' }, (i) => i)).toBeNull()
  })

  it('le drapeau levé : la dernière lue, aucune, ou illisible — jamais « aucune » sur une erreur', async () => {
    const lue = faux({ data: { faite_le: '2026-11-29T10:00:00+00:00', nb_lignes: 42 }, error: null }, { data: null, error: null })
    expect(await lireLaDerniereSauvegarde(lue.client, 'd1', true)).toEqual({ etat: 'lue', faiteLe: '2026-11-29T10:00:00+00:00', nbLignes: 42 })
    expect(lue.vus).toEqual([['faite_le, nb_lignes', 'dossier_id', 'd1']])
    expect((await lireLaDerniereSauvegarde(faux({ data: null, error: null }, { data: null, error: null }).client, 'd', true)).etat).toBe('aucune')
    expect((await lireLaDerniereSauvegarde(faux({ data: null, error: { message: 'non' } }, { data: null, error: null }).client, 'd', true)).etat).toBe('illisible')
    expect((await lireLaDerniereSauvegarde(faux({ data: { faite_le: 3 }, error: null }, { data: null, error: null }).client, 'd', true)).etat).toBe('illisible')
    expect(phraseDeLaDerniereSauvegarde({ etat: 'lue', faiteLe: 'x', nbLignes: 42 }, () => '29/11/2026')).toContain('le 29/11/2026 (42 lignes)')
    expect(phraseDeLaDerniereSauvegarde({ etat: 'aucune' }, (i) => i)).toContain('en télécharger une avant de supprimer')
    expect(phraseDeLaDerniereSauvegarde({ etat: 'illisible', message: 'm' }, (i) => i)).toContain('n’a pas pu être lue')
  })

  it('sans le dernier paramètre, le drapeau du module décide : levé, la lecture et l’attestation partent', async () => {
    const { client, vus } = faux({ data: null, error: null }, { data: [{ id: 'i', faite_le: '2026-11-29T10:00:00+00:00' }], error: null })
    expect(await lireLaDerniereSauvegarde(client, 'd')).toEqual({ etat: 'aucune' })
    expect(await attesterLaSauvegarde(client, 'd', 3)).toEqual({ etat: 'attestee', faiteLe: '2026-11-29T10:00:00+00:00' })
    expect(vus).toHaveLength(2)
  })

  it('le drapeau levé : l’attestation part avec ses deux paramètres, un nombre hors des bornes se refuse avant l’appel', async () => {
    const ok = faux({ data: null, error: null }, { data: [{ id: 'i', faite_le: '2026-11-29T10:00:00+00:00' }], error: null })
    expect(await attesterLaSauvegarde(ok.client, 'd1', 7, true)).toEqual({ etat: 'attestee', faiteLe: '2026-11-29T10:00:00+00:00' })
    expect(ok.vus).toEqual([['attester_sauvegarde_telechargee', { p_dossier_id: 'd1', p_nb_lignes: 7 }]])
    const refus = faux({ data: null, error: null }, { data: null, error: { message: 'Accès refusé à ce dossier.' } })
    expect(await attesterLaSauvegarde(refus.client, 'd', 1, true)).toEqual({ etat: 'refusee', message: 'Accès refusé à ce dossier.' })
    const vide = faux({ data: null, error: null }, { data: [], error: null })
    expect((await attesterLaSauvegarde(vide.client, 'd', 1, true)).etat).toBe('refusee')
    const borne = faux({ data: null, error: null }, { data: null, error: null })
    expect((await attesterLaSauvegarde(borne.client, 'd', -1, true)).etat).toBe('refusee')
    expect((await attesterLaSauvegarde(borne.client, 'd', 1.5, true)).etat).toBe('refusee')
    expect(borne.vus).toEqual([])
    expect(nombreDeLignesAccepte(0)).toBe(true)
    expect(nombreDeLignesAccepte(NB_LIGNES_MAXIMUM + 1)).toBe(false)
  })
})

// SAUVQ1-R1 (A) : seule une sauvegarde restaurable et complète s'atteste.
describe('ce qui ne s’atteste pas (SAUVQ1-R1)', () => {
  it('restaurable et complète : rien n’empêche l’attestation', () => {
    expect(raisonDeNePasAttester({ restaurable: true, logosManquants: false, affectationsNonPortees: false })).toBeNull()
  })

  it('chaque réserve se dit, seule ou avec l’autre', () => {
    expect(raisonDeNePasAttester({ restaurable: false, logosManquants: false, affectationsNonPortees: false })).toContain('elle ne pourra pas être restaurée en l’état')
    expect(raisonDeNePasAttester({ restaurable: true, logosManquants: true, affectationsNonPortees: false })).toContain('un logo des factures n’a pas pu y entrer')
    const deux = raisonDeNePasAttester({ restaurable: false, logosManquants: true, affectationsNonPortees: false }) ?? ''
    expect(deux).toContain('contient pas) ; un logo des factures')
    expect(deux.startsWith('Sa date n’est pas gardée en base : ')).toBe(true)
    // Faite par un membre de l'équipe : elle ne porte pas les affectations, et ne se dit pas complète.
    expect(raisonDeNePasAttester({ restaurable: true, logosManquants: false, affectationsNonPortees: true })).toBe(
      'Sa date n’est pas gardée en base : faite par un compte qui n’est pas chef du cabinet, elle ne porte pas les affectations des '
      + 'membres de l’équipe. La confirmation d’une suppression de ce dossier ne la rappellera que depuis cet onglet ; ailleurs, elle '
      + 'rappellera la dernière sauvegarde complète.')
  })
})
