import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  COLONNE_DE_VERSION, LIGNE_ECRITE_ET_SA_VERSION, TABLES_A_VERSION_TENUE, VERSION_TENUE_PAR_LA_BASE_PREVUE, colonnesRetenues, versionRendue,
} from './versionTenueParLaBase'
import { fichiersDuSchema, fichiersPrepares } from '../test/schema'

// VERS-Q1 (A) : la base tient `updated_at` sur cinq tables. Ces tests confrontent le module au texte de la migration, en
// production depuis le 30/11/2026 (271), jouent ses deux états, et gardent le câblage des écrans qui retiennent une version sur
// ces tables.

const EXPORTEE = 'supabase/schema/20261130082310_version_tenue_par_la_base.sql'
const textePrepare = () => fichiersDuSchema().find((f) => f.chemin === EXPORTEE)?.texte ?? ''

describe('la version tenue par la base (VERS-Q1)', () => {
  it('le drapeau est levé : la migration est dans l’export, et plus parmi les préparées', () => {
    expect(VERSION_TENUE_PAR_LA_BASE_PREVUE).toBe(true)
    expect(textePrepare()).not.toBe('')
    expect(fichiersPrepares().some((f) => f.chemin.includes('version_tenue_par_la_base'))).toBe(false)
  })

  it('la migration pose son déclencheur sur les cinq tables du module, et la colonne là où elle manque', () => {
    const texte = textePrepare()
    const tables = [...texte.matchAll(/create trigger _version_tenue_par_la_base before update on public\.(\w+)/gi)].map((m) => m[1])
    expect([...tables].sort()).toEqual([...TABLES_A_VERSION_TENUE].sort())
    const ajoutees = [...texte.matchAll(/alter table public\.(\w+) add column updated_at timestamptz not null default now\(\)/gi)].map((m) => m[1])
    expect(ajoutees.sort()).toEqual(['dossiers', 'emprunts'])
    expect(texte).toContain('new.updated_at := greatest(pg_catalog.clock_timestamp()')
  })

  it('la colonne retenue : rien de plus le drapeau baissé, updated_at de plus le drapeau levé, sur les cinq tables seules', () => {
    expect(colonnesRetenues('pieces', ['tiers'], false)).toEqual(['tiers'])
    expect(colonnesRetenues('pieces', ['tiers'], true)).toEqual(['tiers', COLONNE_DE_VERSION])
    for (const table of TABLES_A_VERSION_TENUE) expect(colonnesRetenues(table, [], true)).toEqual([COLONNE_DE_VERSION])
    expect(colonnesRetenues('lignes_bancaires', ['statut'], true)).toEqual(['statut'])
    expect(colonnesRetenues('pieces', ['updated_at'], true)).toEqual(['updated_at'])
    const lues = ['nom']
    colonnesRetenues('emprunts', lues, true)
    expect(lues).toEqual(['nom'])
  })

  it('le chemin par défaut suit le drapeau', () => {
    expect(colonnesRetenues('pieces', ['tiers'])).toEqual(colonnesRetenues('pieces', ['tiers'], VERSION_TENUE_PAR_LA_BASE_PREVUE))
  })

  it('les écrans qui retiennent une version sur ces tables passent par colonnesRetenues', () => {
    const attendus: [string, number][] = [
      ['src/pages/dossier/FichePiece.tsx', 2],
      ['src/pages/dossier/FinancementTab.tsx', 1],
      ['src/pages/dossier/BanqueTab.tsx', 1],
      // VERS-Q3, branché avec la migration en production (30/11/2026) : le formulaire des informations du dossier.
      ['src/lib/informationsDossier.ts', 1],
      // VERS-Q2 (30/11/2026) : les gestes d'un champ sur `dossiers` et `vehicules`, qui gardent la version que l'écriture rend.
      ['src/pages/DossierDetail.tsx', 1],
      ['src/pages/dossier/TvaTab.tsx', 1],
      ['src/pages/dossier/StatutTvaCard.tsx', 1],
      ['src/pages/dossier/EcrituresTab.tsx', 1],
      ['src/pages/dossier/InformationsTab.tsx', 1],
      ['src/pages/dossier/VehiculesCard.tsx', 1],
    ]
    for (const [fichier, nombre] of attendus) {
      const source = readFileSync(fichier, 'utf8')
      expect((source.match(/colonnesRetenues\('(pieces|emprunts|informations_dossier|dossiers|vehicules)'/g) ?? []).length, fichier).toBe(nombre)
    }
  })

  it('la version rendue par l’écriture : la ligne écrite la demande, une chaîne non vide seule se garde (VERS-Q2)', () => {
    expect(LIGNE_ECRITE_ET_SA_VERSION).toBe('id, updated_at')
    expect(versionRendue({ id: 'd', updated_at: '2026-11-30T10:00:00Z' })).toBe('2026-11-30T10:00:00Z')
    expect(versionRendue({ id: 'd' })).toBeNull()
    expect(versionRendue({ id: 'd', updated_at: '' })).toBeNull()
    expect(versionRendue({ id: 'd', updated_at: 12 })).toBeNull()
    expect(versionRendue(null)).toBeNull()
    expect(versionRendue('2026-11-30')).toBeNull()
  })
})
