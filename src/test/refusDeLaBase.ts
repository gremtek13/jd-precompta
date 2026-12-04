import { finDuCorps } from './schema'
import { sansCommentaires } from './blocsSql'

// LA DÉTECTION DES REFUS DE LA BASE QUI TUTOIENT (VOUV-Q1) : partagée par registreDesRefusDeLaBase.test.ts (l'export
// `supabase/schema/`) et registreDesRefusDesPreparees.test.ts (`supabase/preparees/`), jamais écrite deux fois.

export const TUTOIEMENT = /(?<![\p{L}\p{N}_])(?:tu|toi|ton|ta|tes|te)(?![\p{L}\p{N}_])|(?<![\p{L}\p{N}_])t['’]/giu
const VERBES =
  'annule|choisis|réunis|saisis(?= d\'abord)|remets|remplace|défais|retire|relis|change|enregistre|corrige|établis|dis|décoche|déclare|' +
  'demande|précise|vérifie|ajoute|indique|fournis|supprime|coche|rattache|détache|utilise|reprends|complète|crée|ouvre|valide|modifie|' +
  'efface|mets|pose|sépare|réduis|rends|dépose|rapproche|associe|affecte|reclasse|fais|confirme|écris|donne|laisse|rétablis|redis|' +
  'attends|contacte|essaie|recharge|ressaisis|rouvre|passe|reviens|regarde|rectifie|décompose|ventile|recalcule'
export const IMPERATIFS = new RegExp(
  `(?:^|: |, | ou | puis | et |; |\\. |— |\\()(?:${VERBES})(?![\\p{L}\\p{N}_])|` +
    '(?<![\\p{L}\\p{N}_])\\p{L}+(?<!ez)(?<!ons)-(?:le|la|les|lui|en|y|moi)(?![\\p{L}\\p{N}_])',
  'giu',
)
// Un libellé que l'écran ne dit plus ainsi (LIB-Q2, LIB-Q3, LIB-Q6, `grep -n "LIB-Q" HISTORIQUE.md`).
export const RENOMMES = /virement personnel|\(BNC, 2035\)|(?<![\p{L}\p{N}_])ignor(?:er|é|ée|és|ées)(?![\p{L}\p{N}_])/giu

export interface Definition { cle: string; fonction: string; fichier: string; texte: string }
export interface Trouvaille { fonction: string; texte: string; chaine: string }
export interface Exception { fonction: string; extrait: string; nombre: number; raison: string }

const parenthese = (t: string, i: number): number => {
  let p = 0
  for (let k = i; k < t.length; k++) {
    if (t[k] === '(') p++
    else if (t[k] === ')' && --p === 0) return k
  }
  return -1
}
const arite = (args: string): number => {
  if (args.trim() === '') return 0
  let p = 0
  let n = 1
  for (const c of args) {
    if (c === '(') p++
    else if (c === ')') p--
    else if (c === ',' && p === 0) n++
  }
  return n
}

// La dernière définition VIVANTE de chaque fonction de `public`, par nom et nombre de paramètres, dans l'ordre où les
// fichiers de l'export s'appliquent (`fichiersDuSchema`, comme `derniereDefinitionSql`).
export function dernieresDefinitions(fichiers: readonly { chemin: string; texte: string }[]): Definition[] {
  const vivantes = new Map<string, Definition>()
  for (const { chemin, texte } of fichiers) {
    const evenements: { i: number; creation: boolean; nom: string; n: number; fin: number }[] = []
    for (const m of texte.matchAll(/create\s+(?:or\s+replace\s+)?function\s+public\.(\w+)\(/gi)) {
      const ouvrante = m.index! + m[0].length - 1
      evenements.push({ i: m.index!, creation: true, nom: m[1], n: arite(texte.slice(ouvrante + 1, parenthese(texte, ouvrante))), fin: finDuCorps(texte, m.index!, m[1]) })
    }
    for (const m of texte.matchAll(/drop\s+function\s+(?:if\s+exists\s+)?public\.(\w+)\(/gi)) {
      const ouvrante = m.index! + m[0].length - 1
      evenements.push({ i: m.index!, creation: false, nom: m[1], n: arite(texte.slice(ouvrante + 1, parenthese(texte, ouvrante))), fin: 0 })
    }
    evenements.sort((a, b) => a.i - b.i)
    for (const e of evenements) {
      const cle = `${e.nom}/${e.n}`
      if (e.creation) vivantes.set(cle, { cle, fonction: e.nom, fichier: chemin, texte: texte.slice(e.i, e.fin) })
      else vivantes.delete(cle)
    }
  }
  return [...vivantes.values()]
}

// Chaque littéral de plus de trois mots d'une définition, commentaires retirés, l'apostrophe doublée de SQL rendue simple.
export function litteraux(definition: string): string[] {
  return [...sansCommentaires(definition).matchAll(/'((?:[^']|'')*)'/g)]
    .map((m) => m[1].replace(/''/g, "'"))
    .filter((t) => /\S+\s+\S+\s+\S+\s+\S+/.test(t))
}

export function lire(definitions: readonly Definition[], motifs: readonly RegExp[]): Trouvaille[] {
  const trouvees: Trouvaille[] = []
  for (const d of definitions) {
    for (const chaine of litteraux(d.texte)) {
      for (const motif of motifs) {
        const m = [...chaine.matchAll(motif)][0]
        if (m) { trouvees.push({ fonction: d.fonction, texte: m[0], chaine }); break }
      }
    }
  }
  return trouvees
}

// Un littéral par trouvaille (il compte une fois, quel que soit le nombre de ses pronoms). Rangé sous la PREMIÈRE exception
// de sa fonction dont l'extrait est dans sa chaîne ; le reste est une faute ; chaque exception garde son nombre exact.
export function juger(trouvees: readonly Trouvaille[], exceptions: readonly Exception[]): string[] {
  const fautes: string[] = []
  const compte = new Map<Exception, number>()
  for (const t of trouvees) {
    const e = exceptions.find((x) => x.fonction === t.fonction && t.chaine.includes(x.extrait))
    if (e === undefined) fautes.push(`${t.fonction} : « ${t.texte} » dans « ${t.chaine.replace(/\s+/g, ' ').slice(0, 90)} »`)
    else compte.set(e, (compte.get(e) ?? 0) + 1)
  }
  for (const e of exceptions) {
    const reel = compte.get(e) ?? 0
    if (reel === 0) fautes.push(`${e.fonction} « ${e.extrait} » : exception de ${e.nombre} qui ne s'applique plus — la retirer`)
    else if (reel !== e.nombre) fautes.push(`${e.fonction} « ${e.extrait} » : ${reel} occurrences, ${e.nombre} permises`)
  }
  return fautes
}

