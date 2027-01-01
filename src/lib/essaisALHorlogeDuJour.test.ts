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
//   • L'ANNÉE DE L'ESSAI : un fichier qui la déclare la tire du jour à Paris, moins un an, et décale ses années de référence
//     dans chaque étape ; la liste de ces fichiers est FERMÉE (`ANNEE_DE_L_ESSAI`), au nombre près.
// Aucune exception. Ce qu'il ne lit pas comme une comparaison (une date de l'année du jour composée à jour fixe, un écart à
// l'horloge) ne se juge qu'en rejouant l'essai sous une autre horloge (libfaketime, la méthode d'outils/repetition/veille.sh).
// UN PLANCHER sépare « zéro faute » d'« aveugle » (`PLANCHER_D_ESSAIS`, `PLANCHER_DE_DERIVATIONS`). Éprouvé par des défauts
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
const PLANCHER_D_ESSAIS = 250
const PLANCHER_DE_DERIVATIONS = 30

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
  const res: JugementDeLHorloge = { fautes: [], bornesBasses: [], derivations: 0 }
  const couvertes: Array<[number, number]> = []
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

const ESSAIS = readdirSync(DOSSIER)
  .filter((n) => n.endsWith('.sql'))
  .sort()
  .map((nom) => ({ nom, texte: readFileSync(new URL(nom, DOSSIER), 'utf8') }))

describe('un essai de la base ne compare jamais l’horloge à une année ni à une date en dur', () => {
  it('aucun essai ne le fait, hors des bornes basses ; le contrôle voit l’horloge (ses planchers)', () => {
    let derivations = 0
    const fautes: string[] = []
    for (const { nom, texte } of ESSAIS) {
      const j = jugerLHorloge(texte)
      derivations += j.derivations
      for (const f of j.fautes) fautes.push(`${nom}, ${f}`)
    }
    expect(fautes).toEqual([])
    expect(ESSAIS.length).toBeGreaterThanOrEqual(PLANCHER_D_ESSAIS)
    expect(derivations).toBeGreaterThanOrEqual(PLANCHER_DE_DERIVATIONS)
  })

  it('l’année de l’essai : tirée du jour à Paris moins un an, décalée dans chaque étape, dans les seuls fichiers nommés', () => {
    const declarants = ESSAIS.filter(({ texte }) => /\bannee_de_l_essai\b/.test(sansCommentaires(texte))).map((e) => e.nom)
    expect(declarants).toEqual(ANNEE_DE_L_ESSAI)
    for (const { nom, texte } of ESSAIS.filter((e) => ANNEE_DE_L_ESSAI.includes(e.nom))) {
      const code = sansCommentaires(texte)
      expect(code.match(DECLARATION)?.length, nom).toBe(1)
      expect(code.split(DECALAGE).length - 1, nom).toBe(1)
      expect(code, nom).toContain('decalage constant integer := annee_de_l_essai - 2026;')
      expect(code, nom).toContain('reference := case when decalage > 0 then 2026 - rang else 2024 + rang end;')
    }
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
  })
})
