import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { NATURE_MATERIEL, PLAN, composer, type Composition } from '../test/repetitionTiree'
import { R, anneeDe2025, jourOuvre, annee2026, libelleDeBanque, AMENDE_DE_2026, ASSURANCE, AUTRE_POUR_L_AMENDE, FACTURE_REMISEE_DE_2026, HONORAIRES, JANVIER_2027, PART_D_USAGE_MIXTE_DE_2026, SORTIE_DE_2026, type Annee2026 } from '../../outils/demonstration/annees.mts'
import { PIECES_DE_DECEMBRE } from '../../outils/demonstration/fichiers.mts'
import { FICHIER_DES_BORDEREAUX } from '../../outils/demonstration/bordereaux.mts'
import { banquesDuDossier } from './banqueDuMouvement'
import { affichageDesSources, etatsDesVentesFacturees, RIEN_DE_DEPLIE } from './ecrituresVentesFactureesEcran'
import { dotationDeLExercice } from './amortissements'
import { totauxRemises } from './remiseParLigne'
import { jugerLUsageMixte, type PieceEtSaPart } from './partNonDeductibleVue'
import { SAISIE_DE_SORTIE_VIDE, colonnesDeLaSortie, jugerLaSaisie } from './sortieDImmobilisationVue'
// Aucune part professionnelle de bien dans la démonstration (la table de la préparée 65 n'est pas en base) : leur absence, dite.
import { PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES } from './partProfessionnelleDesBiens'
import { etatDeLaSortieEcrite } from './etatDeLaSortieEcrite'
import { ROLES_DE_LA_SORTIE } from './rolesDeLaSortie'
import { doublonsProbables } from './doublonsProbables'
import { signauxDeLaProposition } from './banqueCabinet'
import { decoderReleve, LIBELLE_SOLDE_COMPTABLE, lireReleveOfxQif } from './releveOfxQif'
import { CONTROLE_DE_L_OFX_PAR_L_ENCHAINEMENT_PREVU, ouvertureDeLOfx } from './controleDeLOfxParLEnchainement'
import { detectColumnMapping, lignesDeDonnees, parseCsv } from './csv'
import { AUCUNE_DECISION, interpreterReleve, partagerParMultiplicite } from './importReleve'
import { decoderLeFichier, decouperLeFichier, separateurPropose, tableauDuFichier } from './contactsImportFichier'
import { importAEnvoyer, lireLesPaiements, type ReglageDesColonnes } from './paiementsAssuranceMaladie'
import { lireLeBordereauDeTeletransmission, type OuvrirLeBordereau, type TacheDeTextePdfJs } from './bordereauDeTeletransmissionLecture'
import { factureDesBordereaux } from './factureAssuranceMaladie'
import { boutonDImportDit, resumeDit, totauxDeLApercu } from './factureAssuranceMaladieVue'
import { ceQueDitLaVue, type HausseDuChiffreDAffaires } from './hausseDuChiffreDAffaires'
import { periodesCouvertes, relireLesControles } from './couvertureRelue'
import { anneeDeMaBanque, libelleDeLaCouverture, sourceDUnCompte } from './analyseDeMaBanque'
import type { LigneBancaire } from './types'
import { MODELE } from '../test/repetitionTiree'

// LES CHIFFRES QUE LE DÉROULÉ DE LA DÉMONSTRATION ANNONCE (DEMO8, 02/12/2026) : outils/demonstration/DEROULE.md est le texte que
// le cabinet suit en séance, en janvier 2027, devant un autre cabinet. Chaque chiffre qu'il annonce et qui se recalcule sans base
// est LU DANS LE TEXTE (jamais recopié ici) puis recalculé par les vrais modules de src/lib, sur les deux années que le script
// joue (outils/demonstration/annees.mts, les mêmes tirages que demonstration.sql : 2025 composée par `composer`, comme le script
// la compose avant de l'écrire ; 2026 telle qu'annee2026 la tire) et sur les fichiers de la partie « en direct ». Une évolution
// d'un moteur qui changerait un chiffre fait tomber ce test avant la séance.
//
// Ce qui ne se recalcule pas sans la base (la 2035 de 2026 et l'estimation des cotisations qui en découle, la tuile des
// anomalies, l'alerte du chiffre d'affaires de 2026, les états « à jour » des ventes de 2026) : le banc de la démonstration
// (outils/captures/demonstration.mjs) les lit dans le même texte et les confronte à l'écran.

// REL-BQ1-Q9 (la n° 56, 327) : le drapeau de la convention lue aux seuls voisins, levé, joué aussi baissé par cet accesseur dans
// « Mon année » (4.3), tant que son code existe (lib/conventionAuxSeulsVoisins.ts).
const drapeau = vi.hoisted(() => ({ leve: true }))
vi.mock('./conventionAuxSeulsVoisins', () => ({ get CONVENTION_AUX_SEULS_VOISINS_PREVUE() { return drapeau.leve } }))
afterEach(() => { drapeau.leve = true })

// Le déroulé écrit l'apostrophe droite ou typographique selon les passages : les deux se lisent comme une.
const apostrophes = (t: string) => t.replaceAll('’', "'")
const DEROULE = apostrophes(readFileSync(new URL('../../outils/demonstration/DEROULE.md', import.meta.url), 'utf8'))
const FICHIERS = new URL('../../outils/demonstration/fichiers/', import.meta.url)
const lire = (nom: string) => new Uint8Array(readFileSync(new URL(nom, FICHIERS)))

/** Ce que le déroulé dit, par une expression : un déroulé qui ne le dit plus fait tomber le test (le chiffre a changé de forme). */
function dit(re: RegExp): RegExpExecArray {
  // Une espace de l'expression vaut tout blanc : le déroulé passe à la ligne où sa largeur le veut.
  const m = new RegExp(apostrophes(re.source).replaceAll(' ', String.raw`\s+`), re.flags).exec(DEROULE)
  if (!m) throw new Error(`DEROULE.md ne dit plus ce que le test cherche : ${re}`)
  // Les groupes lus, leurs blancs ramenés à une espace (un passage à la ligne n'est pas un caractère du chiffre).
  return Object.assign(m.map((g) => g?.replace(/\s+/g, ' ')), { index: m.index, input: m.input }) as RegExpExecArray
}
/** « 4 331,90 » → 433190 ; « 3 803 » → 380300. */
const centimes = (t: string) => Math.round(Number(t.replace(/[\s  ]/g, '').replace(',', '.')) * 100)
const NOMBRES: Readonly<Record<string, number>> = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11 }
const nombre = (t: string) => {
  const n = /^\d+$/.test(t) ? Number(t) : NOMBRES[t.toLowerCase()]
  if (n === undefined) throw new Error(`« ${t} » n'est pas un nombre que le test lit`)
  return n
}
/** « 21/11 » ou « 21/11/2026 » → « 2026-11-21 ». */
const iso = (jj: string, mm: string, aaaa = '2026') => `${aaaa}-${mm}-${jj}`
const jours = (a: string, b: string) => (Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000

let compose2025: Composition
let a26: Annee2026
beforeAll(() => {
  const a25 = anneeDe2025()
  compose2025 = composer(a25)
  a26 = annee2026(a25)
})

describe('l’exercice 2025 du déroulé (3.1, 3.2, 1.7), recalculé sur l’année que le script compose et valide', () => {
  it('la 2035 validée : les recettes AA et le résultat CP que le déroulé annonce', () => {
    const m = dit(/recettes AA ([\d ]+,\d\d) €, résultat CP ([\d ]+,\d\d) €/)
    expect(Math.round((compose2025.cases.get('AA') ?? NaN) * 100)).toBe(centimes(m[1]))
    expect(Math.round((compose2025.cases.get('CP') ?? NaN) * 100)).toBe(centimes(m[2]))
  })

  it('le FEC de 2025 : ses lignes et ses écritures, deux fois annoncées', () => {
    const lignes = compose2025.fec.split('\n').filter((l) => l.trim() !== '')
    const ecritures = new Set(lignes.slice(1).map((l) => { const c = l.split('\t'); return `${c[0]}|${c[2]}` })).size
    for (const m of DEROULE.matchAll(/(\d+) lignes, (\d+) écritures/g)) {
      expect([lignes.length - 1, ecritures], m[0]).toEqual([Number(m[1]), Number(m[2])])
    }
    expect([...DEROULE.matchAll(/(\d+) lignes, (\d+) écritures/g)]).toHaveLength(2)
  })

  it('« Montrer les N sources validées » de 2025 : les sources dont l’écriture est de 2025, toutes validées', () => {
    const n = Number(dit(/« Montrer les (\d+) sources validées »/)[1])
    const etats = etatsDesVentesFacturees({
      // `valider_exercice` passe en base chaque ligne proposée de l'exercice à « validée » : la même bascule, ici en mémoire.
      sources: compose2025.entrees.sourcesEcritures, mode: MODELE.mode, plan: PLAN,
      brouillon: compose2025.brouillon.map((e) => (e.date.startsWith('2025-') && e.statut === 'proposee' ? { ...e, statut: 'validee' as const } : e)),
      banques: banquesDuDossier({ etat: 'sans_objet' }, PLAN), anneesValidees: [2025], ventesParLesFactures: true,
    })
    if (etats.etat !== 'lus') throw new Error(`les états des ventes de 2025 ne se calculent pas : ${JSON.stringify(etats).slice(0, 200)}`)
    const affichage = affichageDesSources(etats.sources, 2025, RIEN_DE_DEPLIE)
    expect(affichage.replis.validee).toEqual({ deLExercice: n, repliees: n })
    expect(affichage.montrees).toEqual([])
  })
})

describe('l’exercice 2026 du déroulé, sur l’année que le script tire (sans base)', () => {
  // La relecture du 19/12/2026 : aucun prélèvement ni virement daté d'un jour où TARGET est fermé (un samedi, un dimanche, le 1er
  // janvier, le Vendredi saint, le lundi de Pâques, le 1er mai, les 25 et 26 décembre) ; la carte et le versement d'espèces, tels quels.
  it('les prélèvements et les virements des deux années et de décembre tombent un jour ouvré (annees.mts, `jourOuvre`)', () => {
    const parLaBanque = [...anneeDe2025().mouvements, ...a26.mouvements, ...a26.decembre].filter((m) => !/^(CB |VERSEMENT ESPECES)/.test(m.libelle))
    expect(parLaBanque.length).toBeGreaterThan(300)
    expect(parLaBanque.filter((m) => jourOuvre(m.date) !== m.date).map((m) => `${m.date} ${m.libelle}`)).toEqual([])
    expect([jourOuvre('2025-01-05'), jourOuvre('2025-04-18'), jourOuvre('2026-04-06'), jourOuvre('2026-12-25'), jourOuvre('2026-05-14')])
      .toEqual(['2025-01-06', '2025-04-22', '2026-04-07', '2026-12-28', '2026-05-14'])
  })
  it('les deux pièces à valider, dont le doublon probable de Hygiène Plus Démo (1.2, 1.6)', () => {
    expect(a26.aValider).toHaveLength(nombre(dit(/les tuiles \((\S+) pièces à valider/)[1]))
    expect(a26.aValider).toHaveLength(nombre(dit(/les (\S+) pièces à valider de 2026/)[1]))
    const m = dit(/le doublon probable \((\S+) pièces de ([^(]+?) du (\d\d)\/(\d\d)\/(\d{4}), ([\d ]+,\d\d) €\)/)
    const toutes = [...a26.pieces, ...a26.aValider]
    // Le module de l'écran (Justificatifs, Vue d'ensemble), sur toutes les pièces de 2026 : une seule paire, celle du déroulé.
    const { paires } = doublonsProbables(toutes, false, null)
    expect(paires).toHaveLength(1)
    const [p] = paires
    expect([p.a, p.b]).toHaveLength(nombre(m[1]))
    for (const x of [p.a, p.b]) {
      expect([x.tiers, x.date_piece, Math.round((x.montant_ttc ?? NaN) * 100)]).toEqual([m[2], iso(m[3], m[4], m[5]), centimes(m[6])])
    }
    // L'une des deux est à valider (la photo du ticket), l'autre validée, sous le nom de fichier que l'introduction cite.
    expect([p.a.statut, p.b.statut].sort()).toEqual(['a_valider', 'validee'])
    const nomCite = dit(/sous un nom fictif qui dit ce qu’elles sont \(« ([^»]+) »/)[1]
    expect([p.a, p.b].find((x) => x.statut === 'validee')?.nom_fichier).toBe(nomCite)
  })

  it('la dotation aux amortissements de 2026 à écrire, l’autre bien sorti en 2026 (1.2, 6.8)', () => {
    const m = dit(/les dotations aux amortissements de 2026 à écrire — (\S+) seule, celle de « ([^»]+) » : la « ([^»]+) », mise au rebut le (\d\d)\/(\d\d)\/(\d{4})/)
    const biens = anneeDe2025().immobilisations
    // DEMO-1210G : le bien sorti en 2026 n'a plus de dotation du 31/12 à écrire (elle est dans l'écriture de sa sortie).
    const sorti = biens.find((b) => R(b.id) === SORTIE_DE_2026.bien)!
    expect(sorti.libelle).toBe(SORTIE_DE_2026.libelle)
    expect(m[3]).toBe(SORTIE_DE_2026.libelle)
    expect(iso(m[4], m[5], m[6])).toBe(SORTIE_DE_2026.date)
    const aEcrire = biens.filter((b) => b !== sorti && dotationDeLExercice(b, 2026) > 0)
    expect(aEcrire).toHaveLength(nombre(m[1]))
    expect(aEcrire.map((b) => b.libelle)).toEqual([m[2]])
  })

  it('le débit de Pharmadémo du 21/11 et sa pièce proposée, avec ses trois signaux (1.3)', () => {
    const m = dit(/ouvrir le débit\s+« (CB PHARMADEMO \d+) » du (\d\d)\/(\d\d)\. La fiche \*\*propose\*\* d’emblée la pièce de (\S+) sous « Pièce proposée », avec ses (\S+)\s+signaux \(même montant, (\S+) jour d’écart/)
    // Le débit que le script laisse à rapprocher : le dernier débit d'une pièce de novembre (script.mts, « achatLaisse »).
    const debit = a26.mouvements.filter((x) => x.date.startsWith('2026-11') && x.classement.type === 'piece').at(-1)!
    expect([debit.libelle, debit.date]).toEqual([m[1], iso(m[2], m[3])])
    if (debit.classement.type !== 'piece') throw new Error('impossible')
    const pieceId = debit.classement.pieceId
    const piece = a26.pieces.find((p) => p.id === pieceId)!
    expect(piece.tiers).toBe(m[4])
    expect(piece.statut).toBe('validee')
    // Les signaux de la fiche (lib/banqueCabinet.ts) : même montant, rien contre ; le jour d'écart et le fournisseur dans le
    // libellé, que le déroulé ajoute.
    const ligne = { date: debit.date, montant: debit.montant, libelle: debit.libelle } as LigneBancaire
    const signaux = signauxDeLaProposition(piece, ligne)
    expect(signaux).toEqual([{ ok: true, texte: 'Même montant, au centime près' }])
    expect(jours(piece.date_piece!, debit.date)).toBe(nombre(m[6]))
    expect(debit.libelle).toContain(libelleDeBanque(piece.tiers!))
    expect(nombre(m[5])).toBe(3)
  })

  it('la facture en retard : son numéro et son échéance (2.1)', () => {
    const m = dit(/la facture \*\*en retard\*\* \(M2026-(\d{4}), échue le\s+(\d\d)\/(\d\d)\/(\d{4})\)/)
    expect(a26.enRetard.facture.date_echeance).toBe(iso(m[2], m[3], m[4]))
    expect(a26.enRetard.paiement).toBeNull()
    // La série du mandataire numérote dans l'ordre où le script valide les factures de 2026 : leur date d'émission.
    const ordre = [...a26.factures].sort((p, q) => p.facture.date_emission.localeCompare(q.facture.date_emission))
    expect(ordre.findIndex((f) => f.facture.id === a26.enRetard.facture.id) + 1).toBe(Number(m[1]))
  })

  it('les 47 encaissements de 2026 du script (1.7) et l’appel Urssaf de février 2027 saisi d’avance (4.4)', () => {
    const n = Number(dit(/Ses\s+(\d+) encaissements de 2026/)[1])
    // Ceux des factures de 2026, et celui de la facture de décembre 2025 restée due, réglée en janvier 2026 (DEMO-DONNEES).
    expect(a26.factures.filter((f) => f.paiement !== null).length + 1).toBe(n)
    expect(Number(dit(/« Montrer les (\d+) sources à jour »/)[1])).toBe(n)
    dit(/l’appel Urssaf de février 2027/)
    const aVenir = a26.cotisations.filter((k) => k.echeance.startsWith('2027-02') && k.organisme === 'urssaf' && k.previsionnel)
    expect(aVenir).toHaveLength(1)
    // Rien n'est versé : NUL, comme l'écran l'écrit, jamais 0 (« 0,00 € » dans la fiche d'un mouvement, « versé » dans « Mon
    // échéancier », écartée du plan de trésorerie ; 04/12/2026).
    expect(aVenir[0].montant_verse).toBeNull()
  })

  it('la facture de décembre 2025 restée due, réglée par le virement de janvier 2026 (1.7, 2.1)', () => {
    const m = dit(/\*\*(M2025-\d{4})\*\* \((\d\d)\/(\d\d)\/(\d{4}), ([\d ]+,\d\d) €\), restée due au\s+31\/12\/2025, est réglée par le crédit « (VIR SEPA RECU \/MOTIF FACTURE M2025-\d{4}) » du (\d\d)\/(\d\d)\/(\d{4})/)
    const d = a26.dueDe2025
    const a25 = anneeDe2025()
    // La seule facture de 2025 sans paiement, et son numéro dans l'ordre où le script valide les factures de 2025 : leur date.
    expect(a25.factures.filter((f) => f.paiement === null).map((f) => f.facture.id)).toEqual([d.facture.facture.id])
    const ordre = [...a25.factures].sort((p, q) => p.facture.date_emission.localeCompare(q.facture.date_emission))
    expect(d.numero).toBe(`M2025-${String(ordre.findIndex((f) => f.facture.id === d.facture.facture.id) + 1).padStart(4, '0')}`)
    expect([d.numero, d.facture.facture.date_emission, Math.round(d.facture.facture.montant_ttc * 100)]).toEqual([m[1], iso(m[2], m[3], m[4]), centimes(m[5])])
    // Son crédit est au relevé de janvier 2026 que le script importe, classé par cet encaissement, à la date et au montant dits.
    const credit = a26.mouvements.filter((x) => x.classement.type === 'encaissements' && x.classement.factureId === d.facture.facture.id)
    expect(credit.map((x) => [x.libelle, x.date, Math.round(x.montant * 100)])).toEqual([[m[6], iso(m[7], m[8], m[9]), centimes(m[5])]])
    expect(d.paiement).toEqual({ moyen: 'virement', date: credit[0].date })
  })

  it('le crédit de la CPAM laissé à associer en novembre : son libellé, sa date, deux jours après sa journée (2.3)', () => {
    const m = dit(/Ouvrir le crédit « (VIR CPAM 751 \d+) » du (\d\d)\/(\d\d) : la fiche propose le paiement de sa journée \(même montant au centime, (\S+) jours après/)
    // Le crédit que le script laisse : le dernier crédit de novembre qui porte des paiements (script.mts, « creditAmLaisse »).
    const credit = a26.mouvements.filter((x) => x.date.startsWith('2026-11') && x.paiementsAm.length > 0).at(-1)!
    expect([credit.libelle, credit.date]).toEqual([m[1], iso(m[2], m[3])])
    const paiements = a26.paiementsAm.filter((p) => credit.paiementsAm.includes(p.id))
    expect(paiements.reduce((s, p) => s + p.montant_centimes, 0)).toBe(Math.round(credit.montant * 100))
    for (const p of paiements) expect(jours(p.date_journee_comptable, credit.date)).toBe(nombre(m[4]))
  })
})

describe('les données ajoutées pour la rencontre (DEMO3, 04/12/2026 : 6.2, 6.3, 1.4)', () => {
  it('la DAS2 de 2026 : le bénéficiaire à déclarer, celui pour mémoire, chaque note payée par un virement de 2026 (6.3)', () => {
    const m = dit(/\*\*à déclarer\*\*,\s+« ([^»]+) », ([\d ]+,\d\d) € \(trois notes d’honoraires de ([\d ]+), (\d+) et (\d+) €[\s\S]*?\*\*pour mémoire\*\*, « ([^»]+) », ([\d ]+,\d\d) €/)
    const parTiers = new Map<string, number[]>()
    for (const p of a26.pieces.filter((x) => x.categorie_id === HONORAIRES.id)) {
      expect(p.statut).toBe('validee')
      // Payée par un virement de 2026 qui la cite (le relevé que le script importe et rapproche).
      const virements = a26.mouvements.filter((x) => x.classement.type === 'piece' && x.classement.pieceId === p.id)
      expect(virements.map((x) => [x.date.slice(0, 4), Math.round(x.montant * 100)])).toEqual([['2026', -Math.round((p.montant_ttc ?? NaN) * 100)]])
      parTiers.set(p.tiers!, [...(parTiers.get(p.tiers!) ?? []), Math.round((p.montant_ttc ?? NaN) * 100)])
    }
    expect([...parTiers.keys()].sort()).toEqual([m[1], m[6]].sort())
    expect(parTiers.get(m[1])).toEqual([m[3], m[4], m[5]].map((x) => centimes(x)))
    expect(parTiers.get(m[1])!.reduce((t, c) => t + c, 0)).toBe(centimes(m[2]))
    expect(parTiers.get(m[6])!.reduce((t, c) => t + c, 0)).toBe(centimes(m[7]))
    // Le seuil du millésime que le déroulé cite : l'un au-dessus, l'autre au-dessous.
    const seuil = centimes(dit(/versements de 2026 », le seuil du millésime \(([\d ]+) €\)/)[1])
    expect([centimes(m[2]) > seuil, centimes(m[7]) > seuil]).toEqual([true, false])
  })

  it('l’amende et les versements à l’assurance-vie, classés en charge (6.2)', () => {
    const m = dit(/l’amende \(« (PRLV ANTAI AMENDE) » du (\d\d)\/(\d\d)\/(\d{4}), (\d+) €, classée sous « ([^»]+) »\), les (\S+)\s+versements à une assurance-vie fictive \(« (PRLV ASS VIE FICTIVE) », (\d+) € le 15 de chaque mois/)
    const amendes = a26.mouvements.filter((x) => x.libelle === m[1])
    expect(amendes.map((x) => [x.date, Math.round(x.montant * 100)])).toEqual([[iso(m[2], m[3], m[4]), -centimes(m[5])]])
    expect(amendes[0].classement).toMatchObject({ type: 'categorie', categorie: { libelle: m[6], id: AUTRE_POUR_L_AMENDE.id } })
    expect(AMENDE_DE_2026.libelle).toBe(m[1])
    const vies = a26.mouvements.filter((x) => x.libelle === m[8])
    expect(vies).toHaveLength(nombre(m[7]))
    for (const v of vies) {
      // Le 15, ou le jour ouvré qui suit (un prélèvement ne se règle ni un samedi ni un dimanche : annees.mts, `jourOuvre`).
      expect([v.date, Math.round(v.montant * 100)]).toEqual([jourOuvre(`${v.date.slice(0, 8)}15`), -centimes(m[9])])
      expect(v.classement).toMatchObject({ type: 'categorie', categorie: { id: ASSURANCE.id } })
    }
  })

  // REL-BQ1 (A), décision du cabinet du 14/12/2026 : un mois « couvert » se revérifie à la lecture (lib/couvertureRelue.ts), le
  // drapeau levé. Le relevé de 2025 que le script compose — mars importé deux fois, juin par un OFX sans contrôle — se chaîne au
  // matin, et chaque contrôle tient encore : « Mon année » du praticien (4.3) ne changerait pas, juin seul resterait non couvert.
  // REL-BQ1-Q9 (la n° 56, 327) : des deux contrôles de mars, sans convention gardée (le script les compose d'avant la n° 55), celui
  // que l'identifiant range second n'a plus de voisin qui le date — son jumeau le précède sans s'y chaîner, avril se chaîne au
  // premier — : il ne couvre plus rien, son jumeau couvre le mois, et les jours couverts ne changent pas. Baissé (la règle de la
  // n° 55), le compte le datait au matin.
  it('« Mon année » du praticien (4.3) : chaque relevé contrôlé de 2025 tient encore à la lecture, juin seul non couvert', () => {
    dit(/juin 2025 est venu par un fichier OFX/)
    const controles = [...compose2025.releve.controles.entries()].map(([id, k]) => ({
      id: String(id), coherent: k.coherent, periode_debut: k.dateInitiale, periode_fin: k.dateFinale,
      solde_initial: k.soldeInitial, solde_final: k.soldeFinal, somme_mouvements: k.sommeMouvements,
    }))
    expect(controles).toHaveLength(12)
    const COUVERTS = [{ debut: '2025-01-01', fin: '2025-05-31' }, { debut: '2025-07-01', fin: '2025-12-31' }]
    const mars = controles.filter((k) => k.periode_debut === '2025-03-01').map((k) => k.id).sort()
    expect(mars).toEqual(['releve-2025-03-bis.csv', 'releve-2025-03.csv'])
    expect(relireLesControles(controles, compose2025.releve.lignes).map((r) => (r.tient ? r.convention : `${r.raison} ${r.controle.id}`)))
      .toEqual(controles.map((k) => (k.id === mars[1] ? `convention_inconnue ${mars[1]}` : 'matin')))
    expect(periodesCouvertes(controles, compose2025.releve.lignes)).toEqual(COUVERTS)
    drapeau.leve = false
    expect(relireLesControles(controles, compose2025.releve.lignes).map((r) => (r.tient ? r.convention : r.raison)))
      .toEqual(Array.from({ length: 12 }, () => 'matin'))
    expect(periodesCouvertes(controles, compose2025.releve.lignes)).toEqual(COUVERTS)
  })

  it('le solde du 31/12/2026, et le relevé de janvier 2027 qui s’y raccorde et porte la remise de chèques (1.4, 6.2)', () => {
    const [, solde] = dit(/31\/12\/2026, ([\d ]+,\d\d) €\) : le contrôle du/)
    const a25 = anneeDe2025()
    const fin = Math.round(a25.soldeOuverture * 100) + [...a25.mouvements, ...a26.mouvements, ...a26.decembre].reduce((t, x) => t + Math.round(x.montant * 100), 0)
    expect(fin).toBe(centimes(solde))
    expect(centimes(dit(/raccordé au solde du 31\/12\/2026,\s+([\d ]+,\d\d) €/)[1])).toBe(fin)
    const csv = new TextDecoder().decode(lire('releve-2027-01.csv')).split('\r\n')
    const eur = (c: number) => (c / 100).toFixed(2).replace('.', ',')
    expect(csv[1]).toBe(`01/01/2027;SOLDE AU 01/01/2027;;${eur(fin)}`)
    const r = dit(/la remise de chèques du (\d\d)\/(\d\d)\/(\d{4}) \(« (REMISE CHEQUES N\s+12) », (\d+) €\)/)
    expect(csv).toContain(`${r[1]}/${r[2]}/${r[3]};${r[4]};;${eur(centimes(r[5]))}`)
    expect(JANVIER_2027.mouvements.filter((x) => x.libelle === r[4])).toHaveLength(1)
  })
})

// LES TROIS FONCTIONS DU 07 AU 10/12/2026, DANS LE DOSSIER (DEMO-1210G, 10/12/2026 ; 6.8) : la facture remisée, la part non
// déductible d'une pièce et la sortie d'un bien, recalculées par les modules des écrans sur ce que le script joue (annees.mts) —
// la 2035 de 2026 et sa concordance, qui demandent la base, se prouvent par preuve.mts et le banc.
describe('les trois fonctions du 07 au 10/12/2026 dans le dossier (6.8)', () => {
  it('la facture remisée : la remise, son motif et le net', () => {
    const m = dit(/\*\*remise ([\d ]+,\d\d) €\*\*, motif « ([^»]+) », figés à la validation ; l’aperçu imprime la quantité et le prix unitaire, la remise, son motif et le net, le total \*\*([\d ]+,\d\d) €\*\*/)
    const F = FACTURE_REMISEE_DE_2026
    expect(centimes(m[1])).toBe(F.ligne.remise_centimes)
    expect(m[2]).toBe(F.ligne.remise_motif)
    expect(centimes(m[3])).toBe(Math.round(totauxRemises([F.ligne], false).montant_ttc * 100))
    expect(dit(/\*\*(M2026-\d{4})\*\* du (\d\d)\/(\d\d)\/(\d{4}), à la\s+même entreprise/).slice(2, 5)).toEqual([F.date.slice(8), F.date.slice(5, 7), F.date.slice(0, 4)])
  })
  it('la part d’usage mixte de la facture d’énergie : déductible et personnelle', () => {
    const m = dit(/\*\*(\d+) %\*\* professionnels : \*\*([\d ]+,\d\d) €\*\* déductibles,\s+\*\*([\d ]+,\d\d) €\*\* personnels/)
    const P = PART_D_USAGE_MIXTE_DE_2026
    const piece = a26.pieces.find((p) => R(p.id) === P.piece)!
    expect(piece.date_piece).toBe(P.date)
    expect(m[1]).toBe(P.pourcentage)
    const part = jugerLUsageMixte({ ...piece, part_personnelle_raison: null, part_personnelle_centimes: null, repas_nombre: null, repas_valeur_domicile_centimes: null, repas_limite_centimes: null, usage_pro_numerateur: null, usage_pro_denominateur: null, part_personnelle_posee_par: null, part_personnelle_posee_le: null } as PieceEtSaPart, P.pourcentage)
    if (!part.ok) throw new Error(part.refus)
    expect([part.deductibleCentimes, part.personnelleCentimes]).toEqual([centimes(m[2]), centimes(m[3])])
  })
  it('la mise au rebut de la table reprise : l’écriture de sa sortie', () => {
    const S = SORTIE_DE_2026
    const bien = anneeDe2025().immobilisations.find((b) => R(b.id) === S.bien)!
    const jugement = jugerLaSaisie(bien, { ...SAISIE_DE_SORTIE_VIDE, nature: S.nature, date: S.date, prix: '0' }, [2025], PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)
    if (!jugement.sortie) throw new Error('la sortie se refuse')
    const sortie = { id: S.id, dossier_id: 'd', immobilisation_id: bien.id, modifiee_le: '2026-12-10T00:00:00Z', ...colonnesDeLaSortie(jugement.sortie, null) }
    const plan = { ...PLAN, ...Object.fromEntries(ROLES_DE_LA_SORTIE.map((r) => [r.role, r.compteDefaut])) }
    const etat = etatDeLaSortieEcrite({ sortie, bien, compteImmobilisation: NATURE_MATERIEL.compte_immobilisation, mode: 'tresorerie', ouverture: '2025-01-01', frontiere: null, aujourdhui: '2026-12-15', plan, lignesDesSorties: [], dotationsDuBien: [] })
    if (etat.etat !== 'a_ecrire') throw new Error(`l'écriture de la sortie : ${etat.etat}`)
    const montant = (compte: string, sens: string) => Math.round(etat.lignes.filter((l) => l.compte === compte && l.sens === sens).reduce((t, l) => t + l.montant, 0) * 100)
    const m = dit(/jusqu’à la veille \(681100, \*\*([\d ]+,\d\d) €\*\*\), l’amortissement repris \(281540, ([\d ]+,\d\d) €\), la valeur nette au \*\*657000\*\*\s+\(\*\*([\d ]+,\d\d) €\*\*\), le bien soldé \(215400, ([\d ]+,\d\d) €\)/)
    expect([montant('681100', 'debit'), montant('281540', 'debit'), montant('657000', 'debit'), montant('215400', 'credit')]).toEqual(m.slice(1, 5).map(centimes))
    expect(dit(/la moins-value à court terme reportée en \*\*CK\*\* \(\*\*([\d ]+,\d\d) €\*\*\)/)[1]).toBe(m[3])
  })
})

describe('les fichiers de la partie « en direct », lus par les modules de l’écran', () => {
  it('le relevé de décembre : « Importer 17 ligne(s) », deux soldes écartés, et réimporté, refusé avant le clic (1.4, 0)', () => {
    const bouton = Number(dit(/« Importer (\d+) lignes »/)[1])
    const m = dit(/« (\d+) lignes importées, (\d+) lignes de solde écartées »/)
    // Réimporté, rien n'entre : depuis la relecture du 12/12/2026 (BanqueTab.tsx, `refusDeLaPart`), l'aperçu le dit avant le clic
    // et « Importer » reste grisé ; la phrase du déroulé est celle de l'écran, au caractère près.
    const refus = dit(/« (Ce relevé semble déjà importé \(mêmes date, libellé et montant\)\.) »/)[1]
    expect(apostrophes(readFileSync(new URL('../pages/dossier/BanqueTab.tsx', import.meta.url), 'utf8'))).toContain(refus)
    // Le chemin d'un CSV dans l'onglet Banque (BanqueTab.tsx, `ImportCsv`) : décodé, découpé, ses colonnes reconnues, interprété.
    const { texte } = decoderReleve(lire('releve-2026-12.csv'))
    const rows = parseCsv(texte)
    const d = detectColumnMapping(rows)
    const { donnees, retirees } = lignesDeDonnees(rows, d.hasHeader, d.ligneEnTete)
    const lu = interpreterReleve(donnees, { colDate: d.colDate, colLibelle: d.colLibelle, hasHeader: d.hasHeader, format: d.format, colMontant: d.colMontant, colDebit: d.colDebit, colCredit: d.colCredit, colSolde: d.colSolde }, AUCUNE_DECISION, retirees, '2099-12-31')
    expect(lu.ecartees).toEqual([])
    expect(lu.operations).toHaveLength(bouton)
    expect(lu.operations).toHaveLength(Number(m[1]))
    expect(lu.soldes).toHaveLength(Number(m[2]))
    const lignes = lu.operations.map((o) => ({ date: o.date, libelle: o.libelle, montant: o.montant }))
    const part = partagerParMultiplicite(lignes, lignes)
    expect(part.dejaPresentes).toBe(bouton)
    expect(part.nouvelles).toHaveLength(0)
    // Ce sont les mouvements de décembre que le script tire, dans l'ordre du relevé.
    expect(lu.operations.map((o) => [o.date, o.libelle, Math.round(o.montant * 100)])).toEqual(a26.decembre.map((x) => [x.date, x.libelle, Math.round(x.montant * 100)]))
  })

  it('les six PDF de décembre et leurs six débits « CB … » au relevé (1.5)', () => {
    const n = nombre(dit(/les (\S+) PDF `fichiers\/facture-\*\.pdf`/)[1])
    expect(PIECES_DE_DECEMBRE).toHaveLength(n)
    const pdf = Object.keys(JSON.parse(readFileSync(new URL('../../outils/demonstration/manifeste.json', import.meta.url), 'utf8')).fichiers as Record<string, string>)
      .filter((f) => /^facture-.*\.pdf$/.test(f))
    expect(pdf.sort()).toEqual(PIECES_DE_DECEMBRE.map((p) => p.fichier).sort())
    const debits = a26.decembre.filter((x) => PIECES_DE_DECEMBRE.some((p) => x.libelle === libelleDeBanque(`CB ${p.fournisseur}`) && Math.round(x.montant * 100) === -Math.round(p.ttc * 100)))
    expect(debits).toHaveLength(nombre(dit(/les (\S+) débits de décembre « CB MEDIFOURNI FICTIF »/)[1]))
    // « Générer les écritures manquantes » ne compte que les pièces validées PAYÉES (DEMO2-Q4) : Pharmadémo seule, puis elle et les six de décembre associées.
    const [un, sept] = [Number(dit(/seule \(« \((\d+)\) »\) tant que les six de décembre ne sont pas validées et associées/)[1]), Number(dit(/avec elles, validées et associées en 5 \(« \((\d+)\) »\)/)[1])]
    expect(un).toBe(1)
    expect(sept).toBe(un + PIECES_DE_DECEMBRE.length)
  })

  it('l’export des paiements de l’assurance maladie : trois agrégats, leurs journées, leurs montants, et le bouton (2.3)', () => {
    const decode = decoderLeFichier(lire('paiements-assurance-maladie-2026-12.csv'), 'cabinet')
    if ('refus' in decode) throw new Error(decode.refus)
    const decoupe = decouperLeFichier(decode.texte, separateurPropose(decode.texte), 'cabinet')
    if ('refus' in decoupe) throw new Error(decoupe.refus)
    const tableau = tableauDuFichier(decoupe.enregistrements, true)
    const col = (nom: string) => tableau.colonnes.indexOf(nom)
    const reglage: ReglageDesColonnes = { parts: [
      { part: 'obligatoire', journee: col('Journée comptable'), montant: col('Part obligatoire'), statut: col('Statut'), regime: col('Régime'), caisse: col('Caisse') },
      { part: 'complementaire', journee: col('Journée comptable'), montant: col('Part complémentaire'), statut: col('Statut'), regime: null, caisse: null },
    ] }
    const imp = importAEnvoyer(lireLesPaiements(tableau.lignes, reglage))
    if (imp === null) throw new Error('l’export ne donne rien à importer')
    const m = dit(/\((\S+) : (\S+) journées de la part obligatoire, (\S+) de la complémentaire, ([\d ]+,\d\d) € au total\)/)
    const obligatoires = imp.paiements.filter((p) => p.part === 'obligatoire')
    expect(imp.paiements).toHaveLength(nombre(m[1]))
    expect(new Set(obligatoires.map((p) => p.date_journee_comptable)).size).toBe(nombre(m[2]))
    expect(imp.paiements.filter((p) => p.part === 'complementaire')).toHaveLength(nombre(m[3]))
    expect(imp.paiements.reduce((s, p) => s + p.montant_centimes, 0)).toBe(centimes(m[4]))
    // Le bouton de la fenêtre (components/PaiementsAssuranceMaladie.tsx), aucun paiement n'étant déjà importé.
    expect(imp.paiements).toHaveLength(Number(dit(/« Importer (\d+) paiements »/)[1]))
    // Les deux crédits de la CPAM de décembre et celui de la mutuelle : date, factures, montant, comme le relevé les porte.
    for (const [re, part] of [
      [/« VIR CPAM 751 (\d{2})(\d{2})(\d{2}) »\*\* du (\d\d)\/(\d\d) \((\S+) factures, ([\d ]+,\d\d) €\)/, 'obligatoire'],
      [/« VIR CPAM 751 (\d{2})(\d{2})(\d{2}) »\*\* du (\d\d)\/(\d\d) \(la part obligatoire du \d\d\/\d\d, (\S+) factures,\s+([\d ]+,\d\d) €\)/, 'obligatoire'],
    ] as const) {
      const c = dit(re)
      const journee = `20${c[1]}-${c[2]}-${c[3]}`
      const p = imp.paiements.find((x) => x.part === part && x.date_journee_comptable === journee)
      expect([p?.nombre_de_factures, p?.montant_centimes], c[0]).toEqual([nombre(c[6]), centimes(c[7])])
      const credit = a26.decembre.find((x) => x.libelle === `VIR CPAM 751 ${c[1]}${c[2]}${c[3]}`)
      expect([credit?.date, Math.round((credit?.montant ?? NaN) * 100)], c[0]).toEqual([iso(c[4], c[5]), centimes(c[7])])
    }
    const mut = dit(/« VIR\s+MUTUELLE FICTIVE TIERS PAYANT » du (\d\d)\/(\d\d) \(([\d ]+,\d\d) €\)\*\* se propose aussi \(même montant, (\S+) jours après/)
    const complementaire = imp.paiements.find((p) => p.part === 'complementaire')!
    const credit = a26.decembre.find((x) => x.libelle === 'VIR MUTUELLE FICTIVE TIERS PAYANT')!
    expect([credit.date, Math.round(credit.montant * 100), complementaire.montant_centimes]).toEqual([iso(mut[1], mut[2]), centimes(mut[3]), centimes(mut[3])])
    expect(jours(complementaire.date_journee_comptable, credit.date)).toBe(nombre(mut[4]))
  })

  it('les bordereaux du facturé : l’aperçu, ses parts, ses trois lignes et le bouton (2.3)', async () => {
    const ouvrir: OuvrirLeBordereau = (octets) => pdfjs.getDocument({ data: octets }) as unknown as TacheDeTextePdfJs
    const lu = await lireLeBordereauDeTeletransmission(new Blob([lire(FICHIER_DES_BORDEREAUX)]), ouvrir)
    if (lu.etat !== 'lu') throw new Error('les bordereaux ne se lisent pas')
    const facture = factureDesBordereaux(lu.bordereaux, { aujourdHui: '2027-01-14', regimesChoisis: [] })
    if (facture.etat !== 'pret') throw new Error('le facturé n’est pas prêt')
    // La phrase de l'aperçu (lib/factureAssuranceMaladieVue.ts) commence par ce que le déroulé cite.
    const apercu = dit(/l’aperçu dit « ([^»]+) »/)[1]
    expect(resumeDit(facture.resume).startsWith(apercu)).toBe(true)
    const m = dit(/part obligatoire ([\d ]+,\d\d) €,\s+part complémentaire ([\d ]+,\d\d) €, \*\*([\d ]+,\d\d) € facturés\*\* — (\S+) lignes/)
    expect([facture.resume.obligatoireCentimes, facture.resume.complementaireCentimes, facture.resume.duCentimes])
      .toEqual([centimes(m[1]), centimes(m[2]), centimes(m[3])])
    expect(totauxDeLApercu(facture.agregats)).toHaveLength(nombre(m[4]))
    // « le facturé, 4 331,90 €, est ce qui a été versé » : le même montant que l'export des paiements.
    expect(facture.resume.duCentimes).toBe(centimes(dit(/le facturé, ([\d ]+,\d\d) €, est ce qui a été versé/)[1]))
    expect(boutonDImportDit(facture.resume.nombreDeLots)).toBe(dit(/« (Importer \d+ lots) »/)[1])
  })
})

describe('l’alerte du chiffre d’affaires avant le 31 décembre (2.4)', () => {
  it('jugée sans seuil atteint, la Vue d’ensemble n’en dit rien : le déroulé ne l’annonce pas « dite »', () => {
    // Le −2,0 % du trimestre vient de la preuve (outils/demonstration/preuve.mts, étape 6, au 15/12/2026) : il se recalcule sur la
    // base seule. Ce qui se lit sans elle : une alerte jugée dont aucun seuil n'est atteint ne se montre pas (`alerteAVoir`), ni
    // phrase, ni « Vue avec le client » — et le déroulé doit le dire tel.
    const jugee = { etat: 'jugee', hausse: false, baisse: false, vue: null } as unknown as HausseDuChiffreDAffaires
    expect(ceQueDitLaVue({ etat: 'lue', hausse: jugee })).toEqual({ genre: 'rien' })
    const paragraphe = dit(/4\. \*\*L’alerte du chiffre d’affaires\*\*[\s\S]+?(?=\n## )/)[0]
    expect(paragraphe).toMatch(/aucun seuil de 5 % atteint/)
    expect(paragraphe).toMatch(/la Vue d'ensemble n'en dit rien, ni phrase ni « Vue avec le client »/)
  })
})

// scen-demonstration#1 et #2 (relecture adverse du 01/01/2027) : le déroulé disait qu'un OFX « ne porte qu'un solde » et « ne se
// contrôle pas », ce que l'enchaînement dément depuis le 20/12/2026 ; et il ne disait pas que le relevé de janvier 2027 ne
// s'importe qu'à partir du jour de ses opérations. Ce qui se recalcule sans base, recalculé sur les fichiers de la séance.
describe('l’OFX de décembre et le relevé de janvier, dits comme l’import les traite (1.4, 4.3, 6.2)', () => {
  const CLIENT = apostrophes(readFileSync(new URL('../../outils/demonstration/DEROULE-CLIENT.md', import.meta.url), 'utf8'))

  it('aucun des deux déroulés ne dit qu’un OFX ne se contrôle pas, tant que l’enchaînement le contrôle', () => {
    expect(CONTROLE_DE_L_OFX_PAR_L_ENCHAINEMENT_PREVU).toBe(true)
    for (const texte of [DEROULE, CLIENT]) {
      const plat = texte.replace(/\s+/g, ' ')
      expect(plat).not.toMatch(/OFX[^.;]{0,120}ne se contrôle (donc )?pas/)
      expect(plat).not.toMatch(/OFX[^.;]{0,40}qui ne porte qu'un solde/)
    }
  })

  it('l’OFX de décembre, enchaîné à novembre, ne se contrôle que jusqu’au 30/12 : le CSV est choisi (1.4)', () => {
    const lu = lireReleveOfxQif(new TextDecoder().decode(lire('releve-2026-12.ofx')))
    if (!lu || lu.refus !== null || !lu.periodeDeLaListe || lu.soldeAnnonce?.nature !== 'comptable') throw new Error('OFX de la séance illisible')
    const ofx = {
      debut: lu.periodeDeLaListe.debut, fin: lu.periodeDeLaListe.fin, serveur: lu.periodeDeLaListe.serveur,
      solde: { date: lu.soldeAnnonce.date, montant: lu.soldeAnnonce.montant },
      operations: lu.lignes.filter((l) => l[1] !== LIBELLE_SOLDE_COMPTABLE).map(([date, , montant]) => ({ date, montant: Number(montant) })),
    }
    const [, ouvertureDeDecembre] = dit(/\(01\/12\/2026, ([\d ]+,\d\d) €/)
    const novembre = { source_fichier: 'releve-2026-11.csv', coherent: true, periode_debut: '2026-11-01', periode_fin: '2026-11-30',
      solde_final: centimes(ouvertureDeDecembre) / 100 }
    const ouverture = ouvertureDeLOfx(ofx, [novembre], 'releve-2026-12.ofx')
    if (ouverture.etat !== 'par_l_enchainement') throw new Error(`attendu enchaîné, rendu ${ouverture.etat}`)
    expect(ouverture.jourNonClos).toBe('2026-12-31')
    expect(ouverture.controle.dateFinale).toBe('2026-12-30')
    dit(/DTSERVER, DTASOF et DTEND au 20261231\), si bien que son contrôle s'arrête au 30\/12/)
    // jour-14#3 (relecture adverse des documents du 01/01/2027) : le déroulé disait décembre « non couvert » dans « Mon année » ;
    // contrôlé jusqu'au 30/12 et enchaîné au relevé de novembre, il s'y dit « jusqu'au 30/12/2026 », l'année incomplète.
    const c = ouverture.controle
    const controles = [
      { id: 'nov', coherent: true, periode_debut: '2026-11-01', periode_fin: '2026-11-30', solde_initial: novembre.solde_final,
        solde_final: novembre.solde_final, somme_mouvements: 0, convention_du_solde: 'matin' as const },
      { id: 'dec', coherent: c.coherent, periode_debut: c.dateInitiale, periode_fin: c.dateFinale, solde_initial: c.soldeInitial,
        solde_final: c.soldeFinal, somme_mouvements: c.sommeMouvements, convention_du_solde: ouverture.convention },
    ]
    const mouvements = ofx.operations.map((o, i) => ({ id: `m${i}`, date: o.date, montant: o.montant }))
    const source = sourceDUnCompte(mouvements, controles, '2027-01-05')
    if (source.etat !== 'lue') throw new Error('« Mon année » sans relevé')
    const annee = anneeDeMaBanque(source, 2026, '2027-01-05')
    const decembre = annee.mois[11]
    expect([decembre.etat, libelleDeLaCouverture(decembre), annee.complete]).toEqual(['en_partie', 'jusqu’au 30/12/2026', false])
    dit(/décembre ne serait couvert que « jusqu'au 30\/12\/2026 » dans « Mon année » du praticien \(section 4\), l'année ne s'y dirait pas couverte en entier/)
    expect(DEROULE.replace(/\s+/g, ' ')).not.toMatch(/resterait « non couvert » dans « Mon année »/)
  })

  it('juin 2025 : un OFX importé sans contrôle, avant la règle de l’enchaînement, qui ne revient pas sur lui (2.4, 4.3)', () => {
    dit(/juin 2025 est venu par un fichier OFX, importé par le script sans contrôle, avant que l'enchaînement ne contrôle un OFX/)
    expect(CLIENT.replace(/\s+/g, ' ')).toMatch(/juin 2025 est venu par un OFX importé sans contrôle, avant que l'enchaînement ne contrôle un OFX/)
  })

  it('le relevé de janvier 2027 ne s’importe qu’à partir du jour de ses opérations, que le déroulé nomme (6.2)', () => {
    const lignes = new TextDecoder().decode(lire('releve-2027-01.csv')).split(/\r?\n/).filter((l) => /^\d\d\/\d\d\/\d{4};/.test(l))
    const operations = lignes.filter((l) => !/;SOLDE AU /.test(l)).map((l) => l.slice(0, 10).split('/').reverse().join('-'))
    const premiere = operations.sort()[0]
    const [j, m, a] = premiere.split('-').reverse()
    dit(new RegExp(`à partir du ${j}/${m}/${a} seulement\\*\\*, après l'import de \`fichiers/releve-2027-01\\.csv\``))
    dit(new RegExp(`une séance tenue avant le ${j}/${m}/${a} saute ce point`))
  })
})
