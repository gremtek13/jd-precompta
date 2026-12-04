import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// UN RANG DU CATALOGUE DES RÔLES N'EST POSÉ QU'UNE FOIS (`roles_comptables.ordre` est unique, `role` sa clé). Deux migrations
// préparées qui posent le même rang ne se collent pas l'une après l'autre : la seconde se refuse. Le banc en chaîne l'a trouvé le
// 04/12/2026 (SORTIE3, la n° 30, d'abord aux rangs 360 à 380, déjà ceux d'INV2) ; ce scanner le voit avant lui, sans base. Il part
// de TOUT insert du catalogue de l'export (la base) et des préparées — pas de leurs retours, qui rendent ce qu'ils ont retiré. Une
// forme qu'il ne lit pas est une faute ; un plancher dit qu'il n'est pas aveugle.

interface Fichier { fichier: string; texte: string }
interface Rang { fichier: string; role: string; ordre: number }

const racine = new URL('../../', import.meta.url)
const sql = (dossier: string): Fichier[] =>
  readdirSync(new URL(dossier, racine)).filter((f) => f.endsWith('.sql')).sort()
    .map((f) => ({ fichier: `${dossier}${f}`, texte: readFileSync(new URL(`${dossier}${f}`, racine), 'utf8') }))

const INSERT = /insert\s+into\s+(?:public\.)?roles_comptables\b/gi
const ENTETE = /^\s*\(([^)]*)\)\s*values\s*/i

/** Les tuples d'une liste `values (…), (…)`, champ par champ : les parenthèses et les crochets (`array['656', '666']`) comptés hors
 *  des chaînes, l'apostrophe doublée lue. */
function tuplesDe(texte: string, debut: number): string[][] | null {
  const tuples: string[][] = []
  let i = debut
  for (;;) {
    while (/\s/.test(texte[i] ?? '')) i++
    if (texte[i] !== '(') return null
    const champs: string[] = []
    let profondeur = 0
    let crochets = 0
    let champ = ''
    let chaine = false
    let ferme = false
    for (; i < texte.length; i++) {
      const c = texte[i]
      if (chaine) {
        champ += c
        if (c === "'") {
          if (texte[i + 1] === "'") { champ += "'"; i++ } else chaine = false
        }
        continue
      }
      if (c === "'") { chaine = true; champ += c; continue }
      if (c === '(' && ++profondeur === 1) continue
      if (c === ')' && --profondeur === 0) { champs.push(champ.trim()); i++; ferme = true; break }
      if (c === '[') crochets++
      if (c === ']') crochets--
      if (c === ',' && profondeur === 1 && crochets === 0) { champs.push(champ.trim()); champ = ''; continue }
      champ += c
    }
    if (!ferme) return null
    tuples.push(champs)
    while (/\s/.test(texte[i] ?? '')) i++
    if (texte[i] !== ',') return tuples
    i++
  }
}

function lire(fichiers: readonly Fichier[]) {
  const rangs: Rang[] = []
  const fautes: string[] = []
  for (const { fichier, texte: brut } of fichiers) {
    const texte = brut.replace(/--[^\n]*/g, '')
    for (const m of texte.matchAll(INSERT)) {
      const reste = texte.slice((m.index ?? 0) + m[0].length)
      const entete = ENTETE.exec(reste)
      const colonnes = entete ? entete[1].split(',').map((c) => c.trim()) : []
      const tuples = entete ? tuplesDe(reste, entete[0].length) : null
      const iRole = colonnes.indexOf('role')
      const iOrdre = colonnes.indexOf('ordre')
      if (!tuples || iRole < 0 || iOrdre < 0) { fautes.push(`${fichier} : un insert du catalogue qu'on ne lit pas`); continue }
      for (const t of tuples) {
        if (t.length !== colonnes.length || !/^\d+$/.test(t[iOrdre]) || !/^'[a-z0-9_]+'$/.test(t[iRole])) {
          fautes.push(`${fichier} : ${t.join(', ')}`)
          continue
        }
        rangs.push({ fichier, role: t[iRole].slice(1, -1), ordre: Number(t[iOrdre]) })
      }
    }
  }
  const parOrdre = new Map<number, Set<string>>()
  const parRole = new Map<string, Set<string>>()
  for (const r of rangs) {
    parOrdre.set(r.ordre, (parOrdre.get(r.ordre) ?? new Set<string>()).add(r.role))
    parRole.set(r.role, (parRole.get(r.role) ?? new Set<string>()).add(r.fichier))
  }
  const heurts = [
    ...[...parOrdre].filter(([, s]) => s.size > 1).map(([o, s]) => `rang ${o} : ${[...s].sort().join(', ')}`),
    ...[...parRole].filter(([, s]) => s.size > 1).map(([r, s]) => `rôle ${r} : ${[...s].join(', ')}`),
  ]
  return { rangs, fautes, heurts, fichiers: new Set(rangs.map((r) => r.fichier)).size }
}

const TOUT = [...sql('supabase/schema/'), ...sql('supabase/preparees/')]

describe('le catalogue des rôles', () => {
  it('aucun rang ni rôle n’est posé deux fois, dans l’export et les migrations préparées', () => {
    const { rangs, fautes, heurts, fichiers } = lire(TOUT)
    expect(fautes).toEqual([])
    expect(heurts).toEqual([])
    // Le plancher : les cinq migrations de l'export et les cinq préparées qui posent des rôles, soixante-sept rangs au 04/12/2026.
    expect(fichiers).toBeGreaterThanOrEqual(10)
    expect(rangs.length).toBeGreaterThanOrEqual(60)
  })

  it('le défaut planté : la n° 30 à ses rangs d’abord choisis (360 à 380) heurte INV2', () => {
    const plante = TOUT.map((f) => f.fichier.endsWith('20261205000000_ecritures_des_sorties.sql')
      ? { ...f, texte: f.texte.replace(', null, 700)', ', null, 360)').replace(', null, 710)', ', null, 370)').replace(', null, 720);', ', null, 380);') }
      : f)
    expect(plante.some((f, i) => f.texte !== TOUT[i].texte)).toBe(true)
    expect(lire(plante).heurts).toEqual(expect.arrayContaining(['rang 360 : charges_constatees_avance, valeur_des_immobilisations_cedees']))
  })

  it('une forme qu’il ne lit pas est une faute ; un commentaire ne compte pas', () => {
    expect(lire([{ fichier: 'x.sql', texte: 'insert into public.roles_comptables select * from ailleurs;' }]).fautes).toHaveLength(1)
    expect(lire([{ fichier: 'x.sql', texte: "-- insert into public.roles_comptables select\nselect 1;" }]).fautes).toEqual([])
    expect(lire([{ fichier: 'x.sql', texte: "insert into roles_comptables (role, ordre) values ('a_b', 1), ('c''d', 2);" }]).fautes).toHaveLength(1)
    const deuxRacines = lire([{ fichier: 'x.sql', texte: "insert into roles_comptables (role, racines, ordre) values ('a_b', array['656', '666'], 340);" }])
    expect([deuxRacines.fautes, deuxRacines.rangs.map((r) => `${r.role} ${r.ordre}`)]).toEqual([[], ['a_b 340']])
  })
})
