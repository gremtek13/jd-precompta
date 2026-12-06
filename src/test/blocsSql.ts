// LES LECTEURS DU TEXTE SQL DES MIGRATIONS QUE PARTAGENT LES RELEVÉS DES RÈGLES POSÉES SOUS CONDITION.
//
// Une migration préparée pose sur ses tables ce qu'une AUTRE migration préparée posera sur les tables présentes en
// s'appliquant — la porte d'accès devant les gardes (porteDevantLesGardes.test.ts), la policy restrictive de la double
// authentification exigée (deuxFacteursDesTablesNeuves.test.ts) : un bloc `do` teste que la fonction de l'autre est en
// base, puis pose sur les tables qu'il nomme. Les deux relevés lisent ces blocs ici, une fois : deux lectures du même bloc
// qui divergeraient le feraient en silence.

/** Le texte sans ses commentaires `--`, jusqu'à la fin de leur ligne. */
export const sansCommentaires = (sql: string): string => sql.replace(/--[^\n]*/g, '')

/** Les blancs, retours à la ligne compris, ramenés à une espace. */
export const espaces = (s: string): string => s.replace(/\s+/g, ' ').trim()

/** Chaque bloc `do $balise$ … $balise$` d'un texte : sa position dans ce texte, et son corps. */
export function blocsDo(texte: string): { debut: number; fin: number; corps: string }[] {
  return [...texte.matchAll(/\bdo\s+\$(\w*)\$([\s\S]*?)\$\1\$/gi)].map((m) => ({ debut: m.index, fin: m.index + m[0].length, corps: m[2] }))
}

/** Les noms entre apostrophes des listes `array[…]` d'un texte. */
export function nomsDesListes(texte: string): string[] {
  return [...texte.matchAll(/array\[([^\]]*)\]/g)].flatMap((t) => [...t[1].matchAll(/'(\w+)'/g)].map((l) => l[1]))
}

/**
 * Deux littéraux consécutifs réunis en un, comme SQL les lit : `'a' || 'b'`, et `'a'` suivi de `'b'` à la ligne (deux
 * constantes séparées par un retour à la ligne se concatènent : PostgreSQL, « Lexical Structure », String Constants).
 * Un même texte s'écrit ainsi d'une ligne ou de deux, et le relevé le reconnaît sous ses trois formes.
 */
export function litterauxReunis(sql: string): string {
  return sql.replace(/'\s*\|\|\s*'/g, '').replace(/'[ \t]*\r?\n\s*'/g, '')
}

// LE TEXTE EN MORCEAUX ET EN INSTRUCTIONS : le découpage hors des littéraux, des identifiants et des corps que partagent le
// relevé des créations dans les blocs (creationsDansLesBlocs.test.ts) et celui des dépendances entre préparées
// (retoursDesPreparees.test.ts) — un seul découpage, que deux copies feraient diverger en silence.

export type Morceau = { genre: 'code' | 'litteral' | 'corps'; texte: string }

/**
 * Le texte en morceaux : du code (les identifiants entre guillemets compris), un littéral `'…'` (son contenu, `''` gardé), un
 * corps `$balise$ … $balise$` (son contenu). Les commentaires (`--` jusqu'à la fin de la ligne, `/* … *\/`) se retirent hors
 * des littéraux et des corps — un corps se relit à part, ses commentaires avec lui.
 */
export function morceaux(sql: string): Morceau[] {
  const res: Morceau[] = []
  let code = ''
  const pousser = () => {
    if (code) res.push({ genre: 'code', texte: code })
    code = ''
  }
  let i = 0
  while (i < sql.length) {
    const c = sql[i]
    if (c === '-' && sql[i + 1] === '-') {
      const fin = sql.indexOf('\n', i)
      i = fin < 0 ? sql.length : fin
      continue
    }
    if (c === '/' && sql[i + 1] === '*') {
      const fin = sql.indexOf('*/', i + 2)
      if (fin < 0) throw new Error('commentaire /* jamais refermé')
      code += ' '
      i = fin + 2
      continue
    }
    if (c === '"') {
      const fin = sql.indexOf('"', i + 1)
      if (fin < 0) throw new Error('identifiant " jamais refermé')
      code += sql.slice(i, fin + 1)
      i = fin + 1
      continue
    }
    if (c === "'") {
      // Une chaîne E'…' (E seul devant la quote) lit ses barres obliques inverses.
      const echappee = /(^|[^\w])[eE]$/.test(code)
      let j = i + 1
      for (;;) {
        if (j >= sql.length) throw new Error('littéral jamais refermé')
        if (echappee && sql[j] === '\\') { j += 2; continue }
        if (sql[j] === "'") {
          if (sql[j + 1] === "'") { j += 2; continue }
          break
        }
        j++
      }
      pousser()
      res.push({ genre: 'litteral', texte: sql.slice(i + 1, j) })
      i = j + 1
      continue
    }
    if (c === '$') {
      const balise = /^\$(?:[A-Za-z_]\w*)?\$/.exec(sql.slice(i))
      if (balise) {
        const fin = sql.indexOf(balise[0], i + balise[0].length)
        if (fin < 0) throw new Error(`corps ${balise[0]} jamais refermé`)
        pousser()
        res.push({ genre: 'corps', texte: sql.slice(i + balise[0].length, fin) })
        i = fin + balise[0].length
        continue
      }
    }
    code += c
    i++
  }
  pousser()
  return res
}

/** Les instructions de premier niveau : leurs morceaux, découpés sur les `;` du code. */
export function instructions(sql: string): Morceau[][] {
  const res: Morceau[][] = []
  let courante: Morceau[] = []
  for (const m of morceaux(sql)) {
    if (m.genre !== 'code') { courante.push(m); continue }
    const parts = m.texte.split(';')
    parts.forEach((p, k) => {
      if (p) courante.push({ genre: 'code', texte: p })
      if (k < parts.length - 1) { res.push(courante); courante = [] }
    })
  }
  res.push(courante)
  return res.filter((ins) => ins.some((m) => m.genre !== 'code' || m.texte.trim() !== ''))
}
