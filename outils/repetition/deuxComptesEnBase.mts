// LES TROIS CHEMINS D'UN SECOND COMPTE AU 512 PROPRE QUE enBase.mts NE JOUE PAS (25/12/2026, la suite de 12p et 12q) — une
// année 2025 FICTIVE écrite dans une RÉPLIQUE par les fonctions SQL que l'application appelle, sous un chef de cabinet jetable par
// impersonation, chaque écriture composée par le module de l'écran (`planDuMouvement`, src/lib/banqueDuMouvement.ts), le second
// compte créé par la fiche « Comptes bancaires » (`jugerLaCreation`) au 512 propre depuis le 1er janvier de l'année :
//
//   (A) un BNC REDEVABLE de la TVA en trésorerie (assujettiEnBase.mts, à deux comptes) : des achats et des recettes taxées payés
//       par le second compte, « Générer », la CA3 de chaque trimestre enregistrée avec sa liquidation, deux paiements de TVA et le
//       remboursement d'un crédit rapprochés sur des mouvements du SECOND compte (`rapprocher_declaration_tva`), les relevés
//       contrôlés par compte, la Clôture, `valider_exercice`, le FEC relu jugé par outils/fec/controleur.mjs, l'ouverture de 2026
//       par compte ;
//   (B) un dossier en ENGAGEMENT, exonéré : trois factures d'achat au 401 réglées par le second compte — l'une avec un écart de
//       frais (ECARTS_DE_REGLEMENT, au 627), l'une en deux fois —, « Générer », le lettrage déduit, la validation ;
//   (C) ce que l'ASSISTANT lit de ce dossier : `plan_du_dossier` et les comptes au jeton du chef, le relevé et le brouillon comme
//       sa clé de service les lit, puis SA copie (supabase/functions/agent-comptable/index.ts, les blocs BANQUES DU DOSSIER, de
//       l'analyse des pièces, du compte de bilan et de la liquidation) jugeant chaque mouvement — et une écriture plantée au 512
//       du rôle, qu'elle doit dire désynchronisée.
//
// Mode d'emploi, depuis la racine du dépôt (le lanceur de enBase.mts) :
//
//     node outils/repetition/lancer.mjs --deux-comptes postgresql://postgres@localhost:<port>/<base>[?host=<socket>]
//
// L'outil REFUSE une base nommée `postgres`. Le récit : HISTORIQUE.md, 25/12/2026, « LES TROIS CHEMINS DU SECOND COMPTE ».

import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import ts from 'typescript'
import type {
  ANouveau, Categorie, ControleReleveBancaire, DeclarationTva, EcritureBrouillon, ExerciceValide, LigneBancaire, Piece,
  RegleAffectationBancaire, SoldeReporte,
} from '../../src/lib/types'
import { MODELE, PLAN } from '../../src/test/repetitionTiree'
import { modeleDeTest } from '../../src/test/modeles'
import { banquesDuDossier, planDuMouvement, type BanquesDuDossier } from '../../src/lib/banqueDuMouvement'
import { compteDeBanqueDuMouvement } from '../../src/lib/comptesBancaires'
import { ecritureDuMouvement, refusAffectation } from '../../src/lib/affectationBanque'
import { envoisDuLot, justificatifPossible, motifPropose, normaliserPourRegle, planAffectationParRegles, sensDuMouvement } from '../../src/lib/reglesAffectation'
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
import { aPayerDe, ecritureDuPaiementTva, parametresEnregistrement, refusEnregistrement, refusPaiementTva, paiementsTvaDesynchronises } from '../../src/lib/liquidationTva'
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
import type { CompteDuReleve } from '../../src/lib/importParCompte'
import { SORTIES_ABSENTES } from '../../src/lib/sortieDImmobilisation'
import { PARTS_PERSONNELLES_ABSENTES } from '../../src/lib/partsPersonnellesDesMoteurs'
import { VEHICULES_AU_REEL_ABSENTS } from '../../src/lib/vehiculesAuReelDeLa2035'
import { lettrages } from '../../src/lib/lettrage'
import type { ModeleComptable } from '../../src/lib/engagement'
import { blocDesBanques } from '../../src/test/copieAuPlan'
import { confronterA2035, controlerLeFec } from '../fec/controleur.mjs'

// ── Les arguments, la base ───────────────────────────────────────────────────────────────────────────────────────────
const adresse = process.argv.slice(2).find((a) => !a.startsWith('--'))
if (!adresse) throw new Error('Donnez l’adresse de la base : postgresql://postgres@localhost:<port>/<base>.')
const nomDeLaBase = new URL(adresse).pathname.replace(/^\//, '')
if (nomDeLaBase === '' || nomDeLaBase === 'postgres') throw new Error(`Base « ${nomDeLaBase} » refusée : l’outil écrit, il ne joue que sur une réplique.`)
// L'année 2026 : un second compte ne tient son 512 propre que depuis 2026 au plus tôt (`PREMIERE_ANNEE_DU_COMPTE_PROPRE`,
// lib/ficheDesComptesBancaires.ts). La base refuse une période ou un exercice qui n'est pas clos (`now()` à Paris) : l'outil se
// joue sous une horloge de 2027, le serveur de la réplique ET le lanceur sous libfaketime, comme l'étape 12v de enBase.mts.
const ANNEE = 2026
const OUVERTURE = `${ANNEE}-01-01`
const FIN = `${ANNEE}-12-31`
const RUN = randomBytes(4).toString('hex')
const CHEF = `${RUN}-0000-4000-9000-000000000001`
const CABINET = `${RUN}-0000-4000-9000-000000000002`
const DOSSIER = `${RUN}-0000-4000-8000-000000002025`
const DOSSIER_E = `${RUN}-0000-4000-8000-00000000e025`
const PRINCIPAL = `${RUN}-0000-4000-9000-000000000003`
const PRINCIPAL_E = `${RUN}-0000-4000-9000-00000000e003`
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
/** Le verdict de chaque geste, pour la table du rapport : « juste », ou ce qui ne l'est pas. */
const verdicts: { geste: string; verdict: string }[] = []
const verdict = (geste: string, ok: boolean, sinon: string) => { verdicts.push({ geste, verdict: ok ? 'juste' : sinon }); if (!ok) constat(`${geste} : ${sinon}`) }
function bilan(etape: string, issues: Map<string, Issue>) {
  const ko = [...issues].filter(([, i]) => !i.ok)
  for (const [tag, i] of ko) refus.push({ etape, tag, refus: i.refus })
  console.log(`${etape} : ${issues.size - ko.length}/${issues.size} accepté(s)${ko.length ? ` — refus : ${ko.slice(0, 4).map(([t, i]) => `${t} « ${i.refus.slice(0, 300)} »`).join(' ; ')}` : ''}`)
  return ko.length === 0
}
function constat(s: string) { constats.push(s); console.log(`  · ${s}`) }
const centimes = (n: number | string) => Math.round(Number(n) * 100)
if (aujourdHuiAParis() <= `${ANNEE + 1}-01-31`) throw new Error(`L’outil se joue sous une horloge de février ${ANNEE + 1} au moins (libfaketime) : aujourd’hui ${aujourdHuiAParis()}.`)
if (requete(`select (now() at time zone 'Europe/Paris')::date > '${ANNEE + 1}-01-31'`) !== 't') throw new Error('Le serveur de la réplique ne tourne pas sous une horloge de février 2027 au moins (libfaketime).')
const avec76 = requete(`select position('compte_de_banque_du_mouvement' in prosrc) > 0 from pg_proc where oid = 'public.garder_comptes_des_pieces()'::regprocedure`) === 't'
const avec75 = requete(`select count(*) from pg_proc where proname = 'garder_rapprochements_des_pieces_a_la_validation' or prosrc like '%rapprochements_des_pieces_a_la_validation%'`) !== '0'
console.log(`Base « ${nomDeLaBase} » : la préparée 76 ${avec76 ? 'APPLIQUÉE' : 'absente'}, la 75 ${avec75 ? 'appliquée' : 'absente'} ; exécution ${RUN}.`)

// ── La lecture d'un dossier, en entier, comme les écrans ─────────────────────────────────────────────────────────────
interface CompteLu { id: string; dossier_id: string; libelle: string; principal: boolean; compte: string | null; compte_propre_depuis: string | null; ouvert_le: string | null }
interface Lu {
  pieces: Piece[]; categories: Categorie[]; lignes: LigneBancaire[]; brouillon: EcritureBrouillon[]; aNouveaux: ANouveau[]
  regles: RegleAffectationBancaire[]; declarations: DeclarationTva[]; controles: ControleReleveBancaire[]
  comptes: CompteLu[]; exercices: ExerciceValide[]; soldesReportes: SoldeReporte[]
}
function lire(d: string = DOSSIER): Lu {
  const t = (table: string, filtre = `dossier_id = '${d}'`, ordre = 'id') => `'${table}', (select coalesce(json_agg(x order by ${ordre}), '[]') from ${table} x where ${filtre})`
  const o = JSON.parse(requete(`select json_build_object(${[
    t('pieces'), t('categories', `dossier_id = '${d}' or dossier_id is null`), t('lignes_bancaires', undefined, 'date, id'), t('ecritures_brouillon'),
    t('a_nouveaux'), t('regles_affectation_bancaire'), t('declarations_tva', undefined, 'periode_debut'),
    t('controles_releves_bancaires'), t('comptes_bancaires'), t('exercices_valides', undefined, 'annee'), t('soldes_reportes'),
  ].join(', ')})`)) as Record<string, unknown[]>
  const lignes = (o.lignes_bancaires as LigneBancaire[]).map((l) => ({ ...l, montant: Number(l.montant) }))
  return {
    pieces: o.pieces as Piece[], categories: o.categories as Categorie[], lignes, brouillon: o.ecritures_brouillon as EcritureBrouillon[],
    aNouveaux: o.a_nouveaux as ANouveau[], regles: o.regles_affectation_bancaire as RegleAffectationBancaire[],
    declarations: o.declarations_tva as DeclarationTva[], controles: o.controles_releves_bancaires as ControleReleveBancaire[],
    comptes: o.comptes_bancaires as CompteLu[], exercices: o.exercices_valides as ExerciceValide[], soldesReportes: o.soldes_reportes as SoldeReporte[],
  }
}
const banquesDe = (lu: Lu) => banquesDuDossier({ etat: 'lus', comptes: lu.comptes as unknown as CompteDuReleve[] }, PLAN)
/** Le plan sous lequel l'écran compose l'écriture d'un mouvement : celui de SA banque (`planDuMouvement`). */
function planDe(lu: Lu, l: Pick<LigneBancaire, 'date' | 'compte_bancaire_id'>) {
  const p = planDuMouvement(PLAN, l, banquesDe(lu))
  if ('refus' in p) throw new Error(`la banque du mouvement ne se sait pas : ${p.refus}`)
  return p.plan
}
const caisseVide = (d: string): CaisseLue => ({ dossierId: d, enBase: true, lignes: [], complete: true, motif: null })
function moteurs(lu: Lu, d: string = DOSSIER) {
  const banques = banquesDe(lu)
  const paiements = paiementsDesPieces(lu.lignes, [], [], [])
  const ventes = ventesFacturees({ piecesCitees: AUCUNE_PIECE_CITEE, dossierId: d, factures: [], lignes: [], encaissements: [], parts: [], acomptes: SANS_ACOMPTE })
  const recettesDeCaisse = recettesPourLesMoteurs(recettesDeCaisseDuDossier(caisseVide(d), d, lu.categories, true))!
  const operationsDeCaisse = operationsPourLesControles(operationsDeCaisseDuDossier(caisseVide(d), d))!
  return { banques, paiements, ventes, recettesDeCaisse, operationsDeCaisse, parts: partsDuReleve(lu.lignes, lu.categories, [], true) }
}
const soldeAu = (brouillon: readonly EcritureBrouillon[], compte: string, fin = FIN) => brouillon.filter((e) => e.compte === compte && e.date <= fin)
  .reduce((t, e) => t + (e.sens === 'debit' ? 1 : -1) * centimes(e.montant), 0)

// ── 0. Le cabinet jetable ────────────────────────────────────────────────────────────────────────────────────────────
requete(`begin;\n${readFileSync(new URL('../../supabase/schema/reprise/categories_communes.sql', import.meta.url), 'utf8')}\ncommit;`)
const categoriesDeLaBase = JSON.parse(requete(`select coalesce(json_agg(c), '[]') from categories c where dossier_id is null`)) as Categorie[]
const cat = (code: string) => categoriesDeLaBase.find((c) => c.code === code)!
bilan('0. le cabinet jetable', jouer([
  { tag: 'compte', corps: `insert into auth.users (id, email) values ('${CHEF}', 'chef-${RUN}@repetition.invalid')` },
  { tag: 'cabinet', corps: `insert into cabinets (id, nom) values ('${CABINET}', 'Cabinet de répétition ${RUN}')` },
  { tag: 'chef', corps: `insert into cabinet_admins (user_id, cabinet_id, role, email) values ('${CHEF}', '${CABINET}', 'comptable_en_chef', 'chef-${RUN}@repetition.invalid')` },
  { tag: 'modules', corps: `insert into options_des_cabinets (cabinet_id, module, ouverte) select '${CABINET}', m, true from unnest(array['tenue','facturation','assurance_maladie','assistant','facture_electronique','connexion_bancaire','honoraires','espace_client']) m on conflict (cabinet_id, module) do update set ouverte = true` },
], 'postgres'))

/** Le dossier, son compte principal, sa balance reprise, puis le second compte par la fiche « Comptes bancaires ». */
function creerLeDossier(d: string, principal: string, nom: string, reglages: string): { second: string; banqueB: string } {
  bilan(`1. le dossier ${nom}`, jouer([
    { tag: 'dossier', corps: `insert into dossiers (id, nom, code_naf, libelle_naf) values ('${d}', '${nom} ${RUN}', '71.12B', 'Ingénierie, études techniques')` },
    { tag: 'réglages', corps: `update dossiers set ${reglages}, compte_notes_de_frais = '${MODELE.compteNotesDeFrais}' where id = '${d}'` },
    { tag: 'compte principal', corps: `insert into comptes_bancaires (id, dossier_id, libelle, principal) values ('${principal}', '${d}', 'Compte courant', true)` },
    { tag: 'balance reprise', corps: `perform enregistrer_a_nouveaux('${d}', '${OUVERTURE}', 'balance-${ANNEE - 1}.csv', '${'0'.repeat(56)}${RUN.slice(0, 4)}${d.slice(-4)}', ${js([
      { compte: PLAN.banque, compte_origine: '', libelle: 'Banque', sens: 'debit', montant: 5000 },
      { compte: PLAN.exploitant, compte_origine: '', libelle: 'Compte de l’exploitant', sens: 'credit', montant: 5000 },
    ])})` },
  ]))
  const lu = lire(d)
  const exercices: ExercicesValidesLus = { etat: 'lus', annees: [] }
  const roles = comptesDesRolesDuPlan(PLAN)
  const comptes = lu.comptes as unknown as CompteDuReleve[]
  const proposee = { ...saisieNeuve(comptes, roles, exercices), libelle: 'Compte secondaire', ouvertLe: `${ANNEE}-01-02` }
  const jugement = jugerLaCreation(proposee, comptes, roles, exercices)
  if (jugement.ligne === null) throw new Error(`l’écran refuse le second compte : ${jugement.refus}`)
  const cols = Object.keys(jugement.ligne).join(', ')
  const cree = jouer([{ tag: 'compte', corps: `insert into comptes_bancaires (dossier_id, ${cols}) select '${d}', ${cols} from json_populate_record(null::comptes_bancaires, ${js(jugement.ligne)}::json) returning id into r` }])
  bilan(`1. le second compte de ${nom} (${jugement.ligne.compte}, propre depuis ${jugement.ligne.compte_propre_depuis}, ouvert le ${jugement.ligne.ouvert_le})`, cree)
  return { second: cree.get('compte')!.retour, banqueB: jugement.ligne.compte! }
}

// ══ A. LE REDEVABLE DE LA TVA EN TRÉSORERIE, À DEUX COMPTES ══════════════════════════════════════════════════════════
const { second: SECOND, banqueB: BANQUE_B } = creerLeDossier(DOSSIER, PRINCIPAL, 'REDEVABLE', `statut_tva = 'redevable', assujetti_tva = true, tva_periodicite = 'trimestrielle', tva_sur_debits = false`)
const deux = (n: number) => String(n).padStart(2, '0')
const jour = (m: number, j: number) => `${ANNEE}-${deux(m)}-${deux(j)}`
type Compte = 'A' | 'B'
interface MouvementPrevu { date: string; libelle: string; montant: number; compte: Compte; pieceId?: string }
const pieces: Piece[] = []
const mouvements: MouvementPrevu[] = []
function piece(d: string, date: string, tiers: string, ht: number, tva: number, categorie: string, liste = pieces): Piece {
  const p = {
    id: nouvelId(1), dossier_id: d, source: 'upload', storage_path: `${d}/${tiers.replaceAll(' ', '-')}-${date}.pdf`,
    nom_fichier: `${tiers}-${date}.pdf`, storage_hash: randomBytes(32).toString('hex'), date_piece: date, tiers, montant_ht: ht,
    montant_tva: tva, montant_ttc: Math.round((ht + tva) * 100) / 100, devise: 'EUR', categorie_id: cat(categorie).id, type_piece: 'achat',
    statut: 'validee', confiance: 'haute', created_at: `${date}T09:00:00Z`,
  } as unknown as Piece
  liste.push(p)
  return p
}
for (let m = 1; m <= 12; m++) {
  mouvements.push({ date: jour(m, 10), libelle: `VIR SEPA CLIENT ALPHA FACTURE ${2025000 + m}`, montant: Math.round((1800 + m * 13.37) * 100) / 100, compte: 'A' })
  // Les recettes taxées du SECOND compte : le client Beta paie sur lui.
  if (m % 3 === 0) mouvements.push({ date: jour(m, 15), libelle: 'VIR SEPA CLIENT BETA REGLEMENT', montant: 960, compte: 'B' })
  mouvements.push({ date: jour(m, 28), libelle: 'FRAIS TENUE DE COMPTE', montant: -6.5, compte: 'A' })
  const f = piece(DOSSIER, jour(m, 5), 'Bureau Plus', 60, 12, 'achats_fournisseurs')
  mouvements.push({ date: jour(m, 7), libelle: 'CB BUREAU PLUS', montant: -72, compte: 'A', pieceId: f.id })
  // Les achats avec TVA du SECOND compte : l'abonnement, chaque trimestre.
  if (m % 3 === 1) {
    const s = piece(DOSSIER, jour(m, 2), 'Logiciel SaaS Compta', 100, 20, 'achats_fournisseurs')
    mouvements.push({ date: jour(m, 4), libelle: 'PRLV SAAS COMPTA', montant: -120, compte: 'B', pieceId: s.id })
  }
}
// Une sous-traitance d'août, payée par le second compte : le troisième trimestre finit en crédit de TVA, dont le remboursement
// est demandé, puis reçu sur le second compte.
const delta = piece(DOSSIER, jour(8, 5), 'Sous-traitance Delta', 15000, 3000, 'achats_fournisseurs')
mouvements.push({ date: jour(8, 8), libelle: 'VIR SOUS TRAITANCE DELTA', montant: -18000, compte: 'B', pieceId: delta.id })
const compteDe = (c: Compte, principal: string, second: string) => (c === 'A' ? principal : second)
const lignesDe = (d: string, principal: string, second: string, liste: readonly MouvementPrevu[]) => liste.map((x) => ({
  id: nouvelId(2), dossier_id: d, compte_bancaire_id: compteDe(x.compte, principal, second), date: x.date, libelle: x.libelle, montant: x.montant,
  statut: 'non_rapprochee', source_fichier: `releve-${x.compte}-${x.date.slice(0, 7)}.csv`, libelle_brut: x.libelle,
}))
const insererLignes = (lignes: readonly object[]) => `insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier, libelle_brut) select * from json_to_recordset(${js(lignes)}::json) as x(id uuid, dossier_id uuid, compte_bancaire_id uuid, date date, libelle text, montant numeric, statut text, source_fichier text, libelle_brut text)`
const COLONNES_PIECE = 'id, dossier_id, uploaded_by, source, storage_path, nom_fichier, storage_hash, date_piece, tiers, montant_ht, montant_tva, montant_ttc, devise, categorie_id, type_piece, statut, confiance, created_at'
const insererPieces = (liste: readonly Piece[]) => `insert into pieces (${COLONNES_PIECE}) select ${COLONNES_PIECE} from json_populate_recordset(null::pieces, ${js(liste.map((p) => ({ ...p, uploaded_by: CHEF })))}::json)`
const ligneDe = (lu: Lu, date: string, libelle: string) => lu.lignes.find((l) => l.date === date && l.libelle === libelle)!
const associer = (lu: Lu, liste: readonly MouvementPrevu[]): Geste[] => liste.filter((x) => x.pieceId).map((x) => {
  const l = ligneDe(lu, x.date, x.libelle)
  return { tag: `${x.date} ${x.libelle}`, corps: `update lignes_bancaires set statut = 'rapprochee', piece_id = '${x.pieceId}' where id = '${l.id}' and statut = 'non_rapprochee' returning id into r; if r is null then raise exception 'aucune ligne'; end if` }
})

bilan('A2a. le relevé des deux comptes', jouer([{ tag: 'import', corps: insererLignes(lignesDe(DOSSIER, PRINCIPAL, SECOND, mouvements)) }]))
bilan('A2b. les pièces d’achat avec TVA', jouer([{ tag: 'pièces', corps: insererPieces(pieces) }]))
verdict('A2c. « Associer » les pièces payées (dont cinq par le second compte)', bilan('A2c. « Associer »', jouer(associer(lire(), mouvements))), 'refusé')

// ── A3. Les recettes du second compte affectées à l'unité (la règle retenue), puis le lot ──────────────────────────────
{
  const lu = lire()
  const affecter = (l: LigneBancaire, code: string, taux: number | null): Geste => {
    const k = lu.categories.find((c) => c.code === code && c.dossier_id === null)!
    const dit = refusAffectation(l, k, true, taux)
    if (dit) constat(`l’écran refuse d’affecter ${l.libelle} : ${dit}`)
    const motif = motifPropose(l, lu.lignes)
    const regle = motif === null ? '' : `; insert into regles_affectation_bancaire (dossier_id, motif, sens, categorie_id, taux_tva) values ('${DOSSIER}', ${lit(normaliserPourRegle(motif))}, '${sensDuMouvement(l)}', '${k.id}', ${taux ?? 'null'}) on conflict (dossier_id, motif, sens) do update set categorie_id = excluded.categorie_id, taux_tva = excluded.taux_tva`
    return { tag: `${l.date} ${l.libelle}`, corps: `perform affecter_mouvement_bancaire('${l.id}', '${k.id}', ${js(ecritureDuMouvement(l, k.compte_comptable!, taux, planDe(lu, l)))}, ${taux ?? 'null'})${regle}` }
  }
  verdict('A3a. une recette taxée du second compte affectée (affecter_mouvement_bancaire)', bilan('A3a. l’affectation à l’unité', jouer([
    affecter(ligneDe(lu, jour(1, 10), 'VIR SEPA CLIENT ALPHA FACTURE 2025001'), 'ventes_prestations', 20),
    affecter(ligneDe(lu, jour(3, 15), 'VIR SEPA CLIENT BETA REGLEMENT'), 'ventes_prestations', 20),
    affecter(ligneDe(lu, jour(1, 28), 'FRAIS TENUE DE COMPTE'), 'frais_bancaires', null),
  ])), 'refusé')
}
{
  const lu = lire()
  const m = moteurs(lu)
  const justificatifs = {
    pieces: lu.pieces, piecesRapprochees: new Set(lu.lignes.flatMap((l) => (l.piece_id ? [l.piece_id] : []))), restesARegler: restesAReglerDesPieces(lu.pieces, m.paiements),
    paiements: m.paiements, cotisations: [], cotisationsRapprochees: new Set<string>(), ventes: AUCUN_CANDIDAT, facturesSources: m.ventes.sources,
  }
  const plan = planAffectationParRegles(lu.lignes, lu.regles, lu.categories, true, (l) => justificatifPossible(l, justificatifs), new Map())
  const lot = envoisDuLot(plan.propositions, PLAN, m.banques)
  console.log(`A3b. le lot des règles : ${plan.propositions.length} proposition(s), dont ${plan.propositions.filter((p) => p.ligne.compte_bancaire_id === SECOND).length} du second compte ; ${plan.aRapprocher.length} à rapprocher, ${plan.refus.length} refus`)
  if ('refus' in lot) verdict('A3b. le lot des règles (affecter_mouvements_bancaires)', false, `l’écran refuse le lot : ${lot.refus}`)
  else verdict('A3b. le lot des règles (affecter_mouvements_bancaires), recettes du second compte comprises', bilan('A3b. le lot', jouer(lot.envois.map((envoi, i) => ({ tag: `envoi ${i}`, corps: `perform affecter_mouvements_bancaires(${js(envoi)})` })))), 'refusé')
  const apres = lire()
  const recettesDeB = new Set(apres.lignes.filter((l) => l.compte_bancaire_id === SECOND && l.montant > 0 && l.categorie_id !== null).map((l) => l.id))
  const recettesB = recettesDeB.size
  const au512B = apres.brouillon.filter((e) => e.compte === BANQUE_B && e.ligne_bancaire_id !== null && recettesDeB.has(e.ligne_bancaire_id)).length
  verdict(`A3c. chaque recette affectée du second compte a sa jambe au ${BANQUE_B}`, recettesB === 4 && au512B === 4, `${recettesB} recette(s) affectée(s), ${au512B} ligne(s) au ${BANQUE_B}`)
}

// ── A4. « Générer les écritures » des pièces : relu avant d'écrire, d'un seul envoi comme l'écran ─────────────────────
function generer(etape: string, d: string, modele: ModeleComptable, assujetti: boolean) {
  const lu = lire(d)
  const m = moteurs(lu, d)
  const generation = ecrituresAGenerer(d, piecesAComptabiliser(lu.pieces.filter((p) => p.statut === 'validee'), lu.categories, new Map(), m.ventes.sources), lu.brouillon, assujetti, m.paiements, modele, null, m.banques, PARTS_PERSONNELLES_ABSENTES)
  const cols = [...new Set(generation.lignes.flatMap((l) => Object.keys(l)))].join(', ')
  const ecritesDepuis = piecesEcritesDepuisLaLecture(generation.pieces, lire(d).brouillon)
  const auB = generation.lignes.filter((l) => l.compte?.startsWith('512') && l.compte !== PLAN.banque).length
  console.log(`${etape} : ${generation.lignes.length} ligne(s) composée(s), dont ${auB} au 512 propre d'un second compte`)
  if (generation.lignes.length === 0) return { ok: false, refus: 'aucune ligne', auB }
  if (ecritesDepuis.length > 0) return { ok: false, refus: phraseDesPiecesEcritesDepuisLaLecture(ecritesDepuis.length), auB }
  const i = jouer([{ tag: 'générer', corps: `insert into ecritures_brouillon (${cols}) select ${cols} from json_populate_recordset(null::ecritures_brouillon, ${js(generation.lignes)}::json)` }]).get('générer')!
  console.log(`  « Générer » : ${i.ok ? 'ACCEPTÉ' : `REFUSÉ (« ${i.refus.slice(0, 300)} »)`}`)
  return { ok: i.ok, refus: i.refus, auB }
}
const DEFAUT_76 = /Une ligne de pièce au compte « 512[1-9]00 » : sous cette racine, le plan de ce dossier tient le rôle « banque »/
function juger76(geste: string, issue: { ok: boolean; refus: string }) {
  if (issue.ok) verdicts.push({ geste, verdict: avec76 ? 'juste' : 'ACCEPTÉ sans la 76 (inattendu)' })
  else if (!avec76 && DEFAUT_76.test(issue.refus)) verdicts.push({ geste, verdict: 'défaut connu (76)' })
  else { verdicts.push({ geste, verdict: `DÉFAUT NOUVEAU : ${issue.refus.slice(0, 200)}` }); constat(`${geste} : ${issue.refus.slice(0, 300)}`) }
}
const genA = generer('A4. « Générer »', DOSSIER, MODELE, true)
juger76('A4. « Générer » (pièces payées par le second compte, 512 propre)', genA)

// ── A5. La CA3 de chaque trimestre, sa liquidation, ses paiements et le remboursement, sur le SECOND compte ────────────
const AUJOURDHUI = aujourdHuiAParis()
const rapprochementsTva: { geste: string; ligneId: string }[] = []
for (const periode of periodesDeLAnnee(ANNEE, 'trimestrielle')) {
  const lu = lire()
  const m = moteurs(lu)
  const precedente = declarationPrecedente(lu.declarations, periode.debut)
  const credit = precedente ? creditReporte(precedente) : 0
  const donnees = { pieces: lu.pieces, paiements: m.paiements, pieceIdsImmobilisees: new Set<string>(), releve: m.parts, ventesFacturees: m.ventes, caisse: m.recettesDeCaisse, partsPersonnelles: PARTS_PERSONNELLES_ABSENTES }
  const essai = calculerCa3(donnees, periode, false, credit, 0)
  // Le crédit du troisième trimestre : son remboursement demandé, en euros entiers (ligne 26), le reste reporté.
  const remboursement = essai.netPeriode < 0 ? Math.floor(Math.max(credit - essai.netPeriode, 0)) - 100 : 0
  const ca3 = remboursement > 0 ? calculerCa3(donnees, periode, false, credit, remboursement) : essai
  const demande = { periode, ca3, remboursement, tvaDeclaree: null, credit: null }
  const dit = refusEnregistrement(demande, { assujettiTva: true, aujourdhui: AUJOURDHUI, declarations: lu.declarations, ouverture: OUVERTURE, anneesValidees: [], ventesFacturees: { etat: 'sans_bascule' } })
  const p = parametresEnregistrement(DOSSIER, demande, periode.fin, PLAN)
  const i = jouer([{ tag: 'ca3', corps: `perform enregistrer_declaration_tva('${DOSSIER}', '${p.p_periode_debut}', '${p.p_periode_fin}', ${p.p_tva_declaree}, ${p.p_credit_anterieur}, ${p.p_remboursement_demande}, null, ${js(p.p_cases)}, ${p.p_tva_collectee}, ${p.p_tva_deductible}, ${p.p_tva_deductible_immobilisations}, ${js(p.p_ecriture)})` }]).get('ca3')!
  console.log(`A5. la CA3 du ${periode.debut} : nette ${ca3.netPeriode}, crédit antérieur ${credit}, remboursement demandé ${remboursement} ; ${ca3.retenues.length} pièce(s), ${ca3.releveRetenues.length} recette(s) du relevé ; ${i.ok ? 'enregistrée' : `REFUSÉE (« ${i.refus} »)`}${dit ? ` — l’écran : ${dit}` : ''}`)
  verdict(`A5. la CA3 du ${periode.debut} enregistrée avec sa liquidation`, i.ok && dit === null, i.ok ? `l’écran refuse : ${dit}` : `la base refuse : ${i.refus}`)
  if (!i.ok) continue
  const d = lire().declarations.find((x) => x.periode_debut === periode.debut)!
  if (periode.fin >= FIN) continue
  const mois = Number(periode.fin.slice(5, 7)) + 1
  const montant = remboursement > 0 ? remboursement : aPayerDe(d)
  if (montant <= 0) continue
  const libelle = remboursement > 0 ? `VIR DGFIP REMBOURSEMENT CREDIT TVA ${periode.debut.slice(0, 7)}` : `PRLV DGFIP TVA ${periode.debut.slice(0, 7)}`
  const prevu: MouvementPrevu = { date: jour(mois, remboursement > 0 ? 14 : 20), libelle, montant: remboursement > 0 ? montant : -montant, compte: 'B' }
  mouvements.push(prevu)
  const [l] = lignesDe(DOSSIER, PRINCIPAL, SECOND, [prevu])
  const ligne = { ...l, piece_id: null, cotisation_id: null, categorie_id: null, emprunt_id: null, ventilee: false, prelevement_personnel: false, reglement_groupe: null } as unknown as LigneBancaire
  const ditPaiement = refusPaiementTva(ligne, d)
  const geste = remboursement > 0 ? `A5. le remboursement du crédit du ${periode.debut} (${montant} €) reçu sur le second compte (rapprocher_declaration_tva)` : `A5. le paiement de la TVA du ${periode.debut} (${montant} €) par le second compte (rapprocher_declaration_tva)`
  // La contre-épreuve, avant le vrai geste : la même écriture sous le plan du RÔLE (la jambe au 512000), que la base doit refuser.
  const auRole = jouer([{ tag: 't', corps: `begin ${insererLignes([l])}; perform rapprocher_declaration_tva('${l.id}', '${d.id}', ${js(ecritureDuPaiementTva(ligne, PLAN))}); raise exception using errcode = 'P0003', message = 'ACCEPTÉ'; exception when sqlstate 'P0003' then r := 'ACCEPTÉ'; end` }]).get('t')!
  verdict(`${remboursement > 0 ? 'A5. le remboursement' : 'A5. le paiement'} du ${periode.debut} : sa jambe au ${PLAN.banque} (le plan du rôle) refusée par la base`, !auRole.ok || auRole.retour !== 'ACCEPTÉ', 'la base ACCEPTE la jambe au 512 du rôle')
  const ip = jouer([
    { tag: 'import', corps: insererLignes([l]) },
    { tag: 'rapprochement', corps: `perform rapprocher_declaration_tva('${l.id}', '${d.id}', ${js(ecritureDuPaiementTva(ligne, planDe(lu, ligne)))})` },
  ])
  bilan(geste, ip)
  const ecrites = lire().brouillon.filter((e) => e.ligne_bancaire_id === l.id)
  const jambe = ecrites.find((e) => e.compte.startsWith('512'))
  verdict(geste, ip.get('rapprochement')!.ok && ditPaiement === null && jambe?.compte === BANQUE_B && ecrites.length === 2,
    !ip.get('rapprochement')!.ok ? `la base refuse : ${ip.get('rapprochement')!.refus}` : ditPaiement ? `l’écran refuse : ${ditPaiement}` : `l’écriture : ${ecrites.map((e) => `${e.compte} ${e.sens} ${e.montant}`).join(', ')}`)
  rapprochementsTva.push({ geste, ligneId: l.id })
}

// ── A6. Les relevés contrôlés de chaque mois, compte par compte ─────────────────────────────────────────────────────
function controler(d: string, comptes: readonly { id: string; debut: number; ouvert: string }[]) {
  const lu = lire(d)
  const gestes: Geste[] = []
  const soldes = new Map<string, number>()
  for (const c of comptes) {
    let solde = c.debut
    for (let m = 1; m <= 12; m++) {
      const du = lu.lignes.filter((l) => l.compte_bancaire_id === c.id && l.date.startsWith(`${ANNEE}-${deux(m)}`))
      const somme = du.reduce((s, l) => s + centimes(l.montant), 0)
      const debut = m === 1 ? c.ouvert : jour(m, 1)
      const fin = `${ANNEE}-${deux(m)}-${deux(new Date(Date.UTC(ANNEE, m, 0)).getUTCDate())}`
      gestes.push({ tag: `contrôle ${c.id.slice(-4)} ${m}`, corps: `insert into controles_releves_bancaires (dossier_id, compte_bancaire_id, source_fichier, solde_initial, solde_final, somme_mouvements, ecart, coherent, periode_debut, periode_fin) values ('${d}', '${c.id}', 'releve-${c.id.slice(-4)}-${ANNEE}-${deux(m)}.csv', ${solde / 100}, ${(solde + somme) / 100}, ${somme / 100}, 0, true, '${debut}', '${fin}')` })
      solde += somme
    }
    soldes.set(c.id, solde)
  }
  bilan(`les relevés contrôlés de ${d.slice(-5)}`, jouer(gestes))
  return soldes
}
const soldesA = controler(DOSSIER, [{ id: PRINCIPAL, debut: 500000, ouvert: OUVERTURE }, { id: SECOND, debut: 0, ouvert: `${ANNEE}-01-02` }])

// ── A7. Clôture, la concordance, `valider_exercice`, le FEC, le contrôleur, l'ouverture de 2026 par compte ─────────────
function valider(etape: string, d: string, modele: ModeleComptable, assujetti: boolean, soldes: Map<string, number>, principal: string, second: string, banqueB: string, gen: { ok: boolean }) {
  const lu = lire(d)
  const m = moteurs(lu, d)
  const validees = lu.pieces.filter((p) => p.statut === 'validee')
  const pourLa2035 = ecrituresDesVentesPourLa2035({ dossierId: d, ventesParLesFactures: false, facturesSources: m.ventes.sources, lecture: null, mode: modele.mode, plan: PLAN, banques: m.banques })
  if (pourLa2035.etat !== 'pret') throw new Error(`les ventes pour la 2035 : ${pourLa2035.etat}`)
  const declaration = calculerDeclaration2035(ANNEE, validees, lu.categories, [], [], [], assujetti, m.paiements, m.parts, lu.declarations, PLAN, m.ventes, pourLa2035.ecritures, m.recettesDeCaisse, ECRITURES_LIBRES_ABSENTES, SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS)
  const valeurs = valeursDesCases(declaration, AUCUNE_SAISIE_2035).valeurs
  const concordance = concordance2035(declaration, lu.brouillon, {
    piecesValidees: new Set(validees.map((x) => x.id)), piecesImmobilisees: new Set(), mouvementsDesVentesFacturees: mouvementsClassesParEncaissements(lu.lignes),
  }, null, SORTIES_ABSENTES_DE_LA_CONCORDANCE)
  if (modele.mode === 'tresorerie') console.log(`${etape}. la 2035 : ${['AA', 'AD', 'AG', 'BA', 'BB', 'BM', 'BR', 'CP', 'CR'].map((k) => `${k} ${valeurs.get(k) ?? 0}`).join(', ')} ; concordance ${concordance.concorde ? 'oui' : `NON ${JSON.stringify(concordance.ecarts).slice(0, 300)}`}`)
  const sourcesVides = { piecesCitees: AUCUNE_PIECE_CITEE, dossierId: d, factures: [], lignes: [], encaissements: [], parts: [], mouvements: lu.lignes, exemplaires: [], reprises: [] }
  const ventesDesExports = { ecritures: [], factures: [], encaissements: [] }
  const lettrage = lettrages(lu.brouillon, validees, [], modele, ventesDesExports)
  const tresorerie = modele.mode === 'tresorerie'
  const etat = prealablesDeValidation({
    notesDeFrais: { etat: 'sans_objet' as const }, facturesDejaPayees: { etat: 'sans_objet' as const }, annee: ANNEE, anneeCourante: ANNEE + 1, aujourdHui: `${ANNEE + 1}-01-20`, modele, assujettiTva: assujetti, anneesValidees: [],
    lectureIncomplete: null, ecrituresLibres: ECRITURES_LIBRES_ABSENTES, piecesValidees: validees, piecesAValider: lu.pieces.filter((p) => p.statut === 'a_valider'),
    categories: lu.categories, immobilisations: [], natures: [], ecritures: lu.brouillon, lignes: lu.lignes, ventilations: [], reglements: [], encaissees: [],
    cotisations: [], vehicules: [], emprunts: [], aNouveaux: lu.aNouveaux, soldesReportes: lu.soldesReportes, declarationsTva: lu.declarations, periodiciteTva: 'trimestrielle',
    comptesBancaires: { etat: 'lus', comptes: lu.comptes as never }, controlesReleves: lu.controles, doublonsTexte: [], facturesEmises: [], transmissions: [], facturesSources: m.ventes.sources,
    piecesCitees: m.ventes.piecesCitees,
    etatsDesVentes: etatsDesVentesFacturees({ sources: sourcesVides, brouillon: lu.brouillon, mode: modele.mode, plan: PLAN, banques: m.banques, anneesValidees: [], ventesParLesFactures: false }),
    ventesDeLaChecklist: ventesDeLaChecklist({ dossierId: d, etat: 'lue', sources: sourcesVides }, null), operationsDeCaisse: m.operationsDeCaisse,
    champsBnc: CHAMPS_BNC_EXPORTES === null ? { etat: 'non_exportes' } : {
      etat: 'exportes', entrees: { choix: CHAMPS_BNC_EXPORTES, registre: [], factures: [], cotisations: [], ventilations: [], acquisitions: new Map(), plan: PLAN },
    },
    declaration: tresorerie ? declaration : null, saisies2035: AUCUNE_SAISIE_2035, inventaire: INVENTAIRE_SANS_OBJET, conservation: AUCUNE_CONSERVATION, sorties: SORTIES_SANS_OBJET, conditionsDesSorties: CONDITIONS_DES_SORTIES_SANS_OBJET,
    concordance: tresorerie ? concordance : null,
    citationsDuRemede: citationsSansLecture({ etat: 'lus', comptes: lu.comptes as never }, lu.lignes, lu.controles, null),
  } as never)
  console.log(`${etape}. les préalables : ${etat.validable ? 'validable' : 'NON validable'} ; ${etat.prealables.map((p) => `${p.bloquant ? '[bloquant] ' : ''}${p.id} : ${p.message.slice(0, 200)}`).join(' | ') || 'aucun'}`)
  if (!etat.numerotation) { verdict(`${etape}. valider_exercice`, false, 'les préalables ne rendent pas la numérotation du FEC'); return null }
  const fecAvant = formaterFec(etat.numerotation, lettrage, modele.mode)
  const demande = demandeDeValidation(etat.numerotation, !tresorerie ? null : instantane2035(declaration, valeurs, arrondirPourFormulaire(valeurs, ANNEE), { nom: `DOSSIER ${RUN}`, activite: 'Ingénierie', siret: null }))
  const issue = jouer([{ tag: 'v', corps: `perform valider_exercice('${d}', ${ANNEE}, ${js(demande.p_lignes)}, ${js(demande.p_a_nouveaux)}, ${js(demande.p_declaration)})` }]).get('v')!
  console.log(`${etape}. valider_exercice : ${issue.ok ? 'ACCEPTÉ' : `REFUSÉ (« ${issue.refus.slice(0, 400)} »)`}`)
  const suite = !avec76 && !gen.ok
  if (etat.validable !== issue.ok && !(suite && !avec75)) constat(`${etape}. DISCORDANCE : l’écran dit ${etat.validable ? 'validable' : 'non validable'}, la base ${issue.ok ? 'valide' : `refuse (« ${issue.refus} »)`}`)
  const raison = issue.ok ? `l’écran dit non validable` : `la base refuse : ${issue.refus.slice(0, 200)}${etat.validable ? '' : ` (l’écran aussi : ${etat.prealables.filter((p) => p.bloquant).map((p) => p.id).join(', ')})`}`
  if (issue.ok && !etat.validable && suite && !avec75) verdicts.push({ geste: `${etape}. valider_exercice`, verdict: `défaut connu (75) : la base valide l’exercice sans les écritures des pièces que l’écran retient (${etat.prealables.filter((p) => p.bloquant).map((p) => p.id).join(', ')})` })
  else if (!issue.ok && suite) verdicts.push({ geste: `${etape}. valider_exercice`, verdict: `retenue, suite du défaut connu (76) : ${etat.prealables.filter((p) => p.bloquant).map((p) => p.id).join(', ') || issue.refus.slice(0, 120)}` })
  else verdict(`${etape}. valider_exercice`, issue.ok && etat.validable, raison)
  if (!issue.ok) return null
  const verdictApres = suite && !avec75
    ? (geste: string, ok: boolean, sinon: string) => verdicts.push({ geste, verdict: ok ? 'juste' : `suite du défaut connu (76, 75) : ${sinon}` })
    : verdict
  const apres = lire(d)
  const ex = apres.exercices.find((e) => e.annee === ANNEE)!
  const fecRelu = formaterFec(numerotationValidee(apres.brouillon.filter((e) => e.date <= FIN), apres.aNouveaux, ex.valide_le, CHAMPS_BNC_EXPORTES), lettrage, modele.mode)
  const sansValid = (s: string) => s.split(/\r?\n/).map((l) => l.split('\t').map((c, i) => (i === 15 ? '' : c)).join('\t')).join('\n')
  verdictApres(`${etape}. le FEC relu des colonnes figées égal au FEC composé`, sansValid(fecRelu) === sansValid(fecAvant), 'DIFFÉRENTS')
  const controle = controlerLeFec(new TextEncoder().encode(fecRelu), { exercice: ANNEE })
  console.log(`${etape}. le contrôleur : ${controle.lignes.length} lignes, ${controle.ecritures} écritures, ${controle.fautes.length} faute(s)${controle.fautes.length ? ` (${controle.fautes.slice(0, 5).join(' | ')})` : ''}, ${controle.remarques.length} remarque(s)`)
  verdictApres(`${etape}. le FEC jugé par outils/fec/controleur.mjs`, controle.fautes.length === 0, `${controle.fautes.length} faute(s) : ${controle.fautes.slice(0, 3).join(' | ')}`)
  if (modele.mode === 'tresorerie') {
    const face = confronterA2035(controle, Object.fromEntries(valeurs), null)
    verdictApres(`${etape}. le résultat du FEC égal à CP − CR`, centimes(String(face.resultat).replace(',', '.')) === centimes((valeurs.get('CP') ?? 0) - (valeurs.get('CR') ?? 0)), `FEC ${face.resultat}, 2035 ${(valeurs.get('CP') ?? 0) - (valeurs.get('CR') ?? 0)}`)
  }
  // Chaque 512 au relevé du 31/12 de SON compte, et son report à l'ouverture de 2026.
  for (const [compteId, banque] of [[principal, PLAN.banque], [second, banqueB]] as const) {
    const releve = soldes.get(compteId)!
    const auBrouillon = soldeAu(apres.brouillon, banque) + apres.aNouveaux.filter((a) => a.compte === banque).reduce((t, a) => t + (a.sens === 'debit' ? 1 : -1) * centimes(a.montant), 0)
    const reporte = apres.soldesReportes.filter((s) => s.compte === banque).reduce((t, s) => t + (s.sens === 'debit' ? 1 : -1) * centimes(s.montant), 0)
    console.log(`  ${banque} : relevé du 31/12 ${releve / 100}, écritures ${auBrouillon / 100}, reporté en ${ANNEE + 1} ${reporte / 100}`)
    verdictApres(`${etape}. le ${banque} au relevé du 31/12 de son compte, reporté à l'ouverture de ${ANNEE + 1}`, releve === auBrouillon && releve === reporte, `relevé ${releve / 100}, écritures ${auBrouillon / 100}, reporté ${reporte / 100}`)
  }
  return { apres, valeurs }
}
const valideA = valider('A7', DOSSIER, MODELE, true, soldesA, PRINCIPAL, SECOND, BANQUE_B, genA)
if (valideA) {
  const tva = valideA.apres.soldesReportes.filter((s) => /^445/.test(s.compte)).map((s) => `${s.compte} ${s.sens} ${s.montant}`)
  const d4 = valideA.apres.declarations.find((x) => x.periode_debut === `${ANNEE}-10-01`)!
  const attendu = aPayerDe(d4)
  const a445510 = valideA.apres.soldesReportes.filter((s) => s.compte === PLAN.tva_a_decaisser).reduce((t, s) => t + (s.sens === 'credit' ? 1 : -1) * centimes(s.montant), 0)
  console.log(`A7. l’ouverture de ${ANNEE + 1} : TVA ${tva.join(', ') || 'aucun 445'}`)
  verdict(`A7. la TVA du quatrième trimestre (${attendu} €) reportée au ${PLAN.tva_a_decaisser}, le 445830 soldé`, a445510 === centimes(attendu) && !valideA.apres.soldesReportes.some((s) => s.compte === PLAN.remboursement_tva_demande), `${tva.join(', ')}`)
}

// ══ B. L'ENGAGEMENT, À DEUX COMPTES ══════════════════════════════════════════════════════════════════════════════════
const MODELE_E = modeleDeTest('engagement')
const { second: SECOND_E, banqueB: BANQUE_BE } = creerLeDossier(DOSSIER_E, PRINCIPAL_E, 'ENGAGEMENT', `statut_tva = 'exonere', article_exoneration = 'cgi_261_4_1', mode_comptable = 'engagement'`)
const piecesE: Piece[] = []
const f1 = piece(DOSSIER_E, jour(3, 1), 'Fournisseur Epsilon', 1000, 0, 'achats_fournisseurs', piecesE)
const f2 = piece(DOSSIER_E, jour(4, 1), 'Fournisseur Zeta', 600, 0, 'achats_fournisseurs', piecesE)
const f3 = piece(DOSSIER_E, jour(9, 1), 'Fournisseur Eta', 450, 0, 'achats_fournisseurs', piecesE)
const mouvementsE: MouvementPrevu[] = [
  // F1 réglée par le second compte, 3 € de plus : l'écart de frais au 627 (sous min(2 %, 5 €)).
  { date: jour(3, 10), libelle: 'VIR FOURNISSEUR EPSILON', montant: -1003, compte: 'B', pieceId: f1.id },
  // F2 réglée en deux fois par le second compte.
  { date: jour(5, 5), libelle: 'VIR FOURNISSEUR ZETA ACOMPTE', montant: -250, compte: 'B', pieceId: f2.id },
  { date: jour(6, 5), libelle: 'VIR FOURNISSEUR ZETA SOLDE', montant: -350, compte: 'B', pieceId: f2.id },
  // F3 réglée par le principal (le témoin).
  { date: jour(9, 12), libelle: 'VIR FOURNISSEUR ETA', montant: -450, compte: 'A', pieceId: f3.id },
]
bilan('B1. le relevé et les trois factures d’achat', jouer([
  { tag: 'import', corps: insererLignes(lignesDe(DOSSIER_E, PRINCIPAL_E, SECOND_E, mouvementsE)) },
  { tag: 'pièces', corps: insererPieces(piecesE) },
]))
{
  const lu = lire(DOSSIER_E)
  // Le second règlement de F2 : « Associer » d'un mouvement à une pièce déjà rapprochée (le paiement partiel).
  verdict('B2. « Associer » les règlements (dont un partiel en deux fois) sur le second compte', bilan('B2. « Associer »', jouer(associer(lu, mouvementsE))), 'refusé')
}
const genE = generer('B3. « Générer » en engagement', DOSSIER_E, MODELE_E, false)
juger76('B3. « Générer » en engagement (facture au 401, règlements au 512 propre)', genE)
{
  const lu = lire(DOSSIER_E)
  const de = (p: Piece) => lu.brouillon.filter((e) => e.piece_id === p.id)
  const solde401 = (es: readonly EcritureBrouillon[]) => es.filter((e) => e.compte.startsWith('401')).reduce((t, e) => t + (e.sens === 'debit' ? 1 : -1) * centimes(e.montant), 0)
  const fmt = (es: readonly EcritureBrouillon[]) => es.map((e) => `${e.date} ${e.compte} ${e.sens === 'debit' ? 'D' : 'C'} ${Number(e.montant).toFixed(2)}`).join(' ; ')
  for (const p of [f1, f2, f3]) console.log(`  ${p.tiers} : ${fmt(de(p)) || 'AUCUNE'}`)
  if (genE.ok) {
    const e1 = de(f1)
    verdict('B3a. F1 : 401 au montant de la facture, l’écart de 3 € au 627, la banque au 512 propre',
      e1.some((e) => e.compte === BANQUE_BE && e.sens === 'credit' && centimes(e.montant) === 100300) && e1.some((e) => e.compte.startsWith('627') && centimes(e.montant) === 300)
        && solde401(e1) === 0, fmt(e1))
    const e2 = de(f2)
    verdict('B3b. F2 : deux règlements au 512 propre, le 401 soldé', e2.filter((e) => e.compte === BANQUE_BE).length === 2 && solde401(e2) === 0, fmt(e2))
    verdict('B3c. F3 (le principal) : la banque au 512 du rôle', de(f3).some((e) => e.compte === PLAN.banque), fmt(de(f3)))
    const lettre = lettrages(lu.brouillon, lu.pieces, [], MODELE_E, { ecritures: [], factures: [], encaissements: [] })
    const lettrees = new Set([...lettre.keys()].map((id) => lu.brouillon.find((e) => e.id === id)?.piece_id))
    verdict('B3d. le lettrage déduit : chaque facture lettrée au 401', [f1, f2, f3].every((p) => lettrees.has(p.id)), `${lettre.size} ligne(s) lettrée(s)`)
  }
}
const soldesE = controler(DOSSIER_E, [{ id: PRINCIPAL_E, debut: 500000, ouvert: OUVERTURE }, { id: SECOND_E, debut: 0, ouvert: `${ANNEE}-01-02` }])
valider('B4', DOSSIER_E, MODELE_E, false, soldesE, PRINCIPAL_E, SECOND_E, BANQUE_BE, genE)

// ══ C. CE QUE L'ASSISTANT LIT DE CE DOSSIER ═════════════════════════════════════════════════════════════════════════
{
  const source = readFileSync(new URL('../../supabase/functions/agent-comptable/index.ts', import.meta.url), 'utf8')
  const bornes = (nom: string) => {
    const debut = source.indexOf(`// ── DÉBUT ${nom}`)
    const fin = source.indexOf(`// ── FIN ${nom}`)
    if (debut < 0 || fin < debut) throw new Error(`bornes du bloc ${nom} introuvables`)
    return source.slice(debut, fin)
  }
  const executer = <T,>(bloc: string, noms: string): T => new Function(`${ts.transpileModule(bloc, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText}\nreturn { ${noms} }`)() as T
  interface CopieDesBanques { COMPTES_BANCAIRES_PREVUS: boolean; banquesDuDossier: typeof banquesDuDossier; banqueDuMouvement: (l: { date: string; compte_bancaire_id?: string | null }, b: BanquesDuDossier) => { compte: string } | { refus: string } }
  const copie = executer<CopieDesBanques>(blocDesBanques(source), 'COMPTES_BANCAIRES_PREVUS, banquesDuDossier, banqueDuMouvement')
  type Detecteur = (e: EcritureBrouillon[], l: LigneBancaire[], f: string | null, p: typeof PLAN, b: BanquesDuDossier) => { id: string }[]
  const detecteurs = executer<{ paiementsTvaDesynchronises: Detecteur }>(
    `${bornes('VALIDATION')}\n${blocDesBanques(source)}\n${bornes('AFFECTATION')}\n${bornes('COMPTE DE BILAN')}\n${bornes('LIQUIDATION TVA')}`, 'paiementsTvaDesynchronises')
  const debutAnalyse = source.indexOf('// ---- Dupliqué depuis src/lib/ecritures.ts')
  const finAnalyse = source.indexOf('\n}\n', source.indexOf('function analyserEcritures(', debutAnalyse))
  type Analyse = (e: EcritureBrouillon[], a: unknown[], assujetti: boolean, paiements: unknown, m: ModeleComptable, f: string | null, exemplaires: ReadonlySet<string>, b: BanquesDuDossier, parts: unknown) => { piecesDesynchronisees: Piece[]; piecesSansContrepartie: string[] }
  const analyse = executer<{ analyserEcritures: Analyse; paiementsDesPieces: typeof paiementsDesPieces }>(source.slice(debutAnalyse, finAnalyse + 2), 'analyserEcritures, paiementsDesPieces')

  // Les lectures de la fonction : au jeton du chef (`appelant`), les comptes (lireLesComptesDuDossier) et le plan ; à la clé
  // du service (`admin`), le relevé et le brouillon. Le dossier A s'il est validé dans cette base, sinon tel qu'il est.
  const sousLeChef = (sql: string) => requete(`set role authenticated;\nselect set_config('request.jwt.claims', ${lit(JETON(CHEF))}, false);\n${sql}`).split('\n').slice(1).join('\n')
  const comptesLus = JSON.parse(sousLeChef(`select coalesce(json_agg(x order by id), '[]') from (select id, dossier_id, principal, compte, compte_propre_depuis from comptes_bancaires where dossier_id = '${DOSSIER}') x`)) as { id: string; dossier_id: string; principal: boolean; compte: string | null; compte_propre_depuis: string | null }[]
  const planLu = JSON.parse(sousLeChef(`select coalesce(json_agg(x), '[]') from plan_du_dossier('${DOSSIER}') x`)) as { role: string; compte: string }[]
  console.log(`C1. au jeton du chef : ${comptesLus.length} compte(s) (${comptesLus.map((c) => `${c.principal ? 'principal' : c.compte} depuis ${c.compte_propre_depuis ?? '—'}`).join(', ')}) ; plan_du_dossier : ${planLu.length} rôle(s), banque ${planLu.find((r) => r.role === 'banque')?.compte}`)
  verdict('C1. l’assistant lit les deux comptes et le plan au jeton du chef', copie.COMPTES_BANCAIRES_PREVUS && comptesLus.length === 2 && planLu.find((r) => r.role === 'banque')?.compte === PLAN.banque,
    `${comptesLus.length} compte(s), drapeau ${copie.COMPTES_BANCAIRES_PREVUS}`)
  const banques = copie.banquesDuDossier({ etat: 'lus', comptes: comptesLus.map(({ id, principal, compte, compte_propre_depuis }) => ({ id, principal, compte, compte_propre_depuis })) } as never, PLAN)
  const lu = lire()
  // La banque de chaque mouvement selon SA copie, contre celle de la base (`compte_de_banque_du_mouvement`) et de src/lib.
  const enBase = new Map((JSON.parse(requete(`select coalesce(json_agg(json_build_object('id', id, 'b', compte_de_banque_du_mouvement(id))), '[]') from lignes_bancaires where dossier_id = '${DOSSIER}'`)) as { id: string; b: string }[]).map((x) => [x.id, x.b]))
  const ecarts = lu.lignes.filter((l) => {
    const b = copie.banqueDuMouvement(l, banques)
    const attendu = compteDeBanqueDuMouvement(lu.comptes.find((c) => c.id === l.compte_bancaire_id) as never, l.date, PLAN.banque)
    return !('compte' in b) || b.compte !== enBase.get(l.id) || b.compte !== attendu
  })
  const auB = lu.lignes.filter((l) => { const b = copie.banqueDuMouvement(l, banques); return 'compte' in b && b.compte === BANQUE_B }).length
  verdict(`C2. la copie de l’assistant rend la banque de chaque mouvement (${lu.lignes.length}, dont ${auB} au ${BANQUE_B}) comme la base`, ecarts.length === 0 && auB === lu.lignes.filter((l) => l.compte_bancaire_id === SECOND).length, `${ecarts.length} écart(s)`)
  // Ses détecteurs, sur ce que la base porte : aucun paiement de TVA, aucune pièce désynchronisés ; puis une jambe de banque
  // d'un paiement du second compte plantée au 512 du rôle, qu'ils doivent dire.
  const paiementsTva = detecteurs.paiementsTvaDesynchronises(lu.brouillon, lu.lignes, null, PLAN, banques)
  const plante = lu.brouillon.map((e) => (e.ligne_bancaire_id === rapprochementsTva[0]?.ligneId && e.compte === BANQUE_B ? { ...e, compte: PLAN.banque } : e))
  const planteDit = detecteurs.paiementsTvaDesynchronises(plante, lu.lignes, null, PLAN, banques)
  verdict('C3. les paiements de TVA du second compte : aucun dit à réécrire, la jambe plantée au 512 du rôle dite', rapprochementsTva.length > 0 && paiementsTva.length === 0 && planteDit.length === 1,
    `${paiementsTva.length} dit(s) sur la base, ${planteDit.length} sur la plantée`)
  const m = moteurs(lu)
  const aComptabiliser = piecesAComptabiliser(lu.pieces.filter((p) => p.statut === 'validee'), lu.categories, new Map(), m.ventes.sources)
  const paiementsCopie = analyse.paiementsDesPieces(lu.lignes, [], [], [])
  const res = analyse.analyserEcritures(lu.brouillon, aComptabiliser as never, true, paiementsCopie, MODELE, null, new Set(), banques, PARTS_PERSONNELLES_ABSENTES)
  const pieceB = lu.lignes.find((l) => l.compte_bancaire_id === SECOND && l.piece_id)?.piece_id
  const planteP = lu.brouillon.map((e) => (e.piece_id === pieceB && e.compte === BANQUE_B ? { ...e, compte: PLAN.banque } : e))
  const resP = analyse.analyserEcritures(planteP, aComptabiliser as never, true, paiementsCopie, MODELE, null, new Set(), banques, PARTS_PERSONNELLES_ABSENTES)
  if (genA.ok) verdict('C4. les pièces du second compte : aucune dite désynchronisée, la contrepartie plantée au 512 du rôle dite',
    res.piecesDesynchronisees.length === 0 && res.piecesSansContrepartie.length === 0 && resP.piecesDesynchronisees.some((p) => p.id === pieceB),
    `${res.piecesDesynchronisees.length} désynchronisée(s), ${res.piecesSansContrepartie.length} sans contrepartie ; plantée : ${resP.piecesDesynchronisees.length}`)
  else verdicts.push({ geste: 'C4. l’analyse des pièces par la copie de l’assistant', verdict: `non jugée : « Générer » refusé (défaut connu (76)) ; ${res.piecesSansContrepartie.length} pièce(s) dites sans contrepartie` })
  // Ce que src/lib dit des mêmes paiements de TVA (le témoin du détecteur copié).
  verdict('C5. src/lib (paiementsTvaDesynchronises) d’accord avec la copie', paiementsTvaDesynchronises(lu.brouillon, lu.lignes, null, PLAN, m.banques).length === paiementsTva.length, 'désaccord')
}

console.log('\nTABLE')
for (const v of verdicts) console.log(`  ${v.geste} | ${v.verdict}`)
console.log(`\nRÉSUMÉ — ${refus.length} refus, ${constats.length} constat(s) : ${[...refus.map((r) => `[${r.etape}] ${r.tag} : ${r.refus.slice(0, 200)}`), ...constats].map((s) => `\n  ${s}`).join('') || 'aucun'}`)
console.log(`Dossiers ${DOSSIER} et ${DOSSIER_E} (cabinet ${CABINET}) laissés dans la réplique.`)
