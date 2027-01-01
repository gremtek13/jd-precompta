import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// UN ESSAI DE LA BASE TIRE SES DATES DU JOUR DE PARIS : IL NE COMPARE JAMAIS L'HORLOGE À UNE ANNÉE, NI À UNE DATE, EN DUR.
//
// Le 01/01/2027, cinq essais (caisse.sql, caisseSuppression.sql, cotisationPersonnelle.sql, piecesHorsDeFrance.sql,
// retraitPaiementPersonnel.sql) se sont dits impossibles par leur propre garde — `extract(year from (now() at time zone
// 'Europe/Paris'))::int <> 2026` : « l'année n'est plus 2026 : les dates de l'essai sont à avancer ». Leurs dates restent
// écrites dans leurs années de référence et se jouent DÉCALÉES sur l'année qui précède celle du jour à Paris
// (`annee_de_l_essai`) : un exercice entièrement passé quel que soit le jour — HISTORIQUE.md, « 01/01/2027 — CINQ ESSAIS SE
// JOUENT À TOUTE DATE : L'ANNÉE DE L'ESSAI ». Ce contrôle empêche qu'un essai neuf reprenne la garde.
//
// CE QU'IL LIT : TOUS les fichiers `supabase/essais/*.sql`, commentaires `--` retirés. Il juge l'EXPRESSION, jamais la ligne :
//   • L'ANNÉE DU JOUR : `extract(year from …)`, `date_part('year', …)` ou `to_char(…, 'YYYY')` dont l'argument lit l'horloge
//     (now(), current_date, current_timestamp, localtimestamp, clock_timestamp(), statement_timestamp(),
//     transaction_timestamp()) ; comparée à une année en dur, c'est une FAUTE — l'essai cesse de se jouer un jour —, sauf
//     une BORNE BASSE, qui ne casse jamais plus tard et se compte à part : dans la condition d'une garde (`if … then raise`),
//     l'horloge AVANT l'année (`< 2026`, `<= 2026`, ou `2026 >` l'horloge à droite : « impossible avant 2026 ») ; ailleurs,
//     l'horloge APRÈS elle. L'égalité, la différence et `between` sont toujours des fautes. Sans comparaison à une année en
//     dur (une année dérivée, `… - 1`, une date composée), c'est une DÉRIVATION, comptée ;
//   • LA DATE DU JOUR : l'horloge (hors d'une année du jour), son fuseau et ses conversions, comparée à une date en dur
//     (`date '2026-10-11'`, `'2026-10-11'`), de même : une FAUTE, sauf une borne basse ;
//   • L'ANNÉE DE L'ESSAI : un fichier qui la déclare la tire du jour à Paris, moins un an ; la liste de ces fichiers est
//     FERMÉE, au nombre près : ceux qui décalent leurs années de référence dans chaque étape (`ANNEE_DE_L_ESSAI`), et ceux
//     qui n'en écrivent aucune (`ANNEE_DE_L_ESSAI_SANS_DECALAGE`) ;
//   • UNE DATE COMPOSÉE DE L'ANNÉE DU JOUR (revu le 01/01/2027 : trois essais dataient leurs lignes du 15 janvier de l'année du
//     jour, une date À VENIR du 1er au 14 janvier, que la base accepte parce qu'elle ne contrôle pas la date de ces lignes) :
//     l'année du jour, décalée ou non de `± k` ans, premier argument de `make_date`, `make_timestamp` ou `make_timestamptz`,
//     ou suivie de `|| '-MM-JJ'`, directement ou par une variable qu'elle initialise (`annee constant integer := …;`, de
//     premier niveau : une variable tirée d'une autre n'est pas suivie). Une année passée (`- k`) ou toujours à venir
//     (`+ k`) ne dépend pas du jour ; l'année du jour elle-même, au mois et au jour écrits, est une DATE À VENIR une partie
//     de l'année — une faute —, sauf le 1er janvier, ou un jour que l'année du jour tirée de l'horloge moins N jours
//     (`extract(year from current_date - 15)`) ne dépasse jamais (le quantième au plus N + 1, compté en année bissextile).
//     Un mois ou un jour qui ne sont pas écrits, ou l'horloge décalée autrement que de `- N`, est une forme qu'il ne lit
//     pas : une faute. Deux dates à venir lues, et nommées (`DATES_A_VENIR_LUES`) : le 31 décembre de l'exercice en cours,
//     date à laquelle l'application écrit une dotation, que `dotations.sql` et `forfaitKilometrique.sql` COMPARENT à ce
//     qu'elle a écrit, sans rien écrire à cette date eux-mêmes.
//   • LE DÉCALAGE DES ANNÉES DE RÉFÉRENCE (revu le 01/01/2027, R3-decalage) : dans un fichier qui décale, la boucle remplace
//     dans les champs 2, 4 et 6 de chaque étape TOUT nombre de 2024 à 2026 entouré de non-chiffres, montant compris. Une
//     expression régulière ne distingue pas une année nue d'un montant nu : le contrôle garde le décalage plutôt que de le
//     resserrer (`jugerLeDecalage`). Des étapes de six champs ; aucune de ces années hors des champs décalés ni hors des
//     étapes, sauf les trois de la mécanique ; un MONTANT de 2024 à 2026 (une partie décimale, un signe, « € ») est une
//     faute ; le reste se range — l'année d'une date (AAAA-MM-JJ, JJ/MM/AAAA), celle d'un numéro (F2026-0001, INV.2026.9) —
//     ou se compte, champ par champ, au nombre près (`ANNEES_NUES`) : une année nue de plus, un montant peut-être, vire
//     au rouge, et se regarde avant de se compter.
// Hors de ces deux dates nommées, aucune exception. Ce qu'il ne lit pas (un écart à l'horloge, une variable de second
// niveau) ne se juge qu'en rejouant l'essai sous une autre horloge (libfaketime, la méthode d'outils/repetition/veille.sh).
// UN PLANCHER sépare « zéro faute » d'« aveugle » (`PLANCHER_D_ESSAIS`, `PLANCHER_DE_DERIVATIONS`, `PLANCHER_DE_DATES_COMPOSEES`). Éprouvé par des défauts
// plantés (plus bas) et par mutation du contrôle.

const RACINE = new URL('../../', import.meta.url)
const DOSSIER = new URL('supabase/essais/', RACINE)

// Les fichiers qui déclarent l'année de l'essai, fermés au nombre près.
const ANNEE_DE_L_ESSAI = [
  'caisse.sql',
  'caisseSuppression.sql',
  'cotisationPersonnelle.sql',
  'piecesHorsDeFrance.sql',
  'retraitPaiementPersonnel.sql',
]
// Les fichiers qui la déclarent sans décaler aucune année : aucune date n'y est écrite en dur (revus le 01/01/2027).
const ANNEE_DE_L_ESSAI_SANS_DECALAGE = [
  'niPieceNiDocumentNeChangeDeDossier.sql',
  'pieceDUneEcritureLibreDansSonDossier.sql',
  'verrouDeLaPieceReglee.sql',
]
// Les dates à venir lues, au nombre près : le 31 décembre de l'année du jour, auquel l'application écrit la dotation de
// l'exercice en cours, que l'essai compare à ce qu'elle a écrit (`e.date = make_date(annee_courante, 12, 31)`).
const DATES_A_VENIR_LUES: Record<string, number> = { 'dotations.sql': 1, 'forfaitKilometrique.sql': 1 }
const PLANCHER_D_ESSAIS = 250
const PLANCHER_DE_DERIVATIONS = 30
const PLANCHER_DE_DATES_COMPOSEES = 15
// Les années nues des étapes décalées — ni l'année d'une date, ni celle d'un numéro —, par fichier, dans les champs 2, 4
// et 6, comptées le 01/01/2027 : des années (« L'exercice 2025 est validé », `valider_exercice('{V}', 2025, …)`). Un
// nombre qui change se regarde : une année se compte ici, un montant s'écrit autrement (un autre montant, `2000 + 25`).
const ANNEES_NUES: Record<string, [number, number, number]> = {
  'caisse.sql': [23, 15, 15],
  'caisseSuppression.sql': [0, 0, 0],
  'cotisationPersonnelle.sql': [13, 1, 8],
  'piecesHorsDeFrance.sql': [3, 1, 10],
  'retraitPaiementPersonnel.sql': [6, 1, 2],
}
const PLANCHER_DE_DATES_DECALEES = 1000

const HORLOGE =
  /\b(?:now\s*\(\s*\)|current_date|current_timestamp|localtimestamp|clock_timestamp\s*\(\s*\)|statement_timestamp\s*\(\s*\)|transaction_timestamp\s*\(\s*\))/i
const HORLOGES = new RegExp(HORLOGE.source, 'gi')
const ANNEE_DU_JOUR = /\b(?:extract\s*\(\s*year\s+from\b|date_part\s*\(\s*'year'\s*,|to_char\s*\()/gi
const OPERATEUR = String.raw`(=|<>|!=|<=|>=|<|>|between)`
// Après l'expression : les parenthèses qui la ferment, ses conversions, son fuseau, puis l'opérateur et l'année en dur.
const SUITE = String.raw`^(?:\s*at\s+time\s+zone\s+'[^']*')?(?:\s*\)|\s*::\s*\w+)*\s*`
const ANNEE_A_DROITE = new RegExp(SUITE + OPERATEUR + String.raw`\s*\(*\s*(?:'(\d{4})'|(\d{4}))(?![\d-])`, 'i')
const ANNEE_A_GAUCHE = new RegExp(String.raw`(?:'(\d{4})'|(?<![\w.'])(\d{4}))\s*` + OPERATEUR + String.raw`\s*\(*\s*$`, 'i')
const DATE_EN_DUR = String.raw`(?:date\s+|timestamp(?:tz)?\s+)?'(\d{4}-\d{2}-\d{2})[^']*'(?:\s*::\s*\w+)*`
const DATE_A_DROITE = new RegExp(SUITE + OPERATEUR + String.raw`\s*\(*\s*` + DATE_EN_DUR, 'i')
const DATE_A_GAUCHE = new RegExp(DATE_EN_DUR + String.raw`\s*` + OPERATEUR + String.raw`\s*\(*\s*$`, 'i')

const DECLARATION =
  /\bannee_de_l_essai\s+constant\s+integer\s*:=\s*extract\s*\(\s*year\s+from\s+\(\s*now\s*\(\s*\)\s+at\s+time\s+zone\s+'Europe\/Paris'\s*\)\s*\)\s*::\s*integer\s*-\s*1\s*;/g
const DECALAGE = "etape[champ] := regexp_replace(etape[champ], '(?<![0-9])' || reference || '(?![0-9])', (reference + decalage)::text, 'g');"

/** Le texte sans ses commentaires `--` (ce qui suit `--` hors d'une chaîne de la ligne), le nombre de lignes gardé. */
function sansCommentaires(texte: string): string {
  return texte
    .split('\n')
    .map((ligne) => {
      let dansChaine = false
      for (let i = 0; i < ligne.length; i++) {
        if (ligne[i] === "'") dansChaine = !dansChaine
        else if (!dansChaine && ligne[i] === '-' && ligne[i + 1] === '-') return ligne.slice(0, i)
      }
      return ligne
    })
    .join('\n')
}

/** L'indice de la parenthèse qui ferme celle qu'ouvre `ouvrante`, hors des chaînes entre apostrophes ; -1 sans elle. */
function fermante(texte: string, ouvrante: number): number {
  let profondeur = 0
  let dansChaine = false
  for (let i = ouvrante; i < texte.length; i++) {
    const c = texte[i]
    if (c === "'") dansChaine = !dansChaine
    else if (!dansChaine && c === '(') profondeur++
    else if (!dansChaine && c === ')' && --profondeur === 0) return i
  }
  return -1
}

export interface JugementDeLHorloge {
  fautes: string[]
  bornesBasses: string[]
  derivations: number
  /** Les dates composées de l'année du jour qui sont à venir une partie de l'année : des fautes, sauf `DATES_A_VENIR_LUES`. */
  datesAVenir: string[]
  /** Les dates composées de l'année du jour jugées : passées, ou toujours à venir, quel que soit le jour. */
  datesComposees: number
}

// Une date composée de l'année du jour. L'année, ses conversions et son décalage `± k` ; puis les mois et jour écrits de
// `make_*`, ou le `'-MM-JJ'` concaténé. Le décalage de l'horloge elle-même (`- N` jours) se lit dans l'argument de l'année.
const DECALAGE_D_ANNEE = String.raw`(?:\s*::\s*\w+|\s*\))*(?:\s*([+-])\s*(\d+))?(?:\s*::\s*\w+|\s*\))*`
const EN_ARGUMENTS = new RegExp('^' + DECALAGE_D_ANNEE + String.raw`\s*,\s*(\d{1,2})\s*,\s*(\d{1,2})\s*[,)]`)
const EN_CONCATENATION = new RegExp('^' + DECALAGE_D_ANNEE + String.raw`\s*\|\|\s*'-(\d{2})-(\d{2})`)
const EN_DECLARATION = new RegExp('^' + DECALAGE_D_ANNEE + String.raw`\s*;`)
const MAKE_AVANT = /\bmake_(?:date|timestamptz|timestamp)\s*\(\s*\(*\s*$/i
const VARIABLE_AVANT = /\b([a-z_][a-z0-9_]*)(?:\s+(?:constant\s+)?(?:int|integer|smallint|bigint|text))?\s*:=\s*\(*\s*$/i
// Le quantième d'un jour en année bissextile (le plus grand qu'il puisse avoir).
const AVANT_LE_MOIS = [0, 31, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335]

/** Le jugement d'une date composée : l'année du jour décalée de `ans`, l'horloge reculée de `jours`, au mois et au jour
 *  écrits. « a-venir » si elle est à venir une partie de l'année ; null sinon (passée, ou à venir quel que soit le jour). */
function dateComposee(ans: number, jours: number, mois: number, jour: number): 'a-venir' | null {
  if (ans !== 0) return null
  return AVANT_LE_MOIS[mois - 1] + jour <= jours + 1 ? null : 'a-venir'
}

/** Ce qu'une année du jour retranche à l'horloge (`- N` jours, en fin d'argument) ; null pour tout autre décalage. */
function joursRetranches(interieur: string): number | null {
  const sansChaines = interieur.replace(/'[^']*'/g, "''")
  const n = /-\s*(\d+)[\s)]*$/.exec(sansChaines)
  const reste = n ? sansChaines.slice(0, n.index) : sansChaines
  return /[-+*/]|\binterval\b/i.test(reste) ? null : n ? Number(n[1]) : 0
}

const INVERSE: Record<string, string> = { '<': '>', '<=': '>=', '>': '<', '>=': '<=' }

/** La condition d'une garde : ce qui suit la comparaison va, sans `;`, jusqu'à un `then` que suit `raise`. */
function dansUneGarde(apres: string): boolean {
  const m = /\bthen\b/i.exec(apres)
  return !!m && !apres.slice(0, m.index).includes(';') && /^\s*raise\b/i.test(apres.slice(m.index + m[0].length))
}

/** Une comparaison à droite ou à gauche : « faute », « borne » (basse) ou null (aucune comparaison à une valeur en dur).
 *  L'opérateur se lit du côté de l'horloge (`2026 > horloge` est `horloge < 2026`). */
function comparaison(apres: string, avant: string, droite: RegExp, gauche: RegExp): 'faute' | 'borne' | null {
  const d = droite.exec(apres)
  const g = d ? null : gauche.exec(avant)
  if (!d && !g) return null
  const lu = d ? d[1] : g![g!.length - 1]
  const operateur = d ? lu.toLowerCase() : (INVERSE[lu] ?? lu.toLowerCase())
  if (!(operateur in INVERSE)) return 'faute'
  const avantLaValeur = operateur === '<' || operateur === '<='
  return avantLaValeur === dansUneGarde(d ? apres.slice(d[0].length) : apres) ? 'borne' : 'faute'
}

export function jugerLHorloge(source: string): JugementDeLHorloge {
  const texte = sansCommentaires(source)
  const ligneDe = (i: number) => texte.slice(0, i).split('\n').length
  const extrait = (debut: number, fin: number) => texte.slice(debut, fin).replace(/\s+/g, ' ').trim()
  const res: JugementDeLHorloge = { fautes: [], bornesBasses: [], derivations: 0, datesAVenir: [], datesComposees: 0 }
  const couvertes: Array<[number, number]> = []
  const variables: Array<{ nom: string; ans: number; jours: number | null }> = []
  /** Juge la date composée qui suit (`apres`), l'année décalée de `ans` ; rend faux si rien n'y compose une date. */
  const composer = (apres: string, ans: number, jours: number | null, enArguments: boolean, dit: string): boolean => {
    const m = (enArguments ? EN_ARGUMENTS : EN_CONCATENATION).exec(apres)
    if (!m) {
      if (enArguments) res.fautes.push(`${dit} : une date de l'année du jour composée sous une forme qu'il ne lit pas`)
      return enArguments
    }
    const decalage = ans + (m[1] ? (m[1] === '-' ? -1 : 1) * Number(m[2]) : 0)
    const [mois, jour] = [Number(m[3]), Number(m[4])]
    if (jours === null || mois < 1 || mois > 12 || jour < 1 || jour > 31)
      res.fautes.push(`${dit} : une date de l'année du jour composée sous une forme qu'il ne lit pas`)
    else if (dateComposee(decalage, jours, mois, jour)) res.datesAVenir.push(`${dit} : une date de l'année du jour à venir une partie de l'année`)
    else res.datesComposees++
    return true
  }
  for (const m of texte.matchAll(ANNEE_DU_JOUR)) {
    const ouvrante = texte.indexOf('(', m.index)
    const fin = fermante(texte, ouvrante)
    const finDeLigne = texte.indexOf('\n', ouvrante) < 0 ? texte.length : texte.indexOf('\n', ouvrante)
    const interieur = texte.slice(ouvrante, fin < 0 ? finDeLigne : fin + 1)
    if (!HORLOGE.test(interieur)) continue
    // Une année du jour qui ne se ferme pas (un fragment d'une mutation, dans une chaîne) : rien à juger, donc une faute.
    if (fin < 0) {
      res.fautes.push(`ligne ${ligneDe(m.index)} : une année du jour qui ne se ferme pas`)
      continue
    }
    if (/^to_char/i.test(m[0]) && !/,\s*'YYYY'\s*\)$/i.test(interieur)) continue
    couvertes.push([m.index, fin])
    const verdict = comparaison(texte.slice(fin + 1), texte.slice(0, m.index), ANNEE_A_DROITE, ANNEE_A_GAUCHE)
    const dit = `ligne ${ligneDe(m.index)} : ${extrait(Math.max(0, m.index - 20), Math.min(texte.length, fin + 30))}`
    if (verdict === 'faute') res.fautes.push(dit)
    else if (verdict === 'borne') res.bornesBasses.push(dit)
    else res.derivations++
    // La date que cette année du jour compose, directement ou par la variable qu'elle initialise.
    const jours = joursRetranches(interieur)
    const apres = texte.slice(fin + 1)
    // Ce qui précède, borné : un appel ou une déclaration tiennent sur la ligne, et la lecture reste linéaire.
    const avant = texte.slice(Math.max(0, m.index - 200), m.index)
    if (MAKE_AVANT.test(avant)) composer(apres, 0, jours, true, dit)
    else if (!composer(apres, 0, jours, false, dit)) {
      const v = VARIABLE_AVANT.exec(avant)
      const d = v && EN_DECLARATION.exec(apres)
      if (v && d) variables.push({ nom: v[1], ans: d[1] ? (d[1] === '-' ? -1 : 1) * Number(d[2]) : 0, jours })
    }
  }
  for (const { nom, ans, jours } of variables) {
    for (const u of texte.matchAll(new RegExp(String.raw`\bmake_(?:date|timestamptz|timestamp)\s*\(\s*\(*\s*` + nom + String.raw`\b`, 'gi'))) {
      const dit = `ligne ${ligneDe(u.index)} : ${extrait(u.index, Math.min(texte.length, u.index + u[0].length + 30))}`
      composer(texte.slice(u.index + u[0].length), ans, jours, true, dit)
    }
    for (const u of texte.matchAll(new RegExp(String.raw`(?<![\w.'])` + nom + String.raw`\b`, 'gi'))) {
      const dit = `ligne ${ligneDe(u.index)} : ${extrait(u.index, Math.min(texte.length, u.index + u[0].length + 30))}`
      if (!MAKE_AVANT.test(texte.slice(Math.max(0, u.index - 200), u.index))) composer(texte.slice(u.index + u[0].length), ans, jours, false, dit)
    }
  }
  for (const m of texte.matchAll(HORLOGES)) {
    if (couvertes.some(([a, b]) => m.index >= a && m.index <= b)) continue
    const fin = m.index + m[0].length
    const verdict = comparaison(texte.slice(fin), texte.slice(0, m.index), DATE_A_DROITE, DATE_A_GAUCHE)
    const dit = `ligne ${ligneDe(m.index)} : ${extrait(Math.max(0, m.index - 30), Math.min(texte.length, fin + 40))}`
    if (verdict === 'faute') res.fautes.push(dit)
    else if (verdict === 'borne') res.bornesBasses.push(dit)
  }
  return res
}

// ── Le décalage des années de référence ──────────────────────────────────────────────────────────────────────────────
const BOUCLE_DES_CHAMPS = 'foreach champ in array array[2, 4, 6] loop'
const CHAMPS_DECALES = [2, 4, 6]
// Les trois années de la mécanique, hors des étapes : la déclaration du décalage et la référence de chaque rang.
const MECANIQUE = ['annee_de_l_essai - 2026', '2026 - rang', '2024 + rang']
const ANNEE_DE_REFERENCE = /(?<![0-9])(202[4-6])(?![0-9])/g

export interface JugementDuDecalage {
  fautes: string[]
  /** Les années nues des champs 2, 4 et 6. */
  anneesNues: [number, number, number]
  dates: number
  numeros: number
}

/** L'indice qui suit la chaîne qui commence en `i` ('…' et ses '' doublés, ou $tag$…$tag$) ; `i` s'il n'y en a pas. */
function apresLaChaine(t: string, i: number): number {
  if (t[i] === "'") {
    for (let k = i + 1; ; k += 2) {
      k = t.indexOf("'", k)
      if (k < 0) return t.length
      if (t[k + 1] !== "'") return k + 1
    }
  }
  const tag = /^\$[A-Za-z_]*\$/.exec(t.slice(i, i + 40))
  if (!tag) return i
  const k = t.indexOf(tag[0], i + tag[0].length)
  return k < 0 ? t.length : k + tag[0].length
}

/** Les éléments de premier niveau du tableau ouvert en `ouvrant` (un `[`), séparés par ses virgules, et l'indice du `]`
 *  qui le ferme (-1 sans lui) : chaînes sautées, parenthèses et crochets comptés. */
function elementsDuTableau(t: string, ouvrant: number): { elements: Array<[number, number]>; fin: number } {
  const elements: Array<[number, number]> = []
  let profondeur = 0
  let debut = ouvrant + 1
  for (let i = ouvrant; i < t.length; ) {
    const j = apresLaChaine(t, i)
    if (j > i) {
      i = j
      continue
    }
    const c = t[i]
    if (c === '(' || c === '[') profondeur++
    else if (c === ')' || c === ']') {
      if (--profondeur === 0) {
        elements.push([debut, i])
        return { elements, fin: i }
      }
    } else if (c === ',' && profondeur === 1) {
      elements.push([debut, i])
      debut = i + 1
    }
    i++
  }
  return { elements, fin: -1 }
}

/** Ce qu'est un nombre de 2024 à 2026 lu en [i, j) : l'année d'une date, d'un numéro, un montant, ou une année nue. */
function genreDeLAnnee(t: string, i: number, j: number): 'date' | 'numero' | 'montant' | 'nue' {
  if (/^-\d{2}-\d{2}/.test(t.slice(j, j + 6)) || /\d{2}\/\d{2}\/$/.test(t.slice(Math.max(0, i - 6), i))) return 'date'
  if (/[A-Za-z][-.]?$/.test(t.slice(Math.max(0, i - 2), i))) return 'numero'
  if (/^[.,]\d/.test(t.slice(j, j + 2)) || /(?:^|[^A-Za-z0-9])[-+]$/.test(t.slice(Math.max(0, i - 2), i))) return 'montant'
  if (/^\s?(?:€|euros?\b)/i.test(t.slice(j, j + 7))) return 'montant'
  return 'nue'
}

/** Juge un fichier qui décale ses années de référence (commentaires `--` retirés). */
export function jugerLeDecalage(source: string): JugementDuDecalage {
  const texte = sansCommentaires(source)
  const ligneDe = (i: number) => texte.slice(0, i).split('\n').length
  const res: JugementDuDecalage = { fautes: [], anneesNues: [0, 0, 0], dates: 0, numeros: 0 }
  const dire = (i: number, quoi: string) =>
    res.fautes.push(`ligne ${ligneDe(i)} : ${quoi} (« ${texte.slice(Math.max(0, i - 25), i + 15).replace(/\s+/g, ' ')} »)`)
  if (texte.split(BOUCLE_DES_CHAMPS).length - 1 !== 1) res.fautes.push('la boucle des champs décalés (2, 4 et 6) ne se lit pas une fois')
  const tableaux: Array<[number, number]> = []
  for (const m of texte.matchAll(/\betapes\s*:=\s*(?:etapes\s*\|\|\s*)?array\s*\[/g)) {
    const ouvrant = m.index + m[0].length - 1
    const { elements, fin } = elementsDuTableau(texte, ouvrant)
    if (fin < 0) {
      dire(m.index, 'un tableau d’étapes qui ne se ferme pas')
      continue
    }
    tableaux.push([ouvrant, fin])
    for (const [debut, finElement] of elements) {
      const etape = /^\s*array\s*\[/.exec(texte.slice(debut, finElement))
      if (!etape) {
        dire(debut, 'un élément du tableau d’étapes qui n’est pas une étape `array[…]`')
        continue
      }
      const champs = elementsDuTableau(texte, debut + etape[0].length - 1)
      if (champs.elements.length !== 6 || texte.slice(champs.fin + 1, finElement).trim() !== '') {
        dire(debut, `une étape de ${champs.elements.length} champs, pas de six`)
        continue
      }
      champs.elements.forEach(([a, b], k) => {
        for (const n of texte.slice(a, b).matchAll(ANNEE_DE_REFERENCE)) {
          const i = a + n.index
          const genre = genreDeLAnnee(texte, i, i + 4)
          if (!CHAMPS_DECALES.includes(k + 1)) dire(i, `une année de référence dans le champ ${k + 1}, que le décalage ne touche pas`)
          else if (genre === 'montant') dire(i, 'un montant de 2024 à 2026 dans une étape décalée : le décalage le changerait ; un autre montant, ou `2000 + 25`')
          else if (genre === 'date') res.dates++
          else if (genre === 'numero') res.numeros++
          else res.anneesNues[CHAMPS_DECALES.indexOf(k + 1)]++
        }
      })
    }
  }
  if (!tableaux.length) res.fautes.push('aucun tableau d’étapes : le décalage ne s’y lit pas')
  // Hors des étapes : les trois années de la mécanique, et aucune autre.
  const mecanique = MECANIQUE.map((m) => texte.split(m).length - 1)
  if (mecanique.some((n) => n !== 1)) res.fautes.push(`la mécanique du décalage ne se lit pas (${MECANIQUE.join(', ')} : ${mecanique.join(', ')})`)
  const positionsDeLaMecanique = MECANIQUE.flatMap((m) => {
    const i = texte.indexOf(m)
    return i < 0 ? [] : [i + m.search(/202[4-6]/)]
  })
  for (const n of texte.matchAll(ANNEE_DE_REFERENCE)) {
    if (tableaux.some(([a, b]) => n.index > a && n.index < b) || positionsDeLaMecanique.includes(n.index)) continue
    dire(n.index, 'une année de référence hors des étapes, que le décalage ne touche pas')
  }
  return res
}

const ESSAIS = readdirSync(DOSSIER)
  .filter((n) => n.endsWith('.sql'))
  .sort()
  .map((nom) => ({ nom, texte: readFileSync(new URL(nom, DOSSIER), 'utf8') }))

describe('un essai de la base ne compare jamais l’horloge à une année ni à une date en dur', () => {
  it('aucun essai ne le fait, hors des bornes basses ; le contrôle voit l’horloge (ses planchers)', () => {
    let derivations = 0
    let datesComposees = 0
    const fautes: string[] = []
    const datesAVenir: Record<string, number> = {}
    for (const { nom, texte } of ESSAIS) {
      const j = jugerLHorloge(texte)
      derivations += j.derivations
      datesComposees += j.datesComposees
      for (const f of j.fautes) fautes.push(`${nom}, ${f}`)
      if (j.datesAVenir.length) datesAVenir[nom] = j.datesAVenir.length
      if (j.datesAVenir.length !== (DATES_A_VENIR_LUES[nom] ?? 0)) for (const f of j.datesAVenir) fautes.push(`${nom}, ${f}`)
    }
    expect(fautes).toEqual([])
    expect(datesAVenir).toEqual(DATES_A_VENIR_LUES)
    expect(ESSAIS.length).toBeGreaterThanOrEqual(PLANCHER_D_ESSAIS)
    expect(derivations).toBeGreaterThanOrEqual(PLANCHER_DE_DERIVATIONS)
    expect(datesComposees).toBeGreaterThanOrEqual(PLANCHER_DE_DATES_COMPOSEES)
  })

  it('l’année de l’essai : tirée du jour à Paris moins un an, décalée dans chaque étape ou sans année à décaler, dans les seuls fichiers nommés', () => {
    const declarants = ESSAIS.filter(({ texte }) => /\bannee_de_l_essai\b/.test(sansCommentaires(texte))).map((e) => e.nom)
    expect(declarants).toEqual([...ANNEE_DE_L_ESSAI, ...ANNEE_DE_L_ESSAI_SANS_DECALAGE].sort())
    for (const { nom, texte } of ESSAIS.filter((e) => declarants.includes(e.nom))) {
      const code = sansCommentaires(texte)
      const decale = ANNEE_DE_L_ESSAI.includes(nom)
      expect(code.match(DECLARATION)?.length, nom).toBe(1)
      expect(code.split(DECALAGE).length - 1, nom).toBe(decale ? 1 : 0)
      expect(/\bdecalage\b/.test(code), nom).toBe(decale)
      if (!decale) continue
      expect(code, nom).toContain('decalage constant integer := annee_de_l_essai - 2026;')
      expect(code, nom).toContain('reference := case when decalage > 0 then 2026 - rang else 2024 + rang end;')
    }
  })
})

describe('le décalage des années de référence ne touche que des années', () => {
  it('dans chaque fichier qui décale : six champs par étape, ni année hors des champs décalés ni montant, les années nues comptées', () => {
    expect(Object.keys(ANNEES_NUES).sort()).toEqual(ANNEE_DE_L_ESSAI)
    let dates = 0
    for (const { nom, texte } of ESSAIS.filter((e) => ANNEE_DE_L_ESSAI.includes(e.nom))) {
      const j = jugerLeDecalage(texte)
      expect(j.fautes, nom).toEqual([])
      expect(j.anneesNues, `${nom} : une année nue de plus ou de moins — une année se compte ici, un montant s'écrit autrement`).toEqual(ANNEES_NUES[nom])
      dates += j.dates
    }
    expect(dates).toBeGreaterThanOrEqual(PLANCHER_DE_DATES_DECALEES)
  })

  it('les défauts plantés : un montant, une année hors des champs décalés ou des étapes, une étape mal formée', () => {
    const mecanique = [
      '  decalage constant integer := annee_de_l_essai - 2026;',
      '  etapes := array[',
      "    array['jeu', 'le jeu du 17/06/2025', 'chef', $q$insert into t values ('{T}', '2025-06-17', 12.5)$q$, 'OK', 'OK'],",
      "    array['controle', 'l''exercice 2025', 'chef', $q$select valider_exercice('{T}', 2025)$q$, 'OK', 'F2025-0001 INV.2025.9']",
      '  ];',
      `    ${BOUCLE_DES_CHAMPS}`,
      '      reference := case when decalage > 0 then 2026 - rang else 2024 + rang end;',
      `      ${DECALAGE}`,
    ].join('\n')
    const juste = jugerLeDecalage(mecanique)
    expect(juste.fautes).toEqual([])
    expect(juste.anneesNues).toEqual([1, 1, 0])
    expect([juste.dates, juste.numeros]).toEqual([2, 2])
    const plante = (de: string, par: string) => {
      expect(mecanique.split(de).length - 1, de).toBe(1)
      return jugerLeDecalage(mecanique.replace(de, par))
    }
    // Un montant de la forme d'une année : nu, il change le compte ; décimal, signé ou en euros, c'est une faute.
    expect(plante("'2025-06-17', 12.5)", "'2025-06-17', 2025)").anneesNues).toEqual([1, 2, 0])
    expect(plante("'2025-06-17', 12.5)", "'2025-06-17', 2025.50)").fautes.length).toBe(1)
    expect(plante("'2025-06-17', 12.5)", "'2025-06-17', 2025,00)").fautes.length).toBe(1)
    expect(plante("'2025-06-17', 12.5)", "'2025-06-17', -2025)").fautes.length).toBe(1)
    expect(plante("'F2025-0001 INV.2025.9'", "'F2025-0001 INV.2025.9 2025 €'").fautes.length).toBe(1)
    // Une année dans un champ que le décalage ne touche pas, ou hors des étapes.
    expect(plante("'chef', $q$select valider", "'chef 2025', $q$select valider").fautes.length).toBe(1)
    expect(plante("'OK', 'F2025", "'2025', 'F2025").fautes.length).toBe(1)
    const dehors = plante('  etapes := array[', "  fin constant date := '2025-12-31';\n  etapes := array[").fautes
    expect(dehors.length).toBe(1)
    expect(dehors[0]).toContain("'2025-12-31'")
    // Une étape de cinq champs, un élément qui n'est pas une étape, la boucle absente.
    expect(plante("'OK', 'OK'],", "'OK'],").fautes.length).toBe(1)
    expect(plante("    array['controle',", "    'controle', array['controle',").fautes.length).toBe(1)
    expect(plante(BOUCLE_DES_CHAMPS, 'foreach champ in array array[2, 4] loop').fautes.length).toBe(1)
  })

  it('sur un fichier réel : un montant nu ajouté dans une étape de caisseSuppression.sql vire au rouge', () => {
    const { texte } = ESSAIS.find((e) => e.nom === 'caisseSuppression.sql')!
    const ancre = "'dossiers jetables', 'postgres', $q$"
    expect(texte.split(ancre).length - 1).toBe(1)
    const j = jugerLeDecalage(texte.replace(ancre, ancre + 'select 2025 as montant_ttc; '))
    expect(j.fautes).toEqual([])
    expect(j.anneesNues).not.toEqual(ANNEES_NUES['caisseSuppression.sql'])
    expect(jugerLeDecalage(texte.replace(ancre, ancre + 'select 2025.00 as montant_ttc; ')).fautes.length).toBe(1)
  })
})

describe('les défauts plantés', () => {
  const fautes = (texte: string) => jugerLHorloge(texte).fautes.length

  it('la garde du 31/12/2026 est une faute, dans ses deux sens et ses trois formes', () => {
    expect(fautes(`  if dossier_client is null\n     or extract(year from (now() at time zone 'Europe/Paris'))::int <> 2026 then\n    raise exception 'ESSAI_IMPOSSIBLE';`)).toBe(1)
    expect(fautes(`if 2026 <> extract(year from current_date) then raise exception 'x'; end if;`)).toBe(1)
    expect(fautes(`if date_part('year', now())::int = 2026 then perform 1; end if;`)).toBe(1)
    expect(fautes(`if to_char(now() at time zone 'Europe/Paris', 'YYYY') <> '2026' then perform 1; end if;`)).toBe(1)
    expect(fautes(`if (extract(year from clock_timestamp()))::integer >= 2027 then raise exception 'x'; end if;`)).toBe(1)
    expect(fautes(`if 2027 <= extract(year from now()) then raise exception 'x'; end if;`)).toBe(1)
    expect(fautes(`  select $a$extract(year from (now()$a$;`)).toBe(1)
  })

  it('une date du jour bornée par le haut est une faute ; une borne basse ne l’est pas, et se compte', () => {
    expect(fautes(`or (now() at time zone 'Europe/Paris')::date > date '2027-06-30' then\n    raise exception 'ESSAI_IMPOSSIBLE';`)).toBe(1)
    expect(fautes(`select count(*) from pieces where '2026-12-31'::date >= current_date`)).toBe(1)
    expect(fautes(`if current_date between date '2026-01-01' and date '2026-12-31' then raise exception 'x'; end if;`)).toBe(1)
    expect(fautes(`if extract(year from now())::int < 2028 then perform 1; end if;`)).toBe(1)
    const borne = jugerLHorloge([
      "     or (now() at time zone 'Europe/Paris')::date < date '2026-10-11' then",
      "    raise exception 'ESSAI_IMPOSSIBLE : le jour de l''essai';",
      "  if extract(year from (now() at time zone 'Europe/Paris'))::integer < 2026 then",
      "    raise exception 'ESSAI_IMPOSSIBLE : avant 2026';",
      "  select count(*) from pieces where current_date >= date '2026-01-01';",
    ].join('\n'))
    expect(borne.fautes).toEqual([])
    expect(borne.bornesBasses.length).toBe(3)
  })

  it('une année dérivée, l’année d’une colonne, un commentaire et un horodatage écrit ne sont pas des fautes', () => {
    const j = jugerLHorloge([
      "  annee_de_l_essai constant integer := extract(year from (now() at time zone 'Europe/Paris'))::integer - 1;",
      "  date_e constant date := make_date(extract(year from ((now() at time zone 'Europe/Paris')::date - 15))::integer, 1, 15);",
      "  if extract(year from d.date)::int <> 2026 then perform 1; end if;",
      "  -- or extract(year from now())::int <> 2026 then",
      "  update operations_caisse set retire_le = now() where dossier_id = '{T}' and date = '2026-03-04';",
    ].join('\n'))
    expect(j.fautes).toEqual([])
    expect(j.derivations).toBe(2)
    expect(j.datesAVenir).toEqual([])
    expect(j.datesComposees).toBe(1)
  })

  it('une date de l’année du jour composée à un jour à venir une partie de l’année est une faute ; passée, jamais', () => {
    const aVenir = (texte: string) => jugerLHorloge(texte).datesAVenir.length
    const composees = (texte: string) => jugerLHorloge(texte).datesComposees
    // La forme des trois essais revus le 01/01/2027 : le 15 janvier de l'année du jour, à venir du 1er au 14 janvier.
    expect(aVenir("  date_e constant date := make_date(extract(year from (now() at time zone 'Europe/Paris'))::integer, 1, 15);")).toBe(1)
    expect(aVenir("values (d, make_timestamptz(extract(year from now())::int, 3, 2, 10, 0, 0, 'UTC'))")).toBe(1)
    expect(aVenir("a text := to_char(now() at time zone 'Europe/Paris', 'YYYY') || '-06-01';")).toBe(1)
    expect(aVenir("a text := extract(year from current_date)::int || '-01-02';")).toBe(1)
    // Le 1er janvier, une année passée ou toujours à venir : jamais à venir une partie de l'année.
    expect(composees("values (d, make_date(extract(year from current_date)::int, 1, 1), '512000')")).toBe(1)
    expect(composees("date_p constant date := make_date(extract(year from now() at time zone 'Europe/Paris')::integer - 1, 3, 10);")).toBe(1)
    expect(composees("a_venir text := (extract(year from (now() at time zone 'Europe/Paris'))::integer + 1) || '-01-15';")).toBe(1)
    // L'horloge reculée de N jours : le quantième au plus N + 1.
    const recule = (jour: string) => `make_date(extract(year from ((now() at time zone 'Europe/Paris')::date - 15))::integer, ${jour})`
    expect(composees(recule('1, 16'))).toBe(1)
    expect(aVenir(recule('1, 17'))).toBe(1)
    expect(aVenir(recule('2, 1'))).toBe(1)
    // Par une variable que l'année du jour initialise.
    const parVariable = jugerLHorloge([
      "  annee constant integer := extract(year from (now() at time zone 'Europe/Paris'))::integer;",
      "  date_e constant date := make_date(annee, 1, 15);",
      "  date_p constant date := make_date(annee - 1, 1, 15);",
      "  a text := annee || '-01-15';",
      "  b text := (annee + 1) || '-01-15';",
      "  select count(*) into n from pieces where date_piece = make_date(annee, 12, 31);",
    ].join('\n'))
    expect(parVariable.datesAVenir.length).toBe(3)
    expect(parVariable.datesComposees).toBe(2)
    expect(parVariable.fautes).toEqual([])
    const depuisLEssai = jugerLHorloge([
      "  annee_de_l_essai constant integer := extract(year from (now() at time zone 'Europe/Paris'))::integer - 1;",
      "  date_e constant date := make_date(annee_de_l_essai, 1, 15);",
    ].join('\n'))
    expect(depuisLEssai.datesAVenir).toEqual([])
    expect(depuisLEssai.datesComposees).toBe(1)
    // Une forme qu'il ne lit pas : un mois ou un jour qui ne sont pas écrits, l'horloge avancée, une variable sans ses jours.
    expect(fautes("make_date(extract(year from now())::int, mois, 1)")).toBe(1)
    expect(fautes("make_date(extract(year from current_date + 30)::int, 1, 1)")).toBe(1)
    expect(fautes("make_date(extract(year from now() - interval '15 days')::int, 1, 1)")).toBe(1)
    expect(fautes("annee constant integer := extract(year from now())::integer;\n  d date := make_date(annee, 1, j);")).toBe(1)
  })
})
