import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PRIX_TOKEN_ENTREE_USD, PRIX_TOKEN_SORTIE_USD, estimerCoutUsd, formatUsd } from './coutsApi'

describe('estimerCoutUsd', () => {
  it('applique un tarif distinct à l’entrée et à la sortie', () => {
    // Un million de chaque : 3,30 $ + 16,50 $.
    expect(estimerCoutUsd(1_000_000, 1_000_000)).toBeCloseTo(19.8, 10)
    expect(estimerCoutUsd(1_000_000, 0)).toBeCloseTo(3.3, 10)
    expect(estimerCoutUsd(0, 1_000_000)).toBeCloseTo(16.5, 10)
  })

  it('rend zéro sans consommation', () => {
    expect(estimerCoutUsd(0, 0)).toBe(0)
  })

  it('fige les tarifs, recopiés dans l’Edge Function', () => {
    // `supabase/functions/agent-comptable/index.ts` redéclare ces deux constantes : la fonction est
    // auto-portée (déployée par copier-coller) et ne peut pas importer src/lib. La duplication est
    // assumée, mais elle peut diverger en silence — et c'est cette fonction qui applique le plafond
    // mensuel du cabinet. Si ces valeurs changent ici, il faut les changer là-bas aussi.
    //
    // Tarifs Claude Sonnet 4.6 du profil européen, le modèle réellement invoqué (MODEL = "eu.anthropic.claude-sonnet-4-6") :
    // 3,30 $ et 16,50 $ par million (ASSIST-TARIF-Q1 (A)), jamais le tarif mondial (3 $ et 15 $).
    expect(PRIX_TOKEN_ENTREE_USD * 1_000_000).toBeCloseTo(3.3, 10)
    expect(PRIX_TOKEN_SORTIE_USD * 1_000_000).toBeCloseTo(16.5, 10)
  })

  it('la copie de l’Edge Function porte les mêmes tarifs, et le modèle le profil européen', () => {
    const source = readFileSync(resolve(__dirname, '../../supabase/functions/agent-comptable/index.ts'), 'utf8')
    const lire = (nom: string) => {
      const m = new RegExp(`^const ${nom} = ([0-9.]+) / 1_000_000$`, 'm').exec(source)
      expect(m, nom).not.toBeNull()
      return Number(m![1]) / 1_000_000
    }
    expect(lire('PRIX_TOKEN_ENTREE_USD')).toBe(PRIX_TOKEN_ENTREE_USD)
    expect(lire('PRIX_TOKEN_SORTIE_USD')).toBe(PRIX_TOKEN_SORTIE_USD)
    expect(source).toMatch(/^const MODEL = "eu\.anthropic\.claude-sonnet-4-6"$/m)
    // Aucun cache d'invite : s'il venait, ses lectures et écritures se factureraient à d'autres tarifs, que rien ne compte.
    expect(source).not.toMatch(/cache_control|cache_read_input_tokens|cache_creation_input_tokens/)
  })
})

describe('formatUsd', () => {
  it('formate en dollars, pas en euros', () => {
    expect(formatUsd(1234.5678)).toContain('$')
    expect(formatUsd(1234.5678)).not.toContain('€')
  })

  it('descend à quatre décimales sous un dollar, deux au-dessus', () => {
    // Une poignée de questions coûte quelques millièmes de dollar : arrondir à deux décimales
    // afficherait « 0,00 $ » et laisserait croire que rien n'a été consommé.
    expect(formatUsd(0.0012)).toContain('0,0012')
    // Le séparateur de milliers rendu par Intl est une espace fine insécable (U+202F), pas une
    // espace ordinaire : on vérifie la partie décimale, pas le groupement.
    expect(formatUsd(1234.5678)).toContain('234,57')
    expect(formatUsd(1234.5678)).not.toContain('234,5678')
  })

  it('formate zéro sans lever', () => {
    expect(formatUsd(0)).toContain('0,00')
  })
})
