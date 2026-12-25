// L'ESPACE CLIENT, EN BASE, CASE PAR CASE ET SOCIÉTÉ PAR SOCIÉTÉ (25/12/2026) — ce que la passe du praticien
// (praticienEnBase.mts) ne joue pas ou peu : une MATRICE, pour chaque case de droit d'un accès client, de ce qui se lit et
// s'écrit avec et sans elle (les tables, les seaux et les fonctions des domaines de l'espace client), les gestes du CABINET qui
// changent ce que le client voit (approuver, refuser, rembourser une note de frais ; relancer et clore une demande ; retirer un
// document, une situation, une prévision), et l'accès à DEUX sociétés d'un même client : rien d'une société ne se lit ni ne se
// cite depuis l'autre.
//
//     node outils/repetition/lancer.mjs --espace-client postgresql://postgres@127.0.0.1:<port>/<base> [--attendus=…]
//
// Sur une RÉPLIQUE seulement (l'outil refuse une base `postgres` : il écrit). Ce que l'application ne fait pas (le cabinet jetable,
// ses comptes, les accès — ACCES1 réserve leur insertion au service) se pose en superutilisateur ; le reste sous la session de
// qui le fait (le rôle `authenticated` et les revendications de son jeton) : le cabinet par ses fonctions, le client par les
// fonctions et les lectures de src/lib que ses écrans appellent (le PostgREST de poche), la matrice par la requête même que
// PostgREST ferait. Une sonde d'écriture qui ne doit rien changer passe une valeur que la fonction refuse APRÈS son contrôle
// d'accès (une version lue fausse, une date vide) : 42501 dit « refusé à l'accès », tout autre refus dit « l'accès passe ».
//
// Verdicts : PASSE (ouvert et attendu ouvert), FERMÉ (fermé et attendu fermé), DÉFAUT (l'écart), CONNU (un écart établi et
// qualifié, nommé sous sa clé, qui ne fait pas échouer la passe). L'outil sort en 1 sur un DÉFAUT que `--attendus=` ne nomme pas.
// Le récit : HISTORIQUE.md, « L'ESPACE CLIENT, EN BASE, CASE PAR CASE ».
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { brancherLaPoche, supabase as poche } from './postgrestDePoche.mts'
import { lireMesDemandes, lireMesDocuments } from '../../src/lib/documentsEtDemandesLecture'
import { depotsCitables } from '../../src/lib/documentsEtDemandesVue'
import { lireMesNotesDeFrais } from '../../src/lib/notesDeFraisLecture'
import { formulaireNeuf, parametresDeLEnregistrement, saisieDuFormulaire } from '../../src/lib/notesDeFraisVue'
import { lireMesAchats } from '../../src/lib/achatsClientLecture'
import { lireLesSituationsDuClient } from '../../src/lib/situationsPublieesLecture'
import { composerLaSituation, situationsEnCours, type SituationDuMoteur } from '../../src/lib/situationsPubliees'
import { lireLaPrevisionDuClient } from '../../src/lib/previsionsPublieesLecture'
import { composerLaPrevision, previsionsEnCours } from '../../src/lib/previsionsPubliees'
import { lireLesLettresDuClient } from '../../src/lib/lettresDuClientLecture'
import { lireLEcheancierDuClient } from '../../src/lib/echeancierClientLecture'
import { DEVIS_CITENT_UN_CONTACT, ecritureDuDevisSelon, type SaisieDevis } from '../../src/lib/devis'
import { deciderDevis, enregistrerDevis } from '../../src/lib/devisEcriture'
import { saisieDesMentions } from '../../src/lib/mentionsFacture'
import { mentionTva } from '../../src/lib/statutTva'
import { ajouterCommentaire } from '../../src/lib/commentaires'
import { ajouterJours, aujourdHuiAParis } from '../../src/lib/format'

const adresse = process.argv.find((a) => a.startsWith('postgresql://'))
if (!adresse || /\/postgres(\?|$)/.test(adresse)) throw new Error('espaceClientEnBase : une réplique, jamais une base `postgres`')
const attendus = new Set((process.argv.find((a) => a.startsWith('--attendus='))?.slice(11) ?? '').split(',').filter(Boolean))

// ── La base ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
function psql(script: string): { sortie: string; erreurs: string; code: number } {
  const r = spawnSync('psql', [adresse!, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'], { input: `\\set VERBOSITY verbose\n${script}`, encoding: 'utf8', maxBuffer: 1 << 26 })
  return { sortie: r.stdout, erreurs: r.stderr, code: r.status ?? -1 }
}
function requete(sql: string): string {
  const r = psql(sql)
  if (r.code !== 0) throw new Error(`Requête refusée : ${r.erreurs}\n${sql.slice(0, 400)}`)
  return r.sortie.trim()
}
const lit = (s: string) => `'${s.replaceAll("'", "''")}'`
type Rendu = { ok: true; sortie: string } | { ok: false; code: string; message: string }
/** Sous la session d'un compte : la dernière ligne, ou le refus (son code SQLSTATE et son message). */
function sous(compte: string, sql: string): Rendu {
  const r = psql(`set role authenticated;\nselect set_config('request.jwt.claims', ${lit(JSON.stringify({ sub: compte, role: 'authenticated' }))}, false) \\g /dev/null\n${sql}`)
  if (r.code === 0) return { ok: true, sortie: r.sortie.trim().split('\n').at(-1) ?? '' }
  const ligne = r.erreurs.split('\n').find((l) => l.startsWith('ERROR')) ?? r.erreurs.trim()
  const m = /^ERROR:\s+([0-9A-Z]{5}):\s*(.*)$/.exec(ligne)
  return { ok: false, code: m?.[1] ?? '?????', message: m?.[2] ?? ligne }
}

const RUN = randomBytes(4).toString('hex')
const uuid = (genre: string, n: number) => `${RUN}-0000-4000-8${genre}-${String(n).padStart(12, '0')}`
const AUJOURDHUI = aujourdHuiAParis()
const AN = Number(AUJOURDHUI.slice(0, 4))
// Les deux dates du parcours qui ne doivent pas être à venir, tirées du jour de Paris pour que l’outil se rejoue la veille du
// premier dossier réel (mi-janvier 2027) : la situation publiée s’arrête au 30 novembre, sinon la veille (son exercice, celui de
// ce jour) ; le paiement déclaré d’une pièce le 20 janvier, sinon ce jour.
const ARRETEE_DE_LA_SITUATION = AUJOURDHUI > `${AN}-11-30` ? `${AN}-11-30` : ajouterJours(AUJOURDHUI, -1)
const PAIEMENT_DECLARE = AUJOURDHUI < `${AN}-01-20` ? AUJOURDHUI : `${AN}-01-20`
const CHEF = uuid('001', 1)
const CABINET = uuid('002', 1)
const A = uuid('003', 1) // la première société du client (basculée : « Ventes » s'y porte)
const B = uuid('003', 2) // la seconde société du même client
const K = uuid('003', 3) // le dossier du cabinet, où vivent les lettres de mission

// Les cases d'un accès, une à une, avec ce qu'elles supposent (« Banque », « Caisse » et « Achats » supposent « Dossier », B6a).
type Case = 'dossier' | 'documents' | 'frais' | 'achats' | 'comptes' | 'banque' | 'ventes' | 'caisse'
const COLONNE: Record<Case, string> = {
  dossier: 'droit_dossier', documents: 'droit_documents', frais: 'droit_frais', achats: 'droit_achats', comptes: 'droit_comptes',
  banque: 'droit_banque', ventes: 'droit_ventes', caisse: 'droit_caisse',
}
const ACCES_DE_A: Record<string, Case[]> = {
  nu: [], dossier: ['dossier'], documents: ['documents'], frais: ['frais'], achats: ['dossier', 'achats'], comptes: ['comptes'],
  banque: ['dossier', 'banque'], ventes: ['ventes'], tout: ['dossier', 'documents', 'frais', 'achats', 'comptes', 'banque', 'ventes'],
}
type Profil = keyof typeof ACCES_DE_A
const PROFILS = Object.keys(ACCES_DE_A) as Profil[]
const COMPTE: Record<string, string> = Object.fromEntries(PROFILS.map((p, i) => [p, uuid('005', i + 1)]))
// Le compte `tout` est le même client dans la seconde société, sous d'autres cases ; `voisin`, un autre accès de la seconde seule.
const ACCES_DE_B: Record<string, Case[]> = { tout: ['frais', 'documents'], voisin: ['dossier', 'achats'] }
COMPTE.voisin = uuid('005', 99)
const a = (p: string, c: Case) => (ACCES_DE_A[p] ?? []).includes(c)

// ── Le compte rendu ─────────────────────────────────────────────────────────────────────────────────────────────────────
type Verdict = 'PASSE' | 'FERMÉ' | 'DÉFAUT' | 'CONNU'
const lignes: { cle: string; profil: string; verdict: Verdict }[] = []
const echecs: string[] = []
const CONNUS: Record<string, string> = {}
function noter(cle: string, quoi: string, profil: string, ouvert: boolean, attenduOuvert: boolean, preuve: string) {
  const ecart = ouvert !== attenduOuvert
  const verdict: Verdict = !ecart ? (ouvert ? 'PASSE' : 'FERMÉ') : CONNUS[cle] ? 'CONNU' : 'DÉFAUT'
  lignes.push({ cle, profil, verdict })
  console.log(`${verdict.padEnd(7)} ${quoi} [${profil}] — ${preuve}${verdict === 'CONNU' ? ` (${CONNUS[cle]})` : ''}`)
  if (verdict === 'DÉFAUT' && !attendus.has(`${cle}:${profil}`)) echecs.push(`${cle}:${profil}`)
}
function exiger(vrai: boolean, quoi: string): asserts vrai { if (!vrai) throw new Error(`espaceClientEnBase : ${quoi}`) }
const dit = (r: Rendu) => (r.ok ? `rendu ${r.sortie.slice(0, 80)}` : `${r.code} ${r.message.slice(0, 140)}`)
/** Une sonde d'écriture : l'accès passe si la base n'a pas refusé en 42501 (ni par la RLS, ni par la fonction). */
const accesPasse = (r: Rendu) => r.ok || r.code !== '42501'
/** Une sonde de lecture : le nombre de lignes rendues sous la session. */
const compter = (compte: string, sql: string) => { const r = sous(compte, `select count(*) from (${sql}) x;`); exiger(r.ok, `lecture refusée (${dit(r)}) : ${sql}`); return Number(r.sortie) }

// Les écarts établis et qualifiés le jour de l'outil (HISTORIQUE.md, « L'ESPACE CLIENT, EN BASE, CASE PAR CASE ») :
CONNUS['montants-des-cotisations'] = 'règle d’écran : « Dossier » lit les montants, l’échéancier ne les demande que sous « Banque »'

// ── 0. Le cabinet, ses deux dossiers clients, le dossier du cabinet, les accès ──────────────────────────────────────────
requete(`insert into auth.users (id, email) values ('${CHEF}', 'chef-${RUN}@repetition.invalid')
  ${Object.entries(COMPTE).map(([p, id]) => `, ('${id}', 'client-${p}-${RUN}@repetition.invalid')`).join('')};
  insert into cabinets (id, nom) values ('${CABINET}', 'Cabinet de l’espace client ${RUN}');
  insert into cabinet_admins (user_id, cabinet_id, role, email) values ('${CHEF}', '${CABINET}', 'comptable_en_chef', 'chef-${RUN}@repetition.invalid');
  insert into options_des_cabinets (cabinet_id, module, ouverte) select '${CABINET}', m, true from unnest(array['tenue','facturation','assurance_maladie','assistant','facture_electronique','connexion_bancaire','honoraires','espace_client']) m
    on conflict (cabinet_id, module) do update set ouverte = true;`)
const NATURE = requete(`select id from categories where dossier_id is null and compte_comptable = '706000' order by id limit 1`)
const reglage = sous(CHEF, `
  insert into dossiers (id, nom, code_naf, libelle_naf, siret, denomination_imprimee, adresse) values
    ('${A}', 'SOCIETE A ${RUN}', '86.90E', 'Activités des professionnels de la rééducation', '73282932000074', 'Kinésithérapeute fictif EI', '1 rue Fictive 75001 Paris'),
    ('${B}', 'SOCIETE B ${RUN}', '86.90E', 'Activités des professionnels de la rééducation', '12345678200010', 'Seconde société fictive', '2 rue Fictive 75002 Paris');
  update dossiers set statut_tva = 'exonere', article_exoneration = 'cgi_261_4_1', categorie_recettes_client = '${NATURE}', forme_juridique = '1000' where id in ('${A}', '${B}');
  update dossiers set ventes_par_les_factures = true where id = '${A}';
  insert into dossiers (id, nom, cabinet_id, mode_comptable, siret, adresse) values ('${K}', 'Cabinet fictif ${RUN}', '${CABINET}', 'tresorerie', '12345678200028', '3 rue Fictive 75003 Paris');
  select 'ok';`)
exiger(reglage.ok, `le cabinet ne règle pas ses dossiers (${dit(reglage)})`)
const COLS = Object.values(COLONNE)
const membre = (compte: string, dossier: string, cases: Case[], nom: string) =>
  `insert into memberships (user_id, dossier_id, role, email, ${COLS.join(', ')}) values ('${compte}', '${dossier}', 'client', 'client-${nom}-${RUN}@repetition.invalid', ${(Object.keys(COLONNE) as Case[]).map((c) => String(cases.includes(c))).join(', ')});`
requete([...PROFILS.map((p) => membre(COMPTE[p], A, ACCES_DE_A[p], p)), ...Object.entries(ACCES_DE_B).map(([p, c]) => membre(COMPTE[p], B, c, p))].join('\n'))
console.log(`0. sociétés A=${A}, B=${B} ; accès de A : ${PROFILS.map((p) => `${p}(${ACCES_DE_A[p].join('+') || 'aucune'})`).join(', ')} ; de B : tout(frais+documents), voisin(dossier+achats)`)

// ── 1. Les dépôts : une pièce de chaque accès (comme le dépôt de « Mes pièces » : l'objet du seau, puis la ligne, sous la session),
//       un document divers ; le cabinet, une pièce d'achat validée et un document divers, dans chaque société.
let n = 0
const hex = (c: string) => c.repeat(64).slice(0, 64)
function deposer(compte: string, dossier: string, genre: 'piece' | 'document', type = 'achat'): string {
  n += 1
  const id = uuid('006', n)
  const chemin = `${dossier}/${Date.now()}${n}-${n.toString(16).padStart(32, '0')}.pdf`
  const empreinte = `${n.toString(16).padStart(8, '0')}${hex('e').slice(8)}`
  const cabinet = compte === CHEF
  const ligne = genre === 'piece'
    ? `insert into pieces (id, dossier_id, uploaded_by, source, storage_path, nom_fichier, storage_hash, type_piece, statut ${cabinet ? ', date_piece, tiers, montant_ttc' : ''})
         values ('${id}', '${dossier}', '${compte}', 'upload', '${chemin}', 'piece-${n}.pdf', '${empreinte}', '${type}', '${cabinet ? 'validee' : 'a_valider'}' ${cabinet ? `, '${AN}-01-05', 'Fournisseur fictif', 40` : ''});`
    : `insert into documents_divers (id, dossier_id, deposant, storage_path, nom_fichier, storage_hash, categorie) values ('${id}', '${dossier}', '${compte}', '${chemin}', 'document-${n}.pdf', '${empreinte}', 'autre');`
  const r = sous(compte, `insert into storage.objects (bucket_id, name, owner, owner_id) values ('pieces', '${chemin}', '${compte}', '${compte}');\n${ligne}\nselect 'ok';`)
  exiger(r.ok, `le dépôt ${genre} de ${compte} dans ${dossier} est refusé (${dit(r)})`)
  return id
}
const PIECE: Record<string, string> = Object.fromEntries(PROFILS.map((p) => [p, deposer(COMPTE[p], A, 'piece')]))
const DOCUMENT_DE: Record<string, string> = { dossier: deposer(COMPTE.dossier, A, 'document') }
const PIECE_CABINET_A = deposer(CHEF, A, 'piece')
const PIECE_CABINET_B = deposer(CHEF, B, 'piece')
const PIECE_TOUT_B = deposer(COMPTE.tout, B, 'piece')
const cheminDe = (piece: string) => requete(`select storage_path from pieces where id = '${piece}'`)

// ── 2. Ce que le cabinet publie, sous sa session, par ses fonctions ──────────────────────────────────────────────────────
function publierUnDocument(dossier: string, n: number): string {
  const doc = uuid('008', n)
  const chemin = `${dossier}/${doc}/${hex(String(n))}.pdf`
  requete(`insert into storage.objects (bucket_id, name, owner, metadata) values ('documents-cabinet', '${chemin}', '${CHEF}', '{"mimetype": "application/pdf", "size": 1000}')`)
  const r = sous(CHEF, `select (publier_document_du_cabinet('${dossier}', '${doc}', 'Courrier fictif ${n}', 'courrier', null, 'courrier.pdf', '${chemin}')).id;`)
  exiger(r.ok, `publier_document_du_cabinet (${dit(r)})`)
  return doc
}
const DOC_A = publierUnDocument(A, 1)
const DOC_B = publierUnDocument(B, 2)
const DOC_A_RETIRE = publierUnDocument(A, 3)
const objetDu = (doc: string) => requete(`select chemin from documents_cabinet where id = '${doc}'`)
const ouvrir = (dossier: string, objet: string) => {
  const r = sous(CHEF, `select (ouvrir_demande('${dossier}', ${lit(objet)}, 'Merci', null, 'les_deux')).id;`)
  exiger(r.ok, `ouvrir_demande (${dit(r)})`)
  return r.sortie
}
const DEMANDE_A = ouvrir(A, 'Relevé de décembre')
const DEMANDE_B = ouvrir(B, 'Relevé de décembre (B)')
const DEMANDE_A_CLOSE = ouvrir(A, 'Attestation fictive')
// Les dépôts faits APRÈS l'ouverture des demandes : ceux que `depotsCitables` et `repondre_a_la_demande` acceptent.
const PIECE_APRES: Record<string, string> = { tout: deposer(COMPTE.tout, A, 'piece'), dossier: deposer(COMPTE.dossier, A, 'piece') }
const PIECE_TOUT_B_APRES = deposer(COMPTE.tout, B, 'piece')
const DOC_APRES_DU_CABINET = deposer(CHEF, A, 'document')
const DOC_APRES_DU_VOISIN = deposer(COMPTE.dossier, A, 'document')
{
  const rel = sous(CHEF, `select (relancer_demande('${DEMANDE_A}')) is not null;`)
  exiger(rel.ok, `relancer_demande (${dit(rel)})`)
}
// La lettre de mission, proposée au dossier A seul (comme supabase/essais/lettresDuClient.sql).
{
  const missions = { tenue_comptable: 'Tenir la comptabilité de trésorerie.', declaration_2035: 'Établir la 2035.', facturation_au_nom_du_client: 'Établir les factures au nom et pour le compte du client.' }
  const contenu = { missions: ['tenue_comptable', 'declaration_2035'], repartition: [{ tache: 'Transmettre les pièces chaque mois', par: 'client' }],
    honoraires: [{ forme: 'forfait', libelle: 'Tenue trimestrielle', montant_ht: 300, periodicite: 'trimestre' }],
    date_effet: `${AN}-01-01`, premier_exercice: AN, fin_initiale: `${AN}-12-31`, signataire_nom: 'Client fictif', signataire_qualite: 'Gérant', dossier_client_id: A }
  const r = sous(CHEF, `select designer_dossier_du_cabinet('${CABINET}', '${K}') \\g /dev/null
    with m as (select (enregistrer_modele_de_lettre('${K}', 'Modèle fictif', 'Conditions générales fictives', ${lit(JSON.stringify(missions))}::jsonb, '{"sous_traitance": "Clause RGPD.", "mandat_de_facturation": "Mandat préalable."}', null)).id as id),
    b as (select (enregistrer_brouillon_de_lettre('${K}', null, ${lit(JSON.stringify(contenu))}::jsonb || jsonb_build_object('modele_id', (select id from m)), null)).id as id)
    select id from b \\gset
    select (proposer_lettre_de_mission('${K}', :'id', (select modifiee_le from lettres_de_mission where id = :'id'))).id;`)
  exiger(r.ok, `la lettre de mission (${dit(r)})`)
}
// La situation (« Comptes ») et la prévision (« Banque ») de A, composées par les modules du cabinet, publiées sous sa session.
brancherLaPoche(adresse, CHEF)
let SITUATION_A = ''
{
  const arretee = ARRETEE_DE_LA_SITUATION
  const situation = { periodeDebut: `${arretee.slice(0, 4)}-01-01`, periodeFin: arretee, totauxParPoste: new Map([['Recettes', 1233], ['Achats', -112.5]]),
    ventesFactureesEcartees: [], fraisSansPoste: [], recettesDeCaisseSansPoste: [] } as unknown as SituationDuMoteur
  const c = composerLaSituation({ arreteeAu: arretee, aujourdHui: AUJOURDHUI, anneesValidees: [], situation, tva: { assujetti: false }, nMoins1: null })
  exiger(c.ok, `composerLaSituation (${c.ok ? '' : c.refus})`)
  const { data, error } = await poche.rpc('publier_situation', { p_dossier_id: A, p_arretee_au: arretee, p_contenu: c.contenu, p_remplace_id: null })
  exiger(error === null, `publier_situation (${error?.message})`)
  SITUATION_A = (data as { id: string }).id
}
let PREVISION_A = ''
{
  const l = (j: number, sens: 'debit' | 'credit', montant: number) => ({ date: ajouterJours(AUJOURDHUI, -j), sens, montant })
  const rythme = [l(200, 'debit', 4000), l(185, 'credit', 1500.5), l(170, 'debit', 3800.25), l(150, 'credit', 1700), l(140, 'debit', 4200),
    l(120, 'credit', 1650.75), l(105, 'debit', 3900), l(90, 'credit', 1600), l(75, 'debit', 4100.1), l(60, 'credit', 1580), l(45, 'debit', 900),
    l(30, 'credit', 1200), l(20, 'debit', 900), l(10, 'credit', 200)]
  const c = composerLaPrevision({ aujourdHui: AUJOURDHUI, lignesBanque: rythme, ouverture: null, lignesDuRythme: rythme, nbMoisHistorique: 6, nbMoisProjection: 6, avecEspeces: false })
  exiger(c.ok, `composerLaPrevision (${c.ok ? '' : c.refus})`)
  const { data, error } = await poche.rpc('publier_prevision', { p_dossier_id: A, p_contenu: c.contenu, p_remplace_id: null })
  exiger(error === null, `publier_prevision (${error?.message})`)
  PREVISION_A = (data as { id: string }).id
}
// Un devis émis par le cabinet dans A (devisEcriture.ts, la saisie du formulaire), auquel le client « Ventes » répond.
let DEVIS_A = ''
{
  const saisie: SaisieDevis = {
    dateEmission: AUJOURDHUI, dateValidite: ajouterJours(AUJOURDHUI, 30), objet: 'Bilan fictif', tiersNom: 'Association fictive',
    tiersAdresse: '2 rue Fictive 75002 Paris', tiersSiret: '', tiersEmail: '',
    mentions: { ...saisieDesMentions(null), typeClient: 'non_assujetti', siren: '732829320', nature: 'services' },
    lignes: [{ designation: 'Séance fictive', quantite: 4, prix_unitaire_ht: 25, taux_tva: 0 }],
    conditions: '', mentionsLegales: mentionTva('exonere', 'cgi_261_4_1') ?? '', notes: '', contactId: null,
  }
  DEVIS_A = (await enregistrerDevis(A, null, ecritureDuDevisSelon(saisie, true, DEVIS_CITENT_UN_CONTACT))).devisId
}
// Les notes de frais : `frais` soumet une note qui cite sa pièce ; `tout` garde un brouillon ; `tout` soumet une note dans B.
async function noteDe(profil: string, dossier: string, piece: string | null, soumettre: boolean, motif: string): Promise<{ id: string; version: number } | { refus: string }> {
  brancherLaPoche(adresse!, COMPTE[profil])
  const f = { ...formulaireNeuf(AUJOURDHUI), date: `${AN}-01-08`, nature: 'repas', motif, ttc: '18,40', tva: '', pieceId: piece ?? '' }
  const { data, error } = await poche.rpc('enregistrer_note_de_frais', parametresDeLEnregistrement(dossier, f, saisieDuFormulaire(f, true), true))
  if (error) return { refus: `${error.code} ${error.message}` }
  let note = data as { id: string; version: number }
  if (soumettre) {
    const s = await poche.rpc('soumettre_note_de_frais', { p_note_id: note.id, p_version_lue: note.version })
    if (s.error) return { refus: `${s.error.code} ${s.error.message}` }
    note = s.data as { id: string; version: number }
  }
  return note
}
const NOTE_FRAIS = await noteDe('frais', A, PIECE.frais, true, 'Repas fictif soumis')
const NOTE_TOUT_BROUILLON = await noteDe('tout', A, null, false, 'Repas fictif en brouillon')
const NOTE_TOUT_B = await noteDe('tout', B, PIECE_TOUT_B, true, 'Repas fictif de la seconde société')
exiger('id' in NOTE_FRAIS && 'id' in NOTE_TOUT_BROUILLON && 'id' in NOTE_TOUT_B, `les notes de frais (${JSON.stringify([NOTE_FRAIS, NOTE_TOUT_BROUILLON, NOTE_TOUT_B])})`)
// Une réponse et une lecture, que les autres accès ne doivent lire que sous leur case.
{
  const r = sous(COMPTE.tout, `select (repondre_a_la_demande('${DEMANDE_A}', 'Voici le relevé', '${PIECE_APRES.tout}', null)).id;
    select (marquer_document_lu('${DOC_A}')).id;
    select (declarer_paiement_piece('${PIECE_CABINET_A}', '${PAIEMENT_DECLARE}', 'carte', 5)).id;`)
  exiger(r.ok, `la réponse, la lecture et le paiement déclaré de « tout » (${dit(r)})`)
  const c = sous(CHEF, `insert into piece_commentaires (dossier_id, piece_id, auteur_id, origine, texte) values ('${A}', '${PIECE_CABINET_A}', '${CHEF}', 'cabinet', 'Précision du cabinet') returning 1;`)
  exiger(c.ok, `la précision du cabinet (${dit(c)})`)
}
console.log('1-2. dépôts, document, demandes, relance, lettre, situation, prévision, devis, notes de frais et réponse posés')

// ── 3. La matrice des LECTURES, dans A, accès par accès ─────────────────────────────────────────────────────────────
const LECTURES: { cle: string; quoi: string; sql: string; attendu: (p: string) => boolean }[] = [
  { cle: 'documents-cabinet', quoi: 'documents_cabinet (Mes documents)', sql: `select 1 from documents_cabinet where dossier_id = '${A}'`, attendu: (p) => a(p, 'documents') },
  { cle: 'objet-documents-cabinet', quoi: 'l’objet du seau documents-cabinet', sql: `select 1 from storage.objects where bucket_id = 'documents-cabinet' and name = '${objetDu(DOC_A)}'`, attendu: (p) => a(p, 'documents') },
  { cle: 'lecture-d-un-autre', quoi: 'lectures_documents d’un autre accès', sql: `select 1 from lectures_documents where dossier_id = '${A}' and lecteur = '${COMPTE.tout}'`, attendu: (p) => p === 'tout' },
  { cle: 'demandes', quoi: 'demandes_cabinet (Mes demandes)', sql: `select 1 from demandes_cabinet where dossier_id = '${A}'`, attendu: (p) => a(p, 'dossier') },
  { cle: 'relances', quoi: 'relances_demandes', sql: `select 1 from relances_demandes where dossier_id = '${A}'`, attendu: (p) => a(p, 'dossier') },
  { cle: 'reponses', quoi: 'demandes_reponses d’un autre accès', sql: `select 1 from demandes_reponses where dossier_id = '${A}'`, attendu: (p) => a(p, 'dossier') },
  { cle: 'note-soumise-d-un-autre', quoi: 'notes_de_frais soumise d’un autre accès', sql: `select 1 from notes_de_frais where id = '${'id' in NOTE_FRAIS ? NOTE_FRAIS.id : ''}'`, attendu: (p) => a(p, 'achats') || p === 'frais' },
  { cle: 'brouillon-d-un-autre', quoi: 'notes_de_frais brouillon d’un autre accès', sql: `select 1 from notes_de_frais where id = '${'id' in NOTE_TOUT_BROUILLON ? NOTE_TOUT_BROUILLON.id : ''}'`, attendu: (p) => p === 'tout' },
  { cle: 'justificatif-d-une-note', quoi: 'la pièce justificative d’une note soumise d’un autre', sql: `select 1 from pieces where id = '${PIECE.frais}'`, attendu: (p) => a(p, 'dossier') || p === 'frais' },
  { cle: 'objet-du-justificatif', quoi: 'l’objet du seau de ce justificatif', sql: `select 1 from storage.objects where bucket_id = 'pieces' and name = '${cheminDe(PIECE.frais)}'`, attendu: (p) => a(p, 'dossier') || p === 'frais' },
  { cle: 'paiements-declares', quoi: 'paiements_declares', sql: `select 1 from paiements_declares where dossier_id = '${A}'`, attendu: (p) => a(p, 'achats') },
  { cle: 'situations', quoi: 'situations_publiees', sql: `select 1 from situations_publiees where dossier_id = '${A}'`, attendu: (p) => a(p, 'comptes') },
  { cle: 'previsions', quoi: 'previsions_publiees', sql: `select 1 from previsions_publiees where dossier_id = '${A}'`, attendu: (p) => a(p, 'banque') },
  { cle: 'lettres-table', quoi: 'lettres_de_mission, la table', sql: `select 1 from lettres_de_mission where dossier_id = '${K}'`, attendu: () => false },
  { cle: 'lettres-fonction', quoi: 'lettres_de_mission_du_client (Mes lettres)', sql: `select jsonb_array_elements(lettres_de_mission_du_client('${A}')->'lettres') where public.client_du_dossier('${A}', 'documents')`, attendu: (p) => a(p, 'documents') },
  { cle: 'devis', quoi: 'devis', sql: `select 1 from devis where dossier_id = '${A}'`, attendu: (p) => a(p, 'ventes') },
  { cle: 'precisions-du-cabinet', quoi: 'piece_commentaires sur une pièce du cabinet', sql: `select 1 from piece_commentaires where piece_id = '${PIECE_CABINET_A}'`, attendu: (p) => a(p, 'dossier') },
  { cle: 'piece-du-cabinet', quoi: 'pieces du cabinet', sql: `select 1 from pieces where id = '${PIECE_CABINET_A}'`, attendu: (p) => a(p, 'dossier') },
  { cle: 'document-divers-d-un-autre', quoi: 'documents_divers d’un autre accès', sql: `select 1 from documents_divers where id = '${DOCUMENT_DE.dossier}'`, attendu: (p) => a(p, 'dossier') || p === 'dossier' },
  { cle: 'dossier', quoi: 'la ligne du dossier (la coque de l’espace)', sql: `select 1 from dossiers where id = '${A}'`, attendu: () => true },
]
for (const p of PROFILS) for (const l of LECTURES) {
  const k = compter(COMPTE[p], l.sql)
  noter(`lit-${l.cle}`, `lit ${l.quoi}`, p, k > 0, l.attendu(p), `${k} ligne${k > 1 ? 's' : ''}`)
}
// Les montants des cotisations : une échéance posée par le cabinet, lue par les colonnes que l'échéancier demande sous « Banque ».
{
  const e = sous(CHEF, `insert into cotisations_declarees (dossier_id, echeance, montant_appele) values ('${A}', '${ajouterJours(AUJOURDHUI, 20)}', 321) returning 1;`)
  exiger(e.ok, `l’échéance de cotisation (${dit(e)})`)
  for (const p of PROFILS) {
    const k = compter(COMPTE[p], `select montant_appele from cotisations_declarees where dossier_id = '${A}' and montant_appele is not null`)
    noter('montants-des-cotisations', 'lit le montant d’une cotisation (colonne de « Mon échéancier » sous « Banque »)', p, k > 0, a(p, 'banque'), `${k} montant${k > 1 ? 's' : ''}`)
  }
}

// ── 4. La matrice des ÉCRITURES, dans A : les fonctions sous une valeur refusée après l'accès, les tables et le seau en direct ─
const VERS = (x: { id: string; version: number } | { refus: string }) => ('id' in x ? x.id : '')
const ECRITURES: { cle: string; quoi: string; sql: (p: string) => string; attendu: (p: string) => boolean }[] = [
  { cle: 'marquer-lu', quoi: 'marquer_document_lu', sql: () => `select marquer_document_lu('${DOC_A}');`, attendu: (p) => a(p, 'documents') },
  { cle: 'repondre', quoi: 'repondre_a_la_demande (texte vide)', sql: () => `select repondre_a_la_demande('${DEMANDE_A}', '  ', null, null);`, attendu: (p) => a(p, 'dossier') },
  { cle: 'enregistrer-note', quoi: 'enregistrer_note_de_frais (sans date)', sql: () => `select enregistrer_note_de_frais('${A}', null, null, null, 'repas', 'x', 1, null, null, null, null, null, null, null, null);`, attendu: (p) => a(p, 'frais') },
  { cle: 'approuver', quoi: 'approuver_note_de_frais d’un autre (version fausse)', sql: () => `select approuver_note_de_frais('${VERS(NOTE_FRAIS)}', -1);`, attendu: (p) => a(p, 'achats') },
  { cle: 'refuser', quoi: 'refuser_note_de_frais d’un autre (version fausse)', sql: () => `select refuser_note_de_frais('${VERS(NOTE_FRAIS)}', -1, 'motif');`, attendu: (p) => a(p, 'achats') },
  { cle: 'rembourser', quoi: 'rembourser_note_de_frais d’un autre (version fausse)', sql: () => `select rembourser_note_de_frais('${VERS(NOTE_FRAIS)}', -1, '${AUJOURDHUI}', 'virement');`, attendu: (p) => a(p, 'achats') },
  { cle: 'declarer-paiement', quoi: 'declarer_paiement_piece d’une pièce du cabinet (sans date)', sql: () => `select declarer_paiement_piece('${PIECE_CABINET_A}', null, 'carte', 5);`, attendu: (p) => a(p, 'achats') },
  { cle: 'fixer-echeance', quoi: 'fixer_echeance_piece d’une pièce du cabinet (date hors bornes)', sql: () => `select fixer_echeance_piece('${PIECE_CABINET_A}', '1999-01-01', null);`, attendu: (p) => a(p, 'achats') },
  // NDFAUTO-Q1 (A), 04/12/2026 : un accès « Achats » approuve sa propre note — la règle de la 288, gardée ; la sonde la tient visible.
  { cle: 'approuver-sa-note', quoi: 'approuver sa propre note (NDFAUTO-Q1 (A), version fausse)', sql: () => `select approuver_note_de_frais('${VERS(NOTE_TOUT_BROUILLON)}', -1);`, attendu: (p) => p === 'tout' },
  { cle: 'decider-devis', quoi: 'decider_devis (réponse inconnue)', sql: () => `select decider_devis('${A}', '${DEVIS_A}', 'peut-etre', '${AUJOURDHUI}', false);`, attendu: (p) => a(p, 'ventes') },
  { cle: 'precision-piece-cabinet', quoi: 'une précision sur une pièce du cabinet (piece_commentaires)', sql: (p) => `insert into piece_commentaires (dossier_id, piece_id, auteur_id, origine, texte) values ('${A}', '${PIECE_CABINET_A}', '${COMPTE[p]}', 'client', 'Précision') returning 1;`, attendu: (p) => a(p, 'dossier') },
  { cle: 'precision-sa-piece', quoi: 'une précision sur sa propre pièce', sql: (p) => `insert into piece_commentaires (dossier_id, piece_id, auteur_id, origine, texte) values ('${A}', '${PIECE[p]}', '${COMPTE[p]}', 'client', 'Précision') returning 1;`, attendu: () => true },
  { cle: 'precision-origine-cabinet', quoi: 'une précision sous l’origine « cabinet »', sql: (p) => `insert into piece_commentaires (dossier_id, piece_id, auteur_id, origine, texte) values ('${A}', '${PIECE[p]}', '${COMPTE[p]}', 'cabinet', 'Précision') returning 1;`, attendu: () => false },
  { cle: 'relancer', quoi: 'relancer_demande', sql: () => `select relancer_demande('${DEMANDE_A}');`, attendu: () => false },
  { cle: 'clore', quoi: 'clore_demande', sql: () => `select clore_demande('${DEMANDE_A}', 'x');`, attendu: () => false },
  { cle: 'ouvrir-demande', quoi: 'ouvrir_demande', sql: () => `select ouvrir_demande('${A}', 'x', null, null, 'texte');`, attendu: () => false },
  { cle: 'retirer-document', quoi: 'retirer_document_du_cabinet', sql: () => `select retirer_document_du_cabinet('${DOC_A}');`, attendu: () => false },
  { cle: 'retirer-situation', quoi: 'retirer_situation', sql: () => `select retirer_situation('${SITUATION_A}');`, attendu: () => false },
  { cle: 'retirer-prevision', quoi: 'retirer_prevision', sql: () => `select retirer_prevision('${PREVISION_A}');`, attendu: () => false },
  { cle: 'publier-prevision', quoi: 'publier_prevision', sql: () => `select publier_prevision('${A}', '{}'::jsonb, null);`, attendu: () => false },
  { cle: 'publier-situation', quoi: 'publier_situation', sql: () => `select publier_situation('${A}', '${ARRETEE_DE_LA_SITUATION}', '{}'::jsonb, null);`, attendu: () => false },
  { cle: 'objet-documents-cabinet-depot', quoi: 'un objet déposé au seau documents-cabinet', sql: () => `insert into storage.objects (bucket_id, name) values ('documents-cabinet', '${A}/${uuid('009', 1)}/${hex('a')}.pdf') returning 1;`, attendu: () => false },
]
// Une insertion directe : une policy d'INSERT (ou ALL) ouverte au client, hors de la restauration (`is_super_admin()` seul), lue au
// catalogue — une insertion d'essai sans ses colonnes obligatoires buterait sur NOT NULL et passerait pour refusée.
for (const t of ['documents_cabinet', 'demandes_cabinet', 'demandes_reponses', 'notes_de_frais', 'lectures_documents', 'situations_publiees',
  'previsions_publiees', 'paiements_declares', 'devis', 'relances_demandes', 'lettres_de_mission', 'devis_factures']) {
  const ouvertes = requete(`select coalesce(string_agg(policyname, ', '), '') from pg_policies where schemaname = 'public' and tablename = '${t}'
    and cmd in ('INSERT', 'ALL') and permissive = 'PERMISSIVE' and ('authenticated' = any(roles) or 'public' = any(roles))
    and coalesce(with_check, qual, '') !~ '^\\(?is_super_admin\\(\\)\\)?$' and coalesce(with_check, qual, '') !~* '^\\(?admin_du_dossier\\(dossier_id\\)\\)?$'`)
  noter(`insert-${t}`, `une policy d’insertion directe de ${t} ouverte au client`, 'catalogue', ouvertes !== '', false, ouvertes || 'aucune')
}
for (const p of PROFILS) for (const e of ECRITURES) {
  const r = sous(COMPTE[p], `begin;\n${e.sql(p)}\nrollback;`)
  // Une insertion de ligne entière passe ou non ; une fonction sondée sous une valeur refusée passe l'accès sauf en 42501.
  noter(`ecrit-${e.cle}`, `écrit ${e.quoi}`, p, /^insert /.test(e.sql(p)) ? r.ok : accesPasse(r), e.attendu(p), dit(r))
}
// Une mise à jour ou une suppression directe que la RLS refuse rend ZÉRO ligne sans erreur : compter les lignes touchées.
for (const p of PROFILS) for (const [t, filtre] of [['documents_cabinet', `id = '${DOC_A}'`], ['demandes_cabinet', `id = '${DEMANDE_A}'`], ['notes_de_frais', `id = '${VERS(NOTE_FRAIS)}'`],
  ['situations_publiees', `id = '${SITUATION_A}'`], ['previsions_publiees', `id = '${PREVISION_A}'`], ['devis', `id = '${DEVIS_A}'`], ['piece_commentaires', `piece_id = '${PIECE_CABINET_A}'`]] as const) {
  const r = sous(COMPTE[p], `begin;\nwith u as (update ${t} set dossier_id = dossier_id where ${filtre} returning 1), d as (delete from ${t} where ${filtre} and false returning 1) select (select count(*) from u);\nrollback;`)
  // Une garde qui lève sur la mise à jour dit qu'une policy l'a laissée passer jusqu'à elle : comptée ouverte.
  const touchees = r.ok ? Number(r.sortie) : r.code === '42501' ? 0 : 1
  noter(`maj-${t}`, `met à jour ${t} en direct`, p, touchees > 0, false, r.ok ? `${touchees} ligne(s)` : dit(r))
  const s = sous(COMPTE[p], `begin;\nwith d as (delete from ${t} where ${filtre} returning 1) select count(*) from d;\nrollback;`)
  noter(`suppr-${t}`, `supprime ${t} en direct`, p, s.ok ? Number(s.sortie) > 0 : s.code !== '42501', false, s.ok ? `${s.sortie} ligne(s)` : dit(s))
}

// « Mes demandes » ne rend pas d'état : lues, ses demandes sont lues en entier et non vides (la route ne s'offre pas sans « Dossier »).
const etatDesDemandes = (m: Awaited<ReturnType<typeof lireMesDemandes>>) => (m.demandes.complete && m.demandes.lignes.length > 0 ? 'lues' : `vide (${m.demandes.motif ?? 'zéro ligne'})`)
// ── 5. Les lectures des ÉCRANS (src/lib), accès par accès : l'état rendu contre la case ────────────────────────────────────
for (const p of PROFILS) {
  brancherLaPoche(adresse, COMPTE[p])
  const etats: [string, string, boolean][] = [
    ['ecran-mes-documents', (await lireMesDocuments(A)).etat, a(p, 'documents')],
    ['ecran-mes-demandes', etatDesDemandes(await lireMesDemandes(A, COMPTE[p])), a(p, 'dossier')],
    ['ecran-mes-notes', (await lireMesNotesDeFrais(A, COMPTE[p])).etat, a(p, 'frais') || a(p, 'achats')],
    ['ecran-mes-achats', (await lireMesAchats(A, COMPTE[p])).etat, a(p, 'achats')],
    ['ecran-mes-comptes', (await lireLesSituationsDuClient(A)).etat, a(p, 'comptes')],
    ['ecran-ma-prevision', (await lireLaPrevisionDuClient(A)).etat, a(p, 'banque')],
    ['ecran-mes-lettres', (await lireLesLettresDuClient(A)).etat, a(p, 'documents')],
  ]
  for (const [cle, etat, attendu] of etats) noter(cle, `écran ${cle.slice(6)}`, p, /^lue?s?$/.test(etat), attendu, etat)
  // « Mon échéancier » et sa carte de l'accueil ne se montent que sous « Dossier » (ROUTES_DU_DOSSIER_ENTIER, `dossierEntier`) :
  // sans lui, la lecture rend « lu » et zéro cotisation — vide en silence, ce qu'aucun écran n'affiche.
  const ech = await lireLEcheancierDuClient(A, a(p, 'banque'))
  noter('ecran-mon-echeancier', 'écran mon-échéancier (la route sous « Dossier »)', p, ech.etat === 'lu' && ech.cotisations.length > 0, a(p, 'dossier'), `${ech.etat}${ech.etat === 'lu' ? `, ${ech.cotisations.length} cotisation(s), montants ${ech.montants ? 'oui' : 'non'}` : ''}`)
}

// ── 6. Deux sociétés d'un même client : `tout` (A : tout ; B : « Notes de frais » et « Documents »), `voisin` (B : « Dossier », « Achats ») ─
{
  const X = COMPTE.tout
  const L = (cle: string, quoi: string, sql: string, attendu: boolean, qui = X) => { const k = compter(qui, sql); noter(`b-${cle}`, quoi, qui === X ? 'tout' : 'voisin', k > 0, attendu, `${k} ligne(s)`) }
  L('demandes', 'B : demandes_cabinet sans « Dossier » dans B', `select 1 from demandes_cabinet where dossier_id = '${B}'`, false)
  L('documents', 'B : documents_cabinet sous « Documents » dans B', `select 1 from documents_cabinet where dossier_id = '${B}'`, true)
  L('piece-cabinet', 'B : la pièce du cabinet sans « Dossier » dans B', `select 1 from pieces where id = '${PIECE_CABINET_B}'`, false)
  L('situations', 'B : situations_publiees (celle de A ne passe pas)', `select 1 from situations_publiees where dossier_id = '${B}'`, false)
  L('previsions', 'B : previsions_publiees sans « Banque » dans B', `select 1 from previsions_publiees where dossier_id = '${B}'`, false)
  L('lettres', 'B : lettres_de_mission_du_client(B) ne rend pas la lettre de A', `select jsonb_array_elements(lettres_de_mission_du_client('${B}')->'lettres')`, false)
  L('note-voisin', 'B : `voisin` (« Achats ») lit la note soumise de `tout`', `select 1 from notes_de_frais where id = '${VERS(NOTE_TOUT_B)}'`, true, COMPTE.voisin)
  L('note-a-depuis-b', 'B : `voisin` ne lit aucune note de A', `select 1 from notes_de_frais where dossier_id = '${A}'`, false, COMPTE.voisin)
  L('documents-a', 'A : `voisin` ne lit aucun document de A', `select 1 from documents_cabinet where dossier_id = '${A}'`, false, COMPTE.voisin)
  L('objet-a', 'A : `voisin` ne lit pas l’objet du document de A', `select 1 from storage.objects where bucket_id = 'documents-cabinet' and name = '${objetDu(DOC_A)}'`, false, COMPTE.voisin)
  const droits = sous(X, `select droits_sur_le_dossier('${B}')::text;`)
  const d = droits.ok ? JSON.parse(droits.sortie) as Record<string, boolean> : {}
  noter('b-droits', 'B : droits_sur_le_dossier(B) rend les cases de B, pas celles de A', 'tout', d.frais === true && d.documents === true && !d.dossier && !d.ventes && !d.achats && !d.banque, true, droits.ok ? droits.sortie : dit(droits))
  const nomDe = (qui: string) => Object.entries(COMPTE).find(([, c]) => c === qui)?.[0] ?? qui
  const E = (cle: string, quoi: string, sql: string, attendu: boolean, qui = X) => {
    const r = sous(qui, `begin;\n${sql}\nrollback;`)
    noter(`x-${cle}`, quoi, nomDe(qui), r.ok, attendu, dit(r))
  }
  E('repondre-a-piece-b', 'répondre à une demande de A en citant sa pièce de B', `select (repondre_a_la_demande('${DEMANDE_A}', null, '${PIECE_TOUT_B_APRES}', null)).id;`, false)
  E('repondre-b', 'répondre à une demande de B sans « Dossier » dans B', `select (repondre_a_la_demande('${DEMANDE_B}', 'x', null, null)).id;`, false)
  E('note-b-justif-a', 'une note de B qui cite sa pièce de A', `select (enregistrer_note_de_frais('${B}', null, null, '${AN}-01-08', 'repas', 'x', 10, null, null, '${PIECE_APRES.tout}', null, null, null, null, null)).id;`, false)
  E('note-a-justif-b', 'une note de A qui cite sa pièce de B', `select (enregistrer_note_de_frais('${A}', null, null, '${AN}-01-08', 'repas', 'x', 10, null, null, '${PIECE_TOUT_B_APRES}', null, null, null, null, null)).id;`, false)
  E('precision-a-piece-b', 'une précision de A sur une pièce de B', `insert into piece_commentaires (dossier_id, piece_id, auteur_id, origine, texte) values ('${A}', '${PIECE_TOUT_B}', '${X}', 'client', 'x') returning 1;`, false)
  E('precision-b-piece-b-sans-dossier', 'une précision de B sur sa pièce de B (sans « Dossier » dans B)', `insert into piece_commentaires (dossier_id, piece_id, auteur_id, origine, texte) values ('${B}', '${PIECE_TOUT_B}', '${X}', 'client', 'x') returning 1;`, true)
  E('piece-a-chemin-b', 'une pièce de A sur un objet de B', `insert into storage.objects (bucket_id, name, owner, owner_id) values ('pieces', '${B}/${Date.now()}-${'f'.repeat(32)}.pdf', '${X}', '${X}');
    insert into pieces (dossier_id, uploaded_by, source, storage_path, nom_fichier, storage_hash, type_piece, statut) values ('${A}', '${X}', 'upload', '${B}/${Date.now()}-${'f'.repeat(32)}.pdf', 'x.pdf', '${hex('f')}', 'achat', 'a_valider') returning 1;`, false)
  E('declarer-b', 'déclarer un paiement d’une pièce du cabinet de B sans « Achats » dans B', `select (declarer_paiement_piece('${PIECE_CABINET_B}', '${PAIEMENT_DECLARE}', 'carte', 5)).id;`, false)
  E('approuver-sa-note-b', 'approuver sa propre note de B sans « Achats » dans B', `select (approuver_note_de_frais('${VERS(NOTE_TOUT_B)}', ${'id' in NOTE_TOUT_B ? NOTE_TOUT_B.version : 0})).id;`, false)
  E('marquer-b', 'marquer lu le document de B sous « Documents » dans B', `select (marquer_document_lu('${DOC_B}')).id;`, true)
  E('marquer-b-par-documents-de-a', 'marquer lu le document de B par l’accès « Documents » de A seul', `select (marquer_document_lu('${DOC_B}')).id;`, false, COMPTE.documents)
  E('voisin-approuve-a', '`voisin` (« Achats » de B) approuve la note de A', `select (approuver_note_de_frais('${VERS(NOTE_FRAIS)}', ${'id' in NOTE_FRAIS ? NOTE_FRAIS.version : 0})).id;`, false, COMPTE.voisin)
  E('voisin-declare-a', '`voisin` déclare un paiement d’une pièce de A', `select (declarer_paiement_piece('${PIECE_CABINET_A}', '${PAIEMENT_DECLARE}', 'carte', 5)).id;`, false, COMPTE.voisin)
  // Les lectures des écrans de B sous la session de `tout` : ce que l'écran de la société affichée rend.
  brancherLaPoche(adresse, X)
  const docsB = await lireMesDocuments(B)
  noter('b-ecran-documents', 'B : « Mes documents » rend le document de B seul', 'tout', docsB.etat === 'lus' && docsB.documents.lignes.every((x) => x.dossier_id === B) && docsB.documents.lignes.length === 1, true, docsB.etat === 'lus' ? `${docsB.documents.lignes.length} document(s)` : docsB.etat)
  const notesB = await lireMesNotesDeFrais(B, X)
  noter('b-ecran-notes', 'B : « Notes de frais » rend la note de B seule', 'tout', notesB.etat === 'lues' && notesB.lesNotes.lignes.length === 1 && notesB.lesNotes.lignes[0].dossier_id === B, true, notesB.etat === 'lues' ? `${notesB.lesNotes.lignes.length} note(s)` : notesB.etat)
  const lettresB = await lireLesLettresDuClient(B)
  noter('b-ecran-lettres', 'B : « Mes lettres » ne rend pas la lettre de A', 'tout', lettresB.etat === 'lue' && lettresB.lettres.length === 0, true, lettresB.etat === 'lue' ? `${lettresB.lettres.length} lettre(s)` : lettresB.etat)
}

// ── 7. Les demandes : ce que « Mes demandes » propose de citer, contre ce que la base accepte ───────────────────────────────
{
  brancherLaPoche(adresse, COMPTE.tout)
  const md = await lireMesDemandes(A, COMPTE.tout)
  exiger(md.demandes.complete && md.pieces.complete && md.documentsDivers.complete && md.reponses.complete, 'lireMesDemandes lue en partie')
  const demande = md.demandes.lignes.find((x) => x.id === DEMANDE_A)!
  const citables = depotsCitables(demande, md.pieces.lignes, md.documentsDivers.lignes, md.reponses.lignes, COMPTE.tout)
  const ids = new Set(citables.map((c) => c.id))
  noter('demande-citables-cabinet', 'Mes demandes : l’écran propose un document déposé par le cabinet après l’ouverture', 'tout', ids.has(DOC_APRES_DU_CABINET), true, `${citables.length} citable(s)`)
  noter('demande-citables-voisin', 'Mes demandes : l’écran propose un document déposé par un autre accès', 'tout', ids.has(DOC_APRES_DU_VOISIN), true, `${citables.length} citable(s)`)
  noter('demande-citables-piece-voisin', 'Mes demandes : l’écran ne propose pas la pièce d’un autre accès', 'tout', ids.has(PIECE_APRES.dossier), false, `${citables.length} citable(s)`)
  const r = sous(COMPTE.tout, `begin;\nselect (repondre_a_la_demande('${DEMANDE_A}', null, null, '${DOC_APRES_DU_VOISIN}')).id;\nrollback;`)
  noter('demande-base-document-voisin', 'repondre_a_la_demande accepte le document d’un autre accès (comme l’écran)', 'tout', r.ok, true, dit(r))
  const rp = sous(COMPTE.tout, `begin;\nselect (repondre_a_la_demande('${DEMANDE_A}', null, '${PIECE_APRES.dossier}', null)).id;\nrollback;`)
  noter('demande-base-piece-voisin', 'repondre_a_la_demande refuse la pièce d’un autre accès (comme l’écran)', 'tout', rp.ok, false, dit(rp))
}

// ── 8. Les gestes du cabinet et ce que le client en voit ────────────────────────────────────────────────────────────────
{
  // Clore une demande : le client ne répond plus, et « Mes demandes » la dit close.
  const c = sous(CHEF, `select (clore_demande('${DEMANDE_A_CLOSE}', 'sans_objet')).id;`)
  exiger(c.ok, `clore_demande (${dit(c)})`)
  const r = sous(COMPTE.tout, `begin;\nselect (repondre_a_la_demande('${DEMANDE_A_CLOSE}', 'trop tard', null, null)).id;\nrollback;`)
  noter('g-repondre-close', 'répondre à une demande close', 'tout', r.ok, false, dit(r))
  brancherLaPoche(adresse, COMPTE.tout)
  const md = await lireMesDemandes(A, COMPTE.tout)
  const close = md.demandes.lignes.find((x) => x.id === DEMANDE_A_CLOSE)
  noter('g-demande-dite-close', 'Mes demandes : la demande close se lit close', 'tout', close?.close_le != null, true, close ? `close_le ${close.close_le}` : 'absente')
  // Retirer un document : ni la ligne, ni l'objet, ni la marque de lecture.
  const ret = sous(CHEF, `select (retirer_document_du_cabinet('${DOC_A_RETIRE}')).id;`)
  exiger(ret.ok, `retirer_document_du_cabinet (${dit(ret)})`)
  for (const p of ['documents', 'tout']) {
    noter('g-document-retire-ligne', 'lit un document retiré', p, compter(COMPTE[p], `select 1 from documents_cabinet where id = '${DOC_A_RETIRE}'`) > 0, false, 'documents_cabinet')
    noter('g-document-retire-objet', 'lit l’objet d’un document retiré', p, compter(COMPTE[p], `select 1 from storage.objects where bucket_id = 'documents-cabinet' and name = '${objetDu(DOC_A_RETIRE)}'`) > 0, false, 'storage.objects')
    const m = sous(COMPTE[p], `begin;\nselect (marquer_document_lu('${DOC_A_RETIRE}')).id;\nrollback;`)
    noter('g-document-retire-marque', 'marque lu un document retiré', p, m.ok, false, dit(m))
  }
  // Retirer la situation et la prévision : le client « Comptes » et « Banque » n'en lisent plus rien d'en cours.
  const rs = sous(CHEF, `select (retirer_situation('${SITUATION_A}')).id;`)
  const rv = sous(CHEF, `select (retirer_prevision('${PREVISION_A}')).id;`)
  exiger(rs.ok && rv.ok, `retirer_situation / retirer_prevision (${dit(rs)} ; ${dit(rv)})`)
  brancherLaPoche(adresse, COMPTE.comptes)
  const s = await lireLesSituationsDuClient(A)
  const encours = s.etat === 'lue' ? situationsEnCours(s.situations.lignes).length : -1
  noter('g-situation-retiree', 'Mes comptes : une situation retirée reste en cours', 'comptes', encours > 0, false, `${s.etat}, ${encours} en cours ; lignes brutes ${compter(COMPTE.comptes, `select 1 from situations_publiees where dossier_id = '${A}'`)}`)
  brancherLaPoche(adresse, COMPTE.banque)
  const pv = await lireLaPrevisionDuClient(A)
  const pvEnCours = pv.etat === 'lue' ? previsionsEnCours(pv.previsions.lignes).length : -1
  noter('g-prevision-retiree', 'Ma trésorerie : une prévision retirée reste en cours', 'banque', pvEnCours > 0, false, `${pv.etat}, ${pvEnCours} en cours`)
  // La note de frais : le cabinet refuse (le justificatif se libère et se cite de nouveau), puis une seconde est approuvée et remboursée.
  brancherLaPoche(adresse, CHEF)
  const nf = NOTE_FRAIS as { id: string; version: number }
  const ref = await poche.rpc('refuser_note_de_frais', { p_note_id: nf.id, p_version_lue: nf.version, p_motif: 'Le ticket ne se lit pas' })
  noter('g-refus', 'le cabinet refuse la note', 'frais', ref.error === null, true, ref.error ? `${ref.error.code} ${ref.error.message}` : 'refusée')
  const reprise = await noteDe('frais', A, PIECE.frais, true, 'Repas fictif repris')
  noter('g-justificatif-libere', 'le justificatif d’une note refusée se cite de nouveau', 'frais', 'id' in reprise, true, 'id' in reprise ? 'nouvelle note soumise' : reprise.refus)
  if ('id' in reprise) {
    brancherLaPoche(adresse, COMPTE.achats)
    const ap = await poche.rpc('approuver_note_de_frais', { p_note_id: reprise.id, p_version_lue: reprise.version })
    noter('g-approuve-par-achats', '« Achats » approuve la note d’un autre accès', 'achats', ap.error === null, true, ap.error ? `${ap.error.code} ${ap.error.message}` : 'approuvée')
    const v = ap.data as { version: number } | null
    brancherLaPoche(adresse, CHEF)
    const rb = v ? await poche.rpc('rembourser_note_de_frais', { p_note_id: reprise.id, p_version_lue: v.version, p_date: AUJOURDHUI, p_moyen: 'virement' }) : { error: { code: '?', message: 'pas approuvée' } }
    noter('g-rembourse', 'le cabinet déclare le remboursement', 'frais', rb.error === null, true, rb.error ? `${rb.error.code} ${rb.error.message}` : 'remboursée')
    brancherLaPoche(adresse, COMPTE.frais)
    const mes = await lireMesNotesDeFrais(A, COMPTE.frais)
    const etat = mes.etat === 'lues' ? mes.lesNotes.lignes.find((x) => x.id === reprise.id)?.etat : mes.etat
    noter('g-note-remboursee-lue', 'Notes de frais : l’auteur lit sa note remboursée', 'frais', etat === 'remboursee', true, String(etat))
  }
  // Le devis : le client « Ventes » répond par l'écriture de l'écran ; un second accord se refuse.
  brancherLaPoche(adresse, COMPTE.ventes)
  let ok = true; let msg = 'accepté'
  try { await deciderDevis(A, DEVIS_A, 'acceptee', AUJOURDHUI, false) } catch (e) { ok = false; msg = (e as Error).message }
  noter('g-devis-accepte', 'Mes ventes : accepter le devis (deciderDevis)', 'ventes', ok, true, msg)
  brancherLaPoche(adresse, COMPTE.frais)
  ok = true; msg = 'accepté'
  try { await deciderDevis(A, DEVIS_A, 'refusee', AUJOURDHUI, false) } catch (e) { ok = false; msg = (e as Error).message }
  noter('g-devis-sans-ventes', 'répondre au devis sans « Ventes »', 'frais', ok, false, msg)
  // Le fil de précisions : l'écriture de l'écran (ajouterCommentaire), sur sa pièce et sur une pièce du cabinet.
  for (const p of ['nu', 'dossier'] as const) {
    brancherLaPoche(adresse, COMPTE[p])
    const sur = await ajouterCommentaire({ dossierId: A, cible: { type: 'piece', id: PIECE_CABINET_A }, texte: `Précision de ${p}`, estCabinet: false, dejaLus: [] })
    noter('g-precision-piece-cabinet', 'Mes pièces : une précision sur la pièce du cabinet (ajouterCommentaire)', p, sur.ok, a(p, 'dossier'), sur.ok ? 'écrite' : sur.message)
    const sienne = await ajouterCommentaire({ dossierId: A, cible: { type: 'piece', id: PIECE[p] }, texte: `Précision de ${p}`, estCabinet: false, dejaLus: [] })
    noter('g-precision-sa-piece', 'Mes pièces : une précision sur sa pièce (ajouterCommentaire)', p, sienne.ok, true, sienne.ok ? 'écrite' : sienne.message)
  }
}

// ── Le bilan ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const compte = (v: Verdict) => lignes.filter((l) => l.verdict === v).length
console.log(`\n${lignes.length} sondes : ${compte('PASSE')} ouvertes à juste titre, ${compte('FERMÉ')} fermées à juste titre, ${compte('DÉFAUT')} défaut(s), ${compte('CONNU')} écart(s) connu(s)`)
const parCle = new Map<string, number>()
for (const l of lignes.filter((x) => x.verdict === 'DÉFAUT')) parCle.set(l.cle, (parCle.get(l.cle) ?? 0) + 1)
for (const [cle, k] of parCle) console.log(`  DÉFAUT ${cle} : ${k} accès`)
if (echecs.length > 0) { console.error(`espaceClientEnBase : ${echecs.length} défaut(s) non attendu(s) : ${echecs.join(', ')}`); process.exit(1) }
