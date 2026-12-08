// LA BATTERIE DES LIGNES REMISÉES, JUGÉE PAR LA BASE (RL1, 08/12/2026 ; migration PRÉPARÉE n° 42, `remises_des_lignes`,
// docs/conceptions/68-remise-par-ligne.md).
//
// src/lib/remiseParLigneBatterie.test.ts fige l'empreinte des centimes que `centimes_ligne_remisee` a rendus sur les lignes que
// tire src/test/batterieDesRemises.ts, et exige que `centimesDeLaLigneRemisee` (src/lib/remiseParLigne.ts) rende exactement les
// mêmes. Ce script en est la moitié « base » : il envoie chaque ligne à la fonction, sous l'écriture décimale que JSON lui
// donnerait, dans UNE transaction ANNULÉE, puis confronte ses réponses à celles du module, ligne par ligne, et rend l'empreinte
// des deux. Il juge aussi que chaque ligne SANS remise rend la réponse de `centimes_ligne_facture` (le calcul d'hier). Il n'écrit
// rien qui reste (une table temporaire, dans la transaction annulée), et ne lit que des fonctions immuables : il se joue sur une
// réplique munie de la préparée. Sans elle, il le dit et rend 2.
//
//   node supabase/essais/batterieDesRemises.mjs --hote /var/run/postgresql --port 5432 --base replique
//
// Node 22 exécute le TypeScript du dépôt tel quel, types effacés ; un crochet de résolution ajoute l'extension `.ts` aux
// imports relatifs, que le dépôt écrit sans elle (celui de batterieDesLignes.mjs).
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { register } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'

async function resolve(specifier, context, next) {
  if (/^\.\.?\//.test(specifier) && !/\.[cm]?[jt]sx?$/.test(specifier)) {
    try {
      return await next(`${specifier}.ts`, context)
    } catch {
      // Un module qui n'est pas du TypeScript du dépôt : la résolution ordinaire.
    }
  }
  return next(specifier, context)
}
register(`data:text/javascript,${encodeURIComponent(`export ${resolve}`)}`)

const { values: options } = parseArgs({
  options: { hote: { type: 'string' }, port: { type: 'string' }, base: { type: 'string' }, utilisateur: { type: 'string' } },
})
if (!options.hote || !options.port || !options.base) {
  console.error('Usage : node supabase/essais/batterieDesRemises.mjs --hote <socket ou hôte> --port <port> --base <base> [--utilisateur postgres]')
  process.exit(2)
}
const connexion = ['-h', options.hote, '-p', options.port, '-U', options.utilisateur ?? 'postgres', '-d', options.base]

const DEPOT = new URL('../../', import.meta.url)
const { GRAINE_DES_REMISES, NOMBRE_DE_LIGNES_REMISEES, lignesRemiseesTirees } = await import(new URL('src/test/batterieDesRemises.ts', DEPOT).href)
const { centimesDeLaLigneRemisee } = await import(new URL('src/lib/remiseParLigne.ts', DEPOT).href)

function psql(texte) {
  const travail = mkdtempSync(join(tmpdir(), 'remises-'))
  try {
    writeFileSync(join(travail, 'remises.sql'), texte)
    const r = spawnSync('psql', ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', ...connexion, '-f', join(travail, 'remises.sql')],
      { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    if (r.status !== 0) {
      console.error(`✗ psql a échoué :\n${(r.stderr || r.stdout || '').slice(-4000)}`)
      process.exit(1)
    }
    return r.stdout
  } finally {
    rmSync(travail, { recursive: true, force: true })
  }
}

// 0. La préparée est-elle en base ?
const temoin = psql("select coalesce(to_regprocedure('public.centimes_ligne_remisee(numeric, numeric, numeric, boolean, bigint)')::text, '');\n").trim()
if (!temoin) {
  console.log('la préparée remises_des_lignes n’est pas en base : rien à juger')
  process.exit(2)
}

// 1. Les lignes, et ce que le module en rend, en centimes.
const lignes = lignesRemiseesTirees(GRAINE_DES_REMISES, NOMBRE_DE_LIGNES_REMISEES)
const module = lignes.map((l) => {
  const c = centimesDeLaLigneRemisee(l.quantite, l.prix, l.taux, l.avoir, l.remise)
  return `${c.ht}/${c.tva}`
})

// 2. Les mêmes lignes jugées par la base : chaque nombre sous son écriture décimale la plus courte (`String`), celle que JSON
// envoie ; et, pour une ligne sans remise, la réponse de `centimes_ligne_facture` à côté.
const sql = ['begin;', 'create temp table lignes (n int primary key, q numeric not null, p numeric not null, t numeric not null, a boolean not null, r bigint) on commit drop;']
for (let i = 0; i < lignes.length; i += 1000) {
  sql.push(`insert into lignes values ${lignes.slice(i, i + 1000).map((l, k) => `(${i + k}, ${l.quantite}, ${l.prix}, ${l.taux}, ${l.avoir}, ${l.remise ?? 'null'})`).join(',\n')};`)
}
sql.push("select n || chr(9) || c.ht_centimes || '/' || c.tva_centimes || chr(9) || "
  + "case when r is null then (select h.ht_centimes || '/' || h.tva_centimes from public.centimes_ligne_facture(q, p, t, a) h) else '' end "
  + 'from lignes, lateral public.centimes_ligne_remisee(q, p, t, a, r) c order by n;')
sql.push('rollback;')
const base = new Array(lignes.length)
const hier = new Array(lignes.length)
for (const ligne of psql(`${sql.join('\n')}\n`).split('\n')) {
  const [n, rendu, avant] = ligne.split('\t')
  if (rendu === undefined) continue
  base[Number(n)] = rendu
  hier[Number(n)] = avant
}
if (base.some((b) => b === undefined)) {
  console.error(`✗ ${base.filter((b) => b !== undefined).length} réponses de la base pour ${lignes.length} lignes.`)
  process.exit(1)
}

// 3. La confrontation, ligne par ligne.
const empreinte = (sorties) => createHash('md5').update(sorties.join(',')).digest('hex')
const ecarts = base.map((b, n) => (b === module[n] ? null : n)).filter((n) => n !== null)
const sansRemise = lignes.map((l, n) => (l.remise === null ? n : null)).filter((n) => n !== null)
const ecartsDHier = sansRemise.filter((n) => hier[n] !== base[n])
console.log(`${lignes.length} lignes (graine ${GRAINE_DES_REMISES}), ${ecarts.length} écart(s) entre la base et le module`)
console.log(`${sansRemise.length} lignes sans remise, ${ecartsDHier.length} écart(s) avec centimes_ligne_facture`)
for (const n of ecarts.slice(0, 20)) {
  const l = lignes[n]
  console.log(`  #${n} ${l.quantite} × ${l.prix} à ${l.taux} %${l.avoir ? ' (avoir)' : ''}, remise ${l.remise} — base ${base[n]}, module ${module[n]}`)
}
console.log(`empreinte base   : ${empreinte(base)}`)
console.log(`empreinte module : ${empreinte(module)}`)
process.exit(ecarts.length === 0 && ecartsDHier.length === 0 ? 0 : 1)
