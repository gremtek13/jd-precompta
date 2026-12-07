import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ECRITURES_DES_SORTIES_PREVUES } from './rolesDeLaSortie'
import {
  auGrapheDesEcrituresDesSorties, LIENS_GARDES, ORDRE_RESTAURATION, ORDRE_RESTAURATION_PREVU, RELATIONS, RELATIONS_DES_ECRITURES_DES_SORTIES,
  RELATIONS_PREVUES, violationsOrdre,
} from './sauvegarde'

// L'ÉCRITURE D'UNE SORTIE AU PLAN DE SAUVEGARDE (conception 63, § 8 ; SORTIE4). Ni table ni chemin : la colonne
// `ecritures_brouillon.sortie_id` de la migration préparée n° 30, et sa clé vers la sortie, en cascade. Le drapeau baissé, le graphe
// du jour n'en dit rien (la colonne n'est pas en base) ; le graphe prévu est déjà juste, confronté au texte de la migration.

// La migration vit dans `supabase/preparees/` tant qu'elle n'est pas appliquée, puis dans l'export sous la version de sa ligne
// d'historique (07/12/2026) : on la cherche aux deux endroits, et elle n'est qu'à un.
const LA_MIGRATION = ['../../supabase/schema/', '../../supabase/preparees/'].map((d) => new URL(d, import.meta.url).pathname)
  .flatMap((d) => readdirSync(d).filter((n) => /^\d{14}_ecritures_des_sorties\.sql$/.test(n)).map((n) => d + n))
const MIGRATION = readFileSync(LA_MIGRATION[0], 'utf8')
const SOURCE = { enfant: 'ecritures_brouillon', colonne: 'sortie_id' } as const
const estLaSource = (r: { enfant: string; colonne: string }) => r.enfant === SOURCE.enfant && r.colonne === SOURCE.colonne

describe('le filtre du graphe, côté écritures des sorties', () => {
  it('la relation n’est au graphe que le drapeau levé ; toute autre l’est toujours', () => {
    expect(RELATIONS_DES_ECRITURES_DES_SORTIES).toEqual([SOURCE])
    expect(auGrapheDesEcrituresDesSorties(SOURCE, false)).toBe(false)
    expect(auGrapheDesEcrituresDesSorties(SOURCE, true)).toBe(true)
    expect(auGrapheDesEcrituresDesSorties({ enfant: 'ecritures_brouillon', colonne: 'immobilisation_id' }, false)).toBe(true)
    expect(auGrapheDesEcrituresDesSorties({ enfant: 'sorties_d_immobilisations', colonne: 'sortie_id' }, false)).toBe(true)
  })

  it('le graphe du jour suit le drapeau', () => {
    expect(ECRITURES_DES_SORTIES_PREVUES).toBe(true)
    expect(LA_MIGRATION).toHaveLength(1)
    expect(RELATIONS.some(estLaSource)).toBe(ECRITURES_DES_SORTIES_PREVUES)
    expect(RELATIONS_PREVUES.filter(estLaSource)).toHaveLength(1)
  })
})

describe('le graphe prévu, écriture des sorties comprise', () => {
  it('la relation est la clé de la migration, à son action', () => {
    const [r] = RELATIONS_PREVUES.filter(estLaSource)
    expect(r).toEqual({ ...SOURCE, parent: 'sorties_d_immobilisations', aLaSuppression: 'cascade' })
    expect(MIGRATION).toMatch(/alter table public\.ecritures_brouillon add column sortie_id uuid\s+constraint \w+ references public\.sorties_d_immobilisations \(id\) on delete cascade;/i)
    expect(LIENS_GARDES.some(estLaSource)).toBe(false)
  })

  it('les sorties se restaurent avant le brouillon ; l’ordre respecte toutes les dépendances, sans table de plus', () => {
    const rang = (t: string) => ORDRE_RESTAURATION_PREVU.indexOf(t)
    expect(rang('sorties_d_immobilisations')).toBeGreaterThan(-1)
    expect(rang('sorties_d_immobilisations')).toBeLessThan(rang('ecritures_brouillon'))
    expect(violationsOrdre(ORDRE_RESTAURATION_PREVU, [...RELATIONS_PREVUES, ...LIENS_GARDES])).toEqual([])
    // Le graphe du jour, sous l'ordre du jour : rien n'y change, le drapeau baissé.
    expect(violationsOrdre(ORDRE_RESTAURATION, [...RELATIONS, ...LIENS_GARDES])).toEqual([])
  })

  it('un défaut planté se voit : le brouillon avant les sorties qu’il cite', () => {
    const sans = ORDRE_RESTAURATION_PREVU.filter((t) => t !== 'ecritures_brouillon')
    const plante = [...sans.slice(0, sans.indexOf('sorties_d_immobilisations')), 'ecritures_brouillon',
      ...sans.slice(sans.indexOf('sorties_d_immobilisations'))]
    expect(violationsOrdre(plante, RELATIONS_PREVUES.filter(estLaSource)).length).toBeGreaterThan(0)
  })
})
