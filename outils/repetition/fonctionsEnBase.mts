// LES EDGE FUNCTIONS, EN BASE (25/12/2026) — la VRAIE source des Edge Functions du parcours du premier dossier réel, jouée sur une
// RÉPLIQUE : ce que la suite (src/test/contratsFonctions.ts) joue devant un monde FACTICE, dont le faux PostgREST ne connaît ni les
// contraintes, ni les gardes, ni la RLS, ni les vraies signatures des fonctions SQL, ni les droits d'API du rôle `service_role`.
// La fonction se charge par le harnais des Edge Functions (src/test/fonctionsEdge.ts, `chargerFonction`), qui lui donne ses faux
// prestataires — Textract, S3, Bedrock, Resend, le réseau fermé —, et un `createClient` d'ici qui joue chacune de ses requêtes
// sur la réplique par le PostgREST de poche (postgrestDePoche.mts, `clientDePoche`) : la clé SECRÈTE sous le rôle `service_role`
// (celui que PostgREST pose pour elle), la clé publishable et le jeton d'un compte sous `authenticated` et ses revendications,
// la clé publishable seule sous `anon`. Le service d'authentification est simulé sur la VRAIE table `auth.users` (un compte créé
// y est inséré, un compte retiré en est supprimé, ses clés étrangères jouant) ; les jetons de session sont ceux du monde.
//
// Pour chaque appel, un verdict :
//   - PASSE : la réponse est celle qu'on attend, et la relecture en superutilisateur trouve en base ce que la fonction croit ;
//   - REFUSÉ, JUSTE : la fonction refuse, ou la base refuse et la fonction le dit, à juste titre ;
//   - DÉFAUT : une requête que la vraie base refuse ou qui rend autre chose que ce que la fonction attend (une colonne absente,
//     une signature de fonction SQL différente, une contrainte, une garde, un droit d'API manquant pour la clé du service), ou
//     une écriture dite faite et absente. Chaque affirmation a son contrôle en base, qui peut échouer.
// L'outil sort en 1 sur un DÉFAUT que `--attendus=` (des clés séparées par des virgules) ne nomme pas.
//
// Mode d'emploi, depuis la racine du dépôt :
//
//     node outils/repetition/lancer.mjs --fonctions postgresql://postgres@127.0.0.1:<port>/<base>
//
// L'outil REFUSE une base nommée `postgres` (jamais la production) : il écrit. Il pose en superutilisateur un cabinet jetable,
// ses comptes, trois dossiers et leurs accès client, puis appelle les fonctions comme le navigateur (ou Resend) les appelle.
// Jouées : receive-email, extract-piece, send-email, create-client-access, create-team-member, agent-comptable, et depuis le
// 25/12/2026 plateforme-agreee (la plateforme du client simulée, AFNOR XP Z12-013 non lue : les formes de contratsFonctions.ts),
// superpdp-credentials, superpdp-emit et superpdp-sync (Super PDP simulée), sur un troisième dossier redevable, basculé,
// proposer-categorie (le modèle simulé), taux-change-bce (la BCE simulée) et banque-connexion (Enable Banking simulée) ; dans
// send-email, la relance d'une demande et le cabinet au-delà du plafond ; dans l'assistant, ses outils appelés avec leurs paramètres.
// Le récit : HISTORIQUE.md, « LES EDGE FUNCTIONS EN BASE ».
import { spawnSync } from 'node:child_process'
import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { AuthApiError, AuthWeakPasswordError } from '@supabase/supabase-js'
import { brancherLaPoche, clientDePoche, journal as journalDeLaPoche, type SessionDePoche } from './postgrestDePoche.mts'
import {
  chargerFonction, CLE_PUBLIABLE, CLE_SECRETE, HOTE_PROJET, muter, nouveauMonde, projetSurLeReseau, signerWebhook, sourceDe, URL_PROJET,
  type FonctionChargee, type Monde,
} from '../../src/test/fonctionsEdge'
import { REGLE_D_UN_PROJET_NEUF, jugementDuService } from '../../src/test/regleDuService'
import { mentionTva } from '../../src/lib/statutTva'
import { REFUS_DE_LA_GARDE_DES_TRANSMISSIONS } from '../../src/lib/refusDeLaReservation'
import { messageRecu } from '../../src/test/cdarRecu'
import { readFileSync } from 'node:fs'
import { supabase as pocheDeLEcran } from './postgrestDePoche.mts'
import { SUPPRESSION_AU_CHEF, supprimerDossierDefinitivement } from '../../src/lib/suppressionDossier'
import { conserverLeDossier, enregistrerLePaquetTelecharge, leverLaConservation } from '../../src/lib/departDuClientLecture'
import { lireLesFacturesQuiPartent } from '../../src/lib/dossierDuCabinetLecture'

const adresse = process.argv.find((a) => a.startsWith('postgresql://'))
if (!adresse || /\/postgres(\?|$)/.test(adresse)) throw new Error('fonctionsEnBase : une réplique, jamais une base `postgres`')
const attendus = new Set((process.argv.find((a) => a.startsWith('--attendus='))?.slice(11) ?? '').split(',').filter(Boolean))
// `--muter=<fonction>|<avant>|<après>` (répétable) : la source de la fonction mutée avant son chargement, pour éprouver que l'outil
// voit un défaut (une signature de fonction SQL changée, une colonne absente) — un `avant` introuvable arrête la passe.
const mutations = process.argv.filter((a) => a.startsWith('--muter=')).map((a) => a.slice(8).split('|'))
for (const m of mutations) if (m.length !== 3) throw new Error(`fonctionsEnBase : --muter attend <fonction>|<avant>|<après>, reçu ${m.join('|')}`)
brancherLaPoche(adresse, null)

// ── La base, en superutilisateur ────────────────────────────────────────────────────────────────────────────────────────
function psql(script: string): { sortie: string; erreurs: string; code: number } {
  const r = spawnSync('psql', [adresse!, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'], { input: script, encoding: 'utf8', maxBuffer: 1 << 28 })
  return { sortie: r.stdout, erreurs: r.stderr, code: r.status ?? -1 }
}
function requete(sql: string): string {
  const r = psql(sql)
  if (r.code !== 0) throw new Error(`Requête refusée : ${r.erreurs}\n${sql.slice(0, 400)}`)
  return r.sortie.trim()
}
const json = <T,>(sql: string): T => JSON.parse(requete(sql)) as T
const lit = (s: string | null) => (s === null ? 'null' : `'${s.replaceAll("'", "''")}'`)

const RUN = randomBytes(4).toString('hex')
const uuid = (genre: string, n: number) => `${RUN}-0000-4000-8${genre}-${String(n).padStart(12, '0')}`
const CABINET = uuid('002', 1)
const D = uuid('003', 1)
const D2 = uuid('003', 2)
const COMPTES = {
  chef: { id: uuid('001', 1), email: `chef-${RUN}@repetition.invalid`, jeton: `jeton-chef-${RUN}` },
  membre: { id: uuid('001', 2), email: `membre-${RUN}@repetition.invalid`, jeton: `jeton-membre-${RUN}` },
  client: { id: uuid('001', 3), email: `client-${RUN}@repetition.invalid`, jeton: `jeton-client-${RUN}` },
  inscrit: { id: uuid('001', 4), email: `inscrit-${RUN}@repetition.invalid`, jeton: `jeton-inscrit-${RUN}` },
} as const
type Qui = keyof typeof COMPTES
const CODE = `fonctions-${RUN}`
const CODE2 = `fonctions-deux-${RUN}`

// ── Le compte rendu ─────────────────────────────────────────────────────────────────────────────────────────────────────
type Verdict = 'PASSE' | 'REFUSÉ, JUSTE' | 'DÉFAUT'
const table: { cle: string; fonction: string; appel: string; verdict: Verdict; preuve: string }[] = []
const echecs: string[] = []
function noter(cle: string, fonction: string, appel: string, verdict: Verdict, preuve: string) {
  table.push({ cle, fonction, appel, verdict, preuve })
  console.log(`${verdict.padEnd(14)} ${fonction} — ${appel} — ${preuve}`)
  if (verdict === 'DÉFAUT' && !attendus.has(cle)) echecs.push(cle)
}
/** Un verdict tiré de contrôles : PASSE (ou REFUSÉ, JUSTE) si tous tiennent, DÉFAUT sinon, la preuve disant les fautes. */
function juger(cle: string, fonction: string, appel: string, fautes: string[], preuve: string, refus = false) {
  noter(cle, fonction, appel, fautes.length === 0 ? (refus ? 'REFUSÉ, JUSTE' : 'PASSE') : 'DÉFAUT', fautes.length === 0 ? preuve : fautes.join(' ; '))
}
function exiger(vrai: boolean, quoi: string) { if (!vrai) throw new Error(`fonctionsEnBase : ${quoi}`) }

// ── 0. Le cabinet, ses comptes, les dossiers, l'accès client ─────────────────────────────────────────────────────────────
requete(`insert into auth.users (id, email) values ${Object.values(COMPTES).map((c) => `('${c.id}', '${c.email}')`).join(', ')};
  insert into cabinets (id, nom) values ('${CABINET}', 'Cabinet des fonctions ${RUN}');
  insert into cabinet_admins (user_id, cabinet_id, role, email) values ('${COMPTES.chef.id}', '${CABINET}', 'comptable_en_chef', '${COMPTES.chef.email}'),
    ('${COMPTES.membre.id}', '${CABINET}', 'comptable', '${COMPTES.membre.email}');
  insert into options_des_cabinets (cabinet_id, module, ouverte) select '${CABINET}', m, true from unnest(array['tenue','facturation','assurance_maladie','assistant','facture_electronique','connexion_bancaire','honoraires','espace_client']) m
    on conflict (cabinet_id, module) do update set ouverte = true;
  insert into dossiers (id, nom, cabinet_id, code_email, code_naf, siret, denomination_imprimee, adresse) values
    ('${D}', 'FONCTIONS ${RUN}', '${CABINET}', '${CODE}', '86.90E', '73282932000074', 'Praticien fictif EI', '1 rue Fictive 75001 Paris'),
    ('${D2}', 'FONCTIONS DEUX ${RUN}', '${CABINET}', '${CODE2}', '86.90E', null, null, null);
  insert into dossier_assignations (dossier_id, user_id) values ('${D}', '${COMPTES.membre.id}');
  insert into memberships (user_id, dossier_id, role, email, droit_dossier) values ('${COMPTES.client.id}', '${D}', 'client', '${COMPTES.client.email}', true);`)
exiger(requete(`select code_email from dossiers where id = '${D}'`) === CODE, 'le code de collecte du dossier n’est pas celui posé')
console.log(`0. le cabinet ${CABINET}, les dossiers ${D} et ${D2}, quatre comptes`)

// ── Le monde des prestataires et le client de la base ─────────────────────────────────────────────────────────────────────
const monde: Monde = nouveauMonde()
monde.minuteriesImmediates = true
monde.sessions = Object.fromEntries(Object.values(COMPTES).map((c) => [c.jeton, c.id]))

const jetonPorteur = (entete: string | null) => /^Bearer (\S+)$/i.exec(entete ?? '')?.[1] ?? null
interface Utilisateur { id: string; email: string; aud: string; role: string }
const utilisateur = (id: string): Utilisateur | null => {
  const email = requete(`select coalesce((select email from auth.users where id = ${lit(id)}), '§')`)
  return email === '§' ? null : { id, email, aud: 'authenticated', role: 'authenticated' }
}
/** Le service d'authentification, simulé sur `auth.users` : la session lue au jeton du monde, l'administration sous la clé secrète. */
function authEnBase(cle: 'secrete' | 'publiable' | 'inconnue', autorisation: string | null) {
  const reponse = (u: Utilisateur | null, error: unknown) => ({ data: { user: u }, error })
  const refusAdmin = { status: 403, code: 'not_admin', message: 'User not allowed' }
  return {
    getUser: async (jwt?: string) => {
      if (!jwt && !autorisation) return reponse(null, { message: 'Auth session missing!', status: 400, code: 'session_missing' })
      if (cle === 'inconnue') return reponse(null, { message: 'Invalid API key', status: 401 })
      const id = monde.sessions[jwt ?? jetonPorteur(autorisation) ?? '']
      const u = id ? utilisateur(id) : null
      return u ? reponse(u, null) : reponse(null, { message: 'invalid JWT: unable to parse or verify signature', status: 403, code: 'bad_jwt' })
    },
    admin: {
      createUser: async (a: { email?: string; password?: string }) => {
        if (cle !== 'secrete') return reponse(null, refusAdmin)
        const email = String(a.email ?? '').toLowerCase()
        if (requete(`select count(*) from auth.users where lower(email) = ${lit(email)}`) !== '0') {
          return reponse(null, new AuthApiError('A user with this email address has already been registered', 422, 'email_exists'))
        }
        if (typeof a.password === 'string' && a.password !== '') {
          const j = jugementDuService(a.password, REGLE_D_UN_PROJET_NEUF)
          if (!j.admis) return reponse(null, j.code === 'weak_password' ? new AuthWeakPasswordError(j.message, j.statut, j.raisons) : new AuthApiError(j.message, j.statut, j.code))
        }
        const id = requete(`insert into auth.users (id, email) values (gen_random_uuid(), ${lit(email)}) returning id`)
        return reponse(utilisateur(id), null)
      },
      listUsers: async (o?: { page?: number; perPage?: number }) => {
        if (cle !== 'secrete') return { data: { users: [] }, error: refusAdmin }
        const parPage = o?.perPage ?? 50
        const users = json<{ id: string; email: string }[]>(`select coalesce(json_agg(json_build_object('id', id, 'email', email) order by created_at, id), '[]') from (select * from auth.users order by created_at, id offset ${((o?.page ?? 1) - 1) * parPage} limit ${parPage}) u`)
        return { data: { users, aud: 'authenticated' }, error: null }
      },
      getUserById: async (id: string) => {
        if (cle !== 'secrete') return reponse(null, refusAdmin)
        const u = utilisateur(id)
        return u ? reponse(u, null) : reponse(null, { status: 404, code: 'user_not_found', message: 'User not found' })
      },
      updateUserById: async (id: string) => {
        if (cle !== 'secrete') return reponse(null, refusAdmin)
        const u = utilisateur(id)
        return u ? reponse(u, null) : reponse(null, { status: 404, code: 'user_not_found', message: 'User not found' })
      },
      deleteUser: async (id: string) => {
        if (cle !== 'secrete') return reponse(null, refusAdmin)
        const u = utilisateur(id)
        if (!u) return reponse(null, { status: 404, code: 'user_not_found', message: 'User not found' })
        const r = psql(`delete from auth.users where id = ${lit(id)}`)
        return r.code === 0 ? reponse(u, null) : reponse(null, { status: 500, code: 'unexpected_failure', message: r.erreurs.trim() })
      },
    },
  }
}
/** Le `createClient` de supabase-js que reçoit la fonction : ses requêtes jouées sur la réplique, sous la session de sa clé. */
function createClientEnBase(url: unknown, cleRecue: unknown, options?: unknown) {
  if (url !== URL_PROJET) throw new Error(`fonctionsEnBase : un client vers « ${String(url)} »`)
  const entetes = (options as { global?: { headers?: Record<string, string> } } | undefined)?.global?.headers ?? {}
  const autorisation = Object.entries(entetes).find(([n]) => n.toLowerCase() === 'authorization')?.[1] ?? null
  const cle = cleRecue === CLE_SECRETE ? 'secrete' : cleRecue === CLE_PUBLIABLE ? 'publiable' : 'inconnue'
  if (cle === 'inconnue') throw new Error('fonctionsEnBase : une clé que le projet ne connaît pas')
  let session: SessionDePoche
  if (cle === 'secrete') {
    if (autorisation) throw new Error('fonctionsEnBase : la clé secrète AVEC un jeton n’est pas modélisée')
    session = { role: 'service_role' }
  } else if (!autorisation) session = { role: 'anon' }
  else {
    const id = monde.sessions[jetonPorteur(autorisation) ?? '']
    if (!id) throw new Error('fonctionsEnBase : un jeton inconnu (PostgREST rendrait 401 à chaque requête)')
    session = { role: 'authenticated', sub: id }
  }
  return { ...clientDePoche(session), auth: authEnBase(cle, autorisation) }
}

const fonctions = new Map<string, FonctionChargee>()
/** Les secrets propres à une fonction : la clé privée d'Enable Banking, une clé RSA tirée pour la séance, jamais une vraie. */
const ENV_DES_FONCTIONS: Record<string, Record<string, string>> = {
  'banque-connexion': { ENABLE_BANKING_CLE_PRIVEE: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) as string },
}
function fonction(slug: string): FonctionChargee {
  let f = fonctions.get(slug)
  if (!f) {
    const propres = mutations.filter(([cible]) => cible === slug).map(([, avant, apres]) => [avant, apres] as const)
    f = chargerFonction(slug, monde, { source: propres.length > 0 ? muter(sourceDe(slug), propres) : sourceDe(slug), createClient: createClientEnBase, env: ENV_DES_FONCTIONS[slug] })
    fonctions.set(slug, f)
  }
  return f
}
monde.hotes[HOTE_PROJET] = (r) => projetSurLeReseau([fonction('extract-piece')])(r)

/** Une requête du navigateur : la clé publishable, le jeton du compte, du JSON ou des octets. */
function duNavigateur(slug: string, qui: Qui | null, corps: unknown, entetes: Record<string, string> = {}): Request {
  const h: Record<string, string> = { apikey: CLE_PUBLIABLE, 'x-client-info': 'supabase-js/2', ...entetes }
  if (qui) h.Authorization = `Bearer ${COMPTES[qui].jeton}`
  const brut = corps instanceof Uint8Array
  if (!brut) h['Content-Type'] = 'application/json'
  return new Request(`${URL_PROJET}/functions/v1/${slug}`, { method: 'POST', headers: h, body: brut ? (corps as Uint8Array).slice() : JSON.stringify(corps) })
}
// LA RÈGLE DU LOT 4 CONTRE LA VRAIE BASE (25/12/2026) : le message d'un refus de la réplique ne revient ni dans la réponse ni dans
// un journal de la fonction — le code ou le statut seul (`citationDeLErreur`). Un message que la source de la fonction porte
// elle-même au mot près (une raison de garde qu'elle reconnaît et redit, create-client-access) est le sien. Jugé au bilan.
const fuitesDeLaBase: string[] = []
async function appeler(slug: string, requeteHttp: Request) {
  const avant = journalDeLaPoche.length
  const journauxAvant = monde.journaux.length
  const tenue = setInterval(() => {}, 1000)
  const f = fonction(slug)
  const r = await f.appeler(requeteHttp).finally(() => clearInterval(tenue))
  // Ce que la vraie base a refusé pendant l'appel : le premier défaut à regarder, quel que soit ce que la fonction en a dit.
  const refusDeLaBase = journalDeLaPoche.slice(avant).filter((j) => j.code !== null).map((j) => `${j.cible} ${j.code} ${j.message}`)
  for (const j of journalDeLaPoche.slice(avant)) {
    const m = j.message
    if (j.code === null || m === null || m.length < 12 || f.source.includes(m)) continue
    // La réponse est du JSON : le message s'y cherche aussi sous sa forme échappée (ses guillemets, ses barres obliques).
    const formes = [m, JSON.stringify(m).slice(1, -1)]
    if (formes.some((x) => r.texte.includes(x))) fuitesDeLaBase.push(`${slug} : la réponse ${r.statut} recopie « ${m.slice(0, 60)} »`)
    if (monde.journaux.slice(journauxAvant).some((l) => formes.some((x) => l.texte.includes(x)))) fuitesDeLaBase.push(`${slug} : un journal recopie « ${m.slice(0, 60)} »`)
  }
  if (r.exception) refusDeLaBase.push(`exception ${String(r.exception)}`)
  return { ...r, refusDeLaBase }
}

// ── Textract, le modèle : une lecture fictive ─────────────────────────────────────────────────────────────────────────────
const sha = (o: Uint8Array) => createHash('sha256').update(o).digest('hex')
let lignesLues: string[] = []
let citation: Record<string, unknown> = {}
const blocs = () => [{ BlockType: 'PAGE' }, ...lignesLues.map((Text) => ({ BlockType: 'LINE', Text, Confidence: 99 }))]
monde.s3 = () => ({})
monde.textract = (commande) => (commande === 'StartDocumentTextDetection' ? { JobId: `travail-${RUN}` } : { JobStatus: 'SUCCEEDED', Blocks: blocs(), DocumentMetadata: { Pages: 1 } })
monde.modele = () => ({ content: [{ type: 'text', text: JSON.stringify(citation) }], stop_reason: 'end_turn', usage: { input_tokens: 120, output_tokens: 40 } })
function lireCommeUneFacture(n: number) {
  const ttc = `${100 + n},00 €`
  lignesLues = [`FACTURE N° FE-${RUN}-${n}`, `Fournisseur Fictif Brelmont ${n}`, 'Date : 05/12/2026', `Total HT ${100 + n - 20},00 €`, 'TVA 20 % 20,00 €', `Total TTC ${ttc}`]
  citation = { tiers: `Fournisseur Fictif Brelmont ${n}`, date: '05/12/2026', devise: '€', totalTtc: ttc, totalHt: `${100 + n - 20},00 €`, totalTva: '20,00 €' }
}
async function pdfDe(lignes: readonly string[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.setCreationDate(new Date(0)); doc.setModificationDate(new Date(0))
  const page = doc.addPage([595, 842])
  const police = await doc.embedFont(StandardFonts.Helvetica)
  lignes.forEach((l, i) => page.drawText(l, { x: 50, y: 780 - i * 18, size: 11, font: police }))
  return doc.save()
}
// Une image PNG d'un pixel, et une seconde, qui diffère d'un octet ajouté (une autre empreinte).
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'))
const OFX = new TextEncoder().encode('OFXHEADER:100\nDATA:OFXSGML\nVERSION:102\n\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>EUR</CURDEF></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>\n')

// ── Resend : le webhook signé, la pièce jointe servie ─────────────────────────────────────────────────────────────────────
const HOTE_PJ = 'pieces-jointes.resend.invalid'
const octetsDesPj = new Map<string, Uint8Array>()
monde.resend.pieceJointe = (demande) => ({ data: { download_url: `https://${HOTE_PJ}/${String(demande.emailId ?? demande.email_id ?? '')}/${String(demande.id)}` }, error: null })
monde.hotes[HOTE_PJ] = (r) => {
  const o = octetsDesPj.get(new URL(r.url).pathname.slice(1))
  return o ? new Response(o.slice()) : new Response('introuvable', { status: 404 })
}
function webhook(emailId: string, code: string, pjs: { nom: string; type: string; octets: Uint8Array }[]): Request {
  pjs.forEach((p, i) => octetsDesPj.set(`${emailId}/pj-${i}`, p.octets))
  // Le faux de Resend ne nomme pas l'e-mail dans la demande d'une pièce jointe : elles se servent aussi sous leur seul identifiant.
  pjs.forEach((p, i) => octetsDesPj.set(`/pj-${i}`, p.octets))
  const corps = JSON.stringify({
    type: 'email.received', created_at: new Date().toISOString(),
    data: { email_id: emailId, to: [`Dossier <${code}@precompta.jdarnis.fr>`], from: 'expediteur-fictif@exemple.invalid', subject: 'Objet fictif',
      attachments: pjs.map((p, i) => ({ id: `pj-${i}`, filename: p.nom, content_type: p.type, content_disposition: 'attachment' })) },
  }, null, 2)
  return new Request(`${URL_PROJET}/functions/v1/receive-email`, { method: 'POST', headers: signerWebhook(corps, { horodatageS: Math.floor(Date.now() / 1000) }), body: corps })
}
const empreinteDeLaPj = (emailId: string, pj: string) => createHash('sha256').update(JSON.stringify([emailId, pj])).digest('hex')
const compter = (sql: string) => Number(requete(`select count(*) from ${sql}`))
const pagesDuJour = (d: string) => Number(requete(`select coalesce((select pages from pages_du_jour where dossier_id = '${d}' and jour = (now() at time zone 'Europe/Paris')::date), 0)`))

interface PieceEnBase { id: string; source: string; statut: string; tiers: string | null; ttc: number | null; chemin: string; empreinte: string; age_s: number; objet: boolean; texte: number; type: string }
const pieceDeLEmpreinte = (d: string, h: string) => json<PieceEnBase[]>(`select coalesce(json_agg(json_build_object('id', p.id, 'source', p.source, 'statut', p.statut, 'tiers', p.tiers, 'ttc', p.montant_ttc,
  'chemin', p.storage_path, 'empreinte', p.storage_hash, 'age_s', extract(epoch from now() - p.created_at)::int, 'type', p.type_piece,
  'objet', exists (select 1 from storage.objects o where o.bucket_id = 'pieces' and o.name = p.storage_path),
  'texte', (select count(*) from piece_textes_ocr t where t.piece_id = p.id))), '[]') from pieces p where p.dossier_id = '${d}' and p.storage_hash = '${h}'`)
const cleDuDossier = (d: string, ext: string) => new RegExp(`^${d}/\\d{13}-[0-9a-f]{32}\\.${ext}$`)
const reservationAchevee = (emailId: string, pj: string) => requete(`select coalesce((select (achevee_le is not null)::text from receptions_reservees where empreinte = '${empreinteDeLaPj(emailId, pj)}'), 'absente')`)

// ── 1. receive-email ─────────────────────────────────────────────────────────────────────────────────────────────────────
const RE = 'receive-email'
{
  // 1a. Une facture en PDF : lue par extract-piece sous la clé secrète, déposée, son texte gardé, sa réservation achevée.
  lireCommeUneFacture(1)
  const pdf = await pdfDe(lignesLues)
  const pagesAvant = pagesDuJour(D)
  const r = await appeler(RE, webhook(`em-${RUN}-1`, CODE, [{ nom: 'facture-fictive.pdf', type: 'application/pdf', octets: pdf }]))
  const p = pieceDeLEmpreinte(D, sha(pdf))
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== 200) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 120)}`)
  if (p.length !== 1) fautes.push(`${p.length} pièce(s) à son empreinte`)
  else {
    const x = p[0]
    if (x.source !== 'email' || x.statut !== 'a_valider') fautes.push(`source ${x.source}, statut ${x.statut}`)
    if (x.tiers !== 'Fournisseur Fictif Brelmont 1' || x.ttc !== 101) fautes.push(`lu : ${x.tiers} ${x.ttc}`)
    if (!cleDuDossier(D, 'pdf').test(x.chemin)) fautes.push(`clé ${x.chemin}`)
    if (!x.objet) fautes.push('aucun objet au seau')
    if (x.texte !== 1) fautes.push(`${x.texte} texte(s) lu(s)`)
    if (x.age_s < 0 || x.age_s > 300) fautes.push(`created_at à ${x.age_s} s de maintenant`)
  }
  if (reservationAchevee(`em-${RUN}-1`, 'pj-0') !== 'true') fautes.push(`réservation ${reservationAchevee(`em-${RUN}-1`, 'pj-0')}`)
  if (pagesDuJour(D) - pagesAvant !== 1) fautes.push(`pages du jour +${pagesDuJour(D) - pagesAvant} au lieu de +1 (3 000 réservées, réglées à 1)`)
  juger('re-pdf', RE, 'une facture PDF', fautes, `200, pièce « à valider » lue (101 €), clé ${p[0]?.chemin.replace(D, '<dossier>')}, texte gardé, réservation achevée, pages +1, created_at de la base`)
}
{
  // 1b. Une photo PNG : DetectDocumentText, déposée de même.
  lireCommeUneFacture(2)
  const pagesAvant = pagesDuJour(D)
  const r = await appeler(RE, webhook(`em-${RUN}-2`, CODE, [{ nom: 'photo.png', type: 'image/png', octets: PNG }]))
  const p = pieceDeLEmpreinte(D, sha(PNG))
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== 200) fautes.push(`statut ${r.statut}`)
  if (p.length !== 1) fautes.push(`${p.length} pièce(s)`)
  else if (!cleDuDossier(D, 'png').test(p[0].chemin) || !p[0].objet || p[0].texte !== 1 || p[0].ttc !== 102) fautes.push(`pièce ${JSON.stringify(p[0])}`)
  if (pagesDuJour(D) - pagesAvant !== 1) fautes.push(`pages +${pagesDuJour(D) - pagesAvant}`)
  juger('re-png', RE, 'une photo PNG', fautes, '200, pièce lue (102 €), clé .png, texte gardé, pages +1')
}
{
  // 1c. Un relevé OFX : rangé en relevé bancaire, en texte brut sous une clé .txt, sans lecture.
  const pagesAvant = pagesDuJour(D)
  const r = await appeler(RE, webhook(`em-${RUN}-3`, CODE, [{ nom: 'releve.ofx', type: 'application/x-ofx', octets: OFX }]))
  const docs = json<{ categorie: string; chemin: string; type: string | null; age_s: number; texte: number }[]>(`select coalesce(json_agg(json_build_object('categorie', d.categorie, 'chemin', d.storage_path,
    'type', (select metadata->>'mimetype' from storage.objects o where o.bucket_id = 'pieces' and o.name = d.storage_path), 'age_s', extract(epoch from now() - d.created_at)::int,
    'texte', (select count(*) from piece_textes_ocr t where t.document_id = d.id))), '[]') from documents_divers d where d.dossier_id = '${D}' and d.storage_hash = '${sha(OFX)}'`)
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== 200) fautes.push(`statut ${r.statut}`)
  if (docs.length !== 1) fautes.push(`${docs.length} document(s)`)
  else if (docs[0].categorie !== 'releve_bancaire' || !cleDuDossier(D, 'txt').test(docs[0].chemin) || docs[0].type !== 'text/plain' || docs[0].texte !== 0 || docs[0].age_s > 300) fautes.push(`document ${JSON.stringify(docs[0])}`)
  if (pagesDuJour(D) !== pagesAvant) fautes.push('des pages comptées pour un relevé')
  juger('re-ofx', RE, 'un relevé OFX', fautes, '200, document « releve_bancaire », clé .txt en text/plain, aucune lecture')
}
{
  // 1d. Le rejeu du même webhook (Resend rejoue) : rien de refait.
  const avant = compter(`pieces where dossier_id = '${D}'`) + compter(`documents_divers where dossier_id = '${D}'`)
  const objets = compter(`storage.objects where bucket_id = 'pieces' and name like '${D}/%'`)
  lireCommeUneFacture(1)
  const r = await appeler(RE, webhook(`em-${RUN}-1`, CODE, [{ nom: 'facture-fictive.pdf', type: 'application/pdf', octets: await pdfDe(lignesLues) }]))
  const apres = compter(`pieces where dossier_id = '${D}'`) + compter(`documents_divers where dossier_id = '${D}'`)
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== 200) fautes.push(`statut ${r.statut}`)
  if (apres !== avant) fautes.push(`${apres - avant} ligne(s) de plus`)
  if (compter(`storage.objects where bucket_id = 'pieces' and name like '${D}/%'`) !== objets) fautes.push('un objet de plus au seau')
  juger('re-rejeu', RE, 'le rejeu du même webhook', fautes, '200, la réservation achevée lue par le service : rien de téléchargé, rien d’écrit')
}
{
  // 1e. Le même fichier dans un autre e-mail : le doublon vu au dossier, sa réservation achevée, rien de consigné.
  lireCommeUneFacture(1)
  const pdf = await pdfDe(lignesLues)
  const ecartees = compter(`pieces_jointes_ecartees where dossier_id = '${D}'`)
  const objets = compter(`storage.objects where bucket_id = 'pieces' and name like '${D}/%'`)
  const r = await appeler(RE, webhook(`em-${RUN}-4`, CODE, [{ nom: 'copie.pdf', type: 'application/pdf', octets: pdf }]))
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== 200) fautes.push(`statut ${r.statut}`)
  if (pieceDeLEmpreinte(D, sha(pdf)).length !== 1) fautes.push('le doublon inséré')
  if (compter(`pieces_jointes_ecartees where dossier_id = '${D}'`) !== ecartees) fautes.push('le doublon consigné')
  if (compter(`storage.objects where bucket_id = 'pieces' and name like '${D}/%'`) !== objets) fautes.push('un objet de plus au seau')
  if (reservationAchevee(`em-${RUN}-4`, 'pj-0') !== 'true') fautes.push(`réservation ${reservationAchevee(`em-${RUN}-4`, 'pj-0')}`)
  juger('re-doublon', RE, 'le même fichier dans un autre e-mail', fautes, '200, vu au dossier par son empreinte : ni pièce, ni objet, ni trace ; réservation achevée')
}
{
  // 1f. Un bordereau photographié : lu par extract-piece (422 `bordereau`), consigné avant tout dépôt, rien au seau.
  lignesLues = ['Bordereau de Teletransmission', 'Lot : 412 créé le 03/11/2026', 'Patient Fictif Zorvandel', 'TOTAL: LOT de 1 Factures 23,00 16,10 6,90 0,00']
  citation = {}
  const img = Uint8Array.from([...PNG, 1])
  const objets = compter(`storage.objects where bucket_id = 'pieces' and name like '${D}/%'`)
  const r = await appeler(RE, webhook(`em-${RUN}-5`, CODE, [{ nom: 'scan.png', type: 'image/png', octets: img }]))
  const traces = json<{ raison: string; octets: number | null; empreinte: string }[]>(`select coalesce(json_agg(json_build_object('raison', raison, 'octets', octets, 'empreinte', empreinte)), '[]') from pieces_jointes_ecartees where dossier_id = '${D}' and recue_le > now() - interval '5 minutes'`)
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== 200) fautes.push(`statut ${r.statut}`)
  if (traces.length !== 1 || traces[0].raison !== 'bordereau' || traces[0].octets !== img.byteLength || !/^[0-9a-f]{64}$/.test(traces[0].empreinte)) fautes.push(`traces ${JSON.stringify(traces)}`)
  if (pieceDeLEmpreinte(D, sha(img)).length !== 0) fautes.push('le bordereau inséré')
  if (compter(`storage.objects where bucket_id = 'pieces' and name like '${D}/%'`) !== objets) fautes.push('le bordereau au seau')
  juger('re-bordereau', RE, 'un bordereau photographié', fautes, '200, consigné « bordereau » à son poids, ni pièce ni objet')
}
{
  // 1g. Le plafond du jour (100 lectures par dossier) : cent bordereaux écartés aujourd'hui dans le second dossier, puis une photo,
  // qui se dépose sans lecture.
  requete(`insert into pieces_jointes_ecartees (dossier_id, raison, octets, empreinte) select '${D2}', 'bordereau', 10, md5(g::text || '${RUN}') || md5('${RUN}' || g::text) from generate_series(1, 100) g`)
  lireCommeUneFacture(3)
  const img = Uint8Array.from([...PNG, 2])
  const appelsAvant = monde.journal.filter((e) => e.genre === 'aws').length
  const r = await appeler(RE, webhook(`em-${RUN}-6`, CODE2, [{ nom: 'photo.png', type: 'image/png', octets: img }]))
  const p = pieceDeLEmpreinte(D2, sha(img))
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== 200) fautes.push(`statut ${r.statut}`)
  if (p.length !== 1 || p[0].statut !== 'a_valider' || p[0].tiers !== null || p[0].ttc !== null || p[0].texte !== 0) fautes.push(`pièce ${JSON.stringify(p)}`)
  if (monde.journal.filter((e) => e.genre === 'aws').length !== appelsAvant) fautes.push('Textract appelé au-delà du plafond')
  if (pagesDuJour(D2) !== 0) fautes.push('des pages réservées au-delà du plafond')
  juger('re-plafond', RE, 'la 101e pièce jointe du jour', fautes, '200, déposée « à valider » sans lecture, ni Textract ni pages')
}
{
  // 1h. Une adresse inconnue : 200, rien de lu ni d'écrit.
  const avant = compter(`pieces where dossier_id in ('${D}', '${D2}')`)
  const r = await appeler(RE, webhook(`em-${RUN}-7`, `inconnu-${RUN}`, [{ nom: 'photo.png', type: 'image/png', octets: Uint8Array.from([...PNG, 3]) }]))
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== 200 || compter(`pieces where dossier_id in ('${D}', '${D2}')`) !== avant || reservationAchevee(`em-${RUN}-7`, 'pj-0') !== 'absente') fautes.push(`statut ${r.statut}, réservation ${reservationAchevee(`em-${RUN}-7`, 'pj-0')}`)
  juger('re-inconnue', RE, 'une adresse de collecte inconnue', fautes, '200, rien de réservé ni d’écrit', true)
}

// ── 2. extract-piece, sous un compte rattaché ────────────────────────────────────────────────────────────────────────────
const EP = 'extract-piece'
const lecturesDirectes = (id: string) => Number(requete(`select coalesce((select nombre from lectures_directes_d_extract_piece where compte = '${id}' and jour = (now() at time zone 'Europe/Paris')::date), 0)`))
for (const qui of ['chef', 'client'] as const) {
  lireCommeUneFacture(10)
  const avant = lecturesDirectes(COMPTES[qui].id)
  const pages = pagesDuJour(D)
  const r = await appeler(EP, duNavigateur(EP, qui, Uint8Array.from([...PNG, 10])))
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== 200) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 160)}`)
  else if ((r.json as { montant_ttc?: number }).montant_ttc !== 110) fautes.push(`rendu ${r.texte.slice(0, 160)}`)
  if (lecturesDirectes(COMPTES[qui].id) !== avant + 1) fautes.push(`lectures directes ${avant} → ${lecturesDirectes(COMPTES[qui].id)}`)
  if (pagesDuJour(D) !== pages) fautes.push('des pages réservées pour une lecture directe')
  juger(`ep-${qui}`, EP, `une lecture directe (${qui === 'chef' ? 'le chef' : 'le client'})`, fautes, `200, 110 € lus, lectures du jour ${avant} → ${avant + 1}, aucune page réservée`)
}
{
  // Un compte inscrit, rattaché à rien : 403 avant toute dépense, rien compté.
  const aws = monde.journal.filter((e) => e.genre === 'aws').length
  const r = await appeler(EP, duNavigateur(EP, 'inscrit', Uint8Array.from([...PNG, 11])))
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== 403 && r.statut !== 401) fautes.push(`statut ${r.statut}`)
  if (lecturesDirectes(COMPTES.inscrit.id) !== 0 || monde.journal.filter((e) => e.genre === 'aws').length !== aws) fautes.push('une dépense pour un compte rattaché à rien')
  juger('ep-inscrit', EP, 'un compte rattaché à rien', fautes, `${r.statut}, rien compté ni lu`, true)
}
{
  // Le plafond des lectures directes (500) : le compteur du membre posé à 500, la 501e refusée en 429, rien chez AWS.
  // Les gardes de la table refusent un compteur qui ne naît pas d'une lecture : la mise en place les tait (en superutilisateur).
  requete(`set session_replication_role = replica; insert into lectures_directes_d_extract_piece (compte, jour, nombre) values ('${COMPTES.membre.id}', (now() at time zone 'Europe/Paris')::date, 500)`)
  const aws = monde.journal.filter((e) => e.genre === 'aws').length
  const r = await appeler(EP, duNavigateur(EP, 'membre', Uint8Array.from([...PNG, 12])))
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== 429 || (r.json as { code?: string }).code !== 'plafond') fautes.push(`statut ${r.statut} ${r.texte.slice(0, 120)}`)
  if (lecturesDirectes(COMPTES.membre.id) !== 500 || monde.journal.filter((e) => e.genre === 'aws').length !== aws) fautes.push(`compteur ${lecturesDirectes(COMPTES.membre.id)}, AWS appelé`)
  juger('ep-plafond', EP, 'la 501e lecture directe du jour', fautes, '429 `plafond`, compteur resté à 500, rien chez AWS', true)
}
{
  // Sous la clé secrète, sans dossier nommé : 400 avant toute dépense ; avec un dossier au plafond des pages : 429.
  const sansDossier = await appeler(EP, new Request(`${URL_PROJET}/functions/v1/${EP}`, { method: 'POST', headers: { apikey: CLE_SECRETE }, body: PNG.slice() }))
  juger('ep-service-sans-dossier', EP, 'la clé secrète sans dossier', [...sansDossier.refusDeLaBase, ...(sansDossier.statut === 400 ? [] : [`statut ${sansDossier.statut}`])], '400, rien réservé', true)
  requete(`set session_replication_role = replica; insert into pages_du_jour (dossier_id, jour, pages) values ('${D2}', (now() at time zone 'Europe/Paris')::date, 10000) on conflict (dossier_id, jour) do update set pages = 10000`)
  const auPlafond = await appeler(EP, new Request(`${URL_PROJET}/functions/v1/${EP}`, { method: 'POST', headers: { apikey: CLE_SECRETE, 'x-dossier-reception': D2 }, body: PNG.slice() }))
  juger('ep-service-plafond-pages', EP, 'la clé secrète, le dossier au plafond des pages', [...auPlafond.refusDeLaBase, ...(auPlafond.statut === 429 && pagesDuJour(D2) === 10000 ? [] : [`statut ${auPlafond.statut}, pages ${pagesDuJour(D2)}`])], '429 `plafond_des_pages`, compteur inchangé', true)
}

// ── 3. send-email ──────────────────────────────────────────────────────────────────────────────────────────────────────
const SE = 'send-email'
/** Sous la session d'un compte, comme supabase/essais/ : la dernière ligne, ou le refus. */
function sous(id: string, sql: string): { ok: true; sortie: string } | { ok: false; refus: string } {
  const r = psql(`set role authenticated;\nselect set_config('request.jwt.claims', ${lit(JSON.stringify({ sub: id, role: 'authenticated', aal: 'aal2' }))}, false);\n${sql}`)
  return r.code === 0 ? { ok: true, sortie: r.sortie.trim().split('\n').at(-1) ?? '' } : { ok: false, refus: r.erreurs.trim().split('\n').find((l) => l.startsWith('ERROR')) ?? r.erreurs.trim() }
}
const js = (v: unknown) => `$J$${JSON.stringify(v)}$J$::jsonb`
const envoyes: Record<string, unknown>[] = []
monde.resend.envoyer = (m) => { envoyes.push(m); return { data: { id: `re_${RUN}_${envoyes.length}` }, error: null } }
const VENDEUR = { id: uuid('001', 5), email: `vendeur-${RUN}@repetition.invalid`, jeton: `jeton-vendeur-${RUN}` }
monde.sessions[VENDEUR.jeton] = VENDEUR.id
const REPONSE = `reponses-${RUN}@exemple.invalid`
const DEST = `destinataire-${RUN}@exemple.invalid`
const MENTION = mentionTva('exonere', 'cgi_261_4_1')
const prepa = sous(COMPTES.chef.id, `
  update dossiers set statut_tva = 'exonere', article_exoneration = 'cgi_261_4_1' where id = '${D}';
  update dossiers set ventes_par_les_factures = true where id = '${D}';
  select count(*) from enregistrer_parametres_facturation('${D}', null, ${js({ delai_paiement_jours: 30, adresse_de_reponse: REPONSE })});
  select x.facture_id || '|' || x.numero from enregistrer_facture('${D}', null, ${js({
    type: 'facture', type_client: 'non_assujetti', tiers_nom: 'Particulier fictif', tiers_email: DEST, date_emission: '2026-11-02', date_echeance: '2026-11-16',
    mentions_legales: MENTION, emetteur_nom: `FONCTIONS ${RUN}`, emetteur_siret: null, emetteur_adresse: null, montant_ht: 60, montant_tva: 0, montant_ttc: 60, contact_id: null, nature_operation: 'services',
  })}, ${js([{ designation: 'Séance fictive', quantite: 1, prix_unitaire_ht: 60, taux_tva: 0 }])}, true) x;`)
exiger(prepa.ok, `la facture en retard ne s'enregistre pas (${prepa.ok ? '' : prepa.refus})`)
const [FACTURE_EN_RETARD] = (prepa as { sortie: string }).sortie.split('|')
const f2 = sous(COMPTES.chef.id, `select x.facture_id || '|' || x.numero from enregistrer_facture('${D}', null, ${js({
    type: 'facture', type_client: 'non_assujetti', tiers_nom: 'Particulier fictif', date_emission: requete(`select (now() at time zone 'Europe/Paris')::date`), date_echeance: null,
    mentions_legales: MENTION, emetteur_nom: `FONCTIONS ${RUN}`, emetteur_siret: null, emetteur_adresse: null, montant_ht: 45, montant_tva: 0, montant_ttc: 45, contact_id: null, nature_operation: 'services',
  })}, ${js([{ designation: 'Séance fictive', quantite: 1, prix_unitaire_ht: 45, taux_tva: 0 }])}, true) x;`)
exiger(f2.ok, `la facture du jour ne s'enregistre pas (${f2.ok ? '' : f2.refus})`)
const [FACTURE] = (f2 as { sortie: string }).sortie.split('|')
const dv = sous(COMPTES.chef.id, `select x.devis_id || '|' || x.numero from enregistrer_devis('${D}', null, ${js({
    type_client: 'non_assujetti', tiers_nom: 'Particulier fictif', tiers_email: DEST, objet: 'Devis fictif', date_emission: requete(`select (now() at time zone 'Europe/Paris')::date`), date_validite: requete(`select (now() at time zone 'Europe/Paris')::date + 30`),
    mentions_legales: MENTION, montant_ht: 80, montant_tva: 0, montant_ttc: 80, contact_id: null, nature_operation: 'services',
  })}, ${js([{ designation: 'Bilan fictif', quantite: 1, prix_unitaire_ht: 80, taux_tva: 0 }])}, true) x;`)
exiger(dv.ok, `le devis ne s'émet pas (${dv.ok ? '' : dv.refus})`)
const [DEVIS] = (dv as { sortie: string }).sortie.split('|')
requete(`insert into auth.users (id, email) values ('${VENDEUR.id}', '${VENDEUR.email}');
  insert into memberships (user_id, dossier_id, role, email, droit_dossier, droit_ventes) values ('${VENDEUR.id}', '${D}', 'client', '${VENDEUR.email}', true, true);`)
const envoisDuJour = (d: string) => Number(requete(`select coalesce((select nombre from envois_du_jour where dossier_id = '${d}' and jour = (now() at time zone 'Europe/Paris')::date), 0)`))
const journalDesEnvois = (type: string) => json<{ type: string; facture_id: string | null; devis_id: string | null; envoye_par: string; resend_id: string | null; issue_inconnue: boolean; destinataire: string }[]>(
  `select coalesce(json_agg(json_build_object('type', type, 'facture_id', facture_id, 'devis_id', devis_id, 'envoye_par', envoye_par, 'resend_id', resend_id, 'issue_inconnue', issue_inconnue, 'destinataire', destinataire) order by created_at, id), '[]') from emails_envoyes where dossier_id = '${D}' and type = '${type}'`)
async function envoyer(cle: string, appel: string, qui: Qui | 'vendeur', corps: Record<string, unknown>, attendu: { statut: number; type?: string; repondreA?: string | null; document?: { facture_id?: string; devis_id?: string } }) {
  const avant = envoisDuJour(D)
  const nb = envoyes.length
  const lignes = attendu.type ? journalDesEnvois(attendu.type).length : 0
  const req = qui === 'vendeur'
    ? new Request(`${URL_PROJET}/functions/v1/${SE}`, { method: 'POST', headers: { apikey: CLE_PUBLIABLE, Authorization: `Bearer ${VENDEUR.jeton}`, 'Content-Type': 'application/json' }, body: JSON.stringify(corps) })
    : duNavigateur(SE, qui, corps)
  const r = await appeler(SE, req)
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== attendu.statut) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 200)}`)
  if (attendu.statut === 200) {
    const m = envoyes[nb] as { replyTo?: unknown; to?: unknown } | undefined
    if (envoyes.length !== nb + 1) fautes.push(`${envoyes.length - nb} envoi(s) chez Resend`)
    else if (attendu.repondreA !== undefined && (m?.replyTo ?? null) !== attendu.repondreA) fautes.push(`réponse à ${JSON.stringify(m?.replyTo)} au lieu de ${attendu.repondreA}`)
    const j = journalDesEnvois(attendu.type!)
    if (j.length !== lignes + 1) fautes.push(`${j.length - lignes} ligne(s) au journal des envois`)
    else {
      const l = j.at(-1)!
      if (l.issue_inconnue || l.resend_id !== `re_${RUN}_${nb + 1}`) fautes.push(`journal ${JSON.stringify(l)}`)
      if (attendu.document?.facture_id && l.facture_id !== attendu.document.facture_id) fautes.push('la ligne ne cite pas la facture')
      if (attendu.document?.devis_id && l.devis_id !== attendu.document.devis_id) fautes.push('la ligne ne cite pas le devis')
    }
    if (envoisDuJour(D) !== avant + 1) fautes.push(`envois du jour ${avant} → ${envoisDuJour(D)}`)
  } else {
    if (envoyes.length !== nb) fautes.push('un e-mail parti malgré le refus')
    if (envoisDuJour(D) !== avant) fautes.push(`envois du jour ${avant} → ${envoisDuJour(D)} malgré le refus`)
  }
  juger(cle, SE, appel, fautes, `${r.statut}${attendu.statut === 200 ? `, parti (réponse à ${attendu.repondreA ?? 'l’expéditeur'}), journalisé, compteur ${avant} → ${avant + 1}` : `, rien parti, compteur ${avant}`}`, attendu.statut !== 200)
  return r
}
await envoyer('se-facture', 'une facture validée, par le chef', 'chef', { dossierId: D, type: 'facture', destinataire: DEST, factureId: FACTURE }, { statut: 200, type: 'facture', repondreA: REPONSE, document: { facture_id: FACTURE } })
{
  const e = requete(`select coalesce(tiers_email, '∅') from factures_emises where id = '${FACTURE}'`)
  juger('se-facture-adresse', SE, 'l’adresse mémorisée sur la facture figée', e === DEST ? [] : [`tiers_email ${e} (la mise à jour refusée par la facture figée ?)`], 'tiers_email posé sur la facture validée')
}
await envoyer('se-relance-pieces', 'une relance de pièces, par le chef', 'chef', { dossierId: D, type: 'relance_pieces', destinataire: COMPTES.client.email }, { statut: 200, type: 'relance_pieces', repondreA: COMPTES.chef.email })
await envoyer('se-devis', 'un devis émis, par le chef', 'chef', { dossierId: D, type: 'devis', destinataire: DEST, devisId: DEVIS }, { statut: 200, type: 'devis', repondreA: REPONSE, document: { devis_id: DEVIS } })
await envoyer('se-relance-facture', 'la relance d’une facture en retard, par le chef', 'chef', { dossierId: D, type: 'relance_facture', destinataire: DEST, factureId: FACTURE_EN_RETARD }, { statut: 200, type: 'relance_facture', repondreA: REPONSE, document: { facture_id: FACTURE_EN_RETARD } })
await envoyer('se-vendeur', 'une facture, par le client « Ventes »', 'vendeur', { dossierId: D, type: 'facture', destinataire: DEST, factureId: FACTURE }, { statut: 200, type: 'facture', repondreA: REPONSE, document: { facture_id: FACTURE } })
await envoyer('se-client-relance', 'une relance de pièces, par un client sans « Ventes »', 'client', { dossierId: D, type: 'relance_pieces', destinataire: COMPTES.client.email }, { statut: 404 })
{
  requete(`set session_replication_role = replica; update envois_du_jour set nombre = 30 where dossier_id = '${D}' and jour = (now() at time zone 'Europe/Paris')::date`)
  await envoyer('se-plafond-client', 'la 31e d’un client « Ventes » dans le jour', 'vendeur', { dossierId: D, type: 'facture', destinataire: DEST, factureId: FACTURE }, { statut: 429 })
  // Le cabinet n'a pas de plafond (compté sans lui, MAIL-PLAFOND-Q1), sauf pour la relance d'une demande, sous le plafond commun.
  await envoyer('se-plafond-cabinet', 'la 31e du dossier, une facture par le chef', 'chef', { dossierId: D, type: 'facture', destinataire: DEST, factureId: FACTURE }, { statut: 200, type: 'facture', repondreA: REPONSE, document: { facture_id: FACTURE } })
}
// ── La relance d'une demande du cabinet (B3b) : sous le plafond commun, inscrite d'un seul tenant par la fonction du service ───
const ouverte = sous(COMPTES.chef.id, `select (public.ouvrir_demande('${D}', 'Le relevé de novembre', 'Le relevé de novembre, en PDF.', null, 'fichier')).id`)
exiger(ouverte.ok && /^[0-9a-f-]{36}$/.test(ouverte.sortie), `la demande ouverte par le chef (${ouverte.ok ? ouverte.sortie : ouverte.refus})`)
const DEMANDE = ouverte.ok ? ouverte.sortie : ''
const relancesDe = () => json<{ canal: string; relancee_par: string; email: boolean }[]>(`select coalesce(json_agg(json_build_object('canal', canal, 'relancee_par', relancee_par, 'email', email_id is not null)), '[]') from relances_demandes where demande_id = '${DEMANDE}'`)
await envoyer('se-relance-demande-plafond', 'la relance d’une demande, le plafond atteint', 'chef', { dossierId: D, type: 'relance_demande', demandeId: DEMANDE, accesId: COMPTES.client.id }, { statut: 429 })
requete(`set session_replication_role = replica; update envois_du_jour set nombre = 5 where dossier_id = '${D}' and jour = (now() at time zone 'Europe/Paris')::date`)
{
  await envoyer('se-relance-demande', 'la relance d’une demande à l’accès « Dossier », par le chef', 'chef', { dossierId: D, type: 'relance_demande', demandeId: DEMANDE, accesId: COMPTES.client.id }, { statut: 200, type: 'relance_demande', repondreA: COMPTES.chef.email })
  const rl = relancesDe()
  const dernier = envoyes.at(-1) as { to?: unknown } | undefined
  juger('se-relance-demande-inscrite', SE, 'la relance inscrite à la demande', [...(rl.length === 1 && rl[0].canal === 'email' && rl[0].relancee_par === COMPTES.chef.id && rl[0].email ? [] : [`relances ${JSON.stringify(rl)}`]), ...(JSON.stringify(dernier?.to ?? '').includes(COMPTES.client.email) ? [] : [`partie à ${JSON.stringify(dernier?.to)}`])], 'une relance « email » citant la ligne du journal, partie à l’adresse de l’accès lue en base')
  await envoyer('se-relance-demande-vendeur', 'la relance d’une demande, par le client « Ventes »', 'vendeur', { dossierId: D, type: 'relance_demande', demandeId: DEMANDE, accesId: COMPTES.client.id }, { statut: 404 })
  await envoyer('se-relance-demande-acces', 'la relance d’une demande vers un compte sans accès au dossier', 'chef', { dossierId: D, type: 'relance_demande', demandeId: DEMANDE, accesId: COMPTES.inscrit.id }, { statut: 404 })
  const close = sous(COMPTES.chef.id, `select public.clore_demande('${DEMANDE}', 'satisfaite')`)
  exiger(close.ok, `la demande close par le chef (${close.ok ? '' : close.refus})`)
  await envoyer('se-relance-demande-close', 'la relance d’une demande close', 'chef', { dossierId: D, type: 'relance_demande', demandeId: DEMANDE, accesId: COMPTES.client.id }, { statut: 400 })
}

// ── 4. create-client-access et create-team-member ─────────────────────────────────────────────────────────────────────────
const CA = 'create-client-access'
const CT = 'create-team-member'
const NEUF = `nouveau-client-${RUN}@repetition.invalid`
const MOT = `Mot-De-Passe-${RUN}-9a`
const compteDe = (email: string) => requete(`select coalesce((select id::text from auth.users where lower(email) = lower(${lit(email)})), '∅')`)
const accesDe = (id: string) => json<{ dossier_id: string; role: string; ouvert_par: string | null }[]>(`select coalesce(json_agg(to_jsonb(m) - 'id' - 'user_id' - 'email' - 'created_at'), '[]') from (select dossier_id, role, (to_jsonb(memberships) ->> 'ouvert_par') as ouvert_par from memberships where user_id::text = ${lit(id)}) m`)
{
  const r = await appeler(CA, duNavigateur(CA, 'chef', { dossierId: D, email: NEUF, password: MOT }))
  const id = compteDe(NEUF)
  const acces = accesDe(id)
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== 200 || (r.json as { compte?: string }).compte !== 'cree') fautes.push(`statut ${r.statut} ${r.texte.slice(0, 200)}`)
  if ((r.json as { ouvertureAttestee?: unknown })?.ouvertureAttestee !== true) fautes.push(`ouverture attestée : ${JSON.stringify((r.json as { ouvertureAttestee?: unknown })?.ouvertureAttestee)}`)
  if (id === '∅') fautes.push('aucun compte créé')
  if (acces.length !== 1 || acces[0].dossier_id !== D || acces[0].role !== 'client') fautes.push(`accès ${JSON.stringify(acces)}`)
  juger('ca-neuf', CA, 'un compte neuf, par le chef', fautes, '200 « cree », le compte au service, l’accès client au dossier, l’ouverture attestée')
}
{
  const r = await appeler(CA, duNavigateur(CA, 'chef', { dossierId: D2, email: NEUF, password: 'Autre-Mot-De-Passe-1a' }))
  const id = compteDe(NEUF)
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== 200 || (r.json as { compte?: string }).compte !== 'existant') fautes.push(`statut ${r.statut} ${r.texte.slice(0, 200)}`)
  if (accesDe(id).length !== 2) fautes.push(`${accesDe(id).length} accès`)
  if (compter(`auth.users where lower(email) = lower(${lit(NEUF)})`) !== 1) fautes.push('un second compte')
  juger('ca-existant', CA, 'le même compte sur le second dossier', fautes, '200 « existant », un seul compte, deux accès')
}
{
  const avant = compter(`memberships where user_id = '${COMPTES.membre.id}'`)
  const r = await appeler(CA, duNavigateur(CA, 'chef', { dossierId: D, email: COMPTES.membre.email, password: MOT }))
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== 409) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 200)}`)
  if (compter(`memberships where user_id = '${COMPTES.membre.id}'`) !== avant || compteDe(COMPTES.membre.email) !== COMPTES.membre.id) fautes.push('un accès écrit, ou le compte retiré')
  juger('ca-equipe', CA, 'le compte d’un membre de l’équipe', fautes, '409, rien écrit, le compte du membre intact', true)
}
{
  const r = await appeler(CA, duNavigateur(CA, 'client', { dossierId: D, email: `autre-${RUN}@repetition.invalid`, password: MOT }))
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== 403 && r.statut !== 404) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 200)}`)
  if (compteDe(`autre-${RUN}@repetition.invalid`) !== '∅') fautes.push('un compte créé par un client')
  juger('ca-client', CA, 'un client qui ouvre un accès', fautes, `${r.statut}, aucun compte créé`, true)
}
{
  // L'entrée dans l'équipe d'un client des dossiers du cabinet : sans confirmation, 409 ; confirmée, ses accès client retirés (n° 48).
  const id = compteDe(NEUF)
  const sans = await appeler(CT, duNavigateur(CT, 'chef', { email: NEUF, password: MOT, role: 'comptable' }))
  juger('ct-sans-confirmation', CT, 'un client du cabinet, sans confirmation', [...sans.refusDeLaBase, ...(sans.statut === 409 && (sans.json as { entreeAConfirmer?: unknown }).entreeAConfirmer === true && accesDe(id).length === 2 ? [] : [`statut ${sans.statut} ${sans.texte.slice(0, 160)}, ${accesDe(id).length} accès`])], '409 « entreeAConfirmer », ses deux accès intacts', true)
  const avec = await appeler(CT, duNavigateur(CT, 'chef', { email: NEUF, password: MOT, role: 'comptable', entreeConfirmee: true }))
  const equipe = requete(`select coalesce((select cabinet_id || '|' || role from cabinet_admins where user_id = '${id}'), '∅')`)
  const fautes = [...avec.refusDeLaBase]
  if (avec.statut !== 200 || (avec.json as { compte?: string }).compte !== 'existant') fautes.push(`statut ${avec.statut} ${avec.texte.slice(0, 200)}`)
  if (equipe !== `${CABINET}|comptable`) fautes.push(`équipe ${equipe}`)
  if (accesDe(id).length !== 0) fautes.push(`${accesDe(id).length} accès client restés`)
  juger('ct-confirmee', CT, 'un client du cabinet, confirmé', fautes, '200 « existant », dans l’équipe, ses accès client retirés par la base (n° 48)')
}
{
  const NOUVEAU = `nouveau-membre-${RUN}@repetition.invalid`
  const r = await appeler(CT, duNavigateur(CT, 'chef', { email: NOUVEAU, password: MOT, role: 'comptable' }))
  const id = compteDe(NOUVEAU)
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== 200 || (r.json as { compte?: string }).compte !== 'cree') fautes.push(`statut ${r.statut} ${r.texte.slice(0, 200)}`)
  if (requete(`select count(*) from cabinet_admins where user_id::text = ${lit(id)} and cabinet_id = '${CABINET}'`) !== '1') fautes.push('pas dans l’équipe')
  juger('ct-neuf', CT, 'un compte neuf dans l’équipe', fautes, '200 « cree », la ligne d’équipe écrite')
  const parLeMembre = await appeler(CT, duNavigateur(CT, 'membre', { email: `encore-${RUN}@repetition.invalid`, password: MOT, role: 'comptable' }))
  juger('ct-membre', CT, 'un membre (non chef) qui ajoute à l’équipe', [...parLeMembre.refusDeLaBase, ...(parLeMembre.statut === 403 && compteDe(`encore-${RUN}@repetition.invalid`) === '∅' ? [] : [`statut ${parLeMembre.statut}`])], '403, aucun compte créé', true)
}

// ── 5. agent-comptable : ses lectures, le modèle simulé ──────────────────────────────────────────────────────────────────
const AC = 'agent-comptable'
{
  const resultats: { outil: string; contenu: string; erreur: boolean }[] = []
  let appelsAuModele = 0
  monde.modele = (demande) => {
    appelsAuModele++
    const messages = demande.messages as { role: string; content: unknown }[]
    const dernier = messages.at(-1)!
    const retours = Array.isArray(dernier.content) ? (dernier.content as { type: string; tool_use_id?: string; content?: unknown; is_error?: boolean }[]).filter((c) => c.type === 'tool_result') : []
    if (retours.length > 0) {
      for (const t of retours) resultats.push({ outil: String(t.tool_use_id).replace(/^outil-/, ''), contenu: typeof t.content === 'string' ? t.content : JSON.stringify(t.content), erreur: t.is_error === true })
      return { content: [{ type: 'text', text: 'Réponse fictive.' }], stop_reason: 'end_turn', usage: { input_tokens: 300, output_tokens: 20 } }
    }
    const outils = (demande.tools as { name: string }[]).map((t) => t.name)
    return { content: outils.map((name) => ({ type: 'tool_use', id: `outil-${name}`, name, input: {} })), stop_reason: 'tool_use', usage: { input_tokens: 200, output_tokens: 30 } }
  }
  const avant = compter(`consommations_de_l_assistant where cabinet_id = '${CABINET}'`)
  const r = await appeler(AC, duNavigateur(AC, 'chef', { dossierId: D, message: 'Quelles anomalies ?' }))
  const conso = json<{ n: number; entree: number; sortie: number; compte: string | null }>(`select json_build_object('n', count(*), 'entree', sum(tokens_entree), 'sortie', sum(tokens_sortie), 'compte', max(compte::text)) from consommations_de_l_assistant where cabinet_id = '${CABINET}'`)
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== 200) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 200)}`)
  if (appelsAuModele !== 2) fautes.push(`${appelsAuModele} appel(s) au modèle`)
  if (conso.n - avant !== 2 || conso.entree !== 500 || conso.sortie !== 50 || conso.compte !== COMPTES.chef.id) fautes.push(`journal de consommation ${JSON.stringify(conso)}`)
  for (const t of resultats) if (t.erreur || /indisponible|illisible|erreur|error/i.test(t.contenu)) fautes.push(`${t.outil} : ${t.contenu.slice(0, 160)}`)
  juger('ac-outils', AC, `une question, chaque outil appelé (${resultats.map((t) => t.outil).join(', ')})`, fautes, `200, ${resultats.length} outils lus sans refus, deux appels journalisés (500/50 jetons, le compte du chef)`)
  // Le client du dossier : l'assistant est au cabinet seul.
  const c = await appeler(AC, duNavigateur(AC, 'client', { dossierId: D, message: 'Bonjour' }))
  juger('ac-client', AC, 'un client du dossier', [...c.refusDeLaBase, ...(c.statut === 404 || c.statut === 403 ? [] : [`statut ${c.statut}`])], `${c.statut}, rien au modèle`, true)
  // Le plafond de blocage du cabinet, dépassé : 402 avant tout appel au modèle.
  requete(`update cabinets set limite_ia_blocage_usd = 0.0001 where id = '${CABINET}'`)
  const appels = appelsAuModele
  const b = await appeler(AC, duNavigateur(AC, 'chef', { dossierId: D, message: 'Encore ?' }))
  juger('ac-plafond', AC, 'le plafond de blocage du cabinet dépassé', [...b.refusDeLaBase, ...(b.statut === 402 && appelsAuModele === appels ? [] : [`statut ${b.statut} ${b.texte.slice(0, 160)}, ${appelsAuModele - appels} appel(s) au modèle`])], '402, aucun appel au modèle', true)
}

// ── 6. plateforme-agreee : la plateforme du client, simulée ──────────────────────────────────────────────────────────────
// Un troisième dossier, redevable, au SIREN des statuts reçus d'exemple (src/test/cdarRecu.ts) : une facture à une entreprise s'y
// transmet, et un refus (210) de son acheteur s'y rattache. La plateforme parle le connecteur « afnor » que la fonction attend
// (`/oauth/token`, `/afnor/v1/healthcheck`, `/afnor/v1/flows/search`, `/afnor/v1/flows/<id>?docType=…`, `POST /afnor/v1/flows`),
// celle des scénarios de src/test/contratsFonctions.ts (`connexionPlateforme`, `plateformeDesAchats`, `refusALire`).
const PA = 'plateforme-agreee'
const D3 = uuid('003', 3)
const CODE3 = `fonctions-trois-${RUN}`
const SIRET3 = '12345678200010'
const SIREN_ACHETEUR = '987654324'
const HOTE_PA = 'pa.plateforme-fictive.fr'
const SECRET_PA = `secret-plateforme-${RUN}`
const ACHETEUR = { id: uuid('001', 6), email: `acheteur-${RUN}@repetition.invalid`, jeton: `jeton-acheteur-${RUN}` }
monde.sessions[ACHETEUR.jeton] = ACHETEUR.id
requete(`insert into auth.users (id, email) values ('${ACHETEUR.id}', '${ACHETEUR.email}');
  insert into dossiers (id, nom, cabinet_id, code_email, code_naf, siret, denomination_imprimee, adresse, statut_tva) values
    ('${D3}', 'FONCTIONS TROIS ${RUN}', '${CABINET}', '${CODE3}', '69.20Z', '${SIRET3}', 'Atelier fictif SARL', '3 rue Fictive 75003 Paris', 'redevable');`)
{
  const b = sous(COMPTES.chef.id, `update dossiers set ventes_par_les_factures = true where id = '${D3}' returning id;`)
  exiger(b.ok, `la bascule du troisième dossier (${b.ok ? '' : b.refus})`)
}
requete(`insert into memberships (user_id, dossier_id, role, email, droit_dossier, droit_ventes) values ('${VENDEUR.id}', '${D3}', 'client', '${VENDEUR.email}', true, true);
  insert into memberships (user_id, dossier_id, role, email, droit_dossier, droit_achats) values ('${ACHETEUR.id}', '${D3}', 'client', '${ACHETEUR.email}', true, true);`)
const AUJOURDHUI = requete(`select (now() at time zone 'Europe/Paris')::date`)
function factureDuTroisieme(n: number): { id: string; numero: string } {
  const r = sous(COMPTES.chef.id, `select x.facture_id || '|' || x.numero from enregistrer_facture('${D3}', null, ${js({
    type: 'facture', type_client: 'assujetti', tiers_nom: 'Client Démo Industries', tiers_siren: SIREN_ACHETEUR, tiers_adresse: '9 avenue Fictive 69001 Lyon',
    date_emission: AUJOURDHUI, date_echeance: requete(`select ('${AUJOURDHUI}'::date + 30)::text`),
    mentions_legales: 'Pénalités de retard au taux de 10 %, indemnité forfaitaire pour frais de recouvrement de 40 €.',
    emetteur_nom: 'Atelier fictif SARL', emetteur_siret: SIRET3, emetteur_adresse: '3 rue Fictive 75003 Paris',
    montant_ht: 100 * n, montant_tva: 20 * n, montant_ttc: 120 * n, contact_id: null, nature_operation: 'services',
  })}, ${js([{ designation: `Prestation fictive ${n}`, quantite: n, prix_unitaire_ht: 100, taux_tva: 20 }])}, true) x;`)
  exiger(r.ok, `la facture ${n} du troisième dossier (${r.ok ? '' : r.refus})`)
  const [id, numero] = (r as { sortie: string }).sortie.split('|')
  return { id, numero }
}
const F_DEPOT = factureDuTroisieme(1)
const F_INCONNUE = factureDuTroisieme(2)
const F_VENDEUR = factureDuTroisieme(3)
const F_SUPERPDP = factureDuTroisieme(4)

// La plateforme : ce qu'elle a reçu (les dépôts, sous leur identifiant de suivi), ce qu'elle rend (les achats), ses pannes.
const xmlDAchat = (numero: string, siren: string) => `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100">
<rsm:ExchangedDocument><ram:ID>${numero}</ram:ID><ram:TypeCode>380</ram:TypeCode></rsm:ExchangedDocument>
<rsm:SupplyChainTradeTransaction><ram:ApplicableHeaderTradeAgreement>
<ram:SellerTradeParty><ram:Name>Fournisseur fictif</ram:Name></ram:SellerTradeParty>
<ram:BuyerTradeParty><ram:Name>Acheteur fictif</ram:Name><ram:SpecifiedLegalOrganization><ram:ID schemeID="0002">${siren}</ram:ID></ram:SpecifiedLegalOrganization></ram:BuyerTradeParty>
</ram:ApplicableHeaderTradeAgreement></rsm:SupplyChainTradeTransaction></rsm:CrossIndustryInvoice>`
// Les dates des flux, fixées au lancement : une plateforme rend la même date d'un flux à chaque demande.
const T0_PA = Date.now()
const ilYA = (minutes: number) => new Date(T0_PA - minutes * 60_000).toISOString()
interface AchatSimule { xml: string; lisible: boolean }
const achats = new Map<string, AchatSimule>([
  ['achat-1', { xml: xmlDAchat(`FA-${RUN}-1`, SIRET3.slice(0, 9)), lisible: true }],
  ['achat-2', { xml: xmlDAchat(`FA-${RUN}-1`, SIRET3.slice(0, 9)), lisible: true }], // le même fichier sous un autre flux
  ['achat-3', { xml: xmlDAchat(`FA-${RUN}-3`, SIRET3.slice(0, 9)), lisible: false }],
  ['achat-4', { xml: xmlDAchat(`FA-${RUN}-4`, '552100554'), lisible: true }], // adressée à une autre entreprise
])
const fluxDAchat = (id: string, minutes: number) => ({
  flowId: id, flowType: 'SupplierInvoice', flowDirection: 'In', flowSyntax: 'CII', name: `facture-${id}.xml`,
  acknowledgement: { status: 'Ok' }, submittedAt: ilYA(minutes + 1), updatedAt: ilYA(minutes),
})
const depots = new Map<string, { info: { trackingId: string; sha256: string; name: string }; octets: Uint8Array; flowId: string }>()
const pannesPa = { depot: false as boolean, jetonsRefuses: 0, jetons: 0 }
let statutsRecus: { flowId: string; xml: string }[] = []
const jetonPa = `jeton-pa-${RUN}`
monde.hotes[HOTE_PA] = async (r) => {
  const u = new URL(r.url)
  if (u.pathname === '/oauth/token') {
    const basic = /^Basic (.+)$/.exec(r.headers.get('Authorization') ?? '')?.[1]
    const corps = new URLSearchParams(await r.text())
    const secret = basic ? decodeURIComponent(Buffer.from(basic, 'base64').toString('utf8').split(':')[1] ?? '') : corps.get('client_secret')
    if (secret !== SECRET_PA) { pannesPa.jetonsRefuses++; return Response.json({ error: 'invalid_client' }, { status: 401 }) }
    pannesPa.jetons++
    return Response.json({ access_token: jetonPa, token_type: 'Bearer', expires_in: 3600 })
  }
  if (r.headers.get('Authorization') !== `Bearer ${jetonPa}`) return Response.json({ errorCode: 'MISSING_TOKEN' }, { status: 401 })
  if (u.pathname === '/afnor/v1/healthcheck') return Response.json({ status: 'UP' })
  if (r.method === 'POST' && u.pathname === '/afnor/v1/flows/search') {
    const demande = (await r.json()) as { where?: { flowType?: string[]; trackingId?: string; updatedAfter?: string } }
    if (demande.where?.trackingId) {
      const d = depots.get(demande.where.trackingId)
      return Response.json({ results: d ? [{ flowId: d.flowId, trackingId: d.info.trackingId, flowType: 'CustomerInvoice', flowDirection: 'Out', flowSyntax: 'CII', acknowledgement: { status: 'Ok' }, submittedAt: ilYA(2), updatedAt: ilYA(1) }] : [] })
    }
    const types = demande.where?.flowType ?? []
    const apres = demande.where?.updatedAfter ? Date.parse(demande.where.updatedAfter) : -Infinity
    const resultats = [
      ...(types.includes('SupplierInvoice') ? [...achats.keys()].map((id, i) => fluxDAchat(id, 120 - i)) : []),
      ...(types.includes('CustomerInvoiceLC') ? statutsRecus.map((s) => ({ flowId: s.flowId, flowType: 'CustomerInvoiceLC', flowDirection: 'In', flowSyntax: 'CDAR', acknowledgement: { status: 'Ok' }, submittedAt: ilYA(91), updatedAt: ilYA(90) })) : []),
    ].filter((f) => Date.parse(f.updatedAt) > apres)
    return Response.json({ results: resultats })
  }
  if (r.method === 'POST' && u.pathname === '/afnor/v1/flows') {
    const formulaire = await r.formData()
    const info = JSON.parse(String(formulaire.get('flowInfo'))) as { trackingId: string; sha256: string; name: string }
    const fichier = formulaire.get('file') as Blob
    const flowId = `depot-${depots.size + 1}`
    depots.set(info.trackingId, { info, octets: new Uint8Array(await fichier.arrayBuffer()), flowId })
    // L'issue inconnue : la plateforme reçoit la facture, puis sa réponse se perd (un 503).
    if (pannesPa.depot) return Response.json({ errorCode: 'SERVICE_UNAVAILABLE' }, { status: 503 })
    return Response.json({ flowId }, { status: 201 })
  }
  const m = /^\/afnor\/v1\/flows\/([^/]+)$/.exec(u.pathname)
  if (r.method === 'GET' && m) {
    const id = decodeURIComponent(m[1])
    const doc = u.searchParams.get('docType')
    const achat = achats.get(id)
    if (achat) {
      if (doc === 'Metadata') return Response.json(fluxDAchat(id, 100))
      if (doc === 'Original') return new Response(achat.xml, { headers: { 'Content-Type': 'application/xml' } })
      if (doc === 'ReadableView') return achat.lisible ? new Response(`%PDF-1.4\n% achat ${id}\n%%EOF\n`, { headers: { 'Content-Type': 'application/pdf' } }) : Response.json({}, { status: 404 })
    }
    const statut = statutsRecus.find((s) => s.flowId === id)
    if (statut && doc === 'Original') return new Response(statut.xml, { headers: { 'Content-Type': 'application/xml' } })
  }
  return Response.json({ errorCode: 'NOT_FOUND' }, { status: 404 })
}
const enCorps = (qui: Qui | 'vendeur' | 'acheteur', corps: unknown) => {
  const jeton = qui === 'vendeur' ? VENDEUR.jeton : qui === 'acheteur' ? ACHETEUR.jeton : COMPTES[qui].jeton
  return new Request(`${URL_PROJET}/functions/v1/${PA}`, { method: 'POST', headers: { apikey: CLE_PUBLIABLE, Authorization: `Bearer ${jeton}`, 'Content-Type': 'application/json' }, body: JSON.stringify(corps) })
}
interface ConnexionEnBase { client_secret: string; ecrite_par: string | null; created_by: string | null; updated_at: string; recherche_depuis: string | null; derniere_recuperation: string | null; cycle_vie_depuis: string | null; cycle_vie_lu_le: string | null; url_flux: string }
const connexionPa = () => json<ConnexionEnBase | null>(`select coalesce((select to_json(c) from (select client_secret, ecrite_par, created_by, to_json(updated_at)#>>'{}' as updated_at, to_json(recherche_depuis)#>>'{}' as recherche_depuis, to_json(derniere_recuperation)#>>'{}' as derniere_recuperation,
  to_json(cycle_vie_depuis)#>>'{}' as cycle_vie_depuis, to_json(cycle_vie_lu_le)#>>'{}' as cycle_vie_lu_le, url_flux from connexions_plateformes where dossier_id = '${D3}') c), 'null')`)
/** Le secret jamais dans une réponse, ni dans un journal de la fonction. */
const fuiteDuSecret = (texte: string) => [texte, ...monde.journaux.map((j) => j.texte)].some((t) => t.includes(SECRET_PA)) ? ['le secret dans une réponse ou un journal'] : []
const ENREGISTREMENT_PA = { action: 'enregistrer', dossierId: D3, nom: 'Plateforme fictive', url_flux: `https://${HOTE_PA}/afnor`, url_jeton: `https://${HOTE_PA}/oauth/token`, client_id: `client-${RUN}`, client_secret: SECRET_PA }
let versionPa = ''
{
  const r = await appeler(PA, enCorps('chef', ENREGISTREMENT_PA))
  const c = connexionPa()
  const fautes = [...r.refusDeLaBase, ...fuiteDuSecret(r.texte)]
  const vue = (r.json as { connexion?: { version?: string; ecrite_par_le_cabinet?: unknown } } | undefined)?.connexion
  if (r.statut !== 200 || !vue) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 200)}`)
  if (!c) fautes.push('aucune connexion en base')
  else {
    if (c.client_secret !== SECRET_PA) fautes.push('le secret n’est pas celui saisi')
    if (c.ecrite_par !== COMPTES.chef.id) fautes.push(`écrite par ${c.ecrite_par} (l’attestation n’a pas pris)`)
    if (c.created_by !== COMPTES.chef.id) fautes.push(`créée par ${c.created_by}`)
    versionPa = c.updated_at
  }
  if (/avertissement/.test(r.texte)) fautes.push(`avertissement : ${r.texte.slice(0, 200)}`)
  juger('pa-enregistrer', PA, 'enregistrer la connexion (le chef)', fautes, '200, le secret en base et jamais rendu, `ecrite_par` attesté au chef par `attester_connexion_plateforme`')
}
{
  const r = await appeler(PA, enCorps('vendeur', { action: 'statut', dossierId: D3 }))
  const fautes = [...r.refusDeLaBase, ...fuiteDuSecret(r.texte)]
  if (r.statut !== 200 || !(r.json as { connexion?: unknown }).connexion) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 160)}`)
  juger('pa-statut-vendeur', PA, 'le statut, par le client « Ventes »', fautes, '200, la connexion sans son secret')
  const a = await appeler(PA, enCorps('acheteur', { action: 'statut', dossierId: D3 }))
  juger('pa-statut-acheteur', PA, 'le statut, par un accès « Achats » sans « Ventes »', [...a.refusDeLaBase, ...(a.statut === 404 ? [] : [`statut ${a.statut}`])], '404, rien lu', true)
}
{
  const jetons = pannesPa.jetons
  const r = await appeler(PA, enCorps('chef', { action: 'tester', dossierId: D3 }))
  const fautes = [...r.refusDeLaBase, ...fuiteDuSecret(r.texte)]
  if (r.statut !== 200 || (r.json as { ok?: unknown }).ok !== true) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 160)}`)
  if (pannesPa.jetons !== jetons + 1) fautes.push('le jeton n’a pas été obtenu par le secret en base')
  juger('pa-tester', PA, 'tester la connexion (le chef)', fautes, '200, le jeton obtenu par le secret lu en base, santé et recherche acceptées')
}
let jusquaPa: string | null = null
{
  const r = await appeler(PA, enCorps('chef', { action: 'lister', dossierId: D3 }))
  const corps = r.json as { flux?: { id: string }[]; complete?: boolean; jusqua?: string | null; version?: string }
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== 200 || corps.flux?.length !== 4 || corps.complete !== true || corps.version !== versionPa) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 200)}`)
  jusquaPa = corps.jusqua ?? null
  if (!jusquaPa) fautes.push('aucun point de reprise rendu')
  juger('pa-lister', PA, 'lister les factures (le chef)', fautes, '200, quatre achats, complet, la version de la connexion lue en base')
}
{
  const r = await appeler(PA, enCorps('chef', { action: 'retenir', dossierId: D3, version: versionPa, jusqua: jusquaPa }))
  const c = connexionPa()!
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== 200) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 200)}`)
  if (!c.recherche_depuis || Date.parse(c.recherche_depuis) !== Date.parse(jusquaPa!)) fautes.push(`recherche_depuis ${c.recherche_depuis} au lieu de ${jusquaPa}`)
  if (!c.derniere_recuperation) fautes.push('derniere_recuperation non posée')
  if (c.updated_at !== versionPa) fautes.push('la version de la connexion a changé (le point de reprise n’est pas une configuration)')
  juger('pa-retenir', PA, 'retenir le point de reprise', fautes, `200, recherche_depuis posé au point rendu, derniere_recuperation posée, la version inchangée`)
  const avant = c.recherche_depuis
  const recul = await appeler(PA, enCorps('chef', { action: 'retenir', dossierId: D3, version: versionPa, jusqua: ilYA(60 * 24 * 30) }))
  const apres = connexionPa()!.recherche_depuis
  juger('pa-retenir-recul', PA, 'retenir un point plus ancien', [...recul.refusDeLaBase, ...(recul.statut === 200 && apres === avant ? [] : [`statut ${recul.statut}, ${avant} → ${apres}`])], '200, le point de reprise ne recule pas')
  const perime = await appeler(PA, enCorps('chef', { action: 'retenir', dossierId: D3, version: '2020-01-01T00:00:00+00:00', jusqua: jusquaPa }))
  juger('pa-retenir-perime', PA, 'retenir sous une version périmée', [...perime.refusDeLaBase, ...(perime.statut === 409 && connexionPa()!.recherche_depuis === avant ? [] : [`statut ${perime.statut}`])], '409 « perimee », rien écrit', true)
}
interface PieceDuFlux { id: string; source: string; statut: string; type: string; uploaded_by: string; chemin: string; lisible: string | null; empreinte: string; objet: boolean; objet_lisible: boolean; age_s: number }
const piecesDuFlux = (flux: string) => json<PieceDuFlux[]>(`select coalesce(json_agg(json_build_object('id', p.id, 'source', p.source, 'statut', p.statut, 'type', p.type_piece, 'uploaded_by', p.uploaded_by,
  'chemin', p.storage_path, 'lisible', p.lisible_path, 'empreinte', p.storage_hash, 'age_s', extract(epoch from now() - p.created_at)::int,
  'objet', exists (select 1 from storage.objects o where o.bucket_id = 'pieces' and o.name = p.storage_path),
  'objet_lisible', exists (select 1 from storage.objects o where o.bucket_id = 'pieces' and o.name = p.lisible_path))), '[]')
  from pieces p where p.dossier_id = '${D3}' and p.flux_hote = '${HOTE_PA}' and p.flux_id = '${flux}'`)
const objetsDuTroisieme = () => compter(`storage.objects where bucket_id = 'pieces' and name like '${D3}/%'`)
const piecesDuTroisieme = () => compter(`pieces where dossier_id = '${D3}'`)
async function recevoir(cle: string, appel: string, qui: 'chef' | 'acheteur', flux: string, attendu: { issue: string; lisible?: boolean }) {
  const pieces = piecesDuTroisieme()
  const objets = objetsDuTroisieme()
  const r = await appeler(PA, enCorps(qui, { action: 'recevoir_achat', dossierId: D3, version: versionPa, flowId: flux }))
  const corps = r.json as { issue?: string; piece_id?: string; sans_lisible?: boolean }
  const fautes = [...r.refusDeLaBase, ...fuiteDuSecret(r.texte)]
  if (r.statut !== 200 || corps.issue !== attendu.issue) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 200)}`)
  if (attendu.issue === 'recue') {
    const p = piecesDuFlux(flux)
    const octets = new TextEncoder().encode(achats.get(flux)!.xml)
    if (p.length !== 1) fautes.push(`${p.length} pièce(s) du flux`)
    else {
      const x = p[0]
      const auteur = qui === 'chef' ? COMPTES.chef.id : ACHETEUR.id
      if (x.id !== corps.piece_id) fautes.push('la pièce rendue n’est pas celle en base')
      if (x.source !== 'plateforme' || x.statut !== 'a_valider' || x.type !== 'achat' || x.uploaded_by !== auteur) fautes.push(`pièce ${JSON.stringify(x)}`)
      if (x.empreinte !== sha(octets)) fautes.push('l’empreinte n’est pas celle de l’original')
      if (!cleDuDossier(D3, 'txt').test(x.chemin) || !x.objet) fautes.push(`original ${x.chemin}, objet ${x.objet}`)
      if (attendu.lisible) { if (!x.lisible || !cleDuDossier(D3, 'pdf').test(x.lisible) || !x.objet_lisible) fautes.push(`version lisible ${x.lisible}, objet ${x.objet_lisible}`) }
      else if (x.lisible !== null || corps.sans_lisible !== true) fautes.push(`version lisible ${x.lisible} alors que la plateforme n’en rend pas`)
      if (x.age_s < 0 || x.age_s > 300) fautes.push(`created_at à ${x.age_s} s`)
    }
    const attenduObjets = objets + (attendu.lisible ? 2 : 1)
    if (objetsDuTroisieme() !== attenduObjets) fautes.push(`${objetsDuTroisieme() - objets} objet(s) de plus au seau`)
  } else {
    if (piecesDuTroisieme() !== pieces) fautes.push(`${piecesDuTroisieme() - pieces} pièce(s) de plus`)
    if (objetsDuTroisieme() !== objets) fautes.push(`${objetsDuTroisieme() - objets} objet(s) de plus au seau`)
  }
  juger(cle, PA, appel, fautes, attendu.issue === 'recue'
    ? `200 « recue », la pièce « à valider » écrite par le serveur (source plateforme, auteur ${qui === 'chef' ? 'le chef' : 'l’accès « Achats »'}), l’original en .txt${attendu.lisible ? ' et la version lisible en .pdf' : ', sans version lisible'} au seau`
    : `200 « ${attendu.issue} », ni pièce ni objet`)
}
await recevoir('pa-recevoir-chef', 'recevoir un achat (le chef)', 'chef', 'achat-1', { issue: 'recue', lisible: true })
await recevoir('pa-deja-recue', 'recevoir le même flux', 'chef', 'achat-1', { issue: 'deja_recue' })
await recevoir('pa-doublon', 'recevoir le même fichier sous un autre flux', 'chef', 'achat-2', { issue: 'doublon' })
await recevoir('pa-recevoir-acheteur', 'recevoir un achat (l’accès « Achats »)', 'acheteur', 'achat-3', { issue: 'recue', lisible: false })
await recevoir('pa-autre-entreprise', 'recevoir un achat adressé à une autre entreprise', 'acheteur', 'achat-4', { issue: 'autre_entreprise' })
{
  const avant = connexionPa()!
  const r = await appeler(PA, enCorps('acheteur', { action: 'lister_achats', dossierId: D3 }))
  const corps = r.json as { flux?: { id: string; deja_recue: boolean }[] }
  const recues = (corps.flux ?? []).filter((f) => f.deja_recue).map((f) => f.id).sort().join(',')
  const fautes = [...r.refusDeLaBase, ...fuiteDuSecret(r.texte)]
  if (r.statut !== 200 || recues !== 'achat-1,achat-3') fautes.push(`statut ${r.statut}, déjà reçues : ${recues} ${r.texte.slice(0, 160)}`)
  if (connexionPa()!.recherche_depuis !== avant.recherche_depuis) fautes.push('le point de reprise du cabinet a bougé')
  juger('pa-lister-achats', PA, 'lister les achats (l’accès « Achats »)', fautes, '200, « déjà reçue » lu en base pour achat-1 et achat-3, le point de reprise du cabinet intact')
  const v = await appeler(PA, enCorps('vendeur', { action: 'recevoir_achat', dossierId: D3, version: versionPa, flowId: 'achat-4' }))
  juger('pa-recevoir-vendeur', PA, 'recevoir un achat (le client « Ventes », sans « Achats »)', [...v.refusDeLaBase, ...(v.statut === 404 ? [] : [`statut ${v.statut}`])], '404, rien lu ni écrit', true)
  const l = await appeler(PA, enCorps('acheteur', { action: 'lister', dossierId: D3 }))
  juger('pa-lister-acheteur', PA, '« lister » (au cabinet seul), par l’accès « Achats »', [...l.refusDeLaBase, ...(l.statut === 404 ? [] : [`statut ${l.statut}`])], '404', true)
}
interface TransmissionEnBase { id: string; etat: string; canal: string; hote: string | null; flux_id: string | null; sha256: string | null; cree_par: string | null; detail: string | null }
const transmissionsDe = (facture: string) => json<TransmissionEnBase[]>(`select coalesce(json_agg(json_build_object('id', id, 'etat', etat, 'canal', canal, 'hote', hote, 'flux_id', flux_id, 'sha256', sha256, 'cree_par', cree_par, 'detail', detail) order by cree_le), '[]') from transmissions_factures where facture_id = '${facture}'`)
// Le refus de la garde des transmissions à la réservation (25/12/2026) : un refus définitif, 409, sous la phrase de la FONCTION —
// jamais le texte de la base, ni à l'écran ni au journal (CLAUDE.md, lot 4). La raison levée est celle d'une facture refusée (210).
const REFUS_D_UNE_FACTURE_REFUSEE = REFUS_DE_LA_GARDE_DES_TRANSMISSIONS[2]
const reservationRefuseeDite = (r: { statut: number; texte: string; json: unknown; journaux?: { texte: string }[] }) => [
  ...(r.statut === 409 && (r.json as { error?: unknown }).error === REFUS_D_UNE_FACTURE_REFUSEE.phrase ? [] : [`statut ${r.statut} ${r.texte.slice(0, 200)}`]),
  ...(r.texte.includes(REFUS_D_UNE_FACTURE_REFUSEE.raison) ? ['le texte de la base rendu'] : []),
]
async function deposer(cle: string, appel: string, qui: 'chef' | 'vendeur', facture: { id: string; numero: string }, attendu: { etat: 'depose' | 'envoi' }) {
  const nbDepots = depots.size
  const r = await appeler(PA, enCorps(qui, { action: 'deposer', dossierId: D3, version: versionPa, factureId: facture.id }))
  const t = transmissionsDe(facture.id)
  const fautes = [...r.refusDeLaBase, ...fuiteDuSecret(r.texte)]
  if (r.statut !== 200) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 300)}`)
  if (depots.size !== nbDepots + 1) fautes.push(`${depots.size - nbDepots} dépôt(s) reçu(s) par la plateforme`)
  if (t.length !== 1) fautes.push(`${t.length} transmission(s) en base`)
  else {
    const x = t[0]
    const recu = depots.get(x.id)
    if (!recu) fautes.push('la plateforme n’a pas reçu l’identifiant de suivi de la transmission réservée (elle n’était pas réservée avant l’envoi ?)')
    else {
      if (x.sha256 !== sha(recu.octets) || recu.info.sha256 !== x.sha256) fautes.push('l’empreinte en base n’est pas celle du fichier reçu')
      if (!new TextDecoder().decode(recu.octets).includes(`<ram:ID>${facture.numero}</ram:ID>`)) fautes.push('le CII reçu ne porte pas le numéro de la facture')
      if (attendu.etat === 'depose' && x.flux_id !== recu.flowId) fautes.push(`flux ${x.flux_id} au lieu de ${recu.flowId}`)
    }
    if (x.etat !== attendu.etat || x.canal !== 'plateforme' || x.hote !== HOTE_PA) fautes.push(`transmission ${JSON.stringify(x)}`)
    if (x.cree_par !== (qui === 'chef' ? COMPTES.chef.id : VENDEUR.id)) fautes.push(`cree_par ${x.cree_par}`)
    if (attendu.etat === 'envoi' && (x.flux_id !== null || !x.detail)) fautes.push(`issue inconnue mal dite : ${JSON.stringify(x)}`)
  }
  juger(cle, PA, appel, fautes, attendu.etat === 'depose'
    ? `200, la transmission réservée avant l’envoi (son identifiant reçu comme identifiant de suivi), « depose » au flux rendu, l’empreinte du CII reçu, cree_par ${qui === 'chef' ? 'le chef' : 'le client « Ventes »'}`
    : '200, la plateforme a répondu 503 : la transmission reste « envoi », sans flux, son détail dit l’issue inconnue')
  return t[0]
}
await deposer('pa-deposer', 'déposer une facture validée (le chef)', 'chef', F_DEPOT, { etat: 'depose' })
{
  const nbDepots = depots.size
  const r = await appeler(PA, enCorps('chef', { action: 'deposer', dossierId: D3, version: versionPa, factureId: F_DEPOT.id }))
  const fautes = [...r.refusDeLaBase.filter((x) => !/23505/.test(x))]
  if (r.statut !== 409 || (r.json as { deja?: unknown }).deja !== true) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 200)}`)
  if (depots.size !== nbDepots) fautes.push('un second dépôt parti chez la plateforme')
  if (transmissionsDe(F_DEPOT.id).length !== 1) fautes.push('une seconde transmission')
  juger('pa-deposer-deux', PA, 'déposer la même facture une seconde fois', fautes, '409 « deja » : l’index unique des transmissions actives refuse la réservation (23505), rien ne part', true)
}
pannesPa.depot = true
const tInconnue = await deposer('pa-issue-inconnue', 'déposer, la réponse de la plateforme perdue (503)', 'chef', F_INCONNUE, { etat: 'envoi' })
pannesPa.depot = false
{
  const r = await appeler(PA, enCorps('chef', { action: 'suivre', dossierId: D3, transmissionId: tInconnue?.id }))
  const t = transmissionsDe(F_INCONNUE.id)
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== 200) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 200)}`)
  if (t.length !== 1 || t[0].etat !== 'accepte' || t[0].flux_id !== depots.get(t[0].id)?.flowId) fautes.push(`transmission ${JSON.stringify(t)}`)
  juger('pa-suivre', PA, 'suivre le dépôt à l’issue inconnue', fautes, '200, retrouvé par son identifiant de suivi : « envoi » → « accepte », son flux posé (le déclencheur accepte l’avancée)')
  const encore = await appeler(PA, enCorps('chef', { action: 'suivre', dossierId: D3, transmissionId: t[0]?.id }))
  juger('pa-suivre-fini', PA, 'suivre une transmission acceptée', [...encore.refusDeLaBase, ...(encore.statut === 200 && transmissionsDe(F_INCONNUE.id)[0]?.etat === 'accepte' ? [] : [`statut ${encore.statut}`])], '200, rien ne change')
}
await deposer('pa-deposer-vendeur', 'déposer une facture (le client « Ventes »)', 'vendeur', F_VENDEUR, { etat: 'depose' })
{
  // Le refus (210) de l'acheteur, sur la facture déposée : le message d'exemple, remis au numéro et aux dates de la facture.
  const jour = AUJOURDHUI.replaceAll('-', '')
  statutsRecus = [{
    flowId: `statut-210-${RUN}`,
    xml: messageRecu('refus-210.xml').replaceAll('F2027-0042', F_DEPOT.numero).replaceAll('20271001091500', `${jour}000100`)
      .replaceAll('20271001000000', `${jour}000000`).replaceAll('20271008143000', `${jour}000200`),
  }]
  const r = await appeler(PA, enCorps('chef', { action: 'relever', dossierId: D3 }))
  const lus = json<{ code: string; facture_id: string | null; lu_par: string; hote: string; flux_id: string }[]>(`select coalesce(json_agg(json_build_object('code', code, 'facture_id', facture_id, 'lu_par', lu_par, 'hote', hote, 'flux_id', flux_id)), '[]') from statuts_factures_recus where dossier_id = '${D3}'`)
  const c = connexionPa()!
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== 200 || (r.json as { complete?: unknown }).complete !== true || (r.json as { erreur_reprise?: unknown }).erreur_reprise !== null) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 300)}`)
  if (lus.length !== 1 || lus[0].code !== '210' || lus[0].facture_id !== F_DEPOT.id || lus[0].lu_par !== COMPTES.chef.id || lus[0].hote !== HOTE_PA) fautes.push(`statuts ${JSON.stringify(lus)} ${r.texte.slice(0, 300)}`)
  if (!c.cycle_vie_depuis || !c.cycle_vie_lu_le) fautes.push(`cycle_vie_depuis ${c.cycle_vie_depuis}, lu le ${c.cycle_vie_lu_le}`)
  juger('pa-relever', PA, 'relever les statuts (un refus 210)', fautes, '200, le statut écrit une fois, rattaché à la facture par son numéro, son année et le SIREN figé, `lu_par` le chef ; le point de reprise des statuts posé')
  const depuis = c.cycle_vie_depuis
  const encore = await appeler(PA, enCorps('vendeur', { action: 'relever', dossierId: D3, depuisLeDebut: true }))
  const n = compter(`statuts_factures_recus where dossier_id = '${D3}'`)
  {
    // Redéposer la facture que son acheteur vient de refuser : la garde des transmissions refuse sa réservation (23514), avant l'index
    // des transmissions actives ; la fonction le dit à SES mots, rien ne part chez la plateforme.
    const nbDepots = depots.size
    const refus = await appeler(PA, enCorps('chef', { action: 'deposer', dossierId: D3, version: versionPa, factureId: F_DEPOT.id }))
    const fautes = [...refus.refusDeLaBase.filter((x) => !/^transmissions_factures 23514 Une facture refusée ou rejetée/.test(x)), ...reservationRefuseeDite(refus)]
    if (depots.size !== nbDepots || transmissionsDe(F_DEPOT.id).length !== 1) fautes.push('un second dépôt parti, ou une seconde transmission')
    juger('pa-refusee', PA, 'redéposer une facture refusée par son acheteur (210)', fautes, '409, la garde de la base refuse la réservation (23514) et la fonction le dit à SES mots (le remède : un avoir interne, puis une nouvelle facture), jamais le texte de la base ; rien de déposé', true)
  }
  juger('pa-relever-deux', PA, 'relever depuis le début (le client « Ventes »)', [...encore.refusDeLaBase.filter((x) => !/23505/.test(x)), ...(encore.statut === 200 && n === 1 && connexionPa()!.cycle_vie_depuis === depuis ? [] : [`statut ${encore.statut}, ${n} statut(s), ${depuis} → ${connexionPa()!.cycle_vie_depuis}`])], '200, le statut reconnu (déjà lu), aucun second, le point de reprise inchangé')
}
// LE CYCLE DE VIE, SUITE (25/12/2026, la passe de l'e-reporting) : un rejet 213 de la plateforme sur la facture déposée par le
// client « Ventes », un 601 sur un encaissement transmis (son effet appartient à d6 : il se dit, il ne s'attache à aucune facture),
// et un refus 210 d'une facture que le dossier ne connaît pas (ce qui ne se rattache pas se dit et ne se garde pas). Le 213
// vise une CINQUIÈME facture, déposée ici : celles des étapes suivantes (Super PDP, l'avoir) restent ce qu'elles étaient.
const F_REJET = factureDuTroisieme(5)
await deposer('pa-deposer-rejet', 'déposer une cinquième facture, que la plateforme rejettera (le client « Ventes »)', 'vendeur', F_REJET, { etat: 'depose' })
let statutsGardesDuTroisieme = 1
{
  const jour = AUJOURDHUI.replaceAll('-', '')
  const aJour = (xml: string) => xml.replaceAll('20271001000000', `${jour}000000`).replaceAll('20271002003000', `${jour}000300`)
    .replaceAll('20271002080000', `${jour}000400`).replaceAll('20271105093000', `${jour}000500`).replaceAll('20271105093500', `${jour}000600`)
    .replaceAll('20271105120000', `${jour}000700`)
  statutsRecus = [
    { flowId: `statut-213-${RUN}`, xml: aJour(messageRecu('rejet-213.xml')).replaceAll('F2027-0043', F_REJET.numero) },
    { flowId: `statut-601-${RUN}`, xml: aJour(messageRecu('rejet-601.xml')) },
    { flowId: `statut-210-inconnu-${RUN}`, xml: messageRecu('refus-210.xml').replaceAll('F2027-0042', `F-INCONNUE-${RUN}`)
      .replaceAll('20271001091500', `${jour}000100`).replaceAll('20271001000000', `${jour}000000`).replaceAll('20271008143000', `${jour}000200`) },
  ]
  const avant = compter(`statuts_factures_recus where dossier_id = '${D3}'`)
  const r = await appeler(PA, enCorps('chef', { action: 'relever', dossierId: D3, depuisLeDebut: true }))
  const issues = ((r.json as { issues?: { flux: string; issue: string; facture_id?: string; code?: string | null; ecart?: string }[] }).issues ?? [])
  const issue = (flux: string) => issues.find((x) => x.flux === flux)
  const lus = json<{ code: string; facture_id: string | null; flux_id: string }[]>(`select coalesce(json_agg(json_build_object('code', code, 'facture_id', facture_id, 'flux_id', flux_id)), '[]') from statuts_factures_recus where dossier_id = '${D3}' and flux_id like 'statut-%-${RUN}' and flux_id <> 'statut-210-${RUN}'`)
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== 200) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 300)}`)
  const i213 = issue(`statut-213-${RUN}`), i601 = issue(`statut-601-${RUN}`), iInc = issue(`statut-210-inconnu-${RUN}`)
  if (i213?.issue !== 'garde' || i213.facture_id !== F_REJET.id || i213.code !== '213') fautes.push(`le 213 : ${JSON.stringify(i213)}`)
  if (!lus.some((l) => l.code === '213' && l.facture_id === F_REJET.id)) fautes.push(`le 213 absent de la base (${JSON.stringify(lus)})`)
  if (iInc?.issue !== 'ecarte' || lus.some((l) => l.flux_id === `statut-210-inconnu-${RUN}`)) fautes.push(`le 210 d’une facture inconnue : ${JSON.stringify(iInc)}, ${lus.length} statut(s) en base`)
  if (i601 == null || (i601.issue === 'garde' && i601.facture_id != null)) fautes.push(`le 601 : ${JSON.stringify(i601)}`)
  juger('pa-relever-cycle', PA, 'relever un 213, un 601 et un 210 d’une facture inconnue', fautes,
    `200 : le 213 gardé et rattaché à la facture du client « Ventes » ; le 601 « ${i601?.issue}${i601?.ecart ? ` (${i601.ecart})` : ''} » ; le 210 inconnu écarté (« ${iInc?.ecart} »), rien gardé de lui ; ${compter(`statuts_factures_recus where dossier_id = '${D3}'`) - avant} statut(s) de plus en base`)
  // Le rejet 213 vaut refus : la facture rejetée ne se redépose pas (la garde des transmissions, comme pour le 210).
  statutsGardesDuTroisieme = compter(`statuts_factures_recus where dossier_id = '${D3}'`)
  const nbDepots = depots.size
  const redepot = await appeler(PA, enCorps('vendeur', { action: 'deposer', dossierId: D3, version: versionPa, factureId: F_REJET.id }))
  juger('pa-rejetee-213', PA, 'redéposer la facture rejetée (213), par le client « Ventes »',
    [...redepot.refusDeLaBase.filter((x) => !/^transmissions_factures 23514 /.test(x)), ...(redepot.statut === 409 && depots.size === nbDepots ? [] : [`statut ${redepot.statut} ${redepot.texte.slice(0, 200)}, ${depots.size - nbDepots} dépôt(s)`])],
    '409, la garde des transmissions refuse, rien ne part', true)
}
{
  const pieces = piecesDuTroisieme()
  const r = await appeler(PA, enCorps('chef', { action: 'telecharger', dossierId: D3, version: versionPa, flowId: 'achat-4', document: 'original' }))
  const contenu = (r.json as { contenu?: string }).contenu
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== 200 || !contenu || Buffer.from(contenu, 'base64').toString('utf8') !== achats.get('achat-4')!.xml) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 200)}`)
  if (piecesDuTroisieme() !== pieces) fautes.push('une pièce écrite par un téléchargement')
  juger('pa-telecharger', PA, 'télécharger un original (le chef)', fautes, '200, l’original rendu à l’octet, rien écrit')
}
{
  const r = await appeler(PA, enCorps('chef', { action: 'repartir', dossierId: D3, version: versionPa }))
  const c = connexionPa()!
  juger('pa-repartir', PA, 'repartir du début', [...r.refusDeLaBase, ...(r.statut === 200 && c.recherche_depuis === null && c.derniere_recuperation !== null && c.updated_at === versionPa ? [] : [`statut ${r.statut}, ${JSON.stringify(c)}`])], '200, recherche_depuis effacé, la dernière récupération et la version gardées')
}
{
  // Le client « Ventes » réenregistre la connexion (EC-Q4) : la base efface l'auteur, et la réception par l'accès « Achats » se ferme.
  const r = await appeler(PA, enCorps('vendeur', { ...ENREGISTREMENT_PA, nom: 'Plateforme fictive du client', client_secret: '' }))
  const c = connexionPa()!
  const fautes = [...r.refusDeLaBase, ...fuiteDuSecret(r.texte)]
  if (r.statut !== 200) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 200)}`)
  if (c.ecrite_par !== null || c.client_secret !== SECRET_PA) fautes.push(`écrite par ${c.ecrite_par}, secret ${c.client_secret === SECRET_PA ? 'gardé' : 'changé'}`)
  juger('pa-enregistrer-vendeur', PA, 'réenregistrer sous un autre nom, secret gardé (le client « Ventes »)', fautes, '200, le secret gardé, l’auteur effacé par la base (la configuration a changé)')
  versionPa = c.updated_at
  const l = await appeler(PA, enCorps('acheteur', { action: 'lister_achats', dossierId: D3 }))
  juger('pa-achats-hors-du-cabinet', PA, 'lister les achats sur une connexion écrite par un client', [...l.refusDeLaBase, ...(l.statut === 409 && (l.json as { raison?: string }).raison === 'connexion_hors_du_cabinet' ? [] : [`statut ${l.statut} ${l.texte.slice(0, 160)}`])], '409 « connexion_hors_du_cabinet », rien chez la plateforme', true)
  const vol = await appeler(PA, enCorps('vendeur', { ...ENREGISTREMENT_PA, url_jeton: 'https://ailleurs.exemple-fictif.fr/oauth/token', client_secret: '' }))
  juger('pa-adresse-changee', PA, 'une adresse des jetons changée sans ressaisir le secret', [...vol.refusDeLaBase, ...(vol.statut === 400 && connexionPa()!.url_flux === ENREGISTREMENT_PA.url_flux && connexionPa()!.updated_at === versionPa ? [] : [`statut ${vol.statut}`])], '400, rien écrit : le secret ne part pas vers une adresse pour laquelle il n’a pas été saisi', true)
}

// ── 7. superpdp-credentials, superpdp-emit, superpdp-sync : Super PDP, simulée ──────────────────────────────────────────────
// Le même troisième dossier, après la plateforme du client : ses identifiants, la facture déjà déposée par la plateforme (une
// transmission active, tous canaux confondus), une facture neuve envoyée et actualisée, deux factures importées. Super PDP parle
// comme les scénarios de contratsFonctions.ts (`superPdp`, `superPdpQuiRecoit`).
const SPC = 'superpdp-credentials'
const SPE = 'superpdp-emit'
const SPS = 'superpdp-sync'
const SECRET_SP = `secret-superpdp-${RUN}`
const jetonSp = `jeton-superpdp-${RUN}`
const etatSp = { envoyees: [] as { externe: string; xml: string }[], recue202: false, validations: 0, mode: 'normal' as 'normal' | 'muet' | 'refus' }
// Le refus de Super PDP (7 bis) : un texte anglais d'un tiers, qui ne doit jamais revenir ni au navigateur ni au journal (lot 4).
const MESSAGE_ANGLAIS_SP = `Invalid invoice: seller VAT number mismatch ${RUN}`
monde.hotes['api.superpdp.tech'] = async (r) => {
  const u = new URL(r.url)
  if (u.pathname === '/oauth2/token') {
    return new URLSearchParams(await r.text()).get('client_secret') === SECRET_SP
      ? Response.json({ access_token: jetonSp }) : Response.json({ error: 'invalid_client' }, { status: 401 })
  }
  // Le validateur se demande sans jeton, comme superpdp-emit l'appelle (et comme `superPdpQuiRecoit` le sert).
  if (r.method === 'POST' && u.pathname === '/v1.beta/validation_reports') { etatSp.validations++; return Response.json({ data: [{ is_valid: true, subreports: [] }] }) }
  if (r.headers.get('Authorization') !== `Bearer ${jetonSp}`) return Response.json({ error: 'unauthorized' }, { status: 401 })
  if (r.method === 'POST' && u.pathname === '/v1.beta/invoices') {
    if (etatSp.mode === 'refus') return Response.json({ error: { message: MESSAGE_ANGLAIS_SP } }, { status: 422 })
    etatSp.envoyees.push({ externe: u.searchParams.get('external_id') ?? '', xml: await r.text() })
    // L'issue inconnue : Super PDP reçoit la facture, puis sa réponse se perd (un 503).
    if (etatSp.mode === 'muet') return Response.json({ error: 'unavailable' }, { status: 503 })
    return Response.json({ id: etatSp.envoyees.length === 1 ? 43 : 100 + etatSp.envoyees.length }, { status: 201 })
  }
  if (r.method === 'GET' && u.pathname === '/v1.beta/invoices') return Response.json({ data: [{ id: 7, direction: 'in' }, { id: 8, direction: 'out' }], has_after: false })
  if (u.pathname === '/v1.beta/invoices/43') {
    return Response.json({ id: 43, events: [
      { id: 1, status_code: 'fr:200', status_text: 'Déposée', created_at: ilYA(30) },
      ...(etatSp.recue202 ? [{ id: 2, status_code: 'fr:202', status_text: 'Reçue', created_at: ilYA(10) }] : []),
    ] })
  }
  const detail = /^\/v1\.beta\/invoices\/([78])$/.exec(u.pathname)
  if (detail) {
    const achat = detail[1] === '7'
    return Response.json({ id: Number(detail[1]), direction: achat ? 'in' : 'out', en_invoice: {
      number: `SP-${RUN}-${detail[1]}`, issue_date: AUJOURDHUI, seller: { name: achat ? 'Fournisseur Super PDP fictif' : 'Atelier fictif SARL' }, buyer: { name: achat ? 'Atelier fictif SARL' : 'Client Super PDP fictif' },
      totals: { total_without_vat: '10.00', total_vat_amount: { value: '2.00', currency_code: 'EUR' }, total_with_vat: '12.00' },
    } })
  }
  return Response.json({ error: 'introuvable' }, { status: 404 })
}
const versSp = (slug: string, qui: Qui | 'vendeur' | 'acheteur', corps: unknown) => {
  const jeton = qui === 'vendeur' ? VENDEUR.jeton : qui === 'acheteur' ? ACHETEUR.jeton : COMPTES[qui].jeton
  return new Request(`${URL_PROJET}/functions/v1/${slug}`, { method: 'POST', headers: { apikey: CLE_PUBLIABLE, Authorization: `Bearer ${jeton}`, 'Content-Type': 'application/json' }, body: JSON.stringify(corps) })
}
const identifiantsSp = () => json<{ client_id: string; client_secret: string; updated_at: string } | null>(`select coalesce((select to_json(c) from (select client_id, client_secret, to_json(updated_at)#>>'{}' as updated_at from superpdp_credentials where dossier_id = '${D3}') c), 'null')`)
const fuiteSp = (texte: string) => [texte, ...monde.journaux.map((j) => j.texte)].some((t) => t.includes(SECRET_SP)) ? ['le secret Super PDP dans une réponse ou un journal'] : []
{
  const avant = await appeler(SPC, versSp(SPC, 'chef', { dossierId: D3, action: 'status' }))
  juger('spc-statut-vide', SPC, 'le statut, aucun identifiant', [...avant.refusDeLaBase, ...(avant.statut === 200 && (avant.json as { configured?: unknown }).configured === false ? [] : [`statut ${avant.statut} ${avant.texte.slice(0, 160)}`])], '200 « configured: false », lu en base')
  const r = await appeler(SPC, versSp(SPC, 'chef', { dossierId: D3, action: 'save', client_id: `client-sp-${RUN}`, client_secret: SECRET_SP }))
  const c = identifiantsSp()
  juger('spc-save', SPC, 'enregistrer les identifiants (le chef)', [...r.refusDeLaBase, ...fuiteSp(r.texte), ...(r.statut === 200 && c?.client_secret === SECRET_SP ? [] : [`statut ${r.statut} ${r.texte.slice(0, 200)}, ${c ? 'secret autre' : 'aucune ligne'}`])], '200, la ligne écrite par l’upsert sur la clé primaire, le secret jamais rendu')
  const v = await appeler(SPC, versSp(SPC, 'vendeur', { dossierId: D3, action: 'save', client_id: `client-sp-${RUN}-bis`, client_secret: SECRET_SP }))
  const c2 = identifiantsSp()
  juger('spc-save-vendeur', SPC, 'les réenregistrer (le client « Ventes », EC-Q4)', [...v.refusDeLaBase, ...fuiteSp(v.texte), ...(v.statut === 200 && c2?.client_id === `client-sp-${RUN}-bis` && compter(`superpdp_credentials where dossier_id = '${D3}'`) === 1 ? [] : [`statut ${v.statut} ${v.texte.slice(0, 200)}, ${JSON.stringify(c2?.client_id)}`])], '200, la même ligne mise à jour (conflit sur la clé primaire), une seule')
  const a = await appeler(SPC, versSp(SPC, 'acheteur', { dossierId: D3, action: 'status' }))
  juger('spc-acheteur', SPC, 'le statut, par l’accès « Achats »', [...a.refusDeLaBase, ...(a.statut === 404 ? [] : [`statut ${a.statut}`])], '404', true)
  const s = await appeler(SPC, versSp(SPC, 'vendeur', { dossierId: D3, action: 'status' }))
  juger('spc-statut', SPC, 'le statut (le client « Ventes »)', [...s.refusDeLaBase, ...fuiteSp(s.texte), ...(s.statut === 200 && (s.json as { configured?: unknown }).configured === true ? [] : [`statut ${s.statut}`])], '200 « configured: true », sans le secret')
}
{
  // La réception par l'accès « Achats » se ferme devant Super PDP configurée (le cabinet a réécrit la connexion, attestée).
  const e = await appeler(PA, enCorps('chef', { ...ENREGISTREMENT_PA, nom: 'Plateforme fictive', client_secret: '' }))
  exiger(e.statut === 200 && connexionPa()?.ecrite_par === COMPTES.chef.id, `la connexion réenregistrée par le chef (${e.statut} ${e.texte.slice(0, 160)})`)
  const l = await appeler(PA, enCorps('acheteur', { action: 'lister_achats', dossierId: D3 }))
  juger('pa-achats-superpdp', PA, 'lister les achats, Super PDP configurée', [...l.refusDeLaBase, ...(l.statut === 409 && (l.json as { raison?: string }).raison === 'superpdp' ? [] : [`statut ${l.statut} ${l.texte.slice(0, 160)}`])], '409 « superpdp », lu en base sous la clé du service', true)
}
const factureSp = (id: string) => json<{ superpdp_invoice_id: number | null; superpdp_dernier_statut: string | null }>(`select json_build_object('superpdp_invoice_id', superpdp_invoice_id, 'superpdp_dernier_statut', superpdp_dernier_statut) from factures_emises where id = '${id}'`)
const evenementsSp = (id: string) => compter(`facture_superpdp_events where facture_id = '${id}'`)
{
  const envoyees = etatSp.envoyees.length
  const r = await appeler(SPE, versSp(SPE, 'chef', { dossierId: D3, factureId: F_VENDEUR.id, action: 'envoyer' }))
  const fautes = [...r.refusDeLaBase.filter((x) => !/23505/.test(x))]
  if (r.statut !== 409 || (r.json as { deja?: unknown }).deja !== true) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 200)}`)
  if (etatSp.envoyees.length !== envoyees || transmissionsDe(F_VENDEUR.id).length !== 1) fautes.push('envoyée par Super PDP, ou une seconde transmission')
  juger('spe-deja-deposee', SPE, 'envoyer une facture déjà déposée par la plateforme du client', fautes, '409 « deja » : la réservation refusée par l’index des transmissions actives, tous canaux (23505), rien d’envoyé', true)
}
{
  // La facture que son acheteur a refusée (le 210 relevé plus haut) : la garde des transmissions refuse sa réservation (23514).
  const envoyees = etatSp.envoyees.length
  const r = await appeler(SPE, versSp(SPE, 'chef', { dossierId: D3, factureId: F_DEPOT.id, action: 'envoyer' }))
  const garde = r.refusDeLaBase.filter((x) => !/^transmissions_factures 23514 Une facture refusée ou rejetée/.test(x))
  const fautes = [...garde, ...reservationRefuseeDite(r)]
  if (etatSp.envoyees.length !== envoyees || transmissionsDe(F_DEPOT.id).length !== 1) fautes.push('envoyée par Super PDP, ou une seconde transmission')
  juger('spe-refusee', SPE, 'envoyer une facture refusée par son acheteur (210)', fautes, '409, la garde de la base refuse la réservation (23514) et la fonction le dit à SES mots (le remède : un avoir interne, puis une nouvelle facture), jamais le texte de la base ; rien d’envoyé', true)
}
{
  const r = await appeler(SPE, versSp(SPE, 'chef', { dossierId: D3, factureId: F_SUPERPDP.id, action: 'envoyer' }))
  const t = transmissionsDe(F_SUPERPDP.id)
  const f = factureSp(F_SUPERPDP.id)
  const fautes = [...r.refusDeLaBase, ...fuiteSp(r.texte)]
  if (r.statut !== 200 || (r.json as { superpdp_invoice_id?: unknown }).superpdp_invoice_id !== 43 || /avertissement/.test(r.texte)) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 300)}`)
  const envoi = etatSp.envoyees.at(-1)
  if (!envoi || envoi.externe !== F_SUPERPDP.id || !envoi.xml.includes(`<ram:ID>${F_SUPERPDP.numero}</ram:ID>`)) fautes.push('Super PDP n’a pas reçu le CII de la facture')
  if (t.length !== 1 || t[0].canal !== 'superpdp' || t[0].etat !== 'depose' || t[0].flux_id !== '43' || t[0].cree_par !== COMPTES.chef.id || (envoi && t[0].sha256 !== sha(new TextEncoder().encode(envoi.xml)))) fautes.push(`transmission ${JSON.stringify(t)}`)
  if (f.superpdp_invoice_id !== 43 || f.superpdp_dernier_statut !== 'fr:200') fautes.push(`la facture porte ${JSON.stringify(f)} (la garde de la facture figée refuse-t-elle ces colonnes ?)`)
  if (evenementsSp(F_SUPERPDP.id) !== 1) fautes.push(`${evenementsSp(F_SUPERPDP.id)} événement(s) gardé(s)`)
  juger('spe-envoyer', SPE, 'envoyer une facture validée (le chef)', fautes, '200, la transmission réservée puis « depose » au numéro 43, son empreinte celle du CII reçu ; la facture figée reçoit son numéro et son dernier statut ; l’événement gardé')
}
{
  etatSp.recue202 = true
  const r = await appeler(SPE, versSp(SPE, 'vendeur', { dossierId: D3, factureId: F_SUPERPDP.id, action: 'actualiser' }))
  const t = transmissionsDe(F_SUPERPDP.id)
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== 200 || (r.json as { dernier_statut?: unknown }).dernier_statut !== 'fr:202') fautes.push(`statut ${r.statut} ${r.texte.slice(0, 200)}`)
  if (evenementsSp(F_SUPERPDP.id) !== 2) fautes.push(`${evenementsSp(F_SUPERPDP.id)} événement(s) (l’upsert qui ignore les doublons ?)`)
  if (factureSp(F_SUPERPDP.id).superpdp_dernier_statut !== 'fr:202') fautes.push(`dernier statut ${factureSp(F_SUPERPDP.id).superpdp_dernier_statut}`)
  if (t[0]?.etat !== 'accepte') fautes.push(`transmission ${t[0]?.etat}`)
  juger('spe-actualiser', SPE, 'actualiser (le client « Ventes »)', fautes, '200, « fr:202 » : deux événements (le premier ignoré au conflit), le dernier statut sur la facture, la transmission « accepte »')
  const a = await appeler(SPE, versSp(SPE, 'acheteur', { dossierId: D3, factureId: F_SUPERPDP.id, action: 'actualiser' }))
  juger('spe-acheteur', SPE, 'actualiser, par l’accès « Achats »', [...a.refusDeLaBase, ...(a.statut === 404 ? [] : [`statut ${a.statut}`])], '404', true)
}
interface PieceSp { id: number; source: string; type: string; statut: string; tiers: string | null; ttc: number | null; objet: boolean; chemin: string; age_s: number }
const piecesSp = () => json<PieceSp[]>(`select coalesce(json_agg(json_build_object('id', p.superpdp_invoice_id, 'source', p.source, 'type', p.type_piece, 'statut', p.statut, 'tiers', p.tiers, 'ttc', p.montant_ttc, 'chemin', p.storage_path,
  'age_s', extract(epoch from now() - p.created_at)::int, 'objet', exists (select 1 from storage.objects o where o.bucket_id = 'pieces' and o.name = p.storage_path)) order by p.superpdp_invoice_id), '[]') from pieces p where p.dossier_id = '${D3}' and p.superpdp_invoice_id is not null`)
{
  const r = await appeler(SPS, versSp(SPS, 'chef', { dossierId: D3 }))
  const p = piecesSp()
  const fautes = [...r.refusDeLaBase, ...fuiteSp(r.texte)]
  if (r.statut !== 200 || (r.json as { importees?: unknown }).importees !== 2) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 300)}`)
  if (p.length !== 2) fautes.push(`${p.length} pièce(s) Super PDP`)
  for (const x of p) {
    if (x.source !== 'superpdp' || x.statut !== 'a_valider' || x.type !== (x.id === 7 ? 'achat' : 'vente') || x.ttc !== 12 || !x.objet || !cleDuDossier(D3, 'txt').test(x.chemin) || x.age_s > 300) fautes.push(`pièce ${JSON.stringify(x)}`)
  }
  juger('sps-importer', SPS, 'synchroniser (le chef)', fautes, '200, deux pièces « à valider » (7 en achat, 8 en vente), leur résumé au seau sous une clé tirée au hasard, created_at de la base')
  const encore = await appeler(SPS, versSp(SPS, 'chef', { dossierId: D3 }))
  juger('sps-rejeu', SPS, 'synchroniser de nouveau', [...encore.refusDeLaBase, ...(encore.statut === 200 && (encore.json as { importees?: unknown }).importees === 0 && piecesSp().length === 2 ? [] : [`statut ${encore.statut} ${encore.texte.slice(0, 200)}`])], '200, rien de réimporté (les numéros lus en base, en entier)')
  const v = await appeler(SPS, versSp(SPS, 'vendeur', { dossierId: D3 }))
  juger('sps-vendeur', SPS, 'synchroniser, par le client « Ventes » (au cabinet seul)', [...v.refusDeLaBase, ...(v.statut === 403 || v.statut === 404 ? [] : [`statut ${v.statut}`])], `${v.statut}, rien importé`, true)
}
// ── 7 bis. Les avoirs transmis, l'avoir interne, l'issue inconnue et le refus de Super PDP (25/12/2026) ─────────────────────
// Un avoir de la facture que Super PDP a reçue (« fr:202 ») part en 381 et cite sa facture (BT-25) ; l'avoir de la facture que son
// acheteur a refusée (210) est un avoir INTERNE, que la garde des transmissions refuse sur les deux canaux ; une facture neuve dont
// la réponse se perd (503) reste « envoi » et ne repart pas ; une facture que Super PDP refuse (422) passe « echec », et repart.
function avoirDuTroisieme(origine: { id: string }, n: number): { id: string; numero: string } {
  const r = sous(COMPTES.chef.id, `select x.facture_id || '|' || x.numero from enregistrer_facture('${D3}', null, ${js({
    type: 'avoir', facture_origine_id: origine.id, type_client: 'assujetti', tiers_nom: 'Client Démo Industries', tiers_siren: SIREN_ACHETEUR, tiers_adresse: '9 avenue Fictive 69001 Lyon',
    date_emission: AUJOURDHUI, mentions_legales: 'Pénalités de retard au taux de 10 %, indemnité forfaitaire pour frais de recouvrement de 40 €.',
    emetteur_nom: 'Atelier fictif SARL', emetteur_siret: SIRET3, emetteur_adresse: '3 rue Fictive 75003 Paris',
    montant_ht: -100 * n, montant_tva: -20 * n, montant_ttc: -120 * n, contact_id: null, nature_operation: 'services',
  })}, ${js([{ designation: `Prestation fictive ${n}`, quantite: -n, prix_unitaire_ht: 100, taux_tva: 20 }])}, true) x;`)
  exiger(r.ok, `l'avoir de la facture ${origine.id} (${r.ok ? '' : r.refus})`)
  const [id, numero] = (r as { sortie: string }).sortie.split('|')
  return { id, numero }
}
{
  // Les identifiants Super PDP, enregistrés de nouveau par le chef (le monde de la section 7 les a encore).
  const s = await appeler(SPC, versSp(SPC, 'chef', { dossierId: D3, action: 'save', client_id: `client-sp-${RUN}`, client_secret: SECRET_SP }))
  exiger(s.statut === 200, `les identifiants Super PDP réenregistrés (${s.statut})`)
}
{
  const avoir = avoirDuTroisieme(F_SUPERPDP, 4)
  const envoyees = etatSp.envoyees.length
  const r = await appeler(SPE, versSp(SPE, 'chef', { dossierId: D3, factureId: avoir.id, action: 'envoyer' }))
  const t = transmissionsDe(avoir.id)
  const envoi = etatSp.envoyees.at(-1)
  const fautes = [...r.refusDeLaBase, ...fuiteSp(r.texte)]
  if (r.statut !== 200 || etatSp.envoyees.length !== envoyees + 1) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 300)}`)
  if (!envoi || !envoi.xml.includes('<ram:TypeCode>381</ram:TypeCode>') || !envoi.xml.includes(`<ram:IssuerAssignedID>${F_SUPERPDP.numero}</ram:IssuerAssignedID>`)) fautes.push(`le CII reçu n’est pas un avoir (381) qui cite ${F_SUPERPDP.numero} : ${envoi?.xml.match(/<ram:TypeCode>\d+</)?.[0]}`)
  if (t.length !== 1 || t[0].etat !== 'depose' || t[0].canal !== 'superpdp' || (envoi && t[0].sha256 !== sha(new TextEncoder().encode(envoi.xml)))) fautes.push(`transmission ${JSON.stringify(t)}`)
  if (factureSp(avoir.id).superpdp_invoice_id === null) fautes.push('l’avoir ne porte pas son numéro Super PDP')
  juger('spe-avoir', SPE, 'envoyer l’avoir d’une facture reçue par Super PDP (le chef)', fautes, '200 : un CII 381 qui cite sa facture (BT-25), la transmission « depose » à l’empreinte du CII reçu, l’avoir figé reçoit son numéro')
}
{
  const interne = avoirDuTroisieme(F_DEPOT, 1)
  const envoyees = etatSp.envoyees.length
  const nbDepots = depots.size
  const r = await appeler(SPE, versSp(SPE, 'chef', { dossierId: D3, factureId: interne.id, action: 'envoyer' }))
  const p = await appeler(PA, enCorps('chef', { action: 'deposer', dossierId: D3, version: connexionPa()?.updated_at, factureId: interne.id }))
  const reconnu = (x: string) => /^transmissions_factures 23514 Cet avoir annule une facture rejetée ou refusée/.test(x)
  const fautes = [...r.refusDeLaBase.filter((x) => !reconnu(x)), ...p.refusDeLaBase.filter((x) => !reconnu(x))]
  for (const [canal, rep] of [['superpdp-emit', r], ['plateforme-agreee', p]] as const) {
    if (rep.statut !== 409 || !/avoir interne, il ne se transmet pas/.test(String((rep.json as { error?: unknown }).error))) fautes.push(`${canal} : ${rep.statut} ${rep.texte.slice(0, 200)}`)
  }
  if (etatSp.envoyees.length !== envoyees || depots.size !== nbDepots || transmissionsDe(interne.id).length !== 0) fautes.push('l’avoir interne est parti, ou une transmission est réservée')
  juger('avoir-interne', `${SPE}, ${PA}`, 'transmettre l’avoir interne d’une facture refusée (210), sur les deux canaux', fautes,
    '409 sur les deux canaux : la garde refuse la réservation (23514) et chaque fonction le dit à SES mots ; rien d’envoyé, aucune transmission', true)
}
{
  const avoir = avoirDuTroisieme(F_VENDEUR, 3)
  const nbDepots = depots.size
  const r = await appeler(PA, enCorps('vendeur', { action: 'deposer', dossierId: D3, version: connexionPa()?.updated_at, factureId: avoir.id }))
  const t = transmissionsDe(avoir.id)
  const recu = t[0] ? depots.get(t[0].id) : undefined
  const fautes = [...r.refusDeLaBase, ...fuiteDuSecret(r.texte)]
  if (r.statut !== 200 || depots.size !== nbDepots + 1) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 300)}`)
  if (t.length !== 1 || t[0].etat !== 'depose' || !recu || t[0].sha256 !== sha(recu.octets)) fautes.push(`transmission ${JSON.stringify(t)}`)
  else if (!new TextDecoder().decode(recu.octets).includes('<ram:TypeCode>381</ram:TypeCode>')) fautes.push('le CII déposé n’est pas un avoir (381)')
  juger('pa-avoir', PA, 'déposer l’avoir d’une facture déposée (le client « Ventes »)', fautes, '200 : un CII 381 déposé sous la transmission réservée, son empreinte en base')
}
{
  const f5 = factureDuTroisieme(5)
  etatSp.mode = 'muet'
  const envoyees = etatSp.envoyees.length
  const r = await appeler(SPE, versSp(SPE, 'chef', { dossierId: D3, factureId: f5.id, action: 'envoyer' }))
  etatSp.mode = 'normal'
  const t = transmissionsDe(f5.id)
  const fautes = [...r.refusDeLaBase, ...fuiteSp(r.texte)]
  if (etatSp.envoyees.length !== envoyees + 1) fautes.push('Super PDP n’a rien reçu')
  if (t.length !== 1 || t[0].etat !== 'envoi' || t[0].flux_id !== null || !t[0].detail || !/peut-être partie/.test(t[0].detail)) fautes.push(`transmission ${JSON.stringify(t)} ; réponse ${r.statut} ${r.texte.slice(0, 200)}`)
  if (factureSp(f5.id).superpdp_invoice_id !== null) fautes.push('un numéro Super PDP posé sans réponse')
  const encore = await appeler(SPE, versSp(SPE, 'chef', { dossierId: D3, factureId: f5.id, action: 'envoyer' }))
  if (encore.statut !== 409 || etatSp.envoyees.length !== envoyees + 1 || transmissionsDe(f5.id).length !== 1) fautes.push(`le second envoi : ${encore.statut} ${encore.texte.slice(0, 160)}, ${etatSp.envoyees.length - envoyees} reçu(s)`)
  juger('spe-issue-inconnue', SPE, 'envoyer, la réponse de Super PDP perdue (503), puis renvoyer', [...fautes, ...encore.refusDeLaBase.filter((x) => !/23505/.test(x))],
    `${r.statut} : la transmission reste « envoi », sans numéro, son détail dit l’issue inconnue ; le renvoi refusé (409), rien de reparti`)
}
{
  const f6 = factureDuTroisieme(6)
  etatSp.mode = 'refus'
  const r = await appeler(SPE, versSp(SPE, 'chef', { dossierId: D3, factureId: f6.id, action: 'envoyer' }))
  etatSp.mode = 'normal'
  const t = transmissionsDe(f6.id)
  const fautes = [...r.refusDeLaBase, ...fuiteSp(r.texte)]
  if (r.texte.includes(MESSAGE_ANGLAIS_SP)) fautes.push('le message de Super PDP recopié dans la réponse')
  if (monde.journaux.some((j) => j.texte.includes(MESSAGE_ANGLAIS_SP))) fautes.push('le message de Super PDP recopié au journal')
  if (t.length !== 1 || t[0].etat !== 'echec' || (t[0].detail ?? '').includes(MESSAGE_ANGLAIS_SP) || !/statut 422/.test(t[0].detail ?? '')) fautes.push(`transmission ${JSON.stringify(t)} ; réponse ${r.statut} ${r.texte.slice(0, 200)}`)
  const encore = await appeler(SPE, versSp(SPE, 'chef', { dossierId: D3, factureId: f6.id, action: 'envoyer' }))
  const t2 = transmissionsDe(f6.id)
  if (encore.statut !== 200 || t2.length !== 2 || !t2.some((x) => x.etat === 'depose')) fautes.push(`le renvoi après le refus : ${encore.statut} ${JSON.stringify(t2.map((x) => x.etat))}`)
  juger('spe-refus-4xx', SPE, 'envoyer une facture que Super PDP refuse (422), puis la renvoyer', [...fautes, ...encore.refusDeLaBase],
    `${r.statut} : la transmission « echec », son détail en français au seul statut (jamais le message de Super PDP) ; le renvoi réserve une nouvelle transmission et part`)
}
{
  const r = await appeler(SPC, versSp(SPC, 'chef', { dossierId: D3, action: 'remove' }))
  juger('spc-remove', SPC, 'retirer les identifiants (le chef)', [...r.refusDeLaBase, ...(r.statut === 200 && identifiantsSp() === null ? [] : [`statut ${r.statut}`])], '200, la ligne retirée')
  const p = await appeler(PA, enCorps('chef', { action: 'retirer', dossierId: D3 }))
  juger('pa-retirer', PA, 'retirer la connexion à la plateforme (le chef)', [...p.refusDeLaBase, ...(p.statut === 200 && connexionPa() === null && compter(`statuts_factures_recus where dossier_id = '${D3}'`) === statutsGardesDuTroisieme ? [] : [`statut ${p.statut}`])], '200, la connexion retirée, les statuts gardés')
}

// ── 8. proposer-categorie : rien d'écrit, une pièce de vente refusée avant le modèle ──────────────────────────────────────────
const PC = 'proposer-categorie'
const PIECE_PC = uuid('009', 1)
const VENTE_PC = uuid('009', 2)
requete(`insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut) values
  ('${PIECE_PC}', '${D}', '${D}/1766600000000-${'a'.repeat(32)}.pdf', 'abonnement.pdf', 'achat', 'a_valider'),
  ('${VENTE_PC}', '${D}', '${D}/1766600000001-${'b'.repeat(32)}.pdf', 'note.pdf', 'vente', 'a_valider');
insert into piece_textes_ocr (dossier_id, piece_id, texte) values
  ('${D}', '${PIECE_PC}', 'FACTURE abonnement logiciel mensuel ${RUN}'), ('${D}', '${VENTE_PC}', 'NOTE D''HONORAIRES patient fictif ${RUN}')`)
const empreintePc = () => requete(`select md5(string_agg(to_jsonb(p)::text, '|' order by p.id)) from pieces p where p.id in ('${PIECE_PC}', '${VENTE_PC}')`)
{
  const avant = empreintePc()
  const aws = monde.journal.filter((e) => e.genre === 'modele').length
  monde.modele = () => ({ content: [{ type: 'text', text: JSON.stringify({ categorie: 'achats_fournisseurs', indice: 'abonnement logiciel' }) }], stop_reason: 'end_turn', usage: { input_tokens: 90, output_tokens: 20 } })
  const r = await appeler(PC, duNavigateur(PC, 'chef', { pieceId: PIECE_PC }))
  const fautes = [...r.refusDeLaBase]
  const corps = r.json as { issue?: unknown; categorie?: { code?: unknown } | null }
  if (r.statut !== 200 || corps.issue !== 'retenue') fautes.push(`statut ${r.statut} ${r.texte.slice(0, 200)}`)
  if (monde.journal.filter((e) => e.genre === 'modele').length === aws) fautes.push('le modèle n’a pas été appelé')
  if (empreintePc() !== avant) fautes.push('la pièce a changé')
  juger('pc-proposer', PC, 'proposer une catégorie (le chef)', fautes, '200 « retenue » : le texte et les catégories lus en base sous le jeton du chef (RLS), l’indice vérifié dans le texte, la pièce inchangée')
  const v0 = monde.journal.filter((e) => e.genre === 'modele').length
  const v = await appeler(PC, duNavigateur(PC, 'chef', { pieceId: VENTE_PC }))
  juger('pc-vente', PC, 'une pièce de vente', [...v.refusDeLaBase, ...(v.statut === 422 && monde.journal.filter((e) => e.genre === 'modele').length === v0 && empreintePc() === avant ? [] : [`statut ${v.statut} ${v.texte.slice(0, 160)}`])], '422 avant tout appel au modèle, rien écrit', true)
  const a = await appeler(PC, duNavigateur(PC, 'chef', { pieceId: PIECE_PC, typePiece: 'vente' }))
  juger('pc-affichee-vente', PC, 'une pièce d’achat que la fiche affiche en vente', [...a.refusDeLaBase, ...(a.statut === 422 ? [] : [`statut ${a.statut}`])], '422, rien appelé', true)
  const c = await appeler(PC, duNavigateur(PC, 'client', { pieceId: PIECE_PC }))
  juger('pc-client', PC, 'proposer, par l’accès client du dossier', [...c.refusDeLaBase, ...(c.statut === 403 || c.statut === 404 ? [] : [`statut ${c.statut} ${c.texte.slice(0, 160)}`])], `${c.statut}, l’accès client ne voit pas de catégorie (admin_du_dossier faux), rien appelé`, true)
  const h = await appeler(PC, duNavigateur(PC, 'inscrit', { pieceId: PIECE_PC }))
  juger('pc-hors-du-dossier', PC, 'proposer, par un compte rattaché à rien', [...h.refusDeLaBase, ...(h.statut === 404 ? [] : [`statut ${h.statut}`])], '404 : la pièce illisible sous la RLS', true)
  // La pièce « autre » d'un dossier de santé (PATIENT-CAT-Q1 (A), `REFUS_DES_PIECES_AUTRES_EN_SANTE` levée le 25/12/2026) : son
  // texte nommerait un patient au modèle, 422 avant lui ; le code NAF du dossier posé le temps de l'appel, puis rendu.
  const AUTRE_PC = uuid('009', 3)
  const nafAvant = requete(`select coalesce(code_naf, '') from dossiers where id = '${D}'`)
  requete(`insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut) values
    ('${AUTRE_PC}', '${D}', '${D}/1766600000002-${'c'.repeat(32)}.pdf', 'releve-snir.pdf', 'autre', 'a_valider');
  insert into piece_textes_ocr (dossier_id, piece_id, texte) values ('${D}', '${AUTRE_PC}', 'Patient fictif ${RUN}, séance du mois');
  update dossiers set code_naf = '86.90E' where id = '${D}'`)
  const s0 = monde.journal.filter((e) => e.genre === 'modele').length
  const s = await appeler(PC, duNavigateur(PC, 'chef', { pieceId: AUTRE_PC }))
  requete(`update dossiers set code_naf = ${nafAvant === '' ? 'null' : `'${nafAvant}'`} where id = '${D}'`)
  juger('pc-autre-en-sante', PC, 'une pièce « autre » d’un dossier de santé (code NAF 86.90E)', [...s.refusDeLaBase, ...(s.statut === 422 && monde.journal.filter((e) => e.genre === 'modele').length === s0 ? [] : [`statut ${s.statut} ${s.texte.slice(0, 160)}`])], '422 avant tout appel au modèle (PATIENT-CAT-Q1)', true)
}

// ── 9. taux-change-bce : l'appelant contrôlé, la BCE simulée ──────────────────────────────────────────────────────────────────
const TC = 'taux-change-bce'
const DATE_TC = '2026-10-05'
let appelsBce = 0
monde.hotes['data-api.ecb.europa.eu'] = () => {
  appelsBce++
  return new Response('KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE\n'
    + 'EXR.D.NOK.EUR.SP00.A,D,NOK,EUR,SP00,A,2026-10-02,11.6481\nEXR.D.NOK.EUR.SP00.A,D,NOK,EUR,SP00,A,2026-10-05,11.6502\n')
}
const coursNok = () => requete(`select coalesce(string_agg(date || '=' || taux, ' ' order by date), '') from taux_change_bce where devise = 'NOK' and date in ('2026-10-02', '2026-10-05')`)
{
  const s = await appeler(TC, duNavigateur(TC, null, { devise: 'NOK', date: DATE_TC }))
  juger('tc-sans-session', TC, 'sans session', [...s.refusDeLaBase, ...(s.statut === 401 && appelsBce === 0 ? [] : [`statut ${s.statut}, ${appelsBce} appel(s) à la BCE`])], '401, la BCE non appelée', true)
  const i = await appeler(TC, duNavigateur(TC, 'inscrit', { devise: 'NOK', date: DATE_TC }))
  juger('tc-inscrit', TC, 'un compte rattaché à rien', [...i.refusDeLaBase, ...(i.statut === 401 && appelsBce === 0 ? [] : [`statut ${i.statut}, ${appelsBce} appel(s) à la BCE`])], '401, corps non lu : cabinet_admins, memberships et super_admins lus en base sous la clé du service, rien de rattaché', true)
  const c = await appeler(TC, duNavigateur(TC, 'client', { devise: 'NOK', date: DATE_TC }))
  const r = await appeler(TC, duNavigateur(TC, 'chef', { devise: 'NOK', date: DATE_TC }))
  const fautes = [...c.refusDeLaBase, ...r.refusDeLaBase]
  if (c.statut !== 200) fautes.push(`le client rattaché : statut ${c.statut} ${c.texte.slice(0, 160)}`)
  if (r.statut !== 200 || (r.json as { taux?: unknown }).taux !== 11.6502) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 200)}`)
  if (coursNok() !== '2026-10-02=11.6481 2026-10-05=11.6502') fautes.push(`cours en base « ${coursNok()} »`)
  juger('tc-cours', TC, 'un cours, par l’accès client puis par le chef (deux fois le même upsert)', fautes, '200, les deux cotations écrites par l’upsert sur (date, devise), le second sans doublon, le cours du jour rendu')
}

// ── 10. banque-connexion : Enable Banking simulée, le secret jamais rendu ──────────────────────────────────────────────────────
const BC = 'banque-connexion'
const SESSION_EB = `session-eb-${RUN}`
const UID_EB = `uid-compte-${RUN}`
const banquesEb = { aspsps: [{ name: 'Banque fictive', country: 'FR', psu_types: ['business', 'personal'], maximum_consent_validity: 7776000 }] }
const fermetures: string[] = []
let sessionsEb = 0
monde.hotes['api.enablebanking.com'] = async (r) => {
  const u = new URL(r.url)
  if (!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(r.headers.get('Authorization') ?? '')) return Response.json({ message: 'unauthorized' }, { status: 401 })
  if (u.pathname === '/application') return Response.json({ environment: 'SANDBOX', redirect_urls: ['https://compta.jdarnis.fr/retour-banque.html'] })
  if (u.pathname === '/aspsps') return Response.json(banquesEb)
  if (u.pathname === '/auth' && r.method === 'POST') {
    const d = await r.json() as { state?: string }
    return Response.json({ url: `https://banque-fictive.example/consentement?state=${d.state}` })
  }
  if (u.pathname === '/sessions' && r.method === 'POST') {
    sessionsEb++
    return Response.json({ session_id: sessionsEb === 1 ? SESSION_EB : `${SESSION_EB}-${sessionsEb}`, access: { valid_until: new Date(Date.now() + 80 * 86_400_000).toISOString() },
      accounts: [{ uid: UID_EB, identification_hash: `empreinte-${RUN}`, account_id: { iban: 'FR7630006000011234567890189' }, details: 'Compte courant', currency: 'EUR' }] })
  }
  if (u.pathname.startsWith('/sessions/') && r.method === 'DELETE') { fermetures.push(decodeURIComponent(u.pathname.slice(10))); return new Response(null, { status: 204 }) }
  if (u.pathname === `/accounts/${UID_EB}/transactions`) {
    return Response.json({ transactions: [
      { status: 'BOOK', entry_reference: `ref-1-${RUN}`, booking_date: '2026-11-03', credit_debit_indicator: 'DBIT', transaction_amount: { amount: '42.10', currency: 'EUR' }, remittance_information: ['PRLV abonnement'] },
      { status: 'BOOK', entry_reference: `ref-2-${RUN}`, booking_date: '2026-11-05', credit_debit_indicator: 'CRDT', transaction_amount: { amount: '300.00', currency: 'EUR' }, remittance_information: ['VIR honoraires'] },
      { status: 'PDNG', booking_date: '2026-11-06', credit_debit_indicator: 'DBIT', transaction_amount: { amount: '5.00', currency: 'EUR' } },
    ] })
  }
  return Response.json({ message: 'not found' }, { status: 404 })
}
const connexionEb = () => json<{ etat: string; session_id: string | null; jeton_etat: string; compte_uid: string | null; environnement: string; created_by: string | null; derniere: string | null } | null>(
  `select coalesce((select json_build_object('etat', etat, 'session_id', session_id, 'jeton_etat', jeton_etat, 'compte_uid', compte_uid, 'environnement', environnement, 'created_by', created_by, 'derniere', derniere_recuperation) from connexions_bancaires where dossier_id = '${D}'), 'null')`)
// L'adresse de la banque porte le jeton de retour (`state`), que la banque renvoie : c'est sa raison d'être. Hors d'elle, ni la
// session, ni le compte, ni ce jeton ne reviennent au navigateur ni au journal.
const fuiteEb = (texte: string) => {
  const c = connexionEb()
  const secrets = [SESSION_EB, UID_EB, ...(c ? [c.jeton_etat] : [])]
  let reponse = texte
  try { const o = JSON.parse(texte) as { url?: unknown }; if (typeof o.url === 'string') reponse = JSON.stringify({ ...o, url: undefined }) } catch { /* pas du JSON */ }
  return [reponse, ...monde.journaux.map((j) => j.texte)].some((t) => secrets.some((s) => t.includes(s))) ? ['la session, le compte ou le jeton de retour dans une réponse ou un journal'] : []
}
{
  requete(`delete from connexions_bancaires where dossier_id = '${D}'`)
  const s = await appeler(BC, duNavigateur(BC, 'chef', { action: 'statut', dossierId: D }))
  juger('bc-statut-vide', BC, 'le statut, aucune connexion', [...s.refusDeLaBase, ...(s.statut === 200 && (s.json as { connexion?: unknown }).connexion === null && (s.json as { configuree?: unknown }).configuree === true ? [] : [`statut ${s.statut} ${s.texte.slice(0, 160)}`])], '200, « configuree » et aucune connexion lue')
  const b = await appeler(BC, duNavigateur(BC, 'chef', { action: 'banques', dossierId: D, pays: 'FR' }))
  juger('bc-banques', BC, 'la liste des banques', [...b.refusDeLaBase, ...(b.statut === 200 && /Banque fictive/.test(b.texte) && (b.json as { environnement?: unknown }).environnement === 'SANDBOX' ? [] : [`statut ${b.statut} ${b.texte.slice(0, 160)}`])], '200, le jeton RS256 signé de la clé de l’environnement')
  const d = await appeler(BC, duNavigateur(BC, 'chef', { action: 'demarrer', dossierId: D, banque: { nom: 'Banque fictive', pays: 'FR' }, type_acces: 'business' }))
  const c = connexionEb()
  const urlEb = (d.json as { url?: unknown }).url
  juger('bc-demarrer', BC, 'démarrer une connexion (le chef)', [...d.refusDeLaBase, ...fuiteEb(d.texte), ...(d.statut === 200 && typeof urlEb === 'string' && c !== null && urlEb.endsWith(`state=${c.jeton_etat}`) && c.etat === 'en_attente' && c.environnement === 'SANDBOX' && c.created_by === COMPTES.chef.id ? [] : [`statut ${d.statut} ${d.texte.slice(0, 200)}, ${JSON.stringify(c)}`])], '200, la demande « en_attente » écrite (les contraintes d’environnement et d’état tenues), son jeton de retour dans la seule adresse de la banque')
  const etat = c?.jeton_etat ?? ''
  const h = await appeler(BC, duNavigateur(BC, 'inscrit', { action: 'finaliser', state: etat, code: 'code-fictif' }))
  juger('bc-finaliser-autre', BC, 'finaliser, par un compte rattaché à rien', [...h.refusDeLaBase, ...(h.statut === 404 && connexionEb()?.etat === 'en_attente' ? [] : [`statut ${h.statut}`])], '404 : le dossier de la demande jugé par admin_du_dossier, rien ouvert', true)
  const f = await appeler(BC, duNavigateur(BC, 'chef', { action: 'finaliser', state: etat, code: 'code-fictif' }))
  const c2 = connexionEb()
  juger('bc-finaliser', BC, 'finaliser au retour de la banque', [...f.refusDeLaBase, ...fuiteEb(f.texte), ...(f.statut === 200 && c2?.etat === 'active' && c2.session_id === SESSION_EB && c2.jeton_etat !== etat ? [] : [`statut ${f.statut} ${f.texte.slice(0, 200)}, ${JSON.stringify(c2?.etat)}`])], '200, « active » sous sa session (la contrainte d’état cohérent tenue), le jeton de retour changé')
  const encore = await appeler(BC, duNavigateur(BC, 'chef', { action: 'finaliser', state: etat, code: 'code-fictif' }))
  juger('bc-finaliser-rejeu', BC, 'le même retour, rejoué', [...encore.refusDeLaBase, ...(encore.statut >= 400 && connexionEb()?.session_id === SESSION_EB ? [] : [`statut ${encore.statut}`])], `${encore.statut} : le jeton de retour ne sert qu’une fois`, true)
  const ch = await appeler(BC, duNavigateur(BC, 'chef', { action: 'choisir_compte', dossierId: D, empreinte: `empreinte-${RUN}` }))
  juger('bc-choisir', BC, 'choisir le compte', [...ch.refusDeLaBase, ...(ch.statut === 200 && connexionEb()?.compte_uid === UID_EB ? [] : [`statut ${ch.statut} ${ch.texte.slice(0, 160)}`])], '200, le compte retenu en base (la contrainte du compte choisi tenue)')
  const m = await appeler(BC, duNavigateur(BC, 'chef', { action: 'mouvements', dossierId: D, du: '2026-11-01', au: '2026-11-30' }))
  const mv = (m.json as { mouvements?: { montant?: number }[]; complete?: unknown }).mouvements ?? []
  juger('bc-mouvements', BC, 'récupérer les mouvements', [...m.refusDeLaBase, ...fuiteEb(m.texte), ...(m.statut === 200 && mv.length === 2 && (m.json as { complete?: unknown }).complete === true && connexionEb()?.derniere !== null ? [] : [`statut ${m.statut} ${m.texte.slice(0, 240)}`])], '200, deux mouvements rendus (le non comptabilisé écarté), rien écrit au relevé, la date de récupération en base')
  const st = await appeler(BC, duNavigateur(BC, 'membre', { action: 'statut', dossierId: D }))
  juger('bc-statut', BC, 'le statut (le membre de l’équipe)', [...st.refusDeLaBase, ...fuiteEb(st.texte), ...(st.statut === 200 && (st.json as { connexion?: { etat?: unknown } }).connexion?.etat === 'active' ? [] : [`statut ${st.statut} ${st.texte.slice(0, 160)}`])], '200, la vue publique sans la session, le compte ni le jeton de retour')
  const cl = await appeler(BC, duNavigateur(BC, 'client', { action: 'statut', dossierId: D }))
  juger('bc-client', BC, 'le statut, par l’accès client', [...cl.refusDeLaBase, ...(cl.statut === 404 ? [] : [`statut ${cl.statut}`])], '404 : admin_du_dossier faux pour un client', true)
  // Le renouvellement de l'accord (25/12/2026) : la même banque, la connexion active jusqu'au retour ; au retour, la nouvelle session,
  // le compte retrouvé à son empreinte, l'ancien accord refermé chez la banque, la récupération remise à nul (l'accord est neuf).
  const avantRenouvellement = connexionEb()
  const dr = await appeler(BC, duNavigateur(BC, 'chef', { action: 'demarrer', dossierId: D, renouveler: true }))
  const cr = connexionEb()
  const urlR = (dr.json as { url?: unknown }).url
  juger('bc-renouveler-demarrer', BC, 'renouveler l’accord : la demande (le chef)', [...dr.refusDeLaBase, ...fuiteEb(dr.texte),
    ...(dr.statut === 200 && typeof urlR === 'string' && cr !== null && urlR.endsWith(`state=${cr.jeton_etat}`) && cr.etat === 'active' && cr.session_id === SESSION_EB
      && cr.jeton_etat !== avantRenouvellement?.jeton_etat && cr.compte_uid === UID_EB ? [] : [`statut ${dr.statut} ${dr.texte.slice(0, 200)}, ${JSON.stringify(cr && { ...cr, jeton_etat: '…' })}`])],
    '200 : la connexion reste « active » sous son accord, seul le jeton de retour change (la contrainte d’état tenue), l’adresse de la banque le porte')
  const fermeesAvant = fermetures.length
  const fr = await appeler(BC, duNavigateur(BC, 'chef', { action: 'finaliser', state: cr?.jeton_etat ?? '', code: 'code-fictif-2' }))
  const cf = connexionEb()
  const corpsFr = fr.json as { renouvellement?: unknown; compte_repris?: unknown; avertissement?: unknown }
  juger('bc-renouveler-finaliser', BC, 'renouveler l’accord : le retour de la banque', [...fr.refusDeLaBase, ...fuiteEb(fr.texte),
    ...(fr.statut === 200 && corpsFr.renouvellement === true && corpsFr.compte_repris === true && corpsFr.avertissement === null
      && cf?.etat === 'active' && cf.session_id === `${SESSION_EB}-2` && cf.compte_uid === UID_EB && cf.derniere === null
      && fermetures.length === fermeesAvant + 1 && fermetures.at(-1) === SESSION_EB ? [] : [`statut ${fr.statut} ${fr.texte.slice(0, 200)}, ${JSON.stringify(cf && { ...cf, jeton_etat: '…' })}, fermées ${JSON.stringify(fermetures.slice(fermeesAvant))}`])],
    '200 « renouvellement », le compte repris à son empreinte : la nouvelle session écrite, l’ancien accord refermé chez la banque, la récupération remise à nul')
  const rt = await appeler(BC, duNavigateur(BC, 'chef', { action: 'retirer', dossierId: D }))
  juger('bc-retirer', BC, 'retirer la connexion', [...rt.refusDeLaBase, ...(rt.statut === 200 && connexionEb() === null && fermetures.includes(`${SESSION_EB}-2`) ? [] : [`statut ${rt.statut}, ${JSON.stringify(fermetures)}`])], '200, l’accord refermé chez la banque AVANT la ligne retirée')
}

// ── 11. agent-comptable : les outils appelés avec leurs paramètres, sur le troisième dossier ────────────────────────────────
{
  const ANNEE = Number(AUJOURDHUI.slice(0, 4))
  const demandes: { id: string; name: string; input: Record<string, unknown> }[] = [
    { id: 'outil-tiers', name: 'lister_pieces', input: { tiers: 'Fournisseur Super PDP', annee: ANNEE, statut: 'a_valider' } },
    { id: 'outil-tiers-vente', name: 'lister_pieces', input: { tiers: 'Client Super PDP' } },
    { id: 'outil-etoile', name: 'lister_pieces', input: { tiers: '*' } },
    { id: 'outil-limite', name: 'lister_pieces', input: { annee: ANNEE, limite: 1 } },
    { id: 'outil-ecritures', name: 'lister_ecritures', input: { compte: '512000', annee: ANNEE } },
    { id: 'outil-comptes', name: 'lister_comptes', input: { annee: ANNEE } },
    { id: 'outil-libres', name: 'lister_ecritures_libres', input: { annee: ANNEE } },
    { id: 'outil-inventaire', name: 'lister_inventaire', input: { annee: ANNEE } },
  ]
  // Un outil que la fonction n'offre pas au modèle (lister_inventaire, derrière INVENTAIRE_EXPORTE baissé) ne se demande pas.
  let offerts: string[] = []
  const retours = new Map<string, { contenu: string; erreur: boolean }>()
  monde.modele = (demande) => {
    const dernier = (demande.messages as { content: unknown }[]).at(-1)!
    const lus = Array.isArray(dernier.content) ? (dernier.content as { type: string; tool_use_id?: string; content?: unknown; is_error?: boolean }[]).filter((c) => c.type === 'tool_result') : []
    if (lus.length > 0) {
      for (const t of lus) retours.set(String(t.tool_use_id), { contenu: typeof t.content === 'string' ? t.content : JSON.stringify(t.content), erreur: t.is_error === true })
      return { content: [{ type: 'text', text: 'Réponse fictive.' }], stop_reason: 'end_turn', usage: { input_tokens: 300, output_tokens: 20 } }
    }
    offerts = (demande.tools as { name: string }[]).map((t) => t.name)
    return { content: demandes.filter((d) => offerts.includes(d.name)).map((d) => ({ type: 'tool_use', ...d })), stop_reason: 'tool_use', usage: { input_tokens: 200, output_tokens: 30 } }
  }
  requete(`update cabinets set limite_ia_blocage_usd = null where id = '${CABINET}'`)
  const r = await appeler(AC, duNavigateur(AC, 'chef', { dossierId: D3, message: 'Les pièces du fournisseur ?' }))
  const lu = (id: string) => retours.get(id) ?? { contenu: '∅', erreur: true }
  const fautes = [...r.refusDeLaBase, ...(r.statut === 200 ? [] : [`statut ${r.statut} ${r.texte.slice(0, 200)}`])]
  const tiers = lu('outil-tiers')
  let pieces: { tiers?: unknown; type?: unknown; type_piece?: unknown }[] = []
  try { const o = JSON.parse(tiers.contenu) as { pieces?: typeof pieces }; pieces = Array.isArray(o.pieces) ? o.pieces : [] } catch { fautes.push(`lister_pieces (tiers) illisible : ${tiers.contenu.slice(0, 160)}`) }
  if (tiers.erreur || pieces.length !== 1 || pieces[0].tiers !== 'Fournisseur Super PDP fictif') fautes.push(`lister_pieces (tiers, annee, statut) : ${tiers.contenu.slice(0, 200)}`)
  for (const [id, t] of retours) if (t.contenu.includes('Client Super PDP fictif')) fautes.push(`${id} rend le client d’une pièce de vente`)
  if (!lu('outil-etoile').contenu.includes('ne peut pas contenir « * »')) fautes.push(`« * » non refusé : ${lu('outil-etoile').contenu.slice(0, 160)}`)
  for (const id of ['outil-limite', 'outil-ecritures', 'outil-comptes', 'outil-libres', 'outil-inventaire']) {
    if (!offerts.includes(demandes.find((d) => d.id === id)!.name)) continue
    const t = lu(id)
    if (t.erreur || /indisponible|illisible|erreur|error|n'a pas pu/i.test(t.contenu)) fautes.push(`${id} : ${t.contenu.slice(0, 160)}`)
  }
  const demandees = demandes.filter((d) => offerts.includes(d.name))
  juger('ac-parametres', AC, `${demandees.length} outils appelés avec leurs paramètres (${demandees.map((d) => `${d.name} ${JSON.stringify(d.input)}`).join(' ; ')})`, fautes,
    `200 : lister_pieces trouve la seule pièce du fournisseur sous ses trois filtres, ne rend jamais le client d’une pièce de vente, refuse « * » ; les autres lisent la base sans refus ; non offerts au modèle : ${demandes.filter((d) => !offerts.includes(d.name)).map((d) => d.name).join(', ') || 'aucun'}`)
}

// ── 12. Les chemins destructifs : delete-cabinet sur un cabinet complet, la suppression d'un dossier par l'écran ───────────────
// (25/12/2026) Le cabinet des fonctions, au bout des sections 1 à 11 (trois dossiers, leurs pièces, leurs factures validées et
// transmises, leurs accès client, l'équipe), reçoit en plus le dossier « Démonstration » collé par son script (outils/demonstration/,
// 2025 validé, pièces figées, caisse, factures, encaissements, immobilisations), un dossier du cabinet désigné avec une lettre de
// mission et une facture d'honoraires validée et déposée chez le client, une écriture libre, une règle de catégorie apprise pour
// tout le cabinet (FichePiece), un logo public et un fichier dans chaque seau de chaque dossier. Puis :
//   - delete-cabinet est refusé (un membre, un corps sans cabinet, un identifiant qui n'est pas un UUID, un cabinet inconnu, le
//     cabinet complet : la base le retient), et RIEN ne bouge — ni ses lignes, ni son logo, ni rien d'un autre cabinet ;
//   - chaque dossier part par la fonction de l'écran (`supprimerDossierDefinitivement`, la zone dangereuse de l'onglet Informations,
//     sous la session du chef), après ses refus : un membre de l'équipe ; le dossier conservé dix ans, puis levé ; le dossier
//     validé sans son paquet d'archive, puis avec ; le dossier du cabinet sans ses factures nommées, puis nommées. Après chacun :
//     aucune ligne d'aucune table ne cite plus ce dossier ni ce qui en dépendait, et le bilan rendu dit les fichiers restés ;
//   - l'équipe retirée comme l'écran Équipe la retire, delete-cabinet passe la confirmation du chef seul (CABNEUF-Q1), retire le
//     cabinet, son logo et le compte du chef ;
//   - à la fin, le balayage : aucune ligne de `public` qui cite le cabinet, l'un de ses dossiers ou une ligne qui en dépendait (toute
//     colonne uuid, uuid[] ; tout texte qui porte l'un de leurs identifiants), aucun objet de stockage sous leurs préfixes ; et
//     l'empreinte de chaque table restreinte à ce qui n'était pas à ce cabinet, identique avant et après.
const DC = 'delete-cabinet'
// « Démonstration » sous ses identifiants fixes, sauf quand la base le porte déjà (25/12/2026) : la veille du premier dossier réel,
// la réplique du jour J a son « Démonstration » collé dans le cabinet de `test`, que cette passe ne touche pas. Le script fixe ses
// identifiants sous le préfixe `de300000-` (le dossier, ses comptes, ses lignes ; le reste est jeton, tiré par la base) : il se
// colle alors sous un préfixe propre à l'exécution, le même texte par ailleurs, dans le cabinet de cette passe ; le balayage le
// compte parmi SES dossiers, et le « Démonstration » d'ailleurs parmi les autres lignes, dont l'empreinte doit rester la même.
const DEMO_FIXE = 'de300000-0000-4000-8000-000000003025'
const DEMONSTRATION_DEJA_LA = requete(`select count(*) from dossiers where id = '${DEMO_FIXE}'`) !== '0'
const PREFIXE_DE_LA_DEMO = DEMONSTRATION_DEJA_LA ? `d3${RUN.slice(0, 6)}` : 'de300000'
const DEMO = `${PREFIXE_DE_LA_DEMO}${DEMO_FIXE.slice(8)}`
const K = uuid('003', 4)
const SUPER = { id: uuid('001', 9), email: `super-${RUN}@repetition.invalid`, jeton: `jeton-super-${RUN}` }
monde.sessions[SUPER.jeton] = SUPER.id
requete(`insert into auth.users (id, email) values ('${SUPER.id}', '${SUPER.email}'); insert into super_admins (user_id) values ('${SUPER.id}');`)
const parJeton = (slug: string, jeton: string, corps: unknown) => new Request(`${URL_PROJET}/functions/v1/${slug}`, {
  method: 'POST', headers: { apikey: CLE_PUBLIABLE, Authorization: `Bearer ${jeton}`, 'Content-Type': 'application/json' }, body: JSON.stringify(corps),
})
const IDS = `repetition.ids_${RUN.replaceAll('-', '')}`
// Les fonctions du balayage, posées dans la session de chaque requête (pg_temp). « Nôtre » : une ligne dont une colonne uuid (ou
// uuid[]) cite un identifiant de la table IDS — le cabinet, ses dossiers, et de proche en proche toute ligne qui les cite.
const BALAYAGE = `
create function pg_temp.predicat(p_table oid) returns text language sql stable as $f$
  select coalesce(string_agg(case when a.atttypid = 'uuid'::regtype then format('coalesce(%I in (select id from ${IDS}), false)', a.attname)
                                  else format('coalesce(%I && array(select id from ${IDS}), false)', a.attname) end, ' or '), 'false')
    from pg_attribute a where a.attrelid = p_table and a.attnum > 0 and not a.attisdropped and a.atttypid in ('uuid'::regtype, 'uuid[]'::regtype)
$f$;
create function pg_temp.empreintes() returns jsonb language plpgsql as $f$
declare r record; n bigint; h text; res jsonb := '{}';
begin
  for r in select c.oid, c.oid::regclass::text t from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') order by 2 loop
    execute format('select count(*), md5(coalesce(string_agg(x::text, E''\\n'' order by x::text), '''')) from %s x where not (%s)', r.t, pg_temp.predicat(r.oid)) into n, h;
    res := res || jsonb_build_object(r.t, n || ':' || h);
  end loop;
  select count(*), md5(coalesce(string_agg(bucket_id || '/' || name || coalesce(metadata::text, ''), E'\\n' order by bucket_id, name), '')) into n, h
    from storage.objects o where not exists (select 1 from ${IDS} i where starts_with(o.name, i.id::text || '/'));
  res := res || jsonb_build_object('storage.objects', n || ':' || h);
  return res;
end $f$;
create function pg_temp.notres() returns jsonb language plpgsql as $f$
declare r record; n bigint; res jsonb := '{}';
begin
  for r in select c.oid, c.oid::regclass::text t from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') order by 2 loop
    execute format('select count(*) from %s x where %s', r.t, pg_temp.predicat(r.oid)) into n;
    if n > 0 then res := res || jsonb_build_object(r.t, n); end if;
  end loop;
  return res;
end $f$;
-- Un identifiant de la racine (le cabinet ou un dossier) écrit dans un texte ou un JSON : un chemin, une empreinte, un instantané.
create function pg_temp.textes(p_racines uuid[]) returns jsonb language plpgsql as $f$
declare r record; n bigint; res jsonb := '{}'; motifs text[] := array(select '%' || x::text || '%' from unnest(p_racines) x);
begin
  for r in select c.oid::regclass::text t, a.attname from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
            where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and a.atttypid in ('text'::regtype, 'varchar'::regtype, 'jsonb'::regtype, 'json'::regtype) loop
    execute format('select count(*) from %s where %I::text like any ($1)', r.t, r.attname) into n using motifs;
    if n > 0 then res := res || jsonb_build_object(r.t || '.' || r.attname, n); end if;
  end loop;
  select count(*) into n from storage.objects where name like any (motifs);
  if n > 0 then res := res || jsonb_build_object('storage.objects', n); end if;
  return res;
end $f$;
`
const balayage = <T,>(appel: string): T => json<T>(`${BALAYAGE}\nselect ${appel};`)
const objetsSous = (d: string) => compter(`storage.objects where starts_with(name, '${d}/')`)
const objetsParSeau = (d: string) => json<Record<string, number>>(`select coalesce(json_object_agg(bucket_id, n), '{}') from (select bucket_id, count(*) n from storage.objects where starts_with(name, '${d}/') group by 1) x`)

// ── 12a. Le cabinet complété ─────────────────────────────────────────────────────────────────────────────────────────────
{
  // Le dossier « Démonstration », par son script, dans le cabinet de ce chef. Sa garde exige une nature commune au 215400, que la
  // réplique n'a pas toujours (la production l'a) : posée si elle manque, avant toute empreinte.
  requete(`insert into natures_immobilisation (libelle, duree_annees_defaut, ordre, compte_immobilisation)
    select 'Matériel fictif 215400 (répétition)', 5, 90, '215400' where not exists (select 1 from natures_immobilisation where dossier_id is null and compte_immobilisation = '215400')`)
  exiger(requete(`select count(*) from dossiers where id = '${DEMO}'`) === '0', `le dossier ${DEMO} est déjà dans la réplique`)
  const brut = readFileSync(new URL('../demonstration/demonstration.sql', import.meta.url), 'utf8')
  exiger(brut.includes(`'ADRESSE DU CHEF DU CABINET', true)`), 'la ligne PARAMÈTRE du script de la démonstration a changé')
  // Chaque « de300000 » du script est le début d'un identifiant fixe de la démonstration (aucun autre texte ne le porte) : relu,
  // il doit le rester, sans quoi le changement de préfixe toucherait autre chose.
  const occurrences = brut.split('de300000').length - 1
  const fixes: string[] = brut.match(/de300000-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g) ?? []
  exiger(occurrences > 0 && fixes.length === occurrences && fixes.includes(DEMO_FIXE), `le script de la démonstration porte « de300000 » hors de ses identifiants (${occurrences} occurrences, ${fixes.length} identifiants)`)
  // Le script reconnaît les lignes que ses gestes écrivent à l'empreinte de leur contenu, les identifiants réels ramenés à leurs
  // jetons (`pg_temp.demo_inv`) : sous un autre préfixe, ses identifiants fixes y reviennent au leur, et chaque empreinte attendue
  // reste celle que le script porte.
  const ANCRE_DE_DEMO_INV = 'return r;\nend $F$;\ncreate or replace function pg_temp.demo_cles('
  exiger(brut.split(ANCRE_DE_DEMO_INV).length === 2, 'la fin de `pg_temp.demo_inv` a changé dans le script de la démonstration')
  const script = DEMONSTRATION_DEJA_LA
    ? brut.replaceAll('de300000-', `${PREFIXE_DE_LA_DEMO}-`).replace(ANCRE_DE_DEMO_INV, ANCRE_DE_DEMO_INV.replace('return r;', `return replace(r, '${PREFIXE_DE_LA_DEMO}-', 'de300000-');`))
    : brut
  if (DEMONSTRATION_DEJA_LA) console.log(`12a. « Démonstration » est déjà dans la réplique (${requete(`select cabinet_id from dossiers where id = '${DEMO_FIXE}'`)}) : collé ici sous ${DEMO}`)
  const d = psql(script.replace(`'ADRESSE DU CHEF DU CABINET', true)`, `'${COMPTES.chef.email}', true)`))
  exiger(d.code === 0 && requete(`select cabinet_id::text from dossiers where id = '${DEMO}'`) === CABINET, `le dossier « Démonstration » collé dans le cabinet (${d.erreurs.slice(0, 300)})`)
  // Le dossier du cabinet, désigné par son chef, une lettre de mission acceptée sur papier (la forme d'une restauration, comme
  // supabase/essais/depotDesHonoraires.sql), une facture d'honoraires facturée et validée, déposée chez le client.
  const DK = uuid('00d', 1)
  const L1 = uuid('00e', 1)
  requete(`insert into dossiers (id, nom, cabinet_id, code_email, mode_comptable, compte_notes_de_frais, siret, adresse, statut_tva) values
      ('${K}', 'LE CABINET ${RUN}', '${CABINET}', 'fonctions-cabinet-${RUN}', 'tresorerie', '455000', '12345678200010', '4 rue Fictive 75004 Paris', 'redevable');
    insert into documents_divers (id, dossier_id, storage_path, nom_fichier, categorie, storage_hash) values ('${DK}', '${K}', '${K}/divers/signee.pdf', 'signee.pdf', 'autre', repeat('ab', 32));`)
  const des = sous(COMPTES.chef.id, `select designer_dossier_du_cabinet('${CABINET}', '${K}');`)
  exiger(des.ok, `le chef désigne le dossier du cabinet (${des.ok ? '' : des.refus})`)
  requete(`insert into lettres_de_mission (id, dossier_id, dossier_client_id, missions, honoraires, date_effet, premier_exercice,
      fin_initiale, reconduction_tacite, signataire_nom, identite_client, identite_cabinet, clauses, empreinte, proposee_le,
      proposee_par, acceptee_le, acceptee_par, mode_acceptation, empreinte_acceptee, document_signe_id, empreinte_papier, signee_le, auteur)
    values ('${L1}', '${K}', '${D}', '{tenue_comptable}', '[{"forme": "forfait", "libelle": "Tenue mensuelle", "montant_ht": 150, "periodicite": "mois"}]',
      '2026-01-01', 2026, '2026-12-31', true, 'Signataire', '{}', '{}', '{sous_traitance}', repeat('7', 64), '2025-12-01',
      '${SUPER.id}', '2025-12-05', '${SUPER.id}', 'papier', repeat('7', 64), '${DK}', repeat('ab', 32), '2025-12-04', '${SUPER.id}')`)
  const h = sous(COMPTES.chef.id, `select facturer_honoraires('${K}', ${js([{ lettre_id: L1, ligne: 1, periode_debut: '2026-01-01', periode_fin: '2026-01-31' }])}, 20, null)::text;`)
  exiger(h.ok, `les honoraires facturés (${h.ok ? '' : h.refus})`)
  const fh = (h as { sortie: string }).sortie
  const v = sous(COMPTES.chef.id, `select numero from enregistrer_facture('${K}', '${fh}', (select to_jsonb(f) from factures_emises f where f.id = '${fh}'),
    (select jsonb_agg(jsonb_build_object('designation', designation, 'quantite', quantite, 'prix_unitaire_ht', prix_unitaire_ht, 'taux_tva', taux_tva, 'unite', unite, 'nature', nature) order by ordre)
       from facture_lignes where facture_id = '${fh}'), true);`)
  exiger(v.ok, `la facture d'honoraires validée (${v.ok ? '' : v.refus})`)
  requete(`insert into storage.objects (bucket_id, name, metadata) values ('pieces', '${D}/honoraires-${RUN}.pdf', '{"mimetype": "application/pdf", "size": 1234}')`)
  const dep = sous(COMPTES.chef.id, `select deposer_honoraires_chez_le_client('${K}', '${fh}', '${D}/honoraires-${RUN}.pdf', repeat('c', 64))::text;`)
  exiger(dep.ok, `la facture d'honoraires déposée chez le client (${dep.ok ? '' : dep.refus})`)
  // Une écriture libre de 2026 dans la démonstration, comme l'onglet Écritures la saisit (supabase/essais/contrePassationDesEcrituresLibres.sql).
  const lignesEl = [['606400', 'debit', 12000, 'Fournitures de bureau'], ['606300', 'credit', 12000, 'Petit outillage']]
  const el = sous(COMPTES.chef.id, `select enregistrer_ecriture_libre('${DEMO}', ${js({ id: null, date: '2026-06-30', libelle: 'Reclassement fictif', motif: 'Motif de la répétition.', avec_extourne: false, piece_citee_id: null,
    lignes: lignesEl.map(([compte, sens, centimes, poste]) => ({ compte, sens, centimes, poste_2035: poste, compte_lib: null })) })}, ${js([{ date: '2026-06-30', journal: 'OD', libelle: 'Reclassement fictif',
    lignes: lignesEl.map(([compte, sens, centimes]) => ({ compte, sens, centimes })) }])}, null)::text;`)
  exiger(el.ok, `l'écriture libre (${el.ok ? '' : el.refus})`)
  // La règle apprise « pour tout le cabinet » (FichePiece), sur une catégorie COMMUNE : elle ne part avec aucun dossier.
  const regle = sous(COMPTES.chef.id, `insert into tiers_categories_cabinet (cabinet_id, tiers_normalise, categorie_id)
    select '${CABINET}', 'fournisseur fictif brelmont', id from categories where dossier_id is null and code = 'loyer' returning id;`)
  exiger(regle.ok, `la règle du cabinet (${regle.ok ? '' : regle.refus})`)
  // Un fichier dans chaque seau de chaque dossier, les originaux des pièces de la démonstration (2025 figées comprises), le logo.
  const dossiers = [D, D2, D3, DEMO, K]
  requete(`insert into storage.objects (bucket_id, name, metadata) select s, n, '{"mimetype": "application/pdf", "size": 1234}'::jsonb from (values
    ${dossiers.map((d) => `('pieces', '${d}/repetition-${RUN}.pdf'), ('packs', '${d}/2026-01-${RUN}/pack.zip'), ('ventes', '${d}/logos/logo-${RUN}.png'), ('ventes', '${d}/imports/lot-${RUN}/original.pdf'), ('documents-cabinet', '${d}/${uuid('00f', 1)}/document.pdf')`).join(',\n    ')},
    ('cabinet-logos', '${CABINET}/logo-${RUN}.png')) v(s, n);
    insert into storage.objects (bucket_id, name, metadata) select 'pieces', p.storage_path, '{"mimetype": "application/pdf", "size": 1234}'::jsonb
      from pieces p where p.dossier_id = '${DEMO}' and p.storage_path is not null and not exists (select 1 from storage.objects o where o.bucket_id = 'pieces' and o.name = p.storage_path);
    update cabinets set logo_storage_path = '${CABINET}/logo-${RUN}.png' where id = '${CABINET}';`)
  // Ce qui est au cabinet, de proche en proche : le cabinet, ses dossiers, puis toute ligne qui cite un identifiant déjà retenu.
  requete(`create schema if not exists repetition; create table ${IDS} (id uuid primary key);
    insert into ${IDS} values ('${CABINET}'), ${dossiers.map((d) => `('${d}')`).join(', ')};`)
  for (let passe = 0; passe < 8; passe++) {
    const avant = compter(IDS)
    requete(`${BALAYAGE}\ndo $$ declare r record; begin
      for r in select c.oid, c.oid::regclass::text t from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'id' and a.atttypid = 'uuid'::regtype
                where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') loop
        execute format('insert into ${IDS} select id from %s x where %s on conflict do nothing', r.t, pg_temp.predicat(r.oid));
      end loop; end $$;`)
    if (compter(IDS) === avant) break
  }
  console.log(`12a. le cabinet complété : ${compter(IDS)} identifiants retenus, ${dossiers.map((d) => objetsSous(d)).reduce((a, b) => a + b, 0)} fichiers sous ses dossiers, ${requete(`select count(*) from exercices_valides where dossier_id = '${DEMO}'`)} exercice validé`)
}
const NOTRES_AVANT = balayage<Record<string, number>>('pg_temp.notres()')
const AUTRES_AVANT = balayage<Record<string, string>>('pg_temp.empreintes()')
const USAGERS_AVANT = requete(`select md5(string_agg(id::text || coalesce(email, ''), ',' order by id)) from auth.users where id <> '${COMPTES.chef.id}'`)
const autresBouges = () => {
  const apres = balayage<Record<string, string>>('pg_temp.empreintes()')
  return [...new Set([...Object.keys(AUTRES_AVANT), ...Object.keys(apres)])].filter((t) => AUTRES_AVANT[t] !== apres[t])
}
const notresBouges = () => {
  const apres = balayage<Record<string, number>>('pg_temp.notres()')
  return [...new Set([...Object.keys(NOTRES_AVANT), ...Object.keys(apres)])].filter((t) => NOTRES_AVANT[t] !== apres[t]).map((t) => `${t} ${NOTRES_AVANT[t] ?? 0}→${apres[t] ?? 0}`)
}
const logoPresent = () => compter(`storage.objects where bucket_id = 'cabinet-logos' and starts_with(name, '${CABINET}/')`)

// ── 12b. delete-cabinet refuse, et rien ne bouge ─────────────────────────────────────────────────────────────────────────
{
  const refus: [string, string, string, unknown, number][] = [
    ['dc-membre', 'un membre de l’équipe (pas super-administrateur)', COMPTES.membre.jeton, { cabinetId: CABINET }, 403],
    ['dc-chef', 'le chef du cabinet lui-même', COMPTES.chef.jeton, { cabinetId: CABINET }, 403],
    ['dc-sans-cabinet', 'le super-administrateur, sans cabinetId', SUPER.jeton, {}, 400],
    ['dc-pas-uuid', 'le super-administrateur, un cabinetId qui n’est pas un UUID', SUPER.jeton, { cabinetId: `${CABINET}/../x` }, 400],
    ['dc-inconnu', 'le super-administrateur, un cabinet inconnu', SUPER.jeton, { cabinetId: uuid('002', 99) }, 404],
  ]
  for (const [cle, appel, jeton, corps, attendu] of refus) {
    const r = await appeler(DC, parJeton(DC, jeton, corps))
    const fautes = [...r.refusDeLaBase]
    if (r.statut !== attendu) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 160)}`)
    juger(cle, DC, appel, fautes, `${r.statut}, rien lu au-delà de l’appelant`, true)
  }
  const r = await appeler(DC, parJeton(DC, SUPER.jeton, { cabinetId: CABINET }))
  const fautes = [...r.refusDeLaBase.filter((x) => !/^cabinets 23503 /.test(x))]
  const erreur = String((r.json as { error?: unknown }).error ?? '')
  if (r.statut !== 409 || !/encore des dossiers/.test(erreur) || !erreur.includes(`« LE CABINET ${RUN} »`)) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 240)}`)
  if (logoPresent() !== 1) fautes.push('le logo public retiré d’un cabinet resté')
  const bouges = notresBouges()
  if (bouges.length > 0) fautes.push(`les lignes du cabinet ont bougé : ${bouges.join(', ')}`)
  juger('dc-complet', DC, 'le cabinet complet (cinq dossiers, une équipe, un logo), par le super-administrateur', fautes,
    '409 : la base refuse la ligne (23503), le refus nomme le dossier du cabinet ; ni une ligne du cabinet ni son logo n’ont bougé', true)
}

// ── 12c. La suppression d'un dossier par l'écran ─────────────────────────────────────────────────────────────────────────
const FIGES_RESTES: string[] = []
const leveDe = async (f: () => Promise<unknown>): Promise<string | null> => {
  try { await f(); return null } catch (e) { return e instanceof Error ? e.message : JSON.stringify(e) }
}
/** Le dossier parti : aucune ligne de `public` ne cite plus ce dossier ni une ligne qui en dépendait — sauf les consommations de
 *  l'assistant, que la base garde au cabinet, le dossier remis à nul (ASSIST-Q1) ; aucun texte ne porte son identifiant ; le bilan
 *  rendu dit exactement les fichiers restés sous son préfixe. */
function apresLaSuppression(d: string, bilan: { demandes: number; retires: number; echecs: unknown[]; inventaireIncomplet: boolean }, restesAdmis: number): string[] {
  const fautes: string[] = []
  if (compter(`dossiers where id = '${d}'`) !== 0) fautes.push('le dossier est resté')
  const textes = balayage<Record<string, number>>(`pg_temp.textes(array['${d}'::uuid])`)
  if (Object.keys(textes).filter((t) => t !== 'storage.objects').length > 0) fautes.push(`son identifiant reste écrit dans ${JSON.stringify(textes)}`)
  const restes = objetsSous(d)
  if (bilan.inventaireIncomplet) fautes.push('inventaire dit incomplet')
  if (bilan.demandes - bilan.retires !== restes) fautes.push(`le bilan dit ${bilan.demandes - bilan.retires} fichier(s) resté(s), le stockage en garde ${restes}`)
  if (restes !== restesAdmis) fautes.push(`${restes} fichier(s) resté(s) sous son préfixe (attendus : ${restesAdmis}) ${JSON.stringify(objetsParSeau(d))}`)
  return fautes
}
{
  // Le membre de l'équipe, qui suit le dossier D : refusé avant tout retrait (le prédicat de `dossiers_delete` relu).
  brancherLaPoche(adresse!, COMPTES.membre.id)
  const avant = objetsSous(D)
  const m = await leveDe(() => supprimerDossierDefinitivement(D, { superAdministrateur: false }))
  juger('sd-membre', 'suppressionDossier', 'un membre de l’équipe supprime un dossier qu’il suit', [
    ...(m === SUPPRESSION_AU_CHEF ? [] : [`levé : ${m}`]), ...(objetsSous(D) === avant && compter(`dossiers where id = '${D}'`) === 1 ? [] : ['des fichiers retirés, ou le dossier parti']),
  ], 'refusé avant le stockage, aux mots de l’écran ; ni fichier ni ligne retirés', true)
}
brancherLaPoche(adresse!, COMPTES.chef.id)
{
  // Le dossier validé, conservé dix ans par son chef : refusé ; la conservation levée ; refusé sans son paquet ; supprimé avec.
  const pose = await conserverLeDossier(DEMO)
  exiger(pose.ok, `la conservation posée (${pose.ok ? '' : pose.message})`)
  const avant = objetsSous(DEMO)
  const c = await leveDe(() => supprimerDossierDefinitivement(DEMO, { superAdministrateur: false }))
  const temoin = sous(COMPTES.chef.id, `begin; delete from dossiers where id = '${DEMO}' returning id; rollback;`)
  juger('sd-conserve', 'suppressionDossier', 'supprimer le dossier conservé dix ans', [
    ...(c !== null && /conserv/i.test(c) ? [] : [`levé : ${c}`]), ...(temoin.ok ? ['la BASE a laissé partir la ligne du dossier conservé'] : []),
    ...(objetsSous(DEMO) === avant && compter(`dossiers where id = '${DEMO}'`) === 1 ? [] : ['des fichiers retirés, ou le dossier parti']),
  ], `refusé avant le stockage (« ${c?.slice(0, 80)}… ») ; la base refuse aussi la ligne (${temoin.ok ? '' : temoin.refus.slice(0, 90)})`, true)
  const levee = await leverLaConservation(DEMO)
  exiger(levee.ok, `la conservation levée (${levee.ok ? '' : levee.message})`)
  const p = await leveDe(() => supprimerDossierDefinitivement(DEMO, { superAdministrateur: false }))
  juger('sd-sans-paquet', 'suppressionDossier', 'supprimer le dossier validé sans son paquet d’archive', [
    ...(p !== null && /paquet/i.test(p) ? [] : [`levé : ${p}`]), ...(objetsSous(DEMO) === avant ? [] : ['des fichiers retirés']),
  ], 'refusé avant le stockage, la conservation levée', true)
  const empreinte = requete(`select empreinte from exercices_valides where dossier_id = '${DEMO}' and annee = 2025`)
  const paquet = await enregistrerLePaquetTelecharge({ dossierId: DEMO, annee: 2025, empreinteExercice: empreinte, empreinteDuManifeste: '0'.repeat(64), fichiers: 1, nonVerifiees: 0 })
  exiger(paquet.ok, `le paquet d'archive noté (${paquet.ok ? '' : paquet.message})`)
  // Les originaux des pièces figées (2025) restent : le stockage les garde tant que leur ligne existe, et le second passage du chef ne
  // les atteint plus, la ligne du dossier partie (INAL12-Q1). Le bilan doit les compter.
  // Comptés sous la session du chef : `fichier_fige` est NULLE pour qui n'administre pas le dossier (le superutilisateur sans session).
  const figesLus = sous(COMPTES.chef.id, `select coalesce(string_agg(o.name, ',' order by o.name), '') from storage.objects o where o.bucket_id = 'pieces' and starts_with(o.name, '${DEMO}/') and fichier_fige(o.name);`)
  exiger(figesLus.ok, `les originaux figés lus sous le chef (${figesLus.ok ? '' : figesLus.refus})`)
  FIGES_RESTES.push(...(figesLus as { sortie: string }).sortie.split(',').filter(Boolean))
  const figes = FIGES_RESTES.length
  let bilan = { demandes: 0, retires: 0, echecs: [] as unknown[], inventaireIncomplet: true }
  const e = await leveDe(async () => { bilan = await supprimerDossierDefinitivement(DEMO, { superAdministrateur: false }) })
  juger('sd-valide', 'suppressionDossier', 'supprimer le dossier validé, son paquet noté (le chef)', [...(e === null ? [] : [`levé : ${e}`]), ...apresLaSuppression(DEMO, bilan, figes)],
    `supprimé ; ${bilan.retires} fichier(s) retiré(s) sur ${bilan.demandes}, les ${figes} originaux figés restés et comptés au bilan (INAL12-Q1) ; aucune ligne ni aucun texte ne le cite plus`)
}
{
  // Le dossier du cabinet : sans ses factures nommées, refusé ; nommées, supprimé, sa désignation remise à nul ; la pièce déposée chez
  // le client reste au client.
  const sans = await leveDe(() => supprimerDossierDefinitivement(K, { superAdministrateur: false }))
  juger('sd-cabinet-sans-nommer', 'suppressionDossier', 'supprimer le dossier du cabinet sans nommer ses factures', [
    ...(sans !== null && /nommé/.test(sans) ? [] : [`levé : ${sans}`]), ...(compter(`dossiers where id = '${K}'`) === 1 ? [] : ['le dossier est parti']),
  ], 'refusé avant le stockage : la confirmation doit nommer les factures qui partent', true)
  const lues = await lireLesFacturesQuiPartent(K)
  exiger(lues.etat === 'lue' && lues.factures.length === 1, `les factures du dossier du cabinet lues (${JSON.stringify(lues).slice(0, 200)})`)
  let bilan = { demandes: 0, retires: 0, echecs: [] as unknown[], inventaireIncomplet: true }
  const e = await leveDe(async () => { bilan = await supprimerDossierDefinitivement(K, { superAdministrateur: false, facturesNommees: lues.etat === 'lue' ? lues.factures.map((f) => f.id) : [] }) })
  const fautes = [...(e === null ? [] : [`levé : ${e}`]), ...apresLaSuppression(K, bilan, 0)]
  if (requete(`select coalesce(dossier_du_cabinet::text, 'nul') from cabinets where id = '${CABINET}'`) !== 'nul') fautes.push('la désignation du cabinet cite encore le dossier parti')
  if (compter(`pieces where dossier_id = '${D}' and storage_path = '${D}/honoraires-${RUN}.pdf'`) !== 1) fautes.push('la facture d’honoraires déposée chez le client est partie avec le dossier du cabinet')
  juger('sd-cabinet', 'suppressionDossier', 'supprimer le dossier du cabinet, ses factures nommées (le chef)', fautes,
    `supprimé avec sa facture d’honoraires ; la désignation remise à nul, la pièce déposée chez le client gardée ; ${bilan.retires}/${bilan.demandes} fichier(s) retiré(s)`)
}
for (const [cle, d, nom] of [['sd-d1', D, 'le premier dossier (pièces reçues, accès client, lettre de mission)'], ['sd-d2', D2, 'le second dossier'],
  ['sd-d3', D3, 'le dossier basculé (factures validées et transmises, statuts reçus, pièces Super PDP)']] as const) {
  let bilan = { demandes: 0, retires: 0, echecs: [] as unknown[], inventaireIncomplet: true }
  const e = await leveDe(async () => { bilan = await supprimerDossierDefinitivement(d, { superAdministrateur: false }) })
  juger(cle, 'suppressionDossier', `supprimer ${nom} (le chef)`, [...(e === null ? [] : [`levé : ${e.slice(0, 300)}`]), ...apresLaSuppression(d, bilan, 0)],
    `supprimé ; ${bilan.retires}/${bilan.demandes} fichier(s) retiré(s), aucun resté ; aucune ligne ni aucun texte ne le cite plus`)
}
brancherLaPoche(adresse!, null)

// ── 12d. L'équipe retirée, puis delete-cabinet ───────────────────────────────────────────────────────────────────────────
{
  // Comme l'écran Équipe (« Retirer ») : la ligne de cabinet_admins, sous le chef ; le compte de connexion reste (il le dit).
  brancherLaPoche(adresse!, COMPTES.chef.id)
  const membres = json<{ user_id: string }[]>(`select coalesce(json_agg(json_build_object('user_id', user_id)), '[]') from cabinet_admins where cabinet_id = '${CABINET}' and user_id <> '${COMPTES.chef.id}'`)
  for (const m of membres) {
    const { data, error } = await pocheDeLEcran.from('cabinet_admins').delete().eq('user_id', m.user_id).eq('cabinet_id', CABINET).select('user_id').maybeSingle()
    exiger(!error && data !== null, `le membre ${m.user_id} retiré par le chef (${JSON.stringify(error)})`)
  }
  brancherLaPoche(adresse!, null)
  const sans = await appeler(DC, parJeton(DC, SUPER.jeton, { cabinetId: CABINET }))
  juger('dc-a-confirmer', DC, 'le cabinet vidé, son chef seul, sans confirmation', [...sans.refusDeLaBase,
    ...(sans.statut === 409 && (sans.json as { chefAConfirmer?: unknown }).chefAConfirmer === COMPTES.chef.email && compter(`cabinet_admins where cabinet_id = '${CABINET}'`) === 1 && logoPresent() === 1 ? [] : [`statut ${sans.statut} ${sans.texte.slice(0, 200)}`])],
    '409 « chefAConfirmer » : l’adresse du chef nommée, rien retiré', true)
  const autre = await appeler(DC, parJeton(DC, SUPER.jeton, { cabinetId: CABINET, chefConfirme: `autre-${COMPTES.chef.email}` }))
  juger('dc-mauvaise-confirmation', DC, 'une autre adresse confirmée', [...autre.refusDeLaBase,
    ...(autre.statut === 409 && compter(`cabinet_admins where cabinet_id = '${CABINET}'`) === 1 ? [] : [`statut ${autre.statut}`])], '409, rien retiré', true)
  const r = await appeler(DC, parJeton(DC, SUPER.jeton, { cabinetId: CABINET, chefConfirme: COMPTES.chef.email.toUpperCase() }))
  const corps = r.json as { ok?: unknown; logos?: { liste?: string; retires?: number; echecs?: number }; chefRetire?: unknown; error?: unknown }
  const fautes = [...r.refusDeLaBase]
  if (r.statut !== 200 || corps.ok !== true) fautes.push(`statut ${r.statut} ${r.texte.slice(0, 300)}`)
  if (compter(`cabinets where id = '${CABINET}'`) !== 0) fautes.push(`le cabinet reste (${compter(`tiers_categories_cabinet where cabinet_id = '${CABINET}'`)} règle(s) de catégorie du cabinet, ${compter(`cabinet_admins where cabinet_id = '${CABINET}'`)} membre(s), ${compter(`dossiers where cabinet_id = '${CABINET}'`)} dossier(s))`)
  if (r.statut === 409 && compter(`cabinet_admins where cabinet_id = '${CABINET}' and user_id = '${COMPTES.chef.id}'`) !== 1) fautes.push('le chef, retiré avant le refus, n’est pas revenu')
  if (corps.logos?.liste !== 'lue' || corps.logos.retires !== 1 || corps.logos.echecs !== 0) fautes.push(`bilan des logos ${JSON.stringify(corps.logos)}`)
  if (logoPresent() !== 0) fautes.push(`${logoPresent()} logo(s) resté(s) dans le seau public`)
  if (compter(`auth.users where id = '${COMPTES.chef.id}'`) !== 0 && r.statut === 200) fautes.push('le compte du chef reste')
  juger('dc-final', DC, 'le cabinet vidé, son chef confirmé (le super-administrateur)', fautes, '200 : le chef puis le cabinet retirés, le logo public retiré (« lue », 1, 0), le compte du chef retiré')
  if (compter(`cabinets where id = '${CABINET}'`) !== 0) {
    // Le défaut établi, pour finir le balayage : la règle retirée à la main, puis la fonction rappelée.
    requete(`delete from tiers_categories_cabinet where cabinet_id = '${CABINET}'`)
    const encore = await appeler(DC, parJeton(DC, SUPER.jeton, { cabinetId: CABINET, chefConfirme: COMPTES.chef.email }))
    console.log(`  (la règle du cabinet retirée en superutilisateur, delete-cabinet rappelé : ${encore.statut} ${encore.texte.slice(0, 160)})`)
  }
}
{
  // Le balayage final : rien du cabinet, rien d'un autre cabinet touché.
  const restes = balayage<Record<string, number>>('pg_temp.notres()')
  const textes = balayage<Record<string, number>>(`pg_temp.textes(array['${CABINET}', '${D}', '${D2}', '${D3}', '${DEMO}', '${K}']::uuid[])`)
  const autres = autresBouges()
  const usagers = requete(`select md5(string_agg(id::text || coalesce(email, ''), ',' order by id)) from auth.users where id <> '${COMPTES.chef.id}'`)
  const fautes: string[] = []
  if (Object.keys(restes).length > 0) fautes.push(`des lignes citent encore le cabinet ou ce qui en dépendait : ${JSON.stringify(restes)}`)
  // Les seuls objets admis : les originaux figés du dossier validé, que le chef ne retire pas (INAL12-Q1, à la recommandation) et que
  // le bilan de sa suppression a comptés ; aucun autre.
  const objetsRestes = requete(`select coalesce(string_agg(name, ',' order by name), '') from storage.objects where ${[CABINET, D, D2, D3, DEMO, K].map((x) => `starts_with(name, '${x}/')`).join(' or ')}`).split(',').filter(Boolean)
  const autresQueFiges = objetsRestes.filter((n) => !FIGES_RESTES.includes(n))
  if (Object.keys(textes).filter((t) => t !== 'storage.objects').length > 0) fautes.push(`un identifiant du cabinet reste écrit : ${JSON.stringify(textes)}`)
  if (autresQueFiges.length > 0) fautes.push(`${autresQueFiges.length} objet(s) du stockage restés hors des originaux figés : ${autresQueFiges.slice(0, 3).join(', ')}`)
  if (objetsRestes.length !== FIGES_RESTES.length) fautes.push(`${objetsRestes.length} objet(s) restés pour ${FIGES_RESTES.length} originaux figés comptés au bilan`)
  if (autres.length > 0) fautes.push(`ce qui n’était pas au cabinet a bougé : ${autres.join(', ')}`)
  if (usagers !== USAGERS_AVANT) fautes.push('un autre compte de auth.users a bougé')
  juger('balayage', 'toutes', `le balayage de ${Object.keys(AUTRES_AVANT).length - 1} tables et du stockage, après le cabinet`, fautes,
    `aucune ligne ni aucun texte du cabinet, aucun objet hors des ${FIGES_RESTES.length} originaux figés comptés au bilan (INAL12-Q1) ; l’empreinte de chaque table hors du cabinet identique avant et après ; les autres comptes intacts`)
  const sansRole = requete(`select count(*) from auth.users u where u.email like '%${RUN}%' and not exists (select 1 from cabinet_admins a where a.user_id = u.id)
    and not exists (select 1 from memberships m where m.user_id = u.id) and not exists (select 1 from super_admins s where s.user_id = u.id)`)
  console.log(`  constat : ${sansRole} compte(s) de connexion du cabinet restent sans aucun rôle — l’écran Équipe le dit (« son compte de connexion n’est pas supprimé »), un accès client retiré de même`)
}

// ── 13. create-cabinet : le cabinet neuf, le compte existant, le compte retiré quand l'écriture qui suit est refusée ──────────
// (25/12/2026) Puis le cabinet neuf retiré par delete-cabinet (CABNEUF-Q1), son chef avec lui. Un mot de passe que la règle d'un
// projet neuf admet ; le service d'authentification simulé sur auth.users (la section 0).
const CC = 'create-cabinet'
const MOT_DE_PASSE = 'Fictif-2026-Repetition!'
const cabinetsNommes = (nom: string) => compter(`cabinets where nom = ${lit(nom)}`)
const comptesA = (email: string) => compter(`auth.users where lower(email) = lower(${lit(email)})`)
{
  const corps = { nom: `Cabinet neuf ${RUN}`, email: `chef-neuf-${RUN}@repetition.invalid`, password: MOT_DE_PASSE }
  const m = await appeler(CC, parJeton(CC, COMPTES.membre.jeton, corps))
  juger('cc-membre', CC, 'un membre de l’équipe (pas super-administrateur)', [...m.refusDeLaBase, ...(m.statut === 403 && cabinetsNommes(corps.nom) === 0 && comptesA(corps.email) === 0 ? [] : [`statut ${m.statut}`])], '403, ni cabinet ni compte', true)
  const v = await appeler(CC, parJeton(CC, SUPER.jeton, { nom: corps.nom }))
  juger('cc-incomplet', CC, 'le super-administrateur, sans adresse ni mot de passe', [...v.refusDeLaBase, ...(v.statut === 400 && cabinetsNommes(corps.nom) === 0 ? [] : [`statut ${v.statut}`])], '400, ni cabinet ni compte', true)
  const f = await appeler(CC, parJeton(CC, SUPER.jeton, { ...corps, password: 'court' }))
  juger('cc-mot-de-passe', CC, 'un mot de passe de cinq caractères', [...f.refusDeLaBase, ...(f.statut === 400 && cabinetsNommes(corps.nom) === 0 && comptesA(corps.email) === 0 ? [] : [`statut ${f.statut}`])], '400 avant toute écriture', true)
  const e = await appeler(CC, parJeton(CC, SUPER.jeton, { ...corps, nom: `Cabinet doublon ${RUN}`, email: COMPTES.membre.email }))
  juger('cc-compte-existant', CC, 'l’adresse d’un compte déjà inscrit', [...e.refusDeLaBase,
    ...(e.statut === 409 && cabinetsNommes(`Cabinet doublon ${RUN}`) === 0 && comptesA(COMPTES.membre.email) === 1 ? [] : [`statut ${e.statut} ${e.texte.slice(0, 200)}, ${cabinetsNommes(`Cabinet doublon ${RUN}`)} cabinet(s) resté(s)`])],
    '409 « Un compte existe déjà » : le cabinet créé par l’appel retiré (aucun fantôme), le compte existant intact', true)
  const r = await appeler(CC, parJeton(CC, SUPER.jeton, corps))
  const id = String((r.json as { cabinetId?: unknown }).cabinetId ?? '')
  const ouverts = id ? compter(`options_des_cabinets where cabinet_id = ${lit(id)} and ouverte`) : -1
  const chef = id ? json<{ role: string; email: string }[]>(`select coalesce(json_agg(json_build_object('role', a.role, 'email', a.email)), '[]') from cabinet_admins a join auth.users u on u.id = a.user_id where a.cabinet_id = ${lit(id)} and lower(u.email) = lower(${lit(corps.email)})`) : []
  juger('cc-neuf', CC, 'un cabinet neuf (le super-administrateur)', [...r.refusDeLaBase,
    ...(r.statut === 200 && cabinetsNommes(corps.nom) === 1 && ouverts === 0 && chef.length === 1 && chef[0].role === 'comptable_en_chef' && comptesA(corps.email) === 1 ? [] : [`statut ${r.statut} ${r.texte.slice(0, 200)}, ${ouverts} module(s) ouvert(s), chef ${JSON.stringify(chef)}`])],
    '200 : le cabinet, son comptable en chef sous le compte créé, le socle seul (aucun module ouvert, OPT1)')
  // EDGE-Q3 : l'écriture du chef refusée (un déclencheur de la séance, en superutilisateur, sur la seule adresse de l'essai) —
  // le compte créé par l'appel retiré, puis le cabinet.
  const refuse = { nom: `Cabinet refusé ${RUN}`, email: `chef-refuse-${RUN}@repetition.invalid`, password: MOT_DE_PASSE }
  requete(`create function public.repetition_refus_du_chef_${RUN.replaceAll('-', '')}() returns trigger language plpgsql as $f$ begin
      if lower(new.email) = lower(${lit(refuse.email)}) then raise exception 'refus de la répétition' using errcode = '23514'; end if; return new; end $f$;
    create trigger repetition_refus_du_chef before insert on cabinet_admins for each row execute function public.repetition_refus_du_chef_${RUN.replaceAll('-', '')}();`)
  const q = await appeler(CC, parJeton(CC, SUPER.jeton, refuse))
  requete(`drop trigger repetition_refus_du_chef on cabinet_admins; drop function public.repetition_refus_du_chef_${RUN.replaceAll('-', '')}();`)
  juger('cc-chef-refuse', CC, 'l’écriture du comptable en chef refusée par la base (EDGE-Q3)', [...q.refusDeLaBase.filter((x) => !/^cabinet_admins 23514 /.test(x)),
    ...(q.statut === 500 && comptesA(refuse.email) === 0 && cabinetsNommes(refuse.nom) === 0 && /code 23514/.test(q.texte) && !/refus de la répétition/.test(q.texte) ? [] : [`statut ${q.statut} ${q.texte.slice(0, 240)}, ${comptesA(refuse.email)} compte(s), ${cabinetsNommes(refuse.nom)} cabinet(s)`])],
    '500, le code seul (jamais le message de la base) : le compte créé par l’appel retiré, puis le cabinet — ni fantôme ni compte orphelin', true)
  // Le cabinet neuf, retiré avec son chef (CABNEUF-Q1) : le compte du chef part, les options du cabinet avec lui.
  if (id) {
    const c1 = await appeler(DC, parJeton(DC, SUPER.jeton, { cabinetId: id }))
    const c2 = await appeler(DC, parJeton(DC, SUPER.jeton, { cabinetId: id, chefConfirme: corps.email }))
    juger('dc-cabinet-neuf', DC, 'retirer le cabinet neuf, son chef confirmé', [...c1.refusDeLaBase, ...c2.refusDeLaBase,
      ...(c1.statut === 409 && c2.statut === 200 && compter(`cabinets where id = ${lit(id)}`) === 0 && compter(`options_des_cabinets where cabinet_id = ${lit(id)}`) === 0 && comptesA(corps.email) === 0 ? [] : [`statuts ${c1.statut} puis ${c2.statut} ${c2.texte.slice(0, 200)}`])],
      '409 « chefAConfirmer », puis 200 : le cabinet, ses options et le compte de son chef retirés')
  }
}

// ── Le bilan ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
juger('messages-de-la-base', 'toutes', 'le message d’un refus de la réplique, dans une réponse ou un journal (règle du lot 4)', fuitesDeLaBase,
  `${journalDeLaPoche.filter((j) => j.code !== null).length} refus de la base pendant la passe, aucun recopié`)
console.log(`\n${table.length} appels : ${table.filter((t) => t.verdict === 'PASSE').length} passent, ${table.filter((t) => t.verdict === 'REFUSÉ, JUSTE').length} refusés à juste titre, ${table.filter((t) => t.verdict === 'DÉFAUT').length} défaut(s)`)
for (const t of table.filter((x) => x.verdict === 'DÉFAUT')) console.log(`  DÉFAUT ${t.cle} : ${t.preuve}`)
if (monde.exceptions.length > 0) console.log(`exceptions des fonctions : ${monde.exceptions.map(String).join(' | ').slice(0, 600)}`)
process.exitCode = echecs.length > 0 ? 1 : 0
