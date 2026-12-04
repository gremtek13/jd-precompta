import { describe, expect, it } from 'vitest'
import { composerLeFecFictif } from '../test/fecFictif'
import { composer, tirerLAnnee } from '../test/repetitionTiree'
import { mettreEnFormePourAcd, REGLAGES_PROPOSES_ACD } from './profilsDExport'
import { EcrivainZip } from './zipEnFlux'
import { COMPTES_A_DEUX_CHIFFRES_DU_PLAN_GENERAL, RACINES_DU_PLAN_GENERAL } from './compteAuPlanGeneral'
import {
  COMPTES_A_DEUX_CHIFFRES_PCG, compteAuPlan, RACINES_PCG, confronterA2035, controlerLeFec, controlerLExportAcd, nomsDeLArchive, posteDuCompte,
} from '../../outils/fec/controleur.mjs'

// LE CONTRÔLEUR INDÉPENDANT DU FEC (outils/fec/controleur.mjs, relecture adverse du 02/12/2026) : il ne partage AUCUNE fonction
// avec l'application (le premier test le vérifie sur son texte). Ici, il juge les fichiers que les vrais moteurs produisent — le
// FEC fictif de l'épreuve du fichier (outils/fec/), son export ACD, et le FEC de l'année tirée confronté à sa 2035 —, puis on
// plante dans ces fichiers, un à un, les défauts qu'il doit voir : un contrôleur qui ne voit rien de planté ne prouve rien.

const enOctets = (t: string) => new TextEncoder().encode(t)
const fictif18 = composerLeFecFictif({ sansReglement: 'vides' }).dixHuit
const fictif22v = composerLeFecFictif({ sansReglement: 'vides' }).vingtDeux
const fictif22d = composerLeFecFictif({ sansReglement: 'date_de_l_ecriture' }).vingtDeux
const lignesDe = (t: string) => t.split('\r\n')
const champ = (ligne: string, i: number, v: string) => { const c = ligne.split('\t'); c[i] = v; return c.join('\t') }

describe('le contrôleur indépendant du FEC', () => {
  it('n’importe rien de l’application', async () => {
    const { readFileSync } = await import('node:fs')
    const texte = readFileSync(new URL('../../outils/fec/controleur.mjs', import.meta.url), 'utf8')
    expect(texte.match(/^\s*import .* from ['"][^'"]+['"]/gm) ?? []).toEqual([])
    // Ses seuls chargements : node:fs et node:path, pour la ligne de commande.
    expect([...texte.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1]).sort()).toEqual(['node:fs', 'node:path'])
  })

  it('porte le plan comptable général de 2026 recopié de compteAuPlanGeneral.ts, à l’identique', () => {
    // La copie (le contrôleur n'importe rien de src/) confrontée au relevé de l'ANC que le module tient : 60 et 261.
    expect([...COMPTES_A_DEUX_CHIFFRES_PCG].sort()).toEqual([...COMPTES_A_DEUX_CHIFFRES_DU_PLAN_GENERAL].sort())
    expect([...RACINES_PCG].sort()).toEqual([...RACINES_DU_PLAN_GENERAL].sort())
    expect(COMPTES_A_DEUX_CHIFFRES_PCG.size).toBe(60)
    expect(RACINES_PCG.size).toBe(261)
  })

  it('juge un compte au plan de 2026 : plus de 79 ni de classe 8, le 36 et le 38 ouverts, une subdivision remarquée', () => {
    for (const c of ['790000', '791000', '801000', '890000', '999000', '091000', '250000', '540000', '730000']) expect(compteAuPlan(c), c).toBe('faute')
    for (const c of ['108000', '101000', '360000', '380000', '512000', '530000', '580000', '706000', '44566']) expect(compteAuPlan(c), c).toBeNull()
    for (const c of ['634000', '639100', '675000', '361000']) expect(compteAuPlan(c), c).toBe('remarque')
  })

  it('juge conformes les FEC fictifs à dix-huit et à vingt-deux champs (article A47 A-1)', () => {
    for (const [fec, champs] of [[fictif18, 18], [fictif22v, 22], [fictif22d, 22]] as const) {
      const r = controlerLeFec(enOctets(fec), { exercice: 2025 })
      expect(r.fautes).toEqual([])
      expect(r.remarques).toEqual([])
      expect(r.entete).toHaveLength(champs)
      expect(r.ecritures).toBe(123)
      expect(r.lignes).toHaveLength(259)
      expect(r.total.debit).toBe(r.total.credit)
    }
  })

  it('voit chaque défaut planté', () => {
    const l = lignesDe(fictif18)
    const i = 10
    const plantes: [string, string[], RegExp][] = [
      ['un montant à point', l.map((x, k) => (k === i ? champ(x, 11, x.split('\t')[11].replace(',', '.')) : x)), /la forme 1234,56/],
      ['une écriture déséquilibrée', l.map((x, k) => (k === i ? champ(x, 11, x.split('\t')[11] === '0,00' ? '0,00' : '999,99') : x)), /déséquilibrée/],
      ['une ligne à zéro', l.map((x, k) => (k === i ? champ(champ(x, 11, '0,00'), 12, '0,00') : x)), /ligne à zéro/],
      ['une date impossible', l.map((x, k) => (k === i ? champ(x, 9, '20250231') : x)), /PieceDate .* date AAAAMMJJ/],
      ['une PieceRef vide', l.map((x, k) => (k === i ? champ(x, 8, '') : x)), /PieceRef vide/],
      ['un compte hors du plan', l.map((x, k) => (k === i ? champ(x, 4, '999000') : x)), /aucun chapitre du plan/],
      ['un compte 79 que le plan de 2026 n’a plus', l.map((x, k) => (k === i ? champ(x, 4, '791000') : x)), /CompteNum 791000 n’est dans aucun chapitre/],
      ['un en-tête dans un autre ordre', l.map((x, k) => (k === 0 ? champ(champ(x, 0, 'JournalLib'), 1, 'JournalCode') : x)), /l’en-tête/],
      ['une écriture d’un autre exercice', l.map((x, k) => (k === i ? champ(x, 3, '20240105') : x)), /hors de l’exercice 2025|plusieurs dates/],
    ]
    for (const [nom, lignes, attendu] of plantes) {
      const r = controlerLeFec(enOctets(lignes.join('\r\n')), { exercice: 2025 })
      expect(r.fautes.some((f: string) => attendu.test(f)), nom).toBe(true)
    }
    // Une écriture retirée : la numérotation de son journal saute.
    const num = l[i].split('\t')[2]
    const sansElle = l.filter((x) => x.split('\t')[2] !== num)
    expect(controlerLeFec(enOctets(sansElle.join('\r\n'))).fautes.some((f: string) => /saute/.test(f))).toBe(true)
    // Deux écritures d'un journal permutées dans le temps.
    const bq = l.map((x, k) => [x, k] as const).filter(([x]) => x.startsWith('BQ\t'))
    const premiere = bq[0][0].split('\t')[2]
    const derniereDate = bq[bq.length - 1][0].split('\t')[3]
    const avancee = l.map((x) => (x.split('\t')[2] === premiere ? champ(x, 3, derniereDate) : x))
    expect(controlerLeFec(enOctets(avancee.join('\r\n'))).fautes.some((f: string) => /précède/.test(f))).toBe(true)
    // La caisse vidée avant d'avoir reçu.
    const caisse = [...l, ['OD', 'Opérations diverses', 'OD99999', '20250101', '530000', 'Caisse', '', '', 'X', '20250101', 'Sortie', '0,00', '9999,00', '', '', '20250101', '', ''].join('\t'),
      ['OD', 'Opérations diverses', 'OD99999', '20250101', '108000', 'Exploitant', '', '', 'X', '20250101', 'Sortie', '9999,00', '0,00', '', '', '20250101', '', ''].join('\t')]
    expect(controlerLeFec(enOctets(caisse.join('\r\n'))).fautes.some((f: string) => /caisse est créditrice/.test(f))).toBe(true)
    // Une PieceRef qui confond deux pièces de dates différentes dans un journal (relevé sur la démonstration, EXPDEMO,
    // 02/12/2026 : des empreintes qui n'en avaient pas la forme donnaient la même référence). Une pièce payée en plusieurs
    // règlements, sous sa référence et sa date, à des montants différents, ne l'est pas.
    const ac = l.filter((x) => x.startsWith('AC\t'))
    const premiere_ac = ac[0].split('\t')
    const autre = ac.find((x) => x.split('\t')[9] !== premiere_ac[9] && x.split('\t')[2] !== premiere_ac[2])!.split('\t')[2]
    const confondues = l.map((x) => (x.startsWith('AC\t') && x.split('\t')[2] === autre ? champ(x, 8, premiere_ac[8]) : x))
    expect(controlerLeFec(enOctets(confondues.join('\r\n')), { exercice: 2025 }).fautes.filter((f: string) => /désigne des pièces de dates différentes/.test(f)))
      .toEqual([expect.stringContaining(`journal AC : la PieceRef ${premiere_ac[8]} désigne des pièces de dates différentes`)])
    const memeDate = l.map((x) => (x.startsWith('AC\t') && x.split('\t')[2] === autre ? champ(champ(x, 8, premiere_ac[8]), 9, premiere_ac[9]) : x))
    expect(controlerLeFec(enOctets(memeDate.join('\r\n')), { exercice: 2025 }).fautes).toEqual([])
    // L'encodage : une marque d'ordre des octets, un octet qui n'est pas de l'UTF-8.
    expect(controlerLeFec(new Uint8Array([0xef, 0xbb, 0xbf, ...enOctets(fictif18)])).fautes.some((f: string) => /BOM/.test(f))).toBe(true)
    expect(controlerLeFec(new Uint8Array([...enOctets(fictif18), 0xff])).fautes.some((f: string) => /UTF-8/.test(f))).toBe(true)
  })

  it('juge l’export ACD et son archive : Windows-1252 strict, comptes à la longueur, une PieceRef pour un fichier', async () => {
    const acd = mettreEnFormePourAcd(fictif18, REGLAGES_PROPOSES_ACD)
    if (!acd.ok) throw new Error(acd.refus.join(' ; '))
    const references = [...new Set(acd.texte.split('\r\n').slice(1).map((x) => x.split('\t')[8]))].filter((r) => /^\d{8}-[0-9a-f]{8}$/.test(r))
    expect(references.length).toBeGreaterThan(10)
    const archive = async (noms: string[]) => {
      const morceaux: Uint8Array[] = []
      const zip = new EcrivainZip({ ecrire: async (m) => { morceaux.push(m) } }, new Date('2026-12-02T10:00:00Z'))
      await zip.ajouter('FEC.txt', acd.octets)
      for (const n of noms) await zip.ajouter(n, enOctets('%PDF-1.4\n'))
      await zip.fermer()
      const tout = new Uint8Array(morceaux.reduce((s, m) => s + m.length, 0))
      let p = 0
      for (const m of morceaux) { tout.set(m, p); p += m.length }
      return tout
    }
    const complete = await archive(references.map((r) => `${r}.pdf`))
    expect(nomsDeLArchive(complete)).toHaveLength(references.length + 1)
    const r = controlerLExportAcd(acd.octets, complete, 'FEC.txt', REGLAGES_PROPOSES_ACD.longueurDesComptes, 2025)
    expect(r.fautes).toEqual([])
    expect([r.fichiers, r.piecesDuFec]).toEqual([references.length, references.length])
    // Un justificatif manquant, un fichier de trop, un octet non attribué, une longueur de comptes qui n'est pas la sienne.
    const manque = controlerLExportAcd(acd.octets, await archive(references.slice(1).map((x) => `${x}.pdf`)), 'FEC.txt', 8, 2025)
    expect(manque.fautes.some((f: string) => /sans fichier dans l’archive/.test(f))).toBe(true)
    const trop = controlerLExportAcd(acd.octets, await archive([...references.map((x) => `${x}.pdf`), '20250101-00000000.pdf']), 'FEC.txt', 8, 2025)
    expect(trop.fautes.some((f: string) => /ne correspond à aucune PieceRef/.test(f))).toBe(true)
    const octet = new Uint8Array(acd.octets); octet[octet.indexOf(0x41, 400)] = 0x81
    expect(controlerLExportAcd(octet, complete, 'FEC.txt', 8, 2025).fautes.some((f: string) => /0x81/.test(f))).toBe(true)
    expect(controlerLExportAcd(acd.octets, complete, 'FEC.txt', 10, 2025).fautes.some((f: string) => /n’a pas 10 caractères/.test(f))).toBe(true)
  })

  it('confronte le FEC de l’année tirée à sa 2035 et au relevé du 31/12 : seul le 606100 s’écarte, en BA contre BH', () => {
    const composition = composer(tirerLAnnee(20251))
    const fec = controlerLeFec(enOctets(composition.fec), { exercice: 2025 })
    expect(fec.fautes).toEqual([])
    const fin = [...composition.releve.controles.values()].find((k) => k.dateFinale === '2025-12-31')!
    const r = confronterA2035(fec, Object.fromEntries(composition.cases), { compte: '512000', releve: fin.soldeFinal })
    // Le compte des « Achats fournisseurs » de la catégorie commune (606100) est, au plan comptable, celui des fournitures non
    // stockables (eau, énergie), que la notice de la 2035 range en BH : la 2035 de l'application le range en BA (Achats).
    // Question EXPDEMO-Q2 ; tant qu'elle n'est pas tranchée, c'est le seul écart, et il est de la somme de ce compte.
    const achats = fec.lignes.filter((l: { compte: string }) => l.compte === '606100').reduce((s: number, l: { debit: number; credit: number }) => s + l.debit - l.credit, 0)
    expect(achats).toBeGreaterThan(0)
    expect(r.ecarts).toEqual([
      expect.stringMatching(/^BA : FEC 0,00, 2035 /),
      expect.stringMatching(/^BH : FEC /),
    ])
    expect(posteDuCompte('606100')).toBe('BH')
    expect(r.soldeBanque).not.toBeNull()
    expect(r.resultat.replace(',', '.')).toBe((composition.declaration.resultat).toFixed(2))
  })
})
