import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  auGrapheDuSoldeDOuverture, LIENS_GARDES, ORDRE_RESTAURATION, ORDRE_RESTAURATION_PREVU, RELATIONS, RELATIONS_DU_SOLDE_D_OUVERTURE,
  RELATIONS_PREVUES, violationsOrdre,
} from './sauvegarde'
import { SOLDE_D_OUVERTURE_PREVU } from './soldeDOuvertureDUnCompteAjoute'

// LE SOLDE D'OUVERTURE D'UN COMPTE AJOUTÉ AU PLAN DE SAUVEGARDE (BANQUE-NEUF-Q1 (A), conception 72). Ni table ni chemin : la colonne
// `ecritures_brouillon.compte_bancaire_ajoute_id` de la préparée n° 69, et sa clé vers le compte bancaire, sans action. Le drapeau
// baissé, le graphe du jour n'en dit rien (la colonne n'est pas en base) ; le graphe prévu est déjà juste, confronté au texte de la
// migration, qu'on cherche dans l'export et dans les préparées : elle n'est qu'à un endroit.
const LA_MIGRATION = ['../../supabase/schema/', '../../supabase/preparees/'].map((d) => new URL(d, import.meta.url).pathname)
  .flatMap((d) => readdirSync(d).filter((n) => /^\d{14}_solde_d_ouverture_d_un_compte_ajoute\.sql$/.test(n)).map((n) => d + n))
const MIGRATION = readFileSync(LA_MIGRATION[0], 'utf8')
const SOURCE = { enfant: 'ecritures_brouillon', colonne: 'compte_bancaire_ajoute_id' } as const
const estLaSource = (r: { enfant: string; colonne: string }) => r.enfant === SOURCE.enfant && r.colonne === SOURCE.colonne

describe('le filtre du graphe, côté solde d’ouverture d’un compte ajouté', () => {
  it('la relation n’est au graphe que le drapeau levé ; toute autre l’est toujours', () => {
    expect(RELATIONS_DU_SOLDE_D_OUVERTURE).toEqual([SOURCE])
    expect(auGrapheDuSoldeDOuverture(SOURCE, false)).toBe(false)
    expect(auGrapheDuSoldeDOuverture(SOURCE, true)).toBe(true)
    expect(auGrapheDuSoldeDOuverture({ enfant: 'ecritures_brouillon', colonne: 'ouverture_compte_bancaire_id' }, false)).toBe(true)
    expect(auGrapheDuSoldeDOuverture({ enfant: 'controles_releves_bancaires', colonne: 'compte_bancaire_ajoute_id' }, false)).toBe(true)
  })

  it('le graphe du jour suit le drapeau', () => {
    // Levé le 29/12/2026 sur la réponse du cabinet, la n° 69 collée (349) et rangée dans l'export.
    expect(SOLDE_D_OUVERTURE_PREVU).toBe(true)
    expect(LA_MIGRATION).toHaveLength(1)
    expect(RELATIONS.some(estLaSource)).toBe(SOLDE_D_OUVERTURE_PREVU)
    expect(RELATIONS_PREVUES.filter(estLaSource)).toHaveLength(1)
  })
})

describe('le graphe prévu, solde d’ouverture compris', () => {
  it('la relation est la clé de la migration, à son action', () => {
    const [r] = RELATIONS_PREVUES.filter(estLaSource)
    expect(r).toEqual({ ...SOURCE, parent: 'comptes_bancaires', aLaSuppression: 'bloque' })
    expect(MIGRATION).toMatch(/alter table public\.ecritures_brouillon add column compte_bancaire_ajoute_id uuid\s+constraint \w+ references public\.comptes_bancaires \(id\);/i)
    expect(LIENS_GARDES.some(estLaSource)).toBe(false)
  })

  it('les comptes bancaires se restaurent avant le brouillon, lui avant les exercices validés ; l’ordre respecte toutes les dépendances', () => {
    const rang = (t: string) => ORDRE_RESTAURATION_PREVU.indexOf(t)
    expect(rang('comptes_bancaires')).toBeGreaterThan(-1)
    expect(rang('comptes_bancaires')).toBeLessThan(rang('ecritures_brouillon'))
    // La garde de la ligne n'admet le super-administrateur qu'avant tout exercice validé du dossier.
    expect(rang('ecritures_brouillon')).toBeLessThan(rang('exercices_valides'))
    expect(violationsOrdre(ORDRE_RESTAURATION_PREVU, [...RELATIONS_PREVUES, ...LIENS_GARDES])).toEqual([])
    expect(violationsOrdre(ORDRE_RESTAURATION, [...RELATIONS, ...LIENS_GARDES])).toEqual([])
  })

  it('un défaut planté se voit : le brouillon avant les comptes qu’il cite', () => {
    const sans = ORDRE_RESTAURATION_PREVU.filter((t) => t !== 'ecritures_brouillon')
    const plante = [...sans.slice(0, sans.indexOf('comptes_bancaires')), 'ecritures_brouillon', ...sans.slice(sans.indexOf('comptes_bancaires'))]
    expect(violationsOrdre(plante, RELATIONS_PREVUES.filter(estLaSource)).length).toBeGreaterThan(0)
  })
})
