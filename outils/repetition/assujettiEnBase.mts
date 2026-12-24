// LA RÉPÉTITION EN BASE D'UN DOSSIER ASSUJETTI À LA TVA (MVP-D6, la suite de enBase.mts) — une année 2025 FICTIVE d'un BNC
// redevable de la TVA, au régime réel, en trésorerie, déclarant par trimestre, écrite dans une RÉPLIQUE par les fonctions SQL
// que l'application appelle, sous un chef de cabinet jetable par impersonation, chaque geste composé par le module de l'écran :
// les pièces d'achat avec TVA et leur rapprochement, les recettes du relevé affectées avec leur taux, une à l'unité (la règle
// retenue) puis le LOT des règles de l'onglet Banque (`planAffectationParRegles`, `envoisDuLot`, `affecter_mouvements_bancaires`),
// « Ignorer » et « Toujours ignorer » (la règle, puis les mouvements déjà importés, puis un import qui la suit), la CA3 de
// chaque trimestre calculée par le module (`calculerCa3`) puis enregistrée avec sa liquidation (`enregistrer_declaration_tva`),
// son paiement rapproché (`rapprocher_declaration_tva`), « Générer les écritures », les préalables de Clôture et la
// concordance 2035 / écritures, `valider_exercice`, puis le FEC relu des colonnes figées.
//
// Mode d'emploi, depuis la racine du dépôt :
//
//     node outils/repetition/lancer.mjs --assujetti postgresql://postgres@localhost:<port>/<base>[?host=<socket>]
//
// Comme enBase.mts : l'outil REFUSE une base nommée `postgres` ; il pose en superutilisateur le compte, le cabinet et ses
// modules, puis joue chaque geste sous le chef ; un refus se dit sous son geste et n'arrête rien. Les écritures directes de
// l'écran sur une table (l'« Associer » d'une pièce, la règle retenue, « Ignorer ») partent comme PostgREST les enverrait, sous
// la RLS. Le récit : HISTORIQUE.md, « LA RÉPÉTITION D'UNE ANNÉE, EN BASE » (01/12/2026, seconde entrée).

import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import type {
  ANouveau, Categorie, ControleReleveBancaire, DeclarationTva, EcritureBrouillon, LigneBancaire, Piece, RegleAffectationBancaire,
  SoldeReporte, ExerciceValide,
} from '../../src/lib/types'
import { ANNEE, CATEGORIES, FIN, MODELE, OUVERTURE, PLAN } from '../../src/test/repetitionTiree'
import { banquesDuDossier } from '../../src/lib/banqueDuMouvement'
import { ecritureDuMouvement, refusAffectation } from '../../src/lib/affectationBanque'
import {
  envoisDuLot, justificatifPossible, motifPropose, normaliserPourRegle, planAffectationParRegles, sensDuMouvement,
} from '../../src/lib/reglesAffectation'
import { ignoresParLaRegle, statutPourMouvement } from '../../src/lib/reglesIgnorees'
import type { RegleDeSens } from '../../src/lib/sensDesReglesIgnorees'
import { paiementsDesPieces } from '../../src/lib/rattachement'
import { partsDuReleve } from '../../src/lib/partsDuReleve'
import { restesAReglerDesPieces } from '../../src/lib/controles'
import { AUCUN_CANDIDAT } from '../../src/lib/mouvementsDesVentes'
import { recettesDeCaisseDuDossier, recettesPourLesMoteurs, type CaisseLue } from '../../src/lib/recettesDeCaisse'
import { operationsDeCaisseDuDossier, operationsPourLesControles } from '../../src/lib/controlesDeLaCaisse'
import { SANS_ACOMPTE, ventesFacturees } from '../../src/lib/ventesFacturees'
import { AUCUNE_PIECE_CITEE } from '../../src/lib/facturesSources'
import { ecrituresDesVentesPourLa2035, etatsDesVentesFacturees, mouvementsClassesParEncaissements } from '../../src/lib/ecrituresVentesFactureesEcran'
import { ecrituresAGenerer, piecesAComptabiliser } from '../../src/lib/ecritures'
import { phraseDesPiecesEcritesDepuisLaLecture, piecesEcritesDepuisLaLecture } from '../../src/lib/relectureAvantDEcrire'
import { calculerCa3, creditReporte, declarationPrecedente, periodesDeLAnnee } from '../../src/lib/declarationTva'
import { aPayerDe, ecritureDuPaiementTva, parametresEnregistrement, refusEnregistrement, refusPaiementTva } from '../../src/lib/liquidationTva'
import { calculerDeclaration2035 } from '../../src/lib/declaration2035'
import { arrondirPourFormulaire, valeursDesCases } from '../../src/lib/cases2035'
import { AUCUNE_SAISIE_2035 } from '../../src/lib/saisies2035'
import { concordance2035, SORTIES_ABSENTES_DE_LA_CONCORDANCE } from '../../src/lib/concordance2035'
import { prealablesDeValidation } from '../../src/lib/prealablesValidation'
import { ventesDeLaChecklist } from '../../src/lib/ventesDeLaChecklist'
import { INVENTAIRE_SANS_OBJET } from '../../src/lib/inventaireDeLaValidation'
import { AUCUNE_CONSERVATION } from '../../src/lib/departDuClient'
import { CONDITIONS_DES_SORTIES_SANS_OBJET, SORTIES_SANS_OBJET } from '../../src/lib/sortiesDeLaValidation'
import { ECRITURES_LIBRES_ABSENTES } from '../../src/lib/ecrituresLibresDesExports'
import { formaterFec, numerotationValidee } from '../../src/lib/fec'
import { CHAMPS_BNC_EXPORTES } from '../../src/lib/champsBncExportes'
import { demandeDeValidation, instantane2035 } from '../../src/lib/validationExercice'
import { citationsSansLecture } from '../../src/lib/relevesRetenusParLeRemede'
import { aujourdHuiAParis } from '../../src/lib/format'
import { comptesDesRolesDuPlan, jugerLaCreation, saisieNeuve, type ExercicesValidesLus } from '../../src/lib/ficheDesComptesBancaires'
import { ecritureDuVirementInterne, virementsInternes } from '../../src/lib/virementsInternes'
import type { CompteDuReleve } from '../../src/lib/importParCompte'
import { SORTIES_ABSENTES } from '../../src/lib/sortieDImmobilisation'
import { PARTS_PERSONNELLES_ABSENTES } from '../../src/lib/partsPersonnellesDesMoteurs'
import { VEHICULES_AU_REEL_ABSENTS } from '../../src/lib/vehiculesAuReelDeLa2035'

// ── Les arguments, la base ───────────────────────────────────────────────────────────────────────────────────────────
const adresse = process.argv.slice(2).find((a) => !a.startsWith('--'))
if (!adresse) throw new Error('Donnez l’adresse de la base : postgresql://postgres@localhost:<port>/<base>.')
const nomDeLaBase = new URL(adresse).pathname.replace(/^\//, '')
if (nomDeLaBase === '' || nomDeLaBase === 'postgres') throw new Error(`Base « ${nomDeLaBase} » refusée : l’outil écrit, il ne joue que sur une réplique.`)
const RUN = randomBytes(4).toString('hex')
const CHEF = `${RUN}-0000-4000-9000-000000000001`
const CABINET = `${RUN}-0000-4000-9000-000000000002`
const DOSSIER = `${RUN}-0000-4000-8000-000000002025`
const COMPTE_BANCAIRE = `${RUN}-0000-4000-9000-000000000003`
let compteur = 0
const nouvelId = (genre: number) => `${RUN}-0000-4000-8${String(genre).padStart(3, '0')}-${String(++compteur).padStart(12, '0')}`

function psql(script: string) {
  const r = spawnSync('psql', [adresse!, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'], { input: script, encoding: 'utf8', maxBuffer: 1 << 30 })
  return { sortie: r.stdout, erreurs: r.stderr, code: r.status ?? -1 }
}
function requete(sql: string): string {
  const r = psql(sql)
  if (r.code !== 0) throw new Error(`Requête refusée : ${r.erreurs}\n${sql.slice(0, 400)}`)
  return r.sortie.trim()
}
const lit = (s: string | null) => (s === null ? 'null' : `'${s.replaceAll("'", "''")}'`)
const js = (v: unknown) => `$J$${JSON.stringify(v)}$J$::jsonb`
interface Geste { tag: string; corps: string }
interface Issue { ok: boolean; retour: string; refus: string }
const JETON = (sub: string) => JSON.stringify({ sub, role: 'authenticated' })
function jouer(gestes: readonly Geste[], qui: 'chef' | 'postgres' = 'chef'): Map<string, Issue> {
  const tete = qui === 'chef' ? `set role authenticated;\nselect set_config('request.jwt.claims', ${lit(JETON(CHEF))}, false);\n` : ''
  const corps = gestes.map((g, i) => `do $G$ declare r text; n int; begin\n${g.corps};\nset constraints all immediate;\n`
    + `raise notice 'OK§${i}§%', replace(coalesce(r, ''), E'\\n', ' ');\n`
    + `exception when others then raise notice 'REFUS§${i}§%§%', sqlstate, replace(sqlerrm, E'\\n', ' '); end $G$;`).join('\n')
  const r = psql(`set client_min_messages = notice;\n${tete}${corps}\n`)
  if (r.code !== 0) throw new Error(`Le script ne s'est pas joué : ${r.erreurs.slice(-1500)}`)
  const issues = new Map<string, Issue>()
  for (const ligne of r.erreurs.split('\n')) {
    const m = /NOTICE: {2}(OK|REFUS)§([^§]*)§(.*)$/.exec(ligne)
    if (m) issues.set(gestes[Number(m[2])].tag, m[1] === 'OK' ? { ok: true, retour: m[3], refus: '' } : { ok: false, retour: '', refus: m[3] })
  }
  for (const g of gestes) if (!issues.has(g.tag)) issues.set(g.tag, { ok: false, retour: '', refus: 'aucune issue rendue' })
  return issues
}
const refus: { etape: string; tag: string; refus: string }[] = []
const constats: string[] = []
function bilan(etape: string, issues: Map<string, Issue>) {
  const ko = [...issues].filter(([, i]) => !i.ok)
  for (const [tag, i] of ko) refus.push({ etape, tag, refus: i.refus })
  console.log(`${etape} : ${issues.size - ko.length}/${issues.size} accepté(s)${ko.length ? ` — refus : ${ko.slice(0, 4).map(([t, i]) => `${t} « ${i.refus} »`).join(' ; ')}` : ''}`)
}
const constat = (s: string) => { constats.push(s); console.log(`  · ${s}`) }
/** Ce que l'écran dit avant le clic contre ce que la base répond. */
function confronter(etape: string, ditParLEcran: string | null, i: Issue) {
  if (ditParLEcran !== null && i.ok) constat(`${etape} : l’écran refuse (« ${ditParLEcran} »), la base ACCEPTE`)
  else if (ditParLEcran === null && !i.ok) constat(`${etape} : l’écran n’en dit rien, la base refuse (« ${i.refus} »)`)
  else console.log(`  ${etape} : ${ditParLEcran ? `refusé des deux côtés (« ${i.refus} »)` : 'accepté des deux côtés'}`)
}

// ── L'année fictive, déterministe ───────────────────────────────────────────────────────────────────────────────────
const deux = (n: number) => String(n).padStart(2, '0')
const jour = (m: number, j: number) => `${ANNEE}-${deux(m)}-${deux(j)}`
interface MouvementPrevu { date: string; libelle: string; montant: number; pieceId?: string }
const ACHATS = CATEGORIES.find((k) => k.code === 'achats_fournisseurs')!
const pieces: Piece[] = []
const mouvements: MouvementPrevu[] = []
const piece = (date: string, tiers: string, ht: number, tva: number): Piece => {
  const p = {
    id: nouvelId(1), dossier_id: DOSSIER, source: 'upload', storage_path: `${DOSSIER}/${tiers.replaceAll(' ', '-')}-${date}.pdf`,
    nom_fichier: `${tiers}-${date}.pdf`, storage_hash: randomBytes(32).toString('hex'), date_piece: date, tiers, montant_ht: ht,
    montant_tva: tva, montant_ttc: Math.round((ht + tva) * 100) / 100, devise: 'EUR', categorie_id: ACHATS.id, type_piece: 'achat',
    statut: 'validee', confiance: 'haute', created_at: `${date}T09:00:00Z`,
  } as unknown as Piece
  pieces.push(p)
  return p
}
for (let m = 1; m <= 12; m++) {
  // Des montants qui ne tombent pas juste à 20 % : la TVA de chaque recette s'arrondit au centime, la CA3 et la liquidation
  // doivent solder le 44571 que les écritures portent.
  mouvements.push({ date: jour(m, 10), libelle: `VIR SEPA CLIENT ALPHA FACTURE ${2025000 + m}`, montant: Math.round((1800 + m * 13.37) * 100) / 100 })
  if (m % 3 === 0) mouvements.push({ date: jour(m, 15), libelle: 'VIR SEPA CLIENT BETA REGLEMENT', montant: 960 })
  mouvements.push({ date: jour(m, 28), libelle: 'FRAIS TENUE DE COMPTE', montant: -6.5 })
  const f = piece(jour(m, 5), 'Bureau Plus', 60, 12)
  mouvements.push({ date: jour(m, 7), libelle: 'CB BUREAU PLUS', montant: -72, pieceId: f.id })
  if (m % 3 === 1) {
    const s = piece(jour(m, 2), 'Logiciel SaaS Compta', 100, 20)
    mouvements.push({ date: jour(m, 4), libelle: 'PRLV SAAS COMPTA', montant: -120, pieceId: s.id })
  }
}
// « Ignorer » : un achat annulé et son remboursement, le même jour. « Toujours ignorer » : un prélèvement rejeté et son
// rejet, en février (la règle naît de lui) puis en novembre (l'import la suit).
mouvements.push({ date: jour(4, 18), libelle: 'CB ANNULATION ACHAT MATERIEL', montant: -45 }, { date: jour(4, 18), libelle: 'CB REMBOURSEMENT ANNULATION', montant: 45 })
for (const m of [2, 11]) mouvements.push({ date: jour(m, 20), libelle: 'PRLV REJETE MUTUELLE GAMMA', montant: -30 }, { date: jour(m, 21), libelle: 'RETOUR IMPAYE MUTUELLE GAMMA', montant: 30 })
const lignesDe = (liste: readonly MouvementPrevu[], statut: (m: MouvementPrevu) => string) => liste.map((x) => ({
  id: nouvelId(2), dossier_id: DOSSIER, compte_bancaire_id: COMPTE_BANCAIRE, date: x.date, libelle: x.libelle, montant: x.montant,
  statut: statut(x), source_fichier: `releve-${x.date.slice(0, 7)}.csv`, libelle_brut: x.libelle,
}))

// ── 0. Le cabinet jetable, le dossier assujetti ──────────────────────────────────────────────────────────────────────
// Les catégories communes de la production, par le fichier de la reprise (REPBASE-Q1, idempotent), comme enBase.mts.
requete(`begin;\n${readFileSync(new URL('../../supabase/schema/reprise/categories_communes.sql', import.meta.url), 'utf8')}\ncommit;`)
const categoriesDeLaBase = JSON.parse(requete(`select coalesce(json_agg(c), '[]') from categories c where dossier_id is null`)) as Categorie[]
const cat = (code: string) => categoriesDeLaBase.find((c) => c.code === code)!
for (const p of pieces) p.categorie_id = cat('achats_fournisseurs').id
console.log(`Dossier assujetti ${ANNEE} : ${mouvements.length} mouvements prévus, ${pieces.length} pièces ; exécution ${RUN}.`)
bilan('0. le cabinet jetable', jouer([
  { tag: 'compte', corps: `insert into auth.users (id, email) values ('${CHEF}', 'chef-${RUN}@repetition.invalid')` },
  { tag: 'cabinet', corps: `insert into cabinets (id, nom) values ('${CABINET}', 'Cabinet de répétition ${RUN}')` },
  { tag: 'chef', corps: `insert into cabinet_admins (user_id, cabinet_id, role, email) values ('${CHEF}', '${CABINET}', 'comptable_en_chef', 'chef-${RUN}@repetition.invalid')` },
  { tag: 'modules', corps: `insert into options_des_cabinets (cabinet_id, module, ouverte) select '${CABINET}', m, true from unnest(array['tenue','facturation','assurance_maladie','assistant','facture_electronique','connexion_bancaire','honoraires','espace_client']) m on conflict (cabinet_id, module) do update set ouverte = true` },
], 'postgres'))
const SOLDE_OUVERTURE = 5000
bilan('1. le dossier assujetti', jouer([
  { tag: 'dossier', corps: `insert into dossiers (id, nom, code_naf, libelle_naf) values ('${DOSSIER}', 'ASSUJETTI ${RUN}', '71.12B', 'Ingénierie, études techniques')` },
  { tag: 'statut de TVA', corps: `update dossiers set statut_tva = 'redevable', assujetti_tva = true, tva_periodicite = 'trimestrielle', tva_sur_debits = false, compte_notes_de_frais = '${MODELE.compteNotesDeFrais}' where id = '${DOSSIER}'` },
  { tag: 'compte bancaire', corps: `insert into comptes_bancaires (id, dossier_id, libelle, principal) values ('${COMPTE_BANCAIRE}', '${DOSSIER}', 'Compte courant', true)` },
  { tag: 'balance reprise', corps: `perform enregistrer_a_nouveaux('${DOSSIER}', '${OUVERTURE}', 'balance-${ANNEE - 1}.csv', '${'0'.repeat(56)}${RUN}', ${js([
    { compte: PLAN.banque, compte_origine: '', libelle: 'Banque', sens: 'debit', montant: SOLDE_OUVERTURE },
    { compte: PLAN.exploitant, compte_origine: '', libelle: 'Compte de l’exploitant', sens: 'credit', montant: SOLDE_OUVERTURE },
  ])})` },
]))

// ── La lecture du dossier, en entier, comme les écrans ──────────────────────────────────────────────────────────────
interface Lu {
  pieces: Piece[]; categories: Categorie[]; lignes: LigneBancaire[]; brouillon: EcritureBrouillon[]; aNouveaux: ANouveau[]
  regles: RegleAffectationBancaire[]; reglesIgnorees: RegleDeSens[]; declarations: DeclarationTva[]; controles: ControleReleveBancaire[]
  comptes: { id: string; dossier_id: string; libelle: string; principal: boolean }[]; exercices: ExerciceValide[]
  soldesReportes: SoldeReporte[]
}
function lire(): Lu {
  const t = (table: string, filtre = `dossier_id = '${DOSSIER}'`, ordre = 'id') => `'${table}', (select coalesce(json_agg(x order by ${ordre}), '[]') from ${table} x where ${filtre})`
  const o = JSON.parse(requete(`select json_build_object(${[
    t('pieces'), t('categories', `dossier_id = '${DOSSIER}' or dossier_id is null`), t('lignes_bancaires', undefined, 'date, id'), t('ecritures_brouillon'),
    t('a_nouveaux'), t('regles_affectation_bancaire'), t('regles_bancaires_ignorees'), t('declarations_tva', undefined, 'periode_debut'),
    t('controles_releves_bancaires'), t('comptes_bancaires'), t('exercices_valides', undefined, 'annee'), t('soldes_reportes'),
  ].join(', ')})`)) as Record<string, unknown[]>
  return {
    pieces: o.pieces as Piece[], categories: o.categories as Categorie[], lignes: o.lignes_bancaires as LigneBancaire[],
    brouillon: o.ecritures_brouillon as EcritureBrouillon[], aNouveaux: o.a_nouveaux as ANouveau[], regles: o.regles_affectation_bancaire as RegleAffectationBancaire[],
    reglesIgnorees: o.regles_bancaires_ignorees as RegleDeSens[], declarations: o.declarations_tva as DeclarationTva[],
    controles: o.controles_releves_bancaires as ControleReleveBancaire[], comptes: o.comptes_bancaires as Lu['comptes'],
    exercices: o.exercices_valides as ExerciceValide[], soldesReportes: o.soldes_reportes as SoldeReporte[],
  }
}
const caisseVide: CaisseLue = { dossierId: DOSSIER, enBase: true, lignes: [], complete: true, motif: null }
function moteurs(lu: Lu) {
  const banques = banquesDuDossier({ etat: 'lus', comptes: lu.comptes as never }, PLAN)
  const paiements = paiementsDesPieces(lu.lignes, [], [], [])
  const ventes = ventesFacturees({ piecesCitees: AUCUNE_PIECE_CITEE, dossierId: DOSSIER, factures: [], lignes: [], encaissements: [], parts: [], acomptes: SANS_ACOMPTE })
  const recettesDeCaisse = recettesPourLesMoteurs(recettesDeCaisseDuDossier(caisseVide, DOSSIER, lu.categories, true))!
  const operationsDeCaisse = operationsPourLesControles(operationsDeCaisseDuDossier(caisseVide, DOSSIER))!
  return { banques, paiements, ventes, recettesDeCaisse, operationsDeCaisse, parts: partsDuReleve(lu.lignes, lu.categories, [], true) }
}
/** Le lot de l'onglet Banque : le plan des règles, les mouvements qui ont peut-être leur justificatif écartés. */
function planDuLot(lu: Lu) {
  const m = moteurs(lu)
  const justificatifs = {
    pieces: lu.pieces, piecesRapprochees: new Set(lu.lignes.flatMap((l) => (l.piece_id ? [l.piece_id] : []))), restesARegler: restesAReglerDesPieces(lu.pieces, m.paiements),
    paiements: m.paiements, cotisations: [], cotisationsRapprochees: new Set<string>(), ventes: AUCUN_CANDIDAT, facturesSources: m.ventes.sources,
  }
  // Un dossier qui n'a pas basculé, sans caisse ni second compte : aucun mouvement hors des lots.
  return { m, plan: planAffectationParRegles(lu.lignes, lu.regles, lu.categories, true, (l) => justificatifPossible(l, justificatifs), new Map()) }
}

// ── 2. Le relevé de janvier à octobre, les pièces, leur rapprochement ───────────────────────────────────────────────
const avantNovembre = mouvements.filter((x) => x.date < jour(11, 1))
const importer = (liste: readonly MouvementPrevu[], regles: readonly RegleDeSens[], tag: string) => {
  const lignes = lignesDe(liste, (x) => statutPourMouvement({ libelle: x.libelle, montant: x.montant } as never, regles))
  const issue = jouer([{ tag, corps: `insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier, libelle_brut) select * from json_to_recordset(${js(lignes)}::json) as x(id uuid, dossier_id uuid, compte_bancaire_id uuid, date date, libelle text, montant numeric, statut text, source_fichier text, libelle_brut text)` }])
  return { lignes, issue }
}
const premierImport = importer(avantNovembre, [], 'import de janvier à octobre')
bilan('2a. le relevé de janvier à octobre', premierImport.issue)
const COLONNES_PIECE = 'id, dossier_id, uploaded_by, source, storage_path, nom_fichier, storage_hash, date_piece, tiers, montant_ht, montant_tva, montant_ttc, devise, categorie_id, type_piece, statut, confiance, created_at'
bilan('2b. les pièces d’achat avec TVA', jouer([{ tag: 'pièces', corps: `insert into pieces (${COLONNES_PIECE}) select ${COLONNES_PIECE} from json_populate_recordset(null::pieces, ${js(pieces.map((p) => ({ ...p, uploaded_by: CHEF })))}::json)` }]))
// « Associer » de la fiche d'un mouvement : la mise à jour directe sur un mouvement encore à traiter, sa ligne relue.
const ligneDe = (lu: Lu, date: string, libelle: string) => lu.lignes.find((l) => l.date === date && l.libelle === libelle)!
{
  const lu = lire()
  bilan('2c. « Associer » les pièces payées', jouer(mouvements.filter((x) => x.pieceId && x.date < jour(11, 1)).map((x) => {
    const l = ligneDe(lu, x.date, x.libelle)
    return { tag: `${x.date} ${x.libelle}`, corps: `update lignes_bancaires set statut = 'rapprochee', piece_id = '${x.pieceId}' where id = '${l.id}' and statut = 'non_rapprochee' returning id into r; if r is null then raise exception 'aucune ligne'; end if` }
  })))
}

// ── 3. L'affectation à l'unité, la règle retenue, puis le lot des règles ─────────────────────────────────────────────
/** `affecter` de BanqueTab : le refus du module, l'affectation par sa fonction, puis la règle retenue (l'upsert sur sa clé). */
function affecterALUnite(lu: Lu, l: LigneBancaire, code: string, taux: number | null): Geste {
  const k = lu.categories.find((c) => c.code === code && c.dossier_id === null)!
  const dit = refusAffectation(l, k, true, taux)
  if (dit) constat(`l’écran refuse d’affecter ${l.libelle} : ${dit}`)
  const motif = motifPropose(l, lu.lignes)
  const regle = motif === null ? '' : `; insert into regles_affectation_bancaire (dossier_id, motif, sens, categorie_id, taux_tva) values ('${DOSSIER}', ${lit(normaliserPourRegle(motif))}, '${sensDuMouvement(l)}', '${k.id}', ${taux ?? 'null'}) on conflict (dossier_id, motif, sens) do update set categorie_id = excluded.categorie_id, taux_tva = excluded.taux_tva; r := ${lit(motif)}`
  return { tag: `${l.date} ${l.libelle}`, corps: `perform affecter_mouvement_bancaire('${l.id}', '${k.id}', ${js(ecritureDuMouvement(l, k.compte_comptable!, taux, PLAN))}, ${taux ?? 'null'})${regle}` }
}
{
  const lu = lire()
  const unite = jouer([
    affecterALUnite(lu, ligneDe(lu, jour(1, 10), 'VIR SEPA CLIENT ALPHA FACTURE 2025001'), 'ventes_prestations', 20),
    affecterALUnite(lu, ligneDe(lu, jour(3, 15), 'VIR SEPA CLIENT BETA REGLEMENT'), 'ventes_prestations', 20),
    affecterALUnite(lu, ligneDe(lu, jour(1, 28), 'FRAIS TENUE DE COMPTE'), 'frais_bancaires', null),
  ])
  bilan('3a. l’affectation à l’unité et la règle retenue', unite)
  console.log(`  motifs retenus : ${[...unite.values()].map((i) => i.retour).join(', ')}`)
  // Une recette d'un dossier assujetti sans taux : l'écran la refuse avant le clic, la base aussi.
  const alpha2 = ligneDe(lu, jour(2, 10), 'VIR SEPA CLIENT ALPHA FACTURE 2025002')
  const k = lu.categories.find((c) => c.code === 'ventes_prestations' && c.dossier_id === null)!
  confronter('3b. une recette sans taux', refusAffectation(alpha2, k, true, null),
    jouer([{ tag: 't', corps: `begin perform affecter_mouvement_bancaire('${alpha2.id}', '${k.id}', ${js(ecritureDuMouvement(alpha2, k.compte_comptable!, null, PLAN))}, null); raise exception using errcode = 'P0003', message = 'ACCEPTÉ'; exception when sqlstate 'P0003' then null; end` }]).get('t')!)
}
function jouerLeLot(etape: string) {
  const lu = lire()
  const { plan } = planDuLot(lu)
  console.log(`${etape} : ${plan.propositions.length} proposition(s), ${plan.aRapprocher.length} à rapprocher, ${plan.refus.length} refus, ${plan.conflits.length} conflit(s)`
    + `${plan.aRapprocher.length ? ` — à rapprocher : ${plan.aRapprocher.map((r) => `${r.ligne.date} ${r.ligne.libelle} (${r.raison})`).join(' ; ')}` : ''}`
    + `${plan.refus.length ? ` — refus : ${plan.refus.map((r) => `${r.ligne.libelle} (${r.raison})`).join(' ; ')}` : ''}`)
  const lot = envoisDuLot(plan.propositions, PLAN, banquesDuDossier({ etat: 'lus', comptes: lu.comptes as never }, PLAN))
  if ('refus' in lot) { constat(`${etape} : le lot se refuse à l’écran : ${lot.refus}`); return }
  bilan(`${etape} (affecter_mouvements_bancaires)`, jouer(lot.envois.map((envoi, i) => ({ tag: `envoi ${i}`, corps: `perform affecter_mouvements_bancaires(${js(envoi)})` }))))
}
jouerLeLot('3c. le lot des règles')

// ── 4. « Ignorer » et « Toujours ignorer » ──────────────────────────────────────────────────────────────────────────
{
  const lu = lire()
  bilan('4a. « Ignorer » (l’achat annulé et son remboursement)', jouer(['CB ANNULATION ACHAT MATERIEL', 'CB REMBOURSEMENT ANNULATION'].map((lib) => {
    const l = ligneDe(lu, jour(4, 18), lib)
    return { tag: lib, corps: `update lignes_bancaires set statut = 'ignoree', piece_id = null where id = '${l.id}' and statut = 'non_rapprochee' returning id into r; if r is null then raise exception 'aucune ligne ignorée'; end if` }
  })))
  // La règle naît de chaque mouvement de février, dans son sens ; puis les mouvements déjà importés qu'elle reconnaît.
  const gestes: Geste[] = []
  for (const lib of ['PRLV REJETE MUTUELLE GAMMA', 'RETOUR IMPAYE MUTUELLE GAMMA']) {
    const l = lu.lignes.find((x) => x.libelle === lib && x.date.startsWith(`${ANNEE}-02`))!
    const motif = normaliserPourRegle(motifPropose(l, lu.lignes) ?? lib)
    const sens = sensDuMouvement(l)!
    const { aIgnorer } = ignoresParLaRegle(lu.lignes, { motif, sens }, new Map())
    gestes.push({ tag: `${lib} (« ${motif} », ${sens})`, corps: `insert into regles_bancaires_ignorees (dossier_id, motif, sens) values ('${DOSSIER}', ${lit(motif)}, '${sens}'); `
      + `update lignes_bancaires set statut = 'ignoree', piece_id = null where id in (${aIgnorer.map((x) => `'${x.id}'`).join(',') || 'null'}) and statut = 'non_rapprochee'; get diagnostics n = row_count; r := n::text || ' / ${aIgnorer.length}'` })
  }
  const issues = jouer(gestes)
  bilan('4b. « Toujours ignorer » (la règle, puis les mouvements reconnus)', issues)
  console.log(`  mouvements ignorés / visés : ${[...issues].map(([t, i]) => `${t} ${i.retour}`).join(' ; ')}`)
  // Un mouvement ignoré ne s'affecte pas : l'écran le dit-il avant le clic ?
  const ignore = lire().lignes.find((x) => x.statut === 'ignoree')!
  const k = lu.categories.find((c) => c.code === 'autre' && c.dossier_id === null)!
  confronter('4c. affecter un mouvement ignoré', refusAffectation(ignore, k, true, null),
    jouer([{ tag: 't', corps: `begin perform affecter_mouvement_bancaire('${ignore.id}', '${k.id}', ${js(ecritureDuMouvement(ignore, k.compte_comptable!, null, PLAN))}, null); raise exception using errcode = 'P0003', message = 'ACCEPTÉ'; exception when sqlstate 'P0003' then null; end` }]).get('t')!)
}

// ── 5. Novembre et décembre : l'import suit les règles « toujours ignorer », puis le lot ─────────────────────────────
{
  const regles = lire().reglesIgnorees
  const second = importer(mouvements.filter((x) => x.date >= jour(11, 1)), regles, 'import de novembre et décembre')
  bilan('5a. le relevé de novembre et décembre', second.issue)
  console.log(`  ignorés à l’import : ${second.lignes.filter((l) => l.statut === 'ignoree').map((l) => `${l.date} ${l.libelle}`).join(', ') || 'aucun'}`)
  const lu = lire()
  bilan('5b. « Associer » les pièces de novembre et décembre', jouer(mouvements.filter((x) => x.pieceId && x.date >= jour(11, 1)).map((x) => {
    const l = ligneDe(lu, x.date, x.libelle)
    return { tag: `${x.date} ${x.libelle}`, corps: `update lignes_bancaires set statut = 'rapprochee', piece_id = '${x.pieceId}' where id = '${l.id}' and statut = 'non_rapprochee' returning id into r; if r is null then raise exception 'aucune ligne'; end if` }
  })))
  jouerLeLot('5c. le lot des règles')
}

// ── 6. « Générer les écritures » des pièces ─────────────────────────────────────────────────────────────────────────
{
  const lu = lire()
  const m = moteurs(lu)
  const generation = ecrituresAGenerer(DOSSIER, piecesAComptabiliser(lu.pieces.filter((p) => p.statut === 'validee'), lu.categories, new Map(), m.ventes.sources), lu.brouillon, true, m.paiements, MODELE, null, m.banques, PARTS_PERSONNELLES_ABSENTES)
  const cols = (lot: readonly object[]) => [...new Set(lot.flatMap((l) => Object.keys(l)))].join(', ')
  // Relu juste avant d'écrire, comme l'onglet Écritures depuis le 24/12/2026 (lib/relectureAvantDEcrire.ts) : une pièce à écrire
  // qui porte déjà une ligne du brouillon, rien ne part.
  const ecritesDepuis = piecesEcritesDepuisLaLecture(generation.pieces, lire().brouillon)
  if (generation.lignes.length === 0) constat('« Générer » ne compose aucune ligne')
  else if (ecritesDepuis.length > 0) constat(`6. « Générer » : ${phraseDesPiecesEcritesDepuisLaLecture(ecritesDepuis.length)}`)
  else bilan('6. « Générer les écritures »', jouer([{ tag: 'générer', corps: `insert into ecritures_brouillon (${cols(generation.lignes)}) select ${cols(generation.lignes)} from json_populate_recordset(null::ecritures_brouillon, ${js(generation.lignes)}::json)` }]))
}

// ── 7. La CA3 de chaque trimestre, enregistrée avec sa liquidation, et son paiement rapproché ───────────────────────
const AUJOURDHUI = aujourdHuiAParis()
for (const periode of periodesDeLAnnee(ANNEE, 'trimestrielle')) {
  const lu = lire()
  const m = moteurs(lu)
  const precedente = declarationPrecedente(lu.declarations, periode.debut)
  const credit = precedente ? creditReporte(precedente) : 0
  const ca3 = calculerCa3({ pieces: lu.pieces, paiements: m.paiements, pieceIdsImmobilisees: new Set(), releve: m.parts, ventesFacturees: m.ventes, caisse: m.recettesDeCaisse, partsPersonnelles: PARTS_PERSONNELLES_ABSENTES }, periode, false, credit, 0)
  const demande = { periode, ca3, remboursement: 0, tvaDeclaree: null, credit: null }
  const dit = refusEnregistrement(demande, { assujettiTva: true, aujourdhui: AUJOURDHUI, declarations: lu.declarations, ouverture: OUVERTURE, anneesValidees: [], ventesFacturees: { etat: 'sans_bascule' } })
  const p = parametresEnregistrement(DOSSIER, demande, `${periode.fin.slice(0, 8)}${periode.fin.slice(8)}`, PLAN)
  const i = jouer([{ tag: 'ca3', corps: `perform enregistrer_declaration_tva('${DOSSIER}', '${p.p_periode_debut}', '${p.p_periode_fin}', ${p.p_tva_declaree}, ${p.p_credit_anterieur}, ${p.p_remboursement_demande}, null, ${js(p.p_cases)}, ${p.p_tva_collectee}, ${p.p_tva_deductible}, ${p.p_tva_deductible_immobilisations}, ${js(p.p_ecriture)})` }]).get('ca3')!
  console.log(`7. la CA3 du ${periode.debut} : base 20 % ${ca3.cases.base08}, taxe ${ca3.cases.taxe08} ; nette de la période ${ca3.netPeriode} ; ${ca3.retenues.length} pièce(s) et ${ca3.releveRetenues.length} recette(s) du relevé retenues, ${ca3.releveEcartees.length} écartée(s) ; enregistrement : ${i.ok ? 'accepté' : `refusé (« ${i.refus} »)`}`)
  confronter(`7. l’enregistrement du ${periode.debut}`, dit, i)
  if (!i.ok) continue
  // Le paiement, le 20 du mois qui suit, au relevé ; puis rapproché (sauf le quatrième trimestre, payé en ${ANNEE + 1}).
  const d = lire().declarations.find((x) => x.periode_debut === periode.debut)!
  const montant = aPayerDe(d)
  if (periode.fin >= FIN || montant <= 0) continue
  const mois = Number(periode.fin.slice(5, 7)) + 1
  const [l] = lignesDe([{ date: jour(mois, 20), libelle: `PRLV DGFIP TVA ${periode.debut.slice(0, 7)}`, montant: -montant }], () => 'non_rapprochee')
  mouvements.push({ date: l.date, libelle: l.libelle, montant: l.montant })
  const ligne = { ...l, piece_id: null, cotisation_id: null, categorie_id: null, emprunt_id: null, ventilee: false, prelevement_personnel: false, reglement_groupe: null } as unknown as LigneBancaire
  const ditPaiement = refusPaiementTva(ligne, d)
  const ip = jouer([
    { tag: 'import', corps: `insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier, libelle_brut) values ('${l.id}', '${DOSSIER}', '${COMPTE_BANCAIRE}', '${l.date}', ${lit(l.libelle)}, ${l.montant}, 'non_rapprochee', '${l.source_fichier}', ${lit(l.libelle)})` },
    { tag: 'rapprochement', corps: `perform rapprocher_declaration_tva('${l.id}', '${d.id}', ${js(ecritureDuPaiementTva(ligne, PLAN))})` },
  ])
  bilan(`7. le paiement de la TVA du ${periode.debut} (${montant} €)`, ip)
  confronter(`7. le rapprochement du paiement du ${periode.debut}`, ditPaiement, ip.get('rapprochement')!)
}

// ── 7b. Les refus de l'enregistrement et du rapprochement, dits avant le clic, contre la base ─────────────────────────
{
  const lu = lire()
  const m = moteurs(lu)
  const essai = (sql: string) => jouer([{ tag: 't', corps: `begin ${sql}; raise exception using errcode = 'P0003', message = 'ACCEPTÉ'; exception when sqlstate 'P0003' then null; end` }]).get('t')!
  const enregistrement = (periode: { debut: string; fin: string }) => {
    const ca3 = calculerCa3({ pieces: lu.pieces, paiements: m.paiements, pieceIdsImmobilisees: new Set(), releve: m.parts, ventesFacturees: m.ventes, caisse: m.recettesDeCaisse, partsPersonnelles: PARTS_PERSONNELLES_ABSENTES }, periode, false, 0, 0)
    const demande = { periode, ca3, remboursement: 0, tvaDeclaree: null, credit: null }
    const dit = refusEnregistrement(demande, { assujettiTva: true, aujourdhui: AUJOURDHUI, declarations: lu.declarations, ouverture: OUVERTURE, anneesValidees: [], ventesFacturees: { etat: 'sans_bascule' } })
    const p = parametresEnregistrement(DOSSIER, demande, null, PLAN)
    return { dit, sql: `perform enregistrer_declaration_tva('${DOSSIER}', '${p.p_periode_debut}', '${p.p_periode_fin}', ${p.p_tva_declaree}, ${p.p_credit_anterieur}, ${p.p_remboursement_demande}, null, ${js(p.p_cases)}, ${p.p_tva_collectee}, ${p.p_tva_deductible}, ${p.p_tva_deductible_immobilisations}, ${js(p.p_ecriture)})` }
  }
  const deNouveau = enregistrement(periodesDeLAnnee(ANNEE, 'trimestrielle')[1])
  confronter('7b. le deuxième trimestre enregistré une seconde fois', deNouveau.dit, essai(deNouveau.sql))
  const enCours = periodesDeLAnnee(Number(AUJOURDHUI.slice(0, 4)), 'trimestrielle').find((x) => x.debut <= AUJOURDHUI && AUJOURDHUI <= x.fin)!
  const nonTerminee = enregistrement(enCours)
  confronter(`7b. la période en cours (${enCours.debut})`, nonTerminee.dit, essai(nonTerminee.sql))
  // Un prélèvement daté DANS la période qu'il paierait.
  const d = lu.declarations.find((x) => x.periode_debut === `${ANNEE}-07-01`)!
  const dedans = lu.lignes.find((l) => l.date >= d.periode_debut && l.date <= d.periode_fin && l.statut === 'non_rapprochee' && l.montant < 0)
  if (dedans) confronter('7b. un paiement daté dans sa période', refusPaiementTva(dedans, d), essai(`perform rapprocher_declaration_tva('${dedans.id}', '${d.id}', ${js(ecritureDuPaiementTva(dedans, PLAN))})`))
  else console.log('  7b. aucun mouvement libre dans le troisième trimestre : le paiement daté dans sa période n’est pas joué')
}

// ── 8. Les relevés contrôlés de chaque mois (le contrôle de solde de l'import, sur les mouvements de chaque fichier) ───
{
  const lu = lire()
  let solde = SOLDE_OUVERTURE * 100
  const gestes: Geste[] = []
  for (let m = 1; m <= 12; m++) {
    const du = lu.lignes.filter((l) => l.date.startsWith(`${ANNEE}-${deux(m)}`))
    const somme = du.reduce((s, l) => s + Math.round(Number(l.montant) * 100), 0)
    const debut = jour(m, 1)
    const fin = `${ANNEE}-${deux(m)}-${deux(new Date(Date.UTC(ANNEE, m, 0)).getUTCDate())}`
    gestes.push({ tag: `contrôle ${m}`, corps: `insert into controles_releves_bancaires (dossier_id, compte_bancaire_id, source_fichier, solde_initial, solde_final, somme_mouvements, ecart, coherent, periode_debut, periode_fin) values ('${DOSSIER}', '${COMPTE_BANCAIRE}', 'releve-${ANNEE}-${deux(m)}.csv', ${solde / 100}, ${(solde + somme) / 100}, ${somme / 100}, 0, true, '${debut}', '${fin}')` })
    solde += somme
  }
  bilan('8. les relevés contrôlés', jouer(gestes))
}

// ── 9. Ce que Clôture dit, la concordance, puis `valider_exercice` ──────────────────────────────────────────────────
const lu = lire()
const m = moteurs(lu)
const validees = lu.pieces.filter((p) => p.statut === 'validee')
const pourLa2035 = ecrituresDesVentesPourLa2035({ dossierId: DOSSIER, ventesParLesFactures: false, facturesSources: m.ventes.sources, lecture: null, mode: MODELE.mode, plan: PLAN, banques: m.banques })
if (pourLa2035.etat !== 'pret') throw new Error(`les ventes pour la 2035 : ${pourLa2035.etat}`)
const comptees = [] as never[]
const declaration = calculerDeclaration2035(ANNEE, validees, lu.categories, [], comptees, [], true, m.paiements, m.parts, lu.declarations, PLAN, m.ventes, pourLa2035.ecritures, m.recettesDeCaisse, ECRITURES_LIBRES_ABSENTES, SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS)
const valeurs = valeursDesCases(declaration, AUCUNE_SAISIE_2035).valeurs
const concordance = concordance2035(declaration, lu.brouillon, {
  piecesValidees: new Set(validees.map((x) => x.id)), piecesImmobilisees: new Set(), mouvementsDesVentesFacturees: mouvementsClassesParEncaissements(lu.lignes),
}, null, SORTIES_ABSENTES_DE_LA_CONCORDANCE)
console.log(`9. la 2035 : ${['AA', 'AD', 'AG', 'BA', 'BB', 'BM', 'BR', 'CP', 'CR'].map((k) => `${k} ${valeurs.get(k) ?? 0}`).join(', ')}`)
console.log(`  la concordance 2035 / écritures : ${JSON.stringify(concordance).slice(0, 600)}`)
// Un dossier qui n'a pas basculé : ses sources des ventes lues en entier, sans facture (la lecture de Clôture).
const sourcesVides = { piecesCitees: AUCUNE_PIECE_CITEE, dossierId: DOSSIER, factures: [], lignes: [], encaissements: [], parts: [], mouvements: lu.lignes, exemplaires: [], reprises: [] }
const etat = prealablesDeValidation({
  notesDeFrais: { etat: 'sans_objet' as const }, facturesDejaPayees: { etat: 'sans_objet' as const }, annee: ANNEE, anneeCourante: ANNEE + 1, aujourdHui: `${ANNEE + 1}-01-20`, modele: MODELE, assujettiTva: true, anneesValidees: [],
  lectureIncomplete: null, ecrituresLibres: ECRITURES_LIBRES_ABSENTES, piecesValidees: validees, piecesAValider: lu.pieces.filter((p) => p.statut === 'a_valider'),
  categories: lu.categories, immobilisations: [], natures: [], ecritures: lu.brouillon, lignes: lu.lignes, ventilations: [], reglements: [], encaissees: [],
  cotisations: [], vehicules: [], emprunts: [], aNouveaux: lu.aNouveaux, soldesReportes: lu.soldesReportes, declarationsTva: lu.declarations, periodiciteTva: 'trimestrielle',
  comptesBancaires: { etat: 'lus', comptes: lu.comptes as never }, controlesReleves: lu.controles, doublonsTexte: [], facturesEmises: [], transmissions: [], facturesSources: m.ventes.sources,
  piecesCitees: m.ventes.piecesCitees,
  etatsDesVentes: etatsDesVentesFacturees({ sources: sourcesVides, brouillon: lu.brouillon, mode: MODELE.mode, plan: PLAN, banques: m.banques, anneesValidees: [], ventesParLesFactures: false }),
  ventesDeLaChecklist: ventesDeLaChecklist({ dossierId: DOSSIER, etat: 'lue', sources: sourcesVides }, null), operationsDeCaisse: m.operationsDeCaisse,
  // Les quatre champs d'un BNC (FEC22c2), comme useClotureDuDossier.ts les bâtit, le drapeau levé : un dossier qui n'a pas
  // basculé (aucun registre), sans facture, sans échéance ni bien.
  champsBnc: CHAMPS_BNC_EXPORTES === null ? { etat: 'non_exportes' } : {
    etat: 'exportes', entrees: { choix: CHAMPS_BNC_EXPORTES, registre: [], factures: [], cotisations: [], ventilations: [], acquisitions: new Map(), plan: PLAN },
  },
  declaration, saisies2035: AUCUNE_SAISIE_2035, inventaire: INVENTAIRE_SANS_OBJET, conservation: AUCUNE_CONSERVATION, sorties: SORTIES_SANS_OBJET, conditionsDesSorties: CONDITIONS_DES_SORTIES_SANS_OBJET, concordance,
  // Ce qui cite les mouvements en trop (VALID-RELEVE-Q2 (A)) : l'outil ne lit pas la base ; aucune quand rien n'est à citer, sinon nul (pas lu).
  citationsDuRemede: citationsSansLecture({ etat: 'lus', comptes: lu.comptes as never }, lu.lignes, lu.controles, null),
})
console.log(`9. les préalables de l'écran : ${etat.validable ? 'validable' : 'NON validable'} ; ${etat.prealables.map((p) => `${p.bloquant ? '[bloquant] ' : ''}${p.id} : ${p.message}`).join(' | ') || 'aucun préalable'}`)
if (!etat.numerotation) throw new Error('Les préalables ne rendent pas la numérotation du FEC.')
const fecAvant = formaterFec(etat.numerotation, new Map(), MODELE.mode)
const comptesDuFec = new Map<string, number>()
for (const l of fecAvant.split('\n').slice(1).filter(Boolean)) { const c = l.split('\t')[4]; comptesDuFec.set(c, (comptesDuFec.get(c) ?? 0) + 1) }
console.log(`  le FEC composé : ${fecAvant.split('\n').length - 1} lignes ; comptes : ${[...comptesDuFec].sort().map(([c, n]) => `${c}×${n}`).join(', ')}`)
const demande = demandeDeValidation(etat.numerotation, instantane2035(declaration, valeurs, arrondirPourFormulaire(valeurs, ANNEE), { nom: `ASSUJETTI ${RUN}`, activite: 'Ingénierie', siret: null }))
const issue = jouer([{ tag: 'valider_exercice', corps: `perform valider_exercice('${DOSSIER}', ${ANNEE}, ${js(demande.p_lignes)}, ${js(demande.p_a_nouveaux)}, ${js(demande.p_declaration)})` }]).get('valider_exercice')!
bilan('9. valider_exercice', new Map([['valider_exercice', issue]]))
if (etat.validable !== issue.ok) constat(`DISCORDANCE : l’écran dit ${etat.validable ? 'validable' : 'non validable'}, la base ${issue.ok ? 'valide' : `refuse (« ${issue.refus} »)`}`)
if (issue.ok) {
  bilan('10a. verifier_exercice_valide', jouer([{ tag: 'empreinte', corps: `r := (select verifier_exercice_valide('${DOSSIER}', ${ANNEE}))::text; if r <> 'true' then raise exception 'empreinte : %', r; end if` }]))
  const apres = lire()
  const ex = apres.exercices.find((e) => e.annee === ANNEE)!
  const fecRelu = formaterFec(numerotationValidee(apres.brouillon.filter((e) => e.date <= FIN), apres.aNouveaux, ex.valide_le, CHAMPS_BNC_EXPORTES), new Map(), MODELE.mode)
  const sansValid = (s: string) => s.split('\n').map((l) => l.split('\t').map((c, i) => (i === 15 ? '' : c)).join('\t')).join('\n')
  console.log(`  FEC relu des colonnes figées contre le FEC composé avant : ${sansValid(fecRelu) === sansValid(fecAvant) ? 'IDENTIQUES à l’octet' : 'DIFFÉRENTS'}`)
  if (sansValid(fecRelu) !== sansValid(fecAvant)) constat('le FEC relu diffère du FEC composé')
  const soldeDe = (c: string) => apres.brouillon.filter((e) => e.compte === c && e.date <= FIN).reduce((t, e) => t + (e.sens === 'debit' ? 1 : -1) * Math.round(Number(e.montant) * 100), 0) / 100
  console.log(`  soldes au 31/12 : 445710 ${soldeDe(PLAN.tva_collectee)}, 445660 ${soldeDe(PLAN.tva_deductible)}, 445510 ${soldeDe(PLAN.tva_a_decaisser)}`)
  const tva = apres.soldesReportes.filter((s) => /^445/.test(s.compte)).map((s) => `${s.compte} ${s.sens} ${s.montant}`)
  console.log(`10b. l’ouverture de ${ANNEE + 1} : ${apres.soldesReportes.length} soldes reportés ; TVA : ${tva.join(', ') || 'aucun compte 445'}`)
}
// ── 11. Un second compte bancaire au 512 propre, puis un virement entre les deux comptes (MCB6, MCB3) ─────────────────
if (issue.ok) {
  const lu11 = lire()
  const comptes = lu11.comptes as unknown as CompteDuReleve[]
  const exercices: ExercicesValidesLus = { etat: 'lus', annees: lu11.exercices.map((e) => e.annee) }
  const roles = comptesDesRolesDuPlan(PLAN)
  const proposee = { ...saisieNeuve(comptes, roles, exercices), libelle: 'Livret professionnel', ouvertLe: `${ANNEE + 1}-01-02` }
  const inserer = (ligne: object) => `insert into comptes_bancaires (dossier_id, ${Object.keys(ligne).join(', ')}) select '${DOSSIER}', ${Object.keys(ligne).join(', ')} from json_populate_record(null::comptes_bancaires, ${js(ligne)}::json) returning id into r`
  // Le 512 propre depuis l'exercice validé : l'écran le refuse avant le clic ; la base aussi (MCB6Q2-Q1).
  const dansLaValidee = jugerLaCreation({ ...proposee, depuis: String(ANNEE) }, comptes, roles, exercices)
  const brut = { libelle: proposee.libelle, principal: false, compte: proposee.compte, compte_propre_depuis: `${ANNEE}-01-01`, ouvert_le: proposee.ouvertLe, clos_le: null, fin_d_identifiant: null }
  confronter('11a. un 512 propre depuis l’exercice validé', dansLaValidee.refus,
    jouer([{ tag: 't', corps: `begin ${inserer(brut)}; raise exception using errcode = 'P0003', message = 'ACCEPTÉ'; exception when sqlstate 'P0003' then null; end` }]).get('t')!)
  const jugement = jugerLaCreation(proposee, comptes, roles, exercices)
  if (jugement.ligne === null) constat(`11b. l’écran refuse le compte proposé : ${jugement.refus}`)
  else {
    const cree = jouer([{ tag: 'compte', corps: inserer(jugement.ligne) }])
    bilan(`11b. le second compte (${jugement.ligne.compte}, depuis ${jugement.ligne.compte_propre_depuis})`, cree)
    const livret = cree.get('compte')!.retour
    const date = `${ANNEE + 1}-01-15`
    const paire = [
      { id: nouvelId(3), compte: COMPTE_BANCAIRE, libelle: 'VIR VERS LIVRET PRO', montant: -1000 },
      { id: nouvelId(3), compte: livret, libelle: 'VIR DEPUIS COMPTE COURANT', montant: 1000 },
    ]
    bilan('11c. le relevé des deux comptes', jouer(paire.map((x) => ({ tag: x.libelle, corps: `insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier, libelle_brut) values ('${x.id}', '${DOSSIER}', '${x.compte}', '${date}', ${lit(x.libelle)}, ${x.montant}, 'non_rapprochee', 'releve-${x.compte.slice(0, 8)}-${ANNEE + 1}-01.csv', ${lit(x.libelle)})` }))))
    const lu = lire()
    const lecture = { etat: 'lus' as const, comptes: lu.comptes as unknown as CompteDuReleve[] }
    const banques = banquesDuDossier(lecture, PLAN)
    const analyse = virementsInternes(lu.lignes, lecture, PLAN.virements_internes, new Map(), lu.exercices.map((e) => e.annee))
    const ligne = lu.lignes.find((l) => l.id === paire[0].id)!
    const candidat = (analyse.candidats.get(ligne.id) ?? [])[0]
    if (!candidat) constat('11d. la fiche ne propose pas le mouvement d’en face')
    else {
      const plan = ecritureDuVirementInterne(ligne, candidat, MODELE, banques)
      if (plan.cas === 'refus') constat(`11d. l’écran refuse le virement : ${plan.refus}`)
      else {
        bilan('11d. le virement entre comptes (ecrire_mouvement_compte_bilan, deux fois)', jouer(plan.mouvements.map((x) => ({
          tag: x.ligne.libelle, corps: `perform ecrire_mouvement_compte_bilan('${x.ligne.id}', '${PLAN.virements_internes}', ${js(x.ecriture)})`,
        }))))
        const ecrites = lire().brouillon.filter((e) => paire.some((x) => x.id === e.ligne_bancaire_id))
        const solde = (c: string) => ecrites.filter((e) => e.compte === c).reduce((t, e) => t + (e.sens === 'debit' ? 1 : -1) * Math.round(Number(e.montant) * 100), 0) / 100
        console.log(`  les écritures : ${ecrites.map((e) => `${e.compte} ${e.sens} ${e.montant}`).join(', ')} ; ${PLAN.virements_internes} soldé : ${solde(PLAN.virements_internes) === 0 ? 'oui' : `non (${solde(PLAN.virements_internes)})`}`)
      }
    }
  }
}

console.log(`\nRÉSUMÉ — ${refus.length} refus, ${constats.length} constat(s) : ${[...refus.map((r) => `[${r.etape}] ${r.tag} : ${r.refus}`), ...constats].map((s) => `\n  ${s}`).join('') || 'aucun'}`)
console.log(`Dossier ${DOSSIER} (cabinet ${CABINET}) laissé dans la réplique.`)
