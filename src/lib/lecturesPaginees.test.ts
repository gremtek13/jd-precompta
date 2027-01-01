import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// CE TEST REMPLACE UN GREP, ET C'EST TOUT SON INTÉRÊT.
//
// Le plafond « Max rows » de PostgREST tronque toute lecture sans le dire (voir CLAUDE.md et
// lib/lectureComplete.ts). Le portage de 2026 s'est appuyé sur un grep décrit dans CLAUDE.md —
// `from('<table>')` + `select(` sans `count: 'exact'` — annoncé comme rendant zéro.
//
// **Ce grep était faux, et il rendait zéro pour une raison fausse** : il travaille ligne à ligne,
// alors que le formatage normal du dépôt coupe la chaîne Supabase sur plusieurs lignes. Rejoué le
// 20/09/2026 en tenant compte des retours à la ligne, il a rendu TROIS lectures non paginées, dont
// l'aperçu d'un pack et la liste des pièces à rapprocher.
//
// Une vérification qui doit être « rejouée à la main » et dont personne ne peut voir qu'elle est
// fausse ne vaut rien. Elle tourne donc ici, à chaque `npm test` et à chaque CI.

// CE TEST NE TIENT PLUS DE LISTE DE TABLES À SURVEILLER — IL LES SURVEILLE TOUTES.
//
// Il a commencé avec six tables, « les grosses ». Le 20/09/2026 cinq l'ont rejointe parce qu'un
// garde-fou de la 2035 en dépendait, toutes minuscules (43, 10, 2, 1, 8 lignes) : c'est précisément
// leur petitesse qui rendait leur absence confortable. Le balayage suivant a montré qu'il restait
// vingt-trois tables dehors, dont `dossiers` — que CLAUDE.md désignait NOMMÉMENT comme « la première
// qui touchera le plafond », et dont la lecture n'avait jamais été portée alors que les lectures
// satellites du même écran l'avaient été.
//
// Une liste d'INCLUSION tenue à la main reproduit à chaque fois la même panne : elle ne contient que
// ce à quoi quelqu'un a pensé, et son silence est indiscernable d'un dépôt sain. C'est la leçon de
// `supabase/essais/rls.sql`, dont la boucle part de `pg_class` et non d'une liste — une table
// ajoutée demain y est attrapée sans que personne ait à y penser.
//
// Le test part donc de TOUTE lecture de collection, et n'admet que des EXCEPTIONS écrites, chacune
// portant la raison qui BORNE sa taille. Ajouter une exception reste un acte délibéré ; ne rien
// faire ne l'est pas.

// Clé : `chemin [table]`. La valeur n'est pas un commentaire décoratif — c'est la raison pour
// laquelle cette collection ne peut PAS grandir, et elle doit tenir devant la question : « et si ce
// cabinet en avait mille ? »
//
// ET ELLE PORTE UN NOMBRE DEPUIS LE 22/09/2026 — la leçon de `datesUtc.test.ts`, qui manquait ici.
// La clé est déjà plus fine qu'un nom de fichier, mais pas assez : DEUX lectures nues de la MÊME
// table dans le MÊME fichier ne se distinguent pas. Mesuré — une seconde lecture de
// `taux_change_bce` plantée dans `tauxChange.ts` laissait les cinq tests VERTS. Le compte doit
// tomber JUSTE : une de plus est une rechute, une de moins est une raison morte.
const EXCEPTIONS: Record<string, { nombre: number; raison: string }> = {
  "src/lib/contrepartieBanque.ts [ecritures_brouillon]": {
    nombre: 2,
    raison:
      "les écritures d'UNE pièce — la partie double en produit deux ou trois, jamais mille ; la seconde, les mêmes, relues avec leurs montants sous le drapeau du change (ligne 31)",
  },
  "src/pages/dossier/FactureAvoirModal.tsx [facture_lignes]": {
    nombre: 1,
    raison:
      "les lignes d'UNE facture d'origine, même borne",
  },
  "src/pages/dossier/FactureFormModal.tsx [facture_lignes]": {
    nombre: 1,
    raison:
      "les lignes d'UNE facture en cours de modification, même borne",
  },
  "src/pages/dossier/TransmissionFactureModal.tsx [facture_superpdp_events]": {
    nombre: 1,
    raison:
      "les événements de transmission d'UNE facture chez Super PDP — soumission, validation, accusé",
  },
  "src/pages/dossier/TransmissionFactureModal.tsx [facture_lignes]": {
    nombre: 1,
    raison:
      "les lignes d'UNE facture validée, que la transmission juge avant le clic — même borne",
  },
  "src/lib/tauxChange.ts [taux_change_bce]": {
    nombre: 1,
    raison:
      "le cours d'UNE devise sur une fenêtre de quelques jours : la requête fixe les deux bornes",
  },
  "src/context/AuthContext.tsx [memberships]": {
    nombre: 1,
    raison:
      "les sociétés d'UN utilisateur — un client en a une, exceptionnellement quelques-unes",
  },
  "src/context/AuthContext.tsx [dossiers]": {
    nombre: 1,
    raison:
      "les dossiers de CES memberships-là (`.in('id', ids)`), donc la même borne",
  },
  "src/pages/dossier/ConnexionBancaireCard.tsx [lignes_bancaires]": {
    nombre: 1,
    raison:
      "ce qu'UN lot d'import vient d'écrire (`.upsert(…).select('id_externe')`) : les lignes du lot, " +
      "TAILLE_LOT (500) au plus — le retour d'une écriture, pas une lecture de la table",
  },
  "src/lib/clotureExercice.ts [exercices_clotures]": {
    nombre: 1,
    raison:
      "les exercices déjà clôturés d'UN dossier — au plus une ligne par année civile, jamais mille. " +
      "Seule copie depuis le 22/09/2026 : ClotureTab lisait la sienne, nue, et passe par celle-ci",
  },
}

function fichiersSource(dossier: string): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom)
    if (statSync(chemin).isDirectory()) return fichiersSource(chemin)
    if (!/\.tsx?$/.test(nom) || nom.includes('.test.')) return []
    return [chemin]
  })
}

interface LectureTrouvee { fichier: string; table: string; extrait: string }

// CE DÉCOUPAGE A ÉTÉ FAUX UNE PREMIÈRE FOIS, ET IL RENDAIT ZÉRO POUR UNE RAISON FAUSSE — la
// deuxième fois pour cette même vérification, après le grep ligne à ligne que ce test remplaçait.
//
// La version d'origine délimitait le corps par `[^;]*?` suivi d'un `lookahead`. Or le dépôt n'écrit
// pas de point-virgule, et les lectures vivent presque toutes dans un `Promise.all([...])` dont les
// entrées se terminent par une VIRGULE : le corps grossissait donc jusqu'au commentaire suivant, en
// AVALANT au passage les `.from(...)` voisins. Le moteur reprenait après eux, et ces lectures-là
// n'étaient jamais examinées. Mesuré : une lecture non paginée remise au milieu d'un Promise.all
// restait invisible, et le test vert.
//
// La borne qui répare est simple et vérifiable : **un corps s'arrête au `.from(` SUIVANT**, quelle
// que soit sa table. Un `.from(` ne peut pas appartenir à la chaîne en cours, donc on ne peut plus
// en sauter un. Les autres bornes (point-virgule, ligne qui recommence autre chose) ne font que
// RACCOURCIR le corps, ce qui est le sens sûr : un corps trop court se signale, un corps trop long
// se tait.
export function lecturesNonPagineesDe(fichier: string, source: string): LectureTrouvee[] {
  // Le départ accepte toute forme du nom de table (contrôle des gardiens du 02/12/2026 : `.from(TABLE)`, une
  // constante, et `.from("pieces")` passaient sans être examinés) ; un nom qui n'est pas un littéral se compte sous
  // son expression. `storage.from(` est un seau, jamais une table. Un nom de table porte aussi des chiffres (`saisies_2035`,
  // `categories_couvertes_par_les_2_pourcent` : scanners-2#1, 01/01/2027) ; l'en exclure le rendait invisible, et faisait avaler
  // sa lecture par le corps de la précédente.
  const departs = [...source.matchAll(
    /(?<!(?:storage|Array|Buffer)\s*)\.from\(\s*(?:'([a-z_][a-z0-9_]*)'|"([a-z_][a-z0-9_]*)"|`([a-z_][a-z0-9_]*)`|([A-Za-z_$][\w$.]*))\s*\)/g,
  )].map((m) => Object.assign(m, { 1: m[1] ?? m[2] ?? m[3] ?? m[4] }))
  const trouves: LectureTrouvee[] = []
  for (const [i, depart] of departs.entries()) {
    const debut = depart.index + depart[0].length
    const prochainFrom = departs[i + 1]?.index ?? source.length
    const reste = source.slice(debut, prochainFrom)
    // Le commentaire n'est PAS une borne : une chaîne peut en porter un entre deux maillons, et
    // couper là ferait passer la lecture pour une écriture faute d'y voir son `.select(`.
    const coupure = reste.search(/;|\n\s*(?:const|let|return|if|await|\})/)
    const corps = coupure === -1 ? reste : reste.slice(0, coupure)
    if (!corps.includes('.select(')) {
      // Ni lecture ni écriture visibles : la chaîne est coupée (`const q = supabase.from('t')`, puis `q.select(…)`
      // plus loin). Une forme non reconnue se SIGNALE, jamais ne passe pour une écriture (contrôle des gardiens du
      // 02/12/2026 : une lecture nue par une requête nommée passait).
      if (!/\.(?:insert|update|upsert|delete)\(/.test(corps)) {
        trouves.push({ fichier, table: `${depart[1]} (chaîne coupée)`, extrait: corps.split(/\s+/).join(' ').slice(0, 90) })
      }
      continue
    }
    if (corps.includes('count:')) continue                          // paginée et déclarée
    if (corps.includes('.single()') || corps.includes('.maybeSingle()')) continue  // une ligne
    if (/\.limit\(\s*\d+\s*\)/.test(corps)) continue                // plafond VOULU et écrit
    trouves.push({ fichier, table: depart[1], extrait: corps.split(/\s+/).join(' ').slice(0, 90) })
  }
  return trouves
}

/** Les lectures de COLLECTION qui n'annoncent pas de compte — donc indiscernables d'une troncature. */
export function lecturesNonPaginees(): LectureTrouvee[] {
  return fichiersSource('src').flatMap((f) => lecturesNonPagineesDe(f, readFileSync(f, 'utf8')))
}

describe('plafond PostgREST — aucune collection lue sans compte annoncé', () => {
  /** Les lectures nues regroupées par `fichier [table]` — la granularité du compte. */
  const parCle = (): Map<string, LectureTrouvee[]> => {
    const m = new Map<string, LectureTrouvee[]>()
    for (const l of lecturesNonPaginees()) {
      const cle = `${l.fichier} [${l.table}]`
      m.set(cle, [...(m.get(cle) ?? []), l])
    }
    return m
  }

  it('ne laisse passer que les exceptions déclarées, avec leur raison ET leur compte', () => {
    const restants: string[] = []
    for (const [cle, lectures] of parCle()) {
      const exception = EXCEPTIONS[cle]
      // Le compte doit être EXACT : une exception plus étroite que la réalité laisse les lectures
      // en trop remonter, avec de quoi comprendre pourquoi.
      if (exception && lectures.length === exception.nombre) continue
      const surplus = exception ? ` (exception déclarée pour ${exception.nombre}, trouvé ${lectures.length})` : ''
      restants.push(...lectures.map((l) => `${cle} ${l.extrait}${surplus}`))
    }
    expect(
      restants,
      'Lecture de collection sans `count: \'exact\'` : passe par `lireTout` (lib/lectureComplete.ts), ' +
      'ou inscris-la dans EXCEPTIONS avec la raison qui borne sa taille et le NOMBRE de lectures visées.',
    ).toEqual([])
  })

  // UN CONTRÔLE QUI NE TROUVE JAMAIS RIEN PEUT ÊTRE UN CONTRÔLE CASSÉ. Celui-ci ne se contente
  // donc pas de vérifier qu'il voit « quelque chose » : on lui PLANTE le défaut, dans la forme
  // exacte qui l'avait aveuglé — une lecture nue au milieu d'un `Promise.all`, entre deux lectures
  // correctement paginées, sans un seul point-virgule dans le fichier.
  it('voit une lecture nue coincée entre deux lectures paginées', () => {
    const source = [
      "const [a, b, c] = await Promise.all([",
      "  lireTout<Piece>((debut, fin) =>",
      "    supabase.from('pieces').select('*', { count: 'exact' })",
      "      .eq('dossier_id', d).order('id').range(debut, fin),",
      "  ),",
      "  supabase.from('cotisations_declarees').select('*').eq('dossier_id', d),",
      "  // Tous exercices : c'est le moteur qui filtre.",
      "  lireTout<Vehicule>((debut, fin) =>",
      "    supabase.from('vehicules').select('*', { count: 'exact' })",
      "      .eq('dossier_id', d).order('id').range(debut, fin),",
      "  ),",
      "])",
    ].join('\n')
    expect(lecturesNonPagineesDe('synthetique.ts', source).map((l) => l.table))
      .toEqual(['cotisations_declarees'])
  })

  it('voit une lecture nue dont la table est une constante ou entre guillemets doubles', () => {
    const source = [
      "const TABLE = 'pieces'",
      'const r = await supabase.from(TABLE).select(\'id\').eq(\'dossier_id\', d)',
      'const s = await supabase.from("vehicules").select(\'id\').eq(\'dossier_id\', d)',
      "const t = await supabase.storage.from(seau).list(chemin)",
    ].join('\n')
    expect(lecturesNonPagineesDe('synthetique.ts', source).map((l) => l.table)).toEqual(['TABLE', 'vehicules'])
  })

  // scanners-2#1 (01/01/2027) : le littéral n'admettait que `[a-z_]` ; `saisies_2035`, `saisies_2035e` et
  // `categories_couvertes_par_les_2_pourcent` n'étaient pas des départs — leur lecture n'était pas examinée, et le corps de la
  // lecture d'avant l'AVALAIT jusqu'au `.from(` suivant (le défaut que la borne du `.from(` suivant avait réparé).
  it('voit une lecture nue dont la table porte un chiffre, sous ses trois formes de littéral', () => {
    const source = [
      "const [a, b, c, e] = await Promise.all([",
      "  lireTout<Piece>((debut, fin) =>",
      "    supabase.from('pieces').select('*', { count: 'exact' })",
      "      .eq('dossier_id', d).order('id').range(debut, fin),",
      "  ),",
      "  supabase.from('saisies_2035').select('id').eq('dossier_id', d),",
      '  supabase.from("saisies_2035e").select(\'id\').eq(\'dossier_id\', d),',
      "  supabase.from(`categories_couvertes_par_les_2_pourcent`).select('id').eq('dossier_id', d),",
      "  lireTout<Vehicule>((debut, fin) =>",
      "    supabase.from('vehicules').select('*', { count: 'exact' })",
      "      .eq('dossier_id', d).order('id').range(debut, fin),",
      "  ),",
      "])",
    ].join('\n')
    expect(lecturesNonPagineesDe('synthetique.ts', source).map((l) => l.table))
      .toEqual(['saisies_2035', 'saisies_2035e', 'categories_couvertes_par_les_2_pourcent'])
    // Paginée, elle se tait comme les autres.
    const paginee = "lireTout((debut, fin) => supabase.from('saisies_2035').select('*', { count: 'exact' }).order('id').range(debut, fin))"
    expect(lecturesNonPagineesDe('synthetique.ts', paginee)).toEqual([])
    // Et dans la source réelle : la lecture de chacune se tait, et se voit dès que son compte est retiré (le scanner l'examine).
    for (const [fichier, table] of [
      ['src/lib/saisies2035Lecture.ts', 'saisies_2035'],
      ['src/lib/saisies2035ELecture.ts', 'saisies_2035e'],
      ['src/lib/categoriesCouvertesLecture.ts', 'categories_couvertes_par_les_2_pourcent'],
    ] as const) {
      const reelle = readFileSync(fichier, 'utf8')
      const sansCompte = reelle.replace(new RegExp(`(\\.from\\('${table}'\\)\\.select\\([^)]*?), \\{ count: 'exact' \\}`), '$1')
      expect(sansCompte, fichier).not.toBe(reelle)
      expect(lecturesNonPagineesDe(fichier, reelle).map((l) => l.table), fichier).not.toContain(table)
      expect(lecturesNonPagineesDe(fichier, sansCompte).map((l) => l.table), fichier).toContain(table)
    }
  })

  it('signale une chaîne coupée, qui ne montre ni lecture ni écriture', () => {
    const source = [
      "const q = supabase.from('pieces')",
      "const r = await q.select('id').eq('dossier_id', d)",
      'const octets = Uint8Array.from(liste)',
    ].join('\n')
    expect(lecturesNonPagineesDe('synthetique.ts', source).map((l) => l.table)).toEqual(['pieces (chaîne coupée)'])
  })

  // Et le symétrique : il ne doit pas crier au loup sur une lecture correcte, sinon on ajouterait
  // des exceptions pour le faire taire et la liste perdrait son sens.
  it('se tait sur une lecture paginée dont le commentaire coupe la chaîne', () => {
    const source = [
      "supabase.from('pieces')",
      "  // un commentaire au milieu de la chaîne",
      "  .select('*', { count: 'exact' })",
      "  .eq('dossier_id', d).order('id').range(debut, fin)",
    ].join('\n')
    expect(lecturesNonPagineesDe('synthetique.ts', source)).toEqual([])
  })

  it('ignore une ÉCRITURE, qui n’a pas de collection à tronquer', () => {
    const source = "supabase.from('categories').update({ poste_2035: v }).eq('id', id)"
    expect(lecturesNonPagineesDe('synthetique.ts', source)).toEqual([])
  })

  it('garde ses exceptions alignées sur des lectures réelles, au COMPTE près', () => {
    const reelles = parCle()
    expect([...Object.keys(EXCEPTIONS)].filter((cle) => !reelles.has(cle)),
      'exception déclarée ne correspondant à aucune lecture réelle — à retirer').toEqual([])
    for (const [cle, { nombre }] of Object.entries(EXCEPTIONS)) {
      expect(reelles.get(cle)?.length, `${cle} : l’exception annonce ${nombre} lecture(s) dispensée(s)`).toBe(nombre)
    }
  })

  it('chaque exception porte sa raison ET son compte', () => {
    for (const [cle, { nombre, raison }] of Object.entries(EXCEPTIONS)) {
      expect(raison.length, `${cle} : une exception sans raison est une dette muette`).toBeGreaterThan(40)
      expect(nombre, `${cle} : une exception sans compte en dispense un nombre illimité`).toBeGreaterThan(0)
    }
  })
})
