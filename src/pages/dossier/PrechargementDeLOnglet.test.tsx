import { lazy, Suspense } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import PrechargementDeLOnglet from './PrechargementDeLOnglet'
import { ongletDeLAdresse } from './chargeursDesOnglets'

// Chaque onglet doublé note son import au moment où son morceau est demandé : la fabrique de `vi.mock` ne court qu'à ce moment-là,
// et une seule fois par fichier — d'où un onglet différent par cas.
const demandes = vi.hoisted(() => [] as string[])
vi.mock('./BanqueTab', () => { demandes.push('banque'); return { default: () => null } })
vi.mock('./PiecesTab', () => { demandes.push('pieces'); return { default: () => null } })
vi.mock('./ChecklistTab', () => { demandes.push('checklist'); return { default: () => null } })
vi.mock('./EcrituresTab', () => { demandes.push('ecritures'); return { default: () => null } })
// Un morceau introuvable (site republié, réseau coupé) : l'import est rejeté.
vi.mock('./TvaTab', () => { demandes.push('tva'); throw new Error('Morceau introuvable.') })

// La page du dossier, chargée à sa première visite, dont le morceau n'arrive JAMAIS : tout ce que le test voit partir l'a été sans
// attendre qu'elle se rende.
const PageQuiNArriveJamais = lazy(() => new Promise<{ default: () => null }>(() => undefined))

function monterLaRoute(adresse: string) {
  const page = <PrechargementDeLOnglet><PageQuiNArriveJamais /></PrechargementDeLOnglet>
  return render(
    <MemoryRouter initialEntries={[adresse]}>
      <Suspense fallback={<p>Chargement de la page…</p>}>
        <Routes>
          <Route path="/dossiers/:id" element={page} />
          <Route path="/dossiers/:id/:tab" element={page} />
        </Routes>
      </Suspense>
    </MemoryRouter>,
  )
}

describe("le morceau de l'onglet de l'adresse part avec celui de la page", () => {
  it("l'onglet de l'adresse est demandé pendant que la page attend encore son morceau, et lui seul", async () => {
    monterLaRoute('/dossiers/d1/banque')
    await waitFor(() => expect(demandes).toContain('banque'))
    expect(screen.getByText('Chargement de la page…')).not.toBeNull()
    expect(demandes).toEqual(['banque'])
  })

  it("sans onglet dans l'adresse, c'est la Vue d'ensemble qui part, et rien d'autre", async () => {
    monterLaRoute('/dossiers/d2')
    await waitFor(() => expect(demandes).toContain('checklist'))
    expect(screen.getByText('Chargement de la page…')).not.toBeNull()
    expect(demandes).not.toContain('pieces')
    expect(demandes).not.toContain('ecritures')
  })

  it("un morceau introuvable se tait : ni erreur levée, ni promesse rejetée sans preneur, la page toujours en attente", async () => {
    monterLaRoute('/dossiers/d3/tva')
    await waitFor(() => expect(demandes).toContain('tva'))
    // Laisse le rejet se régler : une promesse rejetée sans preneur ferait échouer la suite (Vitest la relève).
    await new Promise((fin) => setTimeout(fin, 20))
    expect(screen.getByText('Chargement de la page…')).not.toBeNull()
    expect(demandes).not.toContain('pieces')
  })
})

describe("l'onglet que l'adresse demande", () => {
  it("un onglet connu se garde ; inconnu, absent ou hérité d'Object, il mène à la Vue d'ensemble", () => {
    expect(ongletDeLAdresse('ecritures')).toBe('ecritures')
    expect(ongletDeLAdresse(undefined)).toBe('checklist')
    expect(ongletDeLAdresse('inconnu')).toBe('checklist')
    expect(ongletDeLAdresse('toString')).toBe('checklist')
    expect(ongletDeLAdresse('')).toBe('checklist')
  })
})
