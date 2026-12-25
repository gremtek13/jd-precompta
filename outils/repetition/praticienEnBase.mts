// LE PARCOURS DU PRATICIEN, EN BASE, SOUS LA SESSION D'UN ACCÈS CLIENT (25/12/2026) — ce que la répétition en base (enBase.mts)
// joue sous le chef du cabinet, joué ici sous la session du CLIENT : le rôle `authenticated` et les revendications du jeton de son
// compte (le PostgREST de poche, postgrestDePoche.mts, et son faux du stockage sous les vraies policies des seaux), sur une
// RÉPLIQUE, dans un dossier neuf du premier dossier réel (santé, BNC, trésorerie, exonéré, basculé). Chaque geste part des
// fonctions de src/lib que l'écran de l'espace client appelle, ou de la requête même de l'écran (`supabase.rpc(…)` recopiée de
// src/pages/Client*.tsx, nommée sous le geste), avec ce que l'écran lit pour juger AVANT le clic, lu sous la même session.
//
// Quatre accès, aux cases réalistes : `nu` (aucune case), `dossier` (« Dossier »), `banque-caisse` (« Dossier », « Banque »,
// « Caisse »), `tout` (toutes, « Ventes » comprise). Pour chaque geste et chaque accès, un verdict :
//   - PASSE : la base a écrit, et la relecture en superutilisateur trouve ce que l'écran croit avoir écrit ;
//   - REFUSÉ, DIT : la base refuse, et l'écran le disait avant le clic (sa lecture ne l'offre pas, ou son module le refuse) ;
//   - DÉFAUT : un refus que l'écran ne prévoit pas (son code et son message), ou une écriture dite faite et absente, ou une
//     lecture dont l'écran a besoin rendue vide en silence (la RLS refuse une lecture en rendant ZÉRO ligne, sans erreur).
// Chaque affirmation a son contrôle, qui peut échouer ; l'outil sort en 1 s'il en échoue un que la table ne range pas en DÉFAUT
// connu (`--attendus=` : les défauts déjà établis, par leur clé, qui ne font pas échouer la passe).
//
// Mode d'emploi, depuis la racine du dépôt :
//
//     node outils/repetition/lancer.mjs --praticien postgresql://postgres@127.0.0.1:<port>/<base>
//
// L'outil REFUSE une base nommée `postgres` (jamais la production) : il écrit. Il pose en superutilisateur ce que l'application
// ne fait pas (un cabinet et ses comptes jetables, les accès clients — ACCES1 réserve leur insertion au service et au
// super-administrateur), puis le cabinet (le chef, sous sa session) règle le dossier comme l'onglet Informations le fait.
// CE QUI EST SIMULÉ : le stockage (les lignes de `storage.objects` sous la session, les octets en mémoire) et la lecture
// d'extract-piece (sa vraie source sous le harnais des Edge Functions, Textract et le modèle rendant un texte fictif).
// Le récit : HISTORIQUE.md, « LE PARCOURS DU PRATICIEN, EN BASE, SOUS LA SESSION D'UN ACCÈS CLIENT ».
import { spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { brancherLaPoche, brancherLesFonctions, octetsDuStockage, supabase as poche } from './postgrestDePoche.mts'
import { csvPaiementsAssuranceMaladie, lireLesPaiementsCommeLaSection, reglageDeLExport, type FactureDeLExport } from './fichiersDuPraticien.mts'
import { chargerFonction, mondeDeReference, requeteDe, sourceDe, type Monde, type Personne } from '../../src/test/fonctionsEdge'
import { deposerFichier } from '../../src/lib/depot'
import { ajouterCommentaire } from '../../src/lib/commentaires'
import { lireLaCaisseDuClient } from '../../src/lib/caisseClientLecture'
import { refusDuRetraitDuClient } from '../../src/lib/caisseClient'
import {
  caisseRejouee, dossierDuClient, saisieDuClient, verdictDuMoisDuClient, refusDuGesteDeCaisse, type FormulaireDuClient,
} from '../../src/lib/caisseClient'
import { caisseDeMesPieces, pieceVueParLeClient, premiereAnneeLue, verdictDeLaCorrectionDuClient, verdictDuPaiement } from '../../src/lib/paiementDeMesPieces'
import { lireMesNotesDeFrais } from '../../src/lib/notesDeFraisLecture'
import { formulaireNeuf, parametresDeLEnregistrement, saisieDuFormulaire as saisieDeLaNote } from '../../src/lib/notesDeFraisVue'
import { lireMesAchats } from '../../src/lib/achatsClientLecture'
import { lireMesDemandes, lireMesDocuments } from '../../src/lib/documentsEtDemandesLecture'
import { depotsCitables } from '../../src/lib/documentsEtDemandesVue'
import { lireLEcheancierDuClient } from '../../src/lib/echeancierClientLecture'
import { enregistrerParametresFacturation } from '../../src/lib/parametresFacturationEcriture'
import { mentionTva } from '../../src/lib/statutTva'
import { enregistrerContact } from '../../src/lib/contactsEcriture'
import { csvCaisseEpargne, csvLcl, lireLeReleveCommeLOnglet } from './fichiersDuPraticien.mts'
import { enregistrerControleReleve } from '../../src/lib/controlesReleves'
import { lireTout } from '../../src/lib/lectureComplete'
import { lireLesComptesDuClient, lireLesControlesDuClient, lireLeSoldeDuClient } from '../../src/lib/banqueClientLecture'
import { banqueDeLAccueil } from '../../src/lib/soldeDeLAccueil'
import { analyseDeMaBanque, anneeDeMaBanque } from '../../src/lib/analyseDeMaBanque'
import { lireLaTresorerie } from '../../src/lib/tresorerieClientLecture'
import { composerTresorerie, departDesSoldes, echeancesDeLEcheancier, soldesDeLaBanque, type Depart } from '../../src/lib/tresorerieClient'
import { SANS_IMPOT_SUR_LES_SOCIETES } from '../../src/lib/echeancesFiscales'
import { lireLesMoisRecusDuReleve } from '../../src/lib/exportParPeriodeLecture'
import { DEVIS_CITENT_UN_CONTACT, ecritureDuDevisSelon, type SaisieDevis } from '../../src/lib/devis'
import { deciderDevis, enregistrerDevis, facturerAcompteDevis, facturerDevis } from '../../src/lib/devisEcriture'
import { saisieDesMentions } from '../../src/lib/mentionsFacture'
import { creerAvoir, enregistrerFacture, mentionsLegalesParDefaut } from '../../src/lib/factures'
import { refusDeclarationAdresse, type SaisieAdresseReception } from '../../src/lib/adressesReception'
import { declarerAdresseReception } from '../../src/lib/adressesReceptionEcriture'
import { lireLEtatDuDossier } from '../../src/lib/etatFactureElectroniqueLecture'
import { lireLesLettresDuClient } from '../../src/lib/lettresDuClientLecture'
import { composerLaSituation, contenuLu, situationsEnCours, type SituationDuMoteur } from '../../src/lib/situationsPubliees'
import { lireLesSituationsDuClient } from '../../src/lib/situationsPublieesLecture'
import { verdictDuFormulaire } from '../../src/lib/caisseClient'
import { refusDuRemplacementAvantLEnvoi, remplacementDesJournees, type PaiementLuEnBase } from '../../src/lib/remplacementDesJourneesAssuranceMaladie'
import { lireLAnalyse } from '../../src/lib/analyseClientLecture'
import { debutDeLaFenetre } from '../../src/lib/journalDeLEspaceClient'
import { ajouterJours, aujourdHuiAParis } from '../../src/lib/format'
import { LECTURES_DU_CLIENT_RESSERREES } from '../../src/lib/caseDossier'
import { readFileSync } from 'node:fs'
import {
  argumentsDeLaPrecision, argumentsDeProposer, argumentsDeRetirer, COLONNES_DE_LA_PIECE, COLONNES_DU_MOUVEMENT_PAR_COMPTE, refusDeProposer,
  type MouvementDuClient, type PieceDuClient,
} from '../../src/lib/banqueClient'
import type { AdresseReception, ControleReleveBancaire, JustificatifPropose, Piece } from '../../src/lib/types'

const adresse = process.argv.find((a) => a.startsWith('postgresql://'))
if (!adresse || /\/postgres(\?|$)/.test(adresse)) throw new Error('praticienEnBase : une réplique, jamais une base `postgres`')
const attendus = new Set((process.argv.find((a) => a.startsWith('--attendus='))?.slice(11) ?? '').split(',').filter(Boolean))

// ── La base ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
function psql(script: string): { sortie: string; erreurs: string; code: number } {
  const r = spawnSync('psql', [adresse!, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'], { input: script, encoding: 'utf8', maxBuffer: 1 << 28 })
  return { sortie: r.stdout, erreurs: r.stderr, code: r.status ?? -1 }
}
function requete(sql: string): string {
  const r = psql(sql)
  if (r.code !== 0) throw new Error(`Requête refusée : ${r.erreurs}\n${sql.slice(0, 400)}`)
  return r.sortie.trim()
}
const lit = (s: string | null) => (s === null ? 'null' : `'${s.replaceAll("'", "''")}'`)
/** Sous la session d'un compte (le rôle `authenticated` et son jeton), comme supabase/essais/ : la dernière ligne, ou le refus. */
function sous(compte: string, sql: string): { ok: true; sortie: string } | { ok: false; refus: string } {
  const r = psql(`set role authenticated;\nselect set_config('request.jwt.claims', ${lit(JSON.stringify({ sub: compte, role: 'authenticated' }))}, false);\n${sql}`)
  return r.code === 0 ? { ok: true, sortie: r.sortie.trim().split('\n').at(-1) ?? '' } : { ok: false, refus: r.erreurs.trim().split('\n').find((l) => l.startsWith('ERROR')) ?? r.erreurs.trim() }
}

const RUN = randomBytes(4).toString('hex')
const uuid = (genre: string, n: number) => `${RUN}-0000-4000-8${genre}-${String(n).padStart(12, '0')}`
const CHEF = uuid('001', 1)
const CABINET = uuid('002', 1)
const D = uuid('003', 1)
const COMPTE = uuid('004', 1)
// LES DATES DU PARCOURS, TIRÉES DU JOUR DE PARIS DE L'HORLOGE SOUS LAQUELLE L'OUTIL TOURNE (25/12/2026). Le parcours date ses
// gestes dans une année AN : des jours de janvier (la caisse, les notes de frais, les paiements de l'assurance maladie, un débit),
// un relevé de septembre à novembre, une situation au 30 novembre — tous ÉCOULÉS. AN est l'année en cours dès le 1er décembre,
// sinon la précédente : sous une horloge de janvier à novembre, l'outil choisissait des mois à venir, que la base et l'écran
// refusent à bon droit (quinze « défauts » de l'outil sous le 15/01/2027). Ce que l'écran tire du jour (« aujourd'hui », l'année
// en cours de « Ma caisse » et de « Mes pièces », la date d'une facture, d'un devis, d'un encaissement) reste AUJOURDHUI et
// AN_EN_COURS ; du 1er au 31 décembre, AN et AN_EN_COURS se confondent, et l'outil fait ce qu'il faisait.
const AUJOURDHUI = aujourdHuiAParis()
const AN_EN_COURS = Number(AUJOURDHUI.slice(0, 4))
const AN = AUJOURDHUI >= `${AN_EN_COURS}-12-01` ? AN_EN_COURS : AN_EN_COURS - 1
type Profil = 'nu' | 'dossier' | 'banque-caisse' | 'ventes' | 'tout'
const PROFILS: Profil[] = ['nu', 'dossier', 'banque-caisse', 'ventes', 'tout']
const CLIENT: Record<Profil, string> = { nu: uuid('005', 1), dossier: uuid('005', 2), 'banque-caisse': uuid('005', 3), ventes: uuid('005', 5), tout: uuid('005', 4) }
const CASES: Record<Profil, string> = { nu: 'aucune', dossier: 'Dossier', 'banque-caisse': 'Dossier+Banque+Caisse', ventes: 'Ventes+Notes de frais+Documents', tout: 'toutes' }

// ── Le compte rendu ─────────────────────────────────────────────────────────────────────────────────────────────────────
type Verdict = 'PASSE' | 'REFUSÉ, DIT' | 'DÉFAUT'
const table: { cle: string; geste: string; profil: Profil; verdict: Verdict; preuve: string }[] = []
const echecs: string[] = []
function noter(cle: string, geste: string, profil: Profil, verdict: Verdict, preuve: string) {
  table.push({ cle, geste, profil, verdict, preuve })
  console.log(`${verdict.padEnd(12)} ${geste} [${CASES[profil]}] — ${preuve}`)
  if (verdict === 'DÉFAUT' && !attendus.has(`${cle}:${profil}`)) echecs.push(`${cle}:${profil}`)
}
/** Un contrôle de l'outil lui-même (une installation qui ne s'est pas faite) : il arrête la passe. */
function exiger(vrai: boolean, quoi: string) { if (!vrai) throw new Error(`praticienEnBase : ${quoi}`) }
const erreurDe = (e: { code?: string; message?: string } | null | undefined) => (e ? `${e.code ?? '?'} ${e.message ?? ''}`.trim() : null)

// ── 0. Le cabinet, ses comptes, le dossier, les accès ─────────────────────────────────────────────────────────────────
// La base et l'outil lisent le même jour (libfaketime sur les deux, comme ereportingEnBase.mts) : sinon la base jugerait « à venir »
// ou « écoulé » ce que l'outil date autrement, et le défaut serait celui de l'horloge.
exiger(requete(`select (now() at time zone 'Europe/Paris')::date::text`) === AUJOURDHUI, `le serveur de la réplique et l’outil ne lisent pas le même jour (libfaketime sur les deux) ; l’outil : ${AUJOURDHUI}`)
const NATURE = requete(`select id from categories where dossier_id is null and compte_comptable = '706000' order by id limit 1`)
exiger(/^[0-9a-f-]{36}$/.test(NATURE), 'aucune catégorie commune au 706000')
requete(`insert into auth.users (id, email) values ('${CHEF}', 'chef-${RUN}@repetition.invalid')
  ${PROFILS.map((p) => `, ('${CLIENT[p]}', 'client-${p}-${RUN}@repetition.invalid')`).join('')};
  insert into cabinets (id, nom) values ('${CABINET}', 'Cabinet du parcours ${RUN}');
  insert into cabinet_admins (user_id, cabinet_id, role, email) values ('${CHEF}', '${CABINET}', 'comptable_en_chef', 'chef-${RUN}@repetition.invalid');
  insert into options_des_cabinets (cabinet_id, module, ouverte) select '${CABINET}', m, true from unnest(array['tenue','facturation','assurance_maladie','assistant','facture_electronique','connexion_bancaire','honoraires','espace_client']) m
    on conflict (cabinet_id, module) do update set ouverte = true;`)
// Le cabinet règle le dossier, sous sa session, comme l'onglet Informations et la carte « Source des ventes ».
const reglage = sous(CHEF, `
  insert into dossiers (id, nom, code_naf, libelle_naf, siret, denomination_imprimee, adresse) values ('${D}', 'PRATICIEN ${RUN}', '86.90E',
    'Activités des professionnels de la rééducation', '73282932000074', 'Kinésithérapeute fictif EI', '1 rue Fictive 75001 Paris');
  update dossiers set statut_tva = 'exonere', article_exoneration = 'cgi_261_4_1', categorie_recettes_client = '${NATURE}' where id = '${D}';
  update dossiers set forme_juridique = '1000' where id = '${D}';
  update dossiers set ventes_par_les_factures = true where id = '${D}';
  insert into comptes_bancaires (id, dossier_id, libelle, principal) values ('${COMPTE}', '${D}', 'Compte courant', true);
  select 'ok';`)
exiger(reglage.ok, `le cabinet ne règle pas le dossier (${reglage.ok ? '' : reglage.refus})`)
const DROITS: Record<Profil, Record<string, boolean>> = {
  nu: {},
  dossier: { droit_dossier: true },
  'banque-caisse': { droit_dossier: true, droit_banque: true, droit_caisse: true },
  ventes: { droit_ventes: true, droit_frais: true, droit_documents: true },
  tout: { droit_dossier: true, droit_banque: true, droit_caisse: true, droit_ventes: true, droit_comptes: true, droit_achats: true, droit_frais: true, droit_documents: true },
}
const COLS = ['droit_dossier', 'droit_banque', 'droit_caisse', 'droit_ventes', 'droit_comptes', 'droit_achats', 'droit_frais', 'droit_documents']
requete(PROFILS.map((p) => `insert into memberships (user_id, dossier_id, role, email, ${COLS.join(', ')}) values ('${CLIENT[p]}', '${D}', 'client', 'client-${p}-${RUN}@repetition.invalid', ${COLS.map((c) => String(DROITS[p][c] === true)).join(', ')});`).join('\n'))
console.log(`0. le dossier ${D} (exonéré, trésorerie, basculé), quatre accès : ${PROFILS.map((p) => `${p}=${CLIENT[p]}`).join(', ')}`)
console.log(`   le jour de Paris ${AUJOURDHUI}, l’année du parcours ${AN}${AN === AN_EN_COURS ? '' : ` (l’année en cours ${AN_EN_COURS} n’a pas encore ses mois de janvier à novembre écoulés)`}`)

// Ce que le cabinet a déposé, que les gestes du client citent : une pièce d'achat et son fichier, un document du cabinet, une demande.
const PIECE_DU_CABINET = uuid('006', 1)
requete(`insert into storage.objects (bucket_id, name, owner) values ('pieces', '${D}/${Date.now()}-${'c'.repeat(32)}.pdf', '${CHEF}');
  insert into pieces (id, dossier_id, uploaded_by, source, storage_path, nom_fichier, storage_hash, date_piece, tiers, montant_ht, montant_tva, montant_ttc, type_piece, statut)
  select '${PIECE_DU_CABINET}', '${D}', '${CHEF}', 'upload', name, 'achat-du-cabinet.pdf', '${'c'.repeat(64)}', '${AN}-01-05', 'Fournisseur fictif', 40, 0, 40, 'achat', 'validee'
  from storage.objects where bucket_id = 'pieces' and name like '${D}/%' limit 1;`)

// ── La lecture d'extract-piece, sa vraie source sous le harnais ─────────────────────────────────────────────────────────
const sha = (o: Uint8Array) => createHash('sha256').update(o).digest('hex')
const lectures = new Map<string, { lignes: string[]; citation: Record<string, unknown> }>()
{
  const monde: Monde = mondeDeReference()
  const fonction = chargerFonction('extract-piece', monde, { source: sourceDe('extract-piece') })
  brancherLesFonctions(async (slug, corps, compte) => {
    if (slug !== 'extract-piece') throw new Error(`fonction non branchée : ${slug}`)
    const octets = corps instanceof ArrayBuffer ? new Uint8Array(corps) : corps instanceof Uint8Array ? corps : null
    if (octets === null) throw new Error('extract-piece reçoit un corps qui n’est pas des octets')
    const lu = lectures.get(sha(octets))
    if (!lu) throw new Error(`aucune lecture inscrite pour ce fichier (${octets.byteLength} octets)`)
    const personne: Personne = compte === CHEF ? 'chef' : 'client'
    monde.textract = (commande) => (commande === 'StartDocumentTextDetection' ? { JobId: 'travail-du-parcours' }
      : { JobStatus: 'SUCCEEDED', Blocks: lu.lignes.map((Text) => ({ BlockType: 'LINE', Text, Confidence: 99 })) })
    monde.s3 = () => ({})
    monde.modele = () => ({ content: [{ type: 'text', text: JSON.stringify(lu.citation) }], stop_reason: 'end_turn', usage: { input_tokens: 120, output_tokens: 40 } })
    monde.minuteriesImmediates = true
    const tenue = setInterval(() => {}, 1000)
    const { reponse } = await fonction.repondre(requeteDe('extract-piece', { personne, corpsBrut: octets.slice() })).finally(() => clearInterval(tenue))
    return reponse
  })
}
async function pdfDe(lignes: readonly string[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.setCreationDate(new Date(0)); doc.setModificationDate(new Date(0))
  const page = doc.addPage([595, 842])
  const police = await doc.embedFont(StandardFonts.Helvetica)
  lignes.forEach((l, i) => page.drawText(l, { x: 50, y: 780 - i * 18, size: 11, font: police }))
  return doc.save()
}
async function factureFictive(profil: Profil, n: number): Promise<{ fichier: File; ttc: number }> {
  const ttc = 24 + n * 3.5
  const montant = ttc.toFixed(2).replace('.', ',')
  const tiers = `Fournitures fictives ${profil}`
  const lignes = [`FACTURE N° PR-${RUN}-${n}`, tiers, `Date : 0${1 + (n % 8)}/01/${AN}`, 'Compresses fictives', `Total TTC ${montant} €`]
  const octets = await pdfDe(lignes)
  lectures.set(sha(octets), { lignes, citation: { tiers, date: `0${1 + (n % 8)}/01/${AN}`, devise: '€', totalTtc: `${montant} €`, totalHt: null, totalTva: null } })
  return { fichier: new File([octets as BlobPart], `facture-${profil}-${n}.pdf`, { type: 'application/pdf' }), ttc }
}

const piecesDuClient = new Map<Profil, string>()
// ── 1. « Mes pièces » : le dépôt d'une pièce, son fichier, son texte lu ; puis un relevé CSV, rangé en document ────────────
for (const p of PROFILS) {
  brancherLaPoche(adresse, CLIENT[p])
  const { fichier } = await factureFictive(p, PROFILS.indexOf(p))
  const r = await deposerFichier(D, fichier, new Set())
  if (r.statut !== 'ok' || r.cible.type !== 'piece') { noter('depot-piece', 'Mes pièces : déposer une facture (deposerFichier)', p, 'DÉFAUT', `rendu ${JSON.stringify(r).slice(0, 200)}`); continue }
  piecesDuClient.set(p, r.cible.id)
  const enBase = requete(`select json_build_object('uploaded_by', p.uploaded_by, 'type', p.type_piece, 'ttc', p.montant_ttc, 'chemin', p.storage_path,
    'objet', exists (select 1 from storage.objects o where o.bucket_id = 'pieces' and o.name = p.storage_path),
    'texte', (select count(*) from piece_textes_ocr t where t.piece_id = p.id)) from pieces p where p.id = '${r.cible.id}'`)
  const e = JSON.parse(enBase) as { uploaded_by: string; type: string; ttc: number | null; chemin: string; objet: boolean; texte: number }
  const juste = e.uploaded_by === CLIENT[p] && e.objet && octetsDuStockage.has(`pieces/${e.chemin}`)
  noter('depot-piece', 'Mes pièces : déposer une facture (deposerFichier)', p, juste ? 'PASSE' : 'DÉFAUT',
    `ligne ${e.type} ${e.ttc ?? 'sans montant'} €, auteur ${e.uploaded_by === CLIENT[p] ? 'le client' : e.uploaded_by}, objet ${e.objet ? 'au seau' : 'ABSENT'}${r.lectureNonAboutie ? ', lecture non aboutie' : ''}`)
  // Le texte lu : `enregistrerTexteOcr` « n'échoue jamais » — un refus de la base y serait silencieux ; la relecture le voit.
  noter('texte-lu', 'Mes pièces : le texte lu gardé avec la pièce (enregistrerTexteOcr)', p, e.texte === 1 ? 'PASSE' : 'DÉFAUT',
    `${e.texte} ligne(s) de piece_textes_ocr pour la pièce${e.texte === 1 ? '' : ' : le dépôt a dit « ok », le texte n’est pas écrit'}`)
  // Ce que « Mes pièces » relit : la pièce déposée, sous la session (sans « Dossier », ses seuls dépôts : `uploaded_by`).
  const { data: relue, error: erreurRelue } = await poche.from('pieces').select('id, uploaded_by, montant_ttc').eq('dossier_id', D)
  const ids = new Set(((relue ?? []) as { id: string }[]).map((x) => x.id))
  const voitLeCabinet = ids.has(PIECE_DU_CABINET)
  const attenduCabinet = DROITS[p].droit_dossier === true
  noter('relecture-pieces', 'Mes pièces : relire les pièces du dossier', p,
    erreurRelue === null && ids.has(r.cible.id) && voitLeCabinet === attenduCabinet ? 'PASSE' : 'DÉFAUT',
    `${erreurDe(erreurRelue) ?? `${ids.size} pièce(s)`} ; la sienne ${ids.has(r.cible.id) ? 'lue' : 'TUE'} ; celle du cabinet ${voitLeCabinet ? 'lue' : 'tue'} (attendu : ${attenduCabinet ? 'lue' : 'tue'})`)
  // 1b. Le relevé CSV du praticien : rangé en relevé bancaire, sans lecture (documents_divers, `deposant` posé par la base).
  const csv = new TextEncoder().encode(`Date;Libellé;Montant\r\n02/01/${AN};Virement fictif ${p};12,50\r\n`)
  const rd = await deposerFichier(D, new File([csv as BlobPart], `releve-${p}.csv`, { type: 'text/csv' }), new Set())
  const doc = rd.statut === 'ok' && rd.cible.type === 'document'
    ? JSON.parse(requete(`select json_build_object('deposant', deposant, 'categorie', categorie) from documents_divers where id = '${rd.cible.id}'`)) as { deposant: string; categorie: string }
    : null
  noter('depot-document', 'Mes pièces : déposer un relevé CSV (documents_divers)', p, doc?.deposant === CLIENT[p] && doc.categorie === 'releve_bancaire' ? 'PASSE' : 'DÉFAUT',
    doc ? `rangé en ${doc.categorie}, déposant ${doc.deposant === CLIENT[p] ? 'le client' : doc.deposant}` : `rendu ${JSON.stringify(rd).slice(0, 200)}`)
  // 1c. La précision au fil (`piece_commentaires`), sur sa pièce, par `ajouterCommentaire` comme la fiche de « Mes pièces ».
  const c = await ajouterCommentaire({ dossierId: D, cible: { type: 'piece', id: r.cible.id }, texte: `Précision fictive de ${p}`, estCabinet: false, dejaLus: [] })
  const nCom = Number(requete(`select count(*) from piece_commentaires where piece_id = '${r.cible.id}' and auteur_id = '${CLIENT[p]}' and origine = 'client'`))
  noter('precision', 'Mes pièces : une précision sur sa pièce (ajouterCommentaire)', p, c.ok && nCom === 1 ? 'PASSE' : 'DÉFAUT', c.ok ? `${nCom} commentaire en base` : `refus « ${c.message} »`)
  // 1d. Une précision sur la pièce du CABINET : l'écran ne l'offre que sur ce qu'il lit — sans « Dossier », elle n'est pas lue.
  const cc = await ajouterCommentaire({ dossierId: D, cible: { type: 'piece', id: PIECE_DU_CABINET }, texte: `Précision fictive de ${p} sur la pièce du cabinet`, estCabinet: false, dejaLus: [] })
  if (attenduCabinet) noter('precision-cabinet', 'Mes pièces : une précision sur une pièce du cabinet', p, cc.ok ? 'PASSE' : 'DÉFAUT', cc.ok ? 'écrite' : `refus « ${cc.message} »`)
  else noter('precision-cabinet', 'Mes pièces : une précision sur une pièce du cabinet', p, !cc.ok && !voitLeCabinet ? 'REFUSÉ, DIT' : 'DÉFAUT',
    cc.ok ? 'ÉCRITE sur une pièce que le client ne lit pas' : `refusée (« ${cc.message} »), la pièce n’est pas dans sa liste : l’écran ne l’offre pas`)
}

// ── 2. « Ma caisse » : la saisie d'un mois, le paiement d'une pièce en espèces, sa correction ────────────────────────────
for (const p of PROFILS) {
  brancherLaPoche(adresse, CLIENT[p])
  const lue = await lireLaCaisseDuClient(D, premiereAnneeLue(AN_EN_COURS), AN_EN_COURS)
  if (DROITS[p].droit_caisse !== true) {
    // Sans « Caisse », l'écran ne s'offre pas (la lecture le dit) ; la base refuse aussi l'appel direct.
    const { error } = await poche.rpc('enregistrer_operations_de_caisse', { p_dossier_id: D, p_operations: [{ genre: 'apport', date: `${AN}-01-02`, montant: 10 }] })
    noter('caisse-mois', 'Ma caisse : enregistrer un mois', p, lue.etat === 'sans_caisse' && error !== null ? 'REFUSÉ, DIT' : 'DÉFAUT',
      `lecture ${lue.etat}${lue.etat === 'echec' ? ` (${lue.motif})` : ''} ; la base : ${erreurDe(error) ?? 'ÉCRIT'}`)
    continue
  }
  if (lue.etat !== 'lue') { noter('caisse-lecture', 'Ma caisse : la lecture', p, 'DÉFAUT', `${lue.etat}${lue.etat === 'echec' ? ` (${lue.motif})` : ''}`); continue }
  const ouverture = saisieDuClient(lue.dossier, lue.nature)
  const rejouee = caisseRejouee(lue.jours.lignes, lue.operations.lignes, AN)
  if (!ouverture.ouverte || rejouee.etat === null || !lue.operations.complete || !lue.jours.complete) {
    noter('caisse-lecture', 'Ma caisse : la saisie s’ouvre', p, 'DÉFAUT', `ouverte ${ouverture.ouverte ? 'oui' : `non (${ouverture.raison})`} ; rejouée ${rejouee.etat === null ? `non (${rejouee.motif})` : 'oui'}`)
    continue
  }
  const dossier = dossierDuClient({ dossier: lue.dossier, moi: CLIENT[p], aujourdhui: AUJOURDHUI }, lue.nature, rejouee.etat)
  const decalage = p === 'tout' ? 1 : 0
  const lignes: FormulaireDuClient[] = [
    { genre: 'apport', date: `${AN}-01-0${2 + decalage}`, montant: '50' },
    { genre: 'recette', date: `${AN}-01-0${3 + decalage}`, montant: '120,50' },
    { genre: 'prelevement', date: `${AN}-01-0${4 + decalage}`, montant: '30' },
  ]
  const v = verdictDuMoisDuClient(lignes, AN, lue.jours.lignes, dossier)
  if (v.etat !== 'permis') { noter('caisse-mois', 'Ma caisse : enregistrer un mois', p, 'DÉFAUT', `l’écran refuse : ${JSON.stringify(v).slice(0, 200)}`); continue }
  const { error } = await poche.rpc('enregistrer_operations_de_caisse', { p_dossier_id: D, p_operations: v.operations })
  const n = Number(requete(`select count(*) from operations_caisse where dossier_id = '${D}' and cree_par = '${CLIENT[p]}' and retire_le is null`))
  noter('caisse-mois', 'Ma caisse : enregistrer un mois (enregistrer_operations_de_caisse)', p, error === null && n === 3 ? 'PASSE' : 'DÉFAUT',
    error ? `refus non prévu : ${erreurDe(error)} → « ${refusDuGesteDeCaisse(error)} »` : `${n} opération(s) en base`)
  // La caisse relue : ce que l'écran rejoue doit retrouver le solde de la base.
  const relue = await lireLaCaisseDuClient(D, premiereAnneeLue(AN_EN_COURS), AN_EN_COURS)
  const rejoueeApres = relue.etat === 'lue' ? caisseRejouee(relue.jours.lignes, relue.operations.lignes, AN) : null
  noter('caisse-relue', 'Ma caisse : la caisse relue se rejoue', p, rejoueeApres?.etat ? 'PASSE' : 'DÉFAUT',
    rejoueeApres === null ? `lecture ${relue.etat}` : rejoueeApres.etat ? `${relue.etat === 'lue' ? relue.operations.lignes.length : 0} opération(s) relue(s)` : `ne se recompose pas (${rejoueeApres.motif})`)

  // 2a bis. Retirer une opération de son mois (ClientCaisse.tsx) : jugée par `refusDuRetraitDuClient` sur la caisse relue, puis
  // `retirer_operation_caisse` ; la base doit la dire retirée.
  if (relue.etat === 'lue' && rejoueeApres?.etat) {
    const op = relue.operations.lignes.find((o) => o.retire_le == null && o.genre === 'prelevement')
    if (op) {
      const dossierRelu = dossierDuClient({ dossier: relue.dossier, moi: CLIENT[p], aujourdhui: AUJOURDHUI }, relue.nature, rejoueeApres.etat)
      const refus = refusDuRetraitDuClient(op.id, dossierRelu)
      const { error: eRet } = await poche.rpc('retirer_operation_caisse', { p_dossier_id: D, p_operation_id: op.id })
      const retiree = requete(`select (retire_le is not null)::text from operations_caisse where id = '${op.id}'`)
      noter('caisse-retrait', 'Ma caisse : retirer une opération (retirer_operation_caisse)', p,
        refus === null ? (eRet === null && retiree === 'true' ? 'PASSE' : 'DÉFAUT') : (eRet !== null ? 'REFUSÉ, DIT' : 'DÉFAUT'),
        `l’écran : ${refus ?? 'permis'} ; la base : ${erreurDe(eRet) ?? (retiree === 'true' ? 'retirée' : 'rien')}`)
    }
  }

  // 2b. Le paiement de sa pièce en espèces, depuis « Mes pièces » (C12b) : jugé comme l'écran, puis `regler_piece_par_la_caisse`.
  const pieceId = piecesDuClient.get(p)
  if (!pieceId) continue
  const { data: piecesLues, error: ePieces } = await poche.from('pieces').select('id, type_piece, montant_ttc').eq('dossier_id', D)
  const caisse = caisseDeMesPieces({ ouverte: true, lecture: relue, dossierId: D, anneeEnCours: AN_EN_COURS, moi: CLIENT[p], aujourdhui: AUJOURDHUI, pieces: ePieces ? 'en_partie' : 'en_entier' })
  const piece = ((piecesLues ?? []) as Pick<Piece, 'id' | 'type_piece' | 'montant_ttc'>[]).find((x) => x.id === pieceId)
  if (caisse.etat !== 'lue' || caisse.dossier === null || !piece || piece.montant_ttc === null) {
    noter('caisse-paiement', 'Mes pièces : payer sa pièce en espèces', p, 'DÉFAUT', `l’écran ne l’offre pas : ${caisse.etat}${'raison' in caisse && caisse.raison ? ` (${caisse.raison})` : ''}, pièce ${piece ? `${piece.type_piece} ${piece.montant_ttc}` : 'non lue'}`)
    continue
  }
  const datePaiement = `${AN}-01-1${decalage}`
  const vue = pieceVueParLeClient(piece)
  // Le formulaire de PaiementParMaCaisse.tsx : le jour et les espèces SANS signe ; le sens vient de la pièce (saisieDuPaiement).
  const verdict = verdictDuPaiement({ date: datePaiement, montant: String(piece.montant_ttc).replace('.', ',') }, vue, caisse.dossier, caisse.jours, premiereAnneeLue(AN_EN_COURS))
  if (verdict.etat !== 'permis') { noter('caisse-paiement', 'Mes pièces : payer sa pièce en espèces', p, 'DÉFAUT', `l’écran refuse : ${JSON.stringify(verdict).slice(0, 240)}`); continue }
  const sp = verdict.saisie
  const { error: eRegl } = await poche.rpc('regler_piece_par_la_caisse', { p_dossier_id: D, p_piece_id: sp.piece_id, p_date: sp.date, p_montant: sp.montant })
  const paiement = requete(`select coalesce((select id::text from operations_caisse where piece_id = '${pieceId}' and genre = 'paiement' and retire_le is null), '')`)
  noter('caisse-paiement', 'Mes pièces : payer sa pièce en espèces (regler_piece_par_la_caisse)', p, eRegl === null && paiement !== '' ? 'PASSE' : 'DÉFAUT',
    `${sp.montant} € le ${sp.date} ; la base : ${eRegl ? `refus non prévu ${erreurDe(eRegl)}` : paiement ? 'écrit' : 'rien écrit'}`)
  if (!paiement) continue
  // 2c. « Corriger » le paiement d'un seul geste (C12B-Q1) : la caisse relue, le verdict de la correction, puis la base.
  const apres = await lireLaCaisseDuClient(D, premiereAnneeLue(AN_EN_COURS), AN_EN_COURS)
  const caisse2 = caisseDeMesPieces({ ouverte: true, lecture: apres, dossierId: D, anneeEnCours: AN_EN_COURS, moi: CLIENT[p], aujourdhui: AUJOURDHUI, pieces: 'en_entier' })
  const ancien = caisse2.etat === 'lue' ? caisse2.operations.find((o) => o.id === paiement) : undefined
  if (caisse2.etat !== 'lue' || caisse2.dossier === null || !ancien) { noter('caisse-correction', 'Mes pièces : corriger le paiement', p, 'DÉFAUT', `l’écran ne relit pas le paiement (${caisse2.etat})`); continue }
  const vc = verdictDeLaCorrectionDuClient({ date: `${AN}-01-1${decalage + 2}`, montant: String(piece.montant_ttc).replace('.', ',') }, ancien, vue, caisse2.dossier, caisse2.jours, premiereAnneeLue(AN_EN_COURS))
  if (vc.etat !== 'permis') { noter('caisse-correction', 'Mes pièces : corriger le paiement', p, 'DÉFAUT', `l’écran refuse : ${JSON.stringify(vc).slice(0, 240)}`); continue }
  const { error: eCorr } = await poche.rpc('remplacer_paiement_par_la_caisse', { p_dossier_id: D, p_operation_id: paiement, p_date: vc.saisie.date, p_montant: vc.saisie.montant })
  const corrige = requete(`select count(*) filter (where retire_le is null and date = '${AN}-01-1${decalage + 2}') || '|' || count(*) filter (where id = '${paiement}' and retire_le is not null) from operations_caisse where piece_id = '${pieceId}'`)
  noter('caisse-correction', 'Mes pièces : corriger le paiement (remplacer_paiement_par_la_caisse)', p, eCorr === null && corrige === '1|1' ? 'PASSE' : 'DÉFAUT',
    eCorr ? `refus non prévu : ${erreurDe(eCorr)}` : `nouveau|ancien retiré : ${corrige}`)
}

// ── 3. « Ma banque » : l'import des paiements de l'assurance maladie par le client « Banque », et leur association ───────
{
  // Le relevé de janvier, importé par le cabinet (l'onglet Banque) : trois crédits de l'assurance maladie.
  const credits = [5, 12, 19].map((j, i) => ({ id: uuid('007', i + 1), date: `${AN}-01-${String(j + 2).padStart(2, '0')}`, montant: 60 + i * 10, journee: `${AN}-01-${String(j).padStart(2, '0')}` }))
  requete(credits.map((c) => `insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier) values ('${c.id}', '${D}', '${COMPTE}', '${c.date}', 'VIR CPAM FICTIVE', ${c.montant}, 'non_rapprochee', 'releve-${AN}-01.csv');`).join('\n'))
  for (const p of PROFILS) {
    brancherLaPoche(adresse, CLIENT[p])
    const factures: FactureDeLExport[] = credits.map((c) => ({ journee: c.journee, regime: 1, caisse: 751 + PROFILS.indexOf(p), amo: { montant: c.montant, statut: 'Payé' }, amc: null }))
    const { data: dejaLus, error: eLus } = await poche.from('paiements_assurance_maladie').select('*').eq('dossier_id', D)
    const lus = lireLesPaiementsCommeLaSection(csvPaiementsAssuranceMaladie(factures), reglageDeLExport(), AUJOURDHUI, (dejaLus ?? []) as never)
    if (lus.refus !== null) { noter('am-import', 'Ma banque : importer les paiements de l’assurance maladie', p, 'DÉFAUT', `l’écran refuse « ${lus.refus} »`); continue }
    const { error } = await poche.rpc('importer_paiements_assurance_maladie', { p_dossier_id: D, p_import: lus.envoi })
    const n = Number(requete(`select count(*) from paiements_assurance_maladie where dossier_id = '${D}' and caisse = ${751 + PROFILS.indexOf(p)}`))
    if (DROITS[p].droit_banque !== true) {
      // Sans « Banque », la section n'est pas dans « Ma banque », qui ne s'ouvre pas.
      noter('am-import', 'Ma banque : importer les paiements de l’assurance maladie', p, error !== null && n === 0 ? 'REFUSÉ, DIT' : 'DÉFAUT', `la base : ${erreurDe(error) ?? `ÉCRIT (${n})`} ; lecture des paiements : ${erreurDe(eLus) ?? 'sans erreur'}`)
      continue
    }
    noter('am-import', 'Ma banque : importer les paiements de l’assurance maladie (importer_paiements_assurance_maladie)', p, error === null && n === 3 ? 'PASSE' : 'DÉFAUT', error ? `refus non prévu : ${erreurDe(error)}` : `${n} paiement(s) en base`)
    if (p !== 'banque-caisse') continue
    // L'association : le client lit-il le relevé et les paiements qu'il associe ? Puis `associer_paiements_assurance_maladie`.
    const { data: mvts } = await poche.from('lignes_bancaires').select('id, date, montant').eq('dossier_id', D)
    const { data: pa } = await poche.from('paiements_assurance_maladie').select('id, date_journee_comptable, montant_centimes, caisse').eq('dossier_id', D).eq('caisse', 751 + PROFILS.indexOf(p))
    const lesMvts = (mvts ?? []) as { id: string; date: string; montant: number }[]
    const lesPa = ((pa ?? []) as { id: string; date_journee_comptable: string; montant_centimes: number }[]).sort((a, b) => a.date_journee_comptable.localeCompare(b.date_journee_comptable))
    noter('am-lectures', 'Ma banque : lire le relevé et les paiements à associer', p, lesMvts.length >= 3 && lesPa.length === 3 ? 'PASSE' : 'DÉFAUT', `${lesMvts.length} mouvement(s), ${lesPa.length} paiement(s)`)
    const paires = lesPa.map((x, i) => ({ p: x.id, l: credits[i].id }))
    // L'association n'est offerte que dans l'onglet Banque du cabinet (BanqueTab.tsx, seul appelant) : refusée au client, et « Ma
    // banque » ne l'offre pas. Puis le cabinet associe les paiements que le CLIENT a importés.
    const { error: eAs } = await poche.rpc('associer_paiements_assurance_maladie', { p_dossier_id: D, p_paiements: paires.map((x) => x.p), p_lignes: paires.map((x) => x.l) })
    noter('am-association', 'Ma banque : associer les paiements aux crédits (l’onglet Banque seul l’offre)', p, eAs !== null ? 'REFUSÉ, DIT' : 'DÉFAUT', eAs ? `la base : ${erreurDe(eAs)}` : 'ÉCRIT par le client')
    brancherLaPoche(adresse, CHEF)
    const { error: eChef } = await poche.rpc('associer_paiements_assurance_maladie', { p_dossier_id: D, p_paiements: paires.map((x) => x.p), p_lignes: paires.map((x) => x.l) })
    const nAs = Number(requete(`select count(*) from paiements_assurance_maladie_mouvements where dossier_id = '${D}'`))
    noter('am-association-cabinet', 'Onglet Banque : le cabinet associe les paiements importés par le client', p, eChef === null && nAs === 3 ? 'PASSE' : 'DÉFAUT', eChef ? `refus : ${erreurDe(eChef)}` : `${nAs} association(s)`)
  }
}

// ── 3b. « Ma banque » : proposer sa pièce pour un débit, une précision au fil, retirer sa proposition (ClientBanque.tsx) ──────
{
  const DEBIT = uuid('007', 9)
  requete(`insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier) values ('${DEBIT}', '${D}', '${COMPTE}', '${AN}-01-21', 'CB PHARMACIE FICTIVE', -31, 'non_rapprochee', 'releve-${AN}-01.csv')`)
  for (const p of PROFILS) {
    brancherLaPoche(adresse, CLIENT[p])
    // Les lectures de `lireLaBanque` (ClientBanque.tsx, recopiées : la fonction n'est pas exportée), sous la session.
    const droits = await poche.rpc('droits_sur_le_dossier', { p_dossier_id: D })
    const banque = ((droits.data ?? {}) as { banque?: boolean }).banque === true
    const mouvements = await poche.from('lignes_bancaires').select(COLONNES_DU_MOUVEMENT_PAR_COMPTE).eq('dossier_id', D)
    const propositions = await poche.from('justificatifs_proposes').select('*').eq('dossier_id', D)
    const pieces = await poche.from('pieces').select(COLONNES_DE_LA_PIECE).eq('dossier_id', D)
    const m = ((mouvements.data ?? []) as MouvementDuClient[]).find((x) => x.id === DEBIT)
    const pieceId = piecesDuClient.get(p)
    if (!banque) {
      const { error } = await poche.rpc('proposer_justificatif', argumentsDeProposer(D, DEBIT, pieceId ?? PIECE_DU_CABINET))
      noter('banque-proposer', 'Ma banque : proposer sa pièce pour un débit', p, error !== null ? 'REFUSÉ, DIT' : 'DÉFAUT', `« Ma banque » ne s’ouvre pas (droit banque ${String(banque)}) ; la base : ${erreurDe(error) ?? 'ÉCRIT'}`)
      continue
    }
    const lues = [mouvements, propositions, pieces].every((r) => r.error === null)
    noter('banque-lectures', 'Ma banque : les mouvements, les propositions, les pièces', p, lues && m !== undefined && ((pieces.data ?? []) as unknown[]).length > 0 ? 'PASSE' : 'DÉFAUT',
      `${((mouvements.data ?? []) as unknown[]).length} mouvement(s), ${((propositions.data ?? []) as unknown[]).length} proposition(s), ${((pieces.data ?? []) as unknown[]).length} pièce(s)${lues ? '' : ' — une lecture refusée'}`)
    if (!m || !pieceId) continue
    const piece = ((pieces.data ?? []) as PieceDuClient[]).find((x) => x.id === pieceId)!
    const refus = refusDeProposer({ dossierId: D, gereLaBanque: true, mouvement: m, piece, propositions: (propositions.data ?? []) as JustificatifPropose[], exercicesValides: { lus: true, annees: [] } })
    const { error } = await poche.rpc('proposer_justificatif', argumentsDeProposer(D, DEBIT, pieceId))
    const prop = requete(`select coalesce((select id::text from justificatifs_proposes where ligne_bancaire_id = '${DEBIT}' and piece_id = '${pieceId}' and retire_le is null), '')`)
    noter('banque-proposer', 'Ma banque : proposer sa pièce pour un débit (proposer_justificatif)', p, refus === null && error === null && prop !== '' ? 'PASSE' : 'DÉFAUT',
      `l’écran : ${refus ? refus.message : 'permis'} ; la base : ${erreurDe(error) ?? (prop ? 'écrit' : 'rien écrit')}`)
    const { error: ePrec } = await poche.rpc('ecrire_precision_mouvement', argumentsDeLaPrecision(D, DEBIT, `Pansements fictifs (${p})`))
    noter('banque-precision', 'Ma banque : une précision au fil du mouvement (ecrire_precision_mouvement)', p, ePrec === null ? 'PASSE' : 'DÉFAUT', erreurDe(ePrec) ?? 'écrite')
    if (prop) {
      const { error: eRet } = await poche.rpc('retirer_proposition', argumentsDeRetirer(D, prop))
      noter('banque-retirer', 'Ma banque : retirer sa proposition (retirer_proposition)', p, eRet === null ? 'PASSE' : 'DÉFAUT', erreurDe(eRet) ?? 'retirée')
    }
  }
}

// ── 4. Les notes de frais (« Notes de frais »), « Mes achats » (« Achats »), « Mes documents » et « Mes demandes » ────────
{
  // Le cabinet publie un document et ouvre une demande, comme l'onglet Documents du cabinet.
  const DOC = uuid('008', 1)
  const cheminDoc = `${D}/${DOC}/${'d'.repeat(64)}.pdf`
  requete(`insert into storage.objects (bucket_id, name, owner, metadata) values ('documents-cabinet', '${cheminDoc}', '${CHEF}', '{"mimetype": "application/pdf", "size": 1000}')`)
  const pub = sous(CHEF, `select (publier_document_du_cabinet('${D}', '${DOC}', 'Lettre fictive', 'courrier', null, 'lettre.pdf', '${cheminDoc}'))::text;`)
  const dem = sous(CHEF, `select (ouvrir_demande('${D}', 'Relevé de décembre', 'Merci', null, 'les_deux'))::text;`)
  exiger(pub.ok && dem.ok, `le cabinet ne publie pas son document ou n’ouvre pas sa demande (${pub.ok ? '' : pub.refus} ${dem.ok ? '' : dem.refus})`)
  console.log(`4. le cabinet publie un document (${pub.ok ? 'ok' : pub.refus}) et ouvre une demande (${dem.ok ? 'ok' : dem.refus})`)
  for (const p of PROFILS) {
    brancherLaPoche(adresse, CLIENT[p])
    // Notes de frais
    const lesNotes = await lireMesNotesDeFrais(D, CLIENT[p])
    const f = { ...formulaireNeuf(AUJOURDHUI), date: `${AN}-01-08`, nature: 'repas', motif: 'Repas fictif', ttc: '18,40', tva: '', pieceId: piecesDuClient.get(p) ?? '' }
    const s = saisieDeLaNote(f, true)
    const { error: eNote } = await poche.rpc('enregistrer_note_de_frais', parametresDeLEnregistrement(D, f, s, true))
    const note = requete(`select coalesce((select id::text || '|' || version from notes_de_frais where dossier_id = '${D}' and auteur = '${CLIENT[p]}' limit 1), '')`)
    if (DROITS[p].droit_frais !== true) {
      noter('note-de-frais', 'Notes de frais : enregistrer un brouillon', p, eNote !== null && note === '' && lesNotes.etat !== 'lues' ? 'REFUSÉ, DIT' : 'DÉFAUT',
        `lecture ${lesNotes.etat} ; la base : ${erreurDe(eNote) ?? 'ÉCRIT'}`)
    } else {
      noter('note-de-frais', 'Notes de frais : enregistrer un brouillon (enregistrer_note_de_frais)', p, eNote === null && note !== '' ? 'PASSE' : 'DÉFAUT', eNote ? `refus : ${erreurDe(eNote)}` : `note ${note}`)
      if (note) {
        const [id, version] = note.split('|')
        const { error: eSoum } = await poche.rpc('soumettre_note_de_frais', { p_note_id: id, p_version_lue: Number(version) })
        noter('note-soumise', 'Notes de frais : soumettre (soumettre_note_de_frais)', p, eSoum === null ? 'PASSE' : 'DÉFAUT', eSoum ? `refus : ${erreurDe(eSoum)}` : 'soumise')
      }
    }
    if (DROITS[p].droit_frais === true) {
      // Des kilomètres : le montant du barème de leur millésime, calculé par le formulaire (saisieDuFormulaire), que la base recalcule.
      const fk = { ...formulaireNeuf(AUJOURDHUI), date: `${AN}-01-09`, nature: 'kilometres', motif: 'Visites à domicile fictives', distance: '84', vehicule: 'voiture', puissance: '5', electrique: 'non' as const }
      const sk = saisieDeLaNote(fk, true)
      const { error: eKm } = await poche.rpc('enregistrer_note_de_frais', parametresDeLEnregistrement(D, fk, sk, true))
      const km = requete(`select coalesce((select montant_ttc::text || '|' || coalesce(millesime_du_bareme::text, '') from notes_de_frais where dossier_id = '${D}' and auteur = '${CLIENT[p]}' and nature = 'kilometres'), '')`)
      noter('note-kilometres', 'Notes de frais : des kilomètres au barème (enregistrer_note_de_frais)', p, eKm === null && km !== '' && Number(km.split('|')[0]) === sk.montantTtc ? 'PASSE' : 'DÉFAUT',
        eKm ? `refus non prévu : ${erreurDe(eKm)} (montant du formulaire ${sk.montantTtc})` : `formulaire ${sk.montantTtc} €, base ${km}`)
    }
    // Mes achats : déclarer un paiement de sa pièce, et fixer son échéance.
    const pieceId = piecesDuClient.get(p)
    const achats = await lireMesAchats(D, CLIENT[p])
    if (pieceId) {
      const { error: eDecl } = await poche.rpc('declarer_paiement_piece', { p_piece_id: pieceId, p_date: `${AN}-01-20`, p_moyen: 'carte', p_montant: 5 })
      if (DROITS[p].droit_achats !== true) noter('achat-paiement', 'Mes achats : déclarer un paiement', p, eDecl !== null && achats.etat !== 'lus' ? 'REFUSÉ, DIT' : 'DÉFAUT', `lecture ${achats.etat} ; la base : ${erreurDe(eDecl) ?? 'ÉCRIT'}`)
      else noter('achat-paiement', 'Mes achats : déclarer un paiement (declarer_paiement_piece)', p, eDecl === null ? 'PASSE' : 'DÉFAUT', eDecl ? `refus : ${erreurDe(eDecl)} (achats lus : ${achats.etat})` : 'déclaré')
      if (DROITS[p].droit_achats === true) {
        const { error: eEch } = await poche.rpc('fixer_echeance_piece', { p_piece_id: pieceId, p_echeance: `${AN}-02-15`, p_echeance_lue: null })
        noter('achat-echeance', 'Mes achats : fixer l’échéance (fixer_echeance_piece)', p, eEch === null ? 'PASSE' : 'DÉFAUT', eEch ? `refus : ${erreurDe(eEch)}` : 'fixée')
        // Retirer le paiement déclaré (ClientAchats.tsx, `retirer_paiement_declare`), relu sous la session comme l'écran.
        const { data: decl } = await poche.from('paiements_declares').select('id').eq('dossier_id', D).eq('piece_id', pieceId)
        const declId = ((decl ?? []) as { id: string }[])[0]?.id
        const { error: eRetP } = declId ? await poche.rpc('retirer_paiement_declare', { p_paiement_id: declId }) : { error: { message: 'paiement déclaré non relu' } }
        noter('achat-retrait', 'Mes achats : retirer le paiement déclaré (retirer_paiement_declare)', p, eRetP === null ? 'PASSE' : 'DÉFAUT', erreurDe(eRetP) ?? 'retiré')
      }
    }
    // « Mes documents » (« Documents ») : `lireMesDocuments`, puis `marquer_document_lu`.
    const docs = await lireMesDocuments(D)
    if (DROITS[p].droit_documents === true) {
      const lesDocs = docs.etat === 'lus' && docs.documents.complete ? docs.documents.lignes : []
      noter('documents-lus', 'Mes documents : la lecture (lireMesDocuments)', p, lesDocs.length === 1 ? 'PASSE' : 'DÉFAUT', `${docs.etat}, ${lesDocs.length} document(s)`)
      if (lesDocs[0]) {
        const { error: eLu } = await poche.rpc('marquer_document_lu', { p_document_id: lesDocs[0].id })
        noter('document-lu', 'Mes documents : marquer lu (marquer_document_lu)', p, eLu === null ? 'PASSE' : 'DÉFAUT', erreurDe(eLu) ?? 'marqué')
      }
    } else {
      noter('documents-lus', 'Mes documents : la lecture (la tuile ne s’offre pas sans « Documents »)', p, docs.etat === 'sans_documents' ? 'REFUSÉ, DIT' : 'DÉFAUT', `lecture ${docs.etat}`)
    }
    // « Mes demandes » : une route du dossier ENTIER (lib/lecturesDuClient.ts, ROUTES_DU_DOSSIER_ENTIER, Layout.tsx) — sous « Dossier » seul.
    const mes = await lireMesDemandes(D, CLIENT[p])
    if (DROITS[p].droit_dossier !== true) {
      noter('demandes-lues', 'Mes demandes : la lecture (la route ne s’offre pas sans « Dossier »)', p, mes.demandes.lignes.length === 0 ? 'REFUSÉ, DIT' : 'DÉFAUT', `${mes.demandes.lignes.length} demande(s) lue(s)`)
      continue
    }
    const demande = mes.demandes.complete ? mes.demandes.lignes[0] : undefined
    noter('demandes-lues', 'Mes demandes : la lecture (lireMesDemandes)', p, demande ? 'PASSE' : 'DÉFAUT', `${mes.demandes.lignes.length} demande(s)${mes.demandes.complete ? '' : ` (en partie : ${mes.demandes.motif})`}`)
    if (!demande) continue
    // Le praticien dépose le fichier demandé APRÈS l'ouverture de la demande, puis y répond en le citant : les dépôts citables
    // sont ceux que « Mes demandes » calcule sur sa lecture relue (`depotsCitables`), jamais une pièce choisie par l'outil.
    const { fichier } = await factureFictive(p, 9)
    const neuf = await deposerFichier(D, fichier, new Set())
    const relue = await lireMesDemandes(D, CLIENT[p])
    const citables = relue.pieces.complete && relue.documentsDivers.complete
      ? depotsCitables(demande, relue.pieces.lignes, relue.documentsDivers.lignes, relue.reponses.lignes, CLIENT[p]) : []
    const cite = citables.find((c) => neuf.statut === 'ok' && c.id === neuf.cible.id)
    if (!cite) { noter('demande-repondue', 'Mes demandes : répondre en citant le dépôt fait pour elle', p, 'DÉFAUT', `le dépôt neuf n’est pas citable à l’écran (${citables.length} citable(s), dépôt ${neuf.statut})`); continue }
    const { error: eRep } = await poche.rpc('repondre_a_la_demande', { p_demande_id: demande.id, p_texte: 'Voici ma pièce', p_piece_id: cite.genre === 'piece' ? cite.id : null, p_document_id: cite.genre === 'document' ? cite.id : null })
    noter('demande-repondue', 'Mes demandes : répondre en citant le dépôt fait pour elle (repondre_a_la_demande)', p, eRep === null ? 'PASSE' : 'DÉFAUT', erreurDe(eRep) ?? 'répondu')
  }
}

// ── 5. « Mon échéancier » : la lecture, les montants sous « Banque » ─────────────────────────────────────────────────────
for (const p of PROFILS) {
  brancherLaPoche(adresse, CLIENT[p])
  const e = await lireLEcheancierDuClient(D, DROITS[p].droit_banque === true) as { etat?: string; motif?: string }
  noter('echeancier', 'Mon échéancier : la lecture', p, e.etat === 'lu' || e.etat === 'lue' || e.etat === 'lus' ? 'PASSE' : 'DÉFAUT', `etat ${String(e.etat)}${e.motif ? ` (${e.motif})` : ''}`)
}

// ── 6. « Mes ventes » (« Ventes », dossier basculé) : les paramètres, l'adresse de réponse, une facture validée, son encaissement ─
for (const p of PROFILS) {
  brancherLaPoche(adresse, CLIENT[p])
  let version: string | null = null
  // La version courante, que l'écran relit et remplace (sous la session : sans « Ventes », rien n'est lu).
  const { data: versions } = await poche.from('parametres_facturation').select('id, remplace_id').eq('dossier_id', D)
  const vs = (versions ?? []) as { id: string; remplace_id: string | null }[]
  const courante = vs.find((x) => !vs.some((y) => y.remplace_id === x.id))?.id ?? null
  try {
    const v = await enregistrerParametresFacturation(D, courante, {
      delai_paiement_jours: 30, moyen_prefere: null, escompte: null, penalites: null, mentions_complementaires: null, pied_de_page: null,
      iban: null, bic: null, titulaire_compte: null, adresse_de_reponse: `praticien-${p}@exemple.invalid`,
    })
    version = v.id
    noter('parametres', 'Paramètres de facturation et adresse de réponse (enregistrer_parametres_facturation)', p, DROITS[p].droit_ventes ? 'PASSE' : 'DÉFAUT', `version ${v.id}${DROITS[p].droit_ventes ? '' : ' ÉCRITE sans « Ventes »'}`)
  } catch (e) {
    noter('parametres', 'Paramètres de facturation et adresse de réponse', p, DROITS[p].droit_ventes ? 'DÉFAUT' : 'REFUSÉ, DIT', `refus « ${(e as Error).message} »`)
  }
  void version
  if (DROITS[p].droit_ventes !== true) continue
  // Un client de la facture, par « Clients » (enregistrer_contact), que la facture cite comme le choix du formulaire.
  let contactId: string | null = null
  try {
    const c = await enregistrerContact(D, null, { nom: `Association fictive ${p}`, type_client: 'non_assujetti', adresse: '2 rue Fictive 75002 Paris', siren: '732829320', siret: null,
      adresse_electronique: null, code_service: null, email: null, delai_paiement_jours: null, observations: null })
    contactId = c.id
    noter('contact', 'Clients : créer la fiche d’un client (enregistrer_contact)', p, 'PASSE', `fiche ${c.id}`)
  } catch (e) { noter('contact', 'Clients : créer la fiche d’un client', p, 'DÉFAUT', `refus « ${(e as Error).message} »`) }
  const entete = {
    type: 'facture', type_client: 'non_assujetti', tiers_nom: `Patient fictif ${p}`, date_emission: AUJOURDHUI, date_echeance: null,
    mentions_legales: mentionTva('exonere', 'cgi_261_4_1'), emetteur_nom: 'Kinésithérapeute fictif EI', emetteur_siret: '73282932000074',
    emetteur_adresse: '1 rue Fictive 75001 Paris', montant_ht: 64, montant_tva: 0, montant_ttc: 64, contact_id: contactId, nature_operation: 'services',
  }
  const { data, error } = await poche.rpc('enregistrer_facture', { p_dossier_id: D, p_facture_id: null, p_facture: entete,
    p_lignes: [{ designation: 'Séance fictive', quantite: 2, prix_unitaire_ht: 32, taux_tva: 0 }], p_valider: true })
  const f = (data as { facture_id: string; numero: string | null }[] | null)?.[0]
  noter('facture', 'Mes ventes : valider une facture (enregistrer_facture, recopiée du formulaire)', p, error === null && f?.numero ? 'PASSE' : 'DÉFAUT', error ? `refus : ${erreurDe(error)}` : `n° ${f?.numero}`)
  if (!f) continue
  const { error: eEnc } = await poche.rpc('enregistrer_encaissement', { p_dossier_id: D, p_facture_id: f.facture_id, p_date: AUJOURDHUI, p_montant: 64, p_moyen: 'cheque', p_ligne_bancaire_id: null, p_repartition: [{ taux: 0, montant: 64 }] })
  noter('encaissement', 'Mes ventes : un encaissement par chèque (enregistrer_encaissement)', p, eEnc === null ? 'PASSE' : 'DÉFAUT', erreurDe(eEnc) ?? 'enregistré')
  // 6b. Une seconde facture payée EN ESPÈCES (C6-Q1 : ses espèces entrent dans la caisse), puis la recette du jour dans « Ma caisse » :
  // la base exige d'une recette l'ensemble des encaissements en espèces du jour, que `caisse_du_client` rend à l'écran.
  const { data: d2, error: e2 } = await poche.rpc('enregistrer_facture', { p_dossier_id: D, p_facture_id: null, p_facture: { ...entete, tiers_nom: 'Patient fictif deux', montant_ht: 50, montant_ttc: 50 },
    p_lignes: [{ designation: 'Séance fictive', quantite: 1, prix_unitaire_ht: 50, taux_tva: 0 }], p_valider: true })
  const f2 = (d2 as { facture_id: string }[] | null)?.[0]
  if (!f2) { noter('facture', 'Mes ventes : une seconde facture', p, 'DÉFAUT', erreurDe(e2) ?? 'rien rendu'); continue }
  const { error: eEsp } = await poche.rpc('enregistrer_encaissement', { p_dossier_id: D, p_facture_id: f2.facture_id, p_date: AUJOURDHUI, p_montant: 50, p_moyen: 'especes', p_ligne_bancaire_id: null, p_repartition: [{ taux: 0, montant: 50 }] })
  noter('encaissement-especes', 'Mes ventes : un encaissement en espèces (enregistrer_encaissement)', p, eEsp === null ? 'PASSE' : 'DÉFAUT', erreurDe(eEsp) ?? 'enregistré')
  if (eEsp !== null || DROITS[p].droit_caisse !== true) continue
  const lue = await lireLaCaisseDuClient(D, premiereAnneeLue(AN_EN_COURS), AN_EN_COURS)
  if (lue.etat !== 'lue') { noter('caisse-recette-du-jour', 'Ma caisse : la recette du jour d’un encaissement en espèces', p, 'DÉFAUT', `lecture ${lue.etat}`); continue }
  const rejouee = caisseRejouee(lue.jours.lignes, lue.operations.lignes, AN)
  if (rejouee.etat === null) { noter('caisse-recette-du-jour', 'Ma caisse : la recette du jour d’un encaissement en espèces', p, 'DÉFAUT', `la caisse ne se rejoue pas (${rejouee.motif})`); continue }
  const dossier = dossierDuClient({ dossier: lue.dossier, moi: CLIENT[p], aujourdhui: AUJOURDHUI }, lue.nature, rejouee.etat)
  const v = verdictDuMoisDuClient([{ genre: 'recette', date: AUJOURDHUI, montant: '35' }], AN_EN_COURS, lue.jours.lignes, dossier)
  if (v.etat !== 'permis') { noter('caisse-recette-du-jour', 'Ma caisse : la recette du jour d’un encaissement en espèces', p, 'DÉFAUT', `l’écran refuse : ${JSON.stringify(v).slice(0, 300)}`); continue }
  const { error: eRec } = await poche.rpc('enregistrer_operations_de_caisse', { p_dossier_id: D, p_operations: v.operations })
  noter('caisse-recette-du-jour', 'Ma caisse : la recette du jour d’un encaissement en espèces (enregistrer_operations_de_caisse)', p, eRec === null ? 'PASSE' : 'DÉFAUT',
    eRec ? `refus non prévu : ${erreurDe(eRec)} ; l’écran envoyait ${JSON.stringify(v.operations)}` : `écrite avec ${JSON.stringify((v.operations[0] as { encaissements_du_jour?: unknown }).encaissements_du_jour)}`)
}

// ── 7. Un autre accès « Caisse », SANS « Ventes », saisit une recette le jour d'espèces encaissées par les accès « Ventes » ──
// `caisse_du_client` lui rend-il l'ensemble du jour (sans montant), que la base exige d'une recette ?
for (const p of PROFILS.filter((x) => DROITS[x].droit_caisse === true && DROITS[x].droit_ventes !== true)) {
  brancherLaPoche(adresse, CLIENT[p])
  const lue = await lireLaCaisseDuClient(D, premiereAnneeLue(AN_EN_COURS), AN_EN_COURS)
  if (lue.etat !== 'lue') { noter('caisse-recette-autre-acces', 'Ma caisse : une recette le jour d’espèces d’une facture', p, 'DÉFAUT', `lecture ${lue.etat}`); continue }
  const rejouee = caisseRejouee(lue.jours.lignes, lue.operations.lignes, AN)
  if (rejouee.etat === null) { noter('caisse-recette-autre-acces', 'Ma caisse : une recette le jour d’espèces d’une facture', p, 'DÉFAUT', `ne se rejoue pas (${rejouee.motif})`); continue }
  const dossier = dossierDuClient({ dossier: lue.dossier, moi: CLIENT[p], aujourdhui: AUJOURDHUI }, lue.nature, rejouee.etat)
  const v = verdictDuMoisDuClient([{ genre: 'recette', date: AUJOURDHUI, montant: '20' }], AN_EN_COURS, lue.jours.lignes, dossier)
  const attendusEnBase = requete(`select count(*) from encaissements_factures where dossier_id = '${D}' and moyen = 'especes' and date_encaissement = '${AUJOURDHUI}'`)
  if (v.etat !== 'permis') { noter('caisse-recette-autre-acces', 'Ma caisse : une recette le jour d’espèces d’une facture', p, v.etat === 'refuse' ? 'REFUSÉ, DIT' : 'DÉFAUT', `l’écran : ${JSON.stringify(v).slice(0, 300)}`); continue }
  const envoyes = ((v.operations[0] as { encaissements_du_jour?: unknown[] }).encaissements_du_jour ?? []).length
  const { error } = await poche.rpc('enregistrer_operations_de_caisse', { p_dossier_id: D, p_operations: v.operations })
  noter('caisse-recette-autre-acces', 'Ma caisse : une recette le jour d’espèces encaissées par un autre accès (enregistrer_operations_de_caisse)', p, error === null ? 'PASSE' : 'DÉFAUT',
    `${envoyes} encaissement(s) du jour envoyé(s), ${attendusEnBase} en base ; la base : ${erreurDe(error) ?? 'écrit'}`)
}

// ── 9. La suite (25/12/2026) : un relevé contrôlé de trois mois, puis ce que le client « Banque » lit et calcule, contre le cabinet ─
// Le cabinet importe septembre, octobre et novembre comme l'onglet Banque (lireLeReleveCommeLOnglet, l'insertion, puis
// `enregistrerControleReleve`), sous sa session. Puis l'accueil (le solde), « Mon année », « Ma trésorerie à 90 jours » et les
// lectures de « Ma simulation » se calculent par les modules des écrans sous la session du client, puis sous celle du chef, sur
// les mêmes fonctions : un chiffre du client qui diffère du cabinet sans que l'écran le dise est un DÉFAUT.
{
  const lire = () => ({
    lignes: JSON.parse(requete(`select coalesce(json_agg(l), '[]') from lignes_bancaires l where dossier_id = '${D}'`)) as { date: string; libelle: string; montant: number; compte_bancaire_id: string | null; source_fichier: string | null }[],
    controles: (JSON.parse(requete(`select coalesce(json_agg(k), '[]') from controles_releves_bancaires k where dossier_id = '${D}'`)) as ControleReleveBancaire[])
      .map((k) => ({ ...k, solde_initial: Number(k.solde_initial), solde_final: Number(k.solde_final), somme_mouvements: Number(k.somme_mouvements) })),
    comptes: JSON.parse(requete(`select coalesce(json_agg(c), '[]') from comptes_bancaires c where dossier_id = '${D}'`)),
  })
  let solde = 1000
  const mois = [9, 10, 11].map((m) => {
    const mm = String(m).padStart(2, '0')
    const fin = new Date(Date.UTC(AN, m, 0)).getUTCDate()
    const operations = [
      { date: `${AN}-${mm}-03`, libelle: `VIR CPAM FICTIVE ${mm}`, montant: 400 + m },
      { date: `${AN}-${mm}-12`, libelle: `PRLV URSSAF FICTIVE ${mm}`, montant: -150 },
      { date: `${AN}-${mm}-20`, libelle: `CB FOURNITURES FICTIVES ${mm}`, montant: -37.5 },
    ]
    const debut = solde
    solde = Math.round((solde + operations.reduce((s, o) => s + o.montant, 0)) * 100) / 100
    // Septembre : l'export de la Caisse d'Épargne (le préambule date ses deux soldes) ; octobre et novembre : LCL, ouvert sur le
    // solde de la veille au soir, que l'enchaînement avec le mois d'avant prouve (comme enBase.mts, 12r).
    const veille = `${AN}-${String(m - 1).padStart(2, '0')}-${new Date(Date.UTC(AN, m - 1, 0)).getUTCDate()}`
    return { nom: `releve-${AN}-${mm}.${m === 9 ? 'csv' : 'txt'}`, du: m === 9 ? `${AN}-${mm}-01` : veille, au: `${AN}-${mm}-${fin}`, soldeDebut: debut, soldeFin: solde, operations, m }
  })
  brancherLaPoche(adresse, CHEF)
  const echecs: string[] = []
  for (const r of mois) {
    const lu = lire()
    const lecture = lireLeReleveCommeLOnglet(r.m === 9 ? csvCaisseEpargne(r) : csvLcl(r), {
      dossierId: D, nom: r.nom, lignes: lu.lignes as never, controles: lu.controles, comptes: { etat: 'lus', comptes: lu.comptes },
      choisi: null, regles: [], frontiere: null, aujourdhui: AUJOURDHUI,
      // Septembre, le premier relevé contrôlé : le cabinet répond « matin » (le solde du 1er au matin) ; la suite s'enchaîne.
      reponseConvention: r.m === 9 ? 'matin' : null,
    })
    if (lecture.refus !== null) { echecs.push(`${r.nom} refusé par l’écran (${lecture.refus})`); continue }
    const { error } = await poche.from('lignes_bancaires').insert(lecture.aInserer)
    const refus = error ? `${error.code} ${error.message}` : lecture.controle ? await enregistrerControleReleve(D, r.nom, lecture.controle, lecture.compteEcrit, lecture.conventionGardee) : 'aucun contrôle'
    if (refus) echecs.push(`${r.nom} : ${refus}`)
  }
  const k = lire().controles.filter((c) => c.coherent)
  noter('releve-controle', 'Onglet Banque : trois mois importés et contrôlés par le cabinet (préalable)', 'tout', echecs.length === 0 && k.length === 3 ? 'PASSE' : 'DÉFAUT',
    echecs.length ? echecs.join(' ; ') : `${k.length} relevés contrôlés cohérents, solde final ${solde} €`)

  // Les calculs de l'écran sous une session donnée (le client, puis le chef).
  const calculs = async (compte: string, ventesDemandees: boolean) => {
    brancherLaPoche(adresse, compte)
    const accueil = await lireLeSoldeDuClient(D)
    const soldeAccueil = accueil.etat === 'lu' && accueil.comptes.etat !== 'illisible' ? banqueDeLAccueil(accueil.comptes, accueil.controles) : accueil.etat
    const [mouvements, controles, comptes] = await Promise.all([
      lireTout<MouvementDuClient>((a, b) => poche.from('lignes_bancaires').select(COLONNES_DU_MOUVEMENT_PAR_COMPTE, { count: 'exact' }).eq('dossier_id', D).order('date', { ascending: false }).order('id').range(a, b) as never),
      lireLesControlesDuClient(D, true), lireLesComptesDuClient(D),
    ])
    const analyse = analyseDeMaBanque({ mouvements, controles, comptes, aujourdHui: AUJOURDHUI })
    const annee = analyse.etat === 'un' && analyse.source.etat === 'lue' ? anneeDeMaBanque(analyse.source, AN, AUJOURDHUI) : analyse.etat
    const t = await lireLaTresorerie(D, ventesDemandees)
    let tresorerie: unknown = t.etat
    if (t.etat === 'lue') {
      const soldes = soldesDeLaBanque(t.comptes, t.controles, AUJOURDHUI)
      const depart: Depart = soldes.etat === 'retenus' ? { etat: 'muet', motif: soldes.raison } : departDesSoldes(soldes.soldes)
      tresorerie = composerTresorerie({ aujourdHui: AUJOURDHUI, depart, creances: t.creances, achats: t.achats, releve: t.releve,
        echeances: echeancesDeLEcheancier(t.echeancier, AUJOURDHUI, SANS_IMPOT_SUR_LES_SOCIETES) })
    }
    // « Ma simulation » : ses lectures (ClientSimulation.tsx, recopiées : elles vivent dans la page), comptées et sommées.
    const sim = await Promise.all([
      lireTout<{ montant: number }>((a, b) => poche.from('lignes_bancaires').select('*', { count: 'exact' }).eq('dossier_id', D).eq('statut', 'rapprochee').order('id').range(a, b) as never),
      lireTout<{ montant_ttc: number }>((a, b) => poche.from('pieces').select('*', { count: 'exact' }).eq('dossier_id', D).eq('statut', 'validee').eq('type_piece', 'vente').order('id').range(a, b) as never),
      lireTout<{ montant_appele: number }>((a, b) => poche.from('cotisations_declarees').select('*', { count: 'exact' }).eq('dossier_id', D).order('id').range(a, b) as never),
      lireTout<unknown>((a, b) => poche.from('categories').select('*', { count: 'exact' }).or(`dossier_id.eq.${D},dossier_id.is.null`).order('ordre').order('id').range(a, b) as never),
      poche.rpc('ventes_facturees_de_la_simulation', { p_dossier_id: D, p_annee: AN }),
      lireLesMoisRecusDuReleve(D, compte === CHEF ? 'cabinet' : 'client'),
    ])
    const simulation = { rapproches: sim[0].complete ? sim[0].lignes.length : 'partielle', ventes: sim[1].complete ? sim[1].lignes.length : 'partielle',
      cotisations: sim[2].complete ? sim[2].lignes.length : 'partielle', categories: sim[3].complete ? sim[3].lignes.length : 'partielle',
      ventesFacturees: sim[4].error ? `refus ${sim[4].error.code}` : JSON.stringify(sim[4].data), moisRecus: JSON.stringify(sim[5]) }
    return { soldeAccueil, annee, tresorerie, simulation }
  }
  const attenduAccueil = (x: unknown) => JSON.stringify(x).includes(String(Math.round(solde * 100) / 100))
  for (const p of PROFILS.filter((x) => DROITS[x].droit_banque === true)) {
    // Le cabinet, sur la même demande : la trésorerie d'un accès sans « Ventes » ne demande pas les ventes (et le dit).
    const c = await calculs(CLIENT[p], DROITS[p].droit_ventes === true)
    const duChef = await calculs(CHEF, DROITS[p].droit_ventes === true)
    const pieces: [string, string, unknown, unknown][] = [
      ['banque-accueil', 'Accueil : le solde au dernier relevé contrôlé (banqueDeLAccueil)', c.soldeAccueil, duChef.soldeAccueil],
      ['banque-annee', 'Mon année : entrées, sorties et couverture (anneeDeMaBanque)', c.annee, duChef.annee],
      ['banque-tresorerie', 'Ma trésorerie à 90 jours (composerTresorerie)', c.tresorerie, duChef.tresorerie],
      ['banque-simulation', 'Ma simulation : ses lectures, et les mois reçus du relevé', c.simulation, duChef.simulation],
    ]
    // La trésorerie d'un accès sans « Achats » ne lit pas ses achats (lireLesAchats : « fermes ») et le dit (NON_COMPTE_ACHATS) ; le
    // cabinet les lit. Les deux se comparent hors de ce que les achats ajoutent, la phrase du client exigée.
    const sansAchats = (x: unknown) => {
      const t = x as { nonComptes?: { cle: string }[]; mouvements?: { nature?: string }[] }
      if (DROITS[p].droit_achats === true || !t?.nonComptes) return x
      return { ...t, nonComptes: t.nonComptes.filter((n) => !n.cle.startsWith('achats')), mouvements: (t.mouvements ?? []).filter((m) => m.nature !== 'achat') }
    }
    const cles = (x: unknown) => ((x as { nonComptes?: { cle: string }[] })?.nonComptes ?? []).map((n) => n.cle).join(', ')
    for (const [id, geste, duClient, cabinet] of pieces) {
      const egal = id === 'banque-tresorerie'
        ? JSON.stringify(sansAchats(duClient)) === JSON.stringify(sansAchats(cabinet)) && (DROITS[p].droit_achats === true || cles(duClient).includes('achats'))
        : JSON.stringify(duClient) === JSON.stringify(cabinet)
      const ok = egal && (id !== 'banque-accueil' || attenduAccueil(duClient))
      noter(id, geste, p, ok ? 'PASSE' : 'DÉFAUT', ok ? `égal au calcul sous la session du cabinet${id === 'banque-accueil' ? ` (${solde} €)` : id === 'banque-tresorerie' ? ` (non comptés, dits : ${cles(duClient)} ; le cabinet : ${cles(cabinet)})` : ''}`
        : `client ${JSON.stringify(duClient).slice(0, 400)} ≠ cabinet ${JSON.stringify(cabinet).slice(0, 400)}`)
    }
  }
}

// ── 10. Les devis du client « Ventes » : émettre, accepter, l'acompte, la finale qui le reprend (devisEcriture.ts) ──────────
for (const p of PROFILS) {
  brancherLaPoche(adresse, CLIENT[p])
  const saisie: SaisieDevis = {
    dateEmission: AUJOURDHUI, dateValidite: ajouterJours(AUJOURDHUI, 30), objet: 'Bilan fictif', tiersNom: `Association fictive ${p}`,
    tiersAdresse: '2 rue Fictive 75002 Paris', tiersSiret: '', tiersEmail: '',
    mentions: { ...saisieDesMentions(null), typeClient: 'non_assujetti', siren: '732829320', nature: 'services' },
    lignes: [{ designation: 'Séance fictive', quantite: 4, prix_unitaire_ht: 25, taux_tva: 0 }],
    conditions: '', mentionsLegales: mentionTva('exonere', 'cgi_261_4_1') ?? '', notes: '', contactId: null,
  }
  let devisId: string | null = null
  try {
    devisId = (await enregistrerDevis(D, null, ecritureDuDevisSelon(saisie, true, DEVIS_CITENT_UN_CONTACT))).devisId
  } catch (e) {
    noter('devis', 'Mes ventes : émettre un devis (enregistrer_devis)', p, DROITS[p].droit_ventes === true ? 'DÉFAUT' : 'REFUSÉ, DIT',
      `${DROITS[p].droit_ventes === true ? 'refus non prévu' : '« Mes ventes » ne s’ouvre pas ; la base'} : « ${(e as Error).message} »`)
    continue
  }
  if (DROITS[p].droit_ventes !== true) { noter('devis', 'Mes ventes : émettre un devis', p, 'DÉFAUT', 'ÉCRIT sans « Ventes »'); continue }
  noter('devis', 'Mes ventes : émettre un devis (enregistrer_devis)', p, 'PASSE', 'émis')
  const etape = async (id: string, geste: string, f: () => Promise<unknown>) => {
    try { const r = await f(); noter(id, geste, p, 'PASSE', typeof r === 'string' ? r : 'fait'); return r } catch (e) { noter(id, geste, p, 'DÉFAUT', `refus « ${(e as Error).message} »`); return null }
  }
  // La facture tirée du devis est un brouillon : le formulaire la valide telle qu'elle est (ses lignes relues), par enregistrer_facture.
  const validerLeBrouillon = async (factureId: string) => {
    const { data: f } = await poche.from('factures_emises').select('*').eq('id', factureId).maybeSingle()
    const { data: l } = await poche.from('facture_lignes').select('*').eq('facture_id', factureId).order('ordre')
    const lignes = ((l ?? []) as Record<string, unknown>[]).map((x) => ({ designation: x.designation, quantite: x.quantite, prix_unitaire_ht: x.prix_unitaire_ht, taux_tva: x.taux_tva,
      unite: x.unite, reference: x.reference, article_id: x.article_id, nature: x.nature, reprise_facture_id: x.reprise_facture_id }))
    // Le formulaire propose la mention par défaut quand le brouillon n'en porte pas (FactureFormModal, `mentionsLegalesParDefaut`).
    const entete = { ...(f as Record<string, unknown>) }
    if (entete.mentions_legales == null) entete.mentions_legales = mentionsLegalesParDefaut('exonere', 'cgi_261_4_1', true)
    return (await enregistrerFacture(D, factureId, entete, lignes as never, true)).numero ?? ''
  }
  await etape('devis-accepte', 'Mes ventes : accepter le devis (decider_devis)', () => deciderDevis(D, devisId!, 'acceptee', AUJOURDHUI, false))
  const acompte = await etape('devis-acompte', 'Mes ventes : la facture d’acompte, 30 % (facturer_acompte_devis)', () => facturerAcompteDevis(D, devisId!, { mode: 'pourcentage', pourcentage: 30 }, null)) as string | null
  if (acompte) await etape('devis-acompte-validee', 'Mes ventes : valider la facture d’acompte (enregistrer_facture)', () => validerLeBrouillon(acompte))
  const finale = await etape('devis-finale', 'Mes ventes : la facture finale qui reprend l’acompte (facturer_devis)', () => facturerDevis(D, devisId!)) as string | null
  if (finale) {
    await etape('devis-finale-validee', 'Mes ventes : valider la finale (enregistrer_facture)', () => validerLeBrouillon(finale))
    const t = requete(`select coalesce(string_agg(type || ':' || acompte::text || ':' || montant_ttc::text, ' ' order by validated_at), '') from factures_emises where id in ('${acompte}', '${finale}')`)
    noter('devis-totaux', 'Mes ventes : l’acompte et la finale font le devis', p, /:30(\.00)?\b/.test(t) && /:70(\.00)?\b/.test(t) ? 'PASSE' : 'DÉFAUT', t)
  }
}

// ── 11. L'avoir d'une facture validée, et la contre-passation d'un encaissement, par le client « Ventes » ──────────────────
for (const p of PROFILS.filter((x) => DROITS[x].droit_ventes === true)) {
  brancherLaPoche(adresse, CLIENT[p])
  const { data: fs } = await poche.from('factures_emises').select('id, numero, tiers_nom, montant_ttc').eq('dossier_id', D).eq('statut', 'validee').eq('type', 'facture').eq('tiers_nom', `Patient fictif ${p}`)
  const f = ((fs ?? []) as { id: string; montant_ttc: number }[])[0]
  if (!f) { noter('avoir', 'Mes ventes : l’avoir d’une facture validée', p, 'DÉFAUT', 'la facture du chèque non relue'); continue }
  // La contre-passation de l'encaissement par chèque (jamais déclaré), sans mouvement : `annuler_encaissement`, comme la fenêtre.
  const { data: es } = await poche.from('encaissements_factures').select('id, montant, moyen').eq('facture_id', f.id).is('annule_id', null)
  const e = ((es ?? []) as { id: string; moyen: string }[]).find((x) => x.moyen === 'cheque')
  if (e) {
    // Jamais déclaré et sans mouvement : la fenêtre n'offre pas la contre-passation (`encaissementsDeclares`, VF5d2 : un encaissement
    // jamais déclaré d'une facture source ne se contre-passe qu'en citant le débit qui l'a défait), elle offre « Retirer ».
    const { error } = await poche.rpc('annuler_encaissement', { p_dossier_id: D, p_encaissement_id: e.id, p_date: AUJOURDHUI, p_motif: 'Chèque revenu impayé (fictif)' })
    noter('contre-passation', 'Mes ventes : contre-passer un encaissement jamais déclaré, sans débit (annuler_encaissement)', p, error !== null ? 'REFUSÉ, DIT' : 'DÉFAUT', `la base : ${erreurDe(error) ?? 'ÉCRIT'}`)
    const { error: eRet } = await poche.rpc('retirer_encaissement', { p_dossier_id: D, p_encaissement_id: e.id })
    const n = requete(`select (retire_le is not null)::text from encaissements_factures where id = '${e.id}'`)
    noter('encaissement-retire', 'Mes ventes : retirer l’encaissement jamais déclaré (retirer_encaissement)', p, eRet === null && n === 'true' ? 'PASSE' : 'DÉFAUT', erreurDe(eRet) ?? 'retiré')
  }
  const { data: ls } = await poche.from('facture_lignes').select('designation, quantite, prix_unitaire_ht, taux_tva').eq('facture_id', f.id).order('ordre')
  try {
    const a = await creerAvoir(D, f.id, { dateEmission: AUJOURDHUI, motif: 'Séance annulée (fictive)', mentionsLegales: mentionTva('exonere', 'cgi_261_4_1') ?? '', lignes: (ls ?? []) as never })
    noter('avoir', 'Mes ventes : l’avoir de la facture (creerAvoir, enregistrer_facture)', p, a.numero ? 'PASSE' : 'DÉFAUT', `n° ${a.numero}`)
  } catch (err) { noter('avoir', 'Mes ventes : l’avoir de la facture (creerAvoir)', p, 'DÉFAUT', `refus « ${(err as Error).message} »`) }
}

// ── 12. L'adresse de réception, puis l'état de la facture électronique (adressesReceptionEcriture.ts, etatFactureElectroniqueLecture.ts) ─
{
  const etatDuChef = async () => { brancherLaPoche(adresse, CHEF); return lireLEtatDuDossier(D) }
  for (const p of PROFILS) {
    brancherLaPoche(adresse, CLIENT[p])
    const { data: adresses } = await poche.from('adresses_reception').select('*').eq('dossier_id', D)
    const lues = (adresses ?? []) as AdresseReception[]
    const courante = lues.find((a) => !lues.some((b) => b.remplace_id === a.id))
    const saisie: SaisieAdresseReception = { forme: 'siren', identifiant: '732829320', plateforme: `Plateforme fictive ${p}`, prise_effet: AUJOURDHUI,
      verification: 'declaration', verifiee_le: null, remplace_id: courante?.id ?? null }
    const refus = refusDeclarationAdresse(D, '73282932000074', saisie, lues, AUJOURDHUI)
    try {
      await declarerAdresseReception(D, saisie)
      noter('adresse-reception', 'Mes ventes : déclarer l’adresse de réception (declarer_adresse_reception)', p, DROITS[p].droit_ventes === true && refus === null ? 'PASSE' : 'DÉFAUT', `l’écran : ${refus === null ? 'permis' : JSON.stringify(refus)} ; écrite`)
    } catch (e) {
      noter('adresse-reception', 'Mes ventes : déclarer l’adresse de réception', p, DROITS[p].droit_ventes === true ? 'DÉFAUT' : 'REFUSÉ, DIT', `${DROITS[p].droit_ventes === true ? `l’écran : ${refus === null ? 'permis' : JSON.stringify(refus)}` : '« Mes ventes » ne s’ouvre pas'} ; la base : « ${(e as Error).message} »`)
    }
    brancherLaPoche(adresse, CLIENT[p])
    const etat = await lireLEtatDuDossier(D)
    const chef = await etatDuChef()
    const egal = JSON.stringify(etat) === JSON.stringify(chef)
    noter('etat-fe', 'L’encart « Facture électronique » : etat_facture_electronique', p, DROITS[p].droit_ventes === true ? (egal ? 'PASSE' : 'DÉFAUT') : (etat.etat === 'refusee' || egal ? (etat.etat === 'refusee' ? 'REFUSÉ, DIT' : 'PASSE') : 'DÉFAUT'),
      `${JSON.stringify(etat).slice(0, 200)}${egal ? ' (égal au cabinet)' : ` ≠ cabinet ${JSON.stringify(chef).slice(0, 200)}`}`)
  }
}

// ── 13. Les lettres de mission lues par le client, et les situations publiées (« Comptes ») ─────────────────────────────────
{
  // Le cabinet : son dossier, un modèle, une lettre proposée au dossier du client (comme supabase/essais/lettresDuClient.sql).
  const K = uuid('003', 2)
  requete(`insert into dossiers (id, nom, cabinet_id, mode_comptable, siret, adresse) values ('${K}', 'Cabinet fictif ${RUN}', '${CABINET}', 'tresorerie', '12345678200010', '3 rue Fictive 75003 Paris')`)
  const missions = { tenue_comptable: 'Tenir la comptabilité de trésorerie.', declaration_2035: 'Établir la 2035.', facturation_au_nom_du_client: 'Établir les factures au nom et pour le compte du client.' }
  const contenu = { missions: ['tenue_comptable', 'declaration_2035'], repartition: [{ tache: 'Transmettre les pièces chaque mois', par: 'client' }],
    honoraires: [{ forme: 'forfait', libelle: 'Tenue trimestrielle', montant_ht: 300, periodicite: 'trimestre' }],
    date_effet: `${AN}-01-01`, premier_exercice: AN, fin_initiale: `${AN}-12-31`, signataire_nom: 'Praticien fictif', signataire_qualite: 'Titulaire', dossier_client_id: D }
  const jeu = sous(CHEF, `select designer_dossier_du_cabinet('${CABINET}', '${K}');
    with m as (select (enregistrer_modele_de_lettre('${K}', 'Modèle fictif', 'Conditions générales fictives', ${lit(JSON.stringify(missions))}::jsonb, '{"sous_traitance": "Clause RGPD.", "mandat_de_facturation": "Mandat préalable."}', null)).id as id),
    b as (select (enregistrer_brouillon_de_lettre('${K}', null, ${lit(JSON.stringify(contenu))}::jsonb || jsonb_build_object('modele_id', (select id from m)), null)).id as id)
    select id from b \\gset
    select (proposer_lettre_de_mission('${K}', :'id', (select modifiee_le from lettres_de_mission where id = :'id'))).id;`)
  noter('lettre-proposee', 'Le cabinet propose une lettre de mission au dossier (préalable)', 'tout', jeu.ok ? 'PASSE' : 'DÉFAUT', jeu.ok ? 'proposée' : jeu.refus)
  for (const p of PROFILS) {
    brancherLaPoche(adresse, CLIENT[p])
    const l = await lireLesLettresDuClient(D)
    const attendu = DROITS[p].droit_documents === true
    noter('lettres-lues', 'Mes lettres de mission (lettres_de_mission_du_client)', p, attendu ? (l.etat === 'lue' && l.lettres.length === 1 ? 'PASSE' : 'DÉFAUT') : (l.etat === 'refusee' ? 'REFUSÉ, DIT' : 'DÉFAUT'),
      l.etat === 'lue' ? `${l.lettres.length} lettre(s)` : `${l.etat} (${'motif' in l ? l.motif : ''})`)
  }
  // Une situation au 30 novembre, composée par `composerLaSituation` (le moteur de la situation remplacé par ses chiffres) et publiée.
  const arretee = `${AN}-11-30`
  const situation = { periodeDebut: `${AN}-01-01`, periodeFin: arretee, totauxParPoste: new Map([['Recettes', 1233], ['Achats', -112.5]]),
    ventesFactureesEcartees: [], fraisSansPoste: [], recettesDeCaisseSansPoste: [] } as unknown as SituationDuMoteur
  const c = composerLaSituation({ arreteeAu: arretee, aujourdHui: AUJOURDHUI, anneesValidees: [], situation, tva: { assujetti: false }, nMoins1: null })
  brancherLaPoche(adresse, CHEF)
  const { error: ePub } = c.ok ? await poche.rpc('publier_situation', { p_dossier_id: D, p_arretee_au: arretee, p_contenu: c.contenu, p_remplace_id: null }) : { error: { message: c.refus } }
  noter('situation-publiee', 'Le cabinet publie une situation au client (préalable)', 'tout', ePub === null ? 'PASSE' : 'DÉFAUT', erreurDe(ePub) ?? 'publiée')
  for (const p of PROFILS) {
    brancherLaPoche(adresse, CLIENT[p])
    const s = await lireLesSituationsDuClient(D)
    const n = s.etat === 'lue' ? situationsEnCours(s.situations.lignes).length : -1
    const lue = s.etat === 'lue' ? contenuLu(situationsEnCours(s.situations.lignes)[0]?.contenu) : null
    noter('situations-lues', 'Mes comptes : la situation publiée (situations_publiees)', p, DROITS[p].droit_comptes === true ? (n === 1 && lue?.resultat === 112050 ? 'PASSE' : 'DÉFAUT') : (s.etat === 'sans_comptes' ? 'REFUSÉ, DIT' : 'DÉFAUT'),
      s.etat === 'lue' ? `${n} en cours, résultat ${lue?.resultat ?? '?'} centimes` : s.etat)
  }
}

// ── 14. Corriger une opération de caisse (remplacer_operation_caisse), et remplacer une journée de paiements de l'assurance maladie ─
for (const p of PROFILS.filter((x) => DROITS[x].droit_caisse === true)) {
  brancherLaPoche(adresse, CLIENT[p])
  const lue = await lireLaCaisseDuClient(D, premiereAnneeLue(AN_EN_COURS), AN_EN_COURS)
  const rejouee = lue.etat === 'lue' ? caisseRejouee(lue.jours.lignes, lue.operations.lignes, AN) : null
  if (lue.etat !== 'lue' || !rejouee?.etat) { noter('caisse-remplacement', 'Ma caisse : corriger une opération', p, 'DÉFAUT', `lecture ${lue.etat}`); continue }
  const op = lue.operations.lignes.find((o) => o.retire_le == null && o.genre === 'apport' && o.cree_par === CLIENT[p])
  if (!op) { noter('caisse-remplacement', 'Ma caisse : corriger une opération', p, 'DÉFAUT', 'aucun apport relu'); continue }
  const dossier = dossierDuClient({ dossier: lue.dossier, moi: CLIENT[p], aujourdhui: AUJOURDHUI }, lue.nature, rejouee.etat)
  const v = verdictDuFormulaire({ genre: 'apport', date: op.date, montant: '55' }, AN, lue.jours.lignes, dossier, op.id)
  if (v.etat !== 'permis') { noter('caisse-remplacement', 'Ma caisse : corriger une opération', p, 'DÉFAUT', `l’écran refuse : ${JSON.stringify(v).slice(0, 200)}`); continue }
  const s = v.saisie
  const { error } = await poche.rpc('remplacer_operation_caisse', { p_dossier_id: D, p_operation_id: op.id, p_genre: s.genre, p_date: s.date, p_montant: s.montant,
    p_categorie_id: null, p_taux_tva: null, p_encaissements_du_jour: s.encaissements_du_jour, p_ecritures: null })
  const r = requete(`select (select (retire_le is not null)::text from operations_caisse where id = '${op.id}') || '|' || (select count(*) from operations_caisse where dossier_id = '${D}' and cree_par = '${CLIENT[p]}' and retire_le is null and genre = 'apport' and montant = 55)`)
  noter('caisse-remplacement', 'Ma caisse : corriger une opération (remplacer_operation_caisse)', p, error === null && r === 'true|1' ? 'PASSE' : 'DÉFAUT', error ? `refus « ${erreurDe(error)} »` : `ancienne retirée|nouvelle : ${r}`)
}
for (const p of PROFILS.filter((x) => DROITS[x].droit_banque === true)) {
  brancherLaPoche(adresse, CLIENT[p])
  const caisse = 751 + PROFILS.indexOf(p)
  // L'écran lit TOUS les paiements du dossier (lib/paiementsAssuranceMaladieLecture.ts) : la base juge la journée entière.
  const lirePaiements = async () => ((await poche.from('paiements_assurance_maladie').select('*').eq('dossier_id', D)).data ?? []) as (PaiementLuEnBase & { date_journee_comptable: string; montant_centimes: number; caisse: number })[]
  const { data: assoc } = await poche.from('paiements_assurance_maladie_mouvements').select('paiement_id').eq('dossier_id', D)
  const associes = new Set(((assoc ?? []) as { paiement_id: string }[]).map((a) => a.paiement_id))
  // Un export de cette caisse : ses journées en base, plus (pour « toutes ») une journée qu'aucune autre caisse ne porte, importée
  // d'abord ; puis le même export, une journée corrigée de cinq euros — la journée associée au relevé pour « Dossier+Banque+Caisse ».
  const neuve = `${AN}-01-26`
  const exporter = (enBase: Awaited<ReturnType<typeof lirePaiements>>, corrigee: string | null, avecNeuve: boolean): FactureDeLExport[] => {
    const miens = enBase.filter((x) => x.caisse === caisse)
    const jours = [...new Set([...miens.map((x) => x.date_journee_comptable), ...(avecNeuve ? [neuve] : [])])].sort()
    return jours.map((jj) => {
      const x = miens.find((y) => y.date_journee_comptable === jj)
      const montant = (x ? x.montant_centimes / 100 : 42) + (jj === corrigee ? 5 : 0)
      return { journee: jj, regime: 1, caisse, amo: { montant, statut: 'Payé' }, amc: null }
    })
  }
  let enBase = await lirePaiements()
  const avecNeuve = p === 'tout'
  if (avecNeuve) {
    const lu = lireLesPaiementsCommeLaSection(csvPaiementsAssuranceMaladie(exporter(enBase, null, true)), reglageDeLExport(), AUJOURDHUI, enBase as never)
    const { error } = lu.refus === null ? await poche.rpc('importer_paiements_assurance_maladie', { p_dossier_id: D, p_import: lu.envoi }) : { error: { message: lu.refus } }
    if (error) { noter('am-remplacement', 'Ma banque : remplacer une journée de paiements', p, 'DÉFAUT', `l’import de la journée neuve : ${erreurDe(error)}`); continue }
    enBase = await lirePaiements()
  }
  const corrigee = avecNeuve ? neuve : enBase.filter((x) => x.caisse === caisse).map((x) => x.date_journee_comptable).sort()[0]
  const avant = enBase.filter((x) => x.caisse === caisse && x.date_journee_comptable === corrigee).reduce((t, x) => t + x.montant_centimes, 0)
  const lus = lireLesPaiementsCommeLaSection(csvPaiementsAssuranceMaladie(exporter(enBase, corrigee, avecNeuve)), reglageDeLExport(), AUJOURDHUI, [] as never)
  if (lus.refus !== null) { noter('am-remplacement', 'Ma banque : remplacer une journée de paiements', p, 'DÉFAUT', `l’écran refuse le fichier « ${lus.refus} »`); continue }
  const r = remplacementDesJournees(lus.envoi, enBase, associes)
  const refus = refusDuRemplacementAvantLEnvoi(lus.envoi, AUJOURDHUI, r)
  const { error } = await poche.rpc('remplacer_journees_assurance_maladie', { p_dossier_id: D, p_import: lus.envoi, p_paiements_lus: [...r.paiementsLus] })
  const apres = Number(requete(`select coalesce(sum(montant_centimes), 0) from paiements_assurance_maladie where dossier_id = '${D}' and caisse = ${caisse} and date_journee_comptable = '${corrigee}'`))
  const associee = r.journees.some((jj) => jj.associee)
  noter('am-remplacement', `Ma banque : remplacer une journée de paiements ${associee ? 'associée à un crédit' : 'non associée'} (remplacer_journees_assurance_maladie)`, p,
    refus === null ? (error === null && apres === avant + 500 ? 'PASSE' : 'DÉFAUT') : (error !== null && apres === avant ? 'REFUSÉ, DIT' : 'DÉFAUT'),
    `l’écran : ${refus ?? `permis (${r.journees.length} journée)`} ; la base : ${erreurDe(error) ?? 'écrit'} ; journée ${avant} → ${apres} centimes`)
}

// ── 7b. « Mon analyse » : le journal de l'espace client, chaque source ouverte par les cases relues, comptée contre la base ─────
// Une source lue sans erreur mais plus courte que le dossier entier serait un sous-ensemble taillé par la RLS sans le dire. Les
// sources se tirent du texte de lib/journalDeLEspaceClientLecture.ts (table, colonne d'auteur, colonne de date), pas d'une copie.
{
  const texte = readFileSync(new URL('../../src/lib/journalDeLEspaceClientLecture.ts', import.meta.url), 'utf8')
  const sources = new Map<string, { table: string; date: string }>()
  for (const m of texte.matchAll(/(\w+): \(\) => lireUneSource\(\(debut, fin\) =>(?: \{)?[\s\S]*?from\('(\w+)'\)[\s\S]*?\.gte\('(\w+)', borne\)/g)) {
    sources.set(m[1], { table: m[2], date: m[3] })
  }
  const borne = ajouterJours(debutDeLaFenetre(AUJOURDHUI), -1)
  for (const p of PROFILS) {
    brancherLaPoche(adresse, CLIENT[p])
    const a = await lireLAnalyse(D, { ventes: true, banque: true, caisse: true }, AUJOURDHUI, LECTURES_DU_CLIENT_RESSERREES)
    if (a.etat !== 'lue') { noter('analyse', 'Mon analyse : la lecture', p, 'DÉFAUT', `${a.etat}`); continue }
    const ecarts: string[] = []
    let ouvertes = 0
    for (const [genre, lecture] of Object.entries(a.journal.sources) as [string, { etat: string; lignes?: unknown[]; motif?: string }][]) {
      if (lecture.etat === 'fermee') continue
      ouvertes++
      const src = sources.get(genre)
      if (lecture.etat !== 'lue') { ecarts.push(`${genre} ${lecture.etat} (${lecture.motif ?? ''})`); continue }
      if (!src) { ecarts.push(`${genre} : source introuvable dans le texte`); continue }
      const filtre = genre === 'email_envoye' ? ` and type in ('facture', 'devis')` : ''
      const total = Number(requete(`select count(*) from ${src.table} where dossier_id = '${D}' and ${src.date} >= '${borne}'${filtre}`))
      if ((lecture.lignes ?? []).length !== total) ecarts.push(`${genre} : ${(lecture.lignes ?? []).length} lue(s), ${total} au dossier`)
    }
    noter('analyse-journal', 'Mon analyse : le journal, source par source (lireLAnalyse)', p, ecarts.length === 0 ? 'PASSE' : 'DÉFAUT',
      ecarts.length === 0 ? `${ouvertes} source(s) ouverte(s), chacune entière` : ecarts.join(' ; '))
  }
}

// ── 8. Ce que chaque accès lit des tables que les écrans du client lisent : un relevé, que l'outil imprime (--matrice) ───────
// La lecture qui rend ZÉRO ligne sans erreur (une RLS qui refuse) est le défaut que l'écran ne voit pas : la matrice le montre,
// table par table, à côté du compte du dossier entier ; les verdicts sur les lectures qu'un écran fait sont plus haut.
if (process.argv.includes('--matrice')) {
  const TABLES = ['pieces', 'documents_divers', 'piece_commentaires', 'piece_textes_ocr', 'lignes_bancaires', 'controles_releves_bancaires', 'comptes_bancaires',
    'cotisations_declarees', 'operations_caisse', 'paiements_declares', 'justificatifs_proposes', 'precisions_mouvements', 'reglements_groupes', 'ventilations_bancaires',
    'factures_emises', 'facture_lignes', 'encaissements_factures', 'contacts', 'articles', 'devis', 'parametres_facturation', 'notes_de_frais', 'exercices_valides',
    'paiements_assurance_maladie', 'documents_cabinet', 'demandes_cabinet', 'demandes_reponses', 'references_annuelles', 'references_postes_annuels']
  const colonne = (t: string) => requete(`select case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = '${t}' and column_name = 'dossier_id') then 'dossier_id' else '' end`)
  console.log(`\nlectures — table : dossier entier | ${PROFILS.map((p) => CASES[p]).join(' | ')}`)
  for (const t of TABLES) {
    const c = colonne(t)
    const filtre = c ? `where dossier_id = '${D}'` : t === 'facture_lignes' ? `where facture_id in (select id from factures_emises where dossier_id = '${D}')` : t === 'piece_textes_ocr' ? `where piece_id in (select id from pieces where dossier_id = '${D}')` : 'where false'
    const total = requete(`select count(*) from ${t} ${filtre}`)
    const parProfil = PROFILS.map((p) => { const r = sous(CLIENT[p], `select count(*) from ${t} ${filtre}`); return r.ok ? r.sortie : `refus ${r.refus.slice(0, 60)}` })
    console.log(`  ${t} : ${total} | ${parProfil.join(' | ')}`)
  }
}

// ── Le compte rendu ─────────────────────────────────────────────────────────────────────────────────────────────────────
console.log(`\n${table.length} gestes : ${table.filter((t) => t.verdict === 'PASSE').length} passent, ${table.filter((t) => t.verdict === 'REFUSÉ, DIT').length} refusés et dits, ${table.filter((t) => t.verdict === 'DÉFAUT').length} défauts`)
for (const t of table.filter((x) => x.verdict === 'DÉFAUT')) console.log(`  DÉFAUT ${t.cle}:${t.profil} — ${t.preuve}`)
if (echecs.length > 0) { console.log(`\nDéfauts non attendus : ${echecs.join(', ')}`); process.exitCode = 1 }
