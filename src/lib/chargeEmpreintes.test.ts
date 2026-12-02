import { createHash } from 'node:crypto'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { candidatsPieces, candidatsPiecesDesMouvements, planRapprochementAutomatique } from './appariementBanque'
import { beforeAll, describe, expect, it } from 'vitest'
import { recettesDeCaisseDuDossier, recettesPourLesMoteurs } from './recettesDeCaisse'
import { concordance2035 } from './concordance2035'
import { operationsDeCaisseDuDossier, operationsPourLesControles } from './controlesDeLaCaisse'
import type { LectureDesControles } from './controlesAssuranceMaladie'
import { cotisationsComptees } from './cotisationRapprochee'
import { calculerDeclaration2035 } from './declaration2035'
import { analyserEcritures, calculerBalance, ecrituresSansObjet, piecesAComptabiliser } from './ecritures'
import { ecrituresDesVentesPourLa2035, etatsDesVentesFacturees, mouvementsClassesParEncaissements } from './ecrituresVentesFactureesEcran'
import { AUCUNE_PIECE_CITEE } from './facturesSources'
import { CHAMPS_BNC_NON_EXPORTES, formaterFec, numeroterFec } from './fec'
import { dateAParis, formatMoney } from './format'
import { INVENTAIRE_SANS_OBJET } from './inventaireDeLaValidation'
import { paiementsParLaCaisseDuDossier } from './paiementParLaCaisse'
import { partsDuReleve } from './partsDuReleve'
import { pisteAudit } from './pisteAudit'
import { pointsDeLaChecklist } from './pointsDeLaChecklist'
import { prealablesDeValidation } from './prealablesValidation'
import { paiementsDesPieces, piecesPayees } from './rattachement'
import { AUCUNE_SAISIE_2035 } from './saisies2035'
import type { EcritureBrouillon, Piece } from './types'
import { ventesDeLaChecklist } from './ventesDeLaChecklist'
import { SANS_ACOMPTE, ventesFacturees } from './ventesFacturees'
import { ANNEE, BANQUES, CATEGORIES, D, genererAnnee, LECTURE_DES_COMPTES, MODELE, PLAN, type AnneeDeCharge } from '../test/anneeDeCharge'
import { entierTire, tirage } from '../test/encaissementsBatterie'
import { ACCES_SANS_OBJET } from './auteursVentes'
import { bilanDeLExercice } from './bilan'
import { INVENTAIRE_DES_CONTROLES_SANS_OBJET } from './inventaireDesControles'
import { ventesDuReleve } from './mouvementsDesVentes'
import { defautsDeNumerotation } from './validationExercice'

// LES OPTIMISATIONS DU BANC DE CHARGE RENDENT CE QUE RENDAIT LE CODE D'AVANT, À L'OCTET (27/11/2026 ; outils/charge/annee.mts,
// HISTORIQUE.md « LE BANC DE CHARGE D'UNE ANNÉE, AU NIVEAU D'AUJOURD'HUI »). Chaque calcul accéléré — `dateAParis` et
// `formatMoney` (un formateur construit une fois), `ecrituresSansObjet` et `analyserEcritures` (des index au lieu d'un
// parcours par groupe), `etatsDesVentesFacturees` (la composition indexée par source) — et les écrans qui les composent (la
// piste d'audit, la Vue d'ensemble, les préalables de la validation) sont rejoués sur l'année du banc, et leur rendu,
// sérialisé (une `Map` et un `Set` dans l'ordre de leurs entrées), comparé à l'empreinte SHA-256 relevée sur le code
// d'AVANT l'optimisation, au commit 0236b386 : l'ancien code est retiré, son rendu reste. Une empreinte qui change dit qu'un
// résultat a changé — jamais « à mettre à jour » sans comprendre lequel.

function serialiser(x: unknown): string {
  return JSON.stringify(x, (_k, v: unknown) => {
    if (v instanceof Map) return { '§Map': [...v.entries()] }
    if (v instanceof Set) return { '§Set': [...v.values()] }
    if (typeof v === 'number' && !Number.isFinite(v)) return `§${String(v)}`
    if (typeof v === 'function') return '§fonction'
    return v
  })
}
const empreinte = (x: unknown) => createHash('sha256').update(serialiser(x), 'utf8').digest('hex')

// Les empreintes relevées sur le code d'avant (0236b386), l'année du banc au facteur 1.
const ATTENDUES = {
  dateAParis: '670813af5b36685258ad7e00464bf4fbc5970f6b8a7ae38be4d384413393e0c4',
  formatMoney: '808625741997319fb9c80107b597cc294edc3a03e33cf37804c7696dff8fd8a1',
  ecrituresSansObjet: 'c74014ebff6543ae13a9b3aa5fe82da18325dc8b57a97fc6f6d7c7013697663e',
  analyserEcritures: '98d30e2c7eac84a24d5c328e762d399958203915b692d63198cc4d1ba44f83fc',
  // Relevées de nouveau le 02/12/2026 : DEMO2-Q7 (A) fait porter à chaque source les exercices de ses écritures (`annees`), que la
  // section des ventes facturées range par l'exercice choisi. Ce champ retiré du rendu, les trois empreintes d'avant reviennent à
  // l'octet (07fc3950…, a4a35fab…, 7b9840c1…) : ni un état ni un motif n'a changé.
  etatsDesVentes: '08c6e7381c9779816d929a66dbb2a78924aed0518409bc91c4a676fb0afdd151',
  etatsDesVentesAEcrire: '2cf0710fad14199e7744a49adbacad7cf758fa5cdcfcb5ca8707444ccdf4e4bc',
  etatsDesVentesAReecrire: '8abbfc43d99934402661c7ad37fcebbd29efd71c78fb4f2238abf160ca7581f0',
  // Relevée de nouveau le 02/12/2026 : EXPDEMO-Q3 (A) fait dire à une pièce sans empreinte SHA-256 (celles du banc n'en ont pas)
  // « sans empreinte, référence <PieceRef> ». Cette mention retirée du rendu, l'empreinte d'avant revient à l'octet (629321b5…).
  pisteAudit: '88ff2989f61aa5c68289dcb9c4dd5f888c8dc8adc76b83df544af20303ea5bd8',
  // Relevée de nouveau le 27/11/2026 : BOR6T-Q2 (309aae1f) a ajouté le point `bordereaux-deposes`, à zéro sans recherche, à la
  // liste de tous les points. Ce point retiré du rendu, l'empreinte d'avant revient à l'octet (393a216b…) : rien d'autre n'a changé.
  // Et le 28/11/2026 : chaque point qui mène à Pièces ou à Banque porte l'exercice de ses éléments (`exercice`). `exerciceDesDates`
  // rendant toujours rien, l'empreinte d'avant revient à l'octet (1539672b…) : ni un compte ni un libellé n'a changé.
  // Et le 02/12/2026 (relecture à l'écran d'un dossier de santé) : le détail de quatre points de NOE6 nomme le filtre de Banque de
  // ses crédits, et les contrôles rendent le statut des mouvements (`statutsDuReleve`). Les deux retirés du rendu, l'empreinte
  // d'avant revient à l'octet (a2b3110e…).
  checklist: '1086e041b8ddadad36827d937ef2fd9903795533aee8fa33c79c8578267f193b',
  // Relevée de nouveau le 29/11/2026 : BALQ1-Q1 (A) a récrit le message du préalable `ecritures-desequilibrees` (il nomme la
  // correction de la pièce). L'ancien message remis, l'empreinte d'avant revient à l'octet (75e5e77a…) : rien d'autre n'a changé.
  prealables: '2182a3d83f94f272bf65c0a0a6046755a6502a9a3b209a0a75803fdefb584718',
  candidatsPieces: 'd17f190725fcb77be61dafac808fca9fc272f2b5194e1b20c1a401603b3de081',
  planAutomatique: '7848021bda2a831f466150029dd79a722cf5a34507448199ffbdf3de56bd0227',
  // Relevée de nouveau le 02/12/2026 : le centime d'écart se compte en centimes entiers (`aUnCentimePres`), et non plus en
  // virgule flottante. Seules les pièces fictives aux bornes, aux montants à trois décimales (+0,004, +0,0101, +0,015), en
  // sont touchées ; l'empreinte de l'année (candidatsPieces, planAutomatique) n'a pas bougé.
  planAutomatiqueAuxBornes: 'cfc3d30c5a7298dd258578e1bbc44e9893d5602004820e3371b41fcd4bf2a91c',
}

let a: AnneeDeCharge
// Les empreintes de tous les calculs se relèvent ici, une fois, avec l'année générée : dans le test, elles approchaient son délai sous la charge.
let relevees: Record<keyof typeof ATTENDUES, string>
beforeAll(() => {
  a = genererAnnee(1, false)
  relevees = releve()
})

const VALEURS = [0, -0, 0.005, 0.015, 1, -1, 12.34, -12.345, 999.995, 1234.5, -98765.43, 1e9 + 0.01, 0.1 + 0.2, Number.NaN, null]
// Des instants autour des changements d'heure de Paris, du Nouvel An et de minuit UTC.
const INSTANTS = [
  '2026-01-01T00:00:00Z', '2025-12-31T22:59:59Z', '2025-12-31T23:00:00Z', '2026-03-29T00:59:59Z', '2026-03-29T01:00:00Z',
  '2026-10-25T00:59:59Z', '2026-10-25T01:00:00Z', '2026-06-30T21:59:59.999Z', '2026-06-30T22:00:00Z', '2026-12-31T23:30:00+00:00',
  '2026-07-14T12:00:00+02:00', '2024-02-29T23:00:00Z', '2026-05-01',
]

describe('les optimisations du banc de charge rendent le rendu d\'avant', () => {
  it('relève les empreintes', () => {
    // Comparées une à une : l'écart nomme le calcul qui a changé.
    expect(relevees).toEqual(ATTENDUES)
  })
  // La table de la liste de l'onglet Banque (lib/propositionsDuReleve.ts) : les candidates de chaque mouvement, bâties une fois
  // sur l'index, rendent l'empreinte du parcours ligne à ligne — sur l'année, et aux bornes de la tolérance du montant.
  it('la table des candidates de chaque mouvement rend celle du parcours ligne à ligne', () => {
    const libres = a.lignes.filter((l) => l.statut === 'non_rapprochee')
    const paiements = paiementsDesPieces(a.lignes, [], [], paiementsParLaCaisseDuDossier(a.caisseLue, D)!)
    const ventes = ventesFacturees({ dossierId: D, factures: a.factures, lignes: a.lignesDeFacture, encaissements: a.encaissements, parts: a.parts, acomptes: SANS_ACOMPTE, piecesCitees: AUCUNE_PIECE_CITEE })
    const table = candidatsPiecesDesMouvements(libres, a.pieces, piecesPayees(paiements), ventes.sources)
    expect(empreinte(libres.map((l) => table.get(l.id)!.map((p) => p.id)))).toBe(ATTENDUES.candidatsPieces)
    const ECARTS = [-0.03, -0.021, -0.02, -0.011, -0.01, -0.005, 0, 0.004, 0.01, 0.0101, 0.015, 0.02, 0.025]
    const piecesAuxBornes: Piece[] = libres.slice(0, 200).flatMap((l, i) => ECARTS.map((d, j) => ({
      ...a.pieces[(i * 13 + j) % a.pieces.length], id: `borne-${i}-${j}`, date_piece: l.date, facture_id: null,
      montant_ttc: j === 6 && i % 7 === 0 ? null : (j % 2 === 0 ? 1 : -1) * Math.round((Math.abs(l.montant) + d) * 1000) / 1000,
    })))
    const auxBornes = candidatsPiecesDesMouvements(libres.slice(0, 200), piecesAuxBornes, new Set(), new Set())
    expect(libres.slice(0, 200).map((l) => auxBornes.get(l.id)!.map((p) => p.id)))
      .toEqual(libres.slice(0, 200).map((l) => candidatsPieces(l, piecesAuxBornes, new Set(), new Set()).map((p) => p.id)))
  })
})

function releve(): Record<keyof typeof ATTENDUES, string> {
  const brouillon = a.brouillon
  const libres = a.lignes.filter((l) => l.statut === 'non_rapprochee')
  // Aux bornes de la tolérance du montant : pour chaque mouvement, des pièces à quelques centimes près, dans les deux sens,
  // et une sans montant — ce que l'index du lot doit trouver, ou écarter, comme le parcours d'hier.
  const ECARTS = [-0.03, -0.021, -0.02, -0.011, -0.01, -0.005, 0, 0.004, 0.01, 0.0101, 0.015, 0.02, 0.025]
  const piecesAuxBornes: Piece[] = libres.slice(0, 200).flatMap((l, i) => ECARTS.map((d, j) => ({
    ...a.pieces[(i * 13 + j) % a.pieces.length], id: `borne-${i}-${j}`, date_piece: l.date, facture_id: null,
    montant_ttc: j === 6 && i % 7 === 0 ? null : (j % 2 === 0 ? 1 : -1) * Math.round((Math.abs(l.montant) + d) * 1000) / 1000,
  })))
  const paiementsDeLaCaisse = paiementsParLaCaisseDuDossier(a.caisseLue, D)!
  const paiements = paiementsDesPieces(a.lignes, [], [], paiementsDeLaCaisse)
  const ventes = ventesFacturees({ dossierId: D, factures: a.factures, lignes: a.lignesDeFacture, encaissements: a.encaissements, parts: a.parts, acomptes: SANS_ACOMPTE, piecesCitees: AUCUNE_PIECE_CITEE })
  const aComptabiliser = piecesAComptabiliser(a.pieces, CATEGORIES, new Map(), ventes.sources)
  const operationsDeCaisse = operationsPourLesControles(operationsDeCaisseDuDossier(a.caisseLue, D))!
  const etats = (b: readonly EcritureBrouillon[], anneesValidees: number[]) => etatsDesVentesFacturees({
    sources: a.sourcesEcritures, brouillon: b, mode: MODELE.mode, plan: PLAN, banques: BANQUES, anneesValidees, ventesParLesFactures: true,
  })
  // Sans les écritures des ventes : chaque source « à écrire », ses refus jugés.
  const sansLesVentes = brouillon.filter((b) => b.facture_id == null && b.encaissement_id == null && !(b.ligne_bancaire_id && a.lignes.find((l) => l.id === b.ligne_bancaire_id)?.encaissements_de_factures))
  // Une ligne sur trois des écritures d'encaissement déplacée d'un jour : « à réécrire ».
  let n = 0
  const decales = brouillon.map((b) => (b.encaissement_id != null && n++ % 3 === 0 ? { ...b, date: b.date === `${ANNEE}-12-31` ? b.date : `${b.date.slice(0, 8)}${String(Math.min(28, Number(b.date.slice(8)) + 1)).padStart(2, '0')}` } : b))

  const recettesDeCaisse = recettesPourLesMoteurs(recettesDeCaisseDuDossier(a.caisseLue, D, CATEGORIES, false))!
  const parts = partsDuReleve(a.lignes, CATEGORIES, [], false)
  const comptees = cotisationsComptees(a.cotisations, a.lignes, MODELE.mode)
  const pourLa2035 = ecrituresDesVentesPourLa2035({
    dossierId: D, ventesParLesFactures: true, facturesSources: ventes.sources, lecture: { dossierId: D, etat: 'lue', sources: a.sourcesEcritures },
    mode: MODELE.mode, plan: PLAN, banques: BANQUES,
  })
  if (pourLa2035.etat !== 'pret') throw new Error(pourLa2035.etat)
  const declaration = calculerDeclaration2035(ANNEE, a.pieces, CATEGORIES, a.immobilisations, comptees, [], false, paiements, parts, [], PLAN, ventes, pourLa2035.ecritures, recettesDeCaisse, a.libres)
  const concordance = concordance2035(declaration, brouillon, {
    piecesValidees: new Set(a.pieces.map((p) => p.id)), piecesImmobilisees: new Set(a.immobilisations.map((i) => i.piece_id ?? '')),
    mouvementsDesVentesFacturees: mouvementsClassesParEncaissements(a.lignes),
  }, null)
  const lectureDuReleve = { dossierId: D, etat: 'lue' as const, sources: a.sourcesEcritures }
  const luControles: LectureDesControles = {
    etat: 'lus', imports: { lignes: a.importsAm, complete: true, motif: null },
    paiements: { lignes: a.paiementsAm, complete: true, motif: null }, associations: { lignes: a.associationsAm, complete: true, motif: null },
  }
  const facturesEmises = a.factures.map((f) => ({ ...f, emetteur_siret: null, superpdp_invoice_id: null }))

  return {
    dateAParis: empreinte([...INSTANTS, ...a.pieces.map((p) => p.created_at), ...a.encaissements.map((e) => e.cree_le)].map((i) => dateAParis(i))),
    formatMoney: empreinte(VALEURS.map((v) => formatMoney(v))),
    ecrituresSansObjet: empreinte([
      ecrituresSansObjet(brouillon, a.pieces, CATEGORIES, new Map(), null, PLAN, ventes.sources),
      // Une catégorie sans compte, et des pièces retirées du jeu fourni : les motifs et l'artefact de filtrage.
      ecrituresSansObjet(brouillon, a.pieces.slice(200), CATEGORIES.map((c) => (c.code === 'fournitures' ? { ...c, compte_comptable: null } : c)), new Map(), `${ANNEE}-03-31`, PLAN, ventes.sources),
    ]),
    analyserEcritures: empreinte([
      analyserEcritures(brouillon, aComptabiliser, false, paiements, MODELE, null, new Set(), BANQUES),
      analyserEcritures(decales, aComptabiliser.slice(100), false, paiements, MODELE, `${ANNEE}-02-28`, new Set([a.pieces[7].id]), BANQUES),
    ]),
    etatsDesVentes: empreinte(etats(brouillon, [])),
    etatsDesVentesAEcrire: empreinte(etats(sansLesVentes, [])),
    etatsDesVentesAReecrire: empreinte([etats(decales, []), etats(decales, [ANNEE - 1])]),
    pisteAudit: empreinte(pisteAudit(brouillon, a.pieces, a.lignes, [], {
      ouverture: null,
      immobilisations: a.immobilisations, factures: a.pieces, vehicules: [], caisse: operationsDeCaisse, plan: PLAN, banques: BANQUES,
      ventes: { ecritures: a.compositionDesVentes, factures: a.factures, encaissements: a.encaissements, exemplaires: [], transmissions: [], piecesCitees: AUCUNE_PIECE_CITEE },
      ecrituresLibres: a.libres,
    })),
    checklist: empreinte(pointsDeLaChecklist({
      notesDeFrais: { etat: 'sans_objet' as const },
      piecesValidees: a.pieces, piecesAValider: [], cotisations: a.cotisations, lignes: a.lignes, relevesIncoherents: [], controlesReleves: a.controles,
      comptesBancaires: LECTURE_DES_COMPTES, doublonsTexte: [],
      immobilisations: a.immobilisations, natures: [], categories: CATEGORIES, ecritures: brouillon, emprunts: [], ventilations: [],
      ventilationsPartielles: false, reglements: [], reglementsPartiels: false, paiementsPartiels: false, lettragesManuels: [], vehicules: [],
      declarationsTva: [], declarationsPartielles: false, facturesEmises, transmissions: [], jumellesPartielles: false,
      facturesSources: ventes.sources, info: null, infoInconnue: null, anneesCloturees: [], ouverture: null, ouvertureIncomplete: null,
      aNouveaux: [], soldesReportes: [], entreesDeLOuvertureIncompletes: null, ventesFacturees: lectureDuReleve, caisse: a.caisseLue,
      entreesDeLaCaisseIncompletes: null, entreesDeLaRepriseDesBiensIncompletes: null, inventaire: { etat: 'sans_objet' },
      assuranceMaladie: { lu: luControles, releveComplet: true }, bordereauxDeposes: null, ecrituresLibres: ECRITURES_LIBRES_ABSENTES,
    }, {
      assujettiTva: false, periodiciteTva: 'mensuelle', statutTva: null, modele: MODELE, frontiere: null, anneesValidees: [],
      aujourdHui: `${ANNEE}-12-31`, anneeCourante: ANNEE, moisEcoules: 11, premierJourDuMois: `${ANNEE}-12-01`,
      offreAssuranceMaladie: { codeNaf: '86.22C', moduleOuvert: true },
    })),
    candidatsPieces: empreinte(libres.map((l) => candidatsPieces(l, a.pieces, piecesPayees(paiements), ventes.sources).map((p) => p.id))),
    planAutomatique: empreinte(planRapprochementAutomatique(libres, a.pieces, a.cotisations, {
      pieces: piecesPayees(paiements), cotisations: new Set(a.lignes.map((l) => l.cotisation_id).filter((id): id is string => id != null)),
    }, new Map([[libres[3].id, 'réservé']]), ventes.sources)),
    planAutomatiqueAuxBornes: empreinte([
      planRapprochementAutomatique(libres.slice(0, 200), piecesAuxBornes, [], { pieces: new Set(), cotisations: new Set() }, new Map(), new Set()),
      planRapprochementAutomatique(libres.slice(0, 200), piecesAuxBornes, [], { pieces: new Set(piecesAuxBornes.filter((_, i) => i % 5 === 0).map((p) => p.id)), cotisations: new Set() }, new Map(), new Set(), 0),
      libres.slice(0, 200).map((l) => candidatsPieces(l, piecesAuxBornes, new Set(), new Set()).map((p) => p.id)),
    ]),
    prealables: empreinte(prealablesDeValidation({
      notesDeFrais: { etat: 'sans_objet' as const },
      annee: ANNEE, anneeCourante: ANNEE + 1, aujourdHui: `${ANNEE + 1}-01-15`, modele: MODELE, assujettiTva: false, anneesValidees: [],
      lectureIncomplete: null, ecrituresLibres: a.libres, piecesValidees: a.pieces, piecesAValider: [], categories: CATEGORIES, immobilisations: a.immobilisations,
      natures: [], ecritures: brouillon, lignes: a.lignes, ventilations: [], reglements: [], encaissees: [], cotisations: a.cotisations,
      vehicules: [], emprunts: [], aNouveaux: [], soldesReportes: [], declarationsTva: [], periodiciteTva: 'mensuelle',
      controlesReleves: a.controles, comptesBancaires: LECTURE_DES_COMPTES, doublonsTexte: [], facturesEmises, transmissions: [], facturesSources: ventes.sources, piecesCitees: ventes.piecesCitees,
      etatsDesVentes: etats(brouillon, []),
      ventesDeLaChecklist: ventesDeLaChecklist(lectureDuReleve, null), operationsDeCaisse, champsBnc: CHAMPS_BNC_NON_EXPORTES,
      declaration, saisies2035: AUCUNE_SAISIE_2035, inventaire: INVENTAIRE_SANS_OBJET, concordance,
    })),
  }
}

// LE LOT DE CHARGE-Q2 (30/11/2026) : la balance (et le bilan qui la lit), les défauts de la numérotation, l'ordre des lignes du
// FEC, les ventes du relevé et les ventes facturées, accélérés par des index et des listes complétées en place. Leur rendu est
// relevé sur des jeux TIRÉS de l'année du banc — l'ordre de chaque liste mélangé, une part des encaissements, des parts et des
// lignes de facture retirée (ce qui fait naître des ventes écartées), tous les mouvements du relevé lus avec les ventes —, et
// comparé à l'empreinte relevée sur le code d'AVANT ce lot (4f0754d8) : une liste dont l'ordre changerait, ou un index qui
// perdrait un élément, change l'empreinte.
const ATTENDUES_DU_TIRAGE = {
  balance: '7db7aa2c6d2752ae4de94357582a8e40fd1b41a721169ef9a35e13863c90102e',
  bilan: '03e3b38fcab57a675d57b652e4ac5866a6079de32020a427926850451a8c55f5',
  numerotation: '9fffdf7162d2631931bd9c75dd1f7b862ca23dd96720d910bfcae287ce1088e8',
  ventesDuReleve: 'ebaa78d5fcd6bf5aba254e879a5cfaddeaaf3e21f2365bdf8cb2d583238a849d',
  ventesFacturees: 'cf1be73341b41618ab9e4c2ab164128b9cd009e00b3084f172ce2179768aac47',
}

function melange<T>(suivant: () => number, liste: readonly T[]): T[] {
  const copie = [...liste]
  for (let i = copie.length - 1; i > 0; i--) {
    const j = entierTire(suivant, i + 1)
    ;[copie[i], copie[j]] = [copie[j], copie[i]]
  }
  return copie
}
const sansUnePart = <T,>(suivant: () => number, liste: readonly T[], part: number) => liste.filter(() => suivant() >= part)

function releveDuTirage(graine: number): Record<keyof typeof ATTENDUES_DU_TIRAGE, unknown> {
  const t = tirage(graine)
  const brouillon = melange(t, a.brouillon)
  // Plusieurs éléments sous une même clé, que l'année du banc ne porte pas : un avoir pour une facture sur dix, une seconde
  // ligne pour une sur cinq, et un encaissement sur cinq coupé en deux, chacun sa part.
  const avoirs = a.factures.filter(() => t() < 0.1).map((f) => ({ ...f, id: `${f.id}-avoir`, type: 'avoir' as const, facture_origine_id: f.id, numero: `A-${f.numero}` }))
  const lignesEnPlus = [
    ...avoirs.map((f) => ({ ...a.lignesDeFacture[0], facture_id: f.id, prix_unitaire_ht: 10 })),
    ...a.lignesDeFacture.filter(() => t() < 0.2).map((l) => ({ ...l, ordre: 2, prix_unitaire_ht: 5 })),
  ]
  const coupes = a.encaissements.filter(() => t() < 0.2)
  const coupe = new Set(coupes.map((e) => e.id))
  const moitie = (m: number) => Math.round(m * 50) / 100
  const encaissementsCoupes = coupes.flatMap((e) => [{ ...e, montant: moitie(e.montant) }, { ...e, id: `${e.id}-bis`, montant: Math.round((e.montant - moitie(e.montant)) * 100) / 100 }])
  const partsCoupees = encaissementsCoupes.map((e) => ({ ...a.parts.find((p) => p.encaissement_id === e.id.replace('-bis', ''))!, encaissement_id: e.id, montant: e.montant }))
  const encaissements = sansUnePart(t, melange(t, [...a.encaissements.filter((e) => !coupe.has(e.id)), ...encaissementsCoupes]), 0.05)
  const parts = sansUnePart(t, melange(t, [...a.parts.filter((p) => !coupe.has(p.encaissement_id)), ...partsCoupees]), 0.03)
  const lignesDeFacture = sansUnePart(t, melange(t, [...a.lignesDeFacture, ...lignesEnPlus]), 0.02)
  const factures = melange(t, [...a.factures, ...avoirs])
  const sources = {
    ...a.sourcesEcritures, factures, lignes: lignesDeFacture, encaissements, parts, mouvements: melange(t, a.lignes),
  }
  const numerotation = numeroterFec(brouillon, a.pieces, CATEGORIES, [], MODELE, a.lignes, a.compositionDesVentes,
    operationsPourLesControles(operationsDeCaisseDuDossier(a.caisseLue, D))!, CHAMPS_BNC_NON_EXPORTES, a.libres)
  return {
    balance: calculerBalance(brouillon, CATEGORIES, []),
    bilan: bilanDeLExercice({ exercice: ANNEE, ecritures: brouillon, categories: CATEGORIES, reprise: [], reportes: [], anneesValidees: [], pieces: a.pieces, modele: MODELE, aujourdHui: `${ANNEE}-11-07`, inventaire: INVENTAIRE_DES_CONTROLES_SANS_OBJET }),
    numerotation: [defautsDeNumerotation(numerotation), formaterFec(numerotation, new Map(), MODELE.mode)],
    ventesDuReleve: ventesDuReleve(true, D, { dossierId: D, etat: 'lue', sources }, ACCES_SANS_OBJET),
    ventesFacturees: ventesFacturees({ dossierId: D, factures, lignes: lignesDeFacture, encaissements, parts, acomptes: SANS_ACOMPTE, piecesCitees: AUCUNE_PIECE_CITEE }),
  }
}

describe('le lot de CHARGE-Q2 rend, sur des jeux tirés, le rendu d\'avant', () => {
  it('relève les empreintes de quatre tirages', () => {
    const rendus = [20261130, 1, 77, 4242].map(releveDuTirage)
    const relevees = Object.fromEntries(Object.keys(ATTENDUES_DU_TIRAGE)
      .map((cle) => [cle, empreinte(rendus.map((r) => r[cle as keyof typeof ATTENDUES_DU_TIRAGE]))]))
    // Le tirage fait naître des ventes écartées, et le relevé des mouvements classés : sinon l'empreinte ne garderait que le chemin heureux.
    expect(rendus.every((r) => (r.ventesFacturees as ReturnType<typeof ventesFacturees>).ecartees.length > 0)).toBe(true)
    expect(rendus.every((r) => (r.ventesFacturees as ReturnType<typeof ventesFacturees>).documents.some((d) => d.avoirId !== null))).toBe(true)
    expect(rendus.every((r) => {
      const v = r.ventesDuReleve as ReturnType<typeof ventesDuReleve>
      return v.etat === 'lue' && [...v.mouvements.values()].some((m) => m.etat === 'classe')
    })).toBe(true)
    expect(relevees).toEqual(ATTENDUES_DU_TIRAGE)
  })
})
