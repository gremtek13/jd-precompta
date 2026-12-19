// LE DOSSIER DE DÉMONSTRATION SERVI AU BANC DE CAPTURE (02/12/2026) — lit, sur une RÉPLIQUE où `demonstration.sql` a été collé (la
// façon de preuve.mts, étapes 0 et 1), les lignes du dossier « Démonstration » telles que la base les tient, et les écrit en JSON dans
// `outils/captures/sorties/demonstration.json` (hors du dépôt : `sorties/` est ignoré). Le levier `banc-demonstration` du faux
// Supabase les sert (outils/captures/demonstrationDuBanc.ts), et `outils/captures/demonstration.mjs` joue DEROULE.md à l'écran.
//
//     node outils/demonstration/versLeBanc.mjs "postgresql://postgres@localhost/mere?host=<socket>&port=<port>"
//
// Rien n'est écrit en base. Les identifiants que la réplique a tirés pour le chef et le cabinet sont rendus à part (`_banc`) :
// le chargeur les remplace par le compte et le cabinet du banc. Refuse une base `postgres`.
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'

const adresse = process.argv[2]
if (!adresse) throw new Error('Donnez l’adresse d’une réplique où le script de démonstration est collé.')
const base = new URL(adresse).pathname.replace(/^\//, '')
if (base === '' || base === 'postgres') throw new Error(`Base « ${base} » refusée : l'outil ne lit qu'une réplique.`)

const DOSSIER = 'de300000-0000-4000-8000-000000003025'
// Les tables d'un dossier que le script remplit (relevé le 02/12/2026 sur la réplique à 277 : toute table de `public` qui porte un
// `dossier_id` et une ligne du dossier). Une table neuve que le script remplirait se lit ici : l'outil compte, et refuse, ce qu'il
// n'emporte pas. Le 02/12/2026 (DEMO2-Q3 et DEMO2-Q9) : la clôture de 2025, le début d'activité, les paramètres des cotisations et le
// volet social de 2026, que l'écran Cotisations lit pour montrer l'estimation.
const TABLES = [
  'a_nouveaux', 'comptes_bancaires', 'controles_releves_bancaires', 'cotisations_declarees', 'debuts_d_activite', 'ecritures_brouillon', 'emprunts',
  'encaissements_factures', 'encaissements_factures_taux', 'exercices_clotures', 'exercices_valides', 'facture_numerotation', 'factures_emises',
  'immobilisations', 'imports_assurance_maladie', 'lignes_bancaires', 'operations_caisse', 'paiements_assurance_maladie',
  'paiements_assurance_maladie_mouvements', 'parametres_des_cotisations', 'pieces', 'seuils_du_chiffre_d_affaires', 'soldes_reportes',
  'vehicules', 'volet_social_pamc',
  // DEMO3 (04/12/2026) : l'entreprise cliente, ses devis et la facture tirée du devis accepté.
  'contacts', 'contacts_numerotation', 'devis', 'devis_factures', 'devis_numerotation',
  // DEMO-1210G (10/12/2026) : la mise au rebut de la table reprise, en 2026.
  'sorties_d_immobilisations',
]

// Les tables lues à part, plus bas : les catégories (les communes, et depuis DEMO-VRAI, 19/12/2026, celle de la CFE, du dossier)
// et les natures d'immobilisation.
const LUES_A_PART = ['categories', 'natures_immobilisation']

function requete(sql) {
  const r = spawnSync('psql', [adresse, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8', maxBuffer: 1 << 30 })
  if (r.status !== 0) throw new Error(`Requête refusée : ${r.stderr}`)
  return r.stdout.trim()
}

const oubliees = requete(`do $$ declare r record; n bigint; l text := ''; begin
  for r in select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'dossier_id' and not a.attisdropped
    where s.nspname = 'public' and c.relkind = 'r' and c.relname <> all (array[${[...TABLES, ...LUES_A_PART].map((t) => `'${t}'`).join(',')}]) order by 1 loop
    execute format('select count(*) from public.%I where dossier_id = %L', r.relname, '${DOSSIER}') into n;
    if n > 0 then l := l || r.relname || ' '; end if;
  end loop;
  perform set_config('demo.oubliees', l, false);
end $$; select current_setting('demo.oubliees')`)
if (oubliees !== '') throw new Error(`Des tables du dossier que l'outil n'emporte pas : ${oubliees}`)

const champs = TABLES.map((t) => `'${t}', (select coalesce(json_agg(x order by x), '[]') from public.${t} x where dossier_id = '${DOSSIER}')`)
const lu = JSON.parse(requete(`select json_build_object(${champs.join(', ')},
  'dossiers', (select coalesce(json_agg(x), '[]') from public.dossiers x where id = '${DOSSIER}'),
  'facture_lignes', (select coalesce(json_agg(x order by x), '[]') from public.facture_lignes x join public.factures_emises f on f.id = x.facture_id where f.dossier_id = '${DOSSIER}'),
  'categories', (select coalesce(json_agg(x order by x.code), '[]') from public.categories x where dossier_id is null or dossier_id = '${DOSSIER}'),
  'natures_immobilisation', (select coalesce(json_agg(x order by x.libelle), '[]') from public.natures_immobilisation x where dossier_id is null or dossier_id = '${DOSSIER}'),
  '_banc', json_build_object(
    'cabinet', (select cabinet_id from public.dossiers where id = '${DOSSIER}'),
    'chef', (select a.user_id from public.cabinet_admins a join public.dossiers d on d.cabinet_id = a.cabinet_id where d.id = '${DOSSIER}' and a.role = 'comptable_en_chef' limit 1)))`))
if (lu.dossiers.length !== 1) throw new Error('Le dossier « Démonstration » n’est pas sur cette réplique : collez d’abord demonstration.sql.')

const sortie = new URL('../captures/sorties/', import.meta.url).pathname
mkdirSync(sortie, { recursive: true })
writeFileSync(`${sortie}demonstration.json`, JSON.stringify(lu))
console.log(`${sortie}demonstration.json : ${Object.entries(lu).filter(([k]) => k !== '_banc').map(([k, v]) => `${k} ${v.length}`).join(', ')}`)
