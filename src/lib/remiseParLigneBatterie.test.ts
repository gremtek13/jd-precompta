import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { GRAINE_DES_REMISES, NOMBRE_DE_LIGNES_REMISEES, ligneRemiseeEcrite, lignesRemiseesTirees } from '../test/batterieDesRemises'
import { calculerLigne } from './montantsFacture'
import { centimesDeLaLigneRemisee } from './remiseParLigne'

// LE HT ET LA TVA D'UNE LIGNE REMISÉE, L'APPLICATION ET LA BASE SUR LES MÊMES DIX MILLE LIGNES (RL1, 08/12/2026 ; migration
// PRÉPARÉE n° 42, `remises_des_lignes`). La batterie de src/test/batterieDesRemises.ts — dix mille lignes de factures et
// d'avoirs tirées d'une graine fixe, sans remise et remisées — a été jugée le 08/12/2026 par `centimes_ligne_remisee` ELLE-MÊME,
// sur une copie de réplique égale à la production (PostgreSQL 17, 307 migrations) munie de la préparée, par
// supabase/essais/batterieDesRemises.mjs : aucun écart sur dix mille, l'empreinte figée ici ; et les 2 483 lignes sans remise
// y ont rendu la réponse de `centimes_ligne_facture`, le calcul d'hier. Si `centimesDeLaLigneRemisee` change ce qu'il rend, ce
// test tombe ; si la base change son calcul, la batterie se rejoue par le script, et les empreintes se remplacent ensemble.
// Données FICTIVES.

const EMPREINTE_DES_LIGNES = '49bb04f43bd87df93767105203d22237'
const EMPREINTE_DE_LA_BASE = '778e1bc7bb30b7f60cccfa42832691fd'

const md5 = (texte: string) => createHash('md5').update(texte, 'utf8').digest('hex')
const LIGNES = lignesRemiseesTirees(GRAINE_DES_REMISES, NOMBRE_DE_LIGNES_REMISEES)
const RENDUS = LIGNES.map((l) => centimesDeLaLigneRemisee(l.quantite, l.prix, l.taux, l.avoir, l.remise))
const brut = (i: number) => centimesDeLaLigneRemisee(LIGNES[i].quantite, LIGNES[i].prix, LIGNES[i].taux, LIGNES[i].avoir, null).ht

// La TVA d'un net, re-dérivée en entiers sans le module : net × taux × 0,01, le demi éloigné de zéro.
function tvaExacte(net: number, taux: number): number {
  const [entiere, fraction = ''] = String(taux).split('.')
  const produit = BigInt(net) * BigInt(entiere + fraction)
  const diviseur = 10n ** BigInt(fraction.length + 2)
  const quotient = produit / diviseur
  const reste = produit % diviseur
  const arrondi = 2n * (reste < 0n ? -reste : reste) >= diviseur ? quotient + (produit < 0n ? -1n : 1n) : quotient
  return Number(arrondi)
}

describe('la batterie des lignes remisées, jugée par la base', () => {
  it('tire dix mille lignes distinctes, celles que la base a jugées : l’empreinte de leur écriture décimale', () => {
    expect(LIGNES).toHaveLength(10000)
    const ecrites = LIGNES.map(ligneRemiseeEcrite)
    expect(new Set(ecrites).size).toBe(10000)
    expect(md5(ecrites.join('\n'))).toBe(EMPREINTE_DES_LIGNES)
  })

  it('couvre les formes : des avoirs, des lignes sans remise, d’un centime, offertes, au demi-centime de TVA, au-delà du brut', () => {
    const remisees = LIGNES.map((l, i) => ({ l, i })).filter(({ l }) => l.remise !== null)
    expect(LIGNES.filter((l) => l.avoir).length).toBeGreaterThan(2000)
    expect(LIGNES.filter((l) => l.remise === null).length).toBeGreaterThan(2000)
    expect(LIGNES.filter((l) => l.prix < 0).length).toBeGreaterThan(800)
    expect(remisees.filter(({ l }) => l.remise === 1).length).toBeGreaterThan(1000)
    expect(remisees.filter(({ l, i }) => brut(i) > 0 && l.remise === brut(i)).length).toBeGreaterThan(1000)
    expect(remisees.filter(({ l, i }) => brut(i) > 0 && (l.remise as number) <= brut(i)).length).toBeGreaterThan(5000)
    expect(remisees.filter(({ l, i }) => (l.remise as number) > brut(i)).length).toBeGreaterThan(1500)
    // Une TVA du net au demi-centime exact : là où l'arrondi décide.
    const demis = remisees.filter(({ l, i }) => {
      const net = brut(i) - (l.remise as number)
      const [entiere, fraction = ''] = String(l.taux).split('.')
      const reste = (BigInt(net) * BigInt(entiere + fraction)) % 10n ** BigInt(fraction.length + 2)
      return 2n * (reste < 0n ? -reste : reste) === 10n ** BigInt(fraction.length + 2)
    })
    expect(demis.length).toBeGreaterThan(800)
  })

  it('le module rend, ligne par ligne, ce que la base munie de la préparée a rendu', () => {
    expect(md5(RENDUS.map((c) => `${c.ht}/${c.tva}`).join(','))).toBe(EMPREINTE_DE_LA_BASE)
  })
})

describe('le calcul, re-dérivé sur toute la batterie', () => {
  it('sans remise : le calcul d’hier, `calculerLigne`, dans le sens du document', () => {
    for (const [i, l] of LIGNES.entries()) {
      if (l.remise !== null) continue
      const c = calculerLigne(l.quantite, l.prix, l.taux)
      const sens = l.avoir ? -1 : 1
      expect(RENDUS[i], ligneRemiseeEcrite(l)).toEqual({ ht: sens * Math.round(c.montant_ht * 100) || 0, tva: sens * Math.round(c.montant_tva * 100) || 0 })
    }
  })

  it('remisée : le HT est le brut moins la remise, la TVA celle du net, au centime, chaque montant un entier', () => {
    for (const [i, l] of LIGNES.entries()) {
      if (l.remise === null) continue
      const net = brut(i) - l.remise
      expect(RENDUS[i].ht, ligneRemiseeEcrite(l)).toBe(net)
      expect(RENDUS[i].tva, ligneRemiseeEcrite(l)).toBe(tvaExacte(net, l.taux) || 0)
      expect(Number.isSafeInteger(RENDUS[i].ht) && Number.isSafeInteger(RENDUS[i].tva)).toBe(true)
    }
  })
})
