// LE SCRIPT DU DOSSIER DE DÉMONSTRATION (02/12/2026) — écrit `outils/demonstration/demonstration.sql`, le script que le cabinet
// COLLE dans l'éditeur SQL de Supabase, et les fichiers d'une démonstration en direct (`outils/demonstration/fichiers/`).
// Mode d'emploi : README.md, à côté ; le déroulé : DEROULE.md.
//
//     node outils/demonstration/lancer.mjs script postgresql://postgres@/<base>?host=<socket>&port=<port>
//
// L'outil REFUSE une base nommée `postgres` (jamais la production) : il écrit dans une RÉPLIQUE. Il y joue l'année tirée de la
// répétition (src/test/repetitionTiree.ts, graine 20251 pour 2025, 20262 décalée d'un an pour 2026, des noms de fournisseurs
// inventés) par les FONCTIONS SQL de l'application, sous le chef d'un cabinet jetable (le rôle `authenticated` et les
// revendications du jeton, comme supabase/essais/ et outils/repetition/enBase.mts), et ENREGISTRE chaque geste accepté : le
// script les rejoue dans le même ordre, dans UNE transaction, sous le chef du cabinet de celui qui le colle.
//
// LES IDENTIFIANTS QUE LA BASE TIRE (une facture, un encaissement, une ligne du brouillon…) diffèrent d'une base à l'autre. Le
// script n'en porte aucun : chacun y est un JETON (`dddddddd-dddd-4ddd-addd-…`), que `pg_temp.demo_t` remplace au moment de
// jouer le geste par l'identifiant tiré EN PRODUCTION. Après chaque étape, `pg_temp.demo_retrouver` reconnaît les lignes
// nouvelles de ses tables par une CLÉ (la ligne en JSON, sans son identifiant, ses horodatages ni ses colonnes tirées au hasard,
// les identifiants qu'elle cite ramenés à leurs jetons, et le rang de la ligne parmi ses égales) que l'outil a relevée sur la
// réplique ; une ligne de trop ou de moins arrête tout. Les identifiants que l'outil pose lui-même (le dossier, ses mouvements,
// ses pièces…) sont fixes, sous le préfixe `de300000-0000-4000-8` ; les catégories communes sont celles de la production
// (supabase/schema/reprise/categories_communes.sql), vérifiées en tête du script.
//
// Rien du cabinet n'entre au dépôt : le script trouve le cabinet par l'adresse de son chef, un paramètre que le cabinet écrit en
// tête du script au moment de le coller. Le test src/lib/scriptDeDemonstration.test.ts garde l'empreinte du script (celle du
// manifeste), l'absence de toute suppression et de tout identifiant qui ne soit ni fixe, ni un jeton, ni une catégorie commune.

import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import type { Categorie, CotisationDeclaree, LigneBancaire, OperationCaisse, Piece, PaiementAssuranceMaladie } from '../../src/lib/types'
import { genererEcheancier } from '../../src/lib/emprunts'
import { ANNEE, CATEGORIES, D, MODELE, NATURE_MATERIEL, OUVERTURE, PLAN, composer, tirerLAnnee, ReleveEnBase, LOYER, FRAIS_BANCAIRES, type AnneeTiree, type Composition, type MouvementTire, type FactureTiree } from '../../src/test/repetitionTiree'
import { ecritureDuMouvement } from '../../src/lib/affectationBanque'
import { ecritureDuVirementPersonnel } from '../../src/lib/virementPersonnel'
import { ecritureDuCompteDeBilan } from '../../src/lib/compteDeBilan'
import { ecritureDeLEcheance } from '../../src/lib/echeanceEmprunt'
import { ecritureDeLaCotisation } from '../../src/lib/cotisationRapprochee'
import { ecritureDuPaiementPersonnel } from '../../src/lib/cotisationPersonnelle'
import { ecritureDeLOperation } from '../../src/lib/caisse'
import { ecritureDeLaDotation } from '../../src/lib/amortissements'
import { ecritureDuForfait } from '../../src/lib/forfaitKilometrique'
import { mentionTva } from '../../src/lib/statutTva'
import { argumentsDuGeste, etatsDesVentesFacturees } from '../../src/lib/ecrituresVentesFactureesEcran'
import { arrondirPourFormulaire } from '../../src/lib/cases2035'
import { ECRITURES_LIBRES_ABSENTES } from '../../src/lib/ecrituresLibresDesExports'
import { CHAMPS_BNC_NON_EXPORTES, numeroterFec, referenceDUnePiece } from '../../src/lib/fec'
import { demandeDeValidation, instantane2035 } from '../../src/lib/validationExercice'
import { pdfDUneFacture, FOURNISSEURS, PIECES_DE_DECEMBRE } from './fichiers.mts'
import { FICHIER_DES_BORDEREAUX, lotsDeLExport, pdfDesBordereaux } from './bordereaux.mts'
import { COMPTE_BANCAIRE, DOSSIER, NOM_DU_DOSSIER, PREFIXE, ecranDeValidation, lireLeDossier, moteurs, type Lu } from './commun.mts'

// ── Les arguments ────────────────────────────────────────────────────────────────────────────────────────────────────
const adresse = process.argv.slice(2).find((a) => !a.startsWith('--'))
if (!adresse) throw new Error('Donnez l’adresse d’une réplique : postgresql://postgres@/<base>?host=<socket>&port=<port>.')
const nomDeLaBase = new URL(adresse).pathname.replace(/^\//, '')
if (nomDeLaBase === '' || nomDeLaBase === 'postgres') throw new Error(`Base « ${nomDeLaBase} » refusée : l’outil écrit, il ne joue que sur une réplique.`)
const ICI = new URL('.', import.meta.url).pathname
const GRAINE_2025 = 20251
const GRAINE_2026 = 20262

// ── Les identifiants : fixes sous le préfixe de la démonstration, ou des jetons ──────────────────────────────────────────
const R = (s: string) => s.replaceAll('00000000-0000-4000-8', PREFIXE).replaceAll('cb-essai', COMPTE_BANCAIRE)
const JETON = (n: number) => `dddddddd-dddd-4ddd-addd-${String(n).padStart(12, '0')}`
const J_CHEF = JETON(1)
const J_NATURE = JETON(2)
/** Les identifiants que le script peut citer en clair : fixes, jetons, catégories communes de la production. */
const COMMUNES = new Set(CATEGORIES.map((k) => k.id))
const RE_UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g
function citeQueDuPermis(texte: string, ou: string) {
  for (const u of texte.match(RE_UUID) ?? []) {
    if (u.startsWith(PREFIXE.slice(0, 8)) || u.startsWith('dddddddd-') || COMMUNES.has(u)) continue
    throw new Error(`${ou} cite un identifiant qui n'est ni fixe, ni un jeton, ni une catégorie commune : ${u}`)
  }
}

// ── La réplique : psql ───────────────────────────────────────────────────────────────────────────────────────────────
function psql(script: string): { sortie: string; erreurs: string; code: number } {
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

// ── Les fonctions du script, écrites une fois pour les deux schémas : `demo_gen` sur la réplique, `pg_temp` en production ──
// Le motif d'un jeton et celui d'un identifiant s'écrivent en clair : rien d'échappé (les outils décodent les échappements).
function fonctions(S: string): string {
  const temp = S === 'pg_temp'
  return `
create ${temp ? 'temp table if not exists demo_ids' : `table if not exists ${S}.demo_ids`} (jeton text primary key, reel text not null);
create or replace function ${S}.demo_t(t text) returns text language plpgsql as $F$
declare m text; v text; r text := t;
begin
  for m in select distinct x[1] from regexp_matches(t, 'dddddddd-dddd-4ddd-addd-[0-9]{12}', 'g') as x loop
    select i.reel into v from ${S}.demo_ids i where i.jeton = m;
    if v is null then raise exception 'Démonstration : le jeton % n''est pas connu', m; end if;
    r := replace(r, m, v);
  end loop;
  return r;
end $F$;
create or replace function ${S}.demo_inv(t text) returns text language plpgsql as $F$
declare m text; v text; r text := t;
begin
  for m in select distinct x[1] from regexp_matches(t, '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', 'g') as x loop
    select i.jeton into v from ${S}.demo_ids i where i.reel = m;
    if v is not null then r := replace(r, m, v); end if;
  end loop;
  return r;
end $F$;
create or replace function ${S}.demo_cles(p_table text, p_dossier uuid, p_colonnes text[]) returns table (id uuid, cle text, rang bigint) language plpgsql as $F$
declare retirer text[];
begin
  select coalesce(array_agg(a.attname::text), '{}') into retirer
    from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
   where a.attrelid = format('public.%I', p_table)::regclass and a.attnum > 0 and not a.attisdropped
     and (a.attname = 'id' or a.atttypid in ('timestamptz'::regtype, 'timestamp'::regtype)
          or (p_colonnes is not null and not a.attname = any(p_colonnes))
          or coalesce(pg_get_expr(d.adbin, d.adrelid), '') ~* '(gen_random|random|now[(]|auth[.]uid|nextval|clock_timestamp|current_)');
  return query execute format(
    'select z.id, z.cle, row_number() over (partition by z.cle order by z.id) from (select t.id, md5(${S}.demo_inv((to_jsonb(t) - $2)::text)) as cle from public.%I t where t.dossier_id = $1 and not exists (select 1 from ${S}.demo_ids i where i.reel = t.id::text)) z',
    p_table) using p_dossier, retirer;
end $F$;
create or replace function ${S}.demo_retrouver(p_table text, p_dossier uuid, p_colonnes text[], p_attendus jsonb) returns integer language plpgsql as $F$
declare n integer; m integer;
begin
  select count(*) into n from ${S}.demo_cles(p_table, p_dossier, p_colonnes);
  if n <> jsonb_array_length(p_attendus) then
    raise exception 'Démonstration : % ligne(s) nouvelle(s) de % au lieu de %', n, p_table, jsonb_array_length(p_attendus);
  end if;
  insert into ${S}.demo_ids (jeton, reel)
    select a.j, c.id::text from jsonb_to_recordset(p_attendus) as a(j text, c text, r bigint)
    join ${S}.demo_cles(p_table, p_dossier, p_colonnes) c on c.cle = a.c and c.rang = a.r
    on conflict (jeton) do update set reel = excluded.reel;
  get diagnostics m = row_count;
  if m <> n then raise exception 'Démonstration : % ligne(s) de % reconnue(s) sur %', m, p_table, n; end if;
  return n;
end $F$;
create or replace function ${S}.demo_geste(p_tag text, p_sql text, p_attendu integer) returns void language plpgsql as $F$
declare s text := ${S}.demo_t(p_sql); n integer;
begin
  perform set_config('role', 'authenticated', true);
  execute s;
  get diagnostics n = row_count;
  set constraints all immediate;
  execute current_setting('demo.differees');
  perform set_config('role', current_setting('demo.role_d_origine'), true);
  if p_attendu is not null and n <> p_attendu then
    raise exception 'Démonstration : le geste « % » a touché % ligne(s) au lieu de %', p_tag, n, p_attendu;
  end if;
end $F$;`
}

// ── Le script, et le joueur qui l'enregistre ───────────────────────────────────────────────────────────────────────────
const script: string[] = []
interface Geste { tag: string; sql: string; attendu?: number }
const DIFFEREES = `select coalesce('set constraints ' || string_agg(format('%I.%I', n.nspname, c.conname), ', ') || ' deferred', 'select 1') from pg_constraint c join pg_namespace n on n.oid = c.connamespace where c.condeferrable and c.condeferred and n.nspname = 'public'`
let CHEF = ''
const enTeteDeSession = () => `set client_min_messages = notice;
select set_config('request.jwt.claims', ${lit(JSON.stringify({ sub: CHEF, role: 'authenticated', aal: 'aal2' }))}, false);
select set_config('request.jwt.claim.sub', ${lit(CHEF)}, false);
select set_config('demo.role_d_origine', current_user, false);
select set_config('demo.differees', (${DIFFEREES}), false);\n`
/** Joue des gestes sur la réplique, chacun dans sa transaction (comme l'application), et les ENREGISTRE dans le script. */
function jouer(etape: string, gestes: readonly Geste[]) {
  if (gestes.length === 0) { console.log(`${etape} : aucun geste`); return }
  for (const g of gestes) citeQueDuPermis(g.sql, `Le geste « ${g.tag} »`)
  const corps = gestes.map((g, i) => `do $G$ begin perform demo_gen.demo_geste(${lit(g.tag)}, ${lit(g.sql)}, ${g.attendu ?? 'null'}); raise notice 'OK§${i}'; `
    + `exception when others then raise notice 'REFUS§${i}§%§%', sqlstate, replace(sqlerrm, E'\\n', ' '); end $G$;`).join('\n')
  const r = psql(enTeteDeSession() + corps)
  if (r.code !== 0) throw new Error(`${etape} ne s'est pas joué : ${r.erreurs.slice(-1500)}`)
  const ok = new Set<number>()
  const refus: string[] = []
  for (const ligne of r.erreurs.split('\n')) {
    const m = /NOTICE: {2}(OK|REFUS)§(\d+)(?:§(.*))?$/.exec(ligne)
    if (!m) continue
    if (m[1] === 'OK') ok.add(Number(m[2])); else refus.push(`${gestes[Number(m[2])].tag} : ${m[3]}`)
  }
  console.log(`${etape} : ${ok.size}/${gestes.length} accepté(s)${refus.length ? ` — REFUS : ${refus.slice(0, 5).join(' | ')}` : ''}`)
  if (ok.size !== gestes.length) throw new Error(`${etape} : un geste refusé n'entre pas dans le script.`)
  script.push(`-- ${etape}`)
  for (const g of gestes) script.push(`select pg_temp.demo_geste(${lit(g.tag)}, ${lit(g.sql)}, ${g.attendu ?? 'null'});`)
}
/** Reconnaît les lignes nouvelles de tables que la base a tirées, sur la réplique puis, par le script, en production. */
const CAPTURES: Record<string, string[] | null> = {
  factures_emises: ['numero', 'type', 'date_emission'],
  encaissements_factures: ['facture_id', 'date_encaissement', 'montant', 'moyen', 'ligne_bancaire_id', 'annule_id'],
  operations_caisse: ['genre', 'date', 'montant', 'categorie_id', 'piece_id', 'taux_tva'],
  paiements_assurance_maladie: ['date_journee_comptable', 'regime', 'caisse', 'organisme_complementaire', 'part', 'montant_centimes', 'nombre_de_factures'],
  a_nouveaux: ['date', 'compte', 'sens', 'montant'],
  ecritures_brouillon: null,
}
function capturer(...tables: (keyof typeof CAPTURES)[]) {
  for (const t of tables) {
    const cols = CAPTURES[t] === null ? 'null' : `array[${CAPTURES[t]!.map((c) => lit(c)).join(',')}]`
    const attendus = requete(`select demo_gen.demo_jetonner(${lit(t)}, '${DOSSIER}', ${cols})`)
    if (JSON.parse(attendus).length === 0) continue
    script.push(`select pg_temp.demo_retrouver(${lit(t)}, '${DOSSIER}', ${cols}, $J$${attendus}$J$::jsonb);`)
  }
}

// ── 0. La réplique : les catégories communes, les fonctions du script, un cabinet jetable ────────────────────────────────
requete(`begin;\n${readFileSync(new URL('../../supabase/schema/reprise/categories_communes.sql', import.meta.url), 'utf8')}\ncommit;`)
// Une exécution précédente sur la même réplique : son dossier et son cabinet jetable s'en vont (sur la réplique seulement).
requete(`delete from dossiers where id = '${DOSSIER}'; delete from cabinet_admins where email = 'chef-demo@demonstration.invalid'; delete from auth.users where email = 'chef-demo@demonstration.invalid';`)
requete(`drop schema if exists demo_gen cascade; create schema demo_gen;\n${fonctions('demo_gen')}
create function demo_gen.demo_jetonner(p_table text, p_dossier uuid, p_colonnes text[]) returns jsonb language plpgsql as $F$
declare base integer; r jsonb;
begin
  select count(*) into base from demo_gen.demo_ids;
  with c as (select x.*, row_number() over (order by x.cle, x.rang) as k from demo_gen.demo_cles(p_table, p_dossier, p_colonnes) x),
       i as (insert into demo_gen.demo_ids (jeton, reel) select 'dddddddd-dddd-4ddd-addd-' || lpad((base + 100 + c.k)::text, 12, '0'), c.id::text from c returning jeton, reel)
  select coalesce(jsonb_agg(jsonb_build_object('j', i.jeton, 'c', c.cle, 'r', c.rang) order by c.k), '[]') into r from i join c on c.id::text = i.reel;
  return r;
end $F$;`)
CHEF = requete(`select gen_random_uuid()`)
const CABINET = requete(`select gen_random_uuid()`)
requete(`insert into auth.users (id, email) values ('${CHEF}', 'chef-demo@demonstration.invalid');
insert into cabinets (id, nom) values ('${CABINET}', 'Cabinet de la réplique');
insert into cabinet_admins (user_id, cabinet_id, role, email) values ('${CHEF}', '${CABINET}', 'comptable_en_chef', 'chef-demo@demonstration.invalid');
insert into options_des_cabinets (cabinet_id, module, ouverte) select '${CABINET}', m, true from unnest(array['tenue','facturation','assurance_maladie','assistant','facture_electronique','connexion_bancaire','honoraires','espace_client']) m on conflict (cabinet_id, module) do update set ouverte = true;
delete from demo_gen.demo_ids;
insert into demo_gen.demo_ids values ('${J_CHEF}', '${CHEF}'), ('${J_NATURE}', (select id::text from natures_immobilisation where dossier_id is null and compte_immobilisation = '${NATURE_MATERIEL.compte_immobilisation}' order by id limit 1));`)
const NATURE_REELLE = requete(`select reel from demo_gen.demo_ids where jeton = '${J_NATURE}'`)
if (!NATURE_REELLE) throw new Error('Aucune nature commune au 215400 dans la réplique.')

// ── Les deux années : la répétition tirée, des fournisseurs inventés, 2026 décalée d'un an ───────────────────────────────
/** Une banque écrit ses libellés en capitales, sans accents. */
const libelleDeBanque = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
/** Les noms de la répétition (« Fournisseur n », « CB FOURNISSEUR i ») deviennent des noms inventés, manifestement fictifs. */
function renommer(a: AnneeTiree): AnneeTiree {
  const nom = (t: string | null) => (t && /^Fournisseur \d+$/.test(t) ? FOURNISSEURS[(Number(t.split(' ')[1]) - 1) % FOURNISSEURS.length] : t)
  // LE NOM DU FICHIER (DEMO2-Q1 (A)) : un nom fictif PARLANT, comme un cabinet en reçoit — la nature, le fournisseur, la date —,
  // jamais « piece-0.pdf ». Le doublon probable est la photo du même ticket ; deux noms égaux d'une même année se suffixent.
  const vus = new Map<string, number>()
  const nommer = (p: Piece, nature: string): Piece => {
    const base = `${nature}-${slugDuFournisseur(nom(p.tiers) ?? 'fournisseur')}-${p.date_piece}`
    const n = (vus.get(base) ?? 0) + 1
    vus.set(base, n)
    return { ...p, tiers: nom(p.tiers), nom_fichier: `${base}${n > 1 ? `-${n}` : ''}.pdf` }
  }
  const natureDe = (p: Piece) => (p.type_piece === 'note_frais' ? 'note-de-frais' : 'facture')
  const pieces = a.pieces.map((p) => nommer(p, natureDe(p)))
  const tiersDe = new Map(pieces.map((p) => [p.id, p.tiers]))
  const mouvements = a.mouvements.map((x) => (x.classement.type === 'piece' && x.libelle.startsWith('CB FOURNISSEUR')
    ? { ...x, libelle: libelleDeBanque(`CB ${tiersDe.get(x.classement.pieceId) ?? 'FOURNISSEUR'} ${x.libelle.split(' ').at(-1)}`) } : x))
  return { ...a, pieces, mouvements, doublon: nommer(a.doublon, 'photo-ticket'), aValider: nommer(a.aValider, natureDe(a.aValider)), noteDeFrais: pieces.find((p) => p.id === a.noteDeFrais.id)! }
}
/** Le fournisseur dans un nom de fichier : sans accents ni capitales, sans les mots qui le disent fictif (« Hygiène Plus Démo »
 *  → « hygiene-plus ») — la ligne de la pièce garde son nom entier, celui que l'écran montre. */
function slugDuFournisseur(t: string): string {
  return t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/)
    .filter((m) => m !== '' && !/^(fictif|fictive|fictifs|fictives|demo|imaginaire|imaginaires)$/.test(m)).join('-') || 'fournisseur'
}
const a25 = renommer(tirerLAnnee(GRAINE_2025))

/** L'année suivante : une autre graine, ses identifiants décalés (aucun ne rencontre ceux de 2025), ses dates d'un an. */
/** Une facture tirée, et l'échéance que le script donne à la facture en retard (le tirage n'en pose aucune). */
type FactureDemo = Omit<FactureTiree, 'facture'> & { facture: FactureTiree['facture'] & { date_echeance?: string | null } }
interface Annee2026 {
  pieces: Piece[]; aValider: Piece[]; cotisations: CotisationDeclaree[]; factures: FactureDemo[]; operationsDeCaisse: OperationCaisse[]
  paiementsAm: PaiementAssuranceMaladie[]
  /** Le relevé de l'année jusqu'au 30 novembre, et celui de décembre (les fichiers d'une démonstration en direct). */
  mouvements: (MouvementTire & { paiementsAm: string[] })[]
  decembre: (MouvementTire & { paiementsAm: string[] })[]
  paiementsAmDeDecembre: PaiementAssuranceMaladie[]
  enRetard: FactureDemo
}
function annee2026(): Annee2026 {
  const t = renommer(tirerLAnnee(GRAINE_2026))
  const credits = new Map([...t.paiementsDuCredit].map(([rang, ids]) => [t.mouvements[rang], ids]))
  const avecAm = t.mouvements.map((x) => ({ ...x, paiementsAm: credits.get(x) ?? [] }))
  const RE = /00000000-0000-4000-8(\d{3})-(\d{12})/g
  const decaler = <T,>(v: T): T => JSON.parse(JSON.stringify(v)
    .replace(RE, (u, genre: string, n: string) => (u === D || u === NATURE_MATERIEL.id ? u : `00000000-0000-4000-8${genre}-${String(Number(n) + 1_000_000).padStart(12, '0')}`))
    .replace(/\b(202[2-5])-(\d\d)-(\d\d)/g, (_, an: string, m: string, j: string) => `${Number(an) + 1}-${m}-${j}`)
    .replace(/CPAM 751 25/g, 'CPAM 751 26')) as T
  const x = decaler({ ...t, paiementsDuCredit: [] as unknown[], mouvements: avecAm })
  const exclues = new Set([x.immobilisations[0].piece_id, ...x.pieces.filter((p) => (p.date_piece ?? '') < '2026-01-01').map((p) => p.id)])
  const FIN_NOV = '2026-11-30'
  const exclu = (m: MouvementTire) => m.classement.type === 'emprunt' || (m.classement.type === 'piece' && exclues.has(m.classement.pieceId))
    || (m.date > FIN_NOV && m.classement.type === 'piece')
  // L'emprunt de 2025 continue : ses échéances de 2026, avec la même assurance.
  const empruntDe2025 = a25.emprunts[0]
  const assurance = a25.mouvements.find((m) => m.classement.type === 'emprunt')!.classement as Extract<MouvementTire['classement'], { type: 'emprunt' }>
  const echeances = genererEcheancier(empruntDe2025).filter((e) => e.date.startsWith('2026-'))
    .map((e) => ({ date: e.date, libelle: 'PRLV ECHEANCE PRET', montant: -(Math.round(e.mensualite * 100) + Math.round(assurance.assurance * 100)) / 100, classement: { type: 'emprunt' as const, echeance: e, assurance: assurance.assurance }, paiementsAm: [] }))
  // La facture en retard : la dernière d'octobre payée par virement reste impayée, échue au bout de quinze jours.
  const octobre = x.factures.filter((f) => f.facture.date_emission.startsWith('2026-10') && f.paiement?.moyen === 'virement')
  const retard = octobre.at(-1)!
  const echeance = new Date(`${retard.facture.date_emission}T12:00:00Z`); echeance.setUTCDate(echeance.getUTCDate() + 15)
  const enRetard: FactureDemo = { ...retard, facture: { ...retard.facture, date_echeance: echeance.toISOString().slice(0, 10) }, paiement: null }
  const factures = x.factures.filter((f) => f.facture.date_emission <= FIN_NOV).map((f) => (f.facture.id === retard.facture.id ? enRetard : f))
  const sansLeCreditDuRetard = (m: MouvementTire) => !(m.classement.type === 'encaissements' && m.classement.factureId === retard.facture.id)
  const tous = [...x.mouvements.filter((m) => !exclu(m) && sansLeCreditDuRetard(m)), ...echeances].sort((p, q) => p.date.localeCompare(q.date))
  // Les factures dont le virement arrive en décembre ne s'encaissent pas dans le script : leur crédit est au relevé de décembre.
  const facturesDuScript = factures.map((f) => (f.paiement && f.paiement.date > FIN_NOV ? { ...f, paiement: null } : f))
  // Six pièces de décembre, des PDF lisibles, et leurs débits au relevé de décembre.
  // DEMO2-Q5 (A) : en décembre, le crédit de l'assurance maladie ne porte que la part obligatoire de sa journée ; la part
  // complémentaire arrive par un crédit de la mutuelle, à part, quatre jours après la journée (dans les cinq jours où la fiche
  // propose un paiement) — comme ameli scinde le remboursement d'une journée. La somme du mois, donc le solde final, ne change pas.
  const scinder = (m: (typeof tous)[number]): (typeof tous)[number][] => {
    if (m.date <= FIN_NOV || m.paiementsAm.length < 2) return [m]
    const parts = m.paiementsAm.map((id) => x.paiementsAm.find((p) => p.id === id)!)
    const obligatoire = parts.filter((p) => p.part === 'obligatoire')
    const complementaire = parts.filter((p) => p.part === 'complementaire')
    if (obligatoire.length !== 1 || complementaire.length !== 1) throw new Error(`Décembre : le crédit du ${m.date} ne porte pas une part de chaque.`)
    const journee = new Date(`${complementaire[0].date_journee_comptable}T12:00:00Z`); journee.setUTCDate(journee.getUTCDate() + 4)
    const dateMutuelle = journee.toISOString().slice(0, 10)
    if (dateMutuelle > '2026-12-31') throw new Error('Décembre : le crédit de la mutuelle tomberait en 2027.')
    return [
      { ...m, montant: obligatoire[0].montant_centimes / 100, paiementsAm: [obligatoire[0].id] },
      { ...m, date: dateMutuelle, libelle: 'VIR MUTUELLE FICTIVE TIERS PAYANT', montant: complementaire[0].montant_centimes / 100, paiementsAm: [complementaire[0].id] },
    ]
  }
  const decembre = [...tous.filter((m) => m.date > FIN_NOV).flatMap(scinder), ...PIECES_DE_DECEMBRE.map((p) => ({ date: p.paiement, libelle: libelleDeBanque(`CB ${p.fournisseur}`), montant: -p.ttc, classement: { type: 'categorie' as const, categorie: LOYER }, paiementsAm: [] }))]
    .sort((p, q) => p.date.localeCompare(q.date))
  return {
    pieces: x.pieces.filter((p) => !exclues.has(p.id) && (p.date_piece ?? '') <= FIN_NOV),
    aValider: [{ ...x.aValider }, { ...x.doublon, statut: 'a_valider' as const, confiance: 'moyenne' as const }],
    cotisations: [...x.cotisations.filter((k) => k.echeance <= FIN_NOV).map((k) => ({ ...k, annee_payee: k.annee_payee == null ? null : k.annee_payee + 1 })),
      // L'échéance à venir : l'appel provisionnel de février 2027, saisi d'avance.
      { ...x.cotisations[0], id: R('00000000-0000-4000-8003-000002000099'), echeance: '2027-02-05', annee_payee: 2027, previsionnel: true, montant_verse: 0, paiement_personnel_le: null }],
    factures: facturesDuScript,
    operationsDeCaisse: x.operationsDeCaisse.filter((o) => o.date <= FIN_NOV),
    paiementsAm: x.paiementsAm.filter((p) => p.date_journee_comptable <= FIN_NOV),
    paiementsAmDeDecembre: x.paiementsAm.filter((p) => p.date_journee_comptable > FIN_NOV),
    mouvements: tous.filter((m) => m.date <= FIN_NOV),
    decembre, enRetard,
  }
}
const a26 = annee2026()

/** Les identifiants tirés par la réplique, ramenés à leurs jetons (la table `demo_gen.demo_ids`). */
function inv(texte: string): string {
  const m = new Map((JSON.parse(requete(`select coalesce(json_agg(json_build_array(reel, jeton)), '[]') from demo_gen.demo_ids`)) as [string, string][]))
  return texte.replace(RE_UUID, (u) => m.get(u) ?? u)
}
const lire = (): Lu => lireLeDossier(requete, inv)
const colonnes = (lot: readonly object[]) => [...new Set(lot.flatMap((l) => Object.keys(l)))].join(', ')
const chunk = <T,>(l: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, (i + 1) * n))

// ── Les gestes d'une année : pièces, factures, encaissements, caisse, relevé, assurance maladie, Générer, Écrire ─────────
const mention = mentionTva('exonere', 'cgi_261_4_1')
// L'EMPREINTE D'UN FICHIER ABSENT (DEMO-Q1 (A) : la démonstration ne dépose aucun fichier). Elle a la FORME d'un SHA-256 — le
// SHA-256 d'un texte fixe propre à la pièce, dit dans le README —, unique et la même d'une génération à l'autre : la PieceRef du
// FEC (« AAAAMMJJ-<huit premiers caractères> », `referenceDUnePiece`) et la piste d'audit la lisent comme celle d'un dépôt réel.
// Avant (EXPDEMO, 02/12/2026), « demonstration-0000000000NN » n'en avait pas la forme : la PieceRef retombait sur le début de
// l'identifiant, le même pour toutes (`de300000`), et deux pièces d'un même jour se confondaient.
const empreinteDUnFichierAbsent = (quoi: string) => createHash('sha256').update(`jd-precompta, dossier de démonstration, fichier absent : ${quoi}`).digest('hex')
const empreinteDeLaPiece = (p: Piece) => empreinteDUnFichierAbsent(`pièce ${R(p.id)}`)
const EMPREINTE_DE_LA_BALANCE = empreinteDUnFichierAbsent('balance reprise au 01/01/2025')
// LA CLÉ D'UN FICHIER ABSENT (DEMO2-Q1, 02/12/2026) : la forme d'un dépôt d'aujourd'hui (`<dossier>/<horodatage>-<32 hex>.pdf`,
// lib/cleDuFichier.ts, PATIENT-Q2), sans le nom du fichier, l'horodatage celui du dépôt et les chiffres tirés de l'identifiant de
// la pièce (les mêmes à chaque génération). Jusque-là « <dossier>/piece-N.pdf », une clé que 2025 et 2026 partageaient.
const cleDuFichierAbsent = (p: Piece) => `${DOSSIER}/${Date.parse(p.created_at)}-${createHash('sha256').update(`jd-precompta, dossier de démonstration, clé : pièce ${R(p.id)}`).digest('hex').slice(0, 32)}.pdf`
const pieceInseree = (p: Piece) => ({
  id: R(p.id), dossier_id: DOSSIER, uploaded_by: J_CHEF, source: p.source, storage_path: cleDuFichierAbsent(p), nom_fichier: p.nom_fichier,
  storage_hash: empreinteDeLaPiece(p), date_piece: p.date_piece, tiers: p.tiers, montant_ht: p.montant_ht, montant_tva: p.montant_tva,
  montant_ttc: p.montant_ttc, devise: p.devise, categorie_id: p.categorie_id, type_piece: p.type_piece, statut: p.statut, confiance: p.confiance,
  created_at: p.created_at,
})
const gestesDesPieces = (pieces: readonly Piece[]): Geste[] => chunk(pieces, 50).map((lot, i) => {
  const lignes = lot.map(pieceInseree)
  return { tag: `pièces ${i}`, sql: `insert into pieces (${colonnes(lignes)}) select ${colonnes(lignes)} from json_populate_recordset(null::pieces, ${js(lignes)}::json)`, attendu: lot.length }
})
// Aucune PieceRef du FEC en double : chaque pièce insérée, sa référence tirée par la fonction du FEC (EXPDEMO, 02/12/2026).
{
  const vues = new Map<string, string>()
  for (const p of [...a25.pieces, ...a26.pieces, ...a26.aValider]) {
    const ligne = pieceInseree(p)
    const ref = referenceDUnePiece(ligne)
    const autre = vues.get(ref)
    if (autre !== undefined && autre !== ligne.id) throw new Error(`Deux pièces sous la PieceRef ${ref} : ${autre} et ${ligne.id}.`)
    vues.set(ref, ligne.id)
  }
}
const gestesDesFactures = (factures: readonly FactureDemo[]): Geste[] => [...factures].sort((p, q) => p.facture.date_emission.localeCompare(q.facture.date_emission)).map((f) => ({
  tag: `facture du ${f.facture.date_emission}`,
  sql: `select enregistrer_facture('${DOSSIER}', null, ${js({
    type: 'facture', type_client: 'non_assujetti', tiers_nom: f.facture.tiers_nom, date_emission: f.facture.date_emission, date_echeance: f.facture.date_echeance ?? null,
    mentions_legales: mention, emetteur_nom: NOM_DU_DOSSIER, emetteur_siret: null, emetteur_adresse: null,
    montant_ht: f.facture.montant_ttc, montant_tva: 0, montant_ttc: f.facture.montant_ttc, contact_id: null, nature_operation: 'services',
  })}, ${js([{ designation: f.ligne.designation, quantite: f.ligne.quantite, prix_unitaire_ht: f.ligne.prix_unitaire_ht, taux_tva: 0 }])}, true)`,
}))
/** Les encaissements, chacun cité par le numéro que la base a donné à sa facture (lu sur la réplique, ramené à son jeton). */
function gestesDesEncaissements(factures: readonly FactureTiree[], ligneDuCredit: (factureId: string) => string | null): Geste[] {
  const lu = lire()
  const ordre = [...factures].sort((p, q) => p.facture.date_emission.localeCompare(q.facture.date_emission))
  const deLaBase = [...lu.factures].filter((f) => factures.some((t) => t.facture.date_emission.slice(0, 4) === f.date_emission.slice(0, 4))).sort((p, q) => (p.numero ?? '').localeCompare(q.numero ?? ''))
  if (deLaBase.length !== ordre.length) throw new Error(`Factures : ${deLaBase.length} en base, ${ordre.length} tirées.`)
  return ordre.flatMap((f, i) => {
    if (!f.paiement) return []
    const montant = f.facture.montant_ttc
    return [{ tag: `encaissement ${deLaBase[i].numero}`, sql: `select enregistrer_encaissement('${DOSSIER}', '${deLaBase[i].id}', '${f.paiement.date}', ${montant}, ${lit(f.paiement.moyen)}, ${f.paiement.moyen === 'virement' ? `'${ligneDuCredit(f.facture.id)}'` : 'null'}, ${js([{ taux: 0, montant }])})` }]
  })
}
function gestesDeLaCaisse(ops: readonly OperationCaisse[]): Geste[] {
  return [...ops].sort((p, q) => p.date.localeCompare(q.date)).map((op) => {
    if (op.genre === 'paiement') return { tag: `caisse : paiement ${op.date}`, sql: `select regler_piece_par_la_caisse('${DOSSIER}', '${R(op.piece_id!)}', '${op.date}', ${op.montant})` }
    const categorie = CATEGORIES.find((k) => k.id === op.categorie_id) ?? null
    const ecritures = ecritureDeLOperation({ genre: op.genre, date: op.date, montant: op.montant, taux_tva: op.taux_tva, categorie }, MODELE)
    return { tag: `caisse : ${op.genre} ${op.date}`, sql: `select enregistrer_operation_caisse('${DOSSIER}', '${op.genre}', '${op.date}', ${op.montant}, ${op.categorie_id ? `'${op.categorie_id}'` : 'null'}, null, ${op.encaissements_du_jour === null ? 'null' : 'array[]::uuid[]'}, ${js(ecritures)})` }
  })
}
function gesteDuMouvement(l: LigneBancaire, x: MouvementTire, cotisations: readonly CotisationDeclaree[], empruntId: string): Geste | null {
  const k = x.classement
  const tag = `${l.date} ${l.libelle}`
  switch (k.type) {
    case 'piece': return { tag, sql: `update lignes_bancaires set statut = 'rapprochee', piece_id = '${R(k.pieceId)}' where id = '${l.id}' and statut = 'non_rapprochee'`, attendu: 1 }
    case 'categorie': return { tag, sql: `select affecter_mouvement_bancaire('${l.id}', '${k.categorie.id}', ${js(ecritureDuMouvement(l, k.categorie.compte_comptable!, null, PLAN))}, null)` }
    case 'cotisation': return { tag, sql: `select rapprocher_cotisation('${l.id}', '${R(k.cotisationId)}', ${js(ecritureDeLaCotisation(l, cotisations.find((c) => R(c.id) === R(k.cotisationId))!, MODELE.mode, PLAN))})` }
    case 'personnel': return { tag, sql: `select classer_virement_personnel('${l.id}', ${js(ecritureDuVirementPersonnel(l, MODELE))})` }
    case 'caisse': return { tag, sql: `select ecrire_mouvement_compte_bilan('${l.id}', '${PLAN.caisse}', ${js(ecritureDuCompteDeBilan(l, PLAN.caisse, PLAN))})` }
    case 'emprunt': {
      const d = { echeance: k.echeance.numero, interets: k.echeance.interets, assurance: k.assurance }
      return { tag, sql: `select rapprocher_echeance_emprunt('${l.id}', '${empruntId}', ${d.echeance}, ${d.interets}, ${d.assurance}, ${js(ecritureDeLEcheance(l, d, PLAN))})` }
    }
    case 'encaissements': return { tag, sql: `select classer_mouvement_par_encaissements('${DOSSIER}', '${l.id}')` }
  }
}
/** « Générer les écritures » ; `sauf` : une pièce validée après la dernière génération (celle du rapprochement proposé). */
function gestesDuGenerer(sauf: ReadonlySet<string> = new Set()): Geste[] {
  const m = moteurs(lire())
  return chunk(m.generation.lignes.filter((l) => !sauf.has(l.piece_id ?? '')), 200).map((lot, i) => ({
    tag: `« Générer » ${i}`, sql: `insert into ecritures_brouillon (${colonnes(lot)}) select ${colonnes(lot)} from json_populate_recordset(null::ecritures_brouillon, ${js(lot)}::json)`, attendu: lot.length,
  }))
}
function gestesDesVentes(anneesValidees: number[]): Geste[] {
  const lu = lire()
  const m = moteurs(lu)
  const etats = etatsDesVentesFacturees({ sources: m.sourcesEcritures, brouillon: lu.brouillon, mode: MODELE.mode, plan: PLAN, banques: m.banques, anneesValidees, ventesParLesFactures: true })
  if (etats.etat !== 'lus') throw new Error(`Les états des ventes facturées ne se calculent pas : ${JSON.stringify(etats).slice(0, 300)}`)
  return etats.sources.filter((s) => s.geste === 'ecrire' || s.geste === 'reecrire').map((s, i) => {
    const g = argumentsDuGeste(s, etats.contexte)
    if (g.fonction !== 'ecrire_vente_facturee') throw new Error('geste inattendu')
    const a = g.args
    return { tag: `« Écrire » la vente ${i}`, sql: `select ecrire_vente_facturee('${a.p_dossier_id}', '${a.p_source}', '${a.p_source_id}', ${js(a.p_lignes)})` }
  })
}
function importDeLAssuranceMaladie(paiements: readonly PaiementAssuranceMaladie[]): Geste {
  const imp = { version: 1, rejets: null, paiements: paiements.map((p) => ({ date_journee_comptable: p.date_journee_comptable, regime: p.regime, caisse: p.caisse,
    organisme_complementaire: p.organisme_complementaire, part: p.part, montant_centimes: p.montant_centimes, regularisations_centimes: p.regularisations_centimes, nombre_de_factures: p.nombre_de_factures })) }
  return { tag: `l'import des paiements de l'assurance maladie (${paiements.length})`, sql: `select importer_paiements_assurance_maladie('${DOSSIER}', ${js(imp)})` }
}
const cleAm = (p: Pick<PaiementAssuranceMaladie, 'date_journee_comptable' | 'regime' | 'caisse' | 'part' | 'montant_centimes'>) => `${p.date_journee_comptable}|${p.regime}|${p.caisse}|${p.part}|${p.montant_centimes}`
function gestesDesAssociations(associations: readonly { paiement: PaiementAssuranceMaladie; ligne: string }[]): Geste[] {
  const enBase = JSON.parse(inv(requete(`select coalesce(json_agg(p), '[]') from paiements_assurance_maladie p where dossier_id = '${DOSSIER}'`))) as PaiementAssuranceMaladie[]
  const id = new Map(enBase.map((p) => [cleAm(p), p.id]))
  return chunk(associations, 100).map((lot, i) => ({
    tag: `associations ${i}`, sql: `select associer_paiements_assurance_maladie('${DOSSIER}', array[${lot.map((a) => `'${id.get(cleAm(a.paiement))}'`).join(',')}]::uuid[], array[${lot.map((a) => `'${a.ligne}'`).join(',')}]::uuid[])`,
  }))
}

// L'activité du dossier, et l'en-tête de la 2035 que l'instantané validé garde : celui que la Clôture compose (le nom, le
// libellé NAF et le SIRET du dossier, useClotureDuDossier.ts) — lireInstantane2035 refuse un en-tête sans eux.
const LIBELLE_NAF = 'Activités des professionnels de la rééducation'
const ENTETE_2035 = { nom: NOM_DU_DOSSIER, activite: LIBELLE_NAF, siret: null }

// ── 1. Le dossier ─────────────────────────────────────────────────────────────────────────────────────────────────────
jouer('1. le dossier, son modèle, son statut de TVA, la bascule, son compte, sa balance reprise', [
  { tag: 'dossier', sql: `insert into dossiers (id, nom, code_naf, libelle_naf) values ('${DOSSIER}', ${lit(NOM_DU_DOSSIER)}, '86.90E', ${lit(LIBELLE_NAF)})`, attendu: 1 },
  { tag: 'modèle', sql: `update dossiers set compte_notes_de_frais = '${MODELE.compteNotesDeFrais}' where id = '${DOSSIER}'`, attendu: 1 },
  { tag: 'statut de TVA', sql: `update dossiers set statut_tva = 'exonere', article_exoneration = 'cgi_261_4_1' where id = '${DOSSIER}'`, attendu: 1 },
  { tag: 'bascule', sql: `update dossiers set ventes_par_les_factures = true where id = '${DOSSIER}'`, attendu: 1 },
  { tag: 'compte bancaire', sql: `insert into comptes_bancaires (id, dossier_id, libelle, principal) values ('${COMPTE_BANCAIRE}', '${DOSSIER}', 'Compte courant', true)`, attendu: 1 },
  { tag: 'balance reprise', sql: `select enregistrer_a_nouveaux('${DOSSIER}', '${OUVERTURE}', 'balance-2024.csv', '${EMPREINTE_DE_LA_BALANCE}', ${js(a25.aNouveaux.map((a) => ({ compte: a.compte, compte_origine: a.compte_origine ?? '', libelle: a.libelle, sens: a.sens, montant: a.montant })))})` },
])
capturer('a_nouveaux')

// ── 2. L'année 2025, tenue puis validée ──────────────────────────────────────────────────────────────────────────────
const compose: Composition = composer(a25)
const insertionDesLignes = (lignes: readonly LigneBancaire[]): Geste[] => chunk(lignes, 200).map((lot, i) => {
  const l = lot.map((x) => ({ id: R(x.id), dossier_id: DOSSIER, compte_bancaire_id: COMPTE_BANCAIRE, date: x.date, libelle: x.libelle, montant: x.montant, statut: 'non_rapprochee', source_fichier: x.source_fichier, libelle_brut: x.libelle_brut, created_at: x.created_at }))
  return { tag: `relevé ${i}`, sql: `insert into lignes_bancaires (${colonnes(l)}) select ${colonnes(l)} from json_populate_recordset(null::lignes_bancaires, ${js(l)}::json)`, attendu: lot.length }
})
const controlesDuReleve = (controles: Map<string, { soldeInitial: number; soldeFinal: number; sommeMouvements: number; ecart: number; coherent: boolean; dateInitiale: string | null; dateFinale: string | null }>): Geste[] =>
  [...controles].map(([nom, k]) => ({ tag: `contrôle ${nom}`, sql: `insert into controles_releves_bancaires (dossier_id, compte_bancaire_id, source_fichier, solde_initial, solde_final, somme_mouvements, ecart, coherent, periode_debut, periode_fin) values ('${DOSSIER}', '${COMPTE_BANCAIRE}', ${lit(nom)}, ${k.soldeInitial}, ${k.soldeFinal}, ${k.sommeMouvements}, ${k.ecart}, ${k.coherent}, ${lit(k.dateInitiale)}, ${lit(k.dateFinale)})`, attendu: 1 }))
jouer('2a. les relevés de 2025', [...insertionDesLignes(compose.lignes), ...controlesDuReleve(compose.releve.controles)])
const EMPRUNT = R(a25.emprunts[0].id)
jouer('2b. les pièces, les biens, le véhicule, les échéances, l’emprunt de 2025', [
  ...gestesDesPieces(a25.pieces),
  ...a25.immobilisations.map((b) => ({ tag: `bien ${b.libelle}`, sql: `insert into immobilisations (id, dossier_id, piece_id, nature_id, libelle, valeur, date_acquisition, date_mise_en_service, duree_annees) values ('${R(b.id)}', '${DOSSIER}', ${b.piece_id ? `'${R(b.piece_id)}'` : 'null'}, '${J_NATURE}', ${lit(b.libelle)}, ${b.valeur}, '${b.date_acquisition}', ${lit(b.date_mise_en_service)}, ${b.duree_annees})`, attendu: 1 })),
  ...a25.vehicules.map((v) => ({ tag: 'véhicule', sql: `insert into vehicules (id, dossier_id, annee, modele, type, puissance_fiscale, bareme, motorisation, carburant, km_professionnel, inscrit_immobilisations) values ('${R(v.id)}', '${DOSSIER}', ${v.annee}, ${lit(v.modele)}, ${lit(v.type)}, ${v.puissance_fiscale}, ${lit(v.bareme)}, ${lit(v.motorisation)}, ${lit(v.carburant)}, ${v.km_professionnel}, ${v.inscrit_immobilisations})`, attendu: 1 })),
  ...gestesDesEcheances(a25.cotisations),
  { tag: 'emprunt', sql: `insert into emprunts (id, dossier_id, nom, organisme_preteur, capital_initial, taux_annuel, date_debut, duree_mois) values ('${EMPRUNT}', '${DOSSIER}', 'Prêt du cabinet (fictif)', 'Banque fictive', ${a25.emprunts[0].capital_initial}, ${a25.emprunts[0].taux_annuel}, '${a25.emprunts[0].date_debut}', ${a25.emprunts[0].duree_mois})`, attendu: 1 },
])
function gestesDesEcheances(cotisations: readonly CotisationDeclaree[]): Geste[] {
  return cotisations.map((k) => ({ tag: `échéance ${k.echeance} ${k.organisme}`, sql: `insert into cotisations_declarees (id, dossier_id, echeance, montant_appele, montant_verse, montant_csg_crds, previsionnel, organisme, annee_payee, nature) values ('${R(k.id)}', '${DOSSIER}', '${k.echeance}', ${k.montant_appele}, ${k.montant_verse}, ${k.montant_csg_crds}, ${k.previsionnel}, ${lit(k.organisme ?? null)}, ${k.annee_payee}, ${lit(k.nature ?? null)})`, attendu: 1 }))
}
jouer('2c. les factures de 2025 (enregistrer_facture, validées par le cabinet)', gestesDesFactures(a25.factures))
capturer('factures_emises')
const ligneDe2025 = (factureId: string) => {
  const x = a25.mouvements.find((m) => m.classement.type === 'encaissements' && m.classement.factureId === factureId)
  const l = compose.lignes.find((y) => compose.mouvementDeLaLigne.get(y.id) === x)
  return l ? R(l.id) : null
}
jouer('2d. les encaissements de 2025', gestesDesEncaissements(a25.factures, ligneDe2025))
capturer('encaissements_factures')
jouer('2e. la caisse de 2025', gestesDeLaCaisse(a25.operationsDeCaisse))
capturer('operations_caisse')
jouer('2f. le relevé de 2025, mouvement par mouvement', compose.lignes.flatMap((l) => {
  const g = gesteDuMouvement({ ...l, id: R(l.id), dossier_id: DOSSIER, compte_bancaire_id: COMPTE_BANCAIRE }, compose.mouvementDeLaLigne.get(l.id)!, a25.cotisations, EMPRUNT)
  return g ? [g] : []
}))
jouer('2g. le paiement personnel d’une échéance, l’import de l’assurance maladie', [
  ...a25.cotisations.filter((k) => k.paiement_personnel_le).map((k) => ({ tag: `paiement personnel ${k.echeance}`, sql: `select enregistrer_paiement_personnel_cotisation('${DOSSIER}', '${R(k.id)}', '${k.paiement_personnel_le}', ${js(ecritureDuPaiementPersonnel(k, MODELE))})` })),
  importDeLAssuranceMaladie(a25.paiementsAm),
])
capturer('paiements_assurance_maladie')
{
  const associations: { paiement: PaiementAssuranceMaladie; ligne: string }[] = []
  for (const [rang, ids] of a25.paiementsDuCredit) {
    const l = compose.lignes.find((y) => compose.mouvementDeLaLigne.get(y.id) === a25.mouvements[rang])
    if (l) for (const id of ids) associations.push({ paiement: a25.paiementsAm.find((p) => p.id === id)!, ligne: R(l.id) })
  }
  jouer('2h. les paiements de l’assurance maladie associés à leurs crédits', gestesDesAssociations(associations))
}
jouer('2i. « Générer les écritures » des pièces de 2025', gestesDuGenerer())
jouer('2j. « Écrire » les ventes facturées de 2025', gestesDesVentes([]))
{
  const lu = lire()
  jouer('2k. les dotations et le forfait de 2025', [
    ...lu.immobilisations.map((b) => ({ tag: `dotation ${b.libelle}`, sql: `select ecrire_dotation_amortissement('${b.id}', ${ANNEE}, ${js(ecritureDeLaDotation(b, lu.natures.find((n) => n.id === b.nature_id)!.compte_immobilisation!, ANNEE, OUVERTURE, PLAN))})` })),
    ...lu.vehicules.map((v) => ({ tag: 'forfait kilométrique', sql: `select ecrire_forfait_kilometrique('${v.id}', ${js(ecritureDuForfait(v, MODELE, null) ?? [])})` })),
  ])
}
capturer('ecritures_brouillon')

// ── 3. La validation de 2025, avec la demande que compose l'écran de Clôture ────────────────────────────────────────────
{
  const lu = lire()
  const { m, declaration, valeurs, etat } = ecranDeValidation(ANNEE, [], lu, `${ANNEE + 1}-01-20`)
  if (!etat.validable) throw new Error(`2025 n'est pas validable à l'écran : ${etat.prealables.filter((p) => p.bloquant).map((p) => p.message).join(' | ')}`)
  const numerotation = numeroterFec(lu.brouillon.filter((e) => e.date <= `${ANNEE}-12-31`), m.validees, lu.categories, lu.aNouveaux, MODELE, lu.lignes, m.composition.ecritures, m.operationsDeCaisse, CHAMPS_BNC_NON_EXPORTES, ECRITURES_LIBRES_ABSENTES)
  const demande = demandeDeValidation(numerotation, instantane2035(declaration, valeurs, arrondirPourFormulaire(valeurs, ANNEE), ENTETE_2035))
  console.log(`3. la demande de validation : ${demande.p_lignes.length} lignes, ${demande.p_a_nouveaux.length} à-nouveaux ; 2035 : recettes ${declaration.totalRecettes}, résultat ${declaration.resultat}`)
  jouer('3. valider_exercice 2025', [{ tag: 'valider_exercice', sql: `select valider_exercice('${DOSSIER}', ${ANNEE}, ${js(demande.p_lignes)}, ${js(demande.p_a_nouveaux)}, ${js(demande.p_declaration)})` }])
}
// ── 3b. La clôture de 2025 (DEMO2-Q9 (A)) : le geste de l'onglet Clôture (lib/clotureExercice.ts, `cloturerExercice`), pour que la
// séance ne trouve plus « 🔒 Clôturer l'exercice », irréversible, sous l'exercice validé. Le geste écrit la marque, puis purge le
// texte lu des pièces de vente validées de l'exercice ; le dossier n'en porte aucune (vérifié ici sur la réplique), et la purge
// ne retire donc rien : le script n'écrit que la marque, sans aucune suppression.
{
  const sensibles = requete(`select count(*) from pieces p where p.dossier_id = '${DOSSIER}' and p.statut = 'validee' and p.type_piece = 'vente' and p.date_piece between '${ANNEE}-01-01' and '${ANNEE}-12-31'`)
  const textes = requete(`select count(*) from piece_textes_ocr t join pieces p on p.id = t.piece_id where p.dossier_id = '${DOSSIER}'`)
  if (sensibles !== '0' || textes !== '0') throw new Error(`La clôture de ${ANNEE} purgerait quelque chose (${sensibles} pièce(s) de vente, ${textes} texte(s) lu(s)) : le script n'écrit aucune suppression.`)
  jouer(`3b. la clôture de ${ANNEE}`, [{ tag: `clôture ${ANNEE}`, sql: `insert into exercices_clotures (dossier_id, annee) values ('${DOSSIER}', ${ANNEE})`, attendu: 1 }])
}

// ── 4. L'année 2026 jusqu'au 30 novembre, avec ce qui reste à montrer ────────────────────────────────────────────────
// Le relevé de 2026 s'importe par le chemin de l'onglet Banque (ReleveEnBase), mois par mois, du solde de clôture de 2025.
const soldeFin2025 = Math.round(a25.soldeOuverture * 100) + a25.mouvements.reduce((s, x) => s + Math.round(x.montant * 100), 0)
const releve26 = new ReleveEnBase()
const fichiersDuReleve: Record<string, string> = {}
for (let mois = 1; mois <= 12; mois++) {
  const nom = `releve-2026-${String(mois).padStart(2, '0')}`
  const avant = [...a26.mouvements, ...a26.decembre].filter((x) => x.date < `2026-${String(mois).padStart(2, '0')}-01`)
  const csv = releveDUnMois(2026, mois, soldeFin2025 + avant.reduce((s, x) => s + Math.round(x.montant * 100), 0), mois === 12 ? a26.decembre : a26.mouvements, 'csv')
  if (mois === 12) { fichiersDuReleve.csv = csv; fichiersDuReleve.ofx = releveDUnMois(2026, 12, soldeFin2025 + avant.reduce((s, x) => s + Math.round(x.montant * 100), 0), a26.decembre, 'ofx'); continue }
  releve26.importer(`${nom}.csv`, csv)
}
const lignes26: LigneBancaire[] = []
const mouvementDe = new Map<string, (typeof a26.mouvements)[number]>()
{
  const restants = [...a26.mouvements]
  releve26.lignes.forEach((l, i) => {
    const k = restants.findIndex((x) => x.date === l.date && x.libelle === l.libelle && Math.round(x.montant * 100) === Math.round(l.montant * 100))
    if (k < 0) throw new Error(`2026 : ligne importée sans mouvement : ${l.date} ${l.libelle}`)
    const id = `${PREFIXE}002-${String(1_000_000 + i).padStart(12, '0')}`
    mouvementDe.set(id, restants.splice(k, 1)[0])
    lignes26.push({ id, dossier_id: DOSSIER, compte_bancaire_id: COMPTE_BANCAIRE, date: l.date, libelle: l.libelle, montant: l.montant, source_fichier: l.source_fichier, libelle_brut: l.libelle_brut, created_at: `${l.date.slice(0, 7)}-28T18:00:00Z` } as LigneBancaire)
  })
}
// Ce qui reste à traiter en novembre : le crédit d'une journée de l'assurance maladie (non associé), le débit d'un achat dont la
// pièce est validée (le rapprochement proposé), les frais de tenue de compte ; et deux pièces à valider.
const novembre = lignes26.filter((l) => l.date.startsWith('2026-11'))
const creditAmLaisse = novembre.filter((l) => mouvementDe.get(l.id)!.paiementsAm.length > 0).at(-1)!
const achatLaisse = novembre.filter((l) => mouvementDe.get(l.id)!.classement.type === 'piece').at(-1) ?? lignes26.filter((l) => mouvementDe.get(l.id)!.classement.type === 'piece').at(-1)!
const fraisLaisses = novembre.find((l) => mouvementDe.get(l.id)!.classement.type === 'categorie' && (mouvementDe.get(l.id)!.classement as { categorie: Categorie }).categorie.id === FRAIS_BANCAIRES.id)!
const laisses = new Set([creditAmLaisse.id, achatLaisse.id, fraisLaisses.id])
jouer('4a. les relevés de 2026 (janvier à novembre)', [...insertionDesLignes(lignes26.map((l) => ({ ...l, id: l.id.replace(PREFIXE, '00000000-0000-4000-8') }))), ...controlesDuReleve(releve26.controles)])
jouer('4b. les pièces et les échéances de 2026', [...gestesDesPieces([...a26.pieces, ...a26.aValider]), ...gestesDesEcheances(a26.cotisations)])
jouer('4c. les factures de 2026', gestesDesFactures(a26.factures))
capturer('factures_emises')
const ligneDe2026 = (factureId: string) => lignes26.find((l) => { const x = mouvementDe.get(l.id)!; return x.classement.type === 'encaissements' && x.classement.factureId === factureId })?.id ?? null
jouer('4d. les encaissements de 2026', gestesDesEncaissements(a26.factures, ligneDe2026))
capturer('encaissements_factures')
jouer('4e. la caisse de 2026', gestesDeLaCaisse(a26.operationsDeCaisse))
capturer('operations_caisse')
jouer('4f. le relevé de 2026, sauf trois mouvements laissés à traiter', lignes26.filter((l) => !laisses.has(l.id)).flatMap((l) => {
  const g = gesteDuMouvement(l, mouvementDe.get(l.id)!, a26.cotisations, EMPRUNT)
  return g ? [g] : []
}))
jouer('4g. le paiement personnel d’une échéance, l’import de l’assurance maladie de 2026', [
  ...a26.cotisations.filter((k) => k.paiement_personnel_le).map((k) => ({ tag: `paiement personnel ${k.echeance}`, sql: `select enregistrer_paiement_personnel_cotisation('${DOSSIER}', '${R(k.id)}', '${k.paiement_personnel_le}', ${js(ecritureDuPaiementPersonnel(k, MODELE))})` })),
  importDeLAssuranceMaladie(a26.paiementsAm),
])
capturer('paiements_assurance_maladie')
jouer('4h. les associations de 2026, sauf le crédit laissé', gestesDesAssociations(lignes26.filter((l) => !laisses.has(l.id)).flatMap((l) =>
  mouvementDe.get(l.id)!.paiementsAm.map((id) => ({ paiement: a26.paiementsAm.find((p) => p.id === id)!, ligne: l.id })))))
const pieceDuRapprochementPropose = R((mouvementDe.get(achatLaisse.id)!.classement as { pieceId: string }).pieceId)
jouer('4i. « Générer les écritures » des pièces de 2026', gestesDuGenerer(new Set([pieceDuRapprochementPropose])))
jouer('4j. « Écrire » les ventes facturées de 2026', gestesDesVentes([ANNEE]))
jouer('4k. les seuils de l’alerte du chiffre d’affaires', [
  { tag: 'seuil de hausse', sql: `select regler_seuil_du_chiffre_d_affaires('${DOSSIER}', 'hausse', null, 5)` },
  { tag: 'seuil de baisse', sql: `select regler_seuil_du_chiffre_d_affaires('${DOSSIER}', 'baisse', null, 5)` },
])
// ── 4l. Les paramètres des cotisations et le volet social de 2026 (DEMO2-Q3 (A)) : pour que l'estimation des cotisations de 2026
// s'affiche dans la Clôture. Le début d'activité et l'ACRE par la fonction de la carte « Paramètres des cotisations »
// (`enregistrer_parametres_des_cotisations`, la forme à six clés que la carte envoie, lib/parametresDesCotisations.ts) ; la
// profession (un masseur-kinésithérapeute : un auxiliaire médical, de la CARPIMKO) et les honoraires du relevé SNIR par
// l'écriture même de la carte du volet social (VoletSocialCard.tsx, `volet_social_pamc`). Le relevé SNIR est fictif : les
// honoraires conventionnés font 90 % des recettes de 2026 au 30 novembre (DSAV ≤ DSCS, que la ligne 4 de la 2035-A donne),
// sans dépassement ni recette en structure de soins.
const DEBUT_D_ACTIVITE = '2019-03-01'
{
  const vides = { debut_activite: null, acre: null, taux_dentiste: null, cumul_emploi_retraite: null, dispense_complementaire: null, exoneration_zone_prioritaire: null }
  const recettes26 = arrondirPourFormulaire(ecranDeValidation(2026, [ANNEE], lire(), '2026-12-15').valeurs, 2026).get('AD') ?? 0
  if (recettes26 <= 0) throw new Error('Les recettes de 2026 (ligne 4) sont nulles : le volet social ne se remplit pas.')
  const honoraires = Math.floor(recettes26 * 0.9)
  console.log(`4l. le volet social de 2026 : recettes (AD) ${recettes26}, honoraires conventionnés (DSAV) ${honoraires}`)
  jouer('4l. les paramètres des cotisations et le volet social de 2026', [
    { tag: 'paramètres des cotisations 2026', sql: `select enregistrer_parametres_des_cotisations('${DOSSIER}', 2026, ${js(vides)}, ${js({ ...vides, debut_activite: DEBUT_D_ACTIVITE, acre: false })})` },
    { tag: 'volet social 2026', sql: `insert into volet_social_pamc (dossier_id, annee, profession, remplacant, recettes_brutes, honoraires_conventionnes, depassements, recettes_structures) values ('${DOSSIER}', 2026, 'auxiliaire_medical', false, null, ${honoraires}, 0, 0)`, attendu: 1 },
  ])
}

// ── 5. Le script ──────────────────────────────────────────────────────────────────────────────────────────────────────
const corps = script.join('\n')
citeQueDuPermis(corps, 'Le script')
const tete = readFileSync(`${ICI}/entete.sql`, 'utf8')
  .replace('@@FONCTIONS@@', fonctions('pg_temp'))
  .replace('@@DIFFEREES@@', DIFFEREES)
  .replaceAll('@@DOSSIER@@', DOSSIER).replaceAll('@@NOM@@', NOM_DU_DOSSIER).replaceAll('@@J_CHEF@@', J_CHEF).replaceAll('@@J_NATURE@@', J_NATURE)
  .replace('@@COMMUNES@@', CATEGORIES.map((k) => `('${k.id}', '${k.code}', '${k.compte_comptable}')`).join(', '))
  .replaceAll('@@NATURE@@', NATURE_MATERIEL.compte_immobilisation!).replaceAll('@@NB_COMMUNES@@', String(CATEGORIES.length))
const texte = `${tete}\n${corps}\n\n-- La fin : ce qui a été écrit, puis la transaction validée.\ndo $demo$ begin raise notice 'Démonstration : le dossier « % » est écrit (% pièces, % mouvements, % factures, % lignes au brouillon).', ${lit(NOM_DU_DOSSIER)}, (select count(*) from pieces where dossier_id = '${DOSSIER}'), (select count(*) from lignes_bancaires where dossier_id = '${DOSSIER}'), (select count(*) from factures_emises where dossier_id = '${DOSSIER}'), (select count(*) from ecritures_brouillon where dossier_id = '${DOSSIER}'); end $demo$;\ncommit;\n`
if (/\b(delete|truncate|drop)\b/i.test(texte.replace(/'[^']*'/g, "''"))) throw new Error('Le script porterait une suppression.')
writeFileSync(`${ICI}/demonstration.sql`, texte)
const empreinte = createHash('sha256').update(texte).digest('hex')

// ── 6. Les fichiers d'une démonstration en direct ─────────────────────────────────────────────────────────────────────
mkdirSync(`${ICI}/fichiers`, { recursive: true })
writeFileSync(`${ICI}/fichiers/releve-2026-12.csv`, fichiersDuReleve.csv)
writeFileSync(`${ICI}/fichiers/releve-2026-12.ofx`, fichiersDuReleve.ofx)
for (const p of PIECES_DE_DECEMBRE) writeFileSync(`${ICI}/fichiers/${p.fichier}`, await pdfDUneFacture(p))
const exportDesPaiements = csvDesPaiements(a26.paiementsAmDeDecembre)
writeFileSync(`${ICI}/fichiers/paiements-assurance-maladie-2026-12.csv`, exportDesPaiements)
// Les bordereaux du facturé, tirés des lignes de l'export (DEMO5, bordereaux.mts) : le facturé de décembre est ce qu'il verse.
writeFileSync(`${ICI}/fichiers/${FICHIER_DES_BORDEREAUX}`, await pdfDesBordereaux(lotsDeLExport(exportDesPaiements)))
const manifeste = {
  script: 'demonstration.sql', sha256: empreinte, octets: Buffer.byteLength(texte), gestes: script.filter((l) => l.startsWith('select pg_temp.demo_geste')).length,
  dossier: DOSSIER, graines: [GRAINE_2025, GRAINE_2026],
  fichiers: Object.fromEntries(['releve-2026-12.csv', 'releve-2026-12.ofx', 'paiements-assurance-maladie-2026-12.csv', ...PIECES_DE_DECEMBRE.map((p) => p.fichier), FICHIER_DES_BORDEREAUX]
    .map((f) => [f, createHash('sha256').update(readFileSync(`${ICI}/fichiers/${f}`)).digest('hex')])),
}
writeFileSync(`${ICI}/manifeste.json`, `${JSON.stringify(manifeste, null, 2)}\n`)
console.log(`\nScript : ${manifeste.octets} octets, ${manifeste.gestes} gestes ; SHA-256 ${empreinte}`)
console.log(`Laissés en 2026 : ${[creditAmLaisse, achatLaisse, fraisLaisses].map((l) => `${l.date} ${l.libelle} ${l.montant}`).join(' | ')} ; facture en retard du ${a26.enRetard.facture.date_emission} (${a26.enRetard.facture.montant_ttc} €, échue le ${a26.enRetard.facture.date_echeance})`)
console.log(`Décembre : ${a26.decembre.length} mouvements au relevé, ${a26.paiementsAmDeDecembre.length} paiements de l'assurance maladie au fichier.`)

// ── Les formes des fichiers ──────────────────────────────────────────────────────────────────────────────────────────
function releveDUnMois(an: number, mois: number, ouverture: number, mouvements: readonly MouvementTire[], forme: 'csv' | 'ofx'): string {
  const mm = String(mois).padStart(2, '0')
  const du = `${an}-${mm}-01`
  const au = `${an}-${mm}-${new Date(Date.UTC(an, mois, 0)).getUTCDate()}`
  const ops = mouvements.filter((x) => x.date >= du && x.date <= au)
  const cloture = ouverture + ops.reduce((s, x) => s + Math.round(x.montant * 100), 0)
  const fr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
  const eur = (c: number) => (Math.abs(c) / 100).toFixed(2).replace('.', ',')
  if (forme === 'csv') {
    const solde = (d: string, c: number) => `${fr(d)};SOLDE AU ${fr(d)};${c < 0 ? eur(c) : ''};${c >= 0 ? eur(c) : ''}`
    return ['Date;Libellé;Débit;Crédit', solde(du, ouverture),
      ...ops.map((x) => `${fr(x.date)};${x.libelle};${x.montant < 0 ? eur(Math.round(x.montant * 100)) : ''};${x.montant > 0 ? eur(Math.round(x.montant * 100)) : ''}`),
      solde(au, cloture)].join('\r\n') + '\r\n'
  }
  const ymd = (d: string) => d.replaceAll('-', '')
  const operations = ops.flatMap((x, i) => ['<STMTTRN>', `<TRNTYPE>${x.montant < 0 ? 'DEBIT' : 'CREDIT'}`, `<DTPOSTED>${ymd(x.date)}`,
    `<TRNAMT>${x.montant.toFixed(2)}`, `<FITID>DEMO${an}${mm}-${i}`, `<NAME>${x.libelle}`, '</STMTTRN>'])
  return [['OFXHEADER:100', 'DATA:OFXSGML', 'VERSION:102', 'SECURITY:NONE', 'ENCODING:USASCII', 'CHARSET:1252', 'COMPRESSION:NONE', 'OLDFILEUID:NONE', 'NEWFILEUID:NONE', ''].join('\r\n'),
    '<OFX>', `<SIGNONMSGSRSV1><SONRS><STATUS><CODE>0<SEVERITY>INFO</STATUS><DTSERVER>${ymd(au)}<LANGUAGE>FRA</SONRS></SIGNONMSGSRSV1>`,
    '<BANKMSGSRSV1>', '<STMTTRNRS><TRNUID>0<STATUS><CODE>0<SEVERITY>INFO</STATUS>',
    ['<STMTRS>', '<CURDEF>EUR', '<BANKACCTFROM>', '<BANKID>99999', '<BRANCHID>00001', '<ACCTID>00099999999', '<ACCTTYPE>CHECKING', '</BANKACCTFROM>',
      '<BANKTRANLIST>', `<DTSTART>${ymd(du)}`, `<DTEND>${ymd(au)}`, ...operations, '</BANKTRANLIST>',
      '<LEDGERBAL>', `<BALAMT>${(cloture / 100).toFixed(2)}`, `<DTASOF>${ymd(au)}`, '</LEDGERBAL>', '</STMTRS>'].join('\r\n'),
    '</STMTTRNRS>', '</BANKMSGSRSV1>', '</OFX>', ''].join('\r\n')
}
/** L'export d'un logiciel de télétransmission, tel que l'écran d'import le lit par son réglage des colonnes : une ligne par
 *  facture, sa journée comptable, son régime et sa caisse, le montant de chaque part et son statut. Aucun patient, aucun
 *  numéro de facture ni de lot : la ligne ne porte que des chiffres et une date. */
function csvDesPaiements(paiements: readonly PaiementAssuranceMaladie[]): string {
  const lignes: string[] = ['Journée comptable;Régime;Caisse;Part obligatoire;Part complémentaire;Statut']
  const eur = (c: number) => (c / 100).toFixed(2).replace('.', ',')
  const parJournee = new Map<string, PaiementAssuranceMaladie[]>()
  for (const p of paiements) parJournee.set(p.date_journee_comptable, [...(parJournee.get(p.date_journee_comptable) ?? []), p])
  for (const [journee, ps] of [...parJournee].sort(([x], [y]) => x.localeCompare(y))) {
    const amo = ps.find((p) => p.part === 'obligatoire')!
    const amc = ps.find((p) => p.part === 'complementaire') ?? null
    const n = amo.nombre_de_factures
    // Chaque part se partage entre les factures de la journée, le reste des centimes sur la première.
    const partage = (total: number, k: number) => Array.from({ length: k }, (_, i) => Math.floor(total / k) + (i === 0 ? total % k : 0))
    const obligatoire = partage(amo.montant_centimes, n)
    const complementaire = amc ? partage(amc.montant_centimes, Math.min(n, amc.nombre_de_factures)) : []
    const fr = `${journee.slice(8, 10)}/${journee.slice(5, 7)}/${journee.slice(0, 4)}`
    for (let i = 0; i < n; i++) lignes.push(`${fr};${amo.regime};${amo.caisse};${eur(obligatoire[i])};${i < complementaire.length ? eur(complementaire[i]) : ''};Payée`)
  }
  return lignes.join('\r\n') + '\r\n'
}

