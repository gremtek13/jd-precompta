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
// réplique ; une ligne de trop ou de moins arrête tout. Une table prise entière (le brouillon) NOMME ses colonnes connues : une
// colonne qu'une migration a posée depuis n'entre dans la clé que remplie (ni nulle, ni à son défaut), une colonne connue absente
// arrête tout (CAPTURES, 25/12/2026). Les identifiants que l'outil pose lui-même (le dossier, ses mouvements,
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
import { ANNEE, CATEGORIES, MODELE, NATURE_MATERIEL, OUVERTURE, PLAN, composer, ReleveEnBase, FRAIS_BANCAIRES, type Composition, type MouvementTire, type FactureTiree } from '../../src/test/repetitionTiree'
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
import { numeroterFec, referenceDUnePiece } from '../../src/lib/fec'
import { demandeDeValidation, frontiereDeValidation, instantane2035 } from '../../src/lib/validationExercice'
import { pdfDUneFacture, PIECES_DE_DECEMBRE } from './fichiers.mts'
import { FICHIER_DES_BORDEREAUX, lotsDeLExport, pdfDesBordereaux } from './bordereaux.mts'
import { COMPTE_BANCAIRE, DOSSIER, NOM_DU_DOSSIER, PLAN_DU_DOSSIER, PREFIXE, champsDuFec, conditionsDuDossier, ecranDeValidation, lireLeDossier, moteurs, type Lu } from './commun.mts'
import { GRAINE_2025, GRAINE_2026, R, anneeDe2025, annee2026, CFE, COTISATIONS_PROFESSIONNELLES, COMMUNES_AJOUTEES, DEVIS_DE_2026, ENTREPRISE_CLIENTE, FACTURE_REMISEE_DE_2026, JANVIER_2027, PART_D_USAGE_MIXTE_DE_2026, SORTIE_DE_2026, type FactureDemo } from './annees.mts'
import { mentionsLegalesParDefaut } from '../../src/lib/factures'
import { jugerLUsageMixte, type PieceEtSaPart } from '../../src/lib/partNonDeductibleVue'
import { SAISIE_DE_SORTIE_VIDE, colonnesDeLaSortie, exerciceEtProposition, jugerLaSaisie } from '../../src/lib/sortieDImmobilisationVue'
// Aucune part professionnelle de bien dans la démonstration (la table de la préparée 65 n'est pas en base) : leur absence, dite.
import { PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES } from '../../src/lib/partProfessionnelleDesBiens'
import { ecrituresAEnvoyer, etatDeLaSortieEcrite } from '../../src/lib/etatDeLaSortieEcrite'
import { totauxRemises } from '../../src/lib/remiseParLigne'

// ── Les arguments ────────────────────────────────────────────────────────────────────────────────────────────────────
const adresse = process.argv.slice(2).find((a) => !a.startsWith('--'))
if (!adresse) throw new Error('Donnez l’adresse d’une réplique : postgresql://postgres@/<base>?host=<socket>&port=<port>.')
const nomDeLaBase = new URL(adresse).pathname.replace(/^\//, '')
if (nomDeLaBase === '' || nomDeLaBase === 'postgres') throw new Error(`Base « ${nomDeLaBase} » refusée : l’outil écrit, il ne joue que sur une réplique.`)
const ICI = new URL('.', import.meta.url).pathname

// ── Les identifiants : fixes sous le préfixe de la démonstration, ou des jetons ──────────────────────────────────────────
const JETON = (n: number) => `dddddddd-dddd-4ddd-addd-${String(n).padStart(12, '0')}`
const J_CHEF = JETON(1)
const J_NATURE = JETON(2)
/** Les identifiants que le script peut citer en clair : fixes, jetons, catégories communes de la production. */
/** Les catégories communes que le script cite : celles du tirage, et celles des données ajoutées (DEMO3), vérifiées en tête. */
const CATEGORIES_DU_SCRIPT = [...CATEGORIES, ...COMMUNES_AJOUTEES]
const COMMUNES = new Set(CATEGORIES_DU_SCRIPT.map((k) => k.id))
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
create or replace function ${S}.demo_cles(p_table text, p_dossier uuid, p_colonnes text[], p_connues text[]) returns table (id uuid, cle text, rang bigint) language plpgsql as $F$
declare retirer text[]; inconnues text[] := '{}'; neutres jsonb := '{}'; manquantes text[]; c record; v jsonb;
begin
  select coalesce(array_agg(a.attname::text), '{}') into retirer
    from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
   where a.attrelid = format('public.%I', p_table)::regclass and a.attnum > 0 and not a.attisdropped
     and (a.attname = 'id' or a.atttypid in ('timestamptz'::regtype, 'timestamp'::regtype)
          or (p_colonnes is not null and not a.attname = any(p_colonnes))
          or coalesce(pg_get_expr(d.adbin, d.adrelid), '') ~* '(gen_random|random|now[(]|auth[.]uid|nextval|clock_timestamp|current_)');
  -- p_connues : les colonnes de la table sur la réplique qui a écrit le script. Une colonne connue absente arrête tout ; une
  -- colonne inconnue (posée depuis par une migration) n'entre dans la clé que si sa valeur n'est pas NEUTRE (nulle, ou égale à
  -- son défaut constant) : une colonne neuve laissée nulle ne change rien, une colonne neuve remplie ou une valeur changée
  -- changent la clé, et la ligne ne se reconnaît plus.
  if p_connues is not null then
    select coalesce(array_agg(k), '{}') into manquantes from unnest(p_connues) k
     where not exists (select 1 from pg_attribute a where a.attrelid = format('public.%I', p_table)::regclass and a.attname = k and a.attnum > 0 and not a.attisdropped);
    if cardinality(manquantes) > 0 then
      raise exception 'Démonstration : la table % n''a plus la ou les colonnes % que le script attend', p_table, manquantes;
    end if;
    for c in select a.attname::text as nom, pg_get_expr(d.adbin, d.adrelid) as defaut
               from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
              where a.attrelid = format('public.%I', p_table)::regclass and a.attnum > 0 and not a.attisdropped
                and not a.attname = any(p_connues) and not a.attname = any(retirer) loop
      inconnues := inconnues || c.nom;
      v := 'null'::jsonb;
      if c.defaut is not null then execute format('select to_jsonb(%s)', c.defaut) into v; end if;
      neutres := neutres || jsonb_build_object(c.nom, v);
    end loop;
  end if;
  return query execute format(
    'select z.id, z.cle, row_number() over (partition by z.cle order by z.id) from (select t.id, md5(${S}.demo_inv((to_jsonb(t) - $2 - array(select e.key from jsonb_each(to_jsonb(t)) e where e.key = any($3) and (e.value = ''null''::jsonb or e.value = $4 -> e.key)))::text)) as cle from public.%I t where t.dossier_id = $1 and not exists (select 1 from ${S}.demo_ids i where i.reel = t.id::text)) z',
    p_table) using p_dossier, retirer, inconnues, neutres;
end $F$;
create or replace function ${S}.demo_retrouver(p_table text, p_dossier uuid, p_colonnes text[], p_attendus jsonb, p_connues text[]) returns integer language plpgsql as $F$
declare n integer; m integer;
begin
  select count(*) into n from ${S}.demo_cles(p_table, p_dossier, p_colonnes, p_connues);
  if n <> jsonb_array_length(p_attendus) then
    raise exception 'Démonstration : % ligne(s) nouvelle(s) de % au lieu de %', n, p_table, jsonb_array_length(p_attendus);
  end if;
  insert into ${S}.demo_ids (jeton, reel)
    select a.j, c.id::text from jsonb_to_recordset(p_attendus) as a(j text, c text, r bigint)
    join ${S}.demo_cles(p_table, p_dossier, p_colonnes, p_connues) c on c.cle = a.c and c.rang = a.r
    on conflict (jeton) do update set reel = excluded.reel;
  get diagnostics m = row_count;
  if m <> n then
    raise exception 'Démonstration : % ligne(s) de % reconnue(s) sur %', m, p_table, n::text
      || coalesce((select ' (colonnes que le script ne connaît pas : ' || string_agg(a.attname::text, ', ' order by a.attnum) || ')'
                     from pg_attribute a where p_connues is not null and a.attrelid = format('public.%I', p_table)::regclass
                      and a.attnum > 0 and not a.attisdropped and not a.attname = any(p_connues)), '');
  end if;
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
/** Reconnaît les lignes nouvelles de tables que la base a tirées, sur la réplique puis, par le script, en production. Une liste :
 *  les seules colonnes de la clé. `null` : toutes les colonnes de la table (hors identifiant, horodatages et défauts tirés), que
 *  le script NOMME (`p_connues`, relevées ici dans le catalogue de la réplique) ; en production, une colonne qu'une migration a
 *  posée depuis n'entre dans la clé que remplie (ni nulle, ni à son défaut) : la ligne entière reste jugée, mais une colonne
 *  neuve laissée vide ne casse plus le script (25/12/2026 : collé après la 13, la 14, la 15 ou la 69, il se refusait). */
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
    const connues = CAPTURES[t] === null
      ? `, array[${requete(`select string_agg(quote_literal(attname), ',' order by attnum) from pg_attribute where attrelid = 'public.${t}'::regclass and attnum > 0 and not attisdropped`)}]`
      : ', null'
    script.push(`select pg_temp.demo_retrouver(${lit(t)}, '${DOSSIER}', ${cols}, $J$${attendus}$J$::jsonb${connues});`)
  }
}

// ── 0. La réplique : les catégories communes, les fonctions du script, un cabinet jetable ────────────────────────────────
requete(`begin;\n${readFileSync(new URL('../../supabase/schema/reprise/categories_communes.sql', import.meta.url), 'utf8')}\ncommit;`)
// Une exécution précédente sur la même réplique : son dossier et son cabinet jetable s'en vont (sur la réplique seulement). Depuis
// INAL5 (291, `garder_depart_du_dossier`), la ligne d'un dossier dont l'exercice validé n'a pas son paquet d'archive ne part que
// sous un super-administrateur : un super-administrateur de la réplique, posé ici, la retire, comme l'écran le ferait.
requete(`begin;
insert into auth.users (id, email) select gen_random_uuid(), 'super-demo@demonstration.invalid' where not exists (select 1 from auth.users where email = 'super-demo@demonstration.invalid');
insert into super_admins (user_id) select id from auth.users where email = 'super-demo@demonstration.invalid' on conflict do nothing;
select set_config('request.jwt.claims', json_build_object('sub', (select id from auth.users where email = 'super-demo@demonstration.invalid'), 'role', 'authenticated')::text, true);
delete from dossiers where id = '${DOSSIER}';
select set_config('request.jwt.claims', '', true);
commit;
delete from cabinet_admins where email = 'chef-demo@demonstration.invalid'; delete from auth.users where email = 'chef-demo@demonstration.invalid';`)
requete(`drop schema if exists demo_gen cascade; create schema demo_gen;\n${fonctions('demo_gen')}
create function demo_gen.demo_jetonner(p_table text, p_dossier uuid, p_colonnes text[]) returns jsonb language plpgsql as $F$
declare base integer; r jsonb;
begin
  select count(*) into base from demo_gen.demo_ids;
  with c as (select x.*, row_number() over (order by x.cle, x.rang) as k from demo_gen.demo_cles(p_table, p_dossier, p_colonnes, null) x),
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

const a25 = anneeDe2025()
const a26 = annee2026(a25)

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
// LE SIRET DU DOSSIER (DEMO-DONNEES, 04/12/2026) : FICTIF, celui des jeux d'essai du dépôt (SIRET_FICTIF de src/test/fecFictif.ts et
// src/test/adressesReception.ts : le SIREN 123456782, juste à la clé de Luhn comme le SIRET). Sans lui, le FEC s'appelait
// « A_COMPLETERFEC20251231.txt » (EXPDEMO-Q1) et la 2035 n'en portait pas. Posé à la création du dossier, AVANT toute facture :
// chaque facture validée le porte comme émetteur (le formulaire le reprend du dossier), et l'instantané de la 2035 de 2025 dans
// son en-tête (celui que la Clôture compose) — tout est figé à la validation du script, rien n'est changé après. Exonéré sans
// numéro de TVA attribué (`numero_tva_attribue` faux), aucun numéro de TVA ne s'en déduit (`numero_tva_du_vendeur`).
const SIRET_DU_DOSSIER = '12345678200010'
// L'IDENTITÉ DE L'ÉMETTEUR (DEMO10, 04/12/2026) : FICTIVE, posée à la création du dossier comme le cabinet la pose dans la carte
// « Identité du dossier » (lib/identiteLegaleVue.ts), AVANT toute facture. Jusque-là, aucune adresse : la facture M2026-0048 et
// toutes les autres s'imprimaient sans l'adresse de l'émetteur (`emetteur_adresse` nul, que le formulaire reprend de
// `dossiers.adresse`), et la 2035-SD sans « Adresse du déclarant » (ClotureTab, l'adresse d'aujourd'hui du dossier). Un
// entrepreneur individuel (la forme 1000 de l'INSEE) facture sous une dénomination qui porte « EI » (C. com., art. R526-27 ; la
// base le refuse sinon, `porte_la_mention_ei`) ; sans capital ni RCS (un praticien libéral n'est pas immatriculé au RCS). La
// ville et le code postal sont inventés (99999 n'est le code d'aucune commune).
const ADRESSE_DU_DOSSIER = '12 rue des Exemples\n99999 Ville-Fictive'
const DENOMINATION_DU_DOSSIER = 'Camille Démonstration EI'
const FORME_JURIDIQUE_EI = '1000'
const gestesDesFactures = (factures: readonly FactureDemo[]): Geste[] => [...factures].sort((p, q) => p.facture.date_emission.localeCompare(q.facture.date_emission)).map((f) => ({
  tag: `facture du ${f.facture.date_emission}`,
  sql: `select enregistrer_facture('${DOSSIER}', null, ${js({
    type: 'facture', type_client: 'non_assujetti', tiers_nom: f.facture.tiers_nom, date_emission: f.facture.date_emission, date_echeance: f.facture.date_echeance ?? null,
    mentions_legales: mention, emetteur_nom: NOM_DU_DOSSIER, emetteur_siret: SIRET_DU_DOSSIER, emetteur_adresse: ADRESSE_DU_DOSSIER,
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
/** L'encaissement, par le virement de janvier 2026, de la facture de décembre 2025 restée due (annees.mts, `dueDe2025`) : la
 *  facture se retrouve en base par le numéro que la série lui a donné, vérifié contre sa date et son montant. */
function gesteDeLaDueDe2025(): Geste {
  const d = a26.dueDe2025
  const f = lire().factures.find((x) => x.numero === d.numero)
  if (!f || f.date_emission !== d.facture.facture.date_emission || Math.round(Number(f.montant_ttc) * 100) !== Math.round(d.facture.facture.montant_ttc * 100)) {
    throw new Error(`La facture restée due de 2025 n'est pas ${d.numero} en base (${JSON.stringify(f ?? null).slice(0, 200)}).`)
  }
  const ligne = ligneDe2026(d.facture.facture.id)
  if (!ligne) throw new Error(`Le crédit de janvier 2026 de ${d.numero} n'est pas au relevé.`)
  const montant = d.facture.facture.montant_ttc
  return { tag: `encaissement ${d.numero} (facture de 2025)`, sql: `select enregistrer_encaissement('${DOSSIER}', '${f.id}', '${d.paiement.date}', ${montant}, 'virement', '${ligne}', ${js([{ taux: 0, montant }])})` }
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
    // L'année tirée n'en plante que pour le contre-calcul de la 2035, hors de la base (src/lib/contreCalcul2035.test.ts).
    case 'ventile': throw new Error('Un mouvement ventilé ne se rejoue pas ici.')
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
  return { tag: `l’import des paiements de l’assurance maladie (${paiements.length})`, sql: `select importer_paiements_assurance_maladie('${DOSSIER}', ${js(imp)})` }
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
const ENTETE_2035 = { nom: NOM_DU_DOSSIER, activite: LIBELLE_NAF, siret: SIRET_DU_DOSSIER }

// ── 1. Le dossier ─────────────────────────────────────────────────────────────────────────────────────────────────────
jouer('1. le dossier, son modèle, son statut de TVA, la bascule, son compte, sa balance reprise', [
  { tag: 'dossier', sql: `insert into dossiers (id, nom, siret, code_naf, libelle_naf) values ('${DOSSIER}', ${lit(NOM_DU_DOSSIER)}, '${SIRET_DU_DOSSIER}', '86.90E', ${lit(LIBELLE_NAF)})`, attendu: 1 },
  { tag: 'identité du dossier', sql: `update dossiers set adresse = ${lit(ADRESSE_DU_DOSSIER)}, forme_juridique = '${FORME_JURIDIQUE_EI}', denomination_imprimee = ${lit(DENOMINATION_DU_DOSSIER)}, capital = null, rcs_ville = null where id = '${DOSSIER}'`, attendu: 1 },
  { tag: 'modèle', sql: `update dossiers set compte_notes_de_frais = '${MODELE.compteNotesDeFrais}' where id = '${DOSSIER}'`, attendu: 1 },
  { tag: 'statut de TVA', sql: `update dossiers set statut_tva = 'exonere', article_exoneration = 'cgi_261_4_1' where id = '${DOSSIER}'`, attendu: 1 },
  { tag: 'bascule', sql: `update dossiers set ventes_par_les_factures = true where id = '${DOSSIER}'`, attendu: 1 },
  { tag: 'compte bancaire', sql: `insert into comptes_bancaires (id, dossier_id, libelle, principal) values ('${COMPTE_BANCAIRE}', '${DOSSIER}', 'Compte courant', true)`, attendu: 1 },
  // DEMO-VRAI (19/12/2026) : la catégorie de la CFE, du dossier (aucune commune ne la porte), comme l'écran « Catégories du
  // dossier » la crée (lib/categoriesDuDossierLecture.ts, `creerLesCategories`), avant toute pièce qui la cite.
  { tag: 'catégorie de la CFE', sql: `insert into categories (id, dossier_id, code, libelle, ordre, compte_comptable, poste_2035) values ('${CFE.id}', '${DOSSIER}', ${lit(CFE.code)}, ${lit(CFE.libelle)}, ${CFE.ordre}, '${CFE.compte_comptable}', ${lit(CFE.poste_2035)})`, attendu: 1 },
  // La catégorie des cotisations professionnelles (relecture du 19/12/2026) : la cotisation ordinale en BM et sa case « dont » BY.
  { tag: 'catégorie des cotisations professionnelles', sql: `insert into categories (id, dossier_id, code, libelle, ordre, compte_comptable, poste_2035) values ('${COTISATIONS_PROFESSIONNELLES.id}', '${DOSSIER}', ${lit(COTISATIONS_PROFESSIONNELLES.code)}, ${lit(COTISATIONS_PROFESSIONNELLES.libelle)}, ${COTISATIONS_PROFESSIONNELLES.ordre}, '${COTISATIONS_PROFESSIONNELLES.compte_comptable}', ${lit(COTISATIONS_PROFESSIONNELLES.poste_2035)})`, attendu: 1 },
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
  // La numérotation que l'écran de Clôture envoie (`etat.numerotation`, les quatre champs d'un BNC compris, le drapeau
  // `CHAMPS_BNC_EXPORTES` levé depuis le 04/12/2026), confrontée à celle que l'onglet Écritures exporte avant la validation.
  const numerotation = etat.numerotation
  if (numerotation === null) throw new Error('2025 : l’écran de Clôture ne numérote rien (une lecture partielle ?).')
  const deLOnglet = numeroterFec(lu.brouillon.filter((e) => e.date <= `${ANNEE}-12-31`), m.validees, lu.categories, lu.aNouveaux, MODELE, lu.lignes, m.composition.ecritures, m.operationsDeCaisse, champsDuFec(lu, m), ECRITURES_LIBRES_ABSENTES)
  if (JSON.stringify(deLOnglet.lignes) !== JSON.stringify(numerotation.lignes)) throw new Error('2025 : la numérotation de la Clôture n’est pas celle de l’onglet Écritures.')
  const demande = demandeDeValidation(numerotation, instantane2035(declaration, valeurs, arrondirPourFormulaire(valeurs, ANNEE), ENTETE_2035))
  const avecChamps = demande.p_lignes.filter((l) => 'nature_operation' in l && l.nature_operation !== null).length
  console.log(`3. la demande de validation : ${demande.p_lignes.length} lignes (${avecChamps} avec leur nature d'opération), ${demande.p_a_nouveaux.length} à-nouveaux ; 2035 : recettes ${declaration.totalRecettes}, résultat ${declaration.resultat}`)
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
jouer('4d. les encaissements de 2026', [...gestesDesEncaissements(a26.factures, ligneDe2026), gesteDeLaDueDe2025()])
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
// ── 4h2. La part personnelle d'une pièce de 2026 (DEMO-1210G, 10/12/2026 ; migration 299, lib/partNonDeductible.ts) : une facture
// d'énergie payée au relevé, à usage mixte, sa part professionnelle saisie en pourcentage comme la fiche de la pièce la saisit
// (PartNonDeductibleDeLaPiece.tsx, `jugerLUsageMixte`), posée par `poser_part_d_usage_mixte` seule, AVANT « Générer » : l'écriture
// de la pièce porte la charge déductible, et la part au compte de l'exploitant ; la 2035 de 2026 ne déduit que la première.
{
  const p = lire().pieces.find((x) => x.id === PART_D_USAGE_MIXTE_DE_2026.piece)
  if (!p || p.statut !== 'validee' || p.date_piece !== PART_D_USAGE_MIXTE_DE_2026.date) throw new Error('La pièce à usage mixte de 2026 n’est pas celle attendue.')
  const j = jugerLUsageMixte(p as PieceEtSaPart, PART_D_USAGE_MIXTE_DE_2026.pourcentage)
  if (!j.ok || j.appel.fonction !== 'poser_part_d_usage_mixte') throw new Error(`La part d'usage mixte se refuse : ${j.ok ? j.appel.fonction : j.refus}`)
  const a = j.appel.args
  console.log(`4h2. la part personnelle de la pièce du ${p.date_piece} (${p.tiers}, ${p.montant_ttc} €) : ${PART_D_USAGE_MIXTE_DE_2026.pourcentage} % professionnels, ${j.deductibleCentimes / 100} € déductibles, ${j.personnelleCentimes / 100} € personnels`)
  jouer('4h2. la part personnelle d’une pièce de 2026 (usage mixte)', [
    { tag: 'part d’usage mixte', sql: `select poser_part_d_usage_mixte('${a.p_piece_id}', ${a.p_numerateur}, ${a.p_denominateur}, ${a.p_part_centimes})` },
  ])
}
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
  const lu = lire()
  const recettes26 = arrondirPourFormulaire(ecranDeValidation(2026, [ANNEE], lu, '2026-12-15').valeurs, 2026).get('AD') ?? 0
  if (recettes26 <= 0) throw new Error('Les recettes de 2026 (ligne 4) sont nulles : le volet social ne se remplit pas.')
  const honoraires = Math.floor(recettes26 * 0.9)
  // LE VOLET SOCIAL DE 2025 (DEMO-DONNEES, 04/12/2026) : sans lui, l'estimation des cotisations de 2025 disait « Choisissez la
  // profession ». La même profession, et la même règle fictive (90 % des recettes de la ligne 4 de la 2035 de 2025, celle que la
  // validation a figée, arrondis à l'euro inférieur). Le volet social n'est ni figé par la validation ni compté dans son
  // empreinte (aucune garde, aucune fonction de la validation ne lit `volet_social_pamc`) : l'écrire après elle ne touche à
  // rien de 2025 validé. Le début d'activité est une donnée du dossier (`debuts_d_activite`), posée une fois ci-dessous ; l'ACRE ne
  // joue pas en 2025 (une activité de plus d'un an au 1er janvier), et les paramètres de 2025, figés, ne s'écrivent plus.
  const recettes25 = arrondirPourFormulaire(ecranDeValidation(ANNEE, [ANNEE], lu, '2026-12-15').valeurs, ANNEE).get('AD') ?? 0
  if (recettes25 <= 0) throw new Error('Les recettes de 2025 (ligne 4) sont nulles : le volet social ne se remplit pas.')
  const honoraires25 = Math.floor(recettes25 * 0.9)
  console.log(`4l. le volet social de 2025 : recettes (AD) ${recettes25}, honoraires conventionnés (DSAV) ${honoraires25} ; de 2026 : recettes (AD) ${recettes26}, honoraires conventionnés (DSAV) ${honoraires}`)
  jouer('4l. les paramètres des cotisations et le volet social de 2025 et de 2026', [
    { tag: 'paramètres des cotisations 2026', sql: `select enregistrer_parametres_des_cotisations('${DOSSIER}', 2026, ${js(vides)}, ${js({ ...vides, debut_activite: DEBUT_D_ACTIVITE, acre: false })})` },
    { tag: 'volet social 2025', sql: `insert into volet_social_pamc (dossier_id, annee, profession, remplacant, recettes_brutes, honoraires_conventionnes, depassements, recettes_structures) values ('${DOSSIER}', ${ANNEE}, 'auxiliaire_medical', false, null, ${honoraires25}, 0, 0)`, attendu: 1 },
    { tag: 'volet social 2026', sql: `insert into volet_social_pamc (dossier_id, annee, profession, remplacant, recettes_brutes, honoraires_conventionnes, depassements, recettes_structures) values ('${DOSSIER}', 2026, 'auxiliaire_medical', false, null, ${honoraires}, 0, 0)`, attendu: 1 },
  ])
}

// ── 4m. L'entreprise cliente, ses deux devis et la facture tirée du devis accepté (DEMO3, 04/12/2026 ; annees.mts) ──────────
// Par les fonctions des écrans : la fiche du client (`enregistrer_contact`, ContactsTab), les devis émis (`enregistrer_devis`), la
// réponse (`decider_devis`), la facture tirée (`facturer_devis`, un brouillon daté du jour), puis validée à sa date par le formulaire
// (`enregistrer_facture`). Ce que la base tire (le contact, les devis, la facture) se retrouve par une sous-requête sur ce qui est
// propre au dossier (le nom, la date d'émission du devis), jamais par un identifiant : aucun jeton de plus.
{
  const E = ENTREPRISE_CLIENTE
  const contact = `(select c.id from contacts c where c.dossier_id = '${DOSSIER}' and c.nom = ${lit(E.nom)})`
  const devisDu = (date: string) => `(select d.id from devis d where d.dossier_id = '${DOSSIER}' and d.date_emission = '${date}')`
  const mentions = mentionsLegalesParDefaut('exonere', 'cgi_261_4_1', false)
  const client = { tiers_nom: E.nom, type_client: 'assujetti', tiers_siren: E.siren, tiers_siret: null, tiers_adresse: E.adresse, tiers_email: null, tiers_adresse_electronique: null, code_service: null, numero_engagement: null, nature_operation: 'services' }
  const montants = (l: { quantite: number; prix_unitaire_ht: number }) => { const ht = l.quantite * l.prix_unitaire_ht; return { montant_ht: ht, montant_tva: 0, montant_ttc: ht } }
  const devis = (d: typeof DEVIS_DE_2026.accepte | typeof DEVIS_DE_2026.enAttente) => ({ tag: `devis du ${d.date}`,
    sql: `select enregistrer_devis('${DOSSIER}', null, ${js({ ...client, ...montants(d.ligne), date_emission: d.date, date_validite: d.validite, objet: d.objet, mentions_legales: mentions, conditions: null, notes: null, date_prestation: null, periode_debut: null, periode_fin: null, livraison_adresse: null, livraison_code_postal: null, livraison_ville: null, livraison_pays: null })} || jsonb_build_object('contact_id', ${contact}), ${js([d.ligne])}, true)` })
  const a = DEVIS_DE_2026.accepte
  const facture = `(select df.facture_id from devis_factures df where df.devis_id = ${devisDu(a.date)})`
  jouer('4m. l’entreprise cliente, ses deux devis et la facture tirée du devis accepté', [
    { tag: 'fiche du client', sql: `select enregistrer_contact('${DOSSIER}', null, ${js({ nom: E.nom, type_client: 'assujetti', siren: E.siren, siret: null, adresse: E.adresse, email: null, adresse_electronique: null, code_service: null, delai_paiement_jours: E.delaiDePaiement, observations: null, dossier_client_id: null })})` },
    devis(a),
    { tag: 'réponse au devis', sql: `select decider_devis('${DOSSIER}', ${devisDu(a.date)}, 'acceptee', '${a.reponse}', false)` },
    { tag: 'facture tirée du devis', sql: `select facturer_devis('${DOSSIER}', ${devisDu(a.date)})` },
    { tag: 'facture tirée, validée', sql: `select enregistrer_facture('${DOSSIER}', ${facture}, ${js({ type: 'facture', ...client, ...montants(a.ligne), date_emission: a.facture.date, date_echeance: a.facture.echeance, mentions_legales: mentions, emetteur_nom: NOM_DU_DOSSIER, emetteur_siret: SIRET_DU_DOSSIER, emetteur_adresse: ADRESSE_DU_DOSSIER })} || jsonb_build_object('contact_id', ${contact}), ${js([a.ligne])}, true)` },
    devis(DEVIS_DE_2026.enAttente),
  ])
}

// ── 4n. Une facture dont une ligne porte une remise (DEMO-1210G, 10/12/2026 ; migration 311, lib/remiseParLigne.ts) : à
// l'entreprise cliente, par le formulaire (`enregistrer_facture`, validée à sa date) — la remise et son motif sur la ligne,
// l'en-tête la somme des lignes NETTES (`totauxRemises`, ce que la garde des montants attend au centime). Hors de la chaîne d'un
// devis (une remise s'y refuse, RL-Q3), elle part de la fiche du client. Échue le 29/01/2027 : ni en retard ni encaissée.
{
  const E = ENTREPRISE_CLIENTE
  const F = FACTURE_REMISEE_DE_2026
  const contact = `(select c.id from contacts c where c.dossier_id = '${DOSSIER}' and c.nom = ${lit(E.nom)})`
  const client = { tiers_nom: E.nom, type_client: 'assujetti', tiers_siren: E.siren, tiers_siret: null, tiers_adresse: E.adresse, tiers_email: null, tiers_adresse_electronique: null, code_service: null, numero_engagement: null, nature_operation: 'services' }
  const totaux = totauxRemises([F.ligne], false)
  console.log(`4n. la facture remisée : brut ${F.ligne.quantite * F.ligne.prix_unitaire_ht} €, remise ${F.ligne.remise_centimes / 100} € (« ${F.ligne.remise_motif} »), net ${totaux.montant_ht} € HT, ${totaux.montant_ttc} € TTC`)
  jouer('4n. une facture à l’entreprise cliente, une ligne remisée', [
    { tag: 'facture remisée, validée', sql: `select enregistrer_facture('${DOSSIER}', null, ${js({ type: 'facture', ...client, ...totaux, date_emission: F.date, date_echeance: F.echeance, mentions_legales: mentionsLegalesParDefaut('exonere', 'cgi_261_4_1', false), emetteur_nom: NOM_DU_DOSSIER, emetteur_siret: SIRET_DU_DOSSIER, emetteur_adresse: ADRESSE_DU_DOSSIER })} || jsonb_build_object('contact_id', ${contact}), ${js([F.ligne])}, true)` },
  ])
}

// ── 4o. La sortie d'un bien du registre (DEMO-1210G, 10/12/2026 ; migrations 301 et 312 à 314, lib/sortieDImmobilisationVue.ts,
// lib/etatDeLaSortieEcrite.ts) : la table reprise de 2022, mise au rebut en 2026 (aucun prix), saisie comme la fenêtre « Sortie du
// bien » la juge (`jugerLaSaisie`, `exerciceEtProposition` : une moins-value n'appelle aucune exonération) et l'enregistre (une
// insertion directe, sous la RLS et la garde des sorties), puis « Écrire la sortie » (`ecrire_sortie_d_immobilisation`, l'écriture
// composée par `etatDeLaSortieEcrite`) : le complément de dotation jusqu'à la veille, l'amortissement repris, la valeur nette au
// 657. Rien de 2025 n'en change : la dotation de 2025 du bien reste écrite et validée.
{
  const S = SORTIE_DE_2026
  const lu = lire()
  const bien = lu.immobilisations.find((i) => i.id === S.bien)
  if (!bien || bien.libelle !== S.libelle) throw new Error('Le bien à sortir n’est pas celui attendu.')
  const jugement = jugerLaSaisie(bien, { ...SAISIE_DE_SORTIE_VIDE, nature: S.nature, date: S.date, prix: '0' }, [ANNEE], PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)
  if (!jugement.sortie) throw new Error(`La sortie se refuse : ${JSON.stringify(jugement).slice(0, 300)}`)
  const choix = exerciceEtProposition(lu.immobilisations, lu.sorties, bien.id, DOSSIER, jugement.sortie, null, conditionsDuDossier(lu), PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)
  if (choix.refusDuTaux || choix.taux !== null) throw new Error(`La sortie appelle une exonération : ${JSON.stringify(choix.proposition)}`)
  const ligne = { id: S.id, dossier_id: DOSSIER, immobilisation_id: bien.id, ...colonnesDeLaSortie(jugement.sortie, choix.taux) }
  jouer('4o. la mise au rebut d’un bien du registre', [
    { tag: 'sortie du bien', sql: `insert into sorties_d_immobilisations (${colonnes([ligne])}) select ${colonnes([ligne])} from json_populate_record(null::sorties_d_immobilisations, ${js(ligne)}::json)`, attendu: 1 },
  ])
  const apres = lire()
  const sortie = apres.sorties.find((x) => x.id === S.id)!
  const ouverture = apres.aNouveaux.map((a) => a.date).sort()[0] ?? null
  const etat = etatDeLaSortieEcrite({
    sortie, bien, compteImmobilisation: apres.natures.find((n) => n.id === bien.nature_id)?.compte_immobilisation ?? null, mode: MODELE.mode,
    ouverture, frontiere: frontiereDeValidation(apres.exercices.map((e) => e.annee)), aujourdhui: '2026-12-15', plan: PLAN_DU_DOSSIER, lignesDesSorties: apres.brouillon.filter((e) => e.sortie_id === sortie.id),
    dotationsDuBien: apres.brouillon.filter((e) => e.immobilisation_id === bien.id),
  })
  const lignes = ecrituresAEnvoyer(etat)
  if (etat.etat !== 'a_ecrire' || lignes === null) throw new Error(`L'écriture de la sortie n'est pas à écrire : ${JSON.stringify(etat)}`)
  console.log(`4o. la sortie du ${S.date} (${S.libelle}) : ${lignes.map((l) => `${l.compte} ${l.sens} ${l.montant}`).join(' ; ')}`)
  jouer('4o. « Écrire la sortie »', [{ tag: 'écriture de la sortie', sql: `select ecrire_sortie_d_immobilisation('${S.id}', ${js(lignes)})` }])
}

// ── 4p. La première année tenue (12/12/2026 ; NEUF3-Q3 (A), migration 284) : 2025, la première année que l'application tient (la
// balance reprise au 01/01/2025). Non dite, la Vue d'ensemble la réclame depuis la relecture du 12/12/2026 (« Première année
// tenue non dite », `pointsDuParametrageDUnDossierNeuf`) ; la carte de l'onglet Informations l'écrit par la même mise à jour. En
// dernier, pour que rien de ce qui précède ne change : elle ne fait que taire la réclamation d'un exercice d'avant 2025.
jouer('4p. la première année tenue', [
  { tag: 'première année tenue', sql: `update dossiers set premiere_annee_tenue = 2025 where id = '${DOSSIER}'`, attendu: 1 },
])

// ── 5. Le script ──────────────────────────────────────────────────────────────────────────────────────────────────────
const corps = script.join('\n')
citeQueDuPermis(corps, 'Le script')
const tete = readFileSync(`${ICI}/entete.sql`, 'utf8')
  .replace('@@FONCTIONS@@', fonctions('pg_temp'))
  .replace('@@DIFFEREES@@', DIFFEREES)
  .replaceAll('@@DOSSIER@@', DOSSIER).replaceAll('@@NOM@@', NOM_DU_DOSSIER).replaceAll('@@J_CHEF@@', J_CHEF).replaceAll('@@J_NATURE@@', J_NATURE)
  .replace('@@COMMUNES@@', CATEGORIES_DU_SCRIPT.map((k) => `('${k.id}', '${k.code}', '${k.compte_comptable}')`).join(', '))
  .replaceAll('@@NATURE@@', NATURE_MATERIEL.compte_immobilisation!).replaceAll('@@NB_COMMUNES@@', String(CATEGORIES_DU_SCRIPT.length))
const texte = `${tete}\n${corps}\n\n-- La fin : ce qui a été écrit, puis la transaction validée.\ndo $demo$ begin raise notice 'Démonstration : le dossier « % » est écrit (% pièces, % mouvements, % factures, % lignes au brouillon).', ${lit(NOM_DU_DOSSIER)}, (select count(*) from pieces where dossier_id = '${DOSSIER}'), (select count(*) from lignes_bancaires where dossier_id = '${DOSSIER}'), (select count(*) from factures_emises where dossier_id = '${DOSSIER}'), (select count(*) from ecritures_brouillon where dossier_id = '${DOSSIER}'); end $demo$;\ncommit;\n`
if (/\b(delete|truncate|drop)\b/i.test(texte.replace(/'[^']*'/g, "''"))) throw new Error('Le script porterait une suppression.')
writeFileSync(`${ICI}/demonstration.sql`, texte)
const empreinte = createHash('sha256').update(texte).digest('hex')

// ── 6. Les fichiers d'une démonstration en direct ─────────────────────────────────────────────────────────────────────
mkdirSync(`${ICI}/fichiers`, { recursive: true })
writeFileSync(`${ICI}/fichiers/releve-2026-12.csv`, fichiersDuReleve.csv)
writeFileSync(`${ICI}/fichiers/releve-2026-12.ofx`, fichiersDuReleve.ofx)
// LE RELEVÉ DE JANVIER 2027 (DEMO3) : importé en séance, jamais par le script ; il part du solde du 31/12/2026 du relevé de
// décembre, et s'arrête au 12/01/2027 (la séance est le 14).
const soldeFin2026 = soldeFin2025 + [...a26.mouvements, ...a26.decembre].reduce((s, x) => s + Math.round(x.montant * 100), 0)
writeFileSync(`${ICI}/fichiers/releve-2027-01.csv`, releveDUnePeriode('2027-01-01', JANVIER_2027.au, soldeFin2026, JANVIER_2027.mouvements))
for (const p of PIECES_DE_DECEMBRE) writeFileSync(`${ICI}/fichiers/${p.fichier}`, await pdfDUneFacture(p))
const exportDesPaiements = csvDesPaiements(a26.paiementsAmDeDecembre)
writeFileSync(`${ICI}/fichiers/paiements-assurance-maladie-2026-12.csv`, exportDesPaiements)
// Les bordereaux du facturé, tirés des lignes de l'export (DEMO5, bordereaux.mts) : le facturé de décembre est ce qu'il verse.
writeFileSync(`${ICI}/fichiers/${FICHIER_DES_BORDEREAUX}`, await pdfDesBordereaux(lotsDeLExport(exportDesPaiements)))
const manifeste = {
  script: 'demonstration.sql', sha256: empreinte, octets: Buffer.byteLength(texte), gestes: script.filter((l) => l.startsWith('select pg_temp.demo_geste')).length,
  dossier: DOSSIER, graines: [GRAINE_2025, GRAINE_2026],
  fichiers: Object.fromEntries(['releve-2026-12.csv', 'releve-2026-12.ofx', 'releve-2027-01.csv', 'paiements-assurance-maladie-2026-12.csv', ...PIECES_DE_DECEMBRE.map((p) => p.fichier), FICHIER_DES_BORDEREAUX]
    .map((f) => [f, createHash('sha256').update(readFileSync(`${ICI}/fichiers/${f}`)).digest('hex')])),
}
writeFileSync(`${ICI}/manifeste.json`, `${JSON.stringify(manifeste, null, 2)}\n`)
console.log(`\nScript : ${manifeste.octets} octets, ${manifeste.gestes} gestes ; SHA-256 ${empreinte}`)
console.log(`Laissés en 2026 : ${[creditAmLaisse, achatLaisse, fraisLaisses].map((l) => `${l.date} ${l.libelle} ${l.montant}`).join(' | ')} ; facture en retard du ${a26.enRetard.facture.date_emission} (${a26.enRetard.facture.montant_ttc} €, échue le ${a26.enRetard.facture.date_echeance})`)
console.log(`Décembre : ${a26.decembre.length} mouvements au relevé, ${a26.paiementsAmDeDecembre.length} paiements de l'assurance maladie au fichier.`)

// ── Les formes des fichiers ──────────────────────────────────────────────────────────────────────────────────────────
/** Un relevé en CSV d'une période (DEMO3 : janvier 2027 jusqu'au 12), de la forme de `releveDUnMois`. */
function releveDUnePeriode(du: string, au: string, ouverture: number, mouvements: readonly { date: string; libelle: string; montant: number }[]): string {
  const ops = mouvements.filter((x) => x.date >= du && x.date <= au)
  const cloture = ouverture + ops.reduce((s, x) => s + Math.round(x.montant * 100), 0)
  const fr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
  const eur = (c: number) => (Math.abs(c) / 100).toFixed(2).replace('.', ',')
  const solde = (d: string, c: number) => `${fr(d)};SOLDE AU ${fr(d)};${c < 0 ? eur(c) : ''};${c >= 0 ? eur(c) : ''}`
  return ['Date;Libellé;Débit;Crédit', solde(du, ouverture),
    ...ops.map((x) => `${fr(x.date)};${x.libelle};${x.montant < 0 ? eur(Math.round(x.montant * 100)) : ''};${x.montant > 0 ? eur(Math.round(x.montant * 100)) : ''}`),
    solde(au, cloture)].join('\r\n') + '\r\n'
}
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

