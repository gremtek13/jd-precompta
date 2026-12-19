import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CHARGEURS_DES_PAGES, cheminDuFragment, pageDeLAdresse, prechargerLaPage, type PageChargee } from './chargeursDesPages'

// LE MORCEAU DE LA PREMIÈRE PAGE (19/12/2026). La table des imports est celle des `lazy` d'App.tsx, et la page qu'un chemin désigne
// est celle que la route d'App.tsx monte : les deux se confrontent au texte d'App.tsx, jamais à une liste recopiée ici.

const appele = vi.hoisted(() => ({ pages: [] as string[], onglets: [] as (string | undefined)[] }))
vi.mock('./ClientHome', () => { appele.pages.push('ClientHome'); return { default: () => null } })
vi.mock('./DossierDetail', () => { appele.pages.push('DossierDetail'); return { default: () => null } })
// Un morceau qui ne vient pas (réseau coupé, morceau périmé) : l'échec se tait, la limite du chargement le dira au rendu.
vi.mock('./DossiersList', () => { throw new Error('morceau introuvable') })
vi.mock('./dossier/chargeursDesOnglets', () => ({ prechargerLOngletDeLAdresse: (onglet: string | undefined) => { appele.onglets.push(onglet) } }))

afterEach(() => { appele.pages = []; appele.onglets = [] })

const APP = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8')

/** Les routes d'App.tsx de chaque espace et le composant que monte chacune (le premier nom de la table dans son `element`). */
function routesDApp(): { espace: 'cabinet' | 'client'; chemin: string; page: string | null }[] {
  const debutClient = APP.indexOf("{role === 'client' && (")
  const debutCabinet = APP.indexOf("{role === 'cabinet' && (")
  expect(debutClient).toBeGreaterThan(debutCabinet)
  expect(debutCabinet).toBeGreaterThan(0)
  const routes: { espace: 'cabinet' | 'client'; chemin: string; page: string | null }[] = []
  for (const m of APP.matchAll(/<Route path="([^"]+)" element=\{(.*?)\} \/>\}?$/gm)) {
    if (m.index < debutCabinet) continue
    const noms = [...m[2].matchAll(/<(\w+)/g)].map((n) => n[1]).filter((n) => Object.hasOwn(CHARGEURS_DES_PAGES, n))
    routes.push({ espace: m.index < debutClient ? 'cabinet' : 'client', chemin: m[1], page: noms[0] ?? null })
  }
  return routes
}

describe('la table des pages et les routes d’App.tsx', () => {
  it('chaque `lazy` d’App.tsx prend son import dans la table, sous son nom, et chaque entrée de la table y sert', () => {
    const lazys = [...APP.matchAll(/const (\w+) = lazy\(([^)]*\)?)\)/g)].map((m) => [m[1], m[2]])
    expect(lazys.length).toBe(Object.keys(CHARGEURS_DES_PAGES).length)
    for (const [nom, chargeur] of lazys) expect(chargeur).toBe(`CHARGEURS_DES_PAGES.${nom}`)
    expect(lazys.map(([nom]) => nom).sort()).toEqual(Object.keys(CHARGEURS_DES_PAGES).sort())
    expect(APP).not.toMatch(/import\(\s*['"]\.\/pages\//)
  })

  it('le chemin de chaque route désigne la page qu’elle monte ; la redirection, la page d’arrivée de l’espace', () => {
    const routes = routesDApp()
    expect(routes.filter((r) => r.espace === 'client').length).toBeGreaterThanOrEqual(17)
    expect(routes.filter((r) => r.espace === 'cabinet').length).toBeGreaterThanOrEqual(8)
    for (const r of routes) {
      if (r.chemin === '*') {
        const arrivee = /<Navigate to="([^"]+)"/.exec(APP.slice(APP.indexOf(`path="*"`, r.espace === 'client' ? APP.indexOf("{role === 'client' && (") : 0)))![1]
        expect(pageDeLAdresse(r.espace, '/une-adresse-inconnue').page, r.espace).toBe(pageDeLAdresse(r.espace, arrivee).page)
        continue
      }
      expect(r.page, `${r.espace} ${r.chemin}`).not.toBeNull()
      const chemin = r.chemin.replace(':id', 'd1').replace(':tab', 'banque')
      expect(pageDeLAdresse(r.espace, chemin).page, `${r.espace} ${r.chemin}`).toBe(r.page)
    }
  })
})

describe('le chemin, l’espace et la page', () => {
  it('le chemin du routeur dans le fragment, sans sa requête', () => {
    expect(cheminDuFragment('')).toBe('/')
    expect(cheminDuFragment('#/')).toBe('/')
    expect(cheminDuFragment('#/accueil')).toBe('/accueil')
    expect(cheminDuFragment('#/dossiers/d1/pieces?piece=p1')).toBe('/dossiers/d1/pieces')
    expect(cheminDuFragment('#accueil')).toBe('/accueil')
  })

  it('le dossier et son onglet ; un dossier n’est pas une page du client', () => {
    expect(pageDeLAdresse('cabinet', '/dossiers/d1')).toEqual({ page: 'DossierDetail', onglet: undefined })
    expect(pageDeLAdresse('cabinet', '/dossiers/d1/banque')).toEqual({ page: 'DossierDetail', onglet: 'banque' })
    expect(pageDeLAdresse('client', '/dossiers/d1/banque')).toEqual({ page: 'ClientHome' })
    expect(pageDeLAdresse('cabinet', '/')).toEqual({ page: 'DossiersList' })
    expect(pageDeLAdresse('client', '/')).toEqual({ page: 'ClientHome' })
    expect(pageDeLAdresse('client', '/securite')).toEqual({ page: 'SecuriteDuCompte' })
  })
})

describe('prechargerLaPage', () => {
  it('demande le morceau de la page, sans rien attendre ni monter', async () => {
    prechargerLaPage('client', '/')
    await vi.waitFor(() => expect(appele.pages).toEqual(['ClientHome' satisfies PageChargee]))
    expect(appele.onglets).toEqual([])
  })

  it('… et, pour un dossier, celui de son onglet', async () => {
    prechargerLaPage('cabinet', '/dossiers/d1/caisse')
    await vi.waitFor(() => expect(appele.pages).toEqual(['DossierDetail']))
    expect(appele.onglets).toEqual(['caisse'])
  })

  it('un morceau qui ne vient pas se tait : ni exception, ni rejet sans preneur', async () => {
    expect(() => prechargerLaPage('cabinet', '/dossiers')).not.toThrow()
    // Un rejet sans preneur ferait échouer la suite (Vitest les compte) : on laisse passer quelques tours.
    await new Promise((r) => setTimeout(r, 20))
    await expect(CHARGEURS_DES_PAGES.DossiersList()).rejects.toThrow()
  })
})
