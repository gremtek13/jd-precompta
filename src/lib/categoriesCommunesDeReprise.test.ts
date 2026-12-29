// GARDE DE supabase/schema/reprise/categories_communes.sql (REPBASE-Q1) : les onze catégories communes de la production (la onzième,
// « Indemnités journalières », collée par le cabinet le 29/12/2026, IJ-GAINS-Q2 (A)), qu'une
// base rebâtie par `rejouer.py` reçoit en dernier. Le fichier redit sa liste quatre fois (la garde de tête, la mise à jour,
// l'insertion, la vérification de fin) : une seule source n'est pas possible en SQL nu sans bloc, et un oubli dans l'une
// laisserait une catégorie sous l'identifiant de la graine. Ce test exige que les quatre disent la même chose, que chaque
// compte soit en classe 6 ou 7 (la garde `garder_categorie_du_dossier`, point f, le refuserait sinon), et que les catégories
// communes que suppose la répétition (src/test/repetitionTiree.ts) y soient, à l'identique.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CATEGORIES } from '../test/repetitionTiree'

const abs = (p: string) => resolve(__dirname, '../..', p)
const TEXTE = readFileSync(abs('supabase/schema/reprise/categories_communes.sql'), 'utf8')
const CODE = TEXTE.split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n')

const chaine = `'((?:[^']|'')*)'`
const LIGNE_ENTIERE = new RegExp(`\\('([0-9a-f-]{36})'::uuid, ${chaine}, ${chaine}, (\\d+), '(\\d+)', ${chaine}\\)`, 'g')
const PAIRE = new RegExp(`\\('([0-9a-f-]{36})'::uuid, ${chaine}\\)`, 'g')
const sansDoubles = (s: string) => s.replaceAll("''", "'")

interface Ligne { id: string; code: string; libelle: string; ordre: number; compte_comptable: string; poste_2035: string }
function lignesEntieres(morceau: string): Ligne[] {
  return [...morceau.matchAll(LIGNE_ENTIERE)].map((m) => ({
    id: m[1], code: sansDoubles(m[2]), libelle: sansDoubles(m[3]), ordre: Number(m[4]), compte_comptable: m[5], poste_2035: sansDoubles(m[6]),
  }))
}
const paires = (morceau: string) => [...morceau.matchAll(PAIRE)].map((m) => `${m[1]} ${sansDoubles(m[2])}`)

const iMaj = CODE.indexOf('update public.categories')
const iIns = CODE.indexOf('insert into public.categories')
const iFin = CODE.indexOf('do $$', iIns)
const GARDE = CODE.slice(0, iMaj)
const MISE_A_JOUR = lignesEntieres(CODE.slice(iMaj, iIns))
const INSERTION = lignesEntieres(CODE.slice(iIns, iFin))
const FIN = CODE.slice(iFin)

describe('les catégories communes de la production, dans une base rebâtie', () => {
  it('le fichier a ses quatre parties, dans cet ordre', () => {
    expect(iMaj).toBeGreaterThan(0)
    expect(iIns).toBeGreaterThan(iMaj)
    expect(iFin).toBeGreaterThan(iIns)
  })

  it('onze lignes, codes et identifiants uniques, la mise à jour et l’insertion identiques', () => {
    expect(MISE_A_JOUR).toHaveLength(11)
    expect(INSERTION).toEqual(MISE_A_JOUR)
    expect(new Set(MISE_A_JOUR.map((l) => l.code)).size).toBe(11)
    expect(new Set(MISE_A_JOUR.map((l) => l.id)).size).toBe(11)
    expect(new Set(MISE_A_JOUR.map((l) => l.ordre)).size).toBe(11)
  })

  it('chaque compte est un compte de charge ou de produit (classe 6 ou 7), à six chiffres, et chaque ligne a son poste', () => {
    for (const l of MISE_A_JOUR) {
      expect(l.compte_comptable, l.code).toMatch(/^[67][0-9]{5}$/)
      expect(l.poste_2035.length, l.code).toBeGreaterThan(0)
    }
  })

  it('la garde de tête et la vérification de fin nomment les mêmes onze catégories', () => {
    const attendues = MISE_A_JOUR.map((l) => `${l.id} ${l.code}`).sort()
    expect(paires(GARDE).sort()).toEqual(attendues)
    expect(paires(FIN).sort()).toEqual(attendues)
    expect(FIN).toMatch(/if n <> 11 then/)
  })

  it('les catégories communes que suppose la répétition y sont, à l’identique', () => {
    expect(CATEGORIES.length).toBeGreaterThan(0)
    for (const k of CATEGORIES) {
      expect(MISE_A_JOUR.find((l) => l.id === k.id), k.code).toEqual({
        id: k.id, code: k.code, libelle: k.libelle, ordre: k.ordre, compte_comptable: k.compte_comptable, poste_2035: k.poste_2035,
      })
    }
  })

  it('ne supprime rien et ne désarme aucune garde', () => {
    expect(CODE).not.toMatch(/\b(delete|drop|truncate)\b/i)
    expect(CODE).not.toMatch(/disable\s+trigger|session_replication_role|row\s+level\s+security/i)
    // Une catégorie qui porte déjà son identifiant de production n'est jamais réécrite (la production, ou un second passage).
    expect(CODE.slice(iMaj, iIns)).toMatch(/where c\.dossier_id is null and c\.code = v\.code and c\.id <> v\.id;/)
  })

  it('rejouer.py le pose en dernier, après les écarts hors export, et l’outil de la répétition l’applique', () => {
    const rejouer = readFileSync(abs('supabase/schema/reprise/rejouer.py'), 'utf8')
    const iEcarts = rejouer.indexOf("(ICI / 'ecarts_hors_export.sql').read_text")
    const iCategories = rejouer.indexOf("(ICI / 'categories_communes.sql').read_text")
    expect(iEcarts).toBeGreaterThan(0)
    expect(iCategories).toBeGreaterThan(iEcarts)
    expect(rejouer.indexOf('return provisoires')).toBeGreaterThan(iCategories)
    for (const outil of ['outils/repetition/enBase.mts', 'outils/repetition/assujettiEnBase.mts', 'outils/repetition/deuxComptesEnBase.mts']) {
      const t = readFileSync(abs(outil), 'utf8')
      expect(t, outil).toContain("supabase/schema/reprise/categories_communes.sql")
      expect(t, outil).not.toMatch(/update categories set compte_comptable/)
    }
  })
})
