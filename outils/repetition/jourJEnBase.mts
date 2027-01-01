// LE JOUR J, EN BASE (25/12/2026) — docs/jour-j-premier-dossier-reel.md rejoué pas à pas sur une RÉPLIQUE, dans SON ordre, pour
// savoir s'il est exact et complet : ce que la veille et le jour même demandent à la base, par les chemins de l'application.
//
// Mode d'emploi, depuis la racine du dépôt, sur une base copiée de la réplique (jamais `postgres`) :
//
//     createdb -T mere -O proprietaire jourj      (sous l'utilisateur postgres, sur une COPIE de réplique à 352)
//     node outils/repetition/lancer.mjs --jour-j postgresql://postgres@127.0.0.1:<port>/jourj [--deja-appliquees] [--preparees-seules] [--avec-les-passes] [--sorties=<dossier>] [--horloge=AAAA-MM-JJ]
//
// `--horloge=AAAA-MM-JJ` (25/12/2026) relance TOUT sous libfaketime (paquet `faketime`) : le serveur de la réplique redémarré par
// `pg_ctl restart` sous l'horloge (son répertoire, son port et son binaire lus en base ; le journal du serveur dans `horloge.log` de
// son répertoire), l'outil et ses passes relancés sous la même, le jour de Paris des deux confronté avant tout geste ; à la fin, le
// serveur redémarré sur l'horloge de la machine. La veille du premier dossier réel (mi-janvier 2027) se joue ainsi sous son propre
// jour ; l'étape 12o de `--second-compte` (l'année en OFX enchaînés, jusqu'au fichier de janvier daté du 15) ne se joue qu'à partir
// du 16/01 de l'année qui suit : sous une horloge d'avant, l'outil le dit sous l'étape de la passe, en AUTREMENT.
//
// Ce qui est joué, étape par étape du document (chaque étape rend « COMME ÉCRITE », « AUTREMENT » ou « IMPOSSIBLE ») :
//   1.1  les préparées dans l'ordre des puces du § 1.1, qui est celui de la chaîne, chacune dans une transaction sous le
//        propriétaire, avec sa ligne d'historique, comme `apply_migration` (la session) ou le collage (le cabinet), selon le § 6,
//        point 1 ; l'ordre et les mains confrontés entre les deux sections et à `ordre_de_la_chaine`
//        (outils/preparees/tableau.json) ; le bloc A. Les redéploiements des Edge Functions et les drapeaux levés ne se jouent pas
//        ici (chaque préparée le dit sous sa ligne) : l'application tourne telle que le dépôt l'écrit (drapeaux baissés), l'état
//        d'entre deux commits du jour J. UNE EXCEPTION : la 131 en base retient la validation sans le geste qui écrit le paiement,
//        la passe `--second-compte`, qui valide 2025, tourne donc avec `PAIEMENT_DE_LA_DETTE_REPRISE_PREVU` levé. `--deja-appliquees` saute
//        l'application.
//   1.3, 1.4  les blocs B et C, tels qu'écrits (la réplique n'a ni le client d'essai sur `test` ni de facteur vérifié).
//   2    les deux dossiers d'essai à supprimer, rejoués : « deltasoins 10 » (vide, créé comme « Nouveau dossier »), et le dossier
//        fictif de démonstration (la sauvegarde de src/test/dossierDeDemonstration.ts restaurée par restaurerSauvegarde, comme le
//        16/11/2026) ; « Démonstration » collé (outils/demonstration/demonstration.sql) ; le bloc D ; pour chacun, la sauvegarde
//        téléchargée et attestée (exporterDossier, attesterLaSauvegarde), la copie des fichiers du cabinet (copierLesFichiersDuCabinet,
//        les fichiers manquants comptés) et son manifeste rechargé (attesterLaCopie), le rappel de la confirmation, puis la
//        suppression par la zone dangereuse (supprimerDossierDefinitivement, sous le chef).
//   4.1  le dossier réel par « Nouveau dossier » (l'insertion de DossiersList.tsx, la première année tenue à 2025), le statut de TVA
//        (la mise à jour de StatutTvaCard), deux comptes bancaires par la fiche (jugerLaCreation, creerLeCompte : le second au 512
//        propre, l'année que la fiche propose), les paramètres des cotisations ; le bloc E.
//   4.2  l'accès du praticien par la VRAIE source de create-client-access (le harnais des Edge Functions, le service d'authentification
//        simulé sur auth.users, comme fonctionsEnBase.mts), puis ses cases par `changer_droits_acces` comme l'onglet Accès ; le bloc F.
//   8    les blocs G et H.
// `--avec-les-passes` enchaîne ensuite, sur la MÊME base (depuis le 25/12/2026, --praticien tire ses dates du jour de Paris et
// --fonctions colle sa « Démonstration » à côté de celle du jour J), les passes qui jouent l'année (enBase.mts --second-compte, puis
// --praticien et --fonctions, celle-ci sous `--attendus=dc-final`, le défaut établi que la 101 corrige, seulement quand elle n'est
// pas en base) et dit leur code de sortie : les gestes de l'année que le document suppose (pièces, relevés OFX et
// CSV, rapprochement, cotisations, caisse, « Générer », validation de 2025, 2035 et contre-calcul, FEC jugé, sauvegarde) y sont joués
// dans leurs propres dossiers, sur la base où les préparées du jour J sont posées.
// Le récit : HISTORIQUE.md, « LE JOUR J REJOUÉ EN BASE ».
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import JSZip from 'jszip'
import { brancherLaPoche, clientDePoche, supabase as poche, type SessionDePoche } from './postgrestDePoche.mts'
import { chargerFonction, CLE_PUBLIABLE, CLE_SECRETE, nouveauMonde, URL_PROJET, type Monde } from '../../src/test/fonctionsEdge'
import { REGLE_D_UN_PROJET_NEUF, jugementDuService } from '../../src/test/regleDuService'
import { AuthApiError, AuthWeakPasswordError } from '@supabase/supabase-js'
import { sauvegardeDeDemonstration, DOSSIER_DE_DEMONSTRATION } from '../../src/test/dossierDeDemonstration'
import { exporterDossier, restaurerSauvegarde } from '../../src/lib/sauvegardeDonnees'
import { attesterLaSauvegarde } from '../../src/lib/sauvegardesTelechargees'
import { attesterLaCopie, copierLesFichiersDuCabinet, lireLesCopiesDuCabinet } from '../../src/lib/copieDesFichiersLecture'
import { NOM_DU_MANIFESTE } from '../../src/lib/copieDesFichiers'
import { rappelDeLaCopieAvantLaSuppression } from '../../src/lib/avantLaSuppression'
import { supprimerDossierDefinitivement } from '../../src/lib/suppressionDossier'
import { creerLeCompte, lireLaFiche } from '../../src/lib/ficheDesComptesBancairesLecture'
import { comptesDesRolesDuPlan, jugerLaCreation, saisieNeuve } from '../../src/lib/ficheDesComptesBancaires'
import { demandeDeChangement } from '../../src/lib/droitsAcces'
import { parametresDeLEnregistrement } from '../../src/lib/parametresDesCotisations'
import { PLAN } from '../../src/test/repetitionTiree'

const adresse = process.argv.find((a) => a.startsWith('postgresql://'))
if (!adresse || /\/postgres(\?|$)/.test(adresse)) throw new Error('jourJEnBase : une réplique, jamais une base `postgres`')
const dejaAppliquees = process.argv.includes('--deja-appliquees')
const RACINE = new URL('../../', import.meta.url).pathname

// ── `--horloge=AAAA-MM-JJ` : le serveur et l'outil relancés sous libfaketime ─────────────────────────────────────────────────
const HORLOGE = process.argv.find((a) => a.startsWith('--horloge='))?.slice(10)
const LIBFAKETIME = '/usr/lib/x86_64-linux-gnu/faketime/libfaketimeMT.so.1'
if (HORLOGE !== undefined) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(HORLOGE)) throw new Error(`jourJEnBase : --horloge attend AAAA-MM-JJ, reçu « ${HORLOGE} »`)
  if (!existsSync(LIBFAKETIME)) throw new Error(`jourJEnBase : libfaketime absente (${LIBFAKETIME}) ; le paquet \`faketime\``)
  const lire = (sql: string) => {
    const r = spawnSync('psql', [adresse, '-X', '-At', '-c', sql], { encoding: 'utf8' })
    if (r.status !== 0) throw new Error(`jourJEnBase : ${sql} : ${r.stderr}`)
    return r.stdout.trim()
  }
  const repertoire = lire('show data_directory')
  const pgCtl = `${lire("select setting from pg_config where name = 'BINDIR'")}/pg_ctl`
  const proprietaire = spawnSync('stat', ['-c', '%U', repertoire], { encoding: 'utf8' }).stdout.trim()
  // Le serveur redémarre avec les options de son démarrage (postmaster.opts), sous l'horloge donnée ou celle de la machine.
  const redemarrer = (sous: string | null) => {
    const env = sous === null ? [] : [`LD_PRELOAD=${LIBFAKETIME}`, `FAKETIME=@${sous} 10:00:00`]
    const commande = ['env', ...(sous === null ? ['-u', 'LD_PRELOAD', '-u', 'FAKETIME'] : []), ...env, pgCtl, '-D', repertoire, '-l', `${repertoire}/horloge.log`, '-m', 'fast', '-w', 'restart']
    const r = process.getuid?.() === 0 && proprietaire !== 'root'
      ? spawnSync('runuser', ['-u', proprietaire, '--', ...commande], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
      : spawnSync(commande[0], commande.slice(1), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    if (r.status !== 0) throw new Error(`jourJEnBase : le serveur ne redémarre pas (${r.stderr.trim().slice(0, 300)})`)
  }
  redemarrer(HORLOGE)
  const jourDeLaBase = lire(`select (now() at time zone 'Europe/Paris')::date::text`)
  if (jourDeLaBase !== HORLOGE) { redemarrer(null); throw new Error(`jourJEnBase : sous --horloge=${HORLOGE}, la base lit le ${jourDeLaBase}`) }
  console.log(`horloge : le serveur (${repertoire}) redémarré sous le ${HORLOGE}, l’outil relancé sous la même`)
  const r = spawnSync('node', [`${RACINE}outils/repetition/lancer.mjs`, ...process.argv.slice(2).filter((a) => !a.startsWith('--horloge='))], {
    cwd: RACINE, stdio: 'inherit', env: { ...process.env, LD_PRELOAD: LIBFAKETIME, FAKETIME: `@${HORLOGE} 10:00:00` },
  })
  redemarrer(null)
  console.log(`horloge : le serveur redémarré sur l’horloge de la machine (${lire(`select (now() at time zone 'Europe/Paris')::date::text`)})`)
  process.exit(r.status ?? 1)
}

function psql(script: string): { sortie: string; erreurs: string; code: number } {
  const r = spawnSync('psql', [adresse!, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'], { input: script, encoding: 'utf8', maxBuffer: 1 << 28 })
  return { sortie: r.stdout, erreurs: r.stderr, code: r.status ?? -1 }
}
function requete(sql: string): string {
  const r = psql(sql)
  if (r.code !== 0) throw new Error(`Requête refusée : ${r.erreurs}\n${sql.slice(0, 400)}`)
  return r.sortie.trim()
}
const lit = (s: string) => `'${s.replaceAll("'", "''")}'`

// ── Le compte rendu ─────────────────────────────────────────────────────────────────────────────────────────────────
type Issue = 'COMME ÉCRITE' | 'AUTREMENT' | 'IMPOSSIBLE'
const etapes: { etape: string; issue: Issue; preuve: string }[] = []
function etape(e: string, issue: Issue, preuve: string) {
  etapes.push({ etape: e, issue, preuve })
  console.log(`${issue.padEnd(13)} ${e} — ${preuve}`)
}
function bloc(nom: string, sql: string): string {
  const r = psql(sql)
  const rendu = r.code === 0 ? r.sortie.trim().replaceAll('\n', ' ; ') : `REFUSÉ : ${r.erreurs.trim().split('\n')[0]}`
  console.log(`  bloc ${nom} : ${rendu}`)
  return rendu
}
/** Un bloc SQL du document, lu tel qu'il y est écrit (la lettre en commentaire de tête), l'identifiant à remplacer posé. */
const DOCUMENT = readFileSync(`${RACINE}docs/jour-j-premier-dossier-reel.md`, 'utf8')
function blocDuDocument(lettre: string, dossierReel: string | null = null): string {
  const debut = DOCUMENT.indexOf(`-- ${lettre}. `)
  if (debut < 0) throw new Error(`jourJEnBase : le bloc ${lettre} n'est plus dans le document`)
  const lignes: string[] = []
  for (const l of DOCUMENT.slice(debut).split('\n').slice(1)) {
    if (l.startsWith('-- ') || l.startsWith('```')) break
    lignes.push(l)
  }
  const sql = lignes.join('\n')
  return dossierReel === null ? sql : sql.replaceAll('<identifiant du dossier réel>', dossierReel)
}

// ── La réplique, en superutilisateur : le cabinet et le chef de `test` (le chef est aussi super-administrateur, comme en production) ──
const TEST = '001c7ed7-c23b-4590-901e-693489f8af24'
const CABINET = requete(`select cabinet_id from dossiers where id = '${TEST}'`)
const CHEF = requete(`select user_id from cabinet_admins where cabinet_id = '${CABINET}' and role = 'comptable_en_chef' order by user_id limit 1`)
const EMAIL_DU_CHEF = requete(`select email from auth.users where id = '${CHEF}'`)
if (requete(`select count(*) from super_admins where user_id = '${CHEF}'`) !== '1') throw new Error('jourJEnBase : le chef de `test` n’est pas super-administrateur sur cette réplique')
console.log(`0. le cabinet de \`test\` ${CABINET}, son chef ${CHEF} ; ${requete('select count(*) from supabase_migrations.schema_migrations')} migrations`)

// ── 1.1 Les préparées, dans l'ordre du § 6, point 1 ──────────────────────────────────────────────────────────────────
const TABLEAU = JSON.parse(readFileSync(`${RACINE}outils/preparees/tableau.json`, 'utf8')) as {
  ordre_de_la_chaine: string[]; preparees: { no: string; fichier: string }[]
}
// Depuis le 25/12/2026 (soir), l'ordre et « qui applique » se LISENT dans le document : l'ordre aux puces du § 1.1 (les numéros en
// gras), qui applique au § 6, point 1. Ils se confrontent au tableau des préparées et entre eux : « COMME ÉCRITE » seulement quand
// tout dit la même chose.
// Ce que le § 1.1 dit ne pas concerner ce dossier : les sociétés (12 à 18), la 29, la 20.
const HORS_DU_DOSSIER = ['12', '13', '14', '15', '16', '17', '18', '29', '20']
function tranche(texte: string, debut: string | RegExp, fin: string | RegExp, quoi: string): string {
  const d = typeof debut === 'string' ? texte.indexOf(debut) : texte.search(debut)
  if (d < 0) throw new Error(`jourJEnBase : ${quoi} : le début n'est plus dans le document`)
  const reste = texte.slice(d + (typeof debut === 'string' ? debut.length : debut.exec(texte)![0].length))
  const f = typeof fin === 'string' ? reste.indexOf(fin) : reste.search(fin)
  if (f < 0) throw new Error(`jourJEnBase : ${quoi} : la fin n'est plus dans le document`)
  return reste.slice(0, f)
}
const SECTION_11 = tranche(DOCUMENT, '- **1.1', '- **1.2', '§ 1.1')
// La chaîne que le § 1.1 recopie (« `outils/preparees/tableau.json` : 12 à 18, 29, 65, …, 20 ; e7a à part »).
const CHAINE_RECOPIEE = tranche(SECTION_11, /tableau\.json`\s*:/, ';', '§ 1.1, la chaîne recopiée').split(',').flatMap((m) => {
  const plage = /^\s*(\d+) à (\d+)\s*$/.exec(m)
  return plage ? Array.from({ length: Number(plage[2]) - Number(plage[1]) + 1 }, (_, i) => String(Number(plage[1]) + i)) : [m.trim()]
})
// Les puces du § 1.1 : un numéro en gras ouvre la préparée, son texte court jusqu'au numéro suivant.
const PUCES = SECTION_11.split(/\*\*(\d+)\*\*(?= `?[a-z_(])/)
const ORDRE_DU_DOCUMENT = PUCES.filter((_, i) => i % 2 === 1)
// Le § 6, point 1 : « la session applique par l'outil les … et redéploie … ; le cabinet colle … ; ». Les parenthèses (« après la
// 69 », « après `agent-comptable` redéployée ») disent des conditions, pas des préparées de plus.
const POINT_6 = tranche(tranche(DOCUMENT, '## 6.', '## 7.', '§ 6'), '1. ', '\n2. ', '§ 6, point 1').replace(/\([^()]*\)/g, '').replace(/\s+/g, ' ')
const numeros = (t: string) => [...t.matchAll(/\b\d{1,3}\b/g)].map((m) => m[0])
const PAR_LA_SESSION = numeros(tranche(POINT_6, /applique par l['’]outil/, 'et redéploie', '§ 6, ce que la session applique'))
const PAR_LE_CABINET = numeros(tranche(POINT_6, 'le cabinet colle', ';', '§ 6, ce que le cabinet colle'))
{
  const chaine = TABLEAU.ordre_de_la_chaine.filter((n) => !HORS_DU_DOSSIER.includes(n))
  const ecarts: string[] = []
  if (CHAINE_RECOPIEE.join(',') !== TABLEAU.ordre_de_la_chaine.join(',')) ecarts.push(`la chaîne recopiée au § 1.1 (${CHAINE_RECOPIEE.join(' ')}) n’est pas celle du tableau`)
  if (ORDRE_DU_DOCUMENT.join(',') !== chaine.join(',')) ecarts.push(`les puces du § 1.1 (${ORDRE_DU_DOCUMENT.join(' ')}) ne sont pas la chaîne (${chaine.join(' ')})`)
  const au6 = [...PAR_LA_SESSION, ...PAR_LE_CABINET]
  const sansPersonne = ORDRE_DU_DOCUMENT.filter((n) => au6.filter((m) => m === n).length !== 1)
  const enTrop = au6.filter((n) => !ORDRE_DU_DOCUMENT.includes(n))
  if (sansPersonne.length) ecarts.push(`le § 6 ne dit pas qui applique, ou le dit deux fois : ${sansPersonne.join(', ')}`)
  if (enTrop.length) ecarts.push(`le § 6 nomme ${enTrop.join(', ')}, sans puce au § 1.1`)
  for (const [qui, liste] of [['la session', PAR_LA_SESSION], ['le cabinet', PAR_LE_CABINET]] as const) {
    if (ORDRE_DU_DOCUMENT.filter((n) => liste.includes(n)).join(',') !== liste.filter((n) => ORDRE_DU_DOCUMENT.includes(n)).join(',')) ecarts.push(`le § 6 range ce que ${qui} applique hors de l’ordre du § 1.1 (${liste.join(' ')})`)
  }
  // La puce et le § 6 disent-ils la même main ? (une puce qui n'en dit aucune ne se confronte pas)
  ORDRE_DU_DOCUMENT.forEach((no, i) => {
    const puce = PUCES[2 * i + 2].replace(/\s+/g, ' ')
    const cabinet = /le cabinet (la )?colle/.test(puce)
    const session = /par l['’]outil/.test(puce)
    if ((cabinet && (session || !PAR_LE_CABINET.includes(no))) || (session && !PAR_LA_SESSION.includes(no))) ecarts.push(`la puce de la ${no} au § 1.1 et le § 6 ne disent pas la même main`)
  })
  console.log(`  la chaîne (hors sociétés, 29 et 20) : ${chaine.join(' ')} ; le § 1.1 : ${ORDRE_DU_DOCUMENT.join(' ')} ; § 6, la session : ${PAR_LA_SESSION.join(' ')} ; le cabinet : ${PAR_LE_CABINET.join(' ')}`)
  etape('1.1 l’ordre', ecarts.length === 0 ? 'COMME ÉCRITE' : 'AUTREMENT', ecarts.join(' ; ') || 'même ordre et mêmes mains au § 1.1, au § 6 et au tableau')
}
// Ce que le document demande autour d'une préparée et que cette passe ne joue PAS (l'application tourne drapeaux baissés).
const GESTES_NON_JOUES: Record<string, string> = {
  '65': 'le drapeau levé',
  '66': 'le drapeau levé, send-email redéployée',
  '67': 'extract-piece redéployée',
  '68': 'le drapeau levé',
  '69': 'agent-comptable redéployée avant et après, le drapeau levé',
  '71': 'les constantes levées, receive-email et extract-piece redéployées',
  '72': 'les trois constantes levées, receive-email puis plateforme-agreee redéployées AVANT la migration',
  '74': 'la constante levée',
  '128': 'le drapeau levé',
  '140': 'la constante levée',
  '141': 'la constante levée',
  '101': 'REGLES_PARTENT_AVEC_LE_CABINET_EN_BASE levée',
  '217': 'REFUS_SANS_NUMERO_DES_AVOIRS_DE_REPRISE_EN_BASE levée',
  '218': 'REFUS_SANS_NUMERO_AU_PLAFOND_D_UN_AVOIR_EN_BASE levée',
}
const enBase = (no: string) => {
  const p = TABLEAU.preparees.find((x) => x.no === no)
  return p !== undefined && requete(`select count(*) from supabase_migrations.schema_migrations where name = ${lit(p.fichier.slice(15, -4))}`) !== '0'
}
if (!dejaAppliquees) {
  const avant = Number(requete('select count(*) from supabase_migrations.schema_migrations'))
  const fautes: string[] = []
  const dejaEnBase: string[] = []
  for (const no of ORDRE_DU_DOCUMENT) {
    const p = TABLEAU.preparees.find((x) => x.no === no)
    if (!p) { fautes.push(`${no} : absente du tableau des préparées (outils/preparees/tableau.json) — appliquée depuis ?`); continue }
    // Une préparée déjà dans l'historique de la base (appliquée en production depuis, la réplique remise à jour) ne se rejoue pas.
    if (enBase(no)) {
      console.log(`  ${no} ${p.fichier.slice(15, -4)} : déjà en base, non rejouée`)
      dejaEnBase.push(no)
      continue
    }
    const texte = readFileSync(`${RACINE}supabase/preparees/${p.fichier}`, 'utf8')
    const balise = '$historique_du_jour_j$'
    if (texte.includes(balise)) throw new Error('jourJEnBase : la balise de l’historique paraît dans une préparée')
    const r = psql(`begin;\nset local role proprietaire;\n${texte}\n;\nreset role;\n`
      + `insert into supabase_migrations.schema_migrations (version, name, statements) values ('${p.fichier.slice(0, 14)}', '${p.fichier.slice(15, -4)}', array[${balise}${texte.replace(/\n+$/, '')}${balise}]);\ncommit;\n`)
    if (r.code !== 0) fautes.push(`${no} : ${r.erreurs.split('\n').find((l) => l.includes('ERROR')) ?? r.erreurs.slice(0, 200)}`)
    else console.log(`  ${no} ${PAR_LE_CABINET.includes(no) ? '(collée)' : '(par l’outil)'} ${p.fichier.slice(15, -4)} : appliquée${GESTES_NON_JOUES[no] ? ` — non joués ici : ${GESTES_NON_JOUES[no]}` : ''}`)
  }
  const a = bloc('A', blocDuDocument('A'))
  etape('1.1 les préparées', fautes.length === 0 ? 'COMME ÉCRITE' : 'IMPOSSIBLE',
    fautes.length === 0 ? `${ORDRE_DU_DOCUMENT.length - dejaEnBase.length} appliquées dans l’ordre du § 1.1${dejaEnBase.length ? ` (${dejaEnBase.join(', ')} déjà en base)` : ''} ; bloc A ${a} (${avant} + ${ORDRE_DU_DOCUMENT.length - dejaEnBase.length} attendu)` : fautes.join(' ; '))
}
// `--preparees-seules` : la base s'arrête ici, les préparées posées (pour y jouer une passe à part, sans les dossiers du jour J).
if (process.argv.includes('--preparees-seules')) {
  for (const e of etapes) console.log(`  ${e.issue.padEnd(13)} ${e.etape}`)
  process.exit(etapes.some((e) => e.issue === 'IMPOSSIBLE') ? 1 : 0)
}
etape('1.3 bloc B', 'AUTREMENT', `rendu ${bloc('B', blocDuDocument('B'))} (la réplique ne donne pas au client d’essai d’accès à \`test\` : l’écart des données de la réplique, pas du document)`)
etape('1.4 bloc C', 'AUTREMENT', `rendu ${bloc('C', blocDuDocument('C'))} (aucun facteur sur la réplique ; l’inscription, un geste du cabinet sur iPhone, ne se joue pas ici)`)

// ── 2. Les deux dossiers d'essai, rejoués puis supprimés ─────────────────────────────────────────────────────────────
brancherLaPoche(adresse, CHEF)
const DELTASOINS = await (async () => {
  const { data, error } = await poche.from('dossiers').insert({ nom: 'deltasoins 10', siret: null, contact_nom: null, contact_email: null, code_naf: null, libelle_naf: null, premiere_annee_tenue: null }).select('id').single()
  if (error || !data) throw new Error(`jourJEnBase : « deltasoins 10 » ne se crée pas : ${JSON.stringify(error)}`)
  return (data as { id: string }).id
})()
{
  const sauvegarde = sauvegardeDeDemonstration(CABINET)
  await restaurerSauvegarde(sauvegarde)
  const nature = `do $$ begin if not exists (select 1 from natures_immobilisation where dossier_id is null and compte_immobilisation = '215400') then
    insert into natures_immobilisation (dossier_id, libelle, duree_annees_defaut, ordre, compte_immobilisation) values (null, 'Matériel fictif au 215400', 5, 2, '215400'); end if; end $$;\n`
  const parametre = "select set_config('demo.adresse_du_chef', 'ADRESSE DU CHEF DU CABINET', true);"
  const script = readFileSync(`${RACINE}outils/demonstration/demonstration.sql`, 'utf8')
  if (script.split(parametre).length !== 2) throw new Error('jourJEnBase : la ligne du paramètre de « Démonstration » manque ou se répète')
  const r = psql(nature + script.replace(parametre, parametre.replace('ADRESSE DU CHEF DU CABINET', EMAIL_DU_CHEF.replaceAll("'", "''"))))
  if (r.code !== 0) throw new Error(`jourJEnBase : « Démonstration » ne se colle pas : ${r.erreurs.slice(-300)}`)
}
const piecesSansFichier = Number(requete(`select count(*) from pieces p join dossiers d on d.id = p.dossier_id where d.cabinet_id = '${CABINET}'
  and p.storage_path is not null and not exists (select 1 from storage.objects o where o.bucket_id = 'pieces' and o.name = p.storage_path)`))
const d1 = bloc('D', blocDuDocument('D'))
const ASUPPRIMER = [DELTASOINS, DOSSIER_DE_DEMONSTRATION]
{
  const fautes: string[] = []
  const constats: string[] = []
  for (const id of ASUPPRIMER) {
    // « Télécharger la sauvegarde » : exportée sous le chef, puis attestée (la carte « Sauvegarde des données »).
    const s = await exporterDossier(id, 'chef_ou_super_administrateur')
    const n = Object.values(s.contenu).reduce((t, l) => t + l.length, 0)
    const att = await attesterLaSauvegarde(poche as never, id, n)
    if (att.etat !== 'attestee') fautes.push(`${id.slice(0, 8)} : sauvegarde ${JSON.stringify(att)}`)
  }
  // « Copier les fichiers des dossiers en un ZIP » : la copie du cabinet ENTIER, une fois (elle couvre les deux dossiers).
  const morceaux: Uint8Array[] = []
  let compteur = 0
  const issue = await copierLesFichiersDuCabinet(CABINET, {
    sortie: { ecrire: async (m) => { morceaux.push(m.slice()) }, terminer: async () => {}, abandonner: async () => {}, plafond: 400 * 1024 * 1024 },
    maintenant: () => new Date(), identifiant: () => `${CABINET.slice(0, 8)}-0000-4000-8000-${String(++compteur).padStart(12, '0')}`,
  })
  if (!issue.ok) fautes.push(`copie : ${issue.message}`)
  else {
    constats.push(`copie : ${issue.bilan.dossiers} dossiers, ${issue.bilan.fichiers} fichiers, ${issue.bilan.manquants} manquants (${piecesSansFichier} pièces sans fichier au stockage dans le cabinet)`)
    if (issue.bilan.enregistrementRefuse) fautes.push(`copie : ${issue.bilan.enregistrementRefuse}`)
    // « Recharger le manifeste (MANIFESTE.txt) ».
    const zip = await JSZip.loadAsync(Buffer.concat(morceaux))
    const texte = await zip.file(NOM_DU_MANIFESTE)!.async('string')
    const copie = JSON.parse(requete(`select json_build_object('id', id, 'faite_le', faite_le, 'nb_fichiers', nb_fichiers, 'empreinte_du_manifeste', empreinte_du_manifeste) from copies_des_fichiers where id = '${issue.bilan.copieId}'`))
    const a = await attesterLaCopie(CABINET, copie, new Blob([texte]))
    if (!a.ok) fautes.push(`attestation de la copie : ${a.message}`)
    const rappel = rappelDeLaCopieAvantLaSuppression(await lireLesCopiesDuCabinet(CABINET))
    constats.push(`rappel : « ${rappel.slice(0, 150)}… »`)
  }
  // « Zone dangereuse » : la suppression sous le chef.
  for (const id of ASUPPRIMER) {
    try {
      const bilan = await supprimerDossierDefinitivement(id, { superAdministrateur: false })
      if (requete(`select count(*) from dossiers where id = '${id}'`) !== '0') fautes.push(`${id.slice(0, 8)} resté en base`)
      else constats.push(`${id.slice(0, 8)} supprimé (${JSON.stringify(bilan).slice(0, 80)})`)
    } catch (e) {
      fautes.push(`${id.slice(0, 8)} : ${e instanceof Error ? e.message : JSON.stringify(e)}`)
    }
  }
  const d2 = bloc('D', blocDuDocument('D'))
  etape('2 la sauvegarde, la copie attestée, la zone dangereuse', fautes.length === 0 ? 'COMME ÉCRITE' : 'IMPOSSIBLE',
    [...fautes, ...constats, `bloc D avant : ${d1.split(' ; ').length} dossiers, après : ${d2.split(' ; ').length}`].join(' ; '))
}

// ── 4.1 Le dossier réel ──────────────────────────────────────────────────────────────────────────────────────────────
const REEL = await (async () => {
  const { data, error } = await poche.from('dossiers').insert({
    nom: 'Praticien du jour J', siret: '73282932000074', contact_nom: 'Praticien fictif', contact_email: 'praticien-jour-j@repetition.invalid',
    code_naf: '86.90E', libelle_naf: 'Activités des professionnels de la rééducation, de l’appareillage et des pédicures-podologues', premiere_annee_tenue: 2025,
  }).select('id').single()
  if (error || !data) throw new Error(`jourJEnBase : le dossier réel ne se crée pas : ${JSON.stringify(error)}`)
  return (data as { id: string }).id
})()
{
  const fautes: string[] = []
  const constats: string[] = []
  const { data: tva, error: e1 } = await poche.from('dossiers').update({ statut_tva: 'exonere', article_exoneration: 'cgi_261_4_1', numero_tva_attribue: false })
    .eq('id', REEL).select('id').maybeSingle()
  if (e1 || !tva) fautes.push(`statut de TVA : ${JSON.stringify(e1)}`)
  const avant = await lireLaFiche(REEL)
  if (avant.etat !== 'lue') fautes.push(`fiche des comptes : ${avant.motif}`)
  else {
    constats.push(`${avant.comptes.length} compte(s) à la création`)
    const roles = comptesDesRolesDuPlan(PLAN)
    if (avant.comptes.length === 0) {
      const j = jugerLaCreation({ ...saisieNeuve(avant.comptes, roles, avant.exercices), libelle: 'Compte professionnel', ouvertLe: '2019-04-15' }, avant.comptes, roles, avant.exercices)
      if (j.refus !== null) fautes.push(`principal : ${j.refus}`)
      else { const c = await creerLeCompte(REEL, j.ligne); if (!c.ok) fautes.push(`principal : ${c.message}`) }
    }
    const lue = await lireLaFiche(REEL)
    if (lue.etat === 'lue') {
      const saisie = { ...saisieNeuve(lue.comptes, roles, lue.exercices), libelle: 'Second compte professionnel', ouvertLe: '2023-06-01' }
      constats.push(`le second proposé au ${saisie.compte} depuis ${saisie.depuis}`)
      const en2025 = jugerLaCreation({ ...saisie, depuis: '2025' }, lue.comptes, roles, lue.exercices)
      constats.push(`son 512 propre dès 2025 : ${en2025.refus === null ? 'ACCEPTÉ' : `refusé (« ${en2025.refus.slice(0, 90)}… »)`}`)
      const j = jugerLaCreation(saisie, lue.comptes, roles, lue.exercices)
      if (j.refus !== null) fautes.push(`second : ${j.refus}`)
      else { const c = await creerLeCompte(REEL, j.ligne); if (!c.ok) fautes.push(`second : ${c.message}`) }
    }
  }
  // Cotisations, carte des paramètres : la date de début d'activité et l'ACRE de 2025, par la fonction que la carte appelle.
  const { error: e3 } = await poche.rpc('enregistrer_parametres_des_cotisations', parametresDeLEnregistrement(REEL, 2025,
    { debut_activite: null, acre: null, taux_dentiste: null }, { debut_activite: '2019-09-01', acre: false, taux_dentiste: null }))
  if (e3) fautes.push(`paramètres des cotisations : ${JSON.stringify(e3).slice(0, 200)}`)
  else constats.push(`début d’activité ${requete(`select date_debut from debuts_d_activite where dossier_id = '${REEL}'`)}`)
  const e = bloc('E', blocDuDocument('E', REEL))
  etape('4.1 le dossier réel', fautes.length === 0 ? 'COMME ÉCRITE' : 'IMPOSSIBLE', [...fautes, ...constats, `bloc E ${e}`].join(' ; '))
}

// ── 4.2 L'accès du praticien, par create-client-access ─────────────────────────────────────────────────────────────
{
  const monde: Monde = nouveauMonde()
  monde.minuteriesImmediates = true
  const JETON = 'jeton-du-chef-du-jour-j'
  monde.sessions = { [JETON]: CHEF }
  const utilisateur = (id: string) => {
    const email = requete(`select coalesce((select email from auth.users where id = ${lit(id)}), '§')`)
    return email === '§' ? null : { id, email, aud: 'authenticated', role: 'authenticated' }
  }
  const authEnBase = (cle: 'secrete' | 'publiable', autorisation: string | null) => ({
    getUser: async (jwt?: string) => {
      const id = monde.sessions[jwt ?? /^Bearer (\S+)$/i.exec(autorisation ?? '')?.[1] ?? '']
      const u = id ? utilisateur(id) : null
      return u ? { data: { user: u }, error: null } : { data: { user: null }, error: { message: 'invalid JWT', status: 403, code: 'bad_jwt' } }
    },
    admin: {
      createUser: async (a: { email?: string; password?: string }) => {
        if (cle !== 'secrete') return { data: { user: null }, error: { status: 403, code: 'not_admin', message: 'User not allowed' } }
        const email = String(a.email ?? '').toLowerCase()
        if (requete(`select count(*) from auth.users where lower(email) = ${lit(email)}`) !== '0') return { data: { user: null }, error: new AuthApiError('A user with this email address has already been registered', 422, 'email_exists') }
        if (typeof a.password === 'string' && a.password !== '') {
          const j = jugementDuService(a.password, REGLE_D_UN_PROJET_NEUF)
          if (!j.admis) return { data: { user: null }, error: j.code === 'weak_password' ? new AuthWeakPasswordError(j.message, j.statut, j.raisons) : new AuthApiError(j.message, j.statut, j.code) }
        }
        return { data: { user: utilisateur(requete(`insert into auth.users (id, email) values (gen_random_uuid(), ${lit(email)}) returning id`)) }, error: null }
      },
      listUsers: async (o?: { page?: number; perPage?: number }) => {
        const parPage = o?.perPage ?? 50
        const users = JSON.parse(requete(`select coalesce(json_agg(json_build_object('id', id, 'email', email) order by created_at, id), '[]') from (select * from auth.users order by created_at, id offset ${((o?.page ?? 1) - 1) * parPage} limit ${parPage}) u`))
        return { data: { users, aud: 'authenticated' }, error: null }
      },
      getUserById: async (id: string) => ({ data: { user: utilisateur(id) }, error: null }),
      deleteUser: async (id: string) => { requete(`delete from auth.users where id = ${lit(id)}`); return { data: { user: null }, error: null } },
    },
  })
  const createClient = (url: unknown, cleRecue: unknown, options?: unknown) => {
    if (url !== URL_PROJET) throw new Error(`jourJEnBase : un client vers « ${String(url)} »`)
    const entetes = (options as { global?: { headers?: Record<string, string> } } | undefined)?.global?.headers ?? {}
    const autorisation = Object.entries(entetes).find(([n]) => n.toLowerCase() === 'authorization')?.[1] ?? null
    const cle = cleRecue === CLE_SECRETE ? 'secrete' : 'publiable'
    const session: SessionDePoche = cle === 'secrete' ? { role: 'service_role' } : autorisation ? { role: 'authenticated', sub: monde.sessions[/^Bearer (\S+)$/i.exec(autorisation)?.[1] ?? '']! } : { role: 'anon' }
    return { ...clientDePoche(session), auth: authEnBase(cle, autorisation) }
  }
  const f = chargerFonction('create-client-access', monde, { createClient })
  const EMAIL = 'praticien-jour-j@repetition.invalid'
  const r = await f.appeler(new Request(`${URL_PROJET}/functions/v1/create-client-access`, {
    method: 'POST', headers: { apikey: CLE_PUBLIABLE, Authorization: `Bearer ${JETON}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ dossierId: REEL, email: EMAIL, password: 'Mot-De-Passe-Du-Jour-J-9a' }),
  }))
  const fautes: string[] = []
  if (r.statut !== 200) fautes.push(`create-client-access ${r.statut} ${r.texte.slice(0, 160)}`)
  const acces = requete(`select coalesce((select id::text from memberships where dossier_id = '${REEL}' and lower(email) = lower(${lit(EMAIL)})), '∅')`)
  if (acces === '∅') fautes.push('aucun accès écrit')
  else {
    // Les cases de l'onglet Accès, une à une : « Dossier », « Banque », « Documents », « Caisse » (un exonéré la porte).
    for (const domaine of ['dossier', 'banque', 'documents', 'caisse'] as const) {
      const { error } = await poche.rpc('changer_droits_acces', { ...demandeDeChangement(acces, domaine, true) })
      if (error) fautes.push(`la case ${domaine} : ${JSON.stringify(error).slice(0, 200)}`)
    }
  }
  const fb = bloc('F', blocDuDocument('F', REEL))
  etape('4.2 l’accès du praticien', fautes.length === 0 ? 'COMME ÉCRITE' : 'IMPOSSIBLE', [...fautes, `${r.statut} ${(r.json as { compte?: string } | null)?.compte ?? ''}`, `bloc F ${fb}`].join(' ; '))
}

// ── 8. Les blocs G et H ──────────────────────────────────────────────────────────────────────────────────────────────
etape('8 blocs G et H', 'COMME ÉCRITE', `G ${bloc('G', blocDuDocument('G'))} ; H ${bloc('H', blocDuDocument('H', REEL)) || 'aucune ligne'}`)

// ── Les passes de l'année, sur la même base ─────────────────────────────────────────────────────────────────────────
if (process.argv.includes('--avec-les-passes')) {
  // `--fonctions` sous `--attendus=dc-final` : le défaut établi de delete-cabinet sur les règles apprises d'un cabinet, que la n° 101
  // corrige ; une fois la 101 en base, il n'est plus attendu et ferait échouer la passe.
  // La n° 131 en base, son drapeau se lève avec elle (le § 1.1) : sans le geste, la validation retenue n'aurait aucun remède. Seule
  // `--second-compte` charge le module qui porte la constante : lancer.mjs sort en 2 sur un drapeau qu'il ne trouve pas.
  const lever = enBase('131') ? ['--lever=PAIEMENT_DE_LA_DETTE_REPRISE_PREVU'] : []
  for (const passe of [['--second-compte'], ['--praticien'], ['--fonctions', ...(enBase('101') ? [] : ['--attendus=dc-final'])]]) {
    const r = spawnSync('node', [`${RACINE}outils/repetition/lancer.mjs`, ...passe, ...(passe[0] === '--second-compte' ? lever : []), adresse], { encoding: 'utf8', maxBuffer: 1 << 28, cwd: RACINE, stdio: ['ignore', 'pipe', 'pipe'] })
    const sorties = process.argv.find((a) => a.startsWith('--sorties='))?.slice(10)
    if (sorties) writeFileSync(`${sorties}/passe${passe.join('')}.txt`, r.stdout + r.stderr)
    const texte = r.stdout + r.stderr
    // Les dernières lignes qui disent quelque chose : ni l'avertissement de pdf.js sur ses polices, ni une pile d'appels.
    const fin = texte.trim().split('\n').filter((l) => l.trim() !== '' && !/^Warning: |^\s+at |^Node\.js /.test(l)).slice(-3).join(' | ')
    // L'étape 12o (l'année en OFX enchaînés) ne se joue qu'à partir du 16 janvier qui suit l'année : sautée, la passe ne l'a pas
    // éprouvée, et l'étape le dit (AUTREMENT) plutôt que COMME ÉCRITE.
    const sautee = /^12o\. l’année en OFX enchaînés : non jouée \((.*)\)$/m.exec(texte)
    const issue: Issue = r.status !== 0 ? 'IMPOSSIBLE' : sautee ? 'AUTREMENT' : 'COMME ÉCRITE'
    etape(`l’année ${passe.join(' ')}`, issue, `sortie ${r.status}${sautee ? ` ; 12o NON JOUÉE (${sautee[1]}) : relancer avec --horloge=AAAA-MM-JJ, le 16/01 ou après` : ''} : ${fin.slice(0, 300)}`)
  }
}

console.log('\nLE JOUR J, ÉTAPE PAR ÉTAPE')
for (const e of etapes) console.log(`  ${e.issue.padEnd(13)} ${e.etape}`)
console.log(`  dossier réel ${REEL}`)
process.exit(etapes.some((e) => e.issue === 'IMPOSSIBLE') ? 1 : 0)
