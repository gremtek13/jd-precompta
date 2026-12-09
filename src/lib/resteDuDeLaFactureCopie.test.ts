import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { beforeAll, describe, expect, it } from 'vitest'
import * as module from './relances'
import { resteAEncaisser, type EncaissementLu, type LigneDeFacture, type PartLue } from './encaissementsFactures'
import { calculerLigne, dejaCredite } from './montantsFacture'
import { brutDuDocument } from './remiseParLigne'
import { diagnosticsSepares, executerModule } from '../test/compilationSeparee'
import { entierTire, tirage } from '../test/encaissementsBatterie'

// LA COPIE DU BLOC resteDuDeLaFacture DANS send-email (C5-Q4, « oui, la fonction relit le reste dû », 08/11/2026). La
// relance d'une facture en retard relit elle-même ce qu'il en reste dû — ni encaissé ni crédité par un avoir — : une
// facture soldée ne se relance pas, et l'e-mail dit le reste dû et le total. La fonction est auto-portée : elle calcule
// par une COPIE du bloc de src/lib/relances.ts, qui lit `centimesDeLaLigneRemisee` du bloc remiseParLigne (RL5 bis,
// 09/12/2026 : le TTC d'une ligne remisée est celui de son net), lui-même lecteur de `calculerLigne` du bloc
// montantsFacture, recopiés tous deux (copiesFacturation.test.ts). Six questions (CLAUDE.md, « Une Edge Function
// auto-portée duplique du code ») :
//   1. La copie est-elle AU CARACTÈRE PRÈS le bloc de src/lib ?
//   2. Le bloc se suffit-il, compilé avec les seuls blocs montantsFacture et remiseParLigne ?
//   3. EXÉCUTÉE seule, rend-elle ce que rend le module, sur une batterie ?
//   4. Le module rend-il EXACTEMENT le reste de l'onglet Factures (`resteAEncaisser`, moins `dejaCredite`), remises comprises ?
//   5. Sans remise, rend-il au centime le calcul d'hier (`calculerLigne` ligne à ligne) ?
//   6. La fonction s'en SERT-elle, et le garde mord-il ?

const MODULE = readFileSync(new URL('./relances.ts', import.meta.url), 'utf8')
const MONTANTS = readFileSync(new URL('./montantsFacture.ts', import.meta.url), 'utf8')
const REMISE = readFileSync(new URL('./remiseParLigne.ts', import.meta.url), 'utf8')
const FONCTION = readFileSync(new URL('../../supabase/functions/send-email/index.ts', import.meta.url), 'utf8')

function blocDe(source: string, nom: string, ou: string): string {
  const debut = `// ── DÉBUT COPIE ${nom} `
  const fin = `// ── FIN COPIE ${nom} `
  const d = source.indexOf(debut)
  const f = source.indexOf(fin)
  expect(d, `bornes du bloc ${nom} introuvables dans ${ou}`).toBeGreaterThan(-1)
  expect(source.indexOf(debut, d + 1), `le bloc ${nom} est présent deux fois dans ${ou}`).toBe(-1)
  expect(f, `le bloc ${nom} n'est pas refermé dans ${ou}`).toBeGreaterThan(d)
  return source.slice(d, source.indexOf('\n', f) + 1)
}

const ORIGINE = blocDe(MODULE, 'resteDuDeLaFacture', 'relances.ts')
const BLOC_MONTANTS = blocDe(MONTANTS, 'montantsFacture', 'montantsFacture.ts')
const BLOC_REMISE = blocDe(REMISE, 'remiseParLigne', 'remiseParLigne.ts')
const BLOCS_LUS = BLOC_MONTANTS + BLOC_REMISE
const COPIE = blocDe(FONCTION, 'resteDuDeLaFacture', 'send-email')

type Copie = Pick<typeof module, 'resteDuDeLaFacture'>
const executer = (bloc: string) => executerModule<Copie>(BLOCS_LUS + bloc)

const COMPILES = {
  origine: BLOCS_LUS + ORIGINE,
  seul: ORIGINE + 'export {}\n',
  emprunte: BLOCS_LUS + ORIGINE.replace('centimesDeLaLigneRemisee(l.quantite', 'centimesDeLaLigneRemise(l.quantite'),
}

// Une facture tirée : des lignes (des prix négatifs, une ligne de réduction ; des quantités et des prix décimaux ; une
// ligne sur trois au brut positif porte une remise par ligne, de un centime au brut entier), un registre (des
// encaissements, des retirés, des contre-passations négatives) et des avoirs (TTC stockés négatifs).
interface Cas {
  lignes: { quantite: number; prix_unitaire_ht: number; taux_tva: number; remise_centimes: number | null }[]
  encaissements: { montant: number; retire_le: string | null }[]
  avoirs: { montant_ttc: number }[]
}

function batterie(graine: number, n: number): Cas[] {
  const suivant = tirage(graine)
  const centimes = (max: number) => entierTire(suivant, max) / 100
  const QUANTITES = [1, 2, 0.5, 1.5, 3, 0.25, 7, -1]
  const PRIX = [100, 32.05, 2.01, 0.15, 16.025, 1234.567891, -20, 0.333333]
  const TAUX = [20, 10, 5.5, 2.1, 0, 8.5]
  const cas: Cas[] = []
  for (let i = 0; i < n; i++) {
    const lignes = Array.from({ length: 1 + entierTire(suivant, 4) }, () => {
      const l = {
        quantite: QUANTITES[entierTire(suivant, QUANTITES.length)],
        prix_unitaire_ht: PRIX[entierTire(suivant, PRIX.length)],
        taux_tva: TAUX[entierTire(suivant, TAUX.length)],
      }
      const brut = brutDuDocument(l, false)
      const remisee = brut > 0 && entierTire(suivant, 3) === 0
      return { ...l, remise_centimes: remisee ? 1 + entierTire(suivant, brut) : null }
    })
    const encaissements = Array.from({ length: entierTire(suivant, 4) }, () => ({
      montant: (entierTire(suivant, 5) === 0 ? -1 : 1) * centimes(20_000),
      retire_le: entierTire(suivant, 4) === 0 ? '2026-10-20T09:00:00Z' : null,
    }))
    const avoirs = Array.from({ length: entierTire(suivant, 3) }, () => ({ montant_ttc: -centimes(20_000) }))
    cas.push({ lignes, encaissements, avoirs })
  }
  return cas
}

const CAS = batterie(20261108, 400)
// La même batterie, aucune ligne remisée : ce que la base rend tant que la 42 n'est pas collée.
const SANS_REMISE = CAS.map((c) => ({ ...c, lignes: c.lignes.map((l) => ({ ...l, remise_centimes: null })) }))

// Le calcul d'hier (le bloc d'avant RL5 bis) : le HT de chaque ligne par `calculerLigne`, puis sa TVA, au centime.
function ttcDHier(lignes: readonly { quantite: number; prix_unitaire_ht: number; taux_tva: number }[]): number {
  return lignes.reduce((s, l) => {
    const c = calculerLigne(l.quantite, l.prix_unitaire_ht, l.taux_tva)
    return s + Math.round(c.montant_ht * 100) + Math.round(c.montant_tva * 100)
  }, 0)
}

const rendus = (m: Copie) => CAS.map((c) => m.resteDuDeLaFacture(c.lignes, c.encaissements, c.avoirs))

// Le reste de l'onglet Factures (FacturesTab.tsx, `retardDe`), sur le même cas : le registre et ses lignes, ceux de la
// facture et d'une voisine, que le module filtre lui-même.
function resteDeLEcran(c: Cas): number {
  const facture = { id: 'f1', type: 'facture' as const, source_de_la_vente: false }
  const lignes: LigneDeFacture[] = [
    ...c.lignes.map((l, i) => ({ facture_id: 'f1', ordre: i + 1, designation: 'Prestation fictive', ...l })),
    { facture_id: 'f2', ordre: 1, designation: 'Voisine', quantite: 1, prix_unitaire_ht: 999, taux_tva: 20 },
  ]
  const encaissements: EncaissementLu[] = [
    ...c.encaissements.map((e, i) => ({
      id: `e${i}`, dossier_id: 'd1', facture_id: 'f1', montant: e.montant, ligne_bancaire_id: null,
      annule_id: e.montant < 0 ? 'e0' : null, retire_le: e.retire_le,
    })),
    { id: 'ev', dossier_id: 'd1', facture_id: 'f2', montant: 50, ligne_bancaire_id: null, annule_id: null, retire_le: null },
  ]
  const parts: PartLue[] = []
  const factures = [
    ...c.avoirs.map((a) => ({ type: 'avoir' as const, facture_origine_id: 'f1', montant_ttc: a.montant_ttc })),
    { type: 'avoir' as const, facture_origine_id: 'f2', montant_ttc: -30 },
    { type: 'facture' as const, facture_origine_id: null, montant_ttc: 120 },
  ]
  return resteAEncaisser({ facture, lignes, encaissements, parts }).resteCentimes - Math.round(dejaCredite('f1', factures) * 100)
}

describe('la copie du bloc resteDuDeLaFacture dans send-email', () => {
  let compiles: Record<keyof typeof COMPILES, string[]>
  beforeAll(() => {
    compiles = diagnosticsSepares(COMPILES, {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, strict: true, noEmit: true, noUnusedLocals: true,
      noUnusedParameters: true, lib: ['lib.es2022.d.ts'], types: [],
    })
  }, 60_000)

  it('send-email : au caractère près le bloc de src/lib/relances.ts, et les blocs des montants et de la remise aussi', () => {
    expect(COPIE).toBe(ORIGINE)
    expect(blocDe(FONCTION, 'montantsFacture', 'send-email')).toBe(BLOC_MONTANTS)
    expect(blocDe(FONCTION, 'remiseParLigne', 'send-email')).toBe(BLOC_REMISE)
  })

  it('se compile avec les seuls blocs montantsFacture et remiseParLigne — seul, il lui manque `centimesDeLaLigneRemisee` ; un emprunt se voit', () => {
    expect(compiles.origine).toEqual([])
    expect(compiles.seul.join('\n')).toMatch(/centimesDeLaLigneRemisee/)
    expect(compiles.emprunte.join('\n')).toMatch(/centimesDeLaLigneRemise\b/)
  })

  it('sans remise, le TTC et le reste sont ceux d’hier au centime ; une ligne remisée compte son net', () => {
    for (const c of SANS_REMISE) {
      const r = module.resteDuDeLaFacture(c.lignes, c.encaissements, c.avoirs)
      expect(r?.ttcCentimes, JSON.stringify(c)).toBe(ttcDHier(c.lignes))
    }
    // 1 × 100 € à 20 %, remisée de 10 € : 90 € HT, 18 € de TVA sur le net — 108 €, jamais 120 − 10.
    expect(module.resteDuDeLaFacture([{ quantite: 1, prix_unitaire_ht: 100, taux_tva: 20, remise_centimes: 1000 }], [{ montant: 8, retire_le: null }], []))
      .toEqual({ ttcCentimes: 10800, resteCentimes: 10000 })
    // La ligne offerte : rien de dû.
    expect(module.resteDuDeLaFacture([{ quantite: 2, prix_unitaire_ht: 16.025, taux_tva: 20, remise_centimes: 3205 }], [], []))
      .toEqual({ ttcCentimes: 0, resteCentimes: 0 })
    // Une remise qui n'est pas un entier sûr ne fait pas un montant.
    expect(module.resteDuDeLaFacture([{ quantite: 1, prix_unitaire_ht: 100, taux_tva: 20, remise_centimes: 0.5 }], [], [])).toBeNull()
    // La batterie voit des remises.
    expect(CAS.filter((c) => c.lignes.some((l) => l.remise_centimes !== null)).length).toBeGreaterThan(50)
  })

  it('exécutée seule, la copie rend ce que rend le module, sur la batterie', () => {
    expect(rendus(executer(COPIE))).toEqual(rendus(module))
  })

  it('le module rend EXACTEMENT le reste de l’onglet Factures, et la batterie voit les trois termes', () => {
    for (const c of CAS) {
      const r = module.resteDuDeLaFacture(c.lignes, c.encaissements, c.avoirs)
      expect(r?.resteCentimes, JSON.stringify(c)).toBe(resteDeLEcran(c))
    }
    // La batterie n'est pas aveugle : des soldées et des dues, des retirés, des contre-passations, des avoirs.
    const restes = CAS.map((c) => module.resteDuDeLaFacture(c.lignes, c.encaissements, c.avoirs)?.resteCentimes ?? 0)
    expect(restes.filter((r) => r <= 0).length).toBeGreaterThan(20)
    expect(restes.filter((r) => r > 0).length).toBeGreaterThan(20)
    expect(CAS.filter((c) => c.encaissements.some((e) => e.retire_le != null)).length).toBeGreaterThan(20)
    expect(CAS.filter((c) => c.encaissements.some((e) => e.montant < 0)).length).toBeGreaterThan(20)
    expect(CAS.filter((c) => c.avoirs.length > 0).length).toBeGreaterThan(20)
  })

  it('le TTC est celui de la facture : 0,5 × 32,05 € à 20 %, le HT à 16,03 € et la TVA à 3,21 €', () => {
    expect(module.resteDuDeLaFacture([{ quantite: 0.5, prix_unitaire_ht: 32.05, taux_tva: 20 }], [], [])).toEqual({ ttcCentimes: 1924, resteCentimes: 1924 })
    expect(module.resteDuDeLaFacture([{ quantite: 1, prix_unitaire_ht: 100, taux_tva: 20 }], [{ montant: 50, retire_le: null }], [{ montant_ttc: -70 }]))
      .toEqual({ ttcCentimes: 12000, resteCentimes: 0 })
    expect(module.resteDuDeLaFacture([{ quantite: 1, prix_unitaire_ht: Number.NaN, taux_tva: 20 }], [], [])).toBeNull()
    expect(module.resteDuDeLaFacture([], [{ montant: Number.POSITIVE_INFINITY, retire_le: null }], [])).toBeNull()
    expect(module.resteDuDeLaFacture([], [], [{ montant_ttc: Number.NaN }])).toBeNull()
  })

  it('send-email relit le reste dû par la copie, refuse une facture soldée, et ne redéfinit rien hors du bloc', () => {
    const horsBloc = FONCTION.replace(COPIE, '')
    expect(horsBloc).toMatch(/const reste = resteDuDeLaFacture\(/)
    expect(horsBloc).toMatch(/if \(reste\.resteCentimes <= 0\) \{/)
    expect(horsBloc).not.toMatch(/function resteDuDeLaFacture\b/)
  })

  it('le garde mord : la copie qui oublie les avoirs, les encaissements retirés ou la remise rend autre chose', () => {
    const sansAvoirs = COPIE.replace('ttcCentimes - encaisseCentimes - crediteCentimes', 'ttcCentimes - encaisseCentimes')
    const avecRetires = COPIE.replace('    if (e.retire_le != null) continue\n', '')
    const sansLaRemise = COPIE.replace('l.taux_tva, false, l.remise_centimes ?? null)', 'l.taux_tva, false, null)')
    for (const mutee of [sansAvoirs, avecRetires, sansLaRemise]) {
      expect(mutee).not.toBe(COPIE)
      expect(rendus(executer(mutee))).not.toEqual(rendus(module))
    }
  })
})
