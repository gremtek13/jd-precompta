// LA SAUVEGARDE ET LA RESTAURATION DES DOSSIERS RICHES, EN BASE (25/12/2026) — chaque dossier que les passes de la répétition
// laissent dans une RÉPLIQUE (facturationEnBase.mts, espaceClientEnBase.mts, revisionEnBase.mts, deuxComptesEnBase.mts,
// praticienEnBase.mts, et ceux du semis), sauvegardé par la fonction de l'application (`exporterDossier`, lib/sauvegardeDonnees.ts,
// sous le chef de son cabinet, par le PostgREST de poche), supprimé comme l'onglet Informations le fait
// (`supprimerDossierDefinitivement`, sous le chef, le paquet d'archive de chaque exercice validé enregistré d'abord), restauré sous un
// super-administrateur jetable (`restaurerSauvegarde`, puis `verifierRestauration`), puis confronté depuis le CATALOGUE :
//   1. le plan : toute table de `public` qui porte un `dossier_id` ou remonte à un dossier par ses clés étrangères est au plan de
//      l'export (`planExportDossier`), ou hors de lui par un chemin déclaré (`cabinet`, `global`) — sinon une FAUTE ;
//   2. la sauvegarde porte tout : les lignes du dossier lues par le superutilisateur (hors RLS), table par table, contre celles
//      de la sauvegarde, aux exceptions déclarées près (`HORS_DE_LA_SAUVEGARDE`, chacune avec sa raison) ;
//   3. la base revient à l'identique : TOUTE la base (`public`), lue avant la sauvegarde et après la restauration, ligne à ligne et
//      colonne à colonne — un écart hors du dossier (une cascade qui touche un autre dossier, un lien mis à nul) se voit aussi ;
//      les exceptions déclarées (`COLONNES_TENUES`, `HORS_DE_LA_SAUVEGARDE`) nommées avec leur raison ;
//   4. l'empreinte de chaque exercice validé (`verifier_exercice_valide`) et la balance du brouillon, compte par compte ;
//   5. une sauvegarde faite par un membre de l'équipe (la marque, la réserve de l'attestation, et rien d'autre de moins que celle du
//      chef) et une lecture annoncée plus longue que ce qui revient (refusée par `exporterDossier`).
//
// Mode d'emploi, depuis la racine du dépôt (les passes jouées d'abord sur la MÊME copie ; deuxComptesEnBase.mts sous une horloge de
// février 2027, le serveur et l'outil sous libfaketime) :
//     node outils/repetition/lancer.mjs --sauvegarde postgresql://postgres@127.0.0.1:<port>/<base> [--dossiers=id,…]
// Sans `--dossiers`, tous les dossiers de la base. L'outil REFUSE une base nommée `postgres` : il supprime et restaure.
// Le récit : HISTORIQUE.md, 25/12/2026, « LA SAUVEGARDE DES DOSSIERS RICHES, EN BASE ».
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { brancherLaPoche, supabase as poche } from './postgrestDePoche.mts'
import { CHEMINS_DOSSIER, estLignePartagee, planExportDossier } from '../../src/lib/sauvegarde'
import { exporterDossier, restaurerSauvegarde, verifierRestauration, type SauvegardeDossier } from '../../src/lib/sauvegardeDonnees'
import { enregistrerLePaquetTelecharge } from '../../src/lib/departDuClientLecture'
import { supprimerDossierDefinitivement } from '../../src/lib/suppressionDossier'
import { affectationsNonPortees } from '../../src/lib/affectationsHorsDeLaSauvegarde'
import { raisonDeNePasAttester } from '../../src/lib/sauvegardesTelechargees'

const adresseLue = process.argv.find((a) => a.startsWith('postgresql://'))
if (!adresseLue || /\/postgres(\?|$)/.test(adresseLue)) throw new Error('sauvegardeEnBase : une réplique, jamais une base `postgres`')
const adresse: string = adresseLue
const demandes = (process.argv.find((a) => a.startsWith('--dossiers='))?.slice(11) ?? '').split(',').filter(Boolean)

// ── La base ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
function psql(script: string): { sortie: string; erreurs: string; code: number } {
  const r = spawnSync('psql', [adresse, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'], { input: `set timezone = 'UTC';\n${script}`, encoding: 'utf8', maxBuffer: 1 << 30 })
  return { sortie: r.stdout, erreurs: r.stderr, code: r.status ?? -1 }
}
function requete(sql: string): string {
  const r = psql(sql)
  if (r.code !== 0) throw new Error(`Requête refusée : ${r.erreurs}\n${sql.slice(0, 400)}`)
  return r.sortie.trim()
}
const lignesJson = <T,>(sql: string): T[] => JSON.parse(requete(`select coalesce(json_agg(x), '[]') from (${sql}) x`)) as T[]
const lit = (s: string) => `'${s.replaceAll("'", "''")}'`
type Ligne = Record<string, unknown>

// ── Le catalogue ────────────────────────────────────────────────────────────────────────────────────────────────────────
const TABLES = lignesJson<{ t: string; rls: boolean; policies: number }>(`
  select c.relname t, c.relrowsecurity rls,
    (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname and p.cmd in ('SELECT', 'ALL')
       and p.permissive = 'PERMISSIVE' and ('authenticated' = any(p.roles) or 'public' = any(p.roles)))::int policies
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') order by 1`)
const CLES = new Map(lignesJson<{ t: string; cols: string[] }>(`
  select conrelid::regclass::text t, array(select a.attname from unnest(conkey) with ordinality k(n, o) join pg_attribute a on a.attrelid = conrelid and a.attnum = k.n order by o) cols
  from pg_constraint where contype = 'p' and connamespace = 'public'::regnamespace`).map((x) => [x.t.replace(/^public\./, ''), x.cols]))
const LIENS = lignesJson<{ enfant: string; parent: string; cols: string[]; pcols: string[] }>(`
  select conrelid::regclass::text enfant, confrelid::regclass::text parent,
    array(select a.attname from unnest(conkey) with ordinality k(n, o) join pg_attribute a on a.attrelid = conrelid and a.attnum = k.n order by o) cols,
    array(select a.attname from unnest(confkey) with ordinality k(n, o) join pg_attribute a on a.attrelid = confrelid and a.attnum = k.n order by o) pcols
  from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace and confrelid::regclass::text not like '%.%'`)
  .map((l) => ({ ...l, enfant: l.enfant.replace(/^public\./, ''), parent: l.parent.replace(/^public\./, '') }))
const AVEC_DOSSIER_ID = new Set(lignesJson<{ t: string }>(`select table_name t from information_schema.columns where table_schema = 'public' and column_name = 'dossier_id'`).map((x) => x.t))

// Les tables d'un dossier, depuis le catalogue : `dossiers`, toute table qui porte un `dossier_id`, et, de proche en proche, toute
// table dont une clé étrangère pointe l'une d'elles. Les référentiels (`cabinets`, `roles_comptables`…) n'en sont pas : rien n'y
// remonte à un dossier.
// Une table hors du plan par un chemin déclaré (`cabinet`, `global`) qui ne porte pas de `dossier_id` n'est pas d'un dossier, même si
// une de ses colonnes en pointe un (`cabinets.dossier_du_cabinet`, LM1) : le chemin ne passe pas par elle.
const horsDesDossiers = (t: string) => !AVEC_DOSSIER_ID.has(t)
  && (CHEMINS_DOSSIER[t]?.acces === 'cabinet' || CHEMINS_DOSSIER[t]?.acces === 'global')
const DU_DOSSIER = new Set<string>(['dossiers', ...AVEC_DOSSIER_ID])
for (let change = true; change;) {
  change = false
  for (const l of LIENS) if (DU_DOSSIER.has(l.parent) && !DU_DOSSIER.has(l.enfant) && !horsDesDossiers(l.enfant)) { DU_DOSSIER.add(l.enfant); change = true }
}

// ── 1. Le plan contre le catalogue ──────────────────────────────────────────────────────────────────────────────────────
const AU_PLAN = new Set(planExportDossier().map((e) => e.table))
const HORS_DU_PLAN_DECLARE = new Set(Object.entries(CHEMINS_DOSSIER).filter(([, c]) => c.acces === 'cabinet' || c.acces === 'global').map(([t]) => t))
const fautesDuPlan = [...DU_DOSSIER].filter((t) => !AU_PLAN.has(t) && !HORS_DU_PLAN_DECLARE.has(t)).sort()
const tablesDuPlanAbsentes = [...AU_PLAN].filter((t) => !TABLES.some((x) => x.t === t)).sort()
console.log(`1. le catalogue : ${TABLES.length} tables dans public, ${DU_DOSSIER.size} d'un dossier ; au plan ${[...DU_DOSSIER].filter((t) => AU_PLAN.has(t)).length}, hors du plan par un chemin déclaré ${[...DU_DOSSIER].filter((t) => HORS_DU_PLAN_DECLARE.has(t)).length}`)
console.log(`   tables d'un dossier ni au plan ni déclarées hors de lui : ${fautesDuPlan.join(', ') || 'aucune'} ; tables du plan absentes de la base : ${tablesDuPlanAbsentes.join(', ') || 'aucune'}`)
// Au plan, sous la RLS, mais sans aucune policy de lecture : la sauvegarde les lit vides. Chacune doit être déclarée ci-dessous.
const LUES_VIDES = TABLES.filter((x) => AU_PLAN.has(x.t) && x.rls && x.policies === 0).map((x) => x.t)

// ── Les exceptions déclarées, chacune avec sa raison (lue dans le plan, lib/sauvegarde.ts) ───────────────────────────────
/** Les tables d'un dossier dont la sauvegarde ne porte pas les lignes, voulu : la restauration les rend vides. */
const HORS_DE_LA_SAUVEGARDE: Record<string, string> = {
  cles_des_lots_teletransmission: 'BOR3-Q1 : la clé des lots ne quitte pas la base, aucune policy (lue vide)',
  lots_teletransmission_importes: 'BOR3 : le registre des empreintes des lots, aucune policy (lu vide) ; la fonction d’import retient la période restaurée',
  consommations_de_l_assistant: 'ASSIST-Q1 : le journal de l’assistant, au cabinet (`acces: cabinet`), le dossier mis à nul',
  sauvegardes_telechargees: 'SAUVQ1-Q1 : une sauvegarde ne porte pas sa propre trace (`acces: cabinet`)',
  lectures_directes_d_extract_piece: 'EDGE-Q1 : un journal d’extract-piece, sans policy (`acces: cabinet`)',
  receptions_reservees: 'EDGE-Q2 : un journal de receive-email, sans policy (`acces: cabinet`)',
  envois_du_jour: 'MAIL-PLAFOND-Q1 : un compteur du jour de send-email (`acces: cabinet`)',
  pages_du_jour: 'EXTRACT-PAGES-Q1 : un compteur du jour d’extract-piece (`acces: cabinet`)',
  copies_des_fichiers: 'INAL6 : la copie des fichiers est du cabinet (`acces: cabinet`)',
  originaux_liberes: 'A8D2A : un journal du cabinet (`acces: cabinet`)',
  // RESTAU-Q3 (lib/restaurationInterrompue.ts, `CE_QUE_LA_SAUVEGARDE_NE_PORTE_PAS`) : aucune policy, lues à zéro ligne, dites au manifeste.
  connexions_bancaires: 'RESTAU-Q3 : aucune policy ; la connexion se refait depuis l’onglet Banque',
  connexions_plateformes: 'RESTAU-Q3 : aucune policy ; le secret ne quitte pas la base, la connexion se refait',
  superpdp_credentials: 'RESTAU-Q3 : aucune policy ; les identifiants Super PDP se ressaisissent',
  facture_numerotation: 'RESTAU-Q3 : aucune policy ; la numérotation reprend du plus haut numéro émis de la série',
  devis_numerotation: 'RESTAU-Q3 : aucune policy ; la numérotation reprend du plus haut numéro émis',
  contacts_numerotation: 'RESTAU-Q3 (EXP58-Q2) : aucune policy ; le code suivant reprend du plus haut code',
}
/** Les colonnes que la base tient elle-même, et qu'une réinsertion ne garde pas : leur écart n'est pas un défaut. Vide d'avance :
 *  une colonne n'y entre qu'avec sa raison, sur un constat. */
const COLONNES_TENUES: Record<string, { colonnes: readonly string[]; raison: string }> = {
  cabinets: {
    colonnes: ['dossier_du_cabinet'],
    raison: 'LM1 (lib/sauvegarde.ts, `met_a_null`) : la désignation du dossier du cabinet n’est d’aucune sauvegarde ; mise à nul quand le dossier part, le chef la refait après la restauration (HR-Q1)',
  },
}
/** Les écarts d'une colonne tenue, dits à part avec leur raison. */
const ecartsVoulus: string[] = []

// ── Les lectures ────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Toute la base (`public`), par le superutilisateur, hors RLS : une table, ses lignes. */
function instantane(): Map<string, Ligne[]> {
  const sortie = requete(TABLES.map((x) => `select ${lit(x.t)} || chr(9) || coalesce((select jsonb_agg(to_jsonb(t))::text from public.${x.t} t), '[]');`).join('\n'))
  const m = new Map<string, Ligne[]>()
  for (const l of sortie.split('\n')) {
    const i = l.indexOf('\t')
    m.set(l.slice(0, i), JSON.parse(l.slice(i + 1)) as Ligne[])
  }
  return m
}
const cleDe = (table: string, l: Ligne) => {
  const cle = CLES.get(table)
  return cle ? cle.map((c) => JSON.stringify(l[c])).join('|') : JSON.stringify(Object.fromEntries(Object.entries(l).sort()))
}
/** Les lignes d'un dossier, table par table, dans un instantané : `dossier_id`, sinon une clé étrangère vers une ligne du dossier. */
function lignesDuDossier(tout: Map<string, Ligne[]>, dossier: string): Map<string, Ligne[]> {
  const m = new Map<string, Ligne[]>()
  m.set('dossiers', (tout.get('dossiers') ?? []).filter((l) => l.id === dossier))
  for (const t of AVEC_DOSSIER_ID) if (t !== 'dossiers') m.set(t, (tout.get(t) ?? []).filter((l) => l.dossier_id === dossier))
  for (let change = true; change;) {
    change = false
    for (const t of DU_DOSSIER) {
      if (AVEC_DOSSIER_ID.has(t) || t === 'dossiers') continue
      const avant = m.get(t)?.length ?? 0
      const liens = LIENS.filter((l) => l.enfant === t && m.has(l.parent))
      const parents = liens.map((l) => ({ l, cles: new Set((m.get(l.parent) ?? []).map((p) => l.pcols.map((c) => JSON.stringify(p[c])).join('|'))) }))
      const lignes = (tout.get(t) ?? []).filter((x) => parents.some(({ l, cles }) => cles.has(l.cols.map((c) => JSON.stringify(x[c])).join('|'))))
      m.set(t, lignes)
      if (lignes.length !== avant) change = true
    }
  }
  return m
}
const valeur = (v: unknown) => JSON.stringify(v ?? null)
/** Les écarts de deux jeux de lignes d'une table : absentes, en trop, et chaque colonne changée (hors des colonnes tenues). */
function ecarts(table: string, avant: Ligne[], apres: Ligne[]): string[] {
  const tenues = new Set(COLONNES_TENUES[table]?.colonnes ?? [])
  const a = new Map(avant.map((l) => [cleDe(table, l), l]))
  const b = new Map(apres.map((l) => [cleDe(table, l), l]))
  const r: string[] = []
  for (const [k, l] of a) {
    const l2 = b.get(k)
    if (!l2) { r.push(`${table} ${k} : absente`); continue }
    for (const c of new Set([...Object.keys(l), ...Object.keys(l2)])) {
      if (valeur(l[c]) === valeur(l2[c])) continue
      const e = `${table} ${k} : ${c} ${valeur(l[c]).slice(0, 80)} → ${valeur(l2[c]).slice(0, 80)}`
      if (tenues.has(c)) ecartsVoulus.push(`${e} (${COLONNES_TENUES[table].raison})`)
      else r.push(e)
    }
  }
  for (const k of b.keys()) if (!a.has(k)) r.push(`${table} ${k} : en trop`)
  return r
}

// ── Les comptes ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const RUN = randomBytes(4).toString('hex')
const SUPER = `${RUN}-0000-4000-8999-000000000001`
const MEMBRE = `${RUN}-0000-4000-8999-000000000002`
requete(`insert into auth.users (id, email) values ('${SUPER}', 'super-${RUN}@repetition.invalid'), ('${MEMBRE}', 'membre-${RUN}@repetition.invalid');
  insert into super_admins (user_id) values ('${SUPER}');`)

const constats: string[] = []
const constat = (s: string) => { constats.push(s); console.log(`  CONSTAT : ${s}`) }
if (fautesDuPlan.length > 0) constat(`1. tables d'un dossier hors du plan, sans chemin déclaré : ${fautesDuPlan.join(', ')}`)
for (const t of LUES_VIDES) if (!HORS_DE_LA_SAUVEGARDE[t]) constat(`1. ${t} est au plan sans aucune policy de lecture : la sauvegarde la lit vide, et rien ne le déclare`)

const dossiers = lignesJson<{ id: string; nom: string; cabinet_id: string }>(`select id, nom, cabinet_id from dossiers ${demandes.length ? `where id in (${demandes.map(lit).join(',')})` : ''} order by created_at, id`)
// Le dossier du cabinet (LM1) en dernier : ses honoraires citent les dossiers de ses clients, restaurés avant lui.
dossiers.sort((x, y) => Number(requete(`select count(*) from cabinets where dossier_du_cabinet = '${x.id}'`)) - Number(requete(`select count(*) from cabinets where dossier_du_cabinet = '${y.id}'`)))
console.log(`\n${dossiers.length} dossier(s) à sauvegarder, supprimer et restaurer`)

let membreEprouve = false
let partielEprouve = false
const bilanDesDossiers: string[] = []
for (const d of dossiers) {
  console.log(`\n── ${d.nom} (${d.id})`)
  const chef = requete(`select coalesce((select user_id::text from cabinet_admins where cabinet_id = '${d.cabinet_id}' and role = 'comptable_en_chef' order by user_id limit 1), '')`)
  const auteur = chef || SUPER
  if (!chef) console.log('  aucun chef du cabinet : la sauvegarde et la suppression sous le super-administrateur')
  // Le paquet d'archive de chaque exercice validé, comme le bouton l'enregistre (sinon la garde du départ refuse la suppression).
  const annees = requete(`select coalesce(string_agg(annee::text, ',' order by annee), '') from exercices_valides where dossier_id = '${d.id}'`).split(',').filter(Boolean).map(Number)
  brancherLaPoche(adresse, auteur)
  for (const a of annees) {
    const empreinte = requete(`select empreinte from exercices_valides where dossier_id = '${d.id}' and annee = ${a}`)
    const p = await enregistrerLePaquetTelecharge({ dossierId: d.id, annee: a, empreinteExercice: empreinte, empreinteDuManifeste: '0'.repeat(64), fichiers: 1, nonVerifiees: 0 })
    if (!p.ok) constat(`${d.nom} : le paquet d'archive de ${a} refusé (${p.message})`)
  }
  const empreintesAvant = new Map(annees.map((a) => [a, requete(`select empreinte from exercices_valides where dossier_id = '${d.id}' and annee = ${a}`)] as const))
  // La balance par `trim_scale` : la restauration réinsère les montants par JSON (`150.00` relu en nombre, réécrit `150`) — la même
  // valeur, une autre échelle d'un `numeric` sans précision ; les empreintes des exercices passent déjà par `trim_scale`.
  const balance = () => requete(`select coalesce(string_agg(compte || ' ' || d || ' ' || c, '; ' order by compte), '') from (select compte, trim_scale(sum(case when sens = 'debit' then montant else 0 end))::text d, trim_scale(sum(case when sens = 'credit' then montant else 0 end))::text c from ecritures_brouillon where dossier_id = '${d.id}' group by 1) b`)
  const balanceAvant = balance()
  const avant = instantane()
  const duDossier = lignesDuDossier(avant, d.id)

  // 2. La sauvegarde de l'application, contre les lignes du dossier lues hors RLS.
  let sauvegarde: SauvegardeDossier
  try {
    sauvegarde = await exporterDossier(d.id, chef ? 'chef_ou_super_administrateur' : 'chef_ou_super_administrateur')
  } catch (e) {
    constat(`${d.nom} : exporterDossier a levé (${e instanceof Error ? e.message.slice(0, 300) : JSON.stringify(e)})`)
    continue
  }
  const manques: string[] = []
  for (const t of DU_DOSSIER) {
    const enBase = duDossier.get(t) ?? []
    const porte = (sauvegarde.contenu[t] ?? []).filter((l) => !estLignePartagee(t, l))
    if (enBase.length === 0 && porte.length === 0) continue
    if (!AU_PLAN.has(t)) {
      if (enBase.length > 0 && !HORS_DE_LA_SAUVEGARDE[t]) manques.push(`${t} : ${enBase.length} ligne(s), hors du plan sans raison déclarée`)
      continue
    }
    const e = ecarts(t, enBase, porte)
    if (e.length > 0 && !HORS_DE_LA_SAUVEGARDE[t]) manques.push(...e.slice(0, 5), ...(e.length > 5 ? [`${t} : … ${e.length} écarts`] : []))
  }
  const lignesPortees = Object.values(sauvegarde.contenu).reduce((n, l) => n + l.length, 0)
  const tablesNonVides = [...DU_DOSSIER].filter((t) => (duDossier.get(t) ?? []).length > 0)
  console.log(`  2. sauvegarde : ${lignesPortees} lignes ; le dossier en base : ${tablesNonVides.length} tables non vides, ${tablesNonVides.reduce((n, t) => n + duDossier.get(t)!.length, 0)} lignes ; ce que la sauvegarde ne porte pas : ${manques.length === 0 ? 'rien' : `\n    ${manques.join('\n    ')}`}`)
  if (manques.length > 0) constat(`${d.nom} : la sauvegarde ne porte pas tout (${manques.length} écart(s))`)
  const perdusHors = tablesNonVides.filter((t) => HORS_DE_LA_SAUVEGARDE[t]).map((t) => `${t} (${duDossier.get(t)!.length})`)
  if (perdusHors.length) console.log(`     hors de la sauvegarde, voulu : ${perdusHors.join(', ')}`)
  if (sauvegarde.manifeste.liensPerdus.length > 0) console.log(`     liens perdus que le manifeste dit : ${sauvegarde.manifeste.liensPerdus.map((l) => `${l.table}.${l.colonne}`).join(', ')}`)

  // 5. Une sauvegarde faite par un membre de l'équipe, sur le premier dossier qui a un chef : la marque, la réserve, et rien d'autre
  // de moins que la sauvegarde du chef que les affectations.
  if (!membreEprouve && chef) {
    membreEprouve = true
    requete(`insert into cabinet_admins (user_id, cabinet_id, role, email) values ('${MEMBRE}', '${d.cabinet_id}', 'comptable', 'membre-${RUN}@repetition.invalid');
      insert into dossier_assignations (dossier_id, user_id) values ('${d.id}', '${MEMBRE}');`)
    brancherLaPoche(adresse, MEMBRE)
    try {
      const s2 = await exporterDossier(d.id, 'membre_de_l_equipe')
      brancherLaPoche(adresse, chef)
      const s1 = await exporterDossier(d.id, 'chef_ou_super_administrateur')
      const differentes = Object.keys(s1.contenu).filter((t) => ecarts(t, s1.contenu[t], s2.contenu[t] ?? []).length > 0)
      const reserve = raisonDeNePasAttester({ restaurable: true, logosManquants: false, affectationsNonPortees: affectationsNonPortees(s2.manifeste) })
      console.log(`  5. sauvegarde d'un membre : marque ${affectationsNonPortees(s2.manifeste) ? 'portée' : 'ABSENTE'} ; attestation ${reserve ? 'retenue' : 'ACCORDÉE'} ; tables où elle diffère de celle du chef : ${differentes.join(', ') || 'aucune'}`)
      if (!affectationsNonPortees(s2.manifeste) || reserve === null) constat('5. la sauvegarde d’un membre ne se marque pas, ou s’atteste')
      const autres = differentes.filter((t) => t !== 'dossier_assignations')
      if (autres.length > 0) constat(`5. la sauvegarde d’un membre perd, sans le dire, ${autres.join(', ')}`)
    } catch (e) {
      constat(`5. la sauvegarde d’un membre a levé : ${e instanceof Error ? e.message.slice(0, 300) : JSON.stringify(e)}`)
    }
    requete(`delete from dossier_assignations where user_id = '${MEMBRE}'; delete from cabinet_admins where user_id = '${MEMBRE}';`)
    brancherLaPoche(adresse, auteur)
  }
  // 5'. Une lecture annoncée plus longue que ce qui revient (le compte exact d'une table d'un dossier, faussé d'une ligne par le
  // client) : `exporterDossier` doit refuser, jamais rendre une sauvegarde amputée.
  if (!partielEprouve) {
    const cible = tablesNonVides.find((t) => AU_PLAN.has(t) && t !== 'dossiers')
    if (cible) {
      partielEprouve = true
      const fromDOrigine = poche.from.bind(poche)
      ;(poche as { from: unknown }).from = (table: string) => {
        const q = fromDOrigine(table)
        if (table !== cible) return q
        const then = q.then.bind(q)
        // Le constructeur est une promesse paresseuse : chaque `.order`/`.range` rend le même objet, `then` le joue.
        ;(q as { then: unknown }).then = (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) =>
          then((r: { count: number | null }) => ok({ ...r, count: r.count === null ? null : r.count + 1 }), ko)
        return q
      }
      try {
        await exporterDossier(d.id, 'chef_ou_super_administrateur')
        constat(`5'. une lecture de ${cible} annoncée plus longue que ce qui revient : exporterDossier a rendu une sauvegarde`)
      } catch (e) {
        console.log(`  5'. lecture partielle de ${cible} : ${e instanceof Error && /annonce .* lignes et .* ont été lues/.test(e.message) ? 'refusée (« annonce N lignes et M ont été lues »)' : `levée autrement : ${String(e).slice(0, 200)}`}`)
      } finally {
        ;(poche as { from: unknown }).from = fromDOrigine
      }
    }
  }

  // La suppression, comme l'onglet Informations, sous le chef (le super-administrateur sans chef).
  try {
    const facturesNommees = requete(`select coalesce(string_agg(numero, ',' order by numero), '') from factures_emises where dossier_id = '${d.id}' and numero is not null`).split(',').filter(Boolean)
    await supprimerDossierDefinitivement(d.id, { superAdministrateur: !chef, facturesNommees })
  } catch (e) {
    constat(`${d.nom} : supprimerDossierDefinitivement refuse (${e instanceof Error ? e.message.slice(0, 300) : JSON.stringify(e)}) ; le dossier n'est pas éprouvé`)
    continue
  }
  if (requete(`select count(*) from dossiers where id = '${d.id}'`) !== '0') { constat(`${d.nom} : le dossier est resté après la suppression`); continue }
  const apresSuppression = instantane()
  // Ce que la suppression a touché HORS du dossier (une autre ligne que les siennes) : chaque écart d'une ligne qui n'est pas du dossier.
  const horsDuDossier: string[] = []
  for (const { t } of TABLES) {
    const siennes = new Set((duDossier.get(t) ?? []).map((l) => cleDe(t, l)))
    const e = ecarts(t, (avant.get(t) ?? []).filter((l) => !siennes.has(cleDe(t, l))), apresSuppression.get(t) ?? [])
    horsDuDossier.push(...e)
  }
  if (horsDuDossier.length) console.log(`  la suppression touche hors du dossier : ${horsDuDossier.length} écart(s)\n    ${horsDuDossier.slice(0, 8).join('\n    ')}`)

  // La restauration, sous le super-administrateur, puis sa vérification par l'application.
  brancherLaPoche(adresse, SUPER)
  try {
    const r = await restaurerSauvegarde(sauvegarde)
    const v = await verifierRestauration(sauvegarde)
    console.log(`  restaurerSauvegarde : ${Object.values(r.lignesParTable).reduce((a, b) => a + b, 0)} lignes, ${r.liensReposes} lien(s) reposé(s) ; verifierRestauration : ${v.length === 0 ? 'aucun écart' : `${v.length} écart(s) : ${v.slice(0, 5).map((x) => `${x.table} ${x.motif} ${x.identite ?? ''}`).join(' ; ')}`}`)
    if (v.length > 0) constat(`${d.nom} : verifierRestauration rend ${v.length} écart(s)`)
  } catch (e) {
    constat(`${d.nom} : restaurerSauvegarde refuse ou s'arrête (${e instanceof Error ? e.message.slice(0, 600) : JSON.stringify(e)})`)
    bilanDesDossiers.push(`${d.nom} : NON RESTAURÉ`)
    continue
  }

  // 3. Toute la base, avant contre après.
  const apres = instantane()
  ecartsVoulus.length = 0
  const parTable: string[] = []
  const voulus: string[] = []
  for (const { t } of TABLES) {
    const e = ecarts(t, avant.get(t) ?? [], apres.get(t) ?? [])
    if (e.length === 0) continue
    if (HORS_DE_LA_SAUVEGARDE[t]) { voulus.push(`${t} (${e.length})`); continue }
    parTable.push(...e)
  }
  console.log(`  3. la base, avant la sauvegarde et après la restauration : ${parTable.length === 0 ? 'IDENTIQUE, ligne à ligne et colonne à colonne' : `${parTable.length} écart(s)\n    ${parTable.slice(0, 15).join('\n    ')}`}`)
  if (voulus.length) console.log(`     écarts voulus (hors de la sauvegarde) : ${voulus.join(', ')}`)
  for (const e of ecartsVoulus) console.log(`     écart voulu d'une colonne tenue : ${e}`)
  if (parTable.length > 0) constat(`${d.nom} : la base ne revient pas à l'identique (${parTable.length} écart(s), tables ${[...new Set(parTable.map((x) => x.split(' ')[0]))].join(', ')})`)

  // 4. L'empreinte de chaque exercice validé et la balance.
  for (const a of annees) {
    const verdict = requete(`select verifier_exercice_valide('${d.id}', ${a})::text`)
    const empreinte = requete(`select empreinte from exercices_valides where dossier_id = '${d.id}' and annee = ${a}`)
    console.log(`  4. exercice ${a} : verifier_exercice_valide ${verdict} ; empreinte ${empreinte === empreintesAvant.get(a) ? 'la même' : 'DIFFÉRENTE'}`)
    if (verdict !== 'true' || empreinte !== empreintesAvant.get(a)) constat(`${d.nom} : l'exercice ${a} restauré ne se vérifie pas (${verdict})`)
  }
  const balanceApres = balance()
  console.log(`  4. balance du brouillon : ${balanceAvant === balanceApres ? `la même (${balanceAvant.split('; ').filter(Boolean).length} comptes)` : 'DIFFÉRENTE'}`)
  if (balanceAvant !== balanceApres) constat(`${d.nom} : la balance diffère après la restauration (${balanceAvant} / ${balanceApres})`)
  bilanDesDossiers.push(`${d.nom} : ${tablesNonVides.length} tables, ${lignesPortees} lignes, ${parTable.length} écart(s)`)
}

console.log(`\n── Bilan : ${bilanDesDossiers.length} dossier(s)\n  ${bilanDesDossiers.join('\n  ')}`)
console.log(`\n${constats.length === 0 ? 'Aucun constat.' : `${constats.length} constat(s) :\n  - ${constats.join('\n  - ')}`}`)
process.exitCode = constats.length === 0 ? 0 : 1
