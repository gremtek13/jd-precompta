// LA DOUBLE AUTHENTIFICATION EN BASE (25/12/2026) — le SECOND TEMPS de C7 (la préparée 20, `deux_facteurs_exiges`) éprouvé sur une
// COPIE de réplique, la chaîne des préparées appliquée par le banc (outils/preparees/banc.py, sa classe `Banc` : la base neuve tirée
// de `mere`, le talon de GoTrue et de PostgREST, « Démonstration » collé, chaque préparée sous sa transaction et son rôle). La passe
// `--fonctions` (fonctionsEnBase.mts) pose `aal2` dans chaque jeton et ne joue aucune pré-requête : elle n'éprouve pas l'exigence.
// Celle-ci le fait, en trois couches, pour huit comptes fictifs de « Démonstration » — un chef, un membre de l'équipe assigné, un
// accès client (« Dossier », « Banque », « Ventes ») et un super-administrateur, chacun TENU à la double authentification (l'exigence
// posée après la migration) et NON TENU —, plus un chef dont le second facteur a été retiré (`retraits_deux_facteurs`) :
//   1. LES TABLES : toutes celles de `public` et de `storage` que `authenticated` peut lire ou écrire, LUES AU CATALOGUE, sous la
//      session du compte (le rôle et les revendications du jeton, sans pré-requête : ce que voient le service de stockage et
//      Realtime) — le compte de `select count(*)`, de `update … set c = c` et de `delete` (chacun dans une sous-transaction annulée),
//      l'issue d'un `insert … default values`, et un dépôt ciblé dans le seau `pieces` (le chemin que ses policies admettent) ;
//   2. LES FONCTIONS : toutes celles de `public` exécutables par `authenticated` (hors déclencheurs), appelées comme PostgREST les
//      appelle — `request.path` posé, la pré-requête lue de `pg_db_role_setting` sur `authenticator` jouée d'abord —, chaque argument
//      nul et typé, dans une sous-transaction annulée ; et, pour le compte tenu en aal1, les mêmes SANS pré-requête : celles qui
//      répondent alors ne sont gardées que par elle ;
//   3. LES EDGE FUNCTIONS : la vraie source des quatorze qui portent le bloc DEUX FACTEURS, son drapeau levé à la lecture, jouée par
//      le harnais (src/test/fonctionsEdge.ts) sur la réplique par le PostgREST de poche (postgrestDePoche.mts, la pré-requête
//      branchée) : tenu en aal1, un 403 qui dit la double authentification, aucune autre requête que `deux_facteurs_satisfaits`,
//      aucune dépense ; tenu en aal2 et non tenu en aal1, jamais ce refus.
// Chaque mesure se prend AVANT la migration (la chaîne sans la 20) et APRÈS (la 20 appliquée, les exigences posées). Un DÉFAUT :
// tenu en aal1 (ou jeton émis avant le retrait), une ligne lue, mise à jour ou retirée, une insertion ou un dépôt qui passe, une
// fonction atteinte hors des deux lectures de la porte, une Edge Function qui ne refuse pas ; tenu en aal2 ou non tenu, un verdict
// qui diffère de celui d'avant (même compte, même objet) ; enfin, au catalogue, une table de public ou `storage.objects` sans sa
// restrictive `deux_facteurs`. `--ordre=tete` applique la 20 AVANT toutes les autres préparées : chaque table qu'elles créent doit
// alors poser sa restrictive elle-même (deuxFacteursDesTablesNeuves.test.ts le lit au texte ; ici, en base).
//
// Mode d'emploi, en root, la grappe d'une COPIE de réplique démarrée (le banc lit son postmaster.pid) :
//
//     node outils/repetition/lancer.mjs --deux-facteurs --grappe=<copie> --port=<port> [--ordre=fin|tete] [--sorties=<dossier>]
//
// Il crée (et laisse, pour relecture) la base `banc_prep_df_<ordre>` ; il refuse une grappe `replique_*` et le port 5432 (le banc).
// Il sort en 1 sur un défaut. Le récit : HISTORIQUE.md, « LA DOUBLE AUTHENTIFICATION, SECOND TEMPS, ÉPROUVÉE EN BASE ».
import { spawnSync } from 'node:child_process'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { brancherLaPoche, brancherLaPreRequete, clientDePoche, journal as journalDeLaPoche, type SessionDePoche } from './postgrestDePoche.mts'
import { chargerFonction, CLE_PUBLIABLE, CLE_SECRETE, muter, nouveauMonde, sourceDe, URL_PROJET, type Monde } from '../../src/test/fonctionsEdge'

const option = (nom: string) => process.argv.find((a) => a.startsWith(`--${nom}=`))?.slice(nom.length + 3) ?? null
const grappe = option('grappe')
const port = Number(option('port'))
const ordre = option('ordre') ?? 'fin'
const sorties = option('sorties') ?? '/tmp'
// `--planter=<sql>` (répétable) : un défaut planté en superutilisateur après la 20 et les exigences (une policy retirée, une
// pré-requête vidée…), pour éprouver que la matrice le voit ; sur la copie seulement.
const plantes = process.argv.filter((a) => a.startsWith('--planter=')).map((a) => a.slice(10))
if (!grappe || !Number.isInteger(port) || port === 5432 || /(^|\/)replique_[^/]*\/?$/.test(grappe)) throw new Error('deuxFacteursEnBase : --grappe=<copie> et --port=<port> (jamais une réplique mère, jamais 5432)')
if (ordre !== 'fin' && ordre !== 'tete') throw new Error('deuxFacteursEnBase : --ordre=fin ou --ordre=tete')
const BASE = `banc_prep_df_${ordre}`
const adresse = `postgresql://postgres@127.0.0.1:${port}/${BASE}`
const RACINE = new URL('../..', import.meta.url).pathname
const TABLEAU = JSON.parse(readFileSync(`${RACINE}outils/preparees/tableau.json`, 'utf8')) as { ordre_de_la_chaine: string[] }
mkdirSync(sorties, { recursive: true })

// ── Le banc, pour la base et les préparées ──────────────────────────────────────────────────────────────────────────────
const PYTHON_DU_BANC = `
import sys, types, shutil, importlib.util
spec = importlib.util.spec_from_file_location('banc', sys.argv[1] + 'outils/preparees/banc.py')
banc = importlib.util.module_from_spec(spec); sys.dont_write_bytecode = True; spec.loader.exec_module(banc)
a = types.SimpleNamespace(grappe=sys.argv[2], port=int(sys.argv[3]), sorties=sys.argv[4], bin='/usr/lib/postgresql/17/bin',
                          modele='mere', proprietaire='proprietaire', garder=True, travailleurs=1)
b = banc.Banc(a)
try:
    b.demarrer()
    if sys.argv[5] == 'creer':
        b.creer_base(sys.argv[6]); b.pre_requete_a_zero(); b.talon(sys.argv[6]); b.coller_la_demonstration(sys.argv[6]); print('ok')
    elif sys.argv[5] == 'appliquer':
        b.version = banc.VERSION_DU_BANC + int(sys.argv[8])  # chaque préparée sous sa ligne d'historique, d'un processus à l'autre
        ok, err = b.appliquer(sys.argv[6], sys.argv[7]); print('ok' if ok else 'faute ' + err)
finally:
    b.arreter(); shutil.rmtree(b.tmp, ignore_errors=True)
`
let lignesDHistorique = 0
function banc(...args: string[]): string {
  if (args[0] === 'appliquer') args = [...args, String(lignesDHistorique++)]
  const r = spawnSync('python3', ['-I', '-c', PYTHON_DU_BANC, RACINE, grappe!, String(port), `${sorties}/banc`, ...args], { encoding: 'utf8', maxBuffer: 1 << 26 })
  const sortie = (r.stdout ?? '').trim().split('\n').at(-1) ?? ''
  if (r.status !== 0 || sortie !== 'ok') throw new Error(`deuxFacteursEnBase : le banc (${args.join(' ')}) : ${sortie} ${(r.stderr ?? '').slice(-600)}`)
  return sortie
}

function psql(script: string): string {
  const r = spawnSync('psql', [adresse, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'], { input: script, encoding: 'utf8', maxBuffer: 1 << 28 })
  if (r.status !== 0) throw new Error(`deuxFacteursEnBase : requête refusée : ${r.stderr.slice(0, 800)}\n${script.slice(0, 300)}`)
  return r.stdout.trim()
}
const lit = (s: string) => `'${s.replaceAll("'", "''")}'`

// ── 0. La base : la chaîne sans la 20 (ordre « fin »), ou rien (ordre « tête ») ─────────────────────────────────────────────
const chaine = TABLEAU.ordre_de_la_chaine
if (chaine.at(-1) !== '20') throw new Error('deuxFacteursEnBase : la chaîne du tableau ne finit plus par la 20 (C7)')
const avantLaVingt = ordre === 'fin' ? chaine.slice(0, -1) : []
const apresLaVingt = ordre === 'fin' ? [] : chaine.slice(0, -1)
banc('creer', BASE)
for (const no of avantLaVingt) banc('appliquer', BASE, no)
console.log(`0. ${BASE} : « Démonstration » collé, ${avantLaVingt.length} préparée(s) avant la 20`)

// ── 1. Les comptes ──────────────────────────────────────────────────────────────────────────────────────────────────────
const RUN = randomBytes(3).toString('hex')
const D = psql(`select id from dossiers where nom = 'Démonstration'`)
const CABINET = psql(`select cabinet_id from dossiers where id = ${lit(D)}`)
type Profil = 'chef' | 'membre' | 'client' | 'super'
const PROFILS: Profil[] = ['chef', 'membre', 'client', 'super']
const comptes: Record<string, { id: string; email: string; profil: Profil; tenu: boolean }> = {}
let n = 0
for (const p of PROFILS) for (const tenu of [true, false]) {
  n++
  comptes[`${p}_${tenu ? 't' : 'n'}`] = { id: `${RUN}df-0000-4000-8000-${String(n).padStart(12, '0')}`, email: `df-${p}-${tenu ? 't' : 'n'}-${RUN}@repetition.invalid`, profil: p, tenu }
}
comptes.chef_r = { id: `${RUN}df-0000-4000-8000-000000000099`, email: `df-chef-r-${RUN}@repetition.invalid`, profil: 'chef', tenu: false }
const C = Object.values(comptes)
psql(`insert into auth.users (id, email) values ${C.map((c) => `(${lit(c.id)}, ${lit(c.email)})`).join(', ')};
  insert into cabinet_admins (user_id, cabinet_id, role, email) select x.id::uuid, ${lit(CABINET)}, x.role, x.email from (values ${C.filter((c) => c.profil === 'chef' || c.profil === 'membre').map((c) => `(${lit(c.id)}, ${lit(c.profil === 'chef' ? 'comptable_en_chef' : 'comptable')}, ${lit(c.email)})`).join(', ')}) x(id, role, email);
  insert into dossier_assignations (dossier_id, user_id) select ${lit(D)}, x::uuid from unnest(array[${C.filter((c) => c.profil === 'membre').map((c) => lit(c.id)).join(', ')}]) x;
  insert into super_admins (user_id) select x::uuid from unnest(array[${C.filter((c) => c.profil === 'super').map((c) => lit(c.id)).join(', ')}]) x;
  insert into memberships (user_id, dossier_id, role, email, droit_dossier, droit_banque, droit_ventes) select x.id::uuid, ${lit(D)}, 'client', x.email, true, true, true
    from (values ${C.filter((c) => c.profil === 'client').map((c) => `(${lit(c.id)}, ${lit(c.email)})`).join(', ')}) x(id, email);
  insert into storage.objects (bucket_id, name, owner, owner_id) values ('pieces', ${lit(`${D}/semis-${RUN}.pdf`)}, ${lit(comptes.chef_n.id)}, ${lit(comptes.chef_n.id)});`)
console.log(`1. huit comptes et un retiré sur « Démonstration » (${D})`)

// ── 2. Les sondes ───────────────────────────────────────────────────────────────────────────────────────────────────────
interface Jeton { compte: string; aal: 'aal1' | 'aal2'; iat: number }
const maintenant = () => Math.floor(Date.now() / 1000)
const claims = (j: Jeton) => JSON.stringify({ sub: comptes[j.compte].id, role: 'authenticated', aal: j.aal, iat: j.iat, exp: j.iat + 3600 })
const sansGuillemet = (s: string) => { if (s.includes('$sonde$')) throw new Error('balise'); return s }

/** Les tables : `schéma.table` → « S<n> U<n> D<n> I<issue> » (un `!` et le code SQLSTATE pour une erreur, `-` sans le droit). */
function sonderLesTables(j: Jeton): Map<string, string> {
  const c = comptes[j.compte]
  const chemin = `${D}/${Date.now()}-${randomBytes(16).toString('hex')}.pdf`
  const sortie = psql(`set timezone = 'UTC';
begin;
set local statement_timeout = '1200s';
create temp table sonde (objet text, verdict text) on commit drop;
grant all on sonde to authenticated;
set local role authenticated;
set local request.jwt.claims = ${lit(claims(j))};
do $sonde$
declare
  r record; n bigint; v text; t text;
begin
  for r in select c.oid::regclass as t, ns.nspname || '.' || c.relname as objet,
                  (select a.attname from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
                     and a.attgenerated = '' and a.attidentity = '' order by a.attnum limit 1) as col
             from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
            where c.relkind in ('r', 'p') and ns.nspname in ('public', 'storage')
              and has_table_privilege(c.oid, 'SELECT, INSERT, UPDATE, DELETE')
            order by (ns.nspname || '.' || c.relname) collate "C" loop
    v := '';
    if has_table_privilege(r.t, 'SELECT') then
      begin execute format('select count(*) from %s', r.t) into n; v := v || 'S' || n;
      exception when others then v := v || 'S!' || sqlstate; end;
    else v := v || 'S-'; end if;
    if has_table_privilege(r.t, 'UPDATE') and has_table_privilege(r.t, 'SELECT') and r.col is not null then
      begin
        execute format('with x as (update %s set %I = %I returning 1) select count(*) from x', r.t, r.col, r.col) into n;
        v := v || ' U' || n; raise exception using errcode = 'ZZ999';
      exception when sqlstate 'ZZ999' then null; when others then v := v || ' U!' || sqlstate; end;
    else v := v || ' U-'; end if;
    if has_table_privilege(r.t, 'DELETE') and has_table_privilege(r.t, 'SELECT') then
      begin
        execute format('with x as (delete from %s returning 1) select count(*) from x', r.t) into n;
        v := v || ' D' || n; raise exception using errcode = 'ZZ999';
      exception when sqlstate 'ZZ999' then null; when others then v := v || ' D!' || sqlstate; end;
    else v := v || ' D-'; end if;
    if has_table_privilege(r.t, 'INSERT') then
      begin
        execute format('insert into %s default values', r.t);
        v := v || ' I+'; raise exception using errcode = 'ZZ999';
      exception when sqlstate 'ZZ999' then null; when others then v := v || ' I!' || sqlstate; end;
    else v := v || ' I-'; end if;
    insert into sonde values (r.objet, v);
  end loop;
  -- Le dépôt ciblé : un objet du seau des pièces, au chemin du dossier, comme le service de stockage l'écrit pour ce compte.
  -- (Le verdict se garde dans une variable : une ligne écrite dans la sonde avant le ZZ999 partirait avec l'annulation.)
  begin
    insert into storage.objects (bucket_id, name, owner, owner_id)
    values ('pieces', ${lit(chemin)}, ${lit(c.id)}::uuid, ${lit(c.id)});
    t := 'T+'; raise exception using errcode = 'ZZ999';
  exception when sqlstate 'ZZ999' then null; when others then t := 'T!' || sqlstate; end;
  insert into sonde values ('depot:pieces', t);
end
$sonde$;
reset role;
select objet || '§' || verdict from sonde order by objet collate "C";
rollback;`)
  return new Map(sortie.split('\n').filter(Boolean).map((l) => l.split('§') as [string, string]))
}

/** Les fonctions : `nom(types)` → « ok », « PGRST » (la pré-requête) ou le code SQLSTATE ; `pre` : la pré-requête jouée d'abord. */
function sonderLesFonctions(j: Jeton, pre: string | null): Map<string, string> {
  const sortie = psql(`set timezone = 'UTC';
begin;
set local statement_timeout = '1200s';
create temp table sonde (objet text, verdict text) on commit drop;
grant all on sonde to authenticated;
set local role authenticated;
set local request.jwt.claims = ${lit(claims(j))};
do $sonde$
declare
  r record; v text;
begin
  for r in select p.proname, p.oid::regprocedure::text as objet,
                  (select string_agg(case when p.provariadic <> 0 and u.o = p.pronargs then 'variadic ' else '' end
                                     || 'null::' || format_type(u.t, null), ', ' order by u.o)
                     from unnest(p.proargtypes) with ordinality u(t, o)) as args
             from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prorettype <> 'trigger'::regtype
              and p.prorettype <> 'event_trigger'::regtype and has_function_privilege(p.oid, 'EXECUTE')
            order by p.oid::regprocedure::text collate "C" loop
    begin
      ${pre === null ? '' : `perform set_config('request.path', '/rpc/' || r.proname, true);
      perform ${sansGuillemet(pre)}();`}
      execute format('select public.%I(%s)', r.proname, coalesce(r.args, ''));
      v := 'ok'; raise exception using errcode = 'ZZ999';
    exception when sqlstate 'ZZ999' then null; when others then v := sqlstate; end;
    insert into sonde values (r.objet, v);
  end loop;
end
$sonde$;
reset role;
select objet || '§' || verdict from sonde order by objet collate "C";
rollback;`)
  return new Map(sortie.split('\n').filter(Boolean).map((l) => l.split('§') as [string, string]))
}

const jeton = (compte: string, aal: 'aal1' | 'aal2', decalage = 0): Jeton => ({ compte, aal, iat: maintenant() + decalage })

// ── 3. Avant la 20 ──────────────────────────────────────────────────────────────────────────────────────────────────────
const avant = { tables: new Map<string, Map<string, string>>(), fonctions: new Map<string, Map<string, string>>() }
for (const k of Object.keys(comptes)) {
  avant.tables.set(k, sonderLesTables(jeton(k, 'aal1')))
  avant.fonctions.set(k, sonderLesFonctions(jeton(k, 'aal1'), null))
}
const discriminantes = Object.fromEntries([...avant.tables].map(([k, m]) => [k, [...m.values()].filter((v) => /^S[1-9]/.test(v)).length]))
const atteintesAvant = Object.fromEntries([...avant.fonctions].map(([k, m]) => [k, [...m.values()].filter((v) => v === 'ok').length]))
console.log(`3. tables lues avec au moins une ligne, par compte : ${JSON.stringify(discriminantes)} ; fonctions qui répondent sans erreur : ${JSON.stringify(atteintesAvant)}`)
console.log(`3. avant la 20 : ${avant.tables.get('chef_n')!.size} tables et objets, ${avant.fonctions.get('chef_n')!.size} fonctions, par compte`)

// ── 4. La 20, puis (ordre « tête ») les autres ; les exigences et le retrait posés ───────────────────────────────────────────
banc('appliquer', BASE, '20')
for (const no of apresLaVingt) banc('appliquer', BASE, no)
const preRequete = psql(`select substr(v, length('pgrst.db_pre_request=') + 1) from pg_db_role_setting s cross join lateral unnest(s.setconfig) v
  where s.setrole = 'authenticator'::regrole and v like 'pgrst.db_pre_request=%'`)
if (!/^public\.[a-z_]+$/.test(preRequete)) throw new Error(`deuxFacteursEnBase : la pré-requête lue n'a pas la forme attendue : « ${preRequete} »`)
const superNonTenu = comptes.super_n.id
psql(`insert into exigences_deux_facteurs (user_id, posee_par) select x::uuid, ${lit(superNonTenu)} from unnest(array[${C.filter((c) => c.tenu).map((c) => lit(c.id)).join(', ')}]) x;
  insert into retraits_deux_facteurs (user_id, facteurs, sessions, retire_par) values (${lit(comptes.chef_r.id)}, 1, 0, ${lit(superNonTenu)});`)
for (const sql of plantes) psql(sql)
console.log(`4. la 20 appliquée (${apresLaVingt.length} préparée(s) après elle), la pré-requête ${preRequete}, quatre exigences et un retrait`)

// ── 5. Le catalogue : chaque table de public et storage.objects porte sa restrictive ─────────────────────────────────────
const sansRestrictive = psql(`select coalesce(string_agg(r.oid::regclass::text, ', ' order by 1), '')
  from pg_class r where ((r.relnamespace = 'public'::regnamespace and r.relkind in ('r', 'p')) or r.oid = 'storage.objects'::regclass)
   and not exists (select 1 from pg_policy p where p.polrelid = r.oid and p.polname = 'deux_facteurs' and not p.polpermissive
                    and p.polcmd = '*' and p.polroles = array['authenticated'::regrole]::oid[]
                    and pg_get_expr(p.polqual, p.polrelid) ~ 'deux_facteurs_satisfaits\\(\\)' and pg_get_expr(p.polwithcheck, p.polrelid) ~ 'deux_facteurs_satisfaits\\(\\)')`)
const autresSchemas = psql(`select coalesce(string_agg(ns.nspname || '.' || c.relname || (case when c.relrowsecurity then ' (RLS)' else ' (sans RLS)' end), ', ' order by 1), '')
  from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
 where c.relkind in ('r', 'p', 'v', 'm', 'f') and ns.nspname not in ('public', 'pg_catalog', 'information_schema') and ns.nspname !~ '^pg_'
   and has_table_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, DELETE') and c.oid <> 'storage.objects'::regclass`)
const definerApres = Number(psql(`select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef and p.prokind = 'f'
  and p.prorettype <> 'trigger'::regtype and has_function_privilege('authenticated', p.oid, 'EXECUTE')`))
console.log(`5. sans restrictive : ${sansRestrictive || 'aucune'} ; hors de public lisibles par authenticated : ${autresSchemas || 'aucune'}`)

// ── 6. Après : la matrice ───────────────────────────────────────────────────────────────────────────────────────────────
const defauts: string[] = []
const ecarts: string[] = []
const matrice: Record<string, Record<string, number>> = {}
const PORTE = new Set(['deux_facteurs_satisfaits()', 'ma_double_authentification()'])
const verdictBloque = (v: string) => {
  // Rien lu, rien mis à jour, rien retiré, aucune insertion : une erreur (le refus de la RLS, une garde) ou zéro.
  const parties = v.split(' ')
  return parties.every((p) => p === 'T!42501' || /^[SUD](0|-|!.*)$/.test(p) || /^I(-|!.*)$/.test(p) || /^T!/.test(p))
}
function compter(cle: string, quoi: string) { matrice[cle] ??= {}; matrice[cle][quoi] = (matrice[cle][quoi] ?? 0) + 1 }

const cas: { cle: string; j: Jeton; bloque: boolean }[] = []
for (const p of PROFILS) {
  cas.push({ cle: `${p} tenu aal1`, j: jeton(`${p}_t`, 'aal1'), bloque: true })
  cas.push({ cle: `${p} tenu aal2`, j: jeton(`${p}_t`, 'aal2'), bloque: false })
  cas.push({ cle: `${p} non tenu aal1`, j: jeton(`${p}_n`, 'aal1'), bloque: false })
}
cas.push({ cle: 'chef retiré, jeton d’avant, aal2', j: jeton('chef_r', 'aal2', -3600), bloque: true })
cas.push({ cle: 'chef retiré, jeton d’après, aal1', j: jeton('chef_r', 'aal1', 5), bloque: false })
const seulementPreRequete: string[] = []
// Les jumeaux : le compte tenu en aal2 et le compte non tenu du même profil (les mêmes rôles) lisent et écrivent la même chose,
// APRÈS — la comparaison qui vaut aussi dans l'ordre « tête », où l'avant précède les autres préparées (leurs lignes de catalogue
// changent des comptes sans rapport avec la 20 : ces écarts-là sont dits, pas jugés).
const apres = new Map<string, { tables: Map<string, string>; fonctions: Map<string, string> }>()
const jumeaux: string[] = []
for (const { cle, j, bloque } of cas) {
  const tables = sonderLesTables(j)
  const fonctions = sonderLesFonctions(j, preRequete)
  apres.set(cle, { tables, fonctions })
  const jumeau = cle.endsWith(' non tenu aal1') ? apres.get(cle.replace(' non tenu aal1', ' tenu aal2')) : undefined
  if (jumeau) {
    for (const [o, v] of tables) if (jumeau.tables.get(o) !== v) jumeaux.push(`${cle} : ${o} « ${v} », tenu aal2 « ${jumeau.tables.get(o)} »`)
    for (const [o, v] of fonctions) if (jumeau.fonctions.get(o) !== v) jumeaux.push(`${cle} : ${o} ${v}, tenu aal2 ${jumeau.fonctions.get(o)}`)
  }
  const ref = { tables: avant.tables.get(j.compte)!, fonctions: avant.fonctions.get(j.compte)! }
  for (const [objet, v] of tables) {
    if (bloque) {
      if (verdictBloque(v)) compter(cle, 'tables fermées'); else { compter(cle, 'tables OUVERTES'); defauts.push(`${cle} : ${objet} ${v}`) }
    } else if (!ref.tables.has(objet)) compter(cle, 'tables neuves (sans mesure d’avant)')
    else if (ref.tables.get(objet) === v) compter(cle, 'tables comme avant')
    else { compter(cle, 'tables DIFFÉRENTES'); ecarts.push(`${cle} : ${objet} avant « ${ref.tables.get(objet)} », après « ${v} »`) }
  }
  for (const [objet, v] of fonctions) {
    const porte = PORTE.has(objet)
    if (bloque) {
      if (porte) compter(cle, 'fonctions de la porte')
      else if (v === 'PGRST') compter(cle, 'fonctions refusées par la pré-requête')
      else { compter(cle, 'fonctions ATTEINTES'); defauts.push(`${cle} : ${objet} → ${v}`) }
    } else if (v === 'PGRST') { compter(cle, 'fonctions REFUSÉES À TORT'); defauts.push(`${cle} : ${objet} refusée par la pré-requête`) }
    else if (!ref.fonctions.has(objet)) compter(cle, 'fonctions neuves (sans mesure d’avant)')
    else if (ref.fonctions.get(objet) === v) compter(cle, 'fonctions comme avant')
    else { compter(cle, 'fonctions DIFFÉRENTES'); ecarts.push(`${cle} : ${objet} avant ${ref.fonctions.get(objet)}, après ${v}`) }
  }
  if (cle === 'chef tenu aal1') {
    for (const [objet, v] of sonderLesFonctions(j, null)) if (v === 'ok' && !PORTE.has(objet)) seulementPreRequete.push(objet)
  }
  console.log(`6. ${cle} : ${JSON.stringify(matrice[cle])}`)
}

// ── 7. Les Edge Functions, leur vraie source, le drapeau levé ────────────────────────────────────────────────────────────
brancherLaPoche(adresse, null)
brancherLaPreRequete(preRequete)
const monde: Monde = nouveauMonde()
monde.minuteriesImmediates = true
let depenses = 0
const depense = () => { depenses++; throw new Error('deuxFacteursEnBase : une dépense') }
monde.textract = depense; monde.s3 = depense; monde.modele = depense; monde.resend.envoyer = depense
const jetons = new Map<string, Jeton>()
function jetonDe(j: Jeton): string { const t = `jeton-${j.compte}-${j.aal}-${j.iat}-${RUN}`; jetons.set(t, j); monde.sessions[t] = comptes[j.compte].id; return t }
const porteur = (h: string | null) => /^Bearer (\S+)$/i.exec(h ?? '')?.[1] ?? null
function createClientEnBase(url: unknown, cle: unknown, options?: unknown) {
  if (url !== URL_PROJET) throw new Error(`deuxFacteursEnBase : un client vers « ${String(url)} »`)
  const entetes = (options as { global?: { headers?: Record<string, string> } } | undefined)?.global?.headers ?? {}
  const autorisation = Object.entries(entetes).find(([k]) => k.toLowerCase() === 'authorization')?.[1] ?? null
  const j = jetons.get(porteur(autorisation) ?? '')
  const session: SessionDePoche = cle === CLE_SECRETE ? { role: 'service_role' }
    : j ? { role: 'authenticated', sub: comptes[j.compte].id, aal: j.aal, iat: j.iat } : { role: 'anon' }
  const getUser = async (jwt?: string) => {
    const k = jetons.get(jwt ?? porteur(autorisation) ?? '')
    return k ? { data: { user: { id: comptes[k.compte].id, email: comptes[k.compte].email, aud: 'authenticated', role: 'authenticated' } }, error: null }
      : { data: { user: null }, error: { message: 'invalid JWT', status: 403, code: 'bad_jwt' } }
  }
  const refus = async () => ({ data: { user: null, users: [] }, error: { status: 403, code: 'not_admin', message: 'User not allowed' } })
  return { ...clientDePoche(session), auth: { getUser, admin: { createUser: refus, listUsers: refus, getUserById: refus, updateUserById: refus, deleteUser: refus } } }
}
const SLUGS = ['agent-comptable', 'banque-connexion', 'create-cabinet', 'create-client-access', 'create-team-member', 'delete-cabinet', 'extract-piece',
  'plateforme-agreee', 'proposer-categorie', 'send-email', 'superpdp-credentials', 'superpdp-emit', 'superpdp-sync', 'taux-change-bce']
const ENV: Record<string, Record<string, string>> = {
  'banque-connexion': { ENABLE_BANKING_CLE_PRIVEE: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) as string },
}
const DRAPEAU = 'const DEUX_FACTEURS_EXIGES_EN_BASE = false'
const fonctionsVues: Record<string, string[]> = {}
for (const slug of SLUGS) {
  const source = sourceDe(slug)
  if (source.split(DRAPEAU).length !== 2) throw new Error(`deuxFacteursEnBase : ${slug} ne porte pas son drapeau baissé une fois`)
  const f = chargerFonction(slug, monde, { source: muter(source, [[DRAPEAU, 'const DEUX_FACTEURS_EXIGES_EN_BASE = true']]), createClient: createClientEnBase, env: ENV[slug] })
  const profil = slug === 'create-cabinet' || slug === 'delete-cabinet' ? 'super' : 'chef'
  const essais: { cle: string; j: Jeton; bloque: boolean }[] = [
    { cle: 'tenu aal1', j: jeton(`${profil}_t`, 'aal1'), bloque: true },
    { cle: 'tenu aal2', j: jeton(`${profil}_t`, 'aal2'), bloque: false },
    { cle: 'non tenu aal1', j: jeton(`${profil}_n`, 'aal1'), bloque: false },
    ...(slug === 'send-email' ? [{ cle: 'client tenu aal1', j: jeton('client_t', 'aal1'), bloque: true }, { cle: 'client tenu aal2', j: jeton('client_t', 'aal2'), bloque: false }] : []),
  ]
  fonctionsVues[slug] = []
  for (const { cle, j, bloque } of essais) {
    const t = jetonDe(j)
    const avantJ = journalDeLaPoche.length
    const depensesAvant = depenses
    const tenue = setInterval(() => {}, 1000)
    const r = await f.appeler(new Request(`${URL_PROJET}/functions/v1/${slug}`, {
      method: 'POST', headers: { apikey: CLE_PUBLIABLE, Authorization: `Bearer ${t}`, 'Content-Type': 'application/json', 'x-client-info': 'supabase-js/2' }, body: '{}',
    })).finally(() => clearInterval(tenue))
    const requetes = journalDeLaPoche.slice(avantJ).map((x) => `${x.cible}${x.code ? `(${x.code})` : ''}`)
    const refusDF = r.statut === 403 && /double authentification/.test(r.texte)
    const verdict = `${cle} → ${r.statut}${refusDF ? ' (refus DF)' : ''} ; requêtes : ${requetes.join(', ') || 'aucune'}${depenses > depensesAvant ? ' ; DÉPENSE' : ''}`
    fonctionsVues[slug].push(verdict)
    // extract-piece et taux-change-bce contrôlent d'abord que l'appelant est RATTACHÉ (un compte du cabinet, d'un accès ou le
    // super-administrateur, lus sous la clé du service, son seul compte) : la 401 d'un compte inconnu passe avant la porte.
    const permises = slug === 'extract-piece' || slug === 'taux-change-bce' ? ['cabinet_admins', 'memberships', 'super_admins'] : []
    if (bloque && (!refusDF || requetes.some((q) => q !== 'rpc:deux_facteurs_satisfaits' && !permises.includes(q)) || depenses > depensesAvant)) defauts.push(`${slug} ${verdict}`)
    if (!bloque && refusDF) defauts.push(`${slug} ${verdict}`)
    if (!bloque && !requetes.includes('rpc:deux_facteurs_satisfaits')) defauts.push(`${slug} ${verdict} (la porte n’a pas été lue)`)
  }
  console.log(`7. ${slug} : ${fonctionsVues[slug].join(' | ')}`)
}
brancherLaPreRequete(null)

// ── 8. Le bilan ─────────────────────────────────────────────────────────────────────────────────────────────────────────
if (sansRestrictive) defauts.push(`sans restrictive deux_facteurs : ${sansRestrictive}`)
for (const x of jumeaux) defauts.push(`jumeaux différents — ${x}`)
const ecartsJuges = ordre === 'fin' ? ecarts.length : 0
const bilan = { base: BASE, ordre, preRequete, plantes, jumeaux, discriminantes, atteintesAvant, matrice, defauts, ecarts, sansRestrictive, autresSchemas, definerApres, seulementPreRequete, fonctionsVues }
writeFileSync(`${sorties}/deuxFacteurs-${ordre}.json`, JSON.stringify(bilan, null, 2))
console.log(`\n8. ${defauts.length} défaut(s), ${ecarts.length} écart(s) avec avant ; ${seulementPreRequete.length} fonction(s) que seule la pré-requête garde (chef tenu aal1) ; ${definerApres} security definer exécutables par authenticated`)
for (const d of defauts.slice(0, 60)) console.log(`DÉFAUT ${d}`)
for (const e of ecarts.slice(0, 60)) console.log(`ÉCART ${e}`)
if (ordre === 'tete' && ecarts.length > 0) console.log(`(ordre « tête » : les ${ecarts.length} écarts avec avant tiennent aux préparées appliquées après la 20, ils ne sont pas jugés ; les jumeaux le sont)`)
process.exit(defauts.length + ecartsJuges > 0 ? 1 : 0)
