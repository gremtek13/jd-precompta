import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MonExigence } from './deuxFacteursExiges'
import { useExigenceDeuxFacteurs } from './useExigenceDeuxFacteurs'

// CE QUE LA PORTE LIT DU COMPTE CONNECTÉ (C7, second temps ; relecture des préparées du 01/01/2027, prep-20#3). Après un retrait
// du second facteur, la base refuse tout jeton émis avant lui, aal2 compris : la porte lit donc aussi à aal2 (hier, elle s'y
// ouvrait sans rien lire), et relit au retour sur l'onglet — l'appareil d'à côté apprend le retrait sans recharger la page. Une
// relecture garde la réponse d'avant tant qu'elle n'est pas revenue (la porte ne repasse pas par « Chargement… », qui démonterait
// tout l'écran), et une relecture ratée la garde aussi (la base reste la garde) ; un autre compte ou un autre niveau ne la reprend
// jamais.

const etat = vi.hoisted(() => ({
  exporte: true,
  reponses: [] as ({ ok: true; valeur: MonExigence } | { ok: false; message: string })[],
  attentes: [] as ((r: unknown) => void)[],
  lectures: 0,
  visibilite: 'visible' as DocumentVisibilityState,
}))

vi.mock('./deuxFacteursExiges', async (original) => {
  const m = await original<typeof import('./deuxFacteursExiges')>()
  return { ...m, get DEUX_FACTEURS_EXIGES_EXPORTE() { return etat.exporte } }
})
// Chaque lecture attend que le test la rende, dans l'ordre : ce qui vient pendant elle se voit.
vi.mock('./deuxFacteursExigesAppels', () => ({
  lireMonExigence: () => {
    etat.lectures += 1
    return new Promise((rendre) => { etat.attentes.push(rendre) })
  },
}))

const b64url = (valeur: unknown) => Buffer.from(JSON.stringify(valeur)).toString('base64url')
const jeton = (aal: string) => `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: 'u', aal })}.c2lnbmF0dXJl`
const SATISFAITE: MonExigence = { exigee: false, satisfaite: true, espace: 'cabinet' }
const RETIRE: MonExigence = { exigee: false, satisfaite: false, espace: 'cabinet' }

async function rendre(reponse: { ok: true; valeur: MonExigence } | { ok: false; message: string }) {
  const suivante = etat.attentes.shift()
  expect(suivante, 'une lecture en attente').toBeDefined()
  await act(async () => { suivante?.(reponse) })
}

function changerDeVisibilite(v: DocumentVisibilityState) {
  etat.visibilite = v
  act(() => { document.dispatchEvent(new Event('visibilitychange')) })
}

beforeEach(() => {
  etat.exporte = true
  etat.attentes = []
  etat.lectures = 0
  etat.visibilite = 'visible'
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => etat.visibilite })
})

describe('useExigenceDeuxFacteurs', () => {
  it('le drapeau baissé : rien n’est lu, ni au montage ni au retour sur l’onglet', () => {
    etat.exporte = false
    renderHook(() => useExigenceDeuxFacteurs('u1', jeton('aal2')))
    changerDeVisibilite('hidden')
    changerDeVisibilite('visible')
    expect(etat.lectures).toBe(0)
  })

  it('à aal2 aussi, la porte lit : « lecture » avant la réponse, la réponse ensuite', async () => {
    const { result } = renderHook(() => useExigenceDeuxFacteurs('u1', jeton('aal2')))
    expect(result.current).toEqual({ etat: 'lecture' })
    expect(etat.lectures).toBe(1)
    await rendre({ ok: true, valeur: RETIRE })
    expect(result.current).toEqual({ etat: 'lue', valeur: RETIRE })
  })

  it('au retour sur l’onglet, elle relit ; la réponse d’avant reste pendant la relecture, la nouvelle la remplace', async () => {
    const { result } = renderHook(() => useExigenceDeuxFacteurs('u1', jeton('aal2')))
    await rendre({ ok: true, valeur: SATISFAITE })
    changerDeVisibilite('hidden')
    expect(etat.lectures).toBe(1)
    changerDeVisibilite('visible')
    expect(etat.lectures).toBe(2)
    expect(result.current).toEqual({ etat: 'lue', valeur: SATISFAITE })
    await rendre({ ok: true, valeur: RETIRE })
    expect(result.current).toEqual({ etat: 'lue', valeur: RETIRE })
  })

  it('une relecture ratée garde la réponse d’avant ; une première lecture ratée ferme', async () => {
    const { result } = renderHook(() => useExigenceDeuxFacteurs('u1', jeton('aal2')))
    await rendre({ ok: true, valeur: SATISFAITE })
    changerDeVisibilite('visible')
    await rendre({ ok: false, message: 'la lecture n’a pas abouti.' })
    expect(result.current).toEqual({ etat: 'lue', valeur: SATISFAITE })
    const autre = renderHook(() => useExigenceDeuxFacteurs('u2', jeton('aal1')))
    await rendre({ ok: false, message: 'la lecture n’a pas abouti.' })
    expect(autre.result.current).toEqual({ etat: 'illisible' })
  })

  it('un autre niveau ou un autre compte ne reprend jamais la réponse d’avant : « lecture », puis la sienne', async () => {
    let props = { userId: 'u1', jeton: jeton('aal1') }
    const { result, rerender } = renderHook(() => useExigenceDeuxFacteurs(props.userId, props.jeton))
    await rendre({ ok: true, valeur: { exigee: true, satisfaite: false, espace: 'client' } })
    props = { userId: 'u1', jeton: jeton('aal2') }
    rerender()
    expect(result.current).toEqual({ etat: 'lecture' })
    await rendre({ ok: true, valeur: { exigee: true, satisfaite: true, espace: 'client' } })
    expect(result.current).toEqual({ etat: 'lue', valeur: { exigee: true, satisfaite: true, espace: 'client' } })
    props = { userId: 'u2', jeton: jeton('aal2') }
    rerender()
    expect(result.current).toEqual({ etat: 'lecture' })
    await waitFor(() => expect(etat.lectures).toBe(3))
  })

  it('une réponse revenue après le départ de son compte ne s’affiche pas', async () => {
    let props = { userId: 'u1', jeton: jeton('aal2') }
    const { result, rerender } = renderHook(() => useExigenceDeuxFacteurs(props.userId, props.jeton))
    props = { userId: 'u2', jeton: jeton('aal2') }
    rerender()
    await rendre({ ok: true, valeur: RETIRE })
    expect(result.current).toEqual({ etat: 'lecture' })
    await rendre({ ok: true, valeur: SATISFAITE })
    expect(result.current).toEqual({ etat: 'lue', valeur: SATISFAITE })
  })
})
