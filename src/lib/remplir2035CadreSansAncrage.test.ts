import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Cadre1ARemplir } from './casesDeduites2035'

// Filet du 01/01/2027 — une case du cadre 1 que le formulaire ne repère pas se dit dans `codesSansAncrage` (filet-2035-pdf#4).
// Sur le formulaire livré, toutes les cases du cadre 1 s'ancrent : le plan du cadre 1 est simulé ici, qui n'ancre pas AK, comme
// le ferait un millésime substitut dont la mise en page a bougé. Le pdf.js « legacy », comme dans remplir2035Cadre1.test.ts.
vi.mock('pdfjs-dist', async () => await import('pdfjs-dist/legacy/build/pdf.mjs'))
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', async () => {
  const { createRequire } = await import('node:module')
  const { pathToFileURL } = await import('node:url')
  return { default: pathToFileURL(createRequire(import.meta.url).resolve('pdfjs-dist/legacy/build/pdf.worker.mjs')).href }
})
vi.mock('./gabaritCadre1', async (origine) => ({
  ...(await origine<typeof import('./gabaritCadre1')>()),
  planDuCadre1: () => ({ inscriptions: [], aSaisir: [], codesSansAncrage: ['AK'] }),
}))

const { remplir2035 } = await import('./remplir2035')

const ENTETE = { nom: 'DUPONT', activite: 'Infirmier', siret: '12345678900011' }
const REDEVABLE: Cadre1ARemplir = { recettesDepenses: true, comptabiliteTenue: 'hors_taxe', montantDesImmobilisations: 12345, codeDuPraticien: null, dureeDeLaPeriode: null }

let codesSansAncrage: string[] = []
beforeAll(async () => {
  vi.stubGlobal('fetch', async (chemin: string) => {
    const octets = readFileSync(`public${chemin}`)
    return { ok: true, status: 200, arrayBuffer: async () => octets.buffer.slice(octets.byteOffset, octets.byteOffset + octets.byteLength) }
  })
  try {
    codesSansAncrage = (await remplir2035(new Map([['BA', 1000]]), ENTETE, null, 2025, null, REDEVABLE)).codesSansAncrage
  } finally {
    vi.unstubAllGlobals()
  }
})

describe('Filet du 01/01/2027 — remplir2035, une case du cadre 1 sans ancrage', () => {
  it('AK non repérée se dit ; BA, qui s’ancre sur le vrai formulaire, ne se dit pas', () => {
    expect(codesSansAncrage).toEqual(['AK'])
  })
})
