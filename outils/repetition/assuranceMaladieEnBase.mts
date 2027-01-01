// L'ASSURANCE MALADIE ÉPROUVÉE EN BASE (25/12/2026, `--assurance-maladie`) — le domaine que conçoivent les conceptions 53 et 59
// (NOE1 à NOE6, BOR1 à BOR6) et qu'aucune passe de répétition n'avait encore rejoué en base. Un dossier FICTIF de praticien de
// santé (NAF 86.21Z, en trésorerie, exonéré), première année tenue 2025, écrit dans une RÉPLIQUE sous la session d'un chef de
// cabinet jetable et d'un accès client « Banque », chaque geste par la fonction de l'application (le module de src/lib/ que
// l'écran appelle, puis la même fonction SQL par le PostgREST de poche), ce que l'écran juge avant le clic confronté à ce que la
// base répond :
//
//   (A) le cabinet, les comptes, le dossier, les relevés de 2025 et du premier semestre 2026 (CSV), la section offerte ;
//   (B) l'import des paiements (un export CSV FICTIF, lu par le réglage de colonnes de la section NOE4, ses colonnes de texte — un
//       nom, un numéro de facture, un numéro de lot, des jetons — jamais choisies) : ce que l'écran annonce avant le clic contre ce
//       que la base garde, au centime, agrégé à la main ; la virgule, le point, l'espace des milliers, trois décimales écartées ; un
//       rejet, une part en attente, un indu (une régularisation), un forfait ; le même fichier deux fois ; le catalogue et les lignes
//       des tables, qu'aucun jeton n'atteint ;
//   (C) l'association aux crédits du relevé : le lot « Associer les concordances », un crédit proposé associé d'un clic, un crédit
//       pour deux journées, deux crédits pour une journée (les deux parts), l'écart, le défait, un crédit rapproché d'une pièce,
//       un crédit écarté, un débit pour un indu, la catégorie habituelle proposée ; la 2035 recalculée avant et après, égale ;
//   (D) le remplacement d'une journée non associée (et sa trace), celui d'une journée associée, refusé ;
//   (E) les droits : le client sans « Banque », un membre de l'équipe non affecté, le chef d'un autre cabinet ; le module fermé ;
//   (F) la validation de 2025 avec ses associations, puis ce qui est figé ; un fichier à cheval sur l'exercice validé ;
//   (G) le facturé (BOR4) : les bordereaux (un PDF FICTIF ouvert par pdf.js), « probablement déjà importé », le même lot deux fois,
//       le retrait d'un import, un lot d'un exercice validé ; la purge de minimisation, puis un nouvel import ;
//   (H) les cinq contrôles (NOE6) et « ce que l'assurance maladie doit » (BOR5), recalculés à la main sur les lignes de la base ;
//   (I) la sauvegarde, la suppression et la restauration : ce que la sauvegarde porte, et ce qu'elle ne porte pas (la clé des lots).
//   (V) un second dossier, basculé : le crédit réservé puis classé par l'encaissement d'une facture source, qui ne s'associe pas.
//
// Chaque verdict : PASSE (le geste attendu accepté des deux côtés), REFUSÉ (le refus attendu, l'écran et la base d'accord), DIT (ce que
// l'écran dit et qui est juste, ou un choix écrit de la conception), DÉFAUT (l'écran et la base en désaccord, ou un chiffre faux),
// QUESTION (un choix qui revient au cabinet). L'outil sort 1 s'il compte un DÉFAUT.
//
// Mode d'emploi, depuis la racine du dépôt, la réplique ET le lanceur sous une horloge de février 2027 (libfaketime) — la base refuse
// de valider un exercice qui n'est pas clos :
//
//     env LD_PRELOAD=/usr/lib/x86_64-linux-gnu/faketime/libfaketimeMT.so.1 FAKETIME="@2027-02-10 10:00:00" \
//       node outils/repetition/lancer.mjs --assurance-maladie postgresql://postgres@localhost:<port>/<base>
//
// La purge de minimisation demande un exercice validé depuis un an : l'outil recule la date de validation de 2025 de treize mois,
// sous le super-utilisateur de la réplique (une horloge déplacée, rien d'autre). L'outil REFUSE une base nommée `postgres`.
// Le récit : HISTORIQUE.md, 25/12/2026, « L'ASSURANCE MALADIE ÉPROUVÉE EN BASE ».

import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import type { Categorie, ControleReleveBancaire, EcritureBrouillon, ExerciceValide, LigneBancaire, Piece, SoldeReporte, ANouveau } from '../../src/lib/types'
import { MODELE as MODELE_TIRE, PLAN_DES_SORTIES } from '../../src/test/repetitionTiree'
import { brancherLaPoche, supabase as poche } from './postgrestDePoche.mts'
import { lireLeReleveCommeLOnglet, csvCaisseEpargne, enWindows1252, type OperationDuFichier, type ReleveLu } from './fichiersDuPraticien.mts'
import { enregistrerControleReleve } from '../../src/lib/controlesReleves'
import { aujourdHuiAParis } from '../../src/lib/format'
import { banquesDuDossier, planDuMouvement, type BanquesDuDossier } from '../../src/lib/banqueDuMouvement'
import { ecritureDuMouvement, refusAffectation } from '../../src/lib/affectationBanque'
import { paiementsDesPieces } from '../../src/lib/rattachement'
import { partsDuReleve } from '../../src/lib/partsDuReleve'
import { recettesDeCaisseDuDossier, recettesPourLesMoteurs, type CaisseLue } from '../../src/lib/recettesDeCaisse'
import { operationsDeCaisseDuDossier, operationsPourLesControles } from '../../src/lib/controlesDeLaCaisse'
import { SANS_ACOMPTE, ventesFacturees } from '../../src/lib/ventesFacturees'
import { AUCUNE_PIECE_CITEE } from '../../src/lib/facturesSources'
import { ecrituresDesVentesPourLa2035, etatsDesVentesFacturees, mouvementsClassesParEncaissements } from '../../src/lib/ecrituresVentesFactureesEcran'
import { acquisitionsDesBiens } from '../../src/lib/amortissements'
import { calculerDeclaration2035 } from '../../src/lib/declaration2035'
import { arrondirPourFormulaire, valeursDesCases } from '../../src/lib/cases2035'
import { AUCUNE_SAISIE_2035 } from '../../src/lib/saisies2035'
import { concordance2035, sortiesDeLaConcordance } from '../../src/lib/concordance2035'
import { prealablesDeValidation } from '../../src/lib/prealablesValidation'
import { ventesDeLaChecklist } from '../../src/lib/ventesDeLaChecklist'
import { INVENTAIRE_SANS_OBJET } from '../../src/lib/inventaireDeLaValidation'
import { AUCUNE_CONSERVATION } from '../../src/lib/departDuClient'
import { sortiesDeLaValidation, type ConditionsDesSorties } from '../../src/lib/sortiesDeLaValidation'
import { ECRITURES_LIBRES_ABSENTES } from '../../src/lib/ecrituresLibresDesExports'
import { CHAMPS_BNC_EXPORTES } from '../../src/lib/champsBncExportes'
import { demandeDeValidation, frontiereDeValidation, instantane2035 } from '../../src/lib/validationExercice'
import { citationsSansLecture } from '../../src/lib/relevesRetenusParLeRemede'
import type { CompteDuReleve } from '../../src/lib/importParCompte'
import { partsPersonnellesPourLesMoteurs } from '../../src/lib/partsPersonnellesDesMoteurs'
import { VEHICULES_AU_REEL_ABSENTS } from '../../src/lib/vehiculesAuReelDeLa2035'
import { PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES } from '../../src/lib/partProfessionnelleDesBiens'
import { ECRITURES_DES_SORTIES_PREVUES } from '../../src/lib/rolesDeLaSortie'
import { lireLesSortiesDImmobilisationsSelon } from '../../src/lib/sortiesDImmobilisationsLecture'
import { exporterDossier, restaurerSauvegarde, verifierRestauration } from '../../src/lib/sauvegardeDonnees'
import { supprimerDossierDefinitivement } from '../../src/lib/suppressionDossier'
import { enregistrerLePaquetTelecharge } from '../../src/lib/departDuClientLecture'
import { messageErreur } from '../../src/lib/messageErreur'
import { mentionTva } from '../../src/lib/statutTva'
// Le domaine de l'assurance maladie.
import { decoderLeFichier, decouperLeFichier, separateurPropose, tableauDuFichier } from '../../src/lib/contactsImportFichier'
import {
  aLaFormeDUnEnTete, importAEnvoyer, lireLesPaiements, refusAvantLEnvoi, refusDeLImport, refusDuReglage as refusDuReglageDesPaiements,
  type ImportAEnvoyer, type LectureDesPaiements,
} from '../../src/lib/paiementsAssuranceMaladie'
import { confirmationDeLImport, reglageChoisi, reglageVide, type ReglageDUnePartALEcran } from '../../src/lib/paiementsAssuranceMaladieVue'
import { lireLesPaiementsAssuranceMaladie } from '../../src/lib/paiementsAssuranceMaladieLecture'
import { remplacementDesJournees, refusDuRemplacementAvantLEnvoi } from '../../src/lib/remplacementDesJourneesAssuranceMaladie'
import { assuranceMaladieDeLaFiche, confirmationDuLot, rapprochementDeLOnglet } from '../../src/lib/associationsAssuranceMaladieVue'
import { rapprocherLesPaiements, refusDeLAssociation, refusDuRetraitDAssociation, type GroupeAAssocier, type RapprochementCalcule } from '../../src/lib/rapprochementAssuranceMaladie'
import { categorieHabituelleDuCredit } from '../../src/lib/categorieHabituelleAssuranceMaladie'
import { controlesDeLAssuranceMaladie, nombresDesControles, type MouvementControle } from '../../src/lib/controlesAssuranceMaladie'
import { sectionAssuranceMaladie } from '../../src/lib/sectionAssuranceMaladie'
import { estOuvert } from '../../src/lib/modulesDuCabinet'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { lireLeBordereauDeTeletransmission, type OuvrirLeBordereau, type TacheDeTextePdfJs } from '../../src/lib/bordereauDeTeletransmissionLecture'
import { factureDesBordereaux } from '../../src/lib/factureAssuranceMaladie'
import { corpsDeLImportDuFacture } from '../../src/lib/importDuFactureAssuranceMaladie'
import { choixRetenus, fichiersDeLEnvoi, organismesAChoisir, refusAvantLEnvoiDuFacture } from '../../src/lib/factureAssuranceMaladieVue'
import { lotsDejaImportesDits, lotsProbablementDejaImportes } from '../../src/lib/lotsProbablementDejaImportes'
import { lireLeFactureAssuranceMaladie } from '../../src/lib/factureAssuranceMaladieLecture'
import { duContrePaye, JOURS_DU_DELAI_DE_PAIEMENT } from '../../src/lib/duContrePaye'
import { avisDuCompte, EN_FACE_DIT, fenetreProposee, phraseDuPayeAPart } from '../../src/lib/duContrePayeVue'
import { lireLaPurgeable, purgerLesEmpreintes } from '../../src/lib/purgesDeMinimisation'
import { pdfDesBordereaux, type LotDeLaDemonstration } from '../demonstration/bordereaux.mts'

const PLAN = PLAN_DES_SORTIES
const MODELE = { ...MODELE_TIRE, plan: PLAN }

// ── Les arguments, la base, l'horloge ─────────────────────────────────────────────────────────────────────────────────
const adresse = process.argv.slice(2).find((a) => !a.startsWith('--'))
if (!adresse) throw new Error('Donnez l’adresse de la base : postgresql://postgres@localhost:<port>/<base>.')
const nomDeLaBase = new URL(adresse).pathname.replace(/^\//, '')
if (nomDeLaBase === '' || nomDeLaBase === 'postgres') throw new Error(`Base « ${nomDeLaBase} » refusée : l’outil écrit, il ne joue que sur une réplique.`)
const AUJOURDHUI = aujourdHuiAParis()
const RUN = randomBytes(4).toString('hex')
const CHEF = `${RUN}-0000-4000-9000-000000000001`
const CABINET = `${RUN}-0000-4000-9000-000000000002`
const CLIENT_BANQUE = `${RUN}-0000-4000-9000-000000000003`
const CLIENT_SANS_BANQUE = `${RUN}-0000-4000-9000-000000000004`
const MEMBRE = `${RUN}-0000-4000-9000-000000000005`
const AUTRE_CHEF = `${RUN}-0000-4000-9000-000000000006`
const AUTRE_CABINET = `${RUN}-0000-4000-9000-000000000007`
const SUPER = `${RUN}-0000-4000-9000-000000000009`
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
const json = <T,>(sql: string): T => JSON.parse(requete(sql)) as T
if (AUJOURDHUI <= '2027-01-31') throw new Error(`L’outil se joue sous une horloge de février 2027 au moins (libfaketime) : aujourd’hui ${AUJOURDHUI}.`)
if (requete(`select (now() at time zone 'Europe/Paris')::date > '2027-01-31'`) !== 't') throw new Error('Le serveur de la réplique ne tourne pas sous une horloge de février 2027 au moins (libfaketime).')

// ── Les verdicts ────────────────────────────────────────────────────────────────────────────────────────────────────
type Genre = 'PASSE' | 'REFUSÉ' | 'DIT' | 'DÉFAUT' | 'QUESTION'
const verdicts: { geste: string; genre: Genre; detail: string }[] = []
function verdict(geste: string, genre: Genre, detail = '') {
  verdicts.push({ geste, genre, detail })
  console.log(`  [${genre}] ${geste}${detail ? ` — ${detail.slice(0, 700)}` : ''}`)
}
const attendu = (geste: string, ok: boolean, sinon: string, detail = '') => verdict(geste, ok ? 'PASSE' : 'DÉFAUT', ok ? detail : sinon)
interface Issue { ok: boolean; refus: string; code: string; data?: unknown }
const issueDe = (error: { code?: string | null; message?: string } | null, data?: unknown): Issue =>
  error ? { ok: false, refus: `${error.code ?? ''} ${String(error.message ?? '')}`.trim(), code: String(error.code ?? ''), data } : { ok: true, refus: '', code: '', data }
async function rpc(fonction: string, args: Record<string, unknown>, sous = CHEF): Promise<Issue> {
  brancherLaPoche(adresse!, sous)
  const { data, error } = await poche.rpc(fonction, args)
  return issueDe(error as never, data)
}
/** L'écran refuse-t-il ce que la base refuse ? `dit` : ce que l'écran dit avant le clic (nul : il laisse partir). */
function confronter(geste: string, dit: string | null, i: Issue, attenduRefuse: boolean) {
  if (dit !== null && i.ok) verdict(geste, 'DÉFAUT', `l’écran refuse (« ${dit} »), la base ACCEPTE`)
  else if (dit === null && !i.ok) verdict(geste, 'DÉFAUT', `l’écran laisse partir, la base refuse (« ${i.refus} »)`)
  else if (dit !== null) verdict(geste, attenduRefuse ? 'REFUSÉ' : 'DÉFAUT', `écran « ${dit} » ; base « ${i.refus} »`)
  else verdict(geste, attenduRefuse ? 'DÉFAUT' : 'PASSE', attenduRefuse ? 'accepté des deux côtés, un refus était attendu' : '')
}
/** Un refus d'accès attendu : 42501, ou rien d'écrit. */
function refusDAcces(geste: string, i: Issue) {
  verdict(geste, !i.ok && i.code === '42501' ? 'REFUSÉ' : 'DÉFAUT', i.ok ? 'la base ACCEPTE' : i.refus)
}
const C = (n: number | string | null | undefined) => Math.round(Number(n ?? 0) * 100)
const euros = (c: number) => (c / 100).toFixed(2)
const deux = (n: number) => String(n).padStart(2, '0')
const jjmmaaaa = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
const decaler = (iso: string, jours: number) => {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + jours)
  return d.toISOString().slice(0, 10)
}

// ── Le cabinet jetable, ses comptes, un second cabinet ────────────────────────────────────────────────────────────────
requete(`begin;\n${readFileSync(new URL('../../supabase/schema/reprise/categories_communes.sql', import.meta.url), 'utf8')}\ncommit;`)
const MODULES = "array['tenue','facturation','assurance_maladie','assistant','facture_electronique','connexion_bancaire','honoraires','espace_client']"
requete(`insert into auth.users (id, email) values ('${CHEF}', 'chef-${RUN}@repetition.invalid'), ('${SUPER}', 'super-${RUN}@repetition.invalid'),
  ('${CLIENT_BANQUE}', 'banque-${RUN}@repetition.invalid'), ('${CLIENT_SANS_BANQUE}', 'sans-banque-${RUN}@repetition.invalid'),
  ('${MEMBRE}', 'membre-${RUN}@repetition.invalid'), ('${AUTRE_CHEF}', 'autre-${RUN}@repetition.invalid');
insert into super_admins (user_id) values ('${SUPER}');
insert into cabinets (id, nom) values ('${CABINET}', 'Cabinet de répétition ${RUN}'), ('${AUTRE_CABINET}', 'Autre cabinet ${RUN}');
insert into cabinet_admins (user_id, cabinet_id, role, email) values ('${CHEF}', '${CABINET}', 'comptable_en_chef', 'chef-${RUN}@repetition.invalid'),
  ('${MEMBRE}', '${CABINET}', 'comptable', 'membre-${RUN}@repetition.invalid'), ('${AUTRE_CHEF}', '${AUTRE_CABINET}', 'comptable_en_chef', 'autre-${RUN}@repetition.invalid');
insert into options_des_cabinets (cabinet_id, module, ouverte) select c, m, true from unnest(${MODULES}) m, unnest(array['${CABINET}', '${AUTRE_CABINET}']::uuid[]) c
  on conflict (cabinet_id, module) do update set ouverte = true;`)
const communes = json<Categorie[]>(`select coalesce(json_agg(c), '[]') from categories c where dossier_id is null`)
const cat = (code: string) => { const k = communes.find((c) => c.code === code); if (!k) throw new Error(`la catégorie commune ${code} manque`); return k }
console.log(`Base « ${nomDeLaBase} », exécution ${RUN}, aujourd’hui ${AUJOURDHUI}.`)

async function nouveauDossier(nom: string, debutActivite: string, codeNaf = '86.21Z'): Promise<string> {
  const id = nouvelId(0)
  brancherLaPoche(adresse!, CHEF)
  const { error } = await poche.from('dossiers').insert({ id, nom: `${nom} ${RUN}`, cabinet_id: CABINET, code_naf: codeNaf, libelle_naf: 'Activité des médecins généralistes',
    premiere_annee_tenue: 2025, statut_tva: 'exonere', article_exoneration: 'cgi_261_4_1', mode_comptable: 'tresorerie' })
  if (error) throw new Error(`le dossier ${nom} : ${error.code} ${error.message}`)
  const d = await poche.from('debuts_d_activite').insert({ dossier_id: id, date_debut: debutActivite })
  if (d.error) throw new Error(`le début d’activité de ${nom} : ${d.error.code} ${d.error.message}`)
  return id
}
function accesClient(compte: string, dossier: string, banque: boolean) {
  requete(`insert into memberships (user_id, dossier_id, role, email, droit_dossier, droit_banque) values ('${compte}', '${dossier}', 'client', '${compte.slice(-4)}-${RUN}@repetition.invalid', true, ${banque});`)
}

// ── La lecture d'un dossier, comme les écrans ─────────────────────────────────────────────────────────────────────────
interface CompteLu extends CompteDuReleve { dossier_id: string }
interface Lu {
  pieces: Piece[]; categories: Categorie[]; lignes: LigneBancaire[]; brouillon: EcritureBrouillon[]; aNouveaux: ANouveau[]
  controles: ControleReleveBancaire[]; comptes: CompteLu[]; exercices: ExerciceValide[]; soldesReportes: SoldeReporte[]
}
function lire(d: string): Lu {
  const t = (table: string, filtre = `dossier_id = '${d}'`, ordre = 'id') => `'${table}', (select coalesce(json_agg(x order by ${ordre}), '[]') from ${table} x where ${filtre})`
  const o = json<Record<string, unknown[]>>(`select json_build_object(${[
    t('pieces'), t('categories', `dossier_id = '${d}' or dossier_id is null`), t('lignes_bancaires', undefined, 'date, id'), t('ecritures_brouillon'),
    t('a_nouveaux'), t('controles_releves_bancaires'), t('comptes_bancaires'), t('exercices_valides', undefined, 'annee'), t('soldes_reportes'),
  ].join(', ')})`)
  return {
    pieces: o.pieces as Piece[], categories: o.categories as Categorie[],
    lignes: (o.lignes_bancaires as LigneBancaire[]).map((l) => ({ ...l, montant: Number(l.montant) })),
    brouillon: (o.ecritures_brouillon as EcritureBrouillon[]).map((e) => ({ ...e, montant: Number(e.montant) })),
    aNouveaux: (o.a_nouveaux as ANouveau[]).map((a) => ({ ...a, montant: Number(a.montant) })),
    controles: (o.controles_releves_bancaires as ControleReleveBancaire[]).map((k) => ({ ...k, solde_initial: Number(k.solde_initial), solde_final: Number(k.solde_final), somme_mouvements: Number(k.somme_mouvements), ecart: Number(k.ecart) })),
    comptes: o.comptes_bancaires as CompteLu[], exercices: o.exercices_valides as ExerciceValide[],
    soldesReportes: (o.soldes_reportes as SoldeReporte[]).map((s) => ({ ...s, montant: Number(s.montant) })),
  }
}
const valides = (lu: Lu) => lu.exercices.map((e) => e.annee)
const banquesDe = (lu: Lu): BanquesDuDossier => banquesDuDossier({ etat: 'lus', comptes: lu.comptes }, PLAN)
function planDe(lu: Lu, l: Pick<LigneBancaire, 'date' | 'compte_bancaire_id'>) {
  const p = planDuMouvement(PLAN, l, banquesDe(lu))
  if ('refus' in p) throw new Error(`la banque du mouvement ne se sait pas : ${p.refus}`)
  return p.plan
}
const caisseVide = (d: string): CaisseLue => ({ dossierId: d, enBase: true, lignes: [], complete: true, motif: null })
function moteurs(lu: Lu, d: string) {
  const banques = banquesDe(lu)
  const paiements = paiementsDesPieces(lu.lignes, [], [], [])
  const ventes = ventesFacturees({ piecesCitees: AUCUNE_PIECE_CITEE, dossierId: d, factures: [], lignes: [], encaissements: [], parts: [], acomptes: SANS_ACOMPTE })
  const recettesDeCaisse = recettesPourLesMoteurs(recettesDeCaisseDuDossier(caisseVide(d), d, lu.categories, true))!
  const operationsDeCaisse = operationsPourLesControles(operationsDeCaisseDuDossier(caisseVide(d), d))!
  const validees = lu.pieces.filter((p) => p.statut === 'validee')
  const parts = partsPersonnellesPourLesMoteurs(validees)
  if (parts === null) throw new Error('la part personnelle d’une pièce ne se lit pas')
  return { banques, paiements, ventes, recettesDeCaisse, operationsDeCaisse, validees, parts, partsReleve: partsDuReleve(lu.lignes, lu.categories, [], true) }
}

// ── Les gestes de l'onglet Banque ─────────────────────────────────────────────────────────────────────────────────────
async function importer(d: string, nom: string, octets: Uint8Array): Promise<{ lecture: ReleveLu; erreur: string | null }> {
  const lu = lire(d)
  const lecture = lireLeReleveCommeLOnglet(octets, {
    dossierId: d, nom, lignes: lu.lignes, controles: lu.controles, comptes: { etat: 'lus', comptes: lu.comptes }, choisi: lu.comptes[0]?.id ?? null,
    regles: [], frontiere: frontiereDeValidation(valides(lu)), aujourdhui: AUJOURDHUI, reponseConvention: 'matin',
  })
  if (lecture.refus !== null) return { lecture, erreur: lecture.refus }
  brancherLaPoche(adresse!, CHEF)
  const { error } = await poche.from('lignes_bancaires').insert(lecture.aInserer)
  if (error) return { lecture, erreur: `${error.code} ${error.message}` }
  const k = lecture.controle === null ? 'aucun contrôle' : await enregistrerControleReleve(d, nom, lecture.controle, lecture.compteEcrit, lecture.conventionGardee)
  return { lecture, erreur: k }
}
async function affecter(d: string, l: LigneBancaire, k: Categorie): Promise<Issue> {
  const lu = lire(d)
  const dit = refusAffectation(l, k, false, null)
  if (dit) return { ok: false, refus: `l’écran : ${dit}`, code: '' }
  return rpc('affecter_mouvement_bancaire', { p_ligne_bancaire_id: l.id, p_categorie_id: k.id, p_ecritures: ecritureDuMouvement(l, k.compte_comptable!, null, planDe(lu, l)), p_taux_tva: null })
}
const ligneDe = (d: string, libelle: string, date?: string) => {
  const l = lire(d).lignes.find((x) => x.libelle === libelle && (date === undefined || x.date === date))
  if (!l) throw new Error(`le mouvement « ${libelle} » ${date ?? ''} n’est pas au relevé`)
  return l
}
/** Le classement des mouvements libres : les crédits en recettes, les frais en frais bancaires, sauf ceux qu'on garde à part. */
async function classerLesLibres(d: string, etape: string, aPart: ReadonlySet<string>): Promise<number> {
  let refuses = 0
  for (const l of lire(d).lignes.filter((x) => x.statut === 'non_rapprochee' && !x.piece_id && !x.categorie_id && !x.compte_bilan && !aPart.has(x.id))) {
    const code = /FRAIS/.test(l.libelle) ? 'frais_bancaires' : 'ventes_prestations'
    const i = await affecter(d, l, cat(code))
    if (!i.ok) { refuses++; console.log(`  ${etape} : ${l.date} ${l.libelle} refusé (${i.refus})`) }
  }
  return refuses
}

// ── La 2035 et la carte de validation, sur le dossier lu en entier (la recette du bien repris) ────────────────────────
async function ecran(d: string, an: number) {
  const lu = lire(d)
  const m = moteurs(lu, d)
  const anneesValidees = valides(lu)
  brancherLaPoche(adresse!, CHEF)
  const lectureDesSorties = await lireLesSortiesDImmobilisationsSelon(d, true)
  if (lectureDesSorties.etat !== 'lues') throw new Error(`les sorties ne se lisent pas : ${JSON.stringify(lectureDesSorties).slice(0, 200)}`)
  const sorties = { etat: 'lues' as const, sorties: lectureDesSorties.sorties }
  const conditions: ConditionsDesSorties = { etat: 'lues', conditions: lectureDesSorties.conditions }
  const pourLa2035 = ecrituresDesVentesPourLa2035({ dossierId: d, ventesParLesFactures: false, facturesSources: m.ventes.sources, lecture: null, mode: MODELE.mode, plan: PLAN, banques: m.banques })
  if (pourLa2035.etat !== 'pret') throw new Error(`les ventes pour la 2035 : ${pourLa2035.etat}`)
  const declaration = calculerDeclaration2035(an, m.validees, lu.categories, [], [], [], false, m.paiements, m.partsReleve, [], PLAN, m.ventes, pourLa2035.ecritures, m.recettesDeCaisse, ECRITURES_LIBRES_ABSENTES, m.parts, sorties, VEHICULES_AU_REEL_ABSENTS, PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)
  const valeurs = valeursDesCases(declaration, AUCUNE_SAISIE_2035).valeurs
  const concordance = concordance2035(declaration, lu.brouillon, {
    piecesValidees: new Set(m.validees.map((x) => x.id)), piecesImmobilisees: new Set<string>(), mouvementsDesVentesFacturees: mouvementsClassesParEncaissements(lu.lignes),
  }, lu.aNouveaux.reduce<string | null>((min, a) => (min === null || a.date < min ? a.date : min), null), sortiesDeLaConcordance(sorties, [], PLAN_DES_SORTIES, frontiereDeValidation(anneesValidees)))
  const sourcesVides = { piecesCitees: AUCUNE_PIECE_CITEE, dossierId: d, factures: [], lignes: [], encaissements: [], parts: [], mouvements: lu.lignes, exemplaires: [], reprises: [] }
  const etat = prealablesDeValidation({
    notesDeFrais: { etat: 'sans_objet' as const }, facturesDejaPayees: { etat: 'sans_objet' as const }, annee: an, anneeCourante: Number(AUJOURDHUI.slice(0, 4)), aujourdHui: AUJOURDHUI,
    modele: { ...MODELE, plan: PLAN_DES_SORTIES }, assujettiTva: false, anneesValidees, lectureIncomplete: null, ecrituresLibres: ECRITURES_LIBRES_ABSENTES,
    piecesValidees: m.validees, piecesAValider: lu.pieces.filter((p) => p.statut === 'a_valider'), categories: lu.categories, immobilisations: [],
    natures: [], ecritures: lu.brouillon, lignes: lu.lignes, ventilations: [], reglements: [], encaissees: [], cotisations: [], vehicules: [], emprunts: [],
    aNouveaux: lu.aNouveaux, soldesReportes: lu.soldesReportes, declarationsTva: [], periodiciteTva: 'trimestrielle',
    comptesBancaires: { etat: 'lus', comptes: lu.comptes }, controlesReleves: lu.controles, doublonsTexte: [], facturesEmises: [], transmissions: [],
    facturesSources: m.ventes.sources, piecesCitees: m.ventes.piecesCitees,
    etatsDesVentes: etatsDesVentesFacturees({ sources: sourcesVides, brouillon: lu.brouillon, mode: MODELE.mode, plan: PLAN, banques: m.banques, anneesValidees, ventesParLesFactures: false }),
    ventesDeLaChecklist: ventesDeLaChecklist({ dossierId: d, etat: 'lue', sources: sourcesVides }, null), operationsDeCaisse: m.operationsDeCaisse,
    champsBnc: CHAMPS_BNC_EXPORTES === null ? { etat: 'non_exportes' } : {
      etat: 'exportes', entrees: { choix: CHAMPS_BNC_EXPORTES, registre: [], factures: [], cotisations: [], ventilations: [], acquisitions: acquisitionsDesBiens([], [], lu.aNouveaux[0]?.date ?? null), plan: PLAN },
    },
    declaration, saisies2035: AUCUNE_SAISIE_2035, inventaire: INVENTAIRE_SANS_OBJET, conservation: AUCUNE_CONSERVATION,
    sorties: sortiesDeLaValidation(sorties, ECRITURES_DES_SORTIES_PREVUES), conditionsDesSorties: conditions, concordance,
    citationsDuRemede: citationsSansLecture({ etat: 'lus', comptes: lu.comptes }, lu.lignes, lu.controles, null),
  } as never)
  return { lu, declaration, valeurs, etat }
}
const dire = (e: Awaited<ReturnType<typeof ecran>>) => `${e.etat.validable ? 'validable' : 'NON validable'} ; ${e.etat.prealables.map((p) => `${p.bloquant ? '[bloquant] ' : ''}${p.id}`).join(', ') || 'aucun préalable'}`
const casesDe = (v: ReadonlyMap<string, number>) => [...v.entries()].filter(([, x]) => x !== 0).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => `${k}=${x}`).join(' ')
async function valider(d: string, an: number, nom: string): Promise<{ e: Awaited<ReturnType<typeof ecran>>; i: Issue }> {
  const e = await ecran(d, an)
  if (!e.etat.validable) return { e, i: { ok: false, refus: 'le bouton est grisé : rien n’est parti', code: '' } }
  if (!e.etat.numerotation) return { e, i: { ok: false, refus: 'l’écran ne rend pas la numérotation du FEC', code: '' } }
  const demande = demandeDeValidation(e.etat.numerotation, instantane2035(e.declaration, e.valeurs, arrondirPourFormulaire(e.valeurs, an), { nom, activite: 'Médecin', siret: null }))
  const i = await rpc('valider_exercice', { p_dossier_id: d, p_annee: an, p_lignes: demande.p_lignes, p_a_nouveaux: demande.p_a_nouveaux, p_declaration: demande.p_declaration })
  return { e, i }
}

// ── L'export des paiements FICTIF : une ligne par facture, ses colonnes de texte faites de jetons ─────────────────────
// Les colonnes : 0 journée, 1 régime, 2 caisse, 3 montant AMO, 4 statut AMO, 5 montant AMC, 6 statut AMC, 7 nom du bénéficiaire,
// 8 numéro de facture, 9 numéro de lot. Chaque part porte son texte (la forme que le fichier imprime) et ses centimes attendus
// (nul : la lecture doit l'écarter), pour l'agrégat recalculé à la main.
interface PartDuFichier { texte: string; centimes: number | null; statut: string }
interface LigneDuFichier { journee: string; caisse: number; amo: PartDuFichier | null; amc: PartDuFichier | null }
const JETONS = { nom: `JETON-NOM-${RUN}`, facture: `JETON-FACT-${RUN}`, lot: `JETON-LOT-${RUN}` }
const fr2 = (c: number) => `${c < 0 ? '-' : ''}${Math.floor(Math.abs(c) / 100)},${deux(Math.abs(c) % 100)}`
const paye = (c: number, texte = fr2(c)): PartDuFichier => ({ texte, centimes: c, statut: 'Payé' })
function csvDeLExport(lignes: readonly LigneDuFichier[]): Uint8Array {
  const entete = 'Journée comptable;Régime;Caisse;Montant AMO;Statut AMO;Montant AMC;Statut AMC;Nom du bénéficiaire;N° de facture;N° de lot'
  return enWindows1252(`${[entete, ...lignes.map((l, i) => [jjmmaaaa(l.journee), '01', String(l.caisse).padStart(3, '0'), l.amo?.texte ?? '', l.amo?.statut ?? '',
    l.amc?.texte ?? '', l.amc?.statut ?? '', `${JETONS.nom}-${i}`, `${JETONS.facture}-${i}`, `${JETONS.lot}-${l.journee}`].join(';'))].join('\r\n')}\r\n`)
}
const REGLAGE: ReglageDUnePartALEcran[] = reglageVide().map((p) => (p.part === 'obligatoire'
  ? { ...p, retenue: true, colonnes: { journee: 0, montant: 3, statut: 4, regime: 1, caisse: 2 } }
  : { ...p, retenue: true, colonnes: { journee: 0, montant: 5, statut: 6, regime: 1, caisse: 2 } }))
/** L'agrégat attendu, recalculé à la main : par journée, caisse et part, le net, les régularisations, les factures payées. */
function agregatALaMain(lignes: readonly LigneDuFichier[]) {
  const m = new Map<string, { net: number; reg: number; factures: number }>()
  let rejets = 0; let rejete = 0; let attente = 0; let ecartees = 0
  for (const l of lignes) {
    for (const [part, p] of [['obligatoire', l.amo], ['complementaire', l.amc]] as const) {
      if (!p) continue
      if (/attente/i.test(p.statut)) { attente++; continue }
      if (p.centimes === null) { ecartees++; continue }
      if (/rejet/i.test(p.statut)) { rejets++; rejete += p.centimes; continue }
      const k = `${l.journee}|${l.caisse}|${part}`
      const a = m.get(k) ?? { net: 0, reg: 0, factures: 0 }
      a.net += p.centimes
      if (p.centimes > 0) a.factures++
      else a.reg += p.centimes
      m.set(k, a)
    }
  }
  return { cles: [...m.entries()].map(([k, a]) => `${k}|${a.net}|${a.reg}|${a.factures}`).sort(), rejets, rejete, attente, ecartees }
}
const clesDe = (ps: readonly { date_journee_comptable: string; caisse: number | null; part: string; montant_centimes: number; regularisations_centimes: number; nombre_de_factures: number }[]) =>
  ps.map((p) => `${p.date_journee_comptable}|${p.caisse}|${p.part}|${p.montant_centimes}|${p.regularisations_centimes}|${p.nombre_de_factures}`).sort()

/** La section NOE4 : le fichier lu, décodé, découpé, sous le réglage coché ; l'envoi composé ; ce que l'écran dit avant le clic. */
async function lireLExport(d: string, compte: string, espace: 'cabinet' | 'client', octets: Uint8Array):
  Promise<{ refus: string | null; lecture: LectureDesPaiements | null; envoi: ImportAEnvoyer | null; enBase: unknown[]; confirmation: string | null; colonnes: string[] }> {
  brancherLaPoche(adresse!, compte)
  const lu = await lireLesPaiementsAssuranceMaladie(d, espace)
  if (lu.etat !== 'lus') return { refus: `la lecture des paiements : ${lu.etat}${'motif' in lu ? ` (${lu.motif})` : ''}`, lecture: null, envoi: null, enBase: [], confirmation: null, colonnes: [] }
  const enBase = lu.paiements.lignes
  const decode = decoderLeFichier(octets, espace)
  if ('refus' in decode) return { refus: decode.refus, lecture: null, envoi: null, enBase, confirmation: null, colonnes: [] }
  const decoupe = decouperLeFichier(decode.texte, separateurPropose(decode.texte), espace)
  if (!('enregistrements' in decoupe)) return { refus: decoupe.refus, lecture: null, envoi: null, enBase, confirmation: null, colonnes: [] }
  const tableau = tableauDuFichier(decoupe.enregistrements, decoupe.enregistrements.length > 0 && aLaFormeDUnEnTete(decoupe.enregistrements[0].cellules))
  const choisi = reglageChoisi(REGLAGE, espace)
  if (choisi.reglage === null) return { refus: choisi.manque, lecture: null, envoi: null, enBase, confirmation: null, colonnes: tableau.colonnes }
  const refusReglage = refusDuReglageDesPaiements(choisi.reglage, tableau.colonnes.length)
  if (refusReglage) return { refus: refusReglage, lecture: null, envoi: null, enBase, confirmation: null, colonnes: tableau.colonnes }
  const lecture = lireLesPaiements(tableau.lignes, choisi.reglage)
  const envoi = importAEnvoyer(lecture)
  if (envoi === null) return { refus: 'aucun paiement dans le fichier', lecture, envoi: null, enBase, confirmation: null, colonnes: tableau.colonnes }
  return { refus: refusAvantLEnvoi(envoi, AUJOURDHUI, enBase as never), lecture, envoi, enBase, confirmation: confirmationDeLImport(envoi, enBase as never, espace), colonnes: tableau.colonnes }
}
const paiementsEnBase = (d: string) => json<{ id: string; import_id: string; date_journee_comptable: string; regime: number | null; caisse: number | null; part: string; montant_centimes: number; regularisations_centimes: number; nombre_de_factures: number }[]>(
  `select coalesce(json_agg(p order by date_journee_comptable, part, id), '[]') from paiements_assurance_maladie p where dossier_id = '${d}'`)
const paiementDe = (d: string, journee: string, part = 'obligatoire') => {
  const p = paiementsEnBase(d).filter((x) => x.date_journee_comptable === journee && x.part === part)
  if (p.length !== 1) throw new Error(`le paiement du ${journee} (${part}) : ${p.length} en base`)
  return p[0].id
}
const compter = (sql: string) => Number(requete(`select count(*) from ${sql}`))

// ── L'association, comme l'onglet Banque la calcule et l'envoie ───────────────────────────────────────────────────────
async function rapprochementDe(d: string): Promise<RapprochementCalcule> {
  brancherLaPoche(adresse!, CHEF)
  const lu = await lireLesPaiementsAssuranceMaladie(d, 'cabinet')
  const l = lire(d)
  const r = rapprochementDeLOnglet(true, lu as never, { lignes: l.lignes as never, complet: true }, { etat: 'sans_objet' }, valides(l), AUJOURDHUI)
  if (r === null || r.etat !== 'calcule') throw new Error(`le rapprochement se tait : ${r === null ? 'drapeau' : r.raison}`)
  return r
}
async function associer(d: string, groupes: readonly GroupeAAssocier[], sous = CHEF): Promise<{ dit: string | null; i: Issue }> {
  const r = await rapprochementDe(d)
  const dit = refusDeLAssociation(r, groupes)
  const paires = groupes.flatMap((g) => g.paiementIds.map((p) => ({ p, l: g.mouvementId })))
  const i = await rpc('associer_paiements_assurance_maladie', { p_dossier_id: d, p_paiements: paires.map((x) => x.p), p_lignes: paires.map((x) => x.l) }, sous)
  return { dit, i }
}
async function defaire(d: string, mouvementId: string, sous = CHEF): Promise<{ dit: string | null; i: Issue }> {
  const r = await rapprochementDe(d)
  return { dit: refusDuRetraitDAssociation(r, mouvementId), i: await rpc('defaire_association_assurance_maladie', { p_dossier_id: d, p_ligne_bancaire_id: mouvementId }, sous) }
}
const associationsDe = (d: string) => json<{ paiement_id: string; ligne_bancaire_id: string }[]>(`select coalesce(json_agg(a order by ligne_bancaire_id, paiement_id), '[]') from paiements_assurance_maladie_mouvements a where dossier_id = '${d}'`)

// ── Le facturé, comme la section BOR4 le lit ─────────────────────────────────────────────────────────────────────────
const ouvrirHorsNavigateur: OuvrirLeBordereau = (octets) => pdfjs.getDocument({ data: octets }) as unknown as TacheDeTextePdfJs
/** Les lots d'une liste de factures (le format de la démonstration : un lot par journée et par caisse, créé trois jours avant). */
function lotsDe(lignes: readonly LigneDuFichier[], premier: number, joursAvant = 3): LotDeLaDemonstration[] {
  const lots = new Map<string, LotDeLaDemonstration>()
  for (const l of lignes) {
    const amo = l.amo && l.amo.centimes !== null && l.amo.centimes > 0 ? l.amo.centimes : 0
    const amc = l.amc && l.amc.centimes !== null && l.amc.centimes > 0 ? l.amc.centimes : 0
    if (amo === 0 && amc === 0) continue
    const cle = `${l.journee}|${l.caisse}`
    const lot = lots.get(cle) ?? { numero: 0, creeLe: decaler(l.journee, -joursAvant), caisse: String(l.caisse).padStart(3, '0'), journee: l.journee, factures: [] }
    lot.factures.push({ obligatoire: amo, complementaire: amc })
    lots.set(cle, lot)
  }
  return [...lots.values()].sort((a, b) => a.creeLe.localeCompare(b.creeLe)).map((l, i) => ({ ...l, numero: premier + i }))
}
async function lireLesBordereaux(d: string, compte: string, espace: 'cabinet' | 'client', lots: readonly LotDeLaDemonstration[], nom: string) {
  const octets = await pdfDesBordereaux(lots)
  const lecture = await lireLeBordereauDeTeletransmission(new Blob([octets as BlobPart], { type: 'application/pdf' }), ouvrirHorsNavigateur)
  const { dits, bordereaux } = fichiersDeLEnvoi([{ cle: 0, nom, lecture }])
  const refuse = dits.find((f) => f.etat === 'refuse')
  if (refuse) return { refus: `le fichier se refuse (${JSON.stringify(refuse).slice(0, 200)})`, corps: null, probables: null as string | null, facture: null }
  const parametres = { aujourdHui: AUJOURDHUI, regimesChoisis: choixRetenus(organismesAChoisir(bordereaux), new Map()) }
  const facture = factureDesBordereaux(bordereaux, parametres)
  if (facture.etat !== 'pret') return { refus: `BOR2 : ${JSON.stringify(facture).slice(0, 300)}`, corps: null, probables: null, facture: null }
  brancherLaPoche(adresse!, compte)
  const enBase = await lireLeFactureAssuranceMaladie(d, espace)
  const totaux = enBase.etat === 'lus' ? enBase.totaux : { lignes: [], complete: false }
  const probables = lotsDejaImportesDits(lotsProbablementDejaImportes(bordereaux, parametres, totaux as never), espace)
  return { refus: refusAvantLEnvoiDuFacture(facture, AUJOURDHUI), corps: corpsDeLImportDuFacture(facture), probables, facture }
}
async function importerLeFacture(d: string, compte: string, espace: 'cabinet' | 'client', lots: readonly LotDeLaDemonstration[], nom: string) {
  const l = await lireLesBordereaux(d, compte, espace, lots, nom)
  if (l.corps === null) return { ...l, i: { ok: false, refus: `l’écran : ${l.refus}`, code: '' } as Issue }
  return { ...l, i: await rpc('importer_factures_assurance_maladie', { p_dossier_id: d, p_import: l.corps }, compte) }
}
const importsDuFacture = (d: string) => json<{ id: string; premier_lot_le: string; dernier_lot_le: string; nombre_de_lots: number }[]>(`select coalesce(json_agg(i order by premier_lot_le, id), '[]') from imports_factures_assurance_maladie i where dossier_id = '${d}'`)

// ══ A. LE DOSSIER, LES RELEVÉS ═════════════════════════════════════════════════════════════════════════════════════════
console.log('\n══ A. LE DOSSIER DE SANTÉ, SES COMPTES, SES RELEVÉS')
const S = await nouveauDossier('SANTÉ', '2015-03-01')
accesClient(CLIENT_BANQUE, S, true)
accesClient(CLIENT_SANS_BANQUE, S, false)
{
  const s = sectionAssuranceMaladie('86.21Z', 'aucun')
  const hors = sectionAssuranceMaladie('69.20Z', 'aucun')
  const horsAvecImport = sectionAssuranceMaladie('69.20Z', 'au-moins-un')
  verdict('A1. la section offerte sur un code de la division 86, tue hors d’elle, ouverte dès qu’un import est lu (NOE4Q1-Q1, Q2)',
    s.offerte && !hors.offerte && horsAvecImport.offerte ? 'DIT' : 'DÉFAUT', `86.21Z ${s.offerte}, 69.20Z ${hors.offerte}, 69.20Z avec un import ${horsAvecImport.offerte}`)
}
// L'année 2025 du praticien : chaque mois une journée comptable le 3 (trois factures), son virement le 5, référence AAMMJJ ; les frais.
const DATA_2025: LigneDuFichier[] = []
const OPS_2025: OperationDuFichier[] = []
for (let m = 1; m <= 12; m++) {
  const j = `2025-${deux(m)}-03`
  const trois = [2500, 3000, 1000 + 100 * m]
  // Les formes d'un montant : la virgule, le point, l'espace des milliers (avril : 1 234,56 €).
  DATA_2025.push({ journee: j, caisse: 751, amo: paye(trois[0]), amc: m === 9 ? paye(800) : null })
  DATA_2025.push({ journee: j, caisse: 751, amo: paye(trois[1], `${trois[1] / 100}.00`), amc: null })
  DATA_2025.push({ journee: j, caisse: 751, amo: m === 4 ? paye(123456, '1 234,56') : paye(trois[2]), amc: null })
  const total = trois[0] + trois[1] + (m === 4 ? 123456 : trois[2]) + (m === 9 ? 800 : 0)
  OPS_2025.push({ date: `2025-${deux(m)}-05`, libelle: `VIR CPAM 751 REF 25${deux(m)}03`, montant: total / 100 })
  OPS_2025.push({ date: `2025-${deux(m)}-28`, libelle: 'FRAIS TENUE DE COMPTE', montant: -8 })
}
// Février : un montant à trois décimales (écarté, jamais arrondi) ; mars : une part rejetée et une en attente.
DATA_2025.push({ journee: '2025-02-03', caisse: 751, amo: { texte: '12,345', centimes: null, statut: 'Payé' }, amc: null })
DATA_2025.push({ journee: '2025-03-03', caisse: 751, amo: { texte: '12,00', centimes: 1200, statut: 'Rejeté' }, amc: null })
DATA_2025.push({ journee: '2025-03-03', caisse: 751, amo: { texte: '9,00', centimes: 900, statut: 'En attente' }, amc: null })
// Juin : un indu seul sur sa journée (le net négatif), repris par un débit du 23 ; décembre : une journée que le virement ne référence pas.
DATA_2025.push({ journee: '2025-06-20', caisse: 751, amo: paye(-1500), amc: null })
OPS_2025.push({ date: '2025-06-23', libelle: 'PRLV CPAM 751 INDU 250620', montant: -15 })
DATA_2025.push({ journee: '2025-12-15', caisse: 751, amo: paye(4400), amc: null })
OPS_2025.push({ date: '2025-12-17', libelle: 'VIR CPAM 751 PAIEMENT DECEMBRE', montant: 44 })
// Le premier relevé part de zéro : sans balance reprise, un relevé parti d'un solde retient la validation (`ouverture-sans-reprise`).
const SOLDE_2025 = 0
const FIN_2025 = Math.round((SOLDE_2025 + OPS_2025.reduce((t, o) => t + o.montant, 0)) * 100) / 100
// Le compte principal (la fiche le crée ; ici inséré tel que la fiche l'écrit pour un premier compte).
brancherLaPoche(adresse!, CHEF)
{
  const { error } = await poche.from('comptes_bancaires').insert({ id: nouvelId(9), dossier_id: S, libelle: 'Compte courant', principal: true, compte: null, ouvert_le: '2015-03-01' })
  if (error) throw new Error(`le compte : ${error.code} ${error.message}`)
}
{
  const im = await importer(S, `releve-2025-${RUN}.csv`, csvCaisseEpargne({ du: '2025-01-01', au: '2025-12-31', soldeDebut: SOLDE_2025, soldeFin: FIN_2025, operations: OPS_2025 }))
  attendu('A2. le relevé de 2025 importé (CSV), contrôlé', im.erreur === null, im.erreur ?? '', `${OPS_2025.length} opérations`)
}

// ══ B. L'IMPORT DES PAIEMENTS DE 2025 ══════════════════════════════════════════════════════════════════════════════════
console.log('\n══ B. L’IMPORT DES PAIEMENTS DE 2025, SOUS LE CHEF')
{
  const x = await lireLExport(S, CHEF, 'cabinet', csvDeLExport(DATA_2025))
  const main = agregatALaMain(DATA_2025)
  if (x.envoi === null || x.lecture === null) verdict('B1. l’export de 2025 lu par la section', 'DÉFAUT', x.refus ?? '')
  else {
    const lus = clesDe(x.envoi.paiements as never)
    attendu('B1. les agrégats que l’écran compose égaux à la main (journée, caisse, part, net, régularisations, factures)',
      JSON.stringify(lus) === JSON.stringify(main.cles), `écran ${lus.join(', ')} ; main ${main.cles.join(', ')}`, `${lus.length} paiements`)
    attendu('B1. le rejet, la part en attente et le montant à trois décimales comptés sans leur valeur',
      x.envoi.rejets?.nombre === main.rejets && x.envoi.rejets?.montant_centimes === main.rejete && x.lecture.enAttente === main.attente
        && x.lecture.ecartees.length === main.ecartees && x.lecture.ecartees.every((e) => e.raison === 'montant'),
      `rejets ${JSON.stringify(x.envoi.rejets)}, en attente ${x.lecture.enAttente}, écartées ${JSON.stringify(x.lecture.ecartees)}`,
      `rejets ${main.rejets} (${euros(main.rejete)} €), en attente ${main.attente}, écartée ${main.ecartees}`)
    const envoye = JSON.stringify(x.envoi)
    attendu('B1. aucun jeton (nom, numéro de facture, numéro de lot) dans ce qui part', !Object.values(JETONS).some((t) => envoye.includes(t)), 'un jeton part')
    console.log(`  colonnes vues par l’écran : ${x.colonnes.join(' / ')}`)
    console.log(`  la confirmation : ${x.confirmation}`)
    const i = await rpc('importer_paiements_assurance_maladie', { p_dossier_id: S, p_import: x.envoi })
    confronter('B2. importer_paiements_assurance_maladie (le chef)', x.refus, i, false)
    const enBase = clesDe(paiementsEnBase(S))
    attendu('B2. ce que la base garde égal à ce que l’écran annonçait', JSON.stringify(enBase) === JSON.stringify(lus), `base ${enBase.join(', ')}`)
    const imp = json<{ periode_du: string; periode_au: string; nombre_de_rejets: number; montant_rejete_centimes: number }[]>(`select coalesce(json_agg(i), '[]') from imports_assurance_maladie i where dossier_id = '${S}'`)
    attendu('B2. la période et les rejets de l’import', imp.length === 1 && imp[0].periode_du === '2025-01-03' && imp[0].periode_au === '2025-12-15'
      && imp[0].nombre_de_rejets === main.rejets && imp[0].montant_rejete_centimes === main.rejete, JSON.stringify(imp))
    // Le même fichier, une seconde fois.
    const y = await lireLExport(S, CHEF, 'cabinet', csvDeLExport(DATA_2025))
    const j = await rpc('importer_paiements_assurance_maladie', { p_dossier_id: S, p_import: y.envoi })
    confronter('B3. le même fichier une seconde fois', y.refus, j, true)
  }
  // Le catalogue : les colonnes de texte des tables du domaine ; les lignes : aucun jeton.
  const texte = requete(`select string_agg(table_name || '.' || column_name || ':' || data_type, ', ' order by table_name, column_name) from information_schema.columns
    where table_schema = 'public' and table_name in ('imports_assurance_maladie', 'paiements_assurance_maladie', 'paiements_assurance_maladie_mouvements', 'remplacements_assurance_maladie',
      'imports_factures_assurance_maladie', 'factures_assurance_maladie', 'lots_teletransmission_importes', 'cles_des_lots_teletransmission')
      and data_type in ('text', 'character varying', 'character', 'json', 'jsonb', 'ARRAY', 'USER-DEFINED')`)
  verdict('B4. le catalogue : les seules colonnes de texte des tables du domaine', texte.split(', ').every((c) => /\.part:text$/.test(c)) ? 'DIT' : 'QUESTION', texte)
  const fuite = requete(`select count(*) from (select row_to_json(p)::text t from paiements_assurance_maladie p union all select row_to_json(i)::text from imports_assurance_maladie i) x
    where t like '%JETON%'`)
  attendu('B4. aucun jeton dans les lignes gardées', fuite === '0', `${fuite} ligne(s)`)
}
// Un forfait (l'aide à la télétransmission) : la lecture d'un export ne le compose jamais (l'état des paiements seul) ; il part ici
// sous la forme du module, jugée par `refusDeLImport` comme l'écran la jugerait.
{
  const imp: ImportAEnvoyer = { version: 1, rejets: null, paiements: [{ date_journee_comptable: '2025-11-14', regime: 1, caisse: 751, organisme_complementaire: null, part: 'forfait', montant_centimes: 4600, regularisations_centimes: 0, nombre_de_factures: 0 }] }
  const i = await rpc('importer_paiements_assurance_maladie', { p_dossier_id: S, p_import: imp })
  confronter('B5. un forfait (0 facture) importé', refusDeLImport(imp, AUJOURDHUI), i, false)
  const faux: ImportAEnvoyer = { ...imp, paiements: [{ ...imp.paiements[0], date_journee_comptable: '2025-11-15', nombre_de_factures: 2 }] }
  confronter('B5. un forfait qui porterait des factures', refusDeLImport(faux, AUJOURDHUI), await rpc('importer_paiements_assurance_maladie', { p_dossier_id: S, p_import: faux }), true)
}

// ══ C1. L'ASSOCIATION DE 2025, PUIS LA VALIDATION ═════════════════════════════════════════════════════════════════════
console.log('\n══ C1. L’ASSOCIATION DE 2025 (LE LOT), LE CLASSEMENT, LA VALIDATION')
// Le forfait du 14/11 n'a pas de crédit : son virement, le 17/11, s'ajoute au relevé ? Non : il reste un paiement sans crédit, dit.
const DEC_SANS_REF = ligneDe(S, 'VIR CPAM 751 PAIEMENT DECEMBRE')
{
  const r = await rapprochementDe(S)
  const lot = confirmationDuLot(r)
  const etatDec = assuranceMaladieDeLaFiche(r, DEC_SANS_REF)
  verdict('C1a. le crédit du 17/12 sans référence : proposé à sa fiche, hors du lot', etatDec.genre === 'etat' && etatDec.etat.genre === 'propose'
    && !r.concordances.some((c) => c.mouvementId === DEC_SANS_REF.id) ? 'DIT' : 'DÉFAUT', JSON.stringify(etatDec.genre === 'etat' ? etatDec.etat.genre : etatDec.genre))
  const groupes = r.concordances.map((c) => ({ mouvementId: c.mouvementId, paiementIds: c.paiementIds }))
  console.log(`  le lot : ${lot.resume}`)
  const { dit, i } = await associer(S, groupes)
  confronter(`C1b. « Associer les concordances » de 2025 (${groupes.length} crédits, dont la paire de septembre et le débit de l’indu)`, dit, i, false)
  const indu = ligneDe(S, 'PRLV CPAM 751 INDU 250620')
  const sept = ligneDe(S, 'VIR CPAM 751 REF 250903')
  const a = associationsDe(S)
  attendu('C1b. le débit de l’indu associé à son paiement négatif ; le crédit de septembre aux deux parts de sa journée',
    a.filter((x) => x.ligne_bancaire_id === indu.id).length === 1 && a.filter((x) => x.ligne_bancaire_id === sept.id).length === 2 && groupes.length === 13,
    `${groupes.length} groupes ; indu ${a.filter((x) => x.ligne_bancaire_id === indu.id).length}, septembre ${a.filter((x) => x.ligne_bancaire_id === sept.id).length}`)
}
attendu('C1c. le classement des crédits et des frais de 2025 (le crédit du 17/12 compris)', (await classerLesLibres(S, 'C1c', new Set())) === 0, 'des refus')
{
  const { e, i } = await valider(S, 2025, `SANTÉ ${RUN}`)
  if (e.etat.validable !== i.ok) verdict('C1d. la validation de 2025, ses associations faites', 'DÉFAUT', `l’écran dit ${dire(e)}, la base ${i.ok ? 'valide' : `refuse (« ${i.refus} »)`}`)
  else attendu('C1d. la validation de 2025, ses associations faites (l’écran et la base d’accord)', i.ok, `${dire(e)} ; ${i.refus}`, `la 2035 : ${casesDe(e.valeurs)}`)
}
// Ce qui est figé.
{
  const { dit, i } = await associer(S, [{ mouvementId: DEC_SANS_REF.id, paiementIds: [paiementDe(S, '2025-12-15')] }])
  confronter('C1e. associer un crédit de 2025, l’exercice validé', dit, i, true)
  const sept = ligneDe(S, 'VIR CPAM 751 REF 250903')
  const d2 = await defaire(S, sept.id)
  confronter('C1e. défaire une association de 2025, l’exercice validé', d2.dit, d2.i, true)
  const imp = json<{ id: string }[]>(`select coalesce(json_agg(json_build_object('id', id)), '[]') from imports_assurance_maladie where dossier_id = '${S}' and periode_du = '2025-01-03'`)
  const ret = await rpc('retirer_import_assurance_maladie', { p_import_id: imp[0].id })
  verdict('C1e. retirer l’import de 2025, l’exercice validé (l’écran le dit refusé pour un import aux paiements associés)', ret.ok ? 'DÉFAUT' : 'REFUSÉ', ret.ok ? 'la base ACCEPTE' : ret.refus)
}

// ══ C2. L'ANNÉE 2026 : LE RELEVÉ, LES PAIEMENTS DU CLIENT, LES CAS DIFFICILES ════════════════════════════════════════
console.log('\n══ C2. LE PREMIER SEMESTRE 2026 : LES PAIEMENTS IMPORTÉS PAR LE CLIENT « BANQUE », LES ASSOCIATIONS')
const DATA_2026: LigneDuFichier[] = [
  { journee: '2026-01-06', caisse: 751, amo: paye(3100), amc: null }, { journee: '2026-01-06', caisse: 751, amo: paye(2900), amc: null },
  { journee: '2026-01-13', caisse: 751, amo: paye(4000), amc: paye(1500) },
  { journee: '2026-02-03', caisse: 751, amo: paye(2000), amc: null }, { journee: '2026-02-04', caisse: 751, amo: paye(2500), amc: null },
  { journee: '2026-02-16', caisse: 751, amo: paye(5000), amc: null }, { journee: '2026-02-16', caisse: 751, amo: paye(-50), amc: null },
  { journee: '2026-03-03', caisse: 751, amo: paye(3300), amc: null },
  { journee: '2026-03-10', caisse: 751, amo: paye(4000), amc: null }, { journee: '2026-03-11', caisse: 751, amo: paye(4000), amc: null },
  { journee: '2026-04-06', caisse: 751, amo: paye(2700), amc: null }, { journee: '2026-04-13', caisse: 751, amo: paye(2600), amc: null },
  { journee: '2026-05-04', caisse: 751, amo: paye(3900), amc: null }, { journee: '2026-05-11', caisse: 751, amo: paye(3600), amc: null },
]
const OPS_2026: OperationDuFichier[] = [
  { date: '2026-01-08', libelle: 'VIR CPAM 751 REF 260106', montant: 60 },
  { date: '2026-01-15', libelle: 'VIR CPAM 751 REF 260113', montant: 40 }, { date: '2026-01-15', libelle: 'VIR CPAM 751 REF 260113 COMPLEMENTAIRE', montant: 15 },
  { date: '2026-02-10', libelle: 'VIR CPAM 751 REGROUPEMENT', montant: 45 },
  { date: '2026-02-17', libelle: 'VIR CPAM 751 REF 260216', montant: 50 },
  { date: '2026-03-05', libelle: 'VIR CPAM 751 PAIEMENT MARS', montant: 33 },
  { date: '2026-03-12', libelle: 'VIR CPAM 751 PAIEMENT SEMAINE', montant: 40 },
  { date: '2026-04-07', libelle: 'VIR CPAM 751 REF 260406', montant: 27 },
  { date: '2026-04-14', libelle: 'VIR CPAM 751 REF 260413', montant: 26 },
  { date: '2026-05-06', libelle: 'VIR CPAM 751 REF 260504', montant: 39 },
  { date: '2026-05-13', libelle: 'VIR CPAM 751 REF 260511', montant: 36 },
  { date: '2026-06-04', libelle: 'VIR CPAM 751 REF 260602', montant: 20 },
  { date: '2026-06-10', libelle: 'VIR CPAM 751 SANS PAIEMENT IMPORTE', montant: 12 },
  ...[1, 2, 3, 4, 5, 6].map((m) => ({ date: `2026-${deux(m)}-28`, libelle: 'FRAIS TENUE DE COMPTE', montant: -8 })),
]
const FIN_2026 = Math.round((FIN_2025 + OPS_2026.reduce((t, o) => t + o.montant, 0)) * 100) / 100
{
  const im = await importer(S, `releve-2026-${RUN}.csv`, csvCaisseEpargne({ du: '2026-01-01', au: '2026-06-30', soldeDebut: FIN_2025, soldeFin: FIN_2026, operations: OPS_2026 }))
  attendu('C2a. le relevé du premier semestre 2026 importé, contrôlé', im.erreur === null, im.erreur ?? '')
}
// L'export de 2026, importé par le praticien (l'accès « Banque »), sous les mots du client.
{
  const x = await lireLExport(S, CLIENT_BANQUE, 'client', csvDeLExport(DATA_2026))
  if (x.envoi === null) verdict('C2b. l’export de 2026 lu par « Ma banque »', 'DÉFAUT', x.refus ?? '')
  else {
    const main = agregatALaMain(DATA_2026)
    attendu('C2b. l’export de 2026 lu sous l’accès « Banque » : les agrégats à la main', JSON.stringify(clesDe(x.envoi.paiements as never)) === JSON.stringify(main.cles), `${clesDe(x.envoi.paiements as never).join(', ')}`)
    console.log(`  la confirmation au client : ${x.confirmation}`)
    confronter('C2b. importer_paiements_assurance_maladie (l’accès « Banque »)', x.refus, await rpc('importer_paiements_assurance_maladie', { p_dossier_id: S, p_import: x.envoi }, CLIENT_BANQUE), false)
  }
  brancherLaPoche(adresse!, CLIENT_BANQUE)
  const lu = await lireLesPaiementsAssuranceMaladie(S, 'client')
  attendu('C2b. le client relit ses paiements, 2025 compris', lu.etat === 'lus' && lu.paiements.complete && lu.paiements.lignes.length === paiementsEnBase(S).length, JSON.stringify(lu).slice(0, 200))
}
// Les crédits classés (sauf ceux que les cas gardent à part), puis la 2035 de 2026 AVANT les associations.
const A_PART = new Set([ligneDe(S, 'VIR CPAM 751 REF 260406').id, ligneDe(S, 'VIR CPAM 751 REF 260413').id, ligneDe(S, 'VIR CPAM 751 REF 260504').id])
attendu('C2c. le classement des crédits et des frais de 2026', (await classerLesLibres(S, 'C2c', A_PART)) === 0, 'des refus')
// Le crédit du 07/04 rapproché d'une pièce de vente ; celui du 14/04 écarté (« Ignorer », BanqueTab.tsx).
const PIECE_VENTE = nouvelId(1)
{
  brancherLaPoche(adresse!, CHEF)
  const { error } = await poche.from('pieces').insert({ id: PIECE_VENTE, dossier_id: S, uploaded_by: CHEF, source: 'upload', storage_path: `${S}/recette-${RUN}.pdf`, nom_fichier: `recette-${RUN}.pdf`,
    storage_hash: randomBytes(32).toString('hex'), date_piece: '2026-04-06', tiers: null, montant_ht: 27, montant_tva: 0, montant_ttc: 27, devise: 'EUR', categorie_id: cat('ventes_prestations').id,
    type_piece: 'vente', statut: 'validee', confiance: 'haute' })
  if (error) throw new Error(`la pièce de vente : ${error.code} ${error.message}`)
  const l = ligneDe(S, 'VIR CPAM 751 REF 260406')
  const r = await poche.from('lignes_bancaires').update({ statut: 'rapprochee', piece_id: PIECE_VENTE }).eq('id', l.id).eq('statut', 'non_rapprochee').select('id').maybeSingle()
  const k = await poche.from('lignes_bancaires').update({ statut: 'ignoree', piece_id: null }).eq('id', ligneDe(S, 'VIR CPAM 751 REF 260413').id).eq('statut', 'non_rapprochee').select('id').maybeSingle()
  attendu('C2d. le crédit du 07/04 rapproché d’une pièce de vente, celui du 14/04 écarté', !r.error && !!r.data && !k.error && !!k.data, `${r.error?.message ?? ''} ${k.error?.message ?? ''}`)
}
const AVANT = await ecran(S, 2026)
const RELEVE_AVANT = requete(`select md5(string_agg(row_to_json(l)::text, '|' order by id)) from lignes_bancaires l where dossier_id = '${S}'`)
const BROUILLON_AVANT = requete(`select md5(coalesce(string_agg(row_to_json(e)::text, '|' order by id), '')) from ecritures_brouillon e where dossier_id = '${S}'`)
console.log(`  la 2035 de 2026 avant les associations : ${casesDe(AVANT.valeurs)}`)
{
  const r = await rapprochementDe(S)
  const fiche = (libelle: string) => { const e = assuranceMaladieDeLaFiche(r, ligneDe(S, libelle)); return e.genre === 'etat' ? e.etat : null }
  const enLot = (libelle: string) => r.concordances.some((c) => c.mouvementId === ligneDe(S, libelle).id)
  const lot = ['VIR CPAM 751 REF 260106', 'VIR CPAM 751 REF 260113', 'VIR CPAM 751 REF 260113 COMPLEMENTAIRE', 'VIR CPAM 751 REF 260406', 'VIR CPAM 751 REF 260504', 'VIR CPAM 751 REF 260511']
  attendu('C2e. le lot : les crédits référencés à un seul candidat (les deux crédits d’une journée, le crédit rapproché d’une pièce et le crédit à classer du 06/05 compris)',
    lot.every(enLot) && r.concordances.length === lot.length, `concordances ${r.concordances.length} : ${r.concordances.map((c) => r.mouvementsParId.get(c.mouvementId)?.date).join(', ')}`)
  verdict('C2e. le crédit du 05/03 sans référence : proposé, hors du lot', fiche('VIR CPAM 751 PAIEMENT MARS')?.genre === 'propose' && !enLot('VIR CPAM 751 PAIEMENT MARS') ? 'DIT' : 'DÉFAUT', JSON.stringify(fiche('VIR CPAM 751 PAIEMENT MARS')?.genre))
  verdict('C2e. le crédit du 12/03 que deux journées font : à égalité, rien de proposé', fiche('VIR CPAM 751 PAIEMENT SEMAINE')?.genre === 'a_egalite' ? 'DIT' : 'DÉFAUT', JSON.stringify(fiche('VIR CPAM 751 PAIEMENT SEMAINE')?.genre))
  verdict('C2e. le crédit écarté du 14/04 : hors de l’association, dit', fiche('VIR CPAM 751 REF 260413')?.genre === 'hors' ? 'DIT' : 'DÉFAUT', JSON.stringify(fiche('VIR CPAM 751 REF 260413')))
  const ecart = r.controles.find((c) => c.genre === 'ecart')
  verdict('C2e. l’écart du 17/02 (50,00 € pour une journée de 49,50 €) chiffré', ecart && ecart.genre === 'ecart' && ecart.montantCentimes === 5000 && ecart.paiementsCentimes === 4950 && ecart.journee === '2026-02-16' ? 'DIT' : 'DÉFAUT', JSON.stringify(ecart))
  const { dit, i } = await associer(S, r.concordances.map((c) => ({ mouvementId: c.mouvementId, paiementIds: c.paiementIds })))
  confronter('C2f. « Associer les concordances » de 2026', dit, i, false)
}
{
  const mars = ligneDe(S, 'VIR CPAM 751 PAIEMENT MARS')
  const { dit, i } = await associer(S, [{ mouvementId: mars.id, paiementIds: [paiementDe(S, '2026-03-03')] }])
  confronter('C2g. « Associer » le crédit proposé du 05/03, d’un clic', dit, i, false)
  const regroupe = ligneDe(S, 'VIR CPAM 751 REGROUPEMENT')
  const r2 = await associer(S, [{ mouvementId: regroupe.id, paiementIds: [paiementDe(S, '2026-02-03'), paiementDe(S, '2026-02-04')] }])
  confronter('C2h. un crédit pour deux journées (45,00 € = 20,00 + 25,00), associé à la main', r2.dit, r2.i, false)
  const faux = await associer(S, [{ mouvementId: ligneDe(S, 'VIR CPAM 751 REF 260216').id, paiementIds: [paiementDe(S, '2026-02-16')] }])
  confronter('C2i. associer le crédit de l’écart (50,00 € pour 49,50 €)', faux.dit, faux.i, true)
  const ignore = await associer(S, [{ mouvementId: ligneDe(S, 'VIR CPAM 751 REF 260413').id, paiementIds: [paiementDe(S, '2026-04-13')] }])
  confronter('C2j. associer le crédit écarté du 14/04', ignore.dit, ignore.i, true)
  const deja = await associer(S, [{ mouvementId: ligneDe(S, 'VIR CPAM 751 PAIEMENT SEMAINE').id, paiementIds: [paiementDe(S, '2026-03-03')] }])
  confronter('C2k. associer un paiement déjà associé', deja.dit, deja.i, true)
  // Défaire, puis refaire.
  const janv = ligneDe(S, 'VIR CPAM 751 REF 260106')
  const d1 = await defaire(S, janv.id)
  confronter('C2l. « Défaire » l’association du 08/01', d1.dit, d1.i, false)
  const n = associationsDe(S).filter((a) => a.ligne_bancaire_id === janv.id).length
  const re = await associer(S, [{ mouvementId: janv.id, paiementIds: [paiementDe(S, '2026-01-06')] }])
  confronter('C2l. l’association du 08/01 refaite', re.dit, re.i, false)
  attendu('C2l. défaite, l’association ne laissait rien ; refaite, un paiement', n === 0 && associationsDe(S).filter((a) => a.ligne_bancaire_id === janv.id).length === 1, `${n} après le défait`)
  const deuxFois = await defaire(S, ligneDe(S, 'VIR CPAM 751 REF 260413').id)
  confronter('C2l. défaire un crédit qu’aucune association ne cite', deuxFois.dit, deuxFois.i, true)
}
// La 2035 et le relevé APRÈS les associations : rien ne doit avoir bougé (le paiement justifie et contrôle, il ne compte pas).
{
  const apres = await ecran(S, 2026)
  attendu('C2m. la 2035 de 2026 recalculée après les associations : égale à celle d’avant', casesDe(apres.valeurs) === casesDe(AVANT.valeurs), `avant ${casesDe(AVANT.valeurs)} ; après ${casesDe(apres.valeurs)}`, casesDe(apres.valeurs))
  attendu('C2m. le relevé et le brouillon inchangés par les associations',
    requete(`select md5(string_agg(row_to_json(l)::text, '|' order by id)) from lignes_bancaires l where dossier_id = '${S}'`) === RELEVE_AVANT
      && requete(`select md5(coalesce(string_agg(row_to_json(e)::text, '|' order by id), '')) from ecritures_brouillon e where dossier_id = '${S}'`) === BROUILLON_AVANT, 'une ligne a changé')
}
// Le crédit rapproché d'une pièce de vente et associé : la confrontation ne le juge pas (la pièce décide).
{
  const r = await rapprochementDe(S)
  const e = assuranceMaladieDeLaFiche(r, ligneDe(S, 'VIR CPAM 751 REF 260406'))
  verdict('C2n. un crédit rapproché d’une pièce de vente s’associe aussi (le paiement justifie, la pièce compte) : à la fiche, associé',
    e.genre === 'etat' && e.etat.genre === 'associe' ? 'DIT' : 'DÉFAUT', JSON.stringify(e.genre === 'etat' ? e.etat.genre : e.genre))
}
// La catégorie habituelle du crédit associé du 06/05, laissé à classer.
{
  const r = await rapprochementDe(S)
  const ligne = ligneDe(S, 'VIR CPAM 751 REF 260504')
  const lu = lire(S)
  const h = categorieHabituelleDuCredit(assuranceMaladieDeLaFiche(r, ligne), ligne, lu.lignes, { lignes: lu.categories, complete: true })
  const recettes = lu.lignes.filter((l) => r.mouvementsAssocies.has(l.id) && l.id !== ligne.id && l.montant > 0 && l.categorie_id === cat('ventes_prestations').id).length
  const classes = lu.lignes.filter((l) => r.mouvementsAssocies.has(l.id) && l.id !== ligne.id && l.montant > 0 && !l.ventilee && l.categorie_id).length
  attendu('C2o. la catégorie habituelle proposée au crédit associé du 06/05 : la plus fréquente des autres crédits associés, comptée à la main',
    h !== null && h.categorieId === cat('ventes_prestations').id && h.dansLaCategorie === recettes && h.classes === classes, JSON.stringify(h), h ? `${h.libelle} : ${h.dansLaCategorie} sur ${h.classes}` : '')
  const i = await affecter(S, ligne, cat('ventes_prestations'))
  attendu('C2o. « Choisir cette catégorie », puis « Affecter »', i.ok, i.refus)
}

// ══ D. LE REMPLACEMENT D'UNE JOURNÉE ═══════════════════════════════════════════════════════════════════════════════════
console.log('\n══ D. LE REMPLACEMENT D’UNE JOURNÉE')
async function remplacer(d: string, compte: string, espace: 'cabinet' | 'client', donnees: LigneDuFichier[]) {
  const x = await lireLExport(d, compte, espace, csvDeLExport(donnees))
  if (x.envoi === null) return { x, dit: x.refus, i: { ok: false, refus: 'aucun envoi', code: '' } as Issue }
  const assoc = new Set(associationsDe(d).map((a) => a.paiement_id))
  const r = remplacementDesJournees(x.envoi, x.enBase as never, assoc)
  const dit = refusDuRemplacementAvantLEnvoi(x.envoi, AUJOURDHUI, r)
  return { x, r, dit, i: await rpc('remplacer_journees_assurance_maladie', { p_dossier_id: d, p_import: x.envoi, p_paiements_lus: r.paiementsLus }, compte) }
}
{
  // Le 10/03 corrigé (40,00 → 41,00) : l'import le refuse (une autre valeur sous la même clé), le remplacement le fait, sa trace le dit.
  const corrige: LigneDuFichier[] = [{ journee: '2026-03-10', caisse: 751, amo: paye(4100), amc: null }]
  const x = await lireLExport(S, CHEF, 'cabinet', csvDeLExport(corrige))
  confronter('D1. importer une journée déjà en base sous d’autres chiffres', x.refus, await rpc('importer_paiements_assurance_maladie', { p_dossier_id: S, p_import: x.envoi }), true)
  const avant = paiementDe(S, '2026-03-10')
  const r = await remplacer(S, CHEF, 'cabinet', corrige)
  confronter('D2. remplacer la journée du 10/03, non associée', r.dit, r.i, false)
  const trace = json<{ ancien_montant_centimes: number; nouveau_montant_centimes: number; date_journee_comptable: string; remplace_par: string }[]>(`select coalesce(json_agg(t), '[]') from remplacements_assurance_maladie t where dossier_id = '${S}'`)
  attendu('D2. la trace du remplacement : la journée, l’ancien et le nouveau montant, qui', trace.length === 1 && trace[0].ancien_montant_centimes === 4000 && trace[0].nouveau_montant_centimes === 4100
    && trace[0].date_journee_comptable === '2026-03-10' && trace[0].remplace_par === CHEF && compter(`paiements_assurance_maladie where id = '${avant}'`) === 0, JSON.stringify(trace))
  // Le crédit du 12/03 n'a plus qu'un candidat : le 11/03.
  const rr = await rapprochementDe(S)
  const e = assuranceMaladieDeLaFiche(rr, ligneDe(S, 'VIR CPAM 751 PAIEMENT SEMAINE'))
  verdict('D2. le crédit du 12/03 n’a plus qu’un candidat : proposé', e.genre === 'etat' && e.etat.genre === 'propose' ? 'DIT' : 'DÉFAUT', JSON.stringify(e.genre === 'etat' ? e.etat.genre : e.genre))
  // Une journée associée ne se remplace pas.
  const r2 = await remplacer(S, CLIENT_BANQUE, 'client', [{ journee: '2026-01-06', caisse: 751, amo: paye(6100), amc: null }])
  confronter('D3. remplacer la journée associée du 06/01 (l’accès « Banque »)', r2.dit, r2.i, true)
  const r3 = await remplacer(S, CHEF, 'cabinet', [{ journee: '2026-03-11', caisse: 751, amo: paye(4000), amc: null }])
  confronter('D4. remplacer une journée sous ses mêmes chiffres (rien à remplacer)', r3.dit, r3.i, true)
}

// ══ F. LE FICHIER À CHEVAL SUR L'EXERCICE VALIDÉ ═══════════════════════════════════════════════════════════════════════
console.log('\n══ F. UN FICHIER À CHEVAL SUR L’EXERCICE VALIDÉ')
{
  // Décembre 2025 aux mêmes chiffres (passé, NOEAM-Q1) et une journée neuve de juin 2026 : accepté, la période sur le seul inséré.
  const cheval: LigneDuFichier[] = [...DATA_2025.filter((l) => l.journee === '2025-12-03' || l.journee === '2025-12-15'), { journee: '2026-06-02', caisse: 751, amo: paye(2000), amc: null }]
  const x = await lireLExport(S, CHEF, 'cabinet', csvDeLExport(cheval))
  const i = await rpc('importer_paiements_assurance_maladie', { p_dossier_id: S, p_import: x.envoi })
  confronter('F1. un fichier de décembre 2025 (aux mêmes chiffres) et de juin 2026', x.refus, i, false)
  console.log(`  la confirmation : ${x.confirmation}`)
  const p = json<{ periode_du: string; periode_au: string }[]>(`select coalesce(json_agg(i order by importe_le desc), '[]') from imports_assurance_maladie i where dossier_id = '${S}'`)
  attendu('F1. la période du nouvel import : sa seule journée insérée', p[0]?.periode_du === '2026-06-02' && p[0]?.periode_au === '2026-06-02', JSON.stringify(p[0]))
  // Une journée NEUVE de 2025 : la base la refuse ; l'écran ne lit pas les exercices validés (le refus dit par la base).
  const neuf: LigneDuFichier[] = [{ journee: '2025-12-22', caisse: 751, amo: paye(1800), amc: null }, { journee: '2026-06-09', caisse: 751, amo: paye(1200), amc: null }]
  const y = await lireLExport(S, CHEF, 'cabinet', csvDeLExport(neuf))
  const j = await rpc('importer_paiements_assurance_maladie', { p_dossier_id: S, p_import: y.envoi })
  verdict('F2. une journée neuve de 2025 (l’exercice validé) : la base la refuse, l’écran laisse partir et dit le refus de la base (choix écrit du module)',
    !j.ok && y.refus === null ? 'DIT' : j.ok ? 'DÉFAUT' : 'REFUSÉ', `écran ${y.refus === null ? 'laisse partir' : `« ${y.refus} »`} ; base « ${j.refus} »`)
}

// ══ E. LES DROITS ET LE MODULE ═════════════════════════════════════════════════════════════════════════════════════════
console.log('\n══ E. LES DROITS : SANS « BANQUE », UN MEMBRE NON AFFECTÉ, UN AUTRE CABINET ; LE MODULE FERMÉ')
{
  const unImport: ImportAEnvoyer = { version: 1, rejets: null, paiements: [{ date_journee_comptable: '2026-06-16', regime: 1, caisse: 751, organisme_complementaire: null, part: 'obligatoire', montant_centimes: 1000, regularisations_centimes: 0, nombre_de_factures: 1 }] }
  brancherLaPoche(adresse!, CLIENT_SANS_BANQUE)
  const lu = await lireLesPaiementsAssuranceMaladie(S, 'client')
  verdict('E1. le client sans « Banque » : la lecture dit la case absente', lu.etat === 'sans_banque' ? 'DIT' : 'DÉFAUT', lu.etat)
  refusDAcces('E1. le client sans « Banque » : importer', await rpc('importer_paiements_assurance_maladie', { p_dossier_id: S, p_import: unImport }, CLIENT_SANS_BANQUE))
  const paiementId = paiementDe(S, '2026-06-02')
  for (const [qui, compte] of [['le client sans « Banque »', CLIENT_SANS_BANQUE], ['un membre de l’équipe non affecté', MEMBRE], ['le chef d’un autre cabinet', AUTRE_CHEF]] as const) {
    brancherLaPoche(adresse!, compte)
    const tables = ['imports_assurance_maladie', 'paiements_assurance_maladie', 'paiements_assurance_maladie_mouvements', 'remplacements_assurance_maladie', 'imports_factures_assurance_maladie', 'factures_assurance_maladie']
    const lus: string[] = []
    for (const t of tables) {
      const { data, error } = await poche.from(t).select('id').eq('dossier_id', S)
      const n = Array.isArray(data) ? data.length : 0
      if (error || n > 0) lus.push(`${t} ${error ? error.code : n}`)
    }
    attendu(`E2. ${qui} : aucune ligne des six tables lue`, lus.length === 0, lus.join(', '))
    if (compte !== CLIENT_SANS_BANQUE) refusDAcces(`E2. ${qui} : importer`, await rpc('importer_paiements_assurance_maladie', { p_dossier_id: S, p_import: unImport }, compte))
    refusDAcces(`E2. ${qui} : associer`, await rpc('associer_paiements_assurance_maladie', { p_dossier_id: S, p_paiements: [paiementId], p_lignes: [ligneDe(S, 'VIR CPAM 751 REF 260602').id] }, compte))
    refusDAcces(`E2. ${qui} : purger les empreintes`, await rpc('purger_empreintes_des_lots', { p_dossier_id: S }, compte))
  }
  refusDAcces('E3. l’accès « Banque » : associer (le cabinet seul associe)', await rpc('associer_paiements_assurance_maladie', { p_dossier_id: S, p_paiements: [paiementId], p_lignes: [ligneDe(S, 'VIR CPAM 751 REF 260602').id] }, CLIENT_BANQUE))
  refusDAcces('E3. l’accès « Banque » : défaire', await rpc('defaire_association_assurance_maladie', { p_dossier_id: S, p_ligne_bancaire_id: ligneDe(S, 'VIR CPAM 751 REF 260106').id }, CLIENT_BANQUE))
  refusDAcces('E3. l’accès « Banque » : purger les empreintes', await rpc('purger_empreintes_des_lots', { p_dossier_id: S }, CLIENT_BANQUE))
  // Le module fermé : l'écran le ferme (MODULE_DE_LA_SECTION), la base ne tient que la tenue (OPT6).
  requete(`update options_des_cabinets set ouverte = false where cabinet_id = '${CABINET}' and module = 'assurance_maladie';`)
  const modules = requete(`select string_agg(module, ',') from options_des_cabinets where cabinet_id = '${CABINET}' and ouverte`).split(',')
  const ferme = !estOuvert('assurance_maladie', modules as never)
  const i = await rpc('importer_paiements_assurance_maladie', { p_dossier_id: S, p_import: unImport })
  verdict('E4. le module « Paiements de l’assurance maladie » fermé : l’écran ne monte pas la section, la base accepte (la frontière en base n’est que la tenue, OPT6)',
    ferme && i.ok ? 'DIT' : 'DÉFAUT', `écran ${ferme ? 'fermé' : 'OUVERT'} ; base ${i.ok ? 'accepte' : i.refus}`)
  requete(`update options_des_cabinets set ouverte = true where cabinet_id = '${CABINET}' and module = 'assurance_maladie';`)
}

// ══ G. LE FACTURÉ : LES BORDEREAUX ═════════════════════════════════════════════════════════════════════════════════════
console.log('\n══ G. LE FACTURÉ À L’ASSURANCE MALADIE (BOR4)')
// Les lots de 2025 créés deux jours avant leur journée : le premier le 01/01/2025. Un lot de 2024 (l'année d'avant la première
// tenue, jamais validée) retiendrait la purge de tout l'import : la règle de `imports_aux_empreintes_purgeables` (constaté au premier essai).
const LOTS_2025 = lotsDe(DATA_2025.filter((l) => !/attente/i.test(l.amo?.statut ?? '')), 401, 2)
const LOTS_2026 = lotsDe(DATA_2026, 501)
{
  const f = await importerLeFacture(S, CHEF, 'cabinet', LOTS_2025, 'bordereaux-2025.pdf')
  confronter(`G1. les bordereaux de 2025 (${LOTS_2025.length} lots) importés, l’exercice validé (BOR3-Q2 (A) : le facturé ne se fige pas)`, f.refus, f.i, false)
  const totaux = Number(requete(`select coalesce(sum(montant_centimes), 0) from factures_assurance_maladie where dossier_id = '${S}' and part = 'obligatoire'`))
  const main = LOTS_2025.reduce((t, l) => t + l.factures.reduce((s, x) => s + x.obligatoire, 0), 0)
  attendu('G1. le facturé obligatoire gardé égal à la somme des lots, à la main', totaux === main, `base ${euros(totaux)}, main ${euros(main)}`, `${euros(main)} €`)
  attendu('G1. une empreinte par lot au registre, la clé du dossier posée', compter(`lots_teletransmission_importes where dossier_id = '${S}'`) === LOTS_2025.length && compter(`cles_des_lots_teletransmission where dossier_id = '${S}'`) === 1,
    `${compter(`lots_teletransmission_importes where dossier_id = '${S}'`)} empreintes`)
  const deux = await importerLeFacture(S, CHEF, 'cabinet', LOTS_2025, 'bordereaux-2025.pdf')
  verdict('G2. le même PDF une seconde fois : l’écran dit « probablement déjà importé », la base refuse (l’empreinte du lot)', deux.probables !== null && !deux.i.ok ? 'REFUSÉ' : 'DÉFAUT',
    `écran « ${deux.probables} » ; base « ${deux.i.refus} »`)
  // Un lot qui ressemble à un lot en base (même jour, caisse, montant), sous un autre numéro : l'attention le dit, la base l'accepte.
  const sosie: LotDeLaDemonstration[] = [{ ...LOTS_2025[0], numero: 777 }]
  const s = await importerLeFacture(S, CHEF, 'cabinet', sosie, 'sosie.pdf')
  verdict('G3. un lot sosie (même jour, caisse, montant ; un autre numéro) : l’écran le dit probable, la base l’accepte — l’attention n’est qu’une attention',
    s.probables !== null && s.i.ok ? 'DIT' : 'DÉFAUT', `écran « ${s.probables} » ; base ${s.i.ok ? 'accepte' : s.i.refus}`)
  const sosieId = importsDuFacture(S).find((i) => i.nombre_de_lots === 1)?.id
  const ret = sosieId ? await rpc('retirer_import_factures_assurance_maladie', { p_import_id: sosieId }, CLIENT_BANQUE) : { ok: false, refus: 'introuvable', code: '' }
  attendu('G4. le retrait de l’import du sosie (l’accès « Banque »), son empreinte avec', ret.ok && compter(`lots_teletransmission_importes where dossier_id = '${S}'`) === LOTS_2025.length, ret.refus)
  const s2 = await importerLeFacture(S, CHEF, 'cabinet', sosie, 'sosie.pdf')
  attendu('G4. le sosie se réimporte après le retrait', s2.i.ok, s2.i.refus)
  const sosieId2 = importsDuFacture(S).find((i) => i.nombre_de_lots === 1)?.id
  if (sosieId2) await rpc('retirer_import_factures_assurance_maladie', { p_import_id: sosieId2 })
  const c = await importerLeFacture(S, CLIENT_BANQUE, 'client', LOTS_2026, 'bordereaux-2026.pdf')
  confronter(`G5. les bordereaux de 2026 (${LOTS_2026.length} lots) importés par l’accès « Banque »`, c.refus, c.i, false)
}

// ══ H. LES CINQ CONTRÔLES ET CE QUE L'ASSURANCE MALADIE DOIT ═══════════════════════════════════════════════════════════
console.log('\n══ H. LES CINQ CONTRÔLES (NOE6), CE QUE L’ASSURANCE MALADIE DOIT (BOR5)')
{
  brancherLaPoche(adresse!, CHEF)
  const pl = await lireLesPaiementsAssuranceMaladie(S, 'cabinet')
  const lu = lire(S)
  if (pl.etat !== 'lus') throw new Error('les paiements ne se relisent pas')
  const ctrl = controlesDeLAssuranceMaladie({
    drapeau: true, offre: { codeNaf: '86.21Z', moduleOuvert: true }, lu: pl as never,
    releve: { lignes: lu.lignes as MouvementControle[], complete: true }, retenusParLesVentes: new Set(), categories: lu.categories,
    ventilations: { lignes: [], complete: true }, anneesValidees: valides(lu), jour: AUJOURDHUI,
  })
  if (ctrl.etat !== 'calcules') verdict('H1. les contrôles', 'DÉFAUT', ctrl.etat === 'muet' ? ctrl.raison : ctrl.etat)
  else {
    console.log(`  les nombres : ${JSON.stringify(nombresDesControles(ctrl))}`)
    // À la main, sur les lignes de la base : les crédits nommés CPAM non associés ; les paiements libres ; la confrontation de 2026.
    const assoc = associationsDe(S)
    const associes = new Set(assoc.map((a) => a.ligne_bancaire_id))
    const payesAssocies = new Set(assoc.map((a) => a.paiement_id))
    const credits26 = lu.lignes.filter((l) => l.date >= '2026-01-01' && l.montant > 0 && /CPAM/.test(l.libelle))
    const libres = credits26.filter((l) => !associes.has(l.id) && l.statut !== 'ignoree')
    const de26 = (d: string) => d >= '2026-01-01'
    const sans = ctrl.creditsSansPaiement.map((c) => c.date).filter(de26).sort()
    const hors = ctrl.creditsHorsDesImports.map((c) => c.date).filter(de26).sort()
    // Le crédit du 17/02 (l'écart : sa référence désigne une journée importée), celui du 10/06 (hors de toute période importée) ;
    // le 12/03 et le 04/06 ont un candidat (proposés, hors des contrôles).
    attendu('H1. les crédits de 2026 sans paiement : l’écart du 17/02 dans un import, le 10/06 hors des imports ; à la main, les crédits CPAM libres',
      JSON.stringify(sans) === JSON.stringify(['2026-02-17']) && JSON.stringify(hors) === JSON.stringify(['2026-06-10'])
        && libres.map((l) => l.date).sort().join(',') === '2026-02-17,2026-03-12,2026-06-04,2026-06-10',
      `sans paiement ${sans.join(', ')} ; hors ${hors.join(', ')} ; libres à la main ${libres.map((l) => l.date).join(', ')}`)
    const sansCredit = ctrl.paiementsSansCredit.map((p) => p.journee).filter(de26).sort()
    const libresALaMain = paiementsEnBase(S).filter((p) => !payesAssocies.has(p.id) && p.montant_centimes !== 0 && p.date_journee_comptable >= '2026-01-01').map((p) => p.date_journee_comptable).sort()
    console.log(`  paiements libres de 2026, à la main : ${libresALaMain.join(', ')} ; sans crédit dits : ${sansCredit.join(', ')}`)
    // Le 13/04 ne se dit plus (28/12/2026, noemie-associations#1, lib/controlesAssuranceMaladie.ts) : le crédit du 14/04, écarté par
    // « Ignorer », est « hors » de l'association, dans la fenêtre du paiement et au libellé de l'assurance maladie — il le verse
    // peut-être ; le paiement n'est pas « qu'aucun crédit ne verse ». À la main, il reste libre (aucune association).
    attendu('H2. les paiements sans crédit : le 16/02 (l’écart), le 10/03 corrigé, le 16/06 (aucun crédit) — le 11/03 et le 02/06 ont un candidat, le 13/04 son crédit écarté du 14/04',
      JSON.stringify(sansCredit) === JSON.stringify(['2026-02-16', '2026-03-10', '2026-06-16']) && libresALaMain.includes('2026-04-13'), `dits ${sansCredit.join(', ')}`)
    attendu('H3. aucune association à revoir', ctrl.associationsARevoir.length === 0, JSON.stringify(ctrl.associationsARevoir))
    const ex = ctrl.exercicesEnEcart?.find((e) => e.annee === 2026) ?? null
    // La confrontation de 2026 à la main : les paiements des crédits associés classés en recette, contre ces crédits et les autres
    // crédits CPAM en recette ; le crédit rapproché d'une pièce n'est pas jugé.
    const parId = new Map(paiementsEnBase(S).map((p) => [p.id, p]))
    const recette = new Set(lu.categories.filter((k) => (k.compte_comptable ?? '').startsWith('7')).map((k) => k.id))
    let a = 0; let b = 0
    for (const l of credits26) {
      if (l.statut !== 'rapprochee' || l.piece_id || !l.categorie_id || !recette.has(l.categorie_id)) continue
      b += C(l.montant)
      if (associes.has(l.id)) a += assoc.filter((x) => x.ligne_bancaire_id === l.id).reduce((s, x) => s + (parId.get(x.paiement_id)?.montant_centimes ?? 0), 0)
    }
    attendu('H4. la confrontation de 2026 (paiements associés contre crédits en recette), recalculée à la main',
      ex !== null && ex.paiementsAssociesCentimes === a && ex.creditsEnRecetteCentimes === b, `contrôle ${JSON.stringify(ex)} ; main ${a} / ${b}`, `${euros(a)} € associés, ${euros(b)} € en recette`)
    verdict('H5. 2025, validé, hors de la confrontation', !ctrl.exercicesEnEcart?.some((e) => e.annee === 2025) ? 'DIT' : 'DÉFAUT', JSON.stringify(ctrl.exercicesEnEcart?.map((e) => e.annee)))
  }
  // Ce que l'assurance maladie doit : la fenêtre que l'écran propose, puis l'imputation recalculée à la main.
  const fa = await lireLeFactureAssuranceMaladie(S, 'cabinet')
  const pa = await lireLesPaiementsAssuranceMaladie(S, 'cabinet')
  if (fa.etat !== 'lus' || pa.etat !== 'lus') verdict('H6. ce que l’assurance maladie doit', 'DÉFAUT', 'une lecture manque')
  else {
    const fenetre = fenetreProposee(fa.imports.lignes, pa.imports.lignes, AUJOURDHUI)
    const du = fenetre && duContrePaye({ facture: { imports: fa.imports, totaux: fa.totaux }, paye: { imports: pa.imports, paiements: pa.paiements }, fenetre, aujourdHui: AUJOURDHUI })
    if (!fenetre || !du || du.etat !== 'compte') verdict('H6. ce que l’assurance maladie doit', 'DÉFAUT', JSON.stringify(du).slice(0, 300))
    else {
      const l = du.lignes.find((x) => x.caisse === 751)!
      // À la main : l'origine, le délai, les journées à part, l'imputation au plus ancien lot ouvert créé au plus tard ce jour-là.
      const lots = json<{ d: string; c: number }[]>(`select coalesce(json_agg(json_build_object('d', date_creation_lot, 'c', montant_centimes) order by date_creation_lot), '[]') from factures_assurance_maladie where dossier_id = '${S}' and part = 'obligatoire'`)
      const pays = paiementsEnBase(S).filter((p) => p.part === 'obligatoire' && p.caisse === 751)
      const imports = json<{ du: string; au: string }[]>(`select coalesce(json_agg(json_build_object('du', periode_du, 'au', periode_au)), '[]') from imports_assurance_maladie where dossier_id = '${S}'`)
      const origine = [lots.map((x) => x.d).sort()[0], imports.map((x) => x.du).sort()[0]].sort()[1]
      const originePaye = decaler(origine, JOURS_DU_DELAI_DE_PAIEMENT)
      const situation = [imports.map((x) => x.au).sort().reverse()[0], AUJOURDHUI].sort()[0]
      const ouverts = lots.filter((x) => x.d >= origine).reduce<{ d: string; reste: number }[]>((t, x) => { const o = t.find((y) => y.d === x.d); if (o) o.reste += x.c; else t.push({ d: x.d, reste: x.c }); return t }, [])
      let aPart = 0; let joursAPart = 0; let sansLotMain = 0
      const dansLaFenetre = (d: string) => d >= fenetre.du && d <= fenetre.au
      for (const [journee, brut] of [...pays.reduce((m, p) => m.set(p.date_journee_comptable, (m.get(p.date_journee_comptable) ?? 0) + p.montant_centimes - p.regularisations_centimes), new Map<string, number>())].sort()) {
        if (journee < origine || journee > situation) continue
        if (journee < originePaye) { aPart += brut; joursAPart++; continue }
        let reste = brut
        for (const lot of ouverts) { if (reste === 0 || lot.d > journee) break; const pris = Math.min(lot.reste, reste); lot.reste -= pris; reste -= pris }
        if (dansLaFenetre(journee)) sansLotMain += reste
      }
      const factureMain = lots.filter((x) => dansLaFenetre(x.d) && x.d >= origine).reduce((t, x) => t + x.c, 0)
      const resteMain = ouverts.filter((x) => dansLaFenetre(x.d)).reduce((t, x) => t + x.reste, 0)
      console.log(`  fenêtre ${fenetre.du} → ${fenetre.au}, origine ${du.origine} (main ${origine}), payé imputé dès le ${du.originePaye} (main ${originePaye})`)
      attendu('H6. ce que l’assurance maladie doit : le facturé, le reste estimé et le payé à part, recalculés à la main',
        du.origine === origine && du.originePaye === originePaye && l.factureCentimes === factureMain && l.resteEstimeCentimes === resteMain && l.payeAPartCentimes === aPart && l.journeesAPart === joursAPart && l.payeSansLotEnFaceCentimes === sansLotMain,
        `module : facturé ${l.factureCentimes}, reste ${l.resteEstimeCentimes}, à part ${l.payeAPartCentimes} (${l.journeesAPart}), sans lot ${l.payeSansLotEnFaceCentimes} ; main : ${factureMain}, ${resteMain}, ${aPart} (${joursAPart}), ${sansLotMain}`,
        `facturé ${euros(l.factureCentimes)}, reste ${euros(l.resteEstimeCentimes)}, à part ${euros(l.payeAPartCentimes)} (${l.journeesAPart} journée(s)), sans lot en face ${euros(l.payeSansLotEnFaceCentimes)}`)
      const nc = du.nonComparables.find((n) => n.part === 'complementaire')
      verdict('H6. la part complémentaire, non comparable (l’organisme non dit), dite à part', nc ? 'DIT' : 'DÉFAUT', JSON.stringify(nc))
    }
  }
}

// ══ G'. LA PURGE DE MINIMISATION, PUIS UN NOUVEL IMPORT ════════════════════════════════════════════════════════════════
console.log('\n══ G’. LA PURGE DES EMPREINTES DES LOTS, PUIS UN NOUVEL IMPORT')
{
  brancherLaPoche(adresse!, CHEF)
  const avant = await lireLaPurgeable(poche as never, 'empreintes', S)
  verdict('G6. rien de purgeable tant que 2025 n’est pas validé depuis un an', avant.etat === 'lu' && avant.nombre === 0 ? 'DIT' : 'DÉFAUT', JSON.stringify(avant))
  // L'horloge déplacée : la validation de 2025 reculée de treize mois (le super-utilisateur, déclencheurs suspendus pour ce seul geste).
  requete(`begin; set local session_replication_role = replica; update exercices_valides set valide_le = valide_le - interval '13 months' where dossier_id = '${S}' and annee = 2025; commit;`)
  brancherLaPoche(adresse!, CHEF)
  const lu = await lireLaPurgeable(poche as never, 'empreintes', S)
  attendu('G6. treize mois plus tard, les empreintes des lots de 2025 purgeables', lu.etat === 'lu' && lu.nombre === LOTS_2025.length, JSON.stringify(lu), JSON.stringify(lu))
  const p = await purgerLesEmpreintes(poche as never, S)
  attendu('G7. « Purger » : les empreintes de 2025 retirées, celles de 2026 gardées, la clé gardée', p.etat === 'faite' && 'empreintes' in p && p.empreintes === LOTS_2025.length
    && compter(`lots_teletransmission_importes where dossier_id = '${S}'`) === LOTS_2026.length && compter(`cles_des_lots_teletransmission where dossier_id = '${S}'`) === 1, JSON.stringify(p))
  const re = await importerLeFacture(S, CHEF, 'cabinet', LOTS_2025, 'bordereaux-2025.pdf')
  verdict('G8. les bordereaux de 2025 réimportés après la purge : la période de l’import purgé n’accepte plus de lot', !re.i.ok ? 'REFUSÉ' : 'DÉFAUT', `écran « ${re.probables} » ; base « ${re.i.refus} »`)
  // L'horloge remise : la validation de 2025 reprend sa date (l'empreinte de l'exercice la porte).
  requete(`begin; set local session_replication_role = replica; update exercices_valides set valide_le = valide_le + interval '13 months' where dossier_id = '${S}' and annee = 2025; commit;`)
  const neuf = await importerLeFacture(S, CHEF, 'cabinet', [{ numero: 901, creeLe: '2026-06-20', caisse: '751', journee: '2026-06-23', factures: [{ obligatoire: 1700, complementaire: 0 }] }], 'juin.pdf')
  attendu('G8. un lot neuf, hors de la période purgée, s’importe', neuf.i.ok, neuf.i.refus)
}

// ══ V. LE CRÉDIT RÉSERVÉ PAR L'ENCAISSEMENT D'UNE FACTURE SOURCE ═══════════════════════════════════════════════════════
console.log('\n══ V. UN DOSSIER BASCULÉ : LE CRÉDIT RÉSERVÉ, PUIS CLASSÉ, PAR L’ENCAISSEMENT D’UNE FACTURE')
{
  const V = await nouveauDossier('BASCULÉ', '2015-03-01')
  brancherLaPoche(adresse!, CHEF)
  await poche.from('comptes_bancaires').insert({ id: nouvelId(9), dossier_id: V, libelle: 'Compte courant', principal: true, compte: null, ouvert_le: '2015-03-01' })
  const im = await importer(V, `releve-v-${RUN}.csv`, csvCaisseEpargne({ du: '2027-02-01', au: '2027-02-09', soldeDebut: 100, soldeFin: 150, operations: [{ date: '2027-02-03', libelle: 'VIR CPAM 751 REF 270202', montant: 50 }] }))
  attendu('V1. le relevé de février 2027 importé', im.erreur === null, im.erreur ?? '')
  requete(`update dossiers set ventes_par_les_factures = true where id = '${V}';`)
  const fi = await rpc('enregistrer_facture', { p_dossier_id: V, p_facture_id: null, p_facture: { type: 'facture', type_client: 'non_assujetti', tiers_nom: 'Particulier fictif',
    tiers_adresse: null, date_emission: '2027-02-01', date_echeance: null, mentions_legales: mentionTva('exonere', 'cgi_261_4_1'), emetteur_nom: `BASCULÉ ${RUN}`,
    emetteur_siret: null, emetteur_adresse: null, montant_ht: 50, montant_tva: 0, montant_ttc: 50, contact_id: null, nature_operation: 'services' },
    p_lignes: [{ designation: 'Soins fictifs', quantite: 1, prix_unitaire_ht: 50, taux_tva: 0 }], p_valider: true })
  const ligneRendue = (Array.isArray(fi.data) ? fi.data[0] : fi.data) as { facture_id?: string } | null
  if (!fi.ok || !ligneRendue?.facture_id) throw new Error(`la facture source de V : ${fi.refus} ${JSON.stringify(fi.data)}`)
  const f = ligneRendue.facture_id
  const credit = ligneDe(V, 'VIR CPAM 751 REF 270202')
  const e = await rpc('enregistrer_encaissement', { p_dossier_id: V, p_facture_id: f, p_date: '2027-02-03', p_montant: 50, p_moyen: 'virement', p_ligne_bancaire_id: credit.id, p_repartition: [{ taux: 0, montant: 50 }] })
  attendu('V2. la facture source validée, encaissée sur le crédit du 03/02 (le crédit réservé, G2)', e.ok, e.refus)
  const imp: ImportAEnvoyer = { version: 1, rejets: null, paiements: [{ date_journee_comptable: '2027-02-02', regime: 1, caisse: 751, organisme_complementaire: null, part: 'obligatoire', montant_centimes: 5000, regularisations_centimes: 0, nombre_de_factures: 1 }] }
  attendu('V3. le paiement du 02/02 importé', (await rpc('importer_paiements_assurance_maladie', { p_dossier_id: V, p_import: imp })).ok, 'refusé')
  // L'onglet d'un dossier basculé passe les mouvements que G2 retient, lus des encaissements (retenusParLesVentes).
  async function associerRetenu(etape: string) {
    brancherLaPoche(adresse!, CHEF)
    const pl = await lireLesPaiementsAssuranceMaladie(V, 'cabinet')
    const lu = lire(V)
    if (pl.etat !== 'lus' || pl.associations === null) throw new Error('les paiements de V ne se lisent pas')
    const r = rapprocherLesPaiements({ mouvements: { lignes: lu.lignes as never, complete: true }, paiements: pl.paiements, associations: pl.associations,
      retenusParLesVentes: new Set([credit.id]), anneesValidees: new Set(), jour: AUJOURDHUI })
    const dit = r.etat === 'calcule' ? refusDeLAssociation(r, [{ mouvementId: credit.id, paiementIds: [paiementDe(V, '2027-02-02')] }]) : r.raison
    const i = await rpc('associer_paiements_assurance_maladie', { p_dossier_id: V, p_paiements: [paiementDe(V, '2027-02-02')], p_lignes: [credit.id] })
    confronter(etape, dit, i, true)
  }
  await associerRetenu('V4. associer le crédit réservé par l’encaissement d’une facture source')
  const k = await rpc('classer_mouvement_par_encaissements', { p_dossier_id: V, p_ligne_bancaire_id: credit.id })
  attendu('V5. le crédit classé par ses encaissements', k.ok, k.refus)
  await associerRetenu('V5. associer le crédit classé par ses encaissements')
}

// ══ I. LA SAUVEGARDE, LA SUPPRESSION, LA RESTAURATION ══════════════════════════════════════════════════════════════════
console.log('\n══ I. LA SAUVEGARDE, LA SUPPRESSION, LA RESTAURATION')
{
  const tables = ['imports_assurance_maladie', 'paiements_assurance_maladie', 'paiements_assurance_maladie_mouvements', 'remplacements_assurance_maladie', 'imports_factures_assurance_maladie', 'factures_assurance_maladie']
  const empreinte = () => tables.map((t) => `${t}:${requete(`select count(*) || '/' || coalesce(md5(string_agg(row_to_json(x)::text, '|' order by id)), '') from ${t} x where dossier_id = '${S}'`)}`).join(' ')
  const avant = empreinte()
  try {
    brancherLaPoche(adresse!, CHEF)
    const sauvegarde = await exporterDossier(S, 'chef_ou_super_administrateur')
    const portees = Object.keys(sauvegarde.contenu)
    const lignesPortees = tables.map((t) => `${t}:${sauvegarde.contenu[t]?.length ?? 'absente'}`).join(' ')
    // La clé et le registre sont au plan (leurs tables nommées), mais sans policy : leur lecture rend zéro ligne, et le manifeste le dit.
    const horsDeLaSauvegarde = ['cles_des_lots_teletransmission', 'lots_teletransmission_importes'].map((t) => `${t}:${sauvegarde.contenu[t]?.length ?? 'absente'}`)
    attendu('I1. la sauvegarde porte les six tables du domaine ligne à ligne ; la clé des lots et leur registre, zéro ligne, le manifeste le dit',
      tables.every((t) => (sauvegarde.contenu[t]?.length ?? -1) === compter(`${t} where dossier_id = '${S}'`)) && horsDeLaSauvegarde.every((x) => /:(0|absente)$/.test(x))
        && JSON.stringify(sauvegarde.manifeste).includes('lots_teletransmission_importes'),
      `${lignesPortees} ; ${horsDeLaSauvegarde.join(' ')} ; portées : ${portees.length}`, `${lignesPortees} ; ${horsDeLaSauvegarde.join(' ')}`)
    const p = await enregistrerLePaquetTelecharge({ dossierId: S, annee: 2025, empreinteExercice: requete(`select empreinte from exercices_valides where dossier_id = '${S}' and annee = 2025`), empreinteDuManifeste: '0'.repeat(64), fichiers: 1, nonVerifiees: 0 })
    if (!p.ok) throw new Error(`le paquet de 2025 : ${p.message}`)
    await supprimerDossierDefinitivement(S, { superAdministrateur: false, facturesNommees: [] })
    attendu('I2. le dossier supprimé : ses empreintes de lots et sa clé avec', compter(`lots_teletransmission_importes where dossier_id = '${S}'`) === 0 && compter(`cles_des_lots_teletransmission where dossier_id = '${S}'`) === 0 && compter(`dossiers where id = '${S}'`) === 0, 'il en reste')
    brancherLaPoche(adresse!, SUPER)
    await restaurerSauvegarde(sauvegarde)
    const ecarts = await verifierRestauration(sauvegarde)
    const apres = empreinte()
    attendu('I3. restauré : les six tables à l’identique, aucun écart de verifierRestauration', ecarts.length === 0 && apres === avant, `${ecarts.length} écart(s) ; ${avant === apres ? '' : `avant ${avant} ; après ${apres}`}`)
    attendu('I3. restauré sans registre ni clé', compter(`lots_teletransmission_importes where dossier_id = '${S}'`) === 0 && compter(`cles_des_lots_teletransmission where dossier_id = '${S}'`) === 0, 'un registre est revenu')
    const re = await importerLeFacture(S, CHEF, 'cabinet', LOTS_2026, 'bordereaux-2026.pdf')
    verdict('I4. les bordereaux de 2026 réimportés sur le dossier restauré : la période d’un import sans registre les refuse', !re.i.ok ? 'REFUSÉ' : 'DÉFAUT', `écran « ${re.probables} » ; base « ${re.i.refus} »`)
    const imp2026 = importsDuFacture(S).find((i) => i.premier_lot_le >= '2026-01-01' && i.nombre_de_lots === LOTS_2026.length)
    const ret = imp2026 ? await rpc('retirer_import_factures_assurance_maladie', { p_import_id: imp2026.id }) : { ok: false, refus: 'introuvable', code: '' }
    const re2 = await importerLeFacture(S, CHEF, 'cabinet', LOTS_2026, 'bordereaux-2026.pdf')
    attendu('I5. l’import restauré retiré, ses bordereaux se réimportent (le remède que dit le refus)', ret.ok && re2.i.ok, `${ret.refus} ${re2.i.refus}`)
    const r = await rapprochementDe(S)
    attendu('I6. les associations restaurées se relisent à l’onglet', r.mouvementsAssocies.size === new Set(associationsDe(S).map((a) => a.ligne_bancaire_id)).size && r.mouvementsAssocies.size > 0, `${r.mouvementsAssocies.size}`)
  } catch (e) {
    verdict('I. sauvegarde, suppression, restauration', 'DÉFAUT', messageErreur(e, 'a levé'))
  }
}

// ══ J. LE RESTE DÛ NON NUL ═════════════════════════════════════════════════════════════════════════════════════════════
// (25/12/2026, la veille.) Le bloc H n'éprouve « ce que l'assurance maladie doit » que là où tout le facturé est payé (le reste à
// zéro). Ici un dossier neuf de 2026, rien de validé : des lots dont une partie n'est pas payée, un lot payé en deux fois, un lot
// payé en trop (le surplus « sans lot en face ») puis l'indu repris par une régularisation, un organisme (la caisse 921) sans aucun
// paiement, le payé des sept premiers jours à part (DUCP-Q1 (A)), un mois sans paiement, la part complémentaire non comparable, un
// forfait. Le module (lib/duContrePaye.ts) se joue par lui-même : `DU_CONTRE_PAYE_PREVU` (baissé) ne garde que l'écran
// (components/DuContrePaye.tsx), comme ses tests le font. LES ATTENDUS SONT ÉCRITS À LA MAIN, en centimes, ci-dessous — jamais
// tirés d'une seconde copie de l'algorithme : chaque nombre suit des données de la table, dans l'ordre de l'imputation.
//
//   Lots (caisse 751, part obligatoire), créés le : L0 02/03 60,00 · L1 10/03 100,00 (+ 12,00 complémentaire) · L2 01/04 70,00 ·
//   L3 15/04 90,00 · L4 04/05 120,00 · L6 05/06 15,00 · L5 26/06 25,00 ; caisse 921 : 10/04 40,00.
//   Paiements (caisse 751), journées : 27/02 25,00 (avant l'origine, hors du compte) · 02/03 25,00 et 06/03 15,00 (les sept premiers
//   jours : à part, 40,00 sur deux journées) · 11/03 60,00 (L0 soldé) · 13/03 40,00 et 20/03 60,00 (L1 en deux fois) · 06/04 100,00
//   (L2 soldé, 30,00 sans lot en face : L3 est créé après) · 20/04 +45,00 et −30,00 (net 15,00, régularisation −30,00, brut 45,00 :
//   L3 à 45,00) · 30/06 10,00 (L3 à 35,00) ; complémentaire 13/03 12,00 ; un forfait le 27/04, 50,00. Aucun paiement en mai.
//   L'origine : le plus tardif du premier lot (02/03) et de la première journée (27/02) = 02/03 ; le payé s'impute dès le 09/03 ;
//   la situation : la dernière journée importée, 30/06. Restes : L3 35,00 (76 jours), L4 120,00 (57), L6 15,00 (25), L5 25,00 (4) ;
//   la caisse 921 : 40,00 (81 jours).
console.log('\n══ J. CE QUE L’ASSURANCE MALADIE DOIT, LE RESTE NON NUL (BOR5), ET LES CINQ CONTRÔLES SUR CE JEU (NOE6)')
{
  const R = await nouveauDossier('RESTE', '2015-03-01')
  brancherLaPoche(adresse!, CHEF)
  {
    const { error } = await poche.from('comptes_bancaires').insert({ id: nouvelId(9), dossier_id: R, libelle: 'Compte courant', principal: true, compte: null, ouvert_le: '2015-03-01' })
    if (error) throw new Error(`le compte de R : ${error.code} ${error.message}`)
  }
  const DATA_R: LigneDuFichier[] = [
    { journee: '2026-02-27', caisse: 751, amo: paye(2500), amc: null },
    { journee: '2026-03-02', caisse: 751, amo: paye(2500), amc: null },
    { journee: '2026-03-06', caisse: 751, amo: paye(1500), amc: null },
    { journee: '2026-03-11', caisse: 751, amo: paye(6000), amc: null },
    { journee: '2026-03-13', caisse: 751, amo: paye(4000), amc: paye(1200) },
    { journee: '2026-03-20', caisse: 751, amo: paye(6000), amc: null },
    { journee: '2026-04-06', caisse: 751, amo: paye(10000), amc: null },
    { journee: '2026-04-20', caisse: 751, amo: paye(4500), amc: null }, { journee: '2026-04-20', caisse: 751, amo: paye(-3000), amc: null },
    { journee: '2026-06-30', caisse: 751, amo: paye(1000), amc: null },
  ]
  const x = await lireLExport(R, CHEF, 'cabinet', csvDeLExport(DATA_R))
  if (x.envoi === null) throw new Error(`l’export de R : ${x.refus}`)
  const i = await rpc('importer_paiements_assurance_maladie', { p_dossier_id: R, p_import: x.envoi })
  confronter('J1. les paiements de 2026 (un indu repris le 20/04, le complémentaire du 13/03) importés', x.refus, i, false)
  const au2004 = paiementsEnBase(R).find((p) => p.date_journee_comptable === '2026-04-20')
  attendu('J1. la journée du 20/04 gardée net 15,00, régularisations −30,00 (le brut 45,00)', au2004?.montant_centimes === 1500 && au2004.regularisations_centimes === -3000, JSON.stringify(au2004))
  const forfait: ImportAEnvoyer = { version: 1, rejets: null, paiements: [{ date_journee_comptable: '2026-04-27', regime: 1, caisse: 751, organisme_complementaire: null, part: 'forfait', montant_centimes: 5000, regularisations_centimes: 0, nombre_de_factures: 0 }] }
  confronter('J1. un forfait du 27/04 importé à part', refusDeLImport(forfait, AUJOURDHUI), await rpc('importer_paiements_assurance_maladie', { p_dossier_id: R, p_import: forfait }), false)
  const lot = (numero: number, creeLe: string, obligatoire: number, caisse = '751', complementaire = 0): LotDeLaDemonstration =>
    ({ numero, creeLe, caisse, journee: decaler(creeLe, 2), factures: [{ obligatoire, complementaire }] })
  const LOTS_R = [lot(601, '2026-03-02', 6000), lot(602, '2026-03-10', 10000, '751', 1200), lot(603, '2026-04-01', 7000), lot(604, '2026-04-10', 4000, '921'),
    lot(605, '2026-04-15', 9000), lot(606, '2026-05-04', 12000), lot(607, '2026-06-05', 1500), lot(608, '2026-06-26', 2500)]
  const f = await importerLeFacture(R, CHEF, 'cabinet', LOTS_R, 'bordereaux-reste.pdf')
  confronter('J2. les bordereaux de 2026 (huit lots, deux caisses) importés', f.refus, f.i, false)
  const facturesR = json<{ d: string; caisse: number | null; regime: number | null; part: string; c: number; n: number }[]>(`select coalesce(json_agg(json_build_object('d', date_creation_lot, 'caisse', caisse, 'regime', regime, 'part', part, 'c', montant_centimes, 'n', nombre_de_factures) order by date_creation_lot, part), '[]') from factures_assurance_maladie where dossier_id = '${R}'`)
  attendu('J2. le facturé gardé : 480,00 sous la caisse 751, 40,00 sous la 921, 12,00 complémentaire, le régime 1 lu du libellé',
    facturesR.filter((t) => t.part === 'obligatoire' && t.caisse === 751 && t.regime === 1).reduce((s, t) => s + t.c, 0) === 48000
      && facturesR.filter((t) => t.part === 'obligatoire' && t.caisse === 921 && t.regime === 1).reduce((s, t) => s + t.c, 0) === 4000
      && facturesR.filter((t) => t.part === 'complementaire').reduce((s, t) => s + t.c, 0) === 1200, JSON.stringify(facturesR))

  brancherLaPoche(adresse!, CHEF)
  const fa = await lireLeFactureAssuranceMaladie(R, 'cabinet')
  const pa = await lireLesPaiementsAssuranceMaladie(R, 'cabinet')
  if (fa.etat !== 'lus' || pa.etat !== 'lus') verdict('J3. ce que l’assurance maladie doit', 'DÉFAUT', 'une lecture manque')
  else {
    const fenetre = fenetreProposee(fa.imports.lignes, pa.imports.lignes, AUJOURDHUI)
    attendu('J3. la fenêtre proposée : du premier lot commun (02/03) au dernier lot importé (26/06)', fenetre?.du === '2026-03-02' && fenetre.au === '2026-06-26', JSON.stringify(fenetre))
    const du = (w: { du: string; au: string }) => duContrePaye({ facture: { imports: fa.imports, totaux: fa.totaux }, paye: { imports: pa.imports, paiements: pa.paiements }, fenetre: w, aujourdHui: AUJOURDHUI })
    const tranches = (a: number, b: number, c: number, d: number) => ({ sept_jours_au_plus: a, de_8_a_30_jours: b, de_31_a_90_jours: c, plus_de_90_jours: d })
    // Les attendus, à la main (l'en-tête du bloc) : la fenêtre entière, puis avril seul.
    const ATTENDUS = [
      { nom: 'la fenêtre proposée (02/03 → 26/06)', w: { du: '2026-03-02', au: '2026-06-26' },
        l751: { enFace: 'les_deux', factureCentimes: 48000, payeDesJourneesCentimes: 34500, payeImputeCentimes: 28500, resteEstimeCentimes: 19500,
          tranches: tranches(2500, 1500, 15500, 0), plusAncienLotOuvert: '2026-04-15', payeSansLotEnFaceCentimes: 3000, payeAPartCentimes: 4000, journeesAPart: 2, facturesFacturees: 7, facturesPayees: 7 },
        l921: { enFace: 'facture_seul', factureCentimes: 4000, payeDesJourneesCentimes: 0, payeImputeCentimes: 0, resteEstimeCentimes: 4000,
          tranches: tranches(0, 0, 4000, 0), plusAncienLotOuvert: '2026-04-10', payeSansLotEnFaceCentimes: 0, payeAPartCentimes: 0, journeesAPart: 0, facturesFacturees: 1, facturesPayees: 0 },
        total: { factureCentimes: 52000, payeDesJourneesCentimes: 34500, resteEstimeCentimes: 23500, payeSansLotEnFaceCentimes: 3000, payeAPartCentimes: 4000, journeesAPart: 2 },
        complementaire: { factureCentimes: 1200, payeDesJourneesCentimes: 1200 }, horsFacture: { forfaitsCentimes: 5000, regularisationsCentimes: -3000 },
        moisSansLot: [] as string[], moisSansPaiement: ['2026-05'] },
      { nom: 'avril seul (01/04 → 30/04)', w: { du: '2026-04-01', au: '2026-04-30' },
        l751: { enFace: 'les_deux', factureCentimes: 16000, payeDesJourneesCentimes: 14500, payeImputeCentimes: 12500, resteEstimeCentimes: 3500,
          tranches: tranches(0, 0, 3500, 0), plusAncienLotOuvert: '2026-04-15', payeSansLotEnFaceCentimes: 3000, payeAPartCentimes: 4000, journeesAPart: 2, facturesFacturees: 2, facturesPayees: 2 },
        l921: { enFace: 'facture_seul', factureCentimes: 4000, payeDesJourneesCentimes: 0, payeImputeCentimes: 0, resteEstimeCentimes: 4000,
          tranches: tranches(0, 0, 4000, 0), plusAncienLotOuvert: '2026-04-10', payeSansLotEnFaceCentimes: 0, payeAPartCentimes: 0, journeesAPart: 0, facturesFacturees: 1, facturesPayees: 0 },
        total: { factureCentimes: 20000, payeDesJourneesCentimes: 14500, resteEstimeCentimes: 7500, payeSansLotEnFaceCentimes: 3000, payeAPartCentimes: 4000, journeesAPart: 2 },
        complementaire: null, horsFacture: { forfaitsCentimes: 5000, regularisationsCentimes: -3000 },
        moisSansLot: [] as string[], moisSansPaiement: ['2026-05'] },
    ]
    const champs = ['enFace', 'factureCentimes', 'payeDesJourneesCentimes', 'payeImputeCentimes', 'resteEstimeCentimes', 'tranches', 'plusAncienLotOuvert',
      'payeSansLotEnFaceCentimes', 'payeAPartCentimes', 'journeesAPart', 'facturesFacturees', 'facturesPayees'] as const
    for (const a of ATTENDUS) {
      const r = du(a.w)
      if (r.etat !== 'compte') { verdict(`J3. ${a.nom}`, 'DÉFAUT', JSON.stringify(r).slice(0, 300)); continue }
      attendu(`J3. ${a.nom} : l’origine 02/03, le payé imputé dès le 09/03, la situation au 30/06`,
        r.origine === '2026-03-02' && r.originePaye === '2026-03-09' && r.situationAu === '2026-06-30', `${r.origine} ${r.originePaye} ${r.situationAu}`)
      for (const [caisse, attenduDeLaCaisse] of [[751, a.l751], [921, a.l921]] as const) {
        const l = r.lignes.find((x) => x.caisse === caisse && x.regime === 1)
        const ecarts = l ? champs.filter((k) => JSON.stringify(l[k]) !== JSON.stringify(attenduDeLaCaisse[k])).map((k) => `${k} : module ${JSON.stringify(l[k])}, main ${JSON.stringify(attenduDeLaCaisse[k])}`) : ['la ligne manque']
        attendu(`J3. ${a.nom} : la caisse ${caisse}, par organisme, recalculée à la main`, ecarts.length === 0, ecarts.join(' ; '),
          `facturé ${euros(attenduDeLaCaisse.factureCentimes)}, reste estimé ${euros(attenduDeLaCaisse.resteEstimeCentimes)}, sans lot en face ${euros(attenduDeLaCaisse.payeSansLotEnFaceCentimes)}, à part ${euros(attenduDeLaCaisse.payeAPartCentimes)}`)
      }
      attendu(`J3. ${a.nom} : deux organismes comparés, les totaux à la main`, r.lignes.length === 2 && JSON.stringify(r.total) === JSON.stringify(a.total), `module ${JSON.stringify(r.total)} ; main ${JSON.stringify(a.total)}`)
      const nc = r.nonComparables.find((n) => n.part === 'complementaire')
      attendu(`J3. ${a.nom} : la part complémentaire non comparable${a.complementaire ? ', ses deux faits' : ', absente de la fenêtre'}`,
        a.complementaire === null ? nc === undefined : nc?.raison === 'complementaire_non_dite' && nc.factureCentimes === a.complementaire.factureCentimes && nc.payeDesJourneesCentimes === a.complementaire.payeDesJourneesCentimes,
        JSON.stringify(r.nonComparables))
      attendu(`J3. ${a.nom} : hors du facturé (le forfait, la régularisation de l’indu), les mois sans import`,
        JSON.stringify(r.horsFacture) === JSON.stringify(a.horsFacture) && JSON.stringify(r.moisSansLot) === JSON.stringify(a.moisSansLot) && JSON.stringify(r.moisSansPaiement) === JSON.stringify(a.moisSansPaiement),
        `module ${JSON.stringify({ h: r.horsFacture, l: r.moisSansLot, p: r.moisSansPaiement })}`)
      const dits = [phraseDuPayeAPart(r), ...avisDuCompte(r), ...r.lignes.map((l) => EN_FACE_DIT[l.enFace] ?? '')].join(' ')
      verdict(`J3. ${a.nom} : ce que l’écran dit — le payé à part (deux journées), le mois sans paiement, l’organisme sans paiement ; jamais « impayé »`,
        /40,00\s€ sur 2 journées comptables/.test(dits) && /05\/2026/.test(dits) && dits.includes(EN_FACE_DIT.facture_seul!) && !/impay/i.test(dits) ? 'DIT' : 'DÉFAUT', dits.slice(0, 600))
    }
    // Au-delà du dernier lot (26/06) ET de la dernière journée importée (30/06) : les deux côtés manquent.
    const a = du({ du: '2026-03-02', au: '2026-07-31' })
    verdict('J3. une fenêtre au-delà du dernier lot et de la dernière journée importés : non couverte des deux côtés, jamais un reste', a.etat === 'non_couvert' && a.cotes.join() === 'facture,paye' ? 'DIT' : 'DÉFAUT', JSON.stringify(a).slice(0, 200))
    const b = du({ du: '2026-03-02', au: '2026-06-28' })
    verdict('J3. une fenêtre au-delà du dernier lot seul (28/06) : non couverte côté facturé', b.etat === 'non_couvert' && b.cotes.join() === 'facture' ? 'DIT' : 'DÉFAUT', JSON.stringify(b).slice(0, 200))
    const partiel = duContrePaye({ facture: { imports: fa.imports, totaux: { ...fa.totaux, complete: false } }, paye: { imports: pa.imports, paiements: pa.paiements }, fenetre: fenetre!, aujourdHui: AUJOURDHUI })
    verdict('J3. le facturé lu en partie : muet, jamais 0', partiel.etat === 'lecture_partielle' ? 'DIT' : 'DÉFAUT', JSON.stringify(partiel))
  }

  // Les cinq contrôles sur ce jeu : un relevé de février à août 2026, des crédits associés, classés, écartés.
  const OPS_R: OperationDuFichier[] = [
    { date: '2026-03-04', libelle: 'VIR CPAM 751 REF 260302', montant: 25 }, { date: '2026-03-13', libelle: 'VIR CPAM 751 REF 260311', montant: 60 },
    { date: '2026-03-16', libelle: 'VIR CPAM 751 REF 260313', montant: 40 }, { date: '2026-03-23', libelle: 'VIR CPAM 751 REF 260320', montant: 60 },
    { date: '2026-04-08', libelle: 'VIR CPAM 751 REF 260406', montant: 100 }, { date: '2026-04-22', libelle: 'VIR CPAM 751 REF 260420', montant: 15 },
    { date: '2026-05-12', libelle: 'VIR CPAM 751 REF 260511', montant: 33 }, { date: '2026-08-14', libelle: 'VIR CPAM 751 REF 260812', montant: 22 },
  ]
  const im = await importer(R, `releve-r-${RUN}.csv`, csvCaisseEpargne({ du: '2026-02-01', au: '2026-08-31', soldeDebut: 0, soldeFin: OPS_R.reduce((t, o) => t + o.montant, 0), operations: OPS_R }))
  attendu('J4. le relevé de R (février à août 2026) importé', im.erreur === null, im.erreur ?? '')
  const L = (ref: string) => ligneDe(R, `VIR CPAM 751 REF ${ref}`)
  const groupes: GroupeAAssocier[] = [['260302', '2026-03-02'], ['260311', '2026-03-11'], ['260313', '2026-03-13'], ['260320', '2026-03-20'], ['260406', '2026-04-06']]
    .map(([ref, j]) => ({ mouvementId: L(ref).id, paiementIds: [paiementDe(R, j)] }))
  const as = await associer(R, groupes)
  confronter('J4. cinq crédits associés à leur journée', as.dit, as.i, false)
  // Classés en recette : trois crédits associés, deux sans paiement associé ; écarté après son association : celui du 23/03.
  let refus = 0
  for (const ref of ['260311', '260313', '260406', '260420', '260511']) {
    const k = await affecter(R, L(ref), cat('ventes_prestations'))
    if (!k.ok) { refus++; console.log(`  J4. ${ref} non classé : ${k.refus}`) }
  }
  attendu('J4. cinq crédits classés en recette (« Affecter »)', refus === 0, `${refus} refusé(s)`)
  brancherLaPoche(adresse!, CHEF)
  const ig = await poche.from('lignes_bancaires').update({ statut: 'ignoree', piece_id: null }).eq('id', L('260320').id).eq('statut', 'non_rapprochee').select('id').maybeSingle()
  attendu('J4. le crédit associé du 23/03 écarté par « Ignorer » (la base l’accepte : le contrôle le dira)', !ig.error && ig.data !== null, ig.error ? `${ig.error.code} ${ig.error.message}` : 'rien écrit')

  const pl = await lireLesPaiementsAssuranceMaladie(R, 'cabinet')
  const lu = lire(R)
  if (pl.etat !== 'lus') throw new Error('les paiements de R ne se relisent pas')
  const ctrl = controlesDeLAssuranceMaladie({
    drapeau: true, offre: { codeNaf: '86.21Z', moduleOuvert: true }, lu: pl as never,
    releve: { lignes: lu.lignes as MouvementControle[], complete: true }, retenusParLesVentes: new Set(), categories: lu.categories,
    ventilations: { lignes: [], complete: true }, anneesValidees: valides(lu), jour: AUJOURDHUI,
  })
  if (ctrl.etat !== 'calcules') verdict('J5. les cinq contrôles sur ce jeu', 'DÉFAUT', ctrl.etat === 'muet' ? ctrl.raison : ctrl.etat)
  else {
    console.log(`  les nombres : ${JSON.stringify(nombresDesControles(ctrl))}`)
    const dates = (xs: readonly { date: string }[]) => xs.map((c) => c.date).sort().join(',')
    // 1. Le crédit du 12/05 (sa référence désigne le 11/05, sans paiement ; dans la période d'un import) ; 2. celui du 14/08, hors
    // de toute période importée (la dernière journée, 30/06, plus cinq jours).
    attendu('J5. contrôle 1 : un crédit sans paiement dans un import (12/05)', dates(ctrl.creditsSansPaiement) === '2026-05-12', dates(ctrl.creditsSansPaiement))
    attendu('J5. contrôle 2 : un crédit hors des imports (14/08)', dates(ctrl.creditsHorsDesImports) === '2026-08-14', dates(ctrl.creditsHorsDesImports))
    // 3. Les paiements qu'aucun crédit ne verse : 27/02 (le crédit du 04/03 associé au 02/03), 06/03, le complémentaire du 13/03, le
    // forfait du 27/04, le 30/06 ; le 20/04 a un candidat (le crédit du 22/04, laissé libre).
    const sc = ctrl.paiementsSansCredit.map((p) => `${p.journee}:${p.montantCentimes}`).sort().join(',')
    attendu('J5. contrôle 3 : les paiements sans crédit (27/02, 06/03, le complémentaire du 13/03, le forfait du 27/04, 30/06)',
      sc === '2026-02-27:2500,2026-03-06:1500,2026-03-13:1200,2026-04-27:5000,2026-06-30:1000', sc)
    // 4. L'association du 23/03, écartée depuis.
    const ar = ctrl.associationsARevoir.map((c) => `${c.genre}:${c.date}:${'raison' in c ? c.raison : ''}`).join(',')
    attendu('J5. contrôle 4 : l’association du crédit écarté du 23/03 à revoir', ar === 'association_contredite:2026-03-23:ecarte', ar)
    // 5. 2026 : associés en recette 60 + 40 + 100 = 200,00 ; crédits en recette 200 + 15 + 33 = 248,00 ; le 22/04 et le 12/05 en
    // recette sans paiement ; le 04/03, associé, pas classé.
    const ex = ctrl.exercicesEnEcart?.find((e) => e.annee === 2026)
    attendu('J5. contrôle 5 : la confrontation de 2026, 200,00 associés contre 248,00 en recette, à la main',
      ex !== undefined && ex.paiementsAssociesCentimes === 20000 && ex.creditsEnRecetteCentimes === 24800 && dates(ex.enRecetteSansPaiement) === '2026-04-22,2026-05-12'
        && ex.associesAClasser === 1 && ex.associesHorsRecette.length === 0 && ex.associesEnEcart.length === 0, JSON.stringify(ex))
  }
}

// ── Le compte rendu ───────────────────────────────────────────────────────────────────────────────────────────────────
const parGenre = new Map<Genre, number>()
for (const v of verdicts) parGenre.set(v.genre, (parGenre.get(v.genre) ?? 0) + 1)
console.log('\nTABLE')
for (const v of verdicts) console.log(`  ${v.genre.padEnd(8)} | ${v.geste}${v.genre === 'PASSE' ? '' : ` | ${v.detail.slice(0, 300)}`}`)
console.log(`\nRÉSUMÉ — ${verdicts.length} verdicts : ${(['PASSE', 'REFUSÉ', 'DIT', 'QUESTION', 'DÉFAUT'] as Genre[]).map((g) => `${g} ${parGenre.get(g) ?? 0}`).join(', ')}.`)
console.log(`Cabinet ${CABINET} et ses dossiers laissés dans la réplique.`)
process.exitCode = (parGenre.get('DÉFAUT') ?? 0) > 0 ? 1 : 0
