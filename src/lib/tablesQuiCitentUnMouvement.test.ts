import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { espaces, instructions, type Morceau } from '../test/blocsSql'
import { fichiersDuSchema, fichiersPrepares } from '../test/schema'

// LES TABLES QUI CITENT UN MOUVEMENT DU RELEVÉ (20/12/2026, la relecture adverse des préparées 61 et 62).
//
// Le jugement « mouvement lié » des préparées 61 (`mouvement_ecrit_garde_sa_date`, MOUV-DATE-Q1) et 62
// (`mouvement_lie_ne_se_supprime_pas`, MOUV-SUPPR-Q1) dit ce qui écrit ou classe un mouvement : son statut, son virement
// personnel, et cinq tables qui le citent. Deux autres tables le citent sans le classer (la proposition du client, le fil des
// précisions). Leur garde de tête exige que les tables qui citent `public.lignes_bancaires` par une clé étrangère soient
// EXACTEMENT ces sept — mais seulement le jour de leur application. Une table neuve, posée après, qui citerait les mouvements
// échapperait au jugement sans que rien le dise : une suppression ou un changement de date la laisserait sans source.
//
// LA RÈGLE, sur tout l'export (`supabase/schema/*.sql`, le socle compris) et toutes les préparées (hors de leurs retours) :
// l'ensemble des colonnes qui citent `lignes_bancaires` par une clé étrangère, les clés retirées ôtées, est celui que la garde
// de tête des 61 et 62 nomme (leur liste `v_citantes`, lue dans leur texte) ; et les tables que leur jugement lit, plus les
// EXCEPTIONS nommées ci-dessous (chacune sa raison, leur nombre épinglé), sont ces mêmes tables. Une huitième clé fait relire
// les deux migrations (leur jugement, leur liste, leur essai), puis ce relevé.
//
// Il part de TOUT : chaque instruction de chaque fichier, découpée hors des commentaires, des littéraux et des corps. Les formes
// qu'il sait lire : la colonne d'un `create table` (`… references [public.]lignes_bancaires …`, sur une ligne ou plusieurs,
// toute casse, identifiants entre guillemets compris), la contrainte de table (`[constraint n] foreign key (c) references …`),
// l'`alter table … add [column] c … references …` et `add [constraint n] foreign key (c) references …` ; les retraits
// `drop constraint`, `drop column` (ou `drop c`), `drop table` ; les renommages d'une table, d'une colonne ou d'une contrainte
// suivies. Toute autre mention d'une référence vers les mouvements est une forme non reconnue : une faute — une clé posée dans
// un littéral ou un corps (un `execute` dans un bloc `do`, le corps d'une fonction), une instruction d'une autre sorte, un
// élément de table qu'il ne sait pas lire. Un retrait d'une clé suivie dans un littéral ou un corps est une faute aussi : il
// ne le verrait pas. Les planchers (fichiers, instructions, tables créées, `alter table` lus, clés relevées, retraits) disent
// qu'il a lu, relevés le 20/12/2026 (347 fichiers, 4 897 instructions, 154 tables créées, 476 `alter table`, 50
// retraits, sept clés : six colonnes et une contrainte de table, celle du socle).
//
// L'ordre : l'export dans l'ordre de `fichiersDuSchema` (les migrations, puis le socle, qui RECOPIE l'état présent des douze
// tables créées hors migration, `ecritures_brouillon` comprise — une clé que le socle porte y est donc à jour), puis les
// préparées dans l'ordre de leur nom.

type Fichier = { chemin: string; texte: string }
type Cle = { table: string; colonne: string; nom: string; chemin: string }
type Forme = 'colonne' | 'contrainteDeTable' | 'ajoutDeColonne' | 'ajoutDeContrainte'
type Releve = {
  cles: Map<string, Cle>
  fautes: string[]
  formes: Record<Forme, number>
  fichiers: number
  instructions: number
  tablesCreees: number
  altersLus: number
  retraits: number
}

/** Les EXCEPTIONS au jugement : une table qui cite un mouvement sans que le jugement la lise — chacune sa raison. */
export const EXCEPTIONS: Record<string, string> = {
  justificatifs_proposes: 'la pièce que le client propose pour un mouvement : elle ne le classe pas, aucune écriture ne la lit, '
    + 'et elle « ne se supprime qu’avec sa pièce, son mouvement ou son dossier » (sa cascade) — les 61 et 62 la nomment comme telle',
  precisions_mouvements: 'le fil des précisions d’un mouvement : il ne le classe pas, aucune écriture ne le lit, il part en cascade '
    + 'avec lui — les 61 et 62 le nomment comme tel',
}
const NOMBRE_D_EXCEPTIONS = 2

const RACINE = new URL('../../', import.meta.url).pathname
/** Une migration, préparée ou rangée dans l'export sous sa version : les 61 et 62 passeront de l'une à l'autre. */
const trouver = (nom: string): string[] => ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${nom}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const LES_DEUX = ['mouvement_ecrit_garde_sa_date', 'mouvement_lie_ne_se_supprime_pas'] as const

// ── Le relevé ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const NOM = String.raw`(?:"[^"]+"|[\w$]+)`
const QUALIFIE = String.raw`${NOM}(?:\s*\.\s*${NOM})?`
/** Une référence vers les mouvements : `references [only] [public.]lignes_bancaires`, guillemets et toute casse admis. */
const VERS_LES_MOUVEMENTS = /\breferences\s+(?:only\s+)?(?:"?public"?\s*\.\s*)?"?lignes_bancaires"?(?![\w$])/i
const VERS_LES_MOUVEMENTS_G = new RegExp(VERS_LES_MOUVEMENTS.source, 'gi')
const RETRAIT_DANS_UN_TEXTE = new RegExp(String.raw`\bdrop\s+(constraint|column|table)\s+(?:if\s+exists\s+)?(${QUALIFIE})`, 'gi')

/** Un identifiant ramené à sa forme du catalogue : sans guillemets, sans `public.`, en minuscules hors des guillemets. */
const ident = (s: string): string => {
  const parts = s.split(/\s*\.\s*/).map((p) => (p.startsWith('"') ? p.slice(1, -1) : p.toLowerCase()))
  return parts[parts.length - 1]
}
const colonnes = (liste: string): string[] => liste.split(',').map((c) => ident(c.trim()))
/** Le nom que PostgreSQL donne à une clé étrangère sans nom : `<table>_<colonnes>_fkey` (63 octets au plus). */
const nomParDefaut = (table: string, cols: string[]) => `${table}_${cols.join('_')}_fkey`.slice(0, 63)

/** Le contenu d'un groupe de parenthèses ouvert en `i`, et la position de sa parenthèse fermante. */
function groupe(texte: string, i: number): { corps: string; fin: number } | null {
  let profondeur = 0
  for (let k = i; k < texte.length; k++) {
    if (texte[k] === '(') profondeur++
    else if (texte[k] === ')' && --profondeur === 0) return { corps: texte.slice(i + 1, k), fin: k }
  }
  return null
}
/** Un texte coupé sur ses virgules de premier niveau (les littéraux sont déjà vidés : aucune virgule n'y reste). */
function parVirgules(texte: string): string[] {
  const res: string[] = []
  let profondeur = 0
  let debut = 0
  for (let k = 0; k < texte.length; k++) {
    if (texte[k] === '(') profondeur++
    else if (texte[k] === ')') profondeur--
    else if (texte[k] === ',' && profondeur === 0) { res.push(texte.slice(debut, k)); debut = k + 1 }
  }
  res.push(texte.slice(debut))
  return res.map((s) => s.trim()).filter(Boolean)
}

const MOTS_D_ELEMENT = new Set(['constraint', 'primary', 'unique', 'check', 'foreign', 'exclude', 'like'])
const CONTRAINTE_FK = new RegExp(String.raw`^(?:constraint\s+(${NOM})\s+)?foreign\s+key\s*\(([^)]*)\)\s*references\s`, 'i')

export function releve(fichiers: Fichier[]): Releve {
  const r: Releve = {
    cles: new Map(), fautes: [], formes: { colonne: 0, contrainteDeTable: 0, ajoutDeColonne: 0, ajoutDeContrainte: 0 },
    fichiers: 0, instructions: 0, tablesCreees: 0, altersLus: 0, retraits: 0,
  }
  const poser = (table: string, cols: string[], nom: string | undefined, chemin: string, forme: Forme) => {
    const n = nom ? ident(nom) : nomParDefaut(table, cols)
    r.cles.set(`${table}|${n}`, { table, colonne: cols[0], nom: n, chemin })
    r.formes[forme]++
  }
  const retirer = (filtre: (c: Cle) => boolean) => {
    for (const [k, c] of r.cles) if (filtre(c)) r.cles.delete(k)
  }

  /** Un élément de `create table` (une colonne ou une contrainte de table) qui cite les mouvements. */
  const element = (table: string, el: string, chemin: string) => {
    if (!VERS_LES_MOUVEMENTS.test(el)) return
    const fk = CONTRAINTE_FK.exec(el)
    if (fk) return poser(table, colonnes(fk[2]), fk[1], chemin, 'contrainteDeTable')
    const col = new RegExp(String.raw`^(${NOM})\s+\S[\s\S]*?(?:\bconstraint\s+(${NOM})\s+)?\breferences\s`, 'i').exec(el)
    if (col && !MOTS_D_ELEMENT.has(col[1].toLowerCase())) return poser(table, [ident(col[1])], col[2], chemin, 'colonne')
    r.fautes.push(`${chemin} : un élément de ${table} cite les mouvements sous une forme non reconnue : ${el.slice(0, 160)}`)
  }

  /** Une action d'`alter table` : un ajout qui cite les mouvements, un retrait, un renommage. */
  const action = (table: string, act: string, chemin: string): string => {
    const fk = new RegExp(String.raw`^add\s+${CONTRAINTE_FK.source.slice(1)}`, 'i').exec(act)
    if (fk) {
      if (VERS_LES_MOUVEMENTS.test(act)) poser(table, colonnes(fk[2]), fk[1], chemin, 'ajoutDeContrainte')
      return table
    }
    const ajout = new RegExp(String.raw`^add\s+(?:column\s+)?(?:if\s+not\s+exists\s+)?(${NOM})\s`, 'i').exec(act)
    if (ajout && !/^constraint$/i.test(ajout[1])) {
      if (VERS_LES_MOUVEMENTS.test(act)) {
        const nom = new RegExp(String.raw`\bconstraint\s+(${NOM})\s+references\s`, 'i').exec(act)
        poser(table, [ident(ajout[1])], nom?.[1], chemin, 'ajoutDeColonne')
      }
      return table
    }
    const retraitContrainte = new RegExp(String.raw`^drop\s+constraint\s+(?:if\s+exists\s+)?(${NOM})`, 'i').exec(act)
    if (retraitContrainte) {
      const n = ident(retraitContrainte[1])
      r.retraits++
      retirer((c) => c.table === table && c.nom === n)
      return table
    }
    const retraitColonne = new RegExp(String.raw`^drop\s+(?:column\s+)?(?:if\s+exists\s+)?(${NOM})`, 'i').exec(act)
    if (retraitColonne) {
      const n = ident(retraitColonne[1])
      r.retraits++
      retirer((c) => c.table === table && c.colonne === n)
      return table
    }
    const renommeTable = new RegExp(String.raw`^rename\s+to\s+(${NOM})$`, 'i').exec(act)
    if (renommeTable) {
      const neuf = ident(renommeTable[1])
      for (const c of [...r.cles.values()].filter((x) => x.table === table)) {
        r.cles.delete(`${c.table}|${c.nom}`)
        r.cles.set(`${neuf}|${c.nom}`, { ...c, table: neuf })
      }
      return neuf
    }
    const renomme = new RegExp(String.raw`^rename\s+(constraint|column\s+)?\s*(${NOM})\s+to\s+(${NOM})$`, 'i').exec(act)
    if (renomme) {
      const [ancien, neuf] = [ident(renomme[2]), ident(renomme[3])]
      const contrainte = /^constraint$/i.test((renomme[1] ?? '').trim())
      for (const c of [...r.cles.values()].filter((x) => x.table === table)) {
        if (contrainte && c.nom === ancien) {
          r.cles.delete(`${table}|${ancien}`)
          r.cles.set(`${table}|${neuf}`, { ...c, nom: neuf })
        } else if (!contrainte && c.colonne === ancien) c.colonne = neuf
      }
      return table
    }
    if (VERS_LES_MOUVEMENTS.test(act) || /^set\s+schema\b/i.test(act) && [...r.cles.values()].some((c) => c.table === table)) {
      r.fautes.push(`${chemin} : une action de ${table} touche les mouvements sous une forme non reconnue : ${act.slice(0, 160)}`)
    }
    return table
  }

  for (const f of fichiers) {
    r.fichiers++
    for (const ins of instructions(f.texte)) {
      r.instructions++
      // Un littéral ou un corps qui pose une clé vers les mouvements, ou qui retire ce qui est suivi : rien ne le verrait.
      for (const m of ins.filter((x: Morceau) => x.genre !== 'code')) {
        if (VERS_LES_MOUVEMENTS.test(m.texte)) {
          r.fautes.push(`${f.chemin} : une référence vers les mouvements dans un ${m.genre} : ${espaces(m.texte).slice(0, 160)}`)
        }
        for (const d of m.texte.matchAll(RETRAIT_DANS_UN_TEXTE)) {
          const n = ident(d[2])
          const suivi = [...r.cles.values()].some((c) => (d[1].toLowerCase() === 'constraint' ? c.nom : d[1].toLowerCase() === 'column'
            ? c.colonne : c.table) === n)
          if (suivi) r.fautes.push(`${f.chemin} : le retrait de ${n}, suivi ici, dans un ${m.genre}`)
        }
      }
      const code = espaces(ins.map((m) => (m.genre === 'code' ? m.texte : m.genre === 'litteral' ? "''" : '$$')).join(''))
      const creation = new RegExp(String.raw`^create\s+(?:(?:global|local)\s+)?(?:temp(?:orary)?\s+|unlogged\s+)?table\s+`
        + String.raw`(?:if\s+not\s+exists\s+)?(${QUALIFIE})\s*\(`, 'i').exec(code)
      if (creation) {
        r.tablesCreees++
        const table = ident(creation[1])
        const g = groupe(code, creation[0].length - 1)
        if (!g) { r.fautes.push(`${f.chemin} : la table ${table} sans parenthèse fermante`); continue }
        for (const el of parVirgules(g.corps)) element(table, el, f.chemin)
        if (VERS_LES_MOUVEMENTS.test(code.slice(g.fin))) r.fautes.push(`${f.chemin} : ${table} cite les mouvements après ses colonnes`)
        continue
      }
      const alter = new RegExp(String.raw`^alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(${QUALIFIE})\s+([\s\S]*)$`, 'i').exec(code)
      if (alter) {
        r.altersLus++
        let table = ident(alter[1])
        for (const act of parVirgules(alter[2])) table = action(table, act, f.chemin)
        continue
      }
      const suppression = /^drop\s+table\s+(?:if\s+exists\s+)?([\s\S]+?)(?:\s+(?:cascade|restrict))?$/i.exec(code)
      if (suppression) {
        for (const t of suppression[1].split(',').map((x) => ident(x.trim()))) {
          r.retraits++
          retirer((c) => c.table === t || t === 'lignes_bancaires')
        }
        continue
      }
      if (VERS_LES_MOUVEMENTS_G.test(code)) {
        r.fautes.push(`${f.chemin} : une instruction d'une autre sorte cite les mouvements : ${code.slice(0, 160)}`)
      }
      VERS_LES_MOUVEMENTS_G.lastIndex = 0
    }
  }
  return r
}

/** Les colonnes citantes, `table.colonne`, dans l'ordre de `collate "C"` — la forme de la liste `v_citantes`. */
const citantes = (r: Releve) => [...new Set([...r.cles.values()].map((c) => `${c.table}.${c.colonne}`))].sort()

// ── Ce que les 61 et 62 nomment ──────────────────────────────────────────────────────────────────────────────────────────

const sansCommentaires = (sql: string) => sql.replace(/--.*$/gm, '')
/** La liste de leur garde de tête : `v_citantes is distinct from '…'`. */
const listeDeLaGarde = (sql: string): string[] | null => {
  const m = /v_citantes is distinct from '([^']*)'/.exec(sansCommentaires(sql))
  return m ? m[1].split(',') : null
}
/** Les tables que leur jugement lit : de `v_raison := case` à son `end;`, chaque `from public.<table> … ligne_bancaire_id = old.id`. */
const tablesDuJugement = (sql: string): string[] | null => {
  const j = /v_raison := case\n[\s\S]*?\n {2}end;/.exec(sansCommentaires(sql))
  if (!j) return null
  return [...j[0].matchAll(/from public\.(\w+) (\w+) where \2\.ligne_bancaire_id = old\.id/g)].map((m) => m[1]).sort()
}

const EXPORT = fichiersDuSchema()
const PREPAREES = fichiersPrepares()
const TOUT = [...EXPORT, ...PREPAREES]
const TEXTES = LES_DEUX.map((nom) => {
  const chemins = trouver(nom)
  return { nom, chemins, texte: chemins.length === 1 ? readFileSync(resolve(RACINE, chemins[0]), 'utf8') : '' }
})

describe('les tables qui citent un mouvement du relevé : exactement celles du jugement des préparées 61 et 62', () => {
  const r = releve(TOUT)

  it('les 61 et 62 se trouvent, une fois chacune, et nomment la même liste et le même jugement', () => {
    for (const t of TEXTES) expect(t.chemins, t.nom).toHaveLength(1)
    const [l61, l62] = TEXTES.map((t) => listeDeLaGarde(t.texte))
    expect(l61).not.toBeNull()
    expect(l61).toEqual(l62)
    expect(l61).toHaveLength(7)
    const [j61, j62] = TEXTES.map((t) => tablesDuJugement(t.texte))
    expect(j61).toHaveLength(5)
    expect(j61).toEqual(j62)
  })

  it('aucune forme non reconnue, et le relevé a lu (les planchers du 20/12/2026)', () => {
    expect(r.fautes).toEqual([])
    expect(r.fichiers).toBeGreaterThanOrEqual(345)
    expect(PREPAREES.length).toBeGreaterThanOrEqual(1)
    expect(r.instructions).toBeGreaterThanOrEqual(4800)
    expect(r.tablesCreees).toBeGreaterThanOrEqual(150)
    expect(r.altersLus).toBeGreaterThanOrEqual(450)
    expect(r.retraits).toBeGreaterThanOrEqual(45)
    expect(r.formes.colonne + r.formes.contrainteDeTable + r.formes.ajoutDeColonne + r.formes.ajoutDeContrainte)
      .toBeGreaterThanOrEqual(7)
    expect(r.formes.colonne).toBeGreaterThanOrEqual(6)
    expect(r.formes.contrainteDeTable).toBeGreaterThanOrEqual(1)
  })

  it('les colonnes qui citent un mouvement sont exactement celles que la garde de tête des 61 et 62 nomme', () => {
    expect(citantes(r)).toEqual(listeDeLaGarde(TEXTES[0].texte))
  })

  it('le jugement lit chacune, sauf les exceptions nommées — chacune sa raison, leur nombre épinglé', () => {
    expect(Object.keys(EXCEPTIONS)).toHaveLength(NOMBRE_D_EXCEPTIONS)
    for (const [t, raison] of Object.entries(EXCEPTIONS)) {
      expect(raison.length, t).toBeGreaterThan(40)
      // Les deux migrations la nomment, dans leur en-tête, comme une table qui cite sans classer.
      for (const x of TEXTES) expect(x.texte, `${x.nom} : ${t}`).toContain(`\`${t}\``)
    }
    const jugees = tablesDuJugement(TEXTES[0].texte)!
    expect(jugees.filter((t) => t in EXCEPTIONS)).toEqual([])
    expect([...jugees, ...Object.keys(EXCEPTIONS)].sort()).toEqual([...new Set(citantes(r).map((c) => c.split('.')[0]))].sort())
  })
})

describe('le relevé, éprouvé par des défauts plantés (des textes en mémoire)', () => {
  const avec = (...textes: string[]) => releve([...TOUT, ...textes.map((texte, k) => ({ chemin: `planté-${k}.sql`, texte }))])

  it('une table fictive qui cite les mouvements, dans une préparée de plus : la liste ne tient plus', () => {
    const r = avec('create table public.essai_citant (id uuid primary key, mouvement uuid not null references public.lignes_bancaires (id));')
    expect(r.fautes).toEqual([])
    expect(citantes(r)).toContain('essai_citant.mouvement')
    expect(citantes(r)).not.toEqual(listeDeLaGarde(TEXTES[0].texte))
  })

  it('chaque forme reconnue, sur plusieurs lignes, en capitales et entre guillemets', () => {
    const r = releve([{ chemin: 'formes.sql', texte: [
      'CREATE TABLE IF NOT EXISTS "public"."a" (\n  id uuid,\n  m uuid NOT NULL\n    REFERENCES\n      "public"."lignes_bancaires" (id) ON DELETE CASCADE\n);',
      'create table b (id uuid, m uuid, constraint b_vers foreign key (m) references lignes_bancaires(id));',
      'create table c (id uuid, m uuid, foreign key (m)\n references public.lignes_bancaires);',
      'alter table public.d add column m uuid references public.lignes_bancaires (id), add column x int;',
      'alter table only e add constraint e_vers foreign key (m) references lignes_bancaires (id) not valid;',
      'alter table f add m uuid constraint f_nomme references lignes_bancaires;',
      'create table g (id uuid, lignes_bancaires_id uuid references lignes_bancaires_autres (id));',
    ].join('\n') }])
    expect(r.fautes).toEqual([])
    expect([...r.cles.values()].map((c) => `${c.table}.${c.colonne}:${c.nom}`).sort()).toEqual([
      'a.m:a_m_fkey', 'b.m:b_vers', 'c.m:c_m_fkey', 'd.m:d_m_fkey', 'e.m:e_vers', 'f.m:f_nomme'])
  })

  it('les retraits et les renommages sont suivis', () => {
    const base = 'create table a (m uuid references lignes_bancaires); create table b (m uuid, constraint b_k foreign key (m) references lignes_bancaires);'
      + ' create table c (m uuid references lignes_bancaires); create table d (m uuid references lignes_bancaires);'
    const r = releve([{ chemin: 'retraits.sql', texte: base
      + ' alter table a drop constraint a_m_fkey; alter table b drop column if exists m; drop table if exists public.c cascade;'
      + ' alter table d rename column m to mouvement; alter table d rename to e;' }])
    expect(r.fautes).toEqual([])
    expect(citantes(r)).toEqual(['e.mouvement'])
    // Un retrait d'une autre contrainte de la même table ne retire rien.
    expect(citantes(releve([{ chemin: 'x.sql', texte: base + ' alter table a drop constraint a_autre;' }]))).toContain('a.m')
  })

  it('une forme non reconnue est une faute : un execute dans un bloc, un littéral, une instruction d’une autre sorte', () => {
    const fautes = (texte: string) => releve([{ chemin: 'faute.sql', texte }]).fautes
    expect(fautes("do $$ begin execute 'alter table z add column m uuid references lignes_bancaires'; end $$;")).toHaveLength(1)
    expect(fautes('create function f() returns void language sql as $f$ create table z (m uuid references public.lignes_bancaires) $f$;'))
      .toHaveLength(1)
    expect(fautes('create table z (m uuid, unique (m), check (m is not null) references lignes_bancaires);')).toHaveLength(1)
    expect(fautes('create foreign table z (m uuid references lignes_bancaires) server s;')).toHaveLength(1)
    // Un retrait d'une clé suivie, caché dans un bloc.
    expect(fautes("create table z (m uuid references lignes_bancaires); do $$ begin execute 'alter table z drop constraint z_m_fkey'; end $$;"))
      .toHaveLength(1)
    // Le commentaire ne compte pas.
    expect(fautes('-- references lignes_bancaires\n/* references lignes_bancaires */ select 1;')).toEqual([])
  })

  it('par mutation du vrai texte : une clé de l’export retirée, puis une clé du socle retirée après lui : la liste ne tient plus', () => {
    const liste = listeDeLaGarde(TEXTES[0].texte)
    /** Le vrai texte, une seule occurrence d'un motif remplacée dans le fichier nommé. */
    const muter = (fichier: string, avant: string, apres: string) => {
      const fs = TOUT.map((f) => (f.chemin.endsWith(fichier) ? { ...f, texte: f.texte.replace(avant, apres) } : f))
      const cible = fs.find((f) => f.chemin.endsWith(fichier))!
      expect(cible.texte).not.toBe(TOUT.find((f) => f.chemin.endsWith(fichier))!.texte)
      return releve(fs)
    }
    // La ventilation ne cite plus les mouvements : six colonnes, la liste ne tient plus.
    const sans = muter('_ventilation_des_mouvements_bancaires.sql', 'references public.lignes_bancaires(id) on delete cascade', '')
    expect(sans.fautes).toEqual([])
    expect(citantes(sans)).not.toContain('ventilations_bancaires.ligne_bancaire_id')
    expect(citantes(sans)).not.toEqual(liste)
    // La même, passée en capitales sur deux lignes : relevée encore.
    const capitales = muter('_ventilation_des_mouvements_bancaires.sql', 'references public.lignes_bancaires(id)', 'REFERENCES\n  PUBLIC.LIGNES_BANCAIRES (id)')
    expect(citantes(capitales)).toEqual(liste)
    // La clé du brouillon (au socle) retirée par une préparée, après le socle : elle part.
    const r = releve([...TOUT, { chemin: 'retrait.sql', texte: 'alter table public.ecritures_brouillon drop constraint ecritures_brouillon_ligne_bancaire_id_fkey;' }])
    expect(citantes(r)).not.toContain('ecritures_brouillon.ligne_bancaire_id')
  })
})
