import { describe, expect, it } from 'vitest'
import { entierTire, tirage } from '../test/encaissementsBatterie'
import { decoderLeFichier, decouperLeFichier, tableauDuFichier } from './contactsImportFichier'
import { rangerLesEtatsDesPaiements, type EtatDesPaiementsLu, type LigneDeLEtat } from './etatDesPaiementsAssuranceMaladie'
import {
  genresDesColonnes, importAEnvoyer, lireLesPaiements, refusDeLImport, type ReglageDesColonnes,
} from './paiementsAssuranceMaladie'

// LA LECTURE D'UN EXPORT DES PAIEMENTS DE L'ASSURANCE MALADIE, JOUÉE PAR CAS ET PAR TIRAGE (relecture adverse du 12/12/2026).
// Données FICTIVES : des journées, des montants et des statuts, aucune valeur de patient.

const REGLAGE: ReglageDesColonnes = {
  parts: [
    { part: 'obligatoire', journee: 0, montant: 1, statut: 2, regime: null, caisse: null },
    { part: 'complementaire', journee: 0, montant: 3, statut: 4, regime: null, caisse: null },
  ],
}
const SANS_STATUT: ReglageDesColonnes = { parts: [{ part: 'obligatoire', journee: 0, montant: 1, statut: null, regime: null, caisse: null }] }

function lire(texte: string | Uint8Array, reglage: ReglageDesColonnes) {
  const decode = decoderLeFichier(typeof texte === 'string' ? new TextEncoder().encode(texte) : texte, 'cabinet')
  if ('refus' in decode) throw new Error(decode.refus)
  const decoupe = decouperLeFichier(decode.texte, ';', 'cabinet')
  if ('refus' in decoupe) throw new Error(decoupe.refus)
  return lireLesPaiements(tableauDuFichier(decoupe.enregistrements, true).lignes, reglage)
}

describe('un montant au séparateur ambigu s’écarte, jamais lu mille fois plus grand', () => {
  // « 12,345 » : la virgule décimale d'un fichier français (12,345 €, trois décimales qu'aucun paiement ne porte) ou le
  // séparateur des milliers d'un fichier anglais (12 345 €). `parseMontantBancaire` le lisait 12 345 € : un paiement mille fois
  // plus grand, agrégé sans un mot. Ce qui n'est pas sûr s'écarte et se compte (l'en-tête du module).
  it('un seul séparateur suivi de trois chiffres : écarté, sous sa ligne, raison « montant »', () => {
    for (const ambigu of ['12,345', '1.234', '-1,234', '1,234 €']) {
      const l = lire(`J;M\n02/11/2026;${ambigu}\n02/11/2026;10,00\n`, SANS_STATUT)
      expect(l.paiements.map((p) => p.montant_centimes), ambigu).toEqual([1000])
      expect(l.ecartees, ambigu).toEqual([{ ligne: 2, part: 'obligatoire', raison: 'montant' }])
    }
    expect(genresDesColonnes([{ cellules: ['12,345'] }], 1)[0].montant).toBe(false)
  })

  it('les formes sûres se lisent comme hier : décimales, milliers séparés par une espace ou suivis de décimales', () => {
    const cas: [string, number][] = [
      ['1 234,56', 123456], ['1.234,56', 123456], ['1,234.56', 123456], ['1234', 123400], ['12,5', 1250], ['12.50', 1250],
      ['1.234.567', 123456700], ['1 234', 123400], ['-5,00', -500], ['(5,00)', -500], ['+7,00 €', 700],
    ]
    for (const [texte, centimes] of cas) {
      const l = lire(`J;M\n02/11/2026;${texte}\n`, SANS_STATUT)
      expect(l.ecartees, texte).toEqual([])
      expect(l.paiements.map((p) => p.montant_centimes), texte).toEqual([centimes])
    }
  })
})

// ── La propriété : les agrégats redisent le fichier, au centime ───────────────────────────────────────────────────────────
// Deux cents fichiers tirés d'une graine fixe : des journées sous quatre écritures (et des dates qui n'existent pas), des
// montants signés de toutes les formes sûres (milliers par une espace, un point ou une virgule, signe devant, derrière ou
// entre parenthèses, « € »), des cellules vides, illisibles, des statuts inconnus, des lignes vides et l'en-tête répété. La
// règle attendue est récrite ici, à part du module : la somme des agrégats est celle des parts payées, au centime ; les
// régularisations, celle des parts négatives ; les factures, le compte des parts positives ; les rejets et chaque part
// écartée, comptés.

type Statut = 'Payée' | 'Rejetée' | 'En attente' | '' | 'Inconnu'
interface PartTiree { statut: Statut; montant: number | 'vide' | 'illisible' }
interface LigneTiree { journee: string | null; ecrite: string; parts: [PartTiree, PartTiree] }

const JOURS_DU_MOIS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

function montantEcrit(c: number, t: () => number): string {
  const abs = Math.abs(c)
  const euros = String(Math.floor(abs / 100))
  const cents = String(abs % 100).padStart(2, '0')
  const groupe = (sep: string) => euros.replace(/\B(?=(\d{3})+(?!\d))/g, sep)
  const forme = entierTire(t, 5)
  const nu = forme === 0 ? `${groupe(' ')},${cents}` : forme === 1 ? `${groupe('.')},${cents}` : forme === 2 ? `${groupe(',')}.${cents}`
    : forme === 3 ? `${euros},${cents}` : `${euros}.${cents}`
  const euro = entierTire(t, 4) === 0 ? ' €' : ''
  if (c >= 0) return entierTire(t, 6) === 0 ? `+${nu}${euro}` : `${nu}${euro}`
  const signe = entierTire(t, 3)
  return signe === 0 ? `-${nu}${euro}` : signe === 1 ? `${nu}-` : `(${nu})`
}

function journeeTiree(t: () => number): { iso: string | null; ecrite: string } {
  if (entierTire(t, 20) === 0) return { iso: null, ecrite: ['29/02/2025', '31/04/2026', 'demain', ''][entierTire(t, 4)] }
  const annee = 2024 + entierTire(t, 3)
  const mois = 1 + entierTire(t, 12)
  const bissextile = annee % 4 === 0
  const jour = 1 + entierTire(t, mois === 2 && bissextile ? 29 : JOURS_DU_MOIS[mois - 1])
  const [a, m, j] = [String(annee), String(mois).padStart(2, '0'), String(jour).padStart(2, '0')]
  const iso = `${a}-${m}-${j}`
  if (iso > '2026-12-12') return { iso: null, ecrite: '' }
  const forme = entierTire(t, 4)
  return { iso, ecrite: forme === 0 ? `${j}/${m}/${a}` : forme === 1 ? iso : forme === 2 ? `${j}.${m}.${a}` : `${j}/${m}/${a.slice(2)}` }
}

function partTiree(t: () => number): PartTiree {
  const statut = (['Payée', 'Payée', 'Payée', 'Rejetée', 'En attente', '', 'Inconnu'] as const)[entierTire(t, 7)]
  const r = entierTire(t, 12)
  const montant = r === 0 ? 'vide' : r === 1 ? 'illisible' : r === 2 ? 0 : entierTire(t, 5) === 0
    ? -(1 + entierTire(t, 100_000)) : 1 + entierTire(t, entierTire(t, 4) === 0 ? 2_000_000_00 : 50_000)
  return { statut, montant }
}

interface Attendu {
  parCle: Map<string, { montant: number; regularisations: number; factures: number }>
  rejets: number; montantRejete: number; ecartees: number; sansMontant: number; enAttente: number
}

function attendu(lignes: readonly LigneTiree[]): Attendu {
  const a: Attendu = { parCle: new Map(), rejets: 0, montantRejete: 0, ecartees: 0, sansMontant: 0, enAttente: 0 }
  for (const l of lignes) {
    l.parts.forEach((p, i) => {
      if (p.statut === '' && p.montant === 'vide') { a.sansMontant++; return }
      if (p.statut === '' || p.statut === 'Inconnu') { a.ecartees++; return }
      if (p.statut === 'En attente') { a.enAttente++; return }
      if (p.montant === 'illisible') { a.ecartees++; return }
      const c = p.montant === 'vide' ? 0 : p.montant
      if (p.statut === 'Rejetée') {
        if (c < 0) { a.ecartees++; return }
        a.rejets++
        a.montantRejete += c
        return
      }
      if (c === 0) { a.sansMontant++; return }
      if (l.journee === null) { a.ecartees++; return }
      const cle = `${l.journee}|${i === 0 ? 'obligatoire' : 'complementaire'}`
      const s = a.parCle.get(cle) ?? { montant: 0, regularisations: 0, factures: 0 }
      s.montant += c
      if (c > 0) s.factures++
      else s.regularisations += c
      a.parCle.set(cle, s)
    })
  }
  return a
}

describe('la propriété : deux cents exports tirés d’une graine fixe, leurs agrégats redits au centime', () => {
  it('chaque agrégat, la somme, les régularisations, les factures, les rejets et les écarts sont ceux du fichier', () => {
    const t = tirage(20261212)
    let paiementsVus = 0
    for (let n = 0; n < 200; n++) {
      const lignes: LigneTiree[] = []
      const texte: string[] = ['Journée;Montant AMO;Statut AMO;Montant AMC;Statut AMC']
      const nombre = entierTire(t, 40)
      for (let k = 0; k < nombre; k++) {
        const r = entierTire(t, 25)
        if (r === 0) { texte.push(''); continue }
        if (r === 1) {
          // L'en-tête répété (un export page par page) : ses statuts sont inconnus, ses deux parts s'écartent.
          texte.push(texte[0])
          lignes.push({ journee: null, ecrite: '', parts: [{ statut: 'Inconnu', montant: 'illisible' }, { statut: 'Inconnu', montant: 'illisible' }] })
          continue
        }
        const { iso, ecrite } = journeeTiree(t)
        const parts: [PartTiree, PartTiree] = [partTiree(t), partTiree(t)]
        const cellule = (p: PartTiree) => (p.montant === 'vide' ? '' : p.montant === 'illisible' ? 'douze' : montantEcrit(p.montant, t))
        const enGuillemets = (s: string) => (entierTire(t, 5) === 0 ? `"${s}"` : s)
        texte.push([ecrite, enGuillemets(cellule(parts[0])), parts[0].statut, enGuillemets(cellule(parts[1])), parts[1].statut].join(';'))
        lignes.push({ journee: iso, ecrite, parts })
      }
      const fin = entierTire(t, 2) === 0 ? '\r\n' : '\n'
      const octets = new TextEncoder().encode(texte.join(fin) + (entierTire(t, 2) === 0 ? fin : ''))
      const avecMarque = entierTire(t, 3) === 0 ? new Uint8Array([0xef, 0xbb, 0xbf, ...octets]) : octets
      const lu = lire(avecMarque, REGLAGE)
      const a = attendu(lignes)

      const obtenu = new Map(lu.paiements.map((p) => [`${p.date_journee_comptable}|${p.part}`,
        { montant: p.montant_centimes, regularisations: p.regularisations_centimes, factures: p.nombre_de_factures }]))
      expect(obtenu, `fichier ${n}`).toEqual(a.parCle)
      const somme = (m: Attendu['parCle'], k: 'montant' | 'regularisations' | 'factures') => [...m.values()].reduce((s, v) => s + v[k], 0)
      expect(somme(obtenu, 'montant'), `fichier ${n}`).toBe(somme(a.parCle, 'montant'))
      expect(lu.rejets, `fichier ${n}`).toEqual({ nombre: a.rejets, montant_centimes: a.montantRejete })
      expect(lu.ecartees.length, `fichier ${n}`).toBe(a.ecartees)
      expect(lu.sansMontant, `fichier ${n}`).toBe(a.sansMontant)
      expect(lu.enAttente, `fichier ${n}`).toBe(a.enAttente)
      // L'import qui part est de la forme que la base accepte, dès qu'il porte un paiement.
      const envoi = importAEnvoyer(lu)
      expect(envoi === null, `fichier ${n}`).toBe(a.parCle.size === 0)
      if (envoi) expect(refusDeLImport(envoi, '2026-12-12'), `fichier ${n}`).toBeNull()
      paiementsVus += lu.paiements.length
    }
    // Un plancher : le tirage n'est pas aveugle.
    expect(paiementsVus).toBeGreaterThan(1000)
  })
})

// ── La même propriété sur le rangement de l'état des paiements (lib/etatDesPaiementsAssuranceMaladie.ts) ─────────────────
// Un état rangé apporte TOUTES ses lignes, et rien d'autre : la somme des agrégats est celle des lignes des états rangés, au
// centime ; un état écarté n'apporte rien. Trois cents envois tirés, des indus, des aides, des totaux imprimés justes ou faux.
describe('la propriété du rangement : un état rangé apporte toutes ses lignes, un état écarté aucune', () => {
  it('la somme des agrégats, des régularisations et des factures est celle des lignes des seuls états rangés', () => {
    const t = tirage(1212)
    let ranges = 0
    for (let n = 0; n < 300; n++) {
      const etats: EtatDesPaiementsLu[] = []
      for (let k = entierTire(t, 6); k > 0; k--) {
        const caisse = entierTire(t, 3) > 0
        const lignes: LigneDeLEtat[] = []
        for (let i = entierTire(t, 8); i > 0; i--) {
          const part = caisse && entierTire(t, 3) > 0 ? 'obligatoire' : 'complementaire'
          const signe = entierTire(t, 6) === 0 ? -1 : 1
          lignes.push({ part, paieUneFacture: entierTire(t, 5) > 0, montant_centimes: signe * entierTire(t, 80_000) })
        }
        const somme = lignes.reduce((s, l) => s + l.montant_centimes, 0)
        const total = entierTire(t, 4) === 0 ? null : entierTire(t, 8) === 0 ? somme + 1 : somme
        etats.push({
          journee: `2026-${String(1 + entierTire(t, 3)).padStart(2, '0')}-${String(1 + entierTire(t, 4)).padStart(2, '0')}`,
          organisme: caisse ? { genre: 'caisse', regime: 1, caisse: 691 + entierTire(t, 2) } : { genre: 'complementaire', organisme: null },
          lignes, totalImprimeCentimes: total,
        })
      }
      const r = rangerLesEtatsDesPaiements(etats, '2026-12-12')
      const ecartes = new Set(r.ecartes.map((e) => e.rang))
      const lignesRangees = etats.filter((_, i) => !ecartes.has(i + 1)).flatMap((e) => e.lignes)
      ranges += r.ranges
      expect(r.ranges + r.ecartes.length, `envoi ${n}`).toBe(etats.length)
      expect(r.paiements.reduce((s, p) => s + p.montant_centimes, 0), `envoi ${n}`)
        .toBe(lignesRangees.reduce((s, l) => s + l.montant_centimes, 0))
      expect(r.paiements.reduce((s, p) => s + p.regularisations_centimes, 0), `envoi ${n}`)
        .toBe(lignesRangees.filter((l) => l.montant_centimes < 0).reduce((s, l) => s + l.montant_centimes, 0))
      expect(r.paiements.reduce((s, p) => s + p.nombre_de_factures, 0), `envoi ${n}`)
        .toBe(lignesRangees.filter((l) => l.montant_centimes > 0 && l.paieUneFacture).length)
      expect(r.lignesSansMontant, `envoi ${n}`).toBe(lignesRangees.filter((l) => l.montant_centimes === 0).length)
    }
    expect(ranges).toBeGreaterThan(100)
  })
})
