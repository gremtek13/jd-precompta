import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { banquesDuDossier } from './banqueDuMouvement'
import type { ModeleComptable } from './engagement'
import { analyserEcritures, lignesPourPiece, refusDeLaPartPersonnelle, type CibleComptable, type LigneAGenerer } from './ecritures'
import { PART_NON_DEDUCTIBLE_PREVUE, partAuCentime, partageDeLaPiece } from './partNonDeductible'
import { PARTS_PERSONNELLES_ABSENTES, partageDansLesMoteurs, partsPersonnellesSelon, type PartsPersonnelles } from './partsPersonnellesDesMoteurs'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { AUCUN_PAIEMENT_PAR_LA_CAISSE, paiementsDesPieces, type PaiementDePiece, type PaiementsDesPieces } from './rattachement'
import type { EcritureBrouillon, LigneBancaire, Piece } from './types'
import { NON_VALIDEE } from '../test/ecritures'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../test/modeles'

// LA PART PERSONNELLE D'UNE PIÈCE DANS L'ASSISTANT (conception 64, § 8, point 5). `agent-comptable` est auto-portée : elle
// recopie entre les bornes `── DÉBUT/FIN PARTS PERSONNELLES` le partage d'une pièce (src/lib/partsPersonnellesDesMoteurs.ts,
// src/lib/partNonDeductible.ts) et le refus de src/lib/ecritures.ts, et ses copies de `lignesPourPiece` et `analyserEcritures`
// le lisent. Les gardes de l'analyse la comparent à src/lib les parts ABSENTES (le drapeau baissé : l'assistant d'hier) ;
// celui-ci la compare les parts LUES — un repas, un usage mixte, une note de frais de l'exploitant, une pièce payée sur deux
// exercices ou par deux règlements d'une même date, un avoir, une part qui ne se partage pas, l'engagement —, tient la
// constante jumelle égale au drapeau de l'application, garde la lecture au jeton de l'appelant (`lireLesPartsDuDossier`) et
// qu'aucune colonne de la part ne part encore au modèle, et plante des dérives pour prouver qu'il sait encore échouer.
//
// CE QU'UNE DÉRIVE COÛTERAIT : l'assistant dirait « à régénérer » l'écriture juste d'un repas partagé, ou « rien à signaler »
// sur une écriture restée entière en charge, à un comptable qui n'ira pas vérifier. Toutes les données sont FICTIVES.

function sourceDeployee(): string {
  return readFileSync(new URL('../../supabase/functions/agent-comptable/index.ts', import.meta.url), 'utf8')
}

function executer<T>(code: string, noms: string): T {
  const js = ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  return new Function(`${js}\nreturn { ${noms} }`)() as T
}

function bornes(source: string, nom: string): string {
  const debut = source.indexOf(`// ── DÉBUT ${nom}`)
  const fin = source.indexOf(`// ── FIN ${nom}`)
  expect(debut, `bornes du bloc ${nom} introuvables`).toBeGreaterThan(-1)
  expect(fin).toBeGreaterThan(debut)
  return source.slice(debut, fin)
}

/** Une dérive plantée dans la vraie source : l'ancre doit y être une seule fois (contrôle souple : voir agentComptableBanques). */
function planter(source: string, avant: string, apres: string): string {
  expect.soft(source.split(avant).length - 1, `ancre à planter introuvable ou ambiguë : ${avant}`).toBe(1)
  return source.replace(avant, apres)
}

const LIGNE_DE_LA_CONSTANTE = /^const PART_NON_DEDUCTIBLE_PREVUE = (true|false)$/gm
/** L'état de la constante de l'assistant : une ligne exactement, `true` ou `false`, rien d'autre. */
function constanteDeLaCopie(source: string): boolean {
  const trouvees = [...source.matchAll(LIGNE_DE_LA_CONSTANTE)]
  expect(trouvees.length, 'la constante `PART_NON_DEDUCTIBLE_PREVUE` de l’assistant est introuvable, ambiguë ou d’une autre forme').toBe(1)
  return trouvees[0][1] === 'true'
}
function accordDesDrapeaux(source: string) {
  expect(constanteDeLaCopie(source),
    'la constante `PART_NON_DEDUCTIBLE_PREVUE` de l’assistant et celle de src/lib/partNonDeductible.ts ne sont pas dans le même état : les lever ensemble, après la migration, puis redéployer l’assistant')
    .toBe(PART_NON_DEDUCTIBLE_PREVUE)
}

type LigneDeLaCopie = { date: string; compte: string; sens: string; montant: number; ligne_bancaire_id?: string | null; operation_caisse_id?: string | null }
interface Analyse {
  lignesPourPiece: (p: Piece, c: CibleComptable, a: boolean, paiements: readonly PaiementDePiece[], m: ModeleComptable, b: unknown, parts: PartsPersonnelles) => LigneDeLaCopie[]
  analyserEcritures: (e: EcritureBrouillon[], a: ({ piece: Piece } & CibleComptable)[], assujetti: boolean, paiements: PaiementsDesPieces,
    m: ModeleComptable, f: string | null, exemplaires: ReadonlySet<string>, b: unknown, parts: PartsPersonnelles) =>
    { piecesDesynchronisees: Piece[]; piecesSansContrepartie: string[]; groupesDesequilibres: unknown[] }
  banquesDuDossier: typeof banquesDuDossier
  partsPersonnellesSelon: typeof partsPersonnellesSelon
  partAuCentime: typeof partAuCentime
  partageDeLaPiece: (e: Parameters<typeof partageDeLaPiece>[0]) => unknown
  partageDansLesMoteurs: typeof partageDansLesMoteurs
  refusDeLaPartPersonnelle: typeof refusDeLaPartPersonnelle
  PART_NON_DEDUCTIBLE_PREVUE: boolean
}
// La tranche de l'analyse (celle des gardes de l'analyse et des banques), qui porte le bloc PARTS PERSONNELLES.
const COPIES = new Map<string, Analyse>()
function analyseDe(source: string): Analyse {
  const deja = COPIES.get(source)
  if (deja) return deja
  bornes(source, 'PARTS PERSONNELLES')
  const debut = source.indexOf('// ---- Dupliqué depuis src/lib/ecritures.ts')
  const ancre = source.indexOf('function analyserEcritures(', debut)
  const fin = source.indexOf('\n}\n', ancre)
  expect(debut).toBeGreaterThan(-1)
  expect(source.indexOf('// ── DÉBUT PARTS PERSONNELLES'), 'le bloc PARTS PERSONNELLES est hors de la tranche de l’analyse').toBeGreaterThan(debut)
  expect(fin).toBeGreaterThan(ancre)
  const copie = executer<Analyse>(source.slice(debut, fin + 2), 'lignesPourPiece, analyserEcritures, banquesDuDossier, partsPersonnellesSelon, '
    + 'partAuCentime, partageDeLaPiece, partageDansLesMoteurs, refusDeLaPartPersonnelle, PART_NON_DEDUCTIBLE_PREVUE')
  COPIES.set(source, copie)
  return copie
}

const D = 'd-parts-ia'
const CIBLE: CibleComptable = { compte: '625700', immobilisation: false }
const piece = (o: Partial<Piece> = {}): Piece => ({
  id: 'p1', dossier_id: D, uploaded_by: null, source: 'upload', storage_path: `${D}/fictif.pdf`, nom_fichier: 'fictif.pdf',
  storage_hash: null, date_piece: '2026-03-10', tiers: 'Restaurant fictif', montant_ht: null, montant_tva: null, montant_ttc: 25,
  devise: 'EUR', montant_devise: null, taux_change: null, conversion_source: null, categorie_id: 'c-repas', sous_dossier_id: null,
  type_piece: 'achat', statut: 'validee', confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null,
  lisible_path: null, identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null,
  vente_hors_des_factures: false, created_at: '2026-03-11T09:00:00Z', updated_at: '2026-03-11T09:00:00Z',
  part_personnelle_centimes: null, ...o,
})
const mouvement = (o: Partial<LigneBancaire>): LigneBancaire => ({
  id: 'm-1', dossier_id: D, compte_bancaire_id: 'cb-essai', date: '2026-03-12', libelle: 'MOUVEMENT FICTIF', montant: -25, statut: 'rapprochee',
  piece_id: 'p1', cotisation_id: null, categorie_id: null, taux_tva: null, emprunt_id: null, emprunt_echeance: null, emprunt_interets: null,
  emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null,
  prelevement_personnel: false, source_fichier: null, libelle_brut: null, id_externe: null, created_at: '2026-03-13T08:00:00Z',
  encaissements_de_factures: false, ...o,
})
const releve = (lignes: readonly LigneBancaire[], caisse: Parameters<typeof paiementsDesPieces>[3] = AUCUN_PAIEMENT_PAR_LA_CAISSE): PaiementsDesPieces =>
  paiementsDesPieces(lignes, [], [], caisse)
const lues = (pieces: readonly Piece[]): PartsPersonnelles => partsPersonnellesSelon(pieces, true)!
const modele = (mode: 'tresorerie' | 'engagement'): ModeleComptable =>
  ({ mode, compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT })
const TRESORERIE = modele('tresorerie')
const ENGAGEMENT = modele('engagement')
const BANQUES = banquesDuDossier({ etat: 'sans_objet' }, PLAN_PAR_DEFAUT)

const auBrouillon = (lignes: readonly LigneAGenerer[]): EcritureBrouillon[] => lignes.map((l, i) => ({
  ...NON_VALIDEE, id: `e-${i}`, created_at: '2026-04-01T09:00:00Z', immobilisation_id: null, vehicule_id: null, declaration_tva_id: null,
  cotisation_id: null, encaissement_id: null, facture_id: null, ...l, ligne_bancaire_id: l.ligne_bancaire_id ?? null,
  operation_caisse_id: l.operation_caisse_id ?? null,
}))
const cles = (lignes: readonly LigneDeLaCopie[]) =>
  lignes.map((l) => `${l.date}|${l.compte}|${l.sens}|${Math.round(l.montant * 100)}|${l.ligne_bancaire_id ?? ''}|${l.operation_caisse_id ?? ''}`)

// L'usage mixte : deux tiers professionnels d'une dépense de 300 €, la part personnelle au centime de src/lib.
const USAGE_MIXTE = 30000 - partAuCentime(30000, { numerateur: 2, denominateur: 3 }).centimes

interface Cas { nom: string; piece: Piece; paiements: PaiementsDesPieces; assujetti: boolean }
const CAS: readonly Cas[] = [
  { nom: 'le repas du BOFiP, exonéré', piece: piece({ part_personnelle_centimes: 910 }), paiements: releve([mouvement({})]), assujetti: false },
  { nom: 'un repas d’un assujetti', piece: piece({ montant_ht: 100, montant_tva: 20, montant_ttc: 120, part_personnelle_centimes: 3000 }),
    paiements: releve([mouvement({ montant: -120 })]), assujetti: true },
  { nom: 'un usage mixte', piece: piece({ tiers: 'Fournisseur fictif', montant_ttc: 300, part_personnelle_centimes: USAGE_MIXTE }),
    paiements: releve([mouvement({ montant: -300 })]), assujetti: false },
  { nom: 'un usage mixte d’un assujetti, sans hors taxe lu', piece: piece({ montant_tva: 50, montant_ttc: 300, part_personnelle_centimes: USAGE_MIXTE }),
    paiements: releve([mouvement({ montant: -300 })]), assujetti: true },
  { nom: 'payée sur deux exercices', piece: piece({ date_piece: '2025-12-01', montant_ttc: 100, part_personnelle_centimes: 3333 }),
    paiements: releve([mouvement({ id: 'm-dec', date: '2025-12-20', montant: -40 }), mouvement({ id: 'm-jan', date: '2026-01-10', montant: -60 })]), assujetti: false },
  { nom: 'deux règlements d’une même date, la banque et la caisse', piece: piece({ montant_ht: 100, montant_tva: 20, montant_ttc: 120, part_personnelle_centimes: 4001 }),
    paiements: releve([mouvement({ montant: -70 })], [{ operation_caisse_id: 'oc-1', piece_id: 'p1', date: '2026-03-12', montant: -50 }]), assujetti: true },
  { nom: 'un avoir', piece: piece({ montant_ttc: -30, part_personnelle_centimes: -1000 }), paiements: releve([mouvement({ montant: 30 })]), assujetti: false },
  { nom: 'sans paiement', piece: piece({ part_personnelle_centimes: 910 }), paiements: releve([]), assujetti: false },
  { nom: 'la note de frais de l’exploitant, non remboursée', piece: piece({ type_piece: 'note_frais', part_personnelle_centimes: 910 }), paiements: releve([]), assujetti: false },
  { nom: 'la note de frais de l’exploitant, remboursée en partie', piece: piece({ type_piece: 'note_frais', part_personnelle_centimes: 910 }),
    paiements: releve([mouvement({ id: 'm-remb', date: '2026-03-20', montant: -10 })]), assujetti: false },
  { nom: 'une part qui ne se partage pas', piece: piece({ montant_ht: 100, montant_tva: 19, montant_ttc: 120, part_personnelle_centimes: 3000 }),
    paiements: releve([mouvement({ montant: -120 })]), assujetti: true },
  { nom: 'une part plus grande que la pièce', piece: piece({ part_personnelle_centimes: 2600 }), paiements: releve([mouvement({})]), assujetti: false },
  { nom: 'une pièce sans part', piece: piece({ part_personnelle_centimes: null }), paiements: releve([mouvement({})]), assujetti: false },
]
// Une autre pièce du dossier porte une part : les parts lues ne sont jamais vides.
const AUTRE = piece({ id: 'p-autre', part_personnelle_centimes: 500 })

/** Les brouillons qu'on juge : l'écriture juste (src/lib, les parts lues), celle d'hier (la pièce entière en charge), et la
 *  juste dont la part personnelle est restée au compte de la charge. */
function brouillons(c: Cas, m: ModeleComptable): EcritureBrouillon[][] {
  const juste = lignesPourPiece(D, c.piece, CIBLE, c.assujetti, c.paiements.get(c.piece.id) ?? [], m, BANQUES, lues([c.piece, AUTRE]))
  const hier = lignesPourPiece(D, c.piece, CIBLE, c.assujetti, c.paiements.get(c.piece.id) ?? [], m, BANQUES, PARTS_PERSONNELLES_ABSENTES)
  const enCharge = juste.map((l) => (l.compte === PLAN_PAR_DEFAUT.exploitant && c.piece.type_piece !== 'note_frais' ? { ...l, compte: CIBLE.compte } : l))
  return [juste, hier, enCharge].map(auBrouillon)
}

/** La copie écrit et juge chaque cas comme src/lib, les parts lues et absentes, en trésorerie et en engagement. */
function memesEcritures(copie: Analyse) {
  for (const m of [TRESORERIE, ENGAGEMENT]) {
    for (const c of CAS) {
      const paiements = c.paiements.get(c.piece.id) ?? []
      for (const parts of [lues([c.piece, AUTRE]), PARTS_PERSONNELLES_ABSENTES]) {
        const etiquette = `${c.nom}, ${m.mode}, parts ${parts.etat}`
        const deSrc = lignesPourPiece(D, c.piece, CIBLE, c.assujetti, paiements, m, BANQUES, parts)
        expect(cles(copie.lignesPourPiece(c.piece, CIBLE, c.assujetti, paiements, m, copie.banquesDuDossier({ etat: 'sans_objet' }, PLAN_PAR_DEFAUT), parts)), etiquette)
          .toEqual(cles(deSrc))
        for (const [i, brouillon] of brouillons(c, m).entries()) {
          const a = [{ piece: c.piece, ...CIBLE }]
          const attendu = analyserEcritures(brouillon, a, c.assujetti, c.paiements, m, null, new Set(), BANQUES, parts)
          const ici = copie.analyserEcritures(brouillon, a, c.assujetti, c.paiements, m, null, new Set(),
            copie.banquesDuDossier({ etat: 'sans_objet' }, PLAN_PAR_DEFAUT), parts)
          expect([ici.piecesDesynchronisees.map((p) => p.id), ici.piecesSansContrepartie, ici.groupesDesequilibres.length], `${etiquette}, brouillon ${i}`)
            .toEqual([attendu.piecesDesynchronisees.map((p) => p.id), attendu.piecesSansContrepartie, attendu.groupesDesequilibres.length])
        }
      }
    }
  }
}

/** Le bloc PARTS PERSONNELLES rend ce que rend src/lib, fonction par fonction. */
function memeBloc(copie: Analyse) {
  expect(copie.PART_NON_DEDUCTIBLE_PREVUE).toBe(PART_NON_DEDUCTIBLE_PREVUE)
  const pieces = [piece({ id: 'a', part_personnelle_centimes: 910 }), piece({ id: 'b', part_personnelle_centimes: null }), piece({ id: 'c', part_personnelle_centimes: 0 })]
  for (const prevue of [true, false]) {
    expect(copie.partsPersonnellesSelon(pieces, prevue)).toEqual(partsPersonnellesSelon(pieces, prevue))
    const sansColonne = [...pieces, { id: 'd' } as Piece]
    expect(copie.partsPersonnellesSelon(sansColonne, prevue)).toEqual(partsPersonnellesSelon(sansColonne, prevue))
  }
  for (const centimes of [0, 1, 2500, -2500, 2999, 12001, 99999999]) {
    for (const [n, d] of [[1, 1], [0, 3], [1, 2], [2, 3], [3, 7], [5, 9], [9999, 10000]]) {
      expect(copie.partAuCentime(centimes, { numerateur: n, denominateur: d })).toEqual(partAuCentime(centimes, { numerateur: n, denominateur: d }))
    }
  }
  for (const ttc of [0, 2500, -2500, 12000]) {
    for (const perso of [0, 910, -910, 2500, 2600, 12000]) {
      for (const [ht, tva] of [[null, null], [10000, 2000], [10000, 1900], [12000, 0]] as [number | null, number | null][]) {
        for (const assujettiTva of [true, false]) {
          const entree = { htCentimes: ht, tvaCentimes: tva, ttcCentimes: ttc, personnelleCentimes: perso, assujettiTva }
          expect(copie.partageDeLaPiece(entree)).toEqual(partageDeLaPiece(entree))
        }
      }
    }
  }
  for (const c of CAS) {
    for (const parts of [lues([c.piece, AUTRE]), PARTS_PERSONNELLES_ABSENTES]) {
      for (const assujetti of [true, false]) {
        expect(copie.partageDansLesMoteurs(c.piece, parts, assujetti), c.nom).toEqual(partageDansLesMoteurs(c.piece, parts, assujetti))
        for (const m of [TRESORERIE, ENGAGEMENT]) {
          expect(copie.refusDeLaPartPersonnelle(c.piece, parts, assujetti, m), c.nom).toBe(refusDeLaPartPersonnelle(c.piece, parts, assujetti, m))
        }
      }
    }
  }
  const sansTtc = piece({ montant_ttc: null, part_personnelle_centimes: 100 })
  expect(copie.partageDansLesMoteurs(sansTtc, lues([sansTtc]), false)).toEqual(partageDansLesMoteurs(sansTtc, lues([sansTtc]), false))
}

describe('agent-comptable / la part personnelle d’une pièce (copie déployée)', () => {
  it('la constante de l’assistant est dans l’état du drapeau de l’application', () => {
    accordDesDrapeaux(sourceDeployee())
  })

  it('le bloc PARTS PERSONNELLES rend ce que rend src/lib', () => {
    memeBloc(analyseDe(sourceDeployee()))
  })

  it('écrit et juge une pièce partagée comme src/lib : repas, usage mixte, note de frais, deux exercices, deux règlements, avoir, refus, engagement', () => {
    memesEcritures(analyseDe(sourceDeployee()))
  })

  it('le cas qui compte : le repas écrit partagé est à jour, celui d’hier (entier en charge) est à régénérer, les parts lues', () => {
    const copie = analyseDe(sourceDeployee())
    const [repas] = CAS
    const [juste, hier] = brouillons(repas, TRESORERIE)
    const juger = (b: EcritureBrouillon[], parts: PartsPersonnelles) => copie.analyserEcritures(b, [{ piece: repas.piece, ...CIBLE }], false,
      repas.paiements, TRESORERIE, null, new Set(), copie.banquesDuDossier({ etat: 'sans_objet' }, PLAN_PAR_DEFAUT), parts).piecesDesynchronisees.map((p) => p.id)
    expect(juste.map((e) => [e.compte, e.sens, e.montant])).toEqual([['625700', 'debit', 15.9], ['108000', 'debit', 9.1], ['512000', 'credit', 25]])
    expect(juger(juste, lues([repas.piece]))).toEqual([])
    expect(juger(hier, lues([repas.piece]))).toEqual(['p1'])
    // Les parts absentes (le drapeau baissé) : l'assistant d'hier, qui ne connaît que l'écriture entière.
    expect(juger(hier, PARTS_PERSONNELLES_ABSENTES)).toEqual([])
  })
})

// CE QUE LE MODÈLE REÇOIT D'UNE PIÈCE QUI PORTE UNE PART (PARTNDIA-Q2 (A), conception 64, § 8, point 5) : `lister_pieces` lit les
// cinq colonnes de la part dans ses deux textes, et le modèle n'en reçoit que `part_personnelle` — nulle, « illisible », ou la
// raison, le montant et le nombre de repas ou la fraction ; jamais le barème appliqué (PARTNDIA-Q1 (A)) ni qui l'a posée. La
// constante et le branchement vont ensemble : l'un sans l'autre rougit.
describe('agent-comptable / la part personnelle et le modèle (copie déployée)', () => {
  it('lister_pieces lit la part avec la constante levée, jamais le barème ni l’auteur', () => {
    branchementDuModele(sourceDeployee())
  })

  type Vue = (piece: Record<string, unknown>) => Record<string, unknown>
  const vue = (): Vue => {
    const source = sourceDeployee()
    const debut = source.indexOf('function avecSaPartPersonnelle(')
    const fin = source.indexOf('\n  return "illisible"\n}\n', debut)
    expect(debut).toBeGreaterThan(-1)
    expect(fin).toBeGreaterThan(debut)
    const code = source.slice(debut, fin + '\n  return "illisible"\n}\n'.length)
    return executer<{ avecSaPartPersonnelle: Vue }>(code, 'avecSaPartPersonnelle').avecSaPartPersonnelle
  }
  const sansPart = { part_personnelle_raison: null, part_personnelle_centimes: null, repas_nombre: null, usage_pro_numerateur: null,
    usage_pro_denominateur: null }

  it('le modèle reçoit la raison et des nombres, et aucune colonne brute de la part', () => {
    const avec = vue()
    expect(avec({ date_piece: '2026-03-12', montant_ttc: 40, ...sansPart })).toEqual({ date_piece: '2026-03-12', montant_ttc: 40, part_personnelle: null })
    expect(avec({ montant_ttc: 40, ...sansPart, part_personnelle_raison: 'repas', part_personnelle_centimes: 910, repas_nombre: 1 }))
      .toEqual({ montant_ttc: 40, part_personnelle: { raison: 'repas', montant: 9.1, nombre_de_repas: 1 } })
    expect(avec({ montant_ttc: 60, ...sansPart, part_personnelle_raison: 'usage_mixte', part_personnelle_centimes: 2400,
      usage_pro_numerateur: 60, usage_pro_denominateur: 100 }))
      .toEqual({ montant_ttc: 60, part_personnelle: { raison: 'usage_mixte', montant: 24, part_professionnelle: '60/100' } })
  })

  it('une part que la base n’écrit pas se dit « illisible », jamais devinée', () => {
    const avec = vue()
    for (const piece of [
      { ...sansPart, part_personnelle_raison: 'autre', part_personnelle_centimes: 100 },
      { ...sansPart, part_personnelle_raison: 'repas', part_personnelle_centimes: 910 },
      { ...sansPart, part_personnelle_raison: 'repas', part_personnelle_centimes: 9.1, repas_nombre: 1 },
      { ...sansPart, part_personnelle_raison: 'usage_mixte', part_personnelle_centimes: 2400, usage_pro_numerateur: 100,
        usage_pro_denominateur: 100 },
      { ...sansPart, part_personnelle_centimes: 0 },
      { part_personnelle_raison: null },
    ]) expect(avec(piece).part_personnelle, JSON.stringify(piece)).toBe('illisible')
  })
})

function branchementDuModele(source: string) {
  const debut = source.indexOf('if (nom === "lister_pieces")')
  expect(debut).toBeGreaterThan(-1)
  const outil = source.slice(debut, source.indexOf('\n  if (nom === ', debut + 1))
  const branchee = /part_personnelle/.test(outil)
  if (constanteDeLaCopie(source)) expect(branchee, 'la constante est levée : brancher la part (raison et nombres) dans lister_pieces').toBe(true)
  else expect(branchee).toBe(false)
  expect(outil).not.toMatch(/repas_valeur_domicile|repas_limite|part_personnelle_posee/)
}

// LA LECTURE DES PARTS, AU JETON DE L'APPELANT (`lireLesPartsDuDossier`). Exécutée sur sa vraie source avec le bloc PAGINATION et
// un faux client, la constante réécrite levée AVANT la transpilation.
describe('agent-comptable / la lecture des parts du dossier (copie déployée)', () => {
  type Lue = { id: string; dossier_id: string; part_personnelle_centimes?: unknown }
  interface Faux { appels: string[]; client: unknown }
  const faux = (lignes: readonly Lue[], o: { count?: number | null; error?: string } = {}): Faux => {
    const appels: string[] = []
    const requete = {
      select: (c: string, opt: unknown) => { appels.push(`select ${c} ${JSON.stringify(opt)}`); return requete },
      eq: (c: string, v: string) => { appels.push(`eq ${c} ${v}`); return requete },
      order: (c: string) => { appels.push(`order ${c}`); return requete },
      range: (a: number, b: number) => Promise.resolve(o.error ? { data: null, error: { message: o.error }, count: null }
        : { data: lignes.slice(a, b + 1), error: null, count: o.count === undefined ? lignes.length : o.count }),
    }
    return { appels, client: { from: (t: string) => { appels.push(`from ${t}`); return requete } } }
  }
  type Lire = (appelant: unknown, dossierId: string, pieces: readonly { id: string }[]) => Promise<{ parts: PartsPersonnelles } | { motif: string }>
  const lecture = (levee: boolean): Lire => {
    const source = sourceDeployee()
    constanteDeLaCopie(source)
    const debut = source.indexOf('async function lireLesPartsDuDossier(')
    const fin = source.indexOf('\n}\n', debut)
    expect(debut).toBeGreaterThan(-1)
    const fonction = source.slice(debut, fin + 2)
    const bloc = bornes(source, 'PARTS PERSONNELLES').replace(LIGNE_DE_LA_CONSTANTE, `const PART_NON_DEDUCTIBLE_PREVUE = ${levee}`)
    return executer<{ lireLesPartsDuDossier: Lire }>(`${bornes(source, 'PAGINATION')}\n${bloc}\n${fonction}`, 'lireLesPartsDuDossier').lireLesPartsDuDossier
  }

  it('lit au jeton de l’appelant, jamais par le client du service', () => {
    const source = sourceDeployee()
    const debut = source.indexOf('async function lireLesPartsDuDossier(')
    const corps = source.slice(debut, source.indexOf('\n}\n', debut))
    expect(corps).toContain('appelant.from("pieces").select("id, dossier_id, part_personnelle_centimes"')
    expect(corps).not.toMatch(/\badmin\b/)
  })

  it('baissée, rien ne part et les parts sont absentes', async () => {
    const f = faux([])
    expect(await lecture(false)(f.client, D, [{ id: 'p1' }])).toEqual({ parts: PARTS_PERSONNELLES_ABSENTES })
    expect(f.appels).toEqual([])
  })

  it('levée, les pièces validées du dossier, une part par pièce qui en porte une', async () => {
    const f = faux([{ id: 'p1', dossier_id: D, part_personnelle_centimes: 910 }, { id: 'p2', dossier_id: D, part_personnelle_centimes: null }])
    const r = await lecture(true)(f.client, D, [{ id: 'p1' }, { id: 'p2' }])
    expect(r).toEqual({ parts: { etat: 'lues', parPiece: new Map([['p1', 910]]) } })
    expect(f.appels).toEqual(['from pieces', 'select id, dossier_id, part_personnelle_centimes {"count":"exact"}', `eq dossier_id ${D}`,
      'eq statut validee', 'order id'])
  })

  it('levée, illisible plutôt que deviné : lue en partie, d’un autre dossier, une part qui n’est pas un entier, une pièce manquante, la colonne absente', async () => {
    const lire = lecture(true)
    const ok = { id: 'p1', dossier_id: D, part_personnelle_centimes: 910 }
    for (const [f, pieces] of [
      [faux([ok], { error: 'refusé' }), [{ id: 'p1' }]],
      [faux([ok], { count: 2 }), [{ id: 'p1' }]],
      [faux([ok], { count: null }), [{ id: 'p1' }]],
      [faux([{ ...ok, dossier_id: 'autre' }]), [{ id: 'p1' }]],
      [faux([{ ...ok, part_personnelle_centimes: 9.1 }]), [{ id: 'p1' }]],
      [faux([{ ...ok, part_personnelle_centimes: '910' }]), [{ id: 'p1' }]],
      [faux([ok]), [{ id: 'p1' }, { id: 'p2' }]],
      [faux([{ id: 'p1', dossier_id: D }]), [{ id: 'p1' }]],
    ] as [Faux, { id: string }[]][]) {
      expect(await lire(f.client, D, pieces)).toEqual({ motif: expect.any(String) })
    }
  })
})

describe('le garde-fou de la part personnelle sait encore échouer', () => {
  // Une dérive doit faire échouer une ASSERTION de la comparaison, jamais une erreur d'exécution ni le contrôle d'une ancre.
  const echoue = (f: () => void) => {
    let erreur: unknown = null
    try { f() } catch (e) { erreur = e }
    expect((erreur as Error | null)?.name, `la dérive n'a pas fait échouer une assertion : ${String(erreur)}`).toBe('AssertionError')
    expect(String(erreur), 'une ancre introuvable n’est pas une dérive attrapée').not.toMatch(/introuvable ou ambigu/)
  }

  it('attrape une constante baissée seule', () => {
    const baissee = planter(sourceDeployee(), 'const PART_NON_DEDUCTIBLE_PREVUE = true', 'const PART_NON_DEDUCTIBLE_PREVUE = false')
    echoue(() => accordDesDrapeaux(baissee))
    echoue(() => memeBloc(analyseDe(baissee)))
    echoue(() => branchementDuModele(baissee))
  })

  it('attrape un lister_pieces qui ne lit plus la part, ou qui lit le barème appliqué', () => {
    const colonnes = ', part_personnelle_raison, part_personnelle_centimes, repas_nombre, usage_pro_numerateur, usage_pro_denominateur'
    const source = sourceDeployee()
    echoue(() => branchementDuModele(source.split(colonnes).join('')))
    echoue(() => branchementDuModele(planter(source, `categorie_id${colonnes}", { count`, `categorie_id${colonnes}, repas_limite_centimes", { count`)))
  })

  it('attrape une écriture qui oublie la part personnelle', () => {
    echoue(() => memesEcritures(analyseDe(planter(sourceDeployee(),
      '    if (centimesPersonnels !== 0) lignes.push(ligne(f.date, plan.exploitant, centimesPersonnels / 100))\n', ''))))
  })

  it('attrape une pièce que sa part ne retient plus', () => {
    echoue(() => memesEcritures(analyseDe(planter(sourceDeployee(),
      '  if (refusDeLaPartPersonnelle(piece, partsPersonnelles, assujettiTva, modele) !== null) return []\n', ''))))
  })

  it('attrape une note de frais dont la part n’est plus compensée', () => {
    echoue(() => memesEcritures(analyseDe(planter(sourceDeployee(),
      '  if (!autres.some((l) => l.compte === plan.exploitant)) return [...autres, dirigeant]\n', '  return [...autres, dirigeant]\n'))))
  })

  it('attrape un partage qui arrondit la TVA de la part professionnelle autrement', () => {
    echoue(() => memeBloc(analyseDe(planter(sourceDeployee(), '  const haut = 2n * reste > d\n', '  const haut = 2n * reste >= d\n'))))
  })
})
