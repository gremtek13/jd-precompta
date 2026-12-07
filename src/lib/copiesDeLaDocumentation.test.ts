import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  COPIES_DATEES_DE_LA_DOCUMENTATION, DOSSIER_DES_COPIES_DE_LA_DOCUMENTATION, copieDateeDe, copieEnVigueurAu,
} from './copiesDeLaDocumentation'

// DOCV-Q2 (A) : une copie datée de la documentation des traitements dans le dépôt, à chaque version. Ce garde fait tomber une
// documentation changée sans sa copie, une copie retouchée, et une copie posée sans sa ligne (ou l'inverse).

const RACINE = fileURLToPath(new URL('../../', import.meta.url))
const sha256 = (chemin: string) => createHash('sha256').update(readFileSync(join(RACINE, chemin))).digest('hex')

describe('les copies datées de la documentation des traitements (DOCV-Q2)', () => {
  it('la documentation du jour est la dernière copie, octet pour octet', () => {
    const derniere = COPIES_DATEES_DE_LA_DOCUMENTATION.at(-1)!
    expect(sha256('DOCUMENTATION_DES_TRAITEMENTS.md')).toBe(derniere.sha256)
    expect(readFileSync(join(RACINE, derniere.chemin), 'utf8')).toBe(readFileSync(join(RACINE, 'DOCUMENTATION_DES_TRAITEMENTS.md'), 'utf8'))
  })

  it('chaque copie garde son SHA-256, son nom dit son jour et son empreinte, et le dossier n’en porte aucune autre', () => {
    expect(COPIES_DATEES_DE_LA_DOCUMENTATION.length).toBeGreaterThanOrEqual(5)
    for (const c of COPIES_DATEES_DE_LA_DOCUMENTATION) {
      expect(c.chemin).toBe(`${DOSSIER_DES_COPIES_DE_LA_DOCUMENTATION}/${c.date}-${c.sha256.slice(0, 8)}.md`)
      expect(c.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(sha256(c.chemin), c.chemin).toBe(c.sha256)
    }
    const listees = COPIES_DATEES_DE_LA_DOCUMENTATION.map((c) => c.chemin.split('/').at(-1)).sort()
    expect(readdirSync(join(RACINE, DOSSIER_DES_COPIES_DE_LA_DOCUMENTATION)).sort()).toEqual(listees)
  })

  it('de la plus ancienne à la plus récente, une version par copie', () => {
    const dates = COPIES_DATEES_DE_LA_DOCUMENTATION.map((c) => c.date)
    expect(dates).toEqual([...dates].sort())
    expect(new Set(COPIES_DATEES_DE_LA_DOCUMENTATION.map((c) => c.sha256)).size).toBe(COPIES_DATEES_DE_LA_DOCUMENTATION.length)
  })

  it('la copie d’un SHA-256, et celle en vigueur à un jour', () => {
    const [premiere, deuxieme] = COPIES_DATEES_DE_LA_DOCUMENTATION
    expect(copieDateeDe(deuxieme.sha256, COPIES_DATEES_DE_LA_DOCUMENTATION)).toBe(deuxieme)
    expect(copieDateeDe('0'.repeat(64), COPIES_DATEES_DE_LA_DOCUMENTATION)).toBeNull()
    expect(copieEnVigueurAu('2025-12-31', COPIES_DATEES_DE_LA_DOCUMENTATION)).toBeNull()
    expect(copieEnVigueurAu(premiere.date, COPIES_DATEES_DE_LA_DOCUMENTATION)).toBe(premiere)
    expect(copieEnVigueurAu('2026-11-23', COPIES_DATEES_DE_LA_DOCUMENTATION)).toBe(premiere)
    expect(copieEnVigueurAu('2099-01-01', COPIES_DATEES_DE_LA_DOCUMENTATION)).toBe(COPIES_DATEES_DE_LA_DOCUMENTATION.at(-1))
  })
})
