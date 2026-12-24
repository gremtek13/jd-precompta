import { beforeAll, describe, expect, it } from 'vitest'
import { composerLeFecFictif } from '../test/fecFictif'
import { composer, tirerLAnnee, type AnneeTiree } from '../test/repetitionTiree'
import { CAS_PLANTES, LIGNES_DES_COMPTES, LIGNES_DES_DONT, faitsDeLAnneeTiree, registre, sortie, vehiculesAuBareme } from '../test/derniersLotsPlantes'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import { deuxAnsApres as deuxAnsApresDeLApplication, dotationDeLExerciceAvecSortie, sortieAJugerDeLaLigne, sortieDUnBien } from './sortieDImmobilisation'
import { anneeDe2025 } from '../../outils/demonstration/annees.mts'
import {
  ANNEE, COTISATIONS, CATEGORIES, D, FACTURES, IMMOBILISATIONS, MOUVEMENTS, OPERATIONS_DE_CAISSE, PIECES, VEHICULES, encaissementsEtParts,
  reglementsDuMouvement,
} from '../test/repetitionDUneAnnee'
import { modeleDeTest } from '../test/modeles'
import {
  aLEuro, codeDeLaNatOp, confronter, contreCalculer2035, deuxAnsApres, dotationDeLExercice, indemniteKilometrique, resultatDeLaSortie,
  type BienDuRegistre, type FaitsHorsDuFec,
} from '../../outils/fec/contreCalcul2035.mjs'
import { arrondirPourFormulaire, valeursDesCases } from './cases2035'
import { calculerDeclaration2035 } from './declaration2035'
import { AUCUNE_SAISIE_2035, type CodeSaisie2035, type Saisie2035 } from './saisies2035'
import { BAREMES, indemniteKilometriqueCentimes } from './baremeKilometrique'
import { amortissementCumuleCentimes, rang360 } from './amortissements'
import { arrondiFiscalALEuro } from './arrondiFiscal'
import { paiementsDesPieces } from './rattachement'
import { partsDuReleve } from './partsDuReleve'
import { cotisationsComptees } from './cotisationRapprochee'
import { SANS_ACOMPTE, ventesFacturees } from './ventesFacturees'
import { AUCUNE_PIECE_CITEE } from './facturesSources'
import { ecrituresDesVentesPourLa2035, type SourcesDesEcrituresDeVente } from './ecrituresVentesFactureesEcran'
import { recettesDeCaisseDuDossier, recettesPourLesMoteurs, type CaisseLue } from './recettesDeCaisse'
import { paiementsParLaCaisseDuDossier } from './paiementParLaCaisse'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { SORTIES_ABSENTES } from './sortieDImmobilisation'
import { VEHICULES_AU_REEL_ABSENTS } from './vehiculesAuReelDeLa2035'

// LE CONTRE-CALCUL INDÉPENDANT DE LA 2035 CONFRONTÉ À L'APPLICATION (lot du 18/12/2026). L'outil (outils/fec/contreCalcul2035.mjs)
// recalcule la 2035-A et la 2035-B d'un BNC en trésorerie exonéré depuis le FEC et quelques faits, d'après la notice et le BOFiP,
// sans rien de src/. Ici, sur trois jeux — l'année fictive de l'épreuve du fichier (à 18 et à 22 champs), l'année tirée de la
// répétition (quatre graines), l'année 2025 du dossier « Démonstration » —, ses cases se comparent une à une, au centime puis à
// l'euro, à celles que l'application calcule sur les mêmes données. Un écart qui viendrait d'une règle de l'application contraire
// à la source n'est PAS gardé ici (aucun `it.fails`) : il va au constat, outils/fec/constatsDuContreCalcul.mts, hors de la suite.

const enOctets = (t: string) => new TextEncoder().encode(t)
const objet = (m: Map<string, number>) => Object.fromEntries(m)

// ── L'année fictive de l'épreuve du fichier ─────────────────────────────────────────────────────────────────────────────
// La 2035 de l'application, par la chaîne de l'onglet Clôture sur les mêmes données que le FEC fictif (la façon de
// repetitionDUneAnnee.test.ts, qui en tire les attendus à la main).
function la2035DeLAnneeFictive() {
  const MODELE = modeleDeTest('tresorerie')
  const PLAN = MODELE.plan
  const lignes = composerLeFecFictif({ sansReglement: 'vides' }).mouvements
  const reglements = MOUVEMENTS.flatMap((x, i) => (x.classement.type === 'groupe' ? reglementsDuMouvement(lignes[i].id, x.classement.parts) : []))
  const { encaissements, parts } = encaissementsEtParts((factureId) => {
    const i = MOUVEMENTS.findIndex((x) => x.classement.type === 'encaissements' && x.classement.factureId === factureId)
    return i < 0 ? null : lignes[i].id
  })
  const factures = FACTURES.map((f) => f.facture)
  const lignesDeFacture = FACTURES.map((f) => f.ligne)
  const caisseLue: CaisseLue = { dossierId: D, enBase: true, lignes: OPERATIONS_DE_CAISSE, complete: true, motif: null }
  const recettesDeCaisse = recettesPourLesMoteurs(recettesDeCaisseDuDossier(caisseLue, D, CATEGORIES, false))
  const paiementsDeLaCaisse = paiementsParLaCaisseDuDossier(caisseLue, D)
  if (recettesDeCaisse === null || paiementsDeLaCaisse === null) throw new Error('La caisse ne se lit pas.')
  const paiements = paiementsDesPieces(lignes, reglements, [], paiementsDeLaCaisse)
  const ventes = ventesFacturees({ piecesCitees: AUCUNE_PIECE_CITEE, dossierId: D, factures, lignes: lignesDeFacture, encaissements, parts, acomptes: SANS_ACOMPTE })
  const sources: SourcesDesEcrituresDeVente = { piecesCitees: AUCUNE_PIECE_CITEE, dossierId: D, factures, lignes: lignesDeFacture, encaissements, parts,
    mouvements: lignes.filter((l) => l.encaissements_de_factures), exemplaires: [], reprises: [] }
  const pourLa2035 = ecrituresDesVentesPourLa2035({
    dossierId: D, ventesParLesFactures: true, facturesSources: ventes.sources, lecture: { dossierId: D, etat: 'lue', sources },
    mode: MODELE.mode, plan: PLAN, banques: { cas: 'role', compte: PLAN.banque, connus: null },
  })
  if (pourLa2035.etat !== 'pret') throw new Error(`Les écritures des ventes ne sont pas prêtes : ${pourLa2035.etat}`)
  const declaration = calculerDeclaration2035(ANNEE, PIECES, CATEGORIES, IMMOBILISATIONS, cotisationsComptees(COTISATIONS, lignes, MODELE.mode), VEHICULES, false,
    paiements, partsDuReleve(lignes, CATEGORIES, [], false), [], PLAN, ventes, pourLa2035.ecritures, recettesDeCaisse, ECRITURES_LIBRES_ABSENTES,
    SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS)
  return (saisies: readonly Saisie2035[]) => {
    const cases = valeursDesCases(declaration, saisies).valeurs
    return { cases: objet(cases), arrondies: objet(arrondirPourFormulaire(cases, ANNEE)) }
  }
}
// Les saisies du cabinet que la 2035 reçoit aujourd'hui, drapeaux baissés (SAISIES_2035_EXPORTEES, CASES_SCM_ET_ETABLISSEMENT_PREVUES) :
// CC, CL, DE et DB. Les « dont » de CL et les cases de la société civile de moyens se jugent plus bas, sur l'outil seul.
const SAISIES: Record<string, number> = { CC: 1000.5, CL: 1500.49, DE: 400.5, DB: 50.25 }
const FAITS_DE_L_ANNEE_FICTIVE: FaitsHorsDuFec = {
  exercice: ANNEE,
  // La CSG-CRDS des avis de l'Urssaf, toutes les échéances payées dans l'année.
  csgCrdsPayee: COTISATIONS.reduce((s, k) => s + Math.round((k.montant_csg_crds ?? 0) * 100), 0) / 100,
  bareme: { option: true, vehicules: vehiculesAuBareme(VEHICULES, ANNEE) },
  immobilisations: registre(IMMOBILISATIONS),
}

// ── L'année tirée et la démonstration ───────────────────────────────────────────────────────────────────────────────────
function jeuTire(a: AnneeTiree, sorties?: readonly SortieEnBase[]) {
  const k = composer(a, sorties ? { sorties } : {})
  return { fec: k.fec, faits: faitsDeLAnneeTiree(a, 2025, sorties), cases: objet(k.cases), arrondies: objet(arrondirPourFormulaire(k.cases, 2025)) }
}

interface Jeu { nom: string; fec: string; faits: FaitsHorsDuFec; cases: Record<string, number>; arrondies: Record<string, number> }
const jeux: Jeu[] = []
let la2035: ReturnType<typeof la2035DeLAnneeFictive>
beforeAll(() => {
  const fictif = composerLeFecFictif({ sansReglement: 'vides' })
  la2035 = la2035DeLAnneeFictive()
  const app = la2035(AUCUNE_SAISIE_2035)
  jeux.push({ nom: 'l’année fictive, FEC à 22 champs (NatOp)', fec: fictif.vingtDeux, faits: FAITS_DE_L_ANNEE_FICTIVE, ...app })
  jeux.push({ nom: 'l’année fictive, FEC à 18 champs', fec: fictif.dixHuit,
    faits: { ...FAITS_DE_L_ANNEE_FICTIVE, lignesDesComptes: LIGNES_DES_COMPTES, bareme: { ...FAITS_DE_L_ANNEE_FICTIVE.bareme!, compte: '625110' } }, ...app })
  for (const g of [1, 2, 3, 7]) jeux.push({ nom: `l’année tirée, graine ${g}`, ...jeuTire(tirerLAnnee(g)) })
  jeux.push({ nom: 'l’année 2025 de « Démonstration »', ...jeuTire(anneeDe2025()) })
})

describe('le contre-calcul indépendant de la 2035', () => {
  it('n’importe rien de l’application : le contrôleur du FEC seul, et node:fs pour la ligne de commande', async () => {
    const { readFileSync } = await import('node:fs')
    const texte = readFileSync(new URL('../../outils/fec/contreCalcul2035.mjs', import.meta.url), 'utf8')
    expect([...texte.matchAll(/^\s*import .* from ['"]([^'"]+)['"]/gm)].map((m) => m[1])).toEqual(['./controleur.mjs'])
    expect([...texte.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1])).toEqual(['node:fs'])
  })

  it('concorde, case par case, au centime et à l’euro, avec l’application, sur chaque jeu', () => {
    expect(jeux).toHaveLength(7)
    for (const j of jeux) {
      const r = contreCalculer2035(enOctets(j.fec), j.faits)
      expect({ jeu: j.nom, anomalies: r.anomalies }).toEqual({ jeu: j.nom, anomalies: [] })
      expect({ jeu: j.nom, ecarts: confronter(r, j.cases, j.arrondies) }).toEqual({ jeu: j.nom, ecarts: [] })
      // Un jeu qui ne remplit presque rien prouverait peu : les recettes, les achats, BK, BV, BJ et CH portent chacun un montant.
      for (const k of ['AA', 'BA', 'BK', 'BV', 'BJ', 'CH', 'CP', 'DD']) expect({ jeu: j.nom, k, v: r.cents[k] > 0 }).toEqual({ jeu: j.nom, k, v: true })
    }
  })

  it('concorde avec les saisies du cabinet : le cadre 4, CL et ses « dont », le revenu brut social du renvoi (26)', () => {
    const app = la2035(Object.entries(SAISIES).map(([code, euros]) => ({ code: code as CodeSaisie2035, centimes: Math.round(euros * 100), noteAnnexe: null })))
    const r = contreCalculer2035(enOctets(jeux[0].fec), { ...jeux[0].faits, saisies: SAISIES })
    expect(r.anomalies).toEqual([])
    expect(confronter(r, app.cases, app.arrondies)).toEqual([])
    expect(r.cents.CE).toBe(2_396_431 + 54_000 + 100_050)
    expect(r.cents.CP).toBe(2_396_431 + 100_050 - 150_049)
    // [N] renvoi (26) : CE − CN + BK + BV + DE − DB.
    expect(r.cents.DD).toBe(r.cents.CE - r.cents.CN + 935_500 + 170_000 + 40_050 - 5_025)
  })

  it('le renvoi (26) sur l’outil seul : les « dont » de CL rendus au revenu brut social, CQ et AX par DE, la société civile de moyens', () => {
    const saisies = { CD: 2400.4, CG: 300, BE: 120.5, CL: 1500.49, CS: 200.5, CQ: 100, AX: 50, DF: 70, DG: 300.5, CM: 250.5, DE: 150 }
    const r = contreCalculer2035(enOctets(jeux[0].fec), { ...jeux[0].faits, saisies })
    expect(r.anomalies).toEqual([])
    expect(r.cents.CE).toBe(2_450_431 + 240_040)
    expect(r.cents.CN).toBe(54_000 + 30_000 + 150_049 + 25_050)
    // Rendus : CS et DG (renvoi (26)) ; pas CQ, AX (par DE), ni DF.
    expect(r.cents.DD).toBe(r.cents.CE - r.cents.CN + 935_500 + 170_000 + 20_050 + 30_050 + 15_000)
    expect(contreCalculer2035(enOctets(jeux[0].fec), { ...jeux[0].faits, saisies: { CL: 100, CS: 200 } }).anomalies).toContain('la case CS dépasse CL')
  })

  it('l’année fictive retrouve les attendus écrits à la main par la répétition', () => {
    const r = contreCalculer2035(enOctets(jeux[0].fec), jeux[0].faits)
    expect(r.cents).toMatchObject({ AA: 5_124_000, BA: 167_970, BF: 960_000, BM: 5_999, BN: 9_000, BK: 935_500, BT: 935_500, BV: 170_000, BJ: 425_100, CH: 54_000, CP: 2_396_431 })
  })

  it('voit ce qu’on plante : une dépense changée, une NatOp contredite, la CSG oubliée, un forfait faux, une dotation fausse', () => {
    const j = jeux[0]
    const lignes = j.fec.split('\r\n')
    const i = lignes.findIndex((l) => l.split('\t')[4] === '606100')
    const c = lignes[i].split('\t'); const montant = c[11]
    c[11] = montant.replace(/,(\d\d)$/, (_m, d) => `,${String((Number(d) + 1) % 100).padStart(2, '0')}`)
    const plante = [...lignes]; plante[i] = c.join('\t')
    // L'écriture n'est plus équilibrée : le contrôleur le dit, et le contre-calcul ne concorde plus sur BA.
    const r1 = contreCalculer2035(enOctets(plante.join('\r\n')), j.faits)
    expect(confronter(r1, j.cases, null).map((e) => e.case)).toContain('BA')
    expect(r1.anomalies.some((a) => a.startsWith('FEC :'))).toBe(true)
    const r2 = contreCalculer2035(enOctets(j.fec), { ...j.faits, lignesDesComptes: { '606100': 'BM' } })
    expect(r2.anomalies.some((a) => a.includes('606100') && a.includes('NatOp'))).toBe(true)
    expect(contreCalculer2035(enOctets(j.fec), { ...j.faits, csgCrdsPayee: undefined }).anomalies).toContain('les faits ne disent pas la CSG-CRDS payée dans l’année : BV ne se calcule pas')
    const r4 = contreCalculer2035(enOctets(j.fec), { ...j.faits, bareme: { option: true, vehicules: [{ type: 'voiture', puissance: 5, km: 8001, electrique: false }] } })
    expect(r4.anomalies.some((a) => a.startsWith('le forfait kilométrique du FEC'))).toBe(true)
    const r5 = contreCalculer2035(enOctets(j.fec), { ...j.faits, immobilisations: [{ valeur: 3600, miseEnService: '2025-04-02', duree: 5 }] })
    expect(r5.anomalies.some((a) => a.startsWith('les dotations du FEC'))).toBe(true)
  })

  // Les deux écritures libres de l'expert-comptable que la répétition en base passe (outils/repetition/enBase.mts, 10L) et que la
  // 2035 de l'application laisse hors de la déclaration : une charge rattachée au 31 décembre, face au 408 (BOI-BNC-BASE-40-10,
  // § 110 et § 260 : une dépense non acquittée dans l'année ne se déduit pas), et une pénalité au compte de l'exploitant, que les
  // faits disent hors de la 2035 (§ 100 : les amendes pénales ne se déduisent pas) ; datée ici du 31 décembre, le journal restant
  // chronologique. Le 19/12/2026, la première comptait en BA dans le contre-calcul (douze écarts sur la répétition en base).
  it('laisse hors de la 2035 une charge face à un compte de tiers seul, et une pénalité que les faits y mettent', () => {
    const j = jeux[2]
    const lignes = j.fec.split('\r\n').filter((l) => l !== '')
    const modele = lignes.find((l) => l.split('\t')[0] === 'OD')!.split('\t')
    const numeros = lignes.slice(1).map((l) => l.split('\t')).filter((c) => c[0] === 'OD').map((c) => Number(c[2].slice(2)))
    let n = Math.max(...numeros)
    const ecriture = (date: string, piece: string, l1: [string, string], l2: [string, string], centimes: string) => {
      n += 1
      const num = `OD${String(n).padStart(5, '0')}`
      return ([[l1, true], [l2, false]] as const).map(([[compte, lib], debit]) => {
        const c = [...modele]
        c[2] = num; c[3] = date; c[4] = compte; c[5] = lib; c[6] = ''; c[7] = ''; c[8] = piece; c[9] = date
        c[10] = 'Écriture libre'; c[11] = debit ? centimes : '0,00'; c[12] = debit ? '0,00' : centimes; c[13] = ''; c[14] = ''
        c[15] = date
        if (c.length === 22) { c[18] = ''; c[19] = ''; c[20] = 'Dépense'; c[21] = '' } // la NatOp d'une ligne hors de la 2035, sans poste
        return c.join('\t')
      })
    }
    const avec = (face: [string, string]) => [...lignes,
      ...ecriture('20251231', 'EL2025-0003', ['658900', '658900'], ['108000', 'Compte de l\'exploitant'], '50,00'),
      ...ecriture('20251231', 'EL2025-0002', ['606100', 'Achats fournisseurs'], face, '300,00'),
    ].join('\r\n') + '\r\n'
    const base = contreCalculer2035(enOctets(j.fec), j.faits)
    const faits = { ...j.faits, lignesDesComptes: { ...j.faits.lignesDesComptes, '658900': 'hors' as const } }
    const r = contreCalculer2035(enOctets(avec(['408000', 'Fournisseurs et comptes rattachés'])), faits)
    expect(r.anomalies).toEqual([])
    expect(r.cents).toEqual(base.cents)
    expect(confronter(r, j.cases, j.arrondies)).toEqual([])
    expect(r.remarques.some((x) => x.includes('606100 (300,00) face à un compte de tiers seul (408000)'))).toBe(true)
    // Sans le fait, la pénalité n'a pas de ligne ; payée par la banque, la charge compte en BA.
    expect(contreCalculer2035(enOctets(avec(['408000', 'Fournisseurs et comptes rattachés'])), j.faits).anomalies.some((a) => a.includes('658900'))).toBe(true)
    const payee = contreCalculer2035(enOctets(avec(['512000', 'Banque'])), faits)
    expect(payee.cents.BA - base.cents.BA).toBe(30_000)
    // Son extourne, que le FEC de l'exercice suivant porte au 1er janvier (408 au débit, la charge au crédit) : hors de la 2035
    // de même, aucune recette ni charge négative (vu sur la répétition en base de 2026, le 19/12/2026).
    n = Math.max(...numeros)
    const extourne = [...lignes, ...ecriture('20251231', 'EL2025-0002', ['408000', 'Fournisseurs et comptes rattachés'], ['606100', 'Achats fournisseurs'], '300,00')].join('\r\n') + '\r\n'
    const rx = contreCalculer2035(enOctets(extourne), j.faits)
    expect(rx.anomalies).toEqual([])
    expect(rx.cents).toEqual(base.cents)
    expect(rx.remarques.some((x) => x.includes('606100 (\u2212300,00) face à un compte de tiers seul (408000)'))).toBe(true)
  })

  it('lit la NatOp au libellé imprimé de la ligne, et les orthographes déclarées de l’application', () => {
    expect(codeDeLaNatOp('Dépense — Achats')).toBe('BA')
    expect(codeDeLaNatOp('Recette — Recettes encaissées y compris les remboursements de frais')).toBe('AA')
    expect(codeDeLaNatOp('Dépense — Honoraires ne constituant pas des rétrocessions')).toBe('BH')
    expect(codeDeLaNatOp('Dépense — Cotisations facultatives Madelin')).toBe('BZ')
    expect(codeDeLaNatOp('Dépense — Ligne inventée')).toBeNull()
  })
})

describe('les règles du contre-calcul confrontées une à une aux moteurs de l’application', () => {
  it('l’arrondi fiscal : la même règle que lib/arrondiFiscal.ts, de −1 000 à 1 000 €', () => {
    for (let c = -100_000; c <= 100_000; c += 7) expect(aLEuro(c)).toBe(arrondiFiscalALEuro(c / 100))
  })

  it('le barème des véhicules thermiques : le même montant au centime, tous les types, puissances et kilométrages', () => {
    for (const [type, puissances] of [['voiture', [1, 3, 4, 5, 6, 7, 12]], ['moto', [1, 2, 3, 5, 6, 9]], ['cyclomoteur', [0]]] as const) {
      for (const puissance of puissances) {
        for (let km = 0; km <= 30_000; km += 37) {
          const v = { type, puissance, km, electrique: false }
          const nous = indemniteKilometrique(2025, v)
          const app = indemniteKilometriqueCentimes({ type, puissanceFiscale: puissance, kmProfessionnel: km, electrique: false }, 2025, BAREMES)
          expect({ type, puissance, km, c: nous.centimes }).toEqual({ type, puissance, km, c: Number(app) })
        }
      }
    }
  })

  it('les dotations : le même cumul que lib/amortissements.ts, de mise en service en mise en service, cumul repris compris', () => {
    const dotationDeLApplication = (bien: Parameters<typeof amortissementCumuleCentimes>[0], annee: number) => {
      const fin = amortissementCumuleCentimes(bien, rang360(`${annee}-12-31`))
      // Un bien repris ne dote rien les années de l'ancien tableau, ni ne dote le cumul repris l'année qui le suit.
      if (bien.cumul_repris_au && `${annee}-12-31` <= bien.cumul_repris_au) return 0
      const debut = bien.cumul_repris_au && `${annee - 1}-12-31` <= bien.cumul_repris_au ? BigInt(Math.round(bien.cumul_repris! * 100))
        : amortissementCumuleCentimes(bien, rang360(`${annee - 1}-12-31`))
      return Number(fin - debut)
    }
    let vus = 0
    for (let m = 1; m <= 12; m++) {
      for (const j of [1, 15, 28, 31]) {
        if (m === 2 && j > 28) continue
        if ([4, 6, 9, 11].includes(m) && j === 31) continue
        const service = `2022-${String(m).padStart(2, '0')}-${String(j).padStart(2, '0')}`
        for (const [valeur, duree, repris] of [[3600, 5, null], [1234.57, 3, null], [999.99, 7, null], [4352.14, 5, 1501.33]] as const) {
          const bien = { valeur, duree_annees: duree, date_acquisition: service, date_mise_en_service: service,
            cumul_repris: repris, cumul_repris_au: repris === null ? null : '2024-12-31' }
          const nous = { valeur, miseEnService: service, duree, ...(repris === null ? {} : { cumulRepris: { montant: repris, au: '2024-12-31' } }) }
          for (const annee of [2022, 2023, 2025, 2026, 2027, 2029, 2030]) {
            if (repris !== null && annee < 2025) continue
            expect({ service, valeur, annee, d: dotationDeLExercice(nous, annee) }).toEqual({ service, valeur, annee, d: dotationDeLApplication(bien, annee) })
            vus++
          }
        }
      }
    }
    expect(vus).toBeGreaterThan(1000)
  })
})

// ── LA SORTIE D'UN BIEN DU REGISTRE (lot du 19/12/2026) ─────────────────────────────────────────────────────────────────────
// Le constat de la répétition en base (outils/repetition/enBase.mts, 12e) : sur 2026, deux anomalies et dix écarts, tous dus à la
// sortie d'un bien, que le contre-calcul ne connaissait pas. Ici, la sortie plantée dans l'année tirée (graines 1 et 2) : l'écriture
// de la sortie au FEC (lib/etatDeLaSortieEcrite.ts, comme l'écran l'écrit), la 2035 de l'application sur les sorties lues, et le
// contre-calcul sur les faits que la base garde — la date, le prix, la quote-part, l'exonération retenue.
/** Les scénarios sur l'année d'une graine : l'appareil acquis le 1er avril de l'année (moins de deux ans), la table reprise acquise
 *  trois ans plus tôt (plus de deux ans). Ce que chacun doit remplir, pour qu'un scénario vide ne prouve rien. */
function scenarios(a: AnneeTiree) {
  const [appareil, table] = a.immobilisations
  const appareilCede = (exo?: [number, number]) => sortie(appareil, 1, { date: '2025-10-15', prix: appareil.valeur, exo })
  const tableCedee = (o: { qp?: [number, number]; exo?: [number, number] } = {}) => sortie(table, 2, { date: '2025-09-30', prix: Math.round((table.valeur + 300) * 100) / 100, ...o })
  return [
    { nom: 'à court terme seule (moins de deux ans)', sorties: [appareilCede()], remplit: ['CB'], longTerme: false },
    { nom: 'mixte, court et long terme (plus de deux ans)', sorties: [tableCedee()], remplit: ['CB'], longTerme: true },
    { nom: 'mixte, un bien aux deux tiers professionnel', sorties: [tableCedee({ qp: [2, 3] })], remplit: ['CB'], longTerme: true },
    { nom: 'exonérée au tiers (art. 151 septies), deux plus-values compensées', sorties: [appareilCede([1, 3]), tableCedee({ exo: [1, 3] })], remplit: ['CB', 'CL', 'CQ', 'DE'], longTerme: true },
    { nom: 'une moins-value (mise au rebut)', sorties: [sortie(appareil, 3, { date: '2025-08-31', prix: 0, nature: 'mise_au_rebut' })], remplit: ['CK'], longTerme: false },
    { nom: 'une moins-value et un retrait compensés', sorties: [sortie(appareil, 3, { date: '2025-08-31', prix: 0, nature: 'mise_au_rebut' }),
      sortie(table, 4, { date: '2025-12-01', prix: Math.round(table.valeur * 40) / 100, nature: 'retrait' })], remplit: [], longTerme: null },
    { nom: 'une moins-value et une plus-value compensées, exonérées à moitié', sorties: [sortie(appareil, 3, { date: '2025-08-31', prix: Math.round(appareil.valeur * 90) / 100, exo: [1, 2] }),
      sortie(table, 2, { date: '2025-09-30', prix: Math.round((table.valeur + appareil.valeur) * 100) / 100, exo: [1, 2] })], remplit: ['CB', 'CQ', 'DE'], longTerme: true },
  ]
}

describe('le contre-calcul et la sortie d’un bien du registre', () => {
  it('concorde, case par case, avec l’application, sur sept scénarios de sortie et deux graines', () => {
    let vus = 0
    for (const g of [1, 2]) {
      const a = tirerLAnnee(g)
      for (const sc of scenarios(a)) {
        const j = jeuTire(a, sc.sorties)
        const r = contreCalculer2035(enOctets(j.fec), j.faits)
        const jeu = `graine ${g}, ${sc.nom}`
        expect({ jeu, anomalies: r.anomalies }).toEqual({ jeu, anomalies: [] })
        expect({ jeu, ecarts: confronter(r, j.cases, j.arrondies) }).toEqual({ jeu, ecarts: [] })
        for (const k of sc.remplit) expect({ jeu, k, v: r.cents[k] > 0 }).toEqual({ jeu, k, v: true })
        if (sc.sorties.length > 1 && sc.sorties[0].prix < a.immobilisations[0].valeur) {
          // La compensation éprouvée : une moins-value et une plus-value à court terme dans le même exercice.
          expect({ jeu, signes: r.plusEtMoinsValues.sorties.map((x) => Math.sign(x.courtTerme)).sort() }).toEqual({ jeu, signes: [-1, 1] })
        }
        if (sc.longTerme !== null) expect({ jeu, longTerme: r.plusEtMoinsValues.longTerme > 0 }).toEqual({ jeu, longTerme: sc.longTerme })
        expect({ jeu, sorties: r.plusEtMoinsValues.sorties.length }).toEqual({ jeu, sorties: sc.sorties.length })
        vus++
      }
    }
    expect(vus).toBe(14)
  })

  it('voit ce qu’on plante : une valeur cédée fausse au FEC, deux exonérations différentes, un véhicule plafonné', () => {
    const a = tirerLAnnee(1)
    const [appareil, table] = a.immobilisations
    const sorties = [sortie(appareil, 1, { date: '2025-10-15', prix: appareil.valeur, exo: [1, 3] }), sortie(table, 2, { date: '2025-09-30', prix: table.valeur, exo: [1, 3] })]
    const j = jeuTire(a, sorties)
    expect(contreCalculer2035(enOctets(j.fec), j.faits).anomalies).toEqual([])
    const autre = { ...j.faits, immobilisations: j.faits.immobilisations!.map((b, i) => (i === 1 ? { ...b, sortie: { ...b.sortie!, exoneration: { numerateur: 1, denominateur: 2 } } } : b)) }
    expect(contreCalculer2035(enOctets(j.fec), autre).anomalies.some((x) => x.includes('ne retiennent pas la même exonération'))).toBe(true)
    // La date de la sortie de l'appareil déplacée d'un jour : la dotation à la veille et la valeur cédée ne sont plus celles du FEC.
    const decale = { ...j.faits, immobilisations: j.faits.immobilisations!.map((b, i) => (i === 0 ? { ...b, sortie: { ...b.sortie!, date: '2025-10-16' } } : b)) }
    const r = contreCalculer2035(enOctets(j.fec), decale).anomalies
    expect(r.some((x) => x.startsWith('les dotations du FEC'))).toBe(true)
    expect(r.some((x) => x.includes('valeurs comptables cédées (657)'))).toBe(true)
    const plafonne = { ...j.faits, immobilisations: j.faits.immobilisations!.map((b, i) => (i === 0 ? { ...b, sortie: { ...b.sortie!, baseDeductible: 1000 } } : b)) }
    expect(contreCalculer2035(enOctets(j.fec), plafonne).anomalies.some((x) => x.includes('véhicule plafonné'))).toBe(true)
  })

  it('la répétition en base, 2026 : l’appareil cédé 500 € le 30 juin, une moins-value à court terme en CK, la dotation à la veille', () => {
    const bien: BienDuRegistre = { valeur: 3000, miseEnService: '2025-04-01', acquisition: '2025-04-01', duree: 5, sortie: { date: '2026-06-30', prix: 500 } }
    const r = resultatDeLaSortie(bien)
    if ('refus' in r) throw new Error(r.refus)
    expect(r.pratiques).toBe(dotationDeLExercice(bien, 2025) + dotationDeLExercice(bien, 2026))
    expect(r.courtTerme).toBe(r.resultat)
    expect(r.longTerme).toBe(0)
  })
})

describe('les règles de la sortie confrontées une à une au module de l’application', () => {
  it('les deux ans de date à date, et le 29 février', () => {
    for (const d of ['2023-02-28', '2024-02-29', '2024-03-01', '2025-12-31', '2026-01-01', '2026-06-15']) expect(deuxAnsApres(d)).toBe(deuxAnsApresDeLApplication(d))
    expect(deuxAnsApres('2024-02-29')).toBe('2026-03-01')
  })

  // La dotation arrêtée à la veille de la sortie, de jour en jour sur deux années : les fins de mois (le 31, le 28 et le 29 février)
  // sont celles où deux lectures de la « veille » à 360 jours peuvent différer.
  it('la dotation de l’année de la sortie, arrêtée à la veille, jour par jour', () => {
    const divergences: string[] = []
    let vus = 0
    for (const [valeur, service, duree] of [[3600, '2023-03-15', 5], [1234.57, '2024-01-31', 3], [999.99, '2025-04-01', 7]] as const) {
      for (let t = Date.UTC(2025, 0, 1); t <= Date.UTC(2026, 11, 31); t += 86_400_000) {
        const date = new Date(t).toISOString().slice(0, 10)
        const nous = { valeur, miseEnService: service, duree, sortie: { date, prix: 0 } }
        const app = { valeur, duree_annees: duree, date_acquisition: service, date_mise_en_service: service, cumul_repris: null, cumul_repris_au: null }
        for (const annee of [2025, 2026]) {
          vus++
          const n = dotationDeLExercice(nous, annee), x = Math.round(dotationDeLExerciceAvecSortie(app, annee, date) * 100)
          if (n !== x) divergences.push(`${service} → ${date} (${annee}) : contre-calcul ${n}, application ${x}`)
        }
      }
    }
    expect(vus).toBeGreaterThan(2000)
    expect(divergences).toEqual([])
  })

  it('le résultat, le court et le long terme : le même que le module de l’application, de prix en prix et de date en date', () => {
    const divergences: string[] = []
    let vus = 0, refus = 0
    // Le dernier bien porte un cumul repris (EXP58-Q5) : entier, il compte comme déduit ; mixte, sans la part dite, une plus-value à
    // partager ne se juge pas — des deux côtés.
    const cas = [[3600, '2022-03-15', 5, null], [5000, '2024-02-29', 4, null], [999.99, '2025-04-01', 7, null], [4352.14, '2020-05-10', 7, 1501.33]] as const
    for (const [valeur, service, duree, repris] of cas) {
      for (const date of ['2025-03-01', '2025-06-30', '2025-07-31', '2026-02-28', '2026-03-01', '2026-03-15', '2026-12-31']) {
        if (date <= service) continue
        for (const prix of [0, 100, valeur / 2, valeur, valeur + 1234.56]) {
          for (const qp of [[1, 1], [2, 3]] as const) {
            vus++
            const nous = resultatDeLaSortie({ valeur, miseEnService: service, acquisition: service, duree, sortie: { date, prix, quotePart: { numerateur: qp[0], denominateur: qp[1] } },
              ...(repris === null ? {} : { cumulRepris: { montant: repris, au: '2024-12-31' } }) })
            const bien = { id: 'b', dossier_id: 'd', piece_id: null, nature_id: 'n', libelle: 'b', valeur, date_acquisition: service, date_mise_en_service: service, duree_annees: duree, created_at: '',
              cumul_repris: repris, cumul_repris_au: repris === null ? null : '2024-12-31' }
            const j = sortieDUnBien(sortieAJugerDeLaLigne(bien, sortie(bien, 9, { date, prix, qp: [qp[0], qp[1]] })))
            if ('refus' in nous || j.sortie === null) {
              if (!('refus' in nous) || j.sortie !== null) divergences.push(`${service} → ${date}, ${prix} : refus d’un seul côté (${'refus' in nous ? nous.refus : j.refus})`)
              else refus++
              continue
            }
            const app = j.sortie
            const x = { resultat: app.resultat, courtTerme: app.courtTerme, longTerme: app.longTerme, vnc: app.valeurNette }
            const n = { resultat: nous.resultat, courtTerme: nous.courtTerme, longTerme: nous.longTerme, vnc: nous.vnc }
            if (JSON.stringify(n) !== JSON.stringify(x)) divergences.push(`${service} → ${date}, prix ${prix}, ${qp.join('/')} : contre-calcul ${JSON.stringify(n)}, application ${JSON.stringify(x)}`)
          }
        }
      }
    }
    expect(vus).toBeGreaterThan(200)
    expect(refus).toBeGreaterThan(0)
    expect(divergences).toEqual([])
  })
})

// ── LES DERNIERS LOTS PLANTÉS DANS L'ANNÉE TIRÉE (24/12/2026) : src/test/derniersLotsPlantes.ts, que le FEC à vingt-deux champs
// de ces années (src/lib/fecVingtDeuxChampsDesDerniersLots.test.ts) partage.

describe('le contre-calcul éprouvé sur les derniers lots, plantés dans l’année tirée', () => {
  it('concorde, case par case, au centime et à l’euro, sur chaque cas planté et deux graines', () => {
    let vus = 0
    for (const g of [1, 2]) {
      for (const cas of CAS_PLANTES) {
        const a = tirerLAnnee(g)
        const o = cas.planter(a)
        const k = composer(a, o)
        const cases = objet(k.cases)
        const base = faitsDeLAnneeTiree(a, 2025)
        const plus = cas.faits?.(a, cases) ?? {}
        const faits: FaitsHorsDuFec = { ...base, ...plus, lignesDesComptes: { ...LIGNES_DES_COMPTES, ...LIGNES_DES_DONT, ...(plus.lignesDesComptes ?? {}) } }
        const r = contreCalculer2035(enOctets(k.fec), faits)
        const jeu = `graine ${g}, ${cas.nom}`
        expect({ jeu, anomalies: r.anomalies }).toEqual({ jeu, anomalies: [] })
        expect({ jeu, ecarts: confronter(r, cases, objet(arrondirPourFormulaire(k.cases, 2025))) }).toEqual({ jeu, ecarts: [] })
        for (const c of cas.remplit) expect({ jeu, c, v: r.cents[c] !== 0 }).toEqual({ jeu, c, v: true })
        vus++
      }
    }
    expect(vus).toBe(2 * CAS_PLANTES.length)
  })

  const jeuPlante = (nom: string, g = 1) => {
    const cas = CAS_PLANTES.find((x) => x.nom.startsWith(nom))!
    const a = tirerLAnnee(g)
    const k = composer(a, cas.planter(a))
    const cases = objet(k.cases)
    const plus = cas.faits?.(a, cases) ?? {}
    const faits: FaitsHorsDuFec = { ...faitsDeLAnneeTiree(a, 2025), ...plus, lignesDesComptes: { ...LIGNES_DES_COMPTES, ...LIGNES_DES_DONT, ...(plus.lignesDesComptes ?? {}) } }
    return { k, cases, faits, arrondies: objet(arrondirPourFormulaire(k.cases, 2025)) }
  }

  it('l’écriture libre hors de la 2035 sur un compte des achats : sans le fait de sa pièce, le contre-calcul la comptait en BA', () => {
    const j = jeuPlante('trois écritures libres')
    const sans = contreCalculer2035(enOctets(j.k.fec), { ...j.faits, piecesHorsDeLa2035: [] })
    expect(confronter(sans, j.cases, null).filter((e) => e.case === 'BA')).toEqual([{ case: 'BA', unite: 'centime', application: Math.round(j.cases.BA * 100), contreCalcul: Math.round(j.cases.BA * 100) + 8_000 }])
    const avec = contreCalculer2035(enOctets(j.k.fec), j.faits)
    expect(avec.remarques.some((x) => x.includes('hors de la 2035 par sa pièce EL2025-0005'))).toBe(true)
  })

  it('la CSG-CRDS d’une régularisation remboursée se retranche : comptée payée, BV passait de deux fois sa part déductible', () => {
    const j = jeuPlante('une régularisation remboursée')
    const faux = contreCalculer2035(enOctets(j.k.fec), { ...j.faits, csgCrdsPayee: j.faits.csgCrdsPayee! + 2 * 90.35 })
    expect(confronter(faux, j.cases, null).find((e) => e.case === 'BV')).toEqual({ case: 'BV', unite: 'centime', application: Math.round(j.cases.BV * 100),
      contreCalcul: Math.round(j.cases.BV * 100) + 12_667 })
  })

  it('la voiture aux frais réels : CC recalculée à la main, le plafond de 18 300 € (WLTP, 150 g) puis le quart personnel', () => {
    // CGI, art. 39, 4 : 18 300 € de 50 à 160 g/km (WLTP). Dotation 2025 : 42 000 € sur cinq ans, du 1er février, 330 jours sur
    // 360 : 7 700 €. Hors plafond : 7 700 × 23 700 / 42 000 = 4 345 € ; la part personnelle, le quart du reste : 838,75 €.
    const j = jeuPlante('une voiture particulière')
    expect(Math.round(j.cases.CC * 100)).toBe(434_500 + 83_875)
  })

  it('un virement entre deux comptes bancaires du dossier ne touche aucune case', () => {
    const j = jeuPlante('un mouvement ventilé')
    const lignes = j.k.fec.split('\r\n').filter((l) => l !== '')
    const modele = lignes.find((l) => l.split('\t')[4] === '512000')!.split('\t')
    const ligne = (compte: string, debit: boolean) => {
      const c = [...modele]
      c[0] = 'BQ'; c[2] = 'BQ99999'; c[3] = '20250815'; c[4] = compte; c[5] = 'Banque'; c[6] = ''; c[7] = ''; c[8] = 'VIR-INTERNE'; c[9] = '20250815'
      c[10] = 'Virement entre comptes'; c[11] = debit ? '1500,00' : '0,00'; c[12] = debit ? '0,00' : '1500,00'; c[15] = '20250815'
      return c.join('\t')
    }
    const avec = [...lignes, ligne('512100', true), ligne('512000', false)].join('\r\n') + '\r\n'
    const r = contreCalculer2035(enOctets(avec), j.faits)
    expect(r.cents).toEqual(contreCalculer2035(enOctets(j.k.fec), j.faits).cents)
    expect(confronter(r, j.cases, j.arrondies)).toEqual([])
  })
})
