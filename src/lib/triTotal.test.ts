import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { clesPrimairesDuSchema, derniereDefinitionSql, fichiersDuSchema, fichiersPrepares, indiceSql } from '../test/schema'
import { lireTout } from './lectureComplete'

// UN TRI QUI N'EST PAS TOTAL REND UNE LECTURE DE LA BONNE LONGUEUR ET DU MAUVAIS CONTENU — ET
// AUCUN DES GARDE-FOUS DE CE DÉPÔT NE PEUT LE VOIR.
//
// La règle est écrite depuis le portage : « Le tri doit être TOTAL. `date` n'est pas unique : sans
// clé de départage (`.order('id')`), deux tranches se recouvrent ou sautent des lignes, et rien ne
// le signale. » Elle est répétée dans deux commentaires de production (`lectureComplete.ts`,
// `agent-comptable`). Elle n'était gardée NULLE PART.
//
// Ce qui la rend différente de tout ce que ce dépôt garde déjà : `lireTout` reçoit une FERMETURE.
// Il ne voit pas la requête, donc il ne peut pas exiger le tri — la règle vit entièrement dans les
// cent vingt sites d'appel, écrite à la main à chaque fois.
//
// ET LA CONSÉQUENCE EST PIRE QUE LA TRONCATURE ORDINAIRE. Postgres ne garantit aucun ordre stable
// entre deux `range()` quand l'`ORDER BY` a des ex æquo : une ligne peut revenir deux fois pendant
// qu'une autre n'est jamais servie. La boucle accumule alors exactement le nombre de lignes
// ANNONCÉ, s'arrête, et `lignes.length === annonce` — donc **`complete: true`, `motif: null`**, sur
// un jeu qui porte un doublon et à qui il manque une ligne. Le test « le drapeau ment » plus bas
// l'exécute plutôt que de l'affirmer.
//
// Tous les contrôles déjà en place répondent à « la lecture est-elle COMPLÈTE ? » —
// `lecturesPaginees` (annonce-t-elle un compte ?), `lecturesSignalees` (lit-on le drapeau ?),
// `lecturesVerifiees` (lit-on l'erreur ?), `BandeauLecturePartielle` (le dit-on à l'opérateur ?).
// Aucun ne répond à « est-ce LES BONNES LIGNES ? ». Le drapeau dit « complet » et il dit vrai sur
// la longueur : c'est le contenu qui est faux. Un FEC, une balance ou une piste d'audit bâtis
// là-dessus sont une bonne nouvelle fabriquée, la pire forme de cette famille.
//
// MESURÉ LE 23/09/2026, AVANT D'ÉCRIRE CE TEST : 123 sites d'appel, **117 écrivent leur tri à la
// main et les 117 terminent par la clé primaire** — zéro faute. Ce contrôle ne corrige donc rien.
// Comme `edgeFunctionsCodeMort`, il est refermé sur un trou DÉMONTRÉ et non sur un défaut trouvé, et
// la différence mérite d'être écrite : ce qui le justifie est que la 118e lecture s'écrira à la
// main comme les autres, et que rien ne la regarderait.

// ────────────────────────────────────────────────────────────────────────────────────────────────
// DEUX PAGINEURS, DEUX FAÇONS D'OBTENIR LE TRI — ET UNE SEULE EST À LA MERCI DE QUI ÉCRIT.
//
// `lireTout(fermeture)` : le tri est dans la fermeture, donc écrit à la main. C'est la PORTE 1.
// `lireToutesLesLignes(table, …)` (socle de sauvegarde) : le tri est DÉRIVÉ de `CLES_PRIMAIRES`,
// lui-même épinglé au schéma par `sauvegardeClesPrimaires.test.ts`. Ses six sites n'ont donc rien à
// écrire et rien à oublier — c'est la PORTE 2, qui vérifie cette dérivation plutôt que les sites.
// ────────────────────────────────────────────────────────────────────────────────────────────────

const RACINE = new URL('../../', import.meta.url).pathname
const DOSSIERS = ['src', 'supabase/functions']

function sources(virtuelles: Record<string, string> = {}): { chemin: string; texte: string }[] {
  const out: { chemin: string; texte: string }[] = []
  const descendre = (dir: string) => {
    for (const nom of readdirSync(join(RACINE, dir))) {
      const rel = `${dir}/${nom}`
      if (statSync(join(RACINE, rel)).isDirectory()) { descendre(rel); continue }
      if (!/\.tsx?$/.test(nom) || nom.includes('.test.')) continue
      out.push({ chemin: rel, texte: readFileSync(join(RACINE, rel), 'utf8') })
    }
  }
  for (const d of DOSSIERS) descendre(d)
  for (const [chemin, texte] of Object.entries(virtuelles)) out.push({ chemin, texte })
  return out
}

/** Fin du groupe ouvert en `i` (`texte[i]` vaut `ouvre`), délimiteurs appariés. */
function finDuGroupe(texte: string, i: number, ouvre: string, ferme: string): number {
  let profondeur = 0
  for (let k = i; k < texte.length; k++) {
    if (texte[k] === ouvre) profondeur++
    else if (texte[k] === ferme) {
      profondeur--
      if (profondeur === 0) return k
    }
  }
  return texte.length
}

export interface SiteTri {
  cle: string
  chemin: string
  ligne: number
  table: string | null
  // Une lecture paginée peut lire une FONCTION de la base qui rend une table (`.rpc('nom', …)`, étape VF9c) : elle n'a
  // pas de clé primaire, et la clé qui départage ses lignes se déclare dans `CLES_DES_FONCTIONS`.
  fonction: string | null
  ordres: string[]
}

// LE CORPS EST DÉLIMITÉ PAR LES PARENTHÈSES APPARIÉES, JAMAIS PAR « LA LIGNE ».
//
// C'est la huitième fois que ce dépôt se ferait prendre par un retour à la ligne, et ici il n'y a
// même pas de cas limite : le formatage normal du dépôt écrit la fermeture sur trois à six lignes,
// `.from(` sur l'une, `.order(` sur une autre. Un détecteur qui lit « la ligne » ne verrait AUCUN
// tri, donc déclarerait les 117 sites en faute — il crierait au loup au lieu d'être aveugle, ce qui
// est le sens le moins dangereux mais tout aussi inutilisable.
export function sitesDeLecturePaginee(virtuelles: Record<string, string> = {}): SiteTri[] {
  const sites: SiteTri[] = []
  for (const { chemin, texte } of sources(virtuelles)) {
    // `lireLaCollection` (lib/lecturesPartageesDuDossier.ts) passe sa fermeture à `lireTout` telle quelle : ses appels sont des
    // sites comme les autres, jugés ici table par table.
    for (const m of texte.matchAll(/\b(?:lireTout|lireLaCollection)\b/g)) {
      // Une DÉFINITION n'est pas un appel : `async function lireTout<T>(` porte une liste de
      // paramètres, pas une fermeture. Il y en a trois dans le dépôt (src + les deux copies
      // auto-portées des Edge Functions).
      if (/\b(?:function|const|let)\s*$/.test(texte.slice(Math.max(0, m.index - 30), m.index))) continue
      let j = m.index + m[0].length
      if (texte[j] === '<') j = finDuGroupe(texte, j, '<', '>') + 1
      while (j < texte.length && /\s/.test(texte[j])) j++
      if (texte[j] !== '(') continue
      const corps = texte.slice(j, finDuGroupe(texte, j, '(', ')') + 1)
      const table = /\.from\(\s*['"](\w+)['"]/.exec(corps)?.[1] ?? null
      const fonction = table == null ? /\.rpc\(\s*['"](\w+)['"]/.exec(corps)?.[1] ?? null : null
      const ordres = [...corps.matchAll(/\.order\(\s*['"]([\w.]+)['"]/g)].map((o) => o[1])
      const ligne = texte.slice(0, m.index).split('\n').length
      sites.push({ cle: `${chemin} [${table ?? (fonction ? `rpc ${fonction}` : '?')}]`, chemin, ligne, table, fonction, ordres })
    }
  }
  return sites
}

// Clé : `chemin [table]`. La raison n'est pas décorative — c'est pourquoi ce site n'a pas besoin
// d'un tri unique écrit à la main. Et elle porte un NOMBRE, la leçon de `datesUtc.test.ts` : un
// fichier dispensé l'est ENTIÈREMENT, or les fichiers dispensés ici portent aussi des lectures
// correctes. Une de plus est une rechute, une de moins est une raison morte.
const EXCEPTIONS: Record<string, { nombre: number; raison: string }> = {
  'src/lib/lecturesPartageesDuDossier.ts [?]': {
    nombre: 1,
    raison: 'la fermeture est le paramètre `tranche` de `lireLaCollection` (REV2, les lectures que la Révision partage) : '
      + 'chacun de ses appelants est lui-même un site de ce scanner (le motif reconnaît `lireLaCollection`), jugé sur sa table',
  },
  'src/lib/journalDeLEspaceClientLecture.ts [?]': {
    nombre: 1,
    raison: 'la fermeture est le paramètre `tranche` de `lireUneSource` (étape B9b, la carte « Espace client : ce qui a '
      + 'bougé ») : ses vingt-six appelants, dans ce même fichier, écrivent chacun `.order(<instant>).order(\'id\')` sur une '
      + 'table dont la clé primaire est `id` — le test « les sources du journal… » ci-dessous le vérifie, table par table',
  },
}

// LA CLÉ DU RÉSULTAT D'UNE FONCTION QUI REND UNE TABLE, lue par une lecture paginée : ce qui y tient lieu de clé primaire.
// Une fonction n'en a pas dans le schéma ; sa clé se DÉCLARE ici, avec la raison qui la fait unique, et chaque colonne
// doit être une sortie de la dernière définition exportée (vérifié plus bas). Une fonction lue sans clé déclarée est une
// faute, comme une table inconnue du schéma.
// `preparee` : la migration PRÉPARÉE qui crée une fonction pas encore en base (son drapeau baissé) ; la clé se juge sur son
// texte, et l'entrée perd ce champ au collage (le test exige alors que la fonction ne soit pas encore dans l'export).
export const CLES_DES_FONCTIONS: Record<string, { colonnes: string[]; raison: string; preparee?: string }> = {
  ventes_facturees_de_l_exercice: {
    colonnes: ['source', 'source_id'],
    raison: 'une ligne par source : ses candidates (`ecritures_attendues_de_la_periode`) sont une UNION, sans doublon, de '
      + '(genre, id, date, facture), dont la date et la facture se tirent de la ligne source, et chaque jointure qui suit se '
      + 'fait sur une clé unique (supabase/schema/20261026000623_validation_des_ventes_facturees.sql) — l’assistant la lit '
      + 'depuis l’étape VF9c.',
  },
  plafonds_de_l_assistant: {
    colonnes: ['cabinet_id'],
    raison: 'une ligne par cabinet : `from cabinets c` filtré par `admin_du_cabinet(c.id)`, sans jointure '
      + '(supabase/schema/20261120101707_plafonds_hors_du_client.sql, en production depuis le 20/11/2026) — l’écran du '
      + 'super-administrateur la lit (OPT1-Q3).',
  },
  consommation_de_l_assistant: {
    colonnes: ['cabinet_id'],
    raison: 'une ligne par cabinet : `from consommations_de_l_assistant c … group by c.cabinet_id`, sans jointure '
      + '(supabase/schema/20261129063258_consommations_de_l_assistant.sql, en production depuis le 29/11/2026) — l’écran du super-administrateur la lit '
      + '(ASSIST-Q1, `CONSOMMATION_TENUE_PAR_LA_FONCTION` levé).',
  },
  identites_des_fiches_liees: {
    colonnes: ['contact_id'],
    raison: 'une ligne par fiche liée : `from contacts f` filtré sur le dossier, puis deux jointures GAUCHES sur la clé primaire '
      + 'de `dossiers` (supabase/schema/20261112140920_fiche_liee_au_dossier_du_client.sql) — la vue « Clients » du dossier '
      + 'du cabinet et le choix d’un client dans la facture la lisent depuis LM3 (drapeau `FICHES_LIEES_PREVUES`).',
  },
  caisse_du_client: {
    colonnes: ['jour'],
    raison: 'une ligne par jour de l’année : les jours sont l’UNION (sans doublon) des jours des flux et du 1er janvier, puis '
      + '`par_jour` les groupe par jour (supabase/schema/20261102081129_caisse_du_client.sql) — « Ma caisse » la lit depuis '
      + 'l’étape C12a.',
  },
}

/**
 * Les sites dont le tri n'est PAS total, avec la raison.
 *
 * UNE TABLE NON RECONNUE EST UNE FAUTE, JAMAIS UN SAUT. Sans cette décision, il suffirait qu'une
 * lecture soit écrite d'une forme que le détecteur ne sait pas lire pour qu'elle passe en silence —
 * et « zéro faute » redeviendrait indiscernable d'« aveugle », la panne que ce dépôt connaît sous
 * six noms.
 */
export function triNonTotal(
  virtuelles: Record<string, string> = {},
  // Les clés de l'export, et celles des tables d'une migration PRÉPARÉE (`supabase/preparees/`) : une lecture écrite
  // derrière son drapeau, avant l'application (la caisse, ligne 26.6), se juge déjà sur la clé que la migration pose.
  cles: Map<string, string[]> = clesPrimairesDuSchema([...fichiersDuSchema(), ...fichiersPrepares()]),
  exceptions: Record<string, { nombre: number; raison: string }> = EXCEPTIONS,
  clesDesFonctions: Record<string, { colonnes: string[]; raison: string }> = CLES_DES_FONCTIONS,
): string[] {
  const vus = new Map<string, number>()
  const fautes: string[] = []
  for (const site of sitesDeLecturePaginee(virtuelles)) {
    vus.set(site.cle, (vus.get(site.cle) ?? 0) + 1)
    if (exceptions[site.cle]) continue
    if (site.table == null && site.fonction != null) {
      const cle = clesDesFonctions[site.fonction]
      if (!cle) {
        fautes.push(`${site.chemin}:${site.ligne} — la fonction « ${site.fonction} » n'a aucune clé de résultat déclarée`)
        continue
      }
      const manquantes = cle.colonnes.filter((c) => !site.ordres.includes(c))
      if (manquantes.length > 0) {
        fautes.push(
          `${site.chemin}:${site.ligne} — tri non total sur la fonction « ${site.fonction} » : ` +
            `order(${site.ordres.join(', ') || '—'}) ne départage pas ${manquantes.join(', ')}`,
        )
      }
      continue
    }
    if (site.table == null) {
      fautes.push(`${site.chemin}:${site.ligne} — table illisible dans la fermeture`)
      continue
    }
    const pk = cles.get(site.table)
    if (pk == null || pk.length === 0) {
      fautes.push(`${site.chemin}:${site.ligne} — « ${site.table} » n'a aucune clé primaire dans le schéma exporté`)
      continue
    }
    const manquantes = pk.filter((c) => !site.ordres.includes(c))
    if (manquantes.length > 0) {
      fautes.push(
        `${site.chemin}:${site.ligne} — tri non total sur « ${site.table} » : ` +
          `order(${site.ordres.join(', ') || '—'}) ne départage pas ${manquantes.join(', ')}`,
      )
    }
  }
  for (const [cle, { nombre }] of Object.entries(exceptions)) {
    const reel = vus.get(cle) ?? 0
    if (reel !== nombre) fautes.push(`exception « ${cle} » annonce ${nombre} lecture(s), il y en a ${reel}`)
  }
  return fautes
}

describe('tri total des lectures paginées', () => {
  const sites = sitesDeLecturePaginee()

  it('les sources du journal de l’espace client trient chacune par la clé primaire (l’exception ci-dessus)', () => {
    const texte = readFileSync(join(process.cwd(), 'src/lib/journalDeLEspaceClientLecture.ts'), 'utf8')
    const appels = [...texte.matchAll(/lireUneSource\(\(debut, fin\) =>/g)].length
    const tris = [...texte.matchAll(/\.order\('id'\)\.range\(debut, fin\)/g)].length
    expect(appels).toBeGreaterThanOrEqual(20)
    expect(tris).toBe(appels)
    const cles = clesPrimairesDuSchema([...fichiersDuSchema(), ...fichiersPrepares()])
    const tables = [...new Set([...texte.matchAll(/supabase\.from\('(\w+)'\)/g)].map((m) => m[1]))]
    expect(tables.length).toBeGreaterThanOrEqual(10)
    for (const table of tables) expect(cles.get(table), table).toEqual(['id'])
  })

  it('toute lecture paginée départage ses lignes par la clé primaire', () => {
    expect(triNonTotal()).toEqual([])
  })

  it('voit encore quelque chose — le plancher qui sépare « zéro faute » d’« aveugle »', () => {
    const avecTable = sites.filter((s) => s.table != null)
    expect(avecTable.length).toBeGreaterThanOrEqual(110)
    expect(new Set(avecTable.map((s) => s.table)).size).toBeGreaterThanOrEqual(30)
    // Les fermetures s'écrivent sur plusieurs lignes : si le détecteur lisait « la ligne », il ne
    // trouverait ni table ni tri. Les trois bornes ci-dessus tomberaient.
    expect(sites.filter((s) => s.ordres.length > 0).length).toBeGreaterThanOrEqual(110)

    // CE PLANCHER EST PORTANT, ET C'EST MESURÉ PLUTÔT QU'AFFIRMÉ. Pointer le balayage sur AUCUN
    // dossier réel (`DOSSIERS = []`) laisse passer tous les autres tests — les cas synthétiques
    // s'injectent dans le scanner et continuent de mordre — et ne fait tomber que celui-ci. La même
    // mutation AVEC les trois bornes neutralisées ne fait tomber PLUS RIEN : « zéro faute » et
    // « aveugle » redeviennent alors indiscernables, ce qui est exactement ce que ce test achète.
  })

  it('ignore les DÉFINITIONS de `lireTout`, jamais les appels', () => {
    // Trois définitions : `src/lib/lectureComplete.ts` et les deux copies auto-portées
    // (`agent-comptable`, `superpdp-sync`). Aucune ne doit compter comme site de lecture.
    expect(sites.some((s) => s.chemin === 'src/lib/lectureComplete.ts')).toBe(false)
  })

  it('attrape une lecture dont le tri ne départage pas', () => {
    const fautes = triNonTotal({
      'src/faux.ts': `
        const lecture = await lireTout<Piece>((debut, fin) =>
          supabase.from('pieces').select('*', { count: 'exact' })
            .eq('dossier_id', id)
            .order('date_piece')
            .range(debut, fin),
        )`,
    })
    expect(fautes.some((f) => f.includes('src/faux.ts') && f.includes('pieces'))).toBe(true)
  })

  it('ne crie pas au loup sur une lecture correcte coupée sur cinq lignes', () => {
    const fautes = triNonTotal({
      'src/bon.ts': `
        const lecture = await lireTout<Piece>((debut, fin) =>
          supabase.from('pieces').select('*', { count: 'exact' })
            .eq('dossier_id', id)
            .order('date_piece')
            .order('id')
            .range(debut, fin),
        )`,
    })
    expect(fautes.filter((f) => f.includes('src/bon.ts'))).toEqual([])
  })

  it('traite une table inconnue du schéma comme une FAUTE, pas comme un saut', () => {
    const fautes = triNonTotal({
      'src/inconnu.ts': `await lireTout((d, f) => supabase.from('table_absente').select('*').order('id').range(d, f))`,
    })
    expect(fautes.some((f) => f.includes('table_absente'))).toBe(true)
  })

  // LA RÈGLE DU NOMBRE EST EXERCÉE ALORS QU'AUCUNE EXCEPTION N'EXISTE ENCORE — et c'est délibéré.
  // `EXCEPTIONS` est vide aujourd'hui : sans cas synthétique, le comptage serait du code que rien
  // n'a jamais fait tourner, donc faux le jour où quelqu'un inscrit la première dispense. C'est
  // précisément ce qui s'est passé sur trois scanners de ce dépôt le 22/09/2026, dispensant un
  // FICHIER au lieu d'un nombre et entièrement aveugles derrière.
  it('exige que le compte d’une exception tombe JUSTE, dans les deux sens', () => {
    const deux = {
      'src/deux.ts': `
        await lireTout((d, f) => supabase.from('pieces').select('*').order('date_piece').range(d, f))
        await lireTout((d, f) => supabase.from('pieces').select('*').order('date_piece').range(d, f))`,
    }
    const cle = 'src/deux.ts [pieces]'
    // On ne juge QUE la source synthétique : ce test porte sur le comptage, pas sur la propreté du
    // dépôt, et les mélanger le ferait tomber pour la raison d'un autre.
    const sien = (n: number) =>
      triNonTotal(deux, undefined, { [cle]: { nombre: n, raison: 'essai' } })
        .filter((f) => f.includes('src/deux.ts'))
    // Le compte juste : les deux lectures fautives sont bien dispensées, et rien ne sort.
    expect(sien(2)).toEqual([])
    // Une de MOINS annoncée : la dispense couvrirait une lecture qu'on n'a pas examinée.
    expect(sien(1)).toEqual([`exception « ${cle} » annonce 1 lecture(s), il y en a 2`])
    // Une de PLUS annoncée : une raison morte, qui survivrait au retrait de la lecture.
    expect(sien(3)).toEqual([`exception « ${cle} » annonce 3 lecture(s), il y en a 2`])
  })

  it('refuse une exception qui ne correspond à aucune lecture réelle', () => {
    const vus = new Set(sites.map((s) => s.cle))
    for (const cle of Object.keys(EXCEPTIONS)) expect(vus.has(cle)).toBe(true)
  })

  // LA LECTURE D'UNE FONCTION (étape VF9c : l'assistant lit `ventes_facturees_de_l_exercice` par tranches). Sans ce cas,
  // la fermeture d'un `.rpc(` n'avait pas de table, et le scanner la déclarait « illisible » : une faute, jamais un saut.
  it('attrape une lecture de fonction dont le tri ne départage pas sa clé', () => {
    const fautes = triNonTotal({
      'src/fonction.ts': `
        await lireTout((debut, fin) =>
          admin.rpc('ventes_facturees_de_l_exercice', { p_dossier_id: id, p_annee: 2026 }, { count: 'exact' })
            .order('jour').order('source').range(debut, fin))`,
    })
    expect(fautes.filter((f) => f.includes('src/fonction.ts'))).toEqual([
      'src/fonction.ts:2 — tri non total sur la fonction « ventes_facturees_de_l_exercice » : order(jour, source) ne départage pas source_id',
    ])
  })

  it('ne crie pas au loup sur une lecture de fonction triée jusqu’à sa clé', () => {
    const fautes = triNonTotal({
      'src/fonction.ts': `
        await lireTout((debut, fin) =>
          admin.rpc("ventes_facturees_de_l_exercice", { p_dossier_id: id, p_annee: 2026 }, { count: "exact" })
            .order("jour").order("source").order("source_id").range(debut, fin))`,
    })
    expect(fautes.filter((f) => f.includes('src/fonction.ts'))).toEqual([])
  })

  it('traite une fonction sans clé déclarée comme une FAUTE, pas comme un saut', () => {
    const fautes = triNonTotal({
      'src/fonction.ts': `await lireTout((d, f) => admin.rpc('fonction_absente', {}).order('id').range(d, f))`,
    })
    expect(fautes).toContain('src/fonction.ts:1 — la fonction « fonction_absente » n\'a aucune clé de résultat déclarée')
  })

  // La clé déclarée doit être une sortie de la fonction telle que la base l'exécute (sa dernière définition exportée) :
  // une colonne renommée ou retirée ferait trier sur un nom qui n'existe plus, ce que PostgREST refuserait en panne.
  it('déclare pour chaque fonction des colonnes qu’elle rend, et seulement pour une fonction lue', () => {
    const lues = new Set(sites.map((s) => s.fonction).filter((f) => f != null))
    for (const [nom, { colonnes, raison, preparee }] of Object.entries(CLES_DES_FONCTIONS)) {
      expect(lues.has(nom), `${nom} : clé déclarée pour une fonction qu'aucune lecture paginée ne lit`).toBe(true)
      expect(raison.length).toBeGreaterThan(40)
      if (preparee != null) expect(() => derniereDefinitionSql(nom), `${nom} : en base, l'entrée perd \`preparee\``).toThrow()
      const texte = preparee == null ? derniereDefinitionSql(nom) : readFileSync(join(RACINE, preparee), 'utf8')
      const debut = preparee == null ? 0 : indiceSql(texte, `function public.${nom}(`)
      if (preparee != null) expect(debut, `${nom} : absente de ${preparee}`).toBeGreaterThan(0)
      const sortie = /\breturns table \(([^)]*)\)/.exec(texte.slice(debut))?.[1] ?? ''
      const rendues = sortie.split(',').map((c) => c.trim().split(/\s+/)[0])
      for (const c of colonnes) expect(rendues, `${nom}.${c}`).toContain(c)
    }
  })
})

// ────────────────────────────────────────────────────────────────────────────────────────────────
// PORTE 2 : LE SOCLE DE SAUVEGARDE NE VEUT PAS DE CE SCANNER, ET IL FAUT DIRE POURQUOI.
//
// Ses six sites passent `lireToutesLesLignes(table, …)` sans écrire de tri : c'est le pagineur qui
// le DÉRIVE de `CLES_PRIMAIRES`, colonne par colonne — ce qui compte pour les six tables à clé
// composite, où trier sur la première ne départage rien. Ce que ce contrôle vérifie est donc la
// dérivation, pas les sites ; le CONTENU de `CLES_PRIMAIRES` est épinglé au schéma ailleurs
// (`sauvegardeClesPrimaires.test.ts`, sans aucune exception, dans les deux sens).
// ────────────────────────────────────────────────────────────────────────────────────────────────

describe('tri total — le socle de sauvegarde le dérive au lieu de l’écrire', () => {
  const socle = readFileSync(join(RACINE, 'src/lib/sauvegardeDonnees.ts'), 'utf8')

  it('ordonne sur TOUTES les colonnes de la clé primaire', () => {
    expect(socle).toMatch(/const tri = clePrimaire\(table\)/)
    expect(socle).toMatch(/for \(const colonne of tri\) requete = requete\.order\(colonne\)/)
  })

  it('ne trie sur rien d’autre — aucun `.order(` littéral dans le socle', () => {
    expect([...socle.matchAll(/\.order\(\s*['"]/g)]).toEqual([])
  })
})

// ────────────────────────────────────────────────────────────────────────────────────────────────
// CE QUE `lireTout` NE PEUT PAS VOIR — EXÉCUTÉ, PAS AFFIRMÉ.
//
// Ce n'est pas un défaut de `lireTout` et ce test ne demande pas qu'il change : il n'a que les
// lignes qu'on lui rend, et rien de générique ne distingue un doublon d'une ligne légitimement
// identique. Il FIGE la frontière, pour que la phrase « le drapeau dit complet et le contenu est
// faux » cesse d'être une affirmation de commentaire. C'est aussi la garde symétrique : le jour où
// quelqu'un croira que `complete` protège du contenu, ce test dira le contraire.
// ────────────────────────────────────────────────────────────────────────────────────────────────

describe('tri non total — ce que le drapeau `complete` ne peut pas dire', () => {
  // LA FRONTIÈRE A BOUGÉ LE 01/01/2027 (lectures-socle#1) : une ligne qui porte un `id` et revient d'une tranche à l'autre se voit
  // désormais (la lecture se relit, puis se dit partielle). Reste sans défense la ligne qui n'en porte pas — une sélection sans
  // sa clé —, que rien de générique ne distingue d'une ligne légitimement identique : c'est elle que ce test fige.
  it('rend `complete: true` sur un jeu SANS identifiant qui porte un doublon et à qui il manque une ligne', async () => {
    // Trois lignes en base (a, b, c), tranches de deux. Le serveur, faute de tri total, sert « b »
    // deux fois et jamais « c » — ce que produit un `ORDER BY date` sur deux lignes de même date.
    const tranches = [[{ libelle: 'a' }, { libelle: 'b' }], [{ libelle: 'b' }]]
    const lecture = await lireTout<{ libelle: string }>(
      (debut) => Promise.resolve({ data: tranches[debut / 2] ?? [], error: null, count: 3 }),
      2,
    )

    expect(lecture.complete).toBe(true)
    expect(lecture.motif).toBeNull()
    expect(lecture.lignes.map((l) => l.libelle)).toEqual(['a', 'b', 'b'])
    // La ligne « c » n'a jamais été servie, et rien dans le résultat ne le dit.
    expect(lecture.lignes.some((l) => l.libelle === 'c')).toBe(false)
  })

  it('le même jeu AVEC un identifiant : le doublon d’une tranche à l’autre se voit, relu, puis dit partiel', async () => {
    const tranches = [[{ id: 'a' }, { id: 'b' }], [{ id: 'b' }]]
    let appels = 0
    const lecture = await lireTout<{ id: string }>(
      (debut) => { appels++; return Promise.resolve({ data: tranches[debut / 2] ?? [], error: null, count: 3 }) },
      2,
    )
    expect([lecture.complete, appels]).toEqual([false, 4])
    expect(lecture.motif).toMatch(/^la liste a changé pendant la lecture/)
  })

  it('dit bien « incomplet » quand la troncature est ORDINAIRE — la garde symétrique', async () => {
    // Sans quoi « le drapeau ne voit pas le contenu » serait satisfait par un drapeau qui ne voit
    // jamais rien. Ici le serveur CESSE de rendre après une ligne : la longueur ne colle plus au
    // compte annoncé, et c'est précisément ce que `complete` sait voir.
    const tranches = [[{ id: 'a' }], []]
    const lecture = await lireTout<{ id: string }>(
      (debut) => Promise.resolve({ data: tranches[debut / 2] ?? [], error: null, count: 3 }),
      2,
    )
    expect(lecture.complete).toBe(false)
    expect(lecture.motif).toContain('1 ligne lue sur 3')
  })
})
